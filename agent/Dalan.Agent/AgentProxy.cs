using System.Net;

namespace Dalan.Agent;

/// <summary>
/// AGT-22: the proxy to reach Dalan through, for a network that blocks it: "proxy" of the config file (http, https, socks4,
/// socks4a, socks5). Without it, null: the system's proxy (HTTPS_PROXY, ALL_PROXY), as before.
/// </summary>
public static class AgentProxy
{
    /// <summary>A client for Dalan through <see cref="Of"/>, else the system's proxy.</summary>
    public static HttpClient Client(string server, TimeSpan timeout, AgentConfig config) => Of(config) is { } proxy
        ? new HttpClient(new SocketsHttpHandler { Proxy = proxy, UseProxy = true }) { BaseAddress = new Uri(server), Timeout = timeout }
        : new HttpClient { BaseAddress = new Uri(server), Timeout = timeout };

    public static IWebProxy? Of(AgentConfig config)
    {
        if (config.Proxy is not { Length: > 0 } proxy) return null;
        return Uri.TryCreate(proxy, UriKind.Absolute, out var address)
            && address.Scheme is "http" or "https" or "socks4" or "socks4a" or "socks5"
            ? new WebProxy(address)
            : throw new AgentStopException($"\"proxy\" in the config file is not a proxy address: {proxy} (for example socks5://127.0.0.1:1080).");
    }
}
