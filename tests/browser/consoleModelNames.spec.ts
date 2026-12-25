// Rules: CON-442, CON-443
// m363: a thread and a session name their exact model in every state; a model that is not known says so in plain words, and
// "Default model" is nowhere in the console. Both languages, a phone and a computer.
import { expect, test } from "@playwright/test";

const MAIN = "aaaaaaa0-bbbb-cccc-dddd-eeeeeeeeeeee";
const task = (state: string) => [{ id: "k" + state, task: "do it", priority: "normal", created: 1, state, waits_for: null }];
const thread = (id: string, state: string, model: string | null, more = {}) =>
  ({ id, title: "Thread " + id, state, sid: "s-" + id, model, created: 1, updated: 2, tasks: task(state === "working" ? "running" : state), ...more });
const route = (engine: string, model: string) => ({ engine, model, effort: "medium", account: "work" });
const THREADS = [
  thread("running", "working", "claude-opus-5-6"),
  thread("queued", "queued", "claude-sonnet-5-6", { sid: null, route: route("claude", "sonnet") }),
  thread("alias", "queued", "haiku", { sid: null }),           // Claude has not said its full name yet
  thread("codex", "queued", "gpt-6.2-sol", { sid: null, route: route("codex", "gpt-6.2-sol") }),
  thread("none", "queued", null, { sid: null, route: route("claude", "") }),
  thread("done", "done", "claude-sonnet-5-6"),
  thread("olddone", "done", null), thread("oldstop", "stopped", null), thread("oldfail", "failed", null), thread("oldcancel", "cancelled", null)];

for (const lang of ["fa", "en"] as const) for (const width of [360, 1280]) {
  test(`CON-442 every thread card names its model or says it is not known (${lang}, ${width})`, async ({ page }) => {
    const none = lang === "fa" ? "مدل هنوز انتخاب نشده" : "Model not chosen yet", lost = lang === "fa" ? "مدل ثبت نشده" : "Model not recorded";
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.route("**/console/api/threads*", r => r.fulfill({ json: { main: MAIN, main_title: "Session one", threads: THREADS } }));
    await page.route("**/console/api/state*", async r => {
      const state = await (await r.fetch()).json();
      state.models = { ...state.models, names: { sonnet: "claude-sonnet-5-6" } };
      await r.fulfill({ json: state });
    });
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    if (width < 1100) await page.locator("#task-strip .task-chip").click();
    const panel = page.locator(width < 1100 ? "#threads-pop" : "#threads-col");
    await panel.locator('.thread-group[data-group="stopped"] .thread-group-toggle').click();  // CON-259: folded at first
    const name = (id: string) => panel.locator(`.thread-card[data-thread="${id}"] .thread-card-meta > bdi`);
    const want: Record<string, string> = { running: "Opus 5.6", queued: "Sonnet 5.6", alias: "Haiku", codex: "GPT-6.2-sol", none, done: "Sonnet 5.6",
      olddone: lost, oldstop: lost, oldfail: lost, oldcancel: lost };
    for (const [id, text] of Object.entries(want)) await expect(name(id), id).toHaveText(text);
    const details = panel.locator('.thread-card[data-thread="queued"] .route-detail');
    await details.locator("summary").click();
    await expect(details).toContainText("claude · Sonnet 5.6 · medium · work");
    await expect(panel).not.toContainText(/default model|مدل پیش.فرض/i);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-442 a thread's own page names the same model as its card (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    const me = thread("t1", "done", "claude-sonnet-5-6", { sid: MAIN });
    let threads = [me];
    await page.route("**/console/api/threads*", r => r.fulfill({ json: { main: "parent", main_title: "Main", threads } }));
    await page.goto("/console/#sessions");
    await page.locator("#sessions .sess-title", { hasText: "Session one" }).click();
    const label = page.locator("#chat-model .acct-label");
    const setup = (model: string) => page.evaluate(`onEvent({ t: 'state', engine: 'claude', model: '${model}', real_model: null, effort: 'medium', busy: false, cwd: S.cwd })`);
    await expect(page.locator("#btn-main")).toBeVisible();  // inside a thread
    await setup("sonnet");
    await expect(label).toHaveText("Sonnet 5.6");  // the alias, by the name of its last answer
    await setup("opus");
    await expect(label).toHaveText("Opus");  // another model was picked: the old answer says nothing about it
    threads = [{ ...me, model: null as any }];
    await page.evaluate("loadThreads()");
    await setup("default");
    await expect(label).toHaveText(lang === "fa" ? "مدل ثبت نشده" : "Model not recorded");
    await page.evaluate("onEvent({ t: 'state', engine: 'claude', model: 'default', real_model: 'claude-fable-5-2', busy: true, cwd: S.cwd })");
    await expect(label).toHaveText("Fable 5.2");  // what Claude says it runs
  });
}

for (const lang of ["fa", "en"] as const) {
  test(`CON-442 the gallery shows a card of each case (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("dalan.lang", l), lang);
    await page.goto("/console/#gallery");
    await expect(page.locator("#gallery-models .thread-card-meta > bdi")).toHaveText(["Opus 5.5", "Sonnet 5.5", "GPT-6.2-sol",
      ...(lang === "fa" ? ["مدل هنوز انتخاب نشده", "مدل ثبت نشده"] : ["Model not chosen yet", "Model not recorded"])]);
  });
}

test("CON-442 no text of the console says default model", async ({ page }) => {
  await page.goto("/console/");
  const urls = await page.evaluate(() => [location.href, ...Array.from(document.scripts, s => s.src).filter(Boolean)]);
  expect(urls.length).toBeGreaterThan(10);
  for (const url of urls) {
    const text = (await (await page.request.get(url)).text()).split("\n").filter(l => !/^\s*(\/\*|\*|\/\/)/.test(l)).map(l => l.replace(/\s\/\/ .*$/, "")).join("\n");
    expect(text, url).not.toMatch(/["'`>][^"'`<]*(\bdefault model\b|مدل پیش.فرض)/i);
  }
});
