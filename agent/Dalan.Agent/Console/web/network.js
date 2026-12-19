/* CON-338..341. The browser gets only state, availability and the short-lived approval steps. */
"use strict";

const network = { mode: "off", state: "off", version: "" };
const networkTone = state => ({ green: "ok", orange: "warn", red: "bad" })[state] || "";
const networkLabel = state => t("net_" + state);
function networkPill(state) {
  return h("span", { class: "status-pill " + networkTone(state) },
    state !== "off" && h("span", { class: "dot", "aria-hidden": true }), h("span", {}, networkLabel(state)));
}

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
  if (row) row.textContent = networkLabel(network.mode);
  const reset = $("#network-reset");
  if (reset) reset.hidden = state === "off";
}

let networkBusy = false;
async function networkPoll() {
  if (networkBusy || document.hidden) return;
  try {
    const info = await api("/api/network");
    if (networkBusy || !info.mode) return;
    const changed = info.mode !== network.mode || info.version !== network.version ||
      info.paired !== network.paired || info.saved !== network.saved;
    Object.assign(network, info);
    if (changed && $("#card-network") && !$("#card-network").contains(document.activeElement)) renderNetwork();
    networkPaint();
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

async function networkAction(trigger, run) {
  if (networkBusy) return;
  networkBusy = true;
  trigger.setAttribute("aria-busy", "true");
  trigger.disabled = true;
  const control = $("#network-mode");
  if (control) control.disabled = true;
  try {
    const info = await run();
    if (info?.mode) {
      Object.assign(network, info);
      networkPaint();
      toast(t("saved"));
    }
    return info;
  } catch { toast(t("netFailed"), "error"); }
  finally {
    trigger.removeAttribute("aria-busy");
    trigger.disabled = networkBusy = false;
    if (control) control.disabled = false;
  }
}

async function networkLogin(address) {
  const host = await api("/api/network", { action: "host", address });
  const password = h("input", { type: "password", autocomplete: "off", dir: "ltr", autofocus: true });
  const actions = label => [{ value: "", label: t("cancel") }, { value: "yes", label: t(label), cls: "primary" }];
  let id = host.id;
  try {
    const answer = await dialog([h("h3", {}, t("netVerify")), h("bdi", { dir: "ltr", class: "net-key" }, address),
      h("p", { class: "note" }, t("netFingerprint")), h("code", { dir: "ltr", class: "net-key" }, host.fingerprint),
      field(t("netPassword"), password, t("netOnce"))], actions("netInspect"));
    if (answer !== "yes" || !password.value) return;
    const login = api("/api/network", { action: "login", id, password: password.value });
    password.value = "";
    const plan = await login;
    id = plan.id;
    const ok = await dialog([h("h3", {}, t("netPlan")), h("bdi", { dir: "ltr", class: "net-key" }, address + " · " + plan.os),
      h("ul", {}, ...["netPackage", "netService", "netKey", "netConnect"].map(key =>
        h("li", {}, t(key, { port: plan.port, host: plan.sni }))))], actions("netApprove"));
    if (ok !== "yes") return;
    const confirmed = id;
    id = "";
    return await networkCommand({ action: "confirm", id: confirmed });
  } finally {
    password.value = "";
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

function renderNetwork() {
  const reset = button({ id: "network-reset", class: "small", onclick: () =>
    networkAction(reset, () => api("/api/network", { action: "reset" })) }, icon("refresh", 16), t("netReset"));
  const status = h("div", { class: "set-row" }, h("span", { class: "set-label", role: "status", id: "network-status" }), reset);
  const mode = choice(["off", "system", "v2ray", "ssh"].map(k => [k, networkLabel(k)]), network.mode, draw,
    { id: "network-mode", "aria-label": t("netMode") });
  const details = h("div", { class: "net-details" });
  const address = h("input", { id: "network-address", dir: "ltr", autocomplete: "off", spellcheck: "false", placeholder: "user@example.org:22" });
  const profile = h("textarea", { rows: 4, dir: "ltr", autocomplete: "off", autocorrect: "off", spellcheck: "false" });
  const apply = button({ class: "primary small", id: "network-apply", onclick: async () => {
    const info = await networkAction(apply, () => mode.value === "ssh" && (address.value.trim() || !network.paired)
      ? networkLogin(address.value.trim())
      : api("/api/network", { action: "save", mode: mode.value, profile: mode.value === "v2ray" ? profile.value : "" }));
    if (info) { profile.value = address.value = ""; draw(); }
  } }, t("save"));
  function draw() {
    const vpn = ["v2ray", "ssh"].includes(mode.value);
    const install = button({ id: "network-install", class: "small", onclick: async () => {
      const info = await networkAction(install, () => networkCommand({ action: network.version ? "update" : "install" }));
      if (info) draw();
    } }, t(network.version ? "netUpdate" : "netInstall"));
    details.replaceChildren();
    if (vpn) details.append(setField("box", network.version ? "sing-box " + network.version : t("netNeed"), t("netLocal"), install));
    const form = h("div", { class: "net-form" });
    if (mode.value === "v2ray") form.append(field(t("netProfile"), profile, t(network.saved ? "netReuse" : "netFormats")),
      button({ id: "network-scan", class: "small", onclick: () => networkScan(profile) }, t("netScan")));
    if (mode.value === "ssh") form.append(field(t("netAddress"), address, t(network.paired ? "netReuse" : "netServer")));
    if (mode.value === "system") form.append(h("p", { class: "note" }, t("netSystem")));
    apply.disabled = vpn && !network.version;
    apply.querySelector(".button-label").textContent = t(mode.value === "ssh" ? "netContinue" : "save");
    form.append(apply);
    details.append(form);
  }
  draw();
  setPage("network", "network", "", devSection(t("netState"), status),
    devSection(t("netMode"), setField("globe", t("netRoute"), t("netScope"), mode), details));
  networkPaint();
}
