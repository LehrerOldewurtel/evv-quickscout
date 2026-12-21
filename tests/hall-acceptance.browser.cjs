const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { after, before, test } = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
const mimeTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};
let server;
let browser;
let base;

before(async () => {
  server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    const location = path.resolve(app, file);
    const mimeType = mimeTypes[path.extname(location)];
    if (!location.startsWith(app + path.sep) || !mimeType) return res.writeHead(404).end();
    try {
      const content = await readFile(location);
      res.writeHead(200, { 'Content-Type': mimeType }).end(content);
    } catch (error) {
      if (!res.headersSent) res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
      else res.destroy(error);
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

async function open(t, viewport = { width: 1280, height: 740 }) {
  const context = await browser.newContext({ viewport, hasTouch: true, reducedMotion: 'reduce' });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(base);
  return { page, context, press: selector => page.locator(selector).tap() };
}

const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const serverText = page => page.locator('#serverText').innerText();
async function openMore(page, press) {
  if (await page.locator('#moreActions').getAttribute('aria-expanded') !== 'true') await press('#moreActions');
}
const roster = ['johann', 'dirk', 'michael', 'jens', 'janik', 'arthur'];
const roles = ['Z', 'MB2', 'AA1', 'D', 'MB1', 'AA2'];

async function chooseSix(page, prefix, players, playerRoles) {
  for (const [index, player] of players.entries()) {
    await page.locator(`#${prefix}P${index}`).selectOption(player);
  }
  for (const [index, role] of playerRoles.entries()) {
    await page.locator(`#${prefix}R${index}`).selectOption(role);
  }
}

async function startSchmidt(page, press, { first = 'Receive', rotation = 'R1', libero = false, away = [] } = {}) {
  await page.locator('#oppName').fill('Schmidt');
  await page.locator('#startRotation').selectOption(rotation);
  await chooseSix(page, 'ss', roster, roles);
  if (away.length) {
    await press('#openingLineups > details > summary');
    for (const [i, [number, role]] of away.entries()) {
      await page.locator(`#ssOppNumber${i}`).fill(number);
      if (role) await page.locator(`#ssOppRole${i}`).selectOption(role);
    }
  }
  await page.locator('#ssAutoLibero').setChecked(libero);
  await page.locator('#ssServeChoice').selectOption(first === 'Serve' ? 'EVV' : 'Gegner');
  await press('#start' + first);
  await page.waitForFunction(() => window.EVV_QS_TEST.state().started);
}

async function opponentNumber(page, press, position, number, role) {
  await press('[data-tab="opponent"]');
  await press(`[data-opp-lineup-player="${position}"]`);
  await page.locator('#oppPlayerNumber').fill(number);
  if (role) await page.locator('#oppPlayerRole').selectOption(role);
  await press('#saveOppPlayer');
  await press('[data-tab="rally"]');
}

function checkpoint(match) {
  return {
    score: [match.e, match.o], serving: match.serving,
    rotations: [match.rot, match.oppRot], liberoActive: match.liberoActive,
    liberoPendingReturn: match.liberoPendingReturn,
    libero: match.liberoOnCourt, replaced: match.liberoReplacedId,
    rallies: match.rallies, events: match.events,
  };
}

async function position(page, id) {
  return page.evaluate(player => window.EVV_QS_TEST.courtPos(player), id);
}

async function seedPoints(page, team, count) {
  await page.evaluate(({ team, count }) => {
    for (let point = 0; point < count; point++) window.EVV_QS_TEST.commit(team, { event: 'Quick' });
  }, { team, count });
}

async function startSecondSet(page, press, first) {
  await press('#prep');
  await page.locator('#nsServeChoice').selectOption(first);
  await press('#nsStart');
  await page.waitForFunction(() => window.EVV_QS_TEST.state().set === 2);
}

test('Hallenlauf: bestätigtes R2 nach Satz 1, P1/P2 und Gegnernummer bleiben über Sideout und Reload', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press, { rotation: 'R3', libero: true,
    away: [['8', 'Z'], ['19', 'MB'], ['30', 'AA'], ['12', 'D'], ['16', 'MB'], ['5', 'AA']] });
  await press('#substitute');
  await page.locator('#subOut').selectOption('michael');
  await page.locator('#subIn').selectOption('felix');
  await press('#doSub');
  assert.equal((await state(page)).subCount, 1);
  await press('[data-act="opponentServeError|OUT"]');
  await press('[data-act="serve|NET"]');
  await seedPoints(page, 'Gegner', 24);
  const previous = await state(page);
  assert.deepEqual([previous.e, previous.o, previous.rot, previous.setEnded], [1, 25, 4, true]);
  assert.equal(previous.liberoActive, true);

  await press('#prep');
  const positions = () => Promise.all(roster.map((_, i) => page.locator(`#nsP${i}`).inputValue()));
  assert.deepEqual(await positions(), roster);
  await page.locator('#nsRot').selectOption('1');
  const r1 = await positions();
  await page.locator('#nsRot').selectOption('2');
  assert.deepEqual(await positions(), [...r1.slice(1), r1[0]]);
  const drafted = ['michael', 'johann', 'janik', 'arthur', 'jens', 'dirk'];
  await chooseSix(page, 'ns', drafted, ['AA1', 'Z', 'MB1', 'AA2', 'D', 'MB2']);
  // dev.14a: Spielerauswahl liegt unter der Aufstellungskarte im aufklappbaren Bereich.
  await page.locator('#nsOpponentDetails > summary').click();
  await page.locator('#nsOppRot').selectOption('1');
  for (const [index, id] of previous.opponentTeam.start.slice(0, 5).entries()) {
    await page.locator(`#nsOpp${index}`).selectOption(id);
  }
  await page.locator('#nsOpp5').selectOption('new');
  await page.locator('#nsOppNumber5').fill('55');
  await page.locator('#nsOppRole5').selectOption('MB');
  await page.locator('#nsServeChoice').selectOption('Gegner');
  const preview = await page.locator('#nsServePreview').innerText();
  assert.match(preview, /P1.*#8|#8.*P1/s);
  assert.match(preview, /P2.*Johann|Johann.*P2/s);
  assert.deepEqual(await Promise.all(drafted.map((_, i) => page.locator(`#nsP${i}`).inputValue())), drafted);
  await press('#nsStart');
  await page.waitForFunction(() => window.EVV_QS_TEST.state().set === 2);
  const started = await state(page);
  assert.deepEqual([started.setStart.rot, started.setStart.oppRot, started.setStart.serving], [2, 1, false]);
  assert.deepEqual(started.setStart.lineup, drafted);
  assert.equal(started.opponentTeam.players[started.opponentTeam.start[5]].number, '55');
  assert.equal(started.opponentTeam.players[started.opponentTeam.start[5]].role, 'MB');
  assert.match(await serverText(page), /Schmidt.*#8/);
  assert.match(await page.locator('#setterPosition').innerText(), /P2.*Läufer II/);
  await press('[data-act="opponentServeError|OUT"]');
  const sideout = await state(page);
  assert.deepEqual([sideout.e, sideout.o, sideout.rot, sideout.oppRot], [1, 0, 3, 1]);
  assert.equal(await position(page, 'johann'), 1);
  assert.match(await serverText(page), /Johann/);
  await page.reload();
  assert.deepEqual(checkpoint(await state(page)), checkpoint(sideout));
  assert.match(await serverText(page), /Johann/);
});

test('Hallenlauf: Schmidt #8 Aus, eigener Aufschlagverlust und zwei atomare Undo-Schritte', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press, { libero: true, away: [['8', 'AA']] });
  const before = await state(page);
  assert.deepEqual([before.e, before.o, before.serving], [0, 0, false]);
  assert.equal(before.liberoOnCourt, 'amar');
  assert.equal(before.liberoReplacedId, 'janik');
  assert.equal(before.liberoActive, true);
  assert.equal(await position(page, 'amar'), 5);
  assert.equal(await position(page, 'dirk'), 2);
  assert.match(await serverText(page), /Schmidt.*#8/);
  await press('[data-act="opponentServeError|OUT"]');
  const first = await state(page);
  assert.deepEqual([first.e, first.o, first.rot, first.oppRot, first.serving], [1, 0, 2, 1, true]);
  assert.equal(first.liberoActive, false);
  assert.ok(!first.liberoPendingReturn);
  assert.equal(await position(page, 'janik'), 4);
  assert.equal(await position(page, 'dirk'), 1);
  assert.match(await serverText(page), /Dirk/);
  assert.equal(first.rallies.length, 1);
  assert.equal(first.rallies[0].event, 'OpponentServe');
  assert.equal(first.rallies[0].unforcedErrorSide, 'Gegner');

  await press('[data-act="serve|NET"]');
  const second = await state(page);
  assert.deepEqual([second.e, second.o, second.rot, second.oppRot, second.serving], [1, 1, 2, 2, false]);
  assert.equal(second.rallies.length, 2);
  assert.equal(second.rallies[1].unforcedErrorSide, 'EVV');
  assert.equal(second.liberoActive, true);
  assert.equal(second.liberoOnCourt, 'amar');
  assert.equal(second.liberoReplacedId, 'dirk');
  assert.equal(await position(page, 'amar'), 1);
  await press('#undo');
  assert.deepEqual(checkpoint(await state(page)), checkpoint(first));
  assert.match(await serverText(page), /Dirk/);
  await press('#undo');
  assert.deepEqual(checkpoint(await state(page)), checkpoint(before));
  assert.match(await serverText(page), /Schmidt.*#8/);
});

test('Hallenlauf: Satzaufstellung vor dem ersten Ball und ab einem Spielstand korrigieren', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press);
  async function openCorrection() {
    await openMore(page, press);
    await press('#correctLineup');
  }
  await openCorrection();
  await page.locator('#csRot').selectOption('2');
  await page.locator('#csServeChoice').selectOption('EVV');
  await press('#csStart');
  const opening = await state(page);
  assert.deepEqual([opening.e, opening.o, opening.rot, opening.setStart.rot, opening.serving], [0, 0, 2, 2, true]);
  assert.equal(opening.events.at(-1).opening, true);

  await press('[data-act="quick|EVV"]');
  const firstPoint = await state(page);
  await openCorrection();
  assert.match(await page.locator('#modalBox').innerText(), /Ab 1:0.*Zuordnungen bleiben erhalten/s);
  await page.locator('#csRot').selectOption('4');
  await page.locator('#csServeChoice').selectOption('Gegner');
  await press('#csStart');
  const later = await state(page);
  assert.deepEqual([later.e, later.o, later.rot, later.serving], [1, 0, 4, false]);
  assert.equal(later.events.at(-1).type, 'lineupCorrection');
  assert.equal(later.events.at(-1).opening, false);
  assert.deepEqual(later.rallies, firstPoint.rallies);
  await press('#undo');
  assert.deepEqual(checkpoint(await state(page)), checkpoint(firstPoint));
});

test('Hallenlauf: lückenlose Aufschlagfolge neu ableiten und unvollständige Historie offen lassen', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press, { away: [['8'], ['19'], ['30'], ['12'], ['16'], ['5']] });
  await seedPoints(page, 'EVV', 2);
  const initial = await state(page);
  assert.deepEqual(initial.rallies.map(rally => [rally.before, rally.after, rally.rotation]),
    [['0:0', '1:0', 1], ['1:0', '2:0', 2]]);

  async function review() {
    await openMore(page, press);
    await press('#correctLineup');
    await press('#reviewStartingServe');
    await page.locator('#hsRot').selectOption('3');
    await page.locator('#hsServeChoice').selectOption('EVV');
    await press('#hsStart');
  }
  await review();
  assert.equal(await page.locator('#modalBox tbody tr').count(), 2);
  assert.match(await page.locator('#modalBox tbody').innerText(), /Abgeleitet/);
  await press('#hsApply');
  const replay = await state(page);
  const contacts = rallies => rallies.map(({ before, after, winner, event, chain }) => [before, after, winner, event, chain]);
  assert.deepEqual(contacts(replay.rallies), contacts(initial.rallies));
  assert.deepEqual(replay.rallies.map(rally => [rally.rotation, rally.derivedServe.playerId]),
    [[3, 'michael'], [3, 'michael']]);
  await page.reload();
  await press('#undo');
  assert.deepEqual(checkpoint(await state(page)), checkpoint(initial));

  await openMore(page, press);
  await press('#scoreFix');
  await press('[data-f="e,1"]');
  const incomplete = await state(page);
  await review();
  assert.match(await page.locator('#modalBox [role="status"]').innerText(), /Zuordnung offen/);
  assert.equal(await page.locator('#hsApply').count(), 0);
  assert.deepEqual(checkpoint(await state(page)), checkpoint(incomplete));
});

async function checkDock(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const result = await page.evaluate(() => {
    const targets = ['#undo', '#timeout', '#substitute'].map(selector => {
      const button = document.querySelector(selector);
      if (!button) return { selector, available: false };
      const { x, y, width, height } = button.getBoundingClientRect();
      return { selector, x, y, width, height, available: width >= 44 && height >= 44 && y >= 0 &&
        y + height <= innerHeight && button.contains(document.elementFromPoint(x + width / 2, y + height / 2)) };
    });
    return { targets, contentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth };
  });
  assert.equal(result.contentWidth, result.viewportWidth);
  for (const target of result.targets) assert.ok(target.available, JSON.stringify(target));
}

function defenseMarkers(page, team) {
  return page.locator(`#tacticsCourt [data-team="${team}"][data-defense-slot]`).evaluateAll(markers =>
    markers.map(mark => ({ id: mark.dataset.player, slot: mark.dataset.defenseSlot, role: mark.dataset.role,
      position: mark.dataset.position, target: mark.dataset.defenseTarget, point: mark.getAttribute('transform') })));
}

async function drag(page, context, selector) {
  const marker = page.locator(selector);
  await marker.scrollIntoViewIfNeeded();
  const box = await marker.boundingBox();
  assert.ok(box);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (engine === 'chromium') {
    const touch = await context.newCDPSession(page);
    try {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 24, y: y + 15 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await touch.detach();
    }
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 24, y + 15, { steps: 4 });
    await page.mouse.up();
  }
}

test('Hallenlauf: Live-Touch quer/hoch, Abwehrschema, Einzel-Drag und IV-Variante getrennt von III', async t => {
  const { page, context, press } = await open(t);
  await startSchmidt(page, press, { libero: true,
    away: [['8', 'Z'], ['19', 'MB'], ['30', 'AA'], ['12', 'D'], ['16', 'MB'], ['5', 'AA']] });
  for (const viewport of [{ width: 1280, height: 740 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await checkDock(page);
  }
  await page.setViewportSize({ width: 1280, height: 740 });
  const before = checkpoint(await state(page));
  await press('[data-tab="tactics"]');
  assert.equal(await page.locator('#tacticsCourt .evv-court-tools').count(), 1);
  await page.locator('#tacticsPhase').selectOption('defense');
  for (const viewport of [{ width: 1280, height: 740 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await page.locator('#tacticsCourt.defenseCourt .evv-court-tools').count(), 0);
    assert.equal(await page.locator('#tacticsCourt svg [data-player]').count(), 12);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    const field = await page.locator('#tacticsCourt svg').boundingBox();
    assert.ok(field && field.y >= 0 && field.y + field.height <= viewport.height, JSON.stringify({ viewport, field }));
    for (const selector of ['#tacticsDefenseSwap', '#tacticsSaveDefault', '#tacticsDefenseOptions > summary']) {
      const area = await page.locator(selector).boundingBox();
      assert.ok(area && area.width >= 44 && area.height >= 44, selector + ' at ' + viewport.width);
    }
  }
  await page.setViewportSize({ width: 1280, height: 740 });
  await page.locator('#tacticsDefenseTeam').selectOption('EVV');
  await page.locator('#tacticsDefenseLane').selectOption('IV');
  const standard = await defenseMarkers(page, 'EVV');
  assert.deepEqual(standard.map(marker => marker.slot).sort(), ['I', 'II', 'III', 'IV', 'V', 'VI']);
  const bySlot = (markers, slot) => markers.find(marker => marker.slot === slot);
  const frontRoles = markers => ['II', 'III', 'IV'].map(slot => {
    const { role, position } = bySlot(markers, slot);
    return [role, position];
  });
  assert.deepEqual(frontRoles(standard), [['D', '4'], ['MB2', '2'], ['AA1', '3']]);
  const receiver = bySlot(standard, 'VI');
  const libero = bySlot(standard, 'V');
  assert.match(receiver.role, /^AA/);
  assert.equal(libero.role, 'L');
  assert.match(standard.find(marker => marker.slot === 'I').role, /^(D|Z)$/);
  const dragged = standard.find(marker => marker.slot === 'III');
  await drag(page, context, `#tacticsCourt [data-player="${dragged.id}"]`);
  const adjusted = await defenseMarkers(page, 'EVV');
  assert.notEqual(adjusted.find(marker => marker.id === dragged.id).point, dragged.point);
  assert.deepEqual(adjusted.filter(marker => marker.id !== dragged.id), standard.filter(marker => marker.id !== dragged.id));
  await press('[data-tab="rally"]');
  await press('[data-tab="tactics"]');
  assert.deepEqual(await defenseMarkers(page, 'EVV'), adjusted);

  await press('#tacticsDefenseSwap');
  const swapped = await defenseMarkers(page, 'EVV');
  assert.equal(bySlot(swapped, 'VI').target, 'V');
  assert.equal(bySlot(swapped, 'V').target, 'VI');
  assert.equal(bySlot(swapped, 'VI').point, libero.point);
  assert.equal(bySlot(swapped, 'V').point, receiver.point);
  await press('#tacticsSaveDefault');
  await page.locator('#tacticsDefenseLane').selectOption('III');
  const different = await defenseMarkers(page, 'EVV');
  assert.equal(bySlot(different, 'VI').target, 'VI');
  assert.equal(bySlot(different, 'V').target, 'V');
  await page.locator('#tacticsDefenseLane').selectOption('IV');
  assert.deepEqual(await defenseMarkers(page, 'EVV'), swapped);
  await page.locator('#tacticsDefenseTeam').selectOption('Gegner');
  assert.equal((await defenseMarkers(page, 'Gegner')).length, 6);
  await press('[data-tab="rally"]');
  assert.deepEqual(checkpoint(await state(page)), before);
  await press('[data-act="opponentServeError|OUT"]');
  assert.equal((await state(page)).rot, 2);
  await press('[data-tab="tactics"]');
  await page.locator('#tacticsDefenseTeam').selectOption('EVV');
  await page.locator('#tacticsDefenseLane').selectOption('IV');
  assert.deepEqual(frontRoles(await defenseMarkers(page, 'EVV')), [['D', '3'], ['MB1', '4'], ['AA1', '2']]);
  assert.match(await page.locator('#tacticsCourt [data-team="EVV"][data-defense-slot="III"]').getAttribute('aria-label'), /Janik/);
  await press('[data-tab="rally"]');
  await press('[data-act="serve|IN"]');
  await press('[data-act="or||A3"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|III"]');
  await page.locator('#oppAttackPlayer').selectOption({ label: 'P4 · #12 · D' });
  await page.locator('#oppAttackRoute').selectOption('IV');
  await press('[data-act="of|KILL"]');
  await press('[data-zone="5"]');
  const attack = (await state(page)).rallies[1].chain.find(contact => contact.type === 'Attack');
  assert.deepEqual([attack.player, attack.position, attack.route, attack.setTarget, attack.targetZone],
    ['#12', 4, 'IV', 'III', 5]);
  await press('#timeout');
  await press('#toEVV');
  assert.deepEqual(await page.locator('.timeoutAnalysis > section').evaluateAll(sections => sections.map(section => section.id)),
    ['timeoutServe', 'timeoutLosses', 'timeoutDefense']);
  assert.match(await page.locator('#timeoutDefense').innerText(), /#12.*IV 1\/1/s);
  await press('[data-timeout-route="IV"]');
  assert.equal(await page.locator('#tacticsDefenseLane').inputValue(), 'IV');
  assert.equal(await page.locator('#tacticsCourt .evv-landing-zone[data-zone="5"]').getAttribute('data-count'), '1');

  await page.locator('#tacticsDefenseLane').selectOption('PIPE');
  const selectScheme = async (control, value) => {
    const field = page.locator(control);
    if (!await field.isVisible()) await press('#tacticsDefenseOptions > summary');
    await field.selectOption(value);
  };
  const geometry = () => page.locator('#tacticsCourt svg').evaluate(svg => {
    const players = [...svg.querySelectorAll('[data-team="EVV"][data-defense-slot]')].map(marker => {
      const { e: x, f: y } = marker.transform.baseVal.getItem(0).matrix;
      return { slot: marker.dataset.defenseSlot, role: marker.dataset.role, position: marker.dataset.position,
        target: marker.dataset.defenseTarget, blocker: marker.dataset.blocker === 'true', x, y };
    });
    return { block: svg.dataset.defenseBlock, cover: svg.dataset.defenseCover, players };
  });
  const blockers = board => board.players.filter(player => player.blocker)
    .map(player => [player.slot, player.role, player.position]).sort((a, b) => a[0].localeCompare(b[0]));
  const slotX = (board, slot) => board.players.find(player => player.slot === slot).x;
  const deep = board => board.players.find(player => player.target === 'VI');
  await selectScheme('#tacticsDefenseBlock', 'single');
  const single = await geometry();
  assert.equal(single.block, 'single');
  assert.deepEqual(blockers(single), [['III', 'MB1', '4']]);
  await selectScheme('#tacticsDefenseBlock', 'double-ii');
  const right = await geometry();
  assert.equal(right.block, 'double-ii');
  assert.deepEqual(blockers(right), [['II', 'D', '3'], ['III', 'MB1', '4']]);
  await selectScheme('#tacticsDefenseCover', 'line');
  const lineRight = await geometry();
  assert.match(await page.locator('#tacticsInfo').innerText(), /Diagonale offen/);
  await selectScheme('#tacticsDefenseCover', 'diagonal');
  const diagonalRight = await geometry();
  assert.match(await page.locator('#tacticsInfo').innerText(), /Linie offen/);
  assert.ok(deep(lineRight).x < deep(diagonalRight).x);
  await selectScheme('#tacticsDefenseCover', 'neutral');
  await selectScheme('#tacticsDefenseBlock', 'double-iv');
  const left = await geometry();
  assert.equal(left.block, 'double-iv');
  assert.deepEqual(blockers(left), [['III', 'MB1', '4'], ['IV', 'AA1', '2']]);
  assert.ok(slotX(left, 'IV') < slotX(left, 'III') && slotX(left, 'III') < slotX(single, 'III'));
  assert.ok(slotX(single, 'III') < slotX(right, 'III') && slotX(right, 'III') < slotX(right, 'II'));

  await selectScheme('#tacticsDefenseCover', 'line');
  const line = await geometry();
  assert.equal(line.cover, 'line');
  assert.match(await page.locator('#tacticsInfo').innerText(), /Diagonale offen/);
  await selectScheme('#tacticsDefenseCover', 'diagonal');
  const diagonal = await geometry();
  assert.equal(diagonal.cover, 'diagonal');
  assert.match(await page.locator('#tacticsInfo').innerText(), /Linie offen/);
  assert.ok(deep(line).x > deep(diagonal).x);
  for (const board of [single, right, left, lineRight, diagonalRight, line, diagonal]) assert.ok(deep(board).y >= 846);

  await press('#tacticsSaveDefault');
  await page.reload();
  await press('[data-tab="tactics"]');
  await page.locator('#tacticsPhase').selectOption('defense');
  await page.locator('#tacticsDefenseLane').selectOption('PIPE');
  assert.deepEqual(await geometry(), diagonal);
});

async function documentedBlock(page, press) {
  await press('[data-act="serve|IN"]');
  await press('[data-act="or||A3"]');
  await press('[data-act="ob2|SET"]');
  await press('[data-act="os|IV"]');
  await press('[data-act="of|BLOCK"]');
  await page.locator('[data-act^="ebc|"]').first().tap();
  await press('[data-act="ebr|POINT"]');
}

async function checkBlockReport(page, press, game, set, status, points) {
  await press('[data-tab="stats"]');
  await press('.analysisLinks a[href="#blockReport"]');
  const scope = page.locator('#analysisScope');
  assert.equal(await scope.getAttribute('data-game'), game);
  assert.equal(await scope.getAttribute('data-set'), String(set));
  assert.equal(await scope.getAttribute('data-set-status'), status);
  const heading = page.locator('#blockReport .reportScope');
  assert.match(await heading.innerText(), new RegExp(game + '.*Satz ' + set, 's'));
  const total = page.locator('#blockReport tbody tr').filter({ hasText: 'EVV gesamt' });
  assert.equal(await total.locator('td').first().innerText(), String(points));
}

test('Hallenlauf: Blockbericht zeigt das geladene Spiel und die Zahlen aus dem gewählten Satz', async t => {
  const { page, press } = await open(t);
  await page.locator('#oppName').fill('Altprobe');
  await press('#startServe');
  await documentedBlock(page, press);
  await checkBlockReport(page, press, 'Altprobe', 1, 'laufend', 1);
  await press('#moreActions');
  await press('#newMatch');
  await press('#nmConfirm');
  await startSchmidt(page, press, { first: 'Serve' });
  await documentedBlock(page, press);
  await seedPoints(page, 'EVV', 24);
  await startSecondSet(page, press, 'EVV');
  await opponentNumber(page, press, 1, '8', 'Z');
  await documentedBlock(page, press);
  await documentedBlock(page, press);
  await checkBlockReport(page, press, 'Schmidt', 2, 'laufend', 2);
  await press('[data-view="1"]');
  await checkBlockReport(page, press, 'Schmidt', 1, 'abgeschlossen', 1);
});

test('Hallenlauf: Aus und Netz bleiben je Team erhalten, Quick und Annahme-A0 bleiben ohne Eigenfehler', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press, { away: [['8', 'Z'], ['19', 'MB']] });
  await press('[data-act="opponentServeError|OUT"]');
  await press('[data-act="serve|NET"]');
  await press('[data-act="opponentServeError|NET"]');
  await press('[data-act="serve|OUT"]');
  const four = await state(page);
  assert.deepEqual([four.e, four.o, four.rallies.length], [2, 2, 4]);
  assert.deepEqual(four.rallies.map(rally => rally.unforcedErrorSide), ['Gegner', 'EVV', 'Gegner', 'EVV']);
  assert.deepEqual(four.rallies.map(rally => rally.chain.find(contact => contact.type === 'Serve').serveError),
    ['OUT', 'NET', 'NET', 'OUT']);

  const firstReceiver = page.locator('[data-act^="pickReception|"]').first();
  const id = (await firstReceiver.getAttribute('data-act')).split('|')[1];
  await firstReceiver.tap();
  await press(`[data-act="rec|${id}|A0"]`);
  await press('[data-act="quick|EVV"]');
  const six = await state(page);
  assert.deepEqual([six.e, six.o, six.rallies.length], [3, 3, 6]);
  assert.ok(six.rallies.slice(4).every(rally => !rally.unforcedErrorSide));
  for (const [selector, side] of [['#unforcedEvv', 'EVV'], ['#unforcedOpponent', 'Gegner']]) {
    await openMore(page, press);
    await press('#unforcedError');
    await press(selector);
    const latest = (await state(page)).rallies.at(-1);
    assert.deepEqual([latest.event, latest.unforcedErrorSide], ['UnforcedError', side]);
  }
  const eight = await state(page);
  assert.deepEqual([eight.e, eight.o, eight.rallies.length], [4, 4, 8]);
  await press('[data-tab="stats"]');
  assert.match(await page.locator('#flow .unforcedReport').innerText(), /EVV 3\/4.*Schmidt 3\/4/s);
  const serveTable = page.locator('#serveReport table');
  const headings = await serveTable.locator('thead th').allTextContents();
  const attempts = headings.indexOf('Versuche');
  const out = headings.indexOf('Aus');
  const net = headings.indexOf('Netz');
  assert.ok(attempts > 0 && out > 0 && net > 0);
  const totals = await serveTable.locator('tbody tr').evaluateAll((rows, columns) => {
    const add = (a, cells) => columns.map((index, i) => a[i] + Number(cells[index].innerText));
    return rows.reduce((aggregate, row) => {
      const cells = [...row.cells];
      const key = cells[0].innerText.startsWith('EVV') ? 'EVV' : 'Gegner';
      aggregate[key] = add(aggregate[key] || [0, 0, 0], cells);
      return aggregate;
    }, {});
  }, [attempts, out, net]);
  assert.deepEqual(totals, { EVV: [2, 1, 1], Gegner: [3, 1, 1] });
  await openMore(page, press);
  const popup = page.waitForEvent('popup');
  await press('#printReport');
  const report = await popup;
  assert.match(await report.locator('.unforcedReport').innerText(), /EVV 3\/4.*Schmidt 3\/4/s);
  await report.close();
});


test('Hallenlauf: Annahmen behalten Spieler-ID, Regelplatz, Rotation und Rolle bis Analyse und Druck', async t => {
  const { page, press } = await open(t);
  await startSchmidt(page, press, { libero: true, away: [['8', 'Z'], ['19', 'MB'], ['30', 'D'], ['12', 'AA']] });
  const opponentId = (await state(page)).opponentTeam.start[3];
  async function liberoReception(observed = false) {
    await press('[data-act="pickReception|amar"]');
    if (observed) {
      await press('[data-act="receptionZone|EVV|amar"]');
      await page.locator('#receptionSeam').check();
      await page.locator('#receptionSeamPartner').selectOption('arthur');
      await press('[data-reception-zone="6"]');
      assert.equal((await state(page)).rallies.length, 0);
    }
    await press('[data-act="rec|amar|A0"]');
  }
  async function opponentReception(observed = false) {
    await press('[data-act="serve|IN"]');
    if (observed) {
      await press('[data-act="receptionZone|Gegner|#12"]');
      await press('[data-reception-zone="5"]');
    }
    await press('[data-act="or|#12|A0"]');
  }
  await liberoReception(true);
  await press('[data-act="opponentServeError|OUT"]');
  await opponentReception(true);
  await press('[data-act="serve|NET"]');
  await liberoReception();
  await press('[data-act="opponentServeError|OUT"]');
  await opponentReception();

  await page.evaluate(id => window.EVV_QS_TEST.commit('EVV', { event: 'OpponentReception', chain: [
    { side: 'Gegner', type: 'Reception', playerId: id, player: '#12', quality: 'A3' },
  ] }), opponentId);
  const contacts = match => match.rallies.flatMap(rally => (rally.chain || []).filter(contact => contact.type === 'Reception'));
  const observed = contacts(await state(page));
  assert.deepEqual(observed.map(({ side, playerId, position, rotation, role, quality }) => [
    side, playerId, position ?? null, rotation ?? null, role ?? null, quality,
  ]), [
    ['EVV', 'amar', 5, 1, 'L', 'A0'], ['Gegner', opponentId, 4, 1, 'AA', 'A0'],
    ['EVV', 'amar', 1, 2, 'L', 'A0'], ['Gegner', opponentId, 3, 2, 'AA', 'A0'],
    ['Gegner', opponentId, null, null, null, 'A3'],
  ]);
  assert.deepEqual(observed.map(({ receptionZone, seam, seamPartnerId }) => [receptionZone ?? null, !!seam, seamPartnerId ?? null]), [
    [6, true, 'arthur'], [5, false, null], [null, false, null], [null, false, null], [null, false, null],
  ]);
  await page.reload();
  assert.deepEqual(contacts(await state(page)), observed);

  const rows = [
    ['EVV', '5', '1', /Anmol/i], ['EVV', '1', '2', /Anmol/i],
    ['Gegner', '4', '1', /#12/], ['Gegner', '3', '2', /#12/], ['Gegner', 'offen', 'offen', /#12/],
  ];
  const row = (surface, scope, team, position, rotation) => surface.locator(`${scope} tbody tr[data-reception-team="${team}"][data-reception-position="${position}"][data-reception-rotation="${rotation}"]`);
  await press('[data-tab="stats"]');
  assert.equal(await page.locator('#receptionData tbody tr').count(), rows.length);
  for (const [team, position, rotation, label] of rows) {
    assert.match(await row(page, '#receptionData', team, position, rotation).innerText(), label);
  }
  const liberoRow = row(page, '#receptionData', 'EVV', '5', '1');
  assert.match(await liberoRow.locator('[data-reception-zones]').innerText(), /Z6.*1/);
  assert.match(await liberoRow.locator('[data-reception-seam]').innerText(), /1 markiert.*Arthur/i);
  assert.match(await row(page, '#receptionData', 'Gegner', '4', '1').locator('[data-reception-zones]').innerText(), /Z5.*1/);
  assert.match(await row(page, '#receptionData', 'EVV', '1', '2').locator('[data-reception-zones]').innerText(), /offen.*1/i);
  await page.locator('#receptionTeam').selectOption('Gegner');
  await page.locator('#receptionRotation').selectOption('offen');
  assert.equal(await page.locator('#receptionData tbody tr:visible').count(), 1);
  assert.match(await row(page, '#receptionData', 'Gegner', 'offen', 'offen').innerText(), /#12/);
  await openMore(page, press);
  const popup = page.waitForEvent('popup');
  await press('#printReport');
  const report = await popup;
  for (const [team, position, rotation, label] of rows) {
    assert.match(await row(report, '#printReceptionReport', team, position, rotation).innerText(), label);
  }
  const printedLibero = row(report, '#printReceptionReport', 'EVV', '5', '1');
  assert.match(await printedLibero.locator('[data-reception-zones]').innerText(), /Z6.*1/);
  assert.match(await printedLibero.locator('[data-reception-seam]').innerText(), /1 markiert.*Arthur/i);
  await report.close();
});
