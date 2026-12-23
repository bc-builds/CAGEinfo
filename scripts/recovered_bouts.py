"""What UFC.com deleted from its old cards: the name of one of the two fighters of a bout, or its result.

recovered-bouts.json keeps, per card:
  names    the known fighter → the opponent whose name UFC.com left blank. Each one was checked against ESPN's results:
           same date, known fighter, winner and round.
  results  «red|blue» → the result of bouts UFC.com publishes without one (ESPN, and news of that night for the method).
           outcome is draw, nc (no contest) or cancelled (called off that day). With «final», it replaces UFC.com's: a win the commission later overturned (Rony Jason, 2015).
Only blanks are filled: what UFC.com publishes always wins, except for those «final» results.
"""
import json
from pathlib import Path

DATA = json.loads(Path(__file__).with_name('recovered-bouts.json').read_text())


def names(event, red, blue):
    known = DATA['names'].get(event, {})
    return red or known.get(blue) or red, blue or known.get(red) or blue


def result(event, red, blue, published):
    """The saved result of a bout, or None to use the published one."""
    saved = DATA['results'].get(event, {}).get(f'{red}|{blue}')
    return saved if saved and (saved.get('final') or not published) else None
