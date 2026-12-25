import { fullName } from './data.js';
import { directoryFighterByName, fighterNameLink } from './fighter-directory.js';
import { escapeHTML as esc, formatDate, formatLocation, methodLabel, clockLabel } from './utils.js';
import { countryLabel } from './fighter-country.js';
import { getLocale } from './i18n.js';
import { formatHeight, formatLength } from './units.js';
import { recentFormSection, recentForm, firstRoundInUfc, isUfcDebut, debutTag, provisionalRecord, recordText, recordBehindNote } from './recent-form.js';
import { isLegend, legendBadge, renderLegacyDetails } from './fighter-legacy.js';
import { hasCurrentBelt, championshipBadge, renderStanceDetails, renderChampionships } from './fighter-details.js';
import { inactiveBadge, longIdleNote } from './fighter-activity.js';
import { renderMartialDetails } from './fighter-martial.js';
import { renderExtendedFighterInfo, isEspnProfile, renderFighterConsultation } from './fighter-info.js';
import { resultHidden, hiddenResult } from './spoilers.js';
import { boutPinKey } from './following.js';
import { legendProfile } from './legend-profile.js';
import { boutVideoBlock, fightVideosLoaded, videosFor } from './fight-videos.js';
import { thumbSrcAttributes, isFreePhoto, photoCreditHTML } from './photo-thumb.js';
import { fighterPath, eventPath } from './share-paths.js';

export function fighterHistory(fighter, events) {
  const seen = new Set();
  return events.filter(e => e.type === 'official' && Number.isFinite(Date.parse(e.date)))
    .flatMap(event => (event.bouts || []).flatMap(bout => {
      const participants = [bout.red, bout.blue].map(directoryFighterByName);
      if (!participants.some(f => f?.id === fighter.id)) return [];
      const key = boutPinKey(event, bout);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{event, bout, key}];
    })).sort((a, b) => Date.parse(b.event.date) - Date.parse(a.event.date));
}
export function compactFighterRow(fighter, follow) {
  return `<article class="fighter-row ${hasCurrentBelt(fighter) ? 'is-champion' : ''} ${isLegend(fighter) ? 'is-legend' : ''}">
    <a class="fighter-row-identity" href="${fighterPath(fighter)}" data-profile="${esc(fighter.id)}" aria-label="Ver ficha de ${esc(fullName(fighter))}"><img ${thumbSrcAttributes(fighter.image || 'assets/images/fighter-placeholder.svg')} alt="" width="64" height="76" loading="lazy"><span><strong translate="no">${esc(fullName(fighter))}</strong><small>${esc(countryLabel(fighter, getLocale()) || 'País no documentado')}</small></span></a>
    <div class="fighter-row-division"><span>${esc(fighter.division)}</span><div class="fighter-row-badges">${legendBadge(fighter)}${championshipBadge(fighter)}${inactiveBadge(fighter)}</div></div>
    <div class="fighter-row-record"><small>Récord · V-D-E</small><strong>${esc(recordText(fighter))}</strong>${isUfcDebut(fighter) ? debutTag(provisionalRecord(fighter)) : ''}</div>
    <div class="fighter-row-follow">${follow}</div>
  </article>`;
}
export function renderFighterHistory(fighter, events) {
  const history = fighterHistory(fighter, events);
  return `<p class="data-note">Combates presentes en las carteleras de CageInfo. Este historial puede no incluir toda su carrera.</p>${history.length ? `<ol class="profile-history">${history.map(({event, bout, key}, index) => {
    const completed = event.status === 'completed';
    // The oldest bout is marked as the UFC debut only if CageInfo knows no earlier UFC bout (2018–2020 included).
    const debut = index === history.length - 1 && isUfcDebut(fighter, {before: event.date}) ? ` ${debutTag()}` : '';
    const result = completed ? resultHidden(key) ? hiddenResult(key) : `<span>${esc(bout.winner ? `Ganador: ${bout.winner}` : bout.outcome || (event.videoOnly ? 'Resultado no publicado por UFC' : 'Resultado aún no disponible'))}</span><small>${esc([methodLabel(bout.method), bout.round ? `R${bout.round}` : '', clockLabel(bout.time)].filter(Boolean).join(' · '))}</small>` : `<span>${Date.parse(event.date) < Date.now() ? 'Resultados pendientes de actualización' : 'Combate anunciado · Sin resultado'}</span>`;
    // The opponent opens their profile (or UFC.com when CageInfo has none); the fighter of this profile stays plain text.
    const name = n => (directoryFighterByName(n)?.id === fighter.id ? esc(n) : fighterNameLink(n, 'history-fighter-link'));
    return `<li><div><time datetime="${esc(event.date)}">${formatDate(event.date)}</time>${videoEventLink(event)}</div><div><strong translate="no">${name(bout.red)} <span class="muted">vs</span> ${name(bout.blue)}</strong>${debut}<div class="profile-history-result" data-result-key="${esc(key)}">${result}</div></div></li>`;
  }).join('')}</ol>` : '<p class="profile-empty">Todavía no hay combates de este luchador en las carteleras disponibles.</p>'}`;
}
// Full fights of this fighter on the official UFC channels, newest first (no results shown: no spoilers).
// The event of a video: a link to its card, or just its name for the older fights kept only for their videos.
export function videoEventLink(event) {
  return event.videoOnly ? `<span class="muted" translate="no">${esc(event.title)}</span>`
    : `<a class="text-link" href="${eventPath(event)}" data-official-event="${esc(event.id)}" translate="no">${esc(event.title)} ›</a>`;
}
export function renderFighterVideos(fighter, events) {
  if (!fightVideosLoaded()) return '<p class="data-note">Cargando vídeos…</p>';
  const items = fighterHistory(fighter, events).filter(({event, bout}) => event.status === 'completed' && videosFor(event.id, bout).length);
  const note = '<p class="data-note">Peleas completas de UFC y resúmenes de Eurosport España publicados en YouTube, detectados automáticamente.</p>';
  if (!items.length) return `${note}<p class="profile-empty">Todavía no hay peleas completas de este luchador en los canales oficiales de UFC.</p>`;
  return `${note}<ol class="profile-history profile-videos">${items.map(({event, bout}) =>
    `<li><div><time datetime="${esc(event.date)}">${formatDate(event.date)}</time>${videoEventLink(event)}</div><div><strong translate="no">${esc(bout.red)} <span class="muted">vs</span> ${esc(bout.blue)}</strong>${boutVideoBlock(event.id, bout, event.bouts.indexOf(bout))}</div></li>`).join('')}</ol>`;
}
// The tabs of a profile and their panels (the summary's content comes from the caller).
function profileSections(fighter, { events, videoEvents, active, summary }) {
  const tabs = [['summary','Resumen'], ['statistics','Estadísticas'], ['history','Historial'], ['videos','Vídeos']];
  return `<div class="profile-section-switch" role="group" aria-label="Secciones del perfil">${tabs.map(([id,label])=>`<button type="button" data-profile-section="${id}" aria-controls="fighter-panel-${id}" aria-pressed="${active === id}">${label}</button>`).join('')}</div>
    <section class="profile-section" id="fighter-panel-summary" ${active !== 'summary' ? 'hidden' : ''}><h3 class="profile-section-title">Resumen</h3>${summary}</section>
    <section class="profile-section" id="fighter-panel-statistics" ${active !== 'statistics' ? 'hidden' : ''}><h3 class="profile-section-title">Estadísticas</h3>${renderExtendedFighterInfo(fighter, { ufcFirstRound: firstRoundInUfc(fighter) }) || '<p class="profile-empty">No hay estadísticas verificadas disponibles para este perfil.</p>'}</section>
    <section class="profile-section" id="fighter-panel-history" ${active !== 'history' ? 'hidden' : ''}><h3 class="profile-section-title">Historial</h3>${renderFighterHistory(fighter, events)}</section>
    <section class="profile-section" id="fighter-panel-videos" ${active !== 'videos' ? 'hidden' : ''}><h3 class="profile-section-title">Vídeos disponibles</h3><div class="profile-videos-body">${renderFighterVideos(fighter, videoEvents)}</div></section>`;
}
// A legend who fought in the seasons CageInfo keeps (2015 onwards) gets the regular tabs under the legend's page.
export const legendHasFights = (fighter, events = []) => recentForm(fighter, {limit: 1}).length > 0 || fighterHistory(fighter, events).length > 0;
export function fighterProfile(fighter, { follow, events, videoEvents = events, active = 'summary', titles = '' }) {
  if (isLegend(fighter)) {
    if (!legendHasFights(fighter, videoEvents)) return legendProfile(fighter, { follow });
    return `<div class="fighter-profile is-legend legend-with-fights">${legendProfile(fighter, { follow })}
      ${profileSections(fighter, {events, videoEvents, active, summary: `${recentFormSection(fighter)}${titles}`})}</div>`;
  }
  const facts = [[fighter.countryBasis === 'birthplace' ? 'País de nacimiento' : 'País representado', countryLabel(fighter, getLocale()) || 'No indicado'], ['División', fighter.division], ['Apodo', fighter.nickname || 'No indicado'], ['Estilo indicado por UFC', fighter.officialStyle || 'No indicado'], ['Lugar de nacimiento', fighter.birthplace ? formatLocation(fighter.birthplace) : 'No indicado']];
  const metrics = [['Récord · V-D-E', recordText(fighter)], ['Altura', formatHeight(fighter.heightCm)], ['Alcance', formatLength(fighter.reachCm)]];
  const tabs = [['summary','Resumen'], ['statistics','Estadísticas'], ['history','Historial'], ['videos','Vídeos']];
  return `<div class="fighter-profile ${hasCurrentBelt(fighter) ? 'is-champion' : ''} ${isLegend(fighter) ? 'is-legend' : ''}">
    <header class="fighter-profile-hero"><div class="fighter-profile-photo${fighter.photoCredit === 'ESPN' || isFreePhoto(fighter) ? ' is-headshot' : ''}"><img src="${esc(fighter.image || 'assets/images/fighter-placeholder.svg')}" alt="${esc(fullName(fighter))}" width="200" height="240"></div><div class="fighter-profile-intro"><p class="eyebrow">${esc(fighter.division)}</p><h2 translate="no">${esc(fullName(fighter))}</h2><div class="profile-status">${legendBadge(fighter)}${championshipBadge(fighter)}${inactiveBadge(fighter)}</div><div class="profile-actions">${follow}<a class="text-link" href="${esc(fighter.source)}" target="_blank" rel="noopener noreferrer">${isEspnProfile(fighter) ? "Perfil en ESPN ›" : "Perfil oficial UFC ›"}</a></div></div><dl class="profile-metrics">${metrics.map(([label,value],i)=>`<div><dt>${label}</dt><dd>${esc(value)}${i === 0 && isUfcDebut(fighter) ? ` ${debutTag(provisionalRecord(fighter))}` : ''}</dd></div>`).join('')}</dl>${recordBehindNote(fighter)}</header>
    ${longIdleNote(fighter)}${renderFighterConsultation(fighter)}
    <div class="profile-section-switch" role="group" aria-label="Secciones del perfil">${tabs.map(([id,label])=>`<button type="button" data-profile-section="${id}" aria-controls="fighter-panel-${id}" aria-pressed="${active === id}">${label}</button>`).join('')}</div>
    <section class="profile-section" id="fighter-panel-summary" ${active !== 'summary' ? 'hidden' : ''}><h3 class="profile-section-title">Resumen</h3>${renderLegacyDetails(fighter)}${recentFormSection(fighter)}<section class="official-facts"><dl>${facts.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value || 'No indicado')}</dd></div>`).join('')}</dl></section><div class="profile-combat-grid">${renderStanceDetails(fighter)}${renderMartialDetails(fighter)}</div>${renderChampionships(fighter)}${titles}<p class="data-note"><span>Fotografía:</span> ${photoCreditHTML(fighter)}. <span>El lugar de nacimiento no implica nacionalidad deportiva.</span></p></section>
    <section class="profile-section" id="fighter-panel-statistics" ${active !== 'statistics' ? 'hidden' : ''}><h3 class="profile-section-title">Estadísticas</h3>${renderExtendedFighterInfo(fighter, { ufcFirstRound: firstRoundInUfc(fighter) }) || '<p class="profile-empty">No hay estadísticas verificadas disponibles para este perfil.</p>'}</section>
    <section class="profile-section" id="fighter-panel-history" ${active !== 'history' ? 'hidden' : ''}><h3 class="profile-section-title">Historial</h3>${renderFighterHistory(fighter, events)}</section>
    <section class="profile-section" id="fighter-panel-videos" ${active !== 'videos' ? 'hidden' : ''}><h3 class="profile-section-title">Vídeos disponibles</h3><div class="profile-videos-body">${renderFighterVideos(fighter, videoEvents)}</div></section>
  </div>`;
}
