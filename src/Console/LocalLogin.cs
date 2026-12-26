using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>
/// CON-471: the provider `local`, for a console with no gateway in front: only a browser on this computer gets in, with a
/// link of `console open` that works once and soon ends, then the cookie. A request that came through any proxy or tunnel is
/// refused, so a tunnel to this port opens nothing.
/// </summary>
static partial class LocalLogin
{
    public const string Provider = "local", Page = "/open";

    static readonly Dictionary<string, long> Used = new();
    static long began = long.MaxValue;  // no link before the server runs

    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>The server starts: a link made before is not taken, so a restart never makes a used one good again.</summary>
    public static void Begin() => began = Now;

    /// <summary>Signed with the cookie's key; nothing is written to disk.</summary>
    public static string Link(Cfg cfg)
    {
        var raw = $"{Now}.{Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32))}";
        return $"http://127.0.0.1:{cfg.Port}{Page}?t={raw}.{Sign(raw)}";
    }

    static string Sign(string raw) => Auth.Sign("open:" + raw);

    /// <summary>True once for a link of <see cref="Link"/> that is not too old.</summary>
    public static bool Take(Cfg cfg, string token)
    {
        var dot = token.LastIndexOf('.');
        if (dot < 0) return false;
        var (raw, sign) = (token[..dot], token[(dot + 1)..]);
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(sign), Encoding.UTF8.GetBytes(Sign(raw)))) return false;
        if (!long.TryParse(raw.Split('.')[0], out var made)) return false;
        var (now, life) = (Now, cfg.OpenTtl * 1000);
        if (made < began || made > now || now - made > life) return false;
        lock (Used)
        {
            foreach (var old in Used.Where(u => now - u.Value > life).Select(u => u.Key).ToList()) Used.Remove(old);
            return Used.TryAdd(raw, made);
        }
    }

    public static (string? User, double At, string Why) Identify(Request r)
    {
        if (Refuse(r) is { Length: > 0 } why) return (null, 0, why);
        return Auth.ReadCookie(r) is { } c && c.Str("p") == Provider ? (c.Str("u"), 0, "") : (null, 0, "log in on this computer: console open");
    }

    /// <summary>"" when the request comes straight from a browser on this computer, else why not.</summary>
    public static string Refuse(Request r)
    {
        if (!IPAddress.IsLoopback(((IPEndPoint)r.Socket.RemoteEndPoint!).Address)) return "not from this computer";
        if (r.Headers.Keys.FirstOrDefault(Forwarded) is { } name) return $"a forwarded request ({name[..Math.Min(40, name.Length)]}): this console is for this computer only";
        if (!Here().IsMatch(r.H("Host"))) return "this console answers only at localhost";
        // Another program's page on this computer has the same site name and so the same cookies: a browser says so here.
        return r.H("Sec-Fetch-Site") is "same-site" or "cross-site" ? "a request of another page" : "";
    }

    [GeneratedRegex(@"\A(localhost|127\.0\.0\.1)(:\d{1,5})?\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Here();

    internal static bool Forwarded(string header) => header.StartsWith("X-Forwarded-", StringComparison.OrdinalIgnoreCase)
        || header.StartsWith("X-Dalan-", StringComparison.OrdinalIgnoreCase)
        || header.Equals("Forwarded", StringComparison.OrdinalIgnoreCase) || header.Equals("Via", StringComparison.OrdinalIgnoreCase);

    /// <summary>`console open`: the link, and the browser on a desktop. The first one turns the console on.</summary>
    public static int Open(Cfg cfg, bool browser)
    {
        if (!cfg.Local)
        {
            System.Console.Error.WriteLine($"this console is behind a gateway (auth {cfg.Auth.Str("provider")}): open {(cfg.PublicUrl.Length > 0 ? cfg.PublicUrl : "its address")}, or run `console auth local`");
            return 1;
        }
        if (!Listens(cfg.Port))
        {
            System.Console.Error.WriteLine("the console does not run; start it with: console start");
            return 1;
        }
        if (!cfg.Enabled)
        {
            Cfg.Set(c => { c["enabled"] = true; c["auth"] = cfg.Auth.DeepClone(); });
            Audit.Write("enable", ("via", "open"));
        }
        var link = Link(cfg);
        System.Console.WriteLine($"Open this link in a browser on this computer (it works once, for {cfg.OpenTtl} seconds):\n{link}");
        if (browser) Browser.Open(link);
        return 0;
    }

    static bool Listens(int port)
    {
        try
        {
            using var c = new System.Net.Sockets.TcpClient();
            return c.ConnectAsync(IPAddress.Loopback, port).Wait(TimeSpan.FromSeconds(2));
        }
        catch (AggregateException) { return false; }
    }
}
