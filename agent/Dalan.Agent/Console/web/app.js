/* Console: chat + terminal for AI chat and a terminal on this PC. No framework, nothing from another host.
   i18n.js has the words (Persian and English), ui.js the components; this file the header, the views and the start. */
"use strict";
const VIEWS = ["chat", "term", "sessions", "settings", "gallery"];

function banner(text, kind, reload) {
  const b = $("#banner"); b.hidden = !text; b.className = "banner " + (kind || ""); b.textContent = text || "";
  if (reload) b.append(" ", button({ type: "button", class: "small", id: "banner-reload", onclick: reload }, t("reloadNow")));
}

async function loadState() {
  S.st = await api("/api/state");
  if (!S.cwd) S.account = S.st.default_account || "pc";
  if (!S.cwd) S.codexAccount = S.st.default_codex_account || "pc";  // CON-64
  renderPicks();
  if (S.view === "settings") renderSettings();
}

/* ---- views ---- */
function show(view) {
  closeSessionPanels();
  S.view = view;
  updateSessionHeader();
  for (const v of VIEWS) $("#view-" + v).hidden = v !== view;
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  $("#btn-settings").classList.toggle("on", view === "settings");
  document.body.classList.toggle("term-open", view === "term");
  if (view === "sessions") loadSessions();
  if (view === "settings") { renderSettings(); loadUsage(false); }
  if (view === "gallery") renderGallery();
  if (view === "term") openTerm();
  if (view === "chat") { renderHome(); setTimeout(() => $("#messages").scrollTop = 1e9, 0); }
  location.hash = view;
}
$$(".tabs button").forEach((b) => b.onclick = () => show(b.dataset.view));
$("#btn-session-settings").onclick = () => show("settings");
$("#btn-settings").onclick = () => show(S.view === "settings" ? "chat" : "settings");

/* ---- language (CON-47: set in Settings → General, kept on this device): every drawn part is drawn again ---- */
function setLanguage(lang) {
  L.setLang(lang); L.paint();
  renderPicks(); renderAttach();
  if (S.view === "settings") renderSettings();
  if (S.view === "sessions") renderSessions();
  if (S.view === "chat") renderHome();
  if (S.view === "gallery") renderGallery();
}

/* ---- the phone keyboard (CON-49): iOS lays it over the page and does not make the page smaller, so the app takes the
   part it leaves (visualViewport): the terminal keys and the message box sit right on the keyboard, the tabs step aside. ---- */
const vv = window.visualViewport; let fullH = 0, fullW = 0;
function fitKeyboard(height = vv?.height, top = vv?.offsetTop, width = vv?.width) {  // the arguments: for the browser tests
  if (!height) return;
  if (width !== fullW) { fullW = width; fullH = 0; }  // turned: measure the full height again
  fullH = Math.max(fullH, height);
  const open = fullH - height > 120, app = $("#app");
  document.body.classList.toggle("kb", open);
  app.style.height = open ? height + "px" : ""; app.style.top = open ? top + "px" : ""; app.style.bottom = open ? "auto" : "";
  if (!open && scrollY) scrollTo(0, 0);  // iOS may leave the page scrolled after the keyboard closes
}
vv?.addEventListener("resize", () => fitKeyboard()); vv?.addEventListener("scroll", () => fitKeyboard()); fitKeyboard();

/* ---- start ---- */
codeCopy($("#messages"));
(async function start() {
  tabLabels(); L.paint(); drawIcons();
  $("#session-build").textContent = $(".build").textContent;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  // The installed app opened again from a link (a bot's 🖥 key): the window already open takes the link's view
  if ("launchQueue" in window) launchQueue.setConsumer((p) => { const v = p.targetURL && new URL(p.targetURL).hash.slice(1); if (VIEWS.includes(v)) show(v); });
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  updateResult();
  const view = location.hash.slice(1);
  show(VIEWS.includes(view) ? view : "chat");
  loadUsage(false);
})();
