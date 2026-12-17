const assert = require('node:assert/strict');
const { test } = require('node:test');
const seed = require('../data/formationen_5_1.seed.json');

const rotatePosition = (position, steps) => (position - 1 - steps + 6) % 6 + 1;

test('Seed: sechs Läufer entsprechen P1 bis P6 des Zuspielers', () => {
  const base = seed.formations.find(formation => formation.id === 'LAEUFER_I').role_to_rule_position;
  const labels = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  assert.equal(seed.formations.length, labels.length);
  for (const [index, label] of labels.entries()) {
    const formation = seed.formations.find(entry => entry.id === `LAEUFER_${label}`);
    assert.ok(formation, label);
    assert.equal(formation.setter_at_position, index + 1);
    assert.equal(formation.role_to_rule_position.Z, index + 1);
    for (const [role, position] of Object.entries(base)) {
      assert.equal(formation.role_to_rule_position[role], rotatePosition(position, formation.rotation_steps_from_setter_P1), `${label} ${role}`);
    }
  }
});

test('Seed: konservative Vor-Aufschlag-Koordinaten erfüllen die Reihenfolge', () => {
  for (const { id, role_to_rule_position: positions, pre_serve_safe_baseline: baseline } of seed.formations) {
    const at = Object.fromEntries(Object.entries(positions).map(([role, position]) => [position, baseline[role]]));
    for (const { x, y } of Object.values(at)) assert.ok(x > 0 && x < 1 && y > 0 && y < 1, id);
    assert.ok(at[4].x < at[3].x && at[3].x < at[2].x, id);
    assert.ok(at[5].x < at[6].x && at[6].x < at[1].x, id);
    assert.ok(at[4].y < at[5].y && at[3].y < at[6].y && at[2].y < at[1].y, id);
  }
});
