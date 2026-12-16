const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, setterStats } = require('../scouting-analysis.js');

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
