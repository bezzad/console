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
    static readonly object Gate = new();
    static readonly AutoResetEvent Changed = new(false);
    static NetworkRecovery recovery = new();
    static LoopbackProxy? proxy;
    static Process? child;
    static volatile string? address;
    static int revision;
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
        var file = SingBox.Binary ?? "";
        var stamp = file.Length > 0 ? File.GetLastWriteTimeUtc(file) : default;
        if (file != knownFile || stamp != knownStamp)
        {
            knownVersion = SingBox.Installed();
            knownFile = file;
            knownStamp = stamp;
        }
        return knownVersion;
    }

    static int Max => (int)Math.Clamp(Cfg.Load().Raw.Long("network_profiles", 10), 1, 100);

    static JsonObject Status() => new()
    {
        ["mode"] = Mode, ["state"] = Mode == "off" ? "off" : recovery.State, ["version"] = Version(),
        ["attempt"] = Mode == "off" ? 0 : recovery.Attempt,
        ["active"] = Active?.Str("id") ?? "", ["profiles"] = NetworkProfiles.Public(Saved), ["max"] = Max,
        ["steps"] = NetworkSteps.Snapshot()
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

    static JsonObject Dispatch(Request r, JsonObject? data)
    {
        var action = data.Str("action");
        lock (Jobs)
        {
            if (action == "progress")
            {
                if (job == null || receipt != data.Str("id") || owner != Auth.Csrf(r.Cookie!)) throw new InvalidDataException();
                if (!job.IsCompleted) return new JsonObject { ["pending"] = receipt, ["steps"] = NetworkSteps.Snapshot() };
                var done = job.GetAwaiter().GetResult() ?? throw new InvalidDataException();
                if (done["error"] is { } error) throw new NetworkException(error.GetValue<string>());
                return done;
            }
            if (job is { IsCompleted: false })
            {
                if (data != null) throw new InvalidDataException();
                return new JsonObject { ["busy"] = true };
            }
            if (action is "install" or "update" or "confirm")
            {
                owner = Auth.Csrf(r.Cookie!);
                receipt = Guid.NewGuid().ToString("N");
                var input = new JsonObject { ["action"] = action, ["id"] = data.Str("id") };
                NetworkSteps.Start(action == "confirm" ? ["download", "install", "service", "check"] : ["download", "install"]);
                job = Task.Run<JsonObject?>(() =>
                {
                    try { lock (Gate) { var done = Change(r, input); NetworkSteps.Done(); return done; } }
                    catch (NetworkException e) { NetworkSteps.Fail(e.Code); return new JsonObject { ["error"] = e.Code }; }
                    catch (Exception) { NetworkSteps.Fail("failed"); return null; }
                });
                return new JsonObject { ["pending"] = receipt, ["steps"] = NetworkSteps.Snapshot() };
            }
        }
        lock (Gate) return data == null ? Status() : Change(r, data);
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
            r.Error(400, "net_" + e.Code);
        }
        catch (Exception)
        {
            r.Error(400, "network_action_failed");
        }
    }

    static JsonObject Change(Request r, JsonObject data)
    {
        var action = data.Str("action");
        var saved = (JsonObject)Saved.DeepClone();
        var list = saved.A("profiles");
        if (!saved.ContainsKey("profiles")) saved["profiles"] = list;
        switch (action)
        {
            case "install" or "update":
                if ((action == "install") != (Version().Length == 0)) throw new InvalidDataException();
                SingBox.Install(r.Cfg, staged =>
                {
                    NetworkSteps.Run("install");
                    var running = child != null;
                    if (running) StopChild();
                    try { SingBox.Replace(staged); knownFile = ""; }
                    finally { if (running) Restart(keepPort: true); }
                });
                break;
            case "host" or "login" or "cancel" or "confirm":
                if (action != "cancel" && Version().Length == 0) throw new InvalidDataException();
                if (action is "host" or "confirm") Room();
                var result = NetworkSsh.Step(action, data, r);
                if (action != "confirm") return result;
                // CON-347: the new server is in the list and passed its key check; only now the route moves to it
                Save((JsonObject)Saved.DeepClone(), result.Str("id"));
                break;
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
                Restart(keepPort: true);
                if (Mode == "ssh") NetworkSsh.Check(Active!);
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
            try { profile["outbound"] = TunnelProfile.Parse(link); }
            catch (Exception e) when (e is not NetworkException) { throw new NetworkException("profile"); }
        }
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
    /// leaves the store and the running route as they were.</summary>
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
            if (Version().Length == 0 || outbound.Count == 0) throw new NetworkException("profile");
            try { using var check = SingBox.Run(TunnelProfile.Config(outbound, FreePort()), true); }
            catch (SingBoxRefused e) { throw new NetworkException(TunnelProfile.CheckError(e.Text, outbound)); }
            catch (Exception) { throw new NetworkException("profile"); }
        }
        else if (restart && type == "system") _ = SystemProxy();
        Store.Update(d => { d["network"] = saved; });
        if (restart) Restart();
    }

    static int FreePort()
    {
        using var socket = new TcpListener(IPAddress.Loopback, 0);
        socket.Start();
        return ((IPEndPoint)socket.LocalEndpoint).Port;
    }

    static void StopChild()
    {
        if (proxy != null) proxy.Target = null;
        var old = child;
        child = null;
        SingBox.Stop(old);
    }

    static void Restart(bool keepPort = false)
    {
        revision++;
        recovery = new();
        if (!keepPort)
        {
            proxy?.Dispose();
            proxy = null;
            address = Mode == "off" ? null : "http://127.0.0.1:0";
        }
        Reconnect();
        Changed.Set();
    }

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
                var process = SingBox.Run(TunnelProfile.Config(Outbound(Active!), port), false);
                child = process;
                process.Exited += (_, _) =>
                {
                    lock (Gate)
                    {
                        if (child != process) return;
                        if (proxy != null) proxy.Target = null;
                        recovery.Lost(Environment.TickCount64 / 1000d, Retry()); // CON-359: no wait for misses
                        Changed.Set();
                    }
                };
                proxy.Target = new Uri($"http://127.0.0.1:{port}");
                process.EnableRaisingEvents = true;
            }
            address = proxy.Address;
        }
        catch (Exception) { /* retry only through the backoff loop */ }
    }

    static int[] Retry()
    {
        try { return NetworkRecovery.Waits(Cfg.Load().Raw.Str("network_retry", "2,5,10,30,60")); }
        catch (ArgumentException) { return [2, 5, 10, 30, 60]; }
    }

    public static void Start()
    {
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
        AppDomain.CurrentDomain.ProcessExit += (_, _) => { proxy?.Dispose(); SingBox.Stop(child); };
        new Thread(Watch) { IsBackground = true, Name = "network" }.Start();
    }

    static void Watch()
    {
        while (true)
        {
            if (address == null) { Changed.WaitOne(); continue; }
            Changed.Reset();
            var cfg = Cfg.Load().Raw;
            var interval = (int)Math.Clamp(cfg.Long("network_interval", 10), 1, 3600);
            int current;
            string route;
            lock (Gate)
            {
                if (address is not { } endpoint) continue;
                current = revision;
                route = endpoint;
            }
            var started = Environment.TickCount64;
            var ok = false;
            try
            {
                using var http = new HttpClient(new SocketsHttpHandler { Proxy = new WebProxy(route), AllowAutoRedirect = false })
                { Timeout = TimeSpan.FromSeconds(Math.Clamp(cfg.Long("network_timeout", 5), 1, 60)) };
                using var request = new HttpRequestMessage(HttpMethod.Head, new Uri(cfg.Str("network_probe")));
                using var reply = http.Send(request, HttpCompletionOption.ResponseHeadersRead);
                ok = reply.IsSuccessStatusCode;
            }
            catch (Exception) { /* never log the proxy or target */ }
            var deadline = started + interval * 1000d;
            lock (Gate)
            {
                var now = Environment.TickCount64 / 1000d;
                if (current == revision)
                {
                    if (recovery.Record(ok, now, (int)Math.Clamp(cfg.Long("network_failures", 3), 1, 100), Retry())) Reconnect();
                    deadline = Math.Min(deadline, Environment.TickCount64 + recovery.Wait(now, interval) * 1000);
                }
            }
            Changed.WaitOne((int)Math.Max(0, deadline - Environment.TickCount64));
        }
    }
}
