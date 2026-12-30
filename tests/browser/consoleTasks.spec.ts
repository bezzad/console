// Rules: CON-154, CON-574, CON-576, CON-578, CON-580, CON-581, CON-582, CON-583, CON-585, CON-586, CON-587, CON-590, CON-591, CON-592, CON-593, CON-595
// c29: the owner's tasks on the page. The names of the parts and the calls are the contract in openspec/changes/c29-tasks/design.md.
// The console here is a fake one: it keeps the tasks in this test and notes every call. Both languages.
import { expect, test, type Page } from "@playwright/test";
import { projects } from "./session-fixture";

type Lang = "en" | "fa";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", THREAD = "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee";
const id = (n: number) => "w" + String(n).padStart(16, "0");
const W = {
  en: { tasks: "Tasks", isNew: "New task", needs: "Needs you", open: "To do", running: "Running", done: "Done", asks: "Has a question", works: "Running", queued: "Queued", failed: "Did not finish", ended: "Done",
    write: "Write the task…", more: "Add to this task…", rewrite: "Rewrite with AI", run: "Run in", again: "Run again", sure: "Run this task?", own: "Your original text", restore: "Restore", out: "Take it out", link: "Link a project first", none: "Keep your next tasks here" },
  fa: { tasks: "کارها", isNew: "کار جدید", needs: "نیاز به شما", open: "پیش‌رو", running: "در اجرا", done: "تمام‌شده", asks: "سؤال دارد", works: "در حال اجرا", queued: "در صف", failed: "ناتمام ماند", ended: "تمام شد",
    write: "کار را بنویسید…", more: "به این کار اضافه کنید…", rewrite: "بازنویسی با هوش مصنوعی", run: "اجرا در", again: "اجرای دوباره", sure: "این کار اجرا شود؟", own: "متن اصلی", restore: "برگرداندن", out: "بیرون آوردن از صف", link: "اول یک پروژه وصل کنید", none: "کارهای بعدی را اینجا نگه دارید" },
};

const run = (state: string, more: object = {}) => ({ id: "r" + "0".repeat(16), state, project: "Dalan", sid: MAIN, at: 1764700000, started: 1764700010, ended: 0, why: "", ask: null, result: null, threads: [], ...more });
/** A task as `GET /api/task` gives it. */
function task(n: number, title: string, more: any = {}) {
  const state = more.state ?? "open", project = more.project === undefined ? "Dalan" : more.project;
  const why = state !== "open" && state !== "failed" ? "locked" : project ? "" : "no_project";
  return { id: id(n), rev: 3, title, project, state, why: "", wait: null, ask: null, created: 1764700000 + n, updated: 1764700000 + n, archived: false, rewritten: false, rewriting: false, rewrite_error: "",
    can_run: { ok: !why, why }, entries: [{ id: "e" + String(n).padStart(16, "0"), text: `The words of ${title}`, voice: false, at: 1764700000, files: [] }], prompt: null,
    runs: state === "open" ? [] : [run(state)], ...more };
}
const RESULT = { text: "The login works and has a test.", at: 1764700600, seconds: 590, prs: [{ url: "https://github.com/o/r/pull/12", state: "merged" }] };
const DONE = { state: "done", runs: [run("done", { ended: 1764700600, result: RESULT, threads: [{ id: "t1", title: "Fix login", sid: THREAD, state: "done" }] })] };
const ASK = { text: "Which colour?", where: "main", sid: MAIN, title: "" };
const ALL = () => [
  task(1, "Draft"), task(2, "Loose", { project: null }), task(3, "Waits", { state: "queued", wait: { why: "tasks", ahead: 1 } }), task(4, "Works", { state: "running" }),
  task(5, "Asks", { state: "question", ask: ASK }), task(6, "Broke", { state: "failed", why: "interrupted" }), task(7, "Ready", DONE), task(8, "Old one", { ...DONE, archived: true }),
];

type Fake = { tasks: any[]; posts: [string, any][]; fail: number; refuse?: string };
/** The page with these tasks. Every POST is noted in `posts`; while `fail` is over 0 a POST is lost (the line drops). */
async function open(page: Page, tasks: any[], { lang = "en" as Lang, width = 390, theme = "light", path = "#tasks", mic = false } = {}) {
  const fake: Fake = { tasks, posts: [], fail: 0 };
  await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
  await page.addInitScript(([l, mode]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", mode); }, [lang, theme]);
  if (mic) await page.addInitScript(fakeMic);
  await page.route("**/console/api/state", async route => {
    const st = await (await route.fetch()).json();
    await route.fulfill({ json: { ...st, projects, project_mains: { Dalan: MAIN }, upload: { chunk_kb: 256, tries: 5, backoff: 0.05, backoff_max: 0.1, wait: 90, max_files: 10, max_mb: 20 } } });
  });
  let files = 0;
  await page.route("**/console/api/upload**", route => {
    const name = new URL(route.request().url()).searchParams.get("name")!, file = String(++files).padStart(16, "f");
    return route.fulfill({ json: { id: file, link: "api/file?id=" + file, name, size: PNG.length, kind: "file", ...(name.endsWith(".png") && { image: "api/image?id=t1", kind: "image" }) } });
  });
  await page.route(/\/console\/api\/(image|file)\?/, route => route.fulfill({ body: PNG, contentType: "image/png" }));
  await page.route(/\/console\/api\/task\?id=/, route => {
    const found = fake.tasks.find(t => t.id === new URL(route.request().url()).searchParams.get("id"));
    return found ? route.fulfill({ json: { task: found } }) : route.fulfill({ status: 404, json: { error: "no such task", code: "no_task" } });
  });
  await page.route(/\/console\/api\/tasks(\/[a-z/]+)?(\?.*)?$/, async route => {
    const what = /\/tasks\/([a-z/]+)/.exec(route.request().url())?.[1];
    if (!what) return route.fulfill({ json: { refresh: 1, max: 500, tasks: fake.tasks.map(({ entries, prompt, runs, ...t }) => ({ ...t, entry_count: entries.length, file_count: entries.flatMap((e: any) => e.files).length, search: [t.title, ...entries.map((e: any) => e.text)].join("\n").toLowerCase() })) } });
    const body = route.request().postDataJSON();
    fake.posts.push([what, body]);
    if (fake.fail > 0) { fake.fail--; return route.abort("failed"); }
    if (fake.refuse) {  // another device was first
      const code = fake.refuse, now = fake.tasks.find(x => x.id === body.task);
      fake.refuse = undefined; now.rev++;
      return route.fulfill({ status: 409, json: { error: code, code, task: now } });
    }
    return route.fulfill({ json: answer(fake, what, body) });
  });
  await page.goto("/console/" + path);
  return fake;
}
/** What the real console does with a call, as far as the page can see it. */
function answer(fake: Fake, what: string, body: any) {
  let t = fake.tasks.find(x => x.id === body.task);
  if (what === "entry") {
    if (!t) fake.tasks.push(t = task(90, body.text.split("\n")[0], { project: body.project || null, entries: [] }));
    if (!t.entries.some((e: any) => e.id === body.entry)) t.entries.push({ id: body.entry, text: body.text, voice: !!body.voice, at: 1764700000, files: body.files.map((f: string, i: number) => ({ id: f, n: i + 1, name: `file${i + 1}.png`, size: PNG.length, kind: "image", mime: "image/png", link: "api/file?id=" + f })) });
  }
  if (what === "entry/edit") Object.assign(t.entries.find((e: any) => e.id === body.entry), { text: body.text });
  if (what === "entry/remove") t.entries = t.entries.filter((e: any) => e.id !== body.entry);
  if (what === "edit") { Object.assign(t, body.title !== undefined && { title: body.title }, body.project !== undefined && { project: body.project || null }); t.can_run = { ok: !!t.project, why: t.project ? "" : "no_project" }; }
  if (what === "rewrite") Object.assign(t, { rewriting: true, can_run: { ok: false, why: "rewriting" } });
  if (what === "rewrite/cancel") Object.assign(t, { rewriting: false, can_run: { ok: true, why: "" } });
  if (what === "prompt") { Object.assign(t.prompt, body.text !== undefined && { text: body.text }, body.use !== undefined && { use: body.use }); t.rewritten = t.prompt.use; }
  if (what === "run") Object.assign(t, { state: "queued", wait: { why: "main_busy", ahead: 0 }, can_run: { ok: false, why: "locked" }, runs: [run("queued")] });
  if (what === "withdraw") Object.assign(t, { state: "open", wait: null, can_run: { ok: true, why: "" } });
  if (what === "archive") t.archived = true;
  if (what === "remove") { fake.tasks = fake.tasks.filter(x => x !== t); return { ok: true }; }
  t.rev++;
  return { task: t };
}
/** A microphone that always sounds and a recogniser whose words the test says (as in consoleSpeech.spec.ts). */
function fakeMic() {
  const w = window as any;
  localStorage.setItem("ac.dict", '"fa-IR"'); localStorage.setItem("ac.speech", "true");
  w.workers = [];
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {}, onended: null }] }) }, configurable: true });
  w.AudioContext = class { closed = false; audioWorklet = { addModule: async () => {} }; createMediaStreamSource() { return { connect(node: any) { node.run(); } }; } async resume() {} async close() { this.closed = true; } };
  w.AudioWorkletNode = class { port: any = {}; constructor(public ctx: any) {} connect() {}
    run() { const give = () => { if (this.ctx.closed) return; this.port.onmessage?.({ data: new Float32Array(640) }); setTimeout(give, 20); }; setTimeout(give); } };
  w.Worker = class { sent: any[] = []; onmessage: any; constructor(public url: string) { w.workers.push(this); }
    postMessage(m: any) { this.sent.push(m); if (m.t === "load") setTimeout(() => this.onmessage({ data: { t: "ready" } })); } terminate() {} };
  w.say = (m: any) => { const own = w.workers.at(-1); own.onmessage({ data: { n: own.sent.filter((x: any) => x.t === "start").at(-1)?.n, ...m } }); };
}

const row = (page: Page, n: number) => page.locator(`#tasks .task-item[data-task="${id(n)}"]`);
const of = (fake: Fake, what: string) => fake.posts.filter(([name]) => name === what).map(([, body]) => body);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const sends = (page: Page) => page.locator("#task-composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
/** The controls of a part that have no name, or a field that makes a phone zoom. */
const faults = (page: Page, part: string) => page.locator(part).evaluate(root => [...root.querySelectorAll<HTMLElement>("button, input:not([type=file]), textarea, a")]
  .filter(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden").flatMap(el => {
    const name = el.getAttribute("aria-label") || el.title || el.textContent?.trim() || (el as HTMLInputElement).labels?.[0]?.textContent || "", r = el.getBoundingClientRect(), who = "#" + el.id + "." + el.className;
    return [!name.trim() && who + ": no name", el.matches("input, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16 && who + ": small text", el.matches("button") && r.height < 31 && who + ": low", (r.left < -1 || r.right > innerWidth + 1) && who + ": outside"].filter(Boolean);
  }));

for (const lang of ["en", "fa"] as const) {
  const w = W[lang];

  for (const width of [320, 1280]) test(`CON-154 CON-574 Tasks is the middle one of five places, with its own addresses (${lang}, ${width})`, async ({ page }) => {
    await open(page, ALL(), { lang, width, path: "#projects" });
    const tabs = page.locator("nav.tabs > button"), tab = tabs.nth(2);
    await expect(tabs).toHaveCount(5);
    await expect(tab).toHaveAttribute("data-view", "tasks");
    await expect(tab).toHaveText(w.tasks);
    const boxes = await tabs.evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return [r.top, r.left, r.height, b.scrollWidth - b.clientWidth].map(Math.round); }));
    expect(new Set(boxes.map(b => b[width === 320 ? 0 : 1])).size).toBe(1);  // one row at the bottom, or one column at the side
    expect(boxes.every(b => b[2] >= 40 && b[3] <= 1), String(boxes)).toBe(true);
    expect(await fits(page)).toBe(true);
    await tab.click();
    await expect(page).toHaveURL(/#tasks$/);
    await expect(page.locator("#view-tasks")).toBeVisible();
    await row(page, 1).locator(".task-open").click();
    await expect(page).toHaveURL(new RegExp(`#tasks/${id(1)}$`));
    await expect(page.locator("#view-task")).toBeVisible();
    await expect(tab).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(page).toHaveURL(/#tasks$/);
    await expect(row(page, 1)).toBeVisible();
    await page.goto(`/console/#tasks/${id(77)}`);  // gone
    await expect(page).toHaveURL(/#tasks$/);
    await expect(tab).toHaveAttribute("aria-current", "page");
  });

  for (const [width, theme] of [[320, "light"], [1280, "dark"]] as const) test(`CON-592 CON-595 the list says what each task needs (${lang}, ${width})`, async ({ page }) => {
    await open(page, ALL(), { lang, width, theme });
    const want: [string, string, [number, string][]][] = [["needs", w.needs, [[6, w.failed], [5, w.asks]]], ["running", w.running, [[4, w.works], [3, w.queued]]], ["open", w.open, [[2, ""], [1, ""]]], ["done", w.done, [[7, w.ended]]]];
    await expect(page.locator("#tasks .task-group")).toHaveCount(4);
    expect(await page.locator("#tasks .task-group").evaluateAll(gs => gs.map(g => (g as HTMLElement).dataset.group))).toEqual(want.map(g => g[0]));
    for (const [group, title, rows] of want) {
      const part = page.locator(`#tasks .task-group[data-group="${group}"]`);
      await expect(part).toContainText(title);
      expect(await part.locator(".task-item").evaluateAll(xs => xs.map(x => (x as HTMLElement).dataset.task))).toEqual(rows.map(([n]) => id(n)));
      for (const [n, word] of rows) if (word) {
        await expect(row(page, n).locator(".task-state")).toContainText(word);
        await expect(row(page, n).locator(".task-state svg")).toBeVisible();
      }
    }
    const looks = await Promise.all([3, 4, 5, 6, 7].map(n => row(page, n).locator(".task-state svg").innerHTML()));
    expect(new Set(looks).size).toBe(5);  // not only a colour
    await expect(page.locator("#tasks .task-check")).toHaveCount(1);
    await expect(row(page, 7).locator(".task-check")).toBeVisible();
    await expect(row(page, 1)).toContainText("Dalan");
    await expect(page.locator("#tasks .task-bolt")).toHaveCount(3);  // the drafts and the one that did not finish
    await expect(row(page, 2).locator(".task-bolt")).toHaveAttribute("aria-disabled", "true");
    await expect(row(page, 2).locator(".task-bolt")).toHaveAccessibleDescription(w.link);
    await expect(row(page, 8)).toHaveCount(0);
    expect(await faults(page, "#view-tasks")).toEqual([]);
    expect(await fits(page)).toBe(true);
    expect(await page.locator("#task-filters .button-label").evaluateAll(xs => xs.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent))).toEqual([]);
    // filters and search
    const filter = (name: string) => page.locator(`#task-filters .segment[data-filter="${name}"]`), shown = () => page.locator("#tasks .task-item").evaluateAll(xs => xs.map(x => (x as HTMLElement).dataset.task));
    await filter("archived").click();
    await expect(filter("archived")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(shown).toEqual([id(8)]);
    await filter("running").click();
    await expect.poll(async () => (await shown()).sort()).toEqual([id(3), id(4), id(5)]);
    await filter("all").click();
    await page.locator("#task-search").fill("WORDS of broke");
    await expect.poll(shown).toEqual([id(6)]);
  });

  test(`CON-592 an empty list says what a task is (${lang})`, async ({ page }) => {
    await open(page, [], { lang, width: 320 });
    await expect(page.locator("#view-tasks .tasks-none")).toContainText(w.none);
    await page.locator("#btn-new-task").click();
    await expect(page.locator("#task-input")).toBeFocused();
    await expect(page.locator("#task-input")).toHaveAttribute("placeholder", w.write);
  });

  test(`CON-593 CON-576 a task is written with the chat's box, and exists from its first entry (${lang})`, async ({ page }) => {
    const fake = await open(page, [], { lang });
    await expect(page.locator("#btn-new-task")).toBeVisible();
    await page.locator("#btn-new-task").click();
    const box = page.locator("#task-input"), tile = page.locator("#task-attach .tile");
    expect(fake.posts).toEqual([]);
    // the chat's box without what an AI turn needs
    await expect(page.locator("#task-composer #btn-task-attach, #task-composer #btn-task-mic, #task-composer #btn-task-send")).toHaveCount(3);
    await expect(page.locator("#task-composer").locator(".model-chip, .ctx-btn, [id*=effort], [id*=clear], [id*=stop]")).toHaveCount(0);
    const low = (await box.boundingBox())!.height;
    await box.fill("Fix the login\none\ntwo\nthree");
    expect((await box.boundingBox())!.height).toBeGreaterThan(low);
    await page.locator("#task-file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
    await expect(tile.locator("img")).toBeVisible();
    await page.evaluate(bytes => {
      const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }));
      document.querySelector("#task-input")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, [...PNG]);
    await expect(tile).toHaveCount(2);
    await expect(tile.locator(".pct")).toHaveCount(0);
    // the line drops: nothing is lost, and the same entry goes again
    fake.fail = 1;
    await sends(page);
    await expect.poll(() => of(fake, "entry").length).toBeGreaterThanOrEqual(1);
    await expect.poll(() => fake.fail).toBe(0);
    if (!fake.tasks.length) {
      await expect(box).toHaveValue("Fix the login\none\ntwo\nthree");
      await expect(tile).toHaveCount(2);
      await sends(page);
    }
    await expect(box).toHaveValue("");
    await expect(tile).toHaveCount(0);
    const sent = of(fake, "entry");
    expect(new Set(sent.map(b => b.entry + b.new)).size).toBe(1);
    expect(sent[0].entry).toMatch(/^e[0-9a-f]{16}$/);
    expect([sent[0].text, sent[0].files.length, sent[0].task]).toEqual(["Fix the login\none\ntwo\nthree", 2, undefined]);
    await expect(page).toHaveURL(new RegExp(`#tasks/${id(90)}$`));
    await expect(page.locator(".task-entry")).toHaveCount(1);
    await expect(page.locator(".task-entry .files img")).toHaveCount(2);
    await expect(box).toHaveAttribute("placeholder", w.more);
    // the next one is an entry of the same task
    await box.fill("and its test");
    await sends(page);
    await expect(page.locator(".task-entry")).toHaveCount(2);
    expect(of(fake, "entry").at(-1).task).toBe(id(90));
    expect(of(fake, "run").length + of(fake, "rewrite").length).toBe(0);
  });

  test(`CON-593 what is not sent stays on the device, per task (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One"), task(2, "Two")], { lang, path: `#tasks/${id(1)}` });
    await expect(page.locator("#task-input")).toBeVisible();
    await page.locator("#task-input").fill("half a thought");
    await page.goto(`/console/#tasks/${id(2)}`);
    await expect(page.locator("#task-title")).toHaveValue("Two");
    await expect(page.locator("#task-input")).toHaveValue("");
    await page.goto(`/console/#tasks/${id(1)}`);
    await page.reload();
    await expect(page.locator("#task-input")).toHaveValue("half a thought");
    expect(fake.posts).toEqual([]);
  });

  test(`CON-593 dictated words appear live in the task's box and become an entry (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One")], { lang, path: `#tasks/${id(1)}`, mic: true });
    const mic = page.locator("#btn-task-mic"), box = page.locator("#task-input");
    const say = (done: object[], more: object[] = [], t = "words") => page.evaluate(m => (window as any).say(m), { t, done, open: more });
    const word = (text: string, start: number) => ({ text, start, end: start + 0.3 });
    await expect(box).toBeVisible();
    await box.fill("hello");
    await mic.click();
    await expect.poll(() => page.evaluate(() => (window as any).workers.flatMap((x: any) => x.sent).filter((m: any) => m.t === "pcm").length)).toBeGreaterThan(0);
    await expect(mic).toHaveAttribute("aria-pressed", "true");
    await say([], [word("سلام", 0.1)]);
    await expect(box).toHaveValue("hello سلام");
    await expect(page.locator("#input")).toHaveValue("");  // not in the chat's own box
    await mic.click();
    await say([word("سلام", 0.1), word("دنیا", 0.5)], [], "end");
    await expect(box).toHaveValue("hello سلام دنیا");
    expect(fake.posts).toEqual([]);  // spoken is not sent
    await sends(page);
    await expect.poll(() => of(fake, "entry").map(b => [b.text, b.voice])).toEqual([["hello سلام دنیا", true]]);
  });

  test(`CON-578 CON-582 without a project Run is off and says why; linking one turns it on (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(2, "Loose", { project: null })], { lang, path: `#tasks/${id(2)}` });
    const go = page.locator("#btn-run");
    await expect(go).toHaveAttribute("aria-disabled", "true");
    await expect(go).toHaveAccessibleDescription(w.link);
    await expect(page.locator("#task-why")).toHaveText(w.link);
    await go.click({ force: true });  // Playwright itself waits for an aria-disabled button
    await expect(page.locator("dialog.task-sheet")).toHaveCount(0);
    await page.locator("#task-project").click();
    const picker = page.locator("dialog.task-projects");
    await expect(picker.locator("[data-project]")).toHaveCount(projects.length + 1);  // and "no project"
    await picker.locator('[data-project="Dalan"]').click();
    await expect.poll(() => of(fake, "edit")).toEqual([{ task: id(2), rev: 3, project: "Dalan" }]);
    await expect(go).not.toHaveAttribute("aria-disabled", "true");
    await expect(go).toContainText(w.run);
    await expect(go).toContainText("Dalan");
    expect(of(fake, "run")).toEqual([]);  // linking never runs
  });

  for (const width of [320, 1280]) test(`CON-582 CON-583 CON-595 Run asks first, with the keyboard too, and one yes is one run (${lang}, ${width})`, async ({ page }) => {
    const fake = await open(page, [task(1, "Draft")], { lang, width, path: `#tasks/${id(1)}` });
    const go = page.locator("#btn-run"), sheet = page.locator("dialog.task-sheet");
    await expect(go).toBeVisible();
    await go.focus();
    await page.keyboard.press("Enter");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAccessibleName(w.sure);
    await expect(sheet).toContainText("Draft");
    await expect(sheet).toContainText("Dalan");
    await expect(sheet.locator("[data-project], select")).toHaveCount(0);  // it names the project and never picks one
    expect(await page.evaluate(() => !!document.activeElement?.closest("dialog.task-sheet"))).toBe(true);
    expect(await faults(page, "dialog.task-sheet")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(go).toBeFocused();
    expect(of(fake, "run")).toEqual([]);
    await go.click();
    await sheet.locator("#run-ok").evaluate(b => { (b as HTMLElement).click(); (b as HTMLElement).click(); });
    await expect(page.locator(".task-run")).toContainText(w.queued);
    const runs = of(fake, "run");
    expect(new Set(runs.map(b => b.press)).size).toBe(1);
    expect(runs[0]).toMatchObject({ task: id(1), rev: 3, project: "Dalan", confirm: true });
    expect(runs[0].press).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(await fits(page)).toBe(true);
    // out of the line again
    await page.locator("#btn-withdraw").click();
    await expect.poll(() => of(fake, "withdraw")).toEqual([{ task: id(1), run: "r" + "0".repeat(16) }]);
    await expect(go).toBeVisible();
  });

  test(`CON-580 CON-581 a rewrite takes the place of the text, and the own text comes back (${lang})`, async ({ page }) => {
    const one = task(1, "Draft"), fake = await open(page, [one], { lang, path: `#tasks/${id(1)}` });
    await expect(page.locator("#btn-rewrite")).toContainText(w.rewrite);
    await page.locator("#btn-rewrite").click();
    await expect.poll(() => of(fake, "rewrite")).toEqual([{ task: id(1), rev: 3 }]);
    await expect(page.locator("#btn-rewrite-cancel")).toBeVisible();
    await expect(page.locator("#btn-run")).toHaveAttribute("aria-disabled", "true");
    Object.assign(one, { rev: 5, rewriting: false, rewritten: true, can_run: { ok: true, why: "" }, prompt: { text: "A clear prompt.", at: 1764700100, use: true, covers: [one.entries[0].id], unread: [] } });
    const prompt = page.locator(".task-prompt");
    await expect(prompt).toContainText("A clear prompt.");  // by the page's own refresh
    await expect(page.locator(".task-entry", { hasText: "The words of Draft" })).toBeHidden();
    await expect(page.locator("#task-original")).toContainText(w.own);
    await page.locator("#task-original").click();
    await expect(page.getByText("The words of Draft").filter({ visible: true }).first()).toBeVisible();
    if (await page.locator("dialog[open]").count()) await page.keyboard.press("Escape");
    await expect(page.locator("#task-restore")).toContainText(w.restore);
    await page.locator("#task-restore").click();
    await expect.poll(() => of(fake, "prompt")).toEqual([{ task: id(1), rev: 5, use: false }]);
    await expect(page.locator(".task-entry", { hasText: "The words of Draft" })).toBeVisible();
    expect(of(fake, "run")).toEqual([]);
  });

  test(`CON-586 CON-590 CON-591 a done task is read-only, with its result and its chats, until the owner archives it (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(7, "Ready", DONE)], { lang, path: `#tasks/${id(7)}` });
    const card = page.locator('.task-run[data-state="done"]');
    await expect(card).toContainText(w.ended);
    await expect(card.locator(".task-result")).toContainText(RESULT.text);
    await expect(page.locator("#task-title")).toHaveJSProperty("readOnly", true);
    for (const gone of ["#task-composer", "#btn-rewrite", "#btn-run", "#btn-task-remove"]) await expect(page.locator(gone)).toBeHidden();
    await page.locator("#task-project").click({ force: true });
    await expect(page.locator("dialog.task-projects")).toHaveCount(0);
    expect(fake.posts).toEqual([]);
    await card.locator(`.task-go-thread[data-sid="${THREAD}"]`).click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(THREAD);
    await page.goto(`/console/#tasks/${id(7)}`);
    await card.locator(".task-go-main").click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(MAIN);
    await page.goto(`/console/#tasks/${id(7)}`);
    await page.locator("#btn-task-archive").click();
    await expect.poll(() => of(fake, "archive")).toEqual([{ task: id(7) }]);
    // only now it can go, and that asks first
    await page.goto(`/console/#tasks/${id(7)}`);
    await page.locator("#btn-task-remove").click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    expect(of(fake, "remove")).toEqual([]);
    await page.keyboard.press("Escape");
    expect(of(fake, "remove")).toEqual([]);
  });

  test(`CON-586 CON-587 a task at work is read-only and says what it waits for (${lang})`, async ({ page }) => {
    const asks = task(5, "Asks", { state: "question", ask: ASK, runs: [run("question", { ask: ASK })] });
    const works = task(4, "Works", { state: "running" }), fake = await open(page, [asks, works], { lang, path: `#tasks/${id(5)}` });
    await expect(page.locator(".task-run")).toContainText(w.asks);
    await expect(page.locator(".task-run")).toContainText("Which colour?");
    await expect(page.locator("#task-composer")).toBeHidden();
    await page.locator(".task-run .task-go-main").click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(MAIN);
    // a change is said once to a screen reader, and shown without a reload
    await page.goto(`/console/#tasks/${id(4)}`);
    await expect(page.locator("#task-live")).toHaveAttribute("role", "status");
    await expect(page.locator(".task-run")).toContainText(w.works);
    await page.evaluate(() => { const said: string[] = (window as any).said = []; new MutationObserver(() => { const x = document.querySelector("#task-live")!.textContent!.trim(); if (x) said.push(x); }).observe(document.querySelector("#task-live")!, { childList: true, characterData: true, subtree: true }); });
    Object.assign(works, { state: "failed", why: "interrupted", can_run: { ok: true, why: "" }, runs: [run("failed", { why: "interrupted" })] });
    await expect(page.locator("#btn-run")).toContainText(w.again);
    await expect(page.locator(".task-run")).toContainText(w.failed);
    await expect(page.locator(".task-check")).toHaveCount(0);
    await page.waitForTimeout(2500);  // two more refreshes
    const said: string[] = await page.evaluate("said");
    expect(said.length).toBe(1);
    expect(said[0]).toContain(w.failed);
    expect(fake.posts).toEqual([]);
  });

  for (const [width, theme] of [[320, "dark"], [390, "light"], [1280, "light"]] as const) test(`CON-595 the page of a task fits, has names and mirrors (${lang}, ${width})`, async ({ page }) => {
    const long = "A very long title of a task that does not fit on a small phone ".repeat(2).trim().slice(0, 120);
    await open(page, [task(1, long, { project: "EasyKala-Storefront-Checkout-And-Payments", entries: [{ id: "e" + "1".repeat(16), text: "x".repeat(300) + "\nلطفاً login را درست کن", voice: true, at: 1764700000, files: [] }] })], { lang, width, theme });
    // from the list with the keyboard
    await expect(row(page, 1).locator(".task-open")).toBeVisible();
    await row(page, 1).locator(".task-open").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#view-task")).toBeVisible();
    expect(await faults(page, "#view-task")).toEqual([]);
    expect(await fits(page)).toBe(true);
    const at = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const [clip, send, box] = [await at("#btn-task-attach"), await at("#btn-task-send"), await at("#task-composer")];
    expect(lang === "fa" ? clip.x > send.x : clip.x < send.x).toBe(true);
    expect(Math.abs(clip.y + clip.height / 2 - send.y - send.height / 2)).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeLessThanOrEqual(await page.evaluate(() => innerHeight) + 1);
    await expect(page.locator(".task-entry")).toBeVisible();
    await page.locator("#btn-run").focus();
    expect(await page.locator("#btn-run").evaluate(b => { const s = getComputedStyle(b); return s.outlineStyle !== "none" || s.boxShadow !== "none"; })).toBe(true);
  });

  test(`CON-576 CON-593 a note is changed in the box and removed after a question (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "Draft")], { lang, path: `#tasks/${id(1)}` }), box = page.locator("#task-input"), entry = "e" + "1".padStart(16, "0");
    const menu = page.locator('.msg-menu:not(.gallery-menu) [role="menuitem"]');
    await expect(box).toBeVisible();
    await box.fill("half a thought");
    await page.locator(".task-entry .task-foot button").click();
    await expect(menu).toHaveCount(3);
    await menu.first().click();
    await expect(box).toHaveValue("The words of Draft");
    await expect(page.locator("#task-editing")).toBeVisible();
    await box.fill("Better words");
    await sends(page);
    await expect(page.locator(".task-entry .task-text")).toHaveText("Better words");
    expect(of(fake, "entry/edit")).toEqual([{ task: id(1), rev: 3, entry, text: "Better words", files: [] }]);
    await expect(box).toHaveValue("half a thought");  // what was in the box before is back
    await expect(page.locator("#task-editing")).toBeHidden();
    await page.locator(".task-entry .task-foot button").click();
    await menu.last().click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    expect(of(fake, "entry/remove")).toEqual([]);
    await page.locator("dialog[open] .button.danger").click();
    await expect.poll(() => of(fake, "entry/remove")).toEqual([{ task: id(1), rev: 4, entry }]);
    await expect(page.locator(".task-entry")).toHaveCount(0);
  });

  test(`CON-580 CON-581 the ready prompt is edited, and names a file the AI did not read (${lang})`, async ({ page }) => {
    const file = { id: "f".repeat(16), n: 2, name: "plan.pdf", size: 9, kind: "file", mime: "application/pdf", link: "api/file?id=" + "f".repeat(16) }, one = task(1, "Draft", { rewritten: true });
    one.entries[0].files = [file];
    one.entries.push({ ...one.entries[0], id: "e" + "9".repeat(16), text: "One more thing", files: [] });
    one.prompt = { text: "Follow [[file:2]].", at: 1764700100, use: true, covers: one.entries.map(e => e.id), unread: [2] } as any;
    const fake = await open(page, [one], { lang, width: 320, path: `#tasks/${id(1)}` }), prompt = page.locator(".task-prompt");
    await expect(prompt.locator(".att-ref")).toContainText(lang === "fa" ? "پیوست ۲" : "File 2");
    await expect(prompt).not.toContainText("[[file");
    await expect(prompt.locator(".tp-unread")).toContainText(lang === "fa" ? "۲" : "2");
    await expect(prompt.locator(".task-att.file")).toContainText("plan.pdf");
    const notes = page.locator(".task-swap > span");  // the count of the notes is one whole line between its two buttons
    await expect(notes).toContainText(lang === "fa" ? "۲" : "2");
    expect(await notes.evaluate(n => n.scrollWidth <= n.clientWidth && n.getBoundingClientRect().height < 24)).toBe(true);
    expect(await faults(page, "#view-task")).toEqual([]);
    await page.locator("#task-prompt-edit").click();
    const text = page.locator("#task-prompt-text");
    await expect(text).toBeFocused();
    await expect(text).toHaveValue("Follow [[file:2]].");
    await text.fill("Follow [[file:2]] step by step.");
    await page.waitForTimeout(1500);  // a refresh of the page does not take the words
    await expect(text).toHaveValue("Follow [[file:2]] step by step.");
    await page.locator("#task-prompt-save").click();
    await expect.poll(() => of(fake, "prompt")).toEqual([{ task: id(1), rev: 3, text: "Follow [[file:2]] step by step." }]);
    await expect(prompt).toContainText("step by step.");
  });

  test(`CON-576 CON-583 a change from another device and a lost answer lose nothing (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "Draft")], { lang, path: `#tasks/${id(1)}` }), title = page.locator("#task-title"), sheet = page.locator("dialog.task-sheet");
    await expect(title).toHaveValue("Draft");
    fake.refuse = "changed";
    await title.fill("A better title");
    await title.press("Enter");
    await expect.poll(() => of(fake, "edit").map(b => b.rev)).toEqual([3, 4]);  // once more, on top of the new one
    await expect(title).toHaveValue("A better title");
    // the line drops on Run: the sheet stays, says so, and the same press goes again
    await page.locator("#btn-run").click();
    fake.fail = 9;
    await sheet.locator("#run-ok").click();
    await expect(sheet.locator('[role="alert"]')).toBeVisible({ timeout: 30_000 });
    fake.fail = 0;
    await sheet.locator("#run-ok").click();
    await expect(sheet).toHaveCount(0);
    expect(new Set(of(fake, "run").map(b => b.press)).size).toBe(1);
    expect(fake.tasks[0].state).toBe("queued");
  });

  test(`CON-585 CON-590 the project's chat says a message came from a task, and Back goes to the task (${lang})`, async ({ page }) => {
    await page.route("**/console/api/history?*", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", at: 1764700010, from: "console", text: `[Console task] ${id(4)} r${"0".repeat(16)} Works\nThe words of Works` }] } }));
    await open(page, [task(4, "Works", { state: "running" })], { lang, path: `#tasks/${id(4)}` });
    await page.locator(".task-run .task-go-main").click();
    const said = page.locator("#messages .msg.user");
    await expect(said).toContainText("The words of Works");
    await expect(said).not.toContainText("[Console task]");
    await expect(said.locator(".from-tasks")).toContainText("Works");
    await page.locator("#btn-list").click();
    await expect(page).toHaveURL(new RegExp(`#tasks/${id(4)}$`));
    await page.locator(".task-run .task-go-main").click();
    await said.locator(".from-tasks").click();
    await expect(page).toHaveURL(new RegExp(`#tasks/${id(4)}$`));
  });

  test(`CON-154 CON-595 a phone on its side keeps the places, the steps and the box on the screen (${lang})`, async ({ page }) => {
    await open(page, [task(1, "Draft")], { lang, path: `#tasks/${id(1)}` });
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(page.locator("#btn-run")).toBeVisible();
    const outside = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("nav.tabs > button, #btn-run, #btn-rewrite, #task-composer, #task-content")].filter(el => {
      const r = el.getBoundingClientRect(); return r.height < 31 || r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1; }).map(el => el.id || el.dataset.view));
    expect(outside).toEqual([]);
    expect(await fits(page)).toBe(true);
  });

  // As CON-49 for the chat: the browser cannot open a real keyboard here, so the test gives the height it leaves.
  test(`CON-593 CON-595 a long text with a photo stays above the phone keyboard (${lang})`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "only a phone has this keyboard");
    await open(page, [task(1, "Draft")], { lang, width: 320, path: `#tasks/${id(1)}` });
    await expect(page.locator("#btn-run")).toBeVisible();
    await page.locator("#task-file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator("#task-attach .tile:not(.busy)")).toBeVisible();
    const box = page.locator("#task-input"), seen = 420;
    await box.focus();
    await box.fill("a long line of a long task\n".repeat(40));
    await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), seen);
    await expect(page.locator("nav.tabs")).toBeHidden();
    for (const part of ["#task-input", "#btn-task-send", "#btn-task-attach"]) {
      await expect.poll(async () => { const b = (await page.locator(part).boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(seen + 1);
      expect((await page.locator(part).boundingBox())!.y).toBeGreaterThanOrEqual(0);
    }
    expect(await fits(page)).toBe(true);
    await box.blur();
    await page.evaluate(() => (window as any).fitKeyboard());
    await expect(page.locator("nav.tabs")).toBeVisible();
    await expect(box).toHaveValue(/a long task/);
  });

  test(`CON-592 the gallery shows the tasks' parts (${lang})`, async ({ page }) => {
    await open(page, [], { lang, width: 320, path: "#gallery" });
    await expect(page.locator("#gallery-tasks .task-item")).toHaveCount(6);
    await expect(page.locator("#gallery-tasks .task-prompt")).toBeVisible();
    await expect(page.locator("#gallery-tasks .task-run")).toHaveCount(4);
    expect(await fits(page)).toBe(true);
  });
}
