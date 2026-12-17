'use strict';
const scope=self.registration.scope;
const prefix='toitore-shell:'+scope+':';
const cacheName=prefix+'v0.1.0-build2';
const files=['./','./index.html','./style.css','./domain.js','./app.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!request.url.startsWith(scope)) return;
  const url=new URL(request.url);
  if(request.mode==='navigate'){
    event.respondWith(caches.open(cacheName).then(async cache=>{
      if(url.pathname===new URL(scope).pathname||url.pathname===new URL('./index.html',scope).pathname){
        const shell=await cache.match('./index.html');
        if(shell)return shell;
      }
      return fetch(request).catch(()=>cache.match('./index.html'));
    }));
    return;
  }
  if (!files.some(path=>new URL(path,scope).href===request.url)) return;
  event.respondWith(caches.open(cacheName).then(async cache=>{const cached=await cache.match(request);return cached||fetch(request);}));
});
