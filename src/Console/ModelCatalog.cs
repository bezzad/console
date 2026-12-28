using System.Collections.Concurrent;
using System.ComponentModel;
using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-552, CON-554: when a list is read again, and what an answer changes. Pure: the time and the answers are given.</summary>
public static class ModelPolicy
{
    /// <summary>Is a list due? `at`: its last good read, `tried`: the last try (0: never), all in seconds. A time after now is a wrong clock.</summary>
    public static bool Due(long at, long tried, long now, long every, long retry) =>
        every > 0 && (at > now || now - at >= every) && (tried > now || now - tried >= retry);

    /// <summary>The kept rows after a good answer: its rows in its order, then the kept ones it misses, until they were missing `reads` times in a row.</summary>
    public static JsonArray Merge(JsonArray kept, JsonArray got, int reads)
    {
        var res = (JsonArray)got.DeepClone();
        var ids = got.Select(x => x.Str("id")).ToHashSet();
        foreach (var old in kept.OfType<JsonObject>().Where(x => !ids.Contains(x.Str("id"))))
        {
            var missed = old.Long("missed") + 1;
            if (missed >= reads) continue;
            var row = (JsonObject)old.DeepClone();
            row["missed"] = missed;
            res.Add((JsonNode)row);
        }
        return res;
    }

    /// <summary>Claude gives only its aliases, and no error, when it has not got the rest: no full name any more is not an answer.</summary>
    public static bool Partial(JsonArray kept, JsonArray got) => kept.Any(Full) && !got.Any(Full);

    static bool Full(JsonNode? row) => row.Str("id").StartsWith("claude-", StringComparison.Ordinal);

    /// <summary>Whether Claude's `account` says that somebody is signed in. An e-mail alone may be left from before.</summary>
    public static bool SignedIn(JsonObject account)
    {
        static bool Real(string s) => s is not ("" or "none");
        var source = account.Str("tokenSource");
        return account.Str("apiProvider") is not ("" or "firstParty") || Real(source) || Real(account.Str("apiKeySource"))
            || (source.Length == 0 && account.Str("subscriptionType").Length > 0);
    }
}

/// <summary>CON-551 to CON-555: the models each account has, as its own program says: `model/list` of `codex app-server`, and the
/// `initialize` answer of `claude`. Never a message to a model. Kept in the store's "model_catalog": engine → account → {at: the last
/// good read, tried, error, models: [{id, name, full?, levels?, default?, missed?}]}.</summary>
static partial class ModelCatalog
{
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:\[\]-]{0,79}\z")]
    private static partial Regex SafeId();

    static readonly object Gate = new();
    static readonly AutoResetEvent Signal = new(false);
    static readonly ConcurrentDictionary<string, int> Gen = new();  // a new sign-in or a removed account: a late answer is dropped
    static bool running, everyone, again;
    static int done, total;

    sealed record Job(string Engine, string Account);

    static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    static JsonObject Error(string code) => new() { ["error"] = code };

    // ---- when (CON-552, CON-553) ---------------------------------------------------------------------------------------
    /// <summary>A setting changed: look at once.</summary>
    public static void Wake() => Signal.Set();

    public static void Loop()
    {
        while (true)
        {
            try
            {
                Signal.WaitOne(TimeSpan.FromSeconds(Cfg.Load().ModelsRefreshCheck));
                var cfg = Cfg.Load();
                if (cfg.Enabled) Start(cfg, false, "auto");
            }
            catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException) { Health.Error($"model lists: {e.Message}"); Thread.Sleep(60_000); }
        }
    }

    /// <summary>Read the accounts that are due, or everyone. One run at a time: a press during the daily run comes after it.</summary>
    public static void Start(Cfg cfg, bool all, string by)
    {
        List<Job> jobs;
        lock (Gate)
        {
            if (running) { again |= all && !everyone; return; }
            jobs = Jobs(cfg, all);
            if (jobs.Count == 0) return;
            (running, everyone, done, total) = (true, all, 0, jobs.Count);
        }
        new Thread(() => Run(jobs, by)) { IsBackground = true, Name = "models" }.Start();
    }

    static void Run(List<Job> jobs, string by)
    {
        while (true)
        {
            var cfg = Cfg.Load();
            var failed = 0;
            // both engines at once, the accounts of one after another
            Parallel.ForEach(jobs.GroupBy(j => j.Engine).ToList(), list =>
            {
                foreach (var job in list)
                {
                    try { if (!Read(cfg, job)) Interlocked.Increment(ref failed); }
                    catch (Exception e) { Interlocked.Increment(ref failed); Health.Error($"models of {job.Engine} {job.Account}: {e.GetType().Name}"); }
                    lock (Gate) done++;
                }
            });
            Audit.Write("models_read", ("user", by), ("accounts", jobs.Count), ("failed", failed));
            lock (Gate)
            {
                if (again) jobs = Jobs(cfg, true);
                if (!again || jobs.Count == 0) { (running, again) = (false, false); return; }
                (everyone, again, done, total) = (true, false, 0, jobs.Count);
            }
        }
    }

    static List<Job> Jobs(Cfg cfg, bool all)
    {
        var res = new List<Job>();
        var off = cfg.Raw.Strings("engines_off");
        var signed = SignIn.Json(cfg);
        foreach (var engine in new[] { "claude", "codex" })
        {
            if (off.Contains(engine) || Proc.Which(engine == "codex" ? cfg.Codex : cfg.Claude) == null) continue;
            foreach (var a in Listed(engine).Where(a => !a.Bool("suspended") && a.Bool("ready", true)))
            {
                var name = a.Str("name");
                if (name == Accounts.PC && !signed.Bool(engine, true)) continue;  // nobody is signed in on this computer
                var e = Entry(engine, name);
                if (all || ModelPolicy.Due(e.Long("at"), e.Long("tried"), Now, cfg.ModelsRefreshHours * 3600L, cfg.ModelsRefreshRetry)) res.Add(new(engine, name));
            }
        }
        return res;
    }

    static IEnumerable<JsonObject> Listed(string engine) => (engine == "codex" ? CodexAccounts.List() : Accounts.List()).OfType<JsonObject>();

    // ---- one account (CON-551, CON-554) --------------------------------------------------------------------------------
    static bool Read(Cfg cfg, Job job)
    {
        var (engine, account) = job;
        var key = engine + "/" + account;
        var gen = Gen.GetValueOrDefault(key);
        var got = engine == "codex" ? AskCodex(cfg, account) : AskClaude(cfg, account);
        var why = got.Str("error");
        if (why.Length == 0 && got.A("models").Count == 0) why = "empty";
        Store.Update(d =>
        {
            if (Gen.GetValueOrDefault(key) != gen || Listed(engine).All(a => a.Str("name") != account)) return;
            var all = (JsonObject)d["model_catalog"]!;
            if (all[engine] is not JsonObject part) all[engine] = part = new JsonObject();
            if (part[account] is not JsonObject e) part[account] = e = new JsonObject();
            if (why.Length == 0 && engine == "claude" && e.Long("at") > 0 && ModelPolicy.Partial(e.A("models"), got.A("models"))) why = "partial";
            e["tried"] = Now;
            e.Remove("error");
            if (why.Length > 0) { e["error"] = why; return; }  // the last good list stays
            e["at"] = Now;
            e["models"] = ModelPolicy.Merge(e.A("models"), got.A("models"), engine == "codex" ? 1 : cfg.ModelsMissingReads);
        });
        if (why.Length > 0) return false;
        foreach (var m in got.A("models")) if (m.Str("full") is { Length: > 0 } full) ModelNames.Learn(m.Str("id"), full);  // CON-443
        return true;
    }

    /// <summary>One row of a list; null for a name that is not safe to run. Levels: only names the gauge knows, in its order.</summary>
    static JsonObject? Row(string id, string name, string[] gauge, IEnumerable<string>? levels)
    {
        if (id == "default" || !SafeId().IsMatch(id)) return null;
        name = string.Concat(name.Where(c => !char.IsControl(c))).Trim();
        var row = new JsonObject { ["id"] = id, ["name"] = name.Length > 60 ? name[..60] : name };
        if (levels != null) row["levels"] = J.Arr(gauge.Intersect(levels));
        return row;
    }

    /// <summary>Every page of `model/list`. Codex gives an old list, or the one in the program, with no error when its server does not
    /// answer; only the time in its own cache file says that the server confirmed the list.</summary>
    static JsonObject AskCodex(Cfg cfg, string account)
    {
        var got = CodexUsage.Talk(cfg, account, TimeSpan.FromSeconds(cfg.ModelsRefreshTimeout), ask =>
        {
            var rows = new JsonArray();
            var seen = new HashSet<string>();
            for (var cursor = ""; ;)
            {
                var r = ask("model/list", cursor.Length == 0 ? new JsonObject() : new JsonObject { ["cursor"] = cursor });
                if (r?.O("result")["data"] is not JsonArray data)
                    return Error(cursor.Length > 0 ? "partial" : r?.O("error").Num("code") == -32601 ? "unsupported" : "failed");
                foreach (var m in data.Where(m => !m.Bool("hidden")))
                {
                    var levels = (m as JsonObject)?["supportedReasoningEfforts"] as JsonArray;
                    if (Row(m.Str("model", m.Str("id")), m.Str("displayName"), Accounts.CodexLevels, levels?.Select(x => x.Str("reasoningEffort"))) is not { } row) continue;
                    if (Accounts.CodexLevels.Contains(m.Str("defaultReasoningEffort"))) row["default"] = m.Str("defaultReasoningEffort");
                    rows.Add((JsonNode)row);
                }
                cursor = r.O("result").Str("nextCursor");
                if (cursor.Length == 0) return new JsonObject { ["models"] = rows };
                if (!seen.Add(cursor) || seen.Count >= cfg.ModelsRefreshPages) return Error("partial");
            }
        });
        if (got.ContainsKey("error")) return got;
        return Now - CodexAccounts.ListedAt(account) <= cfg.ModelsRefreshFresh ? got : Error(CodexAccounts.ByKey(account) ? "api_key" : "stale");
    }

    /// <summary>The answer to `initialize`, in the user's own Claude folder: in a new one Claude knows only its aliases.</summary>
    static JsonObject AskClaude(Cfg cfg, string account)
    {
        var settings = Accounts.SettingsFile(new JsonObject { ["env"] = new JsonObject(Accounts.RunEnv(cfg, account, "default").Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))) });
        try
        {
            var psi = Proc.Info([cfg.Claude, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--settings", settings,
                "--safe-mode", "--strict-mcp-config"]);
            psi.RedirectStandardInput = psi.RedirectStandardOutput = psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardInputEncoding = new UTF8Encoding(false);
            psi.WorkingDirectory = Paths.Dir(Paths.Home);
            Accounts.ChildEnv(psi.Environment, account, cfg);
            Accounts.FirstOnPath(psi.Environment, cfg.Claude);
            using var p = System.Diagnostics.Process.Start(psi)!;
            var late = false;
            void Kill() { try { p.Kill(true); } catch (Exception e) when (e is InvalidOperationException or Win32Exception or NotSupportedException) { } }
            using var timer = new Timer(_ => { late = true; Kill(); }, null, cfg.ModelsRefreshTimeout * 1000L, Timeout.Infinite);
            try
            {
                p.ErrorDataReceived += (_, _) => { };  // drained, never shown
                p.BeginErrorReadLine();
                p.StandardInput.WriteLine(J.Dump(new JsonObject { ["type"] = "control_request", ["request_id"] = "models", ["request"] = new JsonObject { ["subtype"] = "initialize" } }));
                p.StandardInput.Flush();
                while (p.StandardOutput.ReadLine() is { } line)
                    if (J.Obj(line) is { } o && o.Str("type") == "control_response" && o.O("response").Str("request_id") == "models") return ClaudeRows(o.O("response"));
            }
            catch (IOException) { }  // it ended
            finally { Kill(); }
            return Error(late ? "timeout" : "failed");
        }
        catch (Win32Exception) { return Error("failed"); }
        finally { Accounts.Delete(settings); }
    }

    static JsonObject ClaudeRows(JsonObject answer)
    {
        if (answer.Str("subtype") != "success") return Error("failed");
        var said = answer.O("response");
        if (said["models"] is not JsonArray models) return Error("unsupported");  // an older Claude Code
        if (!ModelPolicy.SignedIn(said.O("account"))) return Error("signed_out");  // its list is then not of the account
        var rows = new JsonArray();
        foreach (var m in models.OfType<JsonObject>())
        {
            List<string>? levels = m.ContainsKey("supportedEffortLevels") ? m.Strings("supportedEffortLevels") : null;
            if (levels == null && m.ContainsKey("supportsEffort") && !m.Bool("supportsEffort")) levels = [];
            if (Row(m.Str("value"), m.Str("displayName"), Accounts.ClaudeEfforts, levels) is not { } row) continue;
            if (SafeId().IsMatch(m.Str("resolvedModel"))) row["full"] = m.Str("resolvedModel");
            rows.Add((JsonNode)row);
        }
        return new JsonObject { ["models"] = rows };
    }

    /// <summary>The account is gone, or has a new sign-in: then its list stays only until the first good answer.</summary>
    public static void Forget(string engine, string account, bool gone = true)
    {
        Gen.AddOrUpdate(engine + "/" + account, 1, (_, g) => g + 1);
        if (Entry(engine, account).Count == 0) return;
        Store.Update(d =>
        {
            var part = (JsonObject)((JsonObject)d["model_catalog"]!)[engine]!;
            if (gone) { part.Remove(account); return; }
            var e = (JsonObject)part[account]!;
            e.Remove("at");
            e.Remove("tried");
            e.Remove("error");
            foreach (var row in e.A("models").OfType<JsonObject>()) row["missed"] = 1000;
        });
    }

    // ---- what is known (CON-555) ---------------------------------------------------------------------------------------
    static JsonObject Entry(string engine, string account) => Store.Doc.O("model_catalog").O(engine).O(account);

    public static List<JsonObject> Rows(string engine, string account) => Entry(engine, account).A("models").OfType<JsonObject>().ToList();
    public static long ReadAt(string engine, string account) => Entry(engine, account).Long("at");
    public static bool Known(string engine) => Listed(engine).Any(a => Rows(engine, a.Str("name")).Count > 0);

    /// <summary>The name the console uses for a row: a full name it always had stays, also when Claude lists it by its alias, so the
    /// owner's switch and rating of it stay too.</summary>
    static string Shown(JsonObject row) => Accounts.ClaudeModels.Contains(row.Str("full")) ? row.Str("full") : row.Str("id");

    /// <summary>The Claude models of an account, or of all; the ones the console always had first, in their old order. [] when none was read.</summary>
    public static List<string> Claude(string? account = null)
    {
        var ids = Listed("claude").Where(a => account == null || a.Str("name") == account).SelectMany(a => Rows("claude", a.Str("name"))).Select(Shown).Distinct().ToList();
        return [.. Accounts.ClaudeModels.Where(ids.Contains), .. ids.Where(m => !Accounts.ClaudeModels.Contains(m))];
    }

    /// <summary>The levels of a Claude model; null when no account says them.</summary>
    public static List<string>? ClaudeLevels(string model) => Listed("claude").SelectMany(a => Rows("claude", a.Str("name")))
        .FirstOrDefault(m => m.ContainsKey("levels") && (Shown(m) == model || m.Str("id") == model || m.Str("full") == model))?.Strings("levels");

    /// <summary>For the page: {claude_efforts, labels} of what was read, by every name a chat may have.</summary>
    public static (JsonObject Efforts, JsonObject Labels) Details()
    {
        var (efforts, labels) = (new JsonObject(), new JsonObject());
        foreach (var engine in new[] { "claude", "codex" })
            foreach (var m in Listed(engine).SelectMany(a => Rows(engine, a.Str("name"))))
            {
                var id = engine == "claude" ? Shown(m) : m.Str("id");
                if (m.Str("name").Length > 0) labels.TryAdd(id, m.Str("name"));
                if (engine != "claude" || !m.ContainsKey("levels")) continue;
                foreach (var name in new[] { id, m.Str("full") })
                    if (name.Length > 0) efforts.TryAdd(name, new JsonObject { ["levels"] = m["levels"]!.DeepClone() });
            }
        return (efforts, labels);
    }

    /// <summary>The models of the engine that other accounts have and this one, whose list is known, has not. A model added by hand is
    /// never one of them.</summary>
    public static List<string> Lacks(Cfg cfg, string engine, string account)
    {
        List<string> Of(string? a) => engine == "codex" ? CodexAccounts.Offered(null, a) : Claude(a);
        var mine = Of(account);
        return mine.Count == 0 ? [] : Of(null).Except(mine).Except(cfg.Raw.Strings(engine + "_models")).ToList();
    }

    public static JsonObject LacksJson(Cfg cfg)
    {
        var res = new JsonObject();
        foreach (var engine in new[] { "claude", "codex" })
        {
            var part = new JsonObject();
            foreach (var a in Listed(engine)) if (Lacks(cfg, engine, a.Str("name")) is { Count: > 0 } list) part[a.Str("name")] = J.Arr(list);
            res[engine] = part;
        }
        return res;
    }

    /// <summary>CON-553: {running, done, total, at: {engine: the last good read}, failed: [{engine, account, why}]}; why is a short code.
    /// This computer's own sign-in, when the owner uses other accounts and nobody is signed in there, is no failure.</summary>
    public static JsonObject Status()
    {
        var (at, failed) = (new JsonObject(), new JsonArray());
        foreach (var engine in new[] { "claude", "codex" })
        {
            var accounts = Listed(engine).Where(a => !a.Bool("suspended")).Select(a => a.Str("name")).ToList();
            var last = accounts.Select(a => ReadAt(engine, a)).DefaultIfEmpty().Max();
            if (last > 0) at[engine] = DateTimeOffset.FromUnixTimeSeconds(last).ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
            foreach (var a in accounts)
                if (Entry(engine, a).Str("error") is { Length: > 0 } why && !(a == Accounts.PC && accounts.Count > 1 && why == "signed_out"))
                    failed.Add((JsonNode)new JsonObject { ["engine"] = engine, ["account"] = a, ["why"] = why });
        }
        lock (Gate) return new JsonObject { ["running"] = running, ["done"] = running ? done : 0, ["total"] = running ? total : 0, ["at"] = at, ["failed"] = failed };
    }
}
