// Rules: CON-329, CON-330, CON-331, CON-332, CON-336
// m323: beside its main session on a computer, each pane has its own usage pill in its own header (the main chat's before
// the project's gear, the thread's at its header's end), of its own engine and account; a tap opens that session's
// account menu; a limited account shows on its pill, not as header text; a refresh in one pane reaches the other. One pane
// and a phone keep the pill in the app header. Both languages and themes, a wide and a limited width. CON-332: every
// engine shows the percent used: Codex's own used, never turned into "left".
import { expect, test, type Frame, type Page } from "@playwright/test";

type Lang = "en" | "fa";
const TOL = 1;  // px, as alignment.spec.ts
const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
const soon = () => new Date(Date.now() + 2 * 3600e3).toISOString();
const win = (used: number) => ({ used, resets_at: soon() });
const CLAUDE = () => [{ name: "work", five_hour: win(30), seven_day: win(61) }, { name: "side", five_hour: win(12), seven_day: win(44) }];
let gm5 = 20;  // the Codex account's 5 hours used; a refresh reads 50
let extra: object[] = [];  // more Codex accounts for the CON-332 test
const CODEX = () => [{ name: "gm", five_hour: win(gm5), seven_day: win(40) }, ...extra];

async function start(page: Page, lang: Lang, theme: "light" | "dark", width: number) {
  gm5 = 20; extra = [];
  await page.setViewportSize({ width, height: width < 600 ? 844 : 860 });
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    body.accounts = [{ name: "pc", label: "pc", added: "", note: "" }, { name: "work", label: "Work", added: "", note: "" }, { name: "side", label: "Side", added: "", note: "" }];
    body.codex_accounts = [{ name: "pc", label: "pc", added: "", note: "", ready: true }, { name: "gm", label: "GM", added: "", note: "", ready: true },
      ...["full", "wk", "nolim"].map((name) => ({ name, label: name, added: "", note: "", ready: true }))];
    body.models = { ...body.models, codex_installed: true };
    body.account_order = { claude: [], codex: [] };
    body.switch_wait = 30;
    await route.fulfill({ json: body });
  });
  await page.route("**/console/api/usage", route => route.fulfill({ json: CLAUDE() }));
  await page.route("**/console/api/codex-usage*", route => route.fulfill({ json: CODEX() }));
  await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: MAIN, main_title: "Session one",
    threads: [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1", account: "side", engine: "claude", tasks: [] }] } }));
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
    { kind: "user", text: "fix the login" },
    { kind: "assistant", text: 'One thread.\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
}
async function split(page: Page) {
  await page.locator('#messages .thread-ref[data-thread="t1"]').click();
  const frame = page.frameLocator("#thread-pane iframe");
  await expect(frame.locator("#chat-title")).toContainText("Fix login");
  const f = page.frames().find((x) => x.url().includes("pane="))!;
  // the main chat runs Codex on gm; the thread Claude on side (its own engine and account)
  await page.evaluate("S.codexUsageAt = 0; S.engine = 'codex'; S.codexAccount = 'gm'; chatBar()");
  return { frame, f };
}
const box = async (page: Page, sel: string, frame = false) =>
  (await (frame ? page.frameLocator("#thread-pane iframe").locator(sel) : page.locator(sel)).boundingBox())!;
const mid = (b: { y: number; height: number }) => b.y + b.height / 2;
const pct = (where: Page | Frame, n: number) => where.evaluate(`L.num(${n}) + "%"`) as Promise<string>;

for (const [lang, theme, width] of [["en", "light", 1440], ["fa", "dark", 1180]] as const) {
  test(`CON-329 CON-330 CON-331 each pane has its own usage pill (${lang}, ${theme}, ${width}px)`, async ({ page }) => {
    await start(page, lang, theme, width);
    await expect(page.locator(".top #btn-usage")).toBeVisible();  // one pane: the app header keeps it
    const { frame, f } = await split(page);
    const main = page.locator("#view-chat .chat-bar #btn-usage"), thread = frame.locator("#view-chat .chat-bar #btn-usage");
    // CON-329: no pill in the app header; one in each pane's header, the main chat's before the gear
    await expect(page.locator(".top #btn-usage")).toHaveCount(0);
    await expect(main).toBeVisible();
    await expect(thread).toBeVisible();
    await expect(page.locator(".chat-actions #usage-anchor + #btn-gear")).toBeVisible();
    // each of its own engine and account: the main chat Codex gm, the thread Claude side (both used, CON-332)
    await expect(main).toHaveAttribute("title", /GM/);
    await expect(main.locator('span[data-window="five-hour"]')).toHaveText(await pct(page, 20));
    await expect(thread).toHaveAttribute("title", /Side/);
    await expect(thread.locator('span[data-window="five-hour"]')).toHaveText(await pct(f, 12));
    await expect(thread.locator('span[data-window="seven-day"]')).toHaveText(await pct(f, 44));
    // one line and height with the header's buttons; the main pill mirrors in Persian
    const [mp, gear, tp, more] = [await box(page, "#view-chat .chat-bar #btn-usage"), await box(page, "#btn-gear"), await box(page, "#view-chat .chat-bar #btn-usage", true), await box(page, "#btn-more", true)];
    expect(Math.abs(mid(mp) - mid(gear)), "main pill centre").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mp.height - gear.height), "main pill height").toBeLessThanOrEqual(TOL);
    expect(Math.abs(mid(tp) - mid(more)), "thread pill centre").toBeLessThanOrEqual(TOL);
    expect(lang === "fa" ? mp.x >= gear.x + gear.width - TOL : mp.x + mp.width <= gear.x + TOL, "before the gear").toBe(true);
    const [mbar, fbar] = [await box(page, "#view-chat .chat-bar"), await box(page, "#view-chat .chat-bar", true)];
    expect(Math.abs(mbar.height - fbar.height), "header height").toBeLessThanOrEqual(TOL);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // a tap opens that session's own account menu, inside its pane
    await thread.click();
    const pop = frame.locator("#acct-pop");
    await expect(pop).toBeVisible();
    await expect(page.locator("#acct-pop")).toBeHidden();
    await expect(pop.locator('.account-option[data-choice="side"] .selection-row')).toHaveAttribute("aria-pressed", "true");
    const [pb, pane] = [await box(page, "#acct-pop", true), (await page.locator("#thread-pane").boundingBox())!];
    expect(pb.x >= pane.x - TOL && pb.x + pb.width <= pane.x + pane.width + TOL, "the menu stays in its pane").toBe(true);
    expect(mid(pb)).toBeGreaterThan(fbar.y + fbar.height - 8);  // under the header
    // a switch there moves only the thread, once the console confirms it
    const picks: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream") && (r.postData() ?? "").includes('"account"')) picks.push(r.postData()!); });
    await pop.locator('.account-option[data-choice="work"]').click();
    await expect(thread).toHaveClass(/waiting/);
    await expect.poll(() => picks.length).toBe(1);
    await f.evaluate("onEvent({ t: 'state', account: 'work', next_account: null, busy: false, cwd: S.cwd })");
    await expect(thread).not.toHaveClass(/waiting/);
    await expect(thread).toHaveAttribute("title", /Work/);
    await expect(thread.locator('span[data-window="five-hour"]')).toHaveText(await pct(f, 30));
    await expect(main).toHaveAttribute("title", /GM/);
    expect(await page.evaluate("S.codexAccount")).toBe("gm");

    // CON-330: the thread's limit is on its pill, never as words in its header; the main pill is not limited
    const limitWords = lang === "fa" ? "به سقف مصرف رسید" : "Usage limit reached";
    await f.evaluate(`threadEvent({ id: "t1", state: "limited", limited_until: "${soon()}" })`);
    await expect(thread).toHaveClass(/limited/);
    await expect(thread.locator(".usage-limit")).toBeVisible();
    // CON-336: the reset hour beside the clock, in page digits
    await expect(thread.locator(".usage-limit .usage-reset")).toHaveText(lang === "fa" ? /[۰-۹]{2}:[۰-۹]{2}/ : /\d{2}:\d{2}/);
    await expect(thread).toHaveAttribute("aria-label", new RegExp(limitWords));
    await expect(frame.locator("#chat-thread-state")).toBeHidden();
    await f.evaluate(`S.limited = true; S.limitedUntil = "${soon()}"; chatBar()`);
    await expect(frame.locator("#chat-title .title-limit")).toHaveCount(0);
    await expect(frame.locator("#view-chat .chat-bar")).not.toContainText(limitWords);
    await expect(thread).toHaveAttribute("title", new RegExp(limitWords + ".+"));  // with its reset time
    await expect(main).not.toHaveClass(/limited/);
    expect(Math.abs(mid(await box(page, "#view-chat .chat-bar #btn-usage", true)) - mid(await box(page, "#btn-more", true))), "limited pill centre").toBeLessThanOrEqual(TOL);

    // CON-331: a refresh in the thread's menu gives the main chat's pill the same fresh numbers at once
    await page.route("**/console/api/usage/refresh", route => { gm5 = 50; return route.fulfill({ json: { claude: CLAUDE(), codex: CODEX() } }); });
    await thread.click();
    await pop.locator(".pop-refresh").click();
    await expect(main.locator('span[data-window="five-hour"]')).toHaveText(await pct(page, 50));

    // one pane again: the pill is back in the app header
    await frame.locator("#btn-main").click();
    await expect(page.locator("#thread-pane")).toBeHidden();
    await expect(page.locator(".top #btn-usage")).toBeVisible();
    await expect(page.locator("#view-chat .chat-bar #btn-usage")).toHaveCount(0);
  });
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-329 a phone keeps the pill in the app header, a thread's limit too (${lang}, 390px)`, async ({ page }) => {
    await start(page, lang, "light", 390);
    await page.locator('#messages .thread-ref[data-thread="t1"]').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await expect(page.locator(".top #btn-usage")).toBeVisible();
    await expect(page.locator("#view-chat .chat-bar #btn-usage")).toHaveCount(0);
    await expect(page.locator(".top #btn-usage")).toHaveAttribute("title", /Side/);
    await page.evaluate(`S.limited = true; S.limitedUntil = "${soon()}"; chatBar()`);
    await expect(page.locator("#chat-title .title-limit")).toBeVisible();  // CON-98: one pane keeps its title note
    await expect(page.locator(".top #btn-usage")).toHaveClass(/limited/);
    const b = (await page.locator(".top #btn-usage").boundingBox())!;
    expect(b.x >= 0 && b.x + b.width <= 390).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-332: the owner's examples: a page that showed 89% and 55% left now shows 11% and 45% used; 0 and 100 at the ends;
// no data and no limits never read as 100% (or 0%); Claude's numbers do not change. Menu, pill, card, phone.
for (const [lang, theme, width] of [["en", "light", 1280], ["fa", "dark", 390]] as const) {
  test(`CON-332 a Codex quota shows what is used, as Claude (${lang}, ${theme}, ${width}px)`, async ({ page }) => {
    gm5 = 11;
    await start(page, lang, theme, width);
    gm5 = 11; extra = [{ name: "full", five_hour: win(100), seven_day: win(0) }, { name: "wk", seven_day: win(45) }, { name: "nolim", error: "no_limits" }];
    await page.evaluate("S.codexUsageAt = Date.now()");
    await page.evaluate("loadCodexUsage(true)");
    const fa = lang === "fa", n = (v: string) => fa ? v.replace(/\d/g, (x) => "۰۱۲۳۴۵۶۷۸۹"[+x]) : v;
    const words = (v: string) => fa ? `${n(v)}٪ مصرف‌شده` : `${v}% used`;
    await page.locator("#btn-usage").click();
    const pop = page.locator("#acct-pop");
    await expect(pop).toBeVisible();
    const win2 = (choice: string, i: number) => pop.locator(`[data-choice="${choice}"] .meter.mini`).nth(i);
    const check = async (choice: string, i: number, v: number, cls: string) => {
      const m = win2(choice, i);
      await expect(m.locator("b")).toHaveText(n(String(v)) + "%");
      await expect(m).toHaveClass(new RegExp(`\\b${cls}\\b`));
      const bar = m.locator('[role="meter"]');
      await expect(bar).toHaveAttribute("aria-valuenow", String(v));
      await expect(bar).toHaveAttribute("aria-valuetext", words(String(v)));
      expect(await bar.locator("i").getAttribute("style")).toBe(`inline-size:${v}%`);
      expect(await m.getAttribute("title")).toContain(words(String(v)));
    };
    await check("codex:gm", 0, 11, "ok");   // was "89% left"
    await check("codex:gm", 1, 40, "ok");
    await check("codex:full", 0, 100, "bad");
    await check("codex:full", 1, 0, "ok");
    await check("codex:wk", 1, 45, "ok");   // was "55% left"
    await expect(win2("codex:wk", 0)).toHaveClass(/none/);  // no 5-hour data: unavailable, never 100% or 0%
    await expect(win2("codex:wk", 0)).not.toContainText(/[%٪]/);
    await expect(pop.locator('[data-choice="codex:nolim"] .meter')).toHaveCount(0);  // no limits: why, no percent
    await expect(pop.locator('[data-choice="codex:nolim"] .usage-why')).toBeVisible();
    await check("work", 0, 30, "ok");       // Claude: as before
    await check("work", 1, 61, "ok");
    await expect(pop).not.toContainText(fa ? "مانده" : " left");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    // a Codex chat's pill: 11 · 40 used, its tooltip "used"
    await page.evaluate("S.engine = 'codex'; S.codexAccount = 'gm'; chatBar()");
    const pill = page.locator("#btn-usage");
    await expect(pill.locator('span[data-window="five-hour"]')).toHaveText(n("11") + "%");
    await expect(pill.locator('span[data-window="seven-day"]')).toHaveText(n("40") + "%");
    await expect(pill).toHaveAttribute("title", new RegExp(words("11")));
    expect(await pill.getAttribute("title")).not.toContain(fa ? "مانده" : "left");
    // the AI accounts cards: the same words
    await page.goto("/console/#settings/accounts");
    const card = page.locator('#card-accounts .acct-card[data-provider="codex"][data-account="gm"]');
    await expect(card.locator(".acct-meters .meter b").first()).toHaveText(words("11"));
    await expect(page.locator('#card-accounts .acct-card[data-provider="codex"][data-account="wk"] .acct-meters .meter b').last()).toHaveText(words("45"));
    await expect(page.locator("#card-accounts")).not.toContainText(fa ? "مانده" : " left");
  });
}
