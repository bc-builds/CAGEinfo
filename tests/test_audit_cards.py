import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('audit_cards', ROOT / 'scripts/audit-cards.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fight(fmid, red, blue, link=''):
    return (f'<div class="c-listing-fight" data-fmid="{fmid}"><div class="c-listing-fight__corner-name c-listing-fight__corner-name--red"><a href="/athlete/x">{red}</a></div>'
            f'<div class="c-listing-fight__corner-name c-listing-fight__corner-name--blue"><a href="/athlete/{link}">{blue}</a></div></div>')


class AuditCards(unittest.TestCase):
    def test_reports_what_each_side_lacks(self):
        page = '<div id="main-card">' + fight(1, 'Ana Uno', 'Bea Dos') + fight(2, 'Cris Tres', '', 'godofredo-pepey') + '</div>' + fight(3, 'Eva Seis', 'Fer Siete')
        found = m.compare([{'red': 'Bea Dos', 'blue': 'Ana Uno'}, {'red': 'Gil', 'blue': 'Hugo'}], page)
        self.assertEqual([(b['red'], b['links'][1], b['section']) for b in found['missing']], [('Cris Tres', 'godofredo-pepey', 'main'), ('Eva Seis', None, 'outside')])
        self.assertEqual(found['extra'], ['Gil vs Hugo'])


if __name__ == '__main__':
    unittest.main()
