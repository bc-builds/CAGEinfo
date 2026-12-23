#!/usr/bin/env python3
"""Once a month: find the results of the last year that a commission changed after the card.

The daily update only reads UFC.com for the cards of the last 14 days, and UFC.com keeps showing overturned wins as
wins. This compares every saved result older than that with ESPN's public results:
  corrected  a saved win ESPN lists without a winner, and whose own result page says «No Contest» or «Draw».
  reported   anything else that differs (another winner, a no contest that now has one): never changed, a person decides.
More than MAX_CHANGES corrections at once point to a broken source, not to commissions: all of them are only reported.
Corrections also go to recovered-bouts.json as «final», so importing the season again keeps them.

Usage: review-overturned-results.py [--dry-run] [--days 400] [--seen FILE] [--report FILE]
  --seen    text of the notices already sent: a difference in it is not reported again.
  --report  where to write the new differences to report (empty when there are none).
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?limit=100&dates={}'
STATUS = 'https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc/events/{}/competitions/{}/status'
SETTLED = timedelta(days=15)   # Newer cards belong to scripts/reconcile-official-results.py, which would undo the change.
MAX_CHANGES = 6
OUTCOMES = {'nc': 'Sin resultado (No contest)', 'draw': 'Empate'}
FEED, ARCHIVE, HISTORY = (f'assets/data/{n}.json' for n in ('ufc-events', 'ufc-events-archive', 'fight-history'))
RECOVERED = 'scripts/recovered-bouts.json'


def fetch(url, tries=3):
    for attempt in range(tries):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30) as response:
                return json.loads(response.read(8_000_000))
        except (OSError, ValueError):
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1))


def words(name):
    """The words of a name that identify it, without accents: sources disagree on order, hyphens and suffixes."""
    fold = lambda text: re.sub(r'\W+', '', unicodedata.normalize('NFKD', text.replace('ł', 'l')).encode('ascii', 'ignore').decode().casefold())
    return {fold(w) for w in re.split(r'[\s-]+', name or '') if len(fold(w)) > 2 and fold(w) not in ('dos', 'junior', 'the')} or {fold(name or '')} - {''}


def sides(bout, names):
    """How the saved corners map to the two names of the other source: (0, 1), (1, 0) or None when they are not the same bout."""
    red, blue, first, second = words(bout['red']), words(bout['blue']), words(names[0]), words(names[1])
    straight, crossed = (len(red & first), len(blue & second)), (len(red & second), len(blue & first))
    if not all(straight) and not all(crossed):
        return None
    return (0, 1) if all(straight) and (not all(crossed) or sum(straight) >= sum(crossed)) else (1, 0)


def read_source(start, end, get=fetch):
    """ESPN's cards between two dates: [{id, date, bouts: [{id, names, wins}]}]. Any failed request stops the review."""
    spans, day = [], start
    while day <= end:
        last = min(day + timedelta(days=89), end)
        spans.append(f'{day:%Y%m%d}-{last:%Y%m%d}')
        day = last + timedelta(days=1)
    with ThreadPoolExecutor(max_workers=3) as pool:
        pages = list(pool.map(lambda span: get(SCOREBOARD.format(span)), spans))
    cards = {}
    for event in (e for page in pages for e in page.get('events', [])):
        bouts = [{'id': b['id'], 'names': [(c.get('athlete') or {}).get('displayName') or '' for c in b.get('competitors', [])],
                  'wins': [c.get('winner') is True for c in b.get('competitors', [])], 'athletes': [c.get('id') for c in b.get('competitors', [])]}
                 for b in event.get('competitions', []) if ((b.get('status') or {}).get('type') or {}).get('completed', True)]
        cards[event['id']] = {'id': event['id'], 'date': event['date'], 'bouts': [b for b in bouts if len(b['names']) == 2]}
    return list(cards.values())


def moment(text):
    return datetime.fromisoformat(text.replace('Z', '+00:00')).replace(tzinfo=timezone.utc)


def compare(saved, source, get=fetch):
    """Differences between saved cards and ESPN's: [{event, title, date, red, blue, saved, found, outcome}], and how many were compared."""
    found, compared, unmatched = [], 0, []
    for card in saved:
        near = [s for s in source if abs(moment(s['date']) - moment(card['date'])) < timedelta(days=3)]
        match = lambda s: [(b, o, sides(b, o['names'])) for b in card['bouts'] for o in s['bouts'] if sides(b, o['names'])]
        pairs = max(map(match, near), key=len, default=[])
        if len(pairs) * 2 < len(card['bouts']):
            unmatched.append(card['id'])
            continue
        for bout, other, order in pairs:
            compared += 1
            winner = next((bout[corner] for corner, i in zip(('red', 'blue'), order) if other['wins'][i]), None)
            if winner == (bout.get('winner') or None):
                continue
            outcome = None
            if not winner:
                name = ((get(STATUS.format(card_id(source, other), other['id'])) or {}).get('result') or {}).get('displayName') or ''
                outcome = {'no contest': 'nc', 'draw': 'draw'}.get(name.strip().casefold())
                if not outcome:   # The source does not say how it ended: it knows less than us.
                    continue
            found.append({'event': card['id'], 'title': card['title'], 'date': card['date'][:10], 'red': bout['red'], 'blue': bout['blue'],
                          'saved': bout.get('winner') or bout.get('outcome'), 'found': winner or OUTCOMES[outcome], 'outcome': outcome})
    return found, compared, unmatched


def card_id(source, bout):
    return next(s['id'] for s in source if any(b is bout for b in s['bouts']))


def corrected(bout, outcome):
    """The saved bout with its new outcome. An overturned win keeps its round and time; a draw, also its method."""
    return {'winner': None, 'outcome': OUTCOMES[outcome], 'method': 'Overturned' if outcome == 'nc' else bout.get('method')}


def apply(root, changes):
    """Write the corrections in the season feed or archive, the fight history and recovered-bouts.json."""
    wanted = {(c['event'], c['red'], c['blue']): c['outcome'] for c in changes}
    recovered = json.loads((root / RECOVERED).read_text())
    done = set()
    for path, indent in ((FEED, 2), (ARCHIVE, 1)):
        data = json.loads((root / path).read_text())
        for card in cards_of(data):
            for bout in card['bouts']:
                key = (card['id'], bout['red'], bout['blue'])
                if key in wanted:
                    bout.update(corrected(bout, wanted[key]))
                    recovered['results'].setdefault(card['id'], {})[f"{bout['red']}|{bout['blue']}"] = {
                        'winner': None, 'method': bout['method'], 'round': bout.get('round'), 'time': bout.get('time'), 'outcome': wanted[key], 'final': True}
                    done.add(key)
        (root / path).write_text(json.dumps(data, ensure_ascii=False, indent=indent) + '\n')
    history = json.loads((root / HISTORY).read_text())
    for bout in history['bouts']:
        key = (bout['event'], bout['red'], bout['blue'])
        if key in wanted:
            bout.update(result=wanted[key], method=corrected(bout, wanted[key])['method'])
    head = json.dumps({k: v for k, v in history.items() if k != 'bouts'}, ensure_ascii=False, separators=(',', ':'))[:-1]
    # Same shape as scripts/build-fight-history.mjs writes: one bout per line.
    (root / HISTORY).write_text(head + ',"bouts":[\n' + ',\n'.join(json.dumps(b, ensure_ascii=False, separators=(',', ':')) for b in history['bouts']) + '\n]}\n')
    (root / RECOVERED).write_text(json.dumps(recovered, ensure_ascii=False, indent=1) + '\n')
    if done != set(wanted):
        raise ValueError(f'Bouts not found when saving: {set(wanted) - done}')


def cards_of(data):
    return data['events'] if 'events' in data else [c for season in data['seasons'].values() for c in season['events']]


def line(item):
    return f"- {item['title']} ({item['date']}), {item['red']} vs {item['blue']}: la web dice «{item['saved']}» y ESPN «{item['found']}»"


def review(root, now, days=400, dry_run=False, seen='', get=fetch):
    """(corrections, new differences to report)"""
    saved = [c for path in (FEED, ARCHIVE) for c in cards_of(json.loads((root / path).read_text()))
             if c.get('status', 'completed') == 'completed' and c.get('type', 'official') == 'official' and c.get('bouts')
             and now - timedelta(days=days) <= moment(c['date']) <= now - SETTLED]
    if not saved:
        raise ValueError('No saved cards to review')
    dates = [moment(c['date']) for c in saved]
    found, compared, unmatched = compare(saved, read_source(min(dates) - timedelta(days=2), max(dates) + timedelta(days=2), get), get)
    print(f'{len(saved)} veladas revisadas, {compared} combates comparados con ESPN, {len(found)} diferencias')
    if unmatched:
        print('::warning::Veladas sin equivalente en ESPN: ' + ', '.join(unmatched))
    if len(unmatched) * 4 > len(saved):
        raise ValueError('Too many cards missing in the second source: nothing was reviewed reliably')
    changes = [f for f in found if f['outcome'] and any(f['saved'] == f[c] for c in ('red', 'blue'))]
    if len(changes) > MAX_CHANGES:
        print(f'::warning::{len(changes)} correcciones de golpe: no se aplica ninguna, se avisa.')
        changes = []
    report = [f for f in found if f not in changes and line(f) not in seen]
    if changes and not dry_run:
        apply(root, changes)
    return changes, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--days', type=int, default=400)
    parser.add_argument('--seen', type=Path)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    changes, report = review(ROOT, datetime.now(timezone.utc), args.days, args.dry_run, args.seen.read_text() if args.seen else '')
    print('\n'.join(['Corregidos:', *map(line, changes)] if changes else ['Nada que corregir.']))
    print('\n'.join(['Para revisar:', *map(line, report)] if report else ['Nada nuevo que avisar.']))
    if args.report:
        args.report.write_text(''.join(line(f) + '\n' for f in report))


if __name__ == '__main__':
    main()
