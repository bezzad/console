// CON-107..CON-112: synthetic sessions for the session card: every state, origin, provider and PR result, long names.
// Shared by sessionCard.spec.ts and the console-sessions visual case (the same data before and after a change).
export const FIXED_NOW = Date.parse("2026-12-03T17:00:00Z") / 1000;
export const IDS = {
  wait: "a3100001-bbbb-cccc-dddd-eeeeeeeeeeee", work: "a3100002-bbbb-cccc-dddd-eeeeeeeeeeee", arch: "a3100003-bbbb-cccc-dddd-eeeeeeeeeeee",
  idle: "a3100004-bbbb-cccc-dddd-eeeeeeeeeeee", limited: "a3100005-bbbb-cccc-dddd-eeeeeeeeeeee", locked: "a3100006-bbbb-cccc-dddd-eeeeeeeeeeee",
  extOpen: "a3100007-bbbb-cccc-dddd-eeeeeeeeeeee", arch2: "a3100008-bbbb-cccc-dddd-eeeeeeeeeeee",
};
export const LONG_PROJECT = "EasyKala-Storefront-Checkout-And-Payments";
export const projects = [
  { name: "Dalan", folders: ["/work/dalan"], icon: "code", color: "green" },
  { name: "EasyKala", folders: ["/work/easykala"], icon: "cart", color: "amber" },
  { name: LONG_PROJECT, folders: ["/work/long"], icon: "box", color: "blue" },
];
const pr = (n: number, state: string) => ({ n, state, repo: "o/r", title: "Change " + n, url: `https://github.com/o/r/pull/${n}`, failed: state === "failure" ? ["build"] : [] });
export function sessions(lang: "en" | "fa") {
  const fa = lang === "fa";
  const base = { cwd: "/work/dalan", named: true, first: "", last: "", created: 1, allowed: true, archived: false, waiting: false, busy: false, active: "", prs: [] as any[] };
  return [
    { ...base, id: IDS.wait, source: "app:ArcaneBot", cwd: "/work/easykala", project: "EasyKala", waiting: true, last_activity: FIXED_NOW - 15, origin: "external",
      title: fa ? "بررسی تست‌های پرداخت و رفع خطای درگاه بانکی در صفحهٔ تسویه‌حساب فروشگاه" : "Check the checkout tests and fix the bank gateway error on the store's payment page",
      last: fa ? "لطفاً تست‌های پرداخت را دوباره اجرا کن و گزارش خطا را بفرست" : "Please run the payment tests again and send me the error report", provider: "claude", ai_model: "claude-opus-5-5", ai_account: "bezzadkaccount", prs: [pr(353, "failure"), pr(392, "success")] },
    { ...base, id: IDS.work, source: "console", project: "Dalan", busy: true, active: "console", last_activity: FIXED_NOW - 3 * 3600, origin: "dalan",
      title: fa ? "تنظیم گفت‌وگوی محلی" : "Tune the local model", provider: "ollama", ai_model: "gemma4:latest", ai_account: null },
    { ...base, id: IDS.arch, source: "console", project: "Dalan", archived: true, last_activity: FIXED_NOW - 3 * 86400, origin: "dalan",
      title: fa ? "یادداشت‌های انتشار قبلی" : "Previous deployment notes", provider: "codex", ai_model: "gpt-5", ai_account: "mofid-team" },
    { ...base, id: IDS.idle, source: "other", cwd: "/work/long", project: LONG_PROJECT, last_activity: FIXED_NOW - 2 * 86400, origin: "unknown",
      title: fa ? "مرور تغییرات" : "Review the changes", provider: "claude", ai_model: "claude-sonnet-5-5", ai_account: "pc",
      prs: [pr(401, "pending"), pr(377, "merged"), pr(360, "closed"), pr(358, "open")] },
    { ...base, id: IDS.limited, source: "console", project: "Dalan", limited: true, limited_until: "2026-12-03T20:30:00Z", last_activity: FIXED_NOW - 600, origin: "dalan",
      title: fa ? "سقف مصرف" : "Usage limit", provider: "claude", ai_model: "claude-opus-5-5", ai_account: "a-very-long-account-name-for-the-team@example.com" },
    { ...base, id: IDS.extOpen, source: "cli", project: "Dalan", active: "console", last_activity: FIXED_NOW - 60, origin: "external",
      title: fa ? "باز و ساخته‌شده بیرون از دالان" : "Open, made outside Dalan", provider: "claude", ai_model: "claude-fable-5-2", ai_account: "pc" },
    { ...base, id: IDS.arch2, source: "app:ArcaneBot", cwd: "/work/easykala", project: "EasyKala", archived: true, last_activity: FIXED_NOW - 9 * 86400, origin: "external",
      title: fa ? "آزمایش قدیمی" : "Old experiment", provider: "claude", ai_model: "claude-haiku-5-5", ai_account: "pc" },
    { ...base, id: IDS.locked, source: "other", cwd: "/elsewhere", project: null, allowed: false, last_activity: FIXED_NOW - 7200, origin: "external",
      title: fa ? "بیرون از پوشه‌ها" : "Outside the folders", provider: "claude", ai_model: null, ai_account: null },
  ];
}
