#!/usr/bin/env python3
"""Read-only: what Wikipedia and Wikimedia Commons have for the gaps of the old seasons. Changes nothing.

  probe-wikimedia.py bonuses <first year> <last year>   the «Bonus awards» section of every UFC card's article
  probe-wikimedia.py fighters                           free photos of the fighters shown with a silhouette
  probe-wikimedia.py cards <first year> <last year>     free photos of the cards without an image

It uses their public API as they ask: one request at a time, with a pause, and it stops when told to slow down.
"""
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
WIKIPEDIA, COMMONS = 'https://en.wikipedia.org/w/api.php', 'https://commons.wikimedia.org/w/api.php'
MONTHS = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')


def api(host, **params):
    time.sleep(3)
    query = urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'maxlag': 5, **params})
    with urlopen(Request(f'{host}?{query}', headers={'User-Agent': 'sports-data-check/1.0 (manual, low volume) python-urllib'}), timeout=30) as response:
        return json.load(response)


def patient(host, **params):
    """The same, waiting as long as the site asks when it says to slow down (twice at most, never over two minutes)."""
    for attempt in range(3):
        try:
            return api(host, **params)
        except HTTPError as error:
            wait = int(error.headers.get('retry-after') or 60)
            if error.code != 429 or attempt == 2 or wait > 120:
                raise
            time.sleep(wait + 5)


def show(kind, value):
    print(f'{kind} ' + json.dumps(value, ensure_ascii=False), flush=True)


def content(titles):
    """{requested title: (final title, wikitext)}"""
    found = {}
    for i in range(0, len(titles), 40):
        query = api(WIKIPEDIA, prop='revisions', rvprop='content', rvslots='main', redirects=1, titles='|'.join(titles[i:i + 40]))['query']
        moved = {m['from']: m['to'] for key in ('normalized', 'redirects') for m in query.get(key, [])}
        pages = {p['title']: p['revisions'][0]['slots']['main']['content'] for p in query['pages'] if p.get('revisions')}
        for title in titles[i:i + 40]:
            final = title
            for _ in range(3):
                final = moved.get(final, final)
            if final in pages:
                found[title] = (final, pages[final])
    return found


def archive(first, last):
    seasons = json.loads((ROOT / 'assets/data/ufc-events-archive.json').read_text())['seasons']
    return [e for y in range(first, last + 1) for e in seasons.get(str(y), {}).get('events', [])]


def bonuses(first, last):
    listing = content(['List of UFC events'])['List of UFC events'][1]
    titles = {}
    for row in listing.split('\n|-'):
        when = re.search(r'\{\{dts\|([^}]+)\}\}|((?:%s)[a-z]* \d+, \d{4})' % '|'.join(MONTHS), row)
        link = re.search(r'\[\[([^\]|#]+)', row)
        year = re.search(r'(?:19|20)\d\d', when[0]) if when else None
        if link and year and first <= int(year[0]) <= last:
            titles.setdefault(link[1], when[1] or when[2])
    show('TITLES', len(titles))
    for title, (final, text) in content(list(titles)).items():
        section = re.search(r'\n==+\s*Bonus[^=]*==+\s*\n(.*?)(?=\n==|\Z)', text, re.S | re.I)
        show('BONUS', {'title': title, 'page': final, 'date': titles[title], 'text': re.sub(r'<ref[^>]*?/>|<ref.*?</ref>', '', section[1], flags=re.S)[:1800] if section else None,
                       'named': None if section else [text[max(0, m.start() - 80):m.end() + 160] for m in list(re.finditer('of the Night', text))[:4]]})


def files(search, limit=8):
    query = patient(COMMONS, generator='search', gsrsearch=search, gsrnamespace=6, gsrlimit=limit, prop='imageinfo', iiprop='url|extmetadata|size|mime', iiurlwidth=700).get('query', {})
    plain = lambda meta, key: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', str((meta.get(key) or {}).get('value') or ''))).strip()[:300]
    out = []
    for page in query.get('pages', []):
        info = page['imageinfo'][0]
        meta = info.get('extmetadata') or {}
        out.append({'file': page['title'], 'size': [info.get('width'), info.get('height')], 'thumb': info.get('thumburl'), 'mime': info.get('mime'), 'page': info.get('descriptionurl'),
                    **{k: plain(meta, k) for k in ('LicenseShortName', 'LicenseUrl', 'Artist', 'ImageDescription', 'DateTimeOriginal', 'Categories')}})
    return out


def fighters():
    data = json.loads((ROOT / 'assets/js/fighter-directory-data.js').read_text().split('export const additionalFighters = ', 1)[1].strip().removesuffix(';'))
    names = [f['name'].replace('"', '') for f in data if 'placeholder' in f['image']]
    for i in range(0, len(names), 6):   # Six names per search: few requests.
        group = names[i:i + 6]
        show('FACE', {'names': group, 'files': files(' OR '.join(f'"{n}"' for n in group), 50)})
    print('fin')


def cards(first, last):
    for e in (e for e in archive(first, last) if not e.get('poster')):
        red, blue = (n.split()[-1] for n in e['subtitle'].split(' vs '))
        words = [f'"UFC" "{red}" "{blue}"'] + ([f'"{e["title"]}"'] if e.get('number') else [])
        found = {x['file']: x for w in words for x in files(w, 15)}
        if found:
            show('CARD', {'id': e['id'], 'date': e['date'][:10], 'main': e['subtitle'], 'files': list(found.values())})
    print('fin')


{'bonuses': lambda: bonuses(*map(int, sys.argv[2:4])), 'fighters': fighters, 'cards': lambda: cards(*map(int, sys.argv[2:4]))}[sys.argv[1]]()
