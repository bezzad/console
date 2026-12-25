// Rules: CON-233, CON-234, CON-235
// m235 (the approved Console v2 prototype, screen by screen): the console's page in Chromium, both languages and themes.
import { expect, test, type Page } from "@playwright/test";

async function terminal(page: Page, lang: "en" | "fa", theme: "light" | "dark") {
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main", "shell:2"] } });
  });
  await page.goto("/console/#term");
  await expect(page.locator("#term-tabs .term-tab")).toHaveCount(2);
}

for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  // CON-233 + CON-234: raised tabs joined to the row under them, a status dot and x, a square + at the start, the working folder
  test(`CON-233 terminal tabs are raised and joined to the toolbar, + at the start (${lang}, ${theme})`, async ({ page }) => {
    await terminal(page, lang, theme);
    const on = page.locator("#term-tabs .term-tab.on"), off = page.locator("#term-tabs .term-tab:not(.on)");
    await expect(on.locator(".term-dot")).toHaveCount(1);
    await expect(on.locator(".icon-btn")).toHaveCount(1);
    await expect(on.locator(".term-dot")).toHaveClass(/\blive\b/);  // its stream is open
    await expect(off.locator(".term-dot")).not.toHaveClass(/\blive\b/);
    const m = await page.evaluate(() => {
      const q = (s: string) => document.querySelector(s) as HTMLElement, r = (e: HTMLElement) => e.getBoundingClientRect();
      const tab = q("#term-tabs .term-tab.on"), other = q("#term-tabs .term-tab:not(.on)"), sub = q(".term-sub"), add = q("#btn-term-new");
      const cs = getComputedStyle(tab), rtl = document.documentElement.dir === "rtl";
      return { joined: Math.abs(r(tab).bottom - r(sub).top), same: cs.backgroundColor === getComputedStyle(sub).backgroundColor,
        bottom: cs.borderBottomWidth, radius: cs.borderTopLeftRadius, otherBorder: getComputedStyle(other).borderTopColor,
        addFirst: rtl ? r(add).left >= r(tab).right : r(add).right <= r(tab).left, addSquare: Math.abs(r(add).width - r(add).height) <= 1,
        scroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
    });
    expect(m.joined).toBeLessThanOrEqual(1);
    expect(m.same).toBe(true);  // one piece with the row under it
    expect(m.bottom).toBe("0px");
    expect(m.radius).not.toBe("0px");
    expect(m.otherBorder).toBe("rgba(0, 0, 0, 0)");  // a tab that is not shown has no frame
    expect(m.addFirst).toBe(true);
    expect(m.addSquare).toBe(true);
    expect(m.scroll).toBe(true);
  });

  test(`CON-234 the toolbar shows the shells' folder, with the four tools (${lang}, ${theme})`, async ({ page }) => {
    await terminal(page, lang, theme);
    await expect(page.locator("#term-where")).toHaveText("~");
    await expect(page.locator(".term-where svg")).toHaveCount(1);
    await expect(page.locator(".term-tools .icon-btn")).toHaveCount(4);
    await expect(page.locator("#term-clear")).toBeVisible();
    await expect(page.locator("#term-copy")).toBeVisible();
    await expect(page.locator("#term-find")).toBeVisible();
    await expect(page.locator("#term-rename")).toBeVisible();
  });
}

// CON-235: the phone keys are twelve keys in two even rows of six
test.describe("CON-235 phone keys", () => {
test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });  // a touch screen: the key bar shows
test("CON-235 the phone keys are an even 6-column grid, arrows in pairs", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("dalan.lang", "en"); });
  await page.goto("/console/#term");
  const keys = page.locator(".keys .kgrid button");
  await expect(keys).toHaveCount(12);
  const grid = await page.locator(".keys .kgrid").evaluate((g) => ({ cols: getComputedStyle(g).gridTemplateColumns.split(" ").length,
    boxes: Object.fromEntries([...g.querySelectorAll("button")].map((b) => { const r = b.getBoundingClientRect(); return [(b as HTMLElement).dataset.k, { x: r.x, y: r.y, w: r.width, h: r.height }]; })) }));
  expect(grid.cols).toBe(6);
  const b = grid.boxes as Record<string, { x: number; y: number; w: number; h: number }>;
  expect(b.esc.w).toBeGreaterThan(0);  // shown on a touch screen (CON-49)
  expect(Math.abs(b.up.y - b.down.y)).toBeLessThanOrEqual(1);  // ↑ ↓ on the first row
  expect(Math.abs(b.left.y - b.right.y)).toBeLessThanOrEqual(1);  // ← → on the second
  expect(b.left.y).toBeGreaterThan(b.up.y);
  expect(Math.abs(b.esc.y - b.up.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(b.enter.y - b.left.y)).toBeLessThanOrEqual(1);
  for (const k of Object.values(b)) expect(Math.abs(k.w - b.esc.w)).toBeLessThanOrEqual(1);  // all the same width
  expect(Math.abs(b.right.x - b.down.x)).toBeLessThanOrEqual(1);
});
});
