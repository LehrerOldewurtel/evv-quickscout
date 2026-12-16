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
  ['formationen.js', 'text/javascript'], ['court-board.js', 'text/javascript'],
  ['scouting-analysis.js', 'text/javascript'], ['matchplan.js', 'text/javascript'],
  ['court-board.css', 'text/css'], ['matchplan.css', 'text/css'], ['quickscout-theme.css', 'text/css'],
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
  await page.getByText('Gegner-Startsechs anpassen', { exact: true }).click();
  await page.locator('#nsOpp1').selectOption(replacementId);
  await press('#nsRec');
  const secondSet = await state(page);
  assert.equal(secondSet.set, 2);
  assert.equal(secondSet.opponentTeam.start[1], replacementId);
  assert.notEqual(secondSet.sets[0].opponentTeam.start[1], replacementId);
  assert.equal(secondSet.opponentTeam.subCount, 0);
});

test('Zuspieler und Dankeball live erfassen und bis zum Satzfilter auswerten', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppR1').fill('12');
  await press('#startReceive');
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
  await page.locator('#liveCourtPanel summary').waitFor();
  await page.locator('#liveCourtPanel summary').click();
  const liveArrows = page.locator('#liveCourt svg .evv-arrow');
  await liveArrows.first().waitFor();
  assert.equal(await liveArrows.count(), arrowsBefore + 1);
  assert.equal(await page.locator('#liveCourt [data-tool]').count(), 0);
  assert.deepEqual((await state(page)).tacticalDefaults, fresh.tacticalDefaults);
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
    const runner = /Läufer ([IV]+) · Zuspiel P[1-6]/.exec(info)?.[1];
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
    await page.waitForFunction(() => {
      const actions = document.querySelector('.bottom').getBoundingClientRect();
      const views = document.querySelector('.tabs').getBoundingClientRect();
      return Math.abs(actions.top - views.bottom) < 1;
    });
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
