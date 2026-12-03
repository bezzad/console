/* Console: chat + terminal for AI chat and a terminal on this PC. No framework, nothing from another host.
   i18n.js has the words (Persian and English), ui.js the components; this file the header, the views and the start. */
"use strict";
const VIEWS = ["chat", "term", "sessions", "settings"];

function banner(text, kind, reload) {
  const b = $("#banner"); b.hidden = !text; b.className = "banner " + (kind || ""); b.textContent = text || "";
  if (reload) b.append(" ", h("button", { type: "button", class: "small", id: "banner-reload", onclick: reload }, t("reloadNow")));
}

async function loadState() {
  S.st = await api("/api/state");
  if (!S.cwd) S.account = S.st.default_account || "pc";
  renderPicks();
  if (S.view === "settings") renderSettings();
}

/* ---- views ---- */
function show(view) {
  S.view = view;
  for (const v of VIEWS) $("#view-" + v).hidden = v !== view;
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  $("#btn-settings").classList.toggle("on", view === "settings");
  document.body.classList.toggle("term-open", view === "term");
  if (view === "sessions") loadSessions();
  if (view === "settings") { renderSettings(); loadUsage(false); }
  if (view === "term") openTerm();
  if (view === "chat") { renderHome(); setTimeout(() => $("#messages").scrollTop = 1e9, 0); }
  location.hash = view;
}
$$(".tabs button").forEach((b) => b.onclick = () => show(b.dataset.view));
$("#btn-settings").onclick = () => show(S.view === "settings" ? "chat" : "settings");

/* ---- language (CON-47: set in Settings → General, kept on this device): every drawn part is drawn again ---- */
function setLanguage(lang) {
  L.setLang(lang); L.paint();
  renderPicks(); renderAttach();
  if (S.view === "settings") renderSettings();
  if (S.view === "sessions") renderSessions();
  if (S.view === "chat") renderHome();
}

/* ---- start ---- */
codeCopy($("#messages"));
(async function start() {
  tabLabels(); L.paint(); drawIcons();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  // The installed app opened again from a link (a bot's 🖥 key): the window already open takes the link's view
  if ("launchQueue" in window) launchQueue.setConsumer((p) => { const v = p.targetURL && new URL(p.targetURL).hash.slice(1); if (VIEWS.includes(v)) show(v); });
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  const view = location.hash.slice(1);
  show(VIEWS.includes(view) ? view : "chat");
  loadUsage(false);
})();
