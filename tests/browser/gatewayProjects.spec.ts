import { expect, test } from "@playwright/test";

for (const lang of ["en", "fa"]) for (const theme of ["light", "dark"]) {
  test(`CON-538 project access and full access confirmation at 320px (${lang}, ${theme})`, async ({ page }) => {
    const fa = lang === "fa";
    const state = {
      on: true, port: 8793, state: "on", address: "http://127.0.0.1:8793", token_path: "/home/user/gateway.token",
      projects: false, project_mode: "acceptEdits", project_parallel: 1, engines: [],
    };
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([language, color]) => {
      localStorage.setItem("dalan.lang", language);
      localStorage.setItem("dalan.theme", color);
    }, [lang, theme]);
    await page.route("**/api/gateway", route => {
      if (route.request().method() === "POST") Object.assign(state, route.request().postDataJSON());
      return route.fulfill({ json: state });
    });
    await page.goto("/console/#settings");
    await page.getByRole("button", { name: fa ? "درگاه هوش مصنوعی" : "AI Gateway", exact: true }).click();
    const card = page.locator("#card-gateway");
    const toggle = card.locator('[name="gateway_projects"]');
    const mode = card.locator('[name="gateway_project_mode"]');
    const limit = card.locator('[name="gateway_project_parallel"]');
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect.poll(() => state.projects).toBe(true);
    await expect(mode).toHaveValue("acceptEdits");
    await expect(limit).toHaveValue("1");
    await limit.fill("2");
    await limit.blur();
    await expect.poll(() => state.project_parallel).toBe(2);
    const dialog = page.getByRole("dialog");
    await mode.selectOption("bypassPermissions");
    await dialog.getByRole("button", { name: fa ? "انصراف" : "Cancel", exact: true }).click();
    await expect(mode).toHaveValue("acceptEdits");
    expect(state.project_mode).toBe("acceptEdits");
    await mode.selectOption("bypassPermissions");
    await dialog.getByRole("button", { name: fa ? "دسترسی کامل" : "Full access", exact: true }).click();
    await expect.poll(() => state.project_mode).toBe("bypassPermissions");
    await expect(toggle).toBeChecked();
    expect(await card.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`gateway-projects-${lang}-${theme}-320.png`), fullPage: true });
  });
}

test("CON-516 CON-538 project settings wait for the owner values on a slow connection", async ({ page }) => {
  const ready = Promise.withResolvers<void>();
  await page.route("**/api/gateway", async route => {
    await ready.promise;
    await route.fulfill({ json: {
      on: true, port: 8793, state: "on", address: "http://127.0.0.1:8793", token_path: "/home/user/gateway.token",
      projects: true, project_mode: "plan", project_parallel: 2, engines: [],
    } });
  });
  await page.goto("/console/#settings/gateway");
  const card = page.locator("#card-gateway");
  try {
    await expect(page.locator("#gateway-loading")).toBeVisible();
    await expect(card).toBeHidden();
  } finally { ready.resolve(); }
  await expect(card).toBeVisible();
  await expect(page.locator("#gateway-loading")).toBeHidden();
  await expect(card.locator('[name="gateway_project_mode"]')).toHaveValue("plan");
  await expect(card.locator('[name="gateway_project_parallel"]')).toHaveValue("2");
});
