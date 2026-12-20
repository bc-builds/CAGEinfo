import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('fighter_status', Path(__file__).resolve().parents[1] / 'scripts/sync-fighter-status.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
bio = lambda status: f'<div class="c-bio__field"><div class="c-bio__label">Status</div>\n<div class="c-bio__text">{status}</div>\n</div>'


class FighterStatusTests(unittest.TestCase):
    def test_reads_the_status_field_of_the_bio_box(self):
        self.assertEqual(m.parse_status(bio('Retired')), 'retired')
        self.assertEqual(m.parse_status(bio('Not Fighting')), 'not-fighting')
        self.assertEqual(m.parse_status(bio(' Active ')), 'active')
        self.assertIsNone(m.parse_status(bio('Something else')))
        self.assertIsNone(m.parse_status('<p>sin biografía</p>'))
        self.assertIsNone(m.parse_status(None))

    def test_an_unread_page_keeps_the_previous_status(self):
        self.assertEqual(m.merge({'a': 'active', 'b': 'retired'}, {'a': 'retired', 'b': None, 'c': 'not-fighting'}),
                         {'a': 'retired', 'b': 'retired', 'c': 'not-fighting'})


if __name__ == '__main__':
    unittest.main()
