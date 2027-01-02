using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>A project of ⚙︎ Settings: a name and its folders (resolved). A session starts in the first folder and its
/// file tools reach only these folders. Icon and Color (CON-72): "" = the page's default (folder, colour by name).
/// Pinned and Archived (CON-165): only how the Projects list shows it; an archived project keeps its folders and chats.
/// CON-168: Goal and Instructions go to every session and thread of the project with the memory (<see cref="Memory.Prompt"/>);
/// A project has no model of its own (CON-121, CON-168): the owner picks it in the chat. AutoResume (CON-225) lets the main session resume its own work and its threads that a usage limit paused once the limit resets.</summary>
sealed record Project(string Name, List<string> Folders, string Icon = "", string Color = "", bool Pinned = false, bool Archived = false,
    string Goal = "", string Instructions = "", bool AutoResume = true)
{
    /// <summary>The icons and colours a project may have; the page draws them (web/ui.js PROJECT_ICONS, PROJECT_COLORS).</summary>
    public static readonly string[] Icons = ["folder", "code", "terminal", "monitor", "globe", "bot", "database", "cloud", "box", "cart",
        "chart", "book", "cap", "rocket", "star", "heart", "bolt", "leaf", "phone", "game"];
    public static readonly string[] Colors = ["green", "blue", "violet", "amber", "red", "pink", "teal", "gray"];
    public const int GoalMax = 8000, InstructionsMax = 16000;

    /// <summary>A project from its saved JSON, its folders already checked.</summary>
    public static Project From(JsonObject p, string name, List<string> folders) => new(name, folders, p.Str("icon"), p.Str("color"),
        p.Bool("pinned"), p.Bool("archived"), p.Str("goal"), p.Str("instructions"),
        p["auto_resume"] is not JsonValue v || !v.TryGetValue(out bool on) || on);

    public JsonObject Json()
    {
        var j = new JsonObject { ["name"] = Name, ["folders"] = J.Arr(Folders), ["icon"] = Icon, ["color"] = Color };
        if (Pinned) j["pinned"] = true;
        if (Archived) j["archived"] = true;
        if (Goal.Length > 0) j["goal"] = Goal;
        if (Instructions.Length > 0) j["instructions"] = Instructions;
        if (!AutoResume) j["auto_resume"] = false;
        return j;
    }
}

/// <summary>The settings (the "config" part of the store, over the defaults) and the folder policy.</summary>
sealed class Cfg(JsonObject raw)
{
    public const int DefaultPort = 8792;  // not 8791 or 8790, so it runs beside an older console on the same PC

    static JsonObject Defaults() => J.Merge(J.Merge(J.Merge(RouteSettings.Defaults(), GatewaySettings.Defaults()), OwnerTasks.Defaults()), new JsonObject
    {
        ["enabled"] = false,               // off: every request gets 503 until `dalan console enable`
        ["bind"] = "127.0.0.1",            // loopback only: the Dalan agent is the only way in
        ["port"] = DefaultPort,
        ["public_url"] = "",               // the Dalan address (https://…)
        ["app_name"] = "",                 // the installed app's name; "" = Console
        ["owner"] = "",                    // when set, the gateway's user header must equal it
        ["auth"] = new JsonObject { ["provider"] = "proxy", ["header"] = "X-Console-Auth", ["user_header"] = "X-Console-User", ["auth_time_header"] = "X-Console-Auth-Time" },
        ["cookie_ttl"] = 12 * 3600,
        ["open_ttl"] = 60,                 // CON-471: seconds a link of `console open` works
        ["projects"] = new JsonArray(),
        ["claude"] = "claude",
        ["codex"] = "codex",
        ["claude_installer"] = Installers.ClaudeUrl,  // CON-282: the official installer the Install button runs
        ["codex_installer"] = Installers.CodexUrl,
        ["default_account"] = Accounts.PC,
        ["default_codex_account"] = Accounts.PC,  // CON-64: the Codex account of new Codex chats
        ["shell_enabled"] = true,          // CON-19: the 🐚 Shell; ⚙︎ Settings or `dalan console shell off` turns it off
        ["shell_reauth"] = 600,            // seconds: a new shell needs a login newer than this
        ["shell_idle"] = 900,              // seconds: all shells close when no page has watched any shell this long (CON-71)
        ["shell"] = DefaultShell(),        // CON-84: Windows: PowerShell
        ["folder_list_max"] = 500,         // CON-490: the most folders one level of the New project picker shows
        ["upload_mb"] = 20,
        ["image_mb"] = 5,                  // CON-54: a photo up to this goes to Claude inside the message, kept only in memory
        ["upload_chunk_kb"] = 256,         // CON-304: an upload goes up in pieces of this size
        ["upload_tries"] = 5,              // CON-304: only in the Terminal tab: a failed piece is tried this many times in a row
        ["upload_backoff"] = 1,            // CON-304: seconds before the first new try, doubled each time
        ["upload_backoff_max"] = 30,       // CON-304: the longest pause between two tries
        ["upload_wait"] = 90,              // CON-304: seconds a piece may go with no byte moving
        ["upload_keep"] = 600,             // CON-304: seconds an unfinished upload is kept in memory
        ["attach_mb"] = 50,                // CON-383: the biggest file an agent may attach
        ["attach_max"] = 10,               // CON-382: files in one answer
        ["attach_retries"] = 2,            // CON-430: how often a thread may fix a refused file before its task fails
        ["attach_dirs"] = new JsonArray(), // CON-383: more folders an agent may attach from (the project folders are always allowed)
        ["upload_max_files"] = 10,         // CON-384: files in one message from the page
        ["upload_deny_ext"] = J.Arr(["exe", "dll", "msi", "scr", "com", "apk", "dmg", "sys", "vbs"]),  // CON-384
        ["files_keep_days"] = 0,           // CON-381: files older than this go (0 = forever)
        ["files_total_mb"] = 5000,         // CON-381: the store's cap; the oldest go first
        ["upload_read_timeout"] = 30,      // CON-306: seconds the console waits for more bytes of an upload before it drops the line
        ["account_order"] = new JsonObject { ["claude"] = new JsonArray(), ["codex"] = new JsonArray(), ["local"] = new JsonArray() },  // CON-303, CON-310
        ["deny_rules"] = J.Arr(["Read(~/.ssh/**)", "Edit(~/.ssh/**)", "Read(~/.gnupg/**)", "Edit(~/.gnupg/**)",
                                "Read(~/.claude/.credentials.json)", "Edit(~/.claude/settings.json)"]),  // + the console folder (DenyRules)
        ["claude_models"] = new JsonArray(),
        ["codex_models"] = J.Arr(["gpt-5.6-sol", "gpt-5.6-astra", "gpt-5.6-luna"]),
        ["models_refresh_hours"] = 24,     // CON-552: an account's model list is read again after this; 0 = only by the button
        ["models_refresh_retry"] = 3600,   // CON-552: seconds before a list that could not be read is tried again
        ["models_refresh_check"] = 60,     // CON-552: seconds between two looks at which lists are due
        ["models_refresh_timeout"] = 30,   // CON-554: seconds one account's program has to give its list
        ["models_refresh_fresh"] = 600,    // CON-554: Codex's list counts when its server confirmed it in the last seconds
        ["models_refresh_pages"] = 20,     // CON-554: the most pages of Codex's list
        ["models_missing_reads"] = 2,      // CON-554: good answers in a row without a Claude model before it goes
        ["models_off"] = new JsonObject { ["claude"] = new JsonArray(), ["codex"] = new JsonArray() },  // CON-74: hidden from the pickers
        ["engines_off"] = new JsonArray(), // CON-74: claude, codex, ollama
        ["free_models"] = J.Arr(["*instant*"]),  // CON-351: never wait for a usage limit (* matches any text): the GPT Instant family
        ["codex_sandbox"] = "workspace-write",
        ["network_probe"] = "https://www.gstatic.com/generate_204",
        // CON-437: the programs' own API addresses; each must answer through the route and not refuse it (403, 451)
        ["network_probe_ai"] = NetworkCheck.Defaults,
        ["network_interval"] = 10, ["network_timeout"] = 5, ["network_failures"] = 3, ["network_retry"] = "2,5,10,30,60",
        ["network_download_mb"] = 128, ["network_install_timeout"] = 120, ["network_stall_timeout"] = 30, ["network_confirm"] = 120,
        ["network_reality_host"] = "www.microsoft.com", ["network_reality_port"] = 443,
        ["network_profiles"] = 0,          // CON-424: unlimited unless explicitly capped
        ["network_direct"] = "dalanet.ir,dalans.ir",  // CON-345: hosts (and subdomains) that never use the route
        ["network_extra_kb"] = 16, ["network_extra_decodes"] = 2,  // CON-432: an XHTTP link's `extra`: its size; the URL decodes after the first
        ["audit_page_lines"] = 60, ["audit_refresh"] = 2, ["audit_window"] = 300,  // CON-483: page, seconds, visible history
        ["network_log_kb"] = 512, ["network_log_files"] = 3,  // CON-363: the network report turns over at this size, this many files
        ["network_log_lines"] = 200,       // CON-363: the last lines the network page shows
        ["network_ping_timeout"] = 3, ["network_ping_parallel"] = 4,  // CON-369: seconds per ping, pings at a time
        ["network_ping_good"] = 300, ["network_ping_slow"] = 800,     // CON-369: under good ms is good, under slow ms is fair
        ["network_stop_timeout"] = 15,     // CON-370: seconds to wait for the old sing-box or Xray to end before a new one starts
        ["usage_timeout"] = 10,            // seconds: one usage read of a Claude account, the PC login's refresh included (CON-320)
        ["sign_in_ttl"] = 60,              // seconds: whether this PC's own Claude or Codex is signed in is asked again after this (CON-452)
        ["codex_usage_timeout"] = 15,      // seconds: one quota read of a Codex account (`codex app-server`) at most (CON-299)
        ["plan_warn_days"] = 7,            // CON-449: days before a plan's end from which its account card warns; 0 = off
        ["plan_page_claude"] = "https://claude.ai/settings/billing",        // CON-451: the provider's page that shows the plan; "" = no button
        ["plan_page_codex"] = "https://chatgpt.com/#settings/Billing",
        ["usage_page_claude"] = "https://claude.ai/settings/usage",         // CON-464: Claude's own usage page; "" = no button
        ["codex_reset_notice"] = 24,       // CON-462: hours before a free Codex reset expires from which the console says so; 0 = off
        ["codex_reset_check"] = 900,       // CON-462: seconds between two quota reads for that notice
        ["codex_usage_ttl"] = 60,          // seconds: a Codex account's quota is read again after this (CON-299)
        ["ollama"] = "",
        ["switch_wait"] = 5,               // CON-95: seconds the page waits for the console to confirm an account switch
        ["send_wait"] = 2,                 // CON-113: seconds the page waits for the console to take a message before it sends it again
        ["send_retry_max"] = 5,            // CON-61: seconds between retries on a long outage, at most
        ["speech_wait"] = 10,              // CON-548, CON-556: seconds the page waits for a sign of life of the microphone or the speech files
        ["sends_kept"] = 500,              // CON-113: the last message ids kept, so one that is sent again is taken once
        ["history_messages"] = 20,         // CON-600: messages of the owner and the assistant in one page of a chat
        ["history_items"] = 200,           // CON-600: messages, tool steps, results and notices in one page at most
        ["history_read_mb"] = 16,          // CON-602: megabytes of a transcript read for one page at most
        ["time_gap"] = 10,                 // CON-114: minutes between two messages that bring a new day-and-hour line
        ["memory_chars"] = 8000,           // CON-33: the most characters the memory holds, all rules together
        ["auto_update"] = true,            // CON-67: check for an update by itself and install it when the console is idle
        ["auto_update_check"] = 3600,      // CON-67: seconds between two checks
        ["auto_update_quiet"] = 600,       // CON-67: seconds without use before the agent may restart into a new version
        ["port_wait"] = 15,                // CON-469: seconds a console that `dalan` runs waits for a port still in use
        ["stop_wait"] = 8,                 // CON-468: seconds its chats have to close after `dalan` is gone
        ["pr_watch"] = true,               // CON-92: watch the GitHub pull requests a session prints
        ["pr_watch_interval"] = 60,        // CON-92: seconds between two checks
        ["pr_watch_hours"] = 24,           // CON-92: a pull request is watched this long at most
        ["pr_watch_keep"] = 600,           // CON-93: seconds a merged or closed badge stays
        ["pr_watch_max"] = 5,              // CON-92: pull requests watched per session (the oldest goes)
        ["gh"] = "gh",                     // CON-92: GitHub's CLI
        ["compact_auto"] = true,           // CON-100: the console compacts big idle chats while the prompt cache is warm
        ["compact_min_tokens"] = 40000,    // CON-100: a smaller chat is never compacted by the console
        ["compact_idle"] = 1500,           // CON-100: seconds without use before an idle compact (the console closes unwatched chats at 1800)
        ["compact_cache"] = 3600,          // CON-100: seconds the prompt cache lives (measured: 1 hour on a subscription)
        ["compact_before_switch"] = true,  // CON-100: compact on the old account before a manual switch
        ["switch_carry"] = "auto",         // CON-101: auto (as text only when the old account is full), resume, text
        ["carry_max_chars"] = 120000,      // CON-101: the most characters a chat carries as text (its end)
        ["plugins"] = Plugins.Defaults(),  // CON-102: the plugins Settings suggest, and their own installers
        ["project_tools"] = Plugins.ProjectDefaults(),  // CON-103: the buttons of a project
        ["install_timeout"] = 600,         // CON-102: seconds an installer may run
        ["reindex"] = true,                // CON-115: codebase-memory indexes a project again after a turn that changed files
        ["reindex_delay"] = 30,            // CON-115: seconds after the last such turn
        ["reindex_off"] = new JsonArray(), // CON-115: projects that turned it off
        ["reindex_auto_off"] = new JsonArray(), // CON-269: projects whose codebase-memory indexes only from its Reindex button
        ["custom_plugins"] = new JsonArray(), // CON-185: the owner's own plugins (remote MCP, local MCP, Claude plugin)
        ["custom_on"] = new JsonObject(),     // CON-185: project → the custom plugins on in its first folder
        ["threads"] = true,                // CON-232: threads run at the same time (off: one after another)
        ["resume_tick"] = 60,              // CON-228: seconds between two looks at what a usage limit paused
        ["resume_delay"] = 60,             // CON-226: seconds after the last window resets before work goes on
        ["resume_backoff"] = 60,           // CON-226: first wait after a try that did not work (doubles, at most 15 minutes)
        ["resume_tries"] = 5,              // CON-228: tries before the paused work waits for the owner
        ["thread_wait_max"] = 3600,       // CON-479: seconds a thread waits for work outside before its main session hears it and its paths are free
        ["thread_wait_check"] = 600,       // CON-485: seconds between two looks at a wait the console cannot see, 0 disables them
        ["thread_idle"] = 900,             // CON-335: seconds without worker output before one warning, 0 disables it
        ["thread_max"] = 3,                // CON-143: threads that may work at once; a queued task waits for a place
        ["thread_engine"] = "claude",      // CON-121: the engine of a new thread whose hand names no model (CON-375)
        ["thread_mode"] = "acceptEdits",
        ["thread_limit_warn"] = 90,        // CON-378: percent of a window at which the main session hears of a thread's account; 0 = off
        ["main_engine"] = "claude",        // CON-142: the setup of a new main session, kept here (never only in a browser)
        ["main_mode"] = "auto",
        ["main_model_claude"] = "default", // CON-142: only a local model ("ollama:…") picked as the default in the account menu
        ["main_model_cloud"] = "default",  // the Claude model to go back to when the default is a local model
    });

    /// <summary>CON-142, CON-121: the settings of a default model or effort that are gone; the store drops them.</summary>
    public static readonly string[] Gone = ["thread_model", "thread_effort", "main_model_codex", "main_effort_claude", "main_effort_codex"];

    /// <summary>CON-142: the main session's defaults, as the page names them ("model.claude"), and whether any was saved here.</summary>
    public static readonly string[] MainKeys = ["engine", "mode", "model.claude", "model.cloud"];
    public static string MainKey(string k) => "main_" + k.Replace('.', '_');
    public JsonObject MainDefaults() => new(MainKeys.Select(k => KeyValuePair.Create(k, (JsonNode?)(Raw.Str(MainKey(k), "default") is var v
        && k == "model.claude" && !v.StartsWith(Accounts.Local, StringComparison.Ordinal) ? "default" : v))));
    public static bool MainSaved() => MainKeys.Any(k => Store.Doc.O("config").ContainsKey(MainKey(k)));

    public static readonly HashSet<string> Keys = Defaults().Select(kv => kv.Key).ToHashSet();

    public readonly JsonObject Raw = raw;

    public static Cfg Load()
    {
        var d = Defaults();
        var mine = Store.Doc.O("config");
        foreach (var (k, v) in mine) if (d.ContainsKey(k)) d[k] = v?.DeepClone();
        d["auth"] = J.Merge(Defaults().O("auth"), mine.O("auth"));
        // CON-471: with no provider chosen and no gateway's secret, the console is for this computer only.
        if (mine.O("auth").Str("provider").Length == 0 && Store.Secret("gateway", create: false).Length == 0)
            d["auth"]!["provider"] = LocalLogin.Provider;
        Accounts.Free = d.Strings("free_models");  // CON-351
        return new Cfg(d);
    }

    /// <summary>Change saved settings (only known keys are kept).</summary>
    public static void Set(Action<JsonObject> change) => Store.Update(d =>
    {
        var c = d.O("config");
        change(c);
        foreach (var k in c.Select(kv => kv.Key).Where(k => !Keys.Contains(k)).ToList()) c.Remove(k);
    });

    public bool Enabled => Raw.Bool("enabled");
    public string Bind => Raw.Str("bind", "127.0.0.1");
    public int Port => (int)Raw.Long("port", DefaultPort);
    public string PublicUrl => Raw.Str("public_url").Trim();
    public string AppName => Raw.Str("app_name").Trim() is { Length: > 0 } n ? n[..Math.Min(40, n.Length)] : "Console";
    public string Owner => Raw.Str("owner");
    public JsonObject Auth => Raw.O("auth");
    public bool Local => Auth.Str("provider") == LocalLogin.Provider;
    public long OpenTtl => Math.Clamp(Raw.Long("open_ttl", 60), 10, 600);
    public long CookieTtl => Raw.Long("cookie_ttl", 43200);
    public string Claude => Proc.Claude(this) ?? Raw.Str("claude", "claude");  // CON-198
    public string Codex => Proc.Codex(this) ?? Raw.Str("codex", "codex");  // CON-81
    public bool ShellEnabled => Raw.Bool("shell_enabled", true);
    public long ShellReauth => Raw.Long("shell_reauth", 600);
    public long ShellIdle => Raw.Long("shell_idle", 900);
    public string Shell => Raw.Str("shell", DefaultShell());

    static string? defaultShell;

    static string DefaultShell() => defaultShell ??= OperatingSystem.IsWindows() ? Proc.Which("pwsh") != null ? "pwsh" : "powershell"
        : OperatingSystem.IsMacOS() ? "/bin/zsh" : "/bin/bash";
    public int FolderListMax => (int)Math.Clamp(Raw.Long("folder_list_max", 500), 1, 10000);
    public long UploadMb => Raw.Long("upload_mb", 20);
    public long ImageMb => Raw.Long("image_mb", 5);  // CON-54: a bigger photo is saved and sent as a path
    public int UploadChunkKb => (int)Math.Clamp(Raw.Long("upload_chunk_kb", 256), 16, 8192);  // CON-304
    public int UploadTries => (int)Math.Clamp(Raw.Long("upload_tries", 5), 1, 50);
    public int UploadBackoff => (int)Math.Clamp(Raw.Long("upload_backoff", 1), 1, 600);  // never 0: the tries have no end
    public int UploadBackoffMax => (int)Math.Clamp(Raw.Long("upload_backoff_max", 30), 1, 3600);
    public int UploadWait => (int)Math.Clamp(Raw.Long("upload_wait", 90), 5, 3600);
    public int UploadReadTimeout => (int)Math.Clamp(Raw.Long("upload_read_timeout", 30), 1, 3600);  // CON-306
    public long AttachMb => Math.Clamp(Raw.Long("attach_mb", 50), 1, 1024);
    public int AttachMax => (int)Math.Clamp(Raw.Long("attach_max", 10), 1, 50);
    public int AttachRetries => (int)Math.Clamp(Raw.Long("attach_retries", 2), 0, 10);
    public int UploadMaxFiles => (int)Math.Clamp(Raw.Long("upload_max_files", 10), 1, 50);
    public int FilesKeepDays => (int)Math.Clamp(Raw.Long("files_keep_days", 0), 0, 3650);
    public long FilesTotalMb => Math.Clamp(Raw.Long("files_total_mb", 5000), 100, 1_000_000);
    public List<string> AttachDirs => Raw.Strings("attach_dirs");
    public List<string> UploadDenyExt => Raw["upload_deny_ext"] is JsonArray ? Raw.Strings("upload_deny_ext") : ["exe", "dll", "msi", "scr", "com", "apk", "dmg", "sys", "vbs"];
    public int UploadKeep => (int)Math.Clamp(Raw.Long("upload_keep", 600), 30, 86400);
    /// <summary>CON-303: the owner's order of each engine's accounts (names; a missing one is ignored by the page); CON-310: and of the local models.</summary>
    public JsonObject AccountOrder()
    {
        var o = Raw["account_order"] as JsonObject;
        return new JsonObject
        {
            ["claude"] = (o?["claude"] as JsonArray)?.DeepClone() ?? new JsonArray(),
            ["codex"] = (o?["codex"] as JsonArray)?.DeepClone() ?? new JsonArray(),
            ["local"] = (o?["local"] as JsonArray)?.DeepClone() ?? new JsonArray(),  // CON-310: the local models ("ollama:…")
        };
    }
    public int SwitchWait => (int)Math.Clamp(Raw.Long("switch_wait", 5), 1, 120);
    public int SendWait => (int)Math.Clamp(Raw.Long("send_wait", 2), 2, 120);
    public int SpeechWait => (int)Math.Clamp(Raw.Long("speech_wait", 10), 2, 120);
    public int SendRetryMax => (int)Math.Clamp(Raw.Long("send_retry_max", 5), SendWait, 3600);
    public int HistoryMessages => (int)Math.Clamp(Raw.Long("history_messages", 20), 1, 1000);
    public int HistoryItems => (int)Math.Clamp(Raw.Long("history_items", 200), 10, 10000);
    public long HistoryRead => Math.Clamp(Raw.Long("history_read_mb", 16), 1, 1024) << 20;
    public int SendsKept => (int)Math.Clamp(Raw.Long("sends_kept", 500), 20, 10000);
    public int TimeGap => (int)Math.Clamp(Raw.Long("time_gap", 10), 1, 1440);
    public int MemoryChars => (int)Math.Clamp(Raw.Long("memory_chars", 8000), 0, 200000);
    public bool AutoUpdate => Raw.Bool("auto_update", true);
    public long PortWait => Math.Clamp(Raw.Long("port_wait", 15), 0, 600);
    public long StopWait => Math.Clamp(Raw.Long("stop_wait", 8), 1, 60);
    public long AutoUpdateCheck => Math.Max(300, Raw.Long("auto_update_check", 3600));
    public long AutoUpdateQuiet => Math.Max(0, Raw.Long("auto_update_quiet", 600));
    public bool PrWatch => Raw.Bool("pr_watch", true);
    public long PrWatchInterval => Math.Max(1, Raw.Long("pr_watch_interval", 60));
    public long PrWatchHours => Math.Max(1, Raw.Long("pr_watch_hours", 24));
    public long PrWatchKeep => Math.Max(0, Raw.Long("pr_watch_keep", 600));
    public int PrWatchMax => (int)Math.Clamp(Raw.Long("pr_watch_max", 5), 1, 50);
    /// <summary>gh: on PATH, else the usual install folders (the service's PATH is short, like CON-81).</summary>
    public string Gh => Proc.Which(Raw.Str("gh", "gh")) ?? new[] { "/usr/bin/gh", "/usr/local/bin/gh", "/opt/homebrew/bin/gh", Path.Combine(Paths.User, ".local/bin/gh"),
        @"C:\Program Files\GitHub CLI\gh.exe" }.FirstOrDefault(File.Exists) ?? Raw.Str("gh", "gh");
    public bool CompactAuto => Raw.Bool("compact_auto", true);
    public long CompactMinTokens => Math.Max(1000, Raw.Long("compact_min_tokens", 40000));
    public long CompactIdle => Math.Max(1, Raw.Long("compact_idle", 1500));
    public long CompactCache => Math.Max(1, Raw.Long("compact_cache", 3600));
    public bool CompactBeforeSwitch => Raw.Bool("compact_before_switch", true);
    public string SwitchCarry => Raw.Str("switch_carry", "auto") is "resume" or "text" ? Raw.Str("switch_carry") : "auto";
    public int CarryMaxChars => (int)Math.Clamp(Raw.Long("carry_max_chars", 120000), 1000, 2000000);
    public bool Reindex => Raw.Bool("reindex", true);
    public long ReindexDelay => Math.Clamp(Raw.Long("reindex_delay", 30), 0, 86400);
    public long InstallTimeout => Math.Clamp(Raw.Long("install_timeout", 600), 10, 7200);
    /// <summary>CON-232: threads run at the same time (up to `thread_max`); off, one after another. The key `threads` keeps its saved value: an old `false` now means one by one, never "no threads".</summary>
    public bool ParallelThreads => Raw.Bool("threads", true);
    public int ResumeTick => (int)Math.Clamp(Raw.Long("resume_tick", 60), 1, 3600);
    public int ResumeDelay => (int)Math.Clamp(Raw.Long("resume_delay", 60), 0, 3600);
    public int ResumeBackoff => (int)Math.Clamp(Raw.Long("resume_backoff", 60), 1, 3600);
    public int ResumeTries => (int)Math.Clamp(Raw.Long("resume_tries", 5), 1, 100);
    public long ThreadWaitMax => Math.Clamp(Raw.Long("thread_wait_max", 3600), 1, 604800);
    public long ThreadWaitCheck => Math.Clamp(Raw.Long("thread_wait_check", 600), 0, 604800);
    public int ThreadIdle => (int)Math.Clamp(Raw.Long("thread_idle", 900), 0, 86400);
    public int ThreadMax => (int)Math.Clamp(Raw.Long("thread_max", 3), ThreadMaxLow, ThreadMaxHigh);
    public const long ThreadMaxLow = 1, ThreadMaxHigh = 20;  // CON-563: the bounds of `thread_max`, also on the page
    /// <summary>CON-232: how many threads may work at once: `thread_max`, or 1 when they run one after another.</summary>
    public int ThreadSlots => ParallelThreads ? ThreadMax : 1;
    public string ThreadEngine => Raw.Str("thread_engine", "claude") is "codex" ? "codex" : "claude";
    /// <summary>CON-378: percent of a window at which a working thread's account is told to its main session (0 = off).</summary>
    public int ThreadLimitWarn => (int)Math.Clamp(Raw.Long("thread_limit_warn", 90), 0, 100);
    // CON-552, CON-554: how the model lists are read
    public int ModelsRefreshHours => (int)Math.Clamp(Raw.Long("models_refresh_hours", 24), 0, 720);
    public int ModelsRefreshRetry => (int)Math.Clamp(Raw.Long("models_refresh_retry", 3600), 1, 86400);
    public int ModelsRefreshCheck => (int)Math.Clamp(Raw.Long("models_refresh_check", 60), 1, 3600);
    public int ModelsRefreshTimeout => (int)Math.Clamp(Raw.Long("models_refresh_timeout", 30), 3, 300);
    public int ModelsRefreshFresh => (int)Math.Clamp(Raw.Long("models_refresh_fresh", 600), 300, 86400);
    public int ModelsRefreshPages => (int)Math.Clamp(Raw.Long("models_refresh_pages", 20), 1, 200);
    public int ModelsMissingReads => (int)Math.Clamp(Raw.Long("models_missing_reads", 2), 1, 30);
    /// <summary>CON-452: seconds an answer about this PC's own sign-in is kept.</summary>
    public int SignInTtl => (int)Math.Clamp(Raw.Long("sign_in_ttl", 60), 1, 3600);
    /// <summary>CON-449: days before a plan's end from which its account card warns (0 = off).</summary>
    public int PlanWarnDays => (int)Math.Clamp(Raw.Long("plan_warn_days", 7), 0, 60);
    /// <summary>CON-451: the provider's plan page an account's button opens ("" = none), as it is set.</summary>
    public string PlanPage(string engine) => Raw.Str("plan_page_" + engine) is var u && ValidPage(u) ? u : "";
    /// <summary>CON-464: Claude's own usage page an account's button opens ("" = none), as it is set.</summary>
    public string UsagePageClaude => Raw.Str("usage_page_claude") is var u && ValidPage(u) ? u : "";
    /// <summary>CON-462: hours before a free Codex reset expires from which the console shows a notice (0 = off).</summary>
    public int CodexResetNotice => (int)Math.Clamp(Raw.Long("codex_reset_notice", 24), 0, 720);
    public long CodexResetCheck => Math.Clamp(Raw.Long("codex_reset_check", 900), 60, 86400);
    /// <summary>CON-299: seconds one talk with `codex app-server` may take.</summary>
    public long CodexUsageTimeout => Math.Clamp(Raw.Long("codex_usage_timeout", 15), 3, 120);
    public static bool ValidPage(string url) => !url.Any(char.IsWhiteSpace) && Uri.TryCreate(url, UriKind.Absolute, out var u)
        && u.Scheme == Uri.UriSchemeHttps && u.Host.Length > 0 && u.UserInfo.Length == 0;
    public string MainMode => Chat.Modes.Contains(Raw.Str("main_mode")) ? Raw.Str("main_mode") : "auto";  // CON-251
    public string ThreadMode => Chat.Modes.Contains(Raw.Str("thread_mode")) ? Raw.Str("thread_mode") : "acceptEdits";
    public string CodexSandbox => Raw.Str("codex_sandbox", "workspace-write");
    public string Ollama => (Raw.Str("ollama") is { Length: > 0 } o ? o
        : Environment.GetEnvironmentVariable("OLLAMA_URL") is { Length: > 0 } e ? e : "http://127.0.0.1:11434").TrimEnd('/');

    /// <summary>The deny rules of every Claude process: the configured ones and the console's own folder.</summary>
    public List<string> DenyRules()
    {
        // Claude's rules use "/" on every system; "//" starts an absolute path.
        var sep = Path.DirectorySeparatorChar;
        var home = Paths.Home.StartsWith(Paths.User + sep) ? "~" + Paths.Home[Paths.User.Length..].Replace('\\', '/') : "/" + Paths.Home.Replace('\\', '/');
        return Raw.Strings("deny_rules").Concat([$"Read({home}/**)", $"Edit({home}/**)"]).Distinct().ToList();
    }

    // ---- projects and the folder policy ---------------------------------------------------------------------
    public List<Project> Projects()
    {
        var res = new List<Project>();
        foreach (var p in Raw.A("projects").OfType<JsonObject>())
        {
            var name = p.Str("name").Trim();
            var folders = p.Strings("folders").Select(Policy.Real).Distinct().ToList();
            if (name.Length > 0 && folders.Count > 0) res.Add(Project.From(p, name, folders));
        }
        return res;
    }

    public List<string> Roots() => Projects().SelectMany(p => p.Folders).Distinct().ToList();

    /// <summary>CON-181: the general chats' folder (made on first use, only this user can open it), its real path.</summary>
    public static string ChatsDir() => Policy.Real(Paths.Dir(Paths.Chats));

    /// <summary>CON-181: true when cwd is the general chats' folder (a chat of the Chat tab, of no project).</summary>
    public static bool IsGeneral(string? cwd) => !string.IsNullOrEmpty(cwd) && Policy.Inside(cwd, [Policy.Real(Paths.Chats)]);

    /// <summary>The folders a session may be opened in: every project folder, the general chats' folder (CON-181) and the AI Gateway's (CON-508).</summary>
    public List<string> Allowed() => [.. Roots(), Policy.Real(Paths.Chats), Policy.Real(Paths.ApiChats)];

    /// <summary>CON-511: true when cwd is a folder of a chat of the AI Gateway: it is of no project, wherever it lies.</summary>
    public static bool IsApi(string? cwd) => !string.IsNullOrEmpty(cwd) && Policy.Inside(cwd, [Policy.Real(Paths.ApiChats)]);

    /// <summary>The project of a session in cwd: the named one when cwd is inside it, else the first holding cwd.</summary>
    public Project? ProjectOf(string? cwd, string? name = null)
    {
        if (string.IsNullOrEmpty(cwd) || IsApi(cwd)) return null;
        var ps = Projects().Where(p => Policy.Inside(cwd, p.Folders)).ToList();
        return ps.FirstOrDefault(p => p.Name == name) ?? ps.FirstOrDefault();
    }

    /// <summary>The folders a session may use: its project's (every allowed folder when cwd is in no project).</summary>
    public List<string> ProjectRoots(string? cwd, string? name = null) => ProjectOf(cwd, name)?.Folders
        ?? (IsApi(cwd) ? [Policy.Real(cwd!)] : IsGeneral(cwd) ? [Policy.Real(Paths.Chats)] : Roots());
}

static class Policy
{
    static string Expand(string p) => p == "~" ? Paths.User
        : p.StartsWith("~/") || (OperatingSystem.IsWindows() && p.StartsWith("~\\")) ? Path.Combine(Paths.User, p[2..]) : p;

    /// <summary>The path with every symlink resolved, like Python's os.path.realpath (a missing tail is kept as is).</summary>
    public static string Real(string path)
    {
        var full = Path.GetFullPath(Expand(path));
        if (OperatingSystem.IsWindows()) return full.TrimEnd('\\', '/') is { Length: > 0 } w ? w : full;
        var r = Libc.RealPath(full);
        if (r != null) return r;
        var parent = Path.GetDirectoryName(full);
        return parent == null || parent == full ? full : Path.Combine(Real(parent), Path.GetFileName(full));
    }

    /// <summary>True when path (relative to baseDir) resolves inside one of the allowed folders.</summary>
    public static bool Inside(string? path, IEnumerable<string> allowed, string? baseDir = null)
    {
        if (string.IsNullOrEmpty(path)) return true;
        var p = Expand(path);
        if (baseDir != null && !Path.IsPathRooted(p)) p = Path.Combine(baseDir, p);
        var real = Real(p);
        return allowed.Any(r => Programs.Under(real, r, OperatingSystem.IsWindows()));  // CON-84: Windows' own rules
    }

    static readonly string[] PathKeys = ["file_path", "path", "notebook_path"];

    /// <summary>"" when the tool call may go to the owner, else why it is denied without asking.</summary>
    public static string CheckTool(Cfg cfg, string cwd, JsonObject input, string? blocked, string? project)
    {
        var allowed = cfg.ProjectRoots(cwd, project).Append(Real(Paths.Uploads)).Append(Files.Root).ToList();
        var paths = PathKeys.Select(k => input.Str(k)).Where(p => p.Length > 0).ToList();
        if (!string.IsNullOrEmpty(blocked)) paths.Add(blocked);
        var bad = paths.FirstOrDefault(p => !Inside(p, allowed, cwd));
        return bad == null ? "" : $"{bad} is outside the folders of this session's project";
    }

    /// <summary>(projects, "") from the page or the CLI, folders resolved; (null, why) when a name or folder is bad.</summary>
    public static (JsonArray?, string) CheckProjects(JsonNode? raw)
    {
        var res = new JsonArray();
        var names = new HashSet<string>();
        foreach (var item in raw as JsonArray ?? [])
        {
            var name = item.Str("name").Trim();
            if (name.Length == 0 || name.Length > 60) return (null, "a project needs a name (at most 60 characters)");
            if (!names.Add(name)) return (null, $"two projects named {name}");
            var folders = item.Strings("folders").Select(f => f.Trim()).Where(f => f.Length > 0).Select(Real).Distinct().ToList();
            if (folders.Count == 0) return (null, $"project {name} has no folder");
            var bad = folders.FirstOrDefault(f => !Directory.Exists(f) || Path.GetPathRoot(f)?.TrimEnd('\\', '/') == f.TrimEnd('\\', '/'));  // never a whole drive
            if (bad != null) return (null, $"not a folder (or /): {bad}");
            var (icon, color) = (item.Str("icon"), item.Str("color"));
            if (icon.Length > 0 && !Project.Icons.Contains(icon)) return (null, $"no icon {icon} (one of: {string.Join(" ", Project.Icons)})");
            if (color.Length > 0 && !Project.Colors.Contains(color)) return (null, $"no colour {color} (one of: {string.Join(" ", Project.Colors)})");
            if (item is not JsonObject o) return (null, "a project is an object");
            if (o.Str("goal").Length > Project.GoalMax) return (null, $"the goal of {name} is longer than {Project.GoalMax} characters");
            if (o.Str("instructions").Length > Project.InstructionsMax) return (null, $"the instructions of {name} are longer than {Project.InstructionsMax} characters");
            res.Add((JsonNode)Project.From(o, name, folders).Json());
        }
        return (res, "");
    }
}

/// <summary>CON-168: a project's new name, everywhere the console keeps it: the settings, the memory rules, the sessions
/// picked for it, its main session, its threads and its open chats. "" when done, else why not.</summary>
static class ProjectRename
{
    static readonly string[] ReindexLists = ["reindex_off", "reindex_auto_off"];
    public static string Run(Cfg cfg, string from, string to)
    {
        to = to.Trim();
        if (to.Length == 0 || to.Length > 60) return "a project needs a name (at most 60 characters)";
        if (from == to) return "";
        var ps = cfg.Projects();
        if (ps.All(p => p.Name != from)) return $"no project {from}";
        if (ps.Any(p => p.Name == to)) return $"there is already a project named {to}";
        Store.Update(d =>
        {
            foreach (var p in d.O("config").A("projects").OfType<JsonObject>().Where(p => p.Str("name").Trim() == from)) p["name"] = to;
            foreach (var i in d.A("memory").OfType<JsonObject>().Where(i => i.Str("project") == from)) i["project"] = to;
            var picked = d.O("session_projects");
            foreach (var k in picked.Where(kv => kv.Value.Text() == from).Select(kv => kv.Key).ToList()) picked[k] = to;
            var mains = d.O("project_mains");
            if (mains[from] is { } main) { mains.Remove(from); mains[to] = main.DeepClone(); }
            foreach (var (_, t) in d.O("threads")) if (t is JsonObject th && th.Str("project") == from) th["project"] = to;
            OwnerTasks.Renamed(d, from, to);  // CON-578
            if (d.O("config")["custom_on"] is JsonObject con && con[from] is { } list) { con.Remove(from); con[to] = list.DeepClone(); }  // CON-185
            if (d.O("config")["project_route_rules"] is JsonObject pr && pr[from] is { } rules) { pr.Remove(from); pr[to] = rules.DeepClone(); }  // CON-414
            foreach (var k in ReindexLists)  // CON-115, CON-269
                if (d.O("config")[k] is JsonArray names) d.O("config")[k] = J.Arr(names.Select(x => x.Text() == from ? to : x.Text()));
        });
        Chat.Renamed(from, to);
        Audit.Write("project_renamed", ("from", from), ("to", to));
        return "";
    }
}

