import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const web = fileURLToPath(new URL("../../src/Console/web/", import.meta.url));
const files = readdirSync(web, { withFileTypes: true, recursive: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(web, join(entry.parentPath, entry.name)))
  .filter(file => file.split(sep)[0] !== "vendor");
const read = (file: string) => readFileSync(join(web, file), "utf8");
const definesButton = /\bh\(\s*["']button["']\s*,|createElement\(\s*["']button["']\s*\)/gi;

const cssColors = `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod
  darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
  darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray
  dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green
  greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
  lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon
  lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen
  magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
  mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy
  oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip
  peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown
  seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal
  thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/);
const namedColor = new RegExp(`(?<![\\w-])(?:${cssColors.join("|")})(?![\\w-(])`, "i");

test("CON-66 console CSS gets pixel lengths and colors from tokens", () => {
  for (const file of files.filter(file => file.endsWith(".css"))) {
    let css = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
    if (file === "console-tokens.css") css = css.replace(/--[\w-]+:[^;{}]+;/g, "");
    // Inspect declaration values, so ID selectors and SVG assets are independent.
    const values = [...css.matchAll(/[\w-]+\s*:\s*([^;{}]+)(?=[;}])/g)].map(match => match[1]).join("\n");
    assert.doesNotMatch(css, /(?:\d|\.)px\b/i, file);
    assert.doesNotMatch(values.replace(/"[^"]*"|'[^']*'/g, ""), namedColor, file);
    assert.doesNotMatch(values, /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i, file);
  }
  for (const file of files.filter(file => file.endsWith(".css"))) assert.doesNotMatch(read(file), /@import/, file);  // CON-626: an import has no build
});

test("CON-626 the page asks for every script and style sheet of its own build", () => {
  const html = read("index.html");
  for (const [, file] of html.matchAll(/(?:src|href)="(static\/[^"]+\.(?:js|css)[^"]*)"/g)) assert.match(file!, /\?v=\{\{V\}\}$/, file);
  for (const file of files.filter(file => file.endsWith(".js") && file !== "sw.js"))
    assert.doesNotMatch(read(file), /static\/[\w/-]+\.(?:js|css)\b(?!\?v=)/, file);
});

test("CON-66 console actions use the shared Button", () => {
  for (const file of files.filter(file => /\.(?:js|html)$/.test(file))) {
    const source = read(file);
    if (file === "ui.js") {
      assert.equal([...source.matchAll(definesButton)].length, 1, "only the shared factory creates button elements");
      assert.match(source, /function button\(/);
      assert.match(source, /class: "button"/);
    } else {
      assert.equal([...source.matchAll(definesButton)].length, 0, file);
    }
    for (const [markup] of source.matchAll(/<button\b[^>]*>/g)) {
      const classes = /\bclass="([^"]*)"/.exec(markup)?.[1]?.split(/\s+/);
      assert.ok(classes?.includes("button"), `${file}: ${markup}`);
    }
  }
});

test("CON-75 the account menu drops its empty parts, so no \"null\" shows under the session's menu", () => {
  const menu = /function accountMenu\([\s\S]*?\n\}/.exec(read("chat.js"))?.[0] ?? "";
  assert.match(menu, /\]\.filter\(Boolean\);/);
});

/* CON-160: the approved Console v2 look: its palette reads in both themes, and the brand is "Console" with the C mark. */
const hexRgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = hexRgb(hex).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x = 0, y = 0] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + .05) / (y + .05);
};

test("CON-160 the approved palette has readable text and accent in light and dark", () => {
  const css = read("console-tokens.css");
  const look = css.slice(css.indexOf("CON-160"));
  const pair = (name: string) => {
    const m = new RegExp(`--${name}:\\s*light-dark\\((?:var\\([\\w-]+,\\s*)?(#[\\da-f]{6})\\)?,\\s*(?:var\\([\\w-]+,\\s*)?(#[\\da-f]{6})`, "i").exec(look);
    assert.ok(m, name);
    return { light: m[1] ?? "", dark: m[2] ?? "" };
  };
  assert.deepEqual(pair("bg"), { light: "#f5f4f8", dark: "#0c0c14" });
  assert.deepEqual(pair("brand"), { light: "#7040af", dark: "#b79af6" });
  for (const theme of ["light", "dark"] as const) {
    for (const back of ["bg", "surface", "surface-2"]) {
      for (const fore of ["text", "muted", "faint", "brand", "danger", "light-on", "light-slow"])
        assert.ok(ratio(pair(fore)[theme], pair(back)[theme]) >= 4.5, `${fore} on ${back} (${theme})`);
      assert.ok(ratio(pair("control-line")[theme], pair(back)[theme]) >= 3, `control-line on ${back} (${theme})`);
    }
  }
});

test("CON-160 the brand is Console with the C mark, and the accent swatches are the approved ones", () => {
  const html = read("index.html");
  assert.match(html, /<a class="brand"[^>]*dir="ltr"[^>]*>.*class="brand-mark".*<strong data-t="appName">Console<\/strong><small/s);
  assert.match(html, /<meta name="theme-color" content="#0c0c14">/);
  assert.match(read("icon.svg"), /M44 19H32a13 13 0 0 0 0 26h12/);
  const i18n = read("i18n.js");
  for (const [id, hex] of [["purple", "#7947C7"], ["persian-blue", "#2838B8"], ["persian-green", "#009B8B"], ["green", "#56812B"]] as const)
    assert.ok(i18n.includes(`["${id}", "${hex}"]`), id);
});

/* CON-160: the program is Console; "Dalan" names only the separate program, so only these texts may say it. */
test("CON-160 no text calls this program Dalan", () => {
  const texts = [...read("i18n.js").matchAll(/(\w+): "((?:[^"\\\n]|\\.)*)"/g)].filter(m => /Dalan|دالان/.test(m[2])).map(m => m[1]);
  assert.deepEqual([...new Set(texts)].sort(), ["devComputerIntro", "devNoDalan", "netScope", "restartSlow"]);
  assert.doesNotMatch(read("index.html") + read("settings.js") + read("gallery.js"), /Dalan Console|dalan-console-log|دالان/);
  assert.doesNotMatch(read("../Program.cs"), /dalan console: a web page/);
  assert.doesNotMatch(read("../NetworkSsh.cs"), /Description=Dalan/);
});
