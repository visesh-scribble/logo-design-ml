// Service worker: makes Gourmet Studio and Gourmet Orders installable, and keeps them opening when offline.
// Pages are always fetched fresh first (so a new deploy shows at once); the saved copy is only used offline.
// API calls, WhatsApp pictures, uploads and other websites are never touched.
const VERSION = "v2";
const CACHE = "gs-" + VERSION;
const PRESAVE = ["/", "/orders.html", "/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(PRESAVE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("gs-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                       // fonts, CDNs: the browser handles them
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/wa-media/")) return;

  // Built JS/CSS: the file name changes with every build, so a saved copy is always right
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => save(req, res))));
    return;
  }

  // Pages: network first, then the saved copy, then the offline page
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => save(req, res))
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then(hit => hit || caches.match("/offline.html")))
    );
  }
});

// Keep a copy of good answers from our own server only
function save(req, res) {
  if (res.ok && res.type === "basic") {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return res;
}
