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
console.log('PASS: cartel CageInfo: fotos oficiales de los dos estelares, silueta sin foto y nada sin combate estelar');
