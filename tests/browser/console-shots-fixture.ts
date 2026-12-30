// Demo data of the product pictures: made-up projects (mysite, shop), accounts and chats. Never copy anything from a real console here.
export type Lang = "en" | "fa";
export const NOW = Date.parse("2026-12-03T17:00:00Z") / 1000;
const HOUR = 3600, DAY = 86400;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
export const OPUS = "claude-opus-5-6", SONNET = "claude-sonnet-5-6", HAIKU = "claude-haiku-5-5", GPT = "gpt-5.6-sol", GPT_SMALL = "gpt-5.6-luna", LOCAL = "ollama:gemma4";
export const CHAT = "b1000001-bbbb-cccc-dddd-eeeeeeeeeeee", MAIN = "b1000002-bbbb-cccc-dddd-eeeeeeeeeeee", SHOP_MAIN = "b1000003-bbbb-cccc-dddd-eeeeeeeeeeee";

export function state(body: any, lang: Lang) {
  const fa = lang === "fa";
  const account = (name: string, label: string) => ({ name, label, added: "2026-11-20", note: "" });
  return {
    ...body, user: "me", home: "/home/me", chats_dir: "/home/me/chats", shell_enabled: true, terms: ["shell:main", "shell:2"],
    accounts: [account("pc", "pc"), account("work", fa ? "کار" : "Work"), account("personal", fa ? "شخصی" : "Personal")],
    codex_accounts: [{ ...account("pc", "pc"), ready: false }, { ...account("team", fa ? "تیم" : "Team"), ready: true }],
    default_account: "work", default_codex_account: "team", account_order: { claude: ["work", "personal"], codex: ["team"] },
    models: { ...body.models, claude: ["default", OPUS, SONNET, HAIKU, LOCAL], codex: [GPT, GPT_SMALL], strong: { claude: OPUS, codex: GPT }, codex_installed: true },
    projects: [
      { name: "mysite", folders: ["/home/me/mysite"], icon: "globe", color: "green", pinned: true, goal: fa ? "سایت شرکت" : "The company website" },
      { name: "shop", folders: ["/home/me/shop"], icon: "cart", color: "amber", goal: fa ? "فروشگاه اینترنتی" : "The online store" },
      { name: "mobile-app", folders: ["/home/me/mobile-app"], icon: "phone", color: "blue", goal: fa ? "برنامه‌ی موبایل فروشگاه" : "The store's mobile app" },
      { name: "reports", folders: ["/home/me/reports"], icon: "chart", color: "violet", goal: fa ? "گزارش فروش هفتگی" : "Weekly sales reports" },
      { name: "docs", folders: ["/home/me/docs"], icon: "book", color: "teal", goal: fa ? "راهنمای کاربران" : "Guides for the users" },
    ],
    project_mains: { mysite: MAIN, shop: SHOP_MAIN },
  };
}

export function sessions(lang: Lang) {
  const fa = lang === "fa";
  let n = 10;
  const chat = (title: string, last: string, rest: object) => ({
    id: `b10000${n++}-bbbb-cccc-dddd-eeeeeeeeeeee`, cwd: "/home/me/chats", project: null, title, last, named: true, first: "", created: 1, allowed: true, archived: false,
    waiting: false, busy: false, active: "", prs: [], source: "console", origin: "dalan", provider: "claude", ai_model: OPUS, ai_account: "work", ...rest,
  });
  const thread = (project: string, parent: string, busy: boolean) => chat("thread", "", { project, thread_of: parent, busy, active: busy ? "console" : "", last_activity: NOW - 60 });
  return [
    chat(fa ? "برنامه‌ی سفر سه‌روزه" : "A three-day trip plan", fa ? "دو گزینه برای روز دوم آماده است؛ کدام را بچینم؟" : "Two options for day two are ready. Which one shall I use?",
      { pinned: true, waiting: true, last_activity: NOW - 2 * 60 }),
    chat(fa ? "خلاصه‌ی جلسه‌ی امروز" : "Summary of today's meeting", fa ? "در حال نوشتن کارهای هر نفر…" : "Writing the tasks of each person…",
      { busy: true, active: "console", provider: "codex", ai_model: GPT, ai_account: "team", last_activity: NOW - 20 }),
    chat(fa ? "پاسخ به ایمیل مشتری" : "Reply to a customer's email", fa ? "متن کوتاه‌تر و رسمی‌تر شد." : "The text is shorter and more formal now.",
      { ai_model: SONNET, ai_account: "personal", last_activity: NOW - 40 * 60 }),
    chat(fa ? "مقایسه‌ی دو لپ‌تاپ" : "Compare two laptops", fa ? "برای کار شما مدل دوم بهتر است." : "The second model fits your work better.", { last_activity: NOW - 3 * HOUR }),
    chat(fa ? "یادداشت‌های خصوصی" : "Private notes", fa ? "همه چیز روی همین کامپیوتر ماند." : "Everything stayed on this computer.",
      { provider: "ollama", ai_model: "gemma4", ai_account: null, last_activity: NOW - 5 * HOUR }),
    chat(fa ? "فرمول جدول هزینه‌ها" : "Formula for the cost sheet", fa ? "فرمول ستون جمع آماده است." : "The formula of the total column is ready.", { ai_model: HAIKU, last_activity: NOW - DAY }),
    chat("mysite", "", { id: MAIN, project: "mysite", main: true, last_activity: NOW - 30 }),
    chat("shop", "", { id: SHOP_MAIN, project: "shop", main: true, last_activity: NOW - 60 }),
    ...[true, true, true].map(() => thread("mysite", MAIN, true)), thread("shop", SHOP_MAIN, true),
  ];
}

export const usage = () => [
  { name: "work", five_hour: { used: 38, resets_at: iso(NOW + 2 * HOUR) }, seven_day: { used: 54, resets_at: iso(NOW + 3 * DAY) } },
  { name: "personal", five_hour: { used: 9, resets_at: iso(NOW + 4 * HOUR) }, seven_day: { used: 21, resets_at: iso(NOW + 5 * DAY) } },
];
export const codexUsage = () => [{ name: "team", five_hour: { used: 24, resets_at: iso(NOW + 3 * HOUR) }, seven_day: { used: 40, resets_at: iso(NOW + 4 * DAY) } }];

/** One chat of the project shop: a bug found, fixed and tested. */
export function chat(lang: Lang) {
  const fa = lang === "fa", at = NOW - 300;
  return { session: {}, items: [
    { kind: "user", at, text: fa ? "با کد تخفیف، جمع سبد خرید اشتباه می‌شود. علت را پیدا و رفع کن." : "With a discount code the cart total is wrong. Find the reason and fix it." },
    { kind: "tool", id: "r1", name: "Read", summary: "src/cart/total.ts", input: { file_path: "src/cart/total.ts" } }, { kind: "result", id: "r1", text: "OK", error: false },
    { kind: "tool", id: "e1", name: "Edit", summary: "src/cart/total.ts", input: { file_path: "src/cart/total.ts" } }, { kind: "result", id: "e1", text: "OK", error: false },
    { kind: "tool", id: "b1", name: "Bash", summary: "npm test", input: { command: "npm test" } }, { kind: "result", id: "b1", text: "24 passed", error: false },
    { kind: "assistant", at: at + 95, text: fa
      ? "رفع شد. تخفیف **بعد از** مالیات کم می‌شد؛ حالا قبل از آن کم می‌شود:\n\n```ts\nconst net = sum - discount;\nreturn net + net * tax;\n```\n\n- یک تست برای کد تخفیف اضافه کردم.\n- هر ۲۴ تست پاس شدند."
      : "Fixed. The discount was taken **after** the tax. Now it comes first:\n\n```ts\nconst net = sum - discount;\nreturn net + net * tax;\n```\n\n- I added a test for the discount code.\n- All 24 tests pass." },
    { kind: "done", ms: 95000, tokens: 18400, at: at + 95 },
    { kind: "user", at: at + 200, text: fa ? "عالی. همین را در برنامه‌ی موبایل هم بررسی کن." : "Great. Check the same thing in the mobile app too." },
  ] };
}

const titles = (lang: Lang) => lang === "fa"
  ? ["صفحه‌ی اصلی جدید", "سبک کردن عکس‌ها", "رفع خطای فرم تماس", "بازبینی نهایی"]
  : ["New home page", "Lighter images", "Fix the contact form", "Final review"];

/** The main session of the project mysite: one request, handed to threads. */
export function mainChat(lang: Lang) {
  const fa = lang === "fa", at = NOW - 540, [home, images, form, review] = titles(lang);
  const task = (title: string) => `[[console:thread]] ${JSON.stringify({ title, task: title })}`;
  return { session: {}, items: [
    { kind: "user", at, text: fa ? "سایت را برای فصل جدید آماده کن: صفحه‌ی اصلی جدید، عکس‌های سبک‌تر و فرم تماس بدون خطا."
      : "Get the site ready for the new season: a new home page, lighter images and a contact form that works." },
    { kind: "assistant", at: at + 40, text: (fa ? "کار را به چهار بخش تقسیم کردم. سه بخش هم‌زمان پیش می‌روند و بازبینی بعد از آن‌ها شروع می‌شود."
      : "I split the work into four parts. Three run at the same time, and the review starts after them.") + "\n" + [home, images, form, review].map(task).join("\n") },
    { kind: "done", ms: 40000, tokens: 9200, at: at + 40 },
  ] };
}

export function threads(lang: Lang) {
  const fa = lang === "fa", [home, images, form, review] = titles(lang);
  const step = (text: string, state: string) => ({ text, state });
  const thread = (id: string, title: string, state: string, rest: object) => ({ id, title, state, sid: "thread-" + id, account: "work", engine: "claude", model: OPUS, updated: NOW - 60,
    tasks: [{ id: "k" + id, task: title, priority: "normal", state: state === "working" ? "running" : state }], steps: [], prs: [], ...rest });
  return { main: MAIN, main_title: "mysite", capacity: { max: 3, parallel: true, limit: 3, room: 4, why: "max", running: 2, resting: 0, queued: 1, requests: 0, reset: null }, threads: [
    thread("t1", home, "working", { steps: [
      step(fa ? "چیدمان صفحه" : "Page layout", "done"), step(fa ? "متن‌های فارسی و انگلیسی" : "Texts in two languages", "done"),
      step(fa ? "نمایش در گوشی" : "Phone view", "running"), step(fa ? "تست مرورگر" : "Browser tests", "pending")] }),
    thread("t2", images, "working", { engine: "codex", model: GPT, account: "team", steps: [
      step(fa ? "فهرست عکس‌ها" : "List the images", "done"), step(fa ? "تبدیل به WebP" : "Convert to WebP", "running"), step(fa ? "بررسی اندازه‌ها" : "Check the sizes", "pending")] }),
    thread("t3", form, "done", { model: SONNET, account: "personal", updated: NOW - 180, steps: [
      step(fa ? "پیدا کردن علت" : "Find the reason", "done"), step(fa ? "رفع و تست" : "Fix and test", "done")] }),
    thread("t4", review, "blocked", { sid: "", tasks: [{ id: "kt4", task: review, priority: "normal", state: "blocked", waits_for: home }] }),
  ] };
}

/** 30 days of tokens; every total is summed from the days, so the page's numbers fit each other. */
export function history() {
  const days = Array.from({ length: 30 }, (_, i) => {
    const wave = 1 + Math.sin(i / 2.4) * 0.45, rest = i % 7 === 5 ? 0.25 : 1;
    return { at: NOW - (29 - i) * DAY, claude: Math.round(5_200_000 * wave * rest), codex: Math.round(2_300_000 * (2 - wave) * rest) };
  });
  const sum = (key: "claude" | "codex") => days.reduce((total, day) => total + day[key], 0);
  const split = (processed: number, sessions: number) => ({ processed, sessions, cache_read: Math.round(processed * 0.82), cache_write: Math.round(processed * 0.09),
    input: Math.round(processed * 0.05), output: Math.round(processed * 0.04) });
  const claude = sum("claude"), codex = sum("codex"), all = claude + codex;
  return { days: 30, engine: "all", source: "all", from: NOW - 30 * DAY, total: split(all, 164),
    engines: [{ engine: "claude", ...split(claude, 112) }, { engine: "codex", ...split(codex, 52) }],
    sources: [{ source: "console", ...split(Math.round(all * 0.78), 121) }, { source: "cli", ...split(Math.round(all * 0.22), 43) }],
    models: [{ model: OPUS, engine: "claude", ...split(Math.round(claude * 0.68), 70) }, { model: GPT, engine: "codex", ...split(codex, 52) },
      { model: SONNET, engine: "claude", ...split(Math.round(claude * 0.27), 31) }, { model: HAIKU, engine: "claude", ...split(Math.round(claude * 0.05), 11) }],
    series: days, by_day: days.map(d => ({ day: iso(d.at).slice(0, 10), claude: d.claude, codex: d.codex, processed: d.claude + d.codex })).reverse() };
}

export function network(lang: Lang) {
  const fa = lang === "fa";
  const names = fa ? ["سرور خانه", "سرور دفتر", "سرور پشتیبان", "سرور فروشگاه"] : ["Home server", "Office server", "Backup server", "Shop server"];
  return { mode: "ssh", state: "green", ms: 118, version: "1.14.10", xray: "", own: ["sing-box"], active: "n1", max: 10, attempt: 0,
    ai: [{ name: "claude", state: "ok" }, { name: "codex", state: "ok" }],
    pings: { n1: { state: "ok", ms: 64, tone: "good" }, n2: { state: "ok", ms: 82, tone: "good" }, n3: { state: "ok", ms: 171, tone: "fair" }, n4: { state: "ok", ms: 95, tone: "good" },
      n5: { state: "ok", ms: 58, tone: "good" } },
    profiles: [...names.map((name, i) => ({ id: "n" + (i + 1), name, type: "ssh", kind: "ssh", program: "sing-box" })),
      { id: "n5", name: fa ? "پروکسی همین کامپیوتر" : "This computer's proxy", type: "system", kind: "system" }] };
}

/** The owner's tasks: one of each state, as `GET /api/task` gives them; `taskRow` makes a row of `GET /api/tasks`. */
export const TASK = { ready: "w00000000000000a1", loose: "w00000000000000a2", works: "w00000000000000a3", asks: "w00000000000000a4", done: "w00000000000000a5", broke: "w00000000000000a6" };
export function tasks(lang: Lang) {
  const fa = lang === "fa", [home, images, form] = titles(lang);
  const file = (n: number, name: string, kind: string, mime: string) => ({ id: String(n).padStart(16, "f"), n, name, size: 48_200, kind, mime, link: "api/file?id=" + String(n).padStart(16, "f") });
  const entry = (n: number, text: string, ago: number, more: object = {}) => ({ id: "e" + String(n).padStart(16, "0"), text, voice: false, at: NOW - ago, files: [], ...more });
  const run = (state: string, more: object = {}) => ({ id: "r00000000000000b1", state, project: "mysite", sid: MAIN, at: NOW - 900, started: NOW - 880, ended: 0, why: "", ask: null, result: null, threads: [], ...more });
  const task = (id: string, state: string, title: string, project: string | null, entries: object[], ago: number, more: object = {}) => ({ id, rev: 4, title, project, state, why: "", wait: null, ask: null, created: NOW - ago - HOUR, updated: NOW - ago,
    archived: false, rewritten: false, rewriting: false, rewrite_error: "", can_run: state === "open" || state === "failed" ? { ok: !!project, why: project ? "" : "no_project" } : { ok: false, why: "locked" }, entries, prompt: null as object | null, runs: [] as object[], ...more });
  const wish = [entry(1, fa ? "دکمه‌ی پرداخت در گوشی زیر نوار پایین می‌رود. در عکس معلوم است." : "On a phone the Pay button goes under the bottom bar. The photo shows it.", 2 * HOUR, { files: [file(1, "checkout.png", "image", "image/png")] }),
    entry(2, fa ? "بعدش قیمت کل هم کنار دکمه دیده شود." : "Then show the total beside the button too.", HOUR, { voice: true })];
  const threads = [{ id: "t1", title: home, sid: "thread-t1", state: "done" }, { id: "t2", title: images, sid: "thread-t2", state: "working" }, { id: "t3", title: form, sid: "thread-t3", state: "working" }];
  const ask = { text: fa ? "رنگ دکمه سبز باشد یا آبی؟" : "Shall the button be green or blue?", where: "main", sid: SHOP_MAIN, title: "" };
  return [
    task(TASK.ready, "open", fa ? "دکمه‌ی پرداخت در گوشی" : "Pay button on phones", "shop", wish, HOUR, { rewritten: true, prompt: { at: NOW - 1800, use: true, covers: wish.map(e => e.id), unread: [], text: fa
      ? "## هدف\nدکمه‌ی پرداخت در صفحه‌ی گوشی همیشه دیده شود ([[file:1]]).\n\n## کارها\n1. دکمه بالای نوار پایین بماند.\n2. قیمت کل کنار دکمه نشان داده شود.\n\n## پایان کار\nتست در عرض ۳۲۰ و ۳۹۰ پاس شود."
      : "## Goal\nThe Pay button is always in sight on a phone ([[file:1]]).\n\n## Steps\n1. Keep the button above the bottom bar.\n2. Show the total beside the button.\n\n## Done when\nThe tests at 320 and 390 pass." } }),
    task(TASK.loose, "open", fa ? "ایده برای خبرنامه‌ی ماهانه" : "Idea for a monthly newsletter", null, [entry(3, fa ? "ایده برای خبرنامه‌ی ماهانه: سه خبر کوتاه و یک تخفیف" : "Idea for a monthly newsletter: three short news items and one discount", 5 * HOUR)], 5 * HOUR),
    task(TASK.works, "running", fa ? "آماده کردن سایت برای فصل جدید" : "Get the site ready for the new season", "mysite", [entry(4, fa ? "صفحه‌ی اصلی جدید، عکس‌های سبک‌تر و فرم تماس بدون خطا." : "A new home page, lighter images and a contact form that works.", 1000)], 600, { runs: [run("running", { threads })] }),
    task(TASK.asks, "question", fa ? "دکمه‌ی خرید سریع" : "Quick buy button", "shop", [entry(5, fa ? "یک دکمه‌ی خرید سریع در فهرست کالاها." : "A quick buy button in the product list.", 3000)], 300, { ask, runs: [run("question", { project: "shop", sid: SHOP_MAIN, ask })] }),
    task(TASK.done, "done", fa ? "رفع خطای کد تخفیف" : "Fix the discount code", "shop", [entry(6, fa ? "با کد تخفیف، جمع سبد خرید اشتباه می‌شود." : "With a discount code the cart total is wrong.", DAY)], DAY - HOUR, { runs: [run("done", { project: "shop", sid: SHOP_MAIN, ended: NOW - DAY + HOUR,
      threads: [{ id: "t4", title: fa ? "رفع خطای کد تخفیف" : "Fix the discount code", sid: CHAT, state: "done" }], result: { at: NOW - DAY + HOUR, seconds: 780, prs: [{ url: "https://github.com/demo/shop/pull/12", state: "merged" }],
        text: fa ? "تخفیف حالا قبل از مالیات کم می‌شود و یک تست جدید دارد. هر ۲۴ تست پاس شدند." : "The discount now comes off before the tax, with a new test. All 24 tests pass." } })] }),
    task(TASK.broke, "failed", fa ? "ترجمه‌ی راهنما به انگلیسی" : "Translate the guide", "docs", [entry(7, fa ? "راهنمای کاربران را به انگلیسی ترجمه کن." : "Translate the users' guide.", 2 * DAY)], 2 * HOUR, { why: "interrupted", runs: [run("failed", { project: "docs", why: "interrupted", ended: NOW - 2 * HOUR })] }),
  ];
}
export const taskRow = ({ entries, prompt, runs, ...rest }: ReturnType<typeof tasks>[number]) => ({ ...rest, entry_count: entries.length, file_count: entries.flatMap((e: any) => e.files).length, search: rest.title.toLowerCase() });
/** The photo in a task: a made-up phone page. */
export const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="520"><rect width="390" height="520" fill="#f4f1ea"/><rect x="24" y="28" width="180" height="22" rx="6" fill="#3a3a46"/><rect x="24" y="80" width="342" height="170" rx="16" fill="#d9b26a"/><rect x="24" y="276" width="260" height="16" rx="6" fill="#b9b3a6"/><rect x="24" y="306" width="200" height="16" rx="6" fill="#cfc9bb"/><rect x="24" y="440" width="342" height="54" rx="14" fill="#2f7d5b"/><rect y="470" width="390" height="50" fill="#ffffff"/></svg>';

export const terminal = [
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ git log --oneline -4",
  "\x1b[33m9c41e02\x1b[0m Contact form: check the email",
  "\x1b[33m5ab7d10\x1b[0m New home page",
  "\x1b[33me30f6c4\x1b[0m Lighter images",
  "\x1b[33m71d2b98\x1b[0m First version",
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ git status -s",
  " \x1b[31mM\x1b[0m src/home.css",
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ npm test",
  "",
  " \x1b[32m✓\x1b[0m home.test.ts (9 tests) 41ms",
  " \x1b[32m✓\x1b[0m form.test.ts (7 tests) 28ms",
  " \x1b[32m✓\x1b[0m cart.test.ts (8 tests) 35ms",
  "",
  " Test Files  \x1b[32m3 passed\x1b[0m (3)",
  "      Tests  \x1b[32m24 passed\x1b[0m (24)",
  "",
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ df -h /",
  "Filesystem  Size  Used Avail Use% Mounted on",
  "/dev/sda2   468G  171G  274G  39% /",
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ uptime -p",
  "up 12 days, 4 hours",
  "\x1b[32mme@mypc\x1b[0m:\x1b[34m~/mysite\x1b[0m$ ",
].join("\r\n");
