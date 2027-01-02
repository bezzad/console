// Rules: CON-441, CON-445
// m362: the chat follows the end until the reader scrolls up, then holds its place for the rest of that answer. Real input
// (wheel, keys, touches through the browser) against a stream that keeps writing; a phone with touch and a computer.
import { expect, test, type Page } from "@playwright/test";
import { projects } from "./session-fixture";

const ON_END = 2;  // px
let n = 1000;
/** One event of the chat's stream, numbered as the console numbers them. */
const ev = (page: Page, e: object) => page.evaluate((x) => (window as any).onEvent(x), { n: n++, ...e });
const box = (page: Page) => page.locator("#messages");
const gap = (page: Page) => box(page).evaluate((b) => b.scrollHeight - b.scrollTop - b.clientHeight);
const top = (page: Page) => box(page).evaluate((b) => b.scrollTop);
const onEnd = (page: Page) => expect.poll(() => gap(page)).toBeLessThanOrEqual(ON_END);
const LONG = Array.from({ length: 40 }, (_, i) => `Old paragraph ${i} with a few words in it.`).join("\n\n");

async function openChat(page: Page, lang = "en", theme = "light") {
  await page.addInitScript(([l, t]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", t); }, [lang, theme]);
  await page.route("**/console/api/state", async (route) => { const st = await (await route.fetch()).json(); st.projects = projects; await route.fulfill({ json: st }); });
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
  await ev(page, { t: "user", text: "First question" });
  await ev(page, { t: "assistant", text: LONG });
  await ev(page, { t: "done", ms: 1000 });
}
/** The owner asks and the answer starts, as the console sends it (its program's start says "not busy" once). */
async function ask(page: Page) {
  await ev(page, { t: "user", text: "Second question" });
  for (const busy of [true, false, true]) await ev(page, { t: "state", busy });
}
/** Text that keeps coming, faster than a hand moves. */
const stream = (page: Page) => page.evaluate(() => {
  let i = 0; clearInterval((window as any).__feed);
  (window as any).__feed = setInterval(() => (window as any).onEvent({ t: "delta", text: `Streamed line ${i++} of the answer.\n\n` }), 30);
});
const quiet = (page: Page) => page.evaluate(() => clearInterval((window as any).__feed));
/** The scroll when it no longer moves by itself (a wheel's animation, a flick). */
async function rested(page: Page) {
  let last = -1;
  await expect.poll(async () => { const now = await top(page), same = Math.abs(now - last) < 1; last = now; return same; }, { intervals: [150] }).toBe(true);
  return last;
}
/** Move the view by px (up is negative) the way a hand does: small steps, while the page goes on. */
async function hand(page: Page, touch: boolean, px: number, flick = false) {
  const b = (await box(page).boundingBox())!, x = b.x + b.width / 2, y = px < 0 ? b.y + 40 : b.y + b.height - 40;
  const steps = Math.max(1, Math.round(Math.abs(px) / 12));
  if (!touch) {
    await page.mouse.move(x, b.y + b.height / 2);
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px / steps); await page.waitForTimeout(20); }
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(16);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - px * i / steps }] });
  }
  if (!flick) await page.waitForTimeout(150);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** The view does not move while the page goes on. */
async function stays(page: Page, at: number, why: string) {
  for (let i = 0; i < 5; i++) { await page.waitForTimeout(80); expect(Math.abs(await top(page) - at), why).toBeLessThanOrEqual(1); }
}

for (const kind of ["phone", "desktop"] as const) test.describe(kind, () => {
  const touch = kind === "phone";
  test.use(touch ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } } : { viewport: { width: 1280, height: 800 } });

  for (const lang of ["en", "fa"]) for (const busy of [false, true]) for (const held of [false, true]) {
    test(`CON-445 typing in ${lang}, ${busy ? "streaming" : "idle"}, ${held ? "reading up" : "at end"}`, async ({ page }) => {
      await openChat(page, lang, busy ? "dark" : "light");
      if (busy) await ask(page);
      const input = page.locator("#input");
      if (touch) {
        await input.tap();
        await page.evaluate(() => (window as any).fitKeyboard(490, 0, visualViewport!.width));
      } else await input.click();
      await page.evaluate(() => document.fonts.ready);
      await onEnd(page);
      if (held) { await hand(page, touch, -160); await rested(page); expect(await gap(page)).toBeGreaterThan(50); }

      // Sample actual message coordinates. A final check alone misses a jump that the scroll handler undoes.
      const sample = (frames: number) => page.evaluate(async count => {
        const log = document.querySelector("#messages")!, mark = log.querySelector(".msg.assistant")!;
        const box = document.querySelector("#input")!, points = [];
        for (let i = 0; i < count; i++) {
          await new Promise(requestAnimationFrame);
          points.push({ y: mark.getBoundingClientRect().top, h: box.getBoundingClientRect().height,
            gap: log.scrollHeight - log.clientHeight - log.scrollTop });
        }
        return points;
      }, frames);
      const [start] = await sample(1);
      const char = lang === "en" ? "a" : "س";
      let grew = false, shrank = false;
      for (const key of [char, char, "Shift+Enter", char, char, "Shift+Enter", char, "Backspace", "Backspace", "Backspace", "Backspace", "Backspace"]) {
        // Put stream updates between keys so the expected motion of new text is separate from typing.
        if (busy) {
          await ev(page, { t: "delta", text: "More text.\n\n" });
          if (!held) await onEnd(page);
        }
        const [before] = await sample(1);
        if (key === char) await page.keyboard.insertText(key); else await page.keyboard.press(key);
        const points = await sample(3), after = points[2];
        const dy = held ? 0 : before.h - after.h;
        grew ||= after.h > before.h; shrank ||= after.h < before.h;
        const why = JSON.stringify({ key, before, points });
        // At most one step, either side of the resize observer's delivery.
        let y = before.y;
        for (const pt of points) {
          if (Math.abs(pt.y - before.y - dy) <= 1) y = before.y + dy;
          expect(Math.abs(pt.y - y), why).toBeLessThanOrEqual(1);
        }
        expect(Math.abs(after.y - (held ? start.y : before.y + dy)), why).toBeLessThanOrEqual(1);
        if (!held) expect(after.gap, why).toBeLessThanOrEqual(ON_END);
      }
      expect(grew && shrank).toBe(true);
    });
  }

  test("CON-441 it follows the answer at the end", async ({ page }) => {
    await openChat(page); await ask(page); await onEnd(page);
    for (let i = 0; i < 25; i++) await ev(page, { t: "delta", text: `Line ${i}\n\n` });
    await onEnd(page);
    await ev(page, { t: "tool", id: "t1", name: "Bash", summary: "ls", input: { command: "ls" } });
    await ev(page, { t: "result", id: "t1", text: "ok" });
    await onEnd(page);
  });

  for (const engine of ["claude", "codex"]) test(`CON-441 a slow scroll up during the text holds the view (${engine})`, async ({ page }) => {
    await openChat(page); await page.evaluate(`S.engine = "${engine}"`);
    await ask(page); await stream(page); await page.waitForTimeout(900);
    await hand(page, touch, -140);
    const at = await rested(page);
    const before = await gap(page);
    await stays(page, at, "text");
    expect(await gap(page), "the answer went on below").toBeGreaterThan(before + 50);
    await quiet(page);
    await ev(page, { t: "assistant", text: LONG });
    await ev(page, { t: "tool", id: "t1", name: "Bash", summary: "ls", input: { command: "ls" } });
    await ev(page, { t: "result", id: "t1", text: "ok" });
    await ev(page, { t: "delta", text: "The next block of the same answer" });
    await ev(page, { t: "ctx", used: 1000, max: 200000 });
    await ev(page, { t: "state", busy: true });
    await stays(page, at, "a tool and the next text block");
    await page.evaluate(() => { const i = document.querySelector<HTMLTextAreaElement>("#input")!; i.value = "a\nb\nc\nd\ne"; i.oninput!(null as any); });
    await stays(page, at, "a taller message box");
    await ev(page, { t: "done", ms: 5 });
    await stays(page, at, "the end of the answer");
  });

  test("CON-441 it holds while the AI only thinks and a thread reports", async ({ page }) => {
    await openChat(page); await ask(page); await ev(page, { t: "activity", what: "thinking" }); await onEnd(page);
    await hand(page, touch, -100);
    const at = await rested(page);
    expect(await gap(page)).toBeGreaterThan(40);
    await ev(page, { t: "state", busy: true });
    await ev(page, { t: "activity", what: "thinking" });
    await ev(page, { t: "user", from: "console", text: '[Console thread] The thread "Fix login" is done.' });
    await ev(page, { t: "thread", id: "th1", title: "Fix login", state: "done", sid: "abc" });
    await stays(page, at, "thinking and a thread's report");
  });

  test("CON-441 a change above the view does not move what is read", async ({ page }) => {
    await openChat(page); await ask(page); await stream(page); await page.waitForTimeout(900);
    await hand(page, touch, -120); await rested(page); await quiet(page);
    await page.waitForTimeout(400);  // the hand's own timer (REST_MS) is over: only the change itself may put the view right
    const y = () => page.locator("#messages .msg.user").last().evaluate((e) => e.getBoundingClientRect().top);
    const was = await y();
    await page.locator("#messages .msg.user").first().evaluate((e) => { e.style.paddingTop = "150px"; });
    await page.waitForTimeout(200);
    expect(Math.abs(await y() - was)).toBeLessThanOrEqual(1);
    // the checklist over the conversation opens: the words stay on their place on the screen
    await page.evaluate(() => { const s = document.querySelector<HTMLElement>("#thread-steps")!; s.hidden = false; s.style.height = "60px"; });
    await page.waitForTimeout(200);
    expect(Math.abs(await y() - was)).toBeLessThanOrEqual(1);
  });

  test("CON-441 a tiny movement still follows", async ({ page }) => {
    await openChat(page); await ask(page); await ev(page, { t: "delta", text: "Start\n\n" }); await onEnd(page);
    await hand(page, touch, touch ? -20 : -10);
    for (let i = 0; i < 10; i++) await ev(page, { t: "delta", text: `Line ${i}\n\n` });
    await onEnd(page);
  });

  test("CON-441 back at the end it follows again, in the same answer", async ({ page }) => {
    await openChat(page); await ask(page); await stream(page); await page.waitForTimeout(900);
    await hand(page, touch, -200);
    const at = await rested(page);
    await stays(page, at, "held");
    await quiet(page);
    for (let i = 0; i < 12 && await gap(page) > ON_END; i++) await hand(page, touch, 400);
    expect(await gap(page)).toBeLessThanOrEqual(ON_END);
    for (let i = 0; i < 10; i++) await ev(page, { t: "delta", text: `More ${i}\n\n` });
    await onEnd(page);
  });

  test("CON-441 the next answer and a sent message follow again", async ({ page }) => {
    await openChat(page); await ask(page); await stream(page); await page.waitForTimeout(900);
    await hand(page, touch, -200);
    const at = await rested(page);
    await quiet(page);
    await ev(page, { t: "assistant", text: LONG });
    await ev(page, { t: "done", ms: 5 });
    await ev(page, { t: "state", busy: false });
    await stays(page, at, "the answer ended");
    await ev(page, { t: "state", busy: true });  // the next answer, started by the console
    await onEnd(page);
    await ev(page, { t: "delta", text: LONG }); await onEnd(page);
    await hand(page, touch, -200); await rested(page);
    expect(await gap(page)).toBeGreaterThan(100);
    await ev(page, { t: "user", text: "One more thing" });  // the owner's own message, in the middle of the answer
    await onEnd(page);
    await ev(page, { t: "delta", text: LONG }); await onEnd(page);
  });

  test("CON-441 the transcript read again keeps the place", async ({ page }) => {
    await openChat(page); await ask(page);
    await ev(page, { t: "assistant", text: "The message being read" });
    await ev(page, { t: "assistant", text: LONG }); await onEnd(page);
    const mark = page.locator("#messages .msg.assistant", { hasText: "The message being read" });
    const y = () => mark.evaluate((e) => e.getBoundingClientRect().top);
    for (let i = 0; i < 12 && await y() < 200; i++) await hand(page, touch, -300);
    await rested(page);
    const was = await y();
    await page.route("**/console/api/history*", (route) => route.fulfill({ json: { session: {}, seq: 90000, run: "r2", items: [
      { kind: "user", text: "First question" }, { kind: "assistant", text: LONG }, { kind: "user", text: "Second question" },
      { kind: "assistant", text: "The message being read" }, { kind: "assistant", text: LONG }] } }));
    const read = page.waitForResponse("**/console/api/history*");
    await page.evaluate(() => { const s = (window as any).eval("S"); Object.assign(s, { sid: "abc", lastSeq: 5, run: "r2", fresh: false });
      (window as any).onEvent({ t: "hello", last: 90000, lost: 50, run: "r2" }); });
    await read; await expect(mark).toHaveCount(1); await page.waitForTimeout(300);
    expect(Math.abs(await y() - was)).toBeLessThanOrEqual(2);
  });

  test("CON-441 a thread's own chat holds too", async ({ page }) => {
    await page.route("**/console/api/history*", (route) => route.fulfill({ json: { session: {}, items: [{ kind: "user", text: "Task" }, { kind: "assistant", text: LONG }] } }));
    await page.goto("/console/?pane=abc&title=Fix&cwd=/work/dalan&project=Dalan&engine=codex#chat");
    await expect(page.locator("#messages .msg.assistant")).toHaveCount(1);
    await onEnd(page);
    await ask(page); await stream(page); await page.waitForTimeout(900);
    await hand(page, touch, -140);
    const at = await rested(page);
    await stays(page, at, "text in a thread");
    expect(await gap(page)).toBeGreaterThan(100);
  });

  if (touch) test("CON-441 a flick up is never pulled back", async ({ page }) => {
    await openChat(page); await ask(page); await stream(page); await page.waitForTimeout(900);
    const from = await top(page);
    await hand(page, true, -200, true);
    const at = await rested(page);
    expect(at).toBeLessThan(from - 100);
    await stays(page, at, "after a flick");
  });
  else {
    test("CON-441 Page Up holds", async ({ page }) => {
      await openChat(page); await ask(page); await stream(page); await page.waitForTimeout(900);
      await page.locator("#messages .msg.user").last().click();
      await page.keyboard.press("PageUp");
      const at = await rested(page);
      await stays(page, at, "after Page Up");
      expect(await gap(page)).toBeGreaterThan(200);
    });
    test("CON-441 a card opened at the end stays in view", async ({ page }) => {
      await openChat(page); await ask(page);
      await ev(page, { t: "tool", id: "t1", name: "Bash", summary: "ls", input: { command: "ls" } });
      await ev(page, { t: "result", id: "t1", text: Array.from({ length: 80 }, (_, i) => "row " + i).join("\n") });
      await onEnd(page);
      const at = await top(page);
      await page.locator("#messages .tool summary").click();
      await stays(page, at, "opened");
      await page.locator("#messages .tool summary").click();
      await ev(page, { t: "delta", text: LONG });
      await onEnd(page);
    });
  }
});
