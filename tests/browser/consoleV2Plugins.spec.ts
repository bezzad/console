// Rules: CON-267
// Turning a plugin off asks first in Dalan's own box: what happens to its data, a red button when files are deleted;
// Cancel leaves it on and sends nothing.
import { expect, test } from "@playwright/test";

const tools = ["rtk", "openspec", "playwright", "codebase-memory"].map((id) => ({ id, url: "https://github.com/o/" + id, group: "code", on: true, job: null }));
const LIST = { missing: 0, custom: [], plugins: [], projects: [{ name: "Dalan", folder: "/tmp/Dalan", custom: [], tools }] };

for (const lang of ["en", "fa"] as const) {
  test(`CON-267 turning a plugin off asks first and says what happens to its data (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const sent: any[] = [];
    await page.route("**/console/api/plugins", (route) => route.fulfill({ json: LIST }));
    await page.route("**/console/api/projects/tool", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/plugins");
    const sw = (id: string) => page.locator(`#card-plugins [data-plugin="${id}"] input.switch`);
    await expect(sw("openspec")).toBeChecked();

    // OpenSpec deletes its skills: a red button; Cancel keeps it on and sends nothing
    await sw("openspec").click();
    const box = page.locator("dialog.modal");
    await expect(box).toBeVisible();
    await expect(box.locator(".off-ask")).toContainText("OpenSpec");
    await expect(box.locator(".off-data")).toContainText(lang === "fa" ? "پوشه‌ی openspec" : "The openspec folder with your specs and changes stays");
    await expect(box.locator('button[value="ok"]')).toHaveClass(/danger/);
    await box.locator('button[value=""]').click();
    await expect(box).toHaveCount(0);
    await expect(sw("openspec")).toBeChecked();
    expect(sent).toEqual([]);

    // a Claude plugin is only turned off in the project's settings: not red; Turn off sends it
    await sw("playwright").click();
    await expect(box.locator(".off-data")).toContainText(".claude/settings.local.json");
    await expect(box.locator('button[value="ok"]')).not.toHaveClass(/danger/);
    await box.locator('button[value="ok"]').click();
    await expect.poll(() => sent).toEqual([{ project: "Dalan", tool: "playwright", on: false }]);

    // RTK cuts CLAUDE.md and deletes RTK.md: red; Codebase Memory keeps its index: not red
    await sw("rtk").click();
    await expect(box.locator(".off-data")).toContainText("RTK.md");
    await expect(box.locator('button[value="ok"]')).toHaveClass(/danger/);
    await page.keyboard.press("Escape");
    await expect(sw("rtk")).toBeChecked();
    await sw("codebase-memory").click();
    await expect(box.locator('button[value="ok"]')).not.toHaveClass(/danger/);
    await box.locator('button[value=""]').click();
    expect(sent.length).toBe(1);
  });
}
