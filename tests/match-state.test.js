const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "app.js"), "utf8");
const storeKey = "evvQuickScoutV2";

function boot(storage = new Map(), confirmation = () => true) {
 const elements = new Map();
 const makeElement = () => ({
  addEventListener() {},
  classList: { add() {}, remove() {}, toggle() {} },
  click() {},
 });
 const element = id => {
  if (!elements.has(id)) elements.set(id, makeElement());
  return elements.get(id);
 };
 let fileInput;
 let correctionButton, penaltyButton;
 const context = {
  document: {
   addEventListener() {},
   getElementById: element,
   querySelectorAll: selector => selector === "[data-f]" ? [correctionButton].filter(Boolean) : selector === "[data-penalty]" ? [penaltyButton].filter(Boolean) : [],
   createElement: tag => tag === "input" ? (fileInput = makeElement()) : makeElement(),
  },
  localStorage: {
   getItem: key => storage.get(key),
   setItem: (key, value) => storage.set(key, value),
  },
  window: { addEventListener() {} },
  confirm: confirmation,
  setTimeout() {},
 };
 vm.runInNewContext(source, context);
 const api = context.window.EVV_QS_TEST;
 return {
  api, element, storage,
  penalty(team) {
   penaltyButton = { dataset: { penalty: team } };
   element("scoreFix").onclick();
   penaltyButton.onclick?.();
  },
  scoreFix(team, delta) {
   correctionButton = { dataset: { f: team + "," + delta } };
   element("scoreFix").onclick();
   correctionButton.onclick?.();
  },
  async loadBackup(data) {
   api.importData();
   fileInput.files = [{ size: 100, text: async () => JSON.stringify(data) }];
   await fileInput.onchange();
  },
 };
}

function score(api) {
 const { e, o, rot, oppRot, serving } = api.state();
 return [e, o, rot, oppRot, serving];
}

test("Nur das annehmende Siegerteam rotiert, auch über R6/R1 und nach Undo", () => {
 const { api } = boot();
 api.begin(true, 5);
 api.commit("EVV");
 assert.deepEqual(score(api), [1, 0, 5, 1, true]);
 api.commit("Gegner");
 assert.deepEqual(score(api), [1, 1, 5, 2, false]);
 api.commit("Gegner");
 assert.deepEqual(score(api), [1, 2, 5, 2, false]);
 api.commit("EVV");
 assert.deepEqual(score(api), [2, 2, 6, 2, true]);
 api.commit("Gegner");
 api.commit("EVV");
 assert.deepEqual(score(api), [3, 3, 1, 3, true]);
 api.undoLast();
 assert.deepEqual(score(api), [2, 3, 6, 3, false]);
 api.undoLast();
 assert.deepEqual(score(api), [2, 2, 6, 2, true]);
});

test("Rally und Zielmarkierung werden gemeinsam rückgängig gemacht", () => {
 const { api, element } = boot();
 api.commit("EVV", {}, { x: 0.5 });
 assert.equal(api.state().marks.length, 0);
 api.begin(true);
 api.commit("EVV", { targetZone: 5 }, { x: 0.5, y: 0.5, set: 1 });
 assert.equal(api.state().marks.length, 1);
 assert.equal(api.state().rallies[0].targetZone, 5);
 element("undo").onclick();
 assert.equal(api.state().marks.length, 0);
 assert.equal(api.state().rallies.length, 0);
 assert.equal(api.state().e, 0);
});

test("Punktkorrektur erhält beide Rotationen, Aufschlag und Statistik", () => {
 const { api, scoreFix, element } = boot();
 scoreFix("e", 1);
 assert.equal(api.state().e, 0);
 api.begin(false);
 scoreFix("o", -1);
 assert.equal(api.state().rallyUndo.length, 0);
 api.commit("EVV");
 scoreFix("o", 1);
 assert.deepEqual(score(api), [1, 1, 2, 1, true]);
 assert.equal(api.state().rallies.length, 1);
 assert.equal(api.state().events[0].type, "scoreCorrection");
 element("undo").onclick();
 assert.deepEqual(score(api), [1, 0, 2, 1, true]);
 assert.equal(api.state().events.length, 0);
 element("undo").onclick();
 assert.deepEqual(score(api), [0, 0, 1, 1, false]);
});

test("Rally-Undo überspringt keine später protokollierte Auszeit", () => {
 const { api, element } = boot();
 api.begin(true);
 api.commit("EVV");
 element("timeout").onclick();
 element("toEVV").onclick();
 api.undoLast();
 assert.equal(api.state().e, 1);
 assert.equal(api.state().rallies.length, 1);
 assert.equal(api.timeoutCount("EVV"), 1);
});

test("Punktkorrektur kann einen Satzabschluss öffnen und wiederherstellen", () => {
 const { api, scoreFix } = boot();
 api.begin(true);
 for (let n = 0; n < 25; n++) api.commit("EVV");
 assert.equal(api.state().setEnded, true);
 scoreFix("e", 1);
 assert.equal(api.state().e, 25);
 scoreFix("e", -1);
 assert.equal(api.state().setEnded, false);
 api.undoLast();
 assert.equal(api.state().setEnded, true);
});

test("Reload migriert 7.19.0-Undo und hält Gegnernummern an der aktuellen Position", () => {
 const previous = boot();
 previous.api.begin(true);
 const match = previous.api.state();
 delete match.oppRot;
 match.e = 0;
 match.o = 1;
 match.serving = false;
 match.rallies.push({ winner: "Gegner", before: "0:0", after: "0:1", set: 1, servingBefore: true });
 match.rallyUndo.push({
  e: 0, o: 0, rot: 1, serving: true, rallies: [], marks: [], events: [],
  liberoOnCourt: "amar", liberoReplacedId: "dirk", liberoActive: true,
 });
 match.coachNotes = { S1: { text: "Nach dem Ballwechsel erfasst" } };
 const storage = new Map([["evvQuickScoutV77", JSON.stringify({
  st: match,
  opponent: { name: "Gast", libero: "#12", positionNumbers: { 1: "7" } },
 })]]);
 const { api } = boot(storage);
 assert.equal(api.state().oppRot, 1);
 assert.equal(JSON.parse(storage.get(storeKey)).opponent.positionNumbers[1], "7");
 assert.equal(api.state().rallyUndo[0].rallies, undefined);
 api.undoLast();
 assert.deepEqual(score(api), [0, 0, 1, 6, true]);
 assert.equal(api.state().coachNotes.S1.text, "Nach dem Ballwechsel erfasst");
 assert.equal(api.state().liberoActive, true);
 assert.equal(api.state().liberoReplacedId, "dirk");
});

test("Ungültiges Backup löscht weder laufenden Stand noch gespeicherte Daten", async () => {
 const app = boot();
 app.api.begin(true);
 app.api.commit("EVV");
 const saved = app.storage.get(storeKey);
 const invalid = app.api.state();
 invalid.lineup[1] = invalid.lineup[0];
 await app.loadBackup({ schema: "EVV-QuickScout-1", match: invalid, opponent: { name: "Gast" } });
 assert.equal(app.api.state().e, 1);
 const invalidRally = app.api.state();
 invalidRally.rallies[0].chain = { unexpected: true };
 await app.loadBackup({ schema: "EVV-QuickScout-1", match: invalidRally, opponent: { name: "Gast" } });
 assert.equal(app.api.state().rallies[0].chain, undefined);
 assert.equal(app.storage.get(storeKey), saved);
});

test("Nicht lesbarer lokaler Stand bleibt bis zum bestätigten Neustart erhalten", () => {
 const raw = "{broken";
 const storage = new Map([[storeKey, raw]]);
 const { api, element } = boot(storage);
 assert.equal(storage.get(storeKey), raw);
 api.start(true);
 element("nmCancel").onclick();
 assert.equal(api.state().started, false);
 assert.equal(storage.get(storeKey), raw);
 api.start(true);
 element("nmConfirm").onclick();
 assert.doesNotThrow(() => JSON.parse(storage.get(storeKey)));
});

test("Backup und Reload erhalten kompakte Undo-Einträge samt Punktkorrektur", async () => {
 const original = boot();
 original.api.begin(true);
 original.api.commit("Gegner");
 original.scoreFix("e", 1);
 const stored = JSON.parse(original.storage.get(storeKey));
 const copy = boot();
 await copy.loadBackup({ schema: "EVV-QuickScout-2", match: stored.st, opponent: stored.opponent });
 const reloaded = boot(copy.storage);
 assert.deepEqual(score(reloaded.api), [1, 1, 1, 2, false]);
 reloaded.api.undoLast();
 assert.deepEqual(score(reloaded.api), [0, 1, 1, 2, false]);
 reloaded.api.undoLast();
 assert.deepEqual(score(reloaded.api), [0, 0, 1, 1, true]);
});

test("Strafpunkt bei eigenem Aufschlag entscheidet den Satz und lässt sich nach Reload zurücknehmen", () => {
 const { api, storage, penalty } = boot();
 api.begin(true, 6);
 for (let n = 0; n < 24; n++) api.commit("EVV");
 penalty("EVV");
 penalty("Gegner");
 assert.deepEqual(score(api), [25, 0, 6, 1, true]);
 assert.equal(api.state().setEnded, true);
 assert.equal(api.state().rallies.length, 24);
 const loaded = boot(storage);
 loaded.api.undoLast();
 assert.equal(loaded.api.state().setEnded, false);
 assert.deepEqual(score(loaded.api), [24, 0, 6, 1, true]);
 assert.equal(loaded.api.state().events.length, 0);
});

test("Teamformat speichert beide Aufstellungen genau einmal und schützt vor widersprüchlichen Importen", async () => {
 const app = boot();
 app.api.begin(false, 5);
 app.api.applyLiberoReplacement("amar", "dirk");
 app.api.commit("EVV");
 const original = app.storage.get(storeKey);
 const { st, opponent } = JSON.parse(original);
 for (const key of ["rot", "oppRot", "subPairs", "lineup", "opponentTeam", "liberoActive"]) {
  assert.equal(Object.hasOwn(st, key), false);
 }
 for (const team of Object.values(st.teams)) {
  assert.equal(team.start.length, 6);
  assert.equal(new Set(team.lineup).size, 6);
  for (const id of team.lineup) assert.equal(team.players[id].id, id);
 }
 assert.equal(st.teams.EVV.startRotation, 5);
 assert.equal(st.teams.EVV.rotation, 6);
 assert.deepEqual(st.teams.EVV.players.david.allowedRoles, ["AA", "Z"]);
 assert.equal(st.teams.EVV.replacement.replaced, "dirk");
 for (const corrupt of [
  m => { m.lineup = m.teams.EVV.lineup; },
  m => { m.teams.EVV.unavailable = ["amar"]; },
  m => { m.teams.EVV.replacement.replaced = "jens"; },
  m => { m.teams.Gegner.unavailable = ["unknown"]; },
  m => { delete m.teams.EVV.players.johann; },
  m => { m.teams.Gegner.rotation = 7; },
 ]) {
  const match = structuredClone(st);
  match.e = 11;
  corrupt(match);
  await app.loadBackup({ schema: "EVV-QuickScout-2", match, opponent });
  assert.equal(app.api.state().e, 1);
  assert.equal(app.storage.get(storeKey), original);
 }
});
