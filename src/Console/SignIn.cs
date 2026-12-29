using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-452: whether this computer's own Claude and Codex sign-ins can be used: yes, no, or not known (null).
/// The program's credentials file is a quick yes; else the program itself says it (a keychain, a key helper or a cloud
/// provider has no file), in the background, kept `sign_in_ttl` seconds. Never a call to a model.</summary>
static class SignIn
{
    sealed class Known { public bool? Value; public double At = double.NegativeInfinity; public bool Asking; }

    static readonly Dictionary<string, Known> Kept = new() { ["claude"] = new(), ["codex"] = new() };

    static double Clock => Environment.TickCount64 / 1000.0;

    public static JsonObject Json(Cfg cfg) => new() { ["claude"] = Of(cfg, "claude"), ["codex"] = Of(cfg, "codex") };

    /// <summary>CON-557: nobody is signed in there, as far as is known now.</summary>
    public static bool IsOut(Cfg cfg, string engine) => Of(cfg, engine) == false;

    /// <summary>CON-558: a turn on this computer's own sign-in worked, whatever its program said before.</summary>
    public static void Works(string engine)
    {
        var k = Kept[engine];
        lock (k) (k.Value, k.At) = (true, Clock);
    }

    /// <summary>What is known now; an old answer stays while the program is asked again.</summary>
    static bool? Of(Cfg cfg, string engine)
    {
        if (Quick(cfg, engine, out var quick)) return quick;
        var k = Kept[engine];
        lock (k)
        {
            if (!k.Asking && Clock - k.At >= cfg.SignInTtl)
            {
                k.Asking = true;
                new Thread(() =>
                {
                    bool? got = null;
                    try { got = Ask(cfg, engine); }
                    catch (Exception e) { System.Console.Error.WriteLine($"console: {engine} sign-in status: {e.Message}"); }
                    finally { lock (k) { (k.Value, k.At, k.Asking) = (got, Clock, false); } }
                }) { IsBackground = true, Name = "sign-in-" + engine }.Start();
            }
            return k.Value;
        }
    }

    /// <summary>CON-459: the default is this computer's own sign-in and nobody is signed in there, so a new account takes
    /// its place. Waits for the program's answer when the kept one is old.</summary>
    public static bool DefaultIsOut(Cfg cfg)
    {
        var engine = Accounts.DefaultEngine(cfg);
        if (engine == "codex" ? CodexAccounts.Default(cfg) != Accounts.PC
            : Accounts.Default(cfg) != Accounts.PC || cfg.Raw.Str("main_model_claude").StartsWith(Accounts.Local, StringComparison.Ordinal)) return false;
        if (Quick(cfg, engine, out var quick)) return quick == false;
        var k = Kept[engine];
        lock (k) if (Clock - k.At < cfg.SignInTtl) return k.Value == false;
        var got = Ask(cfg, engine);
        lock (k) (k.Value, k.At) = (got, Clock);
        return got == false;
    }

    /// <summary>The answers that need no program: its credentials file, no program at all, a Codex folder with its own provider.</summary>
    static bool Quick(Cfg cfg, string engine, out bool? value)
    {
        value = null;
        if (engine == "claude")
        {
            var oauth = ClaudeApi.PcOauth();
            if (oauth.Str("accessToken").Length > 0 || oauth.Str("refreshToken").Length > 0) { value = true; return true; }
            if (Proc.Claude(cfg) != null) return false;
        }
        else
        {
            if (File.Exists(Path.Combine(CodexAccounts.PcHome, "auth.json"))) { value = true; return true; }
            if (Proc.Codex(cfg) != null && Directory.Exists(CodexAccounts.PcHome)) return OwnProvider();
        }
        value = false;
        var k = Kept[engine];
        lock (k) (k.Value, k.At) = (false, double.NegativeInfinity);  // installed later: still "no" until the program answers
        return true;
    }

    static bool OwnProvider() => (Net.ReadOr(Path.Combine(CodexAccounts.PcHome, "config.toml")) ?? "").Split('\n')
        .Select(l => l.Trim()).TakeWhile(l => !l.StartsWith('[')).Any(l => l.StartsWith("model_provider", StringComparison.Ordinal) && l["model_provider".Length..].TrimStart().StartsWith('='));

    static bool? Ask(Cfg cfg, string engine)
    {
        var ms = Usage.Timeout(cfg) * 1000;
        if (engine == "claude")
        {
            // as the console's own chats run it: another tool's token in the user settings does not count
            var said = Proc.Run([cfg.Claude, "--settings", "{\"env\":{\"CLAUDE_CODE_OAUTH_TOKEN\":\"\"}}", "auth", "status"], ms, env => Accounts.ChildEnv(env, Accounts.PC, cfg), Paths.User);
            return J.Obj(said)?["loggedIn"] is JsonValue v && v.TryGetValue(out bool on) ? on : null;
        }
        var codex = cfg.Codex;
        var words = Proc.Run([codex, "login", "status"], ms, env => { Accounts.CodexEnv(env, codex); env["NO_COLOR"] = "1"; }, Paths.User) ?? "";
        return words.Contains("Not logged in", StringComparison.OrdinalIgnoreCase) ? false : words.Contains("Logged in", StringComparison.OrdinalIgnoreCase) ? true : null;
    }
}
