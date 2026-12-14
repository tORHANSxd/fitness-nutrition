const CACHE_NAME = "torhans-manual-20261214-fresharms1";
const PRECACHE_URLS = [
  "/manual/index.html",
  "/manual/manifest.webmanifest",
  "/manual/apple-touch-icon.png",
  "/manual/icon-192.png",
  "/manual/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("torhans-manual-") && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/manual")) return;

  const isDoc = url.pathname === "/manual" || url.pathname === "/manual/" || url.pathname === "/manual/index.html";

  if (!isDoc && !PRECACHE_URLS.includes(url.pathname)) return;
  const cacheKey = isDoc ? "/manual/index.html" : request;
  const cache = caches.open(CACHE_NAME);
  const fresh = fetch(request).catch(() => null);
  event.waitUntil(Promise.all([cache, fresh]).then(([store, response]) => {
    if (response && response.ok) return store.put(cacheKey, response.clone());
  }).catch(() => {}));
  event.respondWith(cache.then(async (store) =>
    (await store.match(cacheKey)) || (await fresh) || Response.error()
  ));
});
