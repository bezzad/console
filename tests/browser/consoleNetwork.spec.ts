// Rules: CON-444, CON-437, CON-438, CON-440, CON-431, CON-432, CON-433, CON-434, CON-427, CON-428, CON-358, CON-425, CON-426, CON-338, CON-339, CON-340, CON-341, CON-345, CON-346, CON-347, CON-355, CON-356, CON-357, CON-359, CON-363, CON-364, CON-365, CON-366, CON-367, CON-368, CON-369, CON-370
import { expect, test } from "@playwright/test";

for (const lang of ["fa", "en"]) for (const theme of ["dark", "light"]) {
  test(`CON-345 Network connections, key-first SSH and clear reasons fit ${lang} ${theme}`, async ({ page }) => {
    const calls: string[] = [];
    const sent: any[] = [];
    let profiles = [{ id: "a", name: "Office", type: "v2ray" }, { id: "b", name: "Home VPS", type: "ssh" }];
    let active = "a", version = "", tries = 0, state = "green";
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON();
      const action = body?.action;
      if (action && action !== "log") { calls.push(action); sent.push(body); }  // the report reads itself (CON-363)
      const status = () => ({ state: active ? state : "off", attempt: 3, mode: profiles.find(p => p.id === active)?.type || "off",
        version, active, profiles, max: 10 });
      if (action === "install") return route.fulfill({ json: { pending: "job" } });
      if (action === "progress") { version = "1.14.10"; return route.fulfill({ json: status() }); }
      if (action === "host") return route.fulfill({ json: { id: "h", fingerprint: "SHA256:" + "a".repeat(43) } });
      if (action === "login") {
        tries++;
        // CON-346: the key first (no password), then a wrong password, then the right one
        if (tries === 1) return route.fulfill({ status: 400, json: { error: "net_key" } });
        if (tries === 2) return route.fulfill({ status: 400, json: { error: "net_password" } });
        return route.fulfill({ json: { id: "p", os: "debian", port: 443, sni: "www.microsoft.com", auth: "password" } });
      }
      if (action === "use") active = body.id;
      if (action === "delete") { profiles = profiles.filter(p => p.id !== body.id); if (active === body.id) active = ""; }
      if (action === "save" && !body.id) { profiles = [...profiles, { id: "c", name: body.name, type: body.type }]; active = "c"; }
      return route.fulfill({ json: status() });
    });
    await page.goto("/console/#settings/network");
    const rows = page.locator("#network-list .net-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Office");
    const badge = page.locator("#network-status .status-pill");
    await expect(badge).toHaveClass(/ok/);
    await expect(rows.first().locator(".status-pill")).toHaveText(lang === "fa" ? "در حال استفاده" : "In use");
    await expect(page.locator("#network-indicator")).toBeVisible();
    // CON-355, CON-359: on a phone every row has one shape, also the one in use
    state = "retrying";
    await page.evaluate(() => (window as any).networkPoll());
    await expect(badge).toContainText(lang === "fa" ? "۳" : "3");
    const shapes = await rows.evaluateAll(list => list.map(row => {
      const box = (s: string) => row.querySelector(s)!.getBoundingClientRect();
      const name = box(".dev-name"), pill = box(".status-pill"), acts = box(".net-acts");
      return { pillBelow: pill.top >= name.bottom - 1, actsBelow: acts.top >= pill.bottom - 1,
        end: document.dir === "rtl" ? acts.left : acts.right, wide: row.scrollWidth <= row.clientWidth + 1 };
    }));
    for (const s of shapes) expect(s).toMatchObject({ pillBelow: true, actsBelow: true, wide: true });
    expect(Math.abs(shapes[0].end - shapes[1].end)).toBeLessThanOrEqual(1);
    state = "green";
    await page.evaluate(() => (window as any).networkPoll());
    // Use moves the route; every action ends in a toast
    await rows.nth(1).locator(".net-power").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "b" });
    await expect(page.locator(".toast.ok").last()).toBeVisible();
    // sing-box only by the owner's own button
    expect(calls).toEqual(["use"]);
    await page.locator("#network-install").click();
    await expect.poll(() => calls.includes("progress")).toBe(true);
    // New V2Ray with a QR scan
    await page.locator("#network-new").click();
    // CON-356: the form stands inside the page, no dialog
    const flow = page.locator("#network-flow");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(flow.locator("#network-name")).toBeVisible();
    await expect(page.locator("#network-new")).toBeDisabled();
    await flow.locator("#network-name").fill("Phone");
    await page.evaluate(() => {
      const win = window as any;
      win.BarcodeDetector = class { async detect() { return [{ rawValue: "trojan://x@example.org:443" }]; } };
      const stream = new MediaStream();
      Object.defineProperty(stream, "getTracks", { value: () => [{ stop() { win.cameraStopped = true; } }] });
      Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => stream } });
      HTMLMediaElement.prototype.play = async () => {};
      Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { get: () => 640 });
      Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { get: () => 480 });
    });
    await flow.locator("#network-scan").click();
    await expect(flow.locator("#network-link")).toHaveValue("trojan://x@example.org:443");
    await expect.poll(() => page.evaluate(() => (window as any).cameraStopped)).toBe(true);
    await flow.locator("[type=submit]").click();
    await expect.poll(() => sent.at(-1)).toMatchObject({ action: "save", id: "", name: "Phone", type: "v2ray", profile: "trojan://x@example.org:443" });
    await expect(rows).toHaveCount(3);
    // New SSH: fingerprint, key first, then the password with each reason in words; all inside the page
    await page.locator("#network-new").click();
    await flow.locator("#network-type").selectOption("ssh");
    await flow.locator("#network-address").fill("root@203.0.113.7");
    await flow.locator("[type=submit]").click();
    await expect(flow).toContainText("SHA256:");
    await expect(flow.locator("input")).toHaveCount(0);
    await expect(page.locator("#network-steps [data-step=ssh]")).toHaveAttribute("data-state", "run");
    await flow.locator("[type=submit]").click();
    await expect.poll(() => sent.filter(b => b.action === "login")).toEqual([{ action: "login", id: "h" }]);
    await expect(flow.locator(".note.bad")).not.toBeEmpty();
    await expect(page.locator("#network-steps [data-step=login]")).toHaveAttribute("data-state", "run");
    await flow.locator("#network-password").fill("wrong");
    await flow.locator("[type=submit]").click();
    await expect(page.locator(".toast.error").last()).toBeVisible();
    await flow.locator("#network-password").fill("right");
    await flow.locator("[type=submit]").click();
    await expect(flow).toContainText("Reality");
    await expect(flow.locator("input")).toHaveCount(0);
    await expect(page.locator("#network-steps [data-step=login]")).toHaveAttribute("data-state", "done");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    for (const [width, height] of [[320, 740], [740, 360]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await flow.locator("[data-value='']").click();
    await expect.poll(() => calls.at(-1)).toBe("cancel");
    expect(calls).not.toContain("confirm");
    // Delete asks first in Dalan's own box
    await rows.nth(0).locator(".net-delete").click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toContainText("Office");
    await dialog.locator(".actions .danger").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "delete", id: "a" });
    await expect(rows).toHaveCount(2);
    for (const [width, height] of [[320, 740], [740, 360], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("#network-new")).toBeVisible();
      expect(await page.locator("#card-network").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test("CON-357 an SSH install shows its steps and the reason of a failure", async ({ page }) => {
  let polls = 0;
  const base = { state: "off", mode: "off", version: "1.14.10", active: "", profiles: [], max: 10 };
  const steps = (...s: string[]) => ["download", "install", "service", "check"].map((id, i) => ({ id, state: s[i] || "wait", why: s[i + 4] || "" }));
  await page.route("**/api/network", route => {
    const body = route.request().postDataJSON();
    const a = body?.action;
    if (a === "host") return route.fulfill({ json: { id: "h", fingerprint: "SHA256:" + "a".repeat(43) } });
    if (a === "login") return route.fulfill({ json: { id: "p", os: "debian", port: 443, sni: "www.microsoft.com", auth: "key" } });
    if (a === "confirm") return route.fulfill({ json: { pending: "job", steps: steps() } });
    if (a === "progress") {
      polls++;
      if (polls === 1) return route.fulfill({ json: { pending: "job", steps: steps("done", "run") } });
      return route.fulfill({ status: 400, json: { error: "net_systemd" } });
    }
    return route.fulfill({ json: { ...base, steps: [{ id: "download", state: "done", why: "" }, { id: "install", state: "done", why: "" },
      { id: "service", state: "error", why: "systemd" }, { id: "check", state: "wait", why: "" }] } });
  });
  await page.goto("/console/#settings/network");
  await page.locator("#network-new").click();
  const flow = page.locator("#network-flow");
  await flow.locator("#network-type").selectOption("ssh");
  await flow.locator("#network-address").fill("root@203.0.113.7");
  await flow.locator("[type=submit]").click();
  await flow.locator("[type=submit]").click();
  await flow.locator("[type=submit]").click();
  const step = (id: string) => page.locator(`#network-steps [data-step=${id}]`);
  await expect(step("download")).toHaveAttribute("data-state", "done");
  await expect(step("install")).toHaveAttribute("data-state", "run");
  await expect(step("service")).toHaveAttribute("data-state", "error");
  await expect(step("service")).toContainText("systemd");
  await expect(step("check")).toHaveAttribute("data-state", "wait");
  await page.locator("#network-steps-close").click();
  await expect(page.locator("#network-steps")).toHaveCount(0);
});


for (const lang of ["fa", "en"]) for (const theme of ["dark", "light"]) {
  test(`CON-363 CON-364 CON-365 CON-366 CON-367 the report, a stopped route, clear reasons and a free page ${lang} ${theme}`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    const sent: any[] = [];
    let down = false, hold = false;
    const profiles = [{ id: "a", name: "Vm-no-ws", type: "v2ray" }, { id: "b", name: "SSH-London", type: "ssh" }];
    const status = { mode: "v2ray", state: "failed", attempt: 0, version: "1.14.10", active: "a", profiles, max: 10,
      reason: { count: 5, code: 1, line: "start outbound: dial tcp ex***.org:443: i/o timeout" } };
    const lines = ["2026-12-20 14:30:01.120 +03:30 action save", "2026-12-20 14:30:01.300 +03:30 sing-box exited with code 1 after 0.2 s"];
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON();
      const a = body?.action;
      if (a) sent.push(body);
      if (!a && down) return route.fulfill({ status: 502, json: { error: "HTTP 502" } });
      if (a === "log") return route.fulfill({ json: { lines } });
      if (a === "use" && hold) return;  // CON-364: an answer that never comes
      if (a === "save") return route.fulfill({ status: 400, json: { error: "net_refused", detail: "outbounds[0].security: unknown cipher" } });  // an older console still sends the words
      if (a === "host") return route.fulfill({ json: { id: "h", fingerprint: "SHA256:" + "a".repeat(43) } });
      if (a === "login") return route.fulfill({ json: { id: "p", os: "debian", port: 443, sni: "www.microsoft.com", auth: "key" } });
      if (a === "confirm") return route.fulfill({ json: { pending: "job", steps: [{ id: "download", state: "run" }], lines: ["port 443 is free", "latest sing-box v1.14.10 for linux-amd64"] } });
      if (a === "progress") return route.fulfill({ status: 400, json: { error: "net_remote_download", detail: "HTTPError 403" } });
      return route.fulfill({ json: status });
    });
    await page.goto("/console/#settings/network");
    // CON-366: a stopped route says why, in red, in the row in use
    const reason = page.locator("#network-list .net-on .net-reason");
    await expect(reason).toBeVisible();
    await expect(reason).toContainText(lang === "fa" ? "۵" : "5");
    await expect(reason).toContainText("ex***.org");
    await expect(page.locator("#network-status .status-pill")).toHaveClass(/bad/);
    // CON-363: the report with its lines, and Copy
    const log = page.locator("#network-log");
    await expect(log).toContainText("sing-box exited with code 1");
    await page.locator("#network-log-copy").click();
    await expect(page.locator(".toast").last()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("action save");
    // CON-364: no answer from the console is not "Offline"
    down = true;
    await page.evaluate(() => (window as any).networkPoll());
    await expect(page.locator("#network-status")).toContainText(lang === "fa" ? "کنسول پاسخ نمی‌دهد" : "Console not answering");
    down = false;
    // CON-364: while a start has no answer, New and stop still work
    status.state = "green";
    await page.evaluate(() => (window as any).networkPoll());
    hold = true;
    await page.locator("#network-list .net-row").nth(1).locator(".net-power").click();
    await expect.poll(() => sent.some(b => b.action === "use" && b.id === "b")).toBe(true);
    await page.locator("#network-list .net-row").nth(0).locator(".net-power").click();
    await expect.poll(() => sent.some(b => b.action === "use" && b.id === "")).toBe(true);
    await expect(page.locator("#network-new")).toBeEnabled();
    await page.locator("#network-new").click();
    const flow = page.locator("#network-flow");
    await expect(flow.locator("#network-name")).toBeVisible();
    // CON-365: one short sentence that points to Log, never the program's own words
    await flow.locator("#network-name").fill("Phone");
    await flow.locator("#network-link").fill("trojan://x@example.org:443");
    await flow.locator("[type=submit]").click();
    await expect(page.locator(".toast.error").last()).toHaveText(lang === "fa"
      ? "برنامهٔ sing-box این اتصال را نپذیرفت. علت در «گزارش» پایین همین صفحه است." : "sing-box did not accept this connection. The reason is in Log below.");
    await expect(page.locator("#toasts")).not.toContainText("cipher");
    // CON-367: the plan says what, where and how long; the steps show their lines and the failed step's reason
    await page.locator("#network-new").click();
    await flow.locator("#network-type").selectOption("ssh");
    await flow.locator("#network-address").fill("root@203.0.113.7");
    await flow.locator("[type=submit]").click();
    await flow.locator("[type=submit]").click();
    await expect(flow.locator("#network-plan-what")).toContainText(lang === "fa" ? "۴۴۳" : "443");
    await expect(flow.locator("#network-plan-time")).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await flow.locator("[type=submit]").click();
    await expect(page.locator("#network-lines")).toContainText("latest sing-box v1.14.10");
    await expect(page.locator("#network-steps [data-step=download]")).toHaveAttribute("data-state", "error");
    await expect(page.locator("#network-steps [data-step=download]")).toContainText("HTTPError 403");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await page.locator("#card-network").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  });
}

for (const lang of ["fa", "en"]) for (const theme of ["dark", "light"]) {
  test(`CON-368 CON-369 each connection shows its kind and a ping ${lang} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    const kinds = ["vless", "vmess", "trojan", "shadowsocks", "json", "ssh", "system"];
    const profiles = kinds.map((kind, i) => ({ id: "p" + i, name: "Connection with a long name " + i, type: kind === "ssh" || kind === "system" ? kind : "v2ray", kind }));
    let pings: Record<string, any> = {};
    const sent: any[] = [];
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON();
      if (body?.action && body.action !== "log") sent.push(body);
      if (body?.action === "log") return route.fulfill({ json: { lines: [] } });
      if (body?.action === "ping") {
        const ids = body.id ? [body.id] : profiles.map(p => p.id);
        for (const id of ids) pings[id] = { state: "run" };
        setTimeout(() => {
          pings = { p0: { state: "ok", ms: 120, tone: "good" }, p1: { state: "ok", ms: 450, tone: "fair" }, p2: { state: "ok", ms: 1300, tone: "slow" },
            p3: { state: "fail", why: "timeout" }, p4: { state: "fail", why: "refused" }, p5: { state: "ok", ms: 80, tone: "good" }, p6: { state: "vpn" } };
        }, 300);
      }
      return route.fulfill({ json: { mode: "v2ray", state: "green", attempt: 0, version: "1.14.10", active: "p0", profiles, max: 10, pings } });
    });
    await page.goto("/console/#settings/network");
    const rows = page.locator("#network-list .net-row");
    await expect(rows).toHaveCount(kinds.length);
    // CON-368: an icon tile and a label of the kind beside each name
    for (const [i, kind] of kinds.entries()) {
      await expect(rows.nth(i).locator(".net-kind-icon")).toHaveAttribute("data-kind", kind);
      await expect(rows.nth(i).locator(".net-kind-icon svg")).toHaveCount(1);
    }
    await expect(rows.nth(0).locator(".net-kind")).toHaveText("VLESS");
    await expect(rows.nth(4).locator(".net-kind")).toHaveText("JSON");
    await expect(rows.nth(5).locator(".net-kind")).toHaveText("SSH");
    // CON-369: Ping for all, then each row shows its time with a word, or a short reason
    await page.locator("#network-ping").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "ping" });
    await expect(page.locator(".toast.ok").last()).toBeVisible();
    await expect(rows.nth(0).locator(".net-ping")).toContainText(lang === "fa" ? "۱۲۰ ms" : "120 ms", { timeout: 5000 });
    await expect(rows.nth(0).locator(".net-ping")).toHaveClass(/good/);
    await expect(rows.nth(0).locator(".net-ping")).toContainText(lang === "fa" ? "خوب" : "good");
    await expect(rows.nth(1).locator(".net-ping")).toHaveClass(/fair/);
    await expect(rows.nth(2).locator(".net-ping")).toHaveClass(/slow/);
    await expect(rows.nth(3).locator(".net-ping")).toContainText(lang === "fa" ? "بدون پاسخ" : "No answer");
    // a system VPN answered in the server's place: said in words, with no ms and no good or slow
    await expect(rows.nth(6).locator(".net-ping")).toHaveText(lang === "fa" ? "VPN سیستم جواب داد، نه سرور" : "The system VPN answered, not the server");
    // one row's own button
    await rows.nth(3).locator(".net-ping-one").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "ping", id: "p3" });
    for (const [width, height] of [[320, 740], [390, 844], [740, 360]]) {
      await page.setViewportSize({ width, height });
      expect(await page.locator("#card-network").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await rows.evaluateAll(list => list.every(r => r.scrollWidth <= r.clientWidth + 1))).toBe(true);
    }
  });
}

test("CON-425 CON-426 update progress stays on the button and the log clears only after approval", async ({ page }) => {
  let lines = ["previous"], polls = 0;
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/api/network", route => {
    const action = route.request().postDataJSON()?.action;
    if (action === "clearLog") lines = ["12:30 log cleared"];
    if (action === "log" || action === "clearLog") return route.fulfill({ json: { lines } });
    if (action === "update") return route.fulfill({ json: { pending: "job" } });
    if (action === "progress") {
      if (++polls === 1) return route.fulfill({ json: { pending: "job", steps: [{ id: "download", state: "run", percent: 42 }, { id: "install", state: "wait" }] } });
      if (polls === 2) return route.fulfill({ json: { pending: "job", steps: [{ id: "download", state: "done" }, { id: "install", state: "run" }] } });
      lines.push("sing-box update done");
    }
    return route.fulfill({ json: { state: "off", mode: "off", active: "", version: "1.14", profiles: [], max: 0 } });
  });
  await page.goto("/console/#settings/network");
  const update = page.locator("#network-install"), log = page.locator("#network-log");
  await expect(update).toContainText("Update");
  await update.click();
  await expect(update).toBeDisabled();
  await expect(update).toHaveText("Downloading…");
  await expect(update).toHaveText("Downloading… 42%");
  await expect(update).toContainText("Install");
  await expect(page.locator("#network-steps")).toHaveCount(0);
  await expect(log).toContainText("update done");
  await page.locator("#network-log-clear").click();
  await page.locator("dialog[open] button").filter({ hasText: "Cancel" }).click();
  await expect(log).toContainText("previous");
  await page.locator("#network-log-clear").click();
  await page.locator("dialog[open] .danger").click();
  await expect(log).toHaveText("12:30 log cleared");
});

test("CON-426 a stalled update names its reason, and a page opened during a run shows its progress", async ({ page }) => {
  let busy = true, lines = ["sing-box update started"];
  await page.addInitScript(() => localStorage.setItem("dalan.lang", "en"));
  await page.route("**/api/network", route => {
    const action = route.request().postDataJSON()?.action;
    if (action === "log") return route.fulfill({ json: { lines } });
    if (action === "update") return route.fulfill({ json: { pending: "job" } });
    if (action === "progress") {
      lines = [...lines, "sing-box update failed: stalled no data from GitHub for 30 s"];
      return route.fulfill({ status: 400, json: { error: "net_stalled", detail: "no data from GitHub for 30 s" } });
    }
    return route.fulfill({ json: { state: "off", mode: "off", active: "", version: "1.14", profiles: [], max: 0, busy, program: busy ? "sing-box" : "",
      steps: busy ? [{ id: "download", state: "run", percent: 7 }, { id: "install", state: "wait" }] : [] } });
  });
  await page.goto("/console/#settings/network");
  const update = page.locator("#network-install");
  await expect(update).toHaveText("Downloading… 7%");
  await expect(update).toBeDisabled();
  busy = false;
  await expect(update).toHaveText("Update sing-box");
  await expect(update).toBeEnabled();
  await update.click();
  await expect(page.locator(".toast").filter({ hasText: "GitHub sent no more data" })).toBeVisible();
  await expect(page.locator("#network-log")).toContainText("update failed: stalled");
  await expect(update).toBeEnabled();
  await expect(page.locator("#network-steps")).toHaveCount(0);
});

const HEAD: Record<string, { tone: string, en: string, fa: string }> = {
  off: { tone: "idle", en: "Off", fa: "خاموش" }, orange: { tone: "warn", en: "Connecting", fa: "در حال اتصال" },
  green: { tone: "ok", en: "Connected · 120 ms", fa: "وصل · ۱۲۰ میلی‌ثانیه" }, blocked: { tone: "warn", en: "No traffic", fa: "ترافیک رد نمی‌شود" },
  retrying: { tone: "warn", en: "Retrying (attempt 3)", fa: "در حال تلاش دوباره (تلاش ۳)" }, red: { tone: "bad", en: "Offline", fa: "قطع" },
  failed: { tone: "bad", en: "Stopped", fa: "متوقف شد" },
  partial: { tone: "warn", en: "Only Claude works", fa: "فقط Claude کار می‌کند" },
  noai: { tone: "bad", en: "No AI works", fa: "هوش مصنوعی کار نمی‌کند" },
};
const POWER: Record<string, string> = { off: "play", failed: "play", orange: "connecting", retrying: "connecting" };
const works = (name: string) => ({ name, state: "ok", host: name === "claude" ? "api.anthropic.com" : "chatgpt.com", code: 405 });
const AI: Record<string, any[]> = { green: [works("claude"), works("codex")], partial: [works("claude"), { ...works("codex"), state: "region", code: 403 }],
  noai: [{ ...works("claude"), state: "access", code: 403 }, { ...works("codex"), state: "none", code: 0 }] };
for (const lang of ["fa", "en"] as const) for (const theme of ["dark", "light"]) {
  test(`CON-427 CON-358 one status badge beside the title, the reason in the row in use, a plain error ${lang} ${theme}`, async ({ page }) => {
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    let state = "off", vpn = false;
    const sent: any[] = [];
    const profiles = [{ id: "a", name: "Office", type: "v2ray", kind: "vless" }, { id: "b", name: lang === "fa" ? "سرور خانه" : "Home VPS", type: "ssh", kind: "ssh" }];
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON();
      if (body?.action === "log") return route.fulfill({ json: { lines: ["2026-12-22 16:46:01.120 +03:30 action save"] } });
      if (body?.action) sent.push(body);
      if (body?.action === "save") return route.fulfill({ status: 400, json: { error: "net_transport", detail: "" } });
      return route.fulfill({ json: { mode: state === "off" ? "off" : "v2ray", state, attempt: 3, ms: state === "green" ? 120 : null, version: "1.14.10",
        active: state === "off" ? "" : "a", profiles, max: 0, why: state === "blocked" ? "api.anthropic.com: timeout" : "", ai: AI[state] || [], vpn,
        reason: state === "failed" ? { count: 5, code: 1, line: "FATAL[0000] start outbound: dial tcp ex***.org:443: i/o timeout" } : null } });
    });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/console/#settings/network");
    const badge = page.locator("#network-status .status-pill"), card = page.locator("#card-network"), rows = page.locator("#network-list .net-row");
    await expect(rows).toHaveCount(2);
    for (const [name, want] of Object.entries(HEAD)) {
      state = name;
      await page.evaluate("networkPoll()");
      await expect(badge).toHaveText(want[lang]);
      await expect(badge).toHaveClass(new RegExp(want.tone));
      // the state is said once: its words are nowhere else on the page, and there is no section for it
      expect(await page.locator("#view-settings").evaluate((view, words) => [...view.querySelectorAll("*")].filter(e =>
        !e.children.length && e.textContent!.trim() === words && e.getClientRects().length).length, want[lang]), name).toBe(1);
      await expect(card.locator("#network-status, #network-active, .net-status")).toHaveCount(0);
      await expect(card.locator(".set-sec")).toHaveCount(3);
      // CON-444: one button; a red stop only while the tunnel runs, never for a route that stopped
      await expect(rows.first().locator(".net-power")).toHaveAttribute("data-state", POWER[name] ?? "stop");
      await expect(rows.nth(1).locator(".net-power")).toHaveAttribute("data-state", "play");
      await expect(rows.first().locator(".net-reason")).toBeVisible({ visible: ["blocked", "failed", "partial", "noai"].includes(name) });
      for (const [width, height] of [[320, 740], [390, 844], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        const at = await page.evaluate(() => {
          const box = (s: string) => document.querySelector(s)!.getBoundingClientRect(), rtl = document.dir === "rtl";
          const title = box("#set-title"), pill = box("#network-status .status-pill"), mid = (r: DOMRect) => (r.top + r.bottom) / 2;
          return { beside: Math.abs(mid(title) - mid(pill)) <= 1.5 && (rtl ? pill.right <= title.left : pill.left >= title.right),
            under: pill.top >= title.bottom - 1 && Math.abs(rtl ? pill.right - title.right : pill.left - title.left) <= 1,
            fits: document.documentElement.scrollWidth <= innerWidth };
        });
        expect(at.beside || (width === 320 && at.under), `${name} ${width}`).toBe(true);
        expect(at.fits).toBe(true);
        expect(await card.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
        if (["off", "green", "retrying", "failed", "partial", "noai"].includes(name) && width < 1280)
          await page.screenshot({ path: `test-results/session-card/network-${name}-${lang}-${theme}-${width}.png`, fullPage: true, animations: "disabled" });
      }
      await page.setViewportSize({ width: 320, height: 740 });
    }
    // CON-440: one short sentence per program that does not work, with its host; CON-438: the system VPN only beside a problem
    const reason = rows.first().locator(".net-reason"), fa = lang === "fa";
    const say = async (name: string, on: boolean) => { state = name; vpn = on; await page.evaluate("networkPoll()"); return (await reason.textContent())!.replace(/[\u2066-\u2069]/g, ""); };
    const next = fa ? "اتصال دیگری را انتخاب کنید؛ جزئیات در «گزارش» است." : "Use another connection; details are in Log.";
    const inside = fa ? "VPN سیستم هم روشن است و این اتصال از داخل آن رد می‌شود. یک بار با VPN خاموش امتحان کنید."
      : "The system VPN is on too, and this connection runs inside it. Try once with the VPN off.";
    expect(await say("partial", false)).toBe((fa ? "Codex کار نمی‌کند: chatgpt.com کشور این سرور را نمی‌پذیرد (کد ۴۰۳). "
      : "Codex does not work: chatgpt.com does not accept this server's country (code 403). ") + next);
    expect(await say("noai", true)).toBe((fa ? "Claude کار نمی‌کند: api.anthropic.com آدرس این سرور را نمی‌پذیرد (کد ۴۰۳). Codex کار نمی‌کند: chatgpt.com از این اتصال جواب نداد. "
      : "Claude does not work: api.anthropic.com refuses this server's address (code 403). Codex does not work: chatgpt.com did not answer through this connection. ")
      + next + " " + inside);
    await page.screenshot({ path: `test-results/session-card/network-noai-vpn-${lang}-${theme}-320.png`, fullPage: true, animations: "disabled" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await say("blocked", true)).toContain(inside);
    expect(await say("green", true)).toBe("");
    // no card around the boxes, as on the other settings pages
    await expect(card).toHaveCSS("border-top-width", "0px");
    // CON-358: one plain sentence, in the page's direction
    await page.locator("#network-new").click();
    await page.locator("#network-name").fill("Phone");
    await page.locator("#network-link").fill("vless://12345678-1234-1234-8234-123456789abc@example.org:443?type=kcp");
    await page.locator("#network-flow [type=submit]").click();
    const error = page.locator(".toast.error").last();
    await expect(error).toHaveText(lang === "fa" ? "ترابری این لینک اینجا کار نمی‌کند؛ لینک xhttp، ws، grpc، httpupgrade یا tcp همین سرور را بگیرید."
      : "This link's transport does not work here; use an xhttp, ws, grpc, httpupgrade or tcp link of the same server.");
    expect(await error.evaluate(e => getComputedStyle(e).direction)).toBe(lang === "fa" ? "rtl" : "ltr");
    const box = (await error.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= 320).toBe(true);
    await page.screenshot({ path: `test-results/session-card/network-toast-${lang}-${theme}-320.png`, animations: "disabled" });
    // the badge belongs to this page only
    await page.evaluate(() => { location.hash = "#settings/devices"; });
    await expect(page.locator("#card-devices")).toBeVisible();
    await expect(page.locator("#network-status")).toBeHidden();
  });
}

for (const lang of ["fa", "en"] as const) for (const theme of ["dark", "light"]) {
  test(`CON-431 CON-433 CON-434 Xray beside sing-box: a saved XHTTP link offers it, Remove asks and is refused in use ${lang} ${theme}`, async ({ page }) => {
    const fa = lang === "fa";
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    const sent: any[] = [];
    let xray = "", active = "a", polls = 0, own = ["sing-box"], done = false;
    let profiles = [{ id: "a", name: "Office", type: "v2ray", kind: "trojan", program: "sing-box" }];
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON(), action = body?.action;
      const status = () => ({ mode: active ? "v2ray" : "off", state: active ? "green" : "off", ms: 90, attempt: 0, version: "1.14.10", xray, own, active, profiles, max: 0 });
      if (action === "log") return route.fulfill({ json: { lines: ["2026-12-22 16:46:01.120 +03:30 xray install started"] } });
      if (action && action !== "progress") sent.push(body);
      if (action === "save") profiles = [...profiles, { id: "x", name: body.name, type: "v2ray", kind: "vless", program: "xray" }];
      if (action === "use") active = body.id;
      if (action === "remove") { xray = ""; own = ["sing-box"]; }
      if (action === "install") return route.fulfill({ json: { pending: "job" } });
      if (action === "progress") {
        polls++;
        if (!done) return route.fulfill({ json: { pending: "job", steps: [{ id: "download", state: "run", percent: 42 }, { id: "install", state: "wait" }] } });
        xray = "26.11.9"; own = ["sing-box", "xray"];
      }
      return route.fulfill({ json: status() });
    });
    const shot = (name: string) => page.screenshot({ path: `test-results/session-card/network-xray-${name}-${lang}-${theme}.png`, fullPage: true, animations: "disabled" });
    const fits = async () => {
      expect(await page.locator("#card-network").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    };
    await page.goto("/console/#settings/network");
    // two program rows of one shape: the same edges, the version or that it is missing, Remove only for the console's own copy
    const program = (id: string) => page.locator(`.net-programs [data-program-row="${id}"]`);
    const install = program("xray").locator(".net-program"), remove = (id: string) => program(id).locator(".net-remove");
    await expect(program("sing-box")).toContainText("sing-box 1.14.10");
    await expect(program("xray")).toContainText(fa ? "Xray نصب نیست" : "Xray is not installed");
    await expect(install).toHaveText(fa ? "نصب Xray" : "Install Xray");
    await expect(remove("sing-box")).toBeVisible();
    await expect(remove("xray")).toHaveCount(0);
    const edges = await page.evaluate(() => ["sing-box", "xray"].map(id => {
      const row = document.querySelector(`[data-program-row="${id}"]`)!, box = (s: string) => row.querySelector(s)!.getBoundingClientRect(), rtl = document.dir === "rtl";
      return [row.getBoundingClientRect().left, rtl ? box(".set-label").right : box(".set-label").left, rtl ? box(".net-program").right : box(".net-program").left];
    }));
    for (const i of [0, 1, 2]) expect(Math.abs(edges[0][i] - edges[1][i])).toBeLessThanOrEqual(1);
    expect(sent).toEqual([]);   // opening the page installs nothing

    // the form says what this link needs; it is saved with no error and the route in use stays
    await page.locator("#network-new").click();
    await page.locator("#network-name").fill(fa ? "برلین" : "Berlin");
    await page.locator("#network-link").fill("vless://12345678-1234-1234-8234-123456789abc@example.org:443?type=xhttp&path=%2F");
    await expect(page.locator("#network-need")).toContainText("Xray");
    await page.locator("#network-flow [type=submit]").click();
    await expect(page.locator(".toast.ok").last()).toContainText("Xray");
    await expect(page.locator(".toast.error")).toHaveCount(0);
    const row = page.locator("#network-list [data-key=x]");
    await expect(row.locator(".net-need")).toContainText(fa ? "به Xray نیاز دارد" : "needs Xray");
    await expect(row.locator(".net-power")).toHaveCount(0);
    await expect(page.locator("#network-list .net-on")).toHaveAttribute("data-key", "a");
    await fits();
    await shot("missing");

    // Install from the connection's row: both Xray buttons show the same step, sing-box's waits
    await row.locator(".net-program").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "install", program: "xray" });
    for (const b of [row.locator(".net-program"), install]) {
      await expect(b).toContainText(fa ? "۴۲" : "42");
      await expect(b).toBeDisabled();
    }
    await expect(program("sing-box").locator(".net-program")).toBeDisabled();
    await expect(program("sing-box").locator(".net-program")).not.toHaveClass(/busy/);
    await expect(remove("sing-box")).toBeDisabled();
    await fits();
    done = true;
    await expect(program("xray")).toContainText("Xray 26.11.9");
    await expect(install).toHaveText(fa ? "به‌روزرسانی Xray" : "Update Xray");
    await expect(row.locator(".net-need")).toHaveCount(0);
    await row.locator(".net-power").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "x" });
    await expect(row).toHaveClass(/net-on/);

    // CON-434: in use: the dialog names the connection and nothing is sent
    const dialog = page.locator("dialog[open]");
    await remove("xray").click();
    await expect(dialog).toContainText(fa ? "برلین" : "Berlin");
    await expect(dialog.locator("button")).toHaveCount(1);
    await shot("in-use");
    await dialog.locator("button").click();
    expect(sent.some(b => b.action === "remove")).toBe(false);
    // idle: it asks, names the connections that need it, and they stay
    await row.locator(".net-power").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "" });
    await remove("xray").click();
    await expect(dialog).toContainText(fa ? "برلین" : "Berlin");
    await expect(dialog).not.toContainText("Office");
    await dialog.locator(".actions .danger").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "remove", program: "xray" });
    await expect(row.locator(".net-need")).toBeVisible();
    await expect(page.locator("#network-list .net-row")).toHaveCount(2);
    for (const [width, height] of [[320, 740], [740, 360], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await fits();
    }
    await shot("wide");
  });
}

for (const lang of ["fa", "en"] as const) for (const theme of ["dark", "light"]) {
  test(`CON-436 an Xray that is too old: the connection says to press Update Xray ${lang} ${theme}`, async ({ page }) => {
    const fa = lang === "fa";
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    let xray = "26.3.27", profiles = [{ id: "x", name: "Berlin", type: "v2ray", kind: "vless", program: "xray" }];
    const sent: any[] = [];
    await page.route("**/api/network", route => {
      const body = route.request().postDataJSON(), action = body?.action;
      if (action === "log") return route.fulfill({ json: { lines: [] } });
      if (action) sent.push(body);
      if (action === "save") profiles = [...profiles, { ...profiles[0], id: "y", name: body.name }];
      if (action === "update") xray = "26.12.22";
      return route.fulfill({ json: { mode: "off", state: "off", attempt: 0, version: "1.14.10", xray, old: xray === "26.3.27" ? ["xray"] : [], own: ["xray"], active: "", profiles, max: 0 } });
    });
    const says = fa ? "نسخهٔ Xray برای این اتصال قدیمی است. دکمهٔ «به‌روزرسانی Xray» را بزنید." : "This connection needs a newer Xray. Press Update Xray.";
    await page.goto("/console/#settings/network");
    const row = page.locator("#network-list [data-key=x]");
    await expect(row.locator(".net-need .note")).toHaveText(says);
    await expect(row.locator(".net-program")).toHaveText(fa ? "به‌روزرسانی Xray" : "Update Xray");
    await expect(row.locator(".net-power")).toHaveCount(0);
    // a new link: the form and the toast say the same
    await page.locator("#network-new").click();
    await page.locator("#network-name").fill("Phone");
    await page.locator("#network-link").fill("vless://12345678-1234-1234-8234-123456789abc@example.org:443?type=xhttp&path=%2F");
    await expect(page.locator("#network-need")).toHaveText(says);
    await page.locator("#network-flow [type=submit]").click();
    await expect(page.locator(".toast.ok").last()).toHaveText(says);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/session-card/network-xray-old-${lang}-${theme}.png`, fullPage: true, animations: "disabled" });
    await row.locator(".net-program").click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "update", program: "xray" });
    await expect(row.locator(".net-need")).toHaveCount(0);
    await expect(row.locator(".net-power")).toBeVisible();
  });
}

for (const lang of ["fa", "en"] as const) for (const theme of ["dark", "light"]) {
  test(`CON-444 one button starts, cancels and stops a connection ${lang} ${theme}`, async ({ page }) => {
    const fa = lang === "fa";
    const NAMES = { play: fa ? "وصل کردن" : "Connect", cancel: fa ? "در حال اتصال؛ برای لغو بزنید" : "Connecting, press to cancel",
      wait: fa ? "در حال اتصال" : "Connecting", stop: fa ? "توقف" : "Stop" };
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(([l, th]) => {
      localStorage.setItem("dalan.lang", l); localStorage.setItem("dalan.theme", th);
    }, [lang, theme]);
    const sent: any[] = [];
    let active = "", state = "off", refuse = false, held = false, answer = () => {}, hold = false;
    const profiles = [{ id: "a", name: "Office", type: "v2ray", kind: "vless" }, { id: "b", name: fa ? "سرور خانه" : "Home VPS", type: "ssh", kind: "ssh" }];
    await page.route("**/api/network", async route => {
      const body = route.request().postDataJSON(), action = body?.action;
      if (action === "log") return route.fulfill({ json: { lines: [] } });
      if (action) sent.push(body);
      if (action === "use" && refuse) return route.fulfill({ status: 400, json: { error: "net_profile" } });
      if (action === "use" && hold) await new Promise<void>(done => { answer = done; held = true; });
      if (action === "use") { active = body.id; state = active ? "orange" : "off"; }
      if (action === "reset") state = "orange";
      return route.fulfill({ json: { mode: active ? "v2ray" : "off", state, attempt: 2, ms: state === "green" ? 120 : null, version: "1.14.10", active, profiles, max: 0,
        ai: AI[state] || [], reason: state === "failed" ? { count: 5, code: 1, line: "i/o timeout" } : null } });
    });
    await page.goto("/console/#settings/network");
    const rows = page.locator("#network-list .net-row"), a = rows.nth(0).locator(".net-power"), b = rows.nth(1).locator(".net-power");
    await expect(rows).toHaveCount(2);
    const is = async (button: typeof a, shown: string, name: string) => {
      await expect(button).toHaveAttribute("data-state", shown);
      await expect(button).toHaveAttribute("aria-label", name);
      await expect(button).toHaveAttribute("title", name);
      await expect(button).toHaveText("");
    };
    const now = async (next: string) => { state = next; await page.evaluate("networkPoll()"); };
    const red = () => a.evaluate(e => {
      const probe = document.createElement("i");
      probe.style.color = "var(--danger)"; e.append(probe);
      const same = getComputedStyle(e).color === getComputedStyle(probe).color;
      probe.remove();
      return same;
    });
    // one button of the row's size at the end edge, in every state, with nothing out of the screen
    const shape = async (name: string) => {
      for (const [width, height] of [[320, 740], [740, 360], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const at = await rows.evaluateAll(list => list.map(row => {
          const box = (s: string) => row.querySelector(s)!.getBoundingClientRect(), rtl = document.dir === "rtl";
          const power = box(".net-power"), other = box(".net-delete");
          return { count: row.querySelectorAll(".net-power").length, end: rtl ? power.left : power.right, w: power.width - other.width, h: power.height - other.height,
            line: (power.top + power.bottom - other.top - other.bottom) / 2, last: rtl ? power.right <= other.left : power.left >= other.right,
            words: [...row.querySelectorAll(".net-acts button")].map(e => e.textContent).join("") };
        }));
        for (const r of at) {
          expect(r, `${name} ${width}`).toMatchObject({ count: 1, last: true, words: "" });
          for (const d of [r.w, r.h, r.line, r.end - at[0].end]) expect(Math.abs(d), `${name} ${width}`).toBeLessThanOrEqual(1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await page.setViewportSize({ width: 320, height: 740 });
      await page.screenshot({ path: `test-results/session-card/network-power-${name}-${lang}-${theme}-320.png`, fullPage: true, animations: "disabled" });
    };
    await is(a, "play", NAMES.play);
    await is(b, "play", NAMES.play);
    await shape("off");
    // the play triangle points to the right in both directions: a media sign, not an arrow of the page
    expect(await a.locator("svg").evaluate(e => getComputedStyle(e).transform)).toBe("none");

    // a press: connecting, off until the console answers
    hold = true;
    await a.click();
    await is(a, "connecting", NAMES.wait);
    await expect(a).toBeDisabled();
    await expect(a).toHaveAttribute("aria-busy", "true");
    await is(b, "play", NAMES.play);
    await expect.poll(() => held).toBe(true);
    hold = false; answer();
    expect(sent.at(-1)).toEqual({ action: "use", id: "a" });
    // the console connects: the ring stays and a press cancels
    await is(a, "connecting", NAMES.cancel);
    await expect(a).toBeEnabled();
    await expect(a).toHaveAttribute("aria-busy", "true");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await a.locator("span").evaluate(e => getComputedStyle(e).animationName)).toBe("none");
    await shape("connecting");
    await a.click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "" });
    await is(a, "play", NAMES.play);

    // connected by the check only, in place: a red stop
    await a.click();
    await is(a, "connecting", NAMES.cancel);
    state = "green";   // no press and no reload: the page follows by itself
    await is(a, "stop", NAMES.stop);
    await expect(a).not.toHaveAttribute("aria-busy", "true");
    expect(await red()).toBe(true);
    await shape("connected");

    // a refused start of another one: its reason in a toast, and the one that runs stays
    refuse = true;
    await b.click();
    await expect(page.locator(".toast.error").last()).toBeVisible();
    await is(b, "play", NAMES.play);
    await is(a, "stop", NAMES.stop);
    refuse = false;
    // the switch
    await b.click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "b" });
    await is(b, "connecting", NAMES.cancel);
    await is(a, "play", NAMES.play);
    await a.click();
    await is(a, "connecting", NAMES.cancel);

    // the tunnel runs but no AI answers: stop, with the reason and no Connected
    const reason = rows.nth(0).locator(".net-reason");
    await now("noai");
    await is(a, "stop", NAMES.stop);
    await expect(reason).toBeVisible();
    await expect(page.locator("#network-status .status-pill")).toHaveClass(/bad/);
    await now("retrying");
    await is(a, "connecting", NAMES.cancel);
    // the route stopped: play with the reason, and a press starts it from zero
    await now("failed");
    await is(a, "play", NAMES.play);
    await expect(reason).toContainText("i/o timeout");
    await expect(reason).not.toContainText(fa ? "اتصال دوباره" : "Reset");
    await shape("failed");
    await a.click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "reset" });
    await is(a, "connecting", NAMES.cancel);
    await now("green");
    await a.click();
    await expect.poll(() => sent.at(-1)).toEqual({ action: "use", id: "" });
    await is(a, "play", NAMES.play);
    await expect(page.locator(".net-reset, #network-list [data-act]")).toHaveCount(0);
  });
}
