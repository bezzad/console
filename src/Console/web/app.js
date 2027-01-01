/* Console: chat + terminal for AI chat and a terminal on this PC. No framework, nothing from another host.
   i18n.js has the words (Persian and English), ui.js the components; this file the header, the views and the start. */
"use strict";
const VIEWS = ["projects", "chat", "term", "sessions", "tasks", "task", "settings", "gallery"];
/** CON-154: the navigation's tab of each view: the chat list and a chat are both Chat. */
const TAB_OF = { projects: "projects", chat: "chat", sessions: "chat", tasks: "tasks", task: "tasks", term: "term", settings: "settings" };

function banner(text, kind, reload) {
  const b = $("#banner"); b.hidden = !text; b.className = "banner " + (kind || ""); b.textContent = text || "";
  if (reload) b.append(" ", button({ type: "button", class: "small", id: "banner-reload", onclick: reload }, t("reloadNow")));
}

async function loadState() {
  S.st = await firstState();
  if (!S.cwd) S.account = S.st.default_account || "pc";
  if (!S.cwd) S.codexAccount = S.st.default_codex_account || "pc";  // CON-64
  prefsMove();
  if (!S.cwd) { S.engine = prefs.get("engine", "claude"); S.mode = prefs.get("mode", "auto"); }  // CON-142: the PC's defaults
  renderPicks();
  if (S.view === "settings") renderSettings();
  watchSignIn();  // CON-452
}

const LATE_MS = 3000;  // the page says that it waits
/** CON-627: the console's state, asked until it comes: the page opens from the device, so the connection may come later. */
async function firstState() {
  const { backoff, backoff_max } = uploadCfg();
  let fails = 0, hurry = null;
  const again = () => { if (!document.hidden) hurry?.(); };  // the line or the owner is back; a call of before may hang
  addEventListener("online", again); document.addEventListener("visibilitychange", again);
  try {
    for (;;) {
      const stop = new AbortController(), limit = setTimeout(() => stop.abort(), ASK_MS);
      const late = setTimeout(() => banner("⚠ " + t("connWait"), "error"), LATE_MS);
      let now = false;
      hurry = () => { now = true; stop.abort(); };
      try { const st = await api("/api/state", null, false, stop.signal); banner(""); return st; }
      catch (e) { banner("⚠ " + (e.name !== "Error" || /^HTTP 5/.test(e.message) ? t("connWait") : e.message), "error"); }
      finally { clearTimeout(limit); clearTimeout(late); }
      if (now) { fails = 0; continue; }
      await new Promise((next) => { hurry = next; setTimeout(next, Math.min(backoff_max, backoff * 2 ** Math.min(fails++, 20)) * 1000); });
    }
  } finally { removeEventListener("online", again); document.removeEventListener("visibilitychange", again); }
}

/* ---- views ---- */
/** The view an address names: #tasks/<id> (or #tasks/new) is the page of one task (CON-574). */
function place(hash = location.hash) {
  const [view, task = ""] = hash.replace(/^#/, "").split("/");
  return view === "tasks" && task ? { view: "task", task } : { view, task: null };
}
const LISTS = ["projects", "sessions"];
function show(view, how) {
  if (!S.st) { history.replaceState(null, "", "#" + (view === "task" ? "tasks/" + S.task : view)); return; }  // CON-627: the start goes on there
  closeSessionPanels();
  const asked = view;
  if (LISTS.includes(view)) S.list = view;
  S.list ||= "projects";
  if (desk() && LISTS.includes(view)) view = "chat";  // CON-162: on a desktop the list is a column beside the conversation
  if (view === "tasks") S.task = null;
  if (desk() && view === "tasks") view = "task";  // CON-592: and the tasks beside one of them, or beside a new one
  else if (!desk() && view === "task" && !S.task) view = "tasks";
  const again = S.view === view;
  if (S.view === "settings" && view !== "settings") stopLog();
  if (view !== "chat") Speech.drop();  // CON-547
  S.view = view;
  const side = !desk() ? null : view === "chat" ? S.list : view === "task" ? "tasks" : null;
  for (const v of VIEWS) $("#view-" + v).hidden = v !== view && v !== side;
  document.body.classList.toggle("ws", !!side);
  $("#thread-pane").hidden = view !== "chat" || !S.paneSid;  // CON-153: the thread's pane only beside the chat
  const tab = side ? TAB_OF[side] : view === "chat" && S.project ? "projects" : TAB_OF[view];  // CON-189: a project's chat lives under Projects
  $$(".tabs button").forEach((b) => { const on = b.dataset.view === tab; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  document.body.classList.toggle("term-open", view === "term");
  if (view === "sessions" || side === "sessions") loadSessions();
  if (view === "projects" || side === "projects") { renderProjects(); loadSessions(); }
  if (asked === "projects" && side === "projects" && !(chatOpen() && S.project)) openPickedProject();  // CON-190: a computer shows the picked project's main session
  if (asked === "sessions" && side === "sessions" && chatOpen() && (S.project || S.mainSid)) openPickedChat();  // CON-191: and the Chat tab a general chat
  Tasks.shown();
  if (view === "settings") { renderSettings(); loadUsage(false); }
  if (view === "gallery") renderGallery();
  if (view === "term") openTerm();
  if (view === "chat") { renderHome(); setTimeout(() => chatScroll.shown(again)); }
  usageRing(); drawThreads();  // CON-119: the header's account and threads follow the page
  const hash = view === "settings" && S.setPage ? "settings/" + S.setPage : view === "task" ? "tasks" + (S.task ? "/" + S.task : "") : side && LISTS.includes(asked) ? asked : view;
  if (how === "tab") history.replaceState(null, "", "#" + hash);  // CON-154: a tab is never a step Back returns to
  else location.hash = hash;
}
/* CON-154: Projects, Chat, Tasks, Terminal, Settings. Chat is the chat list, or the open chat when the list shows; Settings
   always opens its list. */
const chatOpen = () => !!(S.sid || S.cwd);
/** CON-190: the project last opened (else the first one of the list, pinned first) opens its main session beside the list. */
function openPickedProject() {
  const ps = (S.st?.projects || []).filter((p) => !p.archived);
  const order = [...ps.filter((p) => p.pinned), ...ps.filter((p) => !p.pinned)];
  const name = [store.get("home.project", "")].find((n) => ps.some((p) => p.name === n)) || order[0]?.name;
  const start = name && projectStart(name);
  if (start) { S.from = "projects"; setTimeout(() => { if (!(chatOpen() && S.project) && S.list === "projects" && desk()) openSession(start); }); }
}
/** CON-191: the Chat tab never keeps a project's chat beside the chat list: the general chat last opened comes back
    (if it is still in the list), else an empty new chat. */
function openPickedChat() {
  const id = store.get("home.chat", ""), s = (S.sessions || []).find((x) => x.id === id && inChatList(x) && x.allowed && !x.archived && !x.project);
  setTimeout(() => {
    if (!(S.list === "sessions" && desk() && chatOpen() && (S.project || S.mainSid))) return;
    if (s) { S.from = "sessions"; openSession(s); } else goHome();
  });
}
$$(".tabs button").forEach((b) => b.onclick = () => {
  let view = b.dataset.view;
  if (desk() && (view === "projects" || view === "chat")) {  // CON-162: the tab picks the list column (and shows it again)
    listOff(false); show(view === "chat" ? "sessions" : "projects", "tab"); return;
  }
  if (view === "tasks" && desk()) { listOff(false); if (S.task) view = "task"; }  // the task that was open, beside the list
  if (view === "chat") view = S.view !== "chat" && chatOpen() ? "chat" : "sessions";
  if (view === "settings") S.setPage = "";
  show(view, "tab");
});
/** CON-154: Back inside the app (the chat's Back, an edge swipe): a thread goes to its main session, a chat to the list
    it was opened from, a settings page to the settings list. Never another tab such as the Terminal. */
function goBack() {
  if (S.view === "settings" && S.setPage) { setBack(); return true; }
  if (S.view === "task") { show("tasks"); return true; }
  if (S.view !== "chat" || !chatOpen() || PANE) return false;
  if (S.from === "tasks" && S.task && (S.sid === S.fromSid || !S.mainSid)) { show("task"); return true; }  // CON-590: opened from a task
  if (S.mainSid) { backToMain(); return true; }
  show(S.from === "projects" ? "projects" : "sessions"); return true;
}
$("#btn-list").onclick = () => goBack();
/* a swipe that starts at the back edge (the start side: left in English, right in Persian) and goes in, mostly sideways */
let swipe = null;
const rtl = () => getComputedStyle(document.documentElement).direction === "rtl";
addEventListener("touchstart", (e) => {
  const p = e.touches[0], from = rtl() ? innerWidth - p.clientX : p.clientX;
  swipe = e.touches.length === 1 && from <= 24 && !e.target.closest("input, textarea, select, pre, .term, [contenteditable]") ? { x: p.clientX, y: p.clientY } : null;
}, { passive: true });
addEventListener("touchend", (e) => {
  if (!swipe) return;
  const p = e.changedTouches[0], dx = (p.clientX - swipe.x) * (rtl() ? -1 : 1), dy = Math.abs(p.clientY - swipe.y);
  swipe = null;
  if (dx > 60 && dy < dx / 2) goBack();
}, { passive: true });
$("#set-back").onclick = () => setBack();
/* CON-78: the address names the view and the settings page (#settings/models); the browser's back walks them */
addEventListener("hashchange", () => {
  if (!S.st) return;  // the start reads the address
  const { view, task } = place(), page = setPageOf();
  if (!VIEWS.includes(view)) return;
  if (view === "task" || view === "tasks") {
    if (S.view === "tasks" ? view === "tasks" : S.view === "task" && S.task === task) return;
    S.task = task; show(view); return;
  }
  if (view !== S.view && !(view === S.list && S.view === "chat" && desk())) { S.setPage = page; show(view); }
  else if (view === "settings" && page !== (S.setPage || "")) { S.setPage = page; if (!page) setFromList = false; drawSetPage(); }
});

/* ---- CON-162: the desktop workspace: the list column and the threads column hide and come back, and take a width
   dragged at their inner edge (or set with the arrow keys); both are kept in this browser ---- */
const WS_LIMITS = { list: ["ws.listW", "--ws-list-w", 210, 360], threads: ["ws.threadsW", "--ws-threads-w", 270, 460] };
function listOff(off) {
  document.body.classList.toggle("list-off", off); store.set("ws.listOff", off);
  chatBar();
}
function wsWidth(kind, px) {
  const [key, prop, min, max] = WS_LIMITS[kind], w = Math.round(Math.max(min, Math.min(max, px)));
  $("#app").style.setProperty(prop, w + "px"); store.set(key, w);
  $$(`.ws-handle[data-resize="${kind}"]`).forEach((el) => el.setAttribute("aria-valuenow", w));
  return w;
}
/** The edge that sets a column's width: drag it, or focus it and press the arrow keys. */
function wsHandle(kind) {
  return wireHandle(h("div", { class: "ws-handle", "data-resize": kind, role: "separator", "aria-orientation": "vertical", tabindex: "0",
    "aria-label": t(kind === "list" ? "resizeList" : "resizeThreads") }));
}
function wireHandle(el) {
  const kind = el.dataset.resize, [key, , min, max] = WS_LIMITS[kind];
  // the list sits at the start side and grows toward the end; the threads column the other way round
  const grow = (dx) => dx * (kind === "list" ? 1 : -1) * (rtl() ? -1 : 1);
  const now = () => el.parentElement.getBoundingClientRect().width;
  el.setAttribute("aria-valuemin", min); el.setAttribute("aria-valuemax", max); el.setAttribute("aria-valuenow", store.get(key, kind === "list" ? 270 : 326));
  el.onpointerdown = (e) => {
    e.preventDefault(); el.setPointerCapture?.(e.pointerId);
    const x0 = e.clientX, w0 = now(); document.body.classList.add("resizing");
    el.onpointermove = (m) => wsWidth(kind, w0 + grow(m.clientX - x0));
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; document.body.classList.remove("resizing"); };
  };
  el.onkeydown = (e) => {
    const dx = { ArrowRight: 16, ArrowLeft: -16 }[e.key];
    if (!dx) return;
    e.preventDefault(); wsWidth(kind, now() + grow(dx));
  };
  return el;
}
$$(".ws-handle").forEach(wireHandle);
$$(".list-off").forEach((b) => b.onclick = () => listOff(true));
$("#btn-list-on").onclick = () => listOff(false);
for (const [key, prop] of Object.values(WS_LIMITS)) { const w = store.get(key, 0); if (w) $("#app").style.setProperty(prop, w + "px"); }
document.body.classList.toggle("list-off", !!store.get("ws.listOff", false));
WS.addEventListener("change", () => {  // across 900 px: a desktop puts the list beside the chat, a phone shows one of them
  if (PANE) return;
  if (!WS.matches && S.view === "chat" && !chatOpen()) show(S.list || "projects", "tab");
  else if (VIEWS.includes(S.view)) show(S.view, "tab");
  chatBar();
});
WIDE.addEventListener("change", () => drawThreads());

/* ---- language (CON-47: set in Settings → General, kept on this device): every drawn part is drawn again ---- */
function setLanguage(lang) {
  L.setLang(lang); L.paint();
  dropAccountForms();  // drawn once, in one language
  renderPicks(); boxes.forEach((box) => renderAttach(box));
  Tasks.redraw();
  if (S.view === "settings") renderSettings();
  if (listOn("sessions")) renderSessions();
  if (listOn("projects")) renderProjects();
  if (S.view === "chat") renderHome();
  if (S.view === "gallery") renderGallery();
  if (S.view === "settings") renderHistory();
  if (S.tabs) drawTabs();
  drawResetNotices();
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
  boxes.forEach((box) => box.input.oninput?.());  // the box shrinks so it stays above the keyboard, even empty with a photo (CON-293)
  if (!open && scrollY) scrollTo(0, 0);  // iOS may leave the page scrolled after the keyboard closes
}
function typing(e = document.activeElement) {
  return !!e && (e.isContentEditable || e.matches("textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file])"));
}
/* CON-252: the phone's bottom bar's height, so a dialog never covers it (0 while the navigation is the side dock) */
function tabsRoom(nav = $("nav.tabs")) {
  const r = nav?.getBoundingClientRect(), bar = !!r && r.height > 0 && r.width >= innerWidth - 1 && r.bottom >= innerHeight - 1;
  document.documentElement.style.setProperty("--console-tabs-h", (bar ? r.height : 0) + "px");
}
if (window.ResizeObserver && $("nav.tabs")) new ResizeObserver(() => tabsRoom()).observe($("nav.tabs"), { box: "border-box" });
addEventListener("resize", () => tabsRoom());
addEventListener("focusout", () => setTimeout(() => fitKeyboard()));  // a field let go: the tabs come back even if the view stays short
addEventListener("resize", () => fitKeyboard()); vv?.addEventListener("resize", () => fitKeyboard()); vv?.addEventListener("scroll", () => fitKeyboard()); fitKeyboard();

/* ---- start ---- */
/** CON-153: the pane of a thread beside its main session shows only that thread's chat. */
async function paneStart() {
  const q = new URLSearchParams(location.search);
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  const chat = { id: PANE, title: q.get("title") || "", cwd: q.get("cwd") || null, project: q.get("project") || null,
    account: q.get("account") || undefined, engine: q.get("engine") || "claude" };
  const trip = await takeTrip();  // CON-475
  if (trip) unpackTrip(trip, chat); else openSession(chat);
  loadUsage(false);  // CON-329: the pane's pill reads its own account's usage
  if (codexShown()) loadCodexUsage(false);
}
codeCopy($("#messages"));
navigator.serviceWorker?.addEventListener("controllerchange", () => { if (S.st) keepPage(); });  // CON-626: the first visit, or a new sw.js
(async function start() {
  if (location.pathname.endsWith("/index.html")) history.replaceState(null, "", "./" + location.search + location.hash);  // CON-628: see consolePage()
  if (PANE) Object.assign($("#btn-main").dataset, { icon: "x", tTitle: "closeThread" });  // CON-153: the pane's Back closes it
  tabLabels(); applyMotion(); L.paint(); drawIcons();
  if (PANE) { await paneStart(); if (S.st) Speech.boot(); return; }
  if ("serviceWorker" in navigator) S.sw = navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  // The installed app opened again from a link (a bot's 🖥 key): the window already open takes the link's view
  if ("launchQueue" in window) launchQueue.setConsumer((p) => { const at = p.targetURL && place(new URL(p.targetURL).hash); if (at && VIEWS.includes(at.view)) { S.task = at.task; show(at.view); } });
  try { await loadState(); } catch (e) { banner("⚠ " + e.message, "error"); return; }
  keepPage();  // CON-626: after the first answer, so it takes nothing from the start; it also renews the cookie (CON-628)
  updateResult();
  networkPoll();
  setInterval(networkPoll, 10000);
  document.addEventListener("visibilitychange", networkPoll);
  loadResetNotices();  // CON-462: the console itself reads the quota for it only now and then
  setInterval(loadResetNotices, 60000);
  document.addEventListener("visibilitychange", loadResetNotices);
  const trip = await takeTrip();  // CON-475: back from the login
  if (trip?.hash && !location.hash) history.replaceState(null, "", trip.hash);
  let { view, task } = place();
  if (view === "tokens") { location.replace("#settings/tokens"); view = "settings"; }  // CON-170: the old address
  S.setPage = setPageOf(); S.task = task;
  if (trip) unpackTrip(trip);  // its chat opens behind the view
  show(VIEWS.includes(view) ? view : "chat");
  loadUsage(false);
  Speech.boot();
  loadPrograms();  // CON-281: the home page offers Claude Code when it is not on this PC
})();
