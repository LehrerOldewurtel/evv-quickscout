const assert = require("node:assert/strict");
const { test } = require("node:test");
const { boot, previousKey, storeKey } = require("./team-vm.cjs");

function prepareSecondSetStart(app){
 const { lineup, roles } = app.api.fresh();
 for(const [index,id] of lineup.entries()){
  app.field(`ssP${index}`).value=id;
  app.field(`ssR${index}`).value=roles[id];
 }
 const inputs={ssFirstSet:"2",startRotation:"R2",oppName:"TUS Schmidt",evvLiberoOnCourt:"",evvLiberoReplaces:"",
  oppSetter:"",oppLibero1:"",oppLibero2:"",oppR1:"",oppR2:"",oppR3:"",oppR4:""};
 for(const [id,value] of Object.entries(inputs))app.field(id).value=value;
}

test("Direkter Einstieg in Satz 2 startet bei 0:0 ohne erfundene Historie", () => {
 const app=boot();
 prepareSecondSetStart(app);
 app.api.start(false);
 const started=app.api.state();
 assert.deepEqual([started.started,started.set,started.recordedFromSet,started.e,started.o,started.rot,started.serving],
  [true,2,2,0,0,2,false]);
 assert.equal(started.priorSetResult,null);
 assert.equal(started.sets.length,0);
 assert.equal(started.rallies.length,0);
 app.api.commit("EVV");
 const resumed=boot(app.storage).api.state();
 assert.equal(resumed.set,2);
 assert.equal(resumed.sets.length,0);
 assert.equal(resumed.rallies[0].set,2);
});

test("Früheres Endergebnis benötigt beide Punkte und bleibt getrennt vom Spielverlauf", () => {
 const app=boot();
 prepareSecondSetStart(app);
 app.field("ssPriorEvv").value="25";
 assert.equal(app.api.start(false),false);
 assert.equal(app.api.state().started,false);
 app.field("ssPriorOpp").value="24";
 assert.equal(app.api.start(false),false);
 app.field("ssPriorEvv").value="26";
 app.api.start(false);
 const resumed=boot(app.storage).api;
 assert.deepEqual(Object.entries(resumed.state().priorSetResult),[["e",26],["o",24]]);
 assert.equal(resumed.setWins("EVV"),1);
 assert.equal(resumed.state().sets.length,0);
 assert.equal(resumed.state().rallies.length,0);
});

// Reduced saves from f6b316b / 4aedd4e. Neither format depends on today's fresh() defaults.
function legacySave(compact) {
 const starters = ["johann", "michael", "janik", "jens", "arthur", "dirk"];
 const lineup = ["david", ...starters.slice(1)];
 const roles = { michael: "AA1", janik: "MB1", jens: "D", arthur: "AA2", dirk: "MB2" };
 const sub = { type: "sub", set: 1, out: "johann", inn: "david", score: "0:0", pos: 1, return: false };
 const events = compact ? [
  { type: "libero", team: "EVV", set: 1, rally: 0, score: "0:0", rot: 6, pos: 6, libero: "amar", replaced: "dirk", action: "enter" },
  { ...sub, basePos: 1 },
 ] : [sub];
 const libero = { liberoOnCourt: "amar", liberoReplacedId: "dirk", liberoActive: true };
 const before = { e: 0, o: 0, rot: 6, serving: false, ...libero };
 const undo = compact
  ? { ...before, kind: "rally", oppRot: 1, rallyCount: 0, markCount: 0, eventCount: events.length, liberoPendingReturn: false }
  : { ...before, rallies: [], marks: [], events, lineup, subPairs: { david: "johann" }, subCount: 1, subUsed: [] };
 const st = {
  started: true, set: 1, e: 1, o: 0, rot: 1, serving: true,
  lineup, roles: { ...roles, david: "Z" }, liberoIds: ["amar", "alex"], ...libero,
  setStart: { rot: 6, serving: false, lineup: starters, roles: { ...roles, johann: "Z" } },
  events, sets: [], marks: [], subCount: 1, subPairs: { david: "johann" }, subUsed: [],
  rallies: [{ winner: "EVV", before: "0:0", after: "1:0", rotation: 6, servingBefore: false, phase: "K1", set: 1 }],
  rallyUndo: [undo],
 };
 if (compact) st.oppRot = 1;
 return { st, opponent: { name: "Gast", positionNumbers: { 3: "11" }, liberos: ["#32", "#"] } };
}

for (const [version, compact] of [["7.19.0", false], ["dev.1", true]]) {
 test(version + " erhält Libero, Wechselpaar und Undo bei Migration und erneutem Laden", () => {
  const raw = JSON.stringify(legacySave(compact));
  const storage = new Map([[previousKey, raw]]);
  const migrated = boot(storage);
  const saved = JSON.parse(migrated.stored());
  assert.equal(saved.st.teams.EVV.pairs.david, "johann");
  assert.equal(saved.st.teams.Gegner.players["opp-3"].number, "11");
  const reloaded = boot(storage);
  const { api } = reloaded;
  assert.equal(api.state().e, 1);
  assert.equal(api.state().rot, 1);
  assert.equal(api.courtPos("amar"), 5);
  assert.equal(api.state().opponentTeam.players["opp-3"].number, "11");
  assert.equal(api.state().opponentTeam.players["opp-7"].number, "32");
  api.undoLast();
  const match = api.state();
  assert.equal(match.e, 0);
  assert.equal(match.rot, 6);
  assert.equal(match.serving, false);
  assert.equal(match.liberoActive, true);
  assert.equal(match.liberoReplacedId, "dirk");
  assert.equal(api.courtPos("amar"), 6);
  assert.equal(api.roleOf("david"), "Z");
  assert.equal(match.subCount, 1);
  assert.equal(api.applySub("david", "reinhold"), false);
  assert.equal(api.applySub("david", "johann"), true);
  const resumed = boot(reloaded.storage);
  const stored = resumed.stored();
  assert.equal(resumed.api.state().subCount, 2);
  assert.equal(resumed.api.applySub("johann", "reinhold"), false, "Startspieler hat seinen Rückwechsel verbraucht");
  assert.equal(resumed.stored(), stored);
  assert.equal(storage.get(previousKey), raw);
 });
}

function dev2Save() {
 const save = legacySave(true);
 const start = [1, 2, 3, 4, 5, 6].map(n => "opp-" + n);
 const players = Object.fromEntries([...start, "opp-7", "opp-9", "opp-10"].map(id =>
  [id, { id, number: id.slice(4), role: id === "opp-7" ? "L" : "?" }]));
 save.st.opponentTeam = {
  start, players, lineup: ["opp-9", "opp-10", ...start.slice(2)], nextId: 11,
  pairs: { "opp-9": "opp-1", "opp-10": "opp-2" }, used: [], subCount: 2,
  liberos: ["opp-7"], replacement: { libero: "opp-7", replaced: "opp-6", pending: false },
 };
 const event = { team: "Gegner", set: 1, rally: 1, rot: 1, score: "1:0" };
 save.st.events.push({ ...event, type: "libero", action: "enter", pos: 6, libero: "opp-7", replaced: "opp-6", previousPending: false });
 for (const pos of [1, 2]) {
  save.st.events.push({ ...event, type: "sub", pos, basePos: pos, out: start[pos-1], inn: "opp-" + (8 + pos), return: false });
 }
 return save;
}

test("dev.2-Import erhält beide Wechselhistorien, Gegner-Libero und Undo über Reload", async () => {
 const app = boot();
 await app.importBackup(dev2Save());
 const reloaded = boot(app.storage);
 assert.equal(reloaded.api.state().opponentTeam.subCount, 2);
 reloaded.api.undoLast();
 const { api } = boot(reloaded.storage);
 const active = api.state().opponentTeam;
 assert.equal(active.subCount, 1);
 assert.equal(active.lineup[1], "opp-2");
 assert.equal(active.pairs["opp-9"], "opp-1");
 assert.equal(active.replacement.libero, "opp-7");
 api.undoLast();
 assert.equal(api.state().opponentTeam.subCount, 0);
 api.undoLast();
 assert.equal(api.state().opponentTeam.replacement, null);
 assert.equal(api.state().liberoReplacedId, "dirk");
 assert.equal(api.state().subPairs.david, "johann");
 api.undoLast();
 assert.equal(api.state().e, 0);
});

test("Beschädigte Wechseldaten beider Teams überschreiben kein laufendes Spiel", async () => {
 const app = boot();
 app.api.begin(true);
 app.api.commit("Gegner");
 const stored = app.stored();
 for (const mutate of [
  st => { st.subCount = -1; },
  st => { st.subCount = "1"; },
  st => { st.subPairs = { david: "dirk" }; },
  st => { st.subCount = 3; st.subUsed = ["jonas", "felix"]; },
  st => { st.opponentTeam.subCount = 0; },
  st => { st.opponentTeam.pairs = { "opp-9": "opp-2", "opp-10": "opp-1" }; },
 ]) {
  const save = dev2Save();
  mutate(save.st);
  await app.importBackup(save);
  assert.equal(app.api.state().o, 1, String(mutate));
  assert.equal(app.stored(), stored);
 }
});

test("Alte zweite Auswechslung eines Startspielers bleibt mit ihrem tatsächlichen Stand lesbar", () => {
 const save = legacySave(true);
 const { st } = save;
 st.events.push(
  { type: "sub", set: 1, out: "david", inn: "johann", score: "1:0", pos: 6, basePos: 1, return: true },
  { type: "sub", set: 1, out: "johann", inn: "reinhold", score: "1:0", pos: 6, basePos: 1, return: false },
 );
 st.lineup[0] = "reinhold";
 delete st.roles.david;
 st.roles.reinhold = "Z";
 st.subPairs = { reinhold: "johann" };
 st.subUsed = ["david", "johann"];
 st.subCount = 3;
 const storage = new Map([[previousKey, JSON.stringify(save)]]);
 boot(storage);
 const { api } = boot(storage);
 assert.equal(api.state().subCount, 3);
 assert.equal(api.state().lineup[0], "reinhold");
 assert.equal(api.applySub("reinhold", "johann"), false);
});

test("Defekte 2.0-Daten werden nicht durch einen älteren Spielstand ersetzt", () => {
 const storage = new Map([[storeKey, "{broken"], [previousKey, JSON.stringify(legacySave(true))]]);
 const { api, stored } = boot(storage);
 assert.equal(api.state().started, false);
 assert.equal(stored(), "{broken");
});

test("7.19.0: regulär eingewechselter Feldspieler bleibt trotz früherer Libero-Meldung spielbar", () => {
 // f6b316b allowed registered bench players to enter as regular substitutes.
 const save = legacySave(false);
 save.st.liberoIds = ["amar", "david"];
 const raw = JSON.stringify(save);
 const storage = new Map([[previousKey, raw]]);
 boot(storage);
 const { api } = boot(storage);
 const current = api.state();
 assert.equal(current.e, 1);
 assert.equal(current.lineup[0], "david");
 assert.equal(current.liberoIds.includes("david"), false);
 assert.equal(current.liberoOnCourt, "amar");
 assert.equal(api.applySub("david", "johann"), true);
 assert.equal(storage.get(previousKey), raw);
});

test("7.19.0: inaktive Libero-Vorauswahl blockiert die Ausfallmeldung auf der Bank nicht", () => {
 const save = legacySave(false);
 // On the middle blocker's serve, f6b316b kept the preferred libero ID while he was off court.
 Object.assign(save.st, { e: 2, o: 1, rot: 2, liberoActive: false, liberoReplacedId: "janik" });
 save.st.rallies.push(
  { winner: "Gegner", before: "1:0", after: "1:1", rotation: 1, servingBefore: true, phase: "K2", set: 1 },
  { winner: "EVV", before: "1:1", after: "2:1", rotation: 1, servingBefore: false, phase: "K1", set: 1 },
 );
 const storage = new Map([[previousKey, JSON.stringify(save)]]);
 const { api, field } = boot(storage);
 assert.equal(api.currentServerId(), "janik");
 assert.equal(api.state().liberoActive, false);
 api.action("liberoPlanner");
 field("lpBenchLibero").value = "amar";
 field("lpMarkUnavailable").onclick();
 assert.deepEqual([...api.state().unavailableLiberos.EVV], ["amar"]);
 const restored = boot(storage).api;
 assert.equal(restored.state().events.at(-1).type, "liberoUnavailable");
 restored.undoLast();
 assert.equal(restored.state().unavailableLiberos.EVV.length, 0);
 assert.equal(restored.currentServerId(), "janik");
});

test("Alte Libero-Automatik darf nach Undo keinen verbrauchten Wechselspieler reaktivieren", () => {
 const save = legacySave(false);
 const { st } = save;
 st.events.push({ type: "sub", set: 1, out: "david", inn: "johann", score: "0:0", pos: 1, return: true });
 st.liberoIds = ["david", "amar"];
 const afterReturn = {
  lineup: st.setStart.lineup, roles: st.setStart.roles, liberoOnCourt: "david",
  subPairs: {}, subUsed: ["david", "johann"], subCount: 2,
 };
 Object.assign(st, afterReturn);
 Object.assign(st.rallyUndo[0], afterReturn);
 const storage = new Map([[previousKey, JSON.stringify(save)]]);
 const { api } = boot(storage);
 assert.equal(api.state().e, 1);
 api.undoLast();
 assert.equal(api.state().e, 0);
 assert.equal(api.state().liberoPendingReturn, false);
 const reloaded = boot(storage);
 assert.equal(reloaded.api.state().started, true);
 assert.equal(reloaded.api.state().subCount, 2);
 assert.equal(reloaded.api.state().liberoActive, false);
});

for (const setStart of [null, { rot: 6 }]) {
 test("Satzwechsel unmittelbar nach Altimport mit setStart " + JSON.stringify(setStart), async () => {
  const app = boot();
  const save = legacySave(false);
  save.st.setStart = setStart;
  await app.importBackup(save);
  const { api, field } = app;
  const { setStart: start, lineup, roles } = api.state();
  assert.equal(start.rot, 6);
  assert.equal(start.serving, false);
  assert.equal(start.lineup[0], "johann");
  assert.equal(start.roles.johann, "Z");
  assert.equal(api.courtPos("david"), 6);
  for (let i = 1; i < 25; i++) api.commit("EVV");
  assert.equal(api.state().setEnded, true);
  field("nextSet").onclick();
  lineup.forEach((id, i) => {
   field("nsP" + i).value = id;
   field("nsR" + i).value = roles[id];
  });
  field("nsRot").value = "4";
  field("nsRot").onchange();
  field("nsServeChoice").value="EVV";
  field("nsServeChoice").onchange();
  field("nsStart").onclick();
  const next = api.state();
  assert.equal(next.set, 2);
  assert.equal(next.setStart.serving, true);
  assert.equal(next.sets[0].start.serving, false);
  assert.equal(next.sets[0].start.roles.johann, "Z");
  assert.equal(next.sets[0].teams.EVV.startRotation, 6);
  assert.equal(next.sets[0].teams.EVV.start[0], "johann");
  assert.equal(next.sets[0].teams.EVV.lineup[0], "david");
  const restored = boot(app.storage).api;
  restored.undoLast();
  assert.equal(restored.state().set, 2);
  assert.equal(restored.state().e, 0);
  assert.equal(restored.state().sets[0].e, 25);
 });
}

test("Fehlender Satzbeginn berücksichtigt Strafpunkt vor der ersten Rallye und bestehende Angaben", async () => {
 const save = legacySave(true);
 save.st.events.unshift({ type: "penalty", set: 1, rally: 0, servingBefore: true, rot: 6, team: "Gegner" });
 save.st.o = 1;
 Object.assign(save.st.rallies[0], { before: "0:1", after: "1:1" });
 Object.assign(save.st.rallyUndo[0], { o: 1, eventCount: 3 });
 save.st.setStart = null;
 const app = boot();
 await app.importBackup(save);
 assert.equal(app.api.state().setStart.serving, true);
 assert.equal(app.api.state().setStart.rot, 6);
 save.st.setStart = { rot: 5, serving: false };
 await app.importBackup(save);
 assert.equal(app.api.state().setStart.serving, false);
 assert.equal(app.api.state().setStart.rot, 5);
});

test("Ohne belegte Startrotation bleiben die bisherigen Regelpositionen erhalten", async () => {
 const save = legacySave(false);
 save.st.setStart = null;
 delete save.st.rallies[0].rotation;
 const app = boot();
 await app.importBackup(save);
 assert.equal(app.api.state().setStart.rot, save.st.rot);
 assert.equal(app.api.courtPos("david"), 1);
});
