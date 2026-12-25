// Rules: CON-172
// CON-172: on a phone the owner types straight into the terminal: a tap opens the keyboard (focuses xterm's own field),
// letters, Backspace and Enter go to the shell as pressed, the key bar's Shift and Ctrl change the next key, the field
// is 16 px (iOS never zooms), and with the keyboard open the screen sits above it with the cursor's line shown.
import { devices, expect, test } from "@playwright/test";

const { defaultBrowserType: _webkit, ...iphone } = devices["iPhone 15"];
test.use(iphone);

test("CON-172 a tap opens the keyboard and the keys go straight to the shell", async ({ page }) => {
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
  });
  await page.goto("/console/#term");
  await expect(page.locator("#term .xterm-screen")).toBeVisible();
  await expect(page.locator("#term-input, #term-form, .term-cmd")).toHaveCount(0);
  await page.evaluate("window.__sent = []; S.tws = { readyState: 1, send: (m) => window.__sent.push(JSON.parse(m)), close() {} }");
  const typed = async () => (await page.evaluate(() => (window as any).__sent)).filter((m: any) => m.t === "in").map((m: any) => m.d);
  // a screen full of lines, the prompt on the last one
  await page.evaluate("new Promise(r => S.term.write(Array.from({ length: 200 }, (_, i) => 'line ' + i).join('\\r\\n') + '\\r\\n$ ', r))");

  await page.locator("#term .xterm-screen").tap();
  const field = page.locator("#term .xterm-helper-textarea");
  await expect(field).toBeFocused();  // the field a phone keyboard opens for
  expect(parseFloat(await field.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);

  await page.keyboard.type("ls");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("s");
  await page.keyboard.press("Enter");
  expect(await typed()).toEqual(["l", "s", "\x7f", "s", "\r"]);

  // the key bar's sticky keys change the next key typed on the phone keyboard, then let go
  await page.locator('.keys [data-k="ctrl"]').tap();
  await expect(field).toBeFocused();  // the bar never takes the focus (the keyboard stays open)
  await page.keyboard.type("c");
  await page.locator('.keys [data-k="shift"]').tap();
  await page.keyboard.type("a");
  await page.keyboard.type("b");
  expect((await typed()).slice(5)).toEqual(["\x03", "A", "b"]);
  await page.locator('.keys [data-k="up"]').tap();
  expect((await typed()).slice(8)).toEqual(["\x1b[A"]);

  // the keyboard covers the lower half: the screen and keys sit above it, the cursor's line is in view
  const rows = await page.evaluate("S.term.rows") as number;
  const half = Math.round(await page.evaluate(() => visualViewport!.height) / 2);
  await page.evaluate(h => (window as any).fitKeyboard(h, 0, visualViewport!.width), half);
  await expect(page.locator(".tabs")).toBeHidden();
  await expect.poll(async () => { const b = (await page.locator(".keys").boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(half + 1);
  await expect.poll(() => page.evaluate("S.term.rows")).toBeLessThan(rows);  // refitted to the smaller screen
  await expect.poll(() => page.evaluate("S.term.buffer.active.viewportY === S.term.buffer.active.baseY")).toBe(true);
  const cursor = await page.evaluate("document.querySelector('#term .xterm-rows').children[S.term.buffer.active.cursorY].getBoundingClientRect().bottom") as number;
  const term = (await page.locator("#term").boundingBox())!;
  expect(cursor).toBeLessThanOrEqual(term.y + term.height + 1);
  expect(cursor).toBeLessThanOrEqual(half);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
