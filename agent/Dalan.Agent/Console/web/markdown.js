/* A tiny safe markdown for Claude's answers: fences, inline code, bold/italic, links, headings, lists, tables. */
"use strict";
/* CON-76: a block is right to left when at least a third of its words (inline code and link addresses left out) are
   Persian; a block with no letters follows its first strong letter (auto). */
function blockDir(t) {
  const s = String(t).replace(/`[^`\n]*`/g, " ").replace(/\]\([^)\s]*\)/g, "]");
  const fa = (s.match(/[\u0620-\u064A\u066E-\u06D3\u06D5\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g) || []).length;
  const en = (s.match(/[A-Za-z]+/g) || []).length;
  return !fa && !en ? "auto" : fa && fa * 2 >= en ? "rtl" : "ltr";
}
/* CON-76: in a right-to-left block each run of English words (with the digits and signs inside it) is isolated, so it
   never moves the Persian around it. Only text between tags is touched; a run's last period or comma stays outside. */
const ENT = "&(?:amp|lt|gt|quot|#39);";
const RUN = new RegExp(`(?:[A-Za-z0-9_@#%+=~/\\\\.:-]|${ENT})+(?:[ ,]+(?:[A-Za-z0-9_@#%+=~/\\\\.:-]|${ENT})+)*`, "g");
function isolate(html) {
  return html.split(/(<[^>]+>)/).map((part) => part.startsWith("<") ? part : part.replace(RUN, (m) => {
    const tail = m.match(/[.,:;-]+$/)?.[0] || "", run = m.slice(0, m.length - tail.length);
    return /[A-Za-z]/.test(run.replace(new RegExp(ENT, "g"), "")) ? `<bdi>${run}</bdi>${tail}` : m;
  })).join("");
}
function inline(t, rtl) {
  const parts = t.split(/(`[^`\n]+`)/g);
  return parts.map((p) => {
    if (/^`[^`]+`$/.test(p)) return `<code dir="ltr">${esc(p.slice(1, -1))}</code>`;
    let h = esc(p);
    h = h.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>");
    h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return rtl ? isolate(h) : h;
  }).join("");
}
/* a block's text with its direction: the dir attribute and the isolated inline html */
function dirText(text, dir = blockDir(text)) { return { dir, html: inline(text, dir === "rtl") }; }
const LIST = /^\s*([-*•]|\d+[.)])\s+/;
function md(src) {
  const out = []; const lines = String(src || "").split("\n"); let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const fence = l.match(/^\s*```\s*([\w+.-]*)/);
    if (fence) {
      const buf = []; i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++; out.push(`<pre dir="ltr"${fence[1] ? ` data-lang="${esc(fence[1])}"` : ""}><code>${esc(buf.join("\n"))}</code></pre>`); continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const cell = (tag, c) => { const x = dirText(c); return `<${tag} dir="${x.dir}">${x.html}</${tag}>`; };
      const head = cells(l); i += 2; const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
      out.push(`<table dir="${blockDir(head.join(" "))}"><tr>${head.map((c) => cell("th", c)).join("")}</tr>${body.map((r) => `<tr>${r.map((c) => cell("td", c)).join("")}</tr>`).join("")}</table>`);
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) { const n = Math.min(3, h[1].length), x = dirText(h[2]); out.push(`<h${n} dir="${x.dir}">${x.html}</h${n}>`); i++; continue; }
    if (LIST.test(l)) {
      const number = l.match(/^\s*(\d+)[.)]/); const items = [];
      while (i < lines.length && LIST.test(lines[i])) items.push(lines[i++].replace(LIST, ""));
      // CON-76: one direction for the whole list, so every number or bullet is on the same side; the written start number
      const dir = blockDir(items.join("\n")), start = number && +number[1] !== 1 ? ` start="${+number[1]}"` : "";
      const tag = number ? "ol" : "ul";
      out.push(`<${tag} dir="${dir}"${start}>${items.map((x) => `<li>${dirText(x, dir).html}</li>`).join("")}</${tag}>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !LIST.test(lines[i])) para.push(lines[i++]);
    const dir = blockDir(para.join("\n"));
    out.push(`<p dir="${dir}">${para.map((x) => dirText(x, dir).html).join("<br>")}</p>`);
  }
  return out.join("");
}
