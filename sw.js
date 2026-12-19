importScripts('./version.js?v=qs2-dev121');

const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX='evv-quickscout:'+SCOPE.pathname+':v';
const CACHE=CACHE_PREFIX+String(globalThis.EVV_VERSION).replaceAll('.','-');
const LAUNCHERS=new Set(['start.html','spiel.html']);
const ASSETS=new Set([
 'index.html',...LAUNCHERS,'styles.css','quickscout-theme.css','live-ux.css','version.js','app.js','compact.js','manifest.webmanifest',
 'roster.js','formationen.js','court-board.js','court-board.css','scouting-analysis.js','matchplan.js','matchplan.css','video-entry.js','video-entry.css',
]);
const INDEX=new URL('index.html',SCOPE).href;

self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...ASSETS].map(asset=>new Request(new URL(asset,SCOPE),{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const {request}=event;
 const url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 const asset=url.pathname.slice(SCOPE.pathname.length);
 const canonical=new URL(asset,SCOPE).href;
 if(request.mode==='navigate'&&(asset===''||asset==='index.html')){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(INDEX)).then(response=>response||fetch(request)));
 }else if(request.mode==='navigate'&&LAUNCHERS.has(asset)){
  event.respondWith(fetch(request,{cache:'no-cache'}).catch(async error=>{
   const cached=await (await caches.open(CACHE)).match(canonical);
   if(cached)return cached;
   throw error;
  }));
 }else if(ASSETS.has(asset)){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(canonical)).then(response=>response||fetch(request)));
 }
});
