// Rules: CON-483 CON-484
import { expect, test } from "@playwright/test";

const entry = (event: string, text = "") => ({ t: "2026-12-12T05:00:00Z", event, text });

for (const [lang, theme] of [["en", "light"], ["en", "dark"], ["fa", "light"], ["fa", "dark"]] as const) {
  test(`CON-483 CON-484 activity log pages, follows and confirms clear (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(([language, chosenTheme]) => {
      localStorage.setItem("dalan.lang", language);
      localStorage.setItem("dalan.theme", chosenTheme);
    }, [lang, theme]);
    const initial = Array.from({ length: 32 }, (_, i) => entry(`recent_event_${i}`, "a".repeat(160)));
    let reads = 0, clears = 0, live = false, clearing = false, olderReads = 0;
    await page.route("**/console/api/audit**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/clear")) {
        clears++;
        clearing = true;
        await route.fulfill({ json: { ok: true } });
        return;
      }
      reads++;
      if (url.pathname.endsWith("/audit")) {
        await route.fulfill({ json: initial });
        return;
      }
      if (clearing) {
        await route.fulfill({ json: {
          entries: [entry("audit_cleared", "owner")], before: null, after: "cleared", reset: true,
        } });
      } else if (url.searchParams.has("before")) {
        olderReads++;
        await route.fulfill({ json: { entries: [entry("oldest_event")], before: null, after: "older-end" } });
      } else if (url.searchParams.has("after")) {
        const send = live && url.searchParams.get("after") !== "live";
        await route.fulfill({ json: { entries: send ? [entry("new_live_event")] : [], before: null,
          after: live ? "live" : "tail" } });
      } else {
        await route.fulfill({ json: { entries: initial, before: "older", after: "tail" } });
      }
    });
    try {
      await page.goto("/console/#settings/console");
      const row = page.locator('#card-console [data-page="log"]');
      await expect(row).toBeVisible();
      await expect(page.locator("#card-console .con-log-lines")).toHaveCount(0);
      expect(reads).toBe(0);
      await row.click();
      const card = page.locator("#card-log");
      const log = card.getByRole("region", { name: lang === "en" ? "Activity log" : /فعالیت/ });
      await expect(log).toContainText("recent_event_31");
      const exportButton = card.getByRole("button", { name: lang === "en" ? "Export" : /خروجی/ });
      await expect(exportButton).toBeVisible();
      const download = page.waitForEvent("download");
      await exportButton.click();
      expect((await download).suggestedFilename()).toMatch(/^dalan-console-log-.*\.txt$/);
      expect(await log.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const anchor = log.getByText(/recent_event_15 /);
      await anchor.evaluate(el => el.scrollIntoView({ block: "center" }));
      const previousY = (await anchor.boundingBox())!.y;
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      const hiddenReads = reads;
      await page.waitForTimeout(2500);
      expect(reads).toBe(hiddenReads);
      live = true;
      await page.evaluate(() => {
        Reflect.deleteProperty(document, "hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect(log).toContainText("new_live_event", { timeout: 8000 });
      expect(Math.abs((await anchor.boundingBox())!.y - previousY)).toBeLessThan(2);
      await log.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(log).toContainText("oldest_event");
      expect(olderReads).toBe(1);

      const clear = card.getByRole("button", { name: lang === "en" ? "Clear logs" : /پاک/ });
      await clear.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("button.danger")).toHaveCount(1);
      await dialog.getByRole("button", { name: lang === "en" ? "Cancel" : "انصراف" }).click();
      expect(clears).toBe(0);
      await clear.click();
      await dialog.getByRole("button", { name: lang === "en" ? "Clear logs" : /پاک/ }).click();
      await expect(log).toContainText("audit_cleared");
      await expect(log).not.toContainText("oldest_event");
      expect(clears).toBe(1);

      await page.goto("/console/#settings/console");
      await expect(row).toBeVisible();
      const before = reads;
      // Allow enough time for a live refresh if the page failed to stop it.
      await page.waitForTimeout(3000);
      expect(reads).toBe(before);
    } finally {
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
}
