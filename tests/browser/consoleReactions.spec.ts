// Rules: CON-285, CON-286
// m288: emoji reactions. The owner reacts to an answer from the smiley in its toolbar (one row of quick picks); the chip
// under the answer takes it back. Claude's reaction comes with its answer and shows under the owner's last message; its
// marker never shows. Both languages, a computer and a narrow window.
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, projects, sessions } from "./session-fixture";

async function openChat(page: Page, lang: string, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", "light"); }, lang);
  await page.route("**/console/api/state", async (route) => { const st = await (await route.fetch()).json(); st.projects = projects; await route.fulfill({ json: st }); });
  await page.route("**/console/api/sessions", (route) => route.fulfill({ json: sessions(lang as "en" | "fa") }));
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
}

for (const lang of ["en", "fa"] as const) for (const width of [390, 1280]) {
  test(`CON-285 CON-286 reactions on messages (${lang}, ${width})`, async ({ page }) => {
    await openChat(page, lang, width);
    const sent: unknown[] = [];
    page.on("request", (r) => { if (r.url().endsWith("/console/api/stream")) sent.push(...(JSON.parse(r.postData() || "{}").msgs ?? [])); });
    await page.evaluate(`onEvent({ t: 'user', text: 'Please check the tests', at: ${FIXED_NOW} });
      onEvent({ t: 'delta', text: 'They pass. [[console:react 🎉]]' })`);
    await expect(page.locator("#messages .msg.assistant")).toHaveText("They pass.");  // the marker never shows, also while it streams
    await page.evaluate(`onEvent({ t: 'assistant', text: 'They pass.', react: '🎉', at: ${FIXED_NOW + 5} })`);
    // CON-286: Claude's chip under the owner's message, not a button
    const user = page.locator("#messages .msg.user").first();
    await expect(user.locator(".reactions .react-chip.ai")).toHaveText("🎉");
    await expect(user.locator(".reactions button")).toHaveCount(0);
    // the owner's message has no smiley; an answer has it first
    await user.hover();
    await expect(page.locator(".msg-tools .msg-react")).toHaveCount(0);
    const answer = page.locator("#messages .msg.assistant").first();
    await answer.hover();
    const smiley = answer.locator(".msg-tools button").first();
    await expect(smiley).toHaveClass(/msg-react/);
    await smiley.click();
    const row = page.locator(".msg-menu.react-row:not(.gallery-menu)");
    await expect(row).toBeVisible();
    await expect(row.locator(".react-pick")).toHaveText(["👍", "❤️", "🎉", "👀", "🚀", "🙏"]);
    const r = (await row.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(width);
    const tops = await row.locator(".react-pick").evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);  // one row
    await row.locator(".react-pick").first().click();
    await expect(row).toBeHidden();
    const chip = answer.locator(".reactions button.react-chip.mine");
    await expect(chip).toHaveText("👍");
    await expect(answer).toContainText("They pass.");
    await expect.poll(() => sent).toContainEqual(expect.objectContaining({ t: "react", emoji: "👍", on: true }));
    // Copy message never takes the chip
    expect(await page.evaluate(() => plainText(document.querySelector("#messages .msg.assistant")!))).toBe("They pass.");
    // a click on the chip takes it back
    await chip.click();
    await expect(answer.locator(".reactions")).toHaveCount(0);
    await expect.poll(() => sent).toContainEqual(expect.objectContaining({ t: "react", emoji: "👍", on: false }));
  });
}

test("CON-285 the owner's reactions come back with the history", async ({ page }) => {
  await page.route("**/console/api/history**", async (route) => {
    const text = "Done, the build is green.";
    let n = 0; for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0;
    await route.fulfill({ json: { session: {}, items: [
      { kind: "user", text: "Build it", at: FIXED_NOW },
      { kind: "assistant", text: text + " [[console:react 🚀]]", at: FIXED_NOW + 5 }],
      reactions: { ["a-" + (n >>> 0).toString(36)]: ["❤️"] } } });
  });
  await openChat(page, "en", 1280);
  await page.evaluate("openSession({ id: 'react-1', cwd: '/work/arcane', project: 'ArcaneBot', title: 'Build' })");
  await expect(page.locator("#messages .msg.assistant")).toHaveText(/Done, the build is green\./);
  await expect(page.locator("#messages .msg.assistant .react-chip.mine")).toHaveText("❤️");
  await expect(page.locator("#messages .msg.user .react-chip.ai")).toHaveText("🚀");
  await expect(page.locator("#messages")).not.toContainText("console:react");
});
