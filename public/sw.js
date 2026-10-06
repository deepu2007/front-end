/* Previu service worker.
 *
 * Deliberately conservative — this is a patient-health app:
 *   - API traffic and anything cross-origin is NEVER intercepted or cached, so no
 *     PHI is written to Cache Storage by this worker.
 *   - Page navigations are network-first (a fresh index.html is what picks up new
 *     deploys); only if the network fails do we show /offline.html.
 *   - Only same-origin, content-hashed build files (/static/*) and the install
 *     icons are cached, cache-first. Hashed filenames are immutable, so this is
 *     safe, and it keeps a tab open across a deploy from losing its lazy chunks.
 */
const VERSION = 'v1';
const SHELL_CACHE = `previu-shell-${VERSION}`;
const STATIC_CACHE = `previu-static-${VERSION}`;
const MAX_STATIC_ENTRIES = 120;

// A response that followed a redirect (e.g. a host with cleanUrls turning
// /offline.html into /offline) cannot be served for a navigation — the browser
// fails the load. Re-wrap the body so the cached copy is a plain response.
async function plain(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  for (const path of ['/offline.html', '/icons/icon-192.png']) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`precache ${path}: ${res.status}`);
    await cache.put(path, await plain(res));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('previu-') && k !== SHELL_CACHE && k !== STATIC_CACHE)
          .map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function trimCache(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API (Railway) and third parties pass through

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline.html')),
    );
    return;
  }

  if (url.pathname.startsWith('/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(STATIC_CACHE).then((c) => c.put(request, copy)).then(() => trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES));
        }
        return res;
      })),
    );
  }
});
