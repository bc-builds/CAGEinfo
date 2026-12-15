// «Estadísticas»: leaderboards from both bout sources, with streaks, minimums, shared positions and spoiler-free mode.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const stats = await import('../assets/js/stats.js');
assert.equal(stats.methodKind('KO/TKO'), 'ko');
assert.equal(stats.methodKind("TKO - Doctor's Stoppage"), 'ko');
assert.equal(stats.methodKind('Submission'), 'sub');
assert.equal(stats.methodKind('Decision - Split'), 'dec');
assert.equal(stats.methodKind('DEC'), 'dec');
assert.equal(stats.methodKind('Could Not Continue'), 'other');
const now = Date.parse('2026-12-15T00:00:00Z');
const bout = (date, red, blue, result, method = 'KO/TKO', round = '1') => ({date: `${date}T00:00:00Z`, event: `e-${date}`, red, blue, result, method, round});
const history = [
  bout('2021-01-01', 'Ana Alfa', 'Bea Beta', 'red'),
  bout('2022-01-01', 'Ana Alfa', 'Cris Gamma', 'red', 'Submission', '2'),
  bout('2023-01-01', 'Ana Alfa', 'Bea Beta', 'nc', 'Overturned'),
  bout('2024-01-01', 'Ana Alfa', 'Dani Delta', 'blue', 'Decision - Unanimous', '3'),
  bout('2025-06-01', 'Ana Alfa', 'Cris Gamma', 'red', 'Decision - Split', '3'),
  bout('2026-12-12', 'Bea Beta', 'Cris Gamma', 'red'),
];
const earlier = [{id: 'ufc-old', date: '2019-05-01T00:00:00Z', bouts: [
  {red: 'Ana Alfa', blue: 'Eva Epsilon', winner: 'Ana Alfa', method: 'KO/TKO', round: '1'},
  {red: 'Bea Beta', blue: 'Eva Epsilon', winner: null, method: '', round: ''},           // result never published
  {red: 'Ana Alfa', blue: 'Eva Epsilon', winner: 'Ana Alfa', method: 'KO/TKO', round: '1'}, // same bout twice: once
]}];
const all = stats.collectBouts(history, earlier);
assert.equal(all.length, 8, 'Both sources, duplicates once');
assert.equal(all[0].date.slice(0, 4), '2019', 'Oldest first');
const none = () => null;
const rows = new Map(stats.fighterTotals(all, {resolve: none, now}).map(r => [r.name, r]));
const ana = rows.get('Ana Alfa');
assert.deepEqual([ana.fights, ana.wins, ana.losses, ana.nc, ana.ko, ana.sub, ana.dec, ana.firstRound], [6, 4, 1, 1, 2, 1, 1, 2]);
assert.equal(ana.bestStreak, 3, 'A no contest does not end a streak');
assert.equal(ana.streak, 1);
assert.equal(rows.get('Bea Beta').fights, 4);
assert.equal(rows.get('Bea Beta').wins + rows.get('Bea Beta').losses, 2, 'The unpublished result is neither');
assert.equal(rows.get('Eva Epsilon').active, false, 'No bout in two years');
assert.equal(rows.get('Bea Beta').active, true);
const board = id => stats.boards.find(b => b.id === id);
const top = stats.leaders([...rows.values()], board('wins'));
assert.equal(top[0].row.name, 'Ana Alfa');
assert.equal(stats.leaders([...rows.values()], board('winRate')).length, 0, `Rates need ${stats.MIN_FIGHTS_FOR_RATE} decided fights`);
assert.equal(stats.leaders([...rows.values()], board('streak')).length, 0, 'Current streaks start at two');
// Shared positions: 1, 2, 2, 4.
const tied = [['A', 5], ['B', 3], ['C', 3], ['D', 1]].map(([name, wins]) => ({name, wins}));
assert.deepEqual(stats.leaders(tied, board('wins')).map(x => x.rank), [1, 2, 2, 4]);
// Periods and spoilers.
assert.equal(stats.filterBouts(all, {period: '1y', now}).length, 1);
assert.equal(stats.filterBouts(all, {period: '3y', now}).length, 3);
assert.equal(stats.filterBouts(all, {spoilers: true, now}).length, 7, 'Spoiler-free leaves out last week');
const html = stats.renderStatsContent(all, {spoilers: true, now});
assert.match(html, /Más victorias/);
assert.match(html, /Sin spoilers/);
assert.doesNotMatch(html, /undefined|NaN/);
assert.match(stats.renderStatsContent(all, {division: 'Peso inexistente', now}), /Nadie cumple/);
console.log('PASS: estadísticas: dos fuentes sin duplicados, rachas, mínimos, puestos compartidos, periodos y sin spoilers');
