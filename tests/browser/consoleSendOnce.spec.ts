// Rules: CON-113, CON-492, CON-493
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
const failed = (page: Page) => page.locator("#toasts .toast.error").filter({ hasText: "was not sent" });

let runs = 0;
async function start(page: Page, chat = "{ id: 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee', cwd: '/work/arcane', title: 'Session one', project: 'ArcaneBot', engine: 'claude' }") {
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
/** The owner sends a text on the bad line, and the page gives it up. */
async function giveUp(page: Page, text: string) {
  await page.locator("#input").fill(text);
  await submit(page);
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "true");
  await expect(failed(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#input")).toHaveValue(text);
  await expect(page.locator("#messages")).not.toContainText("was not sent");
  await expect(page.locator("#messages .note.bad")).toHaveCount(0);
}

for (const [where, id] of [["main chat", "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee"], ["thread", "thread-492"]])
  for (const engine of ["claude", "codex"])
    test(`CON-113 CON-492 it had arrived, only its ack was lost: sent again it is there once (${where}, ${engine})`, async ({ page }) => {
      await start(page, `{ id: '${id}', cwd: '/work/arcane', title: 'One', project: 'ArcaneBot', engine: '${engine}' }`);
      await change(page, { mute: true });
      await giveUp(page, "put it first");
      expect(await texts(page)).toEqual(["put it first"]);
      await change(page, { mute: false });
      await submit(page);
      await expect(page.locator("#input")).toHaveValue("");
      await expect(mine(page, "put it first")).toHaveCount(1);
      await page.waitForTimeout(2500);  // send_wait is 1 s: another try would come now
      expect(await texts(page)).toEqual(["put it first"]);
      await expect(mine(page, "put it first")).toHaveCount(1);
    });

test("CON-492 an ack that comes late frees the box and takes the toast away", async ({ page }) => {
  await start(page);
  await change(page, { mute: true });
  await giveUp(page, "slow but there");
  await change(page, { mute: false, drop: true });  // the line is back: the page connects again and hears what it missed
  await expect(mine(page, "slow but there")).toHaveCount(1);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(failed(page)).toHaveCount(0);
  expect(await texts(page)).toEqual(["slow but there"]);
});

test("CON-492 a late ack never clears what the owner typed since", async ({ page }) => {
  await start(page);
  await change(page, { mute: true });
  await giveUp(page, "first words");
  await page.locator("#input").fill("first words, and more");
  await change(page, { mute: false, drop: true });
  await expect(mine(page, "first words")).toHaveCount(1);
  await expect(page.locator("#input")).toHaveValue("first words, and more");
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  expect(await texts(page)).toEqual(["first words", "first words, and more"]);
});

test("CON-492 changed after it was lost: only the new text goes, and the old id is withdrawn", async ({ page }) => {
  await start(page);
  await change(page, { lose: true });
  await giveUp(page, "fix it");
  await page.locator("#input").fill("fix it today");
  await submit(page);
  await expect(failed(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  await change(page, { lose: false });
  await page.locator("#input").fill("fix it now");
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(mine(page, "fix it now")).toHaveCount(1);
  const { taken, sends } = await world(page), idOf = (text: string) => sends.find(m => m.text === text)!.id;
  expect(taken.map(m => m.text)).toEqual(["fix it now"]);
  expect(sends.at(-1)!.instead).toEqual([idOf("fix it"), idOf("fix it today")]);
});

test("CON-492 changed after it had arrived: both are there, each once", async ({ page }) => {
  await start(page);
  await change(page, { mute: true });
  await giveUp(page, "fix it");
  await page.locator("#input").fill("and test it");
  await change(page, { mute: false });
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(mine(page, "and test it")).toHaveCount(1);
  await expect(mine(page, "fix it")).toHaveCount(1);
  expect(await texts(page)).toEqual(["fix it", "and test it"]);
});

test("CON-492 the same text twice on purpose is two messages", async ({ page }) => {
  await start(page);
  for (const n of [1, 2]) {
    await page.locator("#input").fill("go on");
    await submit(page);
    await expect(page.locator("#input")).toHaveValue("");
    await expect(mine(page, "go on")).toHaveCount(n);
  }
  expect(await texts(page)).toEqual(["go on", "go on"]);
  // and a third one that is lost comes back after a reload, although the chat has the same words
  await change(page, { lose: true });
  await giveUp(page, "go on");
  await page.reload();
  await expect(page.locator("#sessions")).toContainText("Session one");
  await open(page, "{ id: 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee', cwd: '/work/arcane', title: 'Session one', project: 'ArcaneBot', engine: 'claude' }");
  await expect(page.locator("#input")).toHaveValue("go on");
});

test("CON-492 after a reload the same text keeps its id", async ({ page }) => {
  await start(page);
  await change(page, { lose: true });
  await giveUp(page, "over a reload");
  await page.reload();
  await expect(page.locator("#sessions")).toContainText("Session one");
  await open(page, "{ id: 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee', cwd: '/work/arcane', title: 'Session one', project: 'ArcaneBot', engine: 'claude' }");
  await expect(page.locator("#input")).toHaveValue("over a reload");
  await change(page, { lose: false });
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  expect(new Set((await world(page)).sends.map(m => m.id)).size).toBe(1);
});

test("CON-492 after 'not sent' nothing goes by itself, and a reply keeps its quote", async ({ page }) => {
  await start(page);
  await page.route("**/console/sse/chat**", route => route.abort());  // no connection at all
  await change(page, { drop: true });
  await page.evaluate("S.reply = { who: 'Claude', text: 'the first answer' }; drawReply()");
  await page.locator("#input").fill("why?");
  await submit(page);
  await expect(failed(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#reply-bar")).toBeVisible();
  await page.unroute("**/console/sse/chat**");
  await expect.poll(async () => (await world(page)).streams, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect((await world(page)).sends).toEqual([]);
  await expect(page.locator("#input")).toHaveValue("why?");
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#reply-bar")).toBeHidden();
  expect(await texts(page)).toEqual(["> Claude: the first answer\n\nwhy?"]);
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
