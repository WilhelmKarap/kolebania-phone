const CACHE='kolebania-v12';
const ASSETS=['./','./index.html','./style.css','./app.js?v=12','./travel.js?v=12','./travel-ui.js?v=12','./dsp.js?v=6','./experimental.js?v=6','./tracking.js','./generator-worklet.js?v=12','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('kolebania-')&&key!==CACHE).map(key=>caches.delete(key)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{const request=event.request;if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;event.respondWith(caches.match(request).then(cached=>cached||fetch(request)));});
