using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-369: a TCP connection straight to a connection's server (never through the route), in the background, at
/// most `parallel` at a time, each within `timeout`. Holds no network lock. A result is its state, ms, tone and reason:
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
    public static Task Start(IReadOnlyList<Target> targets, int timeout, int parallel, int good, int slow)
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
            using var room = new SemaphoreSlim(Math.Max(1, parallel));
            await Task.WhenAll(fresh.Select(async t =>
            {
                await room.WaitAsync();
                try { await One(t, timeout, good, slow); }
                finally { room.Release(); }
            }));
        });
    }

    static async Task One(Target t, int timeout, int good, int slow)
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
