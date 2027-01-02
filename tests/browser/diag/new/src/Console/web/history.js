/* CON-73: Token history: the tokens of every Claude and Codex session on this PC, by engine, model, day and app (CON-131).
   A page of ⚙︎ Settings (#settings/tokens, CON-170), also opened from the usage popover. The numbers come from /api/usage/history; nothing is stored. */
"use strict";
const HIST_RANGES = [[1, "range24h"], [7, "range7d"], [30, "range30d"], [90, "range90d"]];
const HIST_KINDS = [["input", "kindInput"], ["cache_read", "kindCacheRead"], ["cache_write", "kindCacheWrite"], ["output", "kindOutput"]];
const hist = { days: store.get("hist.days", 30), engine: store.get("hist.engine", "all"), source: store.get("hist.source", "all"), by: store.get("hist.by", "model"), data: null };
if (!HIST_RANGES.some(([v]) => v === hist.days)) hist.days = 30;
if (!["all", "claude", "codex"].includes(hist.engine)) hist.engine = "all";

/** Tokens in short: 950, 45.2K, 1.6M, 2.1B (page digits). */
function short(n) {
  for (const [v, s] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]])
    if (n >= v) return L.num(+(n / v).toFixed(n >= v * 100 ? 0 : n >= v * 10 ? 1 : 2)) + s;
  return L.num(n);
}
const pct = (n, all) => all ? L.num(+(n * 100 / all).toFixed(1)) + "%" : L.num(0) + "%";

/** A row of chips where one is on (role radio). */
function segment(label, options, value, onpick) {
  return h("div", { class: "chips hist-seg", role: "radiogroup", "aria-label": label },
    ...options.map(([v, text]) => button({ class: "chip", role: "radio", dir: "auto", "aria-checked": String(v === value), onclick: () => onpick(v) }, text)));
}

function openHistory() { popUsage(false); S.setPage = "tokens"; setFromList = false; show("settings"); }

async function loadHistory() {
  const box = $("#card-tokens");
  if (!hist.data) box.replaceChildren(h("p", { class: "note" }, t("reading")));
  try { hist.data = await api(`/api/usage/history?days=${hist.days}&engine=${hist.engine}` + (hist.source === "all" ? "" : `&source=${encodeURIComponent(hist.source)}`)); }
  catch (e) {
    if (hist.source !== "all") { hist.source = "all"; store.set("hist.source", "all"); return loadHistory(); }  // a kept app no longer valid
    toast(e.message, "error"); return;
  }
  renderHistory();
}

/** A Settings section of the page: its title (and a tool beside it), then one bordered box. */
const histSec = (title, body, tool, cls) => h("section", { class: "set-sec " + (cls || "") },
  h("div", { class: "set-sec-head hist-sec-head" }, h("h3", {}, title), tool), h("div", { class: "set-box" }, body));
const histStat = (label, value, note) => h("div", { class: "hist-stat" }, h("span", { class: "note" }, label), h("b", { class: "hist-big", dir: "ltr" }, value), h("small", { class: "note" }, note));

function renderHistory() {
  const d = hist.data, card = $("#card-tokens"); if (!d || !card) return;
  const head = [pageHead(t("tokenHistory"))];
  const pick = (k, v) => { hist[k] = v; store.set("hist." + k, v); loadHistory(); };
  // m235 L1: three chip rows (range, engine, app), each under its small label; refresh at the end of the first
  const row = (label, seg, ...extra) => h("div", { class: "hist-row" }, h("span", { class: "note hist-row-label" }, label), seg, ...extra);
  const tools = h("div", { class: "hist-tools" },
    row(t("histRange"), segment(t("histRange"), HIST_RANGES.map(([v, k]) => [v, t(k)]), hist.days, (v) => pick("days", v)),
      iconButton("refresh", t("refresh"), () => loadHistory())),
    row(t("engine"), segment(t("engine"), [["all", t("allEngines")], ["claude", "Claude"], ["codex", "Codex"]], hist.engine, (v) => pick("engine", v))));
  // CON-131: which app: All and every source found in the range
  const srcs = d.sources || [];
  if (srcs.length > 1 || hist.source !== "all")
    tools.append(row(t("histSource"), segment(t("histSource"), [["all", t("allSources")], ...srcs.map((x) => [x.source, sourceName(x.source)])], hist.source, (v) => pick("source", v))));
  const tot = d.total;
  if (!tot.processed) {
    card.replaceChildren(...head, tools, h("div", { class: "set-box" }, h("p", { class: "note hist-pad" }, t("histEmpty"))));
    drawIcons(card); return;
  }
  // the approved design: three stat cards (no cost: the console shows none), then the chart with each engine's key
  const stats = h("div", { class: "hist-stats" },
    histStat(t("histProcessed"), short(tot.processed), t("histSessions", { n: L.num(tot.sessions) })),
    histStat(t("kindOutput"), short(tot.output), t("histShare", { p: pct(tot.output, tot.processed) })),
    histStat(t("histSessionsTitle"), L.num(tot.sessions), d.engines.map((e) => ENGINE_NAME[e.engine]).join(" · ")));
  const chartSec = histSec(t(d.days === 1 ? "histHourly" : "histDaily"), h("div", { class: "hist-pad" },
    h("div", { class: "hist-engines" }, ...d.engines.map((e) => h("span", { class: "hist-engine " + e.engine },
      h("span", { class: "dot", "aria-hidden": "true" }), h("b", {}, ENGINE_NAME[e.engine]), " ", h("b", { dir: "ltr" }, short(e.processed)),
      h("small", { class: "note" }, t("histSessions", { n: L.num(e.sessions) }), " · ", t("histShare", { p: pct(e.processed, tot.processed) }))))),
    chart(d)), null, "hist-chart-sec");
  // CON-131: each app's tokens and share, to compare what each one burns
  const all = srcs.reduce((n, x) => n + x.processed, 0), top = srcs[0]?.processed || 1;
  const apps = histSec(t("histByApp"), h("div", { class: "hist-pad" }, h("table", { class: "hist-table" },
    h("thead", {}, h("tr", {}, h("th", {}, t("histSource")), h("th", {}, t("histShareCol")), h("th", {}, t("histTokens")))),
    h("tbody", {}, ...srcs.map((x) => h("tr", { "data-source": x.source, class: x.source === hist.source ? "on" : null },
      h("td", {}, h("span", { class: "hist-model" }, h("b", { dir: "auto" }, sourceName(x.source)), h("small", { class: "note" }, t("histSessions", { n: L.num(x.sessions) }))),
        h("span", { class: "hist-line src", style: `inline-size:${Math.max(2, x.processed * 100 / top)}%` })),
      h("td", {}, pct(x.processed, all)),
      h("td", { dir: "ltr", title: L.num(x.processed) }, short(x.processed))))))), null, "hist-apps");
  const types = histSec(t("histByType"), h("div", { class: "hist-pad" },
    h("div", { class: "hist-bar", role: "img", "aria-label": HIST_KINDS.map(([k, l]) => `${t(l)} ${short(tot[k])}`).join(", ") },
      ...HIST_KINDS.map(([k]) => h("i", { class: "k-" + k, style: `flex-grow:${tot[k]}` }))),
    h("div", { class: "hist-legend" }, ...HIST_KINDS.map(([k, l]) =>
      h("span", {}, h("i", { class: "k-" + k, "aria-hidden": "true" }), t(l), " ", h("b", { dir: "ltr" }, short(tot[k])))))));
  const table = histSec(t("histBreakdown"), h("div", { class: "hist-pad" }, hist.by === "day" ? dayTable(d) : modelTable(d)),
    segment(t("histBreakdown"), [["model", t("model")], ["day", t("histDay")]], hist.by, (v) => { hist.by = v; store.set("hist.by", v); renderHistory(); }));
  const totals = histSec(t("histTotals"), h("div", { class: "hist-totals hist-pad" }, ...[["processed", "kindProcessed"], ["cache_read", "kindCacheRead"], ["input", "kindInput"],
    ["cache_write", "kindCacheWrite"], ["output", "kindOutput"]].map(([k, l]) => h("div", {}, h("span", { class: "note" }, t(l)), h("b", { dir: "ltr" }, short(tot[k]))))));
  card.replaceChildren(...head, tools, stats, chartSec, srcs.length ? apps : null, types, table, totals);
  drawIcons(card);
}

function modelTable(d) {
  const top = d.models[0]?.processed || 1;
  return h("table", { class: "hist-table" },
    h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, t("model")), h("th", {}, t("histShareCol")), h("th", {}, t("histTokens")))),
    h("tbody", {}, ...d.models.map((m, i) => h("tr", {},
      h("td", { class: "note" }, L.num(i + 1)),
      h("td", {}, h("span", { class: "hist-model", dir: "ltr" }, h("b", {}, m.model), h("small", { class: "note" }, ENGINE_NAME[m.engine])),
        h("span", { class: "hist-line " + m.engine, style: `inline-size:${Math.max(2, m.processed * 100 / top)}%` })),
      h("td", {}, pct(m.processed, d.total.processed)),
      h("td", { dir: "ltr", title: L.num(m.processed) }, short(m.processed))))));
}

function dayTable(d) {
  const day = (s) => new Date(s + "T12:00:00").toLocaleDateString(L.lang === "fa" ? "fa-IR" : "en-GB", { weekday: "short", month: "short", day: "numeric" });
  return h("table", { class: "hist-table" },
    h("thead", {}, h("tr", {}, h("th", {}, t("histDay")), h("th", {}, "Claude"), h("th", {}, "Codex"), h("th", {}, t("histTokens")))),
    h("tbody", {}, ...d.by_day.map((x) => h("tr", {},
      h("td", {}, day(x.day)), h("td", { dir: "ltr" }, short(x.claude)), h("td", { dir: "ltr" }, short(x.codex)),
      h("td", { dir: "ltr" }, h("b", {}, short(x.processed)))))));
}

/** A line per engine over the range (an SVG drawn here: no library), the y top and three dates under it. */
function chart(d) {
  const W = 600, H = 180, pts = d.series, engines = d.engines.map((e) => e.engine);
  const max = Math.max(1, ...pts.map((p) => engines.reduce((s, e) => Math.max(s, p[e]), 0)));
  const x = (i) => pts.length < 2 ? W / 2 : i * W / (pts.length - 1), y = (v) => H - v * (H - 8) / max;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "hist-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", d.engines.map((e) => `${ENGINE_NAME[e.engine]} ${short(e.processed)}`).join(", "));
  const grid = [0.25, 0.5, 0.75, 1].map((f) => `<line class="grid" x1="0" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}"/>`).join("");
  svg.innerHTML = grid + engines.map((e) => {
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[e]).toFixed(1)}`).join("");
    return `<path class="area ${e}" d="${line}L${W},${H}L0,${H}Z"/><path class="line ${e}" d="${line}"/>`;
  }).join("");  // numbers and our own class names only
  const when = (at) => new Date(at * 1000).toLocaleString(L.lang === "fa" ? "fa-IR" : "en-GB",
    d.days === 1 ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric" });
  const marks = [0, Math.floor((pts.length - 1) / 2), pts.length - 1].map((i) => h("span", {}, when(pts[i].at)));
  return h("div", { class: "hist-chart-wrap" },
    h("span", { class: "note hist-max", dir: "ltr" }, short(max)), svg, h("div", { class: "hist-axis note", dir: "ltr" }, ...marks));
}
