// Rules: CON-244, CON-245, CON-246, CON-255
// m235 sections L, O, Q, R: Token history filter rows, Devices and Language without extra text, the Console hero and its buttons.
import { expect, test, type Page } from "@playwright/test";

const seed = (page: Page, lang: string, theme: string) =>
  page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);

for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-244 token history filters are three labelled chip rows (${lang}, ${theme})`, async ({ page }) => {
    await seed(page, lang, theme);
    const now = Math.floor(Date.now() / 1000);
    const sources = [{ source: "console", processed: 60_000, sessions: 2 }, { source: "cli", processed: 10_000, sessions: 1 }];
    await page.route("**/console/api/usage/history*", route => route.fulfill({ json: { days: 30, engine: "all", source: "all", from: now - 30 * 86400, sources,
      total: { input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000, sessions: 3 },
      engines: [{ engine: "claude", input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000, sessions: 3 }],
      models: [{ model: "claude-opus-5-5", engine: "claude", input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000 }],
      series: Array.from({ length: 30 }, (_, i) => ({ at: now - (30 - i) * 86400, claude: 1000, codex: 0 })),
      by_day: [{ day: "2026-12-09", claude: 70_000, codex: 0, processed: 70_000 }] } }));
    await page.goto("/console/#settings/tokens");
    const rows = page.locator("#card-tokens .hist-tools .hist-row");
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await expect(rows.nth(i).locator(".hist-row-label")).not.toBeEmpty();
      await expect(rows.nth(i).locator(".hist-seg")).toHaveCount(1);
    }
    const text = await page.locator("#card-tokens").innerText();
    expect(text).not.toMatch(/\b(null|undefined|NaN)\b/);
  });

  test(`CON-245 devices and language carry no extra text (${lang}, ${theme})`, async ({ page }) => {
    await seed(page, lang, theme);
    await page.goto("/console/#settings/devices");
    await expect(page.locator("#card-devices")).toBeVisible();
    await expect(page.locator("#card-devices")).not.toContainText(lang === "en" ? "The devices that can open this console." : "دستگاه‌هایی که می‌توانند این کنسول را باز کنند.");
    await page.goto("/console/#settings/language");
    await expect(page.locator("#card-language")).toBeVisible();
    await expect(page.locator("#card-language .set-foot-note")).toHaveCount(0);
    await expect(page.locator("#card-language .set-toggle svg")).toHaveCount(0);  // the dictation row has no icon
    const heads = page.locator("#card-language .set-sec-head h3");
    await expect(heads.nth(0)).toHaveText(lang === "en" ? "Interface language" : "زبان رابط کاربری");
    await expect(heads.nth(1)).toHaveText(lang === "en" ? "Dictation" : "ورودی صوتی");
  });

  test(`CON-246 the console hero and its maintenance buttons (${lang}, ${theme})`, async ({ page }) => {
    await seed(page, lang, theme);
    await page.goto("/console/#settings/console");
    await expect(page.locator("#card-console .con-hero h3")).toHaveText(lang === "en" ? "Console" : "کنسول");
    await expect(page.locator("#btn-restart svg")).toHaveCount(1);
    await expect(page.locator("#btn-hard svg")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-255: a row's action button sits under its words; the words keep the row's width, even while Check for update is busy.
for (const lang of ["en", "fa"] as const) for (const [w, hgt] of [[390, 844], [1280, 800]] as const) {
  test(`CON-255 the maintenance buttons sit under their words (${lang}, ${w}px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: hgt });
    await seed(page, lang, "light");
    await page.route("**/console/api/state", async route => {
      const body = await (await route.fetch()).json();
      await route.fulfill({ json: { ...body, can_update: true, inside_agent: true, server_version: "2.134.0" } });
    });
    let started = false;
    await page.route("**/console/api/update", async route => {
      if (route.request().method() === "POST") { started = true; await route.fulfill({ json: { state: "checking", from: "2.134.0", to: "", percent: -1, error: "" } }); return; }
      await route.fulfill({ json: started ? { state: "downloading", from: "2.134.0", to: "2.135.0", percent: 45, error: "" } : { state: "idle", from: "", to: "", percent: -1, error: "" } });
    });
    await page.goto("/console/#settings/console");
    await expect(page.locator("#btn-update")).toBeVisible();
    const measure = () => page.evaluate(() => ["#btn-restart", "#btn-hard", "#btn-update"].map(id => {
      const b = document.querySelector(id)!, row = b.closest(".set-row")!, label = row.querySelector(".set-label")!;
      const r = row.getBoundingClientRect(), l = label.getBoundingClientRect(), bb = b.getBoundingClientRect();
      const rtl = getComputedStyle(row).direction === "rtl";
      return { id, share: l.width / r.width, under: bb.top >= l.bottom - 1, startGap: Math.abs(rtl ? l.right - bb.right : bb.left - l.left),
        label: l.width, height: bb.height, inside: bb.left >= r.left - 1 && bb.right <= r.right + 1 };
    }));
    const before = await measure();
    for (const m of before) {
      expect(m.share, m.id).toBeGreaterThanOrEqual(0.6);
      expect(m.under, m.id).toBe(true);
      expect(m.startGap, m.id).toBeLessThanOrEqual(1);   // the button starts where the words start
      expect(m.inside, m.id).toBe(true);
    }
    await page.locator("#btn-update").click();
    await expect(page.locator("#btn-update")).toHaveClass(/busy/);
    await expect(page.locator("#btn-update .update-text")).toContainText("2.135.0");
    const after = await measure();
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(after[i].label - before[i].label), before[i].id).toBeLessThanOrEqual(1);
      expect(Math.abs(after[i].height - before[i].height), before[i].id).toBeLessThanOrEqual(1);
      expect(after[i].inside, before[i].id).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}
