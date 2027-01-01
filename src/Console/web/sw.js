/* Console service worker: the page opens from this device, and a newer build comes in the background (CON-626). Nothing private is
   kept: API, history and streams always go to the network; only the page and its static files are kept.
   Every address is relative to where this file is served, so each console (one per bot, any host or path) is its
   own app with its own sets and never touches another's. It also brings the speech files in the background (CON-556). */
importScripts("static/speech-worker.js");  // gather(): the fetch, the check and the store of the speech worker; right(): one file's check
const BASE = new URL("./", self.location).href, FILES = BASE + "static/";
/* CON-626: a set is one cache per build. Its page goes in last, so a set with its page is complete, and the newest complete one is
   in use: the switch is one write. An iPhone may end this worker at any moment; the next check goes on with what came. */
const SET = "console-shell-v4:", END = ":" + BASE, LIST = FILES + "files.json";
const FILE_MS = 60000;  // a file that takes longer waits for the next check
const sets = async () => (await caches.keys()).filter((k) => k.startsWith(SET) && k.endsWith(END)).reverse();  // the newest first
const inSet = (set, url) => caches.match(url, { cacheName: set });
/** What this device has for an address: the page, or a file of the build its ?v= names. */
async function kept(url, build) {
  for (const set of await sets()) if (!build || set === SET + build + END) { const r = await inSet(set, url); if (r) return r; }
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request, u = new URL(req.url), page = req.mode === "navigate";
  if (req.method !== "GET" || !u.href.startsWith(page ? BASE : FILES)) return;
  if (page && u.origin + u.pathname !== BASE) return;  // index.html too: the page from the console itself (CON-628)
  e.respondWith(kept(u.origin + u.pathname, page ? "" : u.searchParams.get("v")).catch(() => {})
    .then((r) => r || fetch(req).catch(async () => await caches.match(page ? BASE : req) || Response.error())));
});
/** One whole answer of the console, never that of a redirect (a login page). */
async function ask(url, cache) {
  const stop = new AbortController(), limit = setTimeout(() => stop.abort(), FILE_MS);
  try {
    const r = await fetch(url, { cache, redirect: "error", signal: stop.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return { r, bytes: await r.clone().arrayBuffer() };
  } finally { clearTimeout(limit); }
}
const text = (bytes) => new TextDecoder().decode(bytes);
/** A file of the list; first as the browser itself still has it (the first visit just loaded it). */
async function file(url, want) {
  for (const cache of ["force-cache", "reload"]) { const { r, bytes } = await ask(url, cache); if (await right(want, bytes)) return r; }
  throw new Error("another build");
}
/** CON-626: the console's page now, with its files; its build when the set in use is that one. */
async function keep() {
  const page = await ask(BASE, "no-store");  // CON-628: this also renews the console's cookie
  const build = /<meta name="build" content="([\w-]+)">/.exec(text(page.bytes))?.[1];
  if (!build) throw new Error("not the console's page");
  const name = SET + build + END;
  let used;
  for (const set of await sets()) if (!used && await inSet(set, BASE)) used = set;
  if (used) for (const k of await caches.keys()) {  // the sets before this one, and a cut one of another build
    const ours = k.startsWith("console-shell") && k.endsWith(END) || k === "console-shell-v2";
    if (ours && k !== used && (k !== name || await inSet(k, BASE))) await caches.delete(k);
  }
  const set = await caches.open(name);
  if (used !== name) {
    const { r, bytes } = await ask(LIST, "no-store"), list = JSON.parse(text(bytes));
    if (list.build !== build) throw new Error("another build");
    const old = used && await (await inSet(used, LIST))?.json();
    for (const [path, want] of Object.entries(list.files)) {
      const url = FILES + path;
      if (await set.match(url)) continue;
      const same = old?.files[path]?.v === want.v && path !== "speech-worker.js";  // that one's answer has a policy of its own (CON-549)
      await set.put(url, same && await inSet(used, url) || await file(/\.(js|css)$/.test(path) ? `${url}?v=${build}` : url, want));
    }
    await set.put(LIST, r);
  }
  await set.put(BASE, page.r);
  return build;
}
let keeping = null;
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
  if (m?.t === "keep") {
    keeping ||= keep().finally(() => { keeping = null; });
    e.waitUntil(keeping.then((build) => port.postMessage(build), () => port.postMessage("")));
    return;
  }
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
