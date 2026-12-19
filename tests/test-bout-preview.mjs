// «Previa»: streaks and balance before the card, common opponents, rematches and the title-fight mark.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const p = await import('../assets/js/bout-preview.js');
const none = () => null;
const b = (date, red, blue, result) => ({date: `${date}T00:00:00Z`, red, blue, result});
const bouts = [
  b('2019-01-01', 'Ana Alfa', 'Cris Gamma', 'red'),
  b('2021-01-01', 'Bea Beta', 'Cris Gamma', 'blue'),
  b('2022-01-01', 'Ana Alfa', 'Bea Beta', 'blue'),
  b('2023-01-01', 'Ana Alfa', 'Dani Delta', 'red'),
  b('2023-06-01', 'Ana Alfa', 'Eva Epsilon', 'nc'),
  b('2024-01-01', 'Ana Alfa', 'Fer Zeta', 'red'),
  b('2024-02-01', 'Bea Beta', 'Dani Delta', 'blue'),
  b('2025-01-01', 'Bea Beta', 'Gil Eta', 'red'),
  b('2027-03-01', 'Ana Alfa', 'Hugo Theta', 'blue'),
];
const index = p.indexBouts(bouts, none);
const bout = {red: 'Ana Alfa', blue: 'Bea Beta', division: 'Lightweight Title Bout'};
const data = p.boutPreviewData(bout, index, {before: '2027-01-17T00:00:00Z', resolve: none});
assert.deepEqual(data.red.streak, {result: 'W', count: 2}, 'A no contest does not end the streak; later bouts do not count');
assert.deepEqual([data.red.wins, data.red.losses], [3, 1]);
assert.deepEqual(data.blue.streak, {result: 'W', count: 1});
assert.deepEqual(data.common.map(c => [c.name, c.red, c.blue]), [['Cris Gamma', ['W'], ['L']], ['Dani Delta', ['W'], ['L']]]);
assert.deepEqual(data.rematch, ['L']);
assert.equal(data.title, 'Peso ligero');
const html = p.boutPreview(bout, data);
assert.match(html, /Previa · 2 victorias seguidas \/ Viene de una victoria · 2 rivales comunes/);
assert.match(html, /Revancha: ya se han enfrentado una vez/);
assert.match(html, /3-1-0/);
assert.doesNotMatch(html, /undefined|NaN/);
assert.match(p.titleMark(bout), /PELEA POR EL TÍTULO/);
assert.equal(p.titleMark({division: 'Lightweight Bout'}), '');
const fresh = p.boutPreviewData({red: 'Nuevo Uno', blue: 'Nuevo Dos', division: 'Flyweight Bout'}, index, {resolve: none});
assert.match(p.boutPreview({}, fresh), /Sin combates previos/);
assert.equal(p.boutPreview({}, null), '');
console.log('PASS: previa del combate: rachas antes de la velada, balance, rivales comunes, revanchas y pelea por el título');
