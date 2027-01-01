/* CON-338..341, CON-345..347. The browser gets only state, names and types, and the short-lived approval steps. */
"use strict";

const network = { mode: "off", state: "off", attempt: 0, version: "", xray: "", own: [], active: "", profiles: [], max: 0 };
/** CON-431, CON-433: the programs that carry connections. The console picks one from the link; the page only names it. */
const NET_PROGRAMS = { "sing-box": "sing-box", xray: "Xray" };
const netProgramName = id => NET_PROGRAMS[id] || "sing-box";
const netVersion = id => (id === "xray" ? network.xray : network.version) || "";
/** CON-436: installed, but too old for the console. */
const netOld = id => !!network.old?.includes(id);
/** The program a connection waits for (not installed, or too old), or "". */
const netLacks = p => p.program && (!netVersion(p.program) || netOld(p.program)) ? p.program : "";
const netActive = () => network.profiles.find(p => p.id === network.active);
const netFull = () => network.max > 0 && network.profiles.length >= network.max;
const networkTone = state => ({ green: "ok", orange: "warn", blocked: "warn", retrying: "warn", partial: "warn", noai: "bad", red: "bad", failed: "bad" })[state] || "idle";
/** CON-440: the programs whose own addresses are checked through the tunnel. */
const NET_AI = { claude: "Claude", codex: "Codex" };
/** CON-359: a lost route says which try runs ("Retrying (attempt 3)"). CON-371: Connected says its ms, only after a
 *  check through the tunnel passed. */
const networkLabel = state => state === "partial" ? t("net_partial", { name: NET_AI[(network.ai || []).find(x => x.state === "ok")?.name] || "" })
  : state === "retrying" ? t("net_retrying", { n: L.num(Math.max(1, network.attempt || 0)) })
  : state === "green" && network.ms != null ? t("net_green_ms", { ms: L.num(network.ms) }) : t("net_" + state);
/** CON-371, CON-373: why no traffic passes (the probe's host and a short reason), or why the route stopped. */
function networkWhy(state) {
  const why = networkProblem(state);
  return why && network.vpn ? why + " " + t("netVpn") : why;   // CON-438: only beside a problem
}
function networkProblem(state) {
  if (state === "partial" || state === "noai")
    return [...(network.ai || []).filter(x => x.state !== "ok").map(x =>
      t("netAi_" + x.state, { name: NET_AI[x.name] || x.name, host: x.host, code: L.num(x.code) })), t("netAiNext")].join(" ");
  const r = network.reason, program = netProgramName(netActive()?.program);
  if (state === "failed" && r) return r.dead ? t("netDeadWhy", { n: L.num(r.count || 0), why: r.line || "?" })
    : t("netStoppedWhy", { program, n: L.num(r.count || 0), code: r.code == null ? "-" : L.num(r.code) }) + (r.line ? " \u2068" + r.line + "\u2069" : "");
  if ((state === "blocked" || state === "retrying") && network.why)
    return t(network.mode === "system" ? "netNoTrafficSystem" : "netNoTraffic", { program, why: network.why });
  return "";
}
function networkPill(state) {
  return h("span", { class: "status-pill " + networkTone(state) },
    h("span", { class: "dot", "aria-hidden": true }), h("span", {}, networkLabel(state)));
}
/** CON-347: the server's reason in words (net_password, net_key, ...), else the general failure. */
const NET_REASONS = ["extra", "inuse", "transport", "password", "nopassword", "key", "unreachable", "hostkey", "os", "systemd", "python", "sudo", "exists", "limit", "profile", "system",
  "refused", "need", "old", "busy", "slow", "stalled", "timeout", "github", "remote_port", "remote_download", "remote_install", "remote_service"];
/** CON-365: the reason in words, with the error's name when the console sent one. A program's own words are only in Log. */
const networkError = e => {
  const code = String(e?.message || "").replace(/^net_/, ""), detail = String(e?.detail || "");
  const program = netProgramName(e?.program);
  const text = NET_REASONS.includes(code) ? t("netErr_" + code, { program }) : t("netFailed");
  return detail && code !== "slow" && code !== "refused" ? text + " (" + detail + ")" : text;
};
/** CON-364: a network call never holds the page: after `NET_WAIT` it ends with "the console did not answer". */
const NET_WAIT = 20000;
function netApi(body, wait = NET_WAIT) {
  let timer;
  const slow = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("net_slow")), wait); });
  return Promise.race([api("/api/network", body), slow]).finally(() => clearTimeout(timer));
}

function networkPaint() {
  const indicator = $("#network-indicator"), state = network.state;
  indicator.hidden = state === "off";
  indicator.className = "net-signal " + networkTone(state);
  indicator.title = t("network") + " · " + networkLabel(state);
  const brand = indicator.closest(".brand");
  brand.dataset.name ||= brand.getAttribute("aria-label");
  brand.setAttribute("aria-label", state === "off" ? brand.dataset.name : brand.dataset.name + " · " + indicator.title);
  // CON-427: the page's one badge; drawn again only when it changes, so it is announced once
  const badge = $("#network-status"), pill = networkPill(state);
  if (!badge.firstChild?.isEqualNode(pill)) badge.replaceChildren(pill);
  const row = $("#set-network");
  if (row) row.textContent = networkValue();
  // CON-366, CON-371, CON-373: why it stopped, or why no traffic passes, in the active connection's row
  const reason = $("#network-list .net-reason");
  if (reason) {
    const why = networkWhy(state);
    reason.hidden = !why;
    reason.classList.toggle("bad", state === "failed" || state === "noai");
    if (reason.textContent !== why) reason.textContent = why;
  }
  for (const b of document.querySelectorAll("#network-list .net-power")) netPowerPaint(b);
  netPingPaint();
}

/** CON-444: the one button of a connection: play, connecting (a press cancels) or a red stop, always from the console's
 *  status. `netMoves` holds a press whose answer is on its way: "start" or "stop" by the connection's id. */
const netMoves = new Map();
function netPowerState(id) {
  const move = netMoves.get(id);
  if (move) return move === "start" ? "connecting" : "stop";
  if (id !== network.active || network.state === "failed") return "play";
  return ["orange", "retrying"].includes(network.state) ? "connecting" : "stop";
}
function netPowerPaint(b) {
  const id = b.dataset.id, state = netPowerState(id), moving = netMoves.has(id);
  const name = t({ play: "netStart", stop: "netStop", connecting: moving ? "net_orange" : "netCancel" }[state]);
  b.disabled = moving;
  if (moving || state === "connecting") b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  if (b.title !== name) { b.title = name; b.setAttribute("aria-label", name); }
  if (b.dataset.state === state) return;
  b.dataset.state = state;
  b.replaceChildren(state === "connecting" ? h("span", { class: "task-mark running", "aria-hidden": true }) : icon(state));
}
async function netPowerPress(id) {
  const start = netPowerState(id) === "play";
  // a stopped route is still the active one: `use` would leave it as it is, `reset` starts it from zero
  const body = !start ? { action: "use", id: "" } : id === network.active ? { action: "reset" } : { action: "use", id };
  netMoves.set(id, start ? "start" : "stop");
  networkPaint();
  const info = await networkAction(null, () => netApi(body), start ? "netUsed" : "netStopped");
  netMoves.delete(id);
  if (!info) { networkPaint(); return; }
  renderNetwork();
  if (start) { clearTimeout(networkSoon); networkSoon = setTimeout(networkPoll, 1000); }   // the check's result follows
}
function netPowerButton(id) {
  const b = iconButton("play", "", () => netPowerPress(id), "net-power");
  b.dataset.id = id;
  netPowerPaint(b);
  return b;
}

/** CON-368: each connection's kind as an icon (drawn in the page, rule 7), a colour and a label. Only the kind comes
 *  from the console, never the server or the link. */
const NET_KIND = { vless: ["bolt", "VLESS"], vmess: ["cloud", "VMess"], trojan: ["shield", "Trojan"], shadowsocks: ["lock", "Shadowsocks"],
  json: ["code", "JSON"], ssh: ["terminal", "SSH"], system: ["monitor", ""], v2ray: ["globe", "V2Ray"] };
const netKindOf = p => NET_KIND[p.kind] ? p.kind : NET_KIND[p.type] ? p.type : "v2ray";
const netKindLabel = kind => NET_KIND[kind][1] || t("net_system");
function netKindIcon(p) {
  const kind = netKindOf(p);
  return h("span", { class: "net-kind-icon", "data-kind": kind, "aria-hidden": true }, icon(NET_KIND[kind][0], 18));
}
function netKindBadge(p) {
  const kind = netKindOf(p);
  return h("span", { class: "net-kind", "data-kind": kind, title: t("netType") + ": " + netKindLabel(kind) }, netKindLabel(kind));
}

/** CON-369: the row's ping: "120 ms · good" with a coloured dot (the word says it too), "Testing…" or a short reason. */
function netPingView(id) {
  const r = network.pings?.[id];
  if (!r) return h("span", { class: "net-ping", hidden: true });
  if (r.state === "run") return h("span", { class: "net-ping run", "aria-busy": "true" }, h("span", { class: "dot", "aria-hidden": true }), t("netPing_run"));
  if (r.state === "ok") return h("span", { class: "net-ping " + (r.tone || "good") },
    h("span", { class: "dot", "aria-hidden": true }), h("bdi", { dir: "ltr" }, L.num(r.ms) + " ms"), " · " + t("netPing_" + (r.tone || "good")));
  if (r.state === "vpn") return h("span", { class: "net-ping vpn" }, h("span", { class: "dot", "aria-hidden": true }), t("netPing_vpn"));
  return h("span", { class: "net-ping bad" }, h("span", { class: "dot", "aria-hidden": true }),
    t("netPingWhy_" + (["timeout", "refused", "dns", "unreachable", "system", "profile"].includes(r.why) ? r.why : "failed")));
}
function netPingPaint() {
  for (const p of network.profiles) {
    const old = $(`#network-list [data-key="${CSS.escape(p.id)}"] .net-ping`);
    if (old) old.replaceWith(netPingView(p.id));
  }
}
const netPinging = () => Object.values(network.pings || {}).some(r => r.state === "run");

/** The Settings list's value: the active connection's name, or Off. */
const networkValue = () => netActive()?.name || networkLabel("off");

let networkBusy = 0, networkSoon = 0;   // CON-364: short actions on their way; a long install never counts
async function networkPoll() {
  clearTimeout(networkSoon);
  if (networkBusy || document.hidden) return;
  try {
    const info = await netApi();
    if (networkBusy || !info.mode) return;
    const changed = info.active !== network.active || info.version !== network.version || info.xray !== network.xray ||
      JSON.stringify(info.profiles) !== JSON.stringify(network.profiles);
    Object.assign(network, info);
    if (changed && !netForm && $("#card-network") && !$("#card-network").contains(document.activeElement)) renderNetwork();
    networkPaint();
    // CON-359: while it retries, the attempt number follows within 2 seconds
    if (["retrying", "orange", "blocked"].includes(network.state)) networkSoon = setTimeout(networkPoll, 2000);
    if (netPinging()) { clearTimeout(networkSoon); networkSoon = setTimeout(networkPoll, 1000); }  // CON-369: the results follow
    netProgramFollow(info);
  } catch {
    // CON-364: no answer from the console is not "Offline": the route may be fine; ask again soon
    if (network.mode !== "off") { network.state = "noanswer"; networkPaint(); networkSoon = setTimeout(networkPoll, 5000); }
  }
}

// CON-356, CON-357: the form, a question or the install steps stand inside the page, never in a box over it.
let netForm = null;   // the node of the open form or question
let netRun = null;    // { title, steps: [{ id, state, why }], lines, done } of the install on show
const NET_TONE = { wait: "idle", run: "warn", done: "ok", error: "bad" };
const netSteps = ids => ids.map(id => ({ id, state: "wait", why: "" }));
function netStepsView() {
  return h("div", { class: "dev-flow net-steps", id: "network-steps", role: "status" },
    h("div", { class: "dev-head" }, h("div", {}, h("h4", {}, netRun.title))),
    h("ul", { class: "rows" }, ...netRun.steps.map(x => h("li", { "data-step": x.id, "data-state": x.state },
      h("span", { class: "set-label" }, t("netStep_" + x.id), x.why && h("small", { class: "note bad" }, x.why)),
      h("span", { class: "status-pill " + NET_TONE[x.state] }, h("span", { class: "dot", "aria-hidden": true }), h("span", {}, t("netSt_" + x.state)))))),
    // CON-367: the last lines of the install, as the console or the server reported them
    netRun.lines?.length ? h("pre", { class: "con-log-lines net-lines", id: "network-lines", dir: "ltr", "aria-live": "polite" }, netRun.lines.join("\n")) : null,
    netRun.done && h("div", { class: "dev-actions" },
      button({ id: "network-steps-close", class: "small primary", onclick: () => { netRun = null; netDraw(); } }, t("close"))));
}
function netDraw() {
  const box = $("#network-flow");
  if (!box) return;
  box.replaceChildren(...[netForm, netRun && netStepsView()].filter(Boolean));
  box.hidden = !box.children.length;
  const add = $("#network-new");
  // CON-364: New works while an install or a retry runs; only an open form or a full list turns it off
  if (add) add.disabled = netFull() || !!netForm;
}
function netBegin(title, ids) { netRun = { title, steps: netSteps(ids), done: false }; netDraw(); }
/** Sets one step; a step that starts finishes the ones before it. */
function netStep(id, state, why = "") {
  if (!netRun) return;
  const at = netRun.steps.findIndex(x => x.id === id);
  if (at < 0) return;
  netRun.steps.forEach((x, i) => { if (i < at && x.state !== "error") x.state = "done"; });
  netRun.steps[at] = { id, state, why };
  netDraw();
}
function netMerge(list, lines) {
  if (!netRun || !list) return;
  for (const x of list) {
    const at = netRun.steps.findIndex(y => y.id === x.id);
    if (at >= 0) netRun.steps[at] = { id: x.id, state: x.state, why: x.why ? networkError({ message: x.why, detail: x.detail }) : "" };
  }
  if (Array.isArray(lines)) netRun.lines = lines;
  netDraw();
}
/** An error on a running step names its reason; the Close button then lets the owner leave the steps. */
function netFinish(ok, e) {
  if (!netRun) return;
  if (ok) netRun.steps.forEach(x => { if (x.state !== "error") x.state = "done"; });
  else if (!netRun.steps.some(x => x.state === "error")) {
    const running = netRun.steps.findIndex(x => x.state === "run");
    const i = running >= 0 ? running : Math.max(0, netRun.steps.findIndex(x => x.state === "wait"));
    netRun.steps[i] = { id: netRun.steps[i].id, state: "error", why: networkError(e) };
  }
  netRun.done = true;
  netDraw();
}

// An install can outlast a site request. Poll its receipt without replaying the action.
async function netReceipt(body, paint) {
  let result = await netApi(body);
  paint(result.steps, result.lines);
  while (result.pending) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    const id = result.pending;
    result = await netApi({ action: "progress", id }).catch(e => {
      if (e.message === "net_slow") return { pending: id };
      throw e;
    });
    paint(result.steps, result.lines);
  }
  return result;
}

// CON-426, CON-433: a local install shows its step on its own buttons (the program's row, a connection's row), like Check
// for update (CON-53). The step outlives a redraw of Settings, and a page opened while it runs reads it from the status.
let netProgram = null;      // { program, id: "download" | "install", percent } while it runs
let netProgramOwn = false;  // this page started it and follows its receipt
const netProgramOf = (program, steps) => ({ ...(steps?.find(x => x.state === "run") || { id: "download" }), program });
function netProgramButton(program, props = {}) {
  const b = button({ ...props, class: "small update-btn net-program", "data-program": program, onclick: () => netProgramStart(program) }, icon("download", 16),
    h("span", { class: "update-text", "aria-live": "polite" }));
  netProgramPaintOne(b);
  return b;
}
function netProgramPaintOne(b) {
  const program = b.dataset.program, run = netProgram?.program === program ? netProgram : null, percent = run?.id === "download" ? run.percent ?? -1 : -1;
  b.disabled = !!netProgram;   // one install at a time
  b.classList.toggle("busy", !!run);
  if (run) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  b.style.setProperty("--p", run?.id === "install" ? "100%" : Math.max(0, percent) + "%");
  b.querySelector(".update-text").textContent = !run ? t(netVersion(program) ? "netUpdate" : "netInstall", { program: netProgramName(program) })
    : t(run.id === "install" ? "netLocalInstalling" : "netDownloading") + (percent >= 0 ? ` ${L.num(percent)}${L.lang === "fa" ? "٪" : "%"}` : "");
}
function netProgramPaint() {
  for (const b of document.querySelectorAll("#card-network .net-program")) netProgramPaintOne(b);
  for (const b of document.querySelectorAll("#card-network .net-remove")) b.disabled = !!netProgram;
}
/** From the status: a run that another page (or this one before a reload) started. Its end shows in the log. */
function netProgramFollow(info) {
  if (netProgramOwn) return;
  const ran = !!netProgram;
  if (!info.program && !ran) return;
  netProgram = info.program ? netProgramOf(info.program, info.steps) : null;
  netProgramPaint();
  if (info.program) { clearTimeout(networkSoon); networkSoon = setTimeout(networkPoll, 1000); }
  else netLogLoad();
}

async function netProgramStart(program) {
  if (netProgram) return;
  if (netRun && !netRun.done) { toast(t("netErr_busy"), "error"); return; }
  let said = "";
  netProgramOwn = true;
  netProgram = netProgramOf(program);
  netProgramPaint();
  try {
    const info = await netReceipt({ action: netVersion(program) ? "update" : "install", program }, (steps, lines) => {
      if (steps?.some(x => x.state === "run")) netProgram = netProgramOf(program, steps);
      netProgramPaint();
      if (lines && said !== (said = lines.join("\n"))) netLogLoad();   // each new line of the run shows in the log
    });
    Object.assign(network, info);
    netProgram = null;
    if (!netForm && $("#card-network")) renderNetwork();
    else networkPaint();
    toast(t("saved"));
  } catch (e) { toast(networkError(e), "error"); }
  finally {
    netProgram = null;
    netProgramOwn = false;
    netProgramPaint();
    netLogLoad();
  }
}

/** CON-434: Remove of the console's own copy. In use: only a word that says so. Else it asks and names who needs it. */
async function netProgramRemove(trigger, program) {
  const name = netProgramName(program), users = network.profiles.filter(p => p.program === program), used = users.find(p => p.id === network.active);
  if (used) {
    await dialog([h("p", { dir: "auto" }, t("netRemoveUsed", { program: name, name: used.name }))], [{ value: "", label: t("close") }]);
    return;
  }
  const names = users.map(p => "\u2068" + p.name + "\u2069").join(L.lang === "fa" ? "، " : ", ");
  if (!await ask([t("netRemoveAsk", { program: name }), users.length && t("netRemoveNeeds", { program: name, names })].filter(Boolean), t("netRemove"), true)) return;
  if (await networkAction(trigger, () => netApi({ action: "remove", program }), "netRemoved")) renderNetwork();
}

/** CON-433: one row per program: its version, or that it is missing; Install or Update, and Remove for the console's own copy. */
function netProgramRow(program) {
  const name = netProgramName(program), version = netVersion(program);
  const remove = network.own?.includes(program) && button({ class: "small danger net-remove", disabled: !!netProgram,
    onclick: () => netProgramRemove(remove, program) }, icon("trash", 16), t("netRemove"));
  const row = setField("box", version ? name + " " + version : t("netMissing", { program: name }), t("netRuns_" + program) + " " + t("netLocal"),
    h("span", { class: "net-acts" }, netProgramButton(program, program === "sing-box" ? { id: "network-install" } : {}), remove));
  row.classList.add("set-stack");
  row.dataset.programRow = program;
  return row;
}

async function networkCommand(body) {
  try {
    const result = await netReceipt(body, netMerge);
    netFinish(true);
    return result;
  } catch (e) {
    const info = await netApi().catch(() => null);
    netMerge(info?.steps, info?.lines);
    netFinish(false, e);
    throw e;
  }
}

/** Runs one action with its button busy; every result ends in a toast. CON-364: another action (stop, New, start) is
 *  never refused because one is on its way; only the same button waits. A long one (install, SSH setup) is `long`. */
async function networkAction(trigger, run, done = "saved", long = false) {
  if (trigger?.getAttribute("aria-busy")) return;
  if (!long) networkBusy++;
  trigger?.setAttribute("aria-busy", "true");
  if (trigger) trigger.disabled = true;
  try {
    const info = await run();
    if (info?.mode) {
      Object.assign(network, info);
      networkPaint();
      toast(typeof done === "function" ? done(info) : t(done));
    }
    return info;
  } catch (e) { toast(networkError(e), "error"); }
  finally {
    trigger?.removeAttribute("aria-busy");
    if (trigger) trigger.disabled = false;
    if (!long) networkBusy--;
    netDraw();
    netLogLoad();
  }
}

/** CON-362: made-up samples of every kind the field takes; never a real address, id or key. */
const NET_SAMPLE = ["vless://…@example.com:443?security=reality#Office", "vmess://…", "trojan://…@example.com:443#Office",
  "ss://…@example.com:8388#Office", '{ "outbounds": [ { "type": "vless", … } ] }'].join("\n");

/** One question or form inside the page: its parts, then Cancel and the step's own button (Enter sends it). */
function networkStage(title, body, buttons, check) {
  return new Promise(done => {
    const finish = value => { netForm = null; netDraw(); done(value); };
    const main = buttons.find(b => b.cls === "primary");
    const send = e => {
      e.preventDefault();
      const why = check?.();
      if (why) { toast(why, "error"); return; }
      finish(main.value);
    };
    netForm = h("form", { class: "dev-flow net-stage", novalidate: true, onsubmit: send },
      h("div", { class: "dev-head" }, h("div", {}, h("h4", {}, title))), ...body,
      h("div", { class: "dev-actions" }, ...buttons.map(b => button(
        { class: b.cls || "", type: b === main ? "submit" : "button", "data-value": b.value, onclick: b === main ? undefined : () => finish(b.value) }, b.label))));
    netDraw();
    netForm.querySelector("input, textarea")?.focus({ preventScroll: true });
  });
}

/** CON-346, CON-347, CON-352: pin the host key, try this computer's own keys with no prompt, then the password; every
 *  step shows in the page with its reason, and nothing changes on the server or the route before the plan is approved. */
async function networkLogin(address, name) {
  netBegin(t("netInstalling", { name }), ["ssh", "login", "download", "install", "service", "check"]);
  const actions = label => [{ value: "", label: t("cancel") }, { value: "yes", label: t(label), cls: "primary" }];
  let id = "", host;
  try {
    netStep("ssh", "run");
    try { host = await netApi({ action: "host", address, name }, 2 * NET_WAIT); }
    catch (e) { netFinish(false, e); throw e; }
    id = host.id;
    const verified = await networkStage(t("netVerify"), [h("bdi", { dir: "ltr", class: "net-key" }, address),
      h("p", { class: "note" }, t("netFingerprint")), h("code", { dir: "ltr", class: "net-key" }, host.fingerprint),
      h("p", { class: "note" }, t("netKeyFirst"))], actions("netInspect"));
    if (verified !== "yes") { netRun = null; return; }
    netStep("ssh", "done");
    netStep("login", "run");
    let plan, why = "";
    try { plan = await netApi({ action: "login", id }, 2 * NET_WAIT); }
    catch (e) {
      if (!/^net_key$/.test(e.message)) { netFinish(false, e); throw e; }
      why = "netErr_key";
    }
    while (!plan) {
      const password = h("input", { type: "password", autocomplete: "off", dir: "ltr", id: "network-password" });
      const answer = await networkStage(t("netPassword"), [h("bdi", { dir: "ltr", class: "net-key" }, address),
        h("p", { class: "note bad", role: "alert" }, t(why)), field(t("netPassword"), password, t("netOnce"))], actions("netInspect"));
      const secret = password.value;
      password.value = "";
      if (answer !== "yes" || !secret) { netRun = null; return; }
      try { plan = await netApi({ action: "login", id, password: secret }, 2 * NET_WAIT); }
      catch (e) {
        if (!/^net_(password|key)$/.test(e.message)) { netFinish(false, e); throw e; }
        why = "netErr_password";
        toast(t(why), "error");
      }
    }
    id = plan.id;
    netStep("login", "done");
    // CON-367: what is installed, where, how long it takes and what stays as it is, before the owner approves
    const ok = await networkStage(t("netPlan"), [h("bdi", { dir: "ltr", class: "net-key" }, address + " · " + plan.os),
      h("p", { class: "note" }, t(plan.auth === "key" ? "netByKey" : "netByPassword")),
      h("p", { class: "note", id: "network-plan-what" }, t("netWhat", { port: L.num(plan.port), host: plan.sni })),
      h("ul", {}, ...["netPackage", "netService", "netKey", "netConnect"].map(key =>
        h("li", {}, t(key, { port: plan.port, host: plan.sni })))),
      h("p", { class: "note", id: "network-plan-time" }, t("netTime")),
      h("p", { class: "note" }, t("netKeep"))], actions("netApprove"));
    if (ok !== "yes") { netRun = null; return; }
    const confirmed = id;
    id = "";
    netStep("download", "run");
    return await networkCommand({ action: "confirm", id: confirmed });
  } finally {
    if (id) await netApi({ action: "cancel", id }).catch(() => {});
    netDraw();
  }
}

/* CON-361: a QR is read in the page. The browser's own BarcodeDetector when it has one, else jsQR (Apache-2.0, kept in
   static/vendor and loaded only when needed; rule 7). Safari and the iPhone app have no BarcodeDetector. */
let netQrLib = null;
const netJsQr = () => netQrLib ||= new Promise((done, fail) => {
  if (window.jsQR) return done(window.jsQR);
  const script = h("script", { src: "static/vendor/jsQR.js?v=" + BUILD });
  script.onload = () => window.jsQR ? done(window.jsQR) : fail(new Error("netQr_failed"));
  script.onerror = () => { netQrLib = null; fail(new Error("netQr_failed")); };
  document.head.append(script);
});
let netNativeQr = null;
const netNative = () => netNativeQr ||= (async () => {
  if (!window.BarcodeDetector) return null;
  try {
    const formats = typeof BarcodeDetector.getSupportedFormats === "function" ? await BarcodeDetector.getSupportedFormats() : ["qr_code"];
    return formats.includes("qr_code") ? new BarcodeDetector({ formats: ["qr_code"] }) : null;
  } catch { return null; }
})();
/** The text of the QR in the camera's picture, or "". */
const netCanvas = document.createElement("canvas");
async function netDecode(video, width, height) {
  const detector = await netNative();
  if (detector) {
    try { const [code] = await detector.detect(video); return code?.rawValue || ""; } catch { return ""; }
  }
  const jsQR = await netJsQr();
  const scale = Math.min(1, 800 / Math.max(width, height)), ctx = netCanvas.getContext("2d", { willReadFrequently: true });
  netCanvas.width = Math.max(1, Math.round(width * scale)); netCanvas.height = Math.max(1, Math.round(height * scale));
  ctx.drawImage(video, 0, 0, netCanvas.width, netCanvas.height);
  const img = ctx.getImageData(0, 0, netCanvas.width, netCanvas.height);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data || "";
}
/** The camera's error in words, with what to do instead. */
function netCameraWhy(e) {
  if (!window.isSecureContext) return "netQr_secure";
  const name = e?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError") return "netQr_denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "netQr_nocam";
  if (name === "NotReadableError" || name === "AbortError") return "netQr_busy";
  return e?.message === "netQr_nocam" ? "netQr_nocam" : "netQr_failed";
}
/** Puts the read text in the field and tells the form (it recognizes it at once). */
function netFound(input, text, note) {
  input.value = text.trim();
  input.dispatchEvent(new Event("input", { bubbles: true }));
  note.hidden = true;
  toast(t("netQr_read"));
}
function netQrFail(note, key) {
  note.textContent = t(key);
  note.hidden = false;
  toast(t(key), "error");
}

async function networkScan(input, note) {
  note.hidden = true;
  const video = h("video", { muted: true, playsinline: true, autoplay: true, class: "net-video" });
  video.muted = true;
  let stream, timer, modal;
  try {
    if (!window.isSecureContext) throw new Error("netQr_secure");
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("netQr_nocam");
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    video.srcObject = stream;
    netJsQr().catch(() => {});   // starts loading while the camera opens
    const done = dialog([h("h3", {}, t("netScan")), video, h("p", { class: "note" }, t("netScanHint"))], [{ value: "", label: t("cancel") }]);
    modal = video.closest("dialog");
    const scan = async () => {
      if (!modal.open) return;
      try {
        const text = video.videoWidth ? await netDecode(video, video.videoWidth, video.videoHeight) : "";
        if (text && modal.open) { modal.close(); netFound(input, text, note); return; }
        timer = setTimeout(scan, 200);
      } catch { modal.close(); netQrFail(note, "netQr_failed"); }
    };
    video.play().then(scan).catch(() => { modal.close(); netQrFail(note, "netQr_failed"); });
    await done;
  } catch (e) { if (modal?.open) modal.close(); netQrFail(note, e?.message?.startsWith("netQr_") ? e.message : netCameraWhy(e)); }
  finally { clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); video.srcObject = null; }
}

/** CON-362: what the pasted text is, before Continue. null when empty; { ok, text } or { ok: false, why }. Only the kind
 *  and the reason are shown, never a part of the link. The server still checks it in full (CON-338). */
const netProgramFor = transport => /^(xhttp|splithttp)$/i.test(transport || "") ? "xray" : "sing-box";   // CON-431
const NET_KINDS = { vless: "VLESS", vmess: "VMess", trojan: "Trojan", ss: "Shadowsocks", shadowsocks: "Shadowsocks" };
function netDetect(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  if (text.startsWith("{")) {
    let json;
    try { json = JSON.parse(text); } catch { return { ok: false, why: t("netWhy_json") }; }
    const list = Array.isArray(json?.outbounds) ? json.outbounds : [json];
    const out = list.find(o => o && NET_KINDS[String(o.protocol || o.type || "").toLowerCase()]);
    return out ? { ok: true, program: netProgramFor(out.streamSettings?.network || out.transport?.type), text: t("netIs_json", { kind: NET_KINDS[String(out.protocol || out.type).toLowerCase()] }) }
      : { ok: false, why: t("netWhy_outbound") };
  }
  if (/\s/.test(text)) return { ok: false, why: t("netWhy_one") };
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (!scheme) return { ok: false, why: t("netWhy_start") };
  const kind = scheme !== "shadowsocks" && NET_KINDS[scheme];
  if (!kind) return { ok: false, why: t("netWhy_scheme", { scheme: scheme.slice(0, 20) }) };
  const rest = text.slice(scheme.length + 3);
  const hostPort = /^[^@\s/?#]+@(\[[0-9a-f:.]+\]|[^\s:/?#@[\]]+):\d{1,5}(?:[/?#]|$)/i;
  let whole = hostPort.test(rest), program = netProgramFor(/[?&]type=([a-z]+)/i.exec(rest)?.[1]);
  if (scheme === "vmess") {
    try { const v = JSON.parse(atob(rest.split("#")[0].replace(/-/g, "+").replace(/_/g, "/"))); whole = !!(v?.add && v?.port); program = netProgramFor(v?.net); }
    catch { whole = false; }
  } else if (scheme === "ss" && !rest.split("#")[0].includes("@")) {
    try { whole = /^[^:]+:.*@.+:\d+$/.test(atob(rest.split(/[#?]/)[0].replace(/-/g, "+").replace(/_/g, "/"))); } catch { whole = false; }
  }
  return whole ? { ok: true, program, text: t("netIs_link", { kind }) } : { ok: false, why: t("netWhy_broken", { kind }) };
}
/** The line under the field: a green pill with what it is, or a red one and the reason. */
function netDetectView(result) {
  if (!result) return [];
  return [h("span", { class: "status-pill " + (result.ok ? "ok" : "bad") }, h("span", { class: "dot", "aria-hidden": true }),
    h("span", {}, result.ok ? result.text : t("netUnknown"))), !result.ok && h("small", { class: "note bad" }, result.why)].filter(Boolean);
}

/** CON-345, CON-352: New or Edit as a form inside the page. SSH comes only through the checked setup (networkLogin). */
async function networkEdit(trigger, profile) {
  if (netForm) return;
  const name = h("input", { id: "network-name", dir: "auto", maxlength: 40, autocomplete: "off" });
  name.value = profile?.name || "";
  const kind = choice(["v2ray", "ssh", "system"].map(k => [k, networkLabel(k)]), profile?.type || "v2ray", draw,
    { id: "network-type", disabled: !!profile });
  const link = h("textarea", { id: "network-link", rows: 5, dir: "ltr", autocomplete: "off", autocorrect: "off", autocapitalize: "off",
    spellcheck: "false", placeholder: NET_SAMPLE, "aria-describedby": "network-detect" });
  const detect = h("div", { id: "network-detect", class: "net-detect", role: "status", "aria-live": "polite" });
  const qrNote = h("p", { id: "network-qr-note", class: "note bad", role: "alert", hidden: true });
  const scan = button({ id: "network-scan", class: "small", onclick: () => networkScan(link, qrNote) }, icon("camera", 16), t("netScan"));
  // CON-433: what this connection needs and is not installed; a link for Xray is saved all the same
  const need = h("p", { id: "network-need", class: "note", role: "status" });
  const needs = () => {
    const program = kind.value === "v2ray" && (netDetect(link.value)?.program || profile?.program) || "sing-box";
    need.hidden = kind.value === "system" || (!!netVersion(program) && !netOld(program));
    need.classList.toggle("bad", program !== "xray");
    need.textContent = need.hidden ? "" : t(netOld(program) ? "netErr_old" : program === "xray" ? "netNeedLater" : "netMissing", { program: netProgramName(program) });
  };
  const recognize = () => { detect.replaceChildren(...netDetectView(netDetect(link.value))); needs(); };
  link.addEventListener("input", recognize);
  const address = h("input", { id: "network-address", dir: "ltr", autocomplete: "off", spellcheck: "false", placeholder: "root@203.0.113.7" });
  const parts = h("div", { class: "net-form" });
  function draw() {
    const type = kind.value;
    parts.replaceChildren(...[
      type === "v2ray" && field(t("netProfile"), link, t(profile ? "netReuse" : "netFormats")),
      type === "v2ray" && detect,
      type === "v2ray" && h("div", { class: "net-scan" }, scan),
      type === "v2ray" && qrNote,
      type === "ssh" && field(t("netAddress"), address, t("netServer")),
      type === "system" && h("p", { class: "note" }, t("netSystem")),
      need].filter(Boolean));
    needs();
  }
  draw();
  const go = await networkStage(t(profile ? "netEdit" : "netNew"), [field(t("netName"), name), field(t("netType"), kind), parts],
    [{ value: "", label: t("cancel") }, { value: "yes", label: t(profile ? "save" : "netContinue"), cls: "primary" }], () => {
      // CON-362: Continue says what is missing and keeps the form, never a quiet failure
      const type = kind.value;
      if (type === "ssh" && !profile && !address.value.trim()) { address.focus(); return t("netWhy_address"); }
      if (!name.value.trim() && (type !== "ssh" || profile)) { name.focus(); return t("netWhy_name"); }
      if (type !== "v2ray" || (profile && !link.value.trim())) return "";
      const result = netDetect(link.value);
      recognize();
      if (result?.ok) return "";
      link.focus();
      return result ? result.why : t("netWhy_empty");
    });
  const values = { name: name.value.trim(), type: kind.value, profile: link.value, address: address.value.trim() };
  link.value = "";
  if (go !== "yes") return;
  if (!values.name && !(values.type === "ssh" && values.address)) { toast(t("netErr_profile"), "error"); return; }
  const setup = values.type === "ssh" && !profile;
  if (setup && (netProgram || (netRun && !netRun.done))) { toast(t("netErr_busy"), "error"); return; }
  const info = await networkAction(trigger, () => setup
    ? networkLogin(values.address, values.name || values.address)
    : netApi({ action: "save", id: profile?.id || "", name: values.name, type: values.type, profile: values.profile }),
  // CON-433: a new link whose program is missing is in the list, not in use
  profile ? "saved" : (info => { const last = info.profiles?.at(-1), lacks = last && last.id !== info.active && netLacks(last);
    return lacks ? t(netOld(lacks) ? "netErr_old" : "netAddedNeeds", { program: netProgramName(lacks) }) : t("netAdded"); }), setup);
  if (info) renderNetwork();
}

function networkRow(p) {
  const on = p.id === network.active, lacks = netLacks(p);
  // CON-369: this connection's ping; it runs in the console's background and its result follows in the status
  const ping = iconButton("pulse", t("netPing"), async () => {
    if (await networkAction(ping, () => netApi({ action: "ping", id: p.id }), "netPinging")) networkSoon = setTimeout(networkPoll, 1000);
  }, "net-ping-one");
  const edit = iconButton("edit", t("netEdit"), () => networkEdit(edit, p), "net-edit");
  const remove = iconButton("trash", t("delete"), async () => {
    if (!await ask(t("netDeleteAsk", { name: p.name }), t("delete"), true)) return;
    if (await networkAction(remove, () => netApi({ action: "delete", id: p.id }), "netDeleted")) renderNetwork();
  }, "danger net-delete");
  // CON-427: only whether it is in use; the route's state is the badge of the page's head
  const state = h("span", { class: "status-pill idle" },
    h("span", { class: "dot", "aria-hidden": true }), h("span", {}, t(on ? "netInUse" : "netIdle")));
  return h("li", { "data-key": p.id, class: "set-row dev-row net-row" + (on ? " net-on" : "") },
    netKindIcon(p),
    h("span", { class: "set-label" }, h("span", { class: "dev-name" }, h("bdi", { dir: "auto" }, p.name))),
    h("span", { class: "net-meta" }, netKindBadge(p), netPingView(p.id), state),
    on && h("p", { class: "note net-reason", role: "alert", hidden: true }),
    // CON-433: a connection that waits for its program says so, with the install beside it in place of play
    lacks && h("div", { class: "net-need" }, h("p", { class: "note" }, t(netOld(lacks) ? "netErr_old" : "netNeeds", { program: netProgramName(lacks) })), netProgramButton(lacks)),
    ping, h("span", { class: "net-acts" }, edit, remove, (on || !lacks) && netPowerButton(p.id)));
}

function netHead(pingAll, add) {
  return h("div", { class: "set-row net-head" }, pingAll, h("span", { class: "net-acts" }, add));
}

function netPrograms() {
  const section = devSection(t("netProgram"), ...Object.keys(NET_PROGRAMS).map(netProgramRow));
  section.classList.add("net-programs");
  return section;
}

function renderNetwork() {
  const full = netFull();
  const add = button({ id: "network-new", class: "small primary", disabled: full, title: full ? t("netFull", { n: L.num(network.max) }) : null, onclick: () => networkEdit(add) }, icon("plus", 16), t("netNew"));
  const pingAll = button({ id: "network-ping", class: "small", disabled: !network.profiles.length, onclick: async () => {
    if (await networkAction(pingAll, () => netApi({ action: "ping" }), "netPinging")) networkSoon = setTimeout(networkPoll, 1000);
  } }, icon("pulse", 16), t("netPing"));
  const head = netHead(pingAll, add);
  const list = network.profiles.length
    ? h("ul", { class: "rows net-list", id: "network-list" }, ...network.profiles.map(networkRow))
    : h("p", { class: "note dev-list-note", id: "network-list" }, t("netNone"));
  const clear = button({ id: "network-log-clear", class: "small danger", onclick: async () => {
    if (await ask(t("netClearAsk"), t("netClear"), true))
      if (await networkAction(clear, () => netApi({ action: "clearLog" }))) toast(t("netCleared"));
  } }, icon("trash", 16), t("netClear"));
  const report = h("section", { class: "set-sec con-log net-report" }, h("div", { class: "set-sec-head" }, h("h3", {}, t("netLog")),
    h("span", { class: "net-acts" },
      button({ type: "button", class: "small", id: "network-log-refresh", onclick: () => netLogLoad(true) }, icon("refresh", 16), t("netLogRefresh")),
      button({ type: "button", class: "small", id: "network-log-copy", onclick: async () => {
        const ok = await copyText($("#network-log")?.textContent || "");
        toast(t(ok ? "copied" : "copyFailed"), ok ? "ok" : "error");
      } }, icon("copy", 16), t("copy")), clear)),
    h("pre", { class: "con-log-lines", id: "network-log", dir: "ltr", tabindex: "0" }, t("reading")),
    h("p", { class: "note" }, t("netLogNote")));
  setPage("network", "network", "",
    h("section", { class: "set-sec" }, h("div", { class: "set-sec-head" }, h("h3", {}, t("netList"))),
      h("div", { class: "set-box net-sec" }, head, h("div", { id: "network-flow", class: "net-flow", hidden: true }), list,
        h("p", { class: "note dev-list-note net-scope" }, t("netScope")))),
    netPrograms(), report);
  networkPaint();
  netDraw();
  netLogLoad();
}

/** CON-363: the report's last lines, read when the page opens, after each action and on Refresh. */
let netLogRead = 0;
async function netLogLoad(said = false) {
  const box = $("#network-log");
  if (!box) return;
  const read = ++netLogRead;
  try {
    const { lines } = await netApi({ action: "log" });
    if (read !== netLogRead) return;
    box.textContent = lines?.length ? lines.join("\n") : t("netLogEmpty");
    box.scrollTop = box.scrollHeight;
    if (said) toast(t("netLogRead"), "info");
  } catch (e) { if (read === netLogRead) box.textContent = networkError(e); }
}
