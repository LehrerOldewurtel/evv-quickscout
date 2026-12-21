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



test('Trikotnummern: Änderung im Kader gilt sofort im laufenden Spiel und übersteht Reload', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await page.evaluate(() => document.getElementById('kaderMore').click());
  const index = await page.$$eval('[data-kader-row]', rows => rows.findIndex(row => row.querySelector('input[id^="kaderName"]').value === 'Johann'));
  assert.ok(index >= 0);
  await page.fill(`#kaderNr${index}`, '77');
  await page.evaluate(() => document.getElementById('kaderSave').click());
  let state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.evvJerseys.johann, '77');
  await page.reload();
  await page.waitForFunction(() => window.EVV_QS_TEST?.state?.().started);
  state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.evvJerseys.johann, '77');
});

test('Trikotnummern: Dialog im Spiel speichert, auch nach Reload', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await page.evaluate(() => document.querySelector('[data-tab="lineup"]').click());
  await page.evaluate(() => document.getElementById('editEvvJerseys').click());
  await page.fill('#evvJersey-michael', '66');
  await page.click('#evvJerseyForm button[type=submit]');
  await page.reload();
  await page.waitForFunction(() => window.EVV_QS_TEST?.state?.().started);
  const state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.evvJerseys.michael, '66');
});
