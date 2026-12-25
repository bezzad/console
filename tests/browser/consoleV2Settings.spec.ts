// Rules: CON-236, CON-237, CON-238, CON-308
// m235 sections H and I: the Settings frame as the approved Console v2 prototype: the menu folds on a computer, a phone's list is
// flat rows over lines, rows in a box have lines between them, Manage project is a small filled button.
import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, lang: "en" | "fa", theme: "light" | "dark", hash = "#settings") {
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.goto("/console/" + hash);
}

for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-236 the settings menu folds away on a computer and comes back, Sign out kept (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, lang, theme);
    const menu = page.locator("#set-home");
    await expect(menu.locator(".set-menu-head h2")).toBeVisible();
    await expect(menu.locator(".set-menu-head #set-collapse, .set-menu-head .set-collapse")).toHaveCount(1);
    await expect(menu.locator("#btn-signout")).toBeVisible();
    await expect(page.locator("#set-expand")).toBeHidden();
    // the head: the title and the button on one centre line, the button at the end
    const head = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const t = r(".set-menu-head h2"), b = r(".set-menu-head .set-collapse");
      return { dy: Math.abs((t.y + t.height / 2) - (b.y + b.height / 2)), end: document.documentElement.dir === "rtl" ? b.x < t.x : b.x > t.x };
    });
    expect(head.dy).toBeLessThanOrEqual(1);
    expect(head.end).toBe(true);
    await menu.locator(".set-collapse").click();
    await expect(menu).toBeHidden();
    await expect(page.locator("#set-expand")).toBeVisible();
    await expect(page.locator("#set-title")).toBeVisible();
    await page.reload();  // kept in this browser
    await expect(page.locator("#set-home")).toBeHidden();
    await page.locator("#set-expand").click();
    await expect(page.locator("#set-home")).toBeVisible();
    await expect(page.locator("#set-expand")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test.describe(`CON-237 phone settings (${lang}, ${theme})`, () => {
    test.use({ viewport: { width: 390, height: 800 } });
    test(`CON-237 the list is flat rows over lines with no box and no value; a page's back row spans the screen (${lang}, ${theme})`, async ({ page }) => {
      await open(page, lang, theme);
      const rows = page.locator("#set-home .set-menu .set-row");
      await expect(rows.first()).toBeVisible();
      const list = await page.locator("#set-home .set-menu").evaluate((el) => { const c = getComputedStyle(el); return { border: c.borderTopWidth, bg: c.backgroundColor }; });
      expect(list.border).toBe("0px");
      expect(list.bg).toBe("rgba(0, 0, 0, 0)");
      const info = await rows.evaluateAll((els) => els.map((e) => { const c = getComputedStyle(e), v = e.querySelector(".set-value") as HTMLElement | null;
        return { line: /0px -1px 0px 0px inset|inset 0px -1px/.test(c.boxShadow) || c.borderBottomWidth === "1px", h: Math.round(e.getBoundingClientRect().height), value: !!v && getComputedStyle(v).display !== "none" }; }));
      expect(info.length).toBeGreaterThan(5);
      for (const r of info) { expect(r.line).toBe(true);  // a 1px line under each row (CON-253: an inset shadow, so the words stay in the middle)
        expect(r.h).toBeGreaterThanOrEqual(58); expect(r.value).toBe(false); }
      await rows.first().click();
      const back = page.locator("#set-back");
      await expect(back).toBeVisible();
      const box = (await back.boundingBox())!;
      expect(box.x).toBeLessThanOrEqual(1);
      expect(Math.abs(box.x + box.width - 390)).toBeLessThanOrEqual(1);  // the divider runs edge to edge
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });

  test.describe(`CON-308 phone settings highlight (${lang}, ${theme})`, () => {
    test.use({ viewport: { width: 390, height: 800 } });
    test(`CON-308 a picked or hovered row lights up round, inside its line, with no tap rectangle (${lang}, ${theme})`, async ({ page }) => {
      await open(page, lang, theme);
      const rows = page.locator("#set-home .set-menu .set-row");
      await expect(rows.first()).toBeVisible();
      const look = (i: number) => rows.nth(i).evaluate((e) => {
        const c = getComputedStyle(e), b = getComputedStyle(e, "::before"), r = e.getBoundingClientRect();
        const probe = document.createElement("i"); probe.style.background = "var(--brand-soft)"; document.body.append(probe);
        const soft = getComputedStyle(probe).backgroundColor; probe.style.background = "var(--surface-2)";
        const s2 = getComputedStyle(probe).backgroundColor; probe.remove();
        return { rowBg: c.backgroundColor, tap: c.getPropertyValue("-webkit-tap-highlight-color"), bg: b.backgroundColor, radius: parseFloat(b.borderTopLeftRadius),
          radiusEnd: parseFloat(b.borderBottomRightRadius), bottomGap: r.bottom - (r.top + parseFloat(b.top) + parseFloat(b.height)), soft, s2,
          line: /inset/.test(c.boxShadow), h: Math.round(r.height) };
      });
      // the picked row (as the computer's menu marks it)
      await rows.nth(1).evaluate((e) => e.setAttribute("aria-current", "page"));
      const picked = await look(1);
      expect(picked.rowBg).toBe("rgba(0, 0, 0, 0)");  // never the whole row, square
      expect(picked.bg).toBe(picked.soft);
      expect(picked.radius).toBeGreaterThanOrEqual(8);
      expect(picked.radiusEnd).toBeGreaterThanOrEqual(8);
      expect(picked.bottomGap).toBeGreaterThanOrEqual(1);  // the line under the row stays whole
      expect(picked.line).toBe(true);
      expect(picked.h).toBeGreaterThanOrEqual(58);
      expect(["rgba(0, 0, 0, 0)", "transparent"]).toContain(picked.tap);
      // the pointer over a row
      await rows.nth(3).hover();
      const over = await look(3);
      expect(over.rowBg).toBe("rgba(0, 0, 0, 0)");
      expect(over.bg).toBe(over.s2);
      expect(over.radius).toBeGreaterThanOrEqual(8);
      // a row at rest shows nothing
      const rest = await look(5);
      expect(rest.bg).toBe("rgba(0, 0, 0, 0)");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });

  test(`CON-238 rows in a box have lines between them; Manage project is small and filled (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, lang, theme, "#settings");
    await expect(page.locator("#card-general")).toBeVisible();
    const lines = await page.locator("#card-general .set-box").first().evaluate((box) => [...box.children].slice(1).map((c) => getComputedStyle(c).borderTopWidth));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toBe("1px");
    const m = await page.locator("#btn-manage-project").evaluate((b) => { const c = getComputedStyle(b); return { h: Math.round(b.getBoundingClientRect().height), bg: c.backgroundColor }; });
    expect(m.h).toBe(32);
    expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
  });
}
