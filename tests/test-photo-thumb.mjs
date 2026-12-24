import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { isFreePhoto, photoCreditHTML, thumbPhoto, thumbSrcAttributes } from '../assets/js/photo-thumb.js';
import { directoryFighters } from '../assets/js/fighter-directory.js';

assert.equal(thumbPhoto('assets/images/fighters/ilia-topuria.png'), 'assets/images/thumbs/fighters/ilia-topuria.webp');
assert.equal(thumbPhoto('assets/images/fighters/ufc-joshua-van.webp'), 'assets/images/thumbs/fighters/ufc-joshua-van.webp');
const hash = 'a'.repeat(64);
assert.equal(thumbPhoto(`assets/images/fighter-variants/${hash}.png`), `assets/images/thumbs/fighter-variants/${hash}.webp`);
// Remote photos, the placeholder and posters keep their address.
for (const src of ['https://a.espncdn.com/i/headshots/mma/players/full/1.png', 'assets/images/fighter-placeholder.svg', 'assets/images/events/ufc-320.jpg', '', undefined])
  assert.equal(thumbPhoto(src), src);
assert.equal(thumbSrcAttributes('assets/images/fighters/ilia-topuria.png'),
  'src="assets/images/thumbs/fighters/ilia-topuria.webp" data-full="assets/images/fighters/ilia-topuria.png"');
assert.equal(thumbSrcAttributes('https://x.test/a.png?b="c"'), 'src="https://x.test/a.png?b=&quot;c&quot;"');
// Every local photo in the catalogue has its thumbnail (scripts/optimize-images.py).
const feed = JSON.parse(readFileSync(new URL('../assets/data/fighter-photos.json', import.meta.url), 'utf8'));
const feedImages = Object.values(feed.photos).flatMap(v => ['champion', 'regular', 'bmf'].map(k => v[k]?.image)).filter(Boolean);
const missing = [...directoryFighters.map(f => f.image), ...feedImages].filter(src => thumbPhoto(src) !== src && !existsSync(new URL('../' + thumbPhoto(src), import.meta.url)));
assert.deepEqual(missing, [], 'run python3 scripts/optimize-images.py');
console.log('PASS: miniaturas de luchadores: rutas, foto completa de reserva y una miniatura por cada foto local');

// Free photos carry author, licence and links; official ones, just the name of the source.
const free = {photoCredit: 'Tom Nguyen · CC BY 2.0', photoLicense: 'https://creativecommons.org/licenses/by/2.0', photoSource: 'https://commons.wikimedia.org/wiki/File:Stevenson.png'};
assert.ok(isFreePhoto(free) && !isFreePhoto({photoCredit: 'ESPN'}) && !isFreePhoto({}));
assert.match(photoCreditHTML(free), /Tom Nguyen<\/span> · <a href="https:\/\/creativecommons\.org[^>]+>CC BY 2\.0<\/a> · <a href="https:\/\/commons[^>]+>Wikimedia Commons/);
assert.equal(photoCreditHTML({photoCredit: 'ESPN'}), 'ESPN');
assert.doesNotMatch(photoCreditHTML({...free, photoSource: 'javascript:alert(1)'}), /javascript/);
const freeOnes = directoryFighters.filter(isFreePhoto);
assert.ok(freeOnes.length >= 12);
for (const f of freeOnes) {
  assert.match(f.photoSource, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, f.name);
  assert.ok(f.photoCredit.endsWith('dominio público') || /^https:\/\/creativecommons\.org\/licenses\//.test(f.photoLicense), f.name);
}
