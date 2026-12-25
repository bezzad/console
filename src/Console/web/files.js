/* Files in a chat (CON-381..CON-387): the cards of an agent's files and of the owner's, the viewers, Share, and the chat's list.
   The page only knows an id and a link (`api/file?id=…`); the real path never reaches it. */
"use strict";

/** The kind a file shows as: image, pdf, zip, text, sheet or file (its icon and its word). */
function fileKind(f) {
  const ext = String(f.name || "").split(".").pop().toLowerCase();
  if (f.kind === "image" || /^image\//.test(f.mime || "")) return "image";
  if (f.kind === "pdf" || f.mime === "application/pdf") return "pdf";
  if (["zip", "gz", "tar", "7z", "rar", "tgz"].includes(ext)) return "zip";
  if (["xls", "xlsx", "csv", "tsv", "ods"].includes(ext)) return "sheet";
  if (["txt", "md", "json", "xml", "yaml", "yml", "log", "doc", "docx", "odt", "rtf", "html", "css", "js", "ts", "py", "cs", "java", "go", "rs", "sh", "sql", "ini", "toml"].includes(ext)) return "text";
  return "file";
}
const FILE_ICON = { image: "image", pdf: "file-text", zip: "file-zip", sheet: "file-text", text: "file-text", file: "file" };
const fileIcon = (f, size = 20) => icon(FILE_ICON[fileKind(f)], size);
/** A size in the page's digits: 12 B, 340 KB, 4.2 MB. */
function fileSize(n) {
  n = Number(n) || 0;
  const num = (x, d = 0) => L.num(d ? Math.round(x * 10) / 10 : Math.round(x));
  return n < 1024 ? `${num(n)} B` : n < 1048576 ? `${num(n / 1024)} KB` : `${num(n / 1048576, 1)} MB`;
}
const fileUrl = (f, inline) => f.link + (inline ? "&inline=1" : "");

/** Keep a prepared file on its Share button if the fetch outlasts the browser's user activation. */
function fileShareButton(f) {
  let file;
  const label = h("span", {}, t("share"));
  const share = button({ type: "button", class: "small", onclick: async () => {
    share.disabled = true;
    try {
      if (navigator.canShare && !file) {
        const response = await fetch(f.link, { credentials: "same-origin" });
        if (loginGone(response, f.link)) stillSignedIn();  // CON-474
        if (!response.ok || response.redirected) throw new Error("File unavailable");
        file = new File([await response.blob()], f.name, { type: f.mime || "application/octet-stream" });
      }
      const data = file && navigator.canShare({ files: [file] })
        ? { files: [file], title: f.name } : { title: f.name, url: new URL(f.link, location.href).href };
      if (navigator.userActivation?.isActive === false) {
        label.textContent = t("shareReady");
        return;
      }
      await navigator.share(data);
      file = null;
      label.textContent = t("share");
    } catch (e) {
      if (e?.name === "NotAllowedError" && file && label.textContent === t("share")) label.textContent = t("shareReady");
      else if (e?.name !== "AbortError") toast(t("shareFailed"), "error");
    } finally { share.disabled = false; }
  } }, icon("share", 16), label);
  return share;
}
/** Download, and Share where the device has it: small buttons of one row. */
function fileActions(f, extra = []) {
  return h("div", { class: "file-actions" }, ...extra,
    h("a", { class: "button small", href: f.link, download: f.name, title: t("download") }, icon("download", 16), h("span", {}, t("download"))),
    navigator.share ? fileShareButton(f) : null);
}

/** A picture large: zoom by a tap, full screen, Download, Share, Close. */
function viewImage(f) {
  const img = h("img", { class: "photo-large", src: fileUrl(f, true), alt: f.name });
  const stage = h("div", { class: "photo-stage" }, img);
  img.onclick = () => stage.classList.toggle("zoomed");
  const full = button({ type: "button", class: "small", onclick: () => (stage.requestFullscreen?.() || Promise.resolve()).catch(() => {}) }, icon("expand", 16), h("span", {}, t("fullScreen")));
  return dialog([stage, fileActions(f, document.fullscreenEnabled ? [full] : [])], [{ value: "", label: t("close"), cls: "primary" }], "file-view");
}
/** A PDF full screen: the browser's own viewer in a frame (the file comes from this console, never another host). */
function viewPdf(f) {
  const frame = h("iframe", { class: "pdf-large", src: fileUrl(f, true), title: f.name });
  return dialog([frame, fileActions(f)], [{ value: "", label: t("close"), cls: "primary" }], "file-view pdf-view");
}
/** Open a file: a picture or a PDF in its viewer, anything else downloads. */
function openFile(f) {
  const k = fileKind(f);
  if (k === "image") return viewImage(f);
  if (k === "pdf") return viewPdf(f);
  const a = h("a", { class: "button", href: f.link, download: f.name, hidden: true }); document.body.append(a); a.click(); a.remove();
}

/** The word under a file's name: its kind, size, and who gave it. */
function fileMeta(f) {
  const kind = { image: "kindImage", pdf: "kindPdf", zip: "kindZip", sheet: "kindSheet", text: "kindText", file: "kindFile" }[fileKind(f)];
  const bits = [t(kind), fileSize(f.size)];
  if (f.from) bits.push(t("fromThread", { name: f.from }));
  return h("span", { class: "note file-meta" }, bits.join(" · "));
}

/** One file as the chat shows it (CON-386): a picture inline, a PDF with a preview, any other file as a card. */
function fileCard(f) {
  if (f.gone) return h("div", { class: "file-card gone" }, h("span", { class: "file-ico" }, icon("file", 20)), h("div", { class: "file-body" }, h("span", { class: "file-name", dir: "auto" }, f.name), h("span", { class: "note" }, t("fileGone"))));
  const k = fileKind(f);
  if (k === "image")
    return h("div", { class: "file-card file-image" },
      button({ type: "button", class: "photo", "aria-label": t("photoOpen"), onclick: () => viewImage(f) }, h("img", { src: fileUrl(f, true), alt: f.name, loading: "lazy" })),
      h("div", { class: "file-head" }, h("div", { class: "file-body" }, h("span", { class: "file-name", dir: "auto" }, f.name), fileMeta(f)), fileActions(f)));
  const head = h("div", { class: "file-head" }, h("span", { class: "file-ico" }, fileIcon(f)),
    h("div", { class: "file-body" }, h("span", { class: "file-name", dir: "auto" }, f.name), fileMeta(f)),
    fileActions(f, k === "pdf" ? [button({ type: "button", class: "small", onclick: () => viewPdf(f) }, icon("expand", 16), h("span", {}, t("openFull")))] : []));
  if (k !== "pdf") return h("div", { class: "file-card" }, head);
  return h("div", { class: "file-card file-pdf" }, head,
    h("iframe", { class: "pdf-preview", src: fileUrl(f, true) + "#toolbar=0&navpanes=0&view=FitH", title: t("pdfPreview", { name: f.name }), loading: "lazy" }));
}
/** A message's files, one under another. */
const fileBlock = (files) => files?.length ? h("div", { class: "files" }, ...files.map(fileCard)) : null;

/** The chat's Files (CON-387): everything sent and received, newest first. */
async function openFiles(sid) {
  if (!sid) return;
  let list = [];
  try { list = (await api("/api/files?sid=" + encodeURIComponent(sid))).files || []; } catch (e) { toast(e.message, "error"); return; }
  const rows = list.map((f) => h("li", { class: "file-row" },
    h("span", { class: "file-ico" }, fileIcon(f)),
    h("div", { class: "file-body" }, h("span", { class: "file-name", dir: "auto" }, f.name),
      h("span", { class: "note file-meta" }, [fileSize(f.size), new Date(f.at * 1000).toLocaleString(L.lang === "fa" ? "fa-IR" : "en-GB")].join(" · "))),
    h("span", { class: "badge " + (f.dir === "in" ? "off" : "ok") }, t(f.dir === "in" ? "fileReceived" : "fileSent")),
    fileActions(f, [button({ type: "button", class: "small", onclick: () => openFile(f) }, h("span", {}, t("openFile")))])));
  return dialog([h("h2", { class: "card-title", dir: "auto" }, t("filesTitle")),
    rows.length ? h("ul", { class: "files-list" }, ...rows) : h("div", { class: "empty" }, icon("file", 28), h("p", {}, t("filesEmpty")))],
    [{ value: "", label: t("close"), cls: "primary" }], "files-sheet");
}
