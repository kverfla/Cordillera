// Minifig ID offline support. Bump VERSION whenever the app's files change.
const VERSION = "minifig-v10";
const IMAGES = "minifig-images-v1";
const SHARED = "minifig-shared";
const CORE = [
  "./", "./index.html", "./app.js", "./sources.js", "./claude.js", "./install.js", "./catalog.js", "./parts.js", "./viewer.js", "./organize.js", "./detect.js", "./collection.js", "./sync.js",
  "./manifest.webmanifest", "./vendor/anthropic-sdk-1.21.0.mjs",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./icons/favicon-32.png",
];
const IMAGE_HOSTS = /(^|\.)(bricklink\.com|rebrickable\.com|brickognize\.com|brickset\.com)$/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  const keep = new Set([VERSION, IMAGES, SHARED]);
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // A photo shared from another app (Android share sheet, Windows share): park it and open the app.
  if (req.method === "POST" && url.origin === location.origin && url.pathname.endsWith("/share-target")) {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== "GET") return;

  // The page: network first so updates arrive, cached copy when offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(VERSION).then((c) => c.put("./index.html", copy));
          return r;
        })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }

  // Sync settings: network first, so a changed config takes effect.
  if (url.origin === location.origin && url.pathname.endsWith("/firebase-config.js")) {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
          return r;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // The catalogs: stale-while-revalidate, so it works offline and picks up rebuilds.
  if (url.origin === location.origin && /\/data\/(catalog|parts)\.json$/.test(url.pathname)) {
    e.respondWith(
      caches.open(VERSION).then(async (c) => {
        const hit = await c.match(req);
        const fresh = fetch(req)
          .then((r) => (r.ok && c.put(req, r.clone()), r))
          .catch(() => hit || Response.error());
        return hit || fresh;
      }),
    );
    return;
  }

  // Own files and fonts: cache first, filled as they load.
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(cacheFirst(req, VERSION));
    return;
  }

  // Catalog pictures, so saved figures still show offline. API calls pass straight through.
  const brickognizePicture = url.hostname === "storage.googleapis.com" && url.pathname.startsWith("/brickognize-static/");
  if (req.destination === "image" && (IMAGE_HOSTS.test(url.hostname) || brickognizePicture)) {
    e.respondWith(cacheFirst(req, IMAGES, 300));
  }
});

async function cacheFirst(req, cacheName, maxEntries) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    const cache = await caches.open(cacheName);
    await cache.put(req, res.clone());
    if (maxEntries) trim(cache, maxEntries);
  }
  return res;
}

async function trim(cache, maxEntries) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - maxEntries))) await cache.delete(k);
}

async function receiveShare(req) {
  try {
    const form = await req.formData();
    const file = form.getAll("photo").find((f) => f && typeof f !== "string");
    if (file) {
      const cache = await caches.open(SHARED);
      await cache.put("./shared-photo", new Response(file, { headers: { "content-type": file.type || "image/jpeg" } }));
      return Response.redirect("./?shared=1", 303);
    }
  } catch {
    /* fall through */
  }
  return Response.redirect("./", 303);
}
