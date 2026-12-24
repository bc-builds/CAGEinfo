// Opens the real site in Chromium, on desktop and mobile, and fails on any visible breakage.
// Usage: node tests/browser-smoke.mjs http://127.0.0.1:8780
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8780';
const views = ['inicio', 'eventos', 'luchadores', 'rankings', 'laboratorio', 'pickem', 'rumores', 'guardados'];
const devices = { ordenador: { width: 1440, height: 900 }, movil: { width: 390, height: 844, isMobile: true, hasTouch: true } };
const problems = [];

const browser = await chromium.launch();
for (const [device, viewport] of Object.entries(devices)) {
  const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch });
  const report = message => problems.push(`[${device}] ${message}`);
  page.on('pageerror', error => report(`error de JavaScript: ${error.message}`));
  // Only the site's own files count; external photos or fonts may fail without breaking it.
  page.on('response', response => {
    if (response.url().startsWith(base) && response.status() >= 400) report(`${response.status()} en ${response.url().slice(base.length)}`);
  });
  for (const view of views) {
    await page.goto(`${base}/#${view}`);
    await page.waitForLoadState('networkidle').catch(() => {});
    const state = await page.evaluate(view => {
      const section = document.querySelector(`[data-view="${view}"]`);
      return { visible: Boolean(section && !section.hidden), text: (section?.innerText || '').trim().length,
               overflow: document.documentElement.scrollWidth - window.innerWidth };
    }, view);
    if (!state.visible) report(`#${view} no se muestra`);
    else if (state.text < 40) report(`#${view} aparece vacía`);
    if (state.overflow > 2) report(`#${view} se desborda ${state.overflow}px en horizontal`);
  }
  // Key interactions: a fighter profile and a fight card open with content.
  const step = async (label, action) => {
    try { await action(); } catch (error) { report(`${label}: ${error.message.split('\n')[0]}`); }
  };
  await step('la ficha de un luchador no se abre', async () => {
    await page.goto(`${base}/#luchadores`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-profile]:visible').first().click({ timeout: 5000 });
    await page.locator('#fighter-dialog[open] h2').first().waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });
  // Fighters of past seasons arrive in a light form: their cards show every field too.
  await step('las tarjetas de luchadores muestran datos sin definir', async () => {
    await page.goto(`${base}/#luchadores`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-catalog-view="cards"]').click({ timeout: 5000 });
    await page.locator('input[placeholder^="Nombre, apodo"]').fill('Tim Sylvia');
    await page.locator('#fighter-list .fighter-card [data-profile="ufc-tim-sylvia"]').first().waitFor({ timeout: 5000 });
    const text = await page.locator('#fighter-list').innerText();
    if (/undefined|null/.test(text)) throw new Error(text.replace(/\s+/g, ' ').slice(0, 200));
    await page.locator('input[placeholder^="Nombre, apodo"]').fill('');
    await page.locator('[data-catalog-view="compact"]').click({ timeout: 5000 });
  });
  await step('la cartelera de una velada no se abre', async () => {
    await page.goto(`${base}/#eventos`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-official-event]:visible').first().click({ timeout: 5000 });
    await page.locator('#event-dialog[open] .bout').first().waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });
  // From a card, a fighter; from the fighter's history, another card: each one opens in front of the other.
  await step('una velada del historial de un luchador se abre por detrás de su ficha', async () => {
    await page.goto(`${base}/#eventos`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-official-event]:visible').first().click({ timeout: 5000 });
    const first = await page.locator('#event-detail').getAttribute('data-official-event-id', { timeout: 5000 });
    await page.locator('#event-dialog [data-profile]:visible').first().click({ timeout: 5000 });
    await page.locator('#fighter-dialog[open] h2').first().waitFor({ timeout: 5000 });
    await page.locator('#fighter-dialog [data-profile-section="history"]').click({ timeout: 5000 });
    const other = page.locator(`#fighter-dialog [data-official-event]:visible:not([data-official-event="${first}"])`).first();
    if (!await other.count()) { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); return; }
    await other.click({ timeout: 5000 });
    // The card on top receives clicks: its first bout's fighter is reachable (it would be covered by the profile).
    await page.locator('#event-dialog [data-profile]:visible').first().click({ timeout: 5000, trial: true });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });
  // Notices and sections over open windows: a notice (toast) shown from a window is seen above it, and going to
  // another section leaves no window covering it.
  await step('un aviso o una sección queda por detrás de una ventana abierta', async () => {
    await page.goto(`${base}/#luchadores`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-profile]:visible').first().click({ timeout: 5000 });
    await page.locator('#fighter-dialog[open] [data-favorite]').first().click({ timeout: 5000 });
    const raised = await page.evaluate(() => typeof HTMLElement.prototype.showPopover !== 'function' || document.querySelector('#toast').matches(':popover-open'));
    if (!raised) throw new Error('el aviso no está en la capa de las ventanas');
    await page.evaluate(() => { location.hash = 'rankings'; });
    await page.waitForFunction(() => !document.querySelector('#fighter-dialog').open, null, { timeout: 5000 });
  });
  // A video playing in a window keeps playing when the data refreshes (every 5 minutes on the site).
  await step('una actualización de datos cierra el vídeo que se está viendo', async () => {
    await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.goto(`${base}/luchadores/charles-oliveira`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('#fighter-dialog [data-profile-section="videos"]').click({ timeout: 5000 });
    const play = page.locator('#fighter-dialog .bout-video-button:visible').first();
    await play.waitFor({ timeout: 5000 }).catch(() => {});
    if (!await play.count()) { await page.keyboard.press('Escape'); return; }   // No video for this fighter in the data.
    await play.click({ timeout: 5000 });
    await page.evaluate(() => document.dispatchEvent(new Event('octagon:rankings-updated')));
    await page.waitForTimeout(300);
    if (!await page.locator('#fighter-dialog iframe.bout-video-iframe').count()) throw new Error('el vídeo desaparece');
    await page.unroute(/youtube(-nocookie)?\.com/);
    await page.keyboard.press('Escape');
  });
  // The drop-downs open in a card («Dónde verla», «Añadir al calendario») stay open when the data refreshes.
  await step('una actualización de datos cierra los desplegables de una velada', async () => {
    await page.goto(`${base}/#eventos`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('[data-official-event]:visible').first().click({ timeout: 5000 });
    const tools = page.locator('#event-dialog details.event-tool');
    if (!await tools.count()) { await page.keyboard.press('Escape'); return; }   // A finished card has none.
    await tools.first().locator('summary').click({ timeout: 5000 });
    await page.evaluate(() => document.dispatchEvent(new Event('octagon:rankings-updated')));
    await page.waitForTimeout(300);
    if (!await tools.first().evaluate(d => d.open)) throw new Error('el desplegable se cierra');
    await page.keyboard.press('Escape');
  });
  // Switching language must translate the interface without errors.
  if (device === 'ordenador') await step('el cambio de idioma no se aplica', async () => {
    await page.selectOption('#language-select', 'en', { timeout: 5000 });
    await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 5000 });
  });
  await page.close();
}
await browser.close();

if (problems.length) {
  console.error(`La web tiene ${problems.length} problema(s):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`PASS: ${views.length} secciones en ordenador y móvil, ficha, cartelera, orden de las ventanas, avisos encima, vídeo y desplegables sin cortes e idioma sin errores`);
