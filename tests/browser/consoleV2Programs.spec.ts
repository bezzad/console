// Rules: CON-281, CON-282, CON-283, CON-284
// Claude Code or Codex not on this PC: the home page and the Accounts page show a box with the exact line the official
// installer runs, Install (only on a press) and the download page; after the install the version shows with Update, and
// an add form that waited for the program goes on by itself. Where the installer cannot run, the box says why in one line.
import { expect, test, type Page } from "@playwright/test";

const missing = (id: string, extra = {}) => ({ found: false, path: "", version: "", can_install: true, blocked: "", job: null,
  command: id === "claude" ? "curl -fsSL https://claude.ai/install.sh | bash" : "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  page: id === "claude" ? "https://code.claude.com/docs/en/setup" : "https://learn.chatgpt.com/docs/codex/cli", ...extra });
const found = (id: string, version: string) => ({ ...missing(id), found: true, path: "/home/test/.local/bin/" + id, version });

async function fake(page: Page, lang: "en" | "fa", programs: () => object, sent: any[]) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
  await page.route("**/console/api/programs", (route) => route.fulfill({ json: programs() }));
  await page.route("**/console/api/programs/install", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { ok: true } }); });
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-281 CON-282 the home page offers Claude Code, installs it on a press and shows it ready (${lang})`, async ({ page }) => {
    const sent: any[] = [];
    let now: object = { claude: missing("claude"), codex: missing("codex") };
    await fake(page, lang, () => now, sent);
    await page.goto("/console/");
    const box = page.locator('#home-programs .program-box[data-program="claude"]');
    await expect(box).toBeVisible();
    await expect(box).toContainText("Claude Code");
    await expect(box.locator(".program-cmd")).toHaveText("curl -fsSL https://claude.ai/install.sh | bash");
    await expect(box.locator("a.button")).toHaveAttribute("href", "https://code.claude.com/docs/en/setup");
    await expect(page.locator('#home-programs [data-program="codex"]')).toHaveCount(0);  // Codex is optional: not on the home page
    expect(sent).toEqual([]);  // nothing runs by itself

    now = { claude: missing("claude", { job: { state: "running" } }), codex: missing("codex") };
    await box.locator("button.program-install").click();
    await expect.poll(() => sent).toEqual([{ id: "claude", update: false }]);
    await expect(box.locator("button.program-install")).toBeDisabled();
    now = { claude: { ...found("claude", "2.1.400"), job: { state: "ok" } }, codex: missing("codex") };
    await expect(page.locator(".toast", { hasText: "2.1.400" })).toBeVisible();
    await expect(page.locator("#home-programs")).toBeHidden();
  });

  test(`CON-283 CON-284 Accounts: a failed install says why; the add form waits for Codex and goes on; Update (${lang})`, async ({ page }) => {
    const sent: any[] = [];
    let now: object = { claude: found("claude", "2.1.400"), codex: missing("codex", { job: { state: "failed", why: "network" } }) };
    await fake(page, lang, () => now, sent);
    const adds: any[] = [];
    await page.route("**/console/api/codex-accounts/add", async (route) => { adds.push(route.request().postDataJSON()); await route.fulfill({ json: { state: "failed", error: "x" } }); });
    await page.goto("/console/#settings/accounts");
    const row = page.locator('#acct-programs .program-row[data-program="claude"]');
    await expect(row).toContainText("2.1.400");
    await expect(page.locator('#acct-programs [data-program="codex"]')).toHaveCount(0);  // missing Codex shows only when picked

    await page.locator("#card-accounts button.add-account").click();
    const form = page.locator("#card-accounts form.add-form").first();
    await form.locator('input[name="name"]').fill("side");
    await form.locator('select[name="provider"]').selectOption("codex");
    const box = form.locator('#acct-form-program .program-box[data-program="codex"]');
    await expect(box).toBeVisible();
    await expect(box.locator(".job-why")).toHaveText(lang === "en" ? "Could not reach the internet; try again later." : "به اینترنت وصل نشد؛ بعداً دوباره بزنید.");
    await expect(box.locator("a.button")).toHaveAttribute("href", "https://learn.chatgpt.com/docs/codex/cli");
    await form.locator('button[type="submit"]').click();  // Add before the program: it asks to install first, sends nothing
    expect(adds).toEqual([]);

    now = { claude: found("claude", "2.1.400"), codex: missing("codex", { job: { state: "running" } }) };
    await box.locator("button.program-install").click();
    await expect.poll(() => sent).toEqual([{ id: "codex", update: false }]);
    now = { claude: found("claude", "2.1.400"), codex: { ...found("codex", "0.150.0"), job: { state: "ok" } } };
    await expect.poll(() => adds.length).toBe(1);  // the form went on by itself
    expect(adds[0]).toMatchObject({ name: "side", way: "chatgpt" });

    now = { claude: { ...found("claude", "2.1.400"), job: { state: "running" } }, codex: found("codex", "0.150.0") };
    await row.locator("button.program-update").click();
    await expect.poll(() => sent.at(-1)).toEqual({ id: "claude", update: true });
  });

  test(`CON-118 a refused update says why, not "read the log" (${lang})`, async ({ page }) => {
    let now: object = { claude: found("claude", "2.1.354"), codex: found("codex", "0.179.0") };
    await fake(page, lang, () => now, []);
    await page.goto("/console/#settings/accounts");
    const row = page.locator('#acct-programs .program-row[data-program="claude"]');
    await expect(row).toContainText("2.1.354");
    now = { claude: { ...found("claude", "2.1.354"), job: { state: "failed", why: "refused", what: "403" } }, codex: found("codex", "0.179.0") };
    await row.locator("button.program-update").click();
    const why = lang === "en" ? "The download site refused this computer (HTTP 403). Turn on or change the connection in Settings › Network."
      : "سایت دانلود این رایانه را نپذیرفت (HTTP 403). در تنظیمات › شبکه اتصال را روشن یا عوض کنید.";
    await expect(row.locator(".job-why")).toHaveText(why);
    await expect(page.locator(".toast", { hasText: lang === "en" ? "Claude Code was not updated." : "Claude Code به‌روز نشد." })).toContainText("403");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`CON-283 where the installer cannot run, the box says why and links the download page (${lang})`, async ({ page }) => {
    const sent: any[] = [];
    await fake(page, lang, () => ({ claude: missing("claude", { can_install: false, blocked: "windows" }), codex: missing("codex") }), sent);
    await page.goto("/console/");
    const box = page.locator('#home-programs .program-box[data-program="claude"]');
    await expect(box).toContainText(lang === "en" ? "Linux and macOS only" : "فقط روی لینوکس و مک");
    await expect(box.locator("button.program-install")).toHaveCount(0);
    await expect(box.locator(".program-cmd")).toHaveCount(0);
    await expect(box.locator("a.button")).toBeVisible();
    const size = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(size).toBe(true);  // no sideways scroll on a phone
  });
}
