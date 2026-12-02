/* Console service worker: makes the page an installable app that also opens offline. Nothing private is cached:
   API, history and streams always go to the network; only the app shell (the page and its static files) is kept.
   Every address is relative to where this file is served, so each console (one per bot, any host or path) is its
   own app with its own cache and never touches another's. */
const BASE = new URL("./", self.location).href;
const SHELL = "console-shell-v3:" + BASE;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith("console-shell") && k.endsWith(BASE) && k !== SHELL || k === "console-shell-v2").map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
const keep = (req, r) => { if (r.ok && r.type === "basic" && !r.redirected) { const c = r.clone(); caches.open(SHELL).then((s) => s.put(req, c)); } return r; };
self.addEventListener("fetch", (e) => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || !u.href.startsWith(BASE)) return;
  if (req.mode === "navigate") {  // the page: always fresh (a login redirect passes through); the kept copy only offline
    if (u.pathname !== new URL(BASE).pathname && u.pathname !== new URL("index.html", BASE).pathname) return;
    e.respondWith(fetch(req).then((r) => keep(BASE, r)).catch(() => caches.match(BASE).then((r) => r || Response.error())));
    return;
  }
  if (!u.href.startsWith(BASE + "static/")) return;
  e.respondWith(fetch(req).then((r) => keep(req, r)).catch(() => caches.match(req).then((r) => r || Response.error())));
});
