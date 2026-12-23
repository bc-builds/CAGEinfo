import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { methodLabel, clockLabel } from '../assets/js/utils.js';
import { setLanguage, translate } from '../assets/js/i18n.js';
import { resultMethod } from '../assets/js/pickem-model.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
for (const [raw, label] of [['Decision - Unanimous', 'Decisión unánime'], ['Decision- Unanimous', 'Decisión unánime'], ['UD', 'Decisión unánime'],
  ['Majority Decision', 'Decisión mayoritaria'], ['Decision - Split', 'Decisión dividida'], ['DEC', 'Decisión'], ['SUB', 'Sumisión'], ['ko/tko', 'KO/TKO'],
  ['TKO', 'TKO'], ["TKO - Doctor's Stoppage", 'TKO por decisión médica'], ['DQ', 'Descalificación'], ['', ''], [null, ''], ['Otro', 'Otro']])
  assert.equal(methodLabel(raw), label);
// Times of every era of UFC.com read the same; anything else stays as it came.
for (const [raw, label] of [['00:01:27', '1:27'], ['0:01:27', '1:27'], ['05:00', '5:00'], ['4:09', '4:09'], [':45', '0:45'], ['00:05', '0:05'], ['', ''], [null, ''], ['TBD', 'TBD'], ['01:10:00', '01:10:00']])
  assert.equal(clockLabel(raw), label);

// Every method saved on the site has its label, and each label its English and Catalan.
const cards = [...read('../assets/data/ufc-events.json').events, ...read('../assets/data/video-bouts.json').events,
  ...Object.values(read('../assets/data/ufc-events-archive.json').seasons).flatMap(season => season.events)];
const methods = new Set([...cards.flatMap(card => card.bouts), ...read('../assets/data/fight-history.json').bouts].map(bout => bout.method).filter(Boolean));
const known = /^(KO\/TKO|T?KO|TKO por decisión médica|Sumisión|Decisión( unánime| dividida| mayoritaria)?|Descalificación|No pudo continuar|Resultado anulado|Sin resultado)$/;
for (const method of methods) {
  const label = methodLabel(method);
  assert.match(label, known, `Sin traducir: «${method}»`);
  // The Pick'em scores the original text: a label must never read as another kind of finish.
  if (resultMethod(method)) assert.equal(resultMethod(label), resultMethod(method), method);
}
for (const [language, text] of [['en', 'Unanimous decision · R3 · 5:00'], ['ca', 'Decisió unànime · R3 · 5:00']]) {
  setLanguage(language);
  assert.equal(translate('Decisión unánime · R3 · 5:00'), text);
}
setLanguage('es');
console.log(`PASS: ${methods.size} formas de escribir el resultado, traducidas en los tres idiomas`);
