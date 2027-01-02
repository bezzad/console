// Rules: CON-61, CON-113, CON-317, CON-492, CON-493
// c7: a slow or broken line. The test server (passkey-gate.mjs) takes a message and loses its answer (mute), or loses the
// message itself (lose), as the console behind a bad line; what it took is what the AI would get.
import { expect, test, type Page } from "@playwright/test";

type Send = { id: string; text: string; images: string[]; instead?: string[] };
type World = { taken: Send[]; sends: Send[]; chats: Record<string, string>[]; streams: number };
const world = async (page: Page) => await (await page.context().request.get("/gate-control")).json() as World;
const change = (page: Page, to: Record<string, unknown>) => page.context().request.post("/gate-control", { data: to });
const texts = async (page: Page) => (await world(page)).taken.map(m => m.text);
const submit = (page: Page) => page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
const mine = (page: Page, text: string) => page.locator("#messages .msg.user").filter({ hasText: text });

let runs = 0;
const ONE = "{ id: 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee', cwd: '/work/arcane', title: 'Session one', project: 'ArcaneBot', engine: 'claude' }";
async function start(page: Page, chat = ONE) {
  await page.context().addCookies([{ name: "gate", value: `once${process.pid}-${++runs}`, url: "http://localhost:4173" }]);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await change(page, { echo: true });
  await page.goto("/console/#sessions");
  await expect(page.locator("#sessions")).toContainText("Session one");
  await page.evaluate("S.st.send_wait = 1");
  await open(page, chat);
}
async function open(page: Page, chat: string) {
  await page.evaluate(`openSession(${chat})`);
  await expect.poll(async () => (await world(page)).streams).toBeGreaterThan(0);
}
/** The page loads again on the list of sessions, and the owner opens the chat. */
async function reload(page: Page) {
  await page.evaluate("history.replaceState(null, '', '#sessions')");
  await page.reload();
  await expect(page.locator("#sessions")).toContainText("Session one");
  await open(page, ONE);
}
/** The owner sends a text on the bad line: the box is free at once. */
async function say(page: Page, text: string) {
  await page.locator("#input").fill(text);
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
}
const SLOW = { timeout: 10_000 };
const nothingWaits = (page: Page) => expect.poll(() => page.evaluate(() => localStorage.getItem("ac.unsent")), SLOW).toBe("null");

for (const [where, id] of [["main chat", "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee"], ["thread", "thread-492"]])
  for (const engine of ["claude", "codex"])
    test(`CON-113 CON-492 it had arrived, only its ack was lost: it is there once (${where}, ${engine})`, async ({ page }) => {
      await start(page, `{ id: '${id}', cwd: '/work/arcane', title: 'One', project: 'ArcaneBot', engine: '${engine}' }`);
      await change(page, { mute: true });
      await say(page, "put it first");
      await expect.poll(async () => (await world(page)).sends.length, SLOW).toBeGreaterThan(1);  // it goes again by itself
      await change(page, { mute: false });
      await expect(mine(page, "put it first")).toHaveCount(1, SLOW);
      await nothingWaits(page);
      await page.waitForTimeout(2500);
      expect(await texts(page)).toEqual(["put it first"]);
      await expect(mine(page, "put it first")).toHaveCount(1);
    });

test("CON-492 an ack that comes late never touches what the owner typed since", async ({ page }) => {
  await start(page);
  await change(page, { mute: true });
  await say(page, "first words");
  await expect.poll(async () => (await texts(page)).length).toBe(1);
  await page.locator("#input").fill("first words, and more");
  await change(page, { mute: false, drop: true });  // the line is back: the page connects again and hears what it missed
  await expect(mine(page, "first words")).toHaveCount(1, SLOW);
  await nothingWaits(page);
  await expect(page.locator("#input")).toHaveValue("first words, and more");
  await submit(page);
  await expect.poll(() => texts(page)).toEqual(["first words", "first words, and more"]);
});

test("CON-61 CON-113 messages sent on a dead line go in order when it is back, each once", async ({ page }) => {
  await start(page);
  await change(page, { lose: true });
  for (const text of ["fix it", "and test it", "then release it"]) await say(page, text);
  await expect.poll(async () => (await world(page)).sends.length, SLOW).toBeGreaterThan(1);
  expect(new Set((await world(page)).sends.map(m => m.text))).toEqual(new Set(["fix it"]));  // the others keep their turn
  await change(page, { lose: false });
  await expect.poll(() => texts(page), SLOW).toEqual(["fix it", "and test it", "then release it"]);
  await nothingWaits(page);
  await expect(page.locator("#messages .msg.user").filter({ hasText: /fix it|test it|release it/ })).toHaveText([/fix it/, /and test it/, /then release it/]);
});

test("CON-492 the same text twice on purpose is two messages, and a lost one goes after a reload", async ({ page }) => {
  await start(page);
  for (const n of [1, 2]) {
    await say(page, "go on");
    await expect(mine(page, "go on")).toHaveCount(n);
  }
  expect(await texts(page)).toEqual(["go on", "go on"]);
  await change(page, { lose: true });
  await say(page, "go on");
  await expect.poll(async () => (await world(page)).sends.length).toBeGreaterThan(2);
  await reload(page);
  await change(page, { lose: false });
  await expect.poll(() => texts(page), SLOW).toEqual(["go on", "go on", "go on"]);
  await nothingWaits(page);
  await expect(mine(page, "go on")).toHaveCount(3);
  expect(new Set((await world(page)).sends.map(m => m.id)).size).toBe(3);
});

test("CON-61 CON-113 with no connection at all the message goes by itself once it is back, with its quote", async ({ page }) => {
  await start(page);
  await page.route("**/console/sse/chat**", route => route.abort());
  await change(page, { drop: true });
  await page.evaluate("S.reply = { who: 'Claude', text: 'the first answer' }; drawReply()");
  await say(page, "why?");
  await expect(page.locator("#reply-bar")).toBeHidden();
  await page.waitForTimeout(1500);
  expect((await world(page)).sends).toEqual([]);
  await page.unroute("**/console/sse/chat**");
  await expect.poll(() => texts(page), SLOW).toEqual(["> Claude: the first answer\n\nwhy?"]);
  await nothingWaits(page);
});

test("CON-317 CON-493 the first message of a new chat waits for that chat", async ({ page }) => {
  await start(page, "{ cwd: '/work/arcane', project: 'ArcaneBot' }");
  const name = (await world(page)).chats.at(-1)!.new;
  await change(page, { lose: true });
  await say(page, "a new idea");
  await expect.poll(async () => (await world(page)).sends.length).toBeGreaterThan(0);
  await page.evaluate("goHome()");
  await expect(page.locator("#input")).toHaveValue("");
  await open(page, ONE);
  await change(page, { lose: false });
  await page.waitForTimeout(1500);
  expect(await texts(page)).toEqual([]);  // never in another chat
  await page.evaluate("openSession({ cwd: '/work/arcane', project: 'ArcaneBot' })");
  await expect.poll(() => texts(page), SLOW).toEqual(["a new idea"]);
  expect((await world(page)).chats.at(-1)!.new).toBe(name);
  expect(new Set((await world(page)).sends.map(m => m.id)).size).toBe(1);
  await nothingWaits(page);
});

test("CON-493 a new chat gives one name with each connection, another new chat another", async ({ page }) => {
  await start(page, "{ cwd: '/work/arcane', project: 'ArcaneBot' }");
  const names = async () => (await world(page)).chats.filter(q => !q.sid).map(q => q.new);
  await change(page, { drop: true });
  await expect.poll(async () => (await names()).length, { timeout: 10_000 }).toBe(2);
  const [first, again] = await names();
  expect(first).toMatch(/^[\w-]{8,64}$/);
  expect(again).toBe(first);
  await page.evaluate("openSession({ cwd: '/work/arcane', project: 'ArcaneBot' })");
  await expect.poll(async () => (await names()).length).toBe(3);
  expect((await names())[2]).not.toBe(first);
  await open(page, "{ id: 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee', cwd: '/work/arcane', title: 'Session one', project: 'ArcaneBot', engine: 'claude' }");
  await expect.poll(async () => (await world(page)).chats.at(-1)).toMatchObject({ sid: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", new: "" });
});
