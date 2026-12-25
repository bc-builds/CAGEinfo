import { getLocale } from "./i18n.js";
import { fighterInfo } from "./fighter-info-data.js";
import { escapeHTML as esc } from "./utils.js";
import { formatLength, formatWeight } from "./units.js";
import { isDeceased, lifeYears, lifeYearsLabel } from "./fighter-memorial.js";

// The few fighters without a readable UFC.com profile come from ESPN: every text names the source it really has.
export const isEspnProfile = fighter => /^https:\/\/www\.espn\.com\//.test(fighter?.source || '');
// Where the record comes from when it is not the profile's own source (docs/FIGHTER_RECORDS.md).
function recordSource(fighter) {
  const url = fighter.recordSourceUrl || (isEspnProfile(fighter) ? fighter.source : '');
  return /^https:\/\//.test(url) ? ` · <a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>Fuente del récord</span>: <span translate="no">${esc(fighter.recordSourceUrl ? fighter.recordSource : 'ESPN')}</span> ›</a>` : '';
}

const numbers = { format: value => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 }).format(value) };
function value(number, unit = "") {
  return typeof number === "number" && Number.isFinite(number)
    ? `${numbers.format(number)}${unit}` : "No indicado";
}
function dateLabel(date) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString(getLocale(), {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}
export function renderFighterConsultation(fighter) {
  if (fighter.recordConsultedAt) {
    const timestamp = new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(fighter.recordConsultedAt));
    return `<p class="data-note"><small>Última consulta de récord y estadísticas: ${esc(timestamp)} · UFC.com</small></p>`;
  }
  const stats = fighter.info || fighterInfo[fighter.id];
  return `<p class="data-note"><small>Última consulta · Récord: ${esc(dateLabel(fighter.recordCheckedOn || fighter.consulted))}${stats?.consulted ? ` · Estadísticas: ${esc(dateLabel(stats.consulted))}` : ""}${recordSource(fighter)}</small></p>`;
}

function facts(rows) {
  return `<dl>${rows.map(([label, text]) => `<div><dt>${esc(label)}</dt><dd>${esc(text)}</dd></div>`).join("")}</dl>`;
}

// ufcFirstRound: CageInfo's own count (recent-form.js), only shown when the profile does not publish the figure.
export function renderExtendedFighterInfo(fighter, { ufcFirstRound = null } = {}) {
  const info = fighter.info || fighterInfo[fighter.id];
  if (!info) return "";
  const espn = isEspnProfile(fighter);
  const biography = [
    isDeceased(fighter) ? [lifeYearsLabel(fighter), lifeYears(fighter)] : ["Edad en la consulta", value(info.age, " años")],
    ["Equipo / gimnasio", info.gym || "No indicado"],
    ["Peso del perfil", formatWeight(info.weightKg, "No indicado")],
    ["Alcance de pierna", formatLength(info.legReachCm, "No indicado")],
    ["Debut en UFC", info.debut ? dateLabel(info.debut) : "No indicado"],
  ];
  const striking = [
    ["Golpes significativos conectados / min", value(info.strikesLanded)],
    ["Golpes significativos recibidos / min", value(info.strikesAbsorbed)],
    ["Precisión de golpeo", value(info.strikingAccuracy, " %")],
    ["Defensa de golpeo", value(info.strikingDefense, " %")],
    ["Knockdowns / 15 min", value(info.knockdownAverage)],
  ];
  const grappling = [
    ["Derribos / 15 min", value(info.takedownAverage)],
    ["Precisión de derribos", value(info.takedownAccuracy, " %")],
    ["Defensa de derribos", value(info.takedownDefense, " %")],
    ["Intentos de sumisión / 15 min", value(info.submissionAverage)],
  ];
  const counted = typeof info.firstRoundFinishes !== "number" && ufcFirstRound !== null;
  const finishes = [
    ["Victorias por KO / TKO", value(info.koWins)],
    ["Victorias por sumisión", value(info.submissionWins)],
    counted ? ["Finalizaciones en el primer asalto en UFC", value(ufcFirstRound)] : ["Finalizaciones en el primer asalto", value(info.firstRoundFinishes)],
  ];
  return `<section class="official-facts extended-fighter-info" aria-label="Trayectoria y estadísticas oficiales">
    <span class="badge orange">${espn ? "TRAYECTORIA Y ESTADÍSTICAS" : "TRAYECTORIA Y ESTADÍSTICAS UFC"}</span>
    <h3>Más sobre ${esc(fighter.first)}</h3>${facts(biography)}
    <h3>Golpeo</h3>${facts(striking)}
    <h3>Derribos y sumisiones</h3>${facts(grappling)}
    <h3>Finalizaciones</h3>${facts(finishes)}
    ${info.winsSource ? `<p><span>Victorias por KO / TKO y por sumisión</span> · <a class="text-link" href="${esc(info.winsSource)}" target="_blank" rel="noopener noreferrer">Fuente: ESPN ›</a></p>` : ""}
    <p>Golpes significativos: golpes a distancia y golpes de potencia en clinch o suelo. La defensa indica el porcentaje de intentos rivales que no conectan. Las medias de derribos, intentos de sumisión y knockdowns se expresan por 15 minutos.</p>
    <p>Las finalizaciones son los totales que publica el perfil; pueden abarcar combates fuera de UFC. ${isDeceased(fighter) ? "El peso corresponde" : "La edad y el peso corresponden"} a esta copia del perfil.</p>
    ${counted ? "<p>Las finalizaciones en el primer asalto, en cambio, las cuenta CageInfo con sus combates en UFC; el perfil no publica ese dato.</p>" : ""}
    <p>Consulta: ${esc(dateLabel(info.consulted))} · Copia fechada · <a class="text-link" href="${esc(info.source)}" target="_blank" rel="noopener noreferrer">${espn ? "Fuente: perfil en ESPN ›" : "Fuente: perfil oficial UFC ›"}</a></p>
    ${info.statisticsConsulted ? `<p>Estadísticas actualizadas: ${esc(dateLabel(info.statisticsConsulted))} · <a class="text-link" href="${esc(info.statisticsSource)}" target="_blank" rel="noopener noreferrer">${/^https?:\/\/(www\.)?ufcstats\.com\//.test(info.statisticsSource || '') ? 'Fuente: UFC Stats ›' : espn ? 'Fuente: ESPN ›' : 'Fuente: UFC ›'}</a></p>` : ""}
  </section>`;
}
