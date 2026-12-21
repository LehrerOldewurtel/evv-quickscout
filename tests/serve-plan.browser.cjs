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
  ['court-board.css', 'text/css'], ['matchplan.css', 'text/css'], ['quickscout-theme.css', 'text/css'], ['live-ux.css', 'text/css'],
  ['roster.js', 'text/javascript'], ['video-entry.js', 'text/javascript'], ['video-entry.css', 'text/css'],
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
  const menuActions = new Set(['#focusToggle','#scoreFix','#nextSet','#newMatch','#voiceBtn','#exportData','#importData','#printReport']);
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
async function confirmNextSet(page, press, firstServe) {
  await page.locator('#nsServeChoice').selectOption(firstServe);
  await press('#nsStart');
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const capture = async (page, name, selector) => {
  if (!evidence) return;
  const pathName = path.join(evidence, name + '.png');
  if (selector) await page.locator(selector).screenshot({ path: pathName });
  else await page.screenshot({ path: pathName });
};
const score = async page => {
  const { e, o } = await state(page);
  return `${e}:${o}`;
};

async function openOpponent(press) {
  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
}


test('Aufschlag-Matchplan: Zone, Art und Empfänger nach dem Aufschlag, Gegner-Libero-Automatik und Undo', async t => {
  const { page, press } = await open(t);
  // Fokus-Modus ist Standard: Matchplan-Leiste, Taktikfeld und Rallyliste sind ausgeblendet.
  assert.equal(await page.evaluate(() => document.body.classList.contains('focusMode')), false);
  await page.locator('#oppLibero1').fill('9');
  await press('#startServe');
  await openOpponent(press);
  for (const [position, number, role] of [[3, '3', 'MB'], [6, '6', 'MB'], [5, '5', 'AA']]) {
    await press(`[data-opp-player="${position}"]`);
    await page.locator('#oppPlayerNumber').fill(number);
    await page.locator('#oppPlayerRole').selectOption(role);
    await press('#saveOppPlayer');
  }
  await press('#oppClose');
  await press('[data-tab="rally"]');
  assert.equal(await page.evaluate(() => document.body.classList.contains('focusMode')), true);
  assert.equal(await page.locator('#recent').isVisible(), false);
  await press('#focusToggle');
  assert.equal(await page.locator('#recent').isVisible(), true);
  await press('#focusToggle');
  assert.equal(await page.locator('#recent').isVisible(), false);
  const team = async () => (await state(page)).opponentTeam;
  const idOf = async number => Object.values((await team()).players).find(player => player.number === number).id;
  assert.equal((await team()).replacement, null, 'ohne Rallye noch kein automatischer Eintritt');

  // Rallye 1: Zone und Art erst nach dem Aufschlag, Empfänger #5 mit A0.
  await press('[data-act="serve|IN"]');
  await press('[data-act="sz|5"]');
  await press('[data-act="sk|jumpFloat"]');
  assert.equal(await page.locator('[data-act="sz|5"]').getAttribute('aria-pressed'), 'true');
  await press('[data-act="or|#5|A0"]');
  let match = await state(page);
  const serve = match.rallies[0].chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([serve.serveKind, serve.serveTargetZone], ['jumpFloat', 5]);
  const reception = match.rallies[0].chain.find(contact => contact.type === 'Reception');
  assert.deepEqual([reception.player, reception.position], ['#5', 5]);
  assert.deepEqual(match.opponentTeam.replacement, { libero: await idOf('9'), replaced: await idOf('6'), pending: false });

  // Rallye 2: Art ist vorbelegt, Empfänger über die Position P1 ohne Nummer.
  await press('[data-act="serve|IN"]');
  assert.equal(await page.locator('[data-act="sk|jumpFloat"]').getAttribute('aria-pressed'), 'true');
  await press('[data-act="sz|7"]');
  await press('[data-act="orp|1|A0"]');
  match = await state(page);
  const second = match.rallies[1].chain.find(contact => contact.type === 'Reception');
  assert.equal(second.position, 1);
  assert.deepEqual(match.rallies[1].chain.find(contact => contact.type === 'Serve').serveTargetZone, 7);

  // Live-Hinweis beim nächsten Aufschlag und Matchplan-Tabelle.
  assert.match(await page.locator('.servePlanHint').innerText(), /Gegner R1/);
  await press('[data-tab="stats"]');
  const report = await page.locator('#servePlanReport').innerText();
  assert.match(report, /Unser Aufschlag/);
  assert.match(report, /2\/2/);
  await press('[data-tab="matchplan"]');
  assert.match(await page.locator('#matchplanServePlan').innerText(), /Bestes Ziel/i);
  await press('[data-tab="rally"]');

  // Undo nimmt die Rallye und den automatischen Libero-Eintritt sauber zurück.
  await press('#undo');
  assert.equal((await state(page)).rallies.length, 1);
  assert.equal((await team()).replacement?.libero, await idOf('9'));
  await press('#undo');
  assert.equal((await state(page)).rallies.length, 0);
  assert.equal((await team()).replacement, null);
});
