/* The recogniser of speech on this device (CON-545 to CON-549), in a worker of its own, so the page never waits for it.
   It runs TinyASR (WebAssembly, github.com/dkaraush/tinyasr, GPL-3.0) through its C API; the console brings the files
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

/** One file: from the browser's storage, else from the console, then kept. `moved` hears the bytes that came over the line. */
async function take(file, box, wait, moved) {
  const kept = await box?.match(file.url).then((r) => r?.blob()).catch(() => null);
  if (kept?.size === file.size) return kept;
  const cut = new AbortController(), parts = [];
  let timer = 0, size = 0;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => cut.abort(), wait); };
  try {
    alive(); moved(0);
    const answer = await fetch(file.url, { credentials: "same-origin", signal: cut.signal });
    if (!answer.ok) throw new Error("HTTP " + answer.status);
    for (const reader = answer.body.getReader(); ;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      alive(); parts.push(value); size += value.length; moved(value.length);
    }
  } catch (e) { throw new Fault("download", cut.signal.aborted ? "timeout" : e.message); }
  finally { clearTimeout(timer); }
  if (size !== file.size) throw new Fault("download", `${size}/${file.size} B`);
  const blob = new Blob(parts);
  await box?.put(file.url, new Response(blob)).catch(() => {});  // no room to keep it: it works, and comes again next time
  return blob;
}
/** Unpacks a .gz straight into the recogniser's memory: a gzip file ends with its unpacked size. */
async function unpack(blob) {
  const size = new DataView(await blob.slice(-4).arrayBuffer()).getUint32(0, true), at = room(size);
  let to = 0;
  for (const reader = blob.stream().pipeThrough(new DecompressionStream("gzip")).getReader(); ;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    if (to + value.length > size) throw new Fault("other", "size");
    memory().set(value, at + to); to += value.length;
  }
  return [at, size];
}
async function load(m) {
  const box = await self.caches?.open(m.keep).catch(() => null);
  const want = [WebAssembly.validate(RELAXED) ? m.files.relaxed : m.files.plain, m.files.vad, m.files.model];
  const total = want.reduce((n, f) => n + f.size, 0);
  let got = 0;
  const files = [];
  for (const file of want) {
    files.push(await take(file, box, m.wait, (n) => { got += n; postMessage({ t: "progress", percent: Math.floor(got * 100 / total) }); }));
  }
  for (const old of await box?.keys().catch(() => []) ?? [])  // of a model before this one
    if (!want.some((f) => f.url === old.url)) await box.delete(old);
  asr = (await WebAssembly.instantiate(await files[0].arrayBuffer(), { env: { now: () => performance.now() / 1000 } })).instance.exports;
  const vad = await unpack(files[1]), model = await unpack(files[2]);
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
  if (m.t === "load") return load(m);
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
  if (data.t === "drop") { if (current === data.n) current = 0; return; }
  line = line.then(() => handle(data)).catch(failed);
};
