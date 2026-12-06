/* Console components: every screen is built from these, so the whole page looks and works one way (like Dalan's
   client: docs/UI.md there). Text always goes in as text, never as HTML. */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("ac." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ac." + k, JSON.stringify(v)); } catch {} },
};

/** An element: props are attributes, "on…" functions are listeners, true is an empty attribute, false/null none. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

/* Line icons (24px grid, 2px stroke, currentColor), drawn in the page: nothing from another host. */
const ICONS = {
  cog: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  exit: '<path d="M10 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4M15 16l4-4-4-4M19 12H9"/>',
  power: '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  archive: '<path d="M3 4h18v4H3zM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
  unarchive: '<path d="M3 4h18v4H3zM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M12 17v-6M9 14l3-3 3 3"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  send: '<path class="fill" d="M3.4 20.4 21.3 12.8a.9.9 0 0 0 0-1.6L3.4 3.6a.9.9 0 0 0-1.25 1.04L4.1 11 14 12 4.1 13l-1.95 6.36a.9.9 0 0 0 1.25 1.04z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/>',
  paste: '<path d="M9 3h6v3H9zM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  // bottom tabs: parts that move when the tab is picked (app.css "tab icons")
  "tab-chat": '<path class="t-bubble" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><g class="t-dots"><circle cx="8" cy="10" r=".6"/><circle cx="12" cy="10" r=".6"/><circle cx="16" cy="10" r=".6"/></g>',
  "tab-term": '<path class="t-prompt" d="m4 17 6-6-6-6"/><path class="t-cursor" d="M12 19h8"/>',
  "tab-sessions": '<path class="t-stack" d="M6 7V5.5A1.5 1.5 0 0 1 7.5 4H11l2 2h6.5A1.5 1.5 0 0 1 21 7.5V16a1.5 1.5 0 0 1-1.5 1.5H19"/><path d="M2 9a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/><path class="t-flap" d="M2 12h17v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
};
function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "icon icon-" + name);
  s.innerHTML = ICONS[name] || "";  // our own constants above
  return s;
}
/** An action using the shared console Button. Keep submit buttons explicit. */
function button(props = {}, ...children) {
  const { class: variant, ...attributes } = props;
  const content = children.map(child => typeof child === "string" ? h("span", { class: "button-label" }, child) : child);
  return h("button", { type: "button", ...attributes, class: "button" + (variant ? " " + variant : "") }, ...content);
}
function setPopover(trigger, panel, open) {
  trigger.setAttribute("aria-expanded", String(open));
  panel.hidden = !open;
}
/** A button with an icon only: its name is the tooltip and the screen reader's label. */
function iconButton(name, label, onclick, cls = "") {
  return button({ class: "icon-btn " + cls, title: label, "aria-label": label, onclick }, icon(name));
}
/** Put the icons named in data-icon into static buttons (index.html). */
function drawIcons(root = document) { $$("[data-icon]", root).forEach((el) => { if (!el.querySelector("svg")) el.prepend(icon(el.dataset.icon)); }); }

/* ---- toasts: every action ends in one (docs/UI.md "Toasts"): ok, error (stays longer) or info ---- */
function toast(text, kind = "ok") {
  const box = $("#toasts");
  [...box.children].filter((t) => t.textContent === text).forEach((t) => t.remove());
  while (box.children.length >= 3) box.firstChild.remove();
  const el = h("div", { class: "toast " + kind, role: kind === "error" ? "alert" : "status", dir: "auto", onclick: () => el.remove() }, text);
  box.append(el);
  setTimeout(() => el.remove(), kind === "error" ? 8000 : 3500);
}

/* ---- the page's own question box, never the browser's confirm(), alert() or prompt() ---- */
function dialog(body, buttons) {
  return new Promise((done) => {
    const d = h("dialog", { class: "modal" }, h("form", { method: "dialog" }, ...body,
      h("div", { class: "actions" }, ...buttons.map((b) => button({ type: "submit", value: b.value, class: b.cls || "" }, b.label)))));
    d.addEventListener("close", () => { const v = d.returnValue; d.remove(); done(v); });
    document.body.append(d); d.showModal();
  });
}
/** Yes or no: true when the step's own button was pressed. danger: that button is red (it removes something). */
async function ask(text, ok, danger = false) {
  return (await dialog([h("p", { dir: "auto" }, text)],
    [{ value: "", label: t("cancel") }, { value: "ok", label: ok || t("ok"), cls: danger ? "danger" : "primary" }])) === "ok";
}
/** A text the user types (or pastes): the text, or "" when cancelled. */
async function askText(title, value = "") {
  const area = h("textarea", { rows: 4, dir: "auto" }); area.value = value;
  const v = await dialog([h("label", { class: "field" }, h("span", { class: "field-label" }, title), area)],
    [{ value: "", label: t("cancel") }, { value: "ok", label: t("ok"), cls: "primary" }]);
  return v === "ok" ? area.value : "";
}

/* ---- forms ---- */
/** A field: its label above the control, short help under it (docs/UI.md "Cards, forms and lists"). */
function field(label, control, note) {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), control, note ? h("small", { class: "note" }, note) : null);
}
/** A select of [value, label] pairs; onchange gets the new value. */
function choice(options, value, onchange, props = {}) {
  const s = h("select", { ...props, onchange: (e) => onchange(e.target.value) },
    ...options.map(([v, label, disabled]) => h("option", { value: v, disabled: !!disabled }, label)));
  s.value = value;
  return s;
}
/** A card: one topic, its title, then its parts. */
function card(title, ...parts) { return h("section", { class: "card" }, h("h2", { class: "card-title" }, title), ...parts); }

/* ---- usage: a level for colour (always beside the number in words, never colour alone) ---- */
const level = (used) => used >= 85 ? "bad" : used >= 70 ? "warn" : "ok";
/** A limit's bar: "42% used · resets in 2h 10m". v: {used, resets_at} or null. */
function meter(label, v) {
  if (!Number.isFinite(v?.used)) return h("div", { class: "meter none" }, h("span", { class: "meter-label" }, label), h("span", { class: "note" }, t("usageUnavailable")));
  const reset = Date.parse(v.resets_at);
  return h("div", { class: "meter " + level(v.used) },
    h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label), h("b", {}, t("usedPct", { n: L.num(v.used) }))),
    h("div", { class: "meter-bar", role: "meter", "aria-valuenow": v.used, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": label },
      h("i", { style: `inline-size:${Math.min(100, v.used)}%` })),
    h("small", { class: "note" }, v.note ?? (Number.isFinite(reset) ? t("resetsIn", { t: L.left(v.resets_at) }) : t("resetUnavailable"))));
}
/** Nested usage rings (outer to inner), each its own colour by its own level: used % or null (an empty grey track). */
function ring(values) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 36 36"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = values.map((used, i) => {
    const r = 16 - i * 5, c = `cx="18" cy="18" r="${r}" pathLength="100"`;
    return `<circle class="track" ${c}/>` + (used == null ? "" :
      `<circle class="value ${level(used)}" ${c} stroke-dasharray="${Math.max(0.5, Math.min(100, used))} 100"/>`);
  }).join("");
  return h("span", { class: "ring" }, s);
}

/* ---- a copy button on every code block (CON-30): any <pre> that appears in the chat gets one, at its top right ---- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* no permission or no HTTPS: the old way */ }
  const ta = h("textarea", { readonly: true, style: "position:fixed;opacity:0;top:0" }); ta.value = text; document.body.append(ta); ta.select();
  try { return document.execCommand("copy"); } catch { return false; } finally { ta.remove(); }
}
function codeCopy(root) {
  const wrap = () => $$("pre", root).forEach((pre) => {
    if (pre.parentElement?.classList.contains("codebox")) return;
    const btn = iconButton("copy", t("copy"), async () => {
      if (await copyText(pre.textContent)) { toast(t("copied")); btn.classList.add("done"); setTimeout(() => btn.classList.remove("done"), 1200); }
      else toast(t("copyFailed"), "error");
    }, "copy-btn");
    const box = h("div", { class: "codebox" }); pre.replaceWith(box); box.append(pre, btn);
  });
  new MutationObserver(wrap).observe(root, { childList: true, subtree: true });
}
