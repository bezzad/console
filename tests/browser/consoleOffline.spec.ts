// Rules: CON-38, CON-40, CON-626, CON-627, CON-628
// The installed app on a phone: after one good visit it opens from the phone. The lines that hang, drop or change their build half
// way are the test server's (passkey-gate.mjs), because the service worker's requests pass page.route by.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

type Asked = { name: string; status: number; size: number };
type World = { asked: Asked[]; homes: number; pages: number; logins: number; returns: string[]; build: string; old: boolean };
const world = async (page: Page) => await (await page.context().request.get("/gate-control")).json() as World;
const change = (page: Page, to: Record<string, unknown>) => page.context().request.post("/gate-control", { data: to });
const names = async (page: Page) => (await world(page)).asked.map(file => file.name);

test.use({ viewport: { width: 390, height: 800 } });
test.describe.configure({ timeout: 60_000 });

let runs = 0;
async function prepare(context: BrowserContext, to: Record<string, unknown> = {}) {
  await context.addCookies([{ name: "gate", value: `p${process.pid}-${test.info().project.name}-${++runs}`, url: "http://localhost:4173" }]);
  await context.addInitScript(() => {
    localStorage.setItem("dalan.lang", "en");
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const credentials = { get: async () => ({ id: "cred1", rawId: bytes, type: "public-key", getClientExtensionResults: () => ({}),
      response: { authenticatorData: bytes, clientDataJSON: bytes, signature: bytes, userHandle: null } }) };
    Object.defineProperty(navigator, "credentials", { value: credentials, configurable: true });
  });
  await context.request.post("/gate-control", { data: { sw: true, build: "a1", ...to } });
}
/** The builds the app keeps whole, the oldest first. */
const kept = (page: Page, base = "/console/") => page.evaluate(async base => {
  const url = new URL(base, location.origin).href, builds: string[] = [];
  for (const name of await caches.keys())
    if (name.startsWith("console-shell-v4:") && name.endsWith(":" + url) && await caches.match(url, { cacheName: name })) builds.push(name.split(":")[1]!);
  return builds;
}, base);
/** The one good visit. */
async function visited(page: Page, to: Record<string, unknown> = {}) {
  await prepare(page.context(), to);
  await page.goto("/console/");
  await expect.poll(() => kept(page), { timeout: 20_000 }).toEqual([to.build ?? "a1"]);
  return page;
}
/** The app closed and opened again. */
async function again(page: Page, hash = "#sessions") {
  const next = await page.context().newPage();
  await page.close();
  await next.goto("/console/" + hash, { waitUntil: "commit" });
  await expect(next.locator("nav.tabs")).toBeVisible({ timeout: 3000 });
  return next;
}
/** Every build a script or a style sheet of this page is from, and the page's own. */
const builds = (page: Page) => page.evaluate(() => {
  const style = getComputedStyle(document.documentElement), sheets = ["tokens", "controls", "console-tokens", "console-controls", "app", "vendor-xterm"];
  return [...new Set([document.querySelector<HTMLMetaElement>("meta[name=build]")!.content, ...(globalThis as any).builds,
    ...sheets.map(name => style.getPropertyValue(`--made-${name}-css`).trim())])];
});
const check = (page: Page) => page.evaluate("checking = 0; void checkPage()");
const mark = (page: Page) => page.evaluate("window.samePage = true");
const samePage = (page: Page) => page.evaluate("window.samePage === true");
const sessions = (page: Page) => page.locator("#sessions").getByText("Session one").first();

for (const [what, line] of [["hangs", { hang: true }], ["is down", { down: true }], ["gives only errors", { status: 502 }]] as const)
  test(`CON-626 CON-627 the app opens at once on a line that ${what}, and goes on by itself @webkit`, async ({ page }) => {
    await visited(page);
    await change(page, line);
    const app = await again(page);
    await expect(app.locator("#banner")).toContainText("Waiting for the connection", { timeout: 8000 });
    expect(await builds(app)).toEqual(["a1"]);
    await mark(app);
    await change(app, { hang: false, down: false, status: 0 });
    if (what === "hangs") await app.evaluate(() => { window.dispatchEvent(new Event("online")); });
    await expect(sessions(app)).toBeVisible({ timeout: 20_000 });
    await expect(app.locator("#banner")).toBeHidden();
    expect(await samePage(app)).toBe(true);
    expect(app.url()).toMatch(/\/console\/#sessions$/);
  });

test("CON-627 a tab and a message wait for the connection", async ({ page }) => {
  await visited(page);
  await change(page, { down: true });
  const app = await again(page, "#chat");
  await app.locator("#input").fill("for later");
  await app.locator("#btn-send").click();
  await app.locator('.tabs [data-view="chat"]').click();
  await expect(app).toHaveURL(/#sessions$/);
  await change(app, { down: false });
  await expect(sessions(app)).toBeVisible({ timeout: 20_000 });
  await expect(app.locator("#input")).toHaveValue("for later");
});

test("CON-626 the thread pane's address opens from the device too", async ({ page }) => {
  await visited(page);
  await change(page, { hang: true });
  const app = await page.context().newPage();
  await app.goto("/console/?pane=aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee&title=Session+two", { waitUntil: "commit" });
  await expect(app.locator("#input")).toBeVisible({ timeout: 3000 });
});

test("CON-626 CON-629 the first visit brings each file once", async ({ page }) => {
  await visited(page);
  const sent = (await world(page)).asked.filter(file => file.status === 200 && !["sw.js", "index.html"].includes(file.name)).map(file => file.name);
  expect(sent.filter((name, index) => sent.indexOf(name) !== index && name !== "speech-worker.js")).toEqual([]);  // the service worker itself imports that one
  expect(sent).toContain("fonts/JetBrainsMono-Bold.woff2");
});

test("CON-38 CON-626 a new build comes in the background, only what changed, and never under a draft @webkit", async ({ page }) => {
  await visited(page);
  await page.locator("#input").fill("my draft");
  await mark(page);
  await change(page, { build: "b2", asked: [] });
  await check(page);
  await expect(page.locator("#banner-reload")).toBeVisible({ timeout: 20_000 });
  expect(await kept(page)).toEqual(["a1", "b2"]);
  expect(await samePage(page)).toBe(true);
  await expect(page.locator("#input")).toHaveValue("my draft");
  const asked = await names(page);
  expect(asked).toContain("chat.js");
  expect(asked.filter(name => /woff2|svg/.test(name))).toEqual([]);
  await change(page, { hang: true });
  const app = await again(page);
  expect(await builds(app)).toEqual(["b2"]);
  await change(app, { hang: false });
  await app.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect.poll(() => kept(app), { timeout: 20_000 }).toEqual(["b2"]);  // the set before goes away at the next start
});

test("CON-38 an idle page reloads into the new build, from the device", async ({ page }) => {
  await visited(page);
  await change(page, { build: "b2" });
  await check(page);
  await expect.poll(() => builds(page).catch(() => []), { timeout: 20_000 }).toEqual(["b2"]);
  expect(await kept(page)).toContain("b2");
});

test("CON-38 CON-626 a build that cannot be kept still reaches the page through the banner", async ({ page }) => {
  await visited(page);
  await change(page, { build: "b2", bad: "chat.js" });
  await check(page);
  await page.locator("#banner-reload").click({ timeout: 20_000 });
  await expect.poll(() => builds(page).catch(() => []), { timeout: 20_000 }).toEqual(["b2"]);
  expect(await kept(page)).toEqual(["a1"]);
  expect(page.url()).toMatch(/\/console\/(#.*)?$/);
});

test("CON-626 a build that changes half way is never mixed @webkit", async ({ page }) => {
  await visited(page);
  await change(page, { build: "b2", turn: { at: "chat.js", build: "b3" } });
  const app = await again(page);
  await expect.poll(async () => (await world(app)).build, { timeout: 20_000 }).toBe("b3");
  await app.waitForTimeout(1000);
  expect(await kept(app)).toEqual(["a1"]);
  await change(app, { hang: true });
  const next = await again(app);
  expect(await builds(next)).toEqual(["a1"]);
  await change(next, { hang: false });
  await next.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect.poll(() => kept(next), { timeout: 20_000 }).toContain("b3");
  await change(next, { hang: true });
  expect(await builds(await again(next))).toEqual(["b3"]);
});

test("CON-626 a transfer that was cut keeps the old set, and goes on later", async ({ page }) => {
  await visited(page);
  await change(page, { build: "b2", cutAt: "settings.js" });
  expect(await page.evaluate("keepPage()")).toBe(false);
  expect(await kept(page)).toEqual(["a1"]);
  await change(page, { cutAt: "", asked: [] });
  expect(await page.evaluate("keepPage()")).toBe(true);
  expect(await kept(page)).toEqual(["a1", "b2"]);
  const asked = await names(page);
  expect(asked).toContain("settings.js");
  expect(asked).not.toContain("app.css");
});

test("CON-626 the cache of the version before is replaced, and its page is never shown again", async ({ page }) => {
  await prepare(page.context());
  await page.goto("/console/static/icon.svg");
  await page.evaluate(async () => {
    const url = location.origin + "/console/";
    await (await caches.open("console-shell-v3:" + url)).put(url, new Response("<title>the old page</title>", { headers: { "Content-Type": "text/html" } }));
  });
  await page.goto("/console/");
  await expect.poll(() => kept(page), { timeout: 20_000 }).toEqual(["a1"]);
  const app = await again(page);
  expect(await builds(app)).toEqual(["a1"]);
  await expect.poll(() => app.evaluate(async () => (await caches.keys()).filter(name => name.startsWith("console-shell-v3"))), { timeout: 20_000 }).toEqual([]);
});

test("CON-626 two consoles on one host keep their own sets", async ({ page }) => {
  await visited(page);
  await page.goto("/second/");
  await expect.poll(() => kept(page, "/second/"), { timeout: 20_000 }).toEqual(["a1"]);
  await change(page, { build: "b2" });
  expect(await page.evaluate("keepPage()")).toBe(true);
  expect([await kept(page), await kept(page, "/second/")]).toEqual([["a1"], ["a1", "b2"]]);
  await change(page, { hang: true });
  expect(await builds(await again(page))).toEqual(["a1"]);
});

test("CON-626 nothing private is kept, and no other page than the app's", async ({ page }) => {
  await visited(page, { csrf: "csrf-value-9" });
  await page.goto("/console/#sessions");
  await sessions(page).click();
  await expect(page.locator("#messages")).toContainText("the first question");
  await change(page, { other: true });
  expect(await page.evaluate("keepPage()")).toBe(false);
  const all = await page.evaluate(async () => {
    const files: Record<string, string> = {};
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys()) files[new URL(request.url).pathname] = await (await caches.match(request, { cacheName: name }))!.text();
    return files;
  });
  expect(Object.keys(all).filter(path => path !== "/console/" && !path.startsWith("/console/static/"))).toEqual([]);
  expect(all["/console/"]).toContain('<meta name="build" content="a1">');
  for (const [path, text] of Object.entries(all)) expect(/csrf-value-9|the first question|Session one|aaaaaaa0-/.test(text), path).toBe(false);
  expect(all["/console/"]).not.toContain("ArcaneBot");
});

test("CON-628 an ended sign-in leads to the passkey page once, and back to the same view @webkit", async ({ page }) => {
  await visited(page);
  await change(page, { out: true });
  const app = await page.context().newPage();
  await page.close();
  await app.goto("/console/#settings/general", { waitUntil: "commit" });
  await expect.poll(async () => (await world(app)).logins, { timeout: 20_000 }).toBe(1);
  await app.waitForURL(/\/console\//);
  await expect(app.locator("#card-general")).toBeVisible();
  expect(app.url()).toMatch(/#settings\/general$/);
  await app.waitForTimeout(3000);
  expect(await world(app)).toMatchObject({ pages: 1, logins: 1, returns: ["/console/#settings/general"] });
  expect(await kept(app)).toEqual(["a1"]);
});

test("CON-628 a start from the device renews the console's cookie @webkit", async ({ page }) => {
  await visited(page);
  const before = (await world(page)).homes;
  const app = await again(page);
  await expect.poll(async () => (await world(app)).homes, { timeout: 20_000 }).toBeGreaterThan(before);
  await change(app, { old: true });
  const next = await again(app);
  await expect(sessions(next)).toBeVisible();
  expect(await world(next)).toMatchObject({ pages: 0, old: false });
  expect(await next.evaluate(`api("/api/prefs", {}).then(() => "ok", e => e.message)`)).toBe("ok");
});

test("CON-628 with no Dalan the console itself says how to log in, with no loop", async ({ page }) => {
  await visited(page);
  await change(page, { alone: true });
  const app = await page.context().newPage();
  await app.goto("/console/", { waitUntil: "commit" });
  await expect(app.locator("body")).toContainText("console open", { timeout: 20_000 });
  await mark(app);
  await app.waitForTimeout(3000);
  expect(await samePage(app)).toBe(true);
  await change(app, { alone: false });
  await app.goto("/console/#sessions");
  await expect(sessions(app)).toBeVisible();
});

for (const way of ["Hard refresh", "Sign out"]) test(`CON-40 CON-80 CON-626 after ${way} the page comes from the console`, async ({ page }) => {
  await visited(page);
  await change(page, { build: "b2", bad: "chat.js" });  // b2 is never kept: a page of b2 is the console's own
  if (way === "Hard refresh") await page.evaluate("void hardRefresh()");
  else {
    await page.goto("/console/#settings");
    await page.locator("#btn-signout").click();
    await page.locator("dialog.modal button.danger").click();
  }
  await expect.poll(() => builds(page).catch(() => []), { timeout: 20_000 }).toEqual(["b2"]);
  await expect.poll(() => kept(page)).toEqual([]);
});

// The numbers of the report: a slow phone line (400 ms, 100 KB/s), before this change, the first visit now, and a later start.
test("CON-626 CON-629 how long a start takes on a slow line", async ({ browser, page }) => {
  test.setTimeout(150_000);
  const open = async (app: Page) => {
    const line = await app.context().newCDPSession(app);
    await line.send("Network.enable");
    await line.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 100 * 1024, uploadThroughput: 50 * 1024 });
    const start = Date.now();
    await app.goto("/console/#sessions", { waitUntil: "commit", timeout: 90_000 });
    await app.locator("nav.tabs").waitFor({ timeout: 90_000 });
    const shown = Date.now() - start;
    await sessions(app).waitFor({ timeout: 90_000 });
    return { shown, ready: Date.now() - start, bytes: (await world(app)).asked.reduce((sum, file) => sum + file.size, 0) };
  };
  const result: Record<string, { shown: number; ready: number; bytes: number }> = {};
  for (const [name, plain] of [["before", true], ["first", false]] as const) {
    const context = await browser.newContext({ baseURL: "http://localhost:4173", viewport: { width: 390, height: 800 }, serviceWorkers: "block" });
    await prepare(context, { plain });
    result[name] = await open(await context.newPage());
    await context.close();
  }
  await visited(page);
  const app = await page.context().newPage();
  await page.close();
  await change(app, { asked: [] });
  result.later = await open(app);
  console.log("CON-626 measured (ms, bytes): " + JSON.stringify(result));
  expect(result.later.shown).toBeLessThan(2000);
  expect(result.later.shown * 4).toBeLessThan(result.before!.shown);
  expect(result.first!.bytes * 2).toBeLessThan(result.before!.bytes);
});
