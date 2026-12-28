// Rules: CON-553, CON-555
// c23: the model lists come from each account. Settings › Models reads them again on a press and says how it went; the model menu
// and the gauge follow the account of the chat. Both languages, from 320px.
import { expect, test, type Page } from "@playwright/test";

const AT = "2026-12-28T09:30:00Z";
const account = (name: string, label: string) => ({ name, label, added: "", note: "", ready: true });

function models(more: object = {}) {
  const claude = ["default", "opus", "sonnet", "claude-nova-7"], codex = ["default", "gpt-a"];
  return { claude, codex, all: { claude, codex }, custom: { claude: [], codex: [] }, off: { claude: [], codex: [] }, engines_off: [], free: [], names: { opus: "claude-opus-9-1" },
    strong: { claude: "opus", codex: "gpt-a" }, labels: { "claude-nova-7": "Nova 7", "gpt-a": "GPT Alpha" }, codex_installed: true,
    efforts: { claude: ["low", "medium", "high", "xhigh", "max"], codex: ["low", "medium", "high", "xhigh"] },
    claude_efforts: { "claude-nova-7": { levels: ["low", "high"] } }, codex_efforts: { "gpt-a": { default: "medium", levels: ["low", "medium", "high", "max"] } },
    lacks: { claude: { small: ["claude-nova-7"] }, codex: {} },
    refresh: { running: false, done: 0, total: 0, at: { claude: AT, codex: AT }, failed: [] }, ...more };
}

async function open(page: Page, lang: string, hash: string, now: () => object) {
  await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
  await page.route("**/console/api/state*", async r => r.fulfill({ json: { ...await (await r.fetch()).json(), models: now(), default_account: "big", default_codex_account: "team",
    accounts: [account("pc", "pc"), account("big", "Big"), account("small", "Small")], codex_accounts: [account("pc", "pc"), account("team", "Team")] } }));
  await page.route("**/console/api/models", r => r.fulfill({ json: now() }));
  await page.goto("/console/" + hash);
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const [lang, width] of [["fa", 320], ["en", 390], ["en", 1280]] as const) {
  test(`CON-553 a press reads the lists again and shows how it goes (${lang}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    let now: any = models(), pressed = 0;
    await page.route("**/console/api/models/refresh", r => {
      pressed++;
      now = models({ refresh: { running: true, done: 1, total: 3, at: { claude: AT, codex: AT }, failed: [] } });
      return r.fulfill({ json: now });
    });
    await open(page, lang, "#settings/models", () => now);
    const press = page.locator("#models-refresh"), status = page.locator("#models-status");
    await expect(press).toHaveText(lang === "fa" ? "به‌روزرسانی از سرور" : "Refresh from server");
    await expect(status).toContainText("Claude");
    await expect(status).toContainText("Codex");
    await press.click();
    await expect(press).toBeDisabled();
    await expect(status).toContainText(lang === "fa" ? "۱ از ۳" : "1 of 3");
    now = models({ refresh: { running: true, done: 2, total: 3, at: { claude: AT, codex: AT }, failed: [] } });
    await expect(status).toContainText(lang === "fa" ? "۲ از ۳" : "2 of 3");
    const more = ["default", "gpt-a", "gpt-new"];
    now = models({ codex: more, all: { claude: models().claude, codex: more },
      refresh: { running: false, done: 3, total: 3, at: { claude: AT, codex: AT }, failed: [{ engine: "claude", account: "small", why: "signed_out" }, { engine: "codex", account: "team", why: "stale" }] } });
    await expect(page.locator('#card-models .model-row[data-model="gpt-new"]')).toBeVisible();
    await expect(press).toBeEnabled();
    expect(pressed).toBe(1);
    const failed = page.locator("#card-models .models-failed .note");
    await expect(failed).toHaveCount(2);
    await expect(failed.first()).toContainText("Small");
    await expect(failed.first()).toContainText(lang === "fa" ? "دوباره وارد شوید" : "Sign in again");
    await expect(failed.nth(1)).toContainText("Team");
    await expect(failed.nth(1)).toContainText(lang === "fa" ? "اتصال" : "connection");
    expect(await fits(page)).toBe(true);
  });

  test(`CON-553 no read yet, and a console that refuses (${lang}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route("**/console/api/models/refresh", r => r.fulfill({ status: 500, json: { error: "made-up trouble" } }));
    await open(page, lang, "#settings/models", () => models({ refresh: { running: false, done: 0, total: 0, at: {}, failed: [] } }));
    await expect(page.locator("#models-status")).toHaveText(lang === "fa" ? "هنوز از سرور خوانده نشده" : "Not read from the server yet");
    await page.locator("#models-refresh").click();
    await expect(page.locator("#toasts .toast.error")).toContainText("made-up trouble");
    await expect(page.locator("#models-refresh")).toBeEnabled();
  });
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-555 the menu and the gauge follow the account and the model (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, lang, "", () => models());
    await expect(page.locator("#home")).toBeVisible();
    await page.evaluate("location.hash = '#projects'");
    await page.locator("#projects .project-row").first().click();
    await page.locator("#input").fill("hello");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect(page.locator("#input")).toHaveValue("");
    await page.locator("#chat-model").click();
    const nova = page.locator('#model-pop [data-model="claude-nova-7"]');
    await expect(nova).toContainText("Nova 7");
    await expect(page.locator('#model-pop [data-model="opus"]')).toContainText("Opus 9.1");
    await expect(page.locator('#model-pop [data-model="gpt-a"]')).toContainText("GPT Alpha");
    await nova.click();
    await page.locator("#btn-effort").click();
    await expect(page.locator("#effort-pop .effort-level")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'gpt-a', effort: 'medium', busy: false })");
    await page.locator("#btn-effort").click();
    await expect(page.locator("#effort-pop .effort-level")).toHaveCount(4);  // CON-352: Max, as the model lists it
    await expect(page.locator("#effort-pop .effort-level").last()).toHaveText(lang === "fa" ? "حداکثر" : "Max");
    await page.keyboard.press("Escape");
    await page.evaluate("onEvent({ t: 'state', engine: 'claude', model: 'opus', effort: 'medium', busy: false }); S.account = 'small'");
    await page.locator("#chat-model").click();
    await expect(page.locator('#model-pop [data-model="sonnet"]')).toBeVisible();
    await expect(nova).toHaveCount(0);  // this account does not have it
  });
}
