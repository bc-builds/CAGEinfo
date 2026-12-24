// «Cartel CageInfo»: the two headliners' photos face to face for finished cards without an official poster.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem() {}, setItem() {} };
const { generatedPoster } = await import('../assets/js/event-poster.js');
const card = {title: 'UFC Fight Night', date: '2015-12-19T20:00:00Z', location: 'Orlando', bouts: [{red: 'Rafael dos Anjos', blue: 'Nadie Conocido'}]};
const html = generatedPoster(card);
assert.match(html, /role="img" aria-label="UFC Fight Night: Rafael dos Anjos vs Nadie Conocido/);
assert.match(html, /<img src="assets\/images\/fighters\//, 'A catalogue fighter shows their photo');
assert.match(html, /generated-poster-silhouette/, 'Without a photo: a silhouette, never another image');
assert.equal(generatedPoster({...card, bouts: []}), '');
assert.equal(generatedPoster(null), '');
// Never a picture with its own background: the cut-out portrait or the silhouette.
{
  const { posterCredit } = await import('../assets/js/event-poster.js');
  const { cutoutPhoto, hasCutout } = await import('../assets/js/photo-thumb.js');
  const { directoryFighters } = await import('../assets/js/fighter-directory.js');
  const { existsSync } = await import('node:fs');
  const face = (red, blue) => ({...card, bouts: [{red, blue}]});
  assert.match(generatedPoster(face('Chuck Liddell', 'Tito Ortiz')), /cutouts\/ufc-chuck-liddell\.webp[\s\S]*cutouts\/ufc-tito-ortiz\.webp/);
  assert.equal((generatedPoster(face('Jens Pulver', 'Joe Stevenson')).match(/silhouette/g) || []).length, 2);
  assert.equal(posterCredit(face('Chuck Liddell', 'Tito Ortiz')), 'CARTEL CAGEINFO · FOTOS: ESPN');
  assert.equal(posterCredit(face('Georges St-Pierre', 'Matt Hughes')), 'CARTEL CAGEINFO · FOTOS: UFC / ESPN');
  assert.equal(posterCredit(card), 'CARTEL CAGEINFO · FOTOS: UFC');
  const cut = directoryFighters.filter(hasCutout);
  assert.equal(cut.length, 7);
  for (const f of cut) assert.ok(existsSync(new URL(`../${cutoutPhoto(f)}`, import.meta.url)), f.id);
}
console.log('PASS: cartel CageInfo: fotos oficiales de los dos estelares, silueta sin foto y nada sin combate estelar');
