// Rules: CON-298
// CON-298: on a touch screen the terminal follows the finger (one row for each row's height moved), a flick keeps going
// at the finger's speed and slows down by itself, a tap does not scroll, and a full-screen app gets one wheel line per row.
// Real touches through the browser's own input (CDP), so their times are real.
import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

async function terminal(page: Page) {
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
  });
  await page.goto("/console/#term");
  await expect(page.locator("#term .xterm-screen")).toBeVisible();
  await page.evaluate("window.__sent = []; S.tws = { readyState: 1, send: (m) => window.__sent.push(JSON.parse(m)), close() {} }");
  await page.evaluate("new Promise(r => S.term.write(Array.from({ length: 400 }, (_, i) => 'line ' + i).join('\\r\\n'), r))");
  const box = (await page.locator("#term .xterm-screen").boundingBox())!;
  const rowH = await page.evaluate(() => document.querySelector("#term .xterm-rows")!.firstElementChild!.getBoundingClientRect().height);
  return { x: box.x + box.width / 2, top: box.y + 20, rowH };
}
const viewportY = (page: Page) => page.evaluate("S.term.buffer.active.viewportY") as Promise<number>;

async function drag(page: Page, x: number, from: number, to: number, steps: number, ms: number, hold = 0) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + (to - from) * i / steps }] });
  }
  if (hold) await page.waitForTimeout(hold);  // a held finger: no flick
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("CON-298 a slow drag moves the terminal as far as the finger, a tap does not scroll", async ({ page }) => {
  const { x, top, rowH } = await terminal(page);
  const end = await viewportY(page);
  expect(end).toBeGreaterThan(300);
  // a tap: nothing moves
  await drag(page, x, top + 100, top + 102, 1, 10);
  expect(await viewportY(page)).toBe(end);
  // a slow drag down by 400 px (with a pause before the release: no flick): the history moves back 400 px worth of rows
  await drag(page, x, top, top + 400, 40, 20, 200);
  await page.waitForTimeout(150);
  const rows = Math.round(400 / rowH);
  const after = await viewportY(page);
  expect(end - after).toBeGreaterThanOrEqual(rows - 2);
  expect(end - after).toBeLessThanOrEqual(rows + 1);
  // and a slow drag up brings it back by the same rows
  await drag(page, x, top + 400, top, 40, 20, 200);
  await page.waitForTimeout(150);
  expect(Math.abs((await viewportY(page)) - end)).toBeLessThanOrEqual(2);
});

test("CON-298 a flick keeps going after the finger leaves and slows down", async ({ page }) => {
  const { x, top, rowH } = await terminal(page);
  const end = await viewportY(page);
  await drag(page, x, top, top + 240, 8, 16);  // about 2 px per ms
  const atRelease = await viewportY(page);
  await expect.poll(() => viewportY(page), { timeout: 3000 }).toBeLessThan(atRelease - 5);  // it keeps going
  // and stops by itself
  let last = -1;
  await expect.poll(async () => { const now = await viewportY(page); const same = now === last; last = now; return same; }, { intervals: [300], timeout: 5000 }).toBe(true);
  expect(end - last).toBeGreaterThan(Math.round(240 / rowH) + 5);
});

test("CON-298 a full-screen app gets one wheel line per row the finger moves", async ({ page }) => {
  const { x, top, rowH } = await terminal(page);
  await page.evaluate("new Promise(r => S.term.write('\\x1b[?1049h', r))");  // the alternate screen, as vim
  await page.evaluate("window.__sent = []");
  await drag(page, x, top + 300, top, 30, 20, 200);
  await page.waitForTimeout(150);
  const typed = (await page.evaluate(() => (window as any).__sent)).filter((m: any) => m.t === "in").map((m: any) => m.d).join("");
  const downs = typed.split(/\x1b[O[]B/).length - 1, rows = Math.round(300 / rowH);
  expect(downs).toBeGreaterThanOrEqual(rows - 2);
  expect(downs).toBeLessThanOrEqual(rows + 1);
});
