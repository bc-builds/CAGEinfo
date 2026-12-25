// First-round finishes counted from the UFC history when the profile does not publish them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.localStorage = { getItem() {}, setItem() {} };
const { useHistory, firstRoundInUfc } = await import('../assets/js/recent-form.js');
const { renderExtendedFighterInfo } = await import('../assets/js/fighter-info.js');
const { comparisonGroups } = await import('../assets/js/lab.js');
const { directoryFighters } = await import('../assets/js/fighter-directory.js');
const { fighterInfo } = await import('../assets/js/fighter-info-data.js');
const f = (debut, more = {}) => ({ id: 'ufc-test-one', first: 'Test', last: 'One', source: 'https://www.ufc.com/athlete/x', info: { debut, source: 'https://www.ufc.com/athlete/x', ...more } });
assert.equal(firstRoundInUfc(f('Jan. 1, 2010')), null, 'Unknown until the history loads');
const bout = (date, result, method, round) => ({ date, event: date, title: 'UFC', red: 'Test One', blue: 'Someone Else', result, method, round });
const bouts = [bout('2012-01-01', 'red', 'KO/TKO', '1'), bout('2011-01-01', 'red', 'Submission', '1'), bout('2010-09-01', 'red', "TKO - Doctor's Stoppage", '1'),
  bout('2010-08-01', 'red', 'KO/TKO', '2'), bout('2010-07-01', 'blue', 'KO/TKO', '1'), bout('2010-06-01', 'red', 'DQ', '1'), bout('2010-05-01', 'nc', 'KO/TKO', '1')];
useHistory(bouts);
assert.equal(firstRoundInUfc(f('Jan. 1, 2010')), 3);
assert.equal(firstRoundInUfc(f('Jan. 1, 2004')), null, 'Bouts before 2005 are not kept');
assert.equal(firstRoundInUfc(f(null)), 3);
assert.equal(firstRoundInUfc({ ...f('Jan. 1, 2010'), id: 'ufc-nobody', first: 'No', last: 'Body' }), null);
useHistory([...bouts, bout('2005-06-01', 'blue', 'KO/TKO', '1')]);
assert.equal(firstRoundInUfc(f(null)), null, 'Without a debut, a first bout in 2005 may not be the first one');
// The profile: the official figure first, zero included.
assert.match(renderExtendedFighterInfo(f(null), { ufcFirstRound: 0 }), /primer asalto en UFC<\/dt><dd>0<.*las cuenta CageInfo/s);
assert.match(renderExtendedFighterInfo(f(null, { firstRoundFinishes: 7 }), { ufcFirstRound: 3 }), /primer asalto<\/dt><dd>7</);
assert.match(renderExtendedFighterInfo(f(null)), /primer asalto<\/dt><dd>No indicado</);
// Fight Lab compares both by the same count.
const real = JSON.parse(readFileSync(new URL('../assets/data/fight-history.json', import.meta.url))).bouts;
useHistory(real);
const infoOf = x => x.info || fighterInfo[x.id] || {};
const missing = directoryFighters.filter(x => typeof infoOf(x).firstRoundFinishes !== 'number');
const counted = missing.filter(x => firstRoundInUfc(x) !== null);
assert.ok(counted.length > 1300, `${counted.length}`);
const published = directoryFighters.find(x => infoOf(x).firstRoundFinishes > 3 && firstRoundInUfc(x) !== null);
const row = comparisonGroups(counted[0], published).at(-1).rows.at(-1);
assert.equal(row.label, 'Finalizaciones en el primer asalto en UFC');
assert.equal(row.blue, String(firstRoundInUfc(published)));
assert.ok(!comparisonGroups(published, published).at(-1).rows.some(r => /en UFC$/.test(r.label)));
// Neither publishes it: only the UFC count.
assert.equal(comparisonGroups(counted[0], counted[1]).at(-1).rows.filter(r => /primer asalto/.test(r.label)).length, 1);
// Where both exist, the count hardly ever passes the official figure (which may include bouts outside the UFC).
const both = directoryFighters.filter(x => typeof infoOf(x).firstRoundFinishes === 'number' && firstRoundInUfc(x) !== null);
const over = both.filter(x => firstRoundInUfc(x) > infoOf(x).firstRoundFinishes);
assert.ok(over.length <= both.length * 0.02, over.map(x => x.id).join(', '));
console.log(`PASS: finalizaciones en el primer asalto en UFC contadas para ${counted.length} de ${missing.length} fichas sin el dato`);
