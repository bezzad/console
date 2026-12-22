namespace Dalan.WebConsole;

/// <summary>CON-422: a Codex thread works with git and GitHub as a Claude thread does. Codex's own workspace-write sandbox
/// has no network and keeps every `.git` read-only, also when it is added with --add-dir, so a thread runs with a permission
/// profile made for its launch: that sandbox, plus the network and the git folders of its project, minus the console's and
/// the engines' secrets.</summary>
static class CodexGit
{
    const string Profile = "dalan-thread";
    static readonly Version Oldest = new(0, 179, 0);  // the first Codex this profile was checked with

    /// <summary>Can this Codex run the profile? An older one, Windows, or another codex_sandbox keeps the plain sandbox.</summary>
    public static bool Fits(Cfg cfg) => !OperatingSystem.IsWindows() && cfg.CodexSandbox == "workspace-write"
        && Version.TryParse(Installers.Version(cfg.Codex), out var v) && v >= Oldest;

    /// <summary>The arguments in place of `-s`: the profile, and no approval questions (`codex exec` can only refuse them).</summary>
    public static List<string> Args(IEnumerable<string> folders, string codexHome)
    {
        var rules = new Dictionary<string, string>();
        foreach (var (dir, common) in folders.Select(GitDirs.Of).OfType<(string, string)>())
        {
            // the settings and hooks name programs that anyone's git runs later, outside the sandbox (also hooks made later)
            foreach (var kept in new[] { "hooks", "config", "config.worktree" })
                rules[Path.Combine(common, kept)] = rules[Path.Combine(dir, kept)] = "read";
            if (Path.Exists(Path.Combine(common, "modules"))) rules[Path.Combine(common, "modules")] = "read";
            rules[common] = "write";
            rules[dir] = "write";  // a worktree's own folder: Codex protects it by its full path
        }
        // only what exists: a rule for a missing path in a folder that cannot be written may stop every command of the turn
        foreach (var path in Private(codexHome).Where(Path.Exists)) rules[path] = "deny";
        var files = string.Join(",", rules.Select(r => $"{Toml(r.Key)}={Toml(r.Value)}"));
        return ["-c", $"default_permissions={Toml(Profile)}",
            "-c", $"permissions.{Profile}={{extends=\":workspace\",filesystem={{{files}}},network={{enabled=true}}}}",
            "-c", "approval_policy=\"never\""];
    }

    /// <summary>What a thread with the network may not even read: Dalan's own folder, the sign-ins of the engines and other
    /// programs' secrets. `~/.ssh` and gh's folder stay readable: git and gh sign in with them. A named account's Codex home is
    /// inside Dalan's folder and Codex needs it, so its neighbours are named one by one.</summary>
    static IEnumerable<string> Private(string codexHome)
    {
        var (own, home) = (Policy.Real(Paths.Home), Policy.Real(codexHome));
        if (Path.GetDirectoryName(own) is { } up && Path.GetFileName(up) == "dalan") own = up;  // ~/.config/dalan: the agent's key too
        foreach (var dir in Files.SecretDirs.Where(d => d != ".ssh")) yield return Policy.Real(Path.Combine(Paths.User, dir));
        yield return Policy.Real(Path.Combine(home, "auth.json"));
        yield return Policy.Real(Path.Combine(CodexAccounts.PcHome, "auth.json"));
        yield return Policy.Real(Path.Combine(Paths.Claude, ".credentials.json"));
        if (!Programs.Under(home, own, false)) { yield return own; yield break; }
        for (var at = home; at != own; at = Path.GetDirectoryName(at)!)
            foreach (var other in Directory.EnumerateFileSystemEntries(Path.GetDirectoryName(at)!).Where(e => e != at && !e.EndsWith(".tmp", StringComparison.Ordinal))) yield return other;
    }

    /// <summary>git's settings of the thread: its own ssh, and no upstream written for a new branch (`.git/config` is read-only).</summary>
    public static void Env(IDictionary<string, string?> env, string cwd)
    {
        var n = env.TryGetValue("GIT_CONFIG_COUNT", out var count) && int.TryParse(count, out var set) && set > 0 ? set : 0;
        (env[$"GIT_CONFIG_KEY_{n}"], env[$"GIT_CONFIG_VALUE_{n}"], env["GIT_CONFIG_COUNT"]) = ("branch.autoSetupMerge", "false", $"{n + 1}");
        Ssh(env, cwd);
    }

    /// <summary>ssh refuses the system's config files inside the sandbox (their owner, root, is unknown there: "Bad owner or
    /// permissions"), so git's ssh reads only the user's own. A command the user chose stays.</summary>
    static void Ssh(IDictionary<string, string?> env, string cwd)
    {
        if (!OperatingSystem.IsLinux() || (env.TryGetValue("GIT_SSH_COMMAND", out var set) && !string.IsNullOrEmpty(set))) return;
        if (!string.IsNullOrWhiteSpace(Proc.Run(["git", "config", "core.sshCommand"], 5000, cwd: cwd))) return;
        var own = Path.Combine(Paths.User, ".ssh", "config");
        env["GIT_SSH_COMMAND"] = File.Exists(own) ? $"ssh -F '{own.Replace("'", "'\\''")}'" : "ssh -F none";
    }

    static string Toml(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
}
