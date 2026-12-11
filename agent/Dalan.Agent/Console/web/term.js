/* The Terminal tab: this PC's own shells in xterm.js, in tabs (CON-71), with a key bar for phones. */
"use strict";
// The bundled JetBrains Mono first: a proportional fallback (Vazirmatn's Latin) makes xterm space every letter out.
// Vazirmatn last, only for Persian text.
const TERM_FONT = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace, "Vazirmatn"';
/* CON-169: the screen takes the card's colours: light in the light theme, dark in the dark (--term-bg, --term-fg) */
function termTheme() {  // light-dark() stays text in getPropertyValue: a probe element gives the real colour
  const probe = $("#term"), own = getComputedStyle(probe);
  const rgb = (v) => { probe.style.color = `var(${v})`; const c = getComputedStyle(probe).color; probe.style.color = ""; return c; };
  return { background: own.backgroundColor, foreground: rgb("--term-fg"), cursor: rgb("--brand"), selectionBackground: rgb("--term-select") };
}
function paintTerm() { if (S.term) S.term.options.theme = termTheme(); }
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paintTerm);
new MutationObserver(paintTerm).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
function ensureXterm() {
  if (S.term) return S.term;
  const term = new Terminal({ fontFamily: TERM_FONT, fontSize: innerWidth < 600 ? 12 : 14,
    cursorBlink: true, scrollback: 5000, allowProposedApi: true, theme: termTheme() });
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
/* CON-71: tabs like a Linux terminal: one per shell open on the PC, + opens a new one, × closes one. The page watches
   only the shown tab; the others live on on the PC and replay their screen when shown again. */
function shellNames(terms) { return (terms || []).filter((k) => k.startsWith("shell:")).map((k) => k.slice(6)); }
function tabNumber(name) { return name === "main" ? 1 : Number(name) || 0; }
function sortTabs() { S.tabs.sort((a, b) => (tabNumber(a) || 1e9) - (tabNumber(b) || 1e9) || a.localeCompare(b)); }
function nextTab() { let n = 1; while (S.tabs.includes(n === 1 ? "main" : String(n))) n++; return n === 1 ? "main" : String(n); }
function tabLabel(name) { const own = store.get("term.names", {})[name]; if (own) return own; const n = tabNumber(name); return `${t("shell")} ${n ? L.num(n) : name}`; }
function drawTabs() {
  $("#term-tabs").replaceChildren(...S.tabs.map((name) => {
    const on = name === S.tab;
    return h("div", { class: "term-tab" + (on ? " on" : "") },
      button({ class: "term-tab-name", role: "tab", "aria-selected": String(on), onclick: () => switchTab(name) }, tabLabel(name)),
      iconButton("x", t("closeTerminal"), () => closeTab(name)));
  }));
  $("#term-tabs .term-tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("#term-where").textContent = tabLabel(S.tab);
  $("#term-count").textContent = t("termReady", { n: L.num(S.tabs.length) });
}
function ensureTabs() {
  if (!S.tabs) { S.gone = new Set(); S.tabs = shellNames(S.st?.terms); if (!S.tabs.length) S.tabs = ["main"]; sortTabs(); S.tab = S.tabs[0]; }
  drawTabs();
}
const focusTerm = () => { if (matchMedia("(pointer: fine)").matches) S.term?.focus(); };  // a phone keeps its keyboard shut
function switchTab(name) {
  if (name === S.tab && S.tws) { focusTerm(); return; }
  S.tab = name; drawTabs(); closeTerm(); S.term?.reset(); openTerm(); focusTerm();
}
function addTab() { const name = nextTab(); S.gone.delete(name); S.tabs.push(name); sortTabs(); switchTab(name); }
function dropTab(name) {  // the tab goes; the one next to it is shown, or a new shell when it was the last
  const i = S.tabs.indexOf(name); if (i < 0) return;
  S.gone.add(name);  // the PC may list it a moment longer
  const fresh = S.tabs.length === 1 ? nextTab() : null;  // a new name: the closed shell may not have ended yet
  S.tabs.splice(i, 1);
  if (fresh) { S.gone.delete(fresh); S.tabs.push(fresh); }
  if (name === S.tab) switchTab(S.tabs[Math.min(i, S.tabs.length - 1)]); else drawTabs();
}
function closeTab(name) {
  api("/api/close", { term: "shell:" + name }).catch((e) => toast(e.message, "error"));
  if (name === S.tab) closeTerm();
  dropTab(name);
}
function closeTerm() { if (S.tws) { const w = S.tws; S.tws = null; w.close(); } }
function openTerm() {
  const term = ensureXterm(); refit();  // the real size first: the program starts with the size the socket asks for
  ensureTabs();
  if (S.tws) return;
  const tnote = $("#term-note");
  tnote.replaceChildren();
  conn(false);
  if (!S.st?.shell_enabled) { term.reset(); term.write(`\x1b[33m${t("shellOff")}\x1b[0m\r\n`); return; }
  api("/api/state").then((st) => {  // shells opened on another device get their tabs too
    const add = shellNames(st.terms).filter((n) => !S.tabs.includes(n) && !S.gone.has(n));
    if (add.length) { S.tabs.push(...add); sortTabs(); drawTabs(); }
  }).catch(() => {});
  const name = S.tab;
  const w = socket("/ws/term", { kind: "shell", name, cols: term.cols, rows: term.rows }); w.binaryType = "arraybuffer"; S.tws = w;
  w.onopen = () => { refit(); sendSize(); conn(true); };  // a resize while it was connecting was dropped
  let first = true, closing = false;  // closing: it ended on purpose, so no reconnect
  w.onmessage = (e) => {
    if (S.tws !== w) return;
    if (typeof e.data !== "string") { if (first) { term.reset(); first = false; } term.write(new Uint8Array(e.data)); return; }
    const m = JSON.parse(e.data);
    if (m.t === "reauth") {
      closing = true; term.reset(); term.write(`\x1b[33m${t("shellReauth")}\x1b[0m\r\n`);
      tnote.replaceChildren(h("a", { class: "button small primary", href: "reauth?to=shell" }, "🔑 " + t("logInAgain")));
    } else if (m.t === "error") { closing = true; term.write(`\r\n\x1b[31m${m.text}\x1b[0m\r\n`); }
    else if (m.t === "exit") { closing = true; closeTerm(); dropTab(name); }  // `exit` in a shell closes its tab
  };
  w.onclose = () => {
    if (S.tws !== w) return; S.tws = null; conn(false);
    if (!closing && S.view === "term") setTimeout(() => { if (!S.tws && S.view === "term") openTerm(); }, 1500);
  };
}
$("#btn-term-new").onclick = () => addTab();

/* CON-169: the card around the screen (as the approved prototype): tools, a command box, quick commands, a status line */
function conn(on) { const c = $("#term-conn"); c.classList.toggle("off", !on); c.replaceChildren(icon("monitor"), h("span", {}, on ? t("termLocal") : t("termOffline"))); }
const histKey = "term.hist", CHIPS = ["git status", "ls", "pwd", "git log --oneline"];
function chips() {
  const hist = store.get(histKey, []).slice(-3).reverse();
  const list = [...new Set([...hist, ...CHIPS])].slice(0, 4);
  $("#term-chips").replaceChildren(...list.map((c) => button({ class: "term-chip", onclick: () => runCommand(c) }, c)));
}
function runCommand(cmd) {
  cmd = (cmd || "").replace(/\s+$/, ""); if (!cmd) return;
  termType(cmd + "\r");
  const hist = store.get(histKey, []).filter((x) => x !== cmd); hist.push(cmd); store.set(histKey, hist.slice(-30)); chips();
  S.term?.focus();
}
function growInput() { const i = $("#term-input"); i.style.height = "auto"; i.style.height = i.scrollHeight + "px"; }
$("#term-form").onsubmit = (e) => { e.preventDefault(); const i = $("#term-input"); runCommand(i.value); i.value = ""; growInput(); };
$("#term-input").addEventListener("input", growInput);
$("#term-input").addEventListener("keydown", (e) => {  // Enter runs it; Shift+Enter and a phone's own Enter key... a new line is Shift+Enter only
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#term-form").requestSubmit(); }
});
$("#term-input").addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); termFiles(files.map(pasteName)); }
});
$("#term-rename").onclick = async () => {
  const input = h("input", { type: "text", maxlength: 32, dir: "auto", value: tabLabel(S.tab) });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); input.closest("dialog").querySelector('button[value="ok"]').click(); } });
  const v = await dialog([field(t("termShellName"), input)], [{ value: "", label: t("cancel") }, { value: "ok", label: t("ok"), cls: "primary" }]);
  if (v !== "ok") return;
  const names = store.get("term.names", {}), name = input.value.trim();
  if (name) names[S.tab] = name; else delete names[S.tab];
  store.set("term.names", names); drawTabs(); toast(t("termRenamed"));
};
$("#term-history").onclick = async () => {
  const hist = store.get(histKey, []).slice().reverse();
  const rows = hist.length ? hist.map((c) => button({ type: "submit", value: "h:" + c, class: "term-hist-row", dir: "ltr" }, icon("history"), h("code", {}, c)))
    : [h("p", { class: "note" }, t("termNoHistory"))];
  const v = await dialog([h("h3", {}, t("termHistory")), h("div", { class: "term-hist" }, ...rows)], [{ value: "", label: t("close") }]);
  if (v.startsWith("h:")) { const i = $("#term-input"); i.value = v.slice(2); growInput(); i.focus(); }
};
function bufferLines() {
  const b = S.term.buffer.active, out = [];
  for (let i = 0; i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) ?? "");
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
$("#term-copy").onclick = async () => {
  const text = S.term.hasSelection() ? S.term.getSelection() : bufferLines().join("\n");
  try { await navigator.clipboard.writeText(text); toast(t("termCopied")); } catch { await askText(t("termCopy"), text); }
};
$("#term-clear").onclick = () => { S.term.clear(); S.term.focus(); };
let found = [], at = 0;
function findNow(step) {
  const q = $("#term-search-input").value.toLowerCase();
  found = q ? bufferLines().flatMap((l, i) => (l.toLowerCase().includes(q) ? [i] : [])) : [];
  at = found.length ? (at + step + found.length) % found.length : 0;
  $("#term-search-count").textContent = q ? t("termLines", { n: L.num(found.length) }) : "";
  if (found.length) { S.term.scrollToLine(Math.max(0, found[at] - 2)); }
}
function openFind(on) {
  $("#term-search").hidden = !on; $("#term-find").classList.toggle("on", on);
  if (on) $("#term-search-input").focus(); else { $("#term-search-input").value = ""; $("#term-search-count").textContent = ""; S.term?.focus(); }
}
$("#term-find").onclick = () => openFind($("#term-search").hidden);
$("#term-search-close").onclick = () => openFind(false);
$("#term-search-input").addEventListener("input", () => { at = 0; findNow(0); });
$("#term-search-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findNow(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") openFind(false); });
chips(); conn(false);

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
