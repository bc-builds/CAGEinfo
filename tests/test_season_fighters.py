import importlib.util
from pathlib import Path
import unittest
s=importlib.util.spec_from_file_location('season',Path(__file__).resolve().parents[1]/'scripts/import-season-fighters.py')
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class SeasonTests(unittest.TestCase):
    athlete={'id':'ufc-test','name':'Test Fighter','aliases':[],'source':'https://www.ufc.com/athlete/test'}
    page='<h1 class="hero-profile__name">Test Fighter</h1><p class="hero-profile__division-body">12-3-0 (W-L-D)</p>'
    def test_verified_identity_and_missing_fields(self):
        f=m.verified_profile(self.page,self.athlete,'2026-10-13')
        self.assertEqual(f['record'],'12-3-0')
        self.assertIsNone(f['info']['strikesLanded'])
        self.assertNotIn('stance',f)
        self.assertEqual(f['image'],'assets/images/fighter-placeholder.svg')
    def test_last_fight_uses_every_saved_card(self):
        import json, tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); (root / 'assets/data').mkdir(parents=True); (root / 'assets/js').mkdir(parents=True)
            card = lambda date, red, blue: {'date': date, 'bouts': [{'red': red, 'blue': blue}]}
            (root / 'assets/data/video-bouts.json').write_text(json.dumps({'events': [card('2020-06-07T02:00:00Z', 'Old Timer', 'X')]}))
            (root / 'assets/data/ufc-events-archive.json').write_text(json.dumps({'seasons': {'2023': {'events': [card('2023-08-26T02:00:00Z', 'Old Timer', 'Y')]}}}))
            (root / 'assets/data/fight-history.json').write_text(json.dumps({'bouts': [{'date': '2022-01-01T00:00:00Z', 'red': 'Old Timer', 'blue': 'Z'}]}))
            (root / 'assets/js/fighter-directory-data.js').write_text('export const additionalFighters = ' + json.dumps([
                {'id': 'ufc-old-timer', 'first': 'Old', 'last': 'Timer', 'name': 'Old Timer', 'aliases': [], 'lastUfcFight': '2020-06-07'},
                {'id': 'ufc-active', 'first': 'Act', 'last': 'Ive', 'name': 'Act Ive', 'aliases': []}]) + ';\n')
            original, m.ROOT = m.ROOT, root
            try:
                last = m.last_bouts({'events': [card('2026-01-01T00:00:00Z', 'Someone', 'Else') | {'status': 'scheduled'}]})
                self.assertEqual(last[m.records.normalize('Old Timer')], '2023-08-26')
                m.refresh_last_fight(last)
                data = json.loads((root / 'assets/js/fighter-directory-data.js').read_text().split(' = ', 1)[1].rstrip(';\n'))
                self.assertEqual(data[0]['lastUfcFight'], '2023-08-26')
                self.assertNotIn('lastUfcFight', data[1])
            finally:
                m.ROOT = original

    def test_direct_address(self):
        self.assertEqual([m.direct_slug(n) for n in ('C.J. Keith', 'João Zeferino', "Sean O'Malley")], ['cj-keith', 'joao-zeferino', 'sean-omalley'])

    def test_impossible_debut(self):
        profiles = [{'lastUfcFight': '2011-09-17', 'info': {'debut': d}} for d in ('Dec. 18, 2026', 'Jul. 2, 2011', None)]
        for f in profiles: m.drop_impossible_debut(f)
        self.assertEqual([f['info']['debut'] for f in profiles], [None, 'Jul. 2, 2011', None])

    def test_wrong_identity(self):
        with self.assertRaises(ValueError):m.verified_profile(self.page.replace('Test Fighter','Someone Else'),self.athlete,'2026-10-13')
if __name__=='__main__':unittest.main()
