/* The Sessions tab: every Claude Code session of the allowed folders: those waiting for an answer first, then the
   active ones, then the rest. Inside a section the order is the server's (newest created first): opening a session
   never moves it. */
"use strict";
async function loadSessions() {
  try { S.sessions = await api("/api/sessions"); } catch (e) { toast(e.message, "error"); return; }
  renderSessions();
}
/** A session's card. compact: the home's list (no actions). */
function sessCard(s, compact = false) {
  const meta = h("div", { class: "sess-meta" }, h("span", {}, L.ago(s.last_activity)),
    s.waiting ? h("span", { class: "wait" }, "⏳ " + t("waitingAnswer")) : null,
    s.active ? h("span", { class: "live" }, "● " + t("active_" + s.active)) : null,
    s.archived ? h("span", {}, t("archived")) : null,
    s.project ? h("span", { dir: "auto" }, "📁 " + s.project) : null,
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
  const el = h("div", { class: "card sess" + (s.allowed ? "" : " off") + (s.archived ? " arch" : "") + (s.active ? " on" : "") + (s.waiting ? " wait" : ""),
    role: s.allowed ? "button" : null, tabindex: s.allowed ? "0" : null, title: s.cwd, "data-sid": s.id },  // the folder only on hover
    compact || !s.allowed ? null : h("input", { type: "checkbox", class: "sess-check", title: t("select"), "aria-label": t("select"), checked: S.sel.has(s.id),
      onclick: (e) => e.stopPropagation(), onchange: (e) => { if (e.target.checked) S.sel.add(s.id); else S.sel.delete(s.id); selBar(); } }),
    h("div", { class: "sess-body" }, h("div", { class: "sess-title", dir: "auto" }, s.title), meta), acts);
  if (s.allowed) {
    el.onclick = () => openSession(s);
    el.onkeydown = (e) => { if (e.key === "Enter" && e.target === el) openSession(s); };
  }
  return el;
}
async function act(e, fn) { e.stopPropagation(); try { await fn(); } catch (err) { toast(err.message, "error"); } }
function renderSessions() {
  const q = $("#search").value.trim().toLowerCase(), hidden = store.get("showOutside", true), arch = S.showArchived;
  const list = S.sessions.filter((s) => (s.allowed || hidden) && (!s.archived || arch) && (!q || (s.title + " " + s.cwd + " " + (s.project || "") + " " + s.last).toLowerCase().includes(q)));
  const ok = list.filter((s) => s.allowed), out = [];
  const live = ok.filter((s) => !s.archived && (s.active || s.waiting));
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
  bar.hidden = n === 0;
  if (!n) return;
  const picked = S.sessions.filter((s) => S.sel.has(s.id)), allArchived = picked.every((s) => s.archived);
  const all = h("input", { type: "checkbox", id: "sel-all", checked: shown.length > 0 && shown.every((id) => S.sel.has(id)), "aria-label": t("selectAll"),
    onchange: (e) => { S.sel = new Set(e.target.checked ? shown : []); renderSessions(); } });
  bar.replaceChildren(h("label", { class: "sel-all" }, all, h("span", {}, t("selectAll"))), h("span", { class: "sel-count", role: "status" }, t("selectedN", { n: L.num(n) })),
    h("span", { class: "sel-acts" },
      h("button", { type: "button", class: "small", id: "sel-archive", onclick: () => bulk(allArchived ? "unarchive" : "archive") }, t(allArchived ? "unarchive" : "archive")),
      h("button", { type: "button", class: "small danger", id: "sel-delete", onclick: () => bulk("remove") }, t("delete")),
      h("button", { type: "button", class: "small", onclick: () => { S.sel = new Set(); renderSessions(); } }, t("cancel"))));
}
async function bulk(action) {
  const sids = [...S.sel];
  if (action === "remove" && !await ask(t("deleteManyAsk", { n: L.num(sids.length) }), t("delete"), true)) return;
  try {
    const r = await api("/api/sessions/bulk", { sids, action });
    S.sel = new Set();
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
  box.replaceChildren(...(ps.length ? ps.map((p) => h("button", { type: "button", class: "chip", dir: "auto", title: p.folders.join("\n"),
    onclick: () => { store.set("home.project", p.name); box.hidden = true; btn.classList.remove("on"); openSession(projectStart(p.name)); } }, p.name))
    : [h("small", { class: "note" }, t("noFolders"))]));
};
