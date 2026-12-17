const assert = require("node:assert/strict");
const { test } = require("node:test");
const { boot } = require("./team-vm.cjs");

const lineup = ["johann", "dirk", "michael", "jonas", "janik", "arthur"];
const roles = ["Z", "MB2", "AA1", "D", "MB1", "AA2"];

function beginAutomatic({ secondLibero = "", serving = false } = {}) {
 const match = boot();
 lineup.forEach((id, i) => {
  match.field("ssP" + i).value = id;
  match.field("ssR" + i).value = roles[i];
 });
 match.field("startRotation").value = "R1";
 match.field("ssAutoLibero").checked = true;
 match.field("evvLiberoSlot1").value = "amar";
 match.field("evvLiberoSlot2").value = secondLibero;
 match.field("oppName").value = "Schmidt";
 ["oppSetter", "oppLibero1", "oppLibero2", "oppR1", "oppR2", "oppR3", "oppR4"].forEach(id => {
  match.field(id).value = "";
 });
 Object.assign(match.field("ssOppNumber0"), { tagName: "INPUT", value: "8" });
 match.api.start(serving);
 return match;
}

test("Ein-Libero-Automatik: Einsatz, Sideout, Aufschlagverlust, Reload und zwei Undo", () => {
 const source = beginAutomatic();
 const { api } = source;
 const position = (app, pos) => app.rotationMatrix().find(slot => slot.position === pos).player;
 const score = app => `${app.state().e}:${app.state().o}`;

 assert.equal(score(api), "0:0");
 assert.equal(api.state().liberoReplacedId, "janik");
 assert.equal(position(api, 5), "amar");
 assert.equal(position(api, 2), "dirk");
 assert.deepEqual(new Set(api.receivers()), new Set(["amar", "michael", "arthur", "jonas", "dirk"]));

 api.action("opponentServeError|OUT");
 assert.equal(score(api), "1:0");
 assert.equal(api.state().serving, true);
 assert.equal(api.state().liberoActive, false);
 assert.equal(api.state().liberoPendingReturn, false);
 assert.equal(position(api, 4), "janik");
 assert.equal(api.currentServerId(), "dirk");
 assert.equal(api.state().events.at(-1).automatic, "rally");
 assert.equal(api.state().events.at(-1).action, "return");
 assert.equal(api.state().rallies[0].chain[0].player, "#8");

 api.action("quick|Gegner");
 assert.equal(score(api), "1:1");
 assert.equal(api.state().serving, false);
 assert.equal(api.state().rot, 2);
 assert.equal(api.state().oppRot, 2);
 assert.equal(api.state().liberoReplacedId, "dirk");
 assert.equal(position(api, 1), "amar");
 assert.equal(api.state().events.at(-1).action, "enter");

 const { api: restored } = boot(source.storage);
 assert.equal(position(restored, 1), "amar");
 restored.undoLast();
 assert.equal(score(restored), "1:0");
 assert.equal(restored.state().oppRot, 1);
 assert.equal(restored.currentServerId(), "dirk");
 assert.equal(restored.state().liberoActive, false);
 restored.undoLast();
 assert.equal(score(restored), "0:0");
 assert.equal(restored.state().serving, false);
 assert.equal(restored.state().events.length, 1);
 assert.equal(position(restored, 5), "amar");
 assert.equal(restored.state().liberoReplacedId, "janik");
});

test("Zwei verfügbare gemeldete Liberos bleiben manuell auswählbar", () => {
 const { api } = beginAutomatic({ secondLibero: "alex" });
 assert.deepEqual([...api.state().liberoIds], ["amar", "alex"]);
 assert.equal(api.state().liberoActive, false);
 assert.equal(api.applyLiberoReplacement("alex", "janik"), true);
 assert.equal(api.state().liberoOnCourt, "alex");
});

test("Ein älterer Spielstand mit einem Libero wechselt beim Reload nicht in die Automatik", () => {
 const match = beginAutomatic();
 const saved = JSON.parse(match.stored());
 delete saved.st.evvLiberoAuto;
 match.storage.set("evvQuickScoutV2", JSON.stringify(saved));
 const { api } = boot(match.storage);
 assert.equal(api.state().evvLiberoAuto, false);
 assert.equal(api.state().liberoReplacedId, "janik");
 api.action("opponentServeError|OUT");
 assert.equal(api.state().liberoPendingReturn, true);
 assert.equal(api.state().events.length, 1);
});

test("K1 zeigt zuerst die Spieler und erfasst erst eine gewählte Annahmequalität", () => {
 const { api, field } = beginAutomatic();
 const flow = field("flow").innerHTML;
 assert.match(flow, /pickReception\|jonas/);
 assert.match(flow, /pickReception\|amar/);
 assert.doesNotMatch(flow, /pickReception\|janik/);
 api.action("pickReception|jonas");
 assert.equal(api.getDraft().step, "evvReceptionGrade");
 api.action("rec|amar|A0");
 assert.equal(api.state().rallies.length, 0);
 api.action("rec|jonas|A0");
 assert.equal(api.state().rallies[0].receiver, "jonas");
 assert.equal(api.state().rallies[0].reception, "A0");
});
