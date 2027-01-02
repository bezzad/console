// Rule: CON-617
// c33: the owner's messages that wait while Codex answers: at the bottom of the chat, in order, each with why it waits.
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, projects, sessions } from "./session-fixture";

const WORDS = {
  en: { answer: "Queued · sends after this answer", limit: "Queued · sends when the account has room" },
  fa: { answer: "در صف · پس از این پاسخ ارسال می‌شود", limit: "در صف · وقتی حساب جا داشته باشد فرستاده می‌شود" },
};
const PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="260"><rect width="200" height="260" fill="#d9b36a"/></svg>');

/** The events of the console, as they come on the chat's stream. */
const events = (page: Page, list: Record<string, unknown>[]) => page.evaluate(`for (const ev of ${JSON.stringify(list)}) onEvent(ev)`);
/** The chat's rows from top to bottom, by the words the test gave them. */
const order = (page: Page, words: string[]) => page.evaluate((all) => [...document.querySelectorAll("#messages > *")]
  .map((el) => all.find((w) => el.textContent!.includes(w))).filter(Boolean), words);

/** CI keeps these pictures: the chat in both themes. */
async function shots(page: Page, name: string) {
  for (const theme of ["dark", "light"]) {
    await page.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme);
    await page.screenshot({ path: `test-results/session-card/queue-${name}-${theme}.png`, animations: "disabled" });
  }
}

async function busyChat(page: Page, lang: "en" | "fa", width = 390) {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript((l) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", "light"); }, lang);
  await page.route("**/console/api/state", async (route) => { const st = await (await route.fetch()).json(); st.projects = projects; await route.fulfill({ json: st }); });
  await page.route("**/console/api/sessions", (route) => route.fulfill({ json: sessions(lang) }));
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
  await events(page, [
    { t: "state", busy: true },
    { t: "user", text: "Check the pull request", at: FIXED_NOW },
    { t: "tool", id: "b1", name: "Bash", summary: "gh pr diff 42", input: { command: "gh pr diff 42" } },
    { t: "user", text: "Also make the logo smaller", qid: "q1", queued: true, why: "answer", at: FIXED_NOW + 9 },
    { t: "user", text: "Use this photo on the home page", images: [PHOTO], qid: "q2", queued: true, why: "answer", at: FIXED_NOW + 12 },
  ]);
}

for (const lang of ["en", "fa"] as const) {
  for (const width of [320, 390]) {
    test(`CON-617 waiting messages stay at the bottom until the answer ends (${lang}, ${width}px)`, async ({ page }) => {
      await busyChat(page, lang, width);
      const held = page.locator("#messages .msg.user.held"), wait = held.locator(".msg-wait");
      await expect(wait).toHaveText([WORDS[lang].answer, WORDS[lang].answer]);
      await expect(wait.first().locator("svg")).toHaveCount(1);
      // what Codex does next comes above them
      await events(page, [
        { t: "tool", id: "b2", name: "Bash", summary: "npm run size", input: { command: "npm run size" } },
        { t: "assistant", text: "The size is fine.", at: FIXED_NOW + 20 },
      ]);
      const rows = ["Check the pull request", "gh pr diff 42", "npm run size", "The size is fine.", "Also make the logo smaller", "Use this photo"];
      expect(await order(page, rows)).toEqual(rows);
      await expect(held.last().locator("img")).toHaveCount(1);
      const box = (await page.locator("#messages").boundingBox())!;
      for (const el of await held.all()) {
        const b = (await el.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(box.x); expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await shots(page, `waiting-${lang}-${width}`);
      // the answer ends: the first one goes, with its own heading; the other one still waits under it
      await events(page, [
        { t: "done", ms: 48000, at: FIXED_NOW + 60 },
        { t: "unqueued", qid: "q1", sent: true, at: FIXED_NOW + 60 },
        { t: "state", busy: true },
        { t: "tool", id: "b3", name: "Bash", summary: "ls public/logo.svg", input: { command: "ls public/logo.svg" } },
      ]);
      await expect(held).toHaveCount(1);
      await expect(wait).toHaveText([WORDS[lang].answer]);
      const after = ["The size is fine.", "Also make the logo smaller", "ls public/logo.svg", "Use this photo"];
      expect(await order(page, after)).toEqual(after);
      expect(await page.evaluate(() => [...document.querySelectorAll("#messages .msg.user")].find((x) => x.textContent!.includes("logo smaller"))!
        .previousElementSibling!.matches(".msg-head.user"))).toBe(true);
      await shots(page, `next-${lang}-${width}`);
    });
  }

  test(`CON-617 the reason follows what the message waits for (${lang})`, async ({ page }) => {
    await busyChat(page, lang);
    const wait = page.locator("#messages .msg.user.held .msg-wait");
    await events(page, [{ t: "user", text: "Also make the logo smaller", qid: "q1", queued: true, why: "limit", at: FIXED_NOW + 9 }]);
    await expect(wait).toHaveText([WORDS[lang].limit, WORDS[lang].answer]);  // the same message, once
    // a console from before, or Claude's own queue at the limit, gives no reason: the words of before
    await events(page, [{ t: "user", text: "Then release it", qid: "q3", queued: true, at: FIXED_NOW + 15 }]);
    await expect(wait.last()).toHaveText(WORDS[lang].limit);
  });
}
