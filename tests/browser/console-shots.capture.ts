// The product pictures of Console: the real pages with demo data, one picture per name of fixtures/shots.json,
// in both languages and both themes. How to make them again: docs/CONSOLE-UI.md, "Product pictures".
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { CHAT, MAIN, NOW, OPUS, PHOTO, TASK, chat, codexUsage, history, mainChat, network, sessions, state, taskRow, tasks, terminal, threads, usage, type Lang } from "./console-shots-fixture";

type Theme = "light" | "dark";
type Shot = { name: string; device: "phone" | "iphone" | "desktop"; width: number; height: number };
const shots: Shot[] = JSON.parse(readFileSync(new URL("./fixtures/shots.json", import.meta.url), "utf8"));
const output = process.env.SHOTS ?? "console-shots";
const qr = readFileSync(new URL("./fixtures/qr-site.svg", import.meta.url), "utf8");

async function demo(page: Page, lang: Lang, screen: string) {
  const data = tasks(lang), ready = data.find(t => t.id === TASK.ready)!;
  if (screen === "task-undo") Object.assign(ready, { previous: true, can_undo: true, text: lang === "fa"
    ? "وقتی صفحه‌کلید گوشی باز است، دکمهٔ پرداخت پنهان می‌شود و کاربر نمی‌تواند سفارش را تکمیل کند.\n\nدکمه در همهٔ اندازه‌ها بالای صفحه‌کلید بماند."
    : "On phones, the open keyboard covers the Pay button, so people cannot finish an order.\n\nKeep the button fixed above the keyboard, on every screen size. It is done when the button stays in sight while a card number is typed." });
  if (["task-text", "task-editing", "task-empty", "task-undo"].includes(screen)) ready.files = [];
  if (screen === "task-empty") ready.text = "";
  if (screen === "task-photo") await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: async () => {} }));
  const json = (path: string, body: () => unknown) => page.route(path, route => route.fulfill({ json: body() }));
  await page.route("**/console/api/state", async route => route.fulfill({ json: state(await (await route.fetch()).json(), lang) }));
  await json("**/console/api/sessions", () => sessions(lang));
  await json("**/console/api/usage", () => usage());
  await json("**/console/api/usage/history*", () => history());
  await json("**/console/api/codex-usage*", () => codexUsage());
  await json("**/console/api/programs", () => ({ claude: { found: true, version: "2.1.0", path: "/home/me/.local/bin/claude" }, codex: { found: true, version: "0.98.0", path: "/home/me/.local/bin/codex" } }));
  await json("**/console/api/network", () => network(lang));
  await page.route("**/console/api/history?*", route => route.fulfill({ json: route.request().url().includes(MAIN) ? mainChat(lang) : chat(lang) }));
  await page.route("**/console/api/threads?*", route => route.fulfill({ json: route.request().url().includes(MAIN) ? threads(lang) : { main: null, threads: [] } }));
  await json("**/console/api/tasks", () => ({ refresh: 60, max: 500, tasks: data.map(taskRow) }));
  await page.route("**/console/api/tasks/edit", route => { const body = route.request().postDataJSON(); return route.fulfill({ json: { task: { ...data.find(t => t.id === body.task), ...body } } }); });
  await page.route("**/console/api/task?*", route => route.fulfill({ json: { task: data.find(t => route.request().url().includes(t.id)) } }));
  await page.route("**/console/api/file?*", route => {
    const n = new URL(route.request().url()).searchParams.get("id")?.at(-1);
    const art = n === "2" ? PHOTO.replace("#d9b26a", "#b9dbe3") : n === "3" ? PHOTO.replace("#d9b26a", "#9d86bd") : PHOTO;
    return route.fulfill({ body: art, contentType: "image/svg+xml" });
  });
  await json("**/.dalan/passkey/devices", () => ({ devices: [{ id: 1, name: "Windows", created_at: "2026-11-20T09:00:00Z", last_used_at: "2026-12-03T16:50:00Z", current: true }] }));
  await json("**/.dalan/passkey/device", () => ({ url: "https://mypc.dalans.ir/.dalan/passkey/register", svg: qr, expires_at: new Date((NOW + 300) * 1000).toISOString() }));
}

/** Opens a chat the way its card does (openSession), then waits for its history. */
async function openChat(page: Page, id: string, project: string, title = project) {
  await page.goto("/console/#projects");
  await expect(page.locator("#projects .project-row")).toHaveCount(5);
  // a computer opens the first project by itself: let it finish, or its history is drawn beside ours
  if (page.viewportSize()!.width > 760) await expect(page.locator("#messages .turn-line").first()).toBeVisible();
  await page.evaluate(s => (window as any).openSession(s), { id, cwd: "/home/me/" + project, project, title, account: "work", engine: "claude" });
  await expect(page.locator("#messages .turn-line").first()).toBeVisible();
  await page.evaluate(() => (window as any).onEvent({ t: "ctx", used: 62_000, max: 200_000 }));
}
const openShop = (page: Page, lang: Lang) => openChat(page, CHAT, "shop", lang === "fa" ? "رفع خطای کد تخفیف" : "Fix the discount code");
async function openMain(page: Page) {
  await openChat(page, MAIN, "mysite");
  await expect(page.locator("#messages .thread-ref:visible")).toHaveCount(4);
  await page.evaluate(() => (window as any).onEvent({ t: "state", busy: false }));
}
async function openTerminal(page: Page) {
  await page.goto("/console/#term");
  await expect(page.locator("#term .xterm-screen")).toBeVisible();
  await page.waitForFunction("S.tws && S.tws.readyState === 1");
  await page.evaluate(text => (new Function("text", "return new Promise(done => { S.term.reset(); S.term.write(text, done); })"))(text), terminal);
}
const openTask = async (page: Page, id: string, ready: string) => { await page.goto("/console/#tasks/" + id); await expect(page.locator(ready).first()).toBeVisible(); };
const screens: Record<string, (page: Page, lang: Lang) => Promise<void>> = {
  sessions: async page => { await page.goto("/console/#sessions"); await expect(page.locator("#sessions .sess")).toHaveCount(6); },
  chat: async (page, lang) => {
    await openShop(page, lang);
    await page.evaluate(() => {
      const console = window as any;
      console.onEvent({ t: "state", busy: true });
      console.onEvent({ t: "tool", id: "g1", name: "Grep", summary: "discount", input: { pattern: "discount" } });
    });
  },
  threads: openMain,
  "threads-list": async page => { await openMain(page); await page.locator("#task-strip .task-chip").click(); await expect(page.locator("#threads-pop .thread-card").first()).toBeVisible(); },
  accounts: async (page, lang) => {
    await openShop(page, lang);
    await page.locator("#btn-usage").click();
    await expect(page.locator("#acct-pop .account-option")).toHaveCount(4);
    await expect(page.locator("#acct-pop .account-windows").last()).toContainText("%");
  },
  models: async (page, lang) => { await openShop(page, lang); await page.locator("#chat-model").click(); await expect(page.locator(`#model-pop [data-model="${OPUS}"]`)).toBeVisible(); },
  usage: async page => {
    await page.goto("/console/#settings/tokens");
    await expect(page.locator(".hist-chart path.line")).toHaveCount(2);
    await page.locator(".hist-stats").evaluate(node => node.scrollIntoView({ block: "start" }));
  },
  projects: async page => { await page.goto("/console/#projects"); await expect(page.locator("#projects .project-row")).toHaveCount(5); await expect(page.locator("#projects")).toContainText(/3|۳/); },
  terminal: openTerminal,
  network: async page => {
    await page.goto("/console/#settings/network");
    await expect(page.locator("#network-list .net-row")).toHaveCount(5);
    await expect(page.locator("#network-list .net-ping.good").first()).toBeVisible();
  },
  "ai-accounts": async page => { await page.goto("/console/#settings/accounts"); await expect(page.locator("#card-accounts .acct-card .meter").nth(5)).toBeAttached(); },
  "add-account": async (page, lang) => {
    await page.goto("/console/#settings/accounts");
    const form = page.locator("#card-accounts .acct-form").first();
    await page.locator("#card-accounts .add-account").click();
    await expect(form).toBeVisible();
    await form.locator("[name=name]").fill("personal");
    await form.locator("[name=label]").fill(lang === "fa" ? "شخصی" : "Personal");
    await form.locator("[name=token]").fill("demo-token-of-the-picture");  // a password field: dots
    await form.evaluate(node => node.scrollIntoView({ block: "center" }));
  },
  "add-phone": async page => {
    await page.goto("/console/#settings/devices");
    await expect(page.locator("#card-devices .dev-row")).toHaveCount(1);  // the list draws the page again, and the kind starts over
    await page.locator("#dev-kind").selectOption("phone");
    await page.locator("#btn-add-device").click();
    await expect(page.locator("#dev-flow .dev-qr-frame svg")).toBeVisible();
    await page.locator("#dev-flow").evaluate(node => node.scrollIntoView({ block: "center" }));
  },
  "new-project": async (page, lang) => {
    await page.goto("/console/#projects");
    await expect(page.locator("#projects .project-row")).toHaveCount(5);
    await page.locator("#btn-new-project").click();
    await page.locator("#np-name").fill("blog");
    await page.locator("#np-goal").fill(lang === "fa" ? "وبلاگ شرکت، با یک نوشته در هفته" : "The company blog, one post a week");
    await page.locator(".np-dialog .ps-source-actions button").click();
    await page.locator(".folder-dialog .fp-type").click();
    await page.locator(".np-path").fill("/home/me/blog");
  },
  tasks: async page => { await page.goto("/console/#tasks"); await expect(page.locator("#tasks .task-item")).toHaveCount(7); },
  "tasks-ticked": async page => { await screens.tasks(page, "en"); await page.locator(`#tasks [data-task="${TASK.call}"] .task-check`).click(); await expect(page.locator('#tasks [aria-checked="true"]')).toHaveCount(2); },
  "tasks-new": async (page, lang) => { await screens.tasks(page, lang); await page.locator("#task-input").fill(lang === "fa" ? "بررسی پیامک سفارش" : "Check the order SMS"); },
  "task": page => openTask(page, TASK.ready, "#task-files .task-file"),
  "task-text": page => openTask(page, TASK.ready, "#task-text"),
  "task-editing": async page => { await openTask(page, TASK.ready, "#task-text"); await page.locator("#task-text").click(); await expect(page.locator("#task-input")).toBeFocused(); },
  "task-empty": async page => { await openTask(page, TASK.ready, "#task-text"); await page.locator("#task-text").click(); await expect(page.locator("#task-input")).toBeFocused(); },
  "task-rewrite": async page => { await openTask(page, TASK.ready, "#task-files .task-file"); await page.locator("#btn-rewrite").click(); await expect(page.locator("dialog[open]")).toBeVisible(); },
  "task-undo": page => openTask(page, TASK.ready, "#task-text"),
  "task-more": async page => { await openTask(page, TASK.ready, "#task-files .task-file"); await page.locator("#btn-task-more").click(); await expect(page.locator("#btn-run")).toBeVisible(); },
  "task-photo": async page => { await openTask(page, TASK.ready, "#task-files img"); await page.locator("#task-files img").first().click(); await expect(page.locator("dialog[open] img")).toBeVisible(); },
  "task-ask": async (page, lang) => { await screens["task-more"](page, lang); await page.locator("#btn-run").click(); await expect(page.locator("dialog.task-sheet")).toBeVisible(); },
  "task-running": page => openTask(page, TASK.works, ".task-run"),
  "task-question": page => openTask(page, TASK.asks, ".task-run"),
  "task-failed": page => openTask(page, TASK.broke, ".task-run"),
  "task-done": page => openTask(page, TASK.done, ".task-result"),
  "desktop-tasks": page => openTask(page, TASK.ready, "#task-files .task-file"),
  "desktop-task-running": page => openTask(page, TASK.works, ".task-run"),
  "desktop-threads": openMain,
  "desktop-usage": async page => { await page.goto("/console/#settings/tokens"); await expect(page.locator(".hist-chart path.line")).toHaveCount(2); },
  "desktop-terminal": openTerminal,
};

/** What a reader sees in the picture: the texts inside the screen. */
const visibleText = (page: Page) => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement!;
    if (!node.textContent!.trim() || !parent.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const box = parent.getBoundingClientRect();
    if (box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth) out.push(node.textContent!);
  }
  return out.join("\n");
});

test.describe.configure({ mode: "parallel" });

for (const shot of shots) for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as Theme[]) {
  test(`${shot.name} ${lang} ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name !== shot.device, "The other device");
    await page.clock.setFixedTime(new Date(NOW * 1000));
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); localStorage.setItem("dalan.consent", "required");
    }, [lang, theme]);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await demo(page, lang, shot.name);
    await screens[shot.name](page, lang);
    await page.evaluate(async keepFocus => {
      if (!keepFocus) (document.activeElement as HTMLElement | null)?.blur();
      await document.fonts.ready;
    }, ["tasks-new", "task-editing", "task-empty", "task-more"].includes(shot.name));
    await page.mouse.move(0, 0);  // no button looks hovered
    await expect(page.locator(".toast")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "en" ? "ltr" : "rtl");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const text = await visibleText(page);
    expect(text).not.toMatch(/\bVPN\b|\bIran\b|ArcaneBot|[\w.]+@[\w-]+\.\w/i);
    if (lang === "en") expect(text).not.toMatch(/[\u0600-\u06ff]/);
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, `${shot.name}-${lang}-${theme}.png`), animations: "disabled", caret: "hide" });
  });
}
