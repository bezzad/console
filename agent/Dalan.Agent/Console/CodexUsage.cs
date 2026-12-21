using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-299, CON-300: how much of each Codex account's 5-hour and weekly quota is used and when each resets. Asked of
/// `codex app-server` (stdio, JSON lines) on the account's own sign-in: initialize, initialized, account/rateLimits/read.
/// Never a model call, a thread, a login or a reset. Kept `codex_usage_ttl` seconds; one read per account at a time, two
/// accounts at once. A read that fails keeps the last good numbers of the same sign-in, marked stale with their time.</summary>
static class CodexUsage
{
    static readonly ConcurrentDictionary<string, (double At, JsonObject Data)> Cache = new();
    static readonly ConcurrentDictionary<string, (double At, JsonObject Data)> Good = new();  // the last read with numbers
    static readonly ConcurrentDictionary<string, Task> Reading = new();
    static readonly ConcurrentDictionary<string, int> Gen = new();  // a new or removed sign-in: a late read is dropped
    static readonly SemaphoreSlim Slots = new(2);
    static readonly string[] Windows = ["five_hour", "seven_day"];

    /// <summary>CON-378: the fullest window of the account from the numbers kept now (never a read): its key, percent used and
    /// reset; ("", 0, "") when none is known or its reset has passed.</summary>
    public static (string Window, double Used, string Reset) Peek(string name)
    {
        if (!Cache.TryGetValue(name, out var c) || c.Data.ContainsKey("stale") || c.Data.ContainsKey("error")) return ("", 0, "");
        return Windows.Select(k => (k, w: c.Data.O(k)))
            .Where(x => x.w["used"] is JsonValue && DateTimeOffset.TryParse(x.w.Str("resets_at"), out var at) && at > DateTimeOffset.Now)
            .Select(x => (x.k, x.w.Num("used"), x.w.Str("resets_at"))).OrderByDescending(x => x.Item2).FirstOrDefault(("", 0d, ""));
    }


    /// <summary>The account's sign-in changed (added, signed in again, removed): forget its numbers, drop a read under way.</summary>
    public static void Forget(string name)
    {
        Gen.AddOrUpdate(name, 1, (_, g) => g + 1);
        Cache.TryRemove(name, out _);
        Good.TryRemove(name, out _);
    }

    /// <summary>[{name, five_hour: {used, resets_at}, seven_day, at, stale?, why?} or {name, error}] for every Codex
    /// account; error is a short code: "…" (reading), not_ready, signed_out, unsupported, no_limits, timeout, no_codex, failed.</summary>
    public static JsonArray All(Cfg cfg, bool fresh = false, int waitSec = 8)
    {
        var accounts = CodexAccounts.List().OfType<JsonObject>().ToList();
        var ttl = cfg.Raw.Long("codex_usage_ttl", 60);
        var tasks = new List<Task>();
        foreach (var a in accounts)
        {
            var n = a.Str("name");
            if (!a.Bool("ready")) { Cache[n] = (Sessions.Now, Error("not_ready")); continue; }  // never the default sign-in instead
            if (fresh || !Cache.TryGetValue(n, out var hit) || Sessions.Now - hit.At >= ttl || Passed(hit.Data))
                tasks.Add(Reading.GetOrAdd(n, x => Task.Run(() => { try { Read(cfg, x); } finally { Reading.TryRemove(x, out _); } })));
        }
        Task.WaitAll(tasks.ToArray(), TimeSpan.FromSeconds(waitSec));  // a slow read shows "…" and fills in next time
        return new JsonArray(accounts.Select(a =>
        {
            var n = a.Str("name");
            var o = Cache.TryGetValue(n, out var hit) ? Shown(hit.Data) : Error("…");
            o.Insert(0, "name", n);
            return (JsonNode?)o;
        }).ToArray());
    }

    static JsonObject Error(string code) => new() { ["error"] = code };

    /// <summary>A window whose reset time has passed is not known any more: never shown as a full or an empty quota.</summary>
    static bool Passed(JsonObject d) => Windows.Any(k =>
        d.O(k) is { } w && w.ContainsKey("resets_at") && DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at <= DateTimeOffset.Now);

    static JsonObject Shown(JsonObject d)
    {
        var o = (JsonObject)d.DeepClone();
        foreach (var k in Windows)
            if (o.O(k) is { } w && w.ContainsKey("resets_at") && DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at <= DateTimeOffset.Now)
                o[k] = new JsonObject { ["expired"] = true };
        return o;
    }

    /// <summary>CON-139: look up the reset of the rejecting account only. Never guess from stale numbers.</summary>
    public static Usage.Capacity Of(Cfg cfg, string name)
    {
        if (!CodexAccounts.List().Any(a => a.Str("name") == name && a.Bool("ready"))) return Usage.Capacity.Unknown;
        Read(cfg, name);
        return Cache.TryGetValue(name, out var hit) ? Usage.Judge(hit.Data, DateTimeOffset.Now) : Usage.Capacity.Unknown;
    }

    static void Read(Cfg cfg, string name)
    {
        var gen = Gen.GetValueOrDefault(name);
        JsonObject data;
        Slots.Wait();
        try { data = Ask(cfg, name, TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("codex_usage_timeout", 15), 3, 120))); }
        catch (Exception e) { Health.Error($"codex usage {name}: {e.GetType().Name}"); data = Error("failed"); }
        finally { Slots.Release(); }
        if (Gen.GetValueOrDefault(name) != gen || !CodexAccounts.Exists(name)) return;  // removed or signed in again meanwhile
        var now = Sessions.Now;
        if (!data.ContainsKey("error"))
        {
            data["at"] = DateTimeOffset.Now.ToString("yyyy-MM-dd'T'HH:mm:sszzz");
            Good[name] = (now, data);
            Cache[name] = (now, data);
        }
        else if (data.Str("error") is not ("signed_out" or "unsupported" or "no_limits") && Good.TryGetValue(name, out var old))
        {
            var stale = (JsonObject)old.Data.DeepClone();  // the last good numbers of this sign-in, with their time
            stale["stale"] = true;
            stale["why"] = data.Str("error");
            Cache[name] = (now, stale);
        }
        else Cache[name] = (now, data);
    }

    /// <summary>One talk with `codex app-server` on the account. Only short codes leave: never Codex's own message.</summary>
    static JsonObject Ask(Cfg cfg, string name, TimeSpan timeout)
    {
        var codex = cfg.Codex;
        var psi = new ProcessStartInfo(codex)
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true,
            WorkingDirectory = Paths.User, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false),
        };
        var argv = new List<string> { "app-server" };
        argv.AddRange(CodexAccounts.Env(psi.Environment, name));  // CON-62: a named account in its own folder, its sign-in in a file
        Accounts.CodexEnv(psi.Environment, codex);  // CON-81
        var run = Proc.Resolve([codex, .. argv]);  // CON-84
        psi.FileName = run[0];
        foreach (var a in run.Skip(1)) psi.ArgumentList.Add(a);
        Process p;
        try { p = Process.Start(psi)!; }
        catch (System.ComponentModel.Win32Exception) { return Error("no_codex"); }
        using var cancel = new CancellationTokenSource(timeout);
        var lines = new BlockingCollection<string>();
        try
        {
            p.ErrorDataReceived += (_, _) => { };  // drained, never shown
            p.BeginErrorReadLine();
            new Thread(() =>
            {
                try { for (string? l; (l = p.StandardOutput.ReadLine()) != null;) lines.Add(l); }
                catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { }
                finally { lines.CompleteAdding(); }
            }) { IsBackground = true, Name = "codex-usage" }.Start();
            void Send(JsonObject m) { p.StandardInput.WriteLine(J.Dump(m)); p.StandardInput.Flush(); }
            JsonObject? Answer(int id)
            {
                while (true)
                {
                    string line;
                    try { line = lines.Take(cancel.Token); }
                    catch (InvalidOperationException) { return null; }  // Codex ended
                    if (J.Obj(line) is not { } m) continue;  // not one JSON object: skipped
                    if (m["id"] is JsonValue v && v.TryGetValue(out int got) && got == id && !m.ContainsKey("method")) return m;  // a notice or a request of Codex: skipped
                }
            }
            Send(new JsonObject { ["id"] = 1, ["method"] = "initialize", ["params"] = new JsonObject { ["clientInfo"] = new JsonObject { ["name"] = "dalan_console", ["version"] = "1.0.0" } } });
            var init = Answer(1);
            if (init == null || init.O("error").Count > 0) return Error("failed");
            Send(new JsonObject { ["method"] = "initialized" });
            Send(new JsonObject { ["id"] = 2, ["method"] = "account/rateLimits/read", ["params"] = new JsonObject { ["excludeResetCreditDetails"] = true } });
            var r = Answer(2);
            if (r?.O("error") is { Count: > 0 } e && e.Num("code") == -32602)  // an older Codex without the option: once more, plain
            {
                Send(new JsonObject { ["id"] = 3, ["method"] = "account/rateLimits/read" });
                r = Answer(3);
            }
            if (r == null) return Error("failed");
            if (r.O("error") is { Count: > 0 } err) return Error(Why(err));
            return Parse(r.O("result"));
        }
        catch (OperationCanceledException) { return Error("timeout"); }
        catch (IOException) { return Error("failed"); }  // Codex closed its input
        finally
        {
            try { p.StandardInput.Close(); } catch (IOException) { }
            try { if (!p.HasExited) p.Kill(true); } catch (InvalidOperationException) { }
            try { p.WaitForExit(2000); } catch (InvalidOperationException) { }
            p.Dispose();
        }
    }

    /// <summary>The short reason of a refused read, from the JSON-RPC error.</summary>
    static string Why(JsonObject err)
    {
        if (err.Num("code") == -32601) return "unsupported";  // this Codex has no such method
        var m = err.Str("message").ToLowerInvariant();
        if (m.Contains("api key") || m.Contains("apikey") || m.Contains("chatgpt")) return "unsupported";  // an API-key sign-in has no plan quota
        if (m.Contains("auth") || m.Contains("login") || m.Contains("logged") || m.Contains("sign")) return "signed_out";
        return "failed";
    }

    /// <summary>The general Codex quota of a rateLimits answer: rateLimitsByLimitId.codex, else rateLimits when it is the
    /// codex one (or names none). Each window by its length: 300 minutes is five_hour, 10080 seven_day; any other is left out.</summary>
    public static JsonObject Parse(JsonObject result)
    {
        var snap = result.O("rateLimitsByLimitId").O("codex") is { Count: > 0 } c ? c
            : result.O("rateLimits") is { Count: > 0 } rl && rl.Str("limitId") is "" or "codex" ? rl : null;
        var res = new JsonObject();
        if (snap != null)
            foreach (var k in new[] { "primary", "secondary" })
            {
                if (snap.O(k) is not { Count: > 0 } w || w["usedPercent"] is not JsonValue u || !u.TryGetValue(out double used)) continue;
                var key = w.Num("windowDurationMins") switch { 300 => "five_hour", 10080 => "seven_day", _ => null };
                if (key == null || res.ContainsKey(key)) continue;
                res[key] = new JsonObject
                {
                    ["used"] = Math.Clamp(Math.Round(used), 0, 100),
                    ["resets_at"] = w["resetsAt"] is JsonValue s && s.TryGetValue(out long at) ? DateTimeOffset.FromUnixTimeSeconds(at).ToLocalTime().ToString("yyyy-MM-dd'T'HH:mm:sszzz") : null,
                };
            }
        return res.Count > 0 ? res : Error("no_limits");
    }
}
