// Rules: CON-384, CON-386, CON-387
// m344: files in the console chat. A picture shows inline and opens large (zoom, full screen, Download, Share); a PDF shows a
// preview with Open and Download; any other file is a card with its icon, kind, size and Download. The agent's attachment line
// never shows. A chat's Files list names every file with its direction. The box shows each file to send with a remove button.
// Both languages, a phone and a computer; nothing scrolls sideways.
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, projects, sessions } from "./session-fixture";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const FILES = [
  { id: "aaaaaaaaaaaaaaaa", name: "chart.png", mime: "image/png", kind: "image", size: 2048, dir: "out", at: FIXED_NOW, link: "api/file?id=aaaaaaaaaaaaaaaa" },
  { id: "bbbbbbbbbbbbbbbb", name: "report.pdf", mime: "application/pdf", kind: "pdf", size: 345678, dir: "out", at: FIXED_NOW, link: "api/file?id=bbbbbbbbbbbbbbbb" },
  { id: "cccccccccccccccc", name: "bundle-of-the-whole-project-with-a-very-long-name.zip", mime: "application/zip", kind: "file", size: 5242880, dir: "out", at: FIXED_NOW, link: "api/file?id=cccccccccccccccc", from: "Files" },
];

async function openChat(page: Page, lang: string, width: number, theme = "light") {
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(new Date(FIXED_NOW * 1000));
  await page.addInitScript(({ lang, theme }) => { localStorage.setItem("dalan.lang", lang); localStorage.setItem("dalan.theme", theme); }, { lang, theme });
  await page.route("**/console/api/state", async (route) => { const st = await (await route.fetch()).json(); st.projects = projects; await route.fulfill({ json: st }); });
  await page.route("**/console/api/sessions", (route) => route.fulfill({ json: sessions(lang as "en" | "fa") }));
  await page.route("**/console/api/file**", (route) => route.fulfill(route.request().url().includes("bbbb") ? { body: PDF, contentType: "application/pdf" } : { body: PNG, contentType: "image/png" }));
  await page.goto("/console/");
  await page.locator('.tabs [data-view="projects"]').click();
  await page.locator("#projects .project-row").first().click();
  await expect(page.locator("#input")).toBeVisible();
}

for (const lang of ["en", "fa"] as const) for (const width of [390, 1280]) for (const theme of ["light", "dark"]) {
  test(`CON-386 files in the chat: a picture, a PDF and a card (${lang}, ${width}, ${theme})`, async ({ page }) => {
    await openChat(page, lang, width, theme);
    await page.evaluate(`onEvent({ t: 'delta', text: 'Here you go\\n[[console:attachment]] {"path": "/x/report.pdf"}' })`);
    await expect(page.locator("#messages .msg.assistant")).toHaveText("Here you go");  // the line never shows, also while it streams
    await page.evaluate(`onEvent({ t: 'assistant', text: 'Here you go', files: ${JSON.stringify(FILES)}, at: ${FIXED_NOW} })`);
    const cards = page.locator("#messages .msg.assistant .file-card");
    await expect(cards).toHaveCount(3);
    await expect(page.locator("#messages")).not.toContainText("console:attachment");
    // the picture (lazy: it loads once it is in view)
    await cards.nth(0).scrollIntoViewIfNeeded();
    await expect(cards.nth(0).locator("button.photo img")).toBeVisible();
    // the PDF has its preview, Open and Download
    await expect(cards.nth(1).locator("iframe.pdf-preview")).toBeVisible();
    await expect(cards.nth(1).locator('a.button.small[download="report.pdf"]')).toHaveAttribute("href", "api/file?id=bbbbbbbbbbbbbbbb");
    // any other file: its name is cut inside its card, never the page
    await expect(cards.nth(2).locator(".file-name")).toContainText("bundle-of-the-whole");
    await expect(cards.nth(2).locator(".file-meta")).toContainText(lang === "fa" ? "از ترد Files" : "From thread Files");
    for (const dl of await page.locator("#messages .file-actions a.button.small").all()) expect((await dl.boundingBox())!.height).toBeGreaterThanOrEqual(31);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const card of await cards.all()) { const b = (await card.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width); }
    // the picture opens large, with Download, and closes
    await cards.nth(0).locator("button.photo").click();
    const view = page.locator("dialog.file-view");
    await expect(view.locator(".photo-large")).toBeVisible();
    await expect(view.locator("a.button[download]")).toHaveAttribute("href", "api/file?id=aaaaaaaaaaaaaaaa");
    await view.locator("button.primary").click();
    await expect(view).toHaveCount(0);
    // the PDF opens full screen
    await cards.nth(1).getByRole("button", { name: lang === "fa" ? "تمام‌صفحه" : "Full screen" }).click();
    await expect(page.locator("dialog.file-view .pdf-large")).toBeVisible();
    await page.locator("dialog.file-view button.primary").click();
  });

  test(`CON-387 the chat's Files list (${lang}, ${width}, ${theme})`, async ({ page }) => {
    await openChat(page, lang, width, theme);
    await page.route("**/console/api/files**", (route) => route.fulfill({ json: { files: [{ ...FILES[1] }, { ...FILES[0], dir: "in" }] } }));
    await page.evaluate(`S.sid = 'aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee'; S.st.project_mains = { [S.project]: S.sid }; chatBar();`);
    await expect(page.locator("#more-anchor")).toBeHidden();
    await page.locator("#btn-attach").click();
    await page.getByRole("dialog").getByRole("button", { name: lang === "fa" ? "فایل‌ها" : "Files", exact: true }).click();
    const sheet = page.locator("dialog.files-sheet");
    await expect(sheet.locator(".file-row")).toHaveCount(2);
    await expect(sheet.locator(".file-row").nth(0)).toContainText("report.pdf");
    await expect(sheet.locator(".file-row .badge").nth(0)).toHaveText(lang === "fa" ? "ارسال‌شده" : "Sent");
    await expect(sheet.locator(".file-row .badge").nth(1)).toHaveText(lang === "fa" ? "دریافتی" : "Received");
    const b = (await sheet.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width);
    expect(await sheet.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  });
}

test("CON-384 the box shows each file to send, with a remove button, and sends its link", async ({ page }) => {
  await openChat(page, "en", 390);
  await page.route("**/console/api/upload**", (route) => route.fulfill({ json: { id: "dddddddddddddddd", link: "api/file?id=dddddddddddddddd", name: "notes.txt", size: 5, kind: "file" } }));
  const sent: any[] = [];
  await page.route("**/console/api/stream", async (route) => { sent.push(...JSON.parse(route.request().postData() || "{}").msgs); await route.continue(); });
  await page.locator("#file").setInputFiles([{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }]);
  const chip = page.locator("#attach .file-chip");
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText("notes.txt");
  await expect(chip.locator("button")).toHaveAttribute("title", "Remove");
  await page.locator("#input").fill("read it");
  await page.locator("#composer").evaluate((form) => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => sent.find((m) => m.t === "send" && m.text === "read it")).toBeTruthy();
  expect(sent.find((m) => m.t === "send" && m.text === "read it").images).toEqual(["api/file?id=dddddddddddddddd"]);
  expect(sent.find((m) => m.t === "send" && m.text === "read it").text).not.toContain("Attached file");
  // a file taken out of the box is not sent
  await page.locator("#file").setInputFiles([{ name: "gone.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
  await expect(page.locator("#attach .file-chip")).toHaveCount(1);
  await page.locator("#attach .file-chip button").click();
  await expect(page.locator("#attach")).toBeHidden();
});

test("CON-386 sharing sends the actual PDF and PNG to the native share API", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: (data: ShareData) => !!data.files?.length });
    Object.defineProperty(navigator, "share", { value: async (data: ShareData) => {
      window.dispatchEvent(new CustomEvent("shared-file", { detail: data.files?.map(f => [f.name, f.type, f.size]) }));
    } });
  });
  await openChat(page, "en", 390, "dark");
  await page.evaluate(`window.addEventListener("shared-file", e => {
    document.body.dataset.shared = JSON.stringify(e.detail);
  }); onEvent({ t: "assistant", text: "", files: ${JSON.stringify(FILES.slice(0, 2))}, at: ${FIXED_NOW} });`);
  const shares = page.locator("#messages").getByRole("button", { name: "Share", exact: true });
  await shares.nth(0).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", JSON.stringify([["chart.png", "image/png", PNG.length]]));
  await shares.nth(1).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", JSON.stringify([["report.pdf", "application/pdf", PDF.length]]));
});
