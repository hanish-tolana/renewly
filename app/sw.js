// Offline support: keeps a copy of the app so it opens without internet.
// Written by scripts/offline.mjs from the files the pages load. Run it after changing the app.
const VERSION = 'cadentia-v2.0.0-c1f1be0f';
const SHELL = [
  './',
  'app.js',
  'dates.js',
  'fonts/InterVariable-latin-ext.woff2',
  'fonts/InterVariable-latin.woff2',
  'fx.js',
  'glass.css',
  'guide.js',
  'guides/find-forgotten-subscriptions.html',
  'guides/track-expiry-dates.html',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'ics.js',
  'index.html',
  'items.js',
  'manifest.webmanifest',
  'media/explainer-poster.jpg',
  'media/explainer.vtt',
  'money.js',
  'statement.js',
  'store.js',
  'styles.css',
  'suite.css',
  'suite.js',
  'theme.js',
  'vault.js',
  'view.js',
];
// ---- end of the generated part

const APP = VERSION.slice(0, VERSION.indexOf('-v') + 2);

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
      // Only this app's old copies: the other apps live on the same address and share this storage.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(APP) && k !== VERSION && !k.endsWith('inbox')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Answers from the saved copy, all from one version, so old and new files never mix. A new version
// arrives as a new sw.js, which the browser looks for each time the app opens.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The video is large and streamed in ranges, so it always comes from the network.
  if (request.method !== 'GET' || request.headers.has('range') || url.pathname.endsWith('.mp4')) return;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const saved = await cache.match(request, { ignoreSearch: true });
      if (saved) return saved;
      try {
        return await fetch(request);
      } catch {
        return (request.mode === 'navigate' && (await cache.match('index.html'))) || Response.error();
      }
    }),
  );
});
