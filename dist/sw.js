'use strict';

// Offline support. Online players always load the latest files from the network; the cache
// is only used when the network is unavailable or too slow. VERSION names the cache. The
// Cloudflare build (tools/build.js) sets it automatically; change it by hand only for a manual deploy.
const VERSION = '2026-12-13.5';
const CACHE = `devour-district-${VERSION}`;
const CORE = [
  './',
  'styles.css',
  'game.js',
  'pwa.js',
  'leaderboard.js',
  'terrain.js',
  'assets/kenney-frames.js',
  'assets/kenney.webp',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-192.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];
// On a slow connection, a cached copy is used after this long. The network answer still
// refreshes the cache for next time.
const NETWORK_TIMEOUT = 5000;

self.addEventListener('install', (event) => {
  // A new version takes over straight away; pwa.js reloads open pages at a safe moment.
  // cache: 'reload' skips the HTTP cache so the offline copy is never stale.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('devour-district-') && name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

async function cachedCopy(cache, request) {
  return (await cache.match(request, { ignoreSearch: true })) ??
    (request.mode === 'navigate' ? await cache.match('./') : undefined);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The leaderboard API always goes to the network and is never cached.
  if (url.pathname.startsWith(new URL('api/', self.registration.scope).pathname)) return;
  const opening = caches.open(CACHE);
  // 'no-cache' asks the server whether the file changed, so the browser's own cache never
  // hides an update; unchanged files come back as a quick "not modified".
  let saving = Promise.resolve();
  const network = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      saving = opening.then((cache) => cache.put(request, copy));
    }
    return response;
  });
  // Keeps the worker alive until the fresh copy is saved, even if the cached one was served.
  event.waitUntil(network.then(() => saving).catch(() => {}));
  event.respondWith((async () => {
    const cached = await cachedCopy(await opening, request);
    if (!cached) return network;
    let timer;
    const slow = new Promise((resolve) => { timer = setTimeout(() => resolve(cached), NETWORK_TIMEOUT); });
    try {
      return await Promise.race([network, slow]);
    } catch {
      return cached;
    } finally {
      clearTimeout(timer);
    }
  })());
});
