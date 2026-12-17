// «Resumen de la velada»: the latest finished card of the last days, its figures, upsets and the community's hits.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const recap = await import('../assets/js/event-recap.js');
const { pickKey } = await import('../assets/js/pickem-model.js');
const now = Date.parse('2026-12-15T12:00:00Z');
const bout = (red, blue, winner, method, round, section = 'main') => ({red, blue, winner, method, round, section, time: '1:00'});
const card = {id: 'ufc-335', title: 'UFC 335', type: 'official', status: 'completed', date: '2026-12-13T02:00:00Z', bouts: [
  bout('Ana Alfa', 'Bea Beta', 'Bea Beta', 'KO/TKO', '1'),
  bout('Cris Gamma', 'Dani Delta', 'Cris Gamma', 'Submission', '2'),
  bout('Eva Epsilon', 'Fer Zeta', 'Eva Epsilon', 'Decision - Unanimous', '3', 'prelims'),
  {red: 'Gil Eta', blue: 'Hugo Theta', winner: null, outcome: 'Sin resultado (No contest)', method: 'Overturned', round: '2', section: 'prelims'},
]};
const old = {...card, id: 'old', date: '2026-12-01T02:00:00Z'};
const next = {...card, id: 'next', status: 'scheduled', date: '2026-12-20T02:00:00Z'};
assert.equal(recap.recapEvent([old, card, next], now).id, 'ufc-335');
assert.equal(recap.recapEvent([card], Date.parse('2026-12-20T12:00:00Z')), null, `Only for ${recap.RECAP_DAYS} days`);
assert.equal(recap.recapEvent([{...card, bouts: card.bouts.map(b => ({...b, winner: null}))}], now), null, 'Not before any result');
assert.deepEqual(recap.recapFigures(card), {bouts: 3, ko: 1, sub: 1, dec: 1, firstRound: 1});
const community = {[pickKey(card.bouts[0])]: {red: 80, total: 40}, [pickKey(card.bouts[1])]: {red: 60, total: 40}, [pickKey(card.bouts[2])]: {red: 50, total: 9}};
const read = recap.communityRead(card, community);
assert.equal(read.judged, 2, 'A 50 % split is not a call');
assert.equal(read.called, 1);
assert.equal(read.upsets.length, 1);
assert.equal(read.upsets[0].share, 20);
const html = recap.eventRecap(card, community);
assert.match(html, /RESUMEN DE LA VELADA/);
assert.match(html, /Bea Beta<\/strong> vence a/);
assert.match(html, /Solo el 20 %/);
assert.match(html, /acertó 1 de 2/);
assert.match(html, /data-official-event="ufc-335"/);
assert.doesNotMatch(html, /undefined|NaN/);
assert.doesNotMatch(recap.eventRecap(card, null), /Sorpresas/, 'Without community data, no upsets block');
const hidden = recap.eventRecap(card, community, {hidden: true, key: 'recap:ufc-335'});
assert.match(hidden, /data-reveal-result="recap:ufc-335"/);
assert.doesNotMatch(hidden, /Bea Beta/, 'Spoiler-free: no names of winners');
assert.equal(recap.eventRecap(null), '');
console.log('PASS: resumen de la velada: última velada reciente, cifras, sorpresas, aciertos de la comunidad y sin spoilers');
