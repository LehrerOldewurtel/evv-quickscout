const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, setterStats, opponentAttacks, opponentAttackLeader, serveAttempts, receptionAttempts, blockStats, trainingSummary } = require('../scouting-analysis.js');
const { lossGroups, unforcedErrors } = require('../matchplan.js');

const evv = (type, fields = {}) => ({ side: 'EVV', type, ...fields });
const opponent = (type, fields = {}) => ({ side: 'Gegner', type, ...fields });
const reception = quality => evv('Reception', { quality });
const pass = (target, player) => evv('Set', { target, player });
const attack = (route, result) => evv('Attack', { route, result });
const freeBall = kind => opponent('FreeBall', { kind });

function entry(chain, winner = 'EVV', servingBefore = false) {
  return { chain, winner, servingBefore };
}

test('Nur das erste Zuspiel nach einer Annahme zählt zur Qualität der Annahme', () => {
  const rallies = [
    entry([reception('A3'), pass('III', 'johann'), attack('III', 'CONTINUE'), opponent('Attack'), evv('Defense'), pass('PIPE', 'david'), attack('PIPE', 'BLOCK_OUT')]),
    entry([reception('A2'), pass('IV', 'johann'), attack('IV', 'BLOCKED')], 'Gegner'),
    entry([reception('A1'), pass('II'), attack('II', 'ERROR')], 'Gegner'),
    entry([reception('A0')], 'Gegner'),
  ];
  const summary = summarize(rallies);
  assert.deepEqual(summary.middlePlus, { count: 1, total: 1 });
  assert.deepEqual(summary.attackKill, { count: 1, total: 4 });
  assert.deepEqual(summary.k1, { count: 1, total: 4 });
  const stats = setterStats(summary.sets, { setter: 'johann', phase: 'K1' });
  assert.deepEqual(stats.middle.map(({count,total}) => [count,total]), [[1,1],[0,1],[0,0]]);
  assert.deepEqual(stats.targets.find(row => row.target === 'IV').errors, { count: 1, total: 1 });
  const backRow = setterStats(summary.sets, { setter: 'david' }).targets.at(-1);
  assert.equal(backRow.target, 'Hinterfeld');
  assert.deepEqual(backRow.points, { count: 1, total: 1 });
  const unknown = setterStats(summary.sets, { setter: null }).targets;
  assert.deepEqual(unknown.find(row => row.target === 'II').share, { count: 1, total: 1 });
});

test('Dankeball: organisierter Erstangriff, direkter Punkt und späterer Gewinn haben getrennte Zähler', () => {
  const summary = summarize([
    entry([freeBall('FREE'), evv('Defense'), pass('III'), attack('III', 'KILL')], 'EVV', true),
    entry([freeBall('FREE'), evv('Defense'), pass('IV'), attack('IV', 'CONTINUE'), opponent('Attack'), evv('Defense'), pass('II'), attack('II', 'KILL')]),
    entry([freeBall('FREE'), evv('Defense'), evv('SecondBall'), freeBall('FREE'), evv('Defense'), pass('IV'), attack('IV', 'KILL')]),
    entry([freeBall('FREE'), evv('Defense', { quality: 'D0', result: 'DIRECT_ERROR' })], 'Gegner'),
    entry([freeBall('CUT'), evv('Defense'), pass('IV'), attack('IV', 'KILL')]),
    entry([evv('FreeBall', { kind: 'FREE' }), opponent('Defense')]),
  ]);
  assert.deepEqual(summary.freeBallOrganized, { count: 3, total: 5 });
  assert.deepEqual(summary.freeBallKill, { count: 2, total: 5 });
  assert.deepEqual(summary.freeBallLater, { count: 2, total: 5 });
  assert.deepEqual(summary.freeBallPoint, { count: 4, total: 5 });
  assert.deepEqual(summary.k2, { count: 1, total: 1 });
});

test('Altdaten und unvollständige Ketten erfinden weder Spieler noch Angriffsversuche', () => {
  const summary = summarize([
    { winner: 'EVV', phase: 'K2', attacker: 'felix', event: 'Attack', result: 'KILL' },
    { phase: 'K2', event: 'Quick' },
    entry([reception('A3'), pass('IV')]),
    entry([reception('A3'), pass('IV', 'david'), opponent('Attack'), evv('Defense'), attack('IV', 'KILL')]),
    entry([reception('A3'), pass('III', 'david'), attack('IV', 'ERROR')], 'Gegner'),
    entry([freeBall('FREE'), evv('Defense'), attack('IV', 'KILL')]),
  ]);
  assert.deepEqual(summary.attackKill, { count: 3, total: 4 });
  assert.deepEqual(summary.k2, { count: 1, total: 1 });
  assert.deepEqual(summary.middlePlus, { count: 1, total: 3 });
  assert.deepEqual(summary.freeBallKill, { count: 0, total: 1 });
  const stats = setterStats(summary.sets);
  assert.ok(stats.targets.every(row => row.points.total === 0));
});

test('K3 erfasst Gegenangriffe separat vom Rallyestart und zählt keinen Dankeball als Abwehr', () => {
  const result = summarize([
    entry([opponent('Attack'), evv('Defense'), pass('III'), attack('III', 'KILL')], 'EVV', true),
    entry([opponent('Attack'), evv('Defense'), pass('IV'), attack('IV', 'BLOCKED')], 'Gegner'),
    entry([freeBall('FREE'), evv('Defense'), pass('II'), attack('II', 'KILL')]),
  ]);
  assert.deepEqual(result.counterAttackPoints, { count: 1, total: 2 });
  assert.deepEqual(result.counterAttackErrors, { count: 1, total: 2 });
  assert.deepEqual(result.k2, { count: 1, total: 1 });
  assert.equal(setterStats(result.sets, { phase: 'K3' }).targets[0].share.total, 2);
});

test('Gegnerangriffe behalten Weg, Rotation und belegte Spieler-ID; Blocks zählen einmal', () => {
  const rallies = [
    { ...entry([opponent('Attack', { route: 'IV', setTarget: 'II', targetZone: 7, playerId: 'opp-4', player: '#11', result: 'KILL' })]), opponentRotation: 3 },
    entry([opponent('Attack', { route: 'III', setTarget: 'III', result: 'BLOCK' }), evv('Block', { player: 'arthur', result: 'BLOCK' })]),
    entry([attack('IV', 'BLOCK_TOUCH'), opponent('Block', { playerId: 'opp-4', player: '#11', result: 'TOUCH' }), opponent('Defense', { quality: 'D1' })]),
  ];
  const opponents = opponentAttacks(rallies);
  assert.deepEqual(opponents.map(({ playerId, route, rotation, point, blocked }) => [playerId, route, rotation, point, blocked]),
    [['opp-4', 'IV', 3, true, false], [null, 'III', undefined, false, true]]);
  assert.deepEqual(blockStats(rallies), {
    own: [{ player: 'arthur', playerId: 'arthur', points: 1, touches: 0, tooled: 0, playable: 0 }],
    away: { points: 0, touches: 1, tooled: 0, playable: 1 },
    awayPlayers: [{ player: '#11', playerId: 'opp-4', points: 0, touches: 1, tooled: 0, playable: 1 }],
  });
  assert.deepEqual([opponents[0].setTarget, opponents[0].targetZone], ['II', 7]);
  const legacy = opponentAttacks([{
    event: 'OpponentAttack', result: 'KILL', opponentRotation: 2,
    chain: [opponent('AttackResult', { result: 'DEFENDED' }), opponent('Set', { target: 'II' })],
  }]);
  assert.deepEqual(legacy.map(({ route, setTarget, playerId, point }) => [route, setTarget, playerId, point]),
    [['Unbekannt', null, null, false], ['Unbekannt', 'II', null, true]]);
});

test('Aufschlag bleibt einmalig und bewertet nur eine belegte Annahme der Gegenseite', () => {
  const rallies = [
    entry([evv('Serve', { player: 'janik', result: 'IN' }), evv('Serve', { player: 'johann', result: 'ACE' }),
      opponent('Reception', { playerId: 'opp-2', player: '#17', quality: 'A0' })], 'EVV', true),
    entry([opponent('Serve', { playerId: 'opp-2', result: 'ERROR', serveError: 'NET' })]),
    entry([opponent('Serve', { playerId: 'opp-2', result: 'ACE', serveTargetZone: 4 })], 'Gegner'),
    { chain: [opponent('Reception', { quality: 'A2' })], event: 'Serve', server: 'johann', serve: 'IN', phase: 'K2' },
    entry([], 'EVV', true),
  ];
  assert.deepEqual(serveAttempts(rallies).map(({playerId,result,quality,receiverId,serveError,serveTargetZone})=>
    [playerId,result,quality,receiverId,serveError,serveTargetZone]), [
    ['janik','IN','A0','opp-2',null,null],['opp-2','ERROR',null,null,'NET',null],
    ['opp-2','ACE',null,null,null,4],['johann','IN','A2',null,null,null],
  ]);
});

test('Annahme nutzt aufgezeichnete Identität, Platz und Rotation, lässt Altangaben offen und zählt nur einen Sideout', () => {
  const rallies = [
    { ...entry([
      opponent('Serve', { playerId: 'opp-2', player: '#8', result: 'IN', serveTargetZone: 5 }),
      evv('Reception', { playerId: 'amar', player: 'amar', position: 5, rotation: 2, role: 'L', quality: 'A2' }),
      evv('Reception', { player: 'johann', position: 1, rotation: 2, role: 'Z', quality: 'A3' }),
    ], 'EVV'), set: 2, rotation: 6 },
    { ...entry([
      evv('Serve', { playerId: 'johann', player: 'johann', result: 'ACE' }),
      opponent('Reception', { playerId: 'opp-4', player: '#12', position: 4, rotation: 3, role: 'AA', contactZone: 2, quality: 'A0' }),
    ], 'EVV', true), set: 2, opponentRotation: 6 },
    { event: 'OpponentReception', receiver: '#12', reception: 'A1', phase: 'K2', winner: 'Gegner', opponentRotation: 5 },
    { chain: [evv('Reception', { player: 'dirk', quality: 'A1' })] },
  ];
  const rows = receptionAttempts(rallies);
  assert.deepEqual(rows.map(({ side, playerId, player, position, rotation, role, contactZone, quality, sideout, serve }) =>
    [side, playerId, player, position, rotation, role, contactZone, quality, sideout, serve?.playerId]), [
    ['EVV', 'amar', 'amar', 5, 2, 'L', null, 'A2', true, 'opp-2'],
    ['Gegner', 'opp-4', '#12', 4, 3, 'AA', 2, 'A0', false, 'johann'],
    ['Gegner', null, '#12', null, null, null, null, 'A1', true, undefined],
    ['EVV', 'dirk', 'dirk', null, null, null, null, 'A1', null, undefined],
  ]);
});

test('Training verwendet Satzfilter und ehrliche Nenner bei kleiner und historischer Stichprobe', () => {
  const rallies = [
    { ...entry([reception('A1'), attack('IV', 'ERROR')], 'Gegner'), set: 1, rotation: 2, evvSetterPosition: 4 },
    { ...entry([], 'Gegner'), event: 'Quick', set: 1, rotation: 2 },
    { ...entry([
      evv('Serve', { player: 'johann', result: 'IN', serveTargetZone: 5 }),
      opponent('Reception', { playerId: 'opp-4', player: '#12', quality: 'A0' }),
    ], 'EVV', true), set: 1 },
    { ...entry([evv('Serve', { player: 'johann', result: 'ERROR', serveError: 'OUT' })], 'Gegner', true), set: 1, unforcedErrorSide: 'EVV' },
    { ...entry([
      opponent('Attack', { route: 'IV', setTarget: 'III', result: 'BLOCK_TOUCH' }),
      evv('Block', { player: 'arthur', result: 'TOUCH' }), evv('Defense', { quality: 'D0' }),
      opponent('Attack', { route: 'IV', setTarget: 'II', result: 'BLOCK' }), evv('Block', { player: 'arthur', result: 'BLOCK' }),
    ], 'EVV', true), set: 1 },
    { ...entry([], 'Gegner'), event: 'OpponentAttack', result: 'KILL', set: 1 },
    { ...entry([reception('A3')], 'EVV'), set: 2, rotation: 2, evvSetterPosition: 4 },
  ];
  const review = trainingSummary(rallies, { set: 1, minSample: 3, lossGroups, unforcedErrors });
  assert.deepEqual(review.k1.weak, { count: 1, total: 1, losses: 1, withOutcome: 1, smallSample: true, outcomeSmallSample: true });
  assert.deepEqual(review.k1.groups.map(({ rotation, position, lossReasons }) => [rotation, position, lossReasons]), [
    [2, 4, [{ label: 'EVV-Angriffsfehler', count: 1 }]],
    [2, null, [{ label: 'Abschluss offen', count: 1 }]],
    [null, null, [{ label: 'Gegner-Angriffspunkt', count: 1 }]],
  ]);
  assert.deepEqual([review.k1.total, review.k1.unrated, review.serve.attempts, review.serve.out, review.serve.unknownReceiver], [3, 2, 2, 1, 1]);
  assert.deepEqual(review.serve.targets, [{ playerId: 'opp-4', player: '#12', total: 1, rated: 1, weak: 1, smallSample: true, ratedSmallSample: true }]);
  assert.equal(review.serve.unforced.EVV.count, 1);
  assert.deepEqual(review.opponent.routes, [
    { route: 'IV', total: 2, points: 0, errors: 0, blocked: 1, efficiency: -0.5,
      blocks: { points: 1, touches: 1, tooled: 0 }, defenses: { rated: 1, playable: 0, smallSample: true }, smallSample: true,
      observations: [], leader: null },
    { route: 'Unbekannt', total: 1, points: 1, errors: 0, blocked: 0, efficiency: 1,
      blocks: { points: 0, touches: 0, tooled: 0 }, defenses: { rated: 0, playable: 0, smallSample: false }, smallSample: true,
      observations: [], leader: null },
  ]);
  assert.equal(review.opponent.blocks.own[0].playable, 0);
  const match = trainingSummary(rallies, { minSample: 3, lossGroups, unforcedErrors });
  assert.deepEqual([match.k1.total, match.k1.wins, match.k1.weak.total], [4, 1, 2]);
  assert.equal(trainingSummary(rallies, { set: 3 }).serve.smallSample, false);
});

test('Training verbindet dokumentierten Angriffsort, Landepunkt und Punktgleichstand innerhalb des Satzes', () => {
  const attack = (route, player, targetZone, result, set) => ({
    ...entry([opponent('Attack', { route, setTarget: 'II', player, targetZone, result })], 'Gegner'), set,
  });
  const rallies = [
    attack('IV', '#12', 7, 'KILL', 2), attack('IV', 12, 0, 'ERROR', 2), attack('IV', '#19', 6, 'KILL', 2),
    attack('III', '#12', 2, 'KILL', 2), attack('IV', '#12', 8, 'KILL', 3),
  ];
  const [outside, middle] = trainingSummary(rallies, { set: 2 }).opponent.routes;
  assert.deepEqual(outside.observations, [{ zone: 7, playerId: null, set: 2 }, { zone: 6, playerId: null, set: 2 }]);
  assert.deepEqual(outside.leader, { playerId: null, player: '#12', points: 1, total: 2, tied: 2 });
  assert.deepEqual(middle.observations, [{ zone: 2, playerId: null, set: 2 }]);
  assert.equal(trainingSummary(rallies).opponent.routes[0].observations.at(-1).zone, 8);
});

test('Gegnerhinweis nutzt aktuelle Spieler-IDs und weist Punktgleichstand aus', () => {
  const active = [{ id: 'opp-4', number: '42' }, { id: 'opp-6', number: '11' }];
  const attempt = (playerId, route, rotation, point = true) => ({ playerId, player: '#42', route, rotation, point, set: 1 });
  const attacks = [
    attempt('opp-4', 'IV', 3), attempt('opp-4', 'IV', 3, false), attempt('opp-6', 'II', 3),
    attempt('opp-6', 'II', 4), attempt('opp-6', 'II', 4), attempt('opp-4', 'Unbekannt', 5),
    ...Array.from({ length: 10 }, () => attempt('opp-bank', 'III', 3)),
    attempt(null, 'III', 3),
  ];
  assert.deepEqual(opponentAttackLeader(attacks, active, 3, 1), {
    number: '42', points: 1, attempts: 2, rotation: 3, tied: 2,
    route: { name: 'IV', points: 1, attempts: 2 },
  });
  assert.deepEqual(opponentAttackLeader(attacks, active, 4, 1), {
    number: '11', points: 3, attempts: 3, rotation: null, tied: 1,
    route: { name: 'II', points: 3, attempts: 3 },
  });
  assert.equal(opponentAttackLeader(attacks, [], 3, 1), null);
});

test('Gegner-Rotation wird nach einer neuen Startsechs nur im laufenden Satz bewertet', () => {
  const active = [{ id: 'opp-4', number: '42' }, { id: 'opp-7', number: '57' }];
  const hit = (set, playerId, route) => ({
    ...entry([opponent('Attack', { playerId, route, setTarget: route, result: 'KILL' })], 'Gegner'), set, opponentRotation: 1,
  });
  const rallies = [
    hit(1, 'opp-4', 'IV'), hit(1, 'opp-4', 'IV'), hit(1, 'opp-4', 'IV'), hit(1, 'opp-4', 'IV'),
    hit(1, 'opp-6', 'II'), hit(1, 'opp-6', 'II'),
    hit(2, 'opp-7', 'PIPE'), hit(2, 'opp-7', 'PIPE'),
  ];
  const fallback = opponentAttackLeader(opponentAttacks(rallies), active, 1, 2);
  assert.deepEqual([fallback.number, fallback.rotation, fallback.points], ['42', null, 4]);
  rallies.push(hit(2, 'opp-7', 'PIPE'));
  const forCurrentSet = opponentAttackLeader(opponentAttacks(rallies), active, 1, 2);
  assert.deepEqual(forCurrentSet, {
    number: '57', rotation: 1, points: 3, attempts: 3, tied: 1,
    route: { name: 'PIPE', points: 3, attempts: 3 },
  });
});
