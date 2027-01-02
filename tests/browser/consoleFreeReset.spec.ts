// Rules: CON-461, CON-462, CON-463, CON-464
// m377: the free resets of a Codex account (its card's line, the notice before the expiry, the button that uses one) and the
// button to Claude's usage page. The console here is a fake: no real reset is ever used.
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Asia/Tehran" });

const NOW = "2026-12-25T09:00:00+03:30", TODAY = "2026-12-25T11:29:00+03:30", LATER = "2027-01-02T11:29:00+03:30";
const USAGE = "https://claude.ai/settings/usage", PLANS = { claude: "https://claude.ai/settings/billing", codex: "https://chatgpt.com/#settings/Billing" };
type Resets = { count: number; expires_at?: string; redeem?: boolean } | undefined;
type Notice = { name: string; count: number; expires_at: string; keys: string[] };
interface Fake { side: Resets; used: number; notices: Notice[]; posts: { path: string; body: any }[]; answer: (body: any) => Promise<any> | any }

async function open(page: Page, lang: "en" | "fa", more: Partial<Fake> = {}, theme: "light" | "dark" = "light") {
  const fake: Fake = { side: { count: 1, expires_at: TODAY, redeem: true }, used: 62, notices: [], posts: [], answer: () => ({ outcome: "reset" }), ...more };
  await page.clock.install({ time: new Date(NOW) });
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  const acct = (name: string, label: string, has_plan = true) => ({ name, label, added: "2026-12-01", note: "", ready: true, has_plan, plan_end: "", plan_repeat: "" });
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, accounts: [acct("pc", "pc"), acct("work", "Work"), acct("key", "Key", false)], codex_accounts: [acct("pc", "pc"), acct("side", "Side"), acct("team", "Team")],
      plan_warn_days: 7, plan_pages: PLANS, usage_page_claude: USAGE, codex_reset_notice: 24, default_account: "work",
      models: { ...body.models, codex_installed: true }, main_defaults: { ...body.main_defaults, engine: "claude" } } });
  });
  const windows = (used: number) => ({ five_hour: { used, resets_at: "2026-12-25T12:00:00+03:30" }, seven_day: { used: 40, resets_at: "2026-12-29T12:00:00+03:30" }, at: NOW });
  await page.route("**/console/api/usage", route => route.fulfill({ json: [{ name: "work", ...windows(30) }, { name: "key", ...windows(10) }] }));
  await page.route("**/console/api/codex-usage*", route => route.fulfill({ json: [{ name: "side", ...windows(fake.used), ...(fake.side && { resets: fake.side }) }, { name: "team", ...windows(5) }] }));
  await page.route("**/console/api/codex-resets", route => route.fulfill({ json: { notices: fake.notices } }));
  await page.route("**/console/api/codex-resets/seen", route => {
    const body = route.request().postDataJSON(); fake.posts.push({ path: "seen", body });
    fake.notices = fake.notices.filter(n => !n.keys.every(k => body.keys.includes(k)));
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("**/console/api/codex-accounts/reset", async route => {
    const body = route.request().postDataJSON(); fake.posts.push({ path: "reset", body });
    const said = await fake.answer(body);
    return said === "abort" ? route.abort() : route.fulfill({ json: said });
  });
  await page.goto("/console/#settings/accounts");
  await expect(page.locator("#card-accounts .acct-card")).toHaveCount(4);
  await expect(card(page, "side").locator(".meter").first()).toBeVisible();
  return fake;
}
const card = (page: Page, name: string) => page.locator(`#card-accounts .acct-card[data-account="${name}"]`);
const line = (page: Page, name = "side") => card(page, name).locator(".acct-reset");
const use = (page: Page) => card(page, "side").locator("button.use-reset");
const refresh = (page: Page) => page.evaluate(() => loadCodexUsage(true));

for (const [lang, one, count, several] of [["en", "1 free reset · until 11:29", "1 free reset", "2 free resets · one until 2 January 2027 11:29"],
  ["fa", "۱ بازنشانی رایگان · تا ۱۱:۲۹", "۱ بازنشانی رایگان", "۲ بازنشانی رایگان · یکی تا ۱۲ دی ۱۱:۲۹"]] as const)
  test(`CON-461 the card says how many free resets there are and until when (${lang})`, async ({ page }) => {
    const fake = await open(page, lang);
    await expect(line(page)).toHaveText(one);
    await expect(line(page).locator("svg")).toHaveCount(1);
    for (const name of ["team", "work", "key"]) await expect(line(page, name)).toHaveCount(0);  // unknown, or Claude: nothing
    const before = await card(page, "side").locator(".acct-meters").innerText();
    fake.side = { count: 2, expires_at: LATER, redeem: true }; await refresh(page);
    await expect(line(page)).toHaveText(several);
    fake.side = { count: 1, redeem: true }; await refresh(page);
    await expect(line(page)).toHaveText(count);
    for (const none of [undefined, { count: 0, redeem: true }, { count: 1, expires_at: "2026-12-25T08:59:00+03:30", redeem: true }]) {
      fake.side = none; await refresh(page);
      await expect(line(page)).toHaveCount(0);
      await expect(use(page)).toHaveCount(0);
      expect(await card(page, "side").locator(".acct-meters").innerText()).toBe(before);
    }
  });

for (const [lang, words, two, more] of [["en", "You can use a free reset of the Codex account \u2068Side\u2069 until 11:29.", "2 free resets of the Codex account \u2068Side\u2069 expire; use the first by 11:29.", "AI accounts"],
  ["fa", "بازنشانی رایگان حساب Codex «\u2068Side\u2069» تا ۱۱:۲۹ منقضی می‌شود.", "۲ بازنشانی رایگان حساب Codex «\u2068Side\u2069» منقضی می‌شود؛ اولی ۱۱:۲۹.", "اکانت‌های AI"]] as const)
  test(`CON-462 a notice stays until it is closed and does not come back (${lang})`, async ({ page }) => {
    const fake = await open(page, lang, { notices: [{ name: "side", count: 1, expires_at: TODAY, keys: ["k1"] }] });
    const notice = page.locator("#reset-notices .reset-notice");
    await expect(notice).toHaveCount(1);
    await expect(notice.locator(".reset-notice-text")).toHaveText(words);
    await expect(page.locator("#reset-notices")).toHaveAttribute("role", "status");
    await page.clock.runFor(130_000);
    await expect(notice).toHaveCount(1);
    await page.evaluate(() => show("projects"));  // on every page of the console
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: more }).click();
    await expect(page.locator("#card-accounts")).toBeVisible();
    await notice.locator("button.icon-btn").click();
    await expect(notice).toHaveCount(0);
    expect(fake.posts).toEqual([{ path: "seen", body: { keys: ["k1"] } }]);
    await page.clock.runFor(130_000);
    await expect(notice).toHaveCount(0);
    fake.notices = [{ name: "side", count: 2, expires_at: TODAY, keys: ["k2", "k3"] }];
    await page.clock.runFor(61_000);
    await expect(notice.locator(".reset-notice-text")).toHaveText(two);
  });

test("CON-462 the hours are a setting", async ({ page }) => {
  await open(page, "en");
  const posted: unknown[] = [];
  await page.route("**/console/api/settings", route => { const body = route.request().postDataJSON(); posted.push(body); return route.fulfill({ json: body }); });
  const hours = page.locator('#card-accounts input[name="codex_reset_notice"]');
  await expect(hours).toHaveValue("24");
  await hours.fill("721"); await hours.blur();
  expect(posted).toEqual([]);
  await hours.fill("0"); await hours.blur();
  await expect.poll(() => posted).toEqual([{ codex_reset_notice: 0 }]);
  await expect(page.locator('#card-accounts input[name="plan_warn_days"]')).toHaveValue("7");
});

for (const [lang, press, done, parts] of [["en", "Use the free reset", "The limits of \u2068Side\u2069 were reset.", ["Side", "5-hour 62%", "Weekly 40%", "cannot be undone"]],
  ["fa", "استفاده از بازنشانی رایگان", "سقف مصرف حساب \u2068Side\u2069 بازنشانی شد.", ["Side", "۵ ساعته ۶۲٪", "هفتگی ۴۰٪", "برگشت ندارد"]]] as const)
  test(`CON-463 the button asks, sends one request and shows the new numbers (${lang})`, async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>(r => { release = r; });
    const fake = await open(page, lang, { answer: async () => { await gate; fake.side = undefined; fake.used = 0; return { outcome: "reset" }; } });
    await expect(use(page)).toHaveText(press);
    await use(page).click();
    const box = page.locator("dialog.modal");
    for (const part of parts) await expect(box).toContainText(part);
    await expect(box.locator("button").first()).toBeFocused();  // Cancel
    await box.locator("button").first().click();
    await expect(box).toHaveCount(0);
    expect(fake.posts).toEqual([]);
    await use(page).click();
    await box.getByRole("button", { name: press }).click();
    await expect(use(page)).toBeDisabled();
    await expect(use(page)).toHaveAttribute("aria-busy", "true");
    await page.evaluate(() => renderAccounts());  // the usage refresh draws the card again
    await expect(use(page)).toBeDisabled();
    release();
    await expect(page.locator("#toasts")).toContainText(done);
    await expect(use(page)).toHaveCount(0);
    await expect(card(page, "side").locator(".meter b").first()).toHaveText(lang === "en" ? "0% used" : "۰٪ مصرف‌شده");
    expect(fake.posts).toHaveLength(1);
    expect(fake.posts[0].body).toEqual({ name: "side", press: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), confirm: true });
  });

test("CON-463 a retry after an unknown end is the same request, and each end has its words", async ({ page }) => {
  let next: any = "abort";
  const fake = await open(page, "en", { answer: () => next });
  const go = async (said: any, words: RegExp, kind: string) => {
    next = said;
    await page.evaluate(() => document.querySelector("#toasts")!.replaceChildren());
    await use(page).click();
    await page.locator("dialog.modal").getByRole("button", { name: "Use the free reset" }).click();
    await expect(page.locator("#toasts .toast." + kind)).toHaveText(words);
    await expect(use(page)).toBeEnabled();
  };
  await go("abort", /not known.*same request/i, "error");
  await go({ outcome: "unknown" }, /not known.*same request/i, "error");
  await go({ outcome: "a new word" }, /not known/i, "error");
  await go({ outcome: "alreadyRedeemed" }, /already/i, "ok");
  await go({ outcome: "nothingToReset" }, /no limit to reset/i, "info");
  await go({ outcome: "noCredit" }, /no free reset/i, "error");
  await go({ outcome: "refused", why: "unsupported" }, /was not used/i, "error");
  await go({ outcome: "busy" }, /already running/i, "info");
  const press = fake.posts.map(p => p.body.press);
  expect(new Set(press.slice(0, 4)).size).toBe(1);
  expect(new Set(press.slice(3)).size).toBe(4);  // refused and busy did not end it: the last two are one press
});

test("CON-463 a Codex that cannot use a reset has no button", async ({ page }) => {
  await open(page, "en", { side: { count: 1, expires_at: TODAY, redeem: false } });
  await expect(line(page)).toHaveText("1 free reset · until 11:29");
  await expect(use(page)).toHaveCount(0);
});

for (const [lang, words] of [["en", "Open the usage page"], ["fa", "باز کردن صفحه‌ی مصرف"]] as const)
  test(`CON-464 a Claude card opens Claude's usage page in a new tab (${lang})`, async ({ page, context }) => {
    await open(page, lang);
    const link = (name: string) => card(page, name).locator("a.usage-page");
    await expect(link("work")).toHaveText(words);
    await expect(link("work")).toHaveAttribute("href", USAGE);
    await expect(link("work")).toHaveAttribute("target", "_blank");
    await expect(link("work")).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link("work")).toHaveClass(/\bbutton small out\b/);
    for (const name of ["key", "side", "team"]) await expect(link(name)).toHaveCount(0);
    await context.route(/^https:\/\/claude\.ai\//, route => route.fulfill({ contentType: "text/html", body: "usage" }));
    const here = page.url(), tab = context.waitForEvent("page");
    await link("work").click();
    await expect(await tab).toHaveURL(USAGE);
    expect(page.url()).toBe(here);
    await page.evaluate(() => { S.st.usage_page_claude = ""; renderAccounts(); });
    await expect(link("work")).toHaveCount(0);
    await expect(card(page, "work").locator("a.plan-page")).toHaveCount(1);
  });

// the pictures for the review: the cards, the notice and the question, in both languages and themes, on a phone and a computer
for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) for (const width of [320, 390, 1280])
  test(`CON-461 CON-462 CON-463 CON-464 everything fits the screen (${lang}, ${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, lang, { side: { count: 2, expires_at: LATER, redeem: true }, notices: [{ name: "side", count: 1, expires_at: TODAY, keys: ["k1"] }] }, theme);
    await expect(page.locator("#reset-notices .reset-notice")).toBeVisible();
    const shot = (name: string) => `test-results/session-card/free-reset-${name}-${lang}-${theme}-${width}.png`;
    await page.screenshot({ path: shot("page"), animations: "disabled" });
    const m = await page.evaluate(() => {
      const r = (e: Element) => e.getBoundingClientRect(), rtl = getComputedStyle(document.documentElement).direction === "rtl";
      const start = (e: Element) => rtl ? r(e).right : r(e).left, n = document.querySelector(".reset-notice")!;
      const mid = (e: Element) => r(e).y + r(e).height / 2, acts = [...n.querySelectorAll("button")];
      return { page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        notice: r(n).left >= 0 && r(n).right <= innerWidth && Math.abs(mid(acts[0]) - mid(acts[1])) <= 1,
        under: r(document.querySelector("#reset-notices")!).bottom <= r(document.querySelector("#app > main")!).top + 1,
        rows: [...document.querySelectorAll("#card-accounts .acct-links")].map(row => {
          const c = row.closest(".acct-card")!, items = [...row.children];
          return { edge: Math.abs(start(items[0]) - start(c.querySelector(".acct-plan")!)), whole: items.every(x => (x as HTMLElement).scrollWidth <= (x as HTMLElement).clientWidth && r(x).left >= r(c).left && r(x).right <= r(c).right),
            high: items.map(x => r(x).height), line: items.every(x => r(x).top === r(items[0]).top), n: items.length };
        }) };
    });
    expect(m.page).toBe(true); expect(m.notice).toBe(true); expect(m.under).toBe(true);
    expect(m.rows.map(x => x.n)).toEqual([2, 2, 1]);  // work: plan, usage; side: plan, use it; team: plan; key: no row
    for (const x of m.rows) { expect(x.edge).toBeLessThanOrEqual(1); expect(x.whole).toBe(true); for (const high of x.high) expect(high).toBe(32); if (width === 1280) expect(x.line).toBe(true); }
    await card(page, "side").scrollIntoViewIfNeeded();
    await page.locator("#card-accounts .acct-grid").screenshot({ path: shot("cards"), animations: "disabled" });
    await use(page).click();
    await expect(page.locator("dialog.modal")).toBeVisible();
    await page.screenshot({ path: shot("ask"), animations: "disabled" });
  });
