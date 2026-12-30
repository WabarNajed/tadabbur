'use strict';
const NAME='tad-listen-preview-shell-v1', INDEX=new URL('index.html',self.registration.scope).href;
self.addEventListener('install', e=>e.waitUntil(caches.open(NAME).then(c=>c.add(INDEX)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||e.request.mode!=='navigate'||!u.href.startsWith(self.registration.scope))return;const path=new URL('index.html',self.registration.scope).pathname;if(u.pathname!==path&&u.pathname!==new URL(self.registration.scope).pathname)return;e.respondWith(fetch(e.request).then(async r=>{if(r.ok)(await caches.open(NAME)).put(INDEX,r.clone()).catch(()=>{});return r}).catch(()=>caches.match(INDEX).then(r=>r||Response.error())))});
