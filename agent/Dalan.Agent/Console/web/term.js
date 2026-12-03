/* The Terminal tab: this PC's own shell in xterm.js, with a key bar for phones. */
"use strict";
// The bundled JetBrains Mono first: a proportional fallback (Vazirmatn's Latin) makes xterm space every letter out.
// Vazirmatn last, only for Persian text.
const TERM_FONT = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace, "Vazirmatn"';
function ensureXterm() {
  if (S.term) return S.term;
  const term = new Terminal({ fontFamily: TERM_FONT, fontSize: innerWidth < 600 ? 12 : 14,
    cursorBlink: true, scrollback: 5000, allowProposedApi: true, theme: { background: "#0e1110" } });
  const fit = new FitAddon.FitAddon(); term.loadAddon(fit); term.open($("#term")); S.fit = fit; S.term = term;
  term.onData((d) => {
    if ((S.ctrl || S.shift) && d.length === 1) {
      if (S.shift) d = d === "\r" ? "\x1b\r" : d === "\t" ? "\x1b[Z" : d.toUpperCase();
      if (S.ctrl) { const c = d.toUpperCase().charCodeAt(0); if (c >= 64 && c < 96) d = String.fromCharCode(c - 64); }
      mods(false);
    }
    termType(d);
  });
  term.onResize(({ cols, rows }) => { if (S.tws && S.tws.readyState === 1) S.tws.send(JSON.stringify({ t: "resize", cols, rows })); });
  new ResizeObserver(() => refit()).observe($("#term"));
  // xterm measures the cell once: measure again when the web font has loaded (a changed fontFamily makes it measure)
  document.fonts?.load('14px "JetBrains Mono"').then(() => { term.options.fontFamily = "monospace"; term.options.fontFamily = TERM_FONT; refit(); }).catch(() => {});
  document.fonts?.ready.then(refit);
  touchScroll(term);
  $("#term").addEventListener("paste", (e) => {  // a pasted photo or file: uploaded, its path typed (Claude Code reads it)
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    e.preventDefault(); e.stopImmediatePropagation(); termFiles(files.map(pasteName));
  }, true);
  return term;
}
function termType(d) { if (d && S.tws && S.tws.readyState === 1) S.tws.send(JSON.stringify({ t: "in", d })); }
async function termFiles(files) {
  const paths = [];
  for (const f of files) { try { paths.push(await putFile(f)); } catch (e) { toast(`📎 ${f.name || "file"}: ${e.message}`, "error"); } }
  if (paths.length) termType(paths.map((p) => /[\s'"]/.test(p) ? `'${p.replace(/'/g, "'\\''")}'` : p).join(" ") + " ");
  S.term?.focus();
}
/** The clipboard in one read (one browser prompt at most): {images, text}, or null when the browser will not hand it
    over (no HTTPS, or refused). */
async function clipboardNow() {
  const images = []; let text = "";
  try {
    for (const it of await navigator.clipboard.read()) {
      const ty = it.types.find((x) => x.startsWith("image/"));
      if (ty) images.push(pasteName(new File([await it.getType(ty)], "image.png", { type: ty }), images.length));
      else if (!text && it.types.includes("text/plain")) text = await (await it.getType("text/plain")).text();
    }
    return { images, text };
  } catch {}
  try { return { images, text: await navigator.clipboard.readText() }; } catch { return null; }
}
function refit() { try { S.fit.fit(); } catch {} }
function sendSize() { if (S.term && S.tws && S.tws.readyState === 1) S.tws.send(JSON.stringify({ t: "resize", cols: S.term.cols, rows: S.term.rows })); }
function touchScroll(term) {
  /* A finger drag up/down scrolls the terminal (xterm.js does little on a phone). The normal screen scrolls its history;
     a full-screen app (alternate screen: vim, less, Codex's TUI) gets mouse-wheel events, which it reads as scrolling.
     A short tap still focuses the terminal and opens the keyboard. A flick keeps going a little (momentum). */
  const el = $("#term"); let y = 0, rest = 0, moved = false, v = 0, last = 0, fling = 0;
  const rowH = () => (el.querySelector(".xterm-rows")?.firstElementChild?.getBoundingClientRect().height) || 16;
  const scroll = (px) => {
    rest += px; const n = Math.trunc(rest / rowH()); if (!n) return; rest -= n * rowH();
    if (term.buffer.active.type === "normal") term.scrollLines(n);
    else el.querySelector(".xterm-screen")?.dispatchEvent(new WheelEvent("wheel", { deltaY: n, deltaMode: 1, bubbles: true, cancelable: true }));
  };
  el.addEventListener("touchstart", (e) => { if (e.touches.length !== 1) return; cancelAnimationFrame(fling); y = e.touches[0].clientY; rest = 0; moved = false; v = 0; last = e.timeStamp; }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 1) return;
    const ny = e.touches[0].clientY, dy = y - ny;
    if (!moved && Math.abs(dy) < 8) return;
    moved = true; e.preventDefault(); e.stopPropagation();
    v = dy / Math.max(1, e.timeStamp - last); last = e.timeStamp; y = ny; scroll(dy);
  }, { passive: false, capture: true });
  el.addEventListener("touchend", (e) => {
    if (!moved) return; e.preventDefault();
    const step = () => { if (Math.abs(v) < 0.05) return; scroll(v * 16); v *= 0.92; fling = requestAnimationFrame(step); };
    fling = requestAnimationFrame(step);
  }, { capture: true });
}
function closeTerm() { if (S.tws) { const w = S.tws; S.tws = null; w.close(); } }
function openTerm() {
  const term = ensureXterm(); refit();  // the real size first: the program starts with the size the socket asks for
  if (S.tws) return;
  const tnote = $("#term-note");
  if (!S.st?.shell_enabled) { term.reset(); term.write(`\x1b[33m${t("shellOff")}\x1b[0m\r\n`); tnote.textContent = ""; return; }
  tnote.textContent = "bash · " + (S.st?.user || "");
  const w = socket("/ws/term", { kind: "shell", name: "main", cols: term.cols, rows: term.rows }); w.binaryType = "arraybuffer"; S.tws = w;
  w.onopen = () => { refit(); sendSize(); };  // a resize while it was connecting was dropped
  let first = true;
  w.onmessage = (e) => {
    if (typeof e.data !== "string") { if (first) { term.reset(); first = false; } term.write(new Uint8Array(e.data)); return; }
    const m = JSON.parse(e.data);
    if (m.t === "reauth") {
      S.closingTerm = true; term.reset(); term.write(`\x1b[33m${t("shellReauth")}\x1b[0m\r\n`);
      tnote.replaceChildren(h("a", { class: "button small primary", href: "reauth?to=shell" }, "🔑 " + t("logInAgain")));
    } else if (m.t === "error") { S.closingTerm = true; term.write(`\r\n\x1b[31m${m.text}\x1b[0m\r\n`); }
    else if (m.t === "exit") { S.closingTerm = true; term.write(`\r\n\x1b[90m[exited ${m.code}]\x1b[0m\r\n`); }
  };
  w.onclose = () => {
    if (S.tws !== w) return; S.tws = null;
    if (!S.closingTerm && S.view === "term") setTimeout(() => { if (!S.tws && S.view === "term") openTerm(); }, 1500);
    S.closingTerm = false;
  };
}
$("#term-reconnect").onclick = () => { closeTerm(); openTerm(); };

/* the key bar: sticky Shift / Ctrl and the keys a phone keyboard lacks */
const KEYS = { esc: "\x1b", tab: "\t", enter: "\r", up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", left: "\x1b[D", cc: "\x03" };
const ARROW = { up: "A", down: "B", right: "C", left: "D" };
function mods(on) { S.ctrl = S.shift = on; $$(".keys .sticky").forEach((x) => x.classList.toggle("on", on)); }
function withMods(k) {  // xterm's codes for a key with the sticky Shift / Ctrl (Shift+Tab, Shift+Enter = a new line in Claude Code)
  const m = 1 + (S.shift ? 1 : 0) + (S.ctrl ? 4 : 0);
  if (ARROW[k] && m > 1) return `\x1b[1;${m}${ARROW[k]}`;
  if (k === "tab" && S.shift) return "\x1b[Z";
  if (k === "enter" && S.shift) return "\x1b\r";
  return KEYS[k];
}
$$(".keys button").forEach((b) => {
  b.tabIndex = -1;
  b.addEventListener("pointerdown", (e) => e.preventDefault());
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.onclick = async () => {
    const k = b.dataset.k;
    if (k === "ctrl" || k === "shift") { S[k] = !S[k]; b.classList.toggle("on", S[k]); return; }
    let d = withMods(k);
    if (k !== "paste") mods(false);
    if (k === "photo") { $("#term-file").click(); return; }
    if (k === "paste") {  // at once: the clipboard's text is typed, its images are uploaded; a box only when the browser refuses
      const c = await clipboardNow();
      if (c?.images.length) { termFiles(c.images); return; }
      d = c ? c.text : await askText(t("paste"));
      if (!d) { if (c) toast(t("pasteEmpty"), "info"); return; }
    }
    termType(d);
  };
});
$("#term-file").onchange = (e) => { termFiles([...e.target.files]); e.target.value = ""; };
