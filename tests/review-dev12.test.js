// Unabhängige Prüfung dev.12: Befunde als fehlschlagende Tests (synthetische Daten, keine echten Spieldaten).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { attackPlacement, defenseByPosition, errorPointSide, receivePlan, setComparison } = require('../scouting-analysis.js');

// Befund 1: Ein vom Gegnerblock berührter und von EVV abgesicherter Angriff (BLOCK_TOUCH, EVV-Abwehr danach)
// übernimmt die Gegnerabwehr des SPÄTEREN Angriffs. Dieselbe D3 zählt doppelt als „zu einfach“ und mit der
// Platzierung des späteren Angriffs. Struktur wie im Live-Ablauf fin|BLOCK_CONTINUE → evvDefense → att → fin|CONTINUE.
test('attackPlacement: Block-Abdeckung übernimmt nicht die Gegnerabwehr des späteren Angriffs', () => {
  const rally = {
    set: 1, rotation: 1, winner: 'EVV', servingBefore: true, phase: 'K2',
    chain: [
      { side: 'EVV', type: 'Serve', player: 'johann', result: 'IN' },
      { side: 'Gegner', type: 'Reception', player: '', quality: 'A2' },
      { side: 'Gegner', type: 'Set', target: 'IV' },
      { side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' },
      { side: 'EVV', type: 'Defense', player: 'johann', quality: 'D3' },
      { side: 'EVV', type: 'Set', target: 'IV', player: null },
      { side: 'EVV', type: 'Attack', player: 'michael', route: 'IV', result: 'BLOCK_TOUCH' },
      { side: 'Gegner', type: 'Block', result: 'TOUCH' },
      { side: 'EVV', type: 'Defense', player: 'johann', quality: 'D3' },
      { side: 'EVV', type: 'Set', target: 'IV', player: null },
      { side: 'EVV', type: 'Attack', player: 'michael', route: 'IV', result: 'CONTINUE', placementZone: 5 },
      { side: 'EVV', type: 'AttackResult', result: 'CONTINUE' },
      { side: 'Gegner', type: 'Defense', quality: 'D3', defensePosition: 'VI', placementZone: 5 },
      { side: 'Gegner', type: 'Set', target: 'IV' },
      { side: 'Gegner', type: 'Attack', route: 'IV', result: 'ERROR' },
    ],
  };
  const plan = attackPlacement([rally]);
  assert.equal(plan.total, 2);
  assert.equal(plan.easy, 1, 'nur der zweite Angriff wurde vom Gegner mit D3 aufgenommen');
  assert.equal(plan.open, 1, 'der abgesicherte Block-Angriff hat keine Gegnerabwehr');
  assert.deepEqual(plan.positions.map(row => [row.key, row.total]), [['VI', 1]], 'Platzierung nur am zweiten Angriff');
});

// Befund 2: Alte Spielstände ohne Regelplatz. Steht der Libero auf dem Feld (L in evvRoles), hat er den
// hinteren MB ersetzt; ein MB mit Abwehrkontakt steht dann vorne (III), nicht auf V.
// Im echten Satz-1-Export betrifft das u. a. Janik (MB1) in R3, der als „Position V“ geführt wird.
test('defenseByPosition: alter Spielstand, MB-Abwehr bei Libero auf dem Feld ist nicht Position V', () => {
  const rally = {
    set: 1, rotation: 3, winner: 'Gegner', servingBefore: true, phase: 'K2',
    evvRoles: { johann: 'Z', michael: 'AA1', janik: 'MB1', lion: 'D', felix: 'AA2', amar: 'L' },
    chain: [
      { side: 'EVV', type: 'Serve', player: 'michael', result: 'IN' },
      { side: 'Gegner', type: 'Reception', player: '#10', quality: 'A3' },
      { side: 'Gegner', type: 'Set', target: 'IV' },
      { side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' },
      { side: 'EVV', type: 'Defense', player: 'janik', quality: 'D1' },
    ],
  };
  const plan = defenseByPosition([rally]);
  const position = plan.defense.positions.find(row => row.players.some(player => player.player === 'janik'))?.position;
  assert.notEqual(position, 'V', 'Libero ersetzt den hinteren MB, Janik steht vorne');
});

// Befund 3: Fehlerpunkte. Die Migration schreibt bei D0 + DIRECT_ERROR den Angriff als KILL gut.
// errorPointSide zählt denselben Ballwechsel trotzdem als Eigenfehler der abwehrenden Seite.
test('errorPointSide: gutgeschriebener Angriffspunkt ist kein Eigenfehler der Abwehr', () => {
  const opponentKill = {
    winner: 'Gegner', result: 'DIRECT_ERROR', event: 'Defense',
    chain: [
      { side: 'Gegner', type: 'Set', target: 'IV' },
      { side: 'Gegner', type: 'Attack', route: 'IV', result: 'KILL' },
      { side: 'EVV', type: 'Defense', player: 'lion', quality: 'D0', result: 'DIRECT_ERROR' },
    ],
  };
  const evvKill = {
    winner: 'EVV', result: 'DIRECT_ERROR', event: 'OpponentDefense',
    chain: [
      { side: 'EVV', type: 'Attack', player: 'jonas', route: 'II', result: 'KILL' },
      { side: 'EVV', type: 'AttackResult', result: 'KILL' },
      { side: 'Gegner', type: 'Defense', quality: 'D0', result: 'DIRECT_ERROR' },
    ],
  };
  assert.equal(errorPointSide(opponentKill), null, 'Gegner-Kill, kein EVV-Fehlerpunkt');
  assert.equal(errorPointSide(evvKill), null, 'EVV-Kill, kein Gegnerfehler');
  const row = setComparison([{ ...opponentKill, set: 1 }, { ...evvKill, set: 1 }]).sets[0];
  assert.equal(row.errors.count, 0);
  assert.equal(row.errors.opponent, 0);
});

// Befund 4: „Erstangriff nach A3/A2“ nimmt den ersten EVV-Angriff der Rallye, auch wenn vorher ein
// Freeball rüberging und der Gegner angegriffen hat. Das ist ein Gegenangriff (K3), attackPlacement sieht ihn so.
test('receivePlan: Gegenangriff nach Freeball ist kein Erstangriff', () => {
  const rally = {
    servingBefore: false, phase: 'K1', rotation: 1, set: 1, winner: 'EVV',
    chain: [
      { side: 'Gegner', type: 'Serve', player: '#7', result: 'IN' },
      { side: 'EVV', type: 'Reception', player: 'felix', quality: 'A3' },
      { side: 'EVV', type: 'FreeBall', player: 'johann', kind: 'FREE' },
      { side: 'Gegner', type: 'Defense', quality: 'D3' },
      { side: 'Gegner', type: 'Set', target: 'IV' },
      { side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' },
      { side: 'EVV', type: 'Defense', player: 'amar', quality: 'D2' },
      { side: 'EVV', type: 'Set', target: 'IV', player: 'johann' },
      { side: 'EVV', type: 'Attack', player: 'michael', route: 'IV', result: 'KILL' },
    ],
  };
  assert.deepEqual(attackPlacement([rally]).sources.map(row => row.key), ['K3']);
  const good = receivePlan([rally]).good;
  assert.equal(good.firstPoint, 0, 'kein Punkt im Erstangriff');
  assert.equal(good.counterWon + good.otherWon, 1);
});
