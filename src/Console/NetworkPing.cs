using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-369: a TCP connection straight to a connection's server (never through the route), in the background, at
/// most `parallel` at a time, each within `timeout`. `nowhere`: a test's address for "nobody has it". Holds no network lock. A result is its state, ms, tone and reason:
/// never a host, link or key. The log has the kind, a masked host and the port.</summary>
public static class NetworkPing
{
    public readonly record struct Target(string Id, string Kind, string Host, int Port, string Error = "");

    static readonly object Gate = new();
    static readonly Dictionary<string, JsonObject> results = [];

    public static string Tone(double ms, int good, int slow) => ms < good ? "good" : ms < slow ? "fair" : "slow";

    /// <summary>A short reason: timeout, dns, refused, unreachable or failed.</summary>
    public static string Reason(Exception e) => e switch
    {
        OperationCanceledException or TimeoutException => "timeout",
        SocketException { SocketErrorCode: SocketError.HostNotFound or SocketError.TryAgain or SocketError.NoData } => "dns",
        SocketException { SocketErrorCode: SocketError.ConnectionRefused } => "refused",
        SocketException { SocketErrorCode: SocketError.NetworkUnreachable or SocketError.HostUnreachable or SocketError.NetworkDown } => "unreachable",
        SocketException { SocketErrorCode: SocketError.TimedOut } => "timeout",
        _ => "failed"
    };

    /// <summary>CON-369: a reserved address that nobody has (RFC 5737).</summary>
    static readonly IPEndPoint Nowhere = new(IPAddress.Parse("192.0.2.1"), 443);

    /// <summary>CON-369, CON-438: a system VPN (a TUN) that accepts a connection to an address nobody has: it answers in
    /// every server's place, so the time of a connection says nothing about the server.</summary>
    public static async Task<bool> Vpn(IPEndPoint? nowhere = null)
    {
        nowhere ??= Nowhere;
        try
        {
            using var stop = new CancellationTokenSource(1000);   // a VPN on this computer answers in a few ms
            using var tcp = new TcpClient(nowhere.AddressFamily);
            await tcp.ConnectAsync(nowhere, stop.Token);
            return true;
        }
        catch (Exception) { return false; }
    }

    /// <summary>The home network's own addresses: a system VPN leaves them alone.</summary>
    static bool Near(IPAddress ip) => IPAddress.IsLoopback(ip) || ip.IsIPv6LinkLocal || ip.IsIPv6UniqueLocal ||
        ip.AddressFamily == AddressFamily.InterNetwork && ip.GetAddressBytes() is [10, ..] or [192, 168, ..] or [169, 254, ..] or [172, >= 16 and <= 31, ..];

    /// <summary>The results of these ids (a deleted connection's result is left out).</summary>
    public static JsonObject Snapshot(IEnumerable<string> ids)
    {
        var result = new JsonObject();
        lock (Gate)
            foreach (var id in ids)
                if (results.TryGetValue(id, out var r)) result[id] = r.DeepClone();
        return result;
    }

    static void Set(string id, JsonObject value)
    {
        lock (Gate) results[id] = value;
    }

    /// <summary>Marks each target "run" and returns at once; a target already running is not started twice.</summary>
    public static Task Start(IReadOnlyList<Target> targets, int timeout, int parallel, int good, int slow, IPEndPoint? nowhere = null)
    {
        var fresh = new List<Target>();
        lock (Gate)
            foreach (var t in targets)
            {
                if (results.TryGetValue(t.Id, out var r) && r.Str("state") == "run") continue;
                results[t.Id] = new JsonObject { ["state"] = "run" };
                fresh.Add(t);
            }
        if (fresh.Count == 0) return Task.CompletedTask;
        return Task.Run(async () =>
        {
            var vpn = Vpn(nowhere);
            using var room = new SemaphoreSlim(Math.Max(1, parallel));
            await Task.WhenAll(fresh.Select(async t =>
            {
                await room.WaitAsync();
                try { await One(t, timeout, good, slow, vpn, nowhere != null); }
                finally { room.Release(); }
            }));
        });
    }

    static async Task One(Target t, int timeout, int good, int slow, Task<bool> vpn, bool everywhere)
    {
        var label = $"type={t.Kind} host={NetworkLog.Host(t.Host)} port={t.Port}";
        if (t.Error.Length > 0)
        {
            Set(t.Id, new JsonObject { ["state"] = "fail", ["why"] = t.Error });
            NetworkLog.Write("ping", $"type={t.Kind} failed ({t.Error})");
            return;
        }
        try
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(timeout));
            IPAddress[] addresses = IPAddress.TryParse(t.Host.Trim('[', ']'), out var ip) ? [ip] : await Dns.GetHostAddressesAsync(t.Host, stop.Token);
            if (addresses.Length == 0) throw new SocketException((int)SocketError.HostNotFound);
            using var tcp = new TcpClient(addresses[0].AddressFamily);
            var started = Stopwatch.GetTimestamp();
            await tcp.ConnectAsync(addresses[0], t.Port, stop.Token);
            var ms = (int)Math.Max(1, Math.Round(Stopwatch.GetElapsedTime(started).TotalMilliseconds));
            if ((everywhere || !Near(addresses[0])) && await vpn)
            {
                Set(t.Id, new JsonObject { ["state"] = "vpn" });
                NetworkLog.Write("ping", $"{label}: the system VPN answered, not the server ({ms} ms)");
                return;
            }
            Set(t.Id, new JsonObject { ["state"] = "ok", ["ms"] = ms, ["tone"] = Tone(ms, good, slow) });
            NetworkLog.Write("ping", $"{label} {ms} ms");
        }
        catch (Exception e)
        {
            var why = Reason(e);
            Set(t.Id, new JsonObject { ["state"] = "fail", ["why"] = why });
            NetworkLog.Write("ping", $"{label} failed ({why})");
        }
    }
}
