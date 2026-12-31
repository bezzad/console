using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>c31: a chat for the screen, page by page from the end of its transcripts (CON-600 to CON-602), and the parts it
/// shares with the full history: how a file is read, and what one row of it shows.</summary>
static partial class Sessions
{
    const int Block = 256 * 1024;  // bytes read at once; a longer line doubles it

    // ---- reading a file -------------------------------------------------------------------------------------------
    sealed class Meter { public long Read; }

    static FileStream OpenShared(string path) => new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1);

    /// <summary>The lines from byte `at` on, each with its place; the text is valid until the next one. Whole: its end is written.</summary>
    static IEnumerable<(long At, ReadOnlyMemory<byte> Text, bool Whole)> RawLines(string path, long at, Meter? meter = null)
    {
        using var f = OpenShared(path);
        f.Position = at;
        var buf = new byte[Block];
        var have = 0;
        while (true)
        {
            if (have == buf.Length) Array.Resize(ref buf, buf.Length * 2);
            var n = f.Read(buf, have, buf.Length - have);
            if (meter != null) meter.Read += n;
            if (n == 0)
            {
                if (have > 0) yield return (at, buf.AsMemory(0, have), false);
                yield break;
            }
            var (from, seen) = (0, have);
            have += n;
            for (int cut; (cut = Array.IndexOf(buf, (byte)'\n', seen, have - seen)) >= 0; from = seen = cut + 1)
                yield return (at + from, buf.AsMemory(from, cut - from), true);
            Buffer.BlockCopy(buf, from, buf, 0, have - from);
            have -= from;
            at += from;
        }
    }

    static IEnumerable<(long At, string Line)> LinesFrom(string path, long at, Meter? meter = null) =>
        RawLines(path, at, meter).Select(l => (l.At, Encoding.UTF8.GetString(l.Text.Span)));

    /// <summary>The lines before byte `end`, the last one first. A line is decoded only when all of it is there.</summary>
    static IEnumerable<(long At, string Line)> LinesBack(string path, long end, Meter meter)
    {
        using var f = OpenShared(path);
        var pos = Math.Min(end, f.Length);
        byte[] rest = [];  // the end of a line that begins further back
        var block = Block;
        while (pos > 0)
        {
            var n = (int)Math.Min(block, pos);
            var buf = new byte[n + rest.Length];
            pos -= n;
            f.Position = pos;
            f.ReadExactly(buf, 0, n);
            rest.CopyTo(buf, n);
            meter.Read += n;
            var to = buf.Length;
            while (to > 0)
            {
                var words = buf[to - 1] == (byte)'\n' ? to - 1 : to;
                var from = words == 0 ? 0 : Array.LastIndexOf(buf, (byte)'\n', words - 1) + 1;
                if (from == 0 && pos > 0) break;
                yield return (pos + from, Encoding.UTF8.GetString(buf, from, words - from));
                to = from;
            }
            block = to == buf.Length ? Math.Min(block * 2, 1 << 26) : Block;
            rest = buf[..to];
        }
    }

    /// <summary>The line that starts at this byte, or null when none does.</summary>
    static string? LineAt(string path, long at) => StartsLine(path, at) ? LinesFrom(path, at).Select(l => l.Line).FirstOrDefault() : null;

    static bool StartsLine(string path, long at)
    {
        using var f = OpenShared(path);
        if (at == 0 || at > f.Length) return at == 0;
        f.Position = at - 1;
        return f.ReadByte() == '\n';
    }

    // ---- what a row shows ----------------------------------------------------------------------------------------------
    /// <summary>One row of a transcript: its byte, its time and what the chat shows of it. Starts: a message that begins a turn.</summary>
    sealed record Row(long At, JsonObject O, double When, List<JsonObject> Items, bool Starts)
    {
        public bool Cost => O.Str("type") == "cost-state";
        public bool Summary => O.Bool("isCompactSummary");
        public bool Boundary => O.Str("type") == "system" && O.Str("subtype") == "compact_boundary";
    }

    /// <summary>A row of a Claude transcript; null for one that says nothing about the visible chat.</summary>
    static Row? RowOf(string sid, long place, string line)
    {
        if (J.Obj(line) is not { } o || o.Bool("isSidechain") || o.Bool("isMeta")) return null;
        var type = o.Str("type");
        var at = When(o.Str("timestamp"));
        var items = new List<JsonObject>();
        var row = new Row(place, o, at, items, false);
        if (row.Summary || row.Cost) return row;  // CON-99: never a message; CON-130
        var content = o.O("message")["content"];
        if (row.Boundary)  // CON-99
        {
            var m = o.O("compactMetadata");
            items.Add(new JsonObject { ["kind"] = "compact", ["trigger"] = m.Str("trigger"), ["pre"] = m.Long("preTokens"), ["post"] = m.Long("postTokens") });
        }
        else if (type == "user" || QueuedPrompt(o) != null)  // CON-317: a message sent while Claude works is kept as a queued_command
        {
            if (type != "user") content = QueuedPrompt(o);
            if (content is JsonValue cv)
            {
                if (!cv.Text().StartsWith('<') && !IsErrorReport(cv.Text())) items.Add(new JsonObject { ["kind"] = "user", ["text"] = cv.Text() });
            }
            JsonObject? said = null;
            var blocks = (content as JsonArray ?? []).ToList();
            for (var bi = 0; bi < blocks.Count; bi++)
            {
                if (blocks[bi] is not JsonObject b) continue;
                if (b.Str("type") == "text" && !b.Str("text").StartsWith('<')) items.Add(said = new JsonObject { ["kind"] = "user", ["text"] = b.Str("text") });
                else if (b.Str("type") == "image")  // CON-54: the photo stays in the transcript; the page gets its link
                {
                    if (said == null) items.Add(said = new JsonObject { ["kind"] = "user", ["text"] = "" });
                    if (said["images"] is not JsonArray imgs) said["images"] = imgs = [];
                    imgs.Add((JsonNode)JsonValue.Create($"api/image?sid={sid}&ref=b{place}.{bi}"));
                }
                else if (b.Str("type") == "tool_result")
                    items.Add(new JsonObject
                    {
                        ["kind"] = "result", ["id"] = b.Str("tool_use_id"), ["error"] = b.Bool("is_error"),
                        ["text"] = Cut(b["content"] is JsonValue s ? s.Text() : TextOf(b["content"]), 1500),
                    });
            }
        }
        else if (IsNotice(o))  // CON-138: a red note, never Claude's answer
        {
            if (TextOf(content).Trim() is { Length: > 0 } nt)
            {
                var limit = o.Str("error") == "rate_limit" || LimitText().IsMatch(nt);
                items.Add(new JsonObject
                {
                    ["kind"] = "notice", ["text"] = nt, ["limit"] = limit, ["at"] = at,
                    ["reset"] = limit ? NoticeReset(nt, at, Usage.ResetAt(o.O("rate_limit_info"))) : null,
                });
            }
        }
        else if (type == "assistant")
        {
            foreach (var b in (content as JsonArray ?? []).OfType<JsonObject>())
            {
                if (b.Str("type") == "text" && b.Str("text").Length > 0) items.Add(new JsonObject { ["kind"] = "assistant", ["text"] = b.Str("text") });
                else if (b.Str("type") == "tool_use")
                    items.Add(new JsonObject
                    {
                        ["kind"] = "tool", ["id"] = b.Str("id"), ["name"] = b.Str("name"), ["summary"] = ShortInput(b["input"]),
                        ["input"] = Audit.Scrub(b["input"]),
                    });
            }
        }
        if (at > 0)  // CON-114: when it was said
            foreach (var it in items.Where(i => i.Str("kind") is "user" or "assistant")) it["at"] = at;
        return type == "user" && items.Any(i => i.Str("kind") == "user") ? row with { Starts = true } : row;
    }

    /// <summary>The first compact after the time of a clear is the clear (CON-272).</summary>
    static bool MayClear(Row row, double clearAt) => clearAt > 0 && row.Boundary && row.When >= clearAt - 2;

    /// <summary>The rows, first to last, as the visible chat: each turn with its ✓ line, and only what came after a clear.
    /// ended: no row follows these.</summary>
    static List<JsonObject> Assemble(IEnumerable<Row> rows, double clearAt, Turn turn, bool ended)
    {
        var items = new List<JsonObject>();
        JsonObject? summary = null;
        var filled = false;
        foreach (var row in rows)
        {
            if (row.Summary)  // CON-274: the cleared chat's lists come from it
            {
                if (summary == null || filled) continue;
                var lists = SummaryItem(TextOf(row.O.O("message")["content"]), summary.Num("at"));
                foreach (var k in new[] { "open", "decisions", "questions" }) summary[k] = lists[k]!.DeepClone();
                filled = true;
                continue;
            }
            if (row.Cost) { turn.Cost(row.O); continue; }  // CON-130
            if (summary == null && MayClear(row, clearAt))
            {
                items.Clear();  // CON-272: the chat starts again with its summary
                turn.Clear();
                items.Add(summary = SummaryItem("", row.When));
                continue;
            }
            var from = items.Count;
            items.AddRange(row.Items);
            if (row.Starts)  // CON-130: a new turn: the one before is over
            {
                turn.End(items, from, true);
                turn.Start(row.When);
            }
            else if (row.O.Str("type") == "assistant") turn.Answer(row.O);
        }
        if (ended) turn.End(items, items.Count, false);
        return items;
    }

    // ---- a page --------------------------------------------------------------------------------------------------------
    /// <summary>One page of a chat. Older: the cursor of the page before it, null at the chat's start. What has only a time
    /// (a move, a thread's file, a message not written yet) is on the page that Holds it.</summary>
    internal sealed record HistoryPage(JsonArray Items, string? Older, long Read, double From, double Until)
    {
        public bool Holds(double at) => at < Until && (Older == null || at >= From);
    }

    [GeneratedRegex(@"^([0-9a-f-]{36})_(\d{1,15}|e)_(\d{1,15}|e)_(\d{1,12}|e)$", RegexOptions.CultureInvariant)]
    private static partial Regex CursorRe();

    const string Place = "\u0001row", OnCodex = "\u0001codex";  // marks of an item while a page is made

    static bool IsMessage(JsonObject i) => i.Str("kind") is "user" or "assistant" && !i.Str("text").StartsWith(Threads.Tag, StringComparison.Ordinal);

    static double Oldest(IEnumerable<JsonObject> items) => items.Select(i => i.Num("at")).Where(t => t > 0).DefaultIfEmpty(double.PositiveInfinity).Min();

    /// <summary>CON-600 to CON-602: the page before this cursor (null: the last one) with about this many messages and items,
    /// read back from the end of the chat's files. An ArgumentException for a cursor that is none of this chat; null when its
    /// file changed under it.</summary>
    internal static HistoryPage? Page(string sid, string? before, int messages, int most, long read)
    {
        var chain = new List<string>();  // CON-101: the chat and the ones it was carried from
        for (string? at = sid; at != null && !chain.Contains(at) && chain.Count < 10; at = ParentOf(at)) chain.Add(at);
        var part = 0;
        long? claudeEnd = null, codexEnd = null;
        var until = double.PositiveInfinity;
        if (before != null)
        {
            var m = CursorRe().Match(before);
            part = m.Success ? chain.IndexOf(m.Groups[1].Value) : -1;
            if (part < 0) throw new ArgumentException("before: no place of this chat");
            static long? Byte(string s) => s == "e" ? null : long.Parse(s, CultureInfo.InvariantCulture);
            (claudeEnd, codexEnd) = (Byte(m.Groups[2].Value), Byte(m.Groups[3].Value));
            if (m.Groups[4].Value is not "e" and var t) until = double.Parse(t, CultureInfo.InvariantCulture);
        }
        var items = new List<JsonObject>();
        var meter = new Meter();
        var start = false;
        while (true)
        {
            if (Slice(chain[part], claudeEnd, codexEnd, messages - items.Count(IsMessage), most - items.Count, read, meter) is not { } got) return null;
            var (slice, claude, codex, first) = got;
            if (part > 0 && claudeEnd == null && codexEnd == null)  // the end of a chat that was carried on
                items.Insert(0, new JsonObject { ["kind"] = "carried", ["account"] = Store.Doc.O("session_accounts").Str(chain[part - 1]), ["model"] = Known(ModelOf(chain[part - 1])) });
            items.InsertRange(0, slice);
            (claudeEnd, codexEnd) = (claude, codex);
            if (first || claude + codex == 0)
            {
                if (first || part == chain.Count - 1) { start = true; break; }
                part++;
                (claudeEnd, codexEnd) = (null, null);
            }
            if (items.Count(IsMessage) >= messages || items.Count >= most || meter.Read >= read) break;
        }
        var from = Oldest(items);
        static string Text(double? n) => n is { } x && double.IsFinite(x) ? x.ToString("F0", CultureInfo.InvariantCulture) : "e";
        var older = start ? null : $"{chain[part]}_{Text(claudeEnd)}_{Text(codexEnd)}_{Text(Math.Min(from, until))}";
        var page = new HistoryPage([], older, meter.Read, from, until);
        foreach (var m in Store.Doc.A("main_moves").OfType<JsonObject>().Where(m => chain.Contains(m.Str("sid")) && page.Holds(m.Num("at"))))  // CON-420
        {
            var line = (JsonObject)m.DeepClone();
            line["kind"] = "moved";
            var at = items.FindLastIndex(i => i.Num("at") > 0 && i.Num("at") <= m.Num("at")) + 1;
            if (at > 0 || items.FirstOrDefault().Str("kind") != "summary") items.Insert(at, line);  // CON-272: nothing from before a clear
        }
        foreach (var i in items) page.Items.Add((JsonNode)i);
        return page;
    }

    /// <summary>The page of one chat of the chain before these bytes of its two files (null: their ends): its items, the bytes
    /// where the next page ends, and whether the visible chat begins here (a clear); null when a byte is no start of a line.</summary>
    static (List<JsonObject> Items, long Claude, long Codex, bool First)? Slice(string sid, long? claudeEnd, long? codexEnd, int messages, int most, long read, Meter meter)
    {
        var doc = Store.Doc;
        var saved = doc.O("session_clears")[sid] as JsonObject;  // CON-315: only the summary and its new Codex thread
        var thread = doc.O("codex_threads").Str(sid);
        var path = saved == null ? Transcript(sid) : null;
        var rollout = saved == null && path == null ? Rollout(sid)
            : thread.Length > 0 && (saved != null || thread != sid) ? ThreadRollout(thread) : null;
        if (!Fits(path, claudeEnd) || !Fits(rollout, codexEnd)) return null;
        var a = ReadBack((at, line) => RowOf(sid, at, line), path, claudeEnd, saved == null ? doc.O("session_clears").Num(sid) : 0, messages, most, read, meter);
        var b = ReadBack(CodexRow, rollout, codexEnd, 0, messages, most, read, meter);
        foreach (var i in b.Items) i[OnCodex] = true;

        // CON-313: turn by turn; what may come before a turn not read yet waits for the page before
        var (x, y) = (Turns(a.Items), Turns(b.Items));
        static double Since(List<(double At, List<JsonObject> Items)> turns, Back back) => back.Start ? double.NegativeInfinity
            : turns.Where(t => t.Items.Any(i => i.Long(Place) >= back.From)).Select(t => t.At).DefaultIfEmpty(double.PositiveInfinity).First();
        var (xFrom, yFrom) = (Since(x, a), Since(y, b));
        var all = InTimeOrder(x.Where(t => t.At > yFrom).ToList(), y.Where(t => t.At >= xFrom).ToList())
            .Where(i => i.Long(Place) >= (i.Bool(OnCodex) ? b : a).From).ToList();
        var (cut, said) = (all.Count, 0);
        while (cut > 0 && said < messages && all.Count - cut < most) if (IsMessage(all[--cut])) said++;
        while (cut > 0 && cut < all.Count && all[cut - 1].Long(Place) == all[cut].Long(Place) && all[cut - 1].Bool(OnCodex) == all[cut].Bool(OnCodex)) cut--;  // a row stays whole
        all.RemoveRange(0, cut);

        long Next(Back back, bool codex)
        {
            var mine = back.Items.Where(i => i.Long(Place) >= back.From).ToList();
            var shown = all.Where(i => i.Bool(OnCodex) == codex).ToList();
            return shown.Count == mine.Count ? back.Start ? 0 : back.From : shown.Count > 0 ? shown[0].Long(Place) : back.End;
        }
        var (claude, codex) = (Next(a, false), Next(b, true));
        var clear = all.FindLastIndex(i => i.Str("kind") == "summary");
        if (clear > 0) all.RemoveRange(0, clear);  // CON-272: nothing from before a clear, on either engine
        foreach (var i in all) { i.Remove(Place); i.Remove(OnCodex); }
        if (saved != null && codex == 0) all.Insert(0, SummaryItem(saved.Str("text"), saved.Num("at")));
        return (all, claude, codex, clear >= 0 || (saved != null && codex == 0));

        static bool Fits(string? file, long? end) => end is not > 0 || (file != null && StartsLine(file, end.Value));
    }

    /// <summary>What was read back from one file: From: where the page begins; Items: marked with their row, also those of the
    /// begun turn before From; Start: nothing to show is before it.</summary>
    sealed record Back(List<JsonObject> Items, long From, long End, bool Start);

    static Back ReadBack(Func<long, string, Row?> rowOf, string? path, long? before, double clearAt, int messages, int most, long read, Meter all)
    {
        if (path == null || before == 0) return new([], 0, 0, true);
        var meter = new Meter();
        var length = new FileInfo(path).Length;
        var end = before ?? length;
        var rows = new List<Row>();  // the newest first
        var totals = new Dictionary<string, double>();  // CON-130: the totals before the page
        var owed = new HashSet<string>();  // the processes whose total before the page is not found yet
        long from = -1, last = end;
        int said = 0, shown = 0, clear = -1;  // clear: the oldest row that may be the clear, until an older row says so
        bool turn = false, more = false, cleared = false, top = true;  // turn: the first turn's start was read; more: something to show is before it
        bool late = false, answered = false;  // late: a cost before the page's first answer: of the turn before, if one was answered
        void Cleared()  // CON-272: the chat begins here
        {
            rows.RemoveRange(clear + 1, rows.Count - clear - 1);
            from = Math.Max(from, rows[clear].At);
            (clear, turn, cleared) = (-1, true, true);
        }
        // the end of a turn, and its cost, may be written after the page's end
        var after = new List<Row>();
        var ahead = new Meter();
        var ended = true;
        if (end < length)
        {
            var next = false;
            foreach (var (at, line) in LinesFrom(path, end, ahead))
            {
                var row = rowOf(at, line);
                if (ahead.Read > read || (row != null && (next ? Turn.Counts(row.O) : !row.Starts && row.Items.Count > 0))) { ended = false; break; }
                if (row == null) continue;
                foreach (var i in row.Items) i[Place] = row.At;
                after.Add(row);
                if (row.Cost) owed.Add(Turn.CostKey(row.O));
                next |= row.Starts;
            }
        }
        foreach (var (at, line) in LinesBack(path, end, meter))
        {
            if (from < 0 && meter.Read > read && last < end) from = last;
            if (from >= 0 && ((turn && owed.Count == 0 && clear < 0 && (!late || answered)) || meter.Read > 2 * read)) { top = false; break; }
            last = at;
            if (rowOf(at, line) is not { } row) continue;
            if (row.When > 0)
            {
                owed.RemoveWhere(k => double.TryParse(k, CultureInfo.InvariantCulture, out var ms) && ms > row.When * 1000);  // older than the process: its total was 0
                if (clear >= 0 && row.When < clearAt - 2) Cleared();
                if (row.When < clearAt - 2) late = false;  // CON-272: no turn from before the clear is shown
            }
            if (turn)  // only what the page still has to know
            {
                more |= row.Items.Count > 0;
                answered |= Turn.Counts(row.O);
                if (MayClear(row, clearAt)) clear = -1;  // the clear is older than this page
                if (row.Cost && Turn.CostKey(row.O) is var known && owed.Remove(known)) totals[known] = row.O.Num("totalCostUSD");
                continue;
            }
            rows.Add(row);
            if (row.Cost) owed.Add(Turn.CostKey(row.O));
            if (MayClear(row, clearAt)) clear = rows.Count - 1;
            foreach (var i in row.Items) i[Place] = row.At;
            if (from < 0)
            {
                said += row.Items.Count(IsMessage);
                shown += row.Items.Count;
                if (said >= messages || shown >= most) from = row.At;
            }
            if (from >= 0 && row.Starts)
            {
                turn = true;
                late = rows.AsEnumerable().Reverse().TakeWhile(r => !Turn.Counts(r.O)).Any(r => r.Cost);
            }
        }
        if (clear >= 0) Cleared();  // the file's start; or the limit, and then never something from before a clear
        else if (from < 0) from = 0;
        if (!top) foreach (var k in owed) totals[k] = double.NaN;
        var cutTurn = !turn && !top;
        var start = cleared ? from == rows[^1].At : top && !more && !rows.Any(r => r.At < from && r.Items.Count > 0);
        rows.Reverse();
        var place = rows.Count > 0 ? rows[0].At : 0;

        rows.AddRange(after);
        var items = Assemble(rows, cleared ? clearAt : 0, new Turn(totals, cutTurn, late && (answered || !top)), ended);
        foreach (var i in items)
        {
            if (i.ContainsKey(Place)) place = i.Long(Place); else i[Place] = place;  // a ✓ line belongs to the row before it
        }
        if (items.FindIndex(i => i.Long(Place) >= end) is var stop and >= 0) items.RemoveRange(stop, items.Count - stop);
        all.Read += meter.Read + ahead.Read;
        return new(items, from, end, start);
    }
}
