const CACHE = 'orchid-monitor-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(['/index.html', '/style.css', '/app.js'])
    )
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
  } else if (['/style.css', '/app.js'].includes(url.pathname)) {
    event.respondWith(
      fetch(request).catch(() => caches.match(url.pathname))
    );
  }
});
