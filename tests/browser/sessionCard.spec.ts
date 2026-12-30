// Rules: CON-191, CON-107, CON-108, CON-109, CON-110, CON-111, CON-93, CON-175
// The A3.1a session card in a real browser: rows, the project signature on the last row, PR badges and their tooltip,
// origin borders, one action, select mode, both languages and themes, phone to desktop. Screenshots go to
// test-results/session-card (CI keeps them as an artifact).
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, IDS, projects, sessions } from "./session-fixture";

type Lang = "en" | "fa";
type Theme = "light" | "dark";
const SHOTS = "test-results/session-card";

async function load(page: Page, lang: Lang, theme: Theme, size = { width: 375, height: 740 }, path = "/console/#sessions") {
  await page.setViewportSize(size);
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript(([l, th]) => {
    localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
  }, [lang, theme]);
  // every action on a session is answered here: the synthetic sessions are not on the test PC
  const sent: { url: string; body: any }[] = [];
  SENT.set(page, sent);
  await page.route("**/console/api/sessions/*", async route => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const body = req.postDataJSON(); sent.push({ url: req.url(), body });
    await route.fulfill({ json: req.url().endsWith("/bulk") ? { done: body.sids.length, failed: [] } : { ok: true } });
  });
  await page.route("**/console/api/state", async route => {
    const state = await (await route.fetch()).json(); state.projects = projects; await route.fulfill({ json: state });
  });
  await page.route("**/console/api/sessions", route => route.fulfill({ json: sessions(lang) }));
  await page.goto(path);
  if (path.endsWith("#sessions")) {
    await expect(page.locator("#sessions .sess").first()).toBeVisible();
    await page.evaluate(`S.sid = "${IDS.extOpen}"; renderSessions()`);   // the open session: made outside Dalan
    await expect(page.locator("#sessions .sess")).toHaveCount(6);        // CON-165: All leaves the archived ones out
    await page.evaluate(async () => { await document.fonts.ready; });
  }
}
/** CON-165: the Archived filter: only the archived chats. */
const archived = async (page: Page, n = 2) => { await page.locator("#btn-archived").click(); await expect(page.locator("#sessions .sess")).toHaveCount(n); };
const card = (page: Page, id: string) => page.locator(`#sessions .sess[data-sid="${id}"]`);
const SENT = new WeakMap<Page, { url: string; body: any }[]>();
const posts = async (page: Page) => [...(SENT.get(page) ?? [])];

/** Geometry of every card: the shared last row, the outer project icon, centred badges, nothing wider than its card. */
async function layout(page: Page, lang: Lang) {
  const problems = await page.evaluate((rtl) => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) out.push(`page scrolls sideways: ${doc.scrollWidth} > ${doc.clientWidth}`);
    for (const c of document.querySelectorAll<HTMLElement>("#sessions .sess")) {
      const id = c.dataset.sid, r = c.getBoundingClientRect();
      if (c.scrollWidth > c.clientWidth + 1) out.push(`${id}: card overflows`);
      const last = c.querySelector(".sess-row.last");
      if (!last || last !== [...c.querySelectorAll(".sess-row")].at(-1) || !last.querySelector(".sess-time")) out.push(`${id}: last row is not account and time`);
      const sigs = c.querySelectorAll(".sess-sig");
      if (sigs.length > 1 || (sigs.length && !c.querySelector(".sess-ai")!.contains(sigs[0]))) out.push(`${id}: project chip not in the chips row`);
      if (sigs.length) {
        const sig = sigs[0].getBoundingClientRect(), icon = sigs[0].querySelector(".proj-icon")!.getBoundingClientRect(), name = sigs[0].querySelector(".proj-name")!.getBoundingClientRect();
        if (rtl ? icon.right < name.right : icon.left > name.left) out.push(`${id}: project icon not before its name`);
        if (sig.left < r.left || sig.right > r.right) out.push(`${id}: project chip outside the card`);
        for (const b of c.querySelectorAll(".sess-badge")) { const x = b.getBoundingClientRect(); if (x.left < sig.right - 1 && x.right > sig.left + 1 && x.top < sig.bottom - 1 && x.bottom > sig.top + 1) out.push(`${id}: a badge overlaps the project chip`); }
      }
      const act = c.querySelector(".sess-act"), meta = c.querySelector(".sess-meta .sess-time");
      if (act && meta) { const a = act.getBoundingClientRect(), m = meta.getBoundingClientRect(); if (a.left < m.right - 1 && a.right > m.left + 1 && a.top < m.bottom - 1 && a.bottom > m.top + 1) out.push(`${id}: the actions cover the account line`); }
      for (const b of c.querySelectorAll(".sess-badge, .pr-badge")) {
        const box = b.getBoundingClientRect(), svg = b.querySelector("svg"), text = b.querySelector("bdi, .pr-num");
        for (const part of [svg, text]) if (part) {
          const p = part.getBoundingClientRect();
          if (Math.abs((p.top + p.bottom) / 2 - (box.top + box.bottom) / 2) > 1.5) out.push(`${id}: ${b.className} content off centre`);
        }
      }
      const title = c.querySelector(".sess-title") as HTMLElement;
      if (title.scrollHeight > title.clientHeight + 2) out.push(`${id}: title wraps`);
    }
    return out;
  }, lang === "fa");
  expect(problems).toEqual([]);
}

for (const lang of ["fa", "en"] as const) {
  for (const theme of ["dark", "light"] as const) {
    for (const size of [{ width: 375, height: 740 }, { width: 960, height: 900 }, { width: 320, height: 740 }, { width: 430, height: 900 }, { width: 740, height: 360 }]) {
      test(`CON-107 CON-109 card layout ${lang} ${theme} ${size.width}×${size.height}`, async ({ page }) => {
        await load(page, lang, theme, size);
        await layout(page, lang);
        await page.screenshot({ path: `${SHOTS}/sessions-${lang}-${theme}-${size.width}x${size.height}.png`, fullPage: true, animations: "disabled", caret: "hide" });
      });
    }
  }
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-107 CON-175 CON-191 rows: chat icon, state word, model and app chips, project chip, account and time, no id (${lang})`, async ({ page }) => {
    await load(page, lang, "light");
    const fa = lang === "fa";
    const badges = (id: string) => card(page, id).locator(".sess-ai .sess-badge");
    await expect(badges(IDS.wait)).toHaveText(["Opus 5.5", "ArcaneBot"]);         // CON-191, CON-442: the exact model, then the app
    await expect(badges(IDS.work)).toHaveText(["gemma4", fa ? "کنسول" : "Console"]);
    await expect(badges(IDS.locked)).toHaveText(["Claude", fa ? "سایر" : "Others"]);  // unknown model: its engine; unknown account left out
    await expect(card(page, IDS.work).locator(".sess-icon svg.icon-monitor")).toHaveCount(1);  // a local model: the monitor
    await expect(card(page, IDS.wait).locator(".sess-icon svg.icon-chat")).toHaveCount(1);     // else the chat icon
    await expect(card(page, IDS.wait).locator(".sess-state.wait")).toHaveText(fa ? "منتظر پاسخ شما" : "Waiting on you");
    await expect(card(page, IDS.work).locator(".sess-state")).toHaveText(fa ? "در حال کار" : "Working");
    await expect(card(page, IDS.limited).locator(".sess-state.limited")).toBeVisible();
    await expect(card(page, IDS.locked).locator(".sess-state.locked")).toBeVisible();
    await expect(card(page, IDS.idle).locator(".sess-state")).toHaveText(fa ? "آماده" : "Ready");  // CON-191: a chat at rest is Ready
    await expect(card(page, IDS.idle).locator(".sess-time")).toBeVisible();
    const old = [IDS.arch, IDS.arch2];  // CON-165: under the Archived filter
    for (const id of Object.values(IDS).filter(id => !old.includes(id))) await expect(card(page, id)).not.toContainText(id.slice(0, 8));
    // CON-175: the last line is the account, then the time; a card with no account has only its time
    await expect(card(page, IDS.wait).locator(".sess-meta .sess-time")).toContainText("bezzadkaccount");
    await expect(card(page, IDS.work).locator(".sess-meta .sess-time")).toContainText(fa ? "محلی" : "Local");
    await expect(card(page, IDS.locked).locator(".sess-meta .sess-time")).not.toContainText("·");
    await expect(card(page, IDS.wait).locator(".sess-sig")).toContainText("EasyKala");
    await expect(card(page, IDS.wait).locator(".sess-preview")).toContainText(fa ? "تست‌های پرداخت" : "payment tests");   // the last prompt, one line
    await expect(card(page, IDS.work).locator(".sess-preview")).toHaveCount(0);                                   // none known: no empty line
    // a long title is one line with its full text kept
    const title = card(page, IDS.wait).locator(".sess-title");
    await expect(title).toHaveAttribute("title", sessions(lang)[0].title);
    await archived(page);
    await expect(badges(IDS.arch)).toHaveText(["GPT-5", fa ? "کنسول" : "Console"]);
    await expect(card(page, IDS.arch).locator(".sess-state")).toHaveText(fa ? "بایگانی‌شده" : "Archived");
    for (const id of old) await expect(card(page, id)).not.toContainText(id.slice(0, 8));
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`CON-108 CON-93 a PR badge: number and icon, one colour for icon and border, the result only in a tooltip (${theme})`, async ({ page }) => {
    await load(page, "en", theme);
    const colours = await page.evaluate(() => {
      const probe = (v: string) => { const d = document.createElement("div"); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
      return { ok: probe("--ok"), danger: probe("--danger"), warn: probe("--warn"), brand: probe("--brand"), muted: probe("--muted") };
    });
    const look = await page.locator("#sessions .pr-badge").evaluateAll(list => list.map(b => ({
      text: (b as HTMLElement).innerText.trim(), cls: b.className, border: getComputedStyle(b).borderTopColor, width: getComputedStyle(b).borderTopWidth,
      icon: getComputedStyle(b.querySelector("svg")!).color,
    })));
    expect(look.length).toBe(6);
    for (const b of look) {
      expect(b.text).toMatch(/^PR\d+$/);            // no "passed" or "failed" beside the number
      expect(b.border).toBe(b.icon);
      expect(b.width).toBe("1px");
    }
    const tone = (n: number) => look.find(b => b.text === "PR" + n)!.border;
    expect([tone(392), tone(353), tone(401), tone(377), tone(360)]).toEqual([colours.ok, colours.danger, colours.warn, colours.brand, colours.muted]);
    const icons = await page.locator("#sessions .pr-badge svg").evaluateAll(list => list.map(s => s.getAttribute("class")));
    expect(new Set(icons).size).toBe(6);            // passed, failed, running, merged, closed, no CI: each its own icon
  });
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-108 the tooltip shows on hover, focus and tap, never opening the card; tab order (${lang})`, async ({ page }) => {
    await load(page, lang, "dark");
    const c = card(page, IDS.wait), failed = c.locator(".pr-badge").first(), tip = failed.locator(".pr-tip");
    await expect(tip).toBeHidden();
    await failed.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(lang === "en" ? "CI failed" : "CI خطا داد");
    await page.mouse.move(1, 1);
    await expect(tip).toBeHidden();
    // keyboard: the card, then its PR badges, then Pin (CON-156), then its one main action
    await c.focus();
    await page.keyboard.press("Tab");
    await expect(failed).toBeFocused();
    await expect(tip).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(c.locator(".pr-badge").nth(1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(c.locator(".sess-act .icon-btn.pin")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(c.locator(".sess-act .icon-btn:not(.pin)")).toBeFocused();
    const ring = await c.locator(".sess-act .icon-btn:not(.pin)").evaluate(el => getComputedStyle(el).outlineStyle);
    expect(ring).not.toBe("none");
    // tap: the tooltip, and the card neither opens nor gets selected
    await failed.click();
    await expect(tip).toBeVisible();
    await expect(failed).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#view-sessions")).toBeVisible();
    await expect(page.locator("#sel-bar")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    // a long press on the badge is not a select either
    const at = (await failed.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await expect(page.locator("#sel-bar")).toBeHidden();
    // the PR target is 40 px tall
    const target = await failed.evaluate(el => { const s = getComputedStyle(el, "::before"); const b = el.getBoundingClientRect(); return b.height - 2 * parseFloat(s.top); });
    expect(target).toBeGreaterThanOrEqual(40);
    // Enter on the card opens it; its chat bar keeps the PR links to GitHub, same colour rule
    await c.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#view-sessions")).toBeHidden();
    const links = page.locator("#chat-prs a.button.pr-badge");
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href", "https://github.com/o/r/pull/353");
    await expect(links.first()).toHaveAttribute("target", "_blank");
    const same = await links.evaluateAll(list => list.every(a => getComputedStyle(a).borderTopColor === getComputedStyle(a.querySelector("svg")!).color));
    expect(same).toBe(true);
    await expect(links.first()).toHaveText("PR353");
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`CON-110 origin: --line for Dalan, --text for outside, a --brand ring when also open, gray archived (${theme})`, async ({ page }) => {
    await load(page, "fa", theme);
    const v = await page.evaluate(() => {
      const probe = (p: string, v: string) => { const d = document.createElement("div"); (d.style as any)[p] = `var(${v})`; document.body.append(d); const c = getComputedStyle(d)[p as any]; d.remove(); return c; };
      return { text: probe("color", "--text"), line: probe("color", "--line"), brand: probe("color", "--brand"), surface2: probe("backgroundColor", "--surface-2") };
    });
    const style = (id: string) => card(page, id).evaluate(el => { const s = getComputedStyle(el); return { border: s.borderTopColor, shadow: s.boxShadow, bg: s.backgroundColor }; });
    expect((await style(IDS.wait)).border).toBe(v.text);                 // made outside Dalan
    expect((await style(IDS.work)).border).toBe(v.line);                 // made by Dalan
    expect((await style(IDS.idle)).border).toBe(v.line);                 // unknown: not guessed
    const open = await style(IDS.extOpen);
    expect(open.border).toBe(v.text);
    expect(open.shadow).toContain(v.brand);
    await expect(card(page, IDS.extOpen)).toHaveAttribute("role", "button"); // external alone never locks
    // the locked card: not a button, no action, nothing happens on a tap
    const locked = card(page, IDS.locked);
    await expect(locked).not.toHaveAttribute("role", "button");
    await expect(locked).not.toHaveAttribute("tabindex", "0");
    await expect(locked.locator(".sess-act")).toHaveCount(0);
    await locked.click();
    await expect(page.locator("#view-sessions")).toBeVisible();
    await archived(page);
    expect((await style(IDS.arch)).bg).toBe(v.surface2);
    expect((await style(IDS.arch2)).border).toBe(v.text);                // archived and external: both
  });
}

test("CON-111 one action: Archive on a card, Delete (asks first) once archived; never Unarchive", async ({ page }) => {
  await load(page, "en", "light");
  await expect(page.locator("#sessions .icon-btn[aria-label='Unarchive'], #sessions .icon-btn[aria-label='More']")).toHaveCount(0);
  await expect(card(page, IDS.work).locator(".sess-act .icon-btn:not(.pin)")).toHaveAttribute("aria-label", "Archive");
  await card(page, IDS.work).locator(".sess-act .icon-btn:not(.pin)").click();
  await expect.poll(async () => (await posts(page)).map(p => [p.url.split("/api/")[1], p.body])).toEqual([["sessions/archive", { sid: IDS.work, archived: true }]]);
  await expect(page.locator("#view-sessions")).toBeVisible();          // the action does not open the card
  // Delete: Cancel keeps it, Delete removes it
  await archived(page, 3);  // the one just archived is there too
  await expect(card(page, IDS.arch).locator(".sess-act .icon-btn:not(.pin)")).toHaveAttribute("aria-label", "Delete");
  await card(page, IDS.arch).locator(".sess-act .icon-btn:not(.pin)").click();
  await expect(page.locator("dialog.modal")).toBeVisible();
  await page.locator("dialog.modal button:not(.danger)").first().click();
  expect((await posts(page)).some(p => p.url.includes("remove"))).toBe(false);
  await card(page, IDS.arch).locator(".sess-act .icon-btn:not(.pin)").click();
  await page.locator("dialog.modal button.danger").click();
  await expect.poll(async () => (await posts(page)).filter(p => p.url.includes("remove")).map(p => p.body.sid)).toEqual([IDS.arch]);
});

for (const lang of ["fa", "en"] as const) {
  test(`CON-111 CON-36 select mode: picked and unpicked boxes; Delete takes only archived, Archive only the others (${lang})`, async ({ page }) => {
    await load(page, lang, "dark");
    await page.locator("#btn-select").click();
    await expect(page.locator("#sessions .sess-act")).toHaveCount(0);          // no action while picking
    await card(page, IDS.work).locator(".sess-title").click();
    await expect(card(page, IDS.work)).toHaveClass(/picked/);
    await expect(card(page, IDS.work).locator(".sess-check")).toBeChecked();
    await expect(card(page, IDS.wait).locator(".sess-check")).toBeVisible();
    await expect(card(page, IDS.wait).locator(".sess-check")).not.toBeChecked();
    await expect(page.locator("#sel-delete")).toBeDisabled();                  // only a non-archived one picked
    await page.screenshot({ path: `${SHOTS}/select-${lang}-dark-375x740.png`, fullPage: true, animations: "disabled" });
    await page.locator("#sel-all").check();
    await page.locator("#sel-archive").click();
    await expect.poll(async () => (await posts(page)).filter(p => p.url.includes("bulk")).length).toBe(1);
    const arch = (await posts(page)).find(p => p.url.includes("bulk"))!.body;
    expect(arch.action).toBe("archive");
    expect(arch.sids).not.toContain(IDS.arch);
    expect(arch.sids).not.toContain(IDS.locked);
    expect(arch.sids).toContain(IDS.wait);
    await archived(page);                                                   // CON-165: the archived ones are under Archived
    await page.locator("#btn-select").click();
    await page.locator("#sel-all").check();
    await expect(page.locator("#sel-archive")).toBeDisabled();
    await page.locator("#sel-delete").click();
    await page.locator("dialog.modal button.danger").click();
    await expect.poll(async () => (await posts(page)).filter(p => p.url.includes("bulk")).length).toBe(2);
    const del = (await posts(page)).filter(p => p.url.includes("bulk"))[1].body;
    expect(del.action).toBe("remove");
    expect(del.sids.sort()).toEqual([IDS.arch, IDS.arch2].sort());
  });
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-191 a new general chat shows the empty state until its first message (${lang})`, async ({ page }) => {
    await load(page, lang, "dark", { width: 375, height: 740 }, "/console/#sessions");
    await page.locator("#btn-new").click();                                  // New chat, at the bottom of the column
    const empty = page.locator("#home .chat-empty");
    await expect(empty).toBeVisible();
    await expect(empty.locator("h1")).toHaveText(lang === "fa" ? "فضایی برای فکرکردن" : "A little room to think");
    await expect(page.locator("#home .time-sep")).toHaveText(lang === "fa" ? "امروز" : "Today");
    await expect(page.locator("#home .sess")).toHaveCount(0);                // no list of chats there: the list has them
    await page.evaluate(() => (window as any).add("hello", "msg user"));
    await expect(empty).toBeHidden();
    await expect(page.locator("#messages")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

for (const lang of ["fa", "en"] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`CON-66 CON-107 CON-129 the gallery shows the real session card, with no request (${lang}, ${theme})`, async ({ page }) => {
      await load(page, lang, theme, { width: 375, height: 740 }, "/console/#gallery");
      const cards = page.locator("#view-gallery .gallery-sessions .sess");
      await expect(cards).toHaveCount(7);
      await expect(page.locator("#view-gallery .sess.picked .sess-check")).toBeChecked();
      await expect(page.locator("#view-gallery .sess.ext.on")).toHaveCount(1);
      await expect(page.locator("#view-gallery .sess.arch .sess-act .icon-btn.danger")).toHaveCount(1);
      await page.locator("#view-gallery .sess .sess-act .icon-btn:not(.pin)").first().click();
      await page.locator("#view-gallery .sess").first().click();
      await expect(page.locator("#view-gallery")).toBeVisible();              // nothing opened
      expect(await posts(page)).toEqual([]);                                  // nothing sent
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.locator("#view-gallery .card").last().screenshot({ path: `${SHOTS}/gallery-${lang}-${theme}-375.png`, animations: "disabled" });
    });
  }
}
