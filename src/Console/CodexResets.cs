using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-460, CON-462, CON-463: the free resets Codex gives an account: how many, until when, the notice before one
/// expires, and using one. <see cref="Redeem"/> is called only by the page's own confirmed request (Api.cs); no timer,
/// thread or marker may ever call it. The store's "codex_resets": pending (account → the key of an attempt whose end is not
/// known) and seen (a closed notice's key → the reset's expiry).</summary>
static class CodexResets
{
    const string Method = "account/rateLimitResetCredit/consume";
    static readonly string[] Ends = ["reset", "alreadyRedeemed", "nothingToReset", "noCredit"];
    static readonly ConcurrentDictionary<string, byte> Running = new();
    static readonly object ProgramGate = new();
    static (string File, DateTime At, double Until, bool Can) program;

    /// <summary>The number of free resets in a rateLimits answer; 0 when there is none or Codex does not say it.</summary>
    public static long Count(JsonObject result) =>
        result.O("rateLimitResetCredits")["availableCount"] is JsonValue v && v.TryGetValue(out long n) && n > 0 ? n : 0;

    /// <summary>{count, redeem, expires_at?, credits: [{key, at}]}: the resets that can be used now, by the count Codex gives
    /// (its list may be shorter, or missing). A key is a hash: Codex's own id never leaves the console.</summary>
    public static JsonObject? Parse(Cfg cfg, string name, JsonObject result)
    {
        var count = Count(result);
        if (count == 0) return null;
        var now = DateTimeOffset.Now.ToUnixTimeSeconds();
        var credits = new List<(string Key, long At)>();
        foreach (var c in result.O("rateLimitResetCredits").A("credits").OfType<JsonObject>())
            if (c.Str("status") == "available" && c.Str("resetType") == "codexRateLimits" && c.Str("id") is { Length: > 0 } id
                && c["expiresAt"] is JsonValue v && v.TryGetValue(out long at) && at > now && at < 253402300800)  // the year 10000
                credits.Add((Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(name + "\n" + id)))[..16], at));
        var o = new JsonObject { ["count"] = count, ["redeem"] = Supported(cfg) };
        if (credits.Count == 0) return o;
        o["expires_at"] = Iso(credits.Min(c => c.At));
        o["credits"] = new JsonArray(credits.Select(c => (JsonNode?)new JsonObject { ["key"] = c.Key, ["at"] = c.At }).ToArray());
        return o;
    }

    static string Iso(long at) => DateTimeOffset.FromUnixTimeSeconds(at).ToLocalTime().ToString("yyyy-MM-dd'T'HH:mm:sszzz");

    /// <summary>The earliest expiry has passed: the count is not known any more.</summary>
    public static bool Passed(JsonObject data) => DateTimeOffset.TryParse(data.O("resets").Str("expires_at"), out var at) && at <= DateTimeOffset.Now;

    /// <summary>True when the installed Codex has the method, by its own schema (offline; the method is never tried). Asked
    /// again when its program file changes, and every codex_reset_check seconds (npm gives every version the same file time).</summary>
    static bool Supported(Cfg cfg)
    {
        lock (ProgramGate)
        {
            var dir = Path.Combine(Path.GetTempPath(), "dalan-codex-" + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8)));
            try
            {
                var path = Proc.Which(cfg.Codex) ?? cfg.Codex;
                var file = File.ResolveLinkTarget(path, true) ?? new FileInfo(path);
                if (program.File == file.FullName && program.At == file.LastWriteTimeUtc && Sessions.Now < program.Until) return program.Can;
                Proc.Run([cfg.Codex, "app-server", "generate-json-schema", "--out", dir], 20000, env => Accounts.CodexEnv(env, cfg.Codex));
                program = (file.FullName, file.LastWriteTimeUtc, Sessions.Now + cfg.CodexResetCheck, File.ReadAllText(Path.Combine(dir, "ClientRequest.json")).Contains($"\"{Method}\"", StringComparison.Ordinal));
                return program.Can;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
            finally { try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }
        }
    }

    /// <summary>CON-462: [{name, count, expires_at, keys}]: per named account the resets that expire within
    /// codex_reset_notice hours and whose notice was not closed. Reads the quota at most every codex_reset_check seconds.</summary>
    public static JsonArray Notices(Cfg cfg)
    {
        var res = new JsonArray();
        if (cfg.CodexResetNotice == 0) return res;
        var names = CodexAccounts.List().Where(a => a.Bool("ready") && a.Str("name") != Accounts.PC && !a.Bool("suspended")).Select(a => a.Str("name")).ToList();
        if (names.Count == 0) return res;
        CodexUsage.All(cfg, maxAge: cfg.CodexResetCheck);
        var seen = Store.Doc.O("codex_resets").O("seen");
        var now = DateTimeOffset.Now.ToUnixTimeSeconds();
        foreach (var name in names)
        {
            var due = (CodexUsage.Kept(name)?.O("resets").A("credits") ?? []).Where(c => c.Long("at") > now && c.Long("at") <= now + cfg.CodexResetNotice * 3600L
                && !seen.ContainsKey(c.Str("key"))).ToList();
            if (due.Count > 0)
                res.Add((JsonNode)new JsonObject { ["name"] = name, ["count"] = due.Count, ["expires_at"] = Iso(due.Min(c => c.Long("at"))), ["keys"] = J.Arr(due.Select(c => c.Str("key"))) });
        }
        return res;
    }

    /// <summary>CON-462: the owner closed the notice of these resets: kept until they expire. Unknown keys are left out.</summary>
    public static void Seen(IReadOnlyCollection<string> keys)
    {
        var known = CodexAccounts.List().SelectMany(a => CodexUsage.Kept(a.Str("name"))?.O("resets").A("credits") ?? []).Where(c => keys.Contains(c.Str("key")))
            .Select(c => (Key: c.Str("key"), At: c.Long("at"))).ToList();
        if (known.Count == 0) return;
        var now = DateTimeOffset.Now.ToUnixTimeSeconds();
        Store.Update(d =>
        {
            var seen = Part(d, "seen");
            foreach (var old in seen.Where(kv => seen.Long(kv.Key) <= now).Select(kv => kv.Key).ToList()) seen.Remove(old);
            foreach (var (key, at) in known) seen[key] = at;
            return true;
        });
    }

    static JsonObject Part(JsonObject doc, string part)
    {
        var all = (JsonObject)doc["codex_resets"]!;
        if (all[part] is not JsonObject o) all[part] = o = new JsonObject();
        return o;
    }

    /// <summary>CON-463: uses one free reset of the account, for one confirmed press of the owner. {outcome}: Codex's own word
    /// (reset, alreadyRedeemed, nothingToReset, noCredit), busy (one runs), refused with why (nothing was used) or unknown (no
    /// clear answer). Until Codex says how it ended the key is kept, so the next press repeats the same request and never uses a
    /// second reset.</summary>
    public static JsonObject Redeem(Cfg cfg, string name, string press)
    {
        if (!Running.TryAdd(name, 0)) return new JsonObject { ["outcome"] = "busy" };
        try
        {
            if (!Supported(cfg)) return Refused("unsupported");
            var key = Store.Update(d =>
            {
                var pending = Part(d, "pending");
                if (pending.Str(name).Length == 0) pending[name] = press;
                return pending.Str(name);
            });
            var sent = false;
            JsonObject r;
            try
            {
                r = CodexUsage.Talk(cfg, name, TimeSpan.FromSeconds(cfg.CodexUsageTimeout), ask =>
                {
                    sent = true;
                    var a = ask(Method, new JsonObject { ["idempotencyKey"] = key });
                    if (a?.O("error") is { Count: > 0 } e && e.Num("code") is >= -32602 and <= -32600) return Refused("unsupported");  // Codex did not take the request
                    return Ends.Contains(a?.O("result").Str("outcome")) ? new JsonObject { ["outcome"] = a!.O("result").Str("outcome") } : Unknown();
                });
            }
            catch (Exception e) { Health.Error($"codex reset {name}: {e.GetType().Name}"); r = Unknown(); }
            if (r.Str("error") is { Length: > 0 } why) r = sent ? Unknown() : Refused(why);  // the talk broke: before the request, or after it
            if (Ends.Contains(r.Str("outcome"))) Store.Update(d => Part(d, "pending").Remove(name));
            if (sent) CodexUsage.Forget(name);  // the numbers from before are not true any more
            return r;
        }
        finally { Running.TryRemove(name, out _); }
    }

    static JsonObject Unknown() => new() { ["outcome"] = "unknown" };
    static JsonObject Refused(string why) => new() { ["outcome"] = "refused", ["why"] = why };
}
