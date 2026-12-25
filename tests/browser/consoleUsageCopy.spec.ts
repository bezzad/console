// Rules: CON-464, CON-477
// m389: the installed console copies the address of Claude's usage page; a browser tab opens it as before. Everything here is
// a fake: Chromium cannot be an installed app in a test, so the page is told it is one, and claude.ai is never reached.
import { expect, test, type Page } from "@playwright/test";

const USAGE = "https://claude.ai/settings/usage", PLAN = "https://claude.ai/settings/billing";
const IPHONE = { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", platform: "iPhone", touch: 5 };
const IPAD = { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)", platform: "MacIntel", touch: 5 };
const MAC = { ...IPAD, touch: 0 };
const ANDROID = { ua: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36", platform: "Linux armv81", touch: 5 };
type Look = { lang?: "en" | "fa"; theme?: "light" | "dark"; device?: typeof IPHONE; installed?: "media" | "ios" | "no"; copy?: "works" | "old way" | "refused" };

async function open(page: Page, { lang = "en", theme = "light", device = IPHONE, installed = "media", copy = "works" }: Look = {}) {
  await page.addInitScript(({ lang, theme, device, installed, copy }) => {
    localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", theme);
    const w = window as any, own = (o: object, k: string, value: unknown) => Object.defineProperty(o, k, { get: () => value, configurable: true });
    own(Navigator.prototype, "userAgent", device.ua); own(Navigator.prototype, "platform", device.platform); own(Navigator.prototype, "maxTouchPoints", device.touch);
    if (installed === "ios") own(Navigator.prototype, "standalone", true);
    const media = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => installed === "media" && /display-mode:\s*standalone/.test(q) ? media("all") : media(q);
    w.copied = []; w.opened = [];
    own(navigator, "clipboard", { writeText: async (text: string) => { if (copy !== "works") throw new DOMException("no", "NotAllowedError"); w.copied.push(text); } });
    document.execCommand = (command: string) => { if (copy !== "old way" || command !== "copy") return false; w.copied.push((document.activeElement as HTMLTextAreaElement).value); return true; };
    window.open = (url) => { w.opened.push(String(url)); return null; };
  }, { lang, theme, device, installed, copy });
  const acct = (name: string, label: string, has_plan = true) => ({ name, label, added: "2026-12-01", note: "", ready: true, has_plan, plan_end: "", plan_repeat: "" });
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, accounts: [acct("work", "Work"), acct("key", "Key", false)], codex_accounts: [acct("side", "Side")],
      plan_pages: { claude: PLAN, codex: "https://chatgpt.com/#settings/Billing" }, usage_page_claude: USAGE, default_account: "work",
      models: { ...body.models, codex_installed: true }, main_defaults: { ...body.main_defaults, engine: "claude" } } });
  });
  await page.route("**/console/api/usage", route => route.fulfill({ json: [] }));
  await page.route("**/console/api/codex-usage*", route => route.fulfill({ json: [] }));
  const outside: string[] = [];
  await page.context().route(/^https:\/\/claude\.ai\//, route => { outside.push(route.request().url()); return route.fulfill({ contentType: "text/html", body: "usage" }); });
  page.context().on("page", p => outside.push(p.url()));
  await page.goto("/console/#settings/accounts");
  await expect(page.locator("#card-accounts .acct-card")).toHaveCount(3);
  return outside;
}
const card = (page: Page, name = "work") => page.locator(`#card-accounts .acct-card[data-account="${name}"]`);
const copyButton = (page: Page, name = "work") => card(page, name).locator(".usage-copy button");
const got = (page: Page) => page.evaluate(() => (window as any).copied as string[]);

for (const [lang, label, safari, browser, done] of [["en", "Copy link", "Open it in Safari", "Open it in your browser", "Copied."],
  ["fa", "کپی لینک", "در Safari باز کنید", "در مرورگر باز کنید", "کپی شد."]] as const)
  for (const [where, device, installed, note] of [["an iPhone", IPHONE, "ios", safari], ["an iPad", IPAD, "media", safari],
    ["Android", ANDROID, "media", browser], ["a Mac", MAC, "media", browser]] as const)
    test(`CON-477 the installed console on ${where} copies the address and never opens it (${lang})`, async ({ page }) => {
      const outside = await open(page, { lang, device, installed });
      await expect(copyButton(page)).toHaveText(label);
      await expect(card(page).locator(".usage-copy .note")).toHaveText(note);
      await expect(page.locator("#card-accounts a.usage-page")).toHaveCount(0);
      await expect(page.locator(`#card-accounts a[href="${USAGE}"]`)).toHaveCount(0);
      const here = page.url();
      await copyButton(page).click();
      await expect(page.locator("#toasts .toast.ok")).toHaveText(done);
      expect(await got(page)).toEqual([USAGE]);
      await expect(card(page).locator(".usage-url")).toBeHidden();
      expect(await page.evaluate(() => (window as any).opened)).toEqual([]);
      expect(outside).toEqual([]);
      expect(page.url()).toBe(here);
      for (const name of ["key", "side"]) await expect(card(page, name).locator(".usage-copy")).toHaveCount(0);
      await expect(card(page).locator("a.plan-page")).toHaveAttribute("href", PLAN);  // the other link stays a link
      await page.evaluate(() => { S.st.usage_page_claude = ""; renderAccounts(); });
      await expect(card(page).locator(".usage-copy")).toHaveCount(0);
    });

test("CON-477 the old way of copying is enough", async ({ page }) => {
  await open(page, { copy: "old way" });
  await copyButton(page).click();
  await expect(page.locator("#toasts .toast.ok")).toHaveText("Copied.");
  expect(await got(page)).toEqual([USAGE]);
  await expect(card(page).locator(".usage-url")).toBeHidden();
});

for (const [lang, sorry] of [["en", "Could not copy."], ["fa", "کپی نشد."]] as const)
  test(`CON-477 a refused clipboard still gives the address (${lang})`, async ({ page }) => {
    const outside = await open(page, { lang, copy: "refused" });
    const url = card(page).locator(".usage-url");
    await expect(url).toBeHidden();
    await copyButton(page).click();
    await expect(page.locator("#toasts .toast.error")).toHaveText(sorry);
    await expect(page.locator("#toasts .toast.ok")).toHaveCount(0);
    await expect(url).toHaveText(USAGE);
    await expect(url).toHaveAttribute("dir", "ltr");
    const selected = () => page.evaluate(() => getSelection()!.toString());
    expect(await selected()).toBe(USAGE);
    await page.evaluate(() => loadUsage(true));  // the usage refresh leaves the selection alone
    expect(await selected()).toBe(USAGE);
    await page.evaluate(() => renderAccounts());  // drawn again for another reason: the address stays
    await expect(url).toBeVisible();
    expect(await got(page)).toEqual([]);
    expect(outside).toEqual([]);
  });

for (const [where, device] of [["a computer", MAC], ["an iPhone", IPHONE]] as const)
  test(`CON-464 a browser tab on ${where} keeps the button that opens the page`, async ({ page }) => {
    await open(page, { device, installed: "no" });
    const link = card(page).locator("a.usage-page");
    await expect(link).toHaveText("Open the usage page");
    await expect(link).toHaveAttribute("href", USAGE);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.locator("#card-accounts .usage-copy")).toHaveCount(0);
    const tab = page.context().waitForEvent("page");
    await link.click();
    await expect(await tab).toHaveURL(USAGE);
    expect(await got(page)).toEqual([]);
  });

// the pictures for the review: the row before and after a refused copy
for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) for (const width of [320, 390])
  test(`CON-477 everything fits the phone (${lang}, ${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, { lang, theme, installed: "ios", copy: "refused" });
    await expect(copyButton(page)).toBeVisible();
    const shot = (name: string) => `test-results/session-card/usage-copy-${name}-${lang}-${theme}-${width}.png`;
    const fits = () => page.evaluate(() => {
      const r = (e: Element) => e.getBoundingClientRect(), rtl = getComputedStyle(document.documentElement).direction === "rtl";
      const start = (e: Element) => rtl ? r(e).right : r(e).left, mid = (e: Element) => r(e).y + r(e).height / 2;
      const c = document.querySelector('.acct-card[data-account="work"]')!, box = c.querySelector(".usage-copy")!, button = box.querySelector("button")!;
      const shown = [box, ...box.children].filter(x => r(x).height > 0);
      return { page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        inside: shown.every(x => r(x).left >= r(c).left && r(x).right <= r(c).right && x.scrollWidth <= x.clientWidth + 1),
        edge: Math.abs(start(button) - start(c.querySelector(".acct-plan")!)) <= 1, high: r(button).height,
        line: Math.abs(mid(button) - mid(box.querySelector(".note")!)) <= 1 };
    });
    const good = { page: true, inside: true, edge: true, high: 32, line: true };
    expect(await fits()).toEqual(good);
    await card(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: shot("page"), animations: "disabled" });
    await copyButton(page).click();
    await expect(card(page).locator(".usage-url")).toBeVisible();
    expect(await fits()).toEqual(good);
    await page.screenshot({ path: shot("refused"), animations: "disabled" });
  });
