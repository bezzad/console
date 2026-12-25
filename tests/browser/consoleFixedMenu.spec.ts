// Rules: CON-275
// m283: on a computer the dock, the header and the Settings side menu stay in place while the content scrolls.
import { expect, test, type Page } from "@playwright/test";

const seed = (page: Page, lang: string) => page.addInitScript(l => localStorage.setItem("dalan.lang", l), lang);
const top = (page: Page, sel: string) => page.locator(sel).evaluate(e => Math.round(e.getBoundingClientRect().top));

for (const lang of ["en", "fa"] as const) {
  test(`CON-275 the menus keep their place while a long Settings section scrolls (${lang}, 1280px)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page, lang);
    await page.goto("/console/#settings/general");
    await expect(page.locator("#view-settings.set-wide #set-home")).toBeVisible();
    // a long section: room for the view to scroll
    await page.locator("#card-general").evaluate(card => { const d = document.createElement("div"); d.className = "e2e-spacer"; d.style.blockSize = "3000px"; card.append(d); });
    const before = { dock: await top(page, "nav.tabs"), head: await top(page, "#app > .top"), menu: await top(page, "#set-home"), card: await top(page, "#card-general") };
    const scrolled = await page.locator("#view-settings").evaluate(v => { v.scrollTop = v.scrollHeight; return v.scrollTop; });
    expect(scrolled).toBeGreaterThan(1000);
    expect(await top(page, "#card-general")).toBeLessThan(before.card - 1000);  // the content moved
    expect(await top(page, "nav.tabs")).toBe(before.dock);
    expect(await top(page, "#app > .top")).toBe(before.head);
    expect(await top(page, "#set-home")).toBe(before.menu);
    // the menu is the view's visible height, its last row on the screen
    const [menu, view] = await Promise.all([page.locator("#set-home").boundingBox(), page.locator("#view-settings").boundingBox()]);
    expect(Math.abs(menu!.y + menu!.height - (view!.y + view!.height))).toBeLessThanOrEqual(1);
    // nothing can scroll the area that holds the views
    expect(await page.locator("main").evaluate(m => { m.scrollTop = 200; return m.scrollTop; })).toBe(0);
  });

  test(`CON-275 a phone keeps its bottom bar and one-column Settings (${lang}, 390px)`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, lang);
    await page.goto("/console/#settings");
    await expect(page.locator("#set-home")).toBeVisible();
    await expect(page.locator("#view-settings")).not.toHaveClass(/set-wide/);
    const bar = await page.locator("nav.tabs").boundingBox();
    expect(bar!.y + bar!.height).toBeGreaterThan(844 - 120);  // still at the bottom
    await page.locator("#view-settings").evaluate(v => { v.scrollTop = v.scrollHeight; });
    const after = await page.locator("nav.tabs").boundingBox();
    expect(Math.round(after!.y)).toBe(Math.round(bar!.y));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}
