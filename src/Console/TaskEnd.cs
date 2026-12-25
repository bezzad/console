using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-478..CON-481: the pure rules of a task's real end: what a thread's last reply says about it, and what the runs
/// after a merge mean.</summary>
public static partial class TaskEnd
{
    public const string DoneMarker = "[[console:done]]";
    public const string WaitingMarker = "[[console:waiting]]";
    internal static readonly string[] Bad = ["FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE", "ERROR"];  // CON-92: GitHub's words for a check that did not pass

    /// <summary>What a thread's last reply said about its end: done, or what it waits for ("" when it said neither).</summary>
    public readonly record struct Ending(bool Done, string? For)
    {
        public string Waits => For ?? "";
        public bool Said => Done || Waits.Length > 0;
    }

    [GeneratedRegex(@"^[ \t]*\[\[console:done\]\][ \t]*", RegexOptions.Multiline)]
    private static partial Regex DoneRe();

    [GeneratedRegex(@"^[ \t]*\[\[console:waiting\]\][ \t]*(?:for[ \t]+)?(.*?)[ \t.]*\r?$\n?", RegexOptions.Multiline)]
    private static partial Regex WaitingRe();

    /// <summary>The reply without its end line, and what it said (waiting wins: one of the two is not over).</summary>
    public static (string Text, Ending End) Take(string text)
    {
        var waits = WaitingRe().Matches(text).LastOrDefault() is { } m ? m.Groups[1].Value is { Length: > 0 } what ? Routing.Cut(what, 200) : "work outside" : null;
        var done = DoneRe().IsMatch(text);
        if (waits == null && !done) return (text, default);
        return (DoneRe().Replace(WaitingRe().Replace(text, ""), "").Trim(), new Ending(done && waits == null, waits));
    }

    // ---- CON-481: the runs of a merge commit --------------------------------------------------------------------------

    /// <summary>The newest run of each workflow of a commit from `gh run list` (newest first), without scheduled ones; null when
    /// gh gave no list.</summary>
    public static JsonArray? RunsOf(string? text)
    {
        JsonArray? list;
        try { list = JsonNode.Parse(text ?? "") as JsonArray; }
        catch (JsonException) { return null; }
        if (list == null) return null;
        return new JsonArray(list.OfType<JsonObject>().Where(r => r.Str("event") != "schedule").OrderByDescending(r => r.Long("databaseId")).DistinctBy(r => r.Str("workflowName"))
            .Select(r => (JsonNode?)new JsonObject
            {
                ["name"] = r.Str("workflowName"), ["id"] = r.Long("databaseId"), ["attempt"] = r.Long("attempt"), ["url"] = r.Str("url"),
                ["state"] = r.Str("status") != "completed" ? "pending" : Bad.Contains(r.Str("conclusion").ToUpperInvariant()) ? "failure" : "success",
            }).ToArray());
    }

    /// <summary>The runs that count over a task's merged pull requests: the newest of each workflow, so the merge that fixed a
    /// failed one replaces it.</summary>
    internal static List<JsonObject> Counting(IEnumerable<JsonObject> merged) => merged.SelectMany(p => p.A("runs").OfType<JsonObject>().Select(r => (Repo: p.Str("repo"), Run: r)))
        .OrderByDescending(x => x.Run.Long("id")).DistinctBy(x => (x.Repo, x.Run.Str("name"))).Select(x => x.Run).ToList();

    /// <summary>Over the merged pull requests of a task: failure, pending, success, or none (no run started).</summary>
    public static string Verdict(IReadOnlyList<JsonObject> merged)
    {
        var runs = Counting(merged);
        return runs.Any(r => r.Str("state") == "failure") ? "failure" : runs.Any(r => r.Str("state") == "pending") ? "pending" : runs.Count > 0 ? "success" : "none";
    }
}
