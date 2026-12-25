// "Forma reciente": each fighter's last results and current streak, from assets/data/fight-history.json
// (every completed bout CageInfo has recorded, kept across seasons by scripts/build-fight-history.mjs).
import { escapeHTML as esc } from './utils.js';
import { getLanguage } from './i18n.js';
import { directoryFighterByName, normalizeFighterName } from './fighter-directory.js';
import { fullName } from './data.js';
import { isEspnProfile } from './fighter-info.js';
import { fighterInfo } from './fighter-info-data.js';
import { loadVideoBouts, videoOnlyEvents } from './video-bouts.js';

let byFighter = null;
let firstYear = 2026;
let loading = null;

// Index the bouts by fighter (directory id when known, otherwise the normalized name).
export function indexHistory(bouts, resolve = directoryFighterByName) {
  const index = new Map();
  const keyOf = name => resolve(name)?.id || `name:${normalizeFighterName(name)}`;
  for (const bout of bouts) {
    for (const [side, opponent] of [['red', 'blue'], ['blue', 'red']]) {
      const result = bout.result === 'draw' ? 'D' : bout.result === 'nc' ? 'NC' : bout.result === side ? 'W' : 'L';
      const key = keyOf(bout[side]);
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ result, opponent: bout[opponent], date: bout.date, event: bout.event, title: bout.title, method: bout.method, round: bout.round });
    }
  }
  for (const list of index.values()) list.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return index;
}

let historyBouts_ = [];
export function useHistory(bouts) {
  historyBouts_ = bouts;
  byFighter = indexHistory(bouts);
  const years = bouts.map(bout => new Date(bout.date).getUTCFullYear()).filter(Number.isFinite);
  if (years.length) firstYear = Math.min(...years);
}
export const historyReady = () => byFighter !== null;
export const historyBouts = () => historyBouts_;
// «CageInfo en cifras»: every UFC bout kept (2021 onwards in the history, 2018–2020 from the old cards), its cards and
// its finishes. null until the history has loaded.
export function historyFigures() {
  if (!historyReady()) return null;
  // The 2018–2020 cards kept for their videos, unless the history already has that card (archived seasons).
  const inHistory = new Set(historyBouts_.map(b => b.event));
  const old = videoOnlyEvents().filter(e => !inHistory.has(e.id)).flatMap(e => (e.bouts || []).map(b => ({...b, event: e.id, date: e.date})));
  const bouts = [...historyBouts_, ...old];
  const method = b => String(b.method || '');
  const years = bouts.map(b => new Date(b.date).getUTCFullYear()).filter(Number.isFinite);
  return {
    since: years.length ? Math.min(...years) : null,
    cards: new Set(bouts.map(b => b.event).filter(Boolean)).size,
    bouts: bouts.length,
    knockouts: bouts.filter(b => /KO|TKO/i.test(method(b))).length,
    submissions: bouts.filter(b => /submission|sumisi/i.test(method(b))).length,
  };
}

// Fighters seen in a UFC bout of 2018–2020 (assets/data/video-bouts.json): not debutants, even without later bouts.
let earlier = new Set();
const fighterKey = name => directoryFighterByName(name)?.id || `name:${normalizeFighterName(name)}`;
export function useEarlierBouts(events) {
  earlier = new Set((events || []).flatMap(e => (e.bouts || []).flatMap(b => [b.red, b.blue])).filter(Boolean).map(fighterKey));
}
// The same download as the videos section (video-bouts.js), so the file is fetched once.
const earlierBouts = () => loadVideoBouts().then(() => useEarlierBouts(videoOnlyEvents())).catch(() => {});
export function loadFightHistory() {
  loading ??= Promise.all([fetch(new URL('../data/fight-history.json', import.meta.url), { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : null)), earlierBouts()])
    .then(([feed]) => { if (feed?.schemaVersion === 1 && Array.isArray(feed.bouts)) useHistory(feed.bouts); return historyReady(); })
    .catch(() => false);
  return loading;
}

// No UFC bout recorded before this date (or ever): a debut. Legends and retired fighters never are; unknown until the
// history has loaded.
// The history starts in 2005: a first bout on record in 2005 or 2006 is often not the first one, so none is marked; nor
// for those whose official debut is older (Robbie Lawler, 2002, back in 2013).
const HISTORY_START = Date.parse('2005-01-01T00:00:00Z'), DEBUTS_SINCE = Date.parse('2007-01-01T00:00:00Z');
const earlyDebut = fighter => fighter.earlyDebut || Date.parse((fighter.info || fighterInfo[fighter.id])?.debut) < HISTORY_START;
export function isUfcDebut(fighter, { before = null } = {}) {
  if (before && Date.parse(before) < DEBUTS_SINCE) return false;
  if (!historyReady() || !fighter?.id || fighter.legend || fighter.careerStatus === 'retired' || earlyDebut(fighter)) return false;
  return recentForm(fighter, { before, limit: 1 }).length === 0 && !earlier.has(fighter.id);
}
const debutWords = {
  es: ['DEBUT UFC', 'Primer combate en UFC: su récord es el de su carrera profesional antes de llegar.', 'Primer combate en UFC: UFC.com aún no publica su récord profesional completo (lo actualiza tras su debut).'],
  en: ['UFC DEBUT', 'First UFC bout: the record is from their professional career before the UFC.', 'First UFC bout: UFC.com does not publish their full professional record yet (it updates it after the debut).'],
  ca: ['DEBUT UFC', 'Primer combat a UFC: el seu rècord és el de la seva carrera professional abans d’arribar-hi.', 'Primer combat a UFC: UFC.com encara no publica el seu rècord professional complet (l’actualitza després del debut).'],
};
export function debutTag(provisional = false) {
  const [label, title, pending] = debutWords[getLanguage()] || debutWords.es;
  return `<span class="debut-tag" title="${esc(provisional ? pending : title)}" translate="no">${label}</span>`;
}
// New signings: until their first UFC bout UFC.com shows a placeholder record (1-0-0, 1-1-0…), not their professional
// one, and no other official source has it yet (UFC Stats lists them only after that bout). Two bouts or fewer for
// a debutant is that placeholder: «Por confirmar» instead of a record that is not theirs.
export function provisionalRecord(fighter) {
  if (!isUfcDebut(fighter)) return false;
  const parts = /^(\d+)-(\d+)-(\d+)/.exec(String(fighter.record || ''));
  return !parts || Number(parts[1]) + Number(parts[2]) + Number(parts[3]) <= 2;
}
const pendingRecord = {es: 'Por confirmar', en: 'To be confirmed', ca: 'Per confirmar'};
export const recordText = fighter => (provisionalRecord(fighter) ? pendingRecord[getLanguage()] || pendingRecord.es : fighter?.record || '—');
// The record with its DEBUT tag (wherever a record is shown): escaped HTML.
export function recordWithDebut(fighter, { before = null } = {}) {
  if (!fighter) return '—';
  return esc(recordText(fighter)) + (isUfcDebut(fighter, { before }) ? ` ${debutTag(provisionalRecord(fighter))}` : '');
}

// UFC.com's record behind the UFC bouts CageInfo keeps (more wins or losses here than in the record), or null.
export function recordBehind(fighter) {
  const parts = /^(\d+)-(\d+)-(\d+)/.exec(String(fighter?.record || ''));
  if (!parts || !historyReady() || provisionalRecord(fighter)) return null;
  const form = recentForm(fighter, { limit: Infinity });
  const wins = form.filter(f => f.result === 'W').length, losses = form.filter(f => f.result === 'L').length;
  return wins > Number(parts[1]) || losses > Number(parts[2]) ? { wins, losses, since: firstYear } : null;
}
const behindWords = {
  es: b => `UFC.com aún no ha actualizado este récord: CageInfo tiene registradas ${b.wins} victorias y ${b.losses} derrotas solo en UFC desde ${b.since}.`,
  en: b => `UFC.com has not updated this record yet: CageInfo has ${b.wins} wins and ${b.losses} losses on record in the UFC alone since ${b.since}.`,
  ca: b => `UFC.com encara no ha actualitzat aquest rècord: CageInfo té registrades ${b.wins} victòries i ${b.losses} derrotes només a UFC des del ${b.since}.`,
};
export function recordBehindNote(fighter) {
  const behind = recordBehind(fighter);
  return behind ? `<p class="record-behind-note" translate="no">${esc((behindWords[getLanguage()] || behindWords.es)(behind))}</p>` : '';
}

// Last results (most recent first). `before` leaves out that bout and later ones (form going into a fight).
export function recentForm(fighter, { before = null, limit = 5 } = {}) {
  if (!byFighter || !fighter) return [];
  const list = byFighter.get(fighter.id) || byFighter.get(`name:${normalizeFighterName(fullName(fighter))}`) || [];
  const cutoff = before ? Date.parse(before) : Infinity;
  return list.filter(item => Date.parse(item.date) < cutoff).slice(0, limit);
}

// Wins by KO/TKO or submission in the first round of a UFC bout, for the profiles that do not publish the figure. null
// when it could be short: the history has not loaded, holds none of their bouts, or starts after their first ones.
export function firstRoundInUfc(fighter) {
  if (!historyReady() || !fighter?.id || earlyDebut(fighter)) return null;
  const bouts = recentForm(fighter, { limit: Infinity });
  if (!bouts.length) return null;
  const info = fighter.info || fighterInfo[fighter.id];
  if (!info?.debut && Date.parse(bouts.at(-1).date) < DEBUTS_SINCE) return null;
  return bouts.filter(b => b.result === 'W' && Number(b.round) === 1 && /KO|submission|doctor/i.test(b.method || '')).length;
}

// Consecutive wins or losses counting back from the latest result; draws and no contests end it.
export function currentStreak(form) {
  const first = form[0]?.result;
  if (first !== 'W' && first !== 'L') return null;
  let count = 0;
  for (const item of form) { if (item.result !== first) break; count++; }
  return { result: first, count };
}

const words = {
  es: { W: ['V', 'Victoria'], L: ['D', 'Derrota'], D: ['E', 'Empate'], NC: ['SR', 'Sin resultado'], vs: 'ante', label: 'Forma reciente', none: 'Sin combates registrados en CageInfo todavía.',
    streak: (r, n) => `Racha actual: ${n} ${r === 'W' ? (n === 1 ? 'victoria' : 'victorias') : (n === 1 ? 'derrota' : 'derrotas')}`,
    note: (year, espn) => `Combates registrados en CageInfo desde ${year}; la trayectoria completa está en su perfil ${espn ? 'de ESPN' : 'oficial de UFC'}.` },
  en: { W: ['W', 'Win'], L: ['L', 'Loss'], D: ['D', 'Draw'], NC: ['NC', 'No contest'], vs: 'vs', label: 'Recent form', none: 'No bouts recorded on CageInfo yet.',
    streak: (r, n) => `Current streak: ${n} ${r === 'W' ? (n === 1 ? 'win' : 'wins') : (n === 1 ? 'loss' : 'losses')}`,
    note: (year, espn) => `Bouts recorded on CageInfo since ${year}; the full career is on their ${espn ? 'ESPN' : 'official UFC'} profile.` },
  ca: { W: ['V', 'Victòria'], L: ['D', 'Derrota'], D: ['E', 'Empat'], NC: ['SR', 'Sense resultat'], vs: 'contra', label: 'Forma recent', none: 'Encara no hi ha combats registrats a CageInfo.',
    streak: (r, n) => `Ratxa actual: ${n} ${r === 'W' ? (n === 1 ? 'victòria' : 'victòries') : (n === 1 ? 'derrota' : 'derrotes')}`,
    note: (year, espn) => `Combats registrats a CageInfo des del ${year}; la trajectòria completa és al seu perfil ${espn ? 'd’ESPN' : 'oficial d’UFC'}.` },
};
const text = () => words[getLanguage()] || words.es;
const className = { W: 'is-win', L: 'is-loss', D: 'is-draw', NC: 'is-nc' };

// Compact chips, newest on the left: «V V D V E».
export function formChips(form, { compact = false } = {}) {
  if (!form.length) return '';
  const t = text();
  const summary = form.map(item => t[item.result][1]).join(', ');
  return `<ol class="form-chips${compact ? ' is-compact' : ''}" aria-label="${esc(`${t.label}: ${summary}`)}" translate="no">${form.map(item =>
    `<li class="${className[item.result]}" title="${esc(`${t[item.result][1]} ${t.vs} ${item.opponent} · ${item.title}`)}">${t[item.result][0]}</li>`).join('')}</ol>`;
}

// Profile block: chips, streak and where the data comes from.
export function recentFormSection(fighter) {
  if (!historyReady()) return '';
  const t = text();
  const form = recentForm(fighter);
  const streak = currentStreak(form);
  return `<section class="recent-form" translate="no"><h3>${t.label}</h3>${form.length
    ? `${formChips(form)}${streak && streak.count > 1 ? `<p class="recent-form-streak ${className[streak.result]}">${esc(t.streak(streak.result, streak.count))}</p>` : ''}`
    : `<p class="data-note">${t.none}</p>`}<p class="data-note">${t.note(firstYear, isEspnProfile(fighter) || fighter.recordSource === 'ESPN')}</p></section>`;
}
