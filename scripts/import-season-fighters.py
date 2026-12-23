"""Import missing participants of completed current-year cards from official UFC profiles.

Run from the repository root. Existing profiles are preserved; unverifiable profiles
are reported. Photos use the official URL, with the interface's existing fallback.
Use --next to import missing participants of the next announced/scheduled card.
Use --next-fight-night to select the next Fight Night instead.
Use --upcoming to cover every upcoming card in the feed.
Use --rankings to cover ranked fighters, resolved through the official rankings page.
Use --archive to cover the past seasons: the 2021–2025 cards of the archive and the 2018–2020 ones kept for old
fight videos (--video-bouts covers only the latter). Each profile added this way records the date of the fighter's
last UFC bout in all the saved data (lastUfcFight), shown as «Sin combates en UFC desde <año>» while they have no
bout on the current cards. --refresh-last-fight only recomputes that date for the profiles that carry it (no network).
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from urllib.request import Request, urlopen
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]

def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / filename)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

parser = module('rank_parser', 'sync-ufc-rankings.py')
countries = module('country_parser', 'sync-fighter-countries.py')
birth = module('birth_country', 'birth_country.py')
profiles = module('profile_parser', 'import-fighter-directory.py')
records = module('record_parser', 'sync-ufc-fighter-records.py')


def fetch(url):
    with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30) as r:
        data = r.read(3_000_001)
    if len(data) > 3_000_000:
        raise ValueError('Response too large')
    return data.decode('utf-8')


def verified_profile(page, athlete, date):
    record = records.parse_record(page, athlete)
    f = profiles.parse_profile(page, athlete, date)
    f['record'] = record
    photo = f.get('photoSource') or ''
    photo = photo.replace('https://ufc.com/', 'https://www.ufc.com/', 1)
    parsed = urlsplit(photo)
    f['image'] = photo if parsed.scheme == 'https' and parsed.hostname in ('www.ufc.com', 'ufc.com', 'dmxg5wxfqgb4u.cloudfront.net') else 'assets/images/fighter-placeholder.svg'
    f['photoCredit'] = 'UFC'
    for key in records.STAT_KEYS:
        value = f['info'].get(key)
        if value is not None and (not isinstance(value, (int, float)) or value < 0 or (key in records.PERCENT_STATS and value > 100)):
            f['info'][key] = None
    f['info']['statisticsSource'] = athlete['source']
    f['info']['statisticsConsulted'] = date
    return f


def direct_slug(name):
    plain = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', re.sub(r"[.']", '', plain)).strip('-')


def drop_impossible_debut(f):
    """UFC.com fills an unknown debut with a recent date: one after the fighter's last UFC bout is no debut."""
    try:
        debut = datetime.strptime(str(f['info'].get('debut') or '').replace('.', '').replace('Sept', 'Sep'), '%b %d, %Y').date()
    except ValueError:
        return
    if f.get('lastUfcFight') and debut > datetime.fromisoformat(f['lastUfcFight']).date() + timedelta(days=1):
        f['info']['debut'] = None


def last_bouts(feed):
    """Date (YYYY-MM-DD) of each fighter's newest bout in every saved card: current season, the 2021–2025 archive,
    the permanent fight history and the 2018–2020 cards kept for videos. Keyed by normalized name."""
    cards = [e for e in feed['events'] if e.get('status') == 'completed']
    archive = ROOT / 'assets/data/ufc-events-archive.json'
    if archive.exists():
        cards += [e for season in json.loads(archive.read_text())['seasons'].values() for e in season['events']]
    videos = ROOT / 'assets/data/video-bouts.json'
    if videos.exists():
        cards += json.loads(videos.read_text())['events']
    history = ROOT / 'assets/data/fight-history.json'
    if history.exists():
        cards += [{'date': b.get('date', ''), 'bouts': [b]} for b in json.loads(history.read_text())['bouts']]
    last = {}
    for e in cards:
        day = str(e.get('date', ''))[:10]
        for b in e.get('bouts', []):
            for n in (b.get('red'), b.get('blue')):
                if n and day > last.get(records.normalize(n), ''):
                    last[records.normalize(n)] = day
    return last


def refresh_last_fight(last_fight):
    """Recomputes lastUfcFight for the profiles that carry it, from every saved card."""
    data_path = ROOT / 'assets/js/fighter-directory-data.js'
    prefix, raw = data_path.read_text().split('export const additionalFighters = ', 1)
    data = json.loads(raw.strip().removesuffix(';'))
    changed = 0
    for f in data:
        if 'lastUfcFight' not in f:
            continue
        names = [f"{f.get('first', '')} {f.get('last', '')}".strip(), f.get('name', ''), *f.get('aliases', [])]
        when = max((last_fight.get(records.normalize(n), '') for n in names if n), default='')
        if when and when != f['lastUfcFight']:
            f['lastUfcFight'] = when
            changed += 1
    data_path.write_text(prefix + 'export const additionalFighters = ' + json.dumps(data, ensure_ascii=False, indent=2) + ';\n')
    print(f'Último combate recalculado en {changed} fichas', flush=True)


def main():
    date = datetime.now(timezone.utc).date().isoformat()
    feed = json.loads((ROOT / 'assets/data/ufc-events.json').read_text())
    events = sorted([e for e in feed['events'] if e.get('status') == 'completed' and datetime.fromisoformat(e['date'].replace('Z', '+00:00')).year == feed['year']], key=lambda e:e['date'], reverse=True)
    if '--upcoming' in sys.argv:
        now = datetime.now(timezone.utc)
        events = [e for e in feed['events'] if e.get('status') in ('scheduled', 'announced') and datetime.fromisoformat(e['date'].replace('Z', '+00:00')) > now]
    if '--next' in sys.argv or '--next-fight-night' in sys.argv:
        now = datetime.now(timezone.utc)
        events = sorted([e for e in feed['events'] if e.get('status') in ('scheduled', 'announced') and datetime.fromisoformat(e['date'].replace('Z', '+00:00')) > now and ('--next-fight-night' not in sys.argv or 'fight-night' in e['id'])], key=lambda e:e['date'])[:1]
    if '--rankings' in sys.argv:
        # The rankings page links every ranked athlete; treat it as one "card" of names.
        snapshot = json.loads((ROOT / 'assets/data/ufc-rankings.json').read_text())
        names = [n for c in snapshot['categories'] for n in [c.get('champion'), *c['names']] if n]
        events = [{'id': 'ufc-rankings', 'source': snapshot['source'], 'bouts': [{'red': n, 'blue': n} for n in names]}]
    last_fight = last_bouts(feed)
    if '--refresh-last-fight' in sys.argv:
        return refresh_last_fight(last_fight)
    if '--archive' in sys.argv or '--video-bouts' in sys.argv:
        # The 2018–2020 cards' addresses are their ids (UFC.com's own /event/<id>); the archive keeps its source.
        old = json.loads((ROOT / 'assets/data/video-bouts.json').read_text())['events']
        events = [{**e, 'source': 'https://www.ufc.com/event/' + e['id']} for e in old if re.fullmatch('[a-z0-9-]+', e.get('id', ''))]
        if '--archive' in sys.argv:
            archive = json.loads((ROOT / 'assets/data/ufc-events-archive.json').read_text())['seasons']
            events = [e for season in archive.values() for e in season['events'] if e.get('source')] + events
    if '--recent' in sys.argv:
        cutoff = datetime.now(timezone.utc) - timedelta(days=14)
        events = [e for e in events if datetime.fromisoformat(e['date'].replace('Z', '+00:00')) >= cutoff]
    # Ask the website's own resolver, so special cases and aliases never disagree with it.
    candidates = sorted({n for e in events for b in e['bouts'] for n in (b['red'], b['blue'])})
    resolved = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
        "import {directoryFighters, directoryFighterByName} from './assets/js/fighter-directory.js';"
        "const names = JSON.parse(process.argv[1]);"
        "console.log(JSON.stringify({known: directoryFighters.flatMap(f=>[`${f.first} ${f.last}`,...(f.aliases||[])]),"
        " linked: names.filter(n=>directoryFighterByName(n))}));", json.dumps(candidates)], cwd=ROOT, text=True))
    known = {records.normalize(n) for n in resolved['known'] + resolved['linked']}
    # A name with no Latin letters (a card saved in another alphabet) normalizes to '' and would match every unnamed
    # link on the card pages: left out, so only real names are looked up.
    missing = {records.normalize(n):n for n in candidates if records.normalize(n) and records.normalize(n) not in known}
    events = [e for e in events if any(records.normalize(b[k]) in missing for b in e['bouts'] for k in ('red', 'blue'))]
    if not missing:
        print('No missing participants')
        return
    found = {}
    def card(e):
        try:
            return e, fetch(e['source'])
        except Exception as ex:return e, ex
    with ThreadPoolExecutor(max_workers=8) as pool:
        for e, page in pool.map(card, events):
            if isinstance(page, Exception):
                print('Card failed:', e['id'], type(page).__name__, flush=True)
                continue
            tree=parser.Parser();tree.feed(page)
            flags=countries.parse_countries(page)
            for n in tree.root.find(lambda n:n.tag=='a' and '/athlete/' in n.attrs.get('href','')):
                key=records.normalize(n.text())
                if not key or key not in missing:continue
                slug=n.attrs['href'].split('/athlete/')[-1].split('?')[0].strip('/')
                if not re.fullmatch('[a-z0-9-]+',slug):continue
                f=found.setdefault(slug,dict(id='ufc-'+slug,name=n.text(),aliases=[],source='https://www.ufc.com/athlete/'+slug))
                if missing[key] not in f['aliases']:f['aliases'].append(missing[key])
                if slug in flags and not f.get('code'):f.update(flags[slug],countrySource=e['source'],countryConsulted=date)
    # Old cards lost some names, and with them the link: try the address UFC.com gives that name (the profile's own name
    # is verified below, as for the rest).
    linked={records.normalize(a) for f in found.values() for a in [f['name'],*f['aliases']]}
    for key,name in missing.items():
        slug=direct_slug(name)
        if key not in linked and slug and slug not in found:
            found[slug]=dict(id='ufc-'+slug,name=name,aliases=[name],source='https://www.ufc.com/athlete/'+slug)
    print('Missing names:',len(missing),'official profiles:',len(found),flush=True)
    # Debutants may not have an athlete page linked on the card yet; they are retried every run.
    linked={records.normalize(a) for f in found.values() for a in [f['name'],*f['aliases']]}
    for key,name in missing.items():
        if key not in linked:print(f'::warning::Sin perfil oficial enlazado en la cartelera todavía: {name}',flush=True)
    data_path=ROOT/'assets/js/fighter-directory-data.js'
    prefix, raw=data_path.read_text().split('export const additionalFighters = ',1)
    data=json.loads(raw.strip().removesuffix(';'))
    manifest_path=ROOT/'docs/fighter-directory-sources.json'
    manifest=json.loads(manifest_path.read_text())
    ids={f['id'] for f in data}
    manifest_ids={f['id'] for f in manifest}
    def profile(f):
        try:
            page=fetch(f['source'])
            try: result=verified_profile(page,f,date)
            except ValueError:
                # UFC can redirect an old cached URL to search; request its English page explicitly.
                result=verified_profile(fetch(f['source']+'?language_content_entity=en'),f,date)
            return f,result
        except Exception as ex:return f,ex
    added=0; failures=[]
    with ThreadPoolExecutor(max_workers=8) as pool:
        for i,(f,result) in enumerate(pool.map(profile,found.values())):
            if isinstance(result,Exception):failures.append({'name':f['name'],'source':f['source'],'error':str(result)})
            elif records.normalize(result['name']) not in known and f['id'] not in ids:
                if result.get('division') in (None, '', 'No indicada'):
                    result['division'] = profiles.division_from_events(result['name'], feed['events']) or result.get('division')
                when = max((last_fight.get(records.normalize(n), '') for n in [f['name'], *f['aliases']]), default='')
                if when: result['lastUfcFight'] = when
                drop_impossible_debut(result)
                birth.fill(result, date)
                data.append(result);ids.add(f['id']);known.add(records.normalize(result['name']));added+=1
                if f['id'] not in manifest_ids:manifest.append(f);manifest_ids.add(f['id'])
            if (i+1)%25==0:print('Reviewed',i+1,'added',added,flush=True)
    data_path.write_text(prefix+'export const additionalFighters = '+json.dumps(data,ensure_ascii=False,indent=2)+';\n')
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    for failure in failures:print(f"::warning::Perfil no verificado, se reintentará: {failure['name']} ({failure['error']})",flush=True)
    print(json.dumps({'added':added,'failures':failures},ensure_ascii=False,indent=2),flush=True)

if __name__=='__main__':main()
