#!/usr/bin/env python3
"""Compare every saved card with its official UFC.com page and print the bouts one has and the other lacks.

Changes nothing. UFC.com is only reachable from GitHub Actions: run it with the workflow «Revisar bonos de veladas» and
«--missing» as its input. One «AUDIT {json}» line per card with differences:
  missing  bouts on UFC.com that the site lacks: names, profile addresses (a deleted name keeps its link), marks, method
  extra    saved bouts that UFC.com's page no longer shows
  sections bouts of the page per section (0 everywhere: UFC.com's page has no card)
Add event addresses after --missing to read cards that are not saved yet (every bout is printed).
"""
from concurrent.futures import ThreadPoolExecutor
import base64
import gzip
from datetime import date, timedelta
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('card_extras', ROOT / 'scripts/import-card-extras.py')
extras = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extras)
spec = importlib.util.spec_from_file_location('history_year', ROOT / 'scripts/import-history-year.py')
history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(history)
html, tell_apart = history.html, history.homonyms.tell_apart
SECTIONS = (('main-card', 'main'), ('prelims-card', 'prelims'), ('early-prelims', 'early-prelims'))
fold = lambda name: re.sub(r'\W+', '', (name or '').casefold())


def athlete(fight, corner):
    for node in fight.find('c-listing-fight__corner-name--' + corner):
        for child in [node, *[c for c in node.children if not isinstance(c, str)]]:
            found = re.search(r'/athlete/([^/?#"]+)', child.attrs.get('href') or '')
            if found:
                return found[1]
    return None


def page_bouts(page):
    parser = html.Parser()
    parser.feed(page)
    bouts, seen, counts = [], set(), {}
    groups = [(section, [f for card in parser.root.find(id=card_id) for f in card.find('c-listing-fight')]) for card_id, section in SECTIONS]
    groups.append(('outside', parser.root.find('c-listing-fight')))
    for section, fights in groups:
        for fight in fights:
            division = html.first(fight, 'c-listing-fight__class-text')
            red, blue = (tell_apart(html.first(fight, 'c-listing-fight__corner-name--' + c), division) for c in ('red', 'blue'))
            key = (fight.attrs.get('data-fmid') or '', fold(red), fold(blue))
            if key in seen or not any(key):
                continue
            seen.add(key)
            counts[section] = counts.get(section, 0) + 1
            marks = [html.first(fight.find('c-listing-fight__corner--' + c)[0], 'c-listing-fight__outcome') if fight.find('c-listing-fight__corner--' + c) else '' for c in ('red', 'blue')]
            bouts.append({'red': red, 'blue': blue, 'links': [athlete(fight, 'red'), athlete(fight, 'blue')], 'section': section, 'division': division,
                          'marks': marks, 'end': [html.first(fight, k) for k in ('method', 'round', 'time')]})
    return bouts, counts


def compare(saved, page):
    """Bouts of the page without a saved bout of the same two fighters, and the other way round."""
    bouts, counts = page_bouts(page)
    pair = lambda b: frozenset((fold(b['red']), fold(b['blue'])))
    ours, theirs = {pair(b) for b in saved}, {pair(b) for b in bouts}
    return {'saved': len(saved), 'page': len(bouts), 'sections': counts, 'missing': [b for b in bouts if pair(b) not in ours],
            'extra': [f"{b['red']} vs {b['blue']}" for b in saved if pair(b) not in theirs]}


def clues(card, page):
    """What UFC.com still says about the opponents whose name it deleted: the bout's markup for that corner (photo, result)
    and the results listed on the other fighter's own profile."""
    parser = html.Parser()
    parser.feed(page)
    out = []
    for bout in compare(card['bouts'], page)['missing']:
        if bout['red'] and bout['blue']:
            continue
        slug, known = next(x for x in zip(bout['links'], (bout['red'], bout['blue'])) if x[1])
        side = 'blue' if bout['red'] else 'red'
        fight = next(f for f in parser.root.find('c-listing-fight') if html.first(f, 'c-listing-fight__corner-name--' + ('red' if side == 'blue' else 'blue')) == known)
        corner = {c: ' '.join(walk(fight.find('c-listing-fight__corner--' + c))) for c in ('red', 'blue')}
        results = []
        for number in range(6):
            profile = extras.fetch(f'https://www.ufc.com/athlete/{slug}?page={number}') if slug else None
            found = [re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', x)).strip() for x in re.findall(r'c-card-event--athlete-results__info">(.{0,1500}?)c-card-event--athlete-results__(?:actions|results)', profile or '', re.S)]
            if not found:
                break
            results += [x for x in found if x not in results]
        out.append({'event': card['id'], 'date': card['date'][:10], 'known': known, 'slug': slug, 'side': side, 'corner': corner, 'end': bout['end'],
                    'profile': [x for x in results if card['date'][:4] in x or str(int(card['date'][:4]) - 1) in x]})
    return out


ESPN = 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?limit=100&dates={}'
WHOLE = ('ufc-fight-night-may-13-2020', 'ufc-fight-night-raleigh-january-25-blaydes-jds', 'ufc-fight-night-june-29-2019-minneapolis',
         'ufc-fight-night-june-22-2019', 'fight-night-utica-2018')
WHOLE_DATES = ('2020-05-13', '2020-01-25', '2019-06-29', '2019-06-22', '2018-06-01')


def second_source(day):
    """ESPN's public results of the UFC cards of a date and the day before (saved dates are in UTC)."""
    start = date.fromisoformat(day)
    body = extras.fetch(ESPN.format(f'{start - timedelta(days=1):%Y%m%d}-{start:%Y%m%d}'))
    if body is None:
        return {'date': day, 'error': True}
    return {'date': day, 'events': [{'name': e.get('name'), 'date': e.get('date'), 'bouts': [
        {'names': [c.get('athlete', {}).get('displayName') for c in b.get('competitors', [])], 'wins': [c.get('winner') for c in b.get('competitors', [])],
         'type': (b.get('type') or {}).get('abbreviation'), 'round': (b.get('status') or {}).get('period'), 'clock': (b.get('status') or {}).get('displayClock'),
         'how': [d.get('type', {}).get('text') for d in b.get('details', [])][:3]} for b in e.get('competitions', [])]} for e in json.loads(body).get('events', [])]}


CORE = 'https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc/events/{}/competitions/{}/status'


def unpublished(card):
    """For a card with bouts UFC.com gives no result for: what its page still shows and the second source's bouts."""
    text = extras.fetch(card['source']) or ''
    bouts, _ = page_bouts(text)
    parser = html.Parser()
    parser.feed(text)
    pair = lambda b: frozenset((fold(b['red']), fold(b['blue'])))
    marks = {}
    for fight in parser.root.find('c-listing-fight'):
        names = [html.first(fight, 'c-listing-fight__corner-name--' + c) for c in ('red', 'blue')]
        marks[frozenset(map(fold, names))] = {fold(n): [o for o in ('win', 'loss', 'draw', 'nc') for c in fight.find('c-listing-fight__corner--' + corner) if c.find('c-listing-fight__outcome--' + o)] for n, corner in zip(names, ('red', 'blue'))}
    page = {pair(b): b['end'] for b in bouts}
    start = date.fromisoformat(card['date'][:10])
    body = extras.fetch(ESPN.format(f'{start - timedelta(days=2):%Y%m%d}-{start + timedelta(days=1):%Y%m%d}'))
    events = []
    for event in json.loads(body or '{}').get('events', []):
        found = []
        for bout in event.get('competitions', []):
            status = json.loads(extras.fetch(CORE.format(event['id'], bout['id'])) or '{}')
            found.append({'names': [c.get('athlete', {}).get('displayName') for c in bout.get('competitors', [])], 'wins': [c.get('winner') for c in bout.get('competitors', [])],
                          'round': (bout.get('status') or {}).get('period'), 'clock': (bout.get('status') or {}).get('displayClock'), 'result': status.get('result')})
        events.append({'name': event.get('name'), 'date': event.get('date'), 'bouts': found})
    return {'event': card['id'], 'date': card['date'][:10], 'events': events, 'bouts': [
        {'red': b['red'], 'blue': b['blue'], 'end': page.get(pair(b)), 'marks': [marks.get(pair(b), {}).get(fold(b[c])) for c in ('red', 'blue')]}
        for b in card['bouts'] if b.get('outcome') == history.UNPUBLISHED]}


def walk(nodes):
    """Classes, image addresses and texts of some nodes, in short."""
    for node in nodes:
        for key in ('class', 'src', 'alt', 'href'):
            value = node.attrs.get(key)
            if value and (key != 'class' or 'outcome' in value):
                yield f'{key}={value[-110:]}'
        yield from walk([c for c in node.children if not isinstance(c, str)])


def main(slugs):
    if slugs[:1] == ['second-source']:
        with ThreadPoolExecutor(max_workers=3) as pool:
            for found in pool.map(second_source, [*WHOLE_DATES, *slugs[1:]]):
                print('SECOND ' + json.dumps(found, ensure_ascii=False))
        return
    if slugs[:1] == ['recovered']:   # The cards with recovered bouts, read by the season import; new cards with their image.
        saved = {c['id']: c for c in json.loads(extras.ARCHIVE.read_text())['seasons'].values() for c in c['events']}
        for slug in sorted({*history.recovered.DATA['names'], *history.recovered.DATA['results']}):
            page = extras.fetch('https://www.ufc.com/event/' + slug) or ''
            season = int((saved[slug]['date'] if slug in saved else re.search(r'20[12]\d', slug + WHOLE_DATES[WHOLE.index(slug)])[0])[:4])
            event = history.parse_event(page, slug, season, lenient=True)
            print('CARD ' + json.dumps({'id': slug, 'event': event and event['event'], 'history': event and event['bouts'], 'incomplete': event and event['incomplete']}, ensure_ascii=False))
            if slug not in saved:
                image = history.page_image(page)
                print('IMAGE ' + json.dumps({'id': slug, 'url': image, 'stamps': history.STAMP.findall(page)[:3]}))
                if image:
                    data = base64.b64encode(history.posters.public_bytes(image, 4_000_000)).decode()
                    for i in range(0, len(data), 60_000):
                        print(f'BYTES {slug} {data[i:i + 60_000]}')
        print('NOTES ' + json.dumps(history.NOTES, ensure_ascii=False))
        return
    if slugs[:1] == ['new-profiles']:   # What the import of past seasons' profiles would change here, as a compressed patch (photos included).
        python, scripts = sys.executable, ROOT / 'scripts'
        subprocess.run([python, '-m', 'pip', 'install', '--quiet', 'pillow==12.0.0'], check=True)
        for command in (*([] if slugs[1:] == ['photos'] else [['import-season-fighters.py', '--archive']]), ['localize-photos.py'], ['optimize-images.py']):   # «new-profiles photos»: only the photos.
            print('RUN ' + command[0], flush=True)
            subprocess.run([python, str(scripts / command[0]), *command[1:]], cwd=ROOT, check=True)
        subprocess.run(['git', 'add', '-A', 'assets', 'docs'], cwd=ROOT, check=True)
        patch = subprocess.run(['git', 'diff', '--cached', '--binary'], cwd=ROOT, check=True, capture_output=True).stdout
        data = base64.b64encode(gzip.compress(patch)).decode()
        for i in range(0, len(data), 60_000):
            print('PATCH ' + data[i:i + 60_000])
        return
    if slugs[:1] == ['unlisted']:   # The cards of UNLISTED that are not saved yet, read by the season import, with their image.
        saved = {c['id'] for season in json.loads(extras.ARCHIVE.read_text())['seasons'].values() for c in season['events']}
        for year, names in history.UNLISTED.items():
            for slug in names:
                page = None if slug in saved else history.fetch(slug)
                event = page and history.parse_event(page, slug, year, lenient=year < history.LISTED_BEFORE)
                if not event:
                    print(f'NONE {slug} {bool(page)} {history.STAMP.findall(page or "")[:3]}')
                    continue
                history.archive_posters([event['event']], [event])
                print('CARD ' + json.dumps({'id': slug, 'event': event['event'], 'history': event['bouts'], 'incomplete': event['incomplete']}, ensure_ascii=False))
                if event['event'].get('poster'):
                    data = base64.b64encode((ROOT / event['event']['poster']).read_bytes()).decode()
                    for i in range(0, len(data), 60_000):
                        print(f'BYTES {slug} {data[i:i + 60_000]}')
        print('NOTES ' + json.dumps(history.NOTES, ensure_ascii=False))
        return
    if slugs[:1] == ['seasons']:   # Whole seasons read by the season import, with their images (nothing is saved): seasons 2010 2011
        for year in map(int, slugs[1:]):
            events, _ = history.import_year(year, history.NUMBERED[year], listed=history.UNLISTED[year])
            history.archive_posters([e['event'] for e in events if e['event']], events)
            for event in events:
                print('CARD ' + json.dumps({'id': event['slug'], 'event': event['event'], 'history': event['bouts'], 'incomplete': event['incomplete']}, ensure_ascii=False))
                if event['event'] and event['event'].get('poster'):
                    data = base64.b64encode((ROOT / event['event']['poster']).read_bytes()).decode()
                    for i in range(0, len(data), 60_000):
                        print(f"BYTES {event['slug']} {data[i:i + 60_000]}")
        print('NOTES ' + json.dumps(history.NOTES, ensure_ascii=False))
        return
    if slugs[:1] == ['find-cards']:   # Every address UFC.com may have for the cards of some seasons: find-cards 2010 2012 <athlete> …
        first, last, athletes = int(slugs[1]), int(slugs[2]), slugs[3:]
        read, pages = {}, history.read_listing
        with ThreadPoolExecutor(max_workers=4) as pool:
            for start in range(0, 260, 20):   # The list of past events, twenty pages at a time.
                read.update(zip(range(start, start + 20), pool.map(pages, range(start, start + 20))))
                if not any(history.EVENT_LINK.search(read[n]) for n in range(start + 17, start + 20)):
                    break
            found = {s: 'lista' for year in range(first, last + 1) for s in history.listed_slugs(year, lambda n: read.get(n, ''))}
            for name, body in ((n, b) for n in athletes for b in pool.map(lambda i: extras.fetch(f'https://www.ufc.com/athlete/{n}?page={i}') or '', range(8))):
                for slug in re.findall(r'/event/([\w-]+)', body):
                    found.setdefault(slug, name)
            guesses = [f'ufc-{n}' for y in range(first, last + 1) for n in history.NUMBERED.get(y, ())] + [f'{a}{n}' for n in range(1, 7) for a in ('fx', 'fox', 'fuel', 'versus', 'ufc-fx-', 'ufc-fox-', 'ufc-fuel-tv-', 'ufc-versus-', 'ufc-live-')]
            guesses += [f'{a}{n}{b}' for n in range(11, 17) for a, b in (('tuf', '-finale'), ('tuf-', '-finale'), ('the-ultimate-fighter-', '-finale'))] + [f'{a}{n}' for n in range(20, 26) for a in ('ufc-fight-night-', 'ufn', 'fight-night-')]
            for slug in guesses:
                found.setdefault(slug, 'probada')
            def look(slug):
                try:
                    with history.urlopen(history.Request(history.UFC + slug, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as response:
                        return response.geturl(), response.read(3_000_000).decode('utf-8', 'replace')
                except Exception as error:
                    return str(error), ''
            for slug, (final, page) in zip(found, pool.map(look, found)):
                stamps = [int(s) for s in history.STAMP.findall(page)]
                when = str(history.datetime.fromtimestamp(stamps[0], history.timezone.utc)) if stamps else ''
                if '/event/' in final and (not when or first <= int(when[:4]) <= last):
                    bouts, counts = page_bouts(page)
                    print('FOUND ' + json.dumps({'slug': slug, 'by': found[slug], 'final': final, 'date': when, 'sections': counts, 'top': [f"{b['red']} vs {b['blue']}" for b in bouts[:2]], 'n': len(bouts)}, ensure_ascii=False))
        print(f'{len(found)} direcciones')
        return
    if slugs[:1] == ['event-links']:   # The cards a fighter's profile links to, with the text of each result: event-links <athlete> …
        def links(name):
            found = {}
            for number in range(9):
                body = extras.fetch(f'https://www.ufc.com/athlete/{name}?page={number}') or ''
                blocks = body.split('c-card-event--athlete-results__info">')[1:]
                if not blocks:
                    break
                for block in blocks:
                    text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', block[:1500])).strip()[:90]
                    cards = re.findall(r'/event/([\w-]+)', block[:6000])
                    for link in cards:
                        found.setdefault(link, text)
                    if not cards:   # A result without its card: every address it has.
                        found['? ' + text[:60]] = re.findall(r'href="([^"]+)"', block[:3000])[:4]
            return found
        with ThreadPoolExecutor(max_workers=4) as pool:
            for name, found in zip(slugs[1:], pool.map(links, slugs[1:])):
                print('LINKS ' + json.dumps({'athlete': name, 'events': found}, ensure_ascii=False))
        return
    if slugs[:1] == ['full']:   # Whole cards of the second source: section, place and how each bout ended: full <event> …
        def full(event):
            data = json.loads(extras.fetch(CORE.split('/competitions')[0].format(event)) or '{}')
            bouts = [{'id': b['id'], 'segment': b.get('cardSegment'), 'match': b.get('matchNumber'), 'type': (b.get('type') or {}).get('text'), 'title': b.get('types') or b.get('titleFight'),
                      'result': json.loads(extras.fetch(CORE.format(event, b['id'])) or '{}').get('result')} for b in data.get('competitions', [])]
            venues = [json.loads(extras.fetch(v['$ref'].replace('http://', 'https://')) or '{}') if '$ref' in v else v for v in data.get('venues', [])]
            return {'event': event, 'name': data.get('name'), 'date': data.get('date'), 'venues': [[v.get('fullName'), v.get('address')] for v in venues], 'bouts': bouts}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for card in pool.map(full, slugs[1:]):
                print('FULL ' + json.dumps(card, ensure_ascii=False))
        return
    if slugs[:1] == ['second-athletes']:   # The second source's profile of the fighters of a date's card: second-athletes 2020-12-13/Santos …
        def athlete(item):
            day, word = item.split('/')
            body = json.loads(extras.fetch(ESPN.format(f"{date.fromisoformat(day) - timedelta(days=1):%Y%m%d}-{day.replace('-', '')}")) or '{}')
            ids = {c['id'] for e in body.get('events', []) for b in e.get('competitions', []) for c in b.get('competitors', []) if word in fold((c.get('athlete') or {}).get('displayName'))}
            found = []
            for n in sorted(ids):
                base = f'https://sports.core.api.espn.com/v2/sports/mma/athletes/{n}'
                found.append({k: json.loads(extras.fetch(base + path) or '{}') for k, path in (('athlete', ''), ('records', '/records'), ('statistics', '/statistics'))})
            return {'item': item, 'ids': sorted(ids), 'found': found}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for found in pool.map(athlete, slugs[1:]):
                print('ATHLETE ' + json.dumps(found, ensure_ascii=False))
        return
    if slugs[:1] == ['read-profiles']:   # The profile the import would save from some UFC.com addresses: read-profiles <address>/<Name_Surname> …
        spec = importlib.util.spec_from_file_location('season_fighters', ROOT / 'scripts/import-season-fighters.py')
        season = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(season)
        def profile(item):
            slug, name = item.split('/')
            athlete = {'id': 'ufc-' + slug, 'name': name.replace('_', ' '), 'aliases': [name.replace('_', ' ')], 'source': 'https://www.ufc.com/athlete/' + slug}
            try:
                return {'item': item, 'profile': season.verified_profile(season.fetch(athlete['source']), athlete, date.today().isoformat())}
            except Exception as error:
                return {'item': item, 'error': f'{type(error).__name__}: {error}'}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for found in pool.map(profile, slugs[1:]):
                print('PROFILE ' + json.dumps(found, ensure_ascii=False))
        return
    if slugs[:1] == ['second-bouts']:   # Every bout the second source counts in a career: second-bouts <athlete id> …
        def career(n):
            log = json.loads(extras.fetch(f'https://site.web.api.espn.com/apis/common/v3/sports/mma/athletes/{n}/eventlog') or extras.fetch(f'https://sports.core.api.espn.com/v2/sports/mma/athletes/{n}/eventlog?limit=100') or '{}')
            return {'id': n, 'log': log}
        for n in slugs[1:]:
            print('CAREER ' + json.dumps(career(n), ensure_ascii=False)[:60_000])
        return
    if slugs[:1] == ['second-records']:   # The second source's record and portrait of every past fighter of the catalogue, found through their bouts.
        spec = importlib.util.spec_from_file_location('overturned', ROOT / 'scripts/review-overturned-results.py')
        review = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(review)
        fighters = json.loads((ROOT / 'assets/js/fighter-directory-data.js').read_text().split('export const additionalFighters = ', 1)[1].strip().removesuffix(';'))
        owner = {n: f['id'] for f in fighters if f.get('lastUfcFight') for n in [f['name'], *(f.get('aliases') or [])]}
        cards = [c for path in (review.FEED, review.ARCHIVE) for c in review.cards_of(json.loads((ROOT / path).read_text())) if c.get('bouts') and c.get('status', 'completed') == 'completed']
        days = [review.moment(c['date']) for c in cards]
        ids = {}   # The source reader keeps no athlete ids: its pages are read here once more, by bout.
        def keep(url):
            data = review.fetch(url)
            for b in (b for e in data.get('events', []) for b in e.get('competitions', [])):
                ids[b['id']] = [c.get('id') for c in b.get('competitors', [])]
            return data
        source = review.read_source(min(days) - timedelta(days=2), max(days) + timedelta(days=2), keep)
        votes = {}
        for card in cards:
            near = [s for s in source if abs(review.moment(s['date']) - review.moment(card['date'])) < timedelta(days=3)]
            for bout in card['bouts']:
                for other in (o for s in near for o in s['bouts']):
                    order = review.sides(bout, other['names'])
                    for corner, i in zip(('red', 'blue'), order or ()):
                        if bout[corner] in owner:
                            count = votes.setdefault(owner[bout[corner]], {})
                            count[ids[other['id']][i]] = count.get(ids[other['id']][i], 0) + 1
        def read(item):
            fighter, count = item
            n = max(count, key=count.get)
            base = f'https://sports.core.api.espn.com/v2/sports/mma/athletes/{n}'
            athlete, records = (json.loads(extras.fetch(base + path) or '{}') for path in ('', '/records'))
            total = next((r for r in records.get('items', []) if r.get('name') == 'overall'), {})
            stats = {s['name']: s.get('displayValue') for s in total.get('stats', [])}
            return {'id': fighter, 'espn': n, 'votes': count, 'name': athlete.get('displayName'), 'slug': athlete.get('slug'), 'record': total.get('summary'),
                    'nc': stats.get('noContests'), 'ko': stats.get('tkos'), 'sub': stats.get('submissions'), 'photo': (athlete.get('headshot') or {}).get('href')}
        with ThreadPoolExecutor(max_workers=8) as pool:
            for found in pool.map(read, votes.items()):
                print('SECONDREC ' + json.dumps(found, ensure_ascii=False))
        print('UNFOUND ' + json.dumps(sorted(set(owner.values()) - set(votes))))
        return
    if slugs[:1] == ['all-second']:   # Every card of the second source between two years: all-second 2013 2026
        quarters = [f'{y}{a}-{y}{b}' for y in range(int(slugs[1]), int(slugs[2]) + 1) for a, b in (('0101', '0331'), ('0401', '0630'), ('0701', '0930'), ('1001', '1231'))]
        with ThreadPoolExecutor(max_workers=4) as pool:
            for span, body in zip(quarters, pool.map(lambda q: extras.fetch(ESPN.format(q)), quarters)):
                if body is None:
                    print('FAILED ' + span)
                for event in json.loads(body or '{}').get('events', []):
                    print('LIST ' + json.dumps({'id': event['id'], 'name': event.get('name'), 'date': event.get('date'), 'bouts': [
                        [b['id'], *[c.get('athlete', {}).get('displayName') for c in b.get('competitors', [])], [c.get('winner') for c in b.get('competitors', [])], (b.get('status') or {}).get('period'),
                         (b.get('status') or {}).get('displayClock'), (b.get('type') or {}).get('abbreviation'), ((b.get('status') or {}).get('type') or {}).get('name')] for b in event.get('competitions', [])]}, ensure_ascii=False))
        return
    if slugs[:1] == ['methods']:   # How some bouts of the second source ended: methods <event>/<bout> …
        with ThreadPoolExecutor(max_workers=4) as pool:
            for item, body in zip(slugs[1:], pool.map(lambda i: extras.fetch(CORE.format(*i.split('/'))), slugs[1:])):
                print('METHOD ' + json.dumps({'bout': item, 'status': json.loads(body or '{}')}, ensure_ascii=False))
        return
    if slugs[:1] == ['unpublished']:   # Optionally only some years: unpublished 2015 2016
        cards = [c for c in extras.saved_cards({'events': []}, json.loads(extras.ARCHIVE.read_text()))
                 if any(b.get('outcome') == history.UNPUBLISHED for b in c['bouts']) and (not slugs[1:] or c['date'][:4] in slugs[1:])]
        with ThreadPoolExecutor(max_workers=5) as pool:
            for found in pool.map(unpublished, cards):
                print('OPEN ' + json.dumps(found, ensure_ascii=False))
        return
    if slugs[:1] == ['second-raw']:   # Everything the second source says about some fighters' bouts: YYYY-MM-DD:Name-Name…
        for item in slugs[1:]:
            day, _, names = item.partition(':')
            for event in json.loads(extras.fetch(ESPN.format(day.replace('-', '')))or '{}').get('events', []):
                for bout in event.get('competitions', []):
                    if not names or any(n in json.dumps(bout.get('competitors'), ensure_ascii=False) for n in names.split('+')):
                        print('RAW ' + json.dumps({'day': day, 'names': [c.get('athlete', {}).get('displayName') for c in bout['competitors']], 'wins': [c.get('winner') for c in bout['competitors']],
                                                   'status': bout.get('status'), 'details': bout.get('details'), 'type': bout.get('type'), 'notes': bout.get('notes'), 'keys': sorted(bout)}, ensure_ascii=False))
        return
    if slugs[:1] == ['clues']:
        cards = [c for c in extras.saved_cards(json.loads(extras.FEED.read_text()), json.loads(extras.ARCHIVE.read_text())) if c['date'][:4] < '2019']
        with ThreadPoolExecutor(max_workers=6) as pool:
            for found in pool.map(lambda c: clues(c, extras.fetch(c['source']) or ''), cards):
                for clue in found:
                    print('CLUE ' + json.dumps(clue, ensure_ascii=False))
        return
    cards = [] if slugs else extras.saved_cards(json.loads(extras.FEED.read_text()), json.loads(extras.ARCHIVE.read_text()))
    cards = cards or [{'id': s, 'source': 'https://www.ufc.com/event/' + s, 'bouts': [], 'date': ''} for s in slugs]
    with ThreadPoolExecutor(max_workers=6) as pool:
        pages = pool.map(lambda c: extras.fetch(c['source']), cards)
        failed = different = 0
        for card, page in zip(cards, pages):
            if page is None:
                failed += 1
                print('AUDIT ' + json.dumps({'event': card['id'], 'error': True}))
                continue
            found = compare(card['bouts'], page)
            if found['missing'] or found['extra']:
                different += 1
                print('AUDIT ' + json.dumps({'event': card['id'], 'date': card['date'][:10], **found}, ensure_ascii=False))
    print(f'Veladas leídas: {len(cards) - failed} de {len(cards)}; con diferencias: {different}')


if __name__ == '__main__':
    main(sys.argv[1:])
