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
  ['scouting-analysis.js', 'text/javascript'], ['matchplan.js', 'text/javascript'],
  ['court-board.css', 'text/css'], ['matchplan.css', 'text/css'], ['quickscout-theme.css', 'text/css'], ['live-ux.css', 'text/css'],
  ['roster.js', 'text/javascript'], ['coaching.js', 'text/javascript'], ['video-entry.js', 'text/javascript'], ['video-entry.css', 'text/css'],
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


const QUER = { width: 1180, height: 820 };
const HOCH = { width: 820, height: 1180 };
async function open(t, viewport = QUER) {
  const context = await browser.newContext({ hasTouch: true, viewport });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  // Testhelfer zählt jede Berührung (Tipp) für den Nachweis „≤ 16 Tipps“.
  const counter = { taps: 0 };
  const tap = async selector => { counter.taps++; await page.locator(selector).first().tap(); };
  const press = async selector => {
    if (['#nextSet', '#undo'].includes(selector) && selector === '#nextSet' && !await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
    await page.locator(selector).first().tap();
  };
  return { context, page, tap, press, counter };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const shot = async (page, name, selector) => {
  const dir = path.join(app, 'docs/qa/screenshots');
  await mkdir(dir, { recursive: true });
  await page.locator('#toast').waitFor({ state: 'hidden' }).catch(() => {});
  const file = path.join(dir, `dev14-karte-${name}.png`);
  if (!evidence && !process.env.QUICKSCOUT_KARTE_SHOTS) return;
  if (selector) await page.locator(selector).first().screenshot({ path: file });
  else await page.screenshot({ path: file });
};
const fields = (page, prefix, field) => Promise.all([0, 1, 2, 3, 4, 5].map(i => page.locator(`#${prefix}${field}${i}`).inputValue()));
const cellText = (page, root, key) => page.locator(`[data-gk-root="${root}"] [data-gk-cell="${key}"]`).innerText();
const idOf = (match, number) => Object.values(match.opponentTeam.players).find(player => player.number === number)?.id;
async function assertTouchTargets(page, root) {
  const small = await page.locator(`[data-gk-root="${root}"] button`).evaluateAll(elements => elements
    .filter(element => element.offsetParent !== null)
    .map(element => ({ text: element.textContent.trim(), height: element.getBoundingClientRect().height, width: element.getBoundingClientRect().width }))
    .filter(entry => entry.height < 55.5 || entry.width < 55.5));
  assert.deepEqual(small, [], 'Trefferflächen mindestens 56 px');
}
async function noHorizontalScroll(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `horizontales Scrollen: ${overflow}px`);
}
// Sechs Nummern I–VI, Libero, Zuspieler: Ziffern, „weiter“ nur bei einstelligen Nummern.
async function fillCard(tap, root, numbers, libero, setterPosition) {
  for (const number of [...numbers, libero]) {
    for (const digit of number) await tap(`[data-gk-root="${root}"] [data-gk-key="${digit}"]`);
    if (number.length < 2) await tap(`[data-gk-root="${root}"] [data-gk-key="next"]`);
  }
  await tap(`[data-gk-root="${root}"] [data-gk-cell="${setterPosition}"]`);
}

test('Aufstellungskarte im Setup: 6 Nummern, Libero und Zuspieler mit höchstens 16 Tipps, Rollen, Abwehr, Libero-Automatik, Start und Reload', async t => {
  const { page, tap, counter } = await open(t);
  const card = page.locator('[data-gk-root="ss"]');
  await card.waitFor();
  // Anordnung aus EVV-Sicht: hinten I · VI · V (I oben links), vorne II · III · IV, Netz unten.
  const box = key => card.locator(`[data-gk-cell="${key}"]`).boundingBox();
  const [b1, b6, b5, b2, b3, b4] = await Promise.all(['1', '6', '5', '2', '3', '4'].map(box));
  assert.ok(b1.x < b6.x && b6.x < b5.x && Math.abs(b1.y - b5.y) < 2, 'hinten I · VI · V');
  assert.ok(b2.x < b3.x && b3.x < b4.x && b2.y > b1.y && Math.abs(b2.x - b1.x) < 2, 'vorne II · III · IV unter I · VI · V');
  const net = await card.locator('.gkNet').boundingBox();
  assert.ok(net.y > b2.y, 'Netz unten');
  for (const [key, roman] of [['1', 'I'], ['2', 'II'], ['3', 'III'], ['4', 'IV'], ['5', 'V'], ['6', 'VI']]) {
    assert.match(await cellText(page, 'ss', key), new RegExp('^' + roman + '\\b'));
  }
  assert.match(await card.locator('.gkDisplay').innerText(), /Position I · P1/);
  await assertTouchTargets(page, 'ss');
  await noHorizontalScroll(page);
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'leer-quer');
  // Kein System-Keyboard: die Karte enthält keine Eingabefelder.
  assert.equal(await card.locator('input, select, textarea').count(), 0);

  await fillCard(tap, 'ss', ['8', '26', '20', '14', '10', '12'], '2', '1');
  assert.ok(counter.taps <= 16, `Tipps: ${counter.taps}`);
  assert.equal(counter.taps, 15);
  assert.deepEqual(await fields(page, 'ss', 'OppNumber'), ['8', '26', '20', '14', '10', '12']);
  assert.deepEqual(await fields(page, 'ss', 'OppRole'), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  assert.equal(await page.locator('#oppLibero1').inputValue(), '2');
  assert.equal(await page.locator('#oppSetter').inputValue(), '8');
  assert.match(await card.locator('.gkStatus').innerText(), /5-1 · Zuspieler I #8 · Diagonal IV #14 · Libero #2 ersetzt den hinteren MB/);
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'ausgefuellt-quer');

  // Korrektur: Zelle antippen, neu tippen. Zuspieler auf II verschieben leitet alle Rollen neu ab.
  await tap('[data-gk-root="ss"] [data-gk-cell="3"]');
  for (const key of ['2', '1']) await tap(`[data-gk-root="ss"] [data-gk-key="${key}"]`);
  assert.equal(await page.locator('#ssOppNumber2').inputValue(), '21');
  await tap('[data-gk-root="ss"] [data-gk-action="setter"]');
  await tap('[data-gk-root="ss"] [data-gk-cell="2"]');
  assert.deepEqual(await fields(page, 'ss', 'OppRole'), ['MB', 'Z', 'AA', 'MB', 'D', 'AA']);
  // 4-2: zwei Zuspieler gegenüber.
  await tap('[data-gk-root="ss"] [data-gk-system="4-2"]');
  assert.deepEqual(await fields(page, 'ss', 'OppRole'), ['MB', 'Z', 'AA', 'MB', 'Z', 'AA']);
  await tap('[data-gk-root="ss"] [data-gk-system="5-1"]');
  // Zurück auf Zuspieler I.
  await tap('[data-gk-root="ss"] [data-gk-action="setter"]');
  await tap('[data-gk-root="ss"] [data-gk-cell="1"]');
  assert.deepEqual(await fields(page, 'ss', 'OppRole'), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  // Rollen anpassen: Ausnahme für einen Spieler, die Karte meldet „Rollen angepasst“.
  await tap('[data-gk-root="ss"] [data-gk-action="adjust"]');
  await tap('[data-gk-root="ss"] [data-gk-cell="5"]');
  await tap('[data-gk-root="ss"] [data-gk-role="D"]');
  assert.equal(await page.locator('#ssOppRole4').inputValue(), 'D');
  assert.match(await card.locator('.gkStatus').innerText(), /Rollen angepasst/);
  await tap('[data-gk-root="ss"] [data-gk-role="AA"]');
  await tap('[data-gk-root="ss"] [data-gk-action="adjust"]');

  // Entwurf übersteht Reload.
  await page.reload();
  await card.waitFor();
  assert.deepEqual(await fields(page, 'ss', 'OppNumber'), ['8', '26', '21', '14', '10', '12']);
  assert.match(await cellText(page, 'ss', '1'), /#8[\s\S]*Z/);
  assert.match(await cellText(page, 'ss', 'L1'), /#2/);

  await page.locator('#startServe').tap();
  let match = await state(page);
  assert.equal(match.started, true);
  const roleOf = number => match.opponentTeam.players[idOf(match, number)].role;
  assert.deepEqual(['8', '26', '21', '14', '10', '12'].map(roleOf), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  // Gegner nimmt an: Libero-Automatik ersetzt sofort den hinteren MB #12 (P6).
  assert.deepEqual(match.opponentTeam.replacement, { libero: idOf(match, '2'), replaced: idOf(match, '12'), pending: false });
  // Abwehrpositionen aus den Rollen: Z hinten I, AA hinten VI, Libero V; vorne D II, MB III, AA IV.
  const defense = await page.evaluate(() => {
    const api = window.EVV_SCOUTING, match = window.EVV_QS_TEST.state(), team = match.opponentTeam;
    return [1, 2, 3, 4, 5, 6].map(position => {
      const id = team.lineup[position - 1];
      const libero = team.replacement && team.replacement.replaced === id;
      const player = team.players[libero ? team.replacement.libero : id];
      return api.defensePositionFor(libero ? 'L' : player.role, position, match.defenseMap.Gegner, player.id).position;
    });
  });
  assert.deepEqual(defense, ['I', 'IV', 'III', 'II', 'VI', 'V']);
  await page.reload();
  match = await state(page);
  assert.equal(match.started, true);
  assert.equal(idOf(match, '12'), 'opp-6');
  assert.ok(match.opponentTeam.replacement);
});

test('Start ohne Gegnerdaten, Erfassung über die Position, Nummer und Rollen im Spiel nachtragen (rückwirkend), Undo', async t => {
  const { page, tap, press, counter } = await open(t);
  await page.locator('#startServe').tap();
  let match = await state(page);
  assert.deepEqual(match.opponentTeam.start, ['opp-1', 'opp-2', 'opp-3', 'opp-4', 'opp-5', 'opp-6']);
  assert.ok(Object.values(match.opponentTeam.players).every(player => player.number === '' && player.role === '?'));
  // Rallye 1: Gegner-Annahme über P6, Angriff über P4 (ohne Nummer), Punkt Gegner.
  const act = prefix => page.locator(`#flow [data-act^="${prefix}"]`).first().tap();
  await act('serve|IN');
  await act('orp|6|A2');
  await act('ob2|SET');
  await act('os|');
  await page.locator('#oppAttackPlayer').selectOption('opp-4');
  await act('of|KILL');
  await page.locator('#skipMark').tap();
  match = await state(page);
  assert.equal(match.rallies.length, 1);
  const reception = match.rallies[0].chain.find(contact => contact.type === 'Reception');
  assert.equal(reception.playerId, 'opp-6');
  assert.equal(reception.player, '');
  // Sideout: Gegner rotiert, opp-6 steht jetzt auf P5, opp-4 auf P3.
  await press('[data-tab="rally"]');
  const live = page.locator('#liveOpponentSix');
  await live.waitFor();
  counter.taps = 0;
  await tap('#liveOpponentSix [data-gk-live="5"]');
  await page.locator('[data-gk-root="live"]').waitFor();
  assert.match(await page.locator('[data-gk-root="live"] .gkDisplay').innerText(), /Position V · P5/);
  await assertTouchTargets(page, 'live');
  await tap('[data-gk-root="live"] [data-gk-key="1"]');
  await tap('[data-gk-root="live"] [data-gk-key="7"]');
  await shot(page, 'nachtragen-quer');
  await tap('#gkSave');
  assert.equal(counter.taps, 4, 'Nummer nachtragen: Platz, zwei Ziffern, Speichern');
  match = await state(page);
  assert.equal(match.opponentTeam.players['opp-6'].number, '17');
  assert.equal(match.events.at(-1).type, 'opponentQuickEntry');
  // Angreifer #9 auf P3 nachtragen, dann Zuspieler über die Karte im Gegner-Tab: Rollen für alle.
  await tap('#liveOpponentSix [data-gk-live="3"]');
  await tap('[data-gk-root="live"] [data-gk-key="9"]');
  await tap('[data-gk-root="live"] [data-gk-key="next"]');
  await tap('#gkSave');
  await press('[data-tab="opponent"]');
  await press('#oppCardFromTab');
  await tap('[data-gk-root="live"] [data-gk-action="setter"]');
  // opp-1 (Startplatz I) steht nach der Rotation auf P6.
  await tap('[data-gk-root="live"] [data-gk-cell="6"]');
  await tap('#gkSave');
  match = await state(page);
  assert.equal(match.opponentTeam.players['opp-4'].number, '9');
  const roles = ['opp-1', 'opp-2', 'opp-3', 'opp-4', 'opp-5', 'opp-6'].map(id => match.opponentTeam.players[id].role);
  assert.deepEqual(roles, ['Z', 'AA', 'MB', 'D', 'AA', 'MB'], 'Rollen je Spieler unabhängig von der Rotation');

  // Analyse zeigt die nachgetragenen Nummern für die bisherigen Kontakte (gleiche Spieler-ID).
  await press('[data-tab="stats"]');
  const text = await page.locator('#flow').innerText();
  assert.match(text, /↳ #9/, 'Gegnerangriff von opp-4 unter #9');
  assert.match(text, /#17/, 'Annahme von opp-6 unter #17');

  // Undo nimmt die letzte Speicherung (Rollen) zurück, die Nummern bleiben.
  await press('[data-tab="rally"]');
  await press('#undo');
  match = await state(page);
  assert.equal(match.opponentTeam.players['opp-1'].role, '?');
  assert.equal(match.opponentTeam.players['opp-6'].number, '17');
  await press('#undo');
  match = await state(page);
  assert.equal(match.opponentTeam.players['opp-4'].number, '');
  await page.reload();
  match = await state(page);
  assert.equal(match.opponentTeam.players['opp-6'].number, '17');
  assert.equal(match.opponentTeam.players['opp-4'].number, '');
});

test('Satz 2 übernimmt die Aufstellungskarte des Vorsatzes, Änderung einer Zelle, Libero nachgemeldet, Hochformat', async t => {
  const { page, tap, press, counter } = await open(t, HOCH);
  const card = page.locator('[data-gk-root="ss"]');
  await card.waitFor();
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'leer-hoch');
  await assertTouchTargets(page, 'ss');
  await noHorizontalScroll(page);
  // Ohne Libero: Sechs Nummern, „weiter“ auf dem leeren Libero, Zuspieler auf III.
  for (const number of ['3', '15', '7', '11', '4', '9']) {
    for (const digit of number) await tap(`[data-gk-root="ss"] [data-gk-key="${digit}"]`);
    if (number.length < 2) await tap('[data-gk-root="ss"] [data-gk-key="next"]');
  }
  await tap('[data-gk-root="ss"] [data-gk-key="next"]');
  assert.match(await card.locator('.gkDisplay').innerText(), /Zuspieler antippen/);
  await tap('[data-gk-root="ss"] [data-gk-cell="3"]');
  assert.ok(counter.taps <= 16, `Tipps: ${counter.taps}`);
  assert.deepEqual(await fields(page, 'ss', 'OppRole'), ['AA', 'MB', 'Z', 'AA', 'MB', 'D']);
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'ausgefuellt-hoch');
  await page.locator('#startReceive').tap();
  for (let point = 0; point < 25; ++point) await page.locator('#flow [data-act="quick|EVV"]').tap();
  await press('#nextSet');
  const ns = page.locator('[data-gk-root="ns"]');
  await ns.waitFor();
  // Vorbelegt aus der Satzstartaufstellung samt Rollen.
  assert.deepEqual(await fields(page, 'ns', 'OppNumber'), ['3', '15', '7', '11', '4', '9']);
  assert.deepEqual(await fields(page, 'ns', 'OppRole'), ['AA', 'MB', 'Z', 'AA', 'MB', 'D']);
  assert.match(await cellText(page, 'ns', '3'), /#7[\s\S]*Z/);
  await assertTouchTargets(page, 'ns');
  // Neue Nummer auf IV (anderer Spieler) und Libero #1 nachmelden.
  await tap('[data-gk-root="ns"] [data-gk-cell="4"]');
  for (const key of ['2', '2']) await tap(`[data-gk-root="ns"] [data-gk-key="${key}"]`);
  await tap('[data-gk-root="ns"] [data-gk-cell="L1"]');
  await tap('[data-gk-root="ns"] [data-gk-key="1"]');
  await tap('[data-gk-root="ns"] [data-gk-key="next"]');
  // Tausch über bekannte Nummer: #3 auf V, #4 wandert auf I.
  await tap('[data-gk-root="ns"] [data-gk-cell="5"]');
  await tap('[data-gk-root="ns"] [data-gk-key="3"]');
  await tap('[data-gk-root="ns"] [data-gk-key="next"]');
  assert.deepEqual(await fields(page, 'ns', 'OppNumber'), ['4', '15', '7', '22', '3', '9']);
  assert.equal(await page.locator('#nsOpp4').inputValue(), 'opp-1');
  assert.equal(await page.locator('#nsOpp0').inputValue(), 'opp-5');
  await page.locator('#nsServeChoice').selectOption('EVV');
  await shot(page, 'satz2-hoch', '#modalBox');
  await page.locator('#nsStart').tap();
  const match = await state(page);
  assert.equal(match.set, 2);
  const team = match.opponentTeam;
  assert.deepEqual(team.start.map(id => team.players[id].number), ['4', '15', '7', '22', '3', '9']);
  assert.equal(team.start[0], 'opp-5');
  assert.equal(team.start[4], 'opp-1');
  assert.notEqual(team.start[3], 'opp-4', 'neue Nummer = neuer Spieler');
  assert.equal(team.players['opp-4'].number, '11', 'Spieler aus Satz 1 behält seine Nummer');
  assert.equal(team.liberos.length, 1);
  assert.equal(team.players[team.liberos[0]].number, '1');
  // Libero-Automatik: Gegner nimmt an (EVV schlägt auf), hinterer MB #4? Rollen aus Satz 1: MB auf P2 und P5.
  assert.ok(team.replacement, 'Libero-Automatik greift im neuen Satz');
  assert.equal(team.players[team.replacement.replaced].role, 'MB');
  // Undo/Reload: Satz 2 bleibt.
  await page.reload();
  assert.equal((await state(page)).set, 2);
});
