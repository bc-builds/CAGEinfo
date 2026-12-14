// Older fights (2018–2020) of the fighters on CageInfo, kept only to show their full-fight videos
// (assets/data/video-bouts.json, written by scripts/import-video-bouts.py), with the results UFC.com publishes. They
// never appear in Carteleras: they load the first time a profile's «Historial» or «Vídeos» tab or Mi esquina's
// videos are shown.
let events = null, loading = null;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;   // ufc-245, ufc-fight-night-phoenix-2019, tuf-28-finale-2018…
const validBout = b => b && typeof b.red === 'string' && typeof b.blue === 'string' && b.red && b.blue && b.red !== b.blue;
export function validVideoBoutEvent(e) {
  return Boolean(e && SLUG.test(e.id || '') && typeof e.title === 'string' && Number.isFinite(Date.parse(e.date)) &&
    Array.isArray(e.bouts) && e.bouts.length > 0 && e.bouts.every(validBout));
}
export function loadVideoBouts() {
  loading ??= fetch(new URL('../data/video-bouts.json', import.meta.url), { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : null))
    .then(data => {
      if (data?.schemaVersion !== 1 || !Array.isArray(data.events)) throw new Error('Invalid video bouts');
      events = data.events.filter(validVideoBoutEvent).map(e => ({
        id: e.id, title: e.title, number: e.number ?? null, date: e.date, type: 'official', status: 'completed', videoOnly: true,
        // The result when UFC.com publishes it (older imports have none): shown in the profile's history.
        bouts: e.bouts.map(b => ({red: b.red, blue: b.blue, round: b.round || '', time: b.time || '',
          winner: [b.red, b.blue].includes(b.winner) ? b.winner : null, outcome: typeof b.outcome === 'string' ? b.outcome : null,
          method: typeof b.method === 'string' ? b.method : ''})),
      }));
      return true;
    })
    // Without the file the page simply shows the videos of the cards it has (and does not ask again).
    .catch(() => { events ??= []; return false; });
  return loading;
}
export const videoBoutsLoaded = () => events !== null;
export const videoOnlyEvents = () => events || [];
export const videoOnlyEvent = id => (events || []).find(e => e.id === id) || null;
