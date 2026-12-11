const CACHE = 'orchid-monitor-v3';

const ASSETS = [
  '/index.html',
  '/style.css',
  '/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) =>
            key.startsWith('orchid-monitor-') &&
            key !== CACHE
          )
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin
  ) return;

  // API sensor tidak menggunakan cache
  if (url.pathname.startsWith('/.netlify/functions/')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
    );
    return;
  }

  // Prioritaskan halaman dan file terbaru
  if (
    request.mode === 'navigate' ||
    ASSETS.includes(url.pathname)
  ) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            const key = request.mode === 'navigate'
              ? '/index.html'
              : url.pathname;

            await cache.put(key, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const key = request.mode === 'navigate'
            ? '/index.html'
            : url.pathname;

          return (await caches.match(key)) ||
            Response.error();
        })
    );
  }
});
