const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const plan = require('../matchplan.js');
const scouting = require('../scouting-analysis.js');
const { boot } = require('./team-vm.cjs');

// Synthetischer EVV-Aufschlag mit Gegner-Annahme.
function serve({ server = 'johann', rotation = 1, result = 'IN', zone = null, kind = null, receiver = null, position = null,
  quality = null, winner = 'EVV', set = 1, serveError = null } = {}) {
  const chain = [{ side: 'EVV', type: 'Serve', player: server, playerId: server, result, serveError,
    serveKind: kind, serveTargetZone: zone }];
  if (result === 'IN' && (receiver || position || quality)) {
    chain.push({ side: 'Gegner', type: 'Reception', player: receiver, playerId: receiver ? `opp-${receiver.slice(1)}` : null, position, quality });
  }
  return { set, servingBefore: true, rotation: 1, opponentRotation: rotation, winner, chain };
}
function attack({ route = 'IV', result = 'KILL', zone = null, set = 1, winner = 'EVV' } = {}) {
  return { set, servingBefore: false, rotation: 1, opponentRotation: 1, winner,
    chain: [{ side: 'EVV', type: 'Attack', player: 'michael', route, result, placementZone: zone }] };
}

const PLAN = {
  rotations: { 1: { receiver: '#26', zone: 6 }, 2: { kind: 'stand' }, 3: { receiver: 'P5' } },
  servers: { johann: { zone: 1, kind: 'jumpFloat', receiver: '#7' }, jens: { kind: 'jumpSpin' } },
  attackZones: { IV: 1, PIPE: 8 },
  numbers: ['26', '#7', 'x'],
};
const resolve = target => plan.resolveServePlan(PLAN, target);

test('Plan-Normalisierung: Nummern, Regelplätze, Zonen und ungültige Angaben', () => {
  const normalized = plan.normalizeTargetPlan({ ...PLAN, rotations: { ...PLAN.rotations, 7: { zone: 3 }, 4: { zone: 12, kind: 'x' } } });
  assert.deepEqual(normalized.rotations[1], { receiver: { number: '26' }, zone: 6, kind: null });
  assert.deepEqual(normalized.rotations[3].receiver, { position: 5 });
  assert.equal(normalized.rotations[4], undefined, 'ungültige Zone und Art entfallen');
  assert.equal(normalized.rotations[7], undefined, 'nur Rotationen 1–6');
  assert.deepEqual(normalized.numbers, ['7', '26']);
  assert.deepEqual(normalized.attackZones, { IV: 1, PIPE: 8 });
  assert.deepEqual(plan.normalizeTargetPlan(null), { version: 1, rotations: {}, servers: {}, attackZones: {}, numbers: [], updatedAt: null });
  assert.equal(plan.targetPlanIsEmpty(undefined), true);
  assert.equal(plan.targetPlanIsEmpty({ numbers: ['5'] }), true, 'nur Nummern sind noch kein Plan');
  assert.equal(plan.targetPlanIsEmpty(PLAN), false);
  assert.equal(plan.targetPlanKey('  TV  Musterstadt '), 'tv musterstadt');
  assert.equal(plan.targetPlanKey('Gegner'), '', 'Platzhaltername wird nicht gespeichert');
  assert.equal(plan.targetPlanContent({ ...PLAN, updatedAt: '2026-12-01T10:00:00Z' }), plan.targetPlanContent(PLAN));
});

test('Plan-Auflösung: Ziel der Gegner-Rotation vor dem Standardziel des Aufschlägers', () => {
  const fromRotation = resolve({ opponentRotation: 1, serverId: 'johann' });
  assert.deepEqual([fromRotation.receiver, fromRotation.zone, fromRotation.kind], [{ number: '26' }, 6, 'jumpFloat']);
  assert.deepEqual(fromRotation.source, { target: 'rotation', kind: 'server' });
  const fromServer = resolve({ opponentRotation: 2, serverId: 'johann' });
  assert.deepEqual([fromServer.receiver, fromServer.zone, fromServer.kind], [{ number: '7' }, 1, 'stand'],
    'Rotation ohne Ziel: Ziel vom Aufschläger, Art der Rotation hat Vorrang');
  assert.deepEqual(fromServer.source, { target: 'server', kind: 'rotation' });
  const position = resolve({ opponentRotation: 3, serverId: 'johann' });
  assert.deepEqual([position.receiver, position.zone], [{ position: 5 }, null], 'Spieler und Zone werden nicht gemischt');
  assert.deepEqual(resolve({ opponentRotation: 4, serverId: 'jens' }), {
    receiver: null, zone: null, kind: 'jumpSpin', source: { target: null, kind: 'server' }, opponentRotation: 4, serverId: 'jens' });
  assert.equal(resolve({ opponentRotation: 4, serverId: 'dirk' }), null);
  assert.equal(plan.resolveServePlan(undefined, { opponentRotation: 1, serverId: 'johann' }), null, 'alter Spielstand ohne Plan');
  assert.equal(plan.attackZoneFor(PLAN, 'IV', 5), 1);
  assert.equal(plan.attackZoneFor(PLAN, 'III', 5), 5);
});

test('Soll/Ist Aufschlag: Treffer, Abweichung, fehlende Angaben und Nenner je Rotation und Aufschläger', () => {
  const rallies = [
    serve({ rotation: 1, receiver: '#26', zone: 6, kind: 'jumpFloat', quality: 'A1' }), // Treffer, Druck, Breakpoint
    serve({ rotation: 1, receiver: '#26', zone: 2, kind: 'stand', quality: 'A3', winner: 'Gegner' }), // Spieler getroffen, Zone nicht
    serve({ rotation: 1, receiver: '#9', zone: 6, quality: 'A2', winner: 'Gegner' }), // Abweichung
    serve({ rotation: 1, zone: 6 }), // ohne Empfänger: Zone entscheidet → Treffer ohne Bewertung
    serve({ rotation: 1 }), // ohne Empfänger und Zone
    serve({ rotation: 1, result: 'ERROR', serveError: 'OUT', winner: 'Gegner' }),
    serve({ rotation: 2, receiver: '#7', zone: 1, kind: 'stand', quality: 'A0' }), // Standard Johann, Art der Rotation
    serve({ rotation: 4, server: 'dirk', receiver: '#7', quality: 'A2' }), // ohne Plan
    serve({ rotation: 3, receiver: '#5', position: 5, quality: 'A1', server: 'jens' }), // Regelplatz P5
    serve({ rotation: 1, receiver: '#26', zone: 6, set: 2, quality: 'A3' }),
  ];
  const result = scouting.servePlanCompliance(rallies, { set: 1, resolve });
  assert.equal(result.serves, 9);
  assert.equal(result.unplanned, 1);
  assert.equal(result.planned, 8);
  assert.deepEqual([result.hit, result.miss, result.unknown, result.errors], [5, 1, 1, 1]);
  assert.deepEqual(result.receiver, { planned: 8, hit: 4, known: 5 });
  assert.deepEqual(result.zone, { planned: 7, hit: 4, known: 5 }, 'Zone geplant in R1 und über den Aufschläger in R2');
  assert.deepEqual(result.hitResult, { rated: 4, pressure: 3, aces: 0, breakpoints: 4, decided: 5 });
  assert.deepEqual(result.missResult, { rated: 1, pressure: 0, aces: 0, breakpoints: 0, decided: 1 });
  const r1 = result.rotations[0];
  assert.deepEqual([r1.serves, r1.planned, r1.hit, r1.miss, r1.unknown, r1.errors], [6, 6, 3, 1, 1, 1]);
  assert.deepEqual(r1.kind, { planned: 6, hit: 1, known: 2 }, 'Aufschlagart: nur erfasste Arten im Nenner');
  assert.deepEqual([result.rotations[3].serves, result.rotations[3].planned], [1, 0]);
  const johann = result.servers.find(row => row.playerId === 'johann');
  assert.deepEqual([johann.serves, johann.hit, johann.miss], [7, 4, 1]);
  assert.equal(scouting.servePlanCompliance(rallies, { resolve }).serves, 10, 'Match ohne Satzfilter');
  const none = scouting.servePlanCompliance(rallies, { set: 1, resolve: () => null });
  assert.deepEqual([none.planned, none.unplanned, none.hit], [0, 9, 0]);
});

test('Soll/Ist: Nummer aus der Gegnerliste, wenn die Annahme nur eine Spieler-ID trägt', () => {
  const rally = serve({ rotation: 1, receiver: '#26', zone: 6, quality: 'A2' });
  rally.chain[1].player = null;
  const without = scouting.servePlanCompliance([rally], { resolve });
  assert.equal(without.unknown, 0, 'Zone ersetzt den nicht feststellbaren Spieler');
  assert.equal(without.receiver.known, 0);
  const withNumber = scouting.servePlanCompliance([rally], { resolve, numberOf: id => id === 'opp-26' ? '26' : null });
  assert.deepEqual(withNumber.receiver, { planned: 1, hit: 1, known: 1 });
});

test('„Plan prüfen“ erst ab Mindeststichprobe SMALL_SAMPLE', () => {
  const target = { receiver: { number: '26' }, zone: null };
  const perfect = count => Array.from({ length: count }, () => serve({ receiver: '#26', quality: 'A3' }));
  const small = scouting.serveTargetStats(perfect(scouting.SMALL_SAMPLE - 1), target);
  assert.deepEqual([small.rated, small.perfect, small.check, small.smallSample], [4, 4, false, true]);
  const enough = scouting.serveTargetStats(perfect(scouting.SMALL_SAMPLE), target);
  assert.deepEqual([enough.rated, enough.check], [5, true]);
  const mixed = scouting.serveTargetStats([...perfect(3), serve({ receiver: '#26', quality: 'A1' }), serve({ receiver: '#26', quality: 'A0' })], target);
  assert.equal(mixed.check, false, 'Druck bei zwei von fünf: Plan funktioniert');
  const zone = scouting.serveTargetStats([serve({ zone: 6, quality: 'A3' }), serve({ zone: 5, quality: 'A3' })], { zone: 6 });
  assert.deepEqual([zone.by, zone.count], ['zone', 1]);
  assert.equal(scouting.serveTargetStats([], { kind: 'stand' }), null, 'nur Art: kein Ziel');
});

test('Soll/Ist Angriff: geplante Zone je Weg, sonst allgemeine Zielzone, Angriffe ohne Zone im Nenner ausgewiesen', () => {
  const rallies = [
    attack({ route: 'IV', zone: 1 }), attack({ route: 'IV', zone: 5 }), attack({ route: 'III', zone: 5 }),
    attack({ route: 'III', result: 'CONTINUE', zone: 5, winner: 'Gegner' }), attack({ route: 'II', result: 'ERROR', winner: 'Gegner' }),
  ];
  const result = scouting.attackPlanCompliance(rallies, { targetZone: 5, routeZones: plan.normalizeTargetPlan(PLAN).attackZones });
  assert.deepEqual([result.total, result.withZone, result.hit, result.kill, result.missKill, result.missingZone], [5, 4, 3, 2, 1, 1]);
  const iv = result.routes.find(row => row.route === 'IV');
  assert.deepEqual([iv.zone, iv.planned, iv.hit, iv.withZone], [1, true, 1, 2]);
  const iii = result.routes.find(row => row.route === 'III');
  assert.deepEqual([iii.zone, iii.planned, iii.hit, iii.kill], [5, false, 2, 1]);
  assert.ok(result.routes.find(row => row.route === 'PIPE'), 'geplanter Weg ohne Angriffe bleibt sichtbar');
});

test('Migration: alte Spielstände ohne Plan laden unverändert, Pläne werden normalisiert gespeichert', async () => {
  const script = readFileSync(join(__dirname, '..', 'matchplan.js'), 'utf8') + '\n' + readFileSync(join(__dirname, '..', 'app.js'), 'utf8');
  const legacy = boot(new Map(), script);
  const old = legacy.api.fresh();
  await legacy.importBackup({ st: old, opponent: { name: 'TV Alt' } });
  assert.equal('targetPlan' in legacy.api.state(), false, 'kein Plan-Feld in alten Spielständen');
  const resumed = boot(legacy.storage, script).api.state();
  assert.equal('targetPlan' in resumed, false);
  assert.equal(resumed.attackTargetZone, 5);

  const current = boot(new Map(), script);
  await current.importBackup({ st: { ...current.api.fresh(), targetPlan: { ...PLAN, rotations: { 1: { receiver: '#26', zone: 99 } } } },
    opponent: { name: 'TV Plan' } });
  const stored = JSON.parse(JSON.stringify(current.api.state().targetPlan));
  assert.deepEqual(stored.rotations, { 1: { receiver: { number: '26' }, zone: null, kind: null } });
  const library = JSON.parse(current.storage.get('qs.targetPlans.v1'));
  assert.deepEqual(Object.keys(library), ['tv plan'], 'Import legt den Plan für den Gegner im Gerätespeicher ab');
  assert.equal(boot(current.storage, script).api.state().targetPlan.rotations[1].receiver.number, '26', 'Reload behält den Plan');
});
