// «Sin combates en UFC desde»: profiles of the 2018–2020 cards, until a newer bout appears.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const { setActivityEvents, inactiveSince, inactiveBadge } = await import('../assets/js/fighter-activity.js');
const old = {id: 'ufc-old', first: 'Old', last: 'Timer', lastUfcFight: '2020-11-28'};
setActivityEvents([{bouts: [{red: 'Someone Else', blue: 'Another One'}]}]);
assert.equal(inactiveSince(old), 2020);
assert.ok(inactiveBadge(old).includes('Sin combates en UFC desde</span> <span translate="no">2020</span>'));
// Back on a current card (any spelling the site resolves): no mark.
setActivityEvents([{bouts: [{red: 'Old Timer', blue: 'Another One'}]}]);
assert.equal(inactiveBadge(old), '');
// Active fighters and legends never carry it.
setActivityEvents([]);
assert.equal(inactiveBadge({first: 'Active', last: 'Fighter'}), '');
assert.equal(inactiveBadge({...old, legend: true, careerStatus: 'retired'}), '');
assert.equal(inactiveBadge({...old, lastUfcFight: 'invalid'}), '');
console.log('PASS: «Sin combates en UFC desde» en fichas de 2018–2020 hasta que vuelven a una cartelera');
