// Rules: CON-42, CON-44, CON-545, CON-546, CON-547, CON-548, CON-549, CON-550, CON-556
// Speech to text on this device. Most tests hold both ends: a fake microphone, and a fake worker whose words the test says.
// The @webkit tests run the real worker with a made-up recogniser (fakeSpeech.mjs) under the console's real policies, also in WebKit.
import { expect, test, type Page } from "@playwright/test";
import { speechState, wasm } from "./fakeSpeech.mjs";

type Word = { text: string; start: number; end: number; join?: boolean };
const word = (text: string, start: number, join?: boolean): Word => ({ text, start, end: start + 0.3, ...(join && { join }) });
const T = {
  en: { label: "Speech to text on this device (test)", ready: "is ready", failed: "did not work", off: "Settings, Language", nothing: "Nothing was heard", mic: "no sound", denied: "Microphone permission was refused" },
  fa: { label: "تبدیل گفتار به متن روی همین دستگاه (آزمایشی)", ready: "آماده است", failed: "کار نکرد", off: "خاموش", nothing: "چیزی شنیده نشد", mic: "صدایی نیامد", denied: "اجازهٔ میکروفون داده نشد" },
};

/** The console with a fake microphone. worker: the page's worker is a fake one too. */
async function open(page: Page, { lang = "fa" as "en" | "fa", on = true as boolean | null, worker = true, path = "/console/", dict = "fa-IR", browser = true } = {}) {
  await page.addInitScript(({ lang, on, worker, dict, browser }) => {
    const w = window as any;
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("dalan.lang", lang); localStorage.setItem("ac.dict", JSON.stringify(dict));
      if (on !== null) localStorage.setItem("ac.speech", String(on));
    }
    w.permissions = 0; w.workers = []; w.tracks = []; w.browserStarts = [];
    class Browser { lang = ""; start() { w.browserStarts.push(this.lang); } stop() { setTimeout(() => (this as any).onend?.()); } abort() {} }
    for (const k of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, k, { value: browser ? Browser : undefined, configurable: true });
    const getUserMedia = async () => {
      w.permissions++;
      if (w.refuse) throw new DOMException("no", w.refuse);
      const track = { stopped: false, stop() { this.stopped = true; }, onended: null };
      w.tracks.push(track);
      return { getTracks: () => [track] };
    };
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    w.AudioContext = class { audioWorklet = { addModule: async () => {} }; createMediaStreamSource() { return { connect(node: any) { node.run(); } }; } async resume() {} async close() { this.closed = true; } closed = false; };
    w.AudioWorkletNode = class { port: any = {}; constructor(public ctx: any) {} connect() {}
      run() { const give = () => { if (this.ctx.closed) return; if (!w.silent) this.port.onmessage?.({ data: new Float32Array(640) }); setTimeout(give, 20); }; setTimeout(give); } };
    if (!worker) return;
    w.Worker = class { sent: any[] = []; gone = false; onmessage: any;
      constructor(public url: string) { w.workers.push(this); }
      postMessage(m: any) { this.sent.push(m); if (m.t === "load" && !w.slow) setTimeout(() => this.onmessage({ data: { t: "ready" } })); }
      terminate() { this.gone = true; } };
    w.say = (m: any) => { const own = w.workers.at(-1); own.onmessage({ data: { n: own.sent.filter((x: any) => x.t === "start").at(-1)?.n, ...m } }); };
  }, { lang, on, worker, dict, browser });
  await page.goto(path);
}
const say = (page: Page, done: Word[], open: Word[] = [], t = "words") => page.evaluate(m => (window as any).say(m), { t, done, open });
const count = (page: Page, what: "workers" | "tracks" | "browserStarts") => page.evaluate(k => (window as any)[k].length, what);
const sent = (page: Page, t: string) => page.evaluate(t => (window as any).workers.at(-1)?.sent.filter((m: any) => m.t === t).length ?? 0, t);
const free = (page: Page) => page.evaluate(() => (window as any).tracks.length > 0 && (window as any).tracks.every((t: any) => t.stopped));
const box = (page: Page) => page.locator("#input"), mic = (page: Page) => page.locator("#btn-mic");
async function listening(page: Page) {
  // Wait for this press, even when the previous recogniser was terminated with PCM still in its history.
  const pieces = () => page.evaluate(() => (window as any).workers.flatMap((w: any) => w.sent).filter((m: any) => m.t === "pcm").length);
  const before = await pieces();
  await mic(page).click();
  await expect.poll(pieces).toBeGreaterThan(before);
  await expect(mic(page)).toHaveAttribute("aria-pressed", "true");
}
/** With the real worker: speaks until the first word is there. The first press may only bring the files. */
async function firstWord(page: Page, value: string) {
  await expect(async () => {
    if (await mic(page).getAttribute("aria-pressed") === "false" && await mic(page).getAttribute("aria-busy") === null) await mic(page).click();
    await expect(box(page)).toHaveValue(value, { timeout: 1000 });
  }).toPass();
}
/** The requests for the speech files and their state. */
function asked(page: Page) {
  const list: string[] = [];
  page.on("request", r => { const m = /\/api\/speech(.*)$/.exec(r.url()); if (m) list.push(r.method() + " " + m[1]); });
  return list;
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-545 the switch was explicitly turned off; dictation is the browser's own and nothing of speech here is loaded (${lang})`, async ({ page }) => {
    const requests = asked(page);
    await open(page, { lang, on: false });
    await mic(page).click();
    expect(await page.evaluate(() => (window as any).browserStarts)).toEqual(["fa-IR"]);
    await mic(page).click();
    await page.evaluate(() => { location.hash = "settings/language"; });
    const row = page.locator("#card-language label.set-toggle", { hasText: T[lang].label });
    await expect(row.getByRole("switch")).not.toBeChecked();
    await expect(row).not.toContainText(/40 MB|۴۰|download|دانلود/i);
    await expect(page.locator("#speech-state")).toHaveCount(0);
    expect([await count(page, "workers"), await count(page, "tracks"), requests]).toEqual([0, 0, []]);
  });

  test(`CON-545 turned on, it gets ready at once with no word in Settings, and stays on after a reload (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, { lang, on: false, path: "/console/#settings/language" });
    const own = page.locator("#card-language").getByRole("switch", { name: T[lang].label });
    await own.check();
    await expect.poll(() => sent(page, "load")).toBe(1);
    await expect(mic(page)).not.toHaveAttribute("aria-busy", "true");
    await expect(page.locator(".toast", { hasText: T[lang].ready })).toHaveCount(0);
    await expect(page.locator("#speech-state")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.reload();
    await expect(own).toBeChecked();
    await own.uncheck();
    expect(await page.evaluate(() => localStorage.getItem("ac.speech"))).toBe("false");
  });

  test(`CON-547 the words appear live after the text and the final ones take their place (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await box(page).fill("hello");
    await listening(page);
    expect(await count(page, "browserStarts")).toBe(0);
    await say(page, [], [word("سلم", 0.1)]);
    await expect(box(page)).toHaveValue("hello سلم");
    await say(page, [], [word("سلام", 0.1), word("دنیا", 0.5)]);
    await expect(box(page)).toHaveValue("hello سلام دنیا");
    await mic(page).click();
    expect(await free(page)).toBe(true);  // at once, before the last words
    await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => sent(page, "stop")).toBe(1);
    await say(page, [word("سلام", 0.1), word("دنیا", 0.5), word("!", 0.8, true)], [], "end");
    await expect(box(page)).toHaveValue("hello سلام دنیا!");
    await expect(mic(page)).not.toHaveAttribute("aria-busy", "true");
  });

  test(`CON-548 a failed download is one clear message, and the next press tries again (${lang})`, async ({ page }) => {
    let tries = 0;
    await page.route("**/console/api/speech", route => { if (route.request().method() === "POST") tries++; return route.fulfill({ json: { state: tries ? "failed" : "none", error: tries ? "HTTP 404" : "", percent: 0, files: {} } }); });
    await open(page, { lang });
    await expect(note(page)).toContainText(T[lang].failed);
    await expect(note(page)).toContainText(T[lang].off);
    await expect(note(page)).toContainText("HTTP 404");
    await expect(mic(page)).toHaveAccessibleName(/HTTP 404/);
    await expect(page.locator(".toast")).toHaveCount(0);
    await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
    expect(await permissions(page)).toBe(0);
    await mic(page).click();
    await expect.poll(() => tries).toBe(2);
    expect(await permissions(page)).toBe(0);
  });
}

test("CON-545 another language never sends the voice to a browser service while on", async ({ page }) => {
  await open(page, { dict: "en-US", lang: "en" });
  await mic(page).click();
  expect(await count(page, "browserStarts")).toBe(0);
  await expect(page.locator(".toast.error")).toContainText("Persian");
  expect([await count(page, "workers"), await count(page, "tracks")]).toEqual([0, 0]);
});

test("CON-42 CON-545 a browser with no recognition of its own has the button only while the switch is on", async ({ page }) => {
  await open(page, { browser: false });
  await expect(mic(page)).toBeVisible();
  await listening(page);
  await page.evaluate(() => { location.hash = "settings/language"; });
  await page.locator("#card-language").getByRole("switch", { name: T.fa.label }).uncheck();
  await expect(page.locator("#mic-anchor")).toHaveJSProperty("hidden", true);
});

test("CON-547 what the person types before, after or inside the heard words stays", async ({ page }) => {
  await open(page);
  await listening(page);
  await say(page, [], [word("یک", 0.1)]);
  await box(page).press("End"); await box(page).pressSequentially(" پایان");
  await say(page, [], [word("یک", 0.1), word("دو", 0.5)]);
  await expect(box(page)).toHaveValue("یک دو پایان");
  await box(page).press("Control+Home"); await box(page).pressSequentially("شروع: ");
  await say(page, [word("یک", 0.1), word("دو", 0.5)], [word("سه", 1)]);
  await expect(box(page)).toHaveValue("شروع: یک دو سه پایان");
  await box(page).fill("شروع: یک ۲ سه پایان");  // a heard word corrected by hand
  await say(page, [word("یک", 0.1), word("دو", 0.5), word("سه.", 1)], [word("چهار", 1.6)]);
  await expect(box(page)).toHaveValue("شروع: یک ۲ سه پایان چهار");
});

test("CON-547 typing before the first word keeps the order", async ({ page }) => {
  await open(page);
  await listening(page);
  await box(page).pressSequentially("سلام");
  await say(page, [], [word("دنیا", 0.1)]);
  await expect(box(page)).toHaveValue("سلام دنیا");
});

test("CON-547 CON-44 sending frees the microphone and no later word comes into the box", async ({ page }) => {
  await open(page);
  await listening(page);
  await say(page, [], [word("سلام", 0.1)]);
  const n = await page.evaluate(() => (window as any).workers.at(-1).sent.find((m: any) => m.t === "start").n);
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  expect(await free(page)).toBe(true);
  await page.evaluate(n => (window as any).say({ t: "end", n, done: [{ text: "دیر", start: 0.1, end: 0.4 }], open: [] }), n);
  await expect(box(page)).not.toHaveValue(/دیر/);
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
});

for (const [how, leave] of [
  ["hiding the page", (page: Page) => page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); })],
  ["leaving the chat", (page: Page) => page.evaluate(() => (window as any).show("settings"))],
  ["another chat", (page: Page) => page.evaluate(() => (window as any).goHome())],
] as const) {
  test(`CON-547 ${how} frees the microphone and keeps the words`, async ({ page }) => {
    await open(page);
    await listening(page);
    await say(page, [], [word("سلام", 0.1)]);
    await leave(page);
    expect(await free(page)).toBe(true);
    await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
    await expect(box(page)).toHaveValue("سلام");
  });
}

const permissions = (page: Page) => page.evaluate(() => (window as any).permissions);
const ring = (page: Page) => page.locator("#mic-anchor [role=progressbar]");
const note = (page: Page) => page.locator("#mic-note");
/** CON-556: names this test to the server and reads which files it was asked for, also by the service worker. */
async function tag(page: Page, kind = "run") {
  const value = `${kind}-${test.info().testId}-${test.info().project.name}-${Date.now()}`;
  await page.context().addCookies([{ name: "speech-test", value, url: "http://localhost:4173/console/" }]);
}
const served = async (page: Page) => await (await page.request.get("/console/speech-test")).json() as { asked: string[]; cut: number };

for (const lang of ["en", "fa"] as const) {
  test(`CON-550 Persian default prepares once without microphone permission on mobile (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.addInitScript(() => {
      (window as any).slow = true;
      Object.defineProperty(navigator, "standalone", { value: true });
    });
    await open(page, { lang, on: null });
    await expect.poll(() => sent(page, "load")).toBe(1);
    await expect(mic(page)).toBeDisabled();
    await expect(mic(page)).toHaveAttribute("aria-busy", "true");
    await expect(ring(page)).toBeVisible();
    await expect(ring(page)).not.toHaveAttribute("aria-valuenow", /.+/);
    await box(page).fill("hello");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("online"));
      document.dispatchEvent(new Event("dalan:dict"));
      (window as any).say({ t: "progress", percent: 37 });
    });
    await expect(ring(page)).toHaveAttribute("aria-valuenow", "37");
    await expect(mic(page)).toHaveAccessibleName(lang === "fa" ? /۳۷٪/ : /37%/);
    await expect(mic(page)).toBeDisabled();
    await page.evaluate(() => (window as any).say({ t: "ready" }));
    await expect(mic(page)).toBeEnabled();
    await expect(ring(page)).toBeHidden();
    await expect(box(page)).toHaveValue("hello");
    expect([await count(page, "workers"), await permissions(page), await sent(page, "start"), await count(page, "browserStarts")]).toEqual([1, 0, 0, 0]);
    await listening(page);
  });
}

test("CON-550 CON-548 report the console transfer percent before worker preparation", async ({ page }) => {
  let state = { ...speechState, state: "downloading", percent: 40 };
  await page.route("**/console/api/speech", route => route.fulfill({ json: state }));
  await open(page, { lang: "en" });
  await expect(mic(page)).toHaveAccessibleName(/40%/);
  await expect(mic(page)).toBeDisabled();
  expect(await permissions(page)).toBe(0);
  state = { ...state, state: "ready", percent: 100 };
  await expect.poll(() => sent(page, "load")).toBe(1);
  await expect(mic(page)).toBeEnabled();
  expect(await permissions(page)).toBe(0);
  await listening(page);
});

test("CON-550 changing language and switching off cancel pending work", async ({ page }) => {
  await page.addInitScript(() => { (window as any).slow = true; });
  await open(page, { on: null, dict: "en-GB", path: "/console/#settings/language" });
  const own = page.locator("#card-language input[name=speech]");
  await expect(own).not.toBeChecked();
  expect(await count(page, "workers")).toBe(0);
  await page.locator("#set-dict").selectOption("fa-IR");
  await expect.poll(() => count(page, "workers")).toBe(1);
  await expect(own).toBeChecked();
  await page.locator("#set-dict").selectOption("en-GB");
  await expect.poll(() => page.evaluate(() => (window as any).workers[0].gone)).toBe(true);
  await page.locator("#set-dict").selectOption("fa-IR");
  await expect.poll(() => count(page, "workers")).toBe(2);
  await own.uncheck();
  await page.evaluate(() => (window as any).say({ t: "ready" }));
  await expect(mic(page)).not.toHaveAttribute("aria-busy", "true");
  expect(await permissions(page)).toBe(0);
  await page.reload();
  await expect(own).not.toBeChecked();
  expect(await count(page, "workers")).toBe(0);
});

test("CON-550 unsupported browsers skip the default download", async ({ page }) => {
  const requests = asked(page);
  await page.addInitScript(() => Object.defineProperty(window, "DecompressionStream", { value: undefined }));
  await open(page, { on: null });
  await mic(page).click();
  expect(await count(page, "browserStarts")).toBe(1);
  expect(requests).toEqual([]);
});

test("CON-550 recover from an interrupted transfer on reconnect without listening", async ({ page }) => {
  let interrupted = true;
  await page.route("**/console/api/speech", route => interrupted ? route.abort("internetdisconnected") : route.continue());
  await open(page, { on: null });
  await expect(note(page)).toContainText(T.fa.failed);
  interrupted = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => sent(page, "load")).toBe(1);
  await expect(mic(page)).toBeEnabled();
  await expect(note(page)).toBeHidden();
  expect(await permissions(page)).toBe(0);
});

test("CON-548 a worker timeout never opens the microphone", async ({ page }) => {
  await page.route("**/console/api/state", async route => { const st = await (await route.fetch()).json(); await route.fulfill({ json: { ...st, upload: { wait: 1 } } }); });
  await page.addInitScript(() => { (window as any).slow = true; });
  await open(page, { lang: "en" });
  await expect.poll(() => count(page, "workers")).toBe(1);
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
  await expect(note(page)).toContainText(T.en.failed);
  expect(await permissions(page)).toBe(0);
  expect(await page.evaluate(() => (window as any).workers[0].gone)).toBe(true);
});

test("CON-548 a refused microphone gets the steps of CON-46", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { (window as any).refuse = "NotAllowedError"; });
  await mic(page).click();
  await expect(page.locator("dialog.modal")).toContainText(T.fa.denied);
  await expect(page.locator("dialog.modal")).toContainText("NotAllowedError");
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
});

test("CON-548 no support, no microphone, no sound, no memory and a silent end each say so and end", async ({ page }) => {
  await page.route("**/console/api/state", async route => { const st = await (await route.fetch()).json(); await route.fulfill({ json: { ...st, speech_wait: 1 } }); });
  await open(page, { lang: "en" });
  const says = async (words: string) => { await expect(page.locator(".toast", { hasText: words })).toHaveCount(1); await page.evaluate(() => document.querySelector("#toasts")!.replaceChildren()); await expect(mic(page)).toHaveAttribute("aria-pressed", "false"); await expect(mic(page)).not.toHaveAttribute("aria-busy", "true"); };
  await listening(page);
  await mic(page).click();
  await say(page, [], [], "end");
  await says(T.en.nothing);
  await page.evaluate(() => { (window as any).refuse = "NotFoundError"; });
  await mic(page).click();
  await says("NotFoundError");
  await page.evaluate(() => { (window as any).refuse = ""; (window as any).silent = true; });
  await mic(page).click();
  await says(T.en.mic);
  await page.evaluate(() => { (window as any).silent = false; });
  await listening(page);
  await page.evaluate(() => (window as any).say({ t: "error", why: "memory", detail: "grow" }));
  await says("too little memory");
  expect(await page.evaluate(() => (window as any).workers.at(-1).gone)).toBe(true);
  const before = await permissions(page);
  await mic(page).click();  // retry preparation only
  await expect.poll(() => count(page, "workers")).toBe(2);
  expect(await permissions(page)).toBe(before);
  await listening(page);  // a new recogniser
  await say(page, [], [word("سلام", 0.1)]);
  await mic(page).click();  // and this one never ends: the live words stay
  await expect(mic(page)).toHaveAttribute("aria-busy", "true");
  await expect(mic(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(box(page)).toHaveValue("سلام");
  await page.evaluate(() => { Object.defineProperty(window, "DecompressionStream", { value: undefined }); });
  await mic(page).click();  // nothing to prepare with: said at the microphone (CON-548)
  await expect(note(page)).toContainText("does not support");
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
});

test("CON-549 CON-547 the worker compiles the recogniser under the console's policies, the page cannot @webkit", async ({ page }) => {
  const answers: Record<string, string> = {};
  page.on("response", r => { answers[new URL(r.url()).pathname] = r.headers()["content-security-policy"] ?? ""; });
  await open(page, { worker: false, path: "/console/?csp" });
  expect(answers["/console/"]).toContain("script-src 'self';");
  expect(answers["/console/"]).not.toContain("unsafe-eval");
  expect(await page.evaluate(bytes => WebAssembly.compile(new Uint8Array(bytes)).then(() => "compiled", () => "refused"), [...wasm])).toBe("refused");
  await box(page).fill("hello");
  await firstWord(page, "hello سلام");
  await mic(page).click();
  await expect(box(page)).toHaveValue("hello سلام دنیا.");
  expect(answers["/console/static/speech-worker.js"]).toBe("default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'");
  await expect(page.locator(".toast.error")).toHaveCount(0);
});

test("CON-548 the browser keeps the files, and gets them again when they are gone @webkit", async ({ page }) => {
  const files = async () => (await served(page)).asked.length;
  await tag(page);
  await open(page, { worker: false });
  const dictate = async () => {
    await box(page).fill("");
    await firstWord(page, "سلام");
    await mic(page).click();
    await expect(box(page)).toHaveValue("سلام دنیا.");
  };
  await dictate();
  expect(await files()).toBe(3);  // one build of the recogniser, never both
  // Check persistence independently of the worker. Simulate eviction and damage without changing the server.
  const stored = (action: "count" | "evict" | "damage" = "count") => page.evaluate(action => new Promise<number>((resolve, reject) => {
    const name = "console-speech:" + new URL("./", document.baseURI).href;
    if (action === "evict") {
      const remove = indexedDB.deleteDatabase(name);
      remove.onsuccess = () => resolve(0);
      remove.onerror = () => reject(remove.error);
      return;
    }
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("files")) { db.close(); resolve(0); return; }
      const tx = db.transaction("files", "readwrite"), files = tx.objectStore("files"), count = files.count();
      if (action === "damage") {
        const read = files.get("model");
        read.onsuccess = () => {
          const bytes = new Uint8Array(read.result);
          bytes[0] ^= 1;
          files.put(bytes.buffer, "model");
        };
      }
      tx.oncomplete = () => { db.close(); resolve(count.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), action);
  expect(await stored()).toBe(3);
  await page.reload();
  expect(await stored()).toBe(3);
  await dictate();
  expect(await files()).toBe(3);
  await stored("evict");
  await page.reload();
  await dictate();
  expect(await files()).toBe(6);
  await stored("damage");
  await page.reload();
  await dictate();
  expect(await files()).toBe(7);
});

test("CON-556 the service worker brings the files at startup, the speech worker reads them @webkit", async ({ page }) => {
  const requests = asked(page);
  await tag(page);
  await open(page, { worker: false, on: null });
  await firstWord(page, "سلام");
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active)).toBe(true);
  expect((await served(page)).asked.map((id: string) => id.replace(/^(plain|relaxed)$/, "engine")).sort()).toEqual(["engine", "model", "vad"]);
  expect(requests.filter(r => r.includes("/file"))).toEqual([]);
});

test("CON-556 CON-550 the service worker's bytes show on the ring, and switching off stops them", async ({ page }) => {
  await tag(page, "hold");
  await open(page, { lang: "en", on: null });
  await expect(ring(page)).toHaveAttribute("aria-valuenow", /^[1-9]\d?$/);
  await expect(mic(page)).toHaveAttribute("aria-disabled", "true");
  expect(await count(page, "workers")).toBe(0);
  await page.evaluate(() => { location.hash = "settings/language"; });
  await page.locator("#card-language input[name=speech]").uncheck();
  await expect.poll(async () => (await served(page)).cut).toBe(1);
  await expect(ring(page)).toBeHidden();
  expect([await count(page, "workers"), await permissions(page)]).toEqual([0, 0]);
});

test.describe(() => {
  test.use({ serviceWorkers: "block" });
  test("CON-556 with no service worker the speech worker brings the files", async ({ page }) => {
    const requests = asked(page);
    await open(page, { worker: false });
    await firstWord(page, "سلام");
    expect(requests.filter(r => r.includes("/file"))).toHaveLength(3);
  });
});

test("CON-550 a long press chooses the language while preparing, and a tap never listens", async ({ page }) => {
  await page.addInitScript(() => { (window as any).slow = true; });
  await open(page, { lang: "en", on: null });
  await expect.poll(() => sent(page, "load")).toBe(1);
  await expect(mic(page)).toHaveAttribute("aria-disabled", "true");
  await mic(page).click({ force: true });
  expect([await permissions(page), await count(page, "browserStarts")]).toEqual([0, 0]);
  await mic(page).click({ button: "right", force: true });
  await page.locator("#mic-menu").getByRole("menuitemradio", { name: /English/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).workers[0].gone)).toBe(true);
});

test("CON-547 the microphone's sound reaches the recogniser as 16 kHz pieces", async ({ page }) => {
  await page.goto("/console/");
  const got = await page.evaluate(async () => {
    const ctx = new OfflineAudioContext(1, 48000, 48000);
    await ctx.audioWorklet.addModule("static/speech-mic.js");
    const tone = new OscillatorNode(ctx, { frequency: 400 }), node = new AudioWorkletNode(ctx, "speech-mic"), pieces: Float32Array[] = [];
    node.port.onmessage = ({ data }) => pieces.push(data);
    tone.connect(node).connect(ctx.destination); tone.start();
    await ctx.startRendering();
    await new Promise(next => setTimeout(next, 300));
    const all = pieces.flatMap(p => [...p]);
    return { sizes: [...new Set(pieces.map(p => p.length))], samples: all.length, turns: all.filter((v, i) => i && v >= 0 && all[i - 1] < 0).length, top: Math.max(...all) };
  });
  expect(got.sizes).toEqual([640]);
  expect(got.samples).toBe(16000);       // one second
  expect(Math.abs(got.turns - 400)).toBeLessThanOrEqual(1);  // the same 400 Hz
  expect(got.top).toBeGreaterThan(0.9);
});
