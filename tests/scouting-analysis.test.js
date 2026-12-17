const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, setterStats, opponentAttacks, opponentAttackLeader, blockStats } = require('../scouting-analysis.js');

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
    { ...entry([opponent('Attack', { route: 'IV', playerId: 'opp-4', player: '#11', result: 'KILL' })]), opponentRotation: 3 },
    entry([opponent('Attack', { route: 'III', result: 'BLOCK' }), evv('Block', { player: 'arthur', result: 'BLOCK' })]),
    entry([attack('IV', 'BLOCK_TOUCH'), opponent('BlockTouch')]),
  ];
  const opponents = opponentAttacks(rallies);
  assert.deepEqual(opponents.map(({ playerId, route, rotation, point, blocked }) => [playerId, route, rotation, point, blocked]),
    [['opp-4', 'IV', 3, true, false], [null, 'III', undefined, false, true]]);
  assert.deepEqual(blockStats(rallies), {
    own: [{ player: 'arthur', points: 1, touches: 0, tooled: 0 }],
    away: { points: 0, touches: 1, tooled: 0 },
  });
  const legacy = opponentAttacks([{
    event: 'OpponentAttack', result: 'KILL', opponentRotation: 2,
    chain: [opponent('AttackResult', { result: 'DEFENDED' }), opponent('Set', { target: 'II' })],
  }]);
  assert.deepEqual(legacy.map(({ route, playerId, point }) => [route, playerId, point]),
    [['Unbekannt', null, false], ['II', null, true]]);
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
    ...entry([opponent('Attack', { playerId, route, result: 'KILL' })], 'Gegner'), set, opponentRotation: 1,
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
