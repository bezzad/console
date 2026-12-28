/* Console service worker: makes the page an installable app that also opens offline. Nothing private is cached:
   API, history and streams always go to the network; only the app shell (the page and its static files) is kept.
   Every address is relative to where this file is served, so each console (one per bot, any host or path) is its
   own app with its own cache and never touches another's. It also brings the speech files in the background (CON-556). */
importScripts("static/speech-worker.js");  // gather(): the fetch, the check and the store of the speech worker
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
/* CON-556: one transfer for every page. A page that opts out says "stop", one that only goes away "leave";
   the transfer ends early only when a "stop" leaves no page that wants it. */
let job = null;
function bring(files, name) {
  const key = JSON.stringify(files);
  if (job?.key === key) return job;
  const stop = new AbortController(), ports = new Set();
  const say = (m) => ports.forEach((port) => port.postMessage(m));
  const want = Object.fromEntries(Object.entries(files).map(([slot, file]) => [slot, { ...file, signal: stop.signal }]));
  const run = () => gather(want, name, (percent) => say({ t: "progress", percent }));
  const mine = job = { key, ports, stop };
  mine.done = (navigator.locks ? navigator.locks.request(name, run) : run())
    .then(() => say({ t: "done" }), (e) => say({ t: "error", detail: String(e.message ?? e).slice(0, 80) }))
    .finally(() => { if (job === mine) job = null; });
  return mine;
}
self.addEventListener("message", (e) => {
  const m = e.data, port = e.ports[0];
  if (m?.t !== "speech" || !port) return;
  const mine = bring(m.files, m.keep);
  mine.ports.add(port);
  port.onmessage = ({ data }) => {
    mine.ports.delete(port);
    if (data !== "stop" || mine.ports.size) return;
    mine.stop.abort();
    if (job === mine) job = null;
  };
  port.postMessage({ t: "ok" });
  e.waitUntil(mine.done);
});
