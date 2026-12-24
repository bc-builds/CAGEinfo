// «DEBUT UFC»: fighters with no UFC bout before the card (2021+ history or 2018–2020 bouts), never legends.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const form = await import('../assets/js/recent-form.js');
const { directoryFighterByName } = await import('../assets/js/fighter-directory.js');
const topuria = directoryFighterByName('Ilia Topuria'), usman = directoryFighterByName('Kamaru Usman');
assert.equal(form.isUfcDebut(topuria), false, 'Unknown until the history has loaded');
form.useHistory([{date: '2025-06-28T00:00:00Z', event: 'ufc-317', title: 'UFC 317', red: 'Ilia Topuria', blue: 'Charles Oliveira', result: 'red'}]);
form.useEarlierBouts([{id: 'ufc-245', bouts: [{red: 'Kamaru Usman', blue: 'Colby Covington'}]}]);
assert.equal(form.isUfcDebut(topuria), false);
assert.equal(form.isUfcDebut(topuria, {before: '2025-01-01T00:00:00Z'}), true, 'Before his first recorded bout');
assert.equal(form.isUfcDebut(topuria, {before: '2006-04-20T00:00:00Z'}), false, 'The history starts in 2005: earlier bouts are unknown');
assert.equal(form.isUfcDebut(usman), false, 'A 2018–2020 bout counts');
assert.equal(form.isUfcDebut({id: 'x', legend: true}), false);
assert.equal(form.isUfcDebut({id: 'back', first: 'Came', last: 'Back', info: {debut: 'May. 10, 2002'}}), false, 'Their debut is older than the history');
assert.equal(form.isUfcDebut({id: 'back', first: 'Came', last: 'Back', earlyDebut: true}), false, 'Light profile');
assert.equal(form.isUfcDebut({id: 'new-fighter', first: 'New', last: 'Fighter'}), true);
assert.match(form.debutTag(), /DEBUT UFC/);
// Profile history: the oldest bout is the debut only when no earlier UFC bout is known.
const { renderFighterHistory } = await import('../assets/js/fighter-presentation.js');
const event = (id, date, red, blue) => ({id, title: id, date, status: 'completed', type: 'official', bouts: [{red, blue, winner: red}]});
const topuriaHistory = renderFighterHistory(topuria, [event('ufc-317', '2025-06-28T00:00:00Z', 'Ilia Topuria', 'Charles Oliveira'), event('ufc-308', '2024-10-26T00:00:00Z', 'Ilia Topuria', 'Max Holloway')]);
assert.equal((topuriaHistory.match(/debut-tag/g) || []).length, 1, 'Only the oldest bout');
assert.ok(topuriaHistory.lastIndexOf('debut-tag') > topuriaHistory.indexOf('Max Holloway'), 'On the oldest one');
// Opponents link to their profile; the fighter of the profile does not link to itself.
assert.match(topuriaHistory, /data-profile="[^"]+"[^>]*>Charles Oliveira/);
assert.doesNotMatch(topuriaHistory, new RegExp(`data-profile="${topuria.id}"`));
assert.match(renderFighterHistory(topuria, [event('ufc-999', '2025-06-28T00:00:00Z', 'Ilia Topuria', 'Nadie Conocido')]), /href="https:\/\/www\.ufc\.com\/athletes"[^>]*>Nadie Conocido/, 'Without a profile: UFC.com');
assert.doesNotMatch(renderFighterHistory(usman, [event('ufc-286', '2023-03-18T00:00:00Z', 'Leon Edwards', 'Kamaru Usman')]), /debut-tag/, 'Usman fought in 2018–2020');
// New signings: UFC.com's placeholder record (two bouts or fewer) is shown as «Por confirmar», with its DEBUT tag.
const newcomer = {id: 'new-fighter', first: 'New', last: 'Fighter', record: '1-0-0'};
assert.equal(form.provisionalRecord(newcomer), true);
assert.equal(form.recordText(newcomer), 'Por confirmar');
assert.match(form.recordWithDebut(newcomer), /Por confirmar <span class="debut-tag" title="[^"]*aún no publica su récord/);
assert.equal(form.recordText({...newcomer, record: '12-3-0'}), '12-3-0', 'A full record is kept');
assert.match(form.recordWithDebut({...newcomer, record: '12-3-0'}), /12-3-0 <span class="debut-tag"/);
assert.equal(form.recordText({...topuria, record: '1-0-0'}), '1-0-0', 'Not a debutant: never hidden');
assert.equal(form.recordWithDebut(topuria), topuria.record);
console.log('PASS: aviso de debut en UFC: sin combates previos en UFC, nunca leyendas, y en la primera pelea del historial');
// A legend with bouts on record gets the regular tabs (history, videos…) under the legend's page; one without keeps it alone.
{
  const { fighterProfile, legendHasFights } = await import('../assets/js/fighter-presentation.js');
  const legend = {id: 'legend-x', first: 'Leyenda', last: 'Prueba', legend: true, careerStatus: 'retired', championships: [], record: '20-2-0', division: 'Peso medio'};
  assert.equal(legendHasFights(legend, []), false);
  assert.doesNotMatch(fighterProfile(legend, {follow: '', events: []}), /data-profile-section/);
  const fought = [{id: 'ufc-200', title: 'UFC 200', type: 'official', status: 'completed', date: '2016-07-09T22:00:00Z', bouts: [{red: 'Leyenda Prueba', blue: 'Otro Rival', winner: 'Leyenda Prueba'}]}];
  const { directoryFighterByName } = await import('../assets/js/fighter-directory.js');
  const anderson = directoryFighterByName('Anderson Silva');
  if (anderson && legendHasFights(anderson, [])) {
    const html = fighterProfile(anderson, {follow: '', events: fought});
    assert.match(html, /legend-profile/);
    assert.match(html, /data-profile-section="history"/);
    assert.match(html, /data-profile-section="videos"/);
  }
  console.log('PASS: leyendas con combates registrados: pestañas de historial y vídeos bajo su ficha de leyenda');
}
// A finished card says once, above its bouts, that the form shown is the one at the time of the fight.
{
  const app = (await import('node:fs')).readFileSync(new URL('../assets/js/app.js', import.meta.url), 'utf8');
  assert.equal(app.split('Racha: la que llevaba cada luchador en el momento de la pelea.').length, 2);
  assert.match(app, /event\.status === "completed" && event\.bouts\.length \? `<p class="bout-form-note">/);
  console.log('PASS: las carteleras pasadas avisan una sola vez de que la racha es la del momento de la pelea');
}
// A record UFC.com has not updated: more UFC wins or losses on record here than in it.
{
  const form = await import('../assets/js/recent-form.js');
  form.useHistory([
    {date: '2024-01-01T00:00:00Z', event: 'a', title: 'A', red: 'Ana Atrasada', blue: 'X Uno', result: 'blue'},
    {date: '2025-01-01T00:00:00Z', event: 'b', title: 'B', red: 'Ana Atrasada', blue: 'X Dos', result: 'blue'},
    {date: '2026-01-01T00:00:00Z', event: 'c', title: 'C', red: 'Ana Atrasada', blue: 'X Tres', result: 'red'},
  ]);
  const ana = {id: 'ana-atrasada', first: 'Ana', last: 'Atrasada'};
  assert.deepEqual(form.recordBehind({...ana, record: '10-1-0'}), {wins: 1, losses: 2, since: 2024});
  assert.match(form.recordBehindNote({...ana, record: '10-1-0'}), /UFC\.com aún no ha actualizado este récord: CageInfo tiene registradas 1 victorias y 2 derrotas/);
  assert.equal(form.recordBehind({...ana, record: '10-2-0'}), null, 'A record that covers them: no note');
  console.log('PASS: nota cuando el récord de UFC.com no cubre los combates registrados');
}
