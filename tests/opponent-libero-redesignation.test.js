const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "app.js"), "utf8");

function boot(storage = new Map()) {
 const elements = new Map();
 function element(id) {
  if (!elements.has(id)) elements.set(id, {
   value: "", addEventListener() {}, parentElement: { appendChild() {} },
   classList: { add() {}, remove() {}, toggle() {} },
  });
  return elements.get(id);
 }
 const context = {
  window: { addEventListener() {} }, setTimeout() {},
  document: {
   getElementById: element, querySelectorAll: () => [], addEventListener() {}, createElement: element,
  },
  localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
 };
 vm.runInNewContext(source, context);
 const api = context.window.EVV_QS_TEST;
 if (!api.state().started) {
  const { lineup, roles } = api.fresh();
  lineup.forEach((id, i) => {
   element("ssP" + i).value = id;
   element("ssR" + i).value = roles[id];
  });
  element("oppLibero1").value = "91";
  api.start(true);
 }
 function open() {
  api.action("opponentLibero");
  return element("modalBox").innerHTML;
 }
 function click(id) {
  assert.ok(element("modalBox").innerHTML.includes('id="' + id + '"'), id);
  element(id).onclick();
 }
 return { api, click, element, open, reload: () => boot(storage) };
}

test("Unbekannter Gegner übernimmt beim akuten Ausfall des einzigen Liberos dessen Position", () => {
 const { api, click, element, open, reload } = boot();
 assert.doesNotMatch(open(), /oppLNewRedesignate/);
 element("oppLId").value = "opp-7";
 element("oppLPos").value = "5";
 click("oppLEnter");
 assert.match(open(), /oppLNewRedesignate/);
 const prior = api.state();
 element("oppLNewNumber").value = "57";
 click("oppLNewRedesignate");
 assert.deepEqual(api.state(), prior);

 element("oppLNewConfirmed").checked = true;
 for (const invalid of ["", "12a", "123456", "091", "91"]) {
  element("oppLNewNumber").value = invalid;
  click("oppLNewRedesignate");
  assert.deepEqual(api.state(), prior);
 }
 element("oppLNewNumber").value = "57";
 click("oppLNewRedesignate");
 const { opponentTeam, events, unavailableLiberos } = api.state();
 const entry = events.at(-1), id = entry.redesignatedLibero;
 assert.equal(entry.number, "57");
 assert.equal(entry.replaced, prior.opponentTeam.replacement.replaced);
 assert.equal(opponentTeam.replacement.libero, id);
 assert.equal(opponentTeam.players[id].number, "57");
 assert.equal(opponentTeam.subCount, 0);
 assert.equal(unavailableLiberos.Gegner.join(), "opp-7");
 const restored = reload().api;
 assert.equal(restored.state().opponentTeam.replacement.libero, id);
 restored.undoLast();
 const undone = restored.state();
 assert.equal(undone.opponentTeam.replacement.libero, "opp-7");
 assert.equal(undone.opponentTeam.players[id], undefined);
 assert.equal(undone.opponentTeam.nextId, opponentTeam.nextId);
 assert.equal(undone.unavailableLiberos.Gegner.length, 0);
});

test("Unbekannter Ersatz nach Bankausfall wird ohne Feldeintritt benannt", () => {
 const { api, click, element, open, reload } = boot();
 open();
 element("oppLBenchLibero").value = "opp-7";
 click("oppLMarkUnavailable");
 const lineup = api.state().opponentTeam.lineup;
 assert.match(open(), /oppLNewRedesignate/);
 element("oppLNewConfirmed").checked = true;
 element("oppLNewNumber").value = "58";
 click("oppLNewRedesignate");
 const { opponentTeam, events } = api.state(), entry = events.at(-1);
 assert.equal(entry.type, "liberoRedesignation");
 assert.equal(opponentTeam.players[entry.redesignatedLibero].number, "58");
 assert.equal(opponentTeam.replacement, null);
 assert.deepEqual(opponentTeam.lineup, lineup);
 assert.equal(opponentTeam.subCount, 0);
 assert.doesNotMatch(open(), /oppLNewRedesignate/);
 const restored = reload().api;
 assert.equal(restored.state().opponentTeam.players[entry.redesignatedLibero].number, "58");
 restored.undoLast();
 assert.equal(restored.state().opponentTeam.players[entry.redesignatedLibero], undefined);
 assert.equal(restored.state().unavailableLiberos.Gegner.join(), "opp-7");
});
