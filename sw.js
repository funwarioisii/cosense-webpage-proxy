/* eslint-disable no-restricted-globals */
const VERSION = 'v1';
const CACHE_NAME = `cosense-proxy-${VERSION}`;
const SCOPE_PATH = new URL(self.registration.scope).pathname; // e.g. '/app/'
const INDEX = SCOPE_PATH + 'index.html';
const PRECACHE_URLS = [
  SCOPE_PATH,
  INDEX,
  SCOPE_PATH + 'style.css',
  SCOPE_PATH + 'manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Use fresh copies
      await cache.addAll(PRECACHE_URLS.map((u) => new Request(u, { cache: 'reload' })));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('cosense-proxy-') && n !== CACHE_NAME).map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Navigation fallback for SPA routes like /share
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(INDEX);
        if (cached) return cached;
        try {
          const fresh = await fetch(INDEX);
          cache.put(INDEX, fresh.clone());
          return fresh;
        } catch (err) {
          return new Response('<h1>Offline</h1>', { headers: { 'Content-Type': 'text/html' }, status: 200 });
        }
      })()
    );
    return;
  }

  // Cache-first for static assets
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const fresh = await fetch(request);
        if (request.method === 'GET' && fresh && fresh.ok) {
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch (err) {
        // Fallback to cached index for some same-origin HTML requests
        if (request.destination === 'document') {
          const doc = await cache.match(INDEX);
          if (doc) return doc;
        }
        throw err;
      }
    })()
  );
});
