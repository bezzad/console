// Rules: CON-421, CON-420, CON-419, CON-418, CON-352, CON-353, CON-319, CON-318, CON-317, CON-312, CON-310, CON-309, CON-304, CON-303, CON-302, CON-301, CON-297, CON-295, CON-294, CON-293, CON-291, CON-290, CON-289, CON-287, CON-272, CON-273, CON-274, CON-271, CON-254, CON-188, CON-201, CON-252, CON-217, CON-206, CON-216, CON-215, CON-221, CON-220, CON-200, CON-191, CON-187, CON-186, CON-185, CON-184, CON-183, CON-182, CON-181, CON-180, CON-179, CON-178, CON-173, CON-172, CON-171, CON-167, CON-166, CON-163, CON-161, CON-162, CON-130, CON-131, CON-113, CON-114, CON-105, CON-106, CON-111, CON-97, CON-96, CON-89, CON-88, CON-78, CON-79, CON-80, CON-76, CON-77, CON-75, CON-74, CON-73, CON-72, CON-71, CON-63, CON-64, CON-65, CON-60, CON-61, CON-54, CON-53, CON-49, CON-47, CON-45, CON-30, CON-31, CON-36, CON-38, CON-39, CON-40, CON-41, CON-42, CON-43, CON-44, CON-46, CON-51, CON-52
// The console's page in a real browser (Chromium, and WebKit as an iPhone): every code block of the chat has a copy button at its
// top right that copies only its text, in both languages and both themes; the chat bar shows the project as a badge.
import { devices, expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// The console page asks again by itself, so a mocked request can still be on its way when a test ends; its handler must not
// fail a test that already passed ("Response has been disposed").
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: "ignoreErrors" }); });

/** CON-181: a project's chat opens from the Projects tab (the Chat tab starts general chats only). */
async function openProject(page: Page) {
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
}

async function openNewSession(page: Page, language: "en" | "fa", theme: "light" | "dark") {
  await page.addInitScript(([lang, th]) => {
    localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as any).copied = text; } }, configurable: true });
  }, [language, theme]);
  await page.goto("/console/");
  await expect(page.locator("#home")).toBeVisible();
  await openProject(page);
  await page.locator("#input").fill("hello");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator("#chat-title")).toContainText("ArcaneBot");  // CON-215: the parent session is titled by its project
  await expect(page.locator("#input")).toHaveValue("");
  await expect.poll(() => page.evaluate("S.out.length")).toBe(0);  // CON-113: the console took "hello"
}

for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-31 the title of a new session carries the project (${language}, ${theme})`, async ({ page }) => {
    await openNewSession(page, language, theme);
    // CON-215, CON-254: the project's main chat: its project as the title, no grey line, the state dot after the name
    await expect(page.locator("#chat-title .title-text")).toHaveText("ArcaneBot");
    await expect(page.locator("#chat-project")).toBeHidden();
    await expect(page.locator("#chat-title + #chat-state")).toBeVisible();
    // it fits the bar: nothing scrolls sideways
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test(`CON-30 a code block has a copy button at its top right (${language}, ${theme})`, async ({ page }) => {
    await openNewSession(page, language, theme);
    await page.evaluate(() => {
      (window as any).add((window as any).md("Run:\n\n```bash\nnpm test\necho done\n```\n\nand `inline` stays plain."), "msg assistant");
      (window as any).addTool({ id: "t1", name: "Bash", summary: "ls", input: { command: "ls -la" } });
    });
    const boxes = page.locator("#messages .codebox");
    await expect(boxes).toHaveCount(2);
    // inline code has none
    await expect(page.locator("#messages code:not(pre code)").first()).toHaveText("inline");
    const answer = boxes.first();
    const pre = await answer.locator("pre").boundingBox(), button = await answer.locator(".copy-btn").boundingBox();
    expect(button!.y).toBeLessThan(pre!.y + 16);
    expect(button!.x + button!.width).toBeGreaterThan(pre!.x + pre!.width - 16);
    expect(button!.x + button!.width).toBeLessThanOrEqual(pre!.x + pre!.width);
    await answer.locator(".copy-btn").click();
    expect(await page.evaluate(() => (window as any).copied)).toBe("npm test\necho done");
    // a tool's box (closed until opened) copies its own text
    await page.locator("#messages .tool > summary").click();
    await page.locator("#messages .tool .copy-btn").click();
    expect(await page.evaluate(() => (window as any).copied)).toContain("ls -la");
  });
}

// CON-36, CON-39: select mode. A Select button, a long press, a tap that ticks (never opens), a big checkbox of its own; then one question for all.
async function openSessions(page: Page, language: "en" | "fa", theme: "light" | "dark") {
  await page.addInitScript(([lang, th]) => {
    localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th);
    (window as any).bulkBodies = [];
    const real = window.fetch.bind(window);
    window.fetch = (input: any, init?: any) => { if (String(input).includes("sessions/bulk")) (window as any).bulkBodies.push(JSON.parse(init.body)); return real(input, init); };
  }, [language, theme]);
  await page.goto("/console/#sessions");
  await expect(page.locator("#sessions .sess")).toHaveCount(4);
}

for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-36 CON-39 select mode: tap ticks and never opens, select all, archive them (${language}, ${theme})`, async ({ page }) => {
    await openSessions(page, language, theme);
    const boxes = page.locator("#sessions .sess-check");
    await expect(boxes).toHaveCount(0);                 // no checkbox until select mode is on
    await expect(page.locator("#sel-bar")).toBeHidden();
    await page.locator("#btn-select").click();
    await expect(page.locator("#sel-bar")).toBeVisible();
    await expect(boxes).toHaveCount(3);                 // the one outside the folders can not be picked
    const box = await page.locator("#sessions .sess-pick").first().boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(40); expect(box!.height).toBeGreaterThanOrEqual(40);
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();   // a tap on the card itself
    await expect(page.locator("#view-sessions")).toBeVisible();                       // it did not open the session
    await expect(boxes.first()).toBeChecked();
    await expect(page.locator("#sel-bar .sel-count")).toContainText(language === "en" ? "1 selected" : "۱");
    await page.locator("#sel-all").check();
    expect(await boxes.evaluateAll(list => list.every(b => (b as HTMLInputElement).checked))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // CON-111: none of them is archived, so Delete can not take them; Archive takes all three
    await expect(page.locator("#sel-delete")).toBeDisabled();
    await page.locator("#sel-archive").click();
    await expect.poll(() => page.evaluate(() => (window as any).bulkBodies.length)).toBe(1);
    const body = await page.evaluate(() => (window as any).bulkBodies[0]);
    expect(body.action).toBe("archive");
    expect(body.sids).toHaveLength(3);
    expect(body.sids).not.toContain("ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee");
  });

  test(`CON-39 a long press on a card turns select mode on and ticks it (${language}, ${theme})`, async ({ page }) => {
    await openSessions(page, language, theme);
    const card = page.locator("#sessions .sess").first();
    const at = (await card.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(page.locator("#sel-bar")).toBeVisible();
    await expect(page.locator("#sessions .sess-check").first()).toBeChecked();
    await expect(page.locator("#view-sessions")).toBeVisible();     // the release is not a tap that opens it
  });
}

// CON-88, CON-89: a card shows the session's own account (none when unknown), a local model as Ollama / model / Local;
// title and state start at the page's side; the one action sits at the top end. More in sessionCard.spec.ts.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-88 CON-89 a session card shows its own account, rows at the page side, one action at the top end (${language}, ${theme})`, async ({ page }) => {
    await page.route("**/console/api/sessions", async route => {
      const list = await (await route.fetch()).json();
      const ok = list.filter((s: any) => s.allowed);
      ok.forEach((s: any, i: number) => { s.provider = i === 2 ? "ollama" : "claude"; s.ai_account = i === 0 ? "work" : null; s.ai_model = i === 2 ? "gemma4:latest" : null; });
      ok[2].title = "Local one";
      ok[0].title = "نصب کنسول دالان و حل مشکل";  // a Persian title on both pages
      await route.fulfill({ json: list });
    });
    await openSessions(page, language, theme);
    const cards = page.locator("#sessions .sess:not(.off)");
    await expect(cards.first().locator(".sess-ai .sess-badge.model")).toHaveText(["Claude"]);  // CON-191: no model known: its engine
    await expect(cards.first().locator(".sess-meta")).toContainText("work");   // CON-175: the account is on the last line
    await expect(cards.nth(1).locator(".sess-ai .sess-badge.model")).toHaveText(["Claude"]);   // no default account
    await expect(cards.filter({ hasText: "Local one" }).locator(".sess-ai .sess-badge.model")).toHaveText(["gemma4"]);
    await expect(cards.filter({ hasText: "Local one" }).locator(".sess-icon svg.icon-monitor")).toHaveCount(1);  // CON-191: a local model's chat
    const first = cards.first();
    // the title's text and the chips row's first box start at the same edge
    const edge = async (sel: string, text: boolean) => {
      const r = await first.locator(sel).evaluate((el, text) => {
        let b = el.getBoundingClientRect();
        if (text) { const range = document.createRange(); range.selectNodeContents(el); b = range.getBoundingClientRect(); }
        return { l: b.left, r: b.right };
      }, text);
      return language === "en" ? r.l : r.r;
    };
    expect(Math.abs(await edge(".sess-title", true) - await edge(".sess-ai .sess-group > :first-child", false))).toBeLessThanOrEqual(2);
    // the one main action (Archive) at the bottom end (CON-175); Pin (CON-156) sits before it
    const card = (await first.boundingBox())!, act = (await first.locator(".sess-act .icon-btn:not(.pin)").boundingBox())!;
    await expect(first.locator(".sess-act .icon-btn:not(.pin)")).toHaveCount(1);
    expect(card.y + card.height - (act.y + act.height)).toBeLessThanOrEqual(20);
    expect(act.width).toBeGreaterThanOrEqual(32); expect(act.height).toBeGreaterThanOrEqual(32);
    if (language === "en") expect(card.x + card.width - (act.x + act.width)).toBeLessThanOrEqual(20);
    else expect(act.x - card.x).toBeLessThanOrEqual(20);
  });
}

// CON-38: another build while a draft is typed: no reload (the draft stays), a banner with a Reload button.
test("CON-38 a new build with a typed draft shows a Reload banner", async ({ page }) => {
  await page.route("**/console/api/build", route => route.fulfill({ json: { build: "newer" } }));
  await page.goto("/console/");
  await expect(page.locator("#home")).toBeVisible();
  await page.locator("#input").fill("my draft");
  await page.evaluate(() => { (window as any).checkPage(); });
  await expect(page.locator("#banner-reload")).toBeVisible();
  await expect(page.locator("#input")).toHaveValue("my draft");
});

// CON-41: every account of the store is listed (never pc, CON-302); with none the card names the folder. CON-40: Hard refresh reloads the page.
test("CON-41 CON-40 CON-171 CON-302 accounts card lists every account, explains an empty list, and hard refresh reloads", async ({ page }) => {
  const state = async (accounts: string[]) => {
    await page.route("**/console/api/state", async route => {
      const real = await route.fetch(); const body = await real.json();
      body.accounts = ["pc", ...accounts].map(name => ({ name, label: name, added: "2026-12-01", note: "" })); body.home = "/home/me/.config/dalan/console";
      await route.fulfill({ json: body });
    });
  };
  await state(["work", "personal"]);
  await page.goto("/console/#settings/accounts");
  await expect(page.locator("#card-accounts .acct-card")).toHaveCount(2);
  await expect(page.locator('#card-accounts .acct-card[data-account="pc"]')).toHaveCount(0);
  await expect(page.locator("#acct-folder-hint")).toHaveCount(0);
  expect(await page.locator("#card-accounts").innerText()).not.toContain("null");
  // CON-171: cards, each with Edit and Remove
  await expect(page.locator("#card-accounts .acct-card").first().locator("button.edit-account")).toHaveCount(1);
  await expect(page.locator("#card-accounts .acct-card").nth(1).locator("button.edit-account")).toHaveCount(1);
  await page.unroute("**/console/api/state");
  await state([]);
  await page.reload();
  await expect(page.locator("#acct-folder-hint")).toContainText("/home/me/.config/dalan/console");
  await page.goto("/console/#settings/console");
  await page.evaluate(() => (window as any).__before = 1);
  const button = page.locator("#btn-hard");
  await Promise.all([page.waitForEvent("load"), button.click()]);
  expect(await page.evaluate(() => (window as any).__before)).toBeUndefined();   // a fresh page
});

// CON-177: the Console page is a hero card over an Installation box and a Maintenance box.
for (const lang of ["en", "fa"] as const) {
  test(`CON-177 the Console page has a hero card and two boxes (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/console/#settings/console");
    await expect(page.locator("#card-console .con-hero")).toBeVisible();
    await expect(page.locator("#card-console .con-hero .status-pill.ok")).toBeVisible();
    await expect(page.locator("#card-console .set-sec")).toHaveCount(3);  // CON-187: Source after the two boxes
    await expect(page.locator("#card-console .set-sec").first().locator(".set-row")).toHaveCount(2);
    await expect(page.locator("#card-console .set-sec").nth(1).locator("#btn-hard")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-42, CON-43: voice dictation. A fake SpeechRecognition stands in for the browser's.
async function openWithSpeech(page: Page, language: "en" | "fa", supported = true) {
  await page.addInitScript(([lang, ok]) => {
    localStorage.setItem("dalan.lang", lang);
    localStorage.setItem("ac.speech", "false");  // test the explicitly selected browser service
    if (!ok) { for (const k of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, k, { value: undefined, configurable: true }); return; }
    class Fake { lang = ""; continuous = false; interimResults = false; onresult: any; onend: any; onerror: any;
      start() { (window as any).rec = this; (window as any).recLang = this.lang; (window as any).starts = ((window as any).starts || 0) + 1; }
      stop() { if ((window as any).slowStop) { (window as any).stopped = this; return; } setTimeout(() => this.onend?.(), 0); } abort() { this.onend?.(); } }
    (window as any).SpeechRecognition = (window as any).webkitSpeechRecognition = Fake;
    const sayResults = (resultIndex: number, ...parts: [string, boolean][]) => (window as any).rec.onresult({
      resultIndex, results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }))
    });
    (window as any).sayResults = sayResults;
    (window as any).say = (...parts: string[]) => sayResults(0, ...parts.map(p => [p, true] as [string, boolean]));
  }, [language, supported] as const);
  await page.goto("/console/");
  await expect(page.locator("#home")).toBeVisible();
}

for (const language of ["en", "fa"] as const) {
  test(`CON-42 the microphone types the heard words live after the text, and stops (${language})`, async ({ page }) => {
    await openWithSpeech(page, language);
    const mic = page.locator("#btn-mic"), input = page.locator("#input");
    await input.fill("hello");
    await expect(mic).toBeVisible();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    await mic.click();
    await expect(mic).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => (window as any).say("سلام"));
    await expect(input).toHaveValue("hello سلام");
    await page.evaluate(() => (window as any).sayResults(1, ["سلام", true], [" دنیا", true]));
    await expect(input).toHaveValue("hello سلام دنیا");
    await mic.click();
    await expect(mic).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test("CON-42 without speech recognition there is no microphone button", async ({ page }) => {
  await openWithSpeech(page, "en", false);
  await expect(page.locator("#btn-mic")).toBeHidden();
  await expect(page.locator("#mic-anchor")).toBeHidden();
});

test("CON-44 CON-46 a refused microphone explains what to do, step by step, and the button is not active", async ({ page }) => {
  await page.addInitScript(() => {  // a desktop browser, also under the iPhone project
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36", configurable: true });
    Object.defineProperty(navigator, "platform", { value: "Linux x86_64", configurable: true });
    Object.defineProperty(navigator, "maxTouchPoints", { value: 0, configurable: true });
  });
  await openWithSpeech(page, "en");
  await page.locator("#btn-mic").click();
  await expect(page.locator("#btn-mic")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => (window as any).rec.onerror({ error: "not-allowed" }));
  const box = page.locator("dialog.modal");
  await expect(box).toContainText("Microphone permission");
  await expect(box.locator("ol.mic-help li")).toHaveCount(2);  // not on iOS: the lock icon steps
  await expect(box).toContainText("keyboard");
  await expect(page.locator("#btn-mic")).toHaveAttribute("aria-pressed", "false");
});

test("CON-46 CON-51 Persian on an iPhone Home Screen app is a missing language, not a refused permission, and English is one press away", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", configurable: true }); Object.defineProperty(navigator, "standalone", { value: true, configurable: true }); });
  await openWithSpeech(page, "fa");
  await page.locator("#btn-mic").click();
  await page.evaluate(() => (window as any).rec.onerror({ error: "service-not-allowed" }));
  const box = page.locator("dialog.modal");
  await expect(box).toContainText("زبان فارسی را ندارد");
  await expect(box).not.toContainText("اجازهٔ میکروفون داده نشد");
  await expect(box).not.toContainText("صفحهٔ اصلی");
  await expect(box).toContainText("service-not-allowed · fa-IR");
  await box.getByRole("button", { name: "گفتن به انگلیسی" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).recLang)).toBe("en-US");  // starts once the box has closed
  await expect(page.locator("#btn-mic")).toHaveAttribute("title", / · EN$/);  // CON-215: no badge; the language is in its name
  await expect(page.locator("#btn-mic")).toHaveAttribute("aria-pressed", "true");
});

test("CON-46 on an iPhone in the browser the steps are Settings, Dictation, and open it again", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", configurable: true }); });
  await openWithSpeech(page, "en");
  await page.locator("#btn-mic").click();
  await page.evaluate(() => (window as any).rec.onerror({ error: "not-allowed" }));
  await expect(page.locator("dialog.modal ol.mic-help li")).toHaveCount(3);
  await expect(page.locator("dialog.modal")).toContainText("Enable Dictation");
});

test("CON-43 dictation follows the page language; a long press opens the language menu, a tap does not", async ({ page }) => {
  await openWithSpeech(page, "fa");
  await expect(page.locator("#btn-mic")).toHaveAttribute("title", / · FA$/);  // CON-215: no badge; the language is in its name
  await expect(page.locator("#btn-mic")).toHaveAccessibleName(/FA/);
  await page.locator("#btn-mic").click();  // a tap: starts, no menu
  expect(await page.evaluate(() => (window as any).recLang)).toBe("fa-IR");
  await expect(page.locator("#mic-menu")).toBeHidden();
  await page.locator("#btn-mic").click();
  await page.locator("#btn-mic").dispatchEvent("contextmenu");  // what a long press raises on a phone
  await expect(page.locator("#mic-menu button")).toHaveCount(2);
  await page.locator("#mic-menu button", { hasText: "EN" }).click();
  await expect(page.locator("#btn-mic")).toHaveAttribute("title", / · EN$/);  // CON-215: no badge; the language is in its name
  await expect(page.locator("#btn-mic")).toHaveAccessibleName(/EN/);
  await expect(page.locator("#mic-menu")).toBeHidden();
  await page.locator("#btn-mic").click();
  expect(await page.evaluate(() => (window as any).recLang)).toBe("en-US");
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("fa");
  await expect(page.locator("#btn-lang-dict")).toHaveCount(0);  // no separate language button
});

test("CON-166 the recognition language picked in Settings drives the microphone and stays when the page language changes", async ({ page }) => {
  await openWithSpeech(page, "fa");
  await page.evaluate(() => { location.hash = "settings/language"; });
  await page.locator("#set-dict").selectOption("en-GB");
  await expect(page.locator("#btn-mic")).toHaveAttribute("title", / · EN$/);  // CON-215: no badge; the language is in its name
  await page.locator('#card-language .lang-opt[data-lang="en"]').click();
  await page.locator('#card-language .lang-opt[data-lang="fa"]').click();
  await expect(page.locator("#btn-mic")).toHaveAttribute("title", / · EN$/);  // CON-215: no badge; the language is in its name
  await page.goBack();  // back to the new chat, where the microphone is
  await expect(page.locator("#home")).toBeVisible();
  await page.locator("#btn-mic").click();
  expect(await page.evaluate(() => (window as any).recLang)).toBe("en-GB");
});

test("CON-43 a press held for half a second opens the language menu and the release does not start dictation", async ({ page }) => {
  await openWithSpeech(page, "en");
  const box = (await page.locator("#btn-mic").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
  await expect(page.locator("#mic-menu")).toBeVisible();
  await expect(page.locator("#btn-mic")).toHaveAttribute("aria-pressed", "false");
});

test("CON-45 the add account form survives a refresh and a blur; an account can be edited", async ({ page }) => {
  await page.route("**/console/api/state", async route => {
    const real = await route.fetch(); const body = await real.json();
    body.accounts = ["pc", "work"].map(name => ({ name, label: name === "work" ? "Work" : name, added: "2026-12-01", note: "main" }));
    await route.fulfill({ json: body });
  });
  await page.goto("/console/#settings/accounts");
  await page.locator("#card-accounts [data-icon=plus]").click();
  const form = page.locator("#card-accounts form.add-form:not(.edit-form)");
  await expect(form).toBeVisible();
  await form.locator("[name=name]").fill("pers");
  await form.locator("[name=label]").fill("Personal");
  await form.locator("[name=token]").focus();
  await form.locator("[name=name]").focus();
  await page.evaluate(() => (window as any).loadUsage(true));   // the same redraw the 20 s refresh does
  await expect(form).toBeVisible();
  await expect(form.locator("[name=name]")).toHaveValue("pers");
  await expect(form.locator("[name=label]")).toHaveValue("Personal");
  // edit: opens a form with the current display name and note
  await page.locator('#card-accounts .acct-card[data-account="work"]').locator("button.edit-account").click();  // CON-302: no pc card
  const edit = page.locator("#card-accounts form.edit-form");
  await expect(edit.locator("[name=label]")).toHaveValue("Work");
  await expect(edit.locator("[name=note]")).toHaveValue("main");
});

// CON-63..57: the Codex accounts card: the default one, add with a ChatGPT sign-in (the address as a button, the code with a
// copy button), edit; it stays open through a redraw.
test("CON-63 CON-64 CON-65 Codex accounts are cards of AI accounts (CON-239): default, ChatGPT sign-in code, edit", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as any).copied = text; } }, configurable: true });
  });
  await page.route("**/console/api/state", async route => {
    const real = await route.fetch(); const body = await real.json();
    body.models = { ...body.models, codex_installed: true };
    body.codex_accounts = [{ name: "pc", label: "pc", added: "", note: "", ready: true }, { name: "home", label: "Home", added: "2026-12-03", note: "", ready: true },
      { name: "work", label: "Work", added: "2026-12-04", note: "main", ready: true }];
    body.default_codex_account = "home";
    await route.fulfill({ json: body });
  });
  const posted: any[] = [];
  await page.route("**/console/api/codex-accounts/add", async route => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ json: { state: "waiting", url: "https://auth.example.test/codex/device", code: "ABCD-12345" } });
  });
  await page.route("**/console/api/codex-accounts/login*", route => route.fulfill({ json: { state: "waiting", url: "", code: "" } }));
  await page.route("**/console/api/settings", async route => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ json: { default_codex_account: "work" } });
  });
  await page.goto("/console/#settings/codex");  // the old address opens AI accounts
  const card = page.locator("#card-accounts");
  await expect(card).toBeVisible();
  const codex = card.locator('.acct-card[data-provider="codex"]');
  await expect(codex).toHaveCount(2);
  // CON-64: the default of new Codex chats
  await codex.nth(1).locator(".acct-pick").click();
  await expect.poll(() => posted.some(p => p.default_codex_account === "work")).toBe(true);
  // CON-63: the API key field only for an API key
  await card.locator(".add-account").click();
  const form = card.locator("form.add-form:not(.edit-form)");
  await expect(form.locator("[data-for=codex-key]")).toBeHidden();
  await form.locator("select[name=provider]").selectOption("codex");
  await form.locator("select[name=way]").selectOption("key");
  await expect(form.locator("[data-for=codex-key]")).toBeVisible();
  await form.locator("select[name=way]").selectOption("chatgpt");
  await form.locator("[name=name]").fill("pers");
  await form.locator("button[type=submit]").click();
  const box = card.locator(".login-box");
  await expect(box.locator(".login-code")).toHaveText("ABCD-12345");
  await expect(box.locator("a.button")).toHaveAttribute("href", "https://auth.example.test/codex/device");
  await box.locator("button.icon-btn").click();
  expect(await page.evaluate(() => (window as any).copied)).toBe("ABCD-12345");
  expect(posted.find(p => p.name === "pers")).toMatchObject({ way: "chatgpt", key: "" });
  await page.evaluate(() => (window as any).renderAccounts());   // a redraw keeps the sign-in box
  await expect(box.locator(".login-code")).toBeVisible();
  // CON-65: edit opens with the current display name and note
  await codex.nth(1).locator("button.edit-account").click();
  await expect(card.locator("form.edit-form [name=label]")).toHaveValue("Work");
  await expect(card.locator("form.edit-form [name=note]")).toHaveValue("main");
});

// CON-47: no language or theme button in the top bar; Settings → App has the language, Appearance the theme; both stay after a reload.
test("CON-47 language and theme are set in Settings, not in the top bar", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("dalan.lang", "fa"); localStorage.setItem("dalan.theme", "light"); sessionStorage.setItem("seeded", "1"); } });
  await page.goto("/console/#settings");
  await expect(page.locator("header.top #btn-lang, header.top #btn-theme")).toHaveCount(0);
  // CON-158: the switches are in General, the theme in Appearance, the language in Language
  await expect(page.locator("#card-general input[name=tabLabels]")).toBeAttached();
  await expect(page.locator("#card-general input[name=showOutside]")).toBeAttached();
  await page.locator('#set-home .set-row[data-page="appearance"]').click();
  await page.locator("#card-appearance .theme-opt").filter({ has: page.locator("input[value=dark]") }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator('#set-home .set-row[data-page="language"]').click();
  await page.locator('#card-language .lang-opt[data-lang="en"]').click();  // CON-166: two choices
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('#card-language .lang-opt[data-lang="en"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#card-appearance input[name=theme][value=dark]")).toBeChecked();
});

// CON-78, CON-158: Settings is one list, General first, Sign out last; a row opens its page; back (button or browser) shows the list.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-78 Settings is one list; a row opens its page and back comes to the list (${language}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    let st: any = null;
    const posted: any[] = [];
    await page.route("**/console/api/state", async route => {
      if (!st) {
        st = await (await route.fetch()).json();
        st.accounts = ["pc", "work"].map(name => ({ name, label: name === "work" ? "Work" : name, added: "2026-12-01", note: "" }));
        st.default_account = "pc";
      }
      await route.fulfill({ json: st });
    });
    await page.route("**/console/api/settings", async route => {
      const b = route.request().postDataJSON(); posted.push(b);
      if (b.default_account) st.default_account = b.default_account;
      await route.fulfill({ json: { default_account: st.default_account } });
    });
    await page.goto("/console/#chat");
    await page.locator('.tabs [data-view="settings"]').click();
    await expect(page).toHaveURL(/#settings$/);
    await expect(page.locator("#set-home details")).toHaveCount(0);   // nothing folds in the list
    await expect(page.locator("#set-home")).toBeVisible();
    for (const k of ["chat", "models", "accounts", "codex", "memory", "folders", "console", "log"]) await expect(page.locator("#card-" + k)).toBeHidden();
    // CON-158: the approved menu, General first; "Settings" is written once (the page title on a phone)
    expect(await page.locator("#set-home .set-row[data-page]").evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.page)))
      .toEqual(["general", "accounts", "models", "tokens", "memory", "plugins", "devices", "network", "gateway", "appearance", "language", "console", "changes"]);
    await expect(page.locator("#set-home .set-row").nth(3)).toHaveAttribute("id", "btn-token-history");
    await expect(page.locator("#set-title")).toHaveText(language === "en" ? "Settings" : "تنظیمات");
    await expect(page.locator(".set-menu-title")).toBeHidden();
    await expect(page.locator('#set-home .set-row[data-page="accounts"] .set-value')).toHaveText("Claude");  // CON-302: the machine's own sign-in is named by its engine
    await expect(page.locator("#btn-signout")).toBeVisible();
    // the last thing of the list is Sign out
    const lastRow = await page.locator("#set-home .set-row").last().getAttribute("id");
    expect(lastRow).toBe("btn-signout");
    // AI accounts: a pick there makes an account the default, and the list says so
    await page.locator('#set-home .set-row[data-page="accounts"]').click();
    await page.locator('#card-accounts .acct-card[data-account="work"] .acct-pick').click();  // CON-240: the card is the pick
    await expect.poll(() => posted.some(p => p.default_account === "work")).toBe(true);
    await page.locator("#set-back").click();
    await expect(page.locator('#set-home .set-row[data-page="accounts"] .set-value')).toHaveText("Work");
    // a row opens its page, with its title and a back button
    await page.locator('#set-home .set-row[data-page="models"]').click();
    await expect(page).toHaveURL(/#settings\/models$/);
    await expect(page.locator("#card-models")).toBeVisible();
    await expect(page.locator("#set-home")).toBeHidden();
    await expect(page.locator("#set-title")).toHaveText(language === "en" ? "Models" : "مدل‌ها");
    await page.locator("#set-back").click();
    await expect(page).toHaveURL(/#settings$/);
    await expect(page.locator("#set-home")).toBeVisible();
    await expect(page.locator("#set-back")).toBeHidden();
    // the browser's back comes back to the list too
    await page.locator('#set-home .set-row[data-page="console"]').click();
    await expect(page.locator("#card-console")).toBeVisible();
    await page.goBack();
    await expect(page.locator("#set-home")).toBeVisible();
    await expect(page.locator("#card-console")).toBeHidden();
    await page.locator('#set-home .set-row[data-page="general"]').click();
    await expect(page.locator("#card-general")).toBeVisible();
    // the back icon points to the start of the line: left in English, right in Persian
    const back = (await page.locator("#set-back .icon").boundingBox())!, title = (await page.locator("#set-title").boundingBox())!;
    expect(language === "en" ? back.x < title.x : back.x > title.x).toBe(true);
    // it fits the phone: nothing scrolls sideways
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // every switch is a whole pill (44×26), its knob inside it, on or off
    const switches = await page.locator("#card-general input.switch").evaluateAll(list => list.map(el => {
      const box = el.getBoundingClientRect(), knob = getComputedStyle(el, "::after");
      const shift = new DOMMatrix(knob.transform === "none" ? undefined : knob.transform).m41;
      const start = parseFloat(knob.insetInlineStart), size = parseFloat(knob.width);
      return { w: box.width, h: box.height, end: start + Math.abs(shift) + size, on: (el as HTMLInputElement).checked };
    }));
    expect(switches.length).toBeGreaterThanOrEqual(3);
    expect(switches.some(s => s.on)).toBe(true);
    for (const s of switches) { expect(s.w).toBe(44); expect(s.h).toBe(26); expect(s.end).toBeLessThanOrEqual(44); }
  });
}

// CON-158: Settings as in the approved design: on a computer the menu and one page side by side, General first and
// "Settings" written once; the app's Settings never opens a project's; a project's gear opens its own block.
for (const lang of ["en", "fa"] as const) {
  test(`CON-158 settings menu beside its page, and a project's gear opens its own settings (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/");
    await openProject(page);  // inside a project's chat
    await page.locator('.tabs [data-view="settings"]').click();
    const menu = page.locator("#set-home"), word = lang === "en" ? "Settings" : "تنظیمات";
    await expect(menu).toBeVisible();
    await expect(page.locator("#card-general")).toBeVisible();
    await expect(page.locator("#card-folders")).toBeHidden();
    await expect(page.locator('#set-home .set-row[data-page="general"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#set-title")).toHaveText(lang === "en" ? "General" : "عمومی");
    await expect(page.locator("#set-back")).toBeHidden();
    expect(await page.locator("#view-settings :is(h1, h2):visible").evaluateAll((els, w) => els.filter(e => e.textContent!.trim() === w).length, word)).toBe(1);
    // side by side: the menu at the start, the page at the end
    const m = (await menu.boundingBox())!, g = (await page.locator("#card-general").boundingBox())!, top = (await page.locator(".set-bar").boundingBox())!;
    expect(Math.abs(m.y - top.y)).toBeLessThan(80);  // CON-168: the page starts with its heading, beside the menu's top
    expect(lang === "en" ? m.x < g.x : m.x > g.x).toBe(true);
    // a row opens its page beside the menu, and marks itself
    await page.locator('#set-home .set-row[data-page="devices"]').click();
    await expect(page.locator("#card-devices")).toBeVisible();
    await expect(menu).toBeVisible();
    await expect(page.locator('#set-home .set-row[data-page="devices"]')).toHaveAttribute("aria-current", "page");
    // CON-168: the page heading: the page's icon in a tile, its title and one line under it
    await expect(page.locator("#set-icon svg")).toBeVisible();
    await expect(page.locator("#set-desc")).toHaveText(lang === "en" ? "Your workspace, across your devices." : "محیط کار شما در دستگاه‌های مختلف.");
    // a project's gear opens that project's own settings (CON-168)
    await page.locator('.tabs [data-view="projects"]').click();
    const gear = page.locator(".project-item .project-gear").first();
    await expect(gear).toHaveAttribute("aria-label", new RegExp(lang === "en" ? "Project settings" : "تنظیمات پروژه"));
    await page.locator(".project-item").first().hover();  // CON-176: the gear shows on hover where there is a mouse
    await gear.click();
    await expect(page.locator("dialog.ps-dialog")).toBeVisible();
    await expect(page.locator(".ps-subtitle")).toHaveText("ArcaneBot");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.ps-dialog")).toHaveCount(0);
    // CON-190: New project opens its own dialog, its name box focused
    await page.locator('.tabs [data-view="projects"]').click();
    await page.locator("#btn-new-project").click();
    await expect(page.locator("dialog.np-dialog #np-name")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-159: every screen fits each approved size, in both languages: no sideways scroll, no clipped title.
for (const lang of ["en", "fa"] as const) {
  test(`CON-159 every screen fits every approved size (${lang})`, async ({ page }) => {
    test.setTimeout(120000);
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/console/");
    await openProject(page);
    await page.locator("#input").fill("hello");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect(page.locator("#chat-title")).toBeVisible();
    await page.evaluate(`onEvent({ t: 'assistant', text: 'Two threads.', threads: ['Fix login', 'Write the test for the payment page and its gateway'] });
      onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'working', sid: null });
      onEvent({ t: 'thread', id: 't2', title: 'Write the test for the payment page and its gateway', state: 'question', sid: 'x2' })`);
    const fits = async (where: string) => {
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push("page scrolls sideways");
        for (const el of document.querySelectorAll<HTMLElement>("h1, h2, .card-title, #chat-title, .set-label, .project-copy strong")) {
          const r = el.getBoundingClientRect();
          if (!r.width || getComputedStyle(el).visibility === "hidden" || el.closest("[hidden], .sr-only")) continue;
          if (r.left < -1 || r.right > innerWidth + 1) out.push(`${el.tagName}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
        }
        return out;
      });
      expect(bad, where).toEqual([]);
    };
    for (const [w, hgt] of [[320, 740], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [740, 360]] as const) {
      await page.setViewportSize({ width: w, height: hgt });
      for (const view of ["projects", "settings", "term"] as const) {
        await page.locator(`.tabs [data-view="${view}"]`).click();
        await fits(`${view} at ${w}×${hgt}`);
      }
      await page.locator('.tabs [data-view="chat"]').click();  // the open chat
      if (!(await page.locator("#view-chat").isVisible())) await page.locator('.tabs [data-view="chat"]').click();
      await fits(`chat at ${w}×${hgt}`);
      await page.locator('.tabs [data-view="chat"]').click();  // the chat list
      await fits(`chat list at ${w}×${hgt}`);
    }
  });
}

// CON-79: System follows the device; Light and Dark are kept.
test("CON-79 the System theme follows the device", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("dalan.lang", "en"); localStorage.setItem("dalan.theme", "dark"); sessionStorage.setItem("seeded", "1"); } });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/console/#settings/appearance");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator(".theme-opt").filter({ has: page.locator("input[value=system]") }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await bg();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(bg).not.toBe(light);
  await page.reload();
  await expect(page.locator("#card-appearance input[name=theme][value=system]")).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("dalan.theme"))).toBeNull();
});

// CON-80: Sign out asks first; then the console's cookie ends, this device forgets the page, and Dalan's logout ends the passkey.
for (const language of ["en", "fa"] as const) {
  test(`CON-80 Sign out asks, then clears this device and goes to the logout (${language})`, async ({ page }) => {
    await page.addInitScript((lang) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("dalan.lang", lang); localStorage.setItem("ac.model.claude", "opus"); sessionStorage.setItem("seeded", "1"); } }, language);
    let calls = 0;
    await page.route("**/console/api/logout", route => { calls++; return route.fulfill({ json: { next: "#signed-out" } }); });
    await page.goto("/console/#settings");
    // changed mind: nothing happens
    await page.locator("#btn-signout").click();
    await page.locator("dialog.modal button[value='']").click();
    expect(calls).toBe(0);
    expect(await page.evaluate(() => localStorage.length)).toBeGreaterThan(0);
    // agreed: the console is told, this device keeps nothing, and the page goes to the logout
    await page.locator("#btn-signout").click();
    await expect(page.locator("dialog.modal p")).toContainText(language === "en" ? "Sign out of the console?" : "از کنسول خارج می‌شوی؟");
    await page.locator("dialog.modal button.danger").click();
    await expect(page).toHaveURL(/#signed-out$/);
    expect(calls).toBe(1);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });
}

// CON-96, CON-167: Settings > Devices runs the device flows inside the console, on Dalan's own calls (SITE-61, SITE-62).
const QR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0z"/></svg>';
for (const language of ["en", "fa"] as const) {
  test(`CON-96 CON-167 a phone gets the QR of a one-time link, with the time left, Copy link and New code (${language})`, async ({ page }) => {
    await page.addInitScript((lang) => {
      localStorage.setItem("dalan.lang", lang);
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as any).copied = text; } }, configurable: true });
    }, language);
    let made = 0;
    await page.route("**/.dalan/passkey/device", route => {
      expect(route.request().postDataJSON()).toEqual({ lang: language });  // SITE-75: the link opens in the console's language
      made++;
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ url: `https://mypc.dalans.ir/.dalan/passkey/register#t${made}`, svg: QR, expires_at: new Date(Date.now() + 300_000).toISOString() }) });
    });
    await page.goto("/console/#settings/devices");
    await expect(page.locator("#card-devices pre, #card-devices code")).toHaveText(["dalan passkey link"]);  // only Other ways before a pick
    await page.locator("#dev-kind").selectOption("phone");
    await page.locator("#btn-add-device").click();
    await expect(page.locator("#dev-flow .dev-qr-frame svg")).toBeVisible();
    await expect(page.locator("#dev-left")).toHaveText(language === "en" ? /Works for 4:5\d|Works for 5:00/ : /تا ۴:۵|تا ۵:۰۰/);
    await page.locator("#dev-flow button", { hasText: language === "en" ? "Copy link" : "کپی پیوند" }).click();
    expect(await page.evaluate(() => (window as any).copied)).toBe("https://mypc.dalans.ir/.dalan/passkey/register#t1");
    await page.locator("#dev-new").click();
    await expect(page.locator(".toast").last()).toContainText(language === "en" ? "A new code is ready." : "کد جدید ساخته شد.");
    expect(made).toBe(2);
    await page.locator("#dev-flow button", { hasText: language === "en" ? "Cancel" : "انصراف" }).click();
    await expect(page.locator("#dev-flow")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test(`CON-167 a computer's six-digit code is sent to Dalan; a wrong one says so (${language})`, async ({ page }) => {
    await page.addInitScript((lang) => localStorage.setItem("dalan.lang", lang), language);
    const sent: string[] = [];
    await page.route("**/.dalan/passkey/approve", route => {
      const code = JSON.parse(route.request().postData() || "{}").code; sent.push(code);
      route.fulfill(code === "123456"
        ? { contentType: "application/json", body: JSON.stringify({ site: "mypc" }) }
        : { status: 400, contentType: "application/json", body: JSON.stringify({ error: "code_not_found" }) });
    });
    await page.goto("/console/#settings/devices");
    await page.locator("#btn-add-device").click();  // Computer is the first kind
    await expect(page.locator("#dev-flow code")).toHaveText("dalan console setup --name mypc");
    await page.locator("#dev-code").fill("12");
    await page.locator("#dev-flow button[type=submit]").click();
    await expect(page.locator("#dev-flow .dev-error")).toHaveText(language === "en" ? "Type the six-digit code." : "کد شش‌رقمی را بزنید.");
    expect(sent).toEqual([]);
    await page.locator("#dev-code").fill("654321");
    await page.locator("#dev-flow button[type=submit]").click();
    await expect(page.locator("#dev-flow .dev-error")).toHaveText(language === "en" ? "This code was not found, or it is too old." : "این کد پیدا نشد یا وقتش گذشته است.");
    await expect(page.locator("#dev-code")).toHaveValue("654321");
    await page.locator("#dev-code").fill("123456");
    await page.locator("#dev-flow button[type=submit]").click();
    await expect(page.locator("#dev-flow .mem-status")).toContainText("mypc");
    expect(sent).toEqual(["654321", "123456"]);
  });
}

test("CON-167 a console not opened through Dalan says where adding a device works", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/.dalan/passkey/device", route => route.fulfill({ status: 404, contentType: "text/plain", body: "not found" }));
  await page.goto("/console/#settings/devices");
  await page.locator("#dev-kind").selectOption("phone");
  await page.locator("#btn-add-device").click();
  await expect(page.locator("#dev-flow .dev-error")).toContainText("Dalan address");
  await expect(page.locator("#dev-flow .dev-qr-frame svg.icon")).toBeVisible();  // no QR, only the phone icon
});

// CON-179: Connected devices from Dalan (SITE-63): this browser marked, Revoke asks first, then the row goes.
for (const language of ["en", "fa"] as const) {
  test(`CON-179 connected devices with This device and Revoke (${language})`, async ({ page }) => {
    await page.addInitScript((lang) => localStorage.setItem("dalan.lang", lang), language);
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    let devices = [
      { id: 1, name: "iPhone", created_at: ago(72), last_used_at: ago(1), current: true },
      { id: 2, name: "Old laptop", created_at: ago(240), last_used_at: null, current: false },
    ];
    const revoked: number[] = [];
    await page.route("**/.dalan/passkey/devices", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ devices }) }));
    await page.route("**/.dalan/passkey/revoke", route => {
      const id = JSON.parse(route.request().postData() || "{}").id; revoked.push(id);
      devices = devices.filter(d => d.id !== id);
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ removed: 1 }) });
    });
    await page.goto("/console/#settings/devices");
    const rows = page.locator("#card-devices .dev-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("iPhone");
    await expect(rows.first().locator(".badge")).toHaveText(language === "en" ? "This device" : "همین دستگاه");
    await expect(rows.first().locator("button")).toHaveCount(0);
    const revoke = rows.nth(1).locator("button");
    await revoke.click();
    await page.locator("dialog button", { hasText: language === "en" ? "Cancel" : "انصراف" }).click();
    expect(revoked).toEqual([]);
    await revoke.click();
    await page.locator("dialog button.danger").click();
    await expect(rows).toHaveCount(1);
    await expect(page.locator(".toast").last()).toContainText("Old laptop");
    expect(revoked).toEqual([2]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-166: the language page: two choices, the dictation language apart from the page's, the mixed-language preview.
for (const theme of ["light", "dark"] as const) {
  test(`CON-166 the language page as the prototype (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("dalan.lang", "fa"); localStorage.setItem("dalan.theme", th); sessionStorage.setItem("seeded", "1"); } }, theme);
    await page.goto("/console/#settings/language");
    const fa = page.locator('#card-language .lang-opt[data-lang="fa"]'), en = page.locator('#card-language .lang-opt[data-lang="en"]');
    await expect(fa).toHaveAttribute("aria-checked", "true");
    await expect(en).toHaveAttribute("aria-checked", "false");
    await expect(page.locator("#set-dict")).toHaveValue("");
    await expect(page.locator("#card-language .lang-sample pre")).toHaveAttribute("dir", "ltr");
    await page.locator("#set-dict").selectOption("en-GB");
    expect(await page.evaluate(() => localStorage.getItem("ac.dict"))).toBe('"en-GB"');
    await en.click();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("#set-dict")).toHaveValue("en-GB");  // the dictation language stays
    expect(await page.evaluate(() => (window as any).dictCode())).toBe("en-GB");
    await page.locator("#set-dict").selectOption("");
    expect(await page.evaluate(() => (window as any).dictCode())).toBe("en-US");  // follows the page again
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-49: a long message with a photo: the message box shrinks so it and the send button stay above the keyboard.
test("CON-49 a long message with a photo stays above the phone keyboard", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only a phone has this keyboard");
  await openNewSession(page, "en", "dark");
  const full = await page.evaluate(() => visualViewport!.height), seen = Math.round(full * 0.55);
  await page.locator("#attach").evaluate(el => {
    (el as HTMLElement).hidden = false;
    el.innerHTML = '<span class="tile"></span>';
  });
  const input = page.locator("#input");
  await input.focus();
  await input.fill("a long line of a long message\n".repeat(40));
  await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), seen);
  for (const id of ["#input", "#btn-send"]) {
    await expect.poll(async () => { const b = (await page.locator(id).boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(seen + 1);
    expect((await page.locator(id).boundingBox())!.y).toBeGreaterThanOrEqual(0);
  }
  await input.blur();
  await page.evaluate(() => (window as any).fitKeyboard());
  await expect(page.locator(".tabs")).toBeVisible();
});

// CON-293: a small iPhone with Safari's bars leaves little room over the keyboard, and iOS pans the view (offsetTop). The
// box with a photo tile and many lines stays inside the room, at least one line high, scrolls inside, and the caret's line
// is always in sight: at the end, and in the middle.
test("CON-293 a multi-line message with a photo stays above the keyboard, the caret's line in sight", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only a phone has this keyboard");
  await openNewSession(page, "en", "light");
  const width = await page.evaluate(() => visualViewport!.width);
  await page.locator("#attach").evaluate(el => { (el as HTMLElement).hidden = false; el.innerHTML = '<span class="tile"></span>'; });
  const input = page.locator("#input");
  await input.focus();
  await input.fill(Array.from({ length: 30 }, (_, i) => `line ${i + 1} of a long message`).join("\n"));
  const inSight = () => input.evaluate((el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionEnd).split("\n").length - 1, lh = parseFloat(getComputedStyle(el).lineHeight);
    const pt = parseFloat(getComputedStyle(el).paddingTop), y = pt + before * lh;  // no wrapping: every line is short
    return y >= el.scrollTop - 1 && y + lh <= el.scrollTop + el.clientHeight + 1;
  });
  for (const [seen, top] of [[320, 0], [290, 120], [420, 60]]) {
    await page.evaluate(([h, t, w]) => (window as any).fitKeyboard(h, t, w), [seen, top, width]);
    await expect(page.locator("body")).toHaveClass(/\bkb\b/);
    for (const id of ["#input", "#btn-send", "#attach"]) {
      await expect.poll(async () => { const b = (await page.locator(id).boundingBox())!; return b.y + b.height; }, `${id} at ${seen}`).toBeLessThanOrEqual(top + seen + 1);
      expect((await page.locator(id).boundingBox())!.y).toBeGreaterThanOrEqual(top - 1);
    }
    const box = await input.evaluate((el: HTMLTextAreaElement) => ({ h: el.clientHeight, sh: el.scrollHeight, lh: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(box.h).toBeGreaterThanOrEqual(box.lh);  // at least one line
    expect(box.sh).toBeGreaterThan(box.h);  // the rest scrolls inside the box
    expect(await inSight()).toBe(true);  // typing at the end: the last line shows
    await input.evaluate((el: HTMLTextAreaElement) => { el.scrollTop = el.scrollHeight; const at = el.value.indexOf("line 12 "); el.setSelectionRange(at, at); el.dispatchEvent(new Event("input")); });
    expect(await inSight()).toBe(true);  // the caret in the middle: its line shows
    await input.evaluate((el: HTMLTextAreaElement) => { el.setSelectionRange(el.value.length, el.value.length); });
  }
  await input.blur();
  await page.evaluate(() => (window as any).fitKeyboard());
  await expect(page.locator(".tabs")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

// CON-49: iOS lays the keyboard over the page; the browser cannot open a real one here, so the test hands fitKeyboard the
// height the keyboard leaves, as the visualViewport event does.
test("CON-49 the terminal keys stay above the phone keyboard; no Reconnect key, only the tab bar above the terminal", async ({ page, isMobile }) => {
  await page.goto("/console/#term");
  await expect(page.locator('[data-k="reconnect"], .term-bar, #term-reconnect')).toHaveCount(0);
  await expect(page.locator("#view-term .term-card > :visible").first()).toHaveClass("term-head");
  await expect(page.locator("#term-note")).toBeHidden();
  if (!isMobile) { await expect(page.locator(".keys")).toBeHidden(); return; }
  const full = await page.evaluate(() => visualViewport!.height), half = Math.round(full / 2);
  const tabs = page.locator(".tabs"), keys = page.locator(".keys");
  const gap = async () => { const k = (await keys.boundingBox())!; return (await tabs.boundingBox())!.y - (k.y + k.height); };
  expect(Math.abs(await gap())).toBeLessThanOrEqual(1);  // no empty band under the keys
  // a browser's own bars make the view shorter too, with no field in use: the tabs stay
  await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), half);
  await expect(tabs).toBeVisible();
  await page.locator(".xterm-helper-textarea").focus();
  await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), half);
  await expect(tabs).toBeHidden();
  await expect.poll(async () => { const b = (await keys.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(half + 1);
  await page.evaluate(() => (window as any).fitKeyboard());
  await expect(tabs).toBeVisible();
  expect(Math.abs(await gap())).toBeLessThanOrEqual(1);
});

// CON-169: the terminal as one card: tool row, the screen, status line; no command box: typing goes into the screen.
for (const lang of ["en", "fa"] as const) {
  test(`CON-169 the terminal card: no command box, tools, status (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.route("**/console/api/state", async route => {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
    });
    await page.goto("/console/#term");
    await expect(page.locator("#term-tabs .term-tab")).toHaveCount(1);
    await page.evaluate("window.__sent = []; S.tws = { readyState: 1, send: (m) => window.__sent.push(JSON.parse(m)), close() {} }");
    const typed = async () => (await page.evaluate(() => (window as any).__sent)).filter((m: any) => m.t === "in").map((m: any) => m.d);
    // no command box: the screen itself takes the keys (CON-172)
    await expect(page.locator("#term-input, #term-form, .term-cmd, .term-run")).toHaveCount(0);
    await page.locator("#term .xterm-screen").click();
    await page.keyboard.type("ls -la");
    await page.keyboard.press("Enter");
    expect((await typed()).join("")).toBe("ls -la\r");
    // the tool row: rename shows in the tab and the row; search opens and closes
    await page.locator("#term-rename").click();
    await page.locator("dialog input").fill("Build");
    await page.locator("dialog input").press("Enter");
    await expect(page.locator("#term-tabs .term-tab.on")).toContainText("Build");
    await expect(page.locator("#term-where")).toHaveText("~");  // CON-234: the shells' folder, not the shell's name
    await page.locator("#term-find").click();
    await expect(page.locator("#term-search")).toBeVisible();
    await page.locator("#term-search-close").click();
    await expect(page.locator("#term-search")).toBeHidden();
    // the status line
    await expect(page.locator("#term-count")).toContainText(lang === "fa" ? "۱" : "1");
    // one centre line for the tool row, no sideways scroll
    const dir = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(dir).toBe(true);
    const tools = await page.locator(".term-tools .icon-btn").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.y + r.height / 2); }));
    expect(new Set(tools).size).toBe(1);
  });
}

// CON-172: no command box; the owner types in the screen, each key goes to the shell as pressed (spaces too), nothing
// typed is kept or shown elsewhere, and the old history (m215) is removed.
test("CON-172 typing goes straight into the shell and is never kept", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("ac.term.hist", JSON.stringify(["sudo ls", "old-secret"])); });
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
  });
  await page.goto("/console/#term");
  await expect(page.locator("#term .xterm-screen")).toBeVisible();
  await page.evaluate("window.__sent = []; S.tws = { readyState: 1, send: (m) => window.__sent.push(JSON.parse(m)), close() {} }");
  const typed = async () => (await page.evaluate(() => (window as any).__sent)).filter((m: any) => m.t === "in").map((m: any) => m.d);
  await expect(page.locator("#term-input, #term-form, .term-cmd")).toHaveCount(0);
  await page.locator("#term .xterm-screen").click();
  await page.keyboard.type("echo  a ");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");  // the shell's own history
  await page.keyboard.press("Tab");
  expect(await typed()).toEqual(["e", "c", "h", "o", " ", " ", "a", " ", "\r", "\x1b[A", "\t"]);
  await page.keyboard.type("hunter2");
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.documentElement.outerHTML);
  expect(kept).not.toContain("hunter2");
  expect(kept).not.toContain("echo  a");
  expect(kept).not.toContain("old-secret");
  await expect(page.locator("#term-history, #term-chips, .term-chip")).toHaveCount(0);
});

// CON-71: tabs above the terminal like a Linux terminal: + opens a shell in a new tab, × closes one, the last one is replaced.
test("CON-71 terminal tabs: + opens a new shell, × closes it, the bar is only in the Terminal tab", async ({ page }) => {
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
  });
  const opened: string[] = [], closed: string[] = [];
  page.on("request", r => {
    const url = new URL(r.url());
    if (url.pathname.endsWith("/sse/term")) opened.push(url.searchParams.get("name")!);
    if (url.pathname.endsWith("/api/close")) closed.push(r.postDataJSON().term);
  });
  await page.goto("/console/#term");
  const tabs = page.locator("#term-tabs .term-tab"), add = page.locator("#btn-term-new");
  await expect(tabs).toHaveCount(1);
  await expect(tabs.first()).toHaveClass(/\bon\b/);
  expect((await add.boundingBox())!.y + (await add.boundingBox())!.height).toBeLessThanOrEqual((await page.locator("#term").boundingBox())!.y + 1);
  await expect.poll(() => opened).toEqual(["main"]);
  await add.click();
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveClass(/\bon\b/);
  await expect(tabs.nth(0)).not.toHaveClass(/\bon\b/);
  await expect.poll(() => opened).toEqual(["main", "2"]);
  await tabs.nth(0).locator(".term-tab-name").click();  // back to the first: its screen comes again
  await expect(tabs.nth(0)).toHaveClass(/\bon\b/);
  await expect.poll(() => opened).toEqual(["main", "2", "main"]);
  await tabs.nth(1).locator(".icon-btn").click();  // × on the second
  await expect(tabs).toHaveCount(1);
  await expect.poll(() => closed).toEqual(["shell:2"]);
  await tabs.nth(0).locator(".icon-btn").click();  // × on the last: a new shell takes its place
  await expect(tabs).toHaveCount(1);
  await expect.poll(() => closed).toEqual(["shell:2", "shell:main"]);
  await expect.poll(() => opened.at(-1)).toBe("2");
  await page.locator('.tabs button[data-view="chat"]').click();
  await expect(page.locator("#term-tabs")).toBeHidden();
  await expect(add).toBeHidden();
});

// CON-51: each speech error says its own cause; a quick silent end says so; starting does not focus the box.
test("CON-51 language-not-supported is not called a permission problem, and shows its code and language", async ({ page }) => {
  await openWithSpeech(page, "fa");
  await page.locator("#btn-mic").click();
  await page.evaluate(() => (window as any).rec.onerror({ error: "language-not-supported" }));
  const box = page.locator("dialog.modal");
  await expect(box).toContainText("تشخیص گفتار این دستگاه");
  await expect(box).not.toContainText("اجازهٔ میکروفون داده نشد");
  await expect(box).toContainText("language-not-supported · fa-IR");
  await expect(box.locator("ol.mic-help")).toHaveCount(0);
});

test("CON-52 a recognition that ends at once with nothing heard says so; starting does not focus the box", async ({ page }) => {
  await openWithSpeech(page, "en");
  await page.locator("#btn-mic").click();
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe("input");
  await page.evaluate(() => (window as any).rec.onend());
  await expect(page.locator(".toast")).toContainText("Nothing was heard");
  await expect(page.locator("#btn-mic")).toHaveAttribute("aria-pressed", "false");
});

// CON-53: Check for update shows the run on the button (checking, downloading with its percent, verifying, old → new
// version), waits for the console to come back, loads again and says the version now running.
test("CON-53 check for update shows each step on its button and the new version after the restart", async ({ page }) => {
  let version = "2.5.0";
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, can_update: true, inside_agent: true, server_version: version } });
  });
  const steps = [
    { state: "downloading", from: "2.5.0", to: "2.6.0", percent: 40, error: "" },
    { state: "verifying", from: "2.5.0", to: "2.6.0", percent: -1, error: "" },
    { state: "ready", from: "2.5.0", to: "2.6.0", percent: -1, error: "" },
  ];
  let started = false;
  await page.route("**/console/api/update", async route => {
    if (route.request().method() === "POST") { started = true; await route.fulfill({ json: { state: "checking", from: "2.5.0", to: "", percent: -1, error: "" } }); return; }
    if (!started) { await route.fulfill({ json: { state: "idle", from: "", to: "", percent: -1, error: "" } }); return; }  // the card's first look (CON-67)
    const step = steps.length > 1 ? steps.shift()! : steps[0];
    if (step.state === "ready") version = "2.6.0";   // the agent restarts into the new version
    await route.fulfill({ json: step });
  });
  await page.goto("/console/#settings/console");
  const button = page.locator("#btn-update");
  await expect(button).toHaveText("Check for update");
  await expect(button).toHaveClass(/update-btn/);   // a button of the card's row, never a link (CON-48)
  const texts: string[] = [];
  await page.exposeFunction("seen", (text: string) => texts.push(text));
  await button.evaluate(b => new MutationObserver(() => (window as any).seen(b.textContent)).observe(b, { subtree: true, childList: true, characterData: true }));
  await Promise.all([page.waitForEvent("load"), button.click()]);
  expect(started).toBe(true);
  expect(texts.join("\n")).toContain("Downloading 2.6.0 · 40%");
  expect(texts.join("\n")).toContain("Checking signature and file…");
  expect(texts.join("\n")).toContain("2.5.0 → 2.6.0 · Restarting…");
  await expect(page.locator(".toast").filter({ hasText: "Updated: 2.5.0 → 2.6.0" })).toBeVisible();
});

// CON-67: the Automatic update switch in Settings → App, and a downloaded update that waits for an idle console.
test("CON-67 automatic update switch saves, and a waiting update shows on the button", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, can_update: true, inside_agent: true, auto_update: true, server_version: "2.5.0" } });
  });
  await page.route("**/console/api/update", route => route.fulfill({ json: { state: "waiting", from: "2.5.0", to: "2.6.0", percent: -1, error: "" } }));
  let saved: unknown = null;
  await page.route("**/console/api/settings", async route => {
    saved = route.request().postDataJSON();
    await route.fulfill({ json: { auto_update: false } });
  });
  await page.goto("/console/#settings/console");
  await expect(page.locator("#btn-update")).toContainText("2.5.0 → 2.6.0 · installs when idle; press to install now");
  await expect(page.locator("#btn-update")).toBeEnabled();
  const box = page.locator('#card-console label.set-toggle input[name="auto_update"]');  // CON-158: Updates inside Console
  await expect(box).toBeChecked();
  await expect(page.locator("#card-console label.set-toggle").filter({ has: page.locator('input[name="auto_update"]') })).toContainText("Automatic update");
  await box.uncheck();
  await expect(page.locator(".toast").filter({ hasText: "Saved" })).toBeVisible();
  expect(saved).toEqual({ auto_update: false });
  await expect(box).not.toBeChecked();
});

test("CON-53 up to date: the button says so and comes back; no button when the console runs by hand", async ({ page }) => {
  let can = true;
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "fa"));
  await page.route("**/console/api/state", async route => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, can_update: can, server_version: "2.6.0" } });
  });
  await page.route("**/console/api/update", route => route.fulfill({ json: { state: "current", from: "2.6.0", to: "2.6.0", percent: -1, error: "" } }));
  await page.goto("/console/#settings/console");
  const button = page.locator("#btn-update");
  await expect(button).toHaveText("بررسی به‌روزرسانی");
  await button.click();
  await expect(page.locator(".toast").filter({ hasText: "به‌روز است" })).toBeVisible();
  await expect(button).toBeEnabled();
  can = false;
  await page.reload();
  await expect(page.locator("#btn-hard")).toBeVisible();
  await expect(page.locator("#btn-update")).toHaveCount(0);
});


// CON-60: a stopped recognition may still be ending; the next start waits for it, and its late words are ignored.
test("CON-60 stop, edit and start again: new words follow the edit, late words of the old one are ignored", async ({ page }) => {
  await openWithSpeech(page, "en");
  const mic = page.locator("#btn-mic"), input = page.locator("#input");
  await mic.click();
  await page.evaluate(() => (window as any).sayResults(0, ["hello", false], ["hello world", true]));  // cumulative interim extension
  await expect(input).toHaveValue("hello world");
  await page.evaluate(() => { (window as any).slowStop = true; });
  await mic.click();  // stop: the old one has not ended yet
  await input.fill("hello there");
  await mic.click();  // start again: it waits for the old one
  await expect(mic).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => (window as any).starts)).toBe(1);
  await page.evaluate(() => (window as any).stopped.onresult({ results: [[{ transcript: "late words" }]] }));
  await expect(input).toHaveValue("hello there");
  await page.evaluate(() => { (window as any).slowStop = false; (window as any).stopped.onend(); });
  await expect.poll(() => page.evaluate(() => (window as any).starts)).toBe(2);
  await page.evaluate(() => (window as any).say("again"));
  await expect(input).toHaveValue("hello there again");
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
});

for (const [lang, first, second, expected] of [
  ["en", "yes", " yes please", "yes yes please"],
  ["en", "yes", " yes", "yes yes"],
  ["en", "he", " hello", "he hello"],
  ["fa", "بله", " بله لطفاً", "بله بله لطفاً"],
] as const) {
  test(`CON-60 independent final results preserve words (${first} / ${second.trim()})`, async ({ page }) => {
    await openWithSpeech(page, lang);
    const input = page.locator("#input");
    await input.fill("draft");
    await page.locator("#btn-mic").click();
    await page.evaluate(first => (window as any).sayResults(0, [first, true]), first);
    await expect(input).toHaveValue("draft " + first);
    await page.evaluate(([first, second]) => (window as any).sayResults(1, [first, true], [second, true]), [first, second]);
    await expect(input).toHaveValue("draft " + expected);
  });
}

test("CON-60 cumulative snapshots replace interim text without duplicating final results", async ({ page }) => {
  await openWithSpeech(page, "en");
  const input = page.locator("#input");
  await page.locator("#btn-mic").click();
  await page.evaluate(() => (window as any).sayResults(0, ["hello", false]));
  await expect(input).toHaveValue("hello");
  await page.evaluate(() => (window as any).sayResults(0, ["hello world", false]));
  await expect(input).toHaveValue("hello world");
  await page.evaluate(() => (window as any).sayResults(0, ["hello world", true]));
  await expect(input).toHaveValue("hello world");
  await page.evaluate(() => (window as any).sayResults(1, ["hello world", true], [" again", false]));
  await expect(input).toHaveValue("hello world again");
  await page.evaluate(() => (window as any).sayResults(1, ["hello world", true], [" again", true]));
  await expect(input).toHaveValue("hello world again");
});

test("CON-60 a cumulative chain of interim segments is displayed once", async ({ page }) => {
  await openWithSpeech(page, "en");
  const input = page.locator("#input");
  await page.locator("#btn-mic").click();
  await page.evaluate(() => (window as any).sayResults(0, ["hello", false], ["hello world", false], ["hello world again", true]));
  await expect(input).toHaveValue("hello world again");
  await page.evaluate(() => (window as any).sayResults(0, ["hello", false], ["hello world", false], ["hello world again", true]));
  await expect(input).toHaveValue("hello world again");
});

// CON-61: the session's stream drops; a message sent meanwhile reconnects it at once and goes out when it is back.
test("CON-61 a message sent while the stream is down is sent after it reconnects", async ({ page }) => {
  await openNewSession(page, "en", "light");
  await page.evaluate("S.ws.close()");  // the page's own state (a const, not on window)
  await page.locator("#input").fill("after the drop");
  const sent = page.waitForRequest(r => r.url().endsWith("/console/api/stream") && (r.postData() ?? "").includes("after the drop"));
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator("#messages")).toContainText("Reconnecting");
  await expect(page.locator("#messages")).not.toContainText("not connected");
  await sent;
  await expect(page.locator("#input")).toHaveValue("");
});

// CON-113: a stream that looks open but drops what it gets: the box is free at once; after send_wait the page reconnects and
// sends the same message (same id) again.
test("CON-113 the box is free at once, and the message goes again on a fresh stream", async ({ page }) => {
  await openNewSession(page, "en", "light");
  await expect(page.locator("#input")).toHaveValue("");
  await page.evaluate("S.st.send_wait = 1");
  const ids: string[] = [];
  let drop = true;
  await page.route("**/console/api/stream", async route => {
    const send = (JSON.parse(route.request().postData() || "{}").msgs ?? []).find((m: any) => m.t === "send");
    if (send) ids.push(send.id);
    if (send && drop) { drop = false; await route.fulfill({ json: { ok: true } }); return; }  // lost on the way
    await route.continue();
  });
  await page.locator("#input").fill("half dead");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  await page.locator("#input").fill("the next thought");
  await expect.poll(() => ids.length, { timeout: 8000 }).toBe(2);
  expect(ids[1]).toBe(ids[0]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ac.unsent"))).toBe("null");  // taken
  await expect(page.locator("#input")).toHaveValue("the next thought");
});

test("CON-113 CON-61 with no ack at all the message is kept and goes on trying, with one id", async ({ page }) => {
  await openNewSession(page, "fa", "dark");
  await page.evaluate("S.st.send_wait = 1");
  const ids: string[] = [];
  await page.route("**/console/api/stream", route => {
    ids.push(...(JSON.parse(route.request().postData() || "{}").msgs ?? []).filter((m: any) => m.t === "send").map((m: any) => m.id));
    return route.fulfill({ json: { ok: true } });
  });
  await page.locator("#input").fill("هیچ‌وقت نرسید");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator("#input")).toHaveValue("");
  await expect.poll(() => ids.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  expect(new Set(ids).size).toBe(1);
  await expect(page.locator("#toasts .toast.error")).toHaveCount(0);
  await expect(page.locator("#messages .note.bad")).toHaveCount(0);
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  expect(await page.evaluate(() => localStorage.getItem("ac.unsent"))).toContain("هیچ‌وقت نرسید");
});

test("CON-113 a refused message stays in the chat with its reason", async ({ page }) => {
  await openNewSession(page, "en", "light");
  await page.route("**/console/api/stream", route => route.fulfill({ json: { ok: true } }));
  await page.locator("#input").fill("too soon");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await page.evaluate("onEvent({ t: 'error', text: 'still answering: wait, or stop it (■) first', unsent: true }); onEvent({ t: 'ack', id: S.out[0].id, ok: false })");
  const row = page.locator("#messages .msg.user");
  await expect(row).toContainText("too soon");
  await expect(row.locator(".msg-wait.bad")).toContainText("Not sent · still answering");
  await expect(row.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator("#toasts .toast.error")).toHaveCount(0);  // the reason is there once
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
});

test("CON-113 CON-317 a message not yet taken goes as the session opens again, unless the console has it", async ({ page }) => {
  let items: any[] = [{ kind: "user", text: "kept across a reload" }];  // an older message with the same words is not this one
  let arrived = false;
  const ids: string[] = [];
  const taken = (url: string) => arrived ? new URL(url).searchParams.get("sent")!.split(",") : [];
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items, taken: taken(route.request().url()) } }));
  await page.route("**/console/api/stream", route => {  // never acked
    ids.push(...(JSON.parse(route.request().postData() || "{}").msgs ?? []).filter((m: any) => m.t === "send").map((m: any) => m.id));
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
  await page.locator("#input").fill("kept across a reload");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => ids.length).toBe(1);
  await page.goto("/console/");
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
  await expect.poll(() => ids.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  expect(new Set(ids).size).toBe(1);
  await expect(page.locator("#input")).toHaveValue("");
  items = [...items, ...items]; arrived = true;  // it had arrived after all
  await page.evaluate("reloadChat()");
  await expect(page.locator("#messages .msg.user")).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ac.unsent"))).toBe("null");
  const sent = ids.length;
  await page.waitForTimeout(2500);  // send_wait is 2 s: another try would come now
  expect(ids.length).toBe(sent);
});

// CON-317: the owner sends on a slow line and opens a thread before the ack: on the way back the message goes again
// (the same id, so the console takes it once); when the console says it took it, it is not sent again.
test("CON-317 a message with no ack yet survives a visit to a thread", async ({ page }) => {
  let items: any[] = [{ kind: "user", text: "with a photo, on a slow line" }], arrived = false;  // the same words, said before
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items,
    taken: arrived ? new URL(route.request().url()).searchParams.get("sent")!.split(",") : [] } }));
  const ids: string[] = [];
  let drop = true;
  await page.route("**/console/api/stream", async route => {
    const send = (JSON.parse(route.request().postData() || "{}").msgs ?? []).find((m: any) => m.t === "send");
    if (send) ids.push(send.id);
    if (drop) { await route.fulfill({ json: { ok: true } }); return; }  // the slow line: no ack
    await route.continue();
  });
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
  await page.locator("#input").fill("with a photo, on a slow line");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => ids.length).toBe(1);
  const main = await page.evaluate("({ id: S.sid, cwd: S.cwd, project: S.project, title: S.title })");
  await page.evaluate("openSession({ id: 'thread-317', cwd: S.cwd, title: 'A thread' })");  // into a thread
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  drop = false;
  await page.evaluate(`openSession(${JSON.stringify(main)})`);  // and back
  await expect.poll(() => ids.length, { timeout: 8000 }).toBe(2);
  expect(ids[1]).toBe(ids[0]);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  await expect.poll(() => page.evaluate("S.out.length")).toBe(0);
  // it had arrived: the chat shows it, so nothing goes again
  drop = true;
  await page.locator("#input").fill("arrived before the ack");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => ids.length).toBe(3);
  await page.evaluate("openSession({ id: 'thread-317', cwd: S.cwd, title: 'A thread' })");
  items = [...items, { kind: "user", text: "arrived before the ack" }]; arrived = true;
  await page.evaluate(`openSession(${JSON.stringify(main)})`);
  await expect(page.locator("#messages .msg.user").last()).toContainText("arrived before the ack");
  await expect(page.locator("#input")).toHaveValue("");
  await page.waitForTimeout(500);
  expect(ids.length).toBe(3);
});

// CON-114: a muted centered line with the day and hour above the first message and after a gap; the full time in a tooltip.
test.describe("CON-114 times", () => {
  test.use({ timezoneId: "UTC" });
  const at = (iso: string) => Date.parse(iso) / 1000;
  test("CON-114 the day and hour show above the first message and after a gap", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-07T10:00:00Z"));  // a Monday
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "first", at: at("2026-12-03T01:30:00Z") },
      { kind: "assistant", text: "answer", at: at("2026-12-03T01:31:00Z") },
      { kind: "user", text: "later", at: at("2026-12-03T09:00:00Z") },
      { kind: "assistant", text: "today", at: at("2026-12-07T09:58:00Z") }] } }));
    await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    const lines = page.locator("#messages .time-sep");
    await expect(lines).toHaveText(["Thursday", "Today"]);  // CON-186: one line where a day starts; the hour is in the heading
    await expect(page.locator("#messages .msg-head time")).toHaveText(["01:30", "01:31", "09:00", "09:58"]);
    await expect(page.locator("#messages .msg-head b")).toHaveText(["You", "Console", "You", "Console"]);
    await expect(page.locator("#messages .msg-acts")).toHaveCount(0);  // CON-221: no Copy under an answer, only on code
    await expect(page.locator("#messages .msg.user").first()).toHaveAttribute("title", /Thursday.*3.*December.*2026.*01:30/);
    await page.evaluate("onEvent({ t: 'done', ms: 1200, at: " + at("2026-12-07T09:59:00Z") + " })");
    await expect(page.locator("#messages .note").last()).toContainText("09:59");
  });
  for (const [lang, you, ai] of [["en", "You", "Console"], ["fa", "شما", "کنسول"]]) {
    test(`CON-186 an answer is headed by the console's name (${lang})`, async ({ page }) => {
      await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
        { kind: "user", text: "first", at: at("2026-12-03T01:30:00Z") },
        { kind: "assistant", text: "answer", at: at("2026-12-03T01:31:00Z") }] } }));
      await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
      await page.goto("/console/#sessions");
      await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
      await expect(page.locator("#messages .msg-head b")).toHaveText([you, ai]);
      await expect(page.locator("#messages .msg-head.assistant .msg-mark")).toHaveText("C");
    });
  }
  test("CON-114 Persian digits", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-07T15:00:00Z"));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "سلام", at: at("2026-12-07T14:05:00Z") }] } }));
    await page.addInitScript(() => localStorage.setItem("dalan.lang", "fa"));
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title").first().click();
    await expect(page.locator("#messages .time-sep")).toHaveText(["امروز"]);
    await expect(page.locator("#messages .msg-head time")).toHaveText(["۱۴:۰۵"]);
  });
});

// CON-54: a photo shows as a thumbnail before sending and goes as a photo, not a path; in a bubble a tap opens it large.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
test("CON-54 a photo is a thumbnail before sending and is sent as a photo, not a path", async ({ page }) => {
  await page.route("**/console/api/upload**", route => route.fulfill({ json: { image: "api/image?id=t1", name: "paste.png", size: PNG.length } }));
  await page.route("**/console/api/image**", route => route.fulfill({ body: PNG, contentType: "image/png" }));
  const sent: any[] = [];
  await page.route("**/console/api/stream", async route => { sent.push(...JSON.parse(route.request().postData() || "{}").msgs); await route.continue(); });  // the fake console acks it (CON-113)
  await openNewSession(page, "en", "light");
  await page.locator("#file").setInputFiles({ name: "paste.png", mimeType: "image/png", buffer: PNG });
  const thumb = page.locator("#attach .tile img");
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);   // the photo itself, loaded
  await expect(page.locator("#attach")).not.toContainText("paste.png");
  await page.locator("#input").fill("look");
  await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => sent.find(m => m.t === "send" && m.text === "look")).toBeTruthy();
  expect(sent.find(m => m.t === "send" && m.text === "look").images).toEqual(["api/image?id=t1"]);
  await expect(page.locator("#attach")).toBeHidden();
});

test("CON-54 the photos of a message show in its bubble, and a tap opens one large", async ({ page }) => {
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
    { kind: "user", text: "this one", images: ["api/image?sid=aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee&ref=0.1"] },
    { kind: "assistant", text: "seen" }] } }));
  await page.route("**/console/api/image**", route => route.fulfill({ body: PNG, contentType: "image/png" }));
  await page.goto("/console/#sessions");
  await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
  const bubble = page.locator("#messages .msg.user");
  await expect(bubble).toContainText("this one");
  await expect(bubble.locator("button.photo img")).toBeVisible();
  await bubble.locator("button.photo").click();
  const large = page.locator("dialog.modal .photo-large");
  await expect(large).toBeVisible();
  await expect.poll(() => large.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(1);
  await page.locator("dialog.modal button.primary").click();
  await expect(page.locator("dialog.modal")).toHaveCount(0);
});

/** Width and height of a JPEG, from its SOF0 or SOF2 part. */
function jpegSize(b: Buffer) {
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xc0 || m === 0xc2) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

// CON-54 (m142): a phone's big screenshot shows at once as a square tile with its percent, and goes up as a JPEG of at most 1568 px.
test("CON-54 a big screenshot shows at once with its percent and goes up smaller, as a JPEG", async ({ page }) => {
  let release!: () => void; const held = new Promise<void>(done => { release = done; });
  let body: Buffer | null = null;
  await page.route("**/console/api/upload**", async route => { body = route.request().postDataBuffer(); await held; await route.fulfill({ json: { image: "api/image?id=t2", name: "shot.jpg", size: 1 } }); });
  await page.route("**/console/api/image**", route => route.fulfill({ body: PNG, contentType: "image/png" }));
  await openNewSession(page, "fa", "dark");
  const big = await page.evaluate(async () => {   // a 1179×2556 screenshot, drawn as a PNG in the browser
    const c = document.createElement("canvas"); c.width = 1179; c.height = 2556;
    const g = c.getContext("2d")!; for (let y = 0; y < 2556; y += 40) { g.fillStyle = `hsl(${y % 360} 60% 50%)`; g.fillRect(0, y, 1179, 40); }
    g.fillStyle = "#000"; g.font = "48px sans-serif"; for (let y = 60; y < 2556; y += 120) g.fillText("Dalan console " + y, 40, y);
    const blob: Blob = await new Promise(done => c.toBlob(b => done(b!), "image/png"));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  const png = Buffer.from(big);
  await page.locator("#file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
  const tile = page.locator("#attach .tile");
  await expect(tile.locator("img")).toBeVisible();          // the photo, before the upload ends
  await expect(tile.locator(".pct")).toContainText("٪");     // the percent, in Persian digits
  const box = await tile.boundingBox();
  expect(Math.round(box!.width)).toBe(Math.round(box!.height));   // square
  await expect.poll(() => body?.length ?? 0).toBeGreaterThan(0);
  expect([body![0], body![1]]).toEqual([0xff, 0xd8]);       // a JPEG
  expect(body!.length).toBeLessThan(png.length);
  const size = jpegSize(body!)!;
  expect(Math.max(size.width, size.height)).toBe(1568);
  expect(size.width).toBe(Math.round(1179 * 1568 / 2556));
  release();
  await expect(tile.locator(".pct")).toHaveCount(0);
  await expect(tile.locator("button.photo img")).toBeVisible();
});

for (const lang of ["en", "fa"]) {
  for (const theme of ["light", "dark"]) {
    test(`CON-66 component gallery ${lang} ${theme} fits a narrow phone and supports keyboard selection`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.addInitScript(({ lang, theme }) => {
        localStorage.setItem("dalan.lang", lang);
        localStorage.setItem("dalan.theme", theme);
      }, { lang, theme });
      await page.goto("/console/#gallery");
      const gallery = page.locator("#view-gallery");
      await expect(gallery).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "en" ? "ltr" : "rtl");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const primary = gallery.locator(".button.primary").first();
      const centers = await primary.evaluate(el => [...el.children].map(child => {
        const { top, bottom } = child.getBoundingClientRect();
        return (top + bottom) / 2;
      }));
      expect(Math.abs(centers[0] - centers[1])).toBeLessThan(2);
      const pills = await gallery.locator(".status-pill").evaluateAll(items => items.map(el => {
        const [dot, label] = [...el.children].map(child => child.getBoundingClientRect());
        const luminance = (color: string) => {
          const rgb = color.match(/\d+/g)!.slice(0, 3).map(x => Number(x) / 255)
            .map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        };
        const sorted = [luminance(getComputedStyle(el).color), luminance(getComputedStyle(el.closest(".card")!).backgroundColor)]
          .sort((a, b) => b - a);
        return { dotOnRight: dot.left > label.left, contrast: (sorted[0] + 0.05) / (sorted[1] + 0.05) };
      }));
      for (const pill of pills) {
        expect(pill.dotOnRight).toBe(lang === "fa");
        expect(pill.contrast).toBeGreaterThanOrEqual(4.5);
      }
      const toggle = gallery.locator("#gallery-toggle");
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const panel = gallery.locator("#gallery-popover");
      const rows = panel.locator(".selection-row");
      await page.keyboard.press("Tab");
      await expect(rows.first()).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect(rows.last()).toHaveAttribute("aria-pressed", "true");
      await expect(rows.first()).toHaveAttribute("aria-pressed", "false");
      const box = await panel.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(toggle).toBeFocused();
    });
  }
}

for (const lang of ["en", "fa"] as const) {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of [{ width: 320, height: 740 }, { width: 740, height: 360 }]) {
      test(`CON-68 session header and composer at ${viewport.width}×${viewport.height} in ${lang} ${theme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.route("**/console/api/state", async route => {
          const response = await route.fetch();
          const state = await response.json();
          state.accounts.push({ name: "work", label: "A very long account name for this session", added: "", note: "" });
          state.default_account = "work";
          await route.fulfill({ json: state });
        });
        await openNewSession(page, lang, theme);
        await page.evaluate(`S.title = "A long session title that cannot fit on a narrow phone ".repeat(3);
          onEvent({ t: "state", busy: true, sid: "fixture" });`);
        if (viewport.width === 320) {
          const label = page.locator("#chat-title .title-text");
          await expect.poll(() => label.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
        }
        const settings = page.locator('.tabs [data-view="settings"]');
        const account = page.locator("#chat-model");  // CON-120: the bar shows the chat's model; its account is in the header (CON-119)
        await expect(settings).toBeVisible();
        await expect(account).toBeVisible();
        // CON-119: no account button on the chat header; the header's rings are the chat's own account, in the screen
        await expect(page.locator(".chat-sub button.usage-btn, .chat-sub .session-account")).toHaveCount(0);
        await expect(page.locator("#btn-usage")).toBeVisible();
        await expect(page.locator("#btn-usage")).toHaveAttribute("aria-controls", "acct-pop");
        const ring = (await page.locator("#btn-usage").boundingBox())!;
        expect(ring.x).toBeGreaterThanOrEqual(0); expect(ring.x + ring.width).toBeLessThanOrEqual(viewport.width);
        await expect(page.locator("#btn-session-details, #session-details")).toHaveCount(0);
        // CON-163: one row as the approved prototype: Back, the project's tile, the title over its grey line (the state dot and
        // the project), then the gear and ⋯ at the end; the model is in the message box
        const box = async (s: string) => (await page.locator(s).boundingBox())!;
        const mid = (b: { y: number; height: number }) => b.y + b.height / 2;
        const [mark, title, dot] = [await box("#chat-mark"), await box("#chat-title"), await box("#chat-state")];
        // CON-254: a main chat has no grey line: its dot sits on the title's line
        const project = await page.locator("#chat-project").isVisible() ? await box("#chat-project") : title;
        const actions = [await box("#btn-gear"), await box("#btn-more")];
        for (const b of actions) expect(Math.abs(mid(b) - mid(mark))).toBeLessThanOrEqual(2);
        expect(Math.abs(mid(dot) - mid(project))).toBeLessThanOrEqual(2);
        const pane = await box("#view-chat");
        if (lang === "en") expect(Math.max(...actions.map(b => b.x + b.width))).toBeGreaterThan(pane.x + pane.width - 40);  // at the end side
        else expect(Math.min(...actions.map(b => b.x))).toBeLessThan(pane.x + 40);
        for (const b of [mark, title, dot, project, ...actions]) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.width).toBeLessThanOrEqual(viewport.width);
        }
        // the title and its line start beside the tile, on the page's start side
        if (lang === "en") { expect(title.x).toBeGreaterThan(mark.x + mark.width - 1); for (const b of actions) expect(b.x).toBeGreaterThan(title.x); }
        else { expect(title.x + title.width).toBeLessThan(mark.x + 1); for (const b of actions) expect(b.x).toBeLessThan(title.x + title.width); }
        const state = page.locator("#chat-state");
        expect(dot.width).toBeLessThanOrEqual(12);
        await expect(state).toHaveAttribute("title", lang === "fa" ? /در حال/ : /Working|Thinking/);
        for (const id of ["#btn-gear", "#btn-more"]) {
          const button = page.locator(id);
          await expect(button).toHaveAttribute("aria-label", /.+/);
          await expect(button).toHaveAttribute("title", /.+/);
          expect((await button.innerText()).trim()).toBe("");
        }
        // ⋯ holds New session, Archive and End, each with its words
        await page.locator("#btn-more").click();
        for (const id of ["#btn-home", "#btn-end"]) await expect(page.locator(id)).toBeVisible();
        const menu = await box("#more-pop");
        expect(menu.x).toBeGreaterThanOrEqual(0);
        expect(menu.x + menu.width).toBeLessThanOrEqual(viewport.width);
        await page.keyboard.press("Escape");
        await expect(page.locator("#more-pop")).toBeHidden();
        await expect(page.locator("#btn-more")).toBeFocused();
        // the message box: the text on top; under it attach and dictation, then the model, Stop and Send, on one line
        await page.locator("#mic-anchor").evaluate(el => ((el as HTMLElement).hidden = false));
        await expect(page.locator("#btn-stop")).toBeVisible();
        const bounds = await page.locator("#composer").evaluate(form => ({
          width: document.documentElement.scrollWidth,
          text: form.querySelector("textarea")!.getBoundingClientRect().bottom,
          controls: [...form.querySelectorAll(".composer-tools button:not(.ctx-btn)")].filter(el => (el as HTMLElement).offsetParent).map(el => {
            const box = el.getBoundingClientRect();
            return { left: box.left, right: box.right, mid: box.top + box.height / 2, top: box.top };
          }),
        }));
        expect(bounds.width).toBe(viewport.width);
        expect(bounds.controls).toHaveLength(5);
        for (const control of bounds.controls) {
          expect(control.left).toBeGreaterThanOrEqual(0);
          expect(control.right).toBeLessThanOrEqual(viewport.width);
          expect(Math.abs(control.mid - bounds.controls[0].mid)).toBeLessThanOrEqual(1);
          expect(control.top).toBeGreaterThanOrEqual(bounds.text - 1);
        }
        await account.click();
        const accountPanel = page.locator("#model-pop");
        await expect(accountPanel).toBeVisible();
        // its menu opens above the message box, inside the screen
        const panel = (await accountPanel.boundingBox())!;
        const composer = (await page.locator("#composer").boundingBox())!;
        expect(panel.y + panel.height).toBeLessThanOrEqual(composer.y + 1);
        expect(panel.y).toBeGreaterThanOrEqual(0);
        expect(composer.y + composer.height).toBeLessThanOrEqual(viewport.height);
        expect(panel.x).toBeGreaterThanOrEqual(0);
        expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
        await page.keyboard.press("Escape");
        await expect(accountPanel).toBeHidden();
        await expect(account).toBeFocused();
        await settings.click();
        await expect(settings).toBeVisible();
        await expect(page.locator("#view-settings")).toBeVisible();
      });
    }
  }
}

for (const [lang, theme] of [["en", "light"], ["en", "dark"], ["fa", "light"], ["fa", "dark"]] as const) {
  test(`CON-69 Claude account picker shows both windows and full labels in ${lang} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.clock.setFixedTime(new Date("2026-12-05T09:00:00Z"));
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "pqpgy work" }, { name: "part", label: "Partial account" });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "pc", error: "not signed in" },
      { name: "work", five_hour: { used: 0, resets_at: "2026-12-05T14:00:00Z" },
        seven_day: { used: 100, resets_at: "2026-12-06T10:00:00Z" } },
      { name: "part", five_hour: { used: 12, resets_at: null } },
    ] }));
    await openNewSession(page, lang, theme);
    const header = page.locator(".top");
    await expect(page.locator('.tabs [data-view="settings"]')).toBeVisible();
    await expect(header.locator(".build")).toBeVisible();
    await expect(page.locator(".chat-sub .session-account")).toHaveCount(0);  // CON-119: inside a chat its account is the header's rings
    await expect(page.locator("#btn-usage")).toHaveAttribute("title", lang === "fa" ? /۰[%٪].*۱۰۰[%٪]/ : /0%.*100%/);
    await page.locator("#btn-usage").click();
    const work = page.locator("#acct-pop .account-option").filter({ hasText: "pqpgy work" });
    await expect(work.locator('[role="meter"]')).toHaveCount(2);
    await expect(work.locator('[role="meter"]').first()).toHaveAttribute("aria-valuenow", "0");
    await expect(work.locator('[role="meter"]').last()).toHaveAttribute("aria-valuenow", "100");
    await expect(work.locator(".meter small")).toHaveCount(2);
    const label = work.locator(".acct-label");
    const trim = await label.evaluate(el => getComputedStyle(el).getPropertyValue("text-box-trim"));
    expect(trim).toBe("none");
    const partial = page.locator("#acct-pop .account-option").filter({ hasText: "Partial account" });
    await expect(partial.locator(".meter.none")).toContainText(lang === "fa" ? "داده‌ای در دسترس نیست" : "Data unavailable");
    await expect(partial.locator(".meter small")).toContainText(lang === "fa" ? "زمان بازنشانی در دسترس نیست" : "Reset time unavailable");
    await expect(page.locator('#acct-pop .account-option[data-choice="pc"]')).toHaveCount(0);  // CON-75, CON-302: never the machine's own sign-in
    // only the active account is marked: a filled circle and the Active tag; every row stays small
    const active = page.locator("#acct-pop .acct-active");
    await expect(active).toHaveCount(1);
    await expect(work.locator(".acct-active")).toHaveText(lang === "fa" ? "فعال" : "Active");
    await expect(work.locator('.selection-row[aria-pressed="true"] .radio')).toBeVisible();
    for (const row of await page.locator("#acct-pop .account-option").all()) {
      expect((await row.boundingBox())!.height).toBeLessThanOrEqual(84);
    }
    const pop = (await page.locator("#acct-pop").boundingBox())!;
    expect(pop.x + pop.width).toBeLessThanOrEqual(320);
    // a tap on another row's usage picks that account for this session only (CON-32): the app's default stays
    await partial.locator(".account-windows").click();
    await expect(page.locator("#acct-pop")).toBeHidden();
    expect(await page.evaluate("S.st.default_account")).toBe("work");
  });
}

// CON-91: a phone has no hover, so an account with no numbers says why in a visible line
for (const lang of ["en", "fa"] as const) {
  test(`CON-91 the usage menu shows why an account has no numbers (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "friend", label: "Friend", added: "", note: "" });
      state.default_account = "pc";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "pc", error: "no Claude login on the PC" },
      { name: "friend", error: "Claude answered 401: OAuth token has expired" },
    ] }));
    await openNewSession(page, lang, "light");
    await expect(page.locator("#btn-usage")).toHaveAttribute("title", /–.*–/);
    await page.locator("#btn-usage").click();
    await expect(page.locator('#acct-pop .account-option[data-choice="pc"]')).toHaveCount(0);  // CON-302
    const friend = page.locator('#acct-pop .account-option[data-choice="friend"] .usage-why small');
    await expect(friend).toBeVisible();
    await expect(friend).toHaveText("Claude answered 401: OAuth token has expired");
  });
}

// CON-318, CON-319: Refresh beside Close in the account menu reads every account again; each account shows when it was read
for (const lang of ["en", "fa"] as const) {
  test(`CON-318 the account menu refreshes every account's usage (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const soon = new Date(Date.now() + 3600e3).toISOString(), at = new Date().toISOString();
    const friend = (used: number) => ({ name: "friend", five_hour: { used, resets_at: soon }, seven_day: { used: 10, resets_at: soon }, at });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "friend", label: "Friend", added: "", note: "" });
      state.default_account = "pc";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [friend(20)] }));
    let answer: any = { claude: [friend(40)], codex: [] }, asked = 0;
    let release = () => {};
    await page.route("**/console/api/usage/refresh", async route => {
      asked++;
      await new Promise<void>((done) => { release = done; });
      await route.fulfill({ json: answer });
    });
    await openNewSession(page, lang, "light");
    await page.locator("#btn-usage").click();
    const row = page.locator('#acct-pop .account-option[data-choice="friend"]');
    await expect(row.locator(".usage-at")).toBeVisible();  // CON-319: when the numbers were read
    const refresh = page.locator("#acct-pop .pop-refresh");
    await expect(refresh).toHaveAttribute("aria-label", lang === "en" ? "Refresh" : "به‌روزرسانی");
    await refresh.click();
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    await expect(refresh).toHaveClass(/waiting/);
    await refresh.click();  // busy: a second press asks nothing
    await expect.poll(() => asked).toBe(1);
    release();
    await expect(page.locator("#acct-pop .pop-refresh")).not.toHaveAttribute("aria-busy", "true");
    expect(asked).toBe(1);
    await expect(page.locator(".toast.ok").last()).toBeVisible();
    await expect(page.locator('#acct-pop .account-option[data-choice="friend"] .meter').first()).toContainText(lang === "en" ? "40" : "۴۰");
    // no network: every read failed, so an error toast in plain words
    answer = { claude: [{ name: "friend", error: "no answer from Claude (network or proxy)" }], codex: [{ name: "gpt", error: "timeout" }] };
    await page.locator("#acct-pop .pop-refresh").click();
    await expect.poll(() => asked).toBe(2);
    release();
    await expect(page.locator(".toast.error").last()).toContainText(lang === "en" ? "network" : "شبکه");
  });
}

// CON-494: the toast names the accounts it could not read (never the hidden `pc`), and the card says why
for (const lang of ["en", "fa"] as const) {
  test(`CON-494 a refresh names the accounts it could not read (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const soon = new Date(Date.now() + 3600e3).toISOString(), at = new Date().toISOString();
    const read = (name: string, more = {}) => ({ name, five_hour: { used: 20, resets_at: soon }, seven_day: { used: 10, resets_at: soon }, at, ...more });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      for (const name of ["friend", "work"]) state.accounts.push({ name, label: name[0].toUpperCase() + name.slice(1), added: "", note: "" });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [read("friend"), read("work")] }));
    const answer = { claude: [{ name: "pc", error: "Claude answered 401: secret words" }, read("friend", { stale: true, why: "Claude answered 401: secret words" }), read("work")], codex: [] };
    await page.route("**/console/api/usage/refresh", route => route.fulfill({ json: answer }));
    await openNewSession(page, lang, "dark");
    await page.evaluate('S.account = "work"');  // the chat runs on a named account, so `pc` is nowhere on the page
    await page.locator("#btn-usage").click();
    await page.locator("#acct-pop .pop-refresh").click();
    const toast = page.locator(".toast").last();
    await expect(toast).toContainText("Friend");
    await expect(toast).not.toContainText(lang === "en" ? "2 accounts" : "۲ حساب");
    await expect(toast).not.toContainText("Work");
    await expect(toast).not.toContainText("Claude");
    const note = page.locator('#acct-pop [data-choice="friend"] .usage-stale');
    await expect(note).toContainText(lang === "en" ? "sign-in expired or was refused" : "ورود منقضی یا رد شده است");
    await expect(note).not.toContainText("secret words");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-499: Suspend and Resume on the card; a suspended account says so in words and cannot be picked
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-499 an account is suspended and resumed, and says so (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    let off = false;
    const sent: any[] = [];
    const word = lang === "en" ? "Suspended" : "متوقف‌شده";
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "friend", label: "Friend", added: "", note: "", ...(off ? { suspended: true } : {}) },
        { name: "work", label: "Work", added: "", note: "" });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/accounts/suspend", async route => {
      sent.push(route.request().postDataJSON());
      off = sent.at(-1).suspended;
      const state = await (await page.request.get("/console/api/state")).json();
      state.accounts.push({ name: "friend", label: "Friend", added: "", note: "", ...(off ? { suspended: true } : {}) },
        { name: "work", label: "Work", added: "", note: "" });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      off ? { name: "friend", suspended: true, error: "suspended" } : { name: "friend", error: "…" }] }));
    await openNewSession(page, lang, theme);
    await page.goto("/console/#settings/accounts");
    const card = page.locator('#card-accounts .acct-card[data-account="friend"]');
    await card.locator("button.suspend-account").click();
    await expect.poll(() => sent.at(-1)).toEqual({ name: "friend", suspended: true });
    await expect(card.locator(".acct-suspended")).toContainText(word);
    await expect(card.locator('input[name="default-account"]')).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // the account sheet of a chat: the word, and the row cannot be picked
    await page.evaluate('S.account = "work"');
    await page.goto("/console/#chat");
    await page.locator("#btn-usage").click();
    const row = page.locator('#acct-pop .account-option[data-choice="friend"]');
    await expect(row).toContainText(word);
    await expect(row.locator("button.selection-row")).toBeDisabled();
    await page.locator("#acct-pop .pop-close").click();
    // a message of a chat on it says so under its words, and how to go on
    await page.evaluate('S.account = "friend"');
    await page.locator("#input").fill("go on");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    const row = page.locator("#messages .msg.user").filter({ hasText: "go on" });
    await expect(row.locator(".msg-wait.bad")).toContainText("Friend");
    await expect(row.locator(".msg-wait.bad")).toContainText(lang === "en" ? "Not sent" : "ارسال نشد");
    await expect(row.locator(".msg-wait button")).toBeVisible();
    await expect(page.locator("#input")).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.goto("/console/#settings/accounts");
    await card.locator("button.suspend-account").click();  // now it says Resume
    await expect.poll(() => sent.at(-1)).toEqual({ name: "friend", suspended: false });
    await expect(card.locator(".acct-suspended")).toHaveCount(0);
  });
}

// CON-562: an account whose sign-in was refused says so on its card and its row; the owner may still pick it
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-562 a refused sign-in shows on the account (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "friend", label: "Friend", added: "", note: "", signed_out: true }, { name: "work", label: "Work", added: "", note: "", signed_out: false });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [{ name: "friend", error: "Claude answered 401" }, { name: "work", error: "…" }] }));
    await openNewSession(page, lang, theme);
    await page.goto("/console/#settings/accounts");
    await expect(page.locator('#card-accounts .acct-card[data-account="friend"] .acct-signed-out')).toContainText(lang === "en" ? "sign in again" : "ورود دوباره");
    await expect(page.locator('#card-accounts .acct-card[data-account="work"] .acct-signed-out')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.evaluate('S.account = "work"');
    await page.goto("/console/#chat");
    await page.locator("#btn-usage").click();
    const row = page.locator('#acct-pop .account-option[data-choice="friend"]');
    await expect(row).toContainText(lang === "en" ? "Needs a new sign-in" : "ورود دوباره لازم است");
    await expect(row.locator("button.selection-row")).toBeEnabled();
  });
}

// CON-72: each project has an icon in its colour before its name everywhere; ⚙︎ Settings picks it like Claude does.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-72 a project's coloured icon comes before its name and is picked in Settings (${language}, ${theme})`, async ({ page }) => {
    let look = { icon: "bot", color: "violet" };
    const saved: any[] = [];
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    await page.route("**/console/api/state", async route => {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, projects: [{ name: "ArcaneBot", folders: ["/work/arcane"], ...look }] } });
    });
    await page.route("**/console/api/settings", async route => {
      const body = route.request().postDataJSON(); saved.push(body); look = { icon: body.projects[0].icon, color: body.projects[0].color };
      await route.fulfill({ json: { projects: body.projects } });
    });
    const shows = async (where: string, icon: string, color: string) => {
      const label = page.locator(where).first();
      await expect(label.locator(".proj-icon")).toHaveAttribute("data-proj-icon", icon);
      await expect(label.locator(".proj-icon")).toHaveAttribute("data-proj-color", color);
      await expect(label.locator(".proj-icon svg")).toBeVisible();
      // the icon first, then the name (on a session card too: its project chip, CON-175)
      expect(await label.evaluate((el) => el.firstElementChild!.classList.contains("proj-icon"))).toBe(true);
      expect(await label.locator(".proj-icon").evaluate(el => getComputedStyle(el).color)).not.toBe(
        await page.locator("body").evaluate(el => getComputedStyle(el).color));  // in its own colour
    };
    await page.goto("/console/#sessions");
    await expect(page.locator("#sessions .sess")).toHaveCount(4);
    for (const card of await page.locator("#sessions .sess .sess-sig").all()) await expect(card.locator(".proj-icon")).toHaveAttribute("data-proj-icon", "bot");
    await shows("#sessions .sess .sess-sig", "bot", "violet");
    await page.locator('.tabs [data-view="projects"]').click();  // CON-181: a project's chat opens from the Projects tab
    await shows("#projects .project-row", "bot", "violet");
    await page.locator("#projects .project-row").first().click();
    await shows("#chat-mark", "bot", "violet");  // CON-163: the header's tile, then the title and the project's name
    await expect(page.locator("#chat-title .title-text")).toHaveText("ArcaneBot");  // CON-215
    // Settings → Projects: a press on the icon opens the picker; pick the monitor in green and save
    await page.goto("/console/#settings/folders");  // CON-190: the projects page by its address (Manage project opens the project's dialog)
    await page.locator("#card-folders .proj-pick").click();
    const picker = page.locator("dialog.modal");
    await expect(picker.locator(".look-icons .look-opt")).toHaveCount(20);
    await expect(picker.locator(".look-colors .look-opt")).toHaveCount(8);
    await picker.locator('input[name="icon"][value="monitor"]').check();
    await picker.locator('input[name="color"][value="green"]').check();
    await expect(picker.locator(".look-icons")).toHaveClass(/\bpc-green\b/);
    await picker.locator("button.primary").click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0].projects[0]).toMatchObject({ name: "ArcaneBot", folders: ["/work/arcane"], icon: "monitor", color: "green" });
    await expect(page.locator("#card-folders .proj-pick .proj-icon")).toHaveAttribute("data-proj-icon", "monitor");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test("CON-72 a project with no pick gets the folder in a colour its name gives, the same every time", async ({ page }) => {
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, projects: [{ name: "ArcaneBot", folders: ["/work/arcane"], icon: "", color: "" }] } });
  });
  await page.goto("/console/#sessions");
  const icon = page.locator("#sessions .sess .proj-icon").first();
  await expect(icon).toHaveAttribute("data-proj-icon", "folder");
  const color = await icon.getAttribute("data-proj-color");
  expect(["green", "blue", "violet", "amber", "red", "pink", "teal", "gray"]).toContain(color);
  await page.reload();
  await expect(page.locator("#sessions .sess .proj-icon").first()).toHaveAttribute("data-proj-color", color!);
});

// CON-73: Token history from Settings: the total, each engine, the chart, the totals, the type bar, by model and by day.
const history = (days: number, engine: string) => {
  const models = [
    { model: "claude-opus-5-5", engine: "claude", input: 3_000_000, cache_read: 160_000_000, cache_write: 5_000_000, output: 1_000_000, processed: 169_000_000 },
    { model: "gpt-6.2-sol", engine: "codex", input: 2_000_000, cache_read: 50_000_000, cache_write: 0, output: 1_200_000, processed: 53_200_000 },
  ].filter(m => engine === "all" || m.engine === engine);
  const sum = (k: string) => models.reduce((s, m: any) => s + m[k], 0);
  const total = { input: sum("input"), cache_read: sum("cache_read"), cache_write: sum("cache_write"), output: sum("output"), processed: sum("processed"), sessions: 176 };
  const now = Math.floor(Date.now() / 1000);
  return {
    days, engine, from: now - days * 86400, total,
    engines: models.map(m => ({ ...m, sessions: m.engine === "claude" ? 118 : 58 })),
    models,
    series: Array.from({ length: days === 1 ? 24 : days }, (_, i) => ({ at: now - (days - i) * 86400, claude: i % 3 ? 0 : 5_000_000, codex: i % 4 ? 0 : 2_000_000 })),
    by_day: [{ day: "2026-12-06", claude: 169_000_000, codex: 53_200_000, processed: 222_200_000 }],
  };
};
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-73, CON-170 token history opens from Settings (${language}, ${theme})`, async ({ page }) => {
    const asked: string[] = [];
    await page.route("**/console/api/usage/history*", route => {
      const u = new URL(route.request().url());
      asked.push(u.search);
      return route.fulfill({ json: history(+u.searchParams.get("days")!, u.searchParams.get("engine")!) });
    });
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    await page.goto("/console/#settings");
    await page.locator("#btn-token-history").click();
    await expect(page.locator("#card-tokens")).toBeVisible();
    expect(page.url()).toContain("#settings/tokens");  // CON-170: a Settings page, not a view of its own
    await expect(page.locator(".hist-big").first()).toHaveText(language === "en" ? "222M" : "۲۲۲M");  // page digits
    await expect(page.locator(".hist-engine")).toHaveCount(2);
    await expect(page.locator(".hist-stat")).toHaveCount(3);
    await expect(page.locator(".hist-chart path.line")).toHaveCount(2);
    await expect(page.locator(".hist-bar i")).toHaveCount(4);
    await expect(page.locator(".hist-table tbody tr")).toHaveCount(2);
    await expect(page.locator(".hist-table tbody tr").first()).toContainText("claude-opus-5-5");
    expect(asked[0]).toBe("?days=30&engine=all");
    // one engine, a shorter range, by day
    await page.locator(".hist-seg .chip", { hasText: "Codex" }).click();
    await expect(page.locator(".hist-engine")).toHaveCount(1);
    await page.locator(".hist-seg").first().locator(".chip").first().click();
    await expect.poll(() => asked.at(-1)).toBe("?days=1&engine=codex");
    await expect(page.locator(".hist-chart-sec .set-sec-head h3")).toHaveText(language === "en" ? "Tokens per hour" : "توکن در هر ساعت");
    await page.locator("#card-tokens .set-sec-head .hist-seg .chip").nth(1).click();
    await expect(page.locator(".hist-table thead")).toContainText("Codex");
    // it fits the screen: nothing scrolls sideways
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-74: Settings → Models: a part per engine, a switch per model, filter, a custom model; the pickers show only what is on.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-74 Models card chooses what the pickers offer (${language}, ${theme})`, async ({ page }) => {
    const cfg = { off: { claude: [] as string[], codex: [] as string[] }, engines_off: [] as string[], custom: { claude: [] as string[], codex: ["gpt-6.2-sol"] } };
    const models = () => {
      const all = { claude: ["default", "opus", "sonnet", "haiku", ...cfg.custom.claude, "ollama:qwen3"], codex: ["default", ...cfg.custom.codex] };
      const on = (e: "claude" | "codex") => all[e].filter(x => !cfg.off[e].includes(x) && !(cfg.engines_off.includes("ollama") && x.startsWith("ollama:")));
      return { claude: on("claude"), codex: on("codex"), all, custom: cfg.custom, off: cfg.off, engines_off: cfg.engines_off,
        efforts: { claude: ["high"], codex: ["medium"] }, codex_installed: true };
    };
    const posted: any[] = [];
    await page.route("**/console/api/state", async route => {
      const body = await (await route.fetch()).json();
      await route.fulfill({ json: { ...body, models: models() } });
    });
    await page.route("**/console/api/settings", async route => {
      const b = route.request().postDataJSON(); posted.push(b);
      if (b.models_off) cfg.off = b.models_off;
      if (b.engines_off) cfg.engines_off = b.engines_off;
      if (b.claude_models) cfg.custom.claude = b.claude_models;
      if (b.codex_models) cfg.custom.codex = b.codex_models;
      await route.fulfill({ json: { models: models() } });
    });
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    await page.goto("/console/#settings/models");
    const card = page.locator("#card-models");
    // CON-173, CON-142, CON-243 (removed): no default model list or its rows: a session's model is picked in its chat
    await expect(card.locator(".model-defaults, .model-option")).toHaveCount(0);
    await expect(card.locator(".model-part")).toHaveCount(3);  // Claude, local, Codex
    await expect(card.locator('.model-row[data-model="default"]')).toHaveCount(0);  // CON-419: "default" is no model
    // filter
    await card.locator('input[name="model-filter"]').fill("hai");
    await expect(card.locator(".model-row:visible")).toHaveCount(1);
    await card.locator('input[name="model-filter"]').fill("");
    // a model off: gone from the Chat card's picker
    await card.locator('.model-row[data-model="haiku"] input').uncheck();
    await expect.poll(() => posted.at(-1)?.models_off?.claude).toEqual(["haiku"]);
    // CON-294: the local part's "All off" keeps Claude's own offs (both share one list)
    await card.locator('[data-engine="ollama"] .model-head button.small').click();
    await expect.poll(() => [...(posted.at(-1)?.models_off?.claude || [])].sort()).toEqual(["haiku", "ollama:qwen3"]);
    // the local engine off
    await card.locator('[data-engine="ollama"] input[data-key="engine:ollama"]').uncheck();
    await expect.poll(() => posted.at(-1)?.engines_off).toEqual(["ollama"]);  // saved and drawn again before the next field
    await expect(card.locator('[data-engine="ollama"] .model-head button.small')).toBeDisabled();  // drawn again
    // a custom model
    await card.locator('input[name="model-claude"]').fill("claude-custom-1");
    await card.locator('[data-engine="claude"] form button[type="submit"]').click();
    await expect(card.locator('[data-engine="claude"] .model-row[data-model="claude-custom-1"] .icon-btn')).toBeVisible();
    await expect(card.locator('[data-engine="claude"] .model-head .note')).toHaveText(language === "en" ? "3 of 4 on" : "۳ از ۴ روشن");
    // CON-295: a removed custom model stays off, so the engine offering it later never turns it on again
    await card.locator('[data-engine="codex"] .model-row[data-model="gpt-6.2-sol"] .icon-btn').click();
    await expect.poll(() => posted.at(-1)?.models_off?.codex).toEqual(["gpt-6.2-sol"]);
    await expect.poll(() => posted.at(-1)?.codex_models).toEqual([]);
    // it fits the screen: nothing scrolls sideways
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-76: a Persian answer with English words, code and a numbered list, on an iPhone, on the Persian and the English page.
for (const language of ["fa", "en"] as const) {
  test(`CON-76 a mixed Persian and English answer reads right to left at iPhone size (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewSession(page, language, "light");
    await page.evaluate(() => (window as any).add((window as any).md(
      "3. **Dalan agent** روی ویندوز نصب می‌شود\n4. `npm test` را در پوشه‌ی پروژه اجرا کن\n\n" +
      "**Claude Code** روی کامپیوتر شما کار می‌کند و `dalan console` آن را به گوشی می‌آورد.\n\nRun the tests in the project folder."), "msg assistant"));
    const msg = page.locator("#messages .msg.assistant").last();
    const ol = msg.locator("ol");
    await expect(ol).toHaveAttribute("start", "3");
    const box = (selector: string) => msg.locator(selector).first().evaluate(el => {
      const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, dir: getComputedStyle(el).direction, bidi: getComputedStyle(el).unicodeBidi };
    });
    for (const n of [1, 2]) {
      const li = await box(`li:nth-child(${n})`), first = await box(`li:nth-child(${n}) > :first-child`);
      expect(li.dir).toBe("rtl");  // the number is on the right, for both items
      expect(first.right).toBeGreaterThan(li.right - 4);  // the English start begins the line on the right
    }
    const p = await box("p"), bold = await box("p > b"), code = await box("p code");
    expect(p.dir).toBe("rtl");
    expect(bold.right).toBeGreaterThan(p.right - 4);
    expect(code.bidi).toBe("isolate");
    expect(await msg.locator("p").nth(1).evaluate(el => getComputedStyle(el).direction)).toBe("ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-77: a finished text replaces its streaming box in place, so a message sent during the answer stays below it;
// every text of the turn shows; a page that missed a dropped event reloads the transcript.
test("CON-77 every text of a turn shows in its order; a missed event reloads the transcript", async ({ page }) => {
  await openNewSession(page, "en", "light");
  await page.evaluate(() => {
    const on = (window as any).onEvent;
    on({ t: "delta", text: "Part one" });
    on({ t: "user", text: "wait" });
    on({ t: "assistant", text: "Part one done" });
    on({ t: "tool", id: "x1", name: "Bash", summary: "ls", input: { command: "ls" } });
    on({ t: "delta", text: "Part two" });
    on({ t: "assistant", text: "Part two done" });
  });
  const texts = await page.locator("#messages > .msg").evaluateAll(els => els.map(el => el.classList.contains("user") ? "user:" + el.textContent!.trim()
    : el.querySelector(".tool") ? "tool" : el.classList.contains("assistant") ? el.textContent!.trim() : ""));
  expect(texts.slice(-4)).toEqual(["Part one done", "user:wait", "tool", "Part two done"]);
  // the backlog dropped events this page had not seen: it reloads the transcript, then follows from its end
  let asked = 0;
  await page.route("**/console/api/history*", route => { asked++; route.fulfill({ json: { session: {}, items: [{ kind: "assistant", text: "from the transcript" }], seq: 900, run: "r1" } }); });
  await page.evaluate(() => {
    const s = (window as any).eval("S");
    Object.assign(s, { sid: "abc", cwd: "/work/arcane", lastSeq: 5, run: "r1", fresh: false });
    (window as any).onEvent({ t: "hello", last: 900, lost: 50, run: "r1" });
  });
  await expect(page.locator("#messages .msg.assistant")).toHaveText(["from the transcript"]);
  expect(asked).toBe(1);
  expect(await page.evaluate(() => (window as any).eval("S").lastSeq)).toBeGreaterThanOrEqual(900);
});

// CON-75: one account menu in two places: the header's usage button (the app's default) and the session's chip (this chat).
// The same rows: the accounts without the machine's own sign-in (CON-302), then the local models; a local model in the chat, then back to Claude.
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-157 usage as two concentric rings with a non-modal panel (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "Work", added: "", note: "" });
      state.default_account = "work";
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "pc", error: "not signed in" },
      { name: "work", five_hour: { used: 30, resets_at: "2026-12-06T22:00:00Z" }, seven_day: { used: 90, resets_at: "2026-12-08T10:00:00Z" } },
    ] }));
    await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
    await page.goto("/console/");
    const head = page.locator("#btn-usage");
    await expect(head).toBeVisible();
    // the outer ring is the 5 hours (30%), the inner one the week (90%, red)
    const five = head.locator('circle.value[data-window="five-hour"]'), week = head.locator('circle.value[data-window="seven-day"]');
    await expect(five).toHaveAttribute("r", "16");
    await expect(five).toHaveAttribute("stroke-dasharray", "30 100");
    await expect(week).toHaveAttribute("r", "11");
    await expect(week).toHaveAttribute("stroke-dasharray", "90 100");
    await expect(week).toHaveClass(/bad/);
    // each number takes its own colour
    await expect(head.locator(".usage-num")).toHaveText(lang === "fa" ? "۳۰% · ۹۰%" : "30% · 90%");
    await expect(head.locator('.usage-num [data-window="five-hour"]')).toHaveClass("ok");
    await expect(head.locator('.usage-num [data-window="seven-day"]')).toHaveClass("bad");
    // the panel is a non-modal dialog: the chosen account under its title, Close, and its actions at the foot
    await head.click();
    const pop = page.locator("#usage-pop");
    await expect(pop).toBeVisible();
    await expect(pop).toHaveAttribute("role", "dialog");
    await expect(pop).toHaveAttribute("aria-modal", "false");
    await expect(pop.locator(".pop-title .note")).toHaveText("Work · Claude");
    await expect(pop.locator(".pop-actions .button")).toHaveCount(2);
    // CON-182: as the approved design, the two windows of that account, each with "% used" and its reset
    await expect(pop.locator(".usage-meters .meter")).toHaveCount(2);
    await expect(pop.locator(".usage-meters .meter-label")).toHaveText(lang === "fa" ? ["بازهٔ ۵ ساعته", "بازهٔ ۷ روزه"] : ["5-hour window", "7-day window"]);
    await expect(pop.locator(".usage-meters .meter b").nth(1)).toHaveText(lang === "fa" ? "۹۰٪ مصرف‌شده" : "90% used");
    await expect(pop.locator(".usage-meters .meter").nth(1)).toHaveClass(/bad/);
    await expect(pop.locator(".account-option")).toHaveCount(0);  // no account list: the default is picked in Settings
    expect(await page.evaluate(() => document.querySelector("dialog[open]") === null)).toBe(true);
    const box = (await pop.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // the page under it stays usable: a tab works at once
    await page.locator('.tabs [data-view="settings"]').click();
    await expect(pop).toBeHidden();
    await expect(page.locator("#view-settings")).toBeVisible();
    await page.locator('.tabs [data-view="chat"]').click();
    await head.click();
    await pop.locator(".pop-close").click();
    await expect(pop).toBeHidden();
    await expect(head).toBeFocused();
  });

  test(`CON-75 one account menu with the local models, in the header and the session (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "Work", added: "", note: "" });
      state.default_account = "work";
      state.models = { ...state.models, claude: [...state.models.claude, "ollama:qwen3"] };
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "pc", error: "not signed in" },
      { name: "work", five_hour: { used: 10, resets_at: "2026-12-06T22:00:00Z" }, seven_day: { used: 20, resets_at: "2026-12-08T10:00:00Z" } },
    ] }));
    await openNewSession(page, lang, theme);
    const chip = page.locator("#btn-usage"), head = page.locator("#btn-usage");
    const choices = (pop: string) => page.locator(`${pop} .account-option`).evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.choice));
    const tab = (view: string) => page.locator(`.tabs [data-view="${view === "sessions" ? "chat" : view}"]`).click();  // CON-154: Chat toggles the list and the chat
    // CON-119: inside the chat the header's rings are the chat's own account; the app's default is not shown there
    await expect(head).toBeVisible();
    // the session's menu: Work, then the local model under its heading; no machine sign-in
    await chip.click();
    await expect(page.locator("#acct-pop")).toBeVisible();
    expect(await choices("#acct-pop")).toEqual(["work", "ollama:qwen3"]);
    await expect(page.locator("#acct-pop .menu-group")).toHaveText(lang === "fa" ? "مدل‌های محلی (Ollama)" : "Local models (Ollama)");
    // the chat goes on with the local model: the header button shows the model's name
    await page.locator('#acct-pop [data-choice="ollama:qwen3"]').click();
    await expect(page.locator("#acct-pop")).toBeHidden();
    await expect.poll(() => page.evaluate("S.model")).toBe("ollama:qwen3");
    await expect(chip).toContainText("qwen3");
    await expect(chip.locator(".ring")).toHaveCount(0);
    // on the sessions list the header is the app's default; its panel (CON-182) shows that account's usage only, inside the screen
    await tab("sessions");
    await expect(head).not.toContainText("qwen3");
    await head.click();
    const pop = page.locator("#usage-pop");
    await expect(pop).toBeVisible();
    await expect(pop.locator(".account-option")).toHaveCount(0);
    await expect(pop.locator(".pop-title .note")).toHaveText("Work · Claude");
    // the chat's pick never changes the app's default (CON-75): the header still shows Work
    await expect(head.locator(".ring")).toHaveCount(1);
    await expect(page.locator("#top-setup")).not.toContainText("qwen3");
    expect(await page.evaluate(() => (S.st.main_defaults["model.claude"] as string) ?? "")).not.toContain("qwen3");
    await expect(pop.getByRole("button", { name: lang === "fa" ? "تاریخچهٔ توکن" : "Token history" })).toBeVisible();
    const box = (await pop.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThanOrEqual(740);
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(head).toBeFocused();
    await expect(head.locator(".usage-num")).toHaveText(lang === "fa" ? "۱۰% · ۲۰%" : "10% · 20%");
    await expect(head).toHaveText(lang === "fa" ? "۱۰% · ۲۰%" : "10% · 20%");  // only the numbers: no "null" before them
    await tab("chat");
    await expect(chip).toContainText("qwen3");
    expect(await page.evaluate("S.model")).toBe("ollama:qwen3");
    // a Claude account in the chat's menu brings the chat back to Claude
    await chip.click();
    await page.locator('#acct-pop [data-choice="work"]').click();
    await expect.poll(() => page.evaluate("S.model")).toBe("opus");  // CON-419: the strong one, never "default"
    await expect(chip).toHaveAttribute("title", /Work/);  // CON-119: the rings are the account's; its name is in the tooltip and the menu
    // the chat's pick of a local model leaves the app's default on Work (the owner's bug, CON-75)
    await chip.click();
    await page.locator('#acct-pop [data-choice="ollama:qwen3"]').click();
    await expect(chip).toContainText("qwen3");
    await tab("sessions");
    await expect(head.locator(".ring")).toHaveCount(1);
    await expect(head).not.toContainText("qwen3");
  });
}

// CON-119, CON-120: the header's account follows the page; the bar's model chip changes only this chat, from its next message
for (const lang of ["en", "fa"] as const) {
  test(`CON-119 CON-120 the header account follows the page and the bar picks the chat's model (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "Work", added: "", note: "" });
      state.default_account = "work";
      state.models = { ...state.models, claude: ["default", "claude-opus-5-5", "claude-sonnet-5-5"], strong: { claude: "claude-opus-5-5", codex: "default" } };
      await route.fulfill({ json: state });
    });
    const sent: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream")) sent.push(r.postData() ?? ""); });
    await openNewSession(page, lang, "light");
    await page.evaluate("onEvent({ t: 'state', account: 'pc', busy: false, cwd: S.cwd })");
    // in the chat: the chat's account (the machine's own sign-in, named "Claude", CON-302); on the sessions list: the app's default (Work)
    await expect(page.locator("#btn-usage")).toHaveAttribute("title", /: Claude\n/);
    await page.locator('.tabs [data-view="chat"]').click();  // CON-154: in a chat, Chat shows the list
    await expect(page.locator("#btn-usage")).toBeVisible();
    await expect(page.locator("#btn-usage")).toHaveAttribute("title", /Work/);
    await page.locator('.tabs [data-view="chat"]').click();
    // the bar's model: its short name; a pick goes to this chat only
    const model = page.locator("#chat-model");
    await expect(model).toContainText("Opus 5.5");  // CON-419: a new session starts on the strong model
    await model.click();
    await expect(page.locator("#model-pop")).toBeVisible();
    const rows = page.locator("#model-pop .selection-row");
    await expect(rows).toHaveCount(2);  // CON-419: only real models
    // CON-215: "Engine & model", the engine's group with its icon, a check on the chosen one, then Manage models
    await expect(page.locator("#model-pop .model-menu-title")).toHaveText(lang === "fa" ? "موتور و مدل" : "Engine & model");
    await expect(page.locator("#model-pop .model-engine-title")).toHaveText("Claude");
    await expect(rows.first().locator(".icon-check")).toHaveCount(1);
    await expect(page.locator("#model-pop .model-manage")).toHaveText(lang === "fa" ? "مدیریت مدل‌ها" : "Manage models");
    await expect(rows.nth(1)).toContainText("Sonnet 5");
    await rows.nth(1).click();
    await expect(page.locator("#model-pop")).toBeHidden();
    await expect(model).toContainText("Sonnet 5");
    await expect.poll(() => sent.some(p => p.includes('"config"') && p.includes('"model":"claude-sonnet-5-5"') && p.includes('"effort":"medium"'))).toBe(true);
    expect(await page.evaluate(() => (S.st.main_defaults["model.claude"] as string) ?? "")).not.toContain("sonnet");
    // inside the screen, in the page flow under the bar
    const pop = await page.locator("#view-chat .chat-bar").boundingBox();
    expect(pop!.x).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate("shortModel('claude-sonnet-5-5')")).toBe("Sonnet 5.5");
    expect(await page.evaluate("shortModel('claude-opus-5-5[1m]')")).toBe("Opus 5.5 1M");
  });
}

for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) {
  test(`CON-352 CON-353 effort follows the chat and its model (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const state = await (await page.request.get("/console/api/state")).json();
    Object.assign(state.models, { codex_installed: true, codex: ["default", "gpt-test", "gpt-instant"],
      codex_efforts: { "gpt-test": { default: "high" } } });
    await page.route("**/console/api/state", route => route.fulfill({ json: state }));
    const sent: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream")) sent.push(r.postData() ?? ""); });
    await openNewSession(page, lang, theme);
    const gauge = page.locator("#btn-effort"), panel = page.locator("#effort-pop"), range = panel.getByRole("slider");
    await gauge.click();
    await expect(range).toBeFocused();
    await expect(range).toHaveValue("1");
    await expect(panel.locator(".effort-level")).toHaveCount(5);
    if (lang === "en") await expect(panel.locator(".effort-level")).toHaveText(["Low", "Medium", "High", "Extra high", "Max"]);
    await range.press("End");
    await expect(gauge).toHaveAttribute("data-level", "max");
    await expect.poll(() => sent.some(s => s.includes('"effort":"max"'))).toBe(true);
    await expect(panel.getByRole("button")).toHaveCount(5);  // CON-419: the levels only, no "Model default"
    await panel.locator(".effort-level").nth(1).click();
    await expect(range).toHaveValue("1");
    await expect.poll(() => sent.some(s => s.includes('"effort":"medium"'))).toBe(true);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().left >= 0 &&
      el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(gauge).toBeFocused();
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'gpt-test', effort: 'default', busy: false })");
    await gauge.click();
    await expect(range).toHaveValue("2");
    await expect(panel.locator(".effort-level")).toHaveCount(4);
    await panel.locator(".effort-level").last().click();
    await expect(gauge).toHaveAttribute("data-level", "xhigh");
    await page.locator("#chat-model").click();
    await expect(panel).toBeHidden();
    await page.locator('#model-pop [data-model="gpt-instant"]').click();
    await expect(gauge).toBeHidden();
    await page.goto("/console/#settings/models");
    await expect(page.locator("#main-effort, #main-effort-codex")).toHaveCount(0);  // CON-142: no default effort
  });
}

// CON-290, CON-291: the model menu lists the GPT models of the Codex accounts; a picked model decides the chat's engine
for (const lang of ["en", "fa"] as const) {
  test(`CON-290 CON-291 the model menu has the GPT models and the model picks the engine (${lang})`, async ({ page }) => {
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.models = { ...state.models, codex_installed: true, engines_off: [], claude: ["default", "claude-opus-5-5"], codex: ["default", "gpt-6.2-sol"] };
      await route.fulfill({ json: state });
    });
    const sent: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream")) sent.push(r.postData() ?? ""); });
    await openNewSession(page, lang, "light");
    await page.evaluate("onEvent({ t: 'state', account: 'pc', codex_account: 'pc', engine: 'claude', model: 'default', busy: false, cwd: S.cwd })");
    const model = page.locator("#chat-model");
    await model.click();
    await expect(page.locator("#model-pop .model-engine-title")).toHaveText(["Claude", "Codex"]);
    const gpt = page.locator('#model-pop .selection-row[data-engine="codex"][data-model="gpt-6.2-sol"]');
    await expect(gpt).toContainText("GPT-6.2-sol");
    await gpt.click();
    // a GPT model moves the chat to Codex, on its Codex account, with that model
    await expect.poll(() => sent.some(p => p.includes('"codex_account"'))).toBe(true);
    await expect.poll(() => sent.some(p => p.includes('"config"') && p.includes('"engine":"codex"') && p.includes('"model":"gpt-6.2-sol"'))).toBe(true);
    await page.evaluate("onEvent({ t: 'state', account: 'pc', codex_account: 'pc', engine: 'codex', model: 'gpt-6.2-sol', busy: false, cwd: S.cwd })");
    await expect(model).toContainText("GPT-6.2-sol");
    // a Claude model brings it back to Claude, on its Claude account
    await model.click();
    await expect(page.locator('#model-pop .selection-row[data-engine="codex"][data-model="gpt-6.2-sol"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('#model-pop .selection-row[data-engine="claude"][data-model="claude-opus-5-5"]').click();
    await expect.poll(() => sent.some(p => p.includes('"config"') && p.includes('"engine":"claude"') && p.includes('"model":"claude-opus-5-5"'))).toBe(true);
  });
}

// CON-294: the model menu reads the models again each time it opens: a model turned off since the page loaded is gone
for (const lang of ["en", "fa"] as const) {
  test(`CON-294 the model menu lists only the models that are on now (${lang})`, async ({ page }) => {
    let turnedOff = false;
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      const codex = turnedOff ? ["default", "gpt-6.3-astra"] : ["default", "gpt-6.3-astra", "gpt-5.6-luna"];
      state.models = { ...state.models, codex_installed: true, engines_off: [], claude: ["default", "claude-opus-5-5"], codex };
      await route.fulfill({ json: state });
    });
    await openNewSession(page, lang, "light");
    await page.evaluate("onEvent({ t: 'state', account: 'pc', codex_account: 'pc', engine: 'claude', model: 'default', busy: false, cwd: S.cwd })");
    turnedOff = true;  // turned off on another device, after this page loaded
    await page.locator("#chat-model").click();
    await expect(page.locator('#model-pop .selection-row[data-model="gpt-6.3-astra"]')).toHaveCount(1);
    await expect(page.locator('#model-pop .selection-row[data-model="gpt-5.6-luna"]')).toHaveCount(0);
    await expect(page.locator("#model-pop")).toBeVisible();
  });
}

// CON-121, CON-183, CON-378: Settings → Models has Parent defaults (permissions) and Child threads (engine, permissions, near-limit report)
for (const lang of ["en", "fa"] as const) {
  test(`CON-121 Settings has a main session part and a threads part (${lang})`, async ({ page }) => {
    const posts: string[] = [];
    // Read the state once, before any route: a read inside the handler raced the page and its response was disposed.
    const state = await (await page.request.get("/console/api/state")).json();
    await page.route("**/console/api/settings", async route => {
      posts.push(route.request().postData() ?? "");
      await route.fulfill({ json: { ...state, thread_defaults: { parallel: true, engine: "claude", mode: "plan", limit_warn: 85 } } });
    });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#settings/chat");  // the old address opens Models
    await expect(page).toHaveURL(/#settings\/(chat|models)$/);
    const main = page.locator('#card-models [data-part="parent"]'), threads = page.locator('#card-models [data-part="thread"]');
    await expect(main).toBeVisible();
    await expect(threads).toBeVisible();
    await expect(main.locator("h3").first()).toHaveText(lang === "fa" ? "پیش‌فرض‌های گفت‌وگوی اصلی" : "Main chat defaults");  // CON-220
    await expect(threads.locator("h3")).toHaveText(lang === "fa" ? "تردهای فرزند" : "Child threads");
    await expect(main.locator(".model-option")).toHaveCount(0);  // CON-142: no default model or effort
    await expect(main.locator("select")).toHaveCount(1);  // permissions
    await expect(threads.locator("select")).toHaveCount(2);  // engine and permissions
    await expect(page.locator("#thread-model, #thread-effort")).toHaveCount(0);
    const warn = threads.locator('input[name="thread_limit_warn"]');
    await warn.fill("85");
    await warn.dispatchEvent("change");
    await expect.poll(() => posts.some(p => p.includes('"thread_limit_warn":85'))).toBe(true);  // CON-378
    await expect(threads.locator('input[name="threads"]')).toBeChecked();
    await threads.locator("#thread-mode").selectOption("plan");
    await expect.poll(() => posts.some(p => p.includes('"thread_mode":"plan"'))).toBe(true);
    await expect(page.locator("#thread-mode")).toHaveValue("plan");
  });
}

// CON-122..CON-124, CON-148, CON-149: a thread's card under its message, the threads list in the header, and the way back
for (const lang of ["en", "fa"] as const) {
  test(`CON-123 CON-124 CON-149 thread cards, the threads list and the thread's header (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    let main = true;
    const thread = { id: "t1", title: "Fix login", state: "done", sid: "thread-1", summary: "did it" };
    await page.route("**/console/api/threads*", route => route.fulfill({ json: main
      ? { main: new URL(route.request().url()).searchParams.get("sid"), main_title: "Main", threads: [] }
      : { main: "fixture", main_title: "Main", threads: [thread] } }));
    await openNewSession(page, lang, "light");
    await page.evaluate("S.sid = 'fixture'; drawThreads()");
    await expect(page.locator("#task-strip")).toBeHidden();  // no thread yet
    await page.evaluate("onEvent({ t: 'assistant', text: 'I hand it to a thread.', threads: ['Fix login'] })");
    await page.evaluate("onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'working', sid: null })");
    const card = page.locator('.thread-ref[data-thread="t1"]');
    await expect(card).toBeVisible();
    await expect(card).toContainText("Fix login");
    await expect(card).toContainText(lang === "fa" ? "در حال کار" : "Working");
    const chip = page.locator("#task-strip .task-chip");  // CON-216: the chip above the box, never a header button
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(lang === "fa" ? "۱" : "1");
    await expect(page.locator("#btn-threads, #threads-n")).toHaveCount(0);
    // the same card is updated in place
    await page.evaluate("onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'question', sid: 'thread-1' })");
    await expect(page.locator(".thread-ref")).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "question");
    await expect(card).toContainText(lang === "fa" ? "سؤال دارد" : "Has a question");
    await expect(chip).toContainText(lang === "fa" ? "۱ ترد فعال" : "1 active thread");  // CON-247: a thread that asks is still at work
    // the list, from the chip
    await chip.click();
    await expect(page.locator("#threads-pop")).toBeVisible();
    await expect(page.locator("#threads-pop .thread-card")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("#threads-pop")).toBeHidden();
    // CON-149: a tap opens the thread: Back at the start of the bar, the title, one state badge, no threads button
    main = false;
    await card.click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await expect(page.locator("#chat-title")).toContainText("Fix login");
    await expect(page.locator("#btn-main")).toBeVisible();
    await expect(page.locator("#btn-main")).toHaveAttribute("title", lang === "fa" ? "سشن اصلی" : "Main session");
    await expect(page.locator("#view-chat .chat-bar > :not([hidden])").first()).toHaveId("btn-main");
    await expect(page.locator("#chat-thread-state")).toBeVisible();
    await expect(page.locator("#chat-thread-state")).toHaveClass(/\bdone\b/);
    await expect(page.locator("#chat-thread-state")).toContainText(lang === "fa" ? "تمام شد" : "Done");
    await expect(page.locator("#chat-state")).toBeHidden();
    await expect(page.locator("#task-strip")).toBeHidden();
    await expect(page.locator(".thread-ref")).toHaveCount(0);  // cards only in the main chat
    main = true;
    await page.locator("#btn-main").click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("fixture");
    await expect(page.locator("#btn-main")).toBeHidden();
    await expect(page.locator("#chat-thread-state")).toBeHidden();
  });
}

// CON-216: a project's main session is always there: its header has the tile, the title with its state dot (CON-254) and
// the project's gear, never a threads button or the ⋯ menu; the chip above the box is the one count of its threads
for (const lang of ["en", "fa"] as const) {
  for (const width of [390, 1366]) {
    test(`CON-216 CON-247 the main session's header has no threads button and no menu; the chip counts the threads at work (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const threads = [
        { id: "t1", title: "Fix login", state: "working", sid: "s1", tasks: [{ id: "k1", state: "running" }] }, { id: "t2", title: "Docs", state: "done", sid: "s2" },
        { id: "t3", title: "Tests", state: "done", sid: "s3" }, { id: "t4", title: "Pay page", state: "queued", sid: null }];
      await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads } }));
      await openNewSession(page, lang, "dark");
      await page.evaluate("S.st.project_mains = { ArcaneBot: 'fixture' }; S.sid = 'fixture'; loadThreads()");
      await expect(page.locator("#chat-project")).toBeHidden();  // CON-254: no grey line; the dot on the name's line
      await expect(page.locator("#chat-title + #chat-state")).toBeVisible();
      await expect(page.locator("#btn-gear")).toBeVisible();
      await expect(page.locator("#more-anchor")).toBeHidden();
      await expect(page.locator(".chat-bar .threads-btn, #btn-threads")).toHaveCount(0);
      // CON-247: the count is the threads at work or queued (two of four); the panel still lists all four
      await expect(page.locator("#task-strip .task-chip")).toHaveText(lang === "fa" ? "۲ ترد فعال" : "2 active threads");
      await expect(page.locator("#task-strip .task-line")).toContainText("Fix login");
      // with every thread done, the chip still leads to them
      await page.evaluate("S.threads.forEach(th => { th.state = 'done'; (th.tasks || []).forEach(k => k.state = 'done'); }); drawThreads()");
      await expect(page.locator("#task-strip .task-line")).toHaveCount(0);
      await expect(page.locator("#task-strip .task-chip")).toHaveText(lang === "fa" ? "تردها" : "Threads");  // no number when none is at work
      // another chat of the project (not its main session) keeps its ⋯ menu
      await page.evaluate("S.st.project_mains = { ArcaneBot: 'other' }; chatBar()");
      await expect(page.locator("#more-anchor")).toBeVisible();
    });
  }
}

// CON-247: the chip above the box counts only the threads at work or waiting their turn; the panel lists them all
for (const lang of ["en", "fa"] as const) {
  test(`CON-247 the threads chip counts only the threads at work (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const ended = ["done", "cancelled", "stopped", "failed"];
    const threads = [{ id: "t0", title: "Phone menu", state: "working", sid: "s0", tasks: [{ id: "k0", state: "running" }] },
      ...Array.from({ length: 18 }, (_, i) => ({ id: "t" + (i + 1), title: "Old " + (i + 1), state: ended[i % ended.length], sid: "s" + (i + 1),
        tasks: [{ id: "k" + (i + 1), state: "stopped" }] }))];  // CON-259: a stopped thread with a stopped task still has work, so it stays
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads } }));
    await openNewSession(page, lang, "dark");
    await page.evaluate("S.sid = 'fixture'; loadThreads()");
    const chip = page.locator("#task-strip .task-chip");
    await expect(chip).toHaveText(lang === "fa" ? "۱ ترد فعال" : "1 active thread");
    // a queued, an asking and a blocked thread count too
    await page.evaluate("S.threads[1].state = 'queued'; S.threads[2].state = 'question'; S.threads[3].state = 'blocked'; drawThreads()");
    await expect(chip).toHaveText(lang === "fa" ? "۴ ترد فعال" : "4 active threads");
    // the panel still lists all nineteen (the Stopped group open; it starts folded, CON-259)
    await page.evaluate("store.set('thgrp.stopped', false)");
    await chip.click();
    await expect(page.locator("#threads-pop")).toBeVisible();
    await expect(page.locator("#threads-pop .panel-count")).toHaveText(lang === "fa" ? "۱۹" : "19");
    await expect(page.locator("#threads-pop .thread-card")).toHaveCount(19);
  });
}

// CON-217: a thread's header is Back, its title, one state badge and ⋯ (no gear, no line under the title); an empty
// thread and a project's new parent session show the day, the icon, a title and one line, as the approved design
for (const lang of ["en", "fa"] as const) {
  for (const width of [390, 1366]) {
    test(`CON-217 a thread's header and the empty thread and parent session (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const thread = { id: "t1", title: "Fix login", state: "working", sid: "thread-1" };
      await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads: [thread] } }));
      await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [] } }));
      await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
      await page.goto("/console/");
      await openProject(page);
      // a new parent session: its own empty state
      const empty = page.locator("#home .chat-empty");
      await expect(empty).toBeVisible();
      await expect(empty.locator("h1")).toHaveText(lang === "fa" ? "محیط پایدار برای ArcaneBot" : "A persistent home for ArcaneBot");
      await expect(page.locator("#home .time-sep")).toBeVisible();
      // the thread, with no message yet
      await page.evaluate("openSession({ id: 'thread-1', cwd: '/work/arcane', project: 'ArcaneBot', title: 'Fix login' })");
      await expect.poll(() => page.evaluate("S.mainSid")).toBe("fixture");
      await expect(page.locator("#chat-thread-state")).toBeVisible();
      await expect(page.locator("#btn-gear")).toBeHidden();
      await expect(page.locator("#chat-project")).toBeHidden();
      await expect(page.locator("#more-anchor")).toBeVisible();
      await expect(empty).toBeVisible();
      await expect(empty.locator("h1")).toHaveText("Fix login");
      await expect(empty.locator(".note")).toHaveText(lang === "fa" ? "کار این ترد و نتیجه‌اش به گفت‌وگوی اصلی برمی‌گردد." : "This thread's work and its result return to the main chat.");
      // its first message takes the empty state's place
      await page.evaluate("add(md('On it.'), 'msg assistant')");
      await expect(empty).toBeHidden();
      await expect(page.locator("#messages")).toBeVisible();
    });
  }
}

// CON-148: the cards sit under the message that named the thread, with the owner-approved arrows, and come back on reload
const DOWN = ["M58 3 C55 19 27 14 12 33", "M11 24.6 L12 33 L20.5 32"], UP = ["M58 35 C54 17 27 24 12 5", "M50.8 30.4 L58 35 L62.6 27.8"];
for (const lang of ["en", "fa"] as const) {
  for (const width of [390, 1280]) {
    test(`CON-148 a thread's card under its message, a later one and its result, after a reload too (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const threads = [{ id: "t1", title: "Fix login", state: "done", sid: "thread-1" }, { id: "t2", title: "Write the tests", state: "queued", sid: null }];
      await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", main_title: "Session one", threads } }));
      await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
        { kind: "user", text: "fix the login and test it" },
        { kind: "assistant", text: (lang === "fa" ? "دو ترد." : "Two threads.") + '\n[[console:thread]] {"title":"Fix login","task":"fix it"}\n[[console:thread]] {"title":"Write the tests","task":"test it","after":["Fix login"]}' },
        { kind: "user", text: '[Console thread] The thread "Fix login" is done. Its last reply:\nfixed' },
        { kind: "assistant", text: (lang === "fa" ? "یک تغییر دیگر." : "One more change.") + '\n[[console:thread]] {"title":"Fix login","task":"also the logout"}' },
        { kind: "assistant", text: "Nothing else." }] } }));
      await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
      await page.goto("/console/#sessions");
      await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
      const groups = page.locator("#messages .thread-ref-group");
      await expect(groups).toHaveCount(3);
      // under the first answer: both new threads, the arrow bowing down
      const first = page.locator("#messages .msg.assistant").first();
      await expect(first.locator("+ .thread-refs .thread-ref-group")).toHaveAttribute("data-kind", "delegation");
      await expect(first.locator("+ .thread-refs .thread-ref")).toHaveCount(2);
      // under the console's report: the result; under the later answer: the same thread again, the arrow bowing up
      await expect(page.locator("#messages .console-note + .thread-refs .thread-ref-group")).toHaveAttribute("data-kind", "result");
      await expect(page.locator("#messages .console-note")).toBeHidden();  // CON-215: only the result's card, never the raw report
      const later = page.locator("#messages .msg.assistant").nth(1);
      await expect(later.locator("+ .thread-refs .thread-ref-group")).toHaveAttribute("data-kind", "followup");
      await expect(later.locator("+ .thread-refs .thread-ref")).toHaveAttribute("data-thread", "t1");
      await expect(page.locator("#messages .msg.assistant").nth(2).locator("+ .thread-refs")).toHaveCount(0);
      // the frozen artwork, mirrored in LTR, inside its own message, ending above its card
      const paths = (kind: string) => page.locator(`.thread-ref-group[data-kind="${kind}"] .thread-branch path`).evaluateAll(ps => ps.map(p => p.getAttribute("d")));
      expect(await paths("delegation")).toEqual(DOWN);
      expect(await paths("followup")).toEqual(UP);
      for (const g of await groups.all()) {
        const box = await g.boundingBox(), arrow = await g.locator(".thread-branch svg").boundingBox(), ref = await g.locator(".thread-ref").first().boundingBox();
        expect(arrow!.y).toBeGreaterThanOrEqual(box!.y);
        expect(arrow!.y + arrow!.height).toBeLessThanOrEqual(ref!.y);
        expect(arrow!.width).toBe(width < 600 ? 59 : 64);
        expect(ref!.height).toBeGreaterThanOrEqual(width < 600 ? 42 : 44);
        const transform = await g.locator(".thread-branch svg").evaluate(el => getComputedStyle(el).transform);
        const kind = await g.getAttribute("data-kind");
        expect(transform === "none").toBe(lang === "fa" && kind !== "result");  // the message's own direction; a report sits on the left
      }
      // a card opens its thread: in the one pane on a phone, beside the main session on a wide screen (CON-153)
      await page.locator('#messages .thread-ref[data-thread="t1"]').first().click();
      await expect.poll(() => page.evaluate(width < 1100 ? "S.sid" : "S.paneSid")).toBe("thread-1");
    });
  }
}

// CON-289: the current thread's line above the box: as wide as the box, mirrored in Persian, opens its own thread, and
// gone when no thread is at work (the chip stays the way to the list)
for (const lang of ["en", "fa"] as const) {
  for (const width of [390, 1366]) {
    test(`CON-289 the current thread's line opens that thread and hides when none is at work (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const tasks = (state: string) => [{ id: "k" + state, task: "do it", priority: "normal", created: 1, state }];
      const threads = [
        { id: "t1", title: "Fix login", state: "done", sid: "s1", tasks: tasks("done") },
        { id: "t2", title: "Pay page", state: "working", sid: "s2", tasks: tasks("running") },
        { id: "t3", title: "Docs", state: "stopped", sid: "s3", tasks: tasks("stopped") }];
      await page.route("**/console/api/threads?*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads } }));
      await openNewSession(page, lang, "light");
      await page.evaluate("S.sid = 'fixture'; loadThreads()");
      const strip = page.locator("#task-strip"), line = strip.locator(".task-line");
      await expect(line).toHaveCount(1);
      await expect(line).toContainText("Pay page");
      await expect(line).not.toContainText(lang === "fa" ? "و ۱ کار دیگر" : "and 1 more");  // the stopped thread is not at work
      // as wide as the message box
      const s = (await strip.boundingBox())!, c = (await page.locator("#composer").boundingBox())!;
      expect(Math.abs(s.x - c.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.x + s.width - (c.x + c.width))).toBeLessThanOrEqual(1);
      // mirrored in Persian: the mark at the start, the arrow at the end, the chip after the line
      const mark = (await line.locator(".task-mark").boundingBox())!, go = (await line.locator(".task-go").boundingBox())!;
      const l = (await line.boundingBox())!, chip = (await strip.locator(".task-chip").boundingBox())!;
      if (lang === "fa") { expect(mark.x).toBeGreaterThan(go.x); expect(l.x).toBeGreaterThan(chip.x); }
      else { expect(mark.x).toBeLessThan(go.x); expect(l.x).toBeLessThan(chip.x); }
      await expect(line.locator(".task-go svg")).toHaveCSS("transform", lang === "fa" ? "matrix(-1, 0, 0, 1, 0, 0)" : "none");
      // a tap opens that thread, never the list
      await line.click();
      await expect.poll(() => page.evaluate("S.paneSid || S.sid")).toBe("s2");
      await expect(page.locator("#threads-pop")).toBeHidden();
      if (width === 1366) {  // CON-153: beside the main session; every thread ended: no line, the chip stays
        await page.evaluate("S.threads.forEach(th => { if (th.state === 'working') { th.state = 'done'; th.tasks.forEach(k => k.state = 'done'); } }); drawThreads()");
        await expect(line).toHaveCount(0);
        await expect(strip.locator(".task-chip")).toHaveText(lang === "fa" ? "تردها" : "Threads");
      }
    });
  }
}

// CON-334, CON-335: a reserved task may be waiting for input, quota or a long command.
for (const lang of ["en", "fa"] as const) for (const theme of ["dark", "light"] as const) {
  test("CON-334 CON-335 worker status in the queue " + lang + " " + theme, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await openNewSession(page, lang, theme);
    await page.evaluate(`S.sid = "fixture";
      S.threads = ["limited", "inactive", "waiting"].map((state, i) => ({
        id: "worker" + i, title: "OAuth " + i, sid: "w" + i, state,
        tasks: [{ state: state === "waiting" ? "permission" : state, priority: "normal" }]
      }));
      drawThreads();`);
    const strip = page.locator("#task-strip");
    await expect(strip.locator(".task-line .running")).toHaveCount(0);
    await strip.locator(".task-chip").click();
    const panel = page.locator("#threads-pop");
    await expect(panel.locator('[data-state="limited"] .dependency-note')).toContainText(lang === "fa" ? "به سقف مصرف رسید" : "Usage limit reached");
    await expect(panel.locator('[data-state="limited"] .thread-acct')).toHaveCount(1);
    await expect(panel.locator('[data-state="inactive"] .dependency-note')).toContainText(lang === "fa" ? "بدون خروجی تازه" : "No recent output");
    await expect(panel.locator('[data-state="waiting"] .dependency-note')).toContainText(lang === "fa" ? "منتظر اجازه" : "Waiting for a permission");
    await expect(panel.locator('.thread-group[data-group="running"]')).toHaveCount(0);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}

// CON-479, CON-480: a thread that waits for work outside, and one whose end is not clear, are never shown as done.
for (const lang of ["en", "fa"] as const) {
  test(`CON-479 CON-480 a waiting thread says for what and can go on by hand (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await openNewSession(page, lang, "light");
    await page.evaluate(`S.sid = "fixture";
      S.threads = [{ id: "o1", title: "Ship", sid: "w1", state: "outside", waits: "the checks of PR #81", tasks: [{ state: "outside", priority: "normal" }] },
        { id: "o2", title: "Vague", sid: "w2", state: "look", waits: "it did not say", tasks: [{ state: "look", priority: "normal" }] }];
      drawThreads();`);
    await page.locator("#task-strip .task-chip").click();
    const panel = page.locator("#threads-pop"), words = lang === "fa" ? ["در انتظار", "نیاز به بررسی"] : ["Waiting", "Needs a look"];
    await expect(panel.locator('.thread-group[data-group="waiting"] .thread-card')).toHaveCount(2);
    await expect(panel.locator('[data-state="outside"] .dependency-note')).toHaveText(`${words[0]}: the checks of PR #81`);
    await expect(panel.locator('[data-state="look"] .dependency-note')).toHaveText(words[1]);
    for (const state of ["outside", "look"]) await expect(panel.locator(`[data-state="${state}"] .thread-card-acts button`)).toHaveCount(3);  // stop, continue, cancel
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    // CON-486: woken while the places are taken: ready, among the queued ones, never as waiting or running
    await page.evaluate(`S.threads = [{ id: "o3", title: "Woken", sid: "w3", state: "ready", tasks: [{ state: "ready", priority: "normal" }] }, ...S.threads]; drawThreads();`);
    await expect(panel.locator('.thread-group[data-group="queued"] [data-state="ready"] .dependency-note')).toHaveText(lang === "fa" ? "آماده، منتظر جا" : "Ready, waits for a place");
    await expect(panel.locator('[data-state="ready"] .thread-card-acts button')).toHaveCount(2);  // priority, cancel
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(`[unmark("Merged.\\n[[console:waiting]] the release"), unmark("Released.\\n[[console:done]]"),
      reportedTitles('[Console thread] The thread "Ship" waits for the release. It is not done').join()]`)).toEqual(["Merged.", "Released.", "Ship"]);
  });
}

// CON-150, CON-151, CON-161: the parent's threads grouped by state as the prototype's cards, their controls, and the folded line above the box
for (const lang of ["en", "fa"] as const) {
  test(`CON-150 CON-151 the grouped thread cards, their controls and the folded line above the box (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const posts: any[] = [];
    const tasks = (state: string, extra = {}) => [{ id: "k" + state, task: "do it", priority: "normal", created: 1, state, waits_for: null, ...extra }];
    let threads = [
      { id: "t1", title: "Fix login", state: "done", sid: "s1", tasks: tasks("done"), steps: [{ text: "Read", state: "done" }] },
      { id: "t2", title: "Write the tests", state: "blocked", sid: null, tasks: tasks("blocked", { waits_for: "Pay page", priority: "high", created: 3 }) },
      { id: "t3", title: "Pay page", state: "working", sid: "s3", model: "claude-sonnet-5-5", tasks: tasks("running", { created: 2 }),
        steps: [{ text: "Read the page", state: "done" }, { text: "Fix the form", state: "running" }, { text: "Test it", state: "pending" }, { text: "Open a PR", state: "pending" }] },
      { id: "t4", title: "Docs", state: "queued", sid: null, tasks: tasks("queued", { priority: "low", created: 4 }) }];
    await page.route("**/console/api/threads/control", async route => {
      posts.push(JSON.parse(route.request().postData() || "{}"));
      threads = threads.map(th => th.title === "Pay page" ? { ...th, state: "stopped", tasks: tasks("stopped"), account: "pc", engine: "claude" } : th);
      await route.fulfill({ json: { main: "fixture", threads, said: "stopped" } });
    });
    await page.route("**/console/api/threads?*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads } }));
    await openNewSession(page, lang, "light");
    await page.evaluate("S.sid = 'fixture'; loadThreads()");
    // CON-151: the folded line and the chip, above the box
    const strip = page.locator("#task-strip");
    await expect(strip).toBeVisible();
    await expect(strip.locator(".task-line")).toContainText("Pay page");
    await expect(strip.locator(".task-line .task-mark.running")).toHaveCount(1);
    await expect(strip.locator(".task-chip")).toContainText(lang === "fa" ? "۳ ترد فعال" : "3 active threads");  // CON-247: not the done one
    const box = await strip.boundingBox(), composer = await page.locator("#composer").boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(composer!.y + 1);
    // CON-161: a tap opens the panel: one group per state in the prototype's order, a card per thread
    await strip.locator(".task-chip").click();
    const pop = page.locator("#threads-pop");
    expect(await pop.locator(".thread-group").evaluateAll(gs => gs.map(g => (g as HTMLElement).dataset.group))).toEqual(["running", "queued", "blocked", "resolved"]);
    await expect(pop.locator(".thread-group-toggle").first()).toContainText(lang === "fa" ? "در حال اجرا" : "Running");
    const pay = pop.locator('.thread-card[data-thread="t3"]');
    await expect(pay.locator(".thread-card-meta")).toContainText("Sonnet 5.5");
    await expect(pay.locator(".thread-card-meta")).toContainText(lang === "fa" ? "۲۵٪" : "25%");
    await expect(pay.locator(".step-meter")).toHaveAttribute("aria-valuenow", "25");
    // its own checklist: done struck through, running turning, pending an empty circle (CON-287); four rows, then Show more
    const steps = pay.locator(".step-row");
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(0).locator(".step-text")).toHaveCSS("text-decoration-line", "line-through");
    await expect(steps.nth(1).locator(".task-mark.running")).toHaveCount(1);
    await expect(steps.nth(2).locator(".task-mark.queued")).toHaveCSS("border-top-style", "solid");
    await expect(steps.nth(2).locator(".task-mark.queued svg")).toHaveCount(0);
    await expect(pop.locator('.thread-card[data-thread="t2"] .dependency-note')).toContainText(lang === "fa" ? "وابسته به Pay page" : "Blocked by Pay page");
    // a group folds and opens again
    await pop.locator('.thread-group[data-group="queued"] .thread-group-toggle').click();
    await expect(pop.locator('.thread-group[data-group="queued"] .thread-card')).toHaveCount(0);
    await pop.locator('.thread-group[data-group="queued"] .thread-group-toggle').click();
    await expect(pop.locator('.thread-group[data-group="queued"] .thread-card')).toHaveCount(1);
    // the owner's controls fit the state, and go to the real API
    await expect(pop.locator('.thread-card[data-thread="t1"] .task-act')).toHaveCount(0);
    await expect(pop.locator('.thread-card[data-thread="t2"] .task-act')).toHaveCount(2);  // priority, cancel
    await pay.locator(".task-act").first().click();  // Stop
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toMatchObject({ sid: "fixture", title: "Pay page", action: "stop" });
    const stopped = pop.locator('.thread-group[data-group="stopped"] .thread-group-toggle');  // CON-259: folded at first
    await expect(stopped).toHaveAttribute("aria-expanded", "false");
    await stopped.click();
    await expect(pop.locator('.thread-card[data-thread="t3"]')).toHaveAttribute("data-group", "stopped");
    // CON-327: a stopped thread's card switches its account and continues: a dialog of the engine's accounts as radios
    await pop.locator('.thread-card[data-thread="t3"] .thread-acct').click();
    const sheet = page.locator("dialog.modal:has(.thread-acct-list)");
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.selection-row[role="radio"][aria-checked="true"]')).toHaveCount(1);
    await expect(sheet.locator("button.primary")).toContainText(lang === "fa" ? "تغییر و ادامه" : "Switch and continue");
    await sheet.locator('button[value=""]').click();  // Cancel: nothing is sent
    await expect(sheet).toHaveCount(0);
    expect(posts.length).toBe(1);
    if (!(await pop.isVisible())) await strip.locator(".task-chip").click();  // the dialog took the focus from the panel
    // a card opens its thread
    await pop.locator('.thread-card[data-thread="t1"] .thread-card-open').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("s1");
    await expect(page.locator("#task-strip")).toBeHidden();  // only in the main session
  });

  test(`CON-161 a thread's own checklist on top of its chat, live from its to-do list (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const steps = [{ text: "Read the code", state: "done" }, { text: "Fix the bug", state: "running" }, { text: "Test it", state: "pending" }];
    await page.route("**/console/api/threads?*", route => route.fulfill({ json: { main: "parent", main_title: "Main",
      threads: [{ id: "t1", title: "Fix login", state: "working", sid: "s1", tasks: [], steps }] } }));
    await openNewSession(page, lang, "dark");
    await page.evaluate("S.sid = 's1'; loadThreads()");
    const card = page.locator("#thread-steps .steps-card");
    await expect(card).toBeVisible();
    await expect(card.locator(".steps-count")).toHaveText(lang === "fa" ? "۱ از ۳ گام · ۳۳٪" : "1 of 3 steps · 33%");
    await expect(card.locator(".step-row")).toHaveCount(3);
    // an empty thread shows its empty state in the messages' place (CON-217); the checklist stays above either
    const top = (await card.boundingBox())!, msgs = (await page.locator("#messages:visible, #home:visible").first().boundingBox())!;
    expect(top.y + top.height).toBeLessThanOrEqual(msgs.y + 1);  // above the messages
    // the thread's TodoWrite moves it on at once
    await page.evaluate(`onEvent({ t: 'tool', id: 'x', name: 'TodoWrite', summary: '', input: { todos: [
      { content: 'Read the code', status: 'completed', activeForm: 'Reading' }, { content: 'Fix the bug', status: 'completed', activeForm: 'Fixing' },
      { content: 'Test it', status: 'in_progress', activeForm: 'Testing' }, { content: 'Open a PR', status: 'pending', activeForm: 'Opening' }] } })`);
    await expect(card.locator(".steps-count")).toHaveText(lang === "fa" ? "۲ از ۴ گام · ۵۰٪" : "2 of 4 steps · 50%");
    await expect(card.locator(".step-row.running .step-text")).toHaveText("Test it");
    // the head folds the list, the count stays
    await card.locator(".steps-head").click();
    await expect(card.locator(".step-row")).toHaveCount(0);
    await expect(card.locator(".steps-head")).toHaveAttribute("aria-expanded", "false");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-152: one main session per project: its badge, the owner's pick, and the home's first message goes to it
for (const lang of ["en", "fa"] as const) {
  test(`CON-152 the project's main session: badge, no question, and the home sends to it (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", other = "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee";
    const posts: any[] = [];
    await page.route("**/console/api/state", async route => {
      const json = await (await route.fetch()).json();
      await route.fulfill({ json: { ...json, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/sessions", async route => {
      const json = await (await route.fetch()).json();
      await route.fulfill({ json: json.map((x: any) => ({ ...x, main: x.id === main })) });
    });
    await page.route("**/console/api/projects/main", async route => {
      posts.push(JSON.parse(route.request().postData() || "{}"));
      await route.fulfill({ json: { project: "ArcaneBot", main: other } });
    });
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [{ kind: "assistant", text: "the plan" }] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#sessions");
    const card = (sid: string) => page.locator(`#sessions .sess[data-sid="${sid}"]`);
    await expect(card(other)).toHaveCount(1);
    await expect(card(main)).toHaveCount(0);  // CON-181: the main session lives in the Projects tab, not in the Chat tab
    await expect(card(other).locator(".sess-main")).toHaveCount(0);
    // another chat of the project asks nothing: no note and no button (the owner's message there makes it the main one)
    await card(other).click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(other);
    await expect(page.locator("#main-note")).toHaveCount(0);
    await expect(page.getByText(lang === "fa" ? "سشن اصلی شود" : "Make it the main session")).toHaveCount(0);
    expect(posts).toEqual([]);
    // the home: the project's first message opens its main session, not a new one
    await page.goto("/console/");
    await openProject(page);
    await page.locator("#input").fill("next step");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
  });
}

// CON-200: back from the Projects list, the project's open chat stays as it is (messages, typed text), never reloaded
for (const lang of ["en", "fa"] as const) {
  test(`CON-200 a project's chat keeps its messages when the owner comes back from the projects (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const main = "aaaaaaa2-bbbb-cccc-dddd-eeeeeeeeeeee";
    let histories = 0;
    await page.route("**/console/api/state", async route => {
      const json = await (await route.fetch()).json();
      await route.fulfill({ json: { ...json, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/history**", route => { histories++; return route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "fix the login" }, { kind: "assistant", text: "the plan" }] } }); });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/");
    await openProject(page);
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await expect(page.locator("#messages .msg.assistant")).toContainText("the plan");
    await page.locator("#input").fill("draft");
    await page.locator("#messages .msg.assistant").evaluate((el) => el.setAttribute("data-kept", "1"));
    await openProject(page);
    await expect(page.locator("#view-chat")).toBeVisible();
    await expect(page.locator("#messages .msg.assistant[data-kept]")).toHaveCount(1);  // the same element: nothing drawn again
    await expect(page.locator("#input")).toHaveValue("draft");
    await expect(page.locator("#main-note")).toBeHidden();
    expect(histories).toBe(1);
    expect(await page.evaluate("S.sid")).toBe(main);
  });

  test(`CON-200 a project's new chat is its chat when the owner comes back from the projects (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let states = 0;
    await page.route("**/console/api/state", async route => {
      const json = await (await route.fetch()).json(), sid = states++ ? await page.evaluate("S.sid") : null;
      await route.fulfill({ json: { ...json, project_mains: sid ? { ArcaneBot: sid } : {} } });  // the PC made the new chat its main
    });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/");
    await openProject(page);
    await expect(page.locator("#chat-title")).toContainText("ArcaneBot");
    expect(await page.evaluate("S.sid")).toBeNull();  // a new chat of the project
    const sid = "aaaaaaa3-bbbb-cccc-dddd-eeeeeeeeeeee";
    await page.evaluate((id) => { (window as any).addUser("hello"); (window as any).onEvent({ t: "init", sid: id }); }, sid);  // its first message
    await expect.poll(() => page.evaluate("S.st.project_mains.ArcaneBot")).toBe(sid);  // read again once the chat had its id
    await openProject(page);
    expect(await page.evaluate("S.sid")).toBe(sid);
    await expect(page.locator("#messages .msg.user")).toContainText("hello");
    await expect(page.locator("#main-note")).toBeHidden();
  });
}

// CON-153: on a wide screen a thread opens in a second pane beside its main session, both live; ✕ closes only the pane
for (const lang of ["en", "fa"] as const) {
  test(`CON-153 the thread beside its main session on a desktop (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    const threads = [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1" }];
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Session one", threads } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "fix the login" },
      { kind: "assistant", text: (lang === "fa" ? "یک ترد." : "One thread.") + '\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    const card = page.locator('#messages .thread-ref[data-thread="t1"]');
    await card.click();
    const pane = page.locator("#thread-pane"), frame = page.frameLocator("#thread-pane iframe");
    await expect(pane).toBeVisible();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);  // the main session stays open
    await expect(card).toHaveAttribute("aria-current", "true");
    // the pane: only the thread's chat, its ✕ in place of Back, its own message box
    await expect(frame.locator("#chat-title")).toContainText("Fix login");
    await expect(frame.locator(".top")).toBeHidden();
    await expect(frame.locator("nav.tabs")).toBeHidden();
    await expect(frame.locator("#btn-main")).toBeVisible();
    await expect(frame.locator("#btn-main")).toHaveAttribute("title", lang === "fa" ? "بستن ترد" : "Close the thread");
    await expect(frame.locator("#btn-home")).toBeHidden();
    await expect(frame.locator("#input")).toBeEditable();
    await expect(page.locator("#input")).toBeEditable();
    // side by side: the thread at the end side of the chat, neither one too narrow
    const chat = (await page.locator("#view-chat").boundingBox())!, side = (await pane.boundingBox())!;
    expect(lang === "fa" ? side.x + side.width <= chat.x + 1 : side.x >= chat.x + chat.width - 1).toBe(true);
    expect(Math.min(chat.width, side.width)).toBeGreaterThan(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // ✕ closes the pane only
    await frame.locator("#btn-main").click();
    await expect(pane).toBeHidden();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await expect(card).not.toHaveAttribute("aria-current", "true");
    // a narrow screen: one pane, the open thread moves into it with Back
    await card.click();
    await expect(pane).toBeVisible();
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(pane).toBeHidden();
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await expect(page.locator("#btn-main")).toBeVisible();
  });
}

// CON-205: a thread's card opens its own thread (its id), and beside the main session the list folds but comes back
for (const lang of ["en", "fa"] as const) {
  test(`CON-205 a thread card opens its thread and the list comes back in the split (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    const threads = [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1" }];
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Session one", threads } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "fix the login" },
      { kind: "assistant", text: 'One thread.\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    const list = page.locator("#view-sessions"), pane = page.locator("#thread-pane"), on = page.locator("#btn-list-on");
    const card = page.locator('#messages .thread-ref[data-thread="t1"]');
    await expect(card).toBeVisible();
    await expect(list).toBeVisible();
    // the card opens the thread it shows, also when its title changed since (the id, not the title)
    await page.evaluate("S.threads[0].title = 'Fix the login page'");
    await card.click();
    await expect(pane).toBeVisible();
    await expect.poll(() => page.evaluate("S.paneSid")).toBe("thread-1");
    // the list folds to make room; its button brings it back beside both chats
    await expect(list).toBeHidden();
    await expect(on).toBeVisible();
    await on.click();
    await expect(list).toBeVisible();
    await expect(pane).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // closing the thread leaves the list as the owner left it
    await page.frameLocator("#thread-pane iframe").locator("#btn-main").click();
    await expect(pane).toBeHidden();
    await expect(list).toBeVisible();
    // from the threads column: the same, the list can come back
    await page.locator(".threads-col .thread-card-open").first().click();
    await expect(pane).toBeVisible();
    await expect(list).toBeHidden();
    await on.click();
    await expect(list).toBeVisible();
  });
}

// CON-154: projects first: Projects, Chat, Tasks, Terminal, Settings; Back (button or a swipe from the back edge) walks the stack
for (const lang of ["en", "fa"] as const) {
  test(`CON-154 projects-first navigation with a back stack and an edge swipe (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    await page.route("**/console/api/state", async route => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Session one", threads: [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1" }] } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "assistant", text: 'One thread.\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#projects");
    const tabs = page.locator("nav.tabs > button");
    await expect(tabs).toHaveCount(5);
    expect(await tabs.evaluateAll(bs => bs.map(b => (b as HTMLElement).dataset.view))).toEqual(["projects", "chat", "tasks", "term", "settings"]);
    await expect(page.locator('.tabs [data-view="projects"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".top [data-icon=cog], #btn-settings")).toHaveCount(0);  // Settings lives in the navigation
    // a project opens its main session; Back goes to the projects again
    const row = page.locator('#projects .project-row[data-project="ArcaneBot"]');
    await expect(row).toContainText("ArcaneBot");
    await row.click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    // CON-189: a project's main session belongs to Projects, as in the prototype
    await expect(page.locator('.tabs [data-view="projects"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#btn-list")).toBeVisible();
    // CON-127: Back points to the start side, so it is mirrored in Persian
    await expect(page.locator("#btn-list svg")).toHaveCSS("transform", lang === "fa" ? "matrix(-1, 0, 0, 1, 0, 0)" : "none");
    await page.locator("#btn-list").click();
    await expect(page.locator("#view-projects")).toBeVisible();
    // Chat: the open chat comes back; in the chat it shows the chat list
    await page.locator('.tabs [data-view="chat"]').click();
    await expect(page.locator("#view-chat")).toBeVisible();
    await page.locator('.tabs [data-view="chat"]').click();
    await expect(page.locator("#view-sessions")).toBeVisible();
    await page.locator('.tabs [data-view="chat"]').click();
    // a swipe from the back edge: thread → main session → the projects, never the Terminal
    const swipe = (from: number, to: number) => page.evaluate(([a, b]) => {
      const t = (x: number) => new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 });
      document.body.dispatchEvent(new TouchEvent("touchstart", { touches: [t(a)], changedTouches: [t(a)], bubbles: true }));
      document.body.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(b)], bubbles: true }));
    }, [from, to]);
    const edge = lang === "fa" ? [385, 285] : [5, 105], middle = [290, 190];  // CON-206: a right swipe in the middle is Back too
    await page.locator('.tabs [data-view="term"]').click();
    await page.locator('.tabs [data-view="chat"]').click();
    await page.locator('#messages .thread-ref[data-thread="t1"]').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await expect(page.locator("#btn-main")).toBeVisible();  // the thread knows its main session
    await swipe(middle[0], middle[1]);  // not from the edge: nothing
    await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
    await swipe(edge[0], edge[1]);
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await swipe(edge[0], edge[1]);
    await expect(page.locator("#view-projects")).toBeVisible();
    await swipe(edge[0], edge[1]);  // nothing behind the projects: the Terminal never opens
    await expect(page.locator("#view-projects")).toBeVisible();
    await expect(page.locator("#view-term")).toBeHidden();
    // Settings: a page, then a swipe back to the list
    await page.locator('.tabs [data-view="settings"]').click();
    await page.locator('#set-home .set-row[data-page="general"]').click();
    await page.locator("#card-general #btn-manage-project").click();  // CON-190: Manage project opens the project's settings
    await expect(page.locator("dialog.ps-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.ps-dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/#settings\/general$/);
    await swipe(edge[0], edge[1]);
    await expect(page).toHaveURL(/#settings$/);
    await expect(page.locator("#set-home")).toBeVisible();
    // CON-190: New project in the projects opens its dialog
    await page.locator('.tabs [data-view="projects"]').click();
    await page.locator("#btn-new-project").click();
    await expect(page.locator("dialog.np-dialog")).toBeVisible();
  });
}

// CON-206: on a phone a swipe to the right on an empty place is Back: thread → main session → projects; never on a message,
// the message box, a code block or selected text, and never on a computer
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-206 swipe right on an empty place goes back on a phone (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    await page.route("**/console/api/state", async route => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Session one", threads: [{ id: "t1", title: "Fix login", state: "working", sid: "thread-1" }] } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "assistant", text: 'One thread.\n[[console:thread]] {"title":"Fix login","task":"fix it"}' }] } }));
    await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
    await page.goto("/console/#projects");
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    const openThread = async () => {
      await page.locator('#messages .thread-ref[data-thread="t1"]').click();
      await expect.poll(() => page.evaluate("S.sid")).toBe("thread-1");
      await expect.poll(() => page.evaluate("S.loading")).toBe(false);  // CON-604: the list is drawn when its history is here
    };
    await openThread();
    await page.evaluate(() => (window as any).add((window as any).md("```bash\nnpm test --a-very-long-line-that-scrolls-sideways-inside-its-own-box-and-never-the-page\n```"), "msg assistant"));
    // a quick, mostly sideways move of the finger, started on the element of `sel`
    const swipe = (sel: string, from: number, to: number, down = 0) => page.evaluate(([s, a, b, d]) => {
      const el = document.querySelector(s as string)!, t = (x: number, y: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      const ev = (type: string, x: number, y: number) => el.dispatchEvent(new TouchEvent(type, { touches: type === "touchend" ? [] : [t(x, y)], changedTouches: [t(x, y)], bubbles: true, cancelable: true }));
      ev("touchstart", a as number, 400);
      for (let i = 1; i <= 4; i++) ev("touchmove", (a as number) + ((b as number) - (a as number)) * i / 4, 400 + (d as number) * i / 4);
      ev("touchend", b as number, 400 + (d as number));
    }, [sel, from, to, down]);
    const stays = async () => { await page.waitForTimeout(150); expect(await page.evaluate("S.sid")).toBe("thread-1"); };
    await swipe("#messages .msg.assistant", 100, 300); await stays();       // a message: its own pull (reply), never Back
    await swipe("#input", 100, 300); await stays();                          // the message box
    await swipe("#messages pre", 100, 300); await stays();                   // a code block scrolls sideways
    await swipe("#messages", 300, 100); await stays();                       // to the left: nothing
    await swipe("#messages", 100, 300, 200); await stays();                  // mostly down: a scroll, not Back
    await swipe("#messages", 100, 130); await stays();                       // too short
    if (lang === "fa") { await swipe("#messages", 5, 200); await stays(); }  // the left edge belongs to the browser (English: the edge swipe, CON-154)
    await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector("#messages .msg.assistant")!));
    await swipe("#messages", 100, 300); await stays();                       // text selected: the selection wins
    await page.evaluate(() => getSelection()!.removeAllRanges());
    await swipe("#messages", 100, 300);                                      // an empty place of the chat: Back
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await swipe("#messages", 100, 300);
    await expect(page.locator("#view-projects")).toBeVisible();
    await expect(page.locator("#view-term")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // a computer: no swipe
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await openThread();
    await swipe("#messages", 100, 400); await stays();
  });
}

// CON-155: pull a message sideways to reply: its quote waits above the box, goes with the message and shows on its bubble
for (const lang of ["en", "fa"] as const) {
  test(`CON-155 swipe a message to reply (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const sent: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream")) for (const m of JSON.parse(r.postData() || "{}").msgs ?? []) if (m.t === "send") sent.push(m.text); });
    await openNewSession(page, lang, "light");
    await page.evaluate("onEvent({ t: 'assistant', text: 'The login token expires after one hour.' })");
    const answer = page.locator("#messages .msg.assistant").last();
    const pull = (dx: number, fromEdge = false) => answer.evaluate((el, [d, edge, rtl]) => {
      const r = el.getBoundingClientRect(), y = r.top + r.height / 2, sign = rtl ? -1 : 1;
      const x0 = edge ? (rtl ? innerWidth - 8 : 8) : r.left + r.width / 2;
      const ev = (type: string, x: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
      ev("pointerdown", x0);
      for (let i = 1; i <= 8; i++) ev("pointermove", x0 + sign * d * i / 8);
      ev("pointerup", x0 + sign * d);
    }, [dx, fromEdge, lang === "fa"] as [number, boolean, boolean]);
    const bar = page.locator("#reply-bar");
    await pull(30);  // a short pull: the message goes back, no reply
    await expect(bar).toBeHidden();
    await expect(answer).not.toHaveClass(/pulling/);
    await pull(120, true);  // from the back edge: that is Back, not a reply
    await expect(bar).toBeHidden();
    await pull(120);
    await expect(bar).toBeVisible();
    await expect(bar.locator(".reply-quote b")).toHaveText("Claude");
    await expect(bar.locator(".reply-quote span")).toHaveText("The login token expires after one hour.");
    await expect(answer.locator(".reply-glyph")).toHaveCount(0);
    // ✕ removes it; a pull again brings it back; the message carries it
    await bar.getByRole("button").click();
    await expect(bar).toBeHidden();
    await pull(120);
    await page.locator("#input").fill(lang === "fa" ? "یک ساعت کم است" : "one hour is too short");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect.poll(() => sent.at(-1)).toBe("> Claude: The login token expires after one hour.\n\n" + (lang === "fa" ? "یک ساعت کم است" : "one hour is too short"));
    await expect(bar).toBeHidden();
    // the bubble shows the quote on top, live and after a reload of the chat
    await page.evaluate((text) => (window as any).onEvent({ t: "user", text }), sent.at(-1)!);
    const mine = page.locator("#messages .msg.user").last();
    await expect(mine.locator(".reply-quote b")).toHaveText("Claude");
    await expect(mine).toContainText(lang === "fa" ? "یک ساعت کم است" : "one hour is too short");
    await expect(mine).not.toContainText("> Claude:");
    // a user message too: its own words, not its quote
    await mine.evaluate((el, rtl) => {
      const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x0 = r.left + r.width / 2, sign = rtl ? -1 : 1;
      const ev = (type: string, x: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 8, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
      ev("pointerdown", x0); for (let i = 1; i <= 8; i++) ev("pointermove", x0 + sign * 15 * i); ev("pointerup", x0 + sign * 120);
    }, lang === "fa");
    await expect(bar.locator(".reply-quote b")).toHaveText(lang === "fa" ? "شما" : "You");
    await expect(bar.locator(".reply-quote span")).toHaveText(lang === "fa" ? "یک ساعت کم است" : "one hour is too short");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// CON-156: Pin inside each chat card (pinned first), and the app filter beside Search
for (const lang of ["en", "fa"] as const) {
  test(`CON-156 chat cards with Pin inside and the app filter by Search (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const base = { cwd: "/work/arcane", named: true, first: "", last: "", created: 1, allowed: true, archived: false, project: "ArcaneBot" };
    const list = [
      { ...base, id: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session one", last_activity: 1764700000, source: "console" },
      { ...base, id: "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session two", last_activity: 1764600000, source: "vscode", pinned: true },
      { ...base, id: "aaaaaaa2-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session three", last_activity: 1764500000, source: "console" }];
    const pins: any[] = [];
    await page.route("**/console/api/sessions", route => route.fulfill({ json: list }));
    await page.route("**/console/api/sessions/pin", async route => { pins.push(route.request().postDataJSON()); await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#sessions");
    await expect(page.locator("#sessions > .list-label")).toHaveText(lang === "fa" ? "گفت‌وگوهای عمومی" : "General conversations");  // CON-191: one label
    const card = (title: string) => page.locator("#sessions .sess", { hasText: title });
    await expect(page.locator("#sessions .sess").first()).toContainText("Session two");
    // Pin sits inside the card, before Archive (still the outermost)
    const pinned = card("Session two").locator(".sess-act .icon-btn.pin");
    await expect(pinned).toHaveAttribute("aria-pressed", "true");
    await expect(card("Session two").locator(".sess-act .icon-btn").last()).toHaveAttribute("title", lang === "fa" ? "بایگانی" : "Archive");
    const box = (await card("Session one").boundingBox())!, pin = (await card("Session one").locator(".icon-btn.pin").boundingBox())!;
    expect(pin.x >= box.x && pin.x + pin.width <= box.x + box.width && pin.y + pin.height <= box.y + box.height).toBe(true);
    await card("Session one").locator(".icon-btn.pin").click();
    await expect.poll(() => pins).toEqual([{ sid: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", pinned: true }]);
    await expect(page.locator("#sessions .sess").nth(0)).toContainText("Session one");  // now in Pinned too, in the list order
    await expect(page.locator("#sessions .sess").nth(1)).toContainText("Session two");
    await expect(page.locator("#view-sessions")).toBeVisible();  // the press did not open the chat
    // the app filter beside Search: All apps and each app; a pick keeps only its chats
    const filter = page.locator(".list-head > #source-filter");
    await expect(filter).toBeVisible();
    // CON-191: on a phone too the filter sits beside Search, on one centre line; Select is on the title row
    const s = (await page.locator("#search").boundingBox())!, f = (await filter.boundingBox())!, b = (await page.locator("#btn-select").boundingBox())!;
    expect(Math.abs((s.y + s.height / 2) - (f.y + f.height / 2))).toBeLessThanOrEqual(1);
    expect(b.y + b.height).toBeLessThanOrEqual(s.y);
    await expect(page.locator("#view-sessions .panel-head #btn-select")).toBeVisible();
    expect(f.height).toBe(s.height);
    expect((await filter.locator("option").evaluateAll(o => o.map(x => (x as HTMLOptionElement).value))).sort()).toEqual(["", "console", "vscode"]);  // by name in the page language
    await filter.selectOption("vscode");
    await expect(page.locator("#sessions .sess")).toHaveCount(1);
    await page.reload();
    await expect(page.locator("#source-filter")).toHaveValue("vscode");  // kept in this browser
    await page.locator("#source-filter").selectOption("");
    await expect(page.locator("#sessions .sess")).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// CON-132: Claude's AskUserQuestion is a question form, not Allow/Deny; Send gives the answers, Cancel says there is none
for (const lang of ["en", "fa"] as const) {
  test(`CON-132 Claude's questions open a form and send real answers (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const sent: any[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream") && (r.postData() ?? "").includes('"answer"'))
      sent.push(...JSON.parse(r.postData()!).msgs.filter((m: any) => m.t === "answer")); });
    await openNewSession(page, lang, "light");
    const ev = { t: "question", id: "q1", questions: [
      { header: "Colour", question: "Which colour?", multiSelect: false, options: [{ label: "Green", description: "brand" }, { label: "Blue", description: "calm" }] },
      { header: "Sizes", question: "Which sizes?", multiSelect: true, options: [{ label: "S", description: "phone" }, { label: "M", description: "tablet" }] }] };
    await page.evaluate(`onEvent(${JSON.stringify(ev)})`);
    await expect(page.locator(".perm.ask")).toBeVisible();
    // the tool's card is in words, never raw JSON, and reads in its own direction
    await page.evaluate("onEvent({ t: 'tool', id: 'tu1', name: 'AskUserQuestion', summary: 'کدام رنگ؟', input: { questions: [{ header: 'رنگ', question: 'کدام رنگ؟', multiSelect: false, options: [{ label: 'سبز', description: 'برند' }, { label: 'آبی', description: 'آرام' }] }] } })");
    const tool = page.locator(".tool.ask");
    await expect(tool).toContainText("کدام رنگ؟");
    await expect(tool).toContainText("سبز · آبی");
    await expect(tool).not.toContainText("{");
    await expect(tool.locator("li").first()).toHaveAttribute("dir", "auto");
    expect(await tool.locator(".ask-question").first().evaluate(el => getComputedStyle(el).direction)).toBe("rtl");
    await expect(page.locator(".perm.ask .allow, .perm.ask .deny")).toHaveCount(0);  // never Allow/Deny
    const form = page.locator("dialog.ask-sheet");
    await expect(form).toBeVisible();
    await expect(form.locator(".ask-head")).toHaveText(["Colour", "Sizes"]);
    await expect(form.locator('input[type="radio"]')).toHaveCount(3);  // two options and Other
    await expect(form.locator('input[type="checkbox"]')).toHaveCount(3);
    await expect(form.locator(".note").first()).toHaveText("brand");
    const send = form.locator('button[value="send"]');
    await expect(send).toBeDisabled();
    await form.locator(".ask-option", { hasText: "Green" }).click();
    await expect(send).toBeDisabled();  // the second question still waits
    await form.locator(".ask-option", { hasText: "phone" }).click();
    await form.locator(".ask-q").nth(1).locator(".ask-other-text").fill("XL");
    await expect(send).toBeEnabled();
    expect(await form.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);  // no sideways scroll at 320px
    await send.click();
    await expect(form).toHaveCount(0);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ t: "answer", id: "q1", answers: { "Which colour?": "Green", "Which sizes?": "S, XL" } });
    await page.evaluate("onEvent({ t: 'question_done', id: 'q1', answers: { 'Which colour?': 'Green', 'Which sizes?': 'S, XL' }, cancelled: false })");
    await expect(page.locator(".perm.ask.done")).toContainText(lang === "fa" ? "جواب داده شد" : "Answered");
    await page.evaluate(`onEvent({ t: 'result', id: 'tu1', error: false, text: 'Your questions have been answered: "کدام رنگ؟"="سبز". You can now continue with these answers in mind.' })`);
    await expect(tool.locator(".ask-out")).toContainText("کدام رنگ؟");
    await expect(tool.locator(".ask-out b")).toHaveText("سبز");
    await expect(tool).not.toContainText("You can now continue");
    await page.evaluate("onEvent({ t: 'tool', id: 'tu2', name: 'AskUserQuestion', summary: 'x', input: { questions: [] } })");
    await page.evaluate("onEvent({ t: 'result', id: 'tu2', error: false, text: 'The user did not answer the questions.' })");
    await expect(page.locator(".tool.ask").nth(1).locator(".ask-out")).toContainText(lang === "fa" ? "بی‌جواب بسته شد" : "Closed without an answer");
    // a second question: Esc keeps it, the card opens it again, Cancel tells Claude there is no answer
    await page.evaluate(`onEvent(${JSON.stringify({ ...ev, id: "q2" })})`);
    await expect(form).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    expect(sent.length).toBe(1);
    await page.locator(".perm.ask:not(.done) .open-ask").click();
    await form.locator('button[value="skip"]').click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]).toMatchObject({ t: "answer", id: "q2", cancel: true });
  });
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-132 the gallery opens the question form (${lang})`, async ({ page }) => {
    await page.addInitScript(l => localStorage.setItem("dalan.lang", l), lang);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/console/#gallery");
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "en" ? "ltr" : "rtl");
    await page.locator("#gallery-ask").click();
    const form = page.locator("dialog.ask-sheet");
    await expect(form).toBeVisible();
    await expect(form.locator(".ask-q")).toHaveCount(2);
    expect(await form.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    await form.locator('button[value="skip"]').click();
    await expect(form).toHaveCount(0);
  });
}

// CON-95: a pick shows "switched" only when the console's state confirms it; the chip waits with a moving skeleton.
async function openWithWork(page: Page, lang: "en" | "fa", wait = 30) {
  await page.route("**/console/api/state", async route => {
    const state = await (await route.fetch()).json();
    state.accounts.push({ name: "work", label: "Work", added: "", note: "" });
    state.switch_wait = wait;
    await route.fulfill({ json: state });
  });
  const picks: string[] = [];
  page.on("request", r => { if (r.url().endsWith("/console/api/stream") && (r.postData() ?? "").includes('"account"')) picks.push(r.postData()!); });
  await openNewSession(page, lang, "light");
  await page.locator("#btn-usage").click();
  await page.locator('#acct-pop .account-option[data-choice="work"]').click();
  return picks;
}
for (const lang of ["en", "fa"] as const) {
  test(`CON-95 the chip waits for the console's state before it says switched (${lang})`, async ({ page }) => {
    const picks = await openWithWork(page, lang);
    const chip = page.locator("#btn-usage");
    await expect(chip).toHaveClass(/waiting/);
    await expect(chip).toHaveAttribute("aria-busy", "true");
    await expect(chip).toHaveAttribute("title", /Work/);  // CON-119: the header button: ring and numbers, the name in its tooltip
    await expect.poll(() => picks.length).toBe(1);
    await expect(page.locator(".toast")).toHaveCount(0);  // nothing is said before the console answers
    await page.evaluate("onEvent({ t: 'state', account: 'work', next_account: null, busy: false, cwd: S.cwd })");
    await expect(chip).not.toHaveClass(/waiting/);
    await expect(chip).not.toHaveAttribute("aria-busy", "true");
    await expect(page.locator(".toast").filter({ hasText: "Work" })).toBeVisible();
  });

  test(`CON-95 a pick that waits for the end of the answer says so (${lang})`, async ({ page }) => {
    await openWithWork(page, lang);
    await page.evaluate("onEvent({ t: 'state', account: 'pc', next_account: 'work', busy: true, cwd: S.cwd })");
    await expect(page.locator("#btn-usage")).not.toHaveClass(/waiting/);
    await expect(page.locator(".toast").filter({ hasText: lang === "fa" ? "بعد از همین جواب" : "After this answer" })).toBeVisible();
  });

  test(`CON-95 no answer: the page sends again once, then shows an error and the real account (${lang})`, async ({ page }) => {
    const picks = await openWithWork(page, lang, 1);
    const chip = page.locator("#btn-usage");
    await expect(page.locator(".toast").filter({ hasText: lang === "fa" ? "دوباره" : "again" })).toBeVisible({ timeout: 4000 });
    await expect.poll(() => picks.length, { timeout: 4000 }).toBe(2);
    await expect(page.locator('.toast.error')).toBeVisible({ timeout: 4000 });
    await expect(chip).not.toHaveClass(/waiting/);
    await expect(chip).not.toHaveAttribute("title", /Work/);
    expect(picks.length).toBe(2);
    expect(await page.evaluate("S.account")).toBe("pc");
  });
}

// CON-301, CON-332: Codex accounts show what is used of their 5-hour and weekly quotas, as Claude accounts; a name that is
// both a Claude and a Codex account ("work") shows each engine's own numbers; no data is never shown as 0.
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-301 CON-332 a Codex account shows its quota used, as a Claude one (${lang}, ${theme})`, async ({ page }) => {
    const soon = (h: number) => new Date(Date.now() + h * 3600e3).toISOString();
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.models = { ...state.models, codex_installed: true, engines_off: [] };
      state.accounts.push({ name: "work", label: "work", added: "", note: "" });
      state.codex_accounts = ["work", "gpt", "wk", "bad", "old"].map(name => ({ name, label: name, added: "", note: "", ready: true }));
      await route.fulfill({ json: state });
    });
    await page.route("**/console/api/usage*", route => route.fulfill({ json: [
      { name: "work", five_hour: { used: 100, resets_at: soon(1) }, seven_day: { used: 30, resets_at: soon(50) } }] }));
    let codex: object[] = [
      { name: "work", five_hour: { used: 0, resets_at: soon(2) }, seven_day: { used: 20, resets_at: soon(90) } },
      { name: "gpt", five_hour: { used: 80, resets_at: soon(3) }, seven_day: { used: 100, resets_at: soon(40) } },
      { name: "wk", seven_day: { used: 50, resets_at: soon(20) } },  // only the week
      { name: "bad", error: "timeout" },
      { name: "old", five_hour: { expired: true }, seven_day: { used: 10, resets_at: soon(30) }, stale: true, why: "timeout", at: new Date().toISOString() },
    ];
    await page.route("**/console/api/codex-usage*", route => route.fulfill({ json: codex }));
    await openNewSession(page, lang, theme);
    await expect.poll(() => page.evaluate("S.busy"), { timeout: 10000 }).toBe(false);
    await page.evaluate("onEvent({ t: 'state', engine: 'claude', model: 'default', effort: 'default', account: 'work', codex_account: 'work', busy: false, cwd: S.cwd })");
    await page.locator("#btn-usage").click();
    const fa = lang === "fa", used = (n: string) => `${n}%`;
    const win = (choice: string, i: number) => page.locator(`#acct-pop [data-choice="${choice}"] .meter.mini`).nth(i);
    const check = async (m: ReturnType<typeof win>, text: string, now: number, cls: string) => {
      await expect(m.locator("b")).toHaveText(text);
      await expect(m).toHaveClass(new RegExp(`\\b${cls}\\b`));
      const bar = m.locator('[role="meter"]');
      await expect(bar).toHaveAttribute("aria-valuenow", String(now));
      expect(await bar.locator("i").getAttribute("style")).toBe(`inline-size:${now}%`);
      expect(await bar.getAttribute("aria-valuetext")).toContain(String(now).replace(/\d/g, (d) => fa ? "۰۱۲۳۴۵۶۷۸۹"[+d] : d));
      expect(await m.getAttribute("title")).toContain(await bar.getAttribute("aria-valuetext"));  // the tooltip says the same
    };
    // the Claude account work: used, a full window is red
    await check(win("work", 0), fa ? "۱۰۰%" : "100%", 100, "bad");
    await expect(page.locator('#acct-pop [data-choice="work"] .account-windows')).toHaveAttribute("data-provider", "claude");
    // CON-332: the Codex account work: used, never "left"; used 0 is an empty bar, used 20 is 20%, as Claude
    await expect(page.locator('#acct-pop [data-choice="codex:work"] .account-windows')).toHaveAttribute("data-provider", "codex");
    await check(win("codex:work", 0), used(fa ? "۰" : "0"), 0, "ok");
    await check(win("codex:work", 1), used(fa ? "۲۰" : "20"), 20, "ok");
    await check(win("codex:gpt", 0), used(fa ? "۸۰" : "80"), 80, "warn");
    await check(win("codex:gpt", 1), used(fa ? "۱۰۰" : "100"), 100, "bad");
    expect(await win("codex:gpt", 1).getAttribute("title")).toContain(fa ? "مصرف‌شده" : "used");
    await expect(page.locator("#acct-pop")).not.toContainText(fa ? "مانده" : "left");
    // no number is never 0: the missing 5 hours is unavailable, a passed reset is being read again
    await expect(win("codex:wk", 0)).toHaveClass(/none/);
    await expect(win("codex:wk", 0).locator(".note")).not.toContainText(/[0-9۰-۹%٪]/);
    await expect(win("codex:wk", 0).locator('[role="meter"]')).toHaveCount(0);
    await check(win("codex:wk", 1), used(fa ? "۵۰" : "50"), 50, "ok");
    await expect(page.locator('#acct-pop [data-choice="codex:bad"] .usage-why')).toContainText(fa ? "به‌موقع جواب نداد" : "did not answer in time");
    await expect(page.locator('#acct-pop [data-choice="codex:bad"] .meter')).toHaveCount(0);
    await expect(win("codex:old", 0)).toHaveClass(/none/);
    await expect(page.locator('#acct-pop [data-choice="codex:old"] .usage-stale')).toBeVisible();
    // the open menu takes new numbers in place
    codex = codex.map(a => (a as { name: string }).name === "gpt" ? { name: "gpt", five_hour: { used: 10, resets_at: soon(3) }, seven_day: { used: 30, resets_at: soon(40) } } : a);
    await page.evaluate("loadCodexUsage(true)");
    await check(win("codex:gpt", 0), used(fa ? "۱۰" : "10"), 10, "ok");
    await check(win("work", 0), fa ? "۱۰۰%" : "100%", 100, "bad");  // the Claude work is untouched
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // a Codex chat: its own rows are Codex accounts, "claude:work" the Claude one
    await page.keyboard.press("Escape");
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'work', codex_account: 'work', busy: false, cwd: S.cwd })");
    await page.locator("#btn-usage").click();
    await check(win("work", 0), used(fa ? "۰" : "0"), 0, "ok");
    await check(win("gpt", 0), used(fa ? "۱۰" : "10"), 10, "ok");
    await check(win("claude:work", 0), fa ? "۱۰۰%" : "100%", 100, "bad");
  });
}

// CON-310: the local models never leave the account menu: always last, after every online account (a Codex chat too),
// with their own grip and saved order, the same order in the model menu.
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-310 the local models are last in the account menu and the owner orders them (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "Work", added: "", note: "" }, { name: "home", label: "Home", added: "", note: "" });
      state.models = { ...state.models, codex_installed: true, engines_off: [], claude: [...state.models.claude, "ollama:qwen3", "ollama:gemma4"] };
      state.codex_accounts = [{ name: "gpt", label: "GPT", added: "", note: "", ready: true }];
      state.account_order = { claude: [], codex: [], local: [] };
      await route.fulfill({ json: state });
    });
    const saved: unknown[] = [];
    await page.route("**/console/api/settings", async route => {
      const body = route.request().postDataJSON();
      saved.push(body.account_order);
      await route.fulfill({ json: { account_order: { claude: [], codex: [], local: [], ...body.account_order } } });
    });
    await page.route("**/console/api/stream", async route => {
      if ((route.request().postData() ?? "").includes("codex")) await route.fulfill({ json: {} }); else await route.fallback();
    });
    await openNewSession(page, lang, theme);
    await expect.poll(() => page.evaluate("S.busy"), { timeout: 10000 }).toBe(false);
    await page.evaluate("onEvent({ t: 'state', engine: 'claude', model: 'default', effort: 'default', account: 'work', codex_account: 'gpt', busy: false, cwd: S.cwd })");
    const choices = () => page.locator("#acct-pop .account-option").evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.choice));
    await page.locator("#btn-usage").click();
    // the online accounts first (Claude, then Codex), the local models last under their own heading
    expect(await choices()).toEqual(["work", "home", "codex:gpt", "ollama:qwen3", "ollama:gemma4"]);
    await expect(page.locator("#acct-pop .menu-group").last()).toHaveText(lang === "fa" ? "مدل‌های محلی (Ollama)" : "Local models (Ollama)");
    const qwen = page.locator('#acct-pop [data-choice="ollama:qwen3"]');
    await expect(qwen).toHaveAttribute("data-sort", "local");
    await expect(qwen.locator(".grip")).toHaveAttribute("aria-label", lang === "fa" ? "جابه‌جا کردن qwen3" : "Move qwen3");
    // ↓ moves qwen3 below gemma4, only among the local models, and saves only their order
    await qwen.locator(".grip").focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(choices).toEqual(["work", "home", "codex:gpt", "ollama:gemma4", "ollama:qwen3"]);
    expect(saved).toEqual([{ local: ["ollama:gemma4", "ollama:qwen3"] }]);
    await expect(page.locator('#acct-pop [data-choice="ollama:qwen3"] .grip')).toBeFocused();
    expect(await page.evaluate("S.model")).toBe("default");  // the grip never picks
    // ↓ on the last local model does nothing: it never goes above or below the online accounts
    await page.keyboard.press("ArrowDown");
    expect(saved).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    // the model menu lists them in the same order
    await page.locator("#chat-model").click();
    expect(await page.locator('#model-pop .model-option[data-model^="ollama:"]').evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.model)))
      .toEqual(["ollama:gemma4", "ollama:qwen3"]);
    await page.keyboard.press("Escape");
    // a Codex chat keeps them too, last; a tap brings the chat back to Claude on the local model
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'work', codex_account: 'gpt', busy: false, cwd: S.cwd })");
    await page.locator("#btn-usage").click();
    expect(await choices()).toEqual(["gpt", "claude:work", "claude:home", "ollama:gemma4", "ollama:qwen3"]);
    await page.locator('#acct-pop [data-choice="ollama:gemma4"] .selection-row').click();
    await expect.poll(() => page.evaluate("S.engine")).toBe("claude");
    await expect.poll(() => page.evaluate("S.model")).toBe("ollama:gemma4");
  });
}

// CON-312, CON-332: a Codex chat's header button shows its Codex account's rings and what is used, with no menu open.
for (const [lang, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-312 CON-332 a Codex chat's header shows its quota used (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const soon = (h: number) => new Date(Date.now() + h * 3600e3).toISOString();
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.models = { ...state.models, codex_installed: true, engines_off: [] };
      state.codex_accounts = [{ name: "gpt", label: "gpt", added: "", note: "", ready: true }, { name: "bad", label: "bad", added: "", note: "", ready: true }];
      await route.fulfill({ json: state });
    });
    let asked = 0;
    await page.route("**/console/api/codex-usage*", route => { asked++; return route.fulfill({ json: [
      { name: "gpt", five_hour: { used: 4, resets_at: soon(2) }, seven_day: { used: 30, resets_at: soon(90) } }, { name: "bad", error: "timeout" }] }); });
    await openNewSession(page, lang, theme);
    await expect.poll(() => page.evaluate("S.busy"), { timeout: 10000 }).toBe(false);
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'pc', codex_account: 'gpt', busy: false, cwd: S.cwd })");
    const fa = lang === "fa", d = (n: string) => fa ? n.replace(/\d/g, (x) => "۰۱۲۳۴۵۶۷۸۹"[+x]) : n;
    const chip = page.locator("#btn-usage");
    await expect.poll(() => asked).toBeGreaterThan(0);  // read for the header, no menu open
    await expect(page.locator("#acct-pop")).toBeHidden();
    await expect(chip.locator(".acct-label")).toHaveText("gpt");
    await expect(chip.locator(".ring circle.value")).toHaveCount(2);
    await expect(chip.locator('.usage-num [data-window="five-hour"]')).toHaveText(d("4") + "%");
    await expect(chip.locator('.usage-num [data-window="seven-day"]')).toHaveText(d("30") + "%");
    await expect(chip.locator('.usage-num [data-window="five-hour"]')).toHaveClass(/\bok\b/);  // coloured by what is used
    const title = await chip.getAttribute("title");
    expect(title).toContain(fa ? `${d("4")}٪ مصرف‌شده` : "4% used");
    expect(title).toContain(fa ? `${d("30")}٪ مصرف‌شده` : "30% used");
    expect(await chip.getAttribute("aria-label")).not.toContain(fa ? "مانده" : "left");
    const box = await chip.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // no numbers: "–", never 0
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'pc', codex_account: 'bad', busy: false, cwd: S.cwd })");
    await expect(chip.locator(".usage-num")).toHaveText("– · –");
    await expect(chip.locator(".ring circle.value")).toHaveCount(0);
  });
}

// CON-97: a Codex chat's account menu lists the Claude accounts too: a tap brings the chat back to Claude on that account.
for (const lang of ["en", "fa"] as const) {
  test(`CON-97 a Codex chat goes back to Claude from its account menu (${lang})`, async ({ page }) => {
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.accounts.push({ name: "work", label: "Work", added: "", note: "" });
      state.models = { ...state.models, codex_installed: true };
      state.codex_accounts = [{ name: "pc", label: "", added: "", note: "" }, { name: "side", label: "Side", added: "", note: "", ready: true }];
      await route.fulfill({ json: state });
    });
    const sent: string[] = [];
    page.on("request", r => { if (r.url().endsWith("/console/api/stream")) sent.push(r.postData() ?? ""); });
    await openNewSession(page, lang, "light");
    await expect.poll(() => page.evaluate("S.busy"), { timeout: 10000 }).toBe(false);
    const before = await page.evaluate(() => S.st.main_defaults.engine);
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'pc', codex_account: 'side', busy: false, cwd: S.cwd })");
    const chip = page.locator("#btn-usage");
    await chip.click();
    const choices = await page.locator("#acct-pop .account-option").evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.choice));
    expect(choices).toEqual(["side", "claude:work"]);  // CON-302: never the machine's own sign-in
    await expect(page.locator('#acct-pop [data-choice="side"] .account-windows')).toHaveAttribute("data-provider", "codex");  // CON-301
    await expect(page.locator('#acct-pop [data-choice="claude:work"] .account-windows')).toHaveAttribute("data-provider", "claude");
    await expect(page.locator("#acct-pop .menu-group")).toHaveText(lang === "fa" ? "برگشت به Claude" : "Back to Claude");
    await page.locator('#acct-pop [data-choice="claude:work"]').click();
    await expect.poll(() => page.evaluate("S.engine")).toBe("claude");
    await expect.poll(() => sent.some(p => p.includes('"config"') && p.includes('"engine":"claude"'))).toBe(true);
    await expect.poll(() => sent.some(p => p.includes('"account"') && p.includes('"work"'))).toBe(true);
    // the chat's engine is its own: the app's default for new sessions stays as it was
    expect(await page.evaluate(() => S.st.main_defaults.engine)).toBe(before);
  });
}

// CON-271: a Claude chat's account menu lists the Codex accounts last: a tap moves the chat to Codex, waiting for the console.
for (const lang of ["en", "fa"] as const) {
  test(`CON-271 a Claude chat moves to a Codex account from its account menu (${lang})`, async ({ page }) => {
    await page.route("**/console/api/state", async route => {
      const state = await (await route.fetch()).json();
      state.models = { ...state.models, codex_installed: true, engines_off: [] };
      state.codex_accounts = [{ name: "pc", label: "pc", added: "", note: "", ready: true },
        { name: "gpt", label: "GPT work", added: "", note: "", ready: true }, { name: "new", label: "New", added: "", note: "", ready: false }];
      state.default_codex_account = "gpt";
      await route.fulfill({ json: state });
    });
    const soon = (h: number) => new Date(Date.now() + h * 3600e3).toISOString();
    await page.route("**/console/api/codex-usage*", route => route.fulfill({ json: [{ name: "pc", error: "…" },
      { name: "gpt", five_hour: { used: 4, resets_at: soon(2) }, seven_day: { used: 1, resets_at: soon(100) } }, { name: "new", error: "not_ready" }] }));
    const sent: string[] = [];
    // the console's stream gets the picks; the Codex ones stay here, so the shared session keeps Claude (CON-97)
    await page.route("**/console/api/stream", async route => {
      const body = route.request().postData() ?? "";
      sent.push(body);
      if (body.includes("codex")) await route.fulfill({ json: {} }); else await route.fallback();
    });
    await openNewSession(page, lang, "light");
    await expect.poll(() => page.evaluate("S.busy"), { timeout: 10000 }).toBe(false);
    await page.evaluate("onEvent({ t: 'state', engine: 'claude', model: 'default', effort: 'default', account: 'pc', codex_account: 'gpt', busy: false, cwd: S.cwd })");
    const before = await page.evaluate(() => S.st.main_defaults.engine);
    await page.locator("#btn-usage").click();
    const choices = await page.locator("#acct-pop .account-option").evaluateAll(rows => rows.map(r => (r as HTMLElement).dataset.choice));
    expect(choices.slice(-2)).toEqual(["codex:gpt", "codex:new"]);  // never the machine's own sign-in (CON-302)
    await expect(page.locator("#acct-pop .menu-group").last()).toHaveText("Codex (GPT)");
    const gpt = page.locator('#acct-pop [data-choice="codex:gpt"]');
    await expect(gpt.locator(".acct-label")).toHaveText("GPT work");
    await expect(gpt.locator(".selection-row svg")).toHaveCount(1);  // the code icon
    // CON-301, CON-332: its own quota, what is used, as a Claude row
    await expect(gpt.locator(".account-windows")).toHaveAttribute("data-provider", "codex");
    await expect(gpt.locator(".meter.mini")).toHaveCount(2);
    await expect(gpt.locator('.meter.mini b').first()).toHaveText(lang === "fa" ? "۴%" : "4%");
    await expect(page.locator('#acct-pop [data-choice="codex:new"] > .note')).toHaveText(lang === "fa" ? "Codex · بدون ورود" : "Codex · not signed in");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // while Claude answers: stop first, nothing sent
    await page.evaluate("S.busy = true");
    await gpt.click();
    await expect(page.locator(".toast").last()).toContainText(lang === "fa" ? "■" : "Stop the answer first");
    expect(sent.some(p => p.includes('"codex_account"'))).toBe(false);
    await page.evaluate("S.busy = false");
    // idle: the rings wait with a skeleton (CON-95) until the console says Codex on gpt
    await page.locator("#btn-usage").click();
    await page.locator('#acct-pop [data-choice="codex:gpt"]').click();
    const chip = page.locator("#btn-usage");
    await expect(chip).toHaveClass(/waiting/);
    await expect(chip).toHaveAttribute("aria-busy", "true");
    await expect.poll(() => sent.some(p => p.includes('"codex_account"') && p.includes('"gpt"'))).toBe(true);
    await expect.poll(() => sent.some(p => p.includes('"config"') && p.includes('"engine":"codex"'))).toBe(true);
    expect(await page.evaluate("S.engine")).toBe("claude");  // nothing shown as done before the console's state
    await page.evaluate("onEvent({ t: 'state', engine: 'codex', model: 'default', effort: 'default', account: 'pc', codex_account: 'gpt', busy: false, cwd: S.cwd })");
    await expect(chip).not.toHaveClass(/waiting/);
    await expect(chip).toHaveAttribute("aria-busy", "false");
    await expect(chip).toContainText("GPT work");
    expect(await page.evaluate("S.engine")).toBe("codex");
    expect(await page.evaluate(() => S.st.main_defaults.engine)).toBe(before);  // the app's default stays
  });
}

// CON-98: a full account turns the chat's dot red, and the title and the session card say until when.
for (const lang of ["en", "fa"] as const) {
  test(`CON-573 a limit keeps its time and turns quiet after reset (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openNewSession(page, lang, lang === "fa" ? "dark" : "light");
    await page.evaluate(`onEvent({ t: "notice", kind: "limit", text: "5-hour limit", at: Date.now()/1000, reset: Date.now()/1000 + 2 })`);
    const line = page.locator("#messages .note").last();
    await expect(line).toHaveClass(/bad/);
    await expect(line).toContainText("5-hour limit");
    await expect(line).toContainText(lang === "fa" ? /[۰-۹]{2}:[۰-۹]{2}/ : /\d{2}:\d{2}/);
    await expect(line).toContainText(lang === "fa" ? "زمان این محدودیت گذشته" : "limit has since reset");
    await expect(line).not.toHaveClass(/bad/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test(`CON-98 a limited chat shows a red dot and its reset time (${lang})`, async ({ page }) => {
    const until = new Date(Date.now() + 2 * 3600e3).toISOString();
    await openNewSession(page, lang, "light");
    await page.evaluate(`onEvent({ t: 'state', account: 'pc', busy: false, cwd: S.cwd, limited: true, limited_until: '${until}' })`);
    const dot = page.locator("#chat-state");
    await expect(dot).toHaveClass(/limited/);
    const red = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bad").trim());
    expect(await dot.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(
      await page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor));
    expect(red.length).toBeGreaterThan(0);
    const note = page.locator("#chat-title .title-limit");
    await expect(note).toBeVisible();
    await expect(note).toHaveText(lang === "fa" ? /سقف مصرف.*باز می‌شود [۰-۹]/ : /Usage limit reached · resets \d/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // the reset time passed: back to normal
    await page.evaluate(`onEvent({ t: 'state', account: 'pc', busy: false, cwd: S.cwd, limited: false, limited_until: null })`);
    await expect(dot).not.toHaveClass(/limited/);
    await expect(note).toHaveCount(0);
  });

  test(`CON-98 the Sessions page shows a limited session in red with its reset (${lang})`, async ({ page }) => {
    const until = new Date(Date.now() + 3600e3).toISOString();
    await page.route("**/console/api/sessions", async route => {
      const list = await (await route.fetch()).json();
      Object.assign(list[0], { limited: true, limited_until: until });
      await route.fulfill({ json: list });
    });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#sessions");
    const mark = page.locator("#sessions .sess .sess-state.limited");
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveText(lang === "fa" ? /سقف مصرف/ : /Usage limit reached · resets/);
  });
}

// CON-99: a compact shows "Compacting…", then one line with the tokens before and after; the context meter follows.
for (const lang of ["en", "fa"] as const) {
  test(`CON-99 a compact shows in the chat with its tokens (${lang})`, async ({ page }) => {
    await openNewSession(page, lang, "light");
    await page.evaluate(`onEvent({ t: 'compact', state: 'start' })`);
    const line = page.locator("#messages .note.compact");
    await expect(line).toHaveCount(1);
    await expect(line).toHaveText(lang === "fa" ? /خلاصه‌سازی چت/ : /Compacting the chat/);
    await page.evaluate(`onEvent({ t: 'ctx', used: 5396, max: 200000 })`);
    await page.evaluate(`onEvent({ t: 'compact', state: 'done', trigger: 'manual', pre: 48897, post: 5396 })`);
    await expect(line).toHaveCount(1);  // the same line, in place
    await expect(line).toHaveText(lang === "fa" ? /چت خلاصه شد: ۴۹k → ۵k توکن \(دستی\)/ : /Chat compacted: 49k → 5k tokens \(manual\)/);
    await page.evaluate(`onEvent({ t: 'compact', state: 'start', why: 'idle' })`);
    await page.evaluate(`onEvent({ t: 'compact', state: 'done', trigger: 'manual', why: 'idle', pre: 60000, post: 4000 })`);
    await expect(line.nth(1)).toHaveText(lang === "fa" ? /خودکار: بیکاری/ : /auto: idle/);
    expect(await page.evaluate(() => S.ctx.used)).toBe(5396);
  });

  // CON-101: a chat carried as text says so, and its new session id comes with init
  test(`CON-101 a carried chat says it moved as text (${lang})`, async ({ page }) => {
    await openNewSession(page, lang, "light");
    await page.evaluate(`onEvent({ t: 'carried', from: S.sid, account: 'pc', chars: 34000 })`);
    await expect(page.locator("#messages .note").last()).toHaveText(lang === "fa" ? /به‌صورت متن رفت \(۳۴٬?۰۰۰/ : /went as text \(34,?000 characters/);
    expect(await page.evaluate(() => S.sid)).toBeNull();
  });

  // CON-420: the main session's own move is one muted line with the engine, the model and the account, live and after a reload
  test(`CON-420 the chat says where the main session moved (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewSession(page, lang, "light");
    await page.evaluate("onEvent({ t: 'moved', engine: 'claude', account: 'work', model: 'claude-opus-5-5', why: 'near', at: 1766400000 })");
    const line = page.locator("#messages .note").last();
    await expect(line).toHaveText(lang === "fa" ? "↪ حساب نزدیک سقف مصرف بود. گفت‌وگو به Claude · Opus 5.5 · work رفت."
      : "↪ The account was near its usage limit. Moved to Claude · Opus 5.5 · work.");
    await page.evaluate(`onEvent({ t: 'moved', engine: 'codex', account: 'pc', model: 'gpt-6.3-astra', why: 'limit', at: 1766400000 });
      onEvent({ t: 'state', engine: 'codex', model: 'gpt-6.3-astra', effort: 'medium', account: 'pc', codex_account: 'pc', busy: false, cwd: S.cwd })`);
    await expect(line).toContainText("Codex · GPT-6.3-astra");
    await expect(line).not.toHaveClass(/bad/);
    await expect(page.locator("#chat-model")).toContainText("GPT-6.3-astra");  // the chip follows
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // CON-102: the Plugins page lists each plugin, installed or not, with Install and a GitHub button; the row counts the missing
  test(`CON-102 CON-174 Settings suggest the missing plugins (${lang})`, async ({ page }) => {
    const list = { missing: 1, projects: [{ name: "ArcaneBot", folder: "/tmp", tools: [{ id: "openspec", on: false, job: null }, { id: "rtk", on: true, job: null }] }],
      plugins: [{ id: "codebase-memory", url: "https://github.com/DeusData/codebase-memory-mcp", installed: true, can_install: true, job: null },
        { id: "rtk", url: "https://github.com/rtk-ai/rtk", installed: false, can_install: true, job: null },
        { id: "caveman", url: "https://github.com/JuliusBrussee/caveman", installed: true, can_install: true, job: null }] };
    let asked = "";
    await page.route("**/console/api/plugins", route => route.fulfill({ json: list }));
    await page.route("**/console/api/plugins/install", async route => { asked = route.request().postDataJSON().id; await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings");
    await expect(page.locator("#set-plugins-n")).toHaveText(lang === "fa" ? "۱ نصب نشده" : "1 missing");
    await page.goto("/console/#settings/plugins");
    const rtk = page.locator('#card-plugins [data-plugin="rtk"]');
    await expect(rtk).toContainText(lang === "fa" ? "در دسترس" : "Available");  // CON-184: the design's words
    await expect(page.locator('#card-plugins [data-plugin="caveman"] .install')).toHaveCount(0);
    await expect(rtk.locator("a.button")).toHaveAttribute("href", "https://github.com/rtk-ai/rtk");
    await rtk.locator(".install").click();
    await expect.poll(() => asked).toBe("rtk");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // CON-184: the Plugins page shows the built-in catalog for one project, with its switch and count
  test(`CON-184 Plugins page is the catalog of one project with switches (${lang})`, async ({ page }) => {
    const ids = ["frontend-design", "playwright", "openspec", "rtk", "codebase-memory", "code-review", "pr-review-toolkit", "feature-dev", "security-guidance", "code-simplifier", "context7", "caveman"];
    const tools = (on: string[]) => ids.map((id) => ({ id, url: "https://github.com/o/" + id, group: "code", on: on.includes(id), job: null }));
    const list = { missing: 0, plugins: [{ id: "rtk", url: "https://github.com/rtk-ai/rtk", installed: true, can_install: true, job: null }],
      projects: [{ name: "ArcaneBot", folder: "/tmp", tools: tools(["rtk", "openspec"]) }, { name: "Shop", folder: "/tmp/s", tools: tools([]) }] };
    let asked: any = null;
    await page.route("**/console/api/plugins", route => route.fulfill({ json: list }));
    await page.route("**/console/api/projects/tool", async route => { asked = route.request().postDataJSON(); await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/plugins");
    const card = page.locator("#card-plugins");
    await expect(card.locator(".plugin-card")).toHaveCount(12);
    await expect(card.locator(".plugin-card").first()).toHaveAttribute("data-plugin", "rtk");  // the design's order
    await expect(card.locator(".plugin-toolbar .status-pill")).toHaveText(lang === "fa" ? "۲ فعال" : "2 enabled");
    await expect(card.locator('[data-plugin="openspec"] input.switch')).toBeChecked();
    await expect(card.locator('[data-plugin="openspec"] .plugin-status')).toHaveText(lang === "fa" ? "برای این پروژه فعال است" : "Enabled for this project");
    await card.locator('[data-plugin="playwright"] input.switch').click();
    await expect.poll(() => asked).toEqual({ project: "ArcaneBot", tool: "playwright", on: true });
    await card.locator("#plugin-project").selectOption("Shop");
    await expect(card.locator(".plugin-toolbar .status-pill")).toHaveText(lang === "fa" ? "۰ فعال" : "0 enabled");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // CON-185: Add custom plugin: a remote MCP server saved with its variable's name, then a card with its switch, Edit and Remove
  test(`CON-185 Add custom plugin saves a remote MCP server (${lang})`, async ({ page }) => {
    const list: any = { missing: 0, plugins: [], custom: [], projects: [{ name: "ArcaneBot", folder: "/tmp", tools: [], custom: [] }] };
    let sent: any = null;
    await page.route("**/console/api/plugins", route => route.fulfill({ json: list }));
    await page.route("**/console/api/plugins/custom", async route => {
      sent = route.request().postDataJSON();
      list.custom = [{ id: "docs", name: sent.name, kind: sent.kind, note: "", url: sent.url, auth: sent.auth, token_var: sent.token_var }];
      list.projects[0].custom = [{ id: "docs", on: true, job: null }];
      await route.fulfill({ json: { ok: true } });
    });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/plugins");
    await page.locator("#btn-add-plugin").click();
    const form = page.locator("#card-plugins form.cp-form");
    await expect(form).toBeVisible();
    await expect(form.locator("#cp-kind option")).toHaveCount(3);
    await form.locator("#cp-name").fill("Docs");
    await form.locator("#cp-url").fill("https://mcp.example.com/mcp");
    await form.locator("#cp-auth").selectOption("bearer");
    await form.locator("#cp-token_var").fill("DOCS_TOKEN");
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => sent).toMatchObject({ name: "Docs", kind: "remote", url: "https://mcp.example.com/mcp", auth: "bearer", token_var: "DOCS_TOKEN", project: "ArcaneBot", enable: true });
    const card = page.locator('#card-plugins [data-custom-plugin="docs"]');
    await expect(card).toBeVisible();
    await expect(card.locator("input.switch")).toBeChecked();
    await expect(card.locator(".plugin-source")).toHaveText("https://mcp.example.com/mcp");
    await expect(page.locator("#card-plugins form.cp-form")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // CON-103, CON-117: a project's plugins fold into one row; open, each is a toggle chip in two columns, by group
  test(`CON-103 CON-117 a project's plugins are toggle chips (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const name = "ArcaneBot";
    const ids = ["frontend-design", "playwright", "openspec", "rtk", "codebase-memory", "code-review", "pr-review-toolkit", "feature-dev", "security-guidance", "code-simplifier", "context7"];
    const tools = ids.map((id) => ({ id, group: id === "frontend-design" || id === "playwright" ? "design" : "code", on: ["rtk", "openspec", "context7"].includes(id), job: null }));
    const list = { missing: 0, plugins: [], projects: [{ name, folder: "/tmp", tools }] };
    let asked: any = null;
    await page.route("**/console/api/plugins", route => route.fulfill({ json: list }));
    await page.route("**/console/api/projects/tool", async route => { asked = route.request().postDataJSON(); await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/folders");
    const box = page.locator("#card-folders details.project-tools").first();
    await expect(box.locator("summary")).toHaveText(lang === "fa" ? "افزونه‌ها · ۳ از ۱۱ روشن" : "Plugins · 3 of 11 on");
    await expect(box.locator(".tool-chip").first()).toBeHidden();
    await box.locator("summary").click();
    await expect(box.locator(".field-label")).toHaveText(lang === "fa" ? ["طراحی", "کد"] : ["Design", "Code"]);
    const rtk = box.locator('[data-tool="rtk"]');
    await expect(rtk).toHaveAttribute("aria-checked", "true");
    await expect(box.locator('[data-tool="playwright"]')).toHaveAttribute("aria-checked", "false");
    // two columns: the second chip sits beside the first
    const [a1, a2] = [await box.locator(".tool-chip").nth(0).boundingBox(), await box.locator(".tool-chip").nth(1).boundingBox()];
    expect(Math.abs(a1!.y - a2!.y)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await rtk.click();
    await page.locator('dialog.modal button[value="ok"]').click();  // CON-270: off asks first, as on the Plugins page
    await expect.poll(() => asked).toEqual({ project: name, tool: "rtk", on: false });
    await box.locator('[data-tool="playwright"]').click();
    await expect.poll(() => asked).toEqual({ project: name, tool: "playwright", on: true });
    await expect(box).toHaveAttribute("open", "");  // a redraw keeps it open
  });

  // CON-118: a failed plugin says why in one short line; the installer's output never reaches the page
  test(`CON-118 a failed plugin says why, not its output (${lang})`, async ({ page }) => {
    const name = "ArcaneBot";  // a project the test server has
    const job = { state: "failed", why: "denied", what: "/usr/local/lib/node_modules" };
    const list = { missing: 0, plugins: [], projects: [{ name, folder: "/tmp", tools: [{ id: "openspec", group: "code", on: false, job }] }] };
    await page.route("**/console/api/plugins", route => route.fulfill({ json: list }));
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/folders");
    const box = page.locator("#card-folders details.project-tools").first();
    await box.locator("summary").click();
    await expect(box.locator(".job-why")).toHaveText(lang === "fa" ? "اجازهٔ نوشتن در /usr/local/lib/node_modules نیست." : "No permission to write in /usr/local/lib/node_modules.");
    await expect(page.locator("#card-folders pre")).toHaveCount(0);
  });

  // CON-178: General is three boxes of rows, the compact settings among them
  test(`CON-178 General is three boxes of rows with the context settings inside (${lang})`, async ({ page }) => {
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/general");
    await expect(page.locator("#card-general .set-sec")).toHaveCount(3);
    await expect(page.locator("#card-general .set-sec").last().locator(".set-row")).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // CON-183: General and Models as the approved design
  test(`CON-183 General has Manage project and Terminal access, Models has Parent defaults and Child threads (${lang})`, async ({ page }) => {
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/general");
    const work = page.locator("#card-general .set-sec").first();
    await expect(work.locator("#btn-manage-project")).toHaveText(lang === "fa" ? "مدیریت پروژه" : "Manage project");
    await expect(work.locator('input[name="shell_enabled"]')).toBeAttached();
    await expect(page.locator('#set-home .set-row[data-page="chat"]')).toHaveCount(0);
    await expect(page.locator('#card-general .set-row[data-page]')).toHaveCount(0);
    await work.locator("#btn-manage-project").click();  // CON-190: the project's settings dialog
    await expect(page.locator("dialog.ps-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto("/console/#settings/models");
    await expect(page.locator('#card-models [data-part="parent"]')).toBeVisible();
    await expect(page.locator('#card-models [data-part="thread"] input[name="threads"]')).toBeAttached();
  });

  // CON-187: Appearance and Console pages as the approved design
  test(`CON-187 Appearance has theme cards, custom color and Reduce motion; Console has log and source (${lang})`, async ({ page }) => {
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/appearance");
    const card = page.locator("#card-appearance");
    await expect(card.locator(".theme-opt")).toHaveCount(3);
    await expect(card.locator(".accent-opt")).toHaveCount(12);
    await card.locator("#accent-hex").fill("#C0392B");
    await card.locator("#accent-hex").dispatchEvent("change");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("dalan.accent"))).toBe("#c0392b");
    await expect(card.locator('.accent-opt input[value="custom"]')).toBeChecked();
    const motion = card.locator('input[name="reduceMotion"]');
    await expect(motion).not.toBeChecked();
    await motion.check();
    await expect(page.locator("body")).toHaveClass(/reduce-motion/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.goto("/console/#settings/console");
    await expect(page.locator('#card-console .set-row[data-page="log"]')).toBeVisible();
    await expect(page.locator("#card-console .con-log-lines")).toHaveCount(0);
    await expect(page.locator('#card-console a.button.out[href^="https://github.com/bezzad/console"]')).toBeVisible();
    await expect(page.locator("body")).toHaveClass(/reduce-motion/);  // kept on this device
  });

  // CON-180: the Projects tab is one plain folder
  test(`CON-180 Projects tab icon is one folder (${lang})`, async ({ page }) => {
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/");
    await expect(page.locator(".tabs [data-view=projects] svg path")).toHaveCount(1);
  });

  // CON-100: Token saving: the automatic compact's settings are saved on the PC
  test(`CON-100 General saves the compact settings (${lang})`, async ({ page }) => {
    let sent: any = null;
    await page.route("**/console/api/settings", async route => {
      if (route.request().method() === "POST") sent = route.request().postDataJSON();
      await route.continue();
    });
    await page.addInitScript(l => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.goto("/console/#settings/general");
    const idle = page.locator('#card-general input[name="compact_idle"]');
    await expect(idle).toHaveValue("25");
    await idle.fill("20");
    await idle.dispatchEvent("change");
    await expect.poll(() => sent?.compact_idle).toBe(1200);
    await page.locator("#card-general select[name=switch_carry]").selectOption("text");
    await expect.poll(() => sent?.switch_carry).toBe("text");
  });
}

// CON-105, CON-106, CON-164: Settings → Memory as the approved design: a folder for all projects, one per project, each
// rule in full with Edit and Remove; the proposals of open chats wait on top; export as Markdown.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-105 CON-106 CON-164 the memory is in folders, proposals wait for the owner, and it exports (${language}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    const long = "Dalan releases: fetch first\n" + "check open PRs and other sessions' work. ".repeat(20);
    let items = [
      { id: "a1", text: "Always answer in Persian", project: "", added: "2026-12-01" },
      { id: "b1", text: long, project: "ArcaneBot", added: "2026-12-02" },
      { id: "b2", text: "Keep DDD", project: "ArcaneBot", added: "2026-12-03" },
    ];
    let pending = [{ id: "m1", sid: "s1", text: "Keep the composer two rows high", project: "ArcaneBot", thread: null }];
    const posts: { path: string; body: Record<string, string> }[] = [];
    const view = () => ({ items, max: 8000, used: items.reduce((n, i) => n + i.text.length, 0), pending });
    await page.route("**/console/api/memory", route => route.fulfill({ json: view() }));
    await page.route("**/console/api/memory/*", route => {
      const path = new URL(route.request().url()).pathname.replace("/console", ""), body = route.request().postDataJSON();
      posts.push({ path, body });
      if (path === "/api/memory/answer") {
        if (body.scope) items = [...items, { id: "n1", text: pending[0].text, project: body.project, added: "2026-12-11" }];
        pending = [];
      }
      if (path === "/api/memory/remove") items = items.filter(i => i.id !== body.id);
      return route.fulfill({ json: view() });
    });
    await page.goto("/console/#settings/memory");
    const card = page.locator("#card-memory");
    await expect(card).toBeVisible();
    await expect(card.locator(".mem-toolbar .mem-badge")).toContainText(language === "en" ? "3 saved rules" : "۳");
    // the proposal: its project, Not saved, Save for, Approve & save
    const proposal = card.locator(".mem-proposal");
    await expect(proposal).toHaveCount(1);
    await expect(proposal.locator(".mem-eyebrow")).toHaveText("ArcaneBot");
    await proposal.locator("select").selectOption("");
    await expect(proposal.locator(".mem-eyebrow")).toHaveText(language === "en" ? "All projects" : "همهٔ پروژه‌ها");
    await proposal.locator(".button.primary").click();
    await expect.poll(() => posts.at(-1)).toEqual({ path: "/api/memory/answer", body: { id: "m1", scope: "all", project: "" } });
    await expect(card.locator(".mem-proposal")).toHaveCount(0);
    await expect(card.locator(".mem-status")).toBeVisible();
    // folders: all projects first (open), then ArcaneBot; a rule shows in full with Edit and Remove
    const folders = card.locator(".mem-folder");
    await expect(folders).toHaveCount(2);
    await expect(folders.first()).toContainText(language === "en" ? "All projects" : "همهٔ پروژه‌ها");
    await expect(folders.first()).toHaveAttribute("open", "");
    await expect(folders.nth(1)).toContainText("ArcaneBot");
    await folders.nth(1).locator("summary").click();
    const rule = folders.nth(1).locator(".mem-rule").first();
    await expect(rule.locator("p")).toContainText("check open PRs");
    await expect(rule.locator(".mem-actions .button")).toHaveCount(2);   // Edit, Remove
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Remove asks inline first; Keep rule takes the question away
    await rule.locator(".mem-actions .button").nth(1).click();
    await expect(rule.locator(".mem-confirm")).toBeVisible();
    await rule.locator(".mem-confirm .button").nth(1).click();
    await expect(card.locator(".mem-confirm")).toHaveCount(0);
    await folders.nth(1).locator(".mem-rule").nth(1).locator(".mem-actions .button").nth(1).click();
    await card.locator(".mem-confirm .button.danger").click();
    await expect.poll(() => posts.at(-1)).toEqual({ path: "/api/memory/remove", body: { id: "b2" } });
    // Edit fills the form below: Save rule and Cancel
    await card.locator(".mem-folder").first().locator(".mem-rule").first().locator(".mem-actions .button").first().click();
    await expect(card.locator("#mem-form textarea")).toHaveValue("Always answer in Persian");
    await expect(card.locator("#mem-form .button")).toHaveCount(2);
    await card.locator("#mem-form .button").nth(1).click();
    await expect(card.locator("#mem-form textarea")).toHaveValue("");
    // the folder's export: only its rules; the folder stays open
    let wait = page.waitForEvent("download");
    await folders.nth(1).locator("summary .icon-btn").click();
    let file = await wait;
    expect(file.suggestedFilename()).toMatch(/^memory-ArcaneBot-\d{4}-\d\d-\d\d\.md$/);
    let text = readFileSync(await file.path(), "utf8");
    expect(text).toContain("## ArcaneBot");
    expect(text).toContain("- Dalan releases");
    expect(text).not.toContain("Always answer in Persian");
    await expect(folders.nth(1)).toHaveAttribute("open", "");
    // export all: every folder
    wait = page.waitForEvent("download");
    await page.locator("#mem-export-all").click();
    file = await wait;
    expect(file.suggestedFilename()).toMatch(/^memory-all-/);
    text = readFileSync(await file.path(), "utf8");
    expect(text).toContain("- Always answer in Persian");
    expect(text).toContain("- Keep the composer two rows high");
  });
}

// CON-130: any session, made here or elsewhere, shows after each finished turn the same line as a live turn.
test.describe("CON-130 turn lines", () => {
  test.use({ timezoneId: "UTC" });
  for (const lang of ["en", "fa"] as const) {
    test(`CON-130 a session's history shows the time, tokens and cost of each turn (${lang})`, async ({ page }) => {
      const at = Date.parse("2026-12-09T10:00:13Z") / 1000;
      await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
        { kind: "user", text: "first", at: at - 13 }, { kind: "assistant", text: "one", at: at - 9 },
        { kind: "done", tokens: 2520, ms: 4000, at: at - 9 },
        { kind: "user", text: "second", at: at - 3 }, { kind: "assistant", text: "two", at },
        { kind: "done", tokens: 1_260_000, ms: 3000, cost: 0.5, at }] } }));
      await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
      await page.goto("/console/#sessions");
      await page.locator("#sessions .sess-title").first().click();
      const lines = page.locator("#messages .note.turn-line");
      await expect(lines).toHaveCount(2);
      await expect(lines.nth(0)).toHaveText(lang === "en" ? "✓ 4s · 3k tokens · 10:00" : "✓ ۴ ثانیه · ۳k توکن · ۱۰:۰۰");
      await expect(lines.nth(1)).toHaveText(lang === "en" ? "✓ 3s · 1.3M tokens · $0.500 · 10:00" : "✓ ۳ ثانیه · ۱٫۳M توکن · $۰٫۵۰۰ · ۱۰:۰۰");
      // a live turn: the same line, with its tokens
      await page.evaluate("onEvent({ t: 'done', ms: 1200, tokens: 45000, cost: 0.02, at: " + at + " })");
      await expect(page.locator("#messages .note").last()).toHaveText(lang === "en" ? "✓ 1.2s · 45k tokens · $0.020 · 10:00" : "✓ ۱٫۲ ثانیه · ۴۵k توکن · $۰٫۰۲۰ · ۱۰:۰۰");
    });
  }
});

// CON-131: Token history by app: a picker of the apps found, and each app's tokens and share.
for (const [language, theme] of [["en", "light"], ["fa", "dark"]] as const) {
  test(`CON-131 token history splits the tokens by app (${language}, ${theme})`, async ({ page }) => {
    const asked: string[] = [];
    const sources = [{ source: "app:ArcaneBot", processed: 150_000_000, sessions: 40 }, { source: "console", processed: 60_000_000, sessions: 12 },
      { source: "cli", processed: 10_000_000, sessions: 3 }, { source: "other", processed: 2_200_000, sessions: 2 }];
    await page.route("**/console/api/usage/history*", route => {
      const u = new URL(route.request().url());
      const pick = u.searchParams.get("source") || "all";
      asked.push(pick);
      const n = pick === "all" ? 222_200_000 : sources.find((x) => x.source === pick)!.processed;
      const now = Math.floor(Date.now() / 1000);
      route.fulfill({ json: { days: 30, engine: "all", source: pick, from: now - 30 * 86400, sources,
        total: { input: 1, cache_read: n - 3, cache_write: 1, output: 1, processed: n, sessions: 57 },
        engines: [{ engine: "claude", input: 1, cache_read: n - 3, cache_write: 1, output: 1, processed: n, sessions: 57 }],
        models: [{ model: "claude-opus-5-5", engine: "claude", input: 1, cache_read: n - 3, cache_write: 1, output: 1, processed: n }],
        series: Array.from({ length: 30 }, (_, i) => ({ at: now - (30 - i) * 86400, claude: 1000, codex: 0 })),
        by_day: [{ day: "2026-12-09", claude: n, codex: 0, processed: n }] } });
    });
    await page.addInitScript(([lang, th]) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", th); }, [language, theme]);
    await page.goto("/console/#settings");
    await page.locator("#btn-token-history").click();
    const apps = page.locator(".hist-apps tbody tr");
    await expect(apps).toHaveCount(4);
    await expect(apps.nth(0)).toContainText("ArcaneBot");
    await expect(apps.nth(1)).toContainText(language === "en" ? "Console" : "کنسول");
    await expect(apps.nth(2)).toContainText("Claude Code");
    await expect(apps.nth(3)).toContainText(language === "en" ? "Others" : "سایر");
    await expect(apps.nth(0)).toContainText(language === "en" ? "150M" : "۱۵۰M");
    expect(asked[0]).toBe("all");
    const picker = page.locator(".hist-seg").nth(2);
    await expect(picker.locator(".chip")).toHaveCount(5);
    await picker.locator(".chip", { hasText: "ArcaneBot" }).click();
    await expect.poll(() => asked.at(-1)).toBe("app:ArcaneBot");
    await expect(page.locator(".hist-big").first()).toHaveText(language === "en" ? "150M" : "۱۵۰M");
    await expect(page.locator(".hist-apps tr.on")).toContainText("ArcaneBot");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-162: the desktop workspace of the approved prototype: the list beside the conversation, the parent's threads at the
// end side; both columns hide and take a width; a tablet has no threads column; a phone keeps one view at a time
for (const lang of ["en", "fa"] as const) {
  test(`CON-162 three columns on a desktop, two on a tablet, one on a phone (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", fa = lang === "fa";
    await page.route("**/console/api/state", async route => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Session one", threads: [
      { id: "t1", title: "Fix login", state: "working", sid: "thread-1", tasks: [{ id: "k1", task: "x", priority: "normal", created: 1, state: "running" }] },
      { id: "t2", title: "Docs", state: "done", sid: "thread-2" }] } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [{ kind: "assistant", text: "Two threads." }] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#projects");
    const list = page.locator("#view-projects"), chat = page.locator("#view-chat"), col = page.locator("#threads-col");
    await expect(list).toBeVisible();
    await expect(chat).toBeVisible();  // the conversation beside the list
    await expect(list.locator(".panel-head h2")).toHaveText(fa ? "پروژه‌ها" : "Projects");
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    await expect.poll(() => page.evaluate("S.sid")).toBe(main);
    await expect(list).toBeVisible();  // the list stays, the open project marked
    await expect(page.locator('#projects .project-row[data-project="ArcaneBot"]')).toHaveAttribute("aria-current", "true");
    await expect(page.locator('.tabs [data-view="projects"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#btn-list")).toBeHidden();
    // the threads column at the end side, with the parent's tasks and its count
    await expect(col).toBeVisible();
    await expect(col.locator(".panel-count")).toHaveText(fa ? "۲" : "2");
    await expect(col.locator(".thread-card")).toHaveCount(2);
    const at = async () => ({ l: (await list.boundingBox())!, c: (await chat.boundingBox())!, t: (await col.boundingBox())! });
    let b = await at();
    if (fa) expect(b.l.x >= b.c.x + b.c.width - 1 && b.t.x + b.t.width <= b.c.x + 1).toBe(true);
    else expect(b.l.x + b.l.width <= b.c.x + 1 && b.t.x >= b.c.x + b.c.width - 1).toBe(true);
    expect(Math.round(b.l.width)).toBe(270); expect(Math.round(b.t.width)).toBe(326);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // each column scrolls on its own
    for (const sel of ["#projects", "#messages", "#threads-col .threads-body"]) await expect(page.locator(sel)).toHaveCSS("overflow-y", "auto");
    // CON-216: the column hides with its own button and comes back from the chip above the box (no popover on a desktop)
    const chip = page.locator("#task-strip .task-chip");
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await col.locator(".threads-off").click();
    await expect(col).toBeHidden();
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await chip.click();
    await expect(col).toBeVisible();
    await expect(page.locator("#threads-pop")).toBeHidden();
    // a column's edge takes a width (the arrow keys here), kept in this browser, within its limits
    const edge = list.locator(".ws-handle");
    await edge.focus();
    await page.keyboard.press(fa ? "ArrowLeft" : "ArrowRight");
    await expect.poll(async () => Math.round((await list.boundingBox())!.width)).toBe(286);
    await expect(edge).toHaveAttribute("aria-valuenow", "286");
    for (let i = 0; i < 10; i++) await page.keyboard.press(fa ? "ArrowLeft" : "ArrowRight");
    await expect.poll(async () => Math.round((await list.boundingBox())!.width)).toBe(360);
    await page.reload();
    await expect.poll(async () => Math.round((await page.locator("#view-projects").boundingBox())?.width ?? 0)).toBe(360);
    // the list hides with its own button and comes back from the conversation's bar or its tab
    await page.locator("#view-projects .list-off").click();
    await expect(list).toBeHidden();
    await expect(page.locator("#btn-list-on")).toBeVisible();
    await page.locator("#btn-list-on").click();
    await expect(list).toBeVisible();
    await page.locator("#view-projects .list-off").click();
    await page.locator('.tabs [data-view="chat"]').click();
    await expect(page.locator("#view-sessions")).toBeVisible();  // the chat list in the same column
    await expect(chat).toBeVisible();
    await expect(page.locator('.tabs [data-view="chat"]')).toHaveAttribute("aria-current", "page");
    // a tablet: the list and the conversation; the threads are the header's popover
    await page.locator('.tabs [data-view="projects"]').click();
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(col).toBeHidden();
    await expect(list).toBeVisible();
    await page.locator("#task-strip .task-chip").click();
    await expect(page.locator("#threads-pop")).toBeVisible();
    await page.keyboard.press("Escape");
    // a phone: one view at a time, Back to the list
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(list).toBeHidden();
    await expect(chat).toBeVisible();
    await expect(page.locator("#btn-list")).toBeVisible();
    await page.locator("#btn-list").click();
    await expect(list).toBeVisible();
    await expect(chat).toBeHidden();
    await expect(list.locator(".list-off")).toBeHidden();
  });
}

// CON-163: the header and the message box as the approved prototype: a message's code block has a head with its language
// and Copy; the context ring opens its numbers above the box; on a phone the threads are a page of their own.
for (const lang of ["en", "fa"] as const) {
  test(`CON-163 code head, context ring and the phone's threads page (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewSession(page, lang, "dark");
    await page.evaluate(() => (window as any).add((window as any).md("```python\nprint(1)\n```"), "msg assistant"));
    const code = page.locator("#messages .codebox.framed").last();
    await expect(code.locator(".code-lang")).toHaveText("python");
    const head = (await code.locator(".code-head").boundingBox())!, pre = (await code.locator("pre").boundingBox())!;
    expect(head.y + head.height).toBeLessThanOrEqual(pre.y + 1);
    await code.locator(".code-copy").click();
    expect(await page.evaluate(() => (window as any).copied)).toBe("print(1)");
    // the context ring: hidden numbers until Claude says them, then the percent and the tokens, above the box
    await page.locator("#btn-ctx").click();
    await expect(page.locator("#ctx-pop .ctx-none")).toBeVisible();
    await page.evaluate(`onEvent({ t: "ctx", used: 50000, max: 200000 })`);
    await expect(page.locator("#ctx-pop .ctx-big")).toContainText(lang === "fa" ? "۲۵" : "25");
    const pop = (await page.locator("#ctx-pop").boundingBox())!, box = (await page.locator("#composer").boundingBox())!;
    expect(pop.y + pop.height).toBeLessThanOrEqual(box.y + 1);
    expect(pop.x).toBeGreaterThanOrEqual(0); expect(pop.x + pop.width).toBeLessThanOrEqual(390);
    // CON-215: the chat's turns added up: cumulative tokens, and the cost only when Claude gave one
    await expect(page.locator("#ctx-pop .ctx-stat")).toHaveCount(3);
    await page.evaluate(`onEvent({ t: "done", tokens: 12000, cost: 0.2 })`);
    await expect(page.locator("#ctx-pop .ctx-stat")).toHaveCount(5);
    await expect(page.locator("#ctx-pop .ctx-stat").nth(3)).toContainText(lang === "fa" ? "۱۲" : "12k");
    await page.keyboard.press("Escape");
    await expect(page.locator("#ctx-pop")).toBeHidden();
    await expect(page.locator("#btn-ctx")).toBeFocused();
    // the model is in the box, not in the header
    expect(await page.locator("#composer #chat-model").count()).toBe(1);
    // threads: a page between the header and the tabs, with Back
    await page.evaluate(`onEvent({ t: 'assistant', text: 'One thread.', threads: ['Fix login'] }); onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'working', sid: null })`);
    await page.locator("#task-strip .task-chip").click();
    const sheet = page.locator("#threads-pop");
    await expect(sheet).toBeVisible();
    const s = (await sheet.boundingBox())!, top = (await page.locator(".top").boundingBox())!, tabs = (await page.locator(".tabs").boundingBox())!;
    expect(s.x).toBe(0); expect(s.width).toBe(390);
    expect(Math.abs(s.y - (top.y + top.height))).toBeLessThanOrEqual(1);
    expect(Math.abs(s.y + s.height - tabs.y)).toBeLessThanOrEqual(1);
    await expect(sheet.locator(".threads-back")).toBeFocused();
    await expect(sheet.locator(".thread-card")).toHaveCount(1);
    await expect(sheet.locator(".thread-panel-footer")).toBeVisible();
    await sheet.locator(".threads-back").click();
    await expect(sheet).toBeHidden();
    await expect(page.locator("#task-strip .task-chip")).toBeFocused();
  });
}

// CON-165: the lists' filters of the approved prototype: chats (All, Active, Pinned, Archived), projects (All, Pinned,
// Archived, with Pin in the row and Restore once archived) and the parent's threads (All, Active with its count, Waiting)
for (const lang of ["en", "fa"] as const) {
  test(`CON-165 list filters for chats, projects and threads (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const fa = lang === "fa", main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    const base = { cwd: "/work/arcane", named: true, first: "", last: "", created: 1, allowed: true, archived: false, project: "ArcaneBot", source: "console" };
    const sessions = [
      { ...base, id: main, title: "Working one", last_activity: 1764700000, busy: true, active: "console" },
      { ...base, id: "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Pinned one", last_activity: 1764600000, pinned: true },
      { ...base, id: "aaaaaaa2-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Idle one", last_activity: 1764500000 },
      { ...base, id: "aaaaaaa3-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Archived one", last_activity: 1764400000, archived: true }];
    let projects: any[] = [{ name: "ArcaneBot", folders: ["/work/arcane"] }, { name: "Dalan", folders: ["/work/dalan"], pinned: true },
      { name: "Old shop", folders: ["/work/shop"], archived: true }];
    const saved: any[] = [];
    await page.route("**/console/api/state", async route => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, projects, project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/settings", async route => {
      projects = route.request().postDataJSON().projects; saved.push(projects);
      await route.fulfill({ json: { projects } });
    });
    await page.route("**/console/api/sessions", route => route.fulfill({ json: sessions }));
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main, main_title: "Working one", threads: [
      { id: "t1", title: "Fix login", state: "working", sid: "thread-1" }, { id: "t2", title: "Answer me", state: "question", sid: "thread-2" },
      { id: "t3", title: "Docs", state: "done", sid: "thread-3" }] } }));
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [] } }));
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    const label = (en: string, f: string) => (fa ? f : en);

    // chats: All leaves the archived out; each filter keeps its own; the pick stays after a reload
    await page.goto("/console/#sessions");
    const seg = page.locator("#sess-filters > .segment");
    await expect(seg).toHaveText([label("All", "همه"), label("Active", "فعال"), label("Pinned", "سنجاق‌شده"), label("Archived", "بایگانی‌شده")]);
    await expect(seg.nth(0)).toHaveAttribute("aria-pressed", "true");
    const titles = () => page.locator("#sessions .sess .sess-title");
    await expect(titles()).toHaveCount(3);
    await seg.nth(1).click();
    await expect(titles()).toHaveText(["Working one"]);
    await seg.nth(2).click();
    await expect(titles()).toHaveText(["Pinned one"]);
    await seg.nth(3).click();
    await expect(titles()).toHaveText(["Archived one"]);
    await page.reload();
    await expect(page.locator("#sess-filters > .segment").nth(3)).toHaveAttribute("aria-pressed", "true");
    await expect(titles()).toHaveText(["Archived one"]);
    await page.locator("#sess-filters > .segment").nth(0).click();

    // projects: pinned first under its label; Archived shows only the archived one, with Restore in place of Pin
    await page.goto("/console/#projects");
    const pseg = page.locator("#project-filters > .segment");
    await expect(pseg).toHaveText([label("All", "همه"), label("Pinned", "سنجاق‌شده"), label("Archived", "بایگانی‌شده")]);
    const names = () => page.locator("#projects .project-row strong");
    await expect(names()).toHaveText(["Dalan", "ArcaneBot"]);
    await expect(page.locator("#projects > .list-label")).toHaveText([label("Pinned", "سنجاق‌شده"), label("All projects", "همهٔ پروژه‌ها")]);
    await page.locator('#projects .project-item:has([data-project="ArcaneBot"]) .project-act.pin').click();
    await expect.poll(() => saved.at(-1)?.find((p: any) => p.name === "ArcaneBot")?.pinned).toBe(true);
    await expect(names()).toHaveText(["ArcaneBot", "Dalan"]);
    await pseg.nth(1).click();
    await expect(names()).toHaveText(["ArcaneBot", "Dalan"]);
    await pseg.nth(2).click();
    await expect(names()).toHaveText(["Old shop"]);
    await expect(page.locator("#projects > .list-label")).toHaveText([label("Archived projects", "پروژه‌های بایگانی‌شده")]);
    await page.locator("#projects .project-item.arch .project-act").click();  // Restore
    await expect.poll(() => saved.at(-1)?.find((p: any) => p.name === "Old shop")?.archived).toBe(false);
    await expect(page.locator("#projects .empty")).toBeVisible();
    await pseg.nth(0).click();
    await expect(names()).toHaveText(["ArcaneBot", "Dalan", "Old shop"]);

    // threads: All, Active with its count (not done or cancelled), Waiting (on you)
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    const col = page.locator("#threads-col");
    const tseg = col.locator(".thread-filter > .segment");
    await expect(tseg).toHaveText([label("All", "همه"), label("Active 2", "فعال ۲"), label("Waiting", "منتظر")]);
    await expect(col.locator(".thread-card")).toHaveCount(3);
    await tseg.nth(1).click();
    await expect(col.locator(".thread-card")).toHaveCount(2);
    await tseg.nth(2).click();
    await expect(col.locator(".thread-card")).toHaveCount(1);
    await expect(col.locator(".thread-card")).toContainText("Answer me");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// CON-168: a project's own settings as the approved design: General, Memory, Folders and Usage in one dialog; Save sends the
// project's own values, a new name goes through rename, unsaved changes are asked about, and every size fits.
for (const lang of ["en", "fa"] as const) {
  test(`CON-168 project settings from the project's gear (${lang})`, async ({ page }) => {
    const posts: { path: string; body: any }[] = [];
    await page.route("**/console/api/settings", async route => {
      const body = route.request().postDataJSON(); posts.push({ path: "settings", body });
      await route.fulfill({ json: { projects: body.projects } });
    });
    await page.route("**/console/api/projects/rename", async route => { posts.push({ path: "rename", body: route.request().postDataJSON() }); await route.fulfill({ json: { ok: true } }); });
    await page.route("**/console/api/memory/add", async route => { posts.push({ path: "memory", body: route.request().postDataJSON() }); await route.fulfill({ json: { ok: true } }); });
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/console/#projects");
    await page.locator("#projects .project-item").first().hover();  // CON-176
    await page.locator("#projects .project-gear").first().click();
    const dlg = page.locator("dialog.ps-dialog");
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('[role="tab"]')).toHaveCount(5);  // CON-520: Plugins too
    await expect(dlg.locator('#ps-tab-general')).toHaveAttribute("aria-selected", "true");
    // General: instructions with a counter, auto-continue on by default
    await dlg.locator("#ps-instructions").fill("Write tests first.");
    await expect(dlg.locator(".ps-counter").first()).toContainText(lang === "en" ? "18 / 16,000" : "۱۸");
    await expect(dlg.locator("#ps-main_model, #ps-thread_model")).toHaveCount(0);  // CON-121: no model of the project
    await expect(dlg.locator("#ps-auto")).toBeChecked();
    await expect(dlg.locator(".ps-status")).toHaveText(lang === "en" ? "Unsaved changes" : "تغییرات ذخیره‌نشده");
    // closing with unsaved changes asks first; Keep editing stays
    await dlg.locator(".ps-close").click();
    await expect(dlg.locator(".ps-unsaved")).toBeVisible();
    await dlg.locator("#ps-keep").click();
    await expect(dlg.locator(".ps-unsaved")).toHaveCount(0);
    // Memory: the goal, this project's rules and every project's, a new rule for this project
    await dlg.locator("#ps-tab-memory").click();
    await dlg.locator("#ps-goal").fill("Ship the shop");
    await expect(dlg.locator(".ps-memory-file")).toHaveCount(2);
    await dlg.locator("#ps-note").fill("Keep the README short.");
    await dlg.locator(".ps-note-form button[type=submit]").click();
    await expect.poll(() => posts.find(p => p.path === "memory")?.body).toEqual({ text: "Keep the README short.", project: "ArcaneBot" });
    // Usage: the totals and one row per session or thread
    await dlg.locator("#ps-tab-usage").click();
    await expect(dlg.locator(".ps-usage-table tbody tr")).toHaveCount(3);
    await expect(dlg.locator(".ps-stat strong").first()).toHaveText(lang === "en" ? "184,250" : "۱۸۴٬۲۵۰");
    // the keyboard moves between the tabs
    await dlg.locator("#ps-tab-usage").focus();
    await page.keyboard.press("Home");
    await expect(dlg.locator("#ps-tab-general")).toBeFocused();
    // a new name and Save: rename first, then the project's own values
    await dlg.locator("#ps-name").fill("Shop");
    await dlg.locator(".ps-save").click();
    await expect.poll(() => posts.find(p => p.path === "rename")?.body).toEqual({ from: "ArcaneBot", to: "Shop" });
    await expect.poll(() => posts.find(p => p.path === "settings")?.body.projects[0]).toMatchObject({
      name: "Shop", folders: ["/work/arcane"], goal: "Ship the shop", instructions: "Write tests first.", auto_resume: true });
    await expect(dlg.locator(".ps-status")).toHaveText(lang === "en" ? "Changes saved." : "تغییرات ذخیره شد.");
    // every approved size: nothing scrolls sideways and the dialog stays on the screen
    for (const [w, hgt] of [[320, 740], [390, 844], [768, 1024], [1024, 768], [1920, 1080], [740, 360]] as const) {
      await page.setViewportSize({ width: w, height: hgt });
      const r = (await dlg.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w + 1); expect(r.y + r.height).toBeLessThanOrEqual(hgt + 1);
      expect(await dlg.locator(".ps-body").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  });
}

// CON-168: the usage is read from transcripts and may come late: it never draws the page again under the hands of who types.
test("CON-168 typing goes on while the project's usage comes, and the Usage tab shows it when it is there", async ({ page }) => {
  let send = () => {};
  await page.route("**/console/api/projects/usage?*", async route => { await new Promise<void>(done => { send = done; }); await route.fallback(); });
  const dlg = page.locator("dialog.ps-dialog");
  const open = async () => {
    await page.locator("#projects .project-item").first().hover();
    const asked = page.waitForRequest("**/console/api/projects/usage?*");
    await page.locator("#projects .project-gear").first().click();
    await asked;
  };
  await page.addInitScript(() => { localStorage.setItem("dalan.lang", "en"); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/console/#projects");
  await open();
  await dlg.locator("#ps-instructions").focus();
  await page.keyboard.type("Not ");
  send();
  await page.waitForFunction("!!ps.usage");
  await page.keyboard.type("lost");
  await expect(dlg.locator("#ps-instructions")).toHaveValue("Not lost");
  await dlg.locator(".ps-close").click();
  await dlg.locator(".ps-unsaved button").nth(1).click();  // Discard
  await expect(dlg).toHaveCount(0);
  await open();
  await dlg.locator("#ps-tab-usage").click();
  await expect(dlg.locator(".ps-usage-table")).toHaveCount(0);
  send();
  await expect(dlg.locator(".ps-usage-table tbody tr")).toHaveCount(3);
});

// CON-176: the Projects list as the approved design: a Pinned group over All projects, the threads line whole, and the gear
// (the project's settings) only on hover or focus where there is a mouse.
for (const lang of ["en", "fa"] as const) {
  test(`CON-176 projects are grouped Pinned over All projects and the row keeps its room (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/console/api/state", async route => {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, projects: [
        { name: "ArcaneBot", folders: ["/work/arcane"], pinned: true }, { name: "Website", folders: ["/work/web"] }] } });
    });
    await page.goto("/console/#projects");
    await expect(page.locator("#projects .list-label")).toHaveText(lang === "en" ? ["Pinned", "All projects"] : ["سنجاق‌شده", "همهٔ پروژه‌ها"]);
    const rows = page.locator("#projects .project-item");
    await expect(rows).toHaveCount(2);
    // the gear takes no room until the row is hovered; the threads line is not cut
    const gear = rows.nth(1).locator(".project-gear");
    expect((await gear.boundingBox())?.width ?? 0).toBeLessThan(4);
    await rows.nth(1).hover();
    await expect(gear).toBeVisible();
    await page.mouse.move(0, 0);
    const line = rows.nth(1).locator(".project-copy small");
    expect(await line.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  });
}

// CON-181: the Chat tab is for general chats, as the approved design: a project's main session (and its threads) is not
// listed there; New chat starts a chat in the console's own chats folder with no project to pick, "General chat" under its
// title, no project gear, and the design's words in the box.
for (const lang of ["en", "fa"] as const) {
  test(`CON-181 the Chat tab lists general chats and starts one with no project (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
    const main = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
    await page.route("**/console/api/state", async (route) => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, chats_dir: "/home/test/.local/share/dalan/console-chats", project_mains: { ArcaneBot: main } } });
    });
    await page.route("**/console/api/sessions", async (route) => {
      const all = await (await route.fetch()).json();
      await route.fulfill({ json: [...all.map((s: any) => ({ ...s, main: s.id === main })),
        { id: "99999999-bbbb-cccc-dddd-eeeeeeeeeeee", cwd: "/home/test/.local/share/dalan/console-chats", title: "Ideas for the weekend", named: true, first: "", last: "",
          created: 1, last_activity: 1764800000, allowed: true, archived: false, project: null, general: true }] });
    });
    const opened: string[] = [];
    page.on("request", (r) => { if (r.url().includes("/console/sse/chat")) opened.push(r.url()); });
    await page.goto("/console/");
    await expect(page.locator("#home-field .chip")).toHaveCount(0);  // no project to pick on the Chat tab's home
    await expect(page.locator("#input")).toHaveAttribute("placeholder", lang === "en" ? "Ask Console anything…" : "پیامت را بنویس…");
    await page.locator('.tabs [data-view="chat"]').click();
    const cards = page.locator("#sessions .sess");
    await expect(cards.filter({ hasText: "Ideas for the weekend" })).toHaveCount(1);
    await expect(cards.filter({ hasText: "Session one" })).toHaveCount(0);  // the project's main session lives in Projects
    await expect(page.locator('.tabs [data-view="chat"] span')).toHaveText(lang === "en" ? "Chat" : "گفت‌وگو");
    await page.locator("#view-sessions .list-foot #btn-new").click();  // CON-191: at the bottom of the column, over a line
    await expect(page.locator("#chat-project")).toHaveText(lang === "en" ? "General chat" : "گفت‌وگوی عمومی");
    await expect(page.locator("#btn-gear")).toBeHidden();
    await expect(page.locator("#input")).toHaveAttribute("placeholder", lang === "en" ? "Ask Console anything…" : "پیامت را بنویس…");
    await expect.poll(() => opened.length).toBeGreaterThan(0);
    const q = new URL(opened.at(-1)!).searchParams;
    expect(q.get("cwd")).toBe("/home/test/.local/share/dalan/console-chats");
    expect(q.get("project")).toBe("");
    // a project's main session has its own words in the box
    await openProject(page);
    // CON-220: it names the project, never "parent session"
    await expect(page.locator("#input")).toHaveAttribute("placeholder", lang === "en" ? "Message to \u2068ArcaneBot\u2069 project…" : "پیام به پروژه‌ی \u2068ArcaneBot\u2069…");
  });
}

// CON-188, CON-201: on an iPhone the bottom bar is docked: its background reaches the very bottom edge (under the home
// bar) and its buttons stay above the home bar, in portrait and landscape, both languages. The project is Chromium, so
// the test takes the iPhone's size, scale and touch, and sets --console-home-bar to the iPhone's inset (34px portrait,
// 21px landscape: env(safe-area-inset-bottom) on the real phone). Landscape is the dock at the start side (CON-159).
const { defaultBrowserType: _webkit, ...iphone } = devices["iPhone 15"];
const iphoneSizes = [
  { name: "portrait", size: devices["iPhone 15"].viewport, inset: 34 },
  { name: "landscape", size: { width: devices["iPhone 15"].viewport.height, height: devices["iPhone 15"].viewport.width }, inset: 21 },
];
test.describe("CON-201 on an iPhone", () => {
  test.use(iphone);
  for (const lang of ["en", "fa"] as const) {
    for (const o of iphoneSizes) {
      test(`CON-201 the bottom bar sticks to the bottom edge of an iPhone (${lang}, ${o.name})`, async ({ page }) => {
        await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); }, lang);
        await page.setViewportSize(o.size);
        await page.goto("/console/#projects");
        const nav = page.locator("nav.tabs");
        await expect(nav).toBeVisible();
        await page.evaluate((px) => document.documentElement.style.setProperty("--console-home-bar", px + "px"), o.inset);
        const m = await nav.evaluate((el) => {
          const r = el.getBoundingClientRect(), s = getComputedStyle(el), b = [...el.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
          return { bottom: r.bottom, left: r.left, right: r.right, h: innerHeight, w: innerWidth, radius: parseFloat(s.borderBottomLeftRadius),
            marginEnd: parseFloat(s.marginBlockEnd), buttonsEnd: Math.max(...b.map((x) => x.bottom)),
            onBg: getComputedStyle(el.querySelector("button.on")!).backgroundColor,
            mainEnd: document.querySelector("main")!.getBoundingClientRect().bottom, top: r.top };
        });
        expect(Math.abs(m.h - m.bottom)).toBeLessThanOrEqual(0.5);  // the bar's own background reaches the very bottom edge
        expect(m.marginEnd).toBe(0);
        expect(m.radius).toBe(0);
        expect(m.onBg).not.toBe("rgba(0, 0, 0, 0)");
        if (o.name === "portrait") {
          expect(m.left).toBeLessThanOrEqual(0.5);  // edge to edge
          expect(Math.abs(m.w - m.right)).toBeLessThanOrEqual(0.5);
          expect(m.buttonsEnd).toBeLessThanOrEqual(m.h - o.inset);  // the buttons stay above the home bar
          expect(m.mainEnd).toBeLessThanOrEqual(m.top + 1);  // the page above ends at the bar: it never covers the message box
          await page.evaluate("toast('Saved', 'ok')");
          const t = await page.locator(".toasts > *").first().boundingBox();
          expect(t!.y + t!.height).toBeLessThanOrEqual(m.top);  // a toast stays above the bar
        }
      });
    }
  }
});

// CON-201: the iPhone home-screen app. WebKit (black-translucent status bar, viewport-fit=cover) opens it with a layout
// viewport the status bar's height (59px) shorter than the 852px screen, and paints nothing under that viewport, so a
// layout sized from screen.height (PR 542) was cut off at the bottom. Chromium has neither bug, so the test makes both
// cases an iPhone home-screen app (navigator.standalone, a 393 by 852 screen): the short viewport (393 by 793) and the
// full one (393 by 852). In both #app and the bar end exactly at the viewport's bottom, never past it. The root is 100vh
// in an installed app, which makes iOS grow the short viewport to the screen; its colour is the bar's colour.
test.describe("CON-201 in the iPhone home-screen app", () => {
  test.use(iphone);
  for (const lang of ["en", "fa"] as const) {
    for (const h of [793, 852]) {
      test(`CON-201 the home-screen app's bar ends at the viewport's bottom, never past it (${lang}, ${h})`, async ({ page }) => {
        await page.addInitScript((l) => {
          localStorage.setItem("dalan.lang", l);
          Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
          Object.defineProperty(Screen.prototype, "width", { get: () => 393, configurable: true });
          Object.defineProperty(Screen.prototype, "height", { get: () => 852, configurable: true });
        }, lang);
        await page.setViewportSize({ width: 393, height: h });
        await page.goto("/console/#projects");
        const nav = page.locator("nav.tabs");
        await expect(nav).toBeVisible();
        await page.evaluate(() => document.documentElement.style.setProperty("--console-home-bar", "34px"));
        await expect.poll(() => nav.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(h, 0);
        const m = await nav.evaluate((el) => ({ app: document.querySelector("#app")!.getBoundingClientRect(), inline: (document.querySelector("#app") as HTMLElement).style.height,
          buttonsEnd: Math.max(...[...el.querySelectorAll("button")].map((x) => x.getBoundingClientRect().bottom)),
          root: [...document.styleSheets].flatMap((x) => { try { return [...x.cssRules]; } catch { return []; } })
            .filter((r): r is CSSMediaRule => r instanceof CSSMediaRule && r.conditionText.includes("display-mode: standalone"))
            .flatMap((r) => [...r.cssRules] as CSSStyleRule[]).some((r) => r.selectorText === "html, body" && r.style.height === "100vh") }));
        expect(m.app.top).toBe(0);
        expect(m.app.bottom).toBeCloseTo(h, 0);  // the viewport, never the screen: nothing is painted past it
        expect(m.inline).toBe("");  // no height from screen.height
        expect(m.buttonsEnd).toBeLessThanOrEqual(h - 34);  // the icons stay above the home indicator
        expect(m.root).toBe(true);  // the installed app's root is 100vh, so iOS grows the short viewport
      });
    }
  }
});

// CON-252: every console dialog stays inside the safe area on a phone: under the status bar (59px on an iPhone 15, plus
// 16px in the home-screen app: the blur iOS draws under it), above the home bar and the console's bottom bar. Chromium
// has no notch, so the test sets --safe-top (75px) and --console-home-bar (34px), opens the real project settings, and
// shows each kind of dialog with tall content.
test.describe("CON-252 dialogs inside the safe area", () => {
  test.use(iphone);
  for (const lang of ["en", "fa"] as const) {
    test(`CON-252 a phone's dialogs start under the status bar and end above the bottom bar (${lang})`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
      await page.goto("/console/#projects");
      const nav = page.locator("nav.tabs");
      await expect(nav).toBeVisible();
      await page.evaluate(() => { const r = document.documentElement.style; r.setProperty("--safe-top", "75px"); r.setProperty("--console-home-bar", "34px"); });
      const inside = async (sel: string) => {
        const m = await page.locator(sel).evaluate((el) => ({ d: el.getBoundingClientRect(), nav: document.querySelector("nav.tabs")!.getBoundingClientRect(), h: innerHeight }));
        expect(m.d.top, `${sel} top`).toBeGreaterThanOrEqual(75 + 12 - 1);
        expect(m.d.bottom, `${sel} bottom`).toBeLessThanOrEqual(m.nav.top - 12 + 1);
        expect(m.nav.bottom).toBeCloseTo(m.h, 0);
      };
      await page.locator(".project-item .project-gear").first().click();
      await expect(page.locator("dialog.ps-dialog")).toBeVisible();
      await inside("dialog.ps-dialog");
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog.ps-dialog")).toHaveCount(0);
      for (const kind of ["modal", "modal ask-sheet", "modal np-dialog", "modal threads-sheet"]) {
        await page.evaluate((k) => {
          const d = document.createElement("dialog"); d.className = k + " probe"; d.innerHTML = "<p style='block-size:3000px'>x</p>";
          document.body.append(d); d.showModal();
        }, kind);
        await inside("dialog.probe");
        await page.evaluate(() => document.querySelector("dialog.probe")!.remove());
      }
    });
  }
});

// CON-201: on Android (no home bar, no standalone flag) the bar's buttons sit in the middle of the bar, with equal room
// above and below and no margin around the bar.
for (const lang of ["en", "fa"] as const) {
  test(`CON-201 on Android the bar's buttons are centred top to bottom (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/console/#projects");
    const nav = page.locator("nav.tabs");
    await expect(nav).toBeVisible();
    const m = await nav.evaluate((el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el), b = [...el.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
      return { bottom: r.bottom, h: innerHeight, mid: r.top + parseFloat(s.borderTopWidth) + (r.height - parseFloat(s.borderTopWidth)) / 2,
        mids: b.map((x) => x.top + x.height / 2), margins: [s.marginTop, s.marginBottom, s.marginLeft, s.marginRight].map(parseFloat) };
    });
    expect(Math.abs(m.h - m.bottom)).toBeLessThanOrEqual(0.5);
    expect(m.margins).toEqual([0, 0, 0, 0]);
    for (const c of m.mids) expect(Math.abs(c - m.mid)).toBeLessThanOrEqual(1);
  });
}

for (const lang of ["en", "fa"] as const) {
  test(`CON-190 New project is a dialog that makes the project and opens its main session; a computer opens the picked project (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    let projects: any[] = [{ name: "ArcaneBot", folders: ["/work/arcane"], goal: "Bots for the shop" }];
    const saved: any[] = [];
    await page.route("**/console/api/state", async route => {
      const st = await (await route.fetch()).json();
      await route.fulfill({ json: { ...st, projects } });
    });
    await page.route("**/console/api/settings", async route => {
      const body = route.request().postDataJSON(); saved.push(body); projects = body.projects;
      await route.fulfill({ json: { projects } });
    });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#projects");
    // the computer shows the picked project's main session beside the list, never a general chat
    await expect.poll(() => page.evaluate("S.project")).toBe("ArcaneBot");
    await expect(page.locator('#projects .project-row[data-project="ArcaneBot"]')).toHaveAttribute("aria-current", "true");
    await expect(page.locator('#projects .project-row small')).toHaveText("Bots for the shop");  // no thread: the goal
    await expect(page.locator("#view-projects .search-wrap > .icon")).toBeVisible();  // the magnifier
    // New project sits under the list and opens the dialog
    await page.locator("#view-projects .list-foot #btn-new-project").click();
    const dlg = page.locator("dialog.np-dialog");
    await expect(dlg.locator("#np-name")).toBeFocused();
    await expect(dlg.locator(".np-empty")).toBeVisible();  // no folder yet: the dashed box
    await dlg.locator("#np-name").fill("Shop");
    await dlg.locator("button.primary").click();
    await expect(dlg.locator(".np-error")).toHaveText(lang === "fa" ? "دست‌کم یک پوشه اضافه کنید." : "Add at least one folder.");
    await dlg.locator(".ps-source-actions .button").click();  // CON-489: the folder picker
    await page.locator("dialog.folder-dialog .fp-type").click();
    await dlg.locator(".np-path").fill("/work/shop");
    await dlg.locator("summary").click();
    await dlg.locator('.ps-icon-choice[aria-label="monitor"]').click();
    await dlg.locator(".ps-color-choice.pc-green").click();
    await dlg.locator("#np-goal").fill("A small shop");
    await dlg.locator("button.primary").click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0].projects[1]).toMatchObject({ name: "Shop", folders: ["/work/shop"], icon: "monitor", color: "green", goal: "A small shop" });
    await expect(dlg).toHaveCount(0);
    await expect.poll(() => page.evaluate("S.project")).toBe("Shop");
    // a second one with the same name is refused in the dialog
    await page.locator("#btn-new-project").click();
    await dlg.locator("#np-name").fill("shop");
    await dlg.locator("button.primary").click();
    await expect(dlg.locator(".np-error")).not.toBeEmpty();
    expect(saved.length).toBe(1);
  });
}

// CON-221: as the approved prototype, Copy is only on a code block (inside its head); an answer has no Copy under it, and the
// compact line is plain text with the prototype's line database icon, never a button. At 390 and 320, both languages and themes.
for (const [lang, theme, width] of [["en", "light", 390], ["fa", "dark", 320], ["fa", "light", 390], ["en", "dark", 320]] as const) {
  test(`CON-221 copy only on code, none under an answer or by the compact line (${lang}, ${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
    await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "show me", at: 1765000000 },
      { kind: "assistant", text: "Plain answer with no code.", at: 1765000010 },
      { kind: "assistant", text: "Run:\n\n```bash\nnpm test\n```", at: 1765000020 },
      { kind: "compact", trigger: "manual", pre: 167000, post: 10000, at: 1765000030 }] } }));
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    await expect(page.locator("#messages .msg.assistant")).toHaveCount(2);
    const copies = page.locator("#messages .copy-btn");
    await expect(copies).toHaveCount(1);  // only the code block's
    expect(await copies.evaluate((b) => !!b.closest(".codebox")?.querySelector("pre"))).toBe(true);  // inside the code area
    await expect(page.locator("#messages .msg-acts")).toHaveCount(0);
    const line = page.locator("#messages .note.compact");
    await expect(line).toContainText(lang === "en" ? "Chat compacted" : "چت خلاصه شد");
    await expect(line.locator("button")).toHaveCount(0);
    await expect(line.locator("svg.icon-database")).toHaveCount(1);
    expect(await line.textContent()).not.toContain("🗜");
    // nothing between the last answer and the compact line is a button
    expect(await page.evaluate(() => [...document.querySelectorAll("#messages > *")].filter((e) => e.matches("button, .icon-btn")).length)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

// CON-222, CON-223: a pull request badge belongs to the thread that made it; the header's badges never overlap
const prFixture = (n: number, state = "pending") => ({ n, state, repo: "o/r", title: "Change " + n, url: `https://github.com/o/r/pull/${n}`, failed: [] });
for (const lang of ["en", "fa"] as const) {
  for (const width of [320, 390, 1280]) {
    test(`CON-223 the header's PR badges never overlap the title or the buttons (${lang}, ${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openNewSession(page, lang, "light");
      await page.evaluate((prs) => { eval("S.threads = []"); eval("S.prs = " + JSON.stringify(prs)); eval("chatBar()"); }, [507, 511, 512, 513, 514].map(n => prFixture(n)));
      await expect(page.locator("#chat-prs .pr-badge")).toHaveCount(5);
      const bad = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const seen = (e: Element) => { const r = box(e); return r.width > 0 && r.height > 0; };
        const badges = [...document.querySelectorAll("#chat-prs .pr-badge")];
        const others = [...document.querySelectorAll(".chat-title, .chat-state, .chat-project, .chat-actions > *, #btn-list, #chat-mark")].filter(seen);
        const out: string[] = [];
        for (const b of badges) {
          const r = box(b);
          if (r.left < 0 || r.right > innerWidth) out.push("a badge leaves the screen: " + b.textContent);
          for (const o of others) if (hit(r, box(o))) out.push(`${b.textContent} overlaps ${o.className || o.id || o.tagName}`);
        }
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push("the page scrolls sideways");
        return out;
      });
      expect(bad).toEqual([]);
    });
  }

  test(`CON-222 CON-258 a main chat with threads shows no PR badge; the thread card and the line above the thread's box do (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const threads = [{ id: "t1", title: "Fix login", state: "working", sid: "s1", tasks: [{ id: "k1", state: "running" }], prs: [prFixture(507), prFixture(511, "success")] },
      { id: "t2", title: "Docs", state: "done", sid: "s2", prs: [] }];
    await page.route("**/console/api/threads*", route => route.fulfill({ json: { main: "fixture", main_title: "Main", threads } }));
    await openNewSession(page, lang, "light");
    await page.evaluate("S.prs = [{ n: 99, state: 'success', repo: 'o/r', title: 'x', url: 'https://github.com/o/r/pull/99', failed: [] }]; S.sid = 'fixture'; loadThreads()");
    await expect(page.locator("#task-strip .task-chip")).toBeVisible();
    await expect(page.locator("#chat-prs .pr-badge")).toHaveCount(0);
    await page.locator("#task-strip .task-chip").click();
    const card = page.locator('#threads-pop .thread-card[data-thread="t1"]');
    await expect(card.locator(".pr-badge")).toHaveText(["PR507", "PR511"]);
    await expect(page.locator('#threads-pop .thread-card[data-thread="t2"] .pr-badge')).toHaveCount(0);
    // the thread's own header
    await page.evaluate("S.mainSid = 'fixture'; S.sid = 's1'; S.prs = [{ n: 507, state: 'pending', repo: 'o/r', title: 'x', url: 'https://github.com/o/r/pull/507', failed: [] }]; chatBar()");
    // CON-258: never in the thread's header; on the line above its box
    await expect(page.locator("#chat-prs .pr-badge")).toHaveCount(0);
    await expect(page.locator("#task-strip .task-prs a.pr-badge")).toHaveText("PR507");
  });
}

// CON-309: long thread titles never widen the summary block: it, its fold and every line stay inside the screen.
for (const lang of ["en", "fa"] as const) for (const width of [320, 390]) {
  test(`CON-309 the chat summary stays inside the screen (${lang}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openNewSession(page, lang, "light");
    const long = (i: number) => i % 2 ? `PR ${500 + i}: rebase و merge کردن شاخه‌ی بلند با عنوانی خیلی خیلی طولانی که از صفحه بیرون می‌زند ${i}`
      : `Fix the bottom padding of the very long main menu bar on a small phone screen ${i}`;
    const threads = Array.from({ length: 40 }, (_, i) => `onEvent({ t: 'thread', id: 'w${i}', title: ${JSON.stringify(long(i))}, state: '${i === 39 ? "working" : i === 3 ? "stopped" : "done"}', sid: 'y${i}', prs: [{ n: ${500 + i}, state: 'merged' }], created: ${i + 1} })`);
    await page.evaluate(`S.sid = 'sum-w'; ${threads.join(";")};
      onEvent({ t: 'clear', state: 'done', summary: { kind: 'summary', at: Date.now() / 1000, open: ['${long(1)}'], decisions: [], questions: [] } })`);
    const block = page.locator("#messages > .chat-summary");
    await expect(block).toBeVisible();
    await block.locator(".sum-fold > summary").click();
    await expect(block.locator(".sum-fold .sum-thread").first()).toBeVisible();
    const bad = await page.evaluate(() => {
      const out: string[] = [], vw = document.documentElement.clientWidth;
      if (document.scrollingElement!.scrollWidth > vw + 1) out.push("page scrolls sideways");
      const box = document.querySelector(".chat-summary")!.getBoundingClientRect();
      if (box.left < -1 || box.right > vw + 1) out.push(`block ${box.left}..${box.right} of ${vw}`);
      document.querySelectorAll<HTMLElement>(".chat-summary .sum-thread").forEach((b, i) => {
        const r = b.getBoundingClientRect();
        if (r.left < box.left - 1 || r.right > box.right + 1) out.push(`line ${i} ${r.left}..${r.right}`);
        for (const sel of [".sum-icon", ".sum-end"]) {
          const p = b.querySelector(sel)!.getBoundingClientRect();
          if (p.width < 1 || p.left < r.left - 1 || p.right > r.right + 1) out.push(`line ${i} ${sel} hidden`);
        }
        const n = b.querySelector<HTMLElement>(".sum-name")!;
        if (n.scrollWidth <= n.clientWidth) out.push(`line ${i} title not cut`);
      });
      return out;
    });
    expect(bad).toEqual([]);
  });
}

// Rule: CON-315
for (const lang of ["en", "fa"] as const) for (const theme of ["light", "dark"] as const) {
  test(`CON-315 confirm a Codex summary from the button or command (${lang}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await openNewSession(page, lang, theme);
    await expect.poll(() => page.evaluate("S.busy")).toBe(false);
    const sent: string[] = [];
    await page.route("**/console/api/stream", async route => {
      const msgs = JSON.parse(route.request().postData() || "{}").msgs || [];
      sent.push(...msgs.map((m: { t: string }) => m.t));
      await route.fulfill({ json: {} });
    });
    await page.evaluate(`S.st.models = { ...S.st.models, codex_installed: true, engines_off: [], codex: ["default", "gpt-6.3-astra"] };
      onEvent({ t: 'state', engine: 'codex', model: 'gpt-6.3-astra', effort: 'default', sid: 'codex-315', busy: false, cwd: S.cwd })`);
    const btn = page.locator("#btn-clear");
    await expect(page.locator("#btn-ctx")).toBeHidden();
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-label", lang === "fa" ? "خلاصه و پاک‌سازی" : "Summarize and clear");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const command of [false, true]) {
      const request = async () => {
        if (!command) return btn.click();
        await page.locator("#input").fill("/compact");
        await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
      };
      const dialog = page.locator("dialog[open]");
      await request();
      await dialog.locator("button:not(.danger)").click();
      expect(sent).toEqual([]);
      await request();
      await dialog.locator(".danger").click();
      await expect.poll(() => sent.slice()).toEqual(["clear"]);
      await expect(btn).toHaveAttribute("aria-busy", "true");
      await page.evaluate("onEvent({ t: 'clear', state: 'done', summary: { open: ['Next'], decisions: [], questions: [] } })");
      await expect(page.locator("#messages .chat-summary")).toContainText("Next");
      await expect(page.locator("#input")).toHaveValue("");
      sent.length = 0;
    }
  });
}

// CON-417: a small button is easy to hit by hand, so the question says what happens and what it costs; nothing is
// sent until the red button is pressed.
for (const lang of ["en", "fa"] as const) {
  test(`CON-417 the summary question says its cost and cancels safely (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewSession(page, lang, "light");
    await expect.poll(() => page.evaluate("S.busy")).toBe(false);
    const sent: string[] = [];
    await page.route("**/console/api/stream", async route => {
      sent.push(route.request().postData() ?? "");
      await route.fulfill({ json: {} });
    });
    await page.evaluate(`S.sid = 'sum-417'; onEvent({ t: 'ctx', used: 50000, max: 200000 })`);
    const btn = page.locator("#btn-clear"), dialog = page.locator("dialog[open]");
    const words = lang === "fa"
      ? ["با یک خلاصه جایگزین", "برنمی‌گردند", "سقف مصرف", "۵۰k"]
      : ["replaced by a summary", "cannot be brought back", "usage limit", "50k"];
    for (const close of ["Enter", "Escape", "click"] as const) {
      await btn.click();
      for (const w of words) await expect(dialog).toContainText(w);
      const cancel = dialog.locator("button:not(.danger)");
      await expect(cancel).toBeFocused();
      await expect(dialog.locator("button.danger")).toHaveText(lang === "fa" ? "خلاصه و پاک‌سازی" : "Summarize and clear");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (close === "click") await cancel.click(); else await page.keyboard.press(close);
      await expect(dialog).toHaveCount(0);
    }
    expect(sent.some(p => p.includes('"t":"clear"'))).toBe(false);
    // typed /compact in a Claude chat asks too: Cancel sends nothing and keeps the text
    await page.locator("#input").fill("/compact");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    for (const w of words) await expect(dialog).toContainText(w);
    await dialog.locator("button:not(.danger)").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#input")).toHaveValue("/compact");
    expect(sent.some(p => p.includes("/compact"))).toBe(false);
    await page.locator("#input").fill("");
    // no size known: it says so, never a number
    await page.evaluate(`S.ctx = null`);
    await btn.click();
    await expect(dialog).toContainText(lang === "fa" ? "معلوم نیست" : "is unknown");
    await expect(dialog).not.toContainText(lang === "fa" ? "۵۰k" : "50k");
  });
}

// CON-272..CON-274: Summarize and clear: it asks first, the button is busy, a message sent meanwhile waits in the box,
// then the chat shows only the summary block: the console's thread lines (state, PR and version) and Claude's lists.
for (const lang of ["en", "fa"] as const) for (const width of [390, 1280]) {
  test(`CON-272 CON-273 CON-274 summarize and clear a chat (${lang}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const sent: string[] = [];
    let hold = false;
    await page.route("**/console/api/stream", async route => {
      const body = route.request().postData() ?? "";
      sent.push(body);
      if (hold && body.includes('"send"')) await route.fulfill({ json: {} }); else await route.fallback();
    });
    await openNewSession(page, lang, "light");
    await page.evaluate(`S.sid = 'sum-1'; onEvent({ t: 'ctx', used: 50000, max: 200000 }); onEvent({ t: 'user', text: 'old question' });
      onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'done', sid: 'x1', prs: [{ n: 547, state: 'merged' }], summary: 'Merged and released v2.134.0.', created: 1 });
      onEvent({ t: 'thread', id: 't2', title: 'New page', state: 'working', sid: 'x2', created: 2 })`);
    const btn = page.locator("#btn-clear"), ctx = page.locator("#btn-ctx");
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-label", lang === "fa" ? "خلاصه و پاک‌سازی" : "Summarize and clear");
    const a = (await ctx.boundingBox())!, b = (await btn.boundingBox())!;
    expect(Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1).toBe(true);  // the ring's size
    expect(Math.abs((a.y + a.height / 2) - (b.y + b.height / 2))).toBeLessThanOrEqual(1);  // its centre line
    expect(Math.abs(lang === "fa" ? a.x - (b.x + b.width) : b.x - (a.x + a.width))).toBeLessThan(16);  // right beside it, mirrored in Persian
    // it asks first; Cancel sends nothing
    await btn.click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toContainText(lang === "fa" ? "با یک خلاصه جایگزین" : "replaced by a summary");
    await dialog.locator("button:not(.danger)").click();
    expect(sent.some(p => p.includes('"t":"clear"'))).toBe(false);
    await expect(page.locator("#messages .msg")).not.toHaveCount(0);
    // confirmed: busy at once, then the console's muted line
    await btn.click();
    await page.locator("dialog[open] .danger").click();
    await expect.poll(() => sent.some(p => p.includes('"t":"clear"'))).toBe(true);
    await expect(btn).toHaveClass(/waiting/);
    await expect(btn).toHaveAttribute("aria-busy", "true");
    await page.evaluate("onEvent({ t: 'clear', state: 'start' })");
    await expect(page.locator("#messages .note.clearing")).toHaveText(lang === "fa" ? "در حال خلاصه کردن گفت‌وگو…" : "Summarizing the chat…");
    // CON-273: a message sent meanwhile: the console keeps it and the box is free
    hold = true;
    await page.locator("#input").fill("next step");
    await page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect.poll(() => sent.some(p => p.includes("next step"))).toBe(true);
    const id = JSON.parse(sent.find(p => p.includes("next step"))!).msgs.find((m: any) => m.t === "send").id;
    await page.evaluate(`onEvent({ t: 'ack', id: '${id}', ok: true, queued: true })`);
    await expect(page.locator("#input")).toHaveValue("");
    await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
    // done: only the summary block, on top
    await page.evaluate(`onEvent({ t: 'clear', state: 'done', summary: { kind: 'summary', at: Date.now() / 1000, open: ['Finish the login page'], decisions: [], questions: ['Which colour?'] } })`);
    await expect(page.locator("#messages > *")).toHaveCount(1);
    const block = page.locator("#messages > .chat-summary");
    await expect(block).toBeVisible();
    await expect(btn).not.toHaveClass(/waiting/);
    const lines = block.locator(".sum-thread");
    await expect(lines).toHaveCount(2);
    await expect(lines.first()).toContainText("Fix login");
    await expect(lines.first().locator(".sum-meta")).toHaveText(lang === "fa" ? "PR ۵۴۷ · v۲.۱۳۴.۰" : "PR 547 · v2.134.0");
    await expect(lines.first().locator(".sum-state")).toHaveText(lang === "fa" ? "انجام شد" : "done");
    await expect(lines.nth(1).locator(".sum-state")).toHaveText(lang === "fa" ? "در حال کار" : "working");
    await expect(lines.first()).toHaveAttribute("data-thread", "t1");  // a press opens that thread
    await expect(block.locator(".sum-list")).toHaveCount(2);  // an empty list is left out
    await expect(block.locator(".sum-list li").first()).toHaveText("Finish the login page");
    // the waiting message goes
    await page.evaluate("onEvent({ t: 'user', text: 'next step' })");
    await expect(page.locator("#messages .msg.user")).toHaveCount(1);
    await expect(page.locator("#messages > *").first()).toHaveClass(/chat-summary/);
    // over 30 lines: the old done threads fold
    await page.evaluate(`for (let i = 0; i < 38; i++) onEvent({ t: 'thread', id: 'f' + i, title: 'Old thread ' + i, state: 'done', sid: 'y' + i, created: 10 + i })`);
    await expect(block.locator("details.sum-fold")).not.toHaveAttribute("open", /.*/);
    expect(await block.locator(".sum-thread:visible").count()).toBeLessThanOrEqual(30);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}
