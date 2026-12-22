using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Text;

namespace Dalan.WebConsole;

/// <summary>CON-371, CON-437: one real check of the route. The light probe must answer 2xx: the tunnel carries traffic.
/// Each AI address must answer too and not refuse this exit (403 or 451); any other status is an answer. All through the
/// route, in parallel, within `timeout`, with no token. Only a host, a status and a short reason of ours leave.</summary>
public static class NetworkCheck
{
    /// <summary>One address's answer: ok, region (it refuses the server's country), access (it refuses the server's address)
    /// or none (no answer, `Why` says how it failed).</summary>
    public sealed record Answer(string State, string Host, int Code, long Ms, string Why)
    {
        public bool Ok => State == "ok";
    }

    /// <summary>`Passes`: the tunnel carries traffic. `Ai`: Claude's and Codex's own answer.</summary>
    public sealed record Result(bool Passes, long Ms, string Why, IReadOnlyList<(string Name, Answer Answer)> Ai)
    {
        public bool Ok => Passes && Ai.All(x => x.Answer.Ok);
        /// <summary>For the log: every program's result.</summary>
        public string Programs => string.Join(", ", Ai.Select(x => x.Name + " " + (x.Answer.Ok ? "ok" : x.Answer.Why)));
        /// <summary>For the badge of a tunnel that carries traffic: green, partial (one program works) or noai.</summary>
        public string State => Ok ? "green" : Ai.Any(x => x.Answer.Ok) ? "partial" : "noai";
    }

    /// <summary>The API paths Claude Code and Codex call; without a token they answer 405 to a caller they let in.</summary>
    public const string Defaults = "claude=https://api.anthropic.com/v1/messages,codex=https://chatgpt.com/backend-api/codex/responses";

    static readonly string[] Names = ["claude", "codex"];

    /// <summary>An address with the program it is for (`claude=https://…`), or "" for both.</summary>
    static (string Name, string Url) Named(string text) =>
        Names.FirstOrDefault(n => text.StartsWith(n + "=", StringComparison.Ordinal)) is { } name ? (name, text[(name.Length + 1)..]) : ("", text);

    public static string[] Addresses(string text)
    {
        var list = text.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (list.Length > 5 || !list.All(x => Usable(Named(x).Url))) throw new ArgumentException("invalid network value");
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
        var asked = ai.Select(Named).ToArray();
        var all = Task.WhenAll(asked.Select(a => One(http, a.Url, false)).Prepend(One(http, probe, true))).GetAwaiter().GetResult();
        var light = all[0];
        // a program with several addresses works only when all of them do; its first problem is the one to show
        var programs = Names.Select(name => (name, all.Skip(1).Where((_, i) => asked[i].Name == name || asked[i].Name == "").OrderBy(x => x.Ok).FirstOrDefault()))
            .Where(x => x.Item2 != null).Select(x => (x.name, x.Item2!)).ToArray();
        return new(light.Ok, light.Ms, all.FirstOrDefault(x => !x.Ok)?.Why ?? "", programs);
    }

    static async Task<Answer> One(HttpClient http, string address, bool light)
    {
        var host = Uri.TryCreate(address, UriKind.Absolute, out var u) ? u.Host : "?";
        var started = Stopwatch.GetTimestamp();
        long Ms() => (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        try
        {
            using var request = new HttpRequestMessage(light ? HttpMethod.Head : HttpMethod.Get, u);
            using var reply = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            var (ms, code) = (Ms(), (int)reply.StatusCode);
            if (light ? reply.IsSuccessStatusCode : code is not (403 or 451)) return new("ok", host, code, ms, "");
            var state = light ? "none" : await Refusal(reply);
            return new(state, host, code, ms, $"{host}: status {code}" + (light ? "" : $" ({state})"));
        }
        catch (Exception e)
        {
            return new("none", host, 0, Ms(), host + ": " + Reason(e));
        }
    }

    /// <summary>region when the refusal's first 4 KB name the country or region, else access. The words never leave.</summary>
    static async Task<string> Refusal(HttpResponseMessage reply)
    {
        try
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
            using var body = await reply.Content.ReadAsStreamAsync(stop.Token);
            var buffer = new byte[4096];
            var n = await body.ReadAtLeastAsync(buffer, buffer.Length, false, stop.Token);
            var text = Encoding.UTF8.GetString(buffer, 0, n);
            return text.Contains("unsupported_country", StringComparison.OrdinalIgnoreCase) || text.Contains("your region", StringComparison.OrdinalIgnoreCase)
                || text.Contains("your country", StringComparison.OrdinalIgnoreCase) ? "region" : "access";
        }
        catch (Exception) { return "access"; }   // the status alone already refuses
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
