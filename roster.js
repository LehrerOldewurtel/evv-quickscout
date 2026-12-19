// EVV QuickScout · Kaderlisten
// Geräteweite Kader für EVV und Gegnervereine sowie ein Parser für Mannschaftslisten
// aus SAMS-Spielberichtsbögen (kopierter PDF-Text oder pdftotext -layout) und einfache Listen.
// Die Kaderliste ist eine Quelle vor dem Setup. Spielstände behalten ihr eigenes Datenmodell.
(function(root){
"use strict";

const KADER_KEY="qs.kader.v1";
const ROLES=["AA","MB","D","Z","L"];
// Rollenbezeichnungen aus Listen, Tabellen und Vereinsseiten.
const ROLE_ALIASES=new Map(Object.entries({
 aa:"AA",aa1:"AA",aa2:"AA",au:"AA",außen:"AA",aussen:"AA",außenangreifer:"AA",aussenangreifer:"AA",annahme:"AA",oh:"AA",os:"AA",
 mb:"MB",mb1:"MB",mb2:"MB",mitte:"MB",mittelblock:"MB",mittelblocker:"MB",mittelangreifer:"MB",m:"MB",
 d:"D",dia:"D",diagonal:"D",diagonalangreifer:"D",diagonalspieler:"D",opp:"D",op:"D",ds:"D",
 z:"Z",zu:"Z",zsp:"Z",zuspiel:"Z",zuspieler:"Z",steller:"Z",s:"Z",
 l:"L",li:"L",lib:"L",libero:"L",
}));

function normalizeRole(value){
 const key=String(value??"").trim().toLowerCase().replace(/[.:()]/g,"");
 if(!key)return "";
 if(ROLE_ALIASES.has(key))return ROLE_ALIASES.get(key);
 // Kombinationen wie "MB/D" oder "AA/Z" aus dem bisherigen EVV-Kader: erste Rolle zählt.
 const first=key.split(/[\/,+]/)[0];
 return first!==key&&ROLE_ALIASES.has(first)?ROLE_ALIASES.get(first):"";
}

function clubKey(name){
 return String(name??"").normalize("NFC").toLowerCase().replace(/…/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
}

// ---------------------------------------------------------------- Parser

const LETTER="A-Za-zÀ-ÖØ-öø-ÿĀ-žẞß";
const WORD=`[${LETTER}][${LETTER}'’.\\-]*`;
// "12 Nachname, Vorname", "6 C Nachname, Vorname", "16 Doppel Name, …", "17 Name,   Vor…"
const SAMS_ENTRY=new RegExp(`(^|[\\s|│;])(\\d{1,3})[ \\t]+(?:(C)[ \\t]+)?(${WORD}(?:[ \\t]{1,3}${WORD}){0,3})[ \\t]*,[ \\t]*(…|${WORD}(?:[ \\t]${WORD}){0,3}…?)?`,"gu");
const SIDE_MARKER=/(^|[\s|│])([AB])[ \t]+(Libero|Offizielle)\b/gu;
const STOP_LINE=/Schiedsgericht|Linienrichter/i;
const NOT_TEAM_WORDS=/\b(Satz|Dauer|Punkte|Libero|Offizielle|Aufschlag|Spielernr|Startaufstellung|Auszeit|Wechsel)\b/i;
const SAMS_HINT=/SAMS|Spielberichtsbogen|Offizielle|Aufschlagfolge|Startaufstellung|\b[AB][ \t]+Libero\b/i;

function cleanText(text){
 return String(text??"").replace(/\r\n?/g,"\n").replace(/[\u00A0\u2007\u202F]/g," ").replace(/\u00AD/g,"")
  .replace(/\.\.\./g,"…").replace(/\u2010|\u2011/g,"-");
}

// Am Zeilenende kennzeichnet SAMS mit X den Einsatz, mit E manuelle Ergänzungen und N Neubenennungen.
function stripMarks(value){
 let out=String(value??"").trim();
 for(let i=0;i<3;i++)out=out.replace(/(?:^|\s+)(?:[XEN★✓]|\*)$/u,"").trim();
 return out;
}

function tidyName(value){return stripMarks(value).replace(/\s+/g," ").replace(/\s*…$/,"…").trim()}

function teamName(value){
 return String(value??"").replace(/\s+/g," ").replace(/\s*…\s*$/,"").trim();
}

// Kopierter Text aus PDF-Betrachtern trennt Name und Nummer oft auf eigene Zeilen:
// "17" / "Santos" / "Manto," / "Math…". Solche Fragmente werden zu einer Zeile zusammengeführt.
function joinFragments(lines){
 const out=[];
 const fragment=line=>/^[\p{L}'’.\- ,…]+$/u.test(line.trim())&&line.trim().length>0&&line.trim().length<40;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  const number=/^\s*(\d{1,3})\s*$/.exec(line);
  if(number){
   const parts=[];let j=i+1,comma=false;
   while(j<lines.length&&parts.length<4&&fragment(lines[j])){
    parts.push(lines[j].trim());
    if(lines[j].includes(",")){comma=true;j++;
     if(!lines[j-1].trim().endsWith(",")||j>=lines.length||!fragment(lines[j])||lines[j].includes(","))break;
     parts.push(lines[j].trim());j++;break;
    }
    j++;
   }
   if(comma){out.push(`${number[1]} ${parts.join(" ")}`);i=j-1;continue}
  }
  out.push(line);
 }
 return out;
}

function shortName(first,last,full){
 const firstWord=String(first||"").replace(/…$/,"").split(" ")[0];
 if(firstWord&&!String(first).includes("…"))return firstWord;
 return last||full||"";
}

function makePlayer({number,last,first,captain,libero,role,full}){
 const lastName=tidyName(last||""),firstName=tidyName(first||"");
 const fullName=full?tidyName(full):[firstName,lastName].filter(Boolean).join(" ");
 const truncated=/…/.test(lastName+firstName+fullName);
 return {number:String(Number(number)),lastName,firstName,fullName,name:shortName(firstName,lastName,fullName),
  captain:!!captain,libero:!!libero,role:libero?"L":(role||""),truncated};
}

function findSamsEntries(line){
 const found=[];
 SAMS_ENTRY.lastIndex=0;
 let m;
 while((m=SAMS_ENTRY.exec(line))){
  const col=m.index+m[1].length;
  const first=m[5]?stripMarks(m[5]):"";
  found.push({col,number:m[2],captain:!!m[3],last:m[4],first});
  if(SAMS_ENTRY.lastIndex===m.index)SAMS_ENTRY.lastIndex++;
 }
 return found;
}

function findMarkers(line){
 const found=[];
 SIDE_MARKER.lastIndex=0;
 let m;
 while((m=SIDE_MARKER.exec(line)))found.push({col:m.index+m[1].length,side:m[2],kind:m[3]==="Libero"?"libero":"official"});
 if(!found.length&&/^\s*Libero[:\s]*$/i.test(line))found.push({col:line.search(/\S/),side:"",kind:"libero"});
 if(!found.length&&/^\s*(Offizielle|Trainer|Betreuer|Mannschaftsverantwortliche?)[:\s]*$/i.test(line))found.push({col:line.search(/\S/),side:"",kind:"official"});
 return found;
}

// "A Erkelenzer …", "B SV Musterstadt II" als eigene Zeile oder Spalte.
function findTeamHeaders(line){
 const found=[];
 const re=/(^|\s{2,}|[|│])([AB])[ \t]+([^\d\s|│][^\d|│]{1,60}?)(?=\s{2,}|[|│]|$)/gu;
 let m;
 while((m=re.exec(line))){
  const name=m[3].trim();
  if(NOT_TEAM_WORDS.test(name)||/\bvs\.?(\s|$)/.test(name)||!/[\p{L}]{3,}/u.test(name)||/^[A-Z](\s[A-Z])+/.test(name)||/,/.test(name))continue;
  found.push({col:m.index+m[1].length,side:m[2],name:teamName(name)});
 }
 return found;
}

function fullTeamNames(text){
 const names={};
 const vs=/(?:^|\s)([AB])[ \t]+([^\n]+?)[ \t]+vs\.?[ \t]+([^\n]+?)[ \t]+([AB])(?=\s|$)/u.exec(text);
 if(vs&&vs[1]!==vs[4]){names[vs[1]]=teamName(vs[2]);names[vs[4]]=teamName(vs[3])}
 return names;
}

function mergePlayers(list){
 const byNumber=new Map();
 for(const player of list){
  const old=byNumber.get(player.number);
  if(!old){byNumber.set(player.number,{...player});continue}
  old.libero=old.libero||player.libero;
  old.captain=old.captain||player.captain;
  if(old.libero)old.role="L";else if(!old.role&&player.role)old.role=player.role;
  // Den vollständigeren Namen behalten (ohne Auslassungszeichen, sonst länger).
  const score=p=>(p.truncated?0:100)+p.fullName.length;
  if(score(player)>score(old))Object.assign(old,{lastName:player.lastName,firstName:player.firstName,fullName:player.fullName,name:player.name,truncated:player.truncated});
 }
 return [...byNumber.values()].sort((a,b)=>Number(a.number)-Number(b.number));
}

// Doppelte Vornamen im selben Team bekommen den Anfangsbuchstaben des Nachnamens.
function uniqueShortNames(players){
 const counts=new Map();
 for(const p of players)counts.set(p.name.toLowerCase(),(counts.get(p.name.toLowerCase())||0)+1);
 for(const p of players){
  if(counts.get(p.name.toLowerCase())>1&&p.lastName&&p.firstName&&!p.lastName.startsWith("…"))p.name=`${p.name} ${p.lastName[0]}.`;
 }
 return players;
}

// Spaltenlayout (pdftotext -layout): beide Mannschaften stehen nebeneinander.
function parseLayout(lines,entries,markers,headers,names){
 const cols=[...new Set(entries.map(e=>e.col))].sort((a,b)=>a-b);
 const clusters=[];
 for(const col of cols){
  const last=clusters[clusters.length-1];
  if(last&&col-last.max<=10){last.max=col;last.cols.push(col)}else clusters.push({min:col,max:col,cols:[col]});
 }
 // Nur die zwei größten Spaltengruppen sind Mannschaftslisten.
 const weight=c=>entries.filter(e=>e.col>=c.min&&e.col<=c.max).length;
 const lists=clusters.sort((a,b)=>weight(b)-weight(a)).slice(0,2).sort((a,b)=>a.min-b.min);
 const center=c=>(c.min+c.max)/2;
 const clusterOf=col=>lists.reduce((best,c)=>Math.abs(center(c)-col)<Math.abs(center(best)-col)?c:best,lists[0]);
 const sides=new Map();
 const warnings=[];
 for(const kind of ["libero","official"]){
  for(const marker of markers.filter(m=>m.kind===kind&&m.side)){
   const c=clusterOf(marker.col);
   if(Math.abs(center(c)-marker.col)<=24&&!sides.has(c)&&![...sides.values()].includes(marker.side))sides.set(c,marker.side);
  }
 }
 if(sides.size<lists.length){
  for(const header of headers){
   const c=clusterOf(header.col);
   if(Math.abs(center(c)-header.col)<=6&&!sides.has(c)&&![...sides.values()].includes(header.side))sides.set(c,header.side);
  }
 }
 if(lists.length===2&&sides.size===1){
  const [known]=[...sides.entries()];
  const other=lists.find(c=>c!==known[0]);
  sides.set(other,known[1]==="A"?"B":"A");
 }
 if(sides.size<lists.length)warnings.push("Mannschaftszuordnung nicht eindeutig. Bitte in der Vorschau prüfen.");
 const teams=lists.map((c,i)=>{
  const side=sides.get(c)||"";
  const liberoLine=markers.filter(m=>m.kind==="libero"&&(m.side?m.side===side:clusterOf(m.col)===c)).map(m=>m.line);
  const officialLine=markers.filter(m=>m.kind==="official"&&(m.side?m.side===side:clusterOf(m.col)===c)).map(m=>m.line);
  const libStart=liberoLine.length?Math.min(...liberoLine):Infinity;
  const libEnd=officialLine.filter(line=>line>=libStart).length?Math.min(...officialLine.filter(line=>line>=libStart)):Infinity;
  const players=entries.filter(e=>clusterOf(e.col)===c).map(e=>makePlayer({...e,libero:e.line>libStart&&e.line<libEnd}));
  const headerName=headers.filter(h=>h.side===side).map(h=>h.name).sort((a,b)=>b.length-a.length)[0]||"";
  return {side,name:names[side]||headerName||(side?`Team ${side}`:`Liste ${i+1}`),players:uniqueShortNames(mergePlayers(players))};
 });
 return {teams,warnings};
}

// Fortlaufender Text: Teamkopf und Libero-Abschnitt gelten für die folgenden Zeilen.
function parseSequential(lines,sams,names){
 const teams=[];
 const warnings=[];
 let team=null,libero=false,official=false,header=null;
 const teamFor=(side,name)=>{
  let found=teams.find(t=>side?t.side===side:!t.side&&t.name===name);
  if(!found){found={side,name:name||names[side]||(side?`Team ${side}`:"Liste"),raw:[]};teams.push(found)}
  else if(name&&(!found.name||found.name.startsWith("Team ")))found.name=name;
  return found;
 };
 const current=()=>team||(team=teamFor("",""));
 for(const line of lines){
  if(STOP_LINE.test(line)&&teams.some(t=>t.raw.length))break;
  if(!line.trim())continue;
  // Kopfzeile einer Tabelle: "Nr  Name  Vorname  Position"
  if(/^\s*(nr\.?|nummer|#|trikot)\b/i.test(line)&&/name/i.test(line)){
   const cells=line.split(/\t|;|\s{2,}/).map(cell=>cell.trim().toLowerCase());
   header={number:cells.findIndex(c=>/^(nr\.?|nummer|#|trikot)/.test(c)),last:cells.findIndex(c=>/^(nach)?name$/.test(c)),
    first:cells.findIndex(c=>/^vorname$/.test(c)),role:cells.findIndex(c=>/^(position|pos\.?|rolle|funktion)$/.test(c))};
   continue;
  }
  const items=[
   ...findSamsEntries(line).map(e=>({type:"entry",...e})),
   ...findMarkers(line).map(m=>({type:"marker",...m})),
   ...findTeamHeaders(line).filter(h=>!findSamsEntries(line).length||h.col>0).map(h=>({type:"team",...h})),
  ].sort((a,b)=>a.col-b.col);
  if(!items.some(item=>item.type==="entry")&&!sams){
   const simple=parseSimpleLine(line,header);
   if(simple){current().raw.push(makePlayer({...simple,libero:libero||simple.role==="L"}));continue}
  }
  for(const item of items){
   if(item.type==="team"){team=teamFor(item.side,item.name);libero=false;official=false}
   else if(item.type==="marker"){
    if(item.side)team=teamFor(item.side,"");
    libero=item.kind==="libero";official=item.kind==="official";
   }else if(!official){
    current().raw.push(makePlayer({...item,libero}));
   }
  }
 }
 // SAMS sortiert jede Mannschaftsliste aufsteigend. Springen die Nummern zurück, stehen beide
 // Mannschaften gemischt im kopierten Text (typisch beim Kopieren der ganzen Seite).
 const mixed=sams&&teams.some(t=>t.raw.filter(p=>!p.libero).some((p,i,list)=>i>0&&Number(p.number)<Number(list[i-1].number)));
 if(mixed){
  const seen=new Set(),players=[];
  for(const p of teams.flatMap(t=>t.raw)){
   const key=p.number+"|"+p.fullName.toLowerCase();
   if(seen.has(key))continue;
   seen.add(key);players.push({...p,libero:false,role:""});
  }
  players.sort((a,b)=>Number(a.number)-Number(b.number));
  warnings.push("Beide Mannschaften stehen gemischt im Text. Bitte nur die Spieler der gewünschten Mannschaft anhaken oder nur deren Liste kopieren.");
  return {teams:[{side:"",name:"Spielbericht · beide Mannschaften",players}],warnings};
 }
 const result=teams.filter(t=>t.raw.length).map(t=>({side:t.side,name:t.name,players:uniqueShortNames(mergePlayers(t.raw))}));
 return {teams:result,warnings};
}

// Einfache Listen: "7 Müller AA", "2 Meier L", "#12 Anna Schmidt Z", Tabellen mit Tab oder Semikolon.
function parseSimpleLine(line,header){
 const text=line.trim();
 if(!text)return null;
 const cells=text.split(/\t|;|\s{2,}/).map(cell=>cell.trim()).filter(Boolean);
 if(header&&header.number>=0&&cells.length>1){
  const number=(cells[header.number]||"").replace(/^#/,"");
  if(!/^\d{1,3}$/.test(number))return null;
  const last=header.last>=0?cells[header.last]||"":"",first=header.first>=0?cells[header.first]||"":"";
  const role=header.role>=0?normalizeRole(cells[header.role]):"";
  const rest=cells.filter((_,i)=>![header.number,header.last,header.first,header.role].includes(i)).join(" ");
  return nameParts({number,role,last,first,rest});
 }
 let number="",role="";
 const words=[];
 const tokens=cells.length>1?cells:text.split(/\s+/);
 for(const token of tokens){
  if(/^[-–—:.,|]+$/.test(token))continue;
  const bare=token.replace(/^#/,"").replace(/[.:)]$/,"");
  if(!number&&/^\d{1,3}$/.test(bare)){number=bare;continue}
  if(!role&&words.length&&normalizeRole(token)&&token.length<=18){role=normalizeRole(token);continue}
  if(/^\(?(c|k|kapitän|captain)\)?$/i.test(token))continue;
  words.push(token);
 }
 const name=words.join(" ").replace(/\s*[,;]\s*$/,"");
 if(!number||!/[\p{L}]{2,}/u.test(name)||/\d/.test(name))return null;
 if(name.includes(",")){
  const [last,first]=name.split(",");
  return {number,role,last:last.trim(),first:(first||"").trim()};
 }
 return {number,role,full:name,first:name.split(" ")[0],last:name.split(" ").slice(1).join(" ")};
}
function nameParts({number,role,last,first,rest}){
 if(!last&&!first&&rest.includes(","))[last,first]=rest.split(",").map(part=>part.trim());
 if(!last&&!first){last=rest.split(" ").slice(1).join(" ");first=rest.split(" ")[0]||""}
 if(!/[\p{L}]{2,}/u.test(`${last}${first}`))return null;
 return {number,role,last,first};
}

// Spaltenlayout nur, wenn zwei Spaltengruppen mit je mindestens drei Einträgen deutlich getrennt sind
// oder die Liste wie bei pdftotext -layout weit eingerückt steht.
function columnLayout(entries){
 if(entries.length<3)return false;
 const groups=new Map();
 for(const entry of entries){const key=Math.round(entry.col/12);groups.set(key,(groups.get(key)||0)+1)}
 const strong=[...groups.entries()].filter(([,count])=>count>=3).map(([key])=>key*12).sort((a,b)=>a-b);
 if(strong.length>=2&&strong[strong.length-1]-strong[0]>=20)return true;
 return entries.filter(e=>e.col>=30).length>=entries.length*0.75;
}

function parseRosterText(text){
 const clean=cleanText(text);
 const names=fullTeamNames(clean);
 const lines=joinFragments(clean.split("\n"));
 const sams=SAMS_HINT.test(clean)||lines.filter(line=>findSamsEntries(line).length).length>=3;
 // Spielverlauf und Schiedsgericht ignorieren: Einträge nur bis zur Schiedsgerichtszeile.
 const entries=[],markers=[],headers=[];
 let seenEntry=false;
 for(const [index,line] of lines.entries()){
  if(seenEntry&&STOP_LINE.test(line))break;
  for(const entry of findSamsEntries(line)){entries.push({...entry,line:index});seenEntry=true}
  for(const marker of findMarkers(line))markers.push({...marker,line:index});
  for(const header of findTeamHeaders(line))headers.push({...header,line:index});
 }
 let result,format;
 if(columnLayout(entries)){
  result=parseLayout(lines,entries,markers,headers,names);format="sams-layout";
 }else{
  result=parseSequential(lines,sams,names);format=sams?"sams":"liste";
 }
 const teams=result.teams.filter(team=>team.players.length);
 const warnings=[...result.warnings];
 if(!teams.length)warnings.push("Keine Spieler erkannt. Erwartet: Nummer und Name je Zeile, z. B. „12 Muster, Max“ oder „7 Müller AA“.");
 if(teams.some(team=>team.players.some(player=>player.truncated)))warnings.push("Einige Namen sind im Spielbericht abgeschnitten (…). Bitte in der Vorschau ergänzen.");
 return {format,teams,warnings};
}

// ---------------------------------------------------------------- Kaderspeicher

function emptyKader(){return {version:1,evv:[],clubs:{}}}
function cleanNumber(value){
 const number=String(value??"").trim().replace(/^#/,"");
 return /^\d{1,3}$/.test(number)&&Number(number)>0?String(Number(number)):"";
}
function cleanPlayer(entry,withId){
 if(!entry||typeof entry!=="object")return null;
 const name=String(entry.name??"").replace(/\s+/g," ").trim().slice(0,45);
 const number=cleanNumber(entry.number);
 if(!name&&!number)return null;
 const role=ROLES.includes(entry.role)?entry.role:normalizeRole(entry.role);
 const player={number,name,role,active:entry.active!==false};
 if(withId){
  const id=String(entry.id??"");
  if(!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id))return null;
  player.id=id;
 }
 return player;
}
function sanitizeKader(data){
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Ungültiger Kader");
 const kader=emptyKader();
 const ids=new Set();
 for(const entry of Array.isArray(data.evv)?data.evv:[]){
  const player=cleanPlayer(entry,true);
  if(!player||ids.has(player.id))continue;
  ids.add(player.id);kader.evv.push(player);
 }
 const clubs=data.clubs&&typeof data.clubs==="object"&&!Array.isArray(data.clubs)?data.clubs:{};
 for(const club of Object.values(clubs)){
  if(!club||typeof club!=="object")continue;
  const name=String(club.name??"").replace(/\s+/g," ").trim().slice(0,60);
  const key=clubKey(name);
  if(!key)continue;
  const seen=new Set();
  const players=(Array.isArray(club.players)?club.players:[]).map(entry=>cleanPlayer(entry,false))
   .filter(player=>player&&(!player.number||!seen.has(player.number))&&(player.number?seen.add(player.number):true));
  kader.clubs[key]={name,players};
 }
 return kader;
}
function loadKader(storage){
 try{
  const raw=storage?.getItem?.(KADER_KEY);
  return raw?sanitizeKader(JSON.parse(raw)):emptyKader();
 }catch(error){return emptyKader()}
}
function saveKader(storage,kader){
 const clean=sanitizeKader(kader);
 storage.setItem(KADER_KEY,JSON.stringify(clean));
 return clean;
}
function hasKader(kader){return !!kader&&(kader.evv.length>0||Object.keys(kader.clubs).length>0)}

// Aktive EVV-Nummern müssen eindeutig sein. Liefert eine Fehlermeldung oder "".
function evvNumberConflict(players){
 const used=new Map();
 for(const player of players){
  if(player.active===false||!player.number)continue;
  if(used.has(player.number))return `Nr. ${player.number} ist bei ${used.get(player.number)} und ${player.name||"einem weiteren Spieler"} vergeben.`;
  used.set(player.number,player.name||"einem Spieler");
 }
 return "";
}

function slug(value){
 return String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/ß/g,"ss").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,24)||"spieler";
}
function newPlayerId(name,used){
 const base="k-"+slug(name);
 let id=base,i=2;
 while(used.has(id))id=`${base}-${i++}`;
 return id;
}

const simpleName=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z]/g,"");

// Importierte Spieler in den EVV-Kader übernehmen. Ein Name ordnet nur eindeutig zu: Passt ein
// Eintrag auf mehrere Kaderspieler oder passen mehrere Einträge auf denselben Kaderspieler (gleiche
// Vornamen), entscheidet die Nummer. Ohne passende Nummer wird ein neuer Spieler angelegt.
// report.ambiguous nennt diese Fälle, damit die Vorschau sie anzeigen kann.
function mergeEvvPlayers(current,incoming){
 const players=current.map(player=>({...player}));
 const used=new Set(players.map(player=>player.id));
 const report={added:[],updated:[],ambiguous:[]};
 const namesOf=entry=>[entry.name,entry.firstName,entry.fullName].map(simpleName).filter(Boolean);
 const byName=incoming.map(entry=>{const names=namesOf(entry);return players.filter(player=>names.includes(simpleName(player.name)))});
 const claims=new Map();
 byName.forEach(list=>list.forEach(player=>claims.set(player,(claims.get(player)||0)+1)));
 const taken=new Set();
 incoming.forEach((entry,index)=>{
  const candidates=byName[index].filter(player=>!taken.has(player));
  let match=null,ambiguous=false;
  if(candidates.length===1&&claims.get(candidates[0])===1)match=candidates[0];
  else if(byName[index].length){
   ambiguous=true;
   if(entry.number)match=candidates.find(player=>player.number===entry.number)||null;
  }
  if(!match&&entry.number)match=players.find(player=>!taken.has(player)&&player.active!==false&&player.number===entry.number&&
   // Ein Kaderspieler, den ein anderer Eintrag eindeutig über den Namen beansprucht, bleibt diesem.
   !incoming.some((other,i)=>i!==index&&byName[i].length===1&&byName[i][0]===player&&claims.get(player)===1))||null;
  const role=entry.libero?"L":entry.role||"";
  const label=entry.name||entry.fullName||`Nr. ${entry.number}`;
  if(match){
   taken.add(match);
   if(entry.number)match.number=entry.number;
   if(role)match.role=role;
   match.active=true;
   report.updated.push(match.name);
   if(ambiguous)report.ambiguous.push(`${label}${entry.number?" #"+entry.number:""} → ${match.name} (über die Nummer)`);
  }else{
   const id=newPlayerId(label,used);used.add(id);
   const player={id,number:entry.number||"",name:label,role,active:true};
   players.push(player);taken.add(player);
   report.added.push(label);
   if(ambiguous)report.ambiguous.push(`${label}${entry.number?" #"+entry.number:""} → neu angelegt (Name mehrdeutig)`);
  }
 });
 return {players,report,conflict:evvNumberConflict(players)};
}

// Gegnerkader eines Vereins über die Nummer zusammenführen (Rückspiel aktualisiert den Kader).
function mergeClubPlayers(current,incoming){
 const players=current.map(player=>({...player}));
 for(const entry of incoming){
  const role=entry.libero?"L":entry.role||"";
  const match=entry.number&&players.find(player=>player.number===entry.number);
  if(match){
   if(entry.name)match.name=entry.name;
   if(role)match.role=role;
   match.active=true;
  }else players.push({number:entry.number||"",name:entry.name||entry.fullName||"",role,active:true});
 }
 return players.sort((a,b)=>(Number(a.number)||999)-(Number(b.number)||999));
}

// Kader aus einem Backup mit dem Gerätekader zusammenführen: Spieler-IDs und Vereine des Backups ergänzen.
function mergeKader(base,incoming){
 const left=sanitizeKader(base),right=sanitizeKader(incoming);
 const evv=left.evv.map(player=>({...player}));
 for(const player of right.evv){
  const index=evv.findIndex(entry=>entry.id===player.id);
  if(index>=0)evv[index]={...player};else evv.push({...player});
 }
 const clubs={...left.clubs};
 for(const [key,club] of Object.entries(right.clubs)){
  clubs[key]=clubs[key]?{name:club.name,players:mergeClubPlayers(clubs[key].players,club.players)}:club;
 }
 return {version:1,evv,clubs};
}

const api={KADER_KEY,ROLES,normalizeRole,clubKey,parseRosterText,emptyKader,sanitizeKader,loadKader,saveKader,hasKader,
 evvNumberConflict,newPlayerId,mergeEvvPlayers,mergeClubPlayers,mergeKader};
root.EVVRoster=api;
if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof globalThis!=="undefined"?globalThis:this);
