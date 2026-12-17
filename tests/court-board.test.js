const assert = require("node:assert/strict");
const test = require("node:test");
const { normalizeDrawing } = require("../court-board.js");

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
