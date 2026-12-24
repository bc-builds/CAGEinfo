#!/usr/bin/env python3
"""Add a past season to CageInfo: its results to the permanent fight history and its cards to the archive.

Usage: python3 scripts/import-history-year.py 2025 [--dry-run]

Reads each official event page on UFC.com (the same source and parser as the daily results check)
and merges every completed bout (main card, prelims and early prelims) into
assets/data/fight-history.json, and the full cards (venue, sections, divisions, times, poster) into
assets/data/ufc-events-archive.json for the Carteleras season selector. It never touches the current
season's events feed and never removes saved bouts. Events are found without a listing page: numbered cards are tried by number
and Fight Nights by their dated address (ufc-fight-night-<month>-<day>-<year>); addresses that do
not exist are skipped. Nothing is written unless the season looks complete.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import importlib.util
import json
import re
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / 'assets/data/fight-history.json'
ARCHIVE = ROOT / 'assets/data/ufc-events-archive.json'
POSTERS = ROOT / 'assets/images/events'
UFC = 'https://www.ufc.com/event/'
MONTHS = ('january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december')
spec = importlib.util.spec_from_file_location('official_card', ROOT / 'scripts/import-fight-nights.py')
html = importlib.util.module_from_spec(spec)
spec.loader.exec_module(html)
homonyms_spec = importlib.util.spec_from_file_location('homonyms', ROOT / 'scripts/homonyms.py')
homonyms = importlib.util.module_from_spec(homonyms_spec)
homonyms_spec.loader.exec_module(homonyms)
recovered_spec = importlib.util.spec_from_file_location('recovered_bouts', ROOT / 'scripts/recovered_bouts.py')
recovered = importlib.util.module_from_spec(recovered_spec)
recovered_spec.loader.exec_module(recovered)
poster_spec = importlib.util.spec_from_file_location('event_poster', ROOT / 'scripts/sync-ufc-events.py')
posters = importlib.util.module_from_spec(poster_spec)
poster_spec.loader.exec_module(posters)


# Numbered cards that may fall in each season (a little wider than the real span: the date check drops the others).
NUMBERED = {2005: range(51, 58), 2006: range(56, 68), 2007: range(66, 81), 2008: range(79, 94), 2009: range(92, 109),
            2010: range(107, 126), 2011: range(123, 143), 2012: range(140, 157), 2013: range(155, 170), 2014: range(168, 183), 2015: range(181, 196), 2016: range(194, 209), 2017: range(207, 222), 2018: range(219, 234),
            2019: range(232, 247), 2020: range(245, 258), 2021: range(255, 271), 2022: range(268, 284),
            2023: range(282, 298), 2024: range(296, 312), 2025: range(310, 325)}
UNPUBLISHED = 'Resultado no publicado por UFC'
CANCELLED = 'Combate cancelado'   # Still on UFC.com's page, but called off that day: on the card, never in the history.
# Cards UFC.com keeps but leaves out of its list of events (found through the fighters' profiles): read with their season.
# Before 2013 the list has almost none, so every address is here and the list is not read (WHOLE_BEFORE).
UNLISTED = {
    2005: ('ultimate-fighter-i-finale', 'ufc-fight-night-1', 'ufc-fight-night-2', 'the-ultimate-fighter-2-finale'),
    2006: ('ufc-fight-night-3', 'ufc-fight-night-4', 'the-ultimate-fighter-3-finale', 'ufc-fight-night-7', 'ufc-fight-night-6',
           'ortiz-vs-shamrock-3--the-final-chapter', 'the-ultimate-fighter-4-finale', 'ufc-fight-night-sanchez-vs-riggs'),
    2007: ('ufc-fight-night-rashad-evans-vs-sean-salmon', 'ufc-fight-night-stevenson-vs-guillard', 'ufc-fight-night-sam-stout-vs-spencer-fisher',
           'the-ultimate-fighter-5-finale', 'ufc-fight-night-din-thomas-vs-kenny-florian',
           'ultimate-fighterultimate-fighter-team-serra-vs-team-hughes-finale'),
    2008: ('ufc-fight-night-swick-vs-burkman', 'ufc-fight-night-kenny-florian-vs-joe-lauzon', 'the-ultimate-fighter-t-rampage-vs-t-forrest-finale',
           'ufc-silva-vs-irvin', 'ufc-fight-night-diaz-vs-neer', 'ufc-fight-night-fight-for-the-troops',
           'the-ultimate-fighter-finale-team-nog-vs-team-mir'),
    2009: ('ufc-fight-night-lauzon-vs-stephens', 'ufc-fight-night-condit-vs-kampmann', 'the-ultimate-fighter-team-us-vs-team-uk-finale',
           'ufc-fight-night-diaz-vs-guillard', 'the-ultimate-fighter-heavyweights-finale'),
    2010: ('ufc-fight-night-20', 'ufc-on-versus--vera-vs-jones', 'ufc-fight-night-21', 'the-ultimate-fighter-team-liddell-vs-team-ortiz-finale',
           'ufc-live-jones-vs-matyushenko', 'ufc-fight-night-palhares-marquardt', 'tuf12-finale'),
    2011: ('fight-for-the-troops-2', 'ufclive3', 'ufn24', 'tuf13-finale', 'ufclive4', 'uvs5', 'ufn25', 'uvs6', 'ufc-on-fox', 'tuf14-finale'),
    2012: ('ufcfx1', 'ufcfox2', 'ufcfuel1', 'ufcfx2', 'ufcsweden', 'fox3', 'fuel3', 'tuf-live-1-finale', 'fx3', 'fx4', 'fuel4', 'fox4', 'fuel5', 'fx5', 'fuel6',
           'fox5', 'ufc-fx1', 'tuf16-finale'),
    2013: ('fx7', 'fox6', 'fuel7', 'fuel8', 'ufc-fuel-tv-9', 'tuf17-finale', 'ufc-fox-7', 'ufc-fx-8', 'ufc-fuel-tv-10', 'ufc-fox-8', 'tuf18-finale', 'ufc-fox-9'),
    2014: ('fox10', 'fox11', 'tuf19-finale', 'fox12'), 2015: ('ufc-fight-night-29',), 2017: ('ufc-fight-night-phoenix-2016',),
    2021: ('ufc-fight-night-february-6-2021',),
}
WHOLE_BEFORE = 2013
NO_CONTEST = re.compile(r'could not continue|overturned|no contest', re.I)
NOTES = []   # Why numbered cards were skipped, printed at the end (they should all exist).


def numbered(slug):
    return slug.startswith('ufc-') and slug[4:].isdigit()   # ufc-300, but not fox10


def fetch(slug):
    """The event page, or None when UFC.com has no such event (404 or a redirect away from events)."""
    url = UFC + slug
    try:
        with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as response:
            final = response.geturl().rstrip('/')
            # Special numbered cards (e.g. «Noche UFC») can move to another event address: follow it.
            # So do the unlisted ones, from their short address (fox10 → FOX10).
            known = numbered(slug) or any(slug in names for names in UNLISTED.values())
            if final != url and not (known and final.startswith(UFC)):
                if numbered(slug):
                    NOTES.append(f'{slug}: UFC.com redirige a {final}')
                return None
            if final != url:
                NOTES.append(f'{slug}: leído desde {final}')
            data = response.read(3_000_001)
    except HTTPError as error:
        if error.code in (403, 404, 410):
            if numbered(slug):
                NOTES.append(f'{slug}: UFC.com responde {error.code}')
            return None
        raise
    if len(data) > 3_000_000:
        raise ValueError('Official page too large')
    return data.decode('utf-8')


LISTING = 'https://www.ufc.com/events?page={}'
EVENT_LINK = re.compile(r'href="(?:https?://www\.ufc\.com)?/event/([a-z0-9-]+)[?#"]')
STAMP = re.compile(r'data-(?:main-card-)?timestamp="(\d{9,11})"')
LISTED_BEFORE = 2021   # Older Fight Nights have irregular addresses (ufc-fight-night-phoenix-2019…): found in the listing.


def read_listing(number):
    try:
        with urlopen(Request(LISTING.format(number), headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as response:
            return response.read(3_000_000).decode('utf-8', 'replace')
    except HTTPError as error:
        if error.code in (403, 404, 410):
            return ''
        raise


def listed_slugs(year, read_page=read_listing, pages=260):
    """Event addresses of UFC.com's list of past events (newest first) down to the start of that year, keeping those
    that are not dated in another year."""
    slugs, empty = [], 0
    oldest = datetime(year, 1, 1, tzinfo=timezone.utc).timestamp()
    for number in range(pages):
        page = read_page(number)
        found = [s for s in dict.fromkeys(EVENT_LINK.findall(page or '')) if s not in slugs]
        stamps = [int(s) for s in STAMP.findall(page or '')]
        slugs += found
        empty = 0 if found else empty + 1
        if empty >= 3 or (stamps and max(stamps) < oldest):
            break
    keep = []
    for slug in slugs:
        if numbered(slug):
            continue   # Numbered cards are tried by number.
        years = {int(y) for y in re.findall(r'(?<!\d)(20\d\d)(?!\d)', slug)}
        if not years or year in years:
            keep.append(slug)
    return keep


def candidates(year, numbers, listed=()):
    slugs = [f'ufc-{n}' for n in numbers] + [s for s in listed if s not in numbers]
    day = date(year, 1, 1)
    while day.year == year >= WHOLE_BEFORE:   # Earlier cards never had dated addresses.
        slugs.append(f'ufc-fight-night-{MONTHS[day.month - 1]}-{day.day:02d}-{year}')
        day += timedelta(days=1)
    return list(dict.fromkeys(slugs))


def parse_event(page, slug, year, lenient=False, live=False):
    """Completed bouts of one official card, or None if it is not a finished card of that year. lenient (only for
    the older fights kept for their videos): fights outside the card sections, which some 2020 pages lack, and a bout
    listed twice merged into one instead of refusing the page. live (only for the results during the event,
    live_results.py): the card may not have started its main card yet."""
    parser = html.Parser()
    parser.feed(page)
    root = parser.root
    times = root.find('c-event-fight-card-broadcaster__time') + root.find('c-hero__headline-suffix')
    stamp = next((n.attrs.get('data-timestamp') for n in times if n.attrs.get('data-timestamp')), None)
    if not stamp:
        if numbered(slug):
            NOTES.append(f'{slug}: la página no indica la fecha del evento')
        return None
    start = recovered.start(slug, datetime.fromtimestamp(int(stamp), timezone.utc))
    if start.year != year or (start > datetime.now(timezone.utc) and not live):
        return None
    number = slug[4:] if numbered(slug) else None
    bouts, card_bouts, incomplete = [], [], 0
    groups = [(section, [fight for card in root.find(id=card_id) for fight in card.find('c-listing-fight')])
              for card_id, section in (('main-card', 'main'), ('prelims-card', 'prelims'), ('early-prelims', 'early-prelims'))]
    if lenient and not any(fights for _, fights in groups):
        groups = [('main', root.find('c-listing-fight'))]
    for section, fights in groups:
        for fight in fights:
            red = html.first(fight, 'c-listing-fight__corner-name--red')
            blue = html.first(fight, 'c-listing-fight__corner-name--blue')
            division = html.first(fight, 'c-listing-fight__class-text')
            if not live:   # The live results must keep the names of the announced card.
                red, blue = homonyms.tell_apart(red, division), homonyms.tell_apart(blue, division)
                red, blue = recovered.names(slug, red, blue)
            corners = [fight.find('c-listing-fight__corner--' + c) for c in ('red', 'blue')]
            wins = [bool(c and c[0].find('c-listing-fight__outcome--win')) for c in corners]
            draw = bool(fight.find('c-listing-fight__outcome--draw'))
            no_contest = bool(fight.find('c-listing-fight__outcome--nc'))
            # UFC.com marks no winner in no contests; the method says it («Could Not Continue» after an
            # accidental foul, «Overturned» when a result was later changed to a no contest).
            if not (any(wins) or draw or no_contest) and NO_CONTEST.search(html.first(fight, 'method') or ''):
                no_contest = True
            saved = None if live else recovered.result(slug, red, blue, any(wins) or draw or no_contest)
            division = division or (saved or {}).get('division', '')
            if saved and saved.get('outcome') == 'cancelled':
                card_bouts.append({'red': red, 'blue': blue, 'section': section, 'division': division,
                                   'winner': None, 'outcome': CANCELLED, 'method': '', 'round': '', 'time': ''})
                continue
            if saved:
                wins, draw, no_contest = [saved['winner'] == red, saved['winner'] == blue], saved.get('outcome') == 'draw', saved.get('outcome') == 'nc'
            if not red or not blue or red == blue or sum(wins) > 1 or not (any(wins) or draw or no_contest):
                incomplete += 1
                # What the page shows for this bout, to adapt the reader if UFC marks it another way.
                marks = sorted({c for node in [fight, *fight.find('c-listing-fight__outcome')] for c in node.attrs.get('class', '').split() if 'outcome' in c or 'result' in c})
                texts = [n.text() for n in fight.find('c-listing-fight__outcome')] + [html.first(fight, k) for k in ('method', 'round', 'time')]
                NOTES.append(f'{slug}: sin resultado completo: {red} vs {blue} · marcas {marks} · textos {texts}')
                # The bout stays on the card (it may be the headliner), without a result: never guessed.
                if red and blue and red != blue:
                    card_bouts.append({'red': red, 'blue': blue, 'section': section, 'division': division,
                                       'winner': None, 'outcome': UNPUBLISHED, 'method': '', 'round': '', 'time': ''})
                continue
            result = 'red' if wins[0] else 'blue' if wins[1] else 'draw' if draw else 'nc'
            method, round_, time = ((saved or {}).get(k) or html.first(fight, k) for k in ('method', 'round', 'time'))
            bouts.append({'date': start.isoformat(), 'event': slug, 'title': f'UFC {number}' if number else 'UFC Fight Night',
                          'red': red, 'blue': blue, 'result': result, 'method': method or None, 'round': round_ or None})
            # The same bout in the shape of the events feed, for the season archive.
            winner = red if result == 'red' else blue if result == 'blue' else None
            awards = html.bonuses(fight, red, blue, winner)
            card_bouts.append({'red': red, 'blue': blue, 'section': section, 'division': division,
                         'winner': winner,
                         'outcome': 'Empate' if result == 'draw' else 'Sin resultado (No contest)' if result == 'nc' else None,
                         'method': method, 'round': round_, 'time': time, **({'bonuses': awards} if awards else {})})
    if len({frozenset((b['red'], b['blue'])) for b in bouts}) != len(bouts):
        if not lenient:
            raise ValueError(f'{slug}: duplicate bouts')
        unique = lambda items: list({frozenset((b['red'], b['blue'])): b for b in reversed(items)}.values())[::-1]
        bouts, card_bouts = unique(bouts), unique(card_bouts)
    if card_bouts and not live:
        recovered.sort_sections(slug, card_bouts)
        for b in recovered.restore(slug, card_bouts):
            bouts.append({'date': start.isoformat(), 'event': slug, 'title': f'UFC {number}' if number else 'UFC Fight Night', 'red': b['red'], 'blue': b['blue'],
                          'result': 'red' if b['winner'] == b['red'] else 'blue' if b['winner'] else 'nc', 'method': b['method'] or None, 'round': b['round'] or None})
        if slug in recovered.DATA.get('headliners', {}):
            recovered.headliner_first(slug, card_bouts)
    event = None
    if card_bouts:
        event = {'id': slug, 'number': int(number) if number else None, 'eventKind': 'numbered' if number else 'fight-night',
                 'title': f'UFC {number}' if number else 'UFC Fight Night',
                 'subtitle': f"{card_bouts[0]['red']} vs {card_bouts[0]['blue']}",
                 'status': 'completed', 'date': start.isoformat(),
                 'location': recovered.place(slug, html.first(root, 'field--name-venue')) or 'Recinto no indicado', 'type': 'official',
                 'source': UFC + slug, 'checkedAt': datetime.now(timezone.utc).date().isoformat(),
                 'bouts': card_bouts, 'poster': None, 'posterAlt': None}
        if not live and recovered.add_bonuses(slug, card_bouts):
            event['bonusSource'] = recovered.bonus_source(slug)
    return {'slug': slug, 'date': start.isoformat(), 'bouts': bouts, 'incomplete': incomplete, 'event': event, 'page': page}


def import_year(year, numbers, read=fetch, workers=4, listed=()):
    events, missing, slugs = [], 0, candidates(year, numbers, listed)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for slug, page in zip(slugs, pool.map(lambda s: (read(s)), slugs)):
            if page is None:
                missing += 1
                continue
            # Older pages (before 2021) list some bouts twice and miss some sections: read them as the video import does.
            event = parse_event(page, slug, year, lenient=year < LISTED_BEFORE)
            if event:
                events.append(event)
            elif slug in listed:
                # A listed address that gave no card of that year: its date and what the page shows, to adapt the reader.
                stamp = re.search(r'data-(?:main-card-)?timestamp="(\d{9,11})"', page)
                when = datetime.fromtimestamp(int(stamp[1]), timezone.utc).date() if stamp else 'sin fecha'
                NOTES.append(f"{slug}: de la lista, sin velada leída ({when}; {len(re.findall('c-listing-fight__corner-name--red', page))} combates en la página)")
    return sorted(events, key=lambda e: e['date']), missing


def check_season(events, year):
    """A season has dozens of cards with full results; refuse anything that looks partial. Before 2021 UFC.com left
    many results unpublished: a card with only a few results is kept (the rest show «Resultado no publicado por
    UFC» on it), and the season needs fewer results in all."""
    bouts = sum(len(e['bouts']) for e in events)
    old = year < LISTED_BEFORE
    problems = [] if old else [f"{e['slug']}: solo {len(e['bouts'])} combates con resultado" for e in events if len(e['bouts']) < 5]
    # Before 2015 UFC.com's list leaves out the cards broadcast as «UFC on FOX / FX / Fuel TV»: fewer cards are found.
    # From 2005 to 2007 UFC held between ten and nineteen a year.
    fewest = 10 if year < 2008 else 20 if year < 2015 else 30
    if not fewest <= len(events) <= 60:
        problems.append(f'{len(events)} veladas encontradas en {year} (se esperan {fewest}-60)')
    least = 75 if year < 2008 else 200 if old else 350
    if bouts < least:
        problems.append(f'{bouts} combates con resultado (se esperan {least} o más)')
    return problems


def merge(history, events):
    key = lambda b: f"{b['event']}|{b['red']}|{b['blue']}"
    saved = {key(b): b for b in history['bouts']}
    added = 0
    for event in events:
        for bout in event['bouts']:
            if key(bout) not in saved:
                added += 1
            saved.setdefault(key(bout), bout)   # Never overwrite a result already saved from the live feed.
    bouts = sorted(saved.values(), key=lambda b: (b['date'], key(b)), reverse=True)
    return {**history, 'bouts': bouts}, added


def write(history):
    HISTORY.write_text('{"schemaVersion":1,"source":"UFC","bouts":[\n' + ',\n'.join(json.dumps(b, ensure_ascii=False, separators=(',', ':')) for b in history['bouts']) + '\n]}\n')


IMAGE_HOSTS = ('www.ufc.com', 'ufc.com', 'dmxg5wxfqgb4u.cloudfront.net')
GENERIC_IMAGE = re.compile(r'logo|social|share|placeholder|/themes/', re.I)   # And any image used by several cards (archive_posters).


def page_image(page):
    """Before 2021 many event pages carry no event art: the image of their page header (a photo of the night, or the
    event art in 2019-2020), else the one the page gives for sharing (og:image). Only UFC's own hosts, never a
    generic site image. None when there is none."""
    found = []
    hero = re.search(r'class="[^"]*c-hero[^"]*".{0,4000}', page, re.S)
    if hero:
        found += [v.split(',')[0].strip().split(' ')[0] for v in re.findall(r'(?:data-srcset|srcset|data-src|src)="([^"]+)"', hero.group(0))]
    found += re.findall(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', page)
    found += re.findall(r'<meta[^>]+content="([^"]+)"[^>]+property="og:image"', page)
    for url in found:
        url = url.replace('&amp;', '&')
        url = 'https://www.ufc.com' + url if url.startswith('/') else url
        host = re.match(r'https://([^/]+)/', url)
        if host and host.group(1) in IMAGE_HOSTS and re.search(r'\.(?:jpe?g|png|webp)(?:\?|$)', url, re.I) and not GENERIC_IMAGE.search(url):
            return url
    return None


def save_page_image(card, url, read_public):
    body = read_public(url, 4_000_000)
    if not (body.startswith(b'\xff\xd8\xff') or body.startswith(b'\x89PNG\r\n\x1a\n') or (body.startswith(b'RIFF') and body[8:12] == b'WEBP')):
        raise ValueError('Invalid image')
    POSTERS.mkdir(parents=True, exist_ok=True)
    (POSTERS / f"{card['id']}.jpg").write_bytes(body)
    card.update(poster=f"assets/images/events/{card['id']}.jpg", posterSource=url, posterAlt=f"Imagen de {card['title']} publicada por UFC")


def archive_posters(cards, events, dry_run=False):
    """Official event art, saved like the current season's posters. A missing poster never blocks the import."""
    pages = {e['slug']: e['page'] for e in events}
    previous = {e['id']: e for season in read_archive().get('seasons', {}).values() for e in season.get('events', [])}
    saved = 0
    for card in cards:
        prior = previous.get(card['id'], {})
        card.update(poster=prior.get('poster'), posterAlt=prior.get('posterAlt'), posterSource=prior.get('posterSource'))
        try:
            posters.save_event_poster(card, pages[card['id']], POSTERS, read_public=(lambda url, size: b'\xff\xd8\xff') if dry_run else posters.public_bytes)
        except Exception as error:  # Optional image: keep the card.
            print(f"::warning::Sin póster para {card['id']}: {type(error).__name__}")
        saved += bool(card.get('poster'))
    # Older cards without event art: the image their page shows, unless the same one serves several cards (generic).
    fallback = {card['id']: page_image(pages[card['id']]) for card in cards if not card.get('poster') and int(card['date'][:4]) < LISTED_BEFORE}
    shared = {url for url in fallback.values() if url and list(fallback.values()).count(url) > 1}
    for card in cards:
        url = fallback.get(card['id'])
        if not url or url in shared:
            continue
        try:
            if dry_run:
                card['posterSource'] = url   # Counted, nothing downloaded.
            else:
                save_page_image(card, url, posters.public_bytes)
            saved += 1
        except Exception as error:
            print(f"::warning::Sin imagen para {card['id']}: {type(error).__name__}")
    for card in cards:
        if not card.get('poster') and not card.get('posterSource') and '--dry-run' in sys.argv:
            # What the page header shows instead, to adapt the reader to older pages.
            hero = re.search(r'class="[^"]*c-hero[^"]*".{0,4000}', pages[card['id']], re.S)
            images = re.findall(r'(?:src|srcset|data-src)="([^"]+)"', hero.group(0)) if hero else []
            print(f"  · Sin póster {card['id']}: {images[:3] or 'ninguna imagen en la cabecera'}")
    return saved


def read_archive():
    try:
        return json.loads(ARCHIVE.read_text())
    except (OSError, ValueError):
        return {'schemaVersion': 1, 'source': 'UFC', 'seasons': {}}


def write_archive(year, cards):
    archive = read_archive()
    archive.setdefault('seasons', {})[str(year)] = {'events': sorted(cards, key=lambda e: e['date'], reverse=True)}
    archive['seasons'] = dict(sorted(archive['seasons'].items(), reverse=True))
    ARCHIVE.write_text(json.dumps(archive, ensure_ascii=False, indent=1) + '\n')


def main():
    year = int(sys.argv[1])
    # Numbered cards of each season (the date check discards any that fall in another year).
    numbers = NUMBERED.get(year, range(0))
    listed = listed_slugs(year) if WHOLE_BEFORE <= year < LISTED_BEFORE else ()
    if listed:
        print(f'{len(listed)} direcciones de la lista de eventos de UFC.com que pueden ser de {year}')
    events, missing = import_year(year, numbers, listed=list(dict.fromkeys([*listed, *UNLISTED.get(year, ())])))
    if year < LISTED_BEFORE:
        # Some older cards' pages on UFC.com show no result at all: left out (with a notice) instead of stopping the season.
        empty = [e for e in events if not e['bouts']]
        for event in empty:
            print(f"::warning::{event['slug']}: UFC.com no publica ningún resultado de esta velada; se deja fuera")
        events = [e for e in events if e['bouts']]
        if len(empty) > 8:
            print(f'::error::{len(empty)} veladas sin ningún resultado: demasiadas, no se guarda nada')
            return 1
    for event in events:
        print(f"{event['date'][:10]} {event['slug']}: {len(event['bouts'])} combates" + (f" ({event['incomplete']} sin resultado completo)" if event['incomplete'] else ''))
    print(f'{len(events)} veladas de {year}, {sum(len(e["bouts"]) for e in events)} combates; {missing} direcciones sin velada')
    for note in NOTES:
        print(f'::notice::{note}')
    found = {e['slug'] for e in events}
    for slug in (f'ufc-{n}' for n in numbers):
        if slug not in found and not any(note.startswith(slug + ':') for note in NOTES):
            print(f'::notice::{slug}: no es de {year} o no tiene combates con resultado')
    problems = check_season(events, year)
    for problem in problems:
        print(f'::error::{problem}')
    if problems:
        return 1
    history, added = merge(json.loads(HISTORY.read_text()), events)
    print(f'{added} combates nuevos en el historial')
    cards = [e['event'] for e in events if e['event']]
    if '--dry-run' not in sys.argv:
        write(history)
        saved = archive_posters(cards, events)
        write_archive(year, cards)
        print(f'{len(cards)} carteleras de {year} en el archivo ({saved} pósteres)')
    else:
        saved = archive_posters(cards, events, dry_run=True)
        print(f'{len(cards)} carteleras de {year} irían al archivo ({saved} con póster)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
