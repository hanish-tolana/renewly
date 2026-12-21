// Offline support: keeps a copy of the app so it opens without a connection.
// Bump VERSION whenever app files change so visitors get the new copy.
const VERSION = 'renewly-v2.1.0';
const SHELL = [
  './',
  'index.html',
  'glass.css',
  'styles.css',
  'fx.js',
  'app.js',
  'view.js',
  'dates.js',
  'items.js',
  'ics.js',
  'store.js',
  'money.js',
  'statement.js',
  'vault.js',
  'manifest.webmanifest',
  'fonts/InterVariable-latin.woff2',
  'fonts/InterVariable-latin-ext.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'media/explainer-poster.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // cache: 'reload' skips the HTTP cache, so a new version never stores files from the old one.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('renewly-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Serve from the cache straight away, and refresh the cached copy in the background.
// The explainer video (media/) is never cached: it is large, and browsers fetch it in ranges.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The video is large and streamed in ranges, so it always comes from the network. Its poster image is kept offline.
  if (url.pathname.endsWith('.mp4')) return;

  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const key = request.mode === 'navigate' ? 'index.html' : request;
      const cached = await cache.match(key, { ignoreSearch: true });
      const network = fetch(request)
        .then((response) => {
          if (response.status === 200 && response.type === 'basic') cache.put(key, response.clone());
          return response;
        })
        .catch(() => cached);
      if (cached) {
        event.waitUntil(network.catch(() => {}));
        return cached;
      }
      return network.then((r) => r || Response.error());
    }),
  );
});
