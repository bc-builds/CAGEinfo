// Past seasons in Carteleras: the archive loads on demand and only accepts valid finished cards.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
globalThis.localStorage = { getItem() {}, setItem() {} };
const card = (id, number, date, extra = {}) => ({ id, number, eventKind: number ? 'numbered' : 'fight-night', title: number ? `UFC ${number}` : 'UFC Fight Night',
  subtitle: 'A vs B', status: 'completed', date, location: 'Arena, City Country', type: 'official', source: `https://www.ufc.com/event/${id}`,
  checkedAt: '2026-11-27', poster: null, posterAlt: null,
  bouts: [{ red: 'A', blue: 'B', section: 'main', division: 'Lightweight Bout', winner: 'A', outcome: null, method: 'KO/TKO', round: '1', time: '1:00' }], ...extra });
const fixture = { schemaVersion: 1, source: 'UFC', seasons: { 2025: { events: [
  card('ufc-311', 311, '2025-01-18T23:00:00+00:00'),
  card('ufc-fight-night-march-08-2025', null, '2025-03-08T23:00:00+00:00'),
  card('ufc-312', 312, '2026-02-08T23:00:00+00:00'),                       // Wrong season: rejected.
  card('ufc-313', 313, '2025-03-08T23:00:00+00:00', { status: 'announced' }), // Not finished: rejected.
] } } };
let requests = 0;
globalThis.fetch = async () => { requests++; return { ok: true, json: async () => fixture }; };
const feed = await import('../assets/js/events-feed.js');
assert.equal(feed.archiveLoaded(), false);
assert.equal(requests, 0, 'Nothing is downloaded until a past season is needed');
assert.equal(await feed.loadEventArchive(), true);
await feed.loadEventArchive();
assert.equal(requests, 1, 'Loaded once');
assert.deepEqual(feed.archivedEvents(2025).map(e => e.id), ['ufc-fight-night-march-08-2025', 'ufc-311']);
assert.equal(feed.archivedEvent('ufc-311').title, 'UFC 311');
assert.equal(feed.archivedEvent('ufc-312'), null);
assert.ok(feed.archiveSeasons.includes(2025));

// The published archive (written by scripts/import-history-year.py) passes the same checks.
const path = new URL('../assets/data/ufc-events-archive.json', import.meta.url);
if (existsSync(path)) {
  const archive = JSON.parse(readFileSync(path));
  for (const [year, season] of Object.entries(archive.seasons)) {
    assert.ok(feed.archiveSeasons.includes(Number(year)), `Season ${year} listed in archiveSeasons`);
    // The UFC held ten cards in 2005 and some twenty a year until 2010. Before 2015 UFC.com does not list the cards broadcast as «UFC on FOX / FX / Fuel TV» (see import-history-year.py).
    assert.ok(season.events.length >= (Number(year) === 2005 ? 10 : Number(year) < 2008 ? 18 : Number(year) < 2015 ? 20 : 30), `${year}: ${season.events.length} cards`);
    for (const event of season.events) assert.equal(new Date(event.date).getUTCFullYear(), Number(year), event.id);
  }
}
console.log('PASS: archivo de temporadas anteriores bajo demanda y validado');
// Older Fight Nights (before 2021) keep UFC.com's irregular addresses; newer ones must follow the dated pattern.
{
  const older = {type: 'official', number: null, eventKind: 'fight-night', id: 'ufc-fight-night-dublin-2015', source: 'https://www.ufc.com/event/ufc-fight-night-dublin-2015',
    title: 'UFC Fight Night', subtitle: 'A vs B', location: 'Dublin', date: '2015-10-24T18:00:00Z', checkedAt: '2026-12-19', status: 'completed',
    bouts: [{red: 'A', blue: 'B', division: 'Lightweight Bout', method: 'KO/TKO', round: '1', time: '1:00', winner: 'A'}]};
  assert.ok(feed.validEvent(older, 2015));
  const fox = {...older, id: 'fox10', source: 'https://www.ufc.com/event/fox10'};
  assert.ok(feed.validEvent(fox, 2015));
  for (const id of ['ufcfuel1', 'ufclive3', 'uvs5', 'ufn24', 'ufcsweden', 'ufc-on-versus--vera-vs-jones'])
    assert.ok(feed.validEvent({...fox, id, source: `https://www.ufc.com/event/${id}`}, 2015), id);
  assert.ok(!feed.validEvent({...fox, id: 'fox', source: 'https://www.ufc.com/event/fox'}, 2015));
  assert.ok(!feed.validEvent({...older, date: '2025-10-24T18:00:00Z'}, 2025), 'Recent cards keep the dated address');
  assert.ok(!feed.validEvent({...older, id: 'ufc-fight-night-<x>', source: 'https://www.ufc.com/event/ufc-fight-night-<x>'}, 2015));
  console.log('PASS: direcciones irregulares de Fight Nights anteriores a 2021');
}
// Bonuses: known awards only, and the fighter (if any) is one of the bout's two.
{
  const card = {type: 'official', number: 335, id: 'ufc-335', source: 'https://www.ufc.com/event/ufc-335', title: 'UFC 335', subtitle: 'A vs B', location: 'Las Vegas',
    date: '2026-12-13T02:00:00Z', checkedAt: '2026-12-13', status: 'completed', bouts: [{red: 'A', blue: 'B', division: 'Lightweight Bout', method: 'KO/TKO', round: '1', time: '0:58', winner: 'B',
      bonuses: [{award: 'performance', fighter: 'B'}, {award: 'fight', fighter: null}]}]};
  assert.ok(feed.validEvent(card, 2026));
  assert.ok(!feed.validEvent({...card, bouts: [{...card.bouts[0], bonuses: [{award: 'performance', fighter: 'Otro'}]}]}, 2026));
  assert.ok(!feed.validEvent({...card, bouts: [{...card.bouts[0], bonuses: [{award: 'mejor-pelo'}]}]}, 2026));
  console.log('PASS: bonos de la noche validados');
}
