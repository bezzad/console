/* Voice dictation (CON-42, CON-43): the browser's own speech recognition types into the message box while the owner
   speaks. The voice goes to the browser's speech service, never to this console. No support: no buttons.
   With the switch of CON-545 on, Persian is heard on the device itself (speech.js) behind the same button. */
"use strict";
/** The microphone of one message box (the chat's, a task's: CON-593); one of them listens at a time.
    place: {box, mic, menu, anchor, ring, note, form, wrote}: wrote() runs when dictated words come into the box. */
const Voice = (() => {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const code = dictCode;  // CON-166: Settings > Language, or the page's language
  let rec = null;
  const places = [];
  const paint = ({ mic }, on) => {
    mic.setAttribute("aria-pressed", on ? "true" : "false");
    if (mic.getAttribute("aria-disabled") === "true" || mic.classList.contains("speech-failed")) return;
    const language = code().slice(0, 2).toUpperCase();
    mic.title = `${t(on ? "dictateStop" : "dictate")} · ${language}`;
    mic.setAttribute("aria-label", mic.title);
  };
  /** A cause per error code (CON-51): "permission refused" is only for not-allowed. The others mean the device's speech
      service has no such language (an iPhone has no Persian), so the box offers the other language. */
  async function failed(place, error, lang) {
    const detail = h("small", { class: "note", dir: "ltr" }, `${error} · ${lang}`);
    if (error === "not-allowed") return help(detail);
    const en = lang.startsWith("en"), other = en ? "fa-IR" : "en-US";
    const v = await dialog([h("p", { dir: "auto" }, t("micNoService", { lang: L.lang === "fa" ? (en ? "انگلیسی" : "فارسی") : (en ? "English" : "Persian") })), detail],
      [{ value: "", label: t("ok") }, { value: "switch", label: t(en ? "micSpeakFa" : "micSpeakEn"), cls: "primary" }]);
    if (v === "switch") { store.set("dict", other); start(place); }
  }
  /** The browser said no to the microphone: say what to do on this device, step by step (CON-46). */
  function help(detail) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const steps = ios ? (Speech.on() ? ["micHelpIos1", "micHelpIos3"] : ["micHelpIos1", "micHelpIos2", "micHelpIos3"]) : ["micHelpOther1", "micHelpOther2"];
    dialog([h("p", { dir: "auto" }, t("micDenied")), h("ol", { dir: "auto", class: "mic-help" }, ...steps.map((k) => h("li", {}, t(k)))),
      h("p", { class: "note", dir: "auto" }, t("micHelpKeyboard")), detail], [{ value: "ok", label: t("ok"), cls: "primary" }]);
  }
  /* One recognition at a time (CON-60): a new one starts only after the old one ended, and an old one's late results
     never touch the box. ending: the stopped recognition that has not ended yet. */
  let ending = null, queued = null;  // queued: the place that waits for it
  const listening = () => !!rec || queued || Speech.busy();
  function stop() {
    if (Speech.active()) return Speech.stop();
    if (queued) { const place = queued; queued = null; paint(place, false); return; }
    const r = rec; rec = null; if (!r) return;
    paint(r.place, false);
    ending = r; try { r.stop(); } catch {}
    setTimeout(() => { if (ending === r) { try { r.abort(); } catch {} ended(r); } }, 1500);  // a browser that never ends it
  }
  function ended(r) {  // the stopped one is gone: start the one asked for meanwhile
    if (ending !== r) return;
    ending = null; if (queued) { const place = queued; queued = null; start(place); }
  }
  /** Preserve final segments. Only fold an apparent cumulative extension of an interim segment. */
  function heardText(results) {
    const parts = [];
    for (let i = 0; i < results.length; i++) {
      const result = results[i], text = result[0].transcript, last = parts.at(-1);
      const prefix = last?.text.trimEnd();
      const part = { text, isFinal: result.isFinal };
      if (last?.isFinal === false && prefix?.trim() && text.startsWith(prefix)
          && /^[\s\p{P}]/u.test(text.slice(prefix.length))) {
        parts[parts.length - 1] = part;
      } else {
        parts.push(part);
      }
    }
    return parts.map(part => part.text).join("");
  }
  function start(place) {
    const { box } = place;
    if (Speech.use()) return Speech.start(place, (why) => help(h("small", { class: "note", dir: "ltr" }, why)));
    Speech.drop();
    if (Speech.on()) return toast(t("speechPersian"), "error");  // never fall back to a speech service
    if (!Rec) return;
    if (ending) { queued = place; paint(place, true); return; }  // wait for the old one to end (the button is on meanwhile)
    const base = box.value, r = rec = new Rec(); r.place = place; let heard = false, failedAlready = false; const began = Date.now();
    r.lang = code(); r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {  // rebuilt from every result each time: no doubled words when the browser repeats them
      if (rec !== r) return;
      heard = true; const said = heardText(e.results);
      box.value = base + (base && !/\s$/.test(base) && said ? " " : "") + said.trimStart();
      place.wrote?.();
      box.oninput();
    };
    r.onerror = (e) => {
      if (rec !== r) return;
      if (e.error === "no-speech" || e.error === "aborted") return;
      failedAlready = true; stop();
      if (["not-allowed", "service-not-allowed", "language-not-supported"].includes(e.error)) failed(place, e.error, r.lang); else toast(t("micError", { e: e.error }), "error");
    };
    r.onend = () => {  // ended by itself, quickly, with nothing heard and no error: say so, not silence (CON-52)
      ended(r);
      if (rec === r) { rec = null; paint(place, false); if (!heard && !failedAlready && Date.now() - began < 5000) toast(t("micNothing"), "info"); }
    };
    try { r.start(); paint(place, true); } catch (e) { rec = null; paint(place, false); toast(t("micError", { e: e.message }), "error"); }
  }
  /* a tap starts and stops; a long press (or a right click, or the menu key) opens the language menu: no extra button (CON-43) */
  function wire(place) {
    const { mic, menu } = place;
    const choose = (v) => { store.set("dict", v === "en" ? "en-US" : "fa-IR"); closeMenu(); document.dispatchEvent(new Event("dalan:dict")); };
    function openMenu() {
      Speech.calm();  // the menu takes the note's place
      menu.replaceChildren(...[["fa", "فارسی · FA"], ["en", "English · EN"]].map(([v, text]) =>
        button({ type: "button", role: "menuitemradio", "aria-checked": String(code().slice(0, 2) === v), onclick: (e) => { e.stopPropagation(); choose(v); } }, text)));
      menu.setAttribute("aria-label", t("dictLang")); menu.hidden = false; $("button", menu).focus();
    }
    const closeMenu = () => { menu.hidden = true; };
    let timer = 0, long = false;
    mic.addEventListener("pointerdown", () => { long = false; clearTimeout(timer); timer = setTimeout(() => { long = true; openMenu(); }, 500); });
    for (const e of ["pointerup", "pointerleave", "pointercancel"]) mic.addEventListener(e, () => clearTimeout(timer));
    mic.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!long) openMenu(); });  // iOS and Android raise it on a long press too
    mic.addEventListener("keydown", (e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); openMenu(); } });
    mic.onclick = (e) => { e.stopPropagation(); if (long) { long = false; return; } closeMenu(); if (mic.getAttribute("aria-disabled") === "true") return; listening() ? stop() : start(place); };
    menu.onclick = (e) => e.stopPropagation();
    document.addEventListener("click", () => { if (!menu.hidden) closeMenu(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { closeMenu(); mic.focus(); } });
    place.form.addEventListener("submit", () => leave(place));
    place.paint = (on) => paint(place, on);
    places.push(place); Speech.bind(place);
    shown(); paint(place, false);
  }
  const shown = () => { for (const { anchor } of places) anchor.hidden = !Rec && !Speech.on(); };
  /** Nothing more comes into this box: its text was sent, or it shows another task. */
  function leave(place) {
    if (Speech.active()) { if (Speech.at() === place) Speech.drop(); }
    else if (listening() && (queued || rec?.place) === place) stop();
  }
  wire({ box: $("#input"), mic: $("#btn-mic"), menu: $("#mic-menu"), anchor: $("#mic-anchor"), ring: $("#speech-progress"), note: $("#mic-note"), form: $("#composer") });
  // CON-166: a chosen dictation language stays when the page's language changes; "follow" follows it
  function changed() {
    shown();
    if (listening()) stop();
    Speech.sync();
    places.forEach((place) => paint(place, false));
  }
  new MutationObserver(changed).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.addEventListener("dalan:dict", changed);
  return { wire, leave };
})();
