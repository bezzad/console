// Rule: CON-76
// The console's markdown (src/Console/web/markdown.js): each block gets its own direction, a list one
// direction for all its items and its written start number, and English runs in a Persian block are isolated.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const web = new URL("../../src/Console/web/", import.meta.url);
const context: Record<string, unknown> = {};
vm.createContext(context);
vm.runInContext(readFileSync(new URL("ui.js", web), "utf8").match(/^const esc = .*$/m)![0] + "\nthis.esc = esc;", context);
vm.runInContext(readFileSync(new URL("markdown.js", web), "utf8") + "\nthis.md = md;", context);
const md = context.md as (text: string) => string;

test("CON-76 a Persian paragraph that starts with English is right to left, the English isolated", () => {
  const html = md("**Dalan agent** روی کامپیوتر خانه نصب می‌شود.");
  assert.match(html, /^<p dir="rtl"><b><bdi>Dalan agent<\/bdi><\/b> روی کامپیوتر خانه نصب می‌شود\.<\/p>$/);
});

test("CON-76 inline code and English words in a Persian sentence are isolated; numbers alone are not", () => {
  const html = md("برای اجرای iPhone 15 دستور `npm test` را در 3 پوشه بزن، یا AT&T.");
  assert.match(html, /^<p dir="rtl">/);
  assert.match(html, /<bdi>iPhone 15<\/bdi>/);
  assert.match(html, /<code dir="ltr">npm test<\/code>/);
  assert.doesNotMatch(html, /<bdi>3<\/bdi>/);
  assert.match(html, /<bdi>AT&amp;T<\/bdi>\./);  // the entity stays whole, the sentence's period stays outside
});

test("CON-76 a list has one direction for all items and keeps its written numbers", () => {
  const html = md("1. اول\n2. دوم\n\n3. **Dalan agent** روی ویندوز نصب می‌شود\n4. `npm test` را اجرا کن");
  const lists = html.match(/<ol[^>]*>/g)!;
  assert.deepEqual(lists, ['<ol dir="rtl">', '<ol dir="rtl" start="3">']);
  assert.doesNotMatch(html, /<li dir=/);  // the items follow their list
  assert.match(html, /<li><b><bdi>Dalan agent<\/bdi><\/b> روی/);
});

test("CON-76 a mostly English block is left to right and not wrapped", () => {
  const html = md("Run the tests in the project folder پروژه");
  assert.equal(html, '<p dir="ltr">Run the tests in the project folder پروژه</p>');
  assert.match(md("- one\n- two"), /^<ul dir="ltr">/);
});

test("CON-76 headings and table cells get their own direction; links keep their address", () => {
  assert.match(md("## نصب Dalan"), /^<h2 dir="rtl">نصب <bdi>Dalan<\/bdi><\/h2>$/);
  const table = md("| نام | مقدار |\n|---|---|\n| port | 8080 |");
  assert.match(table, /<th dir="rtl">نام<\/th>/);
  assert.match(table, /<td dir="ltr">port<\/td>/);
  const link = md("راهنما را در [Dalan docs](https://dalanet.ir/guide) ببین");
  assert.match(link, /<a href="https:\/\/dalanet\.ir\/guide" target="_blank" rel="noopener noreferrer"><bdi>Dalan docs<\/bdi><\/a>/);
});
