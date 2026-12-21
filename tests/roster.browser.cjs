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
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());

// Kaderlisten (dev.13): Kader anlegen, SAMS-Text einfügen, Vorschau, Übernehmen, Aufstellen per Antippen,
// Satzstart, Wechsel von der Bank, Reload sowie Export und Import. Alle Namen sind erfunden.
// Bildnachweise nur mit QUICKSCOUT_SCREENSHOTS ins Repository schreiben (z. B. docs/qa/screenshots).
const shots = evidence || path.join(require('node:os').tmpdir(), 'quickscout-roster');
function row(...cells) {
  let line = '';
  for (const [col, text] of cells) line = line.padEnd(col, ' ') + text;
  return line;
}
// Ausschnitt eines Spielberichtsbogens im pdftotext-Layout: links TuS Probe (B), rechts EVV (A).
const samsText = [
  row([40, 'B TuS Probe vs. Erkelenzer VV II A'], [100, 'Probehalle']),
  row([10, 'Aufschlagfolge'], [30, 'III  IV  V  VI Punkte']),
  row([30, '16  1  7  17'], [50, '8:17   21:10']),
  row([71, 'B TuS Probe']),
  row([70, '3 Adler, Udo'], [100, 'A Erkelenzer …']),
  row([70, '5 C Brandt, Veit'], [98, 'X 9 C Prüfmann, Johann'], [127, 'X']),
  row([70, '8 Conrad, Willi'], [98, 'X 31 Tester, Kalle'], [127, 'X']),
  row([20, '1:9 23'], [70, '10 Dahl, Xaver'], [98, 'X 32 Probst, Lutz'], [127, 'X']),
  row([70, '11 Eck, Yannik'], [127, 'X']),
  row([70, '14 Fink, Zeno'], [127, 'X']),
  row([70, '17 Gold, Arne'], [127, 'X']),
  row([70, '19 Hahn, Bodo']),
  row([71, 'B Libero'], [101, 'A Libero']),
  row([70, '17 Gold, Arne'], [127, 'X']),
  row([71, 'B Offizielle'], [101, 'A Offizielle']),
  row([10, 'Schiedsgericht'], [50, 'Linienrichter']),
  row([10, '1'], [20, 'Richter, Rita'], [50, '1'], [55, 'Linie, Lisa']),
].join('\n');

before(() => mkdir(shots, { recursive: true }));

test('Kader: pflegen, aus SAMS einfügen, per Antippen aufstellen, Bank im Spiel, Reload, Export und Import', async t => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1180, height: 820 }, acceptDownloads: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  const tap = selector => page.locator(selector).first().tap();
  const value = selector => page.locator(selector).inputValue();

  // 1. EVV-Kader pflegen: neuer Spieler mit Nummer und Rolle, ein Spieler inaktiv.
  await tap('#kaderOpenSetup');
  await page.locator('#quickscoutDialogTitle', { hasText: 'Kader' }).waitFor();
  await tap('#kaderAdd');
  const last = await page.locator('[data-kader-row]').count() - 1;
  await page.locator(`#kaderNr${last}`).fill('21');
  await page.locator(`#kaderName${last}`).fill('Mitte Neu');
  await page.locator(`#kaderRole${last}`).selectOption('MB');
  const lionRow = await page.locator('[data-kader-row]').evaluateAll(rows => rows.findIndex(row => row.querySelector('input[aria-label="Name"]').value === 'Lion'));
  await page.locator(`#kaderActive${lionRow}`).uncheck();
  await tap('#kaderSave');
  let kader = await page.evaluate(() => JSON.parse(localStorage.getItem('qs.kader.v1')));
  const added = kader.evv.find(player => player.name === 'Mitte Neu');
  assert.deepEqual(added, { id: 'k-mitte-neu', number: '21', name: 'Mitte Neu', role: 'MB', active: true });
  assert.equal(kader.evv.find(player => player.id === 'lion').active, false);

  // 2. SAMS-Text einfügen, Vorschau prüfen, beide Mannschaften übernehmen.
  await tap('#kaderPaste');
  await page.locator('#kaderPasteText').fill(samsText);
  await tap('#kaderPreview');
  await page.locator('[data-kader-preview="1"]').waitFor();
  const preview = await page.locator('#kaderPreviewBox').innerText();
  assert.match(preview, /SAMS-Spielbericht \(Spaltenlayout\) · 2 Mannschaften/);
  assert.match(preview, /Team B · TuS Probe \(8 Spieler, 1 Libero\)/);
  assert.match(preview, /Team A · Erkelenzer VV II \(3 Spieler, 0 Libero\)/);
  assert.doesNotMatch(preview, /Richter|Linie/);
  assert.equal(await value('#kaderTarget0'), 'Gegner');
  assert.equal(await value('#kaderTarget1'), 'EVV');
  assert.equal(await page.locator('#kp0-6-libero').isChecked(), true);
  await page.locator('#kp0-0-role').selectOption('Z');
  await page.locator('#modalBox').evaluate(box => { box.scrollTop = 0; });
  await page.screenshot({ path: path.join(shots, 'dev13-kader-vorschau.png') });
  await tap('#kaderImport');
  kader = await page.evaluate(() => JSON.parse(localStorage.getItem('qs.kader.v1')));
  const club = kader.clubs['tus probe'];
  assert.equal(club.name, 'TuS Probe');
  assert.deepEqual(club.players.map(p => `${p.number}:${p.name}:${p.role}`),
    ['3:Udo:Z', '5:Veit:', '8:Willi:', '10:Xaver:', '11:Yannik:', '14:Zeno:', '17:Arne:L', '19:Bodo:']);
  // Johann über den Vornamen erkannt (neue Nummer 9), zwei neue EVV-Spieler mit eigener ID.
  assert.equal(kader.evv.find(p => p.id === 'johann').number, '9');
  assert.deepEqual(kader.evv.filter(p => p.id.startsWith('k-')).map(p => p.id).sort(), ['k-kalle', 'k-lutz', 'k-mitte-neu']);

  // 3. Rollen danach einmal im Gegnerkader setzen.
  await page.locator('#kaderClubSelect').waitFor();
  assert.equal(await value('#kaderClubSelect'), 'tus probe');
  for (const [i, role] of [[1, 'AA'], [2, 'MB'], [3, 'D'], [4, 'AA'], [5, 'MB'], [7, 'AA']]) await page.locator(`#kaderRole${i}`).selectOption(role);
  await tap('#kaderSave');
  kader = await page.evaluate(() => JSON.parse(localStorage.getItem('qs.kader.v1')));
  assert.deepEqual(kader.clubs['tus probe'].players.map(p => p.role), ['Z', 'AA', 'MB', 'D', 'AA', 'MB', 'L', 'AA']);
  await tap('#kaderClose');

  // 4. EVV per Antippen aufstellen: Spieler antippen, dann Position antippen.
  assert.equal(await page.locator('[data-kader-pick="lion"]').count(), 0, 'inaktive Spieler stehen nicht auf der Bank');
  assert.match(await page.locator('[data-kader-pick="johann"]').innerText(), /#9/);
  await tap('[data-kader-pick="johann"]');
  assert.equal(await page.locator('[data-kader-pick="johann"]').getAttribute('aria-pressed'), 'true');
  await tap('[data-kader-target="P2"]');
  assert.equal(await value('#ssP1'), 'johann');
  assert.equal(await value('#ssR1'), 'Z');
  await tap('[data-kader-pick="k-mitte-neu"]');
  await tap('[data-kader-target="P3"]');
  assert.equal(await value('#ssP2'), 'k-mitte-neu');
  assert.match(await value('#ssR2'), /^MB[12]$/);
  // Belegten Platz antippen und auf einen anderen Platz tauschen.
  await tap('[data-kader-target="P2"]');
  await tap('[data-kader-target="P5"]');
  assert.equal(await value('#ssP4'), 'johann');
  assert.equal(await value('#ssR4'), 'Z');
  // Libero gilt pro Spiel: Der Stamm-Libero darf als Feldspieler aufgestellt werden.
  const previousP1 = await value('#ssP0');
  await tap('[data-kader-pick="amar"]');
  await tap('[data-kader-target="P1"]');
  assert.equal(await value('#ssP0'), 'amar');
  // Zurück: bisherigen P1 wieder einsetzen, Anmol als Libero melden.
  await tap(`[data-kader-pick="${previousP1}"]`);
  await tap('[data-kader-target="P1"]');
  assert.equal(await value('#ssP0'), previousP1);
  await tap('[data-kader-pick="amar"]');
  await tap('[data-kader-target="L1"]');
  assert.equal(await value('#evvLiberoSlot1'), 'amar');
  const roles = await page.locator('#startSix select[id^="ssR"]').evaluateAll(list => list.map(select => select.value).sort());
  assert.deepEqual(roles, ['AA1', 'AA2', 'D', 'MB1', 'MB2', 'Z']);

  // 5. Gegner aus dem Vereinskader aufstellen.
  await tap('[data-kader-place-team="Gegner"]');
  await page.locator('#kaderPlacementClub').selectOption('tus probe');
  assert.equal(await value('#oppName'), 'TuS Probe');
  for (const [number, target] of [['3', 'P1'], ['5', 'P2'], ['8', 'P3'], ['10', 'P4'], ['11', 'P5'], ['14', 'P6']]) {
    await tap(`[data-kader-pick="${number}"]`);
    await tap(`[data-kader-target="${target}"]`);
  }
  await tap('[data-kader-pick="17"]');
  await tap('[data-kader-target="L1"]');
  assert.deepEqual(await Promise.all([0, 1, 2, 3, 4, 5].map(i => value(`#ssOppNumber${i}`))), ['3', '5', '8', '10', '11', '14']);
  assert.deepEqual(await Promise.all([0, 1, 2, 3, 4, 5].map(i => value(`#ssOppRole${i}`))), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  assert.equal(await value('#oppLibero1'), '17');
  assert.equal(await value('#oppSetter'), '3');
  // Trefferflächen im Panel mindestens 48 px.
  const small = await page.locator('#kaderPlacement button').evaluateAll(list => list.filter(button => {
    const box = button.getBoundingClientRect();
    return box.height < 48 || box.width < 48;
  }).length);
  assert.equal(small, 0);
  await page.locator('#kaderPlacement').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(shots, 'dev13-kader-setup-quer.png') });
  await tap('[data-kader-place-team="EVV"]');

  // 6. Reload vor dem Start: Entwurf bleibt erhalten.
  await page.reload();
  assert.equal(await value('#ssP4'), 'johann');
  assert.equal(await value('#ssP2'), 'k-mitte-neu');
  assert.equal(await value('#ssOppNumber2'), '8');

  // 7. Satz starten. Rollen aus dem Kader greifen für Abwehrpositionen und Gegner-Libero-Automatik.
  await page.locator('#ssServeChoice').selectOption('EVV');
  await tap('#ssStart');
  let current = await state(page);
  assert.equal(current.started, true);
  assert.equal(current.lineup[4], 'johann');
  assert.equal(current.lineup[2], 'k-mitte-neu');
  assert.equal(current.evvJerseys.johann, '9');
  assert.equal(current.evvJerseys['k-mitte-neu'], '21');
  assert.deepEqual(current.liberoIds, ['amar']);
  const opp = current.opponentTeam;
  assert.deepEqual(opp.start.map(id => opp.players[id].number), ['3', '5', '8', '10', '11', '14']);
  assert.deepEqual(opp.start.map(id => opp.players[id].role), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  assert.deepEqual(opp.start, ['opp-1', 'opp-2', 'opp-3', 'opp-4', 'opp-5', 'opp-6']);
  assert.equal(opp.players[opp.liberos[0]].number, '17');

  // 8. EVV-Wechsel: Bank aus dem Kader antippen.
  await tap('#substitute');
  await page.locator('#subOut').selectOption('k-mitte-neu');
  const bench = await page.locator('#subBench [data-sub-in]').evaluateAll(list => list.map(button => button.dataset.subIn));
  assert.ok(bench.includes('k-kalle'));
  assert.ok(!bench.includes('lion'));
  assert.match(await page.locator('[data-sub-in="k-kalle"]').innerText(), /#31.*Kalle/s);
  await tap('[data-sub-in="k-kalle"]');
  assert.equal(await value('#subIn'), 'k-kalle');
  await tap('#doSub');
  current = await state(page);
  assert.equal(current.lineup[2], 'k-kalle');
  assert.equal(current.events.at(-1).type, 'sub');
  assert.equal(current.events.at(-1).inn, 'k-kalle');

  // 9. Gegnerwechsel: Bank aus dem Vereinskader statt Nummerneingabe.
  await tap('[data-tab="opponent"]');
  await tap('#oppSubFromTab');
  await tap('[data-opp-sub-position="2"]');
  const oppBench = await page.locator('#oppSubBench [data-opp-sub-in]').evaluateAll(list => list.map(button => button.dataset.oppSubIn));
  assert.deepEqual(oppBench, ['19']);
  await tap('[data-opp-sub-in="19"]');
  assert.equal(await value('#oppSubNumber'), '19');
  assert.equal(await value('#oppSubRole'), 'AA');
  await tap('#oppSubSave');
  current = await state(page);
  const sub = current.events.at(-1);
  assert.equal(sub.type, 'sub');
  assert.equal(sub.team, 'Gegner');
  assert.equal(current.opponentTeam.players[sub.inn].number, '19');

  // 10. Reload im Spiel und Export mit Kader.
  await page.reload();
  current = await state(page);
  assert.equal(current.lineup[2], 'k-kalle');
  assert.equal(await page.evaluate(() => window.EVV_QS_TEST.jersey('k-kalle')), '31');
  if (!await page.locator('#extraActions').isVisible()) await tap('#moreActions');
  const download = page.waitForEvent('download');
  await tap('#exportData');
  const file = await (await download).path();
  const backup = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(backup.kader.clubs['tus probe'].players.length, 8);
  assert.equal(backup.match.teams.EVV.players['k-kalle'].number, '31');
  assert.equal(backup.match.teams.EVV.players.johann.number, '9');

  // 11. Import auf einem anderen Gerät ohne Kader: Spielstand und Kader kommen mit.
  const other = await browser.newContext({ hasTouch: true, viewport: { width: 820, height: 1180 } });
  t.after(() => other.close());
  const fresh = await other.newPage();
  fresh.on('pageerror', error => errors.push(error.message));
  await fresh.goto(base);
  assert.equal(await fresh.evaluate(() => localStorage.getItem('qs.kader.v1')), null);
  await fresh.locator('#kaderPlacement').scrollIntoViewIfNeeded();
  await fresh.screenshot({ path: path.join(shots, 'dev13-kader-setup-hoch.png') });
  const overflow = await fresh.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false);
  if (!await fresh.locator('#extraActions').isVisible()) await fresh.locator('#moreActions').tap();
  fresh.once('dialog', dialog => dialog.accept());
  const chooser = fresh.waitForEvent('filechooser');
  await fresh.locator('#importData').tap();
  await (await chooser).setFiles(file);
  await fresh.waitForFunction(() => window.EVV_QS_TEST.state().started === true);
  const imported = await fresh.evaluate(() => window.EVV_QS_TEST.state());
  assert.equal(imported.lineup[2], 'k-kalle');
  const importedKader = await fresh.evaluate(() => JSON.parse(localStorage.getItem('qs.kader.v1')));
  assert.equal(importedKader.clubs['tus probe'].name, 'TuS Probe');
  assert.ok(importedKader.evv.some(player => player.id === 'k-kalle'));
  assert.equal(await fresh.evaluate(() => window.EVV_QS_TEST.jersey('k-kalle')), '31');
});

test('Kader: alter Spielstand ohne Kaderspieler lädt weiter, Kaderspieler aus fremdem Spielstand bleiben auflösbar', async t => {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  // Gerät mit Kader: ein eigener Spieler. Danach einen Spielstand ohne diesen Spieler laden.
  await page.evaluate(() => localStorage.setItem('qs.kader.v1', JSON.stringify({ version: 1, evv: [{ id: 'k-gast', number: '44', name: 'Gast', role: 'AA', active: true }], clubs: {} })));
  await page.reload();
  await page.locator('#ssServeChoice').selectOption('Gegner');
  await page.locator('#ssStart').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('evvQuickScoutV2')));
  assert.ok(saved.st.teams.EVV.players['k-gast']);
  // Spielstand ohne Kaderspieler (wie vor dev.13) und Spielstand mit einem unbekannten Kaderspieler.
  const legacy = JSON.parse(JSON.stringify(saved));
  delete legacy.st.teams.EVV.players['k-gast'];
  await page.evaluate(value => localStorage.setItem('evvQuickScoutV2', JSON.stringify(value)), legacy);
  await page.reload();
  assert.equal((await state(page)).started, true);
  const foreign = JSON.parse(JSON.stringify(saved));
  foreign.st.teams.EVV.players['k-fremd'] = { id: 'k-fremd', name: 'Fremd', role: 'D', number: '45', allowedRoles: ['D'] };
  await page.evaluate(value => {
    localStorage.setItem('evvQuickScoutV2', JSON.stringify(value));
    localStorage.removeItem('qs.kader.v1');
  }, foreign);
  await page.reload();
  assert.equal((await state(page)).started, true);
  assert.equal(await page.evaluate(() => window.EVV_QS_TEST.jersey('k-fremd')), '45');
});

test('Kader: gleiche Vornamen in der Vorschau, Rolle L für einen Spieler der Startsechs bricht das laufende Spiel nicht', async t => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1180, height: 820 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  await page.locator('#ssStart').click();
  const before = await state(page);
  assert.equal(before.started, true);

  // Spielbericht mit zwei Spielern namens Jonas: Vorschau weist die Mehrdeutigkeit aus.
  await page.evaluate(() => localStorage.setItem('qs.kader.v1', JSON.stringify({ version: 1, clubs: {},
    evv: [{ id: 'jonas', number: '12', name: 'Jonas', role: 'D', active: true }] })));
  await page.reload();
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
  await page.locator('#kaderMore').tap();
  await page.locator('#quickscoutDialogTitle', { hasText: 'Kader' }).waitFor();
  await page.locator('#kaderPaste').first().tap();
  await page.locator('#kaderPasteText').fill(['A Erkelenzer VV II', '12 Alpha, Jonas', '3 Beta, Jonas', 'A Libero', 'A Offizielle'].join('\n'));
  await page.locator('#kaderPreview').tap();
  const note = page.locator('[data-kader-ambiguous]');
  await note.waitFor();
  assert.match(await note.innerText(), /Name nicht eindeutig/);
  assert.match(await note.innerText(), /neu angelegt/);

  // Kaderrolle L für einen Spieler der laufenden Startsechs: Reload liest das Spiel weiter.
  const fieldPlayer = before.lineup[3];
  await page.evaluate(id => localStorage.setItem('qs.kader.v1', JSON.stringify({ version: 1, clubs: {},
    evv: [{ id, number: '77', name: 'Probe', role: 'L', active: true }] })), fieldPlayer);
  await page.reload();
  const after = await state(page);
  assert.equal(after.started, true, 'Spielstand bleibt lesbar');
  assert.equal(JSON.stringify(after.lineup), JSON.stringify(before.lineup));
  assert.equal(await page.locator('#setup').isHidden(), true);
});
