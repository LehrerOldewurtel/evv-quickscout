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



test('Libero pro Spiel: Felix ist Libero, Anmol spielt Außenangreifer', async t => {
  const { page, press } = await open(t);
  await page.selectOption('#evvLiberoSlot1', 'felix');
  // Anmol (Grundrolle L) steht jetzt als Feldspieler zur Wahl und wird auf P2 als AA aufgestellt.
  const p2Options = await page.locator('#ssP1 option').evaluateAll(options => options.map(o => o.value));
  assert.ok(p2Options.includes('amar'), 'Anmol muss als Feldspieler wählbar sein');
  const current = await page.locator('#ssP1').inputValue();
  await page.selectOption('#ssP1', 'amar');
  const roleP2 = await page.locator('#ssR1').inputValue();
  await press('#startServe');
  let state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.lineup[1], 'amar');
  assert.equal(state.liberoIds[0], 'felix');
  assert.ok(!state.liberoIds.includes('amar'));
  assert.equal(state.roles.amar, roleP2);
  assert.ok(!state.lineup.includes('felix'), 'Felix steht als Libero nicht in der Startsechs');
  // Nach dem Reload bleibt alles lesbar und gleich.
  await page.reload();
  await page.waitForFunction(() => window.EVV_QS_TEST?.state?.().started);
  state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.lineup[1], 'amar');
  assert.equal(state.liberoIds[0], 'felix');
  assert.ok(!state.liberoIds.includes('amar'));
  assert.notEqual(current, undefined);
});

test('Libero pro Spiel: gemeldeter Libero darf nicht zusätzlich in der Startsechs stehen', async t => {
  const { page, press } = await open(t);
  const p1 = await page.locator('#ssP0').inputValue();
  await page.selectOption('#evvLiberoSlot1', p1);
  await press('#startServe');
  const state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.started, false, 'Start mit Libero in der Startsechs muss abgelehnt werden');
});
