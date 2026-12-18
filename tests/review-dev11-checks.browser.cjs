// Unabhängige Prüfung dev.11 · Abläufe, die geprüft und für korrekt befunden wurden.
// Synthetische Spielstände, eigener Browserkontext je Test.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { after, before, test } = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };
let server;
let browser;
let base;

before(async () => {
  server = http.createServer(async (req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    const type = types[path.extname(file)];
    if (!type || file.includes('..')) return res.writeHead(404).end();
    try {
      const data = await readFile(path.join(app, file));
      res.writeHead(200, { 'Content-Type': type }).end(data);
    } catch {
      res.writeHead(404).end();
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

const OPP_ROLES = ['Z', 'AA', 'MB', 'D', 'AA', 'MB'];
async function startMatch(t, { serve = true, liberos = ['9'], viewport } = {}) {
  const context = await browser.newContext({ acceptDownloads: true, ...(viewport ? { viewport } : {}) });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  await page.locator('#ssAutoLibero').uncheck();
  await page.locator('#oppLibero1').fill(liberos[0] || '');
  if (liberos[1]) await page.locator('#oppLibero2').fill(liberos[1]);
  await page.evaluate(() => {
    for (let node = document.getElementById('ssOppNumber0'); node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
  });
  for (let i = 0; i < 6; i++) {
    await page.locator('#ssOppNumber' + i).fill(String(i + 1));
    await page.locator('#ssOppRole' + i).selectOption(OPP_ROLES[i]);
  }
  await page.locator(serve ? '#startServe' : '#startReceive').click();
  await page.waitForFunction(() => window.EVV_QS_TEST.state().started);
  return { page, context };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const act = (page, name) => page.evaluate(name => window.EVV_QS_TEST.action(name), name);
const undo = page => page.evaluate(() => window.EVV_QS_TEST.undoLast());

// Regelplatz des ersetzten Spielers aus Startrotation, aktueller Rotation und Grundplatz.
function liberoCheck(match) {
  const team = match.opponentTeam, rep = team.replacement;
  if (!rep) return null;
  const steps = (match.oppRot - (match.setStart?.oppRot || 1) + 6) % 6;
  const position = (team.lineup.indexOf(rep.replaced) + 6 - steps) % 6 + 1;
  const eligible = [5, 6].includes(position) || (position === 1 && match.serving);
  assert.equal(rep.pending, !eligible, `Libero-Status passt nicht zu P${position} (${match.e}:${match.o})`);
  assert.equal(team.players[rep.replaced].role, 'MB');
  return { position, pending: rep.pending };
}
const fingerprint = match => JSON.stringify([match.e, match.o, match.serving, match.oppRot, match.opponentTeam.replacement]);

test('Gegner-Libero-Automatik: nur Hinterfeld, nie Aufschläger, Undo Schritt für Schritt und Reload', async t => {
  const { page } = await startMatch(t, { serve: false });
  const seen = [];
  const sequence = ['EVV', 'Gegner', 'Gegner', 'EVV', 'Gegner', 'EVV', 'Gegner', 'EVV', 'Gegner', 'EVV', 'Gegner', 'EVV', 'Gegner', 'Gegner', 'EVV'];
  let previous = await state(page);
  seen.push(fingerprint(previous));
  let gaps = 0;
  for (const winner of sequence) {
    await act(page, 'quick|' + winner);
    const match = await state(page);
    const check = liberoCheck(match);
    assert.ok(!check?.pending, 'Automatik löst die Pflicht-Rückkehr sofort auf');
    // Zwischen Rückkehr und erneutem Eintritt liegt mindestens ein abgeschlossener Ballwechsel.
    if (previous.opponentTeam.replacement && !match.opponentTeam.replacement) gaps++;
    // Kein direkter Tausch von MB zu MB in einer Spielunterbrechung (FIVB 19.3.2.8).
    const a = previous.opponentTeam.replacement, b = match.opponentTeam.replacement;
    assert.ok(!(a && b && a.replaced !== b.replaced), `Libero wechselt ohne Spielzug von MB zu MB (${match.e}:${match.o})`);
    seen.push(fingerprint(match));
    previous = match;
  }
  assert.ok(gaps >= 2, 'mindestens zwei Rückkehrten durch Rotation nach vorn');
  await page.reload();
  await page.waitForFunction(() => window.EVV_QS_TEST.state().started);
  assert.equal(fingerprint(await state(page)), seen.at(-1), 'Reload erhält Libero und Status');
  for (let i = seen.length - 2; i >= 0; i--) {
    await undo(page);
    assert.equal(fingerprint(await state(page)), seen[i], `Undo auf Stand ${i}`);
  }
});

test('Gegner-Libero-Automatik: Strafpunkt mit Rotation nach vorn und Undo', async t => {
  const { page } = await startMatch(t, { serve: false });
  for (const winner of ['EVV', 'Gegner', 'Gegner', 'EVV']) await act(page, 'quick|' + winner);
  const before = await state(page);
  assert.equal(liberoCheck(before).position, 5);
  await page.evaluate(() => document.getElementById('scoreFix').click());
  await page.locator('[data-penalty="Gegner"]').click();
  const penalty = await state(page);
  assert.equal(penalty.opponentTeam.replacement, null, 'MB rotiert nach P4, Libero geht automatisch');
  await act(page, 'quick|EVV');
  assert.equal(liberoCheck(await state(page)).position, 1, 'Libero erst nach abgeschlossenem Spielzug für den anderen MB auf P1');
  await undo(page);
  await undo(page);
  assert.equal(fingerprint(await state(page)), fingerprint(before));
});

test('Satzende mit fälliger Rückkehr, Reload, nächster Satz sowie Export und Import', async t => {
  const { page, context } = await startMatch(t);
  await page.evaluate(() => {
    const { action, state } = window.EVV_QS_TEST;
    for (let i = 0; i < 22; i++) { action('quick|EVV'); action('quick|Gegner'); }
    while (state().o < 24) action('quick|Gegner');
    action('quick|EVV');
    action('quick|Gegner');
  });
  let match = await state(page);
  assert.equal(`${match.e}:${match.o}`, '23:25');
  assert.equal(match.setEnded, true);
  assert.equal(liberoCheck(match).pending, true, 'Rückkehr bleibt nach dem letzten Ballwechsel fällig');
  await page.reload();
  await page.waitForFunction(() => window.EVV_QS_TEST.state().started);
  assert.equal(fingerprint(await state(page)), fingerprint(match));
  await page.locator('#prep').click();
  await page.locator('#nsServeChoice').selectOption('EVV');
  await page.locator('#nsStart').click();
  match = await state(page);
  assert.equal(match.set, 2);
  assert.deepEqual(liberoCheck(match), { position: 6, pending: false });
  await act(page, 'quick|Gegner');
  const exported = await state(page);
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exportData').click()]);
  const file = await download.path();
  const other = await context.newPage();
  await other.goto(base + 'index.html?import-check');
  await other.evaluate(() => localStorage.clear());
  await other.reload();
  other.on('dialog', dialog => dialog.accept());
  const [chooser] = await Promise.all([other.waitForEvent('filechooser'), other.evaluate(() => window.EVV_QS_TEST.importData())]);
  await chooser.setFiles(file);
  await other.waitForFunction(() => window.EVV_QS_TEST.state().set === 2);
  const imported = await state(other);
  assert.equal(fingerprint(imported), fingerprint(exported));
  assert.equal(imported.opponentLiberoAuto, true);
});

test('K1: Gegner-Aufschlagdetails landen am Gegner-Aufschlag und Ass-Zone aus der Auswahl', async t => {
  const { page } = await startMatch(t, { serve: false });
  await page.locator('[data-act="sz|7"]').click();
  await page.locator('[data-act="sk|jumpFloat"]').click();
  await page.locator('[data-act="opponentServeError|NET"]').click();
  let match = await state(page);
  let serve = match.rallies[0].chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([serve.side, serve.result, serve.serveKind, serve.serveTargetZone], ['Gegner', 'ERROR', 'jumpFloat', undefined]);
  await act(page, 'quick|Gegner');
  await page.locator('[data-act="sk|stand"]').click();
  await page.locator('[data-act="opponentServeAce"]').click();
  await page.locator('[data-zone="3"]').click();
  match = await state(page);
  serve = match.rallies.at(-1).chain.find(contact => contact.type === 'Serve');
  assert.deepEqual([serve.side, serve.result, serve.serveKind, serve.serveTargetZone], ['Gegner', 'ACE', 'stand', 3]);
  const plan = await page.evaluate(() => window.EVV_SCOUTING.servePlan(window.EVV_QS_TEST.state().rallies));
  assert.equal(plan.attempts, 0, 'Gegner-Aufschläge fließen nicht in den EVV-Aufschlagplan');
});

test('Video-Nacherfassung: keine Kürzel in Eingabefeldern und Modals', async t => {
  const { page } = await startMatch(t);
  await page.evaluate(() => document.getElementById('videoEntryToggle').click());
  await page.locator('#videoTimeInput').click();
  await page.keyboard.type('+ 1');
  await page.keyboard.press('Backspace');
  assert.equal((await state(page)).rallies.length, 0);
  await page.locator('#videoTimeInput').press('Escape');
  await page.locator('[data-act="serve|ACE"]').click();
  await page.keyboard.press('+');
  await page.keyboard.press('Backspace');
  assert.equal((await state(page)).rallies.length, 0, 'Zonenwahl-Modal blockiert Kürzel');
  await page.locator('[data-zone="9"]').click();
  assert.equal((await state(page)).rallies.length, 1);
});

for (const viewport of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
  test(`Fokus-Modus ${viewport.width}×${viewport.height}: Ablauf-Buttons sind erreichbar und nicht verdeckt`, async t => {
    const { page } = await startMatch(t, { viewport });
    assert.equal(await page.evaluate(() => document.body.classList.contains('focusMode')), true);
    async function reachable(selector) {
      const locator = page.locator(selector).first();
      await locator.scrollIntoViewIfNeeded();
      return locator.evaluate(element => {
        const box = element.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x, y);
        return box.width >= 44 && box.height >= 44 && y >= 0 && y <= innerHeight && !!hit && element.contains(hit);
      });
    }
    for (const selector of ['#undo', '#timeout', '#substitute', '[data-act="serve|IN"]']) assert.ok(await reachable(selector), selector);
    await page.locator('#liveOptions summary').click();
    for (const selector of ['#rallyLibero', '[data-act="opponentLibero"]']) assert.ok(await reachable(selector), selector);
    await page.locator('#moreActions').click();
    for (const selector of ['#exportData', '#nextSet', '#scoreFix', '#focusToggle']) assert.ok(await reachable(selector), selector);
    await page.locator('#moreActions').click();
    await page.evaluate(() => { while (!window.EVV_QS_TEST.state().setEnded) window.EVV_QS_TEST.action('quick|EVV'); });
    assert.ok(await reachable('#prep'), 'Nächsten Satz vorbereiten');
  });
}
