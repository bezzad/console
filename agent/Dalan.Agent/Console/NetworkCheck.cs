using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Authentication;

namespace Dalan.WebConsole;

/// <summary>CON-371: one real check of the route. The light probe must answer 2xx and each AI address must answer at
/// all (any HTTP status), all through the route, in parallel, within `timeout`. Only a host and a short reason leave.</summary>
public static class NetworkCheck
{
    public sealed record Result(bool Ok, long Ms, string Why);

    public static string[] Addresses(string text)
    {
        var list = text.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (list.Length > 5 || !list.All(Usable)) throw new ArgumentException("invalid network value");
        return list;
    }

    public static bool Usable(string text) => Uri.TryCreate(text, UriKind.Absolute, out var u) && u.Scheme == "https" &&
        u.UserInfo.Length == 0 && u.Fragment.Length == 0 && u.Query.Length == 0;

    public static Result Run(string route, string probe, IReadOnlyList<string> ai, int timeout)
    {
        using var http = new HttpClient(new SocketsHttpHandler
        {
            Proxy = new WebProxy(route), UseProxy = true, AllowAutoRedirect = false, PooledConnectionLifetime = TimeSpan.Zero
        }) { Timeout = TimeSpan.FromSeconds(timeout) };
        var all = new[] { One(http, probe, true) }.Concat(ai.Select(a => One(http, a, false))).ToArray();
        var results = Task.WhenAll(all).GetAwaiter().GetResult();
        var failed = results.FirstOrDefault(r => !r.Ok);
        return failed ?? results[0];
    }

    static async Task<Result> One(HttpClient http, string address, bool light)
    {
        var host = Uri.TryCreate(address, UriKind.Absolute, out var u) ? u.Host : "?";
        var started = Stopwatch.GetTimestamp();
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Head, u);
            using var reply = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            var ms = (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            return light && !reply.IsSuccessStatusCode ? new(false, ms, $"{host}: status {(int)reply.StatusCode}") : new(true, ms, "");
        }
        catch (Exception e)
        {
            return new(false, (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds, host + ": " + Reason(e));
        }
    }

    /// <summary>A short reason in plain words; never the proxy, the server or a message of the remote side.</summary>
    public static string Reason(Exception e) => e switch
    {
        TaskCanceledException or TimeoutException => "timeout",
        HttpRequestException { HttpRequestError: HttpRequestError.ProxyTunnelError } => "the tunnel refused the connection",
        HttpRequestException { HttpRequestError: HttpRequestError.SecureConnectionError } => "TLS failed (no traffic through the tunnel)",
        HttpRequestException { HttpRequestError: HttpRequestError.ResponseEnded } => "the connection closed (no traffic through the tunnel)",
        HttpRequestException { HttpRequestError: HttpRequestError.NameResolutionError } => "name not resolved",
        HttpRequestException { InnerException: SocketException { SocketErrorCode: SocketError.ConnectionRefused } } => "the local proxy refused",
        HttpRequestException { InnerException: AuthenticationException } => "TLS failed (no traffic through the tunnel)",
        HttpRequestException { InnerException: IOException } => "the connection closed (no traffic through the tunnel)",
        HttpRequestException h => "no connection (" + h.HttpRequestError + ")",
        _ => e.GetType().Name
    };
}
