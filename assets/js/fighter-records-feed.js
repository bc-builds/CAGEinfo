import { directoryFighters, hasPendingDetails, detailsListeners } from './fighter-directory.js';
import { fighterInfo } from './fighter-info-data.js';

const statKeys = new Set(['strikesLanded', 'strikesAbsorbed', 'takedownAverage', 'submissionAverage',
  'strikingDefense', 'takedownDefense', 'knockdownAverage', 'strikingAccuracy', 'takedownAccuracy',
  'koWins', 'submissionWins', 'firstRoundFinishes']);
const percentages = new Set(['strikingDefense', 'takedownDefense', 'strikingAccuracy', 'takedownAccuracy']);
// UFC Stats fills core statistics only when the official UFC profile omits them.
const ufcStatsProfile = /^http:\/\/ufcstats\.com\/fighter-details\/[a-f0-9]{16}$/;
function validStats(entry, fighter) {
  if (entry.info === undefined) return true;
  const info = entry.info;
  return info && typeof info === 'object' && !Array.isArray(info) &&
    (info.statisticsSource === fighter.source || ufcStatsProfile.test(info.statisticsSource)) && /^\d{4}-\d{2}-\d{2}$/.test(info.statisticsConsulted) &&
    ['strikesLanded', 'strikesAbsorbed', 'takedownAverage', 'submissionAverage'].every(key => Number.isFinite(info[key])) &&
    Object.entries(info).every(([key, value]) => ['statisticsSource', 'statisticsConsulted'].includes(key) ||
      (statKeys.has(key) && typeof value === 'number' && Number.isFinite(value) && value >= 0 && (!percentages.has(key) || value <= 100)));
}

const byId = new Map(directoryFighters.map(fighter => [fighter.id, fighter]));
export const validRecordEntry = (id, entry) => byId.has(id) && entry?.source === 'UFC' &&
  /^\d{1,3}-\d{1,3}-\d{1,3}$/.test(entry.record) && (hasPendingDetails(byId.get(id)) || validStats(entry, byId.get(id))) && Number.isFinite(Date.parse(entry.updatedAt));
// Fighters who left the UFC: ESPN's record, while UFC.com's is still the one it was compared with
// (scripts/sync-second-records.py). When UFC.com changes it, the official one is shown again.
export const validSecondRecord = (id, entry) => byId.has(id) && [entry?.record, entry?.official].every(r => /^\d{1,3}-\d{1,3}-\d{1,3}$/.test(r)) &&
  /^\d{1,9}$/.test(entry.athlete) && (entry.ko === undefined && entry.sub === undefined ||
  [entry.ko, entry.sub].every(n => Number.isInteger(n) && n >= 0) && entry.ko + entry.sub <= parseInt(entry.record, 10));
const read = async name => {
  try {
    const response = await fetch(new URL(`../data/${name}`, import.meta.url), { cache:'no-cache' });
    return response.ok ? await response.text() : null;
  } catch { return null; }
};
const parse = (text, source) => {
  try {
    const feed = JSON.parse(text);
    return feed.schemaVersion === 1 && feed.source === source && feed.records && typeof feed.records === 'object' && !Array.isArray(feed.records) ? feed : null;
  } catch { return null; }
};
const texts = {}, feeds = {};
const replaced = new Map();   // What each fighter had before ESPN's record.
function applyRecords() {
  for (const [id, before] of replaced) {
    Object.assign(byId.get(id), before.fighter);
    if (before.info) Object.assign(before.info, before.wins);
  }
  replaced.clear();
  // Each profile is checked on its own: one invalid entry is left out, never the whole file (a single profile with
  // an outdated statistics address once kept every official record off the site).
  const updates = Object.entries(feeds.official?.records || {}).filter(([id, entry]) => validRecordEntry(id, entry));
  for (const [id, entry] of updates) {
    const fighter = byId.get(id);
    fighter.record = entry.record;
    fighter.recordSource = 'UFC.com';
    fighter.recordConsultedAt = entry.updatedAt;
    if (entry.info && !hasPendingDetails(fighter)) {
      const info = fighter.info || fighterInfo[id] || {};
      Object.assign(info, entry.info);
      fighter.info = info;
      if (fighterInfo[id]) Object.assign(fighterInfo[id], entry.info);
    }
  }
  for (const [id, entry] of Object.entries(feeds.second?.records || {})) {
    const fighter = byId.get(id);
    if (!validSecondRecord(id, entry) || fighter.record !== entry.official) continue;
    const { record, recordSource, recordSourceUrl, recordConsultedAt, recordCheckedOn } = fighter;
    const espnPage = `https://www.espn.com/mma/fighter/_/id/${entry.athlete}`;
    const before = { fighter: { record, recordSource, recordSourceUrl, recordConsultedAt, recordCheckedOn } };
    replaced.set(id, before);
    // The same record in both: UFC.com's stays, and only the wins by method it does not publish are filled in.
    if (entry.record !== entry.official) Object.assign(fighter, { record: entry.record, recordSource: 'ESPN', recordSourceUrl: espnPage,
      recordConsultedAt: undefined, recordCheckedOn: feeds.second.checkedAt });
    // Wins by knockout and submission from the same source, once the complete profile is here.
    if (entry.ko === undefined || !fighter.info || hasPendingDetails(fighter)) continue;
    const { koWins, submissionWins, winsSource } = fighter.info;
    Object.assign(before, { info: fighter.info, wins: { koWins, submissionWins, winsSource } });
    Object.assign(fighter.info, { koWins: entry.ko, submissionWins: entry.sub, winsSource: espnPage });
  }
  return updates.length + replaced.size > 0;
}
detailsListeners.push(applyRecords);
export async function refreshFighterRecords() {
  const [official, second] = await Promise.all([read('fighter-records.json'), read('second-records.json')]);
  let changed = false;
  for (const [key, text, source] of [['official', official, 'UFC'], ['second', second, 'ESPN']]) {
    const feed = text && text !== texts[key] ? parse(text, source) : null;   // Unchanged since the last check: nothing to redraw.
    if (!feed) continue;
    texts[key] = text;
    feeds[key] = feed;
    changed = true;
  }
  return changed && applyRecords();
}
