using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-281..CON-284: Claude Code and Codex on this PC: where each is and its version, and on a press its own
/// official installer (into the user's folder, never sudo), so the program then updates itself. The installer address
/// is a setting (`dalan console installer claude|codex <url>`), never the page's.</summary>
static partial class Installers
{
    public static readonly string[] Ids = ["claude", "codex"];
    public const string ClaudeUrl = "https://claude.ai/install.sh";       // Anthropic's native installer: ~/.local/bin, auto update
    public const string CodexUrl = "https://chatgpt.com/codex/install.sh"; // OpenAI's standalone installer: ~/.local/bin
    static readonly Dictionary<string, string> Pages = new()
    {
        ["claude"] = "https://code.claude.com/docs/en/setup", ["codex"] = "https://learn.chatgpt.com/docs/codex/cli",
    };
    static readonly Dictionary<string, (string Path, DateTime When, string Version)> Seen = new();

    [GeneratedRegex(@"^(https|file)://[^\s""'`$\\]+$")]
    private static partial Regex UrlRe();

    [GeneratedRegex(@"\d+\.\d+\.\d+")]
    private static partial Regex Ver();

    public static bool ValidUrl(string? url) => url != null && UrlRe().IsMatch(url);

    public static string Url(Cfg cfg, string id) =>
        cfg.Raw.Str(id + "_installer") is var u && ValidUrl(u) ? u : id == "claude" ? ClaudeUrl : CodexUrl;

    static string Shell(string id) => id == "claude" ? "bash" : "sh";  // as each official page says

    /// <summary>The line the page shows: exactly what runs.</summary>
    public static string Command(Cfg cfg, string id) => $"curl -fsSL {Url(cfg, id)} | {Shell(id)}";

    static string? Find(Cfg cfg, string id) => id == "claude" ? Proc.Claude(cfg) : Proc.Codex(cfg);

    /// <summary>The program's version ("2.1.3"), read once per file change.</summary>
    public static string Version(string path)
    {
        DateTime when;
        try { when = File.GetLastWriteTimeUtc(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return ""; }
        lock (Seen)
            if (Seen.TryGetValue(path, out var s) && s.When == when) return s.Version;
        var v = Ver().Match(Proc.Run([path, "--version"], 10000) ?? "") is { Success: true } m ? m.Value : "";
        lock (Seen) Seen[path] = (path, when, v);
        return v;
    }

    /// <summary>Why the installer cannot run here ("" when it can): windows or curl.</summary>
    static string Blocked() => OperatingSystem.IsWindows() ? "windows" : Proc.Which("curl") == null ? "curl" : "";

    /// <summary>{claude: {found, path, version, can_install, blocked, command, page, job}, codex: {...}}</summary>
    public static JsonObject Json(Cfg cfg)
    {
        var res = new JsonObject();
        var blocked = Blocked();
        foreach (var id in Ids)
        {
            var path = Find(cfg, id);
            res[id] = new JsonObject
            {
                ["found"] = path != null, ["on_path"] = Proc.Which(id) != null,  // CON-456: the terminal's own line needs the full path when not
                ["path"] = path ?? "", ["version"] = path != null ? Version(path) : "",
                ["can_install"] = blocked.Length == 0, ["blocked"] = blocked, ["command"] = Command(cfg, id), ["page"] = Pages[id],
                ["job"] = Plugins.JobOf("program:" + id),
            };
        }
        return res;
    }

    /// <summary>Install (or update) one program: "" or why not. Claude updates itself with `claude update`; Codex's
    /// installer is also its update.</summary>
    public static string Install(Cfg cfg, string id, bool update, string user)
    {
        if (!Ids.Contains(id)) return "no such program";
        if (Blocked() is { Length: > 0 } b) return b == "windows" ? "the installer runs on Linux and macOS only" : "curl is not on this PC";
        var path = Find(cfg, id);
        var found = path != null;
        if (!update && found) return "it is on this PC already";
        if (update && !found) return "it is not on this PC";
        var url = Url(cfg, id);
        List<JsonArray> cmds = update && id == "claude" ? [J.Arr([path!, "update"])]
            // the shown line, as one step that fails when the download fails (a pipe would hide it); the address is an
            // argument, never shell text
            : [J.Arr(["sh", "-c", $"f=$(mktemp) && curl -fsSL \"$1\" -o \"$f\" && {Shell(id)} \"$f\"; s=$?; rm -f \"$f\"; exit $s", "sh", url])];
        Audit.Write(update ? "program_update" : "program_install", ("user", user), ("program", id), ("url", url));
        return Plugins.Start(cfg, "program:" + id, Paths.User, cmds);
    }
}
