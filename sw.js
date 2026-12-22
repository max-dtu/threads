const CACHE_NAME = 'threads-pwa-v298';
const ASSETS = [
  './',
  './index.html',
  './directory.html',
  './intros.html',
  './circles.html',
  './styles.css',
  './boards.css',
  './config.js',
  './ui.js',
  './locations.js',
  './i18n.js',
  './crypto.js',
  './storage.js',
  './chain.js',
  './sync.js',
  './publish.js',
  './app.js',
  './directory.js',
  './intros.js',
  './circles.js',
  './requests.json',
  './vouchers.json',
  './developers.json',
  './intros.json',
  './circles.json',
  './manifest.json',
  './intros-manifest.webmanifest',
  './icon.svg',
  './intros-icon.svg',
  './apple-touch-icon.png',
  './intros-apple-touch-icon.png',
  './og-card.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.href.startsWith('https://cdn.jsdelivr.net/npm/mermaid')) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((response) => {
            if (response && response.status === 200) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return response;
          })
      )
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Network-first (revalidating HTML against HTTP max-age cache) so updates apply immediately
  const fetchReq =
    event.request.mode === 'navigate' || event.request.destination === 'document'
      ? new Request(event.request, { cache: 'no-cache' })
      : event.request;
  event.respondWith(
    fetch(fetchReq)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
