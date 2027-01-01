// Rules: CON-154, CON-574, CON-575, CON-576, CON-578, CON-580, CON-581, CON-582, CON-583, CON-585, CON-586, CON-587, CON-590, CON-591, CON-592, CON-593, CON-595, CON-596, CON-597, CON-598
// c29, c30, c35: the owner's tasks on the page, as a person uses them. The names of the parts and the calls are the contract in
// openspec/changes/c35-task-composer/design.md. The console here is a fake one: it keeps the tasks in this test, looks at `rev`
// like the real one, and notes every call. Both languages.
import { expect, test, type Page } from "@playwright/test";
import { projects } from "./session-fixture";

type Lang = "en" | "fa";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", THREAD = "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee";
const id = (n: number) => "w" + String(n).padStart(16, "0");
const W = {
  en: { tasks: "Tasks", isNew: "New task", todo: "To do", doing: "In progress", done: "Done", asks: "Has a question", works: "Running", queued: "Queued", failed: "Did not finish", ended: "Done", add: "Add", title: "Title", text: "Description", need: "Write a title first",
    saved: "Saved", unsaved: "Not saved yet", rewrite: "Rewrite with AI", undo: "Undo", run: "Run in", again: "Run again", sure: "Run this task?", link: "Link a project first", none: "Keep your next tasks here" },
  fa: { tasks: "کارها", isNew: "کار جدید", todo: "پیش‌رو", doing: "در حال انجام", done: "تمام‌شده", asks: "سؤال دارد", works: "در حال اجرا", queued: "در صف", failed: "ناتمام ماند", ended: "تمام شد", add: "افزودن", title: "عنوان", text: "توضیح", need: "اول عنوان را بنویسید",
    saved: "ذخیره شد", unsaved: "هنوز ذخیره نشده", rewrite: "بازنویسی با هوش مصنوعی", undo: "برگرداندن متن", run: "اجرا در", again: "اجرای دوباره", sure: "این کار اجرا شود؟", link: "اول یک پروژه وصل کنید", none: "کارهای بعدی را اینجا نگه دارید" },
};

const run = (state: string, more: object = {}) => ({ id: "r" + "0".repeat(16), state, project: "Dalan", sid: MAIN, at: 1764700000, started: 1764700010, ended: 0, why: "", ask: null, result: null, threads: [], ...more });
const AT_WORK = ["queued", "running", "question"];
/** Why a task cannot run, as the console says it. */
const canRun = (t: any) => { const why = AT_WORK.includes(t.state) ? "locked" : t.archived ? "archived" : t.rewriting ? "rewriting" : t.project ? "" : "no_project"; return { ok: !why, why }; };
/** A task as `GET /api/task` gives it. */
function task(n: number, title: string, more: any = {}) {
  const state = more.state ?? "open", t = { id: id(n), rev: 3, title, project: "Dalan", status: AT_WORK.includes(state) ? "doing" : state === "done" ? "done" : "todo", state, why: "", wait: null, ask: null, created: 1764700000 + n, updated: 1764700000 + n,
    archived: false, rewriting: false, rewrite_error: "", text: `The words of ${title}`, files: [] as any[], previous: false, runs: state === "open" ? [] : [run(state)], ...more };
  return { ...t, can_run: canRun(t) };
}
const file = (n: number, name: string) => ({ id: String(n).padStart(16, "a"), n, name, size: PNG.length, kind: name.endsWith(".png") ? "image" : "file", mime: name.endsWith(".png") ? "image/png" : "text/plain", link: "api/file?id=" + String(n).padStart(16, "a") });
const RESULT = { text: "The login works and has a test.", at: 1764700600, seconds: 590, prs: [{ url: "https://github.com/o/r/pull/12", state: "merged" }] };
const DONE = { state: "done", runs: [run("done", { ended: 1764700600, result: RESULT, threads: [{ id: "t1", title: "Fix login", sid: THREAD, state: "done" }] })] };
const ASK = { text: "Which colour?", where: "main", sid: MAIN, title: "" };
const ALL = () => [
  task(1, "Plain", { project: null }), task(2, "Doing", { status: "doing" }), task(3, "Waits", { state: "queued", wait: { why: "tasks", ahead: 1 } }), task(4, "Works", { state: "running", files: [file(1, "a.png"), file(2, "b.txt")] }),
  task(5, "Asks", { state: "question", ask: ASK }), task(6, "Broke", { state: "failed", why: "interrupted" }), task(7, "Ready", DONE), task(8, "Old one", { status: "done", archived: true }), task(9, "Ticked", { status: "done" }),
];

type Fake = { tasks: any[]; posts: [string, any][]; fail: number; loseAddReply?: boolean; refuse?: string };
/** The page with these tasks. Every POST is noted in `posts`; while `fail` is over 0 a POST is lost (the line drops). */
async function open(page: Page, tasks: any[], { lang = "en" as Lang, width = 390, theme = "light", path = "#tasks", mic = false, draft = null as [string, object] | null } = {}) {
  const fake: Fake = { tasks, posts: [], fail: 0 };
  await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
  await page.addInitScript(([l, mode, kept]) => {
    localStorage.setItem("dalan.lang", l as string); localStorage.setItem("dalan.theme", mode as string);
    if (kept && !sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("ac.task.draft." + (kept as any)[0], JSON.stringify((kept as any)[1])); }
  }, [lang, theme, draft] as const);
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
    if (!what) return route.fulfill({ json: { refresh: 1, max: 500, tasks: fake.tasks.map(({ text, files, previous, runs, ...t }) => ({ ...t, file_count: files.length, search: (t.title + "\n" + text).toLowerCase() })) } });
    const body = route.request().postDataJSON();
    fake.posts.push([what, body]);
    if (fake.fail > 0) { fake.fail--; return route.abort("failed"); }
    const now = fake.tasks.find(x => x.id === body.task), code = fake.refuse ?? (now && body.rev !== undefined && body.rev !== now.rev ? "changed" : "");
    fake.refuse = undefined;
    if (code) return route.fulfill({ status: 409, json: { error: code, code, task: now } });
    const json = answer(fake, what, body);
    if (what === "add" && fake.loseAddReply) { fake.loseAddReply = false; return route.abort("failed"); }
    return route.fulfill({ json });
  });
  await page.goto("/console/" + path);
  return fake;
}
/** What the real console does with a call, as far as the page can see it. */
function answer(fake: Fake, what: string, body: any) {
  let t = fake.tasks.find(x => x.id === body.task || (body.new && x.made === body.new));
  // the console keeps a description of blanks as none, and a title as one line without control characters
  if (body.text !== undefined && !body.text.trim()) body = { ...body, text: "" };
  if (body.title !== undefined) body = { ...body, title: body.title.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim() };
  const files = (ids: string[], old: any[] = []) => ids.map((f, i) => old.find(x => x.id === f) ?? { ...file(old.length + i + 1, `file${old.length + i + 1}.png`), id: f });
  if (what === "add" && !t) fake.tasks.push(t = { ...task(90 + fake.tasks.length, body.title, { project: body.project || null, status: body.status ?? "todo", text: body.text, files: files(body.files) }), made: body.new });
  if (what === "edit") {
    if (body.text !== undefined && body.text !== t.text) { t.text = body.text; t.can_undo = false; }
    if (body.files) t.files = files(body.files, t.files);
    Object.assign(t, body.title !== undefined && { title: body.title }, body.project !== undefined && { project: body.project || null }, body.status && { status: body.status, state: "open" }, body.status && { archived: false });
  }
  if (what === "undo") { [t.text, t.other] = [t.other, t.text]; t.can_undo = false; }
  if (what === "rewrite") t.rewriting = true;
  if (what === "rewrite/cancel") t.rewriting = false;
  if (what === "run") Object.assign(t, { state: "queued", wait: { why: "main_busy", ahead: 0 }, runs: [run("queued")] });
  if (what === "withdraw") Object.assign(t, { state: "open", wait: null });
  if (what === "archive") t.archived = true;
  if (what === "remove") { fake.tasks = fake.tasks.filter(x => x !== t); return { ok: true }; }
  t.rev++; t.can_run = canRun(t);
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

const row = (page: Page, n: number | string) => page.locator(`#tasks .task-item[data-task="${typeof n === "number" ? id(n) : n}"]`);
const check = (page: Page, n: number | string) => row(page, n).locator(".task-check");
const status = (page: Page) => page.locator("#task-status");
const inputOf = (page: Page) => page.locator("form.composer:visible textarea");
const submit = (page: Page) => page.locator("#btn-task-add").click();
const more = (page: Page) => page.locator("#btn-task-more").click();
async function edit(page: Page, field: "title" | "text", words: string) {
  await page.locator("#task-" + field).click();
  await inputOf(page).fill(words);
  await submit(page);
}
const shown = (page: Page) => page.locator("#tasks .task-item").evaluateAll(xs => xs.map(x => (x as HTMLElement).dataset.task));
const of = (fake: Fake, what: string) => fake.posts.filter(([name]) => name === what).map(([, body]) => body);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** The controls of a part that have no name, or a field that makes a phone zoom. */
const faults = (page: Page, part: string) => page.locator(part).evaluate(root => [...root.querySelectorAll<HTMLElement>("button, input:not([type=file]), textarea, select, a")]
  .filter(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden").flatMap(el => {
    const name = el.getAttribute("aria-label") || el.title || el.textContent?.trim() || (el as HTMLInputElement).labels?.[0]?.textContent || "", r = el.getBoundingClientRect(), who = "#" + el.id + "." + el.className;
    return [!name.trim() && who + ": no name", innerWidth < 760 && el.matches("input, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16 && who + ": small text", el.matches("button") && r.height < 31 && who + ": low", (r.left < -1 || r.right > innerWidth + 1) && who + ": outside"].filter(Boolean);
  }));

for (const lang of ["en", "fa"] as const) {
  const w = W[lang];

  // The owner's own words: add a task, tick it, open it, change its status, go back, load the page again.
  for (const width of [390, 1280]) test(`CON-575 CON-592 CON-593 CON-596 a person keeps a todo list (${lang}, ${width})`, async ({ page }) => {
    const fake = await open(page, [], { lang, width }), phone = width === 390, title = page.locator("#task-title"), text = page.locator("#task-text");
    const back = async () => { if (phone) await page.locator("#btn-task-back").click(); await expect(page.locator("#view-tasks")).toBeVisible(); };
    const input = inputOf(page);
    await input.fill("Buy milk");
    await submit(page);
    await expect(page.locator("#tasks .task-item")).toHaveCount(1);
    expect(of(fake, "add")).toMatchObject([{ title: "Buy milk", text: "", files: [] }]);
    await expect(input).toHaveValue("");
    await input.fill("Fix the login");
    await submit(page);
    await expect(page.locator("#tasks .task-item")).toHaveCount(2);
    const [login, milk] = [fake.tasks[1].id, fake.tasks[0].id];
    expect(await shown(page)).toEqual([login, milk]);  // the newest is first
    await expect(page.locator("#tasks").getByText("Fix the login", { exact: true })).toHaveCount(1);
    await expect(row(page, login)).not.toContainText("It fails on a phone");
    // the circle ticks and stays in the list
    if (phone) await expect(page.locator("#view-task")).toBeHidden();
    const url = page.url();
    await expect(check(page, milk)).toHaveRole("checkbox");
    await expect(check(page, milk)).toHaveAccessibleName(/Buy milk/);
    await check(page, milk).click();
    await expect(check(page, milk)).toHaveAttribute("aria-checked", "true");
    await expect.poll(() => fake.tasks[0].status).toBe("done");
    expect(page.url()).toBe(url);
    await expect(page.locator("#view-tasks")).toBeVisible();
    if (phone) await expect(page.locator("#view-task")).toBeHidden();
    await check(page, milk).click();
    await expect(check(page, milk)).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => fake.tasks[0].status).toBe("todo");
    // open one: the title once, the description, and each status
    await row(page, login).locator(".task-open").click();
    await expect(page).toHaveURL(new RegExp(`#tasks/${login}$`));
    await expect(title).toHaveText("Fix the login");
    await expect(page.locator("#view-task").getByText("Fix the login", { exact: true })).toHaveCount(1);
    await edit(page, "text", "It fails on a phone.\nAdd a test.");
    await expect(text).toContainText("It fails on a phone. Add a test.");
    await expect(status(page)).toHaveValue("todo");
    await expect(status(page).locator("option").first()).toHaveText(w.todo);
    for (const [name, ticked] of [["doing", "false"], ["done", "true"], ["todo", "false"], ["done", "true"], ["doing", "false"]]) {
      await status(page).selectOption(name);
      await expect(status(page)).toHaveValue(name);
      await expect.poll(() => fake.tasks[1].status).toBe(name);
      await back();
      await expect(check(page, login)).toHaveAttribute("aria-checked", ticked);
      if (phone) await row(page, login).locator(".task-open").click();
      await expect(status(page)).toHaveValue(name);
    }
    // a done task can be edited
    await status(page).selectOption("done");
    await expect.poll(() => fake.tasks[1].status).toBe("done");
    await edit(page, "text", "It fails on a phone.");
    await expect.poll(() => [fake.tasks[1].status, fake.tasks[1].text]).toEqual(["done", "It fails on a phone."]);
    await page.reload();
    await expect(title).toHaveText("Fix the login");
    await expect(text).toContainText("It fails on a phone.");
    await expect(status(page)).toHaveValue("done");
    await back();
    await expect.poll(() => shown(page)).toEqual([milk, login]);  // the done one is last now
    await expect(check(page, login)).toHaveAttribute("aria-checked", "true");
    await expect(row(page, milk).locator(".task-open")).toHaveText("Buy milk");
    expect(fake.posts.filter(([what]) => !["add", "edit"].includes(what))).toEqual([]);
    expect(await fits(page)).toBe(true);
  });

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

  for (const [width, theme] of [[320, "light"], [1280, "dark"]] as const) test(`CON-592 CON-595 the list is a todo list (${lang}, ${width})`, async ({ page }) => {
    const fake = await open(page, ALL(), { lang, width, theme });
    const order = [6, 5, 4, 3, 2, 1, 9, 7].map(id);
    await expect.poll(() => shown(page)).toEqual(order);
    await expect(page.locator('#tasks .task-group[data-group="done"] .task-item')).toHaveCount(2);
    for (const [n, word] of [[3, w.queued], [4, w.works], [5, w.asks], [6, w.failed]] as [number, string][]) {
      await expect(row(page, n).locator(".task-state")).toContainText(word);
      await expect(row(page, n).locator(".task-state svg")).toBeVisible();
    }
    const looks = await Promise.all([3, 4, 5, 6].map(n => row(page, n).locator(".task-state svg").innerHTML()));
    expect(new Set(looks).size).toBe(4);  // not only a colour
    await expect(row(page, 1).locator(".task-state")).toHaveCount(0);
    await expect(row(page, 1).locator(".task-open")).toHaveText("Plain");
    await expect(row(page, 2).locator("select option:checked")).toHaveText(w.doing);
    await expect(row(page, 4)).toContainText("Dalan");
    await expect(row(page, 4)).toContainText(lang === "fa" ? "۲" : "2");  // its files
    const ticks = await page.locator("#tasks .task-check").evaluateAll(xs => xs.map(x => { const r = x.getBoundingClientRect(); return [x.getAttribute("aria-checked"), Math.min(r.width, r.height) >= 40]; }));
    expect(ticks).toEqual(order.map((_, i) => [String(i > 5), true]));
    expect(await row(page, 9).locator(".sess-title").evaluate(x => getComputedStyle(x).color)).not.toBe(await row(page, 1).locator(".sess-title").evaluate(x => getComputedStyle(x).color));
    // a task at work cannot be ticked, and says why
    await expect(check(page, 4)).toHaveAttribute("aria-disabled", "true");
    await check(page, 4).click({ force: true });
    await expect(page.locator(".toast")).toBeVisible();
    expect(fake.posts).toEqual([]);
    expect(await faults(page, "#view-tasks")).toEqual([]);
    expect(await fits(page)).toBe(true);
    expect(await page.locator("#task-filters .button-label").evaluateAll(xs => xs.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent))).toEqual([]);
    // filters and search
    const filter = (name: string) => page.locator(`#task-filters .segment[data-filter="${name}"]`);
    for (const [name, want] of [["todo", [6, 1]], ["doing", [5, 4, 3, 2]], ["done", [9, 7]], ["archived", [8]]] as [string, number[]][]) {
      await filter(name).click();
      await expect(filter(name)).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => shown(page)).toEqual(want.map(id));
    }
    await filter("all").click();
    await page.locator("#btn-task-search").click();
    await page.locator("#task-search").fill("WORDS of broke");
    await expect.poll(() => shown(page)).toEqual([id(6)]);
  });

  test(`CON-592 CON-596 a tick is at once, keeps its place, and goes back when it is refused (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One"), task(2, "Two"), task(3, "Three")], { lang });
    await expect(page.locator('#task-filters [data-filter="archived"]')).toHaveCount(0);  // nothing is archived
    await check(page, 3).focus();
    await page.keyboard.press("Space");
    await expect(check(page, 3)).toHaveAttribute("aria-checked", "true");
    await expect(check(page, 3)).toBeFocused();
    expect(await shown(page)).toEqual([3, 2, 1].map(id));  // where the finger is, no other task comes
    await page.waitForTimeout(1500);  // a reading of the list
    expect(await shown(page)).toEqual([3, 2, 1].map(id));
    await expect(page).toHaveURL(/#tasks$/);
    // another device was first: once more on top of it
    fake.tasks[1].rev++;
    await check(page, 2).click();
    await expect.poll(() => fake.tasks[1].status).toBe("done");
    // no answer: the circle goes back
    fake.fail = 9;
    await check(page, 1).click();
    await expect(page.locator(".toast")).toBeVisible();
    await expect(check(page, 1)).toHaveAttribute("aria-checked", "false");
    expect(fake.tasks[0].status).toBe("todo");
  });

  test(`CON-592 an empty list says what a task is (${lang})`, async ({ page }) => {
    await open(page, [], { lang, width: 320 });
    await expect(page.locator("#view-tasks .tasks-none")).toContainText(w.none);
    await expect(inputOf(page)).toBeVisible();
    await expect(page.locator("#btn-task-add")).toBeDisabled();
    for (const gone of ["#btn-run", "#btn-rewrite", "#btn-task-remove"]) await expect(page.locator(gone)).toBeHidden();
  });

  test(`CON-575 CON-576 CON-593 a new task needs a title, keeps its words, and is added once (${lang})`, async ({ page }) => {
    const fake = await open(page, [], { lang }), title = inputOf(page), add = page.locator("#btn-task-add");
    await title.fill("  ");
    await expect(add).toBeDisabled();
    expect(fake.posts).toEqual([]);
    await title.fill("Fix the login");
    await page.locator("#task-file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator("#task-attach .tile img")).toBeVisible();
    await expect(page.locator("#task-attach .tile .pct")).toHaveCount(0);
    await page.reload();
    await expect(title).toHaveValue("Fix the login");
    await expect(page.locator("#task-attach .tile")).toHaveCount(1);
    fake.fail = 1;
    await add.click();
    await expect.poll(() => of(fake, "add").length).toBe(1);
    await expect(title).toHaveValue("Fix the login");
    await add.click();
    await expect(page.locator("#tasks .task-item")).toHaveCount(1);
    const sent = of(fake, "add");
    expect(new Set(sent.map(b => b.new)).size).toBe(1);
    expect([sent[1].title, sent[1].text, sent[1].files.length]).toEqual(["Fix the login", "", 1]);
    await expect(title).toHaveValue("");
    await expect(page.locator("#task-attach .tile")).toHaveCount(0);
  });

  test(`CON-598 offline edits survive navigation and reload without changing another task (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One"), task(2, "Two")], { lang, path: `#tasks/${id(1)}` });
    const text = page.locator("#task-text"), title = page.locator("#task-title"), input = inputOf(page);
    fake.fail = 1000;
    await edit(page, "text", "half a thought");
    await expect.poll(() => of(fake, "edit").length).toBeGreaterThan(0);
    await page.reload();
    await expect(input).toHaveValue("half a thought");
    expect(fake.tasks[0].text).toBe("The words of One");
    await page.goto(`/console/#tasks/${id(2)}`);
    await expect(text).toContainText("The words of Two");
    await expect(input).toHaveValue("");
    await page.goto(`/console/#tasks/${id(1)}`);
    await expect(input).toHaveValue("half a thought");
    fake.fail = 0;
    await submit(page);
    await expect.poll(() => fake.tasks[0].text).toBe("half a thought");
    await edit(page, "text", "the whole thought");
    await expect(text).toContainText("the whole thought");
    await edit(page, "title", "One more");
    await expect(title).toHaveText("One more");
    await page.reload();
    await expect(text).toContainText("the whole thought");
    await expect(title).toHaveText("One more");
    await title.click();
    await input.fill("  ");
    await expect(page.locator("#btn-task-add")).toBeDisabled();
    await page.locator("#btn-task-cancel").click();
    await expect(title).toHaveText("One more");
    expect(fake.tasks[0].title).toBe("One more");
    await edit(page, "text", "");
    await expect.poll(() => fake.tasks[0].text).toBe("");
  });

  test(`CON-575 CON-598 words the console tidies are saved once, and never ask about another device (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One")], { lang, path: `#tasks/${id(1)}` });
    await edit(page, "text", "\n");
    await expect.poll(() => fake.tasks[0].text).toBe("");
    await expect(page.locator("#task-conflict")).toBeHidden();
    await edit(page, "title", "A pasted\ttitle");
    await expect.poll(() => fake.tasks[0].title).toBe("A pasted title");
    const sent = of(fake, "edit").length;
    await page.waitForTimeout(2500);  // two more reads of the list
    expect(of(fake, "edit").length).toBe(sent);
  });

  test(`CON-579 CON-598 a description that another device changed is never overwritten (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One")], { lang, path: `#tasks/${id(1)}` });
    const text = page.locator("#task-text"), ask = page.locator("#task-conflict");
    const other = (words: string) => Object.assign(fake.tasks[0], { text: words, rev: fake.tasks[0].rev + 1, updated: fake.tasks[0].updated + 1 });
    await expect(text).toContainText("The words of One");
    other("from the computer");
    await expect(text).toContainText("from the computer");
    await text.click();
    await inputOf(page).fill("from the phone");
    other("again from the computer");
    await submit(page);
    await expect(ask).toBeVisible();
    await expect(ask).toContainText("again from the computer");
    await expect(inputOf(page)).toHaveValue("from the phone");
    await page.waitForTimeout(1500);
    expect(fake.tasks[0].text).toBe("again from the computer");
    expect(await faults(page, "#view-task")).toEqual([]);
    await page.locator("#task-mine").click();
    await expect.poll(() => fake.tasks[0].text).toBe("from the phone");
    await expect(ask).toBeHidden();
    await text.click();
    await inputOf(page).fill("mine");
    other("theirs");
    await submit(page);
    await page.locator("#task-other").click();
    await expect(text).toContainText("theirs");
    await expect(ask).toBeHidden();
    expect(fake.tasks[0].text).toBe("theirs");
    fake.tasks[0].rev++;
    await edit(page, "title", "A better title");
    await expect.poll(() => fake.tasks[0].title).toBe("A better title");
    expect(fake.tasks[0].text).toBe("theirs");
  });

  test(`CON-597 CON-598 a long older task and an unsent note of the older page open with all their words (${lang})`, async ({ page }) => {
    const words = Array.from({ length: 60 }, (_, i) => `note ${i}`).join("\n\n");
    const fake = await open(page, [task(1, "Old", { text: words, files: [file(1, "a.png"), file(4, "plan.txt")] })], { lang, path: `#tasks/${id(1)}`, draft: [id(1), { text: "one more note", files: [], entry: "e" + "1".repeat(16) }] });
    const text = page.locator("#task-text");
    await expect(text).toContainText(words + "\n\none more note");
    await expect.poll(() => fake.tasks[0].text).toBe(words + "\n\none more note");
    expect(await text.evaluate(x => x.scrollHeight - x.clientHeight)).toBeLessThanOrEqual(2);  // it grows; the page scrolls, not the field
    await expect(page.locator("#task-files .task-file")).toHaveCount(2);
    await expect(page.locator("#task-files")).toContainText("plan.txt");
    await expect(page.locator(".task-entry")).toHaveCount(0);
  });

  test(`CON-577 CON-593 files join a task and go after a question (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One", { files: [file(1, "plan.txt")] })], { lang, path: `#tasks/${id(1)}` });
    const files = page.locator("#task-files .task-file");
    await expect(files).toHaveCount(1);
    await page.locator("#task-file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
    await expect(files).toHaveCount(2);
    await expect(page.locator("#task-attach .tile")).toHaveCount(0);
    expect(of(fake, "edit").at(-1).files).toEqual([file(1, "").id, "f".repeat(15) + "1"]);
    await page.getByText("plan.txt", { exact: true }).click();
    await page.locator("dialog[open] .task-file-drop").click();
    const ask = page.locator("dialog[open]");
    await expect(ask).toContainText("plan.txt");
    expect(fake.tasks[0].files.length).toBe(2);
    await ask.locator(".button.danger").click();
    await expect(files).toHaveCount(1);
    expect(fake.tasks[0].files.map((f: any) => f.id)).toEqual(["f".repeat(15) + "1"]);
  });

  test(`CON-593 dictated words appear live in the description (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "One", { text: "" })], { lang, path: `#tasks/${id(1)}`, mic: true });
    const mic = page.locator("#btn-task-mic"), box = inputOf(page);
    await page.locator("#task-text").click();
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
    expect(fake.posts).toEqual([]);
    await submit(page);
    await expect.poll(() => fake.tasks[0].text).toBe("hello سلام دنیا");
    expect(new Set(fake.posts.map(([what]) => what))).toEqual(new Set(["edit"]));  // spoken starts nothing
  });

  test(`CON-578 CON-582 without a project Run is off and says why; linking one turns it on (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(2, "Loose", { project: null })], { lang, path: `#tasks/${id(2)}` });
    await more(page);
    const go = page.locator("#btn-run");
    await expect(go).toHaveAttribute("aria-disabled", "true");
    await expect(go).toHaveAccessibleDescription(w.link);
    await expect(page.locator("#task-why")).toHaveText(w.link);
    await go.click({ force: true });  // Playwright itself waits for an aria-disabled button
    await expect(page.locator("dialog.task-sheet")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.locator("#task-project").click();
    const picker = page.locator("dialog.task-projects");
    await expect(picker.locator("[data-project]")).toHaveCount(projects.length + 1);  // and "no project"
    await picker.locator('[data-project="Dalan"]').click();
    await expect.poll(() => of(fake, "edit")).toEqual([{ task: id(2), rev: 3, project: "Dalan" }]);
    await more(page);
    await expect(go).not.toHaveAttribute("aria-disabled", "true");
    await expect(go).toContainText(w.run);
    await expect(go).toContainText("Dalan");
    expect(of(fake, "run")).toEqual([]);  // linking never runs
  });

  for (const width of [320, 1280]) test(`CON-582 CON-583 CON-595 Run asks first, with the keyboard too, and one yes is one run (${lang}, ${width})`, async ({ page }) => {
    const fake = await open(page, [task(1, "Draft")], { lang, width, path: `#tasks/${id(1)}` });
    await more(page);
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
    await expect(page.locator("#btn-task-more")).toBeFocused();
    await more(page);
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
    await expect(page.locator(".task-run")).toHaveCount(0);
    await more(page);
    await expect(go).toBeVisible();
  });

  test(`CON-580 CON-581 a rewrite changes the description, and the text before it comes back (${lang})`, async ({ page }) => {
    const one: any = task(1, "Draft"), fake = await open(page, [one], { lang, path: `#tasks/${id(1)}` }), text = page.locator("#task-text");
    const rewrite = page.locator("#btn-rewrite"), ask = page.locator("dialog[open]");
    await expect(rewrite).toHaveAccessibleName(w.rewrite);
    await expect(page.locator("#btn-undo")).toBeHidden();
    await edit(page, "text", "my own words");
    await expect(text).toContainText("my own words");
    await rewrite.click();
    await expect(ask).toBeVisible();
    await page.keyboard.press("Escape");
    expect(of(fake, "rewrite")).toEqual([]);
    await rewrite.click();
    await ask.locator(".primary").click();
    await expect.poll(() => of(fake, "rewrite").length).toBe(1);
    expect(one.text).toBe("my own words");
    await expect(page.locator("#btn-rewrite-cancel")).toBeVisible();
    await expect(text).toBeDisabled();
    await expect(status(page)).toBeDisabled();
    Object.assign(one, { rev: one.rev + 1, updated: one.updated + 1, rewriting: false, text: "A clear text.", other: "my own words", previous: true, can_undo: true });
    one.can_run = canRun(one);
    await expect(text).toContainText("A clear text.");
    await expect(page.locator("#task-title")).toHaveText("Draft");
    await expect(rewrite).toHaveAccessibleName(w.undo);
    await rewrite.click();
    await expect(text).toContainText("my own words");
    await expect(rewrite).toHaveAccessibleName(w.rewrite);
    expect(of(fake, "run")).toEqual([]);
    await rewrite.click();
    await ask.locator(".primary").click();
    await page.locator("#btn-rewrite-cancel").click();
    await expect(text).toBeEnabled();
    await expect(text).toContainText("my own words");
  });

  test(`CON-586 CON-590 CON-591 a done task shows its result and stays the owner's to change (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(7, "Ready", DONE)], { lang, path: `#tasks/${id(7)}` });
    const card = page.locator('.task-run[data-state="done"]');
    await expect(card).toContainText(w.ended);
    await expect(card.locator(".task-result")).toContainText(RESULT.text);
    await expect(status(page)).toHaveValue("done");
    await expect(page.locator("#task-title")).toBeEnabled();
    await card.locator(`.task-go-thread[data-sid="${THREAD}"]`).click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(THREAD);
    await page.goto(`/console/#tasks/${id(7)}`);
    await card.locator(".task-go-main").click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(MAIN);
    await page.goto(`/console/#tasks/${id(7)}`);
    await status(page).selectOption("todo");  // back from Done
    await expect.poll(() => fake.tasks[0].status).toBe("todo");
    await expect(card.locator(".task-result")).toContainText(RESULT.text);  // what was done is still there
    await status(page).selectOption("archive");
    await expect.poll(() => of(fake, "archive")).toMatchObject([{ task: id(7), rev: 4 }]);
    // deleting asks first
    await page.goto(`/console/#tasks/${id(7)}`);
    await more(page);
    await page.locator("#btn-task-remove").click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await page.keyboard.press("Escape");
    expect(of(fake, "remove")).toEqual([]);
    await more(page);
    await page.locator("#btn-task-remove").click();
    await page.locator("dialog[open] .button.danger").click();
    await expect.poll(() => fake.tasks.length).toBe(0);
    await expect(page).toHaveURL(/#tasks$/);
  });

  test(`CON-586 CON-587 a task at work is read-only and says why (${lang})`, async ({ page }) => {
    const asks = task(5, "Asks", { state: "question", ask: ASK, runs: [run("question", { ask: ASK })] });
    const works: any = task(4, "Works", { state: "running" }), fake = await open(page, [asks, works], { lang, path: `#tasks/${id(5)}` });
    await expect(page.locator("#task-now .task-run")).toContainText(w.asks);
    await expect(page.locator("#task-now")).toContainText("Which colour?");
    await expect(page.locator("#task-title")).toBeDisabled();
    await expect(page.locator("#task-text")).toBeDisabled();
    await expect(page.locator("#btn-task-mic")).toBeDisabled();
    await expect(status(page)).toHaveValue("doing");
    await expect(status(page)).toBeDisabled();
    for (const selector of ["#btn-rewrite", "#btn-run", "#btn-task-remove", "#btn-task-attach"]) {
      const control = page.locator(selector);
      if (await control.isVisible()) await expect(control).toBeDisabled();
      else await expect(control).toBeHidden();
    }
    await page.locator("#task-now .task-go-main").click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(MAIN);
    expect(fake.posts).toEqual([]);
    // a change is said once to a screen reader, and shown without a reload
    await page.goto(`/console/#tasks/${id(4)}`);
    await expect(page.locator("#task-live")).toHaveAttribute("role", "status");
    await expect(page.locator("#task-now .task-run")).toContainText(w.works);
    await page.evaluate(() => { const said: string[] = (window as any).said = []; new MutationObserver(() => { const x = document.querySelector("#task-live")!.textContent!.trim(); if (x) said.push(x); }).observe(document.querySelector("#task-live")!, { childList: true, characterData: true, subtree: true }); });
    Object.assign(works, { state: "failed", status: "todo", why: "interrupted", runs: [run("failed", { why: "interrupted" })] });
    works.can_run = canRun(works);
    await expect(page.locator("#task-text")).toBeEnabled();
    await more(page);
    await expect(page.locator("#btn-run")).toContainText(w.again);
    await expect(page.locator("#task-runs .task-run")).toContainText(w.failed);
    await expect(page.locator("#task-text")).toBeEnabled();
    await page.waitForTimeout(2500);  // two more refreshes
    const said: string[] = await page.evaluate("said");
    expect(said.length).toBe(1);
    expect(said[0]).toContain(w.failed);
    expect(fake.posts).toEqual([]);
  });

  test(`CON-586 CON-593 a run that starts while the owner speaks ends the dictation (${lang})`, async ({ page }) => {
    const one: any = task(1, "One", { text: "" }), fake = await open(page, [one], { lang, path: `#tasks/${id(1)}`, mic: true });
    const mic = page.locator("#btn-task-mic"), box = inputOf(page);
    await page.locator("#task-text").click();
    const say = (...words: string[]) => page.evaluate(open => (window as any).say({ t: "words", done: [], open }), words.map((text, i) => ({ text, start: i, end: i + 0.3 })));
    await mic.click();
    await expect.poll(() => page.evaluate(() => (window as any).workers.flatMap((x: any) => x.sent).filter((m: any) => m.t === "pcm").length)).toBeGreaterThan(0);
    await say("سلام");
    await expect(box).toHaveValue("سلام");
    Object.assign(one, { state: "running", status: "doing", rev: one.rev + 1, runs: [run("running")] });
    one.can_run = canRun(one);
    await expect(page.locator("#task-now")).toBeVisible();
    await expect(mic).toBeDisabled();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    await say("سلام", "دنیا");
    await expect(box).toHaveValue("سلام");
    expect(one.text).toBe("");
    Object.assign(one, { state: "failed", why: "stopped", status: "todo", rev: one.rev + 1, runs: [run("failed", { why: "stopped" })] });
    one.can_run = canRun(one);
    await expect(mic).toBeEnabled();
    await submit(page);
    await expect.poll(() => one.text).toBe("سلام");
    expect(new Set(fake.posts.map(([what]) => what))).toEqual(new Set(["edit"]));
  });

  test(`CON-598 words typed when a run starts wait for its end (${lang})`, async ({ page }) => {
    const one: any = task(1, "One"), fake = await open(page, [one], { lang, path: `#tasks/${id(1)}` }), text = page.locator("#task-text");
    await text.click();
    await inputOf(page).fill("a late thought");
    Object.assign(one, { state: "running", rev: one.rev + 1, runs: [run("running")] });
    await expect(page.locator("#task-now")).toBeVisible();
    await expect(inputOf(page)).toHaveValue("a late thought");
    await expect(page.locator("#btn-task-add")).toBeDisabled();
    await page.waitForTimeout(1500);
    expect(one.text).toBe("The words of One");
    Object.assign(one, { state: "failed", why: "stopped", runs: [run("failed", { why: "stopped" })] });
    await expect(page.locator("#btn-task-add")).toBeEnabled();
    expect(fake.posts).toEqual([]);
    await submit(page);
    await expect.poll(() => one.text).toBe("a late thought");
  });

  for (const [width, theme] of [[320, "dark"], [390, "light"], [1280, "light"]] as const) test(`CON-593 CON-595 the page of a task fits, has names and starts with its title, status and description (${lang}, ${width})`, async ({ page }) => {
    const long = "A very long title of a task that does not fit on a small phone ".repeat(2).trim().slice(0, 120);
    await open(page, [task(1, long, { project: "EasyKala-Storefront-Checkout-And-Payments", text: "x".repeat(300) + "\nلطفاً login را درست کن", previous: true, files: [file(1, "a.png"), file(2, "a-very-long-name-of-a-file-that-never-fits-on-a-phone.txt"), file(3, "b.txt")] })], { lang, width, theme });
    // from the list with the keyboard
    await expect(row(page, 1).locator(".task-open")).toBeVisible();
    await row(page, 1).locator(".task-open").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#task-text")).toBeVisible();
    await expect(page.locator("#task-files .task-file")).toHaveCount(3);
    expect(await faults(page, "#view-task")).toEqual([]);
    expect(await fits(page)).toBe(true);
    const at = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const [title, state, text] = [await at("#task-title"), await at("#task-status"), await at("#task-text")];
    expect(state.y < title.y && title.y < text.y).toBe(true);
    for (const selector of ["#task-project", "#btn-rewrite"]) {
      const b = await at(selector);
      expect(b.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
      expect(b.y + b.height).toBeLessThanOrEqual(text.y + 1);
    }
    // the words of a file stand beside its icon, also a Latin name on a Persian page
    expect(await page.locator("#task-files .task-file:not(.photo)").last().evaluate((el, rtl) => {
      const name = el.querySelector(".file-name")!, range = document.createRange(); range.selectNodeContents(name);
      const words = range.getBoundingClientRect(), box = name.getBoundingClientRect();
      return Math.round(rtl ? box.right - words.right : words.left - box.left);
    }, lang === "fa")).toBeLessThanOrEqual(1);
    expect((await at("#task-files")).y).toBeGreaterThanOrEqual(text.y + text.height - 1);
    expect(text.y).toBeLessThan((await at("#task-input")).y);
    await status(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(status(page)).toHaveValue("doing");
    await expect(status(page)).toBeFocused();
  });

  test(`CON-583 a lost answer of Run loses nothing, and the same press goes again (${lang})`, async ({ page }) => {
    const fake = await open(page, [task(1, "Draft")], { lang, path: `#tasks/${id(1)}` }), sheet = page.locator("dialog.task-sheet");
    await expect(page.locator("#task-title")).toHaveText("Draft");
    await more(page);
    await page.locator("#btn-run").click();
    await expect(sheet).toBeVisible();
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

  test(`CON-154 CON-595 a phone on its side keeps the places, the title and the status on the screen (${lang})`, async ({ page }) => {
    await open(page, [task(1, "Draft")], { lang, path: `#tasks/${id(1)}` });
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(page.locator("#task-title")).toBeVisible();
    const outside = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("nav.tabs > button, #task-title, #task-status")].filter(el => {
      const r = el.getBoundingClientRect(); return r.height < 31 || r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1; }).map(el => el.id || el.dataset.view));
    expect(outside).toEqual([]);
    await more(page);
    await expect(page.locator("#btn-run")).toBeInViewport();
    expect(await fits(page)).toBe(true);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#btn-task-back").click();
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(page.locator("#btn-task-add")).toBeInViewport({ ratio: 1 });  // the one main button is always there
  });

  // As CON-49 for the chat: the browser cannot open a real keyboard here, so the test gives the height it leaves.
  test(`CON-593 CON-595 Add and the line that is typed stay above the phone keyboard (${lang})`, async ({ page }) => {
    await open(page, [], { lang, width: 320 });
    const text = inputOf(page), seen = 420;
    await text.click();
    await text.fill("a long line of a long task\n".repeat(40));
    await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), seen);
    await expect(page.locator("nav.tabs")).toBeHidden();
    await page.keyboard.type("the end");
    await expect.poll(async () => { const b = (await page.locator("#btn-task-add").boundingBox())!; return b.y >= 0 && b.y + b.height <= seen + 1; }).toBe(true);
    await expect.poll(async () => { const b = (await text.boundingBox())!, add = (await page.locator("#btn-task-add").boundingBox())!; return b.y + b.height <= add.y + 1; }).toBe(true);
    expect(await fits(page)).toBe(true);
    await text.blur();
    await page.evaluate(() => (window as any).fitKeyboard());
    await expect(page.locator("nav.tabs")).toBeVisible();
    await expect(text).toHaveValue(/a long task[^]*the end$/);
  });

  test(`CON-592 the gallery shows the tasks' parts (${lang})`, async ({ page }) => {
    await open(page, [], { lang, width: 320, path: "#gallery" });
    await expect(page.locator("#gallery-tasks .task-item")).toHaveCount(7);
    await expect(page.locator("#gallery-tasks .task-check")).toHaveCount(7);
    await expect(page.locator("#gallery-tasks .task-run")).toHaveCount(4);
    expect(await fits(page)).toBe(true);
  });
}

// c35. Exercise the visible controls and real route. The node stays the same throughout entry.
test("CON-576 CON-593 twenty titles from the list keep focus and each gets its own key @webkit", async ({ page }) => {
  const fake = await open(page, [], { mic: true });
  await expect(page.locator("#view-tasks")).toBeVisible();
  const bar = page.locator("form.composer:visible"), input = bar.locator("textarea");
  await expect(bar).toHaveCount(1);
  await expect(input).toHaveAttribute("placeholder", "New task title…");
  await expect(bar.locator("#btn-task-attach, #btn-task-mic")).toHaveCount(2);
  await expect(bar.locator(".model-chip, .ctx-btn")).toHaveCount(0);
  const first = await input.elementHandle();
  const add = bar.locator('button[type="submit"]');
  await input.focus();
  for (let n = 1; n <= 20; n++) {
    await page.keyboard.type("Task " + n);
    await add.click();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    expect(await input.evaluate((el, old) => el === old, first)).toBe(true);
    await expect(page).toHaveURL(/#tasks$/);
  }
  await expect(page.locator("#tasks .task-item")).toHaveCount(20);
  expect(fake.tasks.map(t => t.title)).toEqual(Array.from({ length: 20 }, (_, i) => "Task " + (i + 1)));
  expect(new Set(of(fake, "add").map(b => b.new)).size).toBe(20);
  expect(fake.posts).toHaveLength(20);
});

test("CON-592 CON-596 native status and check are independent of opening the title", async ({ page }) => {
  const fake = await open(page, [task(1, "Order")]);
  await expect(row(page, 1)).toBeVisible();
  const picker = row(page, 1).locator("select");
  const names = ["To do", "In progress", "Done", "Cancelled", "Archive"];
  await expect(picker.locator("option")).toHaveText(names);
  await picker.selectOption({ label: "Cancelled" });
  await expect.poll(() => fake.tasks[0].status).toBe("cancelled");
  await expect(page).toHaveURL(/#tasks$/);
  await check(page, 1).click();
  await expect.poll(() => fake.tasks[0].status).toBe("done");
  await check(page, 1).click();
  await expect.poll(() => fake.tasks[0].status).toBe("todo");
  await row(page, 1).locator(".task-open").click();
  const detail = page.locator("#view-task select").filter({ has: page.locator('option[value="doing"]') });
  await expect(detail.locator("option")).toHaveText(names);
  await detail.selectOption({ label: "In progress" });
  await expect.poll(() => fake.tasks[0].status).toBe("doing");
  expect(of(fake, "run")).toEqual([]);
});

test("CON-593 CON-598 only the bottom composer edits, cancel never commits and reload keeps the draft", async ({ page }) => {
  const fake = await open(page, [task(1, "Login")], { path: "#tasks/" + id(1) });
  const title = page.locator("#task-title"), text = page.locator("#task-text");
  await expect(title).toBeVisible();
  await expect(page.locator("#view-task :is(input[type=text],textarea):visible:not(.composer *)")).toHaveCount(0);
  const bar = page.locator("form.composer:visible"), input = bar.locator("textarea");
  await expect(input).toHaveAttribute("placeholder", "Tap the title or text to edit");
  await title.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Login");
  await input.fill("Wrong title");
  await page.locator("#btn-task-cancel").click();
  await expect(title).toHaveText("Login");
  await text.click({ position: { x: 8, y: 8 } });
  await expect(input).toHaveValue("The words of Login");
  await input.fill("A new description");
  await page.reload();
  await expect(input).toHaveValue("A new description");
  expect(fake.posts).toEqual([]);
  await bar.locator('button[type="submit"]').click();
  await expect(text).toContainText("A new description");
  expect(of(fake, "edit")).toMatchObject([{ text: "A new description" }]);
});

test("CON-581 CON-593 rewrite asks and the same place offers Undo once", async ({ page }) => {
  const one = task(1, "Login", { files: [file(1, "plan.txt"), file(2, "order.png")] });
  const fake = await open(page, [one], { path: "#tasks/" + id(1) });
  const rewrite = page.locator("#btn-rewrite");
  await expect(rewrite).toBeVisible();
  await expect(page.getByRole("button", { name: /Undo|Previous text/ })).toHaveCount(0);
  await rewrite.click();
  const ask = page.locator("dialog[open]");
  await expect(ask).toContainText("Rewrite this task with AI?");
  await expect(ask).toContainText("2 files");
  expect(fake.posts).toEqual([]);
  await ask.getByRole("button", { name: "Rewrite", exact: true }).click();
  await expect.poll(() => of(fake, "rewrite").length).toBe(1);
  Object.assign(one, { rev: one.rev + 1, rewriting: false, other: one.text, text: "Clearer", previous: true, can_undo: true });
  one.can_run = canRun(one);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await expect(page.getByRole("button", { name: "Rewrite with AI" })).toHaveCount(0);
  await undo.click();
  await expect(page.locator("#task-text")).toContainText("The words of Login");
  await expect(undo).toHaveCount(0);
  await expect(rewrite).toBeVisible();
  expect(of(fake, "run")).toEqual([]);
});

test("CON-576 CON-577 CON-593 a lost add reply keeps the attachment and the same key across reload", async ({ page }) => {
  const fake = await open(page, []);
  const bar = page.locator("form.composer:visible"), input = bar.locator("textarea");
  await expect(bar).toHaveCount(1);
  await input.fill("With photo");
  await page.locator("#task-file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
  await expect(bar.locator(".attach .tile img")).toBeVisible();
  await expect(bar.locator(".tile .pct")).toHaveCount(0);
  const add = bar.locator('button[type="submit"]');
  fake.loseAddReply = true;
  await add.click();
  await expect.poll(() => fake.loseAddReply).toBe(false);
  await expect(add).toBeEnabled();
  await page.reload();
  await expect(input).toHaveValue("With photo");
  await expect(bar.locator(".attach .tile")).toHaveCount(1);
  await add.click();
  await expect(input).toHaveValue("");
  await expect(bar.locator(".attach .tile")).toHaveCount(0);
  const sent = of(fake, "add");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(fake.tasks).toHaveLength(1);
  expect(fake.tasks[0].files).toHaveLength(1);
});

test("CON-576 CON-593 a slow add cannot double submit or clear the next title", async ({ page }) => {
  const fake = await open(page, []);
  const bar = page.locator("form.composer:visible"), input = bar.locator("textarea");
  await expect(bar).toHaveCount(1);
  const add = bar.locator('button[type="submit"]');
  await input.fill("   ");
  await expect(add).toBeDisabled();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route("**/console/api/tasks/add", async route => {
    calls++;
    await gate;
    await route.fallback();
  });
  await input.fill("First title");
  await add.click();
  await expect.poll(() => calls).toBe(1);
  await bar.evaluate(form => { (form as HTMLFormElement).requestSubmit(); });
  await expect(input).toBeFocused();
  await expect(input).toBeEditable();
  await input.fill("Second title");
  release();
  await expect(page.locator("#tasks .task-item")).toHaveCount(1);
  await expect(input).toHaveValue("Second title");
  expect(calls).toBe(1);
  await add.click();
  await expect(page.locator("#tasks .task-item")).toHaveCount(2);
  expect(fake.tasks.map(t => t.title)).toEqual(["First title", "Second title"]);
});

test("CON-577 CON-593 photos and long file names open with their own removal action at 320px", async ({ page }) => {
  const files = [file(1, "a.png"), file(2, "b.png"), file(3, "c.png"), file(4, "orders-" + "review".repeat(18) + ".txt"), file(5, "notes.txt")];
  const fake = await open(page, [task(1, "Docs", { files })], { path: "#tasks/" + id(1), width: 320 });
  const pics = page.locator("#task-files img");
  await expect(pics).toHaveCount(3);
  const tops = await pics.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await fits(page)).toBe(true);
  await pics.nth(1).click();
  const viewer = page.locator("dialog[open]");
  await expect(viewer.getByText("Download", { exact: true })).toBeVisible();
  await viewer.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator("dialog[open] .danger")).toBeVisible();
  expect(of(fake, "edit")).toHaveLength(0);
  await page.locator("dialog[open] .danger").click();
  await expect(pics).toHaveCount(2);
  expect(fake.tasks[0].files.map((f: any) => f.id)).toEqual(files.filter(f => f.n !== 2).map(f => f.id));
  await page.getByText(files[3].name, { exact: true }).click();
  await expect(viewer.getByRole("button", { name: "Remove", exact: true })).toBeVisible();
});
