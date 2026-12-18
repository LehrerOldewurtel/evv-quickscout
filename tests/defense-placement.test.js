const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const {
  DEFAULT_DEFENSE_MAP, roleFamily, normalizeDefenseMap, defensePositionFor, zoneToDefensePosition,
  defenseByPosition, attackPlacement, rulePositionFromStart,
} = require('../scouting-analysis.js');

test('Rollen → Abwehrposition: Standard aus PROJEKT.md', () => {
  assert.deepEqual(DEFAULT_DEFENSE_MAP.back, { MB: 'V', L: 'V', AA: 'VI', Z: 'I', D: 'I' });
  assert.deepEqual(['AA1', 'MB2', 'MB/D', 'L', '?', ''].map(roleFamily), ['AA', 'MB', 'MB', 'L', null, null]);
  assert.deepEqual(defensePositionFor('MB1', 5), { position: 'V', assumed: false });
  assert.deepEqual(defensePositionFor('AA2', 6), { position: 'VI', assumed: false });
  assert.deepEqual(defensePositionFor('Z', 1), { position: 'I', assumed: false });
  assert.deepEqual(defensePositionFor('D', 2), { position: 'II', assumed: false }, 'vorne D/Z auf II');
  assert.deepEqual(defensePositionFor('MB', 3), { position: 'III', assumed: false });
  assert.deepEqual(defensePositionFor('AA', 4), { position: 'IV', assumed: false });
  assert.equal(defensePositionFor('AA'), null, 'ohne Regelplatz ist die Reihe offen: nicht raten');
  assert.deepEqual(defensePositionFor('L'), { position: 'V', assumed: false });
  assert.equal(defensePositionFor('?', 5), null);
});

test('Geänderte Zuordnung und Migration fehlender Werte', () => {
  const map = normalizeDefenseMap({ back: { AA: 'V', L: 'VI', MB: 'X' } });
  assert.deepEqual(map.back, { MB: 'V', L: 'VI', AA: 'V', Z: 'I', D: 'I' }, 'ungültiger Wert fällt auf Standard zurück');
  assert.deepEqual(normalizeDefenseMap(undefined), normalizeDefenseMap({}));
  assert.equal(defensePositionFor('AA1', 6, map).position, 'V');
  assert.equal(defensePositionFor('L', 5, map).position, 'VI');
});

test('Umrechnung Rasterzone 1–9 → Feldposition des abwehrenden Teams', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(zoneToDefensePosition), ['IV', 'III', 'II', 'V', 'VI', 'I', 'V', 'VI', 'I']);
  assert.equal(zoneToDefensePosition(0), null);
  assert.equal(zoneToDefensePosition(10), null);
});

test('Änderung mitten im Satz: jede Rallye nutzt ihre gespeicherte Zuordnung', () => {
  const defense = (map, player, quality) => ({
    set: 1, rotation: 1, winner: 'EVV', evvRoles: { felix: 'AA2', amar: 'L' }, ...(map ? { defenseMap: { EVV: map } } : {}),
    chain: [{ side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' }, { side: 'EVV', type: 'Defense', player, quality, position: 6 }],
  });
  const changed = normalizeDefenseMap({ back: { AA: 'V', L: 'VI' } });
  const plan = defenseByPosition([defense(null, 'felix', 'D3'), defense(changed, 'felix', 'D1'), defense(changed, 'amar', 'D2')]);
  const at = position => plan.defense.positions.find(row => row.position === position);
  assert.deepEqual(at('VI').players.map(row => [row.player, row.count]), [['felix', 1], ['amar', 1]]);
  assert.deepEqual(at('V').players.map(row => [row.player, row.count]), [['felix', 1]]);
  assert.deepEqual(at('VI').routes, [{ route: 'IV', count: 2, rated: 2, good: 2, won: 2, decided: 2,
    qualities: at('VI').routes[0].qualities, smallSample: true }]);
});

test('Neue Kontakte mit gespeicherter Abwehrposition haben Vorrang vor der Rolle', () => {
  const plan = defenseByPosition([{ set: 1, rotation: 2, winner: 'Gegner', evvRoles: { jens: 'D' },
    chain: [{ side: 'EVV', type: 'Defense', player: 'jens', quality: 'D0', position: 4, defensePosition: 'IV' }] }]);
  assert.equal(plan.defense.positions[0].position, 'IV');
  assert.equal(plan.defense.assumed, 0);
  assert.deepEqual(plan.rotations[1].positions, [{ position: 'IV', players: ['jens'] }]);
});

test('Angriffsplatzierung: Kill, Druck, zu einfach, Fehler, geblockt und Zielzone', () => {
  const attack = (player, route, result, extra = {}, defense = null, rally = {}) => ({
    set: 1, winner: ['KILL', 'BLOCK_OUT'].includes(result) ? 'EVV' : 'Gegner', ...rally,
    chain: [{ side: 'EVV', type: 'Reception', player: 'felix', quality: 'A3' }, { side: 'EVV', type: 'Set', target: route },
      { side: 'EVV', type: 'Attack', player, route, result, ...extra },
      ...(defense ? [{ side: 'Gegner', type: 'Defense', quality: defense, ...(extra.placementZone ? { defensePosition: zoneToDefensePosition(extra.placementZone), player: '#9', role: 'L' } : {}) }] : [])],
  });
  const rallies = [
    attack('michael', 'IV', 'KILL', {}, null, { targetZone: 5 }),
    attack('michael', 'IV', 'KILL', {}, null, { targetZone: 9 }),
    attack('michael', 'IV', 'CONTINUE', { placementZone: 5 }, 'D3'),
    attack('michael', 'IV', 'CONTINUE', {}, 'D1'),
    attack('michael', 'IV', 'ERROR'),
    attack('janik', 'III', 'BLOCKED'),
    attack('janik', 'III', 'BLOCK_TOUCH', {}, 'D2'),
  ];
  const plan = attackPlacement(rallies);
  assert.deepEqual([plan.total, plan.kill, plan.pressure, plan.easy, plan.error, plan.blocked], [7, 2, 1, 2, 1, 1]);
  const michael = plan.players.find(row => row.key === 'michael');
  assert.deepEqual([michael.kill, michael.easy, michael.pressure, michael.error], [2, 1, 1, 1]);
  assert.deepEqual([plan.target.zone, plan.target.count, plan.target.total, plan.target.kill, plan.target.easy], [5, 2, 3, 1, 1]);
  assert.equal(plan.target.position, 'VI');
  assert.equal(plan.sources[0].key, 'A3');
  assert.deepEqual(plan.opponents.map(row => [row.key, row.easy]), [['#9', 1]]);
  assert.equal(attackPlacement(rallies, { targetZone: 9 }).target.count, 1, 'Zielzone ist einstellbar');
  assert.deepEqual(plan.killZones.find(row => row.route === 'IV').zones.map(zone => zone.zone).sort(), [5, 9]);
});

test('Alte Datenform (dev.6) ohne Regelplatz und Zone wird ohne Fehler ausgewertet', () => {
  const rally = { event: 'Attack', phase: 'K1', set: 1, rotation: 3, winner: 'Gegner', evvRoles: { lion: 'D', johann: 'Z', niklas: 'MB2' },
    chain: [{ side: 'EVV', type: 'Reception', player: 'lion', quality: 'A2' }, { side: 'EVV', type: 'Set', target: 'III', player: 'johann' },
      { side: 'EVV', type: 'Attack', player: 'niklas', route: 'III', result: 'CONTINUE' }, { side: 'EVV', type: 'AttackResult', result: 'CONTINUE' },
      { side: 'Gegner', type: 'Defense', quality: 'D3' }, { side: 'Gegner', type: 'Set', target: 'IV' }, { side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' },
      { side: 'EVV', type: 'Defense', player: 'johann', quality: 'D1' }] };
  // Ohne Startsechs: Position unbekannt, nicht geraten.
  const unknown = defenseByPosition([rally, { event: 'Quick', winner: 'EVV' }]);
  assert.deepEqual([unknown.defense.positions.length, unknown.defense.unknownPosition], [0, 1]);
  // Mit Startsechs (R1, Startplätze P1–P6) über App-Rotation abgeleitet: R3 = zwei Rotationen weiter.
  const starts = { 1: { lineup: ['johann', 'michael', 'janik', 'lion', 'felix', 'niklas'], rotation: 1,
    roles: { johann: 'Z', michael: 'AA1', janik: 'MB1', lion: 'D', felix: 'AA2', niklas: 'MB2' } } };
  assert.equal(rulePositionFromStart(starts[1], 'Z', 3), 5, 'Zuspieler von P1 nach zwei Rotationen auf P5');
  assert.equal(rulePositionFromStart(starts[1], 'D', 3), 2);
  assert.equal(rulePositionFromStart(starts[1], 'L', 3, { johann: 'Z', amar: 'L', michael: 'AA1', janik: 'MB1', lion: 'D', felix: 'AA2' }), 4,
    'Libero übernimmt den Platz des fehlenden MB2');
  const defense = defenseByPosition([rally], { starts });
  assert.equal(defense.defense.positions[0].position, 'I', 'Zuspieler hinten auf P5 → Abwehrposition I');
  assert.equal(defense.defense.assumed, 1, 'abgeleitet, als solches markiert');
  assert.equal(defense.reception.positions[0].position, 'II', 'Diagonal vorne auf P2 → II');
  const placement = attackPlacement([rally]);
  assert.deepEqual([placement.easy, placement.placed, placement.target.total], [1, 0, 0]);

  // Optional: echter Export, falls lokal vorhanden (nicht im Repository).
  const file = process.env.QUICKSCOUT_REAL_EXPORT;
  if (file && existsSync(file)) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const all = [...(data.match.sets || []).flatMap(set => set.rallies || []), ...data.match.rallies];
    const real = attackPlacement(all);
    assert.equal(real.held + real.kill + real.blockOut + real.error + real.blocked + real.open, real.total);
    assert.ok(defenseByPosition(all).defense.count > 0);
  }
});
