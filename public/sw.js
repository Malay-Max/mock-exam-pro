const CACHE_NAME = "mockexam-pro-v4";
const APP_SHELL_ROUTES = ["/offline", "/exam", "/quiz", "/browse", "/manifest.webmanifest", "/icon.svg"];
const HTML_ROUTES = ["/offline", "/exam", "/quiz", "/browse"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const staticAssets = new Set();

      await Promise.allSettled(
        APP_SHELL_ROUTES.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { cache: "reload" }));
            if (res && res.ok) {
              await cache.put(url, res.clone());
              if (HTML_ROUTES.includes(url)) {
                const html = await res.text();
                const matches = html.match(/\/_next\/static\/[^"'\s<>\\)]+/g) || [];
                for (const assetUrl of matches) {
                  staticAssets.add(assetUrl);
                }
              }
            }
          } catch {
            // Ignore individual fetch errors during install
          }
        })
      );

      await Promise.allSettled(
        Array.from(staticAssets).map((assetUrl) =>
          cache.add(new Request(assetUrl, { cache: "reload" })).catch(() => undefined)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // CacheFirst for immutable Next.js static assets
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // NetworkFirst with cache fallback for HTML navigations
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match(req)) || (await caches.match(url.pathname));
          if (cached) return cached;
          const offlineFallback = await caches.match("/offline");
          if (offlineFallback) return offlineFallback;
          return new Response("Offline", { status: 503, statusText: "Offline" });
        })
    );
    return;
  }

  // Stale-while-revalidate for other GET assets (icons, manifest, etc.)
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
