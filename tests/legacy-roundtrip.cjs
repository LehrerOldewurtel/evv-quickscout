// Run with node tests/legacy-roundtrip.cjs in a checkout containing all three commits.
// No historical application files are checked out or modified.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { boot, previousKey, storeKey } = require("./team-vm.cjs");

const versions = [
 ["f6b316bfbbcf30d4758fc954ef006bff59a1fc9e", 192],
 ["4aedd4effc838fbf8ff3d090e5e487cd3f334f0c", 168],
 ["ed3f10aef2cd0d99dfc55bb638b23682885a8b61", 168],
];
const rotations = [1, 2, 3, 4, 5, 6];
const snapshot = api => JSON.parse(JSON.stringify(api.state()));

function verifyMigration(raw, before, label) {
 const storage = new Map([[previousKey, raw]]);
 const fields = [
  "started", "e", "o", "set", "rot", "serving", "lineup", "roles", "liberoActive", "liberoIds",
  "subCount", "subUsed", "subPairs", "events", "rallies", "marks",
 ];
 if (before.liberoActive || before.liberoPendingReturn) fields.push("liberoOnCourt", "liberoReplacedId");
 if ("oppRot" in before) fields.push("oppRot", "liberoPendingReturn");
 for (const step of ["Migration", "Reload"]) {
  const after = snapshot(boot(storage).api);
  for (const key of fields) assert.deepEqual(after[key], before[key], [label, step, key].join(" "));
  assert.ok(storage.has(storeKey));
  assert.equal(storage.get(previousKey), raw);
 }
}

for (const [hash, expected] of versions) {
 const source = execFileSync("git", ["show", hash + ":app.js"], { cwd: __dirname, encoding: "utf8" });
 const version = hash.slice(0, 7);
 let checked = 0;
 // 7.19.0 automatically selected the middle blocker. Later versions record the partner explicitly.
 const automatic = hash === versions[0][0];
 const options = automatic ? ["amar", "alex", "felix", ""] : ["dirk", "arthur", "johann", ""];
 for (const serving of [false, true]) for (const rot of rotations) for (const option of options) {
  const { api, storage } = boot(new Map(), source);
  if (automatic) api.configureLiberoSlots([option, ""], ["", ""]);
  api.begin(serving, rot);
  if (!automatic && option && !api.applyLiberoReplacement("amar", option)) {
   assert.ok(serving && option === "johann", "Nur P1 bei eigenem Aufschlag ist gesperrt");
   continue;
  }
  for (const [index, winner] of ["Gegner", "EVV", "Gegner", "EVV"].entries()) {
   if (api.state().liberoPendingReturn) assert.ok(api.applyLiberoReplacement("", ""));
   api.commit(winner);
   assert.equal(api.state().rallies.length, index + 1);
   if (index === 1) assert.ok(api.applySub("jens", "lion"));
   if (index === 2) assert.ok(api.applySub("lion", "jens"));
   verifyMigration(storage.get(previousKey), snapshot(api), [version, serving, rot, option, index].join("/"));
   checked++;
  }
 }
 assert.equal(checked, expected);
 console.log("PASS", version, checked, "Spielstände mit Migration und Reload");
}

let checked = 0;
for (const rot of rotations) for (const serving of [false, true]) for (const position of rotations) {
 const { api, storage } = boot();
 const { lineup, roles } = api.state();
 const out = lineup[position-1];
 api.setLineup(lineup, roles, rot, { receiveIds: [out], receivePlans: { 2: [out] } });
 api.begin(serving, rot);
 api.commit(serving ? "Gegner" : "EVV");
 assert.ok(api.applySub(out, "david"));
 const first = snapshot(api);
 assert.ok(boot(storage).api.applySub("david", out));
 const afterReturn = boot(storage).api;
 afterReturn.undoLast();
 const second = snapshot(afterReturn);
 for (const key of ["rot", "lineup", "roles", "receiveIds", "receivePlans", "e", "o", "events", "subPairs", "subCount", "subUsed"]) {
  assert.deepEqual(first[key], second[key], [rot, serving, position, key].join("/"));
 }
 const afterSub = boot(storage).api;
 afterSub.undoLast();
 assert.equal(afterSub.state().lineup[position-1], out);
 assert.equal(afterSub.state().subCount, 0);
 assert.equal(afterSub.state().receivePlans[2][0], out);
 const afterRally = boot(storage).api;
 afterRally.undoLast();
 assert.equal(afterRally.state().e + afterRally.state().o, 0);
 checked++;
}
assert.equal(checked, 72);
console.log("PASS", checked, "EVV-Wechsel und Rückwechsel mit Undo und Reload");
