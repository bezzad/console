using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-85: the agent's proof that a request came through it: a random secret made at each start, kept only in
/// this process's memory, and added by the agent as <see cref="Header"/> to its console site's requests only.</summary>
public static class AgentProof
{
    public const string Header = "X-Dalan-Console-Agent";
    public static readonly string Secret = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));

    public static bool Holds(string value) =>
        value.Length == Secret.Length && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(value), Encoding.ASCII.GetBytes(Secret));

    /// <summary>CON-463: true when a request that spends something came through the console's site. Behind Dalan the same OS
    /// user's own programs also pass the login check (<see cref="Auth"/>), so there it needs the proof.</summary>
    public static bool FromPage(string provider, string value) => provider != "dalan" || Holds(value);
}

/// <summary>Who may use the console. The gateway (Dalan) does the real login (passkey); the console checks what it
/// can see of that, then keeps a short-lived signed cookie. A provider answers (user, auth time, "") or (null, 0, why).
/// A built-in passkey provider can be added under its own name later without touching the routes.</summary>
static class Auth
{
    public const string CookieName = "ac_session";

    public static (string? User, double At, string Why) Identify(Request r, Cfg cfg) =>
        cfg.Auth.Str("provider", "proxy") switch
        {
            "proxy" => ProxySecret(r, cfg),
            "dalan" => DalanPasskey(r, cfg),
            _ => (null, 0, "auth provider not available"),
        };

    /// <summary>The gateway adds header auth.header = the console's secret, and names the user in auth.user_header.</summary>
    static (string?, double, string) ProxySecret(Request r, Cfg cfg)
    {
        var want = Store.Secret("gateway", create: false);
        if (want.Length == 0) return (null, 0, "no gateway secret set (dalan console init)");
        var a = cfg.Auth;
        var got = r.H(a.Str("header", "X-Console-Auth"));
        if (got.Length == 0 || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(got), Encoding.UTF8.GetBytes(want)))
            return (null, 0, "missing or wrong gateway secret");
        var user = r.H(a.Str("user_header", "X-Console-User")).Trim() is { Length: > 0 } u ? u[..Math.Min(80, u.Length)] : "owner";
        if (cfg.Owner.Length > 0 && user != cfg.Owner) return (null, 0, $"user {user} is not the owner");
        // when the gateway says when the passkey was last used, the shell's fresh-login check uses it
        double.TryParse(r.H(a.Str("auth_time_header", "X-Console-Auth-Time")), NumberStyles.Float, CultureInfo.InvariantCulture, out var at);
        return (user, at, "");
    }

    /// <summary>Dalan's "Only me, with my passkey" can add no header, so the console checks that (1) the connection
    /// is from loopback and from the local Dalan agent (its proof, CON-85; on Linux also a socket of this same OS user,
    /// for a console run by hand in its own process); (2) it was forwarded for
    /// public_url's host; (3) public_url still sends a visitor to the passkey page (<see cref="Guard"/>).</summary>
    static (string?, double, string) DalanPasskey(Request r, Cfg cfg)
    {
        var url = cfg.PublicUrl;
        if (!url.StartsWith("https://") || !Uri.TryCreate(url, UriKind.Absolute, out var u)) return (null, 0, "public_url (https) is not set");
        var remote = (IPEndPoint)r.Socket.RemoteEndPoint!;
        if (!IPAddress.IsLoopback(remote.Address) || !(AgentProof.Holds(r.H(AgentProof.Header))
                || OperatingSystem.IsLinux() && PeerUid(remote.Port, ((IPEndPoint)r.Socket.LocalEndPoint!).Port) == Libc.GetUid()))
            return (null, 0, "not from the local Dalan agent");
        // The scheme is not checked: Dalan's server sits behind a TLS proxy and sends X-Forwarded-Proto: http.
        if (r.H("X-Forwarded-Host") != u.Authority)
        {
            var got = $"{Or(r.H("X-Forwarded-Proto"))}://{Or(r.H("X-Forwarded-Host"))}";
            return (null, 0, $"not forwarded by Dalan for public_url (got {got[..Math.Min(120, got.Length)]})");
        }
        var (ok, why) = Guard.Check(url);
        return ok ? (cfg.Owner.Length > 0 ? cfg.Owner : "owner", 0, "") : (null, 0, why);
    }

    static string Or(string s) => s.Length > 0 ? s : "-";

    /// <summary>Linux: the uid owning the peer socket of a loopback connection (from /proc/net/tcp*), or null.</summary>
    static uint? PeerUid(int peerPort, int myPort)
    {
        foreach (var table in new[] { "/proc/net/tcp", "/proc/net/tcp6" })
        {
            string[] lines;
            try { lines = File.ReadAllLines(table); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { continue; }
            foreach (var line in lines.Skip(1))
            {
                var f = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                // the peer's own socket: its local port is our client's port, its remote port is ours
                if (f.Length > 7 && Port(f[1]) == peerPort && Port(f[2]) == myPort && uint.TryParse(f[7], out var uid)) return uid;
            }
        }
        return null;
    }

    static int Port(string addr) => int.Parse(addr[(addr.LastIndexOf(':') + 1)..], NumberStyles.HexNumber);

    // ---- the signed cookie and the CSRF token --------------------------------------------------------------------
    static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    static byte[] UnB64(string s)
    {
        s = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s + new string('=', (4 - s.Length % 4) % 4));
    }

    public static string Sign(string text) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(Store.Secret("cookie")), Encoding.UTF8.GetBytes(text)));

    /// <summary>CON-199: <paramref name="nonce"/> of the page's cookie is kept, so the csrf token of an open page stays
    /// good when the page loads again (a second tab, the thread pane's frame).</summary>
    public static string MakeCookie(Cfg cfg, string user, double authTime, string? nonce = null)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var body = new JsonObject
        {
            ["u"] = user, ["iat"] = now, ["at"] = authTime > 0 ? (long)authTime : now, ["exp"] = now + cfg.CookieTtl,
            ["n"] = nonce is { Length: > 0 } ? nonce : Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8)),
        };
        var raw = B64(Encoding.UTF8.GetBytes(J.Dump(body)));
        return $"{raw}.{Sign(raw)}";
    }

    /// <summary>The cookie's body when its signature and time are good, else null.</summary>
    public static JsonObject? ReadCookie(Request r)
    {
        foreach (var part in r.H("Cookie").Split(';'))
        {
            var kv = part.Trim();
            var eq = kv.IndexOf('=');
            if (eq < 0 || kv[..eq] != CookieName) continue;
            var v = kv[(eq + 1)..];
            var dot = v.LastIndexOf('.');
            if (dot < 0) return null;
            var (raw, sig) = (v[..dot], v[(dot + 1)..]);
            if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(sig), Encoding.ASCII.GetBytes(Sign(raw)))) return null;
            JsonObject? body;
            try { body = J.Obj(Encoding.UTF8.GetString(UnB64(raw))); }
            catch (FormatException) { return null; }
            return body != null && body.Long("exp") > DateTimeOffset.UtcNow.ToUnixTimeSeconds() ? body : null;
        }
        return null;
    }

    public static string Csrf(JsonObject cookie) => Sign("csrf:" + cookie.Str("n"));
}

/// <summary>Is public_url still behind Dalan's passkey? Checked at most once a minute with a direct HEAD (no proxy).
/// A clear other answer refuses everything at once (fail closed); no answer at all keeps a pass of the last 10
/// minutes and tries again after 10 s. One request checks at a time; the others use the last result meanwhile.</summary>
static class Guard
{
    const int Every = 60, Retry = 10, Grace = 600;
    static readonly object Gate = new();
    static double at, next, okAt;
    static bool ok, checking;
    static string why = "not checked yet", url = "";

    /// <summary>For tests: the HEAD call ((status, Location); status 0 = no answer).</summary>
    public static Func<string, (int, string)> Head = DirectHead;

    static double Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0;

    public static (bool, string) Check(string u)
    {
        lock (Gate)
        {
            var due = url != u || Now >= Math.Max(next, at + (ok ? Every : Retry));
            if (!due || (checking && url == u && ok)) return (ok, why);
            checking = true;
        }
        (int code, string where) res;
        try { res = Head(u.TrimEnd('/') + "/"); }
        finally { lock (Gate) checking = false; }
        lock (Gate)
        {
            var now = Now;
            bool pass;
            string reason = "";
            if (res.code is 302 or 303 or 307 && res.where.StartsWith("/.dalan/passkey")) { pass = true; okAt = now; }
            else if (res.code == 0 && url == u && now - okAt < Grace)
            {
                pass = true;  // no answer: the last pass still holds for a while
                Audit.Write("passkey_guard_no_answer", ("kept", (long)(now - okAt)), ("got", Cut(res.where, 80)));
            }
            else
            {
                pass = false;
                reason = $"{u} is not behind Dalan's passkey (got {res.code} {Cut(res.where, 60)}): refusing everything";
            }
            if (pass != ok || url != u) Audit.Write("passkey_guard", ("ok", pass), ("why", reason));
            if (url != u) okAt = pass ? now : 0;
            at = now;
            next = now + (res.code != 0 && pass ? Every : Retry);
            (ok, why, url) = (pass, reason, u);
            return (ok, why);
        }
    }

    static string Cut(string s, int n) => s.Length > n ? s[..n] : s;

    static (int, string) DirectHead(string u)
    {
        try
        {
            using var c = Net.Direct(TimeSpan.FromSeconds(8));
            using var r = c.Send(new HttpRequestMessage(HttpMethod.Head, u));
            return ((int)r.StatusCode, r.Headers.Location?.OriginalString ?? "");
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException)
        {
            return (0, Cut(e.Message, 80));
        }
    }

    public static void Reset() { lock (Gate) { at = next = okAt = 0; ok = checking = false; url = ""; why = "not checked yet"; } }
}
