// «Historial de títulos»: every undisputed UFC title fight CageInfo keeps (UFC.com marks them «… Title Bout» on the
// 2021 onwards cards), grouped into reigns per division: who won the belt, against whom, and how many times they kept
// it. Interim titles are left out, as in the profiles. Who holds each belt today comes from the official rankings
// (championships «current» in the catalogue), so a belt vacated without a title fight is not shown as still held.
import { escapeHTML as esc } from './utils.js';
import { getLanguage, getLocale } from './i18n.js';
import { fighterNameLink, normalizeFighterName } from './fighter-directory.js';

const divisions = {
  'Flyweight': 'Peso mosca', 'Bantamweight': 'Peso gallo', 'Featherweight': 'Peso pluma', 'Lightweight': 'Peso ligero',
  'Welterweight': 'Peso wélter', 'Middleweight': 'Peso medio', 'Light Heavyweight': 'Peso semipesado', 'Heavyweight': 'Peso pesado',
  "Women's Strawweight": 'Peso paja femenino', "Women's Flyweight": 'Peso mosca femenino', "Women's Bantamweight": 'Peso gallo femenino',
  "Women's Featherweight": 'Peso pluma femenino',
};
export const titleDivisions = Object.values(divisions);

// «Lightweight Title Bout» → «Peso ligero»; interim and non-title bouts → null.
export function titleDivision(label) {
  const match = /^(.+?) Title Bout$/.exec(String(label || '').trim());
  return match && !/interim/i.test(match[1]) ? divisions[match[1]] || null : null;
}

const decided = b => b.winner && (b.winner === b.red || b.winner === b.blue);

// Every title fight of the given cards, oldest first: {division, date, event, title, red, blue, winner, method, round, outcome}.
export function titleFights(events = []) {
  const seen = new Set(), fights = [];
  for (const event of events) for (const bout of event.bouts || []) {
    const division = titleDivision(bout.division);
    if (!division || event.status !== 'completed') continue;
    const key = `${event.id}|${[bout.red, bout.blue].map(normalizeFighterName).sort().join('|')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fights.push({division, date: event.date, event: event.id, title: event.title, red: bout.red, blue: bout.blue,
      winner: decided(bout) ? bout.winner : null, method: bout.method || '', round: bout.round || '', outcome: bout.outcome || ''});
  }
  return fights.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

// One division's reigns, newest first. A new champion starts a reign; the same winner adds a defence; a draw or no
// contest keeps the belt where it was. `current`: the name the rankings give as champion today (or null).
export function reigns(fights, division, current = null) {
  const list = [];
  for (const fight of fights.filter(f => f.division === division)) {
    const reign = list.at(-1);
    if (!fight.winner) { if (reign) reign.fights.push(fight); continue; }
    if (reign && normalizeFighterName(reign.champion) === normalizeFighterName(fight.winner)) {
      reign.defences++;
      reign.fights.push(fight);
      continue;
    }
    if (reign) reign.until = fight.date;
    list.push({champion: fight.winner, won: fight, defences: 0, fights: [fight], until: null,
      // The first winner in the records may already have held the belt: their reign started before 2021.
      first: !reign});
  }
  const last = list.at(-1);
  if (last) last.current = Boolean(current) && normalizeFighterName(current) === normalizeFighterName(last.champion);
  return list.reverse();
}

const words = {
  es: {won: 'Ganó el título', against: 'ante', defences: n => (n === 1 ? '1 defensa' : `${n} defensas`),
    current: 'Campeón actual', ended: 'Hasta', before: 'Primer combate por el título registrado en esta división: puede que ya fuera campeón antes de 2021.', ranked: 'Campeón actual según los rankings oficiales:',
    none: 'No hay combates por el título registrados en esta división.', fights: n => `Ver sus ${n} combates por el título`,
    note: 'Combates por el título absoluto registrados en CageInfo desde 2021, según UFC.com. No incluye cinturones interinos.', loading: 'Cargando las temporadas…', spoilers: 'Sin spoilers: no se cuentan los combates de los últimos 7 días.'},
  en: {won: 'Won the title', against: 'vs', defences: n => (n === 1 ? '1 defence' : `${n} defences`),
    current: 'Current champion', ended: 'Until', before: 'First title fight on record in this division: they may already have been champion before 2021.', ranked: 'Current champion in the official rankings:',
    none: 'No title fights recorded in this division.', fights: n => `See their ${n} title fights`,
    note: 'Undisputed title fights recorded on CageInfo since 2021, from UFC.com. Interim belts are not included.', loading: 'Loading seasons…', spoilers: 'Spoiler-free: fights from the last 7 days are not counted.'},
  ca: {won: 'Va guanyar el títol', against: 'contra', defences: n => (n === 1 ? '1 defensa' : `${n} defenses`),
    current: 'Campió actual', ended: 'Fins al', before: 'Primer combat pel títol registrat en aquesta divisió: potser ja era campió abans del 2021.', ranked: 'Campió actual segons els rànquings oficials:',
    none: 'No hi ha combats pel títol registrats en aquesta divisió.', fights: n => `Mostra els seus ${n} combats pel títol`,
    note: 'Combats pel títol absolut registrats a CageInfo des del 2021, segons UFC.com. No inclou cinturons interins.', loading: 'Carregant les temporades…', spoilers: 'Sense spoilers: no es compten els combats dels darrers 7 dies.'},
};
export const titleText = () => words[getLanguage()] || words.es;

const day = date => new Date(date).toLocaleDateString(getLocale(), {day: 'numeric', month: 'short', year: 'numeric'});
const how = f => [f.method, f.round ? `R${f.round}` : ''].filter(Boolean).join(' · ');
const opponent = (f, name) => (normalizeFighterName(f.red) === normalizeFighterName(name) ? f.blue : f.red);

function fightLine(fight, champion) {
  const t = titleText(), result = fight.winner ? how(fight) : fight.outcome || fight.method;
  return `<li><span><span translate="no">${esc(day(fight.date))}</span> · <span translate="no">${esc(fight.title)}</span></span>
    <span>${t.against} <span translate="no">${esc(opponent(fight, champion))}</span> <small translate="no">${esc(result)}</small></span></li>`;
}

// Spoiler-free mode leaves out the title fights of the last week, as the stats do.
export const SPOILER_DAYS = 7;
export const visibleFights = (fights, { spoilers = false, now = Date.now() } = {}) =>
  fights.filter(f => !spoilers || now - Date.parse(f.date) > SPOILER_DAYS * 86400000);

// The division's reigns as HTML.
export function titleHistoryHTML(list, { spoilers = false, current = null } = {}) {
  const t = titleText();
  // The rankings name a champion the recorded title fights do not show yet (a belt won on a card still being updated).
  const ranked = current && !list.some(r => r.current) ? `<p class="title-ranked">${t.ranked} ${fighterNameLink(current, 'title-champion')}</p>` : '';
  if (!list.length) return `${ranked}<p class="data-note">${t.none}</p>`;
  return `${ranked}<ol class="title-reigns">${list.map(r => `<li class="title-reign${r.current ? ' is-current' : ''}">
      <div class="title-reign-head">${fighterNameLink(r.champion, 'title-champion')}${r.current ? `<span class="badge">${t.current}</span>` : ''}</div>
      <p>${t.won} ${t.against} <span translate="no">${esc(opponent(r.won, r.champion))}</span> · <span translate="no">${esc(day(r.won.date))}</span>
        · <strong>${t.defences(r.defences)}</strong>${r.until ? ` · ${t.ended} <span translate="no">${esc(day(r.until))}</span>` : ''}</p>
      ${r.first ? `<p class="data-note">${t.before}</p>` : ''}
      ${r.fights.length > 1 ? `<details><summary>${t.fights(r.fights.length)}</summary><ul>${r.fights.map(f => fightLine(f, r.champion)).join('')}</ul></details>` : ''}
    </li>`).join('')}</ol><p class="data-note">${t.note}${spoilers ? ` ${t.spoilers}` : ''}</p>`;
}
