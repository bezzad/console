// Rules: CON-466, CON-474, CON-475, CON-476
// m387: the passkey session ends while the console is open. The gate is the test server's (passkey-gate.mjs) and the login
// page and the browser's passkey are stand-ins: the passkey always answers (or is always cancelled).
import { expect, test, type Page } from "@playwright/test";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
type World = { taken: { id: string; text: string; images: string[] }[]; got: string[]; pages: number; logins: number; uploads: number; returns: string[]; streams: number };
const world = async (page: Page) => await (await page.context().request.get("/gate-control")).json() as World;
const change = (page: Page, to: Record<string, unknown>) => page.context().request.post("/gate-control", { data: to });

let runs = 0;
/** The console on a phone, behind the gate, with its chat "Session one" open. */
async function start(page: Page, { hash = "#sessions", chat = true, width = 390, cancel = false } = {}) {
  await page.context().addCookies([{ name: "gate", value: `w${process.pid}-${++runs}`, url: "http://localhost:4173" }]);
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(cancel => {
    localStorage.setItem("dalan.lang", "en");
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const credentials = { get: async () => {
      if (cancel) throw new DOMException("cancelled", "NotAllowedError");
      return { id: "cred1", rawId: bytes, type: "public-key", getClientExtensionResults: () => ({}),
        response: { authenticatorData: bytes, clientDataJSON: bytes, signature: bytes, userHandle: null } };
    } };
    Object.defineProperty(navigator, "credentials", { value: credentials, configurable: true });
  }, cancel);
  await page.goto("/console/" + hash);
  if (chat) {
    await page.locator("#sessions").getByText("Session one").first().click();
    await opened(page);
  }
  await page.evaluate("window.samePage = true");
}
const samePage = (page: Page) => page.evaluate("window.samePage === true");
/** The chat is on the screen with its history and a live stream. */
async function opened(page: Page) {
  await expect(page.locator("#messages")).toContainText("the first answer");
  await expect(page.locator("#input")).toBeVisible();
  await expect.poll(async () => (await world(page)).streams).toBeGreaterThan(0);
}
/** The page went to the passkey page by itself, once, and is back in the console. */
async function back(page: Page, timeout = 20_000) {
  await expect.poll(async () => (await world(page)).logins, { timeout }).toBe(1);
  await page.waitForURL(/\/console\//);
  expect((await world(page)).pages).toBe(1);
  expect((await world(page)).returns[0]).toMatch(/^\/console\//);
}
const submit = (page: Page) => page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
const attach = (page: Page) => page.locator("#file").setInputFiles({ name: "paste.png", mimeType: "image/png", buffer: PNG });
const tile = (page: Page) => page.locator("#attach .tile");
/** The box is empty and the console has the message once; a moment later too. */
async function takenOnce(page: Page, text: string) {
  await expect.poll(async () => (await world(page)).taken.map(m => m.text)).toEqual([text]);
  await expect(page.locator("#input")).toHaveValue("");
  await page.waitForTimeout(4000);  // send_wait is 3 s: a second try would come now
  expect((await world(page)).taken.map(m => m.text)).toEqual([text]);
}

test("CON-474 an idle chat goes to the passkey page by itself and comes back to the same chat", async ({ page }) => {
  await start(page);
  await change(page, { out: true });
  await back(page);
  await opened(page);
  expect(page.url()).toMatch(/\/console\/#chat$/);
});

for (const text of ["what is new?", "/status"]) test(`CON-474 CON-475 a message sent as the sign-in ends is taken once (${text})`, async ({ page }) => {
  await start(page);
  await change(page, { out: true });
  await page.locator("#input").fill(text);
  await submit(page);
  await back(page);
  await opened(page);
  await takenOnce(page, text);
});

test("CON-475 a message the console already had is not sent again after the login", async ({ page }) => {
  await start(page);
  await change(page, { mute: true });
  await page.locator("#input").fill("only once");
  await submit(page);
  await expect.poll(async () => (await world(page)).taken.length).toBe(1);
  await change(page, { out: true, mute: false });
  await back(page);
  await opened(page);
  await takenOnce(page, "only once");
  expect((await world(page)).got.filter(t => t === "send")).toHaveLength(1);
});

test("CON-474 a page in the background waits, and goes to the login when the owner is back", async ({ page }) => {
  await start(page);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await change(page, { out: true, drop: true });
  await page.waitForTimeout(8000);
  expect((await world(page)).pages).toBe(0);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { value: false, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await back(page, 5000);
  await opened(page);
});

test("CON-474 calls that hang after the phone slept do not keep the page from the login", async ({ page }) => {
  await start(page);
  await change(page, { out: true, hang: true });
  await page.locator("#input").fill("are you there?");
  await submit(page);
  await page.waitForTimeout(3000);
  await change(page, { hang: false });
  await back(page, 25_000);
  await opened(page);
  // the page may have given the message up before it left (send_wait, twice): then it waits in the box, else it is taken; never both or none
  const where = async () => [...(await world(page)).taken.map(m => "taken: " + m.text), ...[await page.locator("#input").inputValue()].filter(Boolean).map(text => "box: " + text)];
  await expect.poll(async () => (await where()).join()).toMatch(/^(taken|box): are you there\?$/);
  await page.waitForTimeout(4000);
  expect((await where()).join()).toMatch(/^(taken|box): are you there\?$/);
  if ((await world(page)).taken.length === 0) await submit(page);
  await takenOnce(page, "are you there?");
});

test("CON-475 typed text comes back to the box of the same chat, and nothing is sent", async ({ page }) => {
  await start(page);
  await page.locator("#input").fill("a long thought\nin two lines");
  await change(page, { out: true });
  await back(page);
  await opened(page);
  await expect(page.locator("#input")).toHaveValue("a long thought\nin two lines");
  expect((await world(page)).taken).toEqual([]);
  // kept for one trip only
  expect(await page.evaluate(() => localStorage.getItem("ac.trips"))).toMatch(/^(null|\{\})$/);
});

test("CON-475 typed text of a chat that has not begun comes back", async ({ page }) => {
  await start(page, { hash: "#chat", chat: false });
  await page.locator("#input").fill("a new chat");
  await change(page, { out: true });
  await back(page);
  await expect(page.locator("#input")).toHaveValue("a new chat");
});

test("CON-475 text is not lost when the phone closes the app on the passkey page", async ({ page, context }) => {
  await start(page, { cancel: true });
  await page.locator("#input").fill("still here");
  await change(page, { out: true });
  await expect.poll(async () => (await world(page)).pages, { timeout: 20_000 }).toBe(1);
  await page.close();
  await change({ context: () => context } as unknown as Page, { out: false });
  const again = await context.newPage();
  await again.goto("/console/");
  await expect(again.locator("#input")).toHaveValue("still here");
});

test("CON-466 CON-475 a photo in the box comes back and goes with the message", async ({ page }) => {
  await start(page);
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await page.locator("#input").fill("look");
  await change(page, { out: true });
  await back(page);
  await opened(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await expect(page.locator("#input")).toHaveValue("look");
  await submit(page);
  await takenOnce(page, "look");
  expect((await world(page)).taken[0].images).toEqual(["api/image?id=t1"]);
});

test("CON-466 CON-475 a photo on its way comes back, goes up after the login, and its held message goes once", async ({ page }) => {
  await start(page);
  await change(page, { stuck: true });
  await attach(page);
  await expect(tile(page).locator("img")).toBeVisible();
  await page.locator("#input").fill("with a photo");
  await submit(page);
  await expect(page.locator("#attach .attach-held")).toBeVisible();
  await change(page, { out: true, stuck: false });
  await back(page);
  await opened(page);
  await takenOnce(page, "with a photo");
  expect((await world(page)).taken[0].images).toEqual(["api/image?id=t1"]);
  await expect(page.locator("#attach")).toBeHidden();
});

test("CON-466 a browser that cannot keep files stays, with Sign in beside them", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await start(page);
  await change(page, { out: true });
  await attach(page);
  const line = page.locator("#attach .attach-state");
  await expect(line).toContainText("Sign in again to go on");
  await expect(line.locator("a.button")).toHaveAttribute("target", "_blank");
  await page.waitForTimeout(6000);
  expect(await samePage(page)).toBe(true);
  await expect(tile(page)).toHaveCount(1);
  await change(page, { out: false });  // signed in in the other tab, and back
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await expect(line).toHaveCount(0);
  expect(await samePage(page)).toBe(true);
});

test("CON-474 a stream that drops as the sign-in ends leads to the login", async ({ page }) => {
  await start(page);
  await change(page, { out: true, drop: true });
  await back(page, 8000);
  await opened(page);
});

test("CON-474 a call refused on the way to the login says so in words", async ({ page }) => {
  await start(page, { hash: "#settings/general", chat: false });
  await change(page, { out: true, slow: 2000 });
  expect(await page.evaluate(`api("/api/prefs", {}).catch(e => e.message)`)).toBe("Sign in again to go on");
  await back(page);
});

test("CON-474 a Settings page comes back after the login", async ({ page }) => {
  await start(page, { hash: "#settings/general", chat: false });
  await expect(page.locator("#card-general")).toBeVisible();
  await change(page, { out: true });
  await back(page);
  await expect(page.locator("#card-general")).toBeVisible();
  expect(page.url()).toMatch(/#settings\/general$/);
});

test("CON-474 CON-475 a thread's pane leads the whole page to the login, and its text comes back", async ({ page }) => {
  await start(page, { width: 1280 });
  await page.evaluate(`openPane({ sid: "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session two" })`);
  const pane = page.frameLocator("#thread-pane iframe").locator("#input");
  await pane.fill("for the thread");
  await page.locator("#view-chat #input").fill("for the main chat");
  await change(page, { out: true });
  await back(page);
  await expect(page.locator("#view-chat #input")).toHaveValue("for the main chat");
  await expect(pane).toHaveValue("for the thread");
});

test("CON-474 the page's own checks do not cancel a slow way to the login", async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  await change(page, { out: true, drop: true, slow: 7000 });
  await back(page, 45_000);
  await opened(page);
});

test("CON-474 a cancelled passkey stays on the passkey page, with no loop", async ({ page }) => {
  await start(page, { cancel: true });
  await change(page, { out: true });
  await page.waitForURL(/\/\.dalan\/passkey/, { timeout: 20_000 });
  await expect(page.locator("#go")).toBeEnabled();
  await page.waitForTimeout(6000);
  expect(await world(page)).toMatchObject({ pages: 1, logins: 0 });
});

test("CON-474 no connection and a stopped computer are not the end of the sign-in", async ({ page, context }) => {
  await start(page);
  await page.locator("#input").fill("not lost");
  await context.setOffline(true);
  await page.evaluate("checking = 0; checkPage()");
  await page.waitForTimeout(6000);
  await context.setOffline(false);
  for (const status of [502, 504, 500]) {
    await change(page, { status, drop: true });
    await page.evaluate("checking = 0; checkPage()");
    await page.waitForTimeout(4000);
  }
  await change(page, { status: 0 });
  await opened(page);
  expect(await samePage(page)).toBe(true);
  expect(await world(page)).toMatchObject({ pages: 0, logins: 0 });
  await expect(page.locator("#input")).toHaveValue("not lost");
});

test("CON-476 only the console's own cookie is over: no reload, and the message is taken once", async ({ page }) => {
  await start(page);
  await change(page, { old: true });
  await page.locator("#input").fill("after half a day");
  await submit(page);
  await takenOnce(page, "after half a day");
  expect(await samePage(page)).toBe(true);
  expect(await world(page)).toMatchObject({ pages: 0, logins: 0 });
});

test("CON-476 with no Dalan in front the page loads itself again and never asks for a passkey", async ({ page }) => {
  await start(page);
  await change(page, { alone: true });
  await expect(page.locator("body")).toContainText("console open", { timeout: 20_000 });
  expect(page.url()).toMatch(/\/console\//);
  expect((await world(page)).pages).toBe(0);
});

/** What this browser keeps for the way back from the login. */
const kept = (page: Page) => page.evaluate(async () => {
  const files = await new Promise<number>((ok, fail) => {
    const open = indexedDB.open("console-trip", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const count = open.result.transaction("files").objectStore("files").count();
      count.onsuccess = () => { open.result.close(); ok(count.result); };
    };
  });
  return { trips: Object.keys(JSON.parse(localStorage.getItem("ac.trips") ?? "{}")).length, files };
});

test("CON-475 after Sign out another open tab keeps nothing of its box", async ({ page, context }) => {
  await start(page, { cancel: true });
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await page.locator("#input").fill("private words");
  const other = await context.newPage();
  await other.route("**/console/api/logout", route => route.fulfill({ json: { next: "#signed-out" } }));
  await other.goto("/console/#settings");
  await other.locator("#btn-signout").click();
  await other.locator("dialog.modal button.danger").click();
  await expect(other).toHaveURL(/#signed-out$/);
  await other.close();
  await change(page, { out: true });
  await page.waitForURL(/\/\.dalan\/passkey/, { timeout: 20_000 });
  expect(await kept(page)).toEqual({ trips: 0, files: 0 });
});

test("CON-475 a box that waited a day is removed as the page opens", async ({ page }) => {
  await start(page, { chat: false });
  await kept(page);  // makes the store
  await page.evaluate(() => new Promise<void>(ok => {
    localStorage.setItem("ac.trips", JSON.stringify({ old: { at: Date.now() - 25 * 3600 * 1000, text: "private words", files: "f1" } }));
    const open = indexedDB.open("console-trip", 1);
    open.onsuccess = () => {
      const tx = open.result.transaction("files", "readwrite");
      tx.objectStore("files").put([], "f1");
      tx.oncomplete = () => { open.result.close(); ok(); };
    };
  }));
  expect(await kept(page)).toEqual({ trips: 1, files: 1 });
  await page.reload();
  await expect.poll(() => kept(page)).toEqual({ trips: 0, files: 0 });
});
