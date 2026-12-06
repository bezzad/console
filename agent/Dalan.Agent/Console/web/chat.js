/* The Claude tab: its bar (usage ring, session, state, Claude health), the new-session home and the chat. */
"use strict";
const ENGINE_NAME = { claude: "Claude", codex: "Codex" };
const MODE_ICON = { default: "🔐", auto: "🤖", acceptEdits: "✏️", plan: "📝", bypassPermissions: "⚡" };
const TOOL_ICON = { Bash: "⌘", Read: "📄", Edit: "✏️", Write: "📝", MultiEdit: "✏️", Grep: "🔎", Glob: "🗂", WebFetch: "🌐", WebSearch: "🌐", Task: "🤖", TodoWrite: "☑️" };
const chatQuery = (extra) => ({ sid: S.sid || "", account: S.account, codex_account: S.codexAccount, cwd: S.cwd, project: S.project || "", engine: S.engine, model: S.model, effort: S.effort, mode: S.mode, ...extra });

function modelLabel(m) {
  if (m === "default") return t("default");
  if (m.startsWith("ollama:")) return "💻 " + m.slice(7) + " (local)";
  return m.replace(/^claude-/, "");
}
const effortLabel = (e) => e === "default" ? t("default") : e;
function acctLabel(name) {  // the account's label (often the email), else the id; "pc" is this PC's own sign-in
  if (name === "pc") return t("thisPc");
  return (S.st?.accounts || []).find((x) => x.name === name)?.label || name;
}
const unmark = (text) => String(text).replace(/[ \t]*\[\[console:remember\]\][^\n]*/g, "").replace(/\s*\[\[console:(end|archive)\]\]\s*/g, "\n").trim();  // the engines' markers
const usesAccount = () => S.engine === "claude" && !S.model.startsWith("ollama:");
/* CON-64: on Codex the chip is the chat's Codex account */
const onCodex = () => S.engine === "codex";
const chipAccounts = () => onCodex() ? (S.st?.codex_accounts || []) : (S.st?.accounts || []);
const chipAccount = () => onCodex() ? S.codexAccount : S.account;
function codexLabel(name) {
  if (name === "pc") return t("thisPc");
  return (S.st?.codex_accounts || []).find((x) => x.name === name)?.label || name;
}
const chipLabel = (name) => onCodex() ? codexLabel(name) : acctLabel(name);

function closeSessionPanels() { popAcct(false); }
/* ---- the bar on top of the Claude tab ---- */
/* CON-68: two rows: the state dot and the title; then the account and project on the left, End, Archive and New on the right */
/** "rtl" when a text's first strong letter is Persian or Arabic, "ltr" when Latin, else "" (the page's own). */
function textDir(text) {
  const m = String(text || "").match(/[A-Za-z\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/);
  return !m ? "" : /[A-Za-z]/.test(m[0]) ? "ltr" : "rtl";
}
function chatBar() {
  const home = !S.cwd;
  $(".chat-head").hidden = home;
  $(".chat-head").dir = textDir(S.title);  // the dot starts the title in the title's own direction
  $("#chat-title").replaceChildren(...(home ? [] : [h("span", { class: "title-text", dir: "auto" }, S.title || "")]));
  $("#chat-title").title = home ? "" : [S.title, S.project, S.cwd].filter(Boolean).join("\n");  // the folder only on hover
  $("#chat-project").replaceChildren(...(home || !S.project ? [] : [h("span", { class: "badge", dir: "auto", title: S.cwd || "" }, projectLabel(S.project, 14))]));  // the project is a badge (CON-33)
  $("#btn-home").hidden = home;
  $("#btn-end").hidden = home;
  $("#btn-archive").hidden = home || !S.sid;
  const st = $("#chat-state");
  st.hidden = home;
  const state = S.busy ? (S.thinking ? t("thinking") : t("working")) : S.ws ? t("ready") : t("offline");
  st.className = "chat-state " + (S.busy ? (S.thinking ? "think" : "busy") : S.ws ? "ok" : "");
  $("#chat-state-text").textContent = state;
  st.title = [state, healthNote(), ctxOf() && usesAccount() ? `${t("context")}: ${ctxOf().note}` : ""].filter(Boolean).join("\n");  // the dot alone; the words in its tooltip
  $("#btn-stop").hidden = !S.busy;
  acctChip();
  $(".chat-bar").hidden = home && $("#acct-anchor").hidden;
}
/* ---- CON-32: the session's own account, beside its state; a pick switches only this session ---- */
function acctChip() {
  const b = $("#chat-acct");
  $("#acct-anchor").hidden = !(usesAccount() || onCodex()) || !chipAccounts().length;
  if ($("#acct-anchor").hidden) popAcct(false);
  const cur = chipAccount(), name = chipLabel(cur);
  if (onCodex()) {
    b.className = "button acct-chip";
    b.replaceChildren(icon(cur === "pc" ? "monitor" : "user", 16), h("span", { class: "acct-label", dir: "auto" }, name));
    b.title = `${t("codexAccount")}: ${name}`;
  } else {  // the same ring and numbers as the app header's usage button, for this session's account (CON-69)
    const h5 = usedOf(cur, "five_hour"), wk = usedOf(cur, "seven_day"), pct = (v) => v == null ? "–" : L.num(v) + "%";
    b.className = "button acct-chip " + (h5 == null && wk == null ? "" : level(Math.max(h5 ?? 0, wk ?? 0)));
    b.replaceChildren(ring([h5, wk]), h("span", { class: "acct-label", dir: "auto" }, name), h("span", { class: "usage-num", dir: "ltr" }, `${pct(h5)} · ${pct(wk)}`));
    b.title = `${t("sessionAccount")}: ${name}\n${t("fiveHour")} ${pct(h5)}, ${t("weekly")} ${pct(wk)}`;
  }
  b.setAttribute("aria-label", b.title.replace("\n", " — "));
}
function popAcct(open) {
  const pop = $("#acct-pop"), b = $("#chat-acct");
  setPopover(b, pop, open);
  if (!open) return;
  // CON-69: one small row per account: a radio circle, the name (and "Active"), then both windows as thin bars; a tap anywhere picks it
  const accounts = chipAccounts().map((a) => {
    const selected = a.name === chipAccount();
    const choose = button({ class: "selection-row", "aria-pressed": String(selected), onclick: (e) => { e.stopPropagation(); pickAccount(a.name); } },
      h("span", { class: "radio", "aria-hidden": "true" }), h("span", { class: "acct-label", dir: "auto" }, chipLabel(a.name)),
      selected ? h("span", { class: "acct-active" }, t("active")) : null);
    const windows = onCodex() ? null : h("div", { class: "account-windows", "data-account": a.name }, ...usageParts(a.name, true));
    return h("div", { class: "account-option", onclick: () => pickAccount(a.name) }, choose, windows);
  });
  pop.replaceChildren(
    h("div", { class: "pop-head" },
      h("h2", { id: "session-account-title", class: "card-title", title: onCodex() ? t("codexPopNote") : S.cwd ? t("acctPopNote") : t("acctPopNew") }, t(onCodex() ? "codexAccount" : "sessionAccount")),
      button({ type: "button", class: "small", onclick: openAccounts }, t("manageAccounts"))),
    h("div", { class: "acct-menu" }, ...accounts));
  pop.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
}
function pickAccount(name) {
  popAcct(false);
  $("#chat-acct").focus({ preventScroll: true });
  if (onCodex()) { pickCodexAccount(name); return; }
  if (name === S.account) return;
  S.st = { ...S.st, default_account: name };  // CON-32: the pick is also the default of new sessions
  if (!S.cwd) {
    S.account = name; chatBar(); usageRing(); toast(t("acctNew", { name: acctLabel(name) }));
    api("/api/settings", { default_account: name }).then((st) => { S.st = { ...S.st, ...st }; }).catch((e) => toast(e.message, "error"));
    return;
  }
  send({ t: "account", name });  // the server answers with the new state (after the current answer, when busy) and saves the default
  toast(t(S.busy ? "acctAfter" : "acctSwitched", { name: acctLabel(name) }), "info");
}
/* CON-64: a chat's Codex account, from its next message; also the default of new Codex chats */
function pickCodexAccount(name) {
  if (name === S.codexAccount) return;
  S.codexAccount = name;
  S.st = { ...S.st, default_codex_account: name };
  chatBar(); toast(t("codexSet", { name: codexLabel(name) }), "info");
  if (S.cwd && S.ws) send({ t: "codex_account", name });
  else api("/api/settings", { default_codex_account: name }).then((st) => { S.st = { ...S.st, ...st }; }).catch((e) => toast(e.message, "error"));
}
$("#chat-acct").onclick = (e) => {
  e.stopPropagation();
  popAcct($("#acct-pop").hidden);
};
$("#acct-pop").onclick = (e) => e.stopPropagation();
document.addEventListener("click", closeSessionPanels);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if ($("#acct-pop").hidden) return;
  closeSessionPanels();
  $("#chat-acct").focus({ preventScroll: true });
});
/** Claude's health for the state dot's tooltip: its version, or the reason when not ok. */
function healthNote() {
  const v = S.st?.version;
  if (!v || S.engine !== "claude") return "";
  return v.status === "ok" ? `Claude ${v.installed}` : v.installed ? `Claude ${v.installed}: ${v.message}` : t("claudeMissing");
}
/** An account's usage: its two limit meters (small ones in the account picker), or one line saying why there are none. */
function usageParts(name, small) {
  const u = S.usage.find((a) => a.name === name), m = small ? miniMeter : meter;
  if (u && !u.error && (u.five_hour || u.seven_day)) return [m(t("fiveHour"), u.five_hour), m(t("weekly"), u.seven_day)];
  return [h("span", { class: "note", title: u?.error && u.error !== "…" ? u.error : null }, !u || u.error === "…" ? t("reading") : t("noUsage"))];
}
/** CON-69: a small meter: "5-hour · 28m   12%" over a thin bar; the full words in its tooltip. */
function miniMeter(label, v) {
  if (!Number.isFinite(v?.used)) return h("div", { class: "meter mini none" }, h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label), h("span", { class: "note" }, t("usageUnavailable"))));
  const reset = Date.parse(v.resets_at), left = Number.isFinite(reset) ? t("resetsIn", { t: L.left(v.resets_at) }) : t("resetUnavailable");
  return h("div", { class: "meter mini " + level(v.used), title: `${label}: ${t("usedPct", { n: L.num(v.used) })}, ${left}` },
    h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label),
      h("small", { class: "note" }, Number.isFinite(reset) ? L.left(v.resets_at) : t("resetUnavailable")), h("b", {}, L.num(v.used) + "%")),
    h("div", { class: "meter-bar", role: "meter", "aria-valuenow": v.used, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": `${label}, ${left}` },
      h("i", { style: `inline-size:${Math.min(100, v.used)}%` })));
}
/** Used % of an account's limit ("five_hour" or "seven_day"), or null. */
function usedOf(name, key) {
  const u = S.usage.find((a) => a.name === name);
  return !u?.error && Number.isFinite(u?.[key]?.used) ? u[key].used : null;
}
/** Tokens in short: 45k, 1M, 1.5M. */
const tokens = (n) => n >= 1e6 ? L.num(+(n / 1e6).toFixed(1)) + "M" : L.num(Math.round(n / 1000)) + "k";
/** The session's context: {used %, note "45k of 1M tokens"} or null before its first reply. */
function ctxOf() {
  const c = S.ctx;
  return c?.used ? { used: Math.round(c.used * 100 / c.max), note: t("ctxTokens", { n: tokens(c.used), m: tokens(c.max) }) } : null;
}
/** Show both account limit windows wherever the console presents usage. */
function usageRing() {
  acctChip();
  const b = $("#btn-usage"), h5 = usedOf(S.account, "five_hour"), wk = usedOf(S.account, "seven_day");
  const pct = (v) => v == null ? "–" : L.num(v) + "%";
  b.className = "button usage-btn " + (h5 == null && wk == null ? "" : level(Math.max(h5 ?? 0, wk ?? 0)));
  b.replaceChildren(ring([h5, wk]), h("span", { class: "usage-num", dir: "ltr" }, `${pct(h5)} · ${pct(wk)}`));  // CON-69: 5-hour · weekly
  b.setAttribute("aria-label", `${t("usage")} (${acctLabel(S.account)}): ${t("fiveHour")} ${pct(h5)}, ${t("weekly")} ${pct(wk)}`);
  for (const windows of $$("#acct-pop .account-windows")) {
    windows.replaceChildren(...usageParts(windows.dataset.account, true));
  }
  $("#usage-pop").replaceChildren(
    h("div", { class: "pop-head" }, h("b", { dir: "auto" }, acctLabel(S.account)), h("span", { class: "note" }, t("activeAccount"))),
    ...usageParts(S.account),
    h("small", { class: "note" }, t("usageClick")),
    button({ class: "small", onclick: () => openHistory() }, t("tokenHistory")));
}
function popUsage(open) {
  const pop = $("#usage-pop"), b = $("#btn-usage");
  setPopover(b, pop, open);
}
/** ⚙︎ Settings with the AI accounts card open and in view. */
function openAccounts() {
  popUsage(false); popAcct(false);
  const k = onCodex() ? "codex" : "accounts";  // CON-64: on Codex, its own accounts
  store.set("fold." + k, true);
  show("settings");
  setTimeout(() => $("#card-" + k)?.scrollIntoView({ block: "start", behavior: "smooth" }), 0);
}
$("#btn-usage").onclick = (e) => { e.stopPropagation(); openAccounts(); };
$("#usage-anchor").addEventListener("mouseenter", () => matchMedia("(pointer: fine)").matches && popUsage(true));
$("#usage-anchor").addEventListener("mouseleave", () => popUsage(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") popUsage(false); });
async function loadUsage(fresh) {
  try { S.usage = await api("/api/usage" + (fresh ? "?fresh=1" : "")); } catch (e) { if (fresh) toast(e.message, "error"); }
  usageRing();
  if (S.view === "settings") renderAccounts();
  if (S.usage.some((a) => a.error === "…")) setTimeout(() => loadUsage(false), 4000);  // the server is still reading
}
// the server reads each account at most once a minute, and every answer of an open chat updates it at once
setInterval(() => { if (!document.hidden) loadUsage(false); }, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadUsage(false); });

/* ---- messages ---- */
function add(html, cls) {
  const box = $("#messages"); $(".empty", box)?.remove();
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const el = document.createElement("div"); el.className = cls; el.innerHTML = html; box.append(el);
  if (near) box.scrollTop = box.scrollHeight;
  return el;
}
const note = (text, bad) => add(esc(text), "note" + (bad ? " bad" : ""));
function toolDetail(name, input) {
  if (!input) return "";
  if ((name === "Edit" || name === "MultiEdit") && input.old_string !== undefined)
    return `--- ${input.file_path}\n- ${String(input.old_string).split("\n").join("\n- ")}\n+ ${String(input.new_string).split("\n").join("\n+ ")}`;
  if (name === "Write" && input.content !== undefined) return `${input.file_path}\n\n${String(input.content).slice(0, 4000)}`;
  if (name === "Bash") return "$ " + input.command;
  return JSON.stringify(input, null, 2);
}
function addTool(ev) {
  S.tools[ev.id] = add(`<details class="tool"><summary><span>${TOOL_ICON[ev.name] || "🔧"}</span><span class="name">${esc(ev.name)}</span>
    <span class="sum">${esc(ev.summary)}</span><span class="st">…</span></summary><pre class="in">${esc(toolDetail(ev.name, ev.input))}</pre></details>`, "msg");
}
function addResult(ev) {
  const el = S.tools[ev.id]; if (!el) return;
  const d = $(".tool", el); d.classList.toggle("err", ev.error);
  $(".st", el).textContent = ev.error ? "✗" : "✓";
  if (ev.text) d.insertAdjacentHTML("beforeend", `<pre class="out">${esc(ev.text)}</pre>`);
}
function addPerm(ev) {
  if (S.perms[ev.id]) return;
  const el = add(`<div class="q" dir="auto">🔐 ${esc(t("permAsk", { tool: "⁨" + ev.tool + "⁩" }))}${ev.description ? ": " + esc(ev.description) : ""}</div>
    <pre>${esc(toolDetail(ev.tool, ev.input) || ev.summary)}</pre>
    <div class="actions"><button class="button primary allow">${esc(t("allow"))}</button><button class="button danger deny">${esc(t("deny"))}</button></div>`, "perm");
  S.perms[ev.id] = el;
  $(".allow", el).onclick = () => send({ t: "perm", id: ev.id, allow: true });
  $(".deny", el).onclick = () => send({ t: "perm", id: ev.id, allow: false });
  if (navigator.vibrate) navigator.vibrate(80);
}
/** CON-34: a rule the engine proposes for the console's memory: saved only when the owner says so. */
function addRemember(ev) {
  if (S.perms[ev.id]) return;
  const el = add(`<div class="q" dir="auto">🧠 ${esc(t("rememberAsk"))}</div><blockquote dir="auto">${esc(ev.text)}</blockquote>
    <div class="actions">${ev.project ? `<button class="button primary proj">${esc(t("rememberProject", { project: ev.project }))}</button>` : ""}
    <button class="button ${ev.project ? "" : "primary "}all">${esc(t("rememberAll"))}</button><button class="button no">${esc(t("rememberNo"))}</button></div>`, "perm remember");
  S.perms[ev.id] = el;
  $(".proj", el)?.addEventListener("click", () => send({ t: "remember", id: ev.id, scope: "project" }));
  $(".all", el).onclick = () => send({ t: "remember", id: ev.id, scope: "all" });
  $(".no", el).onclick = () => send({ t: "remember", id: ev.id, scope: "" });
}
function rememberDone(ev) {
  const el = S.perms[ev.id]; if (!el) return;
  el.classList.add("done");
  $(".actions", el).outerHTML = `<div class="note">${esc(ev.saved ? t(ev.scope === "project" ? "rememberedProject" : "rememberedAll") : t("notRemembered"))}</div>`;
  if (ev.saved) toast(t("memorySaved"));
}
function permDone(ev) {
  const el = S.perms[ev.id]; if (!el) return;
  el.classList.add("done");
  $(".actions", el).outerHTML = `<div class="note">${esc(ev.allow ? t("allowed") : t("denied"))}${ev.by && ev.by !== "owner" ? " (" + esc(ev.by) + ")" : ""}</div>`;
}
function streamText(ev) {
  if (S.thinking) { S.thinking = false; chatBar(); }
  if (!S.stream) S.stream = add("", "msg assistant");
  S.stream.dataset.raw = (S.stream.dataset.raw || "") + ev.text;
  S.stream.innerHTML = md(unmark(S.stream.dataset.raw));
  const box = $("#messages"); if (box.scrollHeight - box.scrollTop - box.clientHeight < 200) box.scrollTop = box.scrollHeight;
}
function onEvent(ev) {
  if (ev.n && ev.n <= S.lastSeq) return;
  if (ev.n) S.lastSeq = ev.n;
  switch (ev.t) {
    case "hello": if (S.fresh) S.lastSeq = ev.last; else if (ev.run !== S.run) S.lastSeq = 0; S.run = ev.run; S.fresh = false; break;
    case "activity": if (!S.thinking) { S.thinking = true; chatBar(); } break;
    case "state": S.busy = ev.busy; if (!ev.busy) S.thinking = false; if (ev.sid) S.sid = ev.sid; S.cwd = ev.cwd || S.cwd; S.project = ev.project || S.project;
      if (ev.engine && (ev.engine !== S.engine || ev.model !== S.model || ev.effort !== S.effort)) {
        S.engine = ev.engine; store.set("engine", S.engine); if (ev.mode) { S.mode = ev.mode; store.set("mode", S.mode); }
        store.set("model." + S.engine, ev.model); store.set("effort." + S.engine, ev.effort); renderPicks(); }
      if (ev.codex_account) S.codexAccount = ev.codex_account;
      if (ev.account && ev.account !== S.account) { S.account = ev.account; usageRing(); if (S.sid) toast(t("acctSwitched", { name: acctLabel(ev.account) })); }
      chatBar(); break;
    case "init": if (ev.sid && !S.sid) { S.sid = ev.sid; store.set("last", { id: ev.sid, cwd: S.cwd, title: S.title }); } break;
    case "user": addUser(ev.text, ev.images); $("#messages").scrollTop = 1e9; break;
    case "delta": streamText(ev); break;
    case "assistant": if (S.stream) { S.stream.remove(); S.stream = null; } add(md(ev.text), "msg assistant"); break;
    case "ended": S.closing = true;
      toast(t(ev.by === "Claude" ? (ev.archived ? "archivedByClaude" : "endedByClaude") : ev.archived ? "archivedDone" : "sessionEnded"));
      goHome("sessions"); break;
    case "tool": S.thinking = false; if (S.stream) { S.stream.innerHTML = md(unmark(S.stream.dataset.raw || "")); S.stream = null; } addTool(ev); break;
    case "result": addResult(ev); break;
    case "ctx": S.ctx = { used: ev.used, max: ev.max }; chatBar(); break;
    case "permission": addPerm(ev); break;
    case "permission_done": permDone(ev); break;
    case "remember": addRemember(ev); break;
    case "remember_done": rememberDone(ev); break;
    case "policy_denied": add(`🚫 ${esc(t("policyDenied", { tool: ev.tool }))}: <span dir="ltr">${esc(ev.why)}</span>`, "note bad"); break;
    case "done": S.busy = false; S.thinking = false; S.stream = null; chatBar();
      add(ev.error ? `⚠ ${esc(ev.subtype)} ${esc(ev.text || "")}` : `✓ ${ev.ms ? (ev.ms / 1000).toFixed(1) + "s" : ""}${ev.cost ? " · $" + ev.cost.toFixed(3) : ""}`, "note" + (ev.error ? " bad" : ""));
      loadUsage(false); break;
    case "rate": loadUsage(false); if (S.rateShown === ev.type) break; S.rateShown = ev.type;
      note(`⏳ ${t("rateLimit", { type: ev.type, n: L.num(Math.round((ev.used || 0) * 100)) })}`); break;
    case "exit": S.busy = false; chatBar(); if (ev.code) add(`${esc(t("exited", { code: ev.code }))}<pre dir="ltr">${esc(ev.stderr || "")}</pre>`, "note bad"); break;
    case "closed": note(t("closedHere")); S.closing = true; break;
    case "error": if (ev.fatal) { S.closing = true; S.why = ev.text; S.ws?.close(); }
      if (ev.locked && S.sid) lockBox(ev); else note("⚠ " + ev.text, true); break;
  }
}
function send(m) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); else (S.outbox ||= []).push(m); }
function flush() { const q = S.outbox || []; S.outbox = []; q.forEach(send); }
function connectChat(q, fresh) {
  S.fresh = fresh; S.closing = false;
  const w = socket("/ws/chat", q); S.ws = w;
  w.onmessage = (e) => onEvent(JSON.parse(e.data));
  w.onopen = () => { S.why = ""; chatBar(); flush(); };
  w.onclose = () => {
    if (S.ws !== w) return;
    S.ws = null; chatBar();
    if (!S.closing) setTimeout(() => { if (!S.ws && S.cwd) connectChat(chatQuery(), false); }, 1500);
  };
}
function lockBox(ev) {  // the session is busy on the PC: say so and offer what works
  const waiting = /waiting for your answer/.test(ev.text);
  const el = add(`<b>🔒 ${esc(t(waiting ? "lockedWaiting" : "locked"))}</b><div>${esc(t("lockedWhy"))}</div>
    <div class="actions">${ev.stoppable ? `<button class="button primary take">${esc(t("takeOver"))}</button>` : ""}<button class="button fork">${esc(t("forkCopy"))}</button></div>
    <div class="why" dir="ltr">${esc(ev.text)}</div>`, "lockbox");
  const off = (on = true) => el.querySelectorAll("button").forEach((b) => (b.disabled = on));
  $(".fork", el).onclick = () => { off(); forkSession(); };
  const take = $(".take", el);
  if (take) take.onclick = async () => {
    if (!await ask(t("takeOverAsk"), t("takeOver"))) return;
    off(); take.textContent = t("stopping");
    try { await api("/api/sessions/takeover", { sid: S.sid }); }
    catch (e) { toast(e.message, "error"); off(false); take.textContent = t("takeOver"); return; }
    S.why = ""; note(t("tookOver"));
    connectChat(chatQuery(), true); chatBar();
  };
}
function forkSession() {  // a session busy on the PC: continue in a copy (claude --fork-session), the original is untouched
  if (S.ws) { const old = S.ws; S.ws = null; old.close(); }
  const from = S.sid; S.sid = null; S.why = ""; S.title = "🍴 " + (S.title || "");
  note(t("forked"));
  connectChat(chatQuery({ sid: from, fork: "1" }), true);
  chatBar();
}

/* ---- the home of the Claude tab: a new session in a picked folder, and the active ones ---- */
function renderHome() {
  const home = !S.cwd;
  $("#home").hidden = !home; $("#messages").hidden = home;
  chatBar();
  if (!home) return;
  $("#home-field").replaceChildren(h("div", { class: "field" }, h("span", { class: "field-label" }, t("project")), projectChips("home-project"), S.st?.projects?.length ? null : h("small", { class: "note" }, t("noFolders"))));
  $("#input").placeholder = t("firstMessage", { engine: ENGINE_NAME[S.engine] });
  api("/api/sessions").then((all) => {
    S.sessions = all;
    const live = all.filter((s) => s.allowed && (s.active || s.waiting) && !s.archived), out = [];
    for (const [title, items] of [[t("waitingSessions"), live.filter((s) => s.waiting)], [t("activeSessions"), live.filter((s) => !s.waiting)]])
      if (items.length) out.push(h("div", { class: "list-title" }, title), ...items.map((s) => sessCard(s, true)));
    $("#home-active").replaceChildren(...out);
  }).catch(() => {});
}
/** Leave the session for the Claude tab's home, or (ended/archived) for the Sessions tab. */
function goHome(view) {
  if (S.ws) { S.closing = true; const old = S.ws; S.ws = null; old.close(); }
  Object.assign(S, { sid: null, cwd: null, project: null, title: "", tools: {}, perms: {}, stream: null, busy: false, why: "", ctx: null, account: S.st?.default_account || "pc", codexAccount: S.st?.default_codex_account || "pc" });
  $("#messages").innerHTML = ""; store.set("last", null);
  renderPicks(); show(view === "sessions" ? "sessions" : "chat");
}
$("#btn-home").onclick = () => goHome();
async function openSession(s) {
  closeSessionPanels();
  if (S.ws) { const old = S.ws; S.ws = null; old.close(); }
  closeTerm();
  Object.assign(S, { sid: s.id, cwd: s.cwd, project: s.project || null, title: s.title, tools: {}, perms: {}, stream: null, lastSeq: 0, busy: false, ctx: null,
    account: s.id ? s.account || S.st?.default_account || "pc" : S.account });  // CON-32: a session reopens on its own account
  $("#messages").innerHTML = "";
  show("chat");
  renderPicks();
  if (s.id) {
    try {
      const hist = await api("/api/history?sid=" + encodeURIComponent(s.id));
      for (const it of hist.items) {
        if (it.kind === "user") addUser(it.text, it.images);
        else if (it.kind === "assistant") { if (unmark(it.text)) add(md(unmark(it.text)), "msg assistant"); }
        else if (it.kind === "tool") addTool(it);
        else if (it.kind === "result") addResult(it);
      }
      note(t("continued"));
      $("#messages").scrollTop = 1e9;
    } catch (e) { note("⚠ " + e.message, true); }
  }
  store.set("last", { id: s.id, cwd: s.cwd, title: s.title });
  connectChat(chatQuery({ sid: s.id || "", cwd: s.cwd }), true);
  chatBar();
}

/* ---- the message box and attachments ---- */
const input = $("#input");
input.oninput = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, innerHeight * 0.4) + "px"; };
input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); $("#composer").requestSubmit(); } };
function renderAttach() {
  const box = $("#attach"); box.hidden = !S.files.length;
  box.replaceChildren(...S.files.map((f) => {
    const drop = iconButton("x", t("remove"), () => { S.files = S.files.filter((x) => x !== f); renderAttach(); }, "tiny");
    if (f.thumb || f.image)  // CON-54: a square tile with the photo itself at once, its percent while it goes up
      return f.el = h("span", { class: "tile" + (f.busy ? " busy" : "") },
        f.busy ? h("img", { src: f.thumb, alt: f.name }) : photo(f.thumb || f.image, f.name, f.image),
        f.busy ? h("span", { class: "pct", "aria-live": "polite" }, pctText(f.pct)) : null, drop);
    return f.el = h("span", { class: "chip", dir: "ltr" }, (f.busy ? "⏳ " : "📎 ") + f.name, drop);
  }));
}
/** An upload's percent, in the page's digits. */
const pctText = (n) => new Intl.NumberFormat(L.lang === "fa" ? "fa-IR" : "en-GB", { style: "percent" }).format((n || 0) / 100);
/** CON-54: a photo as a button; a tap opens it (or its big copy) large. */
function photo(src, name, big = src) {
  const b = button({ type: "button", class: "photo", "aria-label": t("photoOpen") }, h("img", { src, alt: name || t("photo"), loading: "lazy" }));
  b.onclick = () => dialog([h("img", { class: "photo-large", src: big, alt: name || t("photo") })], [{ value: "", label: t("close"), cls: "primary" }]);
  return b;
}
/** CON-54: a photo made smaller before it goes up (a phone's screenshot is megabytes over a slow line): its longest
    side at most 1568 px (Claude's own limit, so Claude loses nothing), JPEG. A GIF, or a result that is not smaller,
    goes as it is. thumb: a small copy for the tile, shown at once. */
const PHOTO_SIDE = 1568, THUMB_SIDE = 160;
async function shrink(file) {
  if (!/^image\//.test(file.type)) return { file };
  let bmp; try { bmp = await createImageBitmap(file); } catch { return { file }; }
  const draw = (side, type, q) => {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return type ? new Promise((done) => c.toBlob(done, type, q)) : c.toDataURL("image/jpeg", 0.7);
  };
  const thumb = draw(THUMB_SIDE);
  let out = file;
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const blob = await draw(PHOTO_SIDE, "image/jpeg", 0.85);
    if (blob && blob.size < file.size) out = new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  bmp.close?.();
  return { file: out, thumb };
}
/** A user bubble: the text, then its photos. */
function addUser(text, images) {
  const el = add(esc(text || ""), "msg user");
  if (images?.length) el.append(h("div", { class: text ? "photos" : "photos alone" }, ...images.map((src) => photo(src))));
  return el;
}
async function upload(file) {
  const f = { name: file.name || "paste.png", busy: true, pct: 0 }; S.files.push(f); renderAttach();
  try {
    const s = await shrink(file);
    if (s.thumb && S.files.includes(f)) { f.thumb = s.thumb; renderAttach(); }
    const d = await putFile(s.file, (p) => { f.pct = Math.round(p * 100); const el = f.el && $(".pct", f.el); if (el) el.textContent = pctText(f.pct); });
    Object.assign(f, d.image ? { image: d.image } : { path: d.path }, { busy: false });
  }
  catch (e) { S.files = S.files.filter((x) => x !== f); toast(`📎 ${f.name}: ${e.message}`, "error"); }
  renderAttach();
}
const uploadAll = (files) => [...files].forEach((x) => upload(x));
$("#btn-attach").onclick = () => $("#file").click();
$("#file").onchange = (e) => { uploadAll(e.target.files); e.target.value = ""; };
input.addEventListener("paste", (e) => {  // a pasted photo or file (a screenshot): sent as a file
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length) return;
  if (!e.clipboardData.getData("text/plain")) e.preventDefault();
  uploadAll(files.map(pasteName));
});
const chatView = $("#view-chat");
chatView.addEventListener("dragover", (e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); chatView.classList.add("drop"); } });
chatView.addEventListener("dragleave", (e) => { if (e.target === chatView || !chatView.contains(e.relatedTarget)) chatView.classList.remove("drop"); });
chatView.addEventListener("drop", (e) => { chatView.classList.remove("drop"); if (e.dataTransfer?.files?.length) { e.preventDefault(); uploadAll(e.dataTransfer.files); } });
$("#composer").onsubmit = async (e) => {
  e.preventDefault(); let text = input.value.trim();
  if (S.files.some((f) => f.busy)) { toast(t("stillUploading"), "info"); return; }
  const files = S.files.filter((f) => f.path), images = S.files.filter((f) => f.image).map((f) => f.image);
  if (!text && !files.length && !images.length) return;
  if (files.length) text = (text ? text + "\n\n" : "") + files.map((f) => `Attached file: ${f.path}`).join("\n");
  if (!S.cwd) {  // the home: the first message starts a new session in the picked folder
    const s = projectStart($("#home-project")?.value); if (!s) { show("settings"); return; }
    await openSession(s);
  } else if (S.closing) {  // ended or refused: keep the text, it has nowhere to go
    note("⚠ " + t("notConnected") + (S.why ? ": " + S.why : "") + " — " + t("textKept"), true); return;
  } else if (!S.ws || S.ws.readyState !== 1) {  // the stream dropped: reconnect now; send() keeps it until then (CON-61)
    note(t("reconnecting"));
    if (!S.ws) connectChat(chatQuery(), false);
  }
  send({ t: "send", text, images }); input.value = ""; input.oninput(); S.files = []; renderAttach();
};
$("#btn-stop").onclick = () => send({ t: "interrupt" });
/** ⏻ End / 🗄 Archive: the server ends the session (its "ended" takes the page to Sessions); offline, just leave it. */
async function endSession(archive) {
  if (S.busy && !await ask(t("endBusyAsk"), t(archive ? "archiveSession" : "endSession"), true)) return;
  if (S.ws && S.ws.readyState === 1) return send({ t: "end", archive });
  try { if (archive && S.sid) await api("/api/sessions/archive", { sid: S.sid, archived: true }); }
  catch (e) { toast(e.message, "error"); return; }
  toast(t(archive && S.sid ? "archivedDone" : "sessionEnded")); goHome("sessions");
}
$("#btn-end").onclick = () => endSession(false);
$("#btn-archive").onclick = () => endSession(true);
