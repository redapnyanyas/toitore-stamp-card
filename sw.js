'use strict';
const scope=self.registration.scope;
const prefix='toitore-shell:'+scope+':';
// A distinct URL avoids promoting old HTTP-cached JS into a new offline shell.
const revision='v0.1.42';
const cacheName=prefix+revision;
const versioned=path=>path+'?v='+revision;
const appPage=versioned('./index.html');
const files=[
  './asobi-stamps/gold-scroll.webp',
  './asobi-stamps/shape-butterfly.svg',
  './asobi-stamps/shape-hanamaru.svg',
  './asobi-stamps/shape-smile.svg',
  './picture-icons/lion.webp',
  './picture-icons/panda.webp',
  './picture-icons/plane.webp',
  './picture-icons/pudding.webp',
  './picture-icons/firetruck.webp',

  './asobi-stamps/art-cupcake.webp',
  './asobi-stamps/art-excavator.webp',
  './asobi-stamps/art-ice.webp',
  './asobi-stamps/art-pancakes.webp',
  './asobi-stamps/art-shinkansen.webp',
  './asobi-stamps/art-shooting.webp',
  './asobi-stamps/shape-car.webp',
  './asobi-stamps/shape-crown.webp',
  './asobi-stamps/shape-hearts.webp',
  './asobi-stamps/shape-stars.webp',
'./picture-icons/cake.webp','./picture-icons/donut.webp','./picture-icons/pansy.webp','./picture-icons/parfait.webp','./picture-icons/penguin.webp','./picture-icons/rose.webp','./picture-icons/sunflower.webp','./stamp.woff','./picture-icons/candy.webp',appPage,versioned('./style.css'),versioned('./reconcile.css'),versioned('./domain.js'),versioned('./reconcile.js'),versioned('./sync.js'),versioned('./app.js'),'./manifest.webmanifest','./icons/stamp-card-192.png','./icons/stamp-card-512.png','./icons/stamp-card-maskable-512.png','./icons/stamp-card-apple-180.png',
  './asobi-stamps/shape-heart.svg',
  './asobi-stamps/shape-star.svg',
  './asobi-stamps/shape-flower.svg',
  './asobi-stamps/shape-moon.svg',
  './asobi-stamps/shape-leaf.svg',
  './asobi-stamps/shape-snow.svg',
  './asobi-stamps/shape-cloud.svg',
  './asobi-stamps/shape-sun.svg',
  './asobi-stamps/shape-sparkle.svg',
  './asobi-stamps/shape-fire.svg',
  './asobi-stamps/shape-house.svg',
  './asobi-stamps/shape-cat.png',
  './asobi-stamps/shape-rabbit.png',
  './asobi-stamps/shape-bow.png',
  './asobi-stamps/shape-plane.png',
  './asobi-stamps/shape-triceratops.png',
  './asobi-stamps/shape-longneck.png',
  './asobi-stamps/shape-trex.png',
  './asobi-stamps/art-police.png',
  './asobi-stamps/art-ambulance.png',
  './asobi-stamps/art-firetruck.png',
  './asobi-stamps/art-rainbow.png',
  './asobi-stamps/art-rocket.png',
  './asobi-stamps/art-cake.png',
  './asobi-stamps/art-penguin.png',
  './asobi-stamps/art-cherry.png',
  './asobi-stamps/art-strawberry.png',
  './picture-icons/apple.webp',
  './picture-icons/balloons.webp',
  './picture-icons/biscuit.webp',
  './picture-icons/book.webp',
  './picture-icons/car.webp',
  './picture-icons/chair.webp',
  './picture-icons/dinosaur.webp',
  './picture-icons/gift.webp',
  './picture-icons/onigiri.webp',
  './picture-icons/poop.webp',
  './picture-icons/rabbit.webp',
  './picture-icons/settings.svg',
  './picture-icons/strawberry.webp',
  './picture-icons/teddy.webp',
  './picture-icons/ticket.svg',
  './picture-icons/toilet.svg',
  './picture-icons/train.webp',
  './picture-icons/travel.webp',
  './picture-icons/tulip.webp',
  './picture-icons/water.webp',
  './reward-art/snack.webp',
  './reward-art/fruit.webp',
  './reward-art/meal.webp',
  './reward-art/outing.webp',
  './reward-art/toy.webp'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files.map(path=>new Request(new URL(path,scope),{cache:'reload'})))).then(()=>self.skipWaiting()));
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
        const shell=await cache.match(appPage);
        if(shell)return shell;
      }
      return fetch(request).catch(()=>cache.match(appPage));
    }));
    return;
  }
  if (!files.some(path=>new URL(path,scope).href===request.url)) return;
  event.respondWith(caches.open(cacheName).then(async cache=>{const cached=await cache.match(request);return cached||fetch(request);}));
});
