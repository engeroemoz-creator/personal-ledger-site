const PREFIX = 'personal-ledger-cache-' + self.registration.scope + '-';
const BUILD_VERSION = "v1.1.0-5c0fc7e7";
const CACHE_NAME = PREFIX + BUILD_VERSION;
const PRECACHE_ASSETS = [
  "./",
  "./assets/icons-ClFgqaYb.js",
  "./assets/img_chara_01-DejcLXc2.png",
  "./assets/img_chara_02-CCFqVW9v.png",
  "./assets/img_chara_03-DQ4jRNuC.png",
  "./assets/index-B405LT4I.css",
  "./assets/index-BUFikav0.js",
  "./assets/kitten-cuddle-Cx6B4yK1.png",
  "./assets/kitten-lucky-D2j5ULwy.png",
  "./assets/kitten-paws-BQkMaa0D.png",
  "./assets/kitten-poses-DlBOi2mp.png",
  "./assets/react-iYhgMDSC.js",
  "./assets/supabase-gggzLGR4.js",
  "./assets/watercolor-BrMwmqCS.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon.svg",
  "./index.html",
  "./manifest.webmanifest"
];
const SCOPE_PATH = new URL(self.registration.scope).pathname;

async function fetchAndCache(cache, url) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      await cache.put(url, response);
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function precacheAll(cache, urls, concurrency = 3) {
  let index = 0;
  async function worker() {
    while (index < urls.length) {
      const current = urls[index];
      index += 1;
      await fetchAndCache(cache, current);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, urls.length) }, () => worker());
  await Promise.all(workers);
}

self.addEventListener('install', (event) => {
  if (!Array.isArray(PRECACHE_ASSETS) || PRECACHE_ASSETS.length === 0) {
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => precacheAll(cache, PRECACHE_ASSETS, 3))
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key === 'personal-ledger-cache-v1' ||
                (key.startsWith(PREFIX) && key !== CACHE_NAME)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only intercept same-origin requests within this app's scope (important on shared GitHub Pages origins)
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE_PATH)) return;
  // Never intercept the service worker script itself
  if (url.pathname === SCOPE_PATH + 'sw.js') return;

  // Navigation requests: serve the consistent precached app shell from this SW's cache.
  // Never overwrite CACHE_NAME's index.html with a newer network response, otherwise
  // going offline before the new SW activates would reference uncached hashed assets.
  // Updates are detected via sw.js update checks and applied only when the user accepts.
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match('./index.html')) || (await cache.match('./'));
        if (cached) {
          return cached;
        }
        return fetch(req);
      })
    );
    return;
  }

  // Hashed Vite assets: cache-first (immutable content-hashed chunks, CSS, and PNGs)
  if (url.pathname.startsWith(SCOPE_PATH + 'assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      })
    );
    return;
  }

  // Other in-scope static assets (manifest, icons): stale-while-revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
