// Whether a fighter still fights in the UFC, shown as a mark on cards, profiles and the table:
// · «Retirado» / «Sin pelear»: the «Status» field of their UFC.com profile (assets/data/fighter-status.json, written
//   weekly by scripts/sync-fighter-status.py), unless they are on a current card again.
// · «Sin combates en UFC desde 2020»: profiles without that field yet carry the date of their last UFC bout
//   (lastUfcFight); the mark goes away by itself when they come back on a card.
// · «+3 años sin pelear en UFC»: UFC.com still says «Active», but their last UFC bout was over three years ago; their
//   profile explains it (longIdleNote).
// · «Fallecido · 1971-2008»: before any other mark (fighter-memorial.js).
// Legends keep their own «Leyenda · Retirado» mark instead.
import { normalizeFighterName } from './fighter-directory.js';
import { isLegend } from './fighter-legacy.js';
import { isDeceased, lifeYears } from './fighter-memorial.js';
import { formatDate } from './utils.js';

let current = new Set();
let statuses = {};
let loading = null;
export function setActivityEvents(events = []) {
  current = new Set(events.flatMap(e => (e.bouts || []).flatMap(b => [b.red, b.blue])).filter(Boolean).map(normalizeFighterName));
}
export function setFighterStatuses(map = {}) {
  statuses = map && typeof map === 'object' ? map : {};
}
export function loadFighterStatuses() {
  loading ??= fetch(new URL('../data/fighter-status.json', import.meta.url), { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : null))
    .then(data => { if (data?.schemaVersion === 1) setFighterStatuses(data.statuses); return Boolean(data); })
    .catch(() => false);
  return loading;
}
const onCard = fighter => [`${fighter.first} ${fighter.last}`, ...(fighter.aliases || [])].map(normalizeFighterName).some(n => current.has(n));
// 'retired', 'not-fighting' or null (active, unknown, a legend or back on a current card).
export function careerStatus(fighter) {
  if (!fighter?.id || isDeceased(fighter) || isLegend(fighter) || onCard(fighter)) return null;
  const status = statuses[fighter.id];
  return status === 'retired' || status === 'not-fighting' ? status : null;
}
export function inactiveSince(fighter) {
  const year = /^(\d{4})-\d{2}-\d{2}$/.exec(fighter?.lastUfcFight || '')?.[1];
  if (!year || isLegend(fighter)) return null;
  return onCard(fighter) ? null : Number(year);
}
// UFC.com still lists them as active, but they have not fought there for over IDLE_YEARS years.
export const IDLE_YEARS = 3;
export function isLongIdle(fighter, now = new Date()) {
  if (isDeceased(fighter) || !inactiveSince(fighter) || statuses[fighter.id] !== 'active') return false;
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() - IDLE_YEARS);
  return Date.parse(fighter.lastUfcFight) < limit.getTime();
}
export function longIdleNote(fighter, now) {
  return isLongIdle(fighter, now) ? `<p class="data-note long-idle-note"><span>UFC.com mantiene su perfil en activo, pero no tiene combates en UFC desde el</span> <time datetime="${fighter.lastUfcFight}">${formatDate(fighter.lastUfcFight)}</time>.</p>` : '';
}
// Out of the UFC for now: retired, not fighting, or no bout for a while (what «Solo en activo» leaves out).
export const isInactive = fighter => Boolean(isDeceased(fighter) || careerStatus(fighter) || inactiveSince(fighter));
export function inactiveBadge(fighter) {
  if (isDeceased(fighter)) return isLegend(fighter) ? '' : `<span class="inactive-badge is-deceased"><span>Fallecido</span> <span class="inactive-badge-year" translate="no">· ${lifeYears(fighter)}</span></span>`;
  const status = careerStatus(fighter), year = inactiveSince(fighter);
  const since = year ? ` <span class="inactive-badge-year">· <span>último combate</span> <span translate="no">${year}</span></span>` : '';
  if (status === 'retired') return `<span class="inactive-badge is-retired"><span>Retirado</span>${since}</span>`;
  if (status === 'not-fighting') return `<span class="inactive-badge is-not-fighting"><span>Sin pelear</span>${since}</span>`;
  if (isLongIdle(fighter)) return `<span class="inactive-badge is-long-idle"><span>+3 años sin pelear en UFC</span><span class="inactive-badge-year"><span>último combate</span> <span translate="no">${year}</span></span></span>`;
  return year ? `<span class="inactive-badge"><span>Sin combates en UFC desde</span> <span translate="no">${year}</span></span>` : '';
}
