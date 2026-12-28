// Keeps a copy of the app itself so it opens without internet. API and database calls are never cached here.
const CACHE = 'jarvis-v3';
async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-cache' });
  const html = await page.clone().text();
  await cache.put('/', page);
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll([...new Set([...files, '/mic-worklet.js'])]);
}
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(precache()); });
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(page ? '/' : e.request, copy)); }
    return res;
  }).catch(async () => (await caches.match(page ? '/' : e.request, { ignoreVary: true })) ?? Response.error()));
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { /* show a plain alert */ }
  e.waitUntil(self.registration.showNotification(data.title || 'JARVIS', { body: data.body || '', icon: '/icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('/'))));
});
