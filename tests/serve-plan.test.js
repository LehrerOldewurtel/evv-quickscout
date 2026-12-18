const { test } = require('node:test');
const assert = require('node:assert/strict');
const { servePlan } = require('../scouting-analysis.js');

// Synthetischer EVV-Aufschlag mit gegnerischer Annahme.
function serve({ opp = 1, result = 'IN', kind = null, zone = null, receiver = null, position = null, quality = null, winner = 'EVV', set = 1, error = null }) {
  const chain = [{ side: 'EVV', type: 'Serve', player: 'jens', result, ...(error ? { serveError: error } : {}),
    ...(kind ? { serveKind: kind } : {}), ...(zone ? { serveTargetZone: zone } : {}) }];
  if (result === 'IN' && quality) {
    chain.push({ side: 'Gegner', type: 'Reception', player: receiver ? `#${receiver}` : '', playerId: receiver ? `opp-${receiver}` : null, position, quality, role: 'AA' });
  }
  return { chain, winner, servingBefore: true, set, opponentRotation: opp };
}

test('Aufschlag-Matchplan gruppiert nach Gegner-Rotation, Empfänger, Art und Zone', () => {
  const rallies = [
    serve({ opp: 3, kind: 'jumpFloat', zone: 5, receiver: 7, position: 6, quality: 'A1' }),
    serve({ opp: 3, kind: 'jumpFloat', zone: 5, receiver: 7, position: 6, quality: 'A0' }),
    serve({ opp: 3, kind: 'jumpFloat', zone: 5, receiver: 7, position: 6, quality: 'A2', winner: 'Gegner' }),
    serve({ opp: 3, kind: 'stand', zone: 1, receiver: 11, position: 5, quality: 'A3', winner: 'Gegner' }),
    serve({ opp: 3, kind: 'stand', zone: 1, receiver: 11, position: 5, quality: 'A3', winner: 'Gegner' }),
    serve({ opp: 3, result: 'ERROR', error: 'NET', winner: 'Gegner' }),
    serve({ opp: 4, result: 'ACE', zone: 9 }),
  ];
  const plan = servePlan(rallies);
  const r3 = plan.rotations[2];
  assert.equal(r3.attempts, 6);
  assert.equal(r3.errors, 1);
  assert.equal(r3.rated, 5);
  assert.equal(r3.pressure, 2);
  assert.deepEqual([r3.breakpoints, r3.decided], [2, 6]);
  assert.equal(r3.recommendation.receiver.number, '7');
  assert.equal(r3.recommendation.kind, 'jumpFloat');
  assert.equal(r3.recommendation.zone, 5);
  assert.deepEqual([r3.recommendation.pressure, r3.recommendation.rated], [2, 3]);
  assert.equal(r3.avoid.number, '11');
  assert.equal(r3.receivers[0].number, '7');
  assert.equal(r3.smallSample, false);
  const r4 = plan.rotations[3];
  assert.deepEqual([r4.aces, r4.pressure, r4.rated], [1, 1, 1]);
  assert.equal(r4.recommendation, null, 'ein einzelnes Ass reicht nicht für eine Empfehlung');
  assert.equal(plan.unknownKind, 2);
});

test('Empfänger ohne Trikotnummer werden über die Position zugeordnet', () => {
  const rallies = [
    serve({ opp: 2, zone: 6, position: 1, quality: 'A1' }),
    serve({ opp: 2, zone: 6, position: 1, quality: 'A0' }),
  ];
  const plan = servePlan(rallies);
  const r2 = plan.rotations[1];
  assert.equal(r2.receivers.length, 1);
  assert.equal(r2.receivers[0].key, 'pos:1');
  assert.equal(r2.recommendation.receiver.position, 1);
  assert.equal(plan.unknownReceiver, 0);
});

test('Satzfilter und fehlende Gegner-Rotation werden getrennt ausgewiesen', () => {
  const rallies = [serve({ opp: 1, set: 1, quality: 'A2', receiver: 3 }), serve({ opp: 1, set: 2, quality: 'A0', receiver: 3 }), { ...serve({ set: 2, quality: 'A1' }), opponentRotation: undefined }];
  const plan = servePlan(rallies, { set: 2 });
  assert.equal(plan.attempts, 2);
  assert.equal(plan.unknownRotation, 1);
  assert.equal(plan.rotations[0].attempts, 1);
});
