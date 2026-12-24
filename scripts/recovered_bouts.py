"""What UFC.com deleted from its old cards: the name of one of the two fighters of a bout, or its result.

recovered-bouts.json keeps, per card:
  places   the venue of the cards whose page gives it without its city, or not at all.
  dates    the start of the cards UFC.com dates on the wrong day.
  names    the known fighter → the opponent whose name UFC.com left blank. Each one was checked against ESPN's results:
           same date, known fighter, winner and round.
  results  «red|blue» → the result of bouts UFC.com publishes without one (ESPN, and news of that night for the method).
           outcome is draw, nc (no contest) or cancelled (called off that day). With «final», it replaces UFC.com's (its pages mark the loser
           as the winner in 250 bouts from 2005 to 2009 and some forty until 2012), or a win the commission later overturned (Rony Jason, 2015; 26 more until 2026, which its cards still show as wins), or an impossible time (12:17 of a five-minute round).
  bouts    whole bouts UFC.com removed from the card (six headliners of summer 2020, almost all of Utica 2018), with their
           place in it (0 = headliner). One UFC.com does list only gets the bonuses its page lacks.
  bonuses  the night's bonuses UFC.com's old pages lack (almost all until 2018), from each card's Wikipedia article:
           [award, «red|blue», fighter]. An award UFC.com does publish for a bout is never replaced.
  sections the bouts of prelims of the 2013 cards UFC.com publishes in one single list (ESPN).
  headliners the main event of the cards whose page does not list it first (2005 and 2006).
Only blanks are filled: what UFC.com publishes always wins, except for the dates, the headliners and those «final» results.
What a saved result does not say (method, round, time) is taken from UFC.com.
"""
from datetime import datetime
import json
import re
from pathlib import Path

DATA = json.loads(Path(__file__).with_name('recovered-bouts.json').read_text())


def start(event, published):
    saved = DATA['dates'].get(event)
    return datetime.fromisoformat(saved) if saved else published


def place(event, published):
    return DATA['places'].get(event) or published


def names(event, red, blue):
    known = DATA['names'].get(event, {})
    # A name in another alphabet is another fighter's page put there by mistake (UFC 147): a blank too.
    red, blue = (n if re.search('[A-Za-z]', n or '') else '' for n in (red, blue))
    return red or known.get(blue) or red, blue or known.get(red) or blue


def result(event, red, blue, published):
    """The saved result of a bout, or None to use the published one."""
    saved = DATA['results'].get(event, {}).get(f'{red}|{blue}')
    return saved if saved and (saved.get('final') or not published) else None


def sort_sections(event, card_bouts):
    """Give their section to the bouts of a card published as one list, and put each section together (in order)."""
    saved = DATA['sections'].get(event)
    if not saved or any(b['section'] != 'main' for b in card_bouts):
        return
    for bout in card_bouts:
        bout['section'] = saved.get(f"{bout['red']}|{bout['blue']}", 'main')
    card_bouts.sort(key=lambda b: ('main', 'prelims', 'early-prelims').index(b['section']))


def headliner_first(event, card_bouts):
    pair = DATA.get('headliners', {}).get(event)
    card_bouts.sort(key=lambda b: f"{b['red']}|{b['blue']}" != pair)   # Stable: the rest keep their order.


def add_bonuses(event, card_bouts):
    """Add the saved bonuses to the card's bouts; True when any of the ones shown comes from here."""
    used = False
    for award, pair, fighter in DATA.get('bonuses', {}).get(event, {}).get('awards', []):
        bout = next((b for b in card_bouts if f"{b['red']}|{b['blue']}" == pair), None)
        new = {'award': award, 'fighter': fighter}
        if bout and new not in bout.get('bonuses', []):
            bout['bonuses'] = [*bout.get('bonuses', []), new]
            used = True
    return used


def bonus_source(event):
    return DATA.get('bonuses', {}).get(event, {}).get('source')


def restore(event, card_bouts):
    """Put the removed bouts back in their place of the card (in order); returns the ones added."""
    added = []
    for saved in DATA['bouts'].get(event, []):
        bout = {k: v for k, v in saved.items() if k != 'place'}
        listed = next((b for b in card_bouts if {b['red'], b['blue']} == {bout['red'], bout['blue']}), None)
        if listed:
            if bout.get('bonuses'):
                listed.setdefault('bonuses', bout['bonuses'])
            continue
        card_bouts.insert(saved['place'], bout)
        added.append(bout)
    return added
