/* The owner's tasks (CON-574 to CON-595): the list, the page of one task, and the way to a run in its project. The console
   keeps the tasks; this page draws them, reads them again while they show, and sends each change with the `rev` it saw.
   The message box is the chat's own (chatBox in chat.js, Voice in voice.js), with this page's parts. */
"use strict";
const Tasks = (() => {
  const content = $("#task-content"), title = $("#task-title"), input = $("#task-input"), form = $("#task-composer"), live = $("#task-live");
  let list = null, refresh = 3, loadError = "";  // GET /api/tasks: null until it came
  let one = null, seen = "";                     // the open task, and its row of the list when it was read
  let cur = null;                                // whose draft the box holds: a task's id, "new", or null while no task shows
  let prompt = null;                             // the prompt in its editor: {text}
  let timer = 0, turn = 0, saving = 0, filter = "all", states = new Map(), drawn = "", toEnd = "";  // toEnd: where the next drawing starts: "top" (of a prompt) or "end"

  /* ---- words ---- */
  const LOOK = { open: ["", "", ""], queued: ["clock", "taskQueued", ""], running: ["pulse", "taskRunning", "work"], question: ["chat-wait", "taskAsks", "wait"],
    failed: ["pr-fail", "taskFailed", "failed"], done: ["check", "taskEnded", "done"] };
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
  const locked = (x) => x.archived || x.state === "done" || active(x);
  const filesOf = (entries) => entries.flatMap((e) => e.files || []);
  /** The entries the prompt in use stands for, and the ones that are read as they are. */
  const covered = (x) => x.prompt?.use ? x.entries.filter((e) => x.prompt.covers.includes(e.id)) : [];
  const shownEntries = (x) => x.entries.filter((e) => !covered(x).includes(e));

  /* ---- the console ---- */
  /** A row of the list from a whole task; it has no `search`, so the old one stays until the list is read again. */
  const rowOf = ({ entries, prompt: _, runs, ...x }, old) => ({ search: old?.search || "", entry_count: entries.length, file_count: filesOf(entries).length, ...x });
  /** What the console answered goes into the list and the page. An answer still on its way is older, so it is dropped. */
  function took(x) {
    turn++; plan();
    if (list) { const i = list.findIndex((y) => y.id === x.id); if (i < 0) list.push(rowOf(x)); else list[i] = rowOf(x, list[i]); }
    states.set(x.id, x.state);
    if (x.id === cur) hold(x);
    drawList();
  }
  function hold(x) {
    const was = one?.id === x.id && one.rewriting;
    one = x;
    if (was && !x.rewriting) toast(x.rewrite_error ? rewriteWhy(x) : t("taskRewritten"), x.rewrite_error ? "error" : "ok");
    if (locked(x) || x.rewriting) prompt = null;
    draw();
  }
  const rewriteWhy = (x) => known("taskRewrite_" + x.rewrite_error) || t("taskRewrite_failed");
  async function call(what, body) {
    saving++; drawSaved();
    try { const r = await api("/api/tasks/" + what, body); if (r.task) took(r.task); return r; }
    catch (e) { if (e.data?.task) took(e.data.task); if (e.code === "no_task") gone(body.task); throw e; }
    finally { saving--; drawSaved(); }
  }
  /** What went wrong, in words: by the console's code, its own words, or no answer at all. */
  const wrong = (e) => e.code ? known("taskNo_" + e.code) || e.message : e.data ? e.message : t("taskNoAnswer");
  const fail = (e) => toast(wrong(e), "error");
  /** A call whose failure is only said. */
  const tryCall = async (what, body, ok) => { try { await call(what, body); if (ok) toast(t(ok)); return true; } catch (e) { fail(e); return false; } };
  /** A title or a project is what the owner set last, so it goes again on top of a change from another device. */
  async function edit(more) {
    const task = one.id;
    for (let again = false; ; again = true) {
      try { await call("edit", { task, rev: one.rev, ...more }); return; }
      catch (e) { if (!again && e.code === "changed" && one?.id === task && !locked(one) && !one.rewriting) continue; fail(e); draw(); return; }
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
  }
  async function loadOne(mine) {
    const id = cur;
    try { const { task } = await api("/api/task?id=" + encodeURIComponent(id)); if (mine === turn && cur === id) hold(task); }
    catch (e) { if (e.code !== "no_task") throw e; if (cur === id) gone(id); }
  }
  /** Removed on another device, or an old link. */
  function gone(id) {
    drafts.delete(id); store.del("task.draft." + id);
    if (list) list = list.filter((x) => x.id !== id);
    if (S.task !== id) return drawList();
    if (S.view !== "task") { S.task = null; return; }
    toast(t("taskGone"), "info"); show("tasks", "tab");
  }
  /** A change of state is said once, with its task's title (CON-595). */
  function tell(rows) {
    const news = rows.filter((x) => states.has(x.id) && states.get(x.id) !== x.state && LOOK[x.state]?.[1])
      .map((x) => `${x.title}: ${[t(LOOK[x.state][1]), x.state === "failed" && failedWhy(x.why)].filter(Boolean).join(". ")}`);
    states = new Map(rows.map((x) => [x.id, x.state]));
    if (news.length) live.textContent = news.join(" · ");
  }

  /** Draws a part again; the focus stays on the same control of it. */
  function fill(el, ...nodes) {
    const now = document.activeElement, key = !el.contains(now) || now === el ? "" : now.id ? "#" + now.id : now.dataset.focus ? `[data-focus="${now.dataset.focus}"]` : "";
    el.replaceChildren(...nodes.flat().filter(Boolean));
    if (key) $(key, el)?.focus({ preventScroll: true });
  }

  /* ---- the list (CON-592) ---- */
  const GROUPS = [["needs", "taskNeeds", (x) => ["failed", "question"].includes(x.state)], ["running", "fRunning", (x) => ["queued", "running"].includes(x.state)],
    ["open", "fToDo", (x) => x.state === "open"], ["done", "fDone", (x) => x.state === "done"]];
  const FILTERS = { all: ["fAll", (x) => !x.archived], open: ["fToDo", (x) => !x.archived && ["open", "failed"].includes(x.state)], running: ["fRunning", (x) => !x.archived && active(x)],
    done: ["fDone", (x) => !x.archived && x.state === "done"], archived: ["fArchive", (x) => x.archived] };
  function drawFilters() {
    segments($("#task-filters"), Object.entries(FILTERS).map(([id, [name]]) => [id, t(name)]), filter, (id) => { filter = id; drawFilters(); drawList(); $(`#task-filters [data-filter="${id}"]`).focus(); });
  }
  function drawList() {
    if (!listOn("tasks")) return;
    const none = !!list && !list.length, q = $("#task-search").value.trim().toLowerCase();
    $("#view-tasks").classList.toggle("none", none); $("#btn-new-task").classList.toggle("primary", none);
    if (!list) { fill($("#tasks"), loadError ? loadFailed() : null); return; }
    const rows = list.filter((x) => FILTERS[filter][1](x) && (!q || [x.search, x.title, x.project].join("\n").toLowerCase().includes(q)))
      .sort((a, b) => b.updated - a.updated || b.created - a.created);
    fill($("#tasks"), none ? h("div", { class: "tasks-none" }, icon("tasks", 34), h("h1", {}, t("tasksNone")), h("p", { class: "note" }, t("tasksNoneHint")))
      : !rows.length ? h("p", { class: "empty" }, t("tasksNoMatch"))
      : GROUPS.map(([id, name, of]) => [id, t(name), rows.filter(of)]).filter(([, , xs]) => xs.length).map(([id, name, xs]) =>
        h("section", { class: "task-group sessions", "data-group": id, "aria-labelledby": "task-group-" + id }, h("h3", { class: "list-label", id: "task-group-" + id }, name), ...xs.map((x) => row(x)))));
  }
  const loadFailed = () => h("div", { class: "empty" }, h("p", { class: "note bad" }, loadError), button({ class: "small", onclick: () => { loadError = ""; drawn = ""; draw(); load(); } }, t("tryAgain")));
  /** One row: the button that opens the task, then its lightning, Archive when it is done, or the way in. demo: the gallery's, inert. */
  function row(x, demo) {
    const name = x.title || t("newTask"), on = !demo && S.view === "task" && S.task === x.id, off = !x.can_run?.ok && "task-off-" + x.id;
    const [ic, word, tone] = LOOK[x.state] || LOOK.open, press = (act) => demo ? null : act;
    const line = x.state === "question" ? x.ask?.text : x.state === "failed" ? failedWhy(x.why) : "";
    const act = (ic, label, cls, onclick, more) => button({ class: "icon-btn " + cls, title: label, "aria-label": label + ": " + name, "data-focus": "act-" + x.id, onclick: press(onclick), ...more }, icon(ic));
    const end = !x.archived && ["open", "failed"].includes(x.state)
      ? [act("bolt", t("run"), "task-bolt", () => runSheet(x), off && { "aria-disabled": "true", "aria-describedby": off }), off && h("span", { id: off, hidden: true }, reason(x.can_run?.why))]
      : x.state === "done" && !x.archived ? [act("archive", t("archive"), "task-arch", () => tryCall("archive", { task: x.id }, "archivedDone"))]
      : [h("span", { class: "task-next", "aria-hidden": "true" }, icon("next", 16))];
    return h("div", { class: "card sess task-item" + (on ? " on" : "") + (x.archived ? " arch" : ""), "data-task": x.id, "data-state": x.state },
      button({ class: "task-open", "data-focus": "open-" + x.id, "aria-current": on ? "true" : null, onclick: press(() => go(x.id)) },
        h("span", { class: "sess-title", dir: "auto" }, name),
        line ? h("span", { class: "sess-preview", dir: "auto" }, line) : null,
        h("span", { class: "sess-row" },
          h("span", { class: "task-state sess-state " + tone }, h("span", { class: "task-dot " + (x.state === "done" ? "task-check" : x.state) }, ic ? icon(ic, x.state === "done" ? 12 : 18) : null), word ? h("span", {}, t(word)) : null),
          x.project ? h("span", { class: "sess-sig" }, projectIcon(x.project, 14), h("bdi", { class: "proj-name" }, x.project)) : h("span", { class: "sess-sig none" }, t("noProject")),
          h("span", { class: "task-meta" }, L.ago(x.updated)),
          x.file_count ? h("span", { class: "task-meta" }, icon("clip", 12), L.num(x.file_count)) : null)),
      ...end);
  }
  const go = (id) => { S.task = id; show("task"); };

  /* ---- the box (CON-593): what is not sent stays on this device, per task ---- */
  const drafts = new Map();
  const blank = () => ({ text: "", files: [] });
  function draft(key = cur) {
    if (!key) return null;
    if (!drafts.has(key)) drafts.set(key, { ...blank(), ...store.get("task.draft." + key, {}) });
    return drafts.get(key);
  }
  /** On the device: the words, and the files that are up. */
  function keep(key = cur) {
    const d = drafts.get(key); if (!d) return;
    const part = ({ text, files, voice, entry, tried }) => ({ text, voice, entry, tried, files: files.filter((f) => f.id).map(({ id, name, kind, image, link }) => ({ id, name, kind, image, link })) });
    const kept = part(d);
    if (kept.text || kept.files.length || d.title || d.project || d.edit) store.set("task.draft." + key, { ...kept, made: d.made, title: d.title, project: d.project, edit: d.edit, before: d.before && part(d.before) });
    else store.del("task.draft." + key);
  }
  const box = { input, attach: $("#task-attach"), say: $("#task-attach-say"), get files() { return draft()?.files || []; }, set files(v) { const d = draft(); if (d) d.files = v; },
    closed: () => !cur || form.hidden || input.readOnly, held: () => !!draft()?.held, release: () => { draft().held = false; drawBox(); renderAttach(box); },
    changed() {
      const d = draft(); if (!d) return;
      keep(); drawSteps();
      if (!d.held || d.files.some((f) => f.busy)) return;
      box.release(); send();  // a refused file stays, and Send says so
    } };
  boxes.push(box);
  const place = { box: input, mic: $("#btn-task-mic"), menu: $("#task-mic-menu"), anchor: $("#task-mic-anchor"), ring: $("#task-speech-progress"), note: $("#task-mic-note"), form,
    wrote: () => { const d = draft(); if (d) d.voice = true; } };
  Voice.wire(place);
  takesFiles(box, $("#btn-task-attach"), $("#task-file"), $("#task-camera"), $("#view-task"));
  input.onkeydown = enterSends;
  input.oninput = () => {
    growBox(input);
    const d = draft(); if (!d) return;
    d.text = input.value; if (!d.text.trim()) d.voice = false;
    keep(); drawSteps();
  };
  form.onsubmit = (e) => { e.preventDefault(); send(); };
  function putDraft() { const d = draft(); input.value = d.text; drawBox(); renderAttach(box); }
  const empty = (d) => !d.text.trim() && !d.files.length;
  /** The box goes to the task as one entry, or as the new words of the entry in it. True when the console has it. */
  async function send(wait = true) {
    const d = draft(), key = cur, x = one;
    if (!d || d.sending || d.held || empty(d) || form.hidden) return false;
    if (x?.rewriting) { toast(reason("rewriting"), "info"); return false; }
    if (d.files.some((f) => f.failed)) { toast(t("removeRefused"), "error"); return false; }
    if (d.files.some((f) => f.busy)) { if (wait) { d.held = true; drawBox(); renderAttach(box); } else toast(t("taskFilesGoing"), "info"); return false; }
    // the page names the entry and the new task, so a press after a lost answer is the same one (CON-576)
    d.entry ||= "e" + uploadId().slice(0, 16); if (key === "new") d.made ||= uploadId();
    const text = d.text.trim(), files = d.files.map((f) => f.id), again = d.tried, what = { entry: d.edit || d.entry, text, files };
    d.sending = d.tried = true; keep(); drawBox();
    try {
      let { task } = d.edit ? await call("entry/edit", { task: x.id, rev: x.rev, ...what })
        : await call("entry", { ...(x ? { task: x.id } : { new: d.made }), ...what, ...(d.voice && { voice: true }), ...(!x && d.title && { title: d.title }), ...(!x && d.project && { project: d.project }) });
      const has = task.entries.find((e) => e.id === what.entry);
      if (again && !d.edit && has && (has.text !== text || has.files.length !== files.length))  // it had the older words of a lost press
        ({ task } = await call("entry/edit", { task: task.id, rev: task.rev, ...what }));
      const next = d.edit && d.before ? { ...blank(), ...d.before } : blank();
      drafts.set(key, next); keep(key);
      if (cur !== key) return true;
      toEnd = "end";
      if (key === "new") { cur = S.task = task.id; history.replaceState(null, "", "#tasks/" + task.id); hold(task); drawList(); }
      putDraft(); draw();
      return true;
    } catch (e) {
      d.sending = false; if (e.code) d.tried = false;  // refused, so nothing was taken
      fail(e); return false;
    } finally { if (cur === key) drawBox(); }
  }
  /** What is still in the box goes first, so a rewrite or a run never misses it. */
  const flush = async () => empty(draft()) && !draft().edit ? true : send(false);
  function editEntry(e) {
    const d = draft(); if (d.edit) endEdit();
    const { text, files, voice, entry, tried } = d;
    Object.assign(d, { before: { text, files, voice, entry, tried }, edit: e.id, text: e.text, voice: false,
      files: e.files.map((f) => ({ id: f.id, name: f.name, kind: f.kind, link: f.link, ...(fileKind(f) === "image" && { image: fileUrl(f, true) }) })) });
    keep(); putDraft(); draw(); input.focus();
  }
  function endEdit() { const d = draft(); drafts.set(cur, { ...blank(), ...d.before }); keep(); putDraft(); }

  /* ---- the page of one task ---- */
  /** After show(): the parts of this place that are on the screen, read again. */
  function shown() {
    const want = S.view === "task" ? S.task || "new" : null;
    if (cur !== want) {
      if (cur) { title.blur(); Voice.leave(place); const d = draft(); d.held = false; keep(); }
      cur = want; one = prompt = null; seen = drawn = loadError = ""; toEnd = "top";
      if (cur) putDraft(); else { input.value = ""; renderAttach(box); }
    }
    if (!visible()) { clearTimeout(timer); return; }
    drawFilters(); drawList(); draw(); load();
  }
  function redraw() { drawn = ""; if (visible()) { drawFilters(); drawList(); draw(); } }
  function draw() {
    if (!cur) return;
    const x = one, d = draft(), fresh = cur === "new", lock = !fresh && (!x || locked(x) || x.rewriting), project = x ? x.project : d.project;
    if (d.edit && x && !shownEntries(x).some((e) => e.id === d.edit)) {  // its entry went on another device: the words stay, as a new one
      const { before = blank() } = d;
      Object.assign(d, { text: [before.text, d.text].filter(Boolean).join("\n"), files: [...before.files, ...d.files], entry: before.entry, edit: undefined, before: undefined });
      keep(); putDraft();
    }
    if (document.activeElement !== title || lock) title.value = x ? x.title : d.title || "";
    title.readOnly = lock;
    $("#task-tile").replaceChildren(project ? projectIcon(project, 20) : h("span", { class: "task-blank" }, icon("folder", 18)));
    const pick = $("#task-project");
    pick.disabled = lock; pick.classList.toggle("none", !project); pick.hidden = !fresh && !x;
    pick.setAttribute("aria-label", t("taskProject") + ": " + (project || t("noProject")));
    pick.replaceChildren(project ? h("bdi", {}, project) : t("chooseProject"), ...(lock ? [] : [icon("down", 14)]));
    $("#btn-task-archive").hidden = !x || x.archived || x.state !== "done";
    $("#btn-task-remove").hidden = !x || x.rewriting || !(x.archived || ["open", "failed"].includes(x.state));
    form.hidden = !fresh && (!x || locked(x));
    input.placeholder = t(fresh || !x?.entries.length ? "taskWrite" : "taskMore"); input.setAttribute("aria-label", input.placeholder);
    const now = $("#task-now"); now.hidden = !x || x.archived || !active(x);
    fill(now, now.hidden ? null : runCard(x, newest(x)));
    form.parentElement.hidden = form.hidden && now.hidden;
    drawBox(); drawSteps(); drawSaved(); drawContent(x);
  }
  function drawBox() {
    const d = draft(), send = $("#btn-task-send"), bar = $("#task-editing"); if (!d) return;
    input.readOnly = !!d.sending || !!d.held;
    send.classList.toggle("waiting", !!d.sending); if (d.sending) send.setAttribute("aria-busy", "true"); else send.removeAttribute("aria-busy");
    send.title = t(d.edit ? "save" : "taskAdd"); send.setAttribute("aria-label", send.title); send.replaceChildren(icon(d.edit ? "check" : "plus"));
    bar.hidden = !d.edit || form.hidden;
    fill(bar, d.edit ? [icon("edit", 18), h("span", {}, t("taskEditing")), iconButton("x", t("cancel"), () => { endEdit(); draw(); input.focus(); })] : null);
  }
  function drawSteps() {
    const x = one, d = draft(), steps = $("#task-steps"), go = $("#btn-run"), again = $("#btn-rewrite"), why = $("#task-why");
    steps.hidden = !x || locked(x) || !x.entries.length;
    if (steps.hidden) return;
    const { ok, why: code } = x.can_run || {}, off = (el, on) => on ? el.setAttribute("aria-disabled", "true") : el.removeAttribute("aria-disabled");
    off(go, !ok); go.classList.toggle("primary", !!ok && empty(d));
    go.replaceChildren(icon("bolt", 18), x.state === "failed" ? h("span", { class: "button-label" }, t("runAgain")) : x.project ? named("runIn", x.project) : h("span", { class: "button-label" }, t("run")));
    why.hidden = !!ok; why.textContent = ok ? "" : reason(code);
    off(again, x.rewriting); again.classList.toggle("waiting", !!x.rewriting);
    const words = t(x.rewriting ? "taskRewriting" : "taskRewrite"), cut = x.rewriting ? -1 : words.indexOf(" ");  // a narrow screen shows only the first word
    again.replaceChildren(icon("sparkle", 18), h("span", { class: "button-label" }, cut < 0 ? words : [words.slice(0, cut), h("span", { class: "long" }, words.slice(cut))])); again.setAttribute("aria-label", words);
  }
  function drawSaved() {
    const el = $("#task-saved"); el.hidden = !one || locked(one) || !!one.rewriting;
    el.textContent = t(saving ? "taskSaving" : "taskSaved");
  }
  const newest = (x) => [...x.runs].sort((a, b) => b.at - a.at)[0];
  const timeLine = (at) => h("div", { class: "time-sep", role: "separator" }, h("span", {}, dayName(at)));
  function drawContent(x) {
    const now = JSON.stringify([L.lang, cur, prompt ? "edit" : x, loadError, S.st?.projects?.length]);
    if (now === drawn) return;
    drawn = now;
    const at = content.scrollTop, nodes = [];
    content.classList.toggle("rewriting", !!x?.rewriting);
    if (cur !== "new" && !x) nodes.push(loadError ? loadFailed() : null);
    else if (!x?.entries.length && !x?.runs.length) nodes.push(h("div", { class: "chat-empty task-hello" }, h("span", { class: "chat-empty-icon" }, icon("tasks", 34)), h("h1", {}, t("taskHello")), h("p", { class: "note" }, t("taskHelloHint"))));
    else {
      const edits = !locked(x) && !x.rewriting, last = x.state === "open" ? null : newest(x), old = x.runs.filter((r) => r !== last && ["done", "failed"].includes(r.state)).sort((a, b) => b.at - a.at);
      nodes.push(timeLine(x.created));
      if (x.prompt?.use) nodes.push(ownText(x, edits), promptCard(x, edits));
      nodes.push(...shownEntries(x).map((e) => entryEl(e, edits)));
      if (x.prompt && !x.prompt.use && edits) nodes.push(h("div", { class: "task-swap" }, icon("sparkle", 16), h("span", {}, t("taskPromptKept")), button({ class: "small", id: "task-use", onclick: () => tryCall("prompt", { task: x.id, rev: x.rev, use: true }) }, t("taskPromptUse"))));
      if (x.rewrite_error && edits) nodes.push(h("p", { class: "note bad" }, rewriteWhy(x)));
      if (x.rewriting) nodes.push(h("div", { class: "task-busy" }, h("span", { class: "task-mark running", "aria-hidden": "true" }), h("span", {}, t("taskReading")), button({ class: "small", id: "btn-rewrite-cancel", onclick: stopRewrite }, t("cancel"))));
      if (last && active(x)) nodes.push(threadCards(last, x));
      else if (last) nodes.push(runCard(x, last));
      if (old.length) nodes.push(h("details", { class: "task-old" }, h("summary", {}, t("taskOldRuns", { n: L.num(old.length) })), ...old.map((r) => runCard({ ...x, state: r.state, why: r.why }, r))));
    }
    fill(content, nodes);
    content.scrollTop = !toEnd ? at : toEnd === "top" && x?.prompt?.use && x.state === "open" ? 0 : content.scrollHeight;
    if (x || cur === "new") toEnd = "";
  }
  /** One entry: its words, its numbered files, the hour, and its menu. */
  function entryEl(e, edits) {
    const el = h("div", { class: "msg user task-entry", "data-entry": e.id }, h("div", { class: "task-text", dir: textDir(e.text) || "auto" }, e.text), fileRow(e.files));
    el.append(h("div", { class: "task-foot" }, h("time", {}, hourOf(e.at)), e.voice ? h("span", { class: "task-spoken" }, icon("mic", 12), t("taskSpoken")) : null,
      edits ? button({ class: "icon-btn", title: t("moreActions"), "aria-label": t("moreActions"), "aria-haspopup": "menu", "data-focus": "menu-" + e.id, onclick: (ev) => entryMenu(ev, el, e) }, icon("more", 18)) : null));
    return el;
  }
  function entryMenu(ev, el, e) {
    const b = ev.currentTarget.getBoundingClientRect();
    openMsgMenu(el, { x: rtl() ? b.left : b.right, y: b.bottom + 4, end: true }, true, "menu", [
      menuItem("edit", t("edit"), () => editEntry(e)),
      menuItem("copy", t("copy"), async () => { if (await copyText(e.text)) toast(t("copied")); else toast(t("copyFailed"), "error"); }),
      h("div", { class: "menu-sep", role: "separator" }),
      menuItem("trash", t("delete"), async () => { if (await ask(t("taskEntryAsk"), t("delete"), true) && one) tryCall("entry/remove", { task: one.id, rev: one.rev, entry: e.id }, "taskEntryGone"); }, "danger")]);
  }
  content.addEventListener("scroll", () => closeMsgMenu(false), { passive: true });
  const fileRow = (files) => files?.length ? h("div", { class: "task-atts files" }, ...files.map(fileEl)) : null;
  /** A file with its number, the one the prompt names it by. */
  function fileEl(f) {
    const n = h("span", { class: "att-n" }, L.num(f.n)), label = t("taskFile", { n: L.num(f.n) }) + ": " + f.name;
    if (fileKind(f) === "image") return h("span", { class: "task-att" }, button({ class: "photo", "aria-label": label, onclick: () => openFile(f) }, h("img", { src: fileUrl(f, true), alt: f.name, loading: "lazy" })), n);
    return button({ class: "task-att file", title: f.name + " · " + fileSize(f.size), "aria-label": label, onclick: () => openFile(f) }, n, fileIcon(f, 16), h("bdi", {}, f.name));
  }
  /** Over the prompt: the owner's own text is kept, to read and to bring back (CON-581). */
  const ownText = (x, edits) => h("div", { class: "task-swap" }, button({ class: "small", id: "task-original", onclick: () => ownSheet(x, edits) }, icon("history", 16), t("taskOwn")),
    h("span", {}, count("taskNote", "taskNotes", covered(x).length)), edits ? button({ class: "small", id: "task-restore", onclick: () => restore(x) }, icon("undo", 16), t("taskRestore")) : null);
  const restore = (x) => tryCall("prompt", { task: x.id, rev: x.rev, use: false }, "taskRestored");
  function promptCard(x, edits) {
    const p = x.prompt, head = h("div", { class: "tp-head" }, icon("sparkle", 16), h("span", {}, t("taskPrompt")), h("time", {}, hourOf(p.at)),
      edits && !prompt ? button({ class: "icon-btn", id: "task-prompt-edit", title: t("taskPromptEdit"), "aria-label": t("taskPromptEdit"), onclick: () => { prompt = { text: p.text }; draw(); $("#task-prompt-text").focus(); } }, icon("edit", 18)) : null);
    if (prompt) {
      const area = h("textarea", { id: "task-prompt-text", rows: 10, dir: "auto", "aria-label": t("taskPrompt"), oninput: () => { prompt.text = area.value; } }); area.value = prompt.text;
      return h("section", { class: "task-prompt" }, head, h("div", { class: "tp-edit" }, area, h("small", { class: "note" }, t("taskPromptMarks")), h("div", { class: "actions" },
        button({ onclick: () => { prompt = null; draw(); } }, t("cancel")), button({ class: "primary", id: "task-prompt-save", onclick: savePrompt }, t("save")))));
    }
    const unread = p.unread?.length ? h("p", { class: "note tp-unread" }, icon("gauge", 14), h("span", {}, t("taskUnread", { n: p.unread.map((n) => L.num(n)).join(L.lang === "fa" ? "، " : ", ") }))) : null;
    return h("section", { class: "task-prompt", dir: textDir(p.text) || "auto" }, head, words(p.text, "tp-body"), fileRow(filesOf(covered(x))), unread);
  }
  async function savePrompt() {
    const text = prompt.text.trim(); if (!text) { toast(reason("empty"), "error"); return; }
    try { await call("prompt", { task: one.id, rev: one.rev, text }); prompt = null; draw(); toast(t("saved")); } catch (e) { fail(e); }  // the words stay in the editor
  }
  /** Markdown as in the chat; "[[file:2]]" is the small mark of file 2. */
  function words(text, cls) {
    const el = h("div", { class: cls }); el.innerHTML = md(unmark(text).replace(/\[\[file:(\d+)\]\]/g, "\uE000$1\uE001"));
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) if (walk.currentNode.data.includes("\uE000")) nodes.push(walk.currentNode);
    for (const n of nodes) n.replaceWith(...n.data.split(/\uE000(\d+)\uE001/).map((part, i) => i % 2 ? h("span", { class: "att-ref" }, icon("clip", 12), t("taskFile", { n: L.num(+part) })) : part));
    return el;
  }

  /* ---- a run (CON-584 to CON-590) ---- */
  function threadCards(r, x) {
    if (!r.threads.length) return null;
    const group = refGroup("result", r.threads, L.lang === "fa" ? "rtl" : "ltr");
    $$(".thread-ref", group).forEach((b, i) => { const th = r.threads[i]; b.classList.add("task-go-thread"); b.dataset.sid = th.sid || ""; b.disabled = !th.sid; b.onclick = () => openChat(r, x, th); });
    return h("div", { class: "thread-refs" }, group);
  }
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
      res?.text ? h("div", { class: "msg assistant task-result" }, ...words(res.text, "").childNodes) : null,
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
    if (one.rewriting || !await flush()) return;
    toEnd = "end";
    await tryCall("rewrite", { task: one.id, rev: one.rev });
  }
  async function stopRewrite() { one = { ...one, rewriting: false }; if (!await tryCall("rewrite/cancel", { task: one.id })) load(); }
  /** A dialog of this page: a title, Close, and its parts. The focus goes back to the control that opened it, also when it was drawn again. */
  function sheet(cls, name, ...parts) {
    const back = document.activeElement, key = back?.id ? "#" + back.id : back?.dataset?.focus ? `[data-focus="${back.dataset.focus}"]` : "";
    const d = h("dialog", { class: "modal " + cls, "aria-labelledby": "task-sheet-title" }, h("div", { class: "pop-head" }, h("h2", { class: "card-title", id: "task-sheet-title" }, name), iconButton("x", t("close"), () => d.close())), ...parts);
    d.addEventListener("close", () => { d.remove(); if (!back?.isConnected && key) $(key)?.focus(); });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal(); return d;
  }
  function projectSheet() {
    const mine = one ? one.project : draft().project, names = (S.st?.projects || []).filter((p) => !p.archived).map((p) => p.name);
    const pick = (name) => { d.close(); if ((mine || "") === name) return; if (one) edit({ project: name }); else { draft().project = name; keep(); draw(); } };
    const d = sheet("task-projects", t("taskProject"), h("div", { class: "task-pick", role: "radiogroup", "aria-label": t("taskProject") }, ...[...names, ""].map((name) => {
      const on = (mine || "") === name;
      return button({ class: "selection-row", role: "radio", "aria-checked": String(on), "data-project": name, onclick: () => pick(name) }, name ? projectIcon(name, 18) : h("span", { class: "proj-icon" }, icon("x", 18)),
        h("span", { class: "button-label" }, name ? h("bdi", {}, name) : t("noProject")), on ? icon("check", 18) : null); })), names.length ? null : h("p", { class: "note" }, t("noProjects")));
    ($('[aria-checked="true"]', d) || $("[data-project]", d)).focus();
  }
  function ownSheet(x, edits) {
    const d = sheet("task-own", t("taskOwn"), h("div", { class: "task-own-list" }, ...covered(x).map((e) => entryEl(e, false))),
      h("div", { class: "actions" }, button({ onclick: () => d.close() }, t("close")), edits ? button({ class: "primary", onclick: () => { d.close(); restore(x); } }, icon("undo", 16), t("taskRestore")) : null));
  }
  /** Run asks first (CON-582). `press` is one for the whole sheet, so a second press or a lost answer is the same run (CON-583). */
  async function runSheet(x) {
    if (x.id !== cur && !empty(draft(x.id))) return go(x.id);  // words of it wait in the box: they come first
    if (x.id === cur) { if (!one || !await flush()) return; x = one; }
    if (!x.can_run?.ok) { toast(reason(x.can_run?.why), "info"); return; }
    const press = uploadId(), files = x.file_count ?? filesOf(x.entries).length, line = (ic, text) => h("li", {}, icon(ic, 16), h("span", {}, text));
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
      h("ul", { class: "task-facts" }, line("chat", files ? count("taskGoesFile", "taskGoesFiles", files) : t("taskGoes")), line("lock", t("taskLocks")), x.state === "failed" ? line("history", t("taskGoesAgain")) : null),
      bad, h("div", { class: "actions" }, button({ id: "run-cancel", onclick: () => d.close() }, t("cancel")), ok));
    $("#run-cancel", d).focus();
  }

  $("#btn-task-back").onclick = () => desk() ? listOff(false) : goBack();  // on a computer: only while the list is hidden
  $("#btn-new-task").onclick = () => { go("new"); input.focus(); };
  $("#task-search").oninput = drawList;
  $("#task-project").onclick = () => projectSheet();
  $("#task-tile").onclick = () => { if (!$("#task-project").disabled) projectSheet(); };
  $("#btn-rewrite").onclick = rewrite;
  $("#btn-run").onclick = () => runSheet(one);
  $("#btn-task-archive").onclick = () => tryCall("archive", { task: one.id }, "archivedDone");
  $("#btn-task-remove").onclick = async () => {
    const x = one; if (!await ask(t("taskRemoveAsk", { name: x.title }), t("delete"), true)) return;
    if (!await tryCall("remove", { task: x.id, rev: one?.id === x.id ? one.rev : x.rev }, "taskRemoved")) return;
    drafts.delete(x.id); store.del("task.draft." + x.id); if (list) list = list.filter((y) => y.id !== x.id);
    if (S.task === x.id && S.view === "task") show("tasks", "tab");
  };
  title.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); title.blur(); } else if (e.key === "Escape") { title.value = one ? one.title : draft()?.title || ""; title.blur(); } };
  title.onchange = () => { const v = title.value.trim(); if (one) { if (v !== one.title && !title.readOnly) edit({ title: v }); } else if (cur === "new") { draft().title = v; keep(); } };
  document.addEventListener("visibilitychange", () => { if (visible()) load(); });
  codeCopy(content);

  /** CON-585: the message a run sent to its project's chat: its text, and the mark that opens the task. */
  function message(text) {
    const m = /^\[Console task\][ \t]*([^\n]*)\n*/.exec(text || ""); if (!m) return null;
    const id = /\bw[0-9a-f]{16}\b/.exec(m[1])?.[0] || null, name = m[1].replace(/\b[wr][0-9a-f]{16}\b/g, "").trim();
    return { body: text.slice(m[0].length).replace(/^Attached file: [^\n]*\n?/gm, "").trimEnd(), mark: button({ class: "from-tasks", onclick: () => { S.task = id; show(id ? "task" : "tasks"); } }, icon("tasks", 14), h("span", { class: "button-label" }, t("fromTasks"), name ? [" · ", h("bdi", {}, name)] : "")) };
  }
  return { shown, redraw, message, row, runCard, promptCard };
})();
