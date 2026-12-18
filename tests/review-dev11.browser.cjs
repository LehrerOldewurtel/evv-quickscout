// Unabhängige Prüfung dev.11 · Befunde als fehlschlagende Tests.
// Jeder Test beschreibt den erwarteten, fachlich richtigen Ablauf. Solange der Befund
// offen ist, schlägt der Test fehl. Synthetische Spielstände, eigener Browserkontext je Test.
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

// Startet ein Spiel mit Gegner #1–#6 (MB auf P3 und P6) und optionalem Gegner-Libero.
async function startMatch(t, { serve = true, liberos = ['9'], oppAuto = true, numbers = ['1', '2', '3', '4', '5', '6'], hints = [], viewport } = {}) {
  const context = await browser.newContext(viewport ? { viewport } : {});
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  await page.locator('#ssAutoLibero').uncheck();
  await page.locator('#ssOppAutoLibero').setChecked(oppAuto);
  await page.locator('#oppLibero1').fill(liberos[0] || '');
  if (liberos[1]) await page.locator('#oppLibero2').fill(liberos[1]);
  for (const [i, hint] of hints.entries()) await page.locator(`#oppR${i + 1}`).fill(hint);
  await page.evaluate(() => {
    for (let node = document.getElementById('ssOppNumber0'); node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
  });
  for (let i = 0; i < 6; i++) {
    await page.locator('#ssOppNumber' + i).fill(numbers[i]);
    await page.locator('#ssOppRole' + i).selectOption(OPP_ROLES[i]);
  }
  await page.locator(serve ? '#startServe' : '#startReceive').click();
  await page.waitForFunction(() => window.EVV_QS_TEST.state().started);
  return page;
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const act = (page, name) => page.evaluate(name => window.EVV_QS_TEST.action(name), name);
const enableVideo = page => page.evaluate(() => document.getElementById('videoEntryToggle').click());
async function openMore(page) {
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').click();
}
async function reviewStartingServe(page) {
  await openMore(page);
  await page.locator('#correctLineup').click();
  await page.locator('#reviewStartingServe').click();
  await page.locator('#hsStart').click();
}

test('Befund 1: Aufschlagfolge ab Satzbeginn lässt sich auch mit Gegner-Libero-Automatik ableiten', async t => {
  // Kontrolle: gleiche Daten ohne Automatik, die Folge wird berechnet.
  const manual = await startMatch(t, { oppAuto: false });
  await act(manual, 'quick|EVV');
  await act(manual, 'quick|EVV');
  await reviewStartingServe(manual);
  assert.equal(await manual.locator('#hsApply').count(), 1, 'Kontrolle ohne Automatik');

  // Mit der seit dev.10 standardmäßig aktiven Automatik steht der Libero automatisch für MB #6 auf P6.
  const page = await startMatch(t, { oppAuto: true });
  assert.ok((await state(page)).opponentTeam.replacement, 'Automatik hat den Libero eingesetzt');
  await act(page, 'quick|EVV');
  await act(page, 'quick|EVV');
  await reviewStartingServe(page);
  const status = await page.locator('#modalBox [role="status"]').innerText().catch(() => '');
  assert.equal(await page.locator('#hsApply').count(), 1,
    `Die automatische Gegner-Libero-Ersetzung blockiert die Ableitung: "${status}"`);
});

test('Befund 2: Backspace (Undo) mitten im Rallye-Entwurf löscht nicht die vorherige Rallye', async t => {
  const page = await startMatch(t);
  await enableVideo(page);
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  assert.equal((await state(page)).rallies.length, 2);
  await page.keyboard.press(' ');
  await page.keyboard.press('5');
  await page.keyboard.press('w');
  assert.equal((await page.evaluate(() => window.EVV_QS_TEST.getDraft())).step, 'oppReception');
  await page.keyboard.press('Backspace');
  const match = await state(page);
  assert.equal(`${match.e}:${match.o}`, '2:0', 'Die bereits gespeicherte Rallye 1:0 → 2:0 wurde gelöscht');
  assert.equal(match.rallies.length, 2);
});

test('Befund 3: Gedrückt gehaltene Kürzeltaste (Autorepeat) löst nur eine Aktion aus', async t => {
  const page = await startMatch(t);
  await enableVideo(page);
  // Zweites keydown ohne keyup entspricht der Tastenwiederholung des Betriebssystems (repeat=true).
  await page.keyboard.down('+');
  await page.keyboard.down('+');
  await page.keyboard.up('+');
  assert.equal((await state(page)).rallies.length, 1, 'Quick EVV wurde durch die Tastenwiederholung doppelt erfasst');
  await page.keyboard.down('Backspace');
  await page.keyboard.down('Backspace');
  await page.keyboard.up('Backspace');
  assert.equal((await state(page)).rallies.length, 0);
});

test('Befund 4: Vorbelegte Aufschlagart wird nach Zurück nicht ungeprüft an einen Aufschlagfehler gehängt', async t => {
  const page = await startMatch(t);
  await page.locator('[data-act="serve|IN"]').click();
  await page.locator('[data-act="sk|jumpSpin"]').click();
  // A0 beendet die Rallye mit EVV-Punkt, derselbe Aufschläger schlägt erneut auf.
  await page.locator('[data-act="or|#5|A0"]').click();
  let match = await state(page);
  assert.equal(match.rallies[0].chain[0].serveKind, 'jumpSpin');
  await page.locator('[data-act="serve|IN"]').click();
  assert.equal(await page.locator('[data-act="sk|jumpSpin"]').getAttribute('aria-pressed'), 'true', 'Vorbelegung sichtbar');
  await page.locator('[data-act="back"]').click();
  await page.locator('[data-act="serve|OUT"]').click();
  match = await state(page);
  const serve = match.rallies.at(-1).chain.find(contact => contact.type === 'Serve');
  assert.equal(serve.result, 'ERROR');
  assert.equal(serve.serveKind, undefined, 'Die nur vorbelegte, nie bestätigte Art wurde am Fehler gespeichert');
});

test('Befund 5: Derselbe Gegner-Empfänger zählt im Aufschlag-Matchplan nur einmal', async t => {
  // Hinweis "#7" aus dem Setup, P5 zunächst ohne Nummer. Später trägt der Coach #7 für P5 nach.
  const page = await startMatch(t, { numbers: ['1', '2', '3', '4', '', '6'], hints: ['7'] });
  await page.locator('[data-act="serve|IN"]').click();
  await page.locator('[data-act="or|#7|A0"]').click();
  await act(page, 'opponentCourt');
  await page.locator('[data-opp-player="5"]').click();
  await page.locator('#oppPlayerNumber').fill('7');
  await page.locator('#saveOppPlayer').click();
  await page.locator('#oppClose').click();
  await page.locator('[data-act="serve|IN"]').click();
  await page.locator('[data-act="or|#7|A0"]').click();
  const plan = await page.evaluate(() => window.EVV_SCOUTING.servePlan(window.EVV_QS_TEST.state().rallies));
  const receivers = plan.rotations[0].receivers.map(receiver => `${receiver.key} ${receiver.pressure}/${receiver.rated}`);
  assert.equal(receivers.length, 1, `#7 ist doppelt geführt: ${receivers.join(' | ')}`);
});

test('Befund 6 (entschieden): Sofortige manuelle Korrektur einer Automatik-Ersetzung bleibt erlaubt', async t => {
  // Die Automatik ist eine Annahme der App, kein beobachteter Wechsel. Der Coach darf sie vor dem
  // ersten Ballwechsel korrigieren, ohne an der Spielzugsperre zu scheitern.
  const page = await startMatch(t);
  const before = await state(page);
  assert.ok(before.opponentTeam.replacement, 'Automatik setzt den Libero vor dem ersten Aufschlag ein');
  await act(page, 'opponentLibero');
  await page.locator('#oppLReturn').click();
  const after = await state(page);
  assert.equal(after.opponentTeam.replacement, null);
});

test('Hinweis 7 (behoben): Videozeit wird nach dem Speichern geleert und nicht wiederholt', async t => {
  const page = await startMatch(t);
  await enableVideo(page);
  await page.locator('#videoTimeInput').fill('12:34');
  await page.locator('#videoTimeInput').press('Enter');
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  const times = (await state(page)).rallies.map(rally => rally.videoTime);
  assert.notDeepEqual(times, [754, 754], 'Zweite Rallye übernimmt unverändert die Videozeit der ersten');
});
