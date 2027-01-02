// Rules: CON-276, CON-277, CON-285, CON-288
// m284: a message's actions with a mouse (hover toolbar, right-click menu: Reply, Copy, Copy as Markdown, Delete); a touch
// screen keeps its pull to reply and shows neither. Delete: a held message leaves the queue, a read one is only hidden here.
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, projects, sessions } from "./session-fixture";

async function openChat(page: Page, lang: string, width = 1280) {
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", "light"); }, lang);
  await page.route("**/console/api/state", async (route) => { const st = await (await route.fetch()).json(); st.projects = projects; await route.fulfill({ json: st }); });
  await page.route("**/console/api/sessions", (route) => route.fulfill({ json: sessions(lang as "en" | "fa") }));
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
  await page.evaluate(`onEvent({ t: 'user', text: 'Please check the tests', at: ${FIXED_NOW} });
    onEvent({ t: 'assistant', text: 'The **tests** pass.', at: ${FIXED_NOW + 5} });
    onEvent({ t: 'user', text: 'Then release it', qid: 'q1', queued: true, at: ${FIXED_NOW + 9} })`);
  await expect(page.locator("#messages .msg.held")).toHaveCount(1);
}

for (const lang of ["en", "fa"] as const) {
  test.describe(`CON-276 message actions with a mouse (${lang})`, () => {
    test.use({ permissions: ["clipboard-read", "clipboard-write"] });

    test(`hover shows the toolbar; copy, copy as Markdown and reply work`, async ({ page }) => {
      await openChat(page, lang);
      const answer = page.locator("#messages .msg.assistant").first();
      await expect(page.locator(".msg-tools")).toHaveCount(0);
      await answer.hover();
      const tools = answer.locator(".msg-tools");
      await expect(tools).toBeVisible();
      await expect(tools.locator("button")).toHaveCount(4);  // CON-285: the smiley first on an answer
      await tools.locator("button").nth(2).click();  // Copy message: the words as read
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("The tests pass.");
      await answer.click({ button: "right" });
      const menu = page.locator(".msg-menu:not(.gallery-menu)");
      await expect(menu).toBeVisible();
      await expect(menu.locator('[role="menuitem"]')).toHaveCount(4);
      await expect(menu.locator('[role="separator"]')).toHaveCount(1);
      await expect(menu.locator('[role="menuitem"]').last()).toHaveClass(/danger/);
      await menu.locator('[role="menuitem"]').nth(2).click();  // Copy as Markdown: the text as written
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("The **tests** pass.");
      await expect(menu).toBeHidden();
      // the menu opens inside the screen
      const user = page.locator("#messages .msg.user").first();
      await user.click({ button: "right" });
      await expect(menu).toBeVisible();
      const m = (await menu.boundingBox())!;
      expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x + m.width).toBeLessThanOrEqual(1280);
      await menu.locator('[role="menuitem"]').first().click();  // Reply: the same quote as a pull on a phone
      await expect(page.locator("#reply-bar")).toBeVisible();
      await expect(page.locator("#reply-bar .reply-quote")).toContainText("Please check the tests");
      await page.keyboard.press("Escape");
    });

    test(`delete: a held message leaves the queue, a read one is only hidden here`, async ({ page }) => {
      await openChat(page, lang);
      const sent: unknown[] = [];
      page.on("request", (r) => { if (r.url().endsWith("/console/api/stream")) sent.push(...(JSON.parse(r.postData() || "{}").msgs ?? [])); });
      await page.locator("#messages .msg.held").click({ button: "right" });
      await page.locator('.msg-menu:not(.gallery-menu) [role="menuitem"]').last().click();
      const ask = page.locator("dialog.modal");
      await expect(ask).toBeVisible();
      await ask.locator("button.danger").click();
      await expect(page.locator("#messages .msg.held")).toHaveCount(0);  // the console's answer took it out
      expect(sent).toContainEqual({ t: "unqueue", id: "q1" });
      // a read message: the dialog says it stays in the session's history; Cancel keeps it
      const answer = page.locator("#messages .msg.assistant").first();
      await answer.click({ button: "right" });
      await page.locator('.msg-menu:not(.gallery-menu) [role="menuitem"]').last().click();
      await expect(ask).toContainText(lang === "fa" ? "تاریخچه" : "history");
      await ask.locator("button:not(.danger)").click();
      await expect(page.locator("#messages .msg.assistant")).toHaveCount(1);
      await answer.click({ button: "right" });
      await page.locator('.msg-menu:not(.gallery-menu) [role="menuitem"]').last().click();
      await ask.locator("button.danger").click();
      await expect(page.locator("#messages .msg.assistant")).toHaveCount(0);
      expect(sent.filter((x) => (x as { t: string }).t === "unqueue")).toHaveLength(1);  // nothing sent for a read message
    });
  });

  test(`CON-288 the toolbar sits above a message, under the first one, and stays while the mouse moves onto it (${lang})`, async ({ page }) => {
    await openChat(page, lang);
    const where = () => page.evaluate(() => {
      const t = document.querySelector(".msg-tools")!.getBoundingClientRect(), m = document.querySelector(".msg.has-tools")!.getBoundingClientRect();
      const box = document.querySelector("#messages")!.getBoundingClientRect(), room = m.top - box.top >= t.height;
      return { above: t.bottom <= m.top + 1, below: t.top >= m.bottom - 1, room, inList: t.top >= box.top - 1 && t.bottom <= box.bottom + 1 };
    });
    const answer = page.locator("#messages .msg.assistant").first();
    await answer.hover();
    expect(await where()).toEqual({ above: true, below: false, room: true, inList: true });
    const tools = answer.locator(".msg-tools");
    await tools.locator("button").last().hover();  // up from the words onto the toolbar: it stays
    await expect(tools).toBeVisible();
    // the first message at the very top of the list: no room above it, so under it
    await page.addStyleTag({ content: "#messages { padding-block-start: 0 } #messages > :not(.msg) { display: none }" });
    await page.mouse.move(0, 0);
    await page.locator("#messages .msg.user").first().hover();
    await expect(page.locator(".msg-tools")).toBeVisible();
    expect(await where()).toEqual({ above: false, below: true, room: false, inList: true });
  });

  test.describe(`CON-276 a touch screen keeps its own gestures (${lang}, 390px)`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
    test(`no toolbar or menu on a phone`, async ({ page }) => {
      await openChat(page, lang, 390);
      const answer = page.locator("#messages .msg.assistant").first();
      await answer.tap();
      await answer.dispatchEvent("pointerover", { pointerType: "touch", bubbles: true });
      await answer.dispatchEvent("contextmenu", { bubbles: true, cancelable: true });
      await expect(page.locator(".msg-tools")).toHaveCount(0);
      await expect(page.locator(".msg-menu:not(.gallery-menu)")).toBeHidden();
      expect(await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)).toBe(false);
    });
  });
}
