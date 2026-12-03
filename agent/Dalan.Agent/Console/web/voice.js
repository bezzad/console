/* Voice dictation (CON-42, CON-43): the browser's own speech recognition types into the message box while the owner
   speaks. The voice goes to the browser's speech service, never to this console. No support: no buttons. */
"use strict";
(() => {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) return;
  const mic = $("#btn-mic"), lang = $("#btn-lang-dict"), box = $("#input");
  const code = () => (store.get("dict", "") || L.lang) === "en" ? "en-US" : "fa-IR";
  let rec = null, base = "";
  const label = () => { lang.textContent = code() === "en-US" ? "EN" : "FA"; };
  const paint = (on) => {
    mic.setAttribute("aria-pressed", on ? "true" : "false");
    const text = t(on ? "dictateStop" : "dictate"); mic.title = text; mic.setAttribute("aria-label", text);
  };
  function stop() { const r = rec; rec = null; paint(false); try { r?.stop(); } catch {} }
  function start() {
    base = box.value; const r = rec = new Rec();
    r.lang = code(); r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {  // rebuilt from every result each time: no doubled words when the browser repeats them
      let said = ""; for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      box.value = base + (base && !/\s$/.test(base) && said ? " " : "") + said.trimStart();
      box.oninput();
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      toast(e.error === "not-allowed" || e.error === "service-not-allowed" ? t("micDenied") : t("micError", { e: e.error }), "error");
      if (rec === r) stop();
    };
    r.onend = () => { if (rec === r) { rec = null; paint(false); } };
    try { r.start(); paint(true); box.focus(); } catch (e) { rec = null; toast(t("micError", { e: e.message }), "error"); }
  }
  mic.hidden = lang.hidden = false;
  mic.onclick = () => (rec ? stop() : start());
  lang.onclick = () => { store.set("dict", code() === "en-US" ? "fa" : "en"); label(); if (rec) { stop(); start(); } };
  $("#composer").addEventListener("submit", () => rec && stop());
  new MutationObserver(() => { store.set("dict", ""); label(); paint(!!rec); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  label(); paint(false);
})();
