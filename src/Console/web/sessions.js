/* The Sessions tab: every Claude session of the allowed folders: those waiting for an answer first, then the
   active ones, then the rest. Inside a section the order is the server's (newest created first): opening a session
   never moves it. */
"use strict";
async function loadSessions() {
  try { S.sessions = await api("/api/sessions"); } catch (e) { toast(e.message, "error"); return; }
  renderSessions();
  if (listOn("projects")) renderProjects();
}
/* ---- CON-107..CON-111: the session card (A3.1a) ---- */
const PROVIDERS = { claude: "Claude", codex: "Codex", ollama: "Ollama" };
/** CON-175: the card's last line: the session's own account, then when it was last used. */
function accountLine(s) {
  const acct = s.provider === "ollama" ? t("localAcct") : s.ai_account ? (s.ai_account === "pc" ? (s.provider === "codex" ? "Codex" : "Claude") : s.ai_account) : "";
  const title = s.provider === "ollama" ? t("aiAccount") + ": " + t("localAcct") : s.ai_account ? t("aiAccount") + ": " + (s.provider === "claude" ? acctLabel(s.ai_account) : s.ai_account) : t("lastActivity");
  return h("span", { class: "sess-time", title }, acct ? h("bdi", { dir: "auto" }, acct) : null, acct ? " · " : null, h("span", {}, L.ago(s.last_activity)));
}
/** CON-107, CON-191: one state word, the most urgent, coloured as the approved design: waiting for you, usage limit,
 * locked, working, active elsewhere, archived; a live chat at rest is Ready. */
function sessState(s) {
  const st = (cls, text) => h("span", { class: "sess-state " + cls, title: text }, h("span", {}, text));
  const lim = s.limited ? limitNote(s.limited_until ?? null) : null;  // CON-98: red, with the reset
  if (s.api && s.api_status) return st(({ queued: "wait", running: "work", failed: "limited", timeout: "limited" })[s.api_status] || "idle", apiRequestWord(s.api_status));
  return s.waiting ? st("wait", t("waitingOnYou"))
    : lim ? st("limited", lim)
    : !s.allowed ? st("locked", t("outsideFolders"))
    : s.busy ? st("work", t("working"))
    : s.active === "pc" ? st("work", t("activeElsewhere"))
    : s.archived ? st("arch", t("archived")) : st("idle", t("ready"));
}
/** CON-175: the project as a chip in the chips row: its icon, then its name. */
function projectSig(name) {
  return h("span", { class: "sess-sig", title: t("projectOf") + ": " + name },
    projectIcon(name, 14), h("span", { class: "proj-name", dir: "auto" }, name));
}
/** CON-191: the chips after the state: the model that really ran (else its engine), then the app that made the chat. */
function sessChips(s) {
  const chip = (text, title, cls = "") => h("span", { class: "sess-badge " + cls, dir: "auto", title }, h("bdi", {}, text));
  const out = [];
  if (s.ai_model) out.push(chip(shortModel(s.ai_model).replace(/:latest$/, ""), t("aiModel") + ": " + s.ai_model, "model"));
  else if (PROVIDERS[s.provider]) out.push(chip(PROVIDERS[s.provider], t("aiProvider") + ": " + PROVIDERS[s.provider], "model"));
  const src = s.source || "other";
  out.push(s.api ? apiBadge(s.api_name || (src.startsWith("app:") ? sourceName(src) : "")) : chip(sourceName(src), t("sourceFilter") + ": " + sourceName(src), "app"));
  return out;
}
/** A session's card (CON-191: as the approved design: the chat icon, then the title, the last message, the state with
 * the model and app chips, and "account · time"; Pin and Archive at the bottom end, inside the card). o.compact: no
 * actions. o.demo: the gallery's example (CON-66): the same card with no request and no navigation; o.current,
 * o.picking and o.picked stand in for the page's state. */
function sessCard(s, o = {}) {
  const { compact = false, demo = false } = o;
  const live = s.allowed, ext = s.origin === "external";
  const current = demo ? !!o.current : !!S.sid && s.id === S.sid;
  const picking = demo ? !!o.picking : S.selMode && live && !compact && !s.api_open, picked = demo ? !!o.picked : S.sel.has(s.id);
  const noop = (e) => e.stopPropagation();
  const rows = [
    h("div", { class: "sess-title", dir: "auto", title: s.title }, s.title),
    s.last ? h("div", { class: "sess-preview", dir: "auto" }, s.last) : null,  // CON-175: what the chat last asked
    h("div", { class: "sess-row sess-ai" }, h("span", { class: "sess-group" }, sessState(s),
      s.main ? h("span", { class: "sess-main", title: t("mainOf", { name: s.project || "" }) }, icon("star", 14), h("span", {}, t("mainBadge"))) : null,  // CON-152
      ...sessChips(s), s.project ? projectSig(s.project) : null)),
  ];
  if (s.prs?.length) rows.push(h("div", { class: "sess-row sess-prs" }, h("span", { class: "sess-group" }, ...s.prs.map((p) => prPill(p, live ? "tip" : "badge")))));  // CON-93
  rows.push(h("div", { class: "sess-row sess-meta last" }, accountLine(s)));
  // CON-126: the session's threads: one button just before Archive, never a card of their own
  const ths = o.threads ?? threadsOf(s);
  const thBtn = !ths.length || !live || picking ? null : threadsButton(s, ths, demo);
  // CON-111: one action: Archive, or Delete once archived (it asks first); none while picking
  const arch = compact || !live || picking || s.api_open ? null : s.archived
    ? iconButton("trash", t("delete"), demo ? noop : (e) => act(e, async () => {
      if (!await ask(t("deleteAsk", { title: s.title }), t("delete"), true)) return;
      await api("/api/sessions/remove", { sid: s.id });
      S.sessions = S.sessions.filter((x) => x.id !== s.id); toast(t("deleted")); renderSessions();
    }), "danger")
    : iconButton("archive", t("archive"), demo ? noop : (e) => act(e, async () => {
      await api("/api/sessions/archive", { sid: s.id, archived: true });
      s.archived = true; toast(t("archivedDone")); renderSessions();
    }));
  // CON-156: Pin, inside the card; a pinned chat comes first on every device
  const pin = compact || !live || picking || s.api_open || s.archived ? null : iconButton("pin", t(s.pinned ? "unpin" : "pin"), demo ? noop : (e) => act(e, async () => {
    await api("/api/sessions/pin", { sid: s.id, pinned: !s.pinned });
    s.pinned = !s.pinned; toast(t(s.pinned ? "pinnedDone" : "unpinnedDone")); renderSessions();
  }), "pin" + (s.pinned ? " on" : ""));
  pin?.setAttribute("aria-pressed", s.pinned ? "true" : "false");
  const acts = pin || thBtn || arch ? h("div", { class: "sess-act" }, pin, thBtn, arch) : null;
  const toggle = () => { if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); renderSessions(); };
  const el = h("div", { class: "card sess" + (live ? "" : " off") + (s.archived ? " arch" : "") + (current ? " on" : "") + (ext ? " ext" : "")
      + (picking ? " picking" + (picked ? " picked" : "") : "") + (acts ? " has-act" : ""),
    role: live ? "button" : null, tabindex: live ? "0" : null, "aria-disabled": live ? null : "true", "aria-label": s.title,
    title: s.cwd, "data-sid": s.id, "data-origin": s.origin || "unknown" },  // the folder only on hover
    picking ? h("label", { class: "sess-pick", onclick: (e) => e.stopPropagation() },
      h("input", { type: "checkbox", class: "sess-check", title: t("select"), "aria-label": t("select") + ": " + s.title, checked: picked, onchange: demo ? null : toggle })) : null,
    h("span", { class: "sess-icon", "aria-hidden": "true" }, icon(s.provider === "ollama" ? "monitor" : "chat", 19)),  // CON-191: a local model's chat is a monitor
    h("div", { class: "sess-body" }, ...rows), acts);
  if (live && !demo) {
    const go = () => { if (el.dataset.held) { delete el.dataset.held; return; } if (!compact && S.selMode && !s.api_open) toggle(); else { S.from = "sessions"; openSession(s); } };
    el.onclick = go;
    el.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); go(); } };
    if (!compact && !s.api_open) holdToSelect(el, s);
  }
  return el;
}
/** CON-126: the threads of a main session, from the same list. */
const threadsOf = (s) => (S.sessions || []).filter((x) => x.thread_of === s.id);
/** A session the lists show: never a thread (CON-125). */
const notThread = (s) => !s.thread_of;
/** CON-181: the Chat tab is for general chats: a project's main session and its threads live only in the Projects tab. */
const inChatList = (s) => notThread(s) && !s.main;
/** CON-181: a new general chat, in the console's own chats folder, tied to no project. */
const generalStart = () => ({ id: null, cwd: S.st?.chats_dir || "", project: null, title: t("newChat") });
function newChat() { S.from = "sessions"; openSession(generalStart()); }
/** CON-126: live on the home: the session or one of its threads is active or waiting. */
const liveWithThreads = (s) => [s, ...threadsOf(s)].some((x) => x.active || x.waiting);
const waitingWithThreads = (s) => [s, ...threadsOf(s)].some((x) => x.waiting);
/** CON-126: the Threads icon button of a session card, the number of its threads on its corner. */
function threadsButton(s, ths, demo) {
  const label = t("threads") + " (" + L.num(ths.length) + ")";
  const b = iconButton("threads", label, (e) => { e.stopPropagation(); if (!demo) threadsSheet(s, ths); }, "threads-btn");
  b.append(h("b", { class: "threads-n", "aria-hidden": "true" }, L.num(ths.length)));
  return b;
}
/** CON-126: the sheet of a session's threads: its name, one row per thread with its state; a tap opens the thread. */
function threadsSheet(s, ths) {
  const d = h("dialog", { class: "modal threads-sheet", "aria-labelledby": "threads-sheet-title" },
    h("div", { class: "pop-head" }, h("h2", { id: "threads-sheet-title", class: "card-title", dir: "auto" }, t("threads") + " · " + s.title),
      iconButton("x", t("close"), () => d.close())),
    h("div", { class: "acct-menu" }, ...ths.map((x) => button({ class: "selection-row thread-row", "data-sid": x.id, onclick: () => { d.close(); openSession(x); } },
      h("span", { class: "acct-label", dir: "auto" }, x.thread_title || x.title), sessState(x),
      x.prs?.length ? h("span", { class: "thread-prs" }, ...x.prs.map((p) => prPill(p, "badge"))) : null))));  // CON-222
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });  // a tap outside closes it
  document.body.append(d); d.showModal();
  return d;
}
/** CON-39: a long press (half a second, no move) turns select mode on and ticks the card; the click after it is not a tap. */
function holdToSelect(el, s) {
  let timer = 0, x = 0, y = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  el.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button, input")) return;
    x = e.clientX; y = e.clientY; stop();
    timer = setTimeout(() => { timer = 0; el.dataset.held = "1"; S.selMode = true; S.sel.add(s.id); renderSessions(); }, 500);
  });
  el.addEventListener("pointermove", (e) => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(type, stop);
  el.addEventListener("contextmenu", (e) => { if (S.selMode || el.dataset.held) e.preventDefault(); });
}
function setSelMode(on) {
  S.selMode = on; if (!on) S.sel = new Set();
  const b = $("#btn-select"); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  renderSessions();
}
$("#btn-select").onclick = () => setSelMode(!S.selMode);
$("#btn-new").onclick = () => newChat();  // CON-191: New chat at the bottom of the column, over a line
async function act(e, fn) { e.stopPropagation(); try { await fn(); } catch (err) { toast(err.message, "error"); } }
/** CON-93, CON-126: a chat that works now, waits, or has an open PR. */
const sessLive = (s) => liveWithThreads(s) || (s.prs || []).some((p) => !["merged", "closed"].includes(p.state));
/** CON-165: the chat list's filters, as the prototype: All (not archived), Active, Pinned, Archived; kept in this browser. */
const SESS_FILTERS = { all: (s) => !s.archived, active: (s) => !s.archived && sessLive(s), pinned: (s) => !s.archived && s.pinned, archived: (s) => s.archived };
function sessFilter() {
  const cur = SESS_FILTERS[store.get("sessFilter", "all")] ? store.get("sessFilter", "all") : "all";
  segments($("#sess-filters"), [["all", t("fAll")], ["active", t("fActive")], ["pinned", t("fPinned")], ["archived", t("fArchived"), "btn-archived"]], cur,
    (id) => { store.set("sessFilter", id); S.sel = new Set(); renderSessions(); });
  return SESS_FILTERS[cur];
}
function renderSessions() {
  const q = $("#search").value.trim().toLowerCase(), hidden = store.get("showOutside", true), keep = sessFilter();
  const src = sourceFilter();  // CON-156: the app picked beside Search
  const list = S.sessions.filter(inChatList).filter((s) => (s.allowed || hidden) && keep(s) && (!src || (s.source || "other") === src) && (!q || (s.title + " " + s.cwd + " " + (s.project || "") + " " + s.last).toLowerCase().includes(q)));
  const ok = list.filter((s) => s.allowed);
  // CON-191: one list under one label, as the approved design: pinned first (CON-156), then the ones waiting for you, then
  // the live ones (CON-93, CON-126), then the rest in the server's order; the app filter beside Search picks an app
  const pinned = ok.filter((s) => s.pinned && !s.archived), live = ok.filter((s) => !pinned.includes(s) && !s.archived && sessLive(s));
  const order = [...pinned, ...live.filter(waitingWithThreads), ...live.filter((s) => !waitingWithThreads(s)), ...ok.filter((s) => !pinned.includes(s) && !live.includes(s))];
  const label = (text) => h("div", { class: "list-label", dir: "auto" }, text);
  const off = list.filter((s) => !s.allowed), out = [];
  const general = order.filter(s => !s.api), apps = new Map();
  for (const s of order.filter(s => s.api)) {
    const key = s.api_name || (s.source?.startsWith("app:") ? sourceName(s.source) : "");
    if (!apps.has(key)) apps.set(key, []);
    apps.get(key).push(sessCard(s));
  }
  if (general.length) out.push(label(t("generalChats")), ...general.map((s) => sessCard(s)));
  for (const [name, cards] of apps) out.push(...foldSection("gateway:" + name, name || t("gatewayTitle"), cards, renderSessions));
  if (off.length) out.push(label(t("outOfAccess")), ...off.map((s) => sessCard(s)));
  const none = S.sessions.some(inChatList) ? "noSessionsHere" : "noSessions";
  $("#sessions").replaceChildren(...(out.length ? out : [h("div", { class: "empty" }, t(none))]));
  const selectable = new Set(order.filter(s => !s.api_open).map(s => s.id));
  S.shown = out.map(el => el.dataset.sid).filter(id => selectable.has(id));
  selBar();
}
/** CON-156: the source filter beside Search: All apps, then each app that made a session; kept in this browser. */
function sourceFilter() {
  const sel = $("#source-filter"), kept = store.get("sessSource", "");
  const apps = [...new Set((S.sessions || []).filter(inChatList).map((s) => s.source || "other"))]
    .sort((a, b) => (a === "other") - (b === "other") || sourceName(a).localeCompare(sourceName(b)));
  const pick = apps.includes(kept) ? kept : "";
  sel.replaceChildren(h("option", { value: "" }, t("allApps")), ...apps.map((k) => h("option", { value: k }, sourceName(k))));
  sel.value = pick; sel.hidden = apps.length < 2 && !pick;
  return pick;
}
$("#source-filter").onchange = (e) => { store.set("sessSource", e.target.value); renderSessions(); };
/* ---- select many (CON-36): the bar shows while anything is selected; Delete asks once for all (archived ones only, CON-111) ---- */
function selBar() {
  S.sel = new Set([...S.sel].filter((id) => S.sessions.some((s) => s.id === id && !s.api_open)));  // gone ones drop out
  const bar = $("#sel-bar"), n = S.sel.size, shown = S.shown || [];
  bar.hidden = !S.selMode;
  if (!S.selMode) return;
  // CON-111: Archive takes the picked ones not archived yet; Delete only the archived ones (never an open-list session)
  const picked = S.sessions.filter((s) => S.sel.has(s.id)), toArchive = picked.filter((s) => !s.archived).length, toDelete = picked.filter((s) => s.archived).length;
  const all = h("input", { type: "checkbox", id: "sel-all", checked: shown.length > 0 && shown.every((id) => S.sel.has(id)), "aria-label": t("selectAll"),
    onchange: (e) => { S.sel = new Set(e.target.checked ? shown : []); renderSessions(); } });
  bar.replaceChildren(h("label", { class: "sel-all" }, all, h("span", {}, t("selectAll"))), h("span", { class: "sel-count", role: "status" }, t("selectedN", { n: L.num(n) })),
    h("span", { class: "sel-acts" },
      button({ type: "button", class: "small", id: "sel-archive", disabled: toArchive === 0, onclick: () => bulk("archive") }, t("archive")),
      button({ type: "button", class: "small danger", id: "sel-delete", disabled: toDelete === 0, title: toDelete ? null : t("archiveFirst"), onclick: () => bulk("remove") }, t("delete")),
      button({ type: "button", class: "small", onclick: () => setSelMode(false) }, t("cancel"))));
}
async function bulk(action) {
  const sids = S.sessions.filter((s) => S.sel.has(s.id) && s.archived === (action === "remove")).map((s) => s.id);  // CON-111
  if (!sids.length) return;
  if (action === "remove" && !await ask(t("deleteManyAsk", { n: L.num(sids.length) }), t("delete"), true)) return;
  try {
    const r = await api("/api/sessions/bulk", { sids, action });
    S.sel = new Set(); S.selMode = false; $("#btn-select").classList.remove("on");
    if (r.failed.length) toast(t("bulkFailed", { n: L.num(r.failed.length), why: r.failed[0].why }), "error");
    else toast(t(action === "remove" ? "deletedMany" : "archivedMany", { n: L.num(r.done) }));
  } catch (e) { toast(e.message, "error"); }
  loadSessions();
}
setInterval(() => { if (listOn("sessions") && !document.hidden) loadSessions(); }, 15000);  // active state changes
$("#search").oninput = renderSessions;

/* ---- CON-154: the Projects tab: each project as one row (its icon, its name, its active threads); a tap opens the
   project's main session (CON-152), or a new one in it; New project opens Settings › Projects ---- */
const PROJ_FILTERS = { all: (p) => !p.archived, pinned: (p) => !p.archived && p.pinned, archived: (p) => p.archived };
/** CON-165: pin, archive or restore a project: only how this list shows it; its folders and chats stay. */
async function setProject(name, change, done) {
  const list = (S.st?.projects || []).map((p) => (p.name === name ? { ...p, ...change } : p));
  try { S.st = { ...S.st, ...await api("/api/settings", { projects: list }) }; toast(t(done)); }
  catch (e) { toast(e.message, "error"); }
  renderProjects();
  if (typeof renderFolders === "function" && $("#card-folders")?.childElementCount) renderFolders();
}
function renderProjects() {
  const q = $("#project-search").value.trim().toLowerCase(), ss = S.sessions || [];
  const cur = PROJ_FILTERS[store.get("projFilter", "all")] ? store.get("projFilter", "all") : "all";
  segments($("#project-filters"), [["all", t("fAll")], ["pinned", t("fPinned")], ["archived", t("fArchived")]], cur,
    (id) => { store.set("projFilter", id); renderProjects(); });
  const row = (p) => {
    const n = ss.filter((s) => s.thread_of && s.project === p.name && !s.archived && (s.active || s.waiting || s.busy)).length;
    // CON-158: the project's own settings open from its gear, never from the app's Settings tab
    const open = desk() && S.view === "chat" && !!(S.sid || S.cwd) && S.project === p.name;  // CON-162: the project open beside
    // CON-165: Pin inside the row (the accent while pinned); an archived project has Restore in its place
    const pin = p.archived
      ? iconButton("unarchive", t("restoreProject") + ": " + p.name, () => setProject(p.name, { archived: false }, "projectRestored"), "project-act")
      : iconButton("pin", t(p.pinned ? "unpinProject" : "pinProject") + ": " + p.name, () => setProject(p.name, { pinned: !p.pinned }, p.pinned ? "projectUnpinned" : "projectPinned"), "project-act pin" + (p.pinned ? " on" : ""));
    if (!p.archived) pin.setAttribute("aria-pressed", String(!!p.pinned));
    return h("div", { class: "project-item" + (p.archived ? " arch" : "") }, button({ type: "button", class: "project-row", "data-project": p.name, ...(open ? { "aria-current": "true" } : {}),
      onclick: () => { store.set("home.project", p.name); S.from = "projects"; openProject(p.name); } },
      projectIcon(p.name, 20),
      h("span", { class: "project-copy" }, h("strong", {}, h("bdi", {}, p.name)),  // beside its icon in both languages
        // as the prototype: the active threads, else the project's goal, else "No active threads"
        h("small", { dir: "auto" }, n ? (n === 1 ? t("oneActiveThread") : t("activeThreads", { n: L.num(n) })) : (p.goal || "").split("\n")[0].trim() || t("projectIdle"))),
      h("span", { class: "project-chevron" }, icon("next", 16))),
      pin,
      iconButton("cog", t("projectSettings") + ": " + p.name, (e) => { e.stopPropagation(); openProjectSettings(p.name); }, "project-gear"));  // CON-168
  };
  const all = (S.st?.projects || []).filter(PROJ_FILTERS[cur]).filter((p) => !q || p.name.toLowerCase().includes(q));
  const pinned = cur === "all" ? all.filter((p) => p.pinned) : [], rest = all.filter((p) => !pinned.includes(p));
  const label = (text) => h("div", { class: "list-label" }, text);
  const out = [...(pinned.length ? [label(t("fPinned")), ...pinned.map(row)] : []),
    ...(rest.length ? [label(cur === "archived" ? t("archivedProjects") : cur === "pinned" ? t("fPinned") : pinned.length ? t("allProjects") : t("projects")), ...rest.map(row)] : [])];
  const none = (S.st?.projects || []).length ? "noProjectsHere" : "noProjects";
  $("#projects").replaceChildren(...(out.length ? out : [h("div", { class: "empty" }, t(none))]));
}
$("#btn-new-project").onclick = () => openNewProject();  // CON-190: the New project dialog, fixed under the list
$("#project-search").oninput = renderProjects;
