#!/usr/bin/env python3
"""Once a month: ESPN's record of the fighters who left the UFC, whose UFC.com record stops being updated.

Every past fighter of the catalogue (lastUfcFight) is found on ESPN through their own UFC bouts (date and both names),
never by name alone. ESPN's record is kept in assets/data/second-records.json only when it includes everything UFC.com
counts and something more; with fewer or contradictory figures UFC.com's stays. Each entry keeps the UFC.com record it
was compared with («official»): the page goes back to UFC.com as soon as that one changes (a fighter who returns), and
whoever is on a card of the current season is left out.

Usage: python3 scripts/sync-second-records.py [--dry-run]
"""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('overturned', ROOT / 'scripts/review-overturned-results.py')
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)

RECORDS = 'https://sports.core.api.espn.com/v2/sports/mma/athletes/{}/records'
DIRECTORY, OFFICIAL, TARGET = 'assets/js/fighter-directory-data.js', 'assets/data/fighter-records.json', 'assets/data/second-records.json'
MIN_SHARE = 0.9   # Fewer records read (or kept) than this share: a broken source, nothing is saved.


def figures(record):
    return tuple(map(int, record.split('-'))) if re.fullmatch(r'\d{1,3}-\d{1,3}-\d{1,3}', record or '') else None


def is_ahead(second, official):
    """The second record includes everything the official one counts, and more."""
    a, b = figures(second), figures(official)
    return bool(a and b and a != b and all(x >= y for x, y in zip(a, b)))


def past_fighters(root):
    """{id: official record} and {name: id} of the past fighters whose record comes from their profile's own source."""
    fighters = json.loads((root / DIRECTORY).read_text().split('export const additionalFighters = ', 1)[1].strip().removesuffix(';'))
    feed = json.loads((root / OFFICIAL).read_text())['records']
    current = {bout[c] for card in json.loads((root / review.FEED).read_text())['events'] for bout in card.get('bouts') or [] for c in ('red', 'blue')}
    chosen = [f for f in fighters if f.get('lastUfcFight') and not f.get('recordSourceUrl') and not current & {f['name'], *(f.get('aliases') or [])}]
    return ({f['id']: feed.get(f['id'], {}).get('record') or f['record'] for f in chosen},
            {n: f['id'] for f in chosen for n in (f['name'], *(f.get('aliases') or []))})


def athletes(cards, source, owner):
    """{fighter id: ESPN athlete id}: the one in most of their bouts."""
    votes = {}
    for card in cards:
        near = [s for s in source if abs(review.moment(s['date']) - review.moment(card['date'])) < timedelta(days=3)]
        for bout in card['bouts']:
            for other in (o for s in near for o in s['bouts']):
                for corner, i in zip(('red', 'blue'), review.sides(bout, other['names']) or ()):
                    if bout[corner] in owner and other['athletes'][i]:
                        votes.setdefault(owner[bout[corner]], Counter())[str(other['athletes'][i])] += 1
    return {fighter: count.most_common(1)[0][0] for fighter, count in votes.items()}


def overall(data):
    return next((r.get('summary') for r in (data or {}).get('items', []) if r.get('name') == 'overall'), None)


def sync(root, today, dry_run=False, get=review.fetch):
    official, owner = past_fighters(root)
    cards = [c for path in (review.FEED, review.ARCHIVE) for c in review.cards_of(json.loads((root / path).read_text()))
             if c.get('bouts') and c.get('status', 'completed') == 'completed']
    dates = [review.moment(c['date']) for c in cards]
    found = athletes(cards, review.read_source(min(dates) - timedelta(days=2), max(dates) + timedelta(days=2), get), owner)

    def read(athlete):
        try:
            return overall(get(RECORDS.format(athlete)))
        except (OSError, ValueError):
            return None
    with ThreadPoolExecutor(max_workers=6) as pool:
        second = dict(zip(found, pool.map(read, found.values())))
    try:
        previous = json.loads((root / TARGET).read_text())['records']
    except FileNotFoundError:
        previous = {}
    readable = sum(1 for r in second.values() if figures(r))
    if readable < MIN_SHARE * len(official):
        raise ValueError(f'Only {readable} of {len(official)} records could be read: nothing is saved')
    # A record that could not be read this time keeps its previous figure.
    records = {f: {'record': r, 'official': official[f], 'athlete': found[f]} for f in sorted(official)
               if is_ahead(r := second.get(f) or previous.get(f, {}).get('record'), official[f]) and f in found}
    if len(records) < MIN_SHARE * len(previous):
        raise ValueError(f'{len(records)} records where there were {len(previous)}: nothing is saved')
    changed = [f for f in records if previous.get(f, {}).get('record') != records[f]['record']]
    gone = sorted(set(previous) - set(records))
    print(f'{len(official)} luchadores comparados, {readable} récords leídos, {len(records)} con ESPN por delante de UFC.com; {len(changed)} nuevos o distintos, {len(gone)} vuelven a UFC.com')
    for f in changed[:60]:
        print(f"- {f}: {previous.get(f, {}).get('record') or official[f]} → {records[f]['record']}")
    if not dry_run:
        rows = ',\n'.join(f'{json.dumps(f)}:{json.dumps(entry, separators=(",", ":"))}' for f, entry in records.items())
        (root / TARGET).write_text(f'{{"schemaVersion":1,"source":"ESPN","checkedAt":"{today}","records":{{\n{rows}\n}}}}\n')
    return records


if __name__ == '__main__':
    sync(ROOT, datetime.now(timezone.utc).date().isoformat(), '--dry-run' in sys.argv)
