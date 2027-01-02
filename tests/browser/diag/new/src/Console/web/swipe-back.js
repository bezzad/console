/* CON-206: on a phone a swipe to the right on an empty place of the page is Back (goBack() in app.js), like a page flip.
   Right in both languages: the owner asked for it, and a message's reply pull (CON-155) goes to the end side, so in Persian
   it goes left and never meets this one. Never on a message, the message box, a control, a part that scrolls sideways,
   the terminal or selected text; never at the screen's left edge, where the browser (iPhone Safari) has its own back and
   English has the edge swipe (CON-154). The page follows the finger a little, unless motion is reduced. */
"use strict";
(function swipeBack() {
  const EDGE = 24, MIN = 70, SPEED = 0.3, FOLLOW = 0.4, MAX = 96;  // px, px, px per ms, share of the move, px
  const NOT = ".msg, .tool, .perm, .thread-card, .composer, #reply-bar, a, button, input, textarea, select, label, summary, "
    + "pre, code, table, [contenteditable], .term, #view-term, nav.tabs, dialog";
  const canBack = () => !desk() && !PANE && ((S.view === "settings" && !!S.setPage) || (S.view === "chat" && chatOpen()) || S.view === "task");
  const selected = () => { const s = getSelection(); return !!s && !s.isCollapsed && String(s).trim() !== ""; };
  const sideways = (el) => {
    for (; el && el !== document.body; el = el.parentElement) {
      const x = getComputedStyle(el).overflowX;
      if ((x === "auto" || x === "scroll") && el.scrollWidth > el.clientWidth) return true;
    }
    return false;
  };
  const moving = () => !document.body.classList.contains("reduce-motion") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let g = null;
  function slide(px) {
    if (!g?.page || !moving()) return;
    g.page.style.transition = px ? "none" : "translate .18s ease-out";
    g.page.style.translate = px ? `${px}px 0` : "";
  }
  addEventListener("touchstart", (e) => {
    g = null;
    const p = e.touches[0], el = e.target instanceof Element ? e.target : null;
    if (e.touches.length !== 1 || p.clientX <= EDGE || !el || !canBack() || el.closest(NOT) || sideways(el) || selected()) return;
    g = { x: p.clientX, y: p.clientY, t: e.timeStamp, on: false, page: $("#view-" + S.view) };
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (!g || e.touches.length !== 1) return;
    const p = e.touches[0], dx = p.clientX - g.x, dy = Math.abs(p.clientY - g.y);
    if (!g.on) {
      if (dy > 10 && dy > Math.abs(dx)) { g = null; return; }  // a scroll
      if (dx < 10 || dy > dx / 2) return;
      g.on = true;
    }
    slide(Math.max(0, Math.min(dx * FOLLOW, MAX)));
  }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!g) return;
    const p = e.changedTouches[0], dx = p.clientX - g.x, dy = Math.abs(p.clientY - g.y), dt = Math.max(1, e.timeStamp - g.t);
    if (g.on) slide(0);
    g = null;
    if (dx >= MIN && dy < dx / 2 && (dx / dt >= SPEED || dx >= innerWidth / 3) && !selected()) goBack();
  }, { passive: true });
  addEventListener("touchcancel", () => { if (g?.on) slide(0); g = null; }, { passive: true });
})();
