const assert = require('node:assert/strict');
const { mkdir, readFile, writeFile, mkdtemp } = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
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

async function open(t, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext({ hasTouch: true, viewport, acceptDownloads: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const press = async selector => {
    if (['#exportData', '#importData', '#printReport'].includes(selector) && !await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
    return page.locator(selector).tap();
  };
  return { page, press };
}

// ---------- Unabhängige Prüfung dev.12 (synthetische Live-Abläufe) ----------
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const step = page => page.evaluate(() => window.EVV_QS_TEST.getDraft().step);
const act = (page, prefix) => page.locator(`#flow [data-act^="${prefix}"]`).first().tap();
const analysis = () => require('../scouting-analysis.js');

// EVV-Aufschlag, Gegnerangriff abgewehrt, EVV-Angriff vom Block berührt und selbst abgesichert,
// zweiter EVV-Angriff gehalten (Zone 5, Gegner D3), danach Gegnerfehler.
async function blockCoverRally(page, { beforeSecondAttack = null } = {}) {
  for (const prefix of ['serve|IN', 'or||A2', 'ob2|SET', 'os|', 'of|DEFENSE', 'ed|', 'b2|SET', 'es|', 'att|', 'fin|BLOCK_CONTINUE']) await act(page, prefix);
  assert.equal(await step(page), 'evvDefense');
  if (beforeSecondAttack) await beforeSecondAttack();
  for (const prefix of ['ed|', 'b2|SET', 'es|', 'att|', 'fin|CONTINUE', 'pz|5', 'od|D3', 'ob2|SET', 'os|', 'of|ERROR']) await act(page, prefix);
}

test('Befund: Live-Rallye mit Block-Abdeckung zählt die Gegnerabwehr nur beim zweiten Angriff', async t => {
  const { page } = await open(t);
  await page.locator('#startServe').tap();
  await blockCoverRally(page);
  const { rallies } = await state(page);
  assert.equal(rallies.length, 1);
  const plan = analysis().attackPlacement(rallies);
  assert.equal(plan.total, 2);
  assert.equal(plan.easy, 1, 'D3 gehört nur zum zweiten Angriff');
  assert.deepEqual(plan.positions.map(row => [row.key, row.total]), [['VI', 1]]);
});

test('Befund: Abwehrpositionen mitten im Rallye-Entwurf geändert gelten erst ab der nächsten Rallye', async t => {
  const { page } = await open(t);
  await page.locator('#startServe').tap();
  await blockCoverRally(page, { beforeSecondAttack: async () => {
    await page.locator('#moreActions').tap();
    await page.locator('#defenseMapMore').tap();
    await page.locator('#dmEVVL').selectOption('VI');
    await page.locator('#dmSave').tap();
  } });
  const match = await state(page);
  assert.equal(match.defenseMap.EVV.back.L, 'VI');
  // Die laufende Rallye hat ihre ersten Kontakte noch mit L → V erfasst; der Dialog verspricht „ab der nächsten Rallye“.
  assert.equal(match.rallies[0].defenseMap.EVV.back.L, 'V', 'laufende Rallye behält die Zuordnung vom Rallyebeginn');
});

test('Befund: Zone lässt sich nach der Abwehrbewertung nicht mehr nachtragen (D-Tasten stehen über dem Raster)', async t => {
  const { page } = await open(t);
  await page.locator('#startServe').tap();
  for (const prefix of ['serve|IN', 'or||A2', 'ob2|SET', 'os|', 'of|DEFENSE', 'ed|', 'b2|SET', 'es|', 'att|', 'fin|CONTINUE']) await act(page, prefix);
  const d3 = await page.locator('#flow [data-act="od|D3"]').boundingBox();
  const grid = await page.locator('.attackPlacementInline').boundingBox();
  // Angepasst nach der Behebung: Der Test hielt den fehlerhaften Ist-Zustand fest. Gefordert ist das Raster ÜBER den D-Tasten.
  assert.ok(grid.y < d3.y, 'Raster steht über den D-Tasten');
  // Natürliche Tippfolge von oben nach unten: erst D3, dann Zone.
  await act(page, 'od|D3');
  assert.equal(await step(page), 'oppBall2');
  assert.ok(await page.locator('#flow [data-act^="pz|"]').count() > 0, 'Zone nach D-Bewertung noch erfassbar');
  // Ergänzt: Die nachgetragene Zone landet am EVV-Angriff und an der Gegnerabwehr.
  await act(page, 'pz|5');
  const chain = (await page.evaluate(() => window.EVV_QS_TEST.getDraft())).chain;
  assert.equal(chain.findLast(contact => contact.side === 'EVV' && contact.type === 'Attack').placementZone, 5);
  assert.equal(chain.findLast(contact => contact.side === 'Gegner' && contact.type === 'Defense').defensePosition, 'VI');
});

test('Gegenprobe: Abwehrpositionen und Zielzone überstehen Undo, Reload sowie Export und Import', async t => {
  const { page } = await open(t);
  await page.locator('#startServe').tap();
  await page.locator('#moreActions').tap();
  await page.locator('#defenseMapMore').tap();
  await page.locator('#dmGegnerAA').selectOption('V');
  await page.locator('#dmSave').tap();
  await blockCoverRally(page);
  // Undo 1 nimmt die Rallye, Undo 2 die Zuordnung zurück.
  await page.locator('#undo').tap();
  let match = await state(page);
  assert.deepEqual([match.rallies.length, match.defenseMap.Gegner.back.AA], [0, 'V']);
  await page.locator('#undo').tap();
  match = await state(page);
  assert.equal(match.defenseMap.Gegner.back.AA, 'VI');
  assert.equal(match.events.filter(event => event.type === 'defenseMap').length, 0);
  // Erneut ändern, Zielzone 8, Reload.
  await page.locator('#moreActions').tap();
  await page.locator('#defenseMapMore').tap();
  await page.locator('#dmEVVMB').selectOption('VI');
  await page.locator('#dmSave').tap();
  await page.locator('[data-tab="matchplan"]').tap();
  await page.locator('#attackTargetZone').selectOption('8');
  await page.reload();
  match = await state(page);
  assert.deepEqual([match.defenseMap.EVV.back.MB, match.attackTargetZone], ['VI', 8]);
  // Export → neues Spiel → Import.
  await page.locator('[data-tab="rally"]').tap();
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
  const download = page.waitForEvent('download');
  await page.locator('#exportData').tap();
  const file = await (await download).path();
  const backup = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(backup.match.defenseMap.EVV.back.MB, 'VI');
  const copy = path.join(await mkdtemp(path.join(os.tmpdir(), 'qs-review12-')), 'backup.json');
  await writeFile(copy, JSON.stringify(backup));
  const { page: other } = await open(t);
  other.once('dialog', dialog => dialog.accept());
  if (!await other.locator('#extraActions').isVisible()) await other.locator('#moreActions').tap();
  const chooser = other.waitForEvent('filechooser');
  await other.locator('#importData').tap();
  await (await chooser).setFiles(copy);
  await other.waitForFunction(() => window.EVV_QS_TEST.state().started);
  const imported = await state(other);
  assert.deepEqual([imported.defenseMap.EVV.back.MB, imported.attackTargetZone], ['VI', 8]);
});

for (const viewport of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
  test(`Gegenprobe: Abwehrpositionen im Fokus-Modus erreichbar · ${viewport.width}x${viewport.height}`, async t => {
    const { page } = await open(t, viewport);
    assert.ok(await page.locator('#defenseMapSetup').isVisible());
    await page.locator('#startServe').tap();
    assert.match(await page.evaluate(() => document.body.className), /focusMode/);
    assert.equal(await page.locator('#defenseMapMore').isVisible(), false, 'nicht in der Live-Leiste');
    await page.locator('#moreActions').tap();
    await page.locator('#defenseMapMore').tap();
    const save = await page.locator('#dmSave').boundingBox();
    assert.ok(save && save.y + save.height <= viewport.height, 'Speichern ohne Scrollen sichtbar');
    await page.locator('#dmCancel').tap();
  });
}
