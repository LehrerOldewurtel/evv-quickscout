// Aufruf: node tests/review-dev12/satz1-nachrechnung.cjs <Pfad zum Satz-1-Export>. Der Export liegt nicht im Repository.
// Unabhängige Nachrechnung aus den Rohketten (kein Code aus scouting-analysis.js)
const d=require(process.argv[2]);const R=d.match.rallies;
const k1=R.filter(r=>r.servingBefore===false);
const k2=R.filter(r=>r.servingBefore===true);
console.log("Rallyes",R.length,"K1",k1.length,"K2",k2.length,"phase-Feld K1",R.filter(r=>r.phase==="K1").length);
console.log("Sideout",k1.filter(r=>r.winner==="EVV").length+"/"+k1.length,"Breakpoint",k2.filter(r=>r.winner==="EVV").length+"/"+k2.length);
const recOf=r=>(r.chain||[]).find(c=>c.side==="EVV"&&c.type==="Reception");
const good=k1.filter(r=>["A3","A2"].includes(recOf(r)?.quality));
console.log("Sideout nach A3/A2",good.filter(r=>r.winner==="EVV").length+"/"+good.length);
// first attack after good reception
const fo={};for(const r of good){const ch=r.chain;const i=ch.findIndex(c=>c.side==="EVV"&&c.type==="Attack");const a=i>=0?ch[i]:null;const k=(a?a.result:"keinAngriff")+"|"+r.winner;fo[k]=(fo[k]||0)+1}console.log("Erstangriff nach A3/A2",fo);
// receptions by player
const rp={};for(const r of k1){const c=recOf(r);if(!c)continue;rp[c.player]=rp[c.player]||{n:0,A3:0,A2:0,A1:0,A0:0,won:0};rp[c.player].n++;rp[c.player][c.quality]++;if(r.winner==="EVV")rp[c.player].won++}console.log("Annahme je Spieler",rp);
// K1 rallies w/o reception
console.log("K1 ohne EVV-Annahme",k1.filter(r=>!recOf(r)).map(r=>[r.before,r.event,r.result,r.winner,JSON.stringify(r.chain)]));
// K1 per rotation
const rot={};for(const r of k1){rot[r.rotation]=rot[r.rotation]||[0,0];rot[r.rotation][1]++;if(r.winner==="EVV")rot[r.rotation][0]++}console.log("K1 je Rotation",rot);
// attacks
const at={};let held=0,easy=0,press=0,noDef=0;const multi=[];
for(const r of R){const ch=r.chain||[];const atts=ch.map((c,i)=>[c,i]).filter(([c])=>c.side==="EVV"&&c.type==="Attack");if(atts.length>1)multi.push(r.before+"("+atts.length+")");
 for(const [c,i] of atts){at[c.result]=(at[c.result]||0)+1;
  if(["CONTINUE","BLOCK_TOUCH"].includes(c.result)){held++;const nx=ch.slice(i+1).find(x=>x.side==="Gegner"&&x.type==="Defense");
   // nur direkter Folgekontakt (ggf. nach AttackResult/BlockTouch)
   const direct=ch.slice(i+1).find(x=>!(x.side==="EVV"&&x.type==="AttackResult")&&!(x.type==="BlockTouch"));
   if(!nx)noDef++;else if(["D3","D2"].includes(nx.quality))easy++;else if(["D1","D0"].includes(nx.quality))press++;
   if(nx&&direct!==nx)console.log("  Abwehr nicht direkter Folgekontakt",r.before,JSON.stringify(direct));
   if(!nx)console.log("  gehalten ohne Gegnerabwehr",r.before,c.result,JSON.stringify(ch.slice(i+1)),r.winner,r.event,r.result);
  }}}
console.log("EVV-Angriffe",Object.values(at).reduce((a,b)=>a+b,0),at,"gehalten",held,"zu einfach",easy,"Druck",press,"ohne Abwehr",noDef,"Rallyes mit >1 EVV-Angriff",multi);
// EVV attack at rally level vs chain (rally-level attack with no chain attack?)
console.log("event=Attack ohne Kette-Attack",R.filter(r=>r.event==="Attack"&&!(r.chain||[]).some(c=>c.side==="EVV"&&c.type==="Attack")).length);
// Libero amar
const lib=k1.filter(r=>recOf(r)?.player==="amar");console.log("amar Annahmen",lib.length, lib.map(r=>recOf(r).quality).join(","));
// amar defense
const ad=[];for(const r of R)for(const c of r.chain||[])if(c.player==="amar")ad.push(c.type+":"+(c.quality||c.result||""));console.log("amar Kontakte",ad);
console.log("Defense gesamt EVV", R.flatMap(r=>r.chain||[]).filter(c=>c.side==="EVV"&&c.type==="Defense").length);
// rotations where amar on court? count rallies by evvRoles containing amar
console.log("Rallyes mit amar in evvRoles",R.filter(r=>r.evvRoles&&"amar" in r.evvRoles).length, "davon K1",k1.filter(r=>r.evvRoles&&"amar" in r.evvRoles).length);
