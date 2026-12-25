using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The audit log: one sealed JSON line per event ({"t", "event", ...}), never a token. Each line
/// is base64(AES-GCM) with the per-PC key, appended with O_APPEND, so lines from the CLI and the server never mix.</summary>
static partial class Audit
{
    static readonly byte[] Magic = "DLA1"u8.ToArray();
    // CON-484: a separate file stays in place when the log is replaced. The OS releases it on process exit.
    static FileStream WriterLock()
    {
        var path = Path.Combine(Paths.Dir(Paths.Locks), "audit.lock");
        var options = new FileStreamOptions { Mode = FileMode.OpenOrCreate, Access = FileAccess.ReadWrite, Share = FileShare.None };
        if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        var wait = new SpinWait();
        while (true)
        {
            try { return new FileStream(path, options); }
            catch (IOException e) when ((e.HResult & 0xffff) is 11 or 35 or 32) // EAGAIN (Linux, macOS), sharing violation
            {
                wait.SpinOnce();
            }
        }
    }

    [GeneratedRegex("token|secret|password|cookie|authorization", RegexOptions.IgnoreCase)]
    private static partial Regex SecretWords();

    [GeneratedRegex(@"sk-ant-[A-Za-z0-9_\-]+")]
    private static partial Regex TokenLike();

    /// <summary>A copy without secrets: token-like strings cut, values under secret-sounding keys hidden, sizes capped.</summary>
    public static JsonNode? Scrub(JsonNode? v) => v switch
    {
        JsonObject o => new JsonObject(o.Select(kv => KeyValuePair.Create(kv.Key,
            SecretWords().IsMatch(kv.Key) ? (JsonNode?)"…" : Scrub(kv.Value)))),
        JsonArray a => new JsonArray(a.Take(50).Select(Scrub).ToArray()),
        JsonValue x when x.TryGetValue(out string? s) => Cut(TokenLike().Replace(s ?? "", "sk-ant-…"), 2000),
        _ => v?.DeepClone(),
    };

    static string Cut(string s, int n) => s.Length > n ? s[..n] : s;

    public static string ScrubText(string s) => TokenLike().Replace(s, "sk-ant-…");

    /// <summary>One line: Write("login", ("user", "owner"), ...). Null values are left out.</summary>
    public static void Write(string ev, params (string Key, JsonNode? Value)[] fields)
    {
        try { Append(Line(ev, fields)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { System.Console.Error.WriteLine($"audit: {e.Message}"); }
    }

    static byte[] Line(string ev, params (string Key, JsonNode? Value)[] fields)
    {
        var now = DateTimeOffset.Now;
        var o = new JsonObject
        {
            ["t"] = now.ToString("yyyy-MM-dd'T'HH:mm:ss") + (now.Offset < TimeSpan.Zero ? "-" : "+") + now.Offset.ToString("hhmm"),
            ["event"] = ev,
        };
        foreach (var (k, v) in fields)
            if (v != null) o[k] = SecretWords().IsMatch(k) ? "…" : Scrub(v);
        return Encoding.ASCII.GetBytes(Convert.ToBase64String(Seal.Lock(Store.AuditKey(), Encoding.UTF8.GetBytes(J.Dump(o)), Magic)) + "\n");
    }

    public static void Clear(string user)
    {
        var marker = Line("audit_cleared", ("user", user));
        using var held = WriterLock();
        Paths.WriteAtomic(Paths.AuditLog, marker);
    }

    static unsafe void Append(byte[] line)
    {
        using var held = WriterLock();
        if (OperatingSystem.IsWindows())
        {
            using var f = new FileStream(Paths.AuditLog, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
            f.Write(line);
            return;
        }
        var fd = Libc.Open(Paths.AuditLog, Libc.O_WRONLY | Libc.O_CREAT | Libc.O_APPEND | Libc.O_CLOEXEC, 0x180);
        if (fd < 0) throw new IOException($"cannot open {Paths.AuditLog}");
        try { fixed (byte* p = line) Libc.Write(fd, p, line.Length); }
        finally { _ = Libc.Close(fd); }
    }

    // CON-483: scan backwards by blocks to the boundary before the last n lines.
    static long Start(FileStream file, long end, int n)
    {
        var block = new byte[4096];
        var pos = Math.Max(0, end - 1); // skip the final newline
        while (pos > 0)
        {
            int count = (int)Math.Min(pos, block.Length);
            pos -= count;
            file.Position = pos;
            file.ReadExactly(block, 0, count);
            for (var i = count - 1; i >= 0; i--)
                if (block[i] == '\n' && --n == 0) return pos + i + 1;
        }
        return 0;
    }

    // Read a snapshot through its last complete newline. A concurrent rename keeps this handle valid.
    static FileStream Open() => new(Paths.AuditLog, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

    static List<JsonObject> Read(FileStream file, long start, long end, int n, List<long> offsets)
    {
        var entries = new List<JsonObject>();
        if (start >= end) return entries;
        var key = Store.AuditKey();
        file.Position = start;
        using var reader = new StreamReader(file, Encoding.ASCII, false, leaveOpen: true);
        while (start < end && entries.Count < n && reader.ReadLine() is { } line)
        {
            start += line.Length + 1; // sealed lines are ASCII followed by one LF
            if (start > end) break;
            try
            {
                var plain = Seal.Open(key, Convert.FromBase64String(line), Magic);
                if (plain == null || J.Obj(Encoding.UTF8.GetString(plain)) is not { } entry) continue;
                entries.Add(entry);
                offsets.Add(start);
            }
            catch (FormatException) { }
        }
        return entries;
    }

    /// <summary>The last n events, oldest first, for the CLI and export.</summary>
    public static List<JsonObject> Tail(int n)
    {
        if (n <= 0 || !File.Exists(Paths.AuditLog)) return [];
        using var file = Open();
        var end = file.Length;
        return Read(file, Start(file, end, n), end, n, []);
    }

    public static JsonObject Page(int n, string before, string after)
    {
        if (!File.Exists(Paths.AuditLog)) return new JsonObject { ["entries"] = new JsonArray(), ["reset"] = true };
        using var file = Open();
        var end = file.Length;
        // The first sealed line has a fresh nonce after a clear, even if the file grows back to the same size.
        Span<byte> prefix = stackalloc byte[(int)Math.Min(32, end)];
        file.ReadExactly(prefix);
        var generation = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(prefix)) + ".";
        var cursor = after.Length > 0 ? after : before;
        var offset = end;
        var reset = cursor.Length > 0 && (!cursor.StartsWith(generation, StringComparison.Ordinal)
            || !long.TryParse(cursor.AsSpan(generation.Length), out offset) || offset < 0 || offset > end);
        var forward = !reset && after.Length > 0;
        if (!reset && !forward) end = offset;
        var start = forward ? offset : Start(file, end, n);
        var offsets = new List<long>();
        var entries = Read(file, start, end, n, offsets);
        var next = offsets.Count > 0 ? offsets[^1] : start;
        return new JsonObject
        {
            ["entries"] = new JsonArray(entries.ToArray<JsonNode?>()),
            ["before"] = start > 0 ? generation + start : null,
            ["after"] = generation + next,
            ["positions"] = J.Arr(offsets.Select(x => generation + x).ToArray()),
            ["more"] = forward && entries.Count == n && next < end,
            ["reset"] = reset,
        };
    }
}
