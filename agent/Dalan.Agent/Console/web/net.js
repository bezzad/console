/* The page's state and its two ways to the server: JSON calls and event streams. */
"use strict";
const S = {
  st: null, usage: [], codexUsage: [], sid: null, cwd: null, title: "", account: "pc", codexAccount: "pc", ws: null, lastSeq: 0,
  engine: "claude", mode: "auto", model: "default", effort: "default", thinking: false,  // CON-142: then the PC's defaults
  busy: false, tools: {}, perms: {}, stream: null, view: "chat", term: null, tws: null, kind: "shell",
  ctrl: false, shift: false, sessions: [], files: [], sel: new Set(), selMode: false,
};

/* CON-142: the main session's defaults (engine, mode, each engine's model and effort) are kept on the PC, like the
   threads' (CON-121): the page reads them from /api/state and saves each change there, never only in this browser.
   The changes of one moment go up in one POST. */
const MAIN_KEYS = ["engine", "mode", "model.claude", "model.codex", "model.cloud", "effort.claude", "effort.codex"];
const mainKey = (k) => "main_" + k.replace(".", "_");
let prefsOut = null;
const prefs = {
  get: (k, d) => S.st?.main_defaults?.[k] ?? d,
  set(k, v) {
    if (!S.st) return;
    S.st.main_defaults = { ...S.st.main_defaults, [k]: v };
    if (!prefsOut) { prefsOut = {}; queueMicrotask(prefsSave); }
    prefsOut[mainKey(k)] = v;
  },
};
async function prefsSave() {
  const body = prefsOut; prefsOut = null;
  try { const r = await api("/api/settings", body); S.st = { ...S.st, main_defaults: r?.main_defaults ?? S.st.main_defaults, main_saved: true }; }
  catch (e) { toast(e.message, "error"); }
}
/** CON-142: once, the defaults this browser kept before (localStorage) go to the PC. */
function prefsMove() {
  if (S.st.main_saved) return;
  for (const k of MAIN_KEYS) { const v = store.get(k, null); if (typeof v === "string" && v) prefs.set(k, v); }
}

/* Every address is relative to the page: the same app works on any host and under any path a gateway gives it
   (one console per bot, each its own installed app). "/api/x" -> "api/x". */
const rel = (path) => path.replace(/^\//, "");

async function api(path, body) {
  const r = await fetch(rel(path), body ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": S.st?.csrf || "" }, body: JSON.stringify(body) }
    : { headers: { Accept: "application/json" } });
  const data = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (r.status === 401 || (r.redirected && new URL(r.url).pathname !== new URL(rel(path).split("?")[0], location.href).pathname)) { location.reload(); throw new Error("reload"); }  // login expired (here or at the gateway)
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

/* A connection shaped like a WebSocket, made of an event stream (down) and POSTs (up): Dalan relays no visitor
   WebSocket, but it streams an answer at once. Messages up are sent in order, batched while one POST is out. */
function socket(path, q) {
  const c = { readyState: 0, onopen: null, onmessage: null, onclose: null, id: null, out: [], busy: false, binaryType: "" };
  const es = new EventSource(rel(path.replace(/^\/ws\//, "/sse/")) + "?" + new URLSearchParams(q));
  es.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "stream") { c.id = m.id; c.readyState = 1; c.onopen?.(); c.pump(); return; }
    if (m.t === "o") { const b = atob(m.b); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); c.onmessage?.({ data: u.buffer }); return; }
    c.onmessage?.({ data: e.data });
  };
  es.onerror = () => { c.close(); checkPage(); };
  c.pump = async () => {
    if (c.busy || c.readyState !== 1 || !c.out.length) return;
    c.busy = true; const msgs = c.out; c.out = [];
    try {
      const r = await fetch("api/stream", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": S.st?.csrf || "" }, body: JSON.stringify({ id: c.id, msgs }) });
      if (r.status === 410 || r.status === 401) c.close();
    } catch { c.out = msgs.concat(c.out); setTimeout(() => { c.busy = false; c.pump(); }, 1000); return; }
    c.busy = false; c.pump();
  };
  c.send = (s) => { if (c.readyState > 1) return; c.out.push(JSON.parse(s)); c.pump(); };
  c.close = () => { if (c.readyState === 3) return; c.readyState = 3; es.close(); c.onclose?.(); };
  return c;
}

/** /api/upload: {image} for a photo kept in memory (CON-54), else {path} of the saved file. progress(0..1) while it
    goes up; after 90 s it stops with an error, never a tile that waits forever. */
const UPLOAD_LIMIT_MS = 90000;
function putFile(file, progress) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    const limit = setTimeout(() => { x.abort(); fail(new Error(t("uploadSlow"))); }, UPLOAD_LIMIT_MS);
    x.open("POST", "api/upload?name=" + encodeURIComponent(file.name || "paste.png"));
    x.setRequestHeader("X-CSRF", S.st?.csrf || "");
    x.upload.onprogress = (e) => { if (e.lengthComputable) progress?.(e.loaded / e.total); };
    x.onload = () => {
      clearTimeout(limit);
      let d; try { d = JSON.parse(x.responseText); } catch { d = { error: "HTTP " + x.status }; }
      if (x.status >= 200 && x.status < 300) ok(d); else fail(new Error(d.error || "HTTP " + x.status));
    };
    x.onerror = () => { clearTimeout(limit); fail(new Error(t("uploadFailed"))); };
    x.send(file);
  });
}
/** A pasted image has no real name: give it one. */
const pasteName = (x, i = 0) => x.name && x.name !== "image.png" ? x
  : new File([x], `paste-${Date.now()}-${i}.${(x.type.split("/")[1] || "bin").replace(/[^\w]/g, "")}`, { type: x.type });

/* Reload the page when a new build is out or the login has expired (api() reloads on 401 or a gateway redirect).
   Checked every minute, when the page comes back to the front, and when a stream drops. A new build waits while
   something is typed in the message box, so no draft is lost. */
const BUILD = document.querySelector('meta[name="build"]')?.content;
let checking = 0;
async function checkPage() {
  if (Date.now() - checking < 5000) return;
  checking = Date.now();
  try {
    const b = (await api("/api/build")).build;
    if (!b || !BUILD || b === BUILD) return;
    if (!$("#input")?.value.trim()) location.reload();
    else banner(t("newVersion"), "info", () => location.reload());  // CON-38: a typed draft is kept; the button reloads
  } catch {}
}
setInterval(checkPage, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkPage(); });
addEventListener("online", checkPage);
