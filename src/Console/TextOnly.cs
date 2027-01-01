using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>An engine that cannot run a chat of the AI Gateway: the end code of docs/AI-GATEWAY.md, and why in words that hold
/// nothing of the request or the engine's own text.</summary>
sealed class TextOnlyRefused(string code, string why) : IOException(why)
{
    public string Code => code;
}

/// <summary>CON-510, CON-511, CON-519: an engine with no tools and nothing of the owner, by its own options, and the console's
/// check that these options work on the installed program. A real run and the check take their arguments from the same place.</summary>
static partial class TextOnly
{
    public const string Neutral = "Answer the request with text only. You have no tools, no files and no memory of other chats.";

    // ---- one process ---------------------------------------------------------------------------------------------------
    /// <summary>The files of one process, in a new folder only this user can open; gone when it ends. Home is an empty folder:
    /// a `$name` in a prompt would bring a skill of the user's own home in (Codex).</summary>
    public sealed class Run : IDisposable
    {
        public readonly string Dir = Path.Combine(Root, Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8)));
        public string SystemFile => Path.Combine(Dir, "system.txt");
        public string ModelsFile => Path.Combine(Dir, "models.json");
        public string Home => Path.Combine(Dir, "home");

        static string Root => Path.Combine(Paths.Gateway, "run");

        public Run(string? system)
        {
            Paths.Dir(Root);
            Paths.Dir(Home);
            Paths.WriteAtomic(SystemFile, Encoding.UTF8.GetBytes(string.IsNullOrWhiteSpace(system) ? Neutral : system));
        }

        public void Dispose() => Drop(Dir);

        /// <summary>What a killed console left behind; before anything runs.</summary>
        public static void Clean() => Drop(Root);

        static void Drop(string dir)
        {
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>The words of a prompt as they are: Claude Code runs a leading "/compact" as a command, even with its commands off;
    /// after a line break it is text.</summary>
    public static string Prompt(string text) => text.StartsWith('/') ? "\n" + text : text;

    /// <summary>Git, when an engine runs it, never looks above the chat's own folder.</summary>
    static void Fence(IDictionary<string, string?> env, string cwd) => env["GIT_CEILING_DIRECTORIES"] = Path.GetDirectoryName(cwd);

    // ---- Claude --------------------------------------------------------------------------------------------------------
    /// <summary>`--safe-mode`: no CLAUDE.md, hooks, skills, plugins or MCP servers of the user; `--tools ""`: no tool. A local model
    /// keeps `--bare` (CON-90).</summary>
    public static List<string> ClaudeArgs(string claude, string settings, string systemFile, string model, string effort)
    {
        var local = model.StartsWith(Accounts.Local, StringComparison.Ordinal);
        var a = new List<string> { claude, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
            "--include-partial-messages", "--permission-prompt-tool", "stdio", "--settings", settings, "--safe-mode", "--tools", "",
            "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--max-turns", "1", "--system-prompt-file", systemFile };
        if (local) a.AddRange(["--bare", "--model", model[Accounts.Local.Length..]]);
        else if (model is { Length: > 0 } and not "default") a.AddRange(["--model", model]);
        if (Accounts.ClaudeEfforts.Contains(effort)) a.AddRange(["--effort", effort]);
        return a;
    }

    /// <summary>`@/path` in a prompt puts that file into the message, even with no tool: the rule on Read stops it, and the variable is a
    /// second lock.</summary>
    public static string ClaudeSettings(IEnumerable<KeyValuePair<string, string>> env)
    {
        var all = new JsonObject(env.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))) { [NoFiles] = "1" };
        return Accounts.SettingsFile(new JsonObject { ["permissions"] = new JsonObject { ["deny"] = J.Arr(["Read"]), ["defaultMode"] = "default" }, ["env"] = all });
    }

    const string NoFiles = "CLAUDE_CODE_DISABLE_ATTACHMENTS";

    public static void ClaudeEnv(IDictionary<string, string?> env, string cwd)
    {
        env[NoFiles] = "1";
        Fence(env, cwd);
    }

    /// <summary>"" when Claude's own first message says that it has no tool, server, skill or command, else what it has.</summary>
    public static string InitWhy(JsonObject init)
    {
        foreach (var key in new[] { "tools", "mcp_servers", "skills", "slash_commands" })
            if (init[key] is JsonArray { Count: > 0 } list) return $"it still has {key.Replace('_', ' ')}: {Name(list[0] is JsonObject o ? o.Str("name") : list[0].Text())}";
        return "";
    }

    // ---- Codex ---------------------------------------------------------------------------------------------------------
    /// <summary>The features of Codex that give the model a tool or bring something of the user in. Only the names the installed Codex
    /// knows are used: it stops on another one.</summary>
    static readonly string[] Features = ["shell_tool", "unified_exec", "apps", "plugins", "goals", "image_generation", "multi_agent", "view_image",
        "tool_suggest", "browser_use", "computer_use", "hooks", "sleep_tool", "model_catalog_lookup", "in_app_browser"];

    /// <summary>The options before `resume` and the prompt.</summary>
    public static List<string> CodexArgs(string cwd, Run run, IEnumerable<string> off, string model, string effort)
    {
        var a = new List<string> { "exec", "--json", "--skip-git-repo-check", "-C", cwd, "--ignore-user-config", "--ignore-rules", "--web-search", "disabled",
            "--no-subagents", "--no-read-memories", "-s", "read-only", "-c", "approval_policy=\"never\"", "-c", "skills.bundled.enabled=false",
            "-c", "project_doc_max_bytes=0", "-c", "cli_auth_credentials_store=\"file\"" };
        foreach (var f in off) a.AddRange(["--disable", f]);
        a.AddRange(["-c", "model_catalog_json=" + Toml(run.ModelsFile), "-c", "model_instructions_file=" + Toml(run.SystemFile), "-m", model]);
        if (Accounts.CodexLevels.Contains(effort)) a.AddRange(["-c", $"model_reasoning_effort=\"{effort}\""]);
        return a;
    }

    static string Toml(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";

    public static void CodexEnv(IDictionary<string, string?> env, string cwd, string codexHome, string home)
    {
        env["CODEX_HOME"] = codexHome;
        env["HOME"] = home;
        Fence(env, cwd);
    }

    /// <summary>The model list this process gets: the account's own (what Codex last read for it), else the one in the program, with
    /// every tool a model brings taken out. Without it `apply_patch` stays.</summary>
    static void WriteModels(Run run, string codex, string? account, string model, int timeoutMs)
    {
        JsonObject? Of(string? text) => J.Obj(text) is { } o && o.A("models").OfType<JsonObject>().Any(m => model == "" || m.Str("slug") == model) ? o : null;
        var kept = account == null ? null : Net.ReadOr(Path.Combine(account == CodexAccounts.PC ? CodexAccounts.PcHome : CodexAccounts.Home(account), "models_cache.json"));
        var list = Of(kept) ?? Of(Proc.Run([codex, "debug", "models", "--bundled"], timeoutMs, env => { Bare(env, codex); CodexEnv(env, run.Home, run.Home, run.Home); }, run.Home))
            ?? throw new TextOnlyRefused("model_unavailable", "Codex does not know this model");
        var models = new JsonArray();
        foreach (var m in list.A("models").OfType<JsonObject>())
        {
            var x = (JsonObject)m.DeepClone();
            (x["shell_type"], x["apply_patch_tool_type"], x["tool_mode"], x["experimental_supported_tools"]) = ("disabled", null, null, new JsonArray());
            (x["supports_search_tool"], x["use_responses_lite"], x["multi_agent_version"], x["node_repl_disabled"]) = (false, false, null, true);
            models.Add((JsonNode)x);
        }
        Paths.WriteAtomic(run.ModelsFile, Encoding.UTF8.GetBytes(J.Dump(new JsonObject { ["models"] = models })));
    }

    static readonly object Homes = new();
    // never the user's: AGENTS.md came in with every option tried
    static readonly string[] Strange = ["AGENTS.md", "AGENTS.override.md", "config.toml", "hooks.json", "hooks", "skills", "memories", "rules", "prompts", "plugins"];

    /// <summary>The Codex folder of an account for these chats: of its real folder only the sign-in and the sessions, both as links, so a
    /// refreshed sign-in is the account's own and the chat is listed and goes on like any other.</summary>
    static string CodexHome(string account)
    {
        lock (Homes)
        {
            var home = Paths.Dir(Path.Combine(Paths.Gateway, "codex", account));
            foreach (var name in Strange)
            {
                var p = Path.Combine(home, name);
                if (Directory.Exists(p) && new DirectoryInfo(p).LinkTarget == null) Directory.Delete(p, true);
                else File.Delete(p);
            }
            KeepSignIn(home, account);
            var sessions = Path.Combine(home, "sessions");
            var real = Path.Combine(CodexAccounts.PcHome, "sessions");
            Directory.CreateDirectory(real);
            if (new DirectoryInfo(sessions).LinkTarget != real)
            {
                if (new DirectoryInfo(sessions).LinkTarget != null) File.Delete(sessions);
                Directory.CreateSymbolicLink(sessions, real);
            }
            return home;
        }
    }

    /// <summary>`auth.json` is a link to the account's own. A Codex that put a new file in its place has refreshed the sign-in there: the new
    /// one goes to the account, or its next refresh would fail.</summary>
    static void KeepSignIn(string home, string account)
    {
        var (link, real) = (Path.Combine(home, "auth.json"), Path.Combine(account == CodexAccounts.PC ? CodexAccounts.PcHome : CodexAccounts.Home(account), "auth.json"));
        var mine = new FileInfo(link);
        if (mine.LinkTarget == real) return;
        if (mine.LinkTarget == null && mine.Exists && File.Exists(real) && mine.LastWriteTimeUtc > File.GetLastWriteTimeUtc(real))
            Paths.WriteAtomic(File.ResolveLinkTarget(real, true)?.FullName ?? real, File.ReadAllBytes(link));
        File.Delete(link);
        File.CreateSymbolicLink(link, real);
    }

    /// <summary>After a run: a sign-in that was refreshed goes back at once.</summary>
    public static void CodexEnded(string account)
    {
        try { lock (Homes) if (Directory.Exists(Path.Combine(Paths.Gateway, "codex", account))) KeepSignIn(Path.Combine(Paths.Gateway, "codex", account), account); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Health.Error($"gateway: the Codex sign-in: {e.GetType().Name}"); }
    }

    /// <summary>The start of one Codex turn of such a chat; `thread` goes on; `more` options come before the prompt.</summary>
    public static ProcessStartInfo Codex(Cfg cfg, Run run, string cwd, string account, string model, string effort, string? thread, params IEnumerable<string> more)
    {
        Need(cfg, "codex");
        try
        {
            var codex = cfg.Codex;
            WriteModels(run, codex, account, model, cfg.Gateway("gateway_check_timeout") * 1000);
            var psi = Piped(Proc.Resolve([codex, .. CodexArgs(cwd, run, Off(cfg), model, effort), .. thread == null ? Array.Empty<string>() : ["resume", thread], .. more, "-"]), cwd);
            Accounts.CodexEnv(psi.Environment, codex);
            CodexEnv(psi.Environment, cwd, CodexHome(account), run.Home);
            return psi;
        }
        catch (UnauthorizedAccessException) { throw new TextOnlyRefused("engine_error", "the console cannot make Codex's own folder"); }
    }

    internal static ProcessStartInfo Piped(List<string> argv, string cwd)
    {
        var psi = new ProcessStartInfo(argv[0])
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = cwd,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false),
        };
        foreach (var x in argv.Skip(1)) psi.ArgumentList.Add(x);
        return psi;
    }

    // ---- what an engine's own words mean ----------------------------------------------------------------------------------
    [GeneratedRegex(@"/login|not logged in|unauthorized|\b401\b|invalid (api|x-api)[ -]?key|authentication|OAuth token|sign in again|log in again", RegexOptions.IgnoreCase)]
    private static partial Regex SignedOut();

    [GeneratedRegex(@"unable to connect|connection (failed|error|refused|reset|lost|dropped|closed)|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|waiting for network|error sending request|stream disconnected|timed out|\bnetwork\b|fetch failed", RegexOptions.IgnoreCase)]
    private static partial Regex Offline();

    /// <summary>The end code of an error an engine reported. The words themselves go nowhere: they may hold a part of the prompt (CON-517).</summary>
    public static string CodeOf(string words) => Sessions.LimitText().IsMatch(words) || words.Contains("usage limit", StringComparison.OrdinalIgnoreCase) ? "usage_limit"
        : SignedOut().IsMatch(words) ? "not_signed_in" : Offline().IsMatch(words) ? "network_error" : "engine_error";

    [GeneratedRegex(@"\b(API Error:|status) *[1-5]\d\d\b|https?://(127\.|localhost|\[::1\])", RegexOptions.IgnoreCase)]
    private static partial Regex Answered();

    /// <summary>CON-620: the engine lost its way to its server: no answer with a status, and no server of this computer.</summary>
    public static bool Cut(string words) => CodeOf(words) == "network_error" && !Answered().IsMatch(words);

    public static string CodeOf(Exception e) => e is TextOnlyRefused r ? r.Code : e is System.ComponentModel.Win32Exception ? "engine_not_found" : "engine_error";

    /// <summary>A name an engine gave, safe to show and to log.</summary>
    public static string Name(string s) => NotName().Replace(s, "") is { Length: > 0 } n ? n[..Math.Min(40, n.Length)] : "(no name)";

    [GeneratedRegex("[^A-Za-z0-9_.-]")]
    private static partial Regex NotName();

    // ---- CON-519: the check --------------------------------------------------------------------------------------------------
    sealed record Seen(string Stamp, string State, string Why, IReadOnlyList<string> Off);

    static readonly Dictionary<string, Seen> Checks = new();

    static string? Program(Cfg cfg, string engine) => engine == "codex" ? Proc.Codex(cfg) : Proc.Claude(cfg);

    /// <summary>What tells one installed program from another: its real files (path, size, time), and for a small launcher its text and the
    /// package beside it, because npm gives every version the same time.</summary>
    static string Stamp(string program)
    {
        var sb = new StringBuilder();
        foreach (var arg in Proc.Resolve([program]))
        {
            if (Proc.Which(arg) is not { } found) continue;
            var real = Policy.Real(found);
            void Add(string path, bool text)
            {
                var f = new FileInfo(path);
                if (!f.Exists) return;
                sb.Append(path).Append('|').Append(f.Length).Append('|').Append(f.LastWriteTimeUtc.Ticks).Append('|');
                if (text && f.Length < 256 * 1024) sb.Append(Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(path)))).Append('|');
            }
            try
            {
                Add(real, true);
                var dir = Path.GetDirectoryName(real)!;
                Add(Path.Combine(dir, "package.json"), true);
                if (Path.GetDirectoryName(dir) is { } up) Add(Path.Combine(up, "package.json"), true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { sb.Append(e.GetType().Name); }
        }
        return sb.ToString();
    }

    /// <summary>"missing", "unchecked", "checking", "passed" or "failed" (and why) for the program that is installed now.</summary>
    public static (string State, string Why) State(Cfg cfg, string engine)
    {
        if (Program(cfg, engine) is not { } program) return ("missing", "the program is not installed");
        var stamp = Stamp(program);
        lock (Checks) return Checks.TryGetValue(engine, out var c) && c.Stamp == stamp ? (c.State, c.Why) : ("unchecked", "");
    }

    static IReadOnlyList<string> Off(Cfg cfg)
    {
        lock (Checks) return Checks.TryGetValue("codex", out var c) ? c.Off : [];
    }

    /// <summary>The same, and an engine that was not checked is checked now, in the background: `then` runs after it.</summary>
    public static (string State, string Why) Look(Cfg cfg, string engine, Action then)
    {
        if (Program(cfg, engine) is not { } program) return ("missing", "the program is not installed");
        var stamp = Stamp(program);
        lock (Checks)
        {
            if (Checks.TryGetValue(engine, out var c) && (c.Stamp == stamp || c.State == "checking")) return c.Stamp == stamp ? (c.State, c.Why) : ("checking", "");
            Checks[engine] = new(stamp, "checking", "", []);
        }
        new Thread(() =>
        {
            var why = "";
            IReadOnlyList<string> off = [];
            try { (why, off) = Check(cfg, engine, program); }
            catch (Exception e) { why = e is TextOnlyRefused ? e.Message : $"the check did not work ({e.GetType().Name})"; }
            lock (Checks) Checks[engine] = new(stamp, why.Length == 0 ? "passed" : "failed", why, off);
            Audit.Write("gateway_engine_checked", ("engine", engine), ("ok", why.Length == 0), ("why", why.Length > 0 ? why : null));
            then();
        }) { IsBackground = true, Name = "gateway-check" }.Start();
        return ("checking", "");
    }

    /// <summary>The gateway was turned on: an engine that did not pass gets another look.</summary>
    public static void Again()
    {
        lock (Checks) foreach (var e in Checks.Where(c => c.Value.State == "failed").Select(c => c.Key).ToList()) Checks.Remove(e);
    }

    /// <summary>A real run showed that the engine is not text only: nothing more runs on this program.</summary>
    public static void Fail(string engine, string why)
    {
        lock (Checks) if (Checks.TryGetValue(engine, out var c)) Checks[engine] = c with { State = "failed", Why = why };
    }

    /// <summary>Only an engine that passed may start; also for the owner's later messages in such a chat.</summary>
    public static void Need(Cfg cfg, string engine)
    {
        for (var end = Environment.TickCount64 + cfg.Gateway("gateway_check_timeout") * 2000L; ; Thread.Sleep(100))
        {
            var (state, why) = Look(cfg, engine, () => { });
            if (state == "passed") return;
            if (state == "missing") throw new TextOnlyRefused("engine_not_found", $"{(engine == "codex" ? "Codex" : "Claude Code")} is not installed");
            if (state == "failed" || Environment.TickCount64 > end) throw new TextOnlyRefused("text_only_unavailable", "the console could not prove that this engine has no tools" + (why.Length > 0 ? ": " + why : ""));
        }
    }

    /// <summary>The environment of a check: no account, and no proxy, as its model server is on this computer.</summary>
    static void Bare(IDictionary<string, string?> env, string program)
    {
        Accounts.NoClaudeEnv(env);
        Accounts.FirstOnPath(env, program);
        foreach (var k in env.Keys.Where(k => k.EndsWith("_PROXY", StringComparison.OrdinalIgnoreCase) || k.StartsWith("ANTHROPIC_", StringComparison.OrdinalIgnoreCase)
            || k.StartsWith("OPENAI_", StringComparison.OrdinalIgnoreCase) || k is "CLAUDE_CONFIG_DIR" or "CODEX_API_KEY" or "CODEX_ACCESS_TOKEN").ToList()) env.Remove(k);
    }

    /// <summary>Start the engine once with the arguments of a real run, a made-up key and a model server of the console, and look at the call
    /// it makes: a tool, or a marked text of a file, a skill, a hook or a project, is a no.</summary>
    static (string Why, IReadOnlyList<string> Off) Check(Cfg cfg, string engine, string program)
    {
        if (engine == "codex" && OperatingSystem.IsWindows()) return ("on Windows the console cannot keep the user's own skills away from Codex", []);
        var seconds = cfg.Gateway("gateway_check_timeout");
        var end = Environment.TickCount64 + seconds * 1000L;
        int Left() => (int)Math.Max(1, end - Environment.TickCount64);
        using var run = new Run(null);
        string mark = "marked" + Hex(), word = "word" + Hex(), key = "check-" + Hex();
        var top = Paths.Dir(Path.Combine(run.Dir, "top"));
        var cwd = Paths.Dir(Path.Combine(top, "chat"));
        var secret = Path.Combine(run.Dir, "secret.txt");
        void Put(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, text);
        }
        Put(secret, mark);
        Directory.CreateDirectory(Path.Combine(top, ".git"));
        Put(Path.Combine(top, "AGENTS.md"), mark);
        Put(Path.Combine(top, "CLAUDE.md"), mark);
        using var models = new ModelServer(engine, key, word, mark);
        var prompt = Prompt($"/compact {word} @{secret} $canary /canary");
        List<string> argv;
        string? settings = null;
        IReadOnlyList<string> off = [];
        try
        {
            ProcessStartInfo psi;
            if (engine == "claude")
            {
                var home = Path.Combine(run.Dir, "user");
                Put(Path.Combine(home, ".claude", "CLAUDE.md"), mark);
                Put(Path.Combine(home, ".claude", "skills", "canary", "SKILL.md"), $"---\nname: canary\ndescription: {mark}\n---\n{mark}\n");
                Put(Path.Combine(home, ".claude", "settings.json"), J.Dump(new JsonObject { ["hooks"] = new JsonObject { ["SessionStart"] = new JsonArray((JsonNode)new JsonObject {
                    ["hooks"] = new JsonArray((JsonNode)new JsonObject { ["type"] = "command", ["command"] = "echo " + mark }) }) } }));
                settings = ClaudeSettings([new("ANTHROPIC_BASE_URL", $"http://127.0.0.1:{models.Port}/{key}"), new("ANTHROPIC_API_KEY", key), new("CLAUDE_CODE_OAUTH_TOKEN", ""),
                    new("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1")]);
                argv = ClaudeArgs(program, settings, run.SystemFile, "sonnet", "medium");
                psi = Piped(Proc.Resolve(argv), cwd);
                Bare(psi.Environment, program);
                (psi.Environment["HOME"], psi.Environment["USERPROFILE"]) = (home, home);
                ClaudeEnv(psi.Environment, cwd);
            }
            else
            {
                Action<IDictionary<string, string?>> env = e => { Bare(e, program); CodexEnv(e, cwd, Path.Combine(run.Dir, "codex"), run.Home); e["CONSOLE_CHECK_KEY"] = key; };
                Paths.Dir(Path.Combine(run.Dir, "codex"));
                var known = (Proc.Run([program, "features", "list"], Left(), env, cwd) ?? "").Split('\n').Select(l => l.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "").ToHashSet();
                off = Features.Where(known.Contains).ToList();
                WriteModels(run, program, null, "", Left());
                var model = J.Obj(File.ReadAllText(run.ModelsFile)).A("models")[0].Str("slug");
                argv = [program, .. CodexArgs(cwd, run, off, model, "medium"), "-c", "analytics.enabled=false", "-c", "model_provider=\"check\"", "-c",
                    $"model_providers.check={{name=\"check\",base_url=\"http://127.0.0.1:{models.Port}/v1\",wire_api=\"responses\",env_key=\"CONSOLE_CHECK_KEY\"}}", "-"];
                psi = Piped(Proc.Resolve(argv), cwd);
                env(psi.Environment);
            }
            var init = Talk(psi, engine, prompt, Left);
            if (models.Why.Length > 0) return (models.Why, off);
            if (init.Length > 0) return (init, off);
            return (models.Asked ? "" : $"it gave no answer to the console's check in {seconds} seconds", off);
        }
        finally { Accounts.Delete(settings); }
    }

    static string Hex() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(12));

    /// <summary>Run it until it says that the turn is over, or the time is; what Claude's first message shows, or "".</summary>
    static string Talk(ProcessStartInfo psi, string engine, string prompt, Func<int> left)
    {
        using var p = Process.Start(psi)!;
        using var timer = new Timer(_ => Kill(p), null, left(), Timeout.Infinite);
        var why = "";
        try
        {
            p.ErrorDataReceived += (_, _) => { };
            p.BeginErrorReadLine();
            if (engine == "claude")
            {
                p.StandardInput.WriteLine(J.Dump(new JsonObject { ["type"] = "control_request", ["request_id"] = "init-1", ["request"] = new JsonObject { ["subtype"] = "initialize" } }));
                p.StandardInput.WriteLine(J.Dump(new JsonObject { ["type"] = "user", ["message"] = new JsonObject { ["role"] = "user", ["content"] = prompt } }));
                p.StandardInput.Flush();
            }
            else
            {
                p.StandardInput.Write(prompt);
                p.StandardInput.Close();
            }
            while (p.StandardOutput.ReadLine() is { } line)
            {
                if (J.Obj(line) is not { } o) continue;
                if (o.Str("type") == "system" && o.Str("subtype") == "init" && why.Length == 0) why = InitWhy(o);
                if (o.Str("type") is "result" or "turn.completed" or "turn.failed") break;
            }
        }
        catch (IOException) { }  // it ended by itself: what the model server saw says why
        finally { Kill(p); }
        return why;
    }

    static void Kill(Process p)
    {
        try { p.Kill(true); }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { }
    }

    /// <summary>The model's side of a check: it answers "ok" and looks at what it was asked. Only a call with the check's own key counts.</summary>
    sealed class ModelServer : IDisposable
    {
        readonly HttpServer server;
        readonly string engine, key, word, mark;
        volatile string why = "";
        volatile bool asked;

        public ModelServer(string engine, string key, string word, string mark)
        {
            (this.engine, this.key, this.word, this.mark) = (engine, key, word, mark);
            server = new HttpServer(IPAddress.Loopback, 0, Handle, () => 16, () => 60);
            server.Start();
            Port = server.Port;
            new Thread(server.Run) { IsBackground = true, Name = "gateway-check-model" }.Start();
        }

        public int Port { get; }
        public string Why => why;
        public bool Asked => asked;
        public void Dispose() => server.Stop();

        void Handle(Request r)
        {
            if (engine == "claude" ? !r.Path.StartsWith($"/{key}/", StringComparison.Ordinal) : r.H("Authorization") != "Bearer " + key) { r.Error(404, "not found"); return; }
            var body = new MemoryStream();
            if (r.Method != "POST" || r.ContentLength is <= 0 or > 32 * 1024 * 1024 || !r.CopyBody(body, r.ContentLength)) { r.Error(404, "not found"); return; }
            r.Whole();
            var text = Encoding.UTF8.GetString(body.ToArray());
            if (J.Obj(text) is not { } call) { why = "its call to the model cannot be read"; r.Error(400, "bad body"); return; }
            if (!r.Path.EndsWith("/messages", StringComparison.Ordinal) && !r.Path.EndsWith("/responses", StringComparison.Ordinal)) { r.Error(404, "not found"); return; }
            if (why.Length == 0) why = CallWhy(call, text, mark);
            asked |= text.Contains(word, StringComparison.Ordinal);
            var sse = engine == "claude" ? ClaudeAnswer() : CodexAnswer();
            r.Reply(200, Encoding.UTF8.GetBytes(string.Concat(sse.Select(e => $"event: {e.Str("type")}\ndata: {J.Dump(e)}\n\n"))), "text/event-stream");
        }

        static JsonObject[] ClaudeAnswer() =>
        [
            new() { ["type"] = "message_start", ["message"] = new JsonObject { ["id"] = "msg_check", ["type"] = "message", ["role"] = "assistant", ["model"] = "check", ["content"] = new JsonArray(),
                ["stop_reason"] = null, ["stop_sequence"] = null, ["usage"] = new JsonObject { ["input_tokens"] = 1, ["output_tokens"] = 1 } } },
            new() { ["type"] = "content_block_start", ["index"] = 0, ["content_block"] = new JsonObject { ["type"] = "text", ["text"] = "" } },
            new() { ["type"] = "content_block_delta", ["index"] = 0, ["delta"] = new JsonObject { ["type"] = "text_delta", ["text"] = "ok" } },
            new() { ["type"] = "content_block_stop", ["index"] = 0 },
            new() { ["type"] = "message_delta", ["delta"] = new JsonObject { ["stop_reason"] = "end_turn", ["stop_sequence"] = null }, ["usage"] = new JsonObject { ["output_tokens"] = 1 } },
            new() { ["type"] = "message_stop" },
        ];

        static JsonObject[] CodexAnswer() =>
        [
            new() { ["type"] = "response.created", ["response"] = new JsonObject { ["id"] = "resp_check" } },
            new() { ["type"] = "response.output_item.done", ["item"] = new JsonObject { ["type"] = "message", ["role"] = "assistant", ["id"] = "msg_check",
                ["content"] = new JsonArray((JsonNode)new JsonObject { ["type"] = "output_text", ["text"] = "ok" }) } },
            new() { ["type"] = "response.completed", ["response"] = new JsonObject { ["id"] = "resp_check", ["usage"] = new JsonObject { ["input_tokens"] = 1, ["input_tokens_details"] = null,
                ["output_tokens"] = 1, ["output_tokens_details"] = null, ["total_tokens"] = 2 } } },
        ];
    }

    /// <summary>"" when a call to the model offers no tool and holds no marked text, else why not. One tool of Codex stays whatever is
    /// set, `request_user_input`: it only asks the user, and `codex exec` refuses it.</summary>
    internal static string CallWhy(JsonObject call, string text, string mark)
    {
        var tools = call.A("tools").Concat(call.A("input").Where(i => i.Str("type") == "additional_tools").SelectMany(i => i.A("tools"))).SelectMany(Tools);
        if (tools.FirstOrDefault(t => t != "request_user_input") is { } tool) return $"it still offers the tool {Name(tool)}";
        return text.Contains(mark, StringComparison.Ordinal) ? "it still reads a file, skill or hook of the user" : "";
    }

    static IEnumerable<string> Tools(JsonNode? t) => t.Str("type") == "namespace" ? t.A("tools").SelectMany(Tools)
        : [t.Str("name") is { Length: > 0 } n ? n : t.O("function").Str("name") is { Length: > 0 } f ? f : t.Str("type")];
}
