using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-490: the folder list of the New project picker and its policy.</summary>
public sealed class FolderListTests : IDisposable
{
    readonly string root = Directory.CreateTempSubdirectory("folders").FullName;

    public void Dispose()
    {
        if (!OperatingSystem.IsWindows())
            foreach (var d in Directory.GetDirectories(root)) if (new DirectoryInfo(d).LinkTarget == null) File.SetUnixFileMode(d, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Directory.Delete(root, true);
    }

    string Dir(params string[] parts) => Directory.CreateDirectory(Path.Combine([root, .. parts])).FullName;
    static string[] Names(FolderListing l) => [.. l.Folders.Select(f => f.Name)];

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_lists_only_visible_folders_sorted_and_marks_a_git_repository()
    {
        Dir("work", "zeta"); Dir("work", "Alpha", ".git"); Dir("work", ".hidden");
        File.WriteAllText(Path.Combine(root, "work", "secret.txt"), "x");
        var l = FolderList.List(Path.Combine(root, "work"), [], 500);
        Assert.Equal("", l.Why);
        Assert.Equal(["Alpha", "zeta"], Names(l));
        Assert.Equal([true, false], l.Folders.Select(f => f.Git));
        Assert.Equal("work", l.Name);
        Assert.NotNull(l.Parent);
        Assert.True(l.Choose);
        Assert.False(l.Cut);
    }

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_a_denied_folder_is_neither_listed_nor_opened_also_through_a_symlink_or_dots()
    {
        var secret = Dir("home", "secret"); Dir("home", "secret", "inner"); Dir("home", "open");
        if (!OperatingSystem.IsWindows())
        {
            Directory.CreateSymbolicLink(Path.Combine(root, "home", "door"), secret);
            Directory.CreateSymbolicLink(Path.Combine(root, "home", "deep"), Path.Combine(secret, "inner"));
        }
        Assert.Equal(["open"], Names(FolderList.List(Path.Combine(root, "home"), [secret], 500)));
        string[] ways = OperatingSystem.IsWindows() ? [secret, Path.Combine(root, "home", "open", "..", "secret")]
            : [secret, Path.Combine(secret, "inner"), Path.Combine(root, "home", "open", "..", "secret"), Path.Combine(root, "home", "door"), Path.Combine(root, "home", "deep")];
        foreach (var way in ways)
        {
            var l = FolderList.List(way, [secret], 500);
            Assert.Equal(("denied", false), (l.Why, l.Choose));
            Assert.Empty(l.Folders);
        }
    }

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_the_console_folder_and_the_folders_of_deny_rules_are_denied()
    {
        var home = Dir("console"); var etc = Dir("etc");
        var denied = FolderList.Denied([$"Read(//{etc.Replace('\\', '/').TrimStart('/')}/**)", "Edit(~/.ssh/**)", "Read(**/.env)", "Bash(rm:*)"], home);
        Assert.Contains(denied, d => d.EndsWith("console", StringComparison.Ordinal));
        Assert.Contains(denied, d => d.EndsWith("etc", StringComparison.Ordinal));
        Assert.Contains(denied, d => d.EndsWith(".ssh", StringComparison.Ordinal));
        Assert.Equal(3, denied.Count);
    }

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_the_list_is_cut_at_the_limit_and_says_so()
    {
        foreach (var n in new[] { "c", "a", "b" }) Dir("many", n);
        var l = FolderList.List(Path.Combine(root, "many"), [], 2);
        Assert.Equal(["a", "b"], Names(l));
        Assert.True(l.Cut);
    }

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_an_unreadable_subfolder_does_not_break_the_list_and_says_no_permission_inside()
    {
        if (OperatingSystem.IsWindows() || Environment.UserName == "root") return;
        var locked = Dir("locked"); Dir("open");
        File.SetUnixFileMode(locked, UnixFileMode.None);
        Assert.Equal(["locked", "open"], Names(FolderList.List(root, [], 500)));
        Assert.Equal("permission", FolderList.List(locked, [], 500).Why);
    }

    [Fact]
    [Trait("Rule", "CON-490")]
    public void CON490_a_gone_folder_a_relative_path_and_a_root()
    {
        var gone = FolderList.List(Path.Combine(root, "no-such"), [], 500);
        Assert.Equal("gone", gone.Why);
        Assert.NotNull(gone.Parent);  // the picker can still go up
        Assert.Equal("bad", FolderList.List("relative/path", [], 500).Why);
        var top = FolderList.List(Path.GetPathRoot(root)!, [], 500);
        Assert.Equal(("", false), (top.Why, top.Choose));
        Assert.Null(top.Parent);
    }
}
