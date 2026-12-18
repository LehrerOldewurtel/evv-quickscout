const { test } = require('node:test');
const assert = require('node:assert/strict');
const { receivePlan, setComparison, errorPointSide, servePlan, SMALL_SAMPLE } = require('../scouting-analysis.js');

// Synthetischer K1-Ballwechsel: Gegneraufschlag, EVV-Annahme, optional Erstangriff und Ausgang.
function k1({ rotation = 1, receiver = 'lion', quality = 'A3', first = null, counter = null, winner = 'EVV', set = 1,
  server = null, serverId = null, kind = null, zone = null, serve = 'IN' }) {
  const chain = [{ side: 'Gegner', type: 'Serve', player: server ? `#${server}` : '', playerId: serverId, result: serve,
    ...(kind ? { serveKind: kind } : {}), ...(zone ? { serveTargetZone: zone } : {}) }];
  if (serve === 'IN' && quality) chain.push({ side: 'EVV', type: 'Reception', player: receiver, quality });
  if (first) chain.push({ side: 'EVV', type: 'Set', target: 'IV', player: 'johann' }, { side: 'EVV', type: 'Attack', player: 'felix', route: 'IV', result: first });
  if (counter) chain.push({ side: 'Gegner', type: 'Defense', quality: 'D3' }, { side: 'Gegner', type: 'Attack', route: 'IV', result: counter });
  return { chain, winner, servingBefore: false, phase: 'K1', rotation, set, opponentRotation: 1 };
}

function k2({ rotation = 1, winner = 'EVV', set = 1, quality = 'A2', result = 'IN' }) {
  const chain = [{ side: 'EVV', type: 'Serve', player: 'jens', result }];
  if (result === 'IN') chain.push({ side: 'Gegner', type: 'Reception', player: '#7', quality });
  return { chain, winner, servingBefore: true, phase: 'K2', rotation, set, opponentRotation: 2 };
}

test('Annahmematrix: Sideout je EVV-Rotation und Annahmeverteilung je Spieler', () => {
  const rallies = [
    k1({ rotation: 1, receiver: 'lion', quality: 'A0', winner: 'Gegner' }),
    k1({ rotation: 1, receiver: 'lion', quality: 'A1', first: 'CONTINUE', counter: 'KILL', winner: 'Gegner' }),
    k1({ rotation: 2, receiver: 'amar', quality: 'A3', first: 'KILL' }),
    k1({ rotation: 2, receiver: 'felix', quality: 'A2', first: 'KILL' }),
    k1({ rotation: 2, receiver: 'felix', quality: 'A3', first: 'CONTINUE', counter: 'KILL', winner: 'Gegner' }),
    k1({ rotation: 3, serve: 'ERROR', quality: null }),
  ];
  const plan = receivePlan(rallies);
  assert.deepEqual([plan.won, plan.total], [3, 6]);
  assert.equal(plan.rated, 5);
  assert.equal(plan.serveErrors, 1);
  assert.deepEqual(plan.qualities, { A3: 2, A2: 1, A1: 1, A0: 1 });
  const [r1, r2, r3] = plan.rotations;
  assert.deepEqual([r1.won, r1.total, r2.won, r2.total, r3.won, r3.total], [0, 2, 2, 3, 1, 1]);
  assert.equal(r1.smallSample, true, `unter ${SMALL_SAMPLE} Ballwechseln ist die Stichprobe klein`);
  assert.equal(plan.weakest.rotation, 1);
  const felix = plan.receivers.find(row => row.key === 'felix');
  assert.deepEqual([felix.count, felix.share.total, felix.won], [2, 5, 1]);
  const lion = plan.receivers.find(row => row.key === 'lion');
  assert.deepEqual([lion.qualities.A0, lion.qualities.A1, lion.won, lion.pressure], [1, 1, 0, 2]);
  assert.equal(plan.receivers[0].key, 'felix', 'meiste Annahmen zuerst, bei Gleichstand mehr Sideouts');
});

test('Sideout nach guter Annahme trennt Erstangriff-Punkt und Verlust im Gegenangriff', () => {
  const rallies = [
    k1({ quality: 'A3', first: 'KILL' }),
    k1({ quality: 'A2', first: 'BLOCK_OUT' }),
    k1({ quality: 'A3', first: 'ERROR', winner: 'Gegner' }),
    k1({ quality: 'A3', first: 'BLOCKED', winner: 'Gegner' }),
    k1({ quality: 'A2', first: 'CONTINUE', counter: 'KILL', winner: 'Gegner' }),
    k1({ quality: 'A3', first: 'CONTINUE', counter: 'KILL', winner: 'Gegner' }),
    k1({ quality: 'A3', first: 'CONTINUE', counter: 'ERROR' }),
    k1({ quality: 'A2', winner: 'Gegner' }),
    k1({ quality: 'A1', first: 'KILL' }),
  ];
  const { good } = receivePlan(rallies);
  assert.equal(good.total, 8, 'A1 zählt nicht als gute Annahme');
  assert.equal(good.won, 3);
  assert.deepEqual([good.firstPoint, good.firstError, good.counterLost, good.counterWon, good.otherLost], [2, 2, 2, 1, 1]);
});

test('Gegner-Aufschläger × Art × Zone mit Druck gegen uns und fehlende Aufschläger', () => {
  const rallies = [
    k1({ server: 12, kind: 'jumpFloat', zone: 1, quality: 'A1', winner: 'Gegner' }),
    k1({ server: 12, kind: 'jumpFloat', zone: 1, quality: 'A0', winner: 'Gegner' }),
    k1({ server: 12, kind: 'stand', zone: 5, quality: 'A3', first: 'KILL' }),
    k1({ serverId: 'opp-4', quality: 'A2', first: 'KILL' }),
    { ...k1({ quality: 'A3', first: 'KILL' }), chain: [{ side: 'EVV', type: 'Reception', player: 'amar', quality: 'A3' }] },
  ];
  const plan = receivePlan(rallies);
  const top = plan.servers[0];
  assert.equal(top.key, 'number:12');
  assert.deepEqual([top.pressure, top.rated, top.total], [2, 3, 3]);
  assert.equal(top.kinds[0].value, 'jumpFloat');
  assert.deepEqual([top.kinds[0].pressure, top.kinds[0].rated], [2, 2]);
  assert.equal(top.zones[0].value, 1);
  assert.equal(plan.servers[1].key, 'id:opp-4');
  assert.equal(plan.unknownServer, 1, 'Annahme ohne erfassten Gegneraufschlag wird ausgewiesen');
});

test('Satzfilter, unbekannte Rotation und alte Rallyes ohne Kette', () => {
  const rallies = [
    k1({ set: 1, quality: 'A3', first: 'KILL' }),
    k1({ set: 2, quality: 'A0', winner: 'Gegner' }),
    { ...k1({ set: 2, quality: 'A2', first: 'KILL' }), rotation: undefined },
    { event: 'Reception', receiver: 'lion', reception: 'A1', winner: 'Gegner', phase: 'K1', rotation: 4, set: 2 },
    { event: 'Attack', result: 'KILL', winner: 'EVV', phase: 'K1', rotation: 5, set: 2 },
  ];
  const plan = receivePlan(rallies, { set: 2 });
  assert.equal(plan.total, 4);
  assert.equal(plan.unknownRotation, 1);
  assert.equal(plan.rotations[3].qualities.A1, 1);
  assert.equal(plan.unrated, 1);
  assert.equal(receivePlan([]).weakest, null);
});

test('Satzvergleich: Sideout, Breakpoint, Druck und Fehlerpunkte je Satz und Rotation', () => {
  const rallies = [
    k1({ set: 1, rotation: 1, quality: 'A3', first: 'KILL' }),
    k1({ set: 1, rotation: 1, quality: 'A3', first: 'ERROR', winner: 'Gegner' }),
    k2({ set: 1, rotation: 2, quality: 'A0' }),
    k2({ set: 1, rotation: 2, result: 'ERROR', winner: 'Gegner' }),
    k1({ set: 2, rotation: 3, quality: 'A0', winner: 'Gegner' }),
    k2({ set: 2, rotation: 3, quality: 'A3', winner: 'Gegner' }),
  ];
  const comparison = setComparison(rallies);
  assert.deepEqual(comparison.sets.map(row => row.set), [1, 2]);
  const [s1, s2] = comparison.sets;
  assert.deepEqual([s1.sideout.count, s1.sideout.total, s1.breakpoint.count, s1.breakpoint.total], [1, 2, 1, 2]);
  assert.deepEqual([s1.pressure.count, s1.pressure.total], [1, 1]);
  assert.deepEqual([s1.errors.count, s1.errors.total], [2, 2], 'Angriffsfehler und Aufschlagfehler sind Fehlerpunkte');
  assert.deepEqual([s2.sideout.count, s2.sideout.total, s2.pressureAgainst.count], [0, 1, 1]);
  assert.deepEqual([s1.rotations[0].sideout.count, s1.rotations[0].sideout.total, s1.rotations[1].breakpoint.total], [1, 2, 2]);
  assert.equal(comparison.total.sideout.total, 3);
});

test('Fehlerpunkte erkennen Eigenfehler beider Teams', () => {
  assert.equal(errorPointSide({ winner: 'EVV', chain: [{ side: 'Gegner', type: 'Serve', result: 'ERROR' }] }), 'Gegner');
  assert.equal(errorPointSide({ winner: 'Gegner', unforcedErrorSide: 'EVV', chain: [] }), 'EVV');
  assert.equal(errorPointSide({ winner: 'Gegner', result: 'DIRECT_ERROR', chain: [{ side: 'EVV', type: 'Reception', quality: 'A0' }] }), null,
    'A0 zählt als Gegner-Ass, nicht als Eigenfehler');
  assert.equal(errorPointSide({ winner: 'Gegner', result: 'DIRECT_ERROR', chain: [{ side: 'Gegner', type: 'Attack', result: 'DEFENDED' },
    { side: 'EVV', type: 'Defense', quality: 'D0', result: 'DIRECT_ERROR' }] }), 'EVV', 'Abwehrfehler ohne gutgeschriebenen Angriffspunkt');
  assert.equal(errorPointSide({ winner: 'Gegner', chain: [{ side: 'Gegner', type: 'Attack', result: 'KILL' }] }), null);
  assert.equal(errorPointSide({ winner: 'Gegner', event: 'Serve', serve: 'ERROR' }), 'EVV');
});

test('Gemeinsame Schwelle für kleine Stichproben in Aufschlag- und Annahmeplan', () => {
  assert.equal(servePlan([]).minSample, SMALL_SAMPLE);
  assert.equal(receivePlan([]).minSample, SMALL_SAMPLE);
});
