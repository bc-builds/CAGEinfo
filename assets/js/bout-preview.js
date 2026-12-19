// «Previa»: under each announced bout of a card, what the two fighters bring — their current streak and UFC balance
// since 2018 (every bout CageInfo keeps: fight-history.json and the 2018–2020 cards) and the opponents they both
// faced, with how each did. Only results before the card count. Title fights carry their own mark.
import { escapeHTML as esc } from './utils.js';
import { getLanguage } from './i18n.js';
import { directoryFighterByName, normalizeFighterName } from './fighter-directory.js';
import { titleDivision } from './title-history.js';

const keyOf = (name, resolve) => resolve(name)?.id || `name:${normalizeFighterName(name)}`;

// Each fighter's bouts, oldest first: key → [{date, opponent, opponentKey, result: W|L|D|NC|null}].
export function indexBouts(bouts, resolve = directoryFighterByName) {
  const index = new Map();
  for (const bout of bouts) for (const [side, other] of [['red', 'blue'], ['blue', 'red']]) {
    const key = keyOf(bout[side], resolve);
    const result = bout.result === side ? 'W' : bout.result === other ? 'L' : bout.result === 'draw' ? 'D' : bout.result === 'nc' ? 'NC' : null;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({date: bout.date, opponent: bout[other], opponentKey: keyOf(bout[other], resolve), result});
  }
  for (const list of index.values()) list.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return index;
}

// Wins in a row up to the card (a no contest or an unpublished result neither adds nor ends it; a loss or draw does).
function streakOf(list) {
  let wins = 0, losses = 0;
  for (const item of [...list].reverse()) {
    if (item.result === 'NC' || item.result === null) continue;
    if (item.result === 'W' && !losses) wins++;
    else if (item.result === 'L' && !wins) losses++;
    else break;
  }
  return wins ? {result: 'W', count: wins} : losses ? {result: 'L', count: losses} : null;
}

export function boutPreviewData(bout, index, { before = null, resolve = directoryFighterByName } = {}) {
  const cutoff = before ? Date.parse(before) : Infinity;
  const side = name => {
    const list = (index.get(keyOf(name, resolve)) || []).filter(item => Date.parse(item.date) < cutoff);
    const count = r => list.filter(item => item.result === r).length;
    return {list, streak: streakOf(list), wins: count('W'), losses: count('L'), draws: count('D')};
  };
  const red = side(bout.red), blue = side(bout.blue);
  const redKey = keyOf(bout.red, resolve), blueKey = keyOf(bout.blue, resolve);
  const faced = s => new Map(s.list.filter(i => i.opponentKey !== redKey && i.opponentKey !== blueKey).map(i => [i.opponentKey, i.opponent]));
  const redFaced = faced(red), blueFaced = faced(blue);
  const common = [...redFaced.keys()].filter(k => blueFaced.has(k)).map(k => ({
    name: redFaced.get(k),
    red: red.list.filter(i => i.opponentKey === k).map(i => i.result),
    blue: blue.list.filter(i => i.opponentKey === k).map(i => i.result),
  }));
  // Earlier meetings of these two.
  const rematch = red.list.filter(i => i.opponentKey === blueKey).map(i => i.result);
  return {red, blue, common, rematch, title: titleDivision(bout.division)};
}

const words = {
  es: {label: 'Previa', streak: 'Racha', balance: 'En UFC desde 2018', none: 'Sin combates previos', win: n => (n === 1 ? 'Viene de una victoria' : `${n} victorias seguidas`),
    loss: n => (n === 1 ? 'Viene de una derrota' : `${n} derrotas seguidas`), nostreak: 'Sin racha', common: 'Rivales comunes', rematch: n => `Revancha: ya se han enfrentado ${n === 1 ? 'una vez' : `${n} veces`}`,
    title: 'PELEA POR EL TÍTULO', results: {W: 'V', L: 'D', D: 'E', NC: 'SR', null: '?'},
    note: 'Solo combates en UFC desde 2018 registrados en CageInfo, anteriores a esta velada.'},
  en: {label: 'Preview', streak: 'Streak', balance: 'In the UFC since 2018', none: 'No earlier bouts', win: n => (n === 1 ? 'Coming off a win' : `${n} wins in a row`),
    loss: n => (n === 1 ? 'Coming off a loss' : `${n} losses in a row`), nostreak: 'No streak', common: 'Common opponents', rematch: n => `Rematch: they have met ${n === 1 ? 'once' : `${n} times`}`,
    title: 'TITLE FIGHT', results: {W: 'W', L: 'L', D: 'D', NC: 'NC', null: '?'},
    note: 'UFC bouts since 2018 recorded on CageInfo, before this card only.'},
  ca: {label: 'Prèvia', streak: 'Ratxa', balance: 'A UFC des del 2018', none: 'Sense combats previs', win: n => (n === 1 ? 'Ve d’una victòria' : `${n} victòries seguides`),
    loss: n => (n === 1 ? 'Ve d’una derrota' : `${n} derrotes seguides`), nostreak: 'Sense ratxa', common: 'Rivals comuns', rematch: n => `Revenja: ja s’han enfrontat ${n === 1 ? 'una vegada' : `${n} vegades`}`,
    title: 'COMBAT PEL TÍTOL', results: {W: 'V', L: 'D', D: 'E', NC: 'SR', null: '?'},
    note: 'Només combats a UFC des del 2018 registrats a CageInfo, anteriors a aquesta vetllada.'},
};
export const previewText = () => words[getLanguage()] || words.es;
export const titleMark = bout => (titleDivision(bout.division) ? `<span class="bout-title-mark">${previewText().title}</span>` : '');

const chips = (results, t) => results.map(r => `<b class="is-${String(r).toLowerCase()}">${t.results[r]}</b>`).join('');

// The preview's HTML (collapsed by default; its summary already tells the streaks).
export function boutPreview(bout, data) {
  if (!data) return '';
  const t = previewText();
  const streak = s => (s.streak ? (s.streak.result === 'W' ? t.win(s.streak.count) : t.loss(s.streak.count)) : t.nostreak);
  const balance = s => (s.list.length ? `${s.wins}-${s.losses}-${s.draws}` : t.none);
  const cell = (s, cls) => `<div class="${cls}"><dt>${t.streak}</dt><dd>${esc(streak(s))}</dd><dt>${t.balance}</dt><dd translate="no">${esc(balance(s))}</dd></div>`;
  const common = data.common.length ? `<div class="bout-preview-common"><p>${t.common}</p><ul>${data.common.slice(0, 6).map(c =>
      `<li><span class="is-red">${chips(c.red, t)}</span><span translate="no">${esc(c.name)}</span><span class="is-blue">${chips(c.blue, t)}</span></li>`).join('')}</ul></div>` : '';
  const rematch = data.rematch.length ? `<p class="bout-preview-rematch">${esc(t.rematch(data.rematch.length))} · <span translate="no">${esc(bout.red)}</span> <span>${chips(data.rematch, t)}</span></p>` : '';
  const summary = `${t.label} · ${esc(streak(data.red))} / ${esc(streak(data.blue))}${data.common.length ? ` · ${data.common.length} ${t.common.toLowerCase()}` : ''}`;
  return `<details class="bout-preview"><summary>${summary}</summary><dl class="bout-preview-sides">${cell(data.red, 'is-red')}${cell(data.blue, 'is-blue')}</dl>${rematch}${common}<p class="data-note">${t.note}</p></details>`;
}
