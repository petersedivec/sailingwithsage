// Lets the tracker open with no signal. Uses the network first, the saved copy if it's slow or down.
const CACHE = 'rehearsal-v1';
const FILES = ['./', 'manifest.json', 'icon.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const live = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return live;
    const slow = new Promise(done => setTimeout(() => done(saved), 3000));
    return Promise.race([live.catch(() => saved), slow]);
  })());
});
