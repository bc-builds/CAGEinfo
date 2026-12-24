// Fighters who have died: years of life instead of a growing age, their own mark, and never active.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const { memorials, isDeceased, lifeYears } = await import('../assets/js/fighter-memorial.js');
const { directoryFighterById } = await import('../assets/js/fighter-directory.js');
const { setActivityEvents, setFighterStatuses, inactiveBadge, isInactive, careerStatus } = await import('../assets/js/fighter-activity.js');
const { renderExtendedFighterInfo } = await import('../assets/js/fighter-info.js');
const { legendBadge } = await import('../assets/js/fighter-legacy.js');
const { statusKey } = await import('../assets/js/fighter-table.js');
const { comparisonGroups } = await import('../assets/js/lab.js');
const today = new Date().toISOString().slice(0, 10);
for (const [id, m] of Object.entries(memorials)) {
  const fighter = directoryFighterById(id);
  assert.ok(fighter, `${id} no está en el catálogo`);
  assert.match(m.died, /^20\d{2}-\d{2}(-\d{2})?$/, id);
  assert.ok(m.died <= today && (!m.born || Number(m.died.slice(0, 4)) - m.born >= 18), id);
  // Nobody fights after that date: a wrong person with the same name would.
  assert.ok(!fighter.lastUfcFight || fighter.lastUfcFight.slice(0, m.died.length) <= m.died, id);
  assert.match(m.source, /^https:\/\//, id);
  assert.ok(isInactive(fighter), id);
  assert.equal(statusKey(fighter), 'deceased');
  assert.ok(!/Edad en la consulta/.test(renderExtendedFighterInfo(fighter)), id);
}
const tanner = directoryFighterById('ufc-evan-tanner'), nascimento = directoryFighterById('ufc-allan-nascimento'), legend = directoryFighterById('ufc-kevin-randleman');
assert.equal(lifeYears(tanner), '1971-2008');
assert.equal(lifeYears(directoryFighterById('ufc-rodrigo-de-lima')), '2019');
assert.match(renderExtendedFighterInfo(tanner), /Años de vida<\/dt><dd>1971-2008/);
// Neither UFC.com's «Active» nor a card of this year brings them back.
setFighterStatuses({ 'ufc-allan-nascimento': 'active' });
setActivityEvents([{ bouts: [{ red: 'Allan Nascimento', blue: 'Someone Else' }] }]);
assert.ok(isInactive(nascimento) && careerStatus(nascimento) === null);
assert.match(inactiveBadge(nascimento), /Fallecido.*1991-2026/);
// A legend says it in its own mark, once.
assert.match(legendBadge(legend), /Leyenda.*Fallecido.*1971-2016/);
assert.equal(inactiveBadge(legend), '');
// The others keep their age.
const other = directoryFighterById('ufc-matt-serra');
assert.ok(!isDeceased(other) && lifeYears(other) === null && /Retirado/.test(legendBadge(other)));
const row = comparisonGroups(tanner, other)[0].rows.find(r => /años de vida/.test(r.label));
assert.equal(row.red, '1971-2008');
console.log(`PASS: ${Object.keys(memorials).length} luchadores fallecidos con sus años de vida, sin edad y fuera de los activos`);
