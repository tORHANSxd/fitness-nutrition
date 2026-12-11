const CACHE_NAME = "torhans-manual-20261211-v1";
const PRECACHE_URLS = [
  "/manual/index.html",
  "/manual",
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

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(isDoc ? "/manual/index.html" : request);
      const networkPromise = fetch(request)
        .then((res) => {
          if (res && res.ok) {
            cache.put(isDoc ? "/manual/index.html" : request, res.clone());
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      if (fresh) return fresh;
      if (isDoc) {
        const fallback = await cache.match("/manual/index.html");
        if (fallback) return fallback;
      }
      return Response.error();
    })
  );
});
