/* The owner's tasks (CON-574 to CON-598): a todo list, the page of one task, and the way to a run in its project. The console
   keeps the tasks; this page draws them, reads them again while they show, and sends each change with the `rev` it saw. What is
   typed is kept on this device first and leaves it only when the console has it (CON-598). */
"use strict";
const Tasks = (() => {
  const form = $("#task-form"), title = $("#task-title"), text = $("#task-text"), need = $("#task-need"), live = $("#task-live");
  let list = null, refresh = 3, loadError = "";  // GET /api/tasks: null until it came
  let one = null, seen = "";                     // the open task, and its row of the list when it was read
  let cur = null;                                // what the page shows: a task's id, "new", or null while no task shows
  let timer = 0, turn = 0, filter = "all", states = new Map(), listed = false;
  const wants = new Map();                       // ticks on their way: a task's id and the status its circle shows
  const kept = new Map();                        // tasks ticked while the list shows: the status that still says their place

  /* ---- words ---- */
  const LOOK = { queued: ["clock", "taskQueued", ""], running: ["pulse", "taskRunning", "work"], question: ["chat-wait", "taskAsks", "wait"],
    failed: ["pr-fail", "taskFailed", "failed"], done: ["check", "taskEnded", "done"] };
  const STATUS = [["todo", "fToDo"], ["doing", "fDoing"], ["done", "fDone"]];
  /** A text that may not be there: "" for a code this page does not know. */
  const known = (key, vars) => { const words = t(key, vars); return words === key ? "" : words; };
  /** Why something is not possible now, by the console's code. */
  const reason = (code) => known("taskNo_" + code) || t("taskNoNow");
  const failedWhy = (why) => known("taskWhy_" + why);
  const waitWords = (w) => !w ? "" : w.why === "tasks" ? t(w.ahead > 1 ? "taskWait_tasks" : "taskWait_one", { n: L.num(w.ahead) }) : known("taskWait_" + w.why);
  const lasting = (s) => s < 60 ? L.num(Math.max(1, Math.round(s))) + t("secShort") : s < 3600 ? t("leftM", { m: L.num(Math.round(s / 60)) })
    : t("leftH", { h: L.num(Math.floor(s / 3600)), m: L.num(Math.floor(s % 3600 / 60)) });
  const count = (one, many, n) => t(n === 1 ? one : many, { n: L.num(n) });
  /** A sentence with a name in it, the name in its own direction. */
  const named = (key, name) => { const [a, b = ""] = t(key, { p: "\0" }).split("\0"); return h("span", { class: "button-label" }, a, h("bdi", {}, name), b); };

  const active = (x) => ["queued", "running", "question"].includes(x.state);
  /** The status the page shows: what the owner pressed last, also before the console has it. */
  const statusOf = (x) => active(x) ? x.status : wants.get(x.id) ?? drafts.get(x.id)?.status ?? x.status;

  /* ---- the console ---- */
  /** A row of the list from a whole task; it has no `search`, so the old one stays until the list is read again. */
  const rowOf = ({ text, files, previous, runs, ...x }, old) => ({ search: old?.search || "", file_count: files.length, ...x });
  /** What the console answered goes into the list and the page. An answer still on its way is older, so it is dropped. */
  function took(x) {
    turn++; plan();
    if (list) { const i = list.findIndex((y) => y.id === x.id); if (i < 0) list.push(rowOf(x)); else list[i] = rowOf(x, list[i]); }
    states.set(x.id, x.state);
    if (x.id === cur) hold(x); else settle(x);
    drawList();
  }
  function hold(x) {
    const was = one?.id === x.id && one.rewriting;
    const files = draft().files.length;
    one = x; settle(x);
    if (was && !x.rewriting) toast(x.rewrite_error ? rewriteWhy(x) : t("taskRewritten"), x.rewrite_error ? "error" : "ok");
    draw(); if (draft().files.length !== files) renderAttach(box);
  }
  const rewriteWhy = (x) => known("taskRewrite_" + x.rewrite_error) || t("taskRewrite_failed");
  async function call(what, body) {
    try { const r = await api("/api/tasks/" + what, body); if (r.task) took(r.task); return r; }
    catch (e) { if (e.data?.task) took(e.data.task); if (e.code === "no_task") gone(body.task); throw e; }
  }
  /** What went wrong, in words: by the console's code, its own words, or no answer at all. */
  const wrong = (e) => e.code ? known("taskNo_" + e.code) || e.message : e.data ? e.message : t("taskNoAnswer");
  const fail = (e) => toast(wrong(e), "error");
  /** A call whose failure is only said. */
  const tryCall = async (what, body, ok) => { try { await call(what, body); if (ok) toast(t(ok)); return true; } catch (e) { fail(e); return false; } };
  /** A short change goes again on top of a change from another device. */
  async function put(id, more) {
    for (let again = false; ; again = true) {
      const { rev } = id === cur && one || list.find((x) => x.id === id) || {};
      try { return await call("edit", { task: id, rev, ...more }); } catch (e) { if (again || e.code !== "changed") throw e; }
    }
  }
  const visible = () => !document.hidden && (listOn("tasks") || S.view === "task");
  function plan() { clearTimeout(timer); if (visible()) timer = setTimeout(load, refresh * 1000); }
  async function load() {
    clearTimeout(timer); if (!visible()) return;
    const mine = ++turn;
    try {
      const r = await api("/api/tasks");
      if (mine !== turn) return;
      refresh = r.refresh || refresh; loadError = ""; tell(r.tasks); list = r.tasks; drawList();
      if (cur && cur !== "new") {
        const x = list.find((y) => y.id === cur), now = JSON.stringify(x);
        if (!x) gone(cur);
        else if (!one || now !== seen || active(x) || x.rewriting) { await loadOne(mine); if (mine === turn) seen = now; }
      }
    } catch (e) { if (mine === turn && (!list || (cur !== "new" && cur && !one))) { loadError = wrong(e); drawList(); draw(); } }
    if (mine === turn) plan();
    for (const id of drafts.keys()) if (id !== "new" && list?.some((x) => x.id === id)) save(id);
  }
  async function loadOne(mine) {
    const id = cur;
    try { const { task } = await api("/api/task?id=" + encodeURIComponent(id)); if (mine === turn && cur === id) hold(task); }
    catch (e) { if (e.code !== "no_task") throw e; if (cur === id) gone(id); }
  }
  /** Removed on another device, or an old link. */
  function gone(id) {
    forget(id);
    if (list) list = list.filter((x) => x.id !== id);
    if (S.task !== id) return drawList();
    if (S.view !== "task") { S.task = null; return; }
    toast(t("taskGone"), "info"); show("tasks", "tab");
  }
  /** What a run did is said once, with its task's title (CON-595). */
  function tell(rows) {
    const news = rows.filter((x) => states.has(x.id) && states.get(x.id) !== x.state && LOOK[x.state])
      .map((x) => `${x.title}: ${[t(LOOK[x.state][1]), x.state === "failed" && failedWhy(x.why)].filter(Boolean).join(". ")}`);
    states = new Map(rows.map((x) => [x.id, x.state]));
    if (news.length) live.textContent = news.join(" · ");
  }

  const drawn = new WeakMap();
  /** Draws a part only when what it shows changed, so a press or a selection is never lost; the focus stays on the same control of it. */
  function fill(el, key, make) {
    key = JSON.stringify([L.lang, key]); if (drawn.get(el) === key) return;
    drawn.set(el, key);
    const now = document.activeElement, mark = !el.contains(now) || now === el ? "" : now.id ? "#" + now.id : now.dataset.focus ? `[data-focus="${now.dataset.focus}"]` : "";
    el.replaceChildren(...[make()].flat().filter(Boolean));
    if (mark) $(mark, el)?.focus({ preventScroll: true });
  }

  /* ---- the list (CON-592) ---- */
  const placeOf = (x) => kept.get(x.id) ?? statusOf(x);
  const FILTERS = { all: ["fAll", (x) => !x.archived], ...Object.fromEntries(STATUS.map(([id, name]) => [id, [name, (x) => !x.archived && placeOf(x) === id]])), archived: ["fArchive", (x) => x.archived] };
  function drawFilters() {
    if (filter === "archived" && !list?.some(FILTERS.archived[1])) filter = "all";
    const items = Object.entries(FILTERS).filter(([id]) => id !== "archived" || list?.some(FILTERS.archived[1])).map(([id, [name]]) => [id, t(name)]);
    const el = $("#task-filters"), key = JSON.stringify([items, filter]); if (drawn.get(el) === key) return;
    drawn.set(el, key);
    segments(el, items, filter, (id) => { filter = id; kept.clear(); drawList(); $(`#task-filters [data-filter="${id}"]`).focus(); });
  }
  function drawList() {
    if (!listOn("tasks")) return;
    const none = !!list && !list.length, q = $("#task-search").value.trim().toLowerCase();
    $("#view-tasks").classList.toggle("none", none); $("#btn-new-task").classList.toggle("primary", none);
    drawFilters();
    if (!list) { fill($("#tasks"), loadError, () => loadError ? loadFailed() : null); return; }
    const rows = list.filter((x) => FILTERS[filter][1](x) && (!q || [x.search, x.title, x.project].join("\n").toLowerCase().includes(q))).sort((a, b) => b.created - a.created);
    const open = rows.filter((x) => placeOf(x) !== "done"), over = rows.filter((x) => placeOf(x) === "done");
    fill($("#tasks"), [none, S.view === "task" && S.task, S.st?.projects, ...rows.map((x) => [x.id, x.title, statusOf(x), placeOf(x), x.state, x.rewriting, x.project, x.file_count])], () =>
      none ? h("div", { class: "tasks-none" }, icon("tasks", 34), h("h1", {}, t("tasksNone")), h("p", { class: "note" }, t("tasksNoneHint")))
      : !rows.length ? h("p", { class: "empty" }, t("tasksNoMatch"))
      : [open.length && h("section", { class: "task-group", "data-group": "open", "aria-label": t("tasks") }, ...open.map((x) => row(x))),
        over.length && h("section", { class: "task-group", "data-group": "done", "aria-labelledby": "task-done-head" }, h("h3", { class: "list-label", id: "task-done-head" }, t("fDone")), ...over.map((x) => row(x)))]);
  }
  const loadFailed = () => h("div", { class: "empty" }, h("p", { class: "note bad" }, loadError), button({ class: "small", onclick: () => { loadError = ""; drawList(); draw(); load(); } }, t("tryAgain")));
  /** One row: the circle ticks the task, the rest opens it. demo: the gallery's, inert. */
  function row(x, demo) {
    const on = !demo && S.view === "task" && S.task === x.id, status = statusOf(x), off = active(x) || x.rewriting;
    const [ic, word, tone] = ["queued", "running", "question", "failed"].includes(x.state) ? LOOK[x.state] : status === "doing" ? ["half", "fDoing", "work"] : [];
    const more = [word && h("span", { class: "task-state " + tone }, icon(ic, 14), t(word)), x.project && h("span", { class: "task-in" }, projectIcon(x.project, 14), h("bdi", {}, x.project)),
      x.file_count && h("span", {}, icon("clip", 14), L.num(x.file_count))].filter(Boolean);
    return h("div", { class: "task-item" + (on ? " on" : ""), "data-task": x.id, "data-status": status, "data-state": x.state },
      button({ class: "task-check", role: "checkbox", "aria-checked": String(status === "done"), "aria-label": x.title, title: t(off ? "taskLocks" : status === "done" ? "taskUntick" : "taskTick"), "aria-disabled": off ? "true" : null, "data-focus": "tick-" + x.id, onclick: demo ? null : () => tick(x.id) },
        h("span", { class: "task-ring" }, icon("check", 14))),
      button({ class: "task-open", "aria-current": on ? "true" : null, "data-focus": "open-" + x.id, onclick: demo ? null : () => go(x.id) },
        h("span", { class: "sess-title", dir: "auto" }, x.title), more.length ? h("span", { class: "task-more" }, ...more) : null));
  }
  const go = (id) => { S.task = id; show("task"); };
  /** CON-596: the circle turns at once and the row keeps its place. A press while one is on its way only says where it must end. */
  async function tick(id) {
    const find = () => list.find((x) => x.id === id), x = find(); if (!x) return;
    if (active(x) || x.rewriting) { toast(reason(active(x) ? "locked" : "rewriting"), "info"); return; }
    if (!kept.has(id)) kept.set(id, placeOf(x));
    const going = wants.has(id), d = drafts.get(id);
    wants.set(id, statusOf(x) === "done" ? "todo" : "done");
    if (d) { d.status = undefined; keep(id); }
    drawList(); draw();
    if (going) return;
    try { while (wants.has(id) && find() && find().status !== wants.get(id)) await put(id, { status: wants.get(id) }); } catch (e) { fail(e); }
    wants.delete(id); drawList(); draw();
  }

  /* ---- what is not saved yet (CON-598): it stays on this device, per task ---- */
  const drafts = new Map(), KEY = "task.draft.";
  function draft(key = cur) {
    if (!key) return null;
    if (!drafts.has(key)) {
      const d = { files: [], ...store.get(KEY + key, {}) };
      if (key === "new") { d.title ||= undefined; d.text ||= undefined; }
      drafts.set(key, d);
    }
    return drafts.get(key);
  }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("ac." + KEY)) draft(k.slice(3 + KEY.length)); } catch { /* a browser that keeps nothing */ }  // also of a task that is not open
  const forget = (id) => { drafts.delete(id); store.del(KEY + id); };
  const changed = (d) => ["title", "text", "status", "project"].some((k) => d[k] !== undefined) || d.files.length > 0;
  /** On the device: the words, and the files that are up. */
  function keep(key = cur) {
    const d = drafts.get(key); if (!d) return;
    if (!changed(d)) { store.del(KEY + key); return; }
    store.set(KEY + key, { ...d, sending: undefined, held: undefined, late: undefined, refused: undefined, files: d.files.filter((f) => f.id).map(({ id, name, kind, image, link }) => ({ id, name, kind, image, link })) });
  }
  /** As the console keeps them: a description of blanks is none, a title is one line without control characters. */
  const tidyText = (s) => s.trim() ? s : "";
  const tidyTitle = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim();
  /** What the console has now is no change any more. `base` is the description the owner typed on, `sent` the one on its way. */
  function settle(x) {
    const d = drafts.get(x.id); if (!d) return;
    if (d.text !== undefined && d.base === undefined) {  // the message box of an older page: its note comes after the description
      const note = [d.before?.text, d.text].filter((s) => s?.trim()).join("\n\n");
      Object.assign(d, { base: x.text, text: [x.text, x.text.includes(note) ? "" : note].filter(Boolean).join("\n\n"), title: undefined, before: undefined, edit: undefined, entry: undefined });
    }
    if (d.sent === x.text) d.base = x.text;
    if (d.text !== undefined && tidyText(d.text) === x.text) d.text = d.base = d.sent = undefined;
    if (d.title !== undefined && tidyTitle(d.title) === x.title) d.title = undefined;
    if (d.status === x.status) d.status = undefined;
    if (d.project === (x.project || "")) d.project = undefined;
    d.files = d.files.filter((f) => !x.files.some((y) => y.id === f.id));
    keep(x.id);
  }
  const clash = (x, d) => d.text !== undefined && d.base !== x.text;
  const saves = new Map();
  /** One save of a task at a time. */
  function save(id = cur) {
    if (!saves.has(id)) saves.set(id, send(id).catch(() => {}).finally(() => { saves.delete(id); drawSaved(); }));
    return saves.get(id);
  }
  async function send(id) {
    const d = drafts.get(id); if (!d || id === "new" || !changed(d)) return;
    let x = id === cur ? one : null;
    if (!x) { x = (await api("/api/task?id=" + encodeURIComponent(id))).task; settle(x); }
    for (let tries = 0; tries < 3 && !active(x) && !x.rewriting; tries++) {
      const body = {}, name = tidyTitle(d.title || ""), files = d.files.filter((f) => f.id && !f.failed);
      if (name) body.title = name;  // an empty one is never saved
      if (d.text !== undefined && !clash(x, d)) body.text = tidyText(d.text);
      if (d.status) body.status = d.status;
      if (d.project !== undefined) body.project = d.project;
      if (files.length) body.files = [...x.files, ...files].map((f) => f.id);
      const all = JSON.stringify(body);
      if (all === "{}" || all === d.refused) return;
      if (body.text !== undefined) { d.sent = body.text; keep(id); }
      try { x = (await call("edit", { task: id, rev: x.rev, ...body })).task; d.late = false; if (!changed(d)) return; }  // typed or pressed meanwhile: once more
      catch (e) {
        if (e.code !== "changed") { if (!e.code) d.late = true; else if (!["locked", "rewriting", "no_task"].includes(e.code)) { d.refused = all; fail(e); } return; }
        x = e.data.task;
      }
    }
  }
  /** What is typed goes first, so a rewrite or a run never misses it. */
  async function saved() {
    if (title.value.trim() === "") dropTitle();
    for (let n = 0; n < 3 && changed(draft()); n++) await save();
    if (!changed(draft())) return true;
    toast(t(clash(one, draft()) ? "taskChoose" : draft().files.some((f) => f.busy) ? "taskFilesGoing" : "taskSaveFirst"), "info"); return false;
  }
  /** A press or a word of the owner on the open task. */
  function change(more) { Object.assign(draft(), more); keep(); if (cur !== "new") save(); draw(); }

  /* ---- the fields (CON-593) ---- */
  const box = { input: text, attach: $("#task-attach"), say: $("#task-attach-say"), get files() { return draft()?.files || []; }, set files(v) { const d = draft(); if (d) d.files = v; },
    closed: () => !cur || text.readOnly, held: () => !!draft()?.held, release: () => { draft().held = false; draw(); renderAttach(box); }, idle: () => !cur || !changed(draft()),
    changed() {
      const d = draft(); if (!d) return;
      keep(); drawSaved();
      if (cur !== "new") { save(); return; }
      if (!d.held || d.files.some((f) => f.busy)) return;
      box.release(); add();  // a refused file stays, and Add says so
    } };
  boxes.push(box);
  const place = { box: text, mic: $("#btn-task-mic"), menu: $("#task-mic-menu"), anchor: $("#task-mic-anchor"), ring: $("#task-speech-progress"), note: $("#task-mic-note"), form };
  Voice.wire(place);
  takesFiles(box, $("#btn-task-attach"), $("#task-file"), $("#task-camera"), $("#view-task"));
  /** The description is as high as its text: the page scrolls, never the field. The line that is typed at its end stays in sight. */
  function grow() {
    if (!text.getClientRects().length) return;
    const at = form.scrollTop;
    text.style.height = "auto"; text.style.height = text.scrollHeight + text.offsetHeight - text.clientHeight + "px";
    form.scrollTop = at;
    if (document.activeElement !== text || text.selectionEnd < text.value.length) return;
    const over = text.getBoundingClientRect().bottom - form.getBoundingClientRect().bottom;
    if (over > 0) form.scrollTop += Math.ceil(over);
  }
  text.oninput = () => {  // also after a photo, a dictated word, or when the keyboard opens
    grow();
    const d = draft(), v = text.value; if (!d || (cur !== "new" && !one) || v === (d.text ?? one?.text ?? "")) return;
    if (one && d.text === undefined) d.base = one.text;
    if (one && v === one.text) d.text = d.base = d.sent = undefined; else d.text = one ? v : v || undefined;
    keep(); drawSaved();
  };
  title.oninput = () => {
    const d = draft(); if (!d || (cur !== "new" && !one)) return;
    d.title = one ? (title.value === one.title ? undefined : title.value) : title.value || undefined;
    if (title.value.trim()) need.hidden = true;
    keep(); drawSaved();
  };
  const dropTitle = () => { if (!one) return; draft().title = undefined; keep(); draw(); title.value = one.title; };
  title.onblur = () => { if (one && !title.value.trim()) dropTitle(); if (cur) save(); };
  text.onblur = () => { if (cur) save(); };
  title.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (cur === "new") form.requestSubmit(); else title.blur(); } };
  form.onsubmit = (e) => { e.preventDefault(); if (cur === "new") add(); };
  /** CON-576: the page names the new task, so a press after a lost answer is the same one. */
  async function add() {
    const d = draft("new"), name = (d.title || "").trim();
    if (d.sending || d.held) return;
    if (!name) { need.textContent = t("taskNo_no_title"); need.hidden = false; title.focus(); return; }
    if (d.files.some((f) => f.failed)) { toast(t("removeRefused"), "error"); return; }
    if (d.files.some((f) => f.busy)) { d.held = true; draw(); renderAttach(box); return; }
    const again = d.tried, body = { title: name, text: d.text || "", files: d.files.map((f) => f.id), ...(d.project && { project: d.project }), ...(d.status && { status: d.status }) };
    d.made ||= uploadId(); d.sending = d.tried = true; keep("new"); draw();
    try {
      let { task } = await call("add", { new: d.made, ...body });
      if (again) ({ task } = await call("edit", { task: task.id, rev: task.rev, ...body }));  // it may have the older words of a lost press
      forget("new"); if (cur === "new") { cur = null; Voice.leave(place); }
      toast(t("taskAdded"));
      if (S.view !== "task" || S.task !== "new" && S.task) return;
      if (desk()) go(task.id); else show("tasks");
    } catch (e) { d.sending = false; if (e.code) d.tried = false; keep("new"); fail(e); draw(); }
  }

  /* ---- the page of one task ---- */
  /** After show(): the parts of this place that are on the screen, read again. */
  function shown() {
    const want = S.view === "task" ? S.task || "new" : null, on = listOn("tasks");
    if (!on || !listed) kept.clear();  // a ticked row goes to its place when the list is opened again
    listed = on;
    if (cur !== want) {
      if (cur) { save(); Voice.leave(place); keep(); }
      cur = want; one = null; seen = loadError = ""; need.hidden = true; form.scrollTop = 0;
      if (cur) { draft().held = false; draw(); }  // its own words first: renderAttach reads the field
      renderAttach(box);
    }
    if (!visible()) { clearTimeout(timer); return; }
    drawList(); draw(); load();
  }
  function redraw() { if (visible()) { drawList(); draw(); } }
  /** A field shows its words; the one the owner types in is left alone while it says the same. */
  function set(el, v) { if (el.value !== v && !(el === document.activeElement && el.value.trim() === v)) el.value = v; }
  function draw() {
    if (!cur) return;
    const x = one, d = draft(), fresh = cur === "new", work = !!x && active(x), off = !fresh && (!x || work || x.rewriting) || !!d.sending || !!d.held, project = d.project ?? x?.project ?? "";
    $("#task-head").textContent = t(fresh ? "newTask" : "taskOne");
    $("#task-page").hidden = !fresh && !x; fill($("#task-load"), [!x && loadError], () => !fresh && !x && loadError ? loadFailed() : null);
    set(title, d.title ?? x?.title ?? ""); set(text, d.text ?? x?.text ?? ""); title.readOnly = text.readOnly = off; grow();
    const ends = off && !place.mic.disabled; place.mic.disabled = off; if (ends) Voice.leave(place);  // no spoken word comes into a locked description
    drawStatus(x ? statusOf(x) : d.status || "todo", off); drawSaved();
    const now = $("#task-now"), last = x && newest(x); now.hidden = !work;
    fill(now, work && x, () => work ? [runCard(x, last), threadCards(last, x), h("p", { class: "note" }, t("taskLocks"))] : null);
    const other = $("#task-conflict"); other.hidden = !x || off || !clash(x, d);
    fill(other, other.hidden || x.text, () => other.hidden ? null : [h("p", {}, t("taskOther")), h("div", { class: "task-theirs", dir: "auto" }, x.text || "—"), h("div", { class: "actions" },
      button({ class: "small", id: "task-other", onclick: () => { Object.assign(d, { text: undefined, base: undefined, sent: undefined }); keep(); draw(); } }, t("taskTheirs")),
      button({ class: "small primary", id: "task-mine", onclick: () => { d.base = one.text; change({}); } }, t("taskMine")))]);
    fill($("#task-files"), [x?.files, off], () => x?.files.map((f) => fileEl(f, off)));
    $("#btn-task-attach").hidden = off;
    const pick = $("#task-project"); pick.disabled = off;
    fill(pick, [project, S.st?.projects], () => [project ? projectIcon(project, 16) : null, h("span", { class: "button-label" }, project ? h("bdi", {}, project) : t("chooseProject")), icon("down", 14)]);
    drawSteps(x, work);
    const over = x ? x.runs.filter((r) => ["done", "failed"].includes(r.state)).sort((a, b) => b.at - a.at) : [], cards = over.map((r) => runCard({ ...x, state: r.state, why: r.why }, r));
    fill($("#task-runs"), [over, S.st?.projects?.length], () => [cards[0], cards.length > 1 && h("details", { class: "task-old" }, h("summary", {}, t("taskOldRuns", { n: L.num(cards.length - 1) })), ...cards.slice(1))]);
    $("#btn-task-archive").hidden = !x || off || x.archived || x.status !== "done";
    $("#btn-task-remove").hidden = !x || off;
    const go = $("#btn-task-add"); $("#task-foot").hidden = !fresh; go.classList.toggle("waiting", !!d.sending); go.setAttribute("aria-busy", String(!!d.sending));
  }
  /** The three statuses, one group for the arrow keys as any choice of one. */
  function drawStatus(status, off) {
    const pick = (id) => { if (!off && id !== status) { wants.delete(cur); kept.delete(cur); change({ status: id }); drawList(); } };
    fill($("#task-status"), [status, off], () => STATUS.map(([id, name], i) => button({ class: "segment", role: "radio", "data-status": id, "data-focus": "status-" + id, "aria-checked": String(id === status), tabindex: id === status ? "0" : "-1", "aria-disabled": off ? "true" : null,
      onclick: () => pick(id), onkeydown: (e) => {
        const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl() ? -1 : 1, ArrowLeft: rtl() ? 1 : -1 }[e.key]; if (!step || off) return;
        const to = STATUS[(i + step + STATUS.length) % STATUS.length][0]; e.preventDefault(); pick(to); $(`#task-status [data-status="${to}"]`).focus();
      } }, t(name))));
  }
  function drawSaved() {
    const el = $("#task-saved"), d = draft(); el.hidden = !one; if (!one) return;
    const waits = changed(d) && (d.late || d.refused || active(one) || one.rewriting || clash(one, d));
    el.textContent = t(waits ? "taskUnsaved" : changed(d) ? "taskSaving" : "taskSaved"); el.classList.toggle("warn", !!waits);
  }
  /** Lower on the page: the AI's rewrite and the way back from it, and Run (CON-580 to CON-582). */
  function drawSteps(x, work) {
    const steps = $("#task-steps"); steps.hidden = !x || work;
    if (steps.hidden) return;
    const { ok, why } = x.can_run || {}, failed = x.runs.length && newest(x).state === "failed", run = x.status !== "done", off = ok ? null : "true";
    fill(steps, [x.rewriting, x.rewrite_error, x.previous, ok, why, x.project, failed, run], () => x.rewriting
      ? h("div", { class: "task-busy" }, h("span", { class: "task-mark running", "aria-hidden": "true" }), h("span", {}, t("taskReading")), button({ class: "small", id: "btn-rewrite-cancel", onclick: stopRewrite }, t("cancel")),
        run ? button({ class: "small", id: "btn-run", "aria-disabled": "true", onclick: () => runSheet() }, icon("bolt", 16), t("run")) : null)
      : [x.rewrite_error && h("p", { class: "note bad" }, rewriteWhy(x)),
        h("div", { class: "task-acts" },
          button({ class: "small", id: "btn-rewrite", onclick: rewrite }, icon("sparkle", 16), t("taskRewrite")),
          x.previous ? button({ class: "small", id: "btn-undo", onclick: undo }, icon("undo", 16), t("taskUndo")) : null,
          run ? button({ class: "small", id: "btn-run", "aria-disabled": off, "aria-describedby": off && "task-why", onclick: () => runSheet() }, icon("bolt", 16), failed ? t("runAgain") : x.project ? named("runIn", x.project) : t("run")) : null),
        run && !ok && h("p", { class: "note", id: "task-why" }, reason(why))]);
  }
  const newest = (x) => [...x.runs].sort((a, b) => b.at - a.at)[0];
  /** One file of the task: open it, or take it out, which asks first. */
  function fileEl(f, off) {
    const drop = async () => {
      if (!await ask(t("taskFileAsk", { name: f.name }), t("remove"), true) || !one) return;
      try { await put(one.id, { files: one.files.filter((y) => y.id !== f.id).map((y) => y.id) }); toast(t("taskFileGone")); } catch (e) { fail(e); }
    };
    return h("div", { class: "task-file" }, button({ class: "task-file-open", onclick: () => openFile(f) }, fileKind(f) === "image" ? h("img", { src: fileUrl(f, true), alt: "", loading: "lazy" }) : h("span", { class: "file-ico" }, fileIcon(f, 18)),
      h("span", { class: "button-label" }, h("bdi", {}, f.name)), h("small", {}, fileSize(f.size))), off ? null : iconButton("x", t("taskFileDrop", { name: f.name }), drop, "task-file-drop"));
  }

  /* ---- a run (CON-584 to CON-590) ---- */
  function threadCards(r, x) {
    if (!r.threads.length) return null;
    const group = refGroup("result", r.threads, L.lang === "fa" ? "rtl" : "ltr");
    $$(".thread-ref", group).forEach((b, i) => { const th = r.threads[i]; b.classList.add("task-go-thread"); b.dataset.sid = th.sid || ""; b.disabled = !th.sid; b.onclick = () => openChat(r, x, th); });
    return h("div", { class: "thread-refs" }, group);
  }
  /** The words of a result, as in the chat. */
  function said(text) { const el = h("div", { class: "msg assistant task-result" }); el.innerHTML = md(text); return el; }
  /** The state of a run: what it is, why, its chats; a finished one with its result and threads too. */
  function runCard(x, r) {
    const [ic, word] = LOOK[x.state], [tone, key] = { queued: ["", "taskQueuedIn"], running: ["", "taskRunningIn"], question: ["is-wait", ""], failed: ["is-bad", ""], done: ["is-ok", "taskEndedIn"] }[x.state];
    const asked = r.ask || x.ask, there = x.state === "question" && asked?.where === "thread" && asked.sid, res = r.result, over = !active(x), ended = r.threads.filter((th) => th.state === "done").length;
    const small = x.state === "queued" ? waitWords(x.wait) : x.state === "running" ? (r.threads.length ? t("taskThreadsDone", { n: L.num(ended), m: L.num(r.threads.length) }) : t("taskNoThreads"))
      : x.state === "question" ? [there && asked.title && asked.title + ":", asked?.text].filter(Boolean).join(" ") : x.state === "failed" ? failedWhy(x.why)
      : [res?.seconds ? lasting(res.seconds) : "", r.threads.length ? count("taskThread", "taskThreads", r.threads.length) : ""].filter(Boolean).join(" · ");
    const main = r.sid ? button({ class: "task-go-main" + (!there && !over && x.state !== "queued" ? " primary" : ""), onclick: () => openChat(r, x) }, icon("chat", 18), t(x.state === "question" && !there ? "taskAnswer" : over ? "taskSeeChat" : "taskOpenChat")) : null;
    const prs = res?.prs?.length ? h("div", { class: "tr-prs" }, ...res.prs.map(prLink)) : null, single = res?.prs?.length === 1;  // one stands in the card's first line
    return h("section", { class: "task-run " + tone, "data-run": r.id, "data-state": x.state, "aria-label": t(word) },
      over ? threadCards(r, x) : null,
      res?.text ? said(res.text) : null,
      h("div", { class: "tr-card" },
        h("div", { class: "tr-line" }, h("span", { class: "tr-icon" }, icon(ic, 18)), h("span", { class: "tr-copy" }, h("strong", {}, key ? named(key, x.project || r.project) : t(word)), small ? h("small", { dir: "auto" }, small) : null, over && r.ended ? h("small", {}, h("time", {}, dayName(r.ended) + " " + hourOf(r.ended))) : null), single && prs),
        !single && prs,
        h("div", { class: "tr-acts" },
          x.state === "queued" ? button({ id: "btn-withdraw", onclick: () => tryCall("withdraw", { task: x.id, run: r.id }, "taskWithdrawn") }, t("taskWithdraw")) : null,
          there ? button({ class: "primary task-go-thread", "data-sid": asked.sid, onclick: () => openChat(r, x, asked) }, icon("chat", 18), t("taskAnswer")) : null, main)));
  }
  function prLink(pr) {
    const m = /^https:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(pr.url);
    return m ? prPill({ n: +m[2], repo: m[1], title: "", state: pr.state, url: pr.url }, "link") : null;
  }
  /** The project's main session, or one of its threads (th), which opens on its own account and engine. */
  async function openChat(r, x, th) {
    const project = x.project || r.project, start = projectStart(project), sid = th ? th.sid : r.sid, was = S.task;
    let own = (S.sessions || []).find((s) => s.id === sid);
    if (th && !own) try { own = (await api("/api/threads?sid=" + encodeURIComponent(r.sid))).threads.find((y) => y.sid === sid); } catch { /* it opens by its id */ }
    if (S.view !== "task" || S.task !== was) return;
    Object.assign(S, { from: "tasks", fromSid: sid, list: "projects" });
    if (!th && start?.id === sid) { openProject(project); return; }
    openSession({ id: sid, cwd: own?.cwd || start?.cwd || S.st?.chats_dir || "", project, title: th?.title || own?.title || project, account: own?.account, engine: own?.engine });
  }

  /* ---- the steps ---- */
  async function rewrite() { if (await saved()) tryCall("rewrite", { task: one.id, rev: one.rev }); }
  async function undo() { if (await saved()) tryCall("undo", { task: one.id, rev: one.rev }, "taskUndone"); }
  async function stopRewrite() { if (!await tryCall("rewrite/cancel", { task: one.id })) load(); }
  /** A dialog of this page: a title, Close, and its parts. The focus goes back to the control that opened it, also when it was drawn again. */
  function sheet(cls, name, ...parts) {
    const back = document.activeElement, key = back?.id ? "#" + back.id : back?.dataset?.focus ? `[data-focus="${back.dataset.focus}"]` : "";
    const d = h("dialog", { class: "modal " + cls, "aria-labelledby": "task-sheet-title" }, h("div", { class: "pop-head" }, h("h2", { class: "card-title", id: "task-sheet-title" }, name), iconButton("x", t("close"), () => d.close())), ...parts);
    d.addEventListener("close", () => { d.remove(); if (!back?.isConnected && key) $(key)?.focus(); });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal(); return d;
  }
  function projectSheet() {
    const mine = draft().project ?? one?.project ?? "", names = (S.st?.projects || []).filter((p) => !p.archived).map((p) => p.name);
    const pick = (name) => { d.close(); if (mine !== name) change({ project: name }); };
    const d = sheet("task-projects", t("taskProject"), h("div", { class: "task-pick", role: "radiogroup", "aria-label": t("taskProject") }, ...[...names, ""].map((name) => {
      const on = mine === name;
      return button({ class: "selection-row", role: "radio", "aria-checked": String(on), "data-project": name, onclick: () => pick(name) }, name ? projectIcon(name, 18) : h("span", { class: "proj-icon" }, icon("x", 18)),
        h("span", { class: "button-label" }, name ? h("bdi", {}, name) : t("noProject")), on ? icon("check", 18) : null); })), names.length ? null : h("p", { class: "note" }, t("noProjects")));
    ($('[aria-checked="true"]', d) || $("[data-project]", d)).focus();
  }
  /** Run asks first (CON-582). `press` is one for the whole sheet, so a second press or a lost answer is the same run (CON-583). */
  async function runSheet() {
    if (!await saved()) return;
    const x = one;
    if (!x.can_run?.ok) { toast(reason(x.can_run?.why), "info"); return; }
    const press = uploadId(), files = x.files.length, line = (ic, text) => h("li", {}, icon(ic, 16), h("span", {}, text));
    const bad = h("p", { class: "note bad", role: "alert", hidden: true }), ok = button({ class: "primary", id: "run-ok", onclick: start }, icon("bolt", 18), t("run"));
    async function start() {
      if (ok.classList.contains("waiting")) return;
      ok.classList.add("waiting"); ok.setAttribute("aria-busy", "true"); bad.hidden = true;
      try { await call("run", { task: x.id, rev: x.rev, project: x.project, press, confirm: true }); d.close(); toast(t("taskSent")); }
      catch (e) {
        if (e.code) { d.close(); fail(e); return; }
        ok.classList.remove("waiting"); ok.removeAttribute("aria-busy"); bad.textContent = wrong(e); bad.hidden = false;  // the same press again
      }
    }
    const d = sheet("task-sheet", t("taskRunAsk"),
      h("div", { class: "task-what" }, projectIcon(x.project, 18), h("span", {}, h("strong", { dir: "auto" }, x.title), h("small", {}, h("bdi", {}, x.project)))),
      h("ul", { class: "task-facts" }, line("chat", files ? count("taskGoesFile", "taskGoesFiles", files) : t("taskGoes")), line("lock", t("taskLocks")), x.runs.length && newest(x).state === "failed" ? line("history", t("taskGoesAgain")) : null),
      bad, h("div", { class: "actions" }, button({ id: "run-cancel", onclick: () => d.close() }, t("cancel")), ok));
    $("#run-cancel", d).focus();
  }

  $("#btn-task-back").onclick = () => desk() ? listOff(false) : goBack();  // on a computer: only while the list is hidden
  $("#btn-new-task").onclick = () => { go("new"); title.focus(); };
  $("#task-search").oninput = () => { kept.clear(); drawList(); };
  $("#task-project").onclick = () => projectSheet();
  $("#btn-task-archive").onclick = async () => { if (await saved()) tryCall("archive", { task: one.id }, "archivedDone"); };
  $("#btn-task-remove").onclick = async () => {
    const x = one; if (!await ask(t("taskRemoveAsk", { name: x.title }), t("delete"), true)) return;
    if (!await tryCall("remove", { task: x.id, rev: one?.id === x.id ? one.rev : x.rev }, "taskRemoved")) return;
    forget(x.id); if (list) list = list.filter((y) => y.id !== x.id);
    if (S.task === x.id && S.view === "task") { cur = null; show("tasks", "tab"); } else drawList();
  };
  codeCopy($("#task-runs"));
  document.addEventListener("visibilitychange", () => { if (visible()) load(); else if (cur) save(); });

  /** CON-585: the message a run sent to its project's chat: its text, and the mark that opens the task. */
  function message(text) {
    const m = /^\[Console task\][ \t]*([^\n]*)\n*/.exec(text || ""); if (!m) return null;
    const id = /\bw[0-9a-f]{16}\b/.exec(m[1])?.[0] || null, name = m[1].replace(/\b[wr][0-9a-f]{16}\b/g, "").trim();
    return { body: text.slice(m[0].length).replace(/^Attached file: [^\n]*\n?/gm, "").trimEnd(), mark: button({ class: "from-tasks", onclick: () => { S.task = id; show(id ? "task" : "tasks"); } }, icon("tasks", 14), h("span", { class: "button-label" }, t("fromTasks"), name ? [" · ", h("bdi", {}, name)] : "")) };
  }
  return { shown, redraw, message, row, runCard };
})();
