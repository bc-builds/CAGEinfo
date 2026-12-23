import { escapeHTML } from './utils.js';

// England, Scotland and Wales have no ISO country code: their names are given here.
const special = {
  EN: {es: 'Inglaterra', en: 'England', ca: 'Anglaterra'},
  SC: {es: 'Escocia', en: 'Scotland', ca: 'Escòcia'},
  WL: {es: 'Gales', en: 'Wales', ca: 'Gal·les'},
};
special.SF = special.SC;   // UFC.com writes Scotland «SF» on some profiles.
export function countryLabel(fighter, locale = 'es') {
  if (!fighter.country || !fighter.code) return '';
  // Before the source check: some profiles keep the English name («England») without a source.
  if (special[fighter.code]) return special[fighter.code][String(locale).slice(0, 2)] || fighter.country;
  // The light profiles of past fighters carry no source: the code is enough. Two nationalities («ES · GE») keep their text.
  try {
    return new Intl.DisplayNames([locale], {type: 'region', fallback: 'none'}).of(fighter.code) || fighter.country;
  } catch {
    return fighter.country;
  }
}

export function countryBadge(fighter, locale = 'es') {
  const label = countryLabel(fighter, locale);
  if (!label) return '';
  return `<span class="portrait-number" title="${escapeHTML(label)}" aria-label="${escapeHTML(label)}">${escapeHTML(fighter.code)}</span>`;
}

// Flags as small images (assets/images/flags/, 48×36 WebP made from the MIT «flag-icons» set; see its LICENSE there):
// flag emoji do not show in Chrome on Windows. UFC.com marks Scotland «SF» on some fighters. Two nationalities
// («ES · GE») give both flags; a country without an image gives none rather than a broken picture.
const FLAGS = new Set('ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cp cr cu cv cw cx cy cz de dg dj dk dm do dz ec ee eg eh en er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu ic id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pc pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug um un us uy uz va vc ve vg vi vn vu wf wl ws xk ye yt za zm zw'.split(' '));
const FLAG_ALIASES = {SF: 'sc'};
export function flagCodes(fighter) {
  return String(fighter?.code || '').toUpperCase().split(/\s*·\s*/)
    .map(code => FLAG_ALIASES[code] || code.toLowerCase()).filter(code => FLAGS.has(code));
}
export function countryFlag(fighter) {
  return flagCodes(fighter).map(code => `<img class="country-flag" src="assets/images/flags/${code}.webp" alt="" width="24" height="18" loading="lazy" decoding="async">`).join('');
}
