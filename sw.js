const CACHE_NAME = 'nz-south-island-2026-v13';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './booked-menus.json',
  './souvenirs.json',
  './manifest.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon-32.png'
];
const DATA_CACHE_KEY = './trip-data.enc.json';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        SHELL_ASSETS.map(async (asset) => {
          const res = await fetch(asset, { cache: 'no-store' });
          if (res && res.ok) await cache.put(asset, res.clone());
        })
      );
      try {
        const res = await fetch(`./trip-data.enc.json?sw=${Date.now()}`, { cache: 'no-store' });
        if (res && res.ok) await cache.put(DATA_CACHE_KEY, res.clone());
      } catch {
        // Offline during install is fine
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Encrypted trip data: network-first (bypass HTTP cache), single canonical cache key
  if (url.pathname.endsWith('trip-data.enc.json')) {
    event.respondWith(
      fetch(new Request(url.href, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(DATA_CACHE_KEY, copy));
          }
          return res;
        })
        .catch(() => caches.match(DATA_CACHE_KEY))
    );
    return;
  }

  // Icons: cache-first
  if (url.pathname.includes('/icons/')) {
    event.respondWith(
      caches.match(event.request).then((cached) =>
        cached || fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
      )
    );
    return;
  }

  // App shell (HTML/CSS/JS/manifest): network-first when online so iOS PWA updates immediately,
  // with instant offline cache fallback when no signal!
  const canonicalKey = url.pathname.endsWith('/') ? './index.html' : url.pathname;
  event.respondWith(
    fetch(new Request(url.href, { cache: 'no-store' }))
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, copy.clone());
            if (url.pathname.endsWith('/')) cache.put('./', copy);
          });
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((m) => m || caches.match(canonicalKey) || caches.match('./index.html')))
  );
});
