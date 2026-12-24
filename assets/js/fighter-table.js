// «Tabla»: the catalogue as a table, sorted by any column (a click on its header; again to flip the order). The sort
// applies to the whole filtered list before «Cargar más», so the first rows are the real top of that column.
import { escapeHTML as esc } from './utils.js';
import { getLanguage, getLocale } from './i18n.js';
import { fullName } from './data.js';
import { countryLabel } from './fighter-country.js';
import { stanceNames } from './fighter-details.js';
import { formatHeight, formatLength } from './units.js';
import { recordText, provisionalRecord } from './recent-form.js';
import { careerStatus, isInactive, isLongIdle } from './fighter-activity.js';
import { isLegend } from './fighter-legacy.js';
import { isDeceased } from './fighter-memorial.js';

// W-L-D from the record, or null (missing, or a debutant's placeholder shown as «Por confirmar»).
export function recordParts(fighter) {
  if (provisionalRecord(fighter)) return null;
  const m = /^(\d+)-(\d+)-(\d+)/.exec(String(fighter?.record || ''));
  return m ? m.slice(1).map(Number) : null;
}
export function winRate(fighter) {
  const r = recordParts(fighter), total = r ? r[0] + r[1] + r[2] : 0;
  return total ? r[0] / total : null;
}
// «Estado»: retired / not fighting (UFC.com), no UFC bout for a while, or active.
export const statusKey = f => (isDeceased(f) ? 'deceased' : isLegend(f) || careerStatus(f) === 'retired' ? 'retired' : careerStatus(f) === 'not-fighting' ? 'notFighting' : isLongIdle(f) ? 'longIdle' : isInactive(f) ? 'inactive' : 'active');
const positive = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

export const tableColumns = [
  {key: 'name', value: f => fullName(f), text: true},
  {key: 'country', value: f => countryLabel(f, getLocale()) || null, text: true},
  {key: 'division', value: f => (f.division && f.division !== 'No indicada' ? f.division : null), text: true},
  {key: 'wins', value: f => recordParts(f)?.[0] ?? null},
  {key: 'losses', value: f => recordParts(f)?.[1] ?? null},
  {key: 'winRate', value: winRate},
  {key: 'height', value: f => positive(f.heightCm)},
  {key: 'reach', value: f => positive(f.reachCm)},
  {key: 'stance', value: f => stanceNames[f.stance]?.short || null, text: true},
  {key: 'status', value: f => ({active: 1, notFighting: 2, inactive: 3, longIdle: 4, retired: 5, deceased: 6})[statusKey(f)]},
];

// Sorted copy: numbers high to low first («desc»), names A–Z first («asc»); missing values always last.
export function sortFighters(list, key = 'name', dir = null) {
  const column = tableColumns.find(c => c.key === key) || tableColumns[0];
  const order = dir || (column.text ? 'asc' : 'desc');
  const sign = order === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = column.value(a), y = column.value(b);
    if (x === null || y === null) return (x === null) - (y === null) || fullName(a).localeCompare(fullName(b), 'es');
    const diff = column.text ? String(x).localeCompare(String(y), 'es') : x - y;
    return sign * diff || fullName(a).localeCompare(fullName(b), 'es');
  });
}
export const defaultDirection = key => (tableColumns.find(c => c.key === key)?.text || key === 'status' ? 'asc' : 'desc');

const words = {
  es: {name: 'Luchador', country: 'País', division: 'División', wins: 'Victorias', losses: 'Derrotas', winRate: '% victorias', height: 'Altura', reach: 'Alcance', stance: 'Guardia', status: 'Estado', states: {active: 'En activo', notFighting: 'Sin pelear', inactive: 'Inactivo', longIdle: '+3 años sin pelear', retired: 'Retirado', deceased: 'Fallecido'},
    caption: 'Luchadores del catálogo. Pulsa una cabecera para ordenar.', recordLabel: 'Récord'},
  en: {name: 'Fighter', country: 'Country', division: 'Division', wins: 'Wins', losses: 'Losses', winRate: 'Win %', height: 'Height', reach: 'Reach', stance: 'Stance', status: 'Status', states: {active: 'Active', notFighting: 'Not fighting', inactive: 'Inactive', longIdle: 'No fights in 3+ years', retired: 'Retired', deceased: 'Deceased'},
    caption: 'Catalogue fighters. Select a header to sort.', recordLabel: 'Record'},
  ca: {name: 'Lluitador', country: 'País', division: 'Divisió', wins: 'Victòries', losses: 'Derrotes', winRate: '% victòries', height: 'Alçada', reach: 'Abast', stance: 'Guàrdia', status: 'Estat', states: {active: 'En actiu', notFighting: 'Sense combatre', inactive: 'Inactiu', longIdle: '+3 anys sense combatre', retired: 'Retirat', deceased: 'Mort'},
    caption: 'Lluitadors del catàleg. Prem una capçalera per ordenar.', recordLabel: 'Rècord'},
};

// The table's HTML for the rows on screen. Names open the profile, as everywhere else.
export function fighterTable(items, { key = 'name', dir = 'asc', path = () => '#luchadores' } = {}) {
  const t = words[getLanguage()] || words.es;
  const head = tableColumns.map(c => {
    const sorted = c.key === key;
    const aria = sorted ? (dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" aria-sort="${aria}"><button type="button" data-table-sort="${c.key}">${t[c.key]}${sorted ? ` <span aria-hidden="true">${dir === 'asc' ? '▲' : '▼'}</span>` : ''}</button></th>`;
  }).join('');
  const rows = items.map(f => {
    const parts = recordParts(f), rate = winRate(f);
    return `<tr><th scope="row"><a class="fighter-table-name" href="${esc(path(f))}" data-profile="${esc(f.id)}" translate="no">${esc(fullName(f))}</a><small translate="no">${esc(recordText(f))}</small></th>
      <td>${esc(countryLabel(f, getLocale()) || '—')}</td><td>${esc(f.division || '—')}</td>
      <td translate="no">${parts ? parts[0] : '—'}</td><td translate="no">${parts ? parts[1] : '—'}</td>
      <td translate="no">${rate === null ? '—' : `${Math.round(rate * 100)} %`}</td>
      <td translate="no">${esc(formatHeight(positive(f.heightCm)))}</td><td translate="no">${esc(formatLength(positive(f.reachCm)))}</td>
      <td>${esc(stanceNames[f.stance]?.short || '—')}</td><td class="fighter-table-status is-${statusKey(f)}">${esc(t.states[statusKey(f)])}</td></tr>`;
  }).join('');
  return `<div class="fighter-table-wrap"><table class="fighter-table"><caption class="sr-only">${t.caption}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
