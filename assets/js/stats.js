// «Estadísticas»: UFC leaderboards built from every bout CageInfo keeps (assets/data/fight-history.json from 2021 and
// the 2018–2020 cards of assets/data/video-bouts.json). Nothing is downloaded beyond those two files, already shared
// with the profiles' history. Bouts whose result UFC.com never published count as fights but never as wins or losses.
import { escapeHTML as esc } from './utils.js';
import { getLanguage, getLocale } from './i18n.js';
import { directoryFighterByName, normalizeFighterName, fighterNameLink } from './fighter-directory.js';
import { isLegend } from './fighter-legacy.js';
import { isDeceased } from './fighter-memorial.js';
import { videoOnlyEvents } from './video-bouts.js';
import { historyBouts } from './recent-form.js';

const DAY = 86400000;
export const MIN_FIGHTS_FOR_RATE = 8;   // «% de victorias» only for fighters with this many decided bouts.
export const ACTIVE_DAYS = 730;         // Active: a UFC bout in the last two years.
export const SPOILER_DAYS = 7;          // Spoiler-free mode leaves out the cards of the last week.

export function methodKind(method) {
  const m = String(method || '');
  if (/sub/i.test(m)) return 'sub';
  if (/KO|TKO|doctor/i.test(m)) return 'ko';
  if (/dec|^UD$|unanimous|split|majority/i.test(m)) return 'dec';
  return 'other';
}

// Both sources as one list of {date, event, red, blue, result: red|blue|draw|nc|null, kind, round}.
export function collectBouts(history = [], earlierEvents = []) {
  const bouts = [], seen = new Set();
  const add = bout => {
    const key = `${String(bout.date).slice(0, 10)}|${[bout.red, bout.blue].map(normalizeFighterName).sort().join('|')}`;
    if (seen.has(key)) return;
    seen.add(key);
    bouts.push(bout);
  };
  for (const b of history) add({date: b.date, event: b.event, red: b.red, blue: b.blue, round: Number(b.round) || null,
    result: ['red', 'blue', 'draw', 'nc'].includes(b.result) ? b.result : null, kind: methodKind(b.method)});
  for (const e of earlierEvents) for (const b of e.bouts || []) {
    const outcome = String(b.outcome || b.method || '');
    const result = b.winner === b.red ? 'red' : b.winner === b.blue ? 'blue' : /draw|empate/i.test(outcome) ? 'draw'
      : /no contest|overturned|^nc$/i.test(outcome) ? 'nc' : null;
    add({date: e.date, event: e.id, red: b.red, blue: b.blue, round: Number(b.round) || null, result, kind: methodKind(b.method)});
  }
  return bouts.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

// One line per fighter: totals, finishes and streaks over the given bouts (oldest first).
export function fighterTotals(bouts, { resolve = directoryFighterByName, now = Date.now() } = {}) {
  const rows = new Map();
  for (const bout of bouts) for (const side of ['red', 'blue']) {
    const name = bout[side], fighter = resolve(name);
    const key = fighter?.id || `name:${normalizeFighterName(name)}`;
    if (!rows.has(key)) rows.set(key, {key, name, fighter, fights: 0, wins: 0, losses: 0, draws: 0, nc: 0, ko: 0, sub: 0, dec: 0,
      firstRound: 0, streak: 0, bestStreak: 0, last: null});
    const row = rows.get(key);
    row.name = name;
    row.fights++;
    row.last = bout.date;
    if (bout.result === side) {
      row.wins++;
      if (bout.kind === 'ko' || bout.kind === 'sub') { row[bout.kind]++; if (bout.round === 1) row.firstRound++; }
      else if (bout.kind === 'dec') row.dec++;
      row.streak++;
      row.bestStreak = Math.max(row.bestStreak, row.streak);
    } else if (bout.result === 'draw') { row.draws++; row.streak = 0; }
    else if (bout.result === 'nc') row.nc++;     // A no contest neither adds to nor ends a streak.
    else if (bout.result) { row.losses++; row.streak = 0; }
  }
  for (const row of rows.values()) {
    row.decided = row.wins + row.losses + row.draws;
    row.winRate = row.decided ? row.wins / row.decided : 0;
    row.finishRate = row.wins ? (row.ko + row.sub) / row.wins : 0;
    row.active = Boolean(row.last && now - Date.parse(row.last) <= ACTIVE_DAYS * DAY && !(row.fighter && isLegend(row.fighter))
      && row.fighter?.careerStatus !== 'retired' && !isDeceased(row.fighter));
  }
  return [...rows.values()];
}

export const boards = [
  {id: 'wins', value: r => r.wins},
  {id: 'ko', value: r => r.ko},
  {id: 'sub', value: r => r.sub},
  {id: 'firstRound', value: r => r.firstRound},
  {id: 'streak', value: r => (r.active ? r.streak : 0), min: 2},
  {id: 'bestStreak', value: r => r.bestStreak, min: 2},
  {id: 'winRate', value: r => (r.decided >= MIN_FIGHTS_FOR_RATE ? r.winRate : 0), rate: true, tie: r => r.wins},
  {id: 'finishRate', value: r => (r.wins >= MIN_FIGHTS_FOR_RATE ? r.finishRate : 0), rate: true, tie: r => r.wins},
  {id: 'fights', value: r => r.fights},
];

// The top of a board, with shared positions for equal values («1, 2, 2, 4»).
export function leaders(rows, board, limit = 10) {
  const min = board.min ?? 1e-9, tie = board.tie || (() => 0);
  const sorted = rows.filter(r => board.value(r) >= min)
    .sort((a, b) => board.value(b) - board.value(a) || tie(b) - tie(a) || a.name.localeCompare(b.name));
  const top = sorted.slice(0, limit);
  return top.map((row, i) => ({row, value: board.value(row),
    rank: i && board.value(top[i - 1]) === board.value(row) && tie(top[i - 1]) === tie(row) ? null : i + 1}))
    .map((item, i, list) => ({...item, rank: item.rank ?? list.slice(0, i).reverse().find(x => x.rank)?.rank}));
}

export function figures(bouts) {
  const decided = bouts.filter(b => b.result === 'red' || b.result === 'blue');
  const count = kind => decided.filter(b => b.kind === kind).length;
  return {bouts: bouts.length, cards: new Set(bouts.map(b => b.event)).size, decided: decided.length,
    ko: count('ko'), sub: count('sub'), dec: count('dec'), firstRound: decided.filter(b => b.kind !== 'dec' && b.kind !== 'other' && b.round === 1).length};
}

const words = {
  es: {
    boards: {wins: 'Más victorias', ko: 'Más victorias por KO / TKO', sub: 'Más victorias por sumisión', firstRound: 'Más finalizaciones en el primer asalto',
      streak: 'Racha actual de victorias', bestStreak: 'Mejor racha de victorias', winRate: '% de victorias', finishRate: '% de victorias por finalización', fights: 'Más combates'},
    hints: {streak: 'Solo luchadores en activo.', winRate: `Mínimo ${MIN_FIGHTS_FOR_RATE} combates con resultado.`, finishRate: `Mínimo ${MIN_FIGHTS_FOR_RATE} victorias.`,
      firstRound: 'KO, TKO o sumisión en el primer asalto.'},
    figures: ['Veladas', 'Combates', 'Por KO / TKO', 'Por sumisión', 'A los puntos', 'En el primer asalto'],
    split: 'Cómo terminan los combates', record: 'V-D-E', empty: 'Nadie cumple los requisitos con estos filtros.',
    more: 'Ver top 25', less: 'Ver top 10', loading: 'Cargando los combates…', error: 'No se han podido cargar los combates. Vuelve a intentarlo más tarde.',
    spoilers: `Sin spoilers: no se cuentan las veladas de los últimos ${SPOILER_DAYS} días.`,
    note: since => `Combates de UFC registrados en CageInfo desde ${since}. Los resultados que UFC.com no publicó cuentan como combate, pero no como victoria ni derrota. Un sin resultado no corta las rachas.`,
  },
  en: {
    boards: {wins: 'Most wins', ko: 'Most KO / TKO wins', sub: 'Most submission wins', firstRound: 'Most first-round finishes',
      streak: 'Current win streak', bestStreak: 'Best win streak', winRate: 'Win %', finishRate: 'Finish rate', fights: 'Most fights'},
    hints: {streak: 'Active fighters only.', winRate: `At least ${MIN_FIGHTS_FOR_RATE} fights with a result.`, finishRate: `At least ${MIN_FIGHTS_FOR_RATE} wins.`,
      firstRound: 'KO, TKO or submission in round one.'},
    figures: ['Cards', 'Fights', 'By KO / TKO', 'By submission', 'By decision', 'In round one'],
    split: 'How fights end', record: 'W-L-D', empty: 'Nobody meets the requirements with these filters.',
    more: 'Show top 25', less: 'Show top 10', loading: 'Loading fights…', error: 'The fights could not be loaded. Please try again later.',
    spoilers: `Spoiler-free: cards from the last ${SPOILER_DAYS} days are not counted.`,
    note: since => `UFC fights recorded on CageInfo since ${since}. Results UFC.com never published count as a fight, but not as a win or loss. A no contest does not end a streak.`,
  },
  ca: {
    boards: {wins: 'Més victòries', ko: 'Més victòries per KO / TKO', sub: 'Més victòries per submissió', firstRound: 'Més finalitzacions al primer assalt',
      streak: 'Ratxa actual de victòries', bestStreak: 'Millor ratxa de victòries', winRate: '% de victòries', finishRate: '% de victòries per finalització', fights: 'Més combats'},
    hints: {streak: 'Només lluitadors en actiu.', winRate: `Mínim ${MIN_FIGHTS_FOR_RATE} combats amb resultat.`, finishRate: `Mínim ${MIN_FIGHTS_FOR_RATE} victòries.`,
      firstRound: 'KO, TKO o submissió al primer assalt.'},
    figures: ['Vetllades', 'Combats', 'Per KO / TKO', 'Per submissió', 'Als punts', 'Al primer assalt'],
    split: 'Com acaben els combats', record: 'V-D-E', empty: 'Ningú compleix els requisits amb aquests filtres.',
    more: 'Mostra el top 25', less: 'Mostra el top 10', loading: 'Carregant els combats…', error: 'No s’han pogut carregar els combats. Torna-ho a provar més tard.',
    spoilers: `Sense spoilers: no es compten les vetllades dels darrers ${SPOILER_DAYS} dies.`,
    note: since => `Combats d’UFC registrats a CageInfo des del ${since}. Els resultats que UFC.com no va publicar compten com a combat, però no com a victòria ni derrota. Un sense resultat no talla les ratxes.`,
  },
};
export const statsText = () => words[getLanguage()] || words.es;

const number = value => Number(value).toLocaleString(getLocale());
const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const formatValue = (board, value) => (board.rate ? `${Math.round(value * 100)} %` : number(value));

function boardHTML(board, rows, expanded) {
  const t = statsText(), list = leaders(rows, board, expanded ? 25 : 10);
  const items = list.map(({row, value, rank}) => `<li><span class="stats-rank" translate="no">${rank}</span>
      <span class="stats-who">${fighterNameLink(row.name, 'stats-name')}<small>${esc(row.fighter?.division || '')}</small></span>
      <span class="stats-value" translate="no">${formatValue(board, value)}<small title="${t.record}">${row.wins}-${row.losses}-${row.draws}</small></span></li>`).join('');
  const hint = t.hints[board.id];
  return `<article class="panel stats-board" data-stats-board="${board.id}"><header><h2>${t.boards[board.id]}</h2>${hint ? `<p>${hint}</p>` : ''}</header>
    ${items ? `<ol>${items}</ol>` : `<p class="data-note">${t.empty}</p>`}</article>`;
}

function figuresHTML(f) {
  const t = statsText();
  const parts = [['ko', f.ko], ['sub', f.sub], ['dec', f.dec]];
  const bar = f.decided ? `<div class="stats-split" role="img" aria-label="${esc(`${t.split}: ${parts.map(([k, v], i) => `${t.figures[i + 2]} ${percent(v, f.decided)} %`).join(', ')}`)}">
      ${parts.map(([kind, value]) => `<span class="is-${kind}" style="flex:${value}"></span>`).join('')}</div>` : '';
  const cells = [[t.figures[0], number(f.cards)], [t.figures[1], number(f.bouts)], [t.figures[2], `${percent(f.ko, f.decided)} %`],
    [t.figures[3], `${percent(f.sub, f.decided)} %`], [t.figures[4], `${percent(f.dec, f.decided)} %`], [t.figures[5], `${percent(f.firstRound, f.decided)} %`]];
  return `<div class="panel stats-figures"><dl>${cells.map(([label, value], i) => `<div class="${['', '', 'is-ko', 'is-sub', 'is-dec', ''][i]}"><dt>${label}</dt><dd translate="no">${value}</dd></div>`).join('')}</dl>${bar}</div>`;
}

// Bouts in the chosen period; spoiler-free mode leaves out the last week's cards.
export function filterBouts(bouts, { period = 'all', spoilers = false, now = Date.now() } = {}) {
  const days = {'3y': 3 * 365, '1y': 365}[period];
  return bouts.filter(b => {
    const age = now - Date.parse(b.date);
    return (!days || age <= days * DAY) && (!spoilers || age > SPOILER_DAYS * DAY);
  });
}

// The whole section's content for the chosen filters (the controls stay in index.html).
export function renderStatsContent(allBouts, { period = 'all', division = '', activeOnly = false, spoilers = false, expanded = new Set(), now = Date.now() } = {}) {
  const t = statsText();
  const bouts = filterBouts(allBouts, {period, spoilers, now});
  const rows = fighterTotals(bouts, {now}).filter(r => (!division || r.fighter?.division === division) && (!activeOnly || r.active));
  const since = allBouts.length ? new Date(allBouts[0].date).getUTCFullYear() : '';
  return `${figuresHTML(figures(bouts))}<div class="stats-boards">${boards.map(board => boardHTML(board, rows, expanded.has(board.id))
    .replace('</article>', `${leaders(rows, board, 11).length > 10 ? `<button type="button" class="text-link" data-stats-more="${board.id}" aria-expanded="${expanded.has(board.id)}">${expanded.has(board.id) ? t.less : t.more}</button>` : ''}</article>`)).join('')}</div>
    <p class="data-note stats-note">${esc(t.note(since))}${spoilers ? ` ${esc(t.spoilers)}` : ''}</p>`;
}

export const divisionOrder = ['Peso mosca', 'Peso gallo', 'Peso pluma', 'Peso ligero', 'Peso wélter', 'Peso medio', 'Peso semipesado', 'Peso pesado',
  'Peso paja femenino', 'Peso mosca femenino', 'Peso gallo femenino', 'Peso pluma femenino'];

export const statsBouts = () => collectBouts(historyBouts(), videoOnlyEvents());
