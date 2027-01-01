// The test server of the browser tests (CON-30, CON-31): the real page of the console with made-up answers. Plain Node, no packages.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { speechFiles, speechState } from "./fakeSpeech.mjs";
import { gateAnswer, nameOf, worldOf } from "./passkey-gate.mjs";

const uiRoot = process.env.UI_SOURCE ?? join(fileURLToPath(new URL(".", import.meta.url)), "../..");
const port = Number(process.env.APP_PORT ?? 4173);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".json": "application/json" };

// CON-30, CON-31: the console's own page (src/Console/web) under /console/, with the answers of its /api calls
// for one project (ArcaneBot) and no session; its event stream opens and stays quiet. Like the agent, {{V}} is a build id.
const consoleWeb = join(uiRoot, "src/Console/web"), consoleUi = join(uiRoot, "src/Console/ui");
// CON-549: the policies the real console sends, read from its code: the speech worker's always, the page's for "/console/?csp".
const httpCode = readFileSync(join(uiRoot, "src/Console/Http.cs"), "utf8");
const policy = name => [...(new RegExp(`const string ${name} =([\\s\\S]*?");`).exec(httpCode)?.[1] ?? "").matchAll(/"([^"]*)"?/g)].map(m => m[1]).join("");
const consoleAnswers = {
  "/console/api/speech": speechState,
  "/console/api/state": { user: "test", send_wait: 2, send_retry_max: 30, csrf: "x", accounts: [{ name: "pc", label: "pc", added: "", note: "" }], workspaces: [], projects: [{ name: "ArcaneBot", folders: ["/work/arcane"] }],
    shell_enabled: false, default_account: "pc", chats_dir: "/home/test/.local/share/dalan/console-chats", version: { status: "ok", installed: "2.1.0", message: "" }, chats: [], terms: [],
    models: { claude: ["default", "opus", "sonnet"], codex: ["gpt-5"], strong: { claude: "opus", codex: "default" }, efforts: { claude: ["low", "medium", "high", "xhigh", "max"], codex: ["low", "medium", "high", "xhigh"] }, free: ["*instant*"], codex_installed: false },
    main_defaults: { engine: "claude", mode: "auto", "model.claude": "default", "model.codex": "default", "model.cloud": "default", "effort.claude": "default", "effort.codex": "default" }, main_saved: false },  // CON-142
  "/console/api/network": { mode: "off", state: "off", version: "", active: "", profiles: [], max: 10 },
  "/console/api/usage": [], "/console/api/codex-usage": [], "/console/api/sessions": [
    ...["one", "two", "three"].map((name, index) => ({ id: `aaaaaaa${index}-bbbb-cccc-dddd-eeeeeeeeeeee`, cwd: "/work/arcane", title: `Session ${name}`, named: true, first: "", last: "", created: 1, last_activity: 1764700000 - index, allowed: true, archived: false, project: "ArcaneBot" })),
    { id: "ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee", cwd: "/elsewhere", title: "Outside", named: true, first: "", last: "", created: 1, last_activity: 1764600000, allowed: false, archived: false, project: null },
  ], "/console/api/build": { build: "test" },
  // CON-168: the project's usage on its settings' Usage tab, and the memory its Memory tab lists
  "/console/api/projects/usage": { project: "ArcaneBot", days: 90, total: 184250, sessions: 2, threads: 1, rows: [
    { sid: "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session one", thread: false, tokens: 120400 },
    { sid: "aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Review the release notes", thread: true, tokens: 51850 },
    { sid: "aaaaaaa2-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Session three", thread: false, tokens: 12000 },
  ] },
  "/console/api/memory": { max: 8000, used: 96, items: [
    { id: "a1", text: "Never push straight to main.", project: "", added: "2026-12-01" },
    { id: "a2", text: "Run the tests before each pull request.", project: "ArcaneBot", added: "2026-12-09" },
  ] },
};
/** A file of the page as a build has it, or null. In a CON-626 world every script and style sheet also says its build. */
function pageFile(name, world) {
  const shared = ["tokens.css", "controls.css"].includes(name), file = normalize(join(shared ? consoleUi : consoleWeb, name));
  if ((!shared && !file.startsWith(consoleWeb)) || !existsSync(file) || statSync(file).isDirectory()) return null;
  const body = readFileSync(file), kind = extname(file), build = world?.build ?? "test";
  if (name === "index.html") return Buffer.from(body.toString("utf8").replaceAll("{{NAME}}", "Console").replaceAll("{{V}}", build)
    .replaceAll("{{BUILD}}", "fixture").replaceAll("{{VERSION}}", "2.1.0")
    .replaceAll("{{TOUCH_ICON}}", "static/apple-touch-icon.png").replaceAll("{{MANIFEST}}", "static/manifest.webmanifest"));
  if (kind === ".js") return Buffer.from(body.toString("utf8").replaceAll("{{V}}", build) + (world ? `\n;(globalThis.builds ||= new Set()).add("${build}");` : ""));
  return world && kind === ".css" ? Buffer.concat([body, Buffer.from(`\nhtml { --made-${name.replace(/\W/g, "-")}: ${build}; }`)]) : body;
}
const sum = body => createHash("sha256").update(body).digest("hex");
/** CON-629: static/files.json, as Api.cs makes it. */
function fileList(world) {
  const names = ["tokens.css", "controls.css", ...readdirSync(consoleWeb, { recursive: true }).map(name => name.replaceAll("\\", "/"))]
    .filter(name => [".js", ".css", ".woff2", ".svg"].includes(extname(name)) && name !== "sw.js").sort();
  return { build: world.build, files: Object.fromEntries(names.map(name => {
    const body = pageFile(name, world);
    return [name, { size: body.length, v: world.bad === name ? "0".repeat(64) : sum(body) }];
  })) };
}
/** CON-626, CON-629: a file with its ETag and gzip, as the console sends it; what was sent is written down. */
function sendFile(request, response, name, headers, world) {
  if (world.cutAt === name) { request.socket.destroy(); return; }
  if (world.turn?.at === name) { world.build = world.turn.build; world.turn = null; }
  let body = name === "files.json" ? Buffer.from(JSON.stringify(fileList(world))) : pageFile(name, world);
  const tag = `W/"${sum(body).slice(0, 16)}"`, zip = !world.plain && /\bgzip\b/.test(request.headers["accept-encoding"] ?? "") && /^(text|application\/json|image\/svg)/.test(headers["Content-Type"]);
  if (!world.plain && name !== "index.html") headers.ETag = tag;
  const same = headers.ETag && request.headers["if-none-match"] === tag;
  if (same) body = Buffer.alloc(0); else if (zip) { body = gzipSync(body); headers["Content-Encoding"] = "gzip"; }
  world.asked.push({ name, status: same ? 304 : 200, size: body.length });
  response.writeHead(same ? 304 : 200, { ...headers, "Cache-Control": name === "index.html" ? "no-store" : "no-cache" }).end(body);
}
const chatStreams = new Set(), termStreams = new Set(), speechTests = new Map();
function consoleAnswer(request, response, path) {
  if (!path.startsWith("/console/")) return false;
  if (path === "/console/sse/chat" || path === "/console/sse/term") {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    response.write(`data: ${JSON.stringify({ t: "stream", id: "s1" })}\n\n`);
    const streams = path === "/console/sse/chat" ? chatStreams : termStreams;
    streams.add(response); response.on("close", () => streams.delete(response));
    return true;
  }
  if (path === "/console/api/stream") {  // CON-113: like the console, every message the page sends is answered with an ack
    let text = "";
    request.on("data", part => { text += part; });
    request.on("end", () => {
      for (const m of JSON.parse(text || "{}").msgs ?? [])
        if (m.t === "send" && m.id) for (const s of chatStreams) s.write(`data: ${JSON.stringify({ t: "ack", id: m.id, ok: true })}\n\n`);
        else if (m.t === "unqueue") for (const s of chatStreams) s.write(`data: ${JSON.stringify({ t: "unqueued", qid: m.id, removed: true })}\n\n`);  // CON-277
      response.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true}');
    });
    return true;
  }
  const answer = consoleAnswers[path];
  if (answer) { response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(answer)); return true; }
  if (path === "/console/api/sessions/bulk") {  // CON-37: answers as if all went well
    let text = "";
    request.on("data", part => { text += part; });
    request.on("end", () => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ done: JSON.parse(text).sids.length, failed: [] })));
    return true;
  }
  // CON-556: a test names itself in a cookie, which the service worker's requests carry too; "hold" keeps the model half sent.
  const who = /(?:^|; )speech-test=([^;]+)/.exec(request.headers.cookie ?? "")?.[1];
  if (path === "/console/speech-test") { response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(speechTests.get(who) ?? { asked: [], cut: 0 })); return true; }
  if (path === "/console/api/speech/file") {
    const id = new URL(request.url, "http://x").searchParams.get("id"), file = speechFiles[id];
    const seen = who && (speechTests.get(who) ?? speechTests.set(who, { asked: [], cut: 0 }).get(who));
    seen?.asked.push(id);
    response.writeHead(200, { "Content-Type": "application/octet-stream" });
    if (who?.startsWith("hold") && id === "model") { response.write(file.subarray(0, file.length >> 1)); response.on("close", () => { seen.cut++; }); }
    else response.end(file);
    return true;
  }
  if (path.startsWith("/console/api/")) { response.writeHead(200, { "Content-Type": "application/json" }).end("{}"); return true; }
  // CON-556: the console's service worker, at its real place, only for a test that names itself: the others run without one.
  const gate = nameOf(request), world = gate && worldOf(gate).sw ? worldOf(gate) : null;
  const name = ["/console/", "/console/index.html"].includes(path) ? "index.html" : path === "/console/sw.js" && (who || world) ? "sw.js" : path.replace("/console/static/", "");
  const body = name === "files.json" && world ? "" : pageFile(name, world);
  if (body === null) { response.writeHead(404).end(); return true; }
  const csp = name === "speech-worker.js" ? policy("SpeechCsp") : name === "sw.js" || request.url.endsWith("/?csp") ? policy("Csp") : "";
  const headers = { "Content-Type": types[extname(name)] ?? "application/octet-stream", ...(csp && { "Content-Security-Policy": csp }) };
  if (world) sendFile(request, response, name, headers, world);
  else response.writeHead(200, headers).end(body);
  return true;
}

createServer((request, response) => {
  request.url = request.url.replace(/^\/second\//, "/console/");  // CON-626: another console on the same host
  const path = new URL(request.url, `http://localhost:${port}`).pathname;
  if (!gateAnswer(request, response, path, consoleAnswers["/console/api/state"]) && !consoleAnswer(request, response, path)) response.writeHead(404).end();
}).listen(port, "localhost");
