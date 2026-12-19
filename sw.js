importScripts('./version.js?v=qs2-dev13');

// Update-Strategie (ab dev.12.1, siehe docs/UPDATE.md):
// - Seitenaufrufe (index.html, start.html, spiel.html) gehen zuerst ins Netz, nach
//   NAVIGATION_TIMEOUT ms oder ohne Netz liefert der Cache die installierte Fassung.
// - Assets mit dem Versionskennzeichen dieses Service Workers (?v=ASSET_TAG) kommen aus dem
//   Versions-Cache. Assets mit anderem oder ohne Kennzeichen gehören zu einer anderen
//   (neueren) index.html und gehen deshalb zuerst ins Netz.
// - Der Cache wird nur bei der Installation befüllt. So bleiben index.html und alle Assets
//   offline immer eine zusammenpassende Version.
const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX='evv-quickscout:'+SCOPE.pathname+':v';
const CACHE=CACHE_PREFIX+String(globalThis.EVV_VERSION).replaceAll('.','-');
const ASSET_TAG='qs2-dev13';
const NAVIGATION_TIMEOUT=3000;
const LAUNCHERS=new Set(['start.html','spiel.html']);
const PAGES=new Set(['','index.html',...LAUNCHERS]);
const ASSETS=new Set([
 'index.html',...LAUNCHERS,'styles.css','quickscout-theme.css','live-ux.css','version.js','app.js','compact.js','manifest.webmanifest',
 'roster.js','formationen.js','court-board.js','court-board.css','scouting-analysis.js','matchplan.js','matchplan.css','video-entry.js','video-entry.css',
]);

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll([...ASSETS].map(asset=>new Request(new URL(asset,SCOPE),{cache:'reload'})));
  // Ein CDN kann kurz nach der Veröffentlichung noch alte Dateien liefern. Passt version.js
  // nicht zu diesem Service Worker, schlägt die Installation fehl und der Browser versucht
  // es beim nächsten Update-Check erneut. Der alte Service Worker bleibt so lange aktiv.
  const version=await (await cache.match(new URL('version.js',SCOPE).href))?.text();
  if(!version?.includes(JSON.stringify(String(globalThis.EVV_VERSION)))){
   await caches.delete(CACHE);
   throw new Error('version.js passt nicht zu sw.js');
  }
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
 if(event.data?.type==='version')event.source?.postMessage({type:'version',version:globalThis.EVV_VERSION});
});

async function cached(canonical){
 return (await caches.open(CACHE)).match(canonical);
}
// Netz zuerst. Nach einem Zeitlimit oder bei Netzfehler gilt der Cache. Ohne Cache-Eintrag
// wird weiter auf das Netz gewartet.
function networkFirst(request,canonical,timeout){
 const network=fetch(request,{cache:'no-cache'});
 return new Promise((resolve,reject)=>{
  let settled=false;
  const fallback=async error=>{
   if(settled)return;
   const response=await cached(canonical).catch(()=>null);
   if(response){settled=true;resolve(response);return}
   if(error){settled=true;reject(error)}
  };
  const timer=timeout?setTimeout(()=>fallback(null),timeout):null;
  network.then(response=>{
   clearTimeout(timer);
   if(settled)return;
   // Serverfehler (z. B. 404 während einer Veröffentlichung) offline-fest abfangen.
   if(!response.ok)return cached(canonical).then(hit=>{settled=true;resolve(hit||response)},()=>{settled=true;resolve(response)});
   settled=true;resolve(response);
  },error=>{clearTimeout(timer);fallback(error)});
 });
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
  event.respondWith(networkFirst(request,canonical,NAVIGATION_TIMEOUT));
 }else if(ASSETS.has(asset)){
  if(url.searchParams.get('v')===ASSET_TAG){
   event.respondWith(cached(canonical).then(response=>response||fetch(request)));
  }else{
   event.respondWith(networkFirst(request,canonical,NAVIGATION_TIMEOUT));
  }
 }
});
