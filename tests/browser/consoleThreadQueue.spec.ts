// Rules: CON-563, CON-564, CON-565, CON-566, CON-567, CON-568, CON-569
// c26: the threads list says how many places there are and why each thread waits; the maximum is in Settings › Models. Every
// number and reason comes from the console (GET /api/threads and the stream), the page only says it in words. Both languages.
import { expect, test, type Page } from "@playwright/test";

type Lang = "en" | "fa";
const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
const RESET = new Date(Date.now() + 2 * 3600e3).toISOString();
const CAPACITY = { max: 6, parallel: true, limit: 2, room: 2, why: "room", running: 2, resting: 1, queued: 4, requests: 0, reset: RESET };
const thread = (id: string, title: string, state: string, more: object = {}) => ({ id, title, state, sid: state === "queued" || state === "blocked" ? null : "s-" + id,
  created: 1, updated: 2, tasks: [{ id: "k" + id, task: "do it", priority: "normal", created: 1, state: state === "working" ? "running" : state, waits_for: null }], ...more });
const by = (...titles: string[]) => titles.map((title, i) => ({ id: "b" + i, title }));
const THREADS = [
  thread("run", "Login page", "working"),
  thread("ci", "Release", "outside", { waits: "the checks of PR #81", waits_kind: "ci" }),
  thread("bg", "Build", "outside", { waits: "a background task of its session", waits_kind: "background" }),
  thread("bad", "Old docs", "failed"),
  thread("slots", "Next", "queued", { route: { wait: "slots", by: by("Login page", "Images") } }),
  thread("room", "Room", "queued", { route: { wait: "room", by: by("Login page"), reset: RESET } }),
  thread("full", "Pinned", "queued", { route: { wait: "capacity", pinned: true, reset: RESET, accounts: [{ engine: "claude", name: "work", why: "full", reset: RESET }] } }),
  thread("out", "Signed out", "queued", { route: { wait: "account", pinned: true, wait_why: "SERVER WORDS", accounts: [{ engine: "codex", name: "team", why: "signed_out" }] } }),
  thread("model", "Picture", "queued", { route: { wait: "refused", wait_why: "SERVER WORDS", refused: { code: "skill", name: "image" } } }),
  thread("files", "Styles", "queued", { route: { wait: "conflict", by: [{ id: "x", title: "Theme", project: "shop" }] } }),
  thread("dep", "Tests", "blocked", { route: { wait: "dependency", broken: false, by: by("Login page", "Images") } }),
  thread("broken", "Review", "blocked", { route: { wait: "dependency", broken: true, by: by("Old docs") } }),
  thread("retry", "Again", "queued", { route: { wait: "retry", reset: RESET } }),
  thread("chat", "Talk", "ready", { route: { wait: "chat" } }),
];
/** What each card must say: [thread, English, Persian]. */
const WORDS: [string, RegExp, RegExp][] = [
  ["slots", /Every place is taken by .?Login page.? and .?Images/, /همه‌ی جاها پر است: .?Login page.? و .?Images/],
  ["room", /accounts have room for 2 threads.*Login page.*Next known reset/s, /اکانت‌ها فقط برای ۲ ترد جا دارند.*Login page.*بازنشانی بعدی/s],
  ["full", /only on its own account.*work.*limit reached.*resets/is, /فقط با اکانت خودش.*work.*به سقف مصرف رسیده.*بازنشانی/s],
  ["out", /only on its own account.*team.*new sign-in/is, /فقط با اکانت خودش.*team.*ورود دوباره/s],
  ["model", /No model that is on can do this: Image generation/, /هیچ مدل روشنی این کار را بلد نیست: ساخت تصویر/],
  ["files", /same files as .?Theme.? \(shop\)/, /همان فایل‌های .?Theme.? \(shop\)/],
  ["dep", /Blocked by .?Login page.? and .?Images/, /وابسته به .?Login page.? و .?Images/],
  ["broken", /Old docs.? did not finish/, /Old docs.? به پایان نرسید/],
  ["retry", /tries again/, /دوباره تلاش می‌کند/],
  ["chat", /own chat is answering/, /گفت‌وگوی خودش در حال پاسخ است/],
  ["ci", /Waiting for CI.*the checks of PR #81/s, /منتظر CI.*the checks of PR #81/s],
  ["bg", /Waiting for its background task/, /منتظر کار پس‌زمینه‌ی خودش/],
  ["bad", /Failed/, /خطا داد/],
];

async function start(page: Page, lang: Lang, width: number, theme = "light", threads: object[] = THREADS, capacity: object | null = CAPACITY) {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
  await page.addInitScript(([l, mode]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", mode); }, [lang, theme]);
  await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: MAIN, main_title: "Session one", threads, capacity, thread_max: 6 } }));
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
  if (width < 1100) await page.locator("#task-strip .task-chip").click();
  return page.locator(width < 1100 ? "#threads-pop" : "#threads-col");
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const lang of ["en", "fa"] as const) for (const [width, theme] of [[320, "light"], [1280, "dark"]] as const) {
  test(`CON-564 CON-568 the threads list starts with the places (${lang}, ${width})`, async ({ page }) => {
    const list = await start(page, lang, width, theme), box = list.locator(".thread-places");
    await expect(box).toBeVisible();
    await expect(box.locator("dd")).toHaveText(lang === "fa" ? ["۲", "۲", "۶"] : ["2", "2", "6"]);
    await expect(box.locator("dt")).toHaveText(lang === "fa" ? ["در حال اجرا", "جای فعلی", "سقف"] : ["Running", "Places now", "Maximum"]);
    await expect(box).toContainText(lang === "fa" ? "ظرفیت اکانت‌ها" : "accounts’ room");
    await expect(box).toContainText(lang === "fa" ? "۱ ترد در انتظار است و جا نمی‌گیرد" : "1 waiting thread holds no place");
    await expect(box).toContainText(lang === "fa" ? "بازنشانی بعدی" : "Next known reset");
    expect((await box.boundingBox())!.y).toBeLessThan((await list.locator(".thread-group").first().boundingBox())!.y);
    // the three numbers share one line and one width
    const cells = await box.locator("dl > div").evaluateAll(xs => xs.map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
    expect(new Set(cells.map(String)).size).toBe(1);
    expect(await box.evaluate(x => x.scrollWidth <= x.clientWidth + 1)).toBe(true);
    expect(await fits(page)).toBe(true);
    // the maximum is one press away
    await box.locator("button").click();
    await expect(page).toHaveURL(/#settings\/models$/);
    await expect(page.locator('#card-models [name="thread_max"]')).toBeFocused();
  });

  test(`CON-565 CON-567 CON-569 every waiting thread says why (${lang}, ${width})`, async ({ page }) => {
    const list = await start(page, lang, width, theme);
    await list.locator('.thread-group[data-group="stopped"] .thread-group-toggle').click();  // folded at first (CON-259)
    for (const [id, en, fa] of WORDS) {
      const card = list.locator(`.thread-card[data-thread="${id}"]`), note = card.locator(".dependency-note");
      await expect(note, id).toHaveText(lang === "fa" ? fa : en);
      await expect(note.locator("svg").first(), `${id}: an icon, not only a color`).toBeVisible();
      // a screen reader hears the same reason with the card's name
      await expect(card.locator(".thread-card-open"), id).toHaveAttribute("aria-label", lang === "fa" ? fa : en);
      expect(await card.evaluate(x => x.scrollWidth <= x.clientWidth + 1), id).toBe(true);
    }
    await expect(list).not.toContainText("SERVER WORDS");
    await expect(list.locator('.thread-card[data-thread="files"] .dependency-note')).not.toContainText(lang === "fa" ? "بازنشانی" : "reset");
    // running, waiting for CI, queued, blocked and failed: five different words and icons
    const looks = await Promise.all(["run", "ci", "slots", "dep", "bad"].map(id => list.locator(`.thread-card[data-thread="${id}"] .thread-card-title svg`).innerHTML()));
    expect(new Set(looks).size).toBe(5);
    // what the owner can do about it
    await expect(list.locator('.thread-card[data-thread="out"] .wait-act')).toHaveText(lang === "fa" ? "اکانت‌های هوش مصنوعی" : "AI accounts");
    await expect(list.locator('.thread-card[data-thread="model"] .wait-act')).toHaveCount(1);
    await expect(list.locator('.thread-card[data-thread="slots"] .wait-act')).toHaveCount(0);  // the accounts give no more places: a higher maximum would not help
    expect(await fits(page)).toBe(true);
    await list.locator('.thread-card[data-thread="out"] .wait-act').click();
    await expect(page).toHaveURL(/#settings\/accounts$/);
  });
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-566 the places and a reason change without a reload (${lang})`, async ({ page }) => {
    const list = await start(page, lang, 390), box = list.locator(".thread-places");
    await page.evaluate(`onEvent({ t: "capacity", capacity: ${JSON.stringify({ ...CAPACITY, max: 3, limit: 3, room: 5, why: "max", running: 3, reset: null, resting: 0 })} })`);
    await expect(box.locator("dd")).toHaveText(lang === "fa" ? ["۳", "۳", "۳"] : ["3", "3", "3"]);
    await expect(box).not.toContainText(lang === "fa" ? "بازنشانی" : "reset");
    await expect(list.locator('.thread-card[data-thread="slots"] .wait-act')).toHaveCount(1);  // now the maximum holds it back
    await page.evaluate(`onEvent({ t: "thread", ...S.threads.find(x => x.id === "slots"), route: { wait: "conflict", by: [{ id: "run", title: "Login page" }] } })`);
    await expect(list.locator('.thread-card[data-thread="slots"] .dependency-note')).toContainText(lang === "fa" ? "همان فایل‌های" : "same files as");
    await page.evaluate(`onEvent({ t: "capacity", capacity: ${JSON.stringify({ ...CAPACITY, parallel: false, limit: 1, why: "serial" })} })`);
    await expect(box).toContainText(lang === "fa" ? "یکی‌یکی" : "one at a time");
    await page.evaluate(`onEvent({ t: "capacity", capacity: ${JSON.stringify({ ...CAPACITY, limit: 0, room: 0, why: "full" })} })`);
    await expect(box).toContainText(lang === "fa" ? "هیچ اکانتی جا ندارد" : "No account has room");
  });

  test(`CON-565 an older answer without reasons still shows its state (${lang})`, async ({ page }) => {
    const list = await start(page, lang, 390, "light", [thread("old", "Old", "queued")], null);
    await expect(list.locator(".thread-card")).toHaveCount(1);
    await expect(list.locator(".thread-places")).toHaveCount(0);
  });

  for (const width of [320, 1280]) test(`CON-563 the maximum of parallel threads is in Settings (${lang}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(l => localStorage.setItem("dalan.lang", l), lang);
    const state = await (await page.request.get("/console/api/state")).json();
    const defaults = { parallel: true, engine: "claude", mode: "acceptEdits", limit_warn: 90, max: 3, max_range: [1, 20] };
    await page.route("**/console/api/state*", route => route.fulfill({ json: { ...state, thread_defaults: defaults } }));
    const posts: any[] = [];
    await page.route("**/console/api/settings", route => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { ...state, thread_defaults: { ...defaults, max: posts.at(-1).thread_max } } });
    });
    await page.goto("/console/#settings/models");
    const part = page.locator('#card-models [data-part="thread"]'), max = part.locator('[name="thread_max"]');
    await expect(max).toBeVisible();  // in no closed section
    await expect(page.locator('#card-models [name="thread_max"]')).toHaveCount(1);
    await expect(max).toHaveValue("3");
    await expect(max).toHaveAttribute("min", "1");
    await expect(max).toHaveAttribute("max", "20");
    await expect(part).toContainText(lang === "fa" ? "حداکثر تردهای هم‌زمان" : "Maximum parallel threads");
    expect((await max.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect(await max.evaluate(x => parseFloat(getComputedStyle(x).fontSize))).toBeGreaterThanOrEqual(16);
    await max.fill("21");
    await max.dispatchEvent("change");
    await expect(page.locator(".toast").last()).toContainText(lang === "fa" ? "۲۰" : "20");
    expect(posts).toEqual([]);
    await expect(max).toHaveValue("3");
    await max.fill("5");
    await max.dispatchEvent("change");
    await expect.poll(() => posts).toEqual([{ thread_max: 5 }]);
    await expect(max).toHaveValue("5");
    expect(await fits(page)).toBe(true);
  });
}
