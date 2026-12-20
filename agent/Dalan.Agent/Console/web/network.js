/* CON-338..341, CON-345..347. The browser gets only state, names and types, and the short-lived approval steps. */
"use strict";

const network = { mode: "off", state: "off", attempt: 0, version: "", active: "", profiles: [], max: 10 };
const networkTone = state => ({ green: "ok", orange: "warn", retrying: "warn", red: "bad" })[state] || "idle";
/** CON-359: a lost route says which try runs ("Retrying (attempt 3)"). */
const networkLabel = state => state === "retrying" ? t("net_retrying", { n: L.num(Math.max(1, network.attempt || 0)) }) : t("net_" + state);
function networkPill(state) {
  return h("span", { class: "status-pill " + networkTone(state) },
    h("span", { class: "dot", "aria-hidden": true }), h("span", {}, networkLabel(state)));
}
/** CON-347: the server's reason in words (net_password, net_key, ...), else the general failure. */
const NET_REASONS = ["xhttp", "transport", "password", "nopassword", "key", "unreachable", "hostkey", "os", "systemd", "python", "sudo", "exists", "limit", "profile", "system"];
const networkError = e => {
  const code = String(e?.message || "").replace(/^net_/, "");
  return NET_REASONS.includes(code) ? t("netErr_" + code) : t("netFailed");
};

function networkPaint() {
  const indicator = $("#network-indicator"), state = network.state;
  indicator.hidden = state === "off";
  indicator.className = "net-signal " + networkTone(state);
  indicator.title = t("network") + " · " + networkLabel(state);
  const brand = indicator.closest(".brand");
  brand.dataset.name ||= brand.getAttribute("aria-label");
  brand.setAttribute("aria-label", state === "off" ? brand.dataset.name : brand.dataset.name + " · " + indicator.title);
  $("#network-status")?.replaceChildren(networkPill(state));
  const row = $("#set-network");
  if (row) row.textContent = networkValue();
  const reset = $("#network-reset");
  if (reset) reset.hidden = state === "off";
  const live = $(`#network-list [data-key="${CSS.escape(network.active)}"] .status-pill`);
  if (live) live.replaceWith(networkPill(state));
}

/** The Settings list's value: the active connection's name, or Off. */
const networkValue = () => network.profiles.find(p => p.id === network.active)?.name || networkLabel("off");

let networkBusy = false, networkSoon = 0;
async function networkPoll() {
  clearTimeout(networkSoon);
  if (networkBusy || document.hidden) return;
  try {
    const info = await api("/api/network");
    if (networkBusy || !info.mode) return;
    const changed = info.active !== network.active || info.version !== network.version ||
      JSON.stringify(info.profiles) !== JSON.stringify(network.profiles);
    Object.assign(network, info);
    if (changed && $("#card-network") && !$("#card-network").contains(document.activeElement)) renderNetwork();
    networkPaint();
    // CON-359: while it retries, the attempt number follows within 2 seconds
    if (network.state === "retrying" || network.state === "orange") networkSoon = setTimeout(networkPoll, 2000);
  } catch { if (network.mode !== "off") { network.state = "red"; networkPaint(); } }
}

// An install can outlast a site request. Poll its receipt without replaying the action.
async function networkCommand(body) {
  let result = await api("/api/network", body);
  while (result.pending) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    result = await api("/api/network", { action: "progress", id: result.pending });
  }
  return result;
}

/** Runs one action with its button busy; every result ends in a toast. */
async function networkAction(trigger, run, done = "saved") {
  if (networkBusy) return;
  networkBusy = true;
  trigger?.setAttribute("aria-busy", "true");
  if (trigger) trigger.disabled = true;
  try {
    const info = await run();
    if (info?.mode) {
      Object.assign(network, info);
      networkPaint();
      toast(t(done));
    }
    return info;
  } catch (e) { toast(networkError(e), "error"); }
  finally {
    trigger?.removeAttribute("aria-busy");
    if (trigger) trigger.disabled = false;
    networkBusy = false;
  }
}

/** CON-346, CON-347: pin the host key, try this computer's own keys with no prompt, then the password; each failure
 *  has its reason, and nothing changes on the server or the route before the plan is approved. */
async function networkLogin(address, name) {
  const host = await api("/api/network", { action: "host", address, name });
  const actions = label => [{ value: "", label: t("cancel") }, { value: "yes", label: t(label), cls: "primary" }];
  let id = host.id;
  try {
    const verified = await dialog([h("h3", {}, t("netVerify")), h("bdi", { dir: "ltr", class: "net-key" }, address),
      h("p", { class: "note" }, t("netFingerprint")), h("code", { dir: "ltr", class: "net-key" }, host.fingerprint),
      h("p", { class: "note" }, t("netKeyFirst"))], actions("netInspect"));
    if (verified !== "yes") return;
    let plan, why = "";
    try { plan = await api("/api/network", { action: "login", id }); }
    catch (e) {
      if (!/^net_key$/.test(e.message)) throw e;
      why = "netErr_key";
    }
    while (!plan) {
      const password = h("input", { type: "password", autocomplete: "off", dir: "ltr", autofocus: true, id: "network-password" });
      const answer = await dialog([h("h3", {}, t("netPassword")), h("bdi", { dir: "ltr", class: "net-key" }, address),
        h("p", { class: "note bad", role: "alert" }, t(why)), field(t("netPassword"), password, t("netOnce"))], actions("netInspect"));
      const secret = password.value;
      password.value = "";
      if (answer !== "yes" || !secret) return;
      try { plan = await api("/api/network", { action: "login", id, password: secret }); }
      catch (e) {
        if (!/^net_(password|key)$/.test(e.message)) throw e;
        why = "netErr_password";
        toast(t(why), "error");
      }
    }
    id = plan.id;
    const ok = await dialog([h("h3", {}, t("netPlan")), h("bdi", { dir: "ltr", class: "net-key" }, address + " · " + plan.os),
      h("p", { class: "note" }, t(plan.auth === "key" ? "netByKey" : "netByPassword")),
      h("ul", {}, ...["netPackage", "netService", "netKey", "netConnect"].map(key =>
        h("li", {}, t(key, { port: plan.port, host: plan.sni }))))], actions("netApprove"));
    if (ok !== "yes") return;
    const confirmed = id;
    id = "";
    return await networkCommand({ action: "confirm", id: confirmed });
  } finally {
    if (id) await api("/api/network", { action: "cancel", id }).catch(() => {});
  }
}

async function networkScan(input) {
  const video = h("video", { muted: true, playsinline: true, class: "net-video" });
  let stream, timer;
  try {
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    video.srcObject = stream;
    const done = dialog([h("h3", {}, t("netScan")), video], [{ value: "", label: t("cancel") }]);
    const modal = video.closest("dialog");
    const scan = async () => {
      if (!modal.open) return;
      try {
        const [code] = await detector.detect(video);
        if (code?.rawValue && modal.open) { input.value = code.rawValue; modal.close(); return; }
        timer = setTimeout(scan, 200);
      } catch { modal.close(); toast(t("netCamera"), "error"); }
    };
    video.play().then(scan).catch(() => { modal.close(); toast(t("netCamera"), "error"); });
    await done;
  } catch { toast(t("netCamera"), "error"); }
  finally { clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); video.srcObject = null; }
}

/** CON-345: New or Edit in Dalan's own box. SSH comes only through the checked setup (networkLogin). */
async function networkEdit(trigger, profile) {
  const name = h("input", { id: "network-name", dir: "auto", maxlength: 40, autocomplete: "off" });
  name.value = profile?.name || "";
  const kind = choice(["v2ray", "ssh", "system"].map(k => [k, networkLabel(k)]), profile?.type || "v2ray", draw,
    { id: "network-type", disabled: !!profile });
  const link = h("textarea", { id: "network-link", rows: 4, dir: "ltr", autocomplete: "off", autocorrect: "off", spellcheck: "false" });
  const address = h("input", { id: "network-address", dir: "ltr", autocomplete: "off", spellcheck: "false", placeholder: "root@203.0.113.7" });
  const parts = h("div", { class: "net-form" });
  function draw() {
    const type = kind.value;
    parts.replaceChildren(
      type === "v2ray" && field(t("netProfile"), link, t(profile ? "netReuse" : "netFormats")),
      type === "v2ray" && button({ id: "network-scan", class: "small", onclick: () => networkScan(link) }, t("netScan")),
      type === "ssh" && field(t("netAddress"), address, t("netServer")),
      type === "system" && h("p", { class: "note" }, t("netSystem")),
      (type !== "system") && !network.version && h("p", { class: "note bad" }, t("netNeed")));
  }
  draw();
  const go = await dialog([h("h3", {}, t(profile ? "netEdit" : "netNew")), field(t("netName"), name),
    field(t("netType"), kind), parts],
    [{ value: "", label: t("cancel") }, { value: "yes", label: t(profile ? "save" : "netContinue"), cls: "primary" }]);
  const values = { name: name.value.trim(), type: kind.value, profile: link.value, address: address.value.trim() };
  link.value = "";
  if (go !== "yes") return;
  if (!values.name && !(values.type === "ssh" && values.address)) { toast(t("netErr_profile"), "error"); return; }
  const info = await networkAction(trigger, () => values.type === "ssh" && !profile
    ? networkLogin(values.address, values.name || values.address)
    : api("/api/network", { action: "save", id: profile?.id || "", name: values.name, type: values.type, profile: values.profile }),
  profile ? "saved" : "netAdded");
  if (info) renderNetwork();
}

function networkRow(p) {
  const on = p.id === network.active;
  const use = button({ class: "small" + (on ? "" : " primary"), "data-act": "use", onclick: async () => {
    if (await networkAction(use, () => api("/api/network", { action: "use", id: on ? "" : p.id }), on ? "netStopped" : "netUsed")) renderNetwork();
  } }, t(on ? "netStop" : "netUse"));
  const edit = iconButton("edit", t("netEdit"), () => networkEdit(edit, p), "net-edit");
  const remove = iconButton("trash", t("delete"), async () => {
    if (!await ask(t("netDeleteAsk", { name: p.name }), t("delete"), true)) return;
    if (await networkAction(remove, () => api("/api/network", { action: "delete", id: p.id }), "netDeleted")) renderNetwork();
  }, "danger net-delete");
  return h("li", { "data-key": p.id, class: on ? "net-on" : "" },
    h("span", { class: "net-name" }, h("bdi", { dir: "auto" }, p.name), h("small", { class: "note" }, networkLabel(p.type))),
    on ? networkPill(network.state) : h("span", { class: "status-pill idle" }, h("span", { class: "dot", "aria-hidden": true }), h("span", {}, t("netIdle"))),
    h("span", { class: "net-acts" }, use, edit, remove));
}

function renderNetwork() {
  const reset = button({ id: "network-reset", class: "small", onclick: () =>
    networkAction(reset, () => api("/api/network", { action: "reset" })) }, icon("refresh", 16), t("netReset"));
  const status = h("div", { class: "set-row" }, h("span", { class: "set-label", role: "status", id: "network-status" }), reset);
  const full = network.profiles.length >= network.max;
  const add = button({ id: "network-new", class: "small primary", disabled: full, onclick: () => networkEdit(add) }, icon("plus", 16), t("netNew"));
  const head = h("div", { class: "list-actions net-head" },
    h("small", { class: "note" }, full ? t("netFull", { n: L.num(network.max) }) : t("netCount", { n: L.num(network.profiles.length), max: L.num(network.max) })), add);
  const list = network.profiles.length
    ? h("ul", { class: "rows net-list", id: "network-list" }, ...network.profiles.map(networkRow))
    : h("p", { class: "empty", id: "network-list" }, t("netNone"));
  const install = button({ id: "network-install", class: "small", onclick: async () => {
    if (await networkAction(install, () => networkCommand({ action: network.version ? "update" : "install" }))) renderNetwork();
  } }, t(network.version ? "netUpdate" : "netInstall"));
  setPage("network", "network", "", devSection(t("netState"), status),
    devSection(t("netList"), h("div", { class: "net-box" }, head, list), h("p", { class: "note net-scope" }, t("netScope"))),
    devSection(t("netProgram"), setField("box", network.version ? "sing-box " + network.version : t("netNeed"), t("netLocal"), install)));
  networkPaint();
}
