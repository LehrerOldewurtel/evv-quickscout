const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "app.js"), "utf8");

function boot(storage = new Map()) {
 const elements = new Map();
 const createElement = () => ({
  value: "", addEventListener() {}, parentElement: { appendChild() {} },
  classList: { add() {}, remove() {}, toggle() {} },
 });
 const field = id => {
  if (!elements.has(id)) elements.set(id, createElement());
  return elements.get(id);
 };
 const penalties = ["EVV", "Gegner"].map(team => ({ dataset: { penalty: team } }));
 const correction = { dataset: { f: "e,1" } };
 const context = {
  window: { addEventListener() {} }, setTimeout() {},
  document: {
   getElementById: field,
   querySelectorAll: selector => selector === "[data-penalty]" ? penalties : selector === "[data-f]" ? [correction] : [],
   addEventListener() {}, createElement,
  },
  localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
 };
 vm.runInNewContext(source, context);
 const api = context.window.EVV_QS_TEST;
 const lineup = prefix => {
  const { lineup, roles } = api.fresh();
  lineup.forEach((id, i) => {
   field(prefix + "P" + i).value = id;
   field(prefix + "R" + i).value = roles[id];
  });
 };
 if (!api.state().started) {
  lineup("ss");
  field("evvLiberoSlot1").value = "amar";
  field("evvLiberoSlot2").value = "alex";
  field("oppLibero1").value = "91";
  field("oppLibero2").value = "92";
  api.start(true);
 }
 const click = id => field(id).onclick();
 function choose(id) {
  api.action(id.startsWith("oppL") ? "opponentLibero" : "liberoPlanner");
  assert.ok(field("modalBox").innerHTML.includes('id="' + id + '"'), id);
  click(id);
 }
 function awardPenalty(team) {
  click("scoreFix");
  penalties.find(button => button.dataset.penalty === team).onclick();
 }
 function correctScore() {
  click("scoreFix");
  correction.onclick();
 }
 return { api, field, click, choose, lineup, awardPenalty, correctScore, reload: () => boot(storage) };
}

test("EVV: Nur bei Spielunfähigkeit sofort L2 für denselben Partner, Undo nach Reload", () => {
 const { api, choose, reload } = boot();
 assert.equal(api.applyLiberoReplacement("amar", "dirk", true), false);
 assert.equal(api.applyLiberoReplacement("amar", "dirk"), true);
 assert.equal(api.applyLiberoReplacement("alex", "dirk"), false);
 assert.equal(api.applyLiberoReplacement("alex", "arthur", true), false);
 choose("lpInjurySwitch");
 const { unavailableLiberos, events, liberoOnCourt, liberoReplacedId, subCount } = api.state();
 assert.deepEqual([...unavailableLiberos.EVV], ["amar"]);
 assert.equal(liberoOnCourt, "alex");
 assert.equal(liberoReplacedId, "dirk");
 assert.equal(events.at(-1).unavailableLibero, "amar");
 assert.equal(events.at(-1).action, "switch");
 assert.equal(subCount, 0);
 assert.equal(new Set(api.rotationMatrix().map(slot => slot.player)).size, 6);
 assert.equal(api.applyLiberoReplacement("", ""), false);
 const restored = reload().api;
 assert.equal(restored.state().liberoOnCourt, "alex");
 restored.undoLast();
 assert.equal(restored.state().liberoOnCourt, "amar");
 assert.equal(restored.state().unavailableLiberos.EVV.length, 0);
 restored.undoLast();
 assert.equal(restored.state().liberoActive, false);
 assert.equal(restored.state().events.length, 0);
});

test("Gegner: beide Liberos fallen nacheinander aus, Undo stellt nur den letzten wieder her", () => {
 const { api, field, choose, reload } = boot();
 field("oppLId").value = "opp-7";
 field("oppLPos").value = "5";
 choose("oppLEnter");
 choose("oppLReturn");
 assert.equal(api.state().opponentTeam.replacement.libero, "opp-7");
 choose("oppLInjurySwitch");
 assert.equal(api.state().opponentTeam.replacement.libero, "opp-8");
 assert.equal(api.state().opponentTeam.replacement.replaced, "opp-5");
 choose("oppLInjuryReturn");
 assert.equal(api.state().opponentTeam.replacement, null);
 assert.equal(api.state().opponentTeam.subCount, 0);
 assert.deepEqual([...api.state().unavailableLiberos.Gegner], ["opp-7", "opp-8"]);
 api.action("opponentLibero");
 assert.match(field("modalBox").innerHTML, /#92 spielunfähig/);
 assert.doesNotMatch(field("modalBox").innerHTML, /oppLEnter|oppLInjurySwitch/);
 const restored = reload().api;
 restored.undoLast();
 assert.deepEqual([...restored.state().unavailableLiberos.Gegner], ["opp-7"]);
 assert.equal(restored.state().opponentTeam.replacement.libero, "opp-8");
 restored.undoLast();
 assert.equal(restored.state().opponentTeam.replacement.libero, "opp-7");
 assert.equal(restored.state().unavailableLiberos.Gegner.length, 0);
});

test("Feldspieler sofort zurück, Ausfall bleibt für beide Teams über Satzwechsel und Reload erhalten", () => {
 const { api, choose, field, click, lineup, reload } = boot();
 api.applyLiberoReplacement("amar", "dirk");
 choose("lpInjuryReturn");
 assert.equal(api.state().liberoActive, false);
 assert.ok(api.rotationMatrix().some(slot => slot.player === "dirk"));
 assert.equal(api.applyLiberoReplacement("alex", "dirk"), false);
 field("oppLId").value = "opp-7";
 field("oppLPos").value = "6";
 choose("oppLEnter");
 choose("oppLInjuryReturn");
 for (let i = 0; i < 25; ++i) api.commit("EVV");
 click("nextSet");
 lineup("ns");
 field("nsRot").value = "1";
 field("nsRot").onchange();
 field("nsServeChoice").value="EVV";
 field("nsServeChoice").onchange();
 click("nsStart");
 const restored = reload();
 assert.equal(restored.api.state().set, 2);
 assert.equal(restored.api.state().sets[0].events.at(-1).unavailableLibero, "opp-7");
 assert.equal(restored.api.applyLiberoReplacement("amar", "dirk"), false);
 assert.equal(restored.api.applyLiberoReplacement("alex", "dirk"), true);
 restored.field("oppLId").value = "opp-7";
 restored.field("oppLPos").value = "6";
 restored.choose("oppLEnter");
 assert.equal(restored.api.state().opponentTeam.replacement, null);
 restored.field("oppLReg0").value = "";
 restored.field("oppLReg1").value = "92";
 restored.click("oppLRegister");
 assert.ok(restored.api.state().opponentTeam.liberos.includes("opp-7"));
 restored.field("oppLId").value = "opp-8";
 restored.choose("oppLEnter");
 assert.equal(restored.api.state().opponentTeam.replacement.libero, "opp-8");
});

test("Hinausstellung: sofortiger Ersatz, Undo nach Reload und erneute Berechtigung im Folgesatz", () => {
 const session=boot();
 const {api,choose,field}=session;
 assert.equal(api.applyLiberoReplacement("amar","dirk"),true);
 choose("lpExpulsionSwitch");
 assert.equal(api.state().liberoOnCourt,"alex");
 assert.equal(api.state().events.at(-1).expelledLibero,"amar");
 const firstReload=session.reload();
 firstReload.api.undoLast();
 assert.equal(firstReload.api.state().liberoOnCourt,"amar");
 firstReload.choose("lpExpulsionReturn");
 assert.equal(firstReload.api.applyLiberoReplacement("amar","dirk"),false);
 firstReload.field("oppLId").value="opp-7";
 firstReload.field("oppLPos").value="5";
 firstReload.choose("oppLEnter");
 firstReload.choose("oppLExpulsionSwitch");
 const match=firstReload.api.state();
 assert.equal(match.opponentTeam.replacement.libero,"opp-8");
 assert.equal(match.events.at(-1).expelledLibero,"opp-7");
 assert.deepEqual([...match.unavailableLiberos.EVV,...match.unavailableLiberos.Gegner],[]);
 assert.deepEqual([match.e,match.o,match.rot,match.oppRot,match.subCount,match.opponentTeam.subCount],[0,0,1,1,0,0]);
 for(let i=0;i<25;i++)firstReload.api.commit("EVV");
 firstReload.click("nextSet");
 firstReload.lineup("ns");
 firstReload.field("nsRot").value="1";
 firstReload.field("nsRot").onchange();
 firstReload.field("nsServeChoice").value="EVV";
 firstReload.field("nsServeChoice").onchange();
 firstReload.click("nsStart");
 const next=firstReload.reload();
 assert.equal(next.api.state().set,2);
 assert.equal(next.api.state().sets[0].events.at(-1).expelledLibero,"opp-7");
 assert.equal(next.api.applyLiberoReplacement("amar","dirk"),true);
 next.field("oppLId").value="opp-7";
 next.field("oppLPos").value="5";
 next.choose("oppLEnter");
 assert.equal(next.api.state().opponentTeam.replacement.libero,"opp-7");
});

test("Gegnerbank: Satzsperre verhindert Meldeänderung bei 0:0 und lässt sich rückgängig machen", () => {
 const {api,field,choose,click,reload}=boot();
 field("oppLBenchLibero").value="opp-7";
 choose("oppLMarkExpelled");
 assert.equal(api.state().events.at(-1).type,"liberoExpulsion");
 field("oppLReg0").value="";
 field("oppLReg1").value="92";
 click("oppLRegister");
 assert.deepEqual([...api.state().opponentTeam.liberos],["opp-7","opp-8"]);
 const restored=reload();
 restored.api.action("opponentLibero");
 assert.match(restored.field("modalBox").innerHTML,/bis Satzende hinausgestellt/);
 restored.api.undoLast();
 restored.field("oppLId").value="opp-7";
 restored.field("oppLPos").value="5";
 restored.choose("oppLEnter");
 assert.equal(restored.api.state().opponentTeam.replacement.libero,"opp-7");
});

test("Beschädigte Hinausstellung kann beim Laden keinen anderen Libero entsperren", () => {
 const storage=new Map();
 const {choose,field}=boot(storage);
 field("lpBenchLibero").value="alex";
 choose("lpMarkUnavailable");
 const key="evvQuickScoutV2";
 const saved=JSON.parse(storage.get(key));
 saved.st.events.push({type:"liberoExpulsion",team:"EVV",set:1,rally:0,expelledLibero:"amar",unavailableLibero:"alex"});
 const invalid=JSON.stringify(saved);
 storage.set(key,invalid);
 const restored=boot(storage);
 assert.equal(restored.api.state().events.length,0);
 assert.equal(storage.get(key),invalid);
});

for (const team of ["EVV", "Gegner"]) {
 test(team + ": L2 nach Spielunfähigkeit, Strafpunkt auf P4, Rückkehr und dreifaches Undo", () => {
  const { api, field, choose, awardPenalty, reload } = boot();
  const own = team === "EVV";
  if (own) {
   api.commit("Gegner");
   api.applyLiberoReplacement("amar", "arthur");
   choose("lpInjurySwitch");
  } else {
   field("oppLId").value = "opp-7";
   field("oppLPos").value = "5";
   choose("oppLEnter");
   choose("oppLInjurySwitch");
  }
  const pending = state => own ? state.liberoPendingReturn : state.opponentTeam.replacement?.pending;
  const current = state => own ? state.liberoOnCourt : state.opponentTeam.replacement?.libero;
  const before = api.state();
  awardPenalty(team);
  assert.equal(pending(api.state()), true);
  assert.equal(api.state().events.at(-1).forcedLiberoReturn, team);
  assert.equal(api.state().rallies.length, before.rallies.length);
  api.action(own ? "liberoPlanner" : "opponentLibero");
  assert.doesNotMatch(field("modalBox").innerHTML, /InjuryReturn|InjurySwitch/);
  choose(own ? "lpReturn" : "oppLReturn");
  assert.equal(api.state().events.at(-1).action, "return");
  assert.equal(api.state().events.at(-1).pos, 4);
  if (own) {
   assert.equal(api.applyLiberoReplacement("alex", "dirk"), false);
  } else {
   field("oppLId").value = "opp-8";
   field("oppLPos").value = "5";
   choose("oppLEnter");
   assert.equal(api.state().opponentTeam.replacement, null);
  }
  const restored = reload().api;
  restored.undoLast();
  assert.equal(pending(restored.state()), true);
  restored.undoLast();
  assert.equal(pending(restored.state()), false);
  assert.equal(current(restored.state()), own ? "alex" : "opp-8");
  assert.equal(restored.state().unavailableLiberos[team].length, 1);
  assert.equal(restored.state().serving, before.serving);
  assert.equal(restored.state().rot, before.rot);
  assert.equal(restored.state().oppRot, before.oppRot);
  assert.equal(restored.state().e, before.e);
  assert.equal(restored.state().o, before.o);
  restored.undoLast();
  assert.equal(restored.state().unavailableLiberos[team].length, 0);
  assert.equal(current(restored.state()), own ? "amar" : "opp-7");
 });
}

test("Strafpunkt erfüllt die Wartezeit beider Teams und Undo stellt sie wieder her", () => {
 const { api, field, choose, awardPenalty, correctScore, reload } = boot();
 api.applyLiberoReplacement("amar", "dirk");
 field("oppLId").value = "opp-7";
 field("oppLPos").value = "6";
 choose("oppLEnter");
 const expectBlocked = ({ api, choose }) => {
  assert.equal(api.applyLiberoReplacement("", ""), false);
  choose("oppLReturn");
  assert.equal(api.state().opponentTeam.replacement.libero, "opp-7");
 };
 correctScore();
 expectBlocked({ api, choose });
 awardPenalty("EVV");
 const restored = reload();
 assert.equal(restored.api.state().rallies.length, 0);
 assert.equal(restored.api.applyLiberoReplacement("", ""), true);
 restored.choose("oppLReturn");
 assert.equal(restored.api.state().opponentTeam.replacement, null);
 restored.api.undoLast();
 restored.api.undoLast();
 restored.api.undoLast();
 assert.equal(restored.api.state().e, 1);
 expectBlocked(restored);
});

test("Neubenennung nach Bank-Ausfall, akute Übernahme und wiederholtes Undo", () => {
 const { api, field, choose, reload } = boot();
 field("lpBenchLibero").value = "alex";
 choose("lpMarkUnavailable");
 assert.equal(api.applyLiberoReplacement("amar", "dirk"), true);
 field("lpRedesignationId").value = "david";
 choose("lpRedesignate");
 assert.equal(api.state().liberoOnCourt, "amar", "Meldung muss bestätigt sein");
 field("lpRedesignationConfirmed").checked = true;
 field("lpRedesignationId").value = "dirk";
 choose("lpRedesignate");
 assert.equal(api.state().liberoOnCourt, "amar", "Ersetzungspartner bleibt Feldspieler");
 field("lpRedesignationId").value = "david";
 choose("lpRedesignate");
 assert.equal(api.state().liberoOnCourt, "david");
 assert.equal(api.roleOf("david"), "L");
 assert.equal(api.state().events.at(-1).number, "10");

 const resumed = reload();
 resumed.field("lpRedesignationConfirmed").checked = true;
 resumed.field("lpRedesignationId").value = "niklas";
 resumed.choose("lpRedesignate");
 assert.equal(resumed.api.state().liberoOnCourt, "niklas");
 assert.equal(resumed.api.state().subCount, 0);
 assert.equal(new Set(resumed.api.rotationMatrix().map(slot => slot.player)).size, 6);
 const restored = resumed.reload();
 restored.api.undoLast();
 assert.equal(restored.api.state().liberoOnCourt, "david");
 restored.api.undoLast();
 assert.equal(restored.api.state().liberoOnCourt, "amar");
 restored.api.undoLast();
 restored.api.undoLast();
 assert.deepEqual([...restored.api.state().unavailableLiberos.EVV], []);
});

test("Reine Neubenennung erzeugt keinen Eintritt und erfüllt den Abstand nach der Rückkehr nicht", () => {
 const { api, field, choose, awardPenalty, reload } = boot();
 field("lpBenchLibero").value = "alex";
 choose("lpMarkUnavailable");
 api.applyLiberoReplacement("amar", "dirk");
 choose("lpInjuryReturn");
 field("lpRedesignationConfirmed").checked = true;
 field("lpRedesignationId").value = "david";
 choose("lpRedesignate");
 assert.equal(api.state().liberoOnCourt, "");
 assert.equal(api.state().events.at(-1).type, "liberoRedesignation");
 const restored = reload();
 assert.equal(restored.api.applyLiberoReplacement("david", "dirk"), false);
 restored.awardPenalty("EVV");
 assert.equal(restored.api.applyLiberoReplacement("david", "dirk"), true);
 assert.equal(restored.api.state().subCount, 0);
 assert.equal(restored.api.state().rallies.length, 0);
});
