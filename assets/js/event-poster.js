// «Cartel CageInfo»: for a finished card UFC.com never illustrated (most Fight Nights of 2015–2018), a poster drawn by
// the page itself — the official UFC photos of its two headliners face to face, with the card's name, date and venue.
// It says it is CageInfo's own, never an official poster. Nothing is downloaded beyond the fighters' usual photos.
import { escapeHTML as esc } from './utils.js';
import { getLocale } from './i18n.js';
import { directoryFighterByName } from './fighter-directory.js';

const PLACEHOLDER = 'assets/images/fighter-placeholder.svg';
const photo = name => {
  const image = directoryFighterByName(name)?.image;
  return image && image !== PLACEHOLDER ? image : null;
};

// The poster's HTML, or '' when the card has no main event to show.
export function generatedPoster(event, { featured = false } = {}) {
  const main = event?.bouts?.[0];
  if (!main?.red || !main?.blue) return '';
  const side = (name, corner) => {
    const src = photo(name);
    return `<div class="generated-poster-fighter is-${corner}">${src ? `<img src="${esc(src)}" alt="" loading="${featured ? 'eager' : 'lazy'}" decoding="async">` : '<span class="generated-poster-silhouette" aria-hidden="true"></span>'}
</div>`;
  };
  const date = new Date(event.date).toLocaleDateString(getLocale(), {day: 'numeric', month: 'long', year: 'numeric'});
  return `<div class="generated-poster" role="img" aria-label="${esc(`${event.title}: ${main.red} vs ${main.blue}, ${date}`)}">
    <p class="generated-poster-title" translate="no">${esc(event.title)}</p>
    ${side(main.red, 'red')}<span class="generated-poster-vs" aria-hidden="true">VS</span>${side(main.blue, 'blue')}
    <strong class="generated-poster-name is-red" translate="no">${esc(main.red)}</strong><span></span><strong class="generated-poster-name is-blue" translate="no">${esc(main.blue)}</strong>
  </div>`;
}

// The legends' official photos are often wide pictures: they fill their half instead of leaving a small strip.
if (typeof document !== 'undefined') document.addEventListener('load', ({ target: img }) => {
  if (img.tagName === 'IMG' && img.naturalWidth > img.naturalHeight * 1.1 && img.closest('.generated-poster-fighter')) img.classList.add('is-wide');
}, true);
