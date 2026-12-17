const assert = require('node:assert/strict');
const { test } = require('node:test');
const seed = require('../data/formationen_5_1.seed.json');
const defaults = require('../data/formationen_5_1.json');
const { k1, k2, validateOverlap } = require('../formationen.js');

const rolesByPosition = roles => Object.fromEntries(Object.entries(roles).map(([role, p]) => [p, role]));

for (const entry of seed.formations) {
  test(`${entry.id}: drei Annahmespieler, legale Ordnung und separater Zuspielweg`, () => {
    const roles = rolesByPosition(entry.role_to_rule_position);
    const formation = k1(roles);
    assert.equal(formation.id, entry.id);
    assert.equal(formation.setterPosition, entry.setter_at_position);
    assert.deepEqual(validateOverlap(formation.preServe), []);
    assert.equal(new Set(formation.receivers).size, 3);
    assert.ok(formation.receivers.includes(entry.role_to_rule_position.AA1));
    assert.ok(formation.receivers.includes(entry.role_to_rule_position.AA2));
    assert.deepEqual(formation.setterRun, [formation.preServe[formation.setterPosition], formation.postServe[formation.setterPosition]]);
    assert.notDeepEqual(...formation.setterRun);
    assert.ok(formation.attackRoutes.every(route => [2, 3, 4].includes(route.position) && route.position !== formation.setterPosition));
    assert.deepEqual(formation, defaults.formations.find(item => item.id === entry.id).coaches_default_without_libero);

    const backRowMiddle = entry.role_to_rule_position[entry.libero_candidate_back_row_mb[0]];
    const withLibero = k1(roles, backRowMiddle);
    assert.ok(withLibero.receivers.includes(backRowMiddle));
    assert.deepEqual(validateOverlap(withLibero.preServe), []);
    assert.notDeepEqual(withLibero.postServe[backRowMiddle], formation.postServe[backRowMiddle]);
    assert.deepEqual(k1(roles, 4), formation);
  });
}

test('Overlap erkennt Vorder-/Hinter- und Links-/Rechtsfehler sowie ungültige Koordinaten', () => {
  const roles = rolesByPosition(seed.formations[0].role_to_rule_position);
  const { preServe } = k1(roles);
  assert.equal(validateOverlap({}).length, 1);
  assert.equal(validateOverlap({ ...preServe, 4: { x: 1.1, y: 0.1 } }).length, 1);
  const invalid = { ...preServe, 4: { x: 0.95, y: 0.95 } };
  assert.ok(validateOverlap(invalid).some(message => message.startsWith('Links/rechts')));
  assert.ok(validateOverlap(invalid).some(message => message.startsWith('Vorne/hinten')));
  assert.equal(k1({ 1: 'AA' }), null);
  assert.equal(k1({ 1: 'Z', 2: 'Z' }), null);
});

test('Freie Satzrollen bleiben in legaler Ordnung und mit eigenständigen Zielpositionen', () => {
  const formation = k1({ 1: 'D', 2: 'AA1', 3: 'MB1', 4: 'AA2', 5: 'Z', 6: 'MB2' }, 6);
  assert.deepEqual(validateOverlap(formation.preServe), []);
  assert.deepEqual(formation.receivers, [2, 4, 6]);
  assert.equal(formation.id, 'LAEUFER_V');
  assert.notDeepEqual(formation.postServe[2], formation.postServe[4]);
  assert.equal(k1({ 1: 'Z' }).receivers.length, 2);
});

test('K2: vier Trainerstaffelungen mit Seed-Blockzuordnungen und unabhängigen Koordinaten', () => {
  for (const entry of seed.k2_defense_templates) {
    const lane = entry.id === 'OPP_BACK_I' ? 'I' : entry.id.slice(4);
    const formation = k2(lane);
    assert.deepEqual(formation.block, entry.block_rule_positions);
    assert.deepEqual(formation.nearCover, entry.near_cover);
    assert.deepEqual([...formation.deepDefense].sort(), [...entry.deep_defense].sort());
    assert.equal(Object.keys(formation.positions).length, 6);
    assert.ok(formation.block.every(p => formation.positions[p].y < 0.2));
    assert.deepEqual(formation, defaults.k2_defense_templates.find(item => item.id === entry.id).coaches_default);
  }
  const independent = k2('IV');
  independent.positions[1].x = 0;
  independent.block.pop();
  assert.notEqual(k2('IV').positions[1].x, 0);
  assert.deepEqual(k2('IV').block, [2, 3]);
  assert.equal(k2('V'), null);
});
