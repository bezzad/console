/* The Settings page (CON-78): one list of accounts and rows; a row opens its page (chat setup, models, accounts, memory,
   projects, the console, the log). The public address is not here: it is set only with the CLI on the PC (dalan console),
   never from the page itself, so whoever reaches the page cannot widen its own access. */
"use strict";
const MODES = ["default", "auto", "acceptEdits", "plan", "bypassPermissions"];

/* ---- engine / model / effort / permissions: the pickers live in the Chat card, with a summary in the header or session details ---- */
function renderPicks() {
  const m = S.st?.models; if (!m) return;
  const on = enginesOn(m);
  if (!on.includes(S.engine)) S.engine = on[0] || "claude";
  // a chat keeps its own model and effort (an open one, or the new one's own pick); else the local default (CON-75) or the
  // engine's strong model on medium effort, never "default" (CON-419). CON-133: a chat's own model is real even when it is not in the menu
  S.model = S.liveModel || firstModel(S.engine);
  const levels = effortLevels(S.engine, S.model);
  S.effort = S.liveEffort || "medium";
  if (levels.length < 2 || !levels.includes(S.effort)) S.effort = "default";
  // the header shows the app's default for new sessions, in short ("🤖 Claude · opus · high"); never a chat's own pick
  const de = on.includes(prefs.get("engine", "claude")) ? prefs.get("engine", "claude") : on[0] || "claude";
  const dm = firstModel(de);
  const setup = [`${MODE_ICON[prefs.get("mode", "auto")] || ""} ${ENGINE_NAME[de]}`, dm !== "default" && modelLabel(dm)].filter(Boolean).join(" · ");
  $("#top-setup").textContent = setup;
  chatBar(); usageRing();
  if (S.view === "settings") renderModelsCard();
}
function pickChanged() {
  // a chat's model and effort are its own, a new chat's too (CON-142: no default model or effort); a new chat keeps the engine and mode
  S.liveModel = S.model; S.liveEffort = S.effort;
  if (!S.cwd) { prefs.set("engine", S.engine); prefs.set("mode", S.mode); }
  renderPicks();
  if (S.ws) send({ t: "config", engine: S.engine, model: S.model, effort: S.effort, mode: S.mode });
  toast(t("saved"));
}
/** CON-121, CON-183: "Parent defaults": the permissions of new main sessions (kept on the PC). No default model or effort (CON-142). */
function parentPart() {
  const mode = prefs.get("mode", "auto");
  return h("section", { class: "model-section", "data-part": "parent" },
    h("h3", { class: "set-group-title" }, t("parentDefaults")), h("p", { class: "note" }, t("parentDefaultsNote")),
    h("div", { class: "set-box" },
      setField("lock", t("permissions"), t("permsNote"), choice(MODES.map((x) => [x, `${MODE_ICON[x]} ${t("mode_" + x)}`]), mode, async (v) => {
        if (v === "bypassPermissions" && !await ask(t("bypassAsk"), t("mode_bypassPermissions"), true)) { renderModelsCard(); return; }
        prefs.set("mode", v); if (!S.cwd) S.mode = v; renderPicks(); toast(t("saved")); }, { id: "main-mode", "aria-label": t("permissions") }))));
}
/** CON-121, CON-183, CON-378: "Child threads": the switch for threads at all, the engine of a thread whose hand names no model,
    the threads' permissions and the near-limit report (kept on the PC). Routing uses the saved policy. */
function threadPart(m) {
  const d = S.st.thread_defaults || { parallel: true, engine: "claude", mode: "acceptEdits", limit_warn: 90 };
  const engine = enginesOn(m).includes(d.engine) ? d.engine : "claude";
  const save = async (body) => {
    try { S.st = { ...S.st, ...await api("/api/settings", body) }; toast(t("saved")); }
    catch (e) { toast(e.message, "error"); }
    renderModelsCard();
  };
  const warn = h("input", { type: "number", name: "thread_limit_warn", min: 0, max: 100, step: 1, dir: "ltr", "aria-label": t("threadLimitWarn"), value: String(d.limit_warn ?? 90) });
  warn.onchange = () => { const v = Math.round(Number(warn.value)); if (v >= 0 && v <= 100) save({ thread_limit_warn: v }); else { toast(t("badNumber", { min: L.num(0), max: L.num(100) }), "error"); renderModelsCard(); } };
  const [low, high] = d.max_range || [1, 20];  // CON-563: the console's own bounds
  const most = h("input", { type: "number", name: "thread_max", min: low, max: high, step: 1, dir: "ltr", inputmode: "numeric", "aria-label": t("threadMax"), value: String(d.max ?? 3) });
  most.onchange = () => { const v = Number(most.value); if (Number.isInteger(v) && v >= low && v <= high) save({ thread_max: v }); else { toast(t("badNumber", { min: L.num(low), max: L.num(high) }), "error"); renderModelsCard(); } };
  return h("section", { class: "model-section", "data-part": "thread" },
    h("h3", { class: "set-group-title" }, t("childThreads")), h("p", { class: "note" }, t("threadSetupNote")),
    h("div", { class: "set-box" },
      setSwitch("threads", "threads", "threadsOn", "threadsOnNote", d.parallel !== false, (box) => save({ threads: box.checked })),
      setField("chart", t("threadMax"), t("threadMaxNote"), h("span", { class: "set-unit" }, most)),
      setField("bot", t("engine"), t("threadEngineNote"), choice([["claude", "Claude"], ["codex", "Codex"]].filter(([e]) => enginesOn(m).includes(e)), engine,
        (v) => save({ thread_engine: v }), { id: "thread-engine", "aria-label": t("engine") })),
      setField("lock", t("permissions"), t("threadPermsNote"), choice(MODES.map((x) => [x, `${MODE_ICON[x]} ${t("mode_" + x)}`]), d.mode, async (v) => {
        if (v === "bypassPermissions" && !await ask(t("bypassAsk"), t("mode_bypassPermissions"), true)) { renderModelsCard(); return; }
        save({ thread_mode: v }); }, { id: "thread-mode", "aria-label": t("permissions"), disabled: engine !== "claude" })),
      setField("chart", t("threadLimitWarn"), t("threadLimitWarnNote"), h("span", { class: "set-unit" }, warn, h("span", {}, "%")))));
}

/* ---- CON-74: Models: which engines and models the pickers offer; kept on the PC, so every device sees the same ---- */
/** The engines a new chat can use: on in ⚙︎ Models, and Codex only when installed. */
function enginesOn(m) {
  const off = m.engines_off || [];
  return ["claude", "codex"].filter((e) => !off.includes(e) && (e !== "codex" || m.codex_installed));
}
let modelFilter = "";
async function saveModels(body, focusKey) {
  try {
    S.st = { ...S.st, ...await api("/api/settings", body) };
    renderPicks(); renderModelsCard(); toast(t("saved"));
    if ("quota_low" in body) renderAccounts();
  } catch (e) { toast(e.message, "error"); renderModelsCard(); }
  if (focusKey) $(`#card-models [data-key="${CSS.escape(focusKey)}"]`)?.focus();
}
/** CON-414. Edit a single rule at a time. Keep rule order, including project-specific preferences. */
function routePolicy(models) {
  const p = S.st.routing;
  if (!p) return [];
  const ids = [...new Set([...models.claude, ...models.codex])].filter(x => x !== "default");
  const tiers = ["cheap", "standard", "strong"].map(x => [x, t("route_" + x)]);
  const any = ["", t("routeAny")];
  const options = xs => xs.map(x => [x, x]);
  const named = (prefix, xs) => xs.map(x => [x, t(prefix + x)]);
  const save = (key, value) => saveModels({ [key]: value }, "routing");
  const numeric = (key, range) => {
    const label = t("route_" + key);
    const input = h("input", { type: "number", min: range[0], max: range[1], step: 1, name: key,
      dir: "ltr", "aria-label": label, required: true, value: String(p[key]) });
    input.onchange = () => { if (input.reportValidity()) save(key, input.valueAsNumber); };
    return setField("chart", label, "", h("span", { class: "set-unit" }, input));
  };
  const section = (name, ...children) => h("details", { class: "route-section", open: S.routeSection === name,
    ontoggle: e => { if (e.target.open) S.routeSection = name; else if (S.routeSection === name) S.routeSection = ""; } },
    h("summary", {}, t(name)), ...children);
  const ruleList = h("div", { class: "route-lines" });
  const projects = (S.st.projects || []).map(x => x.name);
  if (!projects.includes(S.routeProject)) S.routeProject = "";
  const renderRules = () => {
    const project = S.routeProject, list = (project ? p.project_route_rules[project] : p.route_rules) || [];
    const update = rows => project ? save("project_route_rules", { ...p.project_route_rules, [project]: rows }) : save("route_rules", rows);
    const rule = (r, i) => h("div", { class: "route-rule" },
      h("bdi", {}, [r.category === "*" ? t("routeAny") : t("cat_" + r.category), t("route_" + r.mode), r.engine, r.model,
        r.need && t("skill_" + r.need), r.tier && t("route_" + r.tier)].filter(Boolean).join(" · ")),
      iconButton("trash", t("remove"), () => update(list.filter((_, j) => i !== j))));
    const draft = { category: "*", mode: "preferred" };
    const pick = (key, label, opts) => field(t(label), choice(opts, draft[key] || "", v => { draft[key] = v; }));
    ruleList.replaceChildren(...list.map(rule), h("div", { class: "route-fields" },
      pick("category", "routeCategory", [["*", t("routeAny")], ...named("cat_", p.categories)]),
      pick("mode", "routeMode", [["preferred", t("route_preferred")], ["required", t("route_required")]]),
      pick("engine", "engine", [any, ...options(["claude", "codex"])]), pick("model", "routeModel", [any, ...options(ids)]),
      pick("tier", "routeTier", [any, ...tiers]), pick("need", "routeSkill", [any, ...named("skill_", p.skills)])),
      button({ class: "small", onclick: () => update([...list, draft]) }, t("add")));
  };
  renderRules();
  const ratings = h("div", { class: "route-lines" });
  const rate = id => {
    if (!id) return;
    const checks = p.skills.map(skill => {
      const box = h("input", { type: "checkbox", value: skill, checked: (p.model_caps[id] || p.effective?.[id]?.skills || []).includes(skill) });
      return h("label", { class: "check" }, box, h("span", {}, t("skill_" + skill)));
    });
    const tier = choice([["", t("routeUnrated")], ...tiers], p.model_tiers[id] ?? p.effective?.[id]?.tier ?? "", () => {});
    ratings.replaceChildren(field(t("routeTier"), tier), h("p", { class: "note" }, t("routeVerify")),
      h("div", { class: "route-fields" }, ...checks), button({ class: "small", onclick: () => {
        const skills = [...ratings.querySelectorAll("input:checked")].map(x => x.value);
        saveModels({ model_tiers: { ...p.model_tiers, [id]: tier.value }, model_caps: { ...p.model_caps, [id]: skills } }, "routing");
      } }, t("save")));
  };
  rate(ids[0]);
  return [h("details", { class: "route-policy model-section", open: !!S.routePolicy,
    ontoggle: e => { S.routePolicy = e.target.open; } },
    h("summary", { "data-key": "routing" }, t("routing")),
    h("div", { class: "set-box" },
      setSwitch("threads", "route_auto", "routeAuto", "routeAutoNote", p.route_auto, box => save("route_auto", box.checked)),
      setField("bot", t("routeMissing"), "", choice(tiers, p.route_missing, v => save("route_missing", v), { "aria-label": t("routeMissing") }))),
    section("routeRules", field(t("routeScope"), choice([["", t("routeGlobal")], ...options(projects)], S.routeProject,
      v => { S.routeProject = v; renderRules(); })), ruleList),
    section("routeRatings", field(t("routeModel"), choice(options(ids), ids[0], rate)), ratings),
    section("routeQuota", h("div", { class: "set-box" },
      ...Object.entries(p.ranges).map(([key, range]) => numeric(key, range)))))];
}

/* ---- CON-553: the model lists come from each account's own program: when they were read, how a read goes, what failed ---- */
let modelsPoll = 0;
const MODELS_WHY = ["signed_out", "failed", "timeout", "no_codex", "stale", "partial", "empty", "unsupported", "api_key"];
/** The lists again from the console, each second while a read runs; at the end a toast says what is new. */
async function followModels(before) {
  clearTimeout(modelsPoll); modelsPoll = 0;
  try { S.st.models = await api("/api/models"); }
  catch (e) { toast(e.message, "error"); if (S.st.models.refresh) S.st.models.refresh.running = false; drawModelsStatus(); return; }
  if (!S.st.models.refresh?.running) {
    const { failed = [], at = {} } = S.st.models.refresh || {}, fresh = listedModels().filter((m) => !before.includes(m)).length;
    renderPicks();
    if (!failed.length && !Object.keys(at).length) toast(t("modelsNobody"), "info");
    else toast(fresh ? t("modelsNew", { n: L.num(fresh) }) : t(failed.length ? "modelsSome" : "modelsFresh"), failed.length ? "info" : "ok");
    return;
  }
  drawModelsStatus();
  modelsPoll = setTimeout(() => followModels(before), 1000);
}
const listedModels = () => { const all = S.st.models.all || S.st.models; return [...all.claude, ...all.codex]; };
async function refreshModels() {
  const before = listedModels();
  S.st.models.refresh = { at: {}, failed: [], ...S.st.models.refresh, running: true, done: 0, total: 0 };
  drawModelsStatus();
  try { S.st.models = await api("/api/models/refresh", {}); }
  catch (e) { S.st.models.refresh.running = false; drawModelsStatus(); toast(e.message, "error"); return; }
  followModels(before);
}
/** Draws the button and the words beside it in place: the switches of the page keep the focus while a read runs. */
function drawModelsStatus() {
  const b = $("#models-refresh"), status = $("#models-status"), list = $("#card-models .models-failed"); if (!b) return;
  const r = S.st.models.refresh || {}, engines = ["claude", "codex"].filter((e) => r.at?.[e]);
  b.disabled = !!r.running; b.classList.toggle("busy", !!r.running); b.setAttribute("aria-busy", String(!!r.running));
  status.textContent = r.running ? t(r.total ? "modelsReading" : "modelsAsking", { n: L.num(r.done || 0), m: L.num(r.total || 0) })
    : engines.length ? t("modelsAt", { list: engines.map((e) => `\u2068${ENGINE_NAME[e]}\u2069 ${whenText(r.at[e])}`.replaceAll(" ", "\u00a0")).join(" · ") }) : t("modelsNever");
  list.hidden = r.running || !r.failed?.length;
  list.replaceChildren(...(r.failed || []).map((f) => {
    const name = (f.engine === "codex" ? codexLabel : acctLabel)(f.account), engine = ENGINE_NAME[f.engine];
    return h("p", { class: "note bad" }, h("bdi", {}, name === engine ? name : `${name} (${engine})`), ": ", t(MODELS_WHY.includes(f.why) ? "modelsWhy_" + f.why : "modelsWhy_failed"));
  }));
}
function modelsRefresh() {
  // the daily read runs, or another page's: follow it too
  if (S.st.models.refresh?.running && !modelsPoll) modelsPoll = setTimeout(() => followModels(listedModels()), 1000);
  return [h("div", { class: "models-refresh" },
    h("p", { id: "models-status", class: "note", role: "status" }),
    button({ type: "button", id: "models-refresh", class: "small update-btn", "data-icon": "refresh", onclick: refreshModels }, t("modelsRefresh"))),
  h("div", { class: "models-failed" })];
}

function renderModelsCard() {
  const el = $("#card-models"); if (!el) return;
  const m = S.st.models, all = m.all || { claude: m.claude, codex: m.codex }, custom = m.custom || { claude: [], codex: [] };
  const off = m.off || { claude: [], codex: [] }, enginesOff = m.engines_off || [];
  const isLocal = (x) => x.startsWith("ollama:"), real = (x) => x !== "default";  // CON-419
  // a part per engine: the local models run through Claude but are turned on and off as their own engine
  const parts = [
    { id: "claude", name: "Claude", list: all.claude.filter((x) => real(x) && !isLocal(x)), custom: true },
    { id: "ollama", name: t("localModels"), list: all.claude.filter(isLocal), custom: false, store: "claude" },
    { id: "codex", name: "Codex", list: all.codex.filter(real), custom: true },
  ].filter((p) => p.id === "claude" || (p.id === "ollama" ? p.list.length > 0 : m.codex_installed));
  const offOf = (p) => off[p.store || p.id] || [];
  // CON-294: Claude and the local models share one store: a part's change keeps the other part's offs
  const setOff = (p, ids) => ({ models_off: { ...off, [p.store || p.id]: [...new Set([...offOf(p).filter((x) => !p.list.includes(x)), ...ids])] } });
  const matches = (x) => !modelFilter || x.toLowerCase().includes(modelFilter.toLowerCase()) || modelLabel(x).toLowerCase().includes(modelFilter.toLowerCase());
  const part = (p) => {
    const engineOn = !enginesOff.includes(p.id), offs = offOf(p);
    const onCount = p.list.filter((x) => !offs.includes(x)).length;
    const engineBox = h("input", { type: "checkbox", class: "switch", "data-key": "engine:" + p.id, "aria-label": t("engineOn", { engine: p.name }), onchange: () =>
      saveModels({ engines_off: engineBox.checked ? enginesOff.filter((x) => x !== p.id) : [...enginesOff, p.id] }, "engine:" + p.id) });
    engineBox.checked = engineOn;
    const allOff = p.list.length > 0 && p.list.every((x) => offs.includes(x));
    const row = (x) => {
      const key = `model:${p.id}:${x}`;
      const box = h("input", { type: "checkbox", class: "switch", "data-key": key, "aria-label": modelLabel(x), disabled: !engineOn, onchange: () =>
        saveModels(setOff(p, box.checked ? offs.filter((y) => y !== x) : [...offs, x]), key) });
      box.checked = !offs.includes(x);
      return h("div", { class: "model-row", "data-model": x, hidden: !matches(x) },
        h("span", { class: "model-name" }, h("bdi", {}, modelLabel(x)), x !== modelLabel(x) && h("small", { class: "mono", dir: "ltr" }, x)),
        p.custom && custom[p.id].includes(x) && iconButton("trash", t("removeModel"), () =>
          // CON-295: a removed model stays off, so the engine offering it later never turns it on again
          saveModels({ [p.id + "_models"]: custom[p.id].filter((y) => y !== x), ...setOff(p, [...offs.filter((y) => y !== x), x]) }), "danger"),
        h("label", { class: "check" }, box));
    };
    const input = h("input", { name: "model-" + p.id, dir: "ltr", required: true, maxlength: 80, placeholder: p.id === "codex" ? "gpt-6.2-sol" : "claude-opus-5-5", "aria-label": t("customModel") });
    const form = p.custom && h("form", { class: "inline-form", onsubmit: (e) => {
      e.preventDefault(); const id = input.value.trim(); if (!id) return;
      saveModels({ [p.id + "_models"]: [...custom[p.id].filter((y) => y !== id), id] }, `model:${p.id}:${id}`);
    } }, field(t("customModel"), input), button({ type: "submit", "data-icon": "plus" }, t("add")));
    return h("section", { class: "model-part", "data-engine": p.id },
      h("div", { class: "model-head" },
        h("h3", { class: "model-engine" }, p.name),
        h("small", { class: "note" }, t("modelsOn", { n: L.num(onCount), m: L.num(p.list.length) })),
        p.list.length > 0 && button({ class: "small", disabled: !engineOn, onclick: () => saveModels(setOff(p, allOff ? [] : p.list)) },
          t(allOff ? "allModelsOn" : "allModelsOff")),
        h("label", { class: "check" }, h("span", {}, t("engineSwitch")), engineBox)),
      h("div", { class: "model-list" }, ...p.list.map(row)),
      form);
  };
  const filter = h("input", { type: "search", name: "model-filter", dir: "auto", value: modelFilter, placeholder: t("filterModels"), "aria-label": t("filterModels"), oninput: () => {
    modelFilter = filter.value;
    $$("#card-models .model-row").forEach((r) => (r.hidden = !matches(r.dataset.model)));
  } });
  el.replaceChildren(pageHead(t("models")), parentPart(), threadPart(m), ...routePolicy(m),
    h("section", { class: "model-section" }, h("h3", { class: "set-group-title" }, t("availableModels")), h("p", { class: "note" }, t("modelsNote")), ...modelsRefresh(), filter, ...parts.map(part)));
  drawModelsStatus();
  drawIcons(el);
}

/* ---- AI accounts (CON-239 to CON-242, the approved prototype): Claude and Codex cards in one grid, never "pc" (CON-302),
   in the owner's order with a grip each (CON-303); a card's pick is
   the default of new conversations for its provider; the add and edit forms are cards under the grid ---- */
/* The forms are built once and only re-attached: the usage refresh redraws the card every 20 s, and a rebuilt form lost
   its text and closed under the owner's fingers. */
let acctForms = null;
/* CON-448: the plan end the owner typed. Days are counted as whole calendar days of this device (day numbers in UTC, so no
   clock change moves them); a repeat counts from the typed date, and a month without that day uses its last one. */
const DAY = 86400e3;
function planOf(a, now = new Date()) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(a.plan_end || ""); if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
  const at = (k) => Date.UTC(y, mo + k, Math.min(d, new Date(Date.UTC(y, mo + k + 1, 0)).getUTCDate())) / DAY;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
  const step = { month: 1, year: 12 }[a.plan_repeat];
  let k = 0;
  if (step && at(0) < today) {
    k = Math.floor(((now.getFullYear() - y) * 12 + now.getMonth() - mo) / step) * step;
    if (at(k) < today) k += step;
  }
  return { day: at(k), left: at(k) - today, next: k > 0, today };
}
/** A day number in the page's calendar and digits; the year only when it is not this year. */
function planDate(day, today) {
  const say = (n, o) => new Date(n * DAY).toLocaleDateString(L.lang === "fa" ? "fa-IR" : "en-GB", { ...o, timeZone: "UTC" });
  const year = say(day, { year: "numeric" }) !== say(today, { year: "numeric" });
  return say(day, { day: "numeric", month: "long", ...(year && { year: "numeric" }) });
}
/** CON-448, CON-449: a card's line: the date, the days left and who entered it; from the warning day on also in words. */
function planLine(a) {
  const p = planOf(a);
  if (!p) return h("p", { class: "note acct-plan" }, icon("calendar", 16), h("span", {}, t("planNone")));
  const from = S.st?.plan_warn_days ?? 7, warn = from > 0 && p.left <= from, d = planDate(p.day, p.today);
  const whole = (s) => s.replaceAll(" ", "\u00a0");  // "6 days left" never breaks over two lines
  const words = p.left < 0 ? [t("planEnded"), d]
    : [warn && t("planSoon"), t(p.next ? "planNext" : "planEnds", { d }), whole(p.left > 1 ? t("planDays", { n: L.num(p.left) }) : t(p.left ? "planDay" : "planToday"))];
  return h("p", { class: "note acct-plan" + (warn ? " warn" : "") }, icon(warn ? "gauge" : "calendar", 16), h("span", {}, [...words, whole(t("planByYou"))].filter(Boolean).join(" · ")));
}
/** CON-450: the button to the provider's own plan page: the set address as it is, nothing of the account in it; null
 *  without a plan (an API key) or an address. */
function planPage(provider, a) {
  const url = a.has_plan && S.st?.plan_pages?.[provider];
  return url ? outLink(url, t("planPage"), { class: "plan-page", "aria-label": `${t("planPage")}: ${a.label || a.name}` }) : null;
}
/** CON-464: the button to Claude's own usage page, beside the plan page's; the console reads nothing from it. */
function usagePage(a) {
  const url = a.has_plan && S.st?.usage_page_claude;
  return url && installedApp() ? usageCopy(a, url) : url ? outLink(url, t("usagePage"), { class: "usage-page", "aria-label": `${t("usagePage")}: ${a.label || a.name}` }) : null;
}
/** CON-477: in the installed app Claude refuses the login of the app's own browser: the button copies the address, and the
 *  note says where to open it. A refused copy shows the address, selected; it stays when the card is drawn again. */
const usageShown = new Set();
function usageCopy(a, url, ios = onIos()) {
  const address = h("code", { class: "program-cmd usage-url", dir: "ltr", tabindex: 0, hidden: !usageShown.has(a.name) }, url);
  const copy = async () => {
    if (await copyText(url)) { toast(t("copied")); return; }
    usageShown.add(a.name); address.hidden = false;
    address.focus({ preventScroll: true }); getSelection().selectAllChildren(address);
    toast(t("copyFailed"), "error");
  };
  return h("div", { class: "usage-copy" },
    button({ class: "small", "aria-label": `${t("usageCopy")}: ${url} · ${a.label || a.name}`, onclick: copy }, icon("copy", 14), t("usageCopy")),
    h("small", { class: "note" }, t(ios ? "usageCopyIos" : "usageCopyOther")), address);
}
/** A number the owner sets on this page (kept on the PC): its words, its field with the unit; saved when it is valid. */
function accountNumber(key, iconName, label, note, unit, max, start) {
  const input = h("input", { type: "number", name: key, min: 0, max, step: 1, required: true, dir: "ltr", "aria-label": label, value: String(S.st[key] ?? start) });
  input.onchange = async () => {
    if (!input.reportValidity()) return;
    try { S.st = { ...S.st, ...await api("/api/settings", { [key]: input.valueAsNumber }) }; toast(t("saved")); }
    catch (e) { toast(e.message, "error"); }
    renderAccounts();
  };
  return setField(iconName, label, note, h("span", { class: "set-unit" }, input, h("span", {}, unit)));
}
/** CON-449: from how many days before the end the cards warn. CON-462: from how many hours before a free Codex reset expires the console says so. */
const warnRows = (codex) => h("div", { class: "set-box" },
  accountNumber("plan_warn_days", "calendar", t("planWarn"), t("planWarnNote"), t("daysUnit"), 60, 7),
  codex ? accountNumber("codex_reset_notice", "refresh", t("resetWarn"), t("resetWarnNote"), t("hoursUnit"), 720, 24) : null);

/* ---- CON-461 to CON-463: the free resets Codex gives an account (never Claude's: the console does not read them) ---- */
/** The free resets of a Codex account that are known now: {count, expires_at?, redeem}, or null. */
function resetsOf(name) {
  const r = usageOf("codex", name)?.resets;
  return r?.count > 0 && !(Date.parse(r.expires_at) <= Date.now()) ? r : null;
}
/** A time in the page's digits and calendar: the hour, with the date when it is not today. */
function whenText(iso) {
  const at = Date.parse(iso) / 1000, d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return hourOf(at);
  const day = (n) => Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / DAY;
  return planDate(day(d), day(now)) + " " + hourOf(at);
}
const resetCount = (n) => t(n === 1 ? "resetOne" : "resetMany", { n: L.num(n) });
/** CON-461: "2 free resets · one until 2 January 11:29": one of several, as Codex may not list them all. */
function resetLine(r) {
  const until = r.expires_at && t(r.count === 1 ? "resetUntil" : "resetOneUntil", { t: whenText(r.expires_at) });
  return h("p", { class: "note acct-plan acct-reset" }, icon("refresh", 16), h("span", {}, [resetCount(r.count), until].filter(Boolean).join(" · ")));
}
const resetName = (name) => "\u2068" + codexLabel(name) + "\u2069";  // its own direction: the quotes around a Latin name stay in place in Persian
const resetRuns = new Set();    // the accounts whose reset runs now, till their usage was read again
const resetPress = new Map();   // account → the id of a press whose end is not known: the next press is the same request
const RESET_END = { reset: ["resetDone", "ok"], alreadyRedeemed: ["resetAlready", "ok"], nothingToReset: ["resetNothing", "info"], noCredit: ["resetNone", "error"] };
/** CON-463: asks, then sends one request for one press; only this button does it. */
async function useReset(name) {
  const label = resetName(name), pct = (key) => { const n = usedOf(name, key, "codex"); return n == null ? t("usageUnavailable") : L.num(n) + (L.lang === "fa" ? "٪" : "%"); };
  if (resetRuns.has(name) || !await ask([t("resetAsk", { name: label }), t("resetAskUsed", { h: pct("five_hour"), w: pct("seven_day") }), t("resetAskUndo")], t("resetUse"), true)) return;
  if (resetRuns.has(name)) return;
  if (!resetPress.has(name)) resetPress.set(name, crypto.randomUUID());
  resetRuns.add(name); renderAccounts();
  try {
    const r = await api("/api/codex-accounts/reset", { name, press: resetPress.get(name), confirm: true }), end = RESET_END[r.outcome];
    if (end) resetPress.delete(name);
    if (end) toast(t(end[0], { name: label }), end[1]);
    else if (r.outcome === "busy") toast(t("resetBusy"), "info");
    else toast(t(r.outcome === "refused" ? "resetRefused" : "resetUnknown"), "error");
  } catch (e) { toast(e instanceof TypeError || /^HTTP 5/.test(e.message) ? t("resetUnknown") : e.message, "error"); }  // no answer: it may have worked
  await loadCodexUsage(true);
  resetRuns.delete(name); renderAccounts();
}
function resetButton(name) {
  const runs = resetRuns.has(name);
  return button({ class: "small use-reset", disabled: runs, "aria-busy": String(runs), onclick: () => useReset(name) }, icon("refresh", 14), t(runs ? "resetRuns" : "resetUse"));
}
/** CON-462: the notice before a free reset expires, on every page till the owner closes it; the closed ones are kept on the PC. */
let resetNotices = [];
async function loadResetNotices() {
  if (PANE || document.hidden || !S.st || !codexThere()) return;
  try { const { notices = [] } = await api("/api/codex-resets"); if (JSON.stringify(notices) === JSON.stringify(resetNotices)) return; resetNotices = notices; } catch { return; }
  drawResetNotices();
}
function drawResetNotices() {
  const box = $("#reset-notices"); box.hidden = !resetNotices.length;
  box.replaceChildren(...resetNotices.map((n) => h("div", { class: "reset-notice" }, icon("refresh", 16),
    h("span", { class: "reset-notice-text" }, t(n.count === 1 ? "resetSoon" : "resetSoonMany", { n: L.num(n.count), name: resetName(n.name), t: whenText(n.expires_at) })),
    button({ class: "small", onclick: openAccounts }, t("accounts")),
    iconButton("x", t("close"), async () => {
      resetNotices = resetNotices.filter((x) => x !== n); drawResetNotices();
      try { await api("/api/codex-resets/seen", { keys: n.keys }); } catch (e) { toast(e.message, "error"); }
    }))));
}
/** CON-447: the owner is in a field of this page: the usage refresh waits, a redraw would close the date picker. */
const acctTyping = () => !!document.activeElement?.closest?.("#card-accounts :is(.acct-form, .set-unit, .usage-url)");
/** The numbered steps of the guide (CON-456, CON-458): a title and its parts each; a hidden step has no number. */
const guideSteps = (...items) => h("ol", { class: "guide-steps", role: "list" }, ...items);
const guideStep = (name, title, ...parts) => h("li", { "data-step": name }, h("b", { class: "guide-title" }, title), ...parts);
const copyButton = (text) => iconButton("copy", t("copy"), async () => { const ok = await copyText(text()); toast(t(ok ? "copied" : "copyFailed"), ok ? "info" : "error"); });
/** A field with its own error line under it: say(text) shows it and moves there, say("") clears it. */
function checkedField(id, label, input, note) {
  const why = h("small", { class: "note bad", id: id + "-error", hidden: true }), help = note && h("small", { class: "note", id: id + "-note" }, note);
  input.setAttribute("aria-describedby", (help ? id + "-note " : "") + id + "-error");
  const say = (text) => {
    why.textContent = text; why.hidden = !text;
    if (text) { input.setAttribute("aria-invalid", "true"); toast(text, "error"); input.focus(); } else input.removeAttribute("aria-invalid");
  };
  input.addEventListener("input", () => say(""));
  return { box: h("div", { class: "field-box" }, field(label, input), why, help), say };
}
/** CON-457: the token in a pasted text: cleaned as a whole, else its own paragraph of a copied terminal screen. */
function tokenIn(text) {
  const from = text.slice(Math.max(0, text.indexOf("sk-ant-"))), whole = cleanToken(from);
  return TOKEN_RE.test(whole) ? whole : cleanToken(from.split(/\r?\n[ \t]*\r?\n/)[0]);
}
const TOKEN_RE = /^sk-ant-[\w-]{20,}$/;
const cleanToken = (text) => text.replace(/[\s\p{Cf}]+/gu, "").replace(/[\u2010-\u2015\u2212]/g, "-");
/** The add form is built once and keeps what is typed through every redraw; a new language builds it again. */
function dropAccountForms() { if (acctForms) { clearTimeout(acctForms.login.timer); acctForms.login.job = null; } acctForms = null; }
/** Moves to the title of a form or box of the guide: its top at the top of the page, and a reader starts there. */
function toBox(box) { box.querySelector("h3").focus({ preventScroll: true }); box.scrollIntoView({ block: "start" }); }
/** Opens the add form at its title, as it was left; engine: the picked one. */
function showAdd(engine) {
  const { add, edit, login, ready } = accountForms();
  if (!login.hidden && engine !== "claude") { toBox(login); return; }  // a sign-in is waiting: go on with it
  edit.hidden = ready.hidden = true; add.hidden = false;
  if (engine) add.elements.provider.value = engine;
  add.sync(); toBox(add);
}
function accountForms() {
  if (acctForms) return acctForms;
  const token = h("input", { name: "token", dir: "ltr", type: "password", autocomplete: "off", placeholder: "sk-ant-oat01-…" });
  token.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text/plain"); if (!text) return;
    e.preventDefault(); token.value = tokenIn(text); token.dispatchEvent(new Event("input"));
  });
  token.addEventListener("input", () => { const clean = cleanToken(token.value); if (clean !== token.value) token.value = clean; });
  const tokenField = checkedField("token", t("token"), token, t("tokenNote")), keyField = tokenField.box;
  keyField.classList.add("span-2"); keyField.dataset.for = "claude";
  const nameField = checkedField("name", t("accountName"), h("input", { name: "name", dir: "ltr", required: true, autocomplete: "off", placeholder: "personal" }));
  const codexKey = h("div", { class: "span-2", "data-for": "codex-key", hidden: true },
    field(t("codexKey"), h("input", { name: "key", dir: "ltr", type: "password", autocomplete: "off", placeholder: "sk-…" }), t("codexKeyNote")));
  const way = h("div", { "data-for": "codex", hidden: true }, field(t("codexWay"), choice([["chatgpt", t("codexWayChatgpt")], ["key", t("codexWayKey")]], "chatgpt", () => sync(), { name: "way" })));
  const provider = choice([["claude", "Claude"], ["codex", "Codex"]], "claude", () => sync(), { name: "provider" });
  const program = guideStep("program", "", h("div", { id: "acct-form-program", hidden: true })); program.hidden = true;
  const line = h("code", { class: "program-cmd", dir: "ltr" });
  const term = button({ class: "small guide-term", onclick: () => typeInNewTab(tokenLine()) }, icon("terminal", 16), t("guideTerm"));
  const run = guideStep("run", t("stepRun"), h("p", { class: "note" }, t("stepRunText")),
    h("div", { class: "guide-cmd" }, line, copyButton(tokenLine)),
    h("div", { class: "guide-act" }, term, h("small", { class: "note" }, t("guideTermNote"))),
    h("p", { class: "note" }, t("stepRunPlan")));
  const approve = guideStep("approve", t("stepApprove"), h("p", { class: "note" }, t("stepApproveText")));
  const detailsNote = h("p", { class: "note" }, t("stepPasteText"));
  const details = guideStep("details", "", detailsNote, h("div", { class: "form-grid" }, keyField, nameField.box,
    field(t("accountLabel"), h("input", { name: "label", dir: "auto", maxlength: 80, autocomplete: "off" })),
    h("div", { class: "span-2" }, field(t("accountNote"), h("input", { name: "note", dir: "auto", maxlength: 200, autocomplete: "off" }))), way, codexKey));
  const signin = guideStep("signin", t("stepSignIn"), h("p", { class: "note" }, t("stepSignInText")));
  const submit = button({ type: "submit", class: "primary" }, t("add"));
  const sync = () => {  // the steps and fields that belong to the picked provider
    const codex = add.elements.provider.value === "codex", viaKey = add.elements.way.value === "key";
    keyField.hidden = detailsNote.hidden = run.hidden = approve.hidden = codex; token.required = !codex;
    way.hidden = !codex; codexKey.hidden = !codex || !viaKey; add.elements.key.required = codex && viaKey;
    signin.hidden = !codex || viaKey;
    details.querySelector(".guide-title").textContent = t(codex ? "stepName" : "stepPaste");
    submit.querySelector(".button-label").textContent = t(signin.hidden ? "add" : "signIn");
    term.parentElement.hidden = !S.st?.shell_enabled;
    drawPrograms();  // CON-283: the picked provider's program, when it is not on this PC
  };
  const empty = () => { add.reset(); nameField.say(""); tokenField.say(""); sync(); add.hidden = true; };  // CON-457: nothing of the token stays
  const add = h("form", { class: "add-form acct-form", hidden: true, onsubmit: async (e) => {
    e.preventDefault();
    const f = add.elements, codex = f.provider.value === "codex", name = f.name.value.trim(), label = f.label.value.trim(), note = f.note.value.trim();
    if (S.programs?.[f.provider.value]?.found === false) {  // CON-283: install it first; the form goes on after it
      toast(t("programFirst", { name: PROGRAM_NAME[f.provider.value] }), "error"); add.querySelector(".program-install")?.focus(); return;
    }
    if (!/^[\p{L}\p{Mn}\p{Nd}\p{Pc}.-]{1,40}$/u.test(name) || name === "pc") { nameField.say(t("nameBad")); return; }
    if (codex && (S.st.codex_accounts || []).some((a) => a.name === name)) { nameField.say(t("nameTaken")); return; }
    if (!codex && !TOKEN_RE.test(f.token.value)) { tokenField.say(t("tokenBad")); return; }
    submit.disabled = true;
    try {
      if (!codex) {
        S.st = { ...S.st, ...await api("/api/accounts/add", { name, label, note, token: f.token.value }) };
        empty(); toast(t("accountAdded")); accountReady("claude", name, label, note); loadUsage(true);
      } else {
        const way = f.way.value;
        const r = await api("/api/codex-accounts/add", { name, label, note, way, key: way === "key" ? f.key.value : "" });
        if (way === "key") { S.st = { ...S.st, ...r }; empty(); toast(t("accountAdded")); accountReady("codex", name, label, note); }
        else { add.hidden = true; showLogin({ name, label, note }, r); }
      }
    } catch (err) { toast(err.message, "error"); }
    finally { submit.disabled = false; }
  } },
    h("h3", { class: "set-group-title", tabindex: "-1" }, t("addAccount")),
    h("div", { class: "form-grid" }, field(t("provider"), provider)),
    guideSteps(program, run, approve, details, signin),
    h("div", { class: "actions" }, submit, button({ type: "button", onclick: () => { empty(); drawPrograms(); } }, t("cancel"))));
  Object.assign(add, { sync, empty, program, line });
  // CON-447: the plan end; the browser's date field is Gregorian, so in Persian the Solar Hijri date is under it
  const planEnd = h("input", { type: "date", name: "plan_end", min: "2000-01-01", max: "2099-12-31", dir: "ltr", "aria-label": t("planEnd"), oninput: () => planSync() });
  const planRepeat = choice(["", "month", "year"].map((v) => [v, t("planRepeat_" + v)]), "", () => {}, { name: "plan_repeat" });
  const planLocal = h("small", { class: "note" });
  const planSite = h("div", { class: "span-2 plan-site", hidden: true });  // CON-450: filled for the account in the form
  const planSync = () => {
    const p = L.lang === "fa" && planOf({ plan_end: planEnd.value });
    planLocal.textContent = p ? t("planLocal", { d: planDate(p.day, p.today) }) : ""; planLocal.hidden = !p;
    const none = !planEnd.value && !planEnd.validity.badInput;  // a half typed date is empty too, and keeps its repeat
    planRepeat.disabled = none; if (none) planRepeat.value = "";
  };
  const edit = h("form", { class: "add-form edit-form acct-form", hidden: true, onsubmit: async (e) => {
    e.preventDefault();
    const codex = edit.dataset.provider === "codex";
    try {
      S.st = { ...S.st, ...await api(codex ? "/api/codex-accounts/edit" : "/api/accounts/edit", { name: edit.dataset.name, label: edit.elements.label.value.trim(), note: edit.elements.note.value.trim(), plan_end: planEnd.value, plan_repeat: planRepeat.value }) };
      edit.hidden = true; toast(t("saved")); renderAccounts();
    } catch (err) { toast(err.message, "error"); }
  } },
    h("h3", { class: "set-group-title" }, t("editAccount"), " ", h("bdi", { class: "edit-title", dir: "auto" })),
    h("div", { class: "form-grid" },
      field(t("accountLabel"), h("input", { name: "label", dir: "auto", maxlength: 80, autocomplete: "off" })),
      field(t("accountNote"), h("input", { name: "note", dir: "auto", maxlength: 200, autocomplete: "off" })),
      h("div", { class: "field" }, h("span", { class: "field-label" }, t("planEnd")),
        h("span", { class: "plan-date" }, planEnd, iconButton("x", t("planClear"), () => { planEnd.value = ""; planSync(); planEnd.focus(); })), planLocal),
      field(t("planRepeat"), planRepeat, t("planRepeatNote")), planSite),
    h("div", { class: "actions" },
      button({ type: "submit", class: "primary" }, t("save")),
      button({ type: "button", onclick: () => { edit.hidden = true; } }, t("cancel"))));
  const login = h("div", { class: "login-box", hidden: true }), ready = h("div", { class: "login-box account-ready", hidden: true });
  acctForms = { add, edit, login, ready, planSync, planSite };
  sync(); resumeLogin();
  return acctForms;
}
// CON-570: the owner can go straight from either minimum to its field.
function quotaLimits() {
  const thread = S.st.routing?.quota_low, gateway = S.st.gateway_quota_min;
  if (thread == null || gateway == null) return null;
  const shortcut = (key, value, onclick) => button({ class: "small", onclick },
    t(key), h("bdi", { dir: "ltr" }, "≥ " + pctText(value)));
  return h("div", { class: "acct-links quota-limits", role: "group", "aria-label": t("quotaLimits") },
    shortcut("threads", thread, () => {
      S.routePolicy = true;
      S.routeSection = "routeQuota";
      renderModelsCard();
      openSetPage("models");
      $('#card-models [name="quota_low"]')?.scrollIntoView({ block: "center" });
    }),
    shortcut("quotaGateway", gateway, () => { S.focusGatewayQuota = true; openSetPage("gateway"); }));
}
function renderAccounts() {
  const el = $("#card-accounts"); if (!el) return;
  const byName = (list, engine) => ordered(engine, list).map((n) => list.find((a) => a.name === n));
  const accts = byName(S.st.accounts || [], "claude"), def = S.st.default_account || "pc";
  const codexAccts = codexThere() ? byName(S.st.codex_accounts || [], "codex") : [], codexDef = S.st.default_codex_account || "pc";
  const de = defaultEngine();  // CON-321: one default account for both engines
  const { add, edit, login, ready, planSync, planSite } = accountForms(), at = document.activeElement;
  const openEdit = (provider, a) => {
    edit.dataset.name = a.name; edit.dataset.provider = provider; edit.elements.label.value = a.label || a.name; edit.elements.note.value = a.note || "";
    edit.elements.plan_end.value = a.plan_end || ""; edit.elements.plan_repeat.value = a.plan_repeat || ""; planSync();
    const site = planPage(provider, a); planSite.hidden = !site; planSite.replaceChildren(...(site ? [site, h("small", { class: "note" }, t("planPageNote"))] : []));
    edit.querySelector(".edit-title").textContent = a.name; edit.hidden = false; add.hidden = ready.hidden = true; edit.elements.label.focus(); drawPrograms();
  };
  /* one card per account: its pick (CON-321: the one default, of either engine), note, the two limit bars, then Edit and Remove */
  const row = (provider, a) => {
    const codex = provider === "codex", mine = codex ? codexDef : def, on = provider === de && a.name === mine;
    const usage = codex && a.ready === false && !a.suspended ? [] : usageParts(a.name, false, provider), bars = usage.length > 1;  // CON-301
    const resets = codex && a.ready !== false && !a.suspended ? resetsOf(a.name) : null;  // CON-461
    const links = [planPage(provider, a), codex ? (resets?.redeem || resetRuns.has(a.name)) && resetButton(a.name) : usagePage(a)].filter(Boolean);  // CON-450, CON-463, CON-464
    const detail = [a.label && a.label !== a.name ? a.name : "", a.note, a.added, codex && !a.ready ? t("codexNoSignIn") : ""].filter(Boolean).join(" · ");
    const full = (usedOf(a.name, "five_hour", provider) ?? 0) >= 100 || (usedOf(a.name, "seven_day", provider) ?? 0) >= 100;
    const pname = codex ? "Codex" : "Claude";
    const moves = (codex ? codexAccts : accts).length > 1;  // CON-303
    return h("article", { class: "acct-card" + (on ? " on" : "") + (moves ? " has-grip" : ""), "data-account": a.name, "data-provider": provider, "data-key": a.name, "data-sort": provider },
      h("label", { class: "acct-pick", for: `acct-${provider}-${a.name}` },  // for: the grip is a button, never the label's control
        moves ? grip(t("moveAccount", { name: codex ? codexLabel(a.name) : acctLabel(a.name) })) : null,
        h("span", { class: "acct-mark" }, icon(codex ? "code" : "bot", 22)),
        h("span", { class: "acct-name" }, h("b", { dir: "auto" }, codex ? codexLabel(a.name) : acctLabel(a.name)), h("small", { class: "note", dir: "ltr" }, `${pname} · ${a.name}`)),
        h("input", { type: "radio", id: `acct-${provider}-${a.name}`, name: "default-account", value: `${provider}:${a.name}`, checked: on, disabled: !!a.suspended, "aria-label": t("useForNew", { provider: pname, name: codex ? codexLabel(a.name) : acctLabel(a.name) }),
          onchange: () => (codex ? setCodexDefault : setDefault)(a.name) }),
        h("span", { class: "acct-check", "aria-hidden": "true" }, icon("check", 14))),
      h("p", { class: "acct-note", dir: "auto" }, detail),
      planLine(a), resets && resetLine(resets), links.length ? h("div", { class: "acct-links" }, ...links) : null,
      bars ? h("div", { class: "acct-meters" }, ...usage) : usage.length ? h("div", { class: "acct-usage" }, ...usage) : null,
      full ? h("p", { class: "acct-limit" }, icon("gauge", 16), h("span", {}, t("limitReachedNote"))) : null,
      h("div", { class: "acct-tools" },
        on ? h("span", { class: "badge" }, t("defaultPill")) : null,
        [
          button({ class: "small suspend-account", onclick: (e) => suspendAccount(e.currentTarget, provider, a) },  // CON-499
            icon(a.suspended ? "play" : "pause", 14), t(a.suspended ? "resumeAccount" : "suspendAccount")),
          button({ class: "small edit-account", onclick: () => openEdit(provider, a) }, icon("edit", 14), t("edit")),
          button({ class: "small", onclick: async () => {
            if (!await ask(t(codex ? "removeCodexAsk" : "removeAccountAsk", { name: codex ? codexLabel(a.name) : acctLabel(a.name) }), t("remove"), true)) return;
            try {
              S.st = { ...S.st, ...await api(codex ? "/api/codex-accounts/remove" : "/api/accounts/remove", { name: a.name }) };
              if (codex && S.codexAccount === a.name) S.codexAccount = S.st.default_codex_account || "pc";
              toast(t("removed")); renderAccounts(); drawFirst(); if (codex) chatBar();
            } catch (e) { toast(e.message, "error"); }
          } }, icon("trash", 14), t("remove"))]));
  };
  el.replaceChildren(...[  // replaceChildren writes a null as the text "null": leave the empty parts out
    pageHead(t("accounts"), "accounts-title"),
    h("div", { class: "acct-toolbar" }, h("span", { class: "tag-grey" }, t("accountsDefaultsTag")),
      button({ type: "button", "data-icon": "plus", class: "add-account", onclick: () => { if (add.hidden) showAdd(); else { add.hidden = true; drawPrograms(); } } }, t("addAccount"))),
    quotaLimits(),
    h("div", { class: "program-list", id: "acct-programs", hidden: true }),  // CON-281
    sortable(h("div", { class: "acct-grid", role: "radiogroup", "aria-labelledby": "accounts-title" }, ...accts.map((a) => row("claude", a)), ...codexAccts.map((a) => row("codex", a))), saveOrder),
    [...accts.flatMap((a) => [planPage("claude", a), usagePage(a)]), ...codexAccts.map((a) => planPage("codex", a))].some(Boolean) ? h("p", { class: "note plan-page-note" }, t("planPageNote")) : null,
    add, edit, login, ready,
    accts.length || codexAccts.length ? warnRows(codexAccts.length > 0) : h("p", { class: "note warn", id: "acct-folder-hint", dir: "auto" }, t("accountsFolderHint", { dir: S.st.home || "" })),  // CON-41
    h("div", { class: "set-foot-note" }, icon("gauge", 16), h("p", {}, t("accountsFoot")))].filter(Boolean));
  drawIcons(el);
  drawPrograms();
  if (at !== document.activeElement && el.contains(at)) at.focus({ preventScroll: true });  // the forms are put back: so is the focus
}
/** CON-497, CON-499: suspend or resume; the console may move the default, and the page takes what it says. */
async function suspendAccount(b, provider, a) {
  const codex = provider === "codex", label = codex ? codexLabel : acctLabel, key = codex ? "default_codex_account" : "default_account";
  const was = S.st[key], wasEngine = defaultEngine();
  b.disabled = true;
  try {
    const st = await api(codex ? "/api/codex-accounts/suspend" : "/api/accounts/suspend", { name: a.name, suspended: !a.suspended });
    S.st = { ...S.st, ...st };
    if (!a.suspended && !S.cwd) Object.assign(S, { account: S.st.default_account || "pc", codexAccount: S.st.default_codex_account || "pc" });
    const moved = !a.suspended && (S.st[key] !== was || (st.default_engine && st.default_engine !== wasEngine));
    if (st.default_engine && st.default_engine !== wasEngine) prefs.set("engine", st.default_engine);
    toast(t(a.suspended ? "resumedDone" : moved ? "suspendedMoved" : "suspendedDone", { name: label(a.name), other: moved ? defaultName() : "" }));
    afterDefault();
    if (codex) loadCodexUsage(false); else loadUsage(false);
  } catch (e) { toast(e.message, "error"); b.disabled = false; }
}
async function setDefault(name) {
  try {
    const st = await api("/api/settings", { default_account: name });
    S.st = { ...S.st, main_defaults: { ...S.st.main_defaults, engine: "claude" }, ...st };  // CON-321: the one default
    if (!S.cwd) { S.account = name; S.engine = "claude"; }  // CON-32: new sessions only; an open chat keeps its own
    toast(t("defaultSet", { name: acctLabel(name) }));
  } catch (e) { toast(e.message, "error"); }
  afterDefault();
}
/** CON-321: after the one default changed: the cards, the header's rings, the new chat's setup and the menu's value. */
function afterDefault() {
  renderAccounts(); renderPicks(); usageRing(); chatBar();
  const v = $('#set-home .set-row[data-page="accounts"] .set-value');  // CON-158: the menu shows the default account
  if (v) v.textContent = defaultName();
}
/** CON-321: the engine of the one default account: the saved default engine while it is on, else the other one. */
function defaultEngine() {
  const on = S.st?.models ? enginesOn(S.st.models) : ["claude"], e = prefs.get("engine", "claude");
  return on.includes(e) ? e : on[0] || "claude";
}
/** CON-321: the one default account's name, as the Settings menu shows it. */
function defaultName() {
  return defaultEngine() === "codex" ? codexLabel(S.st.default_codex_account || "pc") : acctLabel(S.st.default_account || "pc");
}

/** CON-63, CON-458: the ChatGPT sign-in in three steps: the one-time code with Copy, the page's button, back here; it asks
    the server till it ends. The name alone is kept in the browser, so a page loaded again goes on with it. */
function showLogin(who, r) {
  const { add, login } = accountForms(), job = {};  // job: a poll of an older sign-in stops
  const post = (what) => api("/api/codex-accounts/" + what, { name: who.name });
  const end = () => { login.hidden = true; login.job = null; clearTimeout(login.timer); store.set("codex.login", null); };
  const title = (text) => h("h3", { class: "set-group-title", tabindex: "-1" }, text);
  const fail = (why) => {
    end(); login.hidden = false; toast(why, "error");
    const again = button({ class: "primary", onclick: async () => {
      again.disabled = true;
      try { showLogin(who, await api("/api/codex-accounts/add", { ...who, way: "chatgpt", key: "" })); }
      catch (e) { toast(e.message, "error"); again.disabled = false; }
    } }, t("tryAgain"));
    login.replaceChildren(title(t("codexNotDone")), h("p", { dir: "auto" }, why), h("div", { class: "actions start" }, again, button({ onclick: end }, t("close"))));
    toBox(login);
  };
  const said = (st) => /expired|timed? ?out/i.test(st.error || "") ? t("codexExpired") : t("codexLoginFailed", { why: (st.error || "").replace(/^error:\s*/i, "") });
  if (r.state === "failed" || !r.url || !r.code) { if (r.state !== "failed") post("cancel").catch(() => {}); fail(said(r)); return; }
  clearTimeout(login.timer); login.job = job; store.set("codex.login", who.name);
  login.replaceChildren(title(t("stepSignIn")),
    guideSteps(
      guideStep("code", t("codexStepCode"), h("div", { class: "login-code-row" }, h("code", { class: "login-code", dir: "ltr" }, r.code), copyButton(() => r.code)), h("small", { class: "note" }, t("codexCodeTime"))),
      guideStep("open", t("codexStepOpen"), h("div", {}, h("a", { class: "button primary", href: r.url, target: "_blank", rel: "noopener noreferrer" }, t("codexOpenSignIn"))), h("small", { class: "note" }, t("codexDevice"))),
      guideStep("wait", t("codexStepWait"), h("small", { class: "note" }, t("codexLoginWait")))),
    h("div", { class: "actions start" }, button({ onclick: async () => {
      end();
      try { S.st = { ...S.st, ...await post("cancel") }; } catch {}
      renderAccounts();
    } }, t("cancel"))));
  login.hidden = false; add.hidden = true;
  login.poll = async () => {
    clearTimeout(login.timer);
    let st = { state: "waiting" };
    try { st = await api("/api/codex-accounts/login?name=" + encodeURIComponent(who.name)); } catch {}
    if (login.job !== job) return;
    if (st.state === "waiting") { clearTimeout(login.timer); login.timer = setTimeout(login.poll, 3000); return; }
    if (st.state === "done") loginDone(who); else fail(st.state === "none" ? t("codexLost") : said(st));
  };
  login.timer = setTimeout(login.poll, 3000);
  renderAccounts();
  toBox(login);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && acctForms?.login.job) acctForms.login.poll(); });  // back from the sign-in page
/** The sign-in ended well: the console has saved the account. */
async function loginDone(who) {
  const { add, login } = accountForms();
  login.hidden = true; login.job = null; store.set("codex.login", null);
  add.empty(); toast(t("accountAdded"));
  try { S.st = await api("/api/state"); } catch {}
  accountReady("codex", who.name, who.label, who.note);
}
/** A sign-in that waited when the page was closed or loaded again. */
async function resumeLogin() {
  const name = store.get("codex.login", null), forms = acctForms; if (!name) return;
  let st; try { st = await api("/api/codex-accounts/login?name=" + encodeURIComponent(name)); } catch { return; }
  if (acctForms !== forms || forms.login.job || store.get("codex.login", null) !== name) return;
  const who = { name, label: "", note: "" };
  if (st.state === "done") loginDone(who);
  else if (st.state === "waiting" || st.state === "failed") showLogin(who, st);
  else store.set("codex.login", null);
}
/* ---- CON-281..CON-284: Claude Code and Codex on this PC: found with its version and Update, else a box with its official
   installer (the exact line it runs, Install on a press, the official download page); an add form waits for it and goes on ---- */
const PROGRAM_NAME = { claude: "Claude Code", codex: "Codex" };
let programPoll = null, programAfter = null;  // programAfter: the program the add form waits for (CON-283)
const programJobs = new Set();  // the programs whose install or update this page started and still watches
async function loadPrograms() {
  let got; try { got = await api("/api/programs"); } catch { return; }
  const was = S.programs || {};
  S.programs = got;
  let changed = false;
  for (const id of Object.keys(got)) {
    const p = got[id], job = p.job, name = PROGRAM_NAME[id] || id;
    if (!programJobs.has(id) || !job || job.state === "running") continue;  // a fast job may end before the first look
    programJobs.delete(id);
    changed = true;
    if (job.state !== "ok") { toast(t(was[id]?.found ? "programUpdateFailed" : "programFailed", { name }) + " " + jobWhy(job), "error"); continue; }
    if (!p.found) { toast(t("programLost", { name }), "error"); continue; }
    toast(t(was[id]?.found ? "programUpdated" : "programReady", { name, version: p.version || "" }), "ok");
    if (programAfter === id) { programAfter = null; const add = accountForms().add; if (!add.hidden && add.checkValidity()) add.requestSubmit(); }
  }
  if (changed) { try { S.st = await api("/api/state"); } catch {} renderAccounts(); chatBar(); drawFirst(); }  // codex_installed and the pickers
  drawPrograms();
  clearTimeout(programPoll);
  if (Object.values(got).some((p) => p.job?.state === "running")) programPoll = setTimeout(loadPrograms, 1500);
}
async function startProgram(id, update) {
  try { await api("/api/programs/install", { id, update }); } catch (e) { toast(e.message, "error"); return; }
  programJobs.add(id);
  loadPrograms();
}
/** One program: a row (name, version and path, Update) when found; else the box that installs it (CON-282, CON-283). */
function programCard(id, inForm) {
  const p = S.programs?.[id]; if (!p) return null;
  const name = PROGRAM_NAME[id], job = p.job, busy = job?.state === "running";
  const page = h("a", { class: "button small out", href: p.page, target: "_blank", rel: "noopener noreferrer" }, t("downloadPage"));
  if (p.found) return h("div", { class: "program-row", "data-program": id },
    h("span", { class: "program-mark" }, icon(id === "codex" ? "code" : "bot", 18)),
    h("span", { class: "program-name" }, h("b", { dir: "ltr" }, name), h("small", { class: "note", dir: "ltr" }, [p.version, p.path].filter(Boolean).join(" · "))),
    jobOut(job),
    p.can_install && button({ class: "small program-update" + (busy ? " busy" : ""), disabled: busy, "aria-busy": busy ? "true" : null, onclick: () => startProgram(id, true) },
      t(busy ? "programUpdating" : "programUpdate")));
  return h("div", { class: "program-box", role: "group", "aria-label": t("programMissing", { name }), "data-program": id },
    h("p", { class: "program-title" }, icon("download", 18), h("b", {}, t("programMissing", { name }))),
    h("p", { class: "note" }, t(p.can_install ? "programInstallNote" : "programBlocked_" + (p.blocked || "windows"))),
    p.can_install && h("code", { class: "program-cmd", dir: "ltr" }, p.command),
    jobOut(job),
    h("div", { class: "program-acts" },
      p.can_install && button({ type: "button", class: "small primary program-install" + (busy ? " busy" : ""), disabled: busy, "aria-busy": busy ? "true" : null,
        onclick: () => { if (inForm) programAfter = id; startProgram(id, false); } }, t(busy ? "installing" : "install")),
      page));
}
/** The places that show the programs: the home page (Claude only, when missing), the Accounts page and its add form. */
function drawPrograms() {
  const home = $("#home-programs");
  if (home) { const c = S.programs?.claude?.found === false ? programCard("claude") : null; home.replaceChildren(...[c].filter(Boolean)); home.hidden = !c; drawIcons(home); }
  const list = $("#acct-programs");
  if (list) {
    const open = !accountForms().add.hidden;  // CON-456: the first account's steps stand alone; a missing program is one of them
    const parts = ["claude", "codex"].filter((id) => S.programs?.[id] && !(open && noAccount()) && (S.programs[id].found || (id === "claude" && !open))).map((id) => programCard(id));
    list.replaceChildren(...parts); list.hidden = !parts.length; drawIcons(list);
  }
  if (!acctForms) return;
  const { add } = acctForms, slot = add.program.lastElementChild, id = add.elements.provider.value, c = S.programs?.[id]?.found === false ? programCard(id, true) : null;
  slot.replaceChildren(...[c].filter(Boolean)); slot.hidden = add.program.hidden = !c; drawIcons(slot);
  add.program.querySelector(".guide-title").textContent = t("stepProgram", { name: PROGRAM_NAME[id] });
  add.line.textContent = tokenLine();
}
/** Codex accounts are shown when Codex is installed or an account was added. */
function codexThere() { return !!(S.st.models?.codex_installed || S.st.codex_accounts?.length > 1); }
async function setCodexDefault(name) {
  try {
    const st = await api("/api/settings", { default_codex_account: name });
    S.st = { ...S.st, main_defaults: { ...S.st.main_defaults, engine: "codex" }, ...st };  // CON-321: the one default
    if (!S.cwd) { S.codexAccount = name; S.engine = "codex"; }  // CON-64: new chats only
    toast(t("defaultSet", { name: codexLabel(name) }));
  } catch (e) { toast(e.message, "error"); }
  afterDefault();
}

/* ---- projects: a name and its folders; a session belongs to one, starts in its first folder, reaches only its folders ---- */
function renderFolders() {
  if (!$("#card-folders")) return;  // CON-520: the plugins load from a project's dialog too, before Settings was ever drawn
  const ps = S.st.projects || [];
  const save = async (list, done) => {
    try { S.st = { ...S.st, ...await api("/api/settings", { projects: list }) }; toast(done); renderFolders(); }
    catch (e) { toast(e.message, "error"); }
  };
  const swap = (i, p) => ps.map((x, j) => (j === i ? p : x)).filter(Boolean);
  const block = (p, i) => {
    const inp = h("input", { name: "path", dir: "ltr", required: true, placeholder: "/home/me/Documents/sources/repo" });
    return h("div", { class: "project", "data-project": p.name },
      h("div", { class: "card-head" }, h("h3", { class: "project-name", dir: "auto" },
        button({ class: "icon-btn proj-pick", title: t("projectIcon"), "aria-label": t("projectIcon"), onclick: async () => {
          const look = await pickProjectLook(p.name); if (look) save(swap(i, { ...p, ...look }), t("saved"));
        } }, projectIcon(p.name, 20)), p.name),
        // CON-165: archive hides the project from the Projects list (its filter Archived shows it); nothing is removed
        iconButton(p.archived ? "unarchive" : "archive", t(p.archived ? "restoreProject" : "archiveProject"),
          () => save(swap(i, { ...p, archived: !p.archived }), t(p.archived ? "projectRestored" : "projectArchived")), "project-archive"),
        iconButton("trash", t("remove"), async () => {
          if (await ask(t("removeProjectAsk", { name: p.name }), t("remove"), true)) save(swap(i, null), t("removed"));
        }, "danger")),
      projectTools(p.name),
      h("ul", { class: "rows" }, ...p.folders.map((f) => h("li", {},
        h("span", { class: "row-main", dir: "ltr" }, f),
        p.folders.length > 1 ? iconButton("x", t("remove"), () => save(swap(i, { ...p, folders: p.folders.filter((x) => x !== f) }), t("removed")), "danger") : null))),
      h("form", { class: "inline-form", onsubmit: (e) => { e.preventDefault(); save(swap(i, { ...p, folders: [...p.folders, inp.value.trim()] }), t("folderAdded")); } },
        field(t("addFolder"), inp), button({ type: "submit" }, t("add"))));
  };
  const name = h("input", { name: "name", dir: "auto", required: true, maxlength: 60, placeholder: "trading" });
  const path = h("input", { name: "path", dir: "ltr", required: true, placeholder: "/home/me/Documents/sources/project" });
  // the plugins arrive later and draw this page again: the focus stays on the same project or form
  const was = document.activeElement?.closest("#card-folders") ? document.activeElement : null;
  const keep = was && (was.closest(".project")?.dataset.project ?? (was.closest(".new-project") ? true : null));
  $("#card-folders").replaceChildren(pageHead(t("folders")), h("p", { class: "note" }, t("foldersNote")),
    ...(ps.length ? ps.map(block) : [h("p", { class: "bad" }, t("noFolders"))]),
    h("form", { class: "inline-form new-project", onsubmit: (e) => { e.preventDefault(); save([...ps, { name: name.value.trim(), folders: [path.value.trim()] }], t("projectAdded")); } },
      field(t("projectName"), name), field(t("firstFolder"), path), button({ type: "submit" }, t("addProject"))));
  if (keep != null && !S.focusProject) { S.focusProject = keep; focusProjectPart("folders", false); }
}

/* ---- CON-102, CON-103, CON-115..CON-117: plugins on the PC and a project's toggles, each run by its own commands on a tap ---- */
const PLUGIN_NAME = { "codebase-memory": "Codebase Memory", rtk: "RTK", caveman: "Caveman", openspec: "OpenSpec", "frontend-design": "Frontend design",
  playwright: "Playwright", "code-review": "Code review", "pr-review-toolkit": "PR review toolkit", "feature-dev": "Feature development",
  "security-guidance": "Security guidance", "code-simplifier": "Code simplifier", context7: "Context7" };
/* CON-184: the approved design's catalog order, each plugin's tag and icon */
const PLUGIN_ORDER = ["rtk", "codebase-memory", "openspec", "frontend-design", "playwright", "code-review", "context7", "caveman", "pr-review-toolkit", "feature-dev", "security-guidance", "code-simplifier"];
const PLUGIN_TAG = { rtk: "context", "codebase-memory": "memory", openspec: "workflow", "frontend-design": "design", playwright: "testing", "code-review": "review",
  context7: "reference", caveman: "context", "pr-review-toolkit": "review", "feature-dev": "workflow", "security-guidance": "guidance", "code-simplifier": "review" };
const toolsOpen = new Set();  // CON-117: the projects whose plugins row is open, kept across a redraw
const PLUGIN_ICON = { "codebase-memory": "database", rtk: "terminal", caveman: "bolt", openspec: "book", "frontend-design": "monitor", playwright: "globe",
  "code-review": "code", context7: "book", "pr-review-toolkit": "code", "feature-dev": "box", "security-guidance": "lock", "code-simplifier": "code" };  // CON-174, CON-184
const pluginName = (id) => PLUGIN_NAME[id] || id;
/** "2 missing", or "" when every plugin is there. */
const pluginsMissing = () => S.plugins?.missing ? t("pluginsMissing", { n: L.num(S.plugins.missing) }) : "";
let pluginPoll = null;
async function loadPlugins() {
  try { S.plugins = await api("/api/plugins"); } catch { return; }
  const was = S.pluginJobs || {}, now = {};
  S.plugins.plugins ||= []; S.plugins.projects ||= [];
  const jobs = [...S.plugins.plugins.map((p) => ["plugin:" + p.id, pluginName(p.id), "", p.job]),
    ...S.plugins.projects.flatMap((pr) => pr.tools.map((x) => [`project:${pr.name}:${x.id}`, pluginName(x.id), pr.name, x.job, x.on])),
    ...S.plugins.projects.flatMap((pr) => pr.tools.flatMap((x) => (x.actions || []).map((a) => [`action:${pr.name}:${x.id}:${a.id}`, pluginName(x.id), pr.name, a.job, x.on, a.id])))];
  for (const [key, name, project, job, on, action] of jobs) {  // a job that ended since the last look: say how
    if (!job) continue;
    now[key] = job.state;
    if (was[key] === "running" && job.state !== "running" && action)  // CON-268
      toast(t((job.state === "ok" ? "actionDone_" : "actionFailed_") + action, { name, project }) + (job.state === "ok" ? "" : " " + jobWhy(job)), job.state === "ok" ? "ok" : "error");
    else if (was[key] === "running" && job.state !== "running")
      toast(job.state === "ok" ? t(project ? (on ? "toolDone" : "toolOffDone") : "installDone", { name, project })
        : t(project ? "toolFailed" : "installFailed", { name, project }) + " " + jobWhy(job), job.state === "ok" ? "ok" : "error");
  }
  S.pluginJobs = now;
  if ($("#set-plugins-n")) $("#set-plugins-n").textContent = pluginsMissing();
  renderPlugins(); renderFolders(); psPluginsDraw();  // CON-520
  clearTimeout(pluginPoll);
  if (Object.values(now).includes("running")) pluginPoll = setTimeout(loadPlugins, 1500);
}
/** CON-118: why a job failed, in one short sentence; its output is only in the agent's log. */
const jobWhy = (job) => t("why_" + (["denied", "network", "refused", "http", "disk", "timeout", "missing"].includes(job.why) ? job.why : "failed") + (job.what ? "" : "_any"), { what: job.what || "" });
const jobOut = (job) => job?.state === "failed" ? h("p", { class: "bad job-why", dir: "auto" }, jobWhy(job)) : null;
async function startJob(path, body) {
  try { await api(path, body); } catch (e) { toast(e.message, "error"); return; }
  loadPlugins();
}
/* ---- CON-185: the owner's own plugins (the approved design's "Add custom plugin"): a remote MCP server, a local MCP
   server or a Claude Code plugin; saved on the PC, turned on per project with Claude's own CLI. Names of variables only. ---- */
let pluginForm = null;  // null, or the form's values: {id?, kind, name, ...}
const CUSTOM_ICON = { remote: "globe", local: "terminal", claude: "box" };
function customForm(pr) {
  const d = pluginForm, edit = !!d.id;
  const inp = (name, label, props = {}, help) => {
    const el = h(props.rows ? "textarea" : "input", { name, id: "cp-" + name, dir: props.dir || "ltr", maxlength: props.max || 500, required: props.required || null,
      placeholder: props.placeholder || "", autocomplete: "off", spellcheck: "false", rows: props.rows || null });
    el.value = Array.isArray(d[name]) ? d[name].join("\n") : d[name] || "";
    el.oninput = () => { d[name] = el.value; };
    return field(t(label), el, help && t(help));
  };
  const kind = choice(["remote", "local", "claude"].map((k) => [k, t("ck_" + k)]), d.kind, (v) => { d.kind = v; renderPlugins(); },
    { name: "kind", id: "cp-kind", disabled: edit || null, "aria-label": t("cpType") });
  const parts = d.kind === "remote" ? [
    inp("url", "cpUrl", { required: true, placeholder: "https://mcp.example.com/mcp" }, "cpUrlHelp"),
    field(t("cpAuth"), choice(["none", "oauth", "bearer"].map((a) => [a, t("cpAuth_" + a)]), d.auth || "none", (v) => { d.auth = v; renderPlugins(); }, { name: "auth", id: "cp-auth" }),
      d.auth === "oauth" ? t("cpOauthHelp") : null),
    d.auth === "bearer" && inp("token_var", "cpTokenVar", { required: true, placeholder: "SERVICE_TOKEN", max: 64 }, "cpTokenVarHelp"),
  ] : d.kind === "local" ? [
    inp("command", "cpCommand", { required: true, placeholder: "npx" }, "cpCommandHelp"),
    inp("args", "cpArgs", { rows: 3, placeholder: "-y\n@your-org/mcp-server", max: 4000 }, "cpArgsHelp"),
    inp("env", "cpEnv", { rows: 2, placeholder: "SERVICE_TOKEN\nWORKSPACE_ID", max: 2000 }, "cpEnvHelp"),
  ] : [
    inp("source", "cpSource", { required: true, placeholder: "owner/repository" }, "cpSourceHelp"),
    inp("plugin", "cpPlugin", { required: true, placeholder: "my-plugin", max: 100 }, "cpPluginHelp"),
  ];
  const enable = h("input", { type: "checkbox", name: "enable" }); enable.checked = d.enable !== false; enable.onchange = () => { d.enable = enable.checked; };
  const why = h("p", { class: "bad cp-why", role: "alert" });
  const words = (v) => (Array.isArray(v) ? v : String(v || "").split(/[\n,]+/)).map((x) => x.trim()).filter(Boolean);
  const form = h("form", { class: "card cp-form", "aria-label": t(edit ? "cpEdit" : "cpAdd"), onsubmit: async (e) => {
    e.preventDefault();
    const body = { id: d.id || undefined, name: (d.name || "").trim(), kind: d.kind, note: (d.note || "").trim(), url: d.url, auth: d.auth || "none", token_var: d.token_var,
      command: d.command, args: d.kind === "local" ? String(Array.isArray(d.args) ? d.args.join("\n") : d.args || "").split("\n").map((x) => x.trim()).filter(Boolean) : undefined,
      env: d.kind === "local" ? words(d.env) : undefined, source: d.source, plugin: d.plugin, project: pr?.name, enable: !edit && !!pr && d.enable !== false };
    try { await api("/api/plugins/custom", body); }
    catch (err) { why.textContent = err.message; return; }
    toast(t(edit ? "cpSaved" : "cpAdded")); pluginForm = null; loadPlugins();
  } },
    h("h3", { class: "set-group-title" }, t(edit ? "cpEdit" : "cpAdd")),
    h("div", { class: "cp-grid" }, inp("name", "cpName", { required: true, dir: "auto", max: 80, placeholder: t("cpNamePh") }), field(t("cpType"), kind),
      ...parts.filter(Boolean), inp("note", "cpNote", { rows: 2, dir: "auto", max: 300 })),
    !edit && pr && h("label", { class: "check cp-enable" }, enable, h("span", {}, t("cpEnableHere"))),
    why,
    h("div", { class: "pop-actions" }, button({ type: "submit", class: "primary", "data-icon": "check" }, t(edit ? "cpSave" : "cpAddBtn")),
      button({ type: "button", onclick: () => { pluginForm = null; renderPlugins(); } }, t("cancel"))));
  return form;
}
function customCard(p, pr) {
  const st = pr?.custom?.find((x) => x.id === p.id), on = !!st?.on, busy = st?.job?.state === "running";
  const sw = pr && h("input", { type: "checkbox", role: "switch", class: "switch", "data-key": "plugin:" + p.id, disabled: busy,
    "aria-label": t("enableFor", { name: p.name, project: pr.name }), onchange: () => toolSwitch(sw, pr.name, p.id, p.name, p.kind === "claude" ? "plugin" : "mcp") });
  if (sw) sw.checked = on;
  const source = p.kind === "remote" ? p.url : p.kind === "local" ? [p.command, ...(p.args || [])].join(" ") : `${p.plugin} · ${p.source}`;
  return h("article", { class: "plugin-card custom-plugin", "data-custom-plugin": p.id },
    h("div", { class: "plugin-top" },
      h("span", { class: "plugin-mark" }, icon(CUSTOM_ICON[p.kind] || "box", 20)),
      h("span", { class: "plugin-name" }, h("b", { dir: "auto" }, p.name), h("small", { class: "note" }, t("ck_" + p.kind))),
      sw && h("label", { class: "check" }, sw)),
    p.note && h("p", { class: "note plugin-text", dir: "auto" }, p.note),
    h("p", { class: "plugin-source mono", dir: "ltr" }, source),
    h("p", { class: "note" }, t(p.kind === "claude" ? "cpClaudeOnly" : "cpMcp")), jobOut(st?.job),
    h("div", { class: "plugin-tools" },
      h("span", { class: "plugin-status" + (on ? " ok" : " note") }, t(on ? "enabledHere" : "notEnabledHere")),
      h("span", { class: "plugin-acts" },
        button({ class: "small", "data-icon": "edit", onclick: () => { pluginForm = { ...p, enable: false }; renderPlugins(); $("#cp-name")?.focus(); } }, t("edit")),
        button({ class: "small danger", "data-icon": "trash", onclick: async () => {
          if (!await ask(t("cpRemoveAsk", { name: p.name }), t("cpRemove"), true)) return;
          try { await api("/api/plugins/custom/remove", { id: p.id }); toast(t("cpRemoved")); } catch (e) { toast(e.message, "error"); }
          loadPlugins();
        } }, t("remove")))));
}
/* CON-267: turning a plugin off asks first in Dalan's own box and says what happens to its data, as the agent's off steps
   (Plugins.cs, CustomPlugins.cs) do it: a Claude plugin is only turned off in the project's local settings; OpenSpec deletes
   its skills and commands but keeps openspec/; RTK cuts its lines from CLAUDE.md and deletes RTK.md; Codebase Memory stops
   refreshing the index and keeps it; an MCP server leaves the project's local settings and its saved setup stays.
   The button is red when something is deleted; Cancel leaves the plugin on. */
const OFF_DATA = { openspec: true, rtk: true, "codebase-memory": false };  // id: whether turning it off deletes files
async function askOff(name, project, data) {
  const danger = OFF_DATA[data.replace(/_/g, "-")] === true;
  return (await dialog([h("p", { class: "off-ask" }, t("offAsk", { name, project })), h("p", { class: "note off-data" }, t("offData_" + data))],
    [{ value: "", label: t("cancel") }, { value: "ok", label: t("offBtn"), cls: danger ? "danger" : "primary" }])) === "ok";
}
async function toolSwitch(sw, project, id, name, data) {
  if (!sw.checked && !await askOff(name, project, data)) { sw.checked = true; return; }
  startJob("/api/projects/tool", { project, tool: id, on: sw.checked });
}
/* CON-268, CON-269: a tool's own buttons and switches, as the agent lists them (Plugins.ActionsOf, OptionsOf): one
   small button per action, busy while its job runs, and one switch row per option; the words are action_<id>,
   actionBusy_<id>, option_<id> and optionNote_<id>, so a new one needs only its texts. */
function actionButton(a, project, tool) {
  const busy = a.job?.state === "running";
  return button({ class: "small plugin-action" + (busy ? " busy" : ""), "data-action": a.id, disabled: busy, "aria-busy": busy ? "true" : null,
    onclick: () => startJob("/api/projects/tool/action", { project, tool, action: a.id }) }, t((busy ? "actionBusy_" : "action_") + a.id));
}
function pluginOptions(tool, project) {
  if (!tool.options?.length) return null;
  return h("div", { class: "plugin-options" }, ...tool.options.map((o) => {
    const box = h("input", { type: "checkbox", role: "switch", class: "switch", "data-option": o.id, onchange: async () => {
      try { await api("/api/projects/tool/option", { project, tool: tool.id, option: o.id, on: box.checked }); toast(t("saved")); }
      catch (e) { box.checked = !box.checked; toast(e.message, "error"); }
      loadPlugins();
    } });
    box.checked = !!o.on;
    return h("label", { class: "plugin-option" }, h("span", { class: "set-label" }, t("option_" + o.id), h("small", { class: "note" }, t("optionNote_" + o.id))), box);
  }));
}
let pluginProject = "";  // CON-184: the project the Plugins page shows
/** CON-184: the Plugins page as the approved design: a project picker and its count, then one card per built-in plugin with
    the project's switch (the same toggle as the project's own row, CON-103) and, for a tool that installs on this PC, Install. */
function renderPlugins() {
  const el = $("#card-plugins"); if (!el) return;
  const data = S.plugins, projects = data?.projects || [];
  const names = projects.map((x) => x.name);
  if (!names.includes(pluginProject)) pluginProject = [S.project, store.get("home.project", "")].find((n) => names.includes(n)) || names[0] || "";
  const pr = projects.find((x) => x.name === pluginProject);
  const pc = Object.fromEntries((data?.plugins || []).map((p) => [p.id, p]));
  const tools = Object.fromEntries((pr?.tools || []).map((x) => [x.id, x]));
  const ids = [...new Set([...PLUGIN_ORDER, ...Object.keys(tools), ...Object.keys(pc)])].filter((id) => tools[id] || pc[id]);
  const custom = data?.custom || [];
  const enabled = ids.filter((id) => tools[id]?.on).length + (pr?.custom || []).filter((x) => x.on).length;
  const pick = names.length > 1 ? choice(names.map((n) => [n, n]), pluginProject, (v) => { pluginProject = v; renderPlugins(); }, { id: "plugin-project", "aria-label": t("project") })
    : pr ? projectLabel(pr.name) : null;
  const card = (id) => {
    const tool = tools[id], p = pc[id];
    const job = tool?.job?.state === "running" ? tool.job : p?.job;
    const busy = job?.state === "running", installed = p ? p.installed : null, on = !!tool?.on;
    const sw = tool && h("input", { type: "checkbox", role: "switch", class: "switch", "data-key": "plugin:" + id, disabled: busy,
      "aria-label": t("enableFor", { name: pluginName(id), project: pr.name }),
      onchange: () => toolSwitch(sw, pr.name, id, pluginName(id), OFF_DATA[id] ? id.replace(/-/g, "_") : "plugin") });
    if (sw) sw.checked = on;
    const status = tool ? (on ? "enabledHere" : installed === false ? "installFirst" : "notEnabledHere") : installed ? "installedPc" : "installFirst";
    const kind = [PLUGIN_TAG[id] ? t("tag_" + PLUGIN_TAG[id]) : null, installed === true ? t("installedPc") : installed === false ? t("available") : null].filter(Boolean).join(" · ");
    const text = t("plugin_" + id.replace(/-/g, "_"));
    return h("article", { class: "plugin-card", "data-plugin": id },
      h("div", { class: "plugin-top" },
        h("span", { class: "plugin-mark" }, icon(PLUGIN_ICON[id] || "box", 20)),
        h("span", { class: "plugin-name" }, h("b", { dir: "ltr" }, pluginName(id)), kind && h("small", { class: "note" }, kind)),
        sw && h("label", { class: "check" }, sw)),
      text !== "plugin_" + id.replace(/-/g, "_") && h("p", { class: "note plugin-text" }, text), jobOut(job),
      tool && pluginOptions(tool, pr.name), ...(tool?.actions || []).map((a) => jobOut(a.job)),
      h("div", { class: "plugin-tools" },
        h("span", { class: "plugin-status" + (on ? " ok" : " note") }, t(status)),
        h("span", { class: "plugin-acts" },
          ...(tool?.actions || []).map((a) => actionButton(a, pr.name, id)),
          (p?.url || tool?.url) && h("a", { class: "button small", href: p?.url || tool.url, target: "_blank", rel: "noopener noreferrer" }, t("github")),
          p && !p.installed && (p.can_install
            ? button({ class: "small primary install" + (busy ? " busy" : ""), disabled: busy, onclick: () => startJob("/api/plugins/install", { id }) }, t(busy ? "installing" : "install"))
            : h("small", { class: "note" }, t("unixOnly"))))));
  };
  // CON-266: the toolbar as the approved design: the project at the start, the count and Add custom plugin at the end, one
  // centre line; on a phone the project takes its own row and the count and the button share the next one, edge to edge
  el.replaceChildren(pageHead(t("plugins")),
    h("div", { class: "plugin-toolbar" }, h("span", { class: "plugin-project" }, pick),
      h("span", { class: "plugin-head-acts" }, pr && h("span", { class: "status-pill" }, t("nEnabled", { n: L.num(enabled) })),
        data && button({ type: "button", id: "btn-add-plugin", "data-icon": "plus", "aria-expanded": String(!!pluginForm), disabled: !!pluginForm || null,
          onclick: () => { pluginForm = { kind: "remote", auth: "none", enable: true }; renderPlugins(); $("#cp-name")?.focus(); } }, t("cpAdd")))),
    h("p", { class: "note plugin-intro" }, t("pluginsNote")),
    !data ? h("p", { class: "note" }, t("reading")) : h("div", {},
      !pr && h("p", { class: "note" }, t("pluginsNoProject")),
      pluginForm && customForm(pr),
      custom.length > 0 && h("section", { class: "custom-plugins" },
        h("h3", { class: "set-group-title" }, t("customPlugins")), h("p", { class: "note" }, t("customPluginsNote")),
        h("div", { class: "plugin-grid" }, ...custom.map((p) => customCard(p, pr)))),
      h("h3", { class: "set-group-title" }, t("builtinPlugins")),
      h("div", { class: "plugin-grid" }, ...ids.map(card))));
  drawIcons(el);
}
/** CON-103, CON-117: a project's plugins: one folded row "Plugins · 3 of 11 on"; open, toggle chips in two columns by group. */
function projectTools(name) {
  const pr = S.plugins?.projects?.find((x) => x.name === name);
  if (!pr || !pr.tools.length) return null;
  const on = pr.tools.filter((x) => x.on).length;
  const chip = (x) => {
    const busy = x.job?.state === "running";
    return button({ class: "chip tool-chip" + (busy ? " busy" : ""), role: "switch", "aria-checked": String(!!x.on), "aria-busy": busy ? "true" : null,
      "data-tool": x.id, dir: "ltr", disabled: busy, title: x.url || null, onclick: async () => {  // CON-270: off asks as on the Plugins page
        if (x.on && !await askOff(pluginName(x.id), name, OFF_DATA[x.id] !== undefined ? x.id.replace(/-/g, "_") : "plugin")) return;
        startJob("/api/projects/tool", { project: name, tool: x.id, on: !x.on });
      } },
    h("span", { class: "tool-mark", "aria-hidden": "true" }, x.on ? "✓" : ""), h("span", { class: "tool-name" }, pluginName(x.id)));
  };
  const groups = ["design", "code"].map((g) => [g, pr.tools.filter((x) => (x.group === "design" ? "design" : "code") === g)]).filter(([, l]) => l.length);
  const d = h("details", { class: "project-tools", open: toolsOpen.has(name) || null },
    h("summary", {}, h("span", { class: "tools-sum" }, t("pluginsOn", { n: L.num(on), m: L.num(pr.tools.length) })), icon("down", 16)),
    ...groups.flatMap(([g, l]) => [h("span", { class: "field-label" }, t("group_" + g)), h("div", { class: "tool-grid" }, ...l.map(chip))]),
    ...pr.tools.map((x) => jobOut(x.job)),
    h("div", { class: "tools-foot" }, button({ class: "small manage-plugins", onclick: () => { pluginProject = name; openSetPage("plugins"); } }, icon("box", 16), t("managePlugins"))));
  d.addEventListener("toggle", () => d.open ? toolsOpen.add(name) : toolsOpen.delete(name));
  return d;
}
/* ---- CON-100, CON-101, CON-178: the automatic compact and how an account switch carries the chat: rows of General ---- */
function savingRows() {
  const c = S.st.compact || {};
  const save = async (body) => {
    try { S.st = { ...S.st, ...await api("/api/settings", body) }; toast(t("saved")); }
    catch (e) { toast(e.message, "error"); }
    renderGeneral();
  };
  const num = (name, label, note, value, min, max, unit, to, iconName) => {
    const inp = h("input", { type: "number", name, min, max, step: 1, dir: "ltr", "aria-label": t(label), value: String(value) });
    inp.onchange = () => { const v = Math.round(Number(inp.value)); if (v >= min && v <= max) save({ [name]: to(v) }); else { toast(t("badNumber", { min: L.num(min), max: L.num(max) }), "error"); renderGeneral(); } };
    return setField(iconName, t(label), t(note), h("span", { class: "set-unit" }, inp, h("span", {}, t(unit))));
  };
  return [
    setSwitch("bolt", "compact_auto", "compactAuto", "compactAutoNote", c.auto !== false, (box) => save({ compact_auto: box.checked })),
    setSwitch("refresh", "compact_before_switch", "compactBefore", "compactBeforeNote", c.before_switch !== false, (box) => save({ compact_before_switch: box.checked })),
    num("compact_min_tokens", "compactMin", "compactMinNote", c.min_tokens || 40000, 1000, 2000000, "tokensUnit", (v) => v, "chart"),
    num("compact_idle", "compactIdle", "compactIdleNote", Math.round((c.idle || 1500) / 60), 1, 1440, "minUnit", (v) => v * 60, "clock"),
    setField("chat", t("switchCarry"), t("switchCarryNote"), choice(["auto", "resume", "text"].map((v) => [v, t("carry_" + v)]), c.switch_carry || "auto", (v) => save({ switch_carry: v }), { name: "switch_carry", "aria-label": t("switchCarry") }))];
}

/** CON-72: the picker of a project's icon and colour, like Claude's: {icon, color}, or null when cancelled. */
async function pickProjectLook(name) {
  const cur = projectLook(name);
  const radio = (group, value, label, body) => h("label", { class: "look-opt", title: label },
    h("input", { type: "radio", name: group, value, checked: value === cur[group], "aria-label": label }), body);
  const icons = h("div", { class: "look-icons pc-" + cur.color, role: "radiogroup", "aria-label": t("projectIcon") },
    ...PROJECT_ICONS.map((i) => radio("icon", i, i, icon(i, 22))));
  const colors = h("div", { class: "look-colors", role: "radiogroup", "aria-label": t("projectColor") },
    ...PROJECT_COLORS.map((c) => radio("color", c, t("color_" + c), h("span", { class: "swatch pc-" + c }))));
  colors.onchange = (e) => { icons.className = "look-icons pc-" + e.target.value; };  // the icons show the picked colour
  const v = await dialog([h("h3", { dir: "auto" }, t("projectIconOf", { name })), icons, colors],
    [{ value: "", label: t("cancel") }, { value: "ok", label: t("save"), cls: "primary" }]);
  const val = (box) => box.querySelector("input:checked")?.value;
  return v === "ok" ? { icon: val(icons), color: val(colors) } : null;
}

/** The project picker of a new session: [name, "name · N folders"]; kept per device. */
function projectChoice(props = {}) {
  const ps = S.st?.projects || [], keep = store.get("home.project", "");
  return choice(ps.map((p) => [p.name, p.name]),
    ps.some((p) => p.name === keep) ? keep : ps[0]?.name || "", (v) => store.set("home.project", v), props);
}
/** The same pick as a row of name chips (the folder path stays in the tooltip); the value lives in a hidden input. */
function projectChips(id) {
  const ps = S.st?.projects || [], keep = store.get("home.project", "");
  const v = ps.some((p) => p.name === keep) ? keep : ps[0]?.name || "";
  const val = h("input", { type: "hidden", id, value: v });
  const box = h("div", { class: "chips", role: "radiogroup" });
  const pick = (b, name) => {
    val.value = name; store.set("home.project", name);
    for (const c of box.children) c.setAttribute("aria-checked", c === b ? "true" : "false");
  };
  box.append(...ps.map((p) => {
    const b = button({ type: "button", class: "chip", role: "radio", dir: "auto", "aria-checked": p.name === v ? "true" : "false",
      title: p.folders.join("\n") }, projectLabel(p.name));
    b.onclick = () => pick(b, p.name);
    return b;
  }), val);
  return box;
}
function projectStart(name) {
  const p = (S.st?.projects || []).find((x) => x.name === name);
  const main = S.st?.project_mains?.[p?.name];  // CON-152: a project's first message goes to its one main session
  const known = main && (S.sessions || []).find((x) => x.id === main);
  return !p ? null : main ? { id: main, cwd: known?.cwd || p.folders[0], project: p.name, title: known?.title || "" }
    : { id: null, cwd: p.folders[0], project: p.name, title: t("newSession") };
}

/** CON-200: open a project's main session; the project's chat already open shows again as it is (its messages, its live
    turn, the typed text), never read again. */
function openProject(name) {
  const start = projectStart(name);
  if (!start) return;
  if (S.project === name && chatOpen() && !S.mainSid && (!start.id || start.id === S.sid)) { show("chat"); return; }
  openSession(start);
}

/* ---- CON-483, CON-484: Activity log ---- */
function logLine({ t: at, event, ...fields }) {
  return `${at.slice(5, 19).replace("T", " ")} ${event} ${JSON.stringify(fields)}`;
}

function logBox(demo) {
  const box = h("div", { class: "audit con-log-lines", dir: "ltr", role: "region", tabindex: "0", "aria-label": t("log") },
    demo ? demo.map(entry => h("div", {}, logLine(entry))) : t("reading"));
  const clear = button({ class: "small danger", onclick: demo ? null : () => clearLog(clear) }, icon("trash", 16), t("netClear"));
  return h("div", { class: "set-sec", inert: !!demo },
    h("div", { class: "actions set-sec-head" },
      button({ class: "small", id: demo ? null : "btn-log-export", onclick: demo ? null : exportLog }, icon("download", 16), t("export")),
      clear), box);
}

function renderLog() {
  $("#card-log").replaceChildren(pageHead(t("log")), logBox());
}

/** CON-187: Export: the newest 500 lines as a text file. */
async function exportLog() {
  let a; try { a = await api("/api/audit?n=500"); } catch (e) { toast(e.message, "error"); return; }
  const url = URL.createObjectURL(new Blob([(Array.isArray(a) ? a.reverse() : []).map(logLine).join("\n") + "\n"], { type: "text/plain" }));
  const link = h("a", { class: "button", href: url, download: `console-log-${new Date().toISOString().slice(0, 10)}.txt`, hidden: true });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(t("logExported"));
}
let logReader = null;
function stopLog() {
  if (!logReader) return;
  clearTimeout(logReader.timer);
  logReader.box.onscroll = null;
  logReader = null;
}

function watchLog() {
  const box = $("#card-log .audit");
  if (S.view !== "settings" || S.setPage !== "log" || !box) { stopLog(); return; }
  if (logReader?.box !== box) {
    stopLog();
    logReader = { box, before: null, after: null, busy: false, timer: null };
    box.onscroll = () => logEdge(logReader);
  }
  clearTimeout(logReader.timer);
  if (!document.hidden) readLog(logReader);
}
document.addEventListener("visibilitychange", watchLog);

function logEdge(reader) {
  const box = reader.box;
  if (reader.before && box.scrollTop + box.clientHeight >= box.scrollHeight - 1) readLog(reader, true);
  else if (reader.more && box.scrollTop <= 0) readLog(reader);
}

// A row's end cursor lets us fetch the adjacent page again after trimming either end.
function appendLog(reader, page, older) {
  const box = reader.box;
  const initial = !reader.after || page.reset;
  if (initial) {
    box.replaceChildren();
    box.scrollTop = 0;
    reader.before = page.before;
    reader.more = false;
  }
  const limit = S.st.audit_window || 300;
  const atTop = box.scrollTop <= 0;
  // Deep in history, leave the visible window intact. The upper edge will catch up on scroll.
  if (!older && !initial && !atTop && (reader.more || box.childElementCount + page.entries.length > limit)) {
    reader.more = true;
    return;
  }
  if (!box.childElementCount) box.replaceChildren();
  const anchor = older ? box.lastElementChild : box.firstElementChild;
  const top = anchor?.getBoundingClientRect().top;
  const rows = page.entries.map((entry, i) => h("div", {
    "data-after": page.positions?.[i] || page.after,
  }, logLine(entry))).reverse();
  if (older && !initial) {
    box.append(...rows);
    reader.before = page.before;
    while (box.childElementCount > limit) {
      box.firstElementChild.remove();
      reader.more = true;
      reader.after = box.firstElementChild.dataset.after;
    }
  } else {
    box.prepend(...rows);
    reader.after = page.after;
    reader.more = page.more;
    while (box.childElementCount > limit) {
      reader.before = box.lastElementChild.dataset.after;
      box.lastElementChild.remove();
    }
  }
  if (!box.childElementCount) box.textContent = t("logEmpty");
  if (atTop) box.scrollTop = 0;
  else if (anchor?.isConnected) box.scrollTop += anchor.getBoundingClientRect().top - top;
}

async function readLog(reader, older = false) {
  if (document.hidden || reader.busy || reader !== logReader) return;
  reader.busy = true;
  clearTimeout(reader.timer);
  let followUp = null;
  const cursor = older ? reader.before : reader.after;
  const params = new URLSearchParams();
  if (cursor) params.set(older ? "before" : "after", cursor);
  // Once rows have been evicted above, only check for a clear until the reader returns to the top.
  if (!older && reader.more && reader.box.scrollTop > 0) params.set("n", "1");
  try {
    const page = await api("/api/audit/page" + (params.size ? "?" + params : ""));
    if (reader !== logReader || document.hidden) return;
    appendLog(reader, page, older);
    if (reader.before && reader.box.scrollTop + reader.box.clientHeight >= reader.box.scrollHeight - 1) followUp = "older";
    else if (reader.more && reader.box.scrollTop <= 0) followUp = "newer";
  } catch (e) {
    if (reader === logReader && !document.hidden && !reader.after) reader.box.textContent = e.message;
  } finally {
    reader.busy = false;
    if (reader === logReader && !document.hidden) {
      if (followUp) reader.timer = setTimeout(() => readLog(reader, followUp === "older"));
      else reader.timer = setTimeout(() => readLog(reader), (S.st.audit_refresh || 2) * 1000);
    }
  }
}

async function clearLog(clear) {
  if (!await ask(t("logClearAsk"), t("netClear"), true)) return;
  clear.disabled = true;
  try {
    await api("/api/audit/clear", {});
    stopLog();
    renderLog();
    watchLog();
    toast(t("netCleared"));
  } catch { toast(t("logClearFailed"), "error"); }
  finally { clear.disabled = false; }
}

/* ---- CON-47: the names under the tab icons, kept on this device ---- */
function tabLabels() { document.body.classList.toggle("icon-tabs", !store.get("tabLabels", true)); }

/* ---- CON-33: the memory: rules every Claude and Codex gets, on any account; for all projects or one.
   CON-164 (the approved design): a toolbar (saved rules, Export all), the proposals that wait for the owner, a folder per
   scope with its rules in full (Edit, Remove with an inline question), the budget, the New rule form, the code index.
   CON-106: export as Markdown ---- */
const memOpen = new Set([""]);  // the folders open now: a save draws the page again and keeps them open
let memEdit = null;             // CON-164: the rule in the form ({id, text, project}); null: a new rule
let memAsk = "";                // CON-164: the rule whose Remove asks now
function memMarkdown(groups) {
  const day = new Date().toISOString().slice(0, 10);
  return `# ${t("memory")} (${day})\n` + groups.map(([name, items]) => `\n## ${name || t("allProjects")}\n\n` +
    items.map((i) => "- " + i.text.split("\n").join("\n  ")).join("\n") + "\n").join("");
}
function memExport(groups, slug) {
  const url = URL.createObjectURL(new Blob([memMarkdown(groups)], { type: "text/markdown" }));
  const a = h("a", { class: "button", href: url, download: `memory-${slug}-${new Date().toISOString().slice(0, 10)}.md`, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(t("memoryExported"));
}
const memBadge = (text, cls = "") => h("span", { class: "mem-badge" + (cls ? " " + cls : ""), dir: "auto" }, text);
async function renderMemory() {
  const el = $("#card-memory"); if (!el) return;
  const projects = (S.st.projects || []).map((p) => p.name);
  const scopeOpts = [["", t("allProjects")], ...projects.map((p) => [p, p])];
  const save = async (path, body, done) => {
    try { S.memory = await api(path, body); toast(done); return true; } catch (e) { toast(e.message, "error"); return false; } finally { renderMemory(); }
  };
  if (!S.memory) { try { S.memory = await api("/api/memory"); } catch (e) { S.memory = { items: [], max: 0, used: 0, pending: [] }; toast(e.message, "error"); } }
  const m = { items: [], max: 0, used: 0, ...S.memory }, pending = m.pending || [];
  if (S.project && !memOpen.has("p:" + S.project)) { memOpen.add("p:" + S.project); memOpen.add(S.project); }  // the project open now starts open
  const n = $("#set-mem-n"); if (n) n.textContent = m.items.length ? t("rulesN", { n: L.num(m.items.length) }) : "";
  const scopeName = (p) => p || t("allProjects");
  const scopeIcon = (p, size) => p ? projectIcon(p, size) : icon("globe", size);

  // the proposals an engine made in an open chat; only the owner's answer saves one (CON-34)
  const proposal = (pr) => {
    let into = pr.project || "";
    const eyebrow = h("span", { class: "mem-eyebrow", dir: "auto" }, scopeName(into));
    const answer = (scope) => save("/api/memory/answer", { id: pr.id, scope, project: scope === "project" ? into : "" },
      t(scope ? "memorySaved" : "proposalDismissed")).then((ok) => { if (ok && scope) memOpen.add(into); });
    return h("article", { class: "mem-proposal", "data-proposal": pr.id },
      h("div", { class: "mem-split" }, eyebrow, memBadge(t("notSaved"))),
      h("p", { dir: "auto" }, pr.text),
      h("small", { class: "note", dir: "auto" }, t("suggestedBy", { s: [pr.project, pr.thread != null ? (pr.thread || t("threadOne")) : t("mainSession")].filter(Boolean).join(" · ") })),
      h("label", { class: "mem-field mem-proposal-scope" }, h("span", {}, t("saveFor")),
        choice(scopeOpts, into, (v) => { into = v; eyebrow.textContent = scopeName(v); }, { "aria-label": t("saveFor") })),
      h("div", { class: "mem-actions" },
        button({ class: "primary", "data-icon": "check", onclick: () => answer(into ? "project" : "all") }, t("approveSave")),
        button({ onclick: () => answer("") }, t("dismiss"))));
  };
  const waiting = pending.length
    ? h("section", { class: "mem-section", id: "mem-pending" },
      h("div", { class: "mem-split mem-section-head" }, h("h3", {}, t("waitingApproval")), memBadge(t("pendingN", { n: L.num(pending.length) }), "accent")),
      h("div", { class: "mem-proposals" }, ...pending.map(proposal)))
    : h("div", { class: "mem-status", id: "mem-pending" }, icon("check", 17), h("span", {}, t("noProposals")));

  // a folder for all projects first, then each project that has a rule, in the order of ⚙︎ Folders (CON-105)
  const names = ["", ...projects, ...m.items.map((i) => i.project).filter((p) => p && !projects.includes(p))];
  const groups = [...new Set(names)].map((p) => [p, m.items.filter((i) => (i.project || "") === p)]).filter(([p, items]) => p === "" || items.length);
  const rule = (i) => h("article", { class: "mem-rule", "data-rule": i.id },
    h("p", { dir: "auto" }, i.text),
    h("div", { class: "mem-actions" },
      button({ class: "small", "data-icon": "edit", onclick: () => { memEdit = { ...i }; memAsk = ""; renderMemory().then(() => { const a = $("#mem-form textarea"); a?.focus({ preventScroll: true }); a?.scrollIntoView({ block: "center" }); }); } }, t("edit")),
      button({ class: "small", "data-icon": "trash", onclick: () => { memAsk = i.id; renderMemory(); } }, t("remove"))),
    memAsk === i.id ? h("div", { class: "mem-confirm", role: "alert" },
      h("div", {}, h("strong", {}, t("removeRuleQ")), h("p", {}, t("removeRuleNote"))),
      h("div", { class: "mem-actions" },
        button({ class: "danger", onclick: async () => { memAsk = ""; if (memEdit?.id === i.id) memEdit = null; await save("/api/memory/remove", { id: i.id }, t("ruleRemoved")); } }, t("removeRule")),
        button({ onclick: () => { memAsk = ""; renderMemory(); } }, t("keepRule")))) : null);
  const folder = ([p, items]) => {
    const d = h("details", { class: "mem-folder" + (p ? "" : " all"), "data-folder": p, open: memOpen.has(p) || null },
      h("summary", {},
        h("span", { class: "mem-folder-name" }, scopeIcon(p, 20), h("strong", { dir: "auto" }, scopeName(p))),
        memBadge(L.num(items.length)),
        items.length ? iconButton("download", t("exportMemoryOf", { p: scopeName(p) }), (e) => { e.preventDefault(); e.stopPropagation(); memExport([[p, items]], p || "all-projects"); }, "small") : null,
        h("span", { class: "mem-chevron" }, icon("down", 15))),
      h("div", { class: "mem-rules" }, ...(items.length ? items.map(rule) : [h("p", { class: "note" }, t("memoryEmpty"))])));
    d.addEventListener("toggle", () => d.open ? memOpen.add(p) : memOpen.delete(p));
    return d;
  };
  const budget = h("div", { class: "mem-budget" },
    h("span", { class: "note", dir: "auto" }, t("memoryUsed", { n: L.num(m.used), m: L.num(m.max) })),
    h("div", { class: "mem-track", role: "meter", "aria-valuemin": 0, "aria-valuemax": m.max || 0, "aria-valuenow": m.used, "aria-label": t("memory") }, h("i")));
  budget.querySelector("i").style.inlineSize = Math.min(100, m.max ? m.used * 100 / m.max : 0) + "%";

  // the form: a new rule, or the rule being edited (its Save rule and Cancel)
  const ed = memEdit;
  const area = h("textarea", { name: "text", rows: 3, dir: "auto", required: true, maxlength: m.max || 8000, placeholder: t("rulePlaceholder") });
  area.value = ed?.text || "";
  let scope = ed ? ed.project || "" : (S.project && projects.includes(S.project) ? S.project : "");
  const count = h("div", { class: "note mem-count", "aria-live": "polite", dir: "auto" });
  const recount = () => {
    area.dir = area.value ? "auto" : L.lang === "fa" ? "rtl" : "ltr";  // an empty box: the placeholder in the page's direction
    const len = area.value.trim().length;
    count.textContent = area.value.length ? t("charsAfter", { n: L.num(area.value.length), m: L.num(m.used - (ed?.text.length || 0) + len), max: L.num(m.max) }) : t("charsN", { n: L.num(0) });
  };
  area.addEventListener("input", recount); recount();
  const form = h("form", { class: "mem-form", id: "mem-form", onsubmit: async (e) => {
    e.preventDefault();
    if (ed) { if (await save("/api/memory/edit", { id: ed.id, text: area.value, project: scope }, t("saved"))) { memEdit = null; memOpen.add(scope); renderMemory(); } }
    else if (await save("/api/memory/add", { text: area.value, project: scope }, t("memorySaved"))) { memOpen.add(scope); renderMemory(); }
  } },
    h("label", { class: "mem-field" }, h("span", {}, t("rule")), area),
    h("label", { class: "mem-field" }, h("span", {}, t("ruleFor")), choice(scopeOpts, scope, (v) => (scope = v))),
    count,
    h("div", { class: "mem-actions" },
      button({ type: "submit", class: "primary", "data-icon": ed ? "check" : "plus" }, t(ed ? "saveRule" : "addRule")),
      ed ? button({ onclick: () => { memEdit = null; renderMemory(); } }, t("cancel")) : null));
  const section = (title, id, ...body) => h("section", { class: "mem-section", id }, h("div", { class: "mem-section-head" }, h("h3", {}, title)), h("div", { class: "mem-card" }, ...body));

  el.replaceChildren(
    pageHead(t("memory"), "memory-title"),
    h("div", { class: "mem-toolbar" }, memBadge(t("savedRulesN", { n: L.num(m.items.length) })),
      m.items.length ? button({ id: "mem-export-all", "data-icon": "download", onclick: () => memExport(groups.filter(([, items]) => items.length), "all") }, t("exportAll")) : null),
    h("p", { class: "note mem-intro" }, t("memoryNote")),
    waiting,
    h("div", { class: "mem-folders" }, ...groups.map(folder)),
    budget,
    section(t(ed ? "editRule" : "newRule"), "mem-new", form),
    section(t("codebaseIndex"), "mem-index",
      h("div", { class: "set-row set-stack mem-index-row" }, icon("database"),
        h("span", { class: "set-label" }, t("codebaseSearch"), h("small", { class: "note" }, t("codebaseNote"))),
        button({ class: "small", onclick: () => openSetPage("plugins") }, t("openPlugins")))));
  drawIcons(el);
}

/* ---- CON-35: the console itself: its version, its data folder, and Restart (reads everything again from the store) ---- */
function renderConsoleCard() {
  // CON-177: the approved design: a hero card (icon, name, Ready), then Installation and Maintenance as boxes of rows
  const fact = (ic, label, note, value, mono) => h("div", { class: "set-row set-way" }, icon(ic),
    h("span", { class: "set-label" }, label, note && h("small", { class: "note" }, note)), h("code", { class: "set-code" + (mono ? " mono" : ""), dir: "ltr" }, value));
  const act = (ic, label, note, ...ctl) => h("div", { class: "set-row set-way set-stack" }, icon(ic),  // CON-255: the button under the words
    h("span", { class: "set-label" }, label, note && h("small", { class: "note" }, note)), h("span", { class: "set-ctl" }, ...ctl));
  $("#card-console").replaceChildren(...[pageHead(t("consoleCard")),
    h("div", { class: "con-hero" }, h("span", { class: "con-hero-icon" }, icon("terminal", 32)),
      h("div", { class: "con-hero-text" }, h("span", { class: "note" }, t("conHero")), h("h3", {}, t("consoleCard")), h("p", { class: "note" }, t("conTagline"))),
      h("span", { class: "status-pill ok" }, h("span", { class: "dot", "aria-hidden": "true" }), h("span", {}, t("conReady")))),
    devSection(t("conInstall"),
      fact("box", t("version"), t("conVersionNote"), "v" + (S.st.server_version || S.st.version?.installed || "")),
      fact("folder", t("dataFolder"), t("dataFolderNote"), S.st.home || "", true)),
    devSection(t("conMaint"),
      act("refresh", t("restart"), t(S.st.inside_agent ? "restartNote" : "restartReloadNote"),
        button({ type: "button", id: "btn-restart", "data-icon": "power", onclick: restartConsole }, t("restart"))),
      act("globe", t("hardRefresh"), t("hardRefreshNote"), button({ type: "button", id: "btn-hard", "data-icon": "refresh", onclick: hardRefresh }, t("hardRefresh"))),
      S.st.can_update && act("download", t("conUpdateRow"), t("updateNote"), updateButton()),
      // CON-158: Updates live inside Console, with the log
      S.st.can_update && autoUpdateSwitch(),
      setRow("edit", t("log"), "", () => openSetPage("log"), { "data-page": "log" })),
    devSection(t("source"), act("code", t("sourceName"), h("bdi", { dir: "ltr" }, "bezzad / console" + (S.st.server_commit ? " · " + t("revision") + " " + S.st.server_commit.slice(0, 7) : "")),
      h("a", { class: "button small out", href: "https://github.com/bezzad/console" + (S.st.server_commit ? "/tree/" + S.st.server_commit : ""), target: "_blank", rel: "noopener noreferrer" }, t("viewSource"))))].filter(Boolean));
  drawIcons($("#card-console"));
  if (updating) drawUpdate(updating);
  else if (S.st.can_update) api("/api/update").then((st) => { if (!updating && st.state === "waiting") drawUpdate(st); }).catch(() => {});
}
/* ---- CON-19: the 🐚 Shell is on by default; this switch turns it off and on ---- */
function shellSwitch() {
  return setSwitch("terminal", "shell_enabled", "shellSwitch", "shellSwitchNote", S.st.shell_enabled !== false, async (box) => {
    try { S.st = { ...S.st, ...await api("/api/settings", { shell_enabled: box.checked }) }; closeTerm(); toast(t("saved")); }
    catch (e) { box.checked = !box.checked; toast(e.message, "error"); }
  });
}
/* ---- CON-67: Automatic update: the console checks by itself and installs only when nothing is working and nobody uses it ---- */
function autoUpdateSwitch() {
  return setSwitch("download", "auto_update", "autoUpdate", "autoUpdateNote", S.st.auto_update !== false, async (box) => {
    try { S.st = { ...S.st, ...await api("/api/settings", { auto_update: box.checked }) }; toast(t("saved")); }
    catch (e) { box.checked = !box.checked; toast(e.message, "error"); }
  });
}

/* ---- CON-53: Check for update. The agent downloads the newest release from Dalan, checks its signature and hash, and
   starts again in it; the button shows each step live (checking, downloading with its percent, verifying, the old and the
   new version), then the page waits for the console and loads again. ---- */
let updating = null;   // the step on the button while a run goes on
function updateButton() {
  return button({ type: "button", id: "btn-update", class: "update-btn", "data-icon": "download", onclick: checkUpdate },
    h("span", { class: "update-text", "aria-live": "polite" }, t("checkUpdate")));
}
const versions = (from, to) => h("bdi", { dir: "ltr", class: "mono" }, to && to !== from ? `${from} → ${to}` : from);
/** Draws a step on the button: its words, a turning icon while busy, and the download's percent as a fill. */
function drawUpdate(step) {
  const b = $("#btn-update"); if (!b) return;
  const busy = ["checking", "downloading", "verifying", "ready"].includes(step.state);
  b.disabled = busy; b.classList.toggle("busy", busy); b.classList.toggle("done", step.state === "ready" || step.state === "waiting");
  b.style.setProperty("--p", step.state === "downloading" && step.percent >= 0 ? step.percent + "%" : ["verifying", "ready", "waiting"].includes(step.state) ? "100%" : "0%");
  const text = b.querySelector(".update-text");
  const words = {
    checking: [t("updChecking")],
    downloading: [t("updDownloading"), " ", versions(step.to), step.percent >= 0 ? ` · ${L.num(step.percent)}${L.lang === "fa" ? "٪" : "%"}` : ""],
    verifying: [t("updVerifying")],
    ready: [versions(step.from, step.to), " · ", t("updRestarting")],
    waiting: [versions(step.from, step.to), " · ", t("updWaiting")],
  }[step.state] || [t("checkUpdate")];
  text.replaceChildren(...words);
}
async function checkUpdate() {
  let step;
  try { step = await api("/api/update", {}); } catch (e) { toast(e.message, "error"); return; }
  updating = step; drawUpdate(step);
  while (["checking", "downloading", "verifying"].includes(step.state)) {
    await new Promise((ok) => setTimeout(ok, 500));
    try { step = await api("/api/update"); } catch { continue; }
    updating = step; drawUpdate(step);
  }
  updating = null;
  if (step.state === "current") { toast(t("updCurrent", { v: step.from }), "ok"); drawUpdate(step); return; }
  if (step.state !== "ready") { toast(t("updFailed", { why: step.error || step.state }), "error"); drawUpdate(step); return; }
  updating = step;
  store.set("updated", { from: step.from, to: step.to });
  const until = Date.now() + 180000;   // the launcher switches, then the new version opens the console again
  await new Promise((ok) => setTimeout(ok, 3000));
  while (Date.now() < until) {
    try { if ((await fetch(rel("/api/build"), { cache: "no-store" })).ok) { location.reload(); return; } } catch {}
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  updating = null; drawUpdate({ state: "idle" });
  toast(t("restartSlow"), "error");
}
/** After the reload: the version that runs now says whether the update took (the launcher goes back when the new one fails). */
function updateResult() {
  const u = store.get("updated", null); if (!u || !S.st) return;
  store.set("updated", null);
  const now = String(S.st.server_version || "").split("+")[0];
  if (now === u.to) toast(t("updDone", { from: u.from, to: u.to }), "ok");
  else toast(t("updBack", { to: u.to, now }), "error");
}
/** CON-40: the page from scratch: the app's service worker and its caches are removed, then the page loads again from the console. */
async function hardRefresh() {
  Speech.forget();
  try {
    for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) await r.unregister();
    for (const k of await caches?.keys() ?? []) await caches.delete(k);
  } catch {}
  location.reload();
}
async function restartConsole() {
  if (!await ask(t(S.st.inside_agent ? "restartAsk" : "reloadAsk"), t("restart"))) return;
  let r;
  try { r = await api("/api/restart", {}); } catch (e) { toast(e.message, "error"); return; }
  if (!r.restarting) { S.st = { ...S.st, ...r.state }; toast(t("reloaded")); renderPicks(); renderSettings(); loadUsage(true); return; }
  toast(t("restarting"), "info");
  const until = Date.now() + 90000;
  await new Promise((ok) => setTimeout(ok, 1500));
  while (Date.now() < until) {  // the launcher starts it again in a few seconds; then the page loads fresh
    try { if ((await fetch(rel("/api/build"), { cache: "no-store" })).ok) { location.reload(); return; } } catch {}
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  toast(t("restartSlow"), "error");
}

/** A page's head: its title (shown big at the top of the page, so here only for screen readers) and its extra buttons. */
function pageHead(title, id, ...extra) {
  const h2 = h("h2", { class: "card-title sr-only", id }, title);
  return extra.length ? h("div", { class: "card-head page-tools" }, h2, h("span", { class: "fold-end" }, ...extra)) : h2;
}

/* ---- CON-78: Settings is one list, like a phone's: the accounts on top, then groups of rows; a row with › opens its own
   page (#settings/<page>) with a back button; switches and the language change in the list itself ---- */
const SET_PAGES = { general: "general", models: "models", accounts: "accounts", memory: "memory", folders: "folders", plugins: "plugins",
  tokens: "tokenHistory", devices: "devices", network: "network", gateway: "gatewayTitle", appearance: "groupLook", language: "uiLanguage", console: "consoleCard", changes: "changes", log: "log" };
/* CON-158: on a computer the menu and one page sit side by side, General when none is picked; on a phone the list, then
   one page with Back. "Settings" is written once: the list's title on a phone, the menu's head on a computer. */
const SET_WIDE = matchMedia("(min-width: 50em)");
SET_WIDE.addEventListener("change", () => { if (S.view === "settings") drawSetPage(); });
/** The settings page in the address (#settings/models), or "" for the list. */
function setPageOf(hash = location.hash) {
  const [v, p] = hash.slice(1).split("/");
  if (v === "settings" && p === "chat") return "models";  // CON-183: the old Chat page is now part of Models
  if (v === "settings" && p === "codex") return "accounts";  // CON-239: the Codex accounts are cards of AI accounts
  return v === "settings" && p in SET_PAGES ? p : "";
}
let setFromList = false;  // the page was opened from the list: the back button is the browser's back
function openSetPage(page) { setFromList = true; S.setPage = page; location.hash = "settings/" + page; drawSetPage(); }
function setBack() {
  if (setFromList) { setFromList = false; history.back(); return; }
  location.replace("#settings");
}
/** CON-236: on a computer the menu folds away (kept in this browser); the button at the page's start brings it back. */
function setCollapsed(on) { store.set("set.collapsed", !!on); drawSetPage(); }
$("#set-expand").onclick = () => setCollapsed(false);
/** Shows the list or one page, with its title and the back button. */
function drawSetPage() {
  let p = S.setPage || "";
  if (!$("#set-home")) return;
  const wide = SET_WIDE.matches;
  if (!p && wide) p = "general";
  $("#view-settings").classList.toggle("set-wide", wide);
  $("#view-settings").classList.toggle("set-collapsed", wide && !!store.get("set.collapsed", false));
  $("#set-home").hidden = !!p && !wide;
  for (const k in SET_PAGES) $("#card-" + k).hidden = k !== p;
  if (p === "devices" && !devList?.busy) devLoad();  // CON-179: the list is read again each time the page opens
  if (p === "accounts") loadCodexUsage(false);  // CON-301: the Codex cards' quotas
  $("#set-back").hidden = !p || wide;
  $("#set-title").textContent = t(p ? SET_PAGES[p] : "settings");
  $("#network-status").hidden = p !== "network";  // CON-427
  // the approved design's page heading: the page's icon in a tile, its title and one line on what it holds
  $("#set-icon").hidden = $("#set-desc").hidden = !p;
  $("#set-icon").replaceChildren(...(p ? [icon(SET_ICONS[p] || "cog", 24)] : []));
  $("#set-desc").textContent = p ? t("setDesc_" + p) : "";
  $(".set-bar").classList.toggle("set-bar-page", !!p);
  const menu = MENU_OF[p] || p;
  for (const r of $$("#set-home .set-row[data-page]")) if (r.dataset.page === menu) r.setAttribute("aria-current", "page"); else r.removeAttribute("aria-current");
  $("#view-settings").scrollTop = 0;
  watchLog();
  if (p === "tokens") loadHistory();
  showGatewayCard();
  if (p === "gateway") loadGateway();
  if (p === "changes" && !changes?.list && !changes?.busy) loadChanges();
  focusProjectPart(p);
  if (p === "models" && S.focusMaximum) {  // CON-563: from the threads list
    S.focusMaximum = false;
    $('#card-models [name="thread_max"]')?.focus({ preventScroll: true });
    $('#card-models [name="thread_max"]')?.scrollIntoView({ block: "center" });
  }
}
/* each page's icon in its heading: the one of its menu row */
const SET_ICONS = { general: "cog", models: "box", accounts: "bot", memory: "database", folders: "folder",
  plugins: "box", tokens: "chart", devices: "monitor", network: "globe", gateway: "code", appearance: "sun", language: "globe", console: "code", changes: "history", log: "clock" };
/* the menu row a page belongs to: its parts under General, Codex under AI accounts, the log under Console */
const MENU_OF = { chat: "general", folders: "general", log: "console" };
/** CON-158: a project's gear (Projects tab) opens its block in Projects; New project opens the form there. */
function focusProjectPart(p, scroll = true) {
  if (p !== "folders" || !S.focusProject) return;
  const want = S.focusProject; S.focusProject = null;
  const part = want === true ? $("#card-folders .new-project") : $$("#card-folders .project").find((x) => x.dataset.project === want);
  if (!part) return;
  if (scroll) part.scrollIntoView({ block: "start" });
  (want === true ? part.querySelector("input") : part.querySelector(".proj-pick"))?.focus({ preventScroll: true });
}

/* the parts of the list */
const usedPct = (n) => L.num(n) + (L.lang === "fa" ? "٪" : "%");
/** A row that opens a page (or does something): its icon, its name, a short value, then ›. */
function setRow(iconName, label, value, onclick, { valueId, note, ...props } = {}) {
  return button({ class: "set-row", onclick, ...props }, icon(iconName),
    h("span", { class: "set-label" }, label, note && h("small", { class: "note" }, note)), h("span", { class: "set-value", dir: "auto", id: valueId }, value || ""), icon("next", 18));
}
/** A row with a control of its own at the end (a number with its unit, a choice): its icon, its name, one grey line.
 *  A button goes under the words (CON-255). */
const setField = (iconName, label, note, control) => h("div", { class: "set-row set-control" + (control?.tagName === "BUTTON" ? " set-stack" : "") }, icon(iconName),
  h("span", { class: "set-label" }, label, note && h("small", { class: "note" }, note)), control);
/** An on/off row: its icon, its name with one short line under it, the switch at the end. */
function setSwitch(iconName, name, label, note, on, onchange) {
  const box = h("input", { type: "checkbox", role: "switch", class: "switch", name, onchange: () => onchange(box) });
  box.checked = on;
  return h("label", { class: "set-row set-toggle" }, icon(iconName),
    h("span", { class: "set-label" }, t(label), h("small", { class: "note" }, t(note))), box);
}
/** A local on/off kept on this device. */
function setLocal(iconName, key, label, note, after) {
  return setSwitch(iconName, key, label, note, store.get(key, true), (box) => { store.set(key, box.checked); after?.(); toast(t("saved")); });
}
const setGroup = (title, ...rows) => h("section", { class: "set-group" },
  title && h("h2", { class: "set-group-title" }, title), h("div", { class: "set-list" }, ...rows.filter(Boolean)));

/** CON-79: the theme as three small pictures of the page. */
function themePicker() {
  // CON-187: the approved design's cards: a small picture of the console in that theme, then its icon, name and a round mark
  const opt = (v, label, ic) => h("label", { class: "theme-opt" },
    h("input", { type: "radio", name: "theme", value: v, checked: L.themePick() === v, onchange: () => { L.setTheme(v); renderLook(); toast(t("saved")); } }),
    h("span", { class: "theme-pic theme-" + v, "aria-hidden": "true" }, h("span", { class: "tp-top" }), h("span", { class: "tp-rail" }), h("span", { class: "tp-list" }),
      h("span", { class: "tp-main" }, h("i"), h("i"), h("b"))),
    h("span", { class: "theme-name" }, icon(ic, 16), h("span", {}, label), h("span", { class: "theme-check", "aria-hidden": "true" }, icon("check", 12))));
  return h("section", { class: "look-sec" }, h("h3", { class: "set-group-title" }, t("theme")), h("p", { class: "note" }, t("themeNote")),
    h("div", { class: "theme-opts", role: "radiogroup", "aria-label": t("theme") },
      opt("light", t("themeLight"), "sun"), opt("dark", t("themeDark"), "moon"), opt("system", t("themeSystem"), "monitor")));
}
/** CON-187: Reduce motion, kept on this device: no transitions or moving progress (the device's own setting works too). */
function motionPart() {
  return h("section", { class: "look-sec" }, h("h3", { class: "set-group-title" }, t("motion")),
    h("div", { class: "set-box" }, setSwitch("leaf", "reduceMotion", "reduceMotion", "reduceMotionNote", store.get("reduceMotion", false) === true,
      (box) => { store.set("reduceMotion", box.checked); applyMotion(); toast(t("saved")); })));
}
function applyMotion() { document.body.classList.toggle("reduce-motion", store.get("reduceMotion", false) === true); }

/** CON-80: Sign out: the cookie ends on the console, this device forgets the page, then Dalan ends the passkey login. */
async function signOut() {
  if (!await ask(t("signOutAsk"), t("signOut"), true)) return;
  let next = "./";
  try { next = (await api("/api/logout", {})).next || next; } catch (e) { toast(e.message, "error"); return; }
  Speech.forget(); S.mainList = null;  // CON-624
  try { localStorage.clear(); sessionStorage.clear(); indexedDB.deleteDatabase("console-trip"); } catch {}
  try {
    for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) await r.unregister();
    for (const k of await caches?.keys() ?? []) await caches.delete(k);
  } catch {}
  location.replace(next);
}

/* CON-158: the list is the approved design's menu, General first; each row opens its page */
function renderSetHome() {
  const el = $("#set-home"); if (!el) return;
  const st = S.st, page = (id, ic, label, value, extra = {}) => setRow(ic, t(label), value, () => openSetPage(id), { "data-page": id, ...extra });
  const look = { light: "themeLight", dark: "themeDark", system: "themeSystem" }[L.themePick()];
  el.replaceChildren(
    h("div", { class: "set-menu-head" }, h("h2", { class: "set-menu-title" }, t("settings")),
      iconButton("panel-left", t("setCollapse"), () => setCollapsed(true), "set-collapse")),  // CON-236
    h("div", { class: "set-list set-menu" },
      page("general", "cog", "general", ""),
      page("accounts", "bot", "accounts", defaultName()),
      page("models", "box", "models", enginesOn(st.models).map((e) => ENGINE_NAME[e]).join(" · ")),
      page("tokens", "chart", "tokenHistory", "", { id: "btn-token-history" }),
      page("memory", "database", "memory", "", { valueId: "set-mem-n" }),
      page("plugins", "box", "plugins", pluginsMissing(), { valueId: "set-plugins-n" }),
      page("devices", "monitor", "devices", ""),
      page("network", "globe", "network", networkValue(), { valueId: "set-network" }),
      page("gateway", "code", "gatewayTitle", ""),
      page("appearance", "sun", "groupLook", look ? t(look) : ""),
      page("language", "globe", "uiLanguage", L.lang === "fa" ? "فارسی" : "English"),
      page("console", "code", "consoleCard", st.server_version ? "v" + String(st.server_version).split("+")[0] : ""),
      page("changes", "history", "changes", "")),
    h("div", { class: "set-list" }, button({ class: "set-row danger", id: "btn-signout", onclick: signOut }, icon("exit"), h("span", { class: "set-label" }, t("signOut")))));
}
/** A page's own groups (CON-158): its title for screen readers, one grey line, then its groups. */
const setPage = (id, title, note, ...parts) => $("#card-" + id)?.replaceChildren(pageHead(t(title)), note && h("p", { class: "note" }, t(note)), ...parts.filter(Boolean));
function renderGeneral() {
  const st = S.st, ps = st.projects || [];
  setPage("general", "general", "",
    devSection(t("groupWorkspace"),
      // CON-183: as the approved design: the selected project's own settings, then the terminal
      setField("folder", t("projectDetails"), t("projectDetailsNote"), button({ type: "button", class: "small", id: "btn-manage-project", onclick: () => {
        const name = [S.project, store.get("home.project", "")].find((n) => ps.some((p) => p.name === n)) || ps[0]?.name;
        if (name) openProjectSettings(name); else openNewProject();  // CON-190: the project's own settings dialog, never the old page
      } }, t("manageProject"))),
      shellSwitch()),
    devSection(t("groupNav"),
      setLocal("archive", "showOutside", "showOutside", "showOutsideNote"),
      setLocal("phone", "tabLabels", "tabLabels", "tabLabelsNote", tabLabels)),
    devSection(t("groupContext"), ...savingRows()));
}
/* ---- CON-167: Devices as the approved design: Add a device asks the kind, then its own flow inside the console. A phone
   gets the QR of Dalan's one-time link (POST /.dalan/passkey/device, SITE-61) with the time left, Copy link and New code;
   a computer gets the setup command and the six-digit code it prints (POST /.dalan/passkey/approve, SITE-62). Both
   calls are Dalan's own, on this console's address, only with the passkey login. Nothing here is a sample. ---- */
let devPair = null, devTimer = 0;  // {kind, url, svg, end, busy, error, code, done}
const devCall = async (path, body) => {
  let r, j = {};
  try { r = await fetch("/.dalan/passkey/" + path, body === undefined ? { credentials: "same-origin", cache: "no-store" } : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw { error: "no_dalan" }; }
  if (!(r.headers.get("content-type") || "").includes("json")) throw { error: "no_dalan" };
  j = await r.json().catch(() => ({}));
  if (j.error === "passkey_required") stillSignedIn();  // CON-474
  if (!r.ok) throw { error: j.error || (r.status === 404 ? "no_dalan" : "failed") };
  return j;
};
const devWhy = (e) => t({ no_dalan: "devNoDalan", too_many_attempts: "devTooMany", code_not_found: "devCodeNotFound", this_device: "devThisOne" }[e?.error] || "devFailed");
/* ---- CON-179: Connected devices: the owner's passkeys from Dalan (GET /.dalan/passkey/devices, SITE-63), this browser's
   marked, every other one with Revoke (asks first; POST /.dalan/passkey/revoke). Names and times only, never a key. ---- */
let devList = null;  // null: not asked yet; {busy} | {devices} | {error}
async function devLoad() {
  devList = { busy: true }; renderDevices();
  try { devList = { devices: (await devCall("devices")).devices || [] }; }
  catch (e) { devList = { error: e?.error === "passkey_required" ? t("devLoginFirst") : devWhy(e) }; }
  renderDevices();
}
async function devRevoke(d) {
  if (!await ask(t("devRevokeAsk", { name: d.name }), t("devRevoke"), true)) return;
  try {
    await devCall("revoke", { id: d.id });
    devList.devices = devList.devices.filter((x) => x.id !== d.id); renderDevices();
    toast(t("devRevoked", { name: d.name }));
  } catch (e) { toast(devWhy(e), "error"); }
}
const devWhen = (iso) => { const at = Date.parse(iso); return at ? L.ago(at / 1000) : "—"; };
function devConnected() {
  const l = devList || {};
  if (l.busy) return h("p", { class: "note dev-list-note", role: "status" }, t("devLoading"));
  if (l.error) return h("p", { class: "dev-error dev-list-note", role: "alert" }, l.error);
  if (!l.devices?.length) return h("p", { class: "note dev-list-note" }, t("devNone"));
  return l.devices.map((d) => h("div", { class: "set-row set-control dev-row" },
    icon(/phone|android|ipad|tablet|mobile/i.test(d.name) ? "phone" : "monitor"),
    h("span", { class: "set-label" }, h("span", { class: "dev-name" }, h("bdi", {}, d.name)),
      h("small", { class: "note" }, t("devAdded", { when: devWhen(d.created_at) }) + (d.last_used_at ? " · " + t("devUsed", { when: devWhen(d.last_used_at) }) : ""))),
    d.current ? h("span", { class: "badge" }, t("devThis"))
      : button({ class: "small", "data-icon": "trash", "aria-label": t("devRevoke") + " " + d.name, onclick: () => devRevoke(d) }, t("devRevoke"))));
}
/** The console's own name on Dalan (mypc in mypc.dalans.ir), for the setup command; "mypc" elsewhere. */
function devSite() {
  const parts = location.hostname.split(".");
  return parts.length > 2 && !/^\d+$/.test(parts.at(-1)) ? parts[0] : "mypc";
}
function devLeft() {
  const el = $("#dev-left"); if (!devPair || devPair.kind !== "phone") { clearInterval(devTimer); return; }
  const ms = devPair.end - Date.now();
  if (ms <= 0) { clearInterval(devTimer); devPair.expired = true; renderDevices(); return; }
  const s = Math.ceil(ms / 1000);
  if (el) el.textContent = t("devLeft", { time: L.num(Math.floor(s / 60)) + ":" + (s % 60 < 10 ? L.num(0) : "") + L.num(s % 60) });
}
async function devQr(byHand) {
  if (!devPair || devPair.busy) return;
  Object.assign(devPair, { busy: true, error: "" }); renderDevices();
  try {
    const made = await devCall("device", { lang: L.lang });
    if (!devPair) return;
    Object.assign(devPair, { url: made.url, svg: made.svg, end: Date.parse(made.expires_at), expired: false });
    clearInterval(devTimer); devTimer = setInterval(devLeft, 1000);
    if (byHand) toast(t("devNewReady"));
  } catch (e) {
    if (e?.error === "passkey_required") return;  // the page goes to the login
    if (devPair) devPair.error = devWhy(e);
    toast(devWhy(e), "error");
  } finally { if (devPair) { devPair.busy = false; renderDevices(); devLeft(); } }
}
async function devApprove() {
  const typed = (devPair.code || "").trim();
  if (!/^[0-9]{6}$/.test(typed)) { devPair.error = t("devSixDigits"); renderDevices(); $("#dev-code")?.focus(); toast(devPair.error, "error"); return; }
  Object.assign(devPair, { busy: true, error: "", done: "" }); renderDevices();
  try {
    const ok = await devCall("approve", { code: typed });
    Object.assign(devPair, { code: "", done: t("devApproved", { site: ok.site }) });
    toast(devPair.done);
  } catch (e) { devPair.error = devWhy(e); toast(devPair.error, "error"); }
  finally { devPair.busy = false; renderDevices(); }
}
function devStart(kind) { devPair = { kind, code: "" }; renderDevices(); if (kind === "phone") devQr(false); $("#dev-flow")?.scrollIntoView({ block: "nearest" }); }
function devCancel() { clearInterval(devTimer); devPair = null; renderDevices(); toast(t("devCancelled"), "info"); }
/** The server's own SVG (PasskeyLinks.Svg), parsed as SVG, so nothing in it runs. */
function devSvg(text) {
  try {
    const pic = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
    return pic.nodeName.toLowerCase() === "svg" ? document.importNode(pic, true) : null;
  } catch { return null; }
}
const devSection = (title, ...body) => h("section", { class: "set-sec" }, h("div", { class: "set-sec-head" }, h("h3", {}, title)), h("div", { class: "set-box" }, ...body));
const devCopy = async (text, done) => { const ok = await copyText(text); toast(t(ok ? done : "copyFailed"), ok ? "ok" : "error"); };
function devFlow() {
  const p = devPair, phone = p.kind === "phone";
  const head = h("div", { class: "dev-head" }, icon(phone ? "phone" : "monitor", 20),
    h("div", {}, h("h4", {}, t(phone ? "devPairPhone" : "devPairComputer")), h("p", { class: "note" }, t(phone ? "devPhoneIntro" : "devComputerIntro"))));
  const error = h("p", { class: "dev-error", role: "alert", "aria-live": "polite" }, p.error || "");
  if (phone) {
    const pic = p.svg && !p.expired ? devSvg(p.svg) : null;
    return h("div", { class: "dev-flow", id: "dev-flow" }, head,
      h("div", { class: "dev-qr" },
        h("div", { class: "dev-qr-frame" + (pic ? "" : " empty"), role: "img", "aria-label": t("devQr"), "aria-busy": String(!!p.busy) }, pic || (p.busy ? h("span", { class: "dev-spin", "aria-hidden": "true" }) : icon("phone", 32))),
        h("div", { class: "dev-qr-notes" }, h("strong", {}, t("devOneTime")),
          h("p", { class: "note", id: "dev-left", "aria-live": "polite" }, p.expired ? t("devExpired") : p.busy && !p.svg ? t("devMaking") : ""),
          ...["devStep1", "devStep2", "devStep3"].map((k, i) => h("span", { class: "dev-step" }, L.num(i + 1) + ". " + t(k))))),
      error,
      h("div", { class: "dev-actions" },
        p.url && !p.expired ? button({ "data-icon": "copy", onclick: () => devCopy(p.url, "devLinkCopied") }, t("devCopyLink")) : null,
        button({ class: "primary", "data-icon": "refresh", disabled: !!p.busy, id: "dev-new", onclick: () => devQr(true) }, t("devNewCode")),
        button({ onclick: devCancel }, t("cancel"))));
  }
  const cmd = `dalan console setup --name ${devSite()}`;
  const input = h("input", { id: "dev-code", class: "field", name: "code", dir: "ltr", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 6,
    placeholder: "123456", required: true, value: p.code || "", "aria-describedby": "dev-code-hint", oninput: (e) => { p.code = e.target.value.replace(/\D/g, ""); if (e.target.value !== p.code) e.target.value = p.code; } });
  return h("div", { class: "dev-flow", id: "dev-flow" }, head,
    h("div", { class: "dev-steps" },
      h("span", { class: "dev-step" }, L.num(1) + ". " + t("devCStep1")),
      h("div", { class: "dev-cmd" }, h("code", { dir: "ltr", translate: "no" }, cmd), button({ "data-icon": "copy", onclick: () => devCopy(cmd, "copied") }, t("devCopyCmd"))),
      h("span", { class: "dev-step" }, L.num(2) + ". " + t("devCStep2")),
      h("form", { class: "dev-code", onsubmit: (e) => { e.preventDefault(); devApprove(); } },
        h("label", { class: "mem-field", for: "dev-code" }, h("span", {}, t("devCode")), input),
        h("p", { class: "note", id: "dev-code-hint" }, t("devCodeHint")),
        error,
        p.done ? h("p", { class: "mem-status", role: "status" }, icon("check", 16), p.done) : null,
        h("div", { class: "dev-actions" },
          button({ type: "submit", class: "primary", "data-icon": "check", disabled: !!p.busy }, t("devApprove")),
          button({ onclick: devCancel }, t("cancel"))))));
}
function renderDevices() {
  const way = (ic, title, note, text) => h("div", { class: "set-row set-way" }, icon(ic),
    h("span", { class: "set-label" }, t(title), h("small", { class: "note" }, t(note)),
      h("span", { class: "dev-cmd small" }, h("code", { dir: "ltr", translate: "no" }, text), iconButton("copy", t("copy"), () => devCopy(text, "copied"), "small"))));
  let kind = "computer";
  const chooser = h("div", { class: "dev-start" }, h("p", { class: "note" }, t("devChoose")),
    h("form", { class: "dev-form", onsubmit: (e) => { e.preventDefault(); devStart(kind); } },
      h("label", { class: "mem-field" }, h("span", {}, t("devKind")),
        choice([["computer", t("devKindComputer")], ["phone", t("devKindPhone")]], kind, (v) => (kind = v), { id: "dev-kind", class: "field" })),
      button({ type: "submit", "data-icon": "plus", id: "btn-add-device" }, t("devContinue"))));
  setPage("devices", "devices", "",
    devSection(t("devConnected"), ...[devConnected()].flat()),
    devSection(t("addDevice"), devPair ? devFlow() : chooser),
    devSection(t("devOther"), way("terminal", "devHere", "devHereNote", "dalan passkey link")));
  drawIcons($("#card-devices"));
}
function renderLook() {
  setPage("appearance", "groupLook", "", themePicker(), accentPicker(), motionPart(),
    h("p", { class: "note look-foot" }, icon("monitor", 14), h("span", {}, t("lookFoot"))));
  drawIcons($("#card-appearance"));
}
/** CON-160: the accent: round swatches of the approved colours, then a custom colour; a pick applies at once. */
function accentPicker() {
  const cur = L.accent(), own = cur.startsWith("#") ? cur : "#2874a6";
  const pick = (v) => { L.setAccent(v); renderLook(); toast(t("saved")); };
  const dot = (hex) => { const d = h("span", { class: "accent-dot", "aria-hidden": "true" }, icon("check", 14)); d.style.setProperty("--dot", hex); return d; };
  const swatch = ([id, hex]) => h("label", { class: "accent-opt", title: t("accent_" + id) },
    h("input", { type: "radio", name: "accent", value: id, checked: cur === id, onchange: () => pick(id), "aria-label": t("accent_" + id) }),
    dot(hex), h("span", {}, t("accent_" + id)));
  const curName = cur.startsWith("#") ? t("accentCustom") : t("accent_" + cur);
  // CON-187: the custom colour as the design: a picker and its hex, one line, and a preview of a button and a chip in it
  const color = h("input", { type: "color", class: "accent-custom", id: "accent-color", value: own, "aria-label": t("accentPickColor"), onchange: (e) => pick(e.target.value.toLowerCase()) });
  const hex = h("input", { type: "text", id: "accent-hex", dir: "ltr", maxlength: 7, value: own.toUpperCase(), spellcheck: "false", autocomplete: "off", "aria-label": t("accentHex"),
    onchange: (e) => { const v = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) pick((v.startsWith("#") ? v : "#" + v).toLowerCase()); else { toast(t("accentBadHex"), "error"); renderLook(); } } });
  const preview = h("div", { class: "accent-preview" + (cur.startsWith("#") ? "" : " off") }, h("span", { class: "note" }, t("preview")),
    h("span", { class: "status-pill" }, t("accentCustom")), button({ type: "button", class: "small primary", tabindex: "-1", "aria-hidden": "true" }, t("save")));
  if (cur.startsWith("#")) preview.style.setProperty("--brand", own);
  return h("div", {},
    h("section", { class: "look-sec" }, h("div", { class: "look-head" }, h("h3", { class: "set-group-title" }, t("accent")), h("span", { class: "look-cur" }, curName)),
      h("p", { class: "note" }, t("accentNote")),
      h("div", { class: "accent-opts", role: "radiogroup", "aria-label": t("accent") }, ...L.ACCENTS.map(swatch),
        h("label", { class: "accent-opt", title: t("accentCustom") },
          h("input", { type: "radio", name: "accent", value: "custom", checked: cur.startsWith("#"), onchange: () => pick(own), "aria-label": t("accentCustom") }),
          dot(own), h("span", {}, t("accentCustom"))))),
    h("section", { class: "look-sec" }, h("h3", { class: "set-group-title" }, t("accentCustomTitle")),
      h("div", { class: "card accent-own" + (cur.startsWith("#") ? " on" : "") },
        h("div", { class: "accent-own-row" }, field(t("accentPickColor"), color), field(t("accentHex"), hex)),
        h("p", { class: "note" }, t("accentOwnNote")), preview)));
}
/* ---- CON-166: Language as the approved design: the interface language as two choices, the dictation language on its
   own (voice.js reads it), and a preview of a mixed Persian and English chat ---- */
function renderLanguage() {
  const opt = ([id, name, note]) => button({ class: "lang-opt", role: "radio", "aria-checked": String(L.lang === id), "data-lang": id,
    onclick: () => { if (L.lang === id) return; setLanguage(id); toast(t("languageSaved")); } },
    h("span", { class: "lang-mark", "aria-hidden": "true", lang: id }, id === "en" ? "Aa" : "فا"),
    h("span", { class: "set-label" }, h("strong", { dir: "auto", lang: id }, name), h("small", { class: "note", dir: "auto" }, note)),
    h("span", { class: "lang-check", "aria-hidden": "true" }, icon("check", 14)));
  const dict = choice(DICT_LANGS.map(([v, name]) => [v, name || t("dictFollow")]), dictPick(),
    (v) => { store.set("dict", v); document.dispatchEvent(new Event("dalan:dict")); toast(t("saved")); }, { id: "set-dict", class: "field", "aria-label": t("dictRecog") });
  const speech = h("input", { type: "checkbox", role: "switch", class: "switch", name: "speech", onchange: () => { Speech.turnTo(speech.checked); toast(t("saved")); } });
  speech.checked = Speech.on();  // CON-545
  setPage("language", "uiLanguage", "",
    devSection(t("uiLangTitle"), h("div", { class: "lang-opts", role: "radiogroup", "aria-label": t("uiLangTitle") },
      ...[["en", "English", L.lang === "fa" ? "چپ به راست" : "Left to right"], ["fa", "فارسی", "راست به چپ"]].map(opt))),
    devSection(t("dictation"), h("div", { class: "set-row set-toggle" },
      h("span", { class: "set-label" }, t("dictRecog"), h("small", { class: "note" }, t("dictLangNote"))), dict),
      h("label", { class: "set-row set-toggle" }, h("span", { class: "set-label" }, t("speechHere"), h("small", { class: "note" }, t("speechHereNote"))), speech)),
    devSection(t("mixedTitle"), h("div", { class: "lang-sample" },
      h("span", { class: "mem-eyebrow" }, t("chatPreview")),
      h("p", { dir: "rtl", lang: "fa" }, "تغییرات پروژهٔ ", h("bdi", { dir: "ltr" }, "Dalan"), " آماده است. پیام‌ها و کدها جهت خواندن مستقل دارند."),
      h("pre", { dir: "ltr" }, h("code", {}, 'const project = "Dalan";')),
      h("p", { class: "note" }, t("mixedNote")))),
  );
}

/* ---- CON-488: the changes of the console, from the list the program carries (CON-487), 30 at a time ---- */
let changes = null;  // null: not asked yet; {busy} | {list} | {error}
let changesShown = 30;
async function loadChanges() {
  changes = { busy: true }; renderChanges();
  try {
    const r = await fetch("static/changelog.json", { credentials: "same-origin" });
    if (!r.ok) throw new Error(String(r.status));
    changes = { list: await r.json() };
  } catch { changes = { error: true }; }
  renderChanges();
}
const changeDay = (day) => new Date(day + "T00:00:00Z").toLocaleDateString(L.lang === "fa" ? "fa-IR" : "en-GB",
  { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
function renderChanges() {
  const c = changes || {}, list = c.list || [];
  const say = (key) => h("p", { class: "note", role: "status" }, t(key));
  const row = (x) => h("li", { class: "chg-row" },
    h("span", { class: "chg-title", dir: "ltr", lang: "en" }, x.title),
    h("span", { class: "chg-meta note" },
      x.version && h("bdi", { dir: "ltr" }, "v" + x.version), h("span", {}, changeDay(x.date)), x.fix && h("span", { class: "badge" }, t("chgFix"))));
  const rest = list.length - changesShown;
  setPage("changes", "changes", "",
    c.busy ? say("chgLoading") : c.error ? say("chgFailed") : c.list && !list.length ? say("chgEmpty") : null,
    list.length ? h("ul", { class: "set-box chg-list" }, ...list.slice(0, changesShown).map(row)) : null,
    rest > 0 ? button({ type: "button", id: "chg-more", onclick: () => { changesShown += 30; renderChanges(); } }, t("showMore", { n: L.num(Math.min(30, rest)) })) : null);
}

/** CON-500, CON-516, CON-519, CON-544. */
let gatewayRead, gatewayUpdating = false;
function gatewayProjectFields(data, change) {
  const number = (key, label, max) => {
    const input = h("input", { name: "gateway_" + key, type: "number", value: data[key], min: 1, max,
      step: 1, dir: "ltr", required: true, "aria-label": t(label) });
    input.onchange = () => {
      if (input.reportValidity()) change({ [key]: input.valueAsNumber });
      else input.value = data[key];
    };
    return h("div", { class: "gateway-actions" }, input);
  };
  const mode = choice(MODES.map(x => [x, t(x === "acceptEdits" ? "gatewayEditMode" : "mode_" + x)]), data.project_mode, async value => {
    if (value === "bypassPermissions" && !await ask(t("bypassAsk"), t("mode_bypassPermissions"), true)) {
      mode.value = data.project_mode;
      return;
    }
    change({ project_mode: value });
  }, { name: "gateway_project_mode", "aria-label": t("gatewayProjectMode") });
  return [
    setSwitch("folder", "gateway_projects", "gatewayProjects", "gatewayProjectsNote", data.projects, box => change({ projects: box.checked })),
    setField("lock", t("gatewayProjectMode"), t("gatewayProjectModeNote"), mode),
    setField("threads", t("gatewayProjectParallel"), null, number("project_parallel", "gatewayProjectParallel", 20)),
    setField("gauge", t("gatewayQuotaMin"), t("gatewayQuotaNote"), number("quota_min", "gatewayQuotaMin", 99)),
  ];
}
function gatewayFields(data, change) {
  const port = h("input", { type: "number", value: data.port, step: 1, dir: "ltr", required: true,
    "aria-label": t("gatewayPort") });
  const form = h("form", { class: "gateway-actions", onsubmit: (e) => {
    e.preventDefault();
    if (port.reportValidity()) change({ port: port.valueAsNumber });
  } }, port, button({ type: "submit", class: "small primary" }, t("gatewaySavePort")));
  const state = data.state === "on" ? "on" : data.state === "port_in_use" ? "port_in_use" : "off";
  return h("div", { class: "set-box gateway-fields" },
    setField("pulse", t("gatewayState"), "", h("span", { class: "status-pill " + ({ on: "ok", port_in_use: "bad", off: "idle" })[state],
      role: "status" }, t("gatewayState_" + state))),
    setSwitch("code", "gateway_on", "gatewayEnabled", "gatewayEnabledNote", data.on, box => change({ on: box.checked })),
    setField("globe", t("gatewayPort"), null, form),
    setField("globe", h("span", {}, t("gatewayAddress"), h("bdi", { class: "note gateway-value", dir: "ltr" }, data.address)), null),
    ...("projects" in data ? gatewayProjectFields(data, change) : []),
    ...(data.engines || []).map(e => setField("bot", e.name === "codex" ? "Codex" : "Claude",
      e.why && h("bdi", { dir: "auto" }, e.why),
      h("span", { class: "status-pill " + (e.check === "passed" ? "ok" : e.check === "failed" ? "bad" : "idle") },
        t("gatewayCheck_" + e.check)))));
}
// CON-516: show either a loading/error notice or the complete form, including after navigating away.
function showGatewayCard() {
  $("#gateway-loading").hidden = S.setPage !== "gateway" || !!gatewayRead;
  $("#card-gateway").hidden = S.setPage !== "gateway" || !gatewayRead;
  if (S.focusGatewayQuota && gatewayRead && S.setPage === "gateway") {
    S.focusGatewayQuota = false;
    $('#card-gateway [name="gateway_quota_min"]')?.scrollIntoView({ block: "center" });
  }
}
function readGatewaySettings(data) {
  gatewayRead = data;
  if (data.quota_min != null && S.st.gateway_quota_min !== data.quota_min) {
    S.st.gateway_quota_min = data.quota_min;
    renderAccounts();
  }
}
function renderGateway() {
  if (!gatewayRead) return;
  setPage("gateway", "gatewayTitle", "", gatewayFields(gatewayRead, updateGateway));
  showGatewayCard();
}
let gatewayLoading = false;
async function loadGateway(quiet = false) {
  if (gatewayUpdating || gatewayLoading) return;
  gatewayLoading = true;
  const previous = gatewayRead;
  if (!previous && !quiet) $("#gateway-loading").textContent = t("gatewayLoading");
  try {
    const data = await api("/api/gateway");
    if (gatewayUpdating || gatewayRead !== previous || JSON.stringify(data) === JSON.stringify(gatewayRead)) return;
    const port = $("#card-gateway input[type=number]");
    if (quiet && ($("#card-gateway :focus") || (port && port.valueAsNumber !== gatewayRead?.port))) return;
    readGatewaySettings(data);
    renderGateway();
  } catch {
    if (!quiet) {
      gatewayRead = null;
      $("#gateway-loading").replaceChildren(h("p", {}, t("gatewayLoadFailed")), button({ class: "small", onclick: () => loadGateway() }, t("tryAgain")));
      showGatewayCard();
    }
  } finally { gatewayLoading = false; }
}
async function updateGateway(body) {
  if (gatewayUpdating) return;
  gatewayUpdating = true;
  const card = $("#card-gateway");
  card?.setAttribute("aria-busy", "true");
  for (const control of $$("input, select, button", card)) control.disabled = true;
  try {
    readGatewaySettings(await api("/api/gateway", body));
    if (Object.keys(body).some(k => gatewayRead[k] !== body[k])) throw new Error(t("gatewaySaveFailed"));
    toast(t("saved"));
  } catch {
    toast(t("port" in body ? "gatewayInvalidPort" : "gatewaySaveFailed"), "error");
  } finally {
    gatewayUpdating = false;
    card?.removeAttribute("aria-busy");
    renderGateway();
  }
}
setInterval(() => {
  if (S.view === "settings" && S.setPage === "gateway" && !document.hidden) loadGateway(true);
}, 2000);

function renderSettings() {
  if (!S.st) return;
  S.memory = null;  // read again: a chat may have saved a rule
  $("#settings").replaceChildren(h("div", { id: "set-home", class: "set-home" }),
    h("div", { id: "gateway-loading", class: "set-card note", role: "status", hidden: true }, t("gatewayLoading")),
    ...Object.keys(SET_PAGES).map((k) => h("section", { class: "card set-card", id: "card-" + k, hidden: true })));
  renderModelsCard(); renderAccounts(); renderMemory(); renderFolders(); renderPlugins(); renderConsoleCard(); renderLog();
  renderGeneral(); renderDevices(); renderNetwork(); renderLook(); renderLanguage(); renderHistory(); renderChanges(); renderGateway();
  renderSetHome(); drawSetPage(); loadPlugins(); loadPrograms();
}
