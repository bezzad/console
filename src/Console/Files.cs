using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Win32.SafeHandles;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-381..CON-387: the console's own copy of every file of a chat (uploaded from the page, or attached by an agent
/// with <see cref="Marker"/>), kept in the console folder. Agents receive a separate editable copy of each upload. The page only ever sees an id and
/// a link (`api/file?id=…`), never the real path.</summary>
static partial class Files
{
    public const string Marker = "[[console:attachment]]";
    const string Link = "api/file?id=";

    [GeneratedRegex(@"^[ \t]*\[\[console:attachment\]\][ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex Line();

    [GeneratedRegex(@"[^\w.\-]+")]
    private static partial Regex Unsafe();

    [GeneratedRegex(@"^[a-f0-9]{16}$")]
    private static partial Regex Id();

    /// <summary>What every engine is told (CON-382): a file the owner asks for is given with the attachment line.</summary>
    public const string Rule = "The owner reads this chat on a phone, with no access to this computer. When the owner asks for a file, image, " +
        "report, document or archive, give the file itself: make it, then put a line " + Marker + " {\"path\": \"/absolute/path/report.pdf\", " +
        "\"name\": \"report.pdf\"} on its own line in your answer (one line per file). A local path alone is not enough. The console " +
        "checks the file and tells you in its next message if it was registered or refused and why; say a file was given only after " +
        "it confirms, and answer that message with one short line and no marker, unless it asks you to fix a refused file. Only files inside the project " +
        "folders and their git worktrees, or in the folder a thread is given for its files, can be attached, never keys, secrets or files of other programs. A file the owner sends comes as a line \"Attached file: <path>\": read it from that path.";

    static readonly object Gate = new();
    static Dictionary<string, JsonObject>? index;
    static readonly Lazy<string> WorkingDir = new(() => ResolveFile(Paths.Dir(Paths.Files)));
    public static string Root => WorkingDir.Value;

    /// <summary>The index lives in the console's own folder, which no agent may read or write: an agent can reach the copies
    /// (they are its inputs) but never change what the page serves for them.</summary>
    static string MetaDir => Paths.Dir(Path.Combine(Paths.Home, "files"));
    static string MetaOf(string id) => Path.Combine(MetaDir, id + ".json");
    static string PrivateDir(string id) => Path.Combine(MetaDir, id);
    static string OriginalOf(JsonObject m) => Path.Combine(PrivateDir(m.Str("id")), Path.GetFileName(m.Str("file")));

    // ---- a thread's own folder (CON-429) ---------------------------------------------------------------------------
    const string HandoffName = "handoff";
    static string HandoffRoot => Path.Combine(Root, HandoffName);

    /// <summary>The folder a thread puts the files in that it hands over: in the agents' files folder, which both engines may
    /// write; outside git, and it stays when the thread's worktree is gone.</summary>
    public static string Handoff(string thread)
    {
        Paths.Dir(HandoffRoot);
        return Paths.Dir(Path.Combine(HandoffRoot, thread));
    }

    /// <summary>What a thread is told with each task.</summary>
    public static string HandoffRule(string thread) => "Your own folder for the files you hand over (to the owner or the main session) is:\n" + Handoff(thread) +
        "\nIt is outside git and stays when your worktree is gone. Copy each file there before you remove your worktree, and give that copy's path " +
        "in its attachment line. The console reads the file when your answer ends, so never give one from a worktree you removed or from another " +
        "temporary folder. Your task is not done while a file you gave is refused.";

    /// <summary>The files in the folders of threads that are not at work, for the store's policy; an empty folder goes. Links are never followed.</summary>
    static List<FileInfo> HandoffFiles()
    {
        var found = new List<FileInfo>();
        try
        {
            if (!Directory.Exists(HandoffRoot) || new DirectoryInfo(HandoffRoot).LinkTarget != null) return found;
            var opts = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
            foreach (var dir in new DirectoryInfo(HandoffRoot).EnumerateDirectories().Where(d => d.LinkTarget == null && !Threads.Working(d.Name)))
            {
                found.AddRange(dir.EnumerateFiles("*", opts));
                if (!dir.EnumerateFileSystemInfos().Any()) dir.Delete();  // its next task makes it again
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return found;
    }

    static void DropHandoff(string path)
    {
        try { if (ResolveFile(path) == path) File.Delete(path); }  // a folder on its way became a link: leave it
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    // ---- the index -------------------------------------------------------------------------------------------------
    static Dictionary<string, JsonObject> Index()
    {
        if (index != null) return index;
        index = new();
        foreach (var f in Directory.EnumerateFiles(MetaDir, "*.json"))
            if (Id().IsMatch(Path.GetFileNameWithoutExtension(f)) && J.Obj(SafeRead(f)) is { } m && m.Str("id") == Path.GetFileNameWithoutExtension(f)) index[m.Str("id")] = m;
        return index;
    }

    static string? SafeRead(string p) { try { return File.ReadAllText(p); } catch (IOException) { return null; } }

    public static void Forget() { lock (Gate) index = null; }  // a test or a restart reads the folder again

    static void Write(JsonObject m) => Paths.WriteAtomic(MetaOf(m.Str("id")), Encoding.UTF8.GetBytes(J.Dump(m)));

    public static JsonObject? Get(string? id)
    {
        if (id == null || !Id().IsMatch(id)) return null;
        lock (Gate) return Index().TryGetValue(id, out var m) ? m : null;
    }

    /// <summary>The copy's real path (only the console uses it).</summary>
    public static string PathOf(JsonObject m) => Path.Combine(Root, m.Str("id"), Path.GetFileName(m.Str("file")));

    public static bool IsLink(string? l) => l != null && l.StartsWith(Link, StringComparison.Ordinal);
    public static string IdOf(string l) => l[Link.Length..].Split('&')[0];

    // ---- type from the first bytes ----------------------------------------------------------------------------------
    /// <summary>The type the first bytes show (png, jpeg, gif, webp, pdf, zip), else null.</summary>
    public static string? Sniff(ReadOnlySpan<byte> b) =>
        Images.Sniff(b) ?? (b.StartsWith("%PDF-"u8) ? "application/pdf"
            : b.StartsWith((byte[])[0x50, 0x4B, 0x03, 0x04]) || b.StartsWith((byte[])[0x50, 0x4B, 0x05, 0x06]) ? "application/zip" : null);

    static readonly Dictionary<string, string> ClaimedType = new(StringComparer.OrdinalIgnoreCase)
    {
        ["png"] = "image/png", ["jpg"] = "image/jpeg", ["jpeg"] = "image/jpeg", ["gif"] = "image/gif", ["webp"] = "image/webp",
        ["pdf"] = "application/pdf", ["zip"] = "application/zip", ["docx"] = "application/zip", ["xlsx"] = "application/zip",
        ["pptx"] = "application/zip", ["odt"] = "application/zip", ["ods"] = "application/zip", ["odp"] = "application/zip", ["epub"] = "application/zip",
    };

    static readonly HashSet<string> TextExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "txt", "md", "csv", "tsv", "json", "xml", "yaml", "yml", "log", "html", "htm", "css", "js", "mjs", "ts", "tsx", "jsx", "py", "cs",
        "java", "go", "rs", "c", "h", "cpp", "sh", "sql", "ini", "toml", "svg",
    };

    /// <summary>"" when the name's type matches the first bytes, else why not (CON-383, CON-384).</summary>
    public static string TypeProblem(string name, ReadOnlySpan<byte> head)
    {
        var ext = Path.GetExtension(name).TrimStart('.');
        if (ClaimedType.TryGetValue(ext, out var want))
            return Sniff(head) == want ? "" : $"the content does not match its type (.{ext.ToLowerInvariant()})";
        if (TextExt.Contains(ext) && head.Contains((byte)0)) return $"the content does not match its type (.{ext.ToLowerInvariant()})";
        return "";
    }

    public static bool InlineType(string? mime) => mime is "image/png" or "image/jpeg" or "image/gif" or "image/webp" or "application/pdf";

    // ---- saving -----------------------------------------------------------------------------------------------------
    /// <summary>A display name: no folder, no control characters, at most 120 characters.</summary>
    public static string CleanName(string? name)
    {
        var n = new string((name ?? "").Where(c => !char.IsControl(c)).ToArray()).Replace('\\', '/');
        n = n[(n.LastIndexOf('/') + 1)..].Trim().TrimStart('.');
        if (n.Length > 120) n = n[^120..];
        return n.Length == 0 ? "file" : n;
    }

    /// <summary>A new, empty copy to write into; then <see cref="Commit"/>.</summary>
    public static (string Id, string Path, FileStream File) Create(string name)
    {
        var id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8));
        var stored = Unsafe().Replace(CleanName(name), "_").TrimStart('.');
        if (stored.Length == 0) stored = "file";
        var dir = Paths.Dir(PrivateDir(id));
        var path = Path.Combine(dir, stored);
        var opts = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows()) opts.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        return (id, path, new FileStream(path, opts));
    }

    /// <summary>The written copy becomes a file of the store. A bad type is removed and refused (ArgumentException).</summary>
    public static JsonObject Commit(Cfg cfg, string id, string path, string name, string dir, string? sid = null, string? src = null, string? from = null)
    {
        var info = new FileInfo(path);
        var head = new byte[Math.Min(8192, info.Length)];
        using (var f = File.OpenRead(path)) f.ReadExactly(head);
        var why = TypeProblem(name, head);
        if (why.Length > 0) { Drop(id); throw new ArgumentException(why); }
        var mime = Sniff(head) ?? "application/octet-stream";
        var m = new JsonObject
        {
            ["id"] = id, ["file"] = Path.GetFileName(path), ["name"] = CleanName(name), ["mime"] = mime, ["size"] = info.Length, ["dir"] = dir,
            ["at"] = Sessions.Now, ["sids"] = new JsonArray(), ["src"] = src ?? "", ["origin"] = sid ?? "", ["from"] = from ?? "",
        };
        if (sid != null) ((JsonArray)m["sids"]!).Add((JsonNode)sid);
        try
        {
            if (StoredSize(m) > cfg.FilesTotalMb * 1024 * 1024)
                throw new ArgumentException($"the file will not fit in the store (files_total_mb: {cfg.FilesTotalMb})");
            if (dir == "in")
            {
                Paths.Dir(Path.Combine(Root, id));
                File.Copy(path, PathOf(m));
            }
            lock (Gate)
            {
                var files = Index();
                // Keep a strict order for a batch delivered in the same millisecond, even after a restart.
                if (files.Count > 0) m["at"] = Math.Max(Sessions.Now, files.Values.Max(x => x.Num("at")) + 0.000001);
                Write(m);
                files[id] = m;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            Drop(id);
            if (e is ArgumentException) throw;
            throw new IOException("could not store the file", e);
        }
        Prune(cfg, id);
        return m;
    }

    /// <summary>Make the file part of a chat's list (once).</summary>
    public static void Bind(string id, string sid)
    {
        lock (Gate)
        {
            if (!Index().TryGetValue(id, out var m)) return;
            var sids = m["sids"] as JsonArray ?? (JsonArray)(m["sids"] = new JsonArray())!;
            if (sids.Any(s => s?.ToString() == sid)) return;
            sids.Add((JsonNode)sid);
            if (m.Str("origin").Length == 0) m["origin"] = sid;
            Write(m);
        }
    }

    static void Drop(string id)
    {
        lock (Gate) Index().Remove(id);
        foreach (var dir in new[] { Path.Combine(Root, id), PrivateDir(id) })
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        try { File.Delete(MetaOf(id)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>CON-577: a file no task has any more goes, unless a chat has it.</summary>
    public static void Release(string id)
    {
        lock (Gate) if (Get(id) is not { } m || m.A("sids").Count > 0) return;
        Drop(id);
    }

    static long StoredSize(JsonObject m) => m.Long("size") * (HasCopy(m) ? 2 : 1);

    /// <summary>Does the agents' folder hold a copy of it: an upload, or a thread's file its main session was given.</summary>
    static bool HasCopy(JsonObject m) => m.Str("dir") == "in" || m.Bool("shared");

    /// <summary>CON-423: a working copy of a thread's file, so its main session (and the threads it hands work to) can read it
    /// after the thread's worktree is gone. The owner's download stays the protected original.</summary>
    public static bool Share(Cfg cfg, JsonObject m)
    {
        try
        {
            Paths.Dir(Path.Combine(Root, m.Str("id")));
            File.Copy(OriginalOf(m), PathOf(m));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
        lock (Gate)
        {
            m["shared"] = true;
            Write(m);
        }
        Prune(cfg, m.Str("id"));
        return true;
    }

    /// <summary>CON-381: files older than files_keep_days go, then the oldest while the store is over files_total_mb. `keep` stays.
    /// CON-429: the files in the folders of threads that are not at work go the same way.</summary>
    public static void Prune(Cfg cfg, string? keep = null)
    {
        var all = HandoffFiles().Select(f => (Key: f.FullName, At: new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds() / 1000.0, Size: f.Length, Loose: true)).ToList();
        lock (Gate) all.AddRange(Index().Values.Select(m => (m.Str("id"), m.Num("at"), StoredSize(m), false)));
        var cutoff = cfg.FilesKeepDays > 0 ? DateTimeOffset.UtcNow.AddDays(-cfg.FilesKeepDays).ToUnixTimeSeconds() : 0;
        var total = all.Sum(f => f.Size);
        var tasks = OwnerTasks.FileIds();  // CON-577: they stay as long as their task
        foreach (var f in all.Where(f => f.Key != keep && !tasks.Contains(f.Key)).OrderBy(f => f.At))
        {
            if (f.At >= cutoff && total <= cfg.FilesTotalMb * 1024 * 1024) break;  // oldest first: the rest stays
            total -= f.Size;
            if (f.Loose) DropHandoff(f.Key); else Drop(f.Key);
        }
    }

    // ---- what the page sees -------------------------------------------------------------------------------------------
    public static string Kind(string mime) => mime.StartsWith("image/") ? "image" : mime == "application/pdf" ? "pdf" : "file";

    public static JsonObject View(JsonObject m, string? from = null) => new()
    {
        ["id"] = m.Str("id"), ["name"] = m.Str("name"), ["mime"] = m.Str("mime"), ["kind"] = Kind(m.Str("mime")), ["size"] = m.Long("size"),
        ["dir"] = m.Str("dir"), ["at"] = m.Num("at"), ["from"] = from ?? (m.Str("from").Length > 0 ? m.Str("from") : null), ["link"] = Link + m.Str("id"),
    };

    /// <summary>A chat's files, newest first.</summary>
    public static JsonArray List(string sid)
    {
        lock (Gate)
            return new JsonArray(Index().Values.Where(m => m["sids"] is JsonArray a && a.Any(s => Sessions.Latest(s?.ToString() ?? "") == sid))
                .OrderByDescending(m => m.Num("at")).Select(m => (JsonNode?)View(m)).ToArray());
    }

    public const string Unreadable = "(unreadable line)";  // CON-430: a try with bad JSON, not words about the marker

    // ---- the agent's attachment line ----------------------------------------------------------------------------------
    /// <summary>The text without its attachment lines, and the files they name (an unreadable line is kept as a refused one).</summary>
    public static (string Text, List<(string Path, string Name)> Asked) Take(string text)
    {
        var asked = new List<(string, string)>();
        if (!text.Contains(Marker)) return (text, asked);
        foreach (Match m in Line().Matches(text))
        {
            var said = m.Groups[1].Value.Trim();
            var o = J.Obj(said);
            asked.Add((o.Str("path"), o == null && said.StartsWith('{') ? Unreadable : o.Str("name")));
        }
        return (Line().Replace(text, "").Trim(), asked);
    }

    public static readonly string[] SecretDirs = [".ssh", ".gnupg", ".aws", ".kube"];
    static readonly string[] SecretNames = [".env", "auth.json", "credentials", "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", ".netrc", ".npmrc", ".pypirc"];  // by prefix
    static readonly string[] SecretExt = [".pem", ".key", ".kdbx", ".p12", ".pfx"];

    /// <summary>True when a real path may never be attached (a secret, the console's or an agent's own folder).</summary>
    static bool Secret(string real)
    {
        var win = OperatingSystem.IsWindows();
        var parts = real.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Any(p => SecretDirs.Contains(p, StringComparer.OrdinalIgnoreCase))) return true;
        for (var i = 0; i + 1 < parts.Length; i++)
            if (parts[i].Equals(".config", StringComparison.OrdinalIgnoreCase) && parts[i + 1].Equals("dalan", StringComparison.OrdinalIgnoreCase)) return true;
        var name = parts.Length > 0 ? parts[^1] : "";
        if (SecretNames.Any(n => name.StartsWith(n, StringComparison.OrdinalIgnoreCase))) return true;
        if (SecretExt.Any(e => name.EndsWith(e, StringComparison.OrdinalIgnoreCase))) return true;
        foreach (var own in new[] { Paths.Home, Paths.Claude, Path.Combine(Paths.User, ".codex") })
            if (Programs.Under(real, Policy.Real(own), win)) return true;
        return false;
    }

    static string ResolveFile(string path)
    {
        if (!OperatingSystem.IsWindows()) return Policy.Real(path);
        var full = Path.GetFullPath(path);
        var root = Path.GetPathRoot(full)!;
        var current = root;
        foreach (var part in full[root.Length..].Split([Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar], StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, part);
            FileSystemInfo entry = Directory.Exists(current) ? new DirectoryInfo(current) : new FileInfo(current);
            current = entry.ResolveLinkTarget(true)?.FullName ?? current;
        }
        return current;
    }

    /// <summary>CON-383: a file an agent asked for: its real path, or why not.</summary>
    public static (string? Real, string Why) Allow(Cfg cfg, string cwd, string? project, string sid, string? path, string? thread = null)
    {
        if (string.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path.Trim())) return (null, "the path must be absolute");
        string real;
        try { real = ResolveFile(path.Trim()); } catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException or NotSupportedException) { return (null, "bad path"); }
        var win = OperatingSystem.IsWindows();
        if (Secret(real) || Secret(Path.GetFullPath(path.Trim())))
            return (null, "not allowed: a secret or a program's own file");
        if (Programs.Under(real, Root, win))
        {
            // CON-423: a stored file has a folder named by its id; anything else here is a file an agent wrote itself (this
            // folder is one of the few a Codex sandbox may write)
            var parts = Path.GetRelativePath(Root, real).Split(Path.DirectorySeparatorChar);
            var id = parts[0];
            if (id.Equals(HandoffName, win ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal))  // CON-429: only its own thread
            {
                if (thread == null || parts.Length < 3 || parts[1] != thread) return (null, "not allowed: it is in the files folder of a different chat");
            }
            else if (Id().IsMatch(id))
            {
                if (Get(id) is not { } stored) return (null, "not allowed: the stored file is gone or was never registered");
                if (!real.Equals(PathOf(stored), win ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal))
                    return (null, "not allowed: it is not the stored file: copy it into the project folder first");
                if (!OfFamily(stored, sid)) return (null, "not allowed: the upload belongs to a different chat");
            }
        }
        else
        {
            var allowed = cfg.ProjectRoots(cwd, project).Append(cwd).Concat(cfg.AttachDirs).Select(ResolveFile);
            if (!allowed.Any(a => Programs.Under(real, a, win)) && !InWorktree(cfg, cwd, project, real))
                return (null, "outside the allowed folders (the project folders, their git worktrees and attach_dirs; a removed worktree is none of them)");
        }
        FileInfo info;
        try { info = new FileInfo(real); } catch (Exception e) when (e is ArgumentException or IOException or NotSupportedException) { return (null, "cannot read it"); }
        if (!info.Exists) return (null, "no such file");
        if (info.Length == 0) return (null, "the file is empty");
        if (info.Length > cfg.AttachMb * 1024 * 1024) return (null, $"bigger than {cfg.AttachMb} MB (attach_mb)");
        return (real, "");
    }

    /// <summary>CON-423: a thread works in its own git worktree, often outside the project folder (/tmp): a file inside a
    /// worktree of the project's repository is the project's too. Never a worktree that holds the home folder.</summary>
    static bool InWorktree(Cfg cfg, string cwd, string? project, string real)
    {
        var win = OperatingSystem.IsWindows();
        return cfg.ProjectRoots(cwd, project).Append(cwd).SelectMany(GitDirs.Worktrees)
            .Any(tree => Programs.Under(real, tree, win) && !Programs.Under(Policy.Real(Paths.User), tree, win));
    }

    /// <summary>CON-423: a main session and its threads give each other's files; another project's chat never does.</summary>
    static bool OfFamily(JsonObject m, string sid)
    {
        var main = Threads.ParentOf(sid) is { Length: > 0 } p ? Sessions.Latest(p) : sid;
        if (IsChatUpload(m, sid, false) || IsChatUpload(m, main, false)) return true;
        return HasCopy(m) && m.A("sids").Any(s => Threads.ParentOf(Sessions.Latest(s.Text())) is { Length: > 0 } of && Sessions.Latest(of) == main);
    }

    [LibraryImport("libc", EntryPoint = "fcntl", SetLastError = true)]
    private static unsafe partial int GetMacFilePath(int fd, int command, byte* path);

    [LibraryImport("kernel32.dll", EntryPoint = "GetFinalPathNameByHandleW", SetLastError = true)]
    private static unsafe partial uint GetWindowsFilePath(SafeFileHandle file, char* path, uint length, uint flags);

    static unsafe string OpenedPath(SafeFileHandle handle)
    {
        var fd = handle.DangerousGetHandle().ToInt64();
        if (OperatingSystem.IsLinux()) return Policy.Real("/proc/self/fd/" + fd);
        if (OperatingSystem.IsMacOS())
        {
            const int getPath = 50; // F_GETPATH, with a MAXPATHLEN buffer
            byte* path = stackalloc byte[1024];
            return GetMacFilePath((int)fd, getPath, path) == 0 ? Marshal.PtrToStringUTF8((nint)path) ?? "" : "";
        }
        if (OperatingSystem.IsWindows())
        {
            const int capacity = 32768; // full Win32 extended path, including its prefix
            char* path = stackalloc char[capacity];
            var length = GetWindowsFilePath(handle, path, capacity, 0);
            if (length == 0 || length >= capacity) return "";
            var full = new string(path, 0, (int)length);
            if (full.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase)) return @"\\" + full[8..];
            return full.StartsWith(@"\\?\", StringComparison.Ordinal) ? full[4..] : full;
        }
        return "";
    }

    static FileStream OpenSource(string path)
    {
        if (OperatingSystem.IsWindows()) return File.OpenRead(path);
        // Avoid waiting on a pipe, and refuse a last component that changed to a symlink before open.
        var flags = Libc.O_CLOEXEC | (Libc.Mac ? 0x104 : 0x20800);  // O_NOFOLLOW | O_NONBLOCK
        var fd = Libc.Open(path, flags, 0);
        if (fd < 0) throw new IOException("cannot open the file");
        var handle = new SafeFileHandle((nint)fd, ownsHandle: true);
        try { return new FileStream(handle, FileAccess.Read); }
        catch { handle.Dispose(); throw; }
    }

    /// <summary>Copy an allowed file into the store for a chat; (its entry, "") or (null, why).</summary>
    public static (JsonObject? Entry, string Why) Attach(Cfg cfg, string cwd, string? project, string sid, string? path, string? name, string? from, string? thread = null)
    {
        var (real, why) = Allow(cfg, cwd, project, sid, path, thread);
        if (real == null) return (null, why);
        var shown = CleanName(name is { Length: > 0 } ? name : Path.GetFileName(real));
        var (id, copy, f) = Create(shown);
        try
        {
            using (f)
            {
                using var src = OpenSource(real);
                var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
                if (!OpenedPath(src.SafeFileHandle).Equals(real, comparison))
                    throw new IOException("the source changed");
                var maxBytes = cfg.AttachMb * 1024L * 1024;
                var buffer = new byte[81920];
                int read;
                while ((read = src.Read(buffer)) > 0)
                {
                    if (f.Length + read > maxBytes) throw new ArgumentException($"bigger than {cfg.AttachMb} MB (attach_mb)");
                    f.Write(buffer, 0, read);
                }
                if (f.Length == 0) throw new ArgumentException("the file is empty");
            }
            return (Commit(cfg, id, copy, shown, "out", sid, path!.Trim(), from), "");
        }
        catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException)
        {
            Drop(id);
            return (null, e is ArgumentException ? e.Message : "cannot read it");
        }
    }

    // ---- upload checks ---------------------------------------------------------------------------------------------------
    /// <summary>"" when the page may upload this name (CON-384), else why not.</summary>
    public static string UploadProblem(Cfg cfg, string name) =>
        cfg.UploadDenyExt.Any(e => Path.GetExtension(name).TrimStart('.').Equals(e.TrimStart('.'), StringComparison.OrdinalIgnoreCase))
            ? $"{Path.GetExtension(name)} files are not accepted (upload_deny_ext)" : "";

    // ---- the agent reads the owner's file ----------------------------------------------------------------------------------
    public static string AttachedLine(JsonObject m) => "Attached file: " + PathOf(m);

    public static string HideWorkingPaths(string text)
    {
        if (!text.Contains(Path.DirectorySeparatorChar)) return text;
        var root = Root + Path.DirectorySeparatorChar;
        if (!text.Contains(root, StringComparison.Ordinal)) return text;
        var copy = Regex.Escape(root) + "[a-f0-9]{16}" + Regex.Escape(Path.DirectorySeparatorChar.ToString()) + @"(?<name>[\w.\-]+)";
        text = Regex.Replace(text, copy, "${name}");
        var sep = Regex.Escape(Path.DirectorySeparatorChar.ToString());  // CON-429: a thread's own folder, alone or with a file in it
        return Regex.Replace(text, Regex.Escape(root + HandoffName) + sep + "t[a-f0-9]{10}(?:" + sep + @"(?<name>[\w.\-]+(?:[/\\][\w.\-]+)*))?",
            m => m.Groups["name"].Success ? m.Groups["name"].Value : "(its files folder)");
    }

    [GeneratedRegex(@"^Attached file: (.+)$", RegexOptions.Multiline)]
    private static partial Regex AttachedRe();

    /// <summary>History: a user message's "Attached file:" lines that point into the store become file entries; the text without them.</summary>
    public static (string Text, JsonArray? Files) TakeAttached(string text)
    {
        if (!text.Contains("Attached file: ")) return (text, null);
        var found = new JsonArray();
        var root = Root;
        var rest = AttachedRe().Replace(text, m =>
        {
            var p = m.Groups[1].Value.Trim();
            if (!p.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal)) return m.Value;
            var id = p[(root.Length + 1)..].Split(Path.DirectorySeparatorChar)[0];
            if (Get(id) is not { } e) { found.Add((JsonNode)new JsonObject { ["gone"] = true, ["name"] = CleanName(Path.GetFileName(p)), ["dir"] = "in" }); return ""; }
            found.Add((JsonNode)View(e));
            return "";
        }).Trim();
        return (rest, found.Count > 0 ? found : null);
    }

    /// <summary>History: an assistant message's attachment lines become the files they registered (by the path the agent wrote, each
    /// registration once, in order; CON-601: the first one after the message's time, for the message may be on a page without the
    /// earlier ones).</summary>
    public static (string Text, JsonArray? Files) TakeSent(string sid, string text, double at, HashSet<string> used)
    {
        var (rest, asked) = Take(text);
        if (asked.Count == 0) return (text.Contains(Marker) ? rest : text, null);
        var found = new JsonArray();
        lock (Gate)
            foreach (var (path, _) in asked)
            {
                var e = Index().Values.Where(m => m.Str("dir") == "out" && Sessions.Latest(m.Str("origin")) == sid && m.Str("src") == path.Trim() && !used.Contains(m.Str("id")))
                    .OrderBy(m => m.Num("at") < at - 5).ThenBy(m => m.Num("at")).FirstOrDefault();
                if (e == null) continue;
                used.Add(e.Str("id"));
                found.Add((JsonNode)View(e));
            }
        return (rest, found.Count > 0 ? found : null);
    }

    /// <summary>History of a chat: the files a thread gave the main chat (not in its transcript), as `files` items by time.</summary>
    public static List<JsonObject> Forwarded(string sid)
    {
        lock (Gate)
            return Index().Values.Where(m => m.Str("dir") == "out" && m.Str("origin").Length > 0 && Sessions.Latest(m.Str("origin")) != sid && m["sids"] is JsonArray a && a.Any(s => Sessions.Latest(s?.ToString() ?? "") == sid))
                .OrderBy(m => m.Num("at")).Select(m => new JsonObject { ["kind"] = "files", ["files"] = new JsonArray((JsonNode)View(m)), ["at"] = m.Num("at") }).ToList();
    }

    /// <summary>CON-382: the history of a chat shows its files and no raw line: the owner's "Attached file:" lines and the agent's
    /// attachment lines become `files` of their message, and the files a thread gave this chat are items of their own, on the page
    /// that holds their time.</summary>
    public static void Annotate(string sid, JsonArray items, Func<double, bool> holds)
    {
        var used = new HashSet<string>();
        foreach (var it in items.OfType<JsonObject>())
        {
            var text = it.Str("text");
            if (it.Str("kind") == "user" && text.StartsWith("[Console thread]")) it["text"] = HideWorkingPaths(text);
            else if (it.Str("kind") == "user")
            {
                var (rest, files) = TakeAttached(text);
                it["text"] = HideWorkingPaths(rest);
                if (files != null)
                {
                    it["files"] = files;
                    // Claude recorded both an image block and its working path. Prefer the stored card.
                    if (files.Any(x => x.Str("kind") == "image")) it.Remove("images");
                }
            }
            else if (it.Str("kind") == "assistant")
            {
                var (rest, files) = TakeSent(sid, text, it.Num("at"), used);
                it["text"] = HideWorkingPaths(OwnerTaskRules.Take(rest).Text);
                if (files != null) it["files"] = files;
            }
        }
        foreach (var f in Forwarded(sid).Where(f => holds(f.Num("at"))))
        {
            var at = f.Num("at");
            var i = items.ToList().FindIndex(x => x is JsonObject o && o.Num("at") > at);
            if (i < 0) items.Add((JsonNode)f); else items.Insert(i, (JsonNode)f);
        }
    }

    // ---- serving -------------------------------------------------------------------------------------------------------
    public static bool IsChatUpload(JsonObject m, string? sid, bool allowDraft)
    {
        if (!HasCopy(m)) return false;
        lock (Gate)
        {
            var chats = m.A("sids");
            if (chats.Count == 0) return allowDraft;
            return sid != null && chats.Any(s => Sessions.Latest(s?.ToString() ?? "") == sid);
        }
    }

    static bool MayOpen(Cfg cfg, JsonObject m)
    {
        var sids = (m["sids"] as JsonArray)?.Select(s => s?.ToString() ?? "").Where(s => s.Length > 0).ToList() ?? [];
        if (sids.Count == 0 || OwnerTasks.FileIds().Contains(m.Str("id"))) return true;  // not sent yet: only the one who uploaded it knows the id; CON-577: a task's file is the owner's
        return sids.Any(s => Sessions.Find(cfg, Sessions.Latest(s))?.Bool("allowed") == true);
    }

    /// <summary>Read the protected original, independent of changes to the agent's working copy.</summary>
    internal static byte[]? ReadPlain(JsonObject m)
    {
        var dir = PrivateDir(m.Str("id"));
        var path = OriginalOf(m);
        try
        {
            if (new DirectoryInfo(dir).LinkTarget != null || new FileInfo(path).LinkTarget != null) return null;
            using var f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (new FileInfo(path).LinkTarget != null || !Programs.Under(ResolveFile(path), ResolveFile(dir), OperatingSystem.IsWindows())) return null;
            var data = new byte[f.Length];
            f.ReadExactly(data);
            return data;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>GET /api/file?id=…[&amp;inline=1] (CON-385).</summary>
    public static void Serve(Request r)
    {
        var m = Get(r.Q1("id"));
        if (m == null) { r.Error(404, "no such file"); return; }
        if (!MayOpen(r.Cfg, m)) { r.Error(403, "this file is of a chat outside the allowed workspace folders"); return; }
        var data = ReadPlain(m);
        if (data == null) { r.Error(404, "no such file"); return; }
        var mime = m.Str("mime");
        var inline = r.Q1("inline") == "1" && InlineType(mime);
        var name = m.Str("name");
        var ascii = Regex.Replace(name, @"[^\x20-\x7E]|[""\\;]", "_");
        var disp = $"{(inline ? "inline" : "attachment")}; filename=\"{ascii}\"; filename*=UTF-8''{Uri.EscapeDataString(name)}";
        var headers = new List<(string, string)> { ("Content-Disposition", disp), ("Cache-Control", "private, no-store") };
        if (!inline) headers.Add(("Content-Security-Policy", "sandbox; default-src 'none'"));
        r.Reply(200, data, inline ? mime : "application/octet-stream", headers.ToArray());
    }

    /// <summary>GET /api/files?sid=… (CON-387).</summary>
    public static void ServeList(Request r)
    {
        var s = Sessions.Find(r.Cfg, r.Q1("sid"));
        if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
        r.Reply(200, new JsonObject { ["files"] = List(s.Str("id")) });
    }
}
