/* Repair Series PWA Service Worker (website only) */
const STATIC_CACHE = "rs-static-v1";
const PAGE_CACHE = "rs-pages-v1";
const IMAGE_CACHE = "rs-images-v1";
const MAX_IMAGE_ENTRIES = 80;
const OFFLINE_URL = "/offline";

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/web-app-manifest-192x192.png",
  "/web-app-manifest-512x512.png",
  "/logo.png",
];

const NEVER_CACHE_PATH_PREFIXES = [
  "/api/",
  "/auth",
  "/dashboard",
  "/cart/checkout",
  "/partners",
  "/book/",
  "/dev/",
];

const NEVER_CACHE_HOSTS = [
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "firestore.googleapis.com",
  "firebase.googleapis.com",
  "checkout.razorpay.com",
  "api.razorpay.com",
  "api.cloudinary.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([STATIC_CACHE, PAGE_CACHE, IMAGE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => !validCaches.has(n)).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      await cache.delete(keys[0]);
      await trimCache(cacheName, maxEntries);
    }
  } catch {
    // ignore trim errors
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  if (NEVER_CACHE_HOSTS.includes(url.hostname)) return;

  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin && NEVER_CACHE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Cache-first for hashed Next static bundles & local static assets/fonts
  if (
    (isSameOrigin &&
      (url.pathname.startsWith("/_next/static/") ||
        url.pathname.endsWith(".png") ||
        url.pathname.endsWith(".svg") ||
        url.pathname.endsWith(".ico"))) ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      }),
    );
    return;
  }

  // Stale-while-revalidate for public images (Cloudinary / Unsplash / same-origin)
  if (req.destination === "image") {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) {
              cache.put(req, res.clone());
              trimCache(IMAGE_CACHE, MAX_IMAGE_ENTRIES);
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // Stale-while-revalidate for public storefront document navigations
  if (isSameOrigin && req.mode === "navigate") {
    event.respondWith(
      caches.open(PAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(async () => {
            if (cached) return cached;
            const offlinePage = await caches.match(OFFLINE_URL);
            return offlinePage || Response.error();
          });
        return cached || networkPromise;
      }),
    );
  }
});
