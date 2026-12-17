const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync(__dirname + "/app.js", "utf8");

function boot(storage = new Map()) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        value: "",
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {},
      });
    }
    return elements.get(id);
  };
  const ctx = {
    window: { addEventListener() {} },
    document: {
      getElementById: element,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    localStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    },
    setTimeout() {},
  };
  vm.runInNewContext(app, ctx);
  return { api: ctx.window.EVV_QS_TEST, element };
}

function sixPositions(api) {
  const ids = api.rotationMatrix().map(slot => slot.player);
  assert.ok(ids.every(Boolean));
  assert.equal(new Set(ids).size, 6);
}

function arrangeStart(api, element, libero, replaced) {
  const { lineup, roles } = api.fresh();
  lineup.forEach((id, i) => {
    element("ssP" + i).value = id;
    element("ssR" + i).value = roles[id];
  });
  element("evvLiberoSlot1").value = "amar";
  element("evvLiberoSlot2").value = "alex";
  element("evvLiberoOnCourt").value = libero;
  element("evvLiberoReplaces").value = replaced;
  element("startRotation").value = "R5";
}

const storage = new Map();
const { api, element } = boot(storage);
arrangeStart(api, element, "", "");
api.start(false);
assert.equal(api.state().liberoActive, false);
assert.equal(api.receivers().length, 5);
assert.ok(api.receivers().includes("jens"), "Diagonal bleibt auswählbar");
assert.ok(!api.receivers().includes("johann"), "Standard hält Zuspieler frei");
assert.equal(api.state().events.length, 0);
assert.equal(api.liberoCandidates()[0], "dirk", "Hinterfeld-MB zuerst anbieten");
assert.equal(api.applyLiberoReplacement("amar", "janik"), false, "Vorderreihen-MB ablehnen");

api.liberoPlanner();
element("lpLib").value = "amar";
element("lpMB").value = "dirk";
element("lpSave").onclick();
assert.equal(api.state().liberoActive, true);
assert.equal(api.receivers()[0], "amar");
assert.equal(api.receivers().length, 5);
assert.ok(!api.receivers().includes("dirk"), "Ersetzter Mittelblocker steht nicht in der Annahme");
assert.equal(api.courtPos("amar"), 6);
sixPositions(api);
assert.equal(api.applyLiberoReplacement("alex", "dirk"), false, "Rallye-Abstand prüfen");

api.commit("Gegner");
assert.equal(api.state().rot, 5);
assert.equal(api.applyLiberoReplacement("alex", "arthur"), false, "nicht den Ersatzpartner wechseln");
assert.equal(api.applyLiberoReplacement("alex", "dirk"), true);
assert.equal(api.state().events.at(-1).previousLibero, "amar");
api.commit("EVV");
assert.equal(api.state().rot, 6);
assert.equal(api.courtPos("alex"), 5);
api.commit("Gegner");
api.commit("EVV");
let state = api.state();
assert.equal(state.rot, 1);
assert.equal(state.liberoPendingReturn, true);
assert.equal(state.liberoActive, false);
assert.equal(state.events.length, 2, "Rotation erzeugt kein unbeobachtetes Libero-Ereignis");
assert.equal(api.currentServerId(), "janik", "P1 schlägt selbst auf");
assert.equal(api.applyLiberoReplacement("alex", "janik"), false);
api.commit("Gegner");
assert.equal(api.state().rallies.length, state.rallies.length, "fällige Rückkehr vor nächster Rallye erfassen");
sixPositions(api);
api.undoLast();
assert.equal(api.state().rot, 6);
assert.equal(api.state().liberoActive, true);
assert.equal(api.state().liberoPendingReturn, false);

api.commit("EVV");
const reloaded = boot(storage).api;
assert.equal(reloaded.state().liberoPendingReturn, true);
assert.equal(reloaded.state().events.length, 2);
assert.equal(reloaded.applyLiberoReplacement("", ""), true);
assert.equal(reloaded.state().events.at(-1).action, "return");
assert.equal(reloaded.applyLiberoReplacement("amar", "arthur"), false);
reloaded.commit("Gegner");
assert.equal(reloaded.liberoCandidates()[0], "janik");
assert.equal(reloaded.applyLiberoReplacement("amar", "janik"), true);
assert.equal(reloaded.courtPos("amar"), 1);
sixPositions(reloaded);

const cycle = boot().api;
cycle.begin(false, 5);
const rotations = [5, 6, 1, 2, 3, 4];
const middles = ["dirk", "dirk", "janik", "janik", "janik", "dirk"];
rotations.forEach((rotation, i) => {
  assert.equal(cycle.state().rot, rotation);
  assert.equal(cycle.liberoCandidates()[0], middles[i]);
  sixPositions(cycle);
  cycle.commit("EVV");
  cycle.commit("Gegner");
});
assert.equal(cycle.state().rot, 5);
assert.equal(cycle.state().events.length, 0);

const noServe = boot();
arrangeStart(noServe.api, noServe.element, "amar", "johann");
noServe.api.start(true);
assert.equal(noServe.api.state().started, false, "Aufschlagstart mit Libero auf P1 ablehnen");
noServe.api.start(false);
assert.equal(noServe.api.state().liberoActive, true, "Gegneraufschlag mit Libero auf P1 möglich");
assert.equal(noServe.api.state().events[0].action, "enter");

const legacyReception = boot();
arrangeStart(legacyReception.api, legacyReception.element, "amar", "dirk");
legacyReception.api.start(false);
const receptionState = legacyReception.api.state();
const oldPlan = ["dirk", "michael", "jens", "arthur"];
legacyReception.api.setLineup(receptionState.lineup, receptionState.roles, receptionState.rot, { receivePlans: { 5: oldPlan } });
assert.deepEqual([...legacyReception.api.receivers()], ["amar", "michael", "jens", "arthur", "janik"]);
assert.deepEqual([...legacyReception.api.state().receivePlans[5]], oldPlan, "Alten Plan erst beim expliziten Speichern ändern");
legacyReception.api.action("rec|dirk|A0");
assert.equal(legacyReception.api.state().rallies.length, 0, "Ersetzten Spieler beim Erfassen abweisen");
legacyReception.api.action("rec|jens|A0");
assert.equal(legacyReception.api.state().rallies.at(-1).receiver, "jens");

console.log("PASS EVV: 6 Rotationen, Libero-Kandidaten, Ersetzungen, Abstand, Undo, Reload");
