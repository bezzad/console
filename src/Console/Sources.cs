using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-128: the app that made a session. "console" (made here), "app:Name" (seen running under another
/// program), "cli", "desktop", "vscode", "codex" (from the transcript), or "other". Never guessed from a title or folder.</summary>
static class Sources
{
    const int Every = 10;  // seconds between two looks at the running claudes

    /// <summary>Programs that only pass a command on: skipped on the way up.</summary>
    static readonly HashSet<string> Passers = ["sh", "bash", "dash", "zsh", "fish", "ksh", "env", "timeout", "nice", "nohup", "setsid",
        "sudo", "doas", "flock", "xargs", "stdbuf", "ionice", "chrt", "taskset", "time", "script", "claude", "node", "bun", "deno",
        "python", "python3", "perl", "ruby", "uv", "npx", "npm", "pnpm", "yarn", "systemd-run", "run-parts", "watch", "entr"];
    /// <summary>Where a person or the system starts things: the walk stops there (a terminal is not an app).</summary>
    static readonly HashSet<string> Stops = ["systemd", "init", "sshd", "login", "tmux", "tmux: server", "screen", "SCREEN", "gnome-terminal-",
        "gnome-terminal-server", "konsole", "xterm", "alacritty", "kitty", "wezterm-gui", "foot", "tilix", "terminator", "xfce4-terminal",
        "code", "cron", "crond", "gnome-shell", "plasmashell", "kwin_wayland", "Xorg", "gdm-session-wor", "sway", "Hyprland", "ptyxis"];
    static readonly HashSet<string> Interpreters = ["sh", "bash", "dash", "zsh", "python", "python3", "node", "perl", "ruby", "bun", "deno"];

    public static void Loop()
    {
        while (true)
        {
            try { Scan(); } catch (Exception) { }  // a look that failed is only a look missed
            Thread.Sleep(Every * 1000);
        }
    }

    /// <summary>The source of a Claude session: made here; a person's Claude Code, Desktop or VS Code (its entrypoint);
    /// a headless one (`claude -p`, entrypoint sdk-*) by the app seen running it; else other.</summary>
    public static string Of(string sid, string entrypoint) =>
        Store.Doc.O("session_api").Str(sid) is { Length: > 0 } asked ? "app:" + asked  // CON-128: a program asked it
        : Store.Doc.O("session_origins").Str(sid) == "dalan" ? "console"
        : entrypoint switch
        {
            "cli" => "cli",
            "claude-desktop" or "claude-desktop-3p" or "local-agent" => "desktop",
            "claude-vscode" => "vscode",
            _ => Store.Doc.O("session_sources").Str(sid) is { Length: > 0 } app ? app : "other",
        };

    /// <summary>The source of a Codex session file: a thread the console drove, or its `originator`.</summary>
    public static string OfCodex(string thread, string originator) =>
        Store.Doc.O("session_api").Str(thread) is { Length: > 0 } asked ? "app:" + asked
        : thread.Length > 0 && (Store.Doc.O("codex_threads").Any(kv => kv.Value.Text() == thread) || Sessions.CodexSummary(thread).Length > 0) ? "console"
        : originator switch
        {
            "codex-tui" or "codex_cli_rs" or "codex_cli" => "codex",
            "codex_vscode" => "vscode",
            _ => "other",
        };

    /// <summary>Every running claude (Linux /proc): its session from ~/.claude/sessions/PID.json, its app from its parents.
    /// Only a session not known yet is written, so the store is written once per session.</summary>
    public static void Scan()
    {
        if (!Directory.Exists("/proc/self")) return;
        var dir = Path.Combine(Paths.Claude, "sessions");
        if (!Directory.Exists(dir)) return;
        var found = new Dictionary<string, string>();
        foreach (var f in Directory.EnumerateFiles(dir, "*.json"))
        {
            if (!int.TryParse(Path.GetFileNameWithoutExtension(f), out var pid) || !(Net.ReadOr($"/proc/{pid}/cmdline") ?? "").Contains("claude")) continue;  // gone, or its pid used again
            var sid = J.Obj(Net.ReadOr(f)).Str("sessionId");
            if (!Sessions.Sid().IsMatch(sid) || found.ContainsKey(sid)) continue;
            if (Store.Doc.O("session_origins").Str(sid) == "dalan" || Store.Doc.O("session_sources").Str(sid).Length > 0) continue;
            if (AppOf(pid) is { } app) found[sid] = app;
        }
        if (found.Count == 0) return;
        Store.Update(d =>
        {
            if (d["session_sources"] is not JsonObject o) d["session_sources"] = o = new JsonObject();
            foreach (var (sid, app) in found) o[sid] ??= app;
        });
    }

    /// <summary>"app:Name" of the topmost program above a claude, below the first terminal or systemd; null when there
    /// is none (a person typed it) or it is this console.</summary>
    public static string? AppOf(int pid)
    {
        string? app = null;
        var me = Environment.ProcessId;
        for (var i = 0; i < 40; i++)
        {
            var stat = Net.ReadOr($"/proc/{pid}/stat");
            if (stat == null) break;
            var close = stat.LastIndexOf(')');
            if (close < 0 || close + 2 >= stat.Length) break;
            var parts = stat[(close + 2)..].Split(' ');
            if (parts.Length < 2 || !int.TryParse(parts[1], out var ppid) || ppid <= 1) break;
            pid = ppid;
            if (pid == me) return null;  // this console started it: CON-110 says so
            var comm = (Net.ReadOr($"/proc/{pid}/comm") ?? "").Trim();
            if (Stops.Contains(comm) || comm.StartsWith("systemd", StringComparison.Ordinal)) break;
            var argv = (Net.ReadOr($"/proc/{pid}/cmdline") ?? "").Split('\0', StringSplitOptions.RemoveEmptyEntries);
            if (Name(comm, argv) is { } n) app = n;
        }
        return app == null ? null : "app:" + app;
    }

    /// <summary>A program's readable name: an interpreter's script ("python3 ~/bin/arcane-bot" → ArcaneBot), else its own
    /// name; null for a program that only passes a command on, or for dalan itself.</summary>
    static string? Name(string comm, string[] argv)
    {
        var exe = argv.Length > 0 ? Path.GetFileName(argv[0]) : comm;
        string? raw = null;
        if (Interpreters.Contains(comm) || Interpreters.Contains(exe) || exe.StartsWith("python", StringComparison.Ordinal))
        {
            var script = argv.Skip(1).FirstOrDefault(a => !a.StartsWith('-'));
            if (script != null && argv.Skip(1).TakeWhile(a => a != script).All(a => a is not ("-c" or "-e" or "-m"))
                && (script.Contains('/') || File.Exists(script)))
                raw = Path.GetFileNameWithoutExtension(script);
        }
        else if (!Passers.Contains(comm) && !Passers.Contains(exe)) raw = exe.Length > 0 ? exe : comm;
        if (raw == null || raw.Length == 0 || raw is "dalan" || Passers.Contains(raw)) return null;
        return Readable(raw) is { Length: > 0 } r ? r : null;
    }

    /// <summary>arcane-bot → ArcaneBot; my_tool.py → MyTool; Already → Already.</summary>
    public static string Readable(string raw)
    {
        var words = raw.Split(['-', '_', '.', ' '], StringSplitOptions.RemoveEmptyEntries);
        var s = new string(string.Concat(words.Select(w => char.ToUpperInvariant(w[0]) + w[1..])).Where(char.IsLetterOrDigit).ToArray());
        return s.Length > 40 ? s[..40] : s;
    }

    /// <summary>A source the page may ask for (CON-131).</summary>
    public static bool Valid(string s) =>
        s is "all" or "console" or "cli" or "desktop" or "vscode" or "codex" or "other"
        || s.StartsWith("app:", StringComparison.Ordinal) && s.Length is > 4 and <= 44 && s[4..].All(char.IsLetterOrDigit);
}
