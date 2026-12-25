using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The audit log: append-only, one sealed JSON line per event ({"t", "event", ...}), never a token. Each line
/// is base64(AES-GCM) with the per-PC key, appended with O_APPEND, so lines from the CLI and the server never mix.</summary>
static partial class Audit
{
    static readonly byte[] Magic = "DLA1"u8.ToArray();
    static readonly object Gate = new();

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
        var now = DateTimeOffset.Now;
        var o = new JsonObject
        {
            ["t"] = now.ToString("yyyy-MM-dd'T'HH:mm:ss") + (now.Offset < TimeSpan.Zero ? "-" : "+") + now.Offset.ToString("hhmm"),
            ["event"] = ev,
        };
        foreach (var (k, v) in fields)
            if (v != null) o[k] = SecretWords().IsMatch(k) ? "…" : Scrub(v);
        try { Append(o); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { System.Console.Error.WriteLine($"audit: {e.Message}"); }
    }

    static unsafe void Append(JsonObject o)
    {
        var line = Encoding.ASCII.GetBytes(Convert.ToBase64String(Seal.Lock(Store.AuditKey(), Encoding.UTF8.GetBytes(J.Dump(o)), Magic)) + "\n");
        Paths.Dir(Paths.Home);
        lock (Gate)
        {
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
    }

    /// <summary>The last n events, oldest first (read from the file's end only).</summary>
    public static List<JsonObject> Tail(int n)
    {
        var res = new List<JsonObject>();
        if (!File.Exists(Paths.AuditLog)) return res;
        using var f = new FileStream(Paths.AuditLog, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        var take = (int)Math.Min(f.Length, Math.Max(64, n) * 4096L);
        f.Seek(-take, SeekOrigin.End);
        var buf = new byte[take];
        f.ReadExactly(buf);
        var lines = Encoding.ASCII.GetString(buf).Split('\n');
        var key = Store.AuditKey();
        foreach (var l in lines.Skip(take < f.Length ? 1 : 0).Where(l => l.Length > 0).TakeLast(n))
        {
            try
            {
                var plain = Seal.Open(key, Convert.FromBase64String(l), Magic);
                if (plain != null && J.Obj(Encoding.UTF8.GetString(plain)) is { } o) res.Add(o);
            }
            catch (FormatException) { }
        }
        return res;
    }
}
