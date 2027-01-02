/* The Claude tab: its bar (usage ring, session, state, Claude health), the new-session home and the chat. */
"use strict";
const ENGINE_NAME = { claude: "Claude", codex: "Codex" };
const MODE_ICON = { default: "🔐", auto: "🤖", acceptEdits: "✏️", plan: "📝", bypassPermissions: "⚡" };
const TOOL_ICON = { Bash: "⌘", Read: "📄", Edit: "✏️", Write: "📝", MultiEdit: "✏️", Grep: "🔎", Glob: "🗂", WebFetch: "🌐", WebSearch: "🌐", Task: "🤖", TodoWrite: "☑️" };
/** CON-153: this page is the pane of a thread (?pane=<sid>), and a screen wide enough for two panes. */
const PANE = new URLSearchParams(location.search).get("pane"), WIDE = matchMedia("(min-width: 68.75em)");
/** CON-162: the desktop workspace (wider than 900 px): the list (Projects or Chat) is a column beside the conversation,
    and from WIDE on the parent's threads are a column at the end side. */
const WS = matchMedia("(min-width: 56.3125em)"), desk = () => WS.matches && !PANE;
/** The list is on the screen: its own view, or the column beside the chat on a desktop. */
const listOn = (v) => S.view === v || (desk() && (S.view === "chat" ? S.list === v : S.view === "task" && v === "tasks"));
/** The threads column: a wide screen, the chat of a project whose parent has threads, not hidden by the owner. */
const threadsCol = () => WIDE.matches && !PANE && inChat() && !!shownThreads().length && !store.get("ws.threadsOff", false);
const chatQuery = (extra) => ({ sid: S.sid || S.movedFrom || "", new: S.sid || S.movedFrom ? "" : S.newChat || "", account: S.account, codex_account: S.codexAccount, cwd: S.cwd, project: S.project || "", engine: S.engine, model: S.model, effort: S.effort, mode: S.mode, ...extra });

function modelLabel(m) {
  if (m.startsWith("ollama:")) return "💻 " + m.slice(7) + " (local)";
  return S.st?.models?.labels?.[m] || m.replace(/^claude-/, "");  // CON-555: the program's own name for it
}
function acctLabel(name) {  // the account's label (often the email), else the id; "pc" (the machine's own sign-in) is the engine (CON-302)
  if (name === "pc") return "Claude";
  return (S.st?.accounts || []).find((x) => x.name === name)?.label || name;
}
const unmark = (text) => String(text).replace(/[ \t]*\[\[console:remember\]\][^\n]*/g, "").replace(REACT_MARK, "").replace(/^[ \t]*\[\[console:(thread|control|attachment|waiting|task)\]\][^\n]*$/gm, "")
  .replace(/\s*\[\[console:(end|archive|question|done)\]\]\s*/g, "\n").trim();  // the engines' markers (CON-122, CON-125: threads; CON-286: react)
/* CON-285, CON-286: emoji reactions; Claude's own is a marker in its answer, [[console:react 👍]] */
const QUICK_REACTIONS = ["👍", "❤️", "🎉", "👀", "🚀", "🙏"];
const REACT_MARK = /[ \t]*\[\[console:react[ \t]*([^\]\r\n]{0,16})\]\]/g;
/** One of the quick picks (a heart with or without its variation selector), else null. */
const quickReaction = (e) => { const k = String(e || "").trim().replace(/\uFE0F/g, ""); return k ? QUICK_REACTIONS.find((q) => q.replace(/\uFE0F/g, "") === k) || null : null; };
/** The reaction an answer's raw text gives the owner's last message (the last valid marker), else null. */
const reactionIn = (raw) => [...String(raw || "").matchAll(REACT_MARK)].map((m) => quickReaction(m[1])).filter(Boolean).pop() || null;
/** CON-120, CON-442: a model's readable name: claude-opus-5-5 is "Opus 5.5"; an alias by the full name Claude reported for
    it (the console's model list keeps it), else its family alone ("Opus"); a local model by its own name; none chosen says so. */
function shortModel(m) {
  if (!m || m === "default") return t("modelNone");
  m = S.st?.models?.names?.[m] || m;
  if (/^(opus|sonnet|haiku|fable)$/.test(m)) return m[0].toUpperCase() + m.slice(1);
  if (m.startsWith("ollama:")) return m.slice(7);
  const x = m.match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?(\[1m\])?$/);
  if (x) return `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? "." + x[3] : ""}${x[4] ? " 1M" : ""}`;
  return !S.st?.models?.labels?.[m] && /^gpt-/.test(m) ? "GPT-" + m.slice(4) : modelLabel(m);  // CON-290: gpt-6.2-sol is "GPT-6.2-sol"
}
/** CON-442: a thread's model; with none known: not chosen yet, or, once the thread ended, not recorded. */
const threadModel = (th) => th.model || !["done", "failed", "stopped", "cancelled"].includes(th.state) ? shortModel(th.model) : t("modelLost");
/** CON-133, CON-442: the open chat's model: what the engine reported for the chosen one, else (a thread) its last answer's. */
function chatModelName() {
  const me = S.mainSid ? (S.threads || []).find((x) => x.sid === S.sid) : null;
  const known = S.cwd ? [S.realModel, me?.model].find((x) => x && (S.model === "default" || x.startsWith(`claude-${S.model}-`))) : null;
  return known ? shortModel(known) : me && S.model === "default" ? threadModel(me) : shortModel(S.model);
}
const usesAccount = () => S.engine === "claude" && !S.model.startsWith("ollama:");
/* CON-64: on Codex the chip is the chat's Codex account */
const onCodex = () => S.engine === "codex";
/** CON-303: an engine's account names in the owner's order (account_order): names with no account are ignored, an
    account not in the order comes last; never "pc" (CON-302). */
function ordered(engine, list) {
  return orderedNames(engine, (list || []).map((a) => a.name).filter((n) => n !== "pc"));
}
/** CON-303, CON-310: names in the owner's order of their group ("claude", "codex" or "local", the local models). */
function orderedNames(engine, names) {
  const order = (S.st?.account_order?.[engine] || []).filter((n, i, all) => names.includes(n) && all.indexOf(n) === i);
  return [...order, ...names.filter((n) => !order.includes(n))];
}
/** CON-303: save an engine's new order at once (shared by Settings and every account menu); a refusal puts the old one
    back. focus: the key whose grip keeps the focus after the redraw. */
let orderSeq = 0;
async function saveOrder(engine, names, focus) {
  const before = S.st.account_order, seq = ++orderSeq;
  S.st.account_order = { claude: [], codex: [], ...before, [engine]: names };
  const redraw = () => {
    if ($("#card-accounts")) renderAccounts();
    if (!$("#acct-pop").hidden) popAcct(true);
    const el = $$(`[data-sort="${engine}"][data-key]`).find((x) => x.dataset.key === focus && x.offsetParent);
    el?.querySelector(".grip")?.focus({ preventScroll: true });
  };
  redraw();
  try {
    const r = await api("/api/settings", { account_order: { [engine]: names } });
    if (seq === orderSeq) S.st = { ...S.st, ...r };  // a later move's answer wins, never an older one
    toast(t("orderSaved", { n: L.num(names.indexOf(focus) + 1), of: L.num(names.length) }));
  } catch (e) { if (seq === orderSeq) { S.st.account_order = before; redraw(); } toast(e.message, "error"); }
}
function codexLabel(name) {
  if (name === "pc") return "Codex";
  return (S.st?.codex_accounts || []).find((x) => x.name === name)?.label || name;
}

function closeSessionPanels() { popAcct(false); popUsage(false); popModel(false); popEffort(false); popThreads(false); popCtx(false); popMore(false); }
/** CON-119: a chat (or thread) is on the page: the header's account is its own, else the app's default. */
const inChat = () => S.view === "chat" && !!S.cwd;
/* ---- the bar on top of the Claude tab ---- */
/* CON-68: two rows: the state dot and the title; then the account and project on the left, End, Archive and New on the right */
/** "rtl" when a text's first strong letter is Persian or Arabic, "ltr" when Latin, else "" (the page's own). */
function textDir(text) {
  const m = String(text || "").match(/[A-Za-z\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/);
  return !m ? "" : /[A-Za-z]/.test(m[0]) ? "ltr" : "rtl";
}
/** CON-181: the open chat is a general one (the Chat tab): it runs in the console's own chats folder, of no project. */
function isGeneral() {
  const dir = S.st?.chats_dir;
  return !!S.cwd && !!dir && !S.project && (S.cwd === dir || S.cwd.startsWith(dir + "/") || S.cwd.startsWith(dir + "\\"));
}
/** CON-515: use the same API mark from the list, history and live stream. */
function apiChatState(data) {
  if (!("api" in data)) return;
  S.apiChat = !!data.api;
  S.apiOpen = S.apiChat && !!data.api_open;
  S.apiName = S.apiChat ? data.api_name || (data.source?.startsWith("app:") ? sourceName(data.source) : S.apiName) : "";
  S.apiStatus = S.apiChat ? data.api_status : "";
}
function chatBar() {
  const home = !S.cwd, thread = !home && !!S.mainSid;
  // CON-181: the box's words as the approved design: a thread, the project's main session, or a general chat
  const main = !home && !thread && !!S.project && S.st?.project_mains?.[S.project] === S.sid;
  // CON-220: a project's main chat names the project ("Message to Dalan project"); the name isolated (FSI…PDI, the
  // plain-text <bdi>) so a Latin name keeps its place in Persian
  $("#input").placeholder = thread ? t("threadPh") : main || (!home && !S.sid && S.project)
    ? t("projectPh", { name: "\u2068" + S.project + "\u2069" }) : t("askAnything");
  // CON-163: one row as the approved prototype: Back, the project's tile, the title over one grey line, then Threads,
  // the project's gear and ⋯ (New session, Archive, End)
  for (const el of [$(".chat-head"), $(".chat-actions")]) el.hidden = home;
  const lim = home ? null : limitNote(S.limited ? S.limitedUntil : false);  // CON-98
  const onPill = !home && paneRings();  // CON-330: in the split the pill in this header carries the limit and its reset
  // CON-215: the project's main session (or the one it is about to be) is titled by its project, as the approved design
  const parent = !home && !thread && !!S.project && (S.st?.project_mains?.[S.project] === S.sid || !S.sid);
  $("#chat-title").replaceChildren(...(home ? [] : [h("span", { class: "title-text", dir: "auto" }, parent ? S.project : S.title || ""),
    lim && !onPill && h("span", { class: "title-limit", role: "status" }, lim)].filter(Boolean)));
  $("#chat-title").title = home ? "" : [S.title, S.project, isGeneral() ? "" : S.cwd].filter(Boolean).join("\n");  // the folder only on hover
  $("#chat-mark").hidden = home || thread;
  $("#chat-mark").replaceChildren(...(home || thread ? [] : [S.project ? projectIcon(S.project, 20) : h("span", { class: "proj-icon chat-mark-plain" }, icon("chat", 19))]));
  // CON-93, CON-222: a pull request is its thread's: a main chat with threads shows none (they show on the thread cards);
  // CON-258: a thread's own sit on the line above its message box, never in its header
  const ownPrs = thread || !!PANE;
  $("#chat-prs").replaceChildren(...(home || ownPrs || (S.threads || []).length ? [] : (S.prs || []).map((p) => prPill(p, "link"))));
  const general = !home && isGeneral();  // CON-181: "General chat", never its folder
  const place = general ? t("generalChat") : S.project || (S.cwd || "").split(/[\\/]/).filter(Boolean).pop() || "";
  // CON-254: a main chat has no grey line: its state dot sits on the name's line, after the name; any other chat names its place
  $("#chat-project").replaceChildren(...(home || parent ? [] : [h("span", { class: "proj-name", dir: "auto", title: general ? "" : S.cwd || "" }, place)]));
  $("#btn-gear").hidden = home || !S.project || !!PANE || thread;  // CON-217: a thread's header has no gear
  $("#chat-project").hidden = thread;  // CON-217: no subtitle in a thread
  if (S.apiChat) $("#chat-project").replaceChildren(apiBadge(S.apiName));
  const apiStatus = $("#gateway-chat-status"), requestWord = apiRequestWord(S.apiStatus);
  apiStatus.hidden = !S.apiChat || !requestWord;
  if (apiStatus.textContent !== requestWord) apiStatus.textContent = requestWord;
  $("#composer").classList.toggle("api-open", !!S.apiOpen);
  $("#btn-attach").hidden = !!S.apiChat;
  // CON-216: a project's main session is always there (it is never ended, closed or archived): no ⋯ menu in its header
  $("#more-anchor").hidden = home || parent || !!S.apiOpen;
  $("#btn-home").hidden = home || !!PANE;
  $("#btn-end").hidden = home;
  $("#btn-files").hidden = home || !S.sid || !!S.apiChat;  // CON-387
  const archHead = !home && !!S.sid && !S.project && !thread && !PANE && !S.apiOpen;  // CON-191: a general chat's Archive sits in its header
  $("#btn-archive-head").hidden = !archHead;
  $("#btn-archive").hidden = home || !S.sid || archHead;
  if ($("#more-anchor").hidden) popMore(false);
  const st = $("#chat-state"), me = thread ? (S.threads || []).find((x) => x.sid === S.sid) : null;
  st.hidden = home || thread || !!S.apiStatus;  // CON-149: inside a thread its one state is the badge
  if (parent) $("#chat-title").after(st); else if (st.parentElement !== $(".chat-sub")) $(".chat-sub").prepend(st);  // CON-254
  $(".chat-head").classList.toggle("main-chat", parent);
  $(".chat-sub").hidden = (parent || ownPrs) && !$("#chat-prs").childElementCount;  // CON-258: a thread's title alone, on the bar's middle
  const badge = !!me && !(onPill && me.state === "limited");  // CON-330: the pill says it, once (not even hidden words)
  $("#chat-thread-state").hidden = !badge;
  $("#chat-thread-state").className = "thread-badge" + (badge ? " " + me.state : "");
  $("#chat-thread-state").title = badge && me.waits ? me.waits : "";  // CON-479: what it waits for
  $("#chat-thread-state").replaceChildren(...(badge ? [icon(threadIcon(me), 14), h("span", {}, threadWord(me))] : []));
  const lim2 = onPill ? null : lim;  // CON-330: on the pill, the state's words never repeat the limit
  const state = lim2 ? lim2 : S.busy ? (S.thinking ? t("thinking") : t("working")) : S.ws ? t("ready") : t("offline");
  st.className = "chat-state " + (lim2 ? "limited" : S.busy ? (S.thinking ? "think" : "busy") : S.ws ? "ok" : "");
  $("#chat-state-text").textContent = state;
  st.title = [state, healthNote(), ctxOf() && usesAccount() ? `${t("context")}: ${ctxOf().note}` : ""].filter(Boolean).join("\n");  // the dot alone; the words in its tooltip
  $("#btn-stop").hidden = !S.busy && !S.apiOpen;
  $("#btn-main").hidden = !thread;  // CON-123: back to the main session
  $("#btn-list").hidden = home || thread || !!PANE || desk();  // CON-154: back to the list the chat was opened from; CON-162: a desktop has it beside
  $("#btn-list-on").hidden = !desk() || !document.body.classList.contains("list-off");  // CON-162: the hidden list column comes back
  acctChip(); modelChip(); effortChip(); ctxChip(); taskStrip();  // CON-151
  $(".chat-bar").hidden = home && $("#btn-list-on").hidden;
  emptyChat();  // CON-217: a thread or a new main chat with no message yet
}
/** CON-98: "Limited · resets 14:30" while the account's limit is full; null when not limited (or its time passed).
    until: an ISO time, null (not known) or false (not limited). */
function limitNote(until) {
  if (until === false) return null;
  const at = Date.parse(until || "");
  if (!Number.isFinite(at)) return t("limited");
  if (at <= Date.now()) return null;
  return t("limitedUntil", { t: limitTime(until) });
}
/** CON-98, CON-336: the reset hour in page digits ("14:30"), with the weekday when it is more than 20 hours away;
    null when not known or passed. */
function limitTime(until) {
  const at = Date.parse(until || "");
  if (!Number.isFinite(at) || at <= Date.now()) return null;
  const opts = { hour: "2-digit", minute: "2-digit", ...(at - Date.now() > 20 * 3600e3 ? { weekday: "short" } : {}) };
  return new Date(at).toLocaleTimeString(L.lang === "fa" ? "fa-IR" : "en-GB", opts);
}
/** CON-98: at the reset time the dot turns back by itself. */
function limitTimer() {
  clearTimeout(S.limitTimer);
  const at = Date.parse(S.limitedUntil || "");
  if (S.limited && Number.isFinite(at) && at > Date.now()) S.limitTimer = setTimeout(() => { S.limited = false; chatBar(); }, Math.min(at - Date.now() + 500, 2 ** 31 - 1));
}
/* ---- CON-75: one account menu, two places. In the app header it sets the app's default (new sessions); beside the
   session's state only this chat (CON-32). The same rows: the Claude accounts with their usage, then the local models. ---- */
const isLocal = (m) => String(m || "").startsWith("ollama:");
const localName = (m) => m.slice(7);
/** The local models a chat can use: on in ⚙︎ Models (CON-74), with Claude on; in the owner's order (CON-310). */
function localModels() {
  const m = S.st?.models;
  return m && enginesOn(m).includes("claude") ? orderedNames("local", (m.claude || []).filter(isLocal)) : [];
}
/** The app's default: the default Codex account ("codex:<name>") when Codex is the default engine (CON-321), a local
    model, or else the default Claude account. */
function appChoice() {
  if (defaultEngine() === "codex") return "codex:" + (S.st?.default_codex_account || "pc");
  const m = prefs.get("model.claude", "default");
  return isLocal(m) && localModels().includes(m) ? m : S.st?.default_account || "pc";
}
/** What this chat runs on: its Codex account, its local model or its Claude account. */
const chatChoice = () => onCodex() ? S.codexAccount : isLocal(S.model) ? S.model : S.account;
/* CON-97: in a Codex chat the menu lists the Claude accounts too, as "claude:<name>": a tap brings the chat back to Claude */
const isClaudeRow = (m) => String(m || "").startsWith("claude:");
const claudeName = (m) => m.slice(7);
/* CON-271: in a Claude chat the menu lists the Codex accounts too, as "codex:<name>": a tap moves the chat to Codex */
const isCodexRow = (m) => String(m || "").startsWith("codex:");
const codexName = (m) => m.slice(6);
/** The Codex accounts a Claude chat can move to: Codex on in ⚙︎ Models; never "pc" (CON-302); the owner's order (CON-303). */
function codexRows() {
  const m = S.st?.models;
  return m && enginesOn(m).includes("codex")
    ? ordered("codex", S.st?.codex_accounts).map((n) => "codex:" + n) : [];
}
/** The rows of a menu: the accounts (never "pc", CON-302; in the owner's order, CON-303), then (in a chat) the Codex accounts;
    in a Codex chat, its Codex accounts, then the Claude accounts. CON-310: the local models always come last, after every
    online account, in a Codex chat too. */
function menuItems(scope, cur) {
  const codex = scope === "chat" && onCodex();
  const accounts = ordered(codex ? "codex" : "claude", codex ? S.st?.codex_accounts : S.st?.accounts);
  const back = codex && S.st?.models && enginesOn(S.st.models).includes("claude")
    ? ordered("claude", S.st?.accounts).map((n) => "claude:" + n) : [];
  return [...accounts, ...back, ...(scope === "chat" && !codex ? codexRows() : []), ...localModels()];
}
const choiceLabel = (scope, name) => isLocal(name) ? localName(name) : isClaudeRow(name) ? acctLabel(claudeName(name))
  : isCodexRow(name) ? codexLabel(codexName(name)) : scope === "chat" && onCodex() ? codexLabel(name) : acctLabel(name);
/** The menu itself: a title with Manage accounts, one small row per choice (CON-69), then (in the header) Token history. */
function accountMenu(scope) {
  const codex = scope === "chat" && onCodex(), cur = scope === "app" ? appChoice() : chatChoice();
  const row = (name) => {
    const selected = name === cur, local = isLocal(name), gpt = isCodexRow(name);
    const choose = button({ class: "selection-row", "aria-pressed": String(selected), onclick: (e) => { e.stopPropagation(); pickChoice(scope, name); } },
      h("span", { class: "radio", "aria-hidden": "true" }), local ? icon("monitor", 16) : gpt ? icon("code", 16) : null,
      h("span", { class: "acct-label", dir: "auto" }, choiceLabel(scope, name)), selected ? h("span", { class: "acct-active" }, t("active")) : null);
    // CON-301: the row's engine and real name first ("codex:pc" and "claude:pc" are two accounts), then its own numbers
    const claude = isClaudeRow(name), provider = gpt || (codex && !claude) ? "codex" : "claude";
    const acct = claude ? claudeName(name) : gpt ? codexName(name) : name;
    const ready = provider !== "codex" || (S.st?.codex_accounts || []).find((a) => a.name === acct)?.ready !== false;
    const off = !local && isSuspended(provider, acct);  // CON-499: it cannot be picked
    if (off) choose.disabled = true;
    const below = local ? h("small", { class: "note" }, t("localNote"))
      : !ready && !off ? h("small", { class: "note" }, `Codex · ${t("codexNoSignIn")}`)
      : h("div", { class: "account-windows", "data-provider": provider, "data-account": acct }, ...usageParts(acct, true, provider));
    // CON-303: an account row has a grip when its engine shows more than one account; CON-310: a local model's when more
    // than one local model shows, and it moves only among them
    const sort = local ? "local" : provider, acctKey = local ? name : acct;
    const moves = local ? locals.length > 1 : items.filter((x) => !isLocal(x) && rowEngine(x) === provider).length > 1;
    return h("div", { class: "account-option" + (local ? " local" : gpt ? " codex" : "") + (moves ? " has-grip" : ""), "data-choice": name,
      "data-key": acctKey, "data-sort": sort, onclick: () => { if (!off) pickChoice(scope, name); } },
      moves ? grip(t("moveAccount", { name: choiceLabel(scope, name) })) : null, choose, below);
  };
  const rowEngine = (x) => isCodexRow(x) || (codex && !isClaudeRow(x)) ? "codex" : "claude";
  const items = menuItems(scope, cur), locals = items.filter(isLocal), claudes = items.filter(isClaudeRow), gpts = items.filter(isCodexRow);
  const title = codex ? "codexAccount" : scope === "app" ? "defaultAccount" : "sessionAccount";
  const note = codex ? t("codexPopNote") : scope === "app" ? t("defaultPopNote") : S.cwd ? t("acctPopNote") : t("acctPopNew");
  // CON-157: a non-modal panel: the title with the chosen account under it and Close, the rows, then its two actions
  return [
    h("div", { class: "pop-head" },
      h("div", { class: "pop-title" }, h("h2", { id: scope + "-account-title", class: "card-title", title: note }, t(title)),
        h("small", { class: "note", dir: "auto" }, choiceLabel(scope, cur))),
      refreshButton(),  // CON-318: every account's numbers read again, beside Close
      iconButton("x", t("close"), (e) => { e.stopPropagation(); closeSessionPanels(); $("#btn-usage").focus({ preventScroll: true }); }, "pop-close")),
    sortable(h("div", { class: "acct-menu" }, ...items.filter((x) => !isLocal(x) && !isClaudeRow(x) && !isCodexRow(x)).map(row),
      claudes.length ? h("div", { class: "menu-group" }, t("claudeAccounts")) : null, ...claudes.map(row),
      gpts.length ? h("div", { class: "menu-group" }, t("codexGroup")) : null, ...gpts.map(row),
      locals.length ? h("div", { class: "menu-group" }, t("localModels")) : null, ...locals.map(row)), saveOrder),  // CON-310: last
    h("div", { class: "pop-actions" },
      scope === "app" ? button({ type: "button", class: "small", onclick: () => { popUsage(false); openHistory(); } }, t("tokenHistory")) : null,
      button({ type: "button", class: "small", onclick: openAccounts }, t("manageAccounts"))),
  ].filter(Boolean);  // replaceChildren would write "null"
}
/** CON-318: the account menu's round Refresh button; busy (moving skeleton, aria-busy) while a refresh runs. */
function refreshButton() {
  const b = iconButton("refresh", t("refresh"), refreshUsage, "pop-refresh");
  busyRefresh(b);
  return b;
}
function busyRefresh(b) {
  b.classList.toggle("waiting", !!S.usageRefreshing);
  if (S.usageRefreshing) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
}
/** CON-499: the account the owner suspended (CON-497). */
const accountOf = (provider, name) => (provider === "codex" ? S.st?.codex_accounts : S.st?.accounts)?.find((a) => a.name === name);
const isSuspended = (provider, name) => !!accountOf(provider, name)?.suspended;
/** Codex states the owner must fix by hand: a refresh cannot change them, so they never count as "not read". */
const SETTLED = new Set(["not_ready", "signed_out", "unsupported", "no_limits", "no Claude login on the PC", "suspended"]);
/** A reason that means the network (or the proxy) did not answer. */
const offline = (a) => /no answer|network/i.test(a.why || a.error || "") || ["timeout", "failed"].includes(a.why || a.error);
/** CON-494: why an account's numbers are old, in short safe words, or "" when not known; never the provider's own text. */
function staleReason(why = "") {
  const key = /answered 40[13]|signed_out/.test(why) ? "staleSignIn" : /answered 429/.test(why) ? "staleBusy"
    : /no answer|network|^timeout$/.test(why) ? "staleNetwork" : /half an answer|^partial$/.test(why) ? "staleHalf" : "";
  return key ? t(key) : "";
}
/** When the numbers were read (CON-319), or that they could not be read now and why (CON-494). */
function readNote(u) {
  const at = Date.parse(u.at), when = Number.isFinite(at) ? hourOf(at / 1000) : "";
  if (!u.stale) return when ? h("span", { class: "note usage-at" }, t("usageAt", { t: when })) : null;
  return h("span", { class: "note usage-stale" }, [when ? t("codexStale", { t: when }) : t("staleNow"), staleReason(u.why)].filter(Boolean).join(" · "));
}
/** CON-302: `pc` is an account of the page only while the default or the shown chat runs on it. */
const onPage = (a, codex) => a.name !== "pc" || appChoice() === (codex ? "codex:pc" : "pc")
  || (!!S.cwd && onCodex() === codex && (codex ? S.codexAccount : S.account) === "pc");
/** CON-494: the names of the accounts for one sentence; the engine after a name both have. */
function accountNames(list) {
  const names = list.map((x) => (x.codex ? codexLabel : acctLabel)(x.a.name));
  return names.map((n, i) => "\u2068" + n + (names.indexOf(n) !== names.lastIndexOf(n) ? ` (${list[i].codex ? "Codex" : "Claude"})` : "") + "\u2069")
    .join(t("listSep"));
}
/** CON-318, CON-320: every Claude and Codex account read again now (never from the console's cache), then one toast. */
async function refreshUsage(e) {
  e?.stopPropagation();
  if (S.usageRefreshing) return;  // one at a time: a second press does nothing
  S.usageRefreshing = true;
  $$(".pop-refresh").forEach(busyRefresh);
  try {
    const r = await api("/api/usage/refresh", {});
    S.usage = r.claude || S.usage;
    S.codexUsage = r.codex || S.codexUsage;
    const all = [...S.usage.map((a) => ({ a, codex: false })), ...S.codexUsage.map((a) => ({ a, codex: true }))]
      .filter(({ a, codex }) => !SETTLED.has(a.error) && onPage(a, codex));
    const bad = all.filter(({ a }) => a.stale || a.error);
    if (!bad.length) toast(t("usageRefreshed"), "ok");
    else {
      const every = bad.length === all.length;
      toast(every && bad.every(({ a }) => offline(a)) ? t("usageOffline") : t("usageUnread", { names: accountNames(bad) }), every ? "error" : "info");
    }
    shareUsage();  // CON-331: the other pane's pill shows the same fresh numbers at once
    if (S.usage.some((a) => a.error === "…")) setTimeout(() => loadUsage(false), 4000);  // still reading: fills in soon
    if (S.codexUsage.some((a) => a.error === "…")) { clearTimeout(S.codexUsageTimer); S.codexUsageTimer = setTimeout(() => loadCodexUsage(false), 4000); }
  } catch (err) {
    const old = (a) => (a.error ? a : { ...a, stale: true, why: "" });  // CON-494: no card says it was read now
    S.usage = S.usage.map(old);
    S.codexUsage = S.codexUsage.map(old);
    toast(err instanceof TypeError ? t("usageOffline") : err.message, "error");  // the console itself did not answer
  } finally {
    S.usageRefreshing = false;
    $$(".pop-refresh").forEach(busyRefresh);
    usageRing();
    if (S.view === "settings") renderAccounts();
  }
}
/** A chip or header button: the account's usage ring and both numbers, or the local model's name. Every engine shows the
    percent used (CON-332); a Codex account its name first (CON-312). */
function choiceButton(b, cls, name, label, prefix, provider = "claude") {
  if (isLocal(name)) {
    b.className = "button " + cls;
    b.replaceChildren(icon("monitor", 16), h("span", { class: "acct-label", dir: "auto" }, localName(name)));
    b.title = `${prefix}: ${localName(name)} (${t("localModel")})`;
  } else {
    const codex = provider === "codex", h5 = usedOf(name, "five_hour", provider), wk = usedOf(name, "seven_day", provider);
    const shown = (v) => v == null ? null : Math.max(0, Math.min(100, v)), pct = (v) => v == null ? "–" : L.num(shown(v)) + "%";
    const words = (v) => v == null ? "–" : t("usedPct", { n: L.num(shown(v)) });
    b.className = "button " + cls + " " + (h5 == null && wk == null ? "" : level(Math.max(h5 ?? 0, wk ?? 0)));
    // CON-157: the outer ring is the 5 hours, the inner one the week; each number takes its own window's colour
    const num = (v, w) => h("span", { class: v == null ? null : level(v), "data-window": w }, pct(v));
    b.replaceChildren(...[ring([shown(h5), shown(wk)], ["five-hour", "seven-day"], [h5, wk]), label && h("span", { class: "acct-label", dir: "auto" }, label),
      h("span", { class: "usage-num", dir: "ltr" }, num(h5, "five-hour"), h("span", { class: "usage-sep" }, " · "), num(wk, "seven-day"))].filter(Boolean));  // replaceChildren would write "null"  // CON-69: 5-hour · weekly
    b.title = `${prefix}: ${codex ? codexLabel(name) : acctLabel(name)}\n${t("fiveHour")} ${words(h5)}, ${t("weekly")} ${words(wk)}`;
  }
  b.setAttribute("aria-label", b.title.replace("\n", " — "));
}
/* ---- CON-32, CON-119: the header's rings follow the page: in a chat (or thread) they are that chat's own account and
   open its account menu, where a pick switches only this session; elsewhere they are the app's default (#usage-pop). ---- */
/** True while the header's rings show a chat's own account. */
const chatRings = () => inChat() && !S.apiOpen && (S.engine === "claude" || onCodex()) && menuItems("chat", chatChoice()).length > 0;
function acctChip() {
  const b = $("#btn-usage");
  placeUsage();
  if (noAccount()) { addAccountButton(b); return; }  // CON-454
  if (!b.hasAttribute("aria-expanded")) b.setAttribute("aria-expanded", "false");
  if (!chatRings()) {
    if (!$("#acct-pop").hidden) popAcct(false);
    b.setAttribute("aria-controls", "usage-pop"); b.setAttribute("aria-busy", "false");
    const c = appChoice();
    if (isCodexRow(c)) {  // CON-321: the one default is a Codex account: its name and what is used
      choiceButton(b, "usage-btn", codexName(c), codexLabel(codexName(c)), t("defaultAccount"), "codex");
      if (Date.now() - (S.codexUsageAt || 0) > 60000) { S.codexUsageAt = Date.now(); loadCodexUsage(false); }
    } else choiceButton(b, "usage-btn", c, "", t("defaultAccount"));
    return;
  }
  if (!$("#usage-pop").hidden) popUsage(false);
  const moving = !!S.switching?.codex, cur = moving ? codexName(S.switching.name) : chatChoice(), wait = !!S.switching && (moving || !onCodex());
  b.setAttribute("aria-controls", "acct-pop");
  if (onCodex() || moving) {  // CON-271: a move to Codex waits on the picked Codex account
    // CON-312: its name, then its rings and what is used, as a Claude chat shows its use; read for the header too
    choiceButton(b, "usage-btn", cur, codexLabel(cur), t("codexAccount"), "codex");
    if (Date.now() - (S.codexUsageAt || 0) > 60000) { S.codexUsageAt = Date.now(); loadCodexUsage(false); }
  } else choiceButton(b, "usage-btn", wait ? S.switching.name : cur, "", t("sessionAccount"));
  b.classList.toggle("waiting", wait);  // CON-95: the picked account waits for the console's state
  b.setAttribute("aria-busy", String(wait));
  limitPill(b, wait ? null : chatLimit(), wait ? null : chatLimitTime());
}
/* ---- CON-329: on a computer with a thread beside its main session, the app header has no usage pill: each pane has its
   own in its own header, of its own session's account (the main page's for the main chat, the pane's page for the thread),
   before the project's gear. One pane (and a phone) keeps it in the app header. ---- */
const paneRings = () => S.view === "chat" && !!S.cwd && (!!PANE || (!!S.paneSid && document.body.classList.contains("split")));
function placeUsage() {
  const a = $("#usage-anchor"), bar = paneRings() && !$(".chat-actions").hidden;
  if (a.parentElement === (bar ? $(".chat-actions") : $(".top"))) return;
  if (!$("#acct-pop").hidden || !$("#usage-pop").hidden) { popAcct(false); popUsage(false); }
  if (bar) $(".chat-actions").insertBefore(a, $("#btn-gear")); else $(".top").append(a);
  a.classList.toggle("in-bar", bar);
}
/** CON-330: the chat's own limit, from its stream (CON-98) or, in a thread, from its thread's state; null when not limited. */
function chatLimit() {
  if (!inChat()) return null;
  if (S.limited) return limitNote(S.limitedUntil);
  const me = (S.threads || []).find((x) => x.sid === S.sid && x.sid);
  return me?.state === "limited" ? limitNote(me.limited_until || null) : null;
}
/** CON-336: the chat's own reset hour, for its pill; null when not limited or not known. */
function chatLimitTime() {
  if (!inChat()) return null;
  if (S.limited) return limitTime(S.limitedUntil);
  const me = (S.threads || []).find((x) => x.sid === S.sid && x.sid);
  return me?.state === "limited" ? limitTime(me.limited_until || null) : null;
}
/** CON-330, CON-336: a limited account's pill: a red border, a clock and the reset hour first (when known); the words
    and the reset in its tooltip and name. */
function limitPill(b, lim, at) {
  b.classList.toggle("limited", !!lim);
  b.querySelector(".usage-limit")?.remove();
  if (!lim) return;
  b.prepend(h("span", { class: "usage-limit", "aria-hidden": "true" }, icon("clock", 14), at ? h("bdi", { class: "usage-reset" }, at) : null));
  b.title = lim + "\n" + b.title;
  b.setAttribute("aria-label", b.title.replaceAll("\n", " — "));
}
/* ---- CON-120: the chat's model in the second bar; a pick changes only this chat (or the new one), from its next message ---- */
/** CON-555: a model that only other accounts of the engine have, not the one this chat runs on. */
const lacksModel = (e, m) => !!S.st?.models?.lacks?.[e]?.[(e === "codex" ? S.codexAccount : S.account) || S.st?.[e === "codex" ? "default_codex_account" : "default_account"] || "pc"]?.includes(m);
/** The models an engine offers (the local ones are in the account menu, CON-75). */
const engineModels = (e) => (S.st?.models?.[e] || []).filter((m) => m !== "default" && !isLocal(m) && !lacksModel(e, m));  // CON-419
/** CON-419: the engine's strong model, as the console rates it ("default" only when it knows none). */
const strongModel = (e) => { const m = S.st?.models?.strong?.[e]; return m && !lacksModel(e, m) ? m : "default"; };
/** CON-419: what a new chat of this engine starts on: the local default (CON-75), else the strong model. */
function firstModel(e) {
  const kept = prefs.get("model." + e, "default");
  return kept !== "default" && (S.st?.models?.[e] || []).includes(kept) && !lacksModel(e, kept) ? kept : strongModel(e);
}
/** CON-290: the engines whose models the menu lists: every engine that is on, and always the chat's own. */
const menuEngines = () => ["claude", "codex"].filter((e) => e === S.engine || (S.st?.models && enginesOn(S.st.models).includes(e)));
function modelChip() {
  const b = $("#chat-model");
  $("#model-anchor").hidden = !S.st?.models;
  if ($("#model-anchor").hidden) { popModel(false); return; }
  const name = chatModelName();
  b.replaceChildren(icon(isLocal(S.model) ? "monitor" : onCodex() ? "code" : "bot", 16), h("span", { class: "acct-label", dir: "auto" }, name), icon("down", 13));
  b.title = `${t(S.cwd ? "chatModel" : "newModel")}: ${name}`;
  b.setAttribute("aria-label", b.title);
}
/** CON-294: the menu reads the models again from the console each time it opens, so a model turned off on another device,
    or one the engine added since the page loaded, counts at once. */
async function freshModels() {
  try {
    const st = await api("/api/state");
    if (!S.st || !st.models || JSON.stringify(st.models) === JSON.stringify(S.st.models)) return false;
    S.st.models = st.models; return true;
  } catch { return false; }
}
function popModel(open, fresh) {
  const pop = $("#model-pop"), b = $("#chat-model");
  if (!pop || !b) return;
  setPopover(b, pop, open);
  if (!open) return;
  if (!fresh) freshModels().then((changed) => { if (changed && !pop.hidden) { renderPicks(); popModel(true, true); } });
  popAcct(false); popUsage(false); popEffort(false); popThreads(false); popCtx(false); popMore(false);
  // CON-215: as the approved design: "Engine & model", a group per engine with its icon, readable names, a check on the
  // chosen one, then Manage models. CON-290: every engine that is on (Claude, then Codex's GPT models), and on Claude the
  // local models (picked as in the account menu, CON-75). CON-291: a model of the other engine moves the chat to it.
  const row = (m, kind) => {
    const local = kind === "local";
    const on = local ? m === S.model : kind === S.engine && m === S.model && !isLocal(S.model);
    return button({ class: "selection-row model-option" + (on ? " selected" : ""), "data-model": m, "data-engine": local ? "claude" : kind, "aria-pressed": String(on), title: local ? localName(m) : m,
      onclick: (e) => { e.stopPropagation(); if (local) pickChoice("chat", m); else pickEngineModel(kind, m); } },
      icon(local ? "monitor" : kind === "codex" ? "code" : "bot", 16),
      h("span", { class: "acct-label row-copy", dir: "ltr" }, local ? localName(m) : shortModel(m)),
      on ? icon("check", 16) : null);
  };
  const group = (name, ic, items) => h("div", { class: "model-engine-group", role: "group", "aria-label": name },
    h("div", { class: "model-engine-title" }, icon(ic, 14), h("span", {}, name)), ...items);
  const locals = localModels();  // CON-310: in a Codex chat too (a pick brings it back to Claude)
  pop.replaceChildren(...[h("div", { class: "pop-head" }, h("h2", { id: "model-title", class: "model-menu-title" }, t("engineModel"))),
    ...menuEngines().filter((e) => engineModels(e).length).map((e) => group(ENGINE_NAME[e], e === "codex" ? "code" : "bot", engineModels(e).map((m) => row(m, e)))),
    locals.length ? group(t("localModels"), "monitor", locals.map((m) => row(m, "local"))) : null,
    button({ class: "model-manage", onclick: (e) => { e.stopPropagation(); closeSessionPanels(); S.setPage = "models"; setFromList = false; show("settings"); } },
      icon("cog", 16), h("span", {}, t("manageModels")))].filter(Boolean));  // replaceChildren would write "null"
  pop.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
}
function pickModel(m) {
  closeSessionPanels();
  $("#chat-model").focus({ preventScroll: true });
  if (m === S.model) return;
  if (isLocal(S.model)) S.chatCloud = null;
  chatModel(m);
  toast(t(S.cwd && S.busy ? "modelNext" : "modelSet", { name: shortModel(m) }), "info");
}
/** CON-291: the model decides the engine: a GPT model moves a Claude chat to Codex on its Codex account, a Claude model
    brings a Codex chat back to Claude on its Claude account. */
function pickEngineModel(engine, m) {
  if (engine === S.engine) { pickModel(m); return; }
  closeSessionPanels();
  $("#chat-model").focus({ preventScroll: true });
  if (engine === "codex") { toCodex(S.codexAccount || S.st?.default_codex_account || "pc", m); return; }
  if (S.busy) { toast(t("stopFirst"), "error"); return; }
  S.chatCloud = m;  // backToClaude runs this model
  backToClaude(S.account);
  toast(t("modelSet", { name: shortModel(m) }), "info");
}
$("#chat-model").onclick = (e) => { e.stopPropagation(); popModel($("#model-pop").hidden); };
$("#model-pop").onclick = (e) => e.stopPropagation();

/* ---- CON-123, CON-124: threads: a card per thread in the main chat, the list in the header, the way back ---- */
const THREAD_ICON = { inactive: "clock", starting: "clock", working: "pulse", waiting: "lock", question: "chat-wait", done: "check", failed: "x", stopped: "stop", limited: "clock",
  queued: "clock", blocked: "lock", cancelled: "x", outside: "clock", look: "chat-wait", ready: "clock" };  // CON-143..CON-145: the queue's own states
/** CON-247: a thread at work or waiting its turn: running, asking, queued or held by another thread or a usage limit. */
const threadWorking = (th) => ["starting", "working", "inactive", "waiting", "question", "limited", "outside", "look", "ready", "queued", "blocked"].includes(th.state);
const threadBusy = (th) => ["starting", "working", "inactive", "waiting"].includes(th.state);
async function loadThreads() {
  const sid = S.sid;
  if (!sid) { S.threads = []; S.mainSid = null; drawThreads(); return; }
  try {
    const r = await api("/api/threads?sid=" + encodeURIComponent(sid));
    if (S.sid !== sid) return;
    if (r.main !== sid && S.mainList?.threads.some((th) => th.sid === sid)) Object.assign(S.mainList, { sid: r.main, threads: r.threads || [] });  // CON-625: it may have moved (CON-137)
    Object.assign(S, { mainSid: r.main !== sid ? r.main : null, mainTitle: r.main_title || "", threads: r.threads || [], capacity: r.capacity || null });
  } catch { return; }
  if (S.older) redrawRefs();
  drawThreads();
}
/* ---- CON-259: a stopped thread with nothing left to do leaves the threads panel: its pull requests are all merged or closed,
   its checklist is all done, or it has no stopped or failed task that Continue could take on. A stopped thread with real
   work left stays under Stopped (folded at first) until "Close all stopped" closes it: its chat is closed on the console
   and this browser keeps it out of the panel until it changes again (a new task brings it back). ---- */
const ENDED_PR = ["merged", "closed"];
function threadOver(th) {
  if (groupOf(th) !== "stopped") return false;
  const shut = store.get("thclosed", {})[th.id];
  if (shut != null && (th.updated || th.created || 0) <= shut) return true;
  const prs = th.prs || [], steps = th.steps || [];
  if (prs.length && prs.every((p) => ENDED_PR.includes(p.state))) return true;
  if (steps.length && steps.every((x) => x.state === "done")) return true;
  return !(th.tasks || []).some((k) => k.state === "stopped" || k.state === "failed");
}
const shownThreads = () => (S.threads || []).filter((th) => !threadOver(th));
/** CON-150: the question before a thread's task is cancelled or a thread is closed. Only the step's own button says yes:
 * the keep button, Esc and a tap outside send nothing; the threads panel behind the box stays open. */
async function askThreadEnd(text, ok, keep = "keepThread") {
  const answer = dialog([h("p", { dir: "auto" }, text)], [{ value: "", label: t(keep) }, { value: "ok", label: ok, cls: "danger" }], "thread-end");
  const box = $("dialog.thread-end");
  box.addEventListener("click", (e) => { e.stopPropagation(); if (e.target === box) box.close(); });
  box.addEventListener("keydown", (e) => e.stopPropagation());
  return (await answer) === "ok";
}
async function closeStopped(asked) {
  const sid = S.mainSid || S.sid;
  if (!await askThreadEnd(t("stoppedCloseAsk", { n: L.num(asked.length) }), t("closeAllStopped"), "keepThreads")) return;
  // what went on while the box was open stays
  const list = (S.mainSid || S.sid) === sid ? shownThreads().filter((th) => groupOf(th) === "stopped" && asked.some((x) => x.id === th.id)) : [];
  if (!list.length) { toast(t("threadChangedAll"), "info"); return; }
  const shut = store.get("thclosed", {});
  for (const th of list) shut[th.id] = th.updated || th.created || 0;
  store.set("thclosed", shut);
  drawThreads();
  toast(t("stoppedClosed", { n: L.num(list.length) }), "ok");
  for (const th of list) api("/api/threads/control", { sid, title: th.title, action: "close" }).catch(() => {});  // frees its chat; its history stays
}
function drawThreads() {
  const list = shownThreads();
  // CON-216: the header has no threads button; its anchor only holds the threads panel, opened by the chip above the box
  $("#threads-anchor").hidden = !inChat() || !list.length || !!S.mainSid;  // CON-149: not inside a thread
  if ($("#threads-anchor").hidden) popThreads(false);
  fillRefs();  // CON-148: the cards under the messages that name the threads
  $$("#messages .chat-summary").forEach(fillSummary);  // CON-274: its thread lines follow the threads
  threadSteps();  // CON-161
  chatBar();
  if (!$("#threads-pop").hidden) popThreads(true);
  drawThreadsCol();
}
/** CON-162: the threads column: its head (Threads, the count, Hide) and the same checklist and rows as the popover. */
function drawThreadsCol() {
  const col = $("#threads-col"), on = threadsCol();
  col.hidden = !on; document.body.classList.toggle("ws-threads", on);
  $("#task-strip .task-chip")?.setAttribute("aria-expanded", String(on || !$("#threads-pop").hidden));
  if (!on) { col.replaceChildren(); return; }
  const list = shownThreads(), keep = col.querySelector(".threads-body")?.scrollTop || 0;
  const body = h("div", { class: "threads-body scroll", tabindex: "-1" }, threadPlaces(), ...filteredThreads(list));
  col.replaceChildren(wsHandle("threads"),
    h("div", { class: "panel-head" }, h("h2", { id: "threads-col-title" }, t("threads"), h("span", { class: "panel-count" }, L.num(list.length))),
      iconButton("panel-right", t("hideThreads"), () => { store.set("ws.threadsOff", true); drawThreads(); }, "threads-off")),
    threadFilter(list), body, h("footer", { class: "thread-panel-footer" }, icon("threads", 13), h("span", {}, t("resultsReturn"))));
  fillMeters(col);
  body.scrollTop = keep;
}
/* ---- CON-161: the threads column as the approved prototype: one group per state (a dot, the name, the count, a fold),
   a card per thread (its state's icon, the title, the model, done steps in percent and the time, a meter, a note), and
   under it the thread's own checklist, read from its to-do list ---- */
const GROUPS = [["running", ["working"]], ["waiting", ["waiting", "question", "limited", "inactive", "outside", "look"]], ["queued", ["starting", "ready", "queued"]],
  ["blocked", ["blocked"]], ["stopped", ["stopped", "failed"]], ["resolved", ["done"]], ["cancelled", ["cancelled"]]];
const GROUP_ICON = { running: "play", waiting: "chat-wait", queued: "clock", blocked: "lock", stopped: "stop", resolved: "check", cancelled: "x" };
const CARD_ICON = { failed: "x" };  // CON-567: told apart from its group's other state
const groupOf = (th) => (GROUPS.find(([, states]) => states.includes(th.state)) || GROUPS[0])[0];
/** A thread's steps: how many are done, of all, and the percent. */
function stepCount(th) {
  const steps = th.steps || [], done = steps.filter((x) => x.state === "done").length;
  return { done, total: steps.length, pct: steps.length ? Math.round((done * 100) / steps.length) : 0 };
}
// CON-334: the task keeps its controls while its worker waits or has no recent output.
const RESERVED = ["running", "starting", "permission", "question", "limited", "inactive", "outside", "look"];
const canCancel = (state) => RESERVED.includes(state) || ["ready", "queued", "blocked", "stopped", "failed"].includes(state);
const currentOf = (tasks) => tasks.find((k) => RESERVED.includes(k.state)) || tasks.find((k) => ["ready", "queued", "blocked"].includes(k.state)) || tasks.at(-1);
/** The thread's current task as a row for its controls (CON-145). */
function currentTask(th) {
  const k = currentOf(th.tasks || []);
  return k ? { th, k, current: true, state: k.state } : null;
}
/** A thin bar of the done steps. */
const stepMeter = (pct) => h("div", { class: "step-meter", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) },
  h("span", { "data-pct": String(pct) }));
const fillMeters = (root) => root.querySelectorAll(".step-meter > span[data-pct]").forEach((x) => { x.style.inlineSize = x.dataset.pct + "%"; });  // never a style attribute (CSP)
/** CON-161: the steps of a thread like Claude's to-do card: done struck through with a tick, running with a turning ring,
 * pending dotted; `limit` rows, then Show more / Show less. */
function stepList(th, where, limit) {
  const steps = th.steps || [], key = where + ":" + th.id;
  S.stepsOpen ||= new Set();
  const open = S.stepsOpen.has(key), shown = open || steps.length <= limit ? steps : steps.slice(0, limit);
  return h("div", { class: "step-box" },
    h("ol", { class: "step-list", "aria-label": t("stepsOf", { done: L.num(stepCount(th).done), total: L.num(steps.length) }) },
      ...shown.map((x) => h("li", { class: "step-row " + x.state, "data-state": x.state },
        taskMark(x.state === "pending" ? "queued" : x.state), h("span", { class: "step-text", dir: "auto" }, x.text)))),
    steps.length > limit ? button({ class: "small step-more", "aria-expanded": String(open), onclick: (e) => {
      e.stopPropagation(); if (open) S.stepsOpen.delete(key); else S.stepsOpen.add(key); drawThreads(); } },
    open ? t("showLess") : t("showMore", { n: L.num(steps.length - limit) })) : null);
}
/* ---- CON-564 to CON-569: the places and why a thread waits. The scheduler decides (GET /api/threads and the stream); the page
   only says its codes and names in words, with the button that can change it ---- */
/** A name inside a sentence, for the page and for a screen reader: isolated, whatever its direction. */
const iso = (s) => "\u2068" + s + "\u2069";
const isolated = (text) => text.split(/(\u2068[^\u2069]*\u2069)/).filter(Boolean).map((x) => x[0] === "\u2068" ? h("bdi", {}, x.slice(1, -1)) : x);
const oneOrMore = (key, n) => t(n === 1 ? key + "One" : key, { n: L.num(n) });
const WAIT_NAMES = 3;  // names in one line; the rest is a count
function waitList(all, more) {
  const names = all.slice(0, WAIT_NAMES).concat(all.length > WAIT_NAMES ? [t(more, { n: L.num(all.length - WAIT_NAMES) })] : []);
  return new Intl.ListFormat(L.lang === "fa" ? "fa" : "en-GB").format(names);
}
const waitThreads = (by) => waitList((by || []).map((x) => iso(x.title + (x.project ? ` (${x.project})` : ""))), "waitMore");
const nextReset = (at) => limitTime(at) ? " " + t("placesReset", { t: limitTime(at) }) : "";
/** One account and why it takes no more: "Claude · work (limit reached, resets 14:30)". */
function waitAccount(a) {
  const codex = a.engine === "codex", by = waitThreads(a.by), at = limitTime(a.reset);
  const why = a.why === "busy" && by ? t("acctBusyWith", { names: by }) : t("acctBar_" + a.why);
  return `${iso(`${ENGINE_NAME[a.engine] || a.engine} · ${codex ? codexLabel(a.name) : acctLabel(a.name)}`)} (${why}${at ? t("acctResets", { t: at }) : ""})`;
}
const openMaximum = () => { popThreads(false); S.setPage = "models"; S.focusMaximum = true; setFromList = false; show("settings"); };
const waitButton = (label, go) => button({ class: "small wait-act", onclick: (e) => { e.stopPropagation(); popThreads(false); go(); } }, label);
/** Why this thread does not work now, as { text, icon, act }; null when its state says it all. */
function waitReason(th) {
  const r = th.route || {}, by = waitThreads(r.by), at = limitTime(r.reset), cap = S.capacity;
  if (th.state === "outside" && th.waits_kind === "ci") return { icon: "pr-run", text: t("thread_ci") + (th.waits ? ": " + iso(th.waits) : "") };
  if (th.state === "outside" && th.waits_kind === "background") return { icon: "terminal", text: t("waitBackground") };
  if (!["queued", "ready", "blocked"].includes(th.state)) return null;
  const toAccounts = () => waitButton(t("accounts"), openAccounts);
  switch (r.wait) {
    case "slots": return { icon: "threads", text: by ? t("waitSlots", { names: by }) : t("waitSlotsAll"),
      act: cap && cap.room > cap.limit ? waitButton(t("changeMaximum"), openMaximum) : null };  // CON-405: only when a higher maximum gives more places
    case "room": return { icon: "gauge", text: (cap?.room ? oneOrMore("waitRoom", cap.room) : t("waitRoomFull")) + (by ? ": " + by : "") + "." + nextReset(r.reset), act: toAccounts() };
    case "capacity": case "account": {
      const all = r.accounts || [], list = waitList(all.map(waitAccount), "waitMoreAccounts");
      const text = !all.length ? t("route_" + r.wait) : t(r.pinned ? "waitPinned" : r.wait === "account" ? "waitNoAccount" : "waitNoRoom", { list });
      return { icon: r.wait === "account" ? "user" : "gauge", text: text + (all.length > WAIT_NAMES && at ? "." + nextReset(r.reset) : ""), act: toAccounts() };
    }
    case "refused": {
      const { code, name } = r.refused || {};
      const what = code === "skill" ? t("skill_" + name) : code === "tier" ? t("route_" + name) : code === "engine" ? ENGINE_NAME[name] || name : code === "model" ? iso(shortModel(name)) : name;
      return { icon: "bot", text: code ? t("lack_" + code, { name: what }) : t("route_refused"), act: waitButton(t("manageModels"), () => openSetPage("models")) };
    }
    case "conflict": return { icon: "file", text: by ? t("waitFiles", { names: by }) : t("route_conflict") };
    case "dependency": return by ? { icon: "threads", text: r.broken ? t("waitBroken", { names: by }) : t("blockedBy") + " " + by } : null;
    case "retry": return { icon: "refresh", text: at ? t("waitRetry", { t: at }) : t("waitRetrySoon") };
    case "chat": return { icon: "chat", text: t("waitChat") };
    default: return null;
  }
}
/** The line of a card that says why, always with an icon. */
function waitNote(th, r) {
  const g = groupOf(th), why = waitReason(th), line = (ic, ...words) => h("span", { class: "dependency-note" }, icon(ic, 14), h("span", {}, ...words));
  if (why) return line(why.icon, ...isolated(why.text));
  if (g === "blocked" && r?.k.waits_for) return line("threads", t("blockedBy"), " ", h("bdi", {}, r.k.waits_for));
  if (th.state === "failed") return line("x", t("thread_failed"));
  if (g !== "waiting" && th.state !== "starting" && th.state !== "ready") return null;
  return line(THREAD_ICON[th.state], th.state === "question" ? t("answerResumes") : threadWord(th),
    th.state === "outside" && th.waits ? [": ", h("bdi", {}, th.waits)] : null);  // CON-479: what it waits for
}
/** The places on top of the main chat's threads list: at work, places now, the maximum, and why there are fewer. */
function threadPlaces(c = S.mainSid ? null : S.capacity) {
  if (!c) return null;
  const cell = (label, n) => h("div", {}, h("dt", {}, t(label)), h("dd", {}, L.num(n)));
  const why = { serial: "placesSerial", room: "placesRoom", unknown: "placesUnknown", full: "waitRoomFull" }[c.why];
  const lines = [why ? t(why) + "." : "",
    c.requests ? oneOrMore("placesRequests", c.requests) : "", c.resting ? oneOrMore("placesResting", c.resting) : "", nextReset(c.reset).trim()];
  return h("section", { class: "thread-places", "aria-label": t("places") },
    h("div", { class: "places-head" }, h("strong", {}, t("places")),
      iconButton("cog", t("changeMaximum"), (e) => { e.stopPropagation(); openMaximum(); }, "small")),
    h("dl", {}, cell("placesRunning", c.running), cell("placesNow", c.limit), cell("placesMaximum", c.max)),
    ...lines.filter(Boolean).map((x) => h("p", { class: "note" }, x)));
}
/** One thread's card in the column (or the popover). */
function routeDetail(th) {
  const r = th.route;
  if (!r) return null;
  S.routeOpen ||= new Set();
  const setup = [r.engine, r.model && shortModel(r.model), r.effort, r.account].filter(Boolean).join(" · ");
  const lines = [
      setup ? h("bdi", {}, setup) : null,
      r.category || r.tier ? h("span", {}, [r.category && t("cat_" + r.category), r.tier && t("route_" + r.tier)].filter(Boolean).join(" · ")) : null,
      r.needs?.length ? h("span", {}, r.needs.map(x => t("skill_" + x)).join(" · ")) : null,
      r.after?.length ? h("span", {}, t("routeAfter"), " ", h("bdi", {}, r.after.join(" · "))) : null,
      r.phase ? h("span", {}, t("route_" + r.phase)) : null,
      r.escalations ? h("span", {}, t("routeUp"), " ", L.num(r.escalations)) : null,
      r.transfer ? h("span", {}, t("routeMove"), " ", h("bdi", { dir: "ltr" }, r.transfer)) : null,
      th.resume_next ? h("span", {}, t("routeCheck"), " ", h("bdi", {}, new Date(th.resume_next).toLocaleString(L.lang))) : null].filter(Boolean);
  if (!lines.length) return null;  // CON-565: why it waits is on the card itself
  const detail = h("details", { class: "route-detail", open: S.routeOpen.has(th.id) },
    h("summary", {}, t("routing")), h("div", { class: "route-lines note" }, ...lines));
  detail.addEventListener("toggle", () => { if (detail.open) S.routeOpen.add(th.id); else S.routeOpen.delete(th.id); });
  return detail;
}

function threadCard(th) {
  const g = groupOf(th), { total, pct } = stepCount(th), r = currentTask(th);
  const on = !!th.sid && (th.sid === S.sid || th.sid === S.paneSid);
  const why = waitReason(th), note = waitNote(th, r);
  const acts = r ? taskControls(r) : [];
  const el = h("article", { class: "thread-card" + (on ? " selected" : "") + (acts.length ? " has-acts" : ""), "data-thread": th.id, "data-group": g, "data-state": th.state },
    button({ class: "thread-card-open", "aria-label": [th.title, why?.text.startsWith(threadWord(th)) ? "" : threadWord(th), why?.text].filter(Boolean).join(", "), "aria-current": on ? "true" : null, onclick: (e) => { e.stopPropagation(); openThread(th.id); } },
      h("span", { class: "thread-card-title" }, h("span", { class: "status-" + g }, icon(CARD_ICON[th.state] || (th.waits_kind === "ci" ? "pr-run" : GROUP_ICON[g]), 17)), h("span", { class: "thread-card-name", dir: "auto" }, th.title)),
      h("span", { class: "thread-card-meta" }, h("bdi", {}, threadModel(th)),
        h("span", { class: "thread-card-when" }, ...[total ? t("pct", { n: L.num(pct) }) : "", th.updated ? L.ago(th.updated) : ""].filter(Boolean)
          .flatMap((x, i) => i ? [" · ", h("bdi", {}, x)] : [h("bdi", {}, x)]))),
      total && g !== "resolved" && g !== "cancelled" ? stepMeter(pct) : null, note),
    acts.length ? h("span", { class: "thread-card-acts" }, ...acts) : null,
    why?.act || null,
    th.prs?.length ? h("span", { class: "thread-prs" }, ...th.prs.map((p) => prPill(p, "link"))) : null,  // CON-222: its own pull requests
    routeDetail(th), total ? stepList(th, "card", 4) : null);
  if (acts.length) el.style.setProperty("--acts", String(acts.length));  // the title keeps clear of them (no style attribute: CSP)
  return el;
}
/** The parent's threads: a group per state, each folded on a press (kept in this browser). */
/** CON-165: the threads' filters, as the prototype: All, Active (with its count: not done or cancelled), Waiting (on you). */
const THREAD_FILTERS = { all: () => true, active: (th) => !["done", "cancelled"].includes(th.state), waiting: (th) => groupOf(th) === "waiting" };
function threadFilter(list) {
  const cur = THREAD_FILTERS[S.threadFilter] ? S.threadFilter : "all", el = h("div", { class: "thread-filter", role: "group", "aria-label": t("threadFilters") });
  const active = list.filter(THREAD_FILTERS.active).length;
  segments(el, [["all", t("fAll")], ["active", t("fActive") + (active ? " " + L.num(active) : "")], ["waiting", t("fWaiting")]], cur,
    (id) => { S.threadFilter = id; drawThreads(); });
  el.querySelectorAll(".button").forEach((b) => b.addEventListener("click", (e) => e.stopPropagation()));
  return el;
}
/** The threads the filter keeps, in their groups; a filter that keeps none says so. */
function filteredThreads(list) {
  const keep = list.filter(THREAD_FILTERS[S.threadFilter] || THREAD_FILTERS.all);
  return list.length && !keep.length ? [h("div", { class: "empty" }, t("noThreadsHere"))] : threadsList(keep);
}
function threadsList(list) {
  if (!list.length) return [];
  return GROUPS.map(([g, states]) => {
    const group = list.filter((th) => states.includes(th.state)).sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
    if (!group.length) return null;
    const open = !store.get("thgrp." + g, g === "stopped");  // CON-259: Stopped is folded at first
    return h("section", { class: "thread-group", "data-group": g },
      button({ class: "thread-group-toggle", "aria-expanded": String(open), onclick: (e) => { e.stopPropagation(); store.set("thgrp." + g, open); drawThreads(); } },
        h("span", { class: "status-dot status-" + g }), h("span", { class: "group-title" }, t("grp_" + g)), h("span", { class: "group-number" }, L.num(group.length)), icon("down", 13)),
      ...(open ? group.map(threadCard) : []),
      open && g === "stopped" ? button({ class: "small thread-close-all", onclick: (e) => { e.stopPropagation(); closeStopped(group); } }, icon("x", 14), h("span", {}, t("closeAllStopped"))) : null);
  });
}
/** CON-161: at the top of a thread's own chat: its checklist, where it starts and ends, done of all and the percent. */
function threadSteps() {
  const el = $("#thread-steps"), me = inChat() && S.mainSid ? (S.threads || []).find((x) => x.sid === S.sid) : null;
  const { done, total, pct } = me ? stepCount(me) : { total: 0 };
  el.hidden = !total;
  if (!total) { el.replaceChildren(); return; }
  S.stepsFolded ||= new Set();
  const open = !S.stepsFolded.has(me.id);
  el.replaceChildren(h("section", { class: "steps-card", "aria-label": t("steps") },
    button({ class: "steps-head", "aria-expanded": String(open), onclick: () => { if (open) S.stepsFolded.add(me.id); else S.stepsFolded.delete(me.id); threadSteps(); } },
      icon("check", 15), h("span", { class: "steps-title" }, t("steps")),
      h("span", { class: "steps-count" }, t("stepsOf", { done: L.num(done), total: L.num(total) }) + " · " + t("pct", { n: L.num(pct) })), icon("down", 14)),
    stepMeter(pct), open ? stepList(me, "chat", 5) : null));
  fillMeters(el);
}
/** CON-161: a live TodoWrite of this thread's own chat updates its checklist at once (the server keeps the same). */
function todoEvent(ev) {
  const me = S.mainSid ? (S.threads || []).find((x) => x.sid === S.sid) : null;
  if (!me || ev.name !== "TodoWrite" || !Array.isArray(ev.input?.todos)) return;
  me.steps = ev.input.todos.filter((x) => String(x?.content || "").trim()).slice(0, 50)
    .map((x) => ({ text: String(x.content).trim(), state: x.status === "completed" ? "done" : x.status === "in_progress" ? "running" : "pending" }));
  threadSteps();
}
/** A thread's state in words, with its icon. */
const threadIcon = (th) => th.waits_kind === "ci" ? "pr-run" : THREAD_ICON[th.state] || "pulse";
const threadState = (th) => h("span", { class: "thread-state " + th.state }, icon(threadIcon(th), 14),
  h("span", {}, threadWord(th)));  // CON-139: when it can go on
/* CON-148: a thread's reference under the message that named it: the owner-approved curved arrow, then one card per
   thread. The arrow's paths are frozen artwork (viewBox 64×40): never redraw them. */
const ARROWS = {
  down: '<path d="M58 3 C55 19 27 14 12 33"/><path d="M11 24.6 L12 33 L20.5 32"/>',  // a new thread, or its result
  up: '<path d="M58 35 C54 17 27 24 12 5"/><path d="M50.8 30.4 L58 35 L62.6 27.8"/>' };  // a thread named before
function threadArrow(kind) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 64 40"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
  s.innerHTML = ARROWS[kind === "followup" ? "up" : "down"];  // our own constants above
  return h("span", { class: "thread-branch" }, s);
}
/** The titles an answer handed tasks to, read from its markers (the transcript keeps them, CON-143). */
function handedTitles(raw) {
  const out = [];
  for (const m of String(raw || "").matchAll(/^[ \t]*\[\[console:thread\]\][ \t]*(\{.*\})[ \t]*$/gm)) {
    try { const o = JSON.parse(m[1]); if (o && typeof o.title === "string" && o.title.trim()) out.push(o.title.trim()); } catch { /* not a task */ }
  }
  return [...new Set(out)];
}
/** The thread a console report is about: "[Console thread] The thread "X" is done…" (CON-123). */
function reportedTitles(text) {
  const reports = /^\[Console thread\] The thread "(.+?)" (?:is done|has a question|ended its turn|failed|stopped|hit the usage limit|is waiting|waits for|still waits|needs a look|answered a message|has had no output)/gm;
  return [...new Set(Array.from(String(text || "").matchAll(reports), m => m[1]))];
}
/** The cards under one message: titles handed by an answer (a new thread or one named before), or a result. */
function threadRefs(titles, result, el, text) {
  if (!titles.length) return null;
  const box = h("div", { class: "thread-refs" }); Object.assign(box, { _titles: titles, _result: result, _text: text, _at: el?.dataset.at });
  drawRefs(box);
  if (el) el.after(box); else add("", "thread-refs-only").replaceWith(box);
  fillRefs();
  return box;
}
function drawRefs(box) {
  const { _titles: titles, _result: result, _text: text } = box;
  S.seen ||= new Set();
  // CON-603: named on a page that is not loaded: the thread is older than what the list shows
  const before = (title) => S.older && box._at && (S.threads || []).some((x) => x.title === title && x.created && x.created < box._at - 60);
  const groups = [];
  for (const title of titles) {
    const kind = result ? "result" : S.seen.has(title) || before(title) ? "followup" : "delegation";
    S.seen.add(title);
    if (groups.at(-1)?.kind === kind) groups.at(-1).titles.push(title); else groups.push({ kind, titles: [title] });
  }
  // the arrow starts where its message sits: an answer by its text's direction, the console's report (a user-side
  // bubble, always on the left of the left-to-right scroller) from the left
  const dir = result ? "ltr" : textDir(text) || document.documentElement.dir || "ltr";
  box.replaceChildren(...groups.map((g) => h("section", { class: "thread-ref-group " + g.kind, dir, "data-kind": g.kind, "aria-label": t("threadRefs") },
    threadArrow(g.kind), h("div", { class: "thread-ref-list" }, ...g.titles.map((title) =>
      button({ class: "thread-ref", "data-title": title, hidden: true, onclick: (e) => { e.stopPropagation(); openThreadRef(e.currentTarget); } }))))));
}
/** CON-603: a new thread or one named before: said again when an older page or the threads came. */
function redrawRefs() {
  S.seen = new Set();
  $$("#messages .thread-refs").filter((box) => box._titles).forEach(drawRefs);
}
/** Each card shows its thread's live state; a title with no thread (yet) stays hidden. */
function fillRefs() {
  const list = S.threads || [];
  for (const el of document.querySelectorAll("#messages .thread-ref")) {
    const th = list.find((x) => x.title === el.dataset.title);
    el.hidden = !th;
    if (th) fillRef(el, th);
    if (th?.sid && th.sid === S.paneSid) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");  // CON-153
  }
  for (const g of document.querySelectorAll("#messages .thread-ref-group")) g.hidden = !g.querySelector(".thread-ref:not([hidden])");
  // CON-215: a thread's result is only its card under the arrow (the approved design); the console's raw report line shows
  // only while no card can stand for it
  for (const box of document.querySelectorAll("#messages .thread-refs")) {
    const note = box.previousElementSibling;
    if (note?.matches(".msg.console-note") && box.querySelector(".thread-ref-group.result")) note.hidden = !!box.querySelector(".thread-ref-group:not([hidden])");
  }
}
/** One card: the state's icon, the title in its own direction, the state, a chevron. */
function fillRef(el, th) {
    el.dataset.thread = th.id; el.dataset.state = th.state;
    el.dir = textDir(th.title) || "auto";
    el.setAttribute("aria-label", `${t("openThread")}: ${th.title}`);
    el.replaceChildren(h("span", { class: "thread-ref-icon" }, icon(threadIcon(th), 15)),
      h("span", { class: "thread-ref-copy" }, h("strong", { dir: "auto" }, th.title), h("small", { dir: "auto" }, threadWord(th))),
      h("span", { class: "thread-ref-chevron" }, icon("next", 16)));
  return el;
}
/** The gallery's example: one group of cards for given threads. */
const refGroup = (kind, threads, dir) => h("section", { class: "thread-ref-group " + kind, dir, "data-kind": kind, "aria-label": t("threadRefs") },
  threadArrow(kind), h("div", { class: "thread-ref-list" }, ...threads.map((th) => fillRef(button({ class: "thread-ref" }), th))));
const threadWord = (th) => th.state === "limited" ? limitNote(th.limited_until || null) || t("thread_stopped") : t("thread_" + (th.waits_kind === "ci" ? "ci" : th.state));  // CON-567
/** CON-205: a card opens the thread it shows (its id), else the thread of its title. */
function openThreadRef(el) {
  const list = S.threads || [], th = list.find((x) => x.id === el.dataset.thread) || list.findLast((x) => x.title === el.dataset.title);
  if (th) openThread(th.id);
}
/** An event of a thread of this chat: its card, and the list. */
function threadEvent(ev) {
  const list = (S.threads ||= []), i = list.findIndex((x) => x.id === ev.id);
  if (i < 0) list.push(ev); else list[i] = { ...list[i], ...ev };
  drawThreads();
}
function openThread(id) {
  const th = (S.threads || []).find((x) => x.id === id);
  if (!th) return;
  if (!th.sid) { toast(t("threadStarting"), "info"); return; }
  closeSessionPanels();
  if (!PANE && WIDE.matches && S.sid && !S.mainSid) { openPane(th); return; }  // CON-153: beside the main session
  openSession({ id: th.sid, cwd: S.cwd, project: S.project, title: th.title, account: th.account, engine: th.engine || "claude" });
}
/* ---- CON-153: on a wide screen a thread opens in a second pane beside its main session: the same page, framed, with only
   the thread's chat (?pane=<sid>); both are live. Its Close (the Back of a thread) closes the pane; the main chat stays. ---- */
function openPane(th) {
  const pane = $("#thread-pane");
  if (S.paneSid !== th.sid) {
    const q = new URLSearchParams({ pane: th.sid, title: th.title, cwd: S.cwd || "", project: S.project || "", account: th.account || "", engine: th.engine || "claude" });
    pane.replaceChildren(h("iframe", { class: "thread-frame", src: "./?" + q + "#chat", title: th.title }));
  }
  S.paneSid = th.sid; pane.hidden = S.view !== "chat";
  document.body.classList.add("split", "list-off");  // CON-205: the list folds to make room, and its button brings it back
  fillRefs(); chatBar();
}
function closePane() {
  if (!S.paneSid) return;
  S.paneSid = null;
  const pane = $("#thread-pane"); pane.replaceChildren(); pane.hidden = true;
  document.body.classList.remove("split");
  document.body.classList.toggle("list-off", !!store.get("ws.listOff", false));  // CON-205: the list as the owner left it
  fillRefs(); chatBar();
}
if (PANE) document.documentElement.classList.add("pane");
else {
  addEventListener("message", (e) => {  // only the pane's own page, never another window
    if (e.origin !== location.origin || e.source !== $("#thread-pane iframe")?.contentWindow) return;
    if (e.data?.pane === "close") closePane();
    else if (e.data?.usage) takeUsage(e.data);
  });
  WIDE.addEventListener("change", () => {  // narrow again: one pane, the thread in it with Back
    if (WIDE.matches || !S.paneSid) return;
    const th = (S.threads || []).find((x) => x.sid === S.paneSid);
    closePane(); if (th) openThread(th.id);
  });
}
const leavePane = () => parent.postMessage({ pane: "close" }, location.origin);
/* CON-331: the two panes are two pages of one console: fresh usage numbers read in one go to the other (same origin only) */
const otherPane = () => PANE ? parent : $("#thread-pane iframe")?.contentWindow;
function shareUsage() { otherPane()?.postMessage({ usage: S.usage, codexUsage: S.codexUsage }, location.origin); }
function takeUsage(d) {
  if (Array.isArray(d.usage)) S.usage = d.usage;
  if (Array.isArray(d.codexUsage)) S.codexUsage = d.codexUsage;
  usageRing();
}
if (PANE) addEventListener("message", (e) => { if (e.origin === location.origin && e.source === parent && e.data?.usage) takeUsage(e.data); });
function backToMain() {
  if (PANE) { leavePane(); return; }
  if (!S.mainSid) return;
  openSession({ id: S.mainSid, cwd: S.cwd, project: S.project, title: S.mainTitle || "" });
}
function popThreads(open) {
  const pop = $("#threads-pop"), chip = () => $("#task-strip .task-chip");  // CON-216: the chip above the box opens it
  if (!pop) return;
  if (WIDE.matches && !PANE) {  // CON-162: a wide screen has the column instead; the button tells the column's state
    if (!pop.hidden) { pop.hidden = true; document.body.classList.remove("threads-page"); }
    chip()?.setAttribute("aria-expanded", String(threadsCol())); return;
  }
  const was = !pop.hidden;
  pop.hidden = !open; chip()?.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("threads-page", open && !WS.matches);
  if (!open) return;
  popAcct(false); popUsage(false); popModel(false); popEffort(false); popCtx(false); popMore(false);
  const list = shownThreads(), page = !WS.matches;
  if (page) {  // CON-163: on a phone the threads are a page of their own (the approved prototype), between the header and the tabs
    const top = $(".top").getBoundingClientRect().bottom, tabs = $(".tabs").getBoundingClientRect();
    pop.style.setProperty("--threads-top", Math.round(top) + "px");
    pop.style.setProperty("--threads-bottom", Math.round(tabs.height && tabs.top < innerHeight ? innerHeight - tabs.top : 0) + "px");
  }
  pop.replaceChildren(h("div", { class: "pop-head" },
      page ? iconButton("back", t("back"), (e) => { e.stopPropagation(); popThreads(false); chip()?.focus({ preventScroll: true }); }, "threads-back") : null,
      h("h2", { id: "threads-title", class: "card-title" }, t("threads"), h("span", { class: "panel-count" }, L.num(list.length))),
      S.mainSid ? button({ type: "button", class: "small", onclick: backToMain }, t("mainSession")) : null),
    threadFilter(list), h("div", { class: "threads-body" }, threadPlaces(), ...filteredThreads(list)),
    ...(page ? [h("footer", { class: "thread-panel-footer" }, icon("threads", 13), h("span", {}, t("resultsReturn")))] : []));
  fillMeters(pop);
  if (page && !was) pop.querySelector(".threads-back")?.focus({ preventScroll: true });
}
/* ---- CON-150, CON-151: the parent's tasks as a checklist (like a to-do card), and its folded line above the box ---- */
const TASK_ORDER = ["done", ...RESERVED, "ready", "queued", "blocked", "stopped", "failed", "cancelled"];
const PRIO_RANK = { high: 0, normal: 1, low: 2 };
/** Every task of the main session's threads, one row each, in the queue's order. */
function taskRows(list) {
  const rows = [];
  for (const th of list) {
    const tasks = th.tasks || [], live = currentOf(tasks);
    tasks.forEach((k, n) => rows.push({ th, k, n, current: k === live, state: k.state }));
  }
  const at = (r) => TASK_ORDER.indexOf(r.state) < 0 ? TASK_ORDER.length : TASK_ORDER.indexOf(r.state);
  return rows.sort((a, b) => at(a) - at(b) || (PRIO_RANK[a.k.priority] ?? 1) - (PRIO_RANK[b.k.priority] ?? 1) || (a.k.created || 0) - (b.k.created || 0));
}
/** The mark at a row's start: a tick, a turning ring, a dotted circle, a lock, or the end's icon. */
function taskMark(state) {
  const ic = state === "queued" || state === "ready" ? null : state === "permission" ? "lock" : THREAD_ICON[state];
  return h("span", { class: "task-mark " + state, "aria-hidden": "true" }, ...(ic ? [icon(ic, 12)] : []));
}
/** The owner's controls that fit a thread's current task (CON-145), as small icon buttons. */
function taskControls(r) {
  if (!r.current) return [];
  const go = (action, extra = {}) => async (e) => {
    e.stopPropagation();
    try {
      const res = await api("/api/threads/control", { sid: S.mainSid || S.sid, title: r.th.title, action, ...extra });
      if (res.threads) { S.threads = res.threads; if (res.capacity) S.capacity = res.capacity; drawThreads(); }
      toast(t("taskDone_" + action, { name: r.th.title }), "ok");
    } catch (err) { toast(err.message, "error"); }
  };
  const next = { high: "normal", normal: "low", low: "high" }[r.k.priority || "normal"];
  const out = [];
  if (RESERVED.includes(r.state)) out.push(iconButton("stop", t("taskStop"), go("stop"), "task-act"));
  if (["stopped", "failed", "outside", "look"].includes(r.state)) out.push(iconButton("next", t("taskContinue"), go("continue"), "task-act"));
  // CON-327: a thread a limit paused, or that stopped or failed: switch its account and continue
  if (r.th.state === "limited" || r.state === "stopped" || r.state === "failed")
    out.push(iconButton("user", t("threadSwitchAcct"), async (e) => { e.stopPropagation(); const name = await pickThreadAccount(r.th); if (name) await go("account", { account: name })(e); }, "task-act thread-acct"));
  if (["ready", "queued", "blocked"].includes(r.state)) out.push(iconButton("bolt", t("taskPriority", { p: t("prio_" + next) }), go("priority", { priority: next }), "task-act"));
  if (canCancel(r.state)) out.push(iconButton("x", t("taskCancel"), async (e) => {
    e.stopPropagation();
    const sid = S.mainSid || S.sid;
    if (!await askThreadEnd(t(r.th.sid ? "taskCancelAskKept" : "taskCancelAsk", { name: r.th.title }), t("taskCancel"))) return;
    const now = (S.mainSid || S.sid) === sid && (S.threads || []).find((x) => x.id === r.th.id);
    const task = now && currentOf(now.tasks || []);
    if (!task || task.id !== r.k.id || !canCancel(task.state)) { toast(t("threadChanged", { name: r.th.title }), "info"); return; }
    await go("cancel")(e);
  }, "task-act task-cancel"));
  return out;
}
/** CON-327: the accounts of the thread's engine as radios (the one it runs on picked); the pick, or "" when cancelled. */
async function pickThreadAccount(th) {
  const codex = th.engine === "codex", names = ordered(codex ? "codex" : "claude", codex ? S.st?.codex_accounts : S.st?.accounts);
  if (th.account && !names.includes(th.account)) names.unshift(th.account);
  let picked = th.account || names[0] || "";
  const rows = names.map((n) => button({ type: "button", class: "selection-row", role: "radio", "aria-checked": String(n === picked), "data-account": n,
    onclick: (e) => { picked = n; e.currentTarget.parentElement.querySelectorAll(".selection-row").forEach((x) => x.setAttribute("aria-checked", String(x.dataset.account === n))); } },
  h("span", { class: "radio", "aria-hidden": "true" }), h("span", { class: "acct-label", dir: "auto" }, codex ? codexLabel(n) : acctLabel(n))));
  const v = await dialog([h("h2", { dir: "auto" }, t("threadSwitchAcct")), h("p", { class: "note", dir: "auto" }, t("threadSwitchAcctNote", { name: th.title })),
    h("div", { class: "acct-menu thread-acct-list", role: "radiogroup", "aria-label": t("threadSwitchAcct") }, ...rows)],
  [{ value: "", label: t("cancel") }, { value: "ok", label: t("threadSwitchGo"), cls: "primary" }]);
  return v === "ok" ? picked : "";
}
/** CON-151: above the main session's box while work is not done: the running task, "+N", and an "N threads" chip. */
function taskStrip() {
  const el = $("#task-strip");
  if (inChat() && (S.mainSid || PANE)) {  // CON-258: a thread: its own pull requests, where its main chat has the threads line
    const prs = S.prs || [];
    el.hidden = !prs.length;
    el.replaceChildren(...(prs.length ? [h("div", { class: "task-prs" }, ...prs.map((p) => prPill(p, "link")))] : []));
    return;
  }
  const list = inChat() ? shownThreads() : [];
  // CON-289: only a thread still at work has a line; every thread ended, the chip stays alone
  const open = taskRows(list).filter((r) => threadWorking(r.th) && r.state !== "done" && r.state !== "cancelled");
  // CON-216: the chip is the one way to the threads and shows while the parent has any thread; CON-247: its number is
  // only the threads at work or waiting their turn (the panel still lists them all), none when every one has ended
  el.hidden = !list.length;
  if (!list.length) { el.replaceChildren(); return; }
  const pop = (e) => {
    e.stopPropagation();
    if (WIDE.matches && !PANE) {  // CON-162: a wide screen: the column; the chip brings it back when hidden
      if (threadsCol()) $("#threads-col .threads-body")?.focus(); else { store.set("ws.threadsOff", false); drawThreads(); }
      return;
    }
    popThreads($("#threads-pop").hidden);
  };
  const first = open[0], rest = open.length - 1, working = list.filter(threadWorking).length;
  el.replaceChildren(...[
    // CON-289: the line opens its own thread; the chip opens the list
    first ? button({ class: "task-line", onclick: (e) => { e.stopPropagation(); openThread(first.th.id); }, "aria-label": t("openThread") + ": " + first.th.title },
      taskMark(first.state), h("span", { class: "task-title", dir: "auto" }, first.th.title),
      rest ? h("small", { class: "task-note" }, t("tasksMore", { n: L.num(rest) })) : null, h("span", { class: "task-go", "aria-hidden": "true" }, icon("next", 14))) : null,
    button({ class: "task-chip", onclick: pop, "aria-controls": "threads-pop", "aria-expanded": String(!$("#threads-pop").hidden || threadsCol()) },
      icon("threads", 14), h("span", {}, working ? t(working === 1 ? "threadsChipOne" : "threadsChip", { n: L.num(working) }) : t("threads")))].filter(Boolean));  // replaceChildren would write "null"
}
$("#threads-pop").onclick = (e) => e.stopPropagation();
$("#btn-main").onclick = () => backToMain();

function popAcct(open) {
  const pop = $("#acct-pop");
  setPopover($("#btn-usage"), pop, open);
  if (!open) return;
  $("#usage-pop").hidden = true;  // the same header button: never reset its aria-expanded
  popModel(false); popEffort(false); popThreads(false); popCtx(false); popMore(false);
  pop.replaceChildren(...accountMenu("chat"));
  if (pop.querySelector('.account-windows[data-provider="codex"]')) loadCodexUsage(false);  // CON-301: read when it opens
  pop.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
}
/** A row picked in either menu. */
function pickChoice(scope, name) {
  closeSessionPanels();
  $("#btn-usage").focus({ preventScroll: true });
  if (scope === "app") { pickDefault(name); return; }  // the header: new sessions only (CON-75)
  if (onCodex() && isClaudeRow(name)) { backToClaude(claudeName(name)); return; }
  if (onCodex() && isLocal(name)) {  // CON-310: back to Claude on the local model; "back to Claude" later keeps its cloud model
    if (S.busy) { toast(t("stopFirst"), "error"); return; }
    const cloud = S.chatCloud; S.chatCloud = name; backToClaude(S.account); S.chatCloud = cloud; return;
  }
  if (onCodex()) { pickCodexAccount(name); return; }
  if (isCodexRow(name)) { toCodex(codexName(name)); return; }
  // CON-75: the chip changes this chat only (or the new one being drafted), never the app's default in the header
  if (isLocal(name)) {
    if (name === S.model) return;
    if (!isLocal(S.model)) S.chatCloud = S.model;
    chatModel(name); return;
  }
  if (isLocal(S.model)) chatModel(S.chatCloud || cloudDefault());  // back to Claude on the picked account
  pickAccount(name);
}
/** CON-97: a Codex chat goes back to Claude (the model it had, else the strong one) on the picked account. */
function backToClaude(name) {
  if (S.busy) { toast(t("stopFirst"), "error"); return; }
  S.engine = "claude";
  chatModel(S.chatCloud || cloudDefault());
  pickAccount(name);
}
/** CON-271: a Claude chat moves to Codex on the picked account (Codex's strong model); the console carries the chat so
    far to Codex (CON-63). An open chat waits for the console's state (CON-95); a new one only keeps the pick. */
function toCodex(name, model) {
  if (S.busy) { toast(t("stopFirst"), "error"); return; }
  if (!isLocal(S.model)) S.chatCloud = S.model;  // Back to Claude returns to this model
  if (!S.cwd) {
    S.engine = "codex"; S.codexAccount = name;
    chatModel(model || strongModel("codex"));
    toast(t("codexSet", { name: codexLabel(name) }), "info");
    return;
  }
  stopSwitch();
  S.switching = { name: "codex:" + name, codex: true, model, tries: 0 };
  sendSwitch();
}
/** The Claude model of a chat that comes back from Codex or a local model. */
const cloudDefault = () => { const m = prefs.get("model.cloud", "default"); return m === "default" ? strongModel("claude") : m; };
/** This chat's model: kept on the chat (S.liveModel), never in the app's stored default. */
function chatModel(m) {
  S.realModel = null;
  S.model = S.liveModel = m;
  renderPicks();
  if (S.ws) send({ t: "config", engine: S.engine, model: S.model, effort: S.effort, mode: S.mode });
}
/** The header's menu: the app's default, for new sessions only; an open chat keeps its own (CON-32, CON-75). */
function pickDefault(name) {
  const was = prefs.get("model.claude", "default");
  if (isLocal(name)) {
    if (!isLocal(was)) prefs.set("model.cloud", was);
    prefs.set("model.claude", name); prefs.set("engine", "claude");
    if (!S.cwd) S.engine = "claude";  // the new one being drafted follows the default
    renderPicks();
    toast(t("defaultSet", { name: localName(name) }));
    return;
  }
  if (isLocal(was)) prefs.set("model.claude", prefs.get("model.cloud", "default"));
  toast(t("defaultSet", { name: acctLabel(name) }));
  if (name === S.st?.default_account) { renderPicks(); return; }
  S.st = { ...S.st, default_account: name, main_defaults: { ...S.st.main_defaults, engine: "claude" } };  // CON-321
  if (!S.cwd) S.account = name;
  renderPicks();
  api("/api/settings", { default_account: name }).then((st) => { S.st = { ...S.st, ...st }; usageRing(); }).catch((e) => toast(e.message, "error"));
}
function pickAccount(name) {
  if (name === S.account && !S.switching) return;  // CON-95: while one waits, a pick back is sent too, so the console decides
  // CON-32: this session only (or the new one being drafted); from the session's chip the app's default stays
  if (!S.cwd) { S.account = name; chatBar(); usageRing(); toast(t("acctNew", { name: acctLabel(name) })); return; }
  // CON-95: say nothing until the console's state confirms it; the chip waits with a skeleton
  stopSwitch();
  S.switching = { name, tries: 0 };
  sendSwitch();
}
/** CON-95: send the pick and wait switch_wait seconds; no answer: reconnect and send once more, then give up. */
function sendSwitch() {
  const sw = S.switching; if (!sw) return;
  sw.tries++;
  if (sw.codex) {  // CON-271: the Codex account first, then the engine; the state that says both answers it
    send({ t: "codex_account", name: codexName(sw.name) });
    send({ t: "config", engine: "codex", model: sw.model || strongModel("codex"), effort: S.effort, mode: S.mode });
  } else send({ t: "account", name: sw.name });
  clearTimeout(sw.timer);
  sw.timer = setTimeout(() => {
    if (S.switching !== sw) return;
    if (sw.tries >= 2) { stopSwitch(); toast(t("acctNoAnswer", { name: switchLabel(sw) }), "error"); return; }
    toast(t("acctResend"), "info");
    if (S.ws) { const old = S.ws; S.ws = null; old.close(); }
    connectChat(chatQuery(), false);  // a fresh stream; send() keeps the pick until it is open
    sendSwitch();
  }, (S.st?.switch_wait || 5) * 1000);
  acctChip();
}
function stopSwitch() {
  if (!S.switching) return;
  clearTimeout(S.switching.timer); S.switching = null;
  acctChip();
}
const switchLabel = (sw) => sw.codex ? codexLabel(codexName(sw.name)) : acctLabel(sw.name);
/** CON-95: a state that answers the pick: switched now, or after this answer (CON-271: a move to Codex, only now). */
function switchAnswered(ev) {
  const sw = S.switching; if (!sw) return false;
  if (sw.codex) {
    if (ev.engine === "codex" && ev.codex_account === codexName(sw.name)) { stopSwitch(); toast(t("acctSwitched", { name: switchLabel(sw) })); }
    return false;
  }
  if (ev.account === sw.name) { stopSwitch(); toast(t("acctSwitched", { name: acctLabel(sw.name) })); return true; }
  if (ev.next_account === sw.name) { stopSwitch(); toast(t("acctAfter", { name: acctLabel(sw.name) }), "info"); return false; }
  return false;
}
/* CON-64: this chat's Codex account (or the new one being drafted), from its next message; the default stays */
function pickCodexAccount(name) {
  if (name === S.codexAccount) return;
  S.codexAccount = name;
  chatBar(); toast(t("codexSet", { name: codexLabel(name) }), "info");
  if (S.cwd && S.ws) send({ t: "codex_account", name });
}
$("#acct-pop").onclick = (e) => e.stopPropagation();
document.addEventListener("click", closeSessionPanels);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const open = !$("#acct-pop").hidden || !$("#usage-pop").hidden ? "#btn-usage" : !$("#model-pop").hidden ? "#chat-model"
    : !$("#effort-pop").hidden ? "#btn-effort" : !$("#threads-pop").hidden ? "#task-strip .task-chip" : !$("#ctx-pop").hidden ? "#btn-ctx" : !$("#more-pop").hidden ? "#btn-more" : null;
  if (!open) return;
  closeSessionPanels();
  $(open).focus({ preventScroll: true });
});
/** Claude's health for the state dot's tooltip: its version, or the reason when not ok. */
function healthNote() {
  const v = S.st?.version;
  if (!v || S.engine !== "claude") return "";
  return v.status === "ok" ? `Claude ${v.installed}` : v.installed ? `Claude ${v.installed}: ${v.message}` : t("claudeMissing");
}
/** CON-301: an account's last numbers, by engine and name: "pc" or "work" may be a Claude and a Codex account at once. */
const usageOf = (provider, name) => (provider === "codex" ? S.codexUsage : S.usage).find((a) => a.name === name);
const CODEX_WHY = { not_ready: "codexNoSignIn", signed_out: "codexWhySignedOut", unsupported: "codexWhyUnsupported", no_limits: "codexWhyNoLimits",
  timeout: "codexWhyTimeout", no_codex: "codexWhyNoCodex", failed: "codexWhyFailed" };
/** An account's usage: its two limit meters (small ones in the account picker), or one line saying why there are none.
    Every engine shows the percent used (CON-332). */
function usageParts(name, small, provider = "claude") {
  const codex = provider === "codex", u = usageOf(provider, name), m = small ? miniMeter : meter;
  if (isSuspended(provider, name) || u?.error === "suspended") return [h("span", { class: "note acct-suspended" }, icon("pause", 14), t(small ? "suspendedWord" : "suspendedNote"))];
  if (accountOf(provider, name)?.signed_out) return [h("span", { class: "note acct-suspended acct-signed-out" }, icon("gauge", 14), t(small ? "signedOutWord" : "signedOutNote"))];  // CON-562
  if (u && !u.error && (u.five_hour || u.seven_day)) {
    const parts = [m(t("fiveHour"), u.five_hour), m(t("weekly"), u.seven_day)];
    parts.push(...[readNote(u)].filter(Boolean));  // a read that failed keeps the last good numbers, with their time
    return parts;
  }
  if (!u || u.error === "…") return [h("span", { class: "note" }, t("reading"))];
  if (codex) return [h("span", { class: "note usage-why" }, t("noUsage"), h("small", { dir: "auto" }, t(CODEX_WHY[u.error] || "codexWhyFailed")))];
  // CON-91: the reason in words, not only in a tooltip (a phone has no hover)
  const why = u.error === "no Claude login on the PC" ? t("pcNoLogin") : u.error || "";
  return [h("span", { class: "note usage-why" }, t("noUsage"), why ? h("small", { dir: "auto" }, why) : null)];
}
/** CON-69: a small meter: "5-hour · 28m   12%" over a thin bar; the full words in its tooltip; the percent used on every
    engine (CON-332). */
function miniMeter(label, v) {
  if (!Number.isFinite(v?.used)) return h("div", { class: "meter mini none" }, h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label), h("span", { class: "note" }, noWindow(v))));
  const reset = Date.parse(v.resets_at), when = Number.isFinite(reset) ? t("resetsIn", { t: L.left(v.resets_at) }) : t("resetUnavailable");
  const { n, words } = shownOf(v);
  return h("div", { class: "meter mini " + level(v.used), title: `${label}: ${words}, ${when}` },
    h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label),
      h("small", { class: "note" }, Number.isFinite(reset) ? L.left(v.resets_at) : t("resetUnavailable")), h("b", {}, L.num(n) + "%")),
    h("div", { class: "meter-bar", role: "meter", "aria-valuenow": n, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuetext": words, "aria-label": `${label}, ${when}` },
      h("i", { style: `inline-size:${n}%` })));
}
/** Used % of an account's limit ("five_hour" or "seven_day"), or null. */
function usedOf(name, key, provider = "claude") {
  const u = usageOf(provider, name);
  return !u?.error && Number.isFinite(u?.[key]?.used) ? u[key].used : null;
}
/** CON-130: a finished turn: ✓ time · tokens · cost · hour (each part only when known); HTML of our own text. */
function doneLine(ev) {
  const parts = [ev.ms ? L.num(+(ev.ms / 1000).toFixed(1)) + t("secShort") : "", ev.tokens ? t("tokensN", { n: tokens(ev.tokens) }) : "",
    ev.cost ? "$" + ev.cost.toLocaleString(L.lang === "fa" ? "fa-IR" : "en-GB", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : "", ev.at ? hourOf(ev.at) : ""].filter(Boolean);
  return "✓ " + parts.map((x) => `<bdi>${esc(x)}</bdi>`).join(" · ");
}
/** CON-215: a finished turn adds to the chat's own totals. */
function spend(ev) { S.spent ||= { tokens: 0, cost: 0 }; S.spent.tokens += ev.tokens || 0; S.spent.cost += ev.cost || 0; }
/** Tokens in short: 45k, 1M, 1.5M. */
const tokens = (n) => n >= 1e6 ? L.num(+(n / 1e6).toFixed(1)) + "M" : L.num(Math.round(n / 1000)) + "k";
/** The session's context: {used %, note "45k of 1M tokens"} or null before its first reply. */
function ctxOf() {
  const c = S.ctx;
  return c?.used ? { used: Math.round(c.used * 100 / c.max), note: t("ctxTokens", { n: tokens(c.used), m: tokens(c.max) }) } : null;
}
/* ---- CON-163: the context ring in the message box (the approved prototype): how full the chat's context is; a tap opens
   its numbers. Only real numbers: before Claude's first answer it says so. ---- */
function ctxChip() {
  const a = $("#ctx-anchor"), b = $("#btn-ctx"), c = S.cwd && usesAccount() ? S.ctx : null;
  a.hidden = !S.cwd || !usesAccount();
  if (a.hidden) { popCtx(false); clearButton(); return; }
  const pct = c?.used && c.max ? Math.min(100, Math.round(c.used * 100 / c.max)) : 0;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 32 32"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ctx-ring");
  svg.innerHTML = `<circle class="track" cx="16" cy="16" r="11" pathLength="100"/>` + (pct ? `<circle class="fill" cx="16" cy="16" r="11" pathLength="100" stroke-dasharray="${pct} 100"/>` : "");
  b.className = "button ctx-btn " + level(pct);
  b.replaceChildren(svg);
  b.title = `${t("ctxWindow")}: ${c?.used ? t("ctxUsedPct", { n: L.num(pct) }) : t("ctxUnknown")}`;
  b.setAttribute("aria-label", b.title);
  if (!$("#ctx-pop").hidden) fillCtx();
  clearButton();
}
/* ---- CON-272..CON-274: Summarize and clear: the chat's visible text and context become one summary, same session ---- */
function clearButton() {
  const b = $("#btn-clear");
  b.hidden = !!S.apiChat || !S.cwd || !S.sid || (!onCodex() && !usesAccount()) || isLocal(S.liveModel || S.model);  // CON-315: Codex has no context ring
  b.classList.toggle("waiting", !!S.clearing);
  b.setAttribute("aria-busy", S.clearing ? "true" : "false");
  b.setAttribute("aria-disabled", S.busy || S.clearing ? "true" : "false");
}
/** CON-417: the question before a summary: what happens, what it costs, the context's size (used: tokens, or nothing
    when unknown). No price: the console has no honest estimate. */
const clearQuestion = (used) => ask([t("clearAsk"), t("clearWhat"), t("clearCost"),
  used ? h("p", {}, t("clearSize") + " ", h("bdi", { dir: "ltr" }, tokens(used)), " " + t("compactTokens")) : t("clearSizeUnknown")], t("clearOk"), true);
async function confirmClear() {
  if (S.clearing) return;
  if (S.busy) { toast(t("clearBusy"), "info"); return; }
  const sid = S.sid;
  if (!await clearQuestion(onCodex() ? null : S.ctx?.used)) return;
  if (sid !== S.sid || S.clearing || S.busy) return;
  S.clearing = true; clearButton();  // busy at once; the console's events confirm it
  send({ t: "clear" });
  return true;
}
$("#btn-clear").onclick = confirmClear;
function clearEvent(ev) {
  if (ev.state === "start") {
    S.clearing = true;
    S.clearEl ||= add("", "note compact clearing");
    S.clearEl.replaceChildren(icon("sweep", 13), " " + t("clearing"));
  } else if (ev.state === "done") {
    opens++;  // what an opening or an older page still brings is from before the clear
    Object.assign(S, { clearing: false, ...emptyList(), spent: S.spent });
    $("#messages").replaceChildren();
    addSummary(ev.summary || {}); drawOut();
    chatScroll.toEnd();
    toast(t("cleared"), "ok");
  } else {
    S.clearing = false; S.clearEl?.remove(); S.clearEl = null;
    note("⚠ " + t("clearFailed"), true);
  }
  chatBar();
}
/** The summary block at the top of a cleared chat: the console's one line per thread, then the model's three lists. */
function addSummary(it) {
  const box = $("#messages"); $(".empty", box)?.remove();
  const el = h("section", { class: "chat-summary", "aria-label": t("sumTitle") });
  el._item = it; box.prepend(el);
  fillSummary(el);
  if (it.at) S.lastAt = Math.max(S.lastAt || 0, it.at);
  return el;
}
const SUM_MAX = 30;
/** A thread's state in the summary: done, working, waiting or stopped. */
const sumState = (th) => ({ resolved: "done", running: "working", queued: "working", blocked: "working", waiting: "waiting" })[groupOf(th)] || "stopped";
/** Page digits in a version or a number, never grouped (PR 1234, v2.134.0). */
const digits = (s) => L.lang === "fa" ? String(s).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]) : String(s);
function sumLine(th) {
  const g = groupOf(th), state = sumState(th), pr = (th.prs || []).at(-1);
  const ver = String(th.summary || "").match(/\bv\d+\.\d+\.\d+\b/g)?.at(-1);
  const meta = [pr ? "PR " + digits(pr.n) : "", ver ? digits(ver) : ""].filter(Boolean).join(" · ");
  return h("li", {}, button({ class: "sum-thread", "data-thread": th.id, onclick: () => openThread(th.id) },
    h("span", { class: "sum-icon status-" + g }, icon(GROUP_ICON[g], 15)),
    h("span", { class: "sum-name", dir: "auto" }, th.title),
    h("span", { class: "sum-end" }, meta ? h("bdi", { class: "sum-meta", dir: "ltr" }, meta) : null, h("span", { class: "sum-state " + state }, t("sum_" + state)))));
}
function fillSummary(el) {
  const it = el._item || {}, list = (el._threads || S.threads || []).slice().sort((a, b) => (a.created || 0) - (b.created || 0));
  const over = Math.max(0, list.length - SUM_MAX), fold = list.filter((th) => sumState(th) === "done").slice(0, over);
  const shown = list.filter((th) => !fold.includes(th));
  const lists = [["open", "sumOpen"], ["decisions", "sumDecisions"], ["questions", "sumQuestions"]].filter(([k]) => it[k]?.length)
    .map(([k, label]) => h("div", { class: "sum-list" }, h("h3", {}, t(label)), h("ul", {}, ...it[k].map((x) => h("li", { dir: "auto" }, x)))));
  el.replaceChildren(
    h("h2", { class: "sum-title" }, icon("sweep", 15), h("span", {}, t("sumTitle")), it.at ? h("time", {}, hourOf(it.at)) : null),
    ...(fold.length ? [h("details", { class: "sum-fold" }, h("summary", {}, icon("down", 14), h("span", {}, t("sumOlder", { n: L.num(fold.length) }))),
      h("ul", { class: "sum-threads" }, ...fold.map(sumLine)))] : []),
    ...(shown.length ? [h("ul", { class: "sum-threads" }, ...shown.map(sumLine))] : []),
    ...lists,
    ...(!list.length && !lists.length ? [h("p", { class: "note" }, t("sumEmpty"))] : []));
}
function fillCtx() {
  const c = S.ctx, pct = c?.used && c.max ? Math.min(100, Math.round(c.used * 100 / c.max)) : null;
  const stat = (k, v) => h("div", { class: "ctx-stat" }, h("span", {}, t(k)), h("b", { dir: "ltr" }, v));
  $("#ctx-pop").replaceChildren(h("h2", { id: "ctx-title", class: "card-title" }, t("ctxWindow")), h("p", { class: "note" }, t("ctxCaption")),
    ...(pct == null ? [h("p", { class: "ctx-none" }, t("ctxUnknown"))] : [
      h("div", { class: "ctx-big" }, L.num(pct) + "%", h("span", {}, t("ctxUsed"))),
      stepMeter(pct),
      stat("ctxCurrent", tokens(c.used)), stat("ctxCapacity", tokens(c.max)), stat("ctxLeft", tokens(Math.max(0, c.max - c.used)))]),
    // CON-215: the chat's own turns added up (their done lines, read back and live); the cost only when Claude gave one
    ...(S.spent?.tokens ? [h("div", { class: "ctx-sep" }), stat("ctxTotal", tokens(S.spent.tokens)),
      S.spent.cost ? stat("ctxCost", "$" + S.spent.cost.toLocaleString(L.lang === "fa" ? "fa-IR" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : null].filter(Boolean) : []));
  fillMeters($("#ctx-pop"));
}
function popCtx(open) {
  const pop = $("#ctx-pop");
  setPopover($("#btn-ctx"), pop, open);
  if (!open) return;
  popAcct(false); popUsage(false); popModel(false); popEffort(false); popThreads(false); popMore(false);
  fillCtx();
}
$("#btn-ctx").onclick = (e) => { e.stopPropagation(); popCtx($("#ctx-pop").hidden); };
$("#ctx-pop").onclick = (e) => e.stopPropagation();
/* ---- CON-163: the header's ⋯ menu: New session, Archive, End (the approved prototype's conversation options) ---- */
function popMore(open) {
  const pop = $("#more-pop"); if (!pop) return;
  setPopover($("#btn-more"), pop, open);
  if (!open) return;
  popAcct(false); popUsage(false); popModel(false); popEffort(false); popThreads(false); popCtx(false);
  pop.querySelector(".menu-row:not([hidden])")?.focus({ preventScroll: true });
}
$("#btn-more").onclick = (e) => { e.stopPropagation(); popMore($("#more-pop").hidden); };
$("#more-pop").onclick = () => popMore(false);
$("#btn-gear").onclick = () => openProjectSettings(S.project);  // CON-168: the project's own settings, as the approved design
/** Show both account limit windows wherever the console presents usage: the header button is the app's default (CON-75). */
function usageRing() {
  acctChip();  // CON-119: the chat's own account in a chat, else the app's default
  for (const w of $$(".popover .account-windows")) w.replaceChildren(...usageParts(w.dataset.account, true, w.dataset.provider));
}
function popUsage(open) {
  const pop = $("#usage-pop");
  setPopover($("#btn-usage"), pop, open);
  if (!open) return;
  $("#acct-pop").hidden = true;  // the same header button: never reset its aria-expanded
  popModel(false); popEffort(false); popThreads(false);
  pop.replaceChildren(...usagePanel());
}
/** CON-182: the header rings' panel, as the approved design: the usage of the account the rings show (its name and engine),
    its 5-hour and 7-day windows with "% used" and the reset, then Token history and AI accounts. A local model shows its
    name, never invented limits. The default account is picked in Settings › AI accounts. */
function usagePanel() {
  const c = appChoice(), codex = isCodexRow(c), name = codex ? codexName(c) : c, local = isLocal(name);
  const u = local || codex ? null : S.usage.find((a) => a.name === name);  // CON-321: a Codex default shows what is used
  const close = iconButton("x", t("close"), (e) => { e.stopPropagation(); popUsage(false); $("#btn-usage").focus({ preventScroll: true }); }, "pop-close");
  const body = local ? [h("p", { class: "note usage-local" }, t("localNote"))]
    : u && !u.error && (u.five_hour || u.seven_day) ? [meter(t("fiveHourWindow"), u.five_hour), meter(t("sevenDayWindow"), u.seven_day), readNote(u)].filter(Boolean)
      : usageParts(name, false, codex ? "codex" : "claude");
  return [
    h("div", { class: "pop-head" },
      h("div", { class: "pop-title" }, h("h2", { id: "app-account-title", class: "card-title" }, t("usage")),
        h("small", { class: "note", dir: "auto" }, local ? localName(name) + " · " + t("localModel") : codex ? codexLabel(name) + " · Codex" : acctLabel(name) + " · Claude")),
      close),
    h("div", { class: "usage-meters" }, ...body),
    h("div", { class: "pop-actions" },
      button({ type: "button", class: "small", onclick: () => { popUsage(false); openHistory(); } }, t("tokenHistory")),
      button({ type: "button", class: "small", onclick: openAccounts }, t("accounts"))),
  ];
}
/** ⚙︎ Settings → the AI accounts page (CON-78). */
function openAccounts() {
  popUsage(false); popAcct(false);
  S.setPage = "accounts";  // CON-239: the Codex accounts are cards of this page
  setFromList = false;
  show("settings");
}
$("#btn-usage").onclick = (e) => {
  e.stopPropagation();
  if (noAccount()) { openGuide(); return; }  // CON-454
  if (chatRings()) popAcct($("#acct-pop").hidden); else popUsage($("#usage-pop").hidden);
};
$("#usage-pop").onclick = (e) => e.stopPropagation();
async function loadUsage(fresh) {
  try { S.usage = await api("/api/usage" + (fresh ? "?fresh=1" : "")); } catch (e) { if (fresh) toast(e.message, "error"); }
  usageRing();
  if (S.view === "settings" && !acctTyping()) renderAccounts();
  readyCheck();  // CON-459
  if (S.usage.some((a) => a.error === "…")) setTimeout(() => loadUsage(false), 4000);  // the server is still reading
}
/** CON-301: the Codex accounts' quotas, read by the console from `codex app-server`, apart from Claude's; only while a
    menu or AI accounts shows them (the console keeps them a minute, one read per account at a time). */
async function loadCodexUsage(fresh) {
  if (!S.st || !codexThere()) return;
  clearTimeout(S.codexUsageTimer);
  try { S.codexUsage = await api("/api/codex-usage" + (fresh ? "?fresh=1" : "")); } catch (e) { if (fresh) toast(e.message, "error"); return; }
  usageRing();
  if (S.view === "settings" && !acctTyping()) renderAccounts();
  if (S.codexUsage.some((a) => a.error === "…")) S.codexUsageTimer = setTimeout(() => loadCodexUsage(false), 4000);  // still reading
}
/** True while a Codex quota is on the screen: a Codex chat's header (CON-312), the account menu or AI accounts. */
const codexShown = () => (chatRings() && (onCodex() || !!S.switching?.codex)) || !!$('.popover:not([hidden]) .account-windows[data-provider="codex"]') || !!$('#card-accounts:not([hidden]) .acct-card[data-provider="codex"]');
// the server reads each account at most once a minute, and every answer of an open chat updates it at once
const usageTick = () => { if (document.hidden) return; loadUsage(false); if (codexShown()) loadCodexUsage(false); };
setInterval(usageTick, 20000);
document.addEventListener("visibilitychange", usageTick);

/* ---- messages ---- */
let drawAt = null;  // CON-603: while an older page is drawn: the first line of what is there already
function add(html, cls) {
  const box = $("#messages"); $(".empty", box)?.remove();
  const el = document.createElement("div"); el.className = cls; el.innerHTML = html;
  box.insertBefore(el, drawAt || topOf($(".msg.user.held", box)));  // CON-617: the waiting messages stay at the end
  msgHead(el);
  return el;
}
/* ---- CON-186: the approved design's conversation: a heading (mark, You or Console, the hour) over the first message of each
   turn, the user's words in a framed box, and one "Today" line where a day starts. Copy is only on code (CON-221). ---- */
/** Where a message begins: its heading, when it has one. */
const topOf = (el) => el?._head || el || null;
const msgRole = (el) => el?.matches?.(".msg.user:not(.console-note)") ? "user" : el?.matches?.(".msg.assistant") ? "assistant" : "";
function msgHead(el) {
  const role = msgRole(el); if (!role) return;
  let prev = el.previousElementSibling;
  while (prev && !msgRole(prev) && !prev.matches(".msg.console-note")) prev = prev.previousElementSibling;
  if (msgRole(prev) === role) return;  // the same turn goes on: no new heading
  const time = h("time", {}, hourOf(Date.now() / 1000));
  el._head = h("div", { class: "msg-head " + role, "aria-hidden": "true" },
    h("span", { class: "msg-mark" }, role === "user" ? icon("user", 14) : "C"), h("b", {}, t(role === "user" ? "you" : "consoleName")), time);
  el.before(el._head);
}
const note = (text, bad) => add(esc(text), "note" + (bad ? " bad" : ""));
/** CON-573: use this notice's own reset, even after the chat changes accounts. */
function chatNotice(ev) {
  if (ev.kind === "info") return note("ℹ " + ev.text);
  if (!ev.limit && ev.kind !== "limit") return note("⚠ " + ev.text, true);
  const el = note("", true);
  const when = ev.at ? dayName(ev.at) + " " + hourOf(ev.at) + " · " : "";
  function draw() {
    if (!el.isConnected) return;
    const left = ev.reset * 1000 - Date.now();
    const past = !!ev.reset && left <= 0;
    el.classList.toggle("bad", !past);
    el.replaceChildren(when, past ? t("pastLimit") : "⚠ ");
    if (!past) el.append(h("bdi", {}, ev.text));
    if (left > 0) setTimeout(draw, Math.min(Math.ceil(left), 2 ** 31 - 1));
  }
  draw();
}
function toolDetail(name, input) {
  if (!input) return "";
  if ((name === "Edit" || name === "MultiEdit") && input.old_string !== undefined)
    return `--- ${input.file_path}\n- ${String(input.old_string).split("\n").join("\n- ")}\n+ ${String(input.new_string).split("\n").join("\n+ ")}`;
  if (name === "Write" && input.content !== undefined) return `${input.file_path}\n\n${String(input.content).slice(0, 4000)}`;
  if (name === "Bash") return "$ " + input.command;
  return JSON.stringify(input, null, 2);
}
const ASK = "AskUserQuestion";
/** CON-132: the AskUserQuestion card in words, never raw JSON: each question (header, question, its options). */
const askTool = (input) => `<ol class="ask-list ask-tool">${(input?.questions || []).map((q) => `<li dir="auto">${q.header ? `<span class="ask-head">${esc(q.header)}</span> ` : ""}<span class="ask-question">${esc(q.question)}</span>
  <div class="note" dir="auto">${(q.options || []).map((o) => esc(o.label)).join(" · ")}</div></li>`).join("")}</ol>`;
/** Its result: Claude Code writes `"question"="answer", …`; shown as question and answer, else that it got none. */
function askResult(text, error) {
  const pairs = [...String(text).matchAll(/"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"/g)];
  if (!error && pairs.length) return `<div class="note">✅ ${esc(t("askAnswered"))}</div><ul class="ask-list ask-tool">${pairs.map(([, q, a]) =>
    `<li dir="auto"><span class="ask-question">${esc(q)}</span> <b>${esc(a)}</b></li>`).join("")}</ul>`;
  return `<div class="note">❌ ${esc(t("askCancelled"))}</div>`;
}
function addTool(ev) {
  const ask = ev.name === ASK;
  S.tools[ev.id] = add(`<details class="tool${ask ? " ask" : ""}"${ask ? " open" : ""}><summary><span>${ask ? "❓" : TOOL_ICON[ev.name] || "🔧"}</span><span class="name">${esc(ask ? t("askTool") : ev.name)}</span>
    <span class="sum"${ask ? ' dir="auto"' : ""}>${esc(ev.summary)}</span><span class="st">…</span></summary>${ask ? askTool(ev.input) : `<pre class="in">${esc(toolDetail(ev.name, ev.input))}</pre>`}</details>`, "msg");
  const got = S.results?.[ev.id]; if (got) { delete S.results[ev.id]; addResult(got); }
}
function addResult(ev) {
  const el = S.tools[ev.id]; if (!el) { (S.results ||= {})[ev.id] = ev; return; }  // CON-603: its call is on an older page
  const d = $(".tool", el); d.classList.toggle("err", ev.error);
  $(".st", el).textContent = ev.error ? "✗" : "✓";
  if (d.classList.contains("ask")) d.insertAdjacentHTML("beforeend", `<div class="ask-out">${askResult(ev.text || "", ev.error)}</div>`);
  else if (ev.text) d.insertAdjacentHTML("beforeend", `<pre class="out">${esc(ev.text)}</pre>`);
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
/** CON-132: Claude's AskUserQuestion: a card in the chat, and the form in a dialog.modal (opened at once). */
function addQuestion(ev) {
  if (S.perms[ev.id]) return;
  const qs = ev.questions || [];
  const el = add("", "perm ask");
  el.append(h("div", { class: "q", dir: "auto" }, "❓ " + t(qs.length > 1 ? "askTitleMany" : "askTitle")),
    h("ul", { class: "ask-list" }, ...qs.map((q) => h("li", { dir: "auto" }, q.question))),
    h("div", { class: "actions" }, button({ class: "primary open-ask", onclick: () => questionForm(ev) }, t("askAnswer"))));
  S.perms[ev.id] = el;
  if (navigator.vibrate) navigator.vibrate(80);
  if (!document.querySelector("dialog[open]")) questionForm(ev);
}
const OTHER = "\u0000other";
/** The form: per question its header, the question, its options (one or many) with their descriptions, and Other with its
 * own text. Send is on only when every question has an answer; Cancel tells Claude there is no answer; Esc keeps it. */
function questionForm(ev, opts = {}) {
  if (!opts.demo && (!S.perms[ev.id] || S.perms[ev.id].classList.contains("done") || $(`dialog.ask-sheet[data-id="${CSS.escape(ev.id)}"]`))) return;
  const qs = ev.questions || [];
  const blocks = qs.map((q, i) => {
    const name = `ask-${i}`, type = q.multiSelect ? "checkbox" : "radio";
    const option = (o) => h("label", { class: "ask-option" }, h("input", { type, name, value: o.label }),
      h("span", { class: "ask-text" }, h("span", { class: "ask-label", dir: "auto" }, o.label), o.description ? h("small", { class: "note", dir: "auto" }, o.description) : null));
    const otherPick = h("input", { type, name, value: OTHER, "aria-label": t("askOther") });
    const otherText = h("input", { type: "text", class: "ask-other-text", dir: "auto", placeholder: t("askOtherHint"), "aria-label": t("askOtherHint"), maxlength: 2000,
      oninput: () => { if (otherText.value.trim()) otherPick.checked = true; check(); } });
    return h("fieldset", { class: "ask-q", "data-q": q.question },
      h("legend", {}, q.header ? h("span", { class: "ask-head", dir: "auto" }, q.header) : null, h("span", { class: "ask-question", dir: "auto" }, q.question)),
      q.multiSelect ? h("small", { class: "note" }, t("askMany")) : null,
      ...(q.options || []).map(option),
      h("label", { class: "ask-option other" }, otherPick, h("span", { class: "ask-text" }, h("span", { class: "ask-label" }, t("askOther")), otherText)));
  });
  const answerOf = (f) => {
    const picked = [...f.querySelectorAll("input:checked")].map((x) => x.value === OTHER ? $(".ask-other-text", f).value.trim() : x.value);
    return picked.filter(Boolean).join(", ");
  };
  const sendBtn = button({ type: "submit", value: "send", class: "primary", disabled: true }, t("askSend"));
  const check = () => { sendBtn.disabled = !blocks.every((f) => answerOf(f)); };
  const d = h("dialog", { class: "modal ask-sheet", "data-id": ev.id, "aria-label": t("askTitle") },
    h("form", { method: "dialog", onchange: check },
      h("h2", { class: "card-title", dir: "auto" }, t(qs.length > 1 ? "askTitleMany" : "askTitle")), ...blocks,
      h("div", { class: "actions" }, button({ type: "submit", value: "skip", formnovalidate: true }, t("cancel")), sendBtn)));
  d.addEventListener("close", () => {
    const v = d.returnValue; d.remove();
    if (opts.demo) return;
    if (v === "send") send({ t: "answer", id: ev.id, answers: Object.fromEntries(blocks.map((f) => [f.dataset.q, answerOf(f)])) });
    else if (v === "skip") send({ t: "answer", id: ev.id, cancel: true });
  });
  document.body.append(d); d.showModal();
  return d;
}
function questionDone(ev) {
  const el = S.perms[ev.id]; if (!el) return;
  el.classList.add("done");
  $(`dialog.ask-sheet[data-id="${CSS.escape(ev.id)}"]`)?.close();
  const said = ev.cancelled ? [h("div", { class: "note" }, "❌ " + t("askCancelled"))]
    : [h("div", { class: "note" }, "✅ " + t("askAnswered")), h("ul", { class: "ask-list" }, ...Object.entries(ev.answers || {}).map(([q, a]) =>
      h("li", { dir: "auto" }, h("span", { class: "ask-question" }, q), " ", h("b", {}, a))))];
  $(".actions", el)?.remove(); $(".ask-list", el)?.remove();
  el.append(...said);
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
  S.stream.innerHTML = md(S.apiChat ? S.stream.dataset.raw : unmark(S.stream.dataset.raw));
}
/** CON-99: the compact's line (CON-221: the prototype's line database icon, never a button-like glyph): "Compacting the chat…" while it works, then the tokens before and after, in place. */
function compactLine(ev) {
  if (ev.why === "clear") return;  // CON-272: the clear has its own line
  const how = ev.why ? t("why_" + ev.why) : t("how_" + (ev.trigger === "auto" ? "auto" : "manual"));
  if (ev.state === "start") { S.compactEl ||= add("", "note compact"); S.compactEl.replaceChildren(icon("database", 13), " " + t("compacting")); return; }
  const el = S.compactEl || add("", "note compact"); S.compactEl = null;
  if (ev.state === "failed") { el.className = "note compact bad"; el.replaceChildren("⚠ " + t("compactFailed")); return; }
  el.replaceChildren(icon("database", 13), " " + t("compacted") + " ", h("bdi", { dir: "ltr" }, `${tokens(ev.pre || 0)} → ${tokens(ev.post || 0)}`), ` ${t("compactTokens")} (${how})`);
}
/** CON-605: the events missed while the line was away follow its hello; they are drawn in one step when the last one is here. */
function onEvent(ev) {
  if (S.missed && ev.t !== "hello") {
    S.missed.list.push(ev);
    if (--S.missed.left <= 0) takeMissed();
    return;
  }
  takeEvent(ev);
}
function takeMissed() {
  const list = S.missed?.list; if (!list) return;
  S.missed = null;
  chatScroll.missed(() => list.forEach(takeEvent));
}
/** The open chat has an id now, or a newer one (CON-137: it was carried on): the page keeps this one from here on. */
function newId(id) {
  if (id === S.sid) return;
  const old = unsentKey(S);
  Object.assign(S, { sid: id, movedFrom: null });
  store.set("last", { id, cwd: S.cwd, title: S.title });
  keepWaiting(old, id);
  loadThreads();
  if (S.project) readMains();  // CON-200: the PC may have made it the project's main session
}
/** What waits for a chat's old id, or for the name of a new chat (messages on their way, the text of its box), waits for its new one. */
function keepWaiting(old, id) {
  for (const p of [...S.out, S.held]) if (p?.key === old) p.key = id;
  saveOut((list) => list.map((p) => p.key === old ? { ...p, key: id } : p));
  if (store.get("home.chat") === old) store.set("home.chat", id);  // CON-191
}
function takeEvent(ev) {
  if (ev.n && ev.n <= S.lastSeq) return;
  if (ev.n) S.lastSeq = ev.n;
  switch (ev.t) {
    case "hello":
      if (S.fresh) S.lastSeq = ev.last; else if (ev.run !== S.run) S.lastSeq = 0;
      S.run = ev.run; S.fresh = false;
      S.missed = null;
      if ((S.behind || ev.lost > S.lastSeq) && (S.sid || S.movedFrom)) { reloadChat(); return; }  // CON-77: the backlog dropped events this page had not seen; CON-625
      if (ev.back && ev.last > S.lastSeq) S.missed = { left: ev.back, list: [] };
      break;
    case "activity": if (!S.thinking) { S.thinking = true; chatBar(); } break;
    case "state": {
      apiChatState(ev);
      const listed = S.apiChat && (S.sessions || []).find(s => s.id === ev.sid);
      if (listed && (listed.api_open !== S.apiOpen || listed.api_status !== S.apiStatus)) {
        Object.assign(listed, { api_open: S.apiOpen, api_status: S.apiStatus });
        if (listOn("sessions")) renderSessions();
      }
      S.busy = ev.busy;
      if (ev.busy) chatScroll.turnStart(); else if (!ev.n) chatScroll.turnEnd();  // CON-441: a numbered "not busy" also comes while Claude starts for this answer
      if (!ev.busy) S.thinking = false; S.cwd = ev.cwd || S.cwd; S.project = ev.project || S.project; if (ev.sid) newId(ev.sid);
      if (ev.model) S.liveModel = ev.model;  // CON-75: the chat's own setup; the app's stored default stays as it is
      if ("real_model" in ev) S.realModel = ev.real_model || null;  // CON-133: the model Claude says it runs
      if (ev.effort) S.liveEffort = ev.effort;
      if (ev.engine && (ev.engine !== S.engine || ev.model !== S.model || ev.effort !== S.effort || (ev.mode && ev.mode !== S.mode))) {
        S.engine = ev.engine; if (ev.mode) S.mode = ev.mode; renderPicks(); }
      if (ev.codex_account) S.codexAccount = ev.codex_account;
      if ("clearing" in ev) {  // CON-272, CON-273: also after a reload while it runs
        S.clearing = !!ev.clearing;
        if (S.clearing && !S.clearEl) clearEvent({ state: "start" });
      }
      if ("limited" in ev) { S.limited = !!ev.limited; S.limitedUntil = ev.limited_until || null; limitTimer(); }  // CON-98
      if (ev.account && ev.account !== S.account) { const said = switchAnswered(ev); S.account = ev.account; usageRing(); if (S.sid && !said) toast(t("acctSwitched", { name: acctLabel(ev.account) })); }
      else switchAnswered(ev);
      chatBar(); break; }
    case "init": if (ev.sid) newId(ev.sid); break;
    case "user": { const seen = ev.qid && $$(".msg.user").find((x) => x.dataset.qid === ev.qid);
      if (seen && ev.queued) { markHeld(seen, ev.qid, ev.why); break; }  // CON-277: a held message, seen already; CON-617: why it waits now
      if (seen && !seen._out) break;
      seen?._head?.remove(); seen?.remove();  // CON-113: on its way until now: the console's own one in its place
      const el = addUser(ev.text, ev.images, ev.from, ev.files); if (ev.qid) el.dataset.qid = ev.qid;
      if (ev.queued) { markHeld(el, ev.qid, ev.why); $("#messages").insertBefore(el, topOf($$("#messages .msg.user.held").find((x) => x._out))); } else stamp(el, ev.at);
      if (ev.from === "console") threadRefs(reportedTitles(ev.text), true, el, "");  // CON-148: the thread's result
      if (!ev.queued) chatScroll.turnStart();
      if (ev.from !== "console" && !seen) chatScroll.toEnd();  // CON-441: the owner's own message; a thread's report moves nothing
      break; }
    case "ack": acked(ev); break;  // CON-113
    case "unqueued": heldDone(ev); break;  // CON-277
    case "prs": S.prs = ev.list || []; chatBar(); break;  // CON-93
    case "delta": streamText(ev); break;
    case "assistant": { const handed = S.apiChat ? [] : (ev.threads || []).map(String);
      if (!ev.text && !ev.files?.length) { S.stream?._head?.remove(); S.stream?.remove(); S.stream = null; }  // CON-143: an answer that only handed tasks
      const el = !ev.text && !ev.files?.length ? null : S.stream || add("", "msg assistant");
      if (el) { el.innerHTML = md(ev.text || ""); el._raw = ev.text || ""; S.stream = null; stamp(el, ev.at); drawReactions(el); if (ev.files?.length) el.append(fileBlock(ev.files)); }  // CON-77: in place; CON-382: its files under it
      if (!S.apiChat) aiReact(quickReaction(ev.react), el);  // CON-286
      if (handed.length) threadRefs(handed, false, el, ev.text);  // CON-148: its threads under it (their states come as thread events)
      break; }
    case "ended": S.closing = true;
      toast(t(ev.by === "Claude" ? (ev.archived ? "archivedByClaude" : "endedByClaude") : ev.archived ? "archivedDone" : "sessionEnded"));
      goHome("sessions"); break;
    case "tool": S.thinking = false; if (S.stream) { S.stream.innerHTML = md(unmark(S.stream.dataset.raw || "")); S.stream = null; } addTool(ev); todoEvent(ev); break;
    case "result": addResult(ev); break;
    case "ctx": S.ctx = { used: ev.used, max: ev.max }; chatBar(); break;
    case "compact": compactLine(ev); break;  // CON-99
    case "clear": clearEvent(ev); break;  // CON-272
    case "title": S.title = ev.title; if (S.sid) store.set("last", { id: S.sid, cwd: S.cwd, title: S.title }); chatBar(); toast(t("renamed"), "ok"); break;  // CON-136
    case "notice": chatNotice(ev); break;
    case "carried": S.movedFrom = S.sid || ev.from; S.sid = null; S.account = ev.account; S.ctx = null; usageRing(); chatBar();  // CON-101: a new session; its id comes with init
      note("↪ " + t("carried", { name: movedName(ev), n: L.num(ev.chars) })); break;
    case "moved": note(movedText(ev)); break;  // CON-420: the main session's own move; its state follows
    case "permission": addPerm(ev); break;
    case "permission_done": permDone(ev); break;
    case "question": addQuestion(ev); break;  // CON-132
    case "question_done": questionDone(ev); break;
    case "remember": addRemember(ev); break;
    case "thread": threadEvent(ev); break;  // CON-123
    case "capacity": S.capacity = ev.capacity || null; drawThreads(); break;  // CON-566
    case "remember_done": rememberDone(ev); break;
    case "policy_denied": add(`🚫 ${esc(t("policyDenied", { tool: ev.tool }))}: <span dir="ltr">${esc(ev.why)}</span>`, "note bad"); break;
    case "done": chatScroll.turnEnd(); S.busy = false; S.thinking = false; S.stream = null; chatBar();
      if (!ev.error) { spend(ev); if (!$("#ctx-pop").hidden) fillCtx(); }
      if (!(ev.error && ev.shown)) add(ev.error ? `⚠ ${esc(ev.subtype)} ${esc(ev.text || "")}` : doneLine(ev), "note" + (ev.error ? " bad" : ""));  // CON-114; CON-280: a failure shown once
      loadUsage(false); break;
    case "rate": loadUsage(false); if (S.rateShown === ev.type) break; S.rateShown = ev.type;
      note(`⏳ ${t("rateLimit", { type: ev.type, n: L.num(Math.round((ev.used || 0) * 100)) })}`); break;
    case "exit": chatScroll.turnEnd(); S.busy = false; chatBar(); if (ev.code) add(`${esc(t("exited", { code: ev.code }))}<pre dir="ltr">${esc(ev.stderr || "")}</pre>`, "note bad"); break;
    case "closed": note(t("closedHere")); S.closing = true;
      if (["idle", "server stopped"].includes(ev.why)) { if (nextOut()) goOut(); } else noWay();  // CON-61: a message on its way opens it again
      break;
    case "error": if (ev.fatal) { S.closing = true; S.why = ev.text; S.ws?.close(); noWay(); }
      if (ev.unsent) { S.unsent = ev.text; if (!inChat()) toast(ev.text, "error"); break; }  // CON-113: a message was refused; its ack follows
      if (ev.locked && S.sid) lockBox(ev); else note("⚠ " + ev.text, true); break;
  }
}
/** CON-200: the projects' main sessions as the PC has them now (a project's chat just got its id, or a new one). */
async function readMains() {
  try { const st = await api("/api/state"); if (S.st) S.st.project_mains = st.project_mains || {}; chatBar(); } catch { /* the next start reads them */ }
}
function send(m) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); else (S.outbox ||= []).push(m); }
function flush() { const q = S.outbox || []; S.outbox = []; q.forEach(send); }
// CON-61: only check on wake. A stream can still look open after a phone changed networks.
const sendWait = () => S.st.send_wait * 1000;
const nextWait = (ms) => Math.min(ms * 2, (S.st.send_retry_max ?? uploadCfg().backoff_max) * 1000);
function reconnectChat() {
  const old = S.ws; S.ws = null; old?.close();
  connectChat(chatQuery(), false);
}
function wakeChat() {
  if (!S.cwd || S.closing || S.loading || document.hidden || loggedOff()) return;
  const w = S.ws;
  if (w?.probe || w?.readyState === 0) return;
  const p = nextOut();
  if (p) { p.wait = 0; reconnectChat(); return; }  // it goes as the fresh stream opens
  if (!w) { connectChat(chatQuery(), false); return; }
  w.send(JSON.stringify({ t: "ping" }));
  w.probe = setTimeout(() => {
    if (w === S.ws && !S.closing && !loggedOff()) reconnectChat();
  }, sendWait());
}
addEventListener("online", wakeChat);
addEventListener("pageshow", wakeChat);
document.addEventListener("visibilitychange", wakeChat);

function connectChat(q, fresh, delay = sendWait()) {
  S.fresh = fresh; S.closing = false;
  const w = socket("/ws/chat", q); S.ws = w;
  const opening = setTimeout(() => { if (w === S.ws && !w.readyState) w.close(); }, delay);
  w.onmessage = (e) => {
    if (S.ws !== w) return;
    const ev = JSON.parse(e.data);
    if (ev.t === "pong") { clearTimeout(w.probe); w.probe = null; return; }
    onEvent(ev);
  };
  w.onopen = () => {
    if (S.ws !== w) return;
    clearTimeout(opening); delay = sendWait();
    S.why = ""; chatBar(); flush(); deliver(); retryNow();
  };
  w.onclose = () => {
    clearTimeout(opening); clearTimeout(w.probe);
    if (S.ws !== w) return;
    takeMissed();
    S.ws = null; lineBroke = Date.now(); chatBar();
    const mine = opens;
    if (!S.closing) setTimeout(() => {
      if (mine === opens && !S.ws && S.cwd && !S.closing && !loggedOff()) connectChat(chatQuery(), false, nextWait(delay));
    }, delay);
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
  const from = S.sid; S.sid = null; S.newChat = uploadId(); S.why = ""; S.title = "🍴 " + (S.title || "");
  note(t("forked"));
  connectChat(chatQuery({ sid: from, fork: "1" }), true);
  chatBar();
}

/* ---- CON-191: the home of the Chat tab is a new general chat, empty as the approved design: the day, the chat icon,
   "A little room to think" and one line; the chats themselves are in the list ---- */
function renderHome() {
  emptyChat();
  chatBar();
  if (!S.cwd) $("#input").placeholder = t("askAnything");
}
/** CON-191: the empty state stands in for the conversation until a new general chat has its first message. */
function emptyChat() {
  const none = !$("#messages").childElementCount;
  // CON-217: a thread with no message yet, and a project's new main chat, show their own empty state too
  const thread = !!S.cwd && !!S.mainSid && !S.loading && none, parent = !!S.cwd && !S.sid && !!S.project && !S.mainSid && none;
  const empty = !S.cwd || thread || parent || (!S.sid && !S.project && !S.mainSid && none);
  $("#home").hidden = !empty; $("#messages").hidden = empty;
  if (!empty) return;
  const me = thread ? (S.threads || []).find((x) => x.sid === S.sid) : null;
  $("#home .chat-empty h1").textContent = thread ? S.title || me?.title || "" : parent ? t("parentHome", { name: S.project }) : t("roomToThink");
  $("#home .chat-empty h1").dir = thread || parent ? "auto" : "";
  $("#home .chat-empty .note").textContent = t(thread ? "threadHint" : parent ? "parentHint" : "generalHint");
  drawWelcome(thread);  // CON-453
}
new MutationObserver(emptyChat).observe($("#messages"), { childList: true });
/** Leave the session for the Claude tab's home, or (ended/archived) for the Sessions tab. */
function goHome(view) {
  if (PANE) { leavePane(); return; }  // CON-153: a thread's pane closes, it never shows a home
  Speech.drop();  // CON-547
  closePane(); leaveHeld();
  S.limited = false; clearTimeout(S.limitTimer);
  stopSwitch(); opens++;
  if (S.ws) { S.closing = true; const old = S.ws; S.ws = null; old.close(); }
  Object.assign(S, { threads: [], seen: new Set(), mainSid: null, mainTitle: "", realModel: null, liveModel: null, liveEffort: null, chatCloud: null, engine: prefs.get("engine", "claude"), mode: prefs.get("mode", "auto"), sid: null, movedFrom: null, newChat: null, cwd: null, project: null, title: "", ...emptyList(), prs: [], clearing: false, busy: false, why: "", ctx: null, reactions: {}, account: S.st?.default_account || "pc", codexAccount: S.st?.default_codex_account || "pc" });
  apiChatState({ api: false });
  $("#messages").innerHTML = ""; chatScroll.reset(); store.set("last", null);
  renderPicks(); show(view === "sessions" ? "sessions" : "chat");
  resumeHeld();
}
$("#btn-home").onclick = () => goHome();
/** CON-77: open the session again from its transcript (the page missed events the backlog no longer has). */
const reloadChat = () => openSession({ id: S.sid || S.movedFrom, cwd: S.cwd, project: S.project, title: S.title, account: S.account, engine: S.engine, api: S.apiChat, api_name: S.apiName, api_open: S.apiOpen, api_status: S.apiStatus }, chatScroll.save());
let opens = 0;  // CON-604: only the newest opening draws
/** What belongs to the list as it is drawn now. older: the cursor of the page before it. behind: kept messages, not read again yet (CON-625). */
const emptyList = () => ({ tools: {}, results: {}, loose: [], perms: {}, stream: null, compactEl: null, clearEl: null, lastAt: 0, spent: null, seen: new Set(), older: null, olderLine: null, olderBad: false, missed: null, loading: false, behind: false });
/* ---- CON-624: the main chat's list while one of its threads is open in its place: one list, only in this page's memory. ---- */
function keepMain(thread) {
  const box = $("#messages");
  const sid = S.sid || S.movedFrom;
  if (!sid || S.mainSid || !box.childElementCount || !(S.threads || []).some((th) => th.sid === thread)) return;
  const nodes = new DocumentFragment(), list = {};
  nodes.append(...box.childNodes);
  for (const k of [...Object.keys(emptyList()), "reactions", "histSid", "lastSeq", "run"]) list[k] = S[k];
  S.mainList = { sid, nodes, list, threads: S.threads, busy: S.busy };
}
/** The kept list of this chat is on the page again, at once. */
function takeMain(sid) {
  const m = S.mainList; if (!m || m.sid !== sid) return null;
  S.mainList = null;
  Object.assign(S, m.list, { threads: m.threads, behind: true });
  $("#messages").replaceChildren(m.nodes);
  return m;
}
/** Items of the history, first to last: at the end of the list, or above it (drawAt). */
function drawItems(items) {
  for (const it of items) {
    if (it.kind === "user") {
      const report = !S.apiChat && String(it.text || "").startsWith("[Console thread]");  // a console message (CON-94), not the owner's
      const el = addUser(it.text, it.images, report ? "console" : undefined, it.files); stamp(el, it.at);
      if (it.qid) el.dataset.qid = it.qid;  // CON-317: its own event may still come
      if (report) threadRefs(reportedTitles(it.text), true, el, "");
    }
    else if (it.kind === "assistant") {  // CON-148: the cards come back under the same answer
      const text = S.apiChat ? it.text : unmark(it.text), el = text || it.files?.length ? add(md(text), "msg assistant") : null;
      if (el) el._raw = text;
      if (el && it.files?.length) el.append(fileBlock(it.files));  // CON-382
      stamp(el, it.at);
      if (el?.isConnected) drawReactions(el);  // CON-285
      if (!S.apiChat) {
        const emoji = reactionIn(it.text), before = el?.isConnected ? el : drawAt;
        if (emoji && !aiReact(emoji, before)) S.loose.push({ emoji, before });  // CON-286
        threadRefs(handedTitles(it.text), false, el, text);
      }
    }
    else if (it.kind === "files") { const el = add("", "msg assistant"); el.append(fileBlock(it.files)); stamp(el, it.at); }  // CON-382: a thread's file
    else if (it.kind === "tool") addTool(it);
    else if (it.kind === "result") addResult(it);
    else if (it.kind === "compact") compactLine({ ...it, state: "done" });  // CON-99
    else if (it.kind === "done") { spend(it); add(doneLine(it), "note turn-line"); }  // CON-130: the same line as a live turn
    else if (it.kind === "carried") note("↪ " + t("carriedTo", { name: movedName(it) }));  // CON-101
    else if (it.kind === "moved") note(movedText(it));  // CON-420
    else if (it.kind === "notice") chatNotice(it);
    else if (it.kind === "summary") addSummary(it);  // CON-274
  }
}
const historyPage = (sid, more) => api("/api/history?" + new URLSearchParams({ sid, ...more }));
/* ---- CON-603: the messages before the list: the next older page comes by itself near the top (chatScroll says when) and goes in
   above; one quiet line on top while there is more. ---- */
function setOlder(cursor) {
  S.older = cursor || null;
  if (!S.older) { S.olderLine?.remove(); S.olderLine = null; return; }
  if (!S.olderLine) $("#messages").prepend(S.olderLine = h("div", { class: "note older" }));
  S.olderLine.replaceChildren(t("olderLoading"));
}
async function loadOlder(again) {
  if (!S.older || S.loading || S.olderBusy === opens || (S.olderBad && !again)) return;
  const mine = S.olderBusy = opens, here = () => mine === opens;
  S.olderBad = false; S.olderLine.replaceChildren(t("olderLoading"));
  try {
    const page = await historyPage(S.histSid, { before: S.older });
    await chatScroll.still(here);
    if (!here()) return;
    S.olderBusy = null;
    drawOlder(page);
  } catch (e) {
    if (!here()) return;
    S.olderBusy = null;
    if (e.code === "changed") { reloadChat(); return; }
    S.olderBad = true; S.olderLine.replaceChildren(t("olderFailed"), button({ class: "small", onclick: () => loadOlder(true) }, t("tryAgain")));
  }
}
chatScroll.onTop = () => loadOlder();
function drawOlder(page) {
  chatScroll.above(() => {
    const { lastAt, compactEl } = S, next = S.olderLine.nextElementSibling;
    Object.assign(S, { lastAt: 0, compactEl: null });
    drawAt = next;
    try { drawItems(page.items); } finally { drawAt = null; }
    if (next) joinPages(next, S.lastAt);
    Object.assign(S, { lastAt: Math.max(lastAt, S.lastAt), compactEl });
    setOlder(page.older);
    S.loose = S.loose.filter(({ emoji, before }) => !aiReact(emoji, before));
    redrawRefs(); fillRefs();
  });
}
/** Where two pages meet: a day that goes on has no second line, and a turn that goes on no second heading. */
function joinPages(first, lastAt) {
  const after = (is) => { let el = first; while (el && !is(el)) el = el.nextElementSibling; return el; };
  const said = after((el) => el.dataset.at), sep = said && (said._head || said).previousElementSibling;
  if (lastAt && sep?.matches(".time-sep") && dayOf(+said.dataset.at) === dayOf(lastAt)) sep.remove();
  const turn = after(msgRole); if (!turn?._head) return;
  turn._head.remove(); turn._head = null; msgHead(turn);
  if (turn._head && turn.dataset.at) turn._head.querySelector("time").textContent = hourOf(+turn.dataset.at);
}
/** place: where the reader was (CON-441), when the same chat is drawn again. The list stays until the new one is here (CON-604). */
async function openSession(s, place) {
  const mine = ++opens; let kept = !!s.id && s.id === S.sid && !!$("#messages").childElementCount, main = null;
  closeSessionPanels(); leaveHeld();
  if (s.id !== S.sid) { closePane(); Speech.drop(); }  // CON-153: another chat; the same one again (CON-77) keeps its pane
  S.limited = false; clearTimeout(S.limitTimer);
  stopSwitch();
  loadOut();
  // CON-493: each new chat has its own name; CON-317: one that has no id yet, and a message still on its way, opens again
  S.newChat = s.id ? null : s.newChat || waitingChat(s.cwd) || uploadId();
  if (S.ws) { const old = S.ws; S.ws = null; old.close(); }
  closeTerm();
  // CON-353: only an unsent draft carries its pick into a new session.
  const draft = !s.id && !S.cwd;
  if (!s.id && !draft) S.engine = prefs.get("engine", "claude");
  if (!kept) {
    keepMain(s.id);
    Object.assign(S, { threads: [], mainSid: null, mainTitle: "", lastSeq: 0, ...emptyList() });
    main = takeMain(s.id); kept = !!main;
  }
  Object.assign(S, { realModel: null, missed: null, liveModel: draft ? S.liveModel : null, liveEffort: draft ? S.liveEffort : null, chatCloud: draft ? S.chatCloud : null, sid: s.id, movedFrom: null, cwd: s.cwd, project: s.project || null, title: s.title, prs: s.prs || [], clearing: false, busy: false, ctx: null, ...(kept ? {} : { reactions: {} }),
    account: s.id ? s.account || S.st?.default_account || "pc" : S.account,  // CON-32: a session reopens on its own account
    engine: s.id ? s.engine || "claude" : S.engine });  // CON-97: and on its own engine, never the last chat's
  S.apiName = "";
  apiChatState({ api: false, ...s });
  if (!kept) $("#messages").replaceChildren();
  if (!place) chatScroll.reset();
  if (main?.busy) chatScroll.turnStart();  // CON-441: its answer runs, or its end comes with the state
  S.reply = null; drawReply();  // CON-155: a reply belongs to its own chat
  show("chat");
  renderPicks();
  if (s.id) {
    S.loading = true;  // CON-217: no empty state while the history comes
    try {
      const hist = await historyPage(s.id, { sent: unanswered() });
      const id = hist.session?.id || s.id;  // CON-137: the chat may have moved while this page was away
      // CON-604: the place held is on an older page: that one too, before anything changes
      for (;;) {
        if (S.behind && mine === opens) {  // CON-625: the reader may be anywhere by now
          await chatScroll.still(() => mine === opens && S.view === "chat");
          if (mine === opens) place = S.view === "chat" ? chatScroll.save(true) : null;
        }
        if (!(place?.at && hist.older && mine === opens && !(Math.min(...hist.items.map((it) => it.at || Infinity)) < place.at))) break;
        const page = await historyPage(id, { before: hist.older });
        Object.assign(hist, { items: [...page.items, ...hist.items], older: page.older });
      }
      if (mine !== opens) return;
      if (id !== s.id) {
        keepWaiting(s.id, id);
        S.sid = id;
        s = { ...s, id };
        if (s.project) readMains();
      }
      if (hist.session) apiChatState(hist.session);
      $("#messages").replaceChildren();
      // CON-77: a running session: follow from the event the transcript ends at, so nothing between the two is lost
      Object.assign(S, emptyList(), { reactions: hist.reactions || {}, histSid: s.id, lastSeq: hist.seq || 0, ...(hist.seq != null ? { run: hist.run } : {}) });  // CON-285
      S.older = hist.older || null;  // the thread cards ask for it
      drawItems(hist.items);
      setOlder(hist.older);
      for (const p of S.out.filter((x) => hist.taken?.includes(x.id))) dropOut(p);  // CON-317, CON-492: they arrived
      drawOut();
      if (place) chatScroll.restore(place); else chatScroll.toEnd();  // CON-191: no "Session continues" line, as the approved design (m235 C8)
    } catch (e) {
      if (mine !== opens) return;
      S.loading = false;
      if (S.behind && e.status === 403) {  // CON-624: this chat is not for this page any more
        kept = false; $("#messages").replaceChildren(); Object.assign(S, emptyList(), { lastSeq: 0 });
      }
      if (kept) {  // what is there stays, and the line's next hello asks again
        toast(e.message, "error"); chatBar(); drawThreads(); resumeHeld();
        setTimeout(() => { if (mine === opens && !S.ws) connectChat(chatQuery(), false); }, 1500);
        return;
      }
      note("⚠ " + e.message, true); drawOut();
    }
  } else { drawOut(); chatScroll.toEnd(); }
  store.set("last", { id: s.id, cwd: s.cwd, title: s.title });
  if (s.id && !S.apiChat && !s.project && !s.thread_of) store.set("home.chat", s.id);  // CON-191: the Chat tab opens it again
  connectChat(chatQuery({ sid: s.id || "", cwd: s.cwd }), !S.lastSeq);
  chatBar(); drawThreads(); resumeHeld();
  if (s.id && !S.apiChat) loadThreads();  // CON-123: its threads' cards after the conversation, or the way back to its main session
}

/* ---- the message box and attachments ---- */
const input = $("#input");
/* CON-593: a message box of the page: the chat's, and a task's (tasks.js). The files, the parts, and what follows a change of
   the files; the box, its uploads and its dictation work one way in both. */
const chatBox = { input, attach: $("#attach"), say: $("#attach-say"), get files() { return S.files; }, set files(v) { S.files = v; },
  closed: () => !!S.apiChat, held: () => !!S.held?.here, changed: () => goHeld(), release: () => endHold() };
const boxes = [chatBox];
/* CON-49: the box grows with its text up to 40% of what is visible, and only 25% while the phone keyboard is open (iOS keeps
   innerHeight full under the keyboard, so a long text pushed the box under it).
   CON-293: with the keyboard open it also never takes more than the room really left above it (the header, a photo tile,
   the reply bar and the tools stay), at least one line; past that it scrolls inside, and the caret's line stays in sight. */
input.oninput = () => growBox(input);
function growBox(input) {
  const kb = document.body.classList.contains("kb"), seen = window.visualViewport?.height || innerHeight;
  input.style.minHeight = "";
  let cap = Math.round(seen * (kb ? 0.25 : 0.4));
  const view = input.closest(".view"), zone = input.closest(".composer-zone");
  const log = zone && [...zone.parentElement.querySelectorAll(":scope > .scroll")].find((el) => el.getClientRects().length);
  if (kb && view && log) {  // the chat (or home) may shrink to nothing; the rest of the message area keeps its size
    const cs = getComputedStyle(input), line = parseFloat(cs.lineHeight) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const ls = getComputedStyle(log), logMin = parseFloat(ls.paddingTop) + parseFloat(ls.paddingBottom);  // a log never shrinks past its padding
    const room = view.getBoundingClientRect().bottom - log.getBoundingClientRect().top - logMin - (zone.offsetHeight - input.offsetHeight);
    cap = Math.max(Math.ceil(line), Math.min(cap, Math.floor(room)));
    if (cap < parseFloat(cs.minHeight)) input.style.minHeight = cap + "px";
  }
  // CON-445: keep the composer's space while measuring. Otherwise the temporary one-line box
  // enlarges #messages and the browser clamps its scrollTop, even when the final height is unchanged.
  zone.style.height = getComputedStyle(zone).height;
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, cap) + "px";
  zone.style.height = "";
  caretInSight(input);
}
/** CON-293: scroll the box so the caret's line is inside it (setting the height above resets the box's scroll). */
function caretInSight(input) {
  const end = input.selectionEnd ?? input.value.length;
  if (input.scrollHeight <= input.clientHeight + 1) return;
  if (end >= input.value.length) { input.scrollTop = input.scrollHeight; return; }
  const cs = getComputedStyle(input), mark = h("span", {}, "\u200b"), copy = boxCopy(input, input.value.slice(0, end), mark);
  const y = mark.offsetTop + parseFloat(cs.paddingTop), lineH = parseFloat(cs.lineHeight) || mark.offsetHeight; copy.remove();
  const bottom = y + lineH + parseFloat(cs.paddingBottom);
  if (y - parseFloat(cs.paddingTop) < input.scrollTop) input.scrollTop = y - parseFloat(cs.paddingTop);
  else if (bottom > input.scrollTop + input.clientHeight) input.scrollTop = bottom - input.clientHeight;
}
/** A hidden copy of a message box's text area to measure in; the caller removes it. */
function boxCopy(input, ...parts) {
  const cs = getComputedStyle(input), copy = h("div", {}, ...parts);
  for (const k of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "wordSpacing", "tabSize", "direction"]) copy.style[k] = cs[k];
  const pad = parseFloat(cs.paddingInlineStart) + parseFloat(cs.paddingInlineEnd);
  Object.assign(copy.style, { position: "absolute", visibility: "hidden", insetBlockStart: "0", insetInlineStart: "0", inlineSize: input.clientWidth - pad + "px",
    whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  document.body.append(copy); return copy;
}
/* CON-606: dir="auto" follows the first strong letter, while unicode-bidi: plaintext gives each paragraph its own direction.
   When they disagree WebKit places a tap beyond the paragraph's end at its start. Match the paragraph for native hit testing
   only. Leaving the override in place after the tap changes how WebKit paints wrapped text. */
function lineDirection(input, y) {
  const lines = input.value.split("\n").map((text) => h("div", { dir: "auto" }, text || "\u200b"));
  lines.forEach((line) => { line.style.fontFamily = "inherit"; });
  const copy = boxCopy(input, ...lines), at = y - input.getBoundingClientRect().top + input.scrollTop - parseFloat(getComputedStyle(input).paddingTop);
  const line = lines.find((el) => el.offsetTop + el.offsetHeight > at) || lines.at(-1);
  input.style.direction = line.textContent === "\u200b" ? "" : getComputedStyle(line).direction;
  copy.remove();
}
if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent)) {
  const restore = () => { input.style.direction = ""; };
  for (const kind of ["pointerdown", "pointermove"]) input.addEventListener(kind, (e) => {
    if (e.buttons && input.value.includes("\n")) lineDirection(input, e.clientY);
  });
  // A touch's pointerup precedes the synthetic mouse press that places the caret. Wait for the click in that case.
  window.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") restore(); });
  for (const kind of ["click", "pointercancel", "blur", "input"]) input.addEventListener(kind, restore);
}
const enterSends = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } };
input.onkeydown = enterSends;
/** One file of the message box, until it is sent or removed: a photo as a square tile with itself at once (CON-54), any
 * other as its icon and name (CON-384); its percent while it goes up. A refused one stays, marked (CON-304). */
function fileTile(f, box = chatBox) {
  const drop = iconButton("x", t("remove"), () => dropFile(f, box), "tiny"), refused = f.failed ? " refused" : "";
  const pct = f.busy ? h("span", { class: "pct", "aria-live": "polite" }, pctText(f.pct)) : null;
  if (f.thumb || f.image)
    return f.el = h("span", { class: "tile" + (f.busy ? " busy" : "") + refused },
      f.busy || f.failed ? h("img", { src: f.thumb, alt: f.name }) : photo(f.thumb || f.image, f.name, f.image), pct, drop);
  return f.el = h("span", { class: "chip file-chip" + refused, dir: "ltr", title: f.name },
    pct || fileIcon({ name: f.name, kind: f.kind }, 16), h("span", { class: "file-name" }, f.name), drop);
}
/** CON-304: a refused file's own line: its name and the reason, in the page's direction (a Latin name comes first). */
const refusedLine = (f) => h("p", { class: "note bad upload-failed" }, t("uploadGaveUp", { name: f.name }), " ", h("bdi", {}, f.failed));
/** CON-304, CON-466: beside the tiles, so nothing moves: why the files wait ("net" or "signIn") and the one thing to press. */
function waitLine(why) {
  return h("div", { class: "attach-state" }, h("span", { class: "attach-why" }, icon(why === "net" ? "clock" : "lock", 16), t(why === "net" ? "connWait" : "signInWait")),
    why === "net" ? button({ class: "small", onclick: () => retryNow(true) }, t("tryAgain")) : outLink("./", t("signInOpen")));
}
/** CON-465: the message waits for its files. */
const heldLine = (release) => h("div", { class: "attach-held" }, h("span", { class: "attach-why" }, icon("send", 16), t("sendsWhenUp")), button({ class: "small", onclick: release }, t("cancel")));
function renderAttach(box = chatBox) {
  const { files, attach } = box; attach.hidden = !files.length;
  const why = !files.length ? "" : S.signedOut ? "signIn" : files.some((f) => f.waits) ? "net" : "", held = box.held();
  attach.replaceChildren(...files.map((f) => fileTile(f, box)), ...(why ? [waitLine(why)] : []), ...files.filter((f) => f.failed).map(refusedLine), ...(held ? [heldLine(box.release)] : []));
  const say = [why && t(why === "net" ? "connWait" : "signInWait"), ...files.filter((f) => f.failed).map((f) => t("uploadGaveUp", { name: f.name }) + " " + f.failed), held && t("sendsWhenUp")].filter(Boolean).join(" ");
  if (box.say.textContent !== say) box.say.textContent = say;  // read by a screen reader once, when it changes
  box.input.oninput();  // CON-293: a photo tile takes room, so the box fits again
}
function dropFile(f, box = chatBox) {
  box.files = box.files.filter((x) => x !== f);
  if (f.up) { f.up.gone = true; (f.up.go || f.up.cut)?.(); }  // its upload stops too
  renderAttach(box); box.changed();
}
/** An upload's percent, in the page's digits. */
const pctText = (n) => new Intl.NumberFormat(L.lang === "fa" ? "fa-IR" : "en-GB", { style: "percent" }).format((n || 0) / 100);
/** CON-54: a photo as a button; a tap opens it (or its big copy) large. */
function photo(src, name, big = src) {
  const b = button({ type: "button", class: "photo", "aria-label": t("photoOpen") }, h("img", { src, alt: name || t("photo"), loading: "lazy" }));
  const stored = /^(api\/file\?id=[a-f0-9]+)/.exec(big);  // CON-386: a stored file opens in the viewer with Download and Share
  b.onclick = stored ? () => viewImage({ link: stored[1], name: name || t("photo"), mime: "image/jpeg", kind: "image" })
    : () => dialog([h("img", { class: "photo-large", src: big, alt: name || t("photo") })], [{ value: "", label: t("close"), cls: "primary" }]);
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
function addUser(text, images, from, files) {
  const run = Tasks.message(text);
  if (run) text = run.body;
  if (from === "console" && !run) return add(`<b>${esc(t("fromConsole"))}</b><div dir="ltr">${esc(text || "")}</div>`, "msg user console-note");  // CON-94
  const { quote, body } = splitQuote(text || "");
  const el = add(esc(body), "msg user"); el._raw = body;  // CON-276: its own words, for Copy as Markdown
  if (quote) el.prepend(quoteBlock(quote));  // CON-155: the message it answers, on top
  if (run) el.prepend(run.mark);  // CON-585: a task of the owner, sent by a run
  if (images?.length) el.append(h("div", { class: text ? "photos" : "photos alone" }, ...images.map((src) => photo(src))));
  if (files?.length) el.append(fileBlock(files));  // CON-386
  return el;
}
/* ---- CON-155: reply to a message. A pull sideways (towards the end side) past a clear point, or a double click with a
   mouse, puts the message's quote above the box; the sent text starts with it as one "> Name: words" line, so Claude
   reads it and the bubble shows it again after a reload. ---- */
const QUOTE = /^> ([^:\n]{1,40}): ([^\n]*)\n\n/;
/** {quote: {who, text} or null, body}: a message that starts with a reply line. */
function splitQuote(text) {
  const m = QUOTE.exec(text);
  return m ? { quote: { who: m[1], text: m[2] }, body: text.slice(m[0].length) } : { quote: null, body: text };
}
const quoteBlock = (q) => h("blockquote", { class: "reply-quote", dir: textDir(q.text) || "auto" }, h("b", {}, h("bdi", {}, q.who)), h("span", {}, q.text));
/** The words of a message as one short line: its own text, without its quote, code or line breaks. */
function excerpt(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll(".reply-quote, .photos, .time, button, .copy, .msg-tools, .msg-wait, .reactions").forEach((x) => x.remove());
  const words = copy.textContent.replace(/\s+/g, " ").trim();
  return words.length > 120 ? words.slice(0, 119) + "…" : words;
}
function replyTo(el) {
  if (S.apiOpen) return;
  const text = excerpt(el); if (!text) return;
  S.reply = { who: el.classList.contains("assistant") ? ENGINE_NAME[S.engine] || "Claude" : t("you"), text };
  drawReply(); input.focus({ preventScroll: true });
}
function drawReply() {
  const bar = $("#reply-bar"), r = S.reply;
  bar.hidden = !r || !inChat();
  bar.replaceChildren(...(r ? [icon("reply", 18), quoteBlock(r), iconButton("x", t("cancelReply"), () => { S.reply = null; drawReply(); })] : []));
}
/** The reply line in front of the text to send. */
const withReply = (text) => S.reply ? `> ${S.reply.who}: ${S.reply.text}\n\n${text}` : text;
(function swipeToReply() {
  const box = $("#messages"); let drag = null;
  const end = () => (document.documentElement.dir === "rtl" ? -1 : 1);  // towards the end side of the page
  box.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".msg.user:not(.console-note), .msg.assistant");
    if (!el || e.pointerType === "mouse" || e.target.closest("a, button, pre, code, input, textarea")) return;
    const edge = end() > 0 ? e.clientX : innerWidth - e.clientX;
    if (edge <= 24) return;  // the back edge is Back (CON-154), never a reply
    drag = { el, x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, on: false };
  });
  box.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = (e.clientX - drag.x) * end(), dy = Math.abs(e.clientY - drag.y);
    if (!drag.on) {
      if (dy > 10 && dy > Math.abs(dx)) { drag = null; return; }
      if (dx < 10) return;
      drag.on = true; drag.el.classList.add("pulling"); drag.el.append(h("span", { class: "reply-glyph", "aria-hidden": "true" }, icon("reply", 18)));
    }
    drag.dx = Math.max(0, Math.min(dx, 72));
    drag.el.style.translate = `${drag.dx * end()}px 0`;
    drag.el.classList.toggle("armed", drag.dx >= 56);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el, dx, on } = drag; drag = null;
    if (!on) return;
    el.classList.remove("pulling", "armed"); el.style.translate = ""; el.querySelector(".reply-glyph")?.remove();
    if (dx >= 56 && e.type === "pointerup") replyTo(el);
  };
  box.addEventListener("pointerup", release); box.addEventListener("pointercancel", release);
  box.addEventListener("dblclick", (e) => {  // a mouse: a double click replies
    const el = e.target.closest(".msg.user:not(.console-note), .msg.assistant");
    if (!el || e.target.closest("a, button, pre, code")) return;
    getSelection()?.removeAllRanges(); replyTo(el);
  });
})();

/* ---- CON-276: a message's actions with a mouse, like Claude Desktop. Hovering a message shows a small toolbar at its top
   end corner (Reply, Copy, More); a right click, or More, opens the menu: Reply, Copy message, Copy as Markdown, then
   Delete (red, after a line). A touch screen never shows them: it keeps the pull to reply (CON-155) and its own long
   press. The toolbar is one row, so a reactions button can go first later. CON-277: Delete. ---- */
const MSG_SEL = ".msg.user:not(.console-note), .msg.assistant";
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
/** The words of a message as the reader sees them (line breaks kept), without its quote, photos or controls. */
function plainText(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll(".msg-tools, .msg-wait, .reactions, .reply-quote, .photos, button, .reply-glyph").forEach((x) => x.remove());
  const box = h("div", { class: "msg-measure", "aria-hidden": "true" }, c);
  document.body.append(box);
  const text = c.innerText.replace(/\n{3,}/g, "\n\n").trim();
  box.remove();
  return text;
}
async function copyMsg(el, markdown) {
  const text = markdown ? (el._raw ?? plainText(el)) : plainText(el);
  if (text && await copyText(text)) toast(t("copied")); else toast(t("copyFailed"), "error");
}
const msgTools = h("div", { class: "msg-tools", role: "toolbar" });
/** Its buttons are made when it shows, so they speak the page's language now. */
const toolButtons = (el) => [
  ...(msgRole(el) === "assistant" ? [iconButton("smile", t("addReaction"), (e) => { const b = e.currentTarget.getBoundingClientRect(), rtl = document.documentElement.dir === "rtl";
    openMsgMenu(msgTools._el, { x: rtl ? b.left : b.right, y: b.bottom + 4, end: true }, true, "react"); }, "msg-react")] : []),
  iconButton("reply", t("replyMsg"), () => { const el = msgTools._el; hideTools(); if (el) replyTo(el); }),
  iconButton("copy", t("copyMsg"), () => msgTools._el && copyMsg(msgTools._el, false)),
  iconButton("more", t("moreActions"), (e) => { const b = e.currentTarget.getBoundingClientRect(), rtl = document.documentElement.dir === "rtl";
    openMsgMenu(msgTools._el, { x: rtl ? b.left : b.right, y: b.bottom + 4, end: true }, true); }, "msg-more")];
function showTools(el) {
  if (msgTools._el === el && msgTools.isConnected) return;
  hideTools(); if (msgTools._el) return;
  msgTools.setAttribute("aria-label", t("msgActions")); msgTools.replaceChildren(...toolButtons(el));
  msgTools._el = el; el.classList.add("has-tools"); el.append(msgTools); placeTools();
}
/** CON-288: the toolbar sits over the message, never on its words: above its top edge; when the list's top would cut it (the
 * first message), under its bottom edge; only when neither edge is in view, at the visible top inside it. */
function placeTools() {
  const el = msgTools._el, box = el?.closest(".messages"); if (!el || !box) return;
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), tall = msgTools.offsetHeight;
  const where = r.top - tall >= b.top ? "above" : r.bottom + tall <= b.bottom ? "below" : "inside";
  msgTools.dataset.at = where;
  msgTools.style.insetBlockStart = where === "inside" ? `${Math.max(0, b.top - r.top) + 4}px` : "";
}
function hideTools() {
  if (!msgMenu.hidden) return;  // the menu is open for this message
  msgTools._el?.classList.remove("has-tools"); msgTools.remove(); msgTools._el = null;
}
const msgMenu = h("div", { class: "popover msg-menu", role: "menu", "aria-label": t("msgActions"), hidden: true });
document.body.append(msgMenu);
const menuItem = (name, label, run, cls = "") => button({ class: "selection-row " + cls, role: "menuitem", tabindex: "-1",
  onclick: () => { const el = msgMenu._el; closeMsgMenu(); if (el) run(el); } }, icon(name, 16), label);
/** The menu at a point (the mouse, or under More); inside the screen. focus: the first item takes the focus (keyboard, More). */
function openMsgMenu(el, at, focus, kind = "menu", items) {
  if (!el) return;
  msgMenu._el = el; msgMenu._back = document.activeElement;
  msgMenu.classList.toggle("react-row", kind === "react");  // CON-285: the quick picks, one row
  msgMenu.setAttribute("aria-label", t(kind === "react" ? "addReaction" : "msgActions"));
  if (kind === "react") msgMenu.replaceChildren(...reactPicks(el));
  else if (items) msgMenu.replaceChildren(...items);
  else msgMenu.replaceChildren(
    menuItem("reply", t("replyMsg"), replyTo),
    menuItem("copy", t("copyMsg"), (m) => copyMsg(m, false)),
    menuItem("code", t("copyMd"), (m) => copyMsg(m, true)),
    h("div", { class: "menu-sep", role: "separator" }),
    menuItem("trash", t("deleteMsg"), deleteMsg, "danger"));
  msgMenu.hidden = false;
  const r = msgMenu.getBoundingClientRect(), rtl = document.documentElement.dir === "rtl", m = 8;
  let x = at.end ? (rtl ? at.x : at.x - r.width) : (rtl ? at.x - r.width : at.x);
  let y = at.y + r.height > innerHeight - m ? at.y - r.height - (at.end ? 40 : 0) : at.y;
  x = Math.max(m, Math.min(x, innerWidth - r.width - m)); y = Math.max(m, Math.min(y, innerHeight - r.height - m));
  msgMenu.style.left = x + "px"; msgMenu.style.top = y + "px";
  if (focus) msgMenu.querySelector("button")?.focus();
}
function closeMsgMenu(back) {
  if (msgMenu.hidden) return;
  msgMenu.hidden = true; msgMenu._el = null;
  if (back && msgMenu._back?.isConnected) msgMenu._back.focus();
}
msgMenu.addEventListener("keydown", (e) => {
  const items = [...msgMenu.querySelectorAll("button")], i = items.indexOf(document.activeElement);
  const next = { ArrowDown: 1, ArrowUp: -1, ArrowRight: document.documentElement.dir === "rtl" ? -1 : 1, ArrowLeft: document.documentElement.dir === "rtl" ? 1 : -1 }[e.key];
  if (next && (msgMenu.classList.contains("react-row") || e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); items[(i + next + items.length) % items.length]?.focus(); }
  else if (e.key === "Tab") closeMsgMenu(false);
});
document.addEventListener("pointerdown", (e) => { if (!msgMenu.contains(e.target) && !e.target.closest?.(".msg-tools")) closeMsgMenu(false); }, true);
addEventListener("resize", () => closeMsgMenu(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !msgMenu.hidden) { e.preventDefault(); e.stopPropagation(); closeMsgMenu(true); } }, true);
(function messageActions() {
  const box = $("#messages"); let pointer = "mouse";
  box.addEventListener("scroll", () => { closeMsgMenu(false); placeTools(); }, { passive: true });
  document.addEventListener("pointerdown", (e) => { pointer = e.pointerType; }, true);
  box.addEventListener("pointerover", (e) => {
    if (S.apiOpen || e.pointerType !== "mouse" || !finePointer.matches) return;
    const el = e.target.closest(MSG_SEL);
    if (el && !el.classList.contains("pulling")) showTools(el); else if (!e.target.closest(".msg-tools")) hideTools();
  });
  box.addEventListener("pointerleave", () => hideTools());
  box.addEventListener("contextmenu", (e) => {
    const el = e.target.closest(MSG_SEL);
    if (S.apiOpen || !el || pointer === "touch" || pointer === "pen") return;  // a touch screen keeps its own long press
    if (e.target.closest("a, input, textarea, img, video") || String(getSelection() || "").trim()) return;  // a link or a selection: the browser's own menu
    e.preventDefault(); if (finePointer.matches) showTools(el);
    const b = el.getBoundingClientRect(), key = !e.clientX && !e.clientY;  // the menu key: at the message, the focus in the menu
    openMsgMenu(el, key ? { x: document.documentElement.dir === "rtl" ? b.right - 16 : b.left + 16, y: b.top + 16 } : { x: e.clientX, y: e.clientY }, key);
  });
})();
/** CON-101, CON-420: where a chat went: the model and the account. */
const movedName = (m) => [m.model && m.model !== "default" && shortModel(m.model), m.engine === "codex" ? codexLabel(m.account) : acctLabel(m.account)].filter(Boolean).join(" · ");
const movedText = (m) => "↪ " + t(m.why === "limit" ? "movedLimit" : "movedNear", { name: `${ENGINE_NAME[m.engine] || m.engine} · ${movedName(m)}` });
/* ---- CON-277: Delete. A message that waits (for the answer or for the account's limit, CON-617) leaves the queue: it is never
   sent. One that already ran is only taken out of this chat, in this browser; the session's history keeps it. Both ask first. ---- */
function markHeld(el, qid, why) {
  el.dataset.qid = qid; el._out = false;
  waitsWith(el, icon("clock", 13), h("span", {}, t({ answer: "heldAnswer", summary: "heldSummary" }[why] || "heldWait")));
  el._head?.remove(); el._head = null;  // it comes when it goes
}
/** A message that waits at the end, with its line. */
function waitsWith(el, ...line) {
  el.classList.add("held"); el.querySelector(".msg-wait")?.remove();
  el.append(h("div", { class: "msg-wait" }, ...line));
}
/** It waits no more: after what was said, before those that still wait (CON-617). */
function unhold(el, at) {
  el.classList.remove("held"); el.querySelector(".msg-wait")?.remove(); el._out = false;
  el._head?.remove(); el._head = null;
  $("#messages").insertBefore(el, topOf($("#messages .msg.user.held")));
  msgHead(el); stamp(el, at || Date.now() / 1000);
}
function heldDone(ev) {
  const el = $$(".msg.user.held").find((x) => x.dataset.qid === ev.qid); if (!el) return;
  if (ev.removed) { dropMsg(el); toast(t("msgDeleted")); return; }
  unhold(el, ev.at); delete el.dataset.qid;
  if ("removed" in ev) toast(t("heldAlreadySent"), "info");  // it went before the delete arrived
  else if (!ev.sent) el.append(h("div", { class: "msg-wait bad" }, t("heldNotSent")));
}
const hiddenKey = () => S.sid ? "hidden." + S.sid : "";
function hash36(text) {
  const raw = String(text); let n = 0;
  for (let i = 0; i < raw.length; i++) n = (n * 31 + raw.charCodeAt(i)) | 0;
  return (n >>> 0).toString(36);
}
function msgKey(el) { return `${msgRole(el)}:${el.dataset.at || ""}:${hash36(el._raw ?? el.textContent)}`; }
const hiddenHere = (el) => !!hiddenKey() && msgRole(el) !== "" && store.get(hiddenKey(), []).includes(msgKey(el));
/** Take a message out of the page; its turn's heading moves to the next message of the same turn, or goes with it. */
function dropMsg(el) {
  if (msgTools._el === el) { closeMsgMenu(false); hideTools(); }
  const head = el._head, next = el.nextElementSibling;
  if (head) { if (next && msgRole(next) === msgRole(el) && !next._head && !next.matches(".held")) next._head = head; else head.remove(); }
  el.remove();
}
async function deleteMsg(el) {
  if (el.classList.contains("held") && el.dataset.qid) {
    if (!await ask(t("deleteHeldAsk"), t("deleteMsg"), true)) return;
    const p = S.out.find((x) => x.id === el.dataset.qid);
    if (!p || p.wait && !p.refused) send({ t: "unqueue", id: el.dataset.qid });  // the answer (unqueued) removes it
    if (p) { dropOut(p); dropMsg(el); deliver(); }  // CON-113: the console has not said that it took it
    return;
  }
  if (!await ask(t("deleteSeenAsk"), t("deleteMsg"), true)) return;
  const k = hiddenKey();
  if (k && el.dataset.at) store.set(k, [...store.get(k, []), msgKey(el)].slice(-500));
  dropMsg(el); toast(t("msgHidden"));
}
/* ---- CON-285: the owner reacts to an answer: the smiley in its toolbar opens the quick picks in one row; a pick is a chip
   under the answer, and a click on the chip (or the same pick again) takes it back. Kept with the session on the PC
   ("react" on the chat's stream; the history brings them back), keyed by a short hash of the answer's text.
   CON-286: Claude's reaction on the owner's last message comes in its answer (ev.react, or the marker in the history). ---- */
const reactKey = (el) => "a-" + hash36(unmark(el._raw ?? ""));
const mineOn = (el) => (S.reactions || {})[reactKey(el)] || [];
function reactPicks(el) {
  const on = mineOn(el);
  return QUICK_REACTIONS.map((e) => button({ class: "react-pick", role: "menuitemcheckbox", tabindex: "-1", "aria-checked": String(on.includes(e)), title: e, "aria-label": e,
    onclick: () => { closeMsgMenu(true); hideTools(); react(el, e, !on.includes(e)); } }, e));
}
function react(el, emoji, on) {
  const k = reactKey(el), list = (S.reactions ||= {})[k] || [];
  S.reactions[k] = on ? [...list.filter((x) => x !== emoji), emoji] : list.filter((x) => x !== emoji);
  if (!S.reactions[k].length) delete S.reactions[k];
  send({ t: "react", key: k, emoji, on });
  drawReactions(el);
}
/** The chips under a message: Claude's one (on the owner's message), then the owner's (on an answer, each a button that takes it back). */
function drawReactions(el, mine = msgRole(el) === "assistant" ? mineOn(el) : []) {
  if (!el) return;
  el.querySelector(":scope > .reactions")?.remove();
  const chips = [
    ...(el._aiReact ? [h("span", { class: "react-chip ai", role: "img", title: t("aiReacted", { e: el._aiReact }), "aria-label": t("aiReacted", { e: el._aiReact }) }, el._aiReact)] : []),
    ...mine.map((e) => button({ class: "react-chip mine", "aria-pressed": "true", title: t("removeReaction", { e }), "aria-label": t("removeReaction", { e }), onclick: () => react(el, e, false) }, e))];
  if (chips.length) el.append(h("div", { class: "reactions" }, ...chips));
}
/** CON-286: Claude reacted: the chip goes under the owner's last message before this answer (or the last one, live); true when it is there. */
function aiReact(emoji, before) {
  if (!emoji) return true;
  const users = $$("#messages .msg.user:not(.console-note, .held)").filter((u) => !before || (u.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING));
  const u = users.pop(); if (!u) return false;
  u._aiReact = emoji; drawReactions(u);
  return true;
}

async function upload(file, box = chatBox) {
  if (box.closed()) return;
  const max = S.st?.upload?.max_files || 10;  // CON-384
  if (box.files.length >= max) { toast(t("filesTooMany", { n: L.num(max) }), "error"); return; }
  const f = { name: file.name || "paste.png", busy: true, pct: 0, file }; box.files.push(f); renderAttach(box);
  try { const s = await shrink(file); f.file = s.file; if (s.thumb) { f.thumb = s.thumb; if (box.files.includes(f)) renderAttach(box); } } catch { /* it goes up as it is */ }
  if (box.files.includes(f)) await sendUp(f, box);
}
/** CON-304: the file stays in the box whatever the connection does; only the console's refusal ends its tries. */
async function sendUp(f, box = chatBox) {
  Object.assign(f, { busy: true, pct: 0, up: {} });
  try {
    const d = await putFile(f.file, { up: f.up, waits: (on) => { f.waits = on; if (box.files.includes(f)) renderAttach(box); },
      progress: (p) => { f.pct = Math.max(f.pct, Math.round(p * 100)); const el = f.el && $(".pct", f.el); if (el) el.textContent = pctText(f.pct); } });  // the percent never goes back
    Object.assign(f, d.image ? { image: d.image } : { link: d.link, kind: d.kind }, { id: d.id });
  }
  catch (e) { f.failed = e.message; }
  Object.assign(f, { busy: false, waits: false, up: null });
  if (box.files.includes(f)) { renderAttach(box); box.changed(); }
}
const uploadAll = (files, box = chatBox) => [...files].forEach((x) => upload(x, box));
/** The label of a pasted file can also arrive as a name, local path or file URL. */
function pastedFileLabel(text) {
  if (/[\r\n]/.test(text)) return null;
  if (/^file:/i.test(text)) {
    try { return decodeURIComponent(new URL(text).pathname.split("/").pop()); } catch { return null; }
  }
  if (/^(\/[^/]|[a-z]:[\\/]|\\\\)/i.test(text)) return text.split(/[\\/]/).pop();
  return text;
}

/** CON-384: use both file lists, counting matching entries across them only once. */
function pasteFiles(event, box) {
  const data = event.clipboardData;
  if (!data) return;
  const files = [...data.files];
  const fileKey = (file) => JSON.stringify([file.name, file.size, file.type, file.lastModified]);
  const listed = new Map();
  for (const file of files) {
    const key = fileKey(file);
    listed.set(key, (listed.get(key) || 0) + 1);
  }
  const items = [...(data.items || [])].filter((item) => item.kind === "file");
  for (const item of items) {
    const file = item.getAsFile();
    if (!file) continue;
    const key = fileKey(file), overlap = listed.get(key);
    if (overlap) listed.set(key, overlap - 1);
    else files.push(file);
  }
  if (!files.length) {
    if (items.length || data.types.includes("Files")) toast(t("pasteFileUnavailable"), "error");
    return;
  }
  const text = data.getData("text/plain");
  const label = pastedFileLabel(text.trim());
  if (!text || files.some((file) => file.name === text || file.name === label)) event.preventDefault();
  uploadAll(files.map((file, i) => file.name && !file.type.startsWith("image/") ? file : pasteName(file, i)), box);
}

/** The ways a file comes into a box: its button (with a choice on a phone, or when `more` has one), paste, and drop on its view. */
function takesFiles(box, attach, picker, camera, view, more = () => false) {
  attach.onclick = () => pickFiles(picker, camera, more());
  for (const el of [picker, camera]) el.onchange = () => { uploadAll(el.files, box); el.value = ""; };
  box.input.addEventListener("paste", (e) => pasteFiles(e, box));
  const open = () => !box.input.form.hidden;
  view.addEventListener("dragover", (e) => { if (open() && e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); view.classList.add("drop"); } });
  view.addEventListener("dragleave", (e) => { if (e.target === view || !view.contains(e.relatedTarget)) view.classList.remove("drop"); });
  view.addEventListener("drop", (e) => { view.classList.remove("drop"); if (open() && e.dataTransfer?.files?.length) { e.preventDefault(); uploadAll(e.dataTransfer.files, box); } });
}
async function pickFiles(picker, camera, main) {
  const coarse = matchMedia("(any-pointer: coarse)").matches;
  if (!coarse && !main) { picker.click(); return; }
  const actions = [{ value: "file", label: t("chooseFiles"), cls: "primary" }];
  if (coarse) actions.push({ value: "camera", label: t("takePhoto") });
  if (main) actions.push({ value: "files", label: t("filesTitle") });
  actions.push({ value: "", label: t("cancel") });
  const choice = await dialog([h("h2", { class: "card-title" }, t("attach"))], actions);
  if (choice === "files") return openFiles(S.sid);
  if (choice) (choice === "camera" ? camera : picker).click();
}
takesFiles(chatBox, $("#btn-attach"), $("#file"), $("#file-camera"), $("#view-chat"),
  () => S.sid && $("#more-anchor").hidden);  // CON-216: no header menu in a main chat
$("#composer").onsubmit = (e) => { e.preventDefault(); submitMessage(); };
async function submitMessage() {
  if (S.apiOpen) return;
  if (!S.st) { toast(t("connWait"), "info"); return; }  // CON-627: the text stays in the box
  const text = input.value.trim();
  if (S.held?.here) return;  // CON-465
  if (S.files.some((f) => f.failed)) { toast(t("removeRefused"), "error"); return; }  // CON-304: never without a file the owner attached
  if (!text && !S.files.length) return;
  if (noAccount() && !isLocal(S.model)) { askAccount(); return; }  // CON-455
  if (S.files.some((f) => f.busy)) { S.held = {}; hold(true); return; }  // CON-465
  const command = text === "/compact" && !S.reply && !S.files.length;
  if (!S.cwd) await openSession(generalStart());  // the home: the first message starts a general chat, tied to no project (CON-181)
  if (onCodex() && S.sid && command) {  // CON-315
    if (await confirmClear() && input.value.trim() === text) { input.value = ""; input.oninput(); }
    return;
  }
  // CON-417: Claude's own /compact costs the same, so it asks too; Cancel keeps the text in the box
  if (S.sid && command && !await clearQuestion(S.ctx?.used)) return;
  sendMessage(text);
}

/* ---- CON-465: a message sent while its files go up waits in the box, read-only, and the normal send runs when all are up ---- */
/** S.held: {here} while its chat is open; in another chat what the box held, so it goes on only when nothing changed. */
function hold(on) { S.held.here = on; input.readOnly = on; renderAttach(); sendButton(); }
function endHold() { hold(false); S.held = null; }
function goHeld() {
  if (!S.held?.here) return;
  const refused = S.files.some((f) => f.failed);
  if (!refused && S.files.some((f) => f.busy)) return;
  endHold();
  if (refused) toast(t("removeRefused"), "error"); else submitMessage();
}
/** Another chat opens: nothing goes there. */
function leaveHeld() {
  if (!S.held?.here) return;
  hold(false); Object.assign(S.held, { key: unsentKey(S), cwd: S.cwd, text: input.value, files: S.files.slice(), reply: S.reply });
}
function resumeHeld() {
  const p = S.held; if (!p || p.here || p.key !== unsentKey(S)) return;
  if (input.value !== p.text || S.files.length !== p.files.length || S.files.some((f, i) => f !== p.files[i])) { S.held = null; return; }
  S.reply = p.reply; drawReply();
  hold(true); goHeld();
}

/* ---- CON-113, CON-317, CON-492: the messages on their way, in order, each with the key of its own chat: one leaves the box at
   once and this list when the console took its id. S.out is this page's list; the browser keeps a copy under `unsent` (as one
   message in older versions), changed one message at a time, so the pages of one browser never lose each other's. ---- */
S.out = [];
/** A chat in that list: its session id, or the random name of a new chat (CON-493). */
const unsentKey = (s) => s.sid || s.movedFrom || "new:" + (s.newChat || "");
const srcOf = (f) => f.image || f.link;
function readOut() {
  const u = store.get("unsent");
  if (!u || Array.isArray(u)) return u || [];
  const fresh = u.key.startsWith("new:"), id = u.id || uploadId();  // the older form; with no id it was refused
  return [{ id, key: fresh ? "new:" + id : u.key, cwd: fresh ? u.key.slice(4) : null, text: u.sent || u.text, refused: !u.id,
    files: (u.images || []).map((src) => ({ name: "", [src.startsWith("api/file") ? "link" : "image"]: src })) }];
}
function saveOut(change) {
  if (loggedOff()) return;  // CON-475: Sign out leaves nothing
  const list = change(readOut());
  store.set("unsent", list.length ? list : null);
}
/** What another page of this browser, or this one before a reload, left. */
function loadOut() {
  const kept = readOut();
  S.out.push(...kept.filter((p) => !S.out.some((x) => x.id === p.id)));
  if (kept.length) saveOut(() => kept);
}
function addOut(p) {
  S.out.push(p);
  const files = p.files.map(({ name, kind, image, link, size, file }) => ({ name, kind, image, link, size: size ?? file?.size }));
  saveOut((list) => [...list, { ...p, files }]);
}
/** A change of one message, here and in the browser's copy. */
function setOut(p, to) {
  Object.assign(p, to);
  saveOut((list) => list.map((x) => x.id === p.id ? { ...x, ...to } : x));
}
function dropOut(p) {
  S.out = S.out.filter((x) => x !== p);
  saveOut((list) => list.filter((x) => x.id !== p.id));
}
/** The open chat's message that goes now: the others wait for its ack, so their order holds on any line. */
const nextOut = () => S.cwd ? S.out.find((p) => p.key === unsentKey(S) && !p.refused) : undefined;
/** The ids the history is asked about: which of them did the console take (CON-317)? */
const unanswered = () => S.out.filter((p) => p.key === unsentKey(S)).map((p) => p.id).join();
/** The name of a new chat in this folder that something still waits for. */
function waitingChat(cwd) {
  const free = !input.value && !S.files.length;  // else what is in the box begins another chat
  return [S.held, ...(free ? S.out : [])].find((p) => p?.cwd === cwd && p.key?.startsWith("new:"))?.key.slice(4);
}
/** CON-499: why this chat's account takes nothing now, or "". */
function suspendedWhy() {
  const codex = onCodex(), mine = codex ? S.codexAccount : S.account;
  return !isLocal(S.model) && isSuspended(codex ? "codex" : "claude", mine) ? t("suspendedSend", { name: (codex ? codexLabel : acctLabel)(mine) }) : "";
}
/** The box is free at once; the message goes by itself, as often as the line needs, with one id. */
function sendMessage(text) {
  const p = { id: uploadId(), key: unsentKey(S), cwd: S.cwd, at: Date.now() / 1000, text: withReply(text), files: S.files };
  Object.assign(S, { reply: null, files: [] });
  input.value = ""; drawReply(); renderAttach();
  addOut(p); drawOut(); chatScroll.toEnd();
  const why = suspendedWhy() || S.closing && S.why;
  if (why) refused(p, why); else if (nextOut() === p || !S.ws) goOut();
}
/** On the line there is, or on a new one: a chat the console closed opens again. */
function goOut() { if (S.ws && !S.closing) deliver(); else reconnectChat(); }
/** The open chat's messages on their way, at the end, each once. */
function drawOut() {
  for (const p of S.out) if (p.key === unsentKey(S)) {
    let el = outEl(p);
    if (!el) {
      const src = p.files.map((f) => ({ ...f, name: f.name || t("kindFile"), size: f.size ?? f.file?.size }));
      el = addUser(p.text, src.filter((f) => f.image).map((f) => f.image), undefined, src.filter((f) => !f.image));
      el._head?.remove(); el._head = null; $("#messages").append(el); msgHead(el);  // after those that wait already
      el.dataset.qid = p.id;
      if (el._head && p.at) el._head.querySelector("time").textContent = hourOf(p.at);
    }
    outLine(p, el);
  }
}
const outEl = (p) => $$("#messages .msg.user").find((x) => x.dataset.qid === p.id);
/** Its line: Sending, or why it was refused and the one thing to press. */
function outLine(p, el = outEl(p)) {
  if (!el) return;
  if (!p.refused) waitsWith(el, icon("clock", 13), h("span", {}, t("sending")));
  else {
    waitsWith(el, h("span", { role: "status" }, t("notSent"), ...(p.refused === true ? [] : [" · ", h("bdi", {}, p.refused)])), button({ class: "small", onclick: () => retryOut(p) }, t("tryAgain")));
    el.querySelector(".msg-wait").classList.add("bad");
  }
  el._out = true;
}
/** Send the first waiting message and wait for its ack; none: a fresh stream sends it again (onopen), later each time. */
function deliver() {
  clearTimeout(S.ackTimer);
  const p = nextOut(), w = S.ws;
  if (!p || S.closing || w?.readyState !== 1) return;
  w.send(JSON.stringify({ t: "send", id: p.id, text: p.text, images: p.files.map(srcOf) }));
  p.wait = p.wait ? nextWait(p.wait) : sendWait();
  S.ackTimer = setTimeout(() => { if (w === S.ws && !S.closing && !loggedOff()) reconnectChat(); }, p.wait);
}
/** The console's answer. It never touches what the owner typed since. */
function acked(ev) {
  const p = S.out.find((x) => x.id === ev.id); if (!p) return;
  if (ev.ok) {
    const el = outEl(p); dropOut(p);
    if (el?._out) {  // its own event did not come: it came before a break, or there is none
      if (/^\/rename(\s|$)/.test(p.text)) dropMsg(el); else unhold(el, p.at);
    }
  } else refused(p, ev.why || S.unsent);
  S.unsent = null;
  deliver();
}
/** This chat takes nothing any more: its messages on their way say so. */
function noWay() { for (let p; (p = nextOut());) refused(p, S.why || t("closedHere")); }
/** Refused: it stays in the chat and goes again only when the owner says so; the others go on. */
async function refused(p, why) {
  const lost = !p.again && p.files.some((f) => f.file) && !S.closing;
  setOut(p, { refused: why || true });
  if (lost) {  // CON-465: a file the console no longer has goes up again from this page, once, and the message after it
    p.again = true;
    const { gone, left } = await filesUp(p);
    if (gone.length && !left.length && S.out.includes(p)) { resend(p); return; }
  }
  outLine(p);
}
/** Files of a message that the console no longer has go up again. gone: those; left: of them, the ones that could not. */
async function filesUp(p) {
  const gone = [];
  for (const f of p.files) {
    if (!srcOf(f)) { gone.push(f); continue; }
    try { const r = await fetch(srcOf(f), { cache: "no-store" }); r.body?.cancel(); if (r.status === 404) gone.push(f); } catch { /* no connection: the message waits for it */ }
  }
  for (const f of gone.filter((x) => x.file)) { Object.assign(f, { image: null, link: null, failed: null }); await sendUp(f); }
  return { gone, left: gone.filter((f) => !f.file || f.failed) };
}
/** A refused message goes again, last, as a new one: the console keeps the old id as refused. */
function resend(p) {
  outEl(p)?._head?.remove(); outEl(p)?.remove(); dropOut(p);
  Object.assign(p, { id: uploadId(), refused: null, wait: 0, at: Date.now() / 1000 });
  addOut(p);
  if (p.key !== unsentKey(S)) return;  // another chat is open now: it goes as its own opens
  drawOut();
  if (nextOut() === p || !S.ws) goOut();
}
async function retryOut(p) {
  const el = outEl(p), b = el?.querySelector(".msg-wait button"); if (!b) return;
  b.disabled = true;
  const { left } = await filesUp(p);
  if (!S.out.includes(p) || outEl(p) !== el) { if (b.isConnected) b.disabled = false; return; }
  if (left.length) {  // a file is nowhere any more: the words and the other files come back to an empty box
    toast(t("fileAgain"), "error");
    if (input.value || S.files.length || S.held) { outLine(p); return; }
    const { quote, body } = splitQuote(p.text);
    dropOut(p); dropMsg(el);
    Object.assign(S, { reply: quote, files: p.files.filter((f) => !left.includes(f)) });
    input.value = body; drawReply(); renderAttach(); input.focus();
    return;
  }
  const why = suspendedWhy();
  if (why) { setOut(p, { refused: why }); outLine(p); return; }
  resend(p); chatScroll.toEnd();
}
function sendButton() {
  const b = $("#btn-send"), on = !!S.held?.here;  // CON-465
  b.classList.toggle("waiting", on); b.setAttribute("aria-busy", on ? "true" : "false");
}

/* ---- CON-475: the trip to the login and back (CON-474). The open chat and the text wait in
   localStorage under this tab's name, so they also come back when the phone closed the app on the passkey page; files wait
   with their bytes in IndexedDB. Both are removed as the page comes back, and by Sign out. ---- */
const TRIP_LIFE = 24 * 3600 * 1000;
/* The sign-in this page belongs to. Sign out empties localStorage, so any other open tab sees that it is over and keeps nothing. */
if (!store.get("login")) store.set("login", uploadId());
const LOGIN = store.get("login"), loggedOff = () => store.get("login") !== LOGIN;
const freshTrips = () => Object.fromEntries(Object.entries(store.get("trips", {})).filter(([, trip]) => Date.now() - trip.at < TRIP_LIFE));
/** This tab's name; the pane of a thread has its own. A new window with a trip waiting takes over the newest one. */
function tripName() {
  let tab = null;
  try {
    tab = sessionStorage.getItem("ac.tab");
    if (!tab) {
      sessionStorage.setItem("ac.tab", tab = uploadId());
      const trips = freshTrips(), [old] = Object.keys(trips).filter((k) => !k.includes(":")).sort((a, b) => trips[b].at - trips[a].at);
      if (old) store.set("trips", Object.fromEntries(Object.entries(trips).map(([k, trip]) => [k.split(":")[0] === old ? tab + k.slice(old.length) : k, trip])));
    }
  } catch { /* no storage: nothing is kept */ }
  return tab + (PANE ? ":" + PANE : "");
}
const tripFiles = (mode, run) => new Promise((ok, fail) => {
  setTimeout(() => fail(new Error("storage")), 5000);  // a phone's storage may not answer at all
  const open = indexedDB.open("console-trip", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("files");
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const db = open.result;
    try {
      const tx = db.transaction("files", mode), got = run(tx.objectStore("files"));
      tx.oncomplete = () => { db.close(); ok(got.result); };
      tx.onabort = () => { db.close(); fail(tx.error); };
    } catch (e) { db.close(); fail(e); }
  };
});
/** Removes the files no trip waits for. */
function dropFiles(box, but) {
  const waiting = new Set([but, ...Object.values(freshTrips()).map((trip) => trip.files)]), keys = box.getAllKeys();
  keys.onsuccess = () => keys.result.filter((k) => !waiting.has(k)).forEach((k) => box.delete(k));
}
/** False when the files cannot be kept: then the page stays and its box says so (CON-466). */
async function packTrip() {
  if (!S.st || loggedOff()) return true;  // nothing is open yet: a trip that waits stays as it is
  if (boxes.some((box) => box !== chatBox && box.files.some((f) => f.busy))) { signedOut(true); return false; }  // CON-593: a task's draft keeps only files that are up
  let id = null;
  if (S.files.length) {
    id = uploadId();
    try {
      const kept = await Promise.all(S.files.map(async ({ name, kind, thumb, image, link, failed, file }) =>  // its bytes: WebKit does not always keep a File
        ({ name, kind, thumb, image, link, failed, file: file && { name: file.name, type: file.type, bytes: await file.arrayBuffer() } })));
      await tripFiles("readwrite", (box) => { dropFiles(box, id); return box.put(kept, id); });
    } catch { signedOut(true); return false; }
  }
  packBox(id);
  const pane = PANE ? null : otherPane();
  return !pane?.packTrip || pane.packTrip();
}
function packBox(files) {
  if (loggedOff()) return;
  const th = S.paneSid && ((S.threads || []).find((x) => x.sid === S.paneSid) || { title: $("#thread-pane iframe")?.title || "" });
  const picks = ["engine", "account", "codexAccount", "model", "effort", "mode"];
  store.set("trips", { ...freshTrips(), [tripName()]: {
    at: Date.now(), hash: location.hash, list: S.list, from: S.from, files, text: input.value, reply: S.reply, held: !!S.held?.here,
    chat: S.cwd ? { id: S.sid, newChat: S.newChat, cwd: S.cwd, project: S.project, title: S.title, account: S.account, engine: S.engine } : null,
    picks: S.sid ? null : Object.fromEntries(picks.map((k) => [k, S[k]])),
    pane: th ? { sid: S.paneSid, title: th.title, account: th.account, engine: th.engine } : null } });
}
addEventListener("pagehide", () => {  // what was typed while the login page was loading
  if (!left || !S.st) return;
  const trip = freshTrips()[tripName()];
  if (trip) packBox(trip.files);
});
/** What waits for this page, once. */
async function takeTrip() {
  const trips = (tripName(), freshTrips()), trip = trips[tripName()];
  if (Object.keys(store.get("trips", {})).length > Object.keys(trips).length) {  // one waited too long
    store.set("trips", trips); tripFiles("readwrite", (box) => { dropFiles(box); return box.count(); }).catch(() => {});
  }
  if (!trip) return null;
  let files = [];
  if (trip.files) {
    try {
      files = await tripFiles("readwrite", (box) => { const got = box.get(trip.files); box.delete(trip.files); return got; }) || [];
      for (const f of files) if (f.file) f.file = new File([f.file.bytes], f.file.name, { type: f.file.type });
    } catch { /* the text still comes back */ }
  }
  delete trips[tripName()]; store.set("trips", trips);
  return { ...trip, files };
}
/** The box as it was, and its chat (chat: the pane's own), which sends what was on its way (CON-317). */
async function unpackTrip(trip, chat = trip.chat) {
  if (trip.pending || trip.unsent) Object.assign(trip, { text: "", files: [], reply: null });  // packed by an older version: its message is in the list too
  S.list = trip.list; S.from = trip.from;
  S.files = trip.files; for (const f of S.files) if (!f.image && !f.link && !f.failed) sendUp(f);
  if (trip.picks) { Object.assign(S, trip.picks); renderPicks(); }
  input.value = trip.text;
  renderAttach();
  if (chat) await openSession(chat);
  if (trip.reply) { S.reply = trip.reply; drawReply(); }
  input.oninput();
  if (trip.held) { S.held = {}; hold(true); goHeld(); }
  if (trip.pane && WIDE.matches && S.sid) openPane(trip.pane);
}

/* ---- CON-114: when a message was said ---- */
const timeLang = () => (L.lang === "fa" ? "fa-IR" : "en-GB");
const hourOf = (at) => new Date(at * 1000).toLocaleTimeString(timeLang(), { hour: "2-digit", minute: "2-digit" });
/** CON-186: a day's name: Today, Yesterday, the weekday within a week, else the date. */
function dayName(at) {
  const d = new Date(at * 1000), now = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 864e5);
  if (days === 0) return t("today");
  if (days === 1) return t("yesterday");
  return d.toLocaleDateString(timeLang(), days > 0 && days < 7 ? { weekday: "long" }
    : { day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}
const dayOf = (at) => new Date(at * 1000).toDateString();
/** A message's full time in its tooltip and its hour in its heading; a day line above it when a new day starts (CON-114, CON-186). */
function stamp(el, at) {
  if (!el) return;
  if (!at) return;
  el.dataset.at = at;
  if (hiddenHere(el)) { dropMsg(el); return; }  // CON-277: deleted from this chat in this browser
  el.title = new Date(at * 1000).toLocaleString(timeLang(), { dateStyle: "full", timeStyle: "short" });
  if (el._head) el._head.querySelector("time").textContent = hourOf(at);
  if (!S.lastAt || dayOf(at) !== dayOf(S.lastAt)) (el._head || el).before(h("div", { class: "time-sep", role: "separator" }, h("span", {}, dayName(at))));
  S.lastAt = Math.max(S.lastAt || 0, at);
}
$("#btn-stop").onclick = () => send({ t: "interrupt" });
/** ⏻ End / 🗄 Archive: the server ends the session (its "ended" takes the page to Sessions); offline, just leave it. */
async function endSession(archive) {
  const step = t(archive ? "archiveSession" : "endSession");
  if (PANE || S.mainSid) {  // CON-150: in a thread's own chat both close the thread for good
    const sid = S.sid, name = (S.threads || []).find((x) => x.sid === sid)?.title || S.title || "";
    if (!await askThreadEnd(t("threadCloseAsk", { name }), step) || S.sid !== sid) return;
  } else if (S.busy && !await ask(t("endBusyAsk"), step, true)) return;
  if (S.ws && S.ws.readyState === 1) return send({ t: "end", archive });
  try { if (archive && S.sid) await api("/api/sessions/archive", { sid: S.sid, archived: true }); }
  catch (e) { toast(e.message, "error"); return; }
  toast(t(archive && S.sid ? "archivedDone" : "sessionEnded")); goHome("sessions");
}
$("#btn-end").onclick = () => endSession(false);
$("#btn-files").onclick = () => { popMore(false); openFiles(S.sid); };  // CON-387
$("#btn-archive").onclick = $("#btn-archive-head").onclick = () => endSession(true);
