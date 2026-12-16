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
  ['index.html', 'text/html'], ['app.js', 'text/javascript'], ['compact.js', 'text/javascript'],
  ['sw.js', 'text/javascript'], ['version.js', 'text/javascript'], ['styles.css', 'text/css'],
  ['manifest.webmanifest', 'application/manifest+json'],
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
  t.after(() => assert.deepEqual(errors, []));
  return { context, page, press: selector => touch ? page.locator(selector).tap() : page.locator(selector).click() };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const capture = async (page, name) => {
  if (evidence) await page.screenshot({ path: path.join(evidence, name + '.png') });
};
const score = async page => {
  const { e, o } = await state(page);
  return `${e}:${o}`;
};

async function openOpponent(press) {
  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
}

test('Gegnerboard: Touch-Eingabe, Sideout, Punktkorrektur, Undo und Reload', async t => {
  const { page, press } = await open(t, true);
  await press('#startServe');
  await openOpponent(press);
  await press('[data-opp-player="2"]');
  await page.locator('#oppPlayerNumber').fill('42');
  await page.locator('#oppPlayerRole').selectOption('Z');
  await press('#saveOppPlayer');
  assert.match(await page.locator('[data-opp-player="2"]').innerText(), /#42.*P2 · Z/s);
  await capture(page, 'gegneraufstellung-touch');
  await press('#oppClose');
  await press('[data-tab="rally"]');
  await press('[data-act="quick|Gegner"]');
  assert.equal((await state(page)).oppRot, 2);
  await openOpponent(press);
  assert.match(await page.locator('[data-opp-player="1"]').innerText(), /#42.*P1 · Z/s);
  await press('#oppClose');
  await press('#moreActions');
  await press('#scoreFix');
  await press('[data-f="o,1"]');
  assert.equal(await score(page), '0:2');
  assert.equal((await state(page)).oppRot, 2);
  await press('#undo');
  assert.equal(await score(page), '0:1');
  assert.equal((await state(page)).rallies.length, 1);
  await page.reload();
  await press('#undo');
  assert.equal(await score(page), '0:0');
  await openOpponent(press);
  assert.match(await page.locator('[data-opp-player="2"]').innerText(), /#42.*P2 · Z/s);
});

test('Libero-Bestätigung, Rallye-Abstand und regulärer Wechsel mit Rückwechsel', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await press('[data-act="liberoPlanner"]');
  await page.locator('#lpLib').selectOption('amar');
  await page.locator('#lpMB').selectOption('dirk');
  await capture(page, 'libero-eintritt');
  await press('#lpSave');
  assert.equal((await state(page)).liberoOnCourt, 'amar');
  await press('[data-act="liberoPlanner"]');
  await press('#lpReturn');
  assert.equal((await state(page)).liberoActive, true);
  await press('#lpCancel');
  await page.getByRole('button', { name: 'Quick Gegner', exact: true }).click();
  await press('[data-act="liberoPlanner"]');
  await press('#lpReturn');
  assert.equal((await state(page)).liberoActive, false);
  await press('#substitute');
  await page.locator('#subOut').selectOption('dirk');
  await page.locator('#subIn').selectOption('niklas');
  await press('#doSub');
  assert.ok((await state(page)).lineup.includes('niklas'));
  await press('#substitute');
  await page.locator('#subOut').selectOption('niklas');
  await page.locator('#subIn').selectOption('dirk');
  await press('#doSub');
  assert.deepEqual((await state(page)).events.map(event => event.type), ['libero', 'libero', 'sub', 'sub']);
});

test('Fünfsatzmatch mit Verlängerung und anschließendem Offline-Neuladen', async t => {
  const { context, page, press } = await open(t);
  await press('#startServe');
  const quick = async team => {
    await page.getByRole('button', { name: `Quick ${team}`, exact: true }).click();
  };
  const results = [[25, 0], [0, 25], [25, 0], [0, 25], [16, 14]];
  for (const [index, result] of results.entries()) {
    const [evv, opponent] = result;
    if (index === 4) {
      for (let point = 0; point < 14; point++) {
        await quick('EVV');
        await quick('Gegner');
      }
      await quick('EVV');
      assert.equal((await state(page)).setEnded, false);
      await quick('EVV');
    } else {
      for (let point = 0; point < evv + opponent; point++) await quick(evv ? 'EVV' : 'Gegner');
    }
    assert.equal(await score(page), `${evv}:${opponent}`);
    assert.equal((await state(page)).setEnded, true);
    if (index < 4) {
      await press('#nextSet');
      await press(index % 2 ? '#nsSrv' : '#nsRec');
      assert.equal(await score(page), '0:0');
    }
  }
  const finished = await state(page);
  assert.equal(finished.matchEnded, true);
  assert.deepEqual(finished.sets.map(set => [set.e, set.o]), results.slice(0, -1));
  await capture(page, 'spielende-fuenfter-satz');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  assert.deepEqual(await state(page), finished);
  await press('#moreActions');
  assert.equal(await page.locator('#moreActions').getAttribute('aria-expanded'), 'true');
});
