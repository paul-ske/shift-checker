// Offline support: serve from cache straight away, refresh the cache in the background.
// Bump VERSION when files are added or renamed.
const VERSION = 'v2';
const CACHE = `shift-checker-${VERSION}`;
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'shifts.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request)
        .then(async (res) => {
          if (res.ok) await cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => cached);
      // Keep the worker alive until the background refresh is stored, or iOS may stop it first
      e.waitUntil(fresh);
      return cached || fresh;
    }),
  );
});
