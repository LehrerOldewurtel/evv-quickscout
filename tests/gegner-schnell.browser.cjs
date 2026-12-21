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
  ['video-entry.js', 'text/javascript'], ['video-entry.css', 'text/css'],
]);
let server;
let browser;
let base;

before(async () => {
  if (evidence) await mkdir(evidence, { recursive: true });
  server = http.createServer(async (req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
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

// ---------- dev.13 · Gegner schnell erfassen ----------
async function open(t, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext({ hasTouch: true, viewport, acceptDownloads: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const press = async selector => {
    if (['#exportData', '#importData', '#opponentQuickMore', '#undo'].includes(selector) && !await page.locator(selector).isVisible()
      && !await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
    return page.locator(selector).first().tap();
  };
  return { page, press };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const act = (page, prefix) => page.locator(`#flow [data-act^="${prefix}"]`).first().tap();
const shot = async (page, name, selector) => {
  if (!evidence) return;
  await page.locator('#toast').waitFor({ state: 'hidden' }).catch(() => {});
  const file = path.join(evidence, `dev13-gegner-${name}.png`);
  if (selector) await page.locator(selector).screenshot({ path: file });
  else await page.screenshot({ path: file });
};
async function assertTouchTargets(page) {
  const small = await page.locator('.oqDialog button, .oqDialog input').evaluateAll(elements => elements
    .filter(element => element.offsetParent !== null)
    .map(element => ({ text: element.textContent.trim() || element.id, height: element.getBoundingClientRect().height, width: element.getBoundingClientRect().width }))
    .filter(entry => entry.height < 47.5 || entry.width < 47.5));
  assert.deepEqual(small, [], 'Trefferflächen mindestens 48 px');
}
const noHorizontalScroll = async page => {
  const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.querySelector('#modalBox').scrollWidth - document.querySelector('#modalBox').clientWidth));
  assert.ok(overflow <= 1, `horizontales Scrollen: ${overflow}px`);
};
const slotText = (page, key) => page.locator(`[data-oq-slot="${key}"]`).innerText();
const mini = async page => Object.fromEntries(await Promise.all(['I', 'VI', 'V', 'II', 'III', 'IV']
  .map(async position => [position, (await page.locator(`[data-oq-mini="${position}"] b`).innerText()).trim()])));
// Ziffern und Rolle über die große Tastatur: Rolle mit Nummer springt weiter.
async function typePlayer(page, number, role) {
  for (const digit of number) await page.locator(`[data-oq-key="${digit}"]`).tap();
  if (role) await page.locator(`[data-oq-role="${role}"]`).tap();
  else await page.locator('[data-oq-key="ok"]').tap();
}
const idOf = (match, number) => Object.values(match.opponentTeam.players).find(player => player.number === number)?.id;

test('Gegner schnell: Tastatur, Spiegelung, Abwehr-Ausnahme, Mini-Feld über eine Rotation und Satzstart mit Libero-Automatik', async t => {
  const { page, press } = await open(t);
  await press('#oppQuickSetup');
  await page.locator('.oqDialog').waitFor();
  assert.match(await page.locator('.oqDisplay').innerText(), /P1/);
  // Spiegelung wie im Live-Feld: P1 oben links, P5 oben rechts, P2 unten links am Netz.
  const box = async key => page.locator(`[data-oq-slot="${key}"]`).boundingBox();
  const [p1, p5, p2, p4] = [await box('P1'), await box('P5'), await box('P2'), await box('P4')];
  assert.ok(p1.x < p5.x && Math.abs(p1.y - p5.y) < 2, 'P1 links oben, P5 rechts oben');
  assert.ok(p2.y > p1.y && Math.abs(p2.x - p1.x) < 2, 'P2 unter P1 (am Netz)');
  assert.ok(p4.x > p2.x, 'P4 rechts am Netz');
  const net = await page.locator('.oqCourt .oqNet').boundingBox();
  assert.ok(net.y > p2.y, 'Netz unten (EVV-Seite)');

  for (const [number, role] of [['8', 'Z'], ['26', 'AA'], ['20', 'MB'], ['14', 'D'], ['10', 'AA'], ['12', 'MB']]) await typePlayer(page, number, role);
  assert.match(await page.locator('.oqDisplay').innerText(), /L1/, 'nach P6 springt der Fokus auf L1');
  await typePlayer(page, '2', null);
  assert.match(await slotText(page, 'P1'), /#8[\s\S]*Z/);
  assert.match(await slotText(page, 'L1'), /#2/);
  // ⌫ korrigiert die letzte Ziffer.
  await page.locator('[data-oq-slot="P2"]').tap();
  for (const key of ['2', '7', 'del', '6', 'ok']) await page.locator(`[data-oq-key="${key}"]`).tap();
  assert.match(await slotText(page, 'P2'), /#26/);

  // Mini-Feld: Libero ersetzt den hinteren MB (#12 auf P6), Standardzuordnung.
  assert.deepEqual(await mini(page), { I: '#8 Z', VI: '#10 AA', V: '#2 L', II: '#14 D', III: '#20 MB', IV: '#26 AA' });
  // Ausnahme pro Spieler: #10 AA spielt hinten V, Libero #2 VI.
  await page.locator('[data-oq-def="P5|back|V"]').tap();
  await page.locator('[data-oq-def="L1|back|VI"]').tap();
  assert.equal(await page.locator('[data-oq-def="P5|back|V"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await mini(page), { I: '#8 Z', VI: '#2 L', V: '#10 AA', II: '#14 D', III: '#20 MB', IV: '#26 AA' });
  // Eine Rotation weiter: #26 AA rückt auf P1, Libero ersetzt #12 MB auf P5 und spielt laut Ausnahme VI.
  // #26 AA steht laut Rolle ebenfalls auf VI: das Mini-Feld zeigt die Doppelbelegung, V bleibt frei.
  await page.locator('#oqNext').tap();
  assert.match(await page.locator('#oqMiniRotation').innerText(), /R2/);
  assert.deepEqual(await mini(page), { I: '#8 Z', VI: '#26 AA / #2 L', V: 'frei', II: '#14 D', III: '#20 MB', IV: '#10 AA' });
  assert.match(await page.locator('.oqMini .oqWarn').innerText(), /Doppelt belegt: VI/);
  await page.locator('#oqPrev').tap();
  assert.match(await page.locator('#oqMiniRotation').innerText(), /R1 · jetzt/);
  await assertTouchTargets(page);
  await noHorizontalScroll(page);
  await shot(page, 'quer');
  await press('#oqSave');

  // Setup-Felder sind gefüllt, Ausnahmen liegen spielerbezogen in der Zuordnung.
  assert.deepEqual(await Promise.all([0, 1, 2, 3, 4, 5].map(i => page.locator(`#ssOppNumber${i}`).inputValue())), ['8', '26', '20', '14', '10', '12']);
  assert.deepEqual(await Promise.all([0, 1, 2, 3, 4, 5].map(i => page.locator(`#ssOppRole${i}`).inputValue())), ['Z', 'AA', 'MB', 'D', 'AA', 'MB']);
  assert.equal(await page.locator('#oppLibero1').inputValue(), '2');
  assert.equal(await page.locator('#oppSetter').inputValue(), '8');
  let match = await state(page);
  assert.deepEqual(match.defenseMap.Gegner.players, { 'opp-5': { back: 'V' }, 'opp-7': { back: 'VI' } });

  // Satzstart mit EVV-Aufschlag: Libero-Automatik ersetzt den hinteren MB #12.
  await press('#startServe');
  match = await state(page);
  assert.deepEqual(match.opponentTeam.replacement, { libero: idOf(match, '2'), replaced: idOf(match, '12'), pending: false });
  assert.equal(idOf(match, '10'), 'opp-5');
  assert.equal(idOf(match, '2'), 'opp-7');
  assert.deepEqual(match.defenseMap.Gegner.players, { 'opp-5': { back: 'V' }, 'opp-7': { back: 'VI' } });
});

test('Gegner schnell im Spiel: Schnelleingabe, Libero-Meldung, Ausnahme nutzt Analyse, Undo, Reload, Export und Import', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-tab="opponent"]');
  await press('#oppQuickFromTab');
  await page.locator('#oqText').fill('8z 26AA 20mb 14D 10AA 12MB L2');
  await press('#oqTextApply');
  assert.match(await slotText(page, 'P6'), /#12[\s\S]*MB/);
  assert.match(await slotText(page, 'L1'), /#2/);
  // Fehlerhafte Eingabe wird gemeldet und ändert nichts.
  await page.locator('#oqText').fill('8Z 8AA');
  await press('#oqTextApply');
  assert.match(await page.locator('.oqWarn').first().innerText(), /#8 doppelt/);
  assert.match(await slotText(page, 'P2'), /#26/);
  await page.locator('[data-oq-def="P5|back|V"]').tap();
  await page.locator('[data-oq-def="L1|back|VI"]').tap();
  await press('#oqSave');
  let match = await state(page);
  const id10 = idOf(match, '10'), id2 = idOf(match, '2');
  assert.ok(match.opponentTeam.liberos.includes(id2), 'Libero im Spiel neu gemeldet');
  assert.deepEqual(match.defenseMap.Gegner.players, { [id10]: { back: 'V' }, [id2]: { back: 'VI' } });
  assert.equal(match.events.at(-1).type, 'opponentQuickEntry');
  assert.deepEqual(match.opponentTeam.replacement, { libero: id2, replaced: idOf(match, '12'), pending: false }, 'Libero-Automatik sofort');

  // Undo nimmt Nummern, Libero und Ausnahmen gemeinsam zurück, die alte Gegnerkarte bleibt bedienbar.
  await press('[data-tab="rally"]');
  await press('#undo');
  match = await state(page);
  assert.equal(idOf(match, '10'), undefined);
  assert.equal(match.opponentTeam.liberos.length, 0);
  assert.equal(match.defenseMap.Gegner.players, undefined);
  assert.equal(match.opponentTeam.replacement, null);
  await press('[data-tab="opponent"]');
  await press('#oppQuickFromTab');
  await page.locator('#oqText').fill('8Z 26AA 20MB 14D 10AA 12MB L2');
  await press('#oqTextApply');
  await page.locator('[data-oq-def="P5|back|V"]').tap();
  await page.locator('[data-oq-def="L1|back|VI"]').tap();
  await shot(page, 'spiel');
  await press('#oqSave');

  // Erste Rallye: Gegner nimmt an, EVV-Angriff in Zone 7 (V) gehalten → zuständig ist laut Ausnahme #10.
  await press('[data-tab="rally"]');
  for (const prefix of ['serve|IN', 'or||A2', 'ob2|SET', 'os|', 'of|DEFENSE', 'ed|', 'b2|SET', 'es|', 'att|', 'fin|CONTINUE', 'pz|7', 'od|D1', 'ob2|SET', 'os|', 'of|ERROR']) await act(page, prefix);
  match = await state(page);
  assert.equal(match.rallies.length, 1);
  const defense = match.rallies[0].chain.find(contact => contact.side === 'Gegner' && contact.type === 'Defense');
  assert.deepEqual([defense.defensePosition, defense.player], ['V', '#10']);
  assert.deepEqual(match.rallies[0].defenseMap.Gegner.players[id10], { back: 'V' }, 'Rallye speichert die Zuordnung');
  // Libero bleibt für den hinteren MB #12 auf dem Feld.
  assert.deepEqual(match.opponentTeam.replacement, { libero: id2, replaced: idOf(match, '12'), pending: false });
  const plan = await page.evaluate(rallies => window.EVV_SCOUTING.attackPlacement(rallies), match.rallies);
  assert.deepEqual(plan.opponents.map(entry => [entry.key, entry.pressure]), [['#10', 1]]);
  assert.deepEqual(plan.positions.map(entry => [entry.key, entry.total]), [['V', 1]]);

  // Mini-Feld im Spiel zeigt den Libero auf VI (Ausnahme) und #10 auf V.
  await press('[data-tab="opponent"]');
  await press('#oppQuickFromTab');
  assert.deepEqual(await mini(page), { I: '#8 Z', VI: '#2 L', V: '#10 AA', II: '#14 D', III: '#20 MB', IV: '#26 AA' });
  await press('#oqCancel');

  // Reload: Ausnahmen und Spieler bleiben.
  await page.reload();
  match = await state(page);
  assert.deepEqual(match.defenseMap.Gegner.players, { [id10]: { back: 'V' }, [id2]: { back: 'VI' } });

  // Export und Import.
  const download = page.waitForEvent('download');
  await press('#exportData');
  const file = await (await download).path();
  const payload = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(payload.match.defenseMap.Gegner.players, { [id10]: { back: 'V' }, [id2]: { back: 'VI' } });
  await page.evaluate(() => window.EVV_QS_TEST.newMatch && localStorage.clear());
  const chooser = page.waitForEvent('filechooser');
  await press('#importData');
  await (await chooser).setFiles(file);
  await page.waitForFunction(() => window.EVV_QS_TEST.state().rallies.length === 1);
  match = await state(page);
  assert.deepEqual(match.defenseMap.Gegner.players, { [id10]: { back: 'V' }, [id2]: { back: 'VI' } });
  assert.equal(match.rallies[0].defenseMap.Gegner.players[id2].back, 'VI');
});

test('Gegner schnell im Hochformat: Touch-Ziele, kein horizontales Scrollen, bisherige Einzelbearbeitung bleibt', async t => {
  const { page, press } = await open(t, { width: 820, height: 1180 });
  await press('#oppQuickSetup');
  await page.locator('#oqText').fill('8Z 26AA 20MB 14D 10AA 12MB L2');
  await press('#oqTextApply');
  await assertTouchTargets(page);
  await noHorizontalScroll(page);
  await shot(page, 'hoch');
  await press('#oqSave');
  await press('#startReceive');
  // Gegner schlägt auf: MB #12 auf P6 wird trotzdem durch den Libero ersetzt (P6 ist hinten).
  let match = await state(page);
  assert.equal(match.opponentTeam.replacement?.replaced, idOf(match, '12'));
  // Fokus-Modus: Aufruf über Mehr, bisherige Bearbeitung über #oppPlayerNumber funktioniert weiter.
  await press('#opponentQuickMore');
  await page.locator('.oqDialog').waitFor();
  await page.locator('[data-oq-slot="P4"]').tap();
  for (const key of ['1', '5', 'ok']) await page.locator(`[data-oq-key="${key}"]`).tap();
  await press('#oqSave');
  match = await state(page);
  assert.equal(idOf(match, '15'), idOf({ opponentTeam: match.opponentTeam }, '15'));
  assert.equal(idOf(match, '14'), undefined, '#14 auf P4 zu #15 korrigiert');
  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
  await press('[data-opp-player="4"]');
  assert.equal(await page.locator('#oppPlayerNumber').inputValue(), '15');
  await page.locator('#oppPlayerNumber').fill('16');
  await press('#saveOppPlayer');
  assert.ok(idOf(await state(page), '16'));
});

test('EVV-Ausnahme je Spieler im Dialog Abwehrpositionen: Abwehrkontakt speichert die Position, Undo nimmt sie zurück', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  const before = await state(page);
  // Ein AA aus dem Hinterfeld (P1, P5 oder P6) der EVV-Startsechs.
  const backAA = before.lineup.find((id, index) => [0, 4, 5].includes(index) && /^AA/.test(before.roles[id]));
  assert.ok(backAA, 'AA im Hinterfeld vorhanden');
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
  await page.locator('#defenseMapMore').tap();
  await page.locator('#dmEvvPlayers summary').tap();
  await page.locator(`[data-dm-player="${backAA}"]`).selectOption('V');
  await page.locator('#dmSave').tap();
  let match = await state(page);
  assert.deepEqual(match.defenseMap.EVV.players, { [backAA]: { back: 'V' } });
  await press('#undo');
  assert.equal((await state(page)).defenseMap.EVV.players, undefined);
  if (!await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
  await page.locator('#defenseMapMore').tap();
  await page.locator('#dmEvvPlayers summary').tap();
  await page.locator(`[data-dm-player="${backAA}"]`).selectOption('V');
  await page.locator('#dmSave').tap();
  for (const prefix of ['serve|IN', 'or||A2', 'ob2|SET', 'os|', 'of|DEFENSE']) await act(page, prefix);
  await page.locator(`#flow [data-act^="ed|${backAA}|"]`).first().tap();
  for (const prefix of ['b2|SET', 'es|', 'att|', 'fin|ERROR']) await act(page, prefix);
  match = await state(page);
  const contact = match.rallies[0].chain.find(entry => entry.side === 'EVV' && entry.type === 'Defense');
  assert.equal(contact.defensePosition, 'V');
});
