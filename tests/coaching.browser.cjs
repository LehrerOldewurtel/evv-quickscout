const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { existsSync } = require('node:fs');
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

async function open(t, touch = false, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext(touch ? { hasTouch: true, viewport } : { viewport });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const activate = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const menuActions = new Set(['#coachTipsToggle','#videoEntryToggle','#focusToggle','#scoreFix','#nextSet','#newMatch','#voiceBtn','#exportData','#importData','#printReport']);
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
const shot = async (page, name) => { if (evidence) await page.screenshot({ path: path.join(evidence, `dev14-tipps-${name}.png`) }); };
const liveTip = page => page.locator('#coachLiveTip');

// Erster Annehmer der K1-Ansicht
async function firstReceiver(page) {
  const act = await page.locator('[data-act^="pickReception|"]').first().getAttribute('data-act');
  return act.split('|')[1];
}
async function receive(page, press, id, grade) {
  await press(`[data-act="pickReception|${id}"]`);
  await press(`[data-act="rec|${id}|${grade}"]`);
}

for (const [label, touch, viewport] of [['quer', false, { width: 1180, height: 820 }], ['hoch', true, { width: 820, height: 1180 }]]) {
  test(`Coaching-Tipps live, Auszeit, Satzpause und Schalter (${label})`, async t => {
    const { page, press } = await open(t, touch, viewport);
    await press('#startServe');
    assert.equal(await liveTip(page).count(), 0, 'ohne Daten kein Tipp');
    // EVV-Aufschlagfehler → Gegner schlägt auf, EVV in K1.
    await press('[data-act="serve|OUT"]');
    const lion = await firstReceiver(page);
    await receive(page, press, lion, 'A0');
    assert.equal(await liveTip(page).count(), 0, 'eine schwache Annahme ist noch kein Muster');
    await receive(page, press, lion, 'A1');
    // A1 läuft weiter: offene Rallye zeigt keinen Tipp.
    assert.equal(await liveTip(page).count(), 0, 'in offener Rallye kein Tipp');
    await press('[data-act="b2|OVER"]');
    await page.locator('[data-act^="b2p|"]').first().click();
    await press('[data-act="b2r|ERROR"]');
    await receive(page, press, lion, 'A0');
    // Zwischen den Ballwechseln: genau eine Zeile, wichtigster Tipp = wackelnde Annahme.
    await liveTip(page).waitFor();
    assert.equal(await liveTip(page).count(), 1);
    assert.equal(await liveTip(page).getAttribute('data-tip-type'), 'wobble');
    assert.match(await liveTip(page).innerText(), /wackelt in der Annahme · letzte 3: 3× A0\/A1 \(davon 2× A0\)/);
    // Während der Erfassung (Annahmequalität gewählt) verschwindet die Zeile.
    await press(`[data-act="pickReception|${lion}"]`);
    assert.equal(await liveTip(page).count(), 0);
    await press('[data-act="back"]');
    assert.equal(await liveTip(page).count(), 1);
    await shot(page, `live-${label}`);

    // Blocksituation am EVV-Angriff (optional), dann Angriffsfehler.
    const other = await page.locator('[data-act^="pickReception|"]').nth(1).getAttribute('data-act');
    await receive(page, press, other.split('|')[1], 'A3');
    await press('[data-act="b2|SET"]');
    await page.locator('[data-act^="es|IV"]').first().click();
    await page.locator('[data-act^="att|"]').first().click();
    assert.equal(await page.locator('[data-act="oc|line"]').isDisabled(), true, 'Linie/Diagonal erst nach Einer oder Doppel');
    const height = (await page.locator('[data-act="ob|2"]').boundingBox()).height;
    assert.ok(height >= 48, `Touch-Ziel ${height}px`);
    // Prüfbefund N1: Blocksituation steht über den Ergebnis-Buttons, im Querformat in einer Zeile.
    const blockBox = await page.locator('.blockSituationInline').boundingBox();
    const resultTop = Math.min(...await page.locator('#flow [data-act^="fin|"]').evaluateAll(list => list.map(element => element.getBoundingClientRect().top)));
    assert.ok(blockBox.y + blockBox.height <= resultTop + 1, 'Block vor dem Ergebnis');
    if (label === 'quer') {
      const tops = await page.locator('.blockSituationInline button, .blockSituationInline .serveInlineLabel').evaluateAll(list => list.map(element => {
        const rect = element.getBoundingClientRect(); return rect.top + rect.height / 2;
      }));
      assert.ok(Math.max(...tops) - Math.min(...tops) < 4, `eine Zeile: ${tops.join(', ')}`);
      const fits = await page.locator('.blockSituationInline').evaluate(group => {
        const flow = document.getElementById('flow').getBoundingClientRect();
        return [...group.querySelectorAll('button')].every(button => {
          const rect = button.getBoundingClientRect();
          return rect.right <= flow.right + 1 && button.scrollWidth <= button.clientWidth + 1 && rect.height < 60;
        });
      });
      assert.ok(fits, 'Blockbuttons vollständig sichtbar, einzeilig beschriftet');
    }
    await press('[data-act="ob|2"]');
    await press('[data-act="oc|line"]');
    assert.equal(await page.locator('[data-act="oc|line"]').getAttribute('aria-pressed'), 'true');
    await shot(page, `block-${label}`);
    await press('[data-act="fin|ERROR"]');
    let match = await state(page);
    const attack = match.rallies.at(-1).chain.find(contact => contact.side === 'EVV' && contact.type === 'Attack');
    assert.deepEqual(attack.oppBlock, { count: 2, closed: 'line' });

    // Auszeit: Tipps oben, höchstens vier Zeilen.
    await press('#timeout');
    await press('#toEVV');
    const box = page.locator('#coachTimeout');
    await box.waitFor();
    const rows = await box.locator('li').count();
    assert.ok(rows >= 1 && rows <= 4, `${rows} Zeilen`);
    assert.match(await box.innerText(), /wackelt in der Annahme/);
    const order = await page.evaluate(() => {
      const tips = document.getElementById('coachTimeout'), quick = document.getElementById('timeoutQuick');
      return !!(tips.compareDocumentPosition(quick) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.ok(order, 'Tipps stehen über den Sofort-Hinweisen');
    await shot(page, `auszeit-${label}`);
    await press('#timeoutClose');

    // Schalter unter Mehr: aus → keine Zeile, an → Zeile wieder da (gespeichert pro Gerät).
    await press('#coachTipsToggle');
    assert.equal(await page.locator('#coachTipsToggle').textContent(), 'Coaching-Tipps: aus');
    assert.equal(await liveTip(page).count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('qs.coachTips')), '0');
    await page.reload();
    assert.equal(await liveTip(page).count(), 0, 'Schalter bleibt nach Reload aus');
    await press('#coachTipsToggle');
    assert.equal(await page.locator('#coachTipsToggle').textContent(), 'Coaching-Tipps: an');
    await liveTip(page).waitFor();

    // Satzende: Satzpause-Ansicht mit Tipps.
    while (!(await state(page)).setEnded) await press('[data-act="quick|Gegner"]');
    const setBreak = page.locator('#coachSetBreak');
    await setBreak.waitFor();
    assert.match(await setBreak.innerText(), /Coaching-Tipps · Satz 1/);
    assert.match(await setBreak.innerText(), /wackelt in der Annahme/);
    assert.ok(await setBreak.locator('li').count() <= 4);
    await shot(page, `satzpause-${label}`);

    // Analyse: Übergang, Mitte und Block mit der erfassten Blocksituation.
    await press('[data-tab="stats"]');
    assert.match(await page.locator('#coachingReport').innerText(), /IV · Doppelblock Linie zu/);
  });
}

// Prüfbefund H1: Analyse-Block „Übergang“ und „K3 · Gegenangriff nach Abwehr“ zeigen dieselben K3-Werte (Satz-1-Export Schmidt).
const exportPath = '/home/claude/satz1-schmidt.json';
test('Übergang K3 = „K3 · Gegenangriff nach Abwehr“ (Satz-1-Export Schmidt, nach Import)', { skip: !existsSync(exportPath) && 'Export nicht vorhanden' }, async t => {
  const { page, press } = await open(t, true, { width: 820, height: 1180 });
  page.on('dialog', dialog => dialog.accept());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.EVV_QS_TEST.importData())]);
  await chooser.setFiles(exportPath);
  await page.locator('#coachSetBreak').waitFor();
  await press('[data-tab="stats"]');
  const overview = await page.locator('section[aria-label="K3 und Dankeball"] .statCards').innerText();
  assert.match(overview, /5\/10 · 50%/);
  const rows = await page.locator('#coachingReport [data-coach-table="transition"] tbody tr').allInnerTexts();
  const row = name => rows.find(text => text.startsWith(name))?.replace(/\s+/g, ' ');
  assert.match(row('K3 gesamt'), /^K3 gesamt 5\/10 50%/);
  assert.match(row('K3 in Breakpoint-Rallye (nach eigenem Aufschlag)'), / 4\/8 50%/);
  assert.match(row('K3 in Sideout-Rallye'), / 1\/2 50%/);
  assert.match(row('Freeball-Angriff gesamt'), / 2\/6 33%/);
  assert.match(await page.locator('#coachingReport').innerText(), /K3 = EVV-Angriff nach dokumentierter EVV-Abwehr eines Gegnerangriffs/);
});

test('Video-Nacherfassung: Kürzel 0/1/2 und L/D für die Blocksituation', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('#videoEntryToggle');
  await press('[data-act="serve|OUT"]');
  const id = await firstReceiver(page);
  await receive(page, press, id, 'A3');
  await press('[data-act="b2|SET"]');
  await page.locator('[data-act^="es|IV"]').first().click();
  await page.locator('[data-act^="att|"]').first().click();
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  assert.match(await page.locator('#videoEntryKeys').innerText(), /Block kein \/ Einer \/ Doppel/);
  await page.keyboard.press('1');
  await page.keyboard.press('d');
  assert.equal(await page.locator('[data-act="ob|1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-act="oc|cross"]').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('1');
  assert.equal(await page.locator('[data-act="ob|1"]').getAttribute('aria-pressed'), 'false', 'zweites Antippen hebt die Angabe auf');
  await press('[data-act="fin|KILL"]');
});
