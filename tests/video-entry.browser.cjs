const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { after, before, test } = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
const evidence = process.env.QUICKSCOUT_SCREENSHOTS;
const assets = new Map([
  ['index.html', 'text/html'], ['spiel.html', 'text/html'], ['start.html', 'text/html'], ['app.js', 'text/javascript'], ['compact.js', 'text/javascript'],
  ['sw.js', 'text/javascript'], ['version.js', 'text/javascript'], ['styles.css', 'text/css'],
  ['manifest.webmanifest', 'application/manifest+json'],
  ['formationen.js', 'text/javascript'], ['court-board.js', 'text/javascript'],
  ['scouting-analysis.js', 'text/javascript'], ['coaching.js', 'text/javascript'], ['matchplan.js', 'text/javascript'],
  ['court-board.css', 'text/css'], ['matchplan.css', 'text/css'], ['quickscout-theme.css', 'text/css'],
  ['roster.js', 'text/javascript'], ['video-entry.js', 'text/javascript'], ['video-entry.css', 'text/css'],
  ['live-ux.css', 'text/css'],
]);
let server;
let browser;
let base;

before(async () => {
  if (evidence) await mkdir(evidence, { recursive: true });
  server = http.createServer(async (req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!assets.has(file)) return res.writeHead(404).end();
    try {
      res.writeHead(200, { 'Content-Type': assets.get(file) }).end(await readFile(path.join(app, file)));
    } catch (error) {
      res.destroy(error);
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, touch = false) {
  const context = await browser.newContext(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  // These legacy paths explicitly exercise manual replacements. The hall suite
  // exercises the new automatic setting using the same real setup.
  await page.locator('#ssAutoLibero').uncheck();
  t.after(() => assert.deepEqual(errors, []));
  const activate = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const menuActions = new Set(['#videoEntryToggle','#focusToggle','#scoreFix','#nextSet','#newMatch','#voiceBtn','#exportData','#importData','#printReport']);
  const liveOptions = new Set(['#rallyLibero','[data-act="liberoPlanner"]','[data-act="opponentLibero"]','[data-act="serveScout"]']);
  async function press(selector) {
    if (menuActions.has(selector) && !await page.locator('#extraActions').isVisible()) await activate('#moreActions');
    const options = page.locator('#liveOptions summary');
    if (liveOptions.has(selector) && await options.isVisible() && !await page.locator('#liveOptions[open]').count()) {
      await activate('#liveOptions summary');
    }
    return activate(selector);
  }
  return { context, page, press };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const draft = page => page.evaluate(() => window.EVV_QS_TEST.getDraft());
const key = (page, name) => page.keyboard.press(name);

test('Video-Nacherfassung: Kürzel erfassen eine komplette EVV-Aufschlag-Rallye mit Videozeit, Undo und Reload', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  assert.equal(await page.locator('#videoEntryBar').isVisible(), false, 'Leiste ist ohne Modus verborgen');
  await press('#videoEntryToggle');
  assert.equal(await page.locator('#videoEntryToggle').textContent(), 'Video-Nacherfassung: an');
  assert.equal(await page.locator('#videoEntryBar').isVisible(), true);
  assert.equal(await page.evaluate(() => localStorage.getItem('qs.videoEntry')), '1');

  // Videozeit eintragen, Enter beendet die Eingabe; Tippen im Feld löst keine Kürzel aus.
  await page.locator('#videoTimeInput').click();
  await page.keyboard.type('1:05+');
  assert.equal((await state(page)).rallies.length, 0, 'Plus im Eingabefeld darf keinen Punkt erfassen');
  await page.locator('#videoTimeInput').fill('1:05');
  await key(page, 'Enter');
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'videoTimeInput');
  assert.equal(await page.locator('#videoTimeInput').inputValue(), '01:05');

  // K2: Leertaste = Im Spiel, danach Zone, Art, Empfänger und Qualität per Tastatur.
  await key(page, 'Space');
  assert.equal((await draft(page)).step, 'oppReception');
  await key(page, '5');
  assert.equal(await page.locator('[data-act="sz|5"]').getAttribute('aria-pressed'), 'true');
  await key(page, 'w');
  assert.equal(await page.locator('[data-act="sk|jumpFloat"]').getAttribute('aria-pressed'), 'true');
  await key(page, 'ArrowDown');
  await key(page, 'ArrowDown');
  const selected = page.locator('.oppReceptionRows .row.veSelected');
  assert.equal(await selected.count(), 1, 'genau eine Empfängerzeile ist markiert');
  const expectedAct = await selected.locator('[data-act$="|A0"]').getAttribute('data-act');
  assert.match(await page.locator('#videoEntryContext').textContent(), /Qualität/);
  // Ziffern bedeuten jetzt Qualität: 0 = A0, direkter EVV-Punkt.
  await key(page, '0');
  let match = await state(page);
  assert.equal(match.rallies.length, 1);
  const rally = match.rallies[0];
  assert.equal(rally.winner, 'EVV');
  assert.equal(rally.videoTime, 65);
  const serve = rally.chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([serve.serveTargetZone, serve.serveKind], [5, 'jumpFloat']);
  const reception = rally.chain.find(contact => contact.type === 'Reception');
  assert.equal(rally.reception, 'A0');
  if (expectedAct.startsWith('orp|')) assert.equal(reception.position, Number(expectedAct.split('|')[1]));
  // Die Zeit gilt nur für diese Rallye: Feld wird geleert, der letzte Wert steht als Platzhalter.
  assert.equal(await page.locator('#videoTimeInput').inputValue(), '');
  assert.match(await page.locator('#videoTimeInput').getAttribute('placeholder'), /zuletzt 01:05/);

  // Backspace = Undo
  await key(page, 'Backspace');
  match = await state(page);
  assert.equal(match.rallies.length, 0);
  assert.equal(`${match.e}:${match.o}`, '0:0');

  // Escape hebt die Zeilenwahl auf und geht dann einen Schritt zurück.
  await key(page, 'Space');
  await key(page, 'ArrowUp');
  assert.equal(await page.locator('.oppReceptionRows .row.veSelected').count(), 1);
  await key(page, 'Escape');
  assert.equal(await page.locator('.oppReceptionRows .row.veSelected').count(), 0);
  await key(page, '7');
  assert.equal(await page.locator('[data-act="sz|7"]').getAttribute('aria-pressed'), 'true', 'ohne Zeilenwahl ist die Ziffer wieder Zone');
  // Zurück folgt dem vorhandenen Entwurfsverlauf, bis der Aufschlag wieder offen ist.
  for (let i = 0; i < 5 && (await draft(page)).step; i++) await key(page, 'Escape');
  assert.equal((await draft(page)).step, undefined);

  // Quick-Punkte, Gegner-Aufschlagfehler und EVV-Annahme im K1.
  await page.locator('#videoTimeInput').fill('2:10');
  await key(page, 'Enter');
  await key(page, '+');
  // Ein fokussierter Button (hier Undo) darf die Leertaste nicht zusätzlich auslösen.
  await page.locator('#undo').focus();
  await key(page, 'Space');
  assert.equal((await state(page)).rallies.length, 1, 'Undo wurde nicht ausgelöst');
  assert.equal((await draft(page)).step, 'oppReception');
  for (let i = 0; i < 5 && (await draft(page)).step; i++) await key(page, 'Escape');
  await page.locator('#videoTimeInput').fill('');
  await key(page, 'Enter');
  await key(page, '-');
  match = await state(page);
  assert.equal(`${match.e}:${match.o}`, '1:1');
  assert.equal(match.rallies[0].videoTime, 130);
  assert.equal(Object.hasOwn(match.rallies[1], 'videoTime'), false, 'ohne Videozeit kein Feld');
  assert.equal(match.serving, false);
  await key(page, 'o');
  match = await state(page);
  assert.equal(match.rallies.at(-1).chain[0].serveError, 'OUT');
  await key(page, '-');
  await key(page, '1');
  assert.equal((await draft(page)).step, 'evvReceptionGrade');
  await key(page, '3');
  match = await draft(page);
  assert.deepEqual([match.step, match.reception], ['evvBall2', 'A3']);
  await key(page, 'Escape');
  assert.equal((await draft(page)).step, 'evvReceptionGrade');
  await key(page, 'Backspace');
  assert.equal((await draft(page)).step, undefined);

  // Reload: Modus und gespeicherte Videozeit bleiben erhalten.
  await page.reload();
  assert.equal(await page.locator('#videoEntryBar').isVisible(), true);
  match = await state(page);
  assert.equal(match.rallies[0].videoTime, 130);
  assert.equal(match.rallies.length, 4);

  // Kürzelleiste ein- und ausklappen.
  await page.locator('#videoEntryBarToggle').click();
  assert.equal(await page.locator('#videoEntryKeys').isVisible(), false);
  await page.locator('#videoEntryBarToggle').click();
  assert.equal(await page.locator('#videoEntryKeys').isVisible(), true);
});

test('Video-Nacherfassung: ohne Modus reagieren die Tasten nicht', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  for (const name of ['Space', 'a', 'o', '+', '-', '5', 'Backspace']) await key(page, name);
  const match = await state(page);
  assert.equal(match.rallies.length, 0);
  assert.equal(`${match.e}:${match.o}`, '0:0');
  assert.equal((await draft(page)).step, undefined);
  assert.equal(await page.locator('#videoEntryBar').isVisible(), false);
});
