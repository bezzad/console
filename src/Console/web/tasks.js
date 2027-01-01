/* The owner's tasks (CON-574 to CON-598): a todo list, the page of one task, and the way to a run in its project. The console
   keeps the tasks; this page draws them, reads them again while they show, and sends each change with the `rev` it saw.
   One message box at the bottom writes all of it (CON-593): a new title on the list, the title or the description on a task.
   What is typed is kept on this device first and leaves it only when the console has it (CON-598). */
"use strict";
const Tasks = (() => {
  const zone = $("#task-zone"), form = $("#task-composer"), input = $("#task-input"), live = $("#task-live"), scroll = $("#task-scroll");
  let list = null, refresh = 3, loadError = "";  // GET /api/tasks: null until it came
  let one = null, seen = "";                     // the open task, and its row of the list when it was read
  let cur = null;                                // what the message box writes: a task's id, "new" for the list, null while Tasks is not open
  let timer = 0, turn = 0, filter = "all", states = new Map(), listed = false;
  const wants = new Map();                       // statuses on their way: a task's id and what the owner chose last
  const kept = new Map();                        // tasks changed while the list shows: the status that still says their place

  /* ---- words ---- */
  const LOOK = { queued: ["clock", "taskQueued", ""], running: ["pulse", "taskRunning", "work"], question: ["chat-wait", "taskAsks", "wait"],
    failed: ["pr-fail", "taskFailed", "failed"], done: ["check", "taskEnded", "done"] };
  const STATUS = [["todo", "fToDo"], ["doing", "fDoing"], ["done", "fDone"]], PICKS = [...STATUS, ["cancelled", "fCancelled"], ["archive", "fArchive"]];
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
  const locked = (x) => active(x) || x.rewriting;
  /** The status the page shows: what the owner pressed last, also before the console has it. */
  const wanted = (x) => active(x) ? undefined : wants.get(x.id);
  const statusOf = (x) => { const w = wanted(x); return w && w !== "archive" ? w : x.status; };
  /** What the status picker shows: the archive is one of its choices, and the task keeps its status there (CON-591). */
  const pickOf = (x) => wanted(x) ?? (x.archived ? "archive" : x.status);

  /* ---- the console ---- */
  /** A row of the list from a whole task; it has no `search`, so the old one stays until the list is read again. */
  const rowOf = ({ text, files, previous, can_undo, runs, ...x }, old) => ({ search: old?.search || "", file_count: files.length, ...x });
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
  const find = (id) => id === cur && one || list?.find((x) => x.id === id);
  /** A change goes again on top of a change from another device, unless that one is `mine` to ask about. */
  async function put(id, more, what = "edit", mine = () => false) {
    for (let again = false; ; again = true) {
      try { return await call(what, { task: id, rev: find(id)?.rev, ...more }); } catch (e) { if (again || e.code !== "changed" || mine(e.data.task)) throw e; }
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
    if (loadError || !list) return;
    for (const id of drafts.keys()) if (id !== "new" && list.some((x) => x.id === id)) save(id);
    addWaiting();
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
    $("#view-tasks").classList.toggle("none", none); $("#btn-task-search").hidden = none;
    drawFilters();
    if (!list) { fill($("#tasks"), loadError, () => loadError ? loadFailed() : null); return; }
    const rows = list.filter((x) => FILTERS[filter][1](x) && (!q || [x.search, x.title, x.project].join("\n").toLowerCase().includes(q))).sort((a, b) => b.created - a.created);
    const open = rows.filter((x) => placeOf(x) !== "done"), over = rows.filter((x) => placeOf(x) === "done");
    fill($("#tasks"), [none, S.view === "task" && S.task, S.st?.projects, ...rows.map((x) => [x.id, x.title, statusOf(x), pickOf(x), placeOf(x), x.state, x.rewriting, x.project, x.file_count])], () =>
      none ? h("div", { class: "tasks-none" }, icon("tasks", 34), h("h1", {}, t("tasksNone")), h("p", { class: "note" }, t("tasksNoneHint")))
      : !rows.length ? h("p", { class: "empty" }, t("tasksNoMatch"))
      : [open.length && h("section", { class: "task-group", "data-group": "open", "aria-label": t("tasks") }, ...open.map((x) => row(x))),
        over.length && h("section", { class: "task-group", "data-group": "done", "aria-labelledby": "task-done-head" }, h("h3", { class: "list-label", id: "task-done-head" }, t("fDone")), ...over.map((x) => row(x)))]);
  }
  const loadFailed = () => h("div", { class: "empty" }, h("p", { class: "note bad" }, loadError), button({ class: "small", onclick: () => { loadError = ""; drawList(); draw(); load(); } }, t("tryAgain")));
  /** The native picker of a status; an archived task goes back to the list with any other choice (CON-596). */
  const picks = () => PICKS.flatMap(([id, name]) => [id === "archive" && h("hr"), h("option", { value: id }, t(name))]).filter(Boolean);
  function picker(x, demo) {
    const el = h("select", { class: "task-status", "data-status": pickOf(x), "data-focus": "status-" + x.id, "aria-label": `${t("taskStatus")}: ${x.title}`, title: locked(x) ? t("taskLocks") : null, disabled: locked(x), onchange: demo ? null : () => setStatus(x.id, el.value) }, ...picks());
    el.value = pickOf(x); return el;
  }
  /** One row: the circle ticks the task, its title opens it. demo: the gallery's, inert. */
  function row(x, demo) {
    const on = !demo && S.view === "task" && S.task === x.id, status = statusOf(x), off = locked(x);
    const [ic, word, tone] = ["queued", "running", "question", "failed"].includes(x.state) ? LOOK[x.state] : [];
    const more = [word && h("span", { class: "task-state " + tone }, icon(ic, 14), t(word)), x.project && h("span", { class: "task-in" }, projectIcon(x.project, 14), h("bdi", {}, x.project)),
      x.file_count && h("span", {}, icon("clip", 14), L.num(x.file_count))].filter(Boolean);
    return h("div", { class: "task-item" + (on ? " on" : ""), "data-task": x.id, "data-status": status, "data-state": x.state },
      button({ class: "task-check", role: "checkbox", "aria-checked": String(status === "done"), "aria-label": x.title, title: t(off ? "taskLocks" : status === "done" ? "taskUntick" : "taskTick"), "aria-disabled": off ? "true" : null, "data-focus": "tick-" + x.id, onclick: demo ? null : () => tick(x.id) },
        h("span", { class: "task-ring" }, icon("check", 14))),
      button({ class: "task-open", "aria-current": on ? "true" : null, "data-focus": "open-" + x.id, onclick: demo ? null : () => go(x.id) },
        h("span", { class: "sess-title", dir: "auto" }, x.title), more.length ? h("span", { class: "task-more" }, ...more) : null),
      picker(x, demo));
  }
  const go = (id) => { S.task = id; show("task"); };
  const tick = (id) => { const x = find(id); if (x) setStatus(id, statusOf(x) === "done" ? "todo" : "done"); };
  /** CON-596: the choice shows at once and its row keeps its place. A press while one is on its way only says where it must end. */
  async function setStatus(id, to, place = true) {
    const x = find(id); if (!x) return;
    if (locked(x)) { toast(reason(active(x) ? "locked" : "rewriting"), "info"); return; }
    if (!place) kept.delete(id); else if (!kept.has(id)) kept.set(id, placeOf(x));
    const going = wants.has(id);
    wants.set(id, to); drawList(); draw();
    if (going) return;
    try {
      for (let now; (now = find(id)) && (now.archived ? "archive" : now.status) !== (to = wants.get(id));) await (to === "archive" ? put(id, {}, "archive") : put(id, { status: to }));
      if (to === "archive") toast(t("archivedDone"));
    } catch (e) { fail(e); }
    wants.delete(id); drawList(); draw();
  }

  /* ---- what is not saved yet (CON-598): it stays on this device, per task ---- */
  const drafts = new Map(), KEY = "task.draft.";
  /** What is typed for one place. Of the list: `title` and the files of the next task. Of a task: `title` and `text` that are not
      saved, `field`: the one in the message box, and files that wait to join it. */
  function draft(key = cur) {
    if (!key) return null;
    if (!drafts.has(key)) {
      const d = { files: [], ...store.get(KEY + key, {}) };
      if (key !== "new") d.field = pending(d);
      else if (!d.title) { d.title = d.text || undefined; d.text = undefined; }  // an older page had a field for each
      drafts.set(key, d);
    }
    return drafts.get(key);
  }
  /** The words that wait for the check. An older page's note has no `base`: it joins the description by itself (settle). */
  const pending = (d) => d.text !== undefined && d.base !== undefined && !d.auto ? "text" : d.title !== undefined ? "title" : undefined;
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("ac." + KEY)) draft(k.slice(3 + KEY.length)); } catch { /* a browser that keeps nothing */ }  // also of a task that is not open
  const forget = (id) => { drafts.delete(id); store.del(KEY + id); };
  const changed = (d) => ["title", "text", "status", "project"].some((k) => d[k] !== undefined) || d.files.length > 0 || !!d.waits?.length;
  /** On the device: the words, and the files that are up. */
  function keep(key = cur) {
    const d = drafts.get(key); if (!d) return;
    if (!changed(d)) { store.del(KEY + key); return; }
    store.set(KEY + key, { ...d, sending: undefined, held: undefined, refused: undefined, files: d.files.filter((f) => f.id).map(({ id, name, kind, image, link }) => ({ id, name, kind, image, link })) });
  }
  /** As the console keeps them: a description of blanks is none, a title is one line without control characters. */
  const tidyText = (s) => s.trim() ? s : "";
  const tidyTitle = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim();
  /** What the console has now is no change any more. `base` is the description the owner typed on, `sent` the one on its way,
      `auto` one that needs no check. */
  function settle(x) {
    const d = drafts.get(x.id); if (!d) return;
    if (d.text !== undefined && d.base === undefined) {  // the message box of an older page: its note comes after the description
      const note = [d.before?.text, d.text].filter((s) => s?.trim()).join("\n\n");
      Object.assign(d, { base: x.text, text: [x.text, x.text.includes(note) ? "" : note].filter(Boolean).join("\n\n"), auto: true, title: undefined, before: undefined, edit: undefined, entry: undefined });
    }
    if (d.sent === x.text) d.base = x.text;
    if (d.text !== undefined && tidyText(d.text) === x.text) d.text = d.base = d.sent = d.auto = undefined;
    if (d.title !== undefined && tidyTitle(d.title) === x.title) d.title = undefined;
    if (d.status === x.status) d.status = undefined;
    if (d.project === (x.project || "")) d.project = undefined;
    d.files = d.files.filter((f) => !x.files.some((y) => y.id === f.id));
    keep(x.id);
  }
  const clash = (x, d) => d.text !== undefined && d.base !== x.text;
  const saves = new Map();
  /** What needs no check goes by itself: new files, and what an older page left. One save of a task at a time. */
  function save(id = cur) {
    if (!saves.has(id)) saves.set(id, send(id).catch(() => {}).finally(() => saves.delete(id)));
    return saves.get(id);
  }
  async function send(id) {
    const d = drafts.get(id); if (!d || id === "new" || !(d.files.some((f) => f.id) || d.auto || d.status || d.project !== undefined || d.text !== undefined && d.base === undefined)) return;
    let x = id === cur ? one : null;
    if (!x) { x = (await api("/api/task?id=" + encodeURIComponent(id))).task; settle(x); }
    for (let tries = 0; tries < 3 && !locked(x); tries++) {
      const body = {}, files = d.files.filter((f) => f.id && !f.failed);
      if (d.auto && !clash(x, d)) body.text = tidyText(d.text);
      if (d.status) body.status = d.status;
      if (d.project !== undefined) body.project = d.project;
      if (files.length) body.files = [...x.files, ...files].map((f) => f.id);
      const all = JSON.stringify(body);
      if (all === "{}" || all === d.refused) return;
      if (body.text !== undefined) { d.sent = body.text; keep(id); }
      try { x = (await call("edit", { task: id, rev: x.rev, ...body })).task; }  // more came meanwhile: once more
      catch (e) {
        if (e.code !== "changed") { if (e.code && !["locked", "rewriting", "no_task"].includes(e.code)) { d.refused = all; fail(e); } return; }
        x = e.data.task;
      }
    }
  }
  /** Rewrite and Run take what the console has, so nothing may wait here. */
  async function saved() {
    const d = draft();
    if (pending(d)) { toast(t(clash(one, d) ? "taskChoose" : "taskSaveFirst"), "info"); return false; }
    if (d.files.some((f) => f.busy)) { toast(t("taskFilesGoing"), "info"); return false; }
    if (changed(d)) await save();
    if (!changed(d)) return true;
    toast(t(d.files.some((f) => f.failed) ? "removeRefused" : "taskNoAnswer"), "error"); return false;
  }

  /* ---- the message box (CON-593): the same one on the list and on a task ---- */
  const box = { input, attach: $("#task-attach"), say: $("#task-attach-say"), get files() { return draft()?.files || []; }, set files(v) { const d = draft(); if (d) d.files = v; },
    closed: () => !cur || cur !== "new" && (!one || locked(one)), held: () => !!draft()?.held, release: () => { draft().held = false; draw(); renderAttach(box); }, idle: () => !cur || !changed(draft()),
    changed() {
      const d = draft(); if (!d) return;
      keep(); drawBox();
      if (cur !== "new") { save(); return; }
      if (!d.held || d.files.some((f) => f.busy)) return;
      box.release(); add();  // a refused file stays, and Add says so
    } };
  boxes.push(box);
  const place = { box: input, mic: $("#btn-task-mic"), menu: $("#task-mic-menu"), anchor: $("#task-mic-anchor"), ring: $("#task-speech-progress"), note: $("#task-mic-note"), form };
  // on a task with no field chosen, spoken words are its description; this runs before the button's own click
  place.anchor.addEventListener("click", (e) => { if (place.mic.contains(e.target) && place.menu.hidden && cur !== "new" && one && !draft().field) edit("text", false); }, true);
  Voice.wire(place);
  takesFiles(box, $("#btn-task-attach"), $("#task-file"), $("#task-camera"), $("#view-task"));
  /** The words of the box: of the next task, or of the field that is open. */
  const words = (d) => cur === "new" ? d.title ?? "" : d.field ? d[d.field] ?? one?.[d.field] ?? "" : "";
  input.oninput = () => {  // also after a photo, a dictated word, or when the keyboard opens
    if (input.getClientRects().length) growBox(input);
    const d = draft(), v = input.value; if (!d || v === words(d)) return;
    if (cur === "new") d.title = v || undefined;
    else if (!one || !d.field) return;
    else if (d.field === "title") d.title = v === one.title ? undefined : v;
    else if (v === one.text) d.text = d.base = d.sent = undefined;
    else { d.base ??= one.text; d.text = v; }
    keep(); drawBox();
  };
  input.onkeydown = (e) => {  // a title is one line: Enter adds or saves it, on a phone too
    if (cur !== "new" && draft()?.field === "text") enterSends(e);
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  };
  const submit = $("#btn-task-add");
  submit.addEventListener("mousedown", (e) => e.preventDefault());  // the box keeps the focus, so a phone's keyboard stays
  form.onsubmit = (e) => { e.preventDefault(); if (submit.disabled) return; if (cur === "new") add(); else commit(); };

  /** CON-576: each task has a name of this page's, so a press after a lost answer is the same one. The title stays in the box until
      the console has it, and the box takes the next one meanwhile. */
  async function add() {
    const d = draft("new"), typed = d.title, name = tidyTitle(typed || "");
    if (d.sending || d.held || !name) return;
    if (d.files.some((f) => f.failed)) { toast(t("removeRefused"), "error"); return; }
    input.focus({ preventScroll: true });
    if (d.files.some((f) => f.busy)) { d.held = true; draw(); renderAttach(box); return; }
    const files = d.files.slice(), again = d.tried;
    const body = { new: d.made ||= uploadId(), title: name, text: d.text || "", files: files.map((f) => f.id), ...(d.project && { project: d.project }), ...(d.status && { status: d.status }) };
    /** Takes this task out of the box; what was typed or attached after the press stays for the next one. */
    const leave = () => {
      if (d.title === typed) d.title = undefined;
      d.files = d.files.filter((f) => !files.includes(f)); d.text = d.project = d.status = d.made = d.tried = undefined;
    };
    d.sending = d.tried = true; keep("new"); drawBox();
    try {
      await sendWaiting(d);
      let { task } = await call("add", body);
      if (again && (task.title !== name || task.text !== tidyText(body.text) || task.files.map((f) => f.id).join() !== body.files.join())) {  // it has the older words of a lost press
        const { new: _, ...more } = body; ({ task } = await put(task.id, more));
      }
      leave();
      live.textContent = `${name}: ${t("taskAdded")}`; $("#tasks").scrollTop = 0;
      if (!$(`#tasks [data-task="${task.id}"]`)) toast(t("taskAdded"));  // a filter or a search hides it
    } catch (e) {
      if (e.code && !again) d.tried = undefined;
      if (d.title !== typed) {  // the next title is there already: this one goes later, or comes back before it
        leave();
        if (!e.code) (d.waits ||= []).push(body); else giveBack(d, body, files);
      }
      fail(e);
    }
    d.sending = false; keep("new");
    if (cur === "new") { draw(); renderAttach(box); }
  }
  /** Titles whose answer was lost while the next one was typed: each is still one task, by its name. */
  async function sendWaiting(d) {
    while (d.waits?.length) {
      try { await call("add", d.waits[0]); } catch (e) { if (!e.code) throw e; giveBack(d, d.waits[0], []); fail(e); }
      d.waits.shift(); keep("new");
    }
  }
  function giveBack(d, body, files) { d.title = [body.title, d.title].filter(Boolean).join("\n"); d.files = [...files, ...d.files]; }
  async function addWaiting() {
    const d = drafts.get("new"); if (!d?.waits?.length || d.sending) return;
    d.sending = true; try { await sendWaiting(d); } catch { /* the next reading tries again */ }
    d.sending = false; if (cur === "new") draw();
  }

  /** CON-593: the title or the description of this task comes into the box. */
  function edit(field, focus = true) {
    const d = draft(); if (!one || locked(one) || d.sending) return;
    if (d.field !== field) { Voice.leave(place); d.field = field; draw(); input.oninput(); }
    if (!focus) return;
    input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
  }
  /** Out of the box: saved or cancelled. Other words that wait take its place, so none is forgotten. */
  function close(id, field) {
    const d = draft(id); d[field] = undefined; if (field === "text") d.base = d.sent = d.auto = undefined;
    d.field = pending(d); keep(id);
    if (id !== cur) return;
    Voice.leave(place); draw(); input.oninput();
    if (!d.field) $("#task-" + field).focus({ preventScroll: true });
  }
  /** The check: one field, and only these words. */
  async function commit() {
    const id = cur, d = draft(), field = d?.field; if (!field || !one || d.sending) return;
    const typed = d[field], now = field === "title" ? tidyTitle(typed ?? one.title) : tidyText(typed ?? one.text);
    if (typed !== undefined && now !== one[field]) {
      if (field === "text" && clash(one, d)) { choose(); return; }
      d.sending = true; if (field === "text") d.sent = now;
      keep(id); drawBox();
      try { await put(id, { [field]: now }, "edit", (x) => field === "text" && x.text !== now && x.text !== d.base); }
      catch (e) { if (id === cur && one && clash(one, d)) choose(); else fail(e); return; }
      finally { d.sending = false; keep(id); if (id === cur) draw(); }
      if (d[field] !== undefined && d[field] !== typed) return;  // more was typed meanwhile
    }
    close(id, field);
  }
  const choose = () => { draw(); toast(t("taskChoose"), "info"); $("#task-conflict").scrollIntoView({ block: "nearest" }); };

  /* ---- the page of one task ---- */
  /** After show(): the parts of this place that are on the screen, read again. */
  function shown() {
    if (S.view === "task" && S.task === "new") { S.task = null; if (!desk()) return show("tasks", "tab"); }  // an older address
    const want = S.view === "task" ? S.task || "new" : S.view === "tasks" ? "new" : null, on = listOn("tasks"), home = $(S.view === "tasks" ? "#view-tasks" : "#view-task");
    if (!on || !listed) kept.clear();  // a changed row goes to its place when the list is opened again
    listed = on;
    if (want && zone.parentElement !== home) home.append(zone);  // one box: under the list on a phone, beside it on a computer
    if (cur !== want) {
      if (cur) { save(); Voice.leave(place); keep(); }
      cur = want; one = null; seen = loadError = ""; scroll.scrollTop = 0; popTask(false);
      if (cur) { draft().held = false; draw(); }  // its own words first: renderAttach reads the field
      renderAttach(box);
    }
    if (!visible()) { clearTimeout(timer); return; }
    drawList(); draw(); load();
  }
  function redraw() { if (visible()) { drawList(); draw(); } }
  function draw() {
    if (!cur) return;
    const x = one, d = draft(), fresh = cur === "new", work = !!x && active(x), off = !x || locked(x);
    $("#view-task").classList.toggle("fresh", fresh); $("#task-acts").hidden = !x;
    $("#task-page").hidden = !x; fill($("#task-load"), [!fresh && !x && loadError], () => !fresh && !x && loadError ? loadFailed() : null);
    drawBox();
    if (!x) return;
    const title = $("#task-title"), text = $("#task-text");
    if (title.textContent !== x.title) title.textContent = x.title;
    title.disabled = text.disabled = off; title.title = off ? "" : t("taskEditTitle");
    title.classList.toggle("on", d.field === "title"); text.classList.toggle("on", d.field === "text"); text.classList.toggle("empty", !x.text);
    fill(text, [x.text], () => [h("span", { class: "task-words", dir: x.text ? "auto" : null }, x.text || t("taskNoText")), icon("edit", 18)]);
    const status = $("#task-status"); fill(status, [], picks);
    status.value = status.dataset.status = pickOf(x); status.disabled = off; status.title = off ? t("taskLocks") : "";
    drawMenu(x, off);
    const now = $("#task-now"), last = newest(x); now.hidden = !work;
    fill(now, work && x, () => work ? [runCard(x, last), threadCards(last, x), h("p", { class: "note" }, t("taskLocks"))] : null);
    const other = $("#task-conflict"); other.hidden = off || !clash(x, d);
    fill(other, other.hidden || x.text, () => other.hidden ? null : [h("p", {}, t("taskOther")), h("div", { class: "task-theirs", dir: "auto" }, x.text || "—"), h("div", { class: "actions" },
      button({ class: "small", id: "task-other", onclick: () => close(cur, "text") }, t("taskTheirs")),
      button({ class: "small primary", id: "task-mine", onclick: () => { const d = draft(); d.base = one.text; keep(); draw(); if (d.auto) save(); else { d.field = "text"; commit(); } } }, t("taskMine")))]);
    fill($("#task-files"), [x.files, off], () => {
      const all = x.files.map((f) => [fileKind(f) === "image", fileEl(f, off)]), part = (pic) => all.filter(([p]) => p === pic).map(([, el]) => el);
      return ["task-photos", "task-docs"].map((cls, i) => part(!i).length ? h("div", { class: cls }, ...part(!i)) : null);
    });
    const pick = $("#task-project"); pick.disabled = off;
    fill(pick, [x.project, S.st?.projects], () => [x.project ? projectIcon(x.project, 16) : null, h("span", { class: "button-label" }, x.project ? h("bdi", {}, x.project) : t("chooseProject"))]);
    drawRewrite(x, off);
    const over = x.runs.filter((r) => ["done", "failed"].includes(r.state)).sort((a, b) => b.at - a.at), cards = over.map((r) => runCard({ ...x, state: r.state, why: r.why }, r));
    fill($("#task-runs"), [over, S.st?.projects?.length], () => [cards[0], cards.length > 1 && h("details", { class: "task-old" }, h("summary", {}, t("taskOldRuns", { n: L.num(cards.length - 1) })), ...cards.slice(1))]);
  }
  /** The message box: its words, what they are for, and its one button: + on the list, a check on a task. */
  function drawBox() {
    const d = draft(), fresh = cur === "new", x = one, off = !fresh && (!x || locked(x)), field = fresh ? "" : d.field, v = words(d);
    if (input.value !== v) { input.value = v; if (input.getClientRects().length) growBox(input); }
    input.readOnly = off || !!d.held || !fresh && !field;
    const name = !field ? "" : t(field === "title" ? "taskEditTitle" : x && !x.text ? "taskAddText" : "taskEditText");
    input.placeholder = t(fresh ? "taskNewPh" : field === "title" ? "taskTitle" : field ? "taskWritePh" : x && locked(x) ? "taskLocks" : "taskEditPh");
    input.setAttribute("aria-label", name || input.placeholder); input.enterKeyHint = field === "text" ? "enter" : "done";
    $("#task-editing").hidden = !field; $("#task-editing-name").textContent = name;
    const ends = (off || !!d.held) && !place.mic.disabled; place.mic.disabled = off || !!d.held; if (ends) Voice.leave(place);  // no spoken word comes into a locked task
    $("#btn-task-attach").disabled = off;
    fill(submit, [fresh], () => icon(fresh ? "plus" : "check"));
    submit.title = t(fresh ? "taskAdd" : "save"); submit.setAttribute("aria-label", submit.title);
    submit.disabled = off || (fresh || field === "title" ? !tidyTitle(v) : !field || !tidyText(v) && !x.text);
    submit.classList.toggle("waiting", !!d.sending); submit.setAttribute("aria-busy", String(!!d.sending));
  }
  /** CON-580, CON-581: one button: Rewrite, and after it Undo until the description changes. */
  function drawRewrite(x, off) {
    const go = $("#btn-rewrite"), undo = !!x.can_undo, steps = $("#task-steps");
    fill(go, [undo], () => icon(undo ? "undo" : "sparkle")); go.disabled = off;
    go.title = t(undo ? "taskUndo" : "taskRewrite"); go.setAttribute("aria-label", go.title);
    steps.hidden = !x.rewriting && !x.rewrite_error;
    fill(steps, [x.rewriting, x.rewrite_error], () => x.rewriting
      ? h("div", { class: "task-busy" }, h("span", { class: "task-mark running", "aria-hidden": "true" }), h("span", {}, t("taskReading")), button({ class: "small", id: "btn-rewrite-cancel", onclick: stopRewrite }, t("cancel")))
      : x.rewrite_error ? h("p", { class: "note bad" }, rewriteWhy(x)) : null);
  }
  /** ⋯: Run and Delete; both ask first. */
  function drawMenu(x, off) {
    const { ok, why } = x.can_run || {}, failed = x.runs.length && newest(x).state === "failed";
    $("#btn-task-more").disabled = off; if (off) popTask(false);
    fill($("#task-more"), [ok, why, x.project, failed], () => [
      button({ class: "menu-row", role: "menuitem", id: "btn-run", "aria-disabled": ok ? null : "true", "aria-describedby": ok ? null : "task-why", onclick: () => { if (one.can_run?.ok) popTask(false, true); runSheet(); } }, icon("bolt", 18), failed ? t("runAgain") : x.project ? named("runIn", x.project) : t("run")),
      ok ? null : h("p", { class: "note", id: "task-why" }, reason(why)),
      button({ class: "menu-row danger-text", role: "menuitem", id: "btn-task-remove", onclick: () => { popTask(false, true); removeTask(); } }, icon("trash", 18), t("removeTask"))]);
  }
  /** Opens or closes ⋯; back: the focus goes to its button, so a dialog opened from it gives it back there. */
  function popTask(open, back) { setPopover($("#btn-task-more"), $("#task-more"), open); if (back) $("#btn-task-more").focus(); }
  const newest = (x) => [...x.runs].sort((a, b) => b.at - a.at)[0];
  /** One file of the task, a photo of the grid or a row; it opens with Download, Share and Remove. */
  const fileEl = (f, off) => fileKind(f) === "image"
    ? button({ class: "task-file photo", "aria-label": f.name, title: f.name, "data-focus": "file-" + f.id, onclick: () => viewFile(f, off) }, h("img", { src: fileUrl(f, true), alt: "", loading: "lazy" }))
    : button({ class: "task-file", "data-focus": "file-" + f.id, onclick: () => viewFile(f, off) }, h("span", { class: "file-ico" }, fileIcon(f)), h("span", { class: "file-body" }, h("bdi", { class: "file-name" }, f.name), fileMeta(f)));
  function viewFile(f, off) {
    const kind = fileKind(f);
    if (kind === "image") viewImage(f); else if (kind === "pdf") viewPdf(f);
    else dialog([h("div", { class: "file-head" }, h("span", { class: "file-ico" }, fileIcon(f)), h("div", { class: "file-body" }, h("bdi", { class: "file-name" }, f.name), fileMeta(f))), fileActions(f)], [{ value: "", label: t("close"), cls: "primary" }], "file-view task-file-view");
    const view = $$("dialog.file-view").at(-1), id = one.id;
    if (!off) $(".file-actions", view).append(button({ class: "small task-file-drop", onclick: () => { view.close(); dropOut(id, f); } }, icon("trash", 16), t("remove")));
  }
  /** Taking a file out asks first; files that came meanwhile stay. */
  async function dropOut(id, f) {
    if (!await ask(t("taskFileAsk", { name: f.name }), t("remove"), true)) return;
    try {
      for (let again = false; ; again = true) {
        const x = id === cur && one || (await api("/api/task?id=" + encodeURIComponent(id))).task;
        try { await call("edit", { task: id, rev: x.rev, files: x.files.filter((y) => y.id !== f.id).map((y) => y.id) }); break; } catch (e) { if (again || e.code !== "changed") throw e; }
      }
      toast(t("taskFileGone"));
    } catch (e) { fail(e); }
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
  async function rewrite() {
    if (!await saved()) return;
    const id = one.id, n = one.files.length;
    if (await ask([t("taskRewriteAsk"), t("taskRewriteWhat"), n ? count("taskRewriteCostFile", "taskRewriteCostFiles", n) : t("taskRewriteCost")], t("taskRewriteDo"))) tryCall("rewrite", { task: id, rev: find(id)?.rev });
  }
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
    const id = one.id, mine = one.project || "", names = (S.st?.projects || []).filter((p) => !p.archived).map((p) => p.name);
    const pick = async (name) => { d.close(); if (mine !== name) try { await put(id, { project: name }); } catch (e) { fail(e); } };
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

  $("#btn-task-back").onclick = () => desk() && document.body.classList.contains("list-off") ? listOff(false) : goBack();
  $("#task-search").oninput = () => { kept.clear(); drawList(); };
  $("#btn-task-search").onclick = () => {
    const find = $("#task-find"), open = find.hidden, q = $("#task-search");
    setPopover($("#btn-task-search"), find, open);
    if (open) q.focus(); else if (q.value) { q.value = ""; q.oninput(); }
  };
  $("#task-title").onclick = () => edit("title");
  $("#task-text").onclick = (e) => { const s = getSelection(); if (s.isCollapsed || !e.currentTarget.contains(s.anchorNode)) edit("text"); };  // not after selecting words of it
  $("#btn-task-cancel").onclick = () => close(cur, draft().field);
  $("#task-status").onchange = (e) => setStatus(cur, e.target.value, false);
  $("#task-project").onclick = () => projectSheet();
  $("#btn-rewrite").onclick = () => one.can_undo ? undo() : rewrite();
  $("#btn-task-more").onclick = (e) => { e.stopPropagation(); popTask($("#task-more").hidden); };
  $("#task-more").onclick = (e) => e.stopPropagation();
  document.addEventListener("click", () => popTask(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#task-more").hidden) popTask(false, true); });
  async function removeTask() {
    const x = one; if (!await ask(t("taskRemoveAsk", { name: x.title }), t("delete"), true)) return;
    if (!await tryCall("remove", { task: x.id, rev: one?.id === x.id ? one.rev : x.rev }, "taskRemoved")) return;
    forget(x.id); if (list) list = list.filter((y) => y.id !== x.id);
    if (S.task === x.id && S.view === "task") { cur = null; show("tasks", "tab"); } else drawList();
  }
  // a toast stands above the box, never on it
  if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--task-zone-h", zone.offsetHeight + "px")).observe(zone);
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
