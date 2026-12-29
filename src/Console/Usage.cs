using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>Calls to Claude's API with an account's own token (never one from ~/.claude/settings.json): the pc login's
/// usage, a token account's limits (one 1-token Haiku call), a session title.</summary>
static class ClaudeApi
{
    public static string CredsPath => Path.Combine(Paths.Claude, ".credentials.json");

    public static JsonObject PcOauth() => J.Obj(Net.ReadOr(CredsPath)).O("claudeAiOauth");

    /// <summary>The token of an account for a direct API call: a token account's own, or the pc login's.</summary>
    public static string Token(string? account) => account is { Length: > 0 } a && a != Accounts.PC ? Accounts.Token(a) : PcOauth().Str("accessToken");

    public static HttpResponseMessage? Post(string token, string path, JsonObject body, TimeSpan timeout)
    {
        try
        {
            using var c = Net.Claude(timeout);
            var m = new HttpRequestMessage(HttpMethod.Post, Net.ApiBase() + path) { Content = new StringContent(J.Dump(body), Encoding.UTF8, "application/json") };
            m.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            m.Headers.Add("anthropic-beta", "oauth-2025-04-20");
            m.Headers.Add("anthropic-version", "2023-06-01");
            var r = c.Send(m);
            r.Content.LoadIntoBufferAsync().GetAwaiter().GetResult();
            return r;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException) { return null; }
    }

    public const string System = "You are Claude Code, Anthropic's official CLI for Claude.";
}

/// <summary>How much of each account's 5-hour and weekly limit is used and when each resets. Kept a minute, read in
/// parallel, each read ended after `usage_timeout` seconds (CON-320); every answer of an open chat updates its account at
/// once (<see cref="Note"/>). A failed read keeps the last good numbers, marked stale with their time (CON-319).</summary>
static class Usage
{
    const string UsageUrl = "https://api.anthropic.com/api/oauth/usage";
    const int Ttl = 60;
    static readonly ConcurrentDictionary<string, (double At, JsonObject Data)> Cache = new();
    static readonly ConcurrentDictionary<string, Task> Reading = new();
    static readonly ConcurrentDictionary<string, JsonObject> Good = new();  // CON-319: the last read with numbers

    /// <summary>CON-320: seconds one read may take, the PC login's refresh included.</summary>
    public static int Timeout(Cfg cfg) => (int)Math.Clamp(cfg.Raw.Long("usage_timeout", 10), 3, 120);

    /// <summary>CON-35: read every account's usage again.</summary>
    public static void Forget() { Cache.Clear(); Good.Clear(); }

    /// <summary>CON-319: one account's numbers, when its token is new or it is gone.</summary>
    public static void Forget(string name) { Cache.TryRemove(name, out _); Good.TryRemove(name, out _); }

    static JsonObject Pc(Cfg cfg)
    {
        var limit = Timeout(cfg);
        var start = Sessions.Now;
        var oauth = ClaudeApi.PcOauth();
        if (oauth.Str("accessToken").Length > 0 && oauth.Num("expiresAt") / 1000 < Sessions.Now + 60)
        {
            // an expired login is refreshed by the CLI itself, with no call to a model
            Proc.Run([cfg.Claude, "auth", "status"], limit * 1000, env => { env["CLAUDE_CODE_OAUTH_TOKEN"] = ""; ConsoleNetwork.Apply(env); }, Paths.User);
            oauth = ClaudeApi.PcOauth();
        }
        if (oauth.Str("accessToken").Length == 0) return new JsonObject { ["error"] = "no Claude login on the PC" };
        var left = Math.Max(2, limit - (Sessions.Now - start));  // CON-320: the whole read stays near usage_timeout
        try
        {
            using var c = Net.Claude(TimeSpan.FromSeconds(left));
            var m = new HttpRequestMessage(HttpMethod.Get, UsageUrl);
            m.Headers.Authorization = new AuthenticationHeaderValue("Bearer", oauth.Str("accessToken"));
            m.Headers.Add("anthropic-beta", "oauth-2025-04-20");
            using var r = c.Send(m);
            var text = r.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            if (!r.IsSuccessStatusCode) return Failed(r, text);
            var data = J.Obj(text);
            var res = new JsonObject();
            foreach (var k in new[] { "five_hour", "seven_day" })
                if (data?[k] is JsonObject v) res[k] = new JsonObject { ["used"] = Math.Round(v.Num("utilization")), ["resets_at"] = v["resets_at"]?.DeepClone() };
            return res.Count > 0 ? res : new JsonObject { ["error"] = "no limits in the answer" };
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException) { return new JsonObject { ["error"] = NoAnswer }; }
    }

    const string NoAnswer = "no answer from Claude (network or proxy)";

    /// <summary>CON-91: why a read has no numbers, in words the owner can act on: the HTTP code and Claude's own message.</summary>
    static JsonObject Failed(HttpResponseMessage r, string body)
    {
        var msg = J.Obj(body).O("error").Str("message");
        msg = msg.Length > 120 ? msg[..120] : msg;
        return new JsonObject { ["error"] = $"Claude answered {(int)r.StatusCode}" + (msg.Length > 0 ? ": " + msg : "") };
    }

    static JsonObject Tokened(string token, int timeout)
    {
        var body = new JsonObject
        {
            ["model"] = "claude-haiku-4-5", ["max_tokens"] = 1, ["system"] = ClaudeApi.System,
            ["messages"] = new JsonArray(new JsonObject { ["role"] = "user", ["content"] = "hi" }),
        };
        using var r = ClaudeApi.Post(token, "/v1/messages", body, TimeSpan.FromSeconds(timeout));
        if (r == null) return new JsonObject { ["error"] = NoAnswer };
        var res = new JsonObject();
        foreach (var (name, key) in new[] { ("5h", "five_hour"), ("7d", "seven_day") })
        {
            if (!r.Headers.TryGetValues($"anthropic-ratelimit-unified-{name}-utilization", out var u) ||
                !r.Headers.TryGetValues($"anthropic-ratelimit-unified-{name}-reset", out var at) ||
                !double.TryParse(u.First(), NumberStyles.Float, CultureInfo.InvariantCulture, out var used) ||
                !long.TryParse(at.First(), out var reset)) continue;
            res[key] = new JsonObject { ["used"] = Math.Round(used * 100), ["resets_at"] = DateTimeOffset.FromUnixTimeSeconds(reset).ToString("yyyy-MM-dd'T'HH:mm:sszzz") };
        }
        return res.Count > 0 ? res : r.IsSuccessStatusCode || (int)r.StatusCode == 429 ? new JsonObject { ["error"] = "no limits in the answer" }
            : Failed(r, r.Content.ReadAsStringAsync().GetAwaiter().GetResult());
    }

    static void Read(Cfg cfg, string name)
    {
        JsonObject data;
        if (Accounts.Suspended("claude", name)) return;  // CON-497: its usage is not read
        var (since, stamp) = (Sessions.Now, AccountGate.Stamp("claude", name));
        try { data = name == Accounts.PC ? Pc(cfg) : Tokened(Accounts.Token(name), Timeout(cfg)); }
        catch (Exception e) { data = new JsonObject { ["error"] = e.GetType().Name }; }
        if (!Accounts.Exists(name)) return;  // removed while it was read
        if (!data.ContainsKey("error")) AccountGate.Works("claude", name, since);  // CON-558
        else if (name != Accounts.PC && data.Str("error").StartsWith("Claude answered 401", StringComparison.Ordinal)) AccountGate.Refuse("claude", name, stamp);
        if (!data.ContainsKey("error") && Good.TryGetValue(name, out var last) && Half(data, last)) data = new JsonObject { ["error"] = HalfAnswer };
        if (!data.ContainsKey("error"))
        {
            data["at"] = Stamp();  // CON-319: when these numbers were read
            Good[name] = data;
        }
        else if (Good.TryGetValue(name, out var old))
        {
            var stale = (JsonObject)old.DeepClone();  // CON-319: the last good numbers, with their time and why they are old
            stale["stale"] = true;
            stale["why"] = data.Str("error");
            stale.Remove("seen");
            data = stale;
        }
        Cache[name] = (Sessions.Now, data);
    }

    public const string HalfAnswer = "half an answer";

    /// <summary>CON-495: an answer without a window the last read had and that has not reset since is not a read.</summary>
    public static bool Half(JsonObject data, JsonObject last) => Windows.Any(k => !data.ContainsKey(k)
        && last.O(k) is { } w && DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at > DateTimeOffset.Now);

    /// <summary>CON-495: a fresh read still under way says so: the kept numbers go out marked as not read.</summary>
    public static JsonObject Late(JsonObject data)
    {
        if (!data.ContainsKey("error") && !data.ContainsKey("stale")) { data["stale"] = true; data["why"] = "timeout"; }
        return data;
    }

    /// <summary>CON-497: what a suspended account's usage says.</summary>
    public static JsonObject Suspended() => new() { ["suspended"] = true, ["error"] = "suspended" };

    static string Stamp() => DateTimeOffset.Now.ToString("yyyy-MM-dd'T'HH:mm:sszzz");

    /// <summary>An open chat's rate_limit_event {rateLimitType, utilization 0-1, resetsAt, status} updates that
    /// account's numbers (a rejected answer means the limit is full).</summary>
    public static void Note(string name, JsonObject info)
    {
        var key = info.Str("rateLimitType") is "five_hour" or "seven_day" ? info.Str("rateLimitType") : null;
        var rejected = info.Str("status") == "rejected";
        if (key == null || (info["utilization"] == null && !rejected)) return;
        var pct = rejected ? 100 : Math.Round(info.Num("utilization") * 100);
        var at = ResetAt(info);
        var entry = Cache.AddOrUpdate(name, _ => (0, Entry(new JsonObject(), key, pct, at)),
            (_, old) => (old.At, Entry(old.Data.ContainsKey("error") ? new JsonObject() : (JsonObject)old.Data.DeepClone(), key, pct, at)));
        var good = (JsonObject)entry.Data.DeepClone();
        good.Remove("stale"); good.Remove("why");
        Good[name] = good;
    }

    /// <summary>A rate_limit_event's resetsAt (Unix seconds, or text) as ISO time, or null.</summary>
    public static string? ResetAt(JsonObject info) => info["resetsAt"] is JsonValue v && v.TryGetValue(out double s)
        ? DateTimeOffset.FromUnixTimeMilliseconds((long)(s * 1000)).ToString("yyyy-MM-dd'T'HH:mm:sszzz") : info.Str("resetsAt") is { Length: > 0 } t ? t : null;

    /// <summary>CON-98: when the account's full window (100% used) resets, from the last numbers read, or null.</summary>
    public static string? FullResetOf(string name) =>
        Cache.TryGetValue(name, out var c) && !Old(c.Data) ? Windows.Select(k => c.Data.O(k))
            .Where(w => w.Num("used") >= 100 && DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at > DateTimeOffset.Now)  // a passed reset is not known
            .Select(w => w.Str("resets_at")).FirstOrDefault() : null;

    /// <summary>CON-227: which window of the account is full now (`five_hour`, `seven_day`), from the last numbers read, or "".</summary>
    public static string FullWindowOf(string name) =>
        Cache.TryGetValue(name, out var c) && !Old(c.Data) ? Windows.FirstOrDefault(k => c.Data.O(k) is { } w && w.Num("used") >= 100 && DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at > DateTimeOffset.Now) ?? "" : "";

    /// <summary>CON-319, CON-495: numbers of a read that failed, with nothing heard from a chat since: not numbers of now.</summary>
    public static bool Old(JsonObject data) => data.ContainsKey("stale") && !data.ContainsKey("seen");

    internal static readonly string[] Windows = ["seven_day", "five_hour"];

    /// <summary>CON-378: the fullest window of the account from the numbers kept now (never a read): its key, percent used and
    /// reset; ("", 0, "") when none is known or its reset has passed.</summary>
    public static (string Window, double Used, string Reset) Peek(string name)
    {
        if (!Cache.TryGetValue(name, out var c) || Old(c.Data) || c.Data.ContainsKey("error")) return ("", 0, "");
        return Windows.Select(k => (k, w: c.Data.O(k)))
            .Where(x => x.w["used"] is JsonValue && DateTimeOffset.TryParse(x.w.Str("resets_at"), out var at) && at > DateTimeOffset.Now)
            .Select(x => (x.k, x.w.Num("used"), x.w.Str("resets_at"))).OrderByDescending(x => x.Item2).FirstOrDefault(("", 0d, ""));
    }


    /// <summary>CON-226: what an account can take now. State: available (every known window has room), exhausted (a window is full
    /// until Until: the latest one, Window names it) or unknown (the read failed, has no window, or shows a full window whose reset
    /// has passed): unknown is never available.</summary>
    public sealed record Capacity(string State, DateTimeOffset? Until = null, string Window = "")
    {
        public static readonly Capacity Unknown = new("unknown");
    }

    /// <summary>CON-226: the capacity from one read's numbers.</summary>
    public static Capacity Judge(JsonObject data, DateTimeOffset now)
    {
        if (data.ContainsKey("error") || Old(data)) return Capacity.Unknown;  // CON-319: old numbers are not known now
        var known = 0;
        Capacity? full = null;
        foreach (var k in Windows)
        {
            if (data.O(k) is not { } w || w["used"] is not JsonValue) continue;
            known++;
            if (w.Num("used") < 100) continue;
            if (!DateTimeOffset.TryParse(w.Str("resets_at"), out var at) || at <= now) return Capacity.Unknown;  // full, but no reset to wait for
            if (full?.Until is not { } old || at > old) full = new Capacity("exhausted", at, k);
        }
        return full ?? (known > 0 ? new Capacity("available") : Capacity.Unknown);
    }

    /// <summary>CON-226: read the account's usage now (not from the minute cache) and judge it. An account the console has no
    /// usage for (a Codex or local account) is unknown.</summary>
    public static Capacity Of(Cfg cfg, string account)
    {
        if (!Accounts.Exists(account)) return Capacity.Unknown;
        Read(cfg, account);
        return Cache.TryGetValue(account, out var hit) ? Judge(hit.Data, DateTimeOffset.Now) : Capacity.Unknown;
    }


    static JsonObject Entry(JsonObject d, string key, double pct, string? at)
    {
        var old = d.O(key);
        d[key] = new JsonObject { ["used"] = Math.Clamp(pct, 0, 100), ["resets_at"] = at ?? old["resets_at"]?.DeepClone() };
        d["seen"] = Stamp();  // CON-495: numbers of now for the scheduler; the time of the last whole read (`at`) and a stale mark stay
        return d;
    }

    /// <summary>[{name, five_hour: {used, resets_at}, seven_day} or {name, error}] for every account.</summary>
    public static JsonArray All(Cfg cfg, bool fresh = false, int waitSec = 12)
    {
        var names = Accounts.Names().ToList();
        var tasks = new List<Task>();
        foreach (var n in names)
            if (!Accounts.Suspended("claude", n) && (fresh || !Cache.TryGetValue(n, out var hit) || Sessions.Now - hit.At >= Ttl))
                tasks.Add(Reading.GetOrAdd(n, x => Task.Run(() => { try { Read(cfg, x); } finally { Reading.TryRemove(x, out _); } })));
        Task.WaitAll(tasks.ToArray(), TimeSpan.FromSeconds(waitSec));  // a slow read shows "…" and fills in next time
        return new JsonArray(names.Select(n =>
        {
            var o = Accounts.Suspended("claude", n) ? Suspended()
                : Cache.TryGetValue(n, out var hit) ? (JsonObject)hit.Data.DeepClone() : new JsonObject { ["error"] = "…" };
            if (fresh && Reading.ContainsKey(n)) Late(o);
            o.Insert(0, "name", n);
            return (JsonNode?)o;
        }).ToArray());
    }
}

/// <summary>Session titles for `claude -p` sessions (Claude Code names only its own): one short Haiku call from the
/// first message, kept in the store. One at a time, in the background; never in tests (CLAUDE_PROJECTS set).</summary>
static class Titles
{
    const string Ask = "Write a short title (3 to 7 words) for a coding session that starts with the request below. Name the task, " +
                       "not the person; same language as the request; no quotes, no final period. Reply with the title only.\n\nRequest:\n";
    static readonly BlockingCollection<(string, string, string)> Jobs = new();
    static readonly HashSet<string> Queued = new(), Failed = new();
    static Thread? worker;

    public static string Get(string sid) => Store.Doc.O("titles").Str(sid);

    public static void Want(string sid, string account, string text)
    {
        if (Environment.GetEnvironmentVariable("CLAUDE_PROJECTS") != null || sid.Length == 0 || text.Trim().Length == 0) return;
        if (Accounts.Suspended("claude", account)) return;  // CON-497
        lock (Queued)
        {
            if (Queued.Contains(sid) || Failed.Contains(sid) || Get(sid).Length > 0) return;
            Queued.Add(sid);
            worker ??= new Thread(Work) { IsBackground = true, Name = "titles" };
            if (!worker.IsAlive) worker.Start();
        }
        Jobs.Add((sid, account, text));
    }

    static void Work()
    {
        foreach (var (sid, account, text) in Jobs.GetConsumingEnumerable())
        {
            var t = "";
            try { t = AskTitle(account, text); }
            catch (Exception e) { Health.Error($"title: {e.Message}"); }
            lock (Queued)
            {
                Queued.Remove(sid);
                if (t.Length == 0) Failed.Add(sid);
            }
            if (t.Length > 0) Store.Update(d => ((JsonObject)d["titles"]!)[sid] = t);
        }
    }

    static string AskTitle(string account, string text)
    {
        var token = ClaudeApi.Token(account);
        if (token.Length == 0) return "";
        var body = new JsonObject
        {
            ["model"] = "claude-haiku-4-5", ["max_tokens"] = 40, ["system"] = ClaudeApi.System,
            ["messages"] = new JsonArray(new JsonObject { ["role"] = "user", ["content"] = Ask + (text.Length > 3000 ? text[..3000] : text) }),
        };
        using var r = ClaudeApi.Post(token, "/v1/messages", body, TimeSpan.FromSeconds(20));
        if (r == null) return "";
        var o = J.Obj(r.Content.ReadAsStringAsync().GetAwaiter().GetResult());
        var t = string.Concat(o.A("content").OfType<JsonObject>().Select(b => b.Str("text")));
        t = string.Join(' ', t.Replace('\n', ' ').Trim().Trim('"', '\'', '«', '»', '“', '”').TrimEnd('.').Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return t.Length > 80 ? t[..80] : t;
    }
}
