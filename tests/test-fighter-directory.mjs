import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { directoryFighters, additionalFighters, directoryFighterByName, fighterNameLink } from '../assets/js/fighter-directory.js';
import { renderExtendedFighterInfo } from '../assets/js/fighter-info.js';

const rankings = JSON.parse(await readFile(new URL('../assets/data/ufc-rankings.json', import.meta.url)));
const events = JSON.parse(await readFile(new URL('../assets/data/ufc-events.json', import.meta.url)));
const names = [...rankings.categories.flatMap(c => [c.champion, ...c.names]), ...events.events.flatMap(e => e.bouts.flatMap(b => [b.red, b.blue]))].filter(Boolean);
for (const name of names) {
  const profile = directoryFighterByName(name);
  assert.ok(profile, `Missing profile: ${name}`);
  assert.ok(fighterNameLink(name).includes(`data-profile="${profile.id}"`));
  // A real link to the fighter's own page, so search engines can follow it.
  assert.match(fighterNameLink(name), /^<a [^>]*href="\/luchadores\/[a-z0-9-]+"/);
}
assert.equal(new Set(directoryFighters.map(f => f.id)).size, directoryFighters.length);
assert.equal(directoryFighterByName("Lone’er Kavanagh"), directoryFighterByName("Lone'er Kavanagh"));
assert.equal(directoryFighterByName('Jiří Procházka'), directoryFighterByName('Jiri Prochazka'));
assert.equal(directoryFighterByName('Maurício Ruffy'), directoryFighterByName('Mauricio Ruffy'));
for (const f of additionalFighters) {
  assert.match(f.source, /^https:\/\/www\.(?:ufc\.com\/athlete|espn\.com\/mma\/fighter\/_\/id\/\d+)\//);
  assert.equal(f.consulted, f.info.consulted);
  assert.ok(f.record && f.division);
  // Automatic imports use the official UFC image; older profiles keep a local PNG copy.
  if (f.image === 'assets/images/fighter-placeholder.svg') { /* No photo on UFC.com: CageInfo's silhouette. */ }
  else if (/^https:/.test(f.image)) assert.match(f.image, /^https:\/\/www\.ufc\.com\/images\//);
  else {
    const image = await readFile(new URL('../' + f.image, import.meta.url));
    // Local PNG portraits, or the Hall of Fame JPEG photo for legends without a UFC portrait.
    if (f.image.startsWith('assets/images/legends/')) assert.deepEqual([...image.subarray(0, 3)], [255, 216, 255]);
    // Official UFC photos stored on this site by scripts/localize-photos.py.
    else if (f.image.endsWith('.webp')) assert.equal(image.subarray(8, 12).toString(), 'WEBP');
    else assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  }
  for (const key of ['strikingDefense', 'takedownDefense', 'strikingAccuracy', 'takedownAccuracy']) {
    assert.ok(f.info[key] === null || (f.info[key] >= 0 && f.info[key] <= 100));
  }
  const rendered = renderExtendedFighterInfo(f);
  assert.ok(!rendered.includes('undefined') && !rendered.includes('NaN'));
}
// Fighters without a readable UFC.com profile: ESPN's, and every text says so.
{
  const { renderFighterConsultation } = await import('../assets/js/fighter-info.js');
  const espn = additionalFighters.filter(f => f.source.startsWith('https://www.espn.com/'));
  assert.equal(espn.length, 11);
  for (const f of espn) {
    assert.ok(!/UFC ›|ESTADÍSTICAS UFC/.test(renderExtendedFighterInfo(f)), f.name);
    assert.match(renderFighterConsultation(f), /Fuente del récord/);
  }
  assert.match(renderFighterConsultation(directoryFighterByName('Chael Sonnen')), /Sherdog/);
  assert.equal(directoryFighterByName('Marcio Alexandre Jr.'), directoryFighterByName('Marcio Alexandre Junior'), 'One man, two spellings');
  assert.ok(!renderFighterConsultation(directoryFighterByName('Shane Carwin')).includes('Fuente del récord'));
}
const missing = directoryFighterByName('Jack Della Maddalena');
assert.equal(missing.info.strikesLanded, null);
assert.ok(renderExtendedFighterInfo(missing).includes('No indicado'));
assert.ok(renderExtendedFighterInfo({first: 'Prueba', info: {strikesLanded: 0, consulted: '2026-10-06', source: 'https://www.ufc.com'}}).includes('<dd>0</dd>'));
// Every name and alias belongs to one profile only, and none is empty once normalized (a name in another alphabet
// would match every unnamed link): the record sync refuses a directory like that.
const { normalizeFighterName } = await import('../assets/js/fighter-directory.js');
const owner = new Map();
for (const f of additionalFighters) for (const name of [f.name || `${f.first} ${f.last}`, ...(f.aliases || [])]) {
  const key = normalizeFighterName(name);
  assert.ok(key, `Alias vacío al normalizarlo en ${f.id}: ${name}`);
  assert.ok(!owner.has(key) || owner.get(key) === f.id, `Nombre repetido en dos fichas: ${name} (${owner.get(key)} y ${f.id})`);
  owner.set(key, f.id);
}
console.log(`PASS: ${directoryFighters.length} profiles, all rankings and event names linked, aliases, local or official photos, missing and zero values`);

// Two fighters named «Bruno Silva» on UFC.com: one profile each, and no bout of one on the other's history.
{
  const { readFileSync } = await import('node:fs');
  const { directoryFighterByName: find } = await import('../assets/js/fighter-directory.js');
  const bulldog = find('Bruno Silva'), blindado = find('Bruno Blindado Silva');
  if (bulldog?.id !== 'ufc-bruno-silva' || blindado?.id !== 'ufc-bruno-silva-blindado') throw new Error('Los dos Bruno Silva comparten ficha');
  const archive = JSON.parse(readFileSync(new URL('../assets/data/ufc-events-archive.json', import.meta.url)));
  for (const season of Object.values(archive.seasons)) for (const event of season.events) for (const bout of event.bouts)
    for (const name of [bout.red, bout.blue]) {
      if (find(name) === bulldog && /Middleweight/.test(bout.division)) throw new Error(`Combate de Blindado en la ficha de Bulldog: ${event.id}`);
      if (find(name) === blindado && !/Middleweight/.test(bout.division)) throw new Error(`Combate de Bulldog en la ficha de Blindado: ${event.id}`);
    }
  // UFC.com once named an opponent in Russian: no name outside the Latin alphabet in the cards.
  for (const season of Object.values(archive.seasons)) for (const event of season.events) for (const bout of event.bouts)
    for (const name of [bout.red, bout.blue]) if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name)) throw new Error(`Nombre en otro alfabeto: ${name} (${event.id})`);
  const history = JSON.parse(readFileSync(new URL('../assets/data/fight-history.json', import.meta.url)));
  for (const bout of history.bouts) for (const name of [bout.red, bout.blue])
    if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name)) throw new Error(`Nombre en otro alfabeto en el historial: ${name} (${bout.event})`);
  // «Último combate» of a profile is never older than its last saved bout, and no saved bout lacks a fighter.
  const last = new Map();
  for (const bout of history.bouts) for (const name of [bout.red, bout.blue]) {
    if (!name) throw new Error(`Combate sin nombre: ${bout.event}`);
    const fighter = find(name);
    if (fighter?.lastUfcFight && bout.date.slice(0, 10) > (last.get(fighter) || '')) last.set(fighter, bout.date.slice(0, 10));
  }
  for (const [fighter, day] of last) if (day > fighter.lastUfcFight) throw new Error(`Último combate atrasado: ${fighter.id} ${fighter.lastUfcFight} → ${day}`);
  // The opponents UFC.com deleted stay on their cards.
  const recovered = JSON.parse(readFileSync(new URL('../scripts/recovered-bouts.json', import.meta.url)));
  const cards = new Map(Object.values(archive.seasons).flatMap(s => s.events).map(e => [e.id, e]));
  for (const [event, names] of Object.entries(recovered.names)) for (const [known, opponent] of Object.entries(names))
    if (!cards.get(event)?.bouts.some(b => [b.red, b.blue].includes(known) && [b.red, b.blue].includes(opponent))) throw new Error(`Falta ${known} vs ${opponent} (${event})`);
  console.log('PASS: los dos Bruno Silva tienen ficha e historial propios');
}
