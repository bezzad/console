// Rules: CON-452, CON-453, CON-454, CON-455, CON-456, CON-457, CON-458, CON-459, CON-241
// The first run of the console: with no AI account to run on, home asks to add one, the header's usage button says Add
// account, a message asks for an account, and the add form is a guide of numbered steps for Claude (the one-year token)
// and Codex (the sign-in in the browser), up to "The account is ready". All names and the token here are made up.
import { expect, test, type Page } from "@playwright/test";

type Lang = "en" | "fa"; type Theme = "light" | "dark";
const TOKEN = "sk-ant-oat01-" + "Ab3_x-".repeat(9);
const PC = { name: "pc", label: "pc", added: "", note: "" };
const program = (id: string, extra = {}) => ({ found: true, on_path: true, path: "/home/test/.local/bin/" + id, version: "2.1.400", can_install: true, blocked: "", job: null,
  command: id === "claude" ? "curl -fsSL https://claude.ai/install.sh | bash" : "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  page: id === "claude" ? "https://code.claude.com/docs/en/setup" : "https://learn.chatgpt.com/docs/codex/cli", ...extra });

/** A console whose computer is signed in to nothing, unless `state` says otherwise; `state` is read at each call. */
async function open(page: Page, { lang = "en" as Lang, theme = "light" as Theme, path = "/console/", state = {} as Record<string, unknown>, programs = {} as Record<string, unknown> } = {}) {
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    const codex_installed = (programs.codex as { found?: boolean } | undefined)?.found !== false;
    await route.fulfill({ json: { ...body, models: { ...body.models, codex_installed }, signed_in: { claude: false, codex: false }, accounts: [PC], codex_accounts: [{ ...PC, ready: true }], default_account: "pc", default_codex_account: "pc", ...state } });
  });
  await page.route("**/console/api/programs", route => route.fulfill({ json: { claude: program("claude"), codex: program("codex"), ...programs } }));
  await page.goto(path);
}
const form = (page: Page) => page.locator("#card-accounts form.add-form:not(.edit-form)");
const step = (page: Page, name: string) => form(page).locator(`ol.guide-steps > li[data-step="${name}"]`);
/** What is wider than its own room: [] when nothing scrolls sideways. */
const wide = (page: Page) => page.evaluate(() => [document.documentElement, ...document.querySelectorAll("#home, #view-settings, #card-accounts, #view-term")]
  .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => `${e.id || e.tagName}: ${e.scrollWidth} in ${e.clientWidth}`));
/** The numbers a person sees before the shown steps, as the page's counter gives them: 1..n without a gap. */
const shownSteps = (page: Page) => form(page).locator("ol.guide-steps > li:visible").evaluateAll(all => all.map(e => (e as HTMLElement).dataset.step));

for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-453 the first run asks for an account; Not now is kept and the guide opens again (${lang}, ${theme})`, async ({ page }) => {
    await open(page, { lang, theme });
    const home = page.locator("#home");
    await expect(home.locator("h1")).toHaveText(lang === "en" ? "Add an AI account to start" : "برای شروع، یک حساب هوش مصنوعی اضافه کنید");
    await expect(home.locator("#welcome button[data-engine]")).toHaveCount(2);
    await expect(home.locator(".time-sep")).toBeHidden();
    expect((await home.innerText()).replace(/Dalan Console|Claude|Codex|ChatGPT/g, "")).not.toMatch(lang === "fa" ? /[A-Za-z]{3}/ : /[\u0600-\u06ff]/);  // one language
    await home.locator('#welcome button[data-engine="codex"]').click();
    await expect(page).toHaveURL(/#settings\/accounts$/);
    await expect(form(page)).toBeVisible();
    await expect(form(page).locator("select[name=provider]")).toHaveValue("codex");

    await page.goto("/console/"); await page.reload();
    await home.locator('#welcome button[data-engine="claude"]').click();
    await expect(form(page).locator("select[name=provider]")).toHaveValue("claude");

    await page.goto("/console/#chat"); await page.reload();
    await home.locator("#welcome-skip").click();
    await expect(home.locator("#welcome")).toBeHidden();
    await expect(home.locator("h1")).toHaveText(lang === "en" ? "A little room to think" : "فضایی برای فکرکردن");
    await expect(home.locator("#home-account")).toBeVisible();  // one short box instead, with the same button
    await page.reload();
    await expect(home.locator("#home-account")).toBeVisible();
    await expect(home.locator("#welcome")).toBeHidden();
    await page.goto("/console/#settings/accounts");
    await page.locator("#card-accounts .add-account").click();
    await expect(step(page, "run")).toBeVisible();
  });
}

const usable: [string, Record<string, unknown>][] = [
  ["an added Claude account", { accounts: [PC, { ...PC, name: "work", label: "Work" }], default_account: "work" }],
  ["an added Codex account", { codex_accounts: [{ ...PC, ready: true }, { ...PC, name: "side", label: "Side", ready: true }] }],
  ["this computer signed in to Claude", { signed_in: { claude: true, codex: false } }],
  ["this computer signed in to Codex", { signed_in: { claude: false, codex: true } }],
  ["a sign-in not known yet", { signed_in: { claude: null, codex: false } }],
  ["an older console with no word on it", { signed_in: undefined }],
];
for (const [why, state] of usable) {
  test(`CON-452 CON-453 CON-454 no welcome and the usual header with ${why}`, async ({ page }) => {
    await open(page, { state });
    await expect(page.locator("#btn-usage .ring")).toBeVisible();
    await expect(page.locator("#home h1")).toHaveText("A little room to think");
    await expect(page.locator("#welcome")).toBeHidden();
    await expect(page.locator("#home-account")).toBeHidden();
    await page.locator("#btn-usage").click();
    await expect(page.locator("#usage-pop")).toBeVisible();
  });
}

test("CON-452 CON-453 no welcome while the state loads or cannot be read; it comes when the answer is no", async ({ page }) => {
  await page.route("**/console/api/programs", route => route.fulfill({ json: {} }));
  await page.route("**/console/api/state", route => route.fulfill({ status: 500, json: { error: "down" } }));
  await page.goto("/console/");
  await expect(page.locator("#banner")).toContainText("down");
  await expect(page.locator("#welcome")).toBeHidden();
  await page.unroute("**/console/api/state");
  const state: Record<string, unknown> = { signed_in: { claude: null, codex: null } };
  await open(page, { state });
  await expect(page.locator("#btn-usage .ring")).toBeVisible();
  await expect(page.locator("#welcome")).toBeHidden();
  state.signed_in = { claude: false, codex: false };  // the console asked the programs in the meantime
  await expect(page.locator("#welcome")).toBeVisible({ timeout: 10000 });
});

test("CON-454 the header says Add account and opens the guide, never an empty panel (320 px)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, { path: "/console/#sessions" });
  const button = page.locator("#btn-usage");
  await expect(button).toHaveText("Add account");
  await expect(button.locator(".ring")).toHaveCount(0);
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  const brand = (await page.locator("a.brand").boundingBox())!;
  expect(brand.x + brand.width).toBeLessThanOrEqual(box.x);
  await button.click();
  await expect(page.locator("#usage-pop")).toBeHidden();
  await expect(page).toHaveURL(/#settings\/accounts$/);
  await expect(form(page)).toBeVisible();
  await expect(form(page).locator(".set-group-title")).toBeFocused();  // a screen reader starts at the guide's title
  expect(await wide(page)).toEqual([]);
});

test("CON-455 a message with no account asks for one, keeps the text and starts no chat", async ({ page }) => {
  const streams: string[] = [];
  page.on("request", r => { if (r.url().includes("/sse/chat")) streams.push(r.url()); });
  await open(page);
  await expect(page.locator("#welcome")).toBeVisible();
  await page.locator("#input").fill("hello");
  await page.locator("#composer").evaluate(f => (f as HTMLFormElement).requestSubmit());
  const box = page.locator("dialog.modal");
  await expect(box).toContainText("no AI account");
  expect(streams).toEqual([]);
  await expect(page.locator("#input")).toHaveValue("hello");
  await box.locator("button.primary").click();
  await expect(form(page)).toBeVisible();
  await expect(page.locator("#input")).toHaveValue("hello");
});

test("CON-456 the Claude steps: the command with Copy, the terminal types it and does not run it, and back", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as any).copied = text; } }, configurable: true }));
  await open(page, { path: "/console/#settings/accounts", state: { shell_enabled: true, terms: ["shell:main"] } });
  await page.locator("#card-accounts .add-account").click();
  expect(await shownSteps(page)).toEqual(["run", "approve", "details"]);  // Claude Code is here: no install step
  await expect(step(page, "run").locator("code")).toHaveText("claude setup-token");
  await expect(step(page, "run")).toContainText("Pro, Max, Ultra, Team or Enterprise");
  await expect(step(page, "details")).toContainText("one year");
  await expect(step(page, "details")).toContainText("this computer only");
  await expect(step(page, "details")).toContainText("Do not share it with anyone");
  await step(page, "run").locator("button.icon-btn").click();
  expect(await page.evaluate(() => (window as any).copied)).toBe("claude setup-token");
  await page.evaluate(() => {  // a shell that answers with its prompt
    const w = window as any; w.sent = []; w.shells = [];
    w.socket = (_: string, q: any) => {
      const c: any = { readyState: 0, send: (s: string) => w.sent.push({ shell: q.name, ...JSON.parse(s) }), close() { c.readyState = 3; } };
      w.shells.push(q.name);
      setTimeout(() => { c.readyState = 1; c.onopen?.(); c.onmessage?.({ data: new TextEncoder().encode("me@home:~$ ").buffer }); }, 50);
      return c;
    };
  });
  await form(page).locator("input[name=name]").fill("work");
  await step(page, "run").locator("button.guide-term").click();
  await expect(page.locator("#view-term")).toBeVisible();
  const typed = () => page.evaluate(() => (window as any).sent.filter((m: any) => m.t === "in"));
  await expect.poll(typed).toEqual([{ shell: "2", t: "in", d: "claude setup-token" }]);  // its own new tab, no Enter
  expect(await page.evaluate(() => (window as any).shells)).toEqual(["2"]);
  await expect(page.locator("#term-note")).toContainText("Enter");
  await page.locator("#term-note button").click();
  await expect(form(page).locator("input[name=name]")).toHaveValue("work");  // the steps are as they were left
  await expect(form(page)).toBeVisible();
});

test("CON-456 with the shell off there is no terminal button; a missing Claude Code is the first step", async ({ page }) => {
  await open(page, { path: "/console/#settings/accounts", state: { shell_enabled: false }, programs: { claude: program("claude", { found: false, path: "", version: "" }) } });
  await page.locator("#card-accounts .add-account").click();
  expect(await shownSteps(page)).toEqual(["program", "run", "approve", "details"]);
  await expect(step(page, "program").locator("button.program-install")).toBeVisible();
  await expect(step(page, "run").locator("button.guide-term")).toBeHidden();
  await expect(step(page, "run").locator("code")).toHaveText("claude setup-token");
});

test("CON-457 CON-459 a token pasted in pieces is made whole, a wrong text is said beside the field, and nothing of it stays", async ({ page }) => {
  const sent: any[] = [], state: Record<string, unknown> = {};
  await open(page, { path: "/console/#settings/accounts", state });
  await page.route("**/console/api/accounts/add", async route => {
    sent.push(route.request().postDataJSON());
    Object.assign(state, { accounts: [PC, { ...PC, name: "work", label: "Work" }], default_account: "work" });
    const now = await page.evaluate(() => (window as any).api("/api/state"));
    await route.fulfill({ json: now });
  });
  await page.locator("#card-accounts .add-account").click();
  const token = form(page).locator("input[name=token]"), error = form(page).locator("#token-error");
  await expect(token).toHaveAttribute("type", "password");
  await form(page).locator("input[name=name]").fill("work");
  await token.fill("hello");
  await form(page).locator("button[type=submit]").click();
  await expect(error).toContainText("sk-ant-");
  await expect(token).toHaveAttribute("aria-invalid", "true");
  expect(sent).toEqual([]);
  await form(page).locator("input[name=name]").fill("my work");
  await token.fill(`  ${TOKEN.slice(0, 20)} \u200b${TOKEN.slice(20, 41)}\u00a0 ${TOKEN.slice(41)} `);
  await expect(token).toHaveValue(TOKEN);
  await expect(error).toBeHidden();
  const paste = (text: string) => token.evaluate((input, text) => {
    const data = new DataTransfer(); data.setData("text/plain", text);
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await paste(`$ claude setup-token\n\nYour token:\n\n${TOKEN.slice(0, 38)}\n${TOKEN.slice(38)}\n\nKeep it safe. Bye.\n$ `);  // the terminal's Copy: the whole screen
  await expect(token).toHaveValue(TOKEN);
  await paste(`${TOKEN.slice(0, 38)} ${TOKEN.slice(38, 50)}\r\n\r\n${TOKEN.slice(50)}`);  // never cut short
  await expect(token).toHaveValue(TOKEN);
  await form(page).locator("button[type=submit]").click();
  await expect(form(page).locator("#name-error")).toBeVisible();  // a space in the id: said here too
  expect(sent).toEqual([]);
  await form(page).locator("input[name=name]").fill("work");
  await form(page).locator("button[type=submit]").click();
  const ready = page.locator("#card-accounts .account-ready");
  await expect(ready).toContainText("The account is ready");
  expect(sent).toEqual([{ name: "work", label: "", note: "", token: TOKEN }]);
  await expect(token).toHaveValue("");
  const left = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href + document.documentElement.outerHTML + [...document.querySelectorAll("input")].map(i => i.value).join());
  expect(left.includes(TOKEN.slice(13, 40))).toBe(false);
  await expect(page.locator("#btn-usage .ring")).toBeVisible();  // the header has its rings now
  await ready.locator("button.primary").click();
  await expect(page.locator("#home h1")).toHaveText("A little room to think");
  await expect(page.locator("#input")).toBeFocused();
  expect(await page.evaluate("S.account")).toBe("work");
});

test("CON-457 Cancel empties the token field", async ({ page }) => {
  await open(page, { path: "/console/#settings/accounts" });
  await page.locator("#card-accounts .add-account").click();
  await form(page).locator("input[name=token]").fill(TOKEN);
  await form(page).locator('button[type=button]', { hasText: "Cancel" }).click();
  await page.locator("#card-accounts .add-account").click();
  await expect(form(page).locator("input[name=token]")).toHaveValue("");
});

test("CON-459 a token that Claude refuses is said, and the way back keeps the names", async ({ page }) => {
  const state: Record<string, unknown> = {};
  await open(page, { path: "/console/#settings/accounts", state });
  await page.route("**/console/api/usage*", route => route.fulfill({ json: [{ name: "work", error: "Claude answered 401: invalid" }] }));
  await page.route("**/console/api/accounts/add", async route => {
    Object.assign(state, { accounts: [PC, { ...PC, name: "work", label: "Work" }], default_account: "work" });
    await route.fulfill({ json: { accounts: state.accounts, default_account: "work" } });
  });
  await page.locator("#card-accounts .add-account").click();
  await form(page).locator("input[name=name]").fill("work");
  await form(page).locator("input[name=label]").fill("Work");
  await form(page).locator("input[name=token]").fill(TOKEN);
  await form(page).locator("button[type=submit]").click();
  const ready = page.locator("#card-accounts .account-ready");
  await expect(ready).toContainText("Claude did not accept this token");
  await ready.locator("button.primary").click();
  await expect(form(page).locator("input[name=name]")).toHaveValue("work");
  await expect(form(page).locator("input[name=label]")).toHaveValue("Work");
  await expect(form(page).locator("input[name=token]")).toHaveValue("");
});

test("CON-458 CON-459 the Codex steps: the code, the page waits, an expired code, try again, and it adds itself", async ({ page }) => {
  const state: Record<string, unknown> = {}, adds: any[] = [], cancels: any[] = [];
  let login: object = { state: "waiting", url: "https://auth.example.test/codex/device", code: "ABCD-12345" };
  await open(page, { state });
  await page.route("**/console/api/codex-accounts/add", async route => { adds.push(route.request().postDataJSON()); await route.fulfill({ json: { state: "waiting", url: "https://auth.example.test/codex/device", code: adds.length === 1 ? "ABCD-12345" : "WXYZ-67890" } }); });
  await page.route("**/console/api/codex-accounts/login*", route => route.fulfill({ json: login }));
  await page.route("**/console/api/codex-accounts/cancel", async route => { cancels.push(route.request().postDataJSON()); await route.fulfill({ json: {} }); });
  await page.locator('#welcome button[data-engine="codex"]').click();
  expect(await shownSteps(page)).toEqual(["details", "signin"]);
  await expect(form(page).locator("button[type=submit]")).toHaveText("Sign in");
  await form(page).locator("input[name=name]").fill("side");
  await form(page).locator("button[type=submit]").click();
  const box = page.locator("#card-accounts .login-box:not(.account-ready)");
  await expect(box.locator(".login-code")).toHaveText("ABCD-12345");
  await expect(box.locator("ol.guide-steps > li")).toHaveCount(3);
  await expect(box.locator("a.button")).toHaveAttribute("href", "https://auth.example.test/codex/device");
  await expect(box.locator("a.button")).toHaveAttribute("rel", "noopener noreferrer");

  await page.reload();  // the phone closed the page: it goes on with the same code
  await expect(box.locator(".login-code")).toHaveText("ABCD-12345");
  login = { state: "failed", url: "", code: "", error: "Error: device code expired" };
  await expect(box).toContainText("The code expired", { timeout: 10000 });
  login = { state: "waiting", url: "https://auth.example.test/codex/device", code: "WXYZ-67890" };
  await box.locator("button.primary").click();
  await expect(box.locator(".login-code")).toHaveText("WXYZ-67890");
  expect(adds.map(a => [a.name, a.way])).toEqual([["side", "chatgpt"], ["side", "chatgpt"]]);

  Object.assign(state, { codex_accounts: [{ ...PC, ready: true }, { ...PC, name: "side", label: "Side", ready: true }], default_codex_account: "side", default_engine: "codex", main_defaults: { engine: "codex" } });
  login = { state: "done", url: "", code: "" };
  const ready = page.locator("#card-accounts .account-ready");
  await expect(ready).toContainText("The account is ready", { timeout: 10000 });  // no other press
  await expect(box).toBeHidden();
  await ready.locator("button.primary").click();
  await expect(page.locator("#input")).toBeFocused();
  expect(await page.evaluate("[S.engine, S.codexAccount]")).toEqual(["codex", "side"]);
  expect(cancels).toEqual([]);
});

test("CON-458 Cancel ends the sign-in; a failure and a missing Codex are said in plain words", async ({ page }) => {
  const cancels: any[] = [];
  let answer: object = { state: "waiting", url: "https://auth.example.test/codex/device", code: "ABCD-12345" };
  await open(page, { path: "/console/#settings/accounts" });
  await page.route("**/console/api/codex-accounts/add", route => route.fulfill({ json: answer }));
  await page.route("**/console/api/codex-accounts/login*", route => route.fulfill({ json: answer }));
  await page.route("**/console/api/codex-accounts/cancel", async route => { cancels.push(route.request().postDataJSON()); await route.fulfill({ json: {} }); });
  const start = async () => {
    await page.locator("#card-accounts .add-account").click();
    await form(page).locator("select[name=provider]").selectOption("codex");
    await form(page).locator("input[name=name]").fill("side");
    await form(page).locator("button[type=submit]").click();
  };
  await start();
  const box = page.locator("#card-accounts .login-box:not(.account-ready)");
  await box.locator("button", { hasText: "Cancel" }).click();
  await expect(box).toBeHidden();
  expect(cancels).toEqual([{ name: "side" }]);
  await page.reload();
  await expect(page.locator("#card-accounts .add-account")).toBeVisible();
  await expect(box).toBeHidden();  // a cancelled sign-in never comes back
  answer = { state: "failed", url: "", code: "", error: "Error: no network" };
  await start();
  await expect(box).toContainText("no network");
  await expect(box.locator("button.primary")).toHaveText("Try again");
  await box.locator("button", { hasText: "Close" }).click();
  await expect(box).toBeHidden();

  await page.route("**/console/api/programs", route => route.fulfill({ json: { claude: program("claude"), codex: program("codex", { found: false, path: "", version: "" }) } }));
  await page.reload();
  await page.locator("#card-accounts .add-account").click();
  await form(page).locator("select[name=provider]").selectOption("codex");
  expect(await shownSteps(page)).toEqual(["program", "details", "signin"]);
  await expect(step(page, "program").locator('[data-program="codex"] button.program-install')).toBeVisible();
});

test("CON-453 CON-459 the gallery shows the first account's parts", async ({ page }) => {
  await page.goto("/console/#gallery");
  await expect(page.locator("#gallery-first .guide-steps > li")).toHaveCount(2);
  await expect(page.locator("#gallery-first .account-ready")).toBeVisible();
});

test("CON-459 a later account leaves the default: ready, with no first chat", async ({ page }) => {
  const work = { ...PC, name: "work", label: "Work" }, state: Record<string, unknown> = { accounts: [PC, work], default_account: "work" };
  await open(page, { path: "/console/#settings/accounts", state });
  await page.route("**/console/api/accounts/add", async route => {
    state.accounts = [PC, work, { ...PC, name: "home", label: "Home" }];
    await route.fulfill({ json: { accounts: state.accounts, default_account: "work" } });
  });
  await page.locator("#card-accounts .add-account").click();
  await form(page).locator("input[name=name]").fill("home");
  await form(page).locator("input[name=token]").fill(TOKEN);
  await form(page).locator("button[type=submit]").click();
  const ready = page.locator("#card-accounts .account-ready");
  await expect(ready).toContainText("The account is ready");
  await expect(ready.locator("button")).toHaveCount(1);
  await ready.locator("button").click();
  await expect(ready).toBeHidden();
});

// Every size, language and theme: nothing leaves the screen, every field has its name, and each action can be pressed.
for (const [width, height] of [[320, 740], [390, 844], [740, 360], [1280, 800]] as const) {
  for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) {
    test(`CON-453 CON-456 CON-458 CON-459 the guide fits ${width}x${height} (${lang}, ${theme})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const shot = (name: string) => page.screenshot({ path: `test-results/session-card/first-${name}-${lang}-${theme}-${width}.png`, animations: "disabled" });
      const inside = async (sel: string) => {
        const out = await page.locator(sel).evaluateAll(all => all.filter(e => (e as HTMLElement).offsetParent).map(e => ({ r: e.getBoundingClientRect(), s: e.textContent }))
          .filter(({ r }) => r.left < -0.5 || r.right > innerWidth + 0.5 || r.height < 24).map(({ r, s }) => `${s}: ${r.left}..${r.right} h${r.height}`));
        expect(out).toEqual([]);
        expect(await wide(page)).toEqual([]);
      };
      const state: Record<string, unknown> = { shell_enabled: true };
      await open(page, { lang, theme, state });
      await expect(page.locator("#welcome")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "fa" ? "rtl" : "ltr");
      await inside("#welcome button, #btn-usage");
      const seen = await page.locator('#welcome button[data-engine="codex"]').evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector("#home")!.getBoundingClientRect().bottom + 0.5);
      expect(seen).toBe(true);  // both choices show without a scroll
      await shot("welcome");

      await page.locator('#welcome button[data-engine="claude"]').click();
      await expect(step(page, "run")).toBeVisible();
      await inside("#card-accounts form button, #card-accounts form input, #card-accounts form select, #card-accounts form code");
      const unnamed = await form(page).evaluate(f => [...f.querySelectorAll<HTMLElement>("input, select, button")].filter(e => e.offsetParent && !((e as HTMLInputElement).labels?.length || e.getAttribute("aria-label") || e.textContent!.trim())).length);
      expect(unnamed).toBe(0);
      const title = await form(page).locator(".set-group-title").evaluate(e => { const v = document.querySelector("#view-settings")!.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top - v.top; });
      expect(title).toBeGreaterThanOrEqual(0);
      expect(title).toBeLessThan(height / 3);  // the steps start at the top of the screen
      await shot("claude");
      await step(page, "details").scrollIntoViewIfNeeded();
      await form(page).locator("button[type=submit]").scrollIntoViewIfNeeded();
      await shot("claude-end");
      if (width === 390) {  // all the steps in one picture
        await page.setViewportSize({ width, height: 1500 });
        await form(page).evaluate(f => f.scrollIntoView({ block: "start" }));
        await shot("claude-all");
        await page.setViewportSize({ width, height });
      }

      await page.route("**/console/api/codex-accounts/add", route => route.fulfill({ json: { state: "waiting", url: "https://auth.example.test/codex/device", code: "ABCD-12345" } }));
      let login: object = { state: "waiting", url: "https://auth.example.test/codex/device", code: "ABCD-12345" };
      await page.route("**/console/api/codex-accounts/login*", route => route.fulfill({ json: login }));
      await form(page).locator("select[name=provider]").selectOption("codex");
      await form(page).locator("input[name=name]").fill("work");
      await form(page).locator(".set-group-title").scrollIntoViewIfNeeded();
      await shot("codex");
      await form(page).locator("button[type=submit]").click();
      await expect(page.locator(".login-box .login-code")).toBeVisible();
      await inside(".login-box button, .login-box a.button, .login-box .login-code");
            await shot("codex-code");

      Object.assign(state, { codex_accounts: [{ ...PC, ready: true }, { ...PC, name: "work", label: lang === "fa" ? "کار" : "Work", ready: true }], default_codex_account: "work", default_engine: "codex", main_defaults: { engine: "codex" } });
      login = { state: "done", url: "", code: "" };
      await expect(page.locator(".account-ready")).toBeVisible({ timeout: 10000 });
      await inside(".account-ready button");
      await expect(page.locator(".account-ready button.primary")).toBeVisible();  // the first chat
      await page.locator(".toast").evaluateAll(all => all.forEach(e => e.remove()));
      await shot("ready");
    });
  }
}
