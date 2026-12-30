using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The rules of the owner's tasks that need no store and no engine: a title, a prompt's files, what the main session says about
/// a run, and the state of a run (openspec/changes/c29-tasks/design.md §4).</summary>
public static partial class OwnerTaskRules
{
    /// <summary>At most `max` characters, never half of one that needs two.</summary>
    public static string Cut(string s, int max) => s.Length <= max ? s : s[..(max > 0 && char.IsHighSurrogate(s[max - 1]) ? max - 1 : max)];

    public static string OneLine(string s) => new string(s.Select(c => char.IsControl(c) || c is '\u2028' or '\u2029' ? ' ' : c).ToArray()).Trim();

    /// <summary>CON-575: the title a task gets from its content: the first line with words, else the first file's name.</summary>
    public static string TitleFrom(IEnumerable<string> texts, string file, int max)
    {
        var line = texts.SelectMany(t => t.ReplaceLineEndings("\n").Split('\n')).Select(OneLine).FirstOrDefault(l => l.Length > 0) ?? OneLine(file);
        return Cut(line, max).TrimEnd();
    }

    [GeneratedRegex(@"\[\[file:(\d+)\]\]")]
    private static partial Regex FileRef();

    /// <summary>CON-581: a prompt names every file of the task and no other: an unknown number goes, a missing one comes at the end.</summary>
    public static string References(string text, IReadOnlyCollection<long> files)
    {
        var named = new HashSet<long>();
        text = FileRef().Replace(text, m =>
        {
            if (!long.TryParse(m.Groups[1].Value, out var n) || !files.Contains(n)) return "";
            named.Add(n);
            return $"[[file:{n}]]";
        }).Trim();
        var missing = string.Join(' ', files.Where(n => !named.Contains(n)).Select(n => $"[[file:{n}]]"));
        return missing.Length == 0 ? text : $"{text}\n\n{missing}".Trim();
    }

    // ---- what the main session says about a run ----------------------------------------------------------------------------
    public const string Marker = "[[console:task]]";

    [GeneratedRegex(@"^[ \t]*\[\[console:task\]\][ \t]*(.*)$\n?", RegexOptions.Multiline)]
    private static partial Regex WordRe();

    /// <summary>One line of the main session about a run: `done`, `failed` or `question`.</summary>
    public sealed record Word(string Run, string State, string Text);

    /// <summary>The reply without its lines about runs, and what they say. A line that cannot be read says nothing.</summary>
    public static (string Text, IReadOnlyList<Word> Words) Take(string text)
    {
        var words = new List<Word>();
        if (!text.Contains(Marker, StringComparison.Ordinal)) return (text, words);
        foreach (Match m in WordRe().Matches(text))
            if (J.Obj(m.Groups[1].Value.Trim()) is { } o && o.Str("state") is "done" or "failed" or "question")
                words.Add(new(o.Str("run"), o.Str("state"), o.Str("text").Trim()));
        return (WordRe().Replace(text, "").Trim(), words);
    }

    // ---- the state of a run ----------------------------------------------------------------------------------------------------
    /// <summary>What is known about a run: `Handing` its main session gives out work this moment, `Said` its last word, `Works` a linked
    /// thread is at work or waits for a place, a limit or CI, `Busy` its main session answers, `Paused` a limit holds it, `Quiet` nothing
    /// of these for a while.</summary>
    public sealed record Facts(bool Handing = false, string Said = "", int Linked = 0, bool AllDone = false, bool AllCancelled = false, bool Asks = false, bool Works = false,
        bool Busy = false, bool Paused = false, bool Restarted = false, bool Stopped = false, bool Error = false, bool Gone = false, bool AskedEnd = false, bool Quiet = false);

    /// <summary>CON-587..CON-589: the state of a sent run, `ask` when its main session must be asked, and why it failed.</summary>
    public static (string State, string Why) Verdict(Facts f)
    {
        if (f.Handing) return ("running", "");
        if (f.Said == "failed") return ("failed", "reported");
        if (f.Said == "done" && f.Linked > 0 && f.AllDone) return ("done", "");
        if (f.Asks) return ("question", "");
        if (f.Works || f.Paused) return ("running", "");
        if (f.Restarted) return ("failed", "interrupted");
        if (f.Busy) return ("running", "");
        if (f.Stopped) return ("failed", "stopped");
        if (f.Error) return ("failed", "error");
        if (f.Said != "done")
        {
            if (!f.Quiet) return ("running", "");  // a thread's report may be on its way
            if (f.Gone) return ("failed", "stopped");
            if (f.Linked > 0 && f.AllCancelled) return ("failed", "cancelled");
        }
        return f.AskedEnd ? ("failed", "unclear") : ("ask", "");
    }
}
