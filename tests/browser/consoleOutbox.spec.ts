// Rules: CON-61, CON-113, CON-200, CON-273, CON-277, CON-317, CON-465, CON-492, CON-493, CON-617
import { expect, test, type Page } from "@playwright/test";

const sid = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
const project = "#projects .project-row[data-project=ArcaneBot]";
type Message = { text: string; id: string };
type World = { got: string[]; sends: Message[]; taken: Message[]; chats: { sid: string }[] };
const world = async (p: Page): Promise<World> => (await p.request.get("/gate-control")).json();
const change = (p: Page, data: object) => p.request.post("/gate-control", { data });
const bubble = (p: Page, text: string) => p.locator("#messages .msg.user").filter({ hasText: text });
const deliveries = async (p: Page) => (await world(p)).taken.map(m => m.text);
const shot = (p: Page, name: string) => p.screenshot({ path: `test-results/session-card/outbox-${name}-en.png`, animations: "disabled" });
let n = 0;

async function start(p: Page, options: object = {}) {
  await p.context().addCookies([{ name: "gate", value: `outbox${process.pid}-${++n}`, url: "http://localhost:4173" }]);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.addInitScript(() => { localStorage.setItem("dalan.lang", "en"); localStorage.setItem("dalan.theme", "light"); });
  await change(p, { echo: true, mains: { ArcaneBot: sid }, sendWait: 2, ...options });
  await p.goto("/console/#sessions");
  await expect(p.locator("#sessions")).toContainText("Session one");
  await p.locator('.tabs [data-view="projects"]').click();
  await p.locator(project).click();
  await expect.poll(async () => (await world(p)).chats.at(-1)?.sid).toBe(sid);
  await expect.poll(() => p.evaluate("S.ws?.readyState")).toBe(1);
}

async function press(p: Page, text: string) {
  await p.locator("#input").fill(text);
  await p.locator("#btn-send").click();
}

// Read in the same task as the button press. No locator retry can hide time spent waiting for the server.
async function immediate(p: Page, text: string) {
  await p.locator("#input").fill(text);
  const state = await p.locator("#btn-send").evaluate((b: HTMLButtonElement, words) => {
    const start = performance.now();
    b.click();
    const row = [...document.querySelectorAll("#messages .msg.user")].find(el => el.textContent!.includes(words));
    const input = document.querySelector<HTMLInputElement>("#input")!;
    return { ms: performance.now() - start, value: input.value, locked: input.readOnly || input.disabled || b.matches(".waiting,[aria-busy=true]"),
      visible: !!row?.getBoundingClientRect().height, status: row?.querySelector(".msg-wait")?.textContent?.trim() };
  }, text);
  console.log("Send synchronous state", state);
  expect(state).toMatchObject({ value: "", locked: false, visible: true, status: "Sending" });
  await expect(bubble(p, text)).toBeInViewport();
}

test("CON-113 CON-492 slow acknowledgement, reply and next draft @webkit", async ({ page }) => {
  await start(page, { mute: true });
  await page.evaluate("S.reply = { who: 'Console', text: 'the first answer' }; drawReply()");
  const text = "Check the checkout on iOS.";
  await immediate(page, text);
  await expect(page.locator("#reply-bar")).toBeHidden();
  await expect(bubble(page, text).locator(".reply-quote")).toContainText("the first answer");
  await shot(page, "sending");
  await page.locator("#input").fill("My next draft");
  await expect.poll(async () => (await world(page)).taken.length).toBe(1);
  await change(page, { mute: false, release: true });
  await expect(bubble(page, text).locator(".msg-wait")).toHaveCount(0);
  await expect(bubble(page, text)).toHaveCount(1);
  await expect(page.locator("#input")).toHaveValue("My next draft");
});

for (const engine of ["claude", "codex"]) test(`CON-113 CON-617 three sends during a ${engine} answer @webkit`, async ({ page }) => {
  await start(page, { mute: true, queue: engine === "codex" ? "answer" : "" });
  await page.evaluate(`onEvent({ t: 'state', busy: true, engine: '${engine}' })`);
  const words = ["Check the receipt.", "Try a discount code.", "Test the mobile app."];
  for (const text of words) await immediate(page, text);
  await change(page, { mute: false, release: true });
  await expect.poll(() => deliveries(page)).toEqual(words);
  const rows = page.locator("#messages .msg.user").filter({ hasText: /receipt|discount|mobile/ });
  await expect(rows).toHaveCount(3);
  await expect(rows).toContainText(words);
  if (engine === "codex") {
    await expect(rows.locator(".msg-wait")).toHaveText(words.map(() => "Queued · sends after this answer"));
    await shot(page, "queued");
  } else await expect(rows.locator(".msg-wait")).toHaveCount(0);
});

test("CON-61 open stream drops all sends, recovers without a second press @webkit", async ({ page }) => {
  await start(page, { lose: true, sendWait: 1 });
  await press(page, "One press");
  await expect.poll(async () => (await world(page)).sends.length).toBeGreaterThan(0);
  await change(page, { lose: false });
  await expect.poll(() => deliveries(page)).toEqual(["One press"]);
  const { chats, sends } = await world(page);
  expect(chats.length).toBeGreaterThan(1);
  expect(new Set(sends.map(m => m.id)).size).toBe(1);
  await expect(bubble(page, "One press")).toHaveCount(1);
  await expect(page.locator("#input")).toHaveValue("");
});

test("CON-61 waking a quiet chat probes once and replaces only a silent stream @webkit", async ({ page }) => {
  await start(page, { sendWait: 1 });
  await page.evaluate("window.dispatchEvent(new Event('online'))");
  await expect.poll(async () => (await world(page)).got.filter(t => t === "ping").length).toBe(1);
  await page.waitForTimeout(1200);  // the probe was answered, no periodic check or reconnect
  expect((await world(page)).chats).toHaveLength(1);
  await change(page, { lose: true });
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pageshow'))");
  await expect.poll(async () => (await world(page)).chats.length).toBe(2);
  expect((await world(page)).got.filter(t => t === "ping")).toHaveLength(2);
  expect(await deliveries(page)).toEqual([]);
});

for (const event of ["online", "visibilitychange", "pageshow"]) test(`CON-61 a silent chat recovers on ${event} before the timeout @webkit`, async ({ page }) => {
  await start(page, { lose: true, sendWait: 15 });
  await press(page, "Wake up");
  await expect.poll(async () => (await world(page)).sends.length).toBe(1);
  await change(page, { lose: false });
  await page.evaluate(name => (name === "visibilitychange" ? document : window).dispatchEvent(new Event(name)), event);
  await expect.poll(() => deliveries(page)).toEqual(["Wake up"]);
  await expect(bubble(page, "Wake up")).toHaveCount(1);
});

for (const before of [true, false]) test(`CON-200 CON-317 Projects and back ${before ? "before" : "after"} ack @webkit`, async ({ page }) => {
  await start(page, { mute: before });
  await press(page, "Please review the changes.");
  await expect.poll(async () => (await world(page)).taken.length).toBe(1);
  if (!before) await expect(page.locator("#input")).toHaveValue("");
  await page.locator("#btn-list").click();
  await expect(page.locator(project)).toBeVisible();
  await page.locator(project).click();
  await expect(bubble(page, "Please review")).toBeVisible();
  await change(page, { mute: false, release: true });
  await expect(bubble(page, "Please review").locator(".msg-wait")).toHaveCount(0);
  await expect(bubble(page, "Please review")).toHaveCount(1);
  expect(await deliveries(page)).toEqual(["Please review the changes."]);
});

test("CON-317 reload before delivery resumes in the right chat @webkit", async ({ page }) => {
  await start(page, { lose: true });
  await press(page, "Survive a reload");
  await expect.poll(async () => (await world(page)).sends.length).toBe(1);
  await change(page, { lose: false });
  await page.evaluate("history.replaceState(null, '', '#sessions')");
  await page.reload();
  await expect(page.locator("#sessions")).toContainText("Session one");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator(project).click();
  await expect.poll(() => deliveries(page)).toEqual(["Survive a reload"]);
  await expect(bubble(page, "Survive a reload")).toHaveCount(1);
  expect(new Set((await world(page)).sends.map(m => m.id)).size).toBe(1);
});

test("CON-492 lost ack, reconnect and history yield one bubble and one delivery @webkit", async ({ page }) => {
  await start(page, { mute: true });
  await press(page, "Arrived once");
  await expect.poll(async () => (await world(page)).taken.length).toBe(1);
  await change(page, { mute: false, drop: true });
  await expect.poll(async () => (await world(page)).chats.length).toBeGreaterThan(1);
  await expect(bubble(page, "Arrived once")).toHaveCount(1);
  await expect(bubble(page, "Arrived once").locator(".msg-wait")).toHaveCount(0);
  await page.evaluate("reloadChat()");
  await expect(bubble(page, "Arrived once")).toHaveCount(1);
  expect(await deliveries(page)).toEqual(["Arrived once"]);
});

test("CON-113 CON-492 explicit refusal stays until Try again @webkit", async ({ page }) => {
  await start(page, { refusal: "Account suspended" });
  const text = "Review the release notes.";
  await press(page, text);
  const row = bubble(page, text);
  await expect(row).toContainText("Not sent");
  await expect(row).toContainText("Account suspended");
  await shot(page, "refused");
  await page.locator("#input").fill("A separate draft");
  await change(page, { refusal: "" });
  await row.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => deliveries(page)).toEqual([text]);
  await expect(row).toHaveCount(1);
  await expect(row).not.toContainText("Not sent");
  await expect(page.locator("#input")).toHaveValue("A separate draft");
});

test("CON-317 an unsent message never enters the shared home box or the next session @webkit", async ({ page }) => {
  await start(page, { lose: true });
  await press(page, "Project only");
  await expect.poll(async () => (await world(page)).sends.length).toBe(1);
  await page.evaluate("goHome()");
  await expect(page.locator("#input")).toHaveValue("");
  await page.evaluate("openSession(S.sessions.find(s => s.title === 'Session two'))");
  await expect(page.locator("#messages")).not.toContainText("Project only");
  await expect(page.locator("#input")).toHaveValue("");
  await change(page, { lose: false });
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator(project).click();
  await expect.poll(() => deliveries(page)).toEqual(["Project only"]);
  await expect(bubble(page, "Project only")).toHaveCount(1);
});

test("CON-317 a previous version's unsent entry keeps its id and reply @webkit", async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem("ac.unsent", JSON.stringify({
    key, id: "legacy-id", text: "Why?", sent: "> Console: Original reply\n\nWhy?", images: [],
  })), sid);
  await start(page);
  await expect.poll(async () => (await world(page)).taken).toMatchObject([{ id: "legacy-id", text: "> Console: Original reply\n\nWhy?" }]);
  await expect(bubble(page, "Why?")).toHaveCount(1);
  await expect(page.locator("#input")).toHaveValue("");
});

test("CON-113 CON-493 first send in a general chat with no id yet @webkit", async ({ page }) => {
  await start(page, { mute: true });
  await page.evaluate("goHome()");
  await press(page, "Start a new chat");
  await expect.poll(() => deliveries(page)).toEqual(["Start a new chat"]);
  await expect(page.locator("#input")).toHaveValue("", { timeout: 1000 });
  await expect(bubble(page, "Start a new chat").locator(".msg-wait")).toHaveText("Sending");
  await immediate(page, "And another message");
  await change(page, { mute: false, release: true });
  await expect.poll(() => deliveries(page)).toEqual(["Start a new chat", "And another message"]);
});

test("CON-273 a summary accepts more than one send @webkit", async ({ page }) => {
  await start(page, { queue: "summary" });
  await page.evaluate("onEvent({ t: 'state', busy: true, clearing: true, queued: [] })");
  for (const text of ["First step", "Next step"]) {
    await immediate(page, text);
    await expect(bubble(page, text).locator(".msg-wait")).toContainText("Queued");
  }
  expect(await deliveries(page)).toEqual(["First step", "Next step"]);
});

test("CON-113 CON-465 a refused message returns after a reload, and its words when its photo is gone @webkit", async ({ page }) => {
  await start(page, { refusal: "A photo has expired" });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate("S.files = [{ name: 'shot.png', image: 'api/image?id=gone' }]; renderAttach()");
  await press(page, "Use the attached screenshot.");
  const row = bubble(page, "Use the attached");
  await expect(row.locator(".msg-wait.bad")).toContainText("Not sent · A photo has expired");
  expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
  await page.evaluate("history.replaceState(null, '', '#sessions')");
  await page.reload();
  await expect(page.locator("#sessions")).toContainText("Session one");
  await page.route("**/console/api/image?id=gone", route => route.fulfill({ status: 404, json: { error: "no such photo" } }));
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator(project).click();
  await expect(row.locator(".msg-wait.bad")).toContainText("Not sent · A photo has expired");
  const sends = (await world(page)).sends.length;
  // what is in the box stays; the refused one waits for an empty one
  await page.locator("#input").fill("A draft");
  await row.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#toasts")).toContainText("Attach it again");
  await expect(page.locator("#input")).toHaveValue("A draft");
  await expect(row).toHaveCount(1);
  await page.locator("#input").fill("");
  await row.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#input")).toHaveValue("Use the attached screenshot.");
  await expect(row).toHaveCount(0);
  expect((await world(page)).sends).toHaveLength(sends);  // never without its photo
});

test("CON-61 CON-113 a chat that was closed while idle opens again with the next message @webkit", async ({ page }) => {
  await start(page);
  await page.evaluate("onEvent({ t: 'closed', why: 'idle' })");
  await immediate(page, "Still there?");
  await expect.poll(() => deliveries(page)).toEqual(["Still there?"]);
  await expect(bubble(page, "Still there?").locator(".msg-wait")).toHaveCount(0);
  // one that cannot open here says so on each message, and Try again asks the console anew
  await page.evaluate("onEvent({ t: 'error', fatal: true, text: 'busy in a terminal' })");
  await press(page, "And now?");
  await expect(bubble(page, "And now?")).toContainText("Not sent · busy in a terminal");
  await bubble(page, "And now?").getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => deliveries(page)).toEqual(["Still there?", "And now?"]);
});

test("CON-277 a message on its way can be deleted, and never goes @webkit", async ({ page }) => {
  await start(page, { lose: true });
  for (const text of ["First", "Second"]) await press(page, text);
  await page.evaluate("deleteMsg([...document.querySelectorAll('#messages .msg.user')].find(m => m.textContent.includes('Second')))");
  await page.locator("dialog[open] .danger").click();
  await expect(bubble(page, "Second")).toHaveCount(0);
  await change(page, { lose: false });
  await expect.poll(() => deliveries(page)).toEqual(["First"]);
  await page.waitForTimeout(500);
  expect(await deliveries(page)).toEqual(["First"]);
});
