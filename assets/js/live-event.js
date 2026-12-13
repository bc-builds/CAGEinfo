// Live mode: on event day, which bout is on now and which is next, and when each block starts. It is built on the
// estimated windows of bout-schedule.js and the results as they arrive; it never reveals a winner (only who is
// fighting). Before the first block it counts down to it.
import { estimateBoutWindow } from './bout-schedule.js';

const minute = 60000, hour = 60 * minute;
export const SECTIONS = ['early-prelims', 'prelims', 'main'];

// Official start of each block when UFC publishes it, else the usual offsets before the main card.
export function blockStarts(event) {
  const main = Date.parse(event.date);
  if (!Number.isFinite(main)) return {};
  const schedule = event.sectionSchedule;
  const official = schedule?.eventDate === event.date && schedule?.source === event.source ? schedule.starts || {} : {};
  const present = new Set((event.bouts || []).map(b => b.section || 'main'));
  const starts = {};
  for (const [section, offset] of [['early-prelims', 4 * hour], ['prelims', 2 * hour], ['main', 0]]) {
    if (!present.has(section)) continue;
    const time = Date.parse(official[section]);
    starts[section] = Number.isFinite(time) && time <= main && time >= main - 12 * hour ? time : main - offset;
  }
  return starts;
}

// Bouts in the order they are fought: each block from its last listed bout to its first (headliner last).
export function runningOrder(event) {
  const active = b => !b._void && !['cancelled', 'canceled'].includes(b.status);
  return SECTIONS.flatMap(section => (event.bouts || []).filter(b => (b.section || 'main') === section && active(b)).reverse());
}

const finished = bout => Boolean(bout.winner || bout.outcome || bout.method);

// Rounds a bout is scheduled for: as published, else five for the headliner and title bouts; null when not confirmed
// (never guess three: a non-title co-main can be five), so the page shows «Asalto 2» without a total.
export function scheduledRounds(event, bout) {
  if ([3, 5].includes(bout?.scheduledRounds)) return bout.scheduledRounds;
  const main = (event.bouts || []).filter(b => (b.section || 'main') === 'main');
  return main[0] === bout || /title/i.test(bout?.division || '') ? 5 : null;
}

// The live state of an event at «now», or null outside event day (three hours before the first block until the
// results are in, seven hours after the main card at most).
export function liveState(event, now = Date.now()) {
  if (!event || event.type !== 'official' || event.status === 'completed' || ['cancelled', 'postponed'].includes(event.status)) return null;
  const starts = blockStarts(event);
  const first = Math.min(...Object.values(starts));
  const main = Date.parse(event.date);
  if (!Number.isFinite(first) || now < first - 3 * hour || now > main + 7 * hour) return null;
  const order = runningOrder(event);
  // Bouts are fought one after another: one with a result means every earlier one is over too (even unmarked).
  const lastDone = order.map(finished).lastIndexOf(true);
  const pending = order.slice(lastDone + 1).filter(b => !finished(b));
  if (!order.length || !pending.length) return null;
  if (now < first) return {phase: 'before', starts, startsIn: first - now, current: null, next: pending[0], remaining: pending.length, order};
  // On now: the bout the robot sees being fought on UFC.com, if any. Otherwise the first bout without a result: a
  // bout is not over until its result is given (the decision can take minutes after the last round). Only if that
  // bout is an hour past its estimated start (results have stopped arriving) do the estimated times move it on.
  const same = (a, b) => [a.red, a.blue].map(n => String(n).toLowerCase()).sort().join('|') === [b.red, b.blue].map(n => String(n).toLowerCase()).sort().join('|');
  const seen = event.liveNow && pending.find(b => same(b, event.liveNow));
  const estimate = b => { const w = estimateBoutWindow(event, b); return w ? Date.parse(w.estimate) : NaN; };
  const stalled = now - estimate(pending[0]) > hour;
  const byTime = stalled ? pending.filter(b => estimate(b) <= now).pop() : null;
  const current = seen || (byTime && order.indexOf(byTime) > order.indexOf(pending[0]) ? byTime : pending[0]);
  const round = seen && /^[1-5]$/.test(event.liveNow.round || '') ? Number(event.liveNow.round) : null;
  const rounds = round > 3 ? 5 : scheduledRounds(event, current);
  // Where the bout on now stands: unknown (no robot reports it), not started yet (the robot does not see it live on UFC.com), being fought, between
  // rounds (the clock at 5:00 with rounds left) or over and awaiting its result (5:00 in the last round, or UFC.com no
  // longer shows it live while its result has not arrived).
  const clock = seen ? String(event.liveNow.time || '') : '';
  const stage = !seen ? (event.liveNow?.tracking ? 'waiting' : 'unknown') : clock === '0:00' && (!round || round === 1) ? 'waiting' : event.liveNow.ended ? 'result' : clock === '5:00' && round && round >= (rounds || 3) ? 'decision'
    : clock === '5:00' && round ? 'break' : 'fighting';
  const next = pending[pending.indexOf(current) + 1] || null;
  const headliner = order[order.length - 1];
  return {phase: 'live', starts, current, next, order, remaining: pending.length, seen: Boolean(seen), round, rounds, stage,
    untilHeadliner: Math.max(0, order.indexOf(headliner) - order.indexOf(current))};
}

// The event the live bar follows: the official card whose live window contains now (the earliest if two overlap).
export function liveEvent(events, now = Date.now()) {
  return events.filter(e => liveState(e, now)).sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0] || null;
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.round(ms / minute));
  const h = Math.floor(total / 60), m = total % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
