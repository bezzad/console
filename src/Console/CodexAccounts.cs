using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-62..65: the Codex accounts. "pc" is the PC's own `codex login`; a named account is a 0700 folder in the
/// console's folder, used as CODEX_HOME. It holds the account's own sign-in (auth.json, written and refreshed by Codex
/// itself) and links to every other entry of the PC's Codex folder, so sessions, history and settings stay shared and
/// a thread goes on on any account. The store keeps only the name, display name, note and date.</summary>
static partial class CodexAccounts
{
    public const string PC = Accounts.PC;
    // never linked: the account's own sign-in, and its models list (CON-279: it carries the account and the Codex version
    // that wrote it; a cache of another Codex version or account stops `codex exec` from reading it)
    static readonly string[] Own = ["auth.json", "auth.json.lock", "auth.lock", "models_cache.json"];

    [GeneratedRegex(@"\x1b\[[0-9;]*m")]
    private static partial Regex Ansi();

    [GeneratedRegex(@"https://\S+")]
    private static partial Regex UrlRe();

    [GeneratedRegex(@"^\s*([A-Z0-9]{4,}-[A-Z0-9]{4,})\s*$", RegexOptions.Multiline)]
    private static partial Regex CodeRe();

    /// <summary>The PC's own Codex folder.</summary>
    public static string PcHome => Environment.GetEnvironmentVariable("CODEX_HOME") is { Length: > 0 } h ? h : Path.Combine(Paths.User, ".codex");

    static string Root => Path.Combine(Paths.Home, "codex");
    public static string Home(string name) => Path.Combine(Root, name);

    /// <summary>[{name, label, added, note, plan_end, plan_repeat, has_plan, ready}]; pc first. ready: its folder has a sign-in.</summary>
    public static JsonArray List()
    {
        var res = new JsonArray((JsonNode)new JsonObject { ["name"] = PC, ["label"] = PC, ["added"] = "", ["note"] = "this PC's own codex login", ["ready"] = true });
        foreach (var (name, v) in Store.Doc.O("codex_accounts").OrderBy(kv => kv.Key, StringComparer.Ordinal))
            res.Add((JsonNode)new JsonObject
            {
                ["name"] = name, ["label"] = v.Str("label") is { Length: > 0 } l ? l : name, ["added"] = v.Str("added"), ["note"] = v.Str("note"),
                ["plan_end"] = v.Str("plan_end"), ["plan_repeat"] = v.Str("plan_repeat"),  // CON-447
                ["has_plan"] = !ByKey(name),
                ["suspended"] = v.Bool("suspended"), ["signed_out"] = AccountGate.Refused("codex", name),  // CON-499, CON-562
                ["ready"] = File.Exists(Path.Combine(Home(name), "auth.json")),
            });
        return res;
    }

    /// <summary>CON-450: whether an account is signed in with an API key (no plan), as Codex tells it from its own auth.json:
    /// the mode, or in an older file a key that is there. Only this yes or no leaves the file.</summary>
    public static bool ByKey(string name)
    {
        try
        {
            var auth = J.Obj(File.ReadAllText(Path.Combine(Home(name), "auth.json")));
            return auth.Str("auth_mode") is { Length: > 0 } mode ? mode == "apikey" : auth.Str("OPENAI_API_KEY").Length > 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>What Codex last read from OpenAI for this sign-in (its models_cache.json).</summary>
    static JsonObject Cached(string name) => J.Obj(Net.ReadOr(Path.Combine(name == PC ? PcHome : Home(name), "models_cache.json"))) ?? new JsonObject();

    /// <summary>When OpenAI last confirmed that list, in seconds; 0 when the file does not say it.</summary>
    static long Confirmed(JsonObject cached) => cached.Str("fetched_at") is { Length: >= 19 } s && DateTimeOffset.TryParseExact(s[..19], "yyyy-MM-dd'T'HH:mm:ss",
        System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at) ? at.ToUnixTimeSeconds() : 0;

    public static long ListedAt(string name) => Confirmed(Cached(name));

    /// <summary>CON-290: the GPT models the signed-in Codex accounts offer, each once: the list last read from each (CON-551), then
    /// what Codex itself got later, or before the first read; the listed ones only, in Codex's order.</summary>
    public static List<string> Offered(JsonObject? efforts = null, string? account = null)
    {
        var res = new List<string>();
        foreach (var a in List().Where(a => a.Bool("ready") && (account == null || a.Str("name") == account)))
        {
            var rows = ModelCatalog.Rows("codex", a.Str("name"));
            foreach (var m in rows.Where(m => !res.Contains(m.Str("id"))))
            {
                res.Add(m.Str("id"));
                if (efforts == null) continue;
                var known = new JsonObject();
                foreach (var k in new[] { "default", "levels" }) if (m[k] is { } v) known[k] = v.DeepClone();
                if (known.Count > 0) efforts[m.Str("id")] = known;
            }
            var cached = Cached(a.Str("name"));
            if (rows.Count > 0 && Confirmed(cached) <= ModelCatalog.ReadAt("codex", a.Str("name"))) continue;
            foreach (var m in cached.A("models"))
            {
                var s = m.Str("slug");
                if (m.Str("visibility") != "list" || !ModelName().IsMatch(s) || res.Contains(s)) continue;
                res.Add(s);
                if (efforts == null) continue;
                // CON-352: expose only the level names, in gauge order, never the rest of the cache.
                var info = new JsonObject();
                var def = m.Str("default_reasoning_level");
                if (Accounts.CodexLevels.Contains(def)) info["default"] = def;
                if (m is JsonObject obj && obj["supported_reasoning_levels"] is JsonArray levels)
                    info["levels"] = J.Arr(Accounts.CodexLevels.Intersect(levels.Select(x => x.Str("effort"))));
                if (info.Count > 0) efforts[s] = info;
            }
        }
        return res;
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$")]
    private static partial System.Text.RegularExpressions.Regex ModelName();

    public static bool Exists(string? name) => name == PC || (name != null && Store.Doc.O("codex_accounts").ContainsKey(name));

    /// <summary>The Codex account of new chats: the saved one when it still exists, else another one that may get work, else pc.</summary>
    public static string Default(Cfg cfg) => cfg.Raw.Str("default_codex_account", PC) is var n && Exists(n) ? n : AccountGate.Next(cfg, "codex") ?? PC;

    public static void SetDefault(string name, string by = "chat")
    {
        if (!Exists(name) || Accounts.Suspended("codex", name)) return;  // CON-497
        var cfg = Cfg.Load();
        if (Default(cfg) == name && cfg.Raw.Str("main_engine", "claude") == "codex") return;
        Cfg.Set(c => { c["default_codex_account"] = name; c["main_engine"] = "codex"; });  // CON-321: the one default
        Audit.Write("settings_changed", ("user", by), ("default_codex_account", name), ("main_engine", "codex"));
    }

    /// <summary>CON-64: the Codex account a session last ran on, while it still exists; else null (the default one).</summary>
    public static string? Of(string? sid) =>
        sid != null && Store.Doc.O("session_codex_accounts").Str(sid) is { Length: > 0 } a && Exists(a) ? a : null;

    public static void SetOf(string? sid, string name)
    {
        if (sid == null || Store.Doc.O("session_codex_accounts").Str(sid) == name) return;
        Store.Update(d => ((JsonObject)d["session_codex_accounts"]!)[sid] = name);
    }

    static void CheckNew(string name)
    {
        if (!Accounts.ValidName(name) || name == PC) throw new ArgumentException("name: letters, digits, _ . - (1-40), not 'pc'");
        if (Exists(name)) throw new ArgumentException($"there is already a Codex account {name}");
    }

    static void Save(string name, string label, string note)
    {
        CodexUsage.Forget(name);  // CON-299: a new sign-in never shows an older read
        Store.Update(d =>
        {
            var old = d.O("codex_accounts").O(name);
            var made = new JsonObject
            {
                ["added"] = DateTime.Now.ToString("yyyy-MM-dd"), ["note"] = Cut(note.Trim(), 200), ["label"] = Clean(label),
                ["plan_end"] = old.Str("plan_end"), ["plan_repeat"] = old.Str("plan_repeat"),  // CON-447: a new sign-in keeps them
            };
            if (old.Bool("suspended")) made["suspended"] = true;  // CON-497
            ((JsonObject)d["codex_accounts"]!)[name] = made;
        });
    }

    static string Clean(string? label) => Cut(string.Join(' ', (label ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), 80);
    static string Cut(string? s, int n) => (s ?? "").Length > n ? s![..n] : s ?? "";

    /// <summary>A fresh folder for a new account (an old half-made one is wiped first), linked to the PC's files.</summary>
    static string Fresh(string name)
    {
        Wipe(name);
        Paths.Dir(Root);
        Link(Paths.Dir(Home(name)));
        return Home(name);
    }

    /// <summary>Link every entry of the PC's Codex folder that the account folder lacks (but its own sign-in), so a newer
    /// Codex file is shared too. Before every run.</summary>
    static void Link(string home)
    {
        var cache = Path.Combine(home, "models_cache.json");  // CON-279: a link from an older console goes
        if (new FileInfo(cache).LinkTarget != null) try { File.Delete(cache); } catch (IOException) { }

        if (!Directory.Exists(PcHome)) return;
        foreach (var src in Directory.EnumerateFileSystemEntries(PcHome))
        {
            var n = Path.GetFileName(src);
            var dst = Path.Combine(home, n);
            if (Own.Contains(n) || File.Exists(dst) || Directory.Exists(dst) || new FileInfo(dst).LinkTarget != null) continue;
            try
            {
                if (Directory.Exists(src)) Directory.CreateSymbolicLink(dst, src);
                else File.CreateSymbolicLink(dst, src);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>Delete an account's folder: a link is removed, never followed (the PC's files stay).</summary>
    static void Wipe(string name)
    {
        CodexUsage.Forget(name);  // CON-299
        var home = Home(name);
        if (!Directory.Exists(home)) return;
        foreach (var p in Directory.EnumerateFileSystemEntries(home))
        {
            try
            {
                var fi = new FileInfo(p);
                if (fi.LinkTarget != null || !Directory.Exists(p)) File.Delete(p);
                else Directory.Delete(p, true);  // a real folder Codex made inside: links in it are removed, not followed
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        try { Directory.Delete(home); } catch (IOException) { }
    }

    /// <summary>The environment of a Codex run on an account (no Claude token at all), and the extra argv: a named
    /// account runs in its own folder and keeps its sign-in in a file there.</summary>
    public static IEnumerable<string> Env(IDictionary<string, string?> env, string account)
    {
        Accounts.NoClaudeEnv(env);
        if (account == PC) return [];
        var home = Home(account);
        if (Exists(account)) Link(Paths.Dir(home));  // CON-559: a deleted account's folder is not there, so Codex refuses to run: never the PC's sign-in
        env["CODEX_HOME"] = home;
        return ["-c", "cli_auth_credentials_store=\"file\""];
    }

    /// <summary>CON-278: the model provider of the Codex folder (its config.toml) when it is a local gateway on this PC
    /// (a loopback base_url, for example a cost proxy on 127.0.0.1:8787) that does not answer now: "name (host:port)".
    /// Null when Codex's own provider is used or the gateway answers.</summary>
    public static string? DeadGateway(string home, int ms = 400)
    {
        string text;
        try { text = File.ReadAllText(Path.Combine(home, "config.toml")); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        string? provider = null, table = null, url = null;
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.StartsWith('[')) { table = line.Trim('[', ']', ' '); continue; }
            var eq = line.IndexOf('=');
            if (line.StartsWith('#') || eq < 0) continue;
            var (k, v) = (line[..eq].Trim(), line[(eq + 1)..].Trim());
            var hash = v.StartsWith('"') ? v.IndexOf('"', 1) : -1;
            v = hash > 0 ? v[1..hash] : v.Split('#')[0].Trim().Trim('"');
            if (table == null && k == "model_provider") provider = v;
            else if (provider != null && table == $"model_providers.{provider}" && k == "base_url") url = v;
        }
        if (provider == null || url == null || !Uri.TryCreate(url, UriKind.Absolute, out var u) || !u.IsLoopback) return null;
        try
        {
            using var tcp = new System.Net.Sockets.TcpClient();
            if (tcp.ConnectAsync(u.Host, u.Port).Wait(ms) && tcp.Connected) return null;
        }
        catch (Exception e) when (e is AggregateException or System.Net.Sockets.SocketException) { }
        return $"{provider} ({u.Host}:{u.Port})";
    }

    static ProcessStartInfo LoginPsi(Cfg cfg, string home, params string[] args)
    {
        var codex = cfg.Codex;
        var psi = Proc.Info([codex, "login", "-c", "cli_auth_credentials_store=\"file\"", .. args]);  // CON-84
        psi.RedirectStandardInput = psi.RedirectStandardOutput = psi.RedirectStandardError = true;
        Accounts.CodexEnv(psi.Environment, codex);  // CON-81
        psi.Environment["CODEX_HOME"] = home;
        psi.Environment["NO_COLOR"] = "1";
        return psi;
    }

    /// <summary>CON-63: an account signed in with an API key (to Codex on stdin only). Saved only when it worked.</summary>
    public static void AddKey(Cfg cfg, string name, string key, string label = "", string note = "")
    {
        CheckNew(name);
        key = (key ?? "").Trim();
        if (key.Length < 8 || key.Any(char.IsWhiteSpace)) throw new ArgumentException("key: paste the API key");
        var home = Fresh(name);
        string err;
        int code;
        try
        {
            using var p = Process.Start(LoginPsi(cfg, home, "--with-api-key"))!;
            p.StandardInput.Write(key);
            p.StandardInput.Close();
            var o = p.StandardOutput.ReadToEndAsync();
            var e = p.StandardError.ReadToEndAsync();
            if (!p.WaitForExit(60000)) { try { p.Kill(true); } catch (InvalidOperationException) { } }
            code = p.HasExited ? p.ExitCode : -1;
            err = Ansi().Replace((e.Wait(2000) ? e.Result : "") + (o.Wait(2000) ? o.Result : ""), "").Trim();
        }
        catch (System.ComponentModel.Win32Exception e) { Wipe(name); throw new ArgumentException($"cannot start codex: {e.Message}"); }
        if (code != 0 || !File.Exists(Path.Combine(home, "auth.json")))
        {
            Wipe(name);
            throw new ArgumentException($"codex login failed: {Cut(err.Split('\n').LastOrDefault(l => l.Trim().Length > 0)?.Trim(), 300)}");
        }
        Save(name, label, note);
    }

    // ---- CON-63: sign in with ChatGPT (device code) ---------------------------------------------------------------------
    sealed class Login
    {
        public required Process Proc;
        public string State = "waiting", Url = "", Code = "", Error = "";
        public readonly List<string> Lines = new();
    }

    static readonly Dictionary<string, Login> Logins = new();

    /// <summary>Start `codex login --device-auth` in a new folder; returns {url, code} once Codex printed them. The
    /// account is saved when Codex ends well (it waits up to its own 15 minutes).</summary>
    public static JsonObject StartLogin(Cfg cfg, string name, string label, string note, string by)
    {
        CheckNew(name);
        lock (Logins)
        {
            if (Logins.Remove(name, out var old)) Kill(old);
        }
        var home = Fresh(name);
        Process p;
        try { p = Process.Start(LoginPsi(cfg, home, "--device-auth"))!; }
        catch (System.ComponentModel.Win32Exception e) { Wipe(name); throw new ArgumentException($"cannot start codex: {e.Message}"); }
        p.StandardInput.Close();
        var l = new Login { Proc = p };
        lock (Logins) Logins[name] = l;
        var got = new ManualResetEventSlim();
        void Read(StreamReader r)
        {
            string? line;
            while ((line = r.ReadLine()) != null)
            {
                line = Ansi().Replace(line, "");
                lock (l)
                {
                    l.Lines.Add(line);
                    if (l.Url.Length == 0 && UrlRe().Match(line) is { Success: true } u) l.Url = u.Value.TrimEnd('.', ',', ')');
                    if (l.Code.Length == 0 && CodeRe().Match(line) is { Success: true } c) l.Code = c.Groups[1].Value;
                    if (l.Url.Length > 0 && l.Code.Length > 0) got.Set();
                }
            }
        }
        var outT = new Thread(() => Read(p.StandardOutput)) { IsBackground = true, Name = "codex-login" };
        var errT = new Thread(() => Read(p.StandardError)) { IsBackground = true, Name = "codex-login-err" };
        outT.Start();
        errT.Start();
        new Thread(() =>
        {
            if (!p.WaitForExit(16 * 60 * 1000)) { try { p.Kill(true); } catch (InvalidOperationException) { } p.WaitForExit(); }
            outT.Join(2000);
            errT.Join(2000);
            got.Set();
            lock (Logins) if (!Logins.TryGetValue(name, out var cur) || cur != l) return;  // cancelled or started again
            var ok = p.ExitCode == 0 && File.Exists(Path.Combine(home, "auth.json"));
            if (ok)
            {
                var first = SignIn.DefaultIsOut(Cfg.Load());
                Save(name, label, note);  // saved (or wiped) before the page hears the end
                if (first) SetDefault(name, by);  // CON-459
                Threads.AccountsChanged();
            }
            else Wipe(name);
            lock (l)
            {
                l.State = ok ? "done" : "failed";
                if (!ok) l.Error = l.Lines.LastOrDefault(x => x.Trim().Length > 0)?.Trim() ?? $"exit {p.ExitCode}";
            }
            Audit.Write(ok ? "codex_account_added" : "codex_login_failed", ("user", by), ("name", name), ("way", "chatgpt"));
        }) { IsBackground = true, Name = "codex-login-wait" }.Start();
        got.Wait(TimeSpan.FromSeconds(30));
        return LoginJson(name);
    }

    /// <summary>{state: waiting|done|failed|none, url, code, error}.</summary>
    public static JsonObject LoginJson(string name)
    {
        Login? l;
        lock (Logins) Logins.TryGetValue(name, out l);
        if (l == null) return new JsonObject { ["state"] = "none" };
        lock (l)
        {
            var state = l.State == "waiting" && (l.Url.Length == 0 || l.Code.Length == 0) && l.Proc.HasExited ? "failed" : l.State;
            return new JsonObject { ["state"] = state, ["url"] = l.Url, ["code"] = l.Code, ["error"] = Cut(l.Error, 300) };
        }
    }

    public static void CancelLogin(string name)
    {
        Login? l;
        lock (Logins) Logins.Remove(name, out l);
        if (l == null) return;
        Kill(l);
        if (!Store.Doc.O("codex_accounts").ContainsKey(name)) Wipe(name);
    }

    static void Kill(Login l)
    {
        try { if (!l.Proc.HasExited) l.Proc.Kill(true); } catch (InvalidOperationException) { }
    }

    /// <summary>CON-63 on the PC: the device-code sign-in on this terminal (Codex prints the address and code itself).</summary>
    public static int LoginHere(Cfg cfg, string name, string label, string note)
    {
        CheckNew(name);
        var home = Fresh(name);
        var psi = LoginPsi(cfg, home, "--device-auth");
        (psi.RedirectStandardInput, psi.RedirectStandardOutput, psi.RedirectStandardError) = (false, false, false);
        psi.CreateNoWindow = false;  // on this terminal
        psi.Environment.Remove("NO_COLOR");
        int code;
        try
        {
            using var p = Process.Start(psi)!;
            p.WaitForExit();
            code = p.ExitCode;
        }
        catch (System.ComponentModel.Win32Exception e) { Wipe(name); throw new ArgumentException($"cannot start codex: {e.Message}"); }
        if (code != 0 || !File.Exists(Path.Combine(home, "auth.json"))) { Wipe(name); return code == 0 ? 1 : code; }
        Save(name, label, note);
        return 0;
    }

    /// <summary>CON-65: change the display name and note (null = keep).</summary>
    public static void Edit(string name, string? label, string? note, string? planEnd = null, string? planRepeat = null)
    {
        if (name == PC || !Exists(name)) throw new ArgumentException($"no Codex account {name} to edit");
        Accounts.CheckPlan(planEnd, planRepeat);
        Store.Update(d =>
        {
            var a = (JsonObject)((JsonObject)d["codex_accounts"]!)[name]!;
            if (label != null) a["label"] = Clean(label);
            if (note != null) a["note"] = Cut(note.Trim(), 200);
            Accounts.SetPlan(a, planEnd, planRepeat);
        });
    }

    /// <summary>CON-65: forget the account and delete its own folder (links removed, the PC's files stay).</summary>
    public static bool Remove(string name)
    {
        if (!Accounts.ValidName(name) || name == PC) return false;
        CancelLogin(name);
        if (!Exists(name)) return false;
        Store.Update(d => ((JsonObject)d["codex_accounts"]!).Remove(name));
        ModelCatalog.Forget("codex", name);
        Wipe(name);
        AccountGate.Forget("codex", name);
        // CON-559: another Codex account takes its place; CON-321: with none, Claude's default is the one default again
        var cfg = Cfg.Load();
        if (cfg.Raw.Str("default_codex_account") == name)
        {
            var next = AccountGate.Next(cfg, "codex");
            Cfg.Set(c => { c["default_codex_account"] = next ?? PC; if (next == null) c["main_engine"] = "claude"; });
        }
        return true;
    }
}
