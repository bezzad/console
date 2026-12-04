/* Voice dictation (CON-42, CON-43): the browser's own speech recognition types into the message box while the owner
   speaks. The voice goes to the browser's speech service, never to this console. No support: no buttons. */
"use strict";
(() => {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) return;
  const mic = $("#btn-mic"), badge = $("#mic-lang"), menu = $("#mic-menu"), box = $("#input");
  const code = () => (store.get("dict", "") || L.lang) === "en" ? "en-US" : "fa-IR";
  let rec = null, base = "";
  const paint = (on) => {
    mic.setAttribute("aria-pressed", on ? "true" : "false");
    const language = code() === "en-US" ? "EN" : "FA";
    badge.textContent = language;
    mic.title = `${t(on ? "dictateStop" : "dictate")} · ${language}`;
    mic.setAttribute("aria-label", mic.title);
  };
  /** A cause per error code (CON-49): "permission refused" is only for not-allowed; the others say what they are. */
  function failed(error, lang) {
    const detail = h("small", { class: "note", dir: "ltr" }, `${error} · ${lang}`);
    const iosApp = /iP(hone|ad|od)/.test(navigator.userAgent) && (navigator.standalone === true || matchMedia("(display-mode: standalone)").matches);
    if (!iosApp && (error === "service-not-allowed" || error === "language-not-supported"))
      return dialog([h("p", { dir: "auto" }, t("micNoService", { lang: lang === "en-US" ? "English" : "فارسی" })), h("p", { class: "note", dir: "auto" }, t("micHelpKeyboard")), detail],
        [{ value: "ok", label: t("ok"), cls: "primary" }]);
    return help(error, detail);
  }
  /** The browser said no without asking (or the voice service is off): say why and what to do, step by step (CON-46). */
  function help(error, detail) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const app = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
    const steps = ios && app ? ["micHelpIosApp"] : ios ? ["micHelpIos1", "micHelpIos2", "micHelpIos3"] : ["micHelpOther1", "micHelpOther2"];
    dialog([h("p", { dir: "auto" }, t("micDenied")), h("ol", { dir: "auto", class: "mic-help" }, ...steps.map((k) => h("li", {}, t(k)))),
      h("p", { class: "note", dir: "auto" }, t("micHelpKeyboard")), detail ?? h("small", { class: "note", dir: "ltr" }, error)], [{ value: "ok", label: t("ok"), cls: "primary" }]);
  }
  function stop() { const r = rec; rec = null; paint(false); try { r?.stop(); } catch {} }
  function start() {
    base = box.value; const r = rec = new Rec(); let heard = false, failedAlready = false; const began = Date.now();
    r.lang = code(); r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {  // rebuilt from every result each time: no doubled words when the browser repeats them
      heard = true; let said = ""; for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      box.value = base + (base && !/\s$/.test(base) && said ? " " : "") + said.trimStart();
      box.oninput();
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      failedAlready = true; if (rec === r) stop();
      if (["not-allowed", "service-not-allowed", "language-not-supported"].includes(e.error)) failed(e.error, r.lang); else toast(t("micError", { e: e.error }), "error");
    };
    r.onend = () => {  // ended by itself, quickly, with nothing heard and no error: say so, not silence (CON-49)
      if (rec === r) { rec = null; paint(false); if (!heard && !failedAlready && Date.now() - began < 5000) toast(t("micNothing"), "info"); }
    };
    try { r.start(); paint(true); } catch (e) { rec = null; toast(t("micError", { e: e.message }), "error"); }
  }
  /* a tap starts and stops; a long press (or a right click, or the menu key) opens the language menu: no extra button (CON-43) */
  const choose = (v) => { store.set("dict", v); closeMenu(); if (rec) { stop(); start(); } else paint(false); };
  function openMenu() {
    menu.replaceChildren(...[["fa", "فارسی · FA"], ["en", "English · EN"]].map(([v, text]) =>
      h("button", { type: "button", role: "menuitemradio", "aria-checked": String((code() === "en-US") === (v === "en")), onclick: (e) => { e.stopPropagation(); choose(v); } }, text)));
    menu.setAttribute("aria-label", t("dictLang")); menu.hidden = false; $("button", menu).focus();
  }
  const closeMenu = () => { menu.hidden = true; };
  let timer = 0, long = false;
  mic.addEventListener("pointerdown", () => { long = false; clearTimeout(timer); timer = setTimeout(() => { long = true; openMenu(); }, 500); });
  for (const e of ["pointerup", "pointerleave", "pointercancel"]) mic.addEventListener(e, () => clearTimeout(timer));
  mic.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!long) openMenu(); });  // iOS and Android raise it on a long press too
  mic.addEventListener("keydown", (e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); openMenu(); } });
  mic.onclick = (e) => { e.stopPropagation(); if (long) { long = false; return; } closeMenu(); rec ? stop() : start(); };
  menu.onclick = (e) => e.stopPropagation();
  document.addEventListener("click", () => { if (!menu.hidden) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { closeMenu(); mic.focus(); } });
  $("#mic-anchor").hidden = false;
  $("#composer").addEventListener("submit", () => rec && stop());
  new MutationObserver(() => { store.set("dict", ""); paint(!!rec); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  paint(false);
})();
