// Rules: CON-361, CON-362
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// A made-up link (no real server, id or key), drawn as a QR shown to a fake camera by the `qrcode` npm tool.
const QR_TEXT = "trojan://secret@example.org:443#Office";
const qrPng = readFileSync(new URL("./fixtures/qr-trojan.png", import.meta.url));

async function openForm(page: Page, lang: string, theme: string, width = 320) {
  const sent: any[] = [];
  await page.setViewportSize({ width, height: 740 });
  await page.addInitScript(([l, th]) => {
    localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    delete (window as any).BarcodeDetector;   // like Safari and the iPhone app
  }, [lang, theme]);
  await page.route("**/api/network", route => {
    const body = route.request().postDataJSON();
    if (body?.action) sent.push(body);
    return route.fulfill({ json: { state: "off", mode: "off", version: "1.14.10", active: "", profiles: [], max: 10 } });
  });
  await page.goto("/console/#settings/network");
  await page.locator("#network-new").click();
  await expect(page.locator("#network-link")).toBeVisible();
  return sent;
}

for (const lang of ["fa", "en"]) for (const theme of ["dark", "light"]) {
  test(`CON-362 the link field shows samples, help and what the text is (${lang} ${theme})`, async ({ page }) => {
    const sent = await openForm(page, lang, theme);
    const link = page.locator("#network-link"), detect = page.locator("#network-detect");
    // made-up samples of every kind, and a help line that says where to copy it from
    const sample = await link.getAttribute("placeholder");
    for (const kind of ["vless://", "vmess://", "trojan://", "ss://", "outbounds"]) expect(sample).toContain(kind);
    expect(sample).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    await expect(page.locator("#network-flow .field .note").last()).toContainText("vless://");
    await expect(detect.locator(".status-pill")).toHaveCount(0);
    // Continue with no link says what to do and keeps the form
    await page.locator("#network-name").fill("Office");
    await page.locator("#network-flow [type=submit]").click();
    await expect(page.locator(".toast.error").last()).toBeVisible();
    await expect(link).toBeVisible();
    for (const [text, ok, word] of [
      ["vless://id@example.com:443?security=reality#Office", true, "VLESS"],
      ["trojan://pass@[2001:db8::1]:443", true, "Trojan"],
      ["ss://YWVzLTI1Ni1nY206cGFzc0BleGFtcGxlLmNvbTo4Mzg4#Office", true, "Shadowsocks"],
      ["vmess://" + Buffer.from(JSON.stringify({ add: "example.com", port: "443", id: "x" })).toString("base64"), true, "VMess"],
      ['{ "outbounds": [ { "type": "direct" }, { "type": "vless", "server": "example.com" } ] }', true, "VLESS"],
      ['{ "outbounds": [ { "protocol": "shadowsocks" } ] }', true, "Shadowsocks"],
      ["hysteria2://x@example.com:443", false, "hysteria2://"],
      ["vless://example.com", false, "VLESS"],
      ["{ outbounds: ", false, "JSON"],
      ['{ "outbounds": [ { "type": "direct" } ] }', false, "VLESS"],
      ["just some words", false, ""],
      ["example.com:443", false, "vless://"],
    ] as const) {
      await link.fill(text);
      await expect(detect.locator(".status-pill")).toHaveClass(ok ? /ok/ : /bad/);
      if (ok) await expect(detect.locator(".status-pill")).toContainText(word);
      else await expect(detect.locator(".note.bad")).toContainText(word);
    }
    // a link that is not recognized never goes to the console
    await page.locator("#network-flow [type=submit]").click();
    await expect(link).toBeFocused();
    expect(sent.filter(b => b.action === "save")).toEqual([]);
    await link.fill("vless://id@example.com:443?security=tls#Office");
    await page.locator("#network-flow [type=submit]").click();
    // the page may ask for the log right after the save
    await expect.poll(() => sent.findLast(x => x.action === "save") ?? {}).toMatchObject({ action: "save", type: "v2ray", profile: "vless://id@example.com:443?security=tls#Office" });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test("CON-361 the camera is read with the local decoder when the browser has no BarcodeDetector", async ({ page }) => {
  await openForm(page, "fa", "dark", 390);
  const url = "data:image/png;base64," + qrPng.toString("base64");
  await page.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 480; canvas.height = 360;
    const ctx = canvas.getContext("2d")!;
    const paint = () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 480, 360); ctx.drawImage(img, 120, 60, 240, 240); };
    paint(); setInterval(paint, 50);
    const stream = (canvas as any).captureStream(20) as MediaStream;
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => stream } });
  }, url);
  await page.locator("#network-scan").click();
  await expect(page.locator("#network-link")).toHaveValue(QR_TEXT);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator(".toast.ok").last()).toBeVisible();
});

test("CON-361 a refused camera says why and offers the link; there is no photo button", async ({ page }) => {
  await openForm(page, "en", "dark", 320);
  await page.evaluate(() => {
    const no = (name: string) => async () => { throw new DOMException("no", name); };
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: no("NotAllowedError") }, configurable: true });
  });
  await page.locator("#network-scan").click();
  await expect(page.locator("#network-qr-note")).toContainText("denied");
  await expect(page.locator("#network-qr-note")).toContainText("paste the link");
  await expect(page.locator("#network-photo, #network-photo-file, #network-flow input[type=file]")).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => { throw new DOMException("no", "NotFoundError"); } } });
  });
  await page.locator("#network-scan").click();
  await expect(page.locator("#network-qr-note")).toContainText("No camera");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
