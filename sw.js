// Tree Tosser - Copyright (c) 2026 Jumoo. Licensed under the GNU AGPL v3: see LICENSE.
// Lets the game be installed and played offline. The network always wins when there is one, so a
// deploy shows up on the next load and there is no version number to bump. Add any new file the
// game loads to FILES, or it won't work offline.
const CACHE = 'treetoss';
const FILES = ['./', 'levels.js', 'scene3d.js', 'models3d.js', 'vendor/three/three.min.js', 'manifest.webmanifest', 'icons/icon-192.png'];
const SLOW = 4000;   // ms to wait on a bad connection before using the saved copy
const urls = FILES.map(f => new URL(f, self.registration.scope).href);

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(urls.map(u => new Request(u, { cache: 'no-cache' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const key = e.request.url.split(/[?#]/)[0];   // ?flat and friends share the one saved page
  if (e.request.method !== 'GET' || !urls.includes(key)) return;
  const fresh = fetch(key, { cache: 'no-cache' }).then(async res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
    return res;
  });
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(key);
    if (!saved) return fresh;
    const slow = new Promise(r => setTimeout(r, SLOW, saved));
    return Promise.race([fresh.then(res => res.ok ? res : saved, () => saved), slow]);
  })());
  e.waitUntil(fresh.catch(() => { }));
});
