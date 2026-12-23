import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('overturned', ROOT / 'scripts/review-overturned-results.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
NOW = datetime(2026, 12, 3, tzinfo=timezone.utc)


def bout(red, blue, winner, **more):
    return {'red': red, 'blue': blue, 'winner': winner, 'outcome': None, 'method': 'KO/TKO', 'round': '1', 'time': '1:00', **more}


class Review(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.card = {'id': 'ufc-x', 'title': 'UFC X', 'date': '2026-06-07T02:00:00+00:00', 'status': 'completed', 'type': 'official', 'bouts': [
            bout('José Aldo', 'Ann Lee', 'José Aldo'), bout('Bo Nickal', 'Cy Young', 'Cy Young'), bout('Di Marco', 'Ed Shaw', 'Ed Shaw')]}
        # ESPN: other corner order, and no accents.
        self.espn = [(['Ann Lee', 'Jose Aldo'], [False, True]), (['Bo Nickal', 'Cy Young'], [False, True]), (['Di Marco', 'Ed Shaw'], [False, True])]
        self.how = 'No Contest'
        self.save()

    def save(self, archive=()):
        for path, data in ((m.FEED, {'events': [self.card]}), (m.ARCHIVE, {'seasons': {'2025': {'events': list(archive)}}}),
                           (m.RECOVERED, {'results': {}}),
                           (m.HISTORY, {'schemaVersion': 1, 'source': 'UFC', 'bouts': [
                               {'event': 'ufc-x', 'red': b['red'], 'blue': b['blue'], 'result': 'red' if b['winner'] == b['red'] else 'blue', 'method': b['method'], 'round': '1'} for b in self.card['bouts']]})):
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            (self.root / path).write_text(json.dumps(data))

    def get(self, url):
        if '/status' in url:
            return {'result': {'displayName': self.how}}
        return {'events': [{'id': '9', 'date': '2026-06-06T22:00Z', 'competitions': [
            {'id': str(i), 'competitors': [{'athlete': {'displayName': n}, 'winner': w} for n, w in zip(names, wins)]} for i, (names, wins) in enumerate(self.espn)]}]}

    def review(self, **more):
        return m.review(self.root, NOW, get=self.get, **more)

    def read(self, path):
        return json.loads((self.root / path).read_text())

    def test_same_results_change_nothing(self):
        before = (self.root / m.FEED).read_text()
        self.assertEqual(self.review(), ([], []))
        self.assertEqual((self.root / m.FEED).read_text(), before)

    def test_overturned_win_is_corrected_everywhere(self):
        self.espn[0] = (self.espn[0][0], [False, False])
        changes, report = self.review()
        self.assertEqual((len(changes), report), (1, []))
        saved = self.read(m.FEED)['events'][0]['bouts'][0]
        self.assertEqual((saved['winner'], saved['outcome'], saved['method'], saved['time']), (None, 'Sin resultado (No contest)', 'Overturned', '1:00'))
        self.assertEqual([b['result'] for b in self.read(m.HISTORY)['bouts']], ['nc', 'blue', 'blue'])
        self.assertTrue(self.read(m.RECOVERED)['results']['ufc-x']['José Aldo|Ann Lee']['final'])
        self.assertEqual(self.review(), ([], []))   # The next month finds nothing to do.

    def test_dry_run_writes_nothing(self):
        self.espn[0] = (self.espn[0][0], [False, False])
        self.assertEqual(len(self.review(dry_run=True)[0]), 1)
        self.assertEqual(self.read(m.FEED)['events'][0]['bouts'][0]['winner'], 'José Aldo')

    def test_another_winner_is_only_reported_and_once(self):
        self.espn[1] = (self.espn[1][0], [True, False])
        changes, report = self.review()
        self.assertEqual((changes, report[0]['found']), ([], 'Bo Nickal'))
        self.assertEqual(self.read(m.FEED)['events'][0]['bouts'][1]['winner'], 'Cy Young')
        self.assertEqual(self.review(seen=m.line(report[0])), ([], []))

    def test_no_winner_without_an_explicit_reason_is_ignored(self):
        self.espn[0], self.how = (self.espn[0][0], [False, False]), ''
        self.assertEqual(self.review(), ([], []))

    def test_draw_keeps_its_method(self):
        self.espn[0], self.how = (self.espn[0][0], [False, False]), 'Draw'
        self.review()
        saved = self.read(m.FEED)['events'][0]['bouts'][0]
        self.assertEqual((saved['outcome'], saved['method']), ('Empate', 'KO/TKO'))

    def test_too_many_changes_are_reported_not_applied(self):
        self.espn = [(names, [False, False]) for names, _ in self.espn]
        limit, m.MAX_CHANGES = m.MAX_CHANGES, 2
        self.addCleanup(setattr, m, 'MAX_CHANGES', limit)
        changes, report = self.review()
        self.assertEqual((changes, len(report)), ([], 3))

    def test_recent_cards_are_left_to_the_daily_check(self):
        self.card['date'] = '2026-11-25T02:00:00+00:00'
        self.save()
        with self.assertRaises(ValueError):   # Nothing old enough to review.
            self.review()

    def test_source_without_the_cards_stops_the_review(self):
        self.espn = [(['Someone Else', 'Another One'], [True, False])]
        with self.assertRaises(ValueError):
            self.review()


if __name__ == '__main__':
    unittest.main()
