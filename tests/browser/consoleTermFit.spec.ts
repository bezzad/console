// Rules: CON-322
// CON-322: the console sizes the terminal from #term's content box (its size minus its own padding): every row and column
// the shell gets fits, and about one empty row stays under the last row, above the key bar (a phone) or the status line.
import { expect, test, type Page } from "@playwright/test";

async function terminal(page: Page) {
  await page.route("**/console/api/state", async route => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, shell_enabled: true, terms: ["shell:main"] } });
  });
  await page.goto("/console/#term");
  await expect(page.locator("#term .xterm-rows > div").first()).toBeAttached();
}

type Fit = { rows: number; drawn: number; next: string; gap: number; inBottom: boolean; inEnd: boolean };
const measure = (page: Page) => page.evaluate(`(() => {
  const el = document.querySelector("#term"), cs = getComputedStyle(el), box = el.getBoundingClientRect();
  const rows = [...el.querySelectorAll(".xterm-rows > div")], last = rows[rows.length - 1].getBoundingClientRect();
  const screen = el.querySelector(".xterm-screen").getBoundingClientRect();
  const next = [...document.querySelectorAll("#view-term .term-card > *")]
    .find((x) => (el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) && x.offsetHeight > 0);
  return { rows: S.term.rows, drawn: rows.length, next: next.className, gap: next.getBoundingClientRect().top - last.bottom,
    inBottom: last.bottom <= box.bottom - parseFloat(cs.paddingBottom) + 0.5,
    inEnd: screen.right <= box.right - parseFloat(cs.paddingRight) + 0.5 };
})()`) as Promise<Fit>;

async function fits(page: Page, sizes: { width: number; height: number }[], under: string) {
  let before = 0;
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect.poll(async () => (await measure(page)).rows).not.toBe(before);  // measured again after a resize
    const r = await measure(page); before = r.rows;
    expect(r.drawn).toBe(r.rows);
    expect(r.next).toContain(under);
    expect(r.inBottom).toBe(true);  // no row cut at the bottom
    expect(r.inEnd).toBe(true);  // no column cut at the end
    expect(r.gap).toBeGreaterThanOrEqual(12);  // about one empty row above the bar
  }
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 664 } });
  test("CON-322 the terminal's last row stays above the key bar", async ({ page }) => {
    await terminal(page);
    await fits(page, [{ width: 390, height: 664 }, { width: 390, height: 600 }, { width: 360, height: 640 }], "keys");
  });
});

test("CON-322 the terminal's last row stays above the status line on a computer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await terminal(page);
  await fits(page, [{ width: 1280, height: 720 }, { width: 1280, height: 600 }], "term-status");
});
