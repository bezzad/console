/* Console: chat + terminal for AI chat and a terminal on this PC. No framework, nothing from another host.
   i18n.js has the words (Persian and English), ui.js the components; this file the header, the views and the start. */
"use strict";
const VIEWS = ["chat", "term", "sessions", "settings", "gallery", "tokens"];

function banner(text, kind, reload) {
  const b = $("#banner"); b.hidden = !text; b.className = "banner " + (kind || ""); b.textContent = text || "";
  if (reload) b.append(" ", button({ type: "button", class: "small", id: "banner-reload", onclick: reload }, t("reloadNow")));
}

async function loadState() {
  S.st = await api("/api/state");
  if (!S.cwd) S.account = S.st.default_account || "pc";
  if (!S.cwd) S.codexAccount = S.st.default_codex_account || "pc";  // CON-64
  prefsMove();
  if (!S.cwd) { S.engine = prefs.get("engine", "claude"); S.mode = prefs.get("mode", "auto"); }  // CON-142: the PC's defaults
  renderPicks();
  if (S.view === "settings") renderSettings();
}

/* ---- views ---- */
function show(view) {
  closeSessionPanels();
  S.view = view;
  for (const v of VIEWS) $("#view-" + v).hidden = v !== view;
  $("#thread-pane").hidden = view !== "chat" || !S.paneSid;  // CON-153: the thread's pane only beside the chat
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  $("#btn-settings").classList.toggle("on", view === "settings");
  document.body.classList.toggle("term-open", view === "term");
  if (view === "sessions") loadSessions();
  if (view === "settings") { renderSettings(); loadUsage(false); }
  if (view === "gallery") renderGallery();
  if (view === "tokens") loadHistory();
  if (view === "term") openTerm();
  if (view === "chat") { renderHome(); setTimeout(() => $("#messages").scrollTop = 1e9, 0); }
  usageRing(); drawThreads();  // CON-119: the header's account and threads follow the page
  location.hash = view === "settings" && S.setPage ? "settings/" + S.setPage : view;
}
$$(".tabs button").forEach((b) => b.onclick = () => show(b.dataset.view));
$("#btn-settings").onclick = () => { S.setPage = ""; show(S.view === "settings" ? "chat" : "settings"); };
$("#set-back").onclick = () => setBack();
/* CON-78: the address names the view and the settings page (#settings/models); the browser's back walks them */
addEventListener("hashchange", () => {
  const view = location.hash.slice(1).split("/")[0], page = setPageOf();
  if (!VIEWS.includes(view)) return;
  if (view !== S.view) { S.setPage = page; show(view); }
  else if (view === "settings" && page !== (S.setPage || "")) { S.setPage = page; if (!page) setFromList = false; drawSetPage(); }
});

/* ---- language (CON-47: set in Settings → General, kept on this device): every drawn part is drawn again ---- */
function setLanguage(lang) {
  L.setLang(lang); L.paint();
  renderPicks(); renderAttach();
  if (S.view === "settings") renderSettings();
  if (S.view === "sessions") renderSessions();
  if (S.view === "chat") renderHome();
  if (S.view === "gallery") renderGallery();
  if (S.view === "tokens") renderHistory();
  if (S.tabs) drawTabs();
}

/* ---- the phone keyboard (CON-49): iOS lays it over the page and does not make the page smaller, so the app takes the
   part it leaves (visualViewport): the terminal keys and the message box sit right on the keyboard, the tabs step aside. ---- */
const vv = window.visualViewport; let fullH = 0, fullW = 0;
function fitKeyboard(height = vv?.height, top = vv?.offsetTop, width = vv?.width) {  // the arguments: for the browser tests
  if (!height) return;
  if (width !== fullW) { fullW = width; fullH = 0; }  // turned: measure the full height again
  fullH = Math.max(fullH, height);
  // only while the owner types: a phone browser's own bars (Samsung Internet, Chrome) also make the view shorter
  const open = fullH - height > 120 && typing(), app = $("#app");
  document.body.classList.toggle("kb", open);
  app.style.height = open ? height + "px" : ""; app.style.top = open ? top + "px" : ""; app.style.bottom = open ? "auto" : "";
  const box = $("#input"); if (box && box.value) box.oninput();  // a long text: the box shrinks so it stays above the keyboard
  if (!open && scrollY) scrollTo(0, 0);  // iOS may leave the page scrolled after the keyboard closes
}
function typing(e = document.activeElement) {
  return !!e && (e.isContentEditable || e.matches("textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file])"));
}
addEventListener("focusout", () => setTimeout(() => fitKeyboard()));  // a field let go: the tabs come back even if the view stays short
vv?.addEventListener("resize", () => fitKeyboard()); vv?.addEventListener("scroll", () => fitKeyboard()); fitKeyboard();

/* ---- start ---- */
/** CON-153: the pane of a thread beside its main session shows only that thread's chat. */
async function paneStart() {
  const q = new URLSearchParams(location.search);
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  openSession({ id: PANE, title: q.get("title") || "", cwd: q.get("cwd") || null, project: q.get("project") || null,
    account: q.get("account") || undefined, engine: q.get("engine") || "claude" });
}
codeCopy($("#messages"));
(async function start() {
  if (PANE) Object.assign($("#btn-main").dataset, { icon: "x", tTitle: "closeThread" });  // CON-153: the pane's Back closes it
  tabLabels(); L.paint(); drawIcons();
  if (PANE) { await paneStart(); return; }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  // The installed app opened again from a link (a bot's 🖥 key): the window already open takes the link's view
  if ("launchQueue" in window) launchQueue.setConsumer((p) => { const v = p.targetURL && new URL(p.targetURL).hash.slice(1); if (VIEWS.includes(v)) show(v); });
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  updateResult();
  const view = location.hash.slice(1).split("/")[0];
  S.setPage = setPageOf();
  show(VIEWS.includes(view) ? view : "chat");
  loadUsage(false);
})();
