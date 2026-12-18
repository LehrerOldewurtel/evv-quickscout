const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const mimeTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};
const schmidtSlot = '?spiel=tus-schmidt&gegner=TUS%20Schmidt&satz=2';
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const baseStorage = page => page.evaluate(() => localStorage.getItem('evvQuickScoutV2'));

test('Schmidt-Direktlink beginnt in Satz 2 und lässt gespeichertes Aachen im Basis-Slot intakt', async t => {
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const filename = path.resolve(app, pathname === '/' ? 'index.html' : pathname.slice(1));
    const mimeType = mimeTypes[path.extname(filename)];
    if (!filename.startsWith(app + path.sep) || !mimeType) return res.writeHead(404).end();
    try {
      const content = await readFile(filename);
      res.writeHead(200, { 'Content-Type': mimeType }).end(content);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/`;
  const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
  const browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const press = selector => page.locator(selector).tap();
  const evidence = process.env.QUICKSCOUT_SCREENSHOTS;
  if (evidence) await mkdir(evidence, { recursive: true });
  const capture = async (label, selector) => {
    if (evidence) await page.locator(selector).screenshot({ path: path.join(evidence, `${label}.png`) });
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const openMore = async () => {
    if (await page.locator('#moreActions').getAttribute('aria-expanded') !== 'true') await press('#moreActions');
  };

  const exportFixture = async () => {
    await openMore();
    const download = page.waitForEvent('download');
    await press('#exportData');
    return (await download).path();
  };
  const importFixture = async filename => {
    await openMore();
    const chooser = page.waitForEvent('filechooser');
    await press('#importData');
    await (await chooser).setFiles(filename);
  };

  await page.goto(base);
  await page.locator('#oppName').fill('SG Aachen');
  await page.locator('#startRotation').selectOption('R4');
  await page.locator('#ssP0').selectOption('lion');
  await page.locator('#ssServeChoice').selectOption('EVV');
  await page.reload();
  assert.equal((await state(page)).started, false);
  assert.equal(await page.locator('#oppName').inputValue(), 'SG Aachen');
  assert.equal(await page.locator('#startRotation').inputValue(), 'R4');
  assert.equal(await page.locator('#ssP0').inputValue(), 'lion');
  assert.equal(await page.locator('#ssServeChoice').inputValue(), 'EVV');
  await press('#ssStart');
  await press('[data-act="quick|EVV"]');
  await page.waitForFunction(() => window.EVV_QS_TEST.state().rallies.length === 1);
  const aachen = await state(page);
  assert.deepEqual([aachen.set, aachen.e, aachen.o], [1, 1, 0]);
  assert.equal(await page.locator('#oppNameHead').innerText(), 'SG Aachen');
  const savedAachen = await baseStorage(page);
  assert.ok(savedAachen);
  const aachenBackup = await exportFixture();

  const gameStatus = slot => page.locator(`#gamePicker [data-game-slot="${slot}"] .game-picker-status`);
  const switchTo = async slot => {
    await press(`#gamePicker a[data-game-slot="${slot}"]`);
    await page.waitForURL(url => url.pathname === '/' && (url.searchParams.get('spiel') || 'default') === slot);
    await page.waitForFunction(() => !!window.EVV_QS_TEST);
  };
  await press('#switchGame');
  assert.match(await gameStatus('default').innerText(), /Laufend.*Satz 1.*1:0/i);
  assert.match(await gameStatus('tus-schmidt').innerText(), /Noch nicht eingerichtet.*Satz 2/i);
  await switchTo('tus-schmidt');
  const setup = page.locator('#setup');
  await setup.waitFor({ state: 'visible' });
  assert.equal(await page.locator('#oppName').inputValue(), 'TUS Schmidt');
  assert.equal(await page.locator('#ssFirstSet').inputValue(), '2');
  assert.equal(await page.locator('#setBadge').innerText(), 'S2');
  assert.equal(await page.locator('#startRotation').inputValue(), 'R2');
  assert.equal(await page.locator('#ssServeChoice').inputValue(), '');
  assert.equal(await page.locator('#ssStart').isEnabled(), false);
  assert.equal(await page.locator('.appHeader .statusline').isVisible(), false);
  assert.equal(await page.locator('#ssServePreview .set-lineup-marker:visible').count(), 12);
  assert.equal(await page.locator('#ssPriorEvv').inputValue(), '');
  assert.equal(await page.locator('#ssPriorOpp').inputValue(), '');
  const empty = await state(page);
  assert.deepEqual([empty.set, empty.e, empty.o, empty.rallies.length], [2, 0, 0, 0]);
  assert.equal(await baseStorage(page), savedAachen);

  const evv = ['michael', 'johann', 'janik', 'arthur', 'jens', 'dirk'];
  const roles = ['AA1', 'Z', 'MB1', 'AA2', 'D', 'MB2'];
  for (const [index, player] of evv.entries()) await page.locator(`#ssP${index}`).selectOption(player);
  for (const [index, role] of roles.entries()) await page.locator(`#ssR${index}`).selectOption(role);
  await press('#ssOpponentSetup > summary');
  for (const [index, number] of ['8', '19', '30', '12', '16', '5'].entries()) {
    await page.locator(`#ssOppNumber${index}`).fill(number);
  }
  const preview = page.locator('#ssServePreview');
  await page.locator('#ssServeChoice').selectOption('EVV');
  assert.match(await preview.innerText(), /EVV Michael.*\(P1\).*Gegner-Sideout #19 \(P2\)/s);
  await page.locator('#ssServeChoice').selectOption('Gegner');
  assert.match(await preview.innerText(), /Gegner #8 \(P1\).*EVV-Sideout Johann.*\(P2\)/s);
  await press('#ssUseSchmidtScore');
  assert.equal(await page.locator('#ssPriorEvv').inputValue(), '24');
  assert.equal(await page.locator('#ssPriorOpp').inputValue(), '26');
  assert.equal((await state(page)).started, false);
  await capture('dev9-3-s2-vorschau', '#ssServePreview');
  await press('#switchGame');
  await switchTo('default');
  assert.deepEqual(await state(page), aachen);
  await press('#switchGame');
  assert.match(await gameStatus('tus-schmidt').innerText(), /Entwurf.*Satz 2/i);
  await capture('dev9-3-spielauswahl', '#modalBox');
  await switchTo('tus-schmidt');
  await page.reload();
  assert.equal((await state(page)).started, false);
  assert.equal(await page.locator('#ssServeChoice').inputValue(), 'Gegner');
  assert.equal(await page.locator('#startRotation').inputValue(), 'R2');
  assert.equal(await page.locator('#ssPriorEvv').inputValue(), '24');
  assert.equal(await page.locator('#ssPriorOpp').inputValue(), '26');
  assert.deepEqual(await Promise.all(evv.map((_, i) => page.locator(`#ssP${i}`).inputValue())), evv);
  assert.deepEqual(await Promise.all(evv.map((_, i) => page.locator(`#ssOppNumber${i}`).inputValue())), ['8', '19', '30', '12', '16', '5']);
  assert.match(await preview.innerText(), /Gegner #8 \(P1\).*EVV-Sideout Johann.*\(P2\)/s);
  const secondTab = await context.newPage();
  await secondTab.goto(base + schmidtSlot);
  assert.equal(await secondTab.locator('#ssServeChoice').inputValue(), 'Gegner');
  await press('#ssStart');
  await setup.waitFor({ state: 'hidden' });
  const opening = await state(page);
  assert.deepEqual([opening.set, opening.recordedFromSet, opening.e, opening.o, opening.rot, opening.serving],
    [2, 2, 0, 0, 2, false]);
  assert.deepEqual(opening.priorSetResult, { e: 24, o: 26 });
  assert.deepEqual(opening.sets, []);
  assert.deepEqual(opening.rallies, []);
  assert.deepEqual(opening.setStart.lineup, evv);
  assert.equal(await page.locator('.appHeader .statusline').isVisible(), true);
  assert.match(await page.locator('#serverText').innerText(), /TUS Schmidt.*#8/);
  assert.match(await page.locator('#setterPosition').innerText(), /P2.*Läufer II/);
  await secondTab.locator('#ssServeChoice').selectOption('EVV');
  await secondTab.locator('#ssStart').tap();
  assert.match(await secondTab.locator('#toast').innerText(), /in einem anderen Tab gestartet/);
  await secondTab.reload();
  assert.deepEqual(await state(secondTab), opening);
  await secondTab.close();

  await press('[data-act="pickReception|michael"]');
  await press('[data-act="rec|michael|A0"]');
  const probe = await state(page);
  assert.deepEqual(probe.rallies.map(rally => [rally.set, rally.evvSetterPosition, rally.reception]), [[2, 2, 'A0']]);
  await press('[data-tab="stats"]');
  await press('[data-view="match"]');
  const training = page.locator('#trainingReport');
  assert.equal(await training.getAttribute('data-set'), 'match');
  assert.deepEqual(await Promise.all(['reception', 'serve', 'defense'].map(topic =>
    training.locator(`[data-training-topic="${topic}"]`).getAttribute('data-sample-size'))), ['1', '0', '0']);
  assert.match(await page.locator('#analysisCoverage').innerText(), /Satz 1.*24:26.*nur Ergebnis/is);
  await capture('dev9-3-trainingsanalyse', '#trainingReport');
  await press('[data-view="live"]');
  await press('[data-tab="rally"]');
  await press('#undo');
  const reset = await state(page);
  assert.deepEqual([reset.set, reset.e, reset.o, reset.rallies.length], [2, 0, 0, 0]);
  assert.deepEqual(reset.priorSetResult, { e: 24, o: 26 });

  await press('[data-act="opponentServeError|OUT"]');
  await page.waitForFunction(() => window.EVV_QS_TEST.state().rallies.length === 1);
  const schmidt = await state(page);
  assert.deepEqual([schmidt.set, schmidt.e, schmidt.o, schmidt.rot, schmidt.serving], [2, 1, 0, 3, true]);
  assert.match(await page.locator('#serverText').innerText(), /Johann/);
  await page.reload();
  assert.equal(await page.locator('#oppNameHead').innerText(), 'TUS Schmidt');
  assert.deepEqual(await state(page), schmidt);
  assert.equal(await baseStorage(page), savedAachen);

  const schmidtBackup = await exportFixture();
  await press('[data-act="quick|EVV"]');
  await page.waitForFunction(() => window.EVV_QS_TEST.state().e === 2);
  page.once('dialog', dialog => dialog.accept());
  await importFixture(schmidtBackup);
  await page.waitForFunction(() => window.EVV_QS_TEST.state().e === 1);
  assert.deepEqual(await state(page), schmidt);
  assert.equal(await baseStorage(page), savedAachen);

  await importFixture(aachenBackup);
  await page.waitForFunction(() => /Import fehlgeschlagen/i.test(document.getElementById('toast').textContent));
  assert.equal(await page.locator('#oppNameHead').innerText(), 'TUS Schmidt');
  assert.deepEqual(await state(page), schmidt);
  assert.equal(await baseStorage(page), savedAachen);
  await press('[data-tab="stats"]');
  await press('[data-view="match"]');
  assert.match(await page.locator('#analysisCoverage').innerText(), /Satz 1.*24:26.*nur Ergebnis/is);

  await page.goto(base);
  assert.equal(await page.locator('#oppNameHead').innerText(), 'SG Aachen');
  assert.deepEqual(await state(page), aachen);
  await page.goto(base + schmidtSlot);
  assert.equal(await page.locator('#oppNameHead').innerText(), 'TUS Schmidt');
  assert.deepEqual(await state(page), schmidt);

  const fixture = await browser.newPage();
  await fixture.goto(base);
  await fixture.locator('#oppName').fill('Schmidt');
  await fixture.locator('#ssServeChoice').selectOption('Gegner');
  await fixture.locator('#ssStart').click();
  await fixture.evaluate(() => {
    for (let point = 0; point < 25; point++) window.EVV_QS_TEST.commit('Gegner', { event: 'Quick' });
  });
  assert.equal((await state(fixture)).setEnded, true);
  await fixture.locator('#moreActions').click();
  const beforeImport = fixture.waitForEvent('download');
  await fixture.locator('#exportData').click();
  const firstSetBackup = await (await beforeImport).path();

  // Use a separate empty slot to exercise importing a completed first set.
  await page.goto(base + schmidtSlot.replace('tus-schmidt', 'schmidt-mit-satz1'));
  await importFixture(firstSetBackup);
  await page.locator('#nsStart').waitFor({ state: 'visible' });
  assert.deepEqual([(await state(page)).set, (await state(page)).o], [1, 25]);
  await page.locator('#nsRot').selectOption('2');
  await page.locator('#nsServeChoice').selectOption('Gegner');
  await press('#nsStart');
  const continued = await state(page);
  assert.deepEqual([continued.set, continued.e, continued.o, continued.rot], [2, 0, 0, 2]);
  assert.equal(continued.sets[0].rallies.length, 25);
  assert.equal(await baseStorage(page), savedAachen);
});
