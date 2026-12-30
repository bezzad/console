using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-585: the threads of a run of the owner's tasks (<see cref="OwnerTasks"/>). A task of a thread has the run it was made for
/// (`run`); a thread that took the place of an ended one has the ids before it (`instead`).</summary>
static partial class Threads
{
    /// <summary>A thread of a run: `Last` is the state of its last task there; `Works` while it runs, waits for its place, a limit or CI,
    /// or its last turn is being judged.</summary>
    public sealed record Part(string Id, string Title, string Sid, string Summary, string State, string Last, bool Works);

    /// <summary>The threads of a run, without those another one of it replaced, oldest first.</summary>
    public static List<Part> OfRun(string run)
    {
        lock (Gate)
        {
            var mine = Doc.Where(kv => TasksOf(kv.Value).Any(k => k.Str("run") == run)).ToList();
            var replaced = mine.SelectMany(kv => kv.Value.Strings("instead")).ToHashSet();
            return mine.Where(kv => !replaced.Contains(kv.Key)).OrderBy(kv => kv.Value.Num("created")).Select(kv =>
            {
                var tasks = TasksOf(kv.Value).Where(k => k.Str("run") is var r && (r == run || r.Length == 0)).ToList();
                return new Part(kv.Key, kv.Value.Str("title"), kv.Value.Str("sid"), kv.Value.Str("summary"), kv.Value.Str("state"), tasks[^1].Str("state"),
                    Judging.Contains(kv.Key) || tasks.Any(k => Goes(kv.Key, k)));
            }).ToList();
        }
    }

    /// <summary>The runs with a thread at work, also of a run that is over.</summary>
    public static HashSet<string> RunsAtWork()
    {
        lock (Gate)
            return Doc.SelectMany(kv => TasksOf(kv.Value).Where(k => k.Str("run").Length > 0 && (Judging.Contains(kv.Key) || Goes(kv.Key, k)))).Select(k => k.Str("run")).ToHashSet();
    }

    /// <summary>The run of a thread's last task that has one, or null.</summary>
    public static string? RunOf(string id) => TasksOf(Get(id)).LastOrDefault(k => k.Str("run").Length > 0)?.Str("run");

    /// <summary>The state a thread shows, or "" when it is gone.</summary>
    public static string StateOf(string id) => Item(id).Str("state");

    /// <summary>Does this task go on by itself: it runs (a limit, CI and a question too), or waits for one that does? Not when it needs a
    /// look, or stands behind a task that did not end as done. Under the lock.</summary>
    static bool Goes(string id, JsonObject k, int depth = 0) => k.Str("state") switch
    {
        "running" => Get(id)?.Str("state") != "look",
        "queued" => depth < 100 && k["after"] is null or JsonArray && k.Strings("after").All(edge => AllTasks().FirstOrDefault(x => x.Task.Str("id") == edge) is { Task: not null } p
            && (p.Task.Str("state") == "done" || Goes(p.Id, p.Task, depth + 1))),
        _ => false,
    };

    /// <summary>CON-324: the threads a hand takes the place of: the ended one it named, and those that one had replaced. Under the lock.</summary>
    static List<string> Instead(string parent, string named, string into)
    {
        if (named.Length == 0 || IdOf(parent, named) is not { } old || old == into) return [];
        return Doc.Where(kv => kv.Key != into && !AtWork(kv.Value) && kv.Value.Strings("instead").Contains(old)).Select(kv => kv.Key).Prepend(old).ToList();
    }
}
