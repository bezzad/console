// Rules: CON-137, CON-573, CON-600, CON-601, CON-603, CON-604, CON-605, CON-624, CON-625
// c31: a chat opens at its last message, older pages come in above on scrolling up, and nothing grows under the reader. The
// history is a made-up chat behind the console's own answers: pages of 20 with a cursor, slow when a test asks for it.
import { expect, test, type Page, type Route } from "@playwright/test";
import { projects } from "./session-fixture";

const SID = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", OTHER = "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee", PAGE = 20;
const THREAD = "aaaaaaa2-bbbb-cccc-dddd-eeeeeeeeeeee";
const T0 = Date.parse("2026-12-01T08:00:00Z") / 1000;
type Item = Record<string, unknown>;
const list = (page: Page) => page.locator("#messages");
const gap = (page: Page) => list(page).evaluate((b) => b.scrollHeight - b.scrollTop - b.clientHeight);
const onEnd = (page: Page) => expect.poll(() => gap(page)).toBeLessThanOrEqual(2);
const words = (n: number) => Array.from({ length: 1 + (n * 7) % 5 }, (_, i) => `Line ${i} of it with a few plain words to read.`).join("\n\n");
/** Message n of a chat: the owner's on even places, an answer with a tool step before it on odd ones; a new day each 14. */
const message = (n: number, name = "M"): Item[] => {
  const at = T0 + Math.floor(n / 14) * 86400 + (n % 14) * 60, text = `${name}${n}. ${words(n)}`;
  return n % 2 ? [{ kind: "tool", id: name + n, name: "Bash", summary: "echo", input: { command: "echo" } }, { kind: "result", id: name + n, text: "out" },
    { kind: "assistant", text, at }, { kind: "done", ms: 1000, tokens: 5000, at }] : [{ kind: "user", text, at }];
};
const trace = () => {
  const w = window as any, log: any[] = w.__log = [], t0 = performance.now();
  const say = (...x: any[]) => log.push([Math.round(performance.now() - t0), ...x]);
  const hook = () => {
    const box = document.querySelector("#messages") as any; if (!box || box.__h) return; box.__h = true;
    const d = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")!;
    Object.defineProperty(box, "scrollTop", { configurable: true, get() { return d.get!.call(this); }, set(v) {
      const was = d.get!.call(this); d.set!.call(this, v);
      say("set", was, v, d.get!.call(this), (new Error().stack || "").split("\n").slice(1, 6).map((l) => l.replace(/https?:.*\//, "").replace(/\?.*?:/, ":")).join("<")); } });
    box.addEventListener("scroll", () => say("scroll", d.get!.call(box), box.scrollHeight - box.clientHeight), { capture: true });
    new ResizeObserver(() => say("size", box.clientHeight)).observe(box);
    let last = "";
    const look = () => {
      let held = "?"; try { held = w.eval("chatScroll").save(true) ? "HELD" : "follow"; } catch { /* not there yet */ }
      const now = [d.get!.call(box), box.scrollHeight, box.clientHeight, (document.querySelector("#task-strip") as any)?.offsetHeight, (document.querySelector("#composer") as any)?.offsetHeight, held].join(" ");
      if (now !== last) { last = now; say("frame", now); } requestAnimationFrame(look);
    };
    look();
  };
  new MutationObserver(hook).observe(document, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => document.fonts.addEventListener("loadingdone", (e: any) => say("fonts", e.fontfaces.map((f: any) => f.family).join())));
};
/** What the page asked and how it is answered. */
class Chat {
  asked: string[] = []; wait: (n: number, before: string) => number = () => 0; fail = 0; more: Item = {};
  held: Promise<void> | null = null; release = () => {}; bad: number[] = [];  // bad: the statuses of the next answers
  constructor(public size: number, public name = "M") {}
  answer(before: string | null) {
    const end = before ? Number(before.slice(1)) : this.size, from = Math.max(0, end - PAGE);
    const items = Array.from({ length: end - from }, (_, i) => message(from + i, this.name)).flat();
    return { session: {}, items, ...(before ? {} : { reactions: {}, taken: [], seq: 100, run: "r1", ...this.more }), ...(from ? { older: "c" + from } : {}) };
  }
  /** From now on no answer goes before release(). */
  hold() { this.held = new Promise((ok) => { this.release = () => { this.held = null; ok(); }; }); }
  async handle(route: Route) {
    const before = new URL(route.request().url()).searchParams.get("before"), n = this.asked.push(before || "");
    const json = this.answer(before), ms = this.wait(n, before || "");
    if (ms) await new Promise((r) => setTimeout(r, ms));
    if (this.held) await this.held;
    const bad = this.bad.shift();
    if (bad) { await route.fulfill({ status: bad, json: { error: "refused " + bad } }).catch(() => {}); return; }
    if (before && this.fail > 0) { this.fail--; await route.fulfill({ status: 500, json: { error: "down" } }).catch(() => {}); return; }
    await route.fulfill({ json }).catch(() => {});
  }
}
async function ready(page: Page, chats: Record<string, Chat>, lang = "en", theme = "light") {
  await page.addInitScript(([l, t]) => { localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", t); }, [lang, theme]);
  // A handoff refreshes the project again just before the page closes. Read the fixture once, before opening it.
  const state = await (await page.request.get("/console/api/state")).json();
  await page.route("**/console/api/state", route => route.fulfill({ json: { ...state, projects } }));
  await page.route("**/console/api/history*", (route) => {
    const chat = chats[new URL(route.request().url()).searchParams.get("sid")!];
    return chat ? chat.handle(route) : route.fulfill({ json: { session: {}, items: [] } });
  });
  await page.addInitScript(trace);
  await page.goto("/console/");
  await expect(page.locator(".tabs")).toBeVisible();
}
const start = (page: Page, sid = SID) => page.evaluate((id) => { (window as any).openSession({ id, cwd: "/work/dalan", project: "Dalan", title: "A long chat " + id[7], account: "pc", engine: "claude" }); }, sid);
const ev = (page: Page, e: object) => page.evaluate((x) => (window as any).onEvent(x), e);
/** The numbers of the messages in the list, in its order. */
const numbers = (page: Page, name = "M") => page.evaluate((k) => [...document.querySelectorAll("#messages .msg.user, #messages .msg.assistant")]
  .map((e) => Number(new RegExp(`(?:^|\\s)${k}(\\d+)\\. `).exec(e.textContent!)?.[1] ?? -1)), name);
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
/** The open chat's id, and the one that opens again after a reload. */
const kept = (page: Page) => page.evaluate(() => [(window as any).eval("S").sid, JSON.parse(localStorage.getItem("ac.last") || "{}").id]);
/** Scroll by px (up is negative) the way a hand does: with the wheel, or a finger on a phone. */
async function hand(page: Page, touch: boolean, px: number) {
  const b = (await list(page).boundingBox())!, x = b.x + b.width / 2, steps = Math.max(1, Math.round(Math.abs(px) / 40));
  if (!touch) {
    await page.mouse.move(x, b.y + b.height / 2);
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px / steps); await page.waitForTimeout(16); }
    return;
  }
  const y = px < 0 ? b.y + 40 : b.y + b.height - 40, cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) { await page.waitForTimeout(16); await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - px * i / steps }] }); }
  await page.waitForTimeout(120);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** What is read at the top of the view, and where it is. */
const read = (page: Page) => page.evaluate(() => {
  const top = document.querySelector("#messages")!.getBoundingClientRect().top;
  const el = [...document.querySelectorAll("#messages .msg.user, #messages .msg.assistant")].find((e) => e.getBoundingClientRect().top >= top)!;
  return { text: el.textContent!.slice(0, 12), y: el.getBoundingClientRect().top };
});
async function rested(page: Page) {
  let last = -1;
  await expect.poll(async () => { const now = await list(page).evaluate((b) => b.scrollTop), same = Math.abs(now - last) < 1; last = now; return same; }, { intervals: [150] }).toBe(true);
}
/** From now on every frame notes where the message at the top of the view is; the answer is how far it moved at most. */
const watch = (page: Page) => page.evaluate(() => {
  const box = document.querySelector("#messages")!, top = box.getBoundingClientRect().top;
  const el = [...box.querySelectorAll(".msg.user, .msg.assistant")].find((e) => e.getBoundingClientRect().bottom > top + 1)!;
  const at = el.getBoundingClientRect().top, w = window as any; w.__moved = 0; w.__on = true;
  const look = () => { if (!w.__on) return; w.__moved = Math.max(w.__moved, el.isConnected ? Math.abs(el.getBoundingClientRect().top - at) : 1e6); requestAnimationFrame(look); };
  look();
});
const moved = (page: Page) => page.evaluate(() => { const w = window as any; w.__on = false; return w.__moved as number; });

for (const kind of ["phone", "desktop"] as const) test.describe(kind, () => {
  const touch = kind === "phone";
  test.use(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : { viewport: { width: 1280, height: 800 } });

  for (const lang of ["en", "fa"]) test(`CON-600 a slow answer opens at the last message, and late parts keep it there, ${lang}`, async ({ page }) => {
    const chat = new Chat(120); chat.wait = () => 700;
    await ready(page, { [SID]: chat }, lang, lang === "fa" ? "dark" : "light");
    await start(page);
    await expect(list(page).locator(".msg.assistant").last()).toContainText("M119.");
    expect(await numbers(page)).toEqual(range(100, 120));
    await onEnd(page);
    await page.waitForTimeout(400);
    expect(chat.asked).toEqual([""]);  // nothing older by itself while the view is full
    await page.evaluate(() => { const el = document.querySelectorAll("#messages .msg.assistant")[8] as HTMLElement; el.append(Object.assign(document.createElement("div"), { style: "height:400px" })); });
    await onEnd(page);
    await ev(page, { t: "user", n: 101, text: "next" });
    await ev(page, { t: "assistant", n: 102, text: words(4) });
    await onEnd(page);
  });

  test("CON-603 an answer that does not fill the view brings the older page by itself", async ({ page }) => {
    const chat = new Chat(60);
    await ready(page, { [SID]: chat });
    await page.route("**/console/api/history*", async (route) => {
      if (new URL(route.request().url()).searchParams.get("before")) { await route.fallback(); return; }
      await route.fulfill({ json: { session: {}, items: message(59), older: "c59" } });
    });
    await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(39, 60));
    await onEnd(page);
  });

  for (const lang of ["en", "fa"]) test(`CON-603 scrolling up reads back to the start and the read line stays, ${lang} @webkit`, async ({ page, browserName }) => {
    test.slow();
    test.skip(browserName === "webkit" && touch, "a finger is sent through Chromium's own tools");
    const chat = new Chat(110); chat.wait = (_, before) => before ? 500 : 0;
    await ready(page, { [SID]: chat }, lang);
    await start(page); await expect.poll(() => numbers(page)).toEqual(range(90, 110)); await onEnd(page);
    for (let from = 90; from > 0; from = Math.max(0, from - PAGE)) {
      const asked = chat.asked.length;
      for (let i = 0; i < 40 && chat.asked.length === asked; i++) await hand(page, touch, -500);
      expect(chat.asked.length, "near the top the next page is asked for").toBe(asked + 1);
      await expect(page.locator("#messages .note.older")).toBeVisible();
      await rested(page); await watch(page);
      await expect.poll(async () => (await numbers(page))[0]).toBe(Math.max(0, from - PAGE));
      await page.waitForTimeout(250);
      expect(await moved(page), `the page before ${from}`).toBeLessThanOrEqual(1);
    }
    expect(await numbers(page)).toEqual(range(0, 110));
    expect(chat.asked).toEqual(["", "c90", "c70", "c50", "c30", "c10"]);
    await expect(page.locator("#messages .note.older")).toHaveCount(0);
    // as if it had been drawn in one go: one heading for each turn, one line for each day, each tool step finished
    const [heads, days] = await page.evaluate(() => [document.querySelectorAll("#messages .msg-head").length, [...document.querySelectorAll("#messages .time-sep")].map((e) => e.textContent)]);
    expect(heads).toBe(110);
    expect(days).toHaveLength(8); expect(new Set(days).size).toBe(8);
    await expect(page.locator("#messages .tool .st", { hasText: "…" })).toHaveCount(0);
    for (let i = 0; i < 4; i++) await hand(page, touch, -500);
    expect(chat.asked).toHaveLength(6);
  });

  test("CON-603 messages that come while an older page loads", async ({ page }) => {
    const chat = new Chat(60); chat.wait = (_, before) => before ? 900 : 0;
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await onEnd(page);
    await ev(page, { t: "state", busy: true });  // an answer runs: the start of the next one follows again (CON-441)
    for (let i = 0; i < 40 && chat.asked.length < 2; i++) await hand(page, touch, -500);
    await rested(page); await watch(page);
    await ev(page, { t: "user", n: 101, from: "console", text: "[Console thread] a report" });
    await ev(page, { t: "assistant", n: 102, text: "M60. new" });
    await expect.poll(() => numbers(page).then((x) => x.filter((n) => n >= 0))).toEqual(range(20, 61));
    await page.waitForTimeout(250);
    expect(await moved(page)).toBeLessThanOrEqual(1);
  });

  test("CON-603 a failed load can be tried again", async ({ page }) => {
    const chat = new Chat(40); chat.fail = 1;
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(20, 40)); await onEnd(page);
    for (let i = 0; i < 40 && chat.asked.length < 2; i++) await hand(page, touch, -500);
    const line = page.locator("#messages .note.older"), again = line.getByRole("button");
    await expect(again).toBeVisible();
    for (let i = 0; i < 2; i++) await hand(page, touch, -300);
    expect(chat.asked).toHaveLength(2);  // never by itself again and again
    await again.click();
    await expect.poll(() => numbers(page)).toEqual(range(0, 40));
    await expect(line).toHaveCount(0);
  });

  for (const slowFirst of [true, false]) test(`CON-604 two taps draw the chat once, the ${slowFirst ? "first" : "second"} answer late`, async ({ page }) => {
    const chat = new Chat(60); chat.wait = (n) => (n === 1) === slowFirst ? 700 : 300;
    await ready(page, { [SID]: chat });
    await start(page); await page.waitForTimeout(100); await start(page);
    await page.waitForTimeout(1100);
    expect(await numbers(page)).toEqual(range(40, 60));
    await onEnd(page);
  });

  test("CON-604 a late answer of another chat draws nothing", async ({ page }) => {
    const a = new Chat(60), b = new Chat(60, "B"); a.wait = () => 800; b.wait = () => 100;
    await ready(page, { [SID]: a, [OTHER]: b });
    await start(page); await page.waitForTimeout(50); await start(page, OTHER);
    await page.waitForTimeout(1200);
    expect(await numbers(page, "B")).toEqual(range(40, 60));
    expect(await page.evaluate(() => { const s = (window as any).eval("S"); return [s.sid, s.title, JSON.parse(localStorage.getItem("ac.last") || "{}").id]; })).toEqual([OTHER, "A long chat 1", OTHER]);
  });

  // The chat was carried to a new session (CON-101) while this page was away: it still asks for the id it knew
  test("CON-137 an old id opens the chat as it went on, and the page keeps the new id", async ({ page }) => {
    const chat = new Chat(60); chat.more = { session: { id: OTHER } };
    const joined: string[] = [], threads: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url()), id = u.searchParams.get("sid") || "";
      if (u.pathname.endsWith("/sse/chat")) joined.push(id);
      if (u.pathname.endsWith("/api/threads")) threads.push(id);
    });
    await ready(page, { [SID]: chat, [OTHER]: chat });
    await page.evaluate((key) => localStorage.setItem("ac.unsent", JSON.stringify({ key, text: "not sent yet", sent: "not sent yet", id: null, images: [] })), SID);
    await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await onEnd(page);
    await expect.poll(() => joined).toContain(OTHER);
    expect(joined).not.toContain(SID);
    await expect.poll(() => threads).toContain(OTHER);
    expect(threads).not.toContain(SID);
    expect(await kept(page)).toEqual([OTHER, OTHER]);
    await expect(page.locator("#input")).toHaveValue("not sent yet");  // what waited for the old id is still this chat's
  });

  test("CON-137 CON-573 returning at 23:07 shows the messages after the 18:39 limit on every opening", async ({ page }) => {
    await page.clock.setFixedTime(await page.evaluate(() => new Date("2026-12-29T23:07:00").getTime()));
    const chat = new Chat(60);
    await ready(page, { [SID]: chat, [OTHER]: chat });
    const at = await page.evaluate(() => new Date().setHours(18, 39, 0, 0) / 1000);
    const items: Item[] = [...chat.answer(null).items,
      { kind: "notice", limit: true, at, reset: at + 3 * 3600 + 31 * 60, text: "5-hour limit" },
      { kind: "done", at, ms: 4000, tokens: 89000 }];
    chat.more = { session: { id: SID }, items };
    await start(page);
    const reset = list(page).getByText("Today 18:39 · This usage limit has since reset.", { exact: true });
    await expect(reset).toBeInViewport();
    await onEnd(page);
    const later = at + 4 * 3600 + 23 * 60;
    items.push({ kind: "carried", account: "work", at: later },
      { kind: "user", text: "ادامه بده", at: later + 1 }, { kind: "assistant", text: "Continuing.", at: later + 2 },
      { kind: "user", text: "چخبر", at: later + 3 }, { kind: "assistant", text: "Latest reply.", at: later + 4 });
    chat.more = { session: { id: OTHER }, items };
    for (const sid of [SID, SID, OTHER]) {
      await start(page, sid);
      await expect(reset).toHaveCount(1);
      await expect(list(page).locator(".msg.user").last()).toContainText("چخبر");
      await expect(list(page).locator(".msg.assistant").last()).toContainText("Latest reply.");
      await onEnd(page);
      await expect(list(page).locator(".msg.assistant").last()).toBeInViewport();
      expect(await kept(page)).toEqual([OTHER, OTHER]);
    }
  });

  for (const first of ["state", "init"]) test(`CON-137 a chat that moves while it is open is opened by its new id the next time (${first} first)`, async ({ page }) => {
    const chat = new Chat(60);
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60));
    await ev(page, { t: "carried", n: 101, from: SID, account: "pc", chars: 34000 });
    expect(await page.evaluate(() => (window as any).eval("chatQuery().sid"))).toBe(SID);
    const moved = [{ t: "state", n: 102, sid: OTHER, busy: true }, { t: "init", n: 103, sid: OTHER }];
    for (const e of first === "state" ? moved : [{ ...moved[1], n: 102 }, { ...moved[0], n: 103 }]) await ev(page, e);
    expect(await kept(page)).toEqual([OTHER, OTHER]);
    expect(chat.asked).toEqual([""]);  // the list is already right: nothing is read or drawn again
    // Codex to Claude moves with no line of its own: only the state has another id
    await ev(page, { t: "state", n: 104, sid: SID, busy: true });
    expect(await kept(page)).toEqual([SID, SID]);
  });

  for (const up of [false, true]) test(`CON-605 many missed events are one update at the end, ${up ? "scrolled up" : "at the end"}`, async ({ page }) => {
    const chat = new Chat(60);
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await onEnd(page);
    if (up) { await hand(page, touch, -400); await rested(page); expect(await gap(page)).toBeGreaterThan(100); }
    await page.evaluate(() => {
      const w = window as any; w.__drawn = 0;
      new MutationObserver(() => { w.__drawn++; }).observe(document.querySelector("#messages")!, { childList: true });
    });
    await ev(page, { t: "hello", last: 160, lost: 0, run: "r1", back: 60 });
    for (let i = 0; i < 60; i++) { await ev(page, i % 2 ? { t: "assistant", n: 101 + i, text: `M${60 + i}. ${words(i)}` } : { t: "user", n: 101 + i, text: `M${60 + i}. ${words(i)}` }); if (i % 10 === 0) await page.waitForTimeout(20); }
    await expect.poll(async () => (await numbers(page)).at(-1)).toBe(119);
    expect(await numbers(page)).toEqual(range(40, 120));
    await onEnd(page);
    expect(await page.evaluate(() => (window as any).__drawn)).toBe(1);
  });

  test("CON-605 a break while the reader reads the running answer keeps the place", async ({ page }) => {
    const chat = new Chat(60);
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await onEnd(page);
    await ev(page, { t: "user", n: 101, text: "M60. go" }); await ev(page, { t: "state", busy: true });
    await ev(page, { t: "assistant", n: 102, text: "M61. " + words(3) }); await onEnd(page);
    await hand(page, touch, -400); await rested(page); await watch(page);
    await ev(page, { t: "hello", last: 122, lost: 0, run: "r1", back: 20 });
    for (let i = 0; i < 20; i++) await ev(page, { t: "assistant", n: 103 + i, text: `M${62 + i}. ${words(i)}` });
    await expect.poll(async () => (await numbers(page)).at(-1)).toBe(81);
    await page.waitForTimeout(250);
    expect(await moved(page)).toBeLessThanOrEqual(1);
  });

  test("CON-604 a chat drawn again during an answer keeps a place on an older page", async ({ page }) => {
    const chat = new Chat(100);
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(80, 100)); await onEnd(page);
    await ev(page, { t: "state", busy: true });
    const onOlder = async () => Number(/M(\d+)\. /.exec((await read(page)).text)?.[1] ?? 99) < 78;
    // the hand rests between two moves: an older page goes in only while nothing moves (CON-441)
    for (let i = 0; i < 40 && !await onOlder(); i++) { await hand(page, touch, -500); await page.waitForTimeout(300); }
    await rested(page); await page.waitForTimeout(300);
    expect(await onOlder(), "the reader is on an older page").toBe(true);
    const was = await read(page);
    chat.more = { seq: 900, run: "r1" }; chat.wait = () => 200;
    const empty = page.evaluate(() => new Promise<boolean>((ok) => {  // the old list stays until the new one is there
      const box = document.querySelector("#messages")!, end = performance.now() + 1500;
      const look = () => { if (box.childElementCount < 10) ok(true); else if (performance.now() > end) ok(false); else requestAnimationFrame(look); };
      look();
    }));
    await ev(page, { t: "hello", last: 900, lost: 800, run: "r1", back: 0 });
    expect(await empty).toBe(false);
    await expect.poll(async () => { const now = await read(page); return now.text === was.text && Math.abs(now.y - was.y) <= 2; }).toBe(true);
    const all = await numbers(page);
    expect(all).toEqual(range(all[0], 100));
  });

  for (const how of ["the app comes back", "another tab of the page"]) test(`CON-605 ${how}: the last message shows`, async ({ page }) => {
    const chat = new Chat(60);
    await ready(page, { [SID]: chat }); await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await onEnd(page);
    await hand(page, touch, -500); await rested(page);
    expect(await gap(page)).toBeGreaterThan(100);
    if (how.startsWith("the app")) await page.evaluate(() => {
      const say = (state: string) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state }); Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" }); document.dispatchEvent(new Event("visibilitychange")); };
      say("hidden"); say("visible");
    });
    else await page.evaluate(() => { (window as any).show("settings"); (window as any).show("chat"); });
    await onEnd(page);
  });

  /* ---- CON-624, CON-625: back from a thread that was open in the place of its main chat. The history answers only when a test says so. ---- */
  /** The main chat with one thread; main: its id as the console says it now. */
  async function withThread(page: Page, chat: Chat, { lang = "en", main = () => SID, more = {} as Record<string, Chat> } = {}) {
    if (!touch) await page.setViewportSize({ width: 1000, height: 800 });  // a wider screen has the thread beside its main chat
    await page.route("**/console/api/threads*", (route) => route.fulfill({ json: { main: main(), main_title: "A long chat 0", threads: [{ id: "t1", title: "Fix login", state: "working", sid: THREAD, tasks: [] }] } }));
    await ready(page, { [SID]: chat, [THREAD]: new Chat(30, "T"), ...more }, lang);
    await start(page);
    await expect.poll(() => numbers(page)).toEqual(range(40, 60)); await page.waitForTimeout(1500);
    const g = await gap(page);
    console.log(`DIAG ${lang} ${touch} gap=${g}`);
    if (g > 2) console.log("TRACE " + (await page.evaluate(() => (window as any).__log as any[][])).map((x) => x.join(" ")).join("\n  "));
    await onEnd(page);
  }
  async function toThread(page: Page) {
    await expect.poll(() => page.evaluate(() => (window as any).eval("S").threads.length)).toBe(1);
    await page.evaluate(() => { (window as any).openThread("t1"); });
    await expect.poll(() => numbers(page, "T")).toEqual(range(10, 30));
    await expect(page.locator("#btn-main")).toBeVisible();
  }
  const back = (page: Page) => page.locator("#btn-main").click();
  const last = (page: Page) => list(page).locator(".msg.user, .msg.assistant").last();
  /** Every frame from the moment the main chat is back: how often its last message was not in view. */
  const watchLast = (page: Page, sid = SID) => page.evaluate((id) => {
    const w = window as any, s = w.eval("S"), box = document.querySelector("#messages")!; w.__away = 0; w.__seen = 0;
    const look = () => {
      if (s.sid === id) {
        const el = [...box.querySelectorAll(".msg.user, .msg.assistant")].at(-1)?.getBoundingClientRect(), view = box.getBoundingClientRect();
        w.__seen++; if (!el || el.top >= view.bottom || el.bottom > view.bottom + 60 || el.bottom <= view.top) w.__away++;
      }
      requestAnimationFrame(look);
    };
    look();
  }, sid);
  const away = (page: Page) => page.evaluate(() => { const w = window as any; return [w.__seen > 5, w.__away]; });

  for (let i = 0; i < 12; i++) for (const lang of ["en", "fa"]) test(`DIAG first opening ${i} ${lang} @webkit`, async ({ page }) => { await withThread(page, new Chat(60), { lang }); });
  for (const lang of ["en", "fa"]) test(`CON-624 CON-625 back from a thread the last messages show before a slow history answers, ${lang} @webkit`, async ({ page, browserName }) => {
    const chat = new Chat(60);
    await withThread(page, chat, { lang });
    await ev(page, { t: "user", n: 101, text: "M60. said live" });  // newer than what the page read
    await page.locator("#input").fill("not sent yet");
    await toThread(page);
    chat.size = 64; chat.more = { seq: 200, run: "r1" }; chat.hold();
    await watchLast(page);
    await back(page);
    await expect.poll(() => chat.asked.length).toBe(2);
    await expect(last(page)).toContainText("M60. said live"); await expect(last(page)).toBeInViewport();
    expect(await numbers(page)).toEqual(range(40, 61)); await onEnd(page);
    expect(await numbers(page, "T").then((x) => x.filter((n) => n >= 0))).toEqual([]);
    await page.waitForTimeout(400);
    expect(chat.held, "the history has not answered yet").not.toBeNull();
    chat.release();
    await expect.poll(() => numbers(page)).toEqual(range(44, 64)); await onEnd(page);
    await page.waitForTimeout(300);
    expect(await away(page)).toEqual([true, 0]);
    expect(await numbers(page)).toEqual(range(44, 64));
    await expect(page.locator("#input")).toHaveValue("not sent yet");
    if (browserName === "webkit" && touch) return;  // a finger is sent through Chromium's own tools
    for (let i = 0; i < 40 && chat.asked.length < 3; i++) await hand(page, touch, -500);
    await expect.poll(() => numbers(page)).toEqual(range(24, 64));
    expect(chat.asked).toEqual(["", "", "c44"]);
  });

  for (const far of [false, true]) test(`CON-625 what is read before the history answers keeps its place, ${far ? "on an older page" : "on the last page"}`, async ({ page }) => {
    const chat = new Chat(60);
    await withThread(page, chat); await toThread(page);
    chat.size = 64; chat.more = { seq: 200, run: "r1" }; chat.hold();
    await back(page);
    await expect(last(page)).toContainText("M59.");
    for (let i = 0; i < (far ? 30 : 1); i++) await hand(page, touch, -500);
    await rested(page); await page.waitForTimeout(300);
    const was = await read(page), n = Number(/M(\d+)\. /.exec(was.text)![1]);
    if (far) expect(n).toBeLessThan(44); else expect(n).toBeGreaterThan(44);
    chat.release();
    await expect.poll(async () => (await numbers(page)).at(-1)).toBe(63);
    await page.waitForTimeout(300);
    const now = await read(page);
    expect(now.text).toBe(was.text); expect(Math.abs(now.y - was.y)).toBeLessThanOrEqual(2);
    expect(await numbers(page)).toEqual(range(far ? 24 : 44, 64));
  });

  for (const known of [true, false]) test(`CON-625 CON-137 the main chat moved meanwhile, ${known ? "and the thread knows its new id" : "and only the history knows it"}`, async ({ page }) => {
    const chat = new Chat(60); let id = SID;
    await withThread(page, chat, { main: () => id, more: { [OTHER]: chat } });
    if (known) id = OTHER;
    await toThread(page);
    chat.size = 66; chat.more = { session: { id: OTHER }, seq: 200, run: "r1" }; chat.hold();
    await back(page);
    await expect(last(page)).toContainText("M59."); await expect(last(page)).toBeInViewport();
    chat.release();
    await expect.poll(() => numbers(page)).toEqual(range(46, 66)); await onEnd(page);
    await expect(last(page)).toBeInViewport();
    expect(await kept(page)).toEqual([OTHER, OTHER]);
  });

  test("CON-624 CON-625 a history that fails is asked again, and one that is refused takes the kept messages away", async ({ page }) => {
    const chat = new Chat(60);
    await withThread(page, chat); await toThread(page);
    chat.size = 64; chat.more = { seq: 200, run: "r2" }; chat.bad = [500];
    await back(page);
    await expect.poll(() => chat.bad.length).toBe(0);
    expect(await numbers(page)).toEqual(range(40, 60));
    await ev(page, { t: "hello", last: 200, lost: 0, run: "r2" });  // the line is there again
    await expect.poll(() => numbers(page)).toEqual(range(44, 64)); await onEnd(page);
    await toThread(page);
    chat.bad = [403];
    await back(page);
    await expect(list(page)).toContainText("refused 403");
    expect((await numbers(page)).filter((n) => n >= 0)).toEqual([]);
  });

  test("CON-624 CON-474 the end of the sign-in forgets the kept messages, and no other chat gets them", async ({ page }) => {
    const chat = new Chat(60), other = new Chat(60, "B");
    await withThread(page, chat, { more: { [OTHER]: other } }); await toThread(page);
    other.hold(); await start(page, OTHER);
    await expect.poll(() => other.asked.length).toBe(1);
    expect(await list(page).textContent()).toBe("");
    other.release(); await expect.poll(() => numbers(page, "B")).toEqual(range(40, 60));
    await start(page); await expect.poll(() => numbers(page)).toEqual(range(40, 60));
    await toThread(page);
    await page.evaluate(() => {  // in the background the page waits with the login, but what it keeps goes at once
      const hide = (on: boolean) => { for (const [k, v] of [["hidden", on], ["visibilityState", on ? "hidden" : "visible"]] as const) Object.defineProperty(document, k, { configurable: true, get: () => v }); };
      hide(true); (window as any).leave(true); hide(false);
    });
    chat.hold(); const asked = chat.asked.length;
    await back(page);
    await expect.poll(() => chat.asked.length).toBe(asked + 1);
    expect(await list(page).textContent()).toBe("");
    chat.release(); await expect.poll(() => numbers(page)).toEqual(range(40, 60));
  });
});
