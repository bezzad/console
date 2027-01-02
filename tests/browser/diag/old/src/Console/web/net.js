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
const MAIN_KEYS = ["engine", "mode", "model.claude", "model.cloud"];  // model.claude: only a local default (CON-142)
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
  for (const k of MAIN_KEYS) { const v = store.get(k, null); if (typeof v === "string" && v && (k !== "model.claude" || v.startsWith("ollama:"))) prefs.set(k, v); }
}

/* Every address is relative to the page: the same app works on any host and under any path a gateway gives it
   (one console per bot, each its own installed app). "/api/x" -> "api/x". */
const rel = (path) => path.replace(/^\//, "");

const loginGone = (r, path) => r.status === 401 || (r.redirected && new URL(r.url).pathname !== new URL(rel(path).split("?")[0], location.href).pathname);
const callError = (r, data) => Object.assign(new Error(data.error || `HTTP ${r.status}`), { status: r.status, detail: data.detail, program: data.program, code: data.code, data });  // CON-365, CON-431: a reason's detail and its program
/** again: the second and last try, after a new sign-in cookie or csrf token. */
async function api(path, body, again = false, signal = undefined) {
  const r = await fetch(rel(path), body ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": S.st?.csrf || "" }, body: JSON.stringify(body) }
    : { headers: { Accept: "application/json" }, signal });
  const data = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (loginGone(r, path)) {  // login expired (here or at the gateway)
    if (!again && await stillSignedIn()) return api(path, body, true, signal);
    throw r.redirected || r.headers.get("Dalan-Error") === "passkey_required" ? new Error(t("signInWait")) : callError(r, data);
  }
  if (r.status === 403 && body && !again && await freshCsrf() === "new") return api(path, body, true);
  if (S.signedOut) freshCsrf().then(() => retryNow());  // CON-466: signed in again in another tab
  if (!r.ok) throw callError(r, data);
  return data;
}

/* ---- CON-474: the end of the sign-in, one way for every call: a 401 or a redirect only makes the page ask its own address,
   and only the gate's redirect to the passkey page is the end. Then the page goes there, once, with what the box holds
   (CON-475), and the gate brings it back. No answer, a 5xx or a refusal by the console itself is never the end. ---- */
const PASSKEY = "/.dalan/passkey";
const ASK_MS = 15000, LEAVE_MS = 20000;  // a question a sleeping phone left hanging; a load that never came
let asking = null, left = 0;
/** True: the page may make its call again (its answer renewed the console's cookie). Else the call failed, or the page leaves. */
function stillSignedIn() { return asking ||= askSignIn().finally(() => { asking = null; }); }
async function askSignIn() {
  const stop = new AbortController(), limit = setTimeout(() => stop.abort(), ASK_MS), home = new URL("./", location.href);
  try {
    const r = await fetch("./", { cache: "no-store", signal: stop.signal });
    r.body?.cancel().catch(() => {});
    if (r.redirected && new URL(r.url).pathname !== home.pathname) { await leave(new URL(r.url).pathname === PASSKEY); return false; }
    // CON-471: with no Dalan in front there is no page to go to; the console says how to log in
    if (r.status === 401 && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { await leave(false); return false; }
    return r.ok && !!await freshCsrf(true, stop.signal);
  } catch { return false; } finally { clearTimeout(limit); }
}
/** To the passkey page and back to this view (else the page is loaded from the console itself, CON-628). Never a second load while one is on its way,
    and never from the background: a phone stops it half way. */
async function leave(passkey) {
  S.mainList = null;  // CON-624
  if (PANE) { parent.leave?.(passkey); return; }  // CON-153: the whole page goes, not the thread's frame
  if (document.hidden || Date.now() - left < LEAVE_MS) return;
  left = Date.now();
  if (!await packTrip()) { left = 0; return; }  // CON-466
  if (passkey) location.replace(PASSKEY + "?lang=" + L.lang + "&r=" + encodeURIComponent(new URL("./", location.href).pathname + location.hash));
  else consolePage();
}
addEventListener("pageshow", (e) => { if (e.persisted) { left = 0; checkPage(); } });

/** CON-466: the sign-in ended while files wait in the message box: the box says so, and the page is not loaded again. */
function signedOut(on) { if (!!S.signedOut === on) return; S.signedOut = on; boxes.forEach((box) => renderAttach(box)); }
/** CON-466: the csrf token as the console has it now: "new" (after a new sign-in), "same", or "" when it cannot be read.
    asked: the sign-in was just asked about, so it is not asked again. */
async function freshCsrf(asked = false, signal = undefined) {
  try {
    const r = await fetch(rel("/api/state"), { headers: { Accept: "application/json" }, signal });
    if (loginGone(r, "/api/state")) return !asked && await stillSignedIn() ? "new" : "";
    const csrf = r.ok ? (await r.json()).csrf : null;
    if (!csrf) return "";
    const changed = csrf !== S.st?.csrf;
    if (S.st) S.st = { ...S.st, csrf };
    signedOut(false);
    return changed ? "new" : "same";
  } catch { return ""; }  // no connection: the caller waits and asks again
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
    const later = () => { c.out = msgs.concat(c.out); setTimeout(() => { c.busy = false; c.pump(); }, 1000); };
    try {
      const r = await fetch("api/stream", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": S.st?.csrf || "" }, body: JSON.stringify({ id: c.id, msgs }) });
      if (r.status === 401 || r.status === 403) {  // CON-474: nothing was taken; the same messages go again, once
        if (!c.refused && (r.status === 401 ? await stillSignedIn() : await freshCsrf())) { c.refused = true; later(); return; }
        c.close();
      } else if (r.status === 410) c.close();
      else c.refused = false;
    } catch { later(); return; }
    c.busy = false; c.pump();
  };
  c.send = (s) => { if (c.readyState > 1) return; c.out.push(JSON.parse(s)); c.pump(); };
  c.close = () => { if (c.readyState === 3) return; c.readyState = 3; es.close(); c.onclose?.(); };
  return c;
}

/* CON-304: an upload goes up in pieces of upload.chunk_kb with an id and offset, and never gives up on the connection:
   no answer, no byte moved for upload.wait seconds, 5xx or a page of the relay is tried again after upload.backoff
   seconds, doubled up to upload.backoff_max, with a piece half as big; on 409 the console says the offset it has (0 when it
   lost the pieces) and the upload goes on from there. Only the console's refusal of the file itself is final. */
const uploadCfg = () => ({ chunk_kb: 256, tries: 5, backoff: 1, backoff_max: 30, wait: 90, max_mb: 0, ...(S.st?.upload || {}) });
const PIECE_LEAST = 16 * 1024;  // the smallest upload_chunk_kb
/** final: never tried again; signIn: the sign-in or its csrf token is over; cut: ended by the page, tried again at once. */
class UploadError extends Error { constructor(msg, kind = {}) { super(msg); Object.assign(this, kind); } }
const tooBig = () => new UploadError(t("uploadTooBig", { n: L.num(uploadCfg().max_mb || 20) }), { final: true });
/** The uploads that run now. go: ends a pause; cut: ends the piece on its way; moved: when its last byte moved. */
const uploadsNow = new Set();
let lineBroke = 0;  // when the browser went offline or the chat's stream dropped
/** Every waiting upload tries now; so does a piece that has not moved since the line broke (a phone's new network leaves
    it hanging). press: Try again, also for a piece that hangs. */
function retryNow(press = false) {
  for (const u of uploadsNow) if (u.go) u.go(); else if (u.cut && (u.moved <= lineBroke || press && u.waiting)) u.cut();
}
addEventListener("offline", () => { lineBroke = Date.now(); });
addEventListener("online", () => retryNow());
document.addEventListener("visibilitychange", () => { if (!document.hidden) retryNow(); });
function putPiece(name, q, body, up, onProgress, waitMs) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    let limit;
    const end = (done, value) => { clearTimeout(limit); up.cut = null; done(value); };
    const cut = (e) => { x.onload = x.onerror = null; x.abort(); end(fail, e); };
    const moved = () => { up.moved = Date.now(); clearTimeout(limit); limit = setTimeout(() => cut(new UploadError(t("uploadSlow"))), waitMs); };
    up.cut = () => cut(new UploadError(t("uploadFailed"), { cut: true }));
    x.open("POST", "api/upload?name=" + encodeURIComponent(name || "paste.png") + q);
    x.setRequestHeader("X-CSRF", S.st?.csrf || "");
    x.upload.onprogress = (e) => { moved(); if (e.lengthComputable) onProgress(e.loaded); };
    x.onload = () => {
      let d = null; try { d = JSON.parse(x.responseText); } catch { /* a page of the relay */ }
      const away = x.responseURL && !new URL(x.responseURL).pathname.endsWith("/api/upload");
      if (x.status === 401 || x.status === 403 || away) end(fail, new UploadError(t("signInWait"), { signIn: true }));
      else if (d && (x.status === 409 || x.status < 300 && (d.offset != null || d.image || d.link))) end(ok, { status: x.status, d });
      else if (x.status === 413) end(fail, tooBig());
      else if (x.status === 400 && d?.error && !d.retry) end(fail, new UploadError(d.reason === "type" ? t("uploadBadType") : d.error, { final: true }));
      else end(fail, new UploadError(d?.error || "HTTP " + x.status));
    };
    x.onerror = () => end(fail, new UploadError(t("uploadFailed")));
    moved();
    x.send(body);
  });
}
const uploadId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** The console's answer for the whole file: {image} for a photo kept in memory (CON-54), else {link}. progress(0..1);
    waits(true or false): it waits for the connection, or a piece landed again; tries: give up after so many failures in a
    row (0: never); up.gone: the file was removed. */
async function putFile(file, { progress, waits, tries = 0, up = {} } = {}) {
  const c = uploadCfg(), size = file.size, most = Math.max(PIECE_LEAST, c.chunk_kb * 1024), id = uploadId();
  if (!size) throw new UploadError(t("uploadEmpty"), { final: true });
  if (c.max_mb && size > c.max_mb * 1024 * 1024) throw tooBig();
  let at = 0, fails = 0, step = most;
  const wait = (on) => { if (!!up.waiting !== on) { up.waiting = on; waits?.(on); } };
  uploadsNow.add(up);
  try {
    while (!up.gone) {
      const base = at;
      let body, r;
      try { body = await file.slice(at, Math.min(size, at + step)).arrayBuffer(); }
      catch { throw new UploadError(t("uploadUnread"), { final: true }); }
      if (up.gone) break;
      try {
        r = await putPiece(file.name, `&id=${id}&offset=${at}&total=${size}`, body, up, (n) => progress?.((base + n) / size), c.wait * 1000);
        if (r.status === 409 && Number(r.d.offset) === at) throw new UploadError(t("uploadFailed"));  // makes no sense: never in a tight loop
      } catch (e) {
        if (e.final || up.gone) throw e;
        fails++;
        if (tries && fails >= tries) throw e;
        if (e.signIn && fails < 3 && await freshCsrf() === "new") continue;
        step = Math.max(PIECE_LEAST, step / 2);
        wait(true);
        if (e.cut) fails = 0;
        else if (!up.gone) await new Promise((next) => {
          const timer = setTimeout(() => { up.go = null; next(); }, Math.min(c.backoff_max, c.backoff * 2 ** Math.min(fails - 1, 20)) * 1000);
          up.go = () => { clearTimeout(timer); up.go = null; fails = 0; next(); };
        });
        continue;
      }
      fails = 0; wait(false); signedOut(false);
      if (r.status === 409) { at = Math.max(0, Math.min(size, Number(r.d.offset) || 0)); progress?.(at / size); continue; }
      step = Math.min(most, step * 2);
      if (r.d.offset == null) { progress?.(1); return r.d; }  // the last piece
      at = r.d.offset; progress?.(at / size);
    }
    throw new UploadError(t("uploadFailed"), { final: true });  // removed: nobody shows it
  } finally { uploadsNow.delete(up); }
}
/** A pasted image has no real name: give it one. */
const pasteName = (x, i = 0) => x.name && x.name !== "image.png" ? x
  : new File([x], `paste-${Date.now()}-${i}.${(x.type.split("/")[1] || "bin").replace(/[^\w]/g, "")}`, { type: x.type });

/* Reload the page when a new build is out; the same call finds out that the login has expired (CON-474).
   Checked every minute, when the page comes back to the front, and when a stream drops. A new build waits while
   something is typed in the message box, so no draft is lost. */
const BUILD = document.querySelector('meta[name="build"]')?.content;
const KEEP_MS = 60000;  // CON-38: a new build that takes longer: the banner says it is there, and it still comes
let checking = 0, brought = "";
/** CON-626: the service worker brings the console's newest build, for the next start; true when that is kept (build: this one), or
    when no service worker answers here, so the page comes from the console anyway. */
function keepPage(build) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return Promise.resolve(true);
  const { port1, port2 } = new MessageChannel();
  return new Promise((done) => {
    const late = setTimeout(() => done(false), KEEP_MS);
    port1.onmessage = ({ data }) => { clearTimeout(late); port1.close(); done(build ? data === build : !!data); };
    worker.postMessage({ t: "keep" }, [port2]);
  });
}
/** CON-628: the page from the console itself: the service worker leaves index.html alone (app.js takes the name away again). */
const consolePage = () => location.replace("index.html" + location.search + location.hash);
/** The page of the build that runs now. */
async function freshPage() { if (await keepPage()) location.reload(); else consolePage(); }
async function checkPage() {
  if (Date.now() - checking < 5000) return;
  checking = Date.now();
  try {
    const b = (await api("/api/build")).build;
    if (!b || !BUILD || b === BUILD) return;
    if (brought !== b && await keepPage(b)) brought = b;  // first the new build is here, then the page is loaded again
    if (brought === b && boxes.every((box) => box.idle ? box.idle() : !box.input.value.trim() && !box.files.length)) location.reload();  // CON-466: never over a file in the box; idle: a task's description that is saved (CON-598)
    else banner(t("newVersion"), "info", brought === b ? () => location.reload() : freshPage);  // CON-38: a typed draft is kept; the button reloads
  } catch {}
}
setInterval(checkPage, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { checking = 0; checkPage(); } });  // CON-474: at once
addEventListener("online", checkPage);
