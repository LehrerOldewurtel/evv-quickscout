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

async function open(t, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext({ hasTouch: true, viewport, acceptDownloads: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const press = async selector => {
    if (['#exportData', '#importData', '#printReport'].includes(selector) && !await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
    return page.locator(selector).tap();
  };
  return { page, press };
}

// Synthetische Ballwechsel (keine echten Spieldaten).
const roles = { johann: 'Z', michael: 'AA1', jens: 'D', arthur: 'AA2', dirk: 'MB2', amar: 'L' };
function k1({ set, rotation, receiver, quality, first = null, route = 'IV', counter = null, winner, attacker = 'opp-4', server = 'opp-2', kind = 'jumpFloat', zone = 1, land = null }) {
  const chain = [{ side: 'Gegner', type: 'Serve', playerId: server, player: '', result: 'IN', serveKind: kind, serveTargetZone: zone },
    { side: 'EVV', type: 'Reception', player: receiver, quality }];
  if (first) chain.push({ side: 'EVV', type: 'Set', target: route, player: 'johann' }, { side: 'EVV', type: 'Attack', player: 'michael', route, result: first,
    ...(land && first === 'CONTINUE' ? { placementZone: land } : {}) });
  if (first === 'CONTINUE') chain.push({ side: 'EVV', type: 'AttackResult', result: 'CONTINUE' });
  if (counter) chain.push({ side: 'Gegner', type: 'Defense', quality: 'D3' }, { side: 'Gegner', type: 'Set', target: 'IV' },
    { side: 'Gegner', type: 'Attack', playerId: attacker, player: '', route: 'IV', setTarget: 'IV', result: counter });
  return { event: 'Reception', chain, winner, rotation, opponentRotation: 2, servingBefore: false, phase: 'K1', set, evvRoles: roles,
    ...(land && first === 'KILL' ? { targetZone: land } : {}) };
}
function k2({ set, rotation, quality, winner, oppRotation = 2, receiver = '#12', kind = 'jumpFloat', zone = 5 }) {
  return { event: 'Serve', chain: [{ side: 'EVV', type: 'Serve', player: 'johann', result: 'IN', serveKind: kind, serveTargetZone: zone },
    { side: 'Gegner', type: 'Reception', player: receiver, playerId: 'opp-5', quality }],
  winner, rotation, opponentRotation: oppRotation, servingBefore: true, phase: 'K2', set, evvRoles: roles };
}
// K2 mit Gegnerangriff und EVV-Abwehr (für „Abwehr nach Position“).
function defended({ set, rotation, defender, quality, route = 'IV', winner }) {
  const rally = k2({ set, rotation, quality: 'A2', winner, oppRotation: 3 });
  rally.chain.push({ side: 'Gegner', type: 'Set', target: route }, { side: 'Gegner', type: 'Attack', route, setTarget: route, result: 'DEFENDED' },
    { side: 'EVV', type: 'Defense', player: defender, quality });
  return rally;
}
function withScore(rallies) {
  let e = 0, o = 0;
  return rallies.map(rally => {
    const before = `${e}:${o}`;
    if (rally.winner === 'EVV') e++; else o++;
    return { ...rally, before, after: `${e}:${o}` };
  });
}
const set1 = withScore([
  k1({ set: 1, rotation: 1, receiver: 'arthur', quality: 'A3', first: 'KILL', winner: 'EVV' }),
  k1({ set: 1, rotation: 2, receiver: 'jens', quality: 'A1', first: 'ERROR', winner: 'Gegner' }),
  k1({ set: 1, rotation: 3, receiver: 'arthur', quality: 'A2', first: 'KILL', winner: 'EVV' }),
  k2({ set: 1, rotation: 4, quality: 'A0', winner: 'EVV' }),
  k2({ set: 1, rotation: 4, quality: 'A3', winner: 'Gegner' }),
]);
const set2 = withScore([
  k1({ set: 2, rotation: 3, receiver: 'arthur', quality: 'A3', first: 'CONTINUE', counter: 'KILL', winner: 'Gegner', land: 5 }),
  k1({ set: 2, rotation: 3, receiver: 'arthur', quality: 'A2', first: 'CONTINUE', route: 'III', counter: 'KILL', winner: 'Gegner' }),
  k1({ set: 2, rotation: 3, receiver: 'jens', quality: 'A0', winner: 'Gegner' }),
  k1({ set: 2, rotation: 4, receiver: 'amar', quality: 'A3', first: 'KILL', winner: 'EVV', land: 5 }),
  k2({ set: 2, rotation: 4, quality: 'A1', winner: 'EVV' }),
  k2({ set: 2, rotation: 4, quality: 'A0', winner: 'EVV' }),
  k2({ set: 2, rotation: 4, quality: 'A3', winner: 'Gegner' }),
  k1({ set: 2, rotation: 4, receiver: 'arthur', quality: 'A3', first: 'CONTINUE', route: 'III', counter: 'KILL', winner: 'Gegner' }),
  k1({ set: 2, rotation: 5, receiver: 'jens', quality: 'A1', first: 'KILL', winner: 'EVV', land: 9 }),
  defended({ set: 2, rotation: 6, defender: 'amar', quality: 'D1', winner: 'Gegner' }),
  defended({ set: 2, rotation: 6, defender: 'dirk', quality: 'D0', route: 'II', winner: 'Gegner' }),
  defended({ set: 2, rotation: 6, defender: 'arthur', quality: 'D3', winner: 'EVV' }),
]);

// Spiel starten, exportieren und mit synthetischen Sätzen wieder importieren.
async function loadMatch(page, press) {
  await press('#startReceive');
  const download = page.waitForEvent('download');
  await press('#exportData');
  const backup = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  const players = backup.match.teams.Gegner.players;
  for (const [index, id] of Object.keys(players).entries()) players[id].number = String(11 + index);
  backup.match.sets = [{ set: 1, e: 2, o: 1, serving: false, rallies: set1, marks: [], start: backup.match.setStart, teams: backup.match.teams, events: [] }];
  backup.match.set = 2;
  backup.match.rallies = set2;
  backup.match.marks = [1, 1, 5].map(zone => ({ x: .2, y: .2, zone, set: 2, side: 'Gegner', kind: 'OPP_KILL', player: 'jens' }));
  backup.match.e = set2.filter(rally => rally.winner === 'EVV').length;
  backup.match.o = set2.length - backup.match.e;
  // Rotationen liegen im kanonischen Teamformat; die EVV-Rotation bleibt wie exportiert.
  backup.match.teams.Gegner.rotation = 2;
  backup.match.serving = false;
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'qs-dev12-')), 'backup.json');
  await writeFile(file, JSON.stringify(backup));
  page.once('dialog', dialog => dialog.accept());
  const chooser = page.waitForEvent('filechooser');
  await press('#importData');
  await (await chooser).setFiles(file);
  await page.waitForFunction(() => window.EVV_QS_TEST.state().set === 2 && window.EVV_QS_TEST.state().sets.length === 1);
  await page.locator('#toast').waitFor({ state: 'hidden' });
}

for (const viewport of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }]) {
  const label = `${viewport.width}x${viewport.height}`;
  test(`Annahmematrix, Satzvergleich und Auszeit-Karte · ${label}`, async t => {
    const { page, press } = await open(t, viewport);
    await loadMatch(page, press);

    // Analyse des laufenden Satzes: Annahmematrix mit Nennern und Hinweisen in Worten.
    await page.locator('[data-tab="stats"]').tap();
    const receive = page.locator('#receivePlanReport');
    await receive.waitFor();
    const text = await receive.innerText();
    assert.match(text, /Unsere Annahme · K1 je Rotation · Satz 2/);
    assert.match(text, /Sideout\s+33%\s+2\/6/);
    assert.match(text, /Sideout nach A3\/A2: 1\/4 – Verluste meist im Gegenangriff nach gehaltenem Erstangriff \(3\/3\)/);
    assert.match(text, /Erstangriff nach A3\/A2 · Außen IV 1\/2 ·n · Mitte III 0\/2 ·n/);
    assert.match(text, /Annahmeanteil Libero .*#99: 1\/6/);
    assert.match(text, /Schwächste K1-Rotation: EVV-R3 · Sideout 0\/3/);
    assert.match(text, /Gegner-Angriffspunkte landen meist in Zone 1 \(vorne links\): 2\/3/);
    assert.equal(await receive.locator('[data-receive-table="rotation"] tbody tr').count(), 6);
    assert.match(await receive.locator('[data-receive-table="server"]').innerText(), /#12/);
    assert.ok(await receive.locator('small.smallSample').count() > 0, 'kleine Stichproben sind markiert');
    assert.match(await page.locator('#attackPlacementReport').innerText(), /Michael #16 IV: 2 Kills, 1 zu einfach \(D3\/D2\)/);
    assert.match(await page.locator('#attackPlacementReport [data-target-zone="5"]').innerText(), /2\/3 mit Zone · 1 Kill · 0 Druck · 1 zu einfach/);
    const defense = await page.locator('#defensePositionReport').innerText();
    assert.match(defense, /Meist belastet: Position V gegen Angriffsweg (IV|II)/);
    assert.match(await page.locator('#defensePositionReport [data-defense-table="defense"]').innerText(), /Position V[\s\S]*0\/2 D3\/D2[\s\S]*Anmol #99/);

    // Satzvergleich über das Satzarchiv und den laufenden Satz.
    const compare = await page.locator('#setComparison [data-compare-table="sets"]').innerText();
    assert.match(compare, /Satz 1\s+2:1\s+2\/3/);
    assert.match(compare, /Satz 2\s+\d+:\d+\s+2\/6/);
    assert.match(compare, /Alle Sätze/);
    assert.match(await page.locator('#setComparison [data-compare-table="rotation"]').innerText(), /R3\s+1\/1 · –\s+0\/3 · –/);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(scroll <= 1, `kein horizontales Scrollen der Seite (${scroll})`);
    if (evidence) {
      await page.addStyleTag({ content: '.appHeader{position:static!important}' });
      await receive.screenshot({ path: path.join(evidence, `dev12-annahme-${label}.png`) });
      await page.locator('#setComparison').screenshot({ path: path.join(evidence, `dev12-satzvergleich-${label}.png`) });
      await page.locator('#attackPlacementReport').screenshot({ path: path.join(evidence, `dev12-angriff-${label}.png`) });
      await page.locator('#defensePositionReport').screenshot({ path: path.join(evidence, `dev12-abwehrposition-${label}.png`) });
    }

    // Auszeit: drei Sofort-Zeilen oben, bestehende Abschnitte darunter.
    await page.locator('[data-tab="rally"]').tap();
    await press('#timeout');
    await press('#toEVV');
    const quick = page.locator('#timeoutQuick');
    await quick.waitFor();
    assert.match(await quick.locator('[data-quick="serve"]').innerText(), /Aufschlagziel jetzt · Gegner R2: #15 · Sprungfloat · Zone 5 · Druck 2\/3/);
    assert.match(await quick.locator('[data-quick="receive"]').innerText(), /Schwächste K1-Rotation · EVV-R3: Sideout 0\/3 · nach A3\/A2 0\/2/);
    assert.match(await quick.locator('[data-quick="attack"]').innerText(), /Gegner-Topangreifer · #14.*3\/3 Punkte · meist IV 3\/3.*Zone 1 \(vorne links\) 2\/3/);
    assert.match(await quick.locator('[data-quick="target"]').innerText(), /Angriff Ziel Zone 5 \(Mitte\).*2\/3 Angriffe mit Zone dorthin · dort 1 Kill, 1 zu einfach/);
    const order = await page.evaluate(() => {
      const quickBox = document.getElementById('timeoutQuick'), serve = document.getElementById('timeoutServe');
      return Boolean(quickBox.compareDocumentPosition(serve) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.ok(order, 'Sofort-Zeilen stehen über den bisherigen Abschnitten');
    assert.match(await page.locator('#timeoutServe h3').innerText(), /laufender Satz/);
    assert.match(await page.locator('#timeoutServe .servePlanHint').first().innerText(), /Gegner R2 · laufender Satz · Ziel/);
    assert.match(await page.locator('#timeoutServe .servePlanHint').first().getAttribute('title'), /laufenden Satz 2.*unter 5/);
    if (evidence) {
      await page.locator('#toast').waitFor({ state: 'hidden' });
      await page.locator('#modalBox').screenshot({ path: path.join(evidence, `dev12-auszeit-${label}.png`) });
    }
    await press('#timeoutClose');
  });
}

test('Druckbericht enthält Aufschlag-Matchplan, Annahmematrix und Satzvergleich', async t => {
  const { page, press } = await open(t);
  await loadMatch(page, press);
  await page.locator('[data-tab="stats"]').tap();
  const popup = page.waitForEvent('popup');
  await press('#printReport');
  const report = await popup;
  await report.waitForLoadState();
  assert.match(await report.locator('#printServePlan h2').innerText(), /Unser Aufschlag · Gegner-Annahme je Rotation · Satz 2/);
  assert.match(await report.locator('#printReceivePlan').innerText(), /Sideout nach A3\/A2: 1\/4/);
  assert.match(await report.locator('#printSetComparison').innerText(), /Satz 1[\s\S]*Satz 2/);
  assert.match(await report.locator('#printAttackPlacement h2').innerText(), /Unser Angriff · Platzierung · Satz 2/);
  assert.match(await report.locator('#printDefensePosition h2').innerText(), /Abwehr und Annahme nach Position · Satz 2/);
});

test('Abwehrpositionen: Setup, Platzierungszone, gespeicherte Positionen, Änderung unter Mehr und Undo', async t => {
  const { page, press } = await open(t);
  const state = () => page.evaluate(() => window.EVV_QS_TEST.state());
  const act = async prefix => page.locator(`#flow [data-act^="${prefix}"]`).first().tap();

  // Vor Spielstart: Gegner spielt Außenangreifer auf V.
  await press('#defenseMapSetup');
  assert.equal(await page.locator('#dmGegnerAA').inputValue(), 'VI', 'Standard AA → VI');
  assert.equal(await page.locator('#dmEVVMB').inputValue(), 'V', 'Standard MB → V');
  await page.locator('#dmGegnerAA').selectOption('V');
  await press('#dmSave');
  assert.equal((await state()).defenseMap.Gegner.back.AA, 'V');
  if (evidence) {
    await press('#defenseMapSetup');
    await page.locator('#modalBox').screenshot({ path: path.join(evidence, 'dev12-abwehrpositionen-setup.png') });
    await press('#dmCancel');
  }

  // Rallye: EVV-Aufschlag, Gegnerangriff abgewehrt, EVV-Angriff gehalten mit Zone 5, Gegnerfehler.
  await press('#startServe');
  await act('serve|IN');
  await act('or||A2');
  await act('ob2|SET');
  await act('os|');
  await act('of|DEFENSE');
  await act('ed|');
  await act('b2|SET');
  await act('es|');
  await act('att|');
  await act('fin|CONTINUE');
  assert.equal(await page.locator('.attackPlacementInline [data-act="pz|5"]').count(), 1, 'optionale Zonenwahl im Schritt Gegnerabwehr');
  if (evidence) await page.locator('#flow').screenshot({ path: path.join(evidence, 'dev12-angriff-zone.png') });
  await act('pz|5');
  assert.equal(await page.locator('[data-act="pz|5"]').getAttribute('aria-pressed'), 'true');
  await act('od|D3');
  await act('ob2|SET');
  await act('os|');
  await act('of|ERROR');
  let match = await state();
  assert.equal(match.rallies.length, 1);
  const rally = match.rallies[0];
  const defense = rally.chain.find(contact => contact.side === 'EVV' && contact.type === 'Defense');
  assert.ok(Number.isInteger(defense.position) && defense.position >= 1 && defense.position <= 6, 'Regelplatz am Abwehrkontakt');
  assert.match(defense.defensePosition, /^(I|II|III|IV|V|VI)$/);
  const attack = rally.chain.find(contact => contact.side === 'EVV' && contact.type === 'Attack');
  assert.equal(attack.placementZone, 5);
  assert.ok(Number.isInteger(attack.position));
  const opponentDefense = rally.chain.find(contact => contact.side === 'Gegner' && contact.type === 'Defense');
  assert.deepEqual([opponentDefense.defensePosition, opponentDefense.placementZone], ['VI', 5]);
  assert.equal(rally.defenseMap.Gegner.back.AA, 'V', 'Rallye trägt die damals gültige Zuordnung');

  // Im Spiel unter Mehr ändern: gilt ab der nächsten Rallye, Undo stellt zurück.
  await press('#moreActions');
  await page.locator('#defenseMapMore').tap();
  await page.locator('#dmEVVL').selectOption('VI');
  await press('#dmSave');
  match = await state();
  assert.equal(match.defenseMap.EVV.back.L, 'VI');
  assert.equal(match.events.at(-1).type, 'defenseMap');
  assert.equal(match.rallies[0].defenseMap.EVV.back.L, 'V', 'gespeicherte Rallye bleibt unverändert');
  await press('#undo');
  match = await state();
  assert.equal(match.defenseMap.EVV.back.L, 'V');
  assert.equal(match.events.filter(event => event.type === 'defenseMap').length, 0);
  assert.equal(match.rallies.length, 1, 'Undo nimmt nur die Änderung zurück');

  // Analyse zeigt Platzierung und Abwehrposition.
  await page.locator('[data-tab="stats"]').tap();
  assert.match(await page.locator('#attackPlacementReport [data-target-zone="5"]').innerText(), /Ziel Zone 5 \(Mitte\)[\s\S]*1\/1 mit Zone/);
  assert.match(await page.locator('#defensePositionReport').innerText(), /Abwehr\s/);

  // Zielzone im Matchplan einstellbar (Standard 5).
  await page.locator('[data-tab="matchplan"]').tap();
  assert.equal(await page.locator('#attackTargetZone').inputValue(), '5');
  assert.match(await page.locator('#matchplanAttackTarget').innerText(), /Angriff Ziel Zone 5 \(Mitte\).*1\/1 Angriffe mit Zone dorthin/);
  await page.locator('#attackTargetZone').selectOption('9');
  assert.equal((await state()).attackTargetZone, 9);
  assert.match(await page.locator('#matchplanAttackTarget').innerText(), /Angriff Ziel Zone 9 \(hinten rechts\).*0\/1/);
  if (evidence) await page.locator('#matchplanAttack').screenshot({ path: path.join(evidence, 'dev12-matchplan-zielzone.png') });
});
