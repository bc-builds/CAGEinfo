import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('second_records', ROOT / 'scripts/sync-second-records.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fighter(n, name, record, **more):
    return {'id': n, 'name': name, 'aliases': [name], 'record': record, 'lastUfcFight': '2015-01-04', **more}


class SecondRecords(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.fighters = [fighter('a', 'José Aldo', '10-1-0'), fighter('b', 'Ann Lee', '20-5-0'), fighter('c', 'Bo Nickal', '7-1-0'),
                         fighter('d', 'Cy Young', '5-5-0'), fighter('e', 'Di Marco', '4-0-0', recordSourceUrl='https://example.com'),
                         {'id': 'f', 'name': 'Ed Shaw', 'record': '3-0-0'}]
        # ESPN: more bouts, fewer, contradictory figures and one more; the last two must not even be asked for.
        self.second = {'1': '15-3-0', '2': '19-5-0', '3': '9-0-0', '4': '5-6-0', '5': '9-9-0', '6': '9-9-0'}
        self.ways = {}
        self.current = []
        self.bouts = [('José Aldo', 'Ann Lee'), ('Bo Nickal', 'Cy Young'), ('Di Marco', 'Ed Shaw')]
        self.asked = []

    def write(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text if isinstance(text, str) else json.dumps(text))

    def get(self, url):
        if '/athletes/' in url:
            n = url.split('/athletes/')[1].split('/')[0]
            self.asked.append(n)
            if self.second[n] is None:
                raise OSError('down')
            ways = [{'name': k, 'value': v} for k, v in zip(('tkos', 'submissions'), self.ways.get(n, ()))]
            return {'items': [{'name': 'overall', 'summary': self.second[n], 'stats': ways}]}
        names = [('Ann Lee', 2), ('Jose Aldo', 1)], [('Bo Nickal', 3), ('Cy Young', 4)], [('Di Marco', 5), ('Ed Shaw', 6)]
        return {'events': [{'id': '9', 'date': '2015-01-04T03:00Z', 'competitions': [
            {'id': str(i), 'competitors': [{'id': str(n), 'athlete': {'displayName': name}} for name, n in pair]} for i, pair in enumerate(names)]}]}

    def run_sync(self, **more):
        self.write(m.DIRECTORY, 'export const additionalFighters = ' + json.dumps(self.fighters) + ';\n')
        self.write(m.OFFICIAL, {'records': {'a': {'record': '11-1-0'}}})
        self.write(m.review.FEED, {'events': self.current})
        self.write(m.review.ARCHIVE, {'seasons': {'2015': {'events': [
            {'id': 'x', 'date': '2015-01-04T03:00:00Z', 'status': 'completed', 'bouts': [{'red': r, 'blue': b} for r, b in self.bouts]}]}}})
        return m.sync(self.root, '2026-12-23', get=self.get, **more)

    def saved(self):
        return json.loads((self.root / m.TARGET).read_text())

    def test_only_records_that_include_the_official_one(self):
        self.run_sync()
        # The official record is the published one (11-1-0), not the catalogue's.
        self.assertEqual(self.saved()['records'], {'a': {'record': '15-3-0', 'official': '11-1-0', 'athlete': '1'}, 'd': {'record': '5-6-0', 'official': '5-5-0', 'athlete': '4'}})
        self.assertEqual(sorted(self.asked), ['1', '2', '3', '4'])

    def test_a_fighter_who_returns_goes_back_to_the_official_record(self):
        self.run_sync()
        self.current = [{'id': 'y', 'date': '2027-01-01T00:00:00Z', 'status': 'upcoming', 'bouts': [{'red': 'Cy Young', 'blue': 'New Man'}]}]
        m.MIN_SHARE, before = 0.4, m.MIN_SHARE
        self.addCleanup(setattr, m, 'MIN_SHARE', before)
        self.assertEqual(set(self.run_sync()), {'a'})

    def test_a_failing_source_saves_nothing(self):
        self.run_sync()
        before = self.saved()
        self.second.update({'1': None, '2': None})
        with self.assertRaises(ValueError):
            self.run_sync()
        self.assertEqual(self.saved(), before)

    def test_one_unread_record_keeps_its_figure(self):
        self.run_sync()
        self.second['1'] = None
        m.MIN_SHARE, before = 0.7, m.MIN_SHARE
        self.addCleanup(setattr, m, 'MIN_SHARE', before)
        self.assertEqual(self.run_sync()['a']['record'], '15-3-0')

    def test_wins_by_method_come_with_the_record(self):
        self.fighters[0]['info'] = {'koWins': 4.0, 'submissionWins': None}
        for ways, kept in (((5.0, 3.0), (5, 3)), ((4.0, 0.0), (4, 0)), ((3.0, 9.0), None), ((9.0, 9.0), None), ((5.0, None), None), ((), None)):
            self.ways = {'1': ways}
            entry = self.run_sync()['a']
            self.assertEqual((entry['ko'], entry['sub']) if kept else entry.get('ko'), kept, ways)
            self.assertEqual(entry['record'], '15-3-0')

    def test_wins_by_method_are_filled_in_when_only_they_are_missing(self):
        self.fighters[1].update(record='19-5-0')   # Same record as ESPN's.
        self.ways = {'2': (6.0, 4.0)}
        self.assertEqual(self.run_sync()['b'], {'record': '19-5-0', 'official': '19-5-0', 'athlete': '2', 'ko': 6, 'sub': 4})
        # UFC.com publishes one of them: its figures stay.
        (self.root / m.TARGET).unlink()
        self.fighters[1]['info'] = {'koWins': 5.0}
        self.assertNotIn('b', self.run_sync())

    def test_dry_run_writes_nothing(self):
        self.run_sync(dry_run=True)
        self.assertFalse((self.root / m.TARGET).exists())


if __name__ == '__main__':
    unittest.main()
