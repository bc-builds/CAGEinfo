import { fighters, fullName } from "./data.js";
import { additionalFighters } from "./fighter-directory-data.js";
import { fighterStances } from "./fighter-stance-data.js";
import { fighterMartialBases } from "./fighter-martial-data.js";
import { escapeHTML as esc } from "./utils.js";
import { fighterPath } from "./share-paths.js";

// Keep the original objects: record/statistics refreshes share these references.
for (const fighter of additionalFighters) {
  Object.assign(fighter, fighterStances[fighter.id] || {});
  Object.assign(fighter, fighterMartialBases[fighter.id] || {});
}
export { additionalFighters };
// Fighters of past seasons arrive in a light form (server.py: name, photo, record, division, country), enough to list,
// search, link and follow them; the rest of their profile loads the first time one is opened. Their objects are kept,
// so every list that holds them shows the full data afterwards. Without the server (a plain copy) all are complete.
export const hasPendingDetails = fighter => fighter?.details === 'past';
let pastLoad = null;
export const detailsListeners = [];   // The published records are applied again: the complete profile carries the catalogue's.
export function loadFighterDetails() {
  if (!additionalFighters.some(hasPendingDetails)) return Promise.resolve(false);
  pastLoad ||= import('./fighter-directory-past.js').then(({ pastFighters }) => {
    for (const fighter of additionalFighters) {
      if (!hasPendingDetails(fighter) || !pastFighters[fighter.id]) continue;
      Object.assign(fighter, pastFighters[fighter.id], fighterStances[fighter.id] || {}, fighterMartialBases[fighter.id] || {});
      delete fighter.details;
    }
    for (const listener of detailsListeners) listener();
    return true;
  }).catch(() => { pastLoad = null; return false; });   // Offline or a failed request: tried again next time.
  return pastLoad;
}
export const directoryFighters = [...fighters, ...additionalFighters];
// The same few hundred names are looked up on every render: remember their normalized form.
const normalized = new Map();
export function normalizeFighterName(name) {
  let key = normalized.get(name);
  if (key === undefined) {
    key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/[^a-z0-9]/g, "");
    if (normalized.size > 5000) normalized.clear();
    normalized.set(name, key);
  }
  return key;
}
const byName = new Map();
const byId = new Map();
for (const fighter of directoryFighters) {
  byId.set(fighter.id, fighter);
  for (const name of [fullName(fighter), ...(fighter.aliases || []), ...(fighter.id === "zhang" ? ["Zhang Weili"] : [])]) {
    byName.set(normalizeFighterName(name), fighter);
  }
}
export const directoryFighterById = (id) => byId.get(id);
export const directoryFighterByName = (name) => byName.get(normalizeFighterName(name));
export function fighterNameLink(name, className = "ranking-name") {
  const fighter = directoryFighterByName(name);
  return fighter
    ? `<a translate="no" class="${esc(className)}" href="${fighterPath(fighter)}" data-profile="${esc(fighter.id)}">${esc(name)} <span>›</span></a>`
    : `<a translate="no" class="${esc(className)}" href="https://www.ufc.com/athletes" target="_blank" rel="noopener noreferrer">${esc(name)} ›</a>`;
}
