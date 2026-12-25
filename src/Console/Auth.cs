using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>Who may use the console. One provider is on at a time (auth.provider): the gateway's secret here, Dalan
/// (<see cref="DalanLogin"/>) or this computer only (<see cref="LocalLogin"/>). It answers (user, auth time, "") or
/// (null, 0, why); then the console keeps a short-lived signed cookie.</summary>
static class Auth
{
    public const string CookieName = "ac_session";

    public static (string? User, double At, string Why) Identify(Request r, Cfg cfg) =>
        cfg.Auth.Str("provider", "proxy") switch
        {
            "proxy" => ProxySecret(r, cfg),
            "dalan" => DalanLogin.Identify(r, cfg),
            LocalLogin.Provider when ConsoleCommand.Alone => LocalLogin.Identify(r),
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
        if (cfg.Local) body["p"] = LocalLogin.Provider;  // CON-471: only such a cookie is a local login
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
