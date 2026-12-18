// Aufruf: node tests/review-dev12/satz1-regelplaetze.cjs <App-Ordner> <Pfad zum Satz-1-Export>. Zeigt Kontakte, deren abgeleitete Position vom echten Regelplatz abweicht.
// Tatsächlicher Regelplatz alter Kontakte aus Startsechs (Satzbeginn) + Rolle + App-Rotation
const A=require(process.argv[2]+"/scouting-analysis.js");
const m=require(process.argv[3]).match;
const start=m.teams.EVV.start, startRot=m.teams.EVV.startRotation;
const startRoles={johann:"Z",michael:"AA1",janik:"MB1",lion:"D",felix:"AA2",niklas:"MB2"}; // aus Rallye 0 evvRoles
const slotOfRole=Object.fromEntries(start.map((id,i)=>[startRoles[id],i]));
const steps=(a,b)=>(b-a+6)%6;
let wrong=0,total=0;const rows=[];
for(const r of m.rallies)for(const c of r.chain){
 if(c.side!=="EVV"||!["Defense","Reception"].includes(c.type))continue;
 const role=r.evvRoles?.[c.player];if(!role)continue;
 let pos;
 if(role==="L"){continue}
 const slot=slotOfRole[role];pos=(slot+6-steps(startRot,r.rotation))%6+1;
 const real=A.defensePositionFor(role,pos)?.position, app=A.defensePositionFor(role,null)?.position;
 total++;if(real!==app){wrong++;rows.push(`${r.before} R${r.rotation} ${c.type} ${c.player}(${role}) P${pos}: real ${real}, App ${app}`)}
}
console.log(`Kontakte ohne Regelplatz (ohne L): ${total}, davon falsch zugeordnet: ${wrong}`);console.log(rows.join("\n"));
