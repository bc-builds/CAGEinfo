#!/usr/bin/env python3
"""Monthly: fighters of the catalogue who may have died and are not in fighter-memorial.js yet. Changes nothing.

  review-deceased.py [--seen <file>] [--report <file>] [--only wikidata|names|fighter]

Two sources, since each one misses some: the mixed martial artists with a date of death on Wikidata, and the names whose
Wikipedia article is in a category of deaths. Only the name is known to match, so a person always decides: this leaves
out the ones that cannot be the same (another age, a UFC bout after the death, an article not about a fighter) and
reports the rest once (--seen: the text of the previous reports).
"""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('wikimedia', ROOT / 'scripts/probe-wikimedia.py')
wikimedia = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wikimedia)
AGE_SLACK = 8   # Years: UFC.com's ages are often a few years old.


def fold(name):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFD', name).encode('ascii', 'ignore').decode().lower())


def catalogue(root=ROOT):
    """The catalogue without those already marked."""
    data = (root / 'assets/js/fighter-directory-data.js').read_text(encoding='utf-8')
    fighters = json.loads(data.split('export const additionalFighters = ', 1)[1].strip().removesuffix(';'))
    marked = set(re.findall(r"^  '([a-z0-9-]+)': \{", (root / 'assets/js/fighter-memorial.js').read_text(encoding='utf-8'), re.M))
    if not marked:
        raise SystemExit('No se pudo leer assets/js/fighter-memorial.js')
    return [f for f in fighters if f['id'] not in marked]


def possible(fighter, died, born=None):
    """Whether they can be the same person. died: «2026», «2026-08» or «2026-08-03»; born: a year."""
    if (fighter.get('lastUfcFight') or '')[:len(died)] > died:
        return False
    info = fighter.get('info') or {}
    age, consulted = info.get('age'), str(info.get('consulted') or '')[:4]
    if born and age and consulted.isdigit():
        return abs(int(consulted) - age - int(born)) <= AGE_SLACK
    return True


def from_wikidata(fighters, rows):
    by_name = {}
    for f in fighters:
        for name in {fold(n) for n in [f['name'], *(f.get('aliases') or [])]}:
            by_name.setdefault(name, []).append(f)
    found = {}
    for row in rows:
        died = row['death'][:10]
        for name in {fold(n) for n in [row.get('pLabel', ''), *row.get('alts', '').split('|')]} - {''}:
            for f in by_name.get(name, []):
                if possible(f, died, row.get('birth', '')[:4]):
                    found.setdefault(f['id'], {'name': f['name'], 'died': died, 'source': row.get('article') or row['p']})
    return found


def from_wikipedia(fighters, suffix=''):
    by_name = {f['name'].replace('"', ''): f for f in fighters}
    pages = [(by_name[name], title, year) for name, title, year in wikimedia.departed_pages(sorted(by_name), suffix) if possible(by_name[name], year)]
    found = {}
    for i in range(0, len(pages), 20):
        titles = sorted({title for _, title, _ in pages[i:i + 20]})
        query = wikimedia.patient(wikimedia.WIKIPEDIA, prop='extracts', exintro=1, explaintext=1, exlimit=20, titles='|'.join(titles))['query']
        about = {p['title']: p.get('extract', '') for p in query['pages']}
        for f, title, year in pages[i:i + 20]:
            if re.search(r'mixed martial|\bMMA\b|Ultimate Fighting|\bUFC\b', about.get(title, '')):
                found[f['id']] = {'name': f['name'], 'died': year, 'source': 'https://en.wikipedia.org/wiki/' + title.replace(' ', '_')}
    return found


def lines(found, seen=''):
    """One line for each fighter not reported before (their id is in the text of the report)."""
    return [f"- **{x['name']}** (`{i}`): {x['died']} · {x['source']}" for i, x in sorted(found.items()) if f'`{i}`' not in seen]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seen', type=Path)
    parser.add_argument('--report', type=Path)
    parser.add_argument('--only', choices=('wikidata', 'names', 'fighter'))
    args = parser.parse_args()
    fighters, found, failed = catalogue(), {}, []
    for key, look in (('fighter', lambda: from_wikipedia(fighters, ' (fighter)')), ('names', lambda: from_wikipedia(fighters)),
                      ('wikidata', lambda: from_wikidata(fighters, wikimedia.deceased_rows()))):
        if args.only not in (None, key):
            continue
        try:
            found.update(look())
        except (OSError, ValueError, KeyError) as error:   # The other source is still worth reporting.
            failed.append(f'{key}: {error}')
    new = lines(found, args.seen.read_text(encoding='utf-8') if args.seen else '')
    print(f'{len(fighters)} luchadores revisados; {len(found)} posibles fallecidos sin marcar, {len(new)} sin avisar.')
    print('\n'.join(new))
    if args.report:
        args.report.write_text('\n'.join(new), encoding='utf-8')
    if failed:
        print('::warning::No respondió: ' + '; '.join(failed))
    return 1 if len(failed) == (1 if args.only else 3) else 0


if __name__ == '__main__':
    raise SystemExit(main())
