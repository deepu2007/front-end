/* Previu service worker.
 *
 * Deliberately conservative — this is a patient-health app:
 *   - API traffic and anything cross-origin is NEVER intercepted or cached, so no
 *     PHI is written to Cache Storage by this worker.
 *   - Page navigations are network-first (a fresh index.html is what picks up new
 *     deploys); only if the network fails do we show /offline.html.
 *   - Web Push handlers are at the bottom of this file.
 *   - Only same-origin, content-hashed build files (/static/*) and the install
 *     icons are cached, cache-first. Hashed filenames are immutable, so this is
 *     safe, and it keeps a tab open across a deploy from losing its lazy chunks.
 */
const VERSION = 'v2';
const SHELL_CACHE = `previu-shell-${VERSION}`;
const STATIC_CACHE = `previu-static-${VERSION}`;
const MAX_STATIC_ENTRIES = 120;
const SHELL_PATHS = ['/offline.html', '/offline.js', '/icons/icon-192.png'];

// A response that followed a redirect (e.g. a host with cleanUrls turning
// /offline.html into /offline) cannot be served for a navigation — the browser
// fails the load. Re-wrap the body so the cached copy is a plain response.
async function plain(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  for (const path of SHELL_PATHS) {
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

  // offline.html's script must load while offline, so serve it from the shell cache.
  if (url.pathname === '/offline.js') {
    event.respondWith(caches.match('/offline.js').then((hit) => hit || fetch(request)));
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

/* ── Web Push ──────────────────────────────────────────────────────────────
 * The server sends generic text only (no names or results) — see
 * PushNotificationService on the backend. A push event MUST end in a visible
 * notification (we subscribe with userVisibleOnly), so a malformed payload still
 * shows a neutral one rather than nothing.
 */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* fall through to defaults */ }

  event.waitUntil(self.registration.showNotification(data.title || 'Previu', {
    body: data.body || 'You have a new notification. Open Previu for details.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || undefined,
    data: { url: typeof data.url === 'string' ? data.url : '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // Only ever open a path on our own origin, whatever the payload says.
  let target = new URL('/', self.location.origin);
  try {
    const candidate = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
    if (candidate.origin === self.location.origin) target = candidate;
  } catch (e) { /* keep the default */ }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          return client.focus().then((focused) => ('navigate' in focused ? focused.navigate(target.href) : focused));
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
