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

async function open(t, touch = false) {
  const context = await browser.newContext(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  // These legacy paths explicitly exercise manual replacements. The hall suite
  // exercises the new automatic setting using the same real setup.
  await page.locator('#ssAutoLibero').uncheck();
  t.after(() => assert.deepEqual(errors, []));
  const activate = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const menuActions = new Set(['#focusToggle','#scoreFix','#nextSet','#newMatch','#voiceBtn','#exportData','#importData','#printReport']);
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
async function confirmNextSet(page, press, firstServe) {
  await page.locator('#nsServeChoice').selectOption(firstServe);
  await press('#nsStart');
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const capture = async (page, name, selector) => {
  if (!evidence) return;
  const pathName = path.join(evidence, name + '.png');
  if (selector) await page.locator(selector).screenshot({ path: pathName });
  else await page.screenshot({ path: pathName });
};
const score = async page => {
  const { e, o } = await state(page);
  return `${e}:${o}`;
};

async function openOpponent(press) {
  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
}

test('EVV-Trikotnummern lassen sich vor und im Spiel tauschen und über Backup mit Spieler-ID wiederherstellen', async t => {
  const { page, context, press } = await open(t, true);
  await page.setViewportSize({ width: 1180, height: 740 });
  await page.locator('#ssP4').selectOption('felix');
  await page.locator('#oppName').fill('Testgegner');
  await press('#editEvvJerseysSetup');
  const numberOf = id => page.locator('#evvJersey-' + id);
  await numberOf('johann').fill('16');
  await press('#saveEvvJerseys');
  assert.ok(await numberOf('johann').isVisible());
  assert.equal(await page.evaluate(() => window.EVV_QS_TEST.jersey('johann')), '6');
  await numberOf('michael').fill('6');
  await numberOf('reinhold').fill('39');
  await press('#saveEvvJerseys');
  await numberOf('johann').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#ssP4').inputValue(), 'felix');
  assert.equal(await page.locator('#oppName').inputValue(), 'Testgegner');
  assert.match(await page.locator('#ssP1 option:checked').innerText(), /Michael #6/);
  await press('#startReceive');
  const receiver = page.locator('.receptionGrid .row').filter({ hasText: 'Michael' });
  assert.match(await receiver.innerText(), /Michael #6/);
  await press('[data-act="pickReception|michael"]');
  await press('[data-act="rec|michael|A0"]');
  const rally = (await state(page)).rallies[0];
  assert.equal(rally.receiver, 'michael');
  await press('[data-tab="lineup"]');
  await press('#editEvvJerseys');
  await numberOf('michael').fill('42');
  await press('#saveEvvJerseys');
  await press('#moreActions');
  const download = page.waitForEvent('download');
  await press('#exportData');
  const file = await (await download).path();
  const backup = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(backup.match.teams.EVV.players.michael.number, '42');
  assert.equal(backup.match.teams.EVV.players.reinhold.number, '39');
  assert.deepEqual(backup.match.rallies[0], rally);
  await press('#editEvvJerseys');
  await numberOf('michael').fill('64');
  await press('#saveEvvJerseys');
  page.once('dialog', dialog => dialog.accept());
  const chooser = page.waitForEvent('filechooser');
  await press('#importData');
  await (await chooser).setFiles(file);
  await receiver.filter({ hasText: 'Michael #42' }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  assert.match(await receiver.innerText(), /Michael #42/);
  assert.equal(await page.evaluate(() => window.EVV_QS_TEST.jersey('reinhold')), '39');
  assert.deepEqual((await state(page)).rallies[0], rally);
});

test('Gegnerboard hält Setup-Hinweise und Skizzen von der aktuellen Aufstellung getrennt', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppSetter').fill('42');
  await page.locator('#oppR1').fill('43');
  await page.locator('#oppLibero1').fill('91');
  await press('#startServe');
  await press('[data-tab="opponent"]');

  assert.match(await page.locator('#flow [data-opp-rotation]').innerText(), /R1 · Annahme/);
  assert.deepEqual(await page.locator('#flow [data-opp-lineup-player] b').allTextContents(), Array(6).fill('Nr. offen'));
  assert.match(await page.locator('#flow [data-opp-setup-hints]').innerText(), /ohne Positionszuweisung.*Zuspiel #42.*Annahme #43.*Libero #91/s);

  await press('[data-opp-lineup-player="2"]');
  await page.locator('#oppPlayerNumber').fill('42');
  await page.locator('#oppPlayerRole').selectOption('Z');
  await press('#saveOppPlayer');
  assert.match(await page.locator('[data-opp-lineup-player="2"]').innerText(), /#42.*P2 · Z/s);

  await press('[data-act="opponentSketch"]');
  const sketchPlayer = page.locator('[data-opp-sketch-player="2"]');
  await sketchPlayer.scrollIntoViewIfNeeded();
  const point = await sketchPlayer.boundingBox();
  await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
  await page.mouse.down();
  await page.mouse.move(point.x + point.width / 2 - 25, point.y + point.height / 2 + 20);
  await page.mouse.up();
  assert.notEqual(await sketchPlayer.evaluate(el => el.style.left), '77%');

  await press('#oppOpenLineup');
  const lineupPlayer = page.locator('[data-opp-player="2"]');
  assert.match(await lineupPlayer.innerText(), /#42.*P2 · Z/s);
  // dev.14 M3: Aktive Sechs von unserer Bank (vorne II · III · IV am Netz unten) → P2 vorne links (bisher rechts, 77 %).
  // Die Skizze bleibt unverändert und unabhängig von der Aufstellung.
  assert.equal(await lineupPlayer.evaluate(el => el.style.left), '22%');
  assert.equal(await lineupPlayer.evaluate(el => el.style.top), '77%');
  await press('[data-opp-player="2"]');
  assert.equal(await page.locator('#oppPlayerNumber').inputValue(), '42');
});

test('Gegnerangriff speichert ausgewählte Spieler-ID und Regelposition', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-tab="opponent"]');
  await press('[data-opp-lineup-player="4"]');
  await page.locator('#oppPlayerNumber').fill('42');
  await page.locator('#oppPlayerRole').selectOption('AA');
  await press('#saveOppPlayer');
  await press('[data-tab="rally"]');
  await press('[data-act="serve|IN"]');
  await press('[data-act="or||A3"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|III"]');
  const attacker = page.locator('#oppAttackPlayer');
  assert.equal(await attacker.inputValue(), '');
  await attacker.selectOption({ label: 'P4 · #42 · AA' });
  await page.locator('#oppAttackRoute').selectOption('IV');
  await press('[data-act="of|ERROR"]');
  await page.reload();
  const match = await state(page);
  assert.deepEqual(match.rallies.at(-1).chain.find(event => event.type === 'Attack'), {
    side: 'Gegner', type: 'Attack', route: 'IV', setTarget: 'III', result: 'ERROR',
    playerId: match.opponentTeam.lineup[3], player: '#42', position: 4, rotation: 1,
  });
  await press('[data-tab="opponent"]');
  assert.match(await page.locator('#opponentAttackWatch').innerText(), /#42/);
  await press('[data-act="oppAttackAnalysis"]');
  assert.match(await page.locator('#opponentAttackReport').innerText(), /#42/);
  assert.match(await page.locator('#opponentAttackReport').innerText(), /\bIV\b/);
});

test('Gegnerwechsel folgt der aktuellen Rotation und erhält AA, MB und D beim Rückwechsel', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-tab="opponent"]');
  for (const [position, number, role] of [[1, '11', 'AA'], [2, '12', 'MB'], [3, '13', 'D']]) {
    await press(`[data-opp-lineup-player="${position}"]`);
    await page.locator('#oppPlayerNumber').fill(number);
    await page.locator('#oppPlayerRole').selectOption(role);
    await press('#saveOppPlayer');
  }
  await press('[data-tab="rally"]');
  await press('[data-act="quick|Gegner"]');
  await press('[data-tab="opponent"]');
  const expectPlayer = async (position, number, role) => {
    const text = await page.locator(`[data-opp-lineup-player="${position}"]`).innerText();
    assert.match(text, new RegExp(`#${number}.*P${position} · ${role}`, 's'));
  };
  await expectPlayer(6, '11', 'AA');
  await expectPlayer(1, '12', 'MB');
  await expectPlayer(2, '13', 'D');
  await press('#oppSubFromTab');
  await press('[data-opp-sub-position="1"]');
  assert.match(await page.locator('#quickscoutDialogTitle').innerText(), /P1 · #12 raus/);
  await page.locator('#oppSubNumber').fill('22');
  await page.locator('#oppSubRole').selectOption('AA');
  await press('#oppSubSave');
  await expectPlayer(1, '22', 'AA');
  await press('[data-act="opponentCourt"]');
  await press('#oppSubFromBoard');
  assert.match(await page.locator('[data-opp-sub-position="1"]').innerText(), /#22.*Rückwechsel/s);
  await press('[data-opp-sub-position="1"]');
  await press('#oppSubSave');
  await press('#oppClose');
  await expectPlayer(1, '12', 'MB');
  await expectPlayer(6, '11', 'AA');
  await expectPlayer(2, '13', 'D');
  await press('[data-tab="tactics"]');
  const markers = page.locator('#tacticsCourt .evv-away-player');
  for (const [position, number, role] of [[1, '12', 'MB'], [6, '11', 'AA'], [2, '13', 'D']]) {
    const marker = markers.and(page.locator(`[data-player="Gegner:p${position}"]`));
    assert.equal(await marker.locator('.evv-player-name text').textContent(), role);
    assert.match(await marker.getAttribute('aria-label'), new RegExp(number + ' ' + role));
  }
});

test('Gegnerstatistik folgt der Spieler-ID über Nummernkorrektur, Reload und Undo', async t => {
  const { page, press } = await open(t);
  const correctNumber = async number => {
    await openOpponent(press);
    await press('[data-opp-player="2"]');
    await page.locator('#oppPlayerNumber').fill(number);
    await page.locator('#oppPlayerRole').selectOption('AA');
    await press('#saveOppPlayer');
    await press('#oppClose');
    await press('[data-tab="rally"]');
  };
  await page.locator('#oppR1').fill('42');
  await press('#startServe');
  await correctNumber('42');
  await press('[data-act="serve|IN"]');
  await press('[data-act="or|#42|A3"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|IV"]');
  await press('[data-act="of|ERROR"]');
  await correctNumber('43');
  await press('[data-act="serve|IN"]');
  assert.equal(await page.locator('[data-act="or|#42|A0"]').count(), 0);
  await press('[data-act="or|#43|A0"]');
  await page.reload();
  await press('[data-tab="stats"]');
  const rows = page.locator('h3:has-text("Gegner · Spieleraktionen") + div tbody tr');
  assert.deepEqual(await rows.allInnerTexts(), ['#43\t2\t50%\t0\t0\t0']);
  const trend = page.locator('h3:has-text("Gegner · Verlauf") + div b');
  assert.deepEqual(await trend.allTextContents(), ['50%', '1', '0', '0/2']);
  const [first, second] = (await state(page)).rallies;
  assert.equal(first.chain[1].player, '#42');
  assert.equal(first.chain[1].playerId, 'opp-2');
  assert.deepEqual(first.chain.at(-1), {
    side: 'Gegner', type: 'Attack', route: null, setTarget: 'IV', result: 'ERROR', rotation: 1,
  });
  assert.equal(second.chain[1].playerId, 'opp-2');
  await press('#undo');
  await press('[data-tab="stats"]');
  assert.deepEqual(await rows.allInnerTexts(), ['#43\t1\t100%\t0\t0\t0']);
  assert.deepEqual(await trend.allTextContents(), ['100%', '1', '0', '0/1']);
});

test('Gegnerstatistik berücksichtigt gleichzeitigen Nummerntausch in Annahme und Zuspiel', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppR1').fill('42');
  await page.locator('#oppSetter').fill('43');
  await press('#startServe');
  for (const [receiver, setter] of [['42', '43'], ['43', '42']]) {
    await page.evaluate(() => window.EVV_QS_TEST.editOpponentJerseys());
    await page.locator('#oppNum1').fill(receiver);
    await page.locator('#oppNum2').fill(setter);
    await press('#saveOppNum');
    await page.reload();
  }
  await press('[data-act="serve|IN"]');
  assert.equal(await page.locator('[data-act="or|#42|A3"]').count(), 0);
  await press('[data-act="or|#43|A3"]');
  await press('[data-act="ob2|SET"]');
  assert.match(await page.locator('#flow').innerText(), /#42 · Zuspiel/);
});

test('Gegnerstatistik trennt Altaktionen und wertet nur gültige Annahmen', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-tab="stats"]');
  const trend = page.locator('h3:has-text("Gegner · Verlauf") + div b');
  assert.deepEqual(await trend.allTextContents(), ['–', '0', '0', '–']);
  await page.evaluate(() => {
    const api = window.EVV_QS_TEST;
    const receive = (playerId, quality) => ({ side: 'Gegner', type: 'Reception', playerId, player: '#12', quality });
    api.commit('EVV', { chain: [receive('opp-1', 'A3'), receive('opp-1'), receive('opp-2', 'A1'), receive(null, 'A2')] });
    api.commit('Gegner', { event: 'OpponentAttack', result: 'KILL', chain: [
      { side: 'Gegner', type: 'AttackResult', result: 'DEFENDED' },
      { side: 'Gegner', type: 'Set', target: 'III' },
    ] });
    api.commit('Gegner', { event: 'OpponentAttack', result: 'KILL', chain: [
      { side: 'Gegner', type: 'Attack', result: 'KILL' },
    ] });
  });
  await press('[data-tab="stats"]');
  const rows = page.locator('h3:has-text("Gegner · Spieleraktionen") + div tbody tr');
  assert.equal(await rows.count(), 3);
  assert.deepEqual(await rows.locator('td:nth-child(2)').allTextContents(), ['1', '1', '1']);
  assert.deepEqual(await trend.allTextContents(), ['67%', '3', '0', '2/3']);
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) window.EVV_QS_TEST.commit('EVV', { event: 'Quick' });
  });
  await press('[data-tab="stats"]');
  assert.deepEqual(await trend.allTextContents(), ['67%', '3', '0', '1/5']);
});

test('Gegnerstatistik zählt Aufschlagfehler nach Strafpunkt und mehrere Angriffe je Rallye', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('#moreActions');
  await press('#scoreFix');
  await press('[data-penalty="Gegner"]');
  assert.equal(await score(page), '0:1');
  await press('[data-act="opponentServeError|OUT"]');
  assert.equal(await score(page), '1:1');
  const [serveError] = (await state(page)).rallies;
  assert.equal(serveError.phase, 'K1');
  assert.equal(serveError.chain[0].playerId, 'opp-2');
  assert.equal(serveError.chain[0].result, 'ERROR');
  assert.equal(serveError.chain[0].serveError, 'OUT');
  assert.equal(serveError.unforcedErrorSide, 'Gegner');
  await press('[data-act="serve|IN"]');
  await press('[data-act="or||A2"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|IV"]');
  await press('[data-act="of|BLOCK"]');
  await page.locator('[data-act^="ebc|"]').first().click();
  await press('[data-act="ebr|OPP"]');
  await press('[data-act="od|D2"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|III"]');
  await press('[data-act="of|KILL"]');
  await press('#skipMark');
  const { rallies } = await state(page);
  assert.equal(rallies.length, 2);
  assert.deepEqual(rallies[1].chain.filter(x => x.type === 'Attack').map(x => x.result), ['BLOCK_TOUCH', 'KILL']);
  const metrics = await page.evaluate(() => window.EVV_SCOUTING.summarize(window.EVV_QS_TEST.state().rallies));
  assert.deepEqual(metrics.k1, { count: 1, total: 1 });
  assert.deepEqual(metrics.k2, { count: 0, total: 1 });
  assert.equal(metrics.attackKill.total, 0);
  await press('[data-tab="stats"]');
  const trend = page.locator('h3:has-text("Gegner · Verlauf") + div b');
  assert.deepEqual(await trend.allTextContents(), ['100%', '2', '1', '1/2']);
  await capture(page, 'gegnerstatistik-strafpunkt', 'h3:has-text("Gegner · Verlauf") + div');
});

test('Asse beider Teams speichern Aufschläger, Landepunkt und nur ausdrücklich beobachtete Annahme', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-act="serve|ACE"]');
  await page.locator('#aceReceiveId').selectOption('unknown');
  await press('#aceReceptionZone');
  await page.locator('#receptionSeam').check();
  await press('[data-reception-zone="7"]');
  await press('[data-zone="3"]');
  await press('[data-act="serve|NET"]');
  await press('[data-act="opponentServeAce"]');
  await press('[data-zone="8"]');
  assert.equal(await score(page), '1:2');
  const match = await state(page);
  const serves = await page.evaluate(() => window.EVV_SCOUTING.serveAttempts(window.EVV_QS_TEST.state().rallies));
  const [reception] = await page.evaluate(() => window.EVV_SCOUTING.receptionAttempts(window.EVV_QS_TEST.state().rallies));
  assert.deepEqual([reception.receptionZone,reception.seam,reception.seamPartnerId,reception.serve.serveTargetZone],[7,true,null,3]);
  assert.deepEqual(serves.map(({side,result,serveError,quality,serveTargetZone})=>[side,result,serveError,quality,serveTargetZone]),[
    ['EVV','ACE',null,'A0',3], ['EVV','ERROR','NET',null,null], ['Gegner','ACE',null,null,8],
  ]);
  assert.deepEqual(match.marks.map(({side,kind,playerId,zone})=>[side,kind,playerId,zone]),[
    ['EVV','ACE',serves[0].playerId,3], ['Gegner','OPP_ACE',serves[2].playerId,8],
  ]);
  assert.notEqual(match.marks[0].playerId, null);
  assert.notEqual(match.marks[1].playerId, null);
});

test('Tastaturfokus bleibt nach einem EVV-Wechsel bei der Aufstellung', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-tab="lineup"]');
  await page.locator('#lineupSub').focus();
  await page.keyboard.press('Enter');
  const focused = () => page.evaluate(() => document.activeElement.id);
  assert.equal(await focused(), 'modalBox');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'doSub');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'subOut');
  await page.keyboard.press('Escape');
  assert.equal(await focused(), 'lineupSub');

  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).subCount, 1);
  assert.equal(await focused(), 'lineupSub');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'lineupLibero');
});

test('Tastaturfokus bleibt nach einer Libero-Ersetzung bei der Live-Aktion', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await press('#liveOptions summary');
  await page.locator('#rallyLibero').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'lpSave');
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).liberoActive, true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'rallyLibero');
});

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

for (const team of ['EVV', 'Gegner']) {
  test(team + ' · Strafpunkt mit Rotation auf P4, Rückkehr und Undo nach Reload', async t => {
    const { page, press } = await open(t, true);
    const own = team === 'EVV';
    const pending = match => own ? match.liberoPendingReturn : match.opponentTeam.replacement?.pending;
    await page.locator('#oppLibero1').fill('91');
    // Manueller Ablauf: Gegner-Libero-Automatik bewusst aus.
    await page.locator('#ssOppAutoLibero').uncheck();
    await press(own ? '#startReceive' : '#startServe');
    if (own) {
      await press('[data-act="liberoPlanner"]');
      await page.locator('#lpMB').selectOption('arthur');
      await press('#lpSave');
    } else {
      await openOpponent(press);
      await press('[data-opp-player="5"]');
      await press('#oppPlayerLibero');
      await press('#oppLEnter');
      await press('#oppClose');
      await press('[data-tab="rally"]');
    }
    const before = await state(page);
    await press('#moreActions');
    await press('#scoreFix');
    if (own) await capture(page, 'strafpunkt-touch');
    await press(`[data-penalty="${team}"]`);
    const match = await state(page);
    assert.equal(match.serving, own);
    assert.equal(match.rot, own ? before.rot % 6 + 1 : before.rot);
    assert.equal(match.oppRot, own ? 1 : 2);
    assert.equal(match.rallies.length, 0);
    assert.equal(match.events.at(-1).forcedLiberoReturn, team);
    assert.equal(pending(match), true);
    await page.reload();
    await press(own ? '[data-act="liberoPlanner"]' : '[data-act="opponentLibero"]');
    await press(own ? '#lpReturn' : '#oppLReturn');
    if (await page.locator('#oppClose').isVisible()) await press('#oppClose');
    assert.equal((await state(page)).events.at(-1).action, 'return');
    await press('#undo');
    assert.equal(pending(await state(page)), true);
    await press('#undo');
    const restored = await state(page);
    assert.equal(pending(restored), false);
    assert.equal(restored.serving, before.serving);
    assert.deepEqual(restored.events, before.events);
    assert.equal(await score(page), '0:0');
  });
}

test('Libero-Bestätigung, Rallye-Abstand und regulärer Wechsel mit Rückwechsel', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await press('[data-act="liberoPlanner"]');
  assert.equal(await page.locator('#lpLib').inputValue(), 'amar');
  assert.equal(await page.locator('#lpMB').inputValue(), 'dirk');
  assert.equal((await state(page)).liberoOnCourt, '');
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
  await page.reload();
  await press('#undo');
  const reopened = await state(page);
  assert.deepEqual(reopened.subPairs, { niklas: 'dirk' });
  assert.equal(reopened.roles.niklas, 'MB2');
  await press('#undo');
  const initial = await state(page);
  assert.equal(initial.subCount, 0);
  assert.equal(initial.roles.dirk, 'MB2');
  assert.deepEqual(initial.lineup, initial.setStart.lineup);
  assert.deepEqual(initial.subUsed, []);
});

test('Spielunfähigkeit beider Teams per Touch, sofortiger Ersatz und Undo nach Reload', async t => {
  const { page, press } = await open(t, true);
  await press('#setup summary:has-text("Zweiten EVV-Libero melden")');
  await page.locator('#evvLiberoSlot2').selectOption('alex');
  await page.locator('#oppLibero1').fill('91');
  await page.locator('#oppLibero2').fill('92');
  await press('#startServe');
  const evv = '[data-act="liberoPlanner"]';
  const injury = '#modalBox summary:has-text("Spielunfähigkeit")';
  await press(evv);
  await page.locator('#lpLib').selectOption('amar');
  await page.locator('#lpMB').selectOption('dirk');
  await press('#lpSave');
  await press(evv);
  await press(injury);
  await capture(page, 'libero-spielunfaehigkeit-touch');
  await press('#lpInjurySwitch');
  assert.equal((await state(page)).liberoOnCourt, 'alex');
  await press(evv);
  assert.equal(await page.locator('#lpInjurySwitch, #lpSave').count(), 0);
  await press('#modalBox summary:has-text("Libero-Meldung")');
  assert.match(await page.locator('#modalBox').innerText(), /spielunfähig/);
  await press('#lpCancel');

  await openOpponent(press);
  const opponent = async () => {
    await press('[data-opp-player="5"]');
    await press('#oppPlayerLibero');
  };
  await opponent();
  await press('#oppLEnter');
  await opponent();
  await press(injury);
  await press('#oppLInjuryReturn');
  assert.equal((await state(page)).opponentTeam.replacement, null);
  await opponent();
  assert.equal(await page.locator('#oppLId').inputValue(), 'opp-8');
  assert.match(await page.locator('#modalBox').innerText(), /Libero · #92/);
  await page.reload();
  assert.deepEqual((await state(page)).unavailableLiberos, { EVV: ['amar'], Gegner: ['opp-7'] });
  await press('#undo');
  assert.equal((await state(page)).opponentTeam.replacement.libero, 'opp-7');
  assert.deepEqual((await state(page)).unavailableLiberos, { EVV: ['amar'], Gegner: [] });
  await press('#undo');
  await press('#undo');
  assert.equal((await state(page)).liberoOnCourt, 'amar');
  assert.deepEqual((await state(page)).unavailableLiberos, { EVV: [], Gegner: [] });
});

test('Gegner-Libero wird hinausgestellt und Neubenennung aus dem Spielbericht bleibt nach Reload erhalten', async t => {
  const { page, press } = await open(t, true);
  await page.locator('#oppLibero1').fill('91');
  await press('#startServe');
  await openOpponent(press);
  const opponent = async () => {
    await press('[data-opp-player="5"]');
    await press('#oppPlayerLibero');
  };
  await opponent();
  await press('#oppLEnter');
  await opponent();
  await press('#modalBox summary:has-text("Hinausstellung erfassen")');
  await press('#modalBox details.liberoRedesignation:has(#oppLExpNewNumber) > summary');
  await page.locator('#oppLExpNewNumber').fill('93');
  await page.locator('#oppLExpNewConfirmed').check();
  await press('#oppLExpNewRedesignate');
  await page.reload();
  const match = await state(page);
  const replacement = match.opponentTeam.replacement;
  assert.equal(match.opponentTeam.players[replacement.libero].number, '93');
  assert.equal(match.events.at(-1).expelledLibero, 'opp-7');
  assert.deepEqual(match.unavailableLiberos.Gegner, ['opp-7']);
  await press('#undo');
  const restored = await state(page);
  assert.equal(restored.opponentTeam.replacement.libero, 'opp-7');
  assert.equal(restored.opponentTeam.players[replacement.libero], undefined);
  assert.deepEqual(restored.unavailableLiberos.Gegner, []);
});

test('Neubenennung ausgewechselter Starter beider Teams über Reload und Satzwechsel', async t => {
  const { page, press } = await open(t);
  const select = (id, value) => page.locator(id).selectOption(value);
  const home = '[data-act="liberoPlanner"]';
  const away = async () => {
    await press('[data-opp-player="6"]');
    await press('#oppPlayerLibero');
  };
  const nominate = async (prefix, id) => {
    assert.equal(await page.locator(prefix + 'Redesignate').count(), 0, 'L2 ist noch verfügbar');
    await press('#modalBox summary:has-text("Libero auf der Bank")');
    await press(prefix + 'MarkUnavailable');
    await press('#modalBox summary:has-text("Spielunfähigkeit erfassen")');
    await select(prefix + 'RedesignationId', id);
    const before = (await state(page)).events.length;
    await press(prefix + 'Redesignate');
    assert.equal((await state(page)).events.length, before, 'Meldung muss bestätigt sein');
    await page.locator(prefix + 'RedesignationConfirmed').check();
    if (prefix === '#lp' && evidence) {
      await page.locator('#toast').waitFor({ state: 'hidden' });
      await capture(page, 'libero-neubenennung');
    }
    await press(prefix + 'Redesignate');
  };

  await press('#setup summary:has-text("Zweiten EVV-Libero melden")');
  await select('#evvLiberoSlot2', 'alex');
  await page.locator('#oppLibero1').fill('91');
  await page.locator('#oppLibero2').fill('92');
  await press('#startServe');
  await press('#substitute');
  await select('#subOut', 'johann');
  await select('#subIn', 'reinhold');
  await press('#doSub');
  await press(home);
  await select('#lpMB', 'dirk');
  await press('#lpSave');
  await press(home);
  await nominate('#lp', 'johann');

  await openOpponent(press);
  await press('[data-opp-player="2"]');
  await page.locator('#oppPlayerNumber').fill('11');
  await press('#saveOppPlayer');
  await press('[data-opp-player="2"]');
  await press('#oppPlayerSub');
  await page.locator('#oppSubNumber').fill('12');
  await press('#oppSubSave');
  await away();
  await press('#oppLEnter');
  await away();
  await nominate('#oppL', 'opp-2');
  await page.reload();
  const first = await state(page);
  assert.deepEqual(first.events.filter(e => e.redesignatedLibero).map(e => [e.team, e.number, e.pos, e.replaced]),
    [['EVV', '6', 6, 'dirk'], ['Gegner', '11', 6, 'opp-6']]);
  assert.deepEqual([first.subCount, first.opponentTeam.subCount, first.rallies.length], [1, 1, 0]);
  assert.equal(first.liberoOnCourt, 'johann');
  assert.equal(first.opponentTeam.replacement.libero, 'opp-2');
  await press('#substitute');
  await select('#subOut', 'reinhold');
  assert.equal(await page.locator('#subIn option[value="johann"]').count(), 0);
  await press('#cancelSub');
  await openOpponent(press);
  await press('[data-opp-player="6"]');
  assert.equal(await page.locator('#oppPlayerRole').inputValue(), 'L');
  await press('#saveOppPlayer');
  assert.equal((await state(page)).opponentTeam.players['opp-2'].role, first.opponentTeam.players['opp-2'].role);
  await press('[data-opp-player="2"]');
  await press('#oppPlayerSub');
  assert.equal(await page.locator('#oppSubSave').count(), 0);
  await press('#cancelOppPlayer');
  await press('#oppClose');

  await press('[data-tab="rally"]');
  for (let point = 0; point < 25; ++point) await press('[data-act="quick|EVV"]');
  await press('#nextSet');
  assert.equal(await page.locator('#nsP0 option[value="johann"], #nsOpp1 option[value="opp-2"]').count(), 0);
  await confirmNextSet(page, press, 'EVV');
  await page.reload();
  const second = await state(page);
  assert.equal(second.set, 2);
  assert.equal(second.liberoActive, false);
  assert.equal(second.opponentTeam.replacement, null);
  assert.deepEqual(second.opponentTeam.lineup, first.opponentTeam.lineup);
  assert.deepEqual(second.unavailableLiberos, first.unavailableLiberos);
  await press(home);
  assert.equal(await page.locator('#lpLib').inputValue(), 'johann');
  await press('#lpSave');
  await openOpponent(press);
  await away();
  assert.equal(await page.locator('#oppLId').inputValue(), 'opp-2');
  await press('#oppLEnter');
  await page.reload();
  const resumed = await state(page);
  assert.equal(resumed.liberoOnCourt, 'johann');
  assert.equal(resumed.opponentTeam.replacement.libero, 'opp-2');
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
      await confirmNextSet(page, press, index % 2 ? 'EVV' : 'Gegner');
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
  assert.equal(await page.evaluate(() => [window.EVVCourtBoard, window.EVV_FORMATIONS, window.EVV_SCOUTING, window.EVV_MATCHPLAN].every(Boolean)), true);
  await press('#moreActions');
  assert.equal(await page.locator('#moreActions').getAttribute('aria-expanded'), 'true');
});

test('Gegnerwechsel und Zweilibero: stabile IDs über Sideout, Reload und Undo', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppLibero1').fill('91');
  await page.locator('#oppLibero2').fill('92');
  await press('#startServe');
  await openOpponent(press);
  await press('[data-opp-player="2"]');
  await page.locator('#oppPlayerNumber').fill('42');
  await page.locator('#oppPlayerRole').selectOption('MB');
  await press('#saveOppPlayer');
  await press('[data-opp-player="2"]');
  await press('#oppPlayerSub');
  await page.locator('#oppSubNumber').fill('24');
  await press('#oppSubSave');
  const team = async () => (await state(page)).opponentTeam;
  const replacementId = (await team()).lineup[1];
  assert.notEqual(replacementId, (await team()).start[1]);
  await press('#oppClose');
  await press('#undo');
  assert.equal((await team()).lineup[1], (await team()).start[1]);
  assert.equal((await team()).subCount, 0);
  await openOpponent(press);
  await press('[data-opp-player="2"]');
  await press('#oppPlayerSub');
  await page.locator('#oppSubNumber').fill('24');
  await press('#oppSubSave');
  assert.equal((await team()).lineup[1], replacementId);
  await press('#oppClose');
  await press('[data-tab="rally"]');
  await page.getByRole('button', { name: 'Quick Gegner', exact: true }).click();
  await page.reload();
  await openOpponent(press);
  assert.match(await page.locator('[data-opp-player="1"]').innerText(), /#24/);
  await press('[data-opp-player="1"]');
  await press('#oppPlayerSub');
  await press('#oppSubSave');
  assert.equal((await team()).lineup[1], (await team()).start[1]);
  assert.equal((await team()).players[replacementId].number, '24');
  assert.match(await page.locator('[data-opp-player="1"]').innerText(), /#42/);
  await press('#oppClose');
  await press('[data-tab="rally"]');
  await page.getByRole('button', { name: 'Quick EVV', exact: true }).click();
  await openOpponent(press);
  await press('[data-opp-player="5"]');
  await press('#oppPlayerLibero');
  await press('#oppLEnter');
  assert.match(await page.locator('[data-opp-player="5"]').innerText(), /#91/);
  await press('[data-opp-player="5"]');
  await press('#oppPlayerLibero');
  await press('#oppLEnter');
  assert.match(await page.locator('#toast').innerText(), /Zwischen Libero-Ersetzungen/);
  await press('#oppLCancel');
  await press('#oppClose');
  await press('[data-tab="rally"]');
  await page.getByRole('button', { name: 'Quick EVV', exact: true }).click();
  await openOpponent(press);
  await press('[data-opp-player="5"]');
  await press('#oppPlayerLibero');
  await press('#oppLEnter');
  assert.match(await page.locator('[data-opp-player="5"]').innerText(), /#92/);
  await press('#oppClose');
  await press('[data-tab="rally"]');
  await page.getByRole('button', { name: 'Quick Gegner', exact: true }).click();
  assert.equal((await team()).replacement.pending, true);
  await press('#undo');
  assert.equal((await team()).replacement.pending, false);
  await page.getByRole('button', { name: 'Quick Gegner', exact: true }).click();
  await press('[data-act="opponentLibero"]');
  await press('#oppLReturn');
  assert.equal((await team()).replacement, null);
  if (await page.locator('#oppClose').isVisible()) await press('#oppClose');
  await press('#undo');
  assert.equal((await team()).replacement.pending, true);
  await press('[data-act="opponentLibero"]');
  await press('#oppLReturn');
  assert.deepEqual((await state(page)).events.filter(e => e.team === 'Gegner').map(e => e.action || e.return), [false, true, 'enter', 'switch', 'return']);
  await capture(page, 'gegner-libero-historie');
  if (await page.locator('#oppClose').isVisible()) await press('#oppClose');
  await press('[data-tab="rally"]');
  while (!(await state(page)).setEnded) await page.getByRole('button', { name: 'Quick EVV', exact: true }).click();
  await press('#nextSet');
  // dev.14a: Spielerauswahl liegt unter der Aufstellungskarte im aufklappbaren Bereich.
  await page.locator('#nsOpponentDetails > summary').click();
  await page.locator('#nsOpp1').selectOption(replacementId);
  await confirmNextSet(page, press, 'Gegner');
  const secondSet = await state(page);
  assert.equal(secondSet.set, 2);
  assert.equal(secondSet.opponentTeam.start[1], replacementId);
  assert.notEqual(secondSet.sets[0].teams.Gegner.start[1], replacementId);
  assert.equal(secondSet.opponentTeam.subCount, 0);
});

test('Zuspieler und Dankeball live erfassen und bis zum Satzfilter auswerten', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppR1').fill('12');
  await press('#startReceive');
  await press('[data-act="pickReception|michael"]');
  await press('[data-act="rec|michael|A3"]');
  await press('[data-act="b2|SET"]');
  assert.equal(await page.locator('#rallySetter').inputValue(), 'johann');
  await press('[data-act="es|III"]');
  await press('[data-act="att|janik|III"]');
  await press('[data-act="fin|BLOCK_OUT"]');
  assert.equal(await score(page), '1:0');

  await press('[data-act="serve|IN"]');
  await press('[data-act="or|#12|A3"]');
  await press('[data-act="ob2|FREE|6"]');
  await press('[data-act="ed|janik|D3"]');
  await press('[data-act="b2|SET"]');
  await page.locator('#rallySetter').selectOption('');
  await press('[data-act="es|IV"]');
  await press('[data-act="att|arthur|IV"]');
  await press('[data-act="fin|BLOCK_OUT"]');
  assert.equal(await score(page), '2:0');

  await press('[data-act="serve|IN"]');
  await press('[data-act="or|#12|A3"]');
  await press('[data-act="ob2|FREE|6"]');
  await press('[data-act="ed|janik|D0"]');
  await press('[data-act="d0|LOST"]');
  assert.equal(await score(page), '2:1');
  const [k1, freeBall, defenseError] = (await state(page)).rallies;
  assert.equal(k1.chain.find(contact => contact.type === 'Set').player, 'johann');
  assert.equal(freeBall.chain.find(contact => contact.type === 'Set' && contact.side === 'EVV').player, null);
  assert.equal(defenseError.chain.at(-1).result, 'DIRECT_ERROR');
  assert.equal(defenseError.chain.some(contact => contact.type === 'Attack'), false);

  await press('[data-tab="stats"]');
  await page.locator('#analysisSetter').selectOption('johann');
  await page.locator('#analysisPhase').selectOption('K1');
  assert.match(await page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'III', exact: true }) }).innerText(), /1\/1 · 100%/);
  assert.match(await page.locator('#scoutingAnalysis').innerText(), /Direkter Angriffspunkt\s+1\/2 · 50%/);
  await capture(page, 'zuspieler-cockpit-dankeball');
});

test('Gegner-D0 zählt als direkter EVV-K3-Angriffspunkt und bleibt nach Reload erhalten', async t => {
  const { page, press } = await open(t);
  await press('#startReceive');
  await press('[data-act="pickReception|michael"]');
  await press('[data-act="rec|michael|A3"]');
  await press('[data-act="b2|SET"]');
  await press('[data-act="es|III"]');
  await press('[data-act="att|janik|III"]');
  await press('[data-act="fin|CONTINUE"]');
  await press('[data-act="od|D3"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|IV"]');
  await press('[data-act="of|DEFENSE"]');
  await press('[data-act="ed|janik|D3"]');
  await press('[data-act="b2|SET"]');
  await press('[data-act="es|III"]');
  await press('[data-act="att|janik|III"]');
  await press('[data-act="fin|CONTINUE"]');
  await press('[data-act="od|D0"]');
  assert.equal(await score(page), '0:0');
  await press('[data-act="d0|LOST"]');
  assert.equal(await score(page), '1:0');
  const [rally] = (await state(page)).rallies;
  assert.equal(rally.phase, 'K1');
  assert.equal(rally.chain.at(-1).result, 'DIRECT_ERROR');
  assert.equal(rally.chain.at(-3).result, 'KILL');

  await page.evaluate(() => {
    const key = 'evvQuickScoutV2';
    const backup = JSON.parse(localStorage.getItem(key));
    const [{ chain }] = backup.st.rallies;
    chain.at(-2).result = 'CONTINUE';
    chain.at(-3).result = 'CONTINUE';
    localStorage.setItem(key, JSON.stringify(backup));
  });
  await page.reload();
  assert.equal(await score(page), '1:0');
  assert.equal((await state(page)).rallies[0].chain.at(-3).result, 'KILL');
  await press('[data-tab="stats"]');
  assert.match(await page.locator('#scoutingAnalysis').innerText(), /Angriffspunkte \/ Versuche\s+1\/1 · 100%/);
  await press('#undo');
  assert.equal(await score(page), '0:0');
});

test('Matchplan speichert Trainerziele über Reload und Backup-Import', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-act="quick|EVV"]');
  await press('[data-act="quick|Gegner"]');
  await press('[data-matchplan-detail="score"]');
  const editor = page.locator('#matchplanEditor');
  await editor.locator('input[name="curve"]').fill('0:0, 1:6, 23:25');
  await editor.locator('input[name="middlePlus"]').fill('40');
  await editor.getByRole('button', { name: 'Trainerziele speichern' }).click();
  assert.match(await editor.getByRole('status').innerText(), /Trainerziele gespeichert/);
  await press('[data-tab="rally"]');
  assert.match(await page.locator('[data-matchplan-detail="score"]').innerText(), /1\/6 · −5/);
  await page.reload();
  assert.match(await page.locator('[data-matchplan-detail="score"]').innerText(), /1\/6 · −5/);
  await press('[data-tab="matchplan"]');
  assert.equal(await editor.locator('input[name="middlePlus"]').inputValue(), '40');
  await capture(page, 'matchplan-trainerziele');

  await press('#moreActions');
  const download = page.waitForEvent('download');
  await press('#exportData');
  const backup = await (await download).path();
  assert.deepEqual(JSON.parse(await readFile(backup, 'utf8')).match.matchplan.curve, [[0, 0], [1, 6], [23, 25]]);
  await editor.locator('input[name="curve"]').fill('0:0, 1:2, 23:25');
  await editor.getByRole('button', { name: 'Trainerziele speichern' }).click();
  page.once('dialog', dialog => dialog.accept());
  const chooser = page.waitForEvent('filechooser');
  await press('#importData');
  await (await chooser).setFiles(backup);
  await page.locator('[data-matchplan-detail="score"]').waitFor();
  assert.match(await page.locator('[data-matchplan-detail="score"]').innerText(), /1\/6 · −5/);
});

test('Taktik: Vorlagen, Overlap-Schutz, Backup-Import und geschütztes Live-Feld', async t => {
  const { page, press } = await open(t);
  const errors = page.locator('#tacticsOverlap');
  await press('#startReceive');
  await press('[data-tab="tactics"]');
  assert.match(await page.locator('#tacticsInfo').innerText(), /Läufer/);
  const svg = page.locator('#tacticsCourt svg');
  const player = page.locator('#tacticsCourt [data-player="EVV:p4"]');
  async function drag(from, to) {
    await svg.scrollIntoViewIfNeeded();
    const [a, b] = await svg.evaluate((node, coords) => coords.map(([x, y]) => {
      const p = node.createSVGPoint();
      p.x = x * 450;
      p.y = y * 900;
      const screen = p.matrixTransform(node.getScreenCTM());
      return [screen.x, screen.y];
    }), [from, to]);
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 4 });
    await page.mouse.up();
  }
  const positionBefore = await player.getAttribute('transform');
  const position = positionBefore.match(/translate\(([^,]+),([^\)]+)\)/).slice(1).map(Number);
  await drag([position[0] / 450, position[1] / 900], [.91, .94]);
  assert.equal(await player.getAttribute('transform'), positionBefore);
  assert.match(await errors.getAttribute('class'), /invalid/);
  await press('#tacticsCourt [data-tool="ball"]');
  const arrowsBefore = await svg.locator('.evv-arrow').count();
  await drag([.12, .8], [.74, .83]);
  assert.equal(await svg.locator('.evv-arrow').count(), arrowsBefore + 1);
  await capture(page, 'taktik-pfeile', '#tacticsCourt svg');
  assert.doesNotMatch(await errors.getAttribute('class'), /invalid/);
  await press('#tacticsSaveDefault');
  const fresh = await state(page);
  assert.equal(Object.values(fresh.tacticalDefaults)[0].arrows.length, arrowsBefore + 1);
  await page.reload();
  await press('[data-tab="tactics"]');
  assert.equal(await svg.locator('.evv-arrow').count(), arrowsBefore + 1);
  if (await page.locator('#moreActions').isVisible()) await press('#moreActions');
  const downloadRequest = page.waitForEvent('download');
  await press('#exportData');
  const download = await downloadRequest;
  const file = await download.path();
  const backup = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(backup.match.tacticalDefaults, fresh.tacticalDefaults);
  await press('#tacticsCourt [data-tool="run"]');
  await drag([.22, .72], [.56, .82]);
  assert.equal(await svg.locator('.evv-arrow').count(), arrowsBefore + 2);

  page.once('dialog', dialog => dialog.accept());
  const fileChooser = page.waitForEvent('filechooser');
  await press('#importData');
  const chooser = await fileChooser;
  await chooser.setFiles({ name: 'quickscout-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  // Das Taktikfeld liegt im Fokus-Modus nicht in der Live-Ansicht.
  await press('#focusToggle');
  await page.locator('#liveCourtPanel summary').waitFor();
  await page.locator('#liveCourtPanel summary').click();
  const liveArrows = page.locator('#liveCourt svg .evv-arrow');
  await liveArrows.first().waitFor();
  assert.equal(await liveArrows.count(), arrowsBefore + 1);
  assert.equal(await page.locator('#liveCourt [data-tool]').count(), 0);
  assert.deepEqual((await state(page)).tacticalDefaults, fresh.tacticalDefaults);
});

test('App-Rotation und Zuspielerposition bleiben bei freiem Start getrennt', async t => {
  const { page, press } = await open(t);
  await page.locator('#startRotation').selectOption('R4');
  const displacedRole = await page.locator('#ssR2').inputValue();
  await page.locator('#ssR3').selectOption(displacedRole);
  await page.locator('#ssR2').selectOption('Z');
  await press('#startReceive');
  assert.equal(await page.locator('#rotationBadge').innerText(), 'EVV R4');
  assert.equal(await page.locator('#setterPosition').innerText(), 'Zuspieler P3 · Läufer III');
  await press('[data-tab="tactics"]');
  assert.match(await page.locator('#tacticsInfo').innerText(), /Zuspieler P3 · Läufer III/);
  await press('[data-tab="rally"]');
  await press('[data-act="quick|EVV"]');
  assert.equal(await page.locator('#rotationBadge').innerText(), 'EVV R5');
  assert.equal(await page.locator('#setterPosition').innerText(), 'Zuspieler P2 · Läufer II');
  await press('[data-act="quick|EVV"]');
  await page.reload();
  const match = await state(page);
  assert.deepEqual(match.rallies.map(rally => [rally.rotation, rally.evvSetterPosition]), [[4, 3], [5, 2]]);
  await press('[data-tab="stats"]');
  assert.match(await page.locator('#playerReport').innerText(), /R4\s+P3: 1/);
  assert.match(await page.locator('#playerReport').innerText(), /R5\s+P2: 1/);
  await press('#moreActions');
  const [report] = await Promise.all([page.waitForEvent('popup'), press('#printReport')]);
  assert.match(await report.locator('body').innerText(), /R4\s+P3: 1/);
});

test('Sechs Läufer, K2, Aufstellung und Auszeit verwenden dasselbe Feld', async t => {
  const { page, press } = await open(t);
  await page.setViewportSize({ width: 1280, height: 1100 });
  await press('#startReceive');
  await press('[data-tab="tactics"]');
  const seen = new Set();
  for (let rotation = 1; rotation <= 6; rotation++) {
    await page.locator('#tacticsRotation').selectOption(String(rotation));
    const info = await page.locator('#tacticsInfo').innerText();
    const runner = /Zuspieler P[1-6] · Läufer ([IV]+)/.exec(info)?.[1];
    assert.ok(runner, info);
    seen.add(runner);
    assert.equal(await page.locator('#tacticsCourt [data-player]').count(), 12);
    assert.equal(await page.locator('#tacticsOverlap').innerText(), 'Aufstellungsreihenfolge geprüft.');
    await capture(page, `laeufer-${runner.toLowerCase()}`, '#tacticsCourt svg');
  }
  assert.deepEqual([...seen].sort(), ['I', 'II', 'III', 'IV', 'V', 'VI']);
  await page.locator('#tacticsPhase').selectOption('k2');
  await page.locator('#tacticsLane').selectOption('I');
  assert.match(await page.locator('#tacticsInfo').innerText(), /Block: P3, P4/);
  await capture(page, 'k2-hinterfeld', '#tacticsCourt svg');
  await press('[data-tab="lineup"]');
  assert.equal(await page.locator('#lineupCourt [data-player]').count(), 12);
  await capture(page, 'aufstellung-beide-teams', '#lineupCourt svg');
  await press('#timeout');
  await press('#toEVV');
  assert.equal(await page.locator('#timeoutCourt [data-player]').count(), 12);
  assert.equal(await page.locator('#timeoutCourt [data-tool]').count(), 0);
  await capture(page, 'auszeit-feld');
  await press('#timeoutClose');
  assert.equal((await state(page)).rot, 1);
});

test('Navigation bleibt auf Telefon, iPad-Größe und Desktop erreichbar', async t => {
  const { page, press } = await open(t, true);
  await press('#startServe');
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(sideRails => {
      const actions = document.querySelector('.bottom').getBoundingClientRect();
      const views = document.querySelector('.tabs').getBoundingClientRect();
      const flow = document.querySelector('#flow').getBoundingClientRect();
      return sideRails
        ? views.right <= flow.left && actions.left >= flow.right
        : Math.abs(actions.top - views.bottom) < 1;
    }, width >= 950);
    const viewport = await page.evaluate(() => ({
      width: innerWidth,
      content: document.documentElement.scrollWidth,
      linkHeights: [...document.querySelectorAll('.tabs button')].map(button => button.getBoundingClientRect().height),
    }));
    assert.equal(viewport.content, viewport.width);
    assert.ok(viewport.linkHeights.every(height => height >= 44));
    await press('[data-tab="matchplan"]');
    await press('[data-tab="rally"]');
    await page.locator('#timeout').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'modalBox');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'toCancel');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'toEVV');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'timeout');
  }
});

test('Detail-Scouting läuft bei unbekannter Gegneraufstellung weiter', async t => {
  const { page, press } = await open(t);
  await press('#startServe');
  await press('[data-act="serve|IN"]');
  await press('[data-act="or||A0"]');
  const game = await state(page);
  assert.equal(game.e, 1);
  assert.equal(game.rallies[0].chain.find(contact => contact.type === 'Reception').player, '');
  assert.equal(game.rallies[0].evvRoles.johann, 'Z');
});
