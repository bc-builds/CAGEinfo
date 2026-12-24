"""Past seasons join the permanent fight history only when they look complete."""
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('history_year', Path(__file__).resolve().parents[1] / 'scripts/import-history-year.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fight(red, blue, outcome='red'):
    corner = lambda side: (f'<div class="c-listing-fight__corner--{side}">'
                           + ('<div class="c-listing-fight__outcome--win">Win</div>' if outcome == side else '') + '</div>')
    extra = '<div class="c-listing-fight__outcome--draw">Draw</div>' if outcome == 'draw' else '<div class="c-listing-fight__outcome--nc">NC</div>' if outcome == 'nc' else ''
    return (f'<div class="c-listing-fight">{corner("red")}{corner("blue")}{extra}'
            f'<div class="c-listing-fight__corner-name--red">{red}</div><div class="c-listing-fight__corner-name--blue">{blue}</div>'
            f'<div class="method">KO/TKO</div><div class="round">2</div><div class="time">1:00</div></div>')


def no_contest_fight(red, blue, method):
    return (f'<div class="c-listing-fight"><div class="c-listing-fight__corner--red"></div><div class="c-listing-fight__corner--blue"></div>'
            f'<div class="c-listing-fight__corner-name--red">{red}</div><div class="c-listing-fight__corner-name--blue">{blue}</div>'
            f'<div class="method">{method}</div><div class="round">1</div><div class="time">3:13</div></div>')


def page(when, main, prelims=()):
    stamp = int(datetime(*when, tzinfo=timezone.utc).timestamp())
    return (f'<div class="c-hero__headline-suffix" data-timestamp="{stamp}"></div>'
            f'<div id="main-card">{"".join(main)}</div><div id="prelims-card">{"".join(prelims)}</div>')


class HistoryYearTests(unittest.TestCase):
    def test_namesakes_are_told_apart_by_division(self):
        division = lambda text: f'<div class="c-listing-fight__class-text">{text}</div>'
        inside = lambda html, text: html.replace('<div class="method">', division(text) + '<div class="method">', 1)
        card = page((2024, 3, 30, 23), [inside(fight('Chris Weidman', 'Bruno Silva', 'blue'), 'Middleweight Bout'),
                                        inside(fight('Cody Durden', 'Bruno Silva', 'blue'), 'Flyweight Bout')])
        event = m.parse_event(card, 'ufc-fight-night-march-30-2024', 2024)
        self.assertEqual([b['blue'] for b in event['bouts']], ['Bruno Blindado Silva', 'Bruno Silva'])
        self.assertEqual([b['winner'] for b in event['event']['bouts']], ['Bruno Blindado Silva', 'Bruno Silva'])
        live = m.parse_event(card, 'ufc-fight-night-march-30-2024', 2024, live=True)
        self.assertEqual([b['blue'] for b in live['bouts']], ['Bruno Silva', 'Bruno Silva'])

    def test_mislabelled_opponent_of_bektic(self):
        division = '<div class="c-listing-fight__class-text">{}</div>'.format
        inside = lambda html, text: html.replace('<div class="method">', division(text) + '<div class="method">', 1)
        card = page((2018, 1, 27, 23), [inside(fight('Mirsad Bektic', 'Гловер Тейшейра'), 'Featherweight Bout')])
        event = m.parse_event(card, 'ufc-fight-night-charlotte-january-27-2018', 2018)
        self.assertEqual([(b['red'], b['blue'], b['result']) for b in event['bouts']], [('Mirsad Bektic', 'Godofredo Pepey', 'red')])

    def test_opponents_and_results_ufc_deleted(self):
        card = page((2017, 7, 22, 23), [fight('Shane Burgos', ''), fight('Otro Luchador', '')])
        event = m.parse_event(card, 'ufc-fight-night-long-island-2017', 2017)
        self.assertEqual([(b['red'], b['blue'], b['result']) for b in event['bouts']], [('Shane Burgos', 'Godofredo Pepey', 'red')])
        self.assertEqual(event['incomplete'], 1)   # A blank that nobody checked is still left out, never guessed.
        event = m.parse_event(page((2015, 5, 23, 23), [fight('Islam Makhachev', '', None)]), 'ufc-187', 2015)
        self.assertEqual([event['event']['bouts'][0][k] for k in ('blue', 'winner', 'method', 'round', 'time')], ['Leo Kuntz', 'Islam Makhachev', 'Submission', '2', '2:38'])
        event = m.parse_event(page((2018, 11, 3, 23), [fight('Matt Frevola', 'Lando Vannata', None), fight('Brian Kelleher', 'Montel Jackson', None)]), 'ufc-230', 2018)
        self.assertEqual([b['result'] for b in event['bouts']], ['draw'])
        self.assertEqual([b['outcome'] for b in event['event']['bouts']], ['Empate', 'Combate cancelado'])
        # Whole bouts gone from the card: back in their place, once, also as headliner.
        event = m.parse_event(page((2020, 7, 19, 0), [fight('Jack Hermansson', 'Kelvin Gastelum', 'red')]), 'ufc-fight-night-july-18-2020', 2020)
        self.assertEqual(event['event']['subtitle'], 'Joseph Benavidez vs Deiveson Figueiredo')
        self.assertEqual([(b['red'], b['result']) for b in event['bouts']], [('Jack Hermansson', 'red'), ('Joseph Benavidez', 'blue')])
        event = m.parse_event(page((2020, 7, 19, 0), [fight('Joseph Benavidez', 'Deiveson Figueiredo', 'blue')]), 'ufc-fight-night-july-18-2020', 2020)
        self.assertEqual(len(event['bouts']), 1)
        # Overturned by the commission: a no contest, whatever UFC.com says.
        event = m.parse_event(page((2015, 5, 30, 19), [fight('', 'Damon Jackson', 'red')]), 'ufc-fight-night-goiania-2015', 2015)
        self.assertEqual((event['bouts'][0]['result'], event['event']['bouts'][0]['winner']), ('nc', None))

    def test_parses_results_of_that_year_only(self):
        event = m.parse_event(page((2025, 3, 8, 23), [fight('Ana Uno', 'Bea Dos'), fight('Cris Tres', 'Dani Cuatro', 'blue')],
                                   [fight('Eva Cinco', 'Fer Seis', 'draw'), fight('Gil Siete', 'Hugo Ocho', 'nc'), fight('Ines', 'Juan', None)]),
                              'ufc-fight-night-march-08-2025', 2025)
        self.assertEqual([b['result'] for b in event['bouts']], ['red', 'blue', 'draw', 'nc'])
        self.assertEqual(event['incomplete'], 1)
        self.assertEqual(len(event['event']['bouts']), 5)   # Ines vs Juan kept on the card without a result.
        self.assertEqual(event['bouts'][0]['title'], 'UFC Fight Night')
        self.assertIsNone(m.parse_event(page((2024, 12, 14, 23), [fight('A', 'B')]), 'ufc-310', 2025))
        self.assertEqual(m.parse_event(page((2025, 1, 18, 23), [fight('A', 'B')]), 'ufc-311', 2025)['bouts'][0]['title'], 'UFC 311')
        archived = event['event']   # The full card, in the shape of the events feed.
        self.assertEqual((archived['id'], archived['number'], archived['eventKind'], archived['status']), ('ufc-fight-night-march-08-2025', None, 'fight-night', 'completed'))
        self.assertEqual(archived['source'], 'https://www.ufc.com/event/ufc-fight-night-march-08-2025')
        self.assertEqual(archived['subtitle'], 'Ana Uno vs Bea Dos')
        self.assertEqual([(b['section'], b['winner'], b['outcome']) for b in archived['bouts']],
                         [('main', 'Ana Uno', None), ('main', 'Dani Cuatro', None), ('prelims', None, 'Empate'), ('prelims', None, 'Sin resultado (No contest)'),
                          ('prelims', None, 'Resultado no publicado por UFC')])
        self.assertEqual(m.parse_event(page((2025, 1, 18, 23), [fight('A', 'B')]), 'ufc-311', 2025)['event']['number'], 311)

    def test_whole_year_and_season_check(self):
        cards = {f'ufc-fight-night-{m.MONTHS[i % 12]}-{(i % 27) + 1:02d}-2025': page((2025, i % 12 + 1, (i % 27) + 1, 23),
                 [fight(f'R{i}-{j}', f'B{i}-{j}') for j in range(12)]) for i in range(35)}
        events, missing = m.import_year(2025, [], read=cards.get, workers=2)
        self.assertEqual(len(events), 35)
        self.assertEqual(missing, 365 - 35)
        self.assertEqual(m.check_season(events, 2025), [])
        self.assertTrue(m.check_season(events[:10], 2025))   # Too few cards: nothing is written.
        partial = [{**e, 'bouts': e['bouts'][:2]} for e in events]
        self.assertTrue(m.check_season(partial, 2025))                     # Cards with two results: refused in recent seasons…
        self.assertEqual(m.check_season([{**e, 'bouts': e['bouts'][:6]} for e in events], 2017), [])   # …kept before 2021.
        self.assertTrue(m.check_season(partial, 2017))                     # 70 results in all is still too few.

    def test_older_fight_nights_come_from_the_listing(self):
        import datetime as dt
        stamp = lambda y, mth: int(dt.datetime(y, mth, 1, tzinfo=dt.timezone.utc).timestamp())
        pages = {0: f'<a href="/event/ufc-fight-night-phoenix-2019">x</a><a href="/event/ufc-230">y</a><div data-timestamp="{stamp(2019, 1)}"></div>',
                 1: f'<a href="/event/ufc-fight-night-belfast">x</a><a href="/event/ufc-fight-night-saint-louis-2018">y</a><div data-timestamp="{stamp(2018, 6)}"></div>',
                 2: f'<a href="/event/ufc-fight-night-older">x</a><div data-timestamp="{stamp(2017, 6)}"></div>'}
        listed = m.listed_slugs(2018, read_page=lambda n: pages.get(n, ''))
        self.assertEqual(listed, ['ufc-fight-night-belfast', 'ufc-fight-night-saint-louis-2018', 'ufc-fight-night-older'])   # Other years and numbered cards left out.
        self.assertIn('ufc-fight-night-belfast', m.candidates(2018, [], listed))
        self.assertEqual(len(m.candidates(2018, [228], ['ufc-228'])), len(set(m.candidates(2018, [228], ['ufc-228']))))

    def test_older_cards_take_the_image_of_their_page(self):
        hero = '<div class="c-hero c-hero--full"><picture><source srcset="https://ufc.com/images/styles/background_image_xl/s3/2018-10/GettyImages-1.jpg?VersionId=a&amp;itok=b 1x, https://ufc.com/x_2x.jpg 2x"></picture></div>'
        self.assertEqual(m.page_image(hero), 'https://ufc.com/images/styles/background_image_xl/s3/2018-10/GettyImages-1.jpg?VersionId=a&itok=b')
        self.assertEqual(m.page_image('<meta property="og:image" content="/sites/default/files/2016/event-art.jpg">'), 'https://www.ufc.com/sites/default/files/2016/event-art.jpg')
        self.assertEqual(m.page_image('<meta property="og:image" content="https://www.ufc.com/s3/2016-05/ufc-fight-night-89-art.jpg">'), 'https://www.ufc.com/s3/2016-05/ufc-fight-night-89-art.jpg')
        self.assertIsNone(m.page_image('<meta property="og:image" content="https://example.com/a.jpg">'), 'Only UFC hosts')
        self.assertIsNone(m.page_image('<meta property="og:image" content="https://www.ufc.com/themes/custom/ufc/logo.png">'))
        self.assertIsNone(m.page_image('<p>nada</p>'))

    def test_bonuses_go_to_the_corner_the_icon_points_at(self):
        tree = m.html.Parser()
        tree.feed('<div class="c-listing-fight"><div class="c-listing-fight__awards"><div class="c-listing-fight__banner--award">'
                  '<span class="text">Fight of the Night / Performance of the Night</span><span class="award-icon award-icon--right"></span></div></div></div>'
                  '<div class="c-listing-fight"><div class="c-listing-fight__awards"><div class="c-listing-fight__banner--award">'
                  '<span class="award-icon award-icon--left"></span><span class="text">Performance of the Night</span></div></div></div>'
                  '<div class="c-listing-fight"><div class="c-listing-fight__awards"> </div></div>')
        first, second, third = tree.root.find('c-listing-fight')
        self.assertEqual(m.html.bonuses(first, 'Ana', 'Bea', 'Bea'), [{'award': 'fight', 'fighter': None}, {'award': 'performance', 'fighter': 'Bea'}])
        self.assertEqual(m.html.bonuses(second, 'Cris', 'Dani', 'Dani'), [{'award': 'performance', 'fighter': 'Cris'}], 'The icon wins over the result')
        self.assertEqual(m.html.bonuses(third, 'Eva', 'Fer'), [])

    def test_no_contest_told_by_the_method(self):
        event = m.parse_event(page((2025, 10, 25, 20), [no_contest_fight('Tom Aspinall', 'Ciryl Gane', 'Could Not Continue'),
                                                        no_contest_fight('Ana', 'Bea', 'Overturned'),
                                                        no_contest_fight('Cris', 'Dani', '')]), 'ufc-321', 2025)
        self.assertEqual([(b['red'], b['result']) for b in event['bouts']], [('Tom Aspinall', 'nc'), ('Ana', 'nc')])
        self.assertEqual(event['incomplete'], 1)   # No method shown: no result in the history…
        self.assertEqual([b['outcome'] for b in event['event']['bouts']][-1], 'Resultado no publicado por UFC')   # …but the bout stays on the card.
        self.assertEqual(event['event']['subtitle'], 'Tom Aspinall vs Ciryl Gane')
        self.assertEqual(event['event']['bouts'][0]['outcome'], 'Sin resultado (No contest)')

    def test_archive_keeps_other_seasons(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            m.ARCHIVE = Path(folder) / 'archive.json'
            m.write_archive(2024, [{'id': 'ufc-300', 'date': '2024-04-13T22:00:00+00:00'}])
            m.write_archive(2025, [{'id': 'ufc-311', 'date': '2025-01-18T23:00:00+00:00'}])
            seasons = m.read_archive()['seasons']
            self.assertEqual(list(seasons), ['2025', '2024'])
            self.assertEqual(seasons['2024']['events'][0]['id'], 'ufc-300')

    def test_merge_keeps_saved_results(self):
        saved = {'schemaVersion': 1, 'bouts': [{'date': '2025-03-08T23:00:00+00:00', 'event': 'e', 'title': 'UFC 1', 'red': 'A', 'blue': 'B', 'result': 'nc'}]}
        events = [{'bouts': [{'date': '2025-03-08T23:00:00+00:00', 'event': 'e', 'title': 'UFC 1', 'red': 'A', 'blue': 'B', 'result': 'red'},
                             {'date': '2025-03-08T23:00:00+00:00', 'event': 'e', 'title': 'UFC 1', 'red': 'C', 'blue': 'D', 'result': 'blue'}]}]
        merged, added = m.merge(saved, events)
        self.assertEqual(added, 1)
        self.assertEqual(next(b for b in merged['bouts'] if b['red'] == 'A')['result'], 'nc')



class LenientPagesTest(unittest.TestCase):
    """Only for the older fights kept for their videos (import-video-bouts.py): the season importer stays strict."""
    def test_fights_outside_sections_are_read_only_when_lenient(self):
        stamp = int(datetime(2020, 7, 16, tzinfo=timezone.utc).timestamp())
        html = f'<div class="c-hero__headline-suffix" data-timestamp="{stamp}"></div><div id="download-card-id">' + fight('Amir Albazi', 'Malcolm Gordon') + '</div>'
        self.assertIsNone(m.parse_event(html, 'ufc-fight-night-july-14-2020', 2020)['event'])
        event = m.parse_event(html, 'ufc-fight-night-july-14-2020', 2020, lenient=True)['event']
        self.assertEqual([(b['red'], b['blue']) for b in event['bouts']], [('Amir Albazi', 'Malcolm Gordon')])

    def test_2010_to_2012_corrections(self):
        r = m.recovered
        self.assertEqual(r.names('ufc-147', 'Гловер Тейшейра', 'Rony Jason'), ('Godofredo Pepey', 'Rony Jason'))   # Another fighter's page, in Russian.
        self.assertEqual(r.result('ufc-131', 'Shane Carwin', 'Junior Dos Santos', True)['winner'], 'Junior Dos Santos')
        self.assertEqual(r.result('ufc-live-jones-vs-matyushenko', 'Jon Jones', 'Vladimir Matyushenko', True)['division'], 'Light Heavyweight Bout')
        self.assertEqual(r.result('ufc-214', 'Daniel Cormier', 'Jon Jones', True)['outcome'], 'nc')   # Overturned: no reign.
        self.assertEqual(r.place('uvs6', ''), 'Verizon Center, Washington, D.C. United States')
        self.assertEqual(r.place('ufc-300', 'T-Mobile Arena'), 'T-Mobile Arena')
        self.assertFalse([s for s in m.candidates(2010, [108]) if 'january' in s])   # No dated addresses before 2013.

    def test_2005_to_2009_corrections(self):
        r = m.recovered
        root = Path(__file__).resolve().parents[1]
        archive = {e['id']: e for y in json.loads((root / 'assets/data/ufc-events-archive.json').read_text())['seasons'].values() for e in y['events']}
        bout = lambda event, one: next(b for b in archive[event]['bouts'] if one in (b['red'], b['blue']))
        # UFC.com's pages mark the loser of these as the winner.
        for event, winner in (('ultimate-fighter-i-finale', 'Rich Franklin'), ('ufc-65', 'Georges St-Pierre'), ('ufc-91', 'Brock Lesnar'), ('ufc-75', 'Thiago Silva')):
            self.assertEqual(bout(event, winner)['winner'], winner, event)
        self.assertEqual(bout('ufc-55', 'Ron Faircloth')['outcome'], 'Sin resultado (No contest)')   # Missing on UFC.com's page.
        for event, pair in r.DATA['headliners'].items():
            first = archive[event]['bouts'][0]
            self.assertEqual(f"{first['red']}|{first['blue']}", pair)
            self.assertEqual(archive[event]['subtitle'], pair.replace('|', ' vs '))
        card = [{'red': 'Jonathan Goulet', 'blue': 'Luke Cummo'}, {'red': 'Anderson Silva', 'blue': 'Chris Leben'}, {'red': 'Rashad Evans', 'blue': 'Stephan Bonnar'}]
        r.headliner_first('ufc-fight-night-7', card)
        self.assertEqual([b['red'] for b in card], ['Anderson Silva', 'Jonathan Goulet', 'Rashad Evans'])
        saved = {(b['event'], frozenset((b['red'], b['blue']))): b for b in json.loads((root / 'assets/data/fight-history.json').read_text())['bouts']}
        for event in (e for e in archive.values() if e['date'] < '2010'):   # The history says the same as the cards.
            for b in event['bouts']:
                h = saved[event['id'], frozenset((b['red'], b['blue']))]
                self.assertEqual(h[h['result']] if h['result'] in ('red', 'blue') else None, b['winner'], event['id'])

    def test_single_list_cards_get_their_sections(self):
        bout = lambda red, blue: {'red': red, 'blue': blue, 'section': 'main'}
        key, section = next(iter(m.recovered.DATA['sections']['ufc-fox-7'].items()))
        card = [bout('Benson Henderson', 'Gilbert Melendez'), bout(*key.split('|')), bout('Frank Mir', 'Daniel Cormier')]
        m.recovered.sort_sections('ufc-fox-7', card)
        self.assertEqual([b['section'] for b in card], ['main', 'main', section])
        self.assertEqual(card[1]['red'], 'Frank Mir')

    def test_bonuses_ufc_com_lacks_are_kept(self):
        r = m.recovered
        card = [{'red': 'Chris Weidman', 'blue': 'Anderson Silva'}, {'red': 'Frankie Edgar', 'blue': 'Charles Oliveira'}]
        key = next(k for k in r.DATA['bonuses'] if k == 'ufc-162')
        for _, pair, _ in r.DATA['bonuses'][key]['awards']:
            red, blue = pair.split('|')
            if not any({b['red'], b['blue']} == {red, blue} for b in card):
                card.append({'red': red, 'blue': blue})
        for b in card:   # The same order of corners as the saved card.
            if f"{b['blue']}|{b['red']}" in [a[1] for a in r.DATA['bonuses'][key]['awards']]:
                b['red'], b['blue'] = b['blue'], b['red']
        self.assertTrue(r.add_bonuses(key, card))
        self.assertIn({'award': 'fight', 'fighter': None}, next(b for b in card if 'Frankie Edgar' in b.values())['bonuses'])
        self.assertFalse(r.add_bonuses(key, card), 'A second pass changes nothing')
        archive = {e['id']: e for y in json.loads((Path(__file__).resolve().parents[1] / 'assets/data/ufc-events-archive.json').read_text())['seasons'].values() for e in y['events']}
        for event, saved in r.DATA['bonuses'].items():
            bouts = {f"{b['red']}|{b['blue']}": b for b in archive[event]['bouts']}
            for award, pair, fighter in saved['awards']:
                self.assertIn({'award': award, 'fighter': fighter}, bouts[pair]['bonuses'], event)
                self.assertTrue(fighter is None if award == 'fight' else fighter in pair.split('|'), event)

    def test_old_broadcast_addresses_are_not_numbered_cards(self):
        stamp = int(datetime(2014, 1, 26, tzinfo=timezone.utc).timestamp())
        html = f'<div class="c-hero__headline-suffix" data-timestamp="{stamp}"></div><div id="download-card-id">' + fight('Benson Henderson', 'Josh Thomson') + '</div>'
        event = m.parse_event(html, 'fox10', 2014, lenient=True)['event']
        self.assertEqual((event['number'], event['eventKind'], event['title']), (None, 'fight-night', 'UFC Fight Night'))
        self.assertTrue(m.numbered('ufc-169'))

    def test_a_bout_listed_twice_is_merged_only_when_lenient(self):
        html = page((2018, 11, 4), [fight('Daniel Cormier', 'Derrick Lewis'), fight('Daniel Cormier', 'Derrick Lewis'), fight('Israel Adesanya', 'Derek Brunson')])
        with self.assertRaises(ValueError):
            m.parse_event(html, 'ufc-230', 2018)
        event = m.parse_event(html, 'ufc-230', 2018, lenient=True)['event']
        self.assertEqual([(b['red'], b['blue']) for b in event['bouts']], [('Daniel Cormier', 'Derrick Lewis'), ('Israel Adesanya', 'Derek Brunson')])


if __name__ == '__main__':
    unittest.main()
