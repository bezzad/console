// Rule: CON-606
// A tap in the message box: the caret lands where the finger was, in every mix of Persian and English. The lines are measured
// here on a copy of the box, never with the page's own code, and the taps go to real points of the box. WebKit is the engine of
// an iPhone; a real iPhone also moves a tap inside a word to the word's edge, which no emulation does.
import { devices, expect, test, type Page } from "@playwright/test";

const { defaultBrowserType: _webkit, ...iphone } = devices["iPhone 15"];
const FA = "این یک پیام فارسی بلند است که در عرض گوشی چند بار به سطر بعد می‌شکند و باز هم ادامه دارد تا سطر سوم";
const EN = "This is a long English message that wraps a few times at the width of a phone and still goes on";
const TEXTS: Record<string, string> = {
  "Persian": "سلام دنیا", "English": "Hello world",
  "English, then Persian": "Hello world\nسلام دنیا خوبی", "Persian, then English": "سلام دنیا خوبی\nHello world",
  "English, then long Persian": "Hello world\n" + FA, "Persian, then long English": "سلام دنیا\n" + EN,
  "Persian that starts with an English word": "Fix " + FA, "English, then Persian that ends in English": "Hi\nسلام دنیا hello",
  "English, then lines without letters": "Hello world\n123\n\nسلام دنیا\n456", "Persian, then lines without letters": "سلام دنیا\n123\n\nHello world\n456",
};
type Line = { start: number; end: number; y: number; far: number; at: { offset: number; x: number }; wraps: boolean };
const box = (page: Page) => page.locator("#input");
const caret = (page: Page) => box(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]);

async function open(page: Page, lang: string) {
  await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
  await page.goto("/console/");
  await expect(box(page)).toBeVisible();
}
/** Every line the box shows: its text, the edge where it ends, and a place in its middle, as points of the page. */
const lines = (page: Page): Promise<Line[]> => box(page).evaluate((el: HTMLTextAreaElement) => {
  const cs = getComputedStyle(el), r = el.getBoundingClientRect(), copy = document.createElement("div");
  for (const k of ["font", "lineHeight", "letterSpacing", "wordSpacing", "padding", "direction"] as const) copy.style[k] = cs[k];
  Object.assign(copy.style, { position: "fixed", left: r.left + "px", top: r.top - el.scrollTop + "px", width: el.clientWidth + "px", boxSizing: "border-box",
    whiteSpace: "pre-wrap", overflowWrap: "break-word", unicodeBidi: "plaintext" });
  copy.textContent = el.value; document.body.append(copy);
  const node = copy.firstChild!, range = document.createRange(), top = r.top - el.scrollTop + parseFloat(cs.paddingTop), high = parseFloat(cs.lineHeight);
  const out: any[] = []; let from = 0;
  for (const text of el.value.split("\n")) {
    const letter = /[A-Za-z\u0600-\u06FF]/.exec(text), rtl = !!letter && !/[A-Za-z]/.test(letter[0]);
    let line: any = null;
    for (let i = from; i < from + text.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const c = [...range.getClientRects()].at(-1); if (!c) continue;
      const n = Math.floor((c.top + c.height / 2 - top) / high);
      if (!line || (n !== line.n && c.width)) out.push(line = { n, start: i, rtl, chars: [] });
      line.end = i + 1; line.chars.push([i, rtl ? c.right : c.left]);
    }
    if (line) line.last = true;
    from += text.length + 1;
  }
  copy.remove();
  return out.map((l) => { const mid = l.chars[Math.floor(l.chars.length / 2)];
    return { start: l.start, end: l.end, wraps: !l.last, y: top + (l.n + 0.5) * high, far: l.rtl ? r.left + parseFloat(cs.paddingLeft) + 1 : r.left + el.clientWidth - parseFloat(cs.paddingRight) - 1, at: { offset: mid[0], x: mid[1] } }; });
});
async function write(page: Page, text: string) {
  await box(page).fill(""); await box(page).focus();
  await page.keyboard.insertText(text);
  await expect(box(page)).toHaveValue(text);
}

for (const phone of [true, false]) test.describe(phone ? "phone" : "computer", () => {
  // Keep the same touch geometry, but never make Chromium identify as Safari and take the WebKit workaround.
  if (phone) test.use({ ...iphone, userAgent: async ({ browserName }, use) => {
    await use(browserName === "webkit" ? iphone.userAgent : devices["Pixel 5"].userAgent);
  } });
  else test.use({ viewport: { width: 1280, height: 800 } });
  const press = (page: Page, x: number, y: number) => phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  for (const lang of ["en", "fa"]) for (const [name, text] of Object.entries(TEXTS)) {
    test(`CON-606 a tap at a line's end stays there: ${name}, ${lang} @webkit`, async ({ page }) => {
      await open(page, lang); await write(page, text);
      for (const line of await lines(page)) {
        await box(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
        await press(page, line.far, line.y);
        const [from, to] = await caret(page), what = JSON.stringify(text.slice(line.start, line.end));
        expect(from, `one caret in ${what}`).toBe(to);
        expect(from, `at the end of ${what}`).toBeLessThanOrEqual(line.end);
        expect(from, `at the end of ${what}`).toBeGreaterThanOrEqual(line.wraps ? line.end - 1 : line.end);  // the space at a wrap hangs out of the line
        await page.keyboard.insertText("!");
        await expect(box(page)).toHaveValue(text.slice(0, from) + "!" + text.slice(from));
        await write(page, text);
      }
    });
  }

  test("CON-606 a tap inside a line stays at its place, and nothing on the screen moves @webkit", async ({ page, browserName }) => {
    await open(page, "en");
    for (const name of ["English, then long Persian", "Persian, then long English", "English, then lines without letters", "Persian, then lines without letters"]) {
      await write(page, TEXTS[name]);
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      const path = `test-results/session-card/caret-${browserName}-${phone ? "phone" : "computer"}-${name.replaceAll(" ", "-")}`;
      const before = await box(page).screenshot({ path: path + "-before.png" });
      for (const line of await lines(page)) {
        await press(page, line.at.x, line.y);
        const [from, to] = await caret(page);
        expect(from).toBe(to);
        expect(Math.abs(from - line.at.offset), `${name}: ${from} for ${line.at.offset}`).toBeLessThanOrEqual(1);
        // Let transient touch feedback clear. The settled pixels must still match exactly, with no second tap.
        await expect.poll(async () => (await box(page).screenshot({ path: `${path}-after-${from}.png` })).equals(before), {
          message: `${name}, offset ${from}: the words stay where they are`,
        }).toBe(true);
      }
    }
  });

  // One gesture per page. Two quick taps at the same screen point can form a double tap even if the text scrolled.
  for (const step of ["typed", "scrolled", "resized", "set"]) {
    test(`CON-606 the end of a visible line in a long message: ${step} @webkit`, async ({ page }) => {
      await open(page, "en");
      const text = "Hello world\n" + Array.from({ length: 30 }, (_, i) => `سطر شماره ${i} این پیام`).join("\n");
      await write(page, text);
      if (step === "scrolled") await box(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
      if (step === "resized") {
        const { width, height } = page.viewportSize()!;
        await page.setViewportSize({ width, height: height - 160 });
      }
      if (step === "set") await box(page).evaluate((el: any, v) => { el.value = v; el.oninput(); }, text + "\nسطر آخر");
      const top = await box(page).evaluate((el) => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(el.scrollTop)))));
      const r = (await box(page).boundingBox())!, seen = (await lines(page)).filter((l) => l.y > r.y + 24 && l.y < r.y + r.height - 24);
      expect(seen.length, step).toBeGreaterThan(2);
      const line = seen[Math.floor(seen.length / 2)], value = await box(page).inputValue();
      await press(page, line.far, line.y);
      expect(await box(page).evaluate((el) => el.scrollTop), `${step}: a tap does not scroll`).toBe(top);
      expect(await caret(page), step).toEqual([line.end, line.end]);
      await page.keyboard.insertText("!");
      await expect(box(page)).toHaveValue(value.slice(0, line.end) + "!" + value.slice(line.end));
    });
  }

  test("CON-606 first tap after dictation in a project chat, then a redraw and a typed character @webkit", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ac.speech", "false");
      class Recognition {
        start() { (this as any).onresult({ results: [[{ transcript: "سلام دنیا خوبی" }]] }); }
        stop() { (this as any).onend(); }
      }
      Object.defineProperty(window, "SpeechRecognition", { value: Recognition, configurable: true });
    });
    await open(page, "en");
    await page.locator('.tabs [data-view="projects"]').click();
    await page.locator('#projects .project-row[data-project="ArcaneBot"]').click();
    await expect(page.locator("#chat-title")).toContainText("ArcaneBot");
    await write(page, "Hello world\n");
    const mic = page.locator("#btn-mic");
    await mic.click();
    await expect(box(page)).toHaveValue(TEXTS["English, then Persian"]);
    await mic.click();
    await box(page).blur();
    await box(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
    const [, fa] = await lines(page);
    await press(page, fa.far, fa.y);
    await expect(box(page)).toBeFocused();
    expect(await caret(page)).toEqual([fa.end, fa.end]);
    await page.evaluate("chatBar(); fitKeyboard()");
    expect(await caret(page)).toEqual([fa.end, fa.end]);
    await page.keyboard.insertText("!");
    await expect(box(page)).toHaveValue(TEXTS["English, then Persian"] + "!");
  });

  test("CON-606 clearing a message restores the empty box's direction @webkit", async ({ page }) => {
    await open(page, "en");
    await write(page, TEXTS["English, then Persian"]);
    const [, fa] = await lines(page);
    await press(page, fa.far, fa.y);
    const dir = () => box(page).evaluate((el) => getComputedStyle(el).direction);
    await box(page).evaluate((el: any) => { el.value = ""; el.oninput(); });  // as after a send: the empty box is what it was
    const empty = await dir(); await page.reload(); await expect(box(page)).toBeVisible();
    expect(empty).toBe(await dir());
  });
});

test("CON-606 a selection by mouse, a double click and the keyboard stay the browser's own @webkit", async ({ page }) => {
  await open(page, "en"); await write(page, TEXTS["English, then Persian"]);
  const [en, fa] = await lines(page), text = TEXTS["English, then Persian"];
  await page.mouse.move(fa.at.x, fa.y); await page.mouse.down(); await page.mouse.move(fa.far, fa.y, { steps: 8 }); await page.mouse.up();
  const [from, to] = await caret(page);
  expect(Math.abs(from - fa.at.offset)).toBeLessThanOrEqual(1); expect(to).toBe(fa.end);
  await page.mouse.move(en.at.x, en.y); await page.mouse.down(); await page.mouse.move(fa.far, fa.y, { steps: 8 }); await page.mouse.up();
  const [first, last] = await caret(page);
  expect(Math.abs(first - en.at.offset)).toBeLessThanOrEqual(1); expect(last, "from one line to the end of the next").toBe(fa.end);
  await page.mouse.dblclick(en.at.x + 20, en.y);
  const [a, b] = await caret(page);
  expect(text.slice(a, b).trim()).toMatch(/^(Hello|world)$/);
  await box(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));
  await page.keyboard.press("ArrowRight");
  expect(await caret(page)).toEqual([4, 4]);
});
