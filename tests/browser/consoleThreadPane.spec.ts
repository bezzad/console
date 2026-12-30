// Rules: CON-256, CON-257, CON-258, CON-259
// m276: the app header hovers only on its logo and name; a thread's message box and header share the edges of its main
// session's (beside it on a computer, in its place on a phone); a thread's pull requests sit above its box; a stopped thread
// with nothing left to do leaves the threads panel and the rest close with one button. Both languages, 390 and 1280 px.
import { expect, test, type Page } from "@playwright/test";

type Lang = "en" | "fa";
const TOL = 1;  // px, as alignment.spec.ts
const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
const PRS = [{ n: 553, state: "open", repo: "o/r", title: "Change", url: "https://github.com/o/r/pull/553", failed: [] },
  { n: 554, state: "success", repo: "o/r", title: "Change", url: "https://github.com/o/r/pull/554", failed: [] }];

async function start(page: Page, lang: Lang, width: number, threads: object[], theme = "light") {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
  await page.addInitScript(([l, mode]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", mode); }, [lang, theme]);
  await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: MAIN, main_title: "Session one", threads } }));
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
    { kind: "user", text: "fix the login" },
    { kind: "assistant", text: 'One thread.\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
}
const box = async (page: Page, sel: string, frame = false) =>
  (await (frame ? page.frameLocator("#thread-pane iframe").locator(sel) : page.locator(sel)).boundingBox())!;
const mid = (b: { y: number; height: number }) => b.y + b.height / 2;

/* ---- CON-256: only the logo and the name hover ---- */
for (const lang of ["en", "fa"] as const) for (const width of [390, 1280]) {
  test(`CON-256 the header hovers only on the logo and the name (${lang}, ${width}px)`, async ({ page }) => {
    await start(page, lang, width, []);
    await page.goto("/console/#sessions");
    await expect(page.locator(".top .brand")).toBeVisible();
    const m = await page.evaluate(() => {
      const brand = document.querySelector(".top .brand")!, top = document.querySelector(".top")!, usage = document.querySelector("#usage-anchor")!;
      const kids = [...brand.children].filter((el) => getComputedStyle(el).position !== "absolute").map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
      const b = brand.getBoundingClientRect(), u = usage.getBoundingClientRect(), t = top.getBoundingClientRect();
      const gapX = (b.right + u.left) / 2, gapY = (b.top + b.bottom) / 2, hit = document.elementFromPoint(gapX, gapY);
      return { left: b.left - Math.min(...kids.map((r) => r.left)), right: Math.max(...kids.map((r) => r.right)) - b.right,
        share: b.width / t.width, gap: u.left - b.right, gapX, gapY, inBrand: !!hit?.closest(".brand") };
    });
    expect(Math.abs(m.left), "the link starts with its logo or name").toBeLessThanOrEqual(TOL);
    expect(Math.abs(m.right), "the link ends with the version").toBeLessThanOrEqual(TOL);
    expect(m.share).toBeLessThan(0.75);
    expect(m.gap).toBeGreaterThan(8);
    expect(m.inBrand, "the empty bar is not the link").toBe(false);
    // the empty part of the bar never turns the logo; the name does
    const turn = () => page.locator(".top .brand-turn").evaluate((el) => getComputedStyle(el).transform);
    await page.mouse.move(m.gapX, m.gapY);
    await page.waitForTimeout(450);
    expect(await turn()).toBe("none");
    await page.locator(".top .brand strong").hover();
    await expect.poll(turn).not.toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

/* ---- CON-257, CON-258: the thread's box and header line up with its main session's; its PRs above its box ---- */
for (const lang of ["en", "fa"] as const) {
  test(`CON-257 CON-258 the thread beside its main session shares its box and header (${lang}, 1280px)`, async ({ page }) => {
    await start(page, lang, 1280, [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1", tasks: [] }]);
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    await page.locator('#messages .thread-ref[data-thread="t1"]').click();
    const frame = page.frameLocator("#thread-pane iframe");
    await expect(frame.locator("#chat-title")).toContainText("Fix login");
    await expect(frame.locator("#btn-main")).toBeVisible();
    await page.frames().find((f) => f.url().includes("pane="))!.evaluate(`S.prs = ${JSON.stringify(PRS)}; chatBar()`);
    // CON-258: no badge in the thread's header; its badges are links above its box
    await expect(frame.locator("#view-chat .chat-bar .pr-badge")).toHaveCount(0);
    const pills = frame.locator("#task-strip .task-prs a.pr-badge");
    await expect(pills).toHaveCount(2);
    await expect(pills.first()).toHaveAttribute("href", PRS[0].url);
    const [strip, fbox] = [await box(page, "#task-strip", true), await box(page, "#composer", true)];
    expect(strip.y + strip.height).toBeLessThanOrEqual(fbox.y + TOL);
    // CON-257: both message boxes share their top, bottom and height; their send buttons one centre line
    const mbox = await box(page, "#composer");
    expect(Math.abs(mbox.y - fbox.y), "top").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mbox.y + mbox.height - (fbox.y + fbox.height)), "bottom").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(await box(page, "#btn-send")) - mid(await box(page, "#btn-send", true))), "send").toBeLessThanOrEqual(TOL);
    // both headers: one height, the title on the bar's middle, the thread's buttons on the same line
    const [mbar, fbar] = [await box(page, "#view-chat .chat-bar"), await box(page, "#view-chat .chat-bar", true)];
    expect(Math.abs(mbar.height - fbar.height), "header height").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(await box(page, "#chat-title", true)) - mid(fbar)), "thread title centre").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(await box(page, "#chat-title")) - mid(mbar)), "main title centre").toBeLessThanOrEqual(TOL);
    for (const sel of ["#btn-main", "#chat-thread-state", "#btn-more"])
      if (await frame.locator(sel).isVisible()) expect(Math.abs(mid(await box(page, sel, true)) - mid(fbar)), sel).toBeLessThanOrEqual(TOL);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`CON-257 CON-258 a thread on a phone keeps its main session's box and header (${lang}, 390px)`, async ({ page }) => {
    await start(page, lang, 390, [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1", tasks: [] }]);
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    const card = page.locator('#messages .thread-ref[data-thread="t1"]');
    await expect(card).toBeVisible();
    const [mbox, mbar] = [await box(page, "#composer"), await box(page, "#view-chat .chat-bar")];
    await card.click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await expect(page.locator("#btn-main")).toBeVisible();
    await page.evaluate(`S.prs = ${JSON.stringify(PRS)}; chatBar()`);
    await expect(page.locator("#view-chat .chat-bar .pr-badge")).toHaveCount(0);
    await expect(page.locator("#task-strip .task-prs a.pr-badge")).toHaveCount(2);
    const [tbox, tbar, strip] = [await box(page, "#composer"), await box(page, "#view-chat .chat-bar"), await box(page, "#task-strip")];
    expect(strip.y + strip.height).toBeLessThanOrEqual(tbox.y + TOL);
    expect(Math.abs(mbox.y + mbox.height - (tbox.y + tbox.height)), "bottom").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mbox.height - tbox.height), "height").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mbar.height - tbar.height), "header height").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(await box(page, "#chat-title")) - mid(tbar)), "title centre").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(await box(page, "#btn-main")) - mid(tbar)), "back centre").toBeLessThanOrEqual(TOL);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

/* ---- CON-259: a stopped thread with nothing left leaves the panel; the others fold and close with one button ---- */
const tk = (state: string) => [{ id: "k" + state, task: "do it", priority: "normal", created: 1, state, waits_for: null }];
const STOPPED = [
  { id: "t1", title: "Fix login", state: "working", sid: "thread-1", tasks: tk("running"), updated: 10 },
  { id: "t2", title: "Never started", state: "stopped", sid: null, tasks: [], updated: 10 },  // no task to continue
  { id: "t3", title: "Merged work", state: "stopped", sid: "thread-3", tasks: tk("stopped"), updated: 10, prs: [{ ...PRS[0], state: "merged" }] },
  { id: "t4", title: "All steps done", state: "stopped", sid: "thread-4", tasks: tk("stopped"), updated: 10, steps: [{ text: "Do", state: "done" }] },
  { id: "t5", title: "Half done", state: "stopped", sid: "thread-5", tasks: tk("stopped"), updated: 10, steps: [{ text: "Do", state: "done" }, { text: "Test", state: "pending" }] },
];
for (const lang of ["en", "fa"] as const) for (const width of [390, 1280]) {
  test(`CON-259 stopped threads with nothing left leave the panel; Close all stopped (${lang}, ${width}px)`, async ({ page }) => {
    await start(page, lang, width, STOPPED);
    const posts: any[] = [];
    await page.route("**/console/api/threads/control", async route => {
      posts.push(JSON.parse(route.request().postData() || "{}"));
      await route.fulfill({ json: { said: "closed" } });
    });
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    await expect(page.locator("#task-strip .task-chip")).toBeVisible();
    if (width < 1100) await page.locator("#task-strip .task-chip").click();
    const panel = page.locator(width < 1100 ? "#threads-pop" : "#threads-col");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".panel-count").first()).toHaveText(lang === "fa" ? "۲" : "2");  // Fix login and Half done
    const group = panel.locator('.thread-group[data-group="stopped"]');
    await expect(group.locator(".group-number")).toHaveText(lang === "fa" ? "۱" : "1");
    const toggle = group.locator(".thread-group-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");  // folded at first
    await toggle.click();
    await expect(group.locator(".thread-card")).toHaveCount(1);
    await expect(group.locator('.thread-card[data-thread="t5"]')).toBeVisible();
    for (const id of ["t2", "t3", "t4"]) await expect(panel.locator(`.thread-card[data-thread="${id}"]`)).toHaveCount(0);
    const close = group.locator(".thread-close-all");
    await expect(close).toHaveText(lang === "fa" ? "بستن همه‌ی متوقف‌ها" : "Close all stopped");
    const [c, g] = [(await close.boundingBox())!, (await group.boundingBox())!];
    expect(lang === "fa" ? Math.abs(g.x + g.width - (c.x + c.width)) : Math.abs(c.x - g.x), "at the start side").toBeLessThanOrEqual(TOL);
    // CON-150: it asks once, with the count; Keep, Esc and a tap outside send nothing
    const box = page.locator("dialog.thread-end");
    for (const no of ["keep", "esc", "outside"]) {
      await close.click();
      await expect(box).toContainText(lang === "fa" ? "۱ ترد متوقف" : "close for good: 1.");
      if (no === "keep") await box.getByRole("button", { name: lang === "fa" ? "نگه دار" : "Keep them" }).click();
      else if (no === "esc") await page.keyboard.press("Escape");
      else await page.mouse.click(5, 5);
      await expect(box).toHaveCount(0);
      await expect(close).toBeVisible();
    }
    expect(posts.length).toBe(0);
    await close.click();
    await box.locator("button.danger").click();
    await expect(panel.locator('.thread-group[data-group="stopped"]')).toHaveCount(0);
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toMatchObject({ sid: MAIN, title: "Half done", action: "close" });
    await expect(page.locator(".toast").last()).toContainText(lang === "fa" ? "ترد متوقف بسته شد" : "stopped threads closed");
    // read again: the closed one stays out until it changes; a new task brings it back
    await page.evaluate("loadThreads()");
    await expect(panel.locator('.thread-card[data-thread="t5"]')).toHaveCount(0);
    await page.evaluate("threadEvent({ id: 't5', state: 'working', updated: 11, tasks: [{ id: 'k2', task: 'go on', priority: 'normal', created: 2, state: 'running' }] })");
    await expect(panel.locator('.thread-card[data-thread="t5"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

/* ---- CON-150: a thread is cancelled or closed only after the page's own box says so ---- */
for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"]) for (const width of [320, 1280]) {
  test(`CON-150 Cancel of a thread and End in its chat ask first (${lang}, ${theme}, ${width}px)`, async ({ page }) => {
    const waiting = { id: "t1", title: "Fix login", state: "queued", sid: null, tasks: tk("queued"), updated: 10 };
    await start(page, lang, width, [waiting], theme);
    const posts: any[] = [];
    await page.route("**/console/api/threads/control", async route => {
      posts.push(JSON.parse(route.request().postData() || "{}"));
      await route.fulfill({ json: { said: "cancelled" } });
    });
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    await expect(page.locator("#task-strip .task-chip")).toBeVisible();
    if (width < 1100) await page.locator("#task-strip .task-chip").click();
    const panel = page.locator(width < 1100 ? "#threads-pop" : "#threads-col");
    const cancel = panel.locator('.thread-card[data-thread="t1"] .task-cancel'), box = page.locator("dialog.thread-end");
    const keep = lang === "fa" ? "نگه دار" : "Keep it", word = lang === "fa" ? "لغو کار" : "Cancel the task";
    for (const no of ["keep", "esc", "outside"]) {
      await cancel.click();
      await expect(box).toContainText("Fix login");
      await expect(box.locator("button")).toHaveText([keep, word]);
      await expect(box.getByRole("button", { name: keep })).toBeFocused();
      expect(await box.evaluate(x => x.scrollWidth <= x.clientWidth)).toBe(true);
      if (no === "keep") await box.getByRole("button", { name: keep }).click();
      else if (no === "esc") await page.keyboard.press("Escape");
      else await page.mouse.click(5, 5);
      await expect(box).toHaveCount(0);
      await expect(cancel).toBeVisible();  // the panel stays open
    }
    expect(posts.length).toBe(0);
    // the task ended while the box was open: nothing is sent
    await cancel.click();
    await page.evaluate("threadEvent({ id: 't1', state: 'done', updated: 11, tasks: [{ id: 'kqueued', task: 'do it', priority: 'normal', created: 1, state: 'done' }] })");
    await box.locator("button.danger").click();
    await expect(page.locator(".toast").last()).toContainText("Fix login");
    expect(posts.length).toBe(0);
    await page.evaluate("threadEvent({ id: 't1', state: 'queued', updated: 12, tasks: [{ id: 'kqueued', task: 'do it', priority: 'normal', created: 1, state: 'queued' }] })");
    await cancel.click();
    await box.locator("button.danger").click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toMatchObject({ sid: MAIN, title: "Fix login", action: "cancel" });
    // End in a thread's own chat closes the thread: it asks too, also when nothing runs
    await page.evaluate("window.ends = 0; const s0 = send; send = (m) => { if (m.t === 'end') window.ends++; return s0(m); }; S.mainSid = 'another'; S.title = 'Fix login'; endSession(false); 0");
    const at = page.url();
    await expect(box).toContainText("Fix login");
    await box.getByRole("button", { name: keep }).click();
    await expect(box).toHaveCount(0);
    expect(await page.evaluate("window.ends")).toBe(0);  // the chat is not ended
    expect(page.url()).toBe(at);
  });
}

for (const lang of ["fa", "en"] as const) for (const theme of ["light", "dark"]) for (const width of [360, 1280]) {
  test(`CON-413 CON-414 inspect and configure a route (${lang}, ${theme}, ${width})`, async ({ page }) => {
    const route = { model: "sonnet", engine: "claude", effort: "high", account: "work", category: "tests",
      phase: "red", reason: "tests · strong", after: ["Contract".repeat(12)], escalations: 1 };
    await start(page, lang, width, [{ ...STOPPED[0], route }], theme);
    const state = await (await page.request.get("/console/api/state")).json();
    const routing = { route_auto: true, route_missing: "standard", thread_max: 3, quota_low: 20, ranges: { quota_low: [1, 99] },
      categories: ["tests"], skills: ["tests"], route_rules: [], project_route_rules: {}, model_caps: {}, model_tiers: {} };
    await page.route("**/console/api/state*", r => r.fulfill({ json: { ...state, routing } }));
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    if (width < 1100) await page.locator("#task-strip .task-chip").click();
    const details = page.locator(width < 1100 ? "#threads-pop .route-detail" : "#threads-col .route-detail").first();
    await details.locator("summary").click();
    await expect(details).toContainText("Sonnet");  // CON-442: the readable name
    await expect(details).toContainText("work");
    await expect(details).toContainText("Contract");
    expect(await details.evaluate(x => x.scrollWidth <= x.clientWidth + 1)).toBe(true);
    await page.goto("/console/#settings/models");
    const settings = page.locator("#card-models .route-policy");
    await settings.locator("summary").first().click();
    await expect(settings.locator("[name=route_auto]")).toBeChecked();
    const posts: string[] = [];
    await page.route("**/console/api/settings", r => {
      posts.push(r.request().postData() || "");
      return r.fulfill({ json: { ...state, routing: { ...routing, route_auto: false } } });
    });
    await settings.locator("[name=route_auto]").uncheck();
    await expect.poll(() => posts.some(p => p.includes('"route_auto":false'))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}
