using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-296: Codex chats, read back from Codex's own rollout files (CODEX_HOME/sessions/Y/M/D/rollout-…-ID.jsonl):
/// a chat begun on Codex takes its thread id as its session id, is listed with the Claude sessions and resumes on Codex.</summary>
static partial class Sessions
{
    static readonly object RolloutGate = new();
    static Dictionary<string, string> rollouts = new();
    static double rolloutsAt;

    /// <summary>The folders Codex writes its rollouts in: this PC's, and an account's own (not a link to this PC's).</summary>
    static IEnumerable<string> CodexRoots()
    {
        var homes = new List<string> { CodexAccounts.PcHome };
        var root = Path.Combine(Paths.Home, "codex");
        if (Directory.Exists(root)) homes.AddRange(Directory.EnumerateDirectories(root));
        foreach (var h in homes)
        {
            var d = Path.Combine(h, "sessions");
            if (Directory.Exists(d) && (h == CodexAccounts.PcHome || new DirectoryInfo(d).LinkTarget == null)) yield return d;
        }
    }

    /// <summary>{thread id: rollout file}, read again at most every 3 seconds (or at once when asked to).</summary>
    static Dictionary<string, string> RolloutIndex(bool fresh = false)
    {
        lock (RolloutGate)
        {
            if (!fresh && Now - rolloutsAt < 3) return rollouts;
            var found = new Dictionary<string, string>();
            foreach (var d in CodexRoots())
                try
                {
                    foreach (var f in Directory.EnumerateFiles(d, "rollout-*.jsonl", SearchOption.AllDirectories))
                    {
                        var name = Path.GetFileNameWithoutExtension(f);
                        if (name.Length > 36 && Sid().IsMatch(name[^36..])) found.TryAdd(name[^36..], f);
                    }
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            (rollouts, rolloutsAt) = (found, Now);
            return found;
        }
    }

    /// <summary>The rollout file of a Codex session, or null (a Claude session, or none).</summary>
    public static string? Rollout(string? sid)
    {
        if (sid == null || !Sid().IsMatch(sid)) return null;
        if (RolloutIndex().TryGetValue(sid, out var p) && File.Exists(p)) return p;
        // a chat that just began on Codex: its file is new
        return Store.Doc.O("codex_threads").Str(sid) == sid && RolloutIndex(true).TryGetValue(sid, out p) ? p : null;
    }

    /// <summary>CON-313: a Codex turn ended, so its rollout may be new: the next look reads the folders again.</summary>
    public static void RolloutsChanged() { lock (RolloutGate) rolloutsAt = 0; }

    /// <summary>CON-313: the rollout of a Claude session's Codex thread; its file may be new, so the folders are read again.</summary>
    static string? ThreadRollout(string th) =>
        Rollout(th) ?? (Sid().IsMatch(th) && RolloutIndex(true).TryGetValue(th, out var p) && File.Exists(p) ? p : null);

    /// <summary>A session that lives only in Codex (its id is a Codex thread).</summary>
    public static bool IsCodex(string? sid) => Rollout(sid) != null;

    /// <summary>A Codex summary supersedes even a mixed session's old Claude transcript.</summary>
    public static bool NeedsClaudeCarry(string? sid) => CodexSummary(sid).Length > 0 || IsCodex(sid);

    // CON-315: Claude stores a boundary time. Codex stores the new context itself, since its old rollout is immutable.
    public static string CodexSummary(string? sid) => sid == null ? "" : Store.Doc.O("session_clears").O(sid).Str("text");

    public static void SetCodexSummary(string sid, string text, double at) => Store.Update(d =>
    {
        var clears = d.O("session_clears");
        var threads = d.O("codex_threads");
        var previous = clears.O(sid).Strings("previous");
        // Keep retired rollouts under their original chat. Its own id is still used to list and open the session.
        if (threads.Str(sid) is { Length: > 0 } old && old != sid) previous.Add(old);
        threads.Remove(sid);
        clears[sid] = new JsonObject { ["at"] = at, ["text"] = text, ["previous"] = J.Arr(previous) };
    });

    /// <summary>CON-315: summarize the same ordered conversation as the page, without tool I/O or a page-size cutoff.</summary>
    public static string SummaryText(string sid, int max)
    {
        // Never replace a mixed chat with a summary of just its Claude part if the linked rollout is unavailable.
        if (Store.Doc.O("codex_threads").Str(sid) is { Length: > 0 } thread && ThreadRollout(thread) == null) return "";
        var lines = new List<string>();
        foreach (var item in History(sid, int.MaxValue).OfType<JsonObject>())
        {
            var kind = item.Str("kind");
            if (kind == "summary")
                lines.Add(CodexSummary(sid) is { Length: > 0 } saved ? saved : J.Dump(item));
            else if (kind is "user" or "assistant" && item.Str("text").Trim() is { Length: > 0 } text)
                lines.Add($"{kind}: {text}");
        }
        var all = string.Join("\n", lines);
        return all.Length > max ? all[^max..] : all;
    }

    /// <summary>The session's file: Claude's transcript, else Codex's rollout.</summary>
    static string? FileOf(string? sid) => Transcript(sid) ?? Rollout(sid);

    /// <summary>The Codex sessions to list: every rollout but a Codex thread that runs under a Claude session (its other
    /// engine, CON-97) and Codex's own sub-agents.</summary>
    static IEnumerable<string> CodexChats()
    {
        var threads = Store.Doc.O("codex_threads");
        var under = threads.Where(kv => Sid().IsMatch(kv.Key) && kv.Value.Text() != kv.Key).Select(kv => kv.Value.Text()).ToHashSet();
        foreach (var clear in Store.Doc.O("session_clears")) under.UnionWith(clear.Value.Strings("previous"));
        var index = RolloutIndex();
        // a chat that just began on Codex: its file is new, so the folders are read again (at most once a second)
        if (threads.Any(kv => kv.Value.Text() == kv.Key && !index.ContainsKey(kv.Key)) && Now - rolloutsAt >= 1) index = RolloutIndex(true);
        return index.Where(kv => !under.Contains(kv.Key)).Select(kv => kv.Value);
    }

    static bool IsRollout(string path) => Path.GetFileName(path).StartsWith("rollout-", StringComparison.Ordinal);

    /// <summary>What the console itself put before the owner's words in a Codex prompt (memory, the other engine's
    /// context), cut off; "" for Codex's own context messages.</summary>
    static string OwnWords(string text)
    {
        if (text.StartsWith('<') || text.StartsWith("# AGENTS.md", StringComparison.Ordinal)) return "";
        foreach (var end in new[] { "[End of console memory.]\n", "[End of context. My new message:]\n" })
            if (text.IndexOf(end, StringComparison.Ordinal) is var at and >= 0) text = text[(at + end.Length)..];
        return text.StartsWith("[Console memory and rules:]", StringComparison.Ordinal) ? "" : text.Trim();
    }

    static string Said(JsonObject p) =>
        string.Join("\n", p.A("content").OfType<JsonObject>().Where(b => b.Str("type") is "input_text" or "output_text" or "text").Select(b => b.Str("text")));

    /// <summary>{id, cwd, title, …, model, originator} of a rollout, like Info of a transcript; null when it is not a chat
    /// (a sub-agent).</summary>
    static JsonObject CodexInfo(string path, FileInfo st, bool quick = false)
    {
        string cwd = "", first = "", last = "", model = "", origin = "", source = "";
        double created = 0;
        foreach (var line in File.ReadLines(path, Encoding.UTF8))
        {
            if (quick && cwd.Length > 0 && first.Length > 0 && model.Length > 0) break;  // CON-602: its head says enough to open it
            if (J.Obj(line) is not { } o) continue;
            var p = o.O("payload");
            switch (o.Str("type"))
            {
                case "session_meta":
                    if (cwd.Length == 0) (cwd, origin, source) = (p.Str("cwd"), p.Str("originator"), p.Str("thread_source"));
                    if (created == 0) created = When(p.Str("timestamp") is { Length: > 0 } ts ? ts : o.Str("timestamp"));
                    break;
                case "turn_context":
                    if (p.Str("model").Length > 0) model = p.Str("model");
                    break;
                case "response_item" when p.Str("type") == "message" && p.Str("role") == "user":
                    if (OwnWords(Said(p)) is { Length: > 0 } t) { if (first.Length == 0) first = t; last = t; }
                    break;
            }
        }
        first = Files.HideWorkingPaths(first);
        last = Files.HideWorkingPaths(last);
        var id = Path.GetFileNameWithoutExtension(path)[^36..];
        return new JsonObject
        {
            ["id"] = id, ["cwd"] = cwd, ["title"] = Cut(FirstOf(first, id[..8]), 120), ["named"] = false, ["first"] = Cut(first, 3000), ["custom"] = "",
            ["last"] = Cut(last, 200), ["created"] = created > 0 ? created : Unix(st.LastWriteTimeUtc), ["stamped"] = created > 0,
            ["last_activity"] = Unix(st.LastWriteTimeUtc), ["size"] = st.Length, ["model"] = model, ["entrypoint"] = "",
            ["originator"] = origin, ["subagent"] = source is { Length: > 0 } and not "user",
        };
    }

    /// <summary>The visible conversation of a rollout: the owner's words, Codex's answers, its tool calls and their output.</summary>
    static List<JsonObject> CodexItems(string path) =>
        LinesFrom(path, 0).Select(l => CodexRow(l.At, l.Line)).OfType<Row>().SelectMany(r => r.Items).ToList();

    static Row? CodexRow(long place, string line)
    {
        if (J.Obj(line) is not { } o || o.Str("type") != "response_item") return null;
        var p = o.O("payload");
        var at = When(o.Str("timestamp"));
        JsonObject? it = null;
        switch (p.Str("type"))
        {
            case "message" when p.Str("role") == "user":
                if (OwnWords(Said(p)) is { Length: > 0 } u) it = new JsonObject { ["kind"] = "user", ["text"] = u, ["at"] = at > 0 ? at : null };
                break;
            case "message" when p.Str("role") == "assistant":
                if (Said(p).Trim() is { Length: > 0 } a) it = new JsonObject { ["kind"] = "assistant", ["text"] = a, ["at"] = at > 0 ? at : null };
                break;
            case "function_call" or "custom_tool_call" or "local_shell_call":
                var input = p.Str("arguments") is { Length: > 0 } args ? args : p.Str("input");
                it = new JsonObject { ["kind"] = "tool", ["id"] = p.Str("call_id"), ["name"] = p.Str("name") is { Length: > 0 } n ? n : "shell", ["summary"] = Cut(input, 300), ["input"] = new JsonObject() };
                break;
            case "function_call_output" or "custom_tool_call_output":
                var output = p["output"] is JsonValue v ? v.Text() : p.O("output").Str("content");
                it = new JsonObject { ["kind"] = "result", ["id"] = p.Str("call_id"), ["error"] = false, ["text"] = Cut(output, 1500) };
                break;
        }
        return it == null ? null : new Row(place, o, at, [it], it.Str("kind") == "user");
    }

    /// <summary>A Codex session as plain text (the owner's words and Codex's answers), at most `max` characters (its end).</summary>
    static string CodexText(string path, int max)
    {
        var all = string.Join("\n", CodexItems(path).Where(i => i.Str("kind") is "user" or "assistant")
            .Select(i => (i.Str("kind") == "user" ? "User: " : "Codex: ") + i.Str("text")));
        return all.Length > max ? all[^max..] : all;
    }
}
