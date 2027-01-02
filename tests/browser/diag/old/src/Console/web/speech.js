/* Speech to text on this device, a test (CON-545 to CON-549): the page's side. speech-mic.js hears the microphone,
   speech-worker.js recognises, and this file writes the words into the message box. The audio never leaves the page; the files
   come from the console (Speech.cs), through the service worker where there is one (CON-556). voice.js has the button and calls this while the switch is on and Persian is spoken. */
"use strict";
const Speech = (() => {
  const places = [];  // each message box with a microphone (voice.js): {box, mic, ring, note, paint, wrote}
  let ready = null, worker = null, cancel = null, turn = 0;  // the recogniser: its promise, and which try it is
  let run = null, count = 0;                                  // the dictation now
  let denied = () => {}, line = null;                        // line: the port to the service worker's transfer
  let enabled = store.get("speech", null), started = false, usable = false;
  const supported = () => !!(window.crypto?.subtle && window.AudioContext && window.WebAssembly && window.Worker &&
    window.AudioWorkletNode && window.DecompressionStream && navigator.mediaDevices?.getUserMedia);
  const on = () => enabled ?? (dictCode().startsWith("fa") && supported());
  const keep = "console-speech:" + new URL("./", document.baseURI).href;
  function forget() {
    started = false; close(true);
    try { indexedDB.deleteDatabase(keep); } catch {}
  }
  /** The model of the console knows Persian only. */
  const use = () => on() && dictCode().startsWith("fa");
  class Fault extends Error { constructor(why, detail = "") { super(detail || why); this.why = why; this.detail = String(detail).slice(0, 80); } }

  /* ---- the files and the recogniser ---- */
  /* A module of one relaxed instruction (i8x16.relaxed_swizzle): a browser that takes it can run the faster build. */
  const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
  // CON-550: the console transfer and the browser transfer each have their own measured total.
  function coming(percent) {
    const known = Number.isFinite(percent);
    calm();
    const text = known ? t("speechPreparing", { n: L.num(percent) }) : t("speechChecking");
    for (const { ring, mic } of places) {
      if (known) {
        ring.setAttribute("aria-valuenow", percent);
        ring.style.setProperty("--progress", percent + "%");
      } else {
        ring.removeAttribute("aria-valuenow");
        ring.style.removeProperty("--progress");
      }
      ring.setAttribute("aria-label", t("speechHere"));
      ring.hidden = false;
      mic.setAttribute("aria-disabled", "true");  // not `disabled`: a long press still opens the language menu (CON-550)
      mic.setAttribute("aria-busy", "true");
      mic.title = text; mic.setAttribute("aria-label", text);
    }
  }
  function calm() { for (const { note, mic } of places) { note.hidden = true; mic.classList.remove("speech-failed"); } }
  function finish() {
    calm();
    for (const { ring, mic, paint } of places) {
      ring.hidden = true;
      mic.removeAttribute("aria-disabled");
      mic.removeAttribute("aria-busy");
      paint(false);
    }
  }
  /** CON-548: the files or the recogniser are not there: said at the microphone only; a press tries again. */
  function failed(e) {
    if (e.why === "") return;
    for (const { note, mic } of places) {
      note.textContent = mic.title = why(e);
      note.hidden = false;
      mic.classList.add("speech-failed");
      mic.setAttribute("aria-label", mic.title);
    }
  }
  function sync() {
    const toggle = $("#card-language input[name=speech]");
    if (toggle) toggle.checked = on();
    if (!use() || document.hidden) { if (ready || places.some(({ ring, mic }) => !ring.hidden || mic.classList.contains("speech-failed"))) close(); return; }
    if (!started || ready) return;
    if (!supported()) { failed(new Fault("support")); return; }
    coming();
    prepare().catch(failed);
  }
  function boot() {
    if (use() && supported() && !document.hidden) coming();
    requestAnimationFrame(() => { started = true; sync(); });
  }
  function able() {
    if (!supported()) throw new Fault("support");
  }
  function prepare() {
    if (ready) return ready;
    const mine = ++turn, wait = (S.st?.upload?.wait || 90) * 1000;
    let timer, reset, rest;
    // The page can stop a worker even if it is stuck in WebAssembly or browser storage.
    const limit = new Promise((_, fail) => {
      cancel = () => fail(new Fault(""));
      rest = () => clearTimeout(timer);
      reset = () => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(new Fault("download", "timeout")), wait);
      };
      reset();
    });
    return ready = Promise.race([bring(mine, reset, rest), limit]).finally(() => {
      clearTimeout(timer);
      if (mine === turn) cancel = null;
    }).catch((e) => { if (mine !== turn) throw new Fault(""); close(); throw e; });
  }
  async function bring(mine, reset, rest) {
    const still = () => { if (mine !== turn) throw new Fault(""); };  // turned off meanwhile: no message
    able();
    let s;
    try {
      s = await api("/api/speech");
      if (s.state !== "ready" && s.state !== "downloading") { still(); reset(); s = await api("/api/speech", {}); }
      while (s.state === "downloading") {
        still(); reset(); coming(s.percent);
        await new Promise((next) => setTimeout(next, 1000));
        still(); s = await api("/api/speech");
      }
    } catch (e) { throw e instanceof Fault ? e : new Fault("download", e.message); }
    still();
    if (s.state !== "ready") throw new Fault("download", s.error);
    const file = (id) => ({ v: s.files[id].v, size: s.files[id].size, url: new URL(`api/speech/file?id=${id}&v=${s.files[id].v}`, document.baseURI).href });
    const files = { engine: file(WebAssembly.validate(RELAXED) ? "relaxed" : "plain"), vad: file("vad"), model: file("model") };
    await brought(files, still, reset, rest);
    still(); reset(); coming();
    const own = worker = new Worker("static/speech-worker.js?v=" + BUILD);
    await new Promise((done, fail) => {
      own.onerror = (e) => { e.preventDefault(); fail(new Fault("other", e.message)); };
      own.onmessage = ({ data: m }) => {
        if (mine !== turn) return;
        if (m.t === "progress") { reset(); coming(m.percent); }
        else if (m.t === "error") fail(new Fault(m.why, m.detail));
        else if (m.t === "ready") done();
      };
      own.postMessage({ t: "load", files, lang: s.lang, keep });
    });
    still();
    own.onerror = (e) => { e.preventDefault(); broke(new Fault("other", e.message)); };
    own.onmessage = ({ data: m }) => m.t === "error" ? broke(new Fault(m.why, m.detail)) : heard(m);
    usable = true; finish();
  }
  /** CON-556: the service worker brings the files, so they also come on while the page is away. With none that answers in
      time, this returns at once and the speech worker brings them itself. */
  async function brought(files, still, reset, rest) {
    const wait = (S.st?.speech_wait || 10) * 1000;
    rest();  // the handshake has its own limit
    const reg = await (S.sw ?? navigator.serviceWorker?.getRegistration().catch(() => {}));
    const sw = reg && (await Promise.race([navigator.serviceWorker.ready, new Promise((next) => setTimeout(next, wait))]))?.active;
    still(); reset();
    if (!sw) return;
    const { port1, port2 } = new MessageChannel();
    line = port1;
    await new Promise((done, fail) => {
      const late = setTimeout(() => { leave(); done(); }, wait);  // an older service worker says nothing
      port1.onmessage = ({ data: m }) => {
        if (line !== port1) return;
        clearTimeout(late); reset();
        if (m.t === "progress") coming(m.percent);
        else if (m.t === "done") { leave(); done(); }
        else if (m.t === "error") { leave(); fail(new Fault("download", m.detail)); }
      };
      sw.postMessage({ t: "speech", files, keep }, [port2]);
    });
  }
  /** This page no longer waits for the transfer; "stop" also ends it when no other page does. */
  function leave(stop) { line?.postMessage(stop ? "stop" : "leave"); line = null; }
  /** The recogniser goes, and its memory with it. */
  function close(forgot) { turn++; cancel?.(); leave(forgot === true || !use()); drop(); worker?.terminate(); cancel = worker = ready = null; usable = false; finish(); }
  function broke(e) { const mine = run; close(); if (mine) explain(e); }

  /* ---- one dictation ---- */
  function look({ mic }, wait) {
    mic.classList.toggle("waiting", wait);
    if (wait) mic.setAttribute("aria-busy", "true"); else mic.removeAttribute("aria-busy");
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
    me.at.paint(false); look(me.at, false);
  }
  const why = (e) => t("speechFailed", { why: t("speechWhy_" + (e.why || "other")) }) + (e.detail || !e.why ? ` (${e.detail || e.message})` : "");
  function explain(e) {
    if (e.why === "denied") denied(e.detail);
    else if (e.why !== "") toast(why(e), "error");
  }
  /** No sign of life in time: a microphone with no sound says so; a recogniser that never ends leaves the live words. */
  function alive(me) {
    clearTimeout(me.timer);
    me.timer = setTimeout(() => {
      if (run !== me) return;
      if (me.stopped || (me.open && me.sound)) broke(new Fault("other", "timeout"));
      else { drop(); explain(new Fault("mic")); }
    }, (S.st?.speech_wait || 10) * 1000);
  }
  function send(me, m) { if (me.open) worker.postMessage(m); else me.queue.push(m); }
  async function listen(me) {
    let stream;
    alive(me);
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } }); }
    catch (e) { throw new Fault(e.name === "NotAllowedError" ? "denied" : "mic", e.name); }
    if (run !== me || me.stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
    me.stream = stream;
    for (const track of stream.getTracks()) track.onended = () => { if (run === me) stop(); };  // a call, or the owner took it back
    const ctx = me.ctx = new AudioContext();
    alive(me);
    try { await ctx.audioWorklet.addModule("static/speech-mic.js?v=" + BUILD); }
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
  async function start(at, refused) {
    if (!usable) { sync(); return; }
    drop(); denied = refused;
    const me = run = { at, n: ++count, head: at.box.value, live: "", tail: "", from: 0, until: 0, queue: [], open: false };
    const released = new Promise(done => { me.release = done; });
    at.paint(true);
    try {
      able();
      await Promise.race([listen(me), released]);
      if (run !== me) return;
      worker.postMessage({ t: "start", n: me.n });
      me.open = true; me.queue.forEach((m) => worker.postMessage(m)); me.queue = [];
      alive(me);
    } catch (e) { if (run && run !== me) return; drop(); explain(e); }
  }
  /** The button again: the microphone ends now, the final words still come. */
  function stop() {
    const me = run; if (!me) return;
    if (me.stopped || !me.sound) { drop(); return; }
    me.stopped = true; hush(me); clearTimeout(me.timer); send(me, { t: "stop", n: me.n });
    me.at.paint(false); look(me.at, true);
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
    const now = me.at.box.value;
    if (now === me.head + me.live + me.tail) return;
    if (me.live && now.startsWith(me.head + me.live)) me.tail = now.slice((me.head + me.live).length);
    else if (me.live && now.endsWith(me.live + me.tail)) me.head = now.slice(0, now.length - (me.live + me.tail).length);
    else { me.head = now; me.live = me.tail = ""; me.from = me.until; }
  }
  function write(me, words) {
    const { box } = me.at;
    typed(me);
    const said = words.filter((w) => (w.start + w.end) / 2 > me.from).reduce((s, w) => s + (s && !w.join ? " " : "") + w.text, "");
    for (const w of words) me.until = Math.max(me.until, w.end);
    const live = (said && me.head && !/\s$/.test(me.head) ? " " : "") + said;
    if (live === me.live) return;
    const at = box.selectionStart, end = box.value.length - at, before = at < me.head.length;
    me.live = live; box.value = me.head + live + me.tail;
    if (document.activeElement === box) { const to = before ? at : Math.max(0, box.value.length - end); box.setSelectionRange(to, to); }
    me.at.wrote?.();
    box.oninput();
  }

  /** The switch of Settings (CON-545). */
  function turnTo(v) {
    enabled = v; store.set("speech", v);
    document.dispatchEvent(new Event("dalan:dict"));
  }
  addEventListener("storage", (e) => {
    if (e.key !== "ac.speech" && e.key !== null) return;
    enabled = store.get("speech", null);
    document.dispatchEvent(new Event("dalan:dict"));
  });
  document.addEventListener("visibilitychange", sync);
  addEventListener("pagehide", () => close());
  addEventListener("pageshow", sync);
  addEventListener("online", sync);
  const quiet = () => { for (const { note } of places) note.hidden = true; };
  document.addEventListener("click", quiet);
  return { on, use, boot, sync, start, stop, drop, forget, turnTo, calm: quiet,
    bind: (place) => { places.push(place); }, busy: () => !!run && !run.stopped, active: () => !!run, at: () => run?.at };
})();
