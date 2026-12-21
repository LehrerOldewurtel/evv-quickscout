(function(){
"use strict";
const $=id=>document.getElementById(id), clone=x=>JSON.parse(JSON.stringify(x));
const APP_VERSION=globalThis.EVV_VERSION;
const ROT_NEXT={5:6,6:1,1:2,2:3,3:4,4:5}; // confirmed live-test convention: R5→R6→R1
let roster=[
{id:"johann",name:"Johann",role:"Z"},{id:"michael",name:"Michael",role:"AA1"},{id:"janik",name:"Janik",role:"MB1"},
{id:"jonas",name:"Jonas",role:"D"},{id:"maksym",name:"Maxim",role:"AA2"},{id:"dirk",name:"Dirk",role:"MB2"},
{id:"arthur",name:"Arthur",role:"AA"},{id:"lion",name:"Lion",role:"D"},{id:"david",name:"David",role:"AA/Z"},{id:"reinhold",name:"Reinhold",role:"Z"},{id:"felix",name:"Felix",role:"AA"},{id:"jens",name:"Jens",role:"MB/D"},{id:"amar",name:"Anmol",role:"L"},{id:"alex",name:"Sascha",role:"L"},{id:"niklas",name:"Niklas",role:"MB"}];
// Kader (dev.13): Die feste Liste bleibt die Grundlage für alte Spielstände. Der geräteweite Kader
// überschreibt Name, Rolle und Aktiv-Status und ergänzt neue Spieler mit eigenen IDs ("k-…").
const BASE_ROSTER=JSON.parse(JSON.stringify(roster));
const BASE_IDS=new Set(BASE_ROSTER.map(p=>p.id));
const KADER_API=globalThis.EVVRoster||null;
const kaderStorage=()=>{try{return globalThis.localStorage}catch(error){return null}};
let kader=KADER_API?KADER_API.loadKader(kaderStorage()):null;
function kaderEntry(id){return kader?.evv.find(entry=>entry.id===id)||null}
function applyKaderToRoster(){
 if(!kader)return;
 const entries=new Map(kader.evv.map(entry=>[entry.id,entry]));
 for(const base of BASE_ROSTER){
  const player=roster.find(p=>p.id===base.id),entry=entries.get(base.id);
  if(!player||!entry)continue;
  player.name=entry.name||base.name;
  player.role=entry.role&&entry.role!==KADER_API.normalizeRole(base.role)?entry.role:base.role;
  player.inactive=entry.active===false;
 }
 for(const entry of kader.evv){
  if(BASE_IDS.has(entry.id))continue;
  let player=roster.find(p=>p.id===entry.id);
  if(!player){player={id:entry.id};roster.push(player)}
  player.name=entry.name||`Nr. ${entry.number||"?"}`;player.role=entry.role||"";player.inactive=entry.active===false;
 }
 // Spieler aus geladenen Spielständen, die nicht (mehr) im Kader stehen, bleiben auflösbar, aber nicht wählbar.
 for(const player of roster)if(!BASE_IDS.has(player.id)&&!entries.has(player.id))player.inactive=true;
}
applyKaderToRoster();
const JERSEY={johann:"6",michael:"16",janik:"15",jonas:"12",maksym:"1",dirk:"4",arthur:"14",lion:"8",david:"10",felix:"20",jens:"7",amar:"99",alex:"?",niklas:"5"};
let openingDraftJerseys=null;
function jersey(id,includeDraft=true){
 const jerseys=includeDraft&&!st.started&&openingDraftJerseys!==null?openingDraftJerseys:st.evvJerseys;
 if(jerseys&&Object.hasOwn(jerseys,id))return jerseys[id];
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
function lineupEditor(prefix,ids,roles){return ids.map((id,i)=>`<label>P${i+1}<select id="${prefix}P${i}">${roster.filter(p=>(ids.includes(p.id)||(st.started?fieldEligible(p.id):true))&&(!p.inactive||ids.includes(p.id))).map(p=>`<option value="${p.id}" ${p.id===id?"selected":""}>${esc(nm(p.id))} #${esc(jersey(p.id))}</option>`).join("")}</select><select aria-label="Rolle für Platz ${i+1}" id="${prefix}R${i}">${roleOptions(roles?.[id]||roleOf(id))}</select></label>`).join("")}
function readLineupEditor(prefix){const ids=[0,1,2,3,4,5].map(i=>$(prefix+"P"+i).value),roles=[0,1,2,3,4,5].map(i=>$(prefix+"R"+i).value);if(ids.some(id=>!fieldEligible(id))){toast("Nur verfügbare Feldspieler aufstellen");return null}if(new Set(ids).size!==6||new Set(roles).size!==6||!ROLES.every(r=>roles.includes(r))){toast("Sechs verschiedene Spieler und jede Rolle genau einmal wählen");return null}return {ids,roles:Object.fromEntries(ids.map((id,i)=>[id,roles[i]]))}}
function roleForPosition(pos){const id=st.lineup[pos-1];return id?roleOf(id):""}
const byId=id=>roster.find(p=>p.id===id), nm=id=>(byId(id)||{name:id}).name;
let opponent={name:"Gegner",setter:"#",liberos:["#","#"],receivers:["#","#","#","#"]};
let tab="rally",view="live",draft={},draftHistory=[],pendingMark=null;
let st=fresh();
let serveObservation=null;
// Fokus-Modus: Live-Ansicht nur mit dem, was beim Scouten hilft. Standard an, pro Gerät gespeichert.
let focusMode=(()=>{try{return localStorage.getItem("qs.focusMode")!=="0"}catch(error){return true}})();
function fresh(){return{started:false,set:1,e:0,o:0,rot:1,oppRot:1,serving:true,setEnded:false,matchEnded:false,evvJerseys:{},evvLiberoAuto:false,opponentLiberoAuto:true,
lineup:["johann","michael","janik","jens","arthur","dirk"],roles:defaultRoles(),receiveIds:[],receivePlans:{},tacticPositions:{},opponentPositions:{},opponentSketchMarks:[],sixBoards:{},liberoIds:["amar"],unavailableLiberos:{EVV:[],Gegner:[]},liberoOnCourt:"",liberoReplacedId:"",liberoActive:false,liberoPendingReturn:false,
rallies:[],sets:[],rallyUndo:[],events:[],marks:[],setStart:null,subPairs:{},subCount:0,subUsed:[],defenseMap:null,attackTargetZone:5}}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),1100)}
let focusBeforeModal;
function modal(html){
 const overlay=$("modal"),box=$("modalBox");
 if(overlay.classList.contains?.("hidden"))focusBeforeModal=document.activeElement;
 box.classList?.remove?.("oqModal");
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
 overlay.classList.add("hidden");$("modalBox").innerHTML="";$("modalBox").classList?.remove?.("oqModal");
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
function setWins(team){
 const won=set=>team==="EVV"?set.e>set.o:set.o>set.e;
 let wins=st.sets.filter(won).length;
 if(st.recordedFromSet===2&&st.priorSetResult&&won(st.priorSetResult))wins++;
 if(st.setEnded&&won(st))wins++;
 return wins;
}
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
function linkedGame(){
 if(!window.location?.search)return null;
 const query=new URLSearchParams(window.location.search);
 const id=query.get("spiel"),name=query.get("gegner")?.trim();
 if(!id||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id)||!name||name.length>60)return null;
 return {id,name,set:query.get("satz")==="2"?2:1};
}
const gameEntry=linkedGame();
const DEFAULT_STORE_KEY="evvQuickScoutV2";
const GAME_STORE_PREFIX=`${DEFAULT_STORE_KEY}:game:`;
const STORE_KEY=gameEntry?GAME_STORE_PREFIX+gameEntry.id:DEFAULT_STORE_KEY;
const OPENING_DRAFT_KEY=STORE_KEY+":draft";
const LEGACY_STORE_KEY="evvQuickScoutV77";
let invalidLocalSave=false;
// Felder neben st/opponent aus einer neueren Version: beim Speichern unverändert zurückschreiben.
let storedExtras={};
function opponentMatchesEntry(name){
 if(!gameEntry)return true;
 const key=value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ").replace(/^tus[. ]+/, "");
 return key(name)===key(gameEntry.name);
}
function setUpLinkedGame(){
 if(!gameEntry)return;
 st.set=gameEntry.set;
 opponent.name=gameEntry.name;
}
function openLinkedSet(){
 if(gameEntry?.set===2&&st.set===1&&canStartNextSet()&&window.location?.hash!=="#blockReport")prepareNextSet();
}
const schmidtEntry={id:"tus-schmidt",name:"TUS Schmidt",set:2};
function readGameSummary(key){
 try{
  const raw=localStorage.getItem(key);
  if(raw==null)return null;
  const parsed=JSON.parse(raw);
  return isRecord(parsed)?parsed:{unreadable:true};
 }catch{return {unreadable:true}}
}
function knownGameSlots(){
 const ids=new Set([schmidtEntry.id]);
 if(gameEntry)ids.add(gameEntry.id);
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   if(!key?.startsWith(GAME_STORE_PREFIX))continue;
   const id=key.slice(GAME_STORE_PREFIX.length).replace(/:draft$/,"");
   if(/^[a-z0-9][a-z0-9-]{0,62}$/.test(id))ids.add(id);
  }
 }catch{/* The standard and Schmidt choices are available without storage discovery. */}
 return [null,...ids];
}
function gamePickerChoice(id){
 const current=(gameEntry?.id||null)===id;
 const key=id?GAME_STORE_PREFIX+id:DEFAULT_STORE_KEY;
 const saved=readGameSummary(key)||(!id?readGameSummary(LEGACY_STORE_KEY):null);
 const queued=readGameSummary(`${key}:draft`);
 const existing=current&&st.started?st:saved?.st;
 const set=existing?.started&&Number.isInteger(existing.set)&&existing.set>=1&&existing.set<=5?existing.set:undefined;
 const draft=(!existing?.started&&isRecord(queued)&&[1,2].includes(queued.set))?queued:null;
 const configured=id===schmidtEntry.id?schmidtEntry:current?gameEntry:null;
 const currentName=current?(st.started?opponent.name:$("oppName")?.value):null;
 const name=[configured?.name,currentName,draft?.opponentName,saved?.opponent?.name]
  .find(item=>typeof item==="string"&&item.trim()&&item.trim()!=="Gegner")?.trim().slice(0,60)||
  (id?id.replace(/-/g," "):"Bisheriges Spiel");
 let status;
 if((current&&invalidLocalSave)||(saved&&(!isRecord(saved.st)||typeof saved.st.started!=="boolean")))status="Spielstand nicht lesbar";
 else if(set&&nonNegativeInteger(existing.e)&&nonNegativeInteger(existing.o)){
  const phase=existing.matchEnded?"Spiel beendet":isSetWin(existing.e,existing.o,set)?"Satz beendet":"Laufend";
  status=`${phase} · Satz ${set} · ${existing.e}:${existing.o}`;
 }else if(existing?.started)status="Spielstand nicht lesbar";
 else if(draft||saved?.st?.started===false){
  status=`Entwurf · Satz ${draft?.set||existing?.set||configured?.set||1}`;
 }else if(queued?.unreadable)status="Entwurf nicht lesbar";
 else status=id?`Noch nicht eingerichtet · Satz ${configured?.set||1}`:"Noch nicht eingerichtet";
 const query=new URLSearchParams();
 if(id){
  query.set("spiel",id);query.set("gegner",name);query.set("satz",String((set||draft?.set||configured?.set)===2?2:1));
 }
 return {slot:id==="default"?":default":id||"default",name,status,current,href:id?`./?${query}`:"./"};
}
function keepOpeningDraft(){
 return typeof saveOpeningDraft!=="function"||saveOpeningDraft();
}
function openGamePicker(){
 const choices=knownGameSlots().map(gamePickerChoice);
 const rows=choices.map(({slot,name,status,current,href})=>{
  const tag=current?"div":"a";
  return `<${tag} class="game-picker-row" data-game-slot="${esc(slot)}" ${current?'aria-current="page"':`href="${esc(href)}"`}>
   <span><strong class="game-picker-name">${esc(name)}</strong><small class="game-picker-status">${slot==="default"&&name!=="Bisheriges Spiel"?"Bisheriges Spiel · ":""}${esc(status)}</small></span>
   <span class="game-picker-label">${current?"Aktiv":"Öffnen"}</span></${tag}>`;
 }).join("");
 modal(`<h2>Spiel auswählen</h2><p class="small">Auf diesem Gerät gespeicherte Spiele und Entwürfe.</p>
  <div id="gamePicker" class="game-picker-list">${rows}</div><button id="closeGamePicker" type="button">Schließen</button>`);
 for(const link of document.querySelectorAll("#gamePicker a")){
  const flush=event=>{if(!keepOpeningDraft())event.preventDefault()};
  link.onclick=flush;link.onauxclick=flush;
 }
 $("closeGamePicker").onclick=closeModal;
}
function sanitizeLiberoName(v){return String(v||"").trim().slice(0,45)}
function liberoRoster(){return roster.filter(p=>p.role==="L")}
function liberoCandidateOptions(selected){return `<option value="">Nicht gemeldet</option>`+roster.filter(p=>!p.inactive||p.id===selected).map(p=>`<option value="${esc(p.id)}" ${p.id===selected?"selected":""}>${esc(p.name)} #${jersey(p.id)}</option>`).join("")}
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
 const players=Object.fromEntries(roster.map(({inactive,...p})=>[p.id,{...p,number:jersey(p.id,false),allowedRoles:p.role.split("/")}]));
 // Unbekannte Felder einer neueren Version bleiben erhalten (docs/UPDATE.md).
 const EVV={...(isRecord(st.evvTeamExtra)?st.evvTeamExtra:{}),players,start:st.setStart?.lineup||st.lineup,startRotation:st.setStart?.rot||st.rot,
  lineup:st.lineup,roles:st.roles,rotation:st.rot,liberos:st.liberoIds,replacement,unavailable:st.unavailableLiberos.EVV,
  pairs:st.subPairs,used:st.subUsed,subCount:st.subCount,positions:st.tacticPositions,receivePlans:st.receivePlans};
 const away=st.opponentTeam||readOpponentTeam(null,opponent);
 const Gegner={...away,startRotation:st.setStart?.oppRot||1,rotation:st.oppRot,unavailable:st.unavailableLiberos.Gegner,positions:st.opponentPositions};
 return {EVV,Gegner};
}
const teamFields=["lineup","rot","oppRot","roles","opponentTeam","liberoIds","liberoOnCourt","liberoReplacedId",
 "liberoActive","liberoPendingReturn","unavailableLiberos","subPairs","subUsed","subCount","tacticPositions","opponentPositions","receivePlans","evvJerseys"];
function packMatch(){
 const match={...st,teams:teamStates()};
 for(const field of teamFields)delete match[field];
 delete match.evvTeamExtra;
 if(st.setStart)match.setStart={serving:st.setStart.serving,roles:st.setStart.roles,confirmed:st.setStart.confirmed};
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
    !validRotation(home.startRotation)||!validRotation(away.startRotation)||!isRecord(home.players)||
    !Array.isArray(home.liberos)||home.liberos.length>2||new Set(home.liberos).size!==home.liberos.length||
    home.liberos.some(id=>!byId(id)||home.lineup.includes(id)||home.start.includes(id)||home.used?.includes(id))||
    !validStoredReplacement(home,match.serving,[...home.liberos,...redesignations(match.events,"EVV")])||
    !validStoredReplacement(away,!match.serving,[...(away.liberos||[]),...redesignations(match.events,"Gegner")])||
    !BASE_ROSTER.every(({id})=>Object.hasOwn(home.players,id)&&home.players[id]?.id===id))throw Error("Ungültige Teamdaten");
 const {rotation,startRotation,unavailable,positions,...opponentTeam}=away;
 // Felder, die diese Version im EVV-Teil nicht kennt (neuere Version), unverändert durchreichen.
 const evvTeamExtra=Object.fromEntries(Object.entries(home).filter(([key])=>!EVV_TEAM_KEYS.has(key)));
 const rep=home.replacement;
 const evvJerseys=Object.fromEntries(roster.filter(({id})=>Object.hasOwn(home.players,id)).map(({id})=>[id,home.players[id].number]));
 if(match.setStart||match.started)match.setStart={...match.setStart,lineup:home.start,rot:home.startRotation,oppRot:startRotation};
 return {...match,lineup:home.lineup,roles:home.roles,rot:home.rotation,oppRot:rotation,opponentTeam,evvJerseys,
  subCount:home.subCount,subPairs:home.pairs,subUsed:home.used,liberoIds:home.liberos,
  liberoActive:!!rep&&!rep.pending,liberoPendingReturn:!!rep?.pending,liberoOnCourt:rep?.libero||"",liberoReplacedId:rep?.replaced||"",
  unavailableLiberos:{EVV:home.unavailable,Gegner:unavailable},tacticPositions:home.positions,receivePlans:home.receivePlans,opponentPositions:positions,
  ...(Object.keys(evvTeamExtra).length?{evvTeamExtra}:{})};
}
const EVV_TEAM_KEYS=new Set(["players","start","startRotation","lineup","roles","rotation","liberos","replacement","unavailable",
 "pairs","used","subCount","positions","receivePlans"]);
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
function saveLocal({replaceStarted=false}={}){
 if(invalidLocalSave)return false;
 if(!st.started&&!replaceStarted&&storedGameStarted()){
  toast("Dieses Spiel wurde in einem anderen Tab gestartet. Spiel neu laden.");
  return false;
 }
 try{localStorage.setItem(STORE_KEY,JSON.stringify({...storedExtras,st:packMatch(),opponent}));return true}
 catch(e){toast("Speicher voll: Bitte Backup exportieren");return false}
}
const isRecord=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const nonNegativeInteger=value=>Number.isSafeInteger(value)&&value>=0;
const validRotation=value=>Number.isInteger(value)&&value>=1&&value<=6;
// Gespeicherte Aufstellungen prüfen nur Struktur und bekannte Spieler. Ob jemand in diesem Spiel
// Libero ist, steht in den Libero-Angaben des Spielstands (liberoIds, Neubenennungen), nie in der
// geräteweiten Kaderrolle. Sonst macht eine spätere Kaderänderung gespeicherte Spiele unlesbar.
const validLineup=ids=>Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6&&ids.every(id=>byId(id));
// Auswahl im Aufstellungs- und Wechseldialog: Im laufenden Spiel zählen die gemeldeten Liberos
// dieses Spiels. Vor dem Spiel ist die Kaderrolle „L“ die Vorbelegung.
function fieldEligible(id){
 const player=byId(id);
 if(!player)return false;
 // Libero gilt pro Spiel: Vor dem Start entscheidet die Meldung in Libero 1/2, nicht die Grundrolle.
 // So kann ein Stamm-Libero als Außenangreifer spielen und ein Außenangreifer Libero sein.
 return st.started?!registeredLiberos("EVV").includes(id):!liberoSlotIds().includes(id);
}
// Die Kaderrolle „L“ darf einen Feldspieler des laufenden Spiels nicht zum Libero machen.
// Betroffene Spieler bekommen für diese Sitzung ihre Rolle aus dem Spielstand oder der festen Liste.
function guardMatchRoles(savedPlayers=null){
 if(!st?.started)return;
 const liberos=new Set(registeredLiberos("EVV"));
 const inMatch=new Set([...(st.lineup||[]),...(st.setStart?.lineup||[]),...(st.subUsed||[]),...Object.keys(st.subPairs||{})]);
 for(const id of inMatch){
  const player=byId(id);
  if(!player||player.role!=="L"||liberos.has(id))continue;
  const saved=isRecord(savedPlayers)?savedPlayers[id]?.role:null;
  const base=BASE_ROSTER.find(entry=>entry.id===id)?.role;
  player.role=[saved,base].find(role=>typeof role==="string"&&role&&role!=="L")||"";
 }
}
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
   liberoActive:entry.liberoActive,liberoPendingReturn:entry.liberoPendingReturn,
   ...(entry.automaticLiberoCount===1&&kind!=="scoreCorrection"?{automaticLiberoCount:1}:{})}];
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
 match.evvLiberoAuto=saved.evvLiberoAuto===true;
 match.opponentLiberoAuto=saved.opponentLiberoAuto===true;
 match.evvJerseys=validatedEvvJerseys(id=>match.evvJerseys?.[id]);
 match.defenseMap=normalizedDefenseMaps(saved.defenseMap);
 match.attackTargetZone=Number.isInteger(saved.attackTargetZone)&&saved.attackTargetZone>=1&&saved.attackTargetZone<=9?saved.attackTargetZone:5;
 // dev.13: Plan-Vorgaben nur übernehmen, wenn vorhanden; alte Spielstände bleiben ohne Feld.
 if(isRecord(saved.targetPlan))match.targetPlan=globalThis.EVV_MATCHPLAN?.normalizeTargetPlan?.(saved.targetPlan)||clone(saved.targetPlan);
 else delete match.targetPlan;
 if(![match.e,match.o].every(nonNegativeInteger)||!Number.isInteger(match.set)||match.set<1||match.set>5||
    !validRotation(match.rot)||!validRotation(match.oppRot)||typeof match.serving!=="boolean"||typeof match.started!=="boolean")throw Error("Ungültiger Spielstand oder Aufschlagzustand");
 if(match.recordedFromSet!=null&&(![1,2].includes(match.recordedFromSet)||match.recordedFromSet>match.set))throw Error("Ungültiger Einstiegssatz");
 if(match.priorSetResult!=null&&(match.recordedFromSet!==2||!isRecord(match.priorSetResult)||
  !validPriorSetResult(match.priorSetResult.e,match.priorSetResult.o)))throw Error("Ungültiges Ergebnis aus Satz 1");
 for(const key of ["rallies","marks","events","sets"]){
  if(!Array.isArray(match[key])||!match[key].every(isRecord))throw Error("Ungültige Spielhistorie");
 }
 const validRally=rally=>isRecord(rally)&&(rally.chain==null||(Array.isArray(rally.chain)&&rally.chain.every(isRecord)));
 if(!match.rallies.every(validRally))throw Error("Ungültige Ballwechselhistorie");
 for(const set of match.sets){
  if(!Array.isArray(set.rallies)||!set.rallies.every(validRally)||
     (set.marks!=null&&(!Array.isArray(set.marks)||!set.marks.every(isRecord))))throw Error("Ungültiger gespeicherter Satz");
  if(match.recordedFromSet===2&&set.set===1)throw Error("Erfassungsbeginn und Spielverlauf von Satz 1 widersprechen sich");
 }
 match.roles=migratedRoles(match.lineup,saved.roles);
 if(match.started||match.setStart!=null){
  const start=match.setStart??{};
  if(!isRecord(start)||(start.rot!=null&&!validRotation(start.rot))||(start.oppRot!=null&&!validRotation(start.oppRot)))throw Error("Ungültige Startrotation");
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
    match.subUsed.some(id=>!byId(id)))throw Error("Ungültige EVV-Wechseldaten");
 for(const key of ["receiveIds","rallyUndo","opponentSketchMarks"]){
  if(!Array.isArray(match[key]))match[key]=[];
 }
 for(const key of ["receivePlans","tacticPositions","opponentPositions","sixBoards"]){
  if(!isRecord(match[key]))match[key]={};
 }
 match.rallyUndo=migrateUndo(match);
 return match;
}
// Kaderspieler eines Spielstands, die auf diesem Gerät nicht im Kader stehen, aus dem Spielstand übernehmen.
function adoptSavedPlayers(saved){
 const players=isRecord(saved)&&isRecord(saved.teams)&&isRecord(saved.teams.EVV)?saved.teams.EVV.players:null;
 if(!isRecord(players))return;
 for(const [id,entry] of Object.entries(players)){
  if(byId(id)||!/^k-[a-z0-9-]{1,40}$/.test(id)||!isRecord(entry)||entry.id!==id)continue;
  roster.push({id,name:String(entry.name||id).slice(0,45),role:typeof entry.role==="string"?entry.role.slice(0,8):"",inactive:true});
 }
}
function applySavedMatch(saved,other,savedRoster,confirmImport){
 adoptSavedPlayers(saved);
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
 guardMatchRoles(saved.teams?.EVV?.players);
 if(st.started)syncLiberoRotation();
 return true;
}
function loadLocal(){
 let raw;
 try{
  raw=localStorage.getItem(STORE_KEY);
  if(raw==null&&!gameEntry)raw=localStorage.getItem(LEGACY_STORE_KEY);
  if(raw==null)return false;
  const saved=JSON.parse(raw);
  if(!opponentMatchesEntry(saved.opponent?.name))throw Error("Anderer Gegner im verlinkten Spiel");
  const loaded=applySavedMatch(saved.st,saved.opponent??opponent,saved.roster);
  if(loaded){const {st:_,opponent:__,...extras}=saved;storedExtras=extras}
  return loaded;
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
 return recordEvvLiberoReplacement(libero,replaced,{current,injury,redesignate,expelled});
}
function recordEvvLiberoReplacement(libero,replaced,{current="",injury=false,redesignate=false,expelled=false,automatic="",record=true}={}){
 const player=current?st.liberoReplacedId:replaced;
 if(injury||(expelled&&redesignate))st.unavailableLiberos.EVV.push(current);
 if(record)st.events.push({type:"libero",team:"EVV",set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,rot:st.rot,pos:courtPos(player),
  libero:libero||current,replaced:player,action:libero?(current?"switch":"enter"):"return",previousPending:!!st.liberoPendingReturn,
  ...(current&&libero?{previousLibero:current}:{}),...(injury||(expelled&&redesignate)?{unavailableLibero:current}:{}),
  ...(expelled?{expelledLibero:current}:{}),
  ...(redesignate?{redesignatedLibero:libero,number:jersey(libero)}:{}),...(automatic?{automatic}:{})});
 st.liberoOnCourt=libero;
 st.liberoReplacedId=libero?replaced:"";
 st.liberoActive=!!libero;
 st.liberoPendingReturn=false;
 return true;
}

function automaticEvvLiberoFor(lineupByPosition,roles,serving,{set=st.set,liberos=registeredLiberos("EVV"),enabled=st.evvLiberoAuto}={}){
 if(!enabled)return null;
 const match=set===st.set?st:{...st,set};
 const available=liberos.filter(id=>!lineupByPosition.includes(id)&&!st.unavailableLiberos.EVV.includes(id)&&!liberoExpelled("EVV",id,match));
 if(available.length!==1)return null;
 const candidates=(serving?[5,6]:[1,5,6]).filter(pos=>/^MB/.test(roles[lineupByPosition[pos-1]]||""));
 if(candidates.length!==1)return null;
 const [position]=candidates;
 return {libero:available[0],replaced:lineupByPosition[position-1],position};
}
function applyAutomaticEvvLibero(trigger,{record=true}={}){
 if(!st.evvLiberoAuto||!st.started||st.setEnded||st.matchEnded||
    (trigger!=="setStart"&&liberoSpacingError("EVV",false)))return false;
 if(st.liberoPendingReturn)return recordEvvLiberoReplacement("",st.liberoReplacedId,{current:st.liberoOnCourt,automatic:trigger,record});
 if(st.liberoActive)return false;
 const lineup=Array.from({length:6},(_,i)=>playerAtPos(i+1));
 const choice=automaticEvvLiberoFor(lineup,st.roles,st.serving);
 return choice?recordEvvLiberoReplacement(choice.libero,choice.replaced,{automatic:trigger,record}):false;
}

// Gegner-Libero-Automatik: Der gemeldete Libero ersetzt den jeweils hinteren MB.
// Der Zustand steckt im Snapshot (opponentReplacement), Undo stellt ihn daher mit der Rallye zurück.
function opponentLiberoAutoStatus(team=st.opponentTeam){
 if(!team)return {ready:false,reason:"Gegnerteam fehlt"};
 const liberos=(team.liberos||[]).filter(id=>!liberoUnavailable("Gegner",id));
 if(!liberos.length)return {ready:false,reason:"Libero-Nummer fehlt"};
 const lineup=team.lineup||team.start||[];
 const middles=lineup.filter(id=>team.players?.[id]?.role==="MB");
 if(middles.length!==2)return {ready:false,reason:`${middles.length} von 2 MB-Rollen in der Startsechs`};
 return {ready:true,libero:liberos[0]};
}
function applyAutomaticOpponentLibero(){
 if(!st.opponentLiberoAuto||!st.started||st.setEnded||st.matchEnded||!st.opponentTeam)return false;
 const team=st.opponentTeam,active=team.replacement;
 if(active&&!active.pending)return false;
 const status=opponentLiberoAutoStatus(team);
 if(!status.ready)return false;
 if(active)team.replacement=null;
 const candidates=RULE_POSITIONS.filter(opponentLiberoEligible).filter(position=>{
  const id=team.lineup[opponentSlot(position)-1];
  return team.players[id]?.role==="MB"&&id!==active?.replaced;
 });
 // Ein Wechsel zwischen zwei Liberos/MB braucht einen abgeschlossenen Spielzug; nach einer Rückkehr also erst beim nächsten Mal.
 if(candidates.length!==1||active)return !!active;
 const replaced=team.lineup[opponentSlot(candidates[0])-1];
 team.replacement={libero:status.libero,replaced,pending:false};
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
 checkEnd();
 if(prev.serving!==st.serving&&applyAutomaticEvvLibero("penalty"))prev.automaticLiberoCount=1;
 applyAutomaticOpponentLibero();
 closeModal();render();toast(`Strafpunkt für ${team} · ${st.e}:${st.o}`);
}
function commit(w,data={},mark=null){
 if(w!=="EVV"&&w!=="Gegner")throw new Error("Ungültiger Rallye-Sieger");
 if(!st.started||view!=="live")return toast("Rally nur in LIVE erfassen");
 if(st.setEnded||st.matchEnded)return toast("Satz ist beendet");
 if(st.liberoPendingReturn)return liberoPlanner();
 if(st.opponentTeam?.replacement?.pending)return editOpponentLibero();
 data=withVideoTime(withServeObservation(data));
 serveObservation=null;
 const prev=snapshot("rally");
 st.rallyUndo.push(prev);
 const before=`${st.e}:${st.o}`,rb=st.rot,oppBefore=st.oppRot,sb=st.serving;
 const evvRoles=Object.fromEntries(active().map(id=>[id,id===st.liberoOnCourt&&st.liberoActive?"L":roleOf(id)]));
 const evvSetterPosition=currentSetterPosition();
 awardPoint(w);
 if(mark)st.marks.push(mark);
 data=Object.assign({},data,{winner:w,before,after:`${st.e}:${st.o}`,rotation:rb,opponentRotation:oppBefore,servingBefore:sb,phase:data.phase||(sb?"K2":"K1"),set:st.set,evvRoles,evvSetterPosition,defenseMap:normalizedDefenseMaps(rallyDefenseMap||st.defenseMap)});
 rallyDefenseMap=null;
 st.rallies.push(data);
 checkEnd();
 if(sb!==st.serving&&applyAutomaticEvvLibero("rally"))prev.automaticLiberoCount=1;
 applyAutomaticOpponentLibero();
 draft={};clearDraftHistory();pendingMark=null;tab="rally";view="live";
 render();toast(`${w} ${before} → ${st.e}:${st.o}`);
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
 const steps=rotationSteps(st.setStart?.oppRot||1,st.oppRot||1);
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
 return rulePosition(st.opponentTeam.lineup,id,st.setStart?.oppRot||1,st.oppRot);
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
 const choices=isLibero?["L"]:opponentFieldRoles();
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
  `${opponentBenchHtml(team)}<label>Trikotnummer eingewechselt<input id="oppSubNumber" inputmode="numeric" maxlength="5"></label><label>Rolle<select id="oppSubRole">${options.map(role=>`<option value="${role}" ${team.players[out].role===role?"selected":""}>${role}</option>`).join("")}</select></label>`;
 modal(`<h2>Gegnerwechsel P${position} · ${esc(opponentPlayerLabel(team.players[out]))} raus</h2><p>${team.subCount} von 6 regulären Wechseln</p>${form}<div class="grid2"><button id="oppSubCancel">Abbrechen</button><button id="oppSubSave" class="primary">${returning?"Rückwechsel erfassen":"Wechsel erfassen"}</button></div>`);
 $("oppSubCancel").onclick=cancel;
 bindOpponentBench();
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
  <details${team.liberos.length?"":" open"}><summary>Libero-Meldung</summary><div class="grid2">${registration}</div><button id="oppLRegister">Meldung speichern</button><label class="pickRow"><input id="oppLAuto" type="checkbox"${st.opponentLiberoAuto?" checked":""}> Automatik: Libero für beide MB hinten</label></details>
  ${injury}${expulsion}${bench}${!active&&(redesignation||newCandidate)?`<details><summary>Neuen Libero benennen</summary>${redesignation}${newCandidate}</details>`:""}
  ${history?`<details><summary>Wechselhistorie</summary>${history}</details>`:""}<button id="oppLCancel">Schließen</button>`);
 $("oppLCancel").onclick=back;
 // Auch für ältere Spielstände nachträglich schaltbar.
 $("oppLAuto").onchange=event=>{st.opponentLiberoAuto=event.target.checked;saveLocal();render();editOpponentLibero(position,back)};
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
function attackers(){return active().filter(id=>{const p=byId(id);return p&&roleOf(id)!=="Z"&&!st.liberoIds.includes(id)})}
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
function setupUI({allowSchmidtProposal=false,restoreDraft=true}={}){
 const openingDraft=restoreDraft?readOpeningDraft():null;
 openingDraftJerseys=null;
 if(openingDraft?.evvJerseys){
  try{openingDraftJerseys=validatedEvvJerseys(id=>openingDraft.evvJerseys[id])}catch(error){/* Use the saved roster if the draft changed externally. */}
 }
 if(openingDraftJerseys===null&&!st.started&&kader?.evv.length){
  try{openingDraftJerseys=kaderJerseys()}catch(error){/* Doppelte Nummern im Kader: Spielstandnummern bleiben. */}
 }
 [1,2].forEach(i=>{const selected=st.liberoIds[i-1]||"";const slot=$("evvLiberoSlot"+i);if(slot)slot.innerHTML=liberoCandidateOptions(selected);const el=$("evvLiberoName"+i);if(el)el.value=selected&&["amar","alex"].includes(selected)?nm(selected):""});setupLiberoSelectors();
 $("startSix").innerHTML=lineupEditor("ss",st.lineup);
 const repl=$("evvLiberoReplaces");if(repl){repl.innerHTML=`<option value="">Niemand</option>`+roster.filter(p=>!liberoSlotIds().includes(p.id)&&!p.inactive).map(p=>`<option value="${esc(p.id)}">${esc(p.name)} #${jersey(p.id)}</option>`).join("")}
 const jerseys=$("editEvvJerseysSetup");
 if(jerseys)jerseys.onclick=()=>editEvvJerseys();
 setupOpeningLineups(openingDraft,allowSchmidtProposal);
 renderSetupPlanOffer();
 renderKaderPlacement();
}
// dev.13: In der Spieleinrichtung den gespeicherten Plan für denselben Gegner anbieten.
function renderSetupPlanOffer(){
 const name=$("oppName"),existing=document.querySelector?.("#setupPlanOffer");
 if(!name?.closest||st.started){existing?.remove?.();return}
 let box=existing;
 if(!box){
  box=document.createElement("div");box.id="setupPlanOffer";box.className="planOffer";
  (name.closest("label")||name).insertAdjacentElement("afterend",box);
  name.addEventListener("input",renderSetupPlanOffer);
 }
 const offer=planOffer(String(name.value??""));
 box.hidden=!offer;
 box.innerHTML=offer?`<p>Plan vom ${esc(new Date(offer.savedAt).toLocaleDateString("de-DE"))} gegen ${esc(offer.name)} gespeichert.</p><button type="button" id="setupPlanAdopt">Plan vom letzten Spiel übernehmen</button>`:"";
 if(offer)$("setupPlanAdopt").onclick=()=>{if(adoptPlanOffer())renderSetupPlanOffer()};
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
  let numbers;
  try{
   numbers=validatedEvvJerseys(id=>$("evvJersey-"+id).value);
  }catch(error){$("evvJerseyError").textContent=error.message;return}
  if(st.started)st.evvJerseys=numbers;
  else{
   openingDraftJerseys=numbers;
   document.querySelectorAll("#startSix option, #evvLiberoSlot1 option, #evvLiberoSlot2 option, #evvLiberoReplaces option").forEach(option=>{
    if(byId(option.value))option.textContent=`${nm(option.value)} #${jersey(option.value)}`;
   });
   openingServePreview();
  }
  const saved=st.started||saveOpeningDraft();
  closeModal();render(st.started);
  if(saved)toast("EVV-Trikotnummern gespeichert");
 };
}
function start(serv){
 if(invalidLocalSave){newMatch();return false}
 if(st.started)return false;
 if(storedGameStarted()){
  toast("Dieses Spiel wurde in einem anderen Tab gestartet. Spiel neu laden.");
  return false;
 }
 const openingSet=setupFirstSet(),priorSetResult=readPriorSetResult(openingSet);
 if(priorSetResult===undefined){toast("Satz 1 leer lassen oder ein gültiges Endergebnis eingeben");return false}
 const picked=readLineupEditor("ss");if(!picked)return false;
 const openingOpponent=openingOpponentSetup();
 const team=readOpponentTeam(null,openingOpponent);
 const opponentDraft=readOpponentDraft("ss",team,team.start);
 if(!opponentDraft)return false;
 const slots=liberoSlotIds(),libero=$("evvLiberoOnCourt").value,replaced=$("evvLiberoReplaces").value;
 if(picked.ids.some(id=>slots.includes(id)))return toast("Libero kann nicht gleichzeitig Startspieler sein");
 if(!!libero!==!!replaced)return toast("Libero und ersetzten Spieler gemeinsam auswählen");
 const pos=picked.ids.indexOf(replaced)+1;
 if(libero&&(!slots.includes(libero)||!([5,6].includes(pos)||(pos===1&&!serv))))return toast("Für den Libero einen berechtigten Hinterfeldspieler wählen");
 const previousState=st,previousOpponent=opponent,names=readLiberoNames();
 const previousLiberoNames=liberoRoster().map(player=>[player,player.name]);
 st=freshWithPreferences();
 // Abwehrpositionen und Angriffs-Zielzone aus dem Setup gelten für dieses Spiel.
 st.defenseMap=normalizedDefenseMaps(previousState.defenseMap);st.attackTargetZone=previousState.attackTargetZone||5;
 // dev.13: Vor dem Spiel angelegter Plan gilt für dieses Spiel.
 if(previousState.targetPlan)st.targetPlan=clone(previousState.targetPlan);
 if(!configureLiberoSlots(slots,names)){st=previousState;return false}
 if(openingDraftJerseys!==null)st.evvJerseys=openingDraftJerseys;
 st.lineup=picked.ids;st.roles=picked.roles;
 st.set=openingSet;st.recordedFromSet=openingSet;st.priorSetResult=priorSetResult;
 st.evvLiberoAuto=!!$("ssAutoLibero")?.checked;
 st.opponentLiberoAuto=$("ssOppAutoLibero")?$("ssOppAutoLibero").checked:true;
 opponent=openingOpponent;
 st.opponentTeam=opponentDraft.team;
 nextOpponentSet(opponentDraft.ids);
 st.rot=parseInt($("startRotation").value.slice(1),10)||1;
 st.oppRot=Number($("ssOppRot")?.value)||1;
 st.setStart={rot:st.rot,oppRot:st.oppRot,serving:serv,lineup:clone(st.lineup),roles:clone(st.roles)};
 st.serving=serv;st.started=true;
 if(libero)applyLiberoReplacement(libero,replaced);
 else if(typeof applyAutomaticEvvLibero==="function")applyAutomaticEvvLibero("setStart");
 applyAutomaticOpponentLibero();
 if(!saveLocal()){
  st=previousState;opponent=previousOpponent;
  for(const [player,name] of previousLiberoNames)player.name=name;
  return false;
 }
 clearOpeningDraft();
 $("setup").classList.add("hidden");render(false);
}
function currentServerId(){const id=playerAtPos(1);return st.liberoIds.includes(id)?st.liberoReplacedId:id}
function currentServer(){
 if(!st.serving){
  const number=st.started?opponentAt(1).number:"";
  return number?`${opponent.name} #${number}`:opponent.name;
 }
 const player=currentServerId();
 const number=jersey(player);
 return [nm(player||""),number&&number!=="?"?`#${number}`:""].filter(Boolean).join(" ");
}
function timeoutCount(team,set=st.set){return (st.events||[]).filter(x=>x.type==='timeout'&&x.team===team&&Number(x.set)===Number(set)).length}
function timeoutSummary(){const count=t=>timeoutCount(t);return `Auszeiten S${st.set}: EVV ${Math.min(2,count("EVV"))}/2 · ${esc(opponent.name)} ${Math.min(2,count("Gegner"))}/2${count("EVV")>2||count("Gegner")>2?" · ⚠ Historische Auszeiten prüfen":""}`}
function renderHeader(){
 const set=st.started?st.set:setupFirstSet();
 const rotation=st.started?`R${st.rot}`:$("startRotation")?.value||`R${st.rot}`;
 $("homeScore").textContent=st.e;$("oppScore").textContent=st.o;$("oppNameHead").textContent=opponent.name;$("setBadge").textContent=`S${set}${set===5?" · TB":""}`;$("rotationBadge").textContent=`EVV ${rotation}`;
 const setterPosition=$("setterPosition");
 if(setterPosition){
  setterPosition.hidden=!st.started;
  setterPosition.textContent=st.started?setterPositionLabel(currentSetterPosition()):"";
 }
 $("phase").textContent=st.serving?"K2":"K1";$("serveText").textContent=st.serving?"EVV Aufschlag":"Gegner Aufschlag";$("serverText").textContent=`Aufschlag: ${currentServer()}`;
 $("lineups").innerHTML=`<div class="timeoutSummary" aria-live="polite">${timeoutSummary()}</div><div class="lineup"><b>EVV · aktive Sechs</b><div class="chips">${active().map(id=>`<span class="chip">P${courtPos(id)} · ${esc(nm(id))}${jersey(id)!=="?"?` #${esc(jersey(id))}`:""} · ${esc(roleOf(id))}</span>`).join("")}</div></div><div class="lineup"><b>${esc(opponent.name)} · R${st.oppRot}</b><div class="chips">${opponentLineupOrder.map(pos=>{const player=opponentAt(pos);return `<span class="chip">P${pos} · ${player.number?`#${esc(player.number)}`:"Nr. offen"}${player.role!=="?"?` · ${esc(player.role)}`:""}</span>`}).join("")}</div></div>`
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
const tacticsPhases=[["k1-pre","K1 · vor dem Aufschlag"],["k1-post","K1 · nach dem Aufschlag"],["k2","K2 · Vorlage"],["defense","Abwehrschema"]];
const defenseRoutes=[["","Angriffsort offen"],["IV","IV"],["III","III"],["II","II"],["HINTERFELD","Hinterfeld"],["I","Hinterfeld I"],["PIPE","Pipe"]];
const tacticsOptions=(values,current)=>values.map(([value,label])=>`<option value="${value}" ${value===current?"selected":""}>${label}</option>`).join("");
let defenseSelection={team:"EVV",route:"",rotation:null,specific:false,observations:null};
let defenseObservation;
let flowCourt,liveCourt,timeoutCourt,matchplanFocus;

function freshWithPreferences(){
 const match=fresh();
 if(st.tacticalDefaults)match.tacticalDefaults=clone(Object.fromEntries(Object.entries(st.tacticalDefaults)
  .filter(([key])=>!key.startsWith("defense:Gegner:unbekannt:"))));
 if(st.matchplan)match.matchplan=clone(st.matchplan);
 match.defenseMap={...normalizedDefenseMaps(null),EVV:defenseMapFor("EVV")};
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
   {id:`p${position}`,playerId:evvId,team:"EVV",position,number:jersey(evvId),role:roleOf(evvId),libero:evvId===st.liberoOnCourt,name:nm(evvId),...positions[position]},
   {id:`p${position}`,playerId:other.id,team:"Gegner",position,number:other.number||"?",role:other.role,libero:other.libero??other.role==="L",name:opponent.name,...FIELD_POINTS[position]},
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

function defenseRouteKey(route){
 const normalized=String(route||"").trim().toUpperCase();
 return defenseRoutes.some(([value])=>value===normalized)?normalized:"";
}

function openDefenseVariant(team,route,{observations=null,analysisView=null}={}){
 const scouting=analysisView===null&&draft.step;
 const resumeTab=scouting?(tab==="tactics"?defenseSelection.resumeTab:tab):null;
 defenseSelection={team:team==="Gegner"?"Gegner":"EVV",route:defenseRouteKey(route),rotation:null,specific:false,
  observations,observationsMatch:st,analysisView,resumeTab,resumeDraft:scouting?draft:null};
 tacticsSelection.phase="defense";
 tab="tactics";view="live";render();
}

function captureDefenseObservation(team,route){
 if(defenseObservation?.match!==st||defenseObservation.rally!==st.rallies.length||defenseObservation.value.set!==st.set||
    defenseObservation.value.team!==team||defenseObservation.value.route!==defenseRouteKey(route))return null;
 const value=defenseObservation.value;
 defenseObservation=null;
 return value;
}

function defenseTacticsPlayers(team,rotation,route){
 const current=team==="EVV"?st.rot:st.oppRot;
 const formation=formationFor(team==="EVV"?rotation:st.rot,"k1-pre","IV");
 const players=formation.players.map(player=>{
  if(player.team==="EVV")return player.libero?{...player,replacementRole:roleOf(st.liberoReplacedId)}:player;
  const known=st.opponentTeam;
  const replacementAt=position=>known?.players[known.lineup[opponentSlot(position)-1]];
  if(team==="Gegner"&&rotation!==current){
   const steps=rotationSteps(current,rotation);
   const source=(player.position-1+steps)%6+1;
   const regular=replacementAt(source);
   return {...player,playerId:regular?.id,number:regular?.number||"?",role:regular?.role||"?",libero:false,teamLabel:opponent.name};
  }
  return {...player,teamLabel:opponent.name,replacementRole:player.libero?replacementAt(player.position)?.role:undefined};
 });
 const pattern=route ? globalThis.EVV_FORMATIONS.k2(["IV","III","II"].includes(route)?route:"I").positions : FIELD_POINTS;
 const roster=globalThis.EVVCourtBoard.defensePlayers(players.filter(player=>player.team===team),pattern);
 return [...roster,...players.filter(player=>player.team!==team).map(player=>({...player,...FIELD_POINTS[player.position]}))];
}

function defenseLandingObservations(team,route){
 if(team!=="EVV"||!route)return [];
 return allRallies().flatMap(rally=>(rally.chain||[]).filter(contact=>{
  const actual=defenseRouteKey(contact.route);
  return contact.side==="Gegner"&&contact.type==="Attack"&&actual&&
   (actual===route||(route==="HINTERFELD"&&["I","PIPE"].includes(actual)))&&
   Number.isInteger(contact.targetZone)&&contact.targetZone>=1&&contact.targetZone<=9;
 }).map(contact=>({zone:contact.targetZone,playerId:contact.playerId,set:rally.set})));
}

function defenseTacticsView(){
 const {team,route,specific}=defenseSelection;
 const current=team==="EVV"?st.rot||1:st.oppRot||1;
 const rotation=defenseSelection.rotation||current;
 const players=defenseTacticsPlayers(team,rotation,route);
 const defending=players.filter(player=>player.team===team);
 const setters=defending.filter(player=>player.role==="Z");
 const runner=setters.length===1?"P"+setters[0].position:"R"+rotation;
 const teamName=team==="EVV"?"EVV":opponent.name;
 const name=opponent.name.trim().toLowerCase();
 const scope=team==="EVV"?"team":name&&name!=="gegner"?encodeURIComponent(name):"unbekannt";
 const general=`defense:${team}:${scope}:${route||"OFFEN"}`;
 const rotationKey=`${general}:${runner}`;
 const layoutKey=`${rotationKey}:R${rotation}`;
 const defaults=st.tacticalDefaults||{};
 const base={arrows:[],positions:{}};
 const saved=defaults[rotationKey]||defaults[general]||base;
 const drawing=globalThis.EVVCourtBoard.normalizeDrawing(st.tacticalLayouts?.[layoutKey]||saved);
 const observedInMatch=defenseSelection.observationsMatch===st?defenseSelection.observations:null;
 const observations=observedInMatch??defenseLandingObservations(team,route);
 const zones=observations.filter(({zone})=>Number.isInteger(zone)&&zone>=1&&zone<=9);
 const wing=defending.find(player=>player.defenseSlot==="VI"&&/^AA/.test(player.role||""));
 const libero=defending.find(player=>player.defenseSlot==="V"&&player.libero);
 const analysisView=defenseSelection.analysisView;
 const fromAnalysis=analysisView!=null&&defenseSelection.observationsMatch===st;
 const analysisSet=analysisView==="live"?st.set:analysisView;
 const analysisSource=analysisSet==="match"?"dem Match":`Satz ${analysisSet}`;
 const fromScouting=!!draft.step&&defenseSelection.resumeDraft===draft;
 const observationAllowed=fromScouting&&rotation===current&&!!route;
 const info=[`${teamName} · R${rotation}`,team==="EVV"?`Gegner R${st.oppRot||1}`:null,
  rotation!==current?`Vorschau · aktuell R${current}`:null,setters.length===1?setterPositionLabel(setters[0].position):null,
  defaults[rotationKey]?"Läufervariante":defaults[general]?"Teamvariante":"Grundform",
  zones.length?`${zones.length} dokumentierte Landepunkte${observedInMatch?"":" im Match"}`:null].filter(Boolean).join(" · ");
 const options=tacticsOptions;
 const board=globalThis.EVVCourtBoard;
 const blockSettings=board.defenseBlockSettings(drawing.defenseBlock);
 const coverText=value=>{
  const {cover,shift}=board.defenseBlockPlan(route,value);
  return shift?cover==="line"?" · Diagonale offen":" · Linie offen":"";
 };
 $("flow").innerHTML=`<h2>Feldabwehr</h2><div class="tactics-options defenseOptions">
  <label>Modus<select id="tacticsPhase">${options(tacticsPhases,"defense")}</select></label>
  <label>Verteidigung<select id="tacticsDefenseTeam"><option value="EVV" ${team==="EVV"?"selected":""}>EVV</option><option value="Gegner" ${team==="Gegner"?"selected":""}>${esc(opponent.name)}</option></select></label>
  <label>Angriffsort<select id="tacticsDefenseLane">${options(defenseRoutes,route)}</select></label>
 </div><div class="defenseInfo">
  <p class="small" id="tacticsInfo">${esc(info)}<span id="tacticsDefenseCoverage">${coverText(blockSettings)}</span></p>
  ${fromAnalysis&&observedInMatch?`<p class="small" id="trainingDefenseScope" data-set="${analysisSet}" data-sample-size="${zones.length}">Aufstellung aus Satz ${st.set} · ${zones.length===1?"1 dokumentierter Landepunkt":`${zones.length} dokumentierte Landepunkte`} aus ${analysisSource}.</p>`:""}
  <p id="tacticsOverlap" class="tactics-overlap" role="status"></p>
 </div><div class="tacticActions defenseActions">
  <button id="tacticsDefenseSwap" ${wing&&libero?"":"disabled"}>AA ↔ L</button>
  <button id="tacticsSaveDefault">Variante speichern</button>
  ${fromScouting?`<button id="tacticsDefenseObserve" ${observationAllowed?"":"disabled"}>Als beobachtet vormerken</button><button id="tacticsDefenseResume">Zur Erfassung</button>`:""}
  ${fromAnalysis?`<button id="tacticsDefenseAnalysisResume" type="button">Zur Trainingsanalyse</button>`:""}
  <details id="tacticsDefenseOptions" class="defenseDetails" ${defenseSelection.optionsOpen?"open":""}>
   <summary>Abwehroptionen</summary>
   <div class="defenseOptionControls">
    <label>Blocktyp<select id="tacticsDefenseBlock">${options([["auto","Automatisch"],["single","Einerblock"],["double-ii","Doppelblock II"],["double-iv","Doppelblock IV"]],blockSettings.type)}</select></label>
    <label>Blockrichtung<select id="tacticsDefenseCover">${options([["neutral","Neutral"],["line","Linienblock"],["diagonal","Diagonalblock"]],blockSettings.cover)}</select></label>
    <label>App-Rotation<select id="tacticsDefenseRotation">${options([["","Aktuell (R"+current+")"],...RULE_POSITIONS.map(value=>[value,"R"+value])],defenseSelection.rotation||"")}</select></label>
    <label class="defenseScope"><input id="tacticsDefenseRotationSpecific" type="checkbox" ${specific?"checked":""}> Für diesen Läufer speichern</label>
    <button id="tacticsDefenseApply">Schema anwenden</button>
    <button id="tacticsDefenseUndo">Verschieben rückgängig</button>
   </div>
  </details>
 </div><div id="tacticsCourt" class="defenseCourt"></div>`;
 function keep(value){
  st.tacticalLayouts={...st.tacticalLayouts,[layoutKey]:value};
  const {type,cover}=board.defenseBlockSettings(value.defenseBlock);
  $("tacticsDefenseBlock").value=type;
  $("tacticsDefenseCover").value=cover;
  $("tacticsDefenseCoverage").textContent=coverText(value.defenseBlock);
  saveLocal();
 }
 flowCourt=globalThis.EVVCourtBoard.mount($("tacticsCourt"),{
  mode:"editor",playerOnly:true,players,drawing,defendingTeam:team,mirrorOpponent:true,labelPlayers:true,observations:zones,attackRoute:route,
  label:"Feldabwehr "+teamName,
  onChange:keep,
  onPlayerSelect:player=>{
   const role=player.role&&player.role!=="?"?player.role:"Rolle offen";
   const slot=globalThis.EVVCourtBoard.defenseSlot(player,flowCourt.getDrawing());
   $("tacticsOverlap").textContent=`${player.teamLabel||player.team} ${player.number==="?"?"Nr. offen":"#"+player.number} · ${role} · P${player.position}${slot?" · Abwehr "+slot:""}`;
  },
 });
 $("tacticsPhase").onchange=event=>{tacticsSelection.phase=event.target.value;render()};
 $("tacticsDefenseTeam").onchange=event=>{defenseSelection={...defenseSelection,team:event.target.value,rotation:null,observations:null};render()};
 $("tacticsDefenseLane").onchange=event=>{defenseSelection={...defenseSelection,route:defenseRouteKey(event.target.value),observations:null};render()};
 const detailOptions=$("tacticsDefenseOptions");
 detailOptions.ontoggle=()=>{if(detailOptions.isConnected)defenseSelection.optionsOpen=detailOptions.open};
 const updateBlock=()=>flowCourt.applyDrawing(board.configureDefenseDrawing(flowCourt.getDrawing(),defending,route,{
  type:$("tacticsDefenseBlock").value,cover:$("tacticsDefenseCover").value,
 }));
 $("tacticsDefenseBlock").onchange=updateBlock;
 $("tacticsDefenseCover").onchange=updateBlock;
 $("tacticsDefenseRotation").onchange=event=>{
  defenseSelection.rotation=Number(event.target.value)||null;
  defenseSelection.optionsOpen=detailOptions.open;
  render();
 };
 $("tacticsDefenseRotationSpecific").onchange=event=>{defenseSelection.specific=event.target.checked};
 if(fromScouting)$("tacticsDefenseResume").onclick=()=>{
  tab=defenseSelection.resumeTab||(draft.step.startsWith("opp")?"opponent":"rally");
  render();
 };
 if(fromAnalysis)$("tacticsDefenseAnalysisResume").onclick=()=>{
  defenseSelection={...defenseSelection,analysisView:null,observations:null,observationsMatch:null};
  tab="stats";view=analysisView;render();
  $("trainingReport")?.scrollIntoView?.({block:"start"});
 };
 $("tacticsDefenseApply").onclick=()=>flowCourt.applyDrawing(st.tacticalDefaults?.[rotationKey]||st.tacticalDefaults?.[general]||base);
 $("tacticsDefenseUndo").onclick=()=>flowCourt.undoDrawing();
 $("tacticsSaveDefault").onclick=()=>{
  defenseSelection.specific=$("tacticsDefenseRotationSpecific").checked;
  const key=defenseSelection.specific?rotationKey:general;
  st.tacticalDefaults={...st.tacticalDefaults,[key]:flowCourt.getDrawing()};
  defenseSelection.optionsOpen=false;
  saveLocal();
  render();
  toast("Abwehrvariante gespeichert");
 };
 if(wing&&libero)$("tacticsDefenseSwap").onclick=()=>{
  const value=flowCourt.getDrawing(), a=team+":"+wing.id, b=team+":"+libero.id;
  const left=flowCourt.playerPoint(wing),right=flowCourt.playerPoint(libero);
  flowCourt.applyDrawing({...value,defenseSwap:!value.defenseSwap,positions:{...value.positions,[a]:right,[b]:left}});
 };
 if(observationAllowed)$("tacticsDefenseObserve").onclick=()=>{
  const drawing=flowCourt.getDrawing(),{kind,cover}=board.defenseBlockPlan(route,drawing.defenseBlock);
  defenseObservation={match:st,rally:st.rallies.length,value:{team,route,set:st.set,rotation,block:{type:kind,cover},positions:defending.map(player=>{
   const xy=flowCourt.playerPoint(player);
   return {playerId:player.playerId,position:player.position,role:player.role,slot:globalThis.EVVCourtBoard.defenseSlot(player,drawing),x:xy.x,y:xy.y};
  })}};
  toast("Beobachtete Stellung für diesen Ballwechsel vorgemerkt");
 };
}

function tacticMode(){
 const current=st.serving?"k2":"k1-pre";
 const formation=formationFor(st.rot,current,"IV");
 const key=tacticsDrawingKey(formation,current,st.rot,"IV");
 return {formation,drawing:st.tacticalLayouts?.[key]||st.tacticalDefaults?.[key]||defaultTacticsDrawing(formation,current)};
}

function mountLiveCourt(root,editable=false){
 const {formation,drawing}=tacticMode();
 const servingTeam=st.serving?"EVV":"Gegner";
 // Aufschläger (P1 des aufschlagenden Teams) markieren, damit Läufer und Aufschlag im Bild sofort erkennbar sind.
 const players=(editable?formation.players.map(player=>({...player,...FIELD_POINTS[player.position]})):formation.players)
  .map(player=>({...player,server:player.position===1&&player.team===servingTeam&&!player.libero}));
 return globalThis.EVVCourtBoard.mount(root,{
  mode:"live",mirrorOpponent:true,players,drawing:editable?undefined:drawing,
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
 if(tacticsSelection.phase==="defense")return defenseTacticsView();
 const {rotation:preview,phase,lane}=tacticsSelection;
 const rotation=preview||st.rot;
 const formation=formationFor(rotation,phase,lane);
 const key=tacticsDrawingKey(formation,phase,rotation,lane);
 const drawing=st.tacticalLayouts?.[key]||st.tacticalDefaults?.[key]||defaultTacticsDrawing(formation,phase);
 const phases=tacticsPhases,options=tacticsOptions;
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
  mode:"editor",mirrorOpponent:true,players:formation.players,drawing,label:"Taktikvorlage beider Mannschaften",labelPlayers:true,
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
 const opponents=st.started?opponentAttackPlayers():[];
 const leader=scouting?.opponentAttackLeader?.(scouting.opponentAttacks(rallies),opponents,st.oppRot,st.set);
 const opponentLeader=leader&&{...leader,position:opponents.find(player=>player.number===leader.number)?.position};
 return {match:st,rallies,metrics:scouting?.summarize(rallies),liveMetrics:scouting?.summarize(st.rallies),
  serves:scouting?.serveAttempts?.(st.rallies),resolveServeTarget:plannedServeTargetId,opponentLeader,config:st.matchplan};
}

function plannedServeTargetId(number=st.matchplan?.serveTargetNumber){
 return number?Object.values(st.opponentTeam?.players||{}).find(player=>player.number===number)?.id:undefined;
}

function matchplanView(){
 $("flow").innerHTML=`<h2>Matchplan</h2>${targetPlanEditor()}${st.started?`<section id="planCompliance">${planComplianceReport(allRallies(),{scopeLabel:"Match"})}</section><section id="matchplanServePlan">${servePlanReport(st.rallies,{scopeLabel:`laufender Satz ${st.set}`})}</section><section id="matchplanAttack"><h2>Unser Angriff · Zielzone</h2>${attackTargetSelect()}<p class="servePlanHint" id="matchplanAttackTarget">${attackTargetLine(st.rallies,{label:`laufender Satz ${st.set}`})}</p>${defenseWeakLine(st.rallies)?`<p class="servePlanHint neutral" id="matchplanDefenseWeak">${defenseWeakLine(st.rallies,{label:`laufender Satz ${st.set}`})}</p>`:""}</section>`:""}<div id="matchplanEditor"></div>`;
 globalThis.EVV_MATCHPLAN?.mount($("matchplanEditor"),{
  ...matchplanContext(),
  focus:matchplanFocus,
  onChange:value=>{st.matchplan=value;saveLocal();renderLiveContext()},
 });
 matchplanFocus=null;
 const target=$("attackTargetZone");
 if(target)target.onchange=()=>{st.attackTargetZone=Number(target.value);saveLocal();matchplanView();toast(`Angriffs-Zielzone ${st.attackTargetZone}`)};
 bindTargetPlanEditor();
}

function renderLiveContext(){
 const panel=$("liveCourtPanel"),pacer=$("livePacer"),opponentSix=$("liveOpponentSix");
 const live=st.started&&view==="live"&&tab==="rally"&&!st.setEnded&&!st.matchEnded;
 $("workspaceMain").classList.toggle("liveWorkspace",live);
 document.body?.classList?.toggle("focusMode",focusMode&&live);
 // Schlanke Kopfzeile auch während eines laufenden Rallye-Schritts im Gegner-Tab (z. B. Gegner-Annahme nach EVV-Aufschlag).
 const rallyStep=st.started&&view==="live"&&!st.setEnded&&!st.matchEnded&&(tab==="rally"||(tab==="opponent"&&!!draft.step));
 document.body?.classList?.toggle("focusHeader",focusMode&&rallyStep);
 opponentSix.hidden=!live;
 if(live){
  // Blickrichtung von unserer Bank (wie Aufstellungskarte und Taktikfeld): hinten I · VI · V oben, vorne II · III · IV, Netz unten.
  const slots=opponentLineupOrder.map(position=>{
   const player=opponentAt(position);
   const server=position===1&&!st.serving;
   const role=player.role&&player.role!=="?"?player.role:"";
   const label=`<small>P${position}${role?" · "+esc(role):""}</small>`;
   // dev.14a: Jeder Platz ist zwischen Ballwechseln antippbar und öffnet die Aufstellungskarte mit Nummernblock.
   const editable=canRecordBetweenRallies();
   const entry=editable
    ?`<button${server&&!player.number?' id="liveOpponentServerEdit"':""} type="button" data-gk-live="${position}" aria-label="Gegner P${position} ${player.number?esc(opponentPlayerLabel(player)):"Nummer eintragen"}">${label}<strong>${player.number?esc(opponentPlayerLabel(player)):"Nr. eintragen"}</strong></button>`
    :`${label}<strong>${player.number?esc(opponentPlayerLabel(player)):"Offen"}</strong>`;
   return `<li class="liveCourtSlot${server?" currentServerSlot":""}"${server?' aria-label="Aktueller Aufschläger: P1 '+esc(opponentPlayerLabel(player))+'"':""}>${entry}</li>`;
  }).join("");
  const autoStatus=st.opponentLiberoAuto?opponentLiberoAutoStatus():null;
  const liberoNote=autoStatus&&!autoStatus.ready?`<p class="liveOpponentLiberoNote" role="status">L-Automatik: ${esc(autoStatus.reason)}</p>`:"";
  opponentSix.innerHTML=`<div class="liveOpponentHeading"><h2>${esc(opponent.name)}</h2><span>R${st.oppRot}</span></div>${liberoNote}<ol class="liveOpponentCourt" aria-label="Sechs Gegnerpositionen, Blick von unserer Bank">${slots}</ol><div class="liveOpponentNet netBelow">Netz · EVV-Seite</div>`;
  opponentSix.querySelectorAll?.("[data-gk-live]").forEach(button=>button.onclick=()=>opponentCardLive(Number(button.dataset.gkLive)));
 }
 if(!panel||!pacer||!globalThis.EVVCourtBoard||!globalThis.EVV_FORMATIONS)return;
 const show=live&&!draft.step;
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
 const rr=st.rallies,scouting=globalThis.EVV_SCOUTING,plan=globalThis.EVV_MATCHPLAN;
 const serves=scouting?.serveAttempts?.(rr)||[];
 const attacks=scouting?.opponentAttacks?.(rr)||[];
 const {opponentLeader,liveMetrics}=matchplanContext();
 const tacticsRoutes=["IV","III","II","PIPE","I","HINTERFELD"];
 const matchRoute=(attack,route)=>attack.route===route||(route==="HINTERFELD"&&["PIPE","I"].includes(attack.route));
 const routeButtons=[...tacticsRoutes,""].map(route=>{
  const sample=route?attacks.filter(attack=>matchRoute(attack,route)):[];
  const text=route?`${route==="PIPE"?"Pipe":route==="HINTERFELD"?"Hinterfeld":route}${sample.length?` · ${attackCount(sample)}`:""}`:"Grundform";
  return `<button type="button" data-timeout-route="${route}"${route===opponentLeader?.route?.name?' class="primary"':""}>${text}</button>`;
 }).join("");
 const servePlan=plan?.observedServePlan(serves,st.matchplan,plannedServeTargetId());
 const config=plan?.normalize(st.matchplan);
 const k2=plan?.rateStatus(liveMetrics?.k2||{count:0,total:0},config.rates.k2,config.minSample);
 const leaderText=opponentLeader?`#${esc(opponentLeader.number)}${opponentLeader.position?` · P${opponentLeader.position}`:""} · ${opponentLeader.tied>1?"Gleichstand":"meiste dokumentierte Angriffspunkte"} · ${opponentLeader.points}/${opponentLeader.attempts} · ${opponentLeader.rotation?`S${st.set}, Gegner-R${st.oppRot}`:"Match"}${opponentLeader.route?` · ${esc(opponentLeader.route.name)} ${opponentLeader.route.points}/${opponentLeader.route.attempts}`:""}`:"Für die aktuelle Gegner-Sechs fehlen zugeordnete Angriffspunkte.";
 modal(`<h2>Auszeit · ${st.e}:${st.o}</h2><p class="small">EVV – ${esc(opponent.name)} · Satz ${st.set} · ${esc(setterPositionLabel(currentSetterPosition()))} · ${timeoutSummary()}</p>
 ${coachTipBlock("timeout",{id:"coachTimeout",title:"Coaching-Tipps"})}${timeoutQuickLines(opponentLeader)}
 <div class="timeoutAnalysis">
  <section id="timeoutServe"><h3>1. Aufschlag · laufender Satz</h3>${servePlanHint(st.oppRot)}${servePlanHint(st.oppRot%6+1,{compact:true})}${servePressure(serves)}${servePlan?`<p>Ziel #${servePlan.number}: ${servePlan.count}/${servePlan.total} · ${servePlan.unknown} ohne belegten Empfänger. A0/A1: ${servePlan.weak}/${servePlan.rated} bei #${servePlan.number}.</p>`:""}${k2?`<p>K2: ${k2.count}/${k2.total} (${pct(k2.count,k2.total)}) · Soll ${config.rates.k2} %${k2.status==="neutral"?" · kleine Stichprobe":""}</p>`:""}<details><summary>Aufschläge im laufenden Satz</summary>${serveReport(rr)}</details></section>
  <section id="timeoutLosses"><h3>2. Wo verlieren wir Punkte?</h3>${unforcedReport(rr)}${lossReport(rr)}</section>
  <section id="timeoutDefense"><h3>3. Abwehr umstellen</h3><p>${leaderText}</p><div class="timeoutRoutes">${routeButtons}</div><details><summary>Block und Abwehr · Satz ${st.set}</summary>${blockReport(rr)}${defenseReport(rr)}</details><details><summary>Aktuelle Aufstellung ansehen</summary><div id="timeoutCourt"></div></details></section>
 </div><div class="grid2"><button id="timeoutNotes">Stiftnotizen</button><button id="timeoutClose">Zurück zum Spiel</button></div>`);
 timeoutCourt=mountLiveCourt($("timeoutCourt"));
 document.querySelectorAll("[data-timeout-route]").forEach(button=>button.onclick=()=>{
  const route=button.dataset.timeoutRoute;
  const observations=route?attacks.filter(attack=>matchRoute(attack,route)&&Number.isInteger(attack.targetZone)&&attack.targetZone>=1&&attack.targetZone<=9)
   .map(attack=>({zone:attack.targetZone,playerId:attack.playerId,set:attack.set})):[];
  closeModal();
  openDefenseVariant("EVV",route,{observations});
 });
 $("timeoutNotes").onclick=()=>{closeModal();pencilNotes()};
 $("timeoutClose").onclick=()=>{closeModal();tab="rally";render()};
}
function B(label,act,cls=""){return `<button class="${cls}" data-act="${esc(act)}">${label}</button>`}
function flowHead(title){return `<div class="flowTitle"><button class="backBtn" data-act="back">← Zurück</button><h2>${title}</h2><span></span></div>`}
function bindActs(){document.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>action(b.dataset.act))}
function setLastAttackResult(result){for(let i=(draft.chain||[]).length-1;i>=0;i--){if(draft.chain[i].side==="EVV"&&draft.chain[i].type==="Attack"){draft.chain[i].result=result;break}}}
function canRecordUnforcedError(){
 return st.started&&view==="live"&&!st.setEnded&&!st.matchEnded&&!pendingMark&&
  !st.liberoPendingReturn&&!st.opponentTeam?.replacement?.pending;
}
function recordUnforcedError(side){
 if(!canRecordUnforcedError()||!["EVV","Gegner"].includes(side))return;
 if(side==="EVV"&&draft.step==="evvAttackResult")return action("fin|UNFORCED");
 if(side==="Gegner"&&draft.step==="oppAttack")return action("of|UNFORCED");
 const winner=side==="EVV"?"Gegner":"EVV";
 const chain=(draft.chain||[]).concat({side,type:"UnforcedError",result:"ERROR"});
 commit(winner,{...draft,chain,event:"UnforcedError",result:"ERROR",unforcedErrorSide:side});
}
function unforcedErrorDialog(){
 if(!canRecordUnforcedError())return;
 modal(`<h2>Unforced Error</h2><p>Welches Team hat den Eigenfehler gemacht?</p><div class="grid2"><button id="unforcedEvv">EVV</button><button id="unforcedOpponent">${esc(opponent.name)}</button></div><button id="unforcedCancel" type="button">Abbrechen</button>`);
 $("unforcedEvv").onclick=()=>{closeModal();recordUnforcedError("EVV")};
 $("unforcedOpponent").onclick=()=>{closeModal();recordUnforcedError("Gegner")};
 $("unforcedCancel").onclick=closeModal;
}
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
 const attack={side:"Gegner",type:"Attack",route:draft.opponentAttackRoute||null,setTarget:draft.setterTarget||null,result,rotation:st.oppRot||1};
 const observation=attack.route&&typeof captureDefenseObservation==="function"?captureDefenseObservation("EVV",attack.route):null;
 if(observation)attack.defenseObservation=observation;
 const player=draft.opponentAttacker&&opponentAttackPlayers().find(candidate=>candidate.id===draft.opponentAttacker);
 if(!player)return attack;
 return {...attack,playerId:player.id,player:player.number?"#"+player.number:"",position:player.position,rotation:st.oppRot||1};
}
function opponentBlockPlayers(){
 return [2,3,4].map(position=>({...opponentAt(position),position})).filter(player=>player.id&&!player.libero&&player.role!=="L");
}
function opponentBlock(result){
 const player=opponentBlockPlayers().find(candidate=>candidate.id===draft.opponentBlocker);
 return {side:"Gegner",type:"Block",result,rotation:st.oppRot,
  ...(player?{playerId:player.id,player:player.number?"#"+player.number:"",position:player.position}:{})};
}
function currentServe(){
 if(st.serving){const player=currentServerId();return {side:"EVV",type:"Serve",playerId:player,player,rotation:st.rot};}
 const server=opponentAt(1);
 return {side:"Gegner",type:"Serve",playerId:server.id,player:server.number?"#"+server.number:"",rotation:st.oppRot};
}
function receptionDefensePosition(own,role,position,playerId=null){
 const defense=globalThis.EVV_SCOUTING?.defensePositionFor?.(role,position||null,defenseMapFor(own?"EVV":"Gegner"),playerId||null);
 return defense?.position?{defensePosition:defense.position}:{};
}
function receptionContact(side,playerId,quality,player=playerId){
 const own=side==="EVV";
 const opponentPosition=own||!playerId?null:RULE_POSITIONS.find(pos=>opponentAt(pos).id===playerId);
 const position=own&&playerId?courtPos(playerId):opponentPosition;
 const role=own&&playerId?roleOf(playerId):opponentPosition?opponentAt(opponentPosition).role:null;
 const observation=draft.receptionObservation;
 const observed=observation?.side===side&&observation.player===(player||"")?observation:null;
 return {side,type:"Reception",player:player||"",playerId:playerId||null,quality,
  position:position||null,rotation:own?st.rot:st.oppRot,role:role&&role!=="?"?role:null,
  ...receptionDefensePosition(own,role,position,playerId),
  ...(observed?observed.data:{})};
}
function opponentReceptionPlayer(label){
 const candidates=RULE_POSITIONS.map(opponentAt).filter(player=>player.number&&`#${player.number}`===label);
 return candidates.length===1?candidates[0]:null;
}
function receptionZoneButton(side,player){
 const saved=draft.receptionObservation;
 const data=saved?.side===side&&saved.player===player?saved.data:null;
 const text=[data?.receptionZone?`Zone ${data.receptionZone}`:"",data?.seam?"Naht":""].filter(Boolean).join(" · ");
 return B(text||"Ort / Naht",`receptionZone|${side}|${player}`,"reception-zone-action");
}
function editReceptionZone(side,player,{reopen=null,initial=null}={}){
 const own=side==="EVV";
 const ready=own?draft.step==="evvReceptionGrade"&&draft.receiver===player:
  side==="Gegner"&&draft.step==="oppReception"&&(!player||opponentReceivers().includes(player));
 if(!reopen&&(view!=="live"||pendingMark||!ready))return;
 const previous=draft.receptionObservation;
 const saved=reopen?(initial||{}):previous?.side===side&&previous.player===player?previous.data:{};
 const participants=own?receivers().filter(id=>id!==player).map(id=>({id,label:`${nm(id)} #${jersey(id)}`,player:nm(id)})):
  RULE_POSITIONS.map(opponentAt).filter(candidate=>candidate.number&&`#${candidate.number}`!==player)
   .map(candidate=>({id:candidate.id,label:opponentPlayerLabel(candidate),player:`#${candidate.number}`}));
 modal(`<h2>Annahmeort · ${esc((own?nm(player):player)||"Spieler offen")}</h2><label class="liberoRedesignationCheck"><input id="receptionSeam" type="checkbox"${saved.seam?" checked":""}> Naht / zwischen zwei</label>
  <label>Mitspieler an der Naht (optional)<select id="receptionSeamPartner"${saved.seam?"":" disabled"}><option value="">Offen</option>${participants.map(candidate=>`<option value="${esc(candidate.id)}"${candidate.id===saved.seamPartnerId?" selected":""}>${esc(candidate.label)}</option>`).join("")}</select></label>
  <div class="courtOrient"><b>↑ NETZ</b></div><div class="zone9">${Array.from({length:9},(_,index)=>{
   const zone=index+1,row=zone<=3?"Netznah":zone<=6?"Feldmitte":"Hinterfeld";
   return `<button type="button" data-reception-zone="${zone}" aria-pressed="${zone===saved.receptionZone}"><b>${zone}</b><span>${row}</span></button>`;
  }).join("")}</div><div class="courtOrient courtBaseline"><b>↓ GRUNDLINIE</b></div>
  <div class="grid2"><button id="receptionZoneWithoutPoint" type="button">Ohne Zone übernehmen</button><button id="receptionZoneCancel" type="button">Abbrechen</button></div>`);
 $("receptionSeam").onchange=event=>{$("receptionSeamPartner").disabled=!event.target.checked};
 const apply=zone=>{
  const seam=$("receptionSeam").checked;
  const partner=seam?participants.find(candidate=>candidate.id===$("receptionSeamPartner").value):null;
  const data={...(zone?{receptionZone:zone}:{}),...(seam?{seam:true,seamPartnerId:partner?.id||null,seamPartner:partner?.player||null}:{})};
  if(reopen)return reopen(data);
  draft.receptionObservation=zone||seam?{side,player,data}:null;
  closeModal();render();
 };
 document.querySelectorAll("[data-reception-zone]").forEach(button=>button.onclick=()=>apply(Number(button.dataset.receptionZone)));
 $("receptionZoneWithoutPoint").onclick=()=>apply(null);
 $("receptionZoneCancel").onclick=reopen?()=>reopen(saved):closeModal;
}
function pendingServeObservation(serve=currentServe()){
 return serveObservation?.rallies===st.rallies&&serveObservation.index===st.rallies.length&&
  serveObservation.side===serve.side&&serveObservation.server===(serve.playerId||serve.player)?serveObservation:null;
}
function withServeObservation(data){
 const chain=data.chain||[],serve=currentServe(),observation=pendingServeObservation(serve);
 const index=chain.findIndex(contact=>contact.type==="Serve"&&contact.side===serve.side);
 const reception=chain.some(contact=>contact.type==="Reception"&&contact.side!==serve.side);
 const aceZone=index>=0&&chain[index].result==="ACE"?data.targetZone:null;
 if(index<0&&!observation&&!reception)return data;
 const contact={...serve,...(index>=0?chain[index]:reception?{result:"IN"}:{})};
 // Eine nur vorbelegte Art wird nicht bei Aufschlagfehlern übernommen und sonst als vorbelegt gekennzeichnet.
 if(observation?.kind&&!(observation.prefilled&&contact.result==="ERROR")){
  contact.serveKind=observation.kind;
  if(observation.prefilled)contact.serveKindPrefilled=true;
 }
 if(contact.result!=="ERROR"&&(aceZone||observation?.zone))contact.serveTargetZone=aceZone||observation.zone;
 return {...data,chain:[contact,...chain.filter(item=>item.type!=="Serve")]};
}
// Video-Nacherfassung (video-entry.js): optionale Videozeit in Sekunden je Rallye.
function withVideoTime(data){
 const entry=globalThis.QSVideoEntry;
 const seconds=entry?.consumeVideoTime?entry.consumeVideoTime():entry?.videoTime?.();
 return Number.isInteger(seconds)&&seconds>=0?{...data,videoTime:seconds}:data;
}
const SERVE_KINDS={stand:"Standfloat",jumpFloat:"Sprungfloat",jumpSpin:"Sprung mit Topspin",other:"Anderer Aufschlag"};
function editServeObservation(){
 if(!canRecordBetweenRallies())return;
 const serve=currentServe(),saved=pendingServeObservation(serve);
 modal(`<h2>Aufschlag scouten · ${esc(currentServer())}</h2>${!st.serving?'<button id="scoutServeNumber">Aufschlägernummer ergänzen</button>':""}<div class="grid2">
  <label>Aufschlagart<select id="scoutServeType"><option value="">Nicht erfasst</option>${Object.entries(SERVE_KINDS).map(([key,label])=>`<option value="${key}" ${saved?.kind===key?"selected":""}>${label}</option>`).join("")}</select></label>
  <label>Zielzone<select id="scoutServeZone"><option value="">Nicht erfasst</option>${Array.from({length:9},(_,i)=>`<option value="${i+1}" ${saved?.zone===i+1?"selected":""}>${i+1} · ${i<3?"netznah":i<6?"Mitte":"grundliniennah"} · ${["links","Mitte","rechts"][i%3]}</option>`).join("")}</select></label></div>
  <p class="small">Wird mit dem nächsten erfassten Ballwechsel gespeichert.</p><div class="grid2"><button id="scoutServeCancel">Zurück</button><button id="scoutServeApply" class="primary">Übernehmen</button></div>`);
 $("scoutServeCancel").onclick=closeModal;
 if(!st.serving)$("scoutServeNumber").onclick=()=>editOpponentPlayer(1,editServeObservation);
 $("scoutServeApply").onclick=()=>{
  const kind=$("scoutServeType").value,zone=Number($("scoutServeZone").value);
  serveObservation=kind||zone?{rallies:st.rallies,index:st.rallies.length,side:serve.side,server:serve.playerId||serve.player,kind,zone}:null;
  closeModal();render();
 };
}
// Letzte erfasste Aufschlagart dieses EVV-Aufschlägers als Vorbelegung.
function lastServeKind(serve=currentServe()){
 const server=serve.playerId||serve.player;
 for(let i=st.rallies.length-1;i>=0;i--){
  const contact=(st.rallies[i].chain||[]).find(item=>item.type==="Serve"&&item.side===serve.side);
  if(contact?.serveKind&&(contact.playerId||contact.player)===server)return contact.serveKind;
 }
 return null;
}
function setServeObservation(changes){
 const serve=currentServe(),saved=pendingServeObservation(serve)||{};
 const next={kind:saved.kind||"",zone:saved.zone||0,...changes};
 serveObservation=next.kind||next.zone?{rallies:st.rallies,index:st.rallies.length,side:serve.side,server:serve.playerId||serve.player,kind:next.kind,zone:next.zone,prefilled:changes.prefilled??false}:null;
}
function serveDetailsInline({zoneLabel="Aufschlagziel",kindLabel="Aufschlagart"}={}){
 const saved=pendingServeObservation()||{};
 const zones=Array.from({length:9},(_,index)=>{
  const zone=index+1;
  return `<button type="button" data-act="sz|${zone}" aria-pressed="${saved.zone===zone}" title="${ZONE_NAMES[zone]}">${zone}</button>`;
 }).join("");
 const kinds=Object.entries(SERVE_KINDS).filter(([key])=>key!=="other")
  .map(([key,label])=>`<button type="button" data-act="sk|${key}" aria-pressed="${saved.kind===key}">${label.replace("Sprung mit Topspin","Topspin")}</button>`).join("");
 return `<div class="serveInline"><div><div class="serveInlineLabel">${zoneLabel} <small>(optional)</small></div><div class="serveZoneGrid" aria-label="Aufschlagziel, Netz oben"><span class="serveZoneNet">Netz</span>${zones}</div></div>
  <div><div class="serveInlineLabel">${kindLabel}${saved.prefilled?' <small>vorbelegt</small>':""}</div><div class="serveKindRow">${kinds}</div></div></div>`;
}
function opponentReceptionRows(){
 const liberos=[1,2,3,4,5,6].map(opponentAt).filter(p=>p.libero||p.role==="L").map(p=>"#"+p.number);
 const named=opponentReceivers();
 const qualityButtons=act=>["A3","A2","A1","A0"].map(q=>B(q,`${act}|${q}`,q==="A0"?"bad":"")).join("");
 const rows=named.map(r=>{
  const position=RULE_POSITIONS.find(pos=>{const p=opponentAt(pos);return p.number&&`#${p.number}`===r});
  return `<div class="row"><span>${esc(r)}${position?` · P${position}`:""}${liberos.includes(r)?" · L":""} ${receptionZoneButton("Gegner",r)}</span>${qualityButtons(`or|${r}`)}</div>`;
 });
 // Positionen ohne bekannte Nummer bleiben über den Regelplatz auswertbar.
 const covered=new Set(named);
 for(const position of [5,6,1,4,2]){
  const player=opponentAt(position);
  const label=player.number?`#${player.number}`:"";
  if(label&&covered.has(label))continue;
  const backRow=[5,6,1].includes(position);
  if(!backRow&&player.role!=="AA")continue;
  const role=player.role&&player.role!=="?"?player.role:"";
  rows.push(`<div class="row positionReceiver"><span>P${position}${role?" · "+esc(role):""} · ${label?esc(label):"Nr. offen"}</span>${qualityButtons(`orp|${position}`)}</div>`);
 }
 rows.push(`<div class="row"><span>Unbekannt ${receptionZoneButton("Gegner","")}</span>${qualityButtons("or|")}</div>`);
 return rows.join("");
}
// ---------- dev.12: Abwehrpositionen nach Rolle (EVV und Gegner) ----------
const DEFENSE_ROLE_LABELS={MB:"Mittelblocker (MB)",L:"Libero (L)",AA:"Außenangreifer (AA)",Z:"Zuspieler (Z)",D:"Diagonal (D)"};
function normalizedDefenseMaps(value){
 const api=globalThis.EVV_SCOUTING;
 if(!api)return value||{};
 return {EVV:api.normalizeDefenseMap(value?.EVV),Gegner:api.normalizeDefenseMap(value?.Gegner)};
}
// Zuordnung des laufenden Rallye-Entwurfs: zu Rallyebeginn festgehalten, Änderungen gelten ab der nächsten Rallye.
let rallyDefenseMap=null;
function defenseMapFor(team){return normalizedDefenseMaps(draft.step&&rallyDefenseMap?rallyDefenseMap:st.defenseMap)[team]}
// Abwehrposition I–VI eines EVV-Spielers jetzt (Rolle + Regelplatz, Libero über courtPos).
function evvDefenseFields(id){
 if(!id)return {};
 const position=courtPos(id)||null;
 const defense=globalThis.EVV_SCOUTING?.defensePositionFor?.(roleOf(id),position,defenseMapFor("EVV"),id);
 return {position,...(defense?.position?{defensePosition:defense.position}:{})};
}
// Welcher Gegnerspieler steht jetzt laut Zuordnung auf der Feldposition (I–VI)?
function opponentDefenderAt(defensePosition){
 const api=globalThis.EVV_SCOUTING;
 if(!api||!defensePosition)return null;
 const hits=RULE_POSITIONS.map(position=>({position,player:opponentAt(position)})).filter(({position,player})=>
  api.defensePositionFor(player.role,position,defenseMapFor("Gegner"),player.id||null)?.position===defensePosition);
 return hits.length===1?hits[0]:null;
}
function defenseMapEditor(){
 const maps=normalizedDefenseMaps(st.defenseMap);
 const live=st.started&&!st.setEnded&&!st.matchEnded;
 const drafting=!!draft.step;
 const select=(team,role)=>`<select id="dm${team}${role}" aria-label="${team} ${DEFENSE_ROLE_LABELS[role]} hinten">${["V","VI","I"].map(position=>`<option value="${position}"${maps[team].back[role]===position?" selected":""}>${position}</option>`).join("")}</select>`;
 const rows=["MB","L","AA","Z","D"].map(role=>`<tr><th scope="row">${DEFENSE_ROLE_LABELS[role]}</th><td>${select("EVV",role)}</td><td>${select("Gegner",role)}</td></tr>`).join("");
 // dev.13: EVV-Ausnahmen je Spieler (hinten), gleiches Datenformat wie beim Gegner (defenseMap.EVV.players).
 const evvIds=[...new Set([...st.lineup,...(st.liberoIds||[])])].filter(Boolean);
 const evvPlayers=maps.EVV.players||{};
 const playerRows=evvIds.map((id,index)=>`<tr><th scope="row">${esc(nm(id))}${jersey(id)!=="?"?` #${esc(jersey(id))}`:""} · ${esc(roleOf(id)||"?")}</th><td><select id="dmEvvPlayer${index}" data-dm-player="${esc(id)}" aria-label="${esc(nm(id))} hinten"><option value="">Rolle</option>${["V","VI","I"].map(position=>`<option value="${position}"${evvPlayers[id]?.back===position?" selected":""}>${position}</option>`).join("")}</select></td></tr>`).join("");
 modal(`<h2>Abwehrposition hinten je Rolle</h2><p class="small">Feldpositionen aus Sicht des jeweiligen Teams: hinten V links, VI Mitte, I rechts. Standard: MB und Libero V, Außenangreifer VI, Zuspieler und Diagonal I. Vorne gilt MB III, AA IV, Z/D II.${live?` Eine Änderung gilt ab der nächsten Rallye und lässt sich mit Undo zurücknehmen.${drafting?" Die laufende Rallye behält ihre Zuordnung.":""}`:""}</p>
 <div class="tableScroll"><table class="statsTable defenseMapTable"><thead><tr><th>Rolle</th><th>EVV</th><th>${esc(opponent.name)}</th></tr></thead><tbody>${rows}</tbody></table></div>
 ${playerRows?`<details id="dmEvvPlayers"><summary>EVV · Ausnahme je Spieler (hinten)</summary><div class="tableScroll"><table class="statsTable defenseMapTable"><tbody>${playerRows}</tbody></table></div></details>`:""}<p class="small">Gegner-Spieler einzeln zuordnen: <button type="button" id="dmOpponentQuick">Gegner schnell erfassen</button></p>
 <div class="grid3"><button id="dmReset" type="button">Standard</button><button id="dmCancel" type="button">Abbrechen</button><button id="dmSave" type="button" class="primary">Speichern</button></div>`);
 $("dmCancel").onclick=closeModal;
 if($("dmOpponentQuick"))$("dmOpponentQuick").onclick=opponentQuickEntry;
 $("dmReset").onclick=()=>{for(const team of ["EVV","Gegner"])for(const role of ["MB","L","AA","Z","D"])$(`dm${team}${role}`).value=globalThis.EVV_SCOUTING.DEFAULT_DEFENSE_MAP.back[role];document.querySelectorAll("[data-dm-player]").forEach(field=>{field.value=""})};
 $("dmSave").onclick=()=>{
  const next=normalizedDefenseMaps(st.defenseMap);
  for(const team of ["EVV","Gegner"])for(const role of ["MB","L","AA","Z","D"])next[team].back[role]=$(`dm${team}${role}`).value;
  const evvExceptions={...(next.EVV.players||{})};
  document.querySelectorAll("[data-dm-player]").forEach(field=>{
   const id=field.dataset.dmPlayer,entry={...(evvExceptions[id]||{})};
   if(field.value)entry.back=field.value;else delete entry.back;
   if(Object.keys(entry).length)evvExceptions[id]=entry;else delete evvExceptions[id];
  });
  next.EVV=globalThis.EVV_SCOUTING.normalizeDefenseMap({...next.EVV,players:evvExceptions});
  const before=normalizedDefenseMaps(st.defenseMap);
  if(JSON.stringify(before)===JSON.stringify(next)){closeModal();return toast("Abwehrpositionen unverändert")}
  st.defenseMap=next;
  // Im laufenden Satz als Ereignis protokollieren: jede Rallye trägt ihre damals gültige Zuordnung.
  if(st.started)st.events.push({type:"defenseMap",set:st.set,rally:st.rallies.length,before,after:clone(next)});
  saveLocal();closeModal();render();toast(st.started?"Abwehrpositionen gelten ab der nächsten Rallye":"Abwehrpositionen gespeichert");
 };
}
function undoDefenseMap(event){
 if(event?.type!=="defenseMap"||event.set!==st.set||event.rally!==st.rallies.length)return false;
 st.defenseMap=normalizedDefenseMaps(event.before);
 return true;
}
function bindDefenseMapButton(){
 const more=$("extraActions");
 if(more?.insertAdjacentHTML){
  more.insertAdjacentHTML("afterbegin",'<button id="defenseMapMore" type="button">Abwehrpositionen</button>');
  $("defenseMapMore").onclick=defenseMapEditor;
 }
 const start=document.querySelector?.("#setup .startButtons");
 if(start?.insertAdjacentHTML){
  start.insertAdjacentHTML("beforebegin",'<div class="sectionTitle defenseMapSetup"><p class="small">Abwehrposition hinten je Rolle · Standard MB/L V, AA VI, Z/D I</p><button type="button" id="defenseMapSetup">Abwehrpositionen festlegen</button></div>');
  $("defenseMapSetup").onclick=defenseMapEditor;
 }
}
// ---------- dev.13: Gegner schnell erfassen (Nummern, Rollen, Libero und Abwehr auf einem Bildschirm) ----------
// Vor dem Satzstart schreibt die Ansicht in die Setup-Felder (ssOppNumber/ssOppRole, oppLibero1/2),
// im Spiel direkt in st.opponentTeam. Abwehr-Ausnahmen je Spieler stehen in st.defenseMap.Gegner.players.
const OQ_ORDER=["P1","P2","P3","P4","P5","P6","L1","L2"];
const OQ_ROLES=["Z","D","AA","MB","L"];
let oq=null;
function oqSetupAvailable(){return !st.started&&!!$("ssOppNumber0")?.tagName}
function oqMode(){return st.started?"live":oqSetupAvailable()?"setup":null}
function oqLoad(){
 const mode=oqMode();
 const exceptions=normalizedDefenseMaps(st.defenseMap).Gegner.players||{};
 const own=id=>id&&exceptions[id]?{...exceptions[id]}:{};
 let rows;
 if(mode==="setup"){
  rows=RULE_POSITIONS.map((position,i)=>{
   const id=$("ssOpp"+i)?.value;
   const role=$("ssOppRole"+i)?.value;
   return {key:"P"+position,id:id&&id!=="new"?id:null,number:$("ssOppNumber"+i)?.value?.trim()||"",role:role&&role!=="?"?role:"",...own(id)};
  });
  // Wie readOpponentTeam beim Satzstart: Libero 1 → opp-7, Libero 2 → opp-8.
  rows.push(...[1,2].map(k=>({key:"L"+k,id:"opp-"+(6+k),number:$("oppLibero"+k)?.value?.trim()||"",role:"L",...own("opp-"+(6+k))})));
 }else{
  const team=opponentTeam();
  rows=RULE_POSITIONS.map(position=>{
   const id=team.lineup[opponentSlot(position)-1],player=team.players[id]||{};
   return {key:"P"+position,id,number:player.number||"",role:player.role&&player.role!=="?"&&player.role!=="L"?player.role:"",...own(id)};
  });
  // Noch nicht gemeldete Liberos erhalten eine vorläufige ID (nächste freie), damit die Abwehr schon zugeordnet werden kann.
  let provisional=team.nextId;
  rows.push(...[0,1].map(k=>{
   const id=team.liberos[k]||null;
   if(id)return {key:"L"+(k+1),id,number:team.players[id]?.number||"",role:"L",...own(id)};
   const next="opp-"+provisional++;
   return {key:"L"+(k+1),id:next,isNew:true,number:"",role:"L"};
  }));
 }
 return rows;
}
function opponentQuickEntry(){
 const mode=oqMode();
 if(!mode)return toast("Gegner im Setup oder im laufenden Satz erfassen");
 if(mode==="live"&&!canRecordBetweenRallies())return toast("Gegnerdaten nur zwischen Ballwechseln bearbeiten");
 oq={mode,rows:oqLoad(),active:"P1",fresh:true,preview:0,error:""};
 oq.original=JSON.stringify(oq.rows);
 modal(`<div class="oqDialog"><div class="oqHead"><h2>Gegner schnell erfassen</h2><div class="oqHeadActions"><button type="button" id="oqCancel">Abbrechen</button><button type="button" id="oqSave" class="primary">Speichern</button></div></div><div id="oqRoot"></div></div>`);
 $("modalBox").classList.add("oqModal");
 $("oqCancel").onclick=()=>{oq=null;closeModal()};
 $("oqSave").onclick=oqSave;
 oqRender();
}
function oqRow(key){return oq.rows.find(row=>row.key===key)}
function oqDefaultMap(){return normalizedDefenseMaps(st.defenseMap).Gegner}
// Arbeitskopie der Zuordnung: Rollenstandard plus die gerade bearbeiteten Ausnahmen.
function oqMap(){
 const map=oqDefaultMap(),players={...(map.players||{})};
 for(const row of oq.rows){
  if(!row.id)continue;
  if(row.key.startsWith("L")&&!row.number){delete players[row.id];continue}
  const entry={};if(row.back)entry.back=row.back;if(row.front)entry.front=row.front;
  if(Object.keys(entry).length)players[row.id]=entry;else delete players[row.id];
 }
 return globalThis.EVV_SCOUTING.normalizeDefenseMap({...map,players});
}
function oqLabel(row){return row.number?"#"+esc(row.number):"–"}
function oqRoleDefault(row,line){
 const family=globalThis.EVV_SCOUTING.roleFamily(row.role);
 return family?oqDefaultMap()[line][family]:null;
}
function oqBaseRotation(){
 return oq.mode==="live"?st.oppRot||1:Number($("ssOppRot")?.value)||1;
}
function oqLiberoAuto(){
 return oq.mode==="live"?!!st.opponentLiberoAuto:$("ssOppAutoLibero")?$("ssOppAutoLibero").checked:true;
}
// Mini-Feld: Wer steht in der gewählten Gegner-Rotation wo? Libero eingerechnet.
function oqAssignment(){
 const api=globalThis.EVV_SCOUTING,map=oqMap(),offset=oq.preview;
 const players=oq.rows.slice(0,6).map(row=>({id:row.id,number:row.number,role:row.role||"?"}));
 const liberoRow=oq.rows.slice(6).find(row=>row.number);
 const libero=oqLiberoAuto()&&liberoRow?{id:liberoRow.id,number:liberoRow.number}:null;
 if(oq.mode==="live"&&offset===0&&st.opponentTeam?.replacement){
  // Aktuelle Lage im Spiel: tatsächlicher Libero-Austausch aus dem Spielstand.
  const list=RULE_POSITIONS.map(position=>{
   const row=oq.rows[position-1],actual=opponentAt(position);
   const lib=actual.libero?oq.rows.slice(6).find(candidate=>candidate.id===actual.id):null;
   return lib?{id:lib.id,number:lib.number,role:"L",libero:true,position}:{id:row.id,number:row.number,role:row.role||"?",position};
  });
  const mbOnP1=api.roleFamily(list[0].role)==="MB";
  return {assignment:api.defenseAssignment(list,map),note:mbOnP1?"MB auf P1 schlägt auf, nach Aufschlagverlust kommt der Libero.":""};
 }
 const receiving=oq.mode==="live"?st.serving:$("ssServeChoice")?.value==="EVV";
 const liberoOnP1=offset===0?receiving:false;
 const result=api.rotationAssignment(players,{offset,libero,map,liberoOnP1});
 const mbOnP1=result.positions.find(entry=>entry.position===1&&api.roleFamily(entry.player.role)==="MB");
 return {assignment:result.assignment,note:libero&&mbOnP1?"MB auf P1 schlägt auf, nach Aufschlagverlust kommt der Libero.":libero?"":oqLiberoAuto()?"Ohne Libero-Nummer steht der MB hinten selbst.":"Libero-Automatik aus."};
}
function oqRender(){
 const root=$("oqRoot");if(!root||!oq)return;
 const active=oqRow(oq.active);
 const isLibero=oq.active.startsWith("L");
 const slot=row=>`<button type="button" class="oqSlot${row.key===oq.active?" active":""}" data-oq-slot="${row.key}" aria-pressed="${row.key===oq.active}"><small>${row.key}</small><b>${oqLabel(row)}</b><span>${esc(row.role||"Rolle offen")}</span></button>`;
 // Gespiegelt wie im Live-Feld: Gegner-P1 oben links, Netz unten (EVV-Sicht).
 const court=`<div class="oqCourt" aria-label="Gegnerfeld aus EVV-Sicht, Netz unten"><div class="oqCourtRow">${["P1","P6","P5"].map(key=>slot(oqRow(key))).join("")}</div><div class="oqCourtRow">${["P2","P3","P4"].map(key=>slot(oqRow(key))).join("")}</div><div class="oqNet">NETZ · EVV-Seite unten</div><div class="oqLiberoRow">${["L1","L2"].map(key=>slot(oqRow(key))).join("")}</div></div>`;
 const keys=["1","2","3","4","5","6","7","8","9","del","0","ok"].map(key=>`<button type="button" class="oqKey${key==="ok"?" primary":""}" data-oq-key="${key}" aria-label="${key==="del"?"Ziffer löschen":key==="ok"?"OK, weiter":"Ziffer "+key}">${key==="del"?"⌫":key==="ok"?"OK":key}</button>`).join("");
 const roles=OQ_ROLES.map(role=>{
  const disabled=isLibero&&role!=="L";
  return `<button type="button" class="oqRole" data-oq-role="${role}" aria-pressed="${active.role===role}"${disabled?" disabled":""}>${role}</button>`;
 }).join("");
 const pad=`<div class="oqPad"><div class="oqDisplay" aria-live="polite"><small>${active.key}</small><strong id="oqNumber">${active.number?"#"+esc(active.number):"Nummer"}</strong><span>${esc(active.role||"Rolle")}</span></div><div class="oqKeys">${keys}</div><div class="oqRoles" aria-label="Rolle">${roles}</div><p class="small">Ziffern · Rolle · OK. Mit Nummer springt die Rolle direkt weiter.</p></div>`;
 const chips=(row,line)=>{
  const options=line==="back"?["I","VI","V"]:["II","III","IV"];
  const standard=oqRoleDefault(row,line),value=row[line]||standard;
  const disabled=!row.id||!standard;
  return `<div class="oqDefChips" role="group" aria-label="${row.key} ${line==="back"?"hinten":"vorne"}">${options.map(position=>`<button type="button" data-oq-def="${row.key}|${line}|${position}" aria-pressed="${value===position}" class="${position===standard?"isDefault":""}${row[line]===position?" isCustom":""}"${disabled?" disabled":""}>${position}</button>`).join("")}</div>`;
 };
 const defenseRows=oq.rows.filter(row=>row.key.startsWith("P")||row.number).map(row=>`<tr data-oq-def-row="${row.key}"${row.back||row.front?' class="custom"':""}><th scope="row"><small>${row.key}</small> ${oqLabel(row)} <span>${esc(row.role||"?")}</span></th><td>${chips(row,"back")}</td><td>${row.key.startsWith("L")?'<span class="small">nur hinten</span>':chips(row,"front")}</td></tr>`).join("");
 const {assignment,note}=oqAssignment();
 const cell=position=>{
  const players=assignment.slots[position];
  const conflict=players.length>1;
  return `<div class="oqMiniCell${conflict?" conflict":""}${players.length?"":" empty"}" data-oq-mini="${position}"><small>${position}</small><b>${players.length?players.map(player=>(player.number?"#"+esc(player.number):"?")+(player.role&&player.role!=="?"?" "+esc(globalThis.EVV_SCOUTING.roleFamily(player.role)||player.role):"")).join(" / "):"frei"}</b>${conflict?"<em>doppelt</em>":""}</div>`;
 };
 let rotation=oqBaseRotation();for(let i=0;i<((oq.preview%6)+6)%6;i++)rotation=ROT_NEXT[rotation];
 const mini=`<div class="oqMini" aria-label="Wer steht wo"><div class="oqMiniHead"><button type="button" id="oqPrev" aria-label="Vorherige Rotation">◀</button><strong id="oqMiniRotation">R${rotation}${oq.preview?"":" · jetzt"}</strong><button type="button" id="oqNext" aria-label="Nächste Rotation">▶</button></div><div class="oqMiniRow">${["I","VI","V"].map(cell).join("")}</div><div class="oqMiniRow front">${["II","III","IV"].map(cell).join("")}</div><div class="oqNet small">Netz</div>${note?`<p class="small">${esc(note)}</p>`:""}${assignment.conflicts.length?`<p class="small oqWarn" role="status">Doppelt belegt: ${assignment.conflicts.join(", ")}</p>`:""}</div>`;
 root.innerHTML=`<p class="small">${oq.mode==="live"?`Satz ${st.set} · Gegner R${st.oppRot} · gilt ab der nächsten Rallye, Undo nimmt die Speicherung zurück.`:"Startsechs in Aufschlagreihenfolge P1–P6. Gilt für den Satzstart."}</p>
 <div class="oqQuickText"><label for="oqText">Schnelleingabe</label><input id="oqText" autocomplete="off" autocapitalize="characters" placeholder="8Z 26AA 20MB 14D 10AA 12MB L2"><button type="button" id="oqTextApply">Übernehmen</button></div>${oq.error?`<p class="small oqWarn" role="alert">${esc(oq.error)}</p>`:""}
 <div class="oqGrid"><div class="oqEntry">${court}${pad}</div><div class="oqDefense"><h3>Abwehr zuordnen</h3>${mini}<p class="small">Vorbelegt aus der Rolle (gestrichelt). Antippen ändert nur diesen Spieler.</p><div class="tableScroll"><table class="statsTable oqDefTable"><thead><tr><th>Spieler</th><th>Hinten</th><th>Vorne</th></tr></thead><tbody>${defenseRows}</tbody></table></div></div></div>`;
 root.querySelectorAll("[data-oq-slot]").forEach(button=>button.onclick=()=>{oq.active=button.dataset.oqSlot;oq.fresh=true;oq.error="";oqRender()});
 root.querySelectorAll("[data-oq-key]").forEach(button=>button.onclick=()=>oqKey(button.dataset.oqKey));
 root.querySelectorAll("[data-oq-role]").forEach(button=>button.onclick=()=>oqRole(button.dataset.oqRole));
 root.querySelectorAll("[data-oq-def]").forEach(button=>button.onclick=()=>{
  const [key,line,position]=button.dataset.oqDef.split("|"),row=oqRow(key);
  row[line]=position===oqRoleDefault(row,line)||row[line]===position?undefined:position;
  if(!row[line])delete row[line];
  oqRender();
 });
 $("oqPrev").onclick=()=>{oq.preview=(oq.preview+5)%6;oqRender()};
 $("oqNext").onclick=()=>{oq.preview=(oq.preview+1)%6;oqRender()};
 $("oqTextApply").onclick=()=>oqApplyText($("oqText").value);
 $("oqText").onkeydown=event=>{if(event.key==="Enter"){event.preventDefault();oqApplyText(event.target.value)}};
}
function oqAdvance(){
 const index=OQ_ORDER.indexOf(oq.active);
 oq.active=OQ_ORDER[Math.min(index+1,OQ_ORDER.length-1)];
 oq.fresh=true;
}
// Vor dem Satzstart ist ein Platz nur ein Slot: Eine andere Nummer ist ein anderer Spieler, seine Ausnahme entfällt.
// Im Spiel korrigiert die Nummer denselben Spieler (stabile ID), die Ausnahme bleibt.
function oqSetNumber(row,number){
 if(!number||(oq.mode==="setup"&&row.number&&row.number!==number)){delete row.back;delete row.front}
 row.number=number;
}
function oqKey(key){
 const row=oqRow(oq.active);oq.error="";
 if(key==="ok"){oqAdvance();return oqRender()}
 if(key==="del"){oqSetNumber(row,row.number.slice(0,-1));oq.fresh=false;return oqRender()}
 const next=oq.fresh?key:row.number+key;
 oqSetNumber(row,next.length>3?row.number:String(Number(next)));
 oq.fresh=false;oqRender();
}
function oqRole(role){
 const row=oqRow(oq.active);oq.error="";
 if(row.key.startsWith("L")){if(role==="L"&&row.number)oqAdvance();return oqRender()}
 if(role==="L"){
  // Libero-Chip auf einem Feldplatz: Nummer wandert auf den ersten freien Libero-Platz.
  const free=oq.rows.slice(6).find(candidate=>!candidate.number);
  if(!row.number||!free){oq.error=row.number?"Beide Libero-Plätze sind belegt":"Zuerst die Nummer tippen";return oqRender()}
  oqSetNumber(free,row.number);oqSetNumber(row,"");
  oq.error=`#${free.number} als Libero ${free.key} übernommen`;
  return oqRender();
 }
 if(row.role!==role){row.role=role;delete row.back;delete row.front}
 if(row.number)oqAdvance();
 oqRender();
}
function oqApplyText(text){
 const parsed=globalThis.EVV_SCOUTING.parseLineupShortcut(text);
 if(parsed.errors.length){oq.error=parsed.errors.join(" · ");return oqRender()}
 if(!parsed.players.length&&!parsed.liberos.length){oq.error="Nichts erkannt. Beispiel: 8Z 26AA 20MB 14D 10AA 12MB L2";return oqRender()}
 parsed.players.forEach((player,index)=>{
  const row=oq.rows[index];
  oqSetNumber(row,player.number);
  if(player.role&&player.role!=="?"&&player.role!==row.role){row.role=player.role;delete row.back;delete row.front}
 });
 parsed.liberos.forEach((number,index)=>oqSetNumber(oq.rows[6+index],number));
 oq.error="";oq.active=parsed.players.length<6?"P"+(parsed.players.length+1):parsed.liberos.length<2?"L"+(parsed.liberos.length+1):"P1";oq.fresh=true;
 oqRender();
 $("oqText")&&($("oqText").value=text);
}
function oqCheck(){
 const numbers=oq.rows.map(row=>row.number).filter(Boolean);
 const duplicate=numbers.find((number,index)=>numbers.indexOf(number)!==index);
 if(duplicate)return `Trikotnummer #${duplicate} ist doppelt`;
 if(oq.rows.some(row=>row.number&&!/^\d{1,5}$/.test(row.number)))return "Trikotnummern als Zahl eingeben";
 return "";
}
function oqExceptions(){return oqMap().players||{}}
function oqSave(){
 if(!oq)return;
 const problem=oqCheck();
 if(problem){oq.error=problem;return oqRender()}
 if(JSON.stringify(oq.rows)===oq.original){oq=null;closeModal();return toast("Gegner unverändert")}
 return oq.mode==="setup"?oqSaveSetup():oqSaveLive();
}
function oqSaveSetup(){
 if(!oqSetupAvailable()){oq=null;closeModal();return toast("Satz wurde bereits gestartet")}
 oq.rows.slice(0,6).forEach((row,i)=>{
  setField("ssOppNumber"+i,row.number,"input");
  setField("ssOppRole"+i,row.role||"?");
 });
 [1,2].forEach(k=>setField("oppLibero"+k,oq.rows[5+k].number,"input"));
 const setter=oq.rows.slice(0,6).find(row=>row.role==="Z"&&row.number);
 if(setter)setField("oppSetter",setter.number,"input");
 const next=normalizedDefenseMaps(st.defenseMap);
 next.Gegner=globalThis.EVV_SCOUTING.normalizeDefenseMap({...next.Gegner,players:oqExceptions()});
 st.defenseMap=next;
 saveLocal();saveOpeningDraft();openingServePreview();
 oq=null;closeModal();render();toast("Gegner für den Satzstart übernommen");
}
function oqSaveLive(){
 if(!canRecordBetweenRallies()){oq=null;closeModal();return toast("Gegnerdaten nur zwischen Ballwechseln bearbeiten")}
 const team=opponentTeam();
 const before={players:clone(team.players),liberos:clone(team.liberos),nextId:team.nextId,replacement:clone(team.replacement??null),defenseMap:normalizedDefenseMaps(st.defenseMap),
  hints:{setter:opponent.setter,liberos:clone(opponent.liberos),receivers:clone(opponent.receivers)}};
 const fail=message=>{oq.error=message;oqRender();return false};
 const players=clone(team.players);
 for(const row of oq.rows.slice(0,6)){
  if(!players[row.id])return fail(`${row.key}: Spieler nicht gefunden`);
  players[row.id]={...players[row.id],number:row.number,role:row.role&&opponentFieldRoles().includes(row.role)?row.role:"?"};
 }
 // Aktiver Wechsel: Eine geänderte Rolle gilt für die Position, also auch für den Wechselpartner auf der Bank
 // (eingewechselt ↔ ausgewechselt, team.pairs). Sonst bringt der Rückwechsel die alte Rolle zurück.
 for(const row of oq.rows.slice(0,6)){
  const role=players[row.id].role,partner=team.pairs?.[row.id]||Object.keys(team.pairs||{}).find(id=>team.pairs[id]===row.id);
  if(!partner||!players[partner]||team.lineup.includes(partner)||team.liberos.includes(partner)||role==="?"||role===team.players[row.id]?.role)continue;
  players[partner]={...players[partner],role};
 }
 const liberos=team.liberos.slice();
 for(const row of oq.rows.slice(6)){
  if(!row.isNew){
   if(!row.number)return fail(`${row.key}: Ein gemeldeter Libero bleibt gemeldet. Nummer eintragen.`);
   players[row.id]={...players[row.id],number:row.number};
  }else if(row.number){
   const existing=Object.values(players).find(player=>player.number===row.number);
   if(existing)return fail(`#${row.number} ist bereits als Spieler erfasst`);
   if(liberos.length>=2||players[row.id])return fail("Höchstens zwei Liberos");
   players[row.id]={id:row.id,number:row.number,role:"L"};
   liberos.push(row.id);
  }
 }
 const nextId=Math.max(team.nextId,...Object.keys(players).map(id=>Number(id.slice(4))+1));
 const numbers=Object.values(players).map(player=>player.number).filter(Boolean);
 const duplicate=numbers.find((number,index)=>numbers.indexOf(number)!==index);
 if(duplicate)return fail(`Trikotnummer #${duplicate} ist bereits vergeben`);
 updateOpponentHints(team,Object.keys(players).filter(id=>team.players[id]),Object.keys(players).filter(id=>team.players[id]).map(id=>players[id].number));
 team.players=players;team.liberos=liberos;team.nextId=nextId;
 const next=normalizedDefenseMaps(st.defenseMap);
 next.Gegner=globalThis.EVV_SCOUTING.normalizeDefenseMap({...next.Gegner,players:oqExceptions()});
 st.defenseMap=next;
 // Rollen geändert: Ersetzt der Libero danach keinen MB mehr, ordnet die Automatik ihn dem hinteren MB neu zu.
 if(st.opponentLiberoAuto&&team.replacement&&!team.replacement.pending&&team.players[team.replacement.replaced]?.role!=="MB")team.replacement=null;
 // Neu gemeldeter Libero: Automatik setzt ihn sofort für den hinteren MB ein (zwischen Ballwechseln erlaubt).
 applyAutomaticOpponentLibero();
 // Ereignis mit Vorher/Nachher: Undo stellt Spieler, Liberos und Zuordnung gemeinsam wieder her.
 st.events.push({type:"opponentQuickEntry",team:"Gegner",set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,before,
  after:{players:clone(players),liberos:clone(liberos),nextId:team.nextId,defenseMap:clone(next)}});
 saveLocal();oq=null;closeModal();render();toast("Gegner gespeichert · Abwehr gilt ab der nächsten Rallye");
 return true;
}
function undoOpponentQuickEntry(event){
 if(event?.type!=="opponentQuickEntry"||event.set!==st.set||event.rally!==st.rallies.length||!st.opponentTeam)return false;
 const team=st.opponentTeam,before=event.before;
 team.players=clone(before.players);
 if(Object.hasOwn(before,"replacement"))team.replacement=clone(before.replacement);team.liberos=clone(before.liberos);team.nextId=before.nextId;
 st.defenseMap=normalizedDefenseMaps(before.defenseMap);
 if(before.hints)Object.assign(opponent,clone(before.hints));
 return true;
}
function bindOpponentQuickButton(){
 const more=$("extraActions");
 if(more?.insertAdjacentHTML){
  more.insertAdjacentHTML("afterbegin",'<button id="opponentQuickMore" type="button">Gegner schnell erfassen</button>');
  $("opponentQuickMore").onclick=opponentQuickEntry;
 }
}
// ---------- dev.14a: Gegner-Aufstellungskarte (Standardweg vor jedem Satz, Nachtragen im Spiel) ----------
// Raster aus EVV-Sicht über das Netz, konsistent zu mirrorOpponent im Live-Feld: hinten I · VI · V (Gegner-P1 oben links),
// vorne am Netz II · III · IV, Netz unten. Eigener Nummernblock, kein System-Keyboard. Höchstens zwei Ziffern (Trikot 1–99):
// Nach der zweiten Ziffer springt der Fokus selbst weiter, sonst mit „weiter“. Reihenfolge I → … → VI → Libero → Zuspieler.
// Zuspieler antippen leitet alle Rollen ab (5-1: Z → AA → MB → D → AA → MB in Aufschlagreihenfolge, 4-2: Z → AA → MB → Z → AA → MB).
// Modi: "ss" schreibt sofort in die Setup-Felder (Entwurf, Reload), "ns" in den Dialog „Satz N vorbereiten“ (Vorsatz vorbelegt),
// "live" arbeitet auf einer Kopie der aktuellen Sechs und speichert über das Ereignis opponentQuickEntry (Undo).
const GK_ROMAN=["I","II","III","IV","V","VI"];
const GK_ORDER=["1","2","3","4","5","6","L1","L2","Z"];
const gkStates={};
function gkRolesApi(){return globalThis.EVV_SCOUTING}
function gkFieldMode(prefix){return prefix==="ss"||prefix==="ns"}
function gkCell(prefix,index){
 const s=gkStates[prefix];
 if(prefix==="live"){const row=s.rows[index];return {id:row.id,number:row.number||"",role:row.role||""}}
 const role=$(prefix+"OppRole"+index)?.value;
 return {id:$(prefix+"Opp"+index)?.value||"",number:$(prefix+"OppNumber"+index)?.value?.trim()||"",role:role&&role!=="?"?role:""};
}
function gkLibero(prefix,k){
 const s=gkStates[prefix];
 if(prefix==="ss")return $("oppLibero"+(k+1))?.value?.trim()||"";
 if(prefix==="live")return s.rows[6+k]?.number||"";
 return s.liberos[k]||"";
}
// Live-Karte: Nummer des Liberos, der gerade für diesen Feldspieler auf dem Feld steht (wie opponentAt im Live-Panel).
function gkLiberoOn(prefix,id){
 if(prefix!=="live"||!id)return "";
 const team=st.opponentTeam,replacement=team?.replacement;
 if(!replacement||replacement.pending||replacement.replaced!==id)return "";
 const row=gkStates.live?.rows?.find(entry=>entry.id===replacement.libero);
 return row?.number||team.players[replacement.libero]?.number||"?";
}
function gkRoles(prefix){return [0,1,2,3,4,5].map(i=>gkCell(prefix,i).role)}
function gkSetRole(prefix,index,role){
 if(prefix==="live"){const row=gkStates.live.rows[index];if(row.role!==role){row.role=role;delete row.back;delete row.front}return}
 setField(prefix+"OppRole"+index,role||"?");
}
// Nummer eines Feldplatzes setzen. Im Dialog „Satz N vorbereiten“ zählt die Spieler-ID:
// Eine bekannte Nummer wählt diesen Spieler (Tausch mit seinem bisherigen Platz), eine neue Nummer auf einem Platz,
// dessen Spieler schon eine andere Nummer trägt, ist ein neuer Spieler. Ein Spieler ohne Nummer erhält die Nummer
// (gleiche ID, gilt damit rückwirkend für seine erfassten Kontakte).
// Die Spieler-ID wird erst aufgelöst, wenn die Nummer fertig ist (zweite Ziffer, „weiter“, Zellwechsel, Satzstart):
// Während der Eingabe ändert sich nur das Nummernfeld (resolve=false), sonst tauscht schon die erste Ziffer Spieler.
// Setup ("ss") und Live arbeiten ohnehin nur auf den Nummern derselben Spieler-ID und lösen nichts während der Eingabe auf.
function gkSetNumber(prefix,index,number,{resolve=true}={}){
 const s=gkStates[prefix];
 if(prefix==="live"){const row=s.rows[index];row.number=number;return}
 if(prefix==="ns"&&s.team&&!resolve){setField(prefix+"OppNumber"+index,number,"input");s.pending=index;return}
 if(prefix==="ns")s.pending=null;
 if(prefix==="ns"&&s.team){
  const select=$(prefix+"Opp"+index),current=select?.value,role=$(prefix+"OppRole"+index)?.value;
  const known=number?Object.values(s.team.players).find(player=>player.number===number&&!registeredLiberos("Gegner").includes(player.id)&&player.role!=="L"):null;
  if(known&&known.id!==current){
   const other=[0,1,2,3,4,5].find(i=>i!==index&&$(prefix+"Opp"+i)?.value===known.id);
   if(other!==undefined&&current&&current!=="new"){
    const otherRole=$(prefix+"OppRole"+other)?.value;
    setField(prefix+"Opp"+other,current);setField(prefix+"OppRole"+other,otherRole);
   }
   setField(prefix+"Opp"+index,known.id);setField(prefix+"OppRole"+index,role);
   return;
  }
  if(!known&&number&&current!=="new"&&s.team.players[current]?.number&&s.team.players[current].number!==number){
   setField(prefix+"Opp"+index,"new");setField(prefix+"OppRole"+index,role);
  }
 }
 setField(prefix+"OppNumber"+index,number,"input");
}
// Offene (noch nicht aufgelöste) Nummer im Dialog „Satz N vorbereiten“ jetzt der Spieler-ID zuordnen.
function gkCommitPending(prefix){
 const s=gkStates[prefix];
 if(prefix!=="ns"||!s||s.pending==null)return;
 const index=s.pending;
 gkSetNumber(prefix,index,$(prefix+"OppNumber"+index)?.value?.trim()||"");
}
function gkSetLibero(prefix,k,number){
 const s=gkStates[prefix];
 if(prefix==="ss")return setField("oppLibero"+(k+1),number,"input");
 if(prefix==="live"){const row=s.rows[6+k];if(row){if(!number){delete row.back;delete row.front}row.number=number}return}
 s.liberos[k]=number;
}
function gkSetter(prefix){return gkRolesApi()?.setterFromRoles(gkRoles(prefix))||null}
function gkApplySetter(prefix,position){
 const s=gkStates[prefix],roles=gkRolesApi().rolesFromSetter(position,s.system);
 if(!roles)return;
 s.batch=true;
 roles.forEach((role,index)=>gkSetRole(prefix,index,role));
 s.batch=false;
 const setter=gkCell(prefix,position-1).number;
 if(prefix==="ss"&&setter)setField("oppSetter",setter,"input");
}
function gkNextActive(prefix,from){
 const s=gkStates[prefix];
 let index=GK_ORDER.indexOf(from)+1;
 while(index<GK_ORDER.length){
  const key=GK_ORDER[index];
  if(key==="L2"&&!s.secondLibero){index++;continue}
  if(key==="Z"&&gkSetter(prefix)){index++;continue}
  return key;
 }
 return null;
}
function gkFirstActive(prefix){
 for(let i=0;i<6;i++)if(!gkCell(prefix,i).number)return String(i+1);
 if(!gkLibero(prefix,0))return "L1";
 return gkSetter(prefix)?null:"Z";
}
function gkInit(prefix,options={}){
 const previous=gkStates[prefix];
 const s={prefix,active:null,fresh:true,system:"5-1",adjust:false,secondLibero:false,warning:"",...options};
 gkStates[prefix]=s;
 if(prefix==="ns")s.liberos=s.liberos||[0,1].map(k=>s.team?.players[s.team.liberos[k]]?.number||"");
 const setter=gkSetter(prefix);
 if(setter)s.system=setter.system;
 s.secondLibero=!!gkLibero(prefix,1);
 s.active=options.active||(previous&&prefix==="ss"?previous.active:gkFirstActive(prefix));
 if(prefix==="ss"&&previous){s.system=previous.system;s.secondLibero=previous.secondLibero||s.secondLibero;s.adjust=previous.adjust}
 return s;
}
function gkDuplicates(prefix){
 const numbers=[...[0,1,2,3,4,5].map(i=>gkCell(prefix,i).number),gkLibero(prefix,0),gkLibero(prefix,1)].filter(Boolean);
 return [...new Set(numbers.filter((number,index)=>numbers.indexOf(number)!==index))];
}
function gkStatus(prefix){
 const s=gkStates[prefix],setter=gkSetter(prefix),parts=[];
 if(setter){
  const cell=gkCell(prefix,setter.position-1);
  parts.push(`${s.system==="4-2"||setter.system==="4-2"?"4-2":"5-1"} · Zuspieler ${GK_ROMAN[setter.position-1]}${cell.number?" #"+esc(cell.number):""}`);
  if(setter.system==="5-1"){const d=(setter.position+2)%6;const diagonal=gkCell(prefix,d);parts.push(`Diagonal ${GK_ROMAN[d]}${diagonal.number?" #"+esc(diagonal.number):""}`)}
  if(!setter.derived)parts.push("Rollen angepasst");
 }else parts.push("Zuspieler offen · Rollen werden beim Antippen abgeleitet");
 const removed=prefix==="ns"?gkRemovedLiberos(s):[];
 const roles=gkRoles(prefix),middles=roles.filter(role=>role==="MB").length,libero=gkLibero(prefix,0)||gkLibero(prefix,1);
 const auto=prefix==="ss"?($("ssOppAutoLibero")?$("ssOppAutoLibero").checked:true):prefix==="live"?!!st.opponentLiberoAuto:st.opponentLiberoAuto!==false;
 if(libero)parts.push(!auto?"Libero-Automatik aus":middles===2?`Libero #${esc(libero)} ersetzt den hinteren MB`:"Libero-Automatik wartet auf zwei MB");
 else parts.push("ohne Libero");
 const duplicates=gkDuplicates(prefix);
 return `<p class="gkStatus" role="status">${parts.join(" · ")}</p>${duplicates.length?`<p class="gkWarn" role="alert">Doppelte Nummer: ${duplicates.map(n=>"#"+esc(n)).join(", ")}</p>`:""}${removed.length?`<p class="gkWarn" role="alert">Libero ${removed.map(n=>"#"+esc(n)).join(", ")} ohne Nummer: wird für diesen Satz abgemeldet</p>`:""}${s.warning?`<p class="gkWarn" role="alert">${esc(s.warning)}</p>`:""}`;
}
function gkMarkup(prefix){
 const s=gkStates[prefix],setter=gkSetter(prefix),setterMode=s.active==="Z";
 const cell=position=>{
  const index=position-1,data=gkCell(prefix,index),key=String(position),activeCell=s.active===key;
  const isSetter=data.role==="Z";
  // Im Spiel wie im Live-Panel: Steht der Libero für diesen Spieler auf dem Feld, zeigt die Zelle „L #x“ und darunter „für #y“.
  const libero=gkLiberoOn(prefix,data.id);
  if(libero)return `<button type="button" class="gkCell gkLiberoOn${activeCell?" active":""}${setterMode?" pickSetter":""}" data-gk-cell="${key}" aria-pressed="${activeCell}" aria-label="Position ${GK_ROMAN[index]} (P${position}) Libero #${esc(libero)} für ${data.number?"#"+esc(data.number):"Nummer offen"} ${esc(data.role||"Rolle offen")}"><span class="gkRoman">${GK_ROMAN[index]}</span><b>L #${esc(libero)}</b><span class="gkRole">für ${data.number?"#"+esc(data.number):"–"}${data.role?" · "+esc(data.role):""}</span></button>`;
  return `<button type="button" class="gkCell${activeCell?" active":""}${isSetter?" isSetter":""}${setterMode?" pickSetter":""}" data-gk-cell="${key}" aria-pressed="${activeCell}" aria-label="Position ${GK_ROMAN[index]} (P${position}) ${data.number?"#"+esc(data.number):"Nummer offen"} ${esc(data.role||"Rolle offen")}"><span class="gkRoman">${GK_ROMAN[index]}</span><b>${data.number?"#"+esc(data.number):"–"}</b><span class="gkRole">${esc(data.role||"·")}</span></button>`;
 };
 const libero=k=>{
  const key="L"+(k+1),number=gkLibero(prefix,k),activeCell=s.active===key;
  return `<button type="button" class="gkCell gkLiberoCell${activeCell?" active":""}" data-gk-cell="${key}" aria-pressed="${activeCell}" aria-label="Libero ${k+1} ${number?"#"+esc(number):"offen"}"><span class="gkRoman">L${k+1}</span><b>${number?"#"+esc(number):"–"}</b><span class="gkRole">L</span></button>`;
 };
 const court=`<div class="gkCourt" aria-label="Gegnerfeld aus EVV-Sicht, Netz unten"><div class="gkSide">hinten</div><div class="gkRow">${[1,6,5].map(cell).join("")}</div><div class="gkSide">vorne</div><div class="gkRow">${[2,3,4].map(cell).join("")}</div><div class="gkNet">NETZ · EVV-Seite</div><div class="gkRow gkLiberos">${libero(0)}${s.secondLibero?libero(1):`<button type="button" class="gkAddLibero" data-gk-action="libero2">+ 2. Libero</button>`}</div></div>`;
 const activeIndex=Number(s.active)-1,activeLibero=/^[1-6]$/.test(s.active||"")?gkLiberoOn(prefix,gkCell(prefix,activeIndex).id):"";
 const label=setterMode?"Zuspieler antippen":s.active?.startsWith("L")?`Libero ${s.active.slice(1)}`:s.active?`Position ${GK_ROMAN[activeIndex]} · P${s.active}${activeLibero?` · Nummer des Feldspielers (L #${activeLibero} auf dem Feld)`:""}`:"Fertig · Zelle antippen zum Ändern";
 const value=setterMode?(setter?"Z "+GK_ROMAN[setter.position-1]:"Feld antippen"):s.active?.startsWith("L")?gkLibero(prefix,Number(s.active.slice(1))-1):s.active?gkCell(prefix,activeIndex).number:"";
 const keys=["1","2","3","4","5","6","7","8","9","del","0","next"].map(key=>`<button type="button" class="gkKey${key==="next"?" primary":""}" data-gk-key="${key}"${setterMode||!s.active?" disabled":""} aria-label="${key==="del"?"Ziffer löschen":key==="next"?"weiter":"Ziffer "+key}">${key==="del"?"⌫":key==="next"?"weiter":key}</button>`).join("");
 const roleChips=s.adjust&&s.active&&/^[1-6]$/.test(s.active)?`<div class="gkRoles" role="group" aria-label="Rolle ${GK_ROMAN[activeIndex]}">${["Z","D","AA","MB","?"].map(role=>`<button type="button" data-gk-role="${role}" aria-pressed="${(gkCell(prefix,activeIndex).role||"?")===role}">${role==="?"?"offen":role}</button>`).join("")}</div>`:"";
 const tools=`<div class="gkTools"><div class="gkSystem" role="group" aria-label="System">${["5-1","4-2"].map(system=>`<button type="button" data-gk-system="${system}" aria-pressed="${s.system===system}">${system}</button>`).join("")}</div><button type="button" data-gk-action="setter" aria-pressed="${setterMode}">Zuspieler</button><button type="button" data-gk-action="adjust" aria-pressed="${s.adjust}">Rollen anpassen</button></div>`;
 const pad=`<div class="gkPad"><div class="gkDisplay" aria-live="polite"><small>${esc(label)}</small><strong>${value?(setterMode?esc(value):"#"+esc(value)):"&nbsp;"}</strong></div><div class="gkKeys">${keys}</div>${tools}${roleChips}</div>`;
 return `<div class="gkBody">${court}${pad}</div>${gkStatus(prefix)}`;
}
function gkRoot(prefix){return document.querySelector?.(`[data-gk-root="${prefix}"]`)||null}
function gkRender(prefix){
 const root=gkRoot(prefix),s=gkStates[prefix];
 if(!root||!s||s.batch)return;
 root.innerHTML=gkMarkup(prefix);
 root.querySelectorAll("[data-gk-cell]").forEach(button=>button.onclick=()=>gkTapCell(prefix,button.dataset.gkCell));
 root.querySelectorAll("[data-gk-key]").forEach(button=>button.onclick=()=>gkKey(prefix,button.dataset.gkKey));
 root.querySelectorAll("[data-gk-role]").forEach(button=>button.onclick=()=>{
  const index=Number(s.active)-1,role=button.dataset.gkRole;
  gkCommitPending(prefix);gkSetRole(prefix,index,role==="?"?"":role);gkRender(prefix);
 });
 root.querySelectorAll("[data-gk-system]").forEach(button=>button.onclick=()=>{
  gkCommitPending(prefix);s.system=button.dataset.gkSystem;
  const setter=gkSetter(prefix)||(()=>{const z=gkRoles(prefix).indexOf("Z");return z>=0?{position:z+1}:null})();
  if(setter)gkApplySetter(prefix,setter.position);
  gkRender(prefix);
 });
 root.querySelectorAll("[data-gk-action]").forEach(button=>button.onclick=()=>{
  const action=button.dataset.gkAction;
  gkCommitPending(prefix);
  if(action==="libero2"){s.secondLibero=true;s.active="L2";s.fresh=true}
  if(action==="setter")s.active=s.active==="Z"?null:"Z";
  if(action==="adjust"){s.adjust=!s.adjust;if(s.adjust&&!/^[1-6]$/.test(s.active||""))s.active="1"}
  gkRender(prefix);
 });
}
function gkRefresh(prefix){if(gkStates[prefix]&&gkRoot(prefix))gkRender(prefix)}
function gkTapCell(prefix,key){
 const s=gkStates[prefix];s.warning="";
 gkCommitPending(prefix);
 if(s.active==="Z"&&/^[1-6]$/.test(key)){
  gkApplySetter(prefix,Number(key));
  s.active=gkNextActive(prefix,"Z");s.fresh=true;
  return gkRender(prefix);
 }
 s.active=key;s.fresh=true;gkRender(prefix);
}
function gkCurrentNumber(prefix){
 const s=gkStates[prefix];
 return s.active.startsWith("L")?gkLibero(prefix,Number(s.active.slice(1))-1):gkCell(prefix,Number(s.active)-1).number;
}
function gkWrite(prefix,number,options){
 const s=gkStates[prefix];
 if(s.active.startsWith("L"))gkSetLibero(prefix,Number(s.active.slice(1))-1,number);
 else gkSetNumber(prefix,Number(s.active)-1,number,options);
}
function gkKey(prefix,key){
 const s=gkStates[prefix];
 if(!s.active||s.active==="Z")return;
 s.warning="";
 if(key==="next"){gkCommitPending(prefix);s.active=gkNextActive(prefix,s.active);s.fresh=true;return gkRender(prefix)}
 if(key==="del"){gkWrite(prefix,gkCurrentNumber(prefix).slice(0,-1),{resolve:false});s.fresh=false;return gkRender(prefix)}
 const typed=s.fresh?key:gkCurrentNumber(prefix)+key;
 // Erst die vollständige Nummer (zwei Ziffern) wird einem Spieler zugeordnet, eine Ziffer bleibt offen.
 gkWrite(prefix,String(Number(typed)),{resolve:typed.length>=2});
 // Zwei Ziffern sind eine vollständige Trikotnummer (1–99): direkt weiter.
 if(typed.length>=2){s.active=gkNextActive(prefix,s.active);s.fresh=true}
 else s.fresh=false;
 gkRender(prefix);
}
function gkCardSection(prefix,title,hint){
 return `<section class="gkCard" aria-label="${esc(title)}"><div class="gkHead"><h3>${esc(title)}</h3><span class="small">${esc(hint)}</span></div><div data-gk-root="${prefix}"></div></section>`;
}
// Satz N vorbereiten: geänderte Libero-Nummern gelten für das übernommene Gegnerteam.
// Eine gelöschte Libero-Nummer meldet diesen Libero für den neuen Satz ab (Hinweis in der Karte und beim Satzstart).
function gkRemovedLiberos(s){
 const team=s?.team;if(!team)return [];
 return [0,1].map(k=>team.liberos[k]).filter((id,k)=>id&&!(s.liberos||[])[k]).map(id=>team.players[id]?.number||"?");
}
function gkApplyNextSetLiberos(team){
 const s=gkStates.ns;if(!s)return true;
 const numbers=s.liberos||[],removed=[];
 for(const k of [0,1]){
  const number=numbers[k]||"",id=team.liberos[k];
  if(id){
   if(!number){removed.push(id);continue}
   if(number===team.players[id].number)continue;
   if(opponentNumberTaken(team,number,id)){toast(`Libero #${number} ist bereits als Spieler erfasst`);return false}
   team.players[id]={...team.players[id],number};
  }else if(number){
   if(Object.values(team.players).some(player=>player.number===number)){toast(`Libero #${number} ist bereits als Spieler erfasst`);return false}
   const next="opp-"+team.nextId++;
   team.players[next]={id:next,number,role:"L"};
   team.liberos.push(next);
  }
 }
 if(removed.length){
  s.removedNote=` · Libero ${removed.map(id=>"#"+(team.players[id]?.number||"?")).join(", ")} abgemeldet`;
  team.liberos=team.liberos.filter(id=>!removed.includes(id));
 }else s.removedNote="";
 return true;
}
// Im Spiel: Karte als Dialog über der aktuellen Sechs. position = Regelplatz, der direkt bearbeitet wird.
function opponentCardLive(position=null){
 if(!st.started)return toast("Gegner-Aufstellungskarte im Setup vor dem Satz ausfüllen");
 if(!canRecordBetweenRallies())return toast("Gegnerdaten nur zwischen Ballwechseln bearbeiten");
 const previousOq=oq;oq={mode:"live"};
 const rows=oqLoad();oq=previousOq;
 const s=gkInit("live",{rows,active:position?String(position):undefined,original:JSON.stringify(rows)});
 if(!position)s.active=gkFirstActive("live");
 modal(`<div class="gkDialog"><div class="oqHead"><h2>Gegner-Aufstellungskarte · Satz ${st.set}</h2><div class="oqHeadActions"><button type="button" id="gkCancel">Abbrechen</button><button type="button" id="gkSave" class="primary">Speichern</button></div></div><p class="small">Aktuelle Sechs · Gegner R${st.oppRot}. Nummern gelten für alle bisherigen Aktionen dieses Spielers. Undo nimmt die Speicherung bis zur nächsten Aktion zurück.</p><div data-gk-root="live"></div><button type="button" id="gkMore">Abwehr je Spieler · Schnelleingabe</button></div>`);
 $("modalBox").classList.add("gkModal");
 $("gkCancel").onclick=()=>{delete gkStates.live;closeModal()};
 $("gkSave").onclick=gkSaveLive;
 $("gkMore").onclick=()=>{delete gkStates.live;opponentQuickEntry()};
 gkRender("live");
}
function gkSaveLive(){
 const s=gkStates.live;if(!s)return;
 const duplicates=gkDuplicates("live");
 if(duplicates.length){s.warning=`Trikotnummer #${duplicates[0]} ist doppelt`;return gkRender("live")}
 if(JSON.stringify(s.rows)===s.original){delete gkStates.live;closeModal();return toast("Gegner unverändert")}
 oq={mode:"live",rows:s.rows,original:s.original,preview:0,active:"P1",error:""};
 const saved=oqSaveLive();
 if(saved===false){s.warning=oq?.error||"Speichern nicht möglich";oq=null;return gkRender("live")}
 delete gkStates.live;
}
// Optionale Platzierung des gehaltenen EVV-Angriffs (Rasterzone 1–9 mit Gegner-Feldposition).
// Letzter EVV-Angriff, solange danach nur AttackResult, Gegnerblock und höchstens die Gegnerabwehr folgen.
function lastEvvAttack(){
 const chain=draft.chain||[];
 const index=chain.findLastIndex(contact=>contact.side==="EVV"&&contact.type==="Attack");
 if(index<0)return null;
 const after=chain.slice(index+1);
 const allowed=after.every(contact=>(contact.side==="EVV"&&contact.type==="AttackResult")||(contact.side==="Gegner"&&["Block","Defense"].includes(contact.type)));
 if(!allowed||after.filter(contact=>contact.side==="Gegner"&&contact.type==="Defense").length>1)return null;
 return chain[index];
}
// Gegnerabwehr direkt nach dem letzten EVV-Angriff (für die nachgetragene Zone).
function opponentDefenseAfterAttack(attack){
 const chain=draft.chain||[],index=chain.indexOf(attack);
 return index<0?null:chain.slice(index+1).find(contact=>contact.side==="Gegner"&&contact.type==="Defense")||null;
}
// Zone am EVV-Angriff setzen/entfernen; eine schon erfasste Gegnerabwehr erhält Position und zuständigen Spieler.
function applyAttackPlacement(zone){
 const attack=lastEvvAttack();
 if(!attack)return false;
 if(attack.placementZone===zone)delete attack.placementZone;else attack.placementZone=zone;
 const defense=opponentDefenseAfterAttack(attack);
 if(defense){
  for(const key of ["defensePosition","placementZone","playerId","player","position","role"])delete defense[key];
  Object.assign(defense,opponentDefenseFields(attack.placementZone));
 }
 return true;
}
function opponentDefenseFields(zone){
 const target=zone?globalThis.EVV_SCOUTING?.zoneToDefensePosition?.(zone):null;
 if(!target)return {};
 const defender=opponentDefenderAt(target);
 const who=defender?{playerId:defender.player.id||null,player:defender.player.number?"#"+defender.player.number:"",position:defender.position,role:defender.player.role&&defender.player.role!=="?"?defender.player.role:null}:{};
 return {defensePosition:target,placementZone:zone,...who};
}
// Optionale Blocksituation am EVV-Angriff (dev.14): oppBlock = {count:0|1|2, closed:"line"|"cross"|null}. Kein Pflichtschritt.
function blockSituationInline(){
 const attack=lastEvvAttack();
 if(!attack)return "";
 const block=globalThis.EVV_COACHING?.normalizeBlock(attack.oppBlock)||null;
 const count=[[0,"kein"],[1,"Einer"],[2,"Doppel"]].map(([value,label])=>`<button type="button" data-act="ob|${value}" aria-pressed="${block?.count===value}">${label}</button>`).join("");
 const closed=[["line","Linie zu"],["cross","Diagonal zu"]].map(([value,label])=>`<button type="button" data-act="oc|${value}" aria-pressed="${block?.closed===value}"${block?.count>0?"":" disabled"}>${label}</button>`).join("");
 return `<div class="serveInline blockSituationInline" role="group" aria-label="Blocksituation (optional)"><div class="serveInlineLabel">Block <small>(optional · zuerst hier, dann Ergebnis)</small></div><div class="blockSituationButtons">${count}<span class="blockSituationGap" aria-hidden="true"></span>${closed}</div></div>`;
}
function setBlockSituation(kind,value){
 const attack=lastEvvAttack();
 if(!attack||draft.step!=="evvAttackResult")return false;
 const block=globalThis.EVV_COACHING?.normalizeBlock(attack.oppBlock)||null;
 if(kind==="count"){
  const count=Number(value);
  if(![0,1,2].includes(count))return false;
  if(block?.count===count)delete attack.oppBlock;
  else attack.oppBlock={count,closed:count>0?block?.closed||null:null};
 }else{
  if(!["line","cross"].includes(value)||!(block?.count>0))return false;
  attack.oppBlock={count:block.count,closed:block.closed===value?null:value};
 }
 return true;
}
function attackPlacementInline({late=false}={}){
 const attack=lastEvvAttack();
 if(!attack)return "";
 const api=globalThis.EVV_SCOUTING;
 const zones=Array.from({length:9},(_,index)=>{
  const zone=index+1,position=api?.zoneToDefensePosition?.(zone);
  const defender=opponentDefenderAt(position)?.player;
  const who=defender?.number?` #${defender.number}`:defender?.role&&defender.role!=="?"?` ${defender.role}`:"";
  return `<button type="button" data-act="pz|${zone}" aria-pressed="${attack.placementZone===zone}" title="Zone ${zone} · ${ZONE_NAMES[zone]} · zuständig Gegner-Position ${position}${who}"><b>${zone}</b><small>Pos. ${position}${esc(who)}</small></button>`;
 }).join("");
 return `<div class="serveInline attackPlacementInline"><div><div class="serveInlineLabel">${late?"Zone unseres Angriffs nachtragen":"Wohin ging unser Angriff?"} <small>(optional · Zone 1–9 im Gegnerfeld, Netz oben · Pos. = zuständige Gegnerposition I–VI)</small></div><div class="serveZoneGrid" aria-label="Angriffsplatzierung, Netz oben"><span class="serveZoneNet">Netz</span>${zones}</div></div></div>`;
}
function action(s){
 const a=s.split("|");
 if(!draft.step&&!pendingMark)rallyDefenseMap=normalizedDefenseMaps(st.defenseMap);
 if(a[0]==="back")return draftBack();
 if(a[0]==="liberoPlanner")return liberoPlanner();
 if(a[0]==="receptionPlanner")return receptionPlanner();
 if(a[0]==="receptionZone")return editReceptionZone(a[1],a[2]);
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
  const serveError=["OUT","NET"].includes(a[1])?a[1]:null;
  return commit("EVV",{event:"OpponentServe",result:"ERROR",...(serveError?{unforcedErrorSide:"Gegner"}:{}),chain:[
   {...currentServe(),result:"ERROR",serveError}
  ]});
 }
 if(a[0]==="opponentServeIn"){
  if(st.serving||!canRecordBetweenRallies())return;
  pushDraft();draft={step:"evvBall2",phase:"K1",chain:[{...currentServe(),result:"IN"}]};render();return;
 }
 if(a[0]==="pickReception"){
  if(st.serving||!canRecordBetweenRallies()||!receivers().includes(a[1]))return;
  pushDraft();
  draft={step:"evvReceptionGrade",receiver:a[1]};
  return render();
 }
 if(a[0]==="rec"){
  const picked=draft.step==="evvReceptionGrade"&&draft.receiver===a[1]&&view==="live";
  if(st.serving||(!picked&&!canRecordBetweenRallies())||!receivers().includes(a[1])||!["A3","A2","A1","A0"].includes(a[2]))return;
 }
 if(a[0]==="sz"||a[0]==="sk"){
  // Aufschlagziel und -art sind Beobachtungen zum laufenden Aufschlag, kein eigener Rallye-Schritt.
  const k1=!st.serving&&view==="live"&&(draft.step==="evvReceptionGrade"||canRecordBetweenRallies());
  if(draft.step!=="oppReception"&&!k1)return;
  const saved=pendingServeObservation()||{};
  if(a[0]==="sz"){
   const zone=Number(a[1]);
   if(!(zone>=1&&zone<=9))return;
   setServeObservation({zone:saved.zone===zone?0:zone,prefilled:saved.prefilled});
  }else{
   if(!SERVE_KINDS[a[1]])return;
   setServeObservation({kind:saved.kind===a[1]&&!saved.prefilled?"":a[1],prefilled:false});
  }
  return render();
 }
 if(a[0]==="ob"||a[0]==="oc"){
  // Optionale Blocksituation: Beobachtung am EVV-Angriff, kein eigener Rallye-Schritt.
  if(setBlockSituation(a[0]==="ob"?"count":"closed",a[1]))render();
  return;
 }
 if(a[0]==="pz"){
  // Optionale Angriffsplatzierung: Beobachtung am EVV-Angriff, kein eigener Rallye-Schritt.
  // Im Schritt Gegnerabwehr und im Folgeschritt (2. Ball) noch möglich.
  const zone=Number(a[1]);
  if(!["oppDefense","oppBall2"].includes(draft.step)||!(zone>=1&&zone<=9))return;
  if(!applyAttackPlacement(zone))return;
  return render();
 }
 if(!["quick"].includes(a[0]))pushDraft();
 if(a[0]==="rec"){
   draft={step:"evvBall2",phase:"K1",receiver:a[1],reception:a[2],chain:[receptionContact("EVV",a[1],a[2])]};if(a[2]==="A0")return commit("Gegner",Object.assign({},draft,{event:"Reception",result:"DIRECT_ERROR"}));render()
 }
 else if(a[0]==="b2"){
   if(a[1]==="SET"){draft.step="evvSet";draft.setterChoice=suggestedSetter();render()}
   else if(a[1]==="OVER"){draft.secondBallKind="SECOND";draft.step="evvSecondBallPlayer";render()}
   else {draft.freeBallKind=a[1];draft.step="evvFreeBallPlayer";render()}
 }
 else if(a[0]==="fbp"){draft.freeBallPlayer=a[1];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"FreeBall",player:a[1],kind:draft.freeBallKind,position:courtPos(a[1]),...evvDefenseFields(a[1])});draft.step="oppDefense";tab="opponent";render()}
 else if(a[0]==="b2p"){draft.secondBallPlayer=a[1];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"SecondBall",player:a[1],position:courtPos(a[1]),...evvDefenseFields(a[1])});draft.step="evvSecondBallResult";render()}
 else if(a[0]==="b2r"){
   if(a[1]==="KILL"){let d=Object.assign({},draft,{event:"SecondBall",result:"KILL",attacker:draft.secondBallPlayer});pendingMark={w:"EVV",data:d};nineZonePicker("SECOND_BALL",pendingMark);return}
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
 else if(a[0]==="att"){if(!attackOptions().some(x=>x.id===a[1]&&x.zone===a[2]))return toast("Angriffsweg in dieser Rotation nicht zulässig");draft.attacker=a[1];draft.zone=a[2];delete draft.opponentBlocker;draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Attack",player:a[1],route:a[2],...evvDefenseFields(a[1])});draft.step="evvAttackResult";render()}
 else if(a[0]==="fin"){
   if(a[1]==="UNFORCED"){
    if(draft.step!=="evvAttackResult")return;
    setLastAttackResult("ERROR");
    return commit("Gegner",{...draft,event:"Attack",result:"ERROR",unforcedErrorSide:"EVV"});
   }
   if(a[1]==="KILL"){setLastAttackResult("KILL");let d=Object.assign({},draft,{event:"Attack",result:"KILL"});pendingMark={w:"EVV",data:d};courtPicker();return}
   if(a[1]==="ERROR"||a[1]==="BLOCKED"){setLastAttackResult(a[1]);if(a[1]==="BLOCKED")draft.chain.push(opponentBlock("BLOCK"));return commit("Gegner",Object.assign({},draft,{event:"Attack",result:a[1]}));}
   if(a[1]==="BLOCK_OUT"){setLastAttackResult("BLOCK_OUT");draft.chain.push(opponentBlock("TOOLED"));return commit("EVV",Object.assign({},draft,{event:"Attack",result:"BLOCK_OUT"}));}
   if(a[1]==="BLOCK_CONTINUE"||a[1]==="BLOCK_OPP_CONTINUE"){
    setLastAttackResult("BLOCK_TOUCH");draft.chain.push(opponentBlock("TOUCH"));
    const evv=a[1]==="BLOCK_CONTINUE";draft.step=evv?"evvDefense":"oppDefense";tab=evv?"rally":"opponent";render();return;
   }
   // CONTINUE means rally continues; never award a point.
   setLastAttackResult("CONTINUE");draft.chain=(draft.chain||[]).concat({side:"EVV",type:"AttackResult",result:"CONTINUE"});draft.step="oppDefense";tab="opponent";render()
 }
 else if(a[0]==="quick")commit(a[1],{event:"Quick"})
 else if(a[0]==="serve"){
   if(!st.serving||!canRecordBetweenRallies())return;
   const result=a[1]==="ACE"||a[1]==="IN"?a[1]:"ERROR";
   const serveError=["OUT","NET"].includes(a[1])?a[1]:null;
   const data={event:"Serve",serve:result,server:currentServerId(),phase:"K2",...(serveError?{unforcedErrorSide:"EVV"}:{}),chain:[{...currentServe(),result,...(result==="ERROR"?{serveError}:{})}]};
   if(result==="ACE")return nineZonePicker("ACE",{w:"EVV",data});
   if(result==="ERROR")return commit("Gegner",data);
   if(!pendingServeObservation()){const kind=lastServeKind();if(kind)setServeObservation({kind,prefilled:true})}
   draft={...data,step:"oppReception"};tab="opponent";render();
 }
 else if(a[0]==="orp"){
   const position=Number(a[1]);
   if(draft.step!=="oppReception"||!RULE_POSITIONS.includes(position))return;
   const player=opponentAt(position);
   const label=player.number?`#${player.number}`:"";
   const contact=receptionContact("Gegner",player.id,a[2],label);
   contact.position=position;
   if(!contact.role&&player.role&&player.role!=="?")contact.role=player.role;
   draft.chain=(draft.chain||[]).concat(contact);
   delete draft.receptionObservation;
   draft=Object.assign({},draft,{step:"oppBall2",event:"OpponentReception",receiver:label||`P${position}`,reception:a[2]});if(a[2]==="A0")return commit("EVV",Object.assign({},draft,{result:"DIRECT_ERROR"}));render()
 }
 else if(a[0]==="or"){
   const opponentPlayer=opponentReceptionPlayer(a[1]);
   draft.chain=(draft.chain||[]).concat(receptionContact("Gegner",opponentPlayer?.id,a[2],a[1]));
   delete draft.receptionObservation;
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
 else if(a[0]==="os"){draft.setterTarget=a[1];delete draft.opponentAttacker;delete draft.opponentAttackRoute;draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"Set",target:a[1]});draft.step="oppAttack";render()}
 else if(a[0]==="of"){
   if(a[1]==="BLOCK"){draft.step="evvBlockChoice";tab="rally";render();return}
   const unforced=a[1]==="UNFORCED";
   if(unforced&&draft.step!=="oppAttack")return;
   const result=unforced?"ERROR":a[1]==="DEFENSE"?"DEFENDED":a[1];
   const chain=(draft.chain||[]).concat(opponentAttack(result));
   if(result==="KILL")return nineZonePicker("OPP_KILL",{w:"Gegner",data:{...draft,chain,event:"OpponentAttack",result}});
   if(result==="ERROR")return commit("EVV",{...draft,chain,event:"OpponentAttack",result,...(unforced?{unforcedErrorSide:"Gegner"}:{})});
   draft.chain=chain;draft.step="evvDefense";tab="rally";render()
 }
 else if(a[0]==="ebc"){
  if(draft.step!=="evvBlockChoice"||!front().includes(a[1]))return;
  draft.blocker=a[1];draft.step="evvBlockResult";render();
 }
 else if(a[0]==="ebr"){
   const result=a[1]==="TOOLED"?"BLOCK_OUT":a[1]==="POINT"?"BLOCK":"BLOCK_TOUCH";
   const block={side:"EVV",type:"Block",player:draft.blocker,playerId:draft.blocker,position:courtPos(draft.blocker),rotation:st.rot,result:a[1]==="TOOLED"?"TOOLED":a[1]==="POINT"?"BLOCK":"TOUCH",...evvDefenseFields(draft.blocker)};
   draft.chain=(draft.chain||[]).concat(opponentAttack(result),block);
   if(result!=="BLOCK_TOUCH")return commit(result==="BLOCK"?"EVV":"Gegner",{...draft,event:"OpponentAttack",result});
   if(a[1]==="EVV"){draft.step="evvDefense";tab="rally"}else{draft.step="oppDefense";tab="opponent"}render()
 }
 else if(a[0]==="ed"){draft.defender=a[1];draft.defense=a[2];draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Defense",player:a[1],quality:a[2],...evvDefenseFields(a[1])});draft.step=a[2]==="D0"?"evvD0Decision":"evvBall2";render()}
 else if(a[0]==="blk"){if(!front().includes(a[1]))return toast("Blocker steht nicht in der Vorderreihe");draft.chain=(draft.chain||[]).concat({side:"EVV",type:"Block",player:a[1],result:"BLOCK",...evvDefenseFields(a[1])});commit("EVV",Object.assign({},draft,{event:"OpponentAttack",result:"BLOCK",blocker:a[1]}))}
 else if(a[0]==="od"){
   draft.chain=(draft.chain||[]).concat({side:"Gegner",type:"Defense",quality:a[1],...opponentDefenseFields(lastEvvAttack()?.placementZone)});draft.step=a[1]==="D0"?"oppD0Decision":"oppBall2";render()}
 else if(a[0]==="d0"&&["evvD0Decision","oppD0Decision"].includes(draft.step)){
  const evv=draft.step==="evvD0Decision";
  if(a[1]==="LOST"){
   draft.chain.at(-1).result="DIRECT_ERROR";
   const winner=evv?"Gegner":"EVV";
   creditAttackOnDefenseError(draft.chain,winner);
   return commit(winner,Object.assign({},draft,{event:evv?"Defense":"OpponentDefense",result:"DIRECT_ERROR"}));
  }
  if(a[1]==="SAVED")draft.chain.at(-1).result="SAVED";
  draft.step=evv?"evvBall2":"oppBall2";render()
 }
}
// Kontextzeile im K1-Schritt: EVV-Rotation und aktueller Gegner-Aufschläger (P1).
function k1Context(){
 const server=opponentAt(1);
 const role=server.role&&server.role!=="?"?` · ${esc(server.role)}`:"";
 const number=server.number?`#${esc(server.number)}`:"Nr. offen";
 return `<p class="liveStepMeta"><span class="liveStepChip">EVV R${st.rot}</span><span class="liveStepChip opponentChip">Aufschlag ${esc(opponent.name)} · ${number}${role}</span></p>`;
}
// Optionale Erfassung von Zielzone und Art des Gegner-Aufschlags; wird mit der Rallye am Gegner-Aufschlag gespeichert.
function opponentServeDetails(){
 return `<section class="opponentServeDetails" aria-label="Gegner-Aufschlag scouten">${serveDetailsInline({zoneLabel:"Gegner-Aufschlag · Ziel",kindLabel:"Gegner-Aufschlag · Art"})}</section>`;
}
function rally(){
 if(!st.started)return $("flow").innerHTML="<h2>Bereit</h2><p>Spiel einrichten und starten.</p>";
 if(view!=="live")return historical();
 if(st.matchEnded)return $("flow").innerHTML=`<div class="banner">MATCH BEENDET · ${setWins("EVV")}:${setWins("Gegner")} Sätze</div>${summary(allRallies())}<button id="finishedNew" class="primary">Neues Spiel</button>`;
 if(st.setEnded){$("flow").innerHTML=`<div class="banner">SATZ ${st.set} BEENDET · ${st.e}:${st.o}</div>${summary(st.rallies)}${coachTipBlock("setBreak",{id:"coachSetBreak",title:`Coaching-Tipps · Satz ${st.set}`})}<button id="prep" class="primary">Nächsten Satz vorbereiten</button>`;$("prep").onclick=prepareNextSet;return}
 if(draft.step==="evvReceptionGrade"){
  $("flow").innerHTML=flowHead(`${esc(nm(draft.receiver))} · Annahmequalität`)+
   `<div class="grid4 receptionGrades">${["A3","A2","A1","A0"].map(grade=>B(grade,`rec|${draft.receiver}|${grade}`,grade==="A3"?"good":grade==="A0"?"bad":"")).join("")}</div>${receptionZoneButton("EVV",draft.receiver)}`+
   (st.serving?"":opponentServeDetails());
  bindActs();return;
 }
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
 if(draft.step==="evvAttackResult"){
  const blockers=opponentBlockPlayers().map(player=>`<option value="${esc(player.id)}"${player.id===draft.opponentBlocker?" selected":""}>P${player.position} · ${esc(opponentPlayerLabel(player))}</option>`).join("");
  // Blocksituation steht über den Ergebnis-Buttons: Sie muss vor dem Ergebnis angetippt werden (das Ergebnis beendet den Schritt).
  $("flow").innerHTML=flowHead("EVV · Angriffsergebnis")+blockSituationInline()+`<div class="grid2">${B("KILL","fin|KILL","good")}${B("Angriffsfehler","fin|ERROR","bad")}${B("Eigenfehler","fin|UNFORCED","bad")}${B("GEGNER VERTEIDIGT · weiter","fin|CONTINUE","blue")}</div><label>Gegnerblocker (optional)<select id="oppBlockerId"><option value="">Offen</option>${blockers}</select></label><div class="grid2">${B("BLOCKPUNKT GEGNER","fin|BLOCKED","bad")}${B("BLOCK-OUT · EVV Punkt","fin|BLOCK_OUT","good")}${B("BLOCKABPRALLER · EVV weiter","fin|BLOCK_CONTINUE","blue")}${B("BLOCKTOUCH · Gegner weiter","fin|BLOCK_OPP_CONTINUE","blue")}</div>`;
  $("oppBlockerId").onchange=event=>{draft.opponentBlocker=event.target.value};
  bindActs();return;
 }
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
 const rallyTools=`<details id="liveOptions" class="scoutExtras"><summary>Aufschlagdetails und Libero</summary><div class="grid3 rallyTools">${liberoButton}${B("Gegner-Libero","opponentLibero")}${serveButton}</div></details>`;
 const quickPoints=`<div class="grid2 quickPoints">${B("Quick EVV","quick|EVV")}${B("Quick Gegner","quick|Gegner")}</div>`;
 if(!st.serving){
  // K1: Überschrift mit EVV-Rotation und Gegner-Aufschläger, fünf große Annahme-Buttons, darunter Gegner-Ass/Aus/Netz.
  const rows=receivers().map(id=>{
   const role=roleOf(id),number=jersey(id);
   const label=`<strong class="receiverName">${esc(nm(id))}</strong> <span class="receiverMeta">${number&&number!=="?"?"#"+esc(number)+" · ":""}P${courtPos(id)}${role?" · "+esc(role):""}</span>`;
   return `<div class="row">${B(label,`pickReception|${id}`,"reception-player")}</div>`;
  }).join("");
  $("flow").innerHTML=`${coachLiveLine()}<div class="sectionTitle liveStepHead"><div class="liveStepTitle"><h2>K1 · Annahme</h2>${k1Context()}</div>${B("Annahme anpassen","receptionPlanner","liveStepTool")}</div><div class="receptionGrid k1Receivers">${rows}</div>
  <div class="grid3 opponentServeOutcome">${B("Gegner-Ass","opponentServeAce","bad")}${B("Gegner · Aus","opponentServeError|OUT","good")}${B("Gegner · Netz","opponentServeError|NET","good")}</div>${opponentServeDetails()}${quickPoints}${rallyTools}`;
 } else {
  $("flow").innerHTML=`${coachLiveLine()}<h2>K2 · Aufschlag · ${esc(currentServer())}</h2>${planLiveLine()}${servePlanHint(st.oppRot,{compact:!!resolvePlan(st.oppRot,currentServerId())})}<div class="grid4">${B("Im Spiel","serve|IN","blue")}${B("Ass","serve|ACE","good")}${B("Aus","serve|OUT","bad")}${B("Netz","serve|NET","bad")}</div>${quickPoints}${rallyTools}`;
 }
 bindActs()
}
function opponentTab(){
 if(draft.step==="oppA0Decision"){$("flow").innerHTML=flowHead("Gegner A0 · Ball verloren?")+`<div class="grid2">${B("DIREKTER PUNKT EVV","oa0|LOST","good")}${B("GEGNER RETTET · WEITER","oa0|SAVED","blue")}</div>`;bindActs();return}
 if(!st.started)return $("flow").innerHTML="<h2>Gegner</h2><p>Gegnerdaten im Setup festlegen.</p>";
 if(view!=="live")return historical();
 if(draft.step==="oppD0Decision"){$("flow").innerHTML=flowHead("Gegner D0 · Ist der Ball noch spielbar?")+`<div class="grid2">${B("DIREKTER PUNKT EVV","d0|LOST","good")}${B("GEGNER RETTET · WEITER","d0|SAVED","blue")}</div>`;bindActs();return}
 if(draft.step==="oppDefense"){$("flow").innerHTML=flowHead(`${esc(opponent.name)} · Abwehr`)+attackPlacementInline()+`<div class="grid4">${["D3","D2","D1","D0"].map(q=>B(q,`od|${q}`,q==="D3"?"good":q==="D0"?"bad":"")).join("")}</div>`}
 else if(draft.step==="oppReception"){
  $("flow").innerHTML=flowHead(`Gegner R${st.oppRot} · Annahme nach EVV-Aufschlag`)+serveDetailsInline()+`<div class="oppReceptionRows">${opponentReceptionRows()}</div>`;
 }
 else if(draft.step==="oppBall2")$("flow").innerHTML=flowHead(`${esc(opponent.name)} · 2. Ball`)+`<div class="grid2">${B("ZUSPIEL","ob2|SET","primary")}${[1,2,3,4,5,6].map(p=>B(`2. BALL RÜBER · P${p}`,`ob2|OVER|${p}`,"blue")).join("")}${[1,6,5].map(p=>B(`DANKEBALL · P${p}`,`ob2|FREE|${p}`,"blue")).join("")}${[1,6,5].map(p=>B(`NOTBALL / ANGESCHN. · P${p}`,`ob2|CUT|${p}`,"blue")).join("")}</div>`+attackPlacementInline({late:true});
 else if(draft.step==="oppSecondBallResult")$("flow").innerHTML=flowHead(`${esc(opponent.name)} · 2. Ball Ergebnis`)+`<div class="grid3">${B("PUNKT GEGNER","ob2r|KILL","bad")}${B("EVV ABWEHR","ob2r|CONTINUE","blue")}${B("FEHLER GEGNER","ob2r|ERROR","good")}</div>`;
 else if(draft.step==="oppSet")$("flow").innerHTML=flowHead(`${esc(opponentSetter())} · Zuspiel wohin?`)+`<div class="grid4">${["IV","III","II","PIPE","I"].map(z=>B(z,`os|${z}`)).join("")}</div>`;
 else if(draft.step==="oppAttack"){
  const options=opponentAttackPlayers().map(player=>`<option value="${esc(player.id)}"${player.id===draft.opponentAttacker?" selected":""}>P${player.position} · ${esc(opponentPlayerLabel(player))}${player.role!=="?"?" · "+esc(player.role):""}</option>`).join("");
  const routes=["IV","III","II","I","PIPE"].map(route=>`<option value="${route}"${route===draft.opponentAttackRoute?" selected":""}>${route==="PIPE"?"Pipe":route}</option>`).join("");
  const defense=typeof openDefenseVariant==="function"?'<button id="oppAttackDefense" type="button">Abwehr zum Angriffsort</button>':"";
  $("flow").innerHTML=flowHead(`Gegnerangriff · Zuspielziel ${esc(draft.setterTarget||"offen")}`)+`<div class="grid2"><label>Angreifer <select id="oppAttackPlayer"><option value="">Unbekannt</option>${options}</select></label><label>Beobachteter Angriffsort <select id="oppAttackRoute"><option value="">Offen</option>${routes}</select></label></div>${defense}<div class="grid2">${B("KILL Gegner","of|KILL","bad")}${B("EVV BLOCK","of|BLOCK","good")}${B("Fehler Gegner","of|ERROR","good")}${B("Eigenfehler Gegner","of|UNFORCED","good")}${B("EVV ABWEHR · Rallye weiter","of|DEFENSE","blue")}</div>`;
  $("oppAttackPlayer").onchange=event=>{draft.opponentAttacker=event.target.value};
  $("oppAttackRoute").onchange=event=>{draft.opponentAttackRoute=event.target.value};
  if(defense)$("oppAttackDefense").onclick=()=>openDefenseVariant("EVV",draft.opponentAttackRoute||null);
 }
 else {
  $("flow").innerHTML=`<h2>${esc(opponent.name)} · aktive Sechs</h2>${opponentLineupSummary()}<div class="grid3 oppViewGrid">${opponentLineupOrder.map(position=>`<button type="button" id="oppActiveP${position}" data-opp-lineup-player="${position}">${opponentLineupPlayer(position,true)}</button>`).join("")}</div>${OPP_NET_BELOW}${opponentSetupHints()}<button type="button" id="oppCardFromTab" class="primary oqTabButton">Aufstellungskarte · Nummern und Zuspieler</button><button type="button" id="oppQuickFromTab" class="oqTabButton">Gegner schnell erfassen · Abwehr zuordnen</button><div class="grid3"><button type="button" id="oppSubFromTab" class="primary" data-act="opponentSub">Gegnerwechsel</button>${B("Gegneraufstellung","opponentCourt")}${B("Kill-Zonen und Skizze","opponentSketch")}</div>${typeof opponentAttackWatch==="function"?opponentAttackWatch():""}`;
  document.querySelectorAll("#flow [data-opp-lineup-player]").forEach(button=>{
   button.onclick=()=>editOpponentPlayer(Number(button.dataset.oppLineupPlayer),closeModal);
  });
  if($("oppQuickFromTab"))$("oppQuickFromTab").onclick=opponentQuickEntry;
  if($("oppCardFromTab"))$("oppCardFromTab").onclick=()=>opponentCardLive();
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
function phaseAtRallyStart(rally){
 return globalThis.EVV_MATCHPLAN?.rallyStart?.(rally)??(typeof rally.servingBefore==="boolean"?rally.servingBefore?"K2":"K1":rally.phase);
}
function rotationStats(rr){
 return [1,2,3,4,5,6].map(rot=>{const x=rr.filter(r=>r.rotation===rot),k1=x.filter(r=>phaseAtRallyStart(r)==="K1"),k2=x.filter(r=>phaseAtRallyStart(r)==="K2"),rate=a=>a.length?Math.round(100*a.filter(r=>r.winner==="EVV").length/a.length):0;return{rot,n:x.length,k1:k1.length,k1p:rate(k1),k2:k2.length,k2p:rate(k2),saldo:x.filter(r=>r.winner==="EVV").length-x.filter(r=>r.winner!=="EVV").length}})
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
 const rows=statRowsFrom(rr),rots=rotationStats(rr),k1=rr.filter(r=>phaseAtRallyStart(r)==="K1"),k2=rr.filter(r=>phaseAtRallyStart(r)==="K2"),win=x=>x.length?Math.round(x.filter(r=>r.winner==="EVV").length/x.length*100):0;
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
  <details><summary>Libero-Meldung · Automatik ${st.evvLiberoAuto?"an":"aus"}</summary><p class="small">${registered||"Keine Liberos gemeldet"}</p>
  <label class="pickRow"><input id="lpAuto" type="checkbox" ${st.evvLiberoAuto?"checked":""}>Ein-Libero-Automatik für Mittelblocker</label></details>
  ${injury}${expulsion}${bench}${!current&&redesignation?`<details><summary>Neuen Libero benennen</summary>${redesignation}</details>`:""}
  ${history?`<details><summary>Wechselhistorie</summary>${history}</details>`:""}<button id="lpCancel">Schließen</button>`);
 const apply=(libero,replacement,injured=false,redesignate=false,expelled=false)=>{
  if(!applyLiberoReplacement(libero,replacement,injured,redesignate,expelled))return;
  closeModal();render();
 };
 const redraw=()=>{render();liberoPlanner()};
 $("lpAuto").onchange=event=>{
  st.evvLiberoAuto=event.target.checked;
  saveLocal();
  toast(st.evvLiberoAuto?"Libero-Automatik ab dem nächsten Aufschlagwechsel":"Libero-Ersetzungen manuell erfassen");
 };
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

// Gegneransichten einheitlich von unserer Bank (Trainerentscheidung M3): hinten I · VI · V oben (P1 oben links),
// vorne II · III · IV am Netz, Netz unten. Nur Anzeigereihenfolge, Daten und IDs bleiben unverändert.
const opponentLineupOrder=[1,6,5,2,3,4];
const OPP_NET_BELOW='<div class="oppNetBelow" aria-hidden="true">Netz · EVV-Seite</div>';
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
 modal(`<h2>Gegnerwechsel · ${esc(opponent.name)}</h2>${opponentLineupSummary()}<p>${team.subCount} von 6 regulären Wechseln · Spieler auswählen</p><div class="grid3 oppViewGrid">${choices}</div>${OPP_NET_BELOW}<button type="button" id="oppSubPickerCancel">Abbrechen</button>`);
 document.querySelectorAll("[data-opp-sub-position]").forEach(button=>{
  button.onclick=()=>editOpponentSub(Number(button.dataset.oppSubPosition),back,()=>opponentSubstitutions(back));
 });
 $("oppSubPickerCancel").onclick=back;
}
function opponentCourt(editPlayers=false){
 const defaults={4:[23,27],3:[50,27],2:[77,27],5:[22,77],6:[50,77],1:[78,77]};
 if(editPlayers){
  // Aktive Sechs von unserer Bank: Grundlinie oben (I · VI · V), Netz unten (II · III · IV).
  const view={1:[22,27],6:[50,27],5:[78,27],2:[22,77],3:[50,77],4:[78,77]};
  const nodes=opponentLineupOrder.map(pos=>{
   const [x,y]=view[pos];
   return `<button type="button" class="tacticPlayer" data-opp-player="${pos}" style="left:${x}%;top:${y}%">${opponentLineupPlayer(pos)}</button>`;
  }).join("");
  modal(`<h2>${esc(opponent.name)} · aktive Sechs</h2>${opponentLineupSummary()}<p class="small">Position antippen, um Nummer oder Rolle zu erfassen.</p><div class="tacticCourt oppBenchView" id="opponentLineupCourt"><div class="tacticBaseline">GRUNDLINIE · I / VI / V</div>${nodes}<div class="tacticNet">NETZ · II / III / IV · EVV-Seite</div></div>${opponentSetupHints()}<div class="grid3"><button id="oppSubFromBoard">Gegnerwechsel</button><button id="oppOpenSketch">Kill-Zonen und Skizze</button><button id="oppClose">Schließen</button></div>`);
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
function opponentAttackReport(rallies,{observedFormation=false}={}){
 const documented=globalThis.EVV_SCOUTING?.opponentAttacks(rallies)||[];
 const attacks=observedFormation?documented.filter(attack=>attack.defenseObservation):documented;
 if(!attacks.length)return `<h2>Gegnerangriff</h2><p>${observedFormation?"Keine Angriffe mit beobachteter Formation erfasst.":"Noch keine Angriffe erfasst."}</p>`;
 const groups=new Map();
 for(const attack of attacks){
  if(!groups.has(attack.route))groups.set(attack.route,new Map());
  const players=groups.get(attack.route),key=attack.playerId?`id:${attack.playerId}`:`nr:${attack.player||""}`;
  if(!players.has(key))players.set(key,[]);
  players.get(key).push(attack);
 }
 const rows=[...groups].sort(([a],[b])=>["IV","III","II","PIPE","I","Unbekannt"].indexOf(a)-["IV","III","II","PIPE","I","Unbekannt"].indexOf(b)).map(([route,players])=>{
  const samples=[...players.values()].sort((a,b)=>b.length-a.length),all=samples.flat();
  const distribution=(attempts,key,format)=>{
   const counts=new Map();
   for(const attempt of attempts){const value=attempt[key]||null;counts.set(value,(counts.get(value)||0)+1);}
   return [...counts].map(([value,count])=>`${value?format(value):"offen"} ${count}`).join(" · ");
  };
  const row=(name,attempts,total)=>`<tr><th scope="row">${esc(name)}</th><td>${attempts.length}</td><td>${total}</td><td>${attackCount(attempts)}</td><td>${attempts.filter(attack=>attack.error).length}</td><td>${attempts.filter(attack=>attack.blocked).length}</td><td>${esc(distribution(attempts,"setTarget",value=>value))}</td><td>${esc(distribution(attempts,"targetZone",value=>`Z${value}`))}</td></tr>`;
  return row(`${route} gesamt`,all,pct(all.length,attacks.length))+samples.map(attempts=>{
   const {playerId,player}=attempts.at(-1),known=st.opponentTeam?.players[playerId];
   return row(`↳ ${known?opponentPlayerLabel(known):player||"Angreifer offen"}`,attempts,"–");
  }).join("");
 }).join("");
 return `<h2>Gegnerangriff</h2><div class="tableScroll"><table class="statsTable"><thead><tr><th>Angriffsort / Angreifer</th><th>Versuche</th><th>Anteil am Gegnerangriff</th><th>Punkte / Versuche</th><th>Fehler</th><th>Geblockt</th><th>Zuspielziel</th><th>Landepunkt</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function opponentAttackWatch(){
 const attacks=globalThis.EVV_SCOUTING?.opponentAttacks(allRallies())||[];
 const notes=opponentLineupOrder.flatMap(position=>{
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
// Aufschlag-Matchplan: Gegner-Rotation × Empfänger × Aufschlagart × Zone
const ZONE_NAMES={1:"vorne links",2:"vorne Mitte",3:"vorne rechts",4:"Mitte links",5:"Mitte",6:"Mitte rechts",7:"hinten links",8:"hinten Mitte",9:"hinten rechts"};
function servePlanReceiver(receiver){
 if(!receiver)return "Empfänger offen";
 const known=receiver.playerId&&st.opponentTeam?.players?.[receiver.playerId];
 const number=known?.number||receiver.number;
 return [number?`#${number}`:"",receiver.position?`P${receiver.position}`:"",receiver.role&&receiver.role!=="?"?receiver.role:""].filter(Boolean).join(" · ")||"Empfänger offen";
}
function servePlanCombo(combo){
 return [combo.receiver?servePlanReceiver(combo.receiver):"",combo.kind?SERVE_KINDS[combo.kind]||combo.kind:"",combo.zone?`Zone ${combo.zone}`:""].filter(Boolean).join(" · ");
}
function servePlanFor(rallies,set=null){return globalThis.EVV_SCOUTING?.servePlan?.(rallies,{set})||null}
function servePlanHint(rotation=st.oppRot,{compact=false}={}){
 const plan=servePlanFor(st.rallies);
 const row=plan?.rotations?.[rotation-1];
 if(!row)return "";
 const rec=row.recommendation;
 const base=`Gegner R${rotation} · laufender Satz`;
 const title=` title="Aufschlagplan aus dem laufenden Satz ${st.set}. Kleine Stichprobe unter ${smallSampleLimit()} bewerteten Aufschlägen."`;
 if(!rec){
  const reason=row.attempts?`${row.attempts} Aufschläge, noch kein Muster`:"noch keine Daten";
  return `<p class="servePlanHint neutral"${title}><b>${base}</b> · ${reason}</p>`;
 }
 const avoid=row.avoid&&!compact?` · meiden: ${esc(servePlanReceiver(row.avoid))} (${row.avoid.perfect}/${row.avoid.rated} A3)`:"";
 return `<p class="servePlanHint"${title}><b>${base} · Ziel:</b> ${esc(servePlanCombo(rec))} · Druck ${rec.pressure}/${rec.rated}${rec.rated<smallSampleLimit()?" · kleine Stichprobe":""}${avoid}</p>`;
}
function servePlanReport(rallies,{set=null,title="Unser Aufschlag · Gegner-Annahme je Rotation",scopeLabel=""}={}){
 const plan=servePlanFor(rallies,set);
 if(scopeLabel)title+=` · ${scopeLabel}`;
 if(!plan)return "";
 if(!plan.attempts)return `<h2>${title}</h2><p>Noch keine EVV-Aufschläge erfasst.</p>`;
 const ratio=(a,n)=>n?`${a}/${n} · ${pct(a,n)}`:"–";
 const rows=plan.rotations.map(row=>{
  if(!row.attempts)return `<tr><th scope="row">R${row.rotation}</th><td colspan="6" class="small">Noch keine Aufschläge in dieser Rotation</td></tr>`;
  const receivers=row.receivers.map(receiver=>`${esc(servePlanReceiver(receiver))} ${receiver.pressure}/${receiver.rated}`).join(" · ")||"–";
  const rec=row.recommendation?`<b>${esc(servePlanCombo(row.recommendation))}</b><br><small>Druck ${row.recommendation.pressure}/${row.recommendation.rated} · Breakpoint ${row.recommendation.breakpoints}/${row.recommendation.decided}</small>`:"<small>noch kein Muster</small>";
  const avoid=row.avoid?`${esc(servePlanReceiver(row.avoid))}<br><small>${row.avoid.perfect}/${row.avoid.rated} A3</small>`:"–";
  return `<tr${row.rotation===st.oppRot&&st.started&&!st.matchEnded?' class="currentRow"':""}><th scope="row">R${row.rotation}${sampleMark(row.attempts)}</th><td>${row.attempts}${row.errors?` <small>(${row.errors} F)</small>`:""}</td><td>${ratio(row.pressure,row.rated)}</td><td>${ratio(row.breakpoints,row.decided)}</td><td>${receivers}</td><td>${rec}</td><td>${avoid}</td></tr>`;
 }).join("");
 const gaps=[plan.unknownReceiver?`${plan.unknownReceiver} ohne Empfänger`:"",plan.unknownZone?`${plan.unknownZone} ohne Zone`:"",plan.unknownKind?`${plan.unknownKind} ohne Aufschlagart`:"",plan.unknownRotation?`${plan.unknownRotation} ohne Gegner-Rotation`:""].filter(Boolean).join(" · ");
 return `<h2>${title}</h2><p class="small">Druck = Ass oder Annahme A0/A1 je bewertetem Aufschlag. Breakpoint = EVV gewinnt die Rallye nach eigenem Aufschlag. Empfehlung ab 2 bewerteten Aufschlägen derselben Kombination. ·n = kleine Stichprobe unter ${plan.minSample}.</p>
 <div class="statCards"><div class="statCard"><span>Druck gesamt</span><b>${pct(plan.pressure,plan.rated)}</b><small>${plan.pressure}/${plan.rated}</small></div><div class="statCard"><span>Breakpoint-Quote</span><b>${pct(plan.breakpoints,plan.decided)}</b><small>${plan.breakpoints}/${plan.decided}</small></div><div class="statCard"><span>Aufschlagfehler</span><b>${pct(plan.errors,plan.attempts)}</b><small>${plan.errors}/${plan.attempts}</small></div></div>
 <div class="tableScroll"><table class="statsTable servePlanTable"><thead><tr><th>Gegner</th><th>Aufschläge</th><th>Druck</th><th>Breakpoint</th><th>Empfänger · Druck</th><th>Bestes Ziel</th><th>Meiden</th></tr></thead><tbody>${rows}</tbody></table></div>
 ${gaps?`<p class="small">Fehlende Angaben: ${gaps}. Je vollständiger Empfänger und Zone erfasst sind, desto genauer die Empfehlung.</p>`:""}`;
}
// ---------------------------------------------------------------------------
// dev.13: Matchplan mit Soll-Vorgaben vor dem Spiel und Soll/Ist im Spiel.
// Datenformat und Vorrangregel: siehe resolveServePlan in matchplan.js.
// Gespeichert am Spielstand (st.targetPlan, damit auch im JSON-Export) und je Gegnername
// im Gerätespeicher (TARGET_PLAN_STORE) für das nächste Spiel gegen denselben Gegner.
const TARGET_PLAN_STORE="qs.targetPlans.v1";
const planApi=()=>globalThis.EVV_MATCHPLAN;
function targetPlan(){return planApi()?.normalizeTargetPlan(st.targetPlan)||{version:1,rotations:{},servers:{},attackZones:{},numbers:[],updatedAt:null}}
function planOpponentName(){return st.started?opponent.name:(String($("oppName")?.value??"").trim()||opponent.name)}
function readPlanLibrary(){
 try{const value=JSON.parse(localStorage.getItem(TARGET_PLAN_STORE)||"{}");return isRecord(value)?value:{}}catch(error){return {}}
}
function storePlanInLibrary(plan,name){
 const api=planApi(),key=api?.targetPlanKey(name);
 if(!key||api.targetPlanIsEmpty(plan))return;
 const library=readPlanLibrary();
 library[key]={name:String(name).trim().slice(0,60),plan:api.normalizeTargetPlan(plan),savedAt:new Date().toISOString()};
 try{localStorage.setItem(TARGET_PLAN_STORE,JSON.stringify(library))}catch(error){/* Gerätespeicher voll: Plan bleibt im Spielstand. */}
}
// Backup-Import: Einen anderen gespeicherten Plan desselben Gegners nicht stillschweigend ersetzen.
// Ist der gespeicherte Plan neuer, bleibt er. Sonst wird nachgefragt.
function importPlanIntoLibrary(plan,name){
 const api=planApi(),key=api?.targetPlanKey(name);
 if(!key||api.targetPlanIsEmpty(plan))return false;
 const entry=readPlanLibrary()[key];
 if(isRecord(entry)&&isRecord(entry.plan)&&!api.targetPlanIsEmpty(entry.plan)&&api.targetPlanContent(entry.plan)!==api.targetPlanContent(plan)){
  const time=value=>Date.parse(value)||0;
  const stored=time(entry.plan.updatedAt)||time(entry.savedAt),incoming=time(api.normalizeTargetPlan(plan).updatedAt);
  if(stored>incoming){toast(`Neuerer Plan gegen ${entry.name||name} bleibt gespeichert`);return false}
  if(!confirm(`Für ${entry.name||name} ist schon ein Plan gespeichert. Durch den Plan aus dem Backup ersetzen?`))return false;
 }
 storePlanInLibrary(plan,name);
 return true;
}
// Angebot „Plan vom letzten Spiel übernehmen“, wenn für den Gegner ein anderer Plan gespeichert ist.
function planOffer(name=planOpponentName()){
 const api=planApi(),key=api?.targetPlanKey(name);
 const entry=key&&readPlanLibrary()[key];
 if(!entry||!isRecord(entry.plan)||api.targetPlanIsEmpty(entry.plan))return null;
 return api.targetPlanContent(entry.plan)===api.targetPlanContent(st.targetPlan)?null:entry;
}
function adoptPlanOffer(){
 const entry=planOffer();
 if(!entry)return false;
 if(!planApi().targetPlanIsEmpty(st.targetPlan)&&!confirm("Den aktuellen Plan durch den Plan vom letzten Spiel ersetzen?"))return false;
 st.targetPlan={...planApi().normalizeTargetPlan(entry.plan),updatedAt:new Date().toISOString()};
 saveLocal();toast("Plan vom letzten Spiel übernommen");
 return true;
}
function updateTargetPlan(change){
 const plan=targetPlan();
 change(plan);
 plan.updatedAt=new Date().toISOString();
 st.targetPlan=planApi().normalizeTargetPlan(plan);
 saveLocal();
 storePlanInLibrary(st.targetPlan,planOpponentName());
}
function planNumberOf(id){return st.opponentTeam?.players?.[id]?.number||null}
function planReceiverLabel(receiver){
 if(!receiver)return "";
 if(receiver.position)return `P${receiver.position}`;
 const player=Object.values(st.opponentTeam?.players||{}).find(entry=>entry.number===receiver.number);
 return `#${receiver.number}${player?.role&&player.role!=="?"?` ${player.role}`:""}`;
}
function planTargetText(target){
 return [planReceiverLabel(target?.receiver),target?.zone?`Zone ${target.zone}`:"",target?.kind?SERVE_KINDS[target.kind]||target.kind:""].filter(Boolean).join(" · ");
}
function resolvePlan(opponentRotation,serverId){return planApi()?.resolveServePlan?.(st.targetPlan,{opponentRotation,serverId})||null}
// Nächster EVV-Aufschläger: bei eigenem Aufschlag P1, sonst nach dem Sideout der Spieler von P2.
function nextEvvServerId(){
 if(st.serving)return currentServerId();
 const id=playerAtPos(2);
 return st.liberoIds.includes(id)?st.liberoReplacedId:id;
}
function evvServerLabel(id){const number=jersey(id);return [nm(id||""),number&&number!=="?"?`#${number}`:""].filter(Boolean).join(" ")||"Aufschläger offen"}
function planSourceText(plan){
 const target=plan.source.target==="rotation"?`Ziel aus Gegner-R${plan.opponentRotation}`:plan.source.target==="server"?"Ziel aus Aufschläger-Standard":"";
 const kind=plan.source.kind&&plan.source.target!==plan.source.kind?`Art aus ${plan.source.kind==="rotation"?"Gegner-Rotation":"Aufschläger-Standard"}`:"";
 return [target,kind].filter(Boolean).join(" · ");
}
// Live-Zeile beim eigenen Aufschlag (K2): zuerst der Plan, darunter die Daten (servePlanHint).
function planLiveLine(){
 const plan=resolvePlan(st.oppRot,currentServerId());
 if(!plan)return "";
 const stats=globalThis.EVV_SCOUTING?.serveTargetStats?.(allRallies(),plan,{numberOf:planNumberOf});
 const who=plan.receiver?planReceiverLabel(plan.receiver):plan.zone?`Zone ${plan.zone}`:"";
 let note="";
 if(stats?.check)note=` · <strong class="planCheck">Plan prüfen</strong>: ${esc(who)} ${stats.perfect}/${stats.rated} A3, Druck ${stats.pressure}/${stats.rated} · Match`;
 else if(stats?.rated)note=` · Ziel bisher Druck ${stats.pressure}/${stats.rated}, A3 ${stats.perfect}/${stats.rated}${sampleMark(stats.rated)}`;
 const source=planSourceText(plan);
 return `<p class="servePlanHint planLine${stats?.check?" planCheckLine":""}" id="livePlanLine" data-plan-check="${stats?.check?"1":"0"}"><b>Plan: ${esc(planTargetText(plan))}</b>${source?` <small>(${esc(source)})</small>`:""}${note}</p>`;
}
function planTimeoutLine(){
 const server=nextEvvServerId(),plan=resolvePlan(st.oppRot,server);
 const head=`<b>Plan jetzt</b> · Gegner R${st.oppRot} · ${st.serving?"Aufschlag":"nächster Aufschlag"} ${esc(evvServerLabel(server))}`;
 if(!plan)return `${head}: kein Plan · unter Matchplan festlegen`;
 const done=globalThis.EVV_SCOUTING?.servePlanCompliance?.(st.rallies,{resolve:target=>resolvePlan(target.opponentRotation,target.serverId),numberOf:planNumberOf});
 const row=done?.rotations?.[st.oppRot-1];
 const known=row?row.hit+row.miss:0;
 const stats=globalThis.EVV_SCOUTING?.serveTargetStats?.(allRallies(),plan,{numberOf:planNumberOf});
 return `${head}: ${esc(planTargetText(plan))}${row?.planned?` · R${st.oppRot} aufs Ziel ${row.hit}/${known}${row.unknown?` (${row.unknown} ohne Angabe)`:""}`:""}${stats?.check?' · <strong class="planCheck">Plan prüfen</strong>':""}`;
}
// Editor im Matchplan (vor und während des Spiels).
const PLAN_ROUTE_LABELS={IV:"IV",III:"III",II:"II",I:"I",PIPE:"Pipe"};
function planReceiverOptions(selected,plan){
 const numbers=new Set([...plan.numbers,...Object.values(st.opponentTeam?.players||{}).map(player=>player.number).filter(Boolean)]);
 if(selected?.number)numbers.add(selected.number);
 const value=selected?.number?`#${selected.number}`:selected?.position?`P${selected.position}`:"";
 const numberOptions=[...numbers].sort((a,b)=>Number(a)-Number(b)).map(number=>`<option value="#${esc(number)}"${value===`#${number}`?" selected":""}>${esc(planReceiverLabel({number}))}</option>`).join("");
 const positionOptions=[1,2,3,4,5,6].map(position=>`<option value="P${position}"${value===`P${position}`?" selected":""}>P${position} (Regelplatz)</option>`).join("");
 return `<option value="">Spieler offen</option>${numberOptions?`<optgroup label="Gegnernummer">${numberOptions}</optgroup>`:""}<optgroup label="Regelplatz">${positionOptions}</optgroup>`;
}
const planZoneOptions=(selected,empty="Zone offen")=>`<option value="">${empty}</option>${Array.from({length:9},(_,index)=>`<option value="${index+1}"${selected===index+1?" selected":""}>Zone ${index+1} · ${ZONE_NAMES[index+1]}</option>`).join("")}`;
const planKindOptions=selected=>`<option value="">Art offen</option>${Object.entries(SERVE_KINDS).map(([key,label])=>`<option value="${key}"${selected===key?" selected":""}>${label}</option>`).join("")}`;
function planTargetCells(kind,key,target,plan){
 const label=kind==="rot"?`Gegner-R${key}`:evvServerLabel(key);
 return `<td><select data-plan="${kind}" data-plan-key="${esc(key)}" data-plan-field="receiver" aria-label="${esc(label)} · Annahmespieler">${planReceiverOptions(target?.receiver,plan)}</select></td>
  <td><select data-plan="${kind}" data-plan-key="${esc(key)}" data-plan-field="zone" aria-label="${esc(label)} · Zielzone">${planZoneOptions(target?.zone)}</select></td>
  <td><select data-plan="${kind}" data-plan-key="${esc(key)}" data-plan-field="kind" aria-label="${esc(label)} · Aufschlagart">${planKindOptions(target?.kind)}</select></td>`;
}
function targetPlanEditor(){
 const plan=targetPlan(),offer=planOffer();
 const servers=[...st.lineup,...roster.map(player=>player.id).filter(id=>!st.lineup.includes(id))]
  // Inaktive Kaderspieler nur, wenn sie aufgestellt sind oder schon eine Vorgabe haben.
  .filter(id=>byId(id)&&fieldEligible(id)&&!(st.liberoIds||[]).includes(id)&&(!byId(id).inactive||st.lineup.includes(id)||plan.servers?.[id]));
 const rotationRows=[1,2,3,4,5,6].map(rotation=>`<tr${st.started&&rotation===st.oppRot?' class="currentRow"':""}><th scope="row">Gegner-R${rotation}</th>${planTargetCells("rot",rotation,plan.rotations[rotation],plan)}</tr>`).join("");
 const serverRows=servers.map(id=>`<tr${st.started&&st.serving&&id===currentServerId()?' class="currentRow"':""}><th scope="row">${esc(evvServerLabel(id))}${st.lineup.includes(id)?"":' <small>Bank</small>'}</th>${planTargetCells("srv",id,plan.servers[id],plan)}</tr>`).join("");
 const general=attackTargetZone();
 const routeSelects=Object.entries(PLAN_ROUTE_LABELS).map(([route,label])=>`<label>Angriffsweg ${label}<select data-plan-route="${route}">${planZoneOptions(plan.attackZones[route]||null,`wie allgemein (Zone ${general})`)}</select></label>`).join("");
 const offerDate=offer?.savedAt?new Date(offer.savedAt).toLocaleDateString("de-DE"):"";
 return `<section id="targetPlanEditor" class="targetPlan" aria-labelledby="targetPlanTitle">
  <h2 id="targetPlanTitle">Plan · Soll-Vorgaben${st.started?"":" vor dem Spiel"}</h2>
  ${st.started?"":`<p class="small">Gegner: <b>${esc(planOpponentName())}</b>. Der Plan wird je Gegnername auf diesem Gerät gespeichert. <button type="button" id="planBackToSetup">Zurück zur Spieleinrichtung</button></p>`}
  ${offer?`<div class="planOffer" role="status"><p>Für ${esc(offer.name)} liegt ein Plan vom ${esc(offerDate)} vor.</p><button type="button" id="planAdopt" class="primary">Plan vom letzten Spiel übernehmen</button></div>`:""}
  <p class="small"><b>Vorrang:</b> Ein Ziel der Gegner-Rotation (Spieler oder Zone) gilt vor dem Standardziel des Aufschlägers. Die Aufschlagart der Rotation gilt vor der Art des Aufschlägers. Zonen im Raster 1–9 wie in der Erfassung (1–3 netznah, 7–9 grundliniennah).</p>
  <div class="planNumbers"><label>Gegnernummer für die Planung<input id="planNumberInput" type="text" inputmode="numeric" pattern="[0-9]{1,5}" placeholder="z. B. 26"></label><button type="button" id="planNumberAdd">Nummer hinzufügen</button>
   <p class="small">${plan.numbers.length?`Geplante Nummern: ${plan.numbers.map(number=>`#${esc(number)}`).join(", ")}`:"Noch keine Nummern eingetragen. Gegnerspieler aus der Aufstellung erscheinen automatisch."}</p></div>
  <h3>Aufschlagziel je Gegner-Rotation</h3>
  <div class="tableScroll"><table class="statsTable planTable" data-plan-table="rotation"><thead><tr><th>Rotation</th><th>Annahmespieler</th><th>Zielzone</th><th>Aufschlagart</th></tr></thead><tbody>${rotationRows}</tbody></table></div>
  <h3>Plan je EVV-Aufschläger <small>(Standard, wenn die Rotation kein Ziel hat)</small></h3>
  <div class="tableScroll"><table class="statsTable planTable" data-plan-table="server"><thead><tr><th>Aufschläger</th><th>Standard-Spieler</th><th>Standard-Zone</th><th>Aufschlagart</th></tr></thead><tbody>${serverRows}</tbody></table></div>
  <h3>Unser Angriff · Zielzone je Weg</h3>
  <div class="planRoutes">${st.started?"":attackTargetSelect()}${routeSelects}</div>
  <p class="small" role="status" id="targetPlanStatus"></p>
 </section>`;
}
function bindTargetPlanEditor(){
 const status=text=>{const element=$("targetPlanStatus");if(element)element.textContent=text};
 document.querySelectorAll("[data-plan]").forEach(select=>select.onchange=()=>{
  const {plan:kind,planKey:key,planField:field}=select.dataset;
  updateTargetPlan(plan=>{
   const group=kind==="rot"?plan.rotations:plan.servers;
   const target={receiver:null,zone:null,kind:null,...(group[key]||{})};
   target[field]=field==="zone"?(Number(select.value)||null):field==="receiver"?(select.value||null):(select.value||null);
   group[key]=target;
  });
  status("Plan gespeichert.");renderLiveContext();
 });
 document.querySelectorAll("[data-plan-route]").forEach(select=>select.onchange=()=>{
  updateTargetPlan(plan=>{plan.attackZones[select.dataset.planRoute]=Number(select.value)||null});
  status("Plan gespeichert.");
 });
 const add=$("planNumberAdd");
 if(add)add.onclick=()=>{
  const value=String($("planNumberInput").value||"").replace(/^#/,"").trim();
  if(!/^\d{1,5}$/.test(value)||Number(value)===0)return toast("Gültige Gegnernummer eingeben");
  updateTargetPlan(plan=>{plan.numbers.push(String(Number(value)))});
  matchplanView();$("planNumberInput")?.focus();
 };
 if($("planAdopt"))$("planAdopt").onclick=()=>{if(adoptPlanOffer())matchplanView()};
 if($("planBackToSetup"))$("planBackToSetup").onclick=()=>{tab="rally";render(false);$("setup")?.scrollIntoView?.()};
}
// Soll/Ist: Aufschläge auf das geplante Ziel und Angriffe in die geplante Zielzone.
function planComplianceReport(rallies,{scopeLabel=""}={}){
 const scouting=globalThis.EVV_SCOUTING;
 if(!scouting?.servePlanCompliance)return "";
 const title=`Matchplan · Soll/Ist${scopeLabel?` · ${esc(scopeLabel)}`:""}`;
 if(planApi()?.targetPlanIsEmpty(st.targetPlan))return `<h2>${title}</h2><p>Noch kein Plan festgelegt. Unter <b>Matchplan → Plan · Soll-Vorgaben</b> Aufschlagziele und Angriffszonen eintragen.</p>`;
 const serve=scouting.servePlanCompliance(rallies,{resolve:target=>resolvePlan(target.opponentRotation,target.serverId),numberOf:planNumberOf});
 const attack=scouting.attackPlanCompliance(rallies,{targetZone:attackTargetZone(),routeZones:targetPlan().attackZones});
 const result=r=>`Druck ${ratioText(r.pressure,r.rated)} · Breakpoint ${ratioText(r.breakpoints,r.decided)}`;
 const cells=row=>{
  const known=row.hit+row.miss;
  return `<td>${row.planned}/${row.serves}</td><td>${ratioText(row.hit,known)}${row.unknown?` <small>${row.unknown} ohne Angabe</small>`:""}</td><td>${row.errors}</td><td>${row.hit?result(row.hitResult):"–"}</td><td>${row.miss?result(row.missResult):"–"}</td><td>${row.kind.planned?`${row.kind.hit}/${row.kind.known}${row.kind.planned>row.kind.known?` <small>${row.kind.planned-row.kind.known} offen</small>`:""}`:"–"}</td>`;
 };
 const plan=targetPlan();
 const head=`<th>Mit Plan / Aufschläge</th><th>Aufs Ziel</th><th>Fehler</th><th>Ergebnis bei Treffer</th><th>Ergebnis bei Abweichung</th><th>Art wie geplant</th>`;
 const rotationRows=serve.rotations.filter(row=>row.serves||plan.rotations[row.rotation]).map(row=>`<tr${st.started&&row.rotation===st.oppRot?' class="currentRow"':""}><th scope="row">Gegner-R${row.rotation}${sampleMark(row.planned)}<br><small>${esc(planTargetText(plan.rotations[row.rotation])||"Ziel aus Aufschläger-Standard")}</small></th>${cells(row)}</tr>`).join("");
 const serverRows=serve.servers.map(row=>`<tr><th scope="row">${esc(evvServerLabel(row.playerId))}${sampleMark(row.planned)}<br><small>${esc(planTargetText(plan.servers[row.playerId])||"kein Standard")}</small></th>${cells(row)}</tr>`).join("");
 const known=serve.hit+serve.miss;
 const gaps=[serve.unplanned?`${serve.unplanned} Aufschläge ohne Planziel`:"",serve.unknown?`${serve.unknown} ohne Empfänger bzw. Zone`:"",serve.unknownRotation?`${serve.unknownRotation} ohne Gegner-Rotation`:""].filter(Boolean).join(" · ");
 const routeRows=attack.routes.map(row=>`<tr><th scope="row">${esc(ATTACK_ROUTE_NAMES[row.route]||row.route)} → Zone ${row.zone}${row.planned?"":' <small>allgemein</small>'}${sampleMark(row.withZone)}</th><td>${row.total}</td><td>${ratioText(row.hit,row.withZone)}</td><td>${row.kill}</td><td>${row.pressure}</td><td>${row.easy}</td><td>${row.missKill}</td></tr>`).join("");
 return `<h2>${title}</h2>
 <p class="small">Aufs Ziel = Aufschlag auf den geplanten Annahmespieler (wenn erfasst), sonst in die geplante Zone. Nenner ohne Aufschläge ohne Angabe und ohne Fehler. Druck = Ass oder A0/A1. Ausgewertet mit dem aktuell gespeicherten Plan. ·n = kleine Stichprobe unter ${smallSampleLimit()}.</p>
 <div class="statCards"><div class="statCard" data-plan-card="serve"><span>Aufschlag aufs Ziel</span><b>${pct(serve.hit,known)}</b><small>${serve.hit}/${known} · ${serve.planned} mit Plan</small></div><div class="statCard"><span>Druck bei Treffer</span><b>${pct(serve.hitResult.pressure,serve.hitResult.rated)}</b><small>${serve.hitResult.pressure}/${serve.hitResult.rated} · Abweichung ${serve.missResult.pressure}/${serve.missResult.rated}</small></div><div class="statCard"><span>Breakpoint bei Treffer</span><b>${pct(serve.hitResult.breakpoints,serve.hitResult.decided)}</b><small>${serve.hitResult.breakpoints}/${serve.hitResult.decided} · Abweichung ${serve.missResult.breakpoints}/${serve.missResult.decided}</small></div><div class="statCard" data-plan-card="attack"><span>Angriff in Zielzone</span><b>${pct(attack.hit,attack.withZone)}</b><small>${attack.hit}/${attack.withZone} mit Zone · ${attack.kill} Kill${attack.kill===1?"":"s"}</small></div></div>
 ${rotationRows?`<h3>Aufschlag je Gegner-Rotation</h3><div class="tableScroll"><table class="statsTable planTable" data-compliance-table="rotation"><thead><tr><th>Gegner</th>${head}</tr></thead><tbody>${rotationRows}</tbody></table></div>`:""}
 ${serverRows?`<h3>Aufschlag je EVV-Aufschläger</h3><div class="tableScroll"><table class="statsTable planTable" data-compliance-table="server"><thead><tr><th>Aufschläger</th>${head}</tr></thead><tbody>${serverRows}</tbody></table></div>`:'<p class="small">Noch keine EVV-Aufschläge erfasst.</p>'}
 ${gaps?`<p class="small" data-plan-gaps>Fehlende Angaben: ${gaps}.</p>`:""}
 <h3>Angriff · geplante Zielzone</h3>${attack.total?`<div class="tableScroll"><table class="statsTable planTable" data-compliance-table="attack"><thead><tr><th>Weg → Zielzone</th><th>Angriffe</th><th>In Zielzone</th><th>Kills dort</th><th>Druck dort</th><th>Zu einfach dort</th><th>Kills anderswo</th></tr></thead><tbody>${routeRows}</tbody></table></div><p class="small">${attack.missingZone} von ${attack.total} Angriffen ohne Zone.</p>`:'<p class="small">Noch keine EVV-Angriffe mit Ergebnis erfasst.</p>'}`;
}
// dev.12: Einheitliche Schwelle für „kleine Stichprobe“ aus scouting-analysis.js
function smallSampleLimit(){return globalThis.EVV_SCOUTING?.SMALL_SAMPLE||5}
function sampleMark(n){return n>0&&n<smallSampleLimit()?' <small class="smallSample" title="kleine Stichprobe">·n</small>':""}
function ratioText(a,n){return n?`${a}/${n} · ${pct(a,n)}`:"–"}
function receivePlanFor(rallies,set=null){return globalThis.EVV_SCOUTING?.receivePlan?.(rallies,{set})||null}
function evvReceiverLabel(row){
 const label=receptionPerson("EVV",row.playerId,row.player).label;
 return (st.liberoIds||[]).includes(row.playerId)?`${label} (L)`:label;
}
function opponentServerLabel(row){
 const label=receptionPerson("Gegner",row.playerId,row.number?`#${row.number}`:null).label;
 return label==="offen"?"Aufschläger ohne Nummer":label;
}
// Hinweise in Worten zur Annahmematrix
function receivePlanNotes(plan,marks=null,set=null){
 const notes=[];
 const g=plan.good;
 if(g.total){
  const lost=g.total-g.won;
  const main=[["counterLost","Verluste meist im Gegenangriff nach gehaltenem Erstangriff"],["firstError","Verluste meist durch Fehler oder Block im Erstangriff"],["otherLost","Verluste meist vor dem Erstangriff"]]
   .map(([key,text])=>[g[key],text]).sort((a,b)=>b[0]-a[0])[0];
  const why=lost&&main[0]*2>=lost?` – ${main[1]} (${main[0]}/${lost})`:lost?` – Verluste verteilt: Erstangriff ${g.firstError}, Gegenangriff ${g.counterLost}, vor dem Angriff ${g.otherLost}`:"";
  notes.push(`<li data-receive-note="good"><b>Sideout nach A3/A2: ${g.won}/${g.total}</b>${why}. Direkt im Erstangriff gepunktet: ${g.firstPoint}/${g.total}.${sampleMark(g.total)}</li>`);
  const routeNames={IV:"Außen IV",III:"Mitte III",II:"Über II",Hinterfeld:"Hinterfeld"};
  if(g.routes.length){
   const weak=g.routes.filter(route=>route.attempts>=3).sort((a,b)=>a.points/a.attempts-b.points/b.attempts||b.attempts-a.attempts)[0];
   notes.push(`<li data-receive-note="route"><b>Erstangriff nach A3/A2</b> · ${g.routes.map(route=>`${routeNames[route.route]||route.route} ${route.points}/${route.attempts}${sampleMark(route.attempts)}`).join(" · ")}${weak&&weak.points/weak.attempts<.34?` – ${routeNames[weak.route]} schwächster Weg (${weak.points} Punkt${weak.points===1?"":"e"} aus ${weak.attempts})`:""}.</li>`);
  }
 }
 const liberos=(st.liberoIds||[]).filter(id=>plan.receivers.some(receiver=>receiver.playerId===id));
 for(const id of liberos.length?liberos:(st.liberoIds||[]).slice(0,1)){
  const row=plan.receivers.find(receiver=>receiver.playerId===id);
  const name=receptionPerson("EVV",id,id).label;
  if(row)notes.push(`<li data-receive-note="libero"><b>Annahmeanteil Libero ${esc(name)}: ${row.count}/${plan.rated}</b> · A3 ${row.qualities.A3}, A2 ${row.qualities.A2}, A1 ${row.qualities.A1}, A0 ${row.qualities.A0} · Sideout ${row.won}/${row.total}${row.qualities.A3+row.qualities.A2===row.count&&row.count/plan.rated<.25?" – sicher, aber selten in der Annahme":""}.</li>`);
  else if(plan.rated)notes.push(`<li data-receive-note="libero"><b>Libero ${esc(name)}: keine erfasste Annahme</b> von ${plan.rated}.</li>`);
 }
 const weakReceiver=plan.receivers.filter(row=>row.rated>=2&&row.pressure>0).sort((a,b)=>b.pressure/b.rated-a.pressure/a.rated||b.rated-a.rated)[0];
 if(weakReceiver)notes.push(`<li data-receive-note="receiver"><b>${esc(evvReceiverLabel(weakReceiver))}: A0/A1 ${weakReceiver.pressure}/${weakReceiver.rated}</b> · Sideout ${weakReceiver.won}/${weakReceiver.total} – schwächster Annahmespieler, Riegel und Laufwege prüfen.${sampleMark(weakReceiver.rated)}</li>`);
 if(plan.weakest)notes.push(`<li data-receive-note="rotation"><b>Schwächste K1-Rotation: EVV-R${plan.weakest.rotation} · Sideout ${plan.weakest.won}/${plan.weakest.total}</b>${plan.weakest.good.total?` · nach A3/A2 ${plan.weakest.good.won}/${plan.weakest.good.total}`:""}.${sampleMark(plan.weakest.total)}</li>`);
 const landing=marks&&globalThis.EVV_SCOUTING?.killZones?.(marks,{set});
 const top=landing?.zones[0];
 if(top&&top.count>=2)notes.push(`<li data-receive-note="landing"><b>Gegner-Angriffspunkte landen meist in Zone ${top.zone} (${ZONE_NAMES[top.zone]}): ${top.count}/${landing.total}</b> – Abwehr dort absichern.${sampleMark(landing.total)}</li>`);
 return notes.length?`<ul class="receivePlanNotes">${notes.join("")}</ul>`:"";
}
function receivePlanReport(rallies,{set=null,title="Unsere Annahme · K1 je Rotation",print=false,marks=null}={}){
 const plan=receivePlanFor(rallies,set);
 if(!plan)return "";
 if(!plan.total)return `<h2>${title}</h2><p>Noch keine K1-Ballwechsel mit Ausgang erfasst.</p>`;
 const q=row=>`${row.qualities.A3} · ${row.qualities.A2} · ${row.qualities.A1} · ${row.qualities.A0}`;
 const current=st.started&&!st.matchEnded&&!st.setEnded&&(set==null||set===st.set)?st.rot:null;
 const rotations=plan.rotations.map(row=>row.total?`<tr${row.rotation===current&&!print?' class="currentRow"':""}><th scope="row">R${row.rotation}${sampleMark(row.total)}</th><td>${ratioText(row.won,row.total)}</td><td>${q(row)}</td><td>${ratioText(row.good.won,row.good.total)}</td><td>${row.good.firstPoint} · ${row.good.firstError} · ${row.good.counterLost}</td><td>${ratioText(row.pressure,row.rated)}</td></tr>`:
  `<tr><th scope="row">R${row.rotation}</th><td colspan="5" class="small">Noch kein K1-Ballwechsel in dieser Rotation</td></tr>`).join("");
 const players=plan.receivers.map(row=>`<tr><th scope="row">${esc(evvReceiverLabel(row))}${sampleMark(row.count)}</th><td>${row.share.count}/${row.share.total} · ${pct(row.share.count,row.share.total)}</td><td>${q(row)}</td><td>${ratioText(row.won,row.total)}</td><td>${ratioText(row.good.won,row.good.total)}</td></tr>`).join("");
 const best=list=>list.find(item=>item.rated>=2&&item.pressure>0);
 const servers=plan.servers.map(row=>{
  const kind=best(row.kinds),zone=best(row.zones);
  return `<tr><th scope="row">${esc(opponentServerLabel(row))}${sampleMark(row.total)}</th><td>${row.total}${row.serveErrors?` <small>(${row.serveErrors} F)</small>`:""}</td><td>${ratioText(row.pressure,row.rated)}</td><td>${kind?`${esc(SERVE_KINDS[kind.value]||kind.value)} ${kind.pressure}/${kind.rated}`:"–"}</td><td>${zone?`Zone ${zone.value} ${zone.pressure}/${zone.rated}`:"–"}</td></tr>`;
 }).join("");
 const gaps=[plan.unrated?`${plan.unrated} ohne bewertete Annahme`:"",plan.unknownRotation?`${plan.unknownRotation} ohne EVV-Rotation`:"",plan.unknownServer?`${plan.unknownServer}/${plan.total} ohne erfassten Gegner-Aufschläger`:""].filter(Boolean).join(" · ");
 return `<h2>${title}</h2><p class="small">Sideout = EVV gewinnt den Ballwechsel nach Gegneraufschlag. Druck gegen uns = Gegner-Ass oder unsere Annahme A0/A1. ·n = kleine Stichprobe unter ${plan.minSample}.</p>
 <div class="statCards"><div class="statCard"><span>Sideout</span><b>${pct(plan.won,plan.total)}</b><small>${plan.won}/${plan.total}</small></div><div class="statCard"><span>Sideout nach A3/A2</span><b>${pct(plan.good.won,plan.good.total)}</b><small>${plan.good.won}/${plan.good.total}</small></div><div class="statCard"><span>Druck gegen uns</span><b>${pct(plan.pressure,plan.rated)}</b><small>${plan.pressure}/${plan.rated}</small></div><div class="statCard"><span>Gegner-Aufschlagfehler</span><b>${pct(plan.serveErrors,plan.total)}</b><small>${plan.serveErrors}/${plan.total}</small></div></div>
 ${receivePlanNotes(plan,marks,set)}
 <div class="tableScroll"><table class="statsTable receivePlanTable" data-receive-table="rotation"><thead><tr><th>EVV</th><th>Sideout</th><th>A3 · A2 · A1 · A0</th><th>Sideout nach A3/A2</th><th>Erstangriff Punkt · Fehler · Verlust im Gegenangriff</th><th>Druck gegen uns</th></tr></thead><tbody>${rotations}</tbody></table></div>
 <h3>Annahmeverteilung je Spieler</h3><div class="tableScroll"><table class="statsTable receivePlanTable" data-receive-table="player"><thead><tr><th>Spieler</th><th>Anteil</th><th>A3 · A2 · A1 · A0</th><th>Sideout</th><th>Sideout nach A3/A2</th></tr></thead><tbody>${players||'<tr><td colspan="5" class="small">Keine bewerteten Annahmen</td></tr>'}</tbody></table></div>
 <h3>Gegner-Aufschläger · Druck gegen uns</h3>${servers?`<div class="tableScroll"><table class="statsTable receivePlanTable" data-receive-table="server"><thead><tr><th>Aufschläger</th><th>Aufschläge</th><th>Druck</th><th>Art mit Druck</th><th>Zone mit Druck</th></tr></thead><tbody>${servers}</tbody></table></div>`:"<p class=\"small\">Keine Gegner-Aufschläger mit Nummer oder Spieler erfasst.</p>"}
 ${gaps?`<p class="small">Fehlende Angaben: ${gaps}.</p>`:""}`;
}
// Satzvergleich über alle erfassten Sätze (rally.set)
function setComparisonReport(rallies){
 const comparison=globalThis.EVV_SCOUTING?.setComparison?.(rallies);
 if(!comparison)return "";
 const title="Satzvergleich";
 if(!comparison.sets.length)return `<h2>${title}</h2><p>Noch keine Ballwechsel mit Satznummer erfasst.</p>`;
 const results=new Map([...st.sets.map(set=>[set.set,`${set.e}:${set.o}`]),[st.set,`${st.e}:${st.o}`]]);
 const firstSet=unscoutedFirstSet();
 const cell=value=>`${ratioText(value.count,value.total)}${sampleMark(value.total)}`;
 const line=(label,row,score)=>`<tr><th scope="row">${label}</th><td>${score||"–"}</td><td>${cell(row.sideout)}</td><td>${cell(row.breakpoint)}</td><td>${cell(row.pressure)}</td><td>${cell(row.pressureAgainst)}</td><td>${row.errors.count}/${row.errors.total}</td><td>${row.errors.opponent}</td></tr>`;
 const rows=comparison.sets.map(row=>line(`Satz ${row.set}`,row,results.get(row.set))).join("")+(comparison.sets.length>1?line("Alle Sätze",comparison.total,""):"");
 const head=comparison.sets.map(row=>`<th>Satz ${row.set}<br><small>Sideout · Breakpoint</small></th>`).join("");
 const rotations=[1,2,3,4,5,6].map(rotation=>`<tr><th scope="row">R${rotation}</th>${comparison.sets.map(row=>{
  const r=row.rotations[rotation-1];
  return `<td>${r.sideout.total?`${r.sideout.count}/${r.sideout.total}`:"–"} · ${r.breakpoint.total?`${r.breakpoint.count}/${r.breakpoint.total}`:"–"}</td>`;
 }).join("")}</tr>`).join("");
 const only=comparison.sets.length===1?`<p class="small">Bisher nur Satz ${comparison.sets[0].set} erfasst${firstSet?.status==="nur Ergebnis"?` · Satz 1 ${firstSet.e}:${firstSet.o} nur als Endstand`:""}. Der Vergleich füllt sich mit jedem weiteren Satz.</p>`:"";
 return `<h2>${title}</h2><p class="small">Druck = Ass oder Annahme A0/A1 je bewertetem Aufschlag. Fehlerpunkte EVV = eigene Fehler (Aufschlag, Angriff, Abwehr ohne gegnerischen Angriffspunkt, Eigenfehler) je verlorenem Ballwechsel. Eine A0-Annahme zählt als Gegner-Ass, nicht als Eigenfehler.</p>${only}
 <div class="tableScroll"><table class="statsTable setComparisonTable" data-compare-table="sets"><thead><tr><th>Satz</th><th>Ergebnis</th><th>Sideout</th><th>Breakpoint</th><th>Druck unser Aufschlag</th><th>Druck gegen uns</th><th>Fehlerpunkte EVV</th><th>Gegnerfehler</th></tr></thead><tbody>${rows}</tbody></table></div>
 <h3>Je EVV-Rotation</h3><div class="tableScroll"><table class="statsTable setComparisonTable" data-compare-table="rotation"><thead><tr><th>EVV</th>${head}</tr></thead><tbody>${rotations}</tbody></table></div>`;
}
// ---------- dev.12: Abwehr nach Position und Angriffsplatzierung ----------
const ATTACK_ROUTE_NAMES={IV:"IV",III:"III",II:"II",PIPE:"Pipe",I:"I",offen:"Weg offen"};
function evvPlayerLabel(id){return id?receptionPerson("EVV",id,id).label:"Spieler offen"}
function placementCounts(row){
 return [row.kill?`${row.kill} Kill${row.kill===1?"":"s"}`:"",row.blockOut?`${row.blockOut} Block-out`:"",row.pressure?`${row.pressure} Druck (D1/D0)`:"",
  row.easy?`${row.easy} zu einfach (D3/D2)`:"",row.error?`${row.error} Fehler`:"",row.blocked?`${row.blocked} geblockt`:"",row.open?`${row.open} ohne Abwehrnote`:""].filter(Boolean).join(", ")||"keine Angaben";
}
function opponentDefenderLabel(position){
 const hit=st.started?opponentDefenderAt(position):null;
 if(!hit)return "";
 const player=hit.player,role=player.role&&player.role!=="?"?player.role:"";
 return [player.number?`#${player.number}`:"",role].filter(Boolean).join(" ");
}
// Zielzone des Angriffs im 9er-Raster (Standard 5 = Mitte), im Matchplan einstellbar.
function attackTargetZone(){const zone=Number(st.attackTargetZone);return Number.isInteger(zone)&&zone>=1&&zone<=9?zone:5}
function attackPlacementFor(rallies){return globalThis.EVV_SCOUTING?.attackPlacement?.(rallies,{targetZone:attackTargetZone()})||null}
// Zeile für Matchplan und Auszeit: Treffen wir die Zielzone?
function attackTargetLine(rallies,{label="laufender Satz"}={}){
 const plan=attackPlacementFor(rallies);
 if(!plan)return "";
 const t=plan.target,who=opponentDefenderLabel(t.position);
 const kills=t.kill+t.blockOut;
 const result=t.count?` · dort ${[kills?`${kills} Kill${kills===1?"":"s"}`:"",t.pressure?`${t.pressure} Druck`:"",t.easy?`${t.easy} zu einfach`:""].filter(Boolean).join(", ")||"ohne Ergebnis"}`:"";
 const text=t.total?`${t.count}/${t.total} Angriffe mit Zone dorthin${result}`:"noch keine Angriffe mit Zone erfasst";
 return `<b>Angriff Ziel Zone ${t.zone} (${ZONE_NAMES[t.zone]})</b>${who?` · zuständig Position ${t.position}: ${esc(who)}`:""} · ${text}${sampleMark(t.total)} · ${label}`;
}
// Startsechs je Satz (Satzarchiv und laufender Satz) für die Ableitung alter Regelplätze.
function evvSetStarts(){
 const starts={};
 for(const set of st.sets||[]){
  const team=set.teams?.EVV;
  if(team?.start&&set.start?.roles)starts[set.set]={lineup:team.start,rotation:team.startRotation,roles:set.start.roles};
 }
 if(st.setStart?.lineup&&st.setStart?.roles)starts[st.set]={lineup:st.setStart.lineup,rotation:st.setStart.rot,roles:st.setStart.roles};
 return starts;
}
function defenseByPositionFor(rallies){return globalThis.EVV_SCOUTING?.defenseByPosition?.(rallies,{starts:evvSetStarts()})||null}
function defenseWeakLine(rallies,{label="laufender Satz"}={}){
 const weak=defenseByPositionFor(rallies)?.weakest;
 if(!weak)return "";
 const players=weak.players.map(row=>nm(row.player)).slice(0,2).join(", ");
 return `<b>Abwehr auf Position ${weak.position} schwach</b> · ${weak.good}/${weak.rated} D3/D2${players?` · ${esc(players)}`:""}${sampleMark(weak.rated)} · ${label}`;
}
function attackTargetSelect(){
 const current=attackTargetZone();
 return `<label class="attackTargetSetting">Angriffs-Zielzone (Raster 1–9)<select id="attackTargetZone">${Array.from({length:9},(_,index)=>`<option value="${index+1}"${index+1===current?" selected":""}>Zone ${index+1} · ${ZONE_NAMES[index+1]}</option>`).join("")}</select></label>`;
}
function attackPlacementReport(rallies,{title="Unser Angriff · Platzierung"}={}){
 const plan=attackPlacementFor(rallies);
 if(!plan)return "";
 if(!plan.total)return `<h2>${title}</h2><p>Noch keine EVV-Angriffe mit Ergebnis erfasst.</p>`;
 const sentences=plan.players.flatMap(player=>player.routes.filter(route=>route.total>=2).map(route=>
  `<li data-placement-player="${esc(player.key||"")}"><b>${esc(evvPlayerLabel(player.key))} ${esc(ATTACK_ROUTE_NAMES[route.key]||route.key)}:</b> ${placementCounts(route)} · ${route.total} Angriffe${sampleMark(route.total)}</li>`)).join("");
 const head=`<th>Angriffe</th><th>Kill</th><th>Block-out</th><th>Druck D1/D0</th><th>Zu einfach D3/D2</th><th>Fehler</th><th>Geblockt</th>`;
 const cells=row=>`<td>${row.total}</td><td>${row.kill}</td><td>${row.blockOut}</td><td>${row.pressure}</td><td>${row.easy}${row.held?` <small>von ${row.held} gehaltenen</small>`:""}</td><td>${row.error}</td><td>${row.blocked}</td>`;
 const routeRows=plan.routes.map(row=>`<tr><th scope="row">${esc(ATTACK_ROUTE_NAMES[row.key]||row.key)}${sampleMark(row.total)}</th>${cells(row)}</tr>`).join("");
 const sourceNames={A3:"nach A3",A2:"nach A2",A1:"nach A1",A0:"nach A0",K3:"Gegenangriff (K3)",offen:"Herkunft offen"};
 const sourceRows=plan.sources.map(row=>`<tr><th scope="row">${sourceNames[row.key]||row.key}${sampleMark(row.total)}</th>${cells(row)}</tr>`).join("");
 const t=plan.target;
 const zoneRows=plan.zones.map(row=>`<tr${row.key===t.zone?' class="currentRow"':""}><th scope="row">Zone ${row.key} <small>${ZONE_NAMES[row.key]} · Position ${row.position}</small>${sampleMark(row.total)}</th>${cells(row)}</tr>`).join("");
 const positionRows=plan.positions.map(row=>{const who=opponentDefenderLabel(row.key);return `<tr><th scope="row">Position ${row.key}${who?` <small>jetzt ${esc(who)}</small>`:""}${sampleMark(row.total)}</th>${cells(row)}</tr>`}).join("");
 const opponentRows=[...plan.opponents.map(row=>({...row,label:row.key})),...plan.opponentRoles.map(row=>({...row,label:`Rolle ${row.key}`}))]
  .map(row=>`<tr><th scope="row">${esc(row.label)}${sampleMark(row.total)}</th>${cells(row)}</tr>`).join("");
 const killZones=plan.killZones.map(route=>`<li><b>${esc(ATTACK_ROUTE_NAMES[route.route]||route.route)}</b> · ${route.zones.map(zone=>`Zone ${zone.zone} ${zone.count}`).join(" · ")}</li>`).join("");
 const kills=t.kill+t.blockOut;
 return `<h2>${title}</h2><p class="small">Zu einfach = Angriff gehalten und Gegnerabwehr D3/D2 (Gegner baut sauber auf). Druck = Gegnerabwehr D1/D0. Rasterzonen 1–9 im Gegnerfeld mit Netz oben (1–3 netznah, 7–9 grundliniennah). Positionen I–VI aus Sicht des Gegners (V hinten links, VI hinten Mitte, I hinten rechts); Zone 5 (Mitte) wird Position VI zugeordnet. Zone bei Kills aus dem Landepunkt, bei gehaltenen Angriffen aus der optionalen Zonenwahl.</p>
 <div class="statCards"><div class="statCard"><span>Kill-Quote</span><b>${pct(plan.kill+plan.blockOut,plan.total)}</b><small>${plan.kill+plan.blockOut}/${plan.total}</small></div><div class="statCard"><span>Zu einfach gespielt</span><b>${pct(plan.easy,plan.held)}</b><small>${plan.easy}/${plan.held} gehaltene</small></div><div class="statCard"><span>Fehler + geblockt</span><b>${pct(plan.error+plan.blocked,plan.total)}</b><small>${plan.error+plan.blocked}/${plan.total}</small></div><div class="statCard" data-target-zone="${t.zone}"><span>Ziel Zone ${t.zone} (${ZONE_NAMES[t.zone]})</span><b>${pct(t.count,t.total)}</b><small>${t.count}/${t.total} mit Zone · ${kills} Kill${kills===1?"":"s"} · ${t.pressure} Druck · ${t.easy} zu einfach</small></div></div>
 ${sentences?`<ul class="receivePlanNotes placementNotes">${sentences}</ul>`:""}
 <h3>Je Angriffsweg</h3><div class="tableScroll"><table class="statsTable placementTable" data-placement-table="route"><thead><tr><th>Weg</th>${head}</tr></thead><tbody>${routeRows}</tbody></table></div>
 <h3>Je Zuspiel nach Annahmequalität</h3><div class="tableScroll"><table class="statsTable placementTable" data-placement-table="source"><thead><tr><th>Herkunft</th>${head}</tr></thead><tbody>${sourceRows}</tbody></table></div>
 <h3>Je Rasterzone 1–9 <small>(Zielzone ${t.zone} hervorgehoben · im Matchplan einstellbar)</small></h3>${zoneRows?`<div class="tableScroll"><table class="statsTable placementTable" data-placement-table="zone"><thead><tr><th>Rasterzone</th>${head}</tr></thead><tbody>${zoneRows}</tbody></table></div>`:'<p class="small">Noch keine Angriffe mit Zone.</p>'}
 <h3>Je Gegner-Abwehrposition I–VI</h3>${positionRows?`<div class="tableScroll"><table class="statsTable placementTable" data-placement-table="position"><thead><tr><th>Gegnerposition</th>${head}</tr></thead><tbody>${positionRows}</tbody></table></div>`:'<p class="small">Noch keine platzierten Angriffe.</p>'}
 ${opponentRows?`<h3>Je Gegnerspieler und Rolle in der Abwehr</h3><div class="tableScroll"><table class="statsTable placementTable" data-placement-table="opponent"><thead><tr><th>Gegner</th>${head}</tr></thead><tbody>${opponentRows}</tbody></table></div>`:""}
 ${killZones?`<h3>Kills nach Landezone je Angriffsweg</h3><ul class="small">${killZones}</ul>`:""}
 <p class="small">${plan.total-plan.placed} von ${plan.total} Angriffen ohne Zone.</p>`;
}
function defensePositionReport(rallies,{title="Abwehr und Annahme nach Position"}={}){
 const plan=defenseByPositionFor(rallies);
 if(!plan)return "";
 if(!plan.defense.count&&!plan.reception.count)return `<h2>${title}</h2><p>Noch keine EVV-Abwehr- oder Annahmekontakte erfasst.</p>`;
 const q=(row,list)=>list.map(name=>row.qualities[name]).join(" · ");
 const table=(part,qualities,kind)=>part.positions.map(row=>row.players.map((player,index)=>`<tr>${index===0?`<th scope="row" rowspan="${row.players.length}">Position ${row.position}${sampleMark(row.rated)}<br><small>${row.good}/${row.rated} ${kind==="Defense"?"D3/D2":"A3/A2"}</small></th>`:""}<td>${esc(evvPlayerLabel(player.player))}${player.role?` <small>${esc(player.role)}</small>`:""}</td><td>${player.count}</td><td>${q(player,qualities)}</td><td>${ratioText(player.won,player.decided)}</td>${kind==="Defense"?`<td>${index===0?row.routes.map(route=>`${esc(ATTACK_ROUTE_NAMES[route.route]||route.route)} ${route.good}/${route.rated}`).join(" · "):""}</td>`:""}</tr>`).join("")).join("");
 const rotations=plan.rotations.filter(row=>row.positions.length).map(row=>`<tr><th scope="row">R${row.rotation}</th>${["V","VI","I","IV","III","II"].map(position=>`<td>${esc((row.positions.find(entry=>entry.position===position)?.players||[]).map(nm).join(", "))||"–"}</td>`).join("")}</tr>`).join("");
 const weak=plan.weakest;
 const routeLoad=plan.defense.positions.flatMap(row=>row.routes.filter(route=>route.route!=="offen").map(route=>({position:row.position,...route}))).sort((a,b)=>b.count-a.count)[0];
 const assumed=plan.defense.assumed+plan.reception.assumed;
 const notes=[weak?`<li data-defense-note="weak"><b>Abwehr auf Position ${weak.position} schwach: ${weak.good}/${weak.rated} D3/D2</b> · ${weak.players.map(row=>`${esc(nm(row.player))} ${row.good}/${row.rated}`).join(", ")}${sampleMark(weak.rated)}</li>`:"",
  routeLoad?`<li data-defense-note="route"><b>Meist belastet: Position ${routeLoad.position} gegen Angriffsweg ${esc(ATTACK_ROUTE_NAMES[routeLoad.route]||routeLoad.route)}</b> · ${routeLoad.count} Kontakte, ${routeLoad.good}/${routeLoad.rated} D3/D2</li>`:"",
  assumed?`<li data-defense-note="assumed">${assumed} Kontakte ohne gespeicherten Regelplatz: Position aus Startsechs, App-Rotation und Rolle abgeleitet (ältere Spielstände). Neue Rallyes speichern Regelplatz und Abwehrposition am Kontakt.</li>`:""].filter(Boolean).join("");
 const unknown=plan.defense.unknownPosition+plan.reception.unknownPosition;
 return `<h2>${title}</h2><p class="small">Feldpositionen I–VI aus EVV-Sicht: hinten V links, VI Mitte, I rechts · vorne IV, III, II. Zuordnung nach Rolle, änderbar unter <b>Mehr → Abwehrpositionen</b>.</p>
 ${notes?`<ul class="receivePlanNotes">${notes}</ul>`:""}
 <h3>Abwehr</h3>${plan.defense.count?`<div class="tableScroll"><table class="statsTable defensePositionTable" data-defense-table="defense"><thead><tr><th>Position</th><th>Spieler</th><th>Kontakte</th><th>D3 · D2 · D1 · D0</th><th>Rallye gewonnen</th><th>Gegen Angriffsweg (D3/D2)</th></tr></thead><tbody>${table(plan.defense,["D3","D2","D1","D0"],"Defense")}</tbody></table></div>`:'<p class="small">Keine Abwehrkontakte.</p>'}
 <h3>Annahme</h3>${plan.reception.count?`<div class="tableScroll"><table class="statsTable defensePositionTable" data-defense-table="reception"><thead><tr><th>Position</th><th>Spieler</th><th>Annahmen</th><th>A3 · A2 · A1 · A0</th><th>Rallye gewonnen</th></tr></thead><tbody>${table(plan.reception,["A3","A2","A1","A0"],"Reception")}</tbody></table></div>`:'<p class="small">Keine Annahmen.</p>'}
 ${rotations?`<h3>Wer stand wo? · je EVV-Rotation</h3><div class="tableScroll"><table class="statsTable defensePositionTable" data-defense-table="rotation"><thead><tr><th>Rotation</th><th>V</th><th>VI</th><th>I</th><th>IV</th><th>III</th><th>II</th></tr></thead><tbody>${rotations}</tbody></table></div>`:""}
 ${unknown?`<p class="small">${unknown} Kontakte: Position unbekannt (Regelplatz nicht ableitbar oder Rolle fehlt).</p>`:""}`;
}
// Auszeit: drei Zeilen, die sofort helfen
function timeoutQuickLines(opponentLeader){
 const plan=servePlanFor(st.rallies)?.rotations?.[st.oppRot-1];
 const rec=plan?.recommendation;
 const serveLine=rec?`<b>Aufschlagziel jetzt</b> · Gegner R${st.oppRot}: ${esc(servePlanCombo(rec))} · Druck ${rec.pressure}/${rec.rated}${sampleMark(rec.rated)}`:
  `<b>Aufschlagziel jetzt</b> · Gegner R${st.oppRot}: ${plan?.attempts?`${plan.attempts} Aufschläge, noch kein Muster`:"noch keine Daten"}`;
 const receive=receivePlanFor(st.rallies);
 const weak=receive?.weakest;
 const receiveLine=weak?`<b>Schwächste K1-Rotation</b> · EVV-R${weak.rotation}${weak.rotation===st.rot?" (jetzt)":""}: Sideout ${weak.won}/${weak.total}${weak.good.total?` · nach A3/A2 ${weak.good.won}/${weak.good.total}`:""}${sampleMark(weak.total)}`:
  `<b>Schwächste K1-Rotation</b> · noch keine K1-Ballwechsel`;
 const leaderLine=opponentLeader?`<b>Gegner-Topangreifer</b> · #${esc(opponentLeader.number)}${opponentLeader.position?` · P${opponentLeader.position}`:""}: ${opponentLeader.points}/${opponentLeader.attempts} Punkte${opponentLeader.route?` · meist ${esc(opponentLeader.route.name)} ${opponentLeader.route.points}/${opponentLeader.route.attempts}`:""}${opponentLeader.tied>1?" · Gleichstand":""}${sampleMark(opponentLeader.attempts)}`:
  `<b>Gegner-Topangreifer</b> · noch keine zugeordneten Angriffspunkte`;
 const landing=globalThis.EVV_SCOUTING?.killZones?.(st.marks,{set:st.set});
 const zone=landing?.zones[0];
 const landingText=zone&&zone.count>=2?` · Punkte landen meist in Zone ${zone.zone} (${ZONE_NAMES[zone.zone]}) ${zone.count}/${landing.total}`:"";
 return `<section id="timeoutQuick" class="timeoutQuick" aria-label="Sofort-Hinweise · laufender Satz ${st.set}"><p data-quick="plan">${planTimeoutLine()}</p><p data-quick="serve">${serveLine}</p><p data-quick="receive">${receiveLine}</p><p data-quick="attack">${leaderLine}${landingText}</p><p data-quick="target">${attackTargetLine(st.rallies)}</p>${defenseWeakLine(st.rallies)?`<p data-quick="defense">${defenseWeakLine(st.rallies)}</p>`:""}<p class="small">Laufender Satz ${st.set} · ·n = kleine Stichprobe unter ${smallSampleLimit()}</p></section>`;
}
// ---------------------------------------------------------------- Coaching-Tipps (dev.14)
// Logik in coaching.js. Live: eine Zeile zwischen den Ballwechseln · Auszeit: oben, höchstens 4 Zeilen · Satzpause.
let coachTips=(()=>{try{return localStorage.getItem("qs.coachTips")!=="0"}catch(error){return true}})();
let coachLiveState=null;
function coachContext(mode){return {mode,serving:st.serving,rot:st.rot,oppRot:st.oppRot,set:st.set}}
function coachTipList(mode,rallies=st.rallies){
 const api=globalThis.EVV_COACHING;
 if(!api||!coachTips)return [];
 const plan=mode==="setBreak"?null:resolvePlan(st.oppRot,nextEvvServerId());
 const planStats=plan?globalThis.EVV_SCOUTING?.serveTargetStats?.(allRallies(),plan,{numberOf:planNumberOf}):null;
 return api.buildTips({rallies,matchRallies:allRallies(),marks:st.marks,nameOf:nm,opponentNumberOf:planNumberOf,plan,planStats,context:coachContext(mode)});
}
function coachTipHtml(tip){return `<b>${esc(tip.title)}</b> · ${esc(tip.text)}${tip.small?sampleMark(tip.n):""}`}
function coachLiveLine(){
 if(!coachTips||!canRecordBetweenRallies())return "";
 const picked=globalThis.EVV_COACHING?.pickLive(coachTipList("live"),coachLiveState,coachContext("live"));
 if(!picked)return "";
 coachLiveState=picked.state;
 return picked.tip?`<p id="coachLiveTip" class="coachTip coachLive" data-tip-type="${esc(picked.tip.type)}" data-tip-key="${esc(picked.tip.key)}" role="status">${coachTipHtml(picked.tip)}</p>`:"";
}
function coachTipBlock(mode,{id,title}){
 if(!coachTips)return "";
 const tips=globalThis.EVV_COACHING?.topTips(coachTipList(mode),4)||[];
 const rows=tips.map(tip=>`<li data-tip-type="${esc(tip.type)}" data-tip-key="${esc(tip.key)}">${coachTipHtml(tip)}</li>`).join("");
 return `<section id="${id}" class="coachTips" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${rows?`<ol>${rows}</ol>`:'<p class="small">Noch keine Tipps: zu wenige erfasste Aktionen.</p>'}</section>`;
}
function bindCoachTipsToggle(){
 const more=$("extraActions");
 if(!more?.insertAdjacentHTML)return;
 more.insertAdjacentHTML("afterbegin",`<button id="coachTipsToggle" type="button" aria-pressed="${coachTips}">Coaching-Tipps: ${coachTips?"an":"aus"}</button>`);
 $("coachTipsToggle").onclick=()=>{
  coachTips=!coachTips;coachLiveState=null;
  try{localStorage.setItem("qs.coachTips",coachTips?"1":"0")}catch(error){}
  $("coachTipsToggle").textContent=`Coaching-Tipps: ${coachTips?"an":"aus"}`;
  $("coachTipsToggle").setAttribute("aria-pressed",String(coachTips));
  render(false);
  toast(coachTips?"Coaching-Tipps an":"Coaching-Tipps aus");
 };
}
// Analyse: Übergang (K3 nach Abwehr, Freeball), Mitte nach Pass-Qualität und Außenangriff nach Blocksituation.
function coachingReport(rallies,{title="Übergang, Mitte und Block"}={}){
 const api=globalThis.EVV_COACHING;
 if(!api)return "";
 const tr=api.transitionStats(rallies),mid=api.middleStats(rallies),blk=api.blockSituationStats(rallies);
 const line=(label,row)=>`<tr><th scope="row">${esc(label)}${sampleMark(row.attempts)}</th><td>${row.points}/${row.attempts}</td><td>${pct(row.points,row.attempts)}</td><td>${row.errors}</td></tr>`;
 const head=`<thead><tr><th></th><th>Direkte Punkte</th><th>Quote</th><th>Fehler/geblockt</th></tr></thead>`;
 // K3 wie „K3 · Gegenangriff nach Abwehr“ (summarize): Angriff nach dokumentierter EVV-Abwehr eines Gegnerangriffs.
 const k3=tr.K3,free=tr.free;
 const k3Rows=k3.attempts?`${line("K3 gesamt",k3)}${line("K3 in Breakpoint-Rallye (nach eigenem Aufschlag)",k3.breakpoint)}${line("K3 in Sideout-Rallye",k3.sideout)}${k3.phaseOpen.attempts?line("K3 · Rallye-Phase offen",k3.phaseOpen):""}${k3.players.map(row=>line(`K3 · ${evvPlayerLabel(row.player)}`,row)).join("")}${k3.routes.map(row=>line(`K3 · Weg ${ATTACK_ROUTE_NAMES[row.route]||row.route}`,row)).join("")}`:"";
 const freeRows=free.attempts?`${line("Freeball-Angriff gesamt",free)}${free.breakpoint.attempts?line("Freeball in Breakpoint-Rallye",free.breakpoint):""}${free.sideout.attempts?line("Freeball in Sideout-Rallye",free.sideout):""}`:"";
 const transition=k3.attempts||free.attempts?`<table class="statsTable" data-coach-table="transition">${head}<tbody>${k3Rows}${freeRows}</tbody></table>`:'<p class="small">Noch keine K3- oder Freeball-Angriffe.</p>';
 const middle=mid.attempts?`<table class="statsTable" data-coach-table="middle">${head}<tbody>${line("Mitte III gesamt",mid)}${line(`Letzte ${mid.recent.attempts}`,mid.recent)}${mid.sources.map(row=>line(row.label,row)).join("")}</tbody></table>`:'<p class="small">Noch keine Angriffe über die Mitte.</p>';
 const blockRows=blk.groups.map(row=>`<tr><th scope="row">${esc(row.route)} · ${esc(row.label)}${sampleMark(row.attempts)}</th><td>${row.attempts}</td><td>${row.kill}</td><td>${row.blockOut}</td><td>${row.blocked}</td><td>${row.error}</td><td>${row.easy}</td></tr>`).join("");
 const block=blk.total?`<table class="statsTable" data-coach-table="block"><thead><tr><th>Außen nach Block</th><th>Angriffe</th><th>Kill</th><th>Block-out</th><th>Geblockt</th><th>Fehler</th><th>Zu einfach</th></tr></thead><tbody>${blockRows}</tbody></table><p class="small">${blk.recorded} von ${blk.total} Außenangriffen mit Blockangabe (optional beim Angriffsergebnis).</p>`:'<p class="small">Noch keine Außenangriffe IV/II.</p>';
 return `<h2>${title}</h2><p class="small">Direkter Punkt = KILL oder Block-out. K3 = EVV-Angriff nach dokumentierter EVV-Abwehr eines Gegnerangriffs (wie „K3 · Gegenangriff nach Abwehr“ unter Zuspiel / K3), getrennt nach Breakpoint-Rallye (eigener Aufschlag) und Sideout-Rallye. Freeball = Angriff nach Freeball, Notball oder Überball des Gegners ohne Gegnerangriff, eigener Nenner. Herkunft = Annahme- bzw. Abwehrqualität vor dem Zuspiel.</p><h3>Übergang · K3 und Freeball</h3>${transition}<h3>Mitte III</h3>${middle}<h3>Außenangriff gegen Block</h3>${block}`;
}
function serveReport(rallies){
 const groups=new Map();
 for(const serve of globalThis.EVV_SCOUTING?.serveAttempts(rallies)||[]){
  const key=`${serve.side}:${serve.playerId||serve.player||""}`;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(serve);
 }
 const rows=[...groups.values()].map(serves=>{
  const {side,playerId,player}=serves.at(-1),known=st.opponentTeam?.players[playerId];
  const label=side==="EVV"?nm(player):known?opponentPlayerLabel(known):player;
  const distribution=(field,values)=>values.map(([key,name])=>[name,serves.filter(serve=>serve[field]===key).length])
   .filter(([,n])=>n).map(([name,n])=>`${name} ${n}`).join(" · ")||"–";
  const errors=serves.filter(serve=>serve.result==="ERROR");
  const rated=serves.filter(serve=>serve.quality).length;
  const receivers=new Map();
  for(const serve of serves.filter(serve=>serve.quality&&serve.receiver)){
   const opponentReceiver=st.opponentTeam?.players[serve.receiverId];
   const name=side==="EVV"?(opponentReceiver?.number?opponentPlayerLabel(opponentReceiver):serve.receiver):nm(serve.receiverId);
   if(!receivers.has(name))receivers.set(name,[]);
   receivers.get(name).push(serve.quality);
  }
  const pressure=[...receivers].map(([name,grades])=>`${name} · ${grades.filter(grade=>["A0","A1"].includes(grade)).length}/${grades.length}`).join(" · ");
  const zones=Array.from({length:9},(_,index)=>index+1).flatMap(zone=>{
   const attempts=serves.filter(serve=>serve.serveTargetZone===zone);
   if(!attempts.length)return [];
   const grades=attempts.filter(serve=>serve.quality);
   return [`Z${zone} ${attempts.length}${grades.length?` (${grades.filter(serve=>["A0","A1"].includes(serve.quality)).length}/${grades.length} A0/A1)`:""}`];
  }).join(" · ");
  return `<tr><th scope="row">${esc(side==="EVV"?"EVV":opponent.name)} · ${esc(label||"offen")}</th><td>${serves.length}</td><td>${serves.filter(serve=>serve.result==="ACE").length}</td><td>${errors.filter(serve=>serve.serveError==="OUT").length}</td><td>${errors.filter(serve=>serve.serveError==="NET").length}</td><td>${errors.filter(serve=>!serve.serveError).length}</td><td>${rated}</td><td>${distribution("quality",["A0","A1","A2","A3"].map(grade=>[grade,grade]))}</td><td>${esc(pressure||"–")}</td><td>${distribution("serveKind",Object.entries(SERVE_KINDS))}</td><td>${zones||"–"}</td></tr>`;
 }).join("");
 return `<h2>Aufschlag beider Teams</h2>${rows?`<div class="tableScroll"><table class="statsTable"><thead><tr><th>Aufschläger</th><th>Versuche</th><th>Ass</th><th>Aus</th><th>Netz</th><th>Fehler offen</th><th>Bewertete Annahmen</th><th>Qualität</th><th>A0/A1 je Empfänger</th><th>Art</th><th>Zielzonen</th></tr></thead><tbody>${rows}</tbody></table></div>`:"<p>Noch keine Aufschläge erfasst.</p>"}`;
}
function blockReport(rallies){
 const stats=globalThis.EVV_SCOUTING?.blockStats(rallies);
 if(!stats)return "";
 const row=(label,{points,touches,tooled,playable})=>`<tr><th scope="row">${esc(label)}</th><td>${points}</td><td>${touches}</td><td>${tooled}</td><td>${playable}</td></tr>`;
 const total=stats.own.reduce((sum,item)=>({points:sum.points+item.points,touches:sum.touches+item.touches,tooled:sum.tooled+item.tooled,playable:sum.playable+item.playable}),{points:0,touches:0,tooled:0,playable:0});
 const awayRows=stats.awayPlayers.map(item=>{
  const player=st.opponentTeam?.players[item.playerId];
  return row(player?opponentPlayerLabel(player):item.player||`${opponent.name} · Spieler offen`,item);
 }).join("");
 return `<h2>Blockstatistik</h2><div class="tableScroll"><table class="statsTable"><thead><tr><th>Team / Spieler</th><th>Blockpunkte</th><th>Blocktouches</th><th>Block angeschlagen</th><th>Spielbare Abwehr nach Blocktouch</th></tr></thead><tbody>${row("EVV gesamt",total)}${stats.own.map(item=>row(item.player?nm(item.player):"EVV · Spieler offen",item)).join("")}${row(opponent.name,stats.away)}${awayRows}</tbody></table></div>`;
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
function servePressure(serves){
 const sections=["EVV","Gegner"].map(side=>{
  const groups=new Map();
  for(const serve of serves){
   if(serve.side!==side||!["A0","A1","A2","A3"].includes(serve.quality))continue;
   const id=side==="EVV"?serve.receiverId:serve.playerId;
   const number=side==="EVV"?serve.receiver:serve.player;
   const zone=side==="EVV"&&serve.serveTargetZone;
   const known=id&&st.opponentTeam?.players[id];
   const label=known?.number?`#${known.number}`:/^#?\d+$/.test(number||"")?String(number).replace(/^#?/,"#"):zone?`Zone ${zone}`:"";
   if(!label)continue;
   const key=id||label;
   const row=groups.get(key)||{label,weak:0,total:0};
   row.total++;
   if(["A0","A1"].includes(serve.quality))row.weak++;
   groups.set(key,row);
  }
  const top=[...groups.values()].sort((a,b)=>b.weak-a.weak||b.total-a.total)[0];
  const label=side==="EVV"?"EVV-Ziel":"Gegner am Aufschlag";
  return top?`<p><b>${label} ${esc(top.label)}</b> · ${top.weak}/${top.total} bewertete Annahmen A0/A1${top.total<3?" · kleine Stichprobe":""}</p>`:
   `<p>${label} · keine zugeordneten bewerteten Annahmen.</p>`;
 });
 return sections.join("");
}

function unforcedReport(rr){
 const stats=globalThis.EVV_MATCHPLAN?.unforcedErrors(rr);
 if(!stats)return "";
 return `<p class="unforcedReport"><b>Dokumentierte Eigenfehler (Unforced Errors)</b><br>EVV ${stats.EVV.count}/${stats.EVV.total} · ${esc(opponent.name)} ${stats.Gegner.count}/${stats.Gegner.total} verlorene Ballwechsel. Gezählt wird die ausdrückliche Zuordnung einschließlich Aufschlag aus oder ins Netz.</p>`;
}

function receptionPerson(side,id,observed){
 const known=side==="Gegner"?st.opponentTeam?.players[id]:null;
 const label=side==="EVV"&&byId(id)?`${nm(id)}${jersey(id)!=="?"?` #${jersey(id)}`:""}`:known?.number?`#${known.number}`:observed||"offen";
 return {key:id||observed?`${side}:${id||observed}`:"offen",label};
}

function receptionReport(contacts,{side="",rotation="",runner="",player="",server="",order="rotation"}={}){
 const groups=new Map();
 const index=value=>RULE_POSITIONS.includes(value)?String(value):"offen";
 const add=(counts,label)=>counts.set(label,(counts.get(label)||0)+1);
 const distribution=counts=>[...counts].sort((a,b)=>b[1]-a[1]);
 const format=counts=>distribution(counts).map(([label,count])=>`${label} × ${count}`).join(" · ");
 for(const contact of contacts){
  const phaseRotation=index(contact.rotation),position=index(contact.position),evvRunner=index(contact.rally?.evvSetterPosition);
  const receiver=receptionPerson(contact.side,contact.playerId,contact.player);
  const serve=receptionPerson(contact.serve?.side,contact.serve?.playerId,contact.serve?.player);
  if((side&&contact.side!==side)||(rotation&&phaseRotation!==rotation)||(runner&&evvRunner!==runner)||
     (player&&receiver.key!==player)||(server&&serve.key!==server)||!["A0","A1","A2","A3"].includes(contact.quality))continue;
  const key=JSON.stringify([contact.side,receiver.key,phaseRotation,position,evvRunner,contact.role]);
  if(!groups.has(key))groups.set(key,{contact,receiver,rotation:phaseRotation,position,runner:evvRunner,A0:0,A1:0,A2:0,A3:0,wins:0,sideouts:0,weakLost:0,weakKnown:0,servers:new Map(),zones:new Map(),seams:new Map(),seamCount:0});
  const row=groups.get(key),zone=contact.receptionZone??contact.contactZone;
  row[contact.quality]++;
  add(row.servers,serve.label);
  add(row.zones,Number.isInteger(zone)&&zone>=1&&zone<=9?`Z${zone}`:"offen");
  if(contact.seam===true){
   row.seamCount++;
   const partner=receptionPerson(contact.side,contact.seamPartnerId,contact.seamPartner);
   add(row.seams,partner.key==="offen"?"Partner offen":partner.label);
  }
  if(typeof contact.sideout==="boolean"){
   row.sideouts++;
   if(contact.sideout)row.wins++;
   if(contact.quality==="A0"||contact.quality==="A1"){row.weakKnown++;if(!contact.sideout)row.weakLost++}
  }
 }
 const rank=value=>Number(value)||7;
 const compare={rotation:(a,b)=>rank(a.rotation)-rank(b.rotation),player:(a,b)=>a.receiver.label.localeCompare(b.receiver.label,"de",{numeric:true}),
  server:(a,b)=>(distribution(a.servers)[0]?.[0]||"").localeCompare(distribution(b.servers)[0]?.[0]||"","de",{numeric:true})}[order];
 const rows=[...groups.values()].sort((a,b)=>a.contact.side.localeCompare(b.contact.side)||compare(a,b)||rank(a.position)-rank(b.position)).map((row)=>{
  const {contact,receiver,rotation,position,runner,A0,A1,A2,A3,wins,sideouts,weakLost,weakKnown,servers,zones,seams,seamCount}=row;
  const weakOpen=A0+A1-weakKnown;
  return `<tr data-reception-team="${esc(contact.side)}" data-reception-rotation="${rotation}" data-reception-position="${position}" data-reception-runner="${runner}">
   <td>${esc(contact.side==="EVV"?"EVV":opponent.name)}</td><th scope="row">${esc(receiver.key==="offen"?"Spieler offen":receiver.label)}${contact.role&&contact.role!=="?"?` · ${esc(contact.role)}`:""}</th>
   <td>${rotation==="offen"?rotation:`R${rotation}`}</td><td>${position==="offen"?position:`P${position}`}</td><td>${runner==="offen"?runner:esc(setterPositionLabel(Number(runner)))}</td>
   <td>${A0}</td><td>${A1}</td><td>${A2}</td><td>${A3}</td><td>${sideouts?`${wins}/${sideouts} · ${pct(wins,sideouts)}`:"–"}</td>
   <td data-reception-weak>${weakKnown?`${weakLost}/${weakKnown}`:"–"}${weakOpen?` · ${weakOpen} offen`:""}</td><td>${esc(format(servers))}</td>
   <td data-reception-zones>${esc(format(zones))}</td><td data-reception-seam>${seamCount?`${seamCount} markiert · ${esc(format(seams))}`:"–"}</td></tr>`;
 }).join("");
 return `<div class="tableScroll"><table class="statsTable"><thead><tr><th>Team</th><th>Spieler</th><th>Rotation</th><th>Regelplatz</th><th>EVV-Läufer</th><th>A0</th><th>A1</th><th>A2</th><th>A3</th><th>Sideout</th><th>A0/A1: Sideout verloren</th><th>Aufschläger</th><th>Kontaktzone</th><th>Naht</th></tr></thead><tbody>${rows||'<tr><td colspan="14">Keine bewerteten Annahmen für diese Auswahl.</td></tr>'}</tbody></table></div>
 <p class="small">Sideout zählt belegte Ballwechsel der annehmenden Mannschaft. Kontaktzonen (Z) zeigen den beobachteten Ballkontakt. Regelplätze (P), EVV-Läufer und Nahtpartner erscheinen nur mit belegter Zuordnung.</p>`;
}

function receptionControls(contacts){
 const people=(items,placeholder)=>{
  const seen=new Map(items.map(item=>[item.key,item.label]));
  return `<option value="">${placeholder}</option>${[...seen].sort((a,b)=>a[1].localeCompare(b[1],"de",{numeric:true})).map(([key,label])=>`<option value="${esc(key)}">${esc(label)}</option>`).join("")}`;
 };
 const rotations=RULE_POSITIONS.map(value=>`<option value="${value}">R${value}</option>`).join("");
 const runners=RULE_POSITIONS.map(value=>`<option value="${value}">${esc(setterPositionLabel(value))}</option>`).join("");
 return `<div class="receptionFilters"><label>Team<select id="receptionTeam"><option value="">Beide</option><option>EVV</option><option value="Gegner">${esc(opponent.name)}</option></select></label>
 <label>Rotation<select id="receptionRotation"><option value="">Alle</option>${rotations}<option value="offen">Offen</option></select></label>
 <label>EVV-Läufer<select id="receptionRunner"><option value="">Alle</option>${runners}<option value="offen">Offen</option></select></label>
 <label>Annahmespieler<select id="receptionPlayer">${people(contacts.map(contact=>receptionPerson(contact.side,contact.playerId,contact.player)),"Alle")}</select></label>
 <label>Aufschläger<select id="receptionServer">${people(contacts.map(contact=>receptionPerson(contact.serve?.side,contact.serve?.playerId,contact.serve?.player)),"Alle")}</select></label>
 <label>Sortieren nach<select id="receptionOrder"><option value="rotation">Rotation</option><option value="player">Annahmespieler</option><option value="server">Häufigstem Aufschläger</option></select></label></div>`;
}

function lossReport(rr){
 const groups=globalThis.EVV_MATCHPLAN?.lossGroups(rr)||[];
 if(!groups.length)return "<p>Keine verlorenen Ballwechsel im gewählten Zeitraum.</p>";
 const contactsDe={Serve:"Aufschlag",Reception:"Annahme",Set:"Zuspiel",Attack:"Angriff",Defense:"Abwehr",Block:"Block",FreeBall:"Dankeball/Notball",SecondBall:"Zweiter Ball",UnforcedError:"Eigenfehler"};
 const resultsDe={KILL:"Punkt",ERROR:"Fehler",DIRECT_ERROR:"direkter Fehler",CONTINUE:"weiter",DEFENDED:"abgewehrt",BLOCKED:"geblockt",TOOLED:"angeschlagen"};
 return `<div class="lossReport">${groups.map(group=>{
  const endings=new Map();
  for(const {label} of group.losses)endings.set(label,(endings.get(label)||0)+1);
  const location=group.position?setterPositionLabel(group.position):group.rotation?`EVV-R${group.rotation} · Läufer offen`:"Läufer offen";
  const label=[group.set?`S${group.set}`:"Satz offen",location,group.phase||"Rallyestart offen"].join(" · ");
  const breakdown=[...endings].map(([cause,count])=>`${count} ${cause}`).join(" · ");
  return `<details><summary>${esc(label)} · <b>${group.losses.length}/${group.total} verloren</b> · ${esc(breakdown)}</summary><ol>${group.losses.map(({label,rally})=>{
   const contacts=(rally.chain||[]).map(contact=>[contact.side,contactsDe[contact.type]||contact.type,contact.route||contact.target,contact.quality||resultsDe[contact.result]||contact.result].filter(Boolean).join(" "));
   return `<li><b>${esc(rally.before||"–")} → ${esc(rally.after||"–")} · ${esc(label)}</b>${rally.unforcedErrorSide==="EVV"&&label!=="EVV-Eigenfehler"?" · Eigenfehler":""}${contacts.length?`<br><small>${esc(contacts.join(" → "))}</small>`:""}</li>`;
  }).join("")}</ol></details>`;
 }).join("")}</div>`;
}

function defenseReport(rr){
 const defenses=rr.flatMap(rally=>(rally.chain||[]).filter(contact=>contact.side==="EVV"&&contact.type==="Defense"));
 const rated=defenses.filter(contact=>["D0","D1","D2","D3"].includes(contact.quality));
 const kept=rated.filter(contact=>contact.quality!=="D0"||contact.result==="CONTINUE"||contact.result==="SAVED").length;
 return `<p>Bewertete EVV-Abwehrbälle: ${rated.length}. Spielbar (D1–D3 bzw. ausdrücklich geretteter D0): ${kept}/${rated.length}.</p>`;
}

function scoutingOverview(rr){
 const result=globalThis.EVV_SCOUTING?.summarize(rr);
 if(!result)return "";
 const metric=({count,total})=>`${count}/${total} · ${pct(count,total)}`;
 return `<section aria-label="K3 und Dankeball"><h2>K3 · Gegenangriff nach Abwehr</h2>
 <div class="statCards"><div class="statCard"><span>Angriffspunkte / Versuche</span><b>${metric(result.counterAttackPoints)}</b></div><div class="statCard"><span>Fehler inkl. geblockt</span><b>${metric(result.counterAttackErrors)}</b></div></div>
 <p class="small">Ein K3-Angriff folgt auf die dokumentierte EVV-Abwehr eines Gegnerangriffs. Der Start der Rallye bleibt K1 oder K2.</p>
 <h2>Dankeball</h2><dl class="scoutingTotals"><dt>Dokumentierte Chancen</dt><dd>${result.freeBallPoint.total}</dd>
 <dt>Organisierter Erstangriff</dt><dd>${metric(result.freeBallOrganized)}</dd><dt>Direkter Angriffspunkt</dt><dd>${metric(result.freeBallKill)}</dd>
 <dt>Späterer Rallyegewinn</dt><dd>${metric(result.freeBallLater)}</dd><dt>Rallye gewonnen</dt><dd>${metric(result.freeBallPoint)}</dd></dl>
 <p class="small">Jeder dokumentierte gegnerische Dankeball ist eine Chance. Mehrere Chancen können zum selben gewonnenen Ballwechsel gehören.</p></section>`;
}

function renderScoutingAnalysis(rallies){
 const api=globalThis.EVV_SCOUTING,mount=$("scoutingAnalysis");
 if(!api||!mount)return;
 const result=api.summarize(rallies);
 const setters=[...new Set(result.sets.map(set=>set.setter).filter(Boolean))];
 const metric=({count,total})=>`${count}/${total} · ${pct(count,total)}`;
 mount.innerHTML=`${scoutingOverview(rallies)}
  <h2>Zuspieler-Cockpit</h2>
  <div class="grid3"><label>Zuspieler<select id="analysisSetter"><option value="">Alle</option>${setters.map(id=>`<option value="${esc(id)}">${esc(nm(id))}</option>`).join("")}<option value="__unknown">Unbekannt</option></select></label>
  <label>Rallyestart<select id="analysisPhase"><option value="">Alle</option><option value="K1">K1 · Gegner-Aufschlag</option><option value="K2">K2 · EVV-Aufschlag</option></select></label>
  <label>Angriffssituation<select id="analysisStage"><option value="">Alle</option><option value="K3">K3 · Zuspiel nach Abwehr</option></select></label></div>
  <div id="analysisSetterDetails"></div>`;
 const update=()=>{
  const selected=$("analysisSetter").value;
  const setter=selected==="__unknown"?null:selected||undefined;
  const phase=$("analysisPhase").value,stage=$("analysisStage").value;
  const sample=phase?result.sets.filter(set=>set.phase===phase):result.sets;
  const {targets,middle}=api.setterStats(sample,{setter,phase:stage});
  $("analysisSetterDetails").innerHTML=`
   <div style="overflow-x:auto"><table class="statsTable"><thead><tr><th>Zuspielziel</th><th>Pässe</th><th>Angriffspunkte</th><th>Angriffsfehler</th></tr></thead>
   <tbody>${targets.map(row=>`<tr><th scope="row">${row.target}</th><td>${metric(row.share)}</td><td>${metric(row.points)}</td><td>${metric(row.errors)}</td></tr>`).join("")}</tbody></table></div>
   <h3>Mitte nach Annahmequalität</h3><div class="statCards">${middle.map(row=>`<div class="statCard"><span>${row.quality}</span><b>${metric(row)}</b></div>`).join("")}</div>
   <p class="small">A+ = A3, A~ = A2, A− = A1. Die Mitte-Quote zählt das erste dokumentierte Zuspiel nach der Annahme. Der Angriffserfolg beschreibt die Folgeaktion. Eine technische Zuspielbewertung ist separat.</p>`;
 };
 $("analysisSetter").onchange=update;
 $("analysisPhase").onchange=update;
 $("analysisStage").onchange=update;
 update();
}
function analysisScope(){
 const match=view==="match",set=match?null:view==="live"?st.set:view;
 const status=match?"Übersicht":set!==st.set||st.setEnded?"abgeschlossen":st.started?"laufend":"Vorbereitung";
 const date=typeof st.matchDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(st.matchDate)?st.matchDate:"";
 const dateLabel=date?`${date.slice(8,10)}.${date.slice(5,7)}.${date.slice(0,4)}`:"Datum offen";
 const label=match?"Match":`Satz ${set}`;
 const text=`EVV – ${opponent.name} · ${label} · ${status} · ${dateLabel}`;
 return {set,status,date,label,text,rr:match?allRallies():ralliesForSet(set),marks:match?allMarks():marksForSet(set)};
}

function scopeHeading(scope,id){
 return `<p id="${id}" class="reportScope" data-game="${esc(opponent.name)}" data-set="${scope.set??"match"}" data-set-status="${scope.status.toLowerCase()}">${esc(scope.text)}</p>`;
}

function unscoutedFirstSet(){
 if(st.recordedFromSet!==2)return null;
 const result=st.priorSetResult;
 if(Number.isInteger(result?.e)&&Number.isInteger(result?.o))return {set:1,e:result.e,o:result.o,status:"nur Ergebnis"};
 return {set:1,status:"nicht erfasst"};
}

function matchCoverage(firstSet,id){
 if(!firstSet)return "";
 const message=firstSet.status==="nur Ergebnis"
  ?`Satz 1 ${firstSet.e}:${firstSet.o} · nur Ergebnis. Scouting ab Satz 2.`
  :"Satz 1 nicht erfasst. Scouting ab Satz 2.";
 return `<p id="${id}" class="small">${message}</p>`;
}

function trainingSummaryFor(scope){
 const matchplan=globalThis.EVV_MATCHPLAN;
 return globalThis.EVV_SCOUTING?.trainingSummary?.(scope.rr,{
  minSample:matchplan?.normalize(st.matchplan).minSample,
  lossGroups:matchplan?.lossGroups,unforcedErrors:matchplan?.unforcedErrors,
 });
}

function renderTrainingReport(scope,summary,print=false){
 if(!summary)return "";
 const {k1,serve,opponent:away,minSample}=summary;
 const isSmall=n=>n>0&&n<minSample;
 const link=(target,label)=>print?"":` <a href="#${target}">${label}</a>`;
 const topic=(key,n,title,details,parts=[])=>{
  const sample=isSmall(n)?" · kleine Stichprobe":parts.some(isSmall)?" · kleine Teilstichproben":"";
  return `<li data-training-topic="${key}" data-sample-size="${n}"><strong>${title}</strong>${sample?`<span class="small">${sample}</span>`:""}${details}</li>`;
 };

 const weakLine=k1.weak.withOutcome?`Nach A0/A1 ${k1.weak.losses}/${k1.weak.withOutcome} verloren.`:
  k1.weak.count?"Ausgang nach A0/A1 offen.":k1.weak.total?"Keine A0/A1 unter den bewerteten Annahmen.":"Annahmequalität noch offen.";
 const mostRotationLosses=Math.max(0,...k1.groups.map(row=>row.losses));
 const rotationRows=k1.groups.filter(row=>row.losses>0&&row.losses===mostRotationLosses);
 const rotationDetail=rotationRows.slice(0,2).map(row=>{
  const place=[row.rotation?`EVV-R${row.rotation}`:"Rotation offen",row.position?setterPositionLabel(row.position):"Läufer offen"].join(" · ");
  const weak=k1.groups.length>1&&row.weak.withOutcome?` · nach A0/A1 ${row.weak.losses}/${row.weak.withOutcome}`:"";
  const ending=row.lossReasons[0];
  const reason=row.lossReasons.length===1?` · ${esc(ending.label)} ${ending.count}/${row.losses}`:"";
  return `${esc(place)} · ${row.losses}/${row.total} verloren${weak}${reason}`;
 });
 const receptionDetails=k1.total?`<p>${k1.losses}/${k1.total} K1-Ballwechsel verloren. ${weakLine}${k1.unrated?` ${k1.unrated} ohne bewerteten Annahmekontakt.`:""}</p>
 ${rotationDetail.length?`<p>Meiste K1-Verluste<br>${rotationDetail.join("<br>")}${rotationRows.length>2?`<br>Weitere Gruppen mit je ${mostRotationLosses} Verlusten · ${rotationRows.length-2}`:""}${link("lossAnalysis","Ballwechsel ansehen")}</p>`:""}`:
  `<p>Keine K1-Ballwechsel mit belegtem Ausgang. Mit Annahmenote und Rallyesieger lässt sich diese Trainingsfrage auswerten.${link("receptionReport","Annahmen ansehen")}</p>`;

 const targetCandidates=[...serve.targets.map(row=>({...row,label:receptionPerson("Gegner",row.playerId,row.player).label})),
  ...serve.zones.map(row=>({...row,label:`Zone ${row.zone}`}))].filter(row=>row.weak>0&&row.label!=="offen");
 const target=targetCandidates.sort((a,b)=>b.weak-a.weak||b.rated-a.rated)[0];
 const errorKinds=[serve.out?`${serve.out} aus`:null,serve.net?`${serve.net} Netz`:null,
  serve.errors>serve.out+serve.net?`${serve.errors-serve.out-serve.net} Fehlerart offen`:null].filter(Boolean).join(" · ");
 const unforced=serve.unforced?.EVV;
 const errorFocus=unforced?.count?`<p>EVV-Eigenfehler ${unforced.count}/${unforced.total} verlorene Ballwechsel · einschließlich Aufschlag aus oder ins Netz.</p>`:"";
 const serveDetails=serve.attempts?`<p>EVV ${serve.errors}/${serve.attempts} Aufschlagfehler${errorKinds?` · ${errorKinds}`:""}.</p>
 <p>${target?`Ziel fürs Training · ${esc(target.label)} · ${target.weak}/${target.rated} bewertete Annahmen A0/A1.`:
  serve.out!==serve.net?`Aufschläge ${serve.out>serve.net?"ins Aus":"ins Netz"} einzeln ansehen. Für die Zielwahl Annahmespieler oder Zone und Annahmenote erfassen.`:
  "Für die Zielwahl Annahmespieler oder Zone gemeinsam mit der Annahmenote erfassen."}${link("serveReport","Aufschläge ansehen")}</p>`:
  `<p>Keine EVV-Aufschläge dokumentiert. Aufschlagfehler und bewertete Annahmen liefern die Grundlage für diese Trainingsfrage.${link("serveReport","Aufschläge ansehen")}</p>`;

 const routeNames={IV:"Außen IV",III:"Mitte III",II:"Über II",PIPE:"Pipe",I:"Hinterfeld I",Unbekannt:"Angriffsweg offen"};
 const routes=away.routes.map(route=>{
  const blocks=route.blocks.points+route.blocks.touches+route.blocks.tooled;
  const attackRoute=defenseRouteKey(route.route);
  const leader=route.leader;
  const player=leader&&receptionPerson("Gegner",leader.playerId,leader.player).label;
  const routePlayer=attackRoute&&player?.startsWith("#")?` · ${esc(player)} ${leader.points}/${leader.total} · ${leader.tied>1?"Punktgleichstand":"meiste Punkte"}`:"";
  const boardButton=!print&&attackRoute?` <button type="button" data-training-route="${attackRoute}">Abwehr ${esc(attackRoute==="PIPE"?"Pipe":attackRoute)}</button>`:"";
  return `<p class="trainingRoute">${esc(routeNames[route.route]||route.route)} · ${route.points}/${route.total} Angriffspunkte · Effizienz ${pct(route.points-route.errors-route.blocked,route.total)}`+
   routePlayer+(blocks?` · EVV-Block Punkte ${route.blocks.points}, Touches ${route.blocks.touches}, angeschlagen ${route.blocks.tooled}`:" · EVV-Blockkontakt offen")+
   (route.defenses.rated?` · EVV-Abwehr ${route.defenses.playable}/${route.defenses.rated} spielbar`:" · Abwehrnote offen")+`${boardButton}</p>`;
 });
 const defenseFocus=away.routes.some(route=>route.route!=="Unbekannt")?"Block und Feldabwehr für die belegten Angriffswege abstimmen.":"Angriffsort ergänzen, um Block und Abwehr konkret vorzubereiten.";
 const defenseDetails=away.total?`${routes.join("")}<p>${defenseFocus}${link("opponentAttackReport","Gegnerangriffe ansehen")}${link("blockReport","Blockstatistik ansehen")}</p>`:
  `<p>Keine Gegnerangriffe dokumentiert. Angriffsort sowie Block- und folgenden Abwehrkontakt erfassen.${link("opponentAttackReport","Gegnerangriffe ansehen")}</p>`;

 return `<section id="${print?"printTrainingReport":"trainingReport"}" class="trainingReport" data-set="${scope.set??"match"}"><h2>Training aus dem Spiel · ${esc(scope.label)}</h2><ul class="trainingTopics">
  ${topic("reception",k1.total,"Wo verlieren wir im K1?",receptionDetails,[k1.weak.withOutcome,...rotationRows.flatMap(row=>[row.total,row.weak.withOutcome])])}
  ${topic("serve",serve.attempts,"Welchen Aufschlag trainieren?",serveDetails+errorFocus,[target?.rated,unforced?.count?unforced.total:0])}
  ${topic("defense",away.total,"Welchen Gegnerangriff vorbereiten?",defenseDetails,away.routes.flatMap(route=>[route.total,route.leader?.total,route.defenses.rated]))}
 </ul></section>`;
}

function mountShotReport(marks,rallies){
 const typeLabels={ACE:"Aufschlag-Ass",OPP_ACE:"Aufschlag-Ass",KILL:"Angriffspunkt",OPP_KILL:"Angriffspunkt",SECOND_BALL:"Zweiter Ball"};
 const routePoints={IV:{x:.16,y:.2},III:{x:.5,y:.22},II:{x:.84,y:.2},PIPE:{x:.5,y:.57},I:{x:.84,y:.57}};
 const ownAttacks=rallies.flatMap(rally=>(rally.chain||[]).filter(contact=>contact.side==="EVV"&&contact.type==="Attack"));
 const awayAttacks=globalThis.EVV_SCOUTING?.opponentAttacks(rallies)||[];
 const routes=[...ownAttacks.map(attack=>({team:"EVV",player:attack.player,route:attack.route})),
  ...awayAttacks.map(attack=>({team:"Gegner",player:attack.playerId,route:attack.route}))].filter(attack=>Object.hasOwn(routePoints,attack.route));
 const playerName=(team,player)=>{
  const number=st.opponentTeam?.players[player]?.number;
  return team==="EVV"?nm(player):number?`#${number}`:player;
 };
 const entries=marks.map(mark=>{
  const inferred=mark.kind?.startsWith?.("OPP_")?"Gegner":typeLabels[mark.kind]?"EVV":"";
  const team=["EVV","Gegner"].includes(mark.side)?mark.side:inferred;
  const player=mark.playerId||mark.player||"";
  return {mark,team,player,name:playerName(team,player),kind:typeLabels[mark.kind]||"Aktion offen"};
 });
 const select=$("shotPlayer");
 const update=()=>{
  const team=$("shotTeam").value,kind=$("shotKind").value;
  const shortlist=entries.filter(item=>(!team||item.team===team)&&(!kind||item.kind===kind));
  const routeScope=$("shotRoutes").checked&&(!kind||kind==="Angriffspunkt")?routes.filter(attack=>!team||attack.team===team):[];
  const selected=select.value;
  const players=new Map(shortlist.filter(item=>item.player).map(item=>[item.player,item.name]));
  for(const attack of routeScope)if(attack.player)players.set(attack.player,playerName(attack.team,attack.player));
  select.innerHTML=`<option value="">Alle</option>${[...players].map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join("")}`;
  select.value=players.has(selected)?selected:"";
  const shown=shortlist.filter(item=>!select.value||item.player===select.value);
  const court=$("statCourt");
  court.innerHTML='<div class="courtHint">NETZ ↑ · Landepunkte · ↓ GRUNDLINIE</div>';
  for(const {mark,team,kind} of shown){
   if(!Number.isFinite(mark.x)||!Number.isFinite(mark.y)||mark.x<0||mark.x>1||mark.y<0||mark.y>1)continue;
   const point=document.createElement("span");
   point.className=`mark ${team==="Gegner"?"shotAway":team==="EVV"?"shotHome":"shotUnknown"}${kind==="Aufschlag-Ass"?" shotServe":""}`;
   point.style.left=mark.x*100+"%";point.style.top=mark.y*100+"%";
   point.title=`${team||"Mannschaft offen"} · ${kind}`;
   court.appendChild(point);
  }
  const landed=court.querySelectorAll(".mark").length;
  const plotted=new Map();
  for(const attack of routeScope){
   if(select.value&&attack.player!==select.value)continue;
   const key=`${attack.team}:${attack.route}`;
   const row=plotted.get(key)||{...attack,count:0};row.count++;plotted.set(key,row);
  }
  for(const {team,route,count} of plotted.values()){
   const point=document.createElement("span"),coords=routePoints[route];
   point.className=`mark shotRoute ${team==="Gegner"?"shotAway":"shotHome"}`;
   point.style.left=(coords.x+(team==="Gegner"?.04:-.04))*100+"%";
   point.style.top=coords.y*100+"%";
   point.title=`${team} · Angriffsweg ${route} · ${count} erfasst`;
   point.innerHTML=`<span>${count}</span>`;
   court.appendChild(point);
  }
  $("shotCount").textContent=`${landed} sichtbare Landepunkte · Blau EVV, Rot Gegner · Quadrat Aufschlag${routeScope.length?" · Rauten: Angriffswege schematisch":""}`;
 };
 $("shotTeam").onchange=update;$("shotKind").onchange=update;$("shotRoutes").onchange=update;select.onchange=update;
 update();
}

function stats(){
 const scope=analysisScope(),{rr,label,marks}=scope;
 if(!st.started){
  $("flow").innerHTML=`${scopeHeading(scope,"analysisScope")}<section id="blockReport"><h2>Blockstatistik</h2><p>Kein gespielter Satz im geladenen Spiel. Spiel einrichten oder ein Backup öffnen.</p><button id="analysisImport" class="primary">Spielstand importieren</button></section>`;
  $("analysisImport").onclick=importData;
  return;
 }
 const receptions=globalThis.EVV_SCOUTING?.receptionAttempts?.(rr)||[];
 const training=trainingSummaryFor(scope);
 const coverage=scope.set===null?matchCoverage(unscoutedFirstSet(),"analysisCoverage"):"";
 $("flow").innerHTML=`<div class="analysisLinks" aria-label="Analysebereiche"><a href="#trainingReport">Training</a><a href="#playerReport">EVV</a><a href="#opponentAttackReport">Gegnerangriff</a><a href="#receivePlanReport">Unsere Annahme</a><a href="#attackPlacementReport">Angriff</a><a href="#coachingReport">Übergang</a><a href="#defensePositionReport">Abwehrposition</a><a href="#setComparison">Satzvergleich</a><a href="#planComplianceReport">Soll/Ist</a><a href="#serveReport">Aufschlag</a><a href="#receptionReport">Annahme</a><a href="#blockReport">Block</a><a href="#scoutingAnalysis">Zuspiel / K3</a></div>
 ${scopeHeading(scope,"analysisScope")}${coverage}<div class="analysisTools"><label class="analysisDate">Spieldatum<input id="analysisMatchDate" type="date" value="${esc(scope.date)}"></label><button id="analysisImport" type="button">Spielstand importieren</button></div>
 ${renderTrainingReport(scope,training)}
 <section id="receivePlanReport">${receivePlanReport(rr,{title:`Unsere Annahme · K1 je Rotation · ${esc(scope.label)}`,marks:scope.marks})}</section>
 <section id="attackPlacementReport">${attackPlacementReport(rr,{title:`Unser Angriff · Platzierung · ${esc(scope.label)}`})}</section>
 <section id="coachingReport">${coachingReport(rr,{title:`Übergang, Mitte und Block · ${esc(scope.label)}`})}</section>
 <section id="defensePositionReport">${defensePositionReport(rr,{title:`Abwehr und Annahme nach Position · ${esc(scope.label)}`})}</section>
 <section id="setComparison">${setComparisonReport(allRallies())}</section>
 <section id="playerReport">${fullStatsFrom(rr,label)}</section><section id="opponentAttackReport"><label class="analysisDate"><input id="observedOpponentFormation" type="checkbox"> Nur mit beobachteter Formation</label><div id="opponentAttackData">${opponentAttackReport(rr)}</div></section>
 <section id="planComplianceReport">${planComplianceReport(rr,{scopeLabel:scope.label})}</section>
 <section id="servePlanReport">${servePlanReport(rr,{scopeLabel:scope.label})}</section><section id="serveReport">${serveReport(rr)}</section><section id="blockReport">${scopeHeading(scope,"blockReportScope")}${blockReport(rr)}</section>
 <section id="receptionReport"><h2>Annahme nach Spieler, Rotation und Regelplatz</h2>${receptionControls(receptions)}<div id="receptionData">${receptionReport(receptions)}</div></section>
 <section id="lossAnalysis"><h2>Wo verlieren wir Punkte?</h2>${unforcedReport(rr)}${lossReport(rr)}</section>
 <section id="scoutingAnalysis" aria-label="Zuspiel und Dankeball"></section>`+trendPanel(rr)+opponentTrend(rr)+opponentPlayerStats(rr)+`
 <h3>Beobachtete Landepunkte · ${label}</h3><div class="grid3"><label>Mannschaft<select id="shotTeam"><option value="">Beide</option><option>EVV</option><option value="Gegner">${esc(opponent.name)}</option></select></label>
 <label>Aktion<select id="shotKind"><option value="">Alle</option><option>Aufschlag-Ass</option><option>Angriffspunkt</option><option>Zweiter Ball</option></select></label><label>Spieler<select id="shotPlayer"></select></label></div><label class="analysisDate"><input id="shotRoutes" type="checkbox"> Erfasste Angriffswege als Rauten einblenden</label><p id="shotCount" aria-live="polite"></p><div id="statCourt" class="court"></div>`;
 $("analysisImport").onclick=importData;
 $("analysisMatchDate").onchange=event=>{
  st.matchDate=event.target.value;saveLocal();
  const updated=analysisScope();
  $("analysisScope").textContent=updated.text;
  $("blockReportScope").textContent=updated.text;
 };
 $("observedOpponentFormation").onchange=event=>{
  $("opponentAttackData").innerHTML=opponentAttackReport(rr,{observedFormation:event.target.checked});
 };
 const filters={side:"receptionTeam",rotation:"receptionRotation",runner:"receptionRunner",player:"receptionPlayer",server:"receptionServer",order:"receptionOrder"};
 const filterReception=()=>{
  const selected=Object.fromEntries(Object.entries(filters).map(([key,id])=>[key,$(id).value]));
  $("receptionData").innerHTML=receptionReport(receptions,selected);
 };
 for(const id of Object.values(filters))$(id).onchange=filterReception;
 $("trainingReport")?.querySelectorAll("[data-training-route]").forEach(button=>{
  button.onclick=()=>{
   const route=button.dataset.trainingRoute;
   const observations=training.opponent.routes.find(entry=>entry.route===route)?.observations||[];
   openDefenseVariant("EVV",route,{observations,analysisView:view});
   $("tacticsInfo")?.scrollIntoView?.({block:"nearest"});
  };
 });
 renderScoutingAnalysis(rr);
 mountShotReport(marks,rr);
}
function zoneCenter(z){
 const col=(z-1)%3,row=Math.floor((z-1)/3);
 return [(col+.5)/3,(row+.5)/3]
}
function nineZonePicker(kind,payload,aceReception={}){
 pendingMark=payload;
 const serveMark=kind==="ACE"||kind==="OPP_ACE";
 const receiveSide=kind==="ACE"?"Gegner":"EVV";
 const receiversForAce=!serveMark?[]:receiveSide==="EVV"
  ?receivers().map(id=>({id,label:`${nm(id)} #${jersey(id)}`,player:id}))
  :RULE_POSITIONS.map(opponentAt).filter(player=>player.number).map(player=>({id:player.id,label:opponentPlayerLabel(player),player:"#"+player.number}));
 const acePlace=[aceReception.data?.receptionZone?`Zone ${aceReception.data.receptionZone}`:"",aceReception.data?.seam?"Naht":""].filter(Boolean).join(" · ");
 const receptionPicker=serveMark?`<label>Beobachtete A0-Annahme (optional)<select id="aceReceiveId"><option value="">Keine Annahme erfasst</option><option value="unknown"${aceReception.id==="unknown"?" selected":""}>Annahmespieler offen</option>${receiversForAce.map(receiver=>`<option value="${esc(receiver.id)}"${aceReception.id===receiver.id?" selected":""}>${esc(receiver.label)}</option>`).join("")}</select></label><button id="aceReceptionZone" type="button">${acePlace||"Annahmeort / Naht"}</button>`:"";
 const recordAceReception=()=>{
  if(!receptionPicker)return;
  const id=$("aceReceiveId").value;
  const receiver=receiversForAce.find(player=>player.id===id);
  if(receiver||id==="unknown")payload.data.chain.push({...receptionContact(receiveSide,receiver?.id,"A0",receiver?.player),...(aceReception.id===id?aceReception.data:{})});
 };
 modal(`<p class="zoneInstruction">Jetzt Landepunkt wählen: eine der 9 großen Zonen antippen</p><h2>${kind==="ACE"?"Aufschlag-Ass":kind==="OPP_ACE"?"Gegner-Ass":kind==="OPP_KILL"?"Gegnerangriff":kind==="SECOND_BALL"?"Punkt mit dem zweiten Ball":"Angriffspunkt"} · Zielzone</h2><div class="courtOrient"><b>↑ NETZ</b><span>1–3 netznah · 4–6 Mitte · 7–9 grundliniennah</span></div><div class="zone9">
 ${[1,2,3,4,5,6,7,8,9].map(z=>`<button type="button" data-zone="${z}"><b>${z}</b><span>${z<=3?"NETZ":z<=6?"MITTE":"GRUNDLINIE"}</span></button>`).join("")}
 </div><div class="courtOrient courtBaseline"><b>↓ GRUNDLINIE</b></div>${receptionPicker}<button id="skipMark">Überspringen</button>`);
 if(serveMark){
  $("aceReceiveId").onchange=event=>{
   $("aceReceptionZone").textContent=event.target.value===aceReception.id&&acePlace?acePlace:"Annahmeort / Naht";
  };
  $("aceReceptionZone").onclick=()=>{
   const id=$("aceReceiveId").value;
   if(!id)return toast("Zuerst beobachtete A0-Annahme auswählen");
   const receiver=receiversForAce.find(player=>player.id===id);
   editReceptionZone(receiveSide,receiver?.player||"",{
    initial:aceReception.id===id?aceReception.data:null,reopen:data=>nineZonePicker(kind,payload,{id,data}),
   });
  };
 }
 document.querySelectorAll("[data-zone]").forEach(b=>b.onclick=()=>{
   const z=+b.dataset.zone,[x,y]=zoneCenter(z),p=pendingMark;if(p!==payload)return;
   p.data.targetZone=z;p.data.court={x,y};
   const type=serveMark?"Serve":kind==="SECOND_BALL"?"SecondBall":"Attack";
   const contact=(p.data.chain||[]).findLast(item=>item.side===p.w&&item.type===type);
   if(contact)contact[serveMark?"serveTargetZone":"targetZone"]=z;
   const playerId=contact?.playerId||(p.w==="EVV"?(contact?.player||p.data.attacker||p.data.server):null)||null;
   recordAceReception();closeModal();commit(p.w,p.data,{x,y,zone:z,set:st.set,player:playerId,playerId,side:p.w,kind})
 });
 $("skipMark").onclick=()=>{if(pendingMark!==payload)return;recordAceReception();closeModal();commit(payload.w,payload.data)}
}
function courtPicker(){nineZonePicker("KILL",pendingMark)}
// A substitute is tied to the original starter and can enter only once per set.
function canRecordBetweenRallies(){return st.started&&!st.setEnded&&!st.matchEnded&&view==="live"&&!draft.step&&!pendingMark}
function validateSub(out,inn){
 if(!canRecordBetweenRallies())return "Wechsel nur zwischen Rallyes im laufenden Satz";
 if(!st.lineup.includes(out)||st.lineup.includes(inn)||!fieldEligible(inn))return "Spieler nicht verfügbar";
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
 modal(`<h2>Spielerwechsel · Satz ${st.set}</h2><p class="small">${st.subCount} von 6 regulären Wechseln · Rückwechsel nur mit ursprünglichem Partner.</p><label>RAUS<select id="subOut">${st.lineup.map(id=>`<option value="${id}">${esc(nm(id))} · P${courtPos(id)}${(st.liberoActive||st.liberoPendingReturn)&&id===st.liberoReplacedId?" · Libero-Rückkehr zuerst erfassen":""}</option>`).join("")}</select></label><label>REIN<select id="subIn"></select></label><div id="subBench" class="kader-bench" aria-label="Bank"></div><div class="grid2"><button id="cancelSub">Abbrechen</button><button id="doSub" class="primary">Wechsel bestätigen</button></div><h3>Wechselhistorie</h3>${hist}`);
 const out=$("subOut"),inn=$("subIn"),confirm=$("doSub");
 out.onchange=()=>{
  const candidates=roster.filter(player=>(!player.inactive||st.subPairs?.[out.value]===player.id)&&!validateSub(out.value,player.id));
  inn.innerHTML=candidates.map(player=>`<option value="${player.id}">${esc(player.name)} · ${esc(player.role)}</option>`).join("")||'<option value="">Kein zulässiger Wechsel</option>';
  confirm.disabled=!candidates.length;
  renderSubBench(candidates,inn);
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
function openingOpponentSetup(){
 return {name:$("oppName").value.trim()||"Gegner",setter:"#"+($("oppSetter").value.trim()||"?"),
  liberos:[1,2].map(i=>"#"+($("oppLibero"+i).value.trim()||"?")),
  receivers:[1,2,3,4].map(i=>"#"+($("oppR"+i).value.trim()||"?"))};
}
const opponentFieldRoles=()=>OPPONENT_ROLES.filter(role=>role!=="L");
function opponentDraftEditor(prefix,team,ids){
 const players=Object.values(team.players).filter(player=>!registeredLiberos("Gegner").includes(player.id));
 return ids.map((id,i)=>{
  const player=team.players[id];
  const options=players.map(p=>`<option value="${esc(p.id)}"${p.id===id?" selected":""}>${esc(p.number?`#${p.number}`:`Offener Spieler ${p.id.slice(4)}`)} · ${esc(opponentFieldRoles().includes(p.role)&&p.role!=="?"?p.role:"Rolle offen")}</option>`).join("");
  return `<fieldset><legend>P${i+1}</legend><label>Spieler<select id="${prefix}Opp${i}">${options}<option value="new">Neuer Spieler</option></select></label><label>Trikotnummer<input id="${prefix}OppNumber${i}" placeholder="Offen" inputmode="numeric" maxlength="5" value="${esc(player?.number||"")}"></label><label>Rolle<select id="${prefix}OppRole${i}">${opponentFieldRoles().map(role=>`<option value="${role}"${role===(player?.role||"?")?" selected":""}>${role==="?"?"Offen":role}</option>`).join("")}</select></label></fieldset>`;
 }).join("");
}
function readOpponentDraft(prefix,source,fallback){
 const team=clone(source), edits=[];
 for(const [i,fallbackId] of fallback.entries()){
  const choice=$(prefix+"Opp"+i)?.value||fallbackId;
  const old=team.players[choice];
  const numberField=$(prefix+"OppNumber"+i),roleField=$(prefix+"OppRole"+i);
  const number=numberField?.tagName==="INPUT"?numberField.value.trim():old?.number||"";
  const role=roleField?.tagName==="SELECT"?roleField.value:old?.role==="L"?"?":old?.role||"?";
  if((choice!=="new"&&!old)||registeredLiberos("Gegner").includes(choice)||!/^\d{0,5}$/.test(number)||!opponentFieldRoles().includes(role)){
   toast(`Gegner P${i+1}: Nummer oder Rolle prüfen`);return null;
  }
  // A number already in the roster resolves to that stable player, including players on the bench.
  const existing=choice==="new"&&number?Object.values(team.players).find(player=>player.number===number):null;
  if(existing&&(existing.role==="L"||registeredLiberos("Gegner").includes(existing.id))){
   toast(`Gegner P${i+1}: Libero über die Libero-Verwaltung erfassen`);return null;
  }
  const id=choice==="new"?(existing?.id||"opp-"+team.nextId++):choice;
  edits.push({id,number,role});
 }
 const ids=edits.map(player=>player.id);
 if(new Set(ids).size!==6){toast("Sechs verschiedene Gegner-Feldspieler wählen");return null}
 for(const player of edits)team.players[player.id]=player;
 const seen=new Set();
 for(const player of Object.values(team.players)){
  if(!player.number)continue;
  if(seen.has(player.number)){toast(`Gegner: Trikotnummer #${player.number} ist bereits vergeben`);return null}
  seen.add(player.number);
 }
 return {team,ids};
}
function rotateDraftControls(fields,from,to){
 const steps=rotationSteps(from,to);
 for(const field of fields){
  const slots=RULE_POSITIONS.map((_,i)=>$(field+i));
  if(slots.some(slot=>!slot))continue;
  const values=slots.map(slot=>slot.value);
  slots.forEach((slot,i)=>{slot.value=values[(i+steps)%6]});
 }
}
function slotValues(field){return RULE_POSITIONS.map((_,i)=>$(field+i)?.value||"")}
function serveDraftPreview(target,prefix,serv,auto){
 const root=$(target);if(!root)return;
 const serveKnown=typeof serv==="boolean";
 const own=slotValues(prefix+"P"),roles=slotValues(prefix+"R"),other=slotValues(prefix+"OppNumber");
 const ownLabels=own.map(id=>id?esc(nm(id))+(jersey(id)!=="?"?` #${esc(jersey(id))}`:""):"Offen");
 const otherLabels=other.map(number=>number?`#${esc(number)}`:"Nr. offen");
 const first=evv=>evv?`EVV ${ownLabels[0]} (P1) · erster Gegner-Sideout ${otherLabels[1]} (P2)`:
  `Gegner ${otherLabels[0]} (P1) · erster EVV-Sideout ${ownLabels[1]} (P2)`;
 const order=(players,evv)=>[...players.slice(evv===serv?0:1),...(evv===serv?[]:players.slice(0,1))].join(" → ");
 const setter=roles.indexOf("Z")+1;
 const roleMap=Object.fromEntries(own.map((id,index)=>[id,roles[index]]));
 const manual=prefix==="ss"&&$("evvLiberoOnCourt")?.value;
 const replacement=manual?{libero:manual,position:own.indexOf($("evvLiberoReplaces").value)+1}:
  serveKnown&&typeof automaticEvvLiberoFor==="function"?automaticEvvLiberoFor(own,roleMap,serv,auto):null;
 const opponentRoles=slotValues(prefix+"OppRole");
 const markers=(evv,positions)=>positions.map(position=>{
  const index=position-1, activeLibero=evv&&replacement?.position===position;
  const label=activeLibero?`${esc(nm(replacement.libero))} #${esc(jersey(replacement.libero))}`:(evv?ownLabels:otherLabels)[index];
  const role=activeLibero?"L":(evv?roles:opponentRoles)[index];
  return `<button type="button" data-set-lineup-edit="${prefix}${evv?"P":"OppNumber"}${index}" class="set-lineup-marker"><small>P${position} · ${esc(role&&role!=="?"?role:"Rolle offen")}</small><strong>${label}</strong></button>`;
 }).join("");
 root.innerHTML=`<div class="set-lineup-court benchView" aria-label="Startplätze beider Mannschaften, Blick von unserer Bank"><section class="set-lineup-opponent" aria-label="Gegner">${markers(false,opponentLineupOrder)}</section><div class="set-lineup-net" aria-hidden="true">Netz</div><section class="set-lineup-evv" aria-label="EVV">${markers(true,[4,3,2,5,6,1])}</section></div><h3>Aufschlagvorschau</h3><p>${serveKnown?first(serv):"Ersten Aufschlag wählen, um die Aufschlagfolge zu prüfen."}</p>${setter?`<p>${esc(setterPositionLabel(setter))}</p>`:""}${serveKnown?`<details><summary>Aufschlagfolge beider Teams</summary><p>EVV ${order(ownLabels,true)}</p><p>Gegner ${order(otherLabels,false)}</p></details>`:""}`;
 root.querySelectorAll?.("[data-set-lineup-edit]").forEach(button=>{
  button.onclick=()=>{
   const field=$(button.dataset.setLineupEdit),details=field?.closest("details");
   if(details)details.open=true;
   field?.focus();
  };
 });
}
function bindOpponentDraft(prefix,team,update){
 for(let i=0;i<6;i++){
  const picker=$(prefix+"Opp"+i),number=$(prefix+"OppNumber"+i),role=$(prefix+"OppRole"+i);
  if(picker)picker.onchange=()=>{
   const player=team.players[picker.value];
   if(number)number.value=player?.number||"";
   if(role)role.value=opponentFieldRoles().includes(player?.role)?player.role:"?";
   update();
  };
  if(number)number.oninput=update;
  if(role)role.onchange=update;
 }
 for(const field of ["P","R"]){
  for(let i=0;i<6;i++)if($(prefix+field+i))$(prefix+field+i).onchange=update;
 }
}
function rotationOptions(selected){return RULE_POSITIONS.map(r=>`<option value="${r}"${r===selected?" selected":""}>R${r}</option>`).join("")}
function setupFirstSet(){
 const field=$("ssFirstSet");
 return field?.value==="2"||(!field?.value&&st.set===2)?2:1;
}
function validPriorSetResult(e,o){
 if(!nonNegativeInteger(e)||!nonNegativeInteger(o))return false;
 const high=Math.max(e,o),low=Math.min(e,o);
 return high===25?low<=23:high>25&&high-low===2;
}
function readPriorSetResult(openingSet){
 if(openingSet!==2)return null;
 const own=$("ssPriorEvv")?.value?.trim()||"",other=$("ssPriorOpp")?.value?.trim()||"";
 if(!own&&!other)return null;
 if(!/^\d+$/.test(own)||!/^\d+$/.test(other))return undefined;
 const e=Number(own),o=Number(other);
 return validPriorSetResult(e,o)?{e,o}:undefined;
}
const openingDraftFields=["oppName","oppSetter","oppLibero1","oppLibero2","oppR1","oppR2","oppR3","oppR4",
 "evvLiberoSlot1","evvLiberoSlot2","evvLiberoName1","evvLiberoName2","evvLiberoOnCourt","evvLiberoReplaces",
 "startRotation","ssFirstSet","ssPriorEvv","ssPriorOpp","ssServeChoice","ssOppRot",
 ...["ssP","ssR","ssOpp","ssOppNumber","ssOppRole"].flatMap(prefix=>RULE_POSITIONS.map((_,i)=>prefix+i))];
let openingDraftBaseline=null;
function schmidtOpening(){
 return gameEntry?.id==="tus-schmidt"&&gameEntry.set===2&&opponentMatchesEntry("Schmidt");
}
function storedGameStarted(){
 const saved=readGameSummary(STORE_KEY)||(!gameEntry?readGameSummary(LEGACY_STORE_KEY):null);
 return saved?.st?.started===true;
}
function readOpeningDraft(){
 if(st.started||invalidLocalSave)return null;
 try{
  const saved=JSON.parse(localStorage.getItem(OPENING_DRAFT_KEY));
  return saved?.version===1&&isRecord(saved.fields)&&opponentMatchesEntry(saved.opponentName)?saved:null;
 }catch(error){return null}
}
function captureOpeningDraftFields(){
 const fields=Object.fromEntries(openingDraftFields.flatMap(id=>{
  const value=$(id)?.value;
  return typeof value==="string"?[[id,value]]:[];
 }));
 fields.ssAutoLibero=$("ssAutoLibero").checked;
 if($("ssOppAutoLibero"))fields.ssOppAutoLibero=$("ssOppAutoLibero").checked;
 return fields;
}
function saveOpeningDraft(){
 if(st.started||invalidLocalSave||!$("openingLineups")?.tagName)return true;
 if(storedGameStarted())return true;
 const fields=captureOpeningDraftFields(),evvJerseys=openingDraftJerseys??st.evvJerseys;
 const signature=JSON.stringify([fields,evvJerseys]);
 if(signature===openingDraftBaseline)return true;
 const status=$("ssDraftStatus");
 try{
  localStorage.setItem(OPENING_DRAFT_KEY,JSON.stringify({version:1,opponentName:gameEntry?.name||fields.oppName||"",
   set:setupFirstSet(),fields,evvJerseys}));
  openingDraftBaseline=signature;
  if(status)status.textContent="Entwurf auf diesem Gerät gespeichert.";
  return true;
 }catch(error){
  if(status)status.textContent="Entwurf konnte auf diesem Gerät nicht gespeichert werden.";
  return false;
 }
}
function clearOpeningDraft(){
 openingDraftJerseys=null;
 try{localStorage.removeItem?.(OPENING_DRAFT_KEY)}catch(error){/* A stored game takes precedence over its draft. */}
}
function openingServePreview(){
 const field=$("ssServeChoice");
 if(!field)return;
 const serving=field.value,known=serving==="EVV"||serving==="Gegner";
 $("ssStart").disabled=!known;
 serveDraftPreview("ssServePreview","ss",known?serving==="EVV":null,
  {set:setupFirstSet(),liberos:liberoSlotIds().filter(Boolean),enabled:$("ssAutoLibero").checked});
 gkRefresh("ss");
}
function setupOpeningLineups(openingDraft,allowSchmidtProposal){
 const controls=$("startSix");
 if(!controls?.insertAdjacentHTML)return;
 const team=readOpponentTeam(null,{liberos:[]});
 const guided=schmidtOpening();
 const proposeR2=guided&&allowSchmidtProposal&&!openingDraft;
 const title=$("setupHeading"),rotation=$("startRotation").closest("label"),extra=$("ssOpeningDetails");
 $("setup").classList.toggle("guided-opening",guided);
 $("openingLineups")?.remove();
 const firstSet=`<label>Erfassung beginnt in<select id="ssFirstSet" aria-controls="ssPriorFields"><option value="1">Satz 1</option><option value="2"${st.set===2?" selected":""}>Satz 2</option></select></label>`;
 const prior=`<section id="ssPriorFields"${st.set===2?"":" hidden"}>
   <h3>Satz 1 · optionales Endergebnis</h3>
   <div class="grid2"><label>EVV<input id="ssPriorEvv" inputmode="numeric" type="number" min="0" step="1" placeholder="Offen"></label><label>Gegner<input id="ssPriorOpp" inputmode="numeric" type="number" min="0" step="1" placeholder="Offen"></label></div>
   ${guided?"<button id=\"ssUseSchmidtScore\" type=\"button\">24:26 als Satz-1-Ergebnis übernehmen</button>":""}
   <p class="small" id="ssPriorStatus" role="status">Satz 1: offen. Erfassung beginnt in Satz 2 bei 0:0.</p>
  </section>`;
 const quickButton=gkCardSection("ss","Gegner-Aufstellungskarte","Sechs Nummern · Libero · Zuspieler antippen")+`<div class="oqSetupEntry"><button type="button" id="oppQuickSetup">Gegner schnell erfassen</button><span class="small">Abwehr je Spieler und Schnelleingabe als Text</span></div>`;
 const opponentEditor=`<details id="ssOpponentSetup"><summary>Gegner-Startsechs P1–P6</summary><label>Gegner-App-Rotation<select id="ssOppRot">${rotationOptions(1)}</select></label><div class="grid3">${opponentDraftEditor("ss",team,team.start)}</div></details>`;
 const autoLibero=`<p><label><input id="ssAutoLibero" type="checkbox" checked> EVV-Libero automatisch einsetzen</label></p>`;
 const servingChoice=`<label>Erster Aufschlag<select id="ssServeChoice">${guided?'<option value="">Bitte wählen</option>':""}<option value="Gegner">Gegner</option><option value="EVV">EVV</option></select></label>`;
 const previewBox='<div id="ssServePreview"></div>';
 const status=`<p class="small" id="ssDraftStatus" role="status">${openingDraft?"Gespeicherten Entwurf geöffnet.":"Änderungen werden als Entwurf auf diesem Gerät gespeichert."}</p>`;
 const startButton='<button id="ssStart" class="primary" type="button">Satz starten</button>';
 if(guided){
  title.closest(".sectionTitle").insertAdjacentHTML("afterend",`<div id="openingLineups">
   <p class="opening-guide">${proposeR2?"R2 ist als Vorschlag gewählt. ":""}Startplätze und Aufschlag prüfen.</p>
   <div id="ssPrimaryControls" class="guided-opening-controls">${servingChoice}</div>
   ${previewBox}${quickButton}<div class="guided-opening-start">${startButton}${status}</div>
   ${opponentEditor}${prior}
   <details id="ssAdvancedSetup"><summary>Libero und Gegner-Grunddaten</summary>${firstSet}${autoLibero}</details>
  </div>`);
  $("ssPrimaryControls").prepend(rotation);
  $("ssAdvancedSetup").append(extra);
  $("ssStartPositions").before($("ssEvvStartTitle"));
 }else{
  controls.insertAdjacentHTML("afterend",`<div id="openingLineups">${firstSet}${prior}${quickButton}${opponentEditor}${autoLibero}${servingChoice}${previewBox}${status}${startButton}</div>`);
 }
 $("startRotation").value=`R${st.rot}`;
 if(openingDraft){
  for(const id of openingDraftFields){
   const value=openingDraft.fields[id];
   if(typeof value==="string"&&!(gameEntry&&id==="oppName"))$(id).value=value;
  }
  setupLiberoSelectors(openingDraft.fields.evvLiberoOnCourt);
  if(typeof openingDraft.fields.ssAutoLibero==="boolean")$("ssAutoLibero").checked=openingDraft.fields.ssAutoLibero;
 if(typeof openingDraft.fields.ssOppAutoLibero==="boolean"&&$("ssOppAutoLibero"))$("ssOppAutoLibero").checked=openingDraft.fields.ssOppAutoLibero;
 }else if(proposeR2){
  rotateDraftControls(["ssP","ssR"],st.rot,2);
  $("startRotation").value="R2";
 }
 const priorStatus=()=>{
  const result=readPriorSetResult(setupFirstSet());
  $("ssPriorStatus").textContent=result?`Satz 1: nur Ergebnis ${result.e}:${result.o}. Erfassung beginnt in Satz 2 bei 0:0.`:
   result===null?"Satz 1: offen. Erfassung beginnt in Satz 2 bei 0:0.":"Satz 1: beide Felder leer lassen oder ein gültiges Endergebnis eingeben.";
 };
 const renderOpeningSet=()=>{
  const set=setupFirstSet();
  if(guided)title.textContent=`Satz ${set} vorbereiten · ${gameEntry.name}`;
  $("ssPriorFields").hidden=set!==2;
  if(!st.started)$("setBadge").textContent=`S${set}`;
  $("ssStart").textContent=`Satz ${set} starten`;
  priorStatus();openingServePreview();
 };
 $("oppQuickSetup").onclick=opponentQuickEntry;
 $("ssFirstSet").onchange=renderOpeningSet;
 $("ssPriorEvv").oninput=priorStatus;
 $("ssPriorOpp").oninput=priorStatus;
 if(guided)$("ssUseSchmidtScore").onclick=()=>{
  $("ssPriorEvv").value="24";$("ssPriorOpp").value="26";
  priorStatus();saveOpeningDraft();
 };
 bindOpponentDraft("ss",team,openingServePreview);
 let ownRot=Number($("startRotation").value.slice(1))||1,oppRot=Number($("ssOppRot").value)||1;
 $("startRotation").onchange=()=>{
  const rotation=Number($("startRotation").value.slice(1));
  rotateDraftControls(["ssP","ssR"],ownRot,rotation);ownRot=rotation;openingServePreview();
  if(!st.started)$("rotationBadge").textContent=`EVV R${rotation}`;
 };
 $("ssOppRot").onchange=()=>{
  const rotation=Number($("ssOppRot").value);
  rotateDraftControls(["ssOpp","ssOppNumber","ssOppRole"],oppRot,rotation);oppRot=rotation;openingServePreview();
 };
 $("ssServeChoice").onchange=openingServePreview;
 $("ssStart").onclick=()=>{
  const serving=$("ssServeChoice").value;
  if(serving==="EVV"||serving==="Gegner")start(serving==="EVV");
 };
 $("ssAutoLibero").onchange=openingServePreview;
 for(const id of ["evvLiberoOnCourt","evvLiberoReplaces"])if($(id))$(id).onchange=openingServePreview;
 for(const id of ["evvLiberoSlot1","evvLiberoSlot2"])if($(id))$(id).onchange=()=>{
  setupLiberoSelectors($("evvLiberoOnCourt").value);openingServePreview();
 };
 $("setup").oninput=saveOpeningDraft;
 $("setup").onchange=saveOpeningDraft;
 if($("ssOppAutoLibero"))$("ssOppAutoLibero").addEventListener?.("change",()=>gkRefresh("ss"));
 gkInit("ss");
 renderOpeningSet();
 gkRender("ss");
 openingDraftBaseline=JSON.stringify([captureOpeningDraftFields(),openingDraftJerseys??st.evvJerseys]);
}
function confirmedLineups(){
 const team=opponentTeam(),confirmed=st.setStart?.confirmed;
 if(isRecord(confirmed)&&validLineup(confirmed.lineup)&&isRecord(confirmed.roles)&&validRotation(confirmed.rot)&&
  validRotation(confirmed.oppRot)&&typeof confirmed.serving==="boolean"&&Array.isArray(confirmed.opponentLineup)&&
  confirmed.opponentLineup.length===6&&new Set(confirmed.opponentLineup).size===6&&confirmed.opponentLineup.every(id=>Object.hasOwn(team.players,id)))return confirmed;
 return {
  lineup:st.setStart?.lineup||st.lineup,roles:st.setStart?.roles||st.roles,rot:st.setStart?.rot||st.rot,
  opponentLineup:team.start,oppRot:st.setStart?.oppRot||1,serving:st.setStart?.serving??st.serving,
 };
}
function existingStarters(previous,current,eligible){
 const kept=new Set(previous.filter(eligible));
 return previous.map((id,i)=>{
  if(eligible(id))return id;
  const replacement=[current[i],...current].find(candidate=>eligible(candidate)&&!kept.has(candidate));
  if(replacement)kept.add(replacement);
  return replacement;
 });
}
function lineupDialog(prefix,configuration,onConfirm){
 const {title,description,button,set,team,own,other,roles,current}=configuration;
 let {rot,oppRot,serving}=configuration;
 const corrections=prefix==="cs"?st.events.filter(event=>event.type==="lineupCorrection"&&event.set===st.set):[];
 const log=corrections.length?`<details><summary>Korrekturprotokoll · ${corrections.length}</summary><ul>${corrections.map(event=>`<li>${esc(event.score)} · ${event.scope==="documentedStart"?"Abgeleitete Startfolge":event.opening?"Startaufstellung":"Ab diesem Spielstand"} · EVV R${esc(event.after?.rot)} / Gegner R${esc(event.after?.oppRot)} · Aufschlag ${event.after?.serving?"EVV":"Gegner"}</li>`).join("")}</ul></details>`:"";
 modal(`<h2>${esc(title)}</h2><p class="small">${esc(description)}</p>${log}
  ${prefix==="cs"&&current&&st.rallies.length?'<button id="reviewStartingServe" type="button">Frühere abgeleitete Aufschlagfolge prüfen</button>':""}
  <div id="${prefix}ServePreview"></div>
  <label>${current?"Nächster Aufschlag":"Erster Aufschlag"}<select id="${prefix}ServeChoice"><option value="Gegner"${serving?"":" selected"}>${esc(opponent.name)}</option><option value="EVV"${serving?" selected":""}>EVV</option></select></label>
  ${prefix==="ns"?gkCardSection("ns",`${opponent.name} · Aufstellungskarte`,"Vorsatz übernommen · Zelle antippen zum Ändern"):""}
  <div class="grid2">
   <section><h3>EVV · P1–P6</h3><label>EVV-App-Rotation<select id="${prefix}Rot">${rotationOptions(rot)}</select></label><div class="grid2">${lineupEditor(prefix,own,roles)}</div></section>
   <section>${prefix==="ns"?"":`<h3>${esc(opponent.name)} · P1–P6</h3>`}<label>Gegner-App-Rotation<select id="${prefix}OppRot">${rotationOptions(oppRot)}</select></label>${prefix==="ns"?`<details id="nsOpponentDetails"><summary>Gegner-Startsechs P1–P6 · Spieler wählen</summary>`:""}<div class="grid2">${opponentDraftEditor(prefix,team,other)}</div>${prefix==="ns"?"</details>":""}</section>
  </div>
  <div class="grid2"><button id="${prefix}Cancel">Abbrechen</button><button id="${prefix}Start" class="primary">${esc(button)}</button></div>`);
 if(prefix==="cs"&&current&&st.rallies.length)$("reviewStartingServe").onclick=reviewStartingServe;
 // Rotationsauswahl mit Zuspielerposition und Läufer beschriften, damit „Läufer II“ direkt wählbar ist.
 const roman=["","I","II","III","IV","V","VI"];
 const labelRotations=(selectId,rolePrefix,currentRot)=>{
  const select=$(selectId);if(!select?.options||typeof select.options[Symbol.iterator]!=="function")return;
  const setterIndex=[0,1,2,3,4,5].findIndex(index=>$(rolePrefix+index)?.value==="Z");
  [...select.options].forEach(option=>{
   const target=Number(option.value);if(!target)return;
   if(setterIndex<0){option.textContent=`R${target}`;return}
   const position=((setterIndex-(target-currentRot))%6+6)%6+1;
   option.textContent=`R${target} · Zuspieler P${position} · Läufer ${roman[position]}`;
  });
 };
 const preview=()=>{
  serveDraftPreview(prefix+"ServePreview",prefix,serving,{set,enabled:!current&&st.evvLiberoAuto});
  labelRotations(prefix+"Rot",prefix+"R",rot);
  labelRotations(prefix+"OppRot",prefix+"OppRole",oppRot);
  gkRefresh(prefix);
 };
 bindOpponentDraft(prefix,team,preview);
 // Rollenänderung (z. B. Zuspieler neu gesetzt) aktualisiert die Läufer-Beschriftung.
 [0,1,2,3,4,5].forEach(index=>{const role=$(prefix+"R"+index);if(role)role.addEventListener("change",preview)});
 $(prefix+"Rot").onchange=()=>{
  const selected=Number($(prefix+"Rot").value);
  rotateDraftControls([prefix+"P",prefix+"R"],rot,selected);rot=selected;preview();
 };
 $(prefix+"OppRot").onchange=()=>{
  const selected=Number($(prefix+"OppRot").value);
  gkCommitPending(prefix);
  rotateDraftControls([prefix+"Opp",prefix+"OppNumber",prefix+"OppRole"],oppRot,selected);oppRot=selected;preview();
 };
 $(prefix+"ServeChoice").onchange=()=>{serving=$(prefix+"ServeChoice").value==="EVV";preview()};
 $(prefix+"Cancel").onclick=closeModal;
 if(prefix==="ns"){gkInit("ns",{team});$("modalBox").classList.add("gkModal")}
 $(prefix+"Start").onclick=()=>{
  gkCommitPending(prefix);
  const picked=readLineupEditor(prefix);if(!picked)return;
  const away=readOpponentDraft(prefix,team,other);if(!away)return;
  if(prefix==="ns"&&!gkApplyNextSetLiberos(away.team))return;
  if(!validRotation(rot)||!validRotation(oppRot))return toast("Gültige Rotation auswählen");
  onConfirm({picked,away,rot,oppRot,serving});
 };
 preview();
}
function setOpeningLineups({picked,away,rot,oppRot,serving},recordLibero=true,automatic=true){
 st.lineup=picked.ids;st.roles=picked.roles;st.rot=rot;st.oppRot=oppRot;st.serving=serving;
 st.liberoActive=false;st.liberoOnCourt="";st.liberoReplacedId="";st.liberoPendingReturn=false;
 st.receiveIds=[];st.receivePlans={};
 st.opponentTeam=away.team;nextOpponentSet(away.ids);
 st.subPairs={};st.subCount=0;st.subUsed=[];
 st.setStart={rot,oppRot,serving,lineup:picked.ids.slice(),roles:{...picked.roles}};
 if(automatic&&typeof applyAutomaticEvvLibero==="function")applyAutomaticEvvLibero("setStart",{record:recordLibero});
 if(automatic)applyAutomaticOpponentLibero();
}
function prepareNextSet(){
 if(!canStartNextSet())return toast("Kein Satzwechsel möglich");
 const next=st.set+1, previous=confirmedLineups(), team=opponentTeam();
 const own=existingStarters(previous.lineup,st.lineup,id=>!!byId(id)&&!registeredLiberos("EVV").includes(id));
 const other=existingStarters(previous.opponentLineup,team.lineup,id=>!!team.players[id]&&!registeredLiberos("Gegner").includes(id));
 if(!validLineup(own)||other.some(id=>!id))return toast("Vorherige Startsechs kann nicht übernommen werden");
 const roles=Object.fromEntries(own.map((id,i)=>[id,previous.roles[previous.lineup[i]]]));
 lineupDialog("ns",{title:`Satz ${next} vorbereiten`,description:"Vorschlag aus der bestätigten Startaufstellung des letzten Satzes. Eine Rotationsänderung verschiebt die sechs Plätze.",button:"Satz starten",set:next,team,own,other,roles,rot:previous.rot,oppRot:previous.oppRot,serving:!previous.serving},prepared=>{
  if(!canStartNextSet())return toast("Kein Satzwechsel möglich");
  const teams=archiveTeams();
  const start={roles:clone(previous.roles),serving:previous.serving,...(st.setStart?.confirmed?{confirmed:clone(previous)}:{})};
  st.sets.push({set:st.set,e:st.e,o:st.o,teams,serving:st.serving,rallies:clone(st.rallies),marks:clone(st.marks),start,events:clone(st.events.filter(x=>Number(x.set)===st.set))});
  st.set=next;st.e=0;st.o=0;st.setEnded=false;st.matchEnded=false;
  st.rallies=[];st.rallyUndo=[];st.marks=[];
  setOpeningLineups(prepared);
  const liberoNote=gkStates.ns?.removedNote||"";
  draft={};clearDraftHistory();pendingMark=null;tab="rally";view="live";closeModal();render();toast(`Satz ${next} gestartet${liberoNote}`);
 });
}

const lineupCorrectionFields=["lineup","roles","rot","oppRot","serving","setStart","opponentTeam","liberoActive","liberoOnCourt","liberoReplacedId","liberoPendingReturn","receiveIds","receivePlans","subPairs","subCount","subUsed"];
const historicalServeFields=["rotation","opponentRotation","servingBefore","evvSetterPosition","derivedServe","phase"];
function replayStartingServe(prepared){
 const interrupted=st.events.some(event=>(event.set===st.set||!Number.isInteger(event.set))&&
  (["penalty","scoreCorrection","sub","libero","liberoRedesignation","liberoUnavailable","liberoExpulsion"].includes(event.type)||
   (event.type==="lineupCorrection"&&!event.opening)));
 if(interrupted||st.subCount||st.opponentTeam.subCount||st.liberoOnCourt||(st.opponentTeam.replacement&&!st.opponentLiberoAuto)){
  return {issue:"Zuordnung offen. Wechsel, Libero-Ereignisse oder Korrekturen im laufenden Satz unterbrechen die belegte Folge ab Satzbeginn."};
 }
 const {picked,away}=prepared;
 if(away.ids.some(id=>!away.team.players[id].number))return {issue:"Zuordnung offen. Die sechs Gegner-Trikotnummern müssen für diesen Abschnitt belegt sein."};
 let {rot,oppRot,serving}=prepared;
 let e=0,o=0;
 const rows=[];
 const setter=picked.ids.find(id=>picked.roles[id]==="Z");
 for(const rally of st.rallies){
  const score=`${e}:${o}`;
  if(rally.before!==score||!["EVV","Gegner"].includes(rally.winner))return {issue:`Zuordnung offen. Der Ballwechsel ab ${score} fehlt oder ist unvollständig.`};
  const side=serving?"EVV":"Gegner";
  const playerId=serving?picked.ids[rotationSteps(prepared.rot,rot)]:away.ids[rotationSteps(prepared.oppRot,oppRot)];
  const player=serving?nm(playerId):`#${away.team.players[playerId].number}`;
  const observed=(rally.chain||[]).filter(contact=>contact.type==="Serve");
  const conflict=observed.some(contact=>contact.side!==side||
   (serving&&contact.player&&byId(contact.player)&&contact.player!==playerId)||
   (!serving&&contact.playerId&&contact.playerId!==playerId)||
   (!serving&&!contact.playerId&&cleanOpponentNumber(contact.player)&&cleanOpponentNumber(contact.player)!==away.team.players[playerId].number));
  if(conflict){
   return {issue:`Zuordnung offen. Der beobachtete Aufschlag bei ${score} widerspricht dem eingegebenen Satzstart.`};
  }
  const evvSetterPosition=rulePosition(picked.ids,setter,prepared.rot,rot);
  const derivedServe={side,playerId,player,position:1};
  const row={score,observed:observed.length>0,player,rotation:rot,opponentRotation:oppRot,servingBefore:serving,evvSetterPosition,derivedServe};
  if(!(rally.chain||[]).length&&rally.phase===(rally.servingBefore?"K2":"K1"))row.phase=serving?"K2":"K1";
  rows.push(row);
  if(rally.winner==="EVV"){
   e++;if(!serving){serving=true;rot=ROT_NEXT[rot]}
  }else{
   o++;if(serving){serving=false;oppRot=ROT_NEXT[oppRot]}
  }
  if(rally.after!==`${e}:${o}`)return {issue:`Zuordnung offen. Die Punktfolge ab ${score} ist unvollständig.`};
 }
 if(e!==st.e||o!==st.o)return {issue:"Zuordnung offen. Der Spielstand ist nicht vollständig durch Ballwechsel belegt."};
 return {rows,rot,oppRot,serving};
}
function reviewStartingServe(){
 if(!canRecordBetweenRallies()||!st.rallies.length)return;
 const confirmed=confirmedLineups(),team=opponentTeam();
 lineupDialog("hs",{title:`Satz ${st.set} · Aufschlag ab Satzbeginn prüfen`,description:"Die tatsächliche Startsechs und das erste Aufschlagrecht eingeben. Die App prüft die komplette dokumentierte Folge vor dem Übernehmen.",button:"Folge berechnen",set:st.set,team,own:confirmed.lineup,other:confirmed.opponentLineup,roles:confirmed.roles,
  rot:confirmed.rot,oppRot:confirmed.oppRot,serving:confirmed.serving},prepared=>{
  const replay=replayStartingServe(prepared);
  const rows=replay.rows?.map(row=>`<tr><td>${row.score}</td><td>${row.servingBefore?"EVV":"Gegner"} ${esc(row.player)}</td><td>R${row.rotation} / R${row.opponentRotation}</td><td>${row.observed?"Beobachtung bleibt":"Abgeleitet"}</td></tr>`).join("");
  modal(`<h2>Satz ${st.set} · berechnete Aufschlagfolge</h2>${replay.issue?`<p role="status">${esc(replay.issue)}</p>`:`<p>Abgeleitete Aufschläger und Rotationen ${replay.rows.length} belegter Ballwechsel. Beobachtete Aktionen, ihre Spieler-IDs und Punkte bleiben erhalten.</p><table class="statsTable"><thead><tr><th>Vor dem Ball</th><th>Aufschlag</th><th>EVV / Gegner</th><th>Zuordnung</th></tr></thead><tbody>${rows}</tbody></table><button id="hsApply" class="primary">Abgeleitete Folge übernehmen</button>`}<button id="hsBack">Zur Satzkorrektur</button>`);
  $("hsBack").onclick=correctLineup;
  if(replay.issue)return;
  $("hsApply").onclick=()=>{
   if(!canRecordBetweenRallies())return;
   const verified=replayStartingServe(prepared);if(verified.issue)return toast(verified.issue);
   const before=clone(Object.fromEntries(lineupCorrectionFields.map(key=>[key,st[key]])));
   const history=st.rallies.map(rally=>Object.fromEntries(historicalServeFields.filter(key=>Object.hasOwn(rally,key)).map(key=>[key,rally[key]])));
   setOpeningLineups(prepared,false,false);
   st.rot=verified.rot;st.oppRot=verified.oppRot;st.serving=verified.serving;
   for(const [index,row] of verified.rows.entries()){
    for(const key of historicalServeFields)if(Object.hasOwn(row,key))st.rallies[index][key]=row[key];
   }
   st.events.push({type:"lineupCorrection",set:st.set,rally:st.rallies.length,score:`${st.e}:${st.o}`,opening:false,scope:"documentedStart",before,history,
    after:{rot:st.rot,oppRot:st.oppRot,serving:st.serving,lineup:st.lineup.slice(),opponentLineup:st.opponentTeam.start.slice()}});
   closeModal();render();toast("Abgeleitete Aufschlagfolge übernommen");
  };
 });
}
function correctLineup(){
 if(!canRecordBetweenRallies())return toast("Satzaufstellung nur zwischen Ballwechseln korrigieren");
 const opening=st.e===0&&st.o===0&&!st.rallies.length&&!st.events.some(event=>event.set===st.set&&["sub","penalty","scoreCorrection"].includes(event.type));
 const team=opponentTeam();
 const own=RULE_POSITIONS.map(position=>st.lineup.find(id=>courtPos(id)===position));
 const other=RULE_POSITIONS.map(position=>team.lineup[opponentSlot(position)-1]);
 const score=`${st.e}:${st.o}`;
 const confirmed=clone(confirmedLineups());
 const description=opening?"Die korrigierten Plätze ersetzen die Startaufstellung vor dem ersten Ball.":
  `Ab ${score}: Vorschau für den nächsten Ball. ${st.rallies.length} erfasste Ballwechsel und ihre beobachteten Zuordnungen bleiben erhalten. Frühere fehlende Zuordnungen bleiben offen.`;
 lineupDialog("cs",{title:`Satz ${st.set} · Aufstellung korrigieren`,description,button:"Korrektur übernehmen",set:st.set,
  current:!opening,team,own,other,roles:st.roles,rot:st.rot,oppRot:st.oppRot,serving:st.serving},prepared=>{
  if(!canRecordBetweenRallies())return toast("Satzaufstellung nur zwischen Ballwechseln korrigieren");
  const {picked,away,rot,oppRot,serving}=prepared;
  const before=clone(Object.fromEntries(lineupCorrectionFields.map(key=>[key,st[key]])));
  if(opening)setOpeningLineups(prepared,false);
  else {
   const ownStart=picked.ids.map(id=>st.subPairs[id]||id),oppStart=away.ids.map(id=>team.pairs[id]||id);
   const usedOwnOffered=st.subUsed.some(id=>st.setStart.lineup.includes(id)&&!ownStart.includes(id));
   const usedAwayOffered=team.used.some(id=>team.start.includes(id)&&!oppStart.includes(id));
   if(usedOwnOffered||usedAwayOffered||!validLineup(ownStart)||new Set(oppStart).size!==6||
     !validateSubState(ownStart,picked.ids,st.subPairs,st.subUsed,st.subCount)||
     !validateSubState(oppStart,away.ids,team.pairs,team.used,team.subCount)){
    return toast("Korrektur würde einen schon erfassten Wechselpartner entfernen. Wechsel zuerst prüfen.");
   }
   const startRoles=Object.fromEntries(ownStart.map((id,i)=>[id,picked.roles[picked.ids[i]]]));
   st.lineup=picked.ids;st.roles=picked.roles;st.rot=rot;st.oppRot=oppRot;st.serving=serving;
   st.setStart={...st.setStart,rot,oppRot,lineup:ownStart,roles:startRoles,confirmed};
   st.opponentTeam={...away.team,start:oppStart,lineup:away.ids};
   if(team.replacement&&away.ids.includes(team.replacement.replaced)){
    const position=away.ids.indexOf(team.replacement.replaced)+1;
    st.opponentTeam.replacement={...team.replacement,pending:!opponentLiberoEligible(position)};
   }else st.opponentTeam.replacement=null;
   // Automatik-Ersetzung passt zur alten Folge: verwerfen und für die korrigierte Aufstellung neu bestimmen.
   if(st.opponentLiberoAuto){st.opponentTeam.replacement=null;applyAutomaticOpponentLibero();}
   if(st.liberoReplacedId&&!picked.ids.includes(st.liberoReplacedId)){
    st.liberoOnCourt="";st.liberoReplacedId="";st.liberoActive=false;st.liberoPendingReturn=false;
   }else if(st.liberoOnCourt){
    st.liberoActive=liberoEligible();st.liberoPendingReturn=!st.liberoActive;
   }
  }
  st.events.push({type:"lineupCorrection",set:st.set,rally:st.rallies.length,score,opening,before,
   after:{rot,oppRot,serving,lineup:picked.ids.slice(),opponentLineup:away.ids.slice(),libero:st.liberoOnCourt,replaced:st.liberoReplacedId}});
  closeModal();render();toast("Satzaufstellung korrigiert");
 });
}
function undoLineupCorrection(event){
 if(event?.type!=="lineupCorrection"||event.set!==st.set||event.rally!==st.rallies.length||event.score!==`${st.e}:${st.o}`||!isRecord(event.before))return false;
 const restore=Object.fromEntries(lineupCorrectionFields.map(key=>[key,event.before[key]]));
 try{
  if(!validRotation(restore.rot)||!validRotation(restore.oppRot)||typeof restore.serving!=="boolean"||!isRecord(restore.setStart))return false;
  const match=validatedMatch({...st,...restore});
  readOpponentTeam(restore.opponentTeam,opponent,redesignations(match.events,"Gegner"));
 }catch{return false}
 if(event.scope==="documentedStart"){
  if(!Array.isArray(event.history)||event.history.length!==st.rallies.length||!event.history.every(isRecord))return false;
  for(const [index,fields] of event.history.entries()){
   for(const key of historicalServeFields){
    if(Object.hasOwn(fields,key))st.rallies[index][key]=fields[key];
    else delete st.rallies[index][key];
   }
  }
 }
 Object.assign(st,restore);
 return true;
}

function bindFocusToggle(){
 const more=$("extraActions");
 if(!more?.insertAdjacentHTML)return;
 more.insertAdjacentHTML("afterbegin",`<button id="focusToggle" type="button" aria-pressed="${focusMode}">Fokus-Modus: ${focusMode?"an":"aus"}</button>`);
 $("focusToggle").onclick=()=>{
  focusMode=!focusMode;
  try{localStorage.setItem("qs.focusMode",focusMode?"1":"0")}catch(error){}
  $("focusToggle").textContent=`Fokus-Modus: ${focusMode?"an":"aus"}`;
  $("focusToggle").setAttribute("aria-pressed",String(focusMode));
  renderLiveContext();
  toast(focusMode?"Fokus-Modus: nur Scouting im Blick":"Alle Live-Bereiche sichtbar");
 };
}
function bindLineupCorrection(){
 const more=$("extraActions");
 if(!more?.insertAdjacentHTML)return;
 more.insertAdjacentHTML("afterbegin",'<button id="correctLineup" type="button">Satzaufstellung korrigieren</button>');
 $("correctLineup").onclick=correctLineup;
}

// ---------------------------------------------------------------- Kader (dev.13)
// Kaderpflege, Einfügen aus SAMS-Spielberichtsbögen und Aufstellen per Antippen im Setup.
const KADER_ROLE_LABELS={AA:"AA",MB:"MB",D:"D",Z:"Z",L:"L","":"Rolle offen"};
function simpleRole(role){return KADER_API?.normalizeRole(role)||""}
function storeKader(next){
 kader=KADER_API.saveKader(kaderStorage(),next);
 applyKaderToRoster();
 guardMatchRoles();
 syncKaderNumbersIntoGame();
 return kader;
}
// Aktuelle EVV-Liste als Kader-Zeilen (beim ersten Öffnen aus der festen Liste und den Spielnummern).
function evvKaderRows(){
 return roster.filter(player=>BASE_IDS.has(player.id)||kaderEntry(player.id)).map(player=>{
  const entry=kaderEntry(player.id);
  const number=entry?entry.number:(jersey(player.id)==="?"?"":jersey(player.id));
  return {id:player.id,number,name:entry?.name||player.name,role:entry?.role||simpleRole(player.role),active:entry?entry.active!==false:!player.inactive};
 });
}
// Trikotnummern für den Satzstart aus dem Kader: inaktive Spieler bleiben ohne Nummer.
function kaderJerseys(){
 return validatedEvvJerseys(id=>{
  const entry=kaderEntry(id);
  if(entry)return entry.active===false?"?":entry.number||"?";
  return byId(id)?.inactive?"?":jersey(id,false);
 });
}
// Neue Kaderspieler bekommen im laufenden Spiel ihre Kadernummer, wenn sie dort frei ist.
function syncKaderNumbersIntoGame(){
 if(!st.started||!kader)return;
 const used=new Set(roster.map(player=>jersey(player.id,false)).filter(number=>number!=="?"));
 const next={...st.evvJerseys};
 for(const entry of kader.evv){
  if(entry.active===false||!entry.number||jersey(entry.id,false)!=="?"||used.has(entry.number))continue;
  next[entry.id]=entry.number;used.add(entry.number);
 }
 try{st.evvJerseys=validatedEvvJerseys(id=>next[id]??jersey(id,false))}catch(error){/* Nummern bleiben wie im Spiel. */}
}
function kaderClubs(){return kader?Object.entries(kader.clubs).sort((a,b)=>a[1].name.localeCompare(b[1].name,"de")):[]}
function currentClubKey(){
 const name=st.started?opponent.name:($("oppName")?.value||opponent.name);
 const key=KADER_API?.clubKey(name);
 return key&&kader?.clubs[key]?key:"";
}
function clubPlayerName(number,key=currentClubKey()){
 const player=key&&number?kader?.clubs[key]?.players.find(entry=>entry.number===String(number)):null;
 return player?.name||"";
}
function bindKaderButton(){
 const more=$("extraActions");
 if(!KADER_API||!more?.insertAdjacentHTML)return;
 more.insertAdjacentHTML("afterbegin",'<button id="kaderMore" type="button">Kader</button>');
 $("kaderMore").onclick=()=>openKader();
}

// ---- Kader-Dialog
let kaderView={team:"EVV",club:"",rows:null,dirty:false,parsed:null};
function openKader(team=kaderView.team,club){
 if(!KADER_API)return;
 kaderView={team,club:club??(team==="Gegner"?(currentClubKey()||kaderClubs()[0]?.[0]||""):""),rows:null,dirty:false,parsed:null};
 renderKaderDialog();
}
function kaderRowsFor(){
 if(kaderView.rows)return kaderView.rows;
 if(kaderView.team==="EVV")return kaderView.rows=evvKaderRows();
 const club=kader.clubs[kaderView.club];
 return kaderView.rows=club?club.players.map(player=>({...player})):[];
}
function kaderRoleSelect(id,value,team){
 const roles=["",...KADER_API.ROLES];
 return `<select id="${id}" aria-label="Rolle">${roles.map(role=>`<option value="${role}"${role===value?" selected":""}>${role||"Offen"}</option>`).join("")}</select>`;
}
function renderKaderDialog(){
 const team=kaderView.team,rows=kaderRowsFor();
 const clubs=kaderClubs();
 const clubPicker=team==="Gegner"?`<div class="kader-club"><label>Verein<select id="kaderClubSelect">${clubs.map(([key,club])=>`<option value="${esc(key)}"${key===kaderView.club?" selected":""}>${esc(club.name)}</option>`).join("")}<option value=""${kaderView.club?"":" selected"}>Neuer Verein …</option></select></label><label>Vereinsname<input id="kaderClubName" maxlength="60" placeholder="z. B. TuS Musterstadt" value="${esc(kader.clubs[kaderView.club]?.name||(kaderView.club?"":($("oppName")?.value&&$("oppName").value!=="Gegner"?$("oppName").value:"")))}"></label></div>`:"";
 const body=rows.map((row,i)=>`<tr data-kader-row="${i}"><td><input id="kaderNr${i}" aria-label="Nummer" inputmode="numeric" maxlength="3" value="${esc(row.number)}"></td><td><input id="kaderName${i}" aria-label="Name" maxlength="45" value="${esc(row.name)}"></td><td>${kaderRoleSelect("kaderRole"+i,row.role)}</td><td><label class="kader-check"><input id="kaderActive${i}" type="checkbox"${row.active!==false?" checked":""}><span>aktiv</span></label></td><td>${team==="EVV"&&BASE_IDS.has(row.id)?"":`<button type="button" class="kader-remove" data-kader-remove="${i}" aria-label="Spieler entfernen">✕</button>`}</td></tr>`).join("");
 modal(`<h2>Kader</h2><div class="kader-switch" role="group" aria-label="Mannschaft"><button type="button" data-kader-team="EVV" aria-pressed="${team==="EVV"}" class="${team==="EVV"?"primary":""}">EVV</button><button type="button" data-kader-team="Gegner" aria-pressed="${team==="Gegner"}" class="${team==="Gegner"?"primary":""}">Gegner</button></div>
  ${clubPicker}
  <p class="small">Geräteweit gespeichert. Inaktive Spieler erscheinen nicht im Setup und nicht auf der Bank.${team==="EVV"?" Feste EVV-Spieler lassen sich nur inaktiv setzen, damit alte Spielstände gültig bleiben.":""}</p>
  <div class="kader-table-wrap"><table class="kader-table"><thead><tr><th>Nr.</th><th>Name</th><th>Rolle</th><th>Status</th><th></th></tr></thead><tbody>${body||'<tr><td colspan="5" class="small">Noch keine Spieler.</td></tr>'}</tbody></table></div>
  <p id="kaderError" role="alert" class="small"></p>
  <div class="grid2"><button type="button" id="kaderAdd">+ Spieler</button><button type="button" id="kaderPaste">Aus Spielbericht einfügen</button></div>
  <div class="grid2"><button type="button" id="kaderClose">Schließen</button><button type="button" id="kaderSave" class="primary">Kader speichern</button></div>`);
 document.querySelectorAll("[data-kader-team]").forEach(button=>button.onclick=()=>{
  readKaderRows();
  if(kaderView.dirty&&!confirm("Ungespeicherte Änderungen verwerfen?"))return;
  openKader(button.dataset.kaderTeam);
 });
 const select=$("kaderClubSelect");
 if(select)select.onchange=()=>{kaderView.club=select.value;kaderView.rows=null;kaderView.dirty=false;renderKaderDialog()};
 document.querySelectorAll("[data-kader-remove]").forEach(button=>button.onclick=()=>{
  readKaderRows();kaderView.rows.splice(Number(button.dataset.kaderRemove),1);kaderView.dirty=true;renderKaderDialog();
 });
 $("kaderAdd").onclick=()=>{
  readKaderRows();kaderView.rows.push({number:"",name:"",role:"",active:true});kaderView.dirty=true;renderKaderDialog();
  $("kaderNr"+(kaderView.rows.length-1))?.focus?.();
 };
 $("kaderPaste").onclick=()=>{readKaderRows();renderKaderPaste()};
 $("kaderClose").onclick=()=>{readKaderRows();if(kaderView.dirty&&!confirm("Ungespeicherte Änderungen verwerfen?"))return;closeModal()};
 $("kaderSave").onclick=()=>{readKaderRows();saveKaderRows()};
 $("modalBox").oninput=()=>{kaderView.dirty=true};
}
function readKaderRows(){
 const rows=kaderView.rows||[];
 rows.forEach((row,i)=>{
  if(!$("kaderNr"+i)?.tagName)return;
  row.number=$("kaderNr"+i).value.trim().replace(/^#/,"");
  row.name=$("kaderName"+i).value.trim();
  row.role=$("kaderRole"+i).value;
  row.active=$("kaderActive"+i).checked;
 });
 return rows;
}
function validKaderRows(rows){
 for(const row of rows){
  if(row.number&&(!/^\d{1,3}$/.test(row.number)||Number(row.number)===0))return `${row.name||"Spieler"}: gültige Nummer eingeben.`;
  if(!row.name&&!row.number)return "Leere Zeile: Nummer oder Name eingeben oder Zeile entfernen.";
 }
 const conflict=KADER_API.evvNumberConflict(rows.map(row=>({...row,number:row.number?String(Number(row.number)):""})));
 return conflict;
}
function saveKaderRows(){
 const rows=kaderView.rows||[],error=validKaderRows(rows);
 if(error){$("kaderError").textContent=error;return false}
 const next=clone(kader);
 if(kaderView.team==="EVV"){
  const used=new Set(rows.filter(row=>row.id).map(row=>row.id));
  next.evv=rows.map(row=>{
   const id=row.id||KADER_API.newPlayerId(row.name||`nr-${row.number}`,used);
   used.add(id);row.id=id;
   return {id,number:row.number?String(Number(row.number)):"",name:row.name||`Nr. ${row.number}`,role:row.role,active:row.active!==false};
  });
  // Entfernte eigene Spieler bleiben als inaktiv erhalten, falls ein Spielstand sie nutzt.
  for(const old of kader.evv)if(!next.evv.some(entry=>entry.id===old.id)&&!BASE_IDS.has(old.id)&&playerInAnyGame(old.id))next.evv.push({...old,active:false});
 }else{
  const name=($("kaderClubName")?.value||"").trim();
  const key=KADER_API.clubKey(name);
  if(!key){$("kaderError").textContent="Vereinsname eingeben.";return false}
  if(kaderView.club&&kaderView.club!==key)delete next.clubs[kaderView.club];
  next.clubs[key]={name,players:rows.map(row=>({number:row.number?String(Number(row.number)):"",name:row.name,role:row.role,active:row.active!==false}))};
  kaderView.club=key;
 }
 try{storeKader(next)}catch(error){$("kaderError").textContent="Kader konnte auf diesem Gerät nicht gespeichert werden.";return false}
 kaderView.rows=null;kaderView.dirty=false;
 afterKaderChange();
 renderKaderDialog();
 toast("Kader gespeichert");
 return true;
}
function playerInAnyGame(id){
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   // Auch der Legacy-Schlüssel evvQuickScoutV77 kann ein Spiel mit diesem Spieler enthalten.
   if((key?.startsWith(DEFAULT_STORE_KEY)||key===LEGACY_STORE_KEY)&&localStorage.getItem(key)?.includes(`"${id}"`))return true;
  }
 }catch(error){return true}
 return roster.some(player=>player.id===id)&&(st.lineup.includes(id)||JSON.stringify(st).includes(`"${id}"`));
}
// Setup mit neuen Kaderdaten aktualisieren, ohne andere Entwurfsfelder zu verlieren.
function afterKaderChange(){
 if(!st.started&&$("openingLineups")?.tagName){
  // Entwurf mit den Kadernummern sichern und das Setup daraus neu aufbauen.
  try{openingDraftJerseys=kaderJerseys()}catch(error){/* bisherige Nummern behalten */}
  openingDraftBaseline=null;
  saveOpeningDraft();
  setupUI({restoreDraft:true});
 }else{
  renderKaderPlacement();
  // Im laufenden Spiel gelten geänderte Kadernummern sofort (IDs bleiben, Nummern sind nur Anzeige).
  if(st.started&&kader){
   const next={...st.evvJerseys};
   for(const entry of kader.evv)if(entry.active!==false&&entry.number&&byId(entry.id))next[entry.id]=String(entry.number);
   try{
    const numbers=validatedEvvJerseys(id=>next[id]??jersey(id,false));
    if(JSON.stringify(numbers)!==JSON.stringify(st.evvJerseys)){st.evvJerseys=numbers;toast("Kadernummern ins laufende Spiel übernommen")}
   }catch(error){toast("Kadernummern nicht übernommen: "+error.message)}
  }
 }
 render(st.started);
}

// ---- Einfügen aus dem Spielbericht
function renderKaderPaste(){
 modal(`<h2>Aus Spielbericht einfügen</h2><p class="small">Mannschaftsliste aus dem SAMS-Spielberichtsbogen (PDF) markieren, kopieren und hier einfügen. Auch einfache Listen wie „7 Müller AA“ oder Tabellen funktionieren.</p>
  <textarea id="kaderPasteText" rows="9" aria-label="Eingefügter Text" placeholder="12 Muster, Max&#10;14 C Beispiel, Ben&#10;A Libero&#10;2 Probe, Paul"></textarea>
  <div class="grid2"><button type="button" id="kaderPasteBack">Zurück</button><button type="button" id="kaderPreview" class="primary">Vorschau</button></div>
  <div id="kaderPreviewBox"></div>`);
 $("kaderPasteBack").onclick=()=>renderKaderDialog();
 $("kaderPreview").onclick=()=>{kaderView.parsed=KADER_API.parseRosterText($("kaderPasteText").value);renderKaderPreview()};
}
function renderKaderPreview(){
 const parsed=kaderView.parsed,box=$("kaderPreviewBox");
 if(!parsed||!box)return;
 const defaultTarget=(team,index)=>{
  if(parsed.teams.length===1)return kaderView.team==="EVV"?"EVV":"Gegner";
  const evv=/erkelenz|evv/i.test(team.name);
  return evv?"EVV":index===parsed.teams.findIndex(t=>!/erkelenz|evv/i.test(t.name))?"Gegner":"";
 };
 const formats={"sams-layout":"SAMS-Spielbericht (Spaltenlayout)",sams:"SAMS-Spielbericht",liste:"Liste"};
 box.innerHTML=`<p class="small">Erkannt: ${esc(formats[parsed.format]||parsed.format)} · ${parsed.teams.length} ${parsed.teams.length===1?"Liste":"Mannschaften"}</p>${parsed.warnings.map(text=>`<p class="kader-warning" role="status">${esc(text)}</p>`).join("")}
  ${parsed.teams.map((team,t)=>`<section class="kader-preview" data-kader-preview="${t}"><h3>${team.side?`Team ${esc(team.side)} · `:""}${esc(team.name)} <span class="small">(${team.players.length} Spieler, ${team.players.filter(p=>p.libero).length} Libero)</span></h3>
   ${kaderAmbiguityNote(team,defaultTarget(team,t))}
   <div class="grid2"><label>Übernehmen in<select id="kaderTarget${t}"><option value="EVV"${defaultTarget(team,t)==="EVV"?" selected":""}>EVV-Kader</option><option value="Gegner"${defaultTarget(team,t)==="Gegner"?" selected":""}>Gegnerkader</option><option value=""${defaultTarget(team,t)===""?" selected":""}>Nicht übernehmen</option></select></label><label>Verein (Gegner)<input id="kaderTargetClub${t}" maxlength="60" value="${esc(team.side||parsed.teams.length>1?team.name:(kader.clubs[kaderView.club]?.name||team.name))}"></label></div>
   <div class="kader-table-wrap"><table class="kader-table"><thead><tr><th>✓</th><th>Nr.</th><th>Name</th><th>Libero</th><th>Rolle</th></tr></thead><tbody>${team.players.map((player,i)=>`<tr><td><input type="checkbox" id="kp${t}-${i}-take" aria-label="Übernehmen"${parsed.teams.length===1&&!team.side&&parsed.warnings.some(w=>w.includes("gemischt"))?"":" checked"}></td><td>${esc(player.number)}${player.captain?' <span class="small">C</span>':""}</td><td><input id="kp${t}-${i}-name" aria-label="Name" maxlength="45" value="${esc(player.name)}"><span class="tiny">${esc(player.fullName)}</span></td><td><input type="checkbox" id="kp${t}-${i}-libero" aria-label="Libero"${player.libero?" checked":""}></td><td>${kaderRoleSelect(`kp${t}-${i}-role`,player.libero?"L":player.role)}</td></tr>`).join("")}</tbody></table></div></section>`).join("")}
  ${parsed.teams.length?'<p id="kaderImportError" role="alert" class="small"></p><button type="button" id="kaderImport" class="primary">Übernehmen</button>':""}`;
 if($("kaderImport"))$("kaderImport").onclick=importParsedKader;
}
// Vorschau: mehrdeutige Namen (z. B. gleiche Vornamen) werden über die Nummer oder neu zugeordnet.
function kaderAmbiguityNote(team,target){
 if(target!=="EVV")return "";
 const list=KADER_API.mergeEvvPlayers(evvKaderRows(),team.players).report.ambiguous||[];
 return list.length?`<p class="kader-warning" role="status" data-kader-ambiguous>Name nicht eindeutig: ${list.map(esc).join(" · ")}</p>`:"";
}
function importParsedKader(){
 const parsed=kaderView.parsed;
 let next=clone(kader);const messages=[];let lastTarget=null;
 for(const [t,team] of parsed.teams.entries()){
  const target=$("kaderTarget"+t).value;
  if(!target)continue;
  const players=team.players.map((player,i)=>({...player,take:$(`kp${t}-${i}-take`).checked,name:$(`kp${t}-${i}-name`).value.trim()||player.name,
   libero:$(`kp${t}-${i}-libero`).checked,role:$(`kp${t}-${i}-role`).value})).filter(player=>player.take)
   .map(player=>({...player,role:player.libero?"L":player.role==="L"?"":player.role}));
  if(!players.length)continue;
  if(target==="EVV"){
   const merged=KADER_API.mergeEvvPlayers(evvKaderRows(),players);
   if(merged.conflict){$("kaderImportError").textContent=`${merged.conflict} Bitte im EVV-Kader zuerst ändern.`;return}
   next.evv=merged.players.map(({id,number,name,role,active})=>({id,number,name,role,active}));
   messages.push(`EVV: ${merged.report.added.length} neu, ${merged.report.updated.length} aktualisiert${merged.report.ambiguous?.length?`, ${merged.report.ambiguous.length} mit mehrdeutigem Namen`:""}`);
   if(!lastTarget)lastTarget={team:"EVV"};
  }else{
   const name=$("kaderTargetClub"+t).value.trim()||team.name;
   const key=KADER_API.clubKey(name);
   if(!key){$("kaderImportError").textContent="Vereinsnamen für den Gegnerkader eingeben.";return}
   next.clubs[key]={name,players:KADER_API.mergeClubPlayers(next.clubs[key]?.players||[],players)};
   messages.push(`${name}: ${players.length} Spieler`);
   // Nach dem Übernehmen den Gegnerkader zeigen: Dort werden die Rollen gesetzt.
   lastTarget={team:"Gegner",club:key};
  }
 }
 if(!lastTarget){$("kaderImportError").textContent="Keine Mannschaft zum Übernehmen gewählt.";return}
 try{storeKader(next)}catch(error){$("kaderImportError").textContent="Kader konnte nicht gespeichert werden.";return}
 afterKaderChange();
 openKader(lastTarget.team,lastTarget.club);
 toast(`Übernommen · ${messages.join(" · ")} · Rollen jetzt prüfen`);
}

// ---- Aufstellen per Antippen im Setup
let kaderPick=null,kaderPlacementTeam="EVV";
const PLACEMENT_ORDER=[4,3,2,5,6,1];
function fireField(field,type="change"){field?.dispatchEvent?.(new Event(type,{bubbles:true}))}
function setField(id,value,type="change"){
 const field=$(id);
 if(!field?.tagName||field.value===value)return;
 if(field.tagName==="SELECT"&&![...field.options].some(option=>option.value===value)){
  const option=document.createElement("option");option.value=value;option.textContent=byId(value)?`${nm(value)} #${jersey(value)}`:value;field.append(option);
 }
 field.value=value;fireField(field,type);
}
function evvBench(){return roster.filter(player=>!player.inactive).sort((a,b)=>(Number(jersey(a.id))||999)-(Number(jersey(b.id))||999))}
function opponentBench(key=currentClubKey()){
 return key?kader.clubs[key].players.filter(player=>player.active!==false&&player.number):[];
}
function renderKaderPlacement(){
 const anchor=$("startSix");
 if(!KADER_API||!anchor?.insertAdjacentHTML)return;
 $("kaderPlacement")?.remove();
 if(st.started)return;
 const evv=kaderPlacementTeam==="EVV";
 const clubKey=currentClubKey();
 const ids=slotValues("ssP"),roles=slotValues("ssR"),numbers=slotValues("ssOppNumber"),oppRoles=slotValues("ssOppRole");
 const evvLiberos=[1,2].map(i=>$("evvLiberoSlot"+i)?.value||""),oppLiberos=[1,2].map(i=>$("oppLibero"+i)?.value?.trim()||"");
 const where=key=>{
  if(evv){const i=ids.indexOf(key);if(i>=0)return `P${i+1}`;const l=evvLiberos.indexOf(key);return l>=0?`L${l+1}`:""}
  const i=numbers.indexOf(key);if(i>=0)return `P${i+1}`;const l=oppLiberos.indexOf(key);return l>=0?`L${l+1}`:"";
 };
 const bench=evv?evvBench().map(player=>({key:player.id,number:jersey(player.id),name:player.name,role:player.role==="L"?"L":simpleRole(player.role)||player.role})):
  opponentBench(clubKey).map(player=>({key:player.number,number:player.number,name:player.name,role:player.role}));
 const chips=bench.map(player=>{
  const place=where(player.key),picked=kaderPick?.team===kaderPlacementTeam&&kaderPick.key===player.key;
  return `<button type="button" class="kader-chip${place?" placed":""}" data-kader-pick="${esc(player.key)}" aria-pressed="${picked}"><b>${player.number&&player.number!=="?"?`#${esc(player.number)}`:"#?"}</b> ${esc(player.name)}<small>${esc(player.role||"Rolle offen")}${place?` · ${place}`:""}</small></button>`;
 }).join("");
 const occupant=target=>{
  if(target.startsWith("L")){
   const value=(evv?evvLiberos:oppLiberos)[Number(target[1])-1];
   if(!value)return "frei";
   return evv?`#${esc(jersey(value))} ${esc(nm(value))}`:`#${esc(value)} ${esc(clubPlayerName(value,clubKey))}`;
  }
  const i=Number(target.slice(1))-1;
  if(evv)return ids[i]?`#${esc(jersey(ids[i]))} ${esc(nm(ids[i]))} · ${esc(roles[i])}`:"frei";
  return numbers[i]?`#${esc(numbers[i])} ${esc(clubPlayerName(numbers[i],clubKey))} · ${esc(oppRoles[i]==="?"?"Rolle offen":oppRoles[i])}`:"frei";
 };
 const targets=[...(evv?PLACEMENT_ORDER:opponentLineupOrder).map(p=>`P${p}`),"L1","L2"].map(target=>`<button type="button" class="kader-target" data-kader-target="${target}"><small>${target.startsWith("L")?`Libero ${target[1]}`:target}</small><span>${occupant(target)}</span></button>`).join("");
 const clubs=kaderClubs();
 const clubPicker=evv?"":`<label>Gegnerkader<select id="kaderPlacementClub">${clubs.map(([key,club])=>`<option value="${esc(key)}"${key===clubKey?" selected":""}>${esc(club.name)}</option>`).join("")}<option value=""${clubKey?"":" selected"}>Kein Kader gewählt</option></select></label>`;
 const empty=evv?"":clubs.length?(clubKey?"":"<p class=\"small\">Gegnerkader wählen. Der Vereinsname wird als Gegner übernommen.</p>"):"<p class=\"small\">Noch kein Gegnerkader. Unter „Kader“ anlegen oder aus dem Spielbericht einfügen.</p>";
 anchor.insertAdjacentHTML("beforebegin",`<section id="kaderPlacement" class="kader-placement" aria-label="Aus Kader aufstellen">
  <div class="sectionTitle"><h3>Aus Kader aufstellen</h3><button type="button" id="kaderOpenSetup">Kader</button></div>
  <div class="kader-switch" role="group" aria-label="Mannschaft"><button type="button" data-kader-place-team="EVV" aria-pressed="${evv}" class="${evv?"primary":""}">EVV</button><button type="button" data-kader-place-team="Gegner" aria-pressed="${!evv}" class="${evv?"":"primary"}">Gegner</button></div>
  ${clubPicker}${empty}
  <p class="small" id="kaderPlacementHint" role="status">${kaderPick?"Jetzt Position antippen.":"Spieler antippen, dann Position antippen."}</p>
  <div class="kader-bench" aria-label="Kader">${chips}</div>
  <div class="kader-targets" aria-label="Startplätze">${targets}</div>
 </section>`);
 $("kaderOpenSetup").onclick=()=>openKader(kaderPlacementTeam);
 document.querySelectorAll("[data-kader-place-team]").forEach(button=>button.onclick=()=>{kaderPlacementTeam=button.dataset.kaderPlaceTeam;kaderPick=null;renderKaderPlacement()});
 const club=$("kaderPlacementClub");
 if(club)club.onchange=()=>{
  const name=kader.clubs[club.value]?.name;
  if(name&&!gameEntry){$("oppName").value=name;fireField($("oppName"),"input")}
  else if(name&&gameEntry)toast("Gegnername ist durch den Spiel-Link festgelegt");
  kaderPick=null;renderKaderPlacement();
 };
 document.querySelectorAll("[data-kader-pick]").forEach(button=>button.onclick=()=>{
  const key=button.dataset.kaderPick;
  kaderPick=kaderPick?.team===kaderPlacementTeam&&kaderPick.key===key?null:{team:kaderPlacementTeam,key};
  renderKaderPlacement();
 });
 document.querySelectorAll("[data-kader-target]").forEach(button=>button.onclick=()=>{
  const target=button.dataset.kaderTarget;
  if(!kaderPick){
   // Ohne Auswahl: belegten Platz antippen wählt dessen Spieler zum Verschieben.
   const key=target.startsWith("L")?(evv?evvLiberos:oppLiberos)[Number(target[1])-1]:(evv?ids:numbers)[Number(target.slice(1))-1];
   if(key){kaderPick={team:kaderPlacementTeam,key};renderKaderPlacement()}
   return;
  }
  const done=evv?placeEvvPlayer(kaderPick.key,target):placeOpponentPlayer(kaderPick.key,target,clubKey);
  if(done)kaderPick=null;
  renderKaderPlacement();
 });
}
function preferredRoles(id){
 const role=byId(id)?.role||"",simple=simpleRole(role);
 const options={Z:["Z"],D:["D"],AA:["AA1","AA2"],MB:["MB1","MB2"]}[simple]||[];
 return ROLES.includes(role)?[role,...options.filter(r=>r!==role)]:options;
}
function placeEvvPlayer(id,target){
 const player=byId(id);
 if(!player)return false;
 const ids=slotValues("ssP"),roles=slotValues("ssR");
 if(target.startsWith("L")){
  if(ids.includes(id)){toast("Spieler steht in der Startsechs. Dort zuerst ersetzen.");return false}
  const k=Number(target[1]);
  if($("evvLiberoSlot"+(3-k))?.value===id)setField("evvLiberoSlot"+(3-k),"");
  setField("evvLiberoSlot"+k,id);
  return true;
 }
 const i=Number(target.slice(1))-1,from=ids.indexOf(id);
 if(from===i)return true;
 for(const k of [1,2])if($("evvLiberoSlot"+k)?.value===id)setField("evvLiberoSlot"+k,"");
 if(from>=0){
  // Tausch: Rollen wandern mit den Spielern.
  setField("ssP"+i,id);setField("ssP"+from,ids[i]);
  setField("ssR"+i,roles[from]);setField("ssR"+from,roles[i]);
  return true;
 }
 const wanted=preferredRoles(id);
 const role=wanted.find(r=>!roles.some((other,j)=>j!==i&&other===r))||wanted[0]||roles[i];
 const holder=roles.findIndex((other,j)=>j!==i&&other===role);
 setField("ssP"+i,id);
 if(holder>=0)setField("ssR"+holder,roles[i]);
 setField("ssR"+i,role);
 return true;
}
function placeOpponentPlayer(number,target,clubKey){
 const entry=kader.clubs[clubKey]?.players.find(player=>player.number===number);
 if(!entry)return false;
 const numbers=slotValues("ssOppNumber"),roles=slotValues("ssOppRole");
 const liberos=[1,2].map(i=>$("oppLibero"+i)?.value?.trim()||"");
 if(target.startsWith("L")){
  if(numbers.includes(number)){toast("Spieler steht in der Gegner-Startsechs. Dort zuerst ersetzen.");return false}
  const k=Number(target[1]);
  if(liberos[2-k]===number)setField("oppLibero"+(3-k),"","input");
  setField("oppLibero"+k,number,"input");
  return true;
 }
 if(entry.role==="L"){toast("Libero über Libero 1 oder 2 melden");return false}
 const i=Number(target.slice(1))-1,from=numbers.indexOf(number);
 if(from===i)return true;
 for(const k of [1,2])if(liberos[k-1]===number)setField("oppLibero"+k,"","input");
 const role=opponentFieldRoles().includes(entry.role)?entry.role:from>=0?roles[from]:"?";
 if(from>=0){setField("ssOppNumber"+from,numbers[i],"input");setField("ssOppRole"+from,roles[i])}
 setField("ssOppNumber"+i,number,"input");
 setField("ssOppRole"+i,role);
 if(role==="Z")setField("oppSetter",number,"input");
 const name=kader.clubs[clubKey]?.name;
 if(name&&!gameEntry&&(!$("oppName").value.trim()||$("oppName").value==="Gegner"))setField("oppName",name,"input");
 return true;
}

// ---- Bank im Spiel
function renderSubBench(candidates,select){
 const bench=$("subBench");
 if(!bench?.querySelectorAll)return;
 bench.innerHTML=candidates.map(player=>`<button type="button" class="kader-chip" data-sub-in="${esc(player.id)}" aria-pressed="${select.value===player.id}"><b>${jersey(player.id)!=="?"?`#${esc(jersey(player.id))}`:"#?"}</b> ${esc(player.name)}<small>${esc(player.role)}</small></button>`).join("");
 bench.querySelectorAll("[data-sub-in]").forEach(button=>button.onclick=()=>{
  select.value=button.dataset.subIn;
  bench.querySelectorAll("[data-sub-in]").forEach(other=>other.setAttribute("aria-pressed",String(other===button)));
 });
}
function opponentBenchHtml(team){
 const key=currentClubKey();
 if(!key)return "";
 const blocked=new Set(Object.values(team.players).filter(p=>registeredLiberos("Gegner").includes(p.id)||team.start.includes(p.id)||team.lineup.includes(p.id)||team.used.includes(p.id)||p.role==="L").map(p=>p.number));
 const players=opponentBench(key).filter(player=>player.role!=="L"&&!blocked.has(player.number));
 if(!players.length)return "";
 return `<p class="small">Bank aus dem Kader · ${esc(kader.clubs[key].name)}</p><div id="oppSubBench" class="kader-bench">${players.map(player=>`<button type="button" class="kader-chip" data-opp-sub-in="${esc(player.number)}" data-role="${esc(player.role)}" aria-pressed="false"><b>#${esc(player.number)}</b> ${esc(player.name)}<small>${esc(player.role||"Rolle offen")}</small></button>`).join("")}</div>`;
}
function bindOpponentBench(){
 document.querySelectorAll("[data-opp-sub-in]").forEach(button=>button.onclick=()=>{
  $("oppSubNumber").value=button.dataset.oppSubIn;
  if(opponentFieldRoles().includes(button.dataset.role)&&button.dataset.role!=="?")$("oppSubRole").value=button.dataset.role;
  document.querySelectorAll("[data-opp-sub-in]").forEach(other=>other.setAttribute("aria-pressed",String(other===button)));
 });
}

function importData(){
 const input=document.createElement("input");input.type="file";input.accept=".json,application/json";
 input.onchange=async()=>{try{
 const file=input.files&&input.files[0];if(!file)return;
 if(file.size>15*1024*1024)throw Error("Datei zu groß (maximal 15 MB)");
 const data=JSON.parse(await file.text());
 if(!["EVV-QuickScout-1","EVV-QuickScout-2"].includes(data?.schema)||(data.schema==="EVV-QuickScout-2"&&!data.match?.teams))throw Error("Kein gültiges QuickScout-Backup");
 if(!opponentMatchesEntry(data.opponent?.name))throw Error(`Dieser Link ist für ${gameEntry.name}. Die Datei gehört zu ${data.opponent?.name||"einem unbekannten Gegner"}.`);
 if(!applySavedMatch(data.match,data.opponent,data.roster,!gameEntry||st.started||invalidLocalSave||storedGameStarted()))return;
 invalidLocalSave=false;
 if(KADER_API&&isRecord(data.kader)){
  try{storeKader(KADER_API.mergeKader(kader,data.kader))}catch(error){toast("Kader im Backup nicht lesbar")}
 }
 if(gameEntry)$("oppName").value=opponent.name;
 draft={};clearDraftHistory();pendingMark=null;view="live";tab="rally";setupUI({restoreDraft:false});$("setup").classList.toggle("hidden",!!st.started);render(false);
 if(saveLocal({replaceStarted:true})){clearOpeningDraft();toast("Backup importiert")}
 if(st.targetPlan)importPlanIntoLibrary(st.targetPlan,opponent.name);
 openLinkedSet();
 }catch(e){toast("Import fehlgeschlagen: "+e.message)}};input.click();
}
function newMatch(){
 const message=invalidLocalSave
  ?"Der gespeicherte Spielstand ist nicht lesbar. Ein bestätigter Neustart ersetzt die vorhandenen Daten. Über Import kannst du ein gültiges Backup laden."
  :"Der aktuelle Spielstand wird durch ein neues Spiel ersetzt. Exportiere ihn vorher als JSON, damit keine Daten verloren gehen.";
 modal(`<h2>Neues Spiel beginnen</h2><p>${message}</p><div class="grid2">${invalidLocalSave?"":'<button id="nmExport">Backup exportieren</button>'}<button id="nmCancel">Abbrechen</button></div><button id="nmConfirm" class="danger">Neues Spiel ohne Übernahme starten</button>`);
 if(!invalidLocalSave)$("nmExport").onclick=exportData;
 $("nmCancel").onclick=closeModal;
 $("nmConfirm").onclick=()=>{
  invalidLocalSave=false;storedExtras={};st=freshWithPreferences();tacticsSelection={rotation:null,phase:"k1-pre",lane:"IV"};
  opponent={name:"Gegner",setter:"#",liberos:["#","#"],receivers:["#","#","#","#"]};setUpLinkedGame();
  draft={};draftHistory=[];pendingMark=null;tab="rally";view="live";closeModal();$("setup").classList.remove("hidden");
  $("oppName").value=opponent.name;
  ["oppSetter","oppLibero1","oppLibero2","oppR1","oppR2","oppR3","oppR4"].forEach(id=>{if($(id))$(id).value=""});
  setupUI({restoreDraft:false});render(false);
  if(saveLocal({replaceStarted:true})){clearOpeningDraft();toast("Neues Spiel einrichten")}
 };
}
function exportData(){
 const payload={schema:"EVV-QuickScout-2",version:APP_VERSION,exportedAt:new Date().toISOString(),opponent,match:packMatch()};
 if(KADER_API?.hasKader(kader))payload.kader=kader;
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=`EVV_Scout_S${st.set}_${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function printReport(){
 const scope=analysisScope(),rr=scope.rr,r=rotationStats(rr),rec=statRowsFrom(rr);
 const popup=window.open("","_blank");if(!popup)return toast("Pop-ups für Druckansicht erlauben");
 const serves=globalThis.EVV_SCOUTING?.serveAttempts?.(rr);
 const archived=scope.set&&st.sets.find(set=>set.set===scope.set);
 const reportSet=archived?{...archived,started:true,setEnded:true}:st;
 const matchplan=globalThis.EVV_MATCHPLAN?.report({match:reportSet,rallies:rr,config:st.matchplan,serves,resolveServeTarget:plannedServeTargetId,scopeLabel:scope.label})||"";
 const currentStatus=st.setEnded?"abgeschlossen":st.started?"laufend":"Vorbereitung";
 const firstSet=unscoutedFirstSet();
 const sets=[...st.sets.map(set=>({...set,status:"abgeschlossen"})),{set:st.set,e:st.e,o:st.o,status:currentStatus}];
 if(firstSet?.status==="nur Ergebnis")sets.unshift(firstSet);
 const coverage=firstSet?.status==="nicht erfasst"?matchCoverage(firstSet,"printCoverage"):"";
 const html=`<!doctype html><html lang="de"><meta charset="utf-8"><title>EVV Spielbericht</title>
 <style>body{font:14px Arial;margin:25px;color:#182238}h1{border-bottom:3px solid #e87929;padding-bottom:12px}table{border-collapse:collapse;width:100%;margin:14px 0 25px}th,td{border:1px solid #cad1dc;padding:7px;text-align:left}th{background:#eaf0f6}.note{color:#5a6575}.trainingReport li{margin-block:.45rem}.trainingReport li p{margin:.16rem 0}.statCards{display:flex;gap:10px;flex-wrap:wrap}.statCard{border:1px solid #cad1dc;padding:8px 12px;display:grid}.statCard b{font-size:20px}.receivePlanNotes li{margin-block:.3rem}small.smallSample{color:#a4570f;font-weight:700} @media print{button{display:none}h2,h3{break-after:avoid}.trainingReport li{break-inside:avoid}}</style>
 <h1>EVV QuickScout · Spielbericht</h1>${scopeHeading(scope,"printScope")}<p>Version ${APP_VERSION} · Bericht erstellt ${new Date().toLocaleString("de-DE")}</p>
 <h2>Sätze des Spiels</h2>${coverage}<table id="printSetResults"><tr><th>Satz</th><th>EVV</th><th>${esc(opponent.name)}</th><th>Status</th></tr>${sets.map(x=>`<tr><td>${x.set}</td><td>${x.e}</td><td>${x.o}</td><td>${x.status}</td></tr>`).join("")}</table>
 ${renderTrainingReport(scope,trainingSummaryFor(scope),true)}${matchplan}
 <section id="printPlanCompliance">${planComplianceReport(rr,{scopeLabel:scope.label})}</section>
 <section id="printServePlan">${servePlanReport(rr,{scopeLabel:scope.label})}</section>
 <section id="printReceivePlan">${receivePlanReport(rr,{title:`Unsere Annahme · K1 je Rotation · ${esc(scope.label)}`,print:true,marks:scope.marks})}</section>
 <section id="printAttackPlacement">${attackPlacementReport(rr,{title:`Unser Angriff · Platzierung · ${esc(scope.label)}`})}</section>
 <section id="printDefensePosition">${defensePositionReport(rr,{title:`Abwehr und Annahme nach Position · ${esc(scope.label)}`})}</section>
 <section id="printSetComparison">${setComparisonReport(allRallies())}</section><h2>Wo verlieren wir Punkte?</h2>${unforcedReport(rr)}${lossReport(rr)}${scoutingOverview(rr)}
 <h2>K1/K2 je EVV-App-Rotation</h2><p>${rotationPositionHelp}</p><table><tr><th>EVV-App-Rotation</th><th>Regelposition Zuspieler (Ballwechsel)</th><th>K1 n</th><th>K1 %</th><th>K2 n</th><th>K2 %</th></tr>${r.map(x=>`<tr><td>R${x.rot}</td><td>${rotationSetterPositions(rr,x.rot)}</td><td>${x.k1}</td><td>${x.k1?x.k1p+"%":"–"}</td><td>${x.k2}</td><td>${x.k2?x.k2p+"%":"–"}</td></tr>`).join("")}</table>
 <section id="printBlockReport">${scopeHeading(scope,"printBlockScope")}${blockReport(rr)}</section>${opponentAttackReport(rr)}${serveReport(rr)}
 <section id="printReceptionReport"><h2>Annahme nach Spieler, Rotation und Regelplatz</h2>${receptionReport(globalThis.EVV_SCOUTING?.receptionAttempts?.(rr)||[])}</section>
 <h2>Spieler</h2><table><tr><th>Name</th><th>Annahmen</th><th>A2+A3</th><th>Angriffe</th><th>Kills</th><th>Effizienz</th></tr>${rec.filter(x=>x.rec||x.att).map(x=>`<tr><td>${esc(nm(x.id))}</td><td>${x.rec}</td><td>${x.a2+x.a3}</td><td>${x.att}</td><td>${x.kill}</td><td>${x.att?x.eff+"%":"–"}</td></tr>`).join("")}</table>
 <h2>Coaching-Notizen</h2><p>Stärke: _______________________________________________________________________</p><p>Baustelle: _____________________________________________________________________</p><p>Nächstes Training: ____________________________________________________________</p><p class="note">K1 = Sideout, K2 = Breakpoint. Quoten nur mit Stichprobengröße interpretieren.</p><button onclick="window.print()">Drucken</button></html>`;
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
 const liveOptionsOpen=$("liveOptions")?.open;
 flowCourt?.destroy();flowCourt=null;
 $("setNav").hidden=!st.started||!(tab==="stats"||(tab==="rally"&&view!=="live"));
 renderHeader();renderNav();document.querySelectorAll("[data-tab]").forEach(b=>{
  const activeTab=b.dataset.tab===tab||(tab==="coach"&&b.dataset.tab==="tactics");
  b.classList.toggle("active",activeTab);
  b.setAttribute("aria-pressed",String(activeTab));
 });
 if(tab==="rally")rally();else if(tab==="lineup")lineupView();else if(tab==="opponent")opponentTab();else if(tab==="tactics")tacticsView();else if(tab==="coach")coach();else if(tab==="matchplan")matchplanView();else stats();
 if(liveOptionsOpen&&$("liveOptions"))$("liveOptions").open=true;
 renderLiveContext();
 // dev.13: Matchplan vor dem Spiel ohne die Spieleinrichtung darüber.
 document.body?.classList?.toggle("planBeforeGame",!st.started&&tab==="matchplan");
 $("recent").hidden=tab!=="rally";
 if(tab==="rally")recent();
 if($("finishedNew"))$("finishedNew").onclick=newMatch;
 $("nextSet").disabled=!canStartNextSet();$("substitute").disabled=!canRecordBetweenRallies();$("timeout").disabled=!canRecordBetweenRallies();
 $("scoreFix").disabled=!canCorrectScore();
 $("unforcedError").disabled=!canRecordUnforcedError();
 if(persist&&st.started)saveLocal();
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{
 tab=b.dataset.tab;
 if(tab!=="stats")view="live";
 render();
});
$("unforcedError").onclick=unforcedErrorDialog;
$("startReceive").onclick=()=>start(false);$("startServe").onclick=()=>start(true);
function undoLast(){
 if(view!=="live"||!st.started)return toast("Undo nur in LIVE");
 // Bei offenem Rallye-Entwurf nur den letzten Erfassungsschritt zurücknehmen, nie die gespeicherte Rallye.
 if(draft.step)return draftHistory.length?draftBack():(draft={},clearDraftHistory(),serveObservation=null,render(),toast("Rallye-Entwurf verworfen"));
 const lastEvent=st.events[st.events.length-1];
 if(!draft.step&&!pendingMark&&undoOpponentQuickEntry(lastEvent)){
  st.events.pop();saveLocal();render();toast("Gegner-Schnellerfassung zurückgesetzt");return;
 }
 if(!draft.step&&!pendingMark&&undoDefenseMap(lastEvent)){
  st.events.pop();saveLocal();render();toast("Änderung der Abwehrpositionen zurückgesetzt");return;
 }
 if(!draft.step&&!pendingMark&&undoLineupCorrection(lastEvent)){
  st.events.pop();render();toast("Letzte Aufstellungskorrektur zurückgesetzt");return;
 }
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
 const eventCount=entry.eventCount+Number(isEvent);
 const last=isEvent?st.events[entry.eventCount]:st.rallies.at(-1);
 if(st.events.length!==eventCount+(entry.automaticLiberoCount||0)||(isEvent&&last?.type!==entry.kind)||
    (entry.automaticLiberoCount&&!(lastEvent?.type==="libero"&&lastEvent.team==="EVV"&&lastEvent.automatic===entry.kind&&lastEvent.set===st.set&&lastEvent.rally===st.rallies.length)))
  return toast("Nach einem späteren Spielereignis bitte Punktkorrektur verwenden");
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
 if(event?.type!=="libero"||event.automatic||!["EVV","Gegner"].includes(event.team)||event.set!==st.set||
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
};$("nextSet").onclick=prepareNextSet;bindLineupCorrection();bindFocusToggle();bindCoachTipsToggle();bindKaderButton();bindDefenseMapButton();bindOpponentQuickButton();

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
  const reception={receiver:c.player,reception:c.q,phase:"K1",voice:c.raw,chain:[receptionContact("EVV",c.player,c.q)]};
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

function showLinkedBlockReport(){
 if(window.location?.hash!=="#blockReport")return;
 if(tab!=="stats"){tab="stats";render(false)}
 queueMicrotask(()=>$("blockReport")?.scrollIntoView?.({block:"start"}));
}
const restored=loadLocal();
if(!restored)setUpLinkedGame();
if(gameEntry){
 $("oppName").readOnly=true;
 $("oppName").value=opponent.name;
 $("returnToSavedMatch").hidden=false;
 $("returnToSavedMatch").onclick=()=>{if(keepOpeningDraft())window.location.assign("./")};
}
$("switchGame").onclick=openGamePicker;
$("switchGameMore").onclick=openGamePicker;
document.title=`EVV QuickScout V${APP_VERSION}`;
if($("buildLabel"))$("buildLabel").textContent=`V${APP_VERSION}`;
if($("setupVersion"))$("setupVersion").textContent=`V${APP_VERSION}`;
setupUI({allowSchmidtProposal:!restored&&!invalidLocalSave});
// Aufstellungsfelder und Kader-Panel bleiben synchron, auch bei Eingaben direkt in den Feldern.
$("setup").addEventListener?.("change",event=>{if(!event.target?.closest?.("#kaderPlacement"))renderKaderPlacement()});
if(restored&&st.started)$("setup").classList.add("hidden");
if(window.location?.hash==="#blockReport")tab="stats";
render(restored&&st.started);
window.addEventListener("hashchange",showLinkedBlockReport);
showLinkedBlockReport();
if(restored)openLinkedSet();
// Für die Update-Erkennung (compact.js): Während einer offenen Rallye wird nie neu geladen.
globalThis.QSRallyOpen=()=>!!(draft?.step||pendingMark);
if(invalidLocalSave)toast("Gespeicherter Spielstand nicht lesbar. Backup importieren oder neues Spiel bestätigen.");
window.EVV_QS_TEST={editOpponentJerseys,jersey,newMatch,liberoPlanner,liberoCandidates,applyLiberoReplacement,opponentCourt,configureLiberos,configureLiberoSlots,liberoRoster,checkEnd,setWins,timeoutCount,timeoutSummary,saveSixPresets,loadSixPresets,opponentPlayerStats,trendPanel,tacticalPreset,importData,action,commit,applySub,undoLast,start,setView:v=>{view=v},getDraft:()=>clone(draft),setLineup:(ids,roles,rot,lib)=>{st.lineup=ids.slice();st.roles=Object.assign({},roles);st.rot=rot||1;if(lib)Object.assign(st,lib)},begin:(serv,rot)=>{st.started=true;st.serving=serv;st.rot=rot||st.rot;st.setStart={rot:st.rot,serving:serv,lineup:clone(st.lineup),roles:clone(st.roles)}},target,isSetWin,rotNext:r=>ROT_NEXT[r],fresh,state:()=>clone(st),courtPos,rotationMatrix,liberoEligible,syncLiberoRotation,currentServerId,front,receivers,attackOptions,attackRoutesFor,roleBaseRoute,roleOf,readLineupEditor,ralliesForSet,marksForSet,opponentReceivers,version:APP_VERSION};
})();
