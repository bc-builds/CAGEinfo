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
import importlib.util
import json
from pathlib import Path
import re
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


def main(slugs):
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
