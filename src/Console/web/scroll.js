/* CON-441: the only code that scrolls the conversation (#messages). It follows the end while the reader is there. Once they
   scroll up more than HOLD_PX it holds: what they read stays on its place on the screen for the rest of that answer (one
   turn), whatever is added or redrawn. The next answer, a sent message or their own way back to the end follows again.
   Their scrolling is told from ours by the position we last left (known); a position the browser cut because the content
   got shorter is not theirs. Nothing is written while a finger or wheel moves, so the two never fight. */
"use strict";
const chatScroll = (() => {
  const HOLD_PX = 24;   // a smaller movement is an accident; also how near to the end counts as the end
  const REST_MS = 200;  // no movement for this long: the hand (or a flick) has stopped
  const box = $("#messages"), app = $("#app");
  let held = false, turn = false, touching = false, moving = false, away = true;  // away: not on the screen
  let gone = false;  // the page was in the background, and no hand moved the chat since
  let known = 0, knownMax = 0, anchor = null, want = null, timer = 0;
  const max = () => Math.max(0, box.scrollHeight - box.clientHeight);
  const onScreen = () => box.clientHeight > 0;

  function write(top) {
    if (Math.abs(box.scrollTop - top) >= 1) box.scrollTop = top;
    known = box.scrollTop; knownMax = max();
  }
  /* what the reader reads: the first message that starts inside the view, else the one that fills it. Its place does not
     depend on the scroll, so a change of it is a change of the page above it. iPhone Safari has no scroll anchoring. */
  const place = (el) => el.getBoundingClientRect().top - app.getBoundingClientRect().top + box.scrollTop;
  function firstRead() {
    const view = box.getBoundingClientRect(); let best = null;
    for (let el = box.lastElementChild; el; el = el.previousElementSibling) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.top >= view.bottom || el.matches(".older, .msg-head, .time-sep")) continue;  // CON-603: these go away when an older page joins; a message stays
      if (r.top < view.top) return best || el;
      best = el;
    }
    return best;
  }
  function capture() { const el = firstRead(); anchor = el && { el, at: place(el) }; }
  function keepPlace() {
    if (!anchor?.el.isConnected || !anchor.el.getClientRects().length) { capture(); return; }
    const by = place(anchor.el) - anchor.at;
    if (Math.abs(by) < 1) return;
    const from = box.scrollTop;
    box.scrollTop = from + by; known += box.scrollTop - from;  // the reader's own movement since then stays theirs
    anchor.at += by;
  }

  function hold() { held = true; want = null; known = box.scrollTop; knownMax = max(); capture(); }
  function follow() { held = false; want = anchor = null; }
  /** Following: did the reader scroll up since we last left it? */
  function look() {
    const end = max(), top = Math.min(box.scrollTop, end), was = Math.min(known, end);
    if (was - top > HOLD_PX) hold(); else known = Math.max(was, top);
  }
  /** The hand moves: write nothing until it rests. */
  function hand() {
    moving = true; gone = false; clearTimeout(timer);
    timer = setTimeout(() => { moving = false; settle(); }, REST_MS);
  }
  /** CON-603: the reader is near the top (or the list does not fill the view): the page before it is wanted. */
  const nearTop = () => { if (onScreen() && (max() <= HOLD_PX || (held && box.scrollTop < box.clientHeight))) api.onTop(); };
  /** After any change of the content or of the room for it. */
  function settle() { adjust(); nearTop(); }
  function adjust() {
    if (!onScreen()) { away = true; return; }
    const back = away; away = false;
    if (held) {
      if (want != null) { const to = want; write(to); if (max() >= to) want = null; capture(); return; }
      if (back) write(known);  // shown again: the browser may have lost the position
      keepPlace(); return;
    }
    if (!back) look();
    if (!held && !moving && !touching) write(max());
  }
  function toEnd() {
    follow(); moving = false; clearTimeout(timer);
    if (onScreen()) { away = false; write(max()); } else away = true;
  }

  box.addEventListener("scroll", () => {
    if (!onScreen() || away) return;
    const top = box.scrollTop, end = max();
    if (Math.abs(top - known) < 1) return;  // ours
    if (top < known && top >= end) { known = top; knownMax = end; return; }  // cut by the browser
    want = null; hand();
    if (!held) { look(); return; }
    const down = top > known;
    keepPlace(); capture();
    if (down && top >= Math.min(end, knownMax) - HOLD_PX) follow();
    known = box.scrollTop; knownMax = end;
    nearTop();
  }, { passive: true });
  /* a finger's end is heard on what it touched: a streamed answer is drawn again under the finger, and the end of a touch
     on a removed element never reaches the list */
  const touchEnd = (e) => {
    if (e.touches.length) return;
    touching = false; hand();
    for (const k of ["touchend", "touchcancel"]) e.target.removeEventListener(k, touchEnd);
  };
  box.addEventListener("touchstart", (e) => {
    touching = true;
    for (const k of ["touchend", "touchcancel"]) e.target.addEventListener(k, touchEnd, { passive: true });
  }, { passive: true });
  box.addEventListener("wheel", (e) => { if (e.deltaY < 0) hand(); }, { passive: true });
  document.addEventListener("keydown", (e) => {
    if ((["PageUp", "Home", "ArrowUp"].includes(e.key) || (e.key === " " && e.shiftKey)) && !typing()) hand();
  }, true);
  // a card the reader opens at the end is something to read: the view stays; closed again at the end, it follows
  box.addEventListener("click", (e) => {
    const head = e.target.closest?.("summary"), card = head?.parentElement; if (!card) return;
    // decided before the browser opens or closes it: new text may come before any later moment
    const end = max() - (card.open ? card.offsetHeight - head.offsetHeight : 0);
    if (card.open && end - box.scrollTop <= HOLD_PX) { follow(); known = Math.min(box.scrollTop, Math.max(0, end)); }
    else if (!held) hold();
  });

  // every change of a message (text, an image, a card) and of the list's own room (the message box, the keyboard)
  const sizes = new ResizeObserver(settle);
  sizes.observe(box);
  new MutationObserver((list) => {
    for (const m of list) {
      for (const el of m.removedNodes) if (el.nodeType === 1) sizes.unobserve(el);
      for (const el of m.addedNodes) if (el.nodeType === 1 && el.parentNode === box) sizes.observe(el, { box: "border-box" });  // its padding counts too
    }
    settle();
  }).observe(box, { childList: true });

  const sign = (el) => msgRole(el) && msgRole(el) + ":" + hash36(el._raw ?? el.textContent);
  /** The same words can be said twice ("Done."): which one of them it is, counted from the start of the chat. */
  const same = (key) => [...box.children].filter((x) => sign(x) === key);
  const api = {
    toEnd,
    onTop() {},
    /** CON-603: when no finger or wheel moves the list and it is on the screen, or `wanted` says no more. */
    async still(wanted) { while (wanted() && (moving || touching || !onScreen())) await new Promise((ok) => setTimeout(ok, REST_MS / 2)); },
    /** CON-603: a change above what is read (an older page): the line read stays on its place, at once. */
    above(change) {
      if (held) { keepPlace(); capture(); }
      change(); settle();
    },
    /** CON-605: the events missed in a break, in one step. Then the last message shows, unless the reader holds a place in an
     * answer that runs (or ran until now, on a page that stayed on the screen). */
    missed(change) {
      const reading = held && turn && !gone;
      change(); gone = false;
      if (held && (turn || reading)) settle(); else toEnd();
    },
    /** An answer starts (said again during it: nothing) and ends. */
    turnStart() { if (turn) return; turn = true; if (held) toEnd(); else settle(); },
    turnEnd() { turn = false; },
    /** Another chat. */
    reset() { turn = false; toEnd(); },
    /** The chat's view is shown (again): at the end, unless the reader holds a place in the answer that runs. */
    shown(again) { if (again || (held && turn)) settle(); else toEnd(); },
    /** The place held, for a chat that is drawn again from its transcript: the messages nearest to the top of the view,
     * the nearest first (one may be missing from the transcript); null while it follows. always: also when no answer runs. */
    save(always) {
      if (!held || !(turn || always)) return null;
      const view = box.getBoundingClientRect().top;
      const near = [...box.children].filter((x) => sign(x)).map((el) => ({ el, dy: el.getBoundingClientRect().top - view }))
        .sort((a, b) => Math.abs(a.dy) - Math.abs(b.dy)).slice(0, 5);
      const at = Math.min(...near.map(({ el }) => +el.dataset.at || Infinity));
      return { top: box.scrollTop, at: Number.isFinite(at) ? at : null,
        near: near.map(({ el, dy }) => ({ dy, sign: sign(el), nth: same(sign(el)).indexOf(el), at: +el.dataset.at || 0 })) };
    },
    /** What is not there yet (the running text comes after the transcript) is waited for. */
    restore(at) {
      held = true; anchor = null; want = at.top;
      for (const { dy, sign: key, nth, at: at0 } of at.near) {
        // CON-604: the list may begin at another message now: the one said nearest to that time, else its number
        const all = same(key), el = at0 ? all.sort((a, b) => Math.abs((a.dataset.at || 0) - at0) - Math.abs((b.dataset.at || 0) - at0))[0] : all[nth]; if (!el) continue;
        want = Math.max(0, el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - dy); break;
      }
      settle();
    },
  };
  // CON-605: the page (or the app) comes back to the screen
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) gone = true; else if (onScreen()) api.shown(false);
  });
  return api;
})();
