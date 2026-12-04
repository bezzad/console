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
  const accounts = ["This PC", "Demo account"];
  const rows = accounts.map((name, i) => button({
    class: "selection-row", "aria-pressed": String(i === 0),
    onclick: () => rows.forEach((row, index) => row.setAttribute("aria-pressed", String(index === i))),
  }, icon(i === 0 ? "monitor" : "user", 16), i === 0 ? label(name, "همین رایانه") : label(name, "اکانت آزمایشی")));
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
  $("#view-gallery > .page").replaceChildren(h("h1", {}, title), card(controls, actions, status), card(select, chooser));
}
