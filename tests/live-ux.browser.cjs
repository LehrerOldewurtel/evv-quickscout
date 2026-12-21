// Live-Bedienung dev.11: K1-Schritt, Hochformat und schlanke Kopfzeile im Fokus-Modus.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { after, before, test } = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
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
  const context = await browser.newContext({ hasTouch: true, viewport, reducedMotion: 'reduce' });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const press = selector => page.locator(selector).tap();
  return { page, press };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());

// Liefert Geometrie und Trefferprüfung (elementFromPoint) für alle sichtbaren Bedienelemente eines Selektors.
async function targets(page, selector) {
  return page.evaluate(selector => [...document.querySelectorAll(selector)].filter(element => element.offsetParent).map(element => {
    const { top, bottom, left, right, width, height } = element.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return {
      name: element.dataset.act || element.id || element.textContent.trim(), top, bottom, left, right, width, height,
      reachable: top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth && element.contains(hit),
    };
  }), selector);
}
async function assertNoHorizontalScroll(page, label) {
  const [content, width] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.equal(content, width, `${label}: horizontales Scrollen`);
}

test('K1-Schritt: Überschrift mit Rotation und Aufschläger, große Annahme-Buttons und Gegner-Aufschlagdetails', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  assert.equal(await page.evaluate(() => document.body.classList.contains('focusMode')), true);
  const head = await page.locator('#flow .liveStepHead').innerText();
  assert.match(head, /K1 · Annahme/);
  assert.match(head, /EVV R1/);
  assert.match(head, /Aufschlag Gegner · Nr\. offen/);

  const receivers = page.locator('#flow [data-act^="pickReception|"]');
  assert.equal(await receivers.count(), 5);
  for (const text of await receivers.allInnerTexts()) assert.match(text, /#\d+ · P[1-6]/, 'Name, Nummer und Position im Button');
  await page.evaluate(() => scrollTo(0, 0));
  const live = await targets(page, '#flow button, #flow summary');
  assert.ok(live.length >= 12);
  for (const target of live) assert.ok(target.height >= 48, `Trefferfläche zu klein: ${JSON.stringify(target)}`);
  for (const act of ['opponentServeAce', 'opponentServeError|OUT', 'opponentServeError|NET', 'receptionPlanner']) {
    assert.equal(await page.locator(`#flow [data-act="${act}"]`).count(), 1, act);
  }

  // Annahme mit Gegner-Aufschlagziel und -art erfassen.
  await press('[data-act="sz|3"]');
  await press('[data-act="sk|jumpSpin"]');
  assert.equal(await page.locator('[data-act="sz|3"]').getAttribute('aria-pressed'), 'true');
  assert.equal((await state(page)).rallies.length, 0, 'Aufschlagdetails allein sind keine Rallye');
  const receiver = (await receivers.first().getAttribute('data-act')).split('|')[1];
  await receivers.first().tap();
  // Im Qualitätsschritt bleibt die Beobachtung sichtbar und änderbar.
  assert.equal(await page.locator('[data-act="sk|jumpSpin"]').getAttribute('aria-pressed'), 'true');
  await press(`[data-act="rec|${receiver}|A0"]`);
  let match = await state(page);
  assert.equal(match.rallies.length, 1);
  const serve = match.rallies[0].chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([serve.side, serve.result, serve.serveKind, serve.serveTargetZone], ['Gegner', 'IN', 'jumpSpin', 3]);
  const reception = match.rallies[0].chain.find(contact => contact.type === 'Reception');
  assert.deepEqual([reception.side, reception.playerId, reception.quality], ['EVV', receiver, 'A0']);
  assert.equal(`${match.e}:${match.o}`, '0:1');

  // Reload erhält die Rallye, die nächste K1-Annahme startet ohne alte Aufschlagdetails.
  await page.reload();
  assert.equal((await state(page)).rallies.length, 1);
  assert.equal(await page.locator('[data-act="sz|3"]').getAttribute('aria-pressed'), 'false');

  // Gegner-Aufschlagfehler: Art wird gespeichert, eine Zielzone nicht.
  await press('[data-act="sk|stand"]');
  await press('[data-act="sz|2"]');
  await press('[data-act="opponentServeError|NET"]');
  match = await state(page);
  const error = match.rallies[1].chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([error.result, error.serveError, error.serveKind, error.serveTargetZone], ['ERROR', 'NET', 'stand', undefined]);
  assert.equal(match.serving, true);

  // Undo nimmt beide Rallyes vollständig zurück.
  await press('#undo');
  await press('#undo');
  match = await state(page);
  assert.deepEqual([match.rallies.length, match.e, match.o, match.serving], [0, 0, 0, false]);
  assert.equal(await page.locator('#flow [data-act^="pickReception|"]').count(), 5);
});

test('Hochformat 768×1024 und 820×1180: Live-Ansicht ohne horizontales Scrollen, Aktionsleiste erreichbar', async t => {
  for (const viewport of [{ width: 768, height: 1024 }, { width: 820, height: 1180 }]) {
    const { page, press } = await open(t, viewport);
    const label = `${viewport.width}×${viewport.height}`;
    await press('#startReceive');
    await page.evaluate(() => scrollTo(0, 0));
    await assertNoHorizontalScroll(page, `${label} K1`);
    for (const target of await targets(page, '#flow [data-act^="pickReception|"], #flow .opponentServeOutcome button, #undo, #timeout, #substitute, #moreActions')) {
      assert.ok(target.reachable && target.height >= 48, `${label}: ${JSON.stringify(target)}`);
    }
    // Gegnersechs liegt als volle Breite unter dem Live-Schritt.
    const layout = await page.evaluate(() => {
      const flow = document.getElementById('flow').getBoundingClientRect();
      const six = document.getElementById('liveOpponentSix').getBoundingClientRect();
      return { flowBottom: flow.bottom, sixTop: six.top, sixWidth: six.width, flowWidth: flow.width };
    });
    assert.ok(layout.sixTop >= layout.flowBottom, `${label}: Gegnersechs unter dem Live-Schritt`);
    assert.ok(Math.abs(layout.sixWidth - layout.flowWidth) < 2, `${label}: Gegnersechs volle Breite`);
    assert.equal(await page.locator('#liveOpponentSix .liveCourtSlot').count(), 6);

    // K2 und Gegner-Annahme ebenfalls ohne horizontales Scrollen.
    await press('[data-act="opponentServeError|OUT"]');
    await page.evaluate(() => scrollTo(0, 0));
    await assertNoHorizontalScroll(page, `${label} K2`);
    await press('[data-act="serve|IN"]');
    await page.evaluate(() => scrollTo(0, 0));
    await assertNoHorizontalScroll(page, `${label} Gegner-Annahme`);
    for (const target of await targets(page, '#flow .oppReceptionRows button, #flow .serveInline button')) {
      assert.ok(target.height >= 48, `${label}: ${JSON.stringify(target)}`);
    }
  }
});

test('Kopfzeile im Fokus-Modus: nur Spielstand, Satz, EVV-Rotation und Aufschlag; Aufstellung unter Mehr', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  const visible = selector => page.locator(selector).isVisible();
  for (const selector of ['#homeScore', '#oppScore', '#setBadge', '#rotationBadge', '#serveText']) assert.equal(await visible(selector), true, selector);
  for (const selector of ['#phase', '#serverText', '#setterPosition', '#compactLineups']) assert.equal(await visible(selector), false, selector);
  assert.equal(await page.locator('#serveText').innerText(), 'EVV Aufschlag');
  const slim = await page.locator('.appHeader').evaluate(element => element.offsetHeight);

  // Die Kopfzeile bleibt auch im Gegner-Annahmeschritt schlank.
  await press('[data-act="serve|IN"]');
  assert.equal(await visible('#serverText'), false);
  await press('[data-act="back"]');

  // Aufstellung über „Mehr“ ein- und ausblenden.
  await press('#moreActions');
  await press('#lineupsMore');
  assert.equal(await page.locator('.appHeader.lineupsExpanded').count(), 1);
  assert.equal(await visible('#lineups'), true);
  await press('#compactLineups');
  assert.equal(await page.locator('.appHeader.lineupsExpanded').count(), 0);

  // Klassische Ansicht zeigt wieder alle Chips und den Aufstellungs-Button.
  await press('#moreActions');
  assert.equal(await visible('#lineupsMore'), true);
  await press('#focusToggle');
  for (const selector of ['#phase', '#serverText', '#compactLineups']) assert.equal(await visible(selector), true, selector);
  const classic = await page.locator('.appHeader').evaluate(element => element.offsetHeight);
  assert.ok(slim < classic, `Fokus-Kopfzeile (${slim}px) niedriger als klassisch (${classic}px)`);
  await press('#moreActions');
  assert.equal(await visible('#lineupsMore'), false);
  await press('#focusToggle');
});
