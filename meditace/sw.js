/* Meditace – offline režim a upozornění. Při nové verzi zvyš číslo v CACHE.
   Maže jen vlastní cache, ať nesahá na ostatní appky na stejné doméně. */
const PREFIX = "meditace-";
const CACHE = PREFIX + "v1";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-180.png?v=1", "./icon-192.png?v=1", "./icon-512.png?v=1"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  /* Spotify a Worker jdou mimo cache; adresa s přihlašovacím kódem se neukládá */
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const nav = e.request.mode === "navigate";
  e.respondWith((nav ? fetch(e.request.url, { cache: "no-cache" }) : fetch(e.request)).then(r => {
    if (r.ok) {
      const copy = r.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(nav ? "./index.html" : e.request, copy)).catch(() => {}));
    }
    return r;
  }).catch(() => caches.match(nav ? "./index.html" : e.request).then(r => r || Response.error())));
});

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "Meditace", {
      body: d.body || "Tento měsíc ještě chybí meditace.", icon: "./icon-192.png?v=1", tag: "meditace"
    }),
    d.badge && self.navigator.setAppBadge ? self.navigator.setAppBadge(d.badge).catch(() => {}) : null
  ]));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(w => w.length ? w[0].focus() : self.clients.openWindow("./")));
});
