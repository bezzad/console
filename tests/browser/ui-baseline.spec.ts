// CON-30: the same screens with the same made-up data, before and after a change (.github/workflows/ui-test.yml).
import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FIXED_NOW, projects, sessions } from "./session-fixture";
import { PHOTO, TASK, state as demoState, taskRow, tasks } from "./console-shots-fixture";

const capture = process.env.UI_CAPTURE;
const before = !!process.env.UI_SOURCE;  // the page of the revision before the change
type Example = { name: string; path: string; ready: string; active?: boolean; attach?: boolean; open?: string; fill?: [string, string]; scroll?: string; view?: [number, number] };

const cases: Example[] = [
  { name: "speech", path: "/console/", ready: "#home h1" },  // CON-550
  { name: "chat", path: "/console/", ready: "#home h1" },
  { name: "account", path: "/console/", ready: "#home h1", active: true, open: "#btn-usage" },
  { name: "limits", path: "/console/", ready: "#home h1", active: true },  // CON-573
  { name: "active", path: "/console/", ready: "#home h1", active: true },
  { name: "attach", path: "/console/", ready: "#home h1", active: true, attach: true },  // CON-304: a photo that waits for the connection
  { name: "sessions", path: "/console/#sessions", ready: "#sessions .sess", open: "#btn-archived" },
  { name: "gateway", path: "/console/#settings/gateway", ready: "#card-gateway .gateway-fields" },
  { name: "gateway-projects", path: "/console/#settings/gateway", ready: "[name=gateway_projects]", scroll: "[name=gateway_quota_min]" },  // CON-538, CON-570
  { name: "network", path: "/console/#settings/network", ready: "#network-list .net-row" },
  // CON-361, CON-362: the New connection form with its sample, help, Scan and Choose QR photo
  { name: "network-new", path: "/console/#settings/network", ready: "#network-new", open: "#network-new",
    fill: ["#network-link", "hysteria2://x@example.com:443"], scroll: "#network-scan" },
  { name: "console", path: "/console/#settings/console", ready: "#card-console .con-hero" },
  { name: "folder-picker", path: "/console/#projects", ready: "#btn-new-project", open: "#btn-new-project" },  // CON-491
  { name: "changes", path: "/console/#settings/changes", ready: "#card-changes .chg-row" },
  { name: "activity-log", path: "/console/#settings/log", ready: "#card-log .audit" },
  { name: "language", path: "/console/#settings/language", ready: "#set-dict", scroll: "#card-language label.set-toggle" },  // CON-545
  { name: "settings", path: "/console/#settings", ready: "#set-home" },
  { name: "models", path: "/console/#settings/models", ready: "#card-models .model-part", scroll: "#models-refresh" },  // CON-553
  { name: "models-failed", path: "/console/#settings/models", ready: "#card-models .model-part", scroll: "#models-refresh" },
  { name: "threads-queue", path: "/console/#sessions", ready: "#sessions .sess" },  // CON-564, CON-565
  { name: "threads-max", path: "/console/#settings/models", ready: "#card-models .model-part", scroll: '#card-models [name="thread_max"]' },  // CON-563
  // CON-592 to CON-598: the owner's tasks at 390px and 320px, and on a phone on its side
  { name: "tasks", path: "/console/#tasks", ready: "#tasks .task-item", view: [390, 844] },
  { name: "tasks-small", path: "/console/#tasks", ready: "#tasks .task-item", view: [320, 740] },
  { name: "tasks-side", path: "/console/#tasks", ready: "#tasks .task-item", view: [740, 360] },
  { name: "tasks-ticked", path: "/console/#tasks", ready: "#tasks .task-item", view: [390, 844], open: `#tasks [data-task="${TASK.loose}"] .task-check` },
  { name: "tasks-none", path: "/console/#tasks", ready: ".tasks-none", view: [320, 740] },
  { name: "task-new", path: "/console/#tasks", ready: "#tasks .task-item", view: [390, 844], open: "#btn-new-task" },
  { name: "task", path: "/console/#tasks/" + TASK.ready, ready: "#task-files .task-file", view: [390, 844] },
  { name: "task-small", path: "/console/#tasks/" + TASK.ready, ready: "#task-files .task-file", view: [320, 740] },
  { name: "task-side", path: "/console/#tasks/" + TASK.ready, ready: "#task-files .task-file", view: [740, 360] },
  { name: "task-low", path: "/console/#tasks/" + TASK.ready, ready: "#task-files .task-file", view: [320, 740], scroll: "#btn-run" },
  { name: "task-question", path: "/console/#tasks/" + TASK.asks, ready: "#task-now .task-run", view: [390, 844] },
  { name: "task-done", path: "/console/#tasks/" + TASK.done, ready: ".task-result", view: [390, 844], scroll: "#task-runs" },
  { name: "gallery-tasks", path: "/console/#gallery", ready: "#view-gallery .card", scroll: "#gallery-tasks" },
  { name: "gallery-places", path: "/console/#gallery", ready: "#view-gallery .card", scroll: "#gallery-places" },
  { name: "gallery-files", path: "/console/#gallery", ready: "#gallery-files .file-card", scroll: "#gallery-files" },
  { name: "gallery-attach", path: "/console/#gallery", ready: "#gallery-files", scroll: "#gallery-attach" },
  { name: "gallery", path: "/console/#gallery", ready: "#view-gallery .card", open: "#gallery-toggle" },
];
const variants = [["desktop", "en", "light"], ["mobile", "fa", "dark"], ["mobile", "fa", "light"], ["mobile", "en", "dark"], ["mobile", "en", "light"]] as const;

test.describe.configure({ mode: "parallel" });

for (const entry of cases) for (const [size, lang, theme] of variants) {
  test(`${entry.name} ${size} ${lang} ${theme}`, async ({ page }, info) => {
    test.skip(!capture, "Set UI_CAPTURE to save screenshots");
    test.skip(info.project.name !== `chromium-${size}`, "Use the matching device");
    test.skip(before && entry.name === "changes", "This page is new");  // CON-488
    test.skip(before && entry.name === "folder-picker", "This dialog is new");  // CON-491
    if (/^tasks?(-|$)/.test(entry.name)) {
      test.skip(before, "This page is new");  // CON-592: another page, with other answers of the console
      if (size === "mobile" && entry.view) await page.setViewportSize({ width: entry.view[0], height: entry.view[1] });
      const all = entry.name === "tasks-none" ? [] : tasks(lang);
      await page.route("**/console/api/tasks", route => route.fulfill({ json: { refresh: 60, max: 500, tasks: all.map(taskRow) } }));
      await page.route("**/console/api/tasks/edit", route => { const body = route.request().postDataJSON(), one = Object.assign(all.find(t => t.id === body.task)!, body); return route.fulfill({ json: { task: one } }); });
      await page.route("**/console/api/task?*", route => route.fulfill({ json: { task: all.find(t => route.request().url().includes(t.id)) } }));
      await page.route("**/console/api/file?*", route => route.fulfill({ body: PHOTO, contentType: "image/svg+xml" }));
    }
    if (entry.name === "language" && size === "mobile") await page.setViewportSize({ width: 320, height: 800 });
    if (entry.name === "gateway" || entry.name === "gateway-projects") {
      test.skip(before, "This page is new");  // CON-516
      if (size === "mobile") await page.setViewportSize({ width: 320, height: 800 });
      await page.route("**/console/api/gateway", route => route.fulfill({ json: {
        on: true, port: 8793, state: "port_in_use", address: "http://127.0.0.1:8793",
        ...(entry.name === "gateway-projects" ? { projects: true, project_mode: "acceptEdits", project_parallel: 1, quota_min: 2 } : {}),
        engines: [{ name: "claude", check: "passed", why: null }, { name: "codex", check: "unchecked", why: null }],
      } }));
    }
    if (entry.name === "folder-picker") await page.route("**/console/api/folders**", route => route.fulfill({ json: {
      why: "", path: "/home/me/Documents/sources", parent: "/home/me/Documents", name: "sources", choose: true, cut: false, max: 500,
      home: "/home/me", roots: ["/"], folders: [["blog", true], ["a-very-long-folder-name-that-never-fits-on-a-phone-screen", false], ["shop", true], ["وبلاگ", false]]
        .map(([name, git]) => ({ name, git })) } }));
    if (entry.name === "changes") await page.route("**/console/static/changelog.json", route => route.fulfill({ json: [
      { date: "2026-12-12", version: "2.3.0", title: "A made-up change: the list of projects loads in parts on a phone", fix: false },
      { date: "2026-12-11", version: "2.2.0", title: "A made-up fix: the header no longer overlaps", fix: true },
      { date: "2026-12-10", title: "A made-up change with no version", fix: false },
      ...Array.from({ length: 40 }, (_, i) => ({ date: "2026-12-09", version: "2.1.0", title: `Made-up change ${40 - i}`, fix: false })),
    ] }));
    await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
    await page.addInitScript(({ lang, theme }) => {
      localStorage.setItem("dalan.lang", lang);
      localStorage.setItem("dalan.theme", theme);
    }, { lang, theme });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.route("**/console/api/network", route => route.fulfill({ json: { mode: "v2ray", state: "green", version: "1.14.10", active: "a", max: 10,
      profiles: [{ id: "a", name: "Office", type: "v2ray" }, { id: "b", name: "Home VPS", type: "ssh" }] } }));
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      if (entry.name === "sessions") state.projects = projects;
      if (/^tasks?(-|$)/.test(entry.name)) Object.assign(state, demoState(state, lang));
      if (entry.name.startsWith("models")) {
        const at = "2026-12-03T14:05:00Z", failed = entry.name === "models-failed";
        const claude = ["default", "opus", "fable", "sonnet", "haiku", "claude-opus-5-5"], codex = ["default", "gpt-6.3-astra", "gpt-6.2-sol"];
        state.accounts.push({ name: "work", label: lang === "fa" ? "کار" : "Work", added: "", note: "" });
        state.models = { ...state.models, claude, codex, all: { claude, codex }, custom: { claude: [], codex: [] }, off: { claude: [], codex: [] }, codex_installed: true,
          names: { opus: "claude-opus-5-6", fable: "claude-fable-5-2", sonnet: "claude-sonnet-5-6", haiku: "claude-haiku-5-5" }, labels: { "gpt-6.3-astra": "GPT-6.3-Astra", "gpt-6.2-sol": "GPT-6.2-Sol" },
          refresh: { running: false, done: 0, total: 0, at: { claude: at, codex: at },
            failed: failed ? [{ engine: "claude", account: "work", why: "signed_out" }, { engine: "codex", account: "pc", why: "stale" }] : [] } };
      }
      if (entry.active) {
        state.accounts.push({ name: "work", label: "pqpgy work", added: "", note: "" },
          { name: "personal", label: lang === "fa" ? "شخصی" : "Personal", added: "", note: "" });
        state.default_account = "work";
      }
      await route.fulfill({ json: state });
    });
    if (entry.name === "sessions") await page.route("**/console/api/sessions", route => route.fulfill({ json: sessions(lang).map((s, i) => i ? s : ({ ...s, project: null, archived: true,
      waiting: false, api: true, api_status: "completed", api_name: "ArcaneBot" })) }));
    if (entry.active) await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "pc", error: "not signed in" },
      { name: "work", five_hour: { used: 0, resets_at: "2026-12-03T22:00:00Z" }, seven_day: { used: 100, resets_at: "2026-12-04T17:00:00Z" } },
      { name: "personal", five_hour: { used: 12, resets_at: null } },
    ] }));
    if (entry.name === "activity-log" || entry.name === "console") {
      const entries = [
        { t: "2026-12-03T08:12:34Z", event: "login", user: "owner" },
        { t: "2026-12-03T08:14:00Z", event: "project_main", project: "ArcaneBot" },
        { t: "2026-12-03T08:17:23Z", event: "account_switch", account: "Work" },
        { t: "2026-12-03T08:22:05Z", event: "shell_start", user: "owner" },
        { t: "2026-12-03T08:24:18Z", event: "shell_stop", user: "owner" },
        { t: "2026-12-03T08:30:42Z", event: "login", user: "owner" },
      ];
      await page.route("**/console/api/audit**", route => {
        const url = new URL(route.request().url());
        return route.fulfill({ json: url.pathname.endsWith("/page")
          ? { entries: url.searchParams.has("after") ? [] : entries, after: "last", before: null }
          : entries.slice(-Number(url.searchParams.get("n"))) });
      });
    }
    if (entry.name === "threads-queue") {
      if (size === "mobile") await page.setViewportSize({ width: 390, height: 1300 });  // every card in one picture
      await page.route("**/console/api/history?*", route => route.fulfill({ json: { items: [] } }));
      const at = new Date((FIXED_NOW + 7200) * 1000).toISOString(), by = [{ id: "t1", title: lang === "fa" ? "صفحه‌ی ورود" : "Login page" }];
      const thread = (id: string, en: string, fa: string, state: string, more: object = {}) => ({ id, title: lang === "fa" ? fa : en, state, sid: state === "working" ? "s-" + id : null,
        model: "claude-sonnet-5-6", created: FIXED_NOW - 300, updated: FIXED_NOW - 60, tasks: [{ id: "k" + id, task: "x", priority: "normal", created: 1, state: state === "working" ? "running" : state, waits_for: null }], ...more });
      await page.route("**/console/api/threads?*", route => route.fulfill({ json: { main: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee",
        capacity: { max: 4, parallel: true, limit: 2, room: 2, why: "room", running: 2, resting: 1, queued: 3, requests: 0, reset: at }, threads: [
          thread("t1", "Login page", "صفحه‌ی ورود", "working"),
          thread("t2", "Ship the release", "انتشار نسخه", "outside", { waits_kind: "ci", waits: "PR #81" }),
          thread("t3", "Images", "عکس‌ها", "queued", { route: { wait: "capacity", pinned: true, accounts: [{ engine: "claude", name: "work", why: "full", reset: at }] } }),
          thread("t4", "Texts", "متن‌ها", "queued", { route: { wait: "room", by, reset: at } }),
          thread("t5", "Tests", "تست‌ها", "blocked", { route: { wait: "dependency", by } }),
        ] } }));
    }
    if (entry.name === "speech") {
      if (size === "mobile") await page.setViewportSize({ width: 320, height: 700 });
      await page.addInitScript(() => localStorage.setItem("ac.dict", JSON.stringify("fa-IR")));
      await page.route("**/console/api/speech", route => route.fulfill({ json: { state: "downloading", percent: 37 } }));
    }
    await page.goto(entry.path);
    if (!before && entry.name === "speech") await expect(page.locator("#speech-progress")).toHaveAttribute("aria-valuenow", "37");
    if (entry.name === "activity-log") await expect(page.locator(entry.ready)).toContainText("shell_stop");
    await expect(page.locator(entry.ready).first()).toBeVisible();
    if (entry.active) {
      await page.locator("#input").fill(lang === "fa" ? "چیدمان موبایل را بررسی کن." : "Review the mobile layout.");
      await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
      await expect(page.locator("#chat-title .title-text, #chat-project .proj-name").first()).toBeVisible();
      await page.evaluate(() => {
        const console = window as any;
        console.onEvent({ t: "state", busy: true, sid: "fixture" });
        console.onEvent({ t: "tool", name: "Read", summary: "docs/CONSOLE-UI.md", id: "read", input: {} });
        console.onEvent({ t: "result", id: "read", text: "OK" });
        console.onEvent({ t: "tool", name: "Bash", summary: "npm test", id: "bash", input: { command: "npm test" } });
      });
      await page.waitForFunction("S.usage.some(a => a.name === 'work')");
    }
    if (entry.name === "limits") {
      if (size === "mobile") await page.setViewportSize({ width: 320, height: 800 });
      await page.evaluate(now => {
        for (const shift of [-3600, 3600]) (window as any).onEvent({ t: "notice", kind: "limit", at: now + shift - 5400,
          text: "You've hit your 5-hour limit · resets 6:30pm (Asia/Tehran)", reset: now + shift });
      }, FIXED_NOW);
    }
    if (entry.attach) {
      await page.route("**/console/api/upload**", route => {
        const q = new URL(route.request().url()).searchParams;
        return q.get("offset") === "0" ? route.fulfill({ json: { offset: Math.round(Number(q.get("total")) * 0.4) } }) : route.abort("failed");
      });
      await page.locator("#file").setInputFiles(join(process.cwd(), "fixtures/qr-trojan.png"));
      await expect(page.locator("#attach .attach-state")).toBeVisible();
    }
    // An element this change adds is not in the page before it.
    const there = async (selector: string) => !before || await page.locator(selector).count() > 0;
    if (entry.open && await there(entry.open)) await page.locator(entry.open).click();
    if (entry.name === "folder-picker") {
      await page.locator(".np-dialog .ps-source-actions button").click();
      await expect(page.locator(".folder-dialog .fp-row").first()).toBeVisible();
    }
    if (entry.name === "threads-queue") {
      await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
      if (await page.locator("#threads-col").isHidden()) await page.locator("#task-strip .task-chip").click();
      await expect(page.locator(".thread-card:visible")).toHaveCount(5);
    }
    if (entry.fill && await there(entry.fill[0])) await page.locator(entry.fill[0]).fill(entry.fill[1]);
    if (entry.scroll && await there(entry.scroll)) await page.locator(entry.scroll).scrollIntoViewIfNeeded();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "en" ? "ltr" : "rtl");
    await page.evaluate(async () => { await document.fonts.ready; });
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    const directory = join(capture!, `chromium-${size}`), key = `${entry.name}-${lang}-${theme}`;
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: join(directory, `${key}.png`), animations: "disabled", caret: "hide" });
    await writeFile(join(directory, `${key}.json`), JSON.stringify(layout));
  });
}
