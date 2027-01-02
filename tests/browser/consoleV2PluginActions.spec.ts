// Rules: CON-268, CON-269, CON-270
// A plugin's own buttons and switches on its card (Codebase Memory: Reindex and "Auto reindex after threads finish"),
// and a project's plugins row in Settings › Projects: off asks first, Manage plugins opens the Plugins page on it.
import { expect, test } from "@playwright/test";

const name = "ArcaneBot";  // a project the test server has
const list = (job: any = null, auto = true) => ({
  missing: 0, custom: [], plugins: [],
  projects: [{ name, folder: "/tmp", custom: [], tools: [
    { id: "codebase-memory", url: "https://github.com/o/cbm", group: "code", on: true, job: null,
      actions: [{ id: "reindex", job }], options: [{ id: "auto_reindex", on: auto }] },
    { id: "openspec", url: "https://github.com/o/openspec", group: "code", on: true, job: null, actions: [], options: [] },
  ] }],
});

for (const lang of ["en", "fa"] as const) {
  for (const width of [390, 1280]) {
    test(`CON-268 CON-269 Reindex and the auto switch on Codebase Memory's card (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      let data = list();
      const sent: Record<string, any[]> = { action: [], option: [] };
      await page.route("**/console/api/plugins", (route) => route.fulfill({ json: data }));
      await page.route("**/console/api/projects/tool/action", async (route) => {
        sent.action.push(route.request().postDataJSON());
        data = list({ state: "running" });
        await route.fulfill({ json: { ok: true } });
      });
      await page.route("**/console/api/projects/tool/option", async (route) => {
        sent.option.push(route.request().postDataJSON());
        data = list(null, false);
        await route.fulfill({ json: { ok: true } });
      });
      await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
      await page.goto("/console/#settings/plugins");
      const card = page.locator('#card-plugins [data-plugin="codebase-memory"]');
      const btn = card.locator('button.plugin-action[data-action="reindex"]');
      await expect(btn).toHaveText(lang === "fa" ? "ایندکس دوباره" : "Reindex");
      // only the plugin that has them: OpenSpec has no button and no switch of its own
      await expect(page.locator('#card-plugins [data-plugin="openspec"] .plugin-action, #card-plugins [data-plugin="openspec"] .plugin-options')).toHaveCount(0);

      const opt = card.locator('input.switch[data-option="auto_reindex"]');
      await expect(opt).toBeChecked();
      await expect(card.locator(".plugin-option")).toContainText(lang === "fa" ? "پس از پایان تردها" : "Auto reindex after threads finish");
      // the switch and its words share one centre line, inside the card
      const [row, sw, c] = [await card.locator(".plugin-option").boundingBox(), await opt.boundingBox(), await card.boundingBox()];
      expect(Math.abs((row!.y + row!.height / 2) - (sw!.y + sw!.height / 2))).toBeLessThanOrEqual(1);
      expect(sw!.x).toBeGreaterThanOrEqual(c!.x);
      expect(sw!.x + sw!.width).toBeLessThanOrEqual(c!.x + c!.width + 0.5);
      if (lang === "fa") expect(sw!.x).toBeLessThan(row!.x + row!.width / 2);  // RTL: the switch at the left end
      else expect(sw!.x).toBeGreaterThan(row!.x + row!.width / 2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await opt.click();
      await expect.poll(() => sent.option).toEqual([{ project: name, tool: "codebase-memory", option: "auto_reindex", on: false }]);
      await expect(opt).not.toBeChecked();

      await btn.click();
      await expect.poll(() => sent.action).toEqual([{ project: name, tool: "codebase-memory", action: "reindex" }]);
      await expect(btn).toBeDisabled();  // busy while it runs: never two at once
      await expect(btn).toHaveAttribute("aria-busy", "true");
    });

    test(`CON-268 a failed reindex is one line on the card (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.route("**/console/api/plugins", (route) => route.fulfill({ json: list({ state: "failed", why: "failed" }) }));
      await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
      await page.goto("/console/#settings/plugins");
      const line = page.locator('#card-plugins [data-plugin="codebase-memory"] .job-why');
      await expect(line).toHaveCount(1);
    });

    test(`CON-270 a project's plugins row asks before off and opens its plugins (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const data = list();
      const sent: unknown[] = [];
      await page.route("**/console/api/plugins", (route) => route.fulfill({ json: data }));
      await page.route("**/console/api/projects/tool", async (route) => {
        const change = route.request().postDataJSON();
        sent.push(change);
        const tool = data.projects[0].tools.find((x) => x.id === change.tool);
        if (tool) tool.on = change.on;
        await route.fulfill({ json: { ok: true } });
      });
      await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
      await page.goto("/console/#settings/folders");
      const box = page.locator(`#card-folders .project[data-project="${name}"] details.project-tools`);
      await box.locator("summary").click();
      const openspec = box.locator('[data-tool="openspec"]');
      await openspec.click();
      const ask = page.locator("dialog.modal");
      await expect(ask).toBeVisible();
      await expect(ask.locator(".off-ask")).toContainText("OpenSpec");
      await ask.locator('button[value=""]').click();
      await expect(ask).toHaveCount(0);
      expect(sent).toEqual([]);
      await expect(openspec).toHaveAttribute("aria-checked", "true");
      await openspec.click();
      await page.locator('dialog.modal button[value="ok"]').click();
      await expect.poll(() => sent).toEqual([{ project: name, tool: "openspec", on: false }]);

      // The plugin refresh replaces the row after the POST. Measure the updated row and button together.
      await expect(openspec).toHaveAttribute("aria-checked", "false");
      const manage = box.locator("button.manage-plugins");
      await expect(manage).toBeVisible();
      await expect(manage).toHaveText(lang === "fa" ? "مدیریت افزونه‌ها" : "Manage plugins");
      const bounds = await manage.evaluate((button) => {
        const b = button.getBoundingClientRect();
        const row = button.closest("details.project-tools")!.getBoundingClientRect();
        return { left: b.left - row.left, right: row.right - b.right };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(-0.5);
      expect(bounds.right).toBeGreaterThanOrEqual(-0.5);
      await manage.click();
      await expect(page).toHaveURL(/#settings\/plugins$/);
      await expect(page.locator('#card-plugins [data-plugin="codebase-memory"] button.plugin-action')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  }
}
