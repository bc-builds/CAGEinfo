import { getLocale, getLanguage } from "./i18n.js";
export { keepOpen } from "./keep-open.js";
export const $ = (selector) => document.querySelector(selector);
export const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export const formatDate = (date) =>
  new Date(date).toLocaleDateString(getLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
export const formatTime = (date) =>
  new Date(date).toLocaleTimeString(getLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  });
export function countdown(date) {
  const milliseconds = Math.max(0, Date.parse(date) - Date.now());
  return {
    days: Math.floor(milliseconds / 86400000),
    hours: Math.floor(milliseconds / 3600000) % 24,
    minutes: Math.floor(milliseconds / 60000) % 60,
    seconds: Math.floor(milliseconds / 1000) % 60,
    ended: milliseconds === 0,
  };
}
export function localDatetime(date) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 16);
}
let timeout;
// Windows (<dialog> opened with showModal) live in the browser's top layer, above anything else on the page: a notice
// outside them would show behind an open window. A notice shown as a «manual» popover joins that layer in front of
// what is already there, and it is raised again each time a window opens (watchWindowsForNotices).
export function raiseNotice(element) {
  if (!element?.isConnected || typeof element.showPopover !== 'function') return;   // Older browsers: as before.
  if (!element.hasAttribute('popover')) element.setAttribute('popover', 'manual');
  try {
    if (element.matches(':popover-open')) element.hidePopover();
    element.showPopover();
  } catch { /* Not in the document or not a popover: it stays where it is. */ }
}
const NOTICES = '#toast.visible, .server-restart-notice, .offline-notice';
export function watchWindowsForNotices(root = document) {
  new MutationObserver(changes => {
    if (changes.some(change => change.target.tagName === 'DIALOG' && change.target.open)) root.querySelectorAll(NOTICES).forEach(raiseNotice);
  }).observe(root.documentElement || root, {subtree: true, attributes: true, attributeFilter: ['open']});
}

export function toast(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("visible");
  raiseNotice($("#toast"));
  clearTimeout(timeout);
  timeout = setTimeout(() => $("#toast").classList.remove("visible"), 3600);
}

// UFC publishes bout classes in English ("Women's Flyweight Title Bout"); show them in Spanish like the rest of the site.
const boutWeights = { 'light heavyweight': 'semipesado', heavyweight: 'pesado', middleweight: 'medio', welterweight: 'wélter',
  lightweight: 'ligero', featherweight: 'pluma', bantamweight: 'gallo', flyweight: 'mosca', strawweight: 'paja',
  catchweight: 'pactado', 'catch weight': 'pactado' };
export function boutDivisionLabel(value) {
  const text = String(value || '').trim();
  const lower = text.toLowerCase();
  const weight = Object.keys(boutWeights).find(name => lower.includes(name));
  if (!weight) return text;
  const women = /women/.test(lower) ? ' femenino' : '';
  const name = `peso ${boutWeights[weight]}${women}`;
  if (/title|interim/.test(lower)) return `${/interim/.test(lower) ? 'Título interino' : 'Título'} del ${name}`;
  return name[0].toUpperCase() + name.slice(1);
}

// The time of the round a bout ended at, as «1:27»: UFC.com writes «00:01:27», «01:27» or «:45» depending on the year.
export function clockLabel(value) {
  const text = String(value || '').trim(), parts = /^(?:0?0:)?(\d{0,2}):(\d{2})$/.exec(text);
  return parts ? `${Number(parts[1])}:${parts[2]}` : text;
}

// How a bout ended, in Spanish (the dictionaries give English and Catalan). UFC.com and the other sources write it in
// English and in many ways: «Decision - Unanimous», «DEC», «UD», «SUB»… An unknown method is shown as it comes.
export function methodLabel(value) {
  const text = String(value || '').trim(), lower = text.toLowerCase();
  if (!text) return '';
  if (/doctor/.test(lower)) return 'TKO por decisión médica';
  if (/^ko\b.*\btko\b/.test(lower)) return 'KO/TKO';
  if (/^t?ko$/.test(lower)) return text.toUpperCase();
  if (/^sub(mission)?$/.test(lower)) return 'Sumisión';
  if (/unanimous|^ud$/.test(lower)) return 'Decisión unánime';
  if (/majority|^md$/.test(lower)) return 'Decisión mayoritaria';
  if (/split|^sd$/.test(lower)) return 'Decisión dividida';
  if (/^dec(ision)?$/.test(lower)) return 'Decisión';
  if (/^dq$|disqualification/.test(lower)) return 'Descalificación';
  if (/could not continue/.test(lower)) return 'No pudo continuar';
  if (/overturned/.test(lower)) return 'Resultado anulado';
  if (/^no contest$/.test(lower)) return 'Sin resultado';
  return text;
}

// UFC.com writes places in English: venues as "Arena, City Country" ("T-Mobile Arena, Las Vegas United States")
// and birthplaces as "City, Country". Show them as "Arena, City, País" with the country in the visitor's language.
const placeAliases = { Myanmar: 'MM', Turkey: 'TR', 'Ivory Coast': 'CI', 'Hong Kong': 'HK', Macao: 'MO', Macau: 'MO', 'Bosnia &amp; Herzegovina': 'BA', 'Bosnia & Herzegovina': 'BA', 'Czech Republic': 'CZ' };
const homeNations = {
  England: { es: 'Inglaterra', ca: 'Anglaterra' }, Scotland: { es: 'Escocia', ca: 'Escòcia' },
  Wales: { es: 'Gales', ca: 'Gal·les' }, 'Northern Ireland': { es: 'Irlanda del Norte', ca: 'Irlanda del Nord' },
};
const plainRegions = { HK: 'Hong Kong', MO: 'Macao' };
const venueCities = { BG: 'Belgrade' };
let regionCodes = null;
function regionCode(name) {
  if (!regionCodes) {
    regionCodes = { ...placeAliases };
    try {
      const english = new Intl.DisplayNames(['en'], { type: 'region' });
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (const a of letters) for (const b of letters) {
        const label = english.of(a + b);
        if (label && label !== a + b && !(label in regionCodes)) regionCodes[label] = a + b;
      }
    } catch { /* Without Intl.DisplayNames the place stays as UFC wrote it. */ }
  }
  return regionCodes[name];
}
function countryName(name) {
  if (homeNations[name]) return homeNations[name][getLanguage()] || name;
  const code = regionCode(name);
  if (!code) return null;
  if (plainRegions[code]) return plainRegions[code];
  try { return new Intl.DisplayNames([getLocale()], { type: 'region' }).of(code) || name; } catch { return name; }
}
export function formatLocation(location) {
  const text = String(location || '').trim();
  const words = text.split(/\s+/);
  for (let size = Math.min(4, words.length); size >= 1; size--) {
    const name = words.slice(-size).join(' ').replace(/^,\s*/, '');
    const country = countryName(name);
    if (!country) continue;
    const parts = words.slice(0, -size).join(' ').split(',').map(part => part.trim()).filter(Boolean).map(part => venueCities[part] || part);
    return [...parts, country].join(', ');
  }
  return text;
}
