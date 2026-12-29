using System.Diagnostics;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The Claude accounts: "pc" (this PC's own sign-in) and token accounts (`claude setup-token`). A token lives
/// in the sealed store, and while a Claude runs, in its environment and its own 0600 --settings file (deleted when it
/// ends). The token key is always set, "" for pc, so a token in ~/.claude/settings.json (another tool's pick) never
/// reaches the console's processes: --settings beats the user settings key by key.</summary>
static partial class Accounts
{
    public const string PC = "pc";

    [GeneratedRegex(@"^[\w.\-]{1,40}$")]
    private static partial Regex NameRe();

    [GeneratedRegex(@"^sk-ant-[A-Za-z0-9_\-]{20,}$")]
    private static partial Regex TokenRe();

    [GeneratedRegex(@"[\s\p{Cf}]+")]
    private static partial Regex Invisible();  // spaces, and zero-width marks a phone or chat app adds when copying

    [GeneratedRegex(@"[\u2010-\u2015\u2212]")]
    private static partial Regex Dashes();

    public static bool ValidName(string? n) => n != null && NameRe().IsMatch(n);

    /// <summary>[{name, label, added, note, plan_end, plan_repeat, has_plan}] (never the token); pc first.</summary>
    public static JsonArray List()
    {
        var res = new JsonArray((JsonNode)new JsonObject { ["name"] = PC, ["label"] = PC, ["added"] = "", ["note"] = "this PC's own sign-in" });
        foreach (var (name, v) in Store.Doc.O("accounts").OrderBy(kv => kv.Key, StringComparer.Ordinal))
            res.Add((JsonNode)new JsonObject { ["name"] = name, ["label"] = v.Str("label") is { Length: > 0 } l ? l : name, ["added"] = v.Str("added"), ["note"] = v.Str("note"), ["plan_end"] = v.Str("plan_end"), ["plan_repeat"] = v.Str("plan_repeat"),
                ["has_plan"] = !v.Str("token").StartsWith("sk-ant-api", StringComparison.Ordinal),  // CON-450: an API key has no plan
                ["suspended"] = v.Bool("suspended"), ["signed_out"] = AccountGate.Refused("claude", name) });  // CON-499, CON-562
        return res;
    }

    public static IEnumerable<string> Names() => List().Select(a => a.Str("name"));

    public static bool Exists(string? name) => name == PC || (name != null && Store.Doc.O("accounts").ContainsKey(name));

    // ---- CON-497: a suspended account gets no new work -------------------------------------------------------------
    static string Section(string engine) => engine == "codex" ? "codex_accounts" : "accounts";

    public static bool Suspended(string engine, string? name) => name != null && Store.Doc.O(Section(engine)).O(name).Bool("suspended");

    /// <summary>CON-498: why `account` of `engine` takes no new work, or "". `pc` is stopped only when every named account
    /// of its engine is suspended and it is not the default: it never takes their work silently.</summary>
    public static string Blocked(Cfg cfg, string engine, string? account)
    {
        var mine = Store.Doc.O(Section(engine));
        if (account is not null && !AccountGate.Exists(engine, account))  // CON-559: never `pc` in its place
            return $"the account \"{account}\" is not there any more; pick another account in Settings › AI accounts";
        if (account is null or PC)
        {
            if (mine.Count == 0 || !mine.All(kv => kv.Value.Bool("suspended")) || DefaultOf(cfg, engine) == PC) return "";
        }
        else if (!Suspended(engine, account)) return "";
        var every = AllSuspended("accounts") && AllSuspended("codex_accounts");
        var label = account is null or PC ? "" : Store.Doc.O(Section(engine)).O(account).Str("label");
        var head = account is null or PC ? "" : $"the account \"{(label.Length > 0 ? label : account)}\" is suspended; ";
        return head + (every || head.Length == 0 ? "every account is suspended: resume one in Settings › AI accounts"
            : "pick another account or resume it in Settings › AI accounts");
    }

    static bool AllSuspended(string section) => Store.Doc.O(section).All(kv => kv.Value.Bool("suspended"));

    static string DefaultOf(Cfg cfg, string engine) => engine == "codex" ? CodexAccounts.Default(cfg) : Default(cfg);

    /// <summary>CON-497: suspend or resume a named account. It keeps its sign-in; a suspended default moves to another one.</summary>
    public static void Suspend(Cfg cfg, string engine, string name, bool on)
    {
        if (name == PC || !Store.Doc.O(Section(engine)).ContainsKey(name)) throw new ArgumentException($"no account {name} to suspend");
        Store.Update(d =>
        {
            var a = (JsonObject)((JsonObject)d[Section(engine)]!)[name]!;
            if (on) a["suspended"] = true; else a.Remove("suspended");
        });
        if (engine == "codex") CodexUsage.Forget(name); else Usage.Forget(name);
        if (on && DefaultOf(cfg, engine) == name) MoveDefault(cfg, engine);
    }

    static void MoveDefault(Cfg cfg, string engine)
    {
        static string? Other(string e) => (e == "codex" ? CodexAccounts.List() : List()).OfType<JsonObject>()
            .FirstOrDefault(a => a.Str("name") != PC && !a.Bool("suspended") && (e != "codex" || a.Bool("ready")))?.Str("name");
        static string Key(string e) => e == "codex" ? "default_codex_account" : "default_account";
        var other = engine == "codex" ? "claude" : "codex";
        if (Other(engine) is { } same) Cfg.Set(c => c[Key(engine)] = same);
        else if (DefaultEngine(cfg) == engine && Other(other) is { } next) Cfg.Set(c => { c[Key(other)] = next; c["main_engine"] = other; });
    }

    public static void Add(string name, string token, string note = "", string label = "")
    {
        if (!ValidName(name) || name == PC) throw new ArgumentException("name: letters, digits, _ . - (1-40), not 'pc'");
        token = Dashes().Replace(Invisible().Replace(token ?? "", ""), "-");  // CON-86: a pasted token often wraps or carries marks
        if (!TokenRe().IsMatch(token)) throw new ArgumentException("token: paste the sk-ant-… line `claude setup-token` prints");
        Store.Update(d =>
        {
            var old = d.O("accounts").O(name);
            var made = new JsonObject
            {
                ["token"] = token, ["added"] = DateTime.Now.ToString("yyyy-MM-dd"), ["note"] = Cut(note, 200), ["label"] = CleanLabel(label),
                ["plan_end"] = old.Str("plan_end"), ["plan_repeat"] = old.Str("plan_repeat"),  // CON-447: a new token keeps them
            };
            if (old.Bool("suspended")) made["suspended"] = true;  // CON-497: a new token does not resume it
            ((JsonObject)d["accounts"]!)[name] = made;
        });
        ModelCatalog.Forget("claude", name, gone: false);
    }

    static string CleanLabel(string? label) => Cut(string.Join(' ', (label ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), 80);

    /// <summary>CON-45, CON-447: change an account's display name, note and plan end (null = keep); never its id or token.</summary>
    public static void Edit(string name, string? label, string? note, string? planEnd = null, string? planRepeat = null)
    {
        if (name == PC || !Exists(name)) throw new ArgumentException($"no account {name} to edit");
        CheckPlan(planEnd, planRepeat);
        Store.Update(d =>
        {
            var a = (JsonObject)((JsonObject)d["accounts"]!)[name]!;
            if (label != null) a["label"] = CleanLabel(label);
            if (note != null) a["note"] = Cut(note.Trim(), 200);
            SetPlan(a, planEnd, planRepeat);
        });
    }

    /// <summary>CON-447: the plan end the owner typed for an account of either engine: a real date or "", and its repeat.</summary>
    public static void CheckPlan(string? end, string? repeat)
    {
        if (end is { Length: > 0 } && !(DateOnly.TryParseExact(end, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) && day.Year is >= 2000 and <= 2099))
            throw new ArgumentException("plan_end: a date as YYYY-MM-DD from 2000 to 2099, or empty");
        if (repeat is not (null or "" or "month" or "year")) throw new ArgumentException("plan_repeat: month, year or empty");
    }

    /// <summary>CON-447: write a checked plan end (null = keep); with no date there is no repeat.</summary>
    public static void SetPlan(JsonObject account, string? end, string? repeat)
    {
        if (end != null) account["plan_end"] = end;
        if (repeat != null) account["plan_repeat"] = repeat;
        if (account.Str("plan_end").Length == 0) account["plan_repeat"] = "";
    }

    static string Cut(string? s, int n) => (s ?? "").Length > n ? s![..n] : s ?? "";

    public static bool Remove(string name)
    {
        if (!ValidName(name) || name == PC || !Exists(name)) return false;
        var was = Cfg.Load().Raw.Str("default_account", PC) == name;
        Store.Update(d => ((JsonObject)d["accounts"]!).Remove(name));
        ModelCatalog.Forget("claude", name);
        Usage.Forget(name);
        AccountGate.Forget("claude", name);
        if (was) DefaultRemoved(Cfg.Load());
        return true;
    }

    /// <summary>CON-559: the default was deleted: another Claude account, else `pc` unless it is signed out, else a Codex account.</summary>
    static void DefaultRemoved(Cfg cfg)
    {
        var codex = AccountGate.Next(cfg, "claude") == null && DefaultEngine(cfg) == "claude" && SignIn.IsOut(cfg, "claude") ? AccountGate.Next(cfg, "codex") : null;
        Cfg.Set(c =>
        {
            c["default_account"] = AccountGate.Next(cfg, "claude") ?? PC;
            if (codex != null) { c["default_codex_account"] = codex; c["main_engine"] = "codex"; }
        });
    }

    public static string Token(string? name) =>
        name == null || name == PC ? "" : Store.Doc.O("accounts").O(name).Str("token");

    /// <summary>CON-559: what a process of this account gets: a deleted account's never falls back to the PC's own sign-in.</summary>
    static string RunToken(string account) => Exists(account) ? Token(account) : "deleted-account";

    /// <summary>The account of new sessions: the saved one when it still exists, else another one that may get work, else pc.</summary>
    public static string Default(Cfg cfg) => cfg.Raw.Str("default_account", PC) is var n && Exists(n) ? n : AccountGate.Next(cfg, "claude") ?? PC;

    /// <summary>CON-459, CON-321: make a Claude account the one default.</summary>
    public static void SetDefault(string name, string by)
    {
        Cfg.Set(c => { c["default_account"] = name; c["main_engine"] = "claude"; });
        Audit.Write("settings_changed", ("user", by), ("default_account", name), ("main_engine", "claude"));
    }

    /// <summary>CON-321: the engine of the one default account: the saved default engine (Claude when none was saved),
    /// or the other one when that engine is off.</summary>
    public static string DefaultEngine(Cfg cfg)
    {
        var off = cfg.Raw.Strings("engines_off");
        var e = cfg.Raw.Str("main_engine", "claude") == "codex" ? "codex" : "claude";
        return off.Contains(e) && !off.Contains(e == "codex" ? "claude" : "codex") ? (e == "codex" ? "claude" : "codex") : e;
    }

    // ---- what a spawned Claude gets -----------------------------------------------------------------------------
    public const string Local = "ollama:";  // a model id starting with this runs on the local Ollama (no account)
    /// <summary>Claude's models until its first good list (CON-551).</summary>
    public static readonly string[] ClaudeModels = ["default", "claude-fable-5-2", "opus", "sonnet", "haiku"];
    public static readonly string[] ClaudeEfforts = ["low", "medium", "high", "xhigh", "max"];
    public static readonly string[] CodexEfforts = ["low", "medium", "high", "xhigh"];  // of a model with no list of its own
    public static readonly string[] CodexLevels = [.. CodexEfforts, "max"];             // CON-352: what a model may list

    /// <summary>CON-353: validate the override after the model has decided the engine. Never force a fixed model.</summary>
    public static string EffortFor(string engine, string model, string effort)
    {
        // CON-351: a free model (Instant) has one mode: never an override
        if (effort == "default" || model.StartsWith(Local, StringComparison.Ordinal) || IsFree(model)) return "default";
        if (engine != "codex") return ClaudeEfforts.Contains(effort) && ModelCatalog.ClaudeLevels(model)?.Contains(effort) != false ? effort : "default";
        if (!CodexLevels.Contains(effort)) return "default";
        var catalog = new JsonObject();
        CodexAccounts.Offered(catalog);
        var info = catalog.O(model);
        var levels = info.Strings("levels");
        if (effort == "max" && !levels.Contains("max")) effort = "xhigh";  // a Claude main chat handing work to Codex
        if (!info.ContainsKey("levels")) return effort;
        return levels.Count > 1 && levels.Contains(effort) ? effort : "default";
    }

    static Dictionary<string, string> LocalEnv(Cfg cfg, string model)
    {
        var name = model[Local.Length..];
        return new()
        {
            ["ANTHROPIC_BASE_URL"] = cfg.Ollama, ["ANTHROPIC_AUTH_TOKEN"] = "ollama", ["ANTHROPIC_API_KEY"] = "",
            ["ANTHROPIC_MODEL"] = name, ["ANTHROPIC_DEFAULT_OPUS_MODEL"] = name, ["ANTHROPIC_DEFAULT_SONNET_MODEL"] = name,
            ["ANTHROPIC_DEFAULT_HAIKU_MODEL"] = name, ["CLAUDE_CODE_SUBAGENT_MODEL"] = name, ["NO_PROXY"] = "127.0.0.1,localhost",
            ["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1", ["CLAUDE_CODE_OAUTH_TOKEN"] = "",
        };
    }

    /// <summary>The environment of a spawned Claude: this process's, with the account's token always set ("" for pc),
    /// or the local model's Ollama settings (token "" too).</summary>
    public static void ChildEnv(IDictionary<string, string?> env, string account, Cfg cfg, string model = "default")
    {
        env.Remove("ANTHROPIC_API_KEY");
        env.Remove("CLAUDECODE");
        if (model.StartsWith(Local))
        {
            foreach (var (k, v) in LocalEnv(cfg, model)) env[k] = v;
            env.Remove("ANTHROPIC_API_KEY");
        }
        else
        {
            env["CLAUDE_CODE_OAUTH_TOKEN"] = RunToken(account);
            ConsoleNetwork.Apply(env);
        }
        if (!env.ContainsKey("LANG")) env["LANG"] = "C.UTF-8";
    }

    /// <summary>The environment of a Codex or shell process: no Claude token at all.</summary>
    public static void NoClaudeEnv(IDictionary<string, string?> env)
    {
        foreach (var k in new[] { "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDECODE" }) env.Remove(k);
        if (!env.ContainsKey("LANG")) env["LANG"] = "C.UTF-8";
    }

    /// <summary>CON-81: a Codex process: no Claude token, and Codex's own folder first on PATH, because an npm or nvm
    /// install keeps `node` there and a service's PATH often misses it.</summary>
    public static void CodexEnv(IDictionary<string, string?> env, string codex)
    {
        NoClaudeEnv(env);
        FirstOnPath(env, codex);
        ConsoleNetwork.Apply(env);
    }

    /// <summary>CON-81, CON-198: the folder of a program found outside PATH goes first on its process's PATH, because an
    /// npm or nvm install keeps `node` beside it and a service's PATH often misses it.</summary>
    public static void FirstOnPath(IDictionary<string, string?> env, string program)
    {
        if (Path.GetDirectoryName(program) is { Length: > 0 } dir)
            env["PATH"] = env.TryGetValue("PATH", out var p) && p is { Length: > 0 } ? dir + Path.PathSeparator + p : dir;
    }

    /// <summary>The variables in the settings of a spawned Claude: the account's token (or the local model) and the Network connection.</summary>
    public static Dictionary<string, string> RunEnv(Cfg cfg, string account, string model)
    {
        if (model.StartsWith(Local)) return LocalEnv(cfg, model);
        var env = new Dictionary<string, string> { ["CLAUDE_CODE_OAUTH_TOKEN"] = RunToken(account) };
        foreach (var (key, value) in ConsoleNetwork.Variables()) env[key] = value;
        return env;
    }

    /// <summary>The --settings file of one spawned Claude (0600 in runtime/, deleted when it ends): the token key
    /// (always), deny rules and the project's other folders. A local model gets the Ollama env instead.</summary>
    public static string RunSettings(Cfg cfg, string cwd, string account, string model, string? project)
    {
        var others = cfg.ProjectRoots(cwd, project).Where(r => !Policy.Inside(cwd, [r])).Append(Policy.Real(Paths.Dir(Paths.Uploads))).Append(Files.Root);  // CON-384: the owner's files are readable
        var env = RunEnv(cfg, account, model);
        var o = new JsonObject
        {
            ["permissions"] = new JsonObject
            {
                ["deny"] = J.Arr(cfg.DenyRules()), ["additionalDirectories"] = J.Arr(others), ["defaultMode"] = "default",
            },
            ["env"] = new JsonObject(env.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))),
        };
        return SettingsFile(o);
    }

    /// <summary>A 0600 settings file in runtime/ with a random name; the caller deletes it when its process ends.</summary>
    public static string SettingsFile(JsonObject o)
    {
        var path = Path.Combine(Paths.Dir(Paths.Runtime), $"settings-{Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(6))}.json");
        Paths.WriteAtomic(path, System.Text.Encoding.UTF8.GetBytes(J.Dump(o)));
        return path;
    }

    public static void Delete(string? path)
    {
        try { if (path != null) File.Delete(path); }
        catch (IOException) { }
    }

    static readonly string[] DefaultCodex = ["default"];

    public static readonly string[] Engines = ["claude", "codex", "ollama"];

    /// <summary>What the page's pickers offer: each engine's models that are on (Claude's with the local ones) and efforts;
    /// for ⚙︎ Models (CON-74) also the full lists, the custom ones and what is off.</summary>
    public static JsonObject Models(Cfg cfg, bool localModels = true, int cacheSec = 0)
    {
        List<string> local = !localModels ? [] : cacheSec > 0 ? CachedLocal(cfg, cacheSec) : LocalModels(cfg);
        var read = ModelCatalog.Claude();  // CON-551
        var claude = (read.Count > 0 ? read.Prepend("default") : ClaudeModels).Concat(cfg.Raw.Strings("claude_models")).Distinct().Concat(local).ToList();
        var efforts = new JsonObject();
        // the names a new console starts with, until Codex itself gave its list
        List<string> customCodex = Store.Doc.O("config").ContainsKey("codex_models") || !ModelCatalog.Known("codex") ? cfg.Raw.Strings("codex_models") : [];
        var (claudeEfforts, labels) = ModelCatalog.Details();
        var codex = DefaultCodex.Concat(CodexAccounts.Offered(efforts)).Concat(customCodex).Distinct().ToList();  // CON-290
        var enginesOff = cfg.Raw.Strings("engines_off").Where(Engines.Contains).ToList();
        var off = cfg.Raw.O("models_off");
        List<string> Off(string engine) => off.Strings(engine).Where(m => m != "default").Distinct().ToList();
        List<string> On(List<string> all, string engine) => all.Where(m => !Off(engine).Contains(m)
            && !(enginesOff.Contains("ollama") && m.StartsWith(Local, StringComparison.Ordinal))).ToList();
        var (claudeOn, codexOn, tiers) = (On(claude, "claude"), On(codex, "codex"), Routing.TiersOf(cfg));
        return new JsonObject
        {
            ["claude"] = J.Arr(claudeOn), ["codex"] = J.Arr(codexOn),
            ["strong"] = new JsonObject { ["claude"] = Routing.Strong(claudeOn, tiers), ["codex"] = Routing.Strong(codexOn, tiers) },  // CON-419: a main session's first model
            ["names"] = Store.Doc.O("model_names").DeepClone(),  // CON-443: the full names Claude reported for its aliases
            ["all"] = new JsonObject { ["claude"] = J.Arr(claude), ["codex"] = J.Arr(codex) },
            ["custom"] = new JsonObject { ["claude"] = J.Arr(cfg.Raw.Strings("claude_models")), ["codex"] = J.Arr(customCodex) },
            ["off"] = new JsonObject { ["claude"] = J.Arr(Off("claude")), ["codex"] = J.Arr(Off("codex")) },
            ["engines_off"] = J.Arr(enginesOff),
            ["free"] = J.Arr(cfg.Raw.Strings("free_models")),  // CON-351
            ["codex_efforts"] = efforts, ["claude_efforts"] = claudeEfforts, ["labels"] = labels,  // CON-555
            ["lacks"] = ModelCatalog.LacksJson(cfg), ["refresh"] = ModelCatalog.Status(),  // CON-555, CON-553
            ["efforts"] = new JsonObject { ["claude"] = J.Arr(ClaudeEfforts), ["codex"] = J.Arr(CodexEfforts) },
            ["codex_installed"] = Proc.Which(cfg.Codex) != null,
        };
    }

    /// <summary>CON-291: the engine a model runs on: a Claude or local model on Claude, a GPT (Codex) model on Codex; the
    /// default, or a name neither knows, keeps the engine asked for.</summary>
    public static string EngineOf(Cfg cfg, string model, string engine)
    {
        if (model is "" or "default") return engine;
        if (model.StartsWith(Local, StringComparison.Ordinal) || model.StartsWith("claude", StringComparison.Ordinal)
            || ClaudeModels.Contains(model) || ModelCatalog.Claude().Contains(model) || cfg.Raw.Strings("claude_models").Contains(model)) return "claude";
        if (model.StartsWith("gpt-", StringComparison.Ordinal) || model.StartsWith("codex-", StringComparison.Ordinal)
            || cfg.Raw.Strings("codex_models").Contains(model) || CodexAccounts.Offered().Contains(model)) return "codex";
        return engine;
    }

    /// <summary>CON-351: a model in `free_models` (an exact name, or a pattern where * matches any text) never waits for a
    /// usage limit.</summary>
    public static bool IsFree(string model) => model.Length > 0 && Free.Any(p => Glob(p, model));

    /// <summary>CON-351: `free_models` as the last <see cref="Cfg.Load"/> read it (a chat asks under its own lock).</summary>
    public static volatile IReadOnlyList<string> Free = ["*instant*"];

    static bool Glob(string pattern, string text)
    {
        var parts = pattern.Split('*');
        if (parts.Length == 1) return string.Equals(pattern, text, StringComparison.OrdinalIgnoreCase);
        if (!text.StartsWith(parts[0], StringComparison.OrdinalIgnoreCase) || !text.EndsWith(parts[^1], StringComparison.OrdinalIgnoreCase)
            || text.Length < parts[0].Length + parts[^1].Length) return false;
        var at = parts[0].Length;
        var end = text.Length - parts[^1].Length;
        foreach (var mid in parts[1..^1])
        {
            if (mid.Length == 0) continue;
            var i = text.IndexOf(mid, at, end - at, StringComparison.OrdinalIgnoreCase);
            if (i < 0) return false;
            at = i + mid.Length;
        }
        return true;
    }

    /// <summary>CON-297: a model the owner turned off in ⚙︎ Models (the model itself, or its engine); "default" never is.</summary>
    public static bool IsOff(Cfg cfg, string model)
    {
        if (model is "" or "default") return false;
        var off = cfg.Raw.O("models_off");
        var enginesOff = cfg.Raw.Strings("engines_off");
        if (model.StartsWith(Local, StringComparison.Ordinal)) return enginesOff.Contains("ollama") || off.Strings("claude").Contains(model);
        var engine = EngineOf(cfg, model, "");
        return off.Strings("claude").Contains(model) || off.Strings("codex").Contains(model) || (engine.Length > 0 && enginesOff.Contains(engine));
    }

    sealed record LocalHit(double At, List<string> Models);
    static volatile LocalHit localCache = new(0, []);

    /// <summary>CON-402: the local models at most `seconds` old, so the scheduler never waits for Ollama on each pass.</summary>
    static List<string> CachedLocal(Cfg cfg, int seconds)
    {
        var hit = localCache;
        if (Sessions.Now - hit.At < seconds) return hit.Models;
        var fresh = LocalModels(cfg);
        localCache = new(Sessions.Now, fresh);
        return fresh;
    }

    static List<string> LocalModels(Cfg cfg)
    {
        try
        {
            using var c = Net.Direct(TimeSpan.FromSeconds(2));
            var o = J.Obj(c.GetStringAsync(cfg.Ollama + "/api/tags").GetAwaiter().GetResult());
            return o.A("models").Select(m => m.Str("name")).Where(n => n.Length > 0).Select(n => Local + n).ToList();
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or InvalidOperationException) { return []; }
    }
}

/// <summary>Processes: PATH lookup, a short command's output, and (Linux) the command lines of every process.</summary>
static class Proc
{
    public static string? Which(string cmd) => Programs.Find(cmd, Environment.GetEnvironmentVariable("PATH") ?? "",
        Environment.GetEnvironmentVariable("PATHEXT"), OperatingSystem.IsWindows(), File.Exists);

    /// <summary>CON-84: argv as the OS runs it. Windows: the full path with its extension, and an npm `.cmd` launcher
    /// replaced by the program it runs (cmd.exe would cut an argument at its first new line). Elsewhere: as is.</summary>
    public static List<string> Resolve(IReadOnlyList<string> argv)
    {
        if (!OperatingSystem.IsWindows() || Which(argv[0]) is not { } path) return [.. argv];
        if (!path.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase) && !path.EndsWith(".bat", StringComparison.OrdinalIgnoreCase))
            return [path, .. argv.Skip(1)];
        string text;
        try { text = File.ReadAllText(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { text = ""; }
        return Programs.Shim(text, Path.GetDirectoryName(path)!, File.Exists, Which) is { } target
            ? [.. target, .. argv.Skip(1)]
            : ["cmd.exe", "/d", "/c", path, .. argv.Skip(1)];
    }

    /// <summary>A ProcessStartInfo for argv (resolved, CON-84), with no shell and no window.</summary>
    public static ProcessStartInfo Info(IReadOnlyList<string> argv)
    {
        var a = Resolve(argv);
        // Windows: the agent in the background has no console, so a child would open its own window without this.
        var psi = new ProcessStartInfo(a[0]) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var x in a.Skip(1)) psi.ArgumentList.Add(x);
        return psi;
    }

    /// <summary>CON-81: Codex from the `codex` setting or PATH, else from the usual install folders (npm, nvm, fnm,
    /// Volta, Bun, pnpm, Homebrew), which a service's PATH often misses. A path found there is saved as the `codex`
    /// setting, so the next look is one file check; when that file goes, the search runs again.</summary>
    public static string? Codex(Cfg cfg)
    {
        var set = cfg.Raw.Str("codex", "codex");
        if ((Which(set) ?? Which("codex")) is { } found) return found;
        foreach (var dir in CodexDirs())
        {
            var f = Path.Combine(dir, "codex");
            if (!File.Exists(f)) continue;
            cfg.Raw["codex"] = f;
            Cfg.Set(c => c["codex"] = f);
            Audit.Write("codex_found", ("path", f));
            return f;
        }
        return null;
    }

    /// <summary>CON-198: Claude from the `claude` setting or PATH, else from the usual install folders: the native
    /// installer's `~/.local/bin`, the old `~/.claude/local`, then the same folders as Codex. A desktop launcher or a
    /// service often starts the console with a short PATH. Not saved: a later install on PATH wins.</summary>
    public static string? Claude(Cfg cfg)
    {
        var set = cfg.Raw.Str("claude", "claude");
        if ((Which(set) ?? Which("claude")) is { } found) return found;
        var dirs = new List<string> { Path.Combine(Paths.User, ".local", "bin"), Path.Combine(Paths.User, ".claude", "local") };
        dirs.AddRange(CodexDirs());
        return Programs.Find("claude", string.Join(Path.PathSeparator, dirs), Environment.GetEnvironmentVariable("PATHEXT"), OperatingSystem.IsWindows(), File.Exists);
    }

    static readonly string[] HomeCodexDirs = [".local/bin", ".npm-global/bin", ".npm-packages/bin", ".volta/bin", ".bun/bin", ".local/share/pnpm", ".yarn/bin"];

    static List<string> CodexDirs()
    {
        var home = Paths.User;
        var dirs = new List<string>();
        try  // npm's own prefix (`npm config set prefix`)
        {
            var npmrc = Path.Combine(home, ".npmrc");
            if (File.Exists(npmrc))
                foreach (var line in File.ReadLines(npmrc))
                    if (line.Split('=', 2) is [var k, var v] && k.Trim() == "prefix" && v.Trim() is { Length: > 0 } pre)
                        dirs.Add(Path.Combine(pre.StartsWith('~') ? home + pre[1..] : pre, "bin"));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        dirs.AddRange(HomeCodexDirs.Select(d => Path.Combine(home, d)));
        dirs.AddRange(Newest(Path.Combine(home, ".nvm/versions/node"), "bin"));
        dirs.AddRange(Newest(Path.Combine(home, ".local/share/fnm/node-versions"), "installation/bin"));
        dirs.AddRange(["/usr/local/bin", "/opt/homebrew/bin", "/home/linuxbrew/.linuxbrew/bin", "/snap/bin"]);
        return dirs;
    }

    /// <summary>The version folders under root (v22.1.0, …), newest first, each with sub.</summary>
    static List<string> Newest(string root, string sub)
    {
        try
        {
            return Directory.GetDirectories(root)
                .OrderByDescending(d => Version.TryParse(Path.GetFileName(d).TrimStart('v'), out var v) ? v : new Version())
                .Select(d => Path.Combine(d, sub)).ToList();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
    }

    /// <summary>The stdout of argv (stderr when stdout is empty), or null when it cannot run or takes too long.</summary>
    public static string? Run(IEnumerable<string> argv, int timeoutMs = 20000, Action<IDictionary<string, string?>>? env = null, string? cwd = null)
    {
        var psi = Info(argv.ToList());
        psi.RedirectStandardOutput = psi.RedirectStandardError = psi.RedirectStandardInput = true;
        if (cwd != null) psi.WorkingDirectory = cwd;
        env?.Invoke(psi.Environment);
        try
        {
            using var p = Process.Start(psi)!;
            p.StandardInput.Close();
            var err = p.StandardError.ReadToEndAsync();
            var outp = p.StandardOutput.ReadToEndAsync();
            if (!p.WaitForExit(timeoutMs)) { try { p.Kill(true); } catch (InvalidOperationException) { } return null; }
            var o = outp.GetAwaiter().GetResult();
            return o.Length > 0 ? o : err.GetAwaiter().GetResult();
        }
        catch (System.ComponentModel.Win32Exception) { return null; }
    }

    /// <summary>(pid, command line) of every process but this one (Linux /proc; empty elsewhere for now).</summary>
    public static IEnumerable<(int Pid, string Cmd)> All()
    {
        if (!Directory.Exists("/proc/self")) yield break;
        var me = Environment.ProcessId;
        foreach (var d in Directory.EnumerateDirectories("/proc"))
        {
            if (!int.TryParse(Path.GetFileName(d), out var pid) || pid == me) continue;
            string cmd;
            try { cmd = File.ReadAllText(Path.Combine(d, "cmdline")).Replace('\0', ' '); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { continue; }
            if (cmd.Length > 0) yield return (pid, cmd);
        }
    }
}

/// <summary>HTTP clients. Direct: no proxy (Dalan and Ollama are local or inside the country). Claude: the user's
/// proxy settings (env, then Claude Code's settings.json env), as the CLI itself would use.</summary>
static class Net
{
    public static HttpClient Direct(TimeSpan timeout) =>
        new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false }) { Timeout = timeout };

    public static HttpClient Claude(TimeSpan timeout)
    {
        if (ConsoleNetwork.Address is { } route)
            return new HttpClient(new SocketsHttpHandler { Proxy = new System.Net.WebProxy(route), AllowAutoRedirect = false }) { Timeout = timeout };
        var settings = J.Obj(ReadOr(Path.Combine(Paths.Claude, "settings.json"))).O("env");
        var proxy = settings.Str("HTTPS_PROXY") is { Length: > 0 } s ? s : Environment.GetEnvironmentVariable("HTTPS_PROXY");
        var h = new SocketsHttpHandler();
        if (!string.IsNullOrEmpty(proxy)) h.Proxy = new System.Net.WebProxy(proxy);
        return new HttpClient(h) { Timeout = timeout };
    }

    public static string? ReadOr(string path)
    {
        try { return File.ReadAllText(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Claude's API address (ANTHROPIC_BASE_URL from env or settings.json).</summary>
    public static string ApiBase() =>
        (J.Obj(ReadOr(Path.Combine(Paths.Claude, "settings.json"))).O("env").Str("ANTHROPIC_BASE_URL") is { Length: > 0 } b ? b
            : Environment.GetEnvironmentVariable("ANTHROPIC_BASE_URL") is { Length: > 0 } e ? e : "https://api.anthropic.com").TrimEnd('/');
}
