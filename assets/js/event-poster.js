// «Cartel CageInfo»: for a finished card UFC.com never illustrated (most Fight Nights of 2015–2018), a poster drawn by
// the page itself — the official UFC photos of its two headliners face to face, with the card's name, date and venue.
// It says it is CageInfo's own, never an official poster. Nothing is downloaded beyond the fighters' usual photos.
import { escapeHTML as esc } from './utils.js';
import { getLocale } from './i18n.js';
import { directoryFighterByName } from './fighter-directory.js';
import { cutoutPhoto, hasCutout } from './photo-thumb.js';

const photo = name => cutoutPhoto(directoryFighterByName(name));
// Whose photos the poster shows.
export function posterCredit(event) {
  const pair = [event.bouts[0].red, event.bouts[0].blue].map(directoryFighterByName).filter(cutoutPhoto);
  const espn = pair.filter(f => hasCutout(f) || f.photoCredit === 'ESPN').length;
  return `CARTEL CAGEINFO${pair.length ? ` · FOTOS: ${!espn ? 'UFC' : espn === pair.length ? 'ESPN' : 'UFC / ESPN'}` : ''}`;
}

// The poster's HTML, or '' when the card has no main event to show.
export function generatedPoster(event, { featured = false } = {}) {
  const main = event?.bouts?.[0];
  if (!main?.red || !main?.blue) return '';
  const side = (name, corner) => {
    const src = photo(name);
    return `<div class="generated-poster-fighter is-${corner}">${src ? `<img src="${esc(src)}" alt="" loading="${featured ? 'eager' : 'lazy'}" decoding="async">` : '<svg class="generated-poster-silhouette" viewBox="90 150 280 390" aria-hidden="true"><circle cx="230" cy="220" r="70"/><path d="M90 540v-90c0-100 280-100 280 0v90Z"/></svg>'}
</div>`;
  };
  const date = new Date(event.date).toLocaleDateString(getLocale(), {day: 'numeric', month: 'long', year: 'numeric'});
  return `<div class="generated-poster" role="img" aria-label="${esc(`${event.title}: ${main.red} vs ${main.blue}, ${date}`)}">
    <p class="generated-poster-title" translate="no">${esc(event.title)}</p>
    ${side(main.red, 'red')}<span class="generated-poster-vs" aria-hidden="true">VS</span>${side(main.blue, 'blue')}
    <strong class="generated-poster-name is-red" translate="no">${esc(main.red)}</strong><span></span><strong class="generated-poster-name is-blue" translate="no">${esc(main.blue)}</strong>
  </div>`;
}
