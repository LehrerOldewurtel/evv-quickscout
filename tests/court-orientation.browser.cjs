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



test('Aufstellung: Gegner gespiegelt (P1 oben links), Aufschläger markiert', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await openOpponent(press);
  for (const [position, number, role] of [[1, '8', 'Z'], [5, '10', 'AA']]) {
    await press(`[data-opp-player="${position}"]`);
    await page.locator('#oppPlayerNumber').fill(number);
    await page.locator('#oppPlayerRole').selectOption(role);
    await press('#saveOppPlayer');
  }
  await press('#oppClose');
  await press('[data-tab="lineup"]');
  const box = async label => page.locator(`#lineupCourt [aria-label*="${label}"]`).first().boundingBox();
  const setter = await box(' 8 ');
  const five = await box(' 10 ');
  const court = await page.locator('#lineupCourt svg').boundingBox();
  // Gegner blickt zum Netz: sein P1 (hinten rechts) erscheint aus EVV-Sicht oben links, P5 oben rechts.
  assert.ok(setter.x + setter.width / 2 < court.x + court.width / 2, 'Gegner-P1 muss links im Bild stehen');
  assert.ok(five.x + five.width / 2 > court.x + court.width / 2, 'Gegner-P5 muss rechts im Bild stehen');
  assert.ok(setter.y < court.y + court.height / 4, 'Gegner-P1 steht hinten (oben)');
  // Gegner schlägt auf (EVV nimmt an): genau ein Aufschläger, der Gegner-Zuspieler auf P1.
  assert.equal(await page.locator('#lineupCourt .evv-server-mark').count(), 1);
  assert.match(await page.locator('#lineupCourt [aria-label*="Aufschlag"]').first().getAttribute('aria-label'), /Gegner|8/);
});

test('Satzaufstellung korrigieren: Rotationen mit Läufer beschriftet, Läufer II wählbar', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await page.evaluate(() => document.getElementById('correctLineup').click());
  const labels = await page.locator('#csRot option').allInnerTexts();
  assert.ok(labels.every(label => /^R[1-6] · Zuspieler P[1-6] · Läufer [IV]+$/.test(label)), labels.join(' | '));
  const runnerTwo = labels.find(label => label.endsWith('Läufer II'));
  await page.selectOption('#csRot', runnerTwo.match(/^R(\d)/)[1]);
  // Zuspieler steht danach auf P2, sein Nachbar auf P1 – beim nächsten Sideout schlägt der Zuspieler auf.
  assert.equal(await page.locator('#csR1').inputValue(), 'Z');
  await press('#csStart');
  const state = await page.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(state.roles[state.lineup[1]], 'Z');
});
