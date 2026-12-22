"""Bonuses of saved cards and countries of birth: only added where they belong, never over official data."""
from datetime import datetime, timezone
import importlib.util
from pathlib import Path
import unittest


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1] / 'scripts' / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


results = load('official_results', 'reconcile-official-results.py')
birth = load('birth_country', 'birth_country.py')
AWARD = ('<div class="c-listing-fight__awards"><div class="c-listing-fight__banner--award"><span class="text">Performance of the Night</span>'
         '<span class="award-icon award-icon--right"></span></div></div>')


def fight(red, blue, extra='', win=''):
    corner = lambda side: f'<div class="c-listing-fight__corner--{side}">' + ('<div class="c-listing-fight__outcome--win">Win</div>' if win == side else '') + '</div>'
    return (f'<div class="c-listing-fight">{corner("red")}{corner("blue")}{extra}<div class="c-listing-fight__corner-name--red">{red}</div>'
            f'<div class="c-listing-fight__corner-name--blue">{blue}</div><div class="method">KO/TKO</div><div class="round">1</div><div class="time">1:00</div></div>')


class CardExtrasTests(unittest.TestCase):
    def test_bonus_goes_to_the_same_fighters_even_with_swapped_corners_or_accents(self):
        found = results.card_bonuses(f'<div id="main-card">{fight("Ana Uno", "Beá Dos", AWARD, "blue")}</div>')
        bouts = [{'red': 'Bea Dos', 'blue': 'Ana Uno'}, {'red': 'Cris', 'blue': 'Ana Uno'}]
        self.assertEqual(results.add_bonuses(bouts, found), 1)
        self.assertEqual(bouts[0]['bonuses'], [{'award': 'performance', 'fighter': 'Bea Dos'}])
        self.assertNotIn('bonuses', bouts[1])
        self.assertEqual(results.add_bonuses(bouts, found), 0, 'A second pass changes nothing')

    def test_bonus_of_a_namesake_keeps_the_saved_name(self):
        found = results.card_bonuses(fight('Jordan Wright', 'Bruno Silva', AWARD, 'blue'))
        bouts = [{'red': 'Jordan Wright', 'blue': 'Bruno Blindado Silva'}]
        self.assertEqual(results.add_bonuses(bouts, found), 1)
        self.assertEqual(bouts[0]['bonuses'][0]['fighter'], 'Bruno Blindado Silva')

    def test_a_card_ufc_leaves_incomplete_still_gets_its_bonuses(self):
        now = datetime(2026, 12, 14, tzinfo=timezone.utc)
        stamp = int(datetime(2026, 12, 13, tzinfo=timezone.utc).timestamp())
        page = (f'<div class="c-hero__headline-suffix" data-timestamp="{stamp}"></div><div id="main-card">'
                f'{fight("Ana", "Bea", AWARD, "blue")}{fight("Cris", "Dani")}</div>')
        event = {'id': 'ufc-335', 'date': '2026-12-13T00:00:00+00:00', 'status': 'completed', 'source': 'https://www.ufc.com/event/ufc-335',
                 'bouts': [{'red': 'Ana', 'blue': 'Bea', 'winner': 'Bea'}, {'red': 'Cris', 'blue': 'Dani', 'outcome': 'Sin resultado (No contest)'}]}
        feed = results.reconcile({'events': [event]}, fetch_page=lambda e: page, now=now)
        self.assertEqual(feed['events'][0]['bouts'][0]['bonuses'], [{'award': 'performance', 'fighter': 'Bea'}])
        self.assertEqual(feed['events'][0]['bouts'][1]['outcome'], 'Sin resultado (No contest)')

    def test_country_of_birth_is_marked_and_an_official_flag_replaces_it(self):
        fighter = {'source': 'https://www.ufc.com/athlete/ana', 'birthplace': 'Osaka, Japan'}
        self.assertTrue(birth.fill(fighter, '2026-12-22'))
        self.assertEqual((fighter['code'], fighter['countryBasis']), ('JP', 'birthplace'))
        self.assertTrue(birth.official(fighter, {'code': 'BR', 'country': 'Brazil'}))
        self.assertNotIn('countryBasis', fighter)
        self.assertFalse(birth.fill(fighter, '2026-12-22'))
        self.assertFalse(birth.official(fighter, {'code': 'JP', 'country': 'Japan'}), 'One flag never replaces another')
        self.assertFalse(birth.fill({'source': 'x', 'birthplace': 'Atlantis'}, '2026-12-22'))


if __name__ == '__main__':
    unittest.main()
