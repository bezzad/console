using System.Text;

namespace Dalan.WebConsole;

/// <summary>CON-84: how a program name becomes what the OS runs, on every system. Pure parts, so tests run anywhere.</summary>
public static class Programs
{
    const string DefaultPathExt = ".COM;.EXE;.BAT;.CMD";

    /// <summary>The full path of <paramref name="cmd"/> on <paramref name="path"/>, or null. Windows tries PATHEXT's
    /// extensions for a bare name (npm also leaves an extensionless shell script there, which Windows cannot run).</summary>
    public static string? Find(string cmd, string path, string? pathExt, bool windows, Func<string, bool> exists)
    {
        var exts = windows && !Path.HasExtension(cmd)
            ? (pathExt is { Length: > 0 } e ? e : DefaultPathExt).Split(';', StringSplitOptions.RemoveEmptyEntries)
            : [""];
        var withDir = cmd.Contains('/') || (windows && (cmd.Contains('\\') || cmd.Contains(':')));
        var dirs = withDir ? [""] : path.Split(windows ? ';' : ':', StringSplitOptions.RemoveEmptyEntries);
        foreach (var dir in dirs)
            foreach (var ext in exts)
            {
                var p = dir.Length == 0 ? cmd + ext : dir.Trim('"').TrimEnd('\\', '/') + (windows ? "\\" : "/") + cmd + ext;
                if (exists(p)) return p;
            }
        return null;
    }

    /// <summary>The program an npm `.cmd` launcher runs: [node, script] or [program.exe]; null when it is another kind.
    /// Its last line is like `"%_prog%"  "%dp0%\node_modules\pkg\cli.js" %*` (node) or `"%dp0%\...\x.exe"   %*`.</summary>
    public static List<string>? Shim(string text, string dir, Func<string, bool> exists, Func<string, string?> which)
    {
        var line = text.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.Contains("%*"));
        if (line == null) return null;
        var targets = new List<string>();
        for (var i = line.IndexOf('"'); i >= 0 && i + 1 < line.Length; i = line.IndexOf('"', i + 1))
        {
            var end = line.IndexOf('"', i + 1);
            if (end < 0) break;
            var token = line[(i + 1)..end];
            if (token.StartsWith("%dp0%", StringComparison.OrdinalIgnoreCase))
                targets.Add(Join(dir, token[5..]));
            i = end;
        }
        if (targets.Count == 0) return null;
        var target = targets[^1];
        if (!line.Contains("%_prog%", StringComparison.OrdinalIgnoreCase)) return [target];
        var node = Join(dir, "node.exe");
        return [exists(node) ? node : which("node") ?? "node", target];
    }

    static string Join(string dir, string rest) => dir.TrimEnd('\\', '/') + "\\" + rest.TrimStart('\\', '/').Replace('/', '\\');

    /// <summary>One Windows command line from argv, read back the same by CommandLineToArgvW and the C runtime.</summary>
    public static string CommandLine(IEnumerable<string> argv) => string.Join(' ', argv.Select(Quote));

    static string Quote(string arg)
    {
        if (arg.Length > 0 && arg.IndexOfAny([' ', '\t', '\n', '\v', '"']) < 0) return arg;
        var sb = new StringBuilder("\"");
        var slashes = 0;
        foreach (var c in arg)
        {
            if (c == '\\') { slashes++; continue; }
            sb.Append('\\', c == '"' ? slashes * 2 + 1 : slashes);
            slashes = 0;
            sb.Append(c);
        }
        return sb.Append('\\', slashes * 2).Append('"').ToString();
    }

    /// <summary>True when <paramref name="path"/> is <paramref name="root"/> or under it; Windows: either slash, any case.</summary>
    public static bool Under(string path, string root, bool windows)
    {
        if (!windows) return path == root || path.StartsWith(root.TrimEnd('/') + "/", StringComparison.Ordinal);
        static string Norm(string s) => s.Replace('/', '\\').TrimEnd('\\');
        var (p, r) = (Norm(path), Norm(root));
        return string.Equals(p, r, StringComparison.OrdinalIgnoreCase) || p.StartsWith(r + "\\", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>The shell the Shell tab starts and its arguments: a login shell, or PowerShell with no banner.</summary>
    public static List<string> ShellArgv(string shell, bool windows)
    {
        var file = shell[(shell.LastIndexOfAny(['\\', '/']) + 1)..].ToLowerInvariant();
        var name = file.EndsWith(".exe", StringComparison.Ordinal) ? file[..^4] : file;
        return windows ? name is "pwsh" or "powershell" ? [shell, "-NoLogo"] : [shell] : [shell, "-l"];
    }
}
