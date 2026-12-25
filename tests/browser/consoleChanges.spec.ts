// Rules: CON-488
import { expect, test } from "@playwright/test";

const list = Array.from({ length: 70 }, (_, i) => ({
  date: "2026-12-25", title: i === 1 ? "A very long title without a version that has to wrap on a narrow phone screen (m1)" : `Change number ${70 - i}`,
  ...(i === 1 ? {} : { version: `2.${235 - i}.0` }), fix: i === 0,
}));

for (const [lang, theme] of [["en", "light"], ["en", "dark"], ["fa", "light"], ["fa", "dark"]] as const) {
  test(`CON-488 the Changes page lists in parts (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(([language, chosen]) => {
      localStorage.setItem("dalan.lang", language);
      localStorage.setItem("dalan.theme", chosen);
    }, [lang, theme]);
    const foreign: string[] = [];
    page.on("request", request => { if (new URL(request.url()).hostname !== "localhost") foreign.push(request.url()); });
    await page.route("**/console/static/changelog.json", route => route.fulfill({ json: list }));
    await page.goto("/console/#settings");
    const row = page.locator('#set-home [data-page="changes"]');
    await expect(row).toContainText(lang === "en" ? "Changes" : "تغییرات");
    await row.click();
    const card = page.locator("#card-changes");
    const rows = card.locator(".chg-row");
    await expect(rows).toHaveCount(30);
    const first = rows.first();
    await expect(first.locator(".chg-title")).toHaveText("Change number 70");
    await expect(first.locator(".chg-title")).toHaveAttribute("dir", "ltr");
    await expect(first).toContainText("v2.235.0");
    await expect(first).toContainText(lang === "en" ? "25 Dec 2026" : "۱۴۰۵");
    await expect(first.locator(".badge")).toHaveText(lang === "en" ? "Fix" : "رفع اشکال");
    await expect(rows.nth(1)).not.toContainText("v2.");
    await expect(rows.nth(1).locator(".badge")).toHaveCount(0);
    const more = card.locator("#chg-more");
    await more.click();
    await expect(rows).toHaveCount(60);
    await more.click();
    await expect(rows).toHaveCount(70);
    await expect(more).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(foreign).toEqual([]);
  });
}

test("CON-488 a list that cannot be read says so", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/console/static/changelog.json", route => route.fulfill({ status: 404, body: "" }));
  await page.goto("/console/#settings/changes");
  await expect(page.locator("#card-changes")).toContainText("The list could not be read.");
});
