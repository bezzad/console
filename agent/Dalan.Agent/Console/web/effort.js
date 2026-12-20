/* CON-352: the model default positions the needle only. Keep "default" on the wire until the owner picks a level. */
"use strict";

const effortLabel = (level) => t("effort_" + level);
/** CON-351: a model of `free_models` (an exact name or a pattern where * matches any text) has one mode: no slider. */
const freeModel = (model) => (S.st?.models?.free || []).some((p) =>
  new RegExp("^" + p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", "i").test(model));
function effortLevels(engine, model) {
  if (isLocal(model) || freeModel(model)) return [];
  const models = S.st?.models;
  const listed = engine === "codex" && models?.codex_efforts?.[model]?.levels;
  return listed || models?.efforts?.[engine] || [];
}
function effortScale() {
  const model = S.model === "default" && !onCodex() && S.realModel ? S.realModel : S.model;
  const levels = effortLevels(S.engine, model);
  let normal = onCodex() ? S.st?.models?.codex_efforts?.[model]?.default : "medium";
  if (!onCodex()) {
    if (/opus-4[.-]7/.test(model)) normal = "xhigh";
    else if (/claude-(opus|sonnet|haiku)-4|fable-5[.-]1/.test(model)) normal = "high";
  }
  if (!levels.includes(normal)) normal = levels.includes("medium") ? "medium" : levels[0];
  return { levels, normal };
}

function effortGauge(levels, level) {
  const fraction = (levels.indexOf(level) + 1) / levels.length;
  const gauge = icon("effort", 22);
  gauge.querySelector(".effort-arc").setAttribute("stroke-dasharray", (100 * fraction) + " 100");
  gauge.querySelector(".effort-needle").setAttribute("transform", `rotate(${160 * fraction - 80} 12 17)`);
  return gauge;
}

function effortChip() {
  const b = $("#btn-effort"), pop = $("#effort-pop"), { levels, normal } = effortScale();
  b.hidden = levels.length < 2;
  if (b.hidden) { popEffort(false); return; }
  const auto = !levels.includes(S.effort), level = auto ? normal : S.effort;
  b.title = [t("reasoningEffort"), auto && effortLabel("default"), effortLabel(level)].filter(Boolean).join(" · ");
  b.setAttribute("aria-label", b.title);
  b.dataset.level = level;
  b.replaceChildren(effortGauge(levels, level));
  if (!pop.hidden) {
    const key = [S.engine, S.model, normal, ...levels, L.lang].join("/");
    if (pop.dataset.scale !== key) {
      pop.dataset.scale = key;
      pop.replaceChildren(effortPicker(levels, normal, pickEffort));
      pop.querySelector("input").focus({ preventScroll: true });
    }
    pop.firstChild.showLevel(S.effort);
  }
}

/** Shared with the gallery. A drag previews locally and sends a single config on release. */
function effortPicker(levels, normal, pick) {
  const range = h("input", { type: "range", min: 0, max: levels.length - 1, step: 1, "aria-label": t("reasoningEffort") });
  const dots = levels.map(() => h("span", { "aria-hidden": "true" }));
  const labels = levels.map(level => button({ class: "effort-level", onclick: () => pick(level) }, effortLabel(level)));
  const reset = button({ class: "small effort-reset", onclick: () => pick("default") }, effortLabel("default"));
  const current = h("strong");
  const panel = h("div", { class: "effort-picker" },
    h("div", { class: "pop-head" }, h("span", {}, t("reasoningEffort")), current),
    h("div", { class: "effort-track" }, ...dots, range),
    h("div", { class: "effort-labels" }, ...labels), reset);
  panel.style.setProperty("--steps", levels.length);
  panel.showLevel = (value) => {
    const auto = !levels.includes(value), level = auto ? normal : value;
    range.value = String(levels.indexOf(level));
    current.textContent = effortLabel(level);
    range.setAttribute("aria-valuetext", (auto ? effortLabel("default") + " · " : "") + effortLabel(level));
    reset.setAttribute("aria-pressed", String(auto));
    labels.forEach((label, i) => {
      label.setAttribute("aria-pressed", String(!auto && levels[i] === level));
      dots[i].classList.toggle("selected", levels[i] === level);
    });
  };
  range.oninput = () => panel.showLevel(levels[range.valueAsNumber]);
  range.onchange = () => pick(levels[range.valueAsNumber]);
  return panel;
}

function pickEffort(level) {
  S.effort = S.liveEffort = level;
  effortChip();
  if (S.ws) send({ t: "config", engine: S.engine, model: S.model, effort: level, mode: S.mode });
}
function popEffort(open) {
  const b = $("#btn-effort"), pop = $("#effort-pop");
  if (open) closeSessionPanels();
  setPopover(b, pop, open);
  if (open) {
    effortChip();
    pop.querySelector("input")?.focus({ preventScroll: true });
  }
}
$("#btn-effort").onclick = (e) => { e.stopPropagation(); popEffort($("#effort-pop").hidden); };
$("#effort-pop").onclick = (e) => e.stopPropagation();
