using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-73: the tokens of every Claude and Codex session on this PC, by engine, model and time, read from their
/// own transcripts (nothing new is stored). A file is read once, then only what was added to it.</summary>
static class TokenHistory
{
    public const int MaxDays = 90;
    public static readonly int[] Ranges = [1, 7, 30, 90];
    const int Slot = 900;  // seconds: a quarter hour, so a day of any time zone (Iran is +3:30) is made of whole slots
    const int Chunk = 8 << 20;
    static readonly byte[] ClaudeMark = "\"usage\""u8.ToArray(), TokenMark = "token_count"u8.ToArray(), TurnMark = "turn_context"u8.ToArray(), MetaMark = "session_meta"u8.ToArray();

    /// <summary>One transcript: how far it was read and its tokens by (slot, model): input, cache read, cache write, output.</summary>
    sealed class Seen(string engine, string? session)
    {
        public readonly string Engine = engine;
        public readonly string? Session = session;  // null: its tokens count, it is not a session of its own
        public long Done;
        public string Model = "";               // Codex: the model of the last turn
        public long[] Total = new long[5];      // Codex: the last total (input, cached, cache write, output, all)
        public readonly HashSet<string> Ids = []; // Claude: answers already counted (one answer is written on many lines)
        public string Entry = "", Thread = "", Origin = "";  // CON-131: Claude's entrypoint; Codex's thread and originator

        /// <summary>CON-128: the app this transcript belongs to, asked each time (a source seen running comes later).</summary>
        public string Source => Engine == "codex" ? Sources.OfCodex(Thread, Origin)
            : Session is { } sid ? Sources.Of(sid["claude:".Length..], Entry) : "other";
        public readonly Dictionary<(long, string), long[]> Slots = new();
    }

    static readonly object Gate = new();
    static readonly Dictionary<string, Seen> Files = new();

    /// <summary>(path, engine, session id or null) of every transcript written in the last 90 days.</summary>
    static IEnumerable<(string, string, string?)> Transcripts()
    {
        var since = DateTime.UtcNow.AddDays(-MaxDays - 1);
        var all = new List<(string, string, string?)>();
        var projects = Paths.Projects;
        if (Directory.Exists(projects))
            foreach (var d in Directory.EnumerateDirectories(projects))
            {
                foreach (var f in Directory.EnumerateFiles(d, "*.jsonl"))
                {
                    var id = Path.GetFileNameWithoutExtension(f);
                    all.Add((f, "claude", Sessions.Sid().IsMatch(id) ? "claude:" + id : null));
                }
                foreach (var s in Directory.EnumerateDirectories(d))
                    if (Directory.Exists(Path.Combine(s, "subagents")))
                        foreach (var f in Directory.EnumerateFiles(Path.Combine(s, "subagents"), "*.jsonl"))
                            all.Add((f, "claude", "claude:" + Path.GetFileName(s)));
            }
        foreach (var sub in new[] { "sessions", "archived_sessions" })
        {
            var d = Path.Combine(CodexAccounts.PcHome, sub);
            if (Directory.Exists(d))
                foreach (var f in Directory.EnumerateFiles(d, "*.jsonl", SearchOption.AllDirectories))
                    all.Add((f, "codex", "codex:" + Path.GetFileNameWithoutExtension(f)));
        }
        return all.Where(x => { try { return File.GetLastWriteTimeUtc(x.Item1) >= since; } catch (IOException) { return false; } });
    }

    static void Refresh()
    {
        var found = new HashSet<string>();
        foreach (var (path, engine, session) in Transcripts())
        {
            found.Add(path);
            try { Read(path, engine, session); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        foreach (var gone in Files.Keys.Where(k => !found.Contains(k)).ToList()) Files.Remove(gone);
    }

    /// <summary>Read what was added to a transcript since last time, whole lines only.</summary>
    static void Read(string path, string engine, string? session)
    {
        var size = new FileInfo(path).Length;
        if (!Files.TryGetValue(path, out var s) || size < s.Done) Files[path] = s = new Seen(engine, session);
        if (size <= s.Done) return;
        using var f = File.OpenRead(path);
        var buf = new byte[Chunk];
        while (s.Done < size)
        {
            f.Seek(s.Done, SeekOrigin.Begin);
            var n = f.ReadAtLeast(buf, (int)Math.Min(buf.Length, size - s.Done), false);
            if (n <= 0) return;
            var cut = Array.LastIndexOf(buf, (byte)'\n', n - 1) + 1;
            if (cut == 0)
            {
                if (n < buf.Length) return;  // a line still being written: read it next time
                cut = n;                     // one line longer than a chunk: no usage line is so long, skip it
            }
            var span = buf.AsSpan(0, cut);
            while (span.Length > 0)
            {
                var end = span.IndexOf((byte)'\n');
                var line = end < 0 ? span : span[..end];
                span = end < 0 ? Span<byte>.Empty : span[(end + 1)..];
                if (engine == "claude" ? line.IndexOf(ClaudeMark) >= 0 : line.IndexOf(TokenMark) >= 0 || line.IndexOf(TurnMark) >= 0 || line.IndexOf(MetaMark) >= 0)
                    if (J.Obj(Encoding.UTF8.GetString(line)) is { } o)
                    {
                        if (engine == "claude") Claude(s, o); else Codex(s, o);
                    }
            }
            s.Done += cut;
        }
    }

    static void Claude(Seen s, JsonObject o)
    {
        if (o.Str("type") != "assistant") return;
        if (s.Entry.Length == 0) s.Entry = o.Str("entrypoint");
        var m = o.O("message");
        var model = m.Str("model");
        if (model.Length == 0 || model.StartsWith('<') || m["usage"] is not JsonObject u) return;  // "<synthetic>": no model ran
        var id = m.Str("id") is { Length: > 0 } x ? x : o.Str("requestId");
        if (id.Length > 0 && !s.Ids.Add(id)) return;
        Add(s, o.Str("timestamp"), model, u.Long("input_tokens"), u.Long("cache_read_input_tokens"), u.Long("cache_creation_input_tokens"), u.Long("output_tokens"));
    }

    /// <summary>Codex writes its running total after each call (sometimes twice): what it grew by is what was used.
    /// Its input includes the cached part.</summary>
    static void Codex(Seen s, JsonObject o)
    {
        var p = o.O("payload");
        if (o.Str("type") == "session_meta") { s.Thread = p.Str("id"); s.Origin = p.Str("originator"); return; }
        if (o.Str("type") == "turn_context") { if (p.Str("model") is { Length: > 0 } m) s.Model = m; return; }
        if (p.Str("type") != "token_count" || p.O("info")["total_token_usage"] is not JsonObject t) return;
        long[] now = [t.Long("input_tokens"), t.Long("cached_input_tokens"), t.Long("cache_write_input_tokens"), t.Long("output_tokens"), t.Long("total_tokens")];
        var last = s.Total;
        s.Total = now;
        if (now[4] <= last[4]) return;  // the same total again, or a new count from zero
        var d = now.Select((v, i) => Math.Max(0, v - last[i])).ToArray();
        Add(s, o.Str("timestamp"), s.Model.Length > 0 ? s.Model : "codex", Math.Max(0, d[0] - d[1]), d[1], d[2], d[3]);
    }

    static void Add(Seen s, string stamp, string model, long input, long read, long write, long output)
    {
        if (!DateTimeOffset.TryParse(stamp, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at)) return;
        var key = (at.ToUnixTimeSeconds() / Slot * Slot, model);
        if (!s.Slots.TryGetValue(key, out var v)) s.Slots[key] = v = new long[4];
        v[0] += input; v[1] += read; v[2] += write; v[3] += output;
    }

    static readonly string[] Kinds = ["input", "cache_read", "cache_write", "output"];

    static JsonObject Sums(long[] v, JsonObject? o = null)
    {
        o ??= new JsonObject();
        for (var i = 0; i < 4; i++) o[Kinds[i]] = v[i];
        o["processed"] = v.Sum();
        return o;
    }

    static void Into(long[] to, long[] v) { for (var i = 0; i < 4; i++) to[i] += v[i]; }

    /// <summary>The page's numbers for the last `days` (1: by hour) and one engine or all.</summary>
    /// <summary>CON-168: every session's tokens of the last 90 days (all kinds), by its id ("claude:…", "codex:…").</summary>
    public static Dictionary<string, long> BySession()
    {
        var res = new Dictionary<string, long>();
        lock (Gate)
        {
            Refresh();
            foreach (var s in Files.Values.Where(x => x.Session != null))
                res[s.Session!] = res.GetValueOrDefault(s.Session!) + s.Slots.Values.Sum(v => v.Sum());
        }
        return res;
    }

    /// <summary>CON-168: a project's sessions with their tokens, its threads marked, the most used first.</summary>
    public static JsonObject OfProject(Cfg cfg, string project)
    {
        var tokens = BySession();
        var threads = Threads.BySid();
        var rows = new List<JsonObject>();
        foreach (var x in Sessions.All(cfg, 1000).OfType<JsonObject>().Where(x => x.Str("project") == project))
        {
            var id = x.Str("id");
            var n = tokens.GetValueOrDefault(id.Contains(':') ? id : "claude:" + id);
            rows.Add(new JsonObject { ["sid"] = id, ["title"] = threads.TryGetValue(id, out var th) ? th.Title : x.Str("title"),
                ["thread"] = threads.ContainsKey(id), ["tokens"] = n });
        }
        rows.Sort((a, b) => b.Long("tokens").CompareTo(a.Long("tokens")));
        return new JsonObject { ["project"] = project, ["days"] = MaxDays, ["total"] = rows.Sum(r => r.Long("tokens")),
            ["sessions"] = rows.Count(r => !r.Bool("thread")), ["threads"] = rows.Count(r => r.Bool("thread")),
            ["rows"] = new JsonArray(rows.Select(r => (JsonNode?)r).ToArray()) };
    }

    public static JsonObject Query(int days, string engine, string source = "all")
    {
        var now = DateTimeOffset.Now;
        long start, step;
        int count;
        if (days == 1)
        {
            var hour = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, 0, 0, now.Offset);
            (start, step, count) = (hour.AddHours(-23).ToUnixTimeSeconds(), 3600, 24);
        }
        else
        {
            var first = new DateTimeOffset(now.Date.AddDays(1 - days), TimeZoneInfo.Local.GetUtcOffset(now.Date.AddDays(1 - days)));
            (start, step, count) = (first.ToUnixTimeSeconds(), 0, days);
        }
        var firstDay = DateTimeOffset.FromUnixTimeSeconds(start).ToLocalTime().Date;
        var series = Enumerable.Range(0, count).Select(_ => new Dictionary<string, long>()).ToArray();
        var models = new Dictionary<(string, string), long[]>();
        var engines = new Dictionary<string, long[]>();
        var byDay = new SortedDictionary<string, Dictionary<string, long>>(StringComparer.Ordinal);
        var sessions = new Dictionary<string, HashSet<string>>();
        var sources = new Dictionary<string, long[]>();  // CON-131
        var sourceSessions = new Dictionary<string, HashSet<string>>();
        var total = new long[4];
        lock (Gate)
        {
            Refresh();
            foreach (var s in Files.Values.Where(x => engine == "all" || x.Engine == engine))
            {
                var src = s.Source;
                var picked = source == "all" || src == source;  // every source is listed; only the picked one is counted
                foreach (var ((slot, model), v) in s.Slots)
                {
                    var local = DateTimeOffset.FromUnixTimeSeconds(slot).ToLocalTime();
                    var i = step > 0 ? (slot - start) / step : (local.Date - firstDay).Days;
                    if (slot < start || i < 0 || i >= count || v.Sum() == 0) continue;
                    if (!sources.TryGetValue(src, out var sv)) sources[src] = sv = new long[4];
                    Into(sv, v);
                    if (!sourceSessions.TryGetValue(src, out var ss)) sourceSessions[src] = ss = [];
                    if (s.Session != null) ss.Add(s.Session);
                    if (!picked) continue;
                    var n = v.Sum();
                    series[i][s.Engine] = series[i].GetValueOrDefault(s.Engine) + n;
                    var key = local.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    if (!byDay.TryGetValue(key, out var day)) byDay[key] = day = new Dictionary<string, long>();
                    day[s.Engine] = day.GetValueOrDefault(s.Engine) + n;
                    if (!models.TryGetValue((s.Engine, model), out var m)) models[(s.Engine, model)] = m = new long[4];
                    Into(m, v);
                    if (!engines.TryGetValue(s.Engine, out var e)) engines[s.Engine] = e = new long[4];
                    Into(e, v);
                    Into(total, v);
                    if (s.Session != null) { if (!sessions.TryGetValue(s.Engine, out var set)) sessions[s.Engine] = set = []; set.Add(s.Session); }
                }
            }
        }
        var all = sessions.Values.Sum(x => x.Count);
        return new JsonObject
        {
            ["days"] = days, ["engine"] = engine, ["source"] = source, ["from"] = start,
            ["sources"] = new JsonArray(sources.OrderByDescending(x => x.Value.Sum())
                .Select(x => (JsonNode)Sums(x.Value, new JsonObject { ["source"] = x.Key, ["sessions"] = sourceSessions[x.Key].Count })).ToArray()),
            ["total"] = Sums(total, new JsonObject { ["sessions"] = all }),
            ["engines"] = new JsonArray(engines.OrderByDescending(x => x.Value.Sum())
                .Select(x => (JsonNode)Sums(x.Value, new JsonObject { ["engine"] = x.Key, ["sessions"] = sessions.GetValueOrDefault(x.Key)?.Count ?? 0 })).ToArray()),
            ["models"] = new JsonArray(models.OrderByDescending(x => x.Value.Sum())
                .Select(x => (JsonNode)Sums(x.Value, new JsonObject { ["model"] = x.Key.Item2, ["engine"] = x.Key.Item1 })).ToArray()),
            ["series"] = new JsonArray(series.Select((x, i) => (JsonNode)new JsonObject
            {
                ["at"] = step > 0 ? start + i * step : new DateTimeOffset(firstDay.AddDays(i), TimeZoneInfo.Local.GetUtcOffset(firstDay.AddDays(i))).ToUnixTimeSeconds(),
                ["claude"] = x.GetValueOrDefault("claude"), ["codex"] = x.GetValueOrDefault("codex"),
            }).ToArray()),
            ["by_day"] = new JsonArray(byDay.Reverse().Select(x => (JsonNode)new JsonObject
            {
                ["day"] = x.Key, ["claude"] = x.Value.GetValueOrDefault("claude"), ["codex"] = x.Value.GetValueOrDefault("codex"),
                ["processed"] = x.Value.Values.Sum(),
            }).ToArray()),
        };
    }
}
