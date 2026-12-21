// dev.14a: Rollenableitung der Gegner-Aufstellungskarte (Zuspieler antippen → alle Rollen) und Abwehrpositionen daraus.
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../scouting-analysis.js');

// Erwartung je Zuspielerposition, Index 0 = P1 (Aufschlagreihenfolge). 5-1: Z → AA → MB → D → AA → MB.
const EXPECTED_51 = {
  1: ['Z', 'AA', 'MB', 'D', 'AA', 'MB'],
  2: ['MB', 'Z', 'AA', 'MB', 'D', 'AA'],
  3: ['AA', 'MB', 'Z', 'AA', 'MB', 'D'],
  4: ['D', 'AA', 'MB', 'Z', 'AA', 'MB'],
  5: ['MB', 'D', 'AA', 'MB', 'Z', 'AA'],
  6: ['AA', 'MB', 'D', 'AA', 'MB', 'Z'],
};

test('5-1: Rollen für alle sechs Zuspielerpositionen', () => {
  for (const [position, roles] of Object.entries(EXPECTED_51)) {
    const setter = Number(position);
    const derived = api.rolesFromSetter(setter);
    assert.deepEqual(derived, roles, `Zuspieler P${setter}`);
    // Fachliche Leitplanken: Diagonal gegenüber dem Zuspieler, Außen folgt dem Zuspieler, Mitte folgt dem Außen,
    // Außen und Mitte jeweils gegenüber.
    const at = offset => derived[(setter - 1 + offset) % 6];
    assert.equal(at(3), 'D', 'Diagonal gegenüber');
    assert.equal(at(1), 'AA', 'Außen nach dem Zuspieler');
    assert.equal(at(2), 'MB', 'Mitte nach dem Außen');
    assert.equal(at(4), 'AA');
    assert.equal(at(5), 'MB');
    assert.equal(derived.filter(role => role === 'MB').length, 2);
    // Genau ein Außen, eine Mitte und (Zuspieler oder Diagonal) vorne.
    const front = [1, 2, 3].map(index => derived[index]).sort();
    assert.deepEqual(front.filter(role => role === 'AA').length, 1);
    assert.deepEqual(front.filter(role => role === 'MB').length, 1);
    assert.deepEqual(front.filter(role => role === 'Z' || role === 'D').length, 1);
    assert.deepEqual(api.setterFromRoles(derived), { position: setter, system: '5-1', derived: true });
  }
});

test('4-2: zwei Zuspieler gegenüber, je einer vorne', () => {
  for (let setter = 1; setter <= 6; setter++) {
    const derived = api.rolesFromSetter(setter, '4-2');
    assert.equal(derived[setter - 1], 'Z');
    assert.equal(derived[(setter + 2) % 6], 'Z', 'zweiter Zuspieler gegenüber');
    assert.equal([1, 2, 3].filter(index => derived[index] === 'Z').length, 1, 'genau ein Zuspieler vorne');
    assert.deepEqual(derived.slice().sort(), ['AA', 'AA', 'MB', 'MB', 'Z', 'Z']);
    const found = api.setterFromRoles(derived);
    assert.equal(found.system, '4-2');
    assert.equal(found.derived, true);
    // Beide Zuspieler führen zur selben Ableitung.
    assert.deepEqual(api.rolesFromSetter(found.position, '4-2'), derived);
  }
});

test('Ungültige Eingaben und angepasste Rollen', () => {
  assert.equal(api.rolesFromSetter(0), null);
  assert.equal(api.rolesFromSetter(7), null);
  assert.equal(api.rolesFromSetter(2, '6-0'), null);
  assert.equal(api.setterFromRoles(['', '', '', '', '', '']), null);
  const custom = ['Z', 'MB', 'AA', 'D', 'MB', 'AA'];
  assert.deepEqual(api.setterFromRoles(custom), { position: 1, system: '5-1', derived: false });
});

test('Abwehrpositionen folgen den abgeleiteten Rollen (Standardzuordnung, alle Zuspielerpositionen)', () => {
  for (let setter = 1; setter <= 6; setter++) {
    const roles = api.rolesFromSetter(setter);
    const players = roles.map((role, index) => ({ id: 'opp-' + (index + 1), role, position: index + 1 }));
    const result = api.defenseAssignment(players);
    // Grundordnung: hinten Z/D → I, AA → VI, MB → V; vorne Z/D → II, MB → III, AA → IV. Jede Position genau einmal.
    assert.deepEqual(result.conflicts, [], `Zuspieler P${setter}`);
    assert.deepEqual(result.empty, []);
    for (const [position, list] of Object.entries(result.slots)) {
      const family = list[0].role;
      const expected = { I: ['Z', 'D'], II: ['Z', 'D'], III: ['MB'], IV: ['AA'], V: ['MB'], VI: ['AA'] }[position];
      assert.ok(expected.includes(family), `${position}: ${family} bei Zuspieler P${setter}`);
    }
  }
  // Libero ersetzt den hinteren MB: steht auf V.
  const roles = api.rolesFromSetter(1);
  const players = roles.map((role, index) => ({ id: 'opp-' + (index + 1), number: String(index + 1), role }));
  const rotated = api.rotationAssignment(players, { libero: { id: 'opp-7', number: '2' } });
  assert.deepEqual(rotated.assignment.slots.V.map(player => player.number), ['2']);
  assert.deepEqual(rotated.assignment.conflicts, []);
});

test('4-2: Abwehrpositionen ohne Doppelbelegung', () => {
  for (let setter = 1; setter <= 6; setter++) {
    const roles = api.rolesFromSetter(setter, '4-2');
    const players = roles.map((role, index) => ({ id: 'opp-' + (index + 1), role, position: index + 1 }));
    const result = api.defenseAssignment(players);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(result.empty, []);
  }
});
