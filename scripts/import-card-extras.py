#!/usr/bin/env python3
"""The night's bonuses and the fighters' flags of every card already saved, read from its official UFC.com page.

New cards get their bonuses on their own (reconcile-official-results.py) and so do seasons imported from now on; this
covers the cards saved before that existed. UFC.com is only reachable from GitHub Actions, so it works in two steps:

  python3 scripts/import-card-extras.py --read           prints one «EXTRA {json}» line per card (workflow «Revisar bonos
                                                         de veladas» with --read); changes nothing
  python3 scripts/import-card-extras.py --apply <file>   saves the bonuses of those lines on the season's cards, and the
                                                         countries of the fighters who have none (their flag or, without one, where they were born)

Results are never touched: only «bonuses» is added to a saved bout, and only to one with the same two fighters.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / filename)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


birth = module('birth_country', 'birth_country.py')
results = module('official_results', 'reconcile-official-results.py')
countries = module('country_parser', 'sync-fighter-countries.py')
FEED = ROOT / 'assets/data/ufc-events.json'
ARCHIVE = ROOT / 'assets/data/ufc-events-archive.json'
DIRECTORY = ROOT / 'assets/js/fighter-directory-data.js'
MANIFEST = ROOT / 'docs/fighter-directory-sources.json'
EVIDENCE = ROOT / 'docs/fighter-country-sources.json'


def saved_cards(feed, archive):
    cards = [e for e in feed['events'] if e.get('status') == 'completed']
    return cards + [e for season in archive['seasons'].values() for e in season['events']]


def fetch(url, tries=3):
    for attempt in range(tries):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30) as response:
                return response.read(4_000_000).decode('utf-8', 'replace')
        except HTTPError as error:
            if error.code in (403, 404, 410):
                return None
        except OSError:
            pass
        time.sleep(2 * (attempt + 1))
    return None


def read(card):
    page = fetch(card['source']) if str(card.get('source', '')).startswith('https://www.ufc.com/event/') else None
    if page is None:
        return {'event': card['id'], 'error': True}
    return {'event': card['id'], 'bonuses': results.card_bonuses(page), 'flags': countries.parse_countries(page)}


def apply_bonuses(cards, extras):
    """Number of bouts that got their bonuses. Bouts that no longer match a saved one are left out."""
    by_event = {x['event']: x for x in extras if not x.get('error')}
    return sum(results.add_bonuses(card['bouts'], by_event[card['id']]['bonuses']) for card in cards if card['id'] in by_event)


def flags_of(extras, sources, today):
    """{slug: evidence}, the newest card first: a fighter who changed flag keeps the latest one."""
    found = {}
    for extra in extras:
        for slug, flag in (extra.get('flags') or {}).items():
            found.setdefault(slug, {**flag, 'countrySource': sources[extra['event']], 'countryConsulted': today})
    return found


def main():
    feed, archive = json.loads(FEED.read_text()), json.loads(ARCHIVE.read_text())
    cards = sorted(saved_cards(feed, archive), key=lambda e: e['date'], reverse=True)
    if sys.argv[1:] == ['--read']:
        with ThreadPoolExecutor(max_workers=6) as pool:
            for extra in pool.map(read, cards):
                print('EXTRA ' + json.dumps(extra, ensure_ascii=False, separators=(',', ':')), flush=True)
        return 0
    if len(sys.argv) != 3 or sys.argv[1] != '--apply':
        print(__doc__)
        return 2
    extras = [json.loads(line.split('EXTRA ', 1)[1]) for line in Path(sys.argv[2]).read_text().splitlines() if 'EXTRA {' in line]
    order = {card['id']: i for i, card in enumerate(cards)}
    extras = sorted((x for x in extras if x['event'] in order), key=lambda x: order[x['event']])
    print(f"{len(extras)} veladas leídas, {sum(bool(x.get('error')) for x in extras)} sin página")
    print(f'{apply_bonuses(cards, extras)} combates con bonos')
    FEED.write_text(json.dumps(feed, ensure_ascii=False, indent=2) + '\n')
    ARCHIVE.write_text(json.dumps(archive, ensure_ascii=False, indent=1) + '\n')
    evidence = json.loads(EVIDENCE.read_text())
    for slug, flag in flags_of(extras, {c['id']: c['source'] for c in cards}, datetime.now(timezone.utc).isoformat()).items():
        evidence.setdefault(slug, flag)   # A country already verified is kept.
    prefix, raw = DIRECTORY.read_text().split('export const additionalFighters = ', 1)
    profiles, manifest = json.loads(raw.strip().removesuffix(';')), json.loads(MANIFEST.read_text())
    added = 0
    for items in (manifest, profiles):
        for fighter in items:
            if birth.official(fighter, evidence.get(fighter['source'].rstrip('/').rsplit('/', 1)[-1])):
                added += items is profiles
    born = sum(birth.fill(f, datetime.now(timezone.utc).date().isoformat()) for f in profiles)
    EVIDENCE.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n')
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    DIRECTORY.write_text(prefix + 'export const additionalFighters = ' + json.dumps(profiles, ensure_ascii=False, indent=2) + ';\n')
    print(f"{added} países añadidos por su bandera y {born} por su lugar de nacimiento; quedan {sum(not f.get('code') for f in profiles)} fichas sin país")
    return 0


if __name__ == '__main__':
    sys.exit(main())
