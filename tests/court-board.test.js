const assert = require("node:assert/strict");
const test = require("node:test");
const { defensePlayers, normalizeDrawing } = require("../court-board.js");
const { k2 } = require("../formationen.js");

test("Feldzeichnung übernimmt Koordinaten, erlaubte Pfeiltypen und sichere Spieler-Keys", () => {
  const valid = { id: "route", type: "attack", from: { x: 1.1, y: .8 }, to: { x: .2, y: .2 } };
  const drawing = normalizeDrawing({
    arrows: [valid, { ...valid }, { ...valid, id: "unknown", type: "constructor" }],
    positions: { "EVV:stable": { x: -.2, y: .5 }, bogus: { x: .4, y: .8 } },
  });
  assert.deepEqual(drawing, {
    arrows: [{ ...valid, from: { x: 1, y: .8 } }],
    positions: { "EVV:stable": { x: 0, y: .5 } },
  });
  assert.deepEqual(normalizeDrawing(JSON.parse(JSON.stringify(drawing))), drawing);
});

test("Pfeilgrenze und Mindestlänge beim Einlesen", () => {
  const arrows = Array.from({ length: 100 }, (_, index) => ({
    id: String(index),
    type: "run",
    from: { x: .2, y: .3 },
    to: { x: .8, y: .4 },
  }));
  const invalid = { ...arrows[0], to: arrows[0].from };
  const result = normalizeDrawing({ arrows: [invalid, ...arrows] });
  assert.equal(result.arrows.length, 80);
  assert.deepEqual(result.arrows[0], arrows[0]);
});

test("Abwehrschema bindet VI, V und I an Hinterfeldrollen statt Regelpositionen", () => {
  const players = ["AA2", "D", "AA1", "MB1", "Z", "L"].map((role, index) => ({
    playerId: "p" + (index + 1), position: index + 1, role, libero: role === "L",
    ...(role === "L" ? { replacementRole: "MB2" } : {}),
  }));
  const iv = k2("IV").positions;
  const actual = Object.fromEntries(defensePlayers(players, iv).map(player => [player.defenseSlot, player]));
  assert.equal(actual.VI.playerId, "p1");
  assert.equal(actual.V.playerId, "p6");
  assert.equal(actual.I.playerId, "p5");
  assert.equal(actual.IV.playerId, "p3");
  assert.equal(actual.III.playerId, "p4");
  assert.equal(actual.II.playerId, "p2");
  assert.equal(actual.VI.x, iv[6].x);
  assert.ok(actual.IV.y <= .26);
  assert.equal(players[0].position, 1);
  const returned = players.map(player => player.libero ? {...player,role:"MB2",libero:false,replacementRole:undefined,playerId:"mb"} : player);
  const middle = defensePlayers(returned, iv).find(player => player.defenseSlot === "V");
  assert.equal(middle.playerId, "mb");
  assert.deepEqual([middle.x,middle.y],[actual.V.x,actual.V.y]);
});

test("Die Vorderreihe nutzt Angriffskoordinaten der Ziele II, III und IV ohne Regelplatzänderung", () => {
  const players = ["D", "MB2", "Z", "AA", "MB1", "AA1"].map((role, index) => ({
    playerId: "p" + (index + 1), position: index + 1, role,
  }));
  for (const route of ["IV","III","II","I"]) {
    const pattern = k2(route).positions;
    const actual = Object.fromEntries(defensePlayers(players, pattern).map(player => [player.defenseSlot,player]));
    assert.deepEqual([actual.II.position, actual.II.role, actual.II.x], [3, "Z", pattern[2].x]);
    assert.deepEqual([actual.III.position, actual.III.role, actual.III.x], [2, "MB2", pattern[3].x]);
    assert.deepEqual([actual.IV.position, actual.IV.role, actual.IV.x], [4, "AA", pattern[4].x]);
    assert.equal(new Set(Object.values(actual).map(player => player.playerId)).size, 6);
  }
});

test("Unbekannte Gegnerrollen werden weder ergänzt noch doppelt aufgestellt", () => {
  const players = Array.from({length:6}, (_, index) => ({position:index+1,role:"?",playerId:"opp-"+(index+1)}));
  const result = defensePlayers(players,k2("III").positions);
  assert.equal(result.length,6);
  assert.equal(new Set(result.map(player=>player.playerId)).size,6);
  assert.ok(result.every(player=>player.role==="?"));
  const ambiguous = players.map(player => ({ ...player, role:player.position===4||player.position===2?"AA":player.position===3?"MB/D":"?" }));
  const front = defensePlayers(ambiguous,k2("III").positions).filter(player => [2,3,4].includes(player.position));
  assert.deepEqual(front.map(player=>[player.defenseSlot,player.position,player.role]),[["IV",4,"AA"],["III",3,"MB/D"],["II",2,"AA"]]);
});
