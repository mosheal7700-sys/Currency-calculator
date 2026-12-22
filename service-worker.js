const CACHE_NAME = 'travel-pwa-v112';
const APP_SHELL = [
 './','./index.html','./Currency-calculator.html','./manifest.json','./theme.js',
 './journal/','./journal/index.html','./journal/style.css','./journal/app.js',
 './icons/icon-180.png','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-512-maskable.png','./icons/favicon-32.png','./icons/favicon-16.png'
];
const RATES_URL_PREFIX='https://latest.currency-api.pages.dev/v1/currencies/ils.json';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(APP_SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.href.startsWith(RATES_URL_PREFIX)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE_NAME);try{const live=await fetch(req);if(live&&live.ok)await cache.put(req,live.clone());return live}catch(e){const old=await cache.match(req);if(old)return old;throw e}})());return;
 }
 if(url.origin===self.location.origin){
  event.respondWith((async()=>{const cache=await caches.open(CACHE_NAME);const cached=await cache.match(req);if(cached)return cached;try{const response=await fetch(req);if(response&&response.ok)await cache.put(req,response.clone());return response}catch(e){if(req.mode==='navigate'){const path=url.pathname;const fallback=path.includes('/journal')?'./journal/index.html':'./index.html';const found=await cache.match(fallback);if(found)return found}throw e}})());
 }
});
