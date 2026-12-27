using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-03: the console's one folder: Linux ~/.config/dalan/console (XDG_CONFIG_HOME), macOS ~/Library/Application
/// Support/dalan/console, Windows %APPDATA%\dalan\console; DALAN_CONSOLE_HOME moves it.</summary>
static partial class Paths
{
    public static string Home => Environment.GetEnvironmentVariable("DALAN_CONSOLE_HOME") is { Length: > 0 } env
        ? Path.GetFullPath(env) : Path.Combine(ConfigRoot, "dalan", "console");

    static string ConfigRoot =>
        OperatingSystem.IsWindows() ? Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)
        : OperatingSystem.IsMacOS() ? Path.Combine(User, "Library", "Application Support")
        : Environment.GetEnvironmentVariable("XDG_CONFIG_HOME") is { Length: > 0 } x ? x : Path.Combine(User, ".config");

    public static string User => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    /// <summary>CON-181: the folder of general chats (the Chat tab), tied to no project and outside the console folder (whose
    /// keys Claude may not read): Linux ~/.local/share/dalan/console-chats (XDG_DATA_HOME), macOS ~/Library/Application
    /// Support/dalan/console-chats, Windows %LOCALAPPDATA%\dalan\console-chats; DALAN_CONSOLE_CHATS moves it.</summary>
    public static string Chats => Environment.GetEnvironmentVariable("DALAN_CONSOLE_CHATS") is { Length: > 0 } env ? Path.GetFullPath(env)
        : Path.Combine(OperatingSystem.IsWindows() ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            : OperatingSystem.IsMacOS() ? Path.Combine(User, "Library", "Application Support")
            : Environment.GetEnvironmentVariable("XDG_DATA_HOME") is { Length: > 0 } x ? x : Path.Combine(User, ".local", "share"), "dalan", "console-chats");
    public static string Data => Path.Combine(Home, "store");
    public static string Key => Path.Combine(Home, "key");
    public static string AuditLog => Path.Combine(Home, "audit.sealed");
    public static string Runtime => Path.Combine(Home, "runtime");
    public static string Locks => Path.Combine(Home, "locks");

    /// <summary>Files from the page (📎, paste, drop), which Claude may read: outside the console folder, which it may not.</summary>
    public static string Uploads => Environment.GetEnvironmentVariable("DALAN_CONSOLE_UPLOADS") is { Length: > 0 } u ? Path.GetFullPath(u)
        : OperatingSystem.IsLinux() ? Path.Combine(Environment.GetEnvironmentVariable("XDG_CACHE_HOME") is { Length: > 0 } c ? c : Path.Combine(User, ".cache"), "dalan", "console-uploads")
        : Path.Combine(Path.GetTempPath(), "dalan-console-uploads");

    /// <summary>CON-381: editable working copies of the owner's uploads. Outside the console folder, so an agent may read it;
    /// Linux ~/.local/share/dalan/console-files like <see cref="Chats"/>; DALAN_CONSOLE_FILES moves it.</summary>
    public static string Files => Environment.GetEnvironmentVariable("DALAN_CONSOLE_FILES") is { Length: > 0 } env ? Path.GetFullPath(env)
        : Path.Combine(Path.GetDirectoryName(Chats)!, "console-files");

    /// <summary>CON-508, CON-511: a new empty folder for each request of the AI Gateway, of no project; DALAN_CONSOLE_API moves it.</summary>
    public static string ApiChats => Environment.GetEnvironmentVariable("DALAN_CONSOLE_API") is { Length: > 0 } env ? Path.GetFullPath(env)
        : Path.Combine(Path.GetDirectoryName(Chats)!, "console-api");

    /// <summary>CON-501, CON-518: the AI Gateway's token, and its folder (requests, the engines' own files).</summary>
    public static string GatewayToken => Path.Combine(Home, "gateway.token");
    public static string Gateway => Path.Combine(Home, "gateway");

    /// <summary>The PC's own Claude Code folder (the "pc" account), and its transcripts (shared by every account).</summary>
    public static string Claude => Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR") is { Length: > 0 } c ? c : Path.Combine(User, ".claude");
    public static string Projects => Environment.GetEnvironmentVariable("CLAUDE_PROJECTS") is { Length: > 0 } p ? p : Path.Combine(Claude, "projects");

    /// <summary>A folder only this user can open (0700).</summary>
    public static string Dir(string path)
    {
        if (OperatingSystem.IsWindows()) Directory.CreateDirectory(path);
        else
        {
            Directory.CreateDirectory(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
        return path;
    }

    /// <summary>Write a file only this user can read (0600), atomically: a temp file, flushed, then renamed over.</summary>
    public static void WriteAtomic(string path, ReadOnlySpan<byte> data)
    {
        Dir(Path.GetDirectoryName(path)!);
        var tmp = $"{path}.{Environment.ProcessId}.tmp";  // the CLI and the server may write at once
        var opts = new FileStreamOptions { Mode = FileMode.Create, Access = FileAccess.Write, Share = FileShare.None };
        if (!OperatingSystem.IsWindows()) opts.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        try
        {
            using (var f = new FileStream(tmp, opts))
            {
                f.Write(data);
                f.Flush(true);
            }
            File.Move(tmp, path, true);
        }
        finally
        {
            if (File.Exists(tmp)) File.Delete(tmp);
        }
    }

    /// <summary>The folders of <see cref="Home"/> with entries of <see cref="MadeRe"/>.</summary>
    static readonly string[] MadeIn = ["", "runtime", "locks", "files", "network", "gateway/requests", "gateway/run", "before-outside"];

    /// <summary>CON-05, CON-06: what the console itself puts in <see cref="Home"/>, by its path there, and the temporary file of each
    /// (<see cref="WriteAtomic"/>). Not here: the Codex accounts, whose names the store has. `before-outside` is the copy that `dalan`
    /// made of the store and its key (docs/CONSOLE-CONTRACT.md).</summary>
    [GeneratedRegex(@"\A(?:(?:store|key|audit\.sealed|gateway\.token|runtime/(?:settings-[0-9a-f]{12}\.json|dalan-ssh-[0-9a-f]{32}(?:\.pem)?)"
        + @"|files/[0-9a-f]{16}\.json|network/(?:[0-9a-f]{32}-)?(?:sing-box|xray)(?:\.exe)?|gateway/requests/req_[0-9a-f]{32})(?:\.(?<writer>[1-9][0-9]*)\.tmp)?"
        + @"|before-outside/(?:store|key|audit\.sealed)|network\.log(?:\.[0-9]+)?|locks/(?:[0-9a-f-]{36}|audit|console)\.lock"
        + @"|(?<folder>(?:files|gateway/run)/[0-9a-f]{16}))\z")]
    private static partial Regex MadeRe();

    /// <summary>Check every component below the console's folder, including the parent of gateway/requests.</summary>
    public static bool PlainFolder(string root, string sub)
    {
        var dir = new DirectoryInfo(root);
        if (!dir.Exists || dir.LinkTarget != null) return false;
        foreach (var part in sub.Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            dir = new DirectoryInfo(Path.Combine(dir.FullName, part));
            if (!dir.Exists || dir.LinkTarget != null) return false;
        }
        return true;
    }

    /// <summary>The console's own files and folders in <see cref="Home"/>. A folder named key is never a key file.</summary>
    public static List<(string Path, string Writer)> Made() =>
    [
        .. from sub in MadeIn
           where PlainFolder(Home, sub)
           from e in new DirectoryInfo(Path.Combine(Home, sub)).EnumerateFileSystemInfos()
           let m = MadeRe().Match(sub.Length == 0 ? e.Name : sub + "/" + e.Name)
           where m.Success && (e is DirectoryInfo) == m.Groups["folder"].Success && e.LinkTarget == null
           select (e.FullName, m.Groups["writer"].Value),
    ];

    /// <summary>CON-05: the temporary files of a write that a power cut or a kill stopped, once the port is ours (CON-469). A file
    /// whose writer's process id still runs stays: the CLI may be writing it now.</summary>
    public static void DropTemporary()
    {
        try
        {
            foreach (var (path, writer) in Made())
                if (writer.Length > 0 && !Runs(writer)) File.Delete(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { System.Console.Error.WriteLine($"cannot remove a temporary file: {e.Message}"); }
    }

    static bool Runs(string pid)
    {
        if (!int.TryParse(pid, out var id)) return true;  // not a process id we wrote
        try
        {
            using var p = Process.GetProcessById(id);
            return true;
        }
        catch (ArgumentException) { return false; }
        catch (System.ComponentModel.Win32Exception) { return true; }  // cannot tell: keep it
    }
}

/// <summary>Who holds the data key. The key never lives in the binary: a random key per PC, kept by the OS.</summary>
interface IKeyStore
{
    /// <summary>The key, or null when none was made yet.</summary>
    byte[]? Load();
    void Save(byte[] key);
}

/// <summary>Linux and macOS: a 0600 key file in the console folder (Windows: <see cref="DpapiKey"/>). A copy of the
/// data file without this key opens nowhere.</summary>
sealed class KeyFile : IKeyStore
{
    public byte[]? Load()
    {
        if (!File.Exists(Paths.Key)) return null;
        var k = File.ReadAllBytes(Paths.Key);
        if (k.Length != 32) throw new InvalidDataException($"{Paths.Key} is not a 32-byte key");
        return k;
    }

    public void Save(byte[] key) => Paths.WriteAtomic(Paths.Key, key);

    public static IKeyStore ForThisOs() => OperatingSystem.IsWindows() ? new DpapiKey() : new KeyFile();
}

/// <summary>Seals bytes with AES-GCM (built into .NET): magic + nonce(12) + tag(16) + ciphertext, the magic as
/// associated data so a log line cannot pass for the data file.</summary>
static class Seal
{
    public static byte[] Lock(byte[] key, ReadOnlySpan<byte> plain, ReadOnlySpan<byte> magic)
    {
        var outp = new byte[magic.Length + 28 + plain.Length];
        magic.CopyTo(outp);
        var nonce = outp.AsSpan(magic.Length, 12);
        RandomNumberGenerator.Fill(nonce);
        using var gcm = new AesGcm(key, 16);
        gcm.Encrypt(nonce, plain, outp.AsSpan(magic.Length + 28), outp.AsSpan(magic.Length + 12, 16), magic);
        return outp;
    }

    /// <summary>The plain bytes, or null when the magic, the key or the bytes are wrong.</summary>
    public static byte[]? Open(byte[] key, ReadOnlySpan<byte> sealedBytes, ReadOnlySpan<byte> magic)
    {
        if (sealedBytes.Length < magic.Length + 28 || !sealedBytes[..magic.Length].SequenceEqual(magic)) return null;
        var plain = new byte[sealedBytes.Length - magic.Length - 28];
        try
        {
            using var gcm = new AesGcm(key, 16);
            gcm.Decrypt(sealedBytes.Slice(magic.Length, 12), sealedBytes[(magic.Length + 28)..],
                sealedBytes.Slice(magic.Length + 12, 16), plain, magic);
            return plain;
        }
        catch (AuthenticationTagMismatchException) { return null; }
    }
}

/// <summary>The console's whole state in one sealed JSON document (<c>data</c>), schema version "v". Readers get an
/// immutable snapshot; writers copy, change and save it atomically (copy on write), so a reader never sees a half
/// change. A change made by the CLI while the server runs is seen on the next read (size and time are checked).</summary>
static class Store
{
    public const int Version = 1;
    static readonly byte[] Magic = "DLC1"u8.ToArray();
    static readonly object Gate = new();
    static JsonObject? doc;
    static (DateTime, long) stamp;
    static byte[]? key;
    static readonly IKeyStore Keys = KeyFile.ForThisOs();

    static byte[] Key()
    {
        if (key != null) return key;
        var k = Keys.Load();
        if (k == null)
        {
            if (File.Exists(Paths.Data)) throw new InvalidDataException($"{Paths.Data} exists but its key is gone: it cannot be opened");
            k = RandomNumberGenerator.GetBytes(32);
            Keys.Save(k);
        }
        return key = k;
    }

    static (DateTime, long) Stamp()
    {
        var f = new FileInfo(Paths.Data);
        return f.Exists ? (f.LastWriteTimeUtc, f.Length) : (default, -1);
    }

    /// <summary>The current document. Never change it: use <see cref="Update"/>.</summary>
    public static JsonObject Doc
    {
        get
        {
            lock (Gate)
            {
                if (doc == null || Stamp() != stamp) Load();
                return doc!;
            }
        }
    }

    static void Load()
    {
        stamp = Stamp();
        if (stamp.Item2 < 0) { doc = Migrate(new JsonObject()); return; }
        var plain = Seal.Open(Key(), File.ReadAllBytes(Paths.Data), Magic)
                    ?? throw new InvalidDataException($"{Paths.Data} cannot be opened with this PC's key");
        doc = Migrate(J.Obj(Encoding.UTF8.GetString(plain)) ?? throw new InvalidDataException($"{Paths.Data} is not JSON"));
    }

    /// <summary>An older document brought to <see cref="Version"/>; a newer one is refused, never overwritten.</summary>
    static JsonObject Migrate(JsonObject d)
    {
        var v = d.Long("v", Version);
        if (v > Version) throw new InvalidDataException($"{Paths.Data} is schema v{v}; this binary knows v{Version}: update it");
        d["v"] = Version;
        foreach (var k in new[] { "config", "secrets", "accounts", "titles", "session_projects", "session_accounts", "session_engines", "codex_threads", "codex_accounts", "session_codex_accounts", "pr_watch", "session_parents", "session_origins", "session_models", "session_efforts", "threads", "session_sources", "project_mains", "resume", "session_clears", "session_reactions", "model_names", "codex_resets", "session_api" })
            if (d[k] is not JsonObject) d[k] = new JsonObject();
        if (d["archived"] is not JsonArray) d["archived"] = new JsonArray();
        if (d["main_moves"] is not JsonArray) d["main_moves"] = new JsonArray();  // CON-420
        if (d["pinned"] is not JsonArray) d["pinned"] = new JsonArray();  // CON-156
        if (d["memory"] is not JsonArray) d["memory"] = new JsonArray();  // CON-33
        // CON-142: no default model or effort is kept any more: the old ones are dropped (saved with the next change)
        var config = (JsonObject)d["config"]!;
        foreach (var k in Cfg.Gone) config.Remove(k);
        if (config.Str("main_model_claude") is { Length: > 0 } mm && !mm.StartsWith(Accounts.Local, StringComparison.Ordinal)) config.Remove("main_model_claude");
        foreach (var p in config["projects"] as JsonArray ?? []) if (p is JsonObject po) { po.Remove("main_model"); po.Remove("thread_model"); }
        return d;
    }

    /// <summary>Change the document and save it, atomically; returns what change returns.</summary>
    public static T Update<T>(Func<JsonObject, T> change)
    {
        lock (Gate)
        {
            _ = Doc;
            var next = (JsonObject)doc!.DeepClone();
            var r = change(next);
            Paths.Dir(Paths.Home);
            Paths.WriteAtomic(Paths.Data, Seal.Lock(Key(), Encoding.UTF8.GetBytes(J.Dump(next)), Magic));
            doc = next;
            stamp = Stamp();
            return r;
        }
    }

    /// <summary>CON-35: forget what was read (the document and the key); the next read loads them again from disk.</summary>
    public static void Reset()
    {
        lock (Gate) (doc, key, stamp) = (null, null, default);
    }

    public static void Update(Action<JsonObject> change) => Update(d => { change(d); return 0; });

    /// <summary>A random secret kept in the document ("gateway", "cookie"); made on first use unless create is false.</summary>
    public static string Secret(string name, bool create = true)
    {
        var s = Doc.O("secrets").Str(name);
        if (s.Length > 0 || !create) return s;
        return Update(d =>
        {
            var have = d.O("secrets").Str(name);
            if (have.Length > 0) return have;
            var v = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
            ((JsonObject)d["secrets"]!)[name] = v;
            return v;
        });
    }

    /// <summary>The key for the audit log's lines (the same per-PC key).</summary>
    public static byte[] AuditKey() { lock (Gate) return Key(); }
}
