/* The console's words: Persian (right to left) first, English second; every text is in both lists. Like Dalan's
   client (src/i18n.ts there): the language and the theme are kept on this device. Loaded in <head>, so the page is
   drawn in the right direction and theme from the start. */
"use strict";
const TEXTS = {
  fa: {
    appName: "کنسول", theme: "پوسته", settings: "تنظیمات", terminal: "ترمینال", sessions: "سشن‌ها",
    ok: "تأیید", cancel: "انصراف", save: "ذخیره", add: "افزودن", remove: "حذف", delete: "حذف", refresh: "به‌روزرسانی", start: "شروع",
    saved: "ذخیره شد.", removed: "حذف شد.", refreshing: "در حال به‌روزرسانی…", reading: "در حال خواندن…", default: "پیش‌فرض",
    // Claude tab
    copy: "کپی", copied: "کپی شد.", copyFailed: "کپی نشد.",
    newSession: "سشن جدید", homeHint: "اولین پیام را پایین بنویسید؛ سشن جدید در همین پروژه شروع می‌شود.",
    folder: "پوشه", noFolders: "هیچ پروژه‌ای تعریف نشده؛ در تنظیمات یک پروژه بسازید.", project: "پروژه", foldersShort: "پوشه",
    firstMessage: "متن پیام…", messageTo: "متن پیام…",
    attach: "پیوست فایل یا عکس", dictate: "گفتن با میکروفون", dictateStop: "پایان گفتن", dictLang: "زبان گفتن (فشار طولانی)", micDenied: "اجازهٔ میکروفون داده نشد.", micError: "تشخیص صدا کار نکرد: {e}",
    micNoService: "تشخیص گفتار این دستگاه زبان {lang} را ندارد؛ مشکل از اجازهٔ میکروفون نیست. مثلاً دیکتهٔ آیفون فارسی ندارد و با هیچ تنظیمی روشن نمی‌شود. به زبان دیگر بگو یا تایپ کن.", micSpeakEn: "گفتن به انگلیسی", micSpeakFa: "گفتن به فارسی",
    micNothing: "چیزی شنیده نشد. بعد از قرمز شدن دکمه حرف بزن؛ اگر باز هم چیزی نیامد، این مرورگر گفتار را درست پشتیبانی نمی‌کند.",
    micHelpIos1: "در تنظیمات گوشی: Settings ▸ Safari (یا Chrome) ▸ Microphone را روی Ask یا Allow بگذار.",
    micHelpIos2: "در Settings ▸ General ▸ Keyboard گزینهٔ Enable Dictation روشن باشد (و Siri هم روشن).",
    micHelpIos3: "صفحه را کاملاً ببند، دوباره باز کن و میکروفون را بزن؛ این بار باید اجازه را بپرسد.",
    micHelpOther1: "روی نماد قفل کنار آدرس بزن ▸ Permissions (دسترسی‌ها) ▸ Microphone را روی Allow بگذار.",
    micHelpOther2: "صفحه را تازه کن و دوباره میکروفون را بزن.",
    micHelpKeyboard: "راه جایگزین: دکمهٔ میکروفون خود صفحه‌کلید گوشی هم در زبان‌هایی که گوشی پشتیبانی می‌کند در جعبهٔ پیام می‌نویسد.", send: "ارسال", stop: "توقف",
    memory: "حافظه", memoryNote: "قانون‌ها و نکته‌هایی که هر Claude و Codex می‌گیرد، روی هر اکانت و هر مدل. با عوض کردن اکانت یا موتور گم نمی‌شوند. به AI بگویید «یادت بماند» تا پیشنهادش اینجا بیاید؛ فقط با تأیید شما ذخیره می‌شود.",
    memoryEmpty: "هنوز قانونی نیست.", memoryUsed: "{n} از {m} نویسه", allProjects: "همهٔ پروژه‌ها", newRule: "قانون تازه", ruleFor: "برای",
    rulePlaceholder: "مثلاً: هرگز مستقیم روی main پوش نکن.", editRule: "ویرایش قانون", removeRuleAsk: "این قانون از حافظه پاک شود؟", edit: "ویرایش",
    memorySaved: "در حافظه ذخیره شد.", exportAll: "خروجی همه", exportMemoryOf: "خروجی حافظهٔ {p}", memoryExported: "فایل حافظه دانلود شد.", rememberAsk: "این در حافظهٔ کنسول ذخیره شود؟ (برای همهٔ اکانت‌ها و موتورها)",
    rememberProject: "برای {project}", rememberAll: "برای همهٔ پروژه‌ها", rememberNo: "نه",
    rememberedProject: "برای این پروژه ذخیره شد.", rememberedAll: "برای همهٔ پروژه‌ها ذخیره شد.", notRemembered: "ذخیره نشد.",
    consoleCard: "کنسول", hardRefresh: "بارگذاری کامل صفحه", hardRefreshNote: "کش برنامه (PWA) پاک می‌شود و صفحه از نو از کنسول خوانده می‌شود. اگر نسخهٔ تازه را نمی‌بینید این را بزنید.", accountsFolderHint: "فقط «این PC» دیده می‌شود. اکانت‌هایی که با دستور dalan console accounts add اضافه می‌کنید فقط وقتی اینجا می‌آیند که دستور روی همین پوشه بنویسد: {dir}. اگر dalan console accounts list پوشهٔ دیگری را نشان می‌دهد، آن را با همین کاربر و همین پوشه اجرا کنید.", version: "نسخه", dataFolder: "پوشهٔ داده", restart: "راه‌اندازی دوباره",
    dataFolderNote: "تنظیمات و اکانت‌ها اینجا هستند. دستور dalan console باید روی همین کاربر و همین پوشه اجرا شود (dalan console accounts list پوشه‌اش را می‌گوید).",
    restartNote: "کنسول بسته و دوباره باز می‌شود و همه چیز را از نو می‌خواند. سشن‌های باز بسته می‌شوند و با باز کردنشان ادامه می‌دهند.",
    restartReloadNote: "کنسول با dalan console serve دستی اجرا شده: این دکمه فقط همه چیز را از نو می‌خواند. برای راه‌اندازی کامل، آن را دستی دوباره اجرا کنید.",
    restartAsk: "کنسول دوباره راه‌اندازی شود؟ سشن‌های باز بسته می‌شوند و با باز کردنشان ادامه می‌دهند.", reloadAsk: "همه چیز از نو خوانده شود؟",
    checkUpdate: "بررسی به‌روزرسانی", updChecking: "در حال بررسی…", updDownloading: "در حال دریافت", updVerifying: "بررسی امضا و فایل…",
    updRestarting: "راه‌اندازی دوباره…", updCurrent: "به‌روز است: نسخهٔ {v} تازه‌ترین است.", updFailed: "به‌روزرسانی نشد: {why}",
    updDone: "به‌روز شد: {from} ← {to}", updBack: "نسخهٔ {to} بالا نیامد و دالان به {now} برگشت.",
    updateNote: "بررسی به‌روزرسانی تازه‌ترین نسخهٔ دالان را از سرور می‌گیرد، امضا و فایلش را بررسی می‌کند و دالان را در نسخهٔ جدید دوباره راه می‌اندازد. سشن‌های باز بسته می‌شوند و با باز کردنشان ادامه می‌دهند.",
    autoUpdate: "به‌روزرسانی خودکار", autoUpdateNote: "دالان خودش هر ساعت نسخهٔ تازه را می‌گیرد و فقط وقتی نصب می‌کند که کنسول بیکار است: هیچ چتی کار نمی‌کند، هیچ سشن Claude روی کامپیوتر مشغول نیست و ۱۰ دقیقه کسی با صفحه یا ترمینال کار نکرده است.",
    updWaiting: "وقتی بیکار شد نصب می‌شود؛ بزنید تا همین حالا نصب شود",
    reloaded: "از نو خوانده شد.", restarting: "در حال راه‌اندازی دوباره…", restartSlow: "کنسول برنگشت. سرویس دالان را روی PC بررسی کنید (dalan status).",
    pasteEmpty: "کلیپ‌بورد خالی است.",
    thinking: "در حال فکر…", working: "در حال کار", ready: "آماده", offline: "قطع",
    models: "مدل‌ها", modelsNote: "فقط موتورها و مدل‌های روشن در انتخاب مدل دیده می‌شوند. «پیش‌فرض» همیشه هست. روی همین PC ذخیره می‌شود و همهٔ دستگاه‌ها همین را می‌بینند. سشن باز روی مدل خودش می‌ماند.",
    localModels: "مدل‌های محلی (Ollama)", claudeAccounts: "برگشت به Claude", stopFirst: "اول پاسخ را متوقف کنید (■).", engineSwitch: "روشن", engineOn: "{engine} روشن باشد", modelsOn: "{n} از {m} روشن",
    allModelsOff: "خاموش کردن همه", allModelsOn: "روشن کردن همه", customModel: "مدل دلخواه", removeModel: "حذف مدل", filterModels: "جستجوی مدل",
    tokenHistory: "تاریخچهٔ توکن", tokenHistoryNote: "چند توکن هر موتور و هر مدل در هر روز مصرف کرده، از سشن‌های Claude و Codex همین PC.", openTokenHistory: "باز کردن تاریخچهٔ توکن",
    histRange: "بازه", range24h: "۲۴ ساعت", range7d: "۷ روز", range30d: "۳۰ روز", range90d: "۹۰ روز", allEngines: "همه",
    histEmpty: "در این بازه توکنی مصرف نشده.", histSessions: "{n} سشن", histShare: "{p} از توکن‌ها", histHourly: "توکن در هر ساعت", histDaily: "توکن در هر روز",
    histTotals: "جمع‌ها", kindProcessed: "کل توکن", kindCacheRead: "ورودی از کش", kindInput: "ورودی بی‌کش", kindCacheWrite: "نوشتن در کش", kindOutput: "خروجی",
    histByType: "توکن به تفکیک نوع", histBreakdown: "ریز", histDay: "روز", histShareCol: "سهم", histTokens: "توکن",
    usage: "مصرف اکانت", active: "فعال", context: "کانتکست سشن", ctxTokens: "{n} از {m} توکن", fiveHour: "۵ ساعته", weekly: "هفتگی",
    usageUnavailable: "داده‌ای در دسترس نیست", resetUnavailable: "زمان بازنشانی در دسترس نیست",
    usedPct: "{n}٪ مصرف", resetsIn: "شروع دوباره تا {t}", noUsage: "برای این اکانت آماری نیست.", pcNoLogin: "این کامپیوتر به Claude وارد نشده. اکانت توکنی خودت را از همین فهرست انتخاب کن.", manageAccounts: "مدیریت اکانت‌ها",
    claudeMissing: "Claude پیدا نشد", healthOk: "Claude سالم است",
    askTool: "سؤال", askTitle: "Claude یک سؤال دارد", askTitleMany: "Claude چند سؤال دارد", askAnswer: "جواب دادن", askSend: "ارسال", askOther: "جواب دیگر",
    askOtherHint: "جوابت را بنویس", askMany: "می‌توانی چند گزینه انتخاب کنی.", askAnswered: "جواب داده شد", askCancelled: "بی‌جواب بسته شد",
    permAsk: "Claude می‌خواهد {tool} را اجرا کند", allow: "اجازه", deny: "رد", allowed: "✅ اجازه داده شد", denied: "❌ رد شد",
    policyDenied: "{tool} رد شد", rateLimit: "محدودیت مصرف ({type}): {n}٪", exited: "Claude بسته شد (کد {code})",
    closedHere: "سشن در کنسول بسته شد.", continued: "ادامه‌ی سشن",
    endSession: "پایان سشن", archiveSession: "پایان و بایگانی سشن", sessionEnded: "سشن بسته شد.",
    endBusyAsk: "Claude هنوز در حال کار است. جوابش قطع شود و سشن بسته شود؟", endedByClaude: "Claude سشن را بست.",
    archivedByClaude: "Claude سشن را بست و بایگانی کرد.",
    locked: "این سشن الان روی PC باز است.", lockedWaiting: "این سشن الان روی PC باز است و آنجا منتظر جواب شماست.",
    lockedWhy: "هر سشن هم‌زمان فقط از یک جا کار می‌کند؛ برای همین اینجا فقط خواندنی است.",
    takeOver: "بستن روی PC و ادامه اینجا", takeOverAsk: "سشن در حال اجرا روی PC بسته شود و اینجا ادامه پیدا کند؟",
    stopping: "در حال بستن…", tookOver: "روی PC بسته شد؛ ادامه اینجا.",
    forkCopy: "ادامه در یک کپی جدید", forked: "🍴 کپی جدید از این سشن؛ اصل آن روی PC دست نمی‌خورد.",
    stillUploading: "پیوست هنوز در حال ارسال است.", photo: "عکس", uploadSlow: "ارسال بیش از حد طول کشید. دوباره امتحان کن.", uploadFailed: "ارسال نشد. اینترنت را بررسی کن و دوباره امتحان کن.", photoOpen: "باز کردن عکس در اندازهٔ بزرگ", close: "بستن", notConnected: "سشن وصل نیست", reconnecting: "اتصال دوباره برقرار می‌شود؛ پیام بعد از وصل شدن فرستاده می‌شود.", textKept: "پیام نگه داشته شد.", notSent: "پیام فرستاده نشد؛ متن در جعبه ماند. دوباره بفرست.",
    // Sessions tab
    searchSessions: "جستجو در سشن‌ها", activeSessions: "سشن‌های فعال", waitingSessions: "منتظر جواب شما", waitingAnswer: "منتظر جواب شما",
    pr_new: "در حال بررسی", pr_pending: "CI در حال اجرا", pr_success: "CI پاس شد", pr_failure: "CI خطا داد", pr_open: "بدون CI", pr_merged: "مرج شد", pr_closed: "بسته شد", prFailed: "چک‌های خطادار", fromConsole: "پیام کنسول", otherSessions: "سشن‌های دیگر", noSessions: "سشنی پیدا نشد.", consoleSessions: "سشن‌های کنسول", srcConsole: "کنسول", srcOthers: "سایر", tokensN: "{n} توکن", secShort: " ثانیه", histSource: "برنامه", allSources: "همه", histByApp: "به تفکیک برنامه",
    active_console: "باز در کنسول", active_pc: "در حال کار روی PC", active_recent: "همین الان فعال", lastActivity: "آخرین فعالیت", localAcct: "محلی", aiProvider: "سرویس هوش مصنوعی", aiModel: "مدل", aiAccount: "حساب", projectOf: "پروژه", archiveFirst: "فقط سشن‌های بایگانی‌شده حذف می‌شوند.",
    select: "انتخاب", newVersion: "نسخهٔ تازه‌ای از کنسول آماده است.", reloadNow: "بارگذاری دوباره", selectAll: "انتخاب همه", selectedN: "{n} انتخاب‌شده", deleteManyAsk: "{n} سشن برای همیشه حذف شوند؟", deletedMany: "{n} سشن حذف شد.",
    archivedMany: "{n} سشن بایگانی شد.", unarchivedMany: "{n} سشن از بایگانی خارج شد.", bulkFailed: "{n} سشن انجام نشد: {why}",
    archive: "بایگانی", unarchive: "خروج از بایگانی", archived: "بایگانی‌شده", archivedDone: "بایگانی شد.", unarchivedDone: "از بایگانی خارج شد.",
    outsideFolders: "بیرون از پوشه‌های مجاز", deleteAsk: "سشن «{title}» برای همیشه حذف شود؟", deleted: "سشن حذف شد.",
    showOutside: "نمایش سشن‌های بیرون از پوشه‌های مجاز (فقط مشاهده)", archivedSessions: "سشن‌های بایگانی‌شده", outOfAccess: "بیرون از دسترس (فقط مشاهده)",
    groupAi: "هوش مصنوعی", groupApp: "برنامه", groupLook: "ظاهر", themeSystem: "سیستم", back: "برگشت", accountMenu: "مدیریت این اکانت",
    addDevice: "افزودن دستگاه", addDeviceNote: "یک QR برای گوشی یا کامپیوتر دیگرتان",
    signOut: "خروج", signOutAsk: "از کنسول خارج می‌شوی؟ تنظیمات این دستگاه، پیش‌نویس‌ها و کش برنامه پاک می‌شود و دفعهٔ بعد باید دوباره با پسکی وارد شوی. اکانت‌ها، سشن‌ها و حافظه روی PC می‌مانند.",
    rulesN: "{n} قانون",
    general: "عمومی", uiLanguage: "زبان", themeLight: "روشن", themeDark: "تیره", generalNote: "روی همین دستگاه نگه داشته می‌شود.", tabLabels: "نام زیر آیکون‌های منوی پایین", tabLabelsNote: "خاموش: منوی پایین فقط آیکون دارد (نام در راهنمای آیکون).",
    devices: "دستگاه‌ها", groupWorkspace: "فضای کار", groupNav: "ناوبری و تاریخچه", groupContext: "کانتکست و ادامه‌ی کار", updates: "به‌روزرسانی‌ها", projectSettings: "تنظیمات پروژه", devicesNote: "دستگاه‌هایی که می‌توانند این کنسول را باز کنند.", devPhone: "گوشی یا کامپیوتری با دوربین", devPhoneNote: "«افزودن دستگاه» یک QR نشان می‌دهد که یک بار و تا ۵ دقیقه کار می‌کند. با دستگاه جدید اسکنش کن و passkey را همان‌جا بساز.", devComputer: "کامپیوتر دیگر", devComputerNote: "این را روی کامپیوتر جدید اجرا کن. یک کد شش‌رقمی چاپ می‌کند؛ آن را در «افزودن دستگاه» بنویس.", devHere: "روی کامپیوتر همین کنسول", devHereNote: "یک لینک یک‌بارمصرف و QR آن را چاپ می‌کند. وقتی passkey داری، رمز sudo را می‌پرسد.", appearanceNote: "پوسته‌ی این دستگاه.", languageNote: "زبان منوها و دکمه‌ها؛ متن گفت‌وگوها و کدها همان‌طور که هست می‌ماند.",
    accent: "رنگ اصلی", accentCustom: "رنگ دلخواه", accent_purple: "بنفش", "accent_persian-blue": "آبی ایرانی", accent_blue: "آبی", "accent_persian-green": "سبز ایرانی", accent_green: "سبز", accent_saffron: "زعفرانی", accent_orange: "نارنجی", accent_red: "قرمز", accent_rose: "گلی", accent_copper: "مسی", accent_slate: "خاکستری",
    showOutsideNote: "در فهرست سشن‌ها، کم‌رنگ و در بخشی جدا زیر بقیه.",
    // Terminal tab
    shell: "شل", newTerminal: "ترمینال جدید", closeTerminal: "بستن این ترمینال", terminalTabs: "ترمینال‌ها", paste: "چسباندن", photo: "عکس یا فایل (مسیرش تایپ می‌شود)",
    shellOff: "شل خاموش است: در ⚙︎ تنظیمات › برنامه روشنش کنید.",
    shellSwitch: "شل", shellSwitchNote: "زبانهٔ 🐚 شل یک ترمینال واقعی روی این کامپیوتر است. باز کردن شل ورود تازه می‌خواهد و هرگز با کاربر root اجرا نمی‌شود.",
    shellReauth: "باز کردن شل ورود دوباره می‌خواهد.", logInAgain: "ورود دوباره",
    // Settings
    chat: "چت", chatNote: "در یک سشن باز، فقط همان سشن از پیام بعدی؛ وگرنه پیش‌فرض سشن‌های تازه.",
    engine: "موتور", model: "مدل", effort: "Effort", permissions: "دسترسی",
    mode_default: "هر بار بپرسد", mode_auto: "خودکار", mode_acceptEdits: "ویرایش فایل بدون پرسیدن",
    mode_plan: "فقط برنامه", mode_bypassPermissions: "دسترسی کامل",
    bypassAsk: "با دسترسی کامل، Claude هر دستوری را بدون پرسیدن اجرا می‌کند (فقط قانون‌های deny می‌مانند). ادامه می‌دهید؟",
    accounts: "اکانت‌های AI", defaultAccount: "اکانت پیش‌فرض",
    accountsNote: "سشن‌های جدید با اکانت پیش‌فرض شروع می‌شوند؛ سشن‌های باز اکانت خودشان را نگه می‌دارند. برای عوض کردن یک سشن، کنار وضعیتش (آماده) انتخاب کنید.",
    // CON-119..CON-125: the chat's model, threads
    defaultModel: "مدل پیش‌فرض", chatModel: "مدل این سشن", newModel: "مدل سشن جدید", modelPopNote: "فقط همین سشن؛ از پیام بعدی اعمال می‌شود.",
    modelSet: "مدل این سشن: {name}", modelNext: "از پیام بعدی با {name} ادامه می‌دهد.",
    chatOptions: "گزینه‌های گفت‌وگو", ctxWindow: "پنجره‌ی کانتکست", ctxCaption: "همین گفت‌وگو", ctxUsed: "از کانتکست مصرف شده", ctxUsedPct: "{n}٪ مصرف شده", ctxCurrent: "کانتکست فعلی", ctxCapacity: "ظرفیت", ctxLeft: "باقی‌مانده", ctxUnknown: "بعد از اولین پاسخ معلوم می‌شود.",
    threads: "تردها", threadRefs: "تردهای این پیام", mainBadge: "سشن اصلی", mainOf: "سشن اصلی پروژه‌ی {name}", makeMain: "سشن اصلی شود", notMain: "این سشن اصلی پروژه‌ی {name} نیست؛ کار را به ترد نمی‌دهد.", madeMain: "از حالا این سشن اصلی پروژه‌ی {name} است.", tasks: "کارها", taskStop: "توقف", taskContinue: "ادامه", taskCancel: "لغو کار", taskPriority: "اولویت: {p}", prio_high: "بالا", prio_normal: "معمولی", prio_low: "پایین", waitsFor: "منتظر «{name}»", showMore: "{n} مورد دیگر", showLess: "نمایش کمتر", tasksMore: "و {n} کار دیگر", threadsChip: "{n} ترد", taskDone_stop: "«{name}» متوقف شد.", taskDone_continue: "«{name}» ادامه پیدا کرد.", taskDone_cancel: "کار «{name}» لغو شد.", taskDone_priority: "اولویت «{name}» عوض شد.", openThread: "باز کردن ترد", threadsWorking: "{n} در حال کار", mainSession: "سشن اصلی", closeThread: "بستن ترد", pin: "سنجاق", unpin: "برداشتن سنجاق", pinnedDone: "سشن سنجاق شد.", unpinnedDone: "سنجاق برداشته شد.", pinnedSessions: "سنجاق‌شده", sourceFilter: "برنامه", allApps: "همه‌ی برنامه‌ها", you: "شما", cancelReply: "حذف پاسخ", projects: "پروژه‌ها", navigation: "ناوبری", searchProjects: "جست‌وجوی پروژه‌ها", activeThreads: "{n} ترد فعال", oneActiveThread: "۱ ترد فعال", projectIdle: "بدون ترد فعال", newProject: "پروژه‌ی جدید", noProjects: "هنوز پروژه‌ای نیست.", threadPane: "ترد کنار سشن اصلی", threadStarting: "ترد هنوز شروع نشده؛ چند لحظه صبر کنید.", hideList: "بستن ستون فهرست", showList: "نمایش ستون فهرست", resizeList: "تغییر پهنای ستون فهرست", hideThreads: "بستن ستون تردها", resizeThreads: "تغییر پهنای ستون تردها",
    grp_running: "در حال اجرا", grp_waiting: "منتظر پاسخ شما", grp_queued: "در صف", grp_blocked: "مسدود", grp_stopped: "متوقف", grp_resolved: "انجام‌شده", grp_cancelled: "لغوشده", answerResumes: "با پاسخ شما این ترد ادامه می‌یابد", blockedBy: "وابسته به", resultsReturn: "نتیجه‌ها به سشن اصلی برمی‌گردند", steps: "گام‌ها", stepsOf: "{done} از {total} گام", pct: "{n}٪",
    thread_starting: "در حال شروع", thread_working: "در حال کار", thread_waiting: "منتظر اجازه", thread_question: "سؤال دارد", thread_done: "تمام شد", thread_failed: "خطا داد", thread_stopped: "متوقف شد", thread_queued: "در صف", thread_blocked: "منتظر پیش‌نیاز", thread_cancelled: "لغو شد",
    threadsNote: "پیش‌فرض تردهای جدید، روی همین کامپیوتر. هر ترد مدلش را از بالای صفحهٔ خودش عوض می‌کند.",
    threadsOn: "تردها روشن", threadsOnNote: "سشن اصلی فقط گفتگو و هماهنگی می‌کند و کار واقعی را به ترد می‌دهد.",
    sessionAccount: "اکانت این سشن", acctSwitched: "این سشن با {name} ادامه می‌دهد.", acctAfter: "بعد از همین جواب، با {name} ادامه می‌دهد.", limited: "به سقف مصرف رسید", limitedUntil: "به سقف مصرف رسید · باز می‌شود {t}", acctResend: "کنسول جواب نداد؛ دوباره می‌فرستم.", acctNoAnswer: "کنسول جواب نداد؛ این سشن هنوز با اکانت قبلی است، نه {name}.",
    acctNew: "سشن جدید با {name} شروع می‌شود.", acctPopNote: "فقط همین سشن متوقف می‌شود و با اکانت جدید ادامه می‌دهد؛ گفتگو همان می‌ماند.",
    acctPopNew: "سشن جدید با این اکانت شروع می‌شود.", defaultPopNote: "فقط سشن‌های جدید با این شروع می‌شوند. سشن‌های باز همان که دارند را نگه می‌دارند.", defaultSet: "سشن‌های جدید با {name} شروع می‌شوند.",
    localModel: "مدل محلی", localNote: "روی همین PC، بدون سقف مصرف",
    thisPc: "همین PC", thisPcNote: "ورود خود هوش مصنوعی روی همین PC",
    defaultSet: "اکانت پیش‌فرض: {name}", addAccount: "افزودن اکانت", accountName: "نام (شناسه)", accountLabel: "نام نمایشی", accountNote: "توضیحات", token: "توکن",
    tokenNote: "با claude setup-token بسازید؛ فقط روی همین PC نگه داشته می‌شود.", accountAdded: "اکانت اضافه شد.",
    removeAccountAsk: "اکانت {name} حذف شود؟",
    codexAccounts: "اکانت‌های Codex", codexAccountsNote: "چت‌های جدید Codex با اکانت پیش‌فرض شروع می‌شوند؛ چت‌های باز اکانت خودشان را نگه می‌دارند. برای عوض کردن یک چت، کنار وضعیتش انتخاب کنید. سشن‌ها و تاریخچهٔ Codex بین همهٔ اکانت‌ها مشترک است.",
    codexAccount: "اکانت Codex این چت", codexPopNote: "فقط همین چت، از پیام بعدی با این اکانت.",
    codexSet: "اکانت Codex: {name}", codexPcNote: "ورود خود Codex روی همین PC (codex login)", codexNoSignIn: "بدون ورود",
    addCodexAccount: "افزودن اکانت Codex", codexWay: "روش ورود", codexWayChatgpt: "ورود با ChatGPT", codexWayKey: "کلید API",
    codexKey: "کلید API", codexKeyNote: "فقط به خود Codex داده می‌شود و روی همین PC می‌ماند.",
    codexLoginSteps: "۱. صفحهٔ ورود را باز کنید و وارد اکانت ChatGPT شوید. ۲. این کد را آنجا بزنید (تا ۱۵ دقیقه):",
    codexOpenSignIn: "باز کردن صفحهٔ ورود", codexLoginWait: "بعد از ورود، اکانت خودش اینجا اضافه می‌شود.",
    codexLoginFailed: "ورود Codex نشد. {why}", removeCodexAsk: "اکانت Codex {name} حذف شود؟ (سشن‌های Codex می‌مانند)",
    folders: "پروژه‌ها", foldersNote: "هر پروژه یک نام و چند پوشه (رپو) دارد. سشن جدید در یک پروژه و در اولین پوشه‌اش شروع می‌شود و ابزارهای فایل بیرون از پوشه‌های همان پروژه بدون پرسیدن رد می‌شوند.",
    addFolder: "افزودن پوشه به این پروژه", folderAdded: "پوشه اضافه شد.", projectName: "نام پروژه‌ی جدید", firstFolder: "اولین پوشه",
    projectIcon: "آیکن پروژه", projectColor: "رنگ پروژه", projectIconOf: "آیکن و رنگ «{name}»",
    color_green: "سبز", color_blue: "آبی", color_violet: "بنفش", color_amber: "نارنجی", color_red: "قرمز", color_pink: "صورتی", color_teal: "فیروزه‌ای", color_gray: "خاکستری",
    addProject: "ساخت پروژه", projectAdded: "پروژه ساخته شد.", removeProjectAsk: "پروژه‌ی «{name}» حذف شود؟ (پوشه‌ها و سشن‌ها دست نمی‌خورند)",
    log: "گزارش فعالیت",
    // time
    now: "الان", justNow: "همین الان", minAgo: "{n} دقیقه پیش", hourAgo: "{n} ساعت پیش", dayAgo: "{n} روز پیش",
    leftD: "{d} روز و {h} ساعت", leftH: "{h} ساعت و {m} دقیقه", leftM: "{m} دقیقه",
    // CON-99..CON-103: saving tokens
    compacting: "در حال خلاصه‌سازی چت…", compacted: "چت خلاصه شد:", compactTokens: "توکن", compactFailed: "خلاصه‌سازی چت نشد.",
    how_manual: "دستی", how_auto: "خودکار", why_idle: "خودکار: بیکاری", why_limit: "خودکار: نزدیک سقف مصرف", why_switch: "خودکار: پیش از عوض کردن اکانت", why_carry: "خودکار: بعد از انتقال",
    carriedTo: "از اینجا با {name} ادامه پیدا کرد (به‌صورت متن).",
    renamed: "نام گفت‌وگو عوض شد.",
    carried: "با {name} ادامه پیدا کرد؛ چت به‌صورت متن رفت ({n} نویسه، بدون خروجی ابزارها).",
    saving: "صرفه‌جویی در توکن", savingNote: "وقتی کش Claude هنوز گرم است، خلاصه کردن چت ارزان است. کش یک ساعت می‌ماند؛ بعد از آن کل چت با قیمت کامل دوباره خوانده می‌شود.",
    compactAuto: "خلاصه‌سازی خودکار", compactAutoNote: "چت بزرگ و بیکار را خودش خلاصه می‌کند: بعد از مدتی بیکاری، وقتی اکانت نزدیک سقف است، و پیش از عوض کردن اکانت.",
    compactMin: "کمترین اندازهٔ چت (هزار توکن)", compactIdle: "بعد از این مدت بیکاری (دقیقه)", compactBefore: "پیش از عوض کردن اکانت", compactBeforeNote: "چت را روی اکانت قبلی خلاصه می‌کند، بعد اکانت را عوض می‌کند.",
    switchCarry: "عوض کردن اکانت", carry_auto: "خودکار: اگر اکانت پر است، به‌صورت متن", carry_resume: "همیشه ادامهٔ همان سشن", carry_text: "همیشه به‌صورت متن (بدون خروجی ابزارها)",
    switchCarryNote: "«به‌صورت متن» یک سشن تازه روی اکانت جدید می‌سازد که فقط پیام‌ها و جواب‌ها را دارد؛ هر دو یک رشته نشان داده می‌شوند.",
    plugins: "افزونه‌ها", pluginsNote: "این افزونه‌ها مصرف توکن را کم می‌کنند. هر کدام با نصب‌کنندهٔ خودش از GitHub نصب می‌شود؛ بدون زدن دکمه چیزی نصب نمی‌شود.",
    pluginsMissing: "{n} نصب نشده", installed: "نصب است", notInstalled: "نصب نیست", install: "نصب", installing: "در حال نصب…", installDone: "{name} نصب شد.", installFailed: "نصب {name} نشد.",
    unixOnly: "فقط روی لینوکس و مک", github: "GitHub",
    why_denied: "اجازهٔ نوشتن در {what} نیست.", why_denied_any: "اجازهٔ نوشتن در پوشه‌ای که لازم دارد نیست.",
    why_network_any: "به اینترنت وصل نشد؛ بعداً دوباره بزنید.",
    why_timeout_any: "خیلی طول کشید و متوقف شد.", why_missing: "{what} روی این رایانه نیست.", why_missing_any: "برنامه‌ای که لازم دارد روی این رایانه نیست.",
    why_failed: "جزئیاتش در لاگ عامل است (journalctl --user -u dalan).",
    plugin_codebase_memory: "نقشهٔ کد پروژه را می‌سازد تا Claude به‌جای خواندن فایل‌ها، جای کد را بپرسد. بعد از هر کاری که فایل‌ها را عوض کند، کنسول پروژه را دوباره فهرست می‌کند (در کارت پروژه خاموش می‌شود).",
    plugin_rtk: "خروجی دستورهای ترمینال را کوتاه می‌کند، بدون حذف چیز مهم.", plugin_caveman: "جواب‌های Claude را کوتاه می‌کند؛ مهارت lean-build جلوی ساختن چیزهای اضافه را می‌گیرد.",
    badNumber: "عددی از {min} تا {max} بنویسید.", pluginsOn: "افزونه‌ها · {n} از {m} روشن", group_design: "طراحی", group_code: "کد", toolDone: "{name} در {project} روشن شد.", toolOffDone: "{name} در {project} خاموش شد.", toolFailed: "{name} در {project} انجام نشد.",
  },
  en: {
    appName: "Console", theme: "Theme", settings: "Settings", terminal: "Terminal", sessions: "Sessions",
    ok: "OK", cancel: "Cancel", save: "Save", add: "Add", remove: "Remove", delete: "Delete", refresh: "Refresh", start: "Start",
    saved: "Saved.", removed: "Removed.", refreshing: "Refreshing…", reading: "Reading…", default: "Default",
    copy: "Copy", copied: "Copied.", copyFailed: "Could not copy.",
    newSession: "New session", homeHint: "Write the first message below; a new session starts in this project.",
    folder: "Folder", noFolders: "No project yet; make one in Settings.", project: "Project", foldersShort: "folders",
    firstMessage: "Message text…", messageTo: "Message text…",
    attach: "Attach a file or photo", dictate: "Speak with the microphone", dictateStop: "Stop speaking", dictLang: "Speaking language (long press)", micDenied: "Microphone permission was refused.", micError: "Speech recognition failed: {e}",
    micNoService: "This device's speech recognition has no {lang}; the microphone permission is fine. For example, iPhone dictation has no Persian, and no setting turns it on. Speak the other language, or type.", micSpeakEn: "Speak English", micSpeakFa: "Speak Persian",
    micNothing: "Nothing was heard. Speak after the button turns red; if still nothing comes, this browser does not support speech well.",
    micHelpIos1: "In Settings: Settings ▸ Safari (or Chrome) ▸ Microphone: set Ask or Allow.",
    micHelpIos2: "In Settings ▸ General ▸ Keyboard, Enable Dictation must be on (and Siri on).",
    micHelpIos3: "Close the page completely, open it again and press the microphone; it should ask for permission this time.",
    micHelpOther1: "Tap the lock icon beside the address ▸ Permissions ▸ set Microphone to Allow.",
    micHelpOther2: "Reload the page and press the microphone again.",
    micHelpKeyboard: "Another way: the microphone key of the phone's own keyboard also types into the message box, in the languages the phone supports.", send: "Send", stop: "Stop",
    memory: "Memory", memoryNote: "Rules and facts every Claude and Codex gets, on any account and model. Switching the account or the engine keeps them. Tell the AI \"remember this\" and its proposal comes here; only your yes saves it.",
    memoryEmpty: "No rules yet.", memoryUsed: "{n} of {m} characters", allProjects: "All projects", newRule: "New rule", ruleFor: "For",
    rulePlaceholder: "e.g. Never push straight to main.", editRule: "Edit rule", removeRuleAsk: "Remove this rule from the memory?", edit: "Edit",
    memorySaved: "Saved to memory.", exportAll: "Export all", exportMemoryOf: "Export the memory of {p}", memoryExported: "Memory file downloaded.", rememberAsk: "Save this to the console's memory? (for every account and engine)",
    rememberProject: "For {project}", rememberAll: "For all projects", rememberNo: "No",
    rememberedProject: "Saved for this project.", rememberedAll: "Saved for all projects.", notRemembered: "Not saved.",
    consoleCard: "Console", hardRefresh: "Hard refresh", hardRefreshNote: "Removes the app cache (PWA) and loads the page again from the console. Use it if you do not see the new version.", accountsFolderHint: "Only \"This PC\" is shown. Accounts added with dalan console accounts add appear here only when the command writes to this same folder: {dir}. If dalan console accounts list shows another folder, run it as this user on this folder.", version: "Version", dataFolder: "Data folder", restart: "Restart",
    dataFolderNote: "Settings and accounts live here. Run dalan console as this same user, on this folder (dalan console accounts list shows its folder).",
    restartNote: "The console closes and starts again, reading everything anew. Open sessions close; they go on when you open them.",
    restartReloadNote: "The console runs by hand (dalan console serve): this button only reads everything anew. For a full restart, run it again by hand.",
    restartAsk: "Restart the console? Open sessions close; they go on when you open them.", reloadAsk: "Read everything anew?",
    checkUpdate: "Check for update", updChecking: "Checking…", updDownloading: "Downloading", updVerifying: "Checking signature and file…",
    updRestarting: "Restarting…", updCurrent: "Up to date: version {v} is the newest.", updFailed: "Not updated: {why}",
    updDone: "Updated: {from} → {to}", updBack: "Version {to} did not start, so Dalan went back to {now}.",
    updateNote: "Check for update gets the newest Dalan from the server, checks its signature and file, and starts Dalan again in the new version. Open sessions close; they go on when you open them.",
    autoUpdate: "Automatic update", autoUpdateNote: "Dalan gets a new version by itself every hour and installs it only when the console is idle: no chat is working, no Claude session on the PC is busy, and nobody used the page or a terminal for 10 minutes.",
    updWaiting: "installs when idle; press to install now",
    reloaded: "Read anew.", restarting: "Restarting…", restartSlow: "The console did not come back. Check the Dalan service on the PC (dalan status).",
    pasteEmpty: "The clipboard is empty.",
    thinking: "Thinking…", working: "Working", ready: "Ready", offline: "Offline",
    models: "Models", modelsNote: "Only engines and models that are on appear in the model pickers. Default is always there. Kept on this PC, so every device sees the same. An open session keeps its model.",
    localModels: "Local models (Ollama)", claudeAccounts: "Back to Claude", stopFirst: "Stop the answer first (■).", engineSwitch: "On", engineOn: "{engine} on", modelsOn: "{n} of {m} on",
    allModelsOff: "Turn all off", allModelsOn: "Turn all on", customModel: "Custom model", removeModel: "Remove model", filterModels: "Filter models",
    tokenHistory: "Token history", tokenHistoryNote: "How many tokens each engine and model used each day, from this PC's Claude and Codex sessions.", openTokenHistory: "Open token history",
    histRange: "Range", range24h: "24 hours", range7d: "7 days", range30d: "30 days", range90d: "90 days", allEngines: "All",
    histEmpty: "No tokens in this range.", histSessions: "{n} sessions", histShare: "{p} of tokens", histHourly: "Tokens per hour", histDaily: "Tokens per day",
    histTotals: "Totals", kindProcessed: "Processed", kindCacheRead: "Cached input", kindInput: "Uncached input", kindCacheWrite: "Cache write", kindOutput: "Output",
    histByType: "Tokens by type", histBreakdown: "Breakdown", histDay: "Day", histShareCol: "Share", histTokens: "Tokens",
    usage: "Account usage", active: "Active", context: "Session context", ctxTokens: "{n} of {m} tokens", fiveHour: "5-hour", weekly: "Weekly",
    usageUnavailable: "Data unavailable", resetUnavailable: "Reset time unavailable",
    usedPct: "{n}% used", resetsIn: "resets in {t}", noUsage: "No usage data for this account.", pcNoLogin: "This PC is not signed in to Claude. Pick your token account in this list.", manageAccounts: "Manage accounts",
    claudeMissing: "Claude not found", healthOk: "Claude is healthy",
    askTool: "Question", askTitle: "Claude has a question", askTitleMany: "Claude has some questions", askAnswer: "Answer", askSend: "Send", askOther: "Other",
    askOtherHint: "Type your answer", askMany: "You can pick more than one.", askAnswered: "Answered", askCancelled: "Closed without an answer",
    permAsk: "Claude wants to run {tool}", allow: "Allow", deny: "Deny", allowed: "✅ Allowed", denied: "❌ Denied",
    policyDenied: "{tool} denied", rateLimit: "Usage limit ({type}): {n}%", exited: "Claude exited (code {code})",
    closedHere: "The session was closed in the console.", continued: "Session continues",
    endSession: "End session", archiveSession: "End and archive the session", sessionEnded: "Session ended.",
    endBusyAsk: "Claude is still working. Stop its answer and end the session?", endedByClaude: "Claude ended the session.",
    archivedByClaude: "Claude ended and archived the session.",
    locked: "This session is open on the PC now.", lockedWaiting: "This session is open on the PC now and waits for your answer there.",
    lockedWhy: "A session works from one place at a time, so here it is read only.",
    takeOver: "Stop it on the PC and continue here", takeOverAsk: "Stop the session running on the PC and continue here?",
    stopping: "Stopping…", tookOver: "Stopped on the PC; continuing here.",
    forkCopy: "Continue in a new copy", forked: "🍴 A new copy of this session; the original on the PC is untouched.",
    stillUploading: "An attachment is still uploading.", photo: "Photo", uploadSlow: "The upload took too long. Try again.", uploadFailed: "The upload failed. Check the connection and try again.", photoOpen: "Open the photo large", close: "Close", notConnected: "The session is not connected", reconnecting: "Reconnecting; the message is sent once it is back.", textKept: "Your message was kept.", notSent: "The message was not sent; the text stayed in the box. Send it again.",
    searchSessions: "Search sessions", activeSessions: "Active sessions", waitingSessions: "Waiting for you", waitingAnswer: "waiting for your answer",
    pr_new: "checking", pr_pending: "CI running", pr_success: "CI passed", pr_failure: "CI failed", pr_open: "no CI", pr_merged: "merged", pr_closed: "closed", prFailed: "Failed checks", fromConsole: "From the console", otherSessions: "Other sessions", noSessions: "No session found.", consoleSessions: "Console sessions", srcConsole: "Console", srcOthers: "Others", tokensN: "{n} tokens", secShort: "s", histSource: "App", allSources: "All", histByApp: "By app",
    active_console: "open in the console", active_pc: "working on the PC", active_recent: "active just now", lastActivity: "Last activity", localAcct: "Local", aiProvider: "AI service", aiModel: "Model", aiAccount: "Account", projectOf: "Project", archiveFirst: "Only archived sessions can be deleted.",
    select: "Select", newVersion: "A new version of the console is ready.", reloadNow: "Reload", selectAll: "Select all", selectedN: "{n} selected", deleteManyAsk: "Delete {n} sessions for good?", deletedMany: "{n} sessions deleted.",
    archivedMany: "{n} sessions archived.", unarchivedMany: "{n} sessions unarchived.", bulkFailed: "{n} sessions not done: {why}",
    archive: "Archive", unarchive: "Unarchive", archived: "Archived", archivedDone: "Archived.", unarchivedDone: "Unarchived.",
    outsideFolders: "outside the allowed folders", deleteAsk: "Delete the session “{title}” for good?", deleted: "Session deleted.",
    showOutside: "Show sessions outside the allowed folders (view only)", archivedSessions: "Archived sessions", outOfAccess: "Out of access (view only)",
    groupAi: "AI", groupApp: "App", groupLook: "Appearance", themeSystem: "System", back: "Back", accountMenu: "Manage this account",
    addDevice: "Add a device", addDeviceNote: "A QR for your other phone or computer",
    signOut: "Sign out", signOutAsk: "Sign out of the console? This device's settings, drafts and app cache are removed, and next time you sign in with your passkey again. Accounts, sessions and the memory stay on the PC.",
    rulesN: "{n} rules",
    general: "General", uiLanguage: "Language", themeLight: "Light", themeDark: "Dark", generalNote: "Kept on this device.", tabLabels: "Names under the bottom menu icons", tabLabelsNote: "Off: the bottom menu shows icons only (the name is in the tooltip).",
    devices: "Devices", groupWorkspace: "Workspace", groupNav: "Navigation & history", groupContext: "Context & continuity", updates: "Updates", projectSettings: "Project settings", devicesNote: "The devices that can open this console.", devPhone: "A phone or computer with a camera", devPhoneNote: "Add a device shows a QR that works once, for 5 minutes. Scan it with the new device and make its passkey there.", devComputer: "Another computer", devComputerNote: "Run this on the new computer. It prints a six-digit code: type it in Add a device.", devHere: "On this console's computer", devHereNote: "Prints a one-time link and its QR. Once you have a passkey it asks for the sudo password.", appearanceNote: "The theme of this device.", languageNote: "The language of menus and buttons; chats and code keep their own words.",
    accent: "Accent", accentCustom: "Custom colour", accent_purple: "Purple", "accent_persian-blue": "Persian Blue", accent_blue: "Blue", "accent_persian-green": "Persian Green", accent_green: "Green", accent_saffron: "Saffron", accent_orange: "Orange", accent_red: "Red", accent_rose: "Rose", accent_copper: "Copper", accent_slate: "Slate",
    showOutsideNote: "Shown faded in the session list, in their own section below the others.",
    shell: "Shell", newTerminal: "New terminal", closeTerminal: "Close this terminal", terminalTabs: "Terminals", paste: "Paste", photo: "Photo or file (its path is typed)",
    shellOff: "The shell is off: turn it on in ⚙︎ Settings › App.",
    shellSwitch: "Shell", shellSwitchNote: "The 🐚 Shell tab is a real terminal on this computer. Opening it needs a fresh login, and it never runs as root.",
    shellReauth: "Opening the shell needs a fresh login.", logInAgain: "Log in again",
    chat: "Chat", chatNote: "In an open session, only that session from its next message; else the default for new sessions.",
    engine: "Engine", model: "Model", effort: "Effort", permissions: "Permissions",
    mode_default: "Ask every time", mode_auto: "Auto", mode_acceptEdits: "Edit files without asking",
    mode_plan: "Plan only", mode_bypassPermissions: "Full access",
    bypassAsk: "With full access Claude runs every command without asking (only deny rules stay). Continue?",
    accounts: "AI accounts", defaultAccount: "Default account",
    accountsNote: "New sessions start on the default account; open sessions keep their own. To change one session, use the button beside its state (Ready).",
    // CON-119..CON-125: the chat's model, threads
    defaultModel: "Default model", chatModel: "This session's model", newModel: "The new session's model", modelPopNote: "This session only; from its next message.",
    modelSet: "This session's model: {name}", modelNext: "From the next message it goes on with {name}.",
    chatOptions: "Conversation options", ctxWindow: "Context window", ctxCaption: "This conversation", ctxUsed: "of context used", ctxUsedPct: "{n}% used", ctxCurrent: "Current context", ctxCapacity: "Capacity", ctxLeft: "Remaining", ctxUnknown: "Known after the first answer.",
    threads: "Threads", threadRefs: "Threads of this message", mainBadge: "Main session", mainOf: "The main session of {name}", makeMain: "Make it the main session", notMain: "This is not the main session of {name}, so it hands no work to threads.", madeMain: "This is now the main session of {name}.", tasks: "Tasks", taskStop: "Stop", taskContinue: "Continue", taskCancel: "Cancel the task", taskPriority: "Priority: {p}", prio_high: "High", prio_normal: "Normal", prio_low: "Low", waitsFor: "Waits for “{name}”", showMore: "{n} more", showLess: "Show less", tasksMore: "and {n} more", threadsChip: "{n} threads", taskDone_stop: "“{name}” stopped.", taskDone_continue: "“{name}” goes on.", taskDone_cancel: "The task of “{name}” is cancelled.", taskDone_priority: "The priority of “{name}” changed.", openThread: "Open thread", threadsWorking: "{n} working", mainSession: "Main session", closeThread: "Close the thread", pin: "Pin", unpin: "Unpin", pinnedDone: "Session pinned.", unpinnedDone: "Session unpinned.", pinnedSessions: "Pinned", sourceFilter: "App", allApps: "All apps", you: "You", cancelReply: "Remove the reply", projects: "Projects", navigation: "Navigation", searchProjects: "Search projects", activeThreads: "{n} active threads", oneActiveThread: "1 active thread", projectIdle: "No active thread", newProject: "New project", noProjects: "No project yet.", threadPane: "Thread beside the main session", threadStarting: "The thread has not started yet; wait a moment.", hideList: "Hide the list column", showList: "Show the list column", resizeList: "Resize the list column", hideThreads: "Hide the threads column", resizeThreads: "Resize the threads column",
    grp_running: "Running", grp_waiting: "Waiting on you", grp_queued: "Queued", grp_blocked: "Blocked", grp_stopped: "Stopped", grp_resolved: "Resolved", grp_cancelled: "Cancelled", answerResumes: "Your answer will resume this thread", blockedBy: "Blocked by", resultsReturn: "Results return to the parent", steps: "Steps", stepsOf: "{done} of {total} steps", pct: "{n}%",
    thread_starting: "Starting", thread_working: "Working", thread_waiting: "Waiting for a permission", thread_question: "Has a question", thread_done: "Done", thread_failed: "Failed", thread_stopped: "Stopped", thread_queued: "Queued", thread_blocked: "Blocked", thread_cancelled: "Cancelled",
    threadsNote: "The defaults of new threads, kept on this PC. A thread changes its own model at the top of its page.",
    threadsOn: "Threads on", threadsOnNote: "The main session only talks and coordinates, and hands the real work to threads.",
    sessionAccount: "This session's account", acctSwitched: "This session goes on with {name}.", acctAfter: "After this answer it goes on with {name}.", limited: "Usage limit reached", limitedUntil: "Usage limit reached · resets {t}", acctResend: "The console did not answer; sending again.", acctNoAnswer: "The console did not answer: this session is still on its account, not {name}.",
    acctNew: "The new session starts with {name}.", acctPopNote: "Only this session stops and goes on with the new account; the conversation stays.",
    acctPopNew: "The new session starts with this account.", defaultPopNote: "Only new sessions start with this. Open sessions keep what they have.", defaultSet: "New sessions start with {name}.",
    localModel: "local model", localNote: "On this PC, no usage limit",
    thisPc: "This PC", thisPcNote: "the AI's own sign-in on this PC",
    defaultSet: "Default account: {name}", addAccount: "Add account", accountName: "Name (id)", accountLabel: "Display name", accountNote: "Note", token: "Token",
    tokenNote: "Make it with claude setup-token; it is kept on this PC only.", accountAdded: "Account added.",
    removeAccountAsk: "Remove the account {name}?",
    codexAccounts: "Codex accounts", codexAccountsNote: "New Codex chats start on the default account; open chats keep their own. To change one chat, use the button beside its state. Codex sessions and history are shared by every account.",
    codexAccount: "This chat's Codex account", codexPopNote: "Only this chat, from the next message on this account.",
    codexSet: "Codex account: {name}", codexPcNote: "Codex's own sign-in on this PC (codex login)", codexNoSignIn: "not signed in",
    addCodexAccount: "Add Codex account", codexWay: "Sign in with", codexWayChatgpt: "ChatGPT", codexWayKey: "API key",
    codexKey: "API key", codexKeyNote: "Given only to Codex itself; it stays on this PC.",
    codexLoginSteps: "1. Open the sign-in page and sign in to your ChatGPT account. 2. Enter this code there (within 15 minutes):",
    codexOpenSignIn: "Open the sign-in page", codexLoginWait: "After you sign in, the account is added here by itself.",
    codexLoginFailed: "Codex sign-in failed. {why}", removeCodexAsk: "Remove the Codex account {name}? (Codex sessions stay)",
    folders: "Projects", foldersNote: "A project is a name and its folders (repos). A new session starts in a project, in its first folder, and file tools outside that project's folders are refused without asking.",
    addFolder: "Add a folder to this project", folderAdded: "Folder added.", projectName: "New project name", firstFolder: "First folder",
    projectIcon: "Project icon", projectColor: "Project colour", projectIconOf: "Icon and colour of “{name}”",
    color_green: "Green", color_blue: "Blue", color_violet: "Violet", color_amber: "Orange", color_red: "Red", color_pink: "Pink", color_teal: "Teal", color_gray: "Grey",
    addProject: "Make project", projectAdded: "Project made.", removeProjectAsk: "Remove the project “{name}”? (its folders and sessions are kept)",
    log: "Activity log",
    now: "now", justNow: "just now", minAgo: "{n} min ago", hourAgo: "{n} h ago", dayAgo: "{n} d ago",
    leftD: "{d}d {h}h", leftH: "{h}h {m}m", leftM: "{m}m",
    // CON-99..CON-103: saving tokens
    compacting: "Compacting the chat…", compacted: "Chat compacted:", compactTokens: "tokens", compactFailed: "The chat could not be compacted.",
    how_manual: "manual", how_auto: "auto", why_idle: "auto: idle", why_limit: "auto: near the usage limit", why_switch: "auto: before the account switch", why_carry: "auto: after the move",
    carriedTo: "From here it went on with {name} (as text).",
    renamed: "The chat was renamed.",
    carried: "Moved to {name}: the chat went as text ({n} characters, no tool output).",
    saving: "Token saving", savingNote: "While Claude's cache is warm, compacting a chat is cheap. The cache lives one hour; after that the whole chat is read again at full price.",
    compactAuto: "Automatic compact", compactAutoNote: "Compacts a big idle chat by itself: after some idle time, when the account is near its limit, and before an account switch.",
    compactMin: "Smallest chat (thousand tokens)", compactIdle: "After this idle time (minutes)", compactBefore: "Before an account switch", compactBeforeNote: "Compacts the chat on the old account, then switches.",
    switchCarry: "Account switch", carry_auto: "Auto: as text when the account is full", carry_resume: "Always go on in the same session", carry_text: "Always as text (no tool output)",
    switchCarryNote: "\"As text\" starts a new session on the new account with only the messages and replies; both show as one thread.",
    plugins: "Plugins", pluginsNote: "These plugins cut token use. Each one installs with its own installer from GitHub; nothing installs without a tap.",
    pluginsMissing: "{n} missing", installed: "Installed", notInstalled: "Not installed", install: "Install", installing: "Installing…", installDone: "{name} is installed.", installFailed: "{name} could not be installed.",
    unixOnly: "Linux and macOS only", github: "GitHub",
    why_denied: "No permission to write in {what}.", why_denied_any: "No permission to write in a folder it needs.",
    why_network_any: "Could not reach the internet; try again later.",
    why_timeout_any: "It took too long and was stopped.", why_missing: "{what} is not on this PC.", why_missing_any: "A program it needs is not on this PC.",
    why_failed: "The details are in the agent's log (journalctl --user -u dalan).",
    plugin_codebase_memory: "Builds a map of the project's code, so Claude asks where code is instead of reading files. After each turn that changes files, the console indexes the project again (turn it off on the project's card).",
    plugin_rtk: "Makes terminal output short, keeping everything that matters.", plugin_caveman: "Makes Claude's answers short; its lean-build skill stops it from building extra things.",
    badNumber: "Write a number from {min} to {max}.", pluginsOn: "Plugins · {n} of {m} on", group_design: "Design", group_code: "Code", toolDone: "{name} is on in {project}.", toolOffDone: "{name} is off in {project}.", toolFailed: "{name} could not be changed in {project}.",
  },
};

const L = {
  lang: (() => { try { return localStorage.getItem("dalan.lang") === "en" ? "en" : "fa"; } catch { return "fa"; } })(),
  /** A text in the current language; {name} parts are filled from vars. */
  t(key, vars) {
    const s = TEXTS[L.lang][key] ?? TEXTS.fa[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
  },
  apply() {
    const root = document.documentElement;
    root.lang = L.lang; root.dir = L.lang === "fa" ? "rtl" : "ltr";
    let theme = null; try { theme = localStorage.getItem("dalan.theme"); } catch {}
    if (theme === "light" || theme === "dark") root.dataset.theme = theme;
    L.applyAccent();
  },
  /* CON-160: the accent colours of the approved design; Purple is the start value, or any colour of the owner's own */
  ACCENTS: [["purple", "#7947C7"], ["persian-blue", "#2838B8"], ["blue", "#147DC2"], ["persian-green", "#009B8B"], ["green", "#56812B"],
    ["saffron", "#D09A19"], ["orange", "#D06826"], ["red", "#CF414B"], ["rose", "#BA3E80"], ["copper", "#98704C"], ["slate", "#64748B"]],
  /** The kept accent: an id of ACCENTS, or "#rrggbb" for a custom one. */
  accent() { let v = null; try { v = localStorage.getItem("dalan.accent"); } catch {} return /^#[0-9a-f]{6}$/i.test(v || "") || L.ACCENTS.some(([id]) => id === v) ? v : "purple"; },
  setAccent(v) { try { if (v === "purple") localStorage.removeItem("dalan.accent"); else localStorage.setItem("dalan.accent", v); } catch {} L.applyAccent(); },
  /** The accent's light and dark shades: the base mixed toward black or white until it reads (5:1) on the raised surface. */
  applyAccent() {
    const v = L.accent(), base = v.startsWith("#") ? v : L.ACCENTS.find(([id]) => id === v)[1];
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (hex) => { const c = rgb(hex).map((x) => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
    const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const blend = (a, b, k) => "#" + rgb(a).map((x, i) => Math.round(x * k + rgb(b)[i] * (1 - k)).toString(16).padStart(2, "0")).join("");
    const shade = (dark) => { for (let s = 0; s <= 100; s++) { const c = blend(base, dark ? "#ffffff" : "#000000", 1 - s / 100); if (contrast(c, dark ? "#292737" : "#e5e3ee") >= 5) return c; } return dark ? "#ffffff" : "#000000"; };
    const ink = (c) => contrast("#15111f", c) >= 4.5 ? "#15111f" : contrast("#ffffff", c) >= 4.5 ? "#ffffff" : "#000000";
    const st = document.documentElement.style, d = shade(true), l = shade(false);
    st.setProperty("--accent-d", d); st.setProperty("--accent-l", l); st.setProperty("--on-accent-d", ink(d)); st.setProperty("--on-accent-l", ink(l));
    document.documentElement.dataset.accent = v.startsWith("#") ? "custom" : v;
  },
  setLang(lang) { L.lang = lang === "en" ? "en" : "fa"; try { localStorage.setItem("dalan.lang", L.lang); } catch {} L.apply(); },
  /** "light" or "dark": the one kept, else the system's. */
  theme() {
    const root = document.documentElement;
    return root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  },
  /** CON-79: the pick, "light", "dark" or "system" (follows the device; the start value). */
  themePick() { const v = document.documentElement.dataset.theme; return v === "light" || v === "dark" ? v : "system"; },
  setTheme(theme) {
    const root = document.documentElement;
    if (theme === "light" || theme === "dark") root.dataset.theme = theme; else delete root.dataset.theme;
    try { if (root.dataset.theme) localStorage.setItem("dalan.theme", root.dataset.theme); else localStorage.removeItem("dalan.theme"); } catch {}
  },
  /** The static texts of index.html: data-t (text), data-t-ph (placeholder), data-t-title (tooltip and label). */
  paint(root = document) {
    document.title = L.t("appName");
    root.querySelectorAll("[data-t]").forEach((el) => { el.textContent = L.t(el.dataset.t); });
    root.querySelectorAll("[data-t-ph]").forEach((el) => { el.placeholder = L.t(el.dataset.tPh); });
    root.querySelectorAll("[data-t-label]").forEach((el) => { el.setAttribute("aria-label", L.t(el.dataset.tLabel)); });
    root.querySelectorAll("[data-t-title]").forEach((el) => { el.title = L.t(el.dataset.tTitle); el.setAttribute("aria-label", el.title); });
  },
  num(n) { return new Intl.NumberFormat(L.lang === "fa" ? "fa-IR" : "en-GB").format(n); },
  /** How long ago a Unix time (seconds) was. */
  ago(ts) {
    const s = Date.now() / 1000 - ts;
    if (s < 60) return L.t("justNow");
    if (s < 3600) return L.t("minAgo", { n: L.num(Math.round(s / 60)) });
    if (s < 86400) return L.t("hourAgo", { n: L.num(Math.round(s / 3600)) });
    return L.t("dayAgo", { n: L.num(Math.round(s / 86400)) });
  },
  /** How long until an ISO time. */
  left(at) {
    if (!at) return "—";
    const s = (new Date(at) - Date.now()) / 1000; if (!(s > 0)) return L.t("now");
    const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? L.t("leftD", { d: L.num(d), h: L.num(hh) }) : hh ? L.t("leftH", { h: L.num(hh), m: L.num(m) }) : L.t("leftM", { m: L.num(m) });
  },
};
const t = L.t;
L.apply();
