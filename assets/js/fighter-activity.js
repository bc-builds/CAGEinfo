// «Sin combates en UFC desde 2020»: profiles imported from the 2018–2020 cards (kept for old fight videos) carry the
// date of their last UFC bout (lastUfcFight). The mark is shown while they have no bout on the current cards, so a
// fighter who comes back loses it by himself. Legends keep their own «Leyenda · Retirado» mark instead.
import { normalizeFighterName } from './fighter-directory.js';
import { isLegend } from './fighter-legacy.js';

let current = new Set();
export function setActivityEvents(events = []) {
  current = new Set(events.flatMap(e => (e.bouts || []).flatMap(b => [b.red, b.blue])).filter(Boolean).map(normalizeFighterName));
}
export function inactiveSince(fighter) {
  const year = /^(\d{4})-\d{2}-\d{2}$/.exec(fighter?.lastUfcFight || '')?.[1];
  if (!year || isLegend(fighter)) return null;
  const names = [`${fighter.first} ${fighter.last}`, ...(fighter.aliases || [])].map(normalizeFighterName);
  return names.some(n => current.has(n)) ? null : Number(year);
}
export function inactiveBadge(fighter) {
  const year = inactiveSince(fighter);
  return year ? `<span class="inactive-badge"><span>Sin combates en UFC desde</span> <span translate="no">${year}</span></span>` : '';
}
