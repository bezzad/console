import { expect, test } from "@playwright/test";
import { IDS, sessions } from "./session-fixture";

const tokenPath = "/home/fixture/.config/dalan/console/gateway.token";
const gateway = {
  on: false, port: 8793, state: "off", address: "http://127.0.0.1:8793", token_path: tokenPath, queued: 0, running: 0,
  engines: [{ name: "claude", check: "passed", why: null }, { name: "codex", check: "failed", why: "text_only_unavailable" }],
};

for (const lang of ["en", "fa"]) for (const theme of ["light", "dark"]) {
  test(`CON-500 CON-501 CON-516 CON-519 gateway settings at 320px (${lang}, ${theme})`, async ({ page }) => {
    const fa = lang === "fa";
    const state = { ...gateway };
    const changes: object[] = [];
    let replacements = 0;
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([language, color]) => {
      localStorage.setItem("dalan.lang", language);
      localStorage.setItem("dalan.theme", color);
      Object.defineProperty(navigator, "clipboard", { value: { writeText: (text: string) => {
        document.documentElement.dataset.copied = text;
      } } });
    }, [lang, theme]);
    await page.route("**/api/gateway", async route => {
      if (route.request().method() === "POST") {
        const change = route.request().postDataJSON();
        changes.push(change);
        if (change.port === 8792) return route.fulfill({ status: 400, json: { error: "port is the console's port" } });
        Object.assign(state, change, { state: (change.on ?? state.on) ? "port_in_use" : "off" });
        state.address = "http://127.0.0.1:" + state.port;
      }
      await route.fulfill({ json: state });
    });
    await page.route("**/api/gateway/token", route => {
      replacements++;
      return route.fulfill({ json: state });
    });
    await page.goto("/console/#settings");
    const row = page.getByRole("button", { name: fa ? "درگاه هوش مصنوعی" : "AI Gateway", exact: true });
    await expect(row).toBeVisible();
    await row.click();
    const card = page.locator("#card-gateway");
    const toggle = card.getByRole("switch");
    const port = card.getByRole("spinbutton");
    const status = card.locator(".status-pill").first();
    await expect(port).toHaveValue("8793");
    await expect(card).not.toContainText(/\bnull\b/);
    await expect(toggle).not.toBeChecked();
    await expect(status).toHaveText(fa ? "خاموش" : "Off");
    await expect(card).toContainText(state.address);
    await expect(card.locator("bdi").filter({ hasText: tokenPath })).toBeVisible();
    await expect(card).toContainText("Claude");
    await expect(card).toContainText("Codex");
    await card.getByRole("button", { name: fa ? "کپی مسیر" : "Copy path" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-copied", tokenPath);
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(status).toHaveText(fa ? "درگاه در حال استفاده است" : "Port is in use");
    await port.fill("8792");
    await card.getByRole("button", { name: fa ? "ذخیرهٔ درگاه" : "Save port" }).click();
    await expect(page.locator("#toasts .error")).toBeVisible();
    await expect(card).toContainText("http://127.0.0.1:8793");
    await port.fill("8794");
    await card.getByRole("button", { name: fa ? "ذخیرهٔ درگاه" : "Save port" }).click();
    await expect(card).toContainText("http://127.0.0.1:8794");
    expect(changes).toEqual([{ on: true }, { port: 8792 }, { port: 8794 }]);
    const replace = card.getByRole("button", { name: fa ? "توکن جدید" : "New token" });
    await replace.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(fa ? "توکن قبلی" : "old token");
    expect(replacements).toBe(0);
    await dialog.getByRole("button", { name: fa ? "انصراف" : "Cancel", exact: true }).click();
    expect(replacements).toBe(0);
    await replace.click();
    await dialog.getByRole("button", { name: fa ? "توکن جدید" : "New token", exact: true }).click();
    await expect.poll(() => replacements).toBe(1);
    expect(await card.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`gateway-${lang}-${theme}-320.png`) });
  });
}

test("CON-507 CON-515 CON-128 API chats are grouped by their app, stoppable and always text only", async ({ page }) => {
  const request = { ...sessions("en")[0], project: null, waiting: false, busy: true, active: "console",
    title: "Ticket from ArcaneBot", api: true, api_open: true, api_status: "running" };
  const chatState = { t: "state", sid: IDS.wait, api: true, api_name: "ArcaneBot", api_open: true, api_status: "running", busy: true };
  const controls: object[] = [];
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/api/sessions", route => route.fulfill({ json: [request] }));
  await page.route("**/api/history?*", route => route.fulfill({ json: {
    items: [{ kind: "assistant", text: "[[console:remember]] From the program" }],
  } }));
  await page.route("**/api/stream", async route => {
    controls.push(...route.request().postDataJSON().msgs);
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/console/#sessions");
  const section = page.locator(".sec-head").filter({ hasText: "ArcaneBot" });
  await expect(section).toBeVisible();
  const card = page.locator(`.sess[data-sid="${IDS.wait}"]`);
  await expect(card.locator(".api-badge")).toContainText("ArcaneBot");
  await expect(card.locator(".sess-state")).toHaveText("Running");
  await card.getByText(request.title).click();
  const bar = page.locator(".chat-head");
  await expect(bar.locator(".api-badge")).toBeVisible();
  await page.evaluate(ev => (window as any).onEvent(ev), chatState);
  await expect(bar.locator(".api-badge")).toContainText("ArcaneBot");
  await expect(page.locator("#messages")).toContainText("[[console:remember]] From the program");
  await expect(page.locator("#input")).toBeHidden();
  await expect(page.locator("#btn-attach")).toBeHidden();
  await expect(page.locator("#btn-stop")).toBeVisible();
  await page.locator("#btn-stop").click();
  await expect.poll(() => controls).toContainEqual({ t: "interrupt" });
  await page.evaluate(ev => (window as any).onEvent(ev), { ...chatState, api_open: false, api_status: "cancelled", busy: false });
  await expect(page.locator("#gateway-chat-status")).toContainText("Cancelled");
  await expect(page.locator("#input")).toBeVisible();
  await expect(page.locator("#input")).toBeEditable();
  await expect(page.locator("#btn-attach")).toBeHidden();
});
