(function(){
"use strict";
const $=id=>document.getElementById(id), clone=x=>JSON.parse(JSON.stringify(x));
const APP_VERSION=globalThis.EVV_VERSION;
const ROT_NEXT={5:6,6:1,1:2,2:3,3:4,4:5}; // confirmed live-test convention: R5→R6→R1
let roster=[
{id:"johann",name:"Johann",role:"Z"},{id:"michael",name:"Michael",role:"AA1"},{id:"janik",name:"Janik",role:"MB1"},
{id:"jonas",name:"Jonas",role:"D"},{id:"maksym",name:"Maxim",role:"AA2"},{id:"dirk",name:"Dirk",role:"MB2"},
{id:"arthur",name:"Arthur",role:"AA"},{id:"lion",name:"Lion",role:"D"},{id:"david",name:"David",role:"AA/Z"},{id:"reinhold",name:"Reinhold",role:"Z"},{id:"felix",name:"Felix",role:"AA"},{id:"jens",name:"Jens",role:"MB/D"},{id:"amar",name:"Anmol",role:"L"},{id:"alex",name:"Sascha",role:"L"},{id:"niklas",name:"Niklas",role:"MB"}];
const JERSEY={johann:"6",michael:"16",janik:"15",jonas:"12",maksym:"1",dirk:"4",arthur:"14",lion:"8",david:"10",felix:"20",jens:"7",amar:"99",alex:"?",niklas:"5"};
function jersey(id){
 if(st.evvJerseys&&Object.hasOwn(st.evvJerseys,id))return st.evvJerseys[id];
 return Object.hasOwn(JERSEY,id)?JERSEY[id]:"?";
}
function validatedEvvJerseys(numberFor){
 const jerseys={},used=new Map();
 for(const {id,name} of roster){
  const standard=JERSEY[id]??"?";
  const value=String(numberFor(id)??standard).trim();
  if(value!==""&&value!=="?"&&(!/^\d{1,5}$/.test(value)||Number(value)===0))throw Error(`${name}: gültige Trikotnummer eingeben.`);
  const number=value===""||value==="?"?"?":String(Number(value));
  if(number!=="?"){
   if(used.has(number))throw Error(`Trikotnummer #${number} ist bei ${used.get(number)} und ${name} vergeben.`);
   used.set(number,name);
  }
  if(number!==standard)jerseys[id]=number;
 }
 return jerseys;
}
const ROLES=["Z","D","AA1","AA2","MB1","MB2"];
const defaultRoles=()=>({johann:"Z",jens:"D",michael:"AA1",arthur:"AA2",janik:"MB1",dirk:"MB2"});
function roleOf(id){return id&&id===st.liberoOnCourt&&st.liberoActive?"L":(st.roles||{})[id]||(byId(id)||{}).role||""}
function roleOptions(selected){return ROLES.map(r=>`<option value="${r}" ${selected===r?"selected":""}>${r}</option>`).join("")}
function lineupEditor(prefix,ids){return ids.map((id,i)=>`<label>Startplatz P${i+1}<select id="${prefix}P${i}">${roster.filter(p=>p.role!=="L"&&(!st.started||!registeredLiberos("EVV").includes(p.id))).map(p=>`<option value="${p.id}" ${p.id===id?"selected":""}>${esc(p.name)} #${jersey(p.id)}</option>`).join("")}</select><select aria-label="Rolle für Startplatz ${i+1}" id="${prefix}R${i}">${roleOptions(roleOf(id))}</select></label>`).join("")}
function readLineupEditor(prefix){const ids=[0,1,2,3,4,5].map(i=>$(prefix+"P"+i).value),roles=[0,1,2,3,4,5].map(i=>$(prefix+"R"+i).value);if(ids.some(id=>!byId(id)||byId(id).role==="L"||(st.started&&registeredLiberos("EVV").includes(id)))){toast("Nur verfügbare Feldspieler aufstellen");return null}if(new Set(ids).size!==6||new Set(roles).size!==6||!ROLES.every(r=>roles.includes(r))){toast("Sechs verschiedene Spieler und jede Rolle genau einmal wählen");return null}return {ids,roles:Object.fromEntries(ids.map((id,i)=>[id,roles[i]]))}}
function roleForPosition(pos){const id=st.lineup[pos-1];return id?roleOf(id):""}
const byId=id=>roster.find(p=>p.id===id), nm=id=>(byId(id)||{name:id}).name;
let opponent={name:"Gegner",setter:"#",liberos:["#","#"],receivers:["#","#","#","#"]};
let tab="rally",view="live",draft={},draftHistory=[],pendingMark=null;
let st=fresh();
let serveObservation=null;
function fresh(){return{started:false,set:1,e:0,o:0,rot:1,oppRot:1,serving:true,setEnded:false,matchEnded:false,evvJerseys:{},
lineup:["johann","michael","janik","jens","arthur","dirk"],roles:defaultRoles(),receiveIds:[],receivePlans:{},tacticPositions:{},opponentPositions:{},opponentSketchMarks:[],sixBoards:{},liberoIds:["amar"],unavailableLiberos:{EVV:[],Gegner:[]},liberoOnCourt:"",liberoReplacedId:"",liberoActive:false,liberoPendingReturn:false,
rallies:[],sets:[],rallyUndo:[],events:[],marks:[],setStart:null,subPairs:{},subCount:0,subUsed:[]}}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),1100)}
let focusBeforeModal;
function modal(html){
 const overlay=$("modal"),box=$("modalBox");
 if(overlay.classList.contains?.("hidden"))focusBeforeModal=document.activeElement;
 box.innerHTML=html;
 const title=box.querySelector?.("h2");
 if(title){title.id="quickscoutDialogTitle";box.setAttribute("aria-labelledby",title.id)}
 else box.removeAttribute?.("aria-labelledby");
 overlay.classList.remove("hidden");
 box.focus?.({preventScroll:true});
}
function closeModal(){
 pendingMark=null;timeoutCourt?.destroy();timeoutCourt=null;
 const overlay=$("modal"),trigger=focusBeforeModal;
 overlay.classList.add("hidden");$("modalBox").innerHTML="";
 focusBeforeModal=null;
 if(!trigger||trigger===document.body)return;
 const restoreFocus=()=>{
  const target=trigger.isConnected?trigger:trigger.id?$(trigger.id):null;
  if(target?.getClientRects().length&&target.checkVisibility?.({visibilityProperty:true})!==false&&
     !target.matches(':disabled,[aria-disabled="true"]')&&!target.closest("[inert]")){
   target.focus({preventScroll:true});
  }
 };
 restoreFocus();
 // Some actions render the next view immediately after closing.
 queueMicrotask(()=>{
  if(overlay.classList.contains("hidden")&&document.activeElement===document.body&&!trigger.isConnected)restoreFocus();
 });
}
$("modal").addEventListener("click",e=>{if(e.target===$("modal"))closeModal()});
$("modal").addEventListener("keydown",event=>{
 if(event.key==="Escape"){event.preventDefault();closeModal();return}
 if(event.key!=="Tab")return;
 const box=$("modalBox");
 const focusable=[...box.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]')].filter(el=>el.getClientRects().length);
 const first=focusable[0],last=focusable[focusable.length-1];
 if(!first){event.preventDefault();return}
 if(event.shiftKey&&(document.activeElement===box||document.activeElement===first)){
  event.preventDefault();last.focus();
 }else if(!event.shiftKey&&document.activeElement===last){
  event.preventDefault();first.focus();
 }
});
function target(set=st.set){return set===5?15:25}
function isSetWin(e=st.e,o=st.o,set=st.set){return (e>=target(set)||o>=target(set))&&Math.abs(e-o)>=2}
function setWins(team){let w=st.sets.filter(s=>(team==="EVV"?s.e>s.o:s.o>s.e)).length;if(st.setEnded&&(team==="EVV"?st.e>st.o:st.o>st.e))w++;return w}
function checkEnd(){st.setEnded=isSetWin();st.matchEnded=false;if(st.setEnded){const w=st.e>st.o?"EVV":"Gegner";st.matchEnded=setWins(w)>=3}}
function snapshot(kind){
 return {kind,e:st.e,o:st.o,rot:st.rot,oppRot:st.oppRot,opponentReplacement:st.opponentTeam?.replacement||null,serving:st.serving,rallyCount:st.rallies.length,
  markCount:st.marks.length,eventCount:st.events.length,liberoOnCourt:st.liberoOnCourt,liberoReplacedId:st.liberoReplacedId,
  liberoActive:st.liberoActive,liberoPendingReturn:st.liberoPendingReturn};
}
function restoreScore(x){
 st.e=x.e;st.o=x.o;st.rot=x.rot;st.oppRot=x.oppRot;st.serving=x.serving;
 st.rallies.length=x.rallyCount;
 st.marks.length=x.markCount;
 st.events.length=x.eventCount;
 checkEnd();
 if(x.kind==="rally"||x.kind==="penalty"){
  // Earlier snapshots may precede a substitution or an unavailable libero.
  // Validate against the lineup at Undo time, after later events were undone.
  if(st.opponentTeam){
   const rep=x.opponentReplacement;
   st.opponentTeam.replacement=rep&&validTeamReplacement(st.opponentTeam,rep,registeredLiberos("Gegner"))&&
    !liberoUnavailable("Gegner",rep.libero)?rep:null;
  }
  if(typeof x.liberoActive==="boolean"){
   const valid=registeredLiberos("EVV").includes(x.liberoOnCourt)&&st.lineup.includes(x.liberoReplacedId)&&
    !liberoUnavailable("EVV",x.liberoOnCourt);
   st.liberoOnCourt=valid?x.liberoOnCourt:"";
   st.liberoReplacedId=valid?x.liberoReplacedId:"";
   st.liberoActive=valid&&x.liberoActive;
   st.liberoPendingReturn=valid&&x.liberoPendingReturn===true;
  }
  syncLiberoRotation();
 }
}
const STORE_KEY="evvQuickScoutV2";
const LEGACY_STORE_KEY="evvQuickScoutV77";
let invalidLocalSave=false;
function sanitizeLiberoName(v){return String(v||"").trim().slice(0,45)}
function liberoRoster(){return roster.filter(p=>p.role==="L")}
function liberoCandidateOptions(selected){return `<option value="">Nicht gemeldet</option>`+roster.map(p=>`<option value="${esc(p.id)}" ${p.id===selected?"selected":""}>${esc(p.name)} #${jersey(p.id)}</option>`).join("")}
function liberoSlotIds(){return [1,2].map(i=>$("evvLiberoSlot"+i)?.value||"")}
function configureLiberoSlots(ids,names){
 const chosen=ids.filter(Boolean);if(new Set(chosen).size!==chosen.length){toast("Libero 1 und 2 müssen verschieden sein");return false}
 ids.forEach((id,i)=>{if(id&&["amar","alex"].includes(id)){const name=sanitizeLiberoName(names[i]);if(name)byId(id).name=name}});
 st.liberoIds=chosen;st.liberoOnCourt=chosen.includes(st.liberoOnCourt)?st.liberoOnCourt:"";
 if(!st.liberoOnCourt){st.liberoActive=false;st.liberoReplacedId="";st.liberoPendingReturn=false}
 st.receivePlans={};return true
}
function configureLiberos(names){
 const ids=["amar","alex"];
 ids.forEach((id,i)=>{const name=sanitizeLiberoName(names[i]);const player=byId(id);if(player)player.name=name||["Anmol","Sascha"][i]});
 st.liberoIds=ids.filter((id,i)=>!!sanitizeLiberoName(names[i]));
 if(st.liberoOnCourt&&!st.liberoIds.includes(st.liberoOnCourt)){st.liberoOnCourt="";st.liberoReplacedId="";st.liberoActive=false;st.liberoPendingReturn=false}
 st.receivePlans={};
}
function setupLiberoSelectors(selected=""){
 const picker=$("evvLiberoOnCourt");if(!picker)return;
 const ids=[...new Set(liberoSlotIds().filter(Boolean))];
 picker.innerHTML=`<option value="">Kein Libero</option>`+ids.map(id=>`<option value="${esc(id)}">${esc(nm(id))}</option>`).join("");
 picker.value=ids.includes(selected)?selected:"";
}
function readLiberoNames(){return [1,2].map(i=>$("evvLiberoName"+i)?.value??(st.liberoIds[i-1]&&["amar","alex"].includes(st.liberoIds[i-1])?nm(st.liberoIds[i-1]):""))}
// Shared match facts (serve, score, timeline and drawings covering both teams)
// are kept once. Court positions follow from startRotation, rotation and lineup.
function teamStates(){
 const replacement=st.liberoActive||st.liberoPendingReturn
  ?{libero:st.liberoOnCourt,replaced:st.liberoReplacedId,pending:st.liberoPendingReturn}:null;
 const players=Object.fromEntries(roster.map(p=>[p.id,{...p,number:jersey(p.id),allowedRoles:p.role.split("/")}]));
 const EVV={players,start:st.setStart?.lineup||st.lineup,startRotation:st.setStart?.rot||st.rot,
  lineup:st.lineup,roles:st.roles,rotation:st.rot,liberos:st.liberoIds,replacement,unavailable:st.unavailableLiberos.EVV,
  pairs:st.subPairs,used:st.subUsed,subCount:st.subCount,positions:st.tacticPositions,receivePlans:st.receivePlans};
 const away=st.opponentTeam||readOpponentTeam(null,opponent);
 const Gegner={...away,startRotation:1,rotation:st.oppRot,unavailable:st.unavailableLiberos.Gegner,positions:st.opponentPositions};
 return {EVV,Gegner};
}
const teamFields=["lineup","rot","oppRot","roles","opponentTeam","liberoIds","liberoOnCourt","liberoReplacedId",
 "liberoActive","liberoPendingReturn","unavailableLiberos","subPairs","subUsed","subCount","tacticPositions","opponentPositions","receivePlans","evvJerseys"];
function packMatch(){
 const match={...st,teams:teamStates()};
 for(const field of teamFields)delete match[field];
 if(st.setStart)match.setStart={serving:st.setStart.serving,roles:st.setStart.roles};
 return match;
}
function validStoredReplacement(team,serving,liberos){
 const rep=team.replacement;
 if(!validTeamReplacement(team,rep,liberos))return false;
 if(!rep)return true;
 const pos=rulePosition(team.lineup,rep.replaced,team.startRotation,team.rotation);
 return rep.pending===(![1,5,6].includes(pos)||(pos===1&&serving));
}
// Translate the stored team data once for the existing live controls.
function unpackMatch(saved){
 if(!isRecord(saved)||!("teams" in saved))return saved;
 if(!isRecord(saved.teams)||teamFields.some(key=>Object.hasOwn(saved,key)))throw Error("Mehrdeutige Teamdaten");
 const {teams,...match}=saved;
 const {EVV:home,Gegner:away}=teams;
 if(!isRecord(home)||!isRecord(away)||!Array.isArray(home.used)||!validLineup(home.start)||!validLineup(home.lineup)||
    !validRotation(home.startRotation)||away.startRotation!==1||!isRecord(home.players)||
    !Array.isArray(home.liberos)||home.liberos.length>2||new Set(home.liberos).size!==home.liberos.length||
    home.liberos.some(id=>!byId(id)||home.lineup.includes(id)||home.start.includes(id)||home.used?.includes(id))||
    !validStoredReplacement(home,match.serving,[...home.liberos,...redesignations(match.events,"EVV")])||
    !validStoredReplacement(away,!match.serving,[...(away.liberos||[]),...redesignations(match.events,"Gegner")])||
    !roster.every(({id})=>Object.hasOwn(home.players,id)&&home.players[id]?.id===id))throw Error("Ungültige Teamdaten");
 const {rotation,startRotation,unavailable,positions,...opponentTeam}=away;
 const rep=home.replacement;
 const evvJerseys=Object.fromEntries(roster.map(({id})=>[id,home.players[id].number]));
 if(match.setStart||match.started)match.setStart={...match.setStart,lineup:home.start,rot:home.startRotation,oppRot:startRotation};
 return {...match,lineup:home.lineup,roles:home.roles,rot:home.rotation,oppRot:rotation,opponentTeam,evvJerseys,
  subCount:home.subCount,subPairs:home.pairs,subUsed:home.used,liberoIds:home.liberos,
  liberoActive:!!rep&&!rep.pending,liberoPendingReturn:!!rep?.pending,liberoOnCourt:rep?.libero||"",liberoReplacedId:rep?.replaced||"",
  unavailableLiberos:{EVV:home.unavailable,Gegner:unavailable},tacticPositions:home.positions,receivePlans:home.receivePlans,opponentPositions:positions};
}
function validateAvailability(match){
 const entries=match.unavailableLiberos;
 for(const event of match.events){
  if(event.type!=="liberoExpulsion"&&!Object.hasOwn(event,"expelledLibero"))continue;
  const {team,set,expelledLibero}=event;
  const original=team==="EVV"?match.liberoIds:match.opponentTeam?.liberos||[];
  const isRegistered=[...original,...redesignations(match.events,team)].includes(expelledLibero);
  const previous=event.action==="switch"?event.previousLibero:event.action==="return"?event.libero:null;
  if(!["EVV","Gegner"].includes(team)||!Number.isInteger(set)||set<1||set>match.set||!isRegistered||
     (event.type==="liberoExpulsion"?(event.unavailableLibero!=null||event.redesignatedLibero!=null):
      (event.type!=="libero"||previous!==expelledLibero||
       (event.redesignatedLibero?event.unavailableLibero!==expelledLibero:event.unavailableLibero!=null))))
   throw Error("Ungültiger Eintrag zur Libero-Hinausstellung");
 }
 for(const team of ["EVV","Gegner"]){
  const ids=entries?.[team],own=team==="EVV";
  const original=own?match.liberoIds:match.opponentTeam?.liberos||[];
  const added=redesignations(match.events,team);
  const lineup=own?match.lineup:match.opponentTeam?.lineup||[];
  const registered=[...original,...added];
  const known=id=>own?!!byId(id):Object.hasOwn(match.opponentTeam?.players||{},id);
  if(new Set(registered).size!==registered.length||added.some(id=>!known(id)||lineup.includes(id))||
     (added.length&&(!original.length||!original.every(id=>ids?.includes(id))||!added.slice(0,-1).every(id=>ids?.includes(id)))))
   throw Error("Ungültige Libero-Neubenennung");
  const current=own?match.liberoOnCourt:match.opponentTeam?.replacement?.libero;
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!registered?.includes(id)||id===current))
   throw Error("Ungültige Angaben zur Spielunfähigkeit");
  if(current&&liberoExpelled(team,current,match))throw Error("Hinausgestellter Libero steht auf dem Feld");
 }
}
function saveLocal(){
 if(invalidLocalSave)return;
 try{localStorage.setItem(STORE_KEY,JSON.stringify({st:packMatch(),opponent}))}
 catch(e){toast("Speicher voll: Bitte Backup exportieren")}
}
const isRecord=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const nonNegativeInteger=value=>Number.isSafeInteger(value)&&value>=0;
const validRotation=value=>Number.isInteger(value)&&value>=1&&value<=6;
const validLineup=ids=>Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6&&ids.every(id=>byId(id)&&byId(id).role!=="L");
function migratedRoles(lineup,saved){
 const available=new Set(ROLES),roles={};
 for(const id of lineup){
  const role=(isRecord(saved)&&saved[id])||byId(id).role;
  const options=role==="AA"?["AA1","AA2"]:role==="D/AA"?["D","AA1","AA2"]:[role];
  const chosen=options.find(option=>available.has(option));
  if(chosen){roles[id]=chosen;available.delete(chosen)}
 }
 for(const id of lineup){
  if(!roles[id]){
   const chosen=available.values().next().value;
   roles[id]=chosen;available.delete(chosen);
  }
 }
 return roles;
}
function migrateUndo(match){
 // Old position numbers describe the current court, so legacy matches load at opponent R1.
 const rotations=new Array(match.rallies.length+1);
 rotations[match.rallies.length]=match.oppRot;
 for(let i=match.rallies.length-1;i>=0;i--){
  const rally=match.rallies[i],next=rotations[i+1];
  rotations[i]=rally.winner==="Gegner"&&rally.servingBefore===true?(next===1?6:next-1):next;
 }
 return match.rallyUndo.flatMap(entry=>{
  if(!isRecord(entry)||!nonNegativeInteger(entry.e)||!nonNegativeInteger(entry.o)||!validRotation(entry.rot)||typeof entry.serving!=="boolean")return [];
  const rallyCount=entry.rallyCount??entry.rallies?.length,markCount=entry.markCount??entry.marks?.length,eventCount=entry.eventCount??entry.events?.length;
  if(![rallyCount,markCount,eventCount].every(nonNegativeInteger)||
     rallyCount>match.rallies.length||markCount>match.marks.length||eventCount>match.events.length)return [];
  const kind=["scoreCorrection","penalty"].includes(entry.kind)?entry.kind:"rally";
  return [{kind,e:entry.e,o:entry.o,rot:entry.rot,oppRot:validRotation(entry.oppRot)?entry.oppRot:rotations[rallyCount],opponentReplacement:entry.opponentReplacement||null,
   serving:entry.serving,rallyCount,markCount,eventCount,liberoOnCourt:entry.liberoOnCourt,liberoReplacedId:entry.liberoReplacedId,
   liberoActive:entry.liberoActive,liberoPendingReturn:entry.liberoPendingReturn}];
 });
}
function validateSubState(start,lineup,pairs,used,count){
 if(!isRecord(pairs)||!Array.isArray(used)||!nonNegativeInteger(count)||count>6||
    used.length%2||new Set(used).size!==used.length||count!==used.length+Object.keys(pairs).length)return false;
 // EVV stores substitute then starter, the opponent stores the same pair in reverse.
 for(let i=0;i<used.length;i+=2){
  if(start.includes(used[i])===start.includes(used[i+1]))return false;
 }
 if(used.some(id=>!start.includes(id)&&lineup.includes(id)))return false;
 // Older EVV saves can contain a second exit of a returned starter. Keep the
 // actual lineup and consumed changes, but never offer that starter again.
 const changed=lineup.filter((id,i)=>id!==start[i]);
 return changed.length===Object.keys(pairs).length&&
  changed.every(id=>!start.includes(id)&&pairs[id]===start[lineup.indexOf(id)]);
}
function validatedMatch(saved){
 if(!isRecord(saved)||!validLineup(saved.lineup)||!Array.isArray(saved.rallies)||!Array.isArray(saved.sets))throw Error("Kein gültiger QuickScout-Spielstand");
 const match={...fresh(),...saved};
 match.evvJerseys=validatedEvvJerseys(id=>match.evvJerseys?.[id]);
 if(![match.e,match.o].every(nonNegativeInteger)||!Number.isInteger(match.set)||match.set<1||match.set>5||
    !validRotation(match.rot)||!validRotation(match.oppRot)||typeof match.serving!=="boolean"||typeof match.started!=="boolean")throw Error("Ungültiger Spielstand oder Aufschlagzustand");
 for(const key of ["rallies","marks","events","sets"]){
  if(!Array.isArray(match[key])||!match[key].every(isRecord))throw Error("Ungültige Spielhistorie");
 }
 const validRally=rally=>isRecord(rally)&&(rally.chain==null||(Array.isArray(rally.chain)&&rally.chain.every(isRecord)));
 if(!match.rallies.every(validRally))throw Error("Ungültige Ballwechselhistorie");
 for(const set of match.sets){
  if(!Array.isArray(set.rallies)||!set.rallies.every(validRally)||
     (set.marks!=null&&(!Array.isArray(set.marks)||!set.marks.every(isRecord))))throw Error("Ungültiger gespeicherter Satz");
 }
 match.roles=migratedRoles(match.lineup,saved.roles);
 if(match.started||match.setStart!=null){
  const start=match.setStart??{};
  if(!isRecord(start)||(start.rot!=null&&!validRotation(start.rot)))throw Error("Ungültige Startrotation");
  // A penalty before the first rally can already change service and rotation.
  const first=match.events.find(e=>e.type==="penalty"&&e.set===match.set&&e.rally===0)||match.rallies[0];
  const initialRot=first?.rotation??first?.rot;
  const rot=start.rot??(validRotation(initialRot)?initialRot:match.rot);
  const serving=typeof start.serving==="boolean"?start.serving:
   typeof first?.servingBefore==="boolean"?first.servingBefore:!first?match.serving:undefined;
  // A substitute occupies the same base slot and role as the original starter.
  const lineup=start.lineup??match.lineup.map(id=>match.subPairs?.[id]??id);
  if(!validLineup(lineup))throw Error("Ungültige Startaufstellung");
  const roles=Object.fromEntries(lineup.map((id,i)=>[id,match.roles[match.lineup[i]]]));
  match.setStart={...start,rot,serving,lineup,roles:migratedRoles(lineup,{...roles,...start.roles})};
 }
 const liberoIds=Array.isArray(saved.liberoIds)?saved.liberoIds:[saved.liberoId||"amar","alex"];
 // Legacy setup allowed a registered libero to be used as a regular substitute.
 // Preserve the actual six and the consumed substitutions in that case.
 const regular=new Set([...match.lineup,...(match.setStart?.lineup||[]),...(Array.isArray(match.subUsed)?match.subUsed:[])]);
 match.liberoIds=[...new Set(liberoIds.filter(id=>byId(id)&&!regular.has(id)))].slice(0,2);
 if(![...match.liberoIds,...redesignations(match.events,"EVV")].includes(match.liberoOnCourt)||!match.lineup.includes(match.liberoReplacedId)){
  match.liberoOnCourt="";match.liberoReplacedId="";match.liberoActive=false;match.liberoPendingReturn=false;
 }
 if(!validateSubState(match.setStart?.lineup||match.lineup,match.lineup,match.subPairs,match.subUsed,match.subCount)||
    match.subUsed.some(id=>!byId(id)||byId(id).role==="L"))throw Error("Ungültige EVV-Wechseldaten");
 for(const key of ["receiveIds","rallyUndo","opponentSketchMarks"]){
  if(!Array.isArray(match[key]))match[key]=[];
 }
 for(const key of ["receivePlans","tacticPositions","opponentPositions","sixBoards"]){
  if(!isRecord(match[key]))match[key]={};
 }
 match.rallyUndo=migrateUndo(match);
 return match;
}
function applySavedMatch(saved,other,savedRoster,confirmImport){
 const match=validatedMatch(unpackMatch(saved));
 if(saved.teams)savedRoster=Object.values(saved.teams.EVV.players);
 if(!isRecord(other)||typeof other.name!=="string")throw Error("Ungültige Gegnerdaten");
 const savedOpponent={...other,liberos:Array.isArray(other.liberos)?other.liberos:[other.libero||"#","#"],
  receivers:Array.isArray(other.receivers)?other.receivers:[]};
 if(match.started||match.opponentTeam)match.opponentTeam=readOpponentTeam(match.opponentTeam,savedOpponent,redesignations(match.events,"Gegner"));
 validateAvailability(match);
 if(confirmImport&&!confirm("Aktuellen Spielstand durch Backup ersetzen? Bitte vorher exportieren."))return false;
 for(const rally of [...match.sets.flatMap(set=>set.rallies),...match.rallies]){
  if(["Defense","OpponentDefense"].includes(rally.event)&&rally.result==="DIRECT_ERROR"){
   creditAttackOnDefenseError(rally.chain||[],rally.winner);
  }
 }
 st=match;opponent=savedOpponent;
 if(Array.isArray(savedRoster)){
  for(const entry of savedRoster){
   if(entry?.role!=="L")continue;
   const player=byId(entry.id);
   if(player?.role==="L")player.name=sanitizeLiberoName(entry.name)||player.name;
  }
 }
 checkEnd();
 if(st.started)syncLiberoRotation();
 return true;
}
function loadLocal(){
 let raw;
 try{
  raw=localStorage.getItem(STORE_KEY)??localStorage.getItem(LEGACY_STORE_KEY);
  if(raw==null)return false;
  const saved=JSON.parse(raw);
  return applySavedMatch(saved.st,saved.opponent??opponent,saved.roster);
 }catch(e){
  invalidLocalSave=raw!=null;
  return false;
 }
}
function rotate(){st.rot=ROT_NEXT[st.rot]||st.rot}
function liberoReplacementEligible(id){
 const pos=courtPos(id);
 return [5,6].includes(pos)||(pos===1&&!st.serving);
}
function syncLiberoRotation(){
 if(!st.liberoActive)return;
 st.liberoActive=liberoEligible();
 st.liberoPendingReturn=!st.liberoActive;
}

function liberoCandidates(){
 const eligible=st.lineup.filter(liberoReplacementEligible);
 const middle=id=>roleOf(id).startsWith("MB");
 return [...eligible.filter(middle),...eligible.filter(id=>!middle(id))];
}

function redesignations(events,team){
 return Array.isArray(events)?events.filter(event=>event?.team===team&&["libero","liberoRedesignation"].includes(event.type)&&event.redesignatedLibero)
  .map(event=>event.redesignatedLibero):[];
}
function registeredLiberos(team){
 const original=team==="EVV"?st.liberoIds:st.opponentTeam?.liberos;
 return [...(original||[]),...redesignations(st.events,team)];
}
function liberoExpelled(team,id,match=st){
 return !!id&&match.events.some(event=>event.team===team&&event.set===match.set&&event.expelledLibero===id&&
  ["libero","liberoExpulsion"].includes(event.type));
}
function liberoUnavailable(team,id){
 return st.unavailableLiberos[team].includes(id)||liberoExpelled(team,id);
}
function liberoAvailabilityLabel(team,id){
 if(st.unavailableLiberos[team].includes(id))return " (spielunfähig)";
 return liberoExpelled(team,id)?" (bis Satzende hinausgestellt)":"";
}
function canRedesignateLibero(team,failed){
 const registered=registeredLiberos(team),unavailable=st.unavailableLiberos[team];
 const replaced=failed||expelledLiberoForRedesignation(team);
 return registered.length>0&&registered.every(id=>id===replaced||unavailable.includes(id));
}
function expelledLiberoForRedesignation(team){
 const eligible=registeredLiberos(team).filter(id=>!st.unavailableLiberos[team].includes(id));
 return eligible.length===1&&liberoExpelled(team,eligible[0])?eligible[0]:null;
}
function liberoRedesignationCandidates(team,failed){
 if(!canRedesignateLibero(team,failed))return [];
 const registered=registeredLiberos(team);
 const own=team==="EVV";
 const lineup=own?st.lineup:st.opponentTeam.lineup;
 const players=own?roster:Object.values(st.opponentTeam.players);
 return players.filter(player=>!lineup.includes(player.id)&&!registered.includes(player.id)&&player.role!=="L")
  .filter(player=>/^\d+$/.test(own?jersey(player.id):player.number));
}
function liberoRedesignationForm(prefix,candidates,label,direct){
 if(!candidates.length)return "";
 return `<div class="liberoRedesignation"><label>Neuer Libero<select id="${prefix}RedesignationId">${candidates.map(player=>
  `<option value="${esc(player.id)}">${esc(label(player.id))}</option>`).join("")}</select></label>
  <label class="liberoRedesignationCheck"><input id="${prefix}RedesignationConfirmed" type="checkbox"> Spieler steht im Spielbericht. Neubenennung bei der Spielleitung gemeldet.</label>
  <button id="${prefix}Redesignate">${direct?"Neuen Libero benennen und sofort einsetzen":"Neuen Libero benennen"}</button></div>`;
}
function liberoBenchOptions(prefix,team,current,label){
 const available=registeredLiberos(team).filter(id=>id!==current&&!liberoUnavailable(team,id));
 if(!available.length)return "";
 return `<details><summary>Libero auf der Bank melden</summary>
  <label>Libero<select id="${prefix}BenchLibero">${available.map(id=>`<option value="${esc(id)}">${esc(label(id))}</option>`).join("")}</select></label>
  <button id="${prefix}MarkUnavailable">Spielunfähigkeit bestätigen</button>
  <button id="${prefix}MarkExpelled">Hinausstellung bis Satzende bestätigen</button></details>`;
}
function bindLiberoAdministration(prefix,team,redraw,redesignate,bench){
 if(redesignate)$(prefix+"Redesignate").onclick=()=>{
  if(!$(prefix+"RedesignationConfirmed").checked)return toast("Spielbericht und Meldung bestätigen");
  redesignate($(prefix+"RedesignationId").value);
 };
 if(bench){
  const record=expelled=>{if(recordLiberoAdministration(team,$(prefix+"BenchLibero").value,false,expelled))redraw()};
  $(prefix+"MarkUnavailable").onclick=()=>record(false);
  $(prefix+"MarkExpelled").onclick=()=>record(true);
 }
}
function recordLiberoAdministration(team,id,redesignate,expelled=false,addedPlayer=null){
 if(!canRecordBetweenRallies())return false;
 const current=team==="EVV"?(st.liberoActive||st.liberoPendingReturn?st.liberoOnCourt:""):st.opponentTeam.replacement?.libero;
 const unavailable=st.unavailableLiberos[team];
 const expelledReplacement=redesignate?expelledLiberoForRedesignation(team):null;
 if(redesignate){
  if(current||!(addedPlayer?canRedesignateLibero(team):liberoRedesignationCandidates(team).some(player=>player.id===id)))return false;
  if(addedPlayer){
   st.opponentTeam.players[id]=addedPlayer;
   st.opponentTeam.nextId++;
  }
  if(expelledReplacement)unavailable.push(expelledReplacement);
 }else{
  if(id===current||!registeredLiberos(team).includes(id)||liberoUnavailable(team,id))return false;
  if(!expelled)unavailable.push(id);
 }
 const type=redesignate?"liberoRedesignation":expelled?"liberoExpulsion":"liberoUnavailable";
 const detail=redesignate?{redesignatedLibero:id,number:team==="EVV"?jersey(id):st.opponentTeam.players[id].number,
  ...(expelledReplacement?{unavailableLibero:expelledReplacement}:{}),...(addedPlayer?{addedOpponentPlayer:true}:{})}:
  expelled?{expelledLibero:id}:{unavailableLibero:id};
 st.events.push({type,team,set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,...detail});
 return true;
}
function liberoInjuryOptions(prefix,current,partner,alternate,redesignation=""){
 return `<details><summary>Spielunfähigkeit erfassen</summary>
   <p>${esc(current)} fällt für den Rest des Spiels aus. Wer übernimmt sofort?</p>
   <button id="${prefix}InjuryReturn">Feldspieler zurück · ${esc(partner)}</button>
   ${alternate?`<button id="${prefix}InjurySwitch">Zweiter Libero · ${esc(alternate)}</button>`:""}
  ${redesignation}</details>`;
}
function liberoExpulsionOptions(prefix,current,partner,alternate,redesignation=""){
 return `<details><summary>Hinausstellung erfassen</summary>
  <p>${esc(current)} ist bis zum Satzende hinausgestellt. Wer übernimmt sofort?</p>
  <button id="${prefix}ExpulsionReturn">Feldspieler zurück · ${esc(partner)}</button>
  ${alternate?`<button id="${prefix}ExpulsionSwitch">Zweiter Libero · ${esc(alternate)}</button>`:""}${redesignation}</details>`;
}

function applyLiberoReplacement(libero,replaced,injury=false,redesignate=false,expelled=false){
 const current=st.liberoActive||st.liberoPendingReturn?st.liberoOnCourt:"";
 if(current===libero)return false;
 const error=validateLiberoReplacement(libero,replaced,current,injury,redesignate,expelled);
 if(error){toast(error);return false}
 const player=current?st.liberoReplacedId:replaced;
 if(injury||(expelled&&redesignate))st.unavailableLiberos.EVV.push(current);
 st.events.push({type:"libero",team:"EVV",set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,rot:st.rot,pos:courtPos(player),
  libero:libero||current,replaced:player,action:libero?(current?"switch":"enter"):"return",previousPending:!!st.liberoPendingReturn,
  ...(current&&libero?{previousLibero:current}:{}),...(injury||(expelled&&redesignate)?{unavailableLibero:current}:{}),
  ...(expelled?{expelledLibero:current}:{}),
  ...(redesignate?{redesignatedLibero:libero,number:jersey(libero)}:{})});
 st.liberoOnCourt=libero;
 st.liberoReplacedId=libero?replaced:"";
 st.liberoActive=!!libero;
 st.liberoPendingReturn=false;
 return true;
}

function liberoSpacingError(team,injury){
 if(injury)return "";
 // FIVB 6.1.3: a penalty completes a rally for both teams' replacement intervals.
 const last=st.events.findLast(event=>event.set===st.set&&(
  event.type==="penalty"||(event.type==="libero"&&(event.team||"EVV")===team)
 ));
 return last?.type==="libero"&&last.rally>=st.rallies.length
  ?"Zwischen Libero-Ersetzungen muss ein Spielzug abgeschlossen sein":"";
}

function validateLiberoReplacement(libero,replaced,current,injury,redesignate,expelled){
 if(!st.started||view!=="live"||st.setEnded||draft.step||pendingMark)return "Libero-Ersetzung nur zwischen Ballwechseln im laufenden Satz";
 if(injury&&(!current||!st.liberoActive||st.liberoPendingReturn))return "Nur einen aktiven Libero als spielunfähig melden";
 if(expelled&&!current)return "Es steht kein Libero für diese Hinausstellung auf dem Feld";
 if(libero&&liberoUnavailable("EVV",libero))return "Dieser Libero ist derzeit nicht einsatzberechtigt";
 if(libero&&st.liberoPendingReturn)return "Zuerst die Rückkehr des ersetzten Spielers bestätigen";
 if(redesignate&&((!injury&&!expelled)||!liberoRedesignationCandidates("EVV",current).some(player=>player.id===libero)))return "Neubenennung derzeit nicht möglich";
 if(libero&&((!redesignate&&!registeredLiberos("EVV").includes(libero))||st.lineup.includes(libero)||!st.lineup.includes(replaced)||!liberoReplacementEligible(replaced)))return "Libero und berechtigten Hinterfeldspieler wählen";
 if(current&&replaced&&replaced!==st.liberoReplacedId)return "Zuerst den ursprünglich ersetzten Spieler zurücktauschen";
 return liberoSpacingError("EVV",injury||expelled);
}

function awardPoint(w){
 if(w==="EVV"){st.e++;if(!st.serving){st.serving=true;rotate()}}
 else{st.o++;if(st.serving){st.serving=false;st.oppRot=ROT_NEXT[st.oppRot]}}
 syncLiberoRotation();
 if(st.opponentTeam?.replacement){
  const active=st.opponentTeam.replacement;
  st.opponentTeam.replacement={...active,pending:!opponentLiberoEligible(opponentPosition(active.replaced))};
 }
}
function canAwardPenalty(){
 return canRecordBetweenRallies()&&!st.liberoPendingReturn&&!st.opponentTeam?.replacement?.pending;
}
function penaltyPoint(team){
 if(!canAwardPenalty()||!["EVV","Gegner"].includes(team))return;
 serveObservation=null;
 const prev=snapshot("penalty");
 st.rallyUndo.push(prev);
 awardPoint(team);
 const forced=st.liberoPendingReturn||st.opponentTeam?.replacement?.pending;
 st.events.push({type:"penalty",team,set:st.set,rally:st.rallies.length,before:`${prev.e}:${prev.o}`,after:`${st.e}:${st.o}`,
  servingBefore:prev.serving,rot:prev.rot,oppRot:prev.oppRot,forcedLiberoReturn:forced?team:null});
 checkEnd();closeModal();render();toast(`Strafpunkt für ${team} · ${st.e}:${st.o}`);
}
function commit(w,data={},mark=null){
 if(w!=="EVV"&&w!=="Gegner")throw new Error("Ungültiger Rallye-Sieger");
 if(!st.started||view!=="live")return toast("Rally nur in LIVE erfassen");
 if(st.setEnded||st.matchEnded)return toast("Satz ist beendet");
 if(st.liberoPendingReturn)return liberoPlanner();
 if(st.opponentTeam?.replacement?.pending)return editOpponentLibero();
 data=withServeObservation(data);
 serveObservation=null;
 st.rallyUndo.push(snapshot("rally"));
 const before=`${st.e}:${st.o}`,rb=st.rot,oppBefore=st.oppRot,sb=st.serving;
 const evvRoles=Object.fromEntries(active().map(id=>[id,id===st.liberoOnCourt&&st.liberoActive?"L":roleOf(id)]));
 const evvSetterPosition=currentSetterPosition();
 awardPoint(w);
 if(mark)st.marks.push(mark);
 data=Object.assign({},data,{winner:w,before,after:`${st.e}:${st.o}`,rotation:rb,opponentRotation:oppBefore,servingBefore:sb,phase:data.phase||(sb?"K2":"K1"),set:st.set,evvRoles,evvSetterPosition});
 st.rallies.push(data);draft={};clearDraftHistory();pendingMark=null;tab="rally";view="live";checkEnd();render();toast(`${w} ${before} → ${st.e}:${st.o}`)
}
function allRallies(){return st.sets.flatMap(s=>s.rallies).concat(st.rallies)}
function allMarks(){return st.sets.flatMap(s=>s.marks||[]).concat(st.marks)}
function active(){let ids=st.lineup.slice();if(st.liberoActive&&st.liberoOnCourt&&st.liberoReplacedId){ids=ids.filter(id=>id!==st.liberoReplacedId);ids.push(st.liberoOnCourt)}return ids}
function rotationSteps(from,to){let n=0,r=from;while(r!==to&&n<6){r=ROT_NEXT[r];n++}return n}
function rulePosition(lineup,id,startRotation,rotation){
 const slot=lineup.indexOf(id);
 return slot<0?null:(slot+6-rotationSteps(startRotation,rotation))%6+1;
}
function courtPos(id){
 if(st.liberoActive&&id===st.liberoOnCourt&&st.liberoReplacedId&&id!==st.liberoReplacedId)return courtPos(st.liberoReplacedId);
 return rulePosition(st.lineup,id,st.setStart?.rot||st.rot,st.rot);
}
function currentSetterPosition(){
 const setters=active().filter(id=>roleOf(id)==="Z");
 return setters.length===1?courtPos(setters[0]):null;
}
const RUNNER_LABELS=["I","II","III","IV","V","VI"];
function setterPositionLabel(position){
 return position?`Zuspieler P${position} · Läufer ${RUNNER_LABELS[position-1]}`:"Zuspielerposition offen";
}
function rotationMatrix(){
 return [1,2,3,4,5,6].map(pos=>({position:pos,player:playerAtPos(pos),row:[2,3,4].includes(pos)?"front":"back"}));
}
function liberoEligible(){
 return !!(st.liberoOnCourt&&st.liberoReplacedId&&registeredLiberos("EVV").includes(st.liberoOnCourt)&&
   !st.lineup.includes(st.liberoOnCourt)&&st.lineup.includes(st.liberoReplacedId)&&
   liberoReplacementEligible(st.liberoReplacedId));
}
function playerAtPos(pos){return active().find(id=>courtPos(id)===pos)||null}
function front(){return active().filter(id=>[2,3,4].includes(courtPos(id)))}
function receivers(){
 const on=active(), plan=(st.receivePlans||{})[st.rot];
 const libero=st.liberoActive&&on.includes(st.liberoOnCourt)?st.liberoOnCourt:null;
 const selected=Array.isArray(plan)?plan.filter(id=>on.includes(id)):[];
 const outside=on.filter(id=>/^AA/.test(roleOf(id)));
 const fallback=on.filter(id=>roleOf(id)==="D"||/^MB/.test(roleOf(id)));
 const fieldPlayers=on.filter(id=>roleOf(id)!=="Z");
 // Keep explicit choices, including older four-player plans, and fill with active players.
 return [...new Set([...(libero?[libero]:[]),...selected,...outside,...fallback,...fieldPlayers,...on])].slice(0,5);
}

const OPPONENT_ROLES=["?","AA","MB","D","Z","L"];
function cleanOpponentNumber(value){
 const number=String(value??"").replace(/^#/,"");
 return /^\d{1,5}$/.test(number)?number:"";
}
function validTeamReplacement(team,replacement,liberos=team.liberos){
 return replacement==null||(isRecord(replacement)&&liberos.includes(replacement.libero)&&
  team.lineup.includes(replacement.replaced)&&typeof replacement.pending==="boolean");
}
function readOpponentTeam(existing,legacy,redesignated=[]){
 if(existing){
  if(!isRecord(existing))throw Error("Ungültige Gegneraufstellung");
  const {players,start,lineup,liberos,replacement,nextId}=existing;
  const rosterValid=isRecord(players)&&Object.entries(players).every(([id,p])=>isRecord(p)&&p.id===id&&/^opp-\d+$/.test(id)&&typeof p.number==="string"&&/^\d{0,5}$/.test(p.number)&&OPPONENT_ROLES.includes(p.role));
  const hasPlayers=ids=>Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.every(id=>Object.hasOwn(players,id));
  if(!rosterValid||!hasPlayers(start)||start.length!==6||!hasPlayers(lineup)||lineup.length!==6||
    !hasPlayers(liberos)||liberos.length>2||liberos.some(id=>lineup.includes(id)||start.includes(id))||
    !Number.isSafeInteger(nextId)||nextId<9||Object.keys(players).some(id=>Number(id.slice(4))>=nextId)||
    !hasPlayers(existing.used)||existing.used.some(id=>liberos.includes(id)||(start.includes(id)&&!lineup.includes(id)))||
    !validateSubState(start,lineup,existing.pairs,existing.used,existing.subCount)||
    !validTeamReplacement(existing,replacement,[...liberos,...redesignated]))throw Error("Ungültige Gegneraufstellung");
  return existing;
 }
 const start=[1,2,3,4,5,6].map(p=>"opp-"+p);
 const players=Object.fromEntries(start.map((id,i)=>{
  const role=legacy.positionRoles?.[i+1];
  return [id,{id,number:cleanOpponentNumber(legacy.positionNumbers?.[i+1]),role:OPPONENT_ROLES.includes(role)?role:"?"}];
 }));
 const known=new Set(Object.values(players).map(p=>p.number));
 const liberos=[];
 for(const [index,entry] of (legacy.liberos||[]).slice(0,2).entries()){
  const number=cleanOpponentNumber(entry);
  if(!number||known.has(number))continue;
  const id="opp-"+(7+index);
  players[id]={id,number,role:"L"};
  known.add(number);liberos.push(id);
 }
 return {players,start,lineup:start.slice(),liberos,replacement:null,nextId:9,pairs:{},used:[],subCount:0};
}
function opponentTeam(){
 return st.opponentTeam||(st.opponentTeam=readOpponentTeam(null,opponent));
}
function opponentReceivers(){
 const fallback=opponent.receivers.filter(x=>x&&x!=="#"&&x!=="#?");
 if(!st.opponentTeam)return [...new Set(fallback)];
 const field=[1,2,3,4,5,6].map(opponentAt);
 const offField=new Set(Object.values(st.opponentTeam.players).filter(p=>!field.some(active=>active.id===p.id)).map(p=>"#"+p.number));
 const identified=field.filter(p=>["AA","L"].includes(p.role)&&p.number).map(p=>"#"+p.number);
 return [...new Set([...identified,...fallback.filter(n=>!offField.has(n))])];
}
function opponentSlot(position){
 const steps=rotationSteps(1,st.oppRot||1);
 return (position-1+steps)%6+1;
}
function opponentAt(position){
 const slot=opponentSlot(position);
 const team=st.opponentTeam;
 if(!team)return {number:opponent.positionNumbers?.[slot]||"",role:opponent.positionRoles?.[slot]||"?"};
 const id=team.lineup[slot-1],replacement=team.replacement;
 const libero=!!(replacement&&!replacement.pending&&replacement.replaced===id);
 const player=team.players[libero?replacement.libero:id];
 return {...player,role:libero?"L":player.role,libero};
}
function opponentPosition(id){
 if(!id)return null;
 return rulePosition(st.opponentTeam.lineup,id,1,st.oppRot);
}
function opponentLiberoEligible(position){
 return [5,6].includes(position)||(position===1&&st.serving);
}
function nextOpponentSet(start){
 const team=opponentTeam();
 team.start=start;
 team.lineup=start.slice();
 team.replacement=null;
 team.pairs={};team.used=[];team.subCount=0;
}
function opponentNumberTaken(team,number,id){
 return !!number&&Object.values(team.players).some(p=>p.id!==id&&p.number===number);
}
// Auch gleichzeitige Nummerntausche nur einmal auf die Eingaben aus dem Setup anwenden.
function updateOpponentHints(team,ids,numbers){
 const changed=new Map();
 ids.forEach((id,index)=>{
  const previous=team.players[id].number;
  if(previous&&previous!==numbers[index])changed.set("#"+previous,"#"+(numbers[index]||"?"));
 });
 if(!changed.size)return;
 const corrected=hint=>changed.get(hint)||hint;
 opponent.setter=corrected(opponent.setter);
 opponent.receivers=opponent.receivers.map(corrected);
 opponent.liberos=opponent.liberos.map(corrected);
}
function opponentSetter(){
 const positions=[1,2,3,4,5,6].map(opponentAt);
 const setters=positions.filter(p=>p.role==="Z");
 if(setters.length===1)return setters[0].number?"#"+setters[0].number:"#?";
 if(setters.length>1)return "#?";
 return opponent.setter;
}
function editOpponentPlayer(position,back=()=>opponentCourt(true)){
 if(!canRecordBetweenRallies())return toast("Gegnerdaten nur zwischen Ballwechseln bearbeiten");
 const team=opponentTeam(),{id,number,role}=opponentAt(position);
 const isLibero=registeredLiberos("Gegner").includes(id);
 const choices=isLibero?["L"]:OPPONENT_ROLES;
 modal(`<h2>Gegner · P${position}</h2><label>Trikotnummer<input id="oppPlayerNumber" inputmode="numeric" maxlength="5" value="${esc(number)}"></label><label>Rolle<select id="oppPlayerRole">${choices.map(r=>`<option value="${r}" ${r===role?"selected":""}>${r}</option>`).join("")}</select></label><div class="grid2"><button id="cancelOppPlayer">Abbrechen</button><button id="saveOppPlayer" class="primary">Speichern</button><button id="oppPlayerSub">Regulärer Wechsel</button><button id="oppPlayerLibero">Libero verwalten</button></div>${opponentHistory()}`);
 $("cancelOppPlayer").onclick=back;
 $("oppPlayerSub").onclick=()=>editOpponentSub(position,back);
 $("oppPlayerLibero").onclick=()=>editOpponentLibero(position,back);
 $("saveOppPlayer").onclick=()=>{
  if(!canRecordBetweenRallies())return;
  const nextNumber=$("oppPlayerNumber").value.trim();
  const nextRole=$("oppPlayerRole").value;
  if(!/^\d{0,5}$/.test(nextNumber))return toast("Trikotnummer als Zahl eingeben");
  if(opponentNumberTaken(team,nextNumber,id))return toast("Trikotnummer ist bereits vergeben");
  if(!choices.includes(nextRole))return;
  updateOpponentHints(team,[id],[nextNumber]);
  team.players[id]={id,number:nextNumber,role:isLibero?team.players[id].role:nextRole};
  render();back();
 };
}
function opponentHistory(){
 const events=st.events.filter(event=>event.team==="Gegner"&&event.set===st.set&&
  ["sub","libero","liberoUnavailable","liberoExpulsion","liberoRedesignation"].includes(event.type));
 if(!events.length)return "";
 return `<h3>Wechselhistorie</h3><ul>${events.map(e=>{
  const label=e.label||(e.redesignatedLibero?"Neuer Libero · ":e.expelledLibero?"Bis Satzende hinausgestellt · ":"Spielunfähig · ")+
   opponentPlayerLabel(st.opponentTeam.players[e.redesignatedLibero||e.expelledLibero||e.unavailableLibero]);
  return `<li>${esc(e.score)}${e.pos?" · P"+esc(e.pos):""} · ${esc(label)}</li>`;
 }).join("")}</ul>`;
}
function opponentEvent(type,position,label,detail){
 st.events.push({type,team:"Gegner",set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,rot:st.oppRot,pos:position,label,...detail});
}
function opponentPlayerLabel(player){return player?.number?"#"+player.number:"Nr. unbekannt"}
function editOpponentSub(position,back,cancel=()=>editOpponentPlayer(position,back)){
 if(!canRecordBetweenRallies())return toast("Gegnerwechsel nur zwischen Ballwechseln erfassen");
 const team=opponentTeam(),slot=opponentSlot(position)-1,out=team.lineup[slot];
 const returning=team.pairs[out]||"";
 if(returning&&registeredLiberos("Gegner").includes(returning))return toast("Rückwechselpartner ist als Libero neu benannt");
 if(team.replacement?.replaced===out)return toast("Zuerst die Libero-Rückkehr erfassen");
 if(team.subCount>=6)return toast("Gegner: sechs reguläre Wechsel verbraucht");
 if(team.used.includes(out))return toast("Einsatz des Startspielers bereits abgeschlossen");
 const options=OPPONENT_ROLES.filter(role=>role!=="L");
 const form=returning?`<p>Rückwechsel mit ${esc(opponentPlayerLabel(team.players[returning]))}.</p>`:
  `<label>Trikotnummer eingewechselt<input id="oppSubNumber" inputmode="numeric" maxlength="5"></label><label>Rolle<select id="oppSubRole">${options.map(role=>`<option value="${role}" ${team.players[out].role===role?"selected":""}>${role}</option>`).join("")}</select></label>`;
 modal(`<h2>Gegnerwechsel P${position} · ${esc(opponentPlayerLabel(team.players[out]))} raus</h2><p>${team.subCount} von 6 regulären Wechseln</p>${form}<div class="grid2"><button id="oppSubCancel">Abbrechen</button><button id="oppSubSave" class="primary">${returning?"Rückwechsel erfassen":"Wechsel erfassen"}</button></div>`);
 $("oppSubCancel").onclick=cancel;
 $("oppSubSave").onclick=()=>{
  if(!canRecordBetweenRallies()||team.lineup[slot]!==out)return;
  let inn=returning;
  if(!returning){
   const number=$("oppSubNumber").value.trim(),role=$("oppSubRole").value;
   if(!/^\d{1,5}$/.test(number)||!options.includes(role))return toast("Trikotnummer und Rolle des Ersatzspielers prüfen");
   const existing=Object.values(team.players).find(p=>p.number===number);
   if(existing&&(registeredLiberos("Gegner").includes(existing.id)||team.start.includes(existing.id)||team.lineup.includes(existing.id)||team.used.includes(existing.id)||existing.role==="L"))return toast("Spieler für diesen Wechsel nicht verfügbar");
   inn=existing?.id||"opp-"+team.nextId++;
   team.players[inn]={id:inn,number,role};
   team.pairs[inn]=out;
  }else{
   delete team.pairs[out];
   team.used.push(inn,out);
  }
  team.lineup[slot]=inn;
  team.subCount++;
  const label=`${opponentPlayerLabel(team.players[out])} raus → ${opponentPlayerLabel(team.players[inn])} rein`;
  opponentEvent("sub",position,label,{out,inn,basePos:slot+1,return:!!returning});
  render();back();
 };
}
function editOpponentLibero(position,back=()=>opponentCourt(true)){
 if(!canRecordBetweenRallies())return toast("Libero-Ersetzung nur zwischen Ballwechseln");
 const team=opponentTeam(),active=team.replacement;
 const eligible=[1,2,3,4,5,6].filter(opponentLiberoEligible).sort((a,b)=>Number(opponentAt(b).role==="MB")-Number(opponentAt(a).role==="MB"));
 const candidates=active?[opponentPosition(active.replaced)]:eligible;
 const target=active?candidates[0]:eligible.includes(position)?position:eligible[0];
 const unavailable=st.unavailableLiberos.Gegner;
 const players=registeredLiberos("Gegner").filter(id=>id!==active?.libero&&!liberoUnavailable("Gegner",id));
 const labelFor=id=>opponentPlayerLabel(team.players[id]);
 const direct=!!active&&!active.pending;
 const redesignation=liberoRedesignationForm("oppL",!active||direct?liberoRedesignationCandidates("Gegner",active?.libero):[],labelFor,direct);
 const newCandidateForm=prefix=>`<details class="liberoRedesignation">
  <summary>Ersatzspieler aus dem Spielbericht erfassen</summary>
  <label>Trikotnummer<input id="${prefix}NewNumber" inputmode="numeric" maxlength="5"></label>
  <label class="liberoRedesignationCheck"><input id="${prefix}NewConfirmed" type="checkbox"> Spieler steht im Spielbericht. Neubenennung bei der Spielleitung gemeldet.</label>
  <button id="${prefix}NewRedesignate">${direct?"Erfassen, benennen und sofort einsetzen":"Erfassen und als Libero benennen"}</button></details>`;
 const newCandidate=(!active||direct)&&canRedesignateLibero("Gegner",active?.libero)?newCandidateForm("oppL"):"";
 const expulsionCandidate=direct&&newCandidate?newCandidateForm("oppLExp"):"";
 const expulsionRedesignation=direct?liberoRedesignationForm("oppLExp",liberoRedesignationCandidates("Gegner",active.libero),labelFor,true):"";
 const bench=liberoBenchOptions("oppL","Gegner",active?.libero,labelFor);
 const injury=direct?liberoInjuryOptions("oppL",labelFor(active.libero),labelFor(active.replaced),players.length?labelFor(players[0]):"",redesignation+newCandidate):"";
 const expulsion=active?liberoExpulsionOptions("oppL",labelFor(active.libero),labelFor(active.replaced),direct&&players.length?labelFor(players[0]):"",expulsionRedesignation+expulsionCandidate):"";
 const registration=Array.from({length:2},(_,i)=>`<label>Libero ${i+1}${liberoAvailabilityLabel("Gegner",team.liberos[i])} · Trikotnummer<input id="oppLReg${i}" inputmode="numeric" maxlength="5" value="${esc(team.players[team.liberos[i]]?.number||"")}"></label>`).join("");
 const canEnter=!active&&players.length>0;
 const canSwitch=direct&&players.length>0;
 const summary=active
  ?`${active.pending?"Rückkehr fällig · ":""}P${target} · ${labelFor(active.libero)} für ${labelFor(active.replaced)}`
  :"Kein Libero auf dem Feld";
 const liberoChoice=players.length===1
  ?`<p>Libero · ${esc(labelFor(players[0]))}</p><input id="oppLId" type="hidden" value="${esc(players[0])}">`
  :`<label>Libero<select id="oppLId">${players.map(id=>`<option value="${esc(id)}">${esc(labelFor(id))}</option>`).join("")}</select></label>`;
 const entry=canEnter?`<div class="grid2">${liberoChoice}
  <label>Feldspieler<select id="oppLPos">${candidates.map(p=>`<option value="${p}" ${p===target?"selected":""}>P${p} · ${esc(labelFor(team.lineup[opponentSlot(p)-1]))}</option>`).join("")}</select></label></div>
  <button id="oppLEnter" class="primary">Libero einsetzen</button>`:"";
 const onCourt=active?`<div${canSwitch?' class="grid2"':""}><button id="oppLReturn" class="primary">${esc(labelFor(active.replaced))} zurück aufs Feld</button>
  ${canSwitch?`<button id="oppLEnter">Zu ${esc(labelFor(players[0]))} wechseln</button>`:""}</div>`:"";
 const history=opponentHistory();
 modal(`<h2>Gegner-Libero · Satz ${st.set}</h2><p>${esc(summary)}</p>${entry}${onCourt}
  <details${team.liberos.length?"":" open"}><summary>Libero-Meldung</summary><div class="grid2">${registration}</div><button id="oppLRegister">Meldung speichern</button></details>
  ${injury}${expulsion}${bench}${!active&&(redesignation||newCandidate)?`<details><summary>Neuen Libero benennen</summary>${redesignation}${newCandidate}</details>`:""}
  ${history?`<details><summary>Wechselhistorie</summary>${history}</details>`:""}<button id="oppLCancel">Schließen</button>`);
 $("oppLCancel").onclick=back;
 $("oppLRegister").onclick=()=>{
  if(!canRecordBetweenRallies())return;
  const numbers=[0,1].map(i=>$("oppLReg"+i).value.trim()),kept=numbers.filter(Boolean);
  if(numbers.some(n=>!/^\d{0,5}$/.test(n))||new Set(kept).size!==kept.length)return toast("Unterschiedliche Trikotnummern eingeben");
  if((unavailable.length||st.events.some(event=>event.team==="Gegner"&&event.expelledLibero))&&
     numbers.some((number,i)=>!!number!==!!team.liberos[i]))return toast("Nach Ausfall oder Hinausstellung nur gemeldete Trikotnummern korrigieren");
  if(numbers.some((number,i)=>opponentNumberTaken(team,number,team.liberos[i])))return toast("Trikotnummer ist bereits vergeben");
  if(team.liberos.some((id,i)=>!numbers[i]&&(st.rallies.length||id===active?.libero||unavailable.includes(id))))return toast("Gemeldeten Libero im laufenden Satz beibehalten");
  const old=team.liberos.slice();
  updateOpponentHints(team,old,numbers);
  team.liberos=numbers.flatMap((number,i)=>{
   if(!number){if(old[i])delete team.players[old[i]];return []}
   const id=old[i]||"opp-"+team.nextId++;
   team.players[id]={id,number,role:"L"};
   return [id];
  });
  opponent.liberos=team.liberos.map(id=>"#"+team.players[id].number);
  render();editOpponentLibero(position,back);
 };
 const addCandidate=player=>{
  team.players[player.id]=player;
  team.nextId++;
 };
 const record=(id,pos,injured=false,redesignate=false,addedPlayer=null,expelled=false)=>{
  if(!canRecordBetweenRallies()||team.replacement!==active)return;
  if(injured&&(!active||active.pending))return toast("Nur einen aktiven Libero als spielunfähig melden");
  if(expelled&&!active)return;
  if(id&&liberoUnavailable("Gegner",id))return toast("Dieser Libero ist derzeit nicht einsatzberechtigt");
  const error=liberoSpacingError("Gegner",injured||expelled);
  if(error)return toast(error);
  if(redesignate&&((!injured&&!expelled)||!(addedPlayer?canRedesignateLibero("Gegner",active?.libero):liberoRedesignationCandidates("Gegner",active?.libero).some(player=>player.id===id))))return toast("Neubenennung derzeit nicht möglich");
  if(id&&((!redesignate&&!players.includes(id))||!opponentLiberoEligible(pos)||active?.pending||(active&&pos!==target)))return toast("Ersetzung nur auf einer zulässigen Hinterfeldposition");
  const replaced=team.lineup[opponentSlot(pos)-1],kind=id?(active?"switch":"enter"):"return";
  const reason=expelled?labelFor(active.libero)+" hinausgestellt · ":injured?labelFor(active.libero)+" spielunfähig · ":"";
  const label=`${reason}${addedPlayer?opponentPlayerLabel(addedPlayer):labelFor(id||active.libero)} · ${redesignate?"neu benannt und eingesetzt":id?(active?"Libero-Wechsel":"Libero-Eintritt"):"Rückkehr des Feldspielers"}`;
  if(addedPlayer)addCandidate(addedPlayer);
  if(injured||(expelled&&redesignate))unavailable.push(active.libero);
  opponentEvent("libero",pos,label,{libero:id||active.libero,replaced,action:kind,previousPending:!!active?.pending,
   ...(active&&id?{previousLibero:active.libero}:{}),...(injured||(expelled&&redesignate)?{unavailableLibero:active.libero}:{}),...(redesignate?{redesignatedLibero:id,number:team.players[id].number}:{}),
   ...(expelled?{expelledLibero:active.libero}:{}),
   ...(addedPlayer?{addedOpponentPlayer:true}:{})});
  team.replacement=id?{libero:id,replaced,pending:false}:null;
  render();back();
 };
 const redraw=()=>{render();editOpponentLibero(position,back)};
 const registerNewCandidate=(prefix,expelled)=>{
  if(!canRecordBetweenRallies()||st.opponentTeam!==team||team.replacement!==active||!canRedesignateLibero("Gegner",active?.libero))return;
  if(!$(prefix+"NewConfirmed").checked)return toast("Spielbericht und Meldung bestätigen");
  const number=cleanOpponentNumber($(prefix+"NewNumber").value.trim());
  if(!number)return toast("Trikotnummer aus dem Spielbericht eingeben");
  if(Object.values(team.players).some(player=>player.number&&Number(player.number)===Number(number)))return toast("Trikotnummer ist bereits vergeben");
  const player={id:"opp-"+team.nextId,number,role:"?"};
  if(direct)return record(player.id,target,!expelled,true,player,expelled);
  if(recordLiberoAdministration("Gegner",player.id,true,false,player))redraw();
 };
 if(newCandidate)$("oppLNewRedesignate").onclick=()=>registerNewCandidate("oppL",false);
 if(expulsionCandidate)$("oppLExpNewRedesignate").onclick=()=>registerNewCandidate("oppLExp",true);
 if(expulsionRedesignation)bindLiberoAdministration("oppLExp","Gegner",redraw,id=>record(id,target,false,true,null,true),false);
 bindLiberoAdministration("oppL","Gegner",redraw,redesignation&&(id=>{
  if(direct)record(id,target,true,true);
  else if(recordLiberoAdministration("Gegner",id,true))redraw();
 }),bench);
 if(canEnter)$("oppLEnter").onclick=()=>record($("oppLId").value,Number($("oppLPos").value));
 if(canSwitch)$("oppLEnter").onclick=()=>record(players[0],target);
 if(active)$("oppLReturn").onclick=()=>record("",target);
 if(injury){
  $("oppLInjuryReturn").onclick=()=>record("",target,true);
  if(players.length)$("oppLInjurySwitch").onclick=()=>record(players[0],target,true);
 }
 if(expulsion){
  $("oppLExpulsionReturn").onclick=()=>record("",target,false,false,null,true);
  if(direct&&players.length)$("oppLExpulsionSwitch").onclick=()=>record(players[0],target,false,false,null,true);
 }
}
function attackers(){return active().filter(id=>{const p=byId(id);return p&&roleOf(id)!=="Z"&&p.role!=="L"&&!st.liberoIds.includes(id)})}
function roleBaseRoute(id){
 const r=roleOf(id);
 if(r.startsWith("MB"))return "III";
 if(r==="D"||r.startsWith("D/"))return "II";
 if(r.startsWith("AA"))return "IV";
 return null
}
function attackContext(){
 // K1 directly after reception is side-out; every later EVV attack in the rally is transition.
 const ch=draft.chain||[];
 const hasReception=ch.some(x=>x.side==="EVV"&&x.type==="Reception");
 const evvAttacks=ch.filter(x=>x.side==="EVV"&&x.type==="Attack").length;
 const hasDefense=ch.some(x=>x.side==="EVV"&&x.type==="Defense");
 return hasReception&&!hasDefense&&evvAttacks===0?"K1":"TRANSITION"
}
function attackRoutesFor(id,context=attackContext()){
 const pos=courtPos(id), base=roleBaseRoute(id);
 if(!pos||!base)return [];
 // Front row: normal role lane. Back row: only legal back-row lanes are offered.
 if([2,3,4].includes(pos))return [base];
 if(pos===1)return ["I"];
 if(pos===6)return ["PIPE"];
 // P5 is not auto-mapped to a front-row lane; avoids the old false assignment.
 return []
}
function attackOptions(context=attackContext()){
 return attackers().flatMap(id=>attackRoutesFor(id,context).map(zone=>({id,zone,pos:courtPos(id),context})))
}
function attackCandidates(target){return attackOptions().filter(x=>x.zone===target)}
function setupUI(){
 [1,2].forEach(i=>{const selected=st.liberoIds[i-1]||"";const slot=$("evvLiberoSlot"+i);if(slot)slot.innerHTML=liberoCandidateOptions(selected);const el=$("evvLiberoName"+i);if(el)el.value=selected&&["amar","alex"].includes(selected)?nm(selected):""});setupLiberoSelectors();
 [1,2].forEach(i=>{$("evvLiberoSlot"+i).onchange=()=>setupLiberoSelectors($("evvLiberoOnCourt").value)});
 $("startSix").innerHTML=lineupEditor("ss",st.lineup);
 const repl=$("evvLiberoReplaces");if(repl){repl.innerHTML=`<option value="">Niemand</option>`+roster.filter(p=>p.role!=="L").map(p=>`<option value="${esc(p.id)}">${esc(p.name)} #${jersey(p.id)}</option>`).join("")}
 const jerseys=$("editEvvJerseysSetup");
 if(jerseys)jerseys.onclick=()=>editEvvJerseys();
}

function editEvvJerseys(selected){
 if(invalidLocalSave)return toast("Spielstand zuerst importieren oder ein neues Spiel beginnen");
 const rows=roster.map(({id,name,role})=>{
  const number=jersey(id);
  return `<label class="evv-jersey-row"><span>${esc(name)} · ${esc(st.started?roleOf(id):role)}</span><input id="evvJersey-${esc(id)}" aria-label="Trikotnummer ${esc(name)}" inputmode="numeric" maxlength="5" placeholder="Offen" value="${number==="?"?"":esc(number)}"></label>`;
 }).join("");
 modal(`<h2>EVV-Trikotnummern</h2><p class="small">Freie Felder bleiben offen. Trikotnummern können in einem Schritt getauscht werden.</p><form id="evvJerseyForm"><div class="evv-jersey-list">${rows}</div><div class="evv-jersey-footer"><p id="evvJerseyError" role="alert" class="small"></p><div class="grid2"><button type="button" id="cancelEvvJerseys">Abbrechen</button><button type="submit" id="saveEvvJerseys" class="primary">Speichern</button></div></div></form>`);
 if(selected)$("evvJersey-"+selected)?.focus?.();
 $("cancelEvvJerseys").onclick=closeModal;
 $("evvJerseyForm").onsubmit=event=>{
  event.preventDefault();
  try{
   st.evvJerseys=validatedEvvJerseys(id=>$("evvJersey-"+id).value);
  }catch(error){$("evvJerseyError").textContent=error.message;return}
  if(!st.started){
   document.querySelectorAll("#startSix option, #evvLiberoSlot1 option, #evvLiberoSlot2 option, #evvLiberoReplaces option").forEach(option=>{
    if(byId(option.value))option.textContent=`${nm(option.value)} #${jersey(option.value)}`;
   });
  }
  closeModal();render();toast("EVV-Trikotnummern gespeichert");
 };
}
function start(serv){
 if(invalidLocalSave){newMatch();return false}
 const picked=readLineupEditor("ss");if(!picked)return false;
 const slots=liberoSlotIds(),libero=$("evvLiberoOnCourt").value,replaced=$("evvLiberoReplaces").value;
 if(picked.ids.some(id=>slots.includes(id)))return toast("Libero kann nicht gleichzeitig Startspieler sein");
 if(!!libero!==!!replaced)return toast("Libero und ersetzten Spieler gemeinsam auswählen");
 const pos=picked.ids.indexOf(replaced)+1;
 if(libero&&(!slots.includes(libero)||!([5,6].includes(pos)||(pos===1&&!serv))))return toast("Für den Libero einen berechtigten Hinterfeldspieler wählen");
 if(!configureLiberoSlots(slots,readLiberoNames()))return;
 const liberos=st.liberoIds;
 st=freshWithPreferences();st.lineup=picked.ids;st.roles=picked.roles;st.liberoIds=liberos;
 opponent.name=$("oppName").value.trim()||"Gegner";
 opponent.setter="#"+($("oppSetter").value.trim()||"?");
 opponent.liberos=[1,2].map(i=>"#"+($("oppLibero"+i).value.trim()||"?"));
 opponent.receivers=[1,2,3,4].map(i=>"#"+($("oppR"+i).value.trim()||"?"));
 st.opponentTeam=readOpponentTeam(null,opponent);
 st.rot=parseInt($("startRotation").value.slice(1),10)||1;
 st.setStart={rot:st.rot,serving:serv,lineup:clone(st.lineup),roles:clone(st.roles)};
 st.serving=serv;st.started=true;
 if(libero)applyLiberoReplacement(libero,replaced);
 $("setup").classList.add("hidden");render();
}
function currentServerId(){const id=playerAtPos(1);return st.liberoIds.includes(id)?st.liberoReplacedId:id}
function currentServer(){
 if(!st.serving){
  const number=st.started?opponentAt(1).number:"";
  return number?`${opponent.name} #${number}`:opponent.name;
 }
 // Rotation number indexes current service turn; preserve selected six and substitutions.
 return nm(currentServerId()||"");
}
function timeoutCount(team,set=st.set){return (st.events||[]).filter(x=>x.type==='timeout'&&x.team===team&&Number(x.set)===Number(set)).length}
function timeoutSummary(){const count=t=>timeoutCount(t);return `Auszeiten S${st.set}: EVV ${Math.min(2,count("EVV"))}/2 · ${esc(opponent.name)} ${Math.min(2,count("Gegner"))}/2${count("EVV")>2||count("Gegner")>2?" · ⚠ Historische Auszeiten prüfen":""}`}
function renderHeader(){
 $("homeScore").textContent=st.e;$("oppScore").textContent=st.o;$("oppNameHead").textContent=opponent.name;$("setBadge").textContent=`S${st.set}${st.set===5?" · TB":""}`;$("rotationBadge").textContent=`EVV R${st.rot}`;
 const setterPosition=$("setterPosition");
 if(setterPosition){
  setterPosition.hidden=!st.started;
  setterPosition.textContent=st.started?setterPositionLabel(currentSetterPosition()):"";
 }
 $("phase").textContent=st.serving?"K2":"K1";$("serveText").textContent=st.serving?"EVV Aufschlag":"Gegner Aufschlag";$("serverText").textContent=`Aufschlag: ${currentServer()}`;
 $("lineups").innerHTML=`<div class="timeoutSummary" aria-live="polite">${timeoutSummary()}</div><div class="lineup"><b>EVV · aktive Sechs</b><div class="chips">${active().map(id=>`<span class="chip">P${courtPos(id)} · ${esc(nm(id))}${jersey(id)!=="?"?` #${esc(jersey(id))}`:""} · ${esc(roleOf(id))}</span>`).join("")}</div></div><div class="lineup"><b>${esc(opponent.name)} · R${st.oppRot}</b><div class="chips">${[4,3,2,5,6,1].map(pos=>{const player=opponentAt(pos);return `<span class="chip">P${pos} · ${player.number?`#${esc(player.number)}`:"Nr. offen"}${player.role!=="?"?` · ${esc(player.role)}`:""}</span>`}).join("")}</div></div>`
}
function renderNav(){
 const nums=[...st.sets.map(s=>s.set),st.set].filter((v,i,a)=>a.indexOf(v)===i);
 $("setNav").innerHTML=nums.map(n=>`<button data-view="${n}" class="${view===n?"primary":""}">S${n}</button>`).join("")+`<button data-view="live" class="${view==="live"?"primary":""}">LIVE</button><button data-view="match" class="${view==="match"?"primary":""}">MATCH</button>`;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{view=b.dataset.view==="live"||b.dataset.view==="match"?b.dataset.view:+b.dataset.view;render()})
}
const FIELD_POINTS={
 1:{x:0.8,y:0.8},2:{x:0.8,y:0.25},3:{x:0.5,y:0.25},
 4:{x:0.2,y:0.25},5:{x:0.2,y:0.8},6:{x:0.5,y:0.8}
};
const RULE_POSITIONS=[1,2,3,4,5,6];
let tacticsSelection={rotation:null,phase:"k1-pre",lane:"IV"};
let flowCourt,liveCourt,timeoutCourt,matchplanFocus;

function freshWithPreferences(){
 const match=fresh();
 if(st.tacticalDefaults)match.tacticalDefaults=clone(st.tacticalDefaults);
 if(st.matchplan)match.matchplan=clone(st.matchplan);
 if(st.evvJerseys)match.evvJerseys={...st.evvJerseys};
 return match;
}

function formationFor(rotation,phase,lane){
 const steps=rotationSteps(st.rot,rotation);
 const ownByPosition=Object.fromEntries(st.lineup.map(id=>{
  const position=(courtPos(id)-1-steps+6)%6+1;
  return [position,id];
 }));
 const roles=Object.fromEntries(RULE_POSITIONS.map(position=>[position,roleOf(ownByPosition[position])]));
 const liberoPosition=rotation===st.rot&&st.liberoActive?courtPos(st.liberoOnCourt):null;
 const k1=globalThis.EVV_FORMATIONS.k1(roles,liberoPosition);
 const k2=globalThis.EVV_FORMATIONS.k2(lane);
 const positions=(phase==="k1-pre"?k1?.preServe:phase==="k1-post"?k1?.postServe:phase==="k2"?k2?.positions:null)||FIELD_POINTS;
 const players=RULE_POSITIONS.flatMap(position=>{
  const evvId=liberoPosition===position?st.liberoOnCourt:ownByPosition[position];
  const other=opponentAt(position);
  return [
   {id:`p${position}`,team:"EVV",position,number:jersey(evvId),libero:evvId===st.liberoOnCourt,name:nm(evvId),...positions[position]},
   {id:`p${position}`,team:"Gegner",position,number:other.number||"?",role:other.role,libero:other.libero??other.role==="L",name:opponent.name,...FIELD_POINTS[position]},
  ];
 });
 return {k1,k2,players,positions};
}

function tacticsDrawingKey(formation,phase,rotation,lane){
 return [phase,formation.k1?.id||`R${rotation}`,phase==="k2"?lane:""].filter(Boolean).join(":");
}

function defaultTacticsDrawing(formation,phase){
 const point=p=>({x:p.x,y:(1+p.y)/2});
 const arrows=[];
 if(formation.k1&&phase.startsWith("k1-")){
  const {setterRun,attackRoutes}=formation.k1;
  arrows.push({id:"setter-run",type:"run",from:point(setterRun[0]),to:point(setterRun[1])});
  for(const {position,from,to} of attackRoutes){
   arrows.push({id:`attack-${position}`,type:"attack",from:point(from),to:point(to)});
  }
 }
 return {arrows,positions:{}};
}

function tacticMode(){
 const current=st.serving?"k2":"k1-pre";
 const formation=formationFor(st.rot,current,"IV");
 const key=tacticsDrawingKey(formation,current,st.rot,"IV");
 return {formation,drawing:st.tacticalLayouts?.[key]||st.tacticalDefaults?.[key]||defaultTacticsDrawing(formation,current)};
}

function mountLiveCourt(root,editable=false){
 const {formation,drawing}=tacticMode();
 const players=editable?formation.players.map(player=>({...player,...FIELD_POINTS[player.position]})):formation.players;
 return globalThis.EVVCourtBoard.mount(root,{
  mode:"live",players,drawing:editable?undefined:drawing,
  label:editable?"Aktuelle Regelpositionen beider Mannschaften":"Taktische Stellung beider Mannschaften",
  onPlayerSelect:editable?player=>{
   if(player.team==="Gegner")editOpponentPlayer(player.position,closeModal);
   else if(player.libero)liberoPlanner();
   else editEvvJerseys(playerAtPos(player.position));
  }:undefined,
 });
}

function lineupView(){
 if(!st.started)return $("flow").innerHTML="<h2>Aufstellung</h2><p>Ein Spiel starten, um die Startsechs und Feldpositionen anzuzeigen.</p>";
 if(view!=="live")return historical();
 $("flow").innerHTML='<h2>Aufstellung</h2><div class="tacticActions"><button id="editEvvJerseys">EVV-Trikotnummern</button><button id="lineupSub">EVV-Wechsel</button><button id="lineupLibero">EVV-Libero</button><button id="lineupOpponent">Gegneraufstellung</button></div><div id="lineupCourt"></div>';
 if(globalThis.EVVCourtBoard&&globalThis.EVV_FORMATIONS)flowCourt=mountLiveCourt($("lineupCourt"),true);
 $("lineupSub").onclick=substitute;
 $("lineupLibero").onclick=liberoPlanner;
 $("lineupOpponent").onclick=()=>opponentCourt(true);
 $("editEvvJerseys").onclick=()=>editEvvJerseys();
}

function tacticsView(){
 if(!st.started)return $("flow").innerHTML="<h2>Taktik</h2><p>Ein Spiel starten, um die Rotationen aus der Startsechs abzuleiten.</p>";
 if(view!=="live")return historical();
 if(!globalThis.EVVCourtBoard||!globalThis.EVV_FORMATIONS)return coach();
 const {rotation:preview,phase,lane}=tacticsSelection;
 const rotation=preview||st.rot;
 const formation=formationFor(rotation,phase,lane);
 const key=tacticsDrawingKey(formation,phase,rotation,lane);
 const drawing=st.tacticalLayouts?.[key]||st.tacticalDefaults?.[key]||defaultTacticsDrawing(formation,phase);
 const phases=[["k1-pre","K1 · vor dem Aufschlag"],["k1-post","K1 · nach dem Aufschlag"],["k2","K2 · Abwehr"]];
 const options=(values,current)=>values.map(([value,label])=>`<option value="${value}" ${value===current?"selected":""}>${label}</option>`).join("");
 const setterPosition=rotation===st.rot?currentSetterPosition():formation.k1?.setterPosition;
 const info=phase==="k2"?`Block: ${formation.k2.block.map(p=>"P"+p).join(", ")} · Nahsicherung: ${formation.k2.nearCover.map(p=>"P"+p).join(", ")}`:
  formation.k1?`Annahmekern ${formation.k1.receivers.map(p=>"P"+p).join(", ")}`:"";
 $("flow").innerHTML=`<h2>Taktikeditor</h2><div class="tactics-options"><label>EVV-App-Rotation<select id="tacticsRotation">${options([["","Aktuell (R"+st.rot+")"],...RULE_POSITIONS.map(p=>[p,"R"+p])],preview||"")}</select></label><label>Phase<select id="tacticsPhase">${options(phases,phase)}</select></label>${phase==="k2"?`<label>Gegnerangriff<select id="tacticsLane">${options(["IV","III","II","I"].map(side=>[side,side]),lane)}</select></label>`:""}</div><p class="small" id="tacticsInfo">${esc([setterPositionLabel(setterPosition),info].filter(Boolean).join(" · "))}</p><p id="tacticsOverlap" class="tactics-overlap" role="status"></p><div id="tacticsCourt"></div><div class="tacticActions"><button id="tacticsSaveDefault">Als Teamvorlage speichern</button><button id="tacticsReset">Vorlage laden</button><button id="tacticsNotes">Stiftnotizen</button><button id="tacticsLegacy">Coach und Skizzen</button></div>`;
 function overlap(value){
  if(phase!=="k1-pre")return [];
  return globalThis.EVV_FORMATIONS.validateOverlap(Object.fromEntries(RULE_POSITIONS.map(position=>[
   position,value.positions?.[`EVV:p${position}`]||formation.positions[position],
  ])));
 }
 function notifyOverlap(value){
  const errors=overlap(value);
  $("tacticsOverlap").textContent=phase==="k1-pre"?(errors.join(" ")||"Aufstellungsreihenfolge geprüft."):"";
  $("tacticsOverlap").classList.toggle("invalid",errors.length>0);
  return errors;
 }
 flowCourt=globalThis.EVVCourtBoard.mount($("tacticsCourt"),{
  mode:"editor",players:formation.players,drawing,label:"Taktikvorlage beider Mannschaften",labelPlayers:true,
  validateChange:value=>notifyOverlap(value).join(" ")||true,
  onChange:value=>{
   st.tacticalLayouts={...st.tacticalLayouts,[key]:value};
   notifyOverlap(value);
   saveLocal();
  },
 });
 notifyOverlap(drawing);
 $("tacticsRotation").onchange=event=>{tacticsSelection.rotation=Number(event.target.value)||null;render()};
 $("tacticsPhase").onchange=event=>{tacticsSelection.phase=event.target.value;render()};
 if($("tacticsLane"))$("tacticsLane").onchange=event=>{tacticsSelection.lane=event.target.value;render()};
 $("tacticsSaveDefault").onclick=()=>{
  const value=st.tacticalLayouts?.[key]||drawing;
  if(notifyOverlap(value).length)return toast("Aufstellungsreihenfolge zuerst korrigieren");
  st.tacticalDefaults={...st.tacticalDefaults,[key]:clone(value)};
  saveLocal();
  toast("Teamvorlage gespeichert");
 };
 $("tacticsReset").onclick=()=>{
  const value=clone(st.tacticalDefaults?.[key]||defaultTacticsDrawing(formation,phase));
  st.tacticalLayouts={...st.tacticalLayouts,[key]:value};
  flowCourt.setDrawing(value);
  notifyOverlap(value);
  saveLocal();
 };
 $("tacticsNotes").onclick=pencilNotes;
 $("tacticsLegacy").onclick=()=>{tab="coach";render()};
}

function matchplanContext(){
 const rallies=allRallies();
 const scouting=globalThis.EVV_SCOUTING;
 const opponentLeader=st.started&&scouting?.opponentAttackLeader?.(scouting.opponentAttacks(rallies),opponentAttackPlayers(),st.oppRot,st.set);
 return {match:st,rallies,metrics:scouting?.summarize(rallies),liveMetrics:scouting?.summarize(st.rallies),opponentLeader,config:st.matchplan};
}

function matchplanView(){
 $("flow").innerHTML='<h2>Matchplan</h2><div id="matchplanEditor"></div>';
 globalThis.EVV_MATCHPLAN?.mount($("matchplanEditor"),{
  ...matchplanContext(),
  focus:matchplanFocus,
  onChange:value=>{st.matchplan=value;saveLocal();renderLiveContext()},
 });
 matchplanFocus=null;
}

function renderLiveContext(){
 const panel=$("liveCourtPanel"),pacer=$("livePacer");
 if(!panel||!pacer||!globalThis.EVVCourtBoard||!globalThis.EVV_FORMATIONS)return;
 const show=st.started&&view==="live"&&tab==="rally"&&!draft.step;
 panel.hidden=!show;
 pacer.hidden=!show;
 liveCourt?.destroy();
 if(!show)return;
 liveCourt=panel.open?mountLiveCourt($("liveCourt")):null;
 globalThis.EVV_MATCHPLAN?.mountLive(pacer,{
  ...matchplanContext(),
  onDetails:section=>{matchplanFocus=section;tab="matchplan";render()},
 });
 panel.ontoggle=()=>{
  liveCourt?.destroy();
  liveCourt=panel.open&&!panel.hidden?mountLiveCourt($("liveCourt")):null;
 };
}

function showTimeoutCourt(){
 if(!globalThis.EVVCourtBoard||!globalThis.EVV_FORMATIONS)return;
 timeoutCourt?.destroy();
 modal(`<h2>Auszeit · ${st.e}:${st.o}</h2><p class="small">${timeoutSummary()}</p><div id="timeoutCourt"></div><div class="grid2"><button id="timeoutNotes">Stiftnotizen</button><button id="timeoutClose">Zurück zum Spiel</button></div>`);
 timeoutCourt=mountLiveCourt($("timeoutCourt"));
 $("timeoutNotes").onclick=()=>{closeModal();pencilNotes()};
 $("timeoutClose").onclick=()=>{closeModal();tab="rally";render()};
}
function B(label,act,cls=""){return `<button class="${cls}" data-act="${esc(act)}">${label}</button>`}
function flowHead(title){return `<div class="flowTitle"><button class="backBtn" data-act="back">← Zurück</button><h2>${title}</h2><span></span></div>`}
function bindActs(){document.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>action(b.dataset.act))}
function setLastAttackResult(result){for(let i=(draft.chain||[]).length-1;i>=0;i--){if(draft.chain[i].side==="EVV"&&draft.chain[i].type==="Attack"){draft.chain[i].result=result;break}}}
function creditAttackOnDefenseError(chain,winner){
 const defense=chain.at(-1),previous=chain.at(-2);
 const defendingTeam=winner==="EVV"?"Gegner":winner==="Gegner"?"EVV":null;
 if(!defendingTeam||defense?.side!==defendingTeam||defense.type!=="Defense"||defense.result!=="DIRECT_ERROR")return;
 if(winner==="Gegner"&&previous?.side===winner&&previous.type==="Attack"&&previous.result==="DEFENDED"){
  previous.result="KILL";
 }
 if(winner==="EVV"&&previous?.side===winner&&previous.type==="AttackResult"&&previous.result==="CONTINUE"){
  const attack=chain.at(-3);
  if(attack?.side===winner&&attack.type==="Attack"&&attack.result==="CONTINUE"){
   attack.result="KILL";
   previous.result="KILL";
  }
 }
}
function pushDraft(){draftHistory.push({draft:clone(draft),tab});if(draftHistory.length>30)draftHistory.shift()}
function draftBack(){const x=draftHistory.pop();if(!x)return toast("Kein vorheriger Rallye-Schritt");draft=x.draft;tab=x.tab;render()}
function clearDraftHistory(){draftHistory=[]}
function secondBallPlayers(side){return side==="EVV"?active():[]}
function suggestedSetter(){
 const firstTouch=(draft.chain||[]).at(-1);
 const candidates=active().filter(id=>roleOf(id)==="Z"&&id!==firstTouch?.player);
 return candidates.length===1?candidates[0]:"";
}
function opponentAttackPlayers(){
 return RULE_POSITIONS.map(position=>({...opponentAt(position),position}))
  .filter(player=>player.id&&!player.libero&&player.role!=="L");
}
function opponentAttack(result){
 const attack={side:"Gegner",type:"Attack",route:draft.setterTarget,result};
 const player=draft.opponentAttacker&&opponentAttackPlayers().find(candidate=>candidate.id===draft.opponentAttacker);
 if(!player)return attack;
 return {...attack,playerId:player.id,player:player.number?"#"+player.number:"",position:player.position,rotation:st.oppRot||1};
}
function currentServe(){
 if(st.serving)return {side:"EVV",type:"Serve",player:currentServerId()};
 const server=opponentAt(1);
 return {side:"Gegner",type:"Serve",playerId:server.id,player:server.number?"#"+server.number:""};
}
function pendingServeObservation(serve=currentServe()){
 return serveObservation?.rallies===st.rallies&&serveObservation.index===st.rallies.length&&
  serveObservation.side===serve.side&&serveObservation.server===(serve.playerId||serve.player)?serveObservation:null;
}
function withServeObservation(data){
 const chain=data.chain||[],serve=currentServe(),observation=pendingServeObservation(serve);
 const index=chain.findIndex(contact=>contact.type==="Serve"&&contact.side===serve.side);
 const reception=serve.side==="Gegner"&&chain.some(contact=>contact.type==="Reception"&&contact.side==="EVV");
 const aceZone=index>=0&&chain[index].result==="ACE"?data.targetZone:null;
 if(!observation&&!reception&&!aceZone)return data;
 const contact={...serve,...(index>=0?chain[index]:reception?{result:"IN"}:{})};
 if(observation?.kind)contact.serveKind=observation.kind;
 if(aceZone||observation?.zone)contact.serveTargetZone=aceZone||observation.zone;
 if(index>=0)return {...data,chain:chain.map((item,i)=>i===index?contact:item)};
 return {...data,chain:[contact,...chain]};
}
const SERVE_KINDS={stand:"Standfloat",jumpFloat:"Sprungfloat",jumpSpin:"Sprung mit Topspin",other:"Anderer Aufschlag"};
function editServeObservation(){
 if(!canRecordBetweenRallies())return;
 const serve=currentServe(),saved=pendingServeObservation(serve);
 modal(`<h2>Aufschlag scouten · ${esc(currentServer())}</h2><div class="grid2">
  <label>Aufschlagart<select id="scoutServeType"><option value="">Nicht erfasst</option>${Object.entries(SERVE_KINDS).map(([key,label])=>`<option value="${key}" ${saved?.kind===key?"selected":""}>${label}</option>`).join("")}</select></label>
  <label>Zielzone<select id="scoutServeZone"><option value="">Nicht erfasst</option>${Array.from({length:9},(_,i)=>`<option value="${i+1}" ${saved?.zone===i+1?"selected":""}>${i+1} · ${i<3?"netznah":i<6?"Mitte":"grundliniennah"} · ${["links","Mitte","rechts"][i%3]}</option>`).join("")}</select></label></div>
  <p class="small">Wird mit dem nächsten erfassten Ballwechsel gespeichert.</p><div class="grid2"><button id="scoutServeCancel">Zurück</button><button id="scoutServeApply" class="primary">Übernehmen</button></div>`);
 $("scoutServeCancel").onclick=closeModal;
 $("scoutServeApply").onclick=()=>{
  const kind=$("scoutServeType").value,zone=Number($("scoutServeZone").value);
  serveObservation=kind||zone?{rallies:st.rallies,index:st.rallies.length,side:serve.side,server:serve.playerId||serve.player,kind,zone}:null;
  closeModal();render();
 };
}
function action(s){
 const a=s.split("|");
 if(a[0]==="back")return draftBack();
 if(a[0]==="liberoPlanner")return liberoPlanner();
 if(a[0]==="receptionPlanner")return receptionPlanner();
 if(a[0]==="opponentCourt")return opponentCourt(true);
 if(a[0]==="opponentSketch")return opponentCourt();
 if(a[0]==="opponentSub")return opponentSubstitutions();
 if(a[0]==="opponentLibero")return editOpponentLibero();
 if(a[0]==="oppAttackAnalysis"){
  tab="stats";render();$("opponentAttackReport").scrollIntoView?.({block:"start"});return;
 }
 if(st.liberoPendingReturn)return liberoPlanner();
 if(st.opponentTeam?.replacement?.pending)return editOpponentLibero();
 if(a[0]==="serveScout")return editServeObservation();
 if(a[0]==="opponentServeAce"){
  if(st.serving||!canRecordBetweenRallies())return;
  return nineZonePicker("OPP_ACE",{w:"Gegner",data:{event:"OpponentServe",result:"ACE",chain:[{...currentServe(),result:"ACE"}]}});
 }
 if(a[0]==="opponentServeError"){
  if(st.serving||!canRecordBetweenRallies())return;
  const server=opponentAt(1);
  return commit("EVV",{event:"OpponentServe",result:"ERROR",chain:[
   {side:"Gegner",type:"Serve",playerId:server.id,player:server.number?"#"+server.number:"",result:"ERROR"}
  ]});
 }
 if(a[0]==="rec"&&(st.serving||!canRecordBetweenRallies()||!receivers().includes(a[1])||!["A3","A2","A1","A0"].includes(a[2])))return;
 if(!["quick"].includes(a[0]))pushDraft();
 if(a[0]==="rec"){
   draft={step:"evvBall2",phase:"K1",receiver:a[1],reception:a[2],chain:[{side:"EVV",type:"Reception",player:a[1],quality:a[2]}]};if(a[2]==="A0")return commit("Gegner",Object.assign({},draft,{event:"Reception",result:"DIRECT_ERROR"}));render()
 }
 else if(a[0]==="b2"){
   if(a[1]==="SET"){draft.step="evvSet";draft.setterChoice=suggestedSetter();render()}
   else if(a[1]==="OVER"){draft.secondBallKind="SECOND";draft.step="evvSecondBallPlayer";render()}
   else {draft.freeBallKind=a[1];draft.step="evvFreeBallPlayer";render()}
 }
 else if(a[0]==="fbp"){draft.freeBallPlayer=a[1];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"FreeBall",player:a[1],kind:draft.freeBallKind,position:courtPos(a[1])});draft.step="oppDefense";tab="opponent";render()}
 else if(a[0]==="b2p"){draft.secondBallPlayer=a[1];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"SecondBall",player:a[1],position:courtPos(a[1])});draft.step="evvSecondBallResult";render()}
 else if(a[0]==="b2r"){
   if(a[1]==="KILL"){let d=Object.assign({},draft,{event:"SecondBall",result:"KILL",attacker:draft.secondBallPlayer});pendingMark={w:"EVV",data:d};nineZonePicker("KILL",pendingMark);return}
   if(a[1]==="ERROR")return commit("Gegner",Object.assign({},draft,{event:"SecondBall",result:"ERROR"}));
   draft.chain=(draft.chain||[]).concat({side:"EVV",type:"SecondBallResult",result:"CONTINUE"});draft.step="oppDefense";tab="opponent";render()
 }
 else if(a[0]==="es"){
  if(!attackOptions().some(option=>option.zone===a[1]))return;
  const player=active().includes(draft.setterChoice)?draft.setterChoice:null;
  draft.setterTarget=a[1];
  draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Set",target:a[1],player});
  draft.step="evvAttack";render()
 }
 else if(a[0]==="att"){if(!attackOptions().some(x=>x.id===a[1]&&x.zone===a[2]))return toast("Angriffsweg in dieser Rotation nicht zulässig");draft.attacker=a[1];draft.zone=a[2];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Attack",player:a[1],route:a[2]});draft.step="evvAttackResult";render()}
 else if(a[0]==="fin"){
   if(a[1]==="KILL"){setLastAttackResult("KILL");let d=Object.assign({},draft,{event:"Attack",result:"KILL"});pendingMark={w:"EVV",data:d};courtPicker();return}
   if(a[1]==="ERROR"||a[1]==="BLOCKED"){setLastAttackResult(a[1]);return commit("Gegner",Object.assign({},draft,{event:"Attack",result:a[1]}));}
   if(a[1]==="BLOCK_OUT"){setLastAttackResult("BLOCK_OUT");return commit("EVV",Object.assign({},draft,{event:"Attack",result:"BLOCK_OUT"}));}
   if(a[1]==="BLOCK_CONTINUE"){setLastAttackResult("BLOCK_TOUCH");draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"BlockTouch",result:"CONTINUE"});draft.step="evvDefense";tab="rally";render();return}
   // CONTINUE means rally continues; never award a point.
   setLastAttackResult("CONTINUE");draft.chain=(draft.chain||[]).concat({side:"EVV",type:"AttackResult",result:"CONTINUE"});draft.step="oppDefense";tab="opponent";render()
 }
 else if(a[0]==="quick")commit(a[1],{event:"Quick"})
 else if(a[0]==="serve"){
   if(a[1]==="ACE")nineZonePicker("ACE",{w:"EVV",data:{event:"Serve",serve:"ACE",server:currentServerId(),phase:"K2",chain:[{side:"EVV",type:"Serve",player:currentServerId(),result:"ACE"}]}});
   else if(a[1]==="ERR")commit("Gegner",{event:"Serve",serve:"ERROR",server:currentServerId(),phase:"K2",chain:[{side:"EVV",type:"Serve",player:currentServerId(),result:"ERROR"}]});
   else{draft={step:"oppReception",event:"Serve",serve:"IN",server:currentServerId(),phase:"K2",chain:[{side:"EVV",type:"Serve",player:currentServerId(),result:"IN"}]};tab="opponent";render()}
 }
 else if(a[0]==="or"){
   const candidates=[1,2,3,4,5,6].map(opponentAt).filter(p=>p.number&&"#"+p.number===a[1]);
   const opponentPlayer=candidates.length===1?candidates[0]:null;
   draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"Reception",player:a[1],playerId:opponentPlayer?.id,quality:a[2]});
   draft=Object.assign({},draft,{step:"oppBall2",event:"OpponentReception",receiver:a[1],reception:a[2]});if(a[2]==="A0")return commit("EVV",Object.assign({},draft,{result:"DIRECT_ERROR"}));render()
 }
 else if(a[0]==="a0"){
   if(a[1]==="LOST")return commit("Gegner",Object.assign({},draft,{event:"Reception",result:"DIRECT_ERROR"}));
   draft.step="evvBall2";render();
 }
 else if(a[0]==="oa0"){
   if(a[1]==="LOST")return commit("EVV",Object.assign({},draft,{event:"OpponentReception",result:"DIRECT_ERROR"}));
   draft.step="oppBall2";tab="opponent";render();
 }
 else if(a[0]==="ob2"){
   if(a[1]==="SET"){draft.step="oppSet";render()}
   else if(a[1]==="OVER"){draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"SecondBall",position:a[2]||"?"});draft.step="oppSecondBallResult";render()}
   else {draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"FreeBall",kind:a[1],position:a[2]||"?"});draft.step="evvDefense";tab="rally";render()}
 }
 else if(a[0]==="ob2r"){if(a[1]==="KILL")return commit("Gegner",Object.assign({},draft,{event:"OpponentSecondBall",result:"KILL"}));if(a[1]==="ERROR")return commit("EVV",Object.assign({},draft,{event:"OpponentSecondBall",result:"ERROR"}));draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"SecondBallResult",result:"CONTINUE"});draft.step="evvDefense";tab="rally";render()}
 else if(a[0]==="os"){draft.setterTarget=a[1];delete draft.opponentAttacker;draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"Set",target:a[1]});draft.step="oppAttack";render()}
 else if(a[0]==="of"){
   if(a[1]==="BLOCK"){draft.step="evvBlockChoice";tab="rally";render();return}
   const result=a[1]==="DEFENSE"?"DEFENDED":a[1];
   const chain=(draft.chain||[]).concat(opponentAttack(result));
   if(result==="KILL")return nineZonePicker("OPP_KILL",{w:"Gegner",data:{...draft,chain,event:"OpponentAttack",result}});
   if(result==="ERROR")return commit("EVV",{...draft,chain,event:"OpponentAttack",result});
   draft.chain=chain;draft.step="evvDefense";tab="rally";render()
 }
 else if(a[0]==="ebc"){
  if(draft.step!=="evvBlockChoice"||!front().includes(a[1]))return;
  draft.blocker=a[1];draft.step="evvBlockResult";render();
 }
 else if(a[0]==="ebr"){
   const result=a[1]==="TOOLED"?"BLOCK_OUT":a[1]==="POINT"?"BLOCK":"BLOCK_TOUCH";
   const block={side:"EVV",type:"Block",player:draft.blocker,result:a[1]==="TOOLED"?"TOOLED":a[1]==="POINT"?"BLOCK":"TOUCH"};
   draft.chain=(draft.chain||[]).concat(opponentAttack(result),block);
   if(result!=="BLOCK_TOUCH")return commit(result==="BLOCK"?"EVV":"Gegner",{...draft,event:"OpponentAttack",result});
   if(a[1]==="EVV"){draft.step="evvDefense";tab="rally"}else{draft.step="oppDefense";tab="opponent"}render()
 }
 else if(a[0]==="ed"){draft.defender=a[1];draft.defense=a[2];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Defense",player:a[1],quality:a[2]});draft.step=a[2]==="D0"?"evvD0Decision":"evvBall2";render()}
 else if(a[0]==="blk"){if(!front().includes(a[1]))return toast("Blocker steht nicht in der Vorderreihe");draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Block",player:a[1],result:"BLOCK"});commit("EVV",Object.assign({},draft,{event:"OpponentAttack",result:"BLOCK",blocker:a[1]}))}
 else if(a[0]==="od"){draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"Defense",quality:a[1]});draft.step=a[1]==="D0"?"oppD0Decision":"oppBall2";render()}
 else if(a[0]==="d0"&&["evvD0Decision","oppD0Decision"].includes(draft.step)){
  const evv=draft.step==="evvD0Decision";
  if(a[1]==="LOST"){
   draft.chain.at(-1).result="DIRECT_ERROR";
   const winner=evv?"Gegner":"EVV";
   creditAttackOnDefenseError(draft.chain,winner);
   return commit(winner,Object.assign({},draft,{event:evv?"Defense":"OpponentDefense",result:"DIRECT_ERROR"}));
  }
  draft.step=evv?"evvBall2":"oppBall2";render()
 }
}
function rally(){
 if(!st.started)return $("flow").innerHTML="<h2>Bereit</h2><p>Spiel einrichten und starten.</p>";
 if(view!=="live")return historical();
 if(st.matchEnded)return $("flow").innerHTML=`<div class="banner">MATCH BEENDET · ${setWins("EVV")}:${setWins("Gegner")} Sätze</div>${summary(allRallies())}<button id="finishedNew" class="primary">Neues Spiel</button>`;
 if(st.setEnded){$("flow").innerHTML=`<div class="banner">SATZ ${st.set} BEENDET · ${st.e}:${st.o}</div>${summary(st.rallies)}<button id="prep" class="primary">Nächsten Satz vorbereiten</button>`;$("prep").onclick=prepareNextSet;return}
 if(draft.step==="evvBlockChoice"){
   $("flow").innerHTML=flowHead("EVV · Wer blockt?")+`<div class="eligibleNote">Nur aktuelle Vorderreihe P2/P3/P4.</div><div class="grid3">${front().map(id=>B(`${esc(nm(id))} #${jersey(id)} · P${courtPos(id)}`,`ebc|${id}`,"good")).join("")}</div>`;bindActs();return
 }
 if(draft.step==="evvBlockResult"){
   $("flow").innerHTML=flowHead(`${esc(nm(draft.blocker))} · Block`)+`<div class="grid2">${B("BLOCKPUNKT","ebr|POINT","good")}${B("BLOCK-OUT / ANGESCHLAGEN · Punkt Gegner","ebr|TOOLED","bad")}${B("BLOCKTOUCH · Gegner weiter","ebr|OPP","blue")}${B("BLOCKTOUCH · EVV Abwehr","ebr|EVV","blue")}</div>`;bindActs();return
 }
 if(draft.step==="evvDefense"){
   let h=flowHead("EVV · Abwehrqualität");active().forEach(id=>h+=`<div class="row"><b>${esc(nm(id))}</b>${["D3","D2","D1","D0"].map(q=>B(q,`ed|${id}|${q}`,q==="D3"?"good":q==="D0"?"bad":"")).join("")}</div>`);$("flow").innerHTML=h;bindActs();return
 }
 if(draft.step==="evvD0Decision"){$("flow").innerHTML=flowHead("EVV D0 · Ist der Ball noch spielbar?")+`<div class="grid2">${B("DIREKTER PUNKT GEGNER","d0|LOST","bad")}${B("BALL GERETTET · WEITER","d0|SAVED","blue")}</div>`;bindActs();return}
 if(draft.step==="evvA0Decision"){$("flow").innerHTML=flowHead("A0 · Ist der Ball noch spielbar?")+`<div class="grid2">${B("DIREKTER PUNKT GEGNER","a0|LOST","bad")}${B("BALL GERETTET · WEITER","a0|SAVED","blue")}</div>`;bindActs();return}
 if(draft.step==="evvBall2"){$("flow").innerHTML=flowHead("EVV · 2. Ball")+`<div class="grid2">${B("ZUSPIEL","b2|SET","primary")}${B("2. BALL RÜBER","b2|OVER","blue")}${B("DANKEBALL RÜBER","b2|FREE","blue")}${B("NOTBALL / ANGESCHNITTEN","b2|CUT","blue")}</div>`;bindActs();return}
 if(draft.step==="evvFreeBallPlayer"){$("flow").innerHTML=flowHead(draft.freeBallKind==="CUT"?"EVV · Notball / angeschnitten rüber":"EVV · Dankeball rüber")+`<div class="eligibleNote">Kein Punkt: Ball geht zum Gegner, Rallye läuft weiter.</div><div class="grid3">${active().map(id=>B(`${esc(nm(id))} #${jersey(id)} · P${courtPos(id)}`,`fbp|${id}`)).join("")}</div>`;bindActs();return}
 if(draft.step==="evvSecondBallPlayer"){$("flow").innerHTML=flowHead("EVV · Wer spielt den 2. Ball rüber?")+`<div class="grid3">${active().map(id=>B(`${esc(nm(id))} #${jersey(id)} · P${courtPos(id)}`,`b2p|${id}`)).join("")}</div>`;bindActs();return}
 if(draft.step==="evvSecondBallResult"){$("flow").innerHTML=flowHead(`${esc(nm(draft.secondBallPlayer))} · 2. Ball von P${courtPos(draft.secondBallPlayer)}`)+`<div class="grid3">${B("PUNKT","b2r|KILL","good")}${B("GEGNER VERTEIDIGT","b2r|CONTINUE","blue")}${B("FEHLER","b2r|ERROR","bad")}</div>`;bindActs();return}
 if(draft.step==="evvSet"){
   const opts=attackOptions(),firstTouch=(draft.chain||[]).at(-1)?.player;
   const setters=active().filter(id=>id!==firstTouch);
   $("flow").innerHTML=flowHead("EVV · Zuspiel / Angriffsweg")+`<label>Zuspiel durch <select id="rallySetter"><option value="">Unbekannt</option>${setters.map(id=>`<option value="${esc(id)}" ${id===draft.setterChoice?"selected":""}>${esc(nm(id))}</option>`).join("")}</select></label><div class="grid3">${opts.map(o=>B(`${o.zone} · ${esc(nm(o.id))} · P${o.pos}`,`es|${o.zone}`)).join("")}</div>`;
   $("rallySetter").onchange=event=>{draft.setterChoice=event.target.value};bindActs();return
 }
 if(draft.step==="evvAttack"){
   let ao=attackCandidates(draft.setterTarget);$("flow").innerHTML=flowHead(`EVV · Angriff ${esc(draft.setterTarget||"")}`)+`<div class="eligibleNote">Rollen- und rotationsgebunden; K1 und Transition werden getrennt behandelt.</div><div class="grid2">${ao.map(o=>B(`${esc(nm(o.id))} · ${o.zone} · P${o.pos}`,`att|${o.id}|${o.zone}`)).join("")||"<p>Keine zulässige Angriffsoption.</p>"}</div>`;bindActs();return
 }
 if(draft.step==="evvAttackResult"){$("flow").innerHTML=flowHead("EVV · Angriffsergebnis")+`<div class="grid2">${B("KILL","fin|KILL","good")}${B("FEHLER","fin|ERROR","bad")}${B("BLOCKPUNKT GEGNER","fin|BLOCKED","bad")}${B("BLOCK-OUT · EVV Punkt","fin|BLOCK_OUT","good")}${B("BLOCKABPRALLER · EVV weiter","fin|BLOCK_CONTINUE","blue")}${B("GEGNER VERTEIDIGT · weiter","fin|CONTINUE","blue")}</div>`;bindActs();return}
 const liberoButton=`<button id="rallyLibero" type="button" data-act="liberoPlanner" class="liberoK1Btn">${st.liberoPendingReturn?"Libero-Rückkehr erfassen":"EVV-Libero"}</button>`;
 if(st.liberoPendingReturn){
  $("flow").innerHTML=`<h2>${st.serving?"K2 · Aufschlag":"K1 · Annahme"}</h2><p>${esc(nm(st.liberoReplacedId))} kehrt vor der nächsten Rallye zurück.</p>${liberoButton}`;
  bindActs();return;
 }
 if(st.opponentTeam?.replacement?.pending){
  $("flow").innerHTML=`<h2>Gegner-Libero</h2><p>Die Rückkehr des Feldspielers ist vor der nächsten Rallye fällig.</p>${B("Gegner-Libero-Rückkehr erfassen","opponentLibero","primary")}`;
  bindActs();return;
 }
 const serveButton=B(pendingServeObservation()?"Aufschlagdetails ✓":"Aufschlag scouten","serveScout");
 const rallyTools=`<div class="grid3 rallyTools">${liberoButton}${B("Gegner-Libero","opponentLibero")}${serveButton}</div>`;
 const quickPoints=`<div class="grid2 quickPoints">${B("Quick EVV","quick|EVV")}${B("Quick Gegner","quick|Gegner")}</div>`;
 if(!st.serving){
  const rows=receivers().map(id=>`<div class="row"><b>${esc(nm(id))} #${jersey(id)} · P${courtPos(id)}</b>${
   ["A3","A2","A1","A0"].map(q=>B(q,`rec|${id}|${q}`,q==="A3"?"good":q==="A0"?"bad":"")).join("")}</div>`).join("");
  $("flow").innerHTML=`<div class="sectionTitle"><h2>K1 · Annahme</h2>${B("Annahme anpassen","receptionPlanner")}</div>${quickPoints}<div class="receptionGrid">${rows}</div>
  <div class="grid2">${B("Gegner-Aufschlagfehler","opponentServeError","good")}${B("Gegner-Ass","opponentServeAce","bad")}</div>${rallyTools}`;
 } else {
  $("flow").innerHTML=`<h2>K2 · Aufschlag</h2>${quickPoints}<div class="grid3">${B("ASS","serve|ACE","good")}${B("FEHLER","serve|ERR","bad")}${B("IM SPIEL","serve|IN","blue")}</div>${rallyTools}`;
 }
 bindActs()
}
function opponentTab(){
 if(draft.step==="oppA0Decision"){$("flow").innerHTML=flowHead("Gegner A0 · Ball verloren?")+`<div class="grid2">${B("DIREKTER PUNKT EVV","oa0|LOST","good")}${B("GEGNER RETTET · WEITER","oa0|SAVED","blue")}</div>`;bindActs();return}
 if(!st.started)return $("flow").innerHTML="<h2>Gegner</h2><p>Gegnerdaten im Setup festlegen.</p>";
 if(view!=="live")return historical();
 if(draft.step==="oppD0Decision"){$("flow").innerHTML=flowHead("Gegner D0 · Ist der Ball noch spielbar?")+`<div class="grid2">${B("DIREKTER PUNKT EVV","d0|LOST","good")}${B("GEGNER RETTET · WEITER","d0|SAVED","blue")}</div>`;bindActs();return}
 if(draft.step==="oppDefense"){$("flow").innerHTML=flowHead(`${esc(opponent.name)} · Abwehr`)+`<div class="grid4">${["D3","D2","D1","D0"].map(q=>B(q,`od|${q}`,q==="D3"?"good":q==="D0"?"bad":"")).join("")}</div>`}
 else if(draft.step==="oppReception"){
  const liberos=[1,2,3,4,5,6].map(opponentAt).filter(p=>p.libero||p.role==="L").map(p=>"#"+p.number);
  $("flow").innerHTML=flowHead("Gegner · Annahme nach EVV-Aufschlag")+[...opponentReceivers(),""].map(r=>`<div class="row"><b>${esc(r||"Unbekannt")}${r&&liberos.includes(r)?" · L":""}</b>${["A3","A2","A1","A0"].map(q=>B(q,`or|${r}|${q}`,q==="A0"?"bad":"")).join("")}</div>`).join("");
 }
 else if(draft.step==="oppBall2")$("flow").innerHTML=flowHead(`${esc(opponent.name)} · 2. Ball`)+`<div class="grid2">${B("ZUSPIEL","ob2|SET","primary")}${[1,2,3,4,5,6].map(p=>B(`2. BALL RÜBER · P${p}`,`ob2|OVER|${p}`,"blue")).join("")}${[1,6,5].map(p=>B(`DANKEBALL · P${p}`,`ob2|FREE|${p}`,"blue")).join("")}${[1,6,5].map(p=>B(`NOTBALL / ANGESCHN. · P${p}`,`ob2|CUT|${p}`,"blue")).join("")}</div>`;
 else if(draft.step==="oppSecondBallResult")$("flow").innerHTML=flowHead(`${esc(opponent.name)} · 2. Ball Ergebnis`)+`<div class="grid3">${B("PUNKT GEGNER","ob2r|KILL","bad")}${B("EVV ABWEHR","ob2r|CONTINUE","blue")}${B("FEHLER GEGNER","ob2r|ERROR","good")}</div>`;
 else if(draft.step==="oppSet")$("flow").innerHTML=flowHead(`${esc(opponentSetter())} · Zuspiel wohin?`)+`<div class="grid4">${["IV","III","II","PIPE","I"].map(z=>B(z,`os|${z}`)).join("")}</div>`;
 else if(draft.step==="oppAttack"){
  const options=opponentAttackPlayers().map(player=>`<option value="${esc(player.id)}"${player.id===draft.opponentAttacker?" selected":""}>P${player.position} · ${esc(opponentPlayerLabel(player))}${player.role!=="?"?" · "+esc(player.role):""}</option>`).join("");
  $("flow").innerHTML=flowHead(`Gegnerangriff ${esc(draft.setterTarget||"")}`)+`<label>Angreifer <select id="oppAttackPlayer"><option value="">Unbekannt</option>${options}</select></label><div class="grid2">${B("KILL Gegner","of|KILL","bad")}${B("EVV BLOCK","of|BLOCK","good")}${B("Fehler Gegner","of|ERROR","good")}${B("EVV ABWEHR · Rallye weiter","of|DEFENSE","blue")}</div>`;
  $("oppAttackPlayer").onchange=event=>{draft.opponentAttacker=event.target.value};
 }
 else {
  $("flow").innerHTML=`<h2>${esc(opponent.name)} · aktive Sechs</h2>${opponentLineupSummary()}<div class="grid3">${opponentLineupOrder.map(position=>`<button type="button" id="oppActiveP${position}" data-opp-lineup-player="${position}">${opponentLineupPlayer(position,true)}</button>`).join("")}</div>${opponentSetupHints()}<div class="grid3"><button type="button" id="oppSubFromTab" class="primary" data-act="opponentSub">Gegnerwechsel</button>${B("Gegneraufstellung","opponentCourt")}${B("Kill-Zonen und Skizze","opponentSketch")}</div>${typeof opponentAttackWatch==="function"?opponentAttackWatch():""}`;
  document.querySelectorAll("#flow [data-opp-lineup-player]").forEach(button=>{
   button.onclick=()=>editOpponentPlayer(Number(button.dataset.oppLineupPlayer),closeModal);
  });
 }
 bindActs()
}
function pct(a,n){return n?Math.round(a/n*100)+"%":"–"}
function summary(r){
 const rows=statRowsFrom(r),rec=rows.reduce((n,x)=>n+x.rec,0),pos=rows.reduce((n,x)=>n+x.a2+x.a3,0),kills=rows.reduce((n,x)=>n+x.kill,0),ace=rows.reduce((n,x)=>n+x.ac,0),af=rows.reduce((n,x)=>n+x.se,0);
 return `<div class="grid4"><div><b>${r.length}</b><div class="tiny">Rallyes</div></div><div><b>${pct(pos,rec)}</b><div class="tiny">Annahme+ ${pos}/${rec}</div></div><div><b>${kills}</b><div class="tiny">Kills</div></div><div><b>${ace}/${af}</b><div class="tiny">Ace/AF</div></div></div>`
}

function setRecord(s){return st.sets.find(x=>x.set===s)||null}
function ralliesForSet(s){
 if(s===st.set)return st.rallies.filter(r=>(r.set||st.set)===s);
 const x=setRecord(s);return x&&Array.isArray(x.rallies)?x.rallies:[]
}
function marksForSet(s){
 if(s===st.set)return (st.marks||[]).filter(m=>(m.set||st.set)===s);
 const x=setRecord(s);return x&&Array.isArray(x.marks)?x.marks:[]
}
function statRowsFrom(rr){
 const ids=[...new Set(roster.map(p=>p.id).concat(rr.flatMap(r=>[r.receiver,r.attacker,r.player,r.server,r.blocker]).filter(Boolean)))];
 return ids.map(id=>{
  let rec=[],srv=[],att=[],def=[],second=[],bl=0;
  rr.forEach(r=>{
   const ch=r.chain||[];
   ch.forEach(x=>{if(x.side!=="EVV")return;if(x.type==="Reception"&&x.player===id)rec.push(x);if(x.type==="Serve"&&x.player===id)srv.push(x);if(x.type==="Attack"&&x.player===id)att.push(x);if(x.type==="Defense"&&x.player===id)def.push(x);if(x.type==="SecondBall"&&x.player===id)second.push(x);if(x.type==="Block"&&x.player===id&&x.result==="BLOCK")bl++});
   if(!ch.length){if(r.receiver===id&&r.reception)rec.push({quality:r.reception});if(r.event==="Serve"&&r.server===id)srv.push({result:r.serve});if(r.event==="Attack"&&r.attacker===id)att.push({result:r.result});if(r.defender===id&&r.defense)def.push({quality:r.defense});if(r.blocker===id&&r.result==="BLOCK")bl++}
  });
  const q=x=>x.quality||x.reception,a3=rec.filter(x=>q(x)==="A3").length,a2=rec.filter(x=>q(x)==="A2").length,a1=rec.filter(x=>q(x)==="A1").length,a0=rec.filter(x=>q(x)==="A0").length;
  const sr=x=>x.result||x.serve,ac=srv.filter(x=>sr(x)==="ACE").length,se=srv.filter(x=>sr(x)==="ERROR").length;
  const kill=att.filter(x=>x.result==="KILL"||x.result==="BLOCK_OUT").length,bo=att.filter(x=>x.result==="BLOCK_OUT").length,ae=att.filter(x=>x.result==="ERROR").length,ab=att.filter(x=>x.result==="BLOCKED").length,eff=att.length?Math.round((kill-ae-ab)/att.length*100):0;
  const sbk=rr.filter(r=>r.event==="SecondBall"&&r.attacker===id&&r.result==="KILL").length,sbe=rr.filter(r=>r.event==="SecondBall"&&r.attacker===id&&r.result==="ERROR").length;
  const dq=x=>x.quality,d3=def.filter(x=>dq(x)==="D3").length,d2=def.filter(x=>dq(x)==="D2").length,d1=def.filter(x=>dq(x)==="D1").length,d0=def.filter(x=>dq(x)==="D0").length;
  const routeStats={};["IV","III","II","PIPE","I"].forEach(z=>{const aa=att.filter(x=>(x.route||x.zone)===z);routeStats[z]={n:aa.length,k:aa.filter(x=>x.result==="KILL"||x.result==="BLOCK_OUT").length,e:aa.filter(x=>x.result==="ERROR").length,b:aa.filter(x=>x.result==="BLOCKED").length}});
  return{id,rec:rec.length,a3,a2,a1,a0,rq:rec.length?Math.round((a3+a2)/rec.length*100):0,srv:srv.length,ac,se,att:att.length,kill,bo,ae,ab,eff,bl,second:second.length,sbk,sbe,def:def.length,d3,d2,d1,d0,routeStats}
 })
}
function rotationStats(rr){
 return [1,2,3,4,5,6].map(rot=>{const x=rr.filter(r=>r.rotation===rot),k1=x.filter(r=>r.phase==="K1"),k2=x.filter(r=>r.phase==="K2"),rate=a=>a.length?Math.round(100*a.filter(r=>r.winner==="EVV").length/a.length):0;return{rot,n:x.length,k1:k1.length,k1p:rate(k1),k2:k2.length,k2p:rate(k2),saldo:x.filter(r=>r.winner==="EVV").length-x.filter(r=>r.winner!=="EVV").length}})
}
const rotationPositionHelp="R1–R6 sind die EVV-App-Rotationen zu Beginn des Ballwechsels. P1–P6 sind die Regelpositionen des Zuspielers und entsprechen Läufer I–VI. Die Regelposition hängt von der gewählten Startsechs ab.";
function rotationSetterPositions(rallies,rotation){
 const counts=new Map();
 for(const rally of rallies){
  if(rally.rotation!==rotation)continue;
  const position=RULE_POSITIONS.includes(rally.evvSetterPosition)?rally.evvSetterPosition:null;
  counts.set(position,(counts.get(position)||0)+1);
 }
 return [...RULE_POSITIONS,null].filter(position=>counts.has(position)).map(position=>`${position?`P${position}`:"Offen"}: ${counts.get(position)}`).join(" · ")||"–";
}
function fullStatsFrom(rr,label){
 const rows=statRowsFrom(rr),rots=rotationStats(rr),k1=rr.filter(r=>r.phase==="K1"),k2=rr.filter(r=>r.phase==="K2"),win=x=>x.length?Math.round(x.filter(r=>r.winner==="EVV").length/x.length*100):0;
 const recN=rows.reduce((a,x)=>a+x.rec,0),recPos=rows.reduce((a,x)=>a+x.a3+x.a2,0),aces=rows.reduce((a,x)=>a+x.ac,0),serr=rows.reduce((a,x)=>a+x.se,0);
 return `<div class="statSection"><h2>${label} · Spielerstatistik</h2><div class="statCards"><div class="statCard"><span>K1</span><b>${win(k1)}%</b><small>n=${k1.length}</small></div><div class="statCard"><span>K2</span><b>${win(k2)}%</b><small>n=${k2.length}</small></div><div class="statCard"><span>Annahme +</span><b>${recN?Math.round(recPos/recN*100):0}%</b><small>${recPos}/${recN}</small></div><div class="statCard"><span>Aces / Fehler</span><b>${aces} / ${serr}</b><small>Aufschlag</small></div></div>
 <h3>Annahme je Spieler</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>n</th><th>A3</th><th>A2</th><th>A1</th><th>A0</th><th>+ Quote</th></tr></thead><tbody>${rows.filter(x=>x.rec).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.rec}</td><td>${x.a3}</td><td>${x.a2}</td><td>${x.a1}</td><td>${x.a0}</td><td>${x.rq}%</td></tr>`).join("")||'<tr><td colspan="7">Noch keine Annahmen</td></tr>'}</tbody></table></div>
 <h3>Angriff / Block</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>Angr.</th><th>Kill</th><th>Fehler</th><th>Eigener Angriff geblockt</th><th>Block-out</th><th>Eff.</th><th>Eigene Blockpunkte</th></tr></thead><tbody>${rows.filter(x=>x.att||x.bl).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.att}</td><td>${x.kill}</td><td>${x.ae}</td><td>${x.ab}</td><td>${x.bo||0}</td><td>${x.eff}%</td><td>${x.bl}</td></tr>`).join("")||'<tr><td colspan="8">Noch keine Angriffe/Blocks</td></tr>'}</tbody></table></div>
 <h3>Angriffspositionen</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>IV</th><th>III</th><th>II</th><th>Pipe</th><th>I</th></tr></thead><tbody>${rows.filter(x=>x.att).map(x=>`<tr><td>${esc(nm(x.id))}</td>${["IV","III","II","PIPE","I"].map(z=>{const q=x.routeStats[z];return `<td>${q.n} / ${q.k}K</td>`}).join("")}</tr>`).join("")||'<tr><td colspan="6">Noch keine Angriffe</td></tr>'}</tbody></table><div class="small">Anzeige je Position: Versuche / Kills. Frontangriffe folgen der Spielerrolle; Hinterfeld wird als Pipe bzw. I getrennt erfasst.</div></div>
 <h3>2. Ball rüber</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>Aktionen</th><th>Punkte</th><th>Fehler</th></tr></thead><tbody>${rows.filter(x=>x.second||x.sbk||x.sbe).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.second}</td><td>${x.sbk}</td><td>${x.sbe}</td></tr>`).join("")||'<tr><td colspan="4">Noch keine zweiten Bälle erfasst</td></tr>'}</tbody></table></div>
 <h3>Aufschlag</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>Versuche</th><th>Ass</th><th>Fehler</th></tr></thead><tbody>${rows.filter(x=>x.srv).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.srv}</td><td>${x.ac}</td><td>${x.se}</td></tr>`).join("")||'<tr><td colspan="4">Noch keine Aufschläge erfasst</td></tr>'}</tbody></table></div>
 <h3>Abwehr</h3><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Spieler</th><th>n</th><th>D3</th><th>D2</th><th>D1</th><th>D0</th></tr></thead><tbody>${rows.filter(x=>x.def).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.def}</td><td>${x.d3}</td><td>${x.d2}</td><td>${x.d1}</td><td>${x.d0}</td></tr>`).join("")||'<tr><td colspan="6">Noch keine Abwehraktionen</td></tr>'}</tbody></table></div>
 <h3>EVV-App-Rotation · K1/K2</h3><p class="small">${rotationPositionHelp} K1 beginnt bei Gegneraufschlag, K2 bei EVV-Aufschlag. Die Quote zeigt gewonnene Ballwechsel.</p><div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>EVV-App-Rotation</th><th>Regelposition Zuspieler (Ballwechsel)</th><th>Rallyes</th><th>K1</th><th>K1%</th><th>K2</th><th>K2%</th><th>Saldo</th></tr></thead><tbody>${rots.map(x=>`<tr><td>R${x.rot}</td><td>${rotationSetterPositions(rr,x.rot)}</td><td>${x.n}</td><td>${x.k1}</td><td>${x.k1p}%</td><td>${x.k2}</td><td>${x.k2p}%</td><td>${x.saldo>0?"+":""}${x.saldo}</td></tr>`).join("")}</tbody></table></div><h3>Landepunkte</h3><div class="small">${rr.filter(r=>r.targetZone).length} markierte Punktaktionen.</div></div>`
}
function fullStats(s){const rr=ralliesForSet(s);return fullStatsFrom(rr,`SATZ ${s}`)}
function matchStats(){return fullStatsFrom(allRallies(),"MATCH")}
function historical(){let r=view==="match"?allRallies():(st.sets.find(s=>s.set===view)?.rallies||(view===st.set?st.rallies:[]));$("flow").innerHTML=`<div class="banner">${view==="match"?"MATCH":"Satz "+view} · READ ONLY</div>${summary(r)}`}
function coach(){
 const rr=view==="live"||view==="match"?allRallies():ralliesForSet(view);
 const last=rr.slice(-5),rs=rotationStats(rr),rec=rr.flatMap(r=>(r.chain||[]).filter(x=>x.side==="EVV"&&x.type==="Reception").concat(!(r.chain||[]).length&&r.event==="Reception"?[{quality:r.reception,player:r.receiver}]:[]));
 const good=rec.filter(x=>["A2","A3"].includes(x.quality)).length;
 const weak=rs.filter(x=>x.k1>=5).sort((a,b)=>a.k1p-b.k1p)[0];
 const recentLoss=last.filter(x=>x.winner!=="EVV").length;
 const k1=rr.filter(x=>x.phase==="K1"),k2=rr.filter(x=>x.phase==="K2");
 const rate=x=>x.length?pct(x.filter(r=>r.winner==="EVV").length,x.length):"–";
 const guidance=[];
 if(weak&&weak.k1p<45)guidance.push(`R${weak.rot}: K1 ${weak.k1p}% bei ${weak.k1} Rallyes. Annahme, Zuspiel und Angriffsabschluss im Video getrennt prüfen.`);
 if(rec.length>=5&&good/rec.length<.55)guidance.push(`Annahme A2+A3 nur ${pct(good,rec.length)} (${good}/${rec.length}). Annahmeriegel und Aufschlagziel des Gegners prüfen.`);
 if(recentLoss>=4)guidance.push(`Vier oder mehr der letzten fünf Rallyes verloren: Auszeit und einfache erste Angriffsoption erwägen.`);
 if(!guidance.length)guidance.push("Noch keine belastbare Auffälligkeit. Mindestens fünf relevante Aktionen pro Kennzahl abwarten.");
 $("flow").innerHTML=`<h2>Coach · Entscheidungen</h2><div class="statCards"><div class="statCard"><span>K1 Sideout</span><b>${rate(k1)}</b><small>n=${k1.length}</small></div><div class="statCard"><span>K2 Breakpoint</span><b>${rate(k2)}</b><small>n=${k2.length}</small></div><div class="statCard"><span>Annahme A2+A3</span><b>${pct(good,rec.length)}</b><small>${good}/${rec.length}</small></div></div><div class="coachline"><b>Letzte fünf:</b> ${last.map(x=>x.winner==="EVV"?"✓":"×").join(" ")||"–"}</div><h3>Beobachtung → Handlung</h3>${guidance.map(g=>`<div class="coachline">${esc(g)}</div>`).join("")}<p class="small">Hinweise sind regelbasierte Prüfimpulse, keine automatische Kausalanalyse. ${rotationPositionHelp}</p>${tacticalBoard()}${trendPanel(rr)}${opponentTrend(rr)}${opponentPlayerStats(rr)}`;bindTactic();
}
// VIP: tactical board and independent reception plan, persisted with match state.
function receptionPlanner(){
 const rotation=st.rot,selected=receivers(),choices=active();
 const libero=st.liberoActive?st.liberoOnCourt:null;
 modal(`<h2>K1-Annahme · R${rotation}</h2><p class="small">Fünf Spieler für die Erfassung wählen. Der aktive Libero ist enthalten.</p>${choices.map(id=>`<label class="pickRow"><input type="checkbox" data-rec="${esc(id)}" ${selected.includes(id)?"checked":""} ${id===libero?"disabled":""}>${esc(nm(id))} #${jersey(id)} · ${esc(roleOf(id))} · P${courtPos(id)}</label>`).join("")}<div class="grid2"><button id="recDefault">Standard</button><button class="primary" id="recSave">Übernehmen</button></div>`);
 $("recDefault").onclick=()=>{delete st.receivePlans[rotation];closeModal();render();toast("Standardannahme aktiv")};
 $("recSave").onclick=()=>{
  const ids=[...document.querySelectorAll("[data-rec]:checked")].map(input=>input.dataset.rec);
  if(ids.length!==5||new Set(ids).size!==5||ids.some(id=>!choices.includes(id))||(libero&&!ids.includes(libero)))return toast("Fünf aktive Spieler inklusive eingesetztem Libero wählen");
  st.receivePlans[rotation]=ids;
  closeModal();render();
 };
}
function liberoPlanner(){
 if(!st.started||view!=="live"||st.setEnded||draft.step||pendingMark)return toast("Libero-Ersetzung nur zwischen Ballwechseln im laufenden Satz");
 const current=st.liberoActive||st.liberoPendingReturn?st.liberoOnCourt:"";
 const replaced=st.liberoReplacedId;
 const candidates=current?[]:liberoCandidates();
 const players=registeredLiberos("EVV").filter(id=>id!==current&&!liberoUnavailable("EVV",id));
 const labelFor=id=>nm(id)+" #"+jersey(id);
 const redesignation=liberoRedesignationForm("lp",!current||st.liberoActive?liberoRedesignationCandidates("EVV",current):[],labelFor,st.liberoActive);
 const bench=liberoBenchOptions("lp","EVV",current,labelFor);
 const injury=st.liberoActive?liberoInjuryOptions("lp",nm(current),nm(replaced),players.length?nm(players[0]):"",redesignation):"";
 const expulsionRedesignation=st.liberoActive?liberoRedesignationForm("lpExp",liberoRedesignationCandidates("EVV",current),labelFor,true):"";
 const expulsion=current?liberoExpulsionOptions("lp",nm(current),nm(replaced),st.liberoActive&&players.length?nm(players[0]):"",expulsionRedesignation):"";
 const summary=current
  ?`${st.liberoPendingReturn?"Rückkehr fällig · ":""}P${courtPos(replaced)} · ${labelFor(current)} für ${labelFor(replaced)}`
  :"Kein Libero auf dem Feld";
 const canSwitch=st.liberoActive&&players.length>0;
 const liberoChoice=players.length===1
  ?`<p>Libero · ${esc(labelFor(players[0]))}</p><input id="lpLib" type="hidden" value="${esc(players[0])}">`
  :`<label>Libero<select id="lpLib">${players.map(id=>`<option value="${esc(id)}">${esc(labelFor(id))}</option>`).join("")}</select></label>`;
 const entry=candidates.length&&players.length?`<div class="grid2">${liberoChoice}
  <label>Feldspieler<select id="lpMB">${candidates.map((id,index)=>`<option value="${esc(id)}">P${courtPos(id)} · ${esc(labelFor(id))} · ${esc(roleOf(id))}${index===0&&roleOf(id).startsWith("MB")?" · Vorschlag":""}</option>`).join("")}</select></label></div>
  <button id="lpSave" class="primary">Libero einsetzen</button>`:"";
 const onCourt=current?`<div${canSwitch?' class="grid2"':""}><button id="lpReturn" class="primary">${esc(labelFor(replaced))} zurück aufs Feld</button>
  ${canSwitch?`<button id="lpSave">Zu ${esc(labelFor(players[0]))} wechseln</button>`:""}</div>`:"";
 const history=st.events.filter(e=>["libero","liberoUnavailable","liberoExpulsion","liberoRedesignation"].includes(e.type)&&e.team!=="Gegner"&&e.set===st.set).map(e=>{
  if(e.type==="liberoUnavailable")return `<div class="small">${esc(e.score)} · ${esc(nm(e.unavailableLibero))} spielunfähig</div>`;
  if(e.type==="liberoExpulsion")return `<div class="small">${esc(e.score)} · ${esc(nm(e.expelledLibero))} bis Satzende hinausgestellt</div>`;
  if(e.type==="liberoRedesignation")return `<div class="small">${esc(e.score)} · ${esc(labelFor(e.redesignatedLibero))} neu benannt</div>`;
  const label=e.action==="return"?nm(e.replaced)+" zurück":e.action==="switch"?nm(e.previousLibero)+" → "+nm(e.libero):nm(e.libero)+" für "+nm(e.replaced);
  const reason=e.expelledLibero?nm(e.expelledLibero)+" hinausgestellt · ":e.unavailableLibero?nm(e.unavailableLibero)+" spielunfähig · ":"";
  return `<div class="small">${esc(e.score)} · P${e.pos} · ${esc(reason+label+(e.redesignatedLibero?" · neu benannt":""))}</div>`;
 }).join("");
 const registered=registeredLiberos("EVV").map(id=>esc(nm(id))+liberoAvailabilityLabel("EVV",id)).join(" / ");
 modal(`<h2>EVV-Libero · Satz ${st.set}</h2><p>${esc(summary)}</p>${entry}${onCourt}
  <details><summary>Libero-Meldung</summary><p class="small">${registered||"Keine Liberos gemeldet"}</p></details>
  ${injury}${expulsion}${bench}${!current&&redesignation?`<details><summary>Neuen Libero benennen</summary>${redesignation}</details>`:""}
  ${history?`<details><summary>Wechselhistorie</summary>${history}</details>`:""}<button id="lpCancel">Schließen</button>`);
 const apply=(libero,replacement,injured=false,redesignate=false,expelled=false)=>{
  if(!applyLiberoReplacement(libero,replacement,injured,redesignate,expelled))return;
  closeModal();render();
 };
 const redraw=()=>{render();liberoPlanner()};
 bindLiberoAdministration("lp","EVV",redraw,redesignation&&(id=>{
  if(current)apply(id,replaced,true,true);
  else if(recordLiberoAdministration("EVV",id,true))redraw();
 }),bench);
 if(entry)$("lpSave").onclick=()=>apply($("lpLib").value,$("lpMB").value);
 if(canSwitch)$("lpSave").onclick=()=>apply(players[0],replaced);
 if(current)$("lpReturn").onclick=()=>apply("","");
 if(injury){
  $("lpInjuryReturn").onclick=()=>apply("",replaced,true);
  if(players.length)$("lpInjurySwitch").onclick=()=>apply(players[0],replaced,true);
 }
 if(expulsion){
  $("lpExpulsionReturn").onclick=()=>apply("",replaced,false,false,true);
  if(st.liberoActive&&players.length)$("lpExpulsionSwitch").onclick=()=>apply(players[0],replaced,false,false,true);
  if(expulsionRedesignation)bindLiberoAdministration("lpExp","EVV",redraw,id=>apply(id,replaced,false,true,true),false);
 }
 $("lpCancel").onclick=closeModal;
}

const opponentLineupOrder=[4,3,2,5,6,1];
function opponentLineupSummary(){
 return `<p class="small" data-opp-rotation>Satz ${st.set} · Gegnerrotation R${st.oppRot||1} · ${st.serving?"Annahme":"Aufschlag"}</p>`;
}
function opponentLineupPlayer(position,inline=false){
 const {number,role}=opponentAt(position);
 return `<b>${number?"#"+esc(number):"Nr. offen"}</b>${inline?"<br>":""}<small>P${position} · ${role&&role!=="?"?esc(role):"Rolle offen"}</small>`;
}
function opponentSetupHints(){
 const hints=[["Zuspiel",[opponent.setter]],["Annahme",opponent.receivers],["Libero",opponent.liberos]].flatMap(([label,entries])=>{
  const numbers=[...new Set((entries||[]).map(cleanOpponentNumber).filter(Boolean))];
  return numbers.length?[`<span class="chip">${label} ${numbers.map(n=>"#"+esc(n)).join(", ")}</span>`]:[];
 });
 return hints.length?`<div data-opp-setup-hints><p class="small">Hinweise aus dem Setup · ohne Positionszuweisung</p><div class="chips">${hints.join("")}</div></div>`:"";
}
function opponentSubstitutions(back=closeModal){
 if(!canRecordBetweenRallies())return toast("Gegnerwechsel nur zwischen Ballwechseln erfassen");
 const team=opponentTeam();
 const choices=opponentLineupOrder.map(position=>{
  const outgoing=team.lineup[opponentSlot(position)-1];
  const covered=team.replacement?.replaced===outgoing;
  const detail=covered?"Libero zuerst zurückwechseln":team.pairs[outgoing]?"Rückwechsel":"Auswechseln";
  return `<button type="button" data-opp-sub-position="${position}"${covered?" disabled":""}>${opponentLineupPlayer(position,true)}<br><small>${detail}</small></button>`;
 }).join("");
 modal(`<h2>Gegnerwechsel · ${esc(opponent.name)}</h2>${opponentLineupSummary()}<p>${team.subCount} von 6 regulären Wechseln · Spieler auswählen</p><div class="grid3">${choices}</div><button type="button" id="oppSubPickerCancel">Abbrechen</button>`);
 document.querySelectorAll("[data-opp-sub-position]").forEach(button=>{
  button.onclick=()=>editOpponentSub(Number(button.dataset.oppSubPosition),back,()=>opponentSubstitutions(back));
 });
 $("oppSubPickerCancel").onclick=back;
}
function opponentCourt(editPlayers=false){
 const defaults={4:[23,27],3:[50,27],2:[77,27],5:[22,77],6:[50,77],1:[78,77]};
 if(editPlayers){
  const nodes=opponentLineupOrder.map(pos=>{
   const [x,y]=defaults[pos];
   return `<button type="button" class="tacticPlayer" data-opp-player="${pos}" style="left:${x}%;top:${y}%">${opponentLineupPlayer(pos)}</button>`;
  }).join("");
  modal(`<h2>${esc(opponent.name)} · aktive Sechs</h2>${opponentLineupSummary()}<p class="small">Position antippen, um Nummer oder Rolle zu erfassen.</p><div class="tacticCourt" id="opponentLineupCourt"><div class="tacticNet">NETZ · 4 / 3 / 2</div>${nodes}<div class="tacticBaseline">GRUNDLINIE · 5 / 6 / 1</div></div>${opponentSetupHints()}<div class="grid3"><button id="oppSubFromBoard">Gegnerwechsel</button><button id="oppOpenSketch">Kill-Zonen und Skizze</button><button id="oppClose">Schließen</button></div>`);
  document.querySelectorAll("#opponentLineupCourt [data-opp-player]").forEach(button=>{
   button.onclick=()=>editOpponentPlayer(Number(button.dataset.oppPlayer));
  });
  $("oppOpenSketch").onclick=()=>opponentCourt();
  $("oppSubFromBoard").onclick=()=>opponentSubstitutions(()=>opponentCourt(true));
  $("oppClose").onclick=closeModal;
  return;
 }
 const marks=allRallies().filter(r=>r.targetZone&&r.winner==="EVV");
 const count=Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,0]));marks.forEach(r=>count[r.targetZone]++);
 st.opponentPositions=st.opponentPositions||{};
 const nodes=opponentLineupOrder.map(pos=>{
  const xy=st.opponentPositions[pos]||defaults[pos];
  return `<button type="button" class="tacticPlayer" data-opp-sketch-player="${pos}" style="left:${xy[0]}%;top:${xy[1]}%">${opponentLineupPlayer(pos)}</button>`;
 }).join("");
 modal(`<h2>${esc(opponent.name)} · Kill-Zonen und Skizze</h2><button id="oppOpenLineup">Aktive Sechs · R${st.oppRot||1}</button><p class="small">Zonen zeigen die im Live-Scouting dokumentierten EVV-Punkte.</p><div class="zone9">${Array.from({length:9},(_,i)=>`<button type="button" class="killZone" data-opp-zone="${i+1}"><b>${i+1}</b><strong>${count[i+1]}</strong><small>Punkte</small></button>`).join("")}</div><p class="small" id="oppZoneInfo">${marks.length} markierte Punkte · Zone auswählen</p><h3>Skizze · Block und Feldabwehr</h3><div class="grid2"><button type="button" id="oppModeMove" class="primary">Spieler verschieben</button><button type="button" id="oppModeZone">Punkte markieren</button></div><p class="small" id="oppModeHelp">Spieler berühren und direkt verschieben.</p><p class="small">Die Skizzenpositionen werden separat gespeichert.</p><div class="tacticCourt opponentTactic" id="opponentTacticCourt"><div class="tacticNet">NETZ · 4 / 3 / 2</div>${nodes}<div class="tacticBaseline">GRUNDLINIE · 5 / 6 / 1</div></div><div class="grid3"><button id="oppUndoPin">Letzten Punkt löschen</button><button id="oppReset">Skizze zurücksetzen</button><button id="oppClose">Schließen</button></div>`);
 $("oppOpenLineup").onclick=()=>opponentCourt(true);
 document.querySelectorAll("[data-opp-zone]").forEach(el=>el.onclick=()=>{document.querySelectorAll("[data-opp-zone]").forEach(b=>b.classList.remove("selected"));el.classList.add("selected");$("oppZoneInfo").textContent=`Zone ${el.dataset.oppZone}: ${count[+el.dataset.oppZone]} dokumentierte EVV-Punkte`;});
 const court=$("opponentTacticCourt");
 let zoneMode=false,drag=null;
 const moveButton=$("oppModeMove"),zoneButton=$("oppModeZone");
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const coords=e=>{const r=court.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width*100,0,100),y:clamp((e.clientY-r.top)/r.height*100,0,100)};};
 const zoneAt=(x,y)=>1+Math.min(2,Math.floor(y/100*3))*3+Math.min(2,Math.floor(x/100*3));
 const markAt=(x,y)=>{
  const zone=zoneAt(x,y);st.opponentSketchMarks=st.opponentSketchMarks||[];
  st.opponentSketchMarks.push({x,y,zone,at:Date.now()});
  const pin=document.createElement("span");pin.className="zonePin";pin.style.left=x+"%";pin.style.top=y+"%";court.appendChild(pin);
  document.querySelectorAll("[data-opp-zone]").forEach(el=>el.classList.toggle("selected",+el.dataset.oppZone===zone));
  $("oppZoneInfo").textContent=`Zone ${zone} · ${st.opponentSketchMarks.length} Skizzenpunkte (keine Spielstatistik)`;saveLocal();
 };
 (st.opponentSketchMarks||[]).forEach(m=>{const pin=document.createElement("span");pin.className="zonePin";pin.style.left=m.x+"%";pin.style.top=m.y+"%";court.appendChild(pin)});
 const setMode=mode=>{
  zoneMode=mode==="zone";
  moveButton.classList.toggle("primary",mode==="move");
  zoneButton.classList.toggle("primary",zoneMode);
  court.classList.toggle("markMode",zoneMode);
  $("oppModeHelp").textContent=zoneMode?"Finger oder Pencil: Feld antippen.":"Spieler berühren und direkt verschieben.";
 };
 moveButton.onclick=()=>setMode("move");zoneButton.onclick=()=>setMode("zone");
 court.addEventListener("pointerdown",e=>{
  if(e.button!==undefined&&e.button!==0)return;
  const node=e.target.closest("[data-opp-sketch-player]");if(!zoneMode&&!node)return;
  e.preventDefault();const pt=coords(e);
  const start=node?st.opponentPositions[node.dataset.oppSketchPlayer]||defaults[node.dataset.oppSketchPlayer]:null;
  drag={id:e.pointerId,node:zoneMode?null:node,dx:start?start[0]-pt.x:0,dy:start?start[1]-pt.y:0,x:start?.[0],y:start?.[1]};
  court.setPointerCapture(e.pointerId);
  if(node&&!zoneMode)node.classList.add("dragging");
 });
 court.addEventListener("pointermove",e=>{
  if(!drag||drag.id!==e.pointerId||!drag.node)return;
  e.preventDefault();const pt=coords(e),d=drag;
  d.x=clamp(pt.x+d.dx,7,93);d.y=clamp(pt.y+d.dy,12,90);
  // Direct update on every pointer event, without frame throttling or CSS easing.
  d.node.style.left=d.x+"%";d.node.style.top=d.y+"%";
 });
 const finish=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const d=drag;drag=null;
  if(d.node){d.node.classList.remove("dragging");if(e.type==="pointerup"){
   const pt=coords(e);d.x=clamp(pt.x+d.dx,7,93);d.y=clamp(pt.y+d.dy,12,90);
   d.node.style.left=d.x+"%";d.node.style.top=d.y+"%";
   st.opponentPositions[d.node.dataset.oppSketchPlayer]=[d.x,d.y];saveLocal();
  }}else if(e.type==="pointerup"){const pt=coords(e);markAt(pt.x,pt.y)}
  if(court.hasPointerCapture(e.pointerId))court.releasePointerCapture(e.pointerId);
 };
 court.addEventListener("pointerup",finish);court.addEventListener("pointercancel",finish);
 $("oppUndoPin").onclick=()=>{if(!st.opponentSketchMarks?.length)return toast("Keine Skizzenpunkte");st.opponentSketchMarks.pop();saveLocal();opponentCourt()};
 $("oppReset").onclick=()=>{st.opponentPositions={};st.opponentSketchMarks=[];saveLocal();opponentCourt()};$("oppClose").onclick=closeModal;
}
function tacticalPreset(kind){
 const defaultXY={1:[76,82],2:[77,28],3:[50,27],4:[23,28],5:[22,82],6:[50,80]};
 const defensive={1:[79,77],2:[72,29],3:[51,29],4:[29,29],5:[22,72],6:[51,76]};
 const positions=kind==="defense"?defensive:defaultXY;
 st.tacticPositions=Object.fromEntries(active().map(id=>[id,(positions[courtPos(id)]||positions[6]).slice()]));render();
}
// Six independent coaching sketches: each attack lane has its own defensive setup.
function sixBoardKey(team,lane){return team+'_'+lane}
function sixBoardPositions(team,lane){
 st.sixBoards=st.sixBoards||{};
 const key=sixBoardKey(team,lane);
 if(!st.sixBoards[key])st.sixBoards[key]={players:{},pins:[]};
 return st.sixBoards[key];
}
function saveSixPresets(){
 st.sixPresets=st.sixPresets||{};
 for(const team of ['EVV','Gegner'])for(const lane of ['IV','III','II']){
  const key=sixBoardKey(team,lane),board=sixBoardPositions(team,lane);
  st.sixPresets[key]=clone(board);
 }
 saveLocal();toast('Sechs taktische Grundformationen gespeichert');
}
function loadSixPresets(){
 if(!st.sixPresets||!Object.keys(st.sixPresets).length)return toast('Noch keine Grundformation gespeichert');
 for(const [key,board] of Object.entries(st.sixPresets))st.sixBoards[key]=clone(board);
 saveLocal();render();toast('Taktische Grundformationen geladen');
}
function pencilNotes(){
 st.coachNotes=st.coachNotes||{};const key='S'+st.set;
 modal(`<h2>✎ Coach-Notizen · Satz ${st.set}</h2><p class="small">Mit Apple Pencil oder Finger schreiben. Notizen bleiben lokal im Spiel gespeichert. Für ein Backup bitte JSON exportieren.</p><canvas id="noteCanvas" width="900" height="480" style="width:100%;height:auto;background:#fff;border:1px solid #cbd5e1;border-radius:14px;touch-action:none"></canvas><label>Kurze Textnotiz<textarea id="noteText" rows="3" placeholder="Beobachtung / Auszeit / nächste Aktion">${esc(st.coachNotes[key]?.text||'')}</textarea></label><div class="grid3"><button id="noteClear">Zeichnung löschen</button><button id="noteCancel">Schließen</button><button id="noteSave" class="primary">Speichern</button></div>`);
 const canvas=$('noteCanvas'),ctx=canvas.getContext('2d');ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='#1d4ed8';const saved=st.coachNotes[key]?.image;
 if(saved){const im=new Image();im.onload=()=>ctx.drawImage(im,0,0,canvas.width,canvas.height);im.src=saved;}
 let activePointer=null;const xy=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]};
 canvas.addEventListener('pointerdown',e=>{e.preventDefault();activePointer=e.pointerId;canvas.setPointerCapture(e.pointerId);const [x,y]=xy(e);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+.01,y+.01);ctx.stroke()});
 canvas.addEventListener('pointermove',e=>{if(e.pointerId!==activePointer)return;const [x,y]=xy(e);ctx.lineTo(x,y);ctx.stroke()});
 ['pointerup','pointercancel'].forEach(ev=>canvas.addEventListener(ev,e=>{if(e.pointerId===activePointer)activePointer=null}));
 $('noteClear').onclick=()=>ctx.clearRect(0,0,canvas.width,canvas.height);
 $('noteCancel').onclick=closeModal;
 $('noteSave').onclick=()=>{st.coachNotes[key]={text:$('noteText').value.slice(0,4000),image:canvas.toDataURL('image/png')};saveLocal();closeModal();toast('Notizen gespeichert')};
}
function tacticalBoard(){
 const lanes=[['IV',4],['III',3],['II',2]];
 const rows=[['EVV','EVV · Angriff → Gegnerabwehr'],['Gegner',esc(opponent.name)+' · Angriff → EVV-Abwehr']];
 const cards=rows.map(([team,title])=>`<section class="sixBoardRow"><h3>${title}</h3><div class="sixBoardGrid">${lanes.map(([lane,pos])=>{
  const board=sixBoardPositions(team,lane),defaultXY={1:[80,80],2:[80,25],3:[50,25],4:[20,25],5:[20,80],6:[50,80]};
  const nodes=[4,3,2,5,6,1].map(p=>{
   const xy=board.players[p]||defaultXY[p],evvId=playerAtPos(p);
   const {number,role}=opponentAt(p);
   const label=team==='EVV'?(number?`#${number}`:`P${p}`):evvId?`${nm(evvId)} #${jersey(evvId)}`:`P${p}`;
   let detail=`P${p}`;
   if(team==='EVV'){
    if(role&&role!=="?")detail=number?`P${p} · ${role}`:role;
    else if(!number)detail="Nr. offen";
   }
   return `<button type="button" class="tacticPlayer sixPlayer" data-six-player="${p}" style="left:${xy[0]}%;top:${xy[1]}%" aria-label="${esc(label)} Abwehrposition ${p} verschieben"><b>${esc(label)}</b><small>${esc(detail)}</small></button>`;
  }).join('');
  const pins=board.pins.map((xy,i)=>`<span class="sixPin" style="left:${xy[0]}%;top:${xy[1]}%" aria-label="Zielpunkt ${i+1}"></span>`).join('');
  return `<article class="sixBoardCard"><div class="sixBoardTitle"><strong>Angriff ${lane}</strong><span>Position ${pos}</span></div><div class="tacticCourt sixCourt" data-six-team="${team}" data-six-lane="${lane}"><div class="tacticNet">NETZ · 4 / 3 / 2</div>${nodes}${pins}<div class="tacticBaseline">5 / 6 / 1</div></div><div class="sixControls"><button type="button" class="sixMode" data-six-mode="mark">◎ Ziel markieren</button><button type="button" class="sixUndo">↶</button><button type="button" class="sixReset">Reset</button></div><p class="sixHint">Spieler ziehen · Ziel per Fingertipp setzen</p></article>`;
 }).join('')}</div></section>`).join('');
 return `<div class="tacticActions"><button id="oppLegacyLineup">Gegneraufstellung · R${st.oppRot||1}</button><button id="oppCourtBtn">Kill-Zonen und Skizze</button><button id="oppJerseys">Gegner-Trikotnummern</button>${opponentSetupHints()}<button id="tacticSavePreset">Grundformation speichern</button><button id="tacticLoadPreset">Grundformation laden</button><button id="tacticReset">Alle zurücksetzen</button><button id="coachPencil">✎ Stiftnotizen</button><button id="recEdit">Annahme R${st.rot}</button><button id="liberoEdit">Libero verwalten</button></div><p class="small">Sechs Taktikbilder für Angriff IV, III und II. Abwehrformation und Zielmarkierungen werden je Skizze gespeichert.</p>${cards}`;
}
function editOpponentJerseys(){
 if(!st.started||view!=="live"||draft.step||pendingMark||st.setEnded)return toast("Gegnerdaten nur zwischen Ballwechseln bearbeiten");
 const positions=[1,2,3,4,5,6];
 modal(`<h2>Gegner · Trikotnummern nach Position</h2><p class="small">Die Nummern folgen dem gegnerischen Aufschlagwechsel.</p><div class="grid3">${positions.map(p=>`<label>P${p}<input inputmode="numeric" maxlength="5" id="oppNum${p}" value="${esc(opponentAt(p).number)}"></label>`).join('')}</div><button id="saveOppNum" class="primary">Speichern</button>`);
 $('saveOppNum').onclick=()=>{
  if(!canRecordBetweenRallies())return;
  const numbers=positions.map(p=>$('oppNum'+p).value.trim());
  if(numbers.some(n=>!/^\d{0,5}$/.test(n)))return toast("Trikotnummern als Zahlen eingeben");
  const assigned=numbers.filter(Boolean);
  if(new Set(assigned).size!==assigned.length)return toast("Jede Trikotnummer nur einmal vergeben");
  const team=opponentTeam(),ids=positions.map(p=>opponentAt(p).id);
  if(assigned.some(number=>Object.values(team.players).some(p=>!ids.includes(p.id)&&p.number===number)))return toast("Trikotnummer ist bereits an einen Spieler außerhalb des Felds vergeben");
  updateOpponentHints(team,ids,numbers);
  ids.forEach((id,i)=>{team.players[id].number=numbers[i]});
  closeModal();render();
 };
}
function bindTactic(){
 if(!$('recEdit'))return;
 $('oppLegacyLineup').onclick=()=>opponentCourt(true);
 $('coachPencil').onclick=pencilNotes;$('tacticSavePreset').onclick=saveSixPresets;$('tacticLoadPreset').onclick=loadSixPresets;$('recEdit').onclick=receptionPlanner;$('liberoEdit').onclick=liberoPlanner;$('oppCourtBtn').onclick=()=>opponentCourt();$('oppJerseys').onclick=editOpponentJerseys;
 $('tacticReset').onclick=()=>{if(!confirm('Alle sechs Taktikskizzen zurücksetzen?'))return;st.sixBoards={};saveLocal();render()};
 document.querySelectorAll('.sixBoardCard').forEach(card=>{
  const court=card.querySelector('.sixCourt'),team=court.dataset.sixTeam,lane=court.dataset.sixLane;
  const board=sixBoardPositions(team,lane),mode=card.querySelector('.sixMode');let marking=false;
  mode.onclick=()=>{marking=!marking;mode.classList.toggle('primary',marking);mode.textContent=marking?'✓ Zielmodus aktiv':'◎ Ziel markieren'};
  const point=(e,player)=>{const r=court.getBoundingClientRect();const padX=player?player.offsetWidth/(2*r.width)*100:3;const padY=player?player.offsetHeight/(2*r.height)*100:3;return [Math.max(padX,Math.min(100-padX,(e.clientX-r.left)/r.width*100)),Math.max(padY,Math.min(100-padY,(e.clientY-r.top)/r.height*100))]};
  court.addEventListener('pointerup',e=>{if(!marking||e.target.closest('.sixPlayer')||e.target.closest('button'))return;const xy=point(e);board.pins.push(xy);const dot=document.createElement('span');dot.className='sixPin';dot.style.left=xy[0]+'%';dot.style.top=xy[1]+'%';court.appendChild(dot);saveLocal()});
  card.querySelector('.sixUndo').onclick=()=>{board.pins.pop();saveLocal();render()};
  card.querySelector('.sixReset').onclick=()=>{board.players={};board.pins=[];saveLocal();render()};
  court.querySelectorAll('.sixPlayer').forEach(el=>{
   let pointer=null,dx=0,dy=0;
   el.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();pointer=e.pointerId;const r=el.getBoundingClientRect();dx=e.clientX-(r.left+r.width/2);dy=e.clientY-(r.top+r.height/2);el.setPointerCapture(pointer);el.classList.add('dragging')});
   el.addEventListener('pointermove',e=>{if(pointer!==e.pointerId)return;const xy=point({clientX:e.clientX-dx,clientY:e.clientY-dy},el);el.style.left=xy[0]+'%';el.style.top=xy[1]+'%';board.players[el.dataset.sixPlayer]=xy});
   const finish=e=>{if(pointer!==e.pointerId)return;pointer=null;el.classList.remove('dragging');saveLocal()};el.addEventListener('pointerup',finish);el.addEventListener('pointercancel',finish);
  });
 });
}
function opponentPlayerStats(rr){
 const groups=new Map();
 for(const action of rr.flatMap(r=>r.chain||[])){
  if(action.side!=="Gegner"||!["Reception","Attack","Serve"].includes(action.type))continue;
  const {playerId}=action;
  const number=action.player||action.attacker||action.server||action.receiver;
  if(!playerId&&!number)continue;
  // Eine alte Trikotnummer allein weist keine aktuelle Spieleridentität nach.
  const key=playerId?"id:"+playerId:"number:"+number;
  if(!groups.has(key))groups.set(key,{playerId,actions:[]});
  const group=groups.get(key);
  if(number)group.number=number;
  group.actions.push(action);
 }
 const players=Array.from(groups.values(),({playerId,number,actions})=>{
  const current=st.opponentTeam?.players[playerId];
  const label=current?opponentPlayerLabel(current):String(number||"Nr. unbekannt");
  return {label,actions};
 }).sort((a,b)=>a.label.localeCompare(b.label,"de",{numeric:true}));
 if(!players.length)return `<div class="coachline">Noch keine gegnerischen Einzelaktionen mit Spielernummer erfasst.</div>`;
 const cells=players.map(({label,actions})=>{
  const {good,total}=opponentReceptionStats(actions);
  const attacks=actions.filter(x=>x.type==="Attack"),serves=actions.filter(x=>x.type==="Serve");
  return `<tr><td>${esc(label)}</td><td>${total}</td><td>${pct(good,total)}</td><td>${attacks.length}</td><td>${attacks.filter(x=>["KILL","BLOCK_OUT"].includes(x.result)).length}</td><td>${serves.length}</td></tr>`;
 }).join("");
 return `<h3>Gegner · Spieleraktionen</h3><div class="tableScroll"><table class="statsTable"><thead><tr><th>Nr.</th><th>Annahme</th><th>A2+A3</th><th>Angriffe</th><th>Punkte</th><th>Aufschläge</th></tr></thead><tbody>${cells}</tbody></table></div>`;
}
function opponentReceptionStats(actions){
 const rated=actions.filter(x=>x.type==="Reception"&&["A0","A1","A2","A3"].includes(x.quality));
 return {good:rated.filter(x=>["A2","A3"].includes(x.quality)).length,total:rated.length};
}
function attackCount(attempts){
 const points=attempts.filter(attack=>attack.point).length;
 return `${points}/${attempts.length} · ${pct(points,attempts.length)}`;
}
function opponentAttackReport(rallies){
 const attacks=globalThis.EVV_SCOUTING?.opponentAttacks(rallies)||[];
 if(!attacks.length)return "<h2>Gegnerangriff</h2><p>Noch keine Angriffe erfasst.</p>";
 const groups=new Map();
 for(const attack of attacks){
  if(!groups.has(attack.route))groups.set(attack.route,new Map());
  const players=groups.get(attack.route),key=attack.playerId?`id:${attack.playerId}`:`nr:${attack.player||""}`;
  if(!players.has(key))players.set(key,[]);
  players.get(key).push(attack);
 }
 const rows=[...groups].sort(([a],[b])=>["IV","III","II","PIPE","I","Unbekannt"].indexOf(a)-["IV","III","II","PIPE","I","Unbekannt"].indexOf(b)).map(([route,players])=>{
  const samples=[...players.values()].sort((a,b)=>b.length-a.length),all=samples.flat();
  const row=(name,attempts,total)=>`<tr><th scope="row">${esc(name)}</th><td>${attempts.length}</td><td>${total}</td><td>${attackCount(attempts)}</td><td>${attempts.filter(attack=>attack.error).length}</td><td>${attempts.filter(attack=>attack.blocked).length}</td></tr>`;
  return row(`${route} gesamt`,all,pct(all.length,attacks.length))+samples.map(attempts=>{
   const {playerId,player}=attempts.at(-1),known=st.opponentTeam?.players[playerId];
   return row(`↳ ${known?opponentPlayerLabel(known):player||"Angreifer offen"}`,attempts,"–");
  }).join("");
 }).join("");
 return `<h2>Gegnerangriff</h2><div class="tableScroll"><table class="statsTable"><thead><tr><th>Weg / Angreifer</th><th>Versuche</th><th>Anteil am Gegnerangriff</th><th>Punkte / Versuche</th><th>Fehler</th><th>Geblockt</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function opponentAttackWatch(){
 const attacks=globalThis.EVV_SCOUTING?.opponentAttacks(allRallies())||[];
 const notes=[4,3,2,5,6,1].flatMap(position=>{
  const player=opponentAt(position);
  if(!player.number||player.role==="L")return [];
  const samples=attacks.filter(attack=>attack.playerId===player.id);
  if(!samples.length)return [];
  const rotation=samples.filter(attack=>attack.set===st.set&&attack.rotation===st.oppRot);
  const relevant=rotation.length>=3?rotation:samples;
  const routes=new Map();
  for(const attack of relevant)if(attack.route!=="Unbekannt")routes.set(attack.route,(routes.get(attack.route)||0)+1);
  const route=[...routes].sort((a,b)=>b[1]-a[1])[0];
  return [`<li><strong>P${position} · #${esc(player.number)}</strong> · ${attackCount(relevant)} · ${rotation.length>=3?`S${st.set} · R${st.oppRot}`:"Match"}${route?` · meist ${esc(route[0])} (${route[1]})`:""}${relevant.length<3?" · kleine Stichprobe":""}</li>`];
 });
 return `<section id="opponentAttackWatch"><h3>Angreifer in der aktuellen Aufstellung</h3>${notes.length?`<ul>${notes.join("")}</ul>`:"<p>Beim Gegnerangriff einen Spieler auswählen, um seine Werte hier zu sehen.</p>"}${B("Gegnerangriffe auswerten","oppAttackAnalysis")}</section>`;
}
function serveReport(rallies){
 const groups=new Map();
 for(const rally of rallies){
  const serves=(rally.chain||[]).filter(contact=>contact.type==="Serve"&&["EVV","Gegner"].includes(contact.side));
  if(!serves.length&&rally.event==="Serve"&&rally.server)serves.push({side:"EVV",player:rally.server,result:rally.serve});
  for(const serve of serves){
   const key=`${serve.side}:${serve.playerId||serve.player||""}`;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(serve);
  }
 }
 const rows=[...groups.values()].map(serves=>{
  const {side,playerId,player}=serves.at(-1),known=st.opponentTeam?.players[playerId];
  const label=side==="EVV"?nm(player):known?opponentPlayerLabel(known):player;
  const distribution=(field,values)=>values.map(([key,name])=>[name,serves.filter(serve=>serve[field]===key).length])
   .filter(([,n])=>n).map(([name,n])=>`${name} ${n}`).join(" · ")||"–";
  return `<tr><th scope="row">${esc(side==="EVV"?"EVV":opponent.name)} · ${esc(label||"offen")}</th><td>${serves.length}</td><td>${serves.filter(serve=>serve.result==="ACE").length}</td><td>${serves.filter(serve=>serve.result==="ERROR").length}</td><td>${distribution("serveKind",Object.entries(SERVE_KINDS))}</td><td>${distribution("serveTargetZone",Array.from({length:9},(_,i)=>[i+1,`Z${i+1}`]))}</td></tr>`;
 }).join("");
 return `<h2>Aufschlag beider Teams</h2>${rows?`<div class="tableScroll"><table class="statsTable"><thead><tr><th>Aufschläger</th><th>Erfasst</th><th>Ass</th><th>Fehler</th><th>Art</th><th>Zielzonen</th></tr></thead><tbody>${rows}</tbody></table></div>`:"<p>Noch keine Aufschläge erfasst.</p>"}`;
}
function blockReport(rallies){
 const stats=globalThis.EVV_SCOUTING?.blockStats(rallies);
 if(!stats)return "";
 const row=(label,{points,touches,tooled})=>`<tr><th scope="row">${esc(label)}</th><td>${points}</td><td>${touches}</td><td>${tooled}</td></tr>`;
 const total=stats.own.reduce((sum,item)=>({points:sum.points+item.points,touches:sum.touches+item.touches,tooled:sum.tooled+item.tooled}),{points:0,touches:0,tooled:0});
 return `<h2>Blockstatistik</h2><div class="tableScroll"><table class="statsTable"><thead><tr><th>Team / Spieler</th><th>Blockpunkte</th><th>Blocktouches</th><th>Block angeschlagen</th></tr></thead><tbody>${row("EVV gesamt",total)}${stats.own.map(item=>row(item.player?nm(item.player):"EVV · Spieler offen",item)).join("")}${row(opponent.name,stats.away)}</tbody></table></div><p class="small">Dokumentierte Blocks. Gegnerwerte stammen aus den erfassten EVV-Angriffsergebnissen.</p>`;
}
function trendPanel(rr){
 const windows=[];for(let i=0;i<rr.length;i+=5){const slice=rr.slice(i,i+5),wins=slice.filter(x=>x.winner==="EVV").length;windows.push({from:i+1,to:i+slice.length,wins,n:slice.length})}
 return `<h3>Spielverlauf · 5er-Fenster</h3><div class="trendStrip">${windows.map(x=>`<div class="trendTile" title="Rallyes ${x.from}–${x.to}"><b>${x.wins}/${x.n}</b><small>${x.from}–${x.to}</small></div>`).join("")||"Noch keine Rallyes"}</div>`;
}
function opponentTrend(rr){
 const actions=rr.flatMap(r=>(r.chain||[]).filter(x=>x.side==="Gegner"));
 const {good,total}=opponentReceptionStats(actions);
 const serves=actions.filter(x=>x.type==="Serve").length;
 let attacks=0;
 for(const rally of rr){
  const chain=(rally.chain||[]).filter(x=>x.side==="Gegner");
  const recorded=chain.filter(x=>x.type==="Attack").length;
  // Alte Rallyes enthalten nur abgewehrte Versuche und ggf. einen abschließenden Angriff.
  attacks+=recorded||(chain.filter(x=>x.type==="AttackResult"&&x.result==="DEFENDED").length+Number(rally.event==="OpponentAttack"));
 }
 const recent=rr.filter(x=>["EVV","Gegner"].includes(x.winner)).slice(-5);
 const won=recent.filter(x=>x.winner==="Gegner").length;
 return `<h3>Gegner · Verlauf</h3><div class="statCards"><div class="statCard"><span>Annahme positiv</span><b>${pct(good,total)}</b><small>n=${total}</small></div><div class="statCard"><span>Angriffe erfasst</span><b>${attacks}</b></div><div class="statCard"><span>Aufschläge erfasst</span><b>${serves}</b></div><div class="statCard"><span>Letzte 5 Rallyes</span><b>${recent.length?won+"/"+recent.length:"–"}</b></div></div><p class="small">Gegnerkennzahlen zeigen nur ausdrücklich erfasste Aktionen. Fehlende Daten werden nicht geschätzt.</p>`;
}
function renderScoutingAnalysis(rallies){
 const api=globalThis.EVV_SCOUTING,mount=$("scoutingAnalysis");
 if(!api||!mount)return;
 const result=api.summarize(rallies);
 const setters=[...new Set(result.sets.map(set=>set.setter).filter(Boolean))];
 const metric=({count,total})=>`${count}/${total} · ${pct(count,total)}`;
 mount.innerHTML=`
  <h2>K3 · Gegenangriff nach Abwehr</h2>
  <div class="statCards"><div class="statCard"><span>Angriffspunkte / Versuche</span><b>${metric(result.counterAttackPoints)}</b></div><div class="statCard"><span>Fehler inkl. geblockt</span><b>${metric(result.counterAttackErrors)}</b></div></div>
  <p class="small">Ein K3-Angriff folgt auf die dokumentierte EVV-Abwehr eines Gegnerangriffs. Der Start der Rallye bleibt K1 oder K2.</p>
  <h2>Zuspieler-Cockpit</h2>
  <div class="grid2"><label>Zuspieler<select id="analysisSetter"><option value="">Alle</option>${setters.map(id=>`<option value="${esc(id)}">${esc(nm(id))}</option>`).join("")}<option value="__unknown">Unbekannt</option></select></label>
  <label>Spielsituation<select id="analysisPhase"><option value="">Alle</option><option value="K1">K1 · Rallye nach Annahme</option><option value="K2">K2 · Rallye nach EVV-Aufschlag</option><option value="K3">K3 · Zuspiel nach Abwehr</option></select></label></div>
  <div id="analysisSetterDetails"></div>
  <h2>Dankeball</h2>
  <dl><dt>Dokumentierte Chancen</dt><dd>${result.freeBallPoint.total}</dd>
  <dt>Organisierter Erstangriff</dt><dd>${metric(result.freeBallOrganized)}</dd>
  <dt>Direkter Angriffspunkt</dt><dd>${metric(result.freeBallKill)}</dd>
  <dt>Späterer Rallyegewinn</dt><dd>${metric(result.freeBallLater)}</dd>
  <dt>Rallye gewonnen</dt><dd>${metric(result.freeBallPoint)}</dd></dl>
  <p class="small">Jeder dokumentierte gegnerische Dankeball ist eine Chance. Mehrere Chancen können zum selben gewonnenen Ballwechsel gehören.</p>`;
 const update=()=>{
  const selected=$("analysisSetter").value;
  const setter=selected==="__unknown"?null:selected||undefined;
  const {targets,middle}=api.setterStats(result.sets,{setter,phase:$("analysisPhase").value});
  $("analysisSetterDetails").innerHTML=`
   <div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Zuspielziel</th><th>Pässe</th><th>Angriffspunkte</th><th>Angriffsfehler</th></tr></thead>
   <tbody>${targets.map(row=>`<tr><th scope="row">${row.target}</th><td>${metric(row.share)}</td><td>${metric(row.points)}</td><td>${metric(row.errors)}</td></tr>`).join("")}</tbody></table></div>
   <h3>Mitte nach Annahmequalität</h3><div class="statCards">${middle.map(row=>`<div class="statCard"><span>${row.quality}</span><b>${metric(row)}</b></div>`).join("")}</div>
   <p class="small">A+ = A3, A~ = A2, A− = A1. Die Mitte-Quote zählt das erste dokumentierte Zuspiel nach der Annahme. Der Angriffserfolg beschreibt die Folgeaktion. Eine technische Zuspielbewertung ist separat.</p>`;
 };
 $("analysisSetter").onchange=update;
 $("analysisPhase").onchange=update;
 update();
}
function stats(){
 let rr,label,marks;
 if(view==="match"||view==="live"){
  rr=allRallies();label=view==="match"?"MATCH":"LIVE / MATCH";marks=allMarks();
 }else{
  rr=ralliesForSet(view);label=`SATZ ${view}`;marks=marksForSet(view);
 }
 $("flow").innerHTML=`<div class="analysisLinks" aria-label="Analysebereiche"><a href="#playerReport">EVV</a><a href="#opponentAttackReport">Gegnerangriff</a><a href="#serveReport">Aufschlag</a><a href="#blockReport">Block</a><a href="#scoutingAnalysis">Zuspiel / K3</a></div>
 <section id="playerReport">${fullStatsFrom(rr,label)}</section><section id="opponentAttackReport">${opponentAttackReport(rr)}</section>
 <section id="serveReport">${serveReport(rr)}</section><section id="blockReport">${blockReport(rr)}</section>
 <section id="scoutingAnalysis" aria-label="Zuspiel und Dankeball"></section>`+trendPanel(rr)+opponentTrend(rr)+opponentPlayerStats(rr)+`<h3>EVV Zielkarte</h3><div id="statCourt" class="court"><div class="courtHint">NETZ ↑ · Landepunkte · ↓ GRUNDLINIE</div></div>`;
 renderScoutingAnalysis(rr);
 const court=$("statCourt");
 for(const mark of marks){
  const point=document.createElement("span");point.className="mark";point.style.left=mark.x*100+"%";point.style.top=mark.y*100+"%";court.appendChild(point);
 }
}
function zoneCenter(z){
 const col=(z-1)%3,row=Math.floor((z-1)/3);
 return [(col+.5)/3,(row+.5)/3]
}
function nineZonePicker(kind,payload){
 pendingMark=payload;
 modal(`<p class="zoneInstruction">Jetzt Landepunkt wählen: eine der 9 großen Zonen antippen</p><h2>${kind==="ACE"?"Aufschlag-Ass":kind==="OPP_ACE"?"Gegner-Ass":kind==="OPP_KILL"?"Gegnerangriff · Landepunkt":"Angriffspunkt"} · Zielzone</h2><div class="courtOrient"><b>↑ NETZ</b><span>1–3 netznah · 4–6 Mitte · 7–9 grundliniennah</span></div><div class="zone9">
 ${[1,2,3,4,5,6,7,8,9].map(z=>`<button type="button" data-zone="${z}"><b>${z}</b><span>${z<=3?"NETZ":z<=6?"MITTE":"GRUNDLINIE"}</span></button>`).join("")}
 </div><div class="courtOrient courtBaseline"><b>↓ GRUNDLINIE</b></div><button id="skipMark">Überspringen</button>`);
 document.querySelectorAll("[data-zone]").forEach(b=>b.onclick=()=>{
   const z=+b.dataset.zone,[x,y]=zoneCenter(z),p=pendingMark;if(p!==payload)return;
   p.data.targetZone=z;p.data.court={x,y};
   closeModal();commit(p.w,p.data,{x,y,zone:z,set:st.set,player:p.data.attacker||p.data.server||null,side:p.w,kind})
 });
 $("skipMark").onclick=()=>{if(pendingMark!==payload)return;closeModal();commit(payload.w,payload.data)}
}
function courtPicker(){nineZonePicker("KILL",pendingMark)}
// A substitute is tied to the original starter and can enter only once per set.
function canRecordBetweenRallies(){return st.started&&!st.setEnded&&!st.matchEnded&&view==="live"&&!draft.step&&!pendingMark}
function validateSub(out,inn){
 if(!canRecordBetweenRallies())return "Wechsel nur zwischen Rallyes im laufenden Satz";
 if(!st.lineup.includes(out)||st.lineup.includes(inn)||!byId(inn)||byId(inn).role==="L"||registeredLiberos("EVV").includes(inn))return "Spieler nicht verfügbar";
 if((st.liberoActive||st.liberoPendingReturn)&&out===st.liberoReplacedId)return "Zuerst die Rückkehr des Feldspielers im Libero-Planer erfassen";
 if(st.subCount>=6)return "Sechs reguläre Wechsel erreicht";
 const starters=(st.setStart&&st.setStart.lineup)||st.lineup;
 const pairs=st.subPairs||{},used=st.subUsed||[];
 if(used.includes(out)||used.includes(inn))return "Spieler hat seinen zulässigen Einsatz bereits abgeschlossen";
 if(pairs[out])return pairs[out]===inn?null:"Rückwechsel nur mit ursprünglichem Partner";
 if(!starters.includes(out))return "Ersatzspieler darf nur mit ursprünglichem Startspieler zurückwechseln";
 if(starters.includes(inn))return "Startspieler darf nur auf seine ursprüngliche Position zurückkehren";
 if(Object.values(pairs).includes(inn))return "Ersatzspieler bereits einem Wechselpaar zugeordnet";
 return null;
}
function replaceEVVPlayer(i,out,inn){
 st.lineup[i]=inn;
 st.roles[inn]=st.roles[out]||byId(out).role;
 delete st.roles[out];
 const replaceId=id=>id===out?inn:id;
 st.receiveIds=st.receiveIds.map(replaceId);
 for(const [rot,plan] of Object.entries(st.receivePlans)){
  if(Array.isArray(plan))st.receivePlans[rot]=plan.map(replaceId);
 }
}
function applySub(out,inn,voice){
 const err=validateSub(out,inn);if(err){toast(err);return false}
 const i=st.lineup.indexOf(out),pairs=st.subPairs||(st.subPairs={}),used=st.subUsed||(st.subUsed=[]);
 const isReturn=!!pairs[out], pos=courtPos(out);
 if(isReturn){delete pairs[out];used.push(out,inn)}else pairs[inn]=out;
 replaceEVVPlayer(i,out,inn);
 st.subCount++;
 syncLiberoRotation();
 st.events.push({type:"sub",team:"EVV",set:st.set,rot:st.rot,rally:st.rallies.length,out,inn,score:`${st.e}:${st.o}`,pos,basePos:i+1,return:isReturn,...(voice?{voice}:{})});
 render();toast(`${nm(inn)} ⇧ / ${nm(out)} ⇩`);return true;
}
function substitute(){
 if(!canRecordBetweenRallies())return toast("Wechsel nur zwischen Rallyes im laufenden Satz");
 const history=st.events.filter(e=>e.type==="sub"&&e.team!=="Gegner"&&e.set===st.set);
 const hist=history.length?history.map(e=>`<div class="small">${esc(e.score)} · ${esc(nm(e.out))} raus → ${esc(nm(e.inn))} rein${e.return?" (Rückwechsel)":""}</div>`).join(""):"<p class='small'>Noch keine Wechsel in diesem Satz.</p>";
 modal(`<h2>Spielerwechsel · Satz ${st.set}</h2><p class="small">${st.subCount} von 6 regulären Wechseln · Rückwechsel nur mit ursprünglichem Partner.</p><label>RAUS<select id="subOut">${st.lineup.map(id=>`<option value="${id}">${esc(nm(id))} · P${courtPos(id)}${(st.liberoActive||st.liberoPendingReturn)&&id===st.liberoReplacedId?" · Libero-Rückkehr zuerst erfassen":""}</option>`).join("")}</select></label><label>REIN<select id="subIn"></select></label><div class="grid2"><button id="cancelSub">Abbrechen</button><button id="doSub" class="primary">Wechsel bestätigen</button></div><h3>Wechselhistorie</h3>${hist}`);
 const out=$("subOut"),inn=$("subIn"),confirm=$("doSub");
 out.onchange=()=>{
  const candidates=roster.filter(player=>!validateSub(out.value,player.id));
  inn.innerHTML=candidates.map(player=>`<option value="${player.id}">${esc(player.name)} · ${esc(player.role)}</option>`).join("")||'<option value="">Kein zulässiger Wechsel</option>';
  confirm.disabled=!candidates.length;
 };
 out.onchange();
 $("cancelSub").onclick=closeModal;
 confirm.onclick=()=>{if(applySub(out.value,inn.value))closeModal()};
}
function canCorrectScore(){return st.started&&view==="live"&&!draft.step&&!pendingMark}
function correctScore(team,delta){
 if(!canCorrectScore())return toast("Punktkorrektur nur zwischen Rallyes in LIVE");
 if(st[team]+delta<0)return toast("Der Spielstand ist bereits 0");
 if(delta>0&&st.setEnded&&((team==="e"&&st.e>st.o)||(team==="o"&&st.o>st.e)))return toast("Das Team hat den Satz bereits gewonnen");
 const before=`${st.e}:${st.o}`;
 st.rallyUndo.push(snapshot("scoreCorrection"));
 st[team]+=delta;
 st.events.push({type:"scoreCorrection",set:st.set,team:team==="e"?"EVV":"Gegner",delta,before,after:`${st.e}:${st.o}`});
 checkEnd();closeModal();render();
}
function scoreFix(){
 if(!canCorrectScore())return toast("Punktkorrektur nur zwischen Rallyes in LIVE");
 const penalty=canAwardPenalty()?`<h3>Strafpunkt vergeben</h3><p class="small">Das gewählte Team erhält Punkt und Aufschlag. Bei Aufschlagwechsel rotiert es. Kein Eintrag in der Rallyestatistik.</p><div class="grid2"><button data-penalty="EVV">Strafpunkt für EVV</button><button data-penalty="Gegner">Strafpunkt für Gegner</button></div>`:"";
 modal(`<h2>Punkt korrigieren</h2><p class="small">Ändert den Spielstand. Rotation, Aufschlagrecht und Statistik bleiben erhalten.</p><div class="grid2"><button data-f="e,1">EVV +1</button><button data-f="e,-1">EVV −1</button><button data-f="o,1">Gegner +1</button><button data-f="o,-1">Gegner −1</button></div>${penalty}`);
 document.querySelectorAll("[data-penalty]").forEach(b=>b.onclick=()=>penaltyPoint(b.dataset.penalty));
 document.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{const [team,delta]=b.dataset.f.split(",");correctScore(team,Number(delta))});
}
function canStartNextSet(){return st.started&&st.setEnded&&!st.matchEnded&&st.set<5&&view==="live"&&!draft.step&&!pendingMark}
function archiveTeams(){
 const teams=clone(teamStates());
 for(const key of ["EVV","Gegner"])teams[key].liberos=registeredLiberos(key);
 return teams;
}
function prepareNextSet(){
 if(!canStartNextSet())return toast("Kein Satzwechsel möglich");
 const next=st.set+1;
 const team=opponentTeam();
 const available=Object.values(team.players).filter(player=>!registeredLiberos("Gegner").includes(player.id));
 const defaultStart=team.start.every(id=>available.some(player=>player.id===id))?team.start:team.lineup;
 const opponentChoices=defaultStart.map((id,i)=>`<label>P${i+1}<select id="nsOpp${i}">${available.map(player=>{
  const label=player.number?"#"+player.number:`Unbekannt · Startplatz ${team.start.indexOf(player.id)+1}`;
  return `<option value="${esc(player.id)}" ${player.id===id?"selected":""}>${esc(label)} · ${esc(player.role)}</option>`;
 }).join("")}</select></label>`).join("");
 modal(`<h2>Satz ${next} · neue Startaufstellung</h2><p class="small">P1–P6 sind die Startplätze, unabhängig von der EVV-App-Rotation. Die bisherige Aufstellung ist vorausgewählt.</p><div class="grid2">${lineupEditor("ns",st.lineup)}</div><label>EVV-App-Rotation beim Satzstart<select id="nsRot">${RULE_POSITIONS.map(n=>`<option value="${n}" ${n===st.rot?"selected":""}>R${n}</option>`).join("")}</select></label><details><summary>Gegner-Startsechs anpassen</summary><div class="grid3">${opponentChoices}</div></details><div class="grid2"><button id="nsRec">Gegner-Aufschlag · K1</button><button id="nsSrv" class="primary">EVV-Aufschlag · K2</button></div><button id="nsCancel">Abbrechen</button>`);
 const go=serv=>{
  if(!canStartNextSet())return toast("Kein Satzwechsel möglich");
  const picked=readLineupEditor("ns");if(!picked)return;const ids=picked.ids;
  const newRot=Number($("nsRot").value);
  if(!validRotation(newRot))return toast("Gültige Startrotation auswählen");
  const opponentStart=defaultStart.map((id,i)=>$("nsOpp"+i)?.value||id);
  if(new Set(opponentStart).size!==6||opponentStart.some(id=>!available.some(player=>player.id===id)))return toast("Sechs verschiedene Gegner-Feldspieler wählen");
  st.sets.push({set:st.set,e:st.e,o:st.o,teams:archiveTeams(),serving:st.serving,rallies:clone(st.rallies),marks:clone(st.marks),start:{roles:clone(st.setStart.roles),serving:st.setStart.serving},events:clone(st.events.filter(x=>Number(x.set)===st.set))});
  st.set=next;st.e=0;st.o=0;st.lineup=ids;st.roles=picked.roles;st.rot=newRot;st.oppRot=1;st.serving=serv;st.setEnded=false;st.matchEnded=false;
  st.liberoActive=false;st.liberoOnCourt="";st.liberoReplacedId="";st.liberoPendingReturn=false;
  st.receiveIds=[];st.receivePlans={};
  nextOpponentSet(opponentStart);
  st.rallies=[];st.rallyUndo=[];st.marks=[];st.subPairs={};st.subCount=0;st.subUsed=[];st.setStart={rot:newRot,oppRot:st.oppRot,serving:serv,lineup:clone(ids),roles:clone(st.roles)};
  syncLiberoRotation();
  draft={};clearDraftHistory();pendingMark=null;tab="rally";view="live";closeModal();render();toast(`Satz ${next} gestartet`);
 };
 $("nsRec").onclick=()=>go(false);$("nsSrv").onclick=()=>go(true);$("nsCancel").onclick=closeModal;
}

function importData(){
 const input=document.createElement("input");input.type="file";input.accept=".json,application/json";
 input.onchange=async()=>{try{
 const file=input.files&&input.files[0];if(!file)return;
 if(file.size>15*1024*1024)throw Error("Datei zu groß (maximal 15 MB)");
 const data=JSON.parse(await file.text());
 if(!["EVV-QuickScout-1","EVV-QuickScout-2"].includes(data?.schema)||(data.schema==="EVV-QuickScout-2"&&!data.match?.teams))throw Error("Kein gültiges QuickScout-Backup");
 if(!applySavedMatch(data.match,data.opponent,data.roster,true))return;
 invalidLocalSave=false;
 draft={};clearDraftHistory();pendingMark=null;view="live";tab="rally";setupUI();$("setup").classList.toggle("hidden",!!st.started);render();toast("Backup importiert");
 }catch(e){toast("Import fehlgeschlagen: "+e.message)}};input.click();
}
function newMatch(){
 const message=invalidLocalSave
  ?"Der gespeicherte Spielstand ist nicht lesbar. Ein bestätigter Neustart ersetzt die vorhandenen Daten. Über Import kannst du ein gültiges Backup laden."
  :"Der aktuelle Spielstand wird durch ein neues Spiel ersetzt. Exportiere ihn vorher als JSON, damit keine Daten verloren gehen.";
 modal(`<h2>Neues Spiel beginnen</h2><p>${message}</p><div class="grid2">${invalidLocalSave?"":'<button id="nmExport">Backup exportieren</button>'}<button id="nmCancel">Abbrechen</button></div><button id="nmConfirm" class="danger">Neues Spiel ohne Übernahme starten</button>`);
 if(!invalidLocalSave)$("nmExport").onclick=exportData;
 $("nmCancel").onclick=closeModal;
 $("nmConfirm").onclick=()=>{invalidLocalSave=false;st=freshWithPreferences();tacticsSelection={rotation:null,phase:"k1-pre",lane:"IV"};opponent={name:"Gegner",setter:"#",liberos:["#","#"],receivers:["#","#","#","#"]};draft={};draftHistory=[];pendingMark=null;tab="rally";view="live";closeModal();$("setup").classList.remove("hidden");setupUI();$("oppName").value="Gegner";["oppSetter","oppLibero1","oppLibero2","oppR1","oppR2","oppR3","oppR4"].forEach(id=>{if($(id))$(id).value=""});render();toast("Neues Spiel einrichten")};
}
function exportData(){
 const payload={schema:"EVV-QuickScout-2",version:APP_VERSION,exportedAt:new Date().toISOString(),opponent,match:packMatch()};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=`EVV_Scout_S${st.set}_${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function printReport(){
 const rr=allRallies(),r=rotationStats(rr),rec=statRowsFrom(rr);
 const popup=window.open("","_blank");if(!popup)return toast("Pop-ups für Druckansicht erlauben");
 const html=`<!doctype html><html lang="de"><meta charset="utf-8"><title>EVV Spielbericht</title><style>body{font:14px Arial;margin:25px;color:#182238}h1{border-bottom:3px solid #e87929;padding-bottom:12px}table{border-collapse:collapse;width:100%;margin:14px 0 25px}th,td{border:1px solid #ccd3dd;padding:7px;text-align:left}th{background:#edf1f6}.note{color:#5a6575} @media print{button{display:none}}</style><h1>EVV QuickScout · Matchbericht</h1><p>Gegner: ${esc(opponent.name)} · Version ${APP_VERSION} · Stand ${new Date().toLocaleString("de-DE")}</p><h2>Sätze</h2><table><tr><th>Satz</th><th>EVV</th><th>Gegner</th></tr>${st.sets.concat([{set:st.set,e:st.e,o:st.o}]).map(x=>`<tr><td>${x.set}</td><td>${x.e}</td><td>${x.o}</td></tr>`).join("")}</table><h2>K1/K2 je EVV-App-Rotation</h2><p>${rotationPositionHelp}</p><table><tr><th>EVV-App-Rotation</th><th>Regelposition Zuspieler (Ballwechsel)</th><th>K1 n</th><th>K1 %</th><th>K2 n</th><th>K2 %</th></tr>${r.map(x=>`<tr><td>R${x.rot}</td><td>${rotationSetterPositions(rr,x.rot)}</td><td>${x.k1}</td><td>${x.k1?x.k1p+"%":"–"}</td><td>${x.k2}</td><td>${x.k2?x.k2p+"%":"–"}</td></tr>`).join("")}</table>${blockReport(rr)}${opponentAttackReport(rr)}${serveReport(rr)}<h2>Spieler</h2><table><tr><th>Name</th><th>Annahmen</th><th>A2+A3</th><th>Angriffe</th><th>Kills</th><th>Effizienz</th></tr>${rec.filter(x=>x.rec||x.att).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.rec}</td><td>${x.a2+x.a3}</td><td>${x.att}</td><td>${x.kill}</td><td>${x.att?x.eff+"%":"–"}</td></tr>`).join("")}</table><h2>Coaching-Notizen</h2><p>Stärke: _______________________________________________________________________</p><p>Baustelle: _____________________________________________________________________</p><p>Nächstes Training: ____________________________________________________________</p><p class="note">K1 = Sideout, K2 = Breakpoint. Quoten nur mit Stichprobengröße interpretieren.</p><button onclick="window.print()">Drucken</button></html>`;
 popup.document.write(html);popup.document.close();
}
function rallyLabel(x){if(x.event==="OpponentServe"&&x.result==="ERROR")return "Aufschlagfehler Gegner";let a=[];if(x.serve)a.push(`Aufschlag ${x.serve}`);if(x.receiver&&x.reception)a.push(`Annahme ${x.receiver} ${x.reception}`);if(x.setterTarget)a.push(`Zuspiel ${x.setterTarget}`);if(x.attacker)a.push(`Angriff ${nm(x.attacker)} ${x.zone||""} ${x.result||""}`.trim());else if(x.event==="OpponentAttack")a.push(`Gegnerangriff ${x.result||""}`.trim());else if(!a.length)a.push(x.event||"Rally");return a.join(" → ")}
function recent(){
 const r=allRallies().slice(-3).reverse();
 const changes=st.events.filter(e=>["penalty","scoreCorrection"].includes(e.type)&&(view==="match"||e.set===(view==="live"?st.set:view)));
 const history=changes.length?`<details><summary>Strafpunkte und Korrekturen (${changes.length})</summary>${changes.map(e=>
  `S${esc(e.set)} · ${e.type==="penalty"?"Strafpunkt für":"Korrektur"} ${esc(e.team)} · ${esc(e.before)} → ${esc(e.after)}`).join("<br>")}</details>`:"";
 $("recent").innerHTML=`<h3>Letzte Rallys</h3><div class="history">${r.length?r.map(x=>`S${x.set} · ${esc(x.after)} · ${esc(rallyLabel(x))} · ${esc(x.winner)}`).join("<br>"):"Noch keine Rally"}</div>${history}`;
}
function render(persist=true){
 flowCourt?.destroy();flowCourt=null;
 renderHeader();renderNav();document.querySelectorAll("[data-tab]").forEach(b=>{
  const activeTab=b.dataset.tab===tab||(tab==="coach"&&b.dataset.tab==="tactics");
  b.classList.toggle("active",activeTab);
  b.setAttribute("aria-pressed",String(activeTab));
 });
 if(tab==="rally")rally();else if(tab==="lineup")lineupView();else if(tab==="opponent")opponentTab();else if(tab==="tactics")tacticsView();else if(tab==="coach")coach();else if(tab==="matchplan")matchplanView();else stats();
 renderLiveContext();recent();if($("finishedNew"))$("finishedNew").onclick=newMatch;
 $("nextSet").disabled=!canStartNextSet();$("substitute").disabled=!canRecordBetweenRallies();$("timeout").disabled=!canRecordBetweenRallies();
 $("scoreFix").disabled=!canCorrectScore();
 if(persist)saveLocal();
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render()});
$("startReceive").onclick=()=>start(false);$("startServe").onclick=()=>start(true);
function undoLast(){
 if(view!=="live"||!st.started)return toast("Undo nur in LIVE");
 const lastEvent=st.events[st.events.length-1];
 if(!draft.step&&!pendingMark&&(undoLiberoAdministration(lastEvent)||undoLiberoEvent(lastEvent))){
  if(lastEvent.team==="Gegner"&&lastEvent.addedOpponentPlayer){
   const team=st.opponentTeam,id=lastEvent.redesignatedLibero;
   if(team?.players[id]?.number===lastEvent.number&&team.players[id].role==="?"&&
      ![...team.start,...team.lineup,...team.liberos,...team.used].includes(id))delete team.players[id];
  }
  st.events.pop();
  render();toast("Letzten Libero-Eintrag zurückgesetzt");
  return;
 }
 if(!draft.step&&!pendingMark&&undoSub(lastEvent)){
  st.events.pop();
  render();toast("Letzten Spielerwechsel zurückgesetzt");
  return;
 }
 const entry=st.rallyUndo[st.rallyUndo.length-1];
 if(!entry)return toast("Keine Rally oder Punktkorrektur zum Undo");
 const isEvent=entry.kind!=="rally";
 if(st.events.length!==entry.eventCount+(isEvent?1:0)||(isEvent&&lastEvent?.type!==entry.kind))return toast("Nach einem späteren Spielereignis bitte Punktkorrektur verwenden");
 const last=isEvent?lastEvent:st.rallies.at(-1);
 if(last?.after!==`${st.e}:${st.o}`)return toast("Der Spielstand wurde bereits geändert. Bitte Punktkorrektur verwenden");
 st.rallyUndo.pop();restoreScore(entry);draft={};clearDraftHistory();pendingMark=null;
 render();toast(entry.kind==="penalty"?"Strafpunkt zurückgesetzt":isEvent?"Punktkorrektur zurückgesetzt":"Letzte Rally vollständig zurückgesetzt");
}
function undoLiberoAdministration(event){
 if(!event||!["liberoRedesignation","liberoUnavailable","liberoExpulsion"].includes(event.type)||!["EVV","Gegner"].includes(event.team)||
    event.set!==st.set||event.rally!==st.rallies.length)return false;
 if(event.type==="liberoUnavailable"||(event.type==="liberoRedesignation"&&event.unavailableLibero)){
  if(event.type==="liberoRedesignation"&&!liberoExpelled(event.team,event.unavailableLibero))return false;
  const unavailable=st.unavailableLiberos[event.team],index=unavailable.indexOf(event.unavailableLibero);
  if(index<0)return false;
  unavailable.splice(index,1);
 }
 return true;
}
function undoLiberoEvent(event){
 if(event?.type!=="libero"||!["EVV","Gegner"].includes(event.team)||event.set!==st.set||
    event.rally!==st.rallies.length||typeof event.previousPending!=="boolean")return false;
 const own=event.team==="EVV",team=st.opponentTeam;
 if(event.rot!==(own?st.rot:st.oppRot)||(!own&&!team))return false;
 const registered=registeredLiberos(event.team);
 const current=own?st.liberoOnCourt:team.replacement?.libero;
 if(!["enter","switch","return"].includes(event.action)||!registered.includes(event.libero)||
    !(own?st.lineup:team.lineup).includes(event.replaced))return false;
 const partner=own?st.liberoReplacedId:team.replacement?.replaced;
 if(event.action==="return"){
  if(current)return false;
 }else if(event.previousPending||current!==event.libero||partner!==event.replaced)return false;
 const previous=event.action==="switch"?event.previousLibero:event.action==="return"?event.libero:null;
 if(event.action==="switch"&&(!registered.includes(previous)||previous===current))return false;
 const unavailable=st.unavailableLiberos[event.team];
 if(event.unavailableLibero&&event.unavailableLibero!==previous)return false;
 if(event.expelledLibero&&event.expelledLibero!==previous)return false;
 if(unavailable.includes(previous)!==!!event.unavailableLibero)return false;
 if(event.unavailableLibero)unavailable.splice(unavailable.indexOf(previous),1);
 if(own){
  st.liberoOnCourt=previous||"";
  st.liberoReplacedId=previous?event.replaced:"";
  st.liberoActive=!!previous&&!event.previousPending;
  st.liberoPendingReturn=event.previousPending;
 }else{
  team.replacement=previous?{libero:previous,replaced:event.replaced,pending:event.previousPending}:null;
 }
 return true;
}
function undoSub(event){
 if(event?.type!=="sub"||!["EVV","Gegner"].includes(event.team)||event.set!==st.set||event.rally!==st.rallies.length)return false;
 const own=event.team==="EVV";
 const team=teamStates()[event.team];
 if(!team||event.rot!==(own?st.rot:st.oppRot))return false;
 const {out,inn,basePos}=event;
 if(!validRotation(basePos)||team.lineup[basePos-1]!==inn||team.subCount<1||
    !(own?byId(out):team.players[out])||team.lineup.includes(out))return false;
 if(event.return){
  if(!team.used.includes(inn)||!team.used.includes(out))return false;
  team.pairs[out]=inn;
  team.used=team.used.filter(id=>id!==out&&id!==inn);
 }else{
  if(team.pairs[inn]!==out)return false;
  delete team.pairs[inn];
 }
 if(own){
  replaceEVVPlayer(basePos-1,inn,out);
  st.subUsed=team.used;st.subCount--;
 }else{
  team.lineup[basePos-1]=out;
  st.opponentTeam.used=team.used;st.opponentTeam.subCount--;
 }
 return true;
}
$("undo").onclick=undoLast;$("newMatch").onclick=newMatch;
$("exportData").onclick=exportData;$("importData").onclick=importData;$("printReport").onclick=printReport;$("scoreFix").onclick=scoreFix;$("substitute").onclick=substitute;$("timeout").onclick=()=>{
 if(!canRecordBetweenRallies())return toast("Auszeit nur zwischen Rallyes im laufenden Satz");
 modal(`<h2>Auszeit erfassen</h2><p class="small">${timeoutSummary()}</p><p class="small">Spielstand ${st.e}:${st.o} · S${st.set} · R${st.rot}</p><div class="grid2"><button id="toEVV" class="primary">EVV-Auszeit</button><button id="toOpp">${esc(opponent.name)}-Auszeit</button></div><button id="toCancel">Abbrechen</button>`);
 const record=team=>{
  if(!canRecordBetweenRallies())return;
  if(timeoutCount(team)>=2)return toast(`${team}: zwei Auszeiten verbraucht`);
  st.events.push({type:"timeout",team,set:st.set,score:`${st.e}:${st.o}`,rot:st.rot});
  closeModal();tab="coach";render();showTimeoutCourt();toast(`${team}-Auszeit gespeichert`);
 };
 $("toEVV").onclick=()=>record("EVV");
 $("toOpp").onclick=()=>record("Gegner");
 $("toCancel").onclick=closeModal;
};$("nextSet").onclick=prepareNextSet;

// ---------- iPad/Safari voice layer ----------
let voiceRec=null,voiceListening=false,voicePending=null;
const SpeechAPI=window.SpeechRecognition||window.webkitSpeechRecognition;
function voiceSupported(){return !!SpeechAPI && window.isSecureContext}
function normVoice(t){return String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[.,;:!?]/g," ").replace(/\s+/g," ").trim()}
function playerFromVoice(t){let n=normVoice(t);return roster.find(p=>n.includes(normVoice(p.name)))}
function parseVoice(text){
 let n=normVoice(text),p=playerFromVoice(n),cmd={raw:text,confidence:"normal"};
 if(/\bundo\b|ruckgangig|zuruck/.test(n)) return {type:"undo",raw:text,label:"UNDO"};
 if(/punkt evv|evv punkt|punkt fur evv/.test(n)) return {type:"quick",winner:"EVV",raw:text,label:"EVV Punkt"};
 if(/punkt gegner|gegner punkt/.test(n)) return {type:"quick",winner:"Gegner",raw:text,label:"Gegner Punkt"};
 if(/aufschlag/.test(n)&&(/fehler/.test(n))) return {type:"serve",result:"ERR",raw:text,label:"Aufschlagfehler"};
 if(/aufschlag/.test(n)&&(/\bace\b|\bass\b/.test(n))) return {type:"serve",result:"ACE",raw:text,label:"Ace"};
 if(/annahme/.test(n)&&p){
   let q=(n.match(/\ba\s*([0-3])\b/)||n.match(/\b([0-3])\b/)); if(q) return {type:"reception",player:p.id,q:"A"+q[1],raw:text,label:`${p.name} Annahme A${q[1]}`}
 }
 if(/angriff|kill/.test(n)&&p&&/kill/.test(n)){
   let z=/\bvier\b|\b4\b/.test(n)?"IV":/\bdrei\b|\b3\b|mitte/.test(n)?"III":/\bzwei\b|\b2\b/.test(n)?"II":/pipe|hinterfeld/.test(n)?"HF":null;
   return {type:"kill",player:p.id,zone:z||"IV",raw:text,label:`${p.name} ${z||"IV"} KILL`}
 }
 if(/block/.test(n)&&p) return {type:"block",player:p.id,raw:text,label:`${p.name} Blockpunkt`};
 if(/wechsel/.test(n)){
   const direction=n.match(/\bwechsel\s+(.+?)\s+fur\s+(.+)$/);
   if(direction){
    const inn=roster.find(player=>normVoice(player.name)===direction[1]);
    const out=roster.find(player=>normVoice(player.name)===direction[2]);
    if(inn&&out&&inn!==out)return {type:"sub",inn:inn.id,out:out.id,raw:text,label:`Wechsel ${inn.name} für ${out.name}`};
   }
 }
 return {type:"unknown",raw:text,label:"Nicht sicher erkannt"}
}
function voiceConfirm(cmd){
 voicePending=cmd;
 modal(`<h2>🎙 Sprachbefehl</h2><div class="voiceheard">${esc(cmd.raw)}</div><p><b>Erkannt:</b> ${esc(cmd.label)}</p><div class="grid2"><button id="voiceNo">Verwerfen</button><button id="voiceYes" class="primary">✓ Übernehmen</button></div>`);
 $("voiceNo").onclick=()=>{voicePending=null;closeModal();stopVoiceRecognition()};
 $("voiceYes").onclick=()=>{closeModal();executeVoice(cmd);voicePending=null;stopVoiceRecognition()};
}
function executeVoice(c){
 if(c.type==="undo"){undoLast();return}
 if(!st.started||view!=="live"||st.setEnded||st.matchEnded)return toast("Sprachbefehl nur im laufenden Satz in LIVE");
 if(st.liberoPendingReturn)return liberoPlanner();
 if(st.opponentTeam?.replacement?.pending)return editOpponentLibero();
 if(c.type==="quick"){commit(c.winner,{event:"VoiceQuick",voice:c.raw});return}
 if(c.type==="serve"){
  if(!st.serving||draft.step)return toast("Sprachaufschlag nur zu Beginn einer EVV-Aufschlagrallye");
  const server=currentServerId();
  const serve=c.result==="ACE"?"ACE":"ERROR";
  const data={event:"Serve",serve,server,phase:"K2",voice:c.raw,chain:[{side:"EVV",type:"Serve",player:server,result:serve}]};
  if(serve==="ACE")nineZonePicker("ACE",{w:"EVV",data});else commit("Gegner",data);
  return;
 }
 if(c.type==="reception"){
  if(st.serving||draft.step)return toast("Sprachannahme nur zu Beginn einer Annahmerallye");
  if(!receivers().includes(c.player))return toast(`${nm(c.player)} ist nicht in der aktuellen Annahme`);
  const reception={receiver:c.player,reception:c.q,phase:"K1",voice:c.raw,chain:[{side:"EVV",type:"Reception",player:c.player,quality:c.q}]};
  if(c.q==="A0")return commit("Gegner",{...reception,event:"Reception",result:"DIRECT_ERROR"});
  draft={...reception,step:"evvBall2"};tab="rally";render();return
 }
 if(c.type==="kill"){
  const options=attackRoutesFor(c.player);
  const zone=c.zone==="HF"?options.find(route=>route==="PIPE"||route==="I"):c.zone;
  if(!attackers().includes(c.player)||!options.includes(zone))return toast("Sprachangriff in dieser Rotation nicht zulässig");
  const chain=clone(draft.chain||[]);
  const last=chain[chain.length-1];
  if(last?.type==="Attack"&&!last.result){
   if(last.player!==c.player||last.route!==zone)return toast("Sprachangriff passt nicht zur geöffneten Angriffsaktion");
   last.result="KILL";
  }else{
   chain.push({side:"EVV",type:"Attack",player:c.player,route:zone,result:"KILL"});
  }
  pendingMark={w:"EVV",data:{...draft,chain,event:"Attack",attacker:c.player,zone,result:"KILL",voice:c.raw}};
  courtPicker();return
 }
 if(c.type==="block"){if(!front().includes(c.player))return toast(`${nm(c.player)} ist aktuell nicht Vorderreihe`);commit("EVV",{event:"Block",player:c.player,result:"BLOCK",voice:c.raw});return}
 if(c.type==="sub"){applySub(c.out,c.inn,c.raw);return}
 toast("Befehl nicht übernommen")
}
// Privacy and Safari stability: single recognition per explicit tap; never retry automatically.
function stopVoiceRecognition(){
 voiceListening=false;
 const old=voiceRec;voiceRec=null;
 if(old){old.onend=null;old.onerror=null;old.onresult=null;try{old.abort()}catch(e){}}
 const b=$("voiceBtn");if(b)b.textContent="🎙 Sprache";
 const indicator=$("voiceState");if(indicator){indicator.textContent="🎙 Sprache aus";indicator.classList.remove("listening")}
}
function startVoiceRecognition(){
 if(!SpeechAPI||!window.isSecureContext)return;
 stopVoiceRecognition();
 voiceListening=true;
 const b=$("voiceBtn");if(b)b.textContent="⏹ Sprache stoppen";
 try{
  const rec=new SpeechAPI();voiceRec=rec;rec.lang="de-DE";rec.interimResults=false;rec.continuous=false;rec.maxAlternatives=3;
  rec.onresult=e=>{const heard=e.results[e.results.length-1][0].transcript;const cmd=parseVoice(heard);stopVoiceRecognition();if(cmd.type==="unknown")toast(`Nicht sicher: „${heard}“`);else voiceConfirm(cmd)};
  rec.onerror=e=>{const reason=e.error;stopVoiceRecognition();if(reason!=="aborted")toast("Sprache beendet: "+reason+" · zum erneuten Start tippen")};
  rec.onend=()=>{if(voiceListening){stopVoiceRecognition();toast("Sprache beendet · zum erneuten Start tippen")}};
  rec.start();
 }catch(e){stopVoiceRecognition();toast("Mikrofon nicht gestartet · Browserberechtigung prüfen")}
}
function toggleVoice(){
 if(voiceListening){stopVoiceRecognition();toast("Sprache ausgeschaltet");return}
 if(!SpeechAPI||!window.isSecureContext){toast("Sprache benötigt einen kompatiblen Browser und HTTPS");return}
 startVoiceRecognition();
}
window.addEventListener("pagehide",stopVoiceRecognition);
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopVoiceRecognition()});
$("voiceBtn").onclick=toggleVoice;

const restored=loadLocal();document.title=`EVV QuickScout V${APP_VERSION}`;if($("buildLabel"))$("buildLabel").textContent=`V${APP_VERSION}`;if($("setupVersion"))$("setupVersion").textContent=`V${APP_VERSION}`;setupUI();if(restored&&st.started)$("setup").classList.add("hidden");render(restored);
if(invalidLocalSave)toast("Gespeicherter Spielstand nicht lesbar. Backup importieren oder neues Spiel bestätigen.");
window.EVV_QS_TEST={editOpponentJerseys,jersey,newMatch,liberoPlanner,liberoCandidates,applyLiberoReplacement,opponentCourt,configureLiberos,configureLiberoSlots,liberoRoster,checkEnd,setWins,timeoutCount,timeoutSummary,saveSixPresets,loadSixPresets,opponentPlayerStats,trendPanel,tacticalPreset,importData,action,commit,applySub,undoLast,start,setView:v=>{view=v},getDraft:()=>clone(draft),setLineup:(ids,roles,rot,lib)=>{st.lineup=ids.slice();st.roles=Object.assign({},roles);st.rot=rot||1;if(lib)Object.assign(st,lib)},begin:(serv,rot)=>{st.started=true;st.serving=serv;st.rot=rot||st.rot;st.setStart={rot:st.rot,serving:serv,lineup:clone(st.lineup),roles:clone(st.roles)}},target,isSetWin,rotNext:r=>ROT_NEXT[r],fresh,state:()=>clone(st),courtPos,rotationMatrix,liberoEligible,syncLiberoRotation,currentServerId,front,receivers,attackOptions,attackRoutesFor,roleBaseRoute,roleOf,readLineupEditor,ralliesForSet,marksForSet,opponentReceivers,version:APP_VERSION};
})();
