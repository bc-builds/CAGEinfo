import { escapeHTML as esc } from './utils.js';
import { getLocale } from './i18n.js';

// Creating an Intl.DateTimeFormat is slow; every bout of every card reuses the same few.
const formatOptions = {
  time: {hour:'2-digit', minute:'2-digit', hourCycle:'h23'},
  'time-offset': {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZoneName:'shortOffset'},
  day: {day:'numeric', month:'short'},
  date: {year:'numeric', month:'2-digit', day:'2-digit'},
};
const formatters = new Map();
function formatter(locale, kind) {
  const key = `${locale}|${kind}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, formatOptions[kind]));
  return formatters.get(key);
}

const minute = 60000;
// Minutes from the start of one bout to the next. A 3-round bout lasts about 11 min and a 5-round one 18 (546 results,
// 2025–2026); the main card adds the longest walkouts, introductions and breaks: at UFC 335 (13 December 2026) 26 to
// 30 min between the end of one bout and the start of the next, and 10 min before its first bout.
const SLOTS = {main: {3: 40, 5: 50}, prelims: {3: 30, 5: 50}, 'early-prelims': {3: 30, 5: 50}};
const MAIN_INTRO = 10;
export const scheduleExplanation = 'Horas por pelea orientativas, no oficiales: las marcadas con «~» son aproximadas y empiezan al acabar el combate anterior. Usamos el inicio oficial de cada bloque cuando está disponible; si falta, estimamos preliminares 2 h antes y previas 4 h antes de la principal. En la cartelera estelar contamos 10 min de presentación y 40 min por combate de 3 asaltos (50 si es a 5), con entradas, presentaciones y decisiones; en las preliminares, 30 min por combate, ajustados al bloque. Durante la velada, si va con retraso, movemos las horas de los combates que quedan según la hora real del combate en curso. Pueden cambiar por duración, pausas o cambios de cartelera.';

// Cards are stored top-to-bottom (headliner first), but fought bottom-to-top
// within each section. Elapsed time in bout.time is a RESULT, never a start.
export function estimateBoutWindow(event, bout) {
  if (!['announced', 'scheduled', 'live'].includes(event.status)) return null;
  const mainStart = Date.parse(event.date);
  if (!Number.isFinite(mainStart) || !Array.isArray(event.bouts)) return null;
  // An unclassified, partially announced list does not establish running order.
  if (!event.bouts.length || event.bouts.some(b => !['main', 'prelims', 'early-prelims'].includes(b.section))) return null;
  const section = bout.section;
  const active = b => !b._void && !['cancelled','canceled'].includes(b.status);
  const peers = event.bouts.filter(b => b.section === section && active(b));
  const index = peers.indexOf(bout);
  if (index < 0) return null;
  const offset = {main: 0, prelims: -120, 'early-prelims': -240}[section];
  const schedule = event.sectionSchedule;
  const times = schedule?.eventDate === event.date && schedule?.source === event.source ? schedule.starts : {};
  const officialStart = Date.parse(times?.[section]);
  const start = Number.isFinite(officialStart) && officialStart <= mainStart && officialStart >= mainStart - 12 * 60 * minute ? officialStart : mainStart + offset * minute;
  const nextSection = section === 'early-prelims' ? 'prelims' : 'main';
  const officialEnd = Date.parse(times?.[nextSection]);
  const end = Number.isFinite(officialEnd) && officialEnd > start && officialEnd <= mainStart ? officialEnd : section === 'early-prelims' ? mainStart - 120 * minute : mainStart;
  const duration = (end - start) / minute;
  const plannedMinutes = b => SLOTS[section][b.scheduledRounds === 5 ? 5 : 3];
  const preceding = peers.slice(index + 1); // Earlier fights in running order.
  const scale = section === 'main' ? 1 : Math.min(1, Math.max(0, duration) / peers.reduce((sum,b) => sum + plannedMinutes(b),0));
  const minutes = (section === 'main' ? MAIN_INTRO : 0) + preceding.reduce((sum,b) => sum + plannedMinutes(b),0) * scale;
  const roundFive = value => Math.round(value / (5 * minute)) * 5 * minute;
  const center = roundFive(start + minutes * minute);
  const tolerance = (preceding.length >= 3 ? 15 : 10) + (preceding.some(b => b.scheduledRounds === 5) ? 5 : 0);
  const low = preceding.length ? Math.max(start, center - tolerance * minute) : center;
  const latest = center + (preceding.length ? tolerance : 10) * minute;
  const high = section === 'main' ? latest : Math.min(end, latest);
  return {start:new Date(roundFive(low)).toISOString(), end:new Date(roundFive(high)).toISOString(), estimate:new Date(center).toISOString()};
}

// Live correction during the card: how late it runs, from the bout on now. A bout the robot sees being fought started
// «elapsed» minutes ago (rounds of 5 min plus 1-min breaks); one not started yet cannot start before now. The bouts
// from that one on move by the delay (never earlier than planned unless the real start says so).
const finished = b => Boolean(b.winner || b.outcome || b.method);
const plainName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const sameName = (a, b) => { const x = plainName(a), y = plainName(b); return Boolean(x && y && (x === y || x.endsWith(y) || y.endsWith(x))); };
const runningOrder = event => ['early-prelims', 'prelims', 'main'].flatMap(section =>
  event.bouts.filter(b => b.section === section && !b._void && !['cancelled', 'canceled'].includes(b.status)).reverse());
export function liveDelay(event, now = Date.now()) {
  const mainStart = Date.parse(event?.date);
  if (!Number.isFinite(mainStart) || !Array.isArray(event.bouts) || !['scheduled', 'live'].includes(event.status)) return null;
  const order = runningOrder(event);
  const first = order.length ? Date.parse(estimateBoutWindow(event, order[0])?.estimate) : NaN;
  // Only on the card's day: from its first bout to seven hours after the main card.
  if (!Number.isFinite(first) || now < first || now > mainStart + 7 * 60 * minute) return null;
  const pending = order.filter(b => !finished(b));
  const live = event.liveNow;
  const seen = live && pending.find(b => (sameName(b.red, live.red) && sameName(b.blue, live.blue)) || (sameName(b.red, live.blue) && sameName(b.blue, live.red)));
  const anchor = seen || pending[0];
  const planned = anchor && Date.parse(estimateBoutWindow(event, anchor)?.estimate);
  if (!Number.isFinite(planned)) return null;
  const round = /^[1-5]$/.test(String(live?.round || '')) ? Number(live.round) : 1;
  const clock = /^(\d{1,2}):(\d{2})$/.exec(String(live?.time || ''));
  const elapsed = seen && clock ? (round - 1) * 6 + Number(clock[1]) + Number(clock[2]) / 60 : 0;
  const delay = elapsed > 0 ? now - elapsed * minute - planned : Math.max(0, now - planned);
  return Math.abs(delay) < minute ? null : {delay, from: order.indexOf(anchor), order};
}

// Keep the central estimate available to existing consumers and tests.
export function estimateBoutStart(event, bout) {
  return estimateBoutWindow(event,bout)?.estimate || null;
}

export function renderBoutTime(event, bout, now = Date.now()) {
  if (!['announced', 'scheduled', 'live'].includes(event.status)) return '';
  let window = estimateBoutWindow(event, bout);
  const late = window && liveDelay(event, now);
  if (late && late.order.indexOf(bout) >= late.from) {
    const move = value => new Date(Math.round((Date.parse(value) + late.delay) / (5 * minute)) * 5 * minute).toISOString();
    window = {start: move(window.start), end: move(window.end), estimate: move(window.estimate)};
  }
  const lang = getLocale().slice(0, 2);
  const labels = {
    es: ['Franja estimada', 'hora local', 'Horario por confirmar'],
    en: ['Estimated window', 'local time', 'Time to be confirmed'],
    ca: ['Franja estimada', 'hora local', 'Horari per confirmar'],
  }[lang] || ['Franja estimada', 'hora local', 'Horario por confirmar'];
  if (!window) return `<p class="bout-estimate" translate="no">${labels[2]}</p>`;
  const from = new Date(window.start), to = new Date(window.end);
  const crossesClockChange = from.getTimezoneOffset() !== to.getTimezoneOffset();
  const time = value => formatter(getLocale(), crossesClockChange ? 'time-offset' : 'time').format(value);
  const day = value => formatter(getLocale(), 'day').format(value);
  const sameDay = formatter('en-CA', 'date').format(from) === formatter('en-CA', 'date').format(to);
  const first = sameDay ? time(from) : `${time(from)} · ${day(from)}`;
  const last = `${time(to)} · ${day(to)}`;
  return `<p class="bout-estimate" translate="no"><span>${labels[0]}</span> <time datetime="${esc(window.start)}">~${esc(first)}</time> – <time datetime="${esc(window.end)}">~${esc(last)}</time> <small>${labels[1]}</small></p>`;
}
