using System.Diagnostics;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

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

    /// <summary>True when a new try is due now.</summary>
    public bool Record(bool ok, double now, int threshold, IReadOnlyList<int> waits)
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
            else State = "orange";
            return false;
        }
        if (now < next) return false;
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

// Keep a stable local address across restarts. Once the selected route fails, connections
// fail closed. No changes to HttpClient.DefaultProxy, process-wide environment or OS routes.
sealed class LoopbackProxy : IDisposable
{
    readonly TcpListener listener = new(IPAddress.Loopback, 0);
    readonly CancellationTokenSource stop = new();
    public volatile Uri? Target;
    public string Address => $"{(Target?.Scheme is { } scheme && scheme.StartsWith("socks") ? scheme : "http")}://{listener.LocalEndpoint}";

    public LoopbackProxy()
    {
        listener.Start();
        _ = Accept(stop.Token);
    }

    async Task Accept(CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                var client = await listener.AcceptTcpClientAsync(token);
                if (Target is { } target) _ = Relay(client, target, token);
                else client.Dispose();
            }
        }
        catch (Exception) when (token.IsCancellationRequested) { }
    }

    static async Task Relay(TcpClient client, Uri target, CancellationToken token)
    {
        using var upstream = new TcpClient();
        using (client)
        try
        {
            await upstream.ConnectAsync(target.Host, target.Port, token);
            using var tls = target.Scheme == "https" ? new SslStream(upstream.GetStream()) : null;
            if (tls != null) await tls.AuthenticateAsClientAsync(new SslClientAuthenticationOptions { TargetHost = target.Host }, token);
            Stream remote = tls is null ? upstream.GetStream() : tls;
            var local = client.GetStream();
            await await Task.WhenAny(local.CopyToAsync(remote, token), remote.CopyToAsync(local, token));
        }
        catch (Exception) { /* closing either half closes the other */ }
    }

    public void Dispose()
    {
        stop.Cancel();
        listener.Stop();
        stop.Dispose();
    }
}

static class ConsoleNetwork
{
    // CON-364: two locks, always taken in this order. `Edits` keeps one change at a time and may wait for a sing-box
    // check (a few seconds); it is never held by an install, a download or an SSH session. `Gate` guards the route
    // (proxy, child, recovery) for short steps only. A status read takes neither.
    static readonly object Edits = new();
    static readonly object Gate = new();
    static readonly object VersionGate = new();
    static readonly AutoResetEvent Changed = new(false);
    static NetworkRecovery recovery = new();
    static LoopbackProxy? proxy;
    static Process? child;
    static long childStarted;
    static volatile string? address;
    static int revision;
    // CON-366: sing-box exits (or fails to start) in a row with no passed check; at `network_crashes` the route stops
    static int crashes;
    static JsonObject? stopped;
    static volatile string lastLine = "";
    static string knownVersion = "", knownFile = "";
    static DateTime knownStamp;
    static JsonObject Saved => Store.Doc.O("network");
    static JsonObject? Find(JsonObject saved, string id) =>
        id.Length == 0 ? null : saved.A("profiles").OfType<JsonObject>().FirstOrDefault(p => p.Str("id") == id);
    static JsonObject? Active => Find(Saved, Saved.Str("active"));
    static string Mode => Active?.Str("type") ?? "off";
    public static string? Address => address;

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
            "install_timeout" => (10, 900), "reality_port" => (1, 65535), "profiles" => (1, 100),
            "crashes" => (1, 100), "log_kb" => (16, 10240), "log_files" => (1, 20), "log_lines" => (10, 2000),
            "probe" when Uri.TryCreate(value, UriKind.Absolute, out var u) && u.Scheme == "https" &&
                u.UserInfo.Length == 0 && u.Fragment.Length == 0 && u.Query.Length == 0 => (0, 0),
            "retry" when NetworkRecovery.Waits(value).Length > 0 => (0, 0),
            "reality_host" when Uri.CheckHostName(value) == UriHostNameType.Dns => (0, 0),
            "direct" when value.Split(',', StringSplitOptions.TrimEntries).All(x => Uri.CheckHostName(x) == UriHostNameType.Dns) => (0, 0),
            _ => throw new ArgumentException("invalid network option")
        };
        JsonNode option = value;
        if (min > 0)
        {
            if (!long.TryParse(value, out var n) || n < min || n > max) throw new ArgumentException("invalid network value");
            option = n;
        }
        Cfg.Set(c => c["network_" + key] = option);
        Audit.Write("network_option", ("option", key));
    }

    static string Version()
    {
        lock (VersionGate)
        {
            var file = SingBox.Binary ?? "";
            var stamp = file.Length > 0 ? File.GetLastWriteTimeUtc(file) : default;
            if (file != knownFile || stamp != knownStamp)
            {
                knownVersion = SingBox.Installed();
                knownFile = file;
                knownStamp = stamp;
                NetworkLog.Write("sing-box", knownVersion.Length > 0 ? "found version " + knownVersion : "not installed");
            }
            return knownVersion;
        }
    }

    static int Max => (int)Math.Clamp(Cfg.Load().Raw.Long("network_profiles", 10), 1, 100);
    static int MaxCrashes => (int)Math.Clamp(Cfg.Load().Raw.Long("network_crashes", 5), 1, 100);

    static string State => Mode == "off" ? "off" : stopped != null ? "failed" : recovery.State;

    static JsonObject Status() => new()
    {
        ["mode"] = Mode, ["state"] = State, ["version"] = Version(),
        ["attempt"] = Mode == "off" ? 0 : recovery.Attempt,
        ["reason"] = Mode == "off" ? null : stopped?.DeepClone(),
        ["active"] = Active?.Str("id") ?? "", ["profiles"] = NetworkProfiles.Public(Saved), ["max"] = Max,
        ["busy"] = Busy, ["steps"] = NetworkSteps.Snapshot(), ["lines"] = NetworkSteps.Lines()
    };

    /// <summary>CON-345: refuse a new connection once the list is full.</summary>
    public static void Room()
    {
        if (Saved.A("profiles").Count >= Max) throw new NetworkException("limit");
    }

    // A site has 30 seconds for the first response. A receipt lets the initiating browser
    // check a long install without resending the action. Never keep a login body in a job.
    static readonly object Jobs = new();
    static Task<JsonObject?>? job;
    static string receipt = "", owner = "";
    static bool Busy => job is { IsCompleted: false };

    static JsonObject Dispatch(Request r, JsonObject? data)
    {
        if (data == null) return Status();
        var action = data.Str("action");
        if (action == "log")
            return new JsonObject { ["lines"] = J.Arr(NetworkLog.Tail((int)Math.Clamp(r.Cfg.Raw.Long("network_log_lines", 200), 10, 2000))) };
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
            if (Busy && action is "install" or "update" or "confirm" or "host" or "login" or "cancel") throw new NetworkException("busy");
            if (action is "install" or "update" or "confirm")
            {
                if (action == "confirm" ? Version().Length == 0 : (action == "install") != (Version().Length == 0)) throw new InvalidDataException();
                owner = Auth.Csrf(r.Cookie!);
                receipt = Guid.NewGuid().ToString("N");
                var input = new JsonObject { ["action"] = action, ["id"] = data.Str("id") };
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
            if (action != "cancel" && Version().Length == 0) throw new InvalidDataException();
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
            r.Reply(400, new JsonObject { ["error"] = "net_" + e.Code, ["detail"] = e.Detail });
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
            NetworkLog.Write("sing-box", action + " started");
            SingBox.Install(r.Cfg, staged =>
            {
                NetworkSteps.Run("install");
                lock (Gate)
                {
                    var running = child != null;
                    if (running) StopChild();
                    try { SingBox.Replace(staged); lock (VersionGate) knownFile = ""; }
                    finally { if (running) Restart(keepPort: true); }
                }
            });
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

    static JsonObject Change(Request r, JsonObject data)
    {
        var action = data.Str("action");
        var saved = (JsonObject)Saved.DeepClone();
        var list = saved.A("profiles");
        if (!saved.ContainsKey("profiles")) saved["profiles"] = list;
        NetworkLog.Write("action", action);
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
            case "reset" when Mode != "off":
                lock (Gate) Restart(keepPort: true);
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
            if (list.Count >= Max) throw new NetworkException("limit");
            if (profile.Str("type") == "v2ray" && link.Length == 0) throw new NetworkException("profile");
            list.Add((JsonNode)profile);
        }
        profile["name"] = name;
        if (link.Length > 0)
        {
            if (profile.Str("type") != "v2ray") throw new InvalidDataException();
            var scheme = link.StartsWith('{') ? "json" : link.Split("://")[0].ToLowerInvariant();
            NetworkLog.Write("link", $"read a {(scheme.Length <= 12 && scheme.All(char.IsAsciiLetterOrDigit) ? scheme : "unknown")} link");
            try { profile["outbound"] = TunnelProfile.Parse(link); }
            catch (NetworkException e) { NetworkLog.Write("link", "not usable: " + e.Code); throw; }
            catch (Exception e) { NetworkLog.Write("link", "not readable: " + e.GetType().Name); throw new NetworkException("profile"); }
            NetworkLog.Write("link", TunnelProfile.Describe(profile.O("outbound")));
        }
        NetworkLog.Write("action", added ? "new " + profile.Str("type") : "edit " + profile.Str("type"));
        // A new one becomes the route once it passes its check; an edit keeps the route where it is.
        Save(saved, added ? profile.Str("id") : saved.Str("active"));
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
            if (Version().Length == 0) throw new NetworkException("need");
            if (outbound.Count == 0) throw new NetworkException("profile");
            var started = Environment.TickCount64;
            try { using var check = SingBox.Run(TunnelProfile.Config(outbound, FreePort()), true); }
            catch (SingBoxRefused e)
            {
                var detail = TunnelProfile.Refusal(e.Text, outbound);
                NetworkLog.Write("config", "sing-box refused the config: " + detail);
                throw new NetworkException(TunnelProfile.CheckError(e.Text, outbound), detail);
            }
            catch (Exception e)
            {
                NetworkLog.Write("config", "sing-box check did not run: " + e.GetType().Name);
                throw new NetworkException("profile", e.GetType().Name);
            }
            NetworkLog.Write("config", $"sing-box accepted the config in {Environment.TickCount64 - started} ms");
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

    /// <summary>Under `Gate`. The process's Exited event never takes `Gate` on its own thread (CON-364): it hands the
    /// work to the thread pool, so a kill here can never wait on a handler that waits on this lock.</summary>
    static void StopChild()
    {
        if (proxy != null) proxy.Target = null;
        var old = child;
        child = null;
        if (old == null) return;
        NetworkLog.Write("sing-box", "stopped by the console");
        SingBox.Stop(old);
    }

    /// <summary>Under `Gate`: a new start of the route, the counts from zero.</summary>
    static void Restart(bool keepPort = false)
    {
        revision++;
        recovery = new();
        crashes = 0;
        stopped = null;
        lastLine = "";
        if (!keepPort)
        {
            proxy?.Dispose();
            proxy = null;
            address = Mode == "off" ? null : "http://127.0.0.1:0";
        }
        NetworkLog.Write("route", Mode == "off" ? "off" : "start " + Mode);
        Reconnect();
        Changed.Set();
    }

    /// <summary>Under `Gate`.</summary>
    static void Reconnect()
    {
        try
        {
            StopChild();
            if (Mode == "off") return;
            proxy ??= new LoopbackProxy();
            address = proxy.Address;
            if (Mode == "system") proxy.Target = SystemProxy();
            else
            {
                var port = FreePort();
                var outbound = Outbound(Active!);
                var (hosts, secrets) = TunnelProfile.Private(outbound);
                NetworkLog.Write("sing-box", $"start {TunnelProfile.Describe(outbound)} local port {port}");
                var process = SingBox.Run(TunnelProfile.Config(outbound, port), false, line =>
                {
                    var clean = NetworkLog.Clean(line, hosts, secrets);
                    lastLine = clean;
                    NetworkLog.Write("sing-box", clean);
                }, out var reading);
                child = process;
                childStarted = Environment.TickCount64;
                process.Exited += (_, _) => Task.Run(() => Exited(process, reading));
                proxy.Target = new Uri($"http://127.0.0.1:{port}");
                process.EnableRaisingEvents = true;
                if (process.HasExited) _ = Task.Run(() => Exited(process, reading));
            }
            address = proxy.Address;
        }
        catch (Exception e)
        {
            NetworkLog.Write("sing-box", "did not start: " + (e is NetworkException n ? n.Code : e.GetType().Name));
            Crashed(-1);
        }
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
            SingBox.Stop(process);
            if (proxy != null) proxy.Target = null;
            NetworkLog.Write("sing-box", $"exited with code {code} after {(Environment.TickCount64 - childStarted) / 1000d:0.#} s");
            Crashed(code);
        }
    }

    /// <summary>Under `Gate`. CON-359: a lost route retries at once; CON-366: at `network_crashes` exits in a row with no
    /// passed check the route stops, closed, with the reason, until Reset, Use or a restart.</summary>
    static void Crashed(int code)
    {
        crashes++;
        if (crashes >= MaxCrashes)
        {
            stopped = new JsonObject { ["count"] = crashes, ["code"] = code, ["line"] = lastLine };
            StopChild();
            NetworkLog.Write("route", $"stopped after {crashes} failed starts of sing-box in a row");
        }
        else recovery.Lost(Environment.TickCount64 / 1000d, Retry()); // CON-359: no wait for misses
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
        AppDomain.CurrentDomain.ProcessExit += (_, _) => { proxy?.Dispose(); SingBox.Kill(child); };
        new Thread(Watch) { IsBackground = true, Name = "network" }.Start();
    }

    static void Watch()
    {
        while (true)
        {
            if (address == null || stopped != null) { Changed.WaitOne(); continue; }
            Changed.Reset();
            var cfg = Cfg.Load().Raw;
            var interval = (int)Math.Clamp(cfg.Long("network_interval", 10), 1, 3600);
            int current;
            string route;
            lock (Gate)
            {
                if (address is not { } endpoint || stopped != null) continue;
                current = revision;
                route = endpoint;
            }
            var started = Environment.TickCount64;
            var ok = false;
            var why = "";
            try
            {
                using var http = new HttpClient(new SocketsHttpHandler { Proxy = new WebProxy(route), AllowAutoRedirect = false })
                { Timeout = TimeSpan.FromSeconds(Math.Clamp(cfg.Long("network_timeout", 5), 1, 60)) };
                using var request = new HttpRequestMessage(HttpMethod.Head, new Uri(cfg.Str("network_probe")));
                using var reply = http.Send(request, HttpCompletionOption.ResponseHeadersRead);
                ok = reply.IsSuccessStatusCode;
                why = "status " + (int)reply.StatusCode;
            }
            catch (Exception e) { why = e is TaskCanceledException ? "timeout" : e.GetType().Name; /* never the proxy or target */ }
            var deadline = started + interval * 1000d;
            lock (Gate)
            {
                var now = Environment.TickCount64 / 1000d;
                if (current == revision && stopped == null)
                {
                    var before = recovery.State;
                    var retry = recovery.Record(ok, now, (int)Math.Clamp(cfg.Long("network_failures", 3), 1, 100), Retry());
                    if (ok) crashes = 0;
                    if (recovery.State != before || !ok)
                        NetworkLog.Write("check", $"{(ok ? "passed" : "failed (" + why + ")")} in {Environment.TickCount64 - started} ms, state {recovery.State}");
                    if (retry)
                    {
                        NetworkLog.Write("retry", $"attempt {recovery.Attempt}");
                        Reconnect();
                    }
                    deadline = Math.Min(deadline, Environment.TickCount64 + recovery.Wait(now, interval) * 1000);
                }
            }
            Changed.WaitOne((int)Math.Max(0, deadline - Environment.TickCount64));
        }
    }
}
