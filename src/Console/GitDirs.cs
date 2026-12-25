namespace Dalan.WebConsole;

/// <summary>Where git keeps a folder's repository, read from its files (no git process).</summary>
static class GitDirs
{
    /// <summary>The git folder of the repository `folder` is in, and the common one its worktrees share (the same for a main
    /// checkout); null when there is none. A `.git` file counts only when the repository it names knows this folder, so a
    /// written pointer never makes another folder count as a repository.</summary>
    public static (string Dir, string Common)? Of(string folder)
    {
        for (var at = Policy.Real(folder); at != null; at = Path.GetDirectoryName(at))
        {
            var dot = Path.Combine(at, ".git");
            if (Directory.Exists(dot)) return Repo(Policy.Real(dot)) ? (Policy.Real(dot), Policy.Real(dot)) : null;
            if (!File.Exists(dot)) continue;
            if (Line(dot) is not { } line || !line.StartsWith("gitdir:", StringComparison.Ordinal)) return null;
            var dir = Policy.Real(Path.Combine(at, line["gitdir:".Length..].Trim()));
            var common = Line(Path.Combine(dir, "commondir")) is { Length: > 0 } c ? Policy.Real(Path.Combine(dir, c)) : dir;
            var known = Line(Path.Combine(dir, "gitdir")) is { Length: > 0 } back ? Same(Path.Combine(dir, back), dot) && Under(dir, Path.Combine(common, "worktrees"))
                : Parents(at).Any(p => Under(dir, Path.Combine(p, ".git", "modules")));  // a submodule
            return known && Repo(common) ? (dir, common) : null;
        }
        return null;
    }

    /// <summary>The folders of the repository's linked worktrees, each one confirmed by its own `.git` file.</summary>
    public static IEnumerable<string> Worktrees(string folder)
    {
        if (Of(folder) is not { } git) yield break;
        var all = Path.Combine(git.Common, "worktrees");
        if (!Directory.Exists(all)) yield break;
        foreach (var dir in Directory.EnumerateDirectories(all))
        {
            if (Line(Path.Combine(dir, "gitdir")) is not { Length: > 0 } dot) continue;
            var tree = Path.GetDirectoryName(Path.GetFullPath(Path.Combine(dir, dot)));
            if (tree != null && File.Exists(Path.Combine(tree, ".git")) && Of(tree) is { } own && Same(own.Dir, dir)) yield return Policy.Real(tree);
        }
    }

    static bool Repo(string dir) => File.Exists(Path.Combine(dir, "HEAD")) && Directory.Exists(Path.Combine(dir, "objects"));
    static bool Under(string path, string folder) => Programs.Under(path, Policy.Real(folder), OperatingSystem.IsWindows());
    static bool Same(string a, string b) => Policy.Real(a).Equals(Policy.Real(b), OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);

    static IEnumerable<string> Parents(string folder)
    {
        for (var at = Path.GetDirectoryName(folder); at != null; at = Path.GetDirectoryName(at)) yield return at;
    }

    static string? Line(string file)
    {
        try { return File.ReadLines(file).FirstOrDefault()?.Trim(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }
}
