#!/usr/bin/env python3
"""Whether each fighter of CageInfo is active, not fighting or retired, as their official UFC.com profile says.

Usage: python3 scripts/sync-fighter-status.py [--dry-run] [--limit N]

UFC.com shows a «Status» field in each athlete's bio box (Active, Not Fighting, Retired). This reads it for every
profile of the catalogue and writes assets/data/fighter-status.json ({id: status}), which the site shows as a
«Retirado» / «Sin pelear» mark. A profile that cannot be read keeps its previous status; nothing is written when
fewer than 80 % of the pages could be read (a blocked or broken run never wipes the data).
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import html
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'assets/data/fighter-status.json'
STATUSES = {'active': 'active', 'not fighting': 'not-fighting', 'retired': 'retired'}
BIO = re.compile(r'class="c-bio__label">(.*?)</div>\s*<div class="c-bio__text">(.*?)(?=</div>\s*</div>)', re.S)


def clean(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', value))).strip()


def parse_status(page):
    """'active', 'not-fighting', 'retired' or None, from the bio box of a UFC.com athlete page."""
    for label, value in BIO.findall(page or ''):
        if clean(label).lower() == 'status':
            return STATUSES.get(clean(value).lower())
    return None


def fetch(url, tries=3):
    for attempt in range(tries):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as response:
                return response.read(3_000_000).decode('utf-8', 'replace')
        except HTTPError as error:
            if error.code in (403, 404, 410):
                return None
        except OSError:
            pass
        time.sleep(2 * (attempt + 1))
    return None


def catalogue():
    """[(id, UFC.com profile address)] of every fighter, from the site's own directory."""
    output = subprocess.run(['node', '--input-type=module', '-e', """
      import { directoryFighters } from './assets/js/fighter-directory.js';
      console.log(JSON.stringify(directoryFighters.filter(f => /^https:\\/\\/www\\.ufc\\.com\\/athlete\\/[a-z0-9-]+\\/?$/.test(f.source || '')).map(f => [f.id, f.source])));
    """], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return json.loads(output)


def merge(previous, read):
    """Statuses read now, the previous one where a page could not be read."""
    statuses = dict(previous)
    statuses.update({fighter: status for fighter, status in read.items() if status})
    return dict(sorted(statuses.items()))


def main():
    limit = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
    fighters = catalogue()[:limit]
    with ThreadPoolExecutor(max_workers=6) as pool:
        read = dict(zip((f for f, _ in fighters), pool.map(lambda pair: parse_status(fetch(pair[1])), fighters)))
    found = sum(1 for s in read.values() if s)
    counts = {s: sum(1 for v in read.values() if v == s) for s in STATUSES.values()}
    print(f'Perfiles revisados: {len(fighters)}; con estado: {found} ({counts})')
    if not fighters or found < 0.8 * len(fighters):
        print(f'::error::Solo {found} de {len(fighters)} perfiles con estado: no se guarda nada')
        return 1
    try:
        previous = json.loads(TARGET.read_text()).get('statuses', {})
    except (OSError, ValueError):
        previous = {}
    statuses = merge(previous, read)
    changed = {f: (previous.get(f), s) for f, s in statuses.items() if previous.get(f) != s}
    print(f'Cambios: {len(changed)}')
    for fighter, (before, after) in list(changed.items())[:40]:
        print(f'  {fighter}: {before} → {after}')
    if '--dry-run' not in sys.argv:
        TARGET.write_text(json.dumps({'schemaVersion': 1, 'source': 'UFC', 'checkedAt': datetime.now(timezone.utc).date().isoformat(),
                                      'statuses': statuses}, ensure_ascii=False, indent=0) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
