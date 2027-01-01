using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-428: sing-box colours its output even when no terminal reads it. Xray (CON-431) passes the same cleaning.</summary>
public static partial class EngineText
{
    [GeneratedRegex(@"\x1b\[[0-?]*[ -/]*[@-~]?|\x1b")]
    private static partial Regex Codes();
    [GeneratedRegex(@" ?\[\d{1,3}(;\d{1,3})*m")]
    private static partial Regex OldCodes();

    /// <summary>The words without terminal colour and control codes.</summary>
    public static string Plain(string text) => Codes().Replace(text, "");

    /// <summary>A line an earlier version logged: the escape character of its codes had become a space. Only for lines
    /// already masked: on raw text it could change a password so that the mask misses it.</summary>
    public static string PlainLogged(string line) => OldCodes().Replace(line, "");
}

/// <summary>CON-341, CON-359: a miss is checked again after the first wait; after `failures` misses, or when sing-box
/// exits, the route is retrying: each new try waits the next of `network_retry` (the last one repeats) until a success.</summary>
public sealed class NetworkRecovery
{
    int misses, first = 2;
    double next;
    public string State { get; private set; } = "orange";
    public int Attempt { get; private set; }
    public bool Retrying => State == "retrying";

    public static int[] Waits(string text)
    {
        var parts = text.Split(',', StringSplitOptions.TrimEntries);
        if (parts.Length is 0 or > 10 || !parts.All(x => int.TryParse(x, out var n) && n is >= 1 and <= 3600))
            throw new ArgumentException("invalid network value");
        return parts.Select(int.Parse).ToArray();
    }

    /// <summary>True when a new try is due now. `began`: when this check began. One that began before the wait was over met a
    /// program that had only just started: late as it ends, it never stops that one; the next check does.</summary>
    public bool Record(bool ok, double now, int threshold, IReadOnlyList<int> waits, double? began = null)
    {
        first = waits[0];
        if (ok)
        {
            State = "green";
            misses = Attempt = 0;
            next = 0;
            return false;
        }
        if (!Retrying)
        {
            if (++misses >= threshold) Lost(now, waits);
            else State = "blocked";   // CON-371: sing-box may run, but no traffic passed
            return false;
        }
        if ((began ?? now) < next) return false;
        Attempt++;
        next = now + waits[Math.Min(Attempt, waits.Count - 1)];
        return true;
    }

    public void Lost(double now, IReadOnlyList<int> waits)
    {
        first = waits[0];
        if (Retrying) return;
        State = "retrying";
        Attempt = 0;
        next = now + waits[0];
    }

    /// <summary>Seconds until the next check.</summary>
    public double Wait(double now, int interval) =>
        Retrying ? Math.Clamp(next - now, 0.2, interval) : misses > 0 ? Math.Min(interval, first) : interval;
}

static class ConsoleNetwork
{
    // CON-364: two locks, always taken in this order. `Edits` keeps one change at a time and may wait for a sing-box
    // check (a few seconds); it is never held by an install, a download or an SSH session. `Gate` guards the route
    // (proxy, child, recovery) for short steps only. A status read takes neither. CON-370: no lock is held while
    // sing-box stops or starts; only the route worker (`Route`) does either. A ping (CON-369) takes no lock.
    static readonly object Edits = new();
    static readonly object Gate = new();
    static readonly object VersionGate = new();
    static readonly AutoResetEvent Changed = new(false);
    // CON-370: only the route worker starts and stops sing-box. A change asks for it (`wanted`); the worker ends the old
    // one, waits for its end, then starts the new one, holding no lock around either; `done` is what it last finished.
    static readonly AutoResetEvent Kick = new(false);
    static int wanted, done;
    static bool paused;
    static Process? leftover;
    static NetworkRecovery recovery = new();
    static LoopbackProxy? proxy;
    static Process? child;
    static long childStarted;
    static volatile string? address;
    static int revision;
    static volatile string lastLine = "", crash = "";   // CON-366: how the program ended, until a check passes
    static volatile bool up;   // CON-622: a check passed since the route was started or lost
    static double lostAt;      // CON-620: when a check last failed, or the route was started
    static NetworkEngine engine = NetworkEngine.SingBox;   // CON-431: the program of `child`, or of the last one
    static readonly Dictionary<string, (string File, DateTime Stamp, string Version)> known = [];
    static JsonObject Saved => Store.Doc.O("network");
    static JsonObject? Find(JsonObject saved, string id) =>
        id.Length == 0 ? null : saved.A("profiles").OfType<JsonObject>().FirstOrDefault(p => p.Str("id") == id);
    static JsonObject? Active => Find(Saved, Saved.Str("active"));
    static string Mode => Active?.Str("type") ?? "off";
    public static string? Address => address;

    /// <summary>CON-622: may work of this engine start? `cut`: a lost connection cut it before, so it never goes around the
    /// connection, and this engine's own address must answer too.</summary>
    public static bool Carries(string engine, bool cut) => address == null ? !cut
        : up && !(cut && last?.Ai.Any(x => x.Name == engine && x.Answer.State == "none") == true);

    /// <summary>CON-620: was the route started, or did a check fail, since then?</summary>
    public static bool LostSince(double at) => Volatile.Read(ref lostAt) >= at;

    public static IEnumerable<KeyValuePair<string, string>> Variables()
    {
        if (address is not { } local) yield break;
        foreach (var key in new[] { "HTTPS_PROXY", "ALL_PROXY", "HTTP_PROXY", "NO_PROXY" })
        {
            var value = key == "NO_PROXY" ? NetworkProfiles.NoProxy(Cfg.Load().Raw.Str("network_direct", "dalanet.ir,dalans.ir")) : local;
            yield return new(key, value);
            yield return new(key.ToLowerInvariant(), value);
        }
    }

    public static void Apply(IDictionary<string, string?> env)
    {
        foreach (var (key, value) in Variables()) env[key] = value;
    }

    public static void Configure(string key, string value)
    {
        var (min, max) = key switch
        {
            "interval" => (1, 3600), "timeout" => (1, 60), "failures" => (1, 100),
            "confirm" => (15, 600), "download_mb" => (1, 512),
            "install_timeout" => (10, 900), "stall_timeout" => (5, 300), "reality_port" => (1, 65535), "profiles" => (0, int.MaxValue),
            "log_kb" => (16, 10240), "log_files" => (1, 20), "log_lines" => (10, 2000),
            "ping_timeout" => (1, 30), "ping_parallel" => (1, 20), "ping_good" => (1, 10000), "ping_slow" => (1, 60000),
            "stop_timeout" => (1, 120), "extra_kb" => (1, 256), "extra_decodes" => (0, 5),
            "probe_ai" when value.Length == 0 || NetworkCheck.Addresses(value).Length > 0 => (0, 0),
            "probe" when Uri.TryCreate(value, UriKind.Absolute, out var u) && u.Scheme == "https" &&
                u.UserInfo.Length == 0 && u.Fragment.Length == 0 && u.Query.Length == 0 => (0, 0),
            "retry" when NetworkRecovery.Waits(value).Length > 0 => (0, 0),
            "reality_host" when Uri.CheckHostName(value) == UriHostNameType.Dns => (0, 0),
            "direct" when value.Split(',', StringSplitOptions.TrimEntries).All(x => Uri.CheckHostName(x) == UriHostNameType.Dns) => (0, 0),
            _ => throw new ArgumentException("invalid network option")
        };
        JsonNode option = value;
        if (max > 0)
        {
            if (!long.TryParse(value, out var n) || n < min || n > max) throw new ArgumentException("invalid network value");
            option = n;
        }
        Cfg.Set(c => c["network_" + key] = option);
        Audit.Write("network_option", ("option", key));
    }

    static string Version(NetworkEngine program)
    {
        lock (VersionGate)
        {
            var file = program.Binary ?? "";
            var stamp = file.Length > 0 ? File.GetLastWriteTimeUtc(file) : default;
            if (!known.TryGetValue(program.Id, out var last) || file != last.File || stamp != last.Stamp)
            {
                known[program.Id] = last = (file, stamp, program.Installed());
                NetworkLog.Write(program.Id, last.Version.Length > 0 ? "found version " + last.Version : "not installed");
            }
            return last.Version;
        }
    }

    static bool Missing(NetworkEngine program) => Version(program).Length == 0;
    /// <summary>CON-436: installed, but too old for the config the console writes.</summary>
    static bool Old(NetworkEngine program) => System.Version.TryParse(Version(program), out var version) && version < program.Oldest;

    static int Max => (int)Math.Clamp(Cfg.Load().Raw.Long("network_profiles", 0), 0, int.MaxValue);
    static string[] Direct => Cfg.Load().Raw.Str("network_direct", "dalanet.ir,dalans.ir")
        .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(x => Uri.CheckHostName(x) == UriHostNameType.Dns).ToArray();
    // CON-371: the last passed check's ms, and the last failed check's host and reason
    static volatile string lastWhy = "";
    static volatile NetworkCheck.Result? last;   // CON-437: what Claude's and Codex's addresses said
    static volatile bool vpn;                    // CON-438: a system VPN answers for every address
    static long lastMs;

    static string State => Mode == "off" ? "off" : recovery.State != "green" ? recovery.State : last?.State ?? "orange";

    static JsonObject Status() => new()
    {
        ["mode"] = Mode, ["state"] = State,
        // CON-433, CON-434: each program's version, "" when missing; `own` are the console's copies, which it can remove
        ["version"] = Version(NetworkEngine.SingBox), ["xray"] = Version(NetworkEngine.Xray),
        ["old"] = J.Arr(NetworkEngine.All.Where(Old).Select(e => e.Id)),
        ["own"] = J.Arr(NetworkEngine.All.Where(e => e.Own).Select(e => e.Id)), ["program"] = Busy ? jobProgram : "",
        ["attempt"] = Mode == "off" ? 0 : recovery.Attempt,
        ["ms"] = Mode == "off" || recovery.State != "green" ? null : Interlocked.Read(ref lastMs),
        ["why"] = Mode == "off" || recovery.State == "green" ? "" : lastWhy,
        // CON-440: each program's answer, only while the tunnel carries traffic; CON-438: the system VPN
        ["ai"] = new JsonArray((Mode == "off" || recovery.State != "green" ? [] : last?.Ai ?? []).Select(x => (JsonNode)new JsonObject
            { ["name"] = x.Name, ["state"] = x.Answer.State, ["host"] = x.Answer.Host, ["code"] = x.Answer.Code }).ToArray()),
        ["vpn"] = Mode != "off" && vpn,
        ["active"] = Active?.Str("id") ?? "", ["profiles"] = NetworkProfiles.Public(Saved), ["max"] = Max,
        ["busy"] = Busy, ["steps"] = NetworkSteps.Snapshot(), ["lines"] = NetworkSteps.Lines(),
        ["pings"] = NetworkPing.Snapshot(Saved.A("profiles").OfType<JsonObject>().Select(p => p.Str("id")))
    };

    /// <summary>CON-369: ping one connection (`id`) or all; answers at once, the results follow in the status.</summary>
    static JsonObject Ping(JsonObject data)
    {
        var raw = Cfg.Load().Raw;
        var id = data.Str("id");
        var list = Saved.A("profiles").OfType<JsonObject>().Where(p => id.Length == 0 || p.Str("id") == id).ToList();
        if (id.Length > 0 && list.Count == 0) throw new NetworkException("failed");
        var targets = list.Select(p =>
        {
            var kind = NetworkProfiles.Kind(p);
            if (p.Str("type") != "system")
            {
                var o = Outbound(p);
                return new NetworkPing.Target(p.Str("id"), kind, o.Str("server"), (int)o.Long("server_port"), o.Count == 0 ? "profile" : "");
            }
            try { var system = SystemProxy(); return new NetworkPing.Target(p.Str("id"), kind, system.Host, system.Port); }
            catch (NetworkException) { return new NetworkPing.Target(p.Str("id"), kind, "", 0, "system"); }
        }).ToList();
        NetworkLog.Write("action", $"ping {(id.Length > 0 ? "one" : "all")} ({targets.Count})");
        _ = NetworkPing.Start(targets, (int)Math.Clamp(raw.Long("network_ping_timeout", 3), 1, 30),
            (int)Math.Clamp(raw.Long("network_ping_parallel", 4), 1, 20),
            (int)Math.Clamp(raw.Long("network_ping_good", 300), 1, 10000), (int)Math.Clamp(raw.Long("network_ping_slow", 800), 1, 60000));
        return Status();
    }

    static bool Full(int count)
    {
        var limit = Max;
        return limit > 0 && count >= limit;
    }

    /// <summary>CON-345: refuse a new connection once the list is full.</summary>
    public static void Room()
    {
        if (Full(Saved.A("profiles").Count)) throw new NetworkException("limit");
    }

    // A site has 30 seconds for the first response. A receipt lets the initiating browser
    // check a long install without resending the action. Never keep a login body in a job.
    static readonly object Jobs = new();
    static Task<JsonObject?>? job;
    static string receipt = "", owner = "", jobProgram = "";   // CON-433: the program an install works on, "" for an SSH setup
    static bool Busy => job is { IsCompleted: false };

    static JsonObject Dispatch(Request r, JsonObject? data)
    {
        if (data == null) return Status();
        var action = data.Str("action");
        if (action == "ping") return Ping(data);  // CON-369: no lock, no wait
        if (action == "clearLog")
        {
            NetworkLog.Clear();
            Audit.Write("network", ("user", r.User), ("action", action), ("mode", Mode));
            return new JsonObject();
        }
        if (action == "log")
            return new JsonObject { ["lines"] = J.Arr(NetworkLog.Tail((int)Math.Clamp(r.Cfg.Raw.Long("network_log_lines", 200), 10, 2000)).Select(EngineText.PlainLogged).ToArray()) };
        lock (Jobs)
        {
            if (action == "progress")
            {
                if (job == null || receipt != data.Str("id") || owner != Auth.Csrf(r.Cookie!)) throw new InvalidDataException();
                if (!job.IsCompleted)
                    return new JsonObject { ["pending"] = receipt, ["steps"] = NetworkSteps.Snapshot(), ["lines"] = NetworkSteps.Lines() };
                var done = job.GetAwaiter().GetResult() ?? throw new InvalidDataException();
                if (done["error"] is { } error) throw new NetworkException(error.GetValue<string>(), done.Str("detail"));
                return done;
            }
            // CON-364: an install or an SSH setup runs alone, but Stop, Use, New, Edit and Delete never wait for it
            if (Busy && action is "install" or "update" or "remove" or "confirm" or "host" or "login" or "cancel") throw new NetworkException("busy");
            if (action is "install" or "update" or "confirm")
            {
                var program = action == "confirm" ? NetworkEngine.SingBox : NetworkEngine.Find(data.Str("program", "sing-box"));
                if (Missing(program) != (action == "install")) throw new InvalidDataException();
                owner = Auth.Csrf(r.Cookie!);
                receipt = Guid.NewGuid().ToString("N");
                jobProgram = action == "confirm" ? "" : program.Id;
                var input = new JsonObject { ["action"] = action, ["id"] = data.Str("id"), ["program"] = program.Id };
                NetworkSteps.Start(action == "confirm" ? ["download", "install", "service", "check"] : ["download", "install"]);
                NetworkSteps.Run("download");
                job = Task.Run<JsonObject?>(() =>
                {
                    try { var done = Job(r, input); NetworkSteps.Done(); return done; }
                    catch (NetworkException e) { NetworkSteps.Fail(e.Code, e.Detail); return new JsonObject { ["error"] = e.Code, ["detail"] = e.Detail }; }
                    catch (Exception e) { NetworkSteps.Fail("failed", e.GetType().Name); return new JsonObject { ["error"] = "failed", ["detail"] = e.GetType().Name }; }
                });
                return new JsonObject { ["pending"] = receipt, ["steps"] = NetworkSteps.Snapshot(), ["lines"] = NetworkSteps.Lines() };
            }
        }
        if (action is "host" or "login" or "cancel")
        {
            // CON-364: an SSH question may take seconds (connect, sign in); it holds no network lock
            if (action != "cancel" && Missing(NetworkEngine.SingBox)) throw new InvalidDataException();
            if (action == "host") Room();
            NetworkLog.Write("ssh", action);
            var result = NetworkSsh.Step(action, data, r);
            NetworkLog.Write("ssh", action + " ok");
            return result;
        }
        JsonObject status;
        lock (Edits) status = Change(r, data);
        if (action == "reset" && Mode == "ssh") NetworkSsh.Check(Active!);
        return status;
    }

    public static void Handle(Request r, JsonObject? data = null)
    {
        // Child errors, importer exceptions and untrusted server output never reach the global error logger.
        try
        {
            r.Reply(200, Dispatch(r, data));
        }
        catch (NetworkException e)
        {
            NetworkLog.Write("action", $"{data.Str("action")} failed: {e.Code} {e.Detail}".Trim());
            var reply = new JsonObject { ["error"] = "net_" + e.Code, ["detail"] = e.Detail };
            if (e.Program.Length > 0) reply["program"] = e.Program;
            r.Reply(400, reply);
        }
        catch (Exception e)
        {
            NetworkLog.Write("action", $"{data.Str("action")} failed: {e.GetType().Name}");
            r.Error(400, "network_action_failed");
        }
    }

    /// <summary>The long jobs (CON-364): only their last step, the commit, takes a lock.</summary>
    static JsonObject Job(Request r, JsonObject data)
    {
        var action = data.Str("action");
        if (action is "install" or "update")
        {
            var program = NetworkEngine.Find(data.Str("program"));
            NetworkLog.Write(program.Id, action + " started");
            try { program.Install(r.Cfg, staged => Commit(program, staged)); }
            catch (Exception e)
            {
                NetworkLog.Write(program.Id, $"{action} failed: {(e is NetworkException n ? $"{n.Code} {n.Detail}".Trim() : e.GetType().Name)}");
                throw;
            }
            NetworkLog.Write(program.Id, action + " done");
            Audit.Write("network", ("user", r.User), ("action", action), ("mode", Mode));
            return Status();
        }
        Room();
        NetworkLog.Write("ssh", "server setup approved");
        var result = NetworkSsh.Step("confirm", data, r);
        // CON-347: the new server is in the list and passed its key check; only now the route moves to it
        lock (Edits) Save((JsonObject)Saved.DeepClone(), result.Str("id"));
        Audit.Write("network", ("user", r.User), ("action", action), ("mode", Mode));
        return Status();
    }

    /// <summary>Puts the checked file in place. CON-370: when the route runs on this program the worker ends it first (no
    /// lock held while it waits) and starts it again after; a route on the other program is not touched (CON-433).</summary>
    static void Commit(NetworkEngine program, string staged)
    {
        bool uses;
        lock (Gate)
        {
            uses = Active is { } used && NetworkEngine.Of(used) == program;
            if (uses) { paused = true; Request(); }
        }
        try
        {
            Settle();
            program.Replace(staged);
            lock (VersionGate) known.Remove(program.Id);
        }
        finally { if (uses) lock (Gate) { paused = false; Restart(); } }
    }

    /// <summary>Waits until the worker has done what was last asked, at most the wait for a program's end.</summary>
    static void Settle()
    {
        var until = Environment.TickCount64 + StopWait + 1000;
        while (Volatile.Read(ref done) != Volatile.Read(ref wanted) && Environment.TickCount64 < until) Thread.Sleep(50);
    }

    /// <summary>CON-434: removes the console's own copy, never one on PATH, and never the program of the connection in use:
    /// Claude and Codex would go direct without the owner's word. Under `Edits`, so no Use comes between.</summary>
    static void Remove(NetworkEngine program)
    {
        if (Active is { } used && NetworkEngine.Of(used) == program) throw new NetworkException("inuse", program: program.Id);
        if (!program.Own) throw new InvalidDataException();
        Settle();
        program.Remove();
        lock (VersionGate) known.Remove(program.Id);
        NetworkLog.Write(program.Id, "removed");
    }

    static JsonObject Change(Request r, JsonObject data)
    {
        var action = data.Str("action");
        var saved = (JsonObject)Saved.DeepClone();
        var list = saved.A("profiles");
        if (!saved.ContainsKey("profiles")) saved["profiles"] = list;
        NetworkLog.Write("action", action == "use" && data.Str("id").Length == 0 ? "stop" : action);   // CON-439
        switch (action)
        {
            case "save":
                Edit(saved, list, data);
                break;
            case "use":
                var id = data.Str("id");
                if (id.Length > 0 && Find(saved, id) == null) throw new NetworkException("failed");
                Save(saved, id);
                break;
            case "delete":
                var gone = Find(saved, data.Str("id")) ?? throw new NetworkException("failed");
                list.Remove(gone);
                Save(saved, saved.Str("active") == gone.Str("id") ? "" : saved.Str("active"));
                break;
            case "remove":
                Remove(NetworkEngine.Find(data.Str("program")));
                break;
            case "reset" when Mode != "off":
                lock (Gate) Restart();
                break;
            default: throw new InvalidDataException();
        }
        Audit.Write("network", ("user", r.User), ("action", action), ("mode", Mode));
        return Status();
    }

    /// <summary>CON-345: New (V2Ray or System) or Edit (the name; a V2Ray link, blank keeps it). Never an SSH server:
    /// that comes only through the checked setup.</summary>
    static void Edit(JsonObject saved, JsonArray list, JsonObject data)
    {
        var name = data.Str("name").Trim();
        if (name.Length is 0 or > 40 || name.Any(char.IsControl)) throw new NetworkException("profile");
        var link = data.Str("profile").Trim();
        var found = Find(saved, data.Str("id"));
        var added = found == null;
        var profile = found ?? new JsonObject { ["id"] = Guid.NewGuid().ToString("N"), ["type"] = data.Str("type") };
        if (added)
        {
            if (profile.Str("type") is not ("v2ray" or "system")) throw new InvalidDataException();
            if (Full(list.Count)) throw new NetworkException("limit");
            if (profile.Str("type") == "v2ray" && link.Length == 0) throw new NetworkException("profile");
            list.Add((JsonNode)profile);
        }
        profile["name"] = name;
        if (link.Length > 0)
        {
            if (profile.Str("type") != "v2ray") throw new InvalidDataException();
            var scheme = link.StartsWith('{') ? "json" : link.Split("://")[0].ToLowerInvariant();
            NetworkLog.Write("link", $"read a {(scheme.Length <= 12 && scheme.All(char.IsAsciiLetterOrDigit) ? scheme : "unknown")} link");
            var raw = Cfg.Load().Raw;
            try
            {
                profile["outbound"] = TunnelProfile.Parse(link, (int)Math.Clamp(raw.Long("network_extra_kb", 16), 1, 256),
                    (int)Math.Clamp(raw.Long("network_extra_decodes", 2), 0, 5),
                    n => NetworkLog.Write("link", $"left out {n} option{(n == 1 ? "" : "s")} of extra"));
            }
            catch (NetworkException e) { NetworkLog.Write("link", "not usable: " + e.Code); throw; }
            catch (Exception e) { NetworkLog.Write("link", "not readable: " + e.GetType().Name); throw new NetworkException("profile"); }
            NetworkLog.Write("link", TunnelProfile.Describe(profile.O("outbound")));
            // CON-368: the page names an imported JSON config as JSON
            if (scheme == "json") profile["source"] = "json";
            else profile.Remove("source");
        }
        NetworkLog.Write("action", added ? "new " + profile.Str("type") : "edit " + profile.Str("type"));
        // A new one becomes the route once it passes its check; an edit keeps the route where it is. CON-433: a new XHTTP
        // link without Xray, or with one that is too old (CON-436), is only kept; its row offers the install or update.
        var waits = NetworkEngine.Of(profile) == NetworkEngine.Xray && (Missing(NetworkEngine.Xray) || Old(NetworkEngine.Xray));
        Save(saved, added && !waits ? profile.Str("id") : saved.Str("active"));
    }

    static Uri SystemProxy()
    {
        var destination = new Uri(Cfg.Load().Raw.Str("network_probe"));
        var target = HttpClient.DefaultProxy.GetProxy(destination);
        if (target == null || target == destination || target.UserInfo.Length != 0 || target.Port <= 0 ||
            target.Scheme is not ("http" or "https" or "socks5" or "socks4" or "socks4a")) throw new NetworkException("system");
        return target;
    }

    static JsonObject Outbound(JsonObject profile) => profile.O("outbound");

    /// <summary>Check the connection that becomes active, then store the list and move the route. A failed check
    /// leaves the store and the running route as they were. Called under `Edits`.</summary>
    static void Save(JsonObject saved, string active)
    {
        var profile = Find(saved, active);
        saved["active"] = profile == null ? "" : active;
        // Only a change of the route is checked and restarts it: a rename or another entry's delete leaves it running.
        var restart = Saved.Str("active") != saved.Str("active") || profile != null &&
            !JsonNode.DeepEquals(Find(Saved, active)?["outbound"], profile["outbound"]);
        var type = profile?.Str("type") ?? "off";
        if (restart && type is ("ssh" or "v2ray"))
        {
            var outbound = Outbound(profile!);
            var program = NetworkEngine.Of(profile!)!;
            if (Missing(program)) throw new NetworkException("need", program: program.Id);
            if (Old(program)) throw new NetworkException("old", program: program.Id);
            if (outbound.Count == 0) throw new NetworkException("profile");
            var started = Environment.TickCount64;
            try { program.Check(program.Config(outbound, FreePort(), Direct)); }
            catch (EngineRefused e)
            {
                var text = EngineText.Plain(e.Text);
                NetworkLog.Write("config", $"{program.Id} refused the config: {TunnelProfile.Refusal(text, outbound)}", longest: NetworkLog.WholeLine);
                // CON-365: the page gets the reason's name; the program's words stay in the log
                throw new NetworkException(TunnelProfile.CheckError(text, outbound), program: program.Id);
            }
            catch (Exception e)
            {
                NetworkLog.Write("config", $"{program.Id} check did not run: {e.GetType().Name}");
                throw new NetworkException("profile", e.GetType().Name, program.Id);
            }
            NetworkLog.Write("config", $"{program.Id} accepted the config in {Environment.TickCount64 - started} ms");
        }
        else if (restart && type == "system") _ = SystemProxy();
        Store.Update(d => { d["network"] = saved; });
        NetworkLog.Write("route", restart ? "moved to " + type : "kept");
        if (restart) lock (Gate) Restart();
    }

    static int FreePort()
    {
        using var socket = new TcpListener(IPAddress.Loopback, 0);
        socket.Start();
        return ((IPEndPoint)socket.LocalEndpoint).Port;
    }

    static int StopWait => (int)Math.Clamp(Cfg.Load().Raw.Long("network_stop_timeout", 15), 1, 120) * 1000;

    /// <summary>Under `Gate`: ask the worker to bring sing-box to the current state (CON-370).</summary>
    static void Request()
    {
        wanted++;
        Kick.Set();
    }

    /// <summary>Under `Gate`: a new start of the route, the counts from zero. CON-372: the loopback address keeps its
    /// port, so running Claude and Codex processes follow the new route; after Stop it leads them straight out.</summary>
    static void Restart()
    {
        revision++;
        recovery = new();
        up = false;
        Volatile.Write(ref lostAt, Sessions.Now);
        lastLine = crash = "";
        lastWhy = "";
        last = null;
        vpn = false;
        if (Mode != "off") proxy ??= new LoopbackProxy();
        if (proxy != null)
        {
            proxy.Direct = Mode == "off";
            proxy.Target = null;   // closed until the worker has started the new route
        }
        address = Mode == "off" ? null : proxy?.Address;
        NetworkLog.Write("route", Mode == "off" ? "off" : "start " + Mode);
        Request();
        Changed.Set();
    }

    /// <summary>CON-370: the only thread that starts or stops sing-box. The process's Exited event never takes `Gate` on
    /// its own thread (CON-364): it hands the work to the thread pool.</summary>
    static void Route()
    {
        while (true)
        {
            Kick.WaitOne();
            try { while (Step()) { } }
            catch (Exception e) { NetworkLog.Write("route", "worker error " + e.GetType().Name); }
        }
    }

    /// <summary>One move of the worker: end the old sing-box and wait for it, then start the wanted one. False when
    /// nothing is left to do.</summary>
    static bool Step()
    {
        Process? old;
        int want;
        string mode;
        JsonObject? outbound = null;
        NetworkEngine? next = null;
        bool run;
        lock (Gate)
        {
            if (done == wanted && leftover == null) return false;
            want = wanted;
            old = child;
            child = null;
            if (proxy != null) proxy.Target = null;
            mode = Mode;
            run = !paused && mode != "off";
            if (run && mode != "system")
            {
                outbound = Outbound(Active!).DeepClone().AsObject();
                next = NetworkEngine.Of(Active!);
            }
        }
        // 1. the old one ends, and the worker waits for its end; no lock is held meanwhile
        foreach (var p in new[] { leftover, old })
        {
            if (p == null) continue;
            if (p == old) NetworkLog.Write(engine.Id, "stopped by the console");
            if (NetworkEngine.End(p, StopWait)) { if (p == leftover) leftover = null; continue; }
            leftover = p;
            NetworkLog.Write(engine.Id, $"the old {engine.Id} did not end in {StopWait / 1000} s; no new start");
            lock (Gate)
            {
                if (want != wanted) return true;
                done = want;
                Crashed($"the old {engine.Id} did not end");
            }
            return false;
        }
        if (!run)
        {
            lock (Gate) if (want == wanted) done = want;
            Changed.Set();
            return true;
        }
        // 2. then the new one starts, still with no lock
        if (next != null) engine = next;
        Process? process = null;
        var reading = Task.CompletedTask;
        Uri target;
        try
        {
            if (mode == "system") target = SystemProxy();
            else
            {
                var port = FreePort();
                var (hosts, secrets) = TunnelProfile.Private(outbound!);
                var source = engine.Id;
                NetworkLog.Write(engine.Id, $"start {TunnelProfile.Describe(outbound!)} local port {port}");
                process = engine.Run(engine.Config(outbound!, port, Direct), line =>
                {
                    var clean = NetworkLog.Clean(EngineText.Plain(line), hosts, secrets);
                    lastLine = clean;
                    NetworkLog.Write(source, clean);
                }, out reading);
                target = new Uri($"http://127.0.0.1:{port}");
            }
        }
        catch (Exception e)
        {
            var why = e is NetworkException n ? n.Code : e.GetType().Name;
            NetworkLog.Write(engine.Id, "did not start: " + why);
            lock (Gate)
                if (want == wanted)
                {
                    done = want;
                    Crashed($"{engine.Id} did not start: {why}");
                }
            return true;
        }
        // 3. it becomes the route only if nothing newer was asked meanwhile; else it ends again at once
        var stale = false;
        lock (Gate)
        {
            if (want != wanted || proxy == null) stale = true;
            else
            {
                child = process;
                childStarted = Environment.TickCount64;
                proxy.Target = target;
                done = want;
            }
        }
        if (stale)
        {
            if (process != null)
            {
                NetworkLog.Write(engine.Id, "stopped a start that is no longer wanted");
                if (!NetworkEngine.End(process, StopWait)) leftover = process;
            }
            return true;
        }
        if (process != null)
        {
            process.Exited += (_, _) => Task.Run(() => Exited(process, reading));
            process.EnableRaisingEvents = true;
            if (process.HasExited) _ = Task.Run(() => Exited(process, reading));
        }
        Changed.Set();
        return true;
    }

    static void Exited(Process process, Task reading)
    {
        // its last words first (the reason of CON-366), outside the lock
        try { reading.Wait(1000); } catch (Exception) { }
        lock (Gate)
        {
            if (child != process) return;
            var code = -1;
            try { code = process.ExitCode; } catch (Exception) { }
            child = null;
            NetworkEngine.Stop(process);   // it has ended: no wait
            if (proxy != null) proxy.Target = null;
            NetworkLog.Write(engine.Id, $"exited with code {code} after {(Environment.TickCount64 - childStarted) / 1000d:0.#} s");
            Crashed($"{engine.Id} ended with code {code}" + (lastLine.Length > 0 ? ": " + lastLine : ""));
        }
    }

    /// <summary>Under `Gate`. CON-359: a lost route retries at once, with no wait for misses; CON-366: `why` stays its reason
    /// until a check passes.</summary>
    static void Crashed(string why)
    {
        lastWhy = crash = why;
        up = false;
        Volatile.Write(ref lostAt, Sessions.Now);
        recovery.Lost(Environment.TickCount64 / 1000d, Retry());
        Changed.Set();
    }

    static int[] Retry()
    {
        try { return NetworkRecovery.Waits(Cfg.Load().Raw.Str("network_retry", "2,5,10,30,60")); }
        catch (ArgumentException) { return [2, 5, 10, 30, 60]; }
    }

    public static void Start()
    {
        NetworkLog.On = true;
        NetworkLog.Write("console", "started");
        lock (Edits)
        lock (Gate)
        {
            // CON-345: the single connection of m327 becomes one profile of the list
            if (Store.Doc["network"] is JsonObject old && !old.ContainsKey("profiles"))
            {
                var moved = NetworkProfiles.Migrate((JsonObject)old.DeepClone());
                Store.Update(d => { d["network"] = moved; });
            }
            Restart();
        }
        // CON-364: the console's own exit never waits for sing-box
        AppDomain.CurrentDomain.ProcessExit += (_, _) => { proxy?.Dispose(); NetworkEngine.Kill(child); NetworkEngine.Kill(leftover); };
        new Thread(Route) { IsBackground = true, Name = "network-route" }.Start();
        new Thread(Watch) { IsBackground = true, Name = "network" }.Start();
    }

    static void Watch()
    {
        while (true)
        {
            // CON-370: no check while the worker moves the route
            if (address == null || Volatile.Read(ref done) != Volatile.Read(ref wanted)) { Changed.WaitOne(); continue; }
            Changed.Reset();
            var cfg = Cfg.Load().Raw;
            var interval = (int)Math.Clamp(cfg.Long("network_interval", 10), 1, 3600);
            int current;
            string route;
            lock (Gate)
            {
                if (address is not { } endpoint || done != wanted) continue;
                current = revision;
                route = endpoint;
            }
            var started = Environment.TickCount64;
            // CON-371: the light probe and the AI addresses, through the route, in parallel; never the proxy or a server
            string[] ai;
            try { ai = NetworkCheck.Addresses(cfg.Str("network_probe_ai", NetworkCheck.Defaults)); }
            catch (ArgumentException) { ai = NetworkCheck.Addresses(NetworkCheck.Defaults); }
            var behind = last is { Ok: true } ? Task.FromResult(vpn) : NetworkPing.Vpn();   // CON-438: asked only before and beside a problem
            NetworkCheck.Result result;
            try { result = NetworkCheck.Run(route, cfg.Str("network_probe"), ai, (int)Math.Clamp(cfg.Long("network_timeout", 5), 1, 60)); }
            catch (Exception e) { result = new(false, 0, e.GetType().Name, []); }
            var inside = behind.GetAwaiter().GetResult();
            var ok = result.Passes;   // CON-373: only the tunnel itself is retried, never for an AI's answer
            var why = result.Why;
            var deadline = started + interval * 1000d;
            lock (Gate)
            {
                var now = Environment.TickCount64 / 1000d;
                if (current == revision)
                {
                    var before = (State, last?.Programs, vpn, lastWhy);
                    var carried = (up, last?.Programs);
                    var retry = recovery.Record(ok, now, (int)Math.Clamp(cfg.Long("network_failures", 3), 1, 100), Retry(), started / 1000d);
                    if (ok)
                    {
                        Interlocked.Exchange(ref lastMs, result.Ms);
                        lastWhy = crash = "";
                    }
                    else lastWhy = crash.Length > 0 ? crash : why;
                    if (!result.Ok) Volatile.Write(ref lostAt, Sessions.Now);
                    up = ok || up && !recovery.Retrying;   // one miss holds nothing
                    var settled = last is not { Ok: true };
                    (last, vpn) = (result, inside);
                    if (up && carried != (up, result.Programs)) Resume.Poke();   // CON-621: what waits for the connection looks now
                    if (before != (State, result.Programs, vpn, lastWhy))   // CON-373: an outage of hours fills no log
                        NetworkLog.Write("check", $"{(ok ? "passed" : "failed (" + why + ")")} in {Environment.TickCount64 - started} ms, state {State}; {result.Programs}{(vpn ? "; inside a system VPN" : "")}");
                    if (retry)   // CON-373: with no last try
                    {
                        NetworkLog.Write("retry", $"attempt {recovery.Attempt} ({lastWhy})");
                        Request();
                    }
                    deadline = Math.Min(deadline, Environment.TickCount64 + recovery.Wait(now, interval) * 1000);
                    // one slow answer of an AI address after a good check is asked again soon, like a miss of the tunnel
                    if (ok && !result.Ok && !settled) deadline = Math.Min(deadline, Environment.TickCount64 + Retry()[0] * 1000d);
                }
            }
            Changed.WaitOne((int)Math.Max(0, deadline - Environment.TickCount64));
        }
    }
}
