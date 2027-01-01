const CACHE_NAME = 'hearth-and-word-v10';
const ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/js/words.js',
  '/js/dictionary.js',
  '/js/tracks.js',
  '/js/music.js',
  '/js/app.js',
  '/js/elfle.js',
  '/js/draw.js',
  '/js/enojes-rules.js',
  '/js/enojes.js',
  '/js/cats-rules.js',
  '/js/cats.js',
  '/js/grid-rules.js',
  '/js/grid.js',
  '/js/poker-rules.js',
  '/js/poker.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.url.includes('/api/')) return;
  // Songs are big and arrive in pieces, which the cache can't store
  if (req.url.includes('/music/')) return;
  event.respondWith(
    fetch(req)
      .then(res => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(req, clone));
        return res;
      })
      .catch(async () => (await caches.match(req)) || caches.match(req, { ignoreSearch: true }))
  );
});
