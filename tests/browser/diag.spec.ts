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

test.describe.configure({ mode: "parallel" });
test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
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
for (let i = 0; i < 20; i++) for (const v of ["old", "new"]) test(`${v} ${i} @webkit`, async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: v === "old" ? "http://localhost:4174" : "http://localhost:4173", hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(); await page.addInitScript(trace);
  await page.route("**/console/api/threads*", (route) => route.fulfill({ json: { main: SID, main_title: "A long chat 0", threads: [{ id: "t1", title: "Fix login", state: "working", sid: THREAD, tasks: [] }] } }));
  await ready(page, { [SID]: new Chat(60) }); await start(page);
  await expect.poll(() => numbers(page)).toEqual(range(40, 60));
  await page.waitForTimeout(2500);
  const g = await gap(page), log = await page.evaluate(() => (window as any).__log);
  console.log(`DIAG ${v} ${i} gap=${g}`);
  if (g > 2 || i === 0) console.log(`TRACE ${v} ${i} ` + log.map((x: any) => x.join(" ")).join("\n  "));
  await ctx.close();
  expect(g).toBeLessThanOrEqual(2);
});
