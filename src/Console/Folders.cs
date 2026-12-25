namespace Dalan.WebConsole;

public sealed record FolderEntry(string Name, bool Git);

/// <summary>One level of folders. Why: "" = listed, else "denied", "permission", "gone" or "bad".</summary>
public sealed record FolderListing(string Why, string Path, string? Parent, string Name, bool Choose, bool Cut, IReadOnlyList<FolderEntry> Folders);

/// <summary>CON-490: the folder names the New project picker shows.</summary>
public static class FolderList
{
    public static IReadOnlyList<string> Denied(IEnumerable<string> rules, string consoleHome) => [];

    public static FolderListing List(string path, IReadOnlyList<string> denied, int max) => new("", path, null, "", false, false, []);
}
