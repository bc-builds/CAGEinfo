// Event-day tools: the live bar (Inicio and the card), block start times, «Dónde verla» and «Añadir al calendario».
// Texts in the three languages here, since most carry names, times or counts.
import { escapeHTML as esc } from './utils.js';
import { getLanguage, getLocale } from './i18n.js';
import { visitorCountry } from './visitor-country.js';
import { broadcastersFor, WATCH_CONSULTED } from './watch-guide.js';
import { calendarEvent, googleCalendarUrl } from './calendar-links.js';
import { blockStarts, formatCountdown } from './live-event.js';

const words = {
  es: {watching: n => `${n.toLocaleString('es')} personas siguiendo la velada aquí`, live: 'EN DIRECTO', today: 'HOY', now: 'Ahora', next: 'Siguiente', startsIn: 'Empieza en', untilMain: n => n === 0 ? 'Combate estelar' : `${n} ${n === 1 ? 'pelea' : 'peleas'} para el estelar`,
    blocks: {'early-prelims': 'Preliminares previas', prelims: 'Preliminares', main: 'Cartelera principal'}, card: 'Ver cartelera', watch: 'Dónde verla', calendar: 'Añadir al calendario',
    google: 'Google Calendar', ics: 'Apple Calendar / Outlook (.ics)', official: 'Emisora de cada país en UFC.com', noTable: 'Consulta la emisora oficial de tu país en la página de la velada en UFC.com.',
    reviewed: date => `Emisoras oficiales revisadas el ${date}. Pueden cambiar: confírmalo en la plataforma.`, tracker: 'Seguir en directo en UFC.com', inProgress: 'en curso', stages: {unknown: ['AHORA', 'Combate actual', ''], waiting: ['POR EMPEZAR', 'Aún no ha empezado', 'Por empezar'], fighting: ['EN CURSO', 'Peleando ahora', ''], break: ['DESCANSO', 'Descanso', 'Descanso'], decision: ['TERMINADO', 'Combate terminado', 'Esperando la decisión'], result: ['TERMINADO', 'Combate terminado', 'Esperando el resultado']}, endOf: (r, n) => `Fin del asalto ${r}${n ? ` de ${n}` : ''}`, awaitingDecision: 'Esperando la decisión de los jueces', awaitingResult: 'Esperando el resultado', round: (r, n) => `Asalto ${r}${n ? ` de ${n}` : ''}`, rounds: n => n ? `Pelea a ${n} asaltos de 5 min` : '', fighting: 'Peleando ahora', inTime: t => `en ${t}`},
  en: {watching: n => `${n.toLocaleString('en')} people following the card here`, live: 'LIVE', today: 'TODAY', now: 'Now', next: 'Next', startsIn: 'Starts in', untilMain: n => n === 0 ? 'Main event' : `${n} ${n === 1 ? 'fight' : 'fights'} to the main event`,
    blocks: {'early-prelims': 'Early prelims', prelims: 'Prelims', main: 'Main card'}, card: 'View card', watch: 'Where to watch', calendar: 'Add to calendar',
    google: 'Google Calendar', ics: 'Apple Calendar / Outlook (.ics)', official: 'Broadcaster by country on UFC.com', noTable: 'Check the official broadcaster in your country on the event page at UFC.com.',
    reviewed: date => `Official broadcasters reviewed on ${date}. They may change: check the platform.`, tracker: 'Follow live on UFC.com', inProgress: 'on now', stages: {unknown: ['NOW', 'Current bout', ''], waiting: ['STARTING SOON', 'Not started yet', 'Starting soon'], fighting: ['ON NOW', 'Fighting now', ''], break: ['BREAK', 'Between rounds', 'Between rounds'], decision: ['FINISHED', 'Fight over', 'Awaiting the decision'], result: ['FINISHED', 'Fight over', 'Awaiting the result']}, endOf: (r, n) => `End of round ${r}${n ? ` of ${n}` : ''}`, awaitingDecision: 'Awaiting the judges’ decision', awaitingResult: 'Awaiting the result', round: (r, n) => `Round ${r}${n ? ` of ${n}` : ''}`, rounds: n => n ? `${n} rounds of 5 min` : '', fighting: 'Fighting now', inTime: t => `in ${t}`},
  ca: {watching: n => `${n.toLocaleString('ca')} persones seguint la vetllada aquí`, live: 'EN DIRECTE', today: 'AVUI', now: 'Ara', next: 'Següent', startsIn: 'Comença en', untilMain: n => n === 0 ? 'Combat estel·lar' : `${n} ${n === 1 ? 'combat' : 'combats'} per a l’estel·lar`,
    blocks: {'early-prelims': 'Preliminars prèvies', prelims: 'Preliminars', main: 'Cartellera principal'}, card: 'Veure la cartellera', watch: 'On veure-la', calendar: 'Afegir al calendari',
    google: 'Google Calendar', ics: 'Apple Calendar / Outlook (.ics)', official: 'Emissora de cada país a UFC.com', noTable: 'Consulta l’emissora oficial del teu país a la pàgina de la vetllada a UFC.com.',
    reviewed: date => `Emissores oficials revisades el ${date}. Poden canviar: confirma-ho a la plataforma.`, tracker: 'Seguir en directe a UFC.com', inProgress: 'en curs', stages: {unknown: ['ARA', 'Combat actual', ''], waiting: ['PER COMENÇAR', 'Encara no ha començat', 'Per començar'], fighting: ['EN CURS', 'Combatent ara', ''], break: ['DESCANS', 'Descans', 'Descans'], decision: ['ACABAT', 'Combat acabat', 'Esperant la decisió'], result: ['ACABAT', 'Combat acabat', 'Esperant el resultat']}, endOf: (r, n) => `Final de l’assalt ${r}${n ? ` de ${n}` : ''}`, awaitingDecision: 'Esperant la decisió dels jutges', awaitingResult: 'Esperant el resultat', round: (r, n) => `Assalt ${r}${n ? ` de ${n}` : ''}`, rounds: n => n ? `Combat a ${n} assalts de 5 min` : '', fighting: 'Combatent ara', inTime: t => `en ${t}`},
};
const t = () => words[getLanguage()] || words.es;
const time = value => new Intl.DateTimeFormat(getLocale(), {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(value);
// A calendar date (no time): read and written in UTC, so it is the same day in every time zone.
const date = value => new Intl.DateTimeFormat(getLocale(), {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(`${value}T00:00:00Z`));
const pair = bout => `<strong translate="no">${esc(bout.red)} <span class="muted">vs</span> ${esc(bout.blue)}</strong>`;

// What the card shows on the bout on now, by its stage: not started, being fought (with the round when UFC.com gives
// it, else its scheduled rounds), between rounds, or over and awaiting the result.
const stageOf = state => (t().stages[state.stage] ? state.stage : 'fighting');
export function liveBadgeText(state) {
  return t().stages[stageOf(state)][0];
}
function stageDetail(state) {
  const w = t();
  const stage = stageOf(state);
  if (stage === 'break') return w.endOf(state.round, state.rounds);
  if (stage === 'decision') return w.awaitingDecision;
  if (stage === 'result') return w.awaitingResult;
  if (stage === 'fighting' && state.round) return w.round(state.round, state.rounds);
  return w.rounds(state.rounds);
}
export function liveBoutNoteHTML(state) {
  const w = t();
  const stage = stageOf(state);
  const detail = stageDetail(state);
  return `<span class="live-bout-note is-${stage}"><span class="live-dot" aria-hidden="true"></span><strong>${esc(w.stages[stage][1])}</strong>${detail ? ` · ${esc(detail)}` : ''}</span>`;
}
// The short tag beside «Ahora» in the bar: the round, the break, or what it is waiting for.
function barTag(state) {
  const w = t();
  const stage = stageOf(state);
  const text = stage === 'fighting' ? (state.round ? w.round(state.round, state.rounds) : '') : stage === 'break' ? w.endOf(state.round, state.rounds) : w.stages[stage][2];
  return text ? ` <span class="live-round is-${stage}">${esc(text)}</span>` : '';
}

// The bar on Inicio during event day: what is on now and what comes next (never a result).
// Below this many open live pages the count is not shown («2 personas» says little).
const WATCHING_MIN = 5;
export function liveBarHTML(event, state, now = Date.now()) {
  if (!event || !state) return '';
  const w = t();
  const head = state.phase === 'live'
    ? `<span class="live-pill"><span class="live-dot" aria-hidden="true"></span>${w.live}</span>`
    : `<span class="live-pill is-today">${w.today}</span>`;
  const main = state.phase === 'live'
    ? `<p class="live-now"><span>${w.now}:</span> ${pair(state.current)}${barTag(state)}</p>${state.next ? `<p class="live-next"><span>${w.next}:</span> ${pair(state.next)}</p>` : ''}<p class="live-count">${esc(w.untilMain(state.untilHeadliner))}${event.liveWatching >= WATCHING_MIN ? ` · ${esc(w.watching(event.liveWatching))}` : ''}</p>`
    : `<p class="live-now"><span>${w.startsIn}</span> <strong>${esc(formatCountdown(state.startsIn))}</strong></p><p class="live-next"><span>${w.next}:</span> ${pair(state.next)}</p>`;
  return `<div class="live-bar-head">${head}<span class="live-event" translate="no">${esc(event.title)} · ${esc(event.subtitle)}</span></div>` +
    `<div class="live-bar-body">${main}</div>` +
    `<div class="live-bar-actions"><button type="button" class="button small" data-official-event="${esc(event.id)}" data-live-focus="1">${w.card} ›</button>` +
    (state.phase === 'live' ? `<a class="outline-button small" href="${esc(event.source)}" target="_blank" rel="noopener noreferrer">${w.tracker} ›</a>` : '') + '</div>';
}

// Start of each block in local time, with a countdown for the ones still to come.
export function blockScheduleHTML(event, now = Date.now()) {
  const w = t(), starts = blockStarts(event);
  const items = Object.entries(starts).sort((a, b) => a[1] - b[1]);
  if (!items.length) return '';
  return `<ul class="event-blocks" translate="no">${items.map(([section, start], i) => {
    const end = items[i + 1]?.[1] ?? Infinity;
    const status = now >= start && now < end ? `<em class="is-live">${w.inProgress}</em>` : now < start && start - now < 24 * 3600000 ? `<em>${esc(w.inTime(formatCountdown(start - now)))}</em>` : '';
    return `<li><span>${w.blocks[section]}</span><time datetime="${new Date(start).toISOString()}">${esc(time(start))}</time>${status}</li>`;
  }).join('')}</ul>`;
}

// «Dónde verla» and «Añadir al calendario» for an upcoming or live card.
export function eventToolsHTML(event, pageUrl, live = false) {
  const w = t(), lang = getLanguage();
  const list = broadcastersFor(visitorCountry());
  const watch = `<details class="event-tool"><summary>${w.watch}</summary><div class="event-tool-body">${list.length
    ? `<ul>${list.map(b => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" translate="no">${esc(b.name)} ›</a>${b.note ? ` <small>${esc(b.note[lang] || b.note.es)}</small>` : ''}</li>`).join('')}</ul><p class="data-note">${esc(w.reviewed(date(WATCH_CONSULTED)))}</p>`
    : `<p class="data-note">${esc(w.noTable)}</p>`}<a class="text-link" href="${esc(event.source)}" target="_blank" rel="noopener noreferrer">${w.official} ›</a></div></details>`;
  const item = calendarEvent(event, blockStarts(event), pageUrl);
  const calendar = `<details class="event-tool"><summary>${w.calendar}</summary><div class="event-tool-body"><a class="text-link" href="${esc(googleCalendarUrl(item))}" target="_blank" rel="noopener noreferrer">${w.google} ›</a>` +
    `<button type="button" class="text-link" data-ics-event="${esc(event.id)}">${w.ics}</button></div></details>`;
  // During the event, UFC's own live tracker (round, time, strikes) is one tap away.
  const tracker = live ? `<a class="event-tool event-tool-link" href="${esc(event.source)}" target="_blank" rel="noopener noreferrer">${w.tracker} ›</a>` : '';
  return `<div class="event-tools">${tracker}${watch}${calendar}</div>`;
}
