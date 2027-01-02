// CON-474, CON-475: Dalan's passkey gate before the test console, as PasskeyGate.AllowAsync answers: signed out, a GET goes to
// /.dalan/passkey?r=... and anything else gets 401; an event stream that is open stays open. Each test has its own world, named by
// the cookie `gate`; POST /gate-control changes it ({ out: true }, ...) and GET reads it. In the server, not in page.route: a
// routed request never meets a redirect, and the service worker's requests pass a route by.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const worlds = new Map();
export const nameOf = request => /(?:^|; )gate=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
/** out: the passkey session is over; old: only the console's own cookie is; status: every answer is this; slow: ms before the
 *  passkey page; alone: a console with no Dalan (401 for all); mute: a message is taken but its events are lost, until the page
 *  connects again (the console's backlog) or sends again; lose: a message never arrives; echo: a taken message shows in the chat;
 *  stuck: uploads fail; hang: a request is never answered, not even later, like one a phone left behind when it slept.
 *  CON-626: sw: the service worker and files as the console sends them (plain: as it sent them before); build: the console's build;
 *  turn {at, build}: it changes as the file `at` is asked; cutAt: the line drops at that file; bad: a file that is not the one of
 *  the list; down: no request gets through; other: another page answers in the console's place; asked: the files sent; homes: page loads. */
export function worldOf(name) {
  if (!worlds.has(name)) worlds.set(name, { out: false, old: false, status: 0, slow: 0, alone: false, mute: false, lose: false, echo: false, stuck: false, hang: false,
    sw: false, plain: false, build: "test", turn: null, cutAt: "", bad: "", down: false, other: false, asked: [], homes: 0,
    csrf: "c1", taken: [], got: [], sends: [], missed: [], chats: [], pages: 0, logins: 0, uploads: 0, returns: [], streams: new Set() });
  return worlds.get(name);
}
const json = (response, body, status = 200) => { response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body)); return true; };
const read = (request, done) => { const parts = []; request.on("data", part => parts.push(part)); request.on("end", () => done(Buffer.concat(parts))); return true; };

/** A stand-in for Dalan's passkey page: it asks for the passkey at once, then goes to the address the gate gives. */
const LOGIN = `<!doctype html><title>Passkey</title><button id="go" disabled>Log in</button><script>
(async () => {
  try {
    await navigator.credentials.get({ publicKey: {} });
    const back = new URLSearchParams(location.search).get("r") || "/";
    const answer = await fetch("/.dalan/passkey/login", { method: "POST", body: JSON.stringify({ return: back }) });
    location.replace((await answer.json()).next);
  } catch { document.getElementById("go").disabled = false; }
})();
</script>`;

/** True when it answered; `state` is the console's /api/state. */
export function gateAnswer(request, response, path, state) {
  const name = nameOf(request);
  if (!name) return false;
  const w = worldOf(name), get = request.method === "GET" || request.method === "HEAD";
  const event = body => { for (const stream of w.streams) stream.write(`data: ${JSON.stringify(body)}\n\n`); };
  const catchUp = () => { if (!w.mute) for (const body of w.missed.splice(0)) event(body); };
  if (path === "/gate-control") {
    if (get) return json(response, { ...w, streams: w.streams.size });
    return read(request, body => {
      const change = JSON.parse(body);
      if (change.drop) for (const stream of w.streams) stream.end();
      delete change.drop; Object.assign(w, change);
      if (change.release) catchUp();
      json(response, {});
    });
  }
  if (w.hang) return true;
  if (w.down) { request.socket.destroy(); return true; }
  if (path === "/.dalan/passkey" && get) {
    if (request.headers["sec-fetch-mode"] === "navigate") { w.pages++; w.returns.push(new URL(request.url, "http://x").searchParams.get("r")); }
    setTimeout(() => response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(LOGIN), w.slow);
    return true;
  }
  if (path === "/.dalan/passkey/login" && !get) return read(request, body => {
    const back = JSON.parse(body).return ?? "/";
    w.logins++; w.out = false; json(response, { next: /^\/(?![/\\])/.test(back) ? back : "/" });
  });
  if (!path.startsWith("/console/")) return false;
  if (w.status) { response.writeHead(w.status, { "Content-Type": "text/html" }).end("<p>site_offline</p>"); return true; }
  if (w.alone) return json(response, { error: "log in on this computer: console open" }, 401);
  if (w.out) {
    if (!get) { response.writeHead(401, { "Content-Type": "text/html; charset=utf-8", "Dalan-Error": "passkey_required", "Cache-Control": "no-store" }).end("<p>passkey_required</p>"); return true; }
    response.writeHead(302, { Location: "/.dalan/passkey?r=" + encodeURIComponent(request.url), "Cache-Control": "no-store" }).end();
    return true;
  }
  if (path === "/console/" || path === "/console/index.html") {
    w.homes++;
    if (w.old) { w.old = false; w.csrf = "c2"; }  // the page's answer renews the console's cookie
    if (w.other) { response.writeHead(200, { "Content-Type": "text/html" }).end("<title>Log in</title>"); return true; }
  }
  if (!/^\/console\/(api|sse)\//.test(path)) return false;
  if (w.old) return json(response, { error: "session expired: reload the page", reload: true }, 401);
  if (!get && request.headers["x-csrf"] !== w.csrf) return json(response, { error: "bad csrf token" }, 403);
  if (path === "/console/api/state") return json(response, { ...state, csrf: w.csrf, send_wait: w.sendWait ?? 3, send_retry_max: 4, project_mains: w.mains ?? state.project_mains,
    upload: { chunk_kb: 256, tries: 5, backoff: 0.2, backoff_max: 0.5, wait: 90, max_files: 10, max_mb: 20 } });
  if (path === "/console/api/build" && w.sw) return json(response, { build: w.build });
  const asked = new URL(request.url, "http://x").searchParams;
  if (path === "/console/api/history") return json(response, { session: {}, reactions: {}, taken: (asked.get("sent") ?? "").split(",").filter(id => w.taken.some(m => m.id === id)), items: [{ kind: "user", text: "the first question", at: 1764700000 },
    { kind: "assistant", text: "the first answer", at: 1764700010 }, ...w.taken.map(m => ({ kind: "user", text: m.text, images: m.images, at: 1764700020, qid: m.id }))] });
  if (path === "/console/api/image") { response.writeHead(200, { "Content-Type": "image/png" }).end(PNG); return true; }
  if (path === "/console/api/upload") return read(request, () => {
    if (w.stuck) { request.socket.destroy(); return; }
    w.uploads++; json(response, { image: "api/image?id=t1", name: "paste.png", size: PNG.length });
  });
  if (path === "/console/sse/chat") {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    response.write(`data: ${JSON.stringify({ t: "stream", id: "s1" })}\n\n`);
    w.streams.add(response); response.on("close", () => w.streams.delete(response));
    w.chats.push(Object.fromEntries(asked)); catchUp();
    return true;
  }
  if (path === "/console/api/stream") return read(request, body => {
    for (const m of JSON.parse(body).msgs ?? []) {
      w.got.push(m.t);
      if (m.t === "ping" && !w.lose) event({ t: "pong" });
      if (m.t !== "send") continue;
      w.sends.push(m);
      if (w.lose) continue;
      if (w.refusal) {
        event({ t: "error", unsent: true, text: w.refusal });
        event({ t: "ack", id: m.id, ok: false, why: w.refusal });
        continue;
      }
      if (!w.taken.some(x => x.id === m.id)) {  // CON-113: an id is taken once
        w.taken.push({ id: m.id, text: m.text, images: m.images });
        if (w.echo) w.missed.push({ t: "user", text: m.text, images: m.images, qid: m.id,
          ...(w.queue ? { queued: true, why: w.queue } : {}) });
      }
      w.missed.push({ t: "ack", id: m.id, ok: true }); catchUp();
    }
    json(response, { ok: true });
  });
  return false;
}
