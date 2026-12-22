using System.Text;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-363: the network report. One line per step with its time, in `network.log` of the console folder,
/// turned over at `network_log_kb` into at most `network_log_files` files. Never a link, UUID, key, password or full
/// host: only the kind, a masked host and the port. Every line passes <see cref="Clean"/>, so even a program's own words
/// lose what looks secret.</summary>
public static partial class NetworkLog
{
    static readonly object Gate = new();
    /// <summary>CON-365: the most of one line that holds a program's whole refusal.</summary>
    public const int WholeLine = 2000;
    /// <summary>Set when the console's network starts; until then (a CLI command, a test) nothing is written.</summary>
    public static bool On { get => on; set => on = value; }
    static volatile bool on;
    public static string File => Path.Combine(Paths.Home, "network.log");

    /// <summary>`example.org` → `ex***.org`, `203.0.113.7` → `203.0.*.*`, an IPv6 address → its first group.</summary>
    public static string Host(string host)
    {
        if (string.IsNullOrEmpty(host)) return "-";
        if (System.Net.IPAddress.TryParse(host.Trim('[', ']'), out var ip))
            return ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork
                ? string.Join('.', host.Split('.').Take(2)) + ".*.*" : host.Trim('[', ']').Split(':')[0] + ":*";
        var dot = host.LastIndexOf('.');
        var tld = dot > 0 ? host[dot..] : "";
        return host[..Math.Min(2, dot > 0 ? dot : host.Length)] + "***" + tld;
    }

    [GeneratedRegex(@"\b[a-z][a-z0-9+.-]{1,15}://\S+", RegexOptions.IgnoreCase)]
    private static partial Regex Links();
    [GeneratedRegex(@"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", RegexOptions.IgnoreCase)]
    private static partial Regex Uuids();
    [GeneratedRegex(@"[A-Za-z0-9+/_-]{24,}={0,2}")]
    private static partial Regex Tokens();
    [GeneratedRegex(@"\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}\b")]
    private static partial Regex V4();
    [GeneratedRegex(@"\[?\b[0-9a-f]{1,4}(:[0-9a-f]{0,4}){2,7}\b\]?", RegexOptions.IgnoreCase)]
    private static partial Regex V6();

    /// <summary>A line without secrets: the given hosts masked and secrets (an id, a key, a path) cut, then any link,
    /// UUID, long token or IP address; control characters gone and at most `max` characters.</summary>
    public static string Clean(string text, IEnumerable<string>? hosts = null, IEnumerable<string>? secrets = null, int max = 300)
    {
        var s = text ?? "";
        foreach (var secret in (secrets ?? []).Where(x => x.Length >= 3).OrderByDescending(x => x.Length))
            s = s.Replace(secret, "<…>", StringComparison.OrdinalIgnoreCase);
        foreach (var host in (hosts ?? []).Where(x => x.Length >= 3).OrderByDescending(x => x.Length))
            s = s.Replace(host, Host(host), StringComparison.OrdinalIgnoreCase);
        s = Links().Replace(s, m => m.Value[..m.Value.IndexOf(':')] + "://…");
        s = Uuids().Replace(s, "<id>");
        s = Tokens().Replace(s, "<…>");
        s = V4().Replace(s, m => $"{m.Groups[1].Value}.{m.Groups[2].Value}.*.*");
        s = V6().Replace(s, m => m.Value.Contains("::") || m.Value.Count(c => c == ':') >= 4 ? m.Value.TrimStart('[').Split(':')[0] + ":*" : m.Value);
        s = new string(s.Select(c => char.IsControl(c) ? ' ' : c).ToArray()).Trim();
        return s.Length > max ? s[..max] + "…" : s;
    }

    static (long Bytes, int Files) Limits()
    {
        try
        {
            var raw = Cfg.Load().Raw;
            return (Math.Clamp(raw.Long("network_log_kb", 512), 16, 10240) * 1024, (int)Math.Clamp(raw.Long("network_log_files", 3), 1, 20));
        }
        catch (Exception) { return (512 * 1024, 3); }
    }

    /// <summary>One line: `2026-12-20 14:30:01.123 +03:30 step text`. A failure to write never stops the network.</summary>
    public static void Write(string step, string text, IEnumerable<string>? hosts = null, IEnumerable<string>? secrets = null, int longest = 300)
    {
        if (!On) return;
        var (max, files) = Limits();
        Append(File, $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss.fff zzz} {step} {Clean(text, hosts, secrets, longest)}", max, files);
    }

    /// <summary>Appends a line; at `max` bytes the file turns over: x → x.1 → … → x.(files-1), the oldest goes.</summary>
    public static void Append(string path, string line, long max, int files)
    {
        try
        {
            lock (Gate)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                var info = new FileInfo(path);
                if (info.Exists && info.Length + line.Length + 1 > max)
                {
                    System.IO.File.Delete($"{path}.{Math.Max(1, files - 1)}");
                    for (var i = files - 2; i >= 1; i--)
                        if (System.IO.File.Exists($"{path}.{i}")) System.IO.File.Move($"{path}.{i}", $"{path}.{i + 1}", true);
                    if (files > 1) System.IO.File.Move(path, path + ".1", true);
                    else System.IO.File.Delete(path);
                }
                var options = new FileStreamOptions { Mode = FileMode.Append, Access = FileAccess.Write, Share = FileShare.ReadWrite };
                if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
                using var stream = new FileStream(path, options);
                stream.Write(Encoding.UTF8.GetBytes(line + "\n"));
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>CON-425: serialize with rotation and readers. Report filesystem failures to the caller.</summary>
    public static void Clear()
    {
        lock (Gate)
        {
            var path = File;
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            // A previous configuration may have retained more generations than the current one.
            foreach (var old in Directory.EnumerateFiles(Path.GetDirectoryName(path)!, "network.log.*"))
                if (int.TryParse(Path.GetExtension(old).TrimStart('.'), out var generation) && generation > 0)
                    System.IO.File.Delete(old);
            System.IO.File.Delete(path);
            var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
            if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
            using var stream = new FileStream(path, options);
            stream.Write(Encoding.UTF8.GetBytes($"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss.fff zzz} log cleared\n"));
        }
    }

    public static string[] Tail(int count) => Tail(File, count);

    /// <summary>The last `count` lines, oldest first, from the current file and the one before it.</summary>
    public static string[] Tail(string path, int count)
    {
        lock (Gate)
        {
            var lines = new List<string>();
            foreach (var file in new[] { path + ".1", path })
                try { if (System.IO.File.Exists(file)) lines.AddRange(System.IO.File.ReadAllLines(file)); }
                catch (IOException) { }
            return lines.Skip(Math.Max(0, lines.Count - count)).ToArray();
        }
    }
}
