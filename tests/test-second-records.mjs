// ESPN's record of the fighters who left the UFC: shown with its source, also after their complete profile loads, and
// the official one again as soon as UFC.com changes it.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const { directoryFighterById, detailsListeners } = await import('../assets/js/fighter-directory.js');
const { refreshFighterRecords } = await import('../assets/js/fighter-records-feed.js');
const { renderFighterConsultation, renderExtendedFighterInfo } = await import('../assets/js/fighter-info.js');
const cane = directoryFighterById('ufc-luiz-cane'), carwin = directoryFighterById('ufc-shane-carwin');
const [caneBefore, carwinBefore] = [cane.record, carwin.record];
const winsBefore = [cane.info.koWins, cane.info.submissionWins];
const wins = () => [cane.info.koWins, cane.info.submissionWins];
let official = {}, second = { 'ufc-luiz-cane': { record: '50-5-0', official: caneBefore, athlete: '123', ko: 30, sub: 11 }, 'ufc-shane-carwin': { record: '<b>', official: carwinBefore, athlete: '1' }, unknown: { record: '1-0-0', official: '0-0-0', athlete: '1' } };
globalThis.fetch = async url => ({ ok: true, text: async () => JSON.stringify(String(url).includes('second-records')
  ? { schemaVersion: 1, source: 'ESPN', checkedAt: '2026-12-23', records: second } : { schemaVersion: 1, source: 'UFC', records: official }) });
assert.equal(await refreshFighterRecords(), true);
assert.equal(cane.record, '50-5-0');
assert.deepEqual(wins(), [30, 11]);
assert.match(renderExtendedFighterInfo(cane), /<dd>30<\/dd>.*<dd>11<\/dd>[\s\S]*por sumisión<\/span> · <a [^>]*id\/123"[^>]*>Fuente: ESPN ›/);
assert.ok(!renderExtendedFighterInfo(carwin).includes('ESPN'));
assert.equal(carwin.record, carwinBefore, 'an invalid entry is left out on its own');
assert.match(renderFighterConsultation(cane), /23 de diciembre de 2026.*href="https:\/\/www\.espn\.com\/mma\/fighter\/_\/id\/123".*Fuente del récord<\/span>: <span translate="no">ESPN/);
assert.equal(await refreshFighterRecords(), false, 'unchanged files redraw nothing');
// Opening the profile brings the catalogue's record: ESPN's is applied again.
cane.record = caneBefore;
cane.info = { ...cane.info, koWins: winsBefore[0], submissionWins: winsBefore[1], winsSource: undefined };
for (const listener of detailsListeners) listener();
assert.equal(cane.record, '50-5-0');
assert.deepEqual(wins(), [30, 11]);
// UFC.com updates it (a fighter who returns).
official = { 'ufc-luiz-cane': { record: '51-5-0', source: 'UFC', updatedAt: '2027-01-02T00:00:00Z' } };
assert.equal(await refreshFighterRecords(), true);
assert.equal(cane.record, '51-5-0');
assert.deepEqual(wins(), winsBefore, 'and its own wins by method');
assert.ok(!renderExtendedFighterInfo(cane).includes('ESPN'));
assert.ok(!renderFighterConsultation(cane).includes('ESPN'));
// Same official record as when it was compared: ESPN's, without UFC.com's date.
second = { 'ufc-luiz-cane': { record: '52-6-0', official: '51-5-0', athlete: '123' } };
assert.equal(await refreshFighterRecords(), true);
assert.equal(cane.record, '52-6-0');
assert.ok(!renderFighterConsultation(cane).includes('UFC.com'));
// The same record in both sources: only the wins by method are filled in.
second = { 'ufc-luiz-cane': { record: '51-5-0', official: '51-5-0', athlete: '123', ko: 31, sub: 12 } };
assert.equal(await refreshFighterRecords(), true);
assert.deepEqual([cane.record, ...wins()], ['51-5-0', 31, 12]);
assert.match(renderFighterConsultation(cane), /UFC\.com/);
assert.ok(!renderFighterConsultation(cane).includes('ESPN'));
assert.match(renderExtendedFighterInfo(cane), /id\/123"[^>]*>Fuente: ESPN ›/);
console.log('PASS: récord de ESPN para quienes dejaron la UFC, con su fuente, y el oficial en cuanto UFC.com lo cambia');
