const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(__dirname + "/app.js", "utf8");
const elements = new Map();
const get = id => {
 if(!elements.has(id))elements.set(id,{classList:{add(){},remove(){},toggle(){}},addEventListener(){}});
 return elements.get(id);
};
let recognition;
class SpeechRecognition {
 constructor(){recognition=this;}
 start(){}
 abort(){}
}
const window = {addEventListener(){},isSecureContext:true,SpeechRecognition};
vm.runInNewContext(source,{
 window,
 document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){}},
 localStorage:{getItem:()=>null,setItem(){}},
 setTimeout(){}
});
const app=window.EVV_QS_TEST;
const ids=["johann","michael","janik","jens","arthur","dirk"];
const roles={johann:"Z",michael:"AA1",janik:"MB1",jens:"D",arthur:"AA2",dirk:"MB2"};
app.setLineup(ids,roles,1,{
 liberoIds:["amar","felix"],
 receiveIds:["dirk"],
 receivePlans:{2:["arthur","dirk"]}
});
app.begin(false,1);
app.commit("EVV");
const pos=app.courtPos("dirk");
assert.notEqual(pos,6);
assert.equal(app.applySub("dirk","felix"),false,"dynamisch gemeldeter Libero");
assert.equal(app.applySub("dirk","amar"),false,"Libero aus Kader");
app.setView(1);
assert.equal(app.applySub("dirk","jonas"),false,"historische Ansicht");
app.setView("live");

get("subOut").value="dirk";
get("substitute").onclick();
assert.doesNotMatch(get("subIn").innerHTML,/value="(amar|felix)"/);
get("subIn").value="jonas";
get("doSub").onclick();
const first=app.state();
assert.equal(first.lineup[5],"jonas");
assert.equal(first.roles.jonas,"MB2");
assert.equal(first.receiveIds[0],"jonas");
assert.equal(first.receivePlans[2][1],"jonas");
assert.equal(first.events[0].pos,pos);
assert.equal(first.events[0].basePos,6);
assert.equal(app.applySub("jonas","david"),false,"falscher Rückwechselpartner");
assert.equal(app.applySub("jonas","dirk"),true);
assert.equal(app.applySub("dirk","jonas"),false,"Rückwechselpaar ist abgeschlossen");
assert.equal(app.state().events.at(-1).return,true);

assert.equal(app.applySub("jens","lion"),true);
get("voiceBtn").onclick();
recognition.onresult({results:[[{transcript:"Wechsel Jens für Lion."}]]});
get("voiceYes").onclick();
assert.equal(app.state().lineup[3],"jens","Sprachwechsel folgt der gesprochenen Richtung");
assert.equal(app.applySub("arthur","david"),true);
assert.equal(app.applySub("david","arthur"),true);
assert.equal(app.state().subCount,6);
assert.equal(app.applySub("michael","reinhold"),false,"sechs reguläre Wechsel");
console.log("PASS Spielerwechsel: Bedienpfad, Positions-/Rollenübernahme, Annahmeplan, Paarbindung, Kader und Limit");
