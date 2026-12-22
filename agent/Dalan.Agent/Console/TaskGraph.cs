using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>One queued task as the queue orders it (CON-406): its priority, age in seconds, whether it goes on, how many
/// queued tasks wait for it, and its place in the queue.</summary>
public sealed record QueueItem(string Key, string Priority, long Age, bool Resume, int Waiters, long Seq);

/// <summary>CON-406, CON-407, CON-409: the task graph and the queue's order, as pure functions (tests give the states and
/// the time).</summary>
public static class TaskGraph
{
    /// <summary>CON-407: "ready" when every prerequisite is done; "blocked" with the failed, cancelled or unknown ones
    /// (a broken `after` is unknown); else "waiting" (a prerequisite is queued, running or stopped and may go on).</summary>
    public static (string State, List<string> Blockers) Status(JsonObject k, IReadOnlyDictionary<string, string> states)
    {
        if (k["after"] is { } n && n is not JsonArray) return ("blocked", ["?"]);
        var blockers = new List<string>();
        var waiting = false;
        foreach (var a in k.A("after"))
        {
            var id = a.Text();
            if (id.Length == 0 || !states.TryGetValue(id, out var st) || st is "failed" or "cancelled" or "invalid") blockers.Add(id.Length == 0 ? "?" : id);
            else if (st != "done") waiting = true;
        }
        return blockers.Count > 0 ? ("blocked", blockers) : waiting ? ("waiting", []) : ("ready", []);
    }

    public static bool Ready(JsonObject k, IReadOnlyDictionary<string, string> states) => Status(k, states).State == "ready";

    /// <summary>CON-406: the priority's rank (high 0, normal 1, low 2), one higher per `period` seconds in the queue.</summary>
    public static long Rank(string priority, long age, long period) =>
        (priority switch { "high" => 0, "low" => 2, _ => 1 }) - Math.Max(0, age) / Math.Max(1, period);

    /// <summary>CON-406: priority with aging, then work that goes on, then a task others wait for, then the oldest.</summary>
    public static List<QueueItem> Order(IEnumerable<QueueItem> items, long aging) =>
        items.OrderBy(x => Rank(x.Priority, x.Age, aging)).ThenByDescending(x => x.Resume).ThenByDescending(x => x.Waiters)
            .ThenByDescending(x => x.Age).ThenBy(x => x.Seq).ToList();

    /// <summary>CON-144: the tasks of one answer that cannot run: in a cycle (the edges include each thread's own order) or
    /// after a refused one.</summary>
    public static HashSet<string> Invalid(Dictionary<string, List<string>> edges, HashSet<string> refused)
    {
        var pending = edges.ToDictionary(x => x.Key, x => x.Value.Where(id => edges.ContainsKey(id) || refused.Contains(id)).ToHashSet());
        while (pending.Count != 0)
        {
            var ready = pending.Where(x => x.Value.Count == 0).Select(x => x.Key).ToArray();
            if (ready.Length == 0) break;
            foreach (var key in ready) pending.Remove(key);
            foreach (var deps in pending.Values) deps.ExceptWith(ready);
        }
        return pending.Keys.ToHashSet();
    }

    /// <summary>CON-409: the TDD phase after a turn's markers: a red of kind `assertion` with evidence, then a green with
    /// evidence. A build or other red, a green before a red, or an empty or placeholder evidence changes nothing.</summary>
    public static string Phase(string current, string reply)
    {
        const string marker = "[[console:tdd]]";
        foreach (var line in reply.Split('\n', StringSplitOptions.TrimEntries))
        {
            if (!line.StartsWith(marker, StringComparison.Ordinal) || J.Obj(line[marker.Length..]) is not { } ev ||
                ev.Str("evidence").Trim() is not { Length: >= 3 } evidence || evidence.StartsWith('<')) continue;
            if (ev.Str("phase") == "red" && ev.Str("kind") == "assertion") current = "red";
            else if (ev.Str("phase") == "green" && current == "red") current = "green";
        }
        return current;
    }
}
