using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-557: the one place that says whether an account may get work, and why not. The scheduler, the main session's
/// move, the AI Gateway, the usage report, new chats and the check before a start ask here. It also keeps which sign-ins an
/// engine refused (CON-558): the store's `account_out`, a short hash of the sign-in and the time, never a token.</summary>
static class AccountGate
{
    const string PC = Accounts.PC, None = "none";

    static string Key(string engine, string name) => engine + "/" + name;

    public static bool Exists(string engine, string? name) => engine == "codex" ? CodexAccounts.Exists(name) : Accounts.Exists(name);

    static List<string> Named(string engine) => Store.Doc.O(engine == "codex" ? "codex_accounts" : "accounts").Select(kv => kv.Key).Order(StringComparer.Ordinal).ToList();

    static string Default(Cfg cfg, string engine) => engine == "codex" ? CodexAccounts.Default(cfg) : Accounts.Default(cfg);

    /// <summary>"" when the account may get work, else removed, suspended or signed_out.</summary>
    public static string Why(Cfg cfg, string engine, string name) =>
        !Exists(engine, name) ? "removed" : Accounts.Blocked(cfg, engine, name).Length > 0 ? "suspended"
        : Refused(engine, name) || (name == PC ? SignIn.IsOut(cfg, engine) : engine == "codex" && !File.Exists(AuthFile(name))) ? "signed_out" : "";

    /// <summary>The same in words, with what to do.</summary>
    public static string Words(string engine, string name, string why)
    {
        var label = engine == "codex" ? "Codex" : "Claude";
        return why switch
        {
            "removed" => $"the {label} account \"{name}\" is not there any more: name another account",
            "suspended" when name != PC => $"the {label} account \"{name}\" is suspended: resume it in Settings › AI accounts",
            "suspended" => $"every {label} account is suspended: resume one in Settings › AI accounts",
            _ when name == PC => $"{label} is signed out on this computer: sign in or add an account in Settings › AI accounts",
            _ => $"the {label} account \"{name}\" needs a new sign-in: sign in again in Settings › AI accounts",
        };
    }

    /// <summary>CON-557: whether the console may pick this account by itself: `pc` only where the page shows it (CON-302): with
    /// no other account of its engine, or as the one default.</summary>
    public static bool Auto(Cfg cfg, string engine, string name) =>
        name != PC || Named(engine).Count == 0 || (Accounts.DefaultEngine(cfg) == engine && Default(cfg, engine) == PC);

    /// <summary>The first named account of an engine that may get work, or null.</summary>
    public static string? Next(Cfg cfg, string engine) => Named(engine).FirstOrDefault(n => Why(cfg, engine, n).Length == 0);

    /// <summary>The account of new work on an engine: its default when it may get work, else another one that may.</summary>
    public static string ForNew(Cfg cfg, string engine) =>
        Default(cfg, engine) is var d && Auto(cfg, engine, d) && Why(cfg, engine, d).Length == 0 ? d : Next(cfg, engine) ?? d;

    /// <summary>CON-562: the accounts of these engines, each with why it may not get work; none when one of them may.</summary>
    static List<(string Engine, string Name, string Why)> Off(Cfg cfg, IEnumerable<string> engines)
    {
        var all = engines.Distinct().SelectMany(e => Named(e).Prepend(PC).Where(n => Auto(cfg, e, n)).Select(n => (e, n, Why(cfg, e, n)))).ToList();
        return all.Any(x => x.Item3.Length == 0) ? [] : all;
    }

    /// <summary>CON-562: the same in words; "" when one of them may get work.</summary>
    public static string Nobody(Cfg cfg, IEnumerable<string> engines) => string.Join("; ", Off(cfg, engines).Select(x => Words(x.Engine, x.Name, x.Why)));

    /// <summary>CON-562: no account of these engines may get work, and a new sign-in would help.</summary>
    public static bool NobodySignedIn(Cfg cfg, IEnumerable<string> engines) => Off(cfg, engines).Any(x => x.Why == "signed_out");

    /// <summary>The AI Gateway's code for an account that may not get work, or "".</summary>
    public static string Code(Cfg cfg, string engine, string name) => Why(cfg, engine, name) switch { "" => "", "signed_out" => "not_signed_in", _ => "account_suspended" };

    // ---- CON-558: a sign-in the engine refused ------------------------------------------------------------------------------
    static string AuthFile(string name) => Path.Combine(name == PC ? CodexAccounts.PcHome : CodexAccounts.Home(name), "auth.json");

    /// <summary>A short hash of the account's sign-in now, to see that it changed; "none" when there is none to read.</summary>
    public static string Stamp(string engine, string name)
    {
        var oauth = engine != "codex" && name == PC ? ClaudeApi.PcOauth() : null;
        var secret = engine == "codex" ? Net.ReadOr(AuthFile(name)) ?? "" : oauth != null ? oauth.Str("accessToken") + oauth.Str("refreshToken") : Accounts.Token(name);
        return secret.Length == 0 ? None : Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)))[..16];
    }

    /// <summary>The engine refused the sign-in this account still has.</summary>
    public static bool Refused(string engine, string name) =>
        Store.Doc.O("account_out").O(Key(engine, name)).Str("stamp") is { Length: > 0 } stamp && stamp == Stamp(engine, name);

    /// <summary>The engine refused the sign-in that had `stamp`. A late answer never marks a newer one.</summary>
    public static void Refuse(string engine, string name, string stamp)
    {
        var now = Stamp(engine, name);
        if (!Exists(engine, name) || (now != stamp && now != None) || Refused(engine, name)) return;
        Store.Update(d => ((JsonObject)d["account_out"]!)[Key(engine, name)] = new JsonObject { ["stamp"] = now, ["at"] = Sessions.Now });
        Audit.Write("account_signed_out", ("engine", engine), ("name", name));
    }

    /// <summary>A turn or a read that began at `since` worked on this account.</summary>
    public static void Works(string engine, string name, double since)
    {
        if (name == PC) SignIn.Works(engine);
        if (Store.Doc.O("account_out")[Key(engine, name)] is not JsonObject mark || mark.Num("at") > since) return;
        Forget(engine, name);
        Audit.Write("account_signed_in", ("engine", engine), ("name", name));
    }

    public static void Forget(string engine, string name)
    {
        if (Store.Doc.O("account_out").ContainsKey(Key(engine, name))) Store.Update(d => ((JsonObject)d["account_out"]!).Remove(Key(engine, name)));
    }
}
