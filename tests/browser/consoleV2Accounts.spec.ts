// Rules: CON-321, CON-303, CON-302, CON-301, CON-239, CON-240, CON-241, CON-242
// m235 sections J and K: AI accounts (one grid of Claude and Codex cards, never the machine's own sign-in (CON-302), in the owner's order (CON-303), a grey tag and Add AI account, the add form a
// card under the grid, a footer note on quotas), both languages.
import { expect, test, type Page } from "@playwright/test";

async function accounts(page: Page, lang: "en" | "fa", theme: "light" | "dark") {
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    body.accounts = [{ name: "pc", label: "pc", added: "", note: "" }, { name: "work", label: "Work", added: "2026-12-01", note: "main account" }];
    body.default_account = "work";
    body.models = { ...body.models, codex_installed: true };
    body.codex_accounts = [{ name: "pc", label: "pc", added: "", note: "", ready: true }, { name: "side", label: "Side", added: "2026-12-04", note: "", ready: true },
      { name: "gm", label: "GM", added: "2026-12-05", note: "", ready: true }];
    body.default_codex_account = "gm";
    body.main_defaults = { ...body.main_defaults, engine: "claude" };  // CON-321: the one default is Claude's (work)
    body.account_order = { claude: [], codex: [] };
    await route.fulfill({ json: body });
  });
  await page.goto("/console/#settings/accounts");
  await expect(page.locator("#card-accounts .acct-card")).toHaveCount(3);
}

for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-239 CON-302 CON-321 Claude and Codex accounts are cards of one grid, no machine sign-in, with their provider, note, reset and default (${lang}, ${theme})`, async ({ page }) => {
    await accounts(page, lang, theme);
    const grid = page.locator("#card-accounts .acct-grid");
    await expect(grid.locator(".acct-card")).toHaveCount(3);
    await expect(grid.locator('.acct-card[data-account="pc"]')).toHaveCount(0);  // CON-302
    await expect(page.locator("#card-accounts")).not.toContainText("This PC");
    await expect(page.locator('#set-home .set-row[data-page="codex"]')).toHaveCount(0);  // no "Codex accounts ›" row
    await page.evaluate(() => { S.usage = [{ name: "work", five_hour: { used: 30, resets_at: new Date(Date.now() + 2 * 3600e3).toISOString() }, seven_day: { used: 60, resets_at: new Date(Date.now() + 3 * 86400e3).toISOString() } }]; renderAccounts(); });
    const work = grid.locator('.acct-card[data-provider="claude"][data-account="work"]');
    await expect(work.locator(".acct-mark svg")).toHaveCount(1);  // the provider's icon
    await expect(work.locator(".acct-name small")).toHaveText("Claude · work");
    await expect(work.locator(".acct-note")).toContainText("main account");
    await expect(work.locator(".acct-meters .meter")).toHaveCount(2);
    await expect(work.locator(".acct-meters")).toContainText(lang === "en" ? "Resets in" : "شروع دوباره تا");
    await expect(work.locator(".badge")).toHaveText(lang === "en" ? "Default" : "پیش‌فرض");
    // CON-239: the tick of the default account is readable on the brand circle; the other circles are empty
    const tick = (card: ReturnType<typeof grid.locator>) => card.locator(".acct-check").evaluate(circle => ({
      tick: getComputedStyle(circle.querySelector("svg")!).color, circle: getComputedStyle(circle).color }));
    const chosen = await tick(work);
    expect(chosen.tick).toBe(chosen.circle);
    expect((await tick(grid.locator(".acct-card:not(.on)").first())).tick).toBe("rgba(0, 0, 0, 0)");
    await expect(work.locator("button.edit-account")).toHaveCount(1);
    const side = grid.locator('.acct-card[data-provider="codex"][data-account="side"]');
    await expect(side.locator(".acct-name small")).toHaveText("Codex · side");
    // CON-301, CON-332: a Codex card shows what is used of its own quota, as Claude; no data is not 0
    await page.evaluate(() => { S.codexUsage = [{ name: "side", five_hour: { used: 4, resets_at: new Date(Date.now() + 3600e3).toISOString() }, seven_day: { used: 100, resets_at: new Date(Date.now() + 86400e3).toISOString() } }, { name: "gm", error: "unsupported" }]; renderAccounts(); });
    await expect(side.locator(".acct-meters .meter")).toHaveCount(2);
    await expect(side.locator(".acct-meters .meter b").first()).toHaveText(lang === "en" ? "4% used" : "۴٪ مصرف‌شده");
    await expect(side.locator(".acct-meters .meter b").nth(1)).toHaveText(lang === "en" ? "100% used" : "۱۰۰٪ مصرف‌شده");
    await expect(side.locator(".acct-meters .meter").first()).toHaveClass(/\bok\b/);
    await expect(side.locator(".acct-meters .meter").nth(1)).toHaveClass(/\bbad\b/);
    await expect(side.locator('.acct-meters .meter [role="meter"]').nth(1)).toHaveAttribute("aria-valuenow", "100");
    await expect(side.locator(".acct-limit")).toBeVisible();
    await expect(work.locator(".acct-meters .meter b").first()).toHaveText(lang === "en" ? "30% used" : "۳۰٪ مصرف‌شده");  // Claude: used
    const gm = grid.locator('.acct-card[data-provider="codex"][data-account="gm"]');
    await expect(gm.locator(".meter")).toHaveCount(0);
    await expect(gm.locator(".usage-why")).toBeVisible();
    await expect(side.locator("button.edit-account")).toHaveCount(1);
    // CON-321: one default for both engines, like a radio button: gm is Codex's saved account but not the default
    await expect(grid.locator(".acct-card.on")).toHaveCount(1);
    await expect(work).toHaveClass(/\bon\b/);
    await expect(grid.locator(".badge")).toHaveCount(1);
    await expect(grid.locator('input[type="radio"]')).toHaveCount(3);
    expect(await grid.locator('input[type="radio"]').evaluateAll((els) => new Set(els.map((e) => (e as HTMLInputElement).name)).size)).toBe(1);
    // a tap anywhere on a Codex card makes it the one default: the Claude card loses its pill
    const posted: unknown[] = [];
    await page.route("**/console/api/settings", (route) => { posted.push(route.request().postDataJSON()); return route.fulfill({ json: { default_codex_account: "side" } }); });
    await side.locator(".acct-pick").click();
    await expect(side).toHaveClass(/\bon\b/);
    await expect(work).not.toHaveClass(/\bon\b/);
    await expect(grid.locator(".badge")).toHaveCount(1);
    await expect(side.locator(".badge")).toHaveText(lang === "en" ? "Default" : "پیش‌فرض");
    expect(posted).toEqual([{ default_codex_account: "side" }]);
    expect(await page.evaluate(() => S.st.main_defaults.engine)).toBe("codex");
    // and back: a Claude card takes it again
    await page.unroute("**/console/api/settings");
    await page.route("**/console/api/settings", (route) => route.fulfill({ json: { default_account: "work" } }));
    await work.locator(".acct-pick").click();
    await expect(work).toHaveClass(/\bon\b/);
    await expect(side).not.toHaveClass(/\bon\b/);
    await expect(grid.locator(".badge")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test(`CON-303 the owner orders the accounts with the grip: drag and arrow keys, one order per engine (${lang}, ${theme})`, async ({ page }) => {
    await accounts(page, lang, theme);
    const saved: unknown[] = [];
    await page.route("**/console/api/settings", async (route) => {
      const body = route.request().postDataJSON();
      saved.push(body.account_order);
      await route.fulfill({ json: { account_order: { claude: [], codex: [], ...body.account_order } } });
    });
    const grid = page.locator("#card-accounts .acct-grid");
    const order = (p: string) => grid.locator(`.acct-card[data-provider="${p}"]`).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.account));
    expect(await order("codex")).toEqual(["side", "gm"]);
    await expect(grid.locator('.acct-card[data-provider="claude"] .grip')).toHaveCount(0);  // one Claude account: nothing to move
    const gmGrip = grid.locator('.acct-card[data-account="gm"] .grip');
    await expect(gmGrip).toHaveAttribute("aria-label", lang === "en" ? "Move GM" : "جابه‌جا کردن GM");
    const picked = await grid.locator(".acct-card.on").getAttribute("data-account");  // CON-321: the one default
    // the keyboard: ↑ moves gm one place up, keeps the focus, saves only the Codex order, says the place
    await gmGrip.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => order("codex")).toEqual(["gm", "side"]);
    expect(saved).toEqual([{ codex: ["gm", "side"] }]);
    await expect(page.locator(".toast").last()).toContainText(lang === "en" ? "place 1 of 2" : "جای ۱ از ۲");
    await expect(grid.locator('.acct-card[data-account="gm"] .grip')).toBeFocused();
    await expect(grid.locator(".acct-card.on")).toHaveAttribute("data-account", picked!);  // the grip never picks
    // a drag with the mouse puts it back
    const from = await grid.locator('.acct-card[data-account="gm"] .grip').boundingBox();
    const to = await grid.locator('.acct-card[data-account="side"]').boundingBox();
    await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 8 });
    await page.mouse.move(to!.x + to!.width - 4, to!.y + to!.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => order("codex")).toEqual(["side", "gm"]);
    expect(saved.at(-1)).toEqual({ codex: ["side", "gm"] });
    await expect(page.locator(".toast").filter({ hasText: lang === "en" ? "place 2 of 2" : "جای ۲ از ۲" })).toBeVisible();  // its answer is in
    // a name with no account is ignored and a new account comes last
    await page.evaluate(() => { S.st.account_order = { claude: [], codex: ["gone", "gm"] }; renderAccounts(); });
    expect(await order("codex")).toEqual(["gm", "side"]);
    // a refused save puts the old order back
    await page.unroute("**/console/api/settings");
    await page.route("**/console/api/settings", (route) => route.fulfill({ status: 400, json: { error: "no" } }));
    await grid.locator('.acct-card[data-account="side"] .grip').focus();
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".toast.error").last()).toContainText("no");
    await expect.poll(() => order("codex")).toEqual(["gm", "side"]);
  });

  test(`CON-240 the head is a grey tag and Add AI account, no refresh and no long text (${lang}, ${theme})`, async ({ page }) => {
    await accounts(page, lang, theme);
    const head = page.locator("#card-accounts .acct-toolbar");
    await expect(head.locator(".tag-grey")).toHaveText(lang === "en" ? "Default for new conversations" : "پیش‌فرض برای گفت‌وگوهای جدید");
    await expect(head.locator("button")).toHaveCount(1);
    await expect(head.locator("button")).toContainText(lang === "en" ? "Add AI account" : "افزودن حساب هوش مصنوعی");
    const tag = await head.locator(".tag-grey").evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, color: c.color, border: c.borderTopWidth }; });
    expect(tag.border).toBe("1px");
    expect(tag.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(await page.locator("#card-accounts").innerText()).not.toMatch(/New sessions start on the default account|سشن‌های جدید با اکانت پیش‌فرض/);
    // tag and button on one centre line
    const dy = await head.evaluate((h) => { const a = h.querySelector(".tag-grey")!.getBoundingClientRect(), b = h.querySelector("button")!.getBoundingClientRect(); return Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)); });
    expect(dy).toBeLessThanOrEqual(1);
  });

  test(`CON-241 Add AI account is a card under the grid in two columns (${lang}, ${theme})`, async ({ page }) => {
    await accounts(page, lang, theme);
    await page.locator("#card-accounts .add-account").click();
    const form = page.locator("#card-accounts form.add-form:not(.edit-form)");
    await expect(form).toBeVisible();
    const m = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const g = r("#card-accounts .acct-grid"), f = r("#card-accounts form.add-form:not(.edit-form)");
      const n = r('#card-accounts form.add-form [name="name"]'), l = r('#card-accounts form.add-form [name="label"]');
      return { under: f.top >= g.bottom - 1, same: Math.abs(n.y - l.y) <= 1, apart: Math.abs(n.x - l.x) > 100 };
    });
    expect(m.under).toBe(true);
    expect(m.same).toBe(true);  // name and display name side by side
    expect(m.apart).toBe(true);
    await expect(form.locator('[name="token"]')).toBeVisible();  // Claude: its token
    await form.locator('select[name="provider"]').selectOption("codex");
    await expect(form.locator('[name="token"]')).toBeHidden();
    await expect(form.locator('select[name="way"]')).toBeVisible();
    await expect(page.locator("#card-accounts .set-foot-note")).toBeVisible();
  });

  test(`CON-242 a footer note explains the quotas, after the grid (${lang}, ${theme})`, async ({ page }) => {
    await accounts(page, lang, theme);
    const note = page.locator("#card-accounts .set-foot-note");
    await expect(note).toContainText(lang === "en" ? "5-hour and weekly" : "پنج‌ساعته و هفتگی");
    const after = await page.evaluate(() => document.querySelector("#card-accounts .acct-grid")!.getBoundingClientRect().bottom <= document.querySelector("#card-accounts .set-foot-note")!.getBoundingClientRect().top + 1);
    expect(after).toBe(true);
  });
}
