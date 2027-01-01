using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

[CollectionDefinition(nameof(HistoryPageTests), DisableParallelization = true)]
public class OwnFolders;

/// <summary>c31: a chat read page by page from the end of its transcripts is the same conversation as the full history.
/// Made-up transcripts in a temp folder; nothing real is read.</summary>
[Collection(nameof(HistoryPageTests))]
public sealed class HistoryPageTests : IDisposable
{
    const long Plenty = 1L << 28;
    readonly string root = Directory.CreateTempSubdirectory("console-history-").FullName;
    readonly Dictionary<string, string?> was = new();
    double clock = 1_790_000_000;
    int said;

    public HistoryPageTests()
    {
        foreach (var (name, at) in new[] { ("DALAN_CONSOLE_HOME", "home"), ("CLAUDE_PROJECTS", "projects"), ("CODEX_HOME", "codex"), ("DALAN_CONSOLE_FILES", "files") })
        {
            was[name] = Environment.GetEnvironmentVariable(name);
            Directory.CreateDirectory(Path.Combine(root, at));
            Environment.SetEnvironmentVariable(name, Path.Combine(root, at));
        }
        Directory.CreateDirectory(Path.Combine(root, "projects", "work"));
        Directory.CreateDirectory(Path.Combine(root, "codex", "sessions", "2026", "12", "15"));
        Sessions.RolloutsChanged();
        Store.Reset();  // each test has its own store and the key of it
    }

    public void Dispose()
    {
        foreach (var (name, value) in was) Environment.SetEnvironmentVariable(name, value);
        Sessions.RolloutsChanged();
        Store.Reset();
        Directory.Delete(root, true);
    }

    // ---- made-up transcripts
    static string Id(int n) => $"abcdef{n:x2}-bbbb-cccc-dddd-eeeeeeeeeeee";
    string Claude(string sid) => Path.Combine(root, "projects", "work", sid + ".jsonl");
    string Codex(string sid) => Path.Combine(root, "codex", "sessions", "2026", "12", "15", $"rollout-2026-12-15T10-00-00-{sid}.jsonl");
    string Stamp(double step = 1) => DateTimeOffset.FromUnixTimeSeconds((long)(clock += step)).UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'.000Z'", CultureInfo.InvariantCulture);
    static string Row(JsonObject o) => J.Dump(o) + "\n";
    static JsonArray Blocks(params JsonNode[] blocks) => new([.. blocks]);
    static JsonObject Text(string text) => new() { ["type"] = "text", ["text"] = text };
    static JsonObject Usage(int n) => new() { ["input_tokens"] = n, ["output_tokens"] = 5 };

    string User(JsonNode content) => Row(new() { ["type"] = "user", ["timestamp"] = Stamp(), ["message"] = new JsonObject { ["role"] = "user", ["content"] = content } });
    string Says(string id, JsonNode block, string stop) => Row(new() { ["type"] = "assistant", ["timestamp"] = Stamp(),
        ["message"] = new JsonObject { ["id"] = id, ["model"] = "claude-opus-5-5", ["stop_reason"] = stop, ["usage"] = Usage(1000 + said), ["content"] = Blocks(block) } });
    static string Cost(double total, long process) => Row(new() { ["type"] = "cost-state", ["totalCostUSD"] = total, ["startTime"] = process });
    string Boundary() => Row(new() { ["type"] = "system", ["subtype"] = "compact_boundary", ["timestamp"] = Stamp(), ["compactMetadata"] = new JsonObject { ["trigger"] = "manual", ["preTokens"] = 90000, ["postTokens"] = 5000 } })
        + Row(new() { ["type"] = "user", ["isCompactSummary"] = true, ["timestamp"] = Stamp(0), ["message"] = new JsonObject { ["content"] = $"<owner-summary><open>- left {said}</open></owner-summary>" } });

    /// <summary>Turns of a Claude session with everything its transcript can have.</summary>
    string Talk(Random random, int turns, ref double total, ref long process)
    {
        var s = new StringBuilder();
        for (var i = 0; i < turns; i++)
        {
            var n = ++said;
            var late = random.Next(3) == 0;
            if (random.Next(9) == 0) (process, total) = ((long)clock * 1000, 0);
            if (!late) total += 0.25;
            if (!late && random.Next(5) > 0) s.Append(Cost(total, process));
            s.Append(random.Next(6) switch
            {
                0 => User(Blocks(Text($"question {n} سلام"), new JsonObject { ["type"] = "image", ["source"] = new JsonObject { ["type"] = "base64", ["data"] = "AAAA" } })),
                1 => User($"[Console thread] The thread \"T{n}\" is done."),
                _ => User($"question {n} — سلام دنیا"),
            });
            if (late) s.Append(Cost(total += 0.25, process));
            if (random.Next(4) == 0) s.Append(Row(new() { ["type"] = "progress", ["data"] = new string('p', random.Next(3000)) }));
            var steps = random.Next(12) == 0 ? 60 : random.Next(4);
            for (var k = 0; k < steps; k++)
            {
                if (random.Next(5) == 0) s.Append(Says($"m{n}.{k}", Text($"step {n}.{k} می‌روم"), "tool_use"));
                s.Append(Says($"m{n}.{k}", new JsonObject { ["type"] = "tool_use", ["id"] = $"t{n}.{k}", ["name"] = "Bash", ["input"] = new JsonObject { ["command"] = $"echo {k}" } }, "tool_use"));
                s.Append(User(Blocks(new JsonObject { ["type"] = "tool_result", ["tool_use_id"] = $"t{n}.{k}", ["content"] = $"out {n}.{k}" })));
                if (random.Next(8) == 0) s.Append(Row(new() { ["type"] = "attachment", ["timestamp"] = Stamp(), ["attachment"] = new JsonObject { ["type"] = "queued_command", ["prompt"] = $"meanwhile {n}.{k}" } }));
                if (random.Next(8) == 0) s.Append(Row(new() { ["type"] = "assistant", ["isSidechain"] = true, ["message"] = new JsonObject { ["content"] = Blocks(Text("a helper")) } }));
            }
            if (random.Next(10) == 0) s.Append(Row(new() { ["type"] = "assistant", ["isApiErrorMessage"] = true, ["timestamp"] = Stamp(), ["message"] = new JsonObject { ["model"] = "<synthetic>", ["content"] = Blocks(Text("API Error")) } }));
            else s.Append(Says($"m{n}", Text($"answer {n} ✓ پاسخ"), "end_turn"));
            if (random.Next(9) == 0) s.Append(Boundary());
        }
        return s.ToString();
    }

    string Talk(int seed, int turns)
    {
        double total = 0; long process = (long)clock * 1000;
        return Talk(new Random(seed), turns, ref total, ref process);
    }

    string CodexTurn()
    {
        var n = ++said;
        JsonObject Message(string role, string text) => new() { ["type"] = "message", ["role"] = role, ["content"] = Blocks(new JsonObject { ["type"] = role == "user" ? "input_text" : "output_text", ["text"] = text }) };
        string Item(JsonObject payload) => Row(new() { ["type"] = "response_item", ["timestamp"] = Stamp(), ["payload"] = payload });
        return Item(Message("user", $"codex question {n}")) + Item(new() { ["type"] = "function_call", ["call_id"] = $"c{n}", ["name"] = "shell", ["arguments"] = "ls" })
            + Item(new() { ["type"] = "function_call_output", ["call_id"] = $"c{n}", ["output"] = $"files {n}" }) + Item(Message("assistant", $"codex answer {n}"));
    }

    // ---- reading them
    static readonly string[] Messages = ["user", "assistant"];
    static int Count(IEnumerable<JsonNode?> items) => items.Count(i => Messages.Contains(i.Str("kind")) && !i.Str("text").StartsWith("[Console thread]", StringComparison.Ordinal));
    static List<string> Full(string sid) => Sessions.History(sid, int.MaxValue).Select(i => J.Dump(i)).ToList();

    static List<string> Joined(string sid, int messages, int most, long read = Plenty)
    {
        var all = new List<string>();
        var seen = new HashSet<string>();
        string? before = null;
        do
        {
            var page = Sessions.Page(sid, before, messages, most, read);
            Assert.NotNull(page);
            Assert.InRange(Count(page.Items), 0, messages + 2);  // a row may hold more than one message
            Assert.InRange(page.Items.Count, 0, most + 5);
            all.InsertRange(0, page.Items.Select(i => J.Dump(i)));
            if ((before = page.Older) != null) Assert.True(seen.Add(before), "the same page again");
        } while (before != null);
        return all;
    }

    [Theory, Trait("Rule", "CON-601"), Trait("Rule", "CON-600")]
    [InlineData(1, 20, 200)]
    [InlineData(2, 1, 1000)]
    [InlineData(3, 7, 25)]
    [InlineData(4, 3, 9)]
    [InlineData(5, 20, 30)]
    [InlineData(6, 50, 1)]
    [InlineData(7, 2, 40)]
    public void The_pages_of_a_chat_are_its_full_history(int seed, int messages, int most)
    {
        File.WriteAllText(Claude(Id(1)), Talk(seed, 120));
        Assert.Equal(Full(Id(1)), Joined(Id(1), messages, most));
    }

    [Theory, Trait("Rule", "CON-601")]
    [InlineData(11, 20, 200)]
    [InlineData(12, 2, 9)]
    [InlineData(13, 1, 1)]
    public void Nothing_from_before_a_clear_is_on_any_page(int seed, int messages, int most)
    {
        var before = Talk(seed, 60);
        Sessions.SetCleared(Id(1), clock + 5);
        clock += 9;
        File.WriteAllText(Claude(Id(1)), before + Boundary() + Talk(seed + 100, 70));  // with later compacts of its own
        var full = Full(Id(1));
        Assert.Contains("\"summary\"", full[0]);
        Assert.Equal(full, Joined(Id(1), messages, most));
    }

    [Theory, Trait("Rule", "CON-601")]
    [InlineData(21, 20, 200)]
    [InlineData(22, 3, 10)]
    [InlineData(23, 1, 1)]
    public void Carried_chats_and_moves_have_one_place(int seed, int messages, int most)
    {
        for (var n = 1; n <= 3; n++)
        {
            File.WriteAllText(Claude(Id(n)), Talk(seed + n, 40));
            Sessions.AddMove(Id(n), new JsonObject { ["at"] = clock - 100.5, ["why"] = "limit", ["engine"] = "claude", ["account"] = "a" + n });
            if (n > 1) Sessions.SetParent(Id(n), Id(n - 1));
        }
        Sessions.AddMove(Id(1), new JsonObject { ["at"] = 5, ["why"] = "limit", ["engine"] = "claude", ["account"] = "first" });
        var full = Full(Id(3));
        Assert.Equal(4, full.Count(i => i.Contains("\"moved\"")));
        Assert.Equal(2, full.Count(i => i.Contains("\"carried\"")));
        Assert.Equal(full, Joined(Id(3), messages, most));
    }

    /// <summary>A chat carried from Id(1) to Id(last), two turns in each.</summary>
    void Carried(int last)
    {
        string Turn() => User($"question {++said}.") + Says($"m{said}", Text($"answer {said}."), "end_turn");
        for (var n = 1; n <= last; n++)
        {
            File.WriteAllText(Claude(Id(n)), Turn() + Turn());
            if (n > 1) Sessions.SetParent(Id(n), Id(n - 1));
        }
    }

    [Theory, Trait("Rule", "CON-137"), Trait("Rule", "CON-601")]
    [InlineData(11)]
    [InlineData(12)]
    [InlineData(60)]
    public void A_chat_carried_many_times_is_one_chat(int last)
    {
        Carried(last);
        foreach (var restarted in new[] { false, true })
        {
            if (restarted) Store.Reset();
            foreach (var n in new[] { 1, 2, last / 2, last }) Assert.Equal(Id(last), Sessions.Latest(Id(n)));
            var full = Full(Id(last));
            Assert.Equal(last - 1, full.Count(i => i.Contains("\"carried\"")));
            for (var n = 1; n <= said; n++) Assert.Single(full, i => i.Contains($"answer {n}."));
            Assert.Equal(full, Joined(Id(last), 20, 200));
            Assert.Equal(full, Joined(Id(last), 3, 10));
            Assert.Equal(full[^40..], Sessions.History(Id(last), 40).Select(i => J.Dump(i)));
            string Title(int n) => Sessions.Find(Cfg.Load(), Id(n), quick: true).Str("title");
            Assert.Equal(Title(1), Title(last));
        }
        // the newest page reads the newest sessions only
        Assert.InRange(Sessions.Page(Id(last), null, 2, 200, Plenty)!.Read, 1, Enumerable.Range(last - 2, 3).Sum(n => new FileInfo(Claude(Id(n))).Length));
    }

    [Fact, Trait("Rule", "CON-137")]
    public void A_transcript_that_is_gone_does_not_end_the_chain()
    {
        Carried(14);
        foreach (var n in new[] { 1, 6, 7 }) File.Delete(Claude(Id(n)));
        foreach (var n in new[] { 1, 3, 6, 13 }) Assert.Equal(Id(14), Sessions.Latest(Id(n)));
        var left = Full(Id(14));
        Assert.Equal(22, left.Count(i => i.Contains("answer ")));  // two in each of the eleven that are left
        Assert.Equal(left, Joined(Id(14), 3, 10));
        // one that never wrote a transcript is not the newest; a chat of Codex is
        Sessions.SetParent(Id(15), Id(14));
        Assert.Equal(Id(14), Sessions.Latest(Id(1)));
        File.WriteAllText(Codex(Id(15)), CodexTurn());
        Sessions.RolloutsChanged();
        Assert.Equal(Id(15), Sessions.Latest(Id(1)));
    }

    [Fact, Trait("Rule", "CON-137")]
    public void A_loop_in_the_chain_ends()
    {
        Carried(12);
        Sessions.SetParent(Id(1), Id(12));
        Assert.Contains(Sessions.Latest(Id(5)), Enumerable.Range(1, 12).Select(Id));
        Assert.Equal(Full(Id(12)), Joined(Id(12), 20, 200));
        Sessions.SetParent(Id(20), Id(20));
        Assert.Equal(Id(20), Sessions.Latest(Id(20)));
    }

    [Theory, Trait("Rule", "CON-601")]
    [InlineData(31, 20, 200)]
    [InlineData(32, 3, 10)]
    [InlineData(33, 1, 1)]
    public void Turns_on_both_engines_keep_their_order(int seed, int messages, int most)
    {
        var random = new Random(seed);
        double total = 0; long process = (long)clock * 1000;
        StringBuilder claude = new(), codex = new();
        for (var i = 0; i < 80; i++)
            if (random.Next(2) == 0) claude.Append(Talk(random, 1 + random.Next(6), ref total, ref process)); else codex.Append(CodexTurn());
        File.WriteAllText(Claude(Id(1)), claude.ToString());
        File.WriteAllText(Codex(Id(9)), codex.ToString());
        Store.Update(d => { ((JsonObject)d["codex_threads"]!)[Id(1)] = Id(9); });
        Assert.Equal(Full(Id(1)), Joined(Id(1), messages, most));
    }

    [Theory, Trait("Rule", "CON-601")]
    [InlineData(false)]
    [InlineData(true)]
    public void A_Codex_chat_comes_in_pages_too(bool summarized)
    {
        File.WriteAllText(Codex(Id(9)), string.Concat(Enumerable.Range(0, 120).Select(_ => CodexTurn())));
        var sid = summarized ? Id(1) : Id(9);
        if (summarized)
        {
            Sessions.SetCodexSummary(sid, "<owner-summary><open>- it</open></owner-summary>", clock);
            Store.Update(d => { ((JsonObject)d["codex_threads"]!)[sid] = Id(9); });
        }
        var full = Full(sid);
        Assert.Equal(480 + (summarized ? 1 : 0), full.Count);
        Assert.Equal(full, Joined(sid, 20, 200));
        Assert.Equal(full, Joined(sid, 3, 5));
    }

    [Fact, Trait("Rule", "CON-601")]
    public void A_page_stays_on_its_place_while_the_chat_grows()
    {
        File.WriteAllText(Claude(Id(1)), Talk(41, 90));
        var full = Full(Id(1));
        var first = Sessions.Page(Id(1), null, 20, 200, Plenty)!;
        File.AppendAllText(Claude(Id(1)), Talk(42, 10));
        var older = Joined2(first.Older);
        Assert.Equal(full, [.. older, .. first.Items.Select(i => J.Dump(i))]);

        List<string> Joined2(string? before)
        {
            var all = new List<string>();
            for (; before != null;)
            {
                var page = Sessions.Page(Id(1), before, 20, 200, Plenty)!;
                all.InsertRange(0, page.Items.Select(i => J.Dump(i)));
                before = page.Older;
            }
            return all;
        }
    }

    [Fact, Trait("Rule", "CON-601")]
    public void A_cursor_is_checked()
    {
        File.WriteAllText(Claude(Id(1)), Talk(51, 90));
        File.WriteAllText(Claude(Id(2)), Talk(52, 90));
        var older = Sessions.Page(Id(1), null, 20, 200, Plenty)!.Older;
        Assert.NotNull(older);
        foreach (var bad in new[] { "", "x", older + "x", "../" + older, older.Replace("_", "/"), Sessions.Page(Id(2), null, 20, 200, Plenty)!.Older! })
            Assert.Throws<ArgumentException>(() => Sessions.Page(Id(1), bad, 20, 200, Plenty));
        File.WriteAllText(Claude(Id(1)), "{}\n");  // another file under the same name
        Assert.Null(Sessions.Page(Id(1), older, 20, 200, Plenty));
    }

    [Fact, Trait("Rule", "CON-602")]
    public void A_character_at_a_block_edge_and_a_long_or_unfinished_line_do_no_harm()
    {
        var wide = string.Concat(Enumerable.Repeat("سلام🙂", 90_000));  // 1 MB of characters of 2 and 4 bytes: over several blocks
        File.WriteAllText(Claude(Id(1)), Talk(61, 200) + User("before it") + Says("w", Text(wide), "end_turn") + User("x" + wide) + Talk(62, 3) + "{\"type\":\"user\",\"mess");
        var full = Full(Id(1));
        Assert.DoesNotContain(full, i => i.Contains('\uFFFD'));
        Assert.Equal(full, Joined(Id(1), 20, 200));
    }

    [Fact, Trait("Rule", "CON-602")]
    public void A_page_reads_only_its_end_and_a_small_limit_loses_no_message()
    {
        var line = Row(new() { ["type"] = "progress", ["data"] = new string('p', 50_000) });
        File.WriteAllText(Claude(Id(1)), Talk(71, 200) + string.Concat(Enumerable.Repeat(line, 600)) + Talk(72, 60));
        Assert.InRange(Sessions.Page(Id(1), null, 20, 200, 16 << 20)!.Read, 1, 3 << 20);
        static IEnumerable<string> Words(List<string> items) => items.Where(i => !i.Contains("\"kind\":\"done\""));
        Assert.Equal(Words(Full(Id(1))), Words(Joined(Id(1), 20, 200, 1 << 20)));  // 30 MB with nothing to show between them
    }
}
