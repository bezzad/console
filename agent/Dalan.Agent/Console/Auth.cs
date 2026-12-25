using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-85: the agent's proof that a request came through it: a random secret `dalan` makes at each start of this
/// console, kept only in memory, and adds as <see cref="Header"/> to its console site's requests only.</summary>
public static class AgentProof
{
    public const string Header = "X-Tunnel-Proof";

    /// <summary>From the first line on stdin (CON-468). A console run by hand has none, so nothing holds.</summary>
    public static string Secret { get; set; } = "";

    public static bool Holds(string value) =>
        Secret.Length > 0 && value.Length == Secret.Length && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(value), Encoding.ASCII.GetBytes(Secret));

    /// <summary>CON-463: true when a request that spends something came through the console's site: behind Dalan it needs the
    /// proof, asked again here on its own.</summary>
    public static bool FromPage(string provider, string value) => provider != "dalan" || Holds(value);
}

/// <summary>Who may use the console. The gateway (Dalan) does the real login (passkey); the console checks what it
/// can see of that, then keeps a short-lived signed cookie. A provider answers (user, auth time, "") or (null, 0, why).
/// A built-in passkey provider can be added under its own name later without touching the routes.</summary>
static class Auth
{
    public const string CookieName = "ac_session";

    /// <summary>SITE-37: Dalan's time of the owner's passkey check, Unix seconds.</summary>
    const string PasskeyTime = "X-Dalan-Auth-Time";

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

    /// <summary>Behind Dalan's "Only me, with my passkey" the console checks that (1) the connection is from loopback and
    /// carries the local agent's proof (CON-85); (2) it was forwarded for public_url's host, the one `dalan` named too (CON-468); (3) it carries the time of the
    /// passkey check, which Dalan sets only on a passkey visit and never takes from a visitor (CON-467), so the first request
    /// after the passkey is turned off is refused; (4) public_url still sends a visitor to the passkey page (<see cref="Guard"/>).</summary>
    static (string?, double, string) DalanPasskey(Request r, Cfg cfg)
    {
        var url = cfg.PublicUrl;
        if (!url.StartsWith("https://") || !Uri.TryCreate(url, UriKind.Absolute, out var u)) return (null, 0, "public_url (https) is not set");
        var remote = (IPEndPoint)r.Socket.RemoteEndPoint!;
        if (!IPAddress.IsLoopback(remote.Address) || !AgentProof.Holds(r.H(AgentProof.Header)))
            return (null, 0, "not from the local Dalan agent");
        // The scheme is not checked: Dalan's server sits behind a TLS proxy and sends X-Forwarded-Proto: http.
        if (r.H("X-Forwarded-Host") != u.Authority || u.Authority != Tunnel.Host)
        {
            var got = $"{Or(r.H("X-Forwarded-Proto"))}://{Or(r.H("X-Forwarded-Host"))}";
            return (null, 0, $"not forwarded by Dalan for public_url (got {got[..Math.Min(120, got.Length)]})");
        }
        if (!long.TryParse(r.H(PasskeyTime), NumberStyles.None, CultureInfo.InvariantCulture, out var at) || at <= 0)
            return (null, 0, $"no passkey check from Dalan ({PasskeyTime})");
        var (ok, why) = Guard.Check(url);
        return ok ? (cfg.Owner.Length > 0 ? cfg.Owner : "owner", 0, "") : (null, 0, why);
    }

    static string Or(string s) => s.Length > 0 ? s : "-";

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
