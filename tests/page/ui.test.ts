// Rules: CON-48, CON-66
// docs/UI.md "Buttons and links" (no bare text link) and "Foundations" (one source for the shared tokens).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

/** The text of the props object that starts at `open` (a "{"), braces counted, strings skipped. */
function propsAt(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = text.indexOf(c, i + 1);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === "{") depth++;
    if (c === "}" && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

test("CON-48 the console has no bare text link either", () => {
  const dir = new URL("../../src/Console/web/", import.meta.url);
  const files = readdirSync(dir).filter(name => /\.(js|html)$/.test(name));
  for (const name of files) {
    const text = readFileSync(new URL(name, dir), "utf8");
    for (const match of text.matchAll(/h\("a",\s*\{/g)) {
      const props = propsAt(text, match.index! + match[0].length - 1);
      assert.match(props, /class:\s*"[^"]*\bbutton\b/, `${name}: an <a> needs class "button"`);
    }
    // The console's logo is its one plain <a>; the AI's own answer (markdown.js) keeps its links, as its content.
    for (const match of text.matchAll(/<a\s[^>]*>/g)) {
      if (name === "markdown.js") continue;
      assert.match(match[0], /class="[^"]*\b(button|brand)\b/, `${name}: ${match[0]}`);
    }
  }
  const css = readFileSync(new URL("app.css", dir), "utf8");
  assert.doesNotMatch(css, /button\.link\b/);
  assert.match(css, /^a \{ color: inherit; text-decoration: none; \}$/m);
});

test("CON-66 the page uses the shared tokens and changes only its own corners", () => {
  const read = (file: string) => readFileSync(new URL(`../../src/Console/${file}`, import.meta.url), "utf8");
  const bare = (sheet: string) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const names = (sheet: string) => [...bare(sheet).matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:/g)].map(match => match[1]!);
  const page = read("web/app.css"), canonical = new Set(names(read("ui/tokens.css")));
  const sheets = [...read("web/index.html").matchAll(/<link rel="stylesheet" href="static\/([\w/-]+\.css)\?v=\{\{V\}\}">/g)].map(match => match[1]);
  assert.deepEqual(sheets, ["vendor/xterm.css", "tokens.css", "controls.css", "console-tokens.css", "console-controls.css", "app.css"]);
  assert.ok(canonical.has("--brand"));
  const own = new Set(["--field-radius", "--radius-s", "--radius-m", "--radius-l"]);
  assert.deepEqual(names(page).filter(name => canonical.has(name) && !own.has(name)), []);
  assert.deepEqual(names(read("ui/controls.css")).filter(name => canonical.has(name)), []);
});

test("CON-66 every agent that works here reads the UI guide", () => {
  const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  assert.match(read("CLAUDE.md"), /^@docs\/UI\.md$/m);
  assert.match(read("AGENTS.md"), /\[docs\/UI\.md\]\(docs\/UI\.md\)/);
});
