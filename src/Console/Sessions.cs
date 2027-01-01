using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>Claude Code sessions on this PC: listed from the transcripts (~/.claude/projects/SLUG/ID.jsonl, shared by
/// every account), a session's history, and the lock that keeps one session driven from one place at a time.</summary>
static partial class Sessions
{
    [GeneratedRegex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")]
    public static partial Regex Sid();

    [GeneratedRegex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")]
    private static partial Regex SidIn();

    [GeneratedRegex("usage limit|rate.?limit|limit reached|hit your .*limit", RegexOptions.IgnoreCase)]
    public static partial Regex LimitText();

    [GeneratedRegex("\"(customTitle|aiTitle)\":\\s*\"((?:[^\"\\\\]|\\\\.)*)\"")]
    private static partial Regex NameRe();

    const int HeadBytes = 96 * 1024, TailBytes = 64 * 1024;
    public const int Recent = 120;  // seconds: a transcript written this recently counts as active
    static readonly object CacheGate = new();
    static readonly ConcurrentDictionary<string, (DateTime, long, JsonObject)> Cache = new();
    static readonly ConcurrentDictionary<string, (long, string, string)> NamesSeen = new();

    public static double Unix(DateTime utc) => (utc - DateTime.UnixEpoch).TotalSeconds;
    public static double Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0;

    public static string TextOf(JsonNode? content) => content switch
    {
        JsonValue v => v.Text(),
        JsonArray a => string.Join("\n", a.OfType<JsonObject>().Where(b => b.Str("type") == "text").Select(b => b.Str("text"))),
        _ => "",
    };

    /// <summary>CON-138: Claude Code's usage-limit or API error message (a synthetic answer): a notice, not content.</summary>
    public static bool IsNotice(JsonObject o) =>
        o.Str("type") == "assistant" && (o.Bool("isApiErrorMessage") || o.Str("error").Length > 0
            || o.O("message").Str("model") == "<synthetic>" && LimitText().IsMatch(TextOf(o.O("message")["content"])));

    // CON-573: older transcripts have only Claude's local clock and the time of the notice.
    [GeneratedRegex(@"\bresets\s+((?:1[0-2]|0?[1-9])(?::[0-5][0-9])?[ap]m)(?:\s*\(([^()]+)\))?\s*\.?$", RegexOptions.IgnoreCase)]
    private static partial Regex ResetClock();

    public static long? NoticeReset(string text, double at, string? until)
    {
        if (DateTimeOffset.TryParse(until, out var reset)) return reset.ToUnixTimeSeconds();
        var match = ResetClock().Match(text);
        if (!match.Success || at <= 0) return null;
        var zone = TimeZoneInfo.Local;
        if (match.Groups[2].Success && !TimeZoneInfo.TryFindSystemTimeZoneById(match.Groups[2].Value, out zone)) return null;
        var clock = match.Groups[1].Value;
        if (!DateTime.TryParseExact(clock, clock.Contains(':') ? "h:mmtt" : "htt", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)) return null;
        var hit = TimeZoneInfo.ConvertTime(DateTimeOffset.FromUnixTimeSeconds((long)at), zone).DateTime;
        var local = hit.Date + time.TimeOfDay;
        if (local < hit) local = local.AddDays(1);
        if (zone.IsInvalidTime(local) || zone.IsAmbiguousTime(local)) return null;
        return new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUnixTimeSeconds();
    }

    /// <summary>CON-138, CON-139: an old console report that quoted a thread's limit or error text: not content.</summary>
    static bool IsErrorReport(string text) => text.StartsWith(Threads.Tag + " The thread ", StringComparison.Ordinal) && text.Contains(" stopped with an error.", StringComparison.Ordinal);

    static IEnumerable<JsonObject> Lines(string raw)
    {
        foreach (var line in raw.Split('\n'))
            if (line.Length > 1 && J.Obj(line) is { } o) yield return o;
    }

    /// <summary>(custom title, ai title) Claude Code wrote in the transcript: the last custom title (a /rename) and the
    /// first ai title (CON-136: a title is set once); read once, then only what was added.</summary>
    static (long, string, string) Names(string path, long size)
    {
        var (done, custom, ai) = NamesSeen.GetValueOrDefault(path, (0L, "", ""));
        if (size < done) (done, custom, ai) = (0, "", "");
        if (size > done)
        {
            foreach (var (at, text, whole) in RawLines(path, done))
            {
                if (!whole) break;  // the rest is read next time
                done = at + text.Length + 1;
                if (text.Span.IndexOf("Title\":"u8) < 0) continue;
                foreach (Match m in NameRe().Matches(Encoding.UTF8.GetString(text.Span)))
                {
                    var v = J.Parse("\"" + m.Groups[2].Value + "\"").Text();
                    if (m.Groups[1].Value == "customTitle") custom = v; else if (ai.Length == 0) ai = v;
                }
            }
            NamesSeen[path] = (done, custom, ai);
        }
        return (done, custom, ai);
    }

    static double When(string stamp) =>
        stamp.Length >= 19 && DateTime.TryParseExact(stamp[..19], "yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture,
            DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var t) ? Unix(t) : 0;

    /// <summary>{id, cwd, title, named, first, last, created, last_activity, size} of a transcript, cached by time and size.
    /// quick (CON-602): at once from its head and tail; a name not read yet is missing, and nothing waits for the lock.</summary>
    static JsonObject Info(string path, bool quick = false)
    {
        var st = new FileInfo(path);
        if (Cache.TryGetValue(path, out var hit) && hit.Item1 == st.LastWriteTimeUtc && hit.Item2 == st.Length) return hit.Item3;
        if (quick) return ReadInfo(path, st, true);
        lock (CacheGate)
        {
            if (Cache.TryGetValue(path, out hit) && hit.Item1 == st.LastWriteTimeUtc && hit.Item2 == st.Length) return hit.Item3;
            var res = ReadInfo(path, st, false);
            Cache[path] = (st.LastWriteTimeUtc, st.Length, res);
            return res;
        }
    }

    static JsonObject ReadInfo(string path, FileInfo st, bool quick)
    {
        if (IsRollout(path)) return CodexInfo(path, st, quick);  // CON-296: a Codex session
        string cwd = "", first = "", title = "", lastPrompt = "", model = "", entry = "";
        double created = 0;
        string head, tail;
        using (var f = File.OpenRead(path))
        {
            var hb = new byte[Math.Min(HeadBytes, st.Length)];
            f.ReadAtLeast(hb, hb.Length, false);
            head = Encoding.UTF8.GetString(hb);
            f.Seek(Math.Max(0, st.Length - TailBytes), SeekOrigin.Begin);
            var tb = new byte[st.Length - f.Position];
            f.ReadAtLeast(tb, tb.Length, false);
            tail = Encoding.UTF8.GetString(tb);
        }
        foreach (var o in Lines(head))
        {
            if (cwd.Length == 0) cwd = o.Str("cwd");
            if (entry.Length == 0) entry = o.Str("entrypoint");  // CON-128
            if (created == 0) created = When(o.Str("timestamp"));
            if (first.Length == 0 && o.Str("type") == "user" && !o.Bool("isMeta") && !o.Bool("isSidechain"))
            {
                var t = TextOf(o.O("message")["content"]);
                if (t.Length > 0 && !t.StartsWith('<')) first = t;
            }
            if (cwd.Length > 0 && first.Length > 0 && created > 0 && entry.Length > 0) break;
        }
        foreach (var o in Lines(tail))
        {
            var type = o.Str("type");  // CON-136: a compact's "summary" line never names the session
            if (type == "last-prompt" && o.Str("lastPrompt").Length > 0) lastPrompt = o.Str("lastPrompt");
            if (cwd.Length == 0) cwd = o.Str("cwd");
            if (entry.Length == 0) entry = o.Str("entrypoint");
            if (type == "assistant" && o.O("message").Str("model") is { Length: > 0 } m && m != "<synthetic>") model = m;  // the last answer's model
        }
        var (_, custom, ai) = quick ? NamesSeen.GetValueOrDefault(path, (0L, "", "")) : Names(path, st.Length);
        title = custom.Length > 0 ? custom : ai;
        var id = Path.GetFileNameWithoutExtension(path);
        first = Files.HideWorkingPaths(first);
        lastPrompt = Files.HideWorkingPaths(lastPrompt);
        var shown = FirstOf(title, first, lastPrompt, id[..8]);
        return new JsonObject
        {
            ["id"] = id, ["cwd"] = cwd, ["title"] = Cut(shown, 120), ["named"] = title.Length > 0, ["first"] = Cut(first, 3000), ["custom"] = custom,
            ["last"] = Cut(lastPrompt, 200), ["created"] = created > 0 ? created : Unix(st.LastWriteTimeUtc), ["stamped"] = created > 0,
            ["last_activity"] = Unix(st.LastWriteTimeUtc), ["size"] = st.Length, ["model"] = model, ["entrypoint"] = entry,
        };
    }

    static string Cut(string s, int n) => s.Length > n ? s[..n] : s;

    /// <summary>The first non-empty text (Python's a or b or c).</summary>
    static string FirstOf(params string[] xs) => xs.FirstOrDefault(x => x.Length > 0) ?? "";

    static IEnumerable<string> Transcripts() =>
        Directory.Exists(Paths.Projects)
            ? Directory.EnumerateDirectories(Paths.Projects).SelectMany(d => Directory.EnumerateFiles(d, "*.jsonl"))
                .Where(p => Sid().IsMatch(Path.GetFileNameWithoutExtension(p)))
            : [];

    /// <summary>The `limit` sessions last used, newest created first (opening one never moves it). Up to `name` allowed
    /// sessions Claude Code did not name get a title asked for.</summary>
    public static JsonArray All(Cfg cfg, int limit = 200, int name = 5)
    {
        var found = new List<(DateTime, string)>();
        foreach (var p in Transcripts())
        {
            try { found.Add((File.GetLastWriteTimeUtc(p), p)); }
            catch (IOException) { }
        }
        foreach (var p in CodexChats())  // CON-296: and the Codex sessions
        {
            try { found.Add((File.GetLastWriteTimeUtc(p), p)); }
            catch (IOException) { }
        }
        var allowed = cfg.Allowed();  // CON-181: and the general chats
        var chats = new[] { Policy.Real(Paths.Chats) };
        var picked = Store.Doc.O("session_projects");
        var arch = Archived();
        var pins = Pinned();
        var act = Active(cfg);
        var now = Now;
        // CON-88: a chat open in this console runs on the model picked now, even before its first answer
        var live = Chat.Open().Where(c => c.Sid != null).GroupBy(c => c.Sid!).ToDictionary(g => g.Key, g => g.First());
        // CON-101: a session carried to a new one shows only as the new one (one thread)
        var ids = found.Select(x => Path.GetFileNameWithoutExtension(x.Item2)).ToHashSet();
        var carried = Store.Doc.O("session_parents").Where(kv => ids.Contains(kv.Key)).Select(kv => kv.Value.Text()).ToHashSet();
        var since = OriginSince();
        try { Sources.Scan(); } catch (Exception) { }  // CON-128: a claude running now names its app
        var threads = Threads.BySid();  // CON-125
        var mains = Threads.Mains(cfg).Values.ToHashSet();  // CON-152
        var res = new List<JsonObject>();
        foreach (var (_, p) in found.OrderByDescending(x => x.Item1).Take(limit))
        {
            if (carried.Contains(Path.GetFileNameWithoutExtension(p))) continue;
            JsonObject i;
            try { i = (JsonObject)Info(p).DeepClone(); }
            catch (IOException) { continue; }
            if (i.Bool("subagent")) continue;  // CON-296: Codex's own sub-agent, not a chat
            var codex = IsRollout(p);
            var id = i.Str("id");
            i["allowed"] = i.Str("cwd").Length > 0 && Policy.Inside(i.Str("cwd"), allowed);
            i["project"] = cfg.ProjectOf(i.Str("cwd"), picked.Str(id))?.Name;
            i["account"] = AccountOf(id);
            i["engine"] = live.TryGetValue(id, out var on) ? on.Engine : codex ? "codex" : EngineOf(id);  // CON-97: the engine it runs on
            // CON-88: the last answer came from a local model (no Claude account): its name, else null
            i["local"] = live.TryGetValue(id, out var open)
                ? open.Engine == "claude" && open.Model.StartsWith("ollama:", StringComparison.Ordinal) ? open.Model["ollama:".Length..] : null
                : !codex && i.Str("model") is { Length: > 0 } lm && !lm.StartsWith("claude", StringComparison.Ordinal) ? lm : null;  // CON-296: a GPT model is not local
            // CON-107: who answers this session: provider, the model that really ran, and its own account (null when not known)
            var engine = i.Str("engine");
            var local = i.Str("local");
            i["provider"] = local.Length > 0 ? "ollama" : engine;
            i["ai_model"] = local.Length > 0 ? local
                : engine == "codex" ? Known(on?.Engine == "codex" ? on.Model : null) ?? Known(ModelOf(id)) ?? (codex ? Known(i.Str("model")) : null)
                : Known(i.Str("model")) ?? Known(on?.Engine == "claude" ? on.Model : null) ?? Known(ModelOf(id));
            i["ai_account"] = local.Length > 0 ? null : engine == "codex" ? CodexAccounts.Of(id) : AccountOf(id);
            i["busy"] = on is { Busy: true };  // CON-107: answering now
            i["origin"] = OriginOf(id, i.Bool("stamped") ? i.Num("created") : null, since);  // CON-110
            i["source"] = codex ? Sources.OfCodex(id, i.Str("originator")) : Sources.Of(id, i.Str("entrypoint"));  // CON-128
            Chat.DescribeApi(i, id);  // CON-515: text only for ever
            var api = i.Bool("api");
            i["archived"] = arch.Contains(id);
            i["pinned"] = pins.Contains(id);  // CON-156
            i["main"] = mains.Contains(id);  // CON-152: its project's main session
            i["general"] = i.Str("cwd").Length > 0 && Policy.Inside(i.Str("cwd"), chats);  // CON-181: a chat of the Chat tab
            if (threads.TryGetValue(id, out var th)) (i["thread_of"], i["thread_title"]) = (th.Parent, th.Title);  // CON-125
            i["active"] = act.TryGetValue(id, out var a) ? a : now - i.Num("last_activity") < Recent ? "recent" : "";
            Named(cfg, i, !api && name > 0);  // CON-517: no title is ever asked for from a program's words
            if (!api && i.Bool("allowed") && !i.Bool("named")) name--;
            res.Add(i);
        }
        foreach (var i in res) { i.Remove("first"); i.Remove("stamped"); i.Remove("custom"); i.Remove("originator"); i.Remove("subagent"); }
        return new JsonArray(res.OrderByDescending(i => i.Num("created")).ToArray<JsonNode?>());
    }

    /// <summary>CON-136, CON-137: a session's one title. A carried chain is one session: the newest /rename of any of its
    /// ids, else its first id's title (Claude Code's first, else the console's, asked for once from its first message).
    /// A compact, a carry, an account switch or a new id never names it again.</summary>
    static void Named(Cfg cfg, JsonObject i, bool ask, bool quick = false)
    {
        var id = i.Str("id");
        var custom = i.Str("custom");
        var root = id;
        foreach (var at in Chain(id).Skip(1))
        {
            root = at;
            if (custom.Length == 0 && FileOf(at) is { } pp) custom = quick ? NamesSeen.GetValueOrDefault(pp, (0L, "", "")).Item2 : Info(pp).Str("custom");  // CON-602: no file is read for it
        }
        if (custom.Length > 0) { i["title"] = Cut(custom, 120); i["named"] = true; return; }
        var r = root == id ? i : FileOf(root) is { } rp ? Info(rp, quick) : i;
        if (r.Bool("named")) { i["title"] = r.Str("title"); i["named"] = true; return; }
        var t = Titles.Get(root);
        if (t.Length > 0) { i["title"] = t; i["named"] = true; return; }
        if (r != i) i["title"] = r.Str("title");  // its first message, until the title comes
        if (ask && i.Bool("allowed"))
            Titles.Want(root, Accounts.Default(cfg), r.Str("first") is { Length: > 0 } f ? f : r.Str("last"));
    }

    /// <summary>CON-136: after a turn, a session with no title yet gets one asked for (from its first id's first message).</summary>
    public static void WantTitle(Cfg cfg, string sid)
    {
        if (FileOf(sid) is not { } p) return;
        var i = (JsonObject)Info(p).DeepClone();
        i["allowed"] = i.Str("cwd").Length > 0 && Policy.Inside(i.Str("cwd"), cfg.Allowed());
        Named(cfg, i, !Chat.IsApi(sid, i.Str("cwd")));
    }

    /// <summary>CON-136: `/rename`: Claude Code's own custom-title line, so the CLI shows the same name. "" or why not.</summary>
    public static string Rename(string? sid, string name)
    {
        name = string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (name.Length == 0) return "write the new name after it: /rename <name>";
        if (Transcript(sid) is not { } p)
        {
            if (Rollout(sid) == null) return "this chat has no session yet: send a message first";
            name = Cut(name, 120);  // CON-296: a Codex session keeps its name in the console
            Store.Update(d => ((JsonObject)d["titles"]!)[sid!] = name);
            return "";
        }
        name = Cut(name, 120);
        File.AppendAllText(p, J.Dump(new JsonObject { ["type"] = "custom-title", ["customTitle"] = name, ["sessionId"] = sid }) + "\n");
        return "";
    }

    /// <summary>CON-137: who was carried to whom, the other way round; made again only when the store changed.</summary>
    sealed record Carried(JsonObject Of, ILookup<string, string> To);
    static volatile Carried? carriedTo;

    /// <summary>CON-137: the newest session sid was carried to (sid itself when none): a carried chain is one session, however
    /// long. One with no transcript (never written, or removed by now) is not the newest, but does not end the chain.</summary>
    public static string Latest(string sid)
    {
        var parents = Store.Doc.O("session_parents");
        if (carriedTo is not { } c || c.Of != parents) carriedTo = c = new(parents, parents.ToLookup(kv => kv.Value.Text(), kv => kv.Key));
        var next = c.To;
        if (!next.Contains(sid)) return sid;
        var seen = new HashSet<string> { sid };
        return End(sid) ?? sid;

        // from the far end back: most often the first look at a file is the answer
        string? End(string at)
        {
            foreach (var to in next[at]) if (seen.Add(to) && (End(to) ?? (FileOf(to) != null ? to : null)) is { } end) return end;
            return null;
        }
    }

    /// <summary>CON-101: the session and the ones it was carried from, the newest first; a loop ends it.</summary>
    public static IEnumerable<string> Chain(string? sid)
    {
        var parents = Store.Doc.O("session_parents");
        var seen = new HashSet<string>();
        for (var at = sid; at is { Length: > 0 } && seen.Add(at); at = parents.Str(at)) yield return at;
    }

    /// <summary>{sid: "console" | "pc"}: open in this console, or a claude on the PC has it (its id on a command line,
    /// or `claude agents` lists it). One /proc scan for the whole list.</summary>
    static Dictionary<string, string> Active(Cfg cfg)
    {
        var res = new Dictionary<string, string>();
        foreach (var (_, cmd) in Proc.All())
            if (cmd.Contains("claude"))
                foreach (Match m in SidIn().Matches(cmd)) res[m.Value] = "pc";
        foreach (var sid in Running(cfg).Keys) res[sid] = "pc";
        lock (Held) foreach (var sid in Held.Keys) res[sid] = "console";
        return res;
    }

    // ---- archive / remove ----------------------------------------------------------------------------------------
    public static HashSet<string> Archived() => Store.Doc.Strings("archived").ToHashSet();
    /// <summary>CON-156: the pinned sessions, first in the chat list on every device.</summary>
    public static HashSet<string> Pinned() => Store.Doc.Strings("pinned").ToHashSet();

    public static void SetPinned(string sid, bool on)
    {
        if (!Sid().IsMatch(sid ?? "")) throw new ArgumentException("bad session id");
        Store.Update(d =>
        {
            var ids = d.Strings("pinned").ToHashSet();
            if (on) ids.Add(sid!); else ids.Remove(sid!);
            d["pinned"] = J.Arr(ids.Order(StringComparer.Ordinal));
        });
    }

    public static void SetArchived(string sid, bool on)
    {
        if (!Sid().IsMatch(sid ?? "")) throw new ArgumentException("bad session id");
        Store.Update(d =>
        {
            var ids = d.Strings("archived").ToHashSet();
            if (on) ids.Add(sid!); else ids.Remove(sid!);
            d["archived"] = J.Arr(ids.Order(StringComparer.Ordinal));
        });
    }

    /// <summary>Archive or unarchive many at once: one write of the store. Returns the ids with a bad shape.</summary>
    public static void SetArchivedMany(IEnumerable<string> sids, bool on)
    {
        var list = sids.ToList();
        if (list.Any(x => !Sid().IsMatch(x))) throw new ArgumentException("bad session id");
        Store.Update(d =>
        {
            var ids = d.Strings("archived").ToHashSet();
            foreach (var x in list) { if (on) ids.Add(x); else ids.Remove(x); }
            d["archived"] = J.Arr(ids.Order(StringComparer.Ordinal));
        });
    }

    /// <summary>Delete a session for good (transcript, side folder, file history). Only an archived one inside the allowed
    /// folders, not open anywhere. "" or why not.</summary>
    public static string Remove(Cfg cfg, string sid)
    {
        var s = Find(cfg, sid);
        if (s == null) return "no such session";
        if (!s.Bool("allowed")) return "session outside the allowed workspace folders";
        if (!Archived().Contains(sid)) return "not archived: archive it first";  // CON-111: a stale page never deletes a session back in the list
        lock (Held) if (Held.TryGetValue(sid, out var h)) return $"open in the console ({h.What}): close it first";
        var busy = LiveElsewhere(cfg, sid);
        if (busy.Length > 0) return busy;
        var p = FileOf(sid)!;  // CON-296: a Codex session's rollout too
        File.Delete(p);
        Cache.TryRemove(p, out _);
        foreach (var d in new[] { p[..^".jsonl".Length], Path.Combine(Paths.Claude, "file-history", sid) })
            if (Directory.Exists(d) && new DirectoryInfo(d).LinkTarget == null) Directory.Delete(d, true);
        if (Archived().Contains(sid)) SetArchived(sid, false);
        Reactions.Forget(sid);  // CON-285
        if (Store.Doc.O("session_api").ContainsKey(sid)) Store.Update(d => ((JsonObject)d["session_api"]!).Remove(sid));
        return "";
    }

    public static string? Transcript(string? sid) =>
        sid == null || !Sid().IsMatch(sid) || !Directory.Exists(Paths.Projects) ? null
            : Directory.EnumerateDirectories(Paths.Projects).Select(d => Path.Combine(d, sid + ".jsonl")).FirstOrDefault(File.Exists);

    /// <summary>quick (CON-602): never waits for a transcript to be read through; the title may be its first message.</summary>
    public static JsonObject? Find(Cfg cfg, string? sid, bool quick = false)
    {
        var p = FileOf(sid);  // CON-296: or a Codex session
        if (p == null) return null;
        var i = (JsonObject)Info(p, quick).DeepClone();
        i["allowed"] = i.Str("cwd").Length > 0 && Policy.Inside(i.Str("cwd"), cfg.Allowed());
        i["project"] = cfg.ProjectOf(i.Str("cwd"), Store.Doc.O("session_projects").Str(sid!))?.Name;
        Chat.DescribeApi(i, sid);
        Named(cfg, i, false, quick);
        i.Remove("first"); i.Remove("originator"); i.Remove("subagent");
        return i;
    }

    static string? Known(string? m) => ModelNames.Known(m);

    /// <summary>CON-107: the model the session's last taken message ran on (the only record of a Codex session's model).</summary>
    public static string? ModelOf(string? sid) => sid != null && Store.Doc.O("session_models").Str(sid) is { Length: > 0 } m ? m : null;

    /// <summary>CON-442: the model of the session's last answer, from its transcript (Claude's or Codex's), or null.</summary>
    public static string? LastModel(string sid)
    {
        try { return FileOf(sid) is { } p ? Known(Info(p).Str("model")) : null; }
        catch (IOException) { return null; }
    }

    public static string? EffortOf(string sid) => Store.Doc.O("session_efforts").Str(sid) is { Length: > 0 } e ? e : null;

    // CON-353: store the two picks together, including a reset to the model default.
    public static void SetModel(string? sid, string model, string effort)
    {
        if (sid == null || model.Length == 0 || (ModelOf(sid) == model && EffortOf(sid) == effort)) return;
        Store.Update(d =>
        {
            ((JsonObject)d["session_models"]!)[sid] = model;
            ((JsonObject)d["session_efforts"]!)[sid] = effort;
        });
    }

    /// <summary>CON-110: since when every session this console makes is recorded (set once, on the first list).</summary>
    static double OriginSince()
    {
        if (Store.Doc["origin_since"] is JsonValue v && v.TryGetValue(out double at)) return at;
        var now = Now;
        Store.Update(d => { d["origin_since"] ??= now; });
        return Store.Doc.Num("origin_since");
    }

    /// <summary>CON-110: "dalan" when this console made it, "external" when it was made elsewhere after records began,
    /// "unknown" for an older one never recorded. Never guessed from its provider, project or age alone.</summary>
    static string OriginOf(string id, double? created, double since) =>
        Store.Doc.O("session_origins").Str(id) == "dalan" ? "dalan" : created >= since ? "external" : "unknown";

    public static void SetOrigin(string sid)
    {
        if (Store.Doc.O("session_origins").Str(sid) == "dalan") return;
        Store.Update(d => ((JsonObject)d["session_origins"]!)[sid] = "dalan");
    }

    /// <summary>CON-32: the account the session last ran on, while it still exists; else null (the default one).</summary>
    public static string? AccountOf(string? sid) =>
        sid != null && Store.Doc.O("session_accounts").Str(sid) is { Length: > 0 } a && Accounts.Exists(a) ? a : null;

    public static void SetAccount(string? sid, string name)
    {
        if (sid == null || Store.Doc.O("session_accounts").Str(sid) == name) return;
        Store.Update(d => ((JsonObject)d["session_accounts"]!)[sid] = name);
    }

    /// <summary>CON-97: the engine the session last ran on ("claude" or "codex"); "claude" when never set.</summary>
    // CON-296: a session that lives only in Codex is always Codex.
    public static string EngineOf(string? sid) =>
        sid != null && (Store.Doc.O("session_engines").Str(sid) is "codex" || IsCodex(sid)) ? "codex" : "claude";

    public static void SetEngine(string? sid, string engine)
    {
        if (sid == null || EngineOf(sid) == engine) return;
        Store.Update(d => ((JsonObject)d["session_engines"]!)[sid] = engine);
    }

    public static void SetProject(string sid, string? name)
    {
        if (string.IsNullOrEmpty(name) || Store.Doc.O("session_projects").Str(sid) == name) return;
        Store.Update(d => ((JsonObject)d["session_projects"]!)[sid] = name);
    }

    static long Tokens(JsonObject u) =>
        u.Long("input_tokens") + u.Long("cache_read_input_tokens") + u.Long("cache_creation_input_tokens");

    /// <summary>Context tokens of the session's last main-thread answer, from the transcript's end; 0 if none.</summary>
    public static long ContextUsed(string? sid)
    {
        var p = Transcript(sid);
        if (p == null) return 0;
        string tail;
        using (var f = File.OpenRead(p))
        {
            f.Seek(Math.Max(0, f.Length - 512 * 1024), SeekOrigin.Begin);
            tail = new StreamReader(f, Encoding.UTF8).ReadToEnd();
        }
        long n = 0;
        foreach (var o in Lines(tail))
            if (o.Str("type") == "assistant" && !o.Bool("isSidechain") && o.O("message")["usage"] is JsonObject u && Tokens(u) is var t && t > 0) n = t;
        return n;
    }

    public static long UsageTokens(JsonObject u) => Tokens(u);

    public static string ShortInput(JsonNode? input)
    {
        if (input is not JsonObject o) return Cut(input?.ToJsonString() ?? "", 300);
        if (o["questions"] is JsonArray qs)  // CON-132: AskUserQuestion in words: its questions
            return Cut(string.Join(" · ", qs.OfType<JsonObject>().Select(q => q.Str("question")).Where(q => q.Length > 0)), 400);
        foreach (var k in new[] { "command", "file_path", "path", "pattern", "url", "query", "description", "prompt" })
        {
            var text = o[k] switch
            {
                JsonValue v when v.TryGetValue(out string? s) => s ?? "",
                JsonValue v => v.ToJsonString() is "false" or "0" ? "" : v.ToJsonString(),
                JsonObject { Count: > 0 } or JsonArray { Count: > 0 } => J.Dump(o[k]),
                _ => "",
            };
            if (text.Length > 0) return Cut(text, 400);
        }
        return Cut(J.Dump(o), 300);
    }

    /// <summary>CON-101: the session this one was carried from, or null.</summary>
    public static string? ParentOf(string? sid) => sid != null && Store.Doc.O("session_parents").Str(sid) is { Length: > 0 } p ? p : null;

    public static void SetParent(string sid, string parent) => Store.Update(d => ((JsonObject)d["session_parents"]!)[sid] = parent);

    /// <summary>The visible conversation: [{kind: user|assistant|tool|result|compact|carried, ...}], the last `limit`
    /// items; a carried session starts with the one it came from (CON-101).</summary>
    public static JsonArray History(string sid, int limit = 300)
    {
        var items = new List<JsonObject>();
        var seen = new HashSet<string>();
        string? child = null;
        foreach (var at in Chain(sid))
        {
            if (items.Count >= limit) break;  // the rest would be cut off
            seen.Add(at);
            var part = Items(at);
            if (child != null) part.Add(new JsonObject { ["kind"] = "carried", ["account"] = Store.Doc.O("session_accounts").Str(child), ["model"] = Known(ModelOf(child)) });
            items.InsertRange(0, part);
            child = at;
        }
        foreach (var m in Store.Doc.A("main_moves").OfType<JsonObject>().Where(m => seen.Contains(m.Str("sid"))))  // CON-420: where the main session moved
        {
            var line = (JsonObject)m.DeepClone();
            line["kind"] = "moved";
            items.Insert(items.FindLastIndex(i => i.Num("at") > 0 && i.Num("at") <= m.Num("at")) + 1, line);
        }
        var cleared = items.FindLastIndex(i => i.Str("kind") == "summary");  // CON-272: nothing from before a clear
        if (cleared > 0) items.RemoveRange(0, cleared);
        return new JsonArray(items.TakeLast(limit).ToArray<JsonNode?>());
    }

    /// <summary>CON-420: keep a move of a main session for its history (the last 100 of all sessions).</summary>
    public static void AddMove(string sid, JsonObject move) => Store.Update(d =>
    {
        move["sid"] = sid;
        var all = (JsonArray)d["main_moves"]!;
        all.Add((JsonNode)move);
        while (all.Count > 100) all.RemoveAt(0);
    });

    /// <summary>CON-272: the session was summarized and cleared at this time (unix seconds): its first compact after it
    /// starts the visible chat again.</summary>
    public static void SetCleared(string sid, double at) => Store.Update(d => ((JsonObject)d["session_clears"]!)[sid] = at);

    /// <summary>CON-274: the summary item of a cleared session (Claude's three lists), or empty lists when not found.</summary>
    public static JsonObject ClearSummary(string sid) =>
        Items(sid).FirstOrDefault(i => i.Str("kind") == "summary") ?? SummaryItem("", Now);

    /// <summary>CON-274: Claude's three lists from its compact summary's &lt;owner-summary&gt; block.</summary>
    static JsonObject SummaryItem(string text, double at)
    {
        var block = Regex.Matches(text, "<owner-summary>(.*?)</owner-summary>", RegexOptions.Singleline).LastOrDefault()?.Groups[1].Value ?? "";
        JsonArray List(string tag) => new(Regex.Match(block, $"<{tag}>(.*?)</{tag}>", RegexOptions.Singleline).Groups[1].Value
            .Split('\n').Select(l => l.Trim().TrimStart('-', '*', '•').Trim()).Where(l => l.Length > 0).Select(l => (JsonNode?)JsonValue.Create(Cut(l, 400))).Take(20).ToArray());
        return new JsonObject { ["kind"] = "summary", ["open"] = List("open"), ["decisions"] = List("decisions"), ["questions"] = List("questions"), ["at"] = at > 0 ? at : null };
    }

    /// <summary>CON-317: the transcript's history has this message the page saw live (`t: user`): a user item said at its
    /// time or later (a few seconds' slack) with the same text (Claude may get context before it), or a photo when it had no text.</summary>
    internal static bool Recorded(JsonArray items, JsonObject sent)
    {
        var (text, at) = (sent.Str("text"), sent.Num("at"));
        return items.OfType<JsonObject>().Any(i => i.Str("kind") == "user" && (at <= 0 || i.Num("at") <= 0 || i.Num("at") >= at - 5)
            && (text.Length > 0 ? i.Str("text") == text || i.Str("text").EndsWith(text, StringComparison.Ordinal) : i["images"] is JsonArray));
    }

    /// <summary>CON-317: the owner's message that Claude Code read while it worked (or compacted): an attachment row of type
    /// queued_command, its prompt a text or blocks (text, image); null for any other row.</summary>
    static JsonNode? QueuedPrompt(JsonObject o) =>
        o.Str("type") == "attachment" && o.O("attachment") is var a && a.Str("type") == "queued_command" ? a["prompt"] : null;

    static List<JsonObject> Items(string sid)
    {
        var doc = Store.Doc;
        if (doc.O("session_clears")[sid] is JsonObject saved)  // CON-315: only the summary and its new Codex thread
        {
            var current = new List<JsonObject> { SummaryItem(saved.Str("text"), saved.Num("at")) };
            if (doc.O("codex_threads").Str(sid) is { Length: > 0 } next && ThreadRollout(next) is { } path)
                current.AddRange(CodexItems(path));
            return current;
        }
        if (Transcript(sid) is not { } p) return Rollout(sid) is { } rp ? CodexItems(rp) : [];  // CON-296
        var items = Assemble(LinesFrom(p, 0).Select(l => RowOf(sid, l.At, l.Line)).OfType<Row>(), Store.Doc.O("session_clears").Num(sid), new Turn(), true);
        // CON-313: the turns this Claude session had on Codex live in Codex's rollout: shown in it, in time order
        if (Store.Doc.O("codex_threads").Str(sid) is { Length: > 0 } th && th != sid && ThreadRollout(th) is { } rollout)
            return InTimeOrder(items, CodexItems(rollout));
        return items;
    }

    /// <summary>CON-313: two conversations as one, turn by turn (a turn starts at the owner's message) by the time of
    /// each turn; a turn with no time keeps the one before it, and on a tie the first conversation comes first.</summary>
    internal static List<JsonObject> InTimeOrder(List<JsonObject> a, List<JsonObject> b) => InTimeOrder(Turns(a), Turns(b));

    static List<(double At, List<JsonObject> Items)> Turns(List<JsonObject> list)
    {
        var parts = new List<List<JsonObject>>();
        foreach (var it in list)
        {
            if (parts.Count == 0 || it.Str("kind") == "user") parts.Add([]);
            parts[^1].Add(it);
        }
        double last = 0;
        return parts.Select(p => (last = Math.Max(last, p.Select(n => n.Num("at")).FirstOrDefault(t => t > 0)), p)).ToList();
    }

    static List<JsonObject> InTimeOrder(List<(double At, List<JsonObject> Items)> x, List<(double At, List<JsonObject> Items)> y)
    {
        var all = new List<JsonObject>();
        int i = 0, j = 0;
        while (i < x.Count || j < y.Count)
            all.AddRange(j >= y.Count || (i < x.Count && x[i].At <= y[j].At) ? x[i++].Items : y[j++].Items);
        return all;
    }

    /// <summary>CON-130: one turn of a transcript: its time, its tokens (each answer once) and the cost Claude Code wrote.</summary>
    sealed class Turn(IReadOnlyDictionary<string, double>? before = null, bool cut = false, bool after = false)
    {
        // CON-602: a page knows a total only as far as it read: `before` has the totals before it (NaN: not found), and `cut`
        // says that the first turn began earlier than what was read, so its tokens, time and cost are not known. `after`: the turn before
        // has its line on an older page, and a late cost is its own
        double start, last;
        long tokens;
        double cost;
        string stop = "";
        readonly HashSet<string> ids = [];
        readonly Dictionary<string, double> costs = before == null ? new() : new(before);  // cost-state: a running total per process (startTime)
        JsonObject? done = after ? new() : null;  // the line of the turn before, for a cost written after the next message

        public void Start(double at) { start = at; last = 0; tokens = 0; cost = 0; stop = ""; ids.Clear(); }

        public static bool Counts(JsonObject o) => o.Str("type") == "assistant" && o.O("message") is var m && m["usage"] is JsonObject && !m.Str("model").StartsWith('<');

        public void Answer(JsonObject o)
        {
            var m = o.O("message");
            if (m.Str("stop_reason") is { Length: > 0 } sr) stop = sr;
            if (When(o.Str("timestamp")) is > 0d and var at) last = at;
            if (m["usage"] is not JsonObject u || m.Str("model").StartsWith('<')) return;
            var id = m.Str("id") is { Length: > 0 } x ? x : o.Str("requestId");
            if (id.Length > 0 && !ids.Add(id)) return;
            tokens += u.Long("input_tokens") + u.Long("cache_read_input_tokens") + u.Long("cache_creation_input_tokens") + u.Long("output_tokens");
        }

        public void Cost(JsonObject o)
        {
            if (o["totalCostUSD"] is not JsonValue v || !v.TryGetValue(out double total)) return;
            var key = CostKey(o);
            var add = total - costs.GetValueOrDefault(key);
            costs[key] = total;
            if (!(add > 0)) return;
            if (tokens != 0 || done == null) cost += add;
            else if (done.ContainsKey("tokens")) done["cost"] = Math.Round(done.Num("cost") + add, 6);
        }

        public static string CostKey(JsonObject o) => o["startTime"]?.ToJsonString() ?? "";

        /// <summary>CON-272: the chat was cleared: the turn before is gone, the process and its total go on.</summary>
        public void Clear() { Start(0); (done, cut) = (null, false); }

        /// <summary>The turn's line, put at `at` (before the next message). The last turn only when its answer ended.</summary>
        public void End(List<JsonObject> items, int at, bool next)
        {
            if (tokens > 0 && (next || stop is not ("" or "tool_use")))
            {
                done = cut ? new JsonObject { ["kind"] = "done", ["at"] = last > 0 ? last : null } : new JsonObject { ["kind"] = "done", ["tokens"] = tokens, ["ms"] = start > 0 && last > start ? (long)((last - start) * 1000) : null,
                    ["cost"] = cost > 0 ? Math.Round(cost, 6) : null, ["at"] = last > 0 ? last : null };
                items.Insert(at, done);
            }
            cut = false;
            Start(0);
        }
    }

    /// <summary>CON-101: the session as plain text for another account: what the user said, Claude's replies, one line
    /// per tool call, no tool output; the text the session itself was carried with, and the last compact summary, stay.
    /// At most `max` characters (its end).</summary>
    public static string PlainText(string sid, int max)
    {
        if (CodexSummary(sid).Length > 0) return SummaryText(sid, max);
        var p = Transcript(sid);
        if (p == null) return Rollout(sid) is { } rp ? CodexText(rp, max) : "";  // CON-296
        var lines = new List<string>();
        foreach (var line in File.ReadLines(p, Encoding.UTF8))
        {
            if (J.Obj(line) is not { } o || o.Bool("isSidechain") || o.Bool("isMeta") || IsNotice(o)) continue;  // CON-138
            var type = o.Str("type");
            var content = o.O("message")["content"];
            if (o.Bool("isCompactSummary")) { lines.Clear(); lines.Add("[Summary of the earlier part]\n" + TextOf(content)); }
            else if (type == "user")
            {
                var text = TextOf(content).Trim();
                if (text.Length > 0 && (!text.StartsWith('<') || text.StartsWith(CarryTag)) && !IsErrorReport(text)) lines.Add("User: " + text);
            }
            else if (type == "assistant")
                foreach (var b in (content as JsonArray ?? []).OfType<JsonObject>())
                {
                    if (b.Str("type") == "text" && b.Str("text").Trim() is { Length: > 0 } t) lines.Add("Claude: " + t);
                    else if (b.Str("type") == "tool_use") lines.Add($"[tool {b.Str("name")}: {Cut(ShortInput(b["input"]).ReplaceLineEndings(" "), 200)}]");
                }
        }
        var all = string.Join("\n", lines);
        return all.Length > max ? all[^max..] : all;
    }

    public const string CarryTag = "<console-carry>";

    /// <summary>CON-54: the photo at "bBYTE.block" of the session's transcript (or "line.block", as an older page asks), or null.</summary>
    public static (string Mime, byte[] Data)? Image(string sid, string where)
    {
        var parts = where.TrimStart('b').Split('.');
        if (parts.Length != 2 || !long.TryParse(parts[0], NumberStyles.None, null, out var at) || !int.TryParse(parts[1], NumberStyles.None, null, out var block)) return null;
        if (Transcript(sid) is not { } p) return null;
        var row = where.StartsWith('b') ? LineAt(p, at) : at > int.MaxValue ? null : File.ReadLines(p, Encoding.UTF8).Skip((int)at).FirstOrDefault();
        if (row == null || J.Obj(row) is not { } o || (o.Str("type") == "user" ? o.O("message")["content"] : QueuedPrompt(o)) is not JsonArray a || block >= a.Count) return null;
        if (a[block] is not JsonObject b || b.Str("type") != "image" || b.O("source").Str("type") != "base64") return null;
        try
        {
            var data = Convert.FromBase64String(b.O("source").Str("data"));
            return Images.Sniff(data) is { } mime ? (mime, data) : null;  // the bytes decide the type, never the transcript
        }
        catch (FormatException) { return null; }
    }

    // ---- lock: one session is driven from one place ----------------------------------------------------------------
    sealed record Hold(FileStream? File, string What);
    static readonly Dictionary<string, Hold> Held = new();
    static readonly object AgentsGate = new();
    static double agentsAt;
    static Dictionary<string, JsonObject> agents = new();

    public static bool IsHeld(string sid) { lock (Held) return Held.ContainsKey(sid); }

    /// <summary>Why sid is busy outside this console ("" when free): a process with the id on its command line, or
    /// `claude agents` lists it as running.</summary>
    public static string LiveElsewhere(Cfg cfg, string sid, ICollection<int>? own = null)
    {
        foreach (var (pid, cmd) in Proc.All())
            if (own?.Contains(pid) != true && cmd.Contains(sid) && cmd.Contains("claude"))
                return $"open in another process (pid {pid}): {Cut(cmd, 120)}";
        if (!Running(cfg).TryGetValue(sid, out var a)) return "";
        return "running on the PC (claude agents" + (a.Str("state") == "blocked" ? ", waiting for your answer there)" : ")");
    }

    /// <summary>{sid: entry} of what `claude agents --json` lists as running (asked at most every 5 seconds).</summary>
    public static Dictionary<string, JsonObject> Running(Cfg cfg)
    {
        lock (AgentsGate)
        {
            if (Now - agentsAt <= 5) return agents;
            var ids = new Dictionary<string, JsonObject>();
            if (J.Parse(Proc.Run([cfg.Claude, "agents", "--json"], 10000, ConsoleNetwork.Apply)) is JsonArray list)
                foreach (var s in list.OfType<JsonObject>())
                    if (s.Str("sessionId").Length > 0 && s.Str("state") is not ("stopped" or "exited" or "done")) ids[s.Str("sessionId")] = s;
            (agents, agentsAt) = (ids, Now);
            return agents;
        }
    }

    /// <summary>The pid of the background `claude agents` session holding sid (one the console may stop), else 0.</summary>
    public static int Stoppable(Cfg cfg, string sid) =>
        Running(cfg).TryGetValue(sid, out var a) && a.Str("kind") == "background" && a["pid"] is JsonValue v && v.TryGetValue(out int pid) ? pid : 0;

    /// <summary>Stop the background agent holding sid so the console can resume it: "" or why not.</summary>
    public static string StopAgent(Cfg cfg, string sid)
    {
        lock (AgentsGate) agentsAt = 0;
        var pid = Stoppable(cfg, sid);
        if (pid == 0) return "not a background agent on the PC";
        if (!OperatingSystem.IsLinux()) return StopByName(pid);
        var cmd = Net.ReadOr($"/proc/{pid}/cmdline") ?? "";
        if (!cmd.Contains("claude")) return "that process is not claude";
        if (Libc.Kill(pid, Libc.SIGTERM) != 0) return "cannot stop it";
        for (var i = 0; i < 50 && Directory.Exists($"/proc/{pid}"); i++) Thread.Sleep(100);
        if (Directory.Exists($"/proc/{pid}")) return "it did not stop in 5 seconds";
        lock (AgentsGate) agentsAt = 0;
        return "";
    }

    /// <summary>CON-84: macOS and Windows have no /proc: the process's name must be claude's (or node's, for npm).</summary>
    static string StopByName(int pid)
    {
        try
        {
            using var p = System.Diagnostics.Process.GetProcessById(pid);
            if (!p.ProcessName.Contains("claude", StringComparison.OrdinalIgnoreCase) && !p.ProcessName.Equals("node", StringComparison.OrdinalIgnoreCase))
                return "that process is not claude";
            p.Kill();
            if (!p.WaitForExit(5000)) return "it did not stop in 5 seconds";
        }
        catch (ArgumentException) { }  // already gone
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { return "cannot stop it"; }
        lock (AgentsGate) agentsAt = 0;
        return "";
    }

    /// <summary>Take the session's lock for "chat" or "terminal": "" or why not. The lock file (locks/SID.lock, kept)
    /// keeps another console process off it too.</summary>
    public static string Acquire(Cfg cfg, string sid, string what, ICollection<int>? own = null)
    {
        lock (Held)
        {
            if (Held.TryGetValue(sid, out var h)) return $"already open in the console ({h.What})";
            var busy = LiveElsewhere(cfg, sid, own);
            if (busy.Length > 0) return busy;
            var dir = Paths.Dir(Paths.Locks);
            try
            {
                var f = new FileStream(Path.Combine(dir, sid + ".lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);  // flock
                Held[sid] = new Hold(f, what);
                return "";
            }
            catch (IOException) { return "locked by another console process"; }
        }
    }

    /// <summary>A new session got its id while this console drives it: mark it held (its process is ours).</summary>
    public static void Adopt(string sid, string what)
    {
        lock (Held) Held.TryAdd(sid, new Hold(null, what));
    }

    public static void Release(string sid)
    {
        lock (Held)
        {
            if (Held.Remove(sid, out var h)) h.File?.Dispose();
        }
    }
}
