// Rules: CLI-26, CLI-201, CLI-202, CLI-205
// In a real browser: the console as the third product on the home page, and its part of the showcase: the picture, then
// one button to the console guide, with no demo and no empty room.
import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: "/" | "/showcase", lang: "en" | "fa", theme: "light" | "dark" = "light"): Promise<void> {
  await page.addInitScript(([l, t]) => {
    localStorage.setItem("dalan.lang", l!);
    localStorage.setItem("dalan.theme", t!);
    localStorage.setItem("dalan.consent", "required");
  }, [lang, theme]);
  await page.context().addCookies([{ name: "guest", value: "1", url: "http://localhost:4173" }]);
  await page.goto(path);
  await expect(page.locator(path === "/" ? ".hero h2" : ".from-dalan h2")).toBeVisible();
}

/** Nothing in the part is cut at an edge, and the page does not scroll sideways. */
async function fits(page: Page, part: string): Promise<void> {
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.locator(`${part} :is(h2, h3, h4, p, li, button, a.button, figure)`).evaluateAll((items, max) => items.filter(item => {
    const box = item.getBoundingClientRect();
    return box.width > 1 && (box.left < -1 || box.right > max + 1);
  }).map(item => item.className || item.textContent), width)).toEqual([]);
}

for (const lang of ["en", "fa"] as const) {
  for (const [width, columns] of [[320, 1], [390, 1], [1280, 2]] as const) {
    test(`CLI-26 CLI-201 the two product cards at ${width}px stand in ${columns} column(s), then the console part, with nothing cut (${lang})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, "/", lang);
      const cards = page.locator("#plans .product");
      await expect(cards).toHaveCount(2);
      const boxes = await cards.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
      expect(new Set(boxes.map(box => Math.round(box.top))).size).toBe(columns === 2 ? 1 : 2);
      expect(new Set(boxes.map(box => Math.round(box.width))).size).toBe(1);
      if (columns === 2) {
        // The titles, the pictures and the buttons share their lines.
        for (const part of ["h3", ".traffic", "a.button"]) {
          const tops = await cards.locator(part).evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().top)));
          expect(new Set(tops).size, part).toBe(1);
        }
      }
      // The console part is the third product: under the cards, on their edges, with the gap of the section.
      const [list, third] = await Promise.all(["#plans .cards", "#plans > .console-part"].map(name =>
        page.locator(name).evaluate(item => item.getBoundingClientRect().toJSON())));
      expect(Math.abs(third.left - list.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(third.right - list.right)).toBeLessThanOrEqual(1);
      expect(Math.abs(third.top - list.bottom - 16)).toBeLessThanOrEqual(1);
      // The phone stays inside its card, with room on both sides.
      const [part, phone] = await Promise.all([".console-part", ".console-part .phone"].map(name =>
        page.locator(name).evaluate(item => item.getBoundingClientRect().toJSON())));
      expect(phone.left - part.left).toBeGreaterThanOrEqual(16);
      expect(part.right - phone.right).toBeGreaterThanOrEqual(16);
      await fits(page, "#plans");
      await fits(page, ".console-part");
    });
  }

  test(`CLI-201 the button of the console part opens /console (${lang})`, async ({ page }) => {
    await open(page, "/", lang);
    await page.locator("#plans .console-part a.button").click();
    await expect(page).toHaveURL(/\/console$/);
  });

  for (const theme of ["light", "dark"] as const) {
    for (const width of [320, 390, 1280]) {
      test(`CLI-202 CLI-205 the showcase's console part at ${width}px: the picture, then one button, no demo and no empty room (${lang}, ${theme})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page, "/showcase", lang, theme);
        await page.locator("button.jump").click();
        await expect(page.locator(".from-dalan h2")).toBeInViewport();
        await expect(page.locator(".from-dalan")).toBeFocused();
        await expect(page.locator(".from-dalan :is(a, button, input, summary)")).toHaveCount(1);
        // All in one moment: the page still scrolls smoothly to the part.
        const [part, phone, button] = await page.evaluate(names => names.map(name => document.querySelector(name)!.getBoundingClientRect().toJSON()),
          [".from-dalan", ".from-dalan .phone", ".from-dalan a.button"]);
        // Under the picture: the gap of the part and at most the picture's own small margin; after the button: the part's padding.
        expect(button.top - phone.bottom).toBeGreaterThanOrEqual(16);
        expect(button.top - phone.bottom).toBeLessThanOrEqual(64);
        expect(part.bottom - button.bottom).toBeGreaterThanOrEqual(16);
        expect(part.bottom - button.bottom).toBeLessThanOrEqual(40);
        expect(Math.abs((button.left + button.right) - (part.left + part.right))).toBeLessThanOrEqual(2);
        await fits(page, ".from-dalan");
      });
    }
  }

  test(`CLI-202 the button of the showcase's console part opens the console guide (${lang})`, async ({ page }) => {
    await open(page, "/showcase", lang);
    await page.locator(".from-dalan").getByRole("link", { name: lang === "fa" ? "اطلاعات بیشتر" : "More information", exact: true }).click();
    await expect(page).toHaveURL(/\/guide\/console$/);
    await expect(page.locator("ol.flow")).toBeVisible();
  });

  test(`CLI-202 nothing on the screen jumps when the customers' work arrives late (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      const seen = window as unknown as { moved: number };
      seen.moved = 0;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) seen.moved += (entry as unknown as { value: number }).value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.route("**/api/public/showcase", async route => {
      await new Promise(done => setTimeout(done, 800));
      await route.continue();
    });
    await open(page, "/showcase", lang);
    await expect(page.locator(".showcase-catalog .card").first()).toBeVisible();
    await expect(page.locator(".showcase-catalog")).not.toHaveAttribute("aria-busy");
    // Two frames, so the browser has reported the last move.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.1);
  });
}
