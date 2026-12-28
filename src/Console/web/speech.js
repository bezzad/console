/* Speech to text on this device, a test (CON-545 to CON-549): the page's side. speech-mic.js hears the microphone,
   speech-worker.js recognises, and this file writes the words into the message box. The audio never leaves the page; the files
   come from the console (Speech.cs). voice.js has the button and calls this while the switch is on and Persian is spoken. */
"use strict";
const Speech = (() => {
  const box = $("#input"), mic = $("#btn-mic");
  let ready = null, worker = null, cancel = null, turn = 0;  // the recogniser: its promise, and which try it is
  let run = null, count = 0;                                  // the dictation now
  let paint = () => {}, denied = () => {}, state = "";
  let enabled = store.get("speech", false) === true;
  const on = () => enabled;
  const keep = "console-speech:" + new URL("./", document.baseURI).href;
  function forget() {
    close();
    try { indexedDB.deleteDatabase(keep); } catch {}
  }
  /** The model of the console knows Persian only. */
  const use = () => on() && dictCode().startsWith("fa");
  class Fault extends Error { constructor(why, detail = "") { super(detail || why); this.why = why; this.detail = String(detail).slice(0, 80); } }

  /* ---- the files and the recogniser ---- */
  function tell(text) { state = text; const el = $("#speech-state"); if (el) { el.textContent = text; el.hidden = !text; } }
  /** Files come over the line: a dictation that waits for them lets the microphone go. */
  function coming(percent) {
    tell(t("speechPreparing", { n: L.num(Math.floor(percent)) }));
    if (!run) return;
    if (!run.late) { run.late = true; run.release(); clearTimeout(run.timer); hush(run); paint(false); toast(t("speechComing"), "info"); }
    look(true);
  }
  function able() {
    if (!window.crypto?.subtle || !window.AudioContext || !window.WebAssembly || !window.Worker || !window.AudioWorkletNode || !window.DecompressionStream || !navigator.mediaDevices?.getUserMedia) throw new Fault("support");
  }
  function prepare() {
    if (ready) return ready;
    const mine = ++turn, wait = (S.st?.upload?.wait || 90) * 1000;
    let timer, reset;
    // The page can stop a worker even if it is stuck in WebAssembly or browser storage.
    const limit = new Promise((_, fail) => {
      cancel = () => fail(new Fault(""));
      reset = () => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(new Fault("download", "timeout")), wait);
      };
      reset();
    });
    return ready = Promise.race([bring(mine, reset), limit]).finally(() => {
      clearTimeout(timer);
      if (mine === turn) cancel = null;
    }).catch((e) => { if (mine === turn) close(); throw e; });
  }
  async function bring(mine, reset) {
    const still = () => { if (mine !== turn) throw new Fault(""); };  // turned off meanwhile: no message
    able();
    let s;
    try {
      s = await api("/api/speech");
      if (s.state !== "ready") { still(); reset(); s = await api("/api/speech", {}); }
      while (s.state === "downloading") {
        still(); reset(); coming(s.percent / 2);
        await new Promise((next) => setTimeout(next, 1000));
        still(); s = await api("/api/speech");
      }
    } catch (e) { throw e instanceof Fault ? e : new Fault("download", e.message); }
    still();
    if (s.state !== "ready") throw new Fault("download", s.error);
    reset();
    const own = worker = new Worker("static/speech-worker.js");
    const files = Object.fromEntries(Object.entries(s.files).map(([id, f]) => [id, { v: f.v, size: f.size, url: new URL(`api/speech/file?id=${id}&v=${f.v}`, document.baseURI).href }]));
    await new Promise((done, fail) => {
      own.onerror = (e) => { e.preventDefault(); fail(new Fault("other", e.message)); };
      own.onmessage = ({ data: m }) => {
        if (mine !== turn) return;
        if (m.t === "progress") { reset(); coming(50 + m.percent / 2); }
        else if (m.t === "error") fail(new Fault(m.why, m.detail));
        else if (m.t === "ready") done();
      };
      own.postMessage({ t: "load", files, lang: s.lang, keep });
    });
    still();
    own.onerror = (e) => { e.preventDefault(); broke(new Fault("other", e.message)); };
    own.onmessage = ({ data: m }) => m.t === "error" ? broke(new Fault(m.why, m.detail)) : heard(m);
    tell(t("speechReadyShort"));
  }
  /** The recogniser goes, and its memory with it. */
  function close() { turn++; cancel?.(); drop(); worker?.terminate(); cancel = worker = ready = null; tell(""); }
  function broke(e) { const mine = run; close(); if (mine) explain(e); }

  /* ---- one dictation ---- */
  function look(wait) {
    mic.classList.toggle("waiting", wait);
    if (wait) { mic.setAttribute("aria-busy", "true"); if (run?.late) { mic.title = state; mic.setAttribute("aria-label", state); } } else mic.removeAttribute("aria-busy");
  }
  /** The microphone is free. */
  function hush(me) {
    me.stream?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    me.ctx?.close().catch(() => {});
    me.stream = me.ctx = null;
  }
  /** Ends it now; nothing more comes into the box. */
  function drop() {
    const me = run; if (!me) return;
    run = null; me.release(); clearTimeout(me.timer); hush(me);
    if (me.open) worker?.postMessage({ t: "drop", n: me.n });
    paint(false); look(false);
  }
  function explain(e) {
    if (e.why === "denied") denied(e.detail);
    else if (e.why !== "") toast(t("speechFailed", { why: t("speechWhy_" + (e.why || "other")) }) + (e.detail || !e.why ? ` (${e.detail || e.message})` : ""), "error");
  }
  /** No sign of life in time: a microphone with no sound says so; a recogniser that never ends leaves the live words. */
  function alive(me) {
    clearTimeout(me.timer);
    me.timer = setTimeout(() => {
      if (run !== me) return;
      if (me.stopped || (me.open && me.sound)) broke(new Fault("other", "timeout"));
      else { drop(); explain(new Fault("mic")); }
    }, (S.st?.send_wait || 10) * 1000);
  }
  function send(me, m) { if (me.open) worker.postMessage(m); else me.queue.push(m); }
  async function listen(me) {
    let stream;
    alive(me);
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } }); }
    catch (e) { throw new Fault(e.name === "NotAllowedError" ? "denied" : "mic", e.name); }
    if (run !== me || me.late || me.stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
    me.stream = stream;
    for (const track of stream.getTracks()) track.onended = () => { if (run === me) stop(); };  // a call, or the owner took it back
    const ctx = me.ctx = new AudioContext();
    alive(me);
    try { await ctx.audioWorklet.addModule("static/speech-mic.js"); }
    catch (e) { if (me.ctx !== ctx) return; throw new Fault("mic", e.message); }
    if (me.ctx !== ctx) return;  // stopped meanwhile
    const node = new AudioWorkletNode(ctx, "speech-mic");
    node.port.onmessage = ({ data }) => {
      if (run !== me || me.ctx !== ctx) return;
      me.sound = true;
      if (!me.open) clearTimeout(me.timer);  // the loading deadline applies until the worker is ready
      send(me, { t: "pcm", n: me.n, pcm: data });
    };
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(ctx.destination);  // render the worklet in WebKit too; its output is silence
    ctx.resume().catch(() => {});
  }
  async function start(painter, refused) {
    drop(); paint = painter; denied = refused;
    const me = run = { n: ++count, head: box.value, live: "", tail: "", from: 0, until: 0, queue: [], open: false };
    const released = new Promise(done => { me.release = done; });
    paint(true);
    try {
      able();
      // Keep getUserMedia in the user gesture, and handle a download error even during the permission prompt.
      await Promise.all([prepare(), Promise.race([listen(me), released])]);
      if (run !== me) return;
      if (me.late) { drop(); toast(t("speechReady"), "ok"); return; }
      worker.postMessage({ t: "start", n: me.n });
      me.open = true; me.queue.forEach((m) => worker.postMessage(m)); me.queue = [];
      alive(me);
    } catch (e) { if (run && run !== me) return; drop(); explain(e); }
  }
  /** The button again: the microphone ends now, the final words still come. */
  function stop() {
    const me = run; if (!me) return;
    if (me.late || me.stopped || !me.sound) { drop(); return; }
    me.stopped = true; hush(me); clearTimeout(me.timer); send(me, { t: "stop", n: me.n });
    paint(false); look(true);
    if (me.open) alive(me);
  }
  function heard(m) {
    const me = run; if (!me || m.n !== me.n) return;
    alive(me);
    if (m.done) write(me, [...m.done, ...m.open]);
    if (m.t !== "end") return;
    const any = me.until > 0; drop();
    if (!any) toast(t("speechNothing"), "info");
  }
  /** What the person typed since the last words: before or after them it stays there; inside them, all is theirs now, and only
      words spoken later are added. */
  function typed(me) {
    const now = box.value;
    if (now === me.head + me.live + me.tail) return;
    if (me.live && now.startsWith(me.head + me.live)) me.tail = now.slice((me.head + me.live).length);
    else if (me.live && now.endsWith(me.live + me.tail)) me.head = now.slice(0, now.length - (me.live + me.tail).length);
    else { me.head = now; me.live = me.tail = ""; me.from = me.until; }
  }
  function write(me, words) {
    typed(me);
    const said = words.filter((w) => (w.start + w.end) / 2 > me.from).reduce((s, w) => s + (s && !w.join ? " " : "") + w.text, "");
    for (const w of words) me.until = Math.max(me.until, w.end);
    const live = (said && me.head && !/\s$/.test(me.head) ? " " : "") + said;
    if (live === me.live) return;
    const at = box.selectionStart, end = box.value.length - at, before = at < me.head.length;
    me.live = live; box.value = me.head + live + me.tail;
    if (document.activeElement === box) { const to = before ? at : Math.max(0, box.value.length - end); box.setSelectionRange(to, to); }
    box.oninput();
  }

  /** The switch of Settings (CON-545). */
  function turnTo(v) {
    enabled = v; store.set("speech", v); if (!v) close();
    document.dispatchEvent(new Event("dalan:dict"));
    if (v) prepare().then(() => toast(t("speechReady"), "ok"), explain);
  }
  addEventListener("storage", (e) => {
    if (e.key !== "ac.speech" && e.key !== null) return;
    enabled = store.get("speech", false) === true;
    if (!enabled) close();
    document.dispatchEvent(new Event("dalan:dict"));
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) close(); });
  addEventListener("pagehide", close);
  return { on, use, start, stop, drop, forget, turnTo, state: () => state, busy: () => !!run && !run.stopped, active: () => !!run };
})();
