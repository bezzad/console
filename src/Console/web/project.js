/* ---- CON-168: a project's own settings, from its gear (the Projects list or the chat header), as the approved design:
   one dialog with General, Memory, Folders, Plugins (CON-520) and Usage at the start side, the page beside them and Save at the bottom.
   Nothing here is a sample: name, icon, colour, folders, goal, instructions, models and auto-continue are the project's
   own (POST /api/settings, a new name through /api/projects/rename); its rules are the console's memory (CON-33); its
   usage is read from the transcripts (/api/projects/usage). ---- */
"use strict";
const PS_TABS = [["general", "cog", "general"], ["memory", "database", "memory"], ["sources", "folder", "psFolders"], ["plugins", "box", "plugins"], ["usage", "chart", "psUsage"]];
let ps = null;  // {name, tab, draft, dirty, status, error, leave, mem, usage, adding, note, el}

/** Open the settings of the project `name` on its tab. */
function openProjectSettings(name, tab = "general") {
  const p = (S.st?.projects || []).find((x) => x.name === name);
  if (!p) return;
  closeSessionPanels?.();
  const look = projectLook(name);
  const draft = { ...p, folders: [...p.folders], icon: look.icon, color: look.color, goal: p.goal || "", instructions: p.instructions || "",
    auto_resume: p.auto_resume !== false };
  const el = h("dialog", { class: "modal ps-dialog", "aria-labelledby": "ps-title" });
  ps = { name, tab, draft, dirty: false, status: "", error: "", leave: null, mem: null, usage: null, adding: false, note: "", el };
  el.addEventListener("cancel", (e) => { e.preventDefault(); psClose(); });
  el.addEventListener("close", () => { el.remove(); if (ps?.el === el) ps = null; });
  document.body.append(el);
  psDraw();
  el.showModal();
  psLoad();
  loadPlugins();  // CON-520: a job that runs since the dialog was last open shows again
}

async function psLoad() {
  const me = ps; if (!me) return;
  const came = (tab) => { if (ps === me && me.tab === tab) psDraw(true); };  // only the page that shows it: another may be typed in
  try { me.mem = await api("/api/memory"); } catch { me.mem = { items: [] }; }
  came("memory");
  try { me.usage = await api("/api/projects/usage?project=" + encodeURIComponent(me.name)); } catch (e) { me.usage = { error: e.message }; }
  came("usage");
}

const psNum = (n) => L.num(Number(n || 0));
const psDate = (d) => { const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString(L.lang === "fa" ? "fa-IR" : "en-GB", { dateStyle: "medium" }); };
const psMark = () => { ps.dirty = true; ps.status = ""; ps.error = ""; psFoot(); };
function psField(id, label, max, help, rows) {
  const area = h("textarea", { class: "ps-textarea", id: "ps-" + id, maxlength: max, rows, dir: "auto" });
  area.value = ps.draft[id];
  const count = h("div", { class: "ps-counter", "aria-live": "off" }, `${psNum(area.value.length)} / ${psNum(max)}`);
  area.oninput = () => { ps.draft[id] = area.value; count.textContent = `${psNum(area.value.length)} / ${psNum(max)}`; psMark(); };
  return h("div", { class: "ps-field" }, h("label", { class: "ps-label", for: "ps-" + id }, label), help && h("p", { class: "ps-help" }, help), area, count);
}
function psGeneral() {
  const d = ps.draft;
  const name = h("input", { id: "ps-name", class: "ps-input", maxlength: 60, required: true, dir: "auto" });
  name.value = d.name;
  name.oninput = () => { d.name = name.value; psMark(); };
  const tile = h("span", { class: "proj-icon ps-tile pc-" + d.color }, icon(d.icon, 20));
  const pick = (k, v) => { d[k] = v; psMark(); psDraw(true); };
  const look = h("details", { class: "ps-identity-options", open: ps.lookOpen || false, ontoggle: (e) => { ps.lookOpen = e.target.open; } },
    h("summary", {}, t("psChangeLook")),
    h("div", { class: "ps-icon-options", role: "group", "aria-label": t("projectIcon") }, ...PROJECT_ICONS.map((i) =>
      button({ class: "icon-btn ps-icon-choice", title: i, "aria-label": i, "aria-pressed": String(d.icon === i), onclick: () => pick("icon", i) }, icon(i, 18)))),
    h("div", { class: "ps-color-options", role: "group", "aria-label": t("projectColor") }, ...PROJECT_COLORS.map((c) =>
      button({ class: "ps-color-choice pc-" + c, title: t("color_" + c), "aria-label": t("color_" + c), "aria-pressed": String(d.color === c), onclick: () => pick("color", c) },
        d.color === c ? icon("check", 14) : null))));
  const auto = h("input", { type: "checkbox", role: "switch", class: "switch", id: "ps-auto", onchange: (e) => { d.auto_resume = e.target.checked; psMark(); } });
  auto.checked = d.auto_resume;
  return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("general")),
    h("section", { class: "ps-section" },
      h("div", { class: "ps-identity-row" }, h("label", { class: "ps-label", for: "ps-name" }, t("psNameIcon")), h("div", { class: "ps-name-control" }, tile, name)),
      look),
    h("section", { class: "ps-section ps-source-shortcut" },
      h("div", {}, h("h4", {}, t("psFolders")), h("p", { class: "ps-help" }, t("psFolderCount", { n: psNum(d.folders.length) }))),
      button({ class: "small", onclick: () => psTab("sources") }, icon("folder", 16), t("psManage"))),
    h("section", { class: "ps-section" }, psField("instructions", t("psInstructions"), 16000, t("psInstructionsNote"), 6)),
    h("section", { class: "ps-section ps-rows" },
      h("label", { class: "ps-toggle-row", for: "ps-auto" }, h("div", {}, h("strong", {}, t("psAutoResume")), h("p", { class: "ps-help" }, t("psAutoResumeNote"))), auto),
      h("div", { class: "ps-action-row" },
        h("span", {}, h("strong", {}, t(d.archived ? "psArchived" : "archiveProject")), h("p", { class: "ps-help" }, t("psArchiveNote"))),
        button({ class: "small", onclick: psArchive }, icon(d.archived ? "unarchive" : "archive", 16), t(d.archived ? "psRestore" : "psArchive"))),
      h("div", { class: "ps-action-row ps-danger-row" },
        h("span", {}, h("strong", {}, t("psDelete")), h("p", { class: "ps-help" }, t("psDeleteNote"))),
        button({ class: "small danger", onclick: psDelete }, icon("trash", 16), t("delete")))));
}
/** A rule of the memory as a row: its text, the day it was added; it opens Settings › Memory. */
function psRule(r) {
  return button({ class: "ps-memory-file", onclick: () => { psLeave(() => { location.hash = "settings/memory"; }); } },
    h("span", { class: "ps-file-name" }, icon("book", 17), h("bdi", { dir: "auto" }, r.text)),
    h("span", { class: "ps-file-updated" }, h("span", {}, r.added ? `${t("psAdded")}: ${psDate(r.added)}` : "")),
    icon("next", 15));
}
function psMemory() {
  const items = ps.mem?.items || [], mine = items.filter((r) => r.project === ps.name), all = items.filter((r) => !r.project);
  const input = h("input", { id: "ps-note", class: "ps-input", maxlength: 2000, dir: "auto", placeholder: t("psNotePlaceholder") });
  input.value = ps.note;
  const send = button({ type: "submit", class: "primary round", "aria-label": t("psSaveNote"), title: t("psSaveNote"), disabled: !ps.note.trim() }, icon("arrow-up", 18));
  input.oninput = () => { ps.note = input.value; send.disabled = !input.value.trim(); };
  const group = (title, rows, empty) => [h("h5", {}, title), ...(rows.length ? rows.map(psRule) : [h("p", { class: "ps-help ps-empty" }, empty)])];
  return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("memory")),
    h("section", { class: "ps-section" }, psField("goal", t("psGoal"), 8000, t("psGoalNote"), 4)),
    h("section", { class: "ps-section" },
      h("div", { class: "ps-section-head" }, h("h4", {}, t("psRules")), h("p", { class: "ps-help" }, t("psRulesNote"))),
      h("div", { class: "ps-memory-summary" }, h("span", {}, icon("database", 16), h("bdi", {}, ps.mem ? `${psNum(ps.mem.used)} / ${psNum(ps.mem.max)}` : "…")),
        h("span", { class: "ps-help" }, t("psSharedEngines"))),
      h("div", { class: "ps-memory-files" }, ...group(t("psThisProject"), mine, t("psNoRules")), ...group(t("allProjects"), all, t("psNoRules"))),
      h("p", { class: "ps-help ps-memory-policy" }, t("psMemoryPolicy"))),
    h("form", { class: "ps-note-form", onsubmit: psAddNote }, h("label", { class: "sr-only", for: "ps-note" }, t("psNotePlaceholder")), input, send));
}
function psSources() {
  const d = ps.draft;
  const path = h("input", { id: "ps-path", class: "ps-input", dir: "ltr", placeholder: "/home/me/Documents/sources/repo" });
  const card = (f, i) => h("div", { class: "ps-source" },
    h("div", { class: "ps-source-head" }, icon("folder", 17), h("strong", {}, t(i === 0 ? "psFirstFolder" : "psLocalFolder")),
      d.folders.length > 1 ? iconButton("x", t("remove") + ": " + f, () => { d.folders = d.folders.filter((x) => x !== f); psMark(); psDraw(true); }, "ps-source-remove") : null),
    h("code", { class: "ps-source-path", dir: "ltr" }, f),
    h("p", { class: "ps-help" }, t("psFolderNote")));
  return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("psFolders")),
    h("p", { class: "ps-help ps-lead" }, t("psFoldersNote")),
    h("div", { class: "ps-source-actions" }, button({ class: "small", onclick: () => { ps.adding = true; psDraw(true); $("#ps-path")?.focus(); } }, icon("folder", 16), t("psAddFolder"))),
    ps.adding ? h("form", { class: "ps-add-folder", onsubmit: (e) => {
      e.preventDefault(); const v = path.value.trim(); if (!v) return;
      if (!d.folders.includes(v)) d.folders.push(v);
      ps.adding = false; psMark(); psDraw(true);
    } }, h("label", { class: "sr-only", for: "ps-path" }, t("addFolder")), path, button({ type: "submit", class: "small primary" }, t("add")),
      button({ class: "small", onclick: () => { ps.adding = false; psDraw(true); } }, t("cancel"))) : null,
    h("div", { class: "ps-sources" }, ...d.folders.map(card)),
    h("div", { class: "ps-memory-summary" }, h("span", {}, icon("folder", 17)), h("p", { class: "ps-help" }, t("psFolderPolicy"))));
}
/* CON-520, CON-521: the project's plugins, each with its state here in words. The requests, jobs and ask are those of
   Settings › Plugins (/api/projects/tool); they work at once and leave the draft alone. */
function psPluginRow(id, name, mark, x, offData) {
  const busy = x.job?.state === "running", installed = x.installed !== false;
  const state = busy ? "psWorking" : x.custom ? (x.on ? "psOn" : "psOffHere") : x.on ? (installed ? "psOn" : "psOnMissing") : installed ? "psInstalledOff" : "psMissing";
  let sw = null;
  if (installed || x.on) {
    sw = h("input", { type: "checkbox", role: "switch", class: "switch", "data-key": "switch:" + id, disabled: busy,
      "aria-label": t("enableFor", { name, project: ps.name }), onchange: () => toolSwitch(sw, ps.name, id, name, offData) });
    sw.checked = !!x.on;
  }
  const install = installed ? null : x.can_install
    ? button({ class: "small primary install" + (busy ? " busy" : ""), "data-key": "install:" + id, disabled: busy, "aria-busy": busy ? "true" : null,
        onclick: () => startJob("/api/projects/tool", { project: ps.name, tool: id, on: true }) }, t(busy ? "installing" : "psInstallOn"))
    : h("small", { class: "note" }, t("unixOnly"));
  return h("article", { class: "ps-plugin", "data-plugin": id },
    h("div", { class: "ps-plugin-top" },
      h("span", { class: "plugin-mark" }, icon(mark, 20)),
      h("span", { class: "plugin-name" }, h("b", { dir: "auto" }, name), h("small", { class: "ps-plugin-state" + (x.on && installed && !busy ? " ok" : "") }, t(state))),
      h("span", { class: "ps-plugin-acts" }, install, sw && h("label", { class: "check" }, sw))),
    jobOut(x.job), ...(x.actions || []).map((a) => psIndex(a, id)));
}
/** CON-521: Reindex, how the run went and, when the console knows it, when the last index was. */
function psIndex(a, tool) {
  const state = a.job?.state, btn = actionButton(a, ps.name, tool);
  btn.dataset.key = "action:" + tool + ":" + a.id;
  return h("div", { class: "ps-plugin-index" },
    h("div", { class: "ps-plugin-said", role: "status" },
      state === "running" ? h("small", { class: "note" }, t("psIndexing")) : state === "ok" ? h("small", { class: "note" }, t("psIndexed")) : jobOut(a.job),
      a.at ? h("small", { class: "note ps-plugin-at" }, t("psIndexAt", { time: new Date(a.at * 1000).toLocaleString(L.lang === "fa" ? "fa-IR" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) })) : null),
    btn);
}
function psPlugins() {
  const data = S.plugins, pr = data?.projects?.find((x) => x.name === ps.name);
  const tools = Object.fromEntries((pr?.tools || []).map((x) => [x.id, x]));
  const pc = Object.fromEntries((data?.plugins || []).map((p) => [p.id, p]));
  const rows = !pr ? [] : [
    ...[...new Set([...PLUGIN_ORDER, ...Object.keys(tools)])].filter((id) => tools[id]).map((id) => {
      const x = tools[id], other = pc[id]?.job;  // an install from Settings › Plugins that runs now
      return psPluginRow(id, pluginName(id), PLUGIN_ICON[id] || "box", other?.state === "running" ? { ...x, job: other } : x,
        OFF_DATA[id] !== undefined ? id.replace(/-/g, "_") : "plugin");
    }),
    ...(data.custom || []).map((p) => {
      const st = pr.custom?.find((x) => x.id === p.id);
      return psPluginRow(p.id, p.name, CUSTOM_ICON[p.kind] || "box", { custom: true, on: !!st?.on, job: st?.job }, p.kind === "claude" ? "plugin" : "mcp");
    })];
  return h("div", { class: "ps-content ps-plugins-page" }, h("h3", { class: "ps-page-title" }, t("plugins")),
    h("p", { class: "ps-help ps-lead" }, t("psPluginsNote")),
    !data ? h("p", { class: "ps-help" }, t("reading")) : rows.length ? h("div", { class: "ps-plugins" }, ...rows) : h("p", { class: "ps-help" }, t("psNoPlugins")));
}
/** A job moved: draw the tab's content again, keeping the focus; the other tabs and the draft stay. */
function psPluginsDraw() {
  if (ps?.tab !== "plugins") return;
  const old = ps.el.querySelector(".ps-plugins-page"); if (!old) return;
  const key = old.contains(document.activeElement) ? document.activeElement.dataset.key : "";
  old.replaceWith(psPlugins());
  if (key) ps.el.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}
function psUsage() {
  const u = ps.usage;
  if (!u) return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("psUsage")), h("p", { class: "ps-help" }, t("reading")));
  if (u.error) return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("psUsage")), h("p", { class: "bad" }, u.error));
  const stat = (label, n) => h("div", { class: "ps-stat" }, h("span", {}, label), h("strong", {}, psNum(n)));
  return h("div", { class: "ps-content" }, h("h3", { class: "ps-page-title" }, t("psUsage")),
    h("p", { class: "ps-help" }, t("psUsageNote", { n: psNum(u.days || 90) })),
    h("div", { class: "ps-usage-grid" }, stat(t("psTotalTokens"), u.total), stat(t("sessions"), u.sessions), stat(t("threads"), u.threads)),
    u.rows?.length ? h("div", { class: "ps-table-wrap" }, h("table", { class: "ps-usage-table" },
      h("thead", {}, h("tr", {}, h("th", {}, t("psConversation")), h("th", {}, t("psTokens")))),
      h("tbody", {}, ...u.rows.map((r) => h("tr", {}, h("td", {}, h("span", { class: "ps-usage-kind" }, icon(r.thread ? "threads" : "chat", 15)), h("span", { dir: "auto" }, r.title || r.sid)),
        h("td", {}, psNum(r.tokens))))),
      h("tfoot", {}, h("tr", {}, h("th", {}, t("psTotal")), h("th", {}, psNum(u.total)))))) : h("p", { class: "ps-help" }, t("psNoUsage")));
}
function psUnsaved() {
  if (!ps.leave) return null;
  return h("div", { class: "ps-unsaved", role: "alert" }, h("strong", {}, t("psSaveAsk")), h("p", {}, t("psNotSaved")),
    h("div", { class: "ps-file-actions" },
      button({ class: "small", id: "ps-keep", onclick: () => { ps.leave = null; psDraw(); } }, t("psKeep")),
      button({ class: "small", onclick: () => { const go = ps.leave; ps.leave = null; ps.dirty = false; go(); } }, t("psDiscard")),
      button({ class: "small primary", onclick: async () => { const go = ps.leave; ps.leave = null; if (await psSave()) go(); } }, t("psSaveClose"))));
}
/** Draw the dialog; keep the body's scroll when only its content changes. */
function psDraw(keepScroll = false) {
  if (!ps) return;
  const top = keepScroll ? ps.el.querySelector(".ps-body")?.scrollTop || 0 : 0;
  const page = { general: psGeneral, memory: psMemory, sources: psSources, plugins: psPlugins, usage: psUsage }[ps.tab]();
  ps.el.replaceChildren(h("div", { class: "ps-modal" },
    h("header", { class: "ps-header" }, h("div", {}, h("h2", { class: "ps-title", id: "ps-title" }, t("projectSettings")), h("span", { class: "ps-subtitle", dir: "auto" }, ps.name)),
      iconButton("x", t("psCloseLabel"), () => psClose(), "ps-close")),
    h("nav", { class: "ps-tabs", role: "tablist", "aria-label": t("psSections"), "aria-orientation": "vertical", onkeydown: psTabKey },
      ...PS_TABS.map(([id, ic, label]) => button({ class: "ps-tab", role: "tab", id: "ps-tab-" + id, "aria-controls": "ps-panel", "aria-selected": String(ps.tab === id),
        tabindex: ps.tab === id ? "0" : "-1", "data-tab": id, onclick: () => psTab(id) }, icon(ic, 19), t(label)))),
    h("section", { class: "ps-body", id: "ps-panel", role: "tabpanel", "aria-labelledby": "ps-tab-" + ps.tab, tabindex: "0" }, psUnsaved(), page),
    h("footer", { class: "ps-footer" }, h("div", {}, h("p", { class: "ps-status", role: "status" })),
      button({ class: "primary ps-save", onclick: async () => { if (await psSave()) psDraw(true); } }, t("psSaveChanges")))));
  if (keepScroll) ps.el.querySelector(".ps-body").scrollTop = top;
  psFoot();
  ps.el.querySelector('.ps-tab[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });  // five tabs on a narrow phone
  if (ps.leave) ps.el.querySelector("#ps-keep")?.focus();
}
function psFoot() {
  const s = ps?.el.querySelector(".ps-status"); if (!s) return;
  s.textContent = ps.error || (ps.dirty ? t("psUnsaved") : ps.status || t("psAllSaved"));
  s.classList.toggle("is-error", !!ps.error);
}
function psTab(id) { ps.tab = id; ps.adding = false; psDraw(); ps.el.querySelector(`#ps-tab-${id}`)?.focus(); if (id === "plugins") loadPlugins(); }
function psTabKey(e) {
  const i = PS_TABS.findIndex(([id]) => id === ps.tab), n = PS_TABS.length;
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (e.key === "Home" || e.key === "End") { e.preventDefault(); psTab(PS_TABS[e.key === "Home" ? 0 : n - 1][0]); return; }
  if (!step) return;
  e.preventDefault();
  const back = L.lang === "fa" && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? -step : step;
  psTab(PS_TABS[(i + back + n) % n][0]);
}
/** Leave with unsaved changes: the dialog asks first (Keep editing, Discard, Save). */
function psLeave(go) {
  if (!ps) return;
  const done = () => { const el = ps.el; ps = null; el.close(); go?.(); };
  if (!ps.dirty) { done(); return; }
  ps.leave = done; psDraw();
}
const psClose = () => { if (ps?.leave) { ps.leave = null; psDraw(); return; } psLeave(); };

/** Save the draft: a new name first (it renames the project everywhere), then the project's settings. */
async function psSave(extra = {}) {
  const d = { ...ps.draft, ...extra }, me = ps, from = me.name, to = d.name.trim();
  if (!to) { me.error = t("psNeedName"); psFoot(); return false; }
  if (!d.folders.length) { me.error = t("noFolders"); psFoot(); return false; }
  try {
    if (to !== from) {
      await api("/api/projects/rename", { from, to });
      me.name = to;
    }
    const list = (S.st.projects || []).map((p) => p.name === from || p.name === to ? {
      name: to, folders: d.folders, icon: d.icon, color: d.color, pinned: !!p.pinned, archived: !!d.archived,
      goal: d.goal, instructions: d.instructions, auto_resume: d.auto_resume } : p);
    S.st = { ...S.st, ...await api("/api/settings", { projects: list }) };
    if (S.project === from) S.project = to;
    if (to !== from && S.st.project_mains) {  // the console moved it already; the page's copy follows
      const mains = { ...S.st.project_mains }; if (from in mains) { mains[to] = mains[from]; delete mains[from]; } S.st.project_mains = mains;
    }
    Object.assign(me.draft, extra, { name: to });
    me.dirty = false; me.error = ""; me.status = t("psSaved");
    toast(t("psSaved"));
    psRefresh();
    loadPlugins();  // CON-520: the plugins of a new name or new folders
    psFoot();
    return true;
  } catch (e) {
    me.error = e.message; psFoot(); toast(e.message, "error");
    return false;
  }
}
/** The lists and the chat header show the new name, icon and state at once. */
function psRefresh() {
  renderProjects?.();
  if (typeof renderFolders === "function" && $("#card-folders")?.childElementCount) renderFolders();
  if (typeof renderSessions === "function") renderSessions();
  if (typeof chatBar === "function") chatBar();
}
async function psArchive() {
  const on = !ps.draft.archived;
  if (await psSave({ archived: on })) { toast(t(on ? "projectArchived" : "projectRestored")); psDraw(true); }
}
async function psDelete() {
  if (!await ask(t("removeProjectAsk", { name: ps.name }), t("remove"), true)) return;
  const name = ps.name;
  try {
    S.st = { ...S.st, ...await api("/api/settings", { projects: (S.st.projects || []).filter((p) => p.name !== name) }) };
    toast(t("removed"));
    ps.dirty = false; psLeave();
    psRefresh();
  } catch (e) { toast(e.message, "error"); }
}
async function psAddNote(e) {
  e.preventDefault();
  const text = ps.note.trim(); if (!text) return;
  try {
    await api("/api/memory/add", { text, project: ps.name });
    ps.note = ""; toast(t("psNoteSaved"));
    ps.mem = await api("/api/memory");
    psDraw(true);
    if (typeof renderMemory === "function" && $("#card-memory")?.childElementCount) renderMemory();
  } catch (err) { toast(err.message, "error"); }
}
addEventListener("resize", () => ps?.el.querySelector('.ps-tab[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }));
/* another screen (a tab, Back, a link) closes the dialog unless it holds unsaved changes */
addEventListener("hashchange", () => { if (ps && !ps.dirty) psLeave(); });

/* ---- CON-489, CON-491: the folder picker: one level of the computer's folders, entered by a tap (CON-490 lists them) ---- */
/** A path on one line: its start is cut first, so the last folder stays. */
function folderPath(path) {
  const at = Math.max(path.lastIndexOf("/", path.length - 2), path.lastIndexOf("\\", path.length - 2)) + 1;
  return h("bdi", { class: "fp-path", dir: "ltr", title: path }, h("span", { class: "fp-head" }, path.slice(0, at)), h("span", { class: "fp-tail" }, path.slice(at)));
}
function folderRow(f, enter) {
  return h("li", {}, button({ class: "selection-row fp-row", onclick: enter }, icon("folder", 18), h("bdi", { class: "fp-name" }, f.name),
    f.git ? h("span", { class: "fp-git", title: t("fpGit") }, icon("branch", 14), "Git") : null));
}
/** {path, name} of the chosen folder, {type: true} to type the path by hand, or null on Cancel. `start` "" = the home. */
function pickFolder(start = "") {
  return new Promise((done) => {
    let data = null, home = "", seq = 0, result = null, asked = start;
    const el = h("dialog", { class: "modal folder-dialog", "aria-labelledby": "fp-title" });
    const finish = (value) => { result = value; el.close(); };
    const up = iconButton("arrow-up", t("fpUp"), () => load(data?.parent), "fp-up");
    const where = h("div", { class: "fp-where" });
    const type = button({ class: "small fp-type", onclick: () => finish({ type: true }) }, t("fpType"));
    const places = h("div", { class: "fp-places" }, type);
    const filter = h("input", { type: "search", class: "fp-filter", dir: "auto", autocomplete: "off", "aria-label": t("fpFilter"), placeholder: t("fpFilter") });
    const state = h("div", { class: "fp-state", role: "status" });
    const list = h("ul", { class: "fp-list", tabindex: -1 });
    const cut = h("p", { class: "note fp-cut", hidden: true });
    const choose = button({ class: "primary fp-choose", disabled: true, onclick: () => finish({ path: data.path, name: data.name }) }, t("fpChoose"));
    const say = (text, retry) => { state.replaceChildren(...(text ? [h("p", {}, text)] : []), ...(retry ? [button({ class: "small", onclick: retry }, t("fpRetry"))] : [])); };
    const draw = () => {
      const q = filter.value.trim().toLowerCase(), all = data?.why ? [] : data?.folders || [], shown = all.filter((f) => f.name.toLowerCase().includes(q));
      const sep = data?.path.endsWith("/") || data?.path.endsWith("\\") ? "" : "/";
      list.replaceChildren(...shown.map((f) => folderRow(f, () => load(data.path + sep + f.name))));
      say(data?.why ? t({ denied: "fpDenied", permission: "fpPermission", gone: "fpGone" }[data.why] || "fpBad") : !all.length ? t("fpEmpty") : !shown.length ? t("fpNoMatch") : "");
      cut.hidden = !data?.cut; cut.textContent = data?.cut ? t("fpCut", { n: psNum(data.max) }) : "";
    };
    const load = async (path, first) => {
      const mine = ++seq; asked = path ?? asked;
      data = data && { ...data, folders: [], cut: false }; choose.disabled = true; filter.value = "";
      list.replaceChildren(); cut.hidden = true; say(t("fpLoading"));
      let got;
      try { got = await api("/api/folders" + (asked ? "?path=" + encodeURIComponent(asked) : "")); }
      catch (e) { if (mine === seq) say(e instanceof TypeError ? t("fpLost") : e.message, () => load(asked, first)); return; }
      if (mine !== seq) return;
      if (first && asked && got.why) return load("", false);  // the row's path cannot be listed: start at home
      data = got; home = got.home; choose.disabled = !got.choose; up.disabled = !got.parent;
      where.replaceChildren(folderPath(got.path));
      places.replaceChildren(button({ class: "small", onclick: () => load(home) }, t("fpHome")),
        ...got.roots.map((r) => button({ class: "small", onclick: () => load(r) }, h("bdi", { dir: "ltr" }, r))), type);
      draw();
      if (!first) list.focus({ preventScroll: true });
      list.scrollTop = 0;
    };
    filter.oninput = draw;
    up.disabled = true;
    el.append(h("div", { class: "np-head" }, h("h2", { id: "fp-title" }, t("fpTitle")), iconButton("x", t("close"), () => finish(null))),
      h("div", { class: "fp-bar" }, up, where), places, filter, h("div", { class: "fp-body" }, state, list), cut,
      h("div", { class: "fp-foot" }, button({ onclick: () => finish(null) }, t("cancel")), choose));
    el.addEventListener("close", () => { seq++; el.remove(); done(result); });
    document.body.append(el);
    el.showModal();
    load(start, true);
  });
}

/* ---- CON-190: New project, as the approved design: one dialog with the name, an optional goal, the icon and colour
   (folded), the folders (a dashed box while there is none, Add local folder), then Cancel and Create project. Create
   saves the project (POST /api/settings) and opens its main session. ---- */
function openNewProject() {
  closeSessionPanels?.();
  const d = { name: "", goal: "", icon: PROJECT_ICONS[0], color: PROJECT_COLORS[0], folders: [] };
  const el = h("dialog", { class: "modal np-dialog", "aria-labelledby": "np-title" });
  const err = h("p", { class: "np-error", role: "alert" });
  const name = h("input", { id: "np-name", class: "ps-input", maxlength: 60, required: true, autocomplete: "off", dir: "auto", placeholder: t("npNamePh") });
  name.oninput = () => { d.name = name.value; err.textContent = ""; };
  const goal = h("textarea", { id: "np-goal", class: "ps-textarea", rows: 2, maxlength: 8000, dir: "auto" });
  goal.oninput = () => { d.goal = goal.value; };
  const icons = h("div", { class: "ps-icon-options", role: "group", "aria-label": t("projectIcon") });
  const colors = h("div", { class: "ps-color-options", role: "group", "aria-label": t("projectColor") });
  const drawLook = () => {
    icons.replaceChildren(...PROJECT_ICONS.map((i) => button({ class: "icon-btn ps-icon-choice", title: i, "aria-label": i, "aria-pressed": String(d.icon === i),
      onclick: () => { d.icon = i; drawLook(); } }, icon(i, 18))));
    colors.replaceChildren(...PROJECT_COLORS.map((c) => button({ class: "ps-color-choice pc-" + c, title: t("color_" + c), "aria-label": t("color_" + c),
      "aria-pressed": String(d.color === c), onclick: () => { d.color = c; drawLook(); } }, d.color === c ? icon("check", 14) : null)));
  };
  const list = h("div", { class: "np-sources" });
  const drawFolders = (focus) => {
    list.replaceChildren(...(d.folders.length ? d.folders.map((f, i) => {
      const inp = h("input", { class: "ps-input np-path", dir: "ltr", placeholder: "/home/me/Documents/sources/repo", "aria-label": t("psLocalFolder") });
      inp.value = f; inp.oninput = () => { d.folders[i] = inp.value; err.textContent = ""; };
      const browse = async () => {
        const r = await pickFolder(d.folders[i].trim());
        if (r?.type) { inp.focus(); return; }
        if (r) { d.folders[i] = r.path; fillName(r.name); drawFolders(); }
      };
      return h("div", { class: "ps-source" },
        h("div", { class: "ps-source-head" }, icon("folder", 17), h("strong", {}, t(i === 0 ? "psFirstFolder" : "psLocalFolder")),
          iconButton("x", t("remove"), () => { d.folders.splice(i, 1); drawFolders(); }, "ps-source-remove")),
        h("div", { class: "np-path-row" }, inp, iconButton("folder", t("fpBrowse"), browse, "np-browse")), h("p", { class: "ps-help" }, t("psFolderNote")));
    }) : [h("div", { class: "np-empty" }, icon("folder", 24), h("strong", {}, t("npWhere")), h("small", {}, t("npWhereNote")))]));
    if (focus) list.querySelector(".np-path:last-of-type, .ps-source:last-child .np-path")?.focus();
  };
  const fillName = (folder) => {  // CON-489: a name the owner typed stays
    if (!name.value.trim()) { name.value = d.name = folder.slice(0, name.maxLength); err.textContent = ""; }
  };
  const addFolder = async () => {
    const r = await pickFolder();
    if (!r) return;
    d.folders.push(r.path || ""); if (r.path) fillName(r.name);
    drawFolders(r.type);
  };
  const close = () => el.close();
  const create = async (e) => {
    e.preventDefault();
    const n = d.name.trim(), folders = d.folders.map((f) => f.trim()).filter(Boolean), all = S.st.projects || [];
    if (!n) { err.textContent = t("psNeedName"); name.focus(); return; }
    if (all.some((p) => p.name.toLowerCase() === n.toLowerCase())) { err.textContent = t("npExists"); name.focus(); return; }
    if (!folders.length) { err.textContent = t("npNeedFolder"); return; }
    try {
      S.st = { ...S.st, ...await api("/api/settings", { projects: [...all, { name: n, folders, icon: d.icon, color: d.color, goal: d.goal.trim() }] }) };
      close(); toast(t("npCreated"));
      store.set("home.project", n); S.from = "projects";
      renderProjects?.();
      const start = projectStart(n); if (start) openSession(start);
    } catch (x) { err.textContent = x.message; toast(x.message, "error"); }
  };
  drawLook(); drawFolders();
  el.append(h("form", { class: "np-form", onsubmit: create },
    h("div", { class: "np-head" }, h("h2", { id: "np-title" }, t("newProject")), iconButton("x", t("close"), close, "np-close")),
    h("div", { class: "ps-field" }, h("label", { class: "ps-label", for: "np-name" }, t("npName")), name),
    h("div", { class: "ps-field" }, h("label", { class: "ps-label", for: "np-goal" }, t("npGoal")), goal),
    h("details", { class: "ps-identity-options np-look" }, h("summary", {}, t("npLook")),
      h("div", { class: "ps-field" }, h("span", { class: "ps-label" }, t("projectIcon")), icons),
      h("div", { class: "ps-field" }, h("span", { class: "ps-label" }, t("projectColor")), colors)),
    h("section", { class: "np-section" }, h("h3", {}, t("npSources")),
      h("div", { class: "ps-source-actions" }, button({ class: "small", onclick: addFolder }, icon("folder", 16), t("psAddFolder"))),
      list),
    err,
    h("div", { class: "np-foot" }, button({ onclick: close }, t("cancel")), button({ type: "submit", class: "primary" }, t("npCreate")))));
  el.addEventListener("close", () => el.remove());
  document.body.append(el);
  el.showModal(); name.focus();
}
