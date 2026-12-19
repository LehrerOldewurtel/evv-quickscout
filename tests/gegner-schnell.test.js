const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLineupShortcut, rotationAssignment, defenseAssignment, normalizeDefenseMap, defensePositionFor,
  defenseByPosition, attackPlacement,
} = require('../scouting-analysis.js');

const six = [['8', 'Z'], ['26', 'AA'], ['20', 'MB'], ['14', 'D'], ['10', 'AA'], ['12', 'MB']]
  .map(([number, role], index) => ({ id: `opp-${index + 1}`, number, role }));

test('Schnelleingabe: P1–P6 in Reihenfolge, Libero als L2 oder 2L, Kleinschreibung und Varianten', () => {
  assert.deepEqual(parseLineupShortcut('8Z 26AA 20MB 14D 10AA 12MB L2'), {
    players: [{ number: '8', role: 'Z' }, { number: '26', role: 'AA' }, { number: '20', role: 'MB' }, { number: '14', role: 'D' },
      { number: '10', role: 'AA' }, { number: '12', role: 'MB' }],
    liberos: ['2'], errors: [],
  });
  const variants = parseLineupShortcut('#8s, 26oh; 20m 14dia 10 12-MB 2L li5');
  assert.deepEqual(variants.players.map(player => player.role), ['Z', 'AA', 'MB', 'D', null, 'MB'], 'nur Nummer: Rolle bleibt offen');
  assert.deepEqual(variants.liberos, ['2', '5']);
  assert.deepEqual(parseLineupShortcut('').players, []);
});

test('Schnelleingabe: Fehler werden benannt statt geraten', () => {
  assert.deepEqual(parseLineupShortcut('8Z 8AA').errors, ['#8 doppelt']);
  assert.deepEqual(parseLineupShortcut('8XY').errors, ['Rolle in „8XY“ unbekannt']);
  assert.deepEqual(parseLineupShortcut('Z8').errors, ['„Z8“ nicht erkannt']);
  assert.match(parseLineupShortcut('1 2 3 4 5 6 7').errors[0], /Mehr als sechs/);
  assert.match(parseLineupShortcut('L1 L2 L3').errors[0], /zwei Liberos/);
  assert.equal(parseLineupShortcut('08Z').players[0].number, '8', 'führende Null entfällt');
});

test('Spielerbezogene Ausnahme hat Vorrang vor der Rolle und überlebt die Normalisierung', () => {
  const map = normalizeDefenseMap({ players: { 'opp-5': { back: 'V', front: 'X' }, 'opp-7': { back: 'VI' }, 'bad key!': { back: 'I' }, 'opp-9': { back: 'II' } } });
  assert.deepEqual(map.players, { 'opp-5': { back: 'V' }, 'opp-7': { back: 'VI' } });
  assert.equal(Object.hasOwn(normalizeDefenseMap({}), 'players'), false, 'alte Spielstände behalten ihre Form');
  assert.deepEqual(defensePositionFor('AA', 5, map, 'opp-5'), { position: 'V', assumed: false, custom: true });
  assert.deepEqual(defensePositionFor('AA', 5, map, 'opp-2'), { position: 'VI', assumed: false }, 'anderer AA bleibt Standard');
  assert.deepEqual(defensePositionFor('AA', 4, map, 'opp-5'), { position: 'IV', assumed: false }, 'vorne ohne Ausnahme: Rolle');
  assert.deepEqual(defensePositionFor('L', null, map, 'opp-7'), { position: 'VI', assumed: false, custom: true });
});

test('Wer steht wo: Libero ersetzt den hinteren MB, Rotation und Doppelbelegung', () => {
  const libero = { id: 'opp-7', number: '2' };
  const base = rotationAssignment(six, { libero });
  assert.deepEqual(Object.fromEntries(Object.entries(base.assignment.slots).map(([key, list]) => [key, list.map(p => p.number)])),
    { I: ['8'], II: ['14'], III: ['20'], IV: ['26'], V: ['2'], VI: ['10'] });
  assert.equal(base.replaced.player.number, '12');
  const map = normalizeDefenseMap({ players: { 'opp-5': { back: 'V' }, 'opp-7': { back: 'VI' } } });
  const swapped = rotationAssignment(six, { libero, map });
  assert.deepEqual([swapped.assignment.slots.V[0].number, swapped.assignment.slots.VI[0].number], ['10', '2']);
  assert.deepEqual(swapped.assignment.conflicts, []);
  // Eine Rotation weiter: #26 AA hinten auf VI, Libero laut Ausnahme ebenfalls VI → doppelt, V frei.
  const next = rotationAssignment(six, { libero, map, offset: 1, liberoOnP1: false });
  assert.deepEqual(next.assignment.conflicts, ['VI']);
  assert.deepEqual(next.assignment.empty, ['V']);
  // MB auf P1 bei eigenem Aufschlag: kein Libero; bei Annahme ersetzt er ihn.
  const mbServes = rotationAssignment(six, { libero, offset: 2, liberoOnP1: false });
  assert.equal(mbServes.replaced, null);
  assert.equal(rotationAssignment(six, { libero, offset: 2, liberoOnP1: true }).replaced.position, 1);
  assert.equal(rotationAssignment(six.map(p => ({ ...p, role: p.role === 'MB' ? 'AA' : p.role })), { libero }).replaced, null, 'ohne zwei MB kein Libero');
  assert.deepEqual(defenseAssignment([{ id: 'x', role: '?', position: 1 }]).empty.length, 6);
});

test('Analyse nutzt die Ausnahme: EVV-Abwehr ohne gespeicherte Position und Gegnerabwehr über Regelplatz', () => {
  const map = { EVV: { players: { michael: { back: 'V' } } }, Gegner: { players: { 'opp-5': { back: 'V' } } } };
  const rally = {
    set: 1, rotation: 1, winner: 'EVV', evvRoles: { michael: 'AA1' }, defenseMap: map,
    chain: [
      { side: 'Gegner', type: 'Attack', route: 'IV' },
      { side: 'EVV', type: 'Defense', playerId: 'michael', role: 'AA1', position: 6, quality: 'D2' },
      { side: 'EVV', type: 'Attack', result: 'CONTINUE', route: 'IV' },
      { side: 'Gegner', type: 'Defense', quality: 'D1', playerId: 'opp-5', player: '#10', role: 'AA', position: 5 },
    ],
  };
  const defense = defenseByPosition([rally]).defense;
  assert.deepEqual(defense.positions.map(row => [row.position, row.count]), [['V', 1]]);
  const placement = attackPlacement([rally]);
  assert.deepEqual(placement.positions.map(row => [row.key, row.total]), [['V', 1]]);
  assert.deepEqual(placement.opponents.map(row => [row.key, row.pressure]), [['#10', 1]]);
});
