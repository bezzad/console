// Rules: CON-54, CON-304, CON-384, CON-465, CON-466
// m380: a file in the message box is never lost to the network. The connection here is a fake: each test says how the
// console answers a piece. Backoffs are short, so nothing waits for real; a wait of 30 s stands for "only a wake-up helps".
import { expect, test, type Page, type Route } from "@playwright/test";
import { projects, sessions } from "./session-fixture";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const KB = 1024;
const photo = { name: "paste.png", mimeType: "image/png", buffer: PNG };
const taken = (route: Route) => route.fulfill({ json: { image: "api/image?id=t1", name: "paste.png", size: PNG.length } });

type Settings = { chunk_kb?: number; backoff?: number; backoff_max?: number; wait?: number; tries?: number; max_mb?: number };
/** A project's chat on a phone; every message the page sends is collected (the fake console takes each). */
async function openChat(page: Page, upload: Settings = {}, { lang = "en", theme = "light", width = 390 } = {}) {
  const sent: any[] = [];
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(({ lang, theme }) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", theme); }, { lang, theme });
  await page.route("**/console/api/state", async route => {
    const st = await (await route.fetch()).json();
    Object.assign(st, { projects, upload: { chunk_kb: 256, tries: 5, backoff: 0.05, backoff_max: 0.1, wait: 90, max_files: 10, max_mb: 20, ...upload } });
    await route.fulfill({ json: st });
  });
  await page.route("**/console/api/sessions", route => route.fulfill({ json: sessions(lang as "en" | "fa") }));
  await page.route("**/console/api/image**", route => route.fulfill({ body: PNG, contentType: "image/png" }));
  await page.route("**/console/api/stream", async route => { sent.push(...JSON.parse(route.request().postData() || "{}").msgs.filter((m: any) => m.t === "send")); await route.continue(); });
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
  await page.locator("#input").fill("hello");
  await submit(page);
  await expect(page.locator("#input")).toHaveValue("");
  sent.length = 0;
  return sent;
}
const submit = (page: Page) => page.locator("#composer").evaluate(form => (form as HTMLFormElement).requestSubmit());
const attach = (page: Page, file: { name: string; mimeType: string; buffer: Buffer } = photo) => page.locator("#file").setInputFiles(file);
const waitLine = (page: Page) => page.locator("#attach .attach-state");
const tile = (page: Page) => page.locator("#attach .tile");
async function calm(page: Page) {
  await expect(page.locator("#attach .note.bad")).toHaveCount(0);
  await expect(page.locator(".toast.error")).toHaveCount(0);
}

test("CON-304 CON-54 a pasted photo survives more than five failures and goes up when the connection is back", async ({ page }) => {
  let tries = 0, down = true;
  await page.route("**/console/api/upload**", async route => {
    tries++;
    if (!down) return taken(route);
    if (tries % 2) await route.abort("failed"); else await route.fulfill({ status: 502, contentType: "text/html", body: "<p>site_offline</p>" });  // the relay's page
  });
  await openChat(page);
  await page.evaluate(bytes => {  // pasted: no other copy anywhere
    const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }));
    document.querySelector("#input")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, [...PNG]);
  await expect.poll(() => tries, { timeout: 15_000 }).toBeGreaterThanOrEqual(8);
  await expect(tile(page).locator("img")).toBeVisible();
  await expect(tile(page).locator(".pct")).toHaveText("0%");
  await expect(waitLine(page)).toContainText("Waiting for the connection");
  await expect(page.locator("#attach-say")).toHaveText("Waiting for the connection");
  await calm(page);
  down = false;
  await expect(tile(page).locator("button.photo img")).toBeVisible();
  await expect(waitLine(page)).toHaveCount(0);
  await expect(page.locator("#attach-say")).toHaveText("");
  await calm(page);
});

const zipName = "bot icons.zip";
type FilePaste = {
  source?: "items" | "both" | "mixed" | "photo" | "filesType" | "unreadableItem";
  text?: string;
  uri?: string;
};

// A dispatched ClipboardEvent has no native insert. Apply its text only when the handler permits the default action.
async function pasteIntoChat(page: Page, paste: FilePaste) {
  await page.locator("#input").evaluate((el, { source, text, uri, zipName, bytes }) => {
    const input = el as HTMLTextAreaElement;
    const data = new DataTransfer();
    if (text) data.setData("text/plain", text);
    if (uri) data.setData("text/uri-list", uri);
    if (source === "items" || source === "both" || source === "mixed") {
      data.items.add(new File(["PK"], zipName, { type: "application/zip" }));
    }
    if (source === "mixed") {
      const first = data.files[0];
      data.items.add(new File(["PK"], "second.zip", { type: "application/zip" }));
      Object.defineProperty(data, "files", { value: [first] });
    }
    if (source === "photo") data.items.add(new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }));
    if (source === "items") Object.defineProperty(data, "files", { value: [] });
    if (source === "filesType") Object.defineProperty(data, "types", { value: ["Files", "text/plain"] });
    if (source === "unreadableItem") Object.defineProperty(data, "items", { value: [{ kind: "file", getAsFile: () => null }] });
    const useDefault = input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    if (useDefault && text) input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
  }, { ...paste, zipName, bytes: [...PNG] });
}

test.describe("CON-384 composer paste @webkit", () => {
  const cases: { title: string; paste: FilePaste; attachment?: "zip" | "mixed" | "photo"; kept?: string }[] = [
    { title: "ZIP available only in items", paste: { source: "items" }, attachment: "zip" },
    { title: "one shared ZIP and one item-only ZIP", paste: { source: "mixed" }, attachment: "mixed" },
    { title: "ZIP in both lists with its name", paste: { source: "both", text: zipName }, attachment: "zip" },
    { title: "ZIP with its local address", paste: { source: "both", text: "file:///tmp/bot%20icons.zip" }, attachment: "zip" },
    { title: "ZIP with an actual message", paste: { source: "both", text: zipName + "\nPlease open this." }, attachment: "zip", kept: zipName + "\nPlease open this." },
    { title: "plain filename", paste: { text: zipName }, kept: zipName },
    { title: "web link", paste: { text: "https://example.test/bot%20icons.zip", uri: "https://example.test/bot%20icons.zip" }, kept: "https://example.test/bot%20icons.zip" },
    { title: "screenshot", paste: { source: "photo" }, attachment: "photo" },
  ];
  for (const { title, paste, attachment, kept = "" } of cases) {
    test(title, async ({ page }) => {
      const names: string[] = [];
      await page.route("**/console/api/upload**", route => {
        const name = new URL(route.request().url()).searchParams.get("name")!;
        names.push(name);
        return attachment === "photo" ? taken(route) : route.fulfill({ json: { id: "eeeeeeeeeeeeeeee", link: "api/file?id=eeeeeeeeeeeeeeee", name, size: 2, kind: "zip" } });
      });
      await openChat(page);
      await pasteIntoChat(page, paste);
      await expect(page.locator("#input")).toHaveValue(kept);
      if (attachment === "zip") {
        await expect(page.locator("#attach .file-chip")).toHaveText(zipName);
        expect(names).toEqual([zipName]);
      } else if (attachment === "mixed") {
        await expect(page.locator("#attach .file-chip")).toHaveText([zipName, "second.zip"]);
        expect(names.sort()).toEqual([zipName, "second.zip"]);
      } else if (attachment === "photo") {
        await expect(tile(page).locator("button.photo img")).toBeVisible();
        expect(names).toEqual([expect.stringMatching(/^paste-.*[.]png$/)]);
      } else {
        await expect(page.locator("#attach .file-chip, #attach .tile")).toHaveCount(0);
        expect(names).toEqual([]);
      }
      await calm(page);
    });
  }

  for (const { lang, source, message } of [
    { lang: "en", source: "filesType", message: "Only the file name can be pasted. Attach it with 📎." },
    { lang: "fa", source: "unreadableItem", message: "فقط نام فایل قابل چسباندن است. با 📎 فایل را پیوست کن." },
  ] as const) {
    test(`an unreadable file has one notice (${lang})`, async ({ page }) => {
      await openChat(page, {}, { lang });
      await pasteIntoChat(page, { source, text: zipName });
      await expect(page.locator(".toast.error")).toHaveText([message]);
      await expect(page.locator("#attach .file-chip, #attach .tile")).toHaveCount(0);
    });
  }
});

test("CON-304 an upload goes on from the console's offset, with smaller pieces after a failure", async ({ page }) => {
  const total = 600 * KB, seen: [number, number][] = [], ids = new Set<string>();
  let have = 0, n = 0;
  await page.route("**/console/api/upload**", async route => {
    const q = new URL(route.request().url()).searchParams, at = Number(q.get("offset")), size = route.request().postDataBuffer()!.length;
    seen.push([at / KB, size / KB]); ids.add(q.get("id")!); n++;
    expect(Number(q.get("total"))).toBe(total);
    if (n === 2 || n === 3) return route.abort("failed");           // the line drops twice during the second piece
    if (n === 4) { have += size; return route.abort("failed"); }    // this one landed, but its answer was lost
    if (at !== have) return route.fulfill({ status: 409, json: { error: "another offset", offset: have } });
    have += size;
    await route.fulfill({ json: have < total ? { offset: have } : { id: "eeeeeeeeeeeeeeee", link: "api/file?id=eeeeeeeeeeeeeeee", name: "doc.bin", size: total, kind: "file" } });
  });
  await openChat(page);
  await attach(page, { name: "doc.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(total, 7) });
  await expect(page.locator("#attach .chip")).toHaveText("doc.bin");  // CON-384: its name once it is up (no percent)
  expect(seen.slice(0, 6)).toEqual([[0, 256], [256, 256], [256, 128], [256, 64], [256, 32], [320, 32]]);
  expect(have).toBe(total);
  expect(ids.size).toBe(1);
  expect([...ids][0]).toMatch(/^[0-9a-f]{24}$/);
  await calm(page);
});

test("CON-304 a console that lost the pieces gets the file again from 0", async ({ page }) => {
  const total = 600 * KB, seen: number[] = [], pct: number[] = [];
  let have = 0, lost = false;
  await page.exposeFunction("pctSeen", (text: string) => { if (text) pct.push(parseInt(text, 10)); });
  await page.route("**/console/api/upload**", async route => {
    const at = Number(new URL(route.request().url()).searchParams.get("offset")), size = route.request().postDataBuffer()!.length;
    seen.push(at / KB);
    if (at === 512 * KB && !lost) { lost = true; have = 0; }  // restarted: nothing is in its memory any more
    if (at !== have) return route.fulfill({ status: 409, json: { error: "another offset", offset: have } });
    have += size;
    await route.fulfill({ json: have < total ? { offset: have } : { id: "eeeeeeeeeeeeeeee", link: "api/file?id=eeeeeeeeeeeeeeee", name: "doc.bin", size: total, kind: "file" } });
  });
  await openChat(page);
  await page.evaluate(() => new MutationObserver(() => (window as any).pctSeen(document.querySelector("#attach .pct")?.textContent ?? ""))
    .observe(document.querySelector("#attach")!, { childList: true, subtree: true, characterData: true }));
  await attach(page, { name: "doc.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(total, 7) });
  await expect(page.locator("#attach .chip")).toHaveText("doc.bin");
  expect(seen).toEqual([0, 256, 512, 0, 256, 512]);
  expect(pct).toEqual([...pct].sort((a, b) => a - b));  // the percent never goes back
  await calm(page);
});

for (const wake of ["online", "visible", "stream", "button"] as const) {
  test(`CON-304 an upload in a long pause goes on at once (${wake})`, async ({ page, context }) => {
    let tries = 0, down = true;
    await page.route("**/console/api/upload**", route => { tries++; return down ? route.abort("failed") : taken(route); });
    await openChat(page, { backoff: 30, backoff_max: 30 });
    if (wake === "online") await context.setOffline(true);
    await attach(page);
    await expect(waitLine(page)).toBeVisible();
    const before = tries;
    down = false;
    if (wake === "online") await context.setOffline(false);
    if (wake === "visible") await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    if (wake === "stream") await page.evaluate("S.ws.close()");  // it opens again by itself
    if (wake === "button") await waitLine(page).getByRole("button", { name: "Try again" }).click();
    await expect(tile(page).locator("button.photo")).toBeVisible({ timeout: 8000 });
    expect(tries).toBe(before + 1);
    await calm(page);
  });
}

/** A line whose speed the test sets: each piece sends `bytes` every 200 ms, or stops. Answers like the console. */
async function slowLine(page: Page) {
  await page.evaluate(() => {
    const w = window as any; w.line = { bytes: 0, have: 0, pieces: [], aborted: 0 };
    w.XMLHttpRequest = class {
      upload: any = {}; status = 0; responseText = ""; responseURL = ""; onload: any; onerror: any; timer: any; url = "";
      open(_: string, url: string) { this.url = url; } setRequestHeader() {}
      send(body: any) {
        const size = body.byteLength ?? body.size, q = new URLSearchParams(this.url.split("?")[1]); let gone = 0; w.line.pieces.push(size);
        this.timer = setInterval(() => {
          if (!w.line.bytes) return;
          gone = Math.min(size, gone + w.line.bytes); this.upload.onprogress?.({ lengthComputable: true, loaded: gone, total: size });
          if (gone < size) return;
          clearInterval(this.timer); w.line.have += size; this.status = 200;
          this.responseText = JSON.stringify(w.line.have < Number(q.get("total")) ? { offset: w.line.have } : { link: "api/file?id=eeeeeeeeeeeeeeee", kind: "file" });
          this.onload();
        }, 200);
      }
      abort() { clearInterval(this.timer); w.line.aborted++; }
    };
  });
}

test("CON-304 a slow piece is not cut while its bytes move; a quiet one is, and the next is smaller", async ({ page }) => {
  await openChat(page, { wait: 1 });
  await slowLine(page);
  await page.evaluate("line.bytes = 16384");  // 256 KB takes over 3 s: three times upload_wait
  await attach(page, { name: "slow.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(256 * KB, 1) });
  await expect(page.locator("#attach .chip")).toHaveText("slow.bin", { timeout: 15_000 });
  expect(await page.evaluate("[line.pieces, line.aborted]")).toEqual([[256 * KB], 0]);
  await page.evaluate("Object.assign(line, { bytes: 0, have: 0, pieces: [] })");  // no byte at all
  await attach(page, { name: "quiet.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(256 * KB, 1) });
  await expect(waitLine(page)).toBeVisible({ timeout: 5000 });
  await expect.poll(() => page.evaluate("line.pieces.length")).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate("line.pieces.slice(0, 2)")).toEqual([256 * KB, 128 * KB]);
  await page.evaluate("line.bytes = 131072");
  await expect(page.locator("#attach .chip", { hasText: "quiet.bin" })).toHaveText("quiet.bin", { timeout: 10_000 });
  await calm(page);
});

test("CON-304 a refused file keeps its tile with the reason and blocks the send until it is removed", async ({ page }) => {
  let tries = 0;
  await page.route("**/console/api/upload**", route => { tries++; return route.fulfill({ status: 413, json: { error: "bigger than 20 MB" } }); });
  const sent = await openChat(page);
  await attach(page);
  await expect(page.locator("#attach .note.bad")).toHaveCount(1);
  await expect(page.locator("#attach .note.bad")).toContainText("paste.png did not upload");
  await expect(page.locator("#attach .note.bad")).toContainText("bigger than 20 MB");
  await expect(tile(page).locator("img")).toBeVisible();  // which picture it was
  await expect(waitLine(page)).toHaveCount(0);
  await page.locator("#input").fill("look at this");
  await submit(page);
  await expect(page.locator(".toast.error")).toContainText("Remove");
  await expect(page.locator("#input")).toHaveValue("look at this");
  await expect(tile(page)).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(tries).toBe(1);
  expect(sent).toEqual([]);
  await tile(page).getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("#attach")).toBeHidden();
  await submit(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ text: "look at this", images: [] });
});

test("CON-304 a file over upload_mb is refused at once, and a line cut short is not a refusal", async ({ page }) => {
  let tries = 0;
  await page.route("**/console/api/upload**", route => ++tries < 3 ? route.fulfill({ status: 400, json: { error: "upload cut short", retry: true } }) : taken(route));
  await openChat(page, { max_mb: 1 });
  await attach(page, { name: "big.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(1100 * KB, 1) });
  await expect(page.locator("#attach .note.bad")).toContainText("big.bin did not upload");
  expect(tries).toBe(0);  // no byte of it on a slow line
  await page.locator("#attach .chip").getByRole("button", { name: "Remove" }).click();
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  expect(tries).toBe(3);
});

test("CON-304 a removed file stops its tries", async ({ page }) => {
  let tries = 0;
  await page.route("**/console/api/upload**", route => { tries++; return route.abort("failed"); });
  await openChat(page);
  await attach(page);
  await expect(waitLine(page)).toBeVisible();
  await tile(page).getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("#attach")).toBeHidden();
  await page.waitForTimeout(200);
  const after = tries;
  await page.waitForTimeout(800);
  expect(tries).toBe(after);
});

test("CON-465 a message sent during the upload goes once, by itself, with its photo", async ({ page }) => {
  let down = true;
  await page.route("**/console/api/upload**", route => down ? route.abort("failed") : taken(route));
  const sent = await openChat(page);
  await attach(page);
  await expect(waitLine(page)).toBeVisible();
  await page.locator("#input").fill("look");
  await submit(page); await submit(page);  // an impatient second press changes nothing
  await expect(page.locator("#attach .attach-held")).toBeVisible();
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#input")).toHaveValue("look");
  await expect(page.locator("#input")).toHaveJSProperty("readOnly", true);
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);  // never without its photo
  down = false;
  await expect(page.locator("#attach")).toBeHidden();
  await expect(page.locator("#input")).toHaveValue("");
  await expect(page.locator("#input")).toHaveJSProperty("readOnly", false);
  await expect(page.locator("#btn-send")).toHaveAttribute("aria-busy", "false");
  await page.waitForTimeout(500);
  expect(sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ text: "look", images: ["api/image?id=t1"] });
});

test("CON-465 Cancel gives the text back and sends nothing", async ({ page }) => {
  let down = true;
  await page.route("**/console/api/upload**", route => down ? route.abort("failed") : taken(route));
  const sent = await openChat(page);
  await attach(page);
  await page.locator("#input").fill("not yet");
  await submit(page);
  await page.locator("#attach .attach-held").getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("#attach .attach-held")).toHaveCount(0);
  await expect(page.locator("#input")).toHaveJSProperty("readOnly", false);
  down = false;
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await page.waitForTimeout(400);
  expect(sent).toEqual([]);
  await page.locator("#input").fill("now");
  await submit(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ text: "now", images: ["api/image?id=t1"] });
});

test("CON-465 a refusal ends the wait and sends nothing", async ({ page }) => {
  let refuse = false;
  await page.route("**/console/api/upload**", route => refuse ? route.fulfill({ status: 400, json: { error: "exe files are not accepted", reason: "type" } }) : route.abort("failed"));
  const sent = await openChat(page);
  await attach(page);
  await page.locator("#input").fill("look");
  await submit(page);
  await expect(page.locator("#attach .attach-held")).toBeVisible();
  refuse = true;
  await expect(page.locator("#attach .note.bad")).toHaveCount(1);
  await expect(page.locator("#attach .attach-held")).toHaveCount(0);
  await expect(page.locator("#input")).toHaveValue("look");
  await expect(page.locator("#input")).toHaveJSProperty("readOnly", false);
  await expect(tile(page)).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
});

test("CON-465 a waiting message never goes to another chat, and goes once when its own opens again", async ({ page }) => {
  let down = true;
  await page.route("**/console/api/upload**", route => down ? route.abort("failed") : taken(route));
  await page.route("**/console/api/history**", route => route.fulfill({ json: { session: {}, items: [{ kind: "user", text: "earlier" }] } }));
  const sent = await openChat(page);
  await page.evaluate("onEvent({ t: 'init', sid: 'main-465' })");
  await attach(page);
  await page.locator("#input").fill("for the first chat");
  await submit(page);
  await expect(page.locator("#attach .attach-held")).toBeVisible();
  const main = await page.evaluate("({ id: S.sid, cwd: S.cwd, project: S.project, title: S.title })");
  await page.evaluate("openSession({ id: 'thread-465', cwd: S.cwd, title: 'A thread' })");
  await expect(page.locator("#attach .attach-held")).toHaveCount(0);
  down = false;
  await expect(tile(page).locator("button.photo")).toBeVisible();  // up, but it belongs to the other chat
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
  await page.evaluate(`openSession(${JSON.stringify(main)})`);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ text: "for the first chat", images: ["api/image?id=t1"] });
  await expect(page.locator("#attach")).toBeHidden();
  await page.waitForTimeout(500);
  expect(sent.length).toBe(1);
});

test("CON-465 a photo the restarted console no longer has goes up again, and the message after it", async ({ page }) => {
  let ups = 0;
  await page.route("**/console/api/upload**", route => route.fulfill({ json: { image: "api/image?id=up" + ++ups, name: "paste.png", size: PNG.length } }));
  const sent = await openChat(page);
  await page.route("**/console/api/image**", route => route.request().url().includes("up1") ? route.fulfill({ status: 404, json: { error: "no such photo" } }) : route.fulfill({ body: PNG, contentType: "image/png" }));
  await page.route("**/console/api/stream", async route => {
    const m = JSON.parse(route.request().postData() || "{}").msgs.find((x: any) => x.t === "send");
    if (!m?.images.includes("api/image?id=up1")) return route.fallback();
    await route.fulfill({ json: { ok: true } });
    await page.evaluate(id => (window as any).onEvent({ t: "ack", id, ok: false }), m.id);  // "a photo has expired"
  });
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await page.locator("#input").fill("after the restart");
  await submit(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(ups).toBe(2);
  expect(sent[0]).toMatchObject({ text: "after the restart", images: ["api/image?id=up2"] });
  await expect(page.locator("#attach")).toBeHidden();
  await expect(page.locator("#input")).toHaveValue("");
});

// The end of the passkey session with a file in the box: consoleSignIn.spec.ts.
test("CON-466 an upload refused for an old csrf token reads the new one and goes on, on the same page", async ({ page }) => {
  let renewed = false, refused = 0;
  await openChat(page);
  await page.route("**/console/api/upload**", route => route.request().headers()["x-csrf"] === "new" ? taken(route)
    : (refused++, route.fulfill({ status: 403, json: { error: "bad csrf token" } })));
  await page.route("**/console/api/state", async route => {
    const st = await (await route.fetch()).json(); renewed = true; await route.fulfill({ json: { ...st, csrf: "new" } });
  });
  await page.evaluate("window.samePage = true");
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  expect([renewed, refused]).toEqual([true, 1]);
  expect(await page.evaluate("window.samePage")).toBe(true);
  await calm(page);
});

test("CON-466 a new build does not reload a page that holds a photo", async ({ page }) => {
  await page.route("**/console/api/upload**", taken);
  await openChat(page);
  await attach(page);
  await expect(tile(page).locator("button.photo")).toBeVisible();
  await page.evaluate("window.samePage = true");
  await page.route("**/console/api/build", route => route.fulfill({ json: { build: "a new one" } }));
  await page.evaluate("checking = 0; checkPage()");
  await expect(page.locator("#banner-reload")).toBeVisible();
  expect(await page.evaluate("window.samePage")).toBe(true);
});

for (const lang of ["en", "fa"]) for (const theme of ["light", "dark"]) for (const width of [320, 390]) {
  test(`CON-304 the waiting tile keeps its place and size (${lang}, ${theme}, ${width})`, async ({ page }) => {
    let go!: () => void; const first = new Promise<void>(done => { go = done; });
    await page.route("**/console/api/upload**", async route => { await first; await route.abort("failed"); });
    await openChat(page, {}, { lang, theme, width });
    await attach(page);
    await expect(tile(page).locator("img")).toBeVisible();
    const before = await tile(page).boundingBox(), box = await page.locator("#composer").boundingBox();
    go();
    await expect(waitLine(page)).toContainText(lang === "fa" ? "منتظر اینترنت" : "Waiting for the connection");
    expect(await tile(page).boundingBox()).toEqual(before);
    expect(await page.locator("#composer").boundingBox()).toEqual(box);
    expect(before).toMatchObject({ width: 64, height: 64 });
    const again = waitLine(page).getByRole("button", { name: lang === "fa" ? "تلاش دوباره" : "Try again" });
    expect((await again.boundingBox())!.height).toBe(32);
    const line = (await waitLine(page).boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(before!.y - 1);
    expect(line.y + line.height).toBeLessThanOrEqual(before!.y + 65);
    // with a held message too, nothing leaves the screen and every control of the box is inside it
    await page.locator("#input").fill(lang === "fa" ? "این عکس را ببین" : "look at this photo");
    await submit(page);
    await expect(page.locator("#attach .attach-held")).toBeVisible();
    for (const part of await page.locator("#attach .tile, #attach .attach-state, #attach .attach-held, #attach .button").all()) {
      const b = (await part.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

for (const lang of ["en", "fa"]) test(`CON-304 the gallery shows the files of the message box in each state (${lang})`, async ({ page }) => {
  await page.addInitScript(l => localStorage.setItem("dalan.lang", l), lang);
  await page.goto("/console/#gallery");
  const box = page.locator("#gallery-attach");
  await expect(box.locator(".attach-state")).toHaveCount(2);  // the connection, the sign-in
  await expect(box.locator(".attach-held")).toHaveCount(1);
  await expect(box.locator(".tile.refused")).toHaveCount(1);
  await expect(box.locator(".note.bad")).toHaveCount(1);
  await expect(box.locator(".note.bad")).toHaveCSS("direction", lang === "fa" ? "rtl" : "ltr");  // a Latin file name first never turns the Persian line
});
