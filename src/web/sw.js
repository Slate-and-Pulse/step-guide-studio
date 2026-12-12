const CACHE_NAME = 'stepguide-pwa-v0.5.2';
const CORE_ASSETS = [
  './',
  './index.html',
  './landing.css',
  './landing.js',
  './app/',
  './app/index.html',
  './privacy.html',
  './app.css',
  './viewer.css',
  './web.js',
  './viewer.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isHtmlOrCoreCode =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.webmanifest');

  if (isHtmlOrCoreCode) {
    // Network-first with offline cache fallback so fresh deploys appear on the
    // very first reload while keeping 100% offline PWA functionality.
    event.respondWith(
      fetch(event.request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then(cached => {
            if (cached) return cached;
            if (event.request.mode === 'navigate') {
              if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
                return caches.match('./app/index.html', { ignoreSearch: true });
              }
              return caches.match('./index.html', { ignoreSearch: true });
            }
            return cached;
          })
        )
    );
    return;
  }

  // Static icons/assets: cache-first with background refresh
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      const networkFetch = fetch(event.request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
