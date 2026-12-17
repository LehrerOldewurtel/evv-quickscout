const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalize, parseCurve, scorePacer, rateStatus, startPhase, rotationRates, lossGroups, unforcedErrors, observedServePlan } = require('../matchplan.js');

test('Punktestand-Pacer interpoliert, hält den letzten Stützpunkt und zeigt die Abweichung', () => {
  const config = { curve: [[0, 0], [5, 8], [10, 13]] };
  assert.deepEqual(scorePacer({ set: 1, e: 10, o: 7 }, config), { actual: 10, target: 10, difference: 0, status: 'reached' });
  assert.deepEqual(scorePacer({ set: 2, e: 10, o: 18 }, config), { actual: 10, target: 13, difference: -3, status: 'below' });
});

test('Punktestand-Pacer passt den fünften Satz an und setzt den Vergleich in der Verlängerung aus', () => {
  assert.equal(scorePacer({ set: 5, e: 5, o: 3 }).target, 5);
  assert.equal(scorePacer({ set: 5, e: 13, o: 14 }).message, 'Satzballbereich');
  const deuce = scorePacer({ set: 1, e: 25, o: 24 });
  assert.equal(deuce.target, null);
  assert.equal(deuce.difference, null);
  assert.equal(deuce.status, 'neutral');
  assert.equal(deuce.message, 'Verlängerung');
  assert.equal(scorePacer({ set: 5, e: 16, o: 14 }).target, null);
});

test('Zielkurve übernimmt gültige Eingaben und verwirft widersprüchliche Daten', () => {
  assert.deepEqual(parseCurve(' 0:0, 4:8, 10 : 10'), [[0, 0], [4, 8], [10, 10]]);
  for (const curve of ['1:0,2:2', '0:0,0:1', '0:4,3:2', '0:0,24:6', '0:0,8:26', '0:0,']) {
    assert.equal(parseCurve(curve), null, curve);
  }
  assert.equal(normalize({ curve: [null, {}, 1] }).curve.length, 6);
  assert.equal(normalize({ rates: { k1: 0 } }).rates.k1, 0);
  assert.equal(normalize({ rates: { freeBallKill: 120 } }).rates.freeBallKill, 60);
});

test('Startphasen-Ziel verwendet den ersten beobachteten Zwischenstand und den archivierten ersten Satz', () => {
  const first = { set: 1, e: 25, o: 22, rallies: [{ after: '7:6' }, { after: '8:6' }, { after: '25:22' }] };
  assert.deepEqual(startPhase({ ...first, e: 8, o: 6 }, {}), {
    checkpoint: [8, 6], startAt: 8, startLead: 2, aimFirstSet: true, firstSetWon: null, status: 'reached',
  });
  assert.equal(startPhase({ set: 2, sets: [first] }, { startLead: 3 }).status, 'below');
  assert.equal(startPhase({ set: 2, sets: [first] }, {}).firstSetWon, true);
  assert.equal(startPhase({ set: 1, rallies: [{ after: 'kein Spielstand' }] }, {}).status, 'neutral');
});

test('Mitte-Soll bezieht sich auf dokumentierte Chancen und bewertet kleine Stichproben neutral', () => {
  assert.deepEqual(rateStatus({ count: 0, total: 0 }, 35, 8), { count: 0, total: 0, percent: null, expected: 0, status: 'neutral' });
  assert.equal(rateStatus({ count: 3, total: 3 }, 35, 8).status, 'neutral');
  assert.deepEqual(rateStatus({ count: 5, total: 20 }, 35, 8), { count: 5, total: 20, percent: 25, expected: 7, status: 'below' });
  assert.equal(rateStatus({ count: 7, total: 20 }, 35, 8).status, 'reached');
});

test('Rotationsampel nimmt belegte Rallyes derselben Rotation und unterscheidet K1 und K2', () => {
  const match = { rot: 2, rallies: [
    { rotation: 2, servingBefore: true, phase: 'K1', winner: 'EVV' },
    { rotation: 2, servingBefore: true, winner: 'Gegner' },
    { rotation: 2, servingBefore: false, winner: 'EVV' },
    { rotation: 2, phase: 'K1', winner: 'Gegner' },
    { rotation: 1, phase: 'K1', winner: 'Gegner' },
    { rotation: 2, servingBefore: false, winner: '?' },
  ] };
  assert.deepEqual(rotationRates(match), { k1: { count: 1, total: 2 }, k2: { count: 1, total: 2 } });
});

test('Abbruchketten zählen verlorene Ballwechsel einmal und Eigenfehler nur wie dokumentiert', () => {
  const first = { set: 2, servingBefore: false, evvSetterPosition: 2, winner: 'Gegner', chain: [
    { type: 'Reception', side: 'EVV', quality: 'A0' }, { type: 'Attack', side: 'EVV', result: 'ERROR' },
  ] };
  const quick = { ...first, event: 'Quick', chain: [] };
  const opponentServeError = { ...first, winner: 'EVV', unforcedErrorSide: 'Gegner', chain: [{ side: 'Gegner', type: 'Serve', result: 'ERROR', serveError: 'NET' }] };
  const ownServeError = { set: 2, servingBefore: true, evvSetterPosition: 1, winner: 'Gegner', unforcedErrorSide: 'EVV', chain: [{ side: 'EVV', type: 'Serve', result: 'ERROR', serveError: 'OUT' }] };
  const rallies = [first, quick, opponentServeError, ownServeError];
  const groups = lossGroups(rallies);
  assert.deepEqual(groups.map(group => [group.set, group.phase, group.position, group.total, group.losses.map(loss => loss.label)]), [
    [2, 'K1', 2, 3, ['EVV-Angriffsfehler', 'Abschluss offen']], [2, 'K2', 1, 1, ['EVV-Aufschlagfehler']],
  ]);
  assert.deepEqual(unforcedErrors(rallies), { EVV: { count: 1, total: 3 }, Gegner: { count: 1, total: 1 } });
});

test('Aufschlagziel unterscheidet Identität, offene Empfänger und bewertete Annahmen', () => {
  const serves = [
    { side: 'EVV', receiver: '#10', receiverId: 'target', quality: 'A0' },
    { side: 'EVV', receiver: '#7', receiverId: 'other', quality: 'A1' },
    { side: 'EVV', receiver: '#7' }, { side: 'EVV' }, { side: 'Gegner', receiver: '#7', quality: 'A1' },
  ];
  assert.deepEqual(observedServePlan(serves, { serveTargetNumber: '07' }, 'target'), { number: '7', count: 2, total: 4, unknown: 1, weak: 1, rated: 1 });
});
