import { officialEvents } from './official-events.js';

export const eventsFeed = {
  events: officialEvents,
  source: 'UFC',
  sourceUrl: 'https://www.ufc.com',
  synchronizedAt: '2026-10-05T00:00:00Z',
  automatic: false,
  unavailable: false,
  year: new Date().getUTCFullYear(),
  // Goes up only when the published feed changes (or becomes unavailable), so callers can skip redraws.
  revision: 0,
};
let updating = false, lastText = null;

// Before 2021 UFC.com gave Fight Nights irregular addresses (ufc-fight-night-dublin-2015, the-ultimate-fighter-24-finale…):
// accepted for those finished cards only.
const OLDER_ID = /^(?:[a-z0-9]+(?:--?[a-z0-9]+){1,12}|(?:ufc)?(?:fox|fx|fuel|live)\d{1,2}|(?:ufn|uvs)\d{1,2}|ufcsweden)$/;   // …and fox10, ufcfuel1, uvs5 (cards named after their channel, 2010-2014).
const olderCard = event => (event.status || 'completed') === 'completed' && new Date(event.date).getUTCFullYear() < 2021;
export function validEvent(event, year) {
  return event && event.type === 'official' && ((Number.isInteger(event.number) && event.id === `ufc-${event.number}` && (!event.eventKind || event.eventKind === 'numbered')) || (event.number === null && event.eventKind === 'fight-night' && (/^ufc-fight-night-[a-z]+-\d{1,2}-\d{4}$/.test(event.id) || (olderCard(event) && OLDER_ID.test(event.id)))) || (event.number === null && event.eventKind === 'special' && event.id === 'ufc-freedom-250')) &&
    event.source === `https://www.ufc.com/event/${event.id}` &&
    ['title', 'subtitle', 'location', 'date', 'checkedAt'].every(k => typeof event[k] === 'string') &&
    Number.isFinite(Date.parse(event.date)) &&
    ['completed', 'announced', 'scheduled', 'live', 'cancelled', 'postponed'].includes(event.status || 'completed') &&
    ((event.status || 'completed') !== 'completed' || new Date(event.date).getUTCFullYear() === year) &&
    (event.poster == null || event.poster === `assets/images/events/${event.id}.jpg`) &&
    (event.posterAlt == null || typeof event.posterAlt === 'string') &&
    (event.bonusSource == null || /^https:\/\/en\.wikipedia\.org\/wiki\/[^\s"<>]+$/.test(event.bonusSource)) &&
    Array.isArray(event.bouts) && ((event.status || 'completed') !== 'completed' || event.bouts.length > 0) && event.bouts.length <= 30 &&
    event.bouts.every(b => b && ['red', 'blue', 'division', 'method', 'round', 'time'].every(k => typeof b[k] === 'string') && b.red && b.blue &&
      (b.winner === null || b.winner === b.red || b.winner === b.blue) &&
      (b.scheduledRounds == null || [3,5].includes(b.scheduledRounds)) &&
      (b.section == null || ['main', 'prelims', 'early-prelims'].includes(b.section)) &&
      (b.outcome == null || typeof b.outcome === 'string') &&
      (b.bonuses == null || (Array.isArray(b.bonuses) && b.bonuses.every(x => x && ['fight', 'performance', 'knockout', 'submission'].includes(x.award) && (x.fighter == null || x.fighter === b.red || x.fighter === b.blue)))));
}

export async function refreshEvents() {
  if (updating) return false;
  updating = true;
  let timer;
  try {
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(new URL('../data/ufc-events.json', import.meta.url), { cache:'no-cache', signal: controller.signal });
    if (!response.ok) throw new Error('Feed unavailable');
    const text = await response.text();
    if (text === lastText && !eventsFeed.unavailable) return true;   // Same file as last time: nothing to apply.
    const feed = JSON.parse(text);
    if (feed.schemaVersion !== 1 || !Number.isInteger(feed.year) || !Array.isArray(feed.events) || feed.events.length > 100 ||
        !['UFC', 'UFCalendar', 'Cito', 'Cito + UFCalendar'].includes(feed.source) ||
        feed.sourceUrl !== (feed.source.startsWith('Cito') ? 'https://citoapi.com/ufc-api/' : feed.source === 'UFCalendar' ? 'https://www.ufcalendar.com' : 'https://www.ufc.com') ||
        (feed.synchronizedAt !== null && (typeof feed.synchronizedAt !== 'string' || !Number.isFinite(Date.parse(feed.synchronizedAt)))) ||
        (feed.source !== 'UFC' && !feed.synchronizedAt)) throw new Error('Invalid feed');
    // Check each card on its own: one bad card is left out, never the whole calendar.
    const seen = new Set(), published = feed.events.length;
    feed.events = feed.events.filter(e => validEvent(e, feed.year) && !seen.has(e.id) && seen.add(e.id));
    if (published && !feed.events.length) throw new Error('No valid card');   // Every card bad: keep what was shown.
    // Keep inactive cards in the source archive, out of upcoming cards/Fight Lab.
    eventsFeed.events = feed.events.filter(e => !['cancelled', 'postponed'].includes(e.status));
    eventsFeed.year = feed.year;
    eventsFeed.source = feed.source;
    eventsFeed.sourceUrl = feed.sourceUrl;
    eventsFeed.synchronizedAt = feed.synchronizedAt || eventsFeed.synchronizedAt;
    eventsFeed.automatic = feed.source !== 'UFC' || Boolean(feed.scheduleVerification?.verifiedIds?.length);
    eventsFeed.unavailable = false;
    lastText = text;
    eventsFeed.revision++;
    return true;
  } catch {
    if (!eventsFeed.unavailable) eventsFeed.revision++;
    eventsFeed.unavailable = true;
    return false;
  } finally {
    clearTimeout(timer);
    updating = false;
  }
}

// Past seasons (assets/data/ufc-events-archive.json, written by scripts/import-history-year.py).
// Loaded only when a visitor picks a past season in Carteleras or opens a link to one of its cards.
export const archiveSeasons = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012, 2011, 2010, 2009, 2008, 2007, 2006, 2005];
const archivedById = new Map();
const archivedBySeason = new Map();
let archiveLoading = null;
export function loadEventArchive() {
  archiveLoading ??= fetch(new URL('../data/ufc-events-archive.json', import.meta.url), { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : null))
    .then(data => {
      if (data?.schemaVersion !== 1 || !data.seasons || typeof data.seasons !== 'object') throw new Error('Invalid archive');
      for (const [season, content] of Object.entries(data.seasons)) {
        const year = Number(season);
        const events = (Array.isArray(content?.events) ? content.events : []).filter(e => e?.status === 'completed' && validEvent(e, year));
        archivedBySeason.set(year, events.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)));
        for (const event of events) archivedById.set(event.id, event);
      }
      return true;
    })
    .catch(() => { archiveLoading = null; return false; });
  return archiveLoading;
}
export const archiveLoaded = () => archivedBySeason.size > 0;
export const archivedEvents = year => archivedBySeason.get(year) || [];
export const archivedEvent = id => archivedById.get(id) || null;
