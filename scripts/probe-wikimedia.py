#!/usr/bin/env python3
"""Read-only: what Wikipedia and Wikimedia Commons have for the gaps of the old seasons. Changes nothing.

  probe-wikimedia.py bonuses <first year> <last year>   the «Bonus awards» section of every UFC card's article
  probe-wikimedia.py fighters                           free photos of the fighters shown with a silhouette
  probe-wikimedia.py pictures <file_name>…              those files of Commons, with author and licence
  probe-wikimedia.py cards <first year> <last year>     free photos of the cards without an image

  probe-wikimedia.py deceased                           mixed martial artists with a date of death on Wikidata, with its sources
  probe-wikimedia.py departed [fighter]                 the catalogue's names in Wikipedia's categories of deaths by year (with «fighter», as «Name (fighter)»)
  probe-wikimedia.py intros <article_title>…             the opening paragraph of those articles

It uses their public API as they ask: one request at a time, with a pause, and it stops when told to slow down.
"""
import base64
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
AGENT = 'sports-data-check/1.0 (manual, low volume) python-urllib'
MONTHS = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')


def api(host, **params):
    time.sleep(3)
    query = urlencode({'action': 'query', 'format': 'json', 'formatversion': 2, 'maxlag': 5, **params})
    with urlopen(Request(f'{host}?{query}', headers={'User-Agent': AGENT}), timeout=30) as response:
        return json.load(response)


def patient(host, **params):
    """The same, waiting as long as the site asks when it says to slow down (twice at most, never over two minutes)."""
    for attempt in range(3):
        try:
            return api(host, **params)
        except HTTPError as error:
            wait = int(error.headers.get('retry-after') or 60)
            print(f'{error.code}: esperar {wait} s', flush=True)
            if error.code != 429 or attempt == 2 or wait > 120:
                raise
            time.sleep(wait + 5)


def show(kind, value):
    print(f'{kind} ' + json.dumps(value, ensure_ascii=False), flush=True)


def content(titles):
    """{requested title: (final title, wikitext)}"""
    found = {}
    for i in range(0, len(titles), 40):
        query = patient(WIKIPEDIA, prop='revisions', rvprop='content', rvslots='main', redirects=1, titles='|'.join(titles[i:i + 40]))['query']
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


def awards(text, name):
    """The lines naming the night's bonuses in a card's article, or in its part of the article of the whole year."""
    if name:
        at = re.search(r'\n(==+)[^=\n]*' + re.escape(name) + r'[^=\n]*\1', text)
        if not at:
            return None
        text = re.split(r'\n={2,%d}[^=]' % len(at[1]), text[at.end():], maxsplit=1)[0]
    text = re.sub(r'<ref[^>]*?/>|<ref.*?</ref>', '', text, flags=re.S)
    # The Ultimate Fighter's finales have two sections: the season's awards and the night's.
    sections = [s for s in re.findall(r'\n==+\s*(?:[^=\n]*Bonus|Awards)[^=\n]*==+\s*\n(.*?)(?=\n==|\Z)', text, re.S | re.I) if re.search(r'of\s+the Night', s)]
    return sections[0][:1800] if sections else '\n'.join(x for x in text.split('\n') if re.match(r"\*\s*'*\s*(Fight|Knockout|Submission|Performance)s? of\s+the Night", x)) or None


def bonuses(first, last):
    listing = content(['List of UFC events'])['List of UFC events'][1]
    cards = {}
    for row in listing.split('\n|-'):
        when = re.search(r'\{\{dts\|([^}]+)\}\}|((?:%s)[a-z]* \d+, \d{4})' % '|'.join(MONTHS), row)
        link = re.search(r'\[\[([^\]|]+)(?:\|([^\]]+))?\]\]', row)
        year = re.search(r'(?:19|20)\d\d', when[0]) if when else None
        if link and year and first <= int(year[0]) <= last:
            cards.setdefault(link[2] or link[1], (link[1].split('#')[0], when[1] or when[2]))   # First the held cards, then the cancelled ones.
    show('TITLES', len(cards))
    pages = content(sorted({page for page, _ in cards.values()}))
    for name, (page, when) in cards.items():
        final, text = pages.get(page, (None, ''))
        show('BONUS', {'title': name, 'page': final, 'date': when, 'text': awards(text, name if re.fullmatch(r'\d{4} in UFC', final or '') else None)})


def files(search=None, limit=8, titles=None):
    which = {'titles': '|'.join(titles)} if titles else {'generator': 'search', 'gsrsearch': search, 'gsrnamespace': 6, 'gsrlimit': limit}
    query = patient(COMMONS, prop='imageinfo', iiprop='url|extmetadata|size|mime', iiurlwidth=960, **which).get('query', {})
    plain = lambda meta, key: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', str((meta.get(key) or {}).get('value') or ''))).strip()[:300]
    out = []
    for page in query.get('pages', []):
        if not page.get('imageinfo'):
            continue
        info = page['imageinfo'][0]
        meta = info.get('extmetadata') or {}
        out.append({'file': page['title'], 'size': [info.get('width'), info.get('height')], 'url': info.get('url'), 'thumb': info.get('thumburl'), 'mime': info.get('mime'), 'page': info.get('descriptionurl'),
                    **{k: plain(meta, k) for k in ('LicenseShortName', 'LicenseUrl', 'Artist', 'ImageDescription', 'DateTimeOriginal', 'Categories')}})
    return out


def pictures(names):
    """The named files with their author and licence, and the picture itself (at most 960 px wide) in base64."""
    for x in files(titles=[f'File:{n}' for n in names]):
        time.sleep(15)
        try:
            with urlopen(Request(x['thumb'] or x['url'], headers={'User-Agent': AGENT}), timeout=30) as response:
                show('PICTURE', {**x, 'data': base64.b64encode(response.read(3_000_000)).decode()})
        except HTTPError as error:
            if error.code != 429:
                raise
            print(f"{x['file']}: el servidor pide esperar {error.headers.get('retry-after')} s; se deja aquí")
            return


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


def deceased_rows():
    query = '''SELECT ?p ?pLabel ?birth ?death ?article (GROUP_CONCAT(DISTINCT ?url; separator=" ") AS ?refs) (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts) WHERE {
  { ?p wdt:P106 wd:Q11607585 } UNION { ?p wdt:P641 wd:Q114466 }
  ?p p:P570 ?s . ?s ps:P570 ?death .
  OPTIONAL { ?p wdt:P569 ?birth }
  OPTIONAL { ?s prov:wasDerivedFrom/pr:P854 ?url }
  OPTIONAL { ?p skos:altLabel ?alt FILTER(LANG(?alt) = "en") }
  OPTIONAL { ?article schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,es,pt,mul" }
} GROUP BY ?p ?pLabel ?birth ?death ?article'''
    with urlopen(Request('https://query.wikidata.org/sparql?' + urlencode({'query': query, 'format': 'json'}), headers={'User-Agent': AGENT}), timeout=70) as response:
        return [{k: v['value'] for k, v in row.items()} for row in json.load(response)['results']['bindings']]


def deceased():
    rows = deceased_rows()
    for row in rows:
        show('DEAD', row)
    print('fin', len(rows))


def intros(titles):
    for i in range(0, len(titles), 20):
        query = patient(WIKIPEDIA, prop='extracts', exintro=1, explaintext=1, exlimit=20, redirects=1, titles='|'.join(titles[i:i + 20]))['query']
        for page in query['pages']:
            show('INTRO', {'title': page['title'], 'text': page.get('extract', '')[:700]})
    print('fin')


def departed_pages(names, suffix=''):
    """(name, article title, year) of the names whose article is in a «<year> deaths» category (2005 onwards)."""
    years = '|'.join(f'Category:{y} deaths' for y in range(2005, time.gmtime().tm_year + 1))
    for i in range(0, len(names), 50):
        asked = {n + suffix: n for n in names[i:i + 50]}
        query = patient(WIKIPEDIA, prop='categories', clcategories=years, cllimit='max', redirects=1, titles='|'.join(asked))['query']
        moved = {m['from']: m['to'] for key in ('normalized', 'redirects') for m in query.get(key, [])}
        years_of = {p['title']: p['categories'][0]['title'][9:13] for p in query['pages'] if p.get('categories')}
        for title, name in asked.items():
            for _ in range(3):
                title = moved.get(title, title)
            if title in years_of:
                yield name, title, years_of[title]


def departed():
    data = json.loads((ROOT / 'assets/js/fighter-directory-data.js').read_text().split('export const additionalFighters = ', 1)[1].strip().removesuffix(';'))
    names = sorted({f['name'].replace('"', '') for f in data})
    # Two runs: each one fits in the job's ten minutes.
    for name, title, year in departed_pages(names, ' (fighter)' if sys.argv[2:] == ['fighter'] else ''):
        show('GONE', {'name': name, 'title': title, 'year': year})
    print('fin', len(names))


modes = {'departed': departed, 'deceased': deceased, 'intros': lambda: intros([n.replace('_', ' ') for n in sys.argv[2:]]), 'bonuses': lambda: bonuses(*map(int, sys.argv[2:4])), 'fighters': fighters, 'cards': lambda: cards(*map(int, sys.argv[2:4])),
         'pictures': lambda: pictures([n.replace('_', ' ') for n in sys.argv[2:]])}
if __name__ == '__main__':
    modes[sys.argv[1]]()
