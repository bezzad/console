// Rules: CON-520, CON-521
// The Plugins tab of a project's settings: each plugin's state for this project in words, install and turn on with one
// press, on and off, and Reindex with the time of the last index the console ran.
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const name = "ArcaneBot";  // a project the test server has
const tool = (id: string, more: object = {}) =>
  ({ id, url: "https://github.com/o/" + id, group: "code", installed: true, can_install: true, on: false, job: null as any, actions: [] as any[], options: [], ...more });
const list = () => ({
  missing: 0, plugins: [] as any[], custom: [{ id: "mine", name: "My server", kind: "remote", url: "https://example.com/mcp" }],
  projects: [{ name, folder: "/work/arcane", custom: [{ id: "mine", on: false, job: null }], tools: [
    tool("rtk", { installed: false }),
    tool("openspec"),
    tool("codebase-memory", { on: true, actions: [{ id: "reindex", job: null }] }),
  ] }],
});

async function open(page: Page, lang: string, width: number, height = 844) {
  const data = list(), sent: Record<string, any[]> = { tool: [], action: [] };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height });
  await page.route("**/console/api/plugins", (route) => route.fulfill({ json: data }));
  await page.route("**/console/api/projects/tool", async (route) => {
    const body = route.request().postDataJSON(); sent.tool.push(body);
    const t = data.projects[0].tools.find((x) => x.id === body.tool);
    if (t) t.job = { state: "running" };
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("**/console/api/projects/tool/action", async (route) => {
    sent.action.push(route.request().postDataJSON());
    data.projects[0].tools[2].actions = [{ id: "reindex", job: { state: "running" } }];
    await route.fulfill({ json: { ok: true } });
  });
  await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
  await page.goto("/console/#projects");
  await openDialog(page);
  return { data, sent, errors, dlg: page.locator("dialog.ps-dialog") };
}
async function openDialog(page: Page) {
  await page.locator("#projects .project-item").first().hover();
  await page.locator("#projects .project-gear").first().click();
  await expect(page.locator("dialog.ps-dialog")).toBeVisible();
}

for (const lang of ["en", "fa"] as const) {
  const fa = lang === "fa";
  test(`CON-520 a project's Plugins tab says each state and installs without losing unsaved text (${lang})`, async ({ page }) => {
    const { data, sent, errors, dlg } = await open(page, lang, 1280);
    await dlg.locator("#ps-instructions").fill("Not saved yet.");
    await dlg.locator("#ps-tab-plugins").click();
    const row = (id: string) => dlg.locator(`.ps-plugin[data-plugin="${id}"]`);
    await expect(row("rtk").locator(".ps-plugin-state")).toHaveText(fa ? "روی این رایانه نصب نیست" : "Not installed on this computer");
    await expect(row("openspec").locator(".ps-plugin-state")).toHaveText(fa ? "نصب است، در این پروژه خاموش" : "Installed, off in this project");
    await expect(row("codebase-memory").locator(".ps-plugin-state")).toHaveText(fa ? "در این پروژه روشن" : "On in this project");
    await expect(row("mine").locator(".ps-plugin-state")).toHaveText(fa ? "در این پروژه خاموش" : "Off in this project");
    await expect(row("rtk").locator("input.switch")).toHaveCount(0);
    await expect(row("openspec").locator("input.switch")).not.toBeChecked();
    await expect(dlg.locator(".ps-plugins-page")).toContainText(fa ? "کل این رایانه" : "whole computer");

    const install = row("rtk").locator("button.install");
    await expect(install).toHaveText(fa ? "نصب و روشن کردن" : "Install and turn on");
    await install.click();
    await expect.poll(() => sent.tool).toEqual([{ project: name, tool: "rtk", on: true }]);
    await expect(row("rtk").locator("button.install")).toBeDisabled();

    // closed and opened again while it runs: still busy
    await dlg.locator("#ps-tab-general").click();
    await expect(dlg.locator("#ps-instructions")).toHaveValue("Not saved yet.");
    await dlg.locator(".ps-close").click();
    await dlg.locator(".ps-unsaved button").nth(1).click();  // Discard
    await expect(dlg).toHaveCount(0);
    await openDialog(page);
    await dlg.locator("#ps-tab-plugins").click();
    await expect(row("rtk").locator("button.install")).toBeDisabled();

    // it failed: why, in the row
    data.projects[0].tools[0].job = { state: "failed", why: "network" };
    await expect(row("rtk").locator(".job-why")).toBeVisible();
    await expect(row("rtk").locator("button.install")).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test(`CON-521 Reindex from a project's Plugins tab, and when the last index was (${lang})`, async ({ page }) => {
    const { data, sent, errors, dlg } = await open(page, lang, 390);
    await dlg.locator("#ps-tab-plugins").click();
    const row = dlg.locator('.ps-plugin[data-plugin="codebase-memory"]');
    const btn = row.locator('button.plugin-action[data-action="reindex"]');
    await expect(row.locator(".ps-plugin-at")).toHaveCount(0);  // unknown: no time
    await btn.click();
    await expect.poll(() => sent.action).toEqual([{ project: name, tool: "codebase-memory", action: "reindex" }]);
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveAttribute("aria-busy", "true");
    data.projects[0].tools[2].actions = [{ id: "reindex", job: { state: "ok" }, at: 1798370000 }];
    await expect(row.locator(".ps-plugin-at")).toContainText(fa ? "آخرین ایندکس از کنسول" : "Last index from the console");
    await expect(btn).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test(`CON-520 the Plugins tab fits a narrow and a short screen, both themes (${lang})`, async ({ page }) => {
    const { dlg } = await open(page, lang, 1280);
    await dlg.locator("#ps-tab-plugins").click();
    mkdirSync("test-results/session-card", { recursive: true });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const [w, h] of [[320, 740], [390, 844], [740, 360], [1280, 850]] as const) {
        await page.setViewportSize({ width: w, height: h });
        await expect(dlg.locator(".ps-plugin")).toHaveCount(4);
        const box = (await dlg.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
        expect(await dlg.locator(".ps-body").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
        const tab = (await dlg.locator("#ps-tab-plugins").boundingBox())!;
        expect(tab.x).toBeGreaterThanOrEqual(box.x - 1);  // the picked tab is in view
        expect(tab.x + tab.width).toBeLessThanOrEqual(box.x + box.width + 1);
        await page.screenshot({ path: `test-results/session-card/project-plugins-${lang}-${theme}-${w}x${h}.png` });
      }
    }
  });
}
