const CACHE_NAME = 'apex-duel-ultimate-x-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './assets/alpine-grass-hd.webp',
  './assets/alpine-trees-hd.webp',
  './assets/circuit-asphalt-hd.webp',
  './assets/far-circuit-skyline.webp',
  './assets/mountain-day.webp',
  './assets/mountain-sunset.webp',
  './assets/city-skyline-night-hd.webp',
  './assets/coastal-horizon-hd.webp',
  './assets/desert-canyon-hd.webp',
  './assets/gp-stadium-hd.webp',
  './assets/exhaust-flame-real.webp',
  './assets/nitro-flame-real.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
