/* CON-452..CON-459: the first AI account: does the console have one to run on, the welcome on the home page, the header's
   Add account, the question before a message, and the box at the end. The steps are the add form itself (settings.js). */
"use strict";
/** CON-452: true only when the console says that nobody is signed in on this PC and no added account can be used; a state
    that is loading, unknown or from an older console is never "no account". */
function noAccount() {
  const st = S.st, pc = st?.signed_in;
  return !!pc && pc.claude === false && pc.codex === false && !addedAccount() && !isLocal(appChoice());
}
const addedAccount = () => (S.st.accounts || []).some((a) => a.name !== "pc") || (S.st.codex_accounts || []).some((a) => a.name !== "pc" && a.ready);

let signInTries = 0, signInTimer = 0;
/** The console asks the programs in the background: read the state again until it knows (a few times, then leave it). */
function watchSignIn() {
  clearTimeout(signInTimer);
  const pc = S.st?.signed_in;
  if (!pc || addedAccount() || (pc.claude !== null && pc.codex !== null) || signInTries >= 10) return;
  signInTimer = setTimeout(() => { signInTries++; readSignIn(); }, 1500);
}
async function readSignIn() {
  try { S.st = await api("/api/state"); } catch { return; }
  drawFirst(); watchSignIn();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && noAccount()) readSignIn(); });  // back from a sign-in elsewhere
/** The header and the home page after the accounts changed. */
function drawFirst() {
  usageRing();
  if (S.view === "chat" && !$("#home").hidden) emptyChat();
}

/** CON-454: the header's button with no account: words in place of empty rings. */
function addAccountButton(b) {
  if (!$("#acct-pop").hidden) popAcct(false);
  if (!$("#usage-pop").hidden) popUsage(false);
  b.className = "button usage-btn add-first";
  b.replaceChildren(icon("plus", 16), h("span", { class: "button-label" }, t("addAccountShort")));
  b.title = t("addAccount"); b.setAttribute("aria-label", t("addAccountShort"));
  for (const a of ["aria-controls", "aria-expanded", "aria-busy"]) b.removeAttribute(a);
}

/** CON-453: the welcome takes the place of the empty chat's words; after Not now one short box stays. thread: never there. */
function drawWelcome(thread) {
  const none = !thread && noAccount(), on = none && !store.get("welcome.off", false), box = $("#welcome"), small = $("#home-account");
  $("#home").classList.toggle("first-run", on);
  box.hidden = !on; small.hidden = !none || on;
  if (on) {
    $("#home .chat-empty h1").textContent = t("welcomeTitle"); $("#home .chat-empty h1").dir = "";
    $("#home .chat-empty .note").textContent = t("welcomeLine");
    const focus = box.contains(document.activeElement) ? document.activeElement.dataset.engine || "" : null;  // a redraw keeps the keyboard's place
    box.replaceChildren(
      h("div", { class: "set-list" },
        setRow("bot", "Claude", "", () => openGuide("claude"), { note: t("welcomeClaude"), "data-engine": "claude" }),
        setRow("code", "Codex", "", () => openGuide("codex"), { note: t("welcomeCodex"), "data-engine": "codex" })),
      button({ class: "small", id: "welcome-skip", onclick: () => { store.set("welcome.off", true); emptyChat(); $("#home-account button")?.focus(); } }, t("welcomeSkip")));
    if (focus !== null) (focus ? box.querySelector(`[data-engine="${focus}"]`) : $("#welcome-skip")).focus({ preventScroll: true });
  } else box.replaceChildren();
  if (small.hidden) small.replaceChildren();
  else if (!small.childElementCount || small.lang !== L.lang) {
    small.lang = L.lang;
    small.replaceChildren(h("span", {}, t("noAccountYet")), button({ class: "small primary", onclick: () => openGuide() }, t("addAccountShort")));
  }
}

/** The one way to the guide: AI accounts with the add form open, on an engine when one was picked. */
function openGuide(engine) {
  if (PANE) { parent.openGuide(engine); return; }  // a thread's pane has no settings
  openAccounts();
  showAdd(engine);
}
/** CON-455: a message with nothing to run on: nothing goes out, the text stays in the box. */
async function askAccount() { if (await ask(t("noAccountSend"), t("addAccountShort"))) openGuide(); }

/* ---- CON-459: the end of the guide ---- */
/** After an add: a new chat takes the default the console has now, then the box says the account is ready. */
function accountReady(provider, name, label = "", note = "") {
  if (!S.cwd) Object.assign(S, { account: S.st.default_account || "pc", codexAccount: S.st.default_codex_account || "pc", engine: prefs.get("engine", "claude") });
  S.guideTab = null;
  const { ready } = accountForms(), codex = provider === "codex";
  Object.assign(ready, { account: { provider, name, label, note }, refused: false, hidden: false });
  renderAccounts(); renderPicks(); chatBar(); drawFirst();
  const first = appChoice() === (codex ? "codex:" + name : name), close = () => { ready.hidden = true; };
  ready.replaceChildren(icon("check", 22),
    h("h3", { class: "set-group-title", tabindex: "-1" }, t("accountReady")),
    h("p", { class: "note" }, t(first ? "accountReadyFirst" : "accountReadyMore", { name: label || name })),
    h("div", { class: "actions start" }, first
      ? button({ class: "primary", onclick: () => { close(); goHome(); $("#input").focus(); } }, t("firstChat"))
      : button({ onclick: close }, t("close"))));
  toBox(ready);
}
/** Claude reads the new account's usage: a refused token (401) shows there first, so the box says it and leads back. */
function readyCheck() {
  const ready = acctForms?.ready, a = ready?.account;
  if (!ready || ready.hidden || ready.refused || a.provider !== "claude") return;
  if (!/answered 401\b/.test(S.usage.find((u) => u.name === a.name)?.error || "")) return;
  ready.refused = true;
  ready.replaceChildren(icon("x", 22),
    h("h3", { class: "set-group-title", tabindex: "-1" }, t("tokenRefused")),
    h("p", { class: "note" }, t("tokenRefusedNote")),
    h("div", { class: "actions start" }, button({ class: "primary", onclick: () => {
      const f = accountForms().add.elements;
      showAdd("claude");
      f.name.value = a.name; f.label.value = a.label; f.note.value = a.note; f.token.focus();
    } }, t("tokenAgain"))));
  toBox(ready);
}

/* ---- CON-456: the terminal's part of the Claude steps ---- */
/** The line for a terminal: with the program's full path when the terminal would not find it by its name. */
function tokenLine() {
  const p = S.programs?.claude, full = p?.found && p.on_path === false && p.path.startsWith("/");
  return (full ? (/^[\w@%+=:,./-]+$/.test(p.path) ? p.path : `'${p.path.replace(/'/g, "'\\''")}'`) : "claude") + " setup-token";
}
/** Under the terminal, in the tab the guide opened: what to do there, and the way back. */
const guideNote = () => [h("span", {}, t("termGuide")), button({ class: "small", onclick: () => openGuide() }, t("termGuideBack"))];
