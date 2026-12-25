using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

public sealed record FolderEntry(string Name, bool Git);

/// <summary>One level of folders. Why: "" = listed, else "denied", "permission", "gone" or "bad".</summary>
public sealed record FolderListing(string Why, string Path, string? Parent, string Name, bool Choose, bool Cut, IReadOnlyList<FolderEntry> Folders);

/// <summary>CON-490: the folder names the New project picker shows. Read only; a file's name never leaves.</summary>
public static class FolderList
{
    static bool Windows => OperatingSystem.IsWindows();

    /// <summary>The console's data folder and each folder a Read or Edit deny rule names without a wildcard.</summary>
    public static IReadOnlyList<string> Denied(IEnumerable<string> rules, string consoleHome)
    {
        var res = new List<string> { Resolve(consoleHome) };
        foreach (var rule in rules)
        {
            var open = rule.IndexOf('(');
            if (open < 0 || !rule.EndsWith(')') || rule[..open] is not ("Read" or "Edit")) continue;
            var path = rule[(open + 1)..^1];
            if (path.EndsWith("/**", StringComparison.Ordinal)) path = path[..^3];
            if (path.StartsWith("//", StringComparison.Ordinal)) path = path[1..];  // Claude's rules: "//" starts an absolute path
            if (Windows && path.Length > 2 && path[0] == '/' && path[2] == ':') path = path[1..];
            if (path.Contains('*') || !(path.StartsWith("~/", StringComparison.Ordinal) || System.IO.Path.IsPathFullyQualified(path))) continue;
            res.Add(Resolve(path));
        }
        return res.Distinct().ToList();
    }

    public static FolderListing List(string path, IReadOnlyList<string> denied, int max)
    {
        if (path.Contains('\0') || !(path == "~" || path.StartsWith("~/", StringComparison.Ordinal) || System.IO.Path.IsPathFullyQualified(path)))
            return Empty("bad", path, null);
        string real;
        try { real = Resolve(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return Empty("gone", path, null); }
        var parent = System.IO.Path.GetDirectoryName(real);  // null at a root or a drive
        if (IsDenied(real, denied)) return Empty("denied", real, parent);
        var names = new List<string>();
        try
        {
            foreach (var dir in new DirectoryInfo(real).EnumerateDirectories())
                if (Shown(dir, denied)) names.Add(dir.Name);
        }
        catch (UnauthorizedAccessException) { return Empty("permission", real, parent); }
        catch (IOException) { return Empty("gone", real, parent); }
        names.Sort(StringComparer.OrdinalIgnoreCase);
        var folders = names.Take(max).Select(n => new FolderEntry(n, IsRepo(System.IO.Path.Combine(real, n)))).ToList();
        // never a root or a whole drive (CON-17): the same test as a saved project
        var root = System.IO.Path.GetPathRoot(real)?.TrimEnd('\\', '/') == real.TrimEnd('\\', '/');
        return new FolderListing("", real, parent, System.IO.Path.GetFileName(real), !root, names.Count > max, folders);
    }

    static FolderListing Empty(string why, string path, string? parent) =>
        new(why, path, parent, System.IO.Path.GetFileName(path), false, false, []);

    static bool IsRepo(string dir) => Directory.Exists(System.IO.Path.Combine(dir, ".git")) || File.Exists(System.IO.Path.Combine(dir, ".git"));

    static bool Shown(DirectoryInfo dir, IReadOnlyList<string> denied)
    {
        try
        {
            if (dir.Name.StartsWith('.') || (dir.Attributes & FileAttributes.Hidden) != 0) return false;
            return !IsDenied(dir.LinkTarget == null ? dir.FullName : Resolve(dir.FullName), denied);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }  // unknown is not shown
    }

    /// <summary>Under a denied folder; macOS and Windows file names ignore the case.</summary>
    static bool IsDenied(string real, IReadOnlyList<string> denied) => denied.Any(d => Windows || OperatingSystem.IsMacOS()
        ? Programs.Under(real.ToUpperInvariant(), d.ToUpperInvariant(), Windows) : Programs.Under(real, d, false));

    /// <summary>`..` and every symlink resolved. Windows' GetFullPath keeps links and junctions, so they are followed here.</summary>
    static string Resolve(string path)
    {
        var real = Policy.Real(path);
        if (!Windows) return real;
        var at = System.IO.Path.GetPathRoot(real) ?? "";
        foreach (var part in real[at.Length..].Split(['\\', '/'], StringSplitOptions.RemoveEmptyEntries))
        {
            at = System.IO.Path.Combine(at, part);
            if (Directory.Exists(at) && Directory.ResolveLinkTarget(at, true) is { } target) at = target.FullName;
        }
        return at;
    }

    /// <summary>`GET /api/folders`: the listing and where the picker may jump to (home, the roots).</summary>
    internal static JsonObject Json(Cfg cfg, string path)
    {
        var l = List(path.Length > 0 ? path : Paths.User, Denied(cfg.Raw.Strings("deny_rules"), Paths.Home), cfg.FolderListMax);
        var roots = Windows ? DriveInfo.GetDrives().Where(d => d.IsReady).Select(d => d.Name) : ["/"];
        return new JsonObject
        {
            ["why"] = l.Why, ["path"] = l.Path, ["parent"] = l.Parent, ["name"] = l.Name, ["choose"] = l.Choose, ["cut"] = l.Cut,
            ["max"] = cfg.FolderListMax, ["home"] = Paths.User, ["roots"] = J.Arr(roots),
            ["folders"] = new JsonArray(l.Folders.Select(f => (JsonNode?)new JsonObject { ["name"] = f.Name, ["git"] = f.Git }).ToArray()),
        };
    }
}
