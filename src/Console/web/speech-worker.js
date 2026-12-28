/* The recogniser of speech on this device (CON-545 to CON-549), in a worker of its own, so the page never waits for it.
   It runs TinyASR (WebAssembly, github.com/dkaraush/tinyasr, GPL-3.0-or-later) through its C API; the console brings the files
   (Speech.cs). Only this file's answer may compile WebAssembly, and it reaches nothing but the console (CON-549). */
"use strict";
const RATE_BYTES = 4;  // one sample is a float32
/* A module of one relaxed instruction (i8x16.relaxed_swizzle): a browser that takes it can run the faster build. */
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
let asr = null, models = 0, lang = 0, session = 0, current = 0, done = [], open = [];

class Fault extends Error { constructor(why, detail) { super(detail); this.why = why; } }
const memory = () => new Uint8Array(asr.memory.buffer);  // read again each time: it moves when it grows
function room(size) {
  const at = asr.tinyasr_alloc(size);
  if (!at) throw new Fault("memory", `${size} B`);
  return at;
}
function words(at) {
  const all = memory();
  return new TextDecoder().decode(all.slice(at, all.indexOf(0, at)));
}
/** Calls `make` with a place for the reason of a refusal; 0 back means refused. */
function made(make) {
  const size = 256, why = room(size);
  memory().fill(0, why, why + size);
  const got = make(why, size), text = got ? "" : words(why);
  asr.tinyasr_dealloc(why, size);
  if (!got) throw new Fault("other", text);
  return got;
}

/** Check the bytes against the console's pin, including a copy kept by this browser. */
async function right(file, bytes) {
  if (bytes?.byteLength !== file.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") === file.v;
}
/** CON-548: three ArrayBuffers in IndexedDB. A new pack overwrites the same three slots.
    Close each transaction before loading the next file or signalling ready, including on WebKit. */
function storage(name, slot, bytes) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("files", bytes ? "readwrite" : "readonly"), files = tx.objectStore("files");
        const request = bytes ? files.put(bytes, slot) : files.get(slot);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (e) { reject(e); }
      finally { db.close(); }  // existing transaction runs to completion
    };
  }).catch(() => null);  // storage disabled or full: this dictation still works
}
async function take(file, name, slot, moved) {
  const kept = await storage(name, slot);
  if (await right(file, kept)) return kept;
  moved(0);
  const bytes = new Uint8Array(file.size);
  try {
    const answer = await fetch(file.url, { mode: "same-origin", redirect: "error" });
    if (!answer.ok) throw new Error("HTTP " + answer.status);
    let at = 0;
    for (const reader = answer.body.getReader(); ;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      bytes.set(value, at); at += value.length; moved(value.length);
    }
    if (at !== file.size || !await right(file, bytes)) throw new Error("SHA-256");
  } catch (e) { throw new Fault("download", e.message); }
  await storage(name, slot, bytes.buffer);
  return bytes.buffer;
}
/** Unpacks a .gz straight into the recogniser's memory: a gzip file ends with its unpacked size. */
async function unpack(bytes) {
  const size = new DataView(bytes).getUint32(bytes.byteLength - 4, true), at = room(size);
  const blob = new Blob([bytes]);
  let to = 0;
  for (const reader = blob.stream().pipeThrough(new DecompressionStream("gzip")).getReader(); ;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    if (to + value.length > size) throw new Fault("other", "size");
    memory().set(value, at + to); to += value.length;
  }
  if (to !== size) throw new Fault("other", "size");
  return [at, size];
}
async function load(m) {
  const want = { engine: WebAssembly.validate(RELAXED) ? m.files.relaxed : m.files.plain, vad: m.files.vad, model: m.files.model };
  const total = Object.values(want).reduce((n, f) => n + f.size, 0);
  let got = 0;
  const files = [];
  for (const [slot, file] of Object.entries(want)) {
    let received = 0;
    files.push(await take(file, m.keep, slot, (n) => {
      received += n;
      postMessage({ t: "progress", percent: Math.floor((got + received) * 100 / total) });
    }));
    got += file.size;
  }
  postMessage({ t: "progress" });  // verification and compilation have no byte total
  asr = (await WebAssembly.instantiate(files[0], { env: { now: () => performance.now() / 1000 } })).instance.exports;
  const vad = await unpack(files[1]), model = await unpack(files[2]);
  files.length = 0;
  models = made((why, size) => asr.tinyasr_load(...model, ...vad, why, size));
  asr.tinyasr_dealloc(...model); asr.tinyasr_dealloc(...vad);
  const name = new TextEncoder().encode(m.lang + "\0");
  lang = room(name.length); memory().set(name, lang);
  postMessage({ t: "ready" });
}

/** The recogniser's events: final words are added, open words take the place of the open ones before. */
function tell(t, n, at) {
  const events = JSON.parse(words(at));
  for (const e of events) {
    if (e.type === "commit") { done.push(...e.words); open = []; }
    else if (e.type === "partial") open = [...e.open, ...e.tail];
  }
  postMessage(events.length || t === "end" ? { t, n, done, open } : { t, n });
}
function end() { if (session) asr.tinyasr_session_free(session); session = 0; }
function hear(pcm) {
  const size = pcm.length * RATE_BYTES, at = room(size);
  new Float32Array(asr.memory.buffer, at, pcm.length).set(pcm);
  const events = asr.tinyasr_session_push(session, at, pcm.length);
  asr.tinyasr_dealloc(at, size);
  return events;
}
async function handle(m) {
  // A second tab or installed app checks storage again after the first has populated it.
  if (m.t === "load") return navigator.locks ? navigator.locks.request(m.keep, () => load(m)) : load(m);
  if (m.n !== current) return;  // a dictation that was dropped
  if (m.t === "start") {
    end(); done = []; open = [];
    session = made((why, size) => asr.tinyasr_session_new(models, lang, asr.tinyasr_clock(), 0, 0, why, size));
  } else if (m.t === "pcm") tell("words", m.n, hear(m.pcm));
  else if (m.t === "stop") { tell("end", m.n, asr.tinyasr_session_finish(session)); end(); }
}
function failed(e) {
  const why = e.why ?? (e instanceof RangeError ? "memory" : e instanceof WebAssembly.CompileError ? "support" : "other");
  postMessage({ t: "error", why, detail: String(e.message ?? e).slice(0, 80) });
}
let line = Promise.resolve();  // one message after another; loading takes a while
onmessage = ({ data }) => {
  if (data.t === "start") current = data.n;
  if (data.t === "drop") { if (current === data.n) { current = 0; end(); done = []; open = []; } return; }
  line = line.then(() => handle(data)).catch(failed);
};
