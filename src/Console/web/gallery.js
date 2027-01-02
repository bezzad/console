/* CON-66: synthetic examples using the same factories as the console screens. */
"use strict";

function renderGallery() {
  const fa = L.lang === "fa";
  const label = (en, persian) => fa ? persian : en;
  const title = label("Console components", "کنترل‌های کنسول");
  const controls = label("Buttons and status", "دکمه‌ها و وضعیت");
  const select = label("Session account", "اکانت سشن");
  const statuses = [
    ["ok", label("Working", "در حال کار")],
    ["warn", label("Waiting", "در انتظار")],
    ["bad", label("Offline", "قطع اتصال")],
  ];
  const pills = statuses.map(([state, name]) =>
    h("span", { class: "status-pill " + state }, h("span", { class: "dot", "aria-hidden": "true" }), h("span", {}, name)));

  const open = button({
    id: "gallery-toggle", class: "small", "aria-expanded": "false", "aria-controls": "gallery-popover",
    onclick: () => setPopover(open, panel, panel.hidden),
  }, icon("down", 16), label("Choose account", "انتخاب اکانت"));
  const panel = h("div", { id: "gallery-popover", class: "popover", hidden: true });
  const accounts = ["Work account", "Demo account"];
  const rows = accounts.map((name, i) => button({
    class: "selection-row", "aria-pressed": String(i === 0),
    onclick: () => rows.forEach((row, index) => row.setAttribute("aria-pressed", String(index === i))),
  }, icon("user", 16), i === 0 ? label(name, "حساب کاری") : label(name, "حساب آزمایشی")));
  panel.append(...rows);
  const chooser = h("div", { class: "gallery-actions" }, open, panel);
  chooser.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hidden) return;
    setPopover(open, panel, false);
    open.focus();
  });
  const actions = h("div", { class: "gallery-controls" },
    button({ class: "primary" }, icon("plus", 16), label("New session", "سشن جدید")),
    button({}, label("Cancel", "لغو")),
    button({ class: "danger" }, label("Stop", "توقف")),
    button({ disabled: true }, label("Unavailable", "در دسترس نیست")),
    iconButton("cog", label("Settings", "تنظیمات")));
  const status = h("div", { class: "gallery-controls" }, ...pills);
  // CON-281..CON-284: a missing program's install box and a found one's row, from the same factory as AI accounts
  const was = S.programs;
  S.programs = { claude: { found: false, can_install: true, command: "curl -fsSL https://claude.ai/install.sh | bash", page: "https://code.claude.com/docs/en/setup", job: null },
    codex: { found: true, path: "/home/me/.local/bin/codex", version: "0.150.0", can_install: true, page: "https://learn.chatgpt.com/docs/codex/cli", job: null } };
  const programs = h("div", { class: "program-list" }, programCard("claude"), programCard("codex"));
  S.programs = was;
  // CON-329, CON-330: the usage pill of a pane's header (the same factory as the chat), and the same pill at its limit
  const had = S.usage, soon = new Date(Date.now() + 2 * 3600e3).toISOString();
  S.usage = [{ name: "gwork", five_hour: { used: 34, resets_at: soon }, seven_day: { used: 61, resets_at: soon } },
    { name: "gfull", five_hour: { used: 100, resets_at: soon }, seven_day: { used: 72, resets_at: soon } }];
  const pill = (name, lim) => { const b = button({ type: "button" }); choiceButton(b, "usage-btn", name, "", t("sessionAccount")); limitPill(b, lim, lim ? limitTime(soon) : null); return b; };
  const planIso = (n) => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)).toISOString().slice(0, 10); };
  const usagePills = h("div", { class: "gallery-controls gallery-usage" }, h("div", { class: "anchor" }, pill("gwork", null)),
    h("div", { class: "anchor" }, pill("gfull", limitNote(soon))));
  S.usage = had;
  // CON-345: the connections list from the same row factory, inert (a sample changes nothing)
  const hadNet = { ...network, pings: network.pings };
  Object.assign(network, { active: "g1", pings: { g1: { state: "ok", ms: 120, tone: "good" }, g2: { state: "fail", why: "timeout" }, g4: { state: "vpn" } },
    ai: [{ name: "claude", state: "ok", host: "api.anthropic.com", code: 405 }, { name: "codex", state: "region", host: "chatgpt.com", code: 403 }], state: "green", attempt: 3, ms: 120, profiles: [{ id: "g1", name: label("Home VPS", "سرور خانه"), type: "ssh" },
    { id: "g2", name: "Office", type: "v2ray", kind: "shadowsocks" }, { id: "g3", name: label("System proxy", "پروکسی سیستم"), type: "system" },
    { id: "g4", name: label("Needs Xray", "نیازمند Xray"), type: "v2ray", kind: "vless", program: "xray" }], version: "1.14.10", xray: "", own: ["sing-box"] }); // CON-433: g4 waits for its program
  const netRows = network.profiles.map(networkRow);
  // CON-444: the one button of a connection in each state: play, waiting for the console's answer, connecting, stop
  const netPowers = [["off", ""], ["off", "start"], ["orange", ""], ["green", ""]].map(([state, move]) => {
    Object.assign(network, { active: state === "off" ? "" : "g1", state });
    if (move) netMoves.set("g1", move);
    const b = netPowerButton("g1");
    netMoves.delete("g1");
    return b;
  });
  const netPills = ["off", "green", "partial", "noai", "orange", "blocked", "retrying", "red", "failed", "noanswer"].map(networkPill); // CON-359: "Retrying (attempt 3)"; CON-371: ms, "No traffic"
  // CON-426, CON-433: a program's row: the install's button while it runs, and one that is not installed
  const hadProgram = netProgram;
  netProgram = { program: "sing-box", id: "download", percent: 42 };
  const netPrograms = Object.keys(NET_PROGRAMS).map(netProgramRow);
  netProgram = hadProgram;
  for (const b of netPrograms.flatMap(row => [...row.querySelectorAll("[id]")])) b.removeAttribute("id");
  Object.assign(network, hadNet);
  const levels = ["low", "medium", "high", "xhigh", "max"];
  const sample = effortPicker(levels, "medium", value => sample.showLevel(value));
  sample.showLevel("high");
  // CON-357: the live install steps, one of each state
  const hadRun = netRun;
  netRun = { title: t("netInstalling", { name: "root@203.0.113.7" }), done: false, steps: [{ id: "ssh", state: "done", why: "" },
    { id: "login", state: "done", why: "" }, { id: "download", state: "run", why: "" }, { id: "install", state: "wait", why: "" },
    { id: "service", state: "error", why: t("netErr_systemd") }, { id: "check", state: "wait", why: "" }] };
  const netSteps = netStepsView();
  netRun = hadRun;
  const netSample = h("div", { class: "set-box net-sec", inert: true },
    netHead(button({ class: "small" }, icon("pulse", 16), t("netPing")),
      button({ class: "small primary" }, icon("plus", 16), t("netNew"))),
    h("ul", { class: "rows net-list" }, ...netRows), netSteps);
  const netProgramsSample = h("div", { class: "set-box net-programs", inert: true }, ...netPrograms);
  $("#view-gallery > .page").replaceChildren(h("h1", {}, title), card(controls, actions, status),
    card(t("network"), h("div", { class: "gallery-controls" }, ...netPills), h("div", { class: "gallery-controls net-acts", inert: true }, ...netPowers), netSample, netProgramsSample), card(select, chooser),
    card(label("Programs", "برنامه‌ها"), programs),
    // CON-448, CON-449: the plan end of an account: no date, far, near, today, ended, and by a repeat
    card(label("Plan end", "پایان پلن"), h("div", { id: "gallery-plan", class: "program-list" }, ...[null, 22, 5, 0, -1].map((n) => planLine({ plan_end: n === null ? "" : planIso(n) })),
      planLine({ plan_end: planIso(-3), plan_repeat: "month" })),
      h("div", { class: "gallery-controls" }, outLink("https://example.com/", t("planPage"), { class: "plan-page" }))),  // CON-450
    // CON-461, CON-463, CON-464: the free resets of a Codex account: today, one of several on another day, no known expiry
    card(label("Free reset", "بازنشانی رایگان"), h("div", { id: "gallery-reset", class: "program-list" },
      ...[{ count: 1, expires_at: soon }, { count: 3, expires_at: new Date(Date.now() + 5 * DAY).toISOString() }, { count: 2 }].map(resetLine)),
      h("div", { class: "acct-links", inert: true }, outLink("https://example.com/", t("usagePage"), { class: "usage-page" }),
        button({ class: "small use-reset" }, icon("refresh", 14), t("resetUse")), button({ class: "small use-reset", disabled: true, "aria-busy": "true" }, icon("refresh", 14), t("resetRuns"))),
      h("div", { class: "acct-links", inert: true }, ...[true, false].map((ios) => usageCopy({ name: "work" }, "https://example.com/", ios)))),  // CON-477
    card(label("Session usage", "مصرف سشن"), usagePills),
    card(t("fpTitle"), h("div", { id: "gallery-folders" }, folderPath("/home/me/Documents/sources"),
      h("ul", { class: "fp-list" }, folderRow({ name: "console", git: true }, () => {}), folderRow({ name: "notes", git: false }, () => {})))),
    card(t("reasoningEffort"), h("div", { class: "gallery-controls" }, ...levels.map(level => effortGauge(levels, level))), sample),
    card(t("log"), logBox([
      { t: "2026-12-12T05:10:00Z", event: "login", user: "owner" },
      { t: "2026-12-12T05:00:00Z", event: "audit_cleared", user: "owner" },
    ])),
    card(t("routing"), routeDetail({ id: "gallery-route", route: { engine: "claude", model: "sonnet", effort: "medium",
      category: "tests", needs: ["tests"], phase: "red", wait: "capacity", after: [label("Contract", "قرارداد")], reset: soon } })),
    // CON-442: a thread's card names its model: reported, chosen by the router (Claude, Codex), not chosen yet, not recorded
    card(label("Thread models", "مدل تردها"), h("div", { id: "gallery-models", class: "gallery-threads", inert: true },
      ...[["working", "claude-opus-5-5", label("Fix the login page", "درست کردن صفحهٔ ورود")], ["queued", "claude-sonnet-5-5", label("Write the tests", "نوشتن تست‌ها")],
        ["queued", "gpt-6.2-sol", label("Write the texts", "نوشتن متن‌ها")], ["queued", null, label("Pick the colours", "انتخاب رنگ‌ها")],
        ["done", null, label("An old thread", "یک ترد قدیمی")]]
        .map(([state, model, title], i) => threadCard({ id: "gallery-model" + i, state, model, title })))),
    // CON-479, CON-480: a thread that waits for work outside, and one whose end is not clear
    card(label("Waiting threads", "تردهای در انتظار"), h("div", { id: "gallery-waits", class: "gallery-threads", inert: true },
      threadCard({ id: "gallery-wait1", state: "outside", waits: "PR #81", title: label("Ship the release", "انتشار نسخه"), tasks: [{ id: "k1", state: "outside" }] }),
      threadCard({ id: "gallery-wait2", state: "look", title: label("Clean the folder", "مرتب کردن پوشه"), tasks: [{ id: "k2", state: "look" }] }),
      threadCard({ id: "gallery-wait3", state: "ready", title: label("Update the docs", "به‌روزرسانی مستندات"), tasks: [{ id: "k3", state: "ready" }] }))),  // CON-486
    // CON-564 to CON-569: the places and each reason of a waiting thread
    card(label("Places and reasons", "جاها و دلیل انتظار"), h("div", { id: "gallery-places", class: "gallery-threads", inert: true },
      threadPlaces({ max: 6, limit: 2, room: 2, why: "room", running: 2, resting: 1, requests: 0, reset: soon }),
      ...[["queued", { wait: "slots", by: [{ title: label("Login page", "صفحه‌ی ورود") }, { title: label("Images", "تصویرها") }] }],
        ["queued", { wait: "room", by: [{ title: label("Login page", "صفحه‌ی ورود") }], reset: soon }],
        ["queued", { wait: "capacity", pinned: true, accounts: [{ engine: "claude", name: "work", why: "full", reset: soon }] }],
        ["queued", { wait: "account", accounts: [{ engine: "codex", name: "team", why: "signed_out" }] }],
        ["queued", { wait: "refused", refused: { code: "skill", name: "image" } }],
        ["queued", { wait: "conflict", by: [{ title: label("Theme", "پوسته"), project: "shop" }] }],
        ["blocked", { wait: "dependency", by: [{ title: label("Login page", "صفحه‌ی ورود") }] }],
        ["blocked", { wait: "dependency", broken: true, by: [{ title: label("Old docs", "مستندات قدیمی") }] }],
        ["queued", { wait: "retry", reset: soon }], ["ready", { wait: "chat" }]]
        .map(([state, route], i) => threadCard({ id: "gallery-why" + i, state, route, title: label("Write the tests", "نوشتن تست‌ها") })),
      threadCard({ id: "gallery-ci", state: "outside", waits_kind: "ci", waits: "PR #81", title: label("Ship the release", "انتشار نسخه") }))),
    // CON-148: the cards under a message, with the approved arrows: a new thread (brand) and one named before (muted)
    card(label("Thread cards", "کارت ترد"), h("div", { class: "gallery-threads" },
      h("div", { class: "msg assistant", dir: "auto" }, label("I split the work into four threads.", "کار را به چهار ترد دادم.")),
      refGroup("delegation", [{ id: "g1", state: "working", title: label("Fix the login page", "درست کردن صفحهٔ ورود") },
        { id: "g2", state: "queued", title: label("Pick the colours", "انتخاب رنگ‌ها") },
        { id: "g5", state: "inactive", title: label("Check the build", "بررسی ساخت") },
        { id: "g6", state: "limited", limited_until: soon, title: label("Review tests", "مرور تست‌ها") },
        { id: "g7", state: "outside", title: label("Ship the release", "انتشار نسخه") },  // CON-479
        { id: "g8", state: "look", title: label("Clean the folder", "مرتب کردن پوشه") }], document.documentElement.dir || "ltr"),
      h("div", { class: "msg assistant", dir: "auto" }, label("The docs need one more change.", "مستندات یک تغییر دیگر می‌خواهد.")),
      refGroup("followup", [{ id: "g3", state: "done", title: label("Update the docs", "به‌روزرسانی مستندات") }], document.documentElement.dir || "ltr"))),
    // CON-420: the main session's own move, near and at a limit (the same line as a chat)
    card(label("The main session moved", "جابه‌جایی جلسه‌ی اصلی"), h("div", { id: "gallery-moved", class: "gallery-messages messages" },
      ...[{ why: "near", engine: "claude", model: "opus", account: "work" }, { why: "limit", engine: "codex", model: "gpt-6.3-astra", account: "personal" }]
        .map((m) => h("div", { class: "note", dir: "auto" }, movedText(m))))),
    // CON-272, CON-274: the Summarize and clear button (idle and busy) and the summary block of a cleared chat
    card(label("Summarize and clear", "خلاصه و پاک‌سازی"), h("div", { class: "gallery-controls gallery-clear" },
      button({ class: "ctx-btn clear-btn", title: t("clearChat"), "aria-label": t("clearChat"), "aria-busy": "false" }, icon("sweep")),
      button({ class: "ctx-btn clear-btn waiting", title: t("clearChat"), "aria-label": t("clearChat"), "aria-busy": "true", "aria-disabled": "true" }, icon("sweep")),
      button({ id: "gallery-clear-ask", onclick: () => clearQuestion(50000) }, label("Open the question", "باز کردن سؤال"))),  // CON-417
      demoSummary(label)),
    // CON-453 to CON-459: the first account: the header's button, a step of each kind, the end
    card(label("The first AI account", "اولین حساب هوش مصنوعی"), h("div", { id: "gallery-first", inert: true },
      h("div", { class: "gallery-controls" }, button({ class: "usage-btn add-first" }, icon("plus", 16), t("addAccountShort"))),
      guideSteps(
        guideStep("line", t("stepRun"), h("p", { class: "note" }, t("stepRunText")),
          h("div", { class: "guide-cmd" }, h("code", { class: "program-cmd", dir: "ltr" }, "claude setup-token"), copyButton(() => ""))),
        guideStep("code", t("codexStepCode"), h("div", { class: "login-code-row" }, h("code", { class: "login-code", dir: "ltr" }, "ABCD-12345"), copyButton(() => "")))),
      h("div", { class: "login-box account-ready" }, icon("check", 22), h("h3", { class: "set-group-title" }, t("accountReady")),
        h("p", { class: "note" }, t("accountReadyFirst", { name: label("Work", "کار") })), h("div", { class: "actions start" }, button({ class: "primary" }, t("firstChat")))))),
    // CON-132: Claude's question form, with the same factory as a chat
    card(label("Claude's questions", "سؤال‌های Claude"), h("div", { class: "gallery-controls" },
      button({ id: "gallery-ask", onclick: () => questionForm(demoQuestion(label), { demo: true }) }, label("Open the question form", "باز کردن فرم سؤال")))),
    // CON-276, CON-277: a message's toolbar and menu (the same factories as a chat; still here), and messages that wait, go or were refused (CON-113)
    card(label("Message actions", "کارهای پیام"), demoMessageActions(label)),
    // CON-304, CON-465, CON-466: the files of the message box: waiting for the connection with a held message, signed out, refused
    card(label("Files in the message box", "فایل‌ها در جعبهٔ پیام"), h("div", { id: "gallery-attach", class: "program-list", inert: true }, ...demoAttach(label))),
    card(t("filesTitle"), h("div", { id: "gallery-files", class: "gallery-messages messages", inert: true },
      h("div", { class: "msg assistant" }, fileBlock([
        { name: "logo.png", kind: "image", mime: "image/png", size: 8912, link: "static/icon-192.png?" },
        { name: label("project-notes.zip", "یادداشت‌های-پروژه.zip"), kind: "file", mime: "application/zip", size: 140120, link: "#" },
      ])))),
    card(t("tasks"), h("div", { id: "gallery-tasks", inert: true }, ...demoTasks(label))),
    card(t("gatewayTitle"), apiBadge("ArcaneBot")),
    card(label("Session cards", "کارت سشن"), h("div", { class: "gallery-sessions" }, ...demoSessions(label).map(([s, o]) => sessCard(s, { ...o, demo: true })))),
    // CON-191: the chat list's one label over its cards, as the approved design
    card(label("Chat list", "فهرست گفت‌وگوها"), h("div", { class: "gallery-sessions gallery-sections sessions" },
      h("div", { class: "list-label" }, t("generalChats")),
      ...demoSessions(label).slice(0, 2).map(([s], i) => sessCard({ ...s, project: null, source: i ? "console" : "app:ArcaneBot" }, { demo: true, current: i === 1 })))));
}

/** CON-592, CON-586: a row of each status and state of a task, and the card of a run. */
function demoTasks(label) {
  const now = Date.now() / 1000, title = label("Pay button on phones", "دکمه‌ی پرداخت در گوشی");
  const run = (state, more) => ({ id: "gallery-" + state, state, project: "EasyKala", sid: "", at: now, ended: 0, ask: null, result: null, threads: [], ...more });
  const task = (name, state, status, more) => ({ id: "gallery-task-" + name, title, project: "EasyKala", state, status, why: "", wait: null, ask: null, file_count: 0, ...more });
  const ask = { text: label("Green or blue?", "سبز باشد یا آبی؟"), where: "main", sid: "", title: "" };
  const all = [task("todo", "open", "todo", { project: null }), task("doing", "open", "doing", { project: null, file_count: 2 }), task("queued", "queued", "doing", { wait: { why: "tasks", ahead: 2 } }),
    task("running", "running", "doing"), task("question", "question", "doing", { ask }), task("failed", "failed", "todo", { why: "interrupted" }), task("done", "done", "done")];
  return [h("div", { class: "task-group" }, ...all.map((x) => Tasks.row(x, true))),
    ...all.slice(3).map((x) => Tasks.runCard(x, run(x.state, x.state === "done" && { result: { text: label("The button stays in sight.", "دکمه همیشه دیده می‌شود."), at: now, seconds: 590, prs: [] } })))];
}

/** CON-304: a photo that waits at 40%, one whose sign-in is over, and one the console refused. */
function demoAttach(label) {
  const pic = (more) => ({ name: "photo.png", thumb: "static/icon-192.png", pct: 40, ...more });
  const bad = pic({ failed: t("uploadTooBig", { n: L.num(20) }) });
  return [[fileTile(pic({ busy: true })), waitLine("net"), heldLine(() => {})], [fileTile(pic({ busy: true })), waitLine("signIn")],
    [fileTile(bad), fileTile({ name: label("notes.txt", "یادداشت.txt"), kind: "text" }), refusedLine(bad)]]
    .map((parts) => h("div", { class: "attach" }, ...parts));
}

/** CON-132: a synthetic AskUserQuestion: one question with one answer, one with many. */
function demoQuestion(label) {
  return { id: "gallery-ask", questions: [
    { header: label("Colour", "رنگ"), question: label("Which colour should the button be?", "دکمه چه رنگی باشد؟"), multiSelect: false, options: [
      { label: label("Green", "سبز"), description: label("The brand colour", "رنگ اصلی برند") }, { label: label("Blue", "آبی"), description: label("Calmer, like links", "آرام‌تر، مثل پیوندها") }] },
    { header: label("Sizes", "اندازه‌ها"), question: label("Which sizes do we need?", "کدام اندازه‌ها لازم است؟"), multiSelect: true, options: [
      { label: "S", description: label("Phones", "گوشی") }, { label: "M", description: label("Tablets", "تبلت") }, { label: "L", description: label("Desktops", "رایانه") }] }] };
}

/** CON-107..CON-111: synthetic sessions for the real card renderer (sessCard with demo: no request, no navigation). */
function demoSessions(label) {
  const now = Date.now() / 1000, base = { allowed: true, archived: false, waiting: false, busy: false, active: "", cwd: "/work/demo", prs: [] };
  const pr = (n, state) => ({ n, state, repo: "demo/app", title: "Demo", url: "#" });
  return [
    [{ ...base, id: "g1", title: label("Check the checkout tests", "بررسی تست‌های پرداخت"), waiting: true, last_activity: now - 15 * 3600, origin: "external",
      provider: "claude", ai_model: "claude-opus-5-5", ai_account: "work", project: "EasyKala", prs: [pr(353, "failure"), pr(392, "success")] }, {}],
    [{ ...base, id: "g2", title: label("Tune the local model", "تنظیم گفت‌وگوی محلی"), busy: true, last_activity: now - 3 * 3600, origin: "dalan",
      provider: "ollama", ai_model: "gemma4:latest", project: "Dalan" }, { current: true }],
    [{ ...base, id: "g3", title: label("Previous deployment notes", "یادداشت‌های انتشار قبلی"), archived: true, last_activity: now - 3 * 86400, origin: "dalan",
      provider: "codex", ai_model: "gpt-5", ai_account: "mofid-team", project: "Dalan" }, {}],
    [{ ...base, id: "g4", title: label("Open and made outside the console", "باز و ساخته‌شده بیرون از کنسول"), active: "console", last_activity: now - 120, origin: "external",
      provider: "claude", ai_model: "claude-sonnet-5-5", ai_account: "pc", project: "Dalan", prs: [pr(401, "pending"), pr(377, "merged"), pr(360, "closed")] }, { current: true, threads: [{ id: "g4a" }, { id: "g4b" }] }],  // CON-126
    [{ ...base, id: "g5", title: label("Review Ubuntu setup", "مرور نصب سرویس اوبونتو"), busy: true, last_activity: now - 3 * 3600, origin: "unknown",
      provider: "ollama", ai_model: "gemma4", project: "EasyKala" }, { picking: true, picked: true }],
  ];
}

/** CON-276, CON-277: the hover toolbar on a message, its menu, and the messages that wait for the answer and for the limit (CON-617).
 * CON-285, CON-286: the quick reactions in one row, the owner's chips under an answer and Claude's under the owner's message. */
function demoMessageActions(label) {
  const said = h("div", { class: "msg assistant has-tools", dir: "auto" }, label("The tests pass now.", "تست‌ها اکنون پاس شدند."));
  said.append(h("div", { class: "msg-tools", role: "toolbar", "aria-label": t("msgActions") }, ...toolButtons(said)));
  drawReactions(said, ["👍", "🎉"]);
  const asked = h("div", { class: "msg user", dir: "auto" }, label("Check the tests, please.", "لطفاً تست‌ها را بررسی کن."));
  asked._aiReact = "👀"; drawReactions(asked);
  const picks = h("div", { class: "popover msg-menu react-row gallery-menu", role: "menu", "aria-label": t("addReaction") },
    ...QUICK_REACTIONS.map((e) => button({ class: "react-pick", role: "menuitemcheckbox", "aria-checked": String(e === "👍"), title: e, "aria-label": e }, e)));
  const held = h("div", { class: "msg user", dir: "auto" }, label("Run the release after this.", "بعد از این انتشار را اجرا کن."));
  markHeld(held, "gallery", "limit");
  const waits = h("div", { class: "msg user", dir: "auto" }, label("Also make the logo smaller.", "لوگو را هم کوچک‌تر کن."));
  markHeld(waits, "gallery-answer", "answer");
  // CON-113: on its way, and refused
  const goes = h("div", { class: "msg user", dir: "auto" }, label("Test the checkout on iOS.", "پرداخت را روی iOS آزمایش کن."));
  outLine({}, goes);
  const not = h("div", { class: "msg user", dir: "auto" }, label("Use the attached screenshot.", "از عکس پیوست استفاده کن."));
  outLine({ refused: label("Photo expired", "مهلت عکس تمام شده") }, not);
  const menu = h("div", { class: "popover msg-menu gallery-menu", role: "menu", "aria-label": t("msgActions") },
    ...[["reply", "replyMsg"], ["copy", "copyMsg"], ["code", "copyMd"]].map(([i, k]) => button({ class: "selection-row", role: "menuitem" }, icon(i, 16), t(k))),
    h("div", { class: "menu-sep", role: "separator" }),
    button({ class: "selection-row danger", role: "menuitem" }, icon("trash", 16), t("deleteMsg")));
  return h("div", { class: "gallery-messages messages" }, asked, said, picks, waits, held, not, goes, menu);
}

/** CON-274: a synthetic summary block: three threads (done with its PR and version, working, waiting) and Claude's lists. */
function demoSummary(label) {
  const el = h("section", { class: "chat-summary", "aria-label": t("sumTitle") });
  el._item = { at: Date.now() / 1000, open: [label("Finish the bottom padding of the menu bar", "تمام کردن پدینگ پایین نوار منو")],
    decisions: [label("Keep the green send button", "دکمه‌ی ارسال سبز بماند")], questions: [label("Should the summary fold after 30 lines?", "خلاصه بعد از ۳۰ خط تا شود؟")] };
  el._threads = [
    { id: "gs1", state: "done", title: label("Fix the bottom padding of the console's main menu bar", "اصلاح پدینگ پایین نوار منوی اصلی کنسول"), prs: [{ n: 547, state: "merged" }], summary: "Released v2.134.0.", created: 1 },
    { id: "gs2", state: "working", title: label("New plugins page", "صفحه‌ی جدید افزونه‌ها"), prs: [{ n: 552, state: "open" }], created: 2 },
    { id: "gs3", state: "question", title: label("Pick the summary icon", "انتخاب آیکن خلاصه"), created: 3 }];
  fillSummary(el);
  return el;
}
