import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('review_deceased', ROOT / 'scripts/review-deceased.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fighter(name, age=40, last='2015-01-01'):
    return {'id': 'ufc-' + name.lower().replace(' ', '-'), 'name': name, 'aliases': [], 'lastUfcFight': last, 'info': {'age': age, 'consulted': '2026-12-01'}}


def row(name, death='2026-05-01T00:00:00Z', birth='1986-01-01T00:00:00Z', **more):
    return {'p': 'http://www.wikidata.org/entity/Q1', 'pLabel': name, 'death': death, 'birth': birth, **more}


class Deceased(unittest.TestCase):
    def test_the_marked_ones_are_left_out(self):
        ids = {f['id'] for f in m.catalogue()}
        self.assertNotIn('ufc-evan-tanner', ids)
        self.assertIn('ufc-matt-serra', ids)

    def test_an_unreadable_list_stops_the_review(self):
        with tempfile.TemporaryDirectory() as folder:
            js = Path(folder) / 'assets/js'
            js.mkdir(parents=True)
            (js / 'fighter-directory-data.js').write_text('export const additionalFighters = ' + json.dumps([fighter('Ann Lee')]) + ';')
            (js / 'fighter-memorial.js').write_text('')
            with self.assertRaises(SystemExit):
                m.catalogue(Path(folder))

    def test_wikidata_by_name_or_alias_without_accents(self):
        found = m.from_wikidata([fighter('José Aldo'), fighter('Bo Lee')], [row('Jose Aldo'), row('Robert Lee', alts='Bo Lee|Bobby')])
        self.assertEqual(set(found), {'ufc-josé-aldo', 'ufc-bo-lee'})
        self.assertEqual(found['ufc-bo-lee']['died'], '2026-05-01')

    def test_somebody_else_with_the_same_name(self):
        # Another age, or a UFC bout after the death.
        self.assertEqual(m.from_wikidata([fighter('Mike Santiago', 33)], [row('Mike Santiago', birth='1955-10-01T00:00:00Z')]), {})
        self.assertEqual(m.from_wikidata([fighter('Ann Lee', last='2026-06-01')], [row('Ann Lee')]), {})
        self.assertTrue(m.possible(fighter('Ann Lee', None), '2026', '1955'))

    def test_wikipedia_only_keeps_fighters(self):
        pages = [('Ann Lee', 'Ann Lee', '2026'), ('Kevin Burns', 'Kevin Burns', '2020')]
        about = {'query': {'pages': [{'title': 'Ann Lee', 'extract': 'Ann Lee was a mixed martial artist.'}, {'title': 'Kevin Burns', 'extract': 'Kevin Burns was a film producer.'}]}}
        with mock.patch.object(m.wikimedia, 'departed_pages', return_value=pages), mock.patch.object(m.wikimedia, 'patient', return_value=about):
            self.assertEqual(set(m.from_wikipedia([fighter('Ann Lee'), fighter('Kevin Burns')])), {'ufc-ann-lee'})

    def test_redirects_lead_back_to_the_asked_name(self):
        answer = {'query': {'redirects': [{'from': 'Ann Lee (fighter)', 'to': 'Anna Lee'}], 'pages': [{'title': 'Anna Lee', 'categories': [{'title': 'Category:2026 deaths'}]}, {'title': 'Bo Lee (fighter)', 'missing': True}]}}
        with mock.patch.object(m.wikimedia, 'patient', return_value=answer):
            self.assertEqual(list(m.wikimedia.departed_pages(['Ann Lee', 'Bo Lee'], ' (fighter)')), [('Ann Lee', 'Anna Lee', '2026')])

    def test_each_one_is_reported_once(self):
        found = {'ufc-ann-lee': {'name': 'Ann Lee', 'died': '2026', 'source': 'https://x'}, 'ufc-ann': {'name': 'Ann', 'died': '2026', 'source': 'https://y'}}
        first = m.lines(found)
        self.assertEqual(len(first), 2)
        self.assertEqual(m.lines(found, first[1]), [first[0]])


if __name__ == '__main__':
    unittest.main()
