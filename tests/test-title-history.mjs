// «Historial de títulos»: undisputed title fights only, reigns and defences, draws keep the belt, the rankings' champion.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const th = await import('../assets/js/title-history.js');
assert.equal(th.titleDivision('Lightweight Title Bout'), 'Peso ligero');
assert.equal(th.titleDivision('Light Heavyweight Title Bout'), 'Peso semipesado');
assert.equal(th.titleDivision("Women's Strawweight Title Bout"), 'Peso paja femenino');
assert.equal(th.titleDivision('Heavyweight Interim Title Bout'), null, 'No interim belts');
assert.equal(th.titleDivision('Lightweight Bout'), null);
const card = (id, date, bouts, status = 'completed') => ({id, title: id, date: `${date}T03:00:00Z`, status, bouts});
const title = (red, blue, winner, extra = {}) => ({red, blue, winner, division: 'Lightweight Title Bout', method: 'KO/TKO', round: '2', ...extra});
const events = [
  card('e1', '2021-05-15', [title('Ana Alfa', 'Bea Beta', 'Ana Alfa'), {red: 'X', blue: 'Y', winner: 'X', division: 'Lightweight Bout'}]),
  card('e2', '2022-01-10', [title('Ana Alfa', 'Cris Gamma', 'Ana Alfa')]),
  card('e3', '2022-06-10', [title('Ana Alfa', 'Dani Delta', null, {outcome: 'Draw', method: ''})]),
  card('e4', '2023-03-10', [title('Eva Epsilon', 'Ana Alfa', 'Eva Epsilon')]),
  card('e5', '2026-12-13', [title('Eva Epsilon', 'Fer Zeta', 'Eva Epsilon')]),
  card('e6', '2027-01-20', [title('Eva Epsilon', 'Gil Eta', null)], 'scheduled'),
];
const fights = th.titleFights(events);
assert.equal(fights.length, 5, 'Only finished title fights');
const list = th.reigns(fights, 'Peso ligero', 'Eva Epsilon');
assert.deepEqual(list.map(r => [r.champion, r.defences, Boolean(r.current)]), [['Eva Epsilon', 1, true], ['Ana Alfa', 1, false]]);
assert.equal(list[1].fights.length, 3, 'The draw kept the belt');
assert.equal(list[1].first, true);
assert.equal(list[1].until, '2023-03-10T03:00:00Z');
const now = Date.parse('2026-12-15T12:00:00Z');
assert.equal(th.visibleFights(fights, {spoilers: true, now}).length, 4, 'Spoiler-free leaves out the last week');
const html = th.titleHistoryHTML(list, {current: 'Eva Epsilon'});
assert.match(html, /Campeón actual/);
assert.match(html, /1 defensa/);
assert.match(html, /puede que ya fuera campeón antes de 2021/);
assert.doesNotMatch(html, /undefined|NaN|Invalid Date/);
assert.match(th.titleHistoryHTML(th.reigns(fights, 'Peso ligero', 'Hugo Theta'), {current: 'Hugo Theta'}), /según los rankings oficiales/);
assert.match(th.titleHistoryHTML([]), /No hay combates por el título/);
console.log('PASS: historial de títulos: solo absolutos, reinados, defensas, empates, campeón de los rankings y sin spoilers');
