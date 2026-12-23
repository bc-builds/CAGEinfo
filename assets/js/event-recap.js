// «Resumen de la velada»: on the home page for a few days after a card, its results in one block — how the fights
// ended, the main event, the upsets the community did not see coming and how many winners it called. The community
// figures come from the Pick'em (server: only bouts with at least 5 picks). Spoiler-free mode hides it all behind
// one «Mostrar» button, like any other result.
import { escapeHTML as esc, methodLabel, clockLabel } from './utils.js';
import { getLanguage, getLocale } from './i18n.js';
import { pickKey } from './pickem-model.js';
import { methodKind } from './stats.js';

export const RECAP_DAYS = 6;        // Shown until six days after the card.
export const UPSET_SHARE = 35;      // An upset: the winner had less than this share of the community's picks.

const decided = bout => bout && (bout.winner === bout.red || bout.winner === bout.blue);

// The latest finished card of the last RECAP_DAYS days with at least one result, or null.
export function recapEvent(events = [], now = Date.now()) {
  return events
    .filter(e => e.type === 'official' && e.status === 'completed' && now - Date.parse(e.date) <= RECAP_DAYS * 86400000
      && now >= Date.parse(e.date) && (e.bouts || []).some(decided))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0] || null;
}

// Upsets and the community's hits, from its share per bout ({red: % for the red corner, total}).
export function communityRead(event, community = {}) {
  const read = {called: 0, judged: 0, upsets: []};
  for (const bout of event.bouts || []) {
    const share = community?.[pickKey(bout)];
    if (!decided(bout) || !share || !Number.isFinite(share.red) || share.red === 50) continue;
    const winnerShare = bout.winner === bout.red ? share.red : 100 - share.red;
    read.judged++;
    if (winnerShare > 50) read.called++;
    if (winnerShare < UPSET_SHARE) read.upsets.push({bout, share: winnerShare, total: share.total});
  }
  read.upsets.sort((a, b) => a.share - b.share);
  return read;
}

export function recapFigures(event) {
  const bouts = (event.bouts || []).filter(decided);
  const count = kind => bouts.filter(b => methodKind(b.method) === kind).length;
  return {bouts: bouts.length, ko: count('ko'), sub: count('sub'), dec: count('dec'),
    firstRound: bouts.filter(b => methodKind(b.method) !== 'dec' && String(b.round) === '1').length};
}

const words = {
  es: {eyebrow: 'RESUMEN DE LA VELADA', figures: ['Combates', 'KO / TKO', 'Sumisiones', 'Decisiones', 'En el primer asalto'],
    main: 'Combate estelar', beat: 'vence a', round: n => `asalto ${n}`, upsets: 'Sorpresas',
    upset: (n, total) => `Solo el ${n} % de la comunidad lo vio venir (${total} pronósticos).`,
    noUpsets: 'Sin sorpresas: la comunidad acertó a todos los ganadores que eligió con claridad.',
    called: (a, b) => `La comunidad del Pick’em acertó ${a} de ${b} ganadores.`, results: 'Cartelera principal', more: 'Ver todos los resultados',
    hidden: 'Resultados ocultos por el modo sin spoilers.', show: 'Mostrar el resumen'},
  en: {eyebrow: 'FIGHT NIGHT RECAP', figures: ['Fights', 'KO / TKO', 'Submissions', 'Decisions', 'In round one'],
    main: 'Main event', beat: 'beats', round: n => `round ${n}`, upsets: 'Upsets',
    upset: (n, total) => `Only ${n}% of the community saw it coming (${total} picks).`,
    noUpsets: 'No upsets: the community called every winner it clearly picked.',
    called: (a, b) => `The Pick’em community called ${a} of ${b} winners.`, results: 'Main card', more: 'See all results',
    hidden: 'Results hidden by spoiler-free mode.', show: 'Show the recap'},
  ca: {eyebrow: 'RESUM DE LA VETLLADA', figures: ['Combats', 'KO / TKO', 'Submissions', 'Decisions', 'Al primer assalt'],
    main: 'Combat estel·lar', beat: 'guanya a', round: n => `assalt ${n}`, upsets: 'Sorpreses',
    upset: (n, total) => `Només el ${n} % de la comunitat ho va veure venir (${total} pronòstics).`,
    noUpsets: 'Sense sorpreses: la comunitat va encertar tots els guanyadors que va triar clarament.',
    called: (a, b) => `La comunitat del Pick’em va encertar ${a} de ${b} guanyadors.`, results: 'Cartellera principal', more: 'Mostra tots els resultats',
    hidden: 'Resultats amagats pel mode sense spoilers.', show: 'Mostra el resum'},
};
const text = () => words[getLanguage()] || words.es;

const loser = bout => (bout.winner === bout.red ? bout.blue : bout.red);
function resultLine(bout) {
  const t = text(), how = [methodLabel(bout.method), bout.round ? t.round(bout.round) : '', clockLabel(bout.time)].filter(Boolean).join(' · ');
  if (!decided(bout)) return `<li><span translate="no">${esc(bout.red)} – ${esc(bout.blue)}</span><small>${esc(bout.outcome || methodLabel(bout.method) || '')}</small></li>`;
  return `<li><span><strong translate="no">${esc(bout.winner)}</strong> ${t.beat} <span translate="no">${esc(loser(bout))}</span></span><small>${esc(how)}</small></li>`;
}

// The block's HTML ('' when there is no card to sum up). `hidden`: spoiler-free mode has not revealed it yet.
export function eventRecap(event, community = null, { hidden = false, key = '' } = {}) {
  if (!event) return '';
  const t = text();
  const date = new Date(event.date).toLocaleDateString(getLocale(), {day: 'numeric', month: 'long'});
  const head = `<p class="eyebrow"><span>${t.eyebrow}</span> · <span translate="no">${esc(event.title)}</span> · <span translate="no">${esc(date)}</span></p>`;
  if (hidden) {
    return `<section class="home-block event-recap panel" data-result-key="${esc(key)}">${head}<p class="event-recap-hidden">${t.hidden} <button class="text-link" data-reveal-result="${esc(key)}">${t.show}</button></p></section>`;
  }
  const f = recapFigures(event), read = communityRead(event, community || {});
  const main = decided(event.bouts?.[0]) ? event.bouts[0] : null;   // The first bout on the card is its main event.
  const cells = [f.bouts, f.ko, f.sub, f.dec, f.firstRound].map((value, i) =>
    `<div><dt>${t.figures[i]}</dt><dd translate="no">${Number(value).toLocaleString(getLocale())}</dd></div>`).join('');
  const upsets = read.judged
    ? `<div class="event-recap-upsets"><h3>${t.upsets}</h3>${read.upsets.length ? `<ul>${read.upsets.slice(0, 3).map(u =>
        `<li><strong translate="no">${esc(u.bout.winner)}</strong> ${t.beat} <span translate="no">${esc(loser(u.bout))}</span><small>${t.upset(u.share, u.total)}</small></li>`).join('')}</ul>`
        : `<p>${t.noUpsets}</p>`}<p class="data-note">${t.called(read.called, read.judged)}</p></div>` : '';
  const card = (event.bouts || []).filter(b => b.section === 'main').slice(0, 6);
  return `<section class="home-block event-recap panel">${head}
    ${main ? `<p class="event-recap-main"><span>${t.main}:</span> <strong translate="no">${esc(main.winner)}</strong> ${t.beat} <span translate="no">${esc(loser(main))}</span></p>` : ''}
    <dl class="event-recap-figures">${cells}</dl>${upsets}
    ${card.length ? `<div class="event-recap-results"><h3>${t.results}</h3><ol>${card.map(resultLine).join('')}</ol></div>` : ''}
    <button class="text-link" data-official-event="${esc(event.id)}">${t.more} ›</button></section>`;
}
