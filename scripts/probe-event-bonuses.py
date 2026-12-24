#!/usr/bin/env python3
"""Print what UFC.com's event pages say about the night's bonuses (Fight / Performance / KO / Submission of the Night),
for a few cards, without changing files. Used by the manual «Revisar bonos de veladas» workflow."""
import html
from pathlib import Path
import re
import subprocess
import sys
from urllib.request import Request, urlopen

WORDS = re.compile(r'(fight|performance|knockout|ko|submission) of the night|bonus', re.I)


def get(url):
    with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as response:
        return response.read(4_000_000).decode('utf-8', 'replace')


if sys.argv[1:] == ['--read']:   # Every saved card, for scripts/import-card-extras.py --apply.
    raise SystemExit(subprocess.call([sys.executable, str(Path(__file__).with_name('import-card-extras.py')), '--read']))

if sys.argv[1:2] == ['--missing']:   # Bouts UFC.com has and the saved cards lack.
    raise SystemExit(subprocess.call([sys.executable, str(Path(__file__).with_name('audit-cards.py')), *sys.argv[2:]]))

if sys.argv[1:2] == ['--deceased']:   # Fighters who may have died and are not marked yet.
    raise SystemExit(subprocess.call([sys.executable, str(Path(__file__).with_name('review-deceased.py')), *sys.argv[2:]]))
if sys.argv[1:2] == ['--wikimedia']:   # What Wikipedia and Wikimedia Commons have for the gaps of the old seasons.
    raise SystemExit(subprocess.call([sys.executable, str(Path(__file__).with_name('probe-wikimedia.py')), *sys.argv[2:]]))

if sys.argv[1:2] == ['--overturned']:   # What the monthly review would change, without changing it: --overturned [days]
    raise SystemExit(subprocess.call([sys.executable, str(Path(__file__).with_name('review-overturned-results.py')), '--dry-run', '--days', (sys.argv[2:] or ['400'])[0]]))

for slug in sys.argv[1:]:
    if not re.fullmatch(r'[a-z0-9-]{3,90}', slug):
        raise SystemExit(f'Invalid slug: {slug}')
    try:
        page = get('https://www.ufc.com/event/' + slug)
    except Exception as error:
        print(f'== {slug}: {type(error).__name__}: {error}')
        continue
    hits = [m.start() for m in WORDS.finditer(page)]
    print(f'== {slug}: {len(hits)} menciones')
    # The raw markup of the first awarded bout (corner names and the award banner), to read who got each bonus.
    for block in re.findall(r'<div class="c-listing-fight[ "].{0,6000}?c-listing-fight__awards.{0,1500}', page, re.S)[:2]:
        compact = re.sub(r'\s+', ' ', block)
        award = compact.find('c-listing-fight__awards')
        print('  RAW ' + compact[max(0, award - 900):award + 700])
    for start in hits[:8]:
        raw = page[max(0, start - 500):start + 300]
        classes = sorted(set(re.findall(r'class="([^"]+)"', raw)))[-6:]
        text = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', raw))).strip()
        print(f'  · clases {classes}\n    texto: …{text[-260:]}')
