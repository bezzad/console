/* Console components: every screen is built from these, so the whole page looks and works one way (like Dalan's
   client: docs/UI.md there). Text always goes in as text, never as HTML. */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("ac." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ac." + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("ac." + k); } catch {} },
};

/* CON-166: the dictation language: "" follows the page, else one of these (BCP 47); old "fa" and "en" still read */
const DICT_LANGS = [["", null], ["en-US", "English (US)"], ["en-GB", "English (UK)"], ["fa-IR", "فارسی (ایران)"], ["ar-SA", "العربية"],
  ["de-DE", "Deutsch"], ["fr-FR", "Français"], ["es-ES", "Español"]];
function dictPick() {
  const v = store.get("dict", "");
  return v === "en" ? "en-US" : v === "fa" ? "fa-IR" : DICT_LANGS.some(([c]) => c === v) ? v : "";
}
/** The language dictation uses now. */
function dictCode() { return dictPick() || (L.lang === "en" ? "en-US" : "fa-IR"); }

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
  out: '<path d="M14 4h6v6M20 4 10 14M18 14v6H4V6h6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  "file-zip": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M10 10h2M10 14h2M10 18h2"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  grip: '<circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  reply: '<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  exit: '<path d="M10 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4M15 16l4-4-4-4M19 12H9"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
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
  "arrow-up": '<path d="M12 20V4m-6 6 6-6 6 6"/>',
  branch: '<path d="M6 3v12M18 9a9 9 0 0 1-9 9"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/>',
  paste: '<path d="M9 3h6v3H9zM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  // CON-78: back to the settings list and › of a row; both turn in right-to-left (app.css)
  back: '<path d="m15 18-6-6 6-6"/>',
  // CON-162: hide or show a column of the desktop workspace (the prototype's panel icons)
  "panel-left": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  "panel-right": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  // CON-574 to CON-581: the owner's tasks, a rewrite by the AI, and the own text back
  tasks: '<path d="m3 6 1.8 1.8L8 4.6M3 16l1.8 1.8L8 14.6M12 6.5h9M12 16.5h9"/>',
  sparkle: '<path d="M11 4.5 12.9 10l5.6 2-5.6 2L11 19.5 9.1 14l-5.6-2 5.6-2zM19 3v4M17 5h4"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  sweep: '<path d="M4 6h10M4 11h7M4 16h5"/><path d="m14.5 19.5 6-6M17 12l-3.5 3.5 2.5 2.5L19.5 14.5"/><path d="M18 3v3M16.5 4.5h3"/>',
  // CON-123, CON-124: a thread (a worker of the main session): a line that branches off
  threads: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 7v10M6 9c0 3 3 3 6 3h4"/>',
  // CON-107, CON-108: a session card's states and its pull requests, line icons
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  half: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  play: '<path d="m8 4 12 8-12 8z"/>',
  pulse: '<path d="M22 12h-4l-3 8-6-16-3 8H2"/>',
  "chat-wait": '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 10h.01M12 10h.01M16 10h.01"/>',
  effort: '<path class="effort-bg" d="M2 17a10 10 0 0 1 20 0"/><path class="effort-arc" d="M2 17a10 10 0 0 1 20 0" pathLength="100"/><path class="effort-needle" d="M12 17v-6"/><circle cx="12" cy="17" r="1" fill="currentColor"/>',
  gauge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5M12 16h.01"/>',
  "pr-pass": '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  "pr-fail": '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  "pr-run": '<circle cx="12" cy="12" r="9" stroke-dasharray="3.5 3"/><circle cx="12" cy="12" r="2"/>',
  "pr-merged": '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  "pr-closed": '<circle cx="6" cy="6" r="3"/><path d="M6 9v12"/><circle cx="18" cy="18" r="3"/><path d="M18 11.5V15M21 3l-6 6M15 3l6 6"/>',
  "pr-open": '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12"/>',
  // bottom tabs: parts that move when the tab is picked (app.css "tab icons")
  "tab-chat": '<path class="t-bubble" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><g class="t-dots"><circle cx="8" cy="10" r=".6"/><circle cx="12" cy="10" r=".6"/><circle cx="16" cy="10" r=".6"/></g>',
  "tab-term": '<path class="t-prompt" d="m4 17 6-6-6-6"/><path class="t-cursor" d="M12 19h8"/>',
  "tab-sessions": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  // project icons (CON-72); folder, terminal, monitor and globe are above
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4M8 4h8M2 14h2M20 14h2M9 13v2M15 13v2"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  chart: '<path d="M3 3v18h18M7 16l4-6 4 3 5-7"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5M22 10v6"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10zM2 21c0-3 1.85-5.36 5.08-6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  game: '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/>',
};
/* CON-72: a project's icon and colour; the same lists as Project.Icons and Project.Colors (Config.cs). */
const PROJECT_ICONS = ["folder", "code", "terminal", "monitor", "globe", "bot", "database", "cloud", "box", "cart",
  "chart", "book", "cap", "rocket", "star", "heart", "bolt", "leaf", "phone", "game"];
const PROJECT_COLORS = ["green", "blue", "violet", "amber", "red", "pink", "teal", "gray"];
/** A project's {icon, color}: its pick, else the folder in a colour its name gives (the same on every device). */
function projectLook(name) {
  const p = (S.st?.projects || []).find((x) => x.name === name) || {};
  let n = 0; for (const c of String(name || "")) n = (n * 31 + c.codePointAt(0)) >>> 0;
  return { icon: PROJECT_ICONS.includes(p.icon) ? p.icon : "folder", color: PROJECT_COLORS.includes(p.color) ? p.color : PROJECT_COLORS[n % PROJECT_COLORS.length] };
}
/** The project's icon in its colour; goes before its name everywhere (CON-72). */
function projectIcon(name, size = 16) {
  const { icon: i, color } = projectLook(name);
  return h("span", { class: "proj-icon pc-" + color, "data-proj-icon": i, "data-proj-color": color }, icon(i, size));
}
/** The icon, then the name: a session card, a chip, the chat bar's badge. */
function projectLabel(name, size = 16) { return h("span", { class: "proj-label", dir: "auto" }, projectIcon(name, size), h("span", { class: "proj-name" }, name)); }
function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "icon icon-" + name);
  s.innerHTML = ICONS[name] || "";  // our own constants above
  return s;
}
/* ---- CON-93, CON-108: a watched pull request: its number and a line icon; the icon and the border share one token
   (--ok passed, --danger failed, --warn running, --brand merged, --muted closed or no CI); the result is never visible
   text on the badge, only its tooltip ---- */
const PR_LOOK = { pending: ["run", "pr-run"], new: ["run", "pr-run"], success: ["pass", "pr-pass"], failure: ["fail", "pr-fail"],
  merged: ["merged", "pr-merged"], closed: ["closed", "pr-closed"], open: ["open", "pr-open"] };
function prTip(p) {
  return [`PR #${p.n} · ${p.repo}`, p.title, t("pr_" + (p.state || "new")), p.failed?.length ? t("prFailed") + ": " + p.failed.join(", ") : "", p.error || ""].filter(Boolean).join("\n");
}
let prTipSeq = 0;
/** mode "link": the chat bar's badge opens the pull request (an a.button, CON-48), its result in the tooltip and label.
 * mode "tip": a session card's badge, a button whose result shows on hover, focus and tap and never opens the card.
 * mode "badge": the same look, no action (a locked card). */
function prPill(p, mode = "badge") {
  const [tone, ic] = PR_LOOK[p.state] || PR_LOOK.new;
  const cls = "pr-badge " + tone, num = h("span", { class: "pr-num", dir: "ltr" }, "PR" + p.n);
  if (mode === "link") { const tip = prTip(p); return h("a", { class: "button " + cls, href: p.url, target: "_blank", rel: "noopener noreferrer", title: tip, "aria-label": tip }, icon(ic, 14), num); }
  const id = "pr-tip-" + (++prTipSeq);
  const tip = h("span", { class: "pr-tip", role: "tooltip", id, dir: "auto" },
    h("bdi", { dir: "ltr" }, "PR" + p.n), " ", t("pr_" + (p.state || "new")), p.failed?.length ? " · " + p.failed.join(", ") : "");
  if (mode !== "tip") return h("span", { class: cls, "aria-describedby": id }, icon(ic, 14), num, tip);
  const b = button({ class: cls, "aria-describedby": id, "aria-expanded": "false",
    onclick: (e) => { e.stopPropagation(); const on = !b.classList.contains("tip-on"); closeTips(); b.classList.remove("tip-off"); b.classList.toggle("tip-on", on); b.setAttribute("aria-expanded", on); },
    onpointerleave: () => b.classList.remove("tip-off"), onblur: () => b.classList.remove("tip-off"),
    onkeydown: (e) => { e.stopPropagation(); if (e.key === "Escape") hideTips(); } }, icon(ic, 14), num, tip);
  return b;
}
function closeTips() { $$(".pr-badge.tip-on").forEach((b) => { b.classList.remove("tip-on"); b.setAttribute("aria-expanded", "false"); }); }
/** Escape hides every tooltip, also one shown by hover or focus, until the pointer leaves or the focus moves. */
function hideTips() { closeTips(); $$(".pr-badge:hover, .pr-badge:focus").forEach((b) => b.classList.add("tip-off")); }
document.addEventListener("click", (e) => { if (!e.target.closest?.(".pr-badge")) closeTips(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTips(); });
/** An action using the shared console Button. Keep submit buttons explicit. */
function button(props = {}, ...children) {
  const { class: variant, ...attributes } = props;
  const content = children.map(child => typeof child === "string" ? h("span", { class: "button-label" }, child) : child);
  return h("button", { type: "button", ...attributes, class: "button" + (variant ? " " + variant : "") }, ...content);
}
/** CON-477: the page runs as an installed app, not in a browser tab; on an iPhone or iPad (an iPad says it is a Mac). */
const installedApp = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const onIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
/** A small button that opens another site in a new tab, with the out glyph (docs/UI.md "Other site"). */
function outLink(href, label, { class: variant, ...props } = {}) {
  return h("a", { class: "button small out" + (variant ? " " + variant : ""), href, target: "_blank", rel: "noopener noreferrer", ...props }, h("span", { class: "button-label" }, label), icon("out", 14));
}
function setPopover(trigger, panel, open) {
  trigger.setAttribute("aria-expanded", String(open));
  panel.hidden = !open;
}
/** A button with an icon only: its name is the tooltip and the screen reader's label. */
function iconButton(name, label, onclick, cls = "") {
  return button({ class: "icon-btn " + cls, title: label, "aria-label": label, onclick }, icon(name));
}
/** CON-303: a six-dot grip that moves its item among the items of its group inside `list`: the descendants with
 * `data-key` and the same `data-sort` (one engine's accounts). Holding and moving it (mouse, touch, pen; works in a grid
 * too) drags the item; ↑ and ↓ (← → as well) move it one place. moved(group, keys, key) gets the group's new order after
 * a drop or a key; the caller saves it and draws again. The grip never picks its item. */
function grip(label) {
  return button({ class: "grip", title: label, "aria-label": label, "aria-roledescription": t("gripRole"),
    "aria-description": t("gripHint") }, icon("grip", 16));
}
function sortable(list, moved) {
  const group = (item) => $$(`[data-key][data-sort="${item.dataset.sort}"]`, list);
  const keys = (item) => group(item).map((x) => x.dataset.key);
  list.addEventListener("click", (e) => { if (e.target.closest?.(".grip")) { e.preventDefault(); e.stopPropagation(); } }, true);
  list.addEventListener("keydown", (e) => {
    const g = e.target.closest?.(".grip"), up = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!g || !up) return;
    e.preventDefault(); e.stopPropagation();
    const item = g.closest("[data-key]"), ks = keys(item), i = ks.indexOf(item.dataset.key), j = i + up;
    if (j < 0 || j >= ks.length) return;
    ks.splice(j, 0, ks.splice(i, 1)[0]);
    moved(item.dataset.sort, ks, item.dataset.key);
  }, true);
  list.addEventListener("pointerdown", (e) => {
    const g = e.target.closest?.(".grip"); if (!g || e.button > 0) return;
    const item = g.closest("[data-key]"); if (!item) return;
    e.preventDefault(); e.stopPropagation();
    const start = keys(item).join("\n"), id = e.pointerId;
    item.classList.add("dragging"); list.classList.add("sorting");
    const centre = (x) => { const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    // on the window, not the grip: moving the item in the page ends a pointer capture
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      ev.preventDefault();
      item.style.transform = "";
      const all = group(item), dist = (x) => { const [cx, cy] = centre(x); return Math.hypot(ev.clientX - cx, ev.clientY - cy); };
      const near = all.reduce((a, x) => dist(x) < dist(a) ? x : a, item);
      if (near !== item) { if (all.indexOf(near) > all.indexOf(item)) near.after(item); else near.before(item); }
      const [cx, cy] = centre(item);
      item.style.transform = `translate(${Math.round(ev.clientX - cx)}px, ${Math.round(ev.clientY - cy)}px)`;
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
      item.classList.remove("dragging"); list.classList.remove("sorting"); item.style.transform = "";
      const ks = keys(item);
      if (ks.join("\n") !== start) moved(item.dataset.sort, ks, item.dataset.key); else item.querySelector(".grip")?.focus({ preventScroll: true });
    };
    addEventListener("pointermove", move, { passive: false }); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  });
  return list;
}
/** CON-165: a list's filters as the prototype's segments: one pressed button of a row; pick(id) draws the list again.
 * items: [id, label, html id?]. */
function segments(el, items, cur, pick) {
  el.replaceChildren(...items.map(([id, label, key]) => button({ class: "segment", "data-filter": id, "aria-pressed": String(id === cur),
    ...(key ? { id: key } : {}), onclick: () => { if (id !== cur) pick(id); } }, label)));
}
/** CON-129: a section head that folds its list: a button (chevron, title, count) with aria-expanded; the choice is kept
 * in this browser under "sec.<id>". Returns the head and, while open, the items. redraw() draws the list again. */
function foldSection(id, title, items, redraw, extra = {}) {
  const open = !store.get("sec." + id, false);
  const head = button({ class: "list-title sec-head", "aria-expanded": String(open), "data-sec": id, ...extra,
    onclick: () => { store.set("sec." + id, open); redraw(); } },
    icon("down", 16), h("span", { class: "sec-title", dir: "auto" }, title), h("span", { class: "sec-count" }, "(" + L.num(items.length) + ")"));
  return [head, ...(open ? items : [])];
}
/** CON-128: a session's source app in words: Claude Code, Console, an app's own name, Others. */
const SOURCE_NAMES = { cli: "Claude Code", desktop: "Claude Desktop", vscode: "VS Code", codex: "Codex CLI" };
function sourceName(src) {
  return src === "console" ? t("srcConsole") : src === "other" || !src ? t("srcOthers") : SOURCE_NAMES[src] || src.replace(/^app:/, "");
}
/** CON-515: mark a text-only chat and isolate its program's name in either language. */
const apiBadge = (name) => h("span", { class: "sess-badge api-badge", title: t("gatewayTextOnly") },
  t("gatewayApi"), name && " · ", name && h("bdi", { dir: "auto" }, name));
const apiRequestWord = (status) => status ? t("gatewayRequest_" + status) : "";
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
  return el;
}

/* ---- the page's own question box, never the browser's confirm(), alert() or prompt() ---- */
function dialog(body, buttons, cls = "") {
  return new Promise((done) => {
    const d = h("dialog", { class: ("modal " + cls).trim() }, h("form", { method: "dialog" }, ...body,
      h("div", { class: "actions" }, ...buttons.map((b) => button({ type: "submit", value: b.value, class: b.cls || "" }, b.label)))));
    d.addEventListener("close", () => { const v = d.returnValue; d.remove(); done(v); });
    document.body.append(d); d.showModal();
  });
}
/** Yes or no: true when the step's own button was pressed. danger: that button is red (it removes something).
    text: one paragraph, or a list of them (strings, or ready nodes). Cancel is first, so it has the focus. */
async function ask(text, ok, danger = false) {
  return (await dialog([].concat(text).map((x) => x instanceof Node ? x : h("p", { dir: "auto" }, x)),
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
/** CON-332: what a window shows on every engine: the percent used, as the console gives it (Codex's own usedPercent,
    never turned into "left" and back). The number, the bar, its title and its accessible value all say the same. */
function shownOf(v) {
  const n = Math.max(0, Math.min(100, v.used));
  return { n, words: t("usedPct", { n: L.num(n) }) };
}
/** No numbers for a window: unavailable, or updating once its reset time has passed (never shown as full or empty). */
const noWindow = (v) => t(v?.expired ? "refreshing" : "usageUnavailable");
function meter(label, v) {
  if (!Number.isFinite(v?.used)) return h("div", { class: "meter none" }, h("span", { class: "meter-label" }, label), h("span", { class: "note" }, noWindow(v)));
  const reset = Date.parse(v.resets_at), { n, words } = shownOf(v);
  const when = v.note ?? (Number.isFinite(reset) ? t("resetsIn", { t: L.left(v.resets_at) }) : t("resetUnavailable"));
  return h("div", { class: "meter " + level(v.used), title: `${label}: ${words}, ${when}` },
    h("div", { class: "meter-head" }, h("span", { class: "meter-label" }, label), h("b", {}, words)),
    h("div", { class: "meter-bar", role: "meter", "aria-valuenow": n, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuetext": words, "aria-label": label },
      h("i", { style: `inline-size:${n}%` })),
    h("small", { class: "note" }, when));
}
/** Nested usage rings (outer to inner), each its own colour by its own level: used % or null (an empty grey track). */
/** values: how full each ring is; used: its used % for the colour (CON-332: both are the percent used on every engine). */
function ring(values, names = [], used = values) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 36 36"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = values.map((fill, i) => {
    const r = 16 - i * 5, c = `cx="18" cy="18" r="${r}" pathLength="100"`, w = names[i] ? ` data-window="${names[i]}"` : "";
    return `<circle class="track" ${c}/>` + (fill == null ? "" :
      `<circle class="value ${level(used[i])}"${w} ${c} stroke-dasharray="${Math.max(0.5, Math.min(100, fill))} 100"/>`);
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
    const copy = async () => {
      if (await copyText(pre.textContent)) { toast(t("copied")); btn.classList.add("done"); setTimeout(() => btn.classList.remove("done"), 1200); }
      else toast(t("copyFailed"), "error");
    };
    // CON-163: a code block of a message is the approved prototype's: a head with its language and Copy, then the code on a surface
    const framed = !!pre.closest(".msg") && !pre.closest(".tool, .perm");
    const btn = framed ? button({ class: "copy-btn code-copy", title: t("copy"), onclick: copy }, icon("copy", 14), t("copy"))
      : iconButton("copy", t("copy"), copy, "copy-btn");
    const box = h("div", { class: "codebox" + (framed ? " framed" : ""), dir: "ltr" }); pre.replaceWith(box);
    if (framed) box.append(h("div", { class: "code-head" }, h("span", { class: "code-lang" }, pre.dataset.lang || "text"), btn), pre);
    else box.append(pre, btn);
  });
  new MutationObserver(wrap).observe(root, { childList: true, subtree: true });
}
