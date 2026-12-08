/* The Sessions tab: every Claude session of the allowed folders: those waiting for an answer first, then the
   active ones, then the rest. Inside a section the order is the server's (newest created first): opening a session
   never moves it. */
"use strict";
async function loadSessions() {
  try { S.sessions = await api("/api/sessions"); } catch (e) { toast(e.message, "error"); return; }
  renderSessions();
}
/** CON-88: the session's Claude account as a small badge, the name; its label (often the email) on hover. A session whose
 * last answer came from a local model shows that model instead, in blue. */
function acctBadge(s) {
  if (s.local) return h("span", { class: "badge sess-acct local", dir: "ltr", title: t("localModel") + ": " + s.local },
    icon("monitor", 12), h("span", { class: "proj-name" }, s.local));
  const name = s.account || S.st?.default_account || "pc";
  return h("span", { class: "badge sess-acct", dir: "auto", title: t("sessionAccount") + ": " + acctLabel(name) },
    icon(name === "pc" ? "monitor" : "user", 12), h("span", { class: "proj-name" }, name === "pc" ? t("thisPc") : name));
}
/** A session's card. compact: the home's list (no actions). */
function sessCard(s, compact = false) {
  const meta = h("div", { class: "sess-meta" }, h("span", {}, L.ago(s.last_activity)),
    s.waiting ? h("span", { class: "wait" }, "⏳ " + t("waitingAnswer")) : null,
    s.limited && limitNote(s.limited_until ?? null) ? h("span", { class: "limited" }, "● " + limitNote(s.limited_until ?? null))  // CON-98: red, with the reset
      : s.active ? h("span", { class: "live" }, "● " + t("active_" + s.active)) : null,
    s.archived ? h("span", {}, t("archived")) : null,
    ...(s.prs || []).map((p) => prPill(p)),  // CON-93
    s.project ? projectLabel(s.project, 14) : null,
    s.allowed ? acctBadge(s) : null,
    s.allowed ? null : h("span", {}, "🔒 " + t("outsideFolders")),
    compact ? null : h("span", { dir: "ltr" }, s.id.slice(0, 8)));
  const acts = compact || !s.allowed ? null : h("div", { class: "sess-acts" },
    iconButton(s.archived ? "unarchive" : "archive", t(s.archived ? "unarchive" : "archive"), (e) => act(e, async () => {
      await api("/api/sessions/archive", { sid: s.id, archived: !s.archived });
      s.archived = !s.archived; toast(t(s.archived ? "archivedDone" : "unarchivedDone")); renderSessions();
    })),
    iconButton("trash", t("delete"), (e) => act(e, async () => {
      if (!await ask(t("deleteAsk", { title: s.title }), t("delete"), true)) return;
      await api("/api/sessions/remove", { sid: s.id });
      S.sessions = S.sessions.filter((x) => x.id !== s.id); toast(t("deleted")); renderSessions();
    }), "danger"));
  const toggle = () => { if (S.sel.has(s.id)) S.sel.delete(s.id); else S.sel.add(s.id); renderSessions(); };
  const el = h("div", { class: "card sess" + (s.allowed ? "" : " off") + (s.archived ? " arch" : "") + (s.active ? " on" : "") + (s.waiting ? " wait" : "") + (S.selMode && s.allowed ? " picking" + (S.sel.has(s.id) ? " picked" : "") : ""),
    role: s.allowed ? "button" : null, tabindex: s.allowed ? "0" : null, title: s.cwd, "data-sid": s.id },  // the folder only on hover
    compact || !s.allowed || !S.selMode ? null : h("label", { class: "sess-pick", onclick: (e) => e.stopPropagation() },
      h("input", { type: "checkbox", class: "sess-check", title: t("select"), "aria-label": t("select"), checked: S.sel.has(s.id), onchange: toggle })),
    h("div", { class: "sess-body" }, h("div", { class: "sess-title", dir: "auto" }, s.title), meta), S.selMode ? null : acts);
  if (s.allowed) {
    const go = () => { if (el.dataset.held) { delete el.dataset.held; return; } if (!compact && S.selMode) toggle(); else openSession(s); };
    el.onclick = go;
    el.onkeydown = (e) => { if (e.key === "Enter" && e.target === el) go(); };
    if (!compact) holdToSelect(el, s);
  }
  return el;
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
async function act(e, fn) { e.stopPropagation(); try { await fn(); } catch (err) { toast(err.message, "error"); } }
function renderSessions() {
  const q = $("#search").value.trim().toLowerCase(), hidden = store.get("showOutside", true), arch = S.showArchived;
  const list = S.sessions.filter((s) => (s.allowed || hidden) && (!s.archived || arch) && (!q || (s.title + " " + s.cwd + " " + (s.project || "") + " " + s.last).toLowerCase().includes(q)));
  const ok = list.filter((s) => s.allowed), out = [];
  const live = ok.filter((s) => !s.archived && (s.active || s.waiting || (s.prs || []).some((p) => !["merged", "closed"].includes(p.state))));  // CON-93
  for (const [title, items] of [[t("waitingSessions"), live.filter((s) => s.waiting)], [t("activeSessions"), live.filter((s) => !s.waiting)],
    [t("otherSessions"), ok.filter((s) => !live.includes(s))], [t("outOfAccess"), list.filter((s) => !s.allowed)]]) {
    if (!items.length) continue;
    out.push(h("div", { class: "list-title" }, `${title} (${L.num(items.length)})`), ...items.map((s) => sessCard(s)));
  }
  $("#sessions").replaceChildren(...(out.length ? out : [h("div", { class: "empty" }, t("noSessions"))]));
  S.shown = ok.map((s) => s.id); selBar();
}
/* ---- select many (CON-36): the bar shows while anything is selected; Delete asks once for all ---- */
function selBar() {
  S.sel = new Set([...S.sel].filter((id) => S.sessions.some((s) => s.id === id)));  // gone ones drop out
  const bar = $("#sel-bar"), n = S.sel.size, shown = S.shown || [];
  bar.hidden = !S.selMode;
  if (!S.selMode) return;
  const picked = S.sessions.filter((s) => S.sel.has(s.id)), allArchived = n > 0 && picked.every((s) => s.archived);
  const all = h("input", { type: "checkbox", id: "sel-all", checked: shown.length > 0 && shown.every((id) => S.sel.has(id)), "aria-label": t("selectAll"),
    onchange: (e) => { S.sel = new Set(e.target.checked ? shown : []); renderSessions(); } });
  bar.replaceChildren(h("label", { class: "sel-all" }, all, h("span", {}, t("selectAll"))), h("span", { class: "sel-count", role: "status" }, t("selectedN", { n: L.num(n) })),
    h("span", { class: "sel-acts" },
      button({ type: "button", class: "small", id: "sel-archive", disabled: n === 0, onclick: () => bulk(allArchived ? "unarchive" : "archive") }, t(allArchived ? "unarchive" : "archive")),
      button({ type: "button", class: "small danger", id: "sel-delete", disabled: n === 0, onclick: () => bulk("remove") }, t("delete")),
      button({ type: "button", class: "small", onclick: () => setSelMode(false) }, t("cancel"))));
}
async function bulk(action) {
  const sids = [...S.sel];
  if (action === "remove" && !await ask(t("deleteManyAsk", { n: L.num(sids.length) }), t("delete"), true)) return;
  try {
    const r = await api("/api/sessions/bulk", { sids, action });
    S.sel = new Set(); S.selMode = false; $("#btn-select").classList.remove("on");
    if (r.failed.length) toast(t("bulkFailed", { n: L.num(r.failed.length), why: r.failed[0].why }), "error");
    else toast(t(action === "remove" ? "deletedMany" : action === "archive" ? "archivedMany" : "unarchivedMany", { n: L.num(r.done) }));
  } catch (e) { toast(e.message, "error"); }
  loadSessions();
}
setInterval(() => { if (S.view === "sessions" && !document.hidden) loadSessions(); }, 15000);  // active state changes
$("#search").oninput = renderSessions;
/* the archive button: archived sessions shown too while it is on */
$("#btn-archived").onclick = () => {
  S.showArchived = !S.showArchived;
  $("#btn-archived").classList.toggle("on", S.showArchived); $("#btn-archived").setAttribute("aria-pressed", S.showArchived);
  renderSessions();
};
$("#btn-new").onclick = () => {
  const box = $("#new-box"), btn = $("#btn-new"); box.hidden = !box.hidden;
  btn.classList.toggle("on", !box.hidden); btn.setAttribute("aria-pressed", !box.hidden);
  if (box.hidden) return;
  const ps = S.st?.projects || [];
  box.replaceChildren(...(ps.length ? ps.map((p) => button({ type: "button", class: "chip", dir: "auto", title: p.folders.join("\n"),
    onclick: () => { store.set("home.project", p.name); box.hidden = true; btn.classList.remove("on"); openSession(projectStart(p.name)); } }, projectLabel(p.name)))
    : [h("small", { class: "note" }, t("noFolders"))]));
};
