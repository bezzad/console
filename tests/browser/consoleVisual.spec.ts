// Rules: CON-248, CON-249, CON-250
// m268: a visual pass over every console screen in a real browser, both languages, a phone, a tablet and a computer, light and
// dark, with long Persian, English and mixed titles and many PR badges. Three checks, each problem named so one run lists all:
// CON-248 the words of a button, chip or tab sit on the middle of its box (ink of the page font, Vazirmatn and its Latin twin);
// CON-249 no text, icon, badge or button overlaps another; CON-250 no text is cut without an ellipsis and nothing leaves the screen.
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, IDS, projects, sessions } from "./session-fixture";

type Lang = "en" | "fa";
const pr = (n: number, state: string) => ({ n, state, repo: "o/r", title: "Change " + n, url: `https://github.com/o/r/pull/${n}`, failed: state === "failure" ? ["build"] : [] });
/** Long and mixed titles, many PR badges, a thread with a long title: the hard cases. */
const EXTRA = (lang: Lang) => {
  const base = { ...sessions(lang)[1], busy: false, active: "", archived: false, allowed: true, waiting: false };
  return [
    { ...base, id: "a3100091-bbbb-cccc-dddd-eeeeeeeeeeee", project: "Dalan", last_activity: FIXED_NOW - 30, provider: "claude", ai_model: "claude-opus-5-5", ai_account: "pc",
      title: lang === "fa" ? "رفع خطای build در PR بعدی و به‌روزرسانی Dalan.Agent برای نسخه‌ی 2.127.0 روی سرور production" : "Fix the build error in the next PR and update Dalan.Agent for version 2.127.0 on the production server",
      prs: [pr(523, "success"), pr(525, "failure"), pr(529, "pending"), pr(530, "merged"), pr(531, "open"), pr(534, "closed")] },
    { ...base, id: "a3100092-bbbb-cccc-dddd-eeeeeeeeeeee", project: "Dalan", last_activity: FIXED_NOW - 90, busy: true, active: "console", provider: "codex", ai_model: "gpt-5", ai_account: "mofid-team",
      title: "Averyveryverylongtitlewithoutanyspaceatallthatmustbecutwithanellipsisandneveroverflow", prs: [pr(538, "success")] },
    { ...base, id: "a3100093-bbbb-cccc-dddd-eeeeeeeeeeee", thread_of: IDS.work, project: "Dalan", busy: true, active: "console",
      title: lang === "fa" ? "نوشتن تست‌های پرداخت برای درگاه بانکی و صفحه‌ی تسویه‌حساب فروشگاه" : "Write the payment tests for the bank gateway and the store's checkout page",
      thread_title: lang === "fa" ? "نوشتن تست‌های پرداخت برای درگاه بانکی و صفحه‌ی تسویه‌حساب فروشگاه" : "Write the payment tests for the bank gateway and the store's checkout page" },
  ];
};

async function open(page: Page, lang: Lang, theme: "light" | "dark", width: number, hash: string) {
  await page.setViewportSize({ width, height: width < 500 ? 800 : 900 });
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript(([l, th]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th); }, [lang, theme]);
  await page.route("**/console/api/state", async (route) => {
    const state = await (await route.fetch()).json(); state.projects = projects; await route.fulfill({ json: state });
  });
  await page.route("**/console/api/sessions", (route) => route.fulfill({ json: [...sessions(lang), ...EXTRA(lang)] }));
  const now = FIXED_NOW;
  await page.route("**/console/api/usage/history*", (route) => route.fulfill({ json: { days: 30, engine: "all", source: "all", from: now - 30 * 86400,
    sources: [{ source: "console", processed: 60_000, sessions: 2 }, { source: "app:ArcaneBot", processed: 10_000, sessions: 1 }],
    total: { input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000, sessions: 3 },
    engines: [{ engine: "claude", input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000, sessions: 3 }],
    models: [{ model: "claude-opus-5-5", engine: "claude", input: 1, cache_read: 69_997, cache_write: 1, output: 1, processed: 70_000 }],
    series: Array.from({ length: 30 }, (_, i) => ({ at: now - (30 - i) * 86400, claude: 1000, codex: 0 })),
    by_day: [{ day: "2026-12-02", claude: 70_000, codex: 0, processed: 70_000 }] } }));
  await page.goto("/console/" + hash);
  await page.evaluate(async () => { await document.fonts.ready; });
}

/** Every problem on the screen as one line: words off the middle of their control, overlaps, cut text, things off the screen. */
async function audit(page: Page) {
  await page.waitForTimeout(250);  // transitions end
  return page.evaluate(() => {
    const out = new Set<string>();
    const vw = document.documentElement.clientWidth;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      if (!(el as HTMLElement).checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) return false;
      if (el.closest(".sr-only, [hidden], dialog:not([open])")) return false;
      return true;
    };
    const name = (el: Element) => {
      const id = el.id ? "#" + el.id : "", cls = [...el.classList].slice(0, 3).join(".");
      const text = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
      return `${el.tagName.toLowerCase()}${id}${cls ? "." + cls : ""}${text ? ` "${text}"` : ""}`;
    };
    const floating = (el: Element) => {
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
        const p = getComputedStyle(e).position;
        if (p === "fixed" || p === "sticky" || e.tagName === "DIALOG" || e.matches("[popover], .popover")) return e;
      }
      return null;
    };
    /** false when a box that scrolls has moved it out of sight (under the bottom bar, above the list) */
    const inView = (el: Element) => {
      const r = el.getBoundingClientRect();
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.position === "fixed" || a.tagName === "DIALOG") break;
        if (!/(auto|scroll)/.test(c.overflowY + c.overflowX)) continue;
        const b = a.getBoundingClientRect();
        if (r.bottom <= b.top + 1 || r.top >= b.bottom - 1 || r.right <= b.left + 1 || r.left >= b.right - 1) return false;
        if (r.top < b.top - 1 || r.bottom > b.bottom + 1) return false;  // half out of sight: scrolled, not cut
      }
      return r.bottom > 0 && r.top < innerHeight;
    };
    const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    // the pieces a person sees: controls, icons, badges and every element with its own words
    const atoms = [...document.querySelectorAll<HTMLElement>("#app *, dialog[open] *")].filter((el) =>
      (el.matches("button, a, input, select, textarea, svg, img, [class*=badge], [class*=pill], [class*=chip], [role=tab], [role=switch]") || ownText(el)) &&
      !el.closest("svg *") && !el.closest(".xterm, .term-screen, canvas, .messages .md, .brand-mark") && shown(el) && inView(el));

    /* CON-250: off the screen, or cut by a box that hides its overflow, without an ellipsis */
    for (const el of atoms) {
      const r = el.getBoundingClientRect();
      let sideScroller = false, cut = "";
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.overflowX === "auto" || c.overflowX === "scroll") { sideScroller = true; break; }
        if (c.textOverflow === "ellipsis" || (c.webkitLineClamp && c.webkitLineClamp !== "none")) break;
        if (c.overflowX === "hidden" || c.overflowX === "clip") {
          const b = a.getBoundingClientRect();
          if (r.left < b.left - 1 || r.right > b.right + 1) { cut = `cut sideways by ${name(a)}`; break; }
        }
        if (c.overflowY === "hidden" || c.overflowY === "clip") {
          const b = a.getBoundingClientRect();
          if (c.overflowX !== "visible" && (r.top < b.top - 1 || r.bottom > b.bottom + 1) && r.height < b.height) { cut = `cut top or bottom by ${name(a)}`; break; }
        }
      }
      if (cut) out.add(`CON-250 ${name(el)}: ${cut}`);
      if (!sideScroller && !floating(el) && getComputedStyle(el).position !== "absolute" && (r.left < -1 || r.right > vw + 1)) out.add(`CON-250 ${name(el)}: off the screen (${Math.round(r.left)}..${Math.round(r.right)} of ${vw})`);
      const c = getComputedStyle(el);
      if (ownText(el) && (c.overflowX === "hidden" || c.overflowX === "clip") && el.scrollWidth > el.clientWidth + 1 && c.textOverflow !== "ellipsis")
        out.add(`CON-250 ${name(el)}: its words are cut with no ellipsis (${el.scrollWidth} > ${el.clientWidth})`);
    }

    /* CON-249: two pieces that are not one inside the other never overlap (a corner count or an icon in a field are parts of their control) */
    const boxes = atoms.filter((el) => !el.matches("input[type=checkbox], input[type=radio]")).map((el) => ({ el, r: el.getBoundingClientRect(), f: floating(el) }));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.f !== b.f || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // parts of one control (a count on its icon's corner) are the control's own drawing
      const ctl = (x: Element) => x.closest("button, a, label");
      if (ctl(a.el) && ctl(a.el) === ctl(b.el)) continue;
      // an icon drawn inside a field (Search's magnifier) is part of the field
      const abs = (x: Element) => getComputedStyle(x).position === "absolute", field = (x: Element) => x.matches("input, select, textarea");
      if ((abs(a.el) && field(b.el)) || (abs(b.el) && field(a.el))) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), hgt = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 2 && hgt > 2) out.add(`CON-249 ${name(a.el)} overlaps ${name(b.el)} by ${Math.round(w)}×${Math.round(hgt)}`);
    }

    /* CON-248: the words of a control sit on the middle of its box: its words (Latin by their cap band, Persian by
       their line, whose dots and tall letters would move the ink) and its icons, together; a corner count is not counted */
    const ctx = document.createElement("canvas").getContext("2d")!;
    for (const el of atoms.filter((e) => e.matches("button, a.button, .chip, [role=tab], .segment, .badge, [class*=pill]"))) {
      let top = Infinity, bottom = -Infinity, words = false, wrapped = false;
      const stacked = getComputedStyle(el).flexDirection.startsWith("column");
      const walk = (n: Node) => {
        if (n.nodeType === 3) {
          const text = n.textContent!.trim();
          if (!text) return;
          const range = document.createRange(); range.selectNodeContents(n);
          const lines = [...range.getClientRects()].filter((x) => x.width > 0);
          if (!lines.length) return;
          if (lines.length > 1 && Math.abs(lines[0].top - lines[lines.length - 1].top) > 1) { wrapped = true; return; }
          const c = getComputedStyle(n.parentElement!), t = lines[0];
          let a = t.top, b = t.bottom;
          // an icon over its words (the tab bar): the stack is the icon and the whole line, whose cap band is its own middle
          if (/^[\x20-\x7E]+$/.test(text) && !stacked) {
            ctx.font = c.font;
            // the cap band (capital top to baseline), as CON-229: a word with or without a descender (Projects, Chat) sits alike
            const m = ctx.measureText("H"), base = t.top + m.fontBoundingBoxAscent;
            a = base - m.actualBoundingBoxAscent; b = base;
          }
          top = Math.min(top, a); bottom = Math.max(bottom, b); words = true;
          return;
        }
        if (n.nodeType !== 1) return;
        const e = n as Element;
        if (e.matches(".sr-only") || !shown(e) || (e !== el && getComputedStyle(e).position === "absolute")) return;
        if (e !== el && e.matches("svg, img")) { const r = e.getBoundingClientRect(); top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); return; }
        n.childNodes.forEach(walk);
      };
      walk(el);
      if (!words || wrapped) continue;
      const box = el.getBoundingClientRect(), bc = getComputedStyle(el);
      const inTop = box.top + parseFloat(bc.borderTopWidth) + parseFloat(bc.paddingTop), inBottom = box.bottom - parseFloat(bc.borderBottomWidth) - parseFloat(bc.paddingBottom);
      const dy = (top + bottom) / 2 - (inTop + inBottom) / 2, tol = Math.max(1.5, parseFloat(bc.fontSize) * 0.1);
      if (Math.abs(dy) > tol && box.height < 72) out.add(`CON-248 ${name(el)}: its words are ${dy.toFixed(1)}px ${dy > 0 ? "low" : "high"} in a ${Math.round(box.height)}px box`);
    }
    if (document.documentElement.scrollWidth > vw + 1) out.add("CON-250 the page scrolls sideways");
    return [...out];
  });
}

const SET_PAGES = ["general", "models", "accounts", "memory", "folders", "plugins", "tokens", "devices", "network", "appearance", "language", "console", "changes", "log"];

for (const lang of ["fa", "en"] as const) for (const width of [320, 768, 1280]) for (const theme of ["light", "dark"] as const) {
  if (theme === "dark" && width === 768) continue;
  test(`CON-248 CON-249 CON-250 every console screen: words centred, no overlap, nothing cut (${lang}, ${width}px, ${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    const found: string[] = [];
    const check = async (where: string) => { for (const p of await audit(page)) found.push(`${where}: ${p}`); };
    await open(page, lang, theme, width, "#sessions");
    await expect(page.locator("#sessions .sess").first()).toBeVisible();
    await check("sessions");
    await page.locator('#sessions .sess[data-sid="a3100002-bbbb-cccc-dddd-eeeeeeeeeeee"] .threads-btn').click();
    await expect(page.locator("dialog.threads-sheet")).toBeVisible();
    await check("threads sheet");
    await page.keyboard.press("Escape");
    await page.evaluate(() => { location.hash = "#projects"; });
    await expect(page.locator("#projects .project-item").first()).toBeVisible();
    await check("projects");
    await page.locator("#projects .project-row").first().click();
    await page.locator("#input").fill("hello");
    await page.locator("#composer").evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await expect(page.locator("#chat-title")).toBeVisible();
    await page.evaluate(`onEvent({ t: 'assistant', text: 'Two threads.', threads: ['Fix login', 'Write the payment tests for the bank gateway and the store checkout page'] });
      onEvent({ t: 'thread', id: 't1', title: 'Fix login', state: 'working', sid: null });
      onEvent({ t: 'thread', id: 't2', title: 'Write the payment tests for the bank gateway and the store checkout page', state: 'question', sid: 'x2' })`);
    await check("chat");
    await page.locator("#chat-model").click();
    await page.waitForTimeout(200);
    await check("model menu");
    await page.locator("#chat-model").click();  // closes it
    await expect(page.locator("#chat-model")).toHaveAttribute("aria-expanded", "false");
    await page.locator("#btn-usage").click();
    // in a chat the header button opens the chat's account menu (#acct-pop), elsewhere the usage panel (#usage-pop)
    const acct = page.locator("#acct-pop:not([hidden]), #usage-pop:not([hidden])");
    await expect(acct).toHaveCount(1);
    await check("account panel");
    await page.locator("#btn-usage").click();  // closes it
    await expect(acct).toHaveCount(0);
    await page.locator("#task-strip .task-chip").click();
    // a wide screen shows the threads column beside the chat (CON-162); a narrow one the popover
    await expect(page.locator("#threads-pop:not([hidden]), #threads-col:not([hidden])")).toHaveCount(1);
    await check("threads panel");
    await page.keyboard.press("Escape");
    await page.evaluate(() => { location.hash = "#term"; });
    await page.waitForTimeout(300);
    await check("terminal");
    for (const p of SET_PAGES) {
      await page.evaluate((x) => { location.hash = "#settings/" + x; }, p);
      await expect(page.locator("#card-" + p)).toBeVisible();
      await check("settings/" + p);
    }
    if (width < 800) {
      await page.evaluate(() => { location.hash = "#settings"; });
      await expect(page.locator("#set-home .set-menu")).toBeVisible();
      await check("settings list");
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}
