// Rules: CON-447, CON-448, CON-449, CON-450, CON-451
// m371: the plan end date the owner types for each AI account: the edit form, the card's line with the days left, and the warning.
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Asia/Tehran" });  // UTC+3:30: a day counted in UTC is wrong here around midnight

// CON-451: the agent gives these addresses (tests/console checks the defaults); the server of these tests is a fake
const PAGES = { claude: "https://claude.ai/settings/billing", codex: "https://chatgpt.com/#settings/Billing" };
type Plan = { plan_end?: string; plan_repeat?: string; has_plan?: boolean };
async function accounts(page: Page, lang: "en" | "fa", theme: "light" | "dark", plans: Record<string, Plan>, now = "2026-12-14T12:00:00+03:30", warn = 7) {
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  const acct = (name: string, label: string, note = "") => ({ name, label, added: "2026-12-01", note, ready: true, has_plan: true, plan_end: "", plan_repeat: "", ...plans[name] });
  const state = { accounts: [{ name: "pc", label: "pc", added: "", note: "" }, acct("work", "Work", "main account"), acct("home", "Home")],
    codex_accounts: [{ name: "pc", label: "pc", added: "", note: "", ready: true }, acct("side", "Side"), acct("team", "Team")], plan_warn_days: warn, plan_pages: PAGES };
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, ...state, default_account: "work", models: { ...body.models, codex_installed: true }, main_defaults: { ...body.main_defaults, engine: "claude" } } });
  });
  await page.goto("/console/#settings/accounts");
  await expect(page.locator("#card-accounts .acct-card")).toHaveCount(4);
  return state;
}
const line = (page: Page, name: string) => page.locator(`#card-accounts .acct-card[data-account="${name}"] .acct-plan`);
/** Draws the cards again at another time or with another plan of `work`. */
const at = (page: Page, now: string, plan: Plan = {}) => page.clock.setFixedTime(new Date(now)).then(() =>
  page.evaluate((p) => { Object.assign(S.st.accounts.find((a: any) => a.name === "work"), p); renderAccounts(); }, plan));

test("CON-448 the card shows the date, the days left and who entered it (en)", async ({ page }) => {
  await accounts(page, "en", "light", { work: { plan_end: "2027-01-05" }, home: { plan_end: "2026-12-30" }, side: { plan_end: "2026-12-13" } });
  await expect(line(page, "work")).toHaveText("Plan ends 5 January 2027 · 22 days left · Entered by you");
  await expect(line(page, "home")).toHaveText("Plan ends 30 December · 16 days left · Entered by you");
  await expect(line(page, "side")).toHaveText("Plan ended · 13 December · Entered by you");
  await expect(line(page, "team")).toHaveText("No end date set");
  await expect(line(page, "team")).not.toHaveClass(/\bwarn\b/);
});

test("CON-448 the card uses Persian words, digits and the Solar Hijri calendar (fa)", async ({ page }) => {
  await accounts(page, "fa", "dark", { work: { plan_end: "2027-01-05" }, home: { plan_end: "2027-03-25" }, side: { plan_end: "2026-12-13" } });
  await expect(line(page, "work")).toHaveText("پایان پلن: ۱۵ دی · ۲۲ روز مانده · واردشده توسط شما");
  await expect(line(page, "home")).toHaveText("پایان پلن: ۵ فروردین ۱۴۰۶ · ۱۰۱ روز مانده · واردشده توسط شما");
  await expect(line(page, "side")).toHaveText("پلن تمام شده · ۲۲ آذر · واردشده توسط شما");
  await expect(line(page, "team")).toHaveText("تاریخ پایان ثبت نشده");
});

test("CON-448 days are calendar days on this device, right around midnight", async ({ page }) => {
  await accounts(page, "en", "light", { work: { plan_end: "2026-12-16" } }, "2026-12-14T23:59:30+03:30");
  await expect(line(page, "work")).toContainText("2 days left");
  await at(page, "2026-12-15T00:00:30+03:30");
  await expect(line(page, "work")).toContainText("1 day left");
  await at(page, "2026-12-15T23:59:30+03:30");
  await expect(line(page, "work")).toContainText("1 day left");
  await at(page, "2026-12-16T00:00:30+03:30");
  await expect(line(page, "work")).toContainText("Plan ends 16 December · Today");
  await at(page, "2026-12-16T23:59:30+03:30");
  await expect(line(page, "work")).toContainText("Today");
  await at(page, "2026-12-17T00:00:30+03:30");
  await expect(line(page, "work")).toContainText("Plan ended");
});

test("CON-448 a repeat counts from the entered date and keeps the end of the month", async ({ page }) => {
  await accounts(page, "en", "light", { work: { plan_end: "2027-01-31", plan_repeat: "month" } }, "2027-01-31T12:00:00+03:30");
  await expect(line(page, "work")).toContainText("Plan ends 31 January · Today");
  const next = async (now: string, plan: Plan, text: string) => {
    await at(page, now + "T12:00:00+03:30", plan);
    await expect(line(page, "work")).toContainText("Next end by the repeat: " + text);
    await expect(line(page, "work")).not.toContainText(/renewed|Plan ended/i);
  };
  const month = { plan_end: "2027-01-31", plan_repeat: "month" }, year = { plan_end: "2024-02-29", plan_repeat: "year" };
  await next("2027-02-01", month, "28 February · 27 days left");
  await next("2027-02-28", month, "28 February · Today");
  await next("2027-03-01", month, "31 March · 30 days left");
  await next("2027-04-30", month, "30 April · Today");
  await next("2028-02-01", month, "29 February · 28 days left");
  await next("2027-12-31", month, "31 December · Today");
  await next("2027-02-27", year, "28 February · 1 day left");
  await next("2027-03-01", year, "29 February 2028 · 365 days left");
  await next("2026-12-14", { plan_end: "2025-12-14", plan_repeat: "year" }, "14 December · Today");
  await next("2026-12-15", { plan_end: "2025-12-14", plan_repeat: "year" }, "14 December 2027 · 364 days left");
});

test("CON-449 the warning starts on its day with words and an icon, and 0 turns it off", async ({ page }) => {
  await accounts(page, "en", "light", { work: { plan_end: "2026-12-22" }, side: { plan_end: "2026-12-13" } });
  const work = line(page, "work");
  await expect(work).toContainText("8 days left");
  await expect(work).not.toHaveClass(/\bwarn\b/);
  await expect(work).not.toContainText("Ends soon");
  const quiet = await work.evaluate((e) => ({ color: getComputedStyle(e).color, icon: e.querySelector("svg")!.innerHTML }));
  await at(page, "2026-12-15T00:01:00+03:30");
  await expect(work).toHaveText("Ends soon · Plan ends 22 December · 7 days left · Entered by you");
  await expect(work).toHaveClass(/\bwarn\b/);
  const warned = await work.evaluate((e) => ({ color: getComputedStyle(e).color, icon: e.querySelector("svg")!.innerHTML }));
  expect(warned.color).not.toBe(quiet.color);
  expect(warned.icon).not.toBe(quiet.icon);
  await expect(line(page, "side")).toHaveClass(/\bwarn\b/);

  const posted: unknown[] = [];
  await page.route("**/console/api/settings", (route) => { const body = route.request().postDataJSON(); posted.push(body); return route.fulfill({ json: body }); });
  const days = page.locator('#card-accounts input[name="plan_warn_days"]');
  await expect(days).toHaveValue("7");
  await days.fill("61"); await days.blur();
  expect(posted).toEqual([]);
  await days.fill("0"); await days.blur();
  await expect(work).toHaveText("Plan ends 22 December · 7 days left · Entered by you");
  await expect(work).not.toHaveClass(/\bwarn\b/);
  await expect(line(page, "side")).toContainText("Plan ended");
  await expect(line(page, "side")).not.toHaveClass(/\bwarn\b/);
  expect(posted).toEqual([{ plan_warn_days: 0 }]);
});

for (const [lang, engine, name] of [["en", "accounts", "work"], ["fa", "codex-accounts", "side"]] as const) {
  test(`CON-447 the edit form sets, changes and clears the date and the repeat (${lang}, ${engine})`, async ({ page }) => {
    const state = await accounts(page, lang, "light", {});
    const key = engine === "accounts" ? "accounts" : "codex_accounts", posted: any[] = [];
    await page.route(`**/console/api/${engine}/edit`, (route) => {
      const { name, ...body } = route.request().postDataJSON(); posted.push(body);
      return route.fulfill({ json: { [key]: state[key].map((a) => a.name === name ? { ...a, ...body } : a) } });
    });
    const card = page.locator(`#card-accounts .acct-card[data-account="${name}"]`), form = page.locator("#card-accounts form.edit-form");
    const date = form.locator('[name="plan_end"]'), repeat = form.locator('[name="plan_repeat"]');
    await card.locator("button.edit-account").click();
    await expect(date).toHaveValue("");
    await expect(repeat).toBeDisabled();  // no date: nothing repeats
    await expect(repeat.locator("option")).toHaveText(lang === "en" ? ["None", "Monthly", "Yearly"] : ["ندارد", "ماهانه", "سالانه"]);
    await date.fill("2027-01-05");
    await repeat.selectOption("month");
    if (lang === "fa") await expect(form).toContainText("به تقویم شمسی: ۱۵ دی");
    else await expect(form).toContainText("Choose None if you renew by hand");
    // the usage refresh neither takes the focus nor what was typed
    await date.focus();
    await page.evaluate(async () => { await loadUsage(true); await loadCodexUsage(true); });
    await expect(date).toBeFocused();
    await form.locator("button[type=submit]").click();
    await expect(line(page, name)).toContainText(lang === "en" ? "5 January 2027" : "۱۵ دی");
    // open it again: both are there; clear the date
    await card.locator("button.edit-account").click();
    await expect(date).toHaveValue("2027-01-05");
    await expect(repeat).toHaveValue("month");
    await date.focus();
    await page.keyboard.press("Backspace");  // one part of the date is empty while the owner types it again
    await expect(date).toHaveValue("");
    await expect(repeat).toHaveValue("month");
    await form.locator(".plan-date button").click();
    await expect(date).toHaveValue("");
    await expect(repeat).toHaveValue("");
    await form.locator("button[type=submit]").click();
    await expect(line(page, name)).toHaveText(lang === "en" ? "No end date set" : "تاریخ پایان ثبت نشده");
    expect(posted.map((p) => [p.plan_end, p.plan_repeat])).toEqual([["2027-01-05", "month"], ["", ""]]);
  });
}

for (const [lang, words, help] of [["en", "See the plan on the site", "same account"], ["fa", "دیدن پلن در سایت", "همین حساب"]] as const)
  test(`CON-450 CON-451 a card and its form open the provider's own plan page in a new tab (${lang})`, async ({ page, context }) => {
    await accounts(page, lang, "light", { team: { has_plan: false } });  // team is signed in with an API key
    const link = (name: string) => page.locator(`#card-accounts .acct-card[data-account="${name}"] a.plan-page`);
    for (const [name, url] of [["work", PAGES.claude], ["home", PAGES.claude], ["side", PAGES.codex]] as const) {
      await expect(link(name)).toHaveText(words);
      await expect(link(name)).toHaveAttribute("href", url);  // the setting as it is: no name, email or token
      await expect(link(name)).toHaveAttribute("target", "_blank");
      await expect(link(name)).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link(name)).toHaveClass(/\bbutton small out\b/);
      await expect(link(name).locator("svg.icon-out")).toHaveCount(1);
    }
    await expect(link("team")).toHaveCount(0);
    await expect(page.locator("#card-accounts .plan-page-note")).toContainText(help);

    // the form: the page of the account in it, and none without a plan
    const inForm = page.locator("#card-accounts form.edit-form a.plan-page");
    const edit = (name: string) => page.locator(`#card-accounts .acct-card[data-account="${name}"] button.edit-account`).click();
    await edit("work");
    await expect(inForm).toHaveAttribute("href", PAGES.claude);
    await expect(page.locator("#card-accounts form.edit-form")).toContainText(help);
    await edit("side");
    await expect(inForm).toHaveAttribute("href", PAGES.codex);
    await edit("team");
    await expect(inForm).toHaveCount(0);

    // a press opens the page in another tab and leaves the console where it was
    await context.route(/^https:\/\/(claude\.ai|chatgpt\.com)\//, (route) => route.fulfill({ contentType: "text/html", body: "plan" }));
    const here = page.url(), tab = context.waitForEvent("page");
    await link("side").click();
    await expect(await tab).toHaveURL(PAGES.codex);
    expect(page.url()).toBe(here);

    // no address: no button and no line
    await page.evaluate(() => { S.st.plan_pages = { claude: "", codex: "" }; renderAccounts(); });
    await expect(page.locator("#card-accounts .acct-card a.plan-page")).toHaveCount(0);
    await expect(page.locator("#card-accounts .plan-page-note")).toHaveCount(0);
  });

// the pictures for the review: every state of the line and the open form, in both languages and themes, on a phone and a computer
for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) for (const width of [320, 390, 1280])
  test(`CON-447 CON-448 CON-449 the card and the form fit the screen (${lang}, ${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1400 });
    await accounts(page, lang, theme, { work: { plan_end: "2027-01-05" }, home: { plan_end: "2026-12-17" }, side: { plan_end: "2026-11-20", plan_repeat: "month" }, team: {} });
    await expect(line(page, "work")).toBeVisible();
    await page.locator("#card-accounts").screenshot({ path: `test-results/session-card/plan-cards-${lang}-${theme}-${width}.png`, animations: "disabled" });
    await page.locator('#card-accounts .acct-card[data-account="work"] button.edit-account').click();
    const form = page.locator("#card-accounts form.edit-form");
    await form.screenshot({ path: `test-results/session-card/plan-form-${lang}-${theme}-${width}.png`, animations: "disabled" });
    const m = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const f = r("#card-accounts form.edit-form"), d = r("#card-accounts .plan-date"), i = r('#card-accounts [name="plan_end"]'), b = r("#card-accounts .plan-date button");
      return { page: document.documentElement.scrollWidth <= document.documentElement.clientWidth, inside: d.left >= f.left && d.right <= f.right,
        centre: Math.abs(i.y + i.height / 2 - b.y - b.height / 2),
        // CON-450: every plan page button starts on its plan line's edge, whole and inside its card
        pages: [...document.querySelectorAll("#card-accounts .acct-card")].map((c) => {
          const a = c.querySelector("a.plan-page")!, x = a.getBoundingClientRect(), y = c.querySelector(".acct-plan")!.getBoundingClientRect(), z = c.getBoundingClientRect();
          return { edge: Math.abs(getComputedStyle(c).direction === "rtl" ? x.right - y.right : x.left - y.left), whole: a.scrollWidth <= a.clientWidth && x.left >= z.left && x.right <= z.right, high: x.height };
        }) };
    });
    expect(m.page).toBe(true);
    expect(m.inside).toBe(true);
    expect(m.centre).toBeLessThanOrEqual(1);
    expect(m.pages).toHaveLength(4);
    for (const p of m.pages) { expect(p.edge).toBeLessThanOrEqual(1); expect(p.whole).toBe(true); expect(p.high).toBe(32); }
  });
