const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(__dirname + "/app.js", "utf8");
const ids = ["johann", "michael", "janik", "jens", "arthur", "dirk"];
const nextLineup = ids.slice(1).concat(ids[0]);
const roles = ["Z", "AA1", "MB1", "D", "AA2", "MB2"];
const elements = new Map();
const get = id => {
 if(!elements.has(id))elements.set(id,{classList:{add(){},remove(){},toggle(){}},addEventListener(){}});
 return elements.get(id);
};
const storage = new Map();
const window = {addEventListener(){}};
vm.runInNewContext(source,{
 window,
 document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){}},
 localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
 setTimeout(){}
});

const app = window.EVV_QS_TEST;
const roleMap = Object.fromEntries(ids.map((id,i)=>[id,roles[i]]));
app.setLineup(ids,roleMap,1,{
 liberoIds:["amar","felix"],
 sixBoards:{EVV_IV:{players:{2:[65,25]},pins:[]}}
});
app.begin(true,1);
assert.equal(app.applySub("jens","jonas"),true);
assert.equal(app.applyLiberoReplacement("amar","dirk"),true);
get("timeout").onclick();
get("toOpp").onclick();
for(let i=0;i<25;i++)app.commit("EVV");
assert.equal(app.state().setEnded,true);
assert.equal(get("timeout").disabled,true);
assert.equal(get("substitute").disabled,true);

app.setView(1);
get("nextSet").onclick();
assert.equal(get("nsStart").onclick,undefined,"historische Ansicht darf Satz nicht wechseln");
app.setView("live");
get("nextSet").onclick();
const nextSetForm=get("modalBox").innerHTML;
assert.doesNotMatch(nextSetForm,/value="felix"/);
const fourthSlot=nextSetForm.match(/<select id="nsP3">(.*?)<\/select>/s)?.[1];
assert.match(fourthSlot,/value="jens" selected/,"Satz 2 schlägt den bestätigten Starter aus Satz 1 statt des letzten Ersatzspielers vor");
get("nsCancel").onclick();
assert.equal(app.state().set,1);
get("nextSet").onclick();
get("nsRot").value="4";
get("nsRot").onchange();
nextLineup.forEach((id,i)=>{
 get("nsP"+i).value=id;
 get("nsR"+i).value=roleMap[id];
});
get("nsP0").value="felix";
get("nsServeChoice").value="Gegner";
get("nsServeChoice").onchange();
get("nsStart").onclick();
assert.equal(app.state().set,1,"gemeldeter Libero darf nicht in die Startsechs");
get("nsP0").value=nextLineup[0];
get("nsStart").onclick();
const current=app.state();
assert.equal(current.set,2);
assert.equal(current.e,0);
assert.equal(current.o,0);
assert.equal(current.rot,4);
assert.equal(current.oppRot,1);
assert.equal(current.serving,false);
assert.deepEqual(Array.from(current.lineup),nextLineup);
assert.equal(current.rallies.length,0);
assert.equal(current.rallyUndo.length,0);
assert.equal(current.subCount,0);
assert.equal(app.timeoutCount("Gegner"),0);
assert.equal(current.sets.length,1);
assert.equal(current.sets[0].rallies.length,25);
assert.equal(current.sets[0].events.some(event=>event.type==="sub"),true);
assert.equal(current.sets[0].events.some(event=>event.type==="timeout"),true);
assert.equal(current.sets[0].events.some(event=>event.type==="libero"),true);
assert.equal(current.liberoActive,false);
assert.deepEqual(Array.from(current.liberoIds),["amar","felix"]);
assert.deepEqual(Array.from(current.sixBoards.EVV_IV.players[2]),[65,25],"taktische Position bleibt über den Satzwechsel erhalten");
get("nsStart").onclick();
assert.equal(app.state().sets.length,1,"mehrfaches Bestätigen darf den Satz nicht erneut archivieren");

for(const winner of ["Gegner","EVV","Gegner"]){
 for(let i=0;i<25;i++)app.commit(winner);
 assert.equal(app.state().setEnded,true);
 assert.equal(app.state().matchEnded,false);
 get("nextSet").onclick();
 get("nsServeChoice").value="EVV";
 get("nsServeChoice").onchange();
 get("nsStart").onclick();
}
assert.equal(app.state().set,5);
assert.equal(app.state().sets.length,4);
for(let i=0;i<14;i++){
 app.commit("EVV");
 app.commit("Gegner");
}
app.commit("EVV");
assert.equal(app.state().setEnded,false,"15:14 ist noch kein Satzgewinn");
app.commit("EVV");
assert.equal(app.state().matchEnded,true);
assert.equal(app.setWins("EVV"),3);
get("nextSet").onclick();
assert.equal(app.state().set,5);

console.log("PASS Satzwechsel und vollständiges Fünf-Satz-Spiel: Archiv, Startsechs, LIVE-Schutz, Satzlimits und Tie-Break");
