importScripts('./version.js?v=qs2-dev131');

// Update-Strategie (ab dev.12.1, siehe docs/UPDATE.md):
// - Seitenaufrufe (index.html, start.html, spiel.html) gehen zuerst ins Netz, nach
//   NAVIGATION_TIMEOUT ms oder ohne Netz liefert der Cache die installierte Fassung.
// - Assets mit dem Versionskennzeichen dieses Service Workers (?v=ASSET_TAG) kommen aus dem
//   Versions-Cache.
// - Fordert eine index.html aus dem Netz ein anderes Kennzeichen an (neuere Veröffentlichung,
//   neuer SW noch nicht aktiv), lädt der SW diese Assets vorab in einen Zwischen-Cache. Nur wenn
//   alle ankommen, gilt die Seite aus dem Netz, sonst die installierte Seite. Assets mit fremdem
//   Kennzeichen fallen nie auf eine Cache-Datei einer anderen Version zurück (dev.13-Prüfbefund).
// - Der Versions-Cache wird nur bei der Installation befüllt, dabei mit ?v=ASSET_TAG geladen
//   und unter der kanonischen URL abgelegt. So bleiben index.html und alle Assets offline immer
//   eine zusammenpassende Version.
const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX='evv-quickscout:'+SCOPE.pathname+':v';
const CACHE=CACHE_PREFIX+String(globalThis.EVV_VERSION).replaceAll('.','-');
const ASSET_TAG='qs2-dev131';
const NAVIGATION_TIMEOUT=3000;
// Höchstdauer für das Vorladen der Assets einer neueren index.html (langsames Hallen-WLAN).
const STAGING_TIMEOUT=20000;
const STAGING_PREFIX=CACHE_PREFIX+':staging:';
const LAUNCHERS=new Set(['start.html','spiel.html']);
const PAGES=new Set(['','index.html',...LAUNCHERS]);
const ASSETS=new Set([
 'index.html',...LAUNCHERS,'styles.css','quickscout-theme.css','live-ux.css','version.js','app.js','compact.js','manifest.webmanifest',
 'roster.js','formationen.js','court-board.js','court-board.css','scouting-analysis.js','coaching.js','matchplan.js','matchplan.css','video-entry.js','video-entry.css',
]);

// Seiten ohne Kennzeichen laden, alle übrigen Dateien mit ?v=ASSET_TAG. Das CDN kann für die
// unversionierte URL noch eine alte Datei halten, die versionierte URL ist ein eigener Eintrag.
const installUrl=asset=>{
 const url=new URL(asset,SCOPE);
 if(!PAGES.has(asset))url.searchParams.set('v',ASSET_TAG);
 return url;
};
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  // Erst alles laden und prüfen, dann in den Versions-Cache schreiben. Eine abgebrochene
  // Installation (offline, CDN-Verzögerung) lässt einen vorhandenen Cache unberührt.
  const loaded=await Promise.all([...ASSETS].map(async asset=>{
   const response=await fetch(new Request(installUrl(asset),{cache:'reload'}));
   if(!response.ok)throw new Error(`${asset}: HTTP ${response.status}`);
   return [asset,response];
  }));
  const text=asset=>loaded.find(([name])=>name===asset)[1].clone().text();
  // Ein CDN kann kurz nach der Veröffentlichung noch alte Dateien liefern. Passt version.js
  // (versioniert und unversioniert) oder index.html nicht zu diesem Service Worker, schlägt die
  // Installation fehl und der Browser versucht es beim nächsten Update-Check erneut. Der alte
  // Service Worker bleibt so lange aktiv.
  const expected=JSON.stringify(String(globalThis.EVV_VERSION));
  const plain=await (await fetch(new Request(new URL('version.js',SCOPE),{cache:'reload'}))).text();
  if(!(await text('version.js')).includes(expected)||!plain.includes(expected))throw new Error('version.js passt nicht zu sw.js');
  if(!(await text('index.html')).includes('?v='+ASSET_TAG))throw new Error('index.html passt nicht zu sw.js');
  const cache=await caches.open(CACHE);
  await Promise.all(loaded.map(([asset,response])=>cache.put(new URL(asset,SCOPE).href,response)));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>(key.startsWith(CACHE_PREFIX)||key.startsWith(STAGING_PREFIX))&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
 if(event.data?.type==='version')event.source?.postMessage({type:'version',version:globalThis.EVV_VERSION});
});

async function cached(canonical){
 return (await caches.open(CACHE)).match(canonical);
}
const withTimeout=(promise,ms)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(new Error('Zeitlimit')),ms);
 promise.then(value=>{clearTimeout(timer);resolve(value)},error=>{clearTimeout(timer);reject(error)});
});
// Versionierte Assets, die eine index.html aus dem Netz anfordert: [{asset,tag}].
function taggedAssets(html){
 const found=new Map();
 for(const [,asset,tag] of html.matchAll(/["']\.?\/?([A-Za-z0-9._-]+)\?v=([A-Za-z0-9._-]+)["']/g)){
  if(ASSETS.has(asset))found.set(asset+'?v='+tag,{asset,tag});
 }
 return [...found.values()];
}
// Alle Assets einer anderen Version laden. Gelingt das nicht vollständig, wird nichts verwendet.
async function stageAssets(list){
 const byTag=new Map();
 for(const item of list)byTag.set(item.tag,[...(byTag.get(item.tag)||[]),item.asset]);
 for(const [tag,assets] of byTag){
  const cache=await caches.open(STAGING_PREFIX+tag);
  await Promise.all(assets.map(async asset=>{
   const url=new URL(asset,SCOPE);url.searchParams.set('v',tag);
   if(await cache.match(url.href))return;
   const response=await fetch(url,{cache:'no-cache'});
   if(!response.ok)throw new Error(`${asset}: HTTP ${response.status}`);
   await cache.put(url.href,response);
  }));
 }
}
// Seiten: Netz zuerst. Nach einem Zeitlimit, bei Netzfehler oder Serverfehler (z. B. 404 während
// einer Veröffentlichung) gilt der Cache. Ohne Cache-Eintrag wird weiter auf das Netz gewartet.
// Verlangt die Seite aus dem Netz Assets einer anderen Version, gilt sie nur, wenn diese geladen sind.
function navigation(request,canonical){
 const network=fetch(request,{cache:'no-cache'});
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=response=>{if(!settled){settled=true;resolve(response)}};
  const fallback=async(error,response=null)=>{
   if(settled)return;
   const hit=await cached(canonical).catch(()=>null);
   if(hit)return finish(hit);
   if(response)return finish(response);
   if(error){settled=true;reject(error)}
  };
  const timer=setTimeout(()=>fallback(null),NAVIGATION_TIMEOUT);
  network.then(async response=>{
   clearTimeout(timer);
   if(settled)return;
   if(!response.ok)return fallback(null,response);
   try{
    const foreign=taggedAssets(await response.clone().text()).filter(item=>item.tag!==ASSET_TAG);
    if(foreign.length)await withTimeout(stageAssets(foreign),STAGING_TIMEOUT);
    finish(response);
   }catch(error){
    // Neue Seite ohne vollständige Assets: installierte, zusammenpassende Fassung zeigen.
    fallback(null,response);
   }
  },error=>{clearTimeout(timer);fallback(error)});
 });
}
// Asset mit fremdem oder ohne Kennzeichen: vorgeladene Datei oder Netz, nie eine Cache-Datei einer
// anderen Version. Assets ohne Kennzeichen (z. B. das Manifest) dürfen offline aus dem Cache kommen.
async function foreignAsset(request,url,canonical){
 const tag=url.searchParams.get('v');
 if(tag){
  const staged=await caches.open(STAGING_PREFIX+tag).then(cache=>cache.match(url.href)).catch(()=>null);
  if(staged)return staged;
  return fetch(request,{cache:'no-cache'});
 }
 try{
  const response=await fetch(request,{cache:'no-cache'});
  if(response.ok)return response;
  return (await cached(canonical))||response;
 }catch(error){
  const hit=await cached(canonical);
  if(hit)return hit;
  throw error;
 }
}

self.addEventListener('fetch',event=>{
 const {request}=event;
 const url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 // „Nach Update suchen“ fragt immer direkt den Server (compact.js).
 if(url.searchParams.has('update-check'))return;
 const asset=url.pathname.slice(SCOPE.pathname.length);
 const canonical=new URL(asset||'index.html',SCOPE).href;
 if(request.mode==='navigate'&&PAGES.has(asset)){
  event.respondWith(navigation(request,canonical));
 }else if(ASSETS.has(asset)){
  if(url.searchParams.get('v')===ASSET_TAG){
   event.respondWith(cached(canonical).then(response=>response||fetch(request)));
  }else{
   event.respondWith(foreignAsset(request,url,canonical));
  }
 }
});
