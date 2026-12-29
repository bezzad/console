using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-478..CON-482: a task is done only on its real end. A turn that ends while something outside is open (CI, a
/// merge, a release, a background task) leaves the thread `outside` ("Waiting"); one that says nothing clear is asked once and
/// is then `look` ("Needs a look"). In both the task stays `running` in the store, as with a limit, so no `after` is freed.</summary>
static partial class Threads
{
    /// <summary>CON-478, CON-479: how a thread ends a turn (in every dispatch).</summary>
    public const string EndRule = "Your task is done only when you say so: end your last reply with " + TaskEnd.DoneMarker + " on its own line when nothing of it " +
        "is left, also no open pull request, check, merge or release of it. Do not spend a turn waiting for CI, a merge, a server build or a release. " +
        "No long gh run watch, gh pr checks --watch, sleep or polling loop. When only outside work remains, free your place now by ending your turn with one line " +
        TaskEnd.WaitingMarker + " and a few words for what you wait for, and set no timer: the console watches the pull requests you open and the runs after their " +
        "merge, and wakes you when they change. For anything else it wakes you from time to time to look once. Close a pull request you no longer need. With neither line your task is not done.";

    static readonly string[] WaitFields = ["waits", "wait_told", "background", "waits_kind"], DoubtFields = ["wait_told", "unclear", "look"];
    static readonly HashSet<string> Judging = [];  // threads whose ended turn is being judged: still at work for the page

    /// <summary>The thread waits for work outside or needs a look: it holds its task, not a place.</summary>
    static bool Resting(JsonObject? t) => t?.Str("state") is "outside" or "look";

    /// <summary>CON-479, CON-408: a waiting thread keeps its paths until `thread_wait_max` passed.</summary>
    static bool KeepsPaths(JsonObject? t, JsonObject task) => Occupied(t) || (t?.Str("state") == "outside" && !task.Bool("wait_told"));

    /// <summary>CON-481: the tasks that are not over: their own pull requests are followed to the end.</summary>
    internal static HashSet<string> OpenTasks()
    {
        lock (Gate) return AllTasks().Where(x => x.Task.Str("state") is "running" or "queued").Select(x => x.Task.Str("id")).ToHashSet();
    }

    /// <summary>The id of the task a thread runs now, or null.</summary>
    internal static string? RunningTask(string? id)
    {
        if (id == null) return null;
        lock (Gate) return TasksOf(Get(id)).FirstOrDefault(k => k.Str("state") == "running")?.Str("id");
    }

    internal enum Delivery { Direct, Later, Stale, Saved }

    /// <summary>CON-479, CON-482: a watch notice for a resting worker goes through the queue. Save it together with
    /// the watch acknowledgement so a restart cannot lose it. A second notice joins the same pending dispatch.</summary>
    internal static Delivery WatchNotice(Cfg cfg, string sid, double added, string text, Action<JsonObject> acknowledge)
    {
        if (OfSid(Sessions.Latest(sid)) is not { } id) return Delivery.Direct;
        lock (Gate)
        {
            if (Get(id) is not { } t) return Delivery.Direct;
            if (ShuttingDown || Judging.Contains(id)) return Delivery.Later;
            var tasks = TasksOf(t).ToList();
            var task = tasks.FirstOrDefault(k => k.Str("state") == "running");
            if (task == null)
            {
                task = tasks.FirstOrDefault(k => k.Str("state") == "queued");
                if (task == null) return EndedAt(t) is { } ended && added <= ended ? Delivery.Stale : Delivery.Direct;
                if (!task.Bool("resume")) return Delivery.Later;
            }
            else if (!Resting(t) && t.Str("state") != "limited") return Delivery.Later;

            Store.Update(d =>
            {
                var thread = d.O("threads").O(id);
                var k = TasksOf(thread).First(x => x.Str("id") == task.Str("id"));
                if (Resting(thread)) QueueWake(thread, k);
                k.Remove("look_since");  // news: the wait starts again (CON-485)
                if (k["wake"] is not JsonArray notices) k["wake"] = notices = [];
                notices.Add((JsonNode)text);
                thread["updated"] = Sessions.Now;
                acknowledge(d);
            });
        }
        Changed(id);
        Schedule(cfg);
        return Delivery.Saved;
    }

    static void QueueWake(JsonObject thread, JsonObject task)
    {
        task["state"] = "queued";
        task["resume"] = true;
        task["wake_at"] = Sessions.Now;  // age from this wake, so repeated waits cannot outrank older ready work forever
        thread["state"] = "queued";
    }

    /// <summary>CON-486: a woken task that waits for its place.</summary>
    static bool Ready(JsonObject k) => k.Str("state") == "queued" && k.ContainsKey("wake_at");

    /// <summary>When a thread's last task was over by a done, a cancel or a stop by hand; null when it was not.</summary>
    static double? EndedAt(JsonObject t) => TasksOf(t).LastOrDefault() is { } k
        && (k.Str("state") is "done" or "cancelled" || t.Bool("closed") || (k.Str("state") == "stopped" && k.Str("by").Length > 0)) ? k.Num("ended") : null;

    /// <summary>CON-482: a link known before the task was over that a later turn shows again counts as new.</summary>
    internal static bool Over(string sid, double added)
    {
        if (OfSid(Sessions.Latest(sid)) is not { } id) return false;
        lock (Gate) return Get(id) is { } t && EndedAt(t) is { } ended && added <= ended;
    }

    /// <summary>CON-479: Claude starts a turn on its own when a background task ends. Keep the existing lease
    /// only if its place is available. Null tells the chat to interrupt that turn and let the queue resume it.</summary>
    public static string? WokeUp(Cfg cfg, string id)
    {
        if (!Resting(Get(id)))
        {
            if (TasksOf(Get(id)).Any(Ready)) return null;
            return LeaseOf(id);
        }
        cfg = Cfg.Load();
        var pool = QuotaPool.Snapshot(cfg, Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache")));
        string? lease;
        lock (Gate)
        {
            lease = LeaseOf(id);
            if (Get(id) is not { } t || !Resting(t) || lease.Length == 0) return lease;
            var task = TasksOf(t).First(k => k.Str("lease") == lease);
            var active = AllTasks().Where(x => x.Id != id && x.Task.Str("state") == "running").ToList();
            var (count, paid) = Reservations(cfg, pool, DateTimeOffset.Now, active);
            var spec = TaskSpec.FromJson(task["spec"]);
            var model = new Candidate(task.Str("model"), task.Str("engine"), task.Str("effort"));
            var room = task.Bool("free") || paid < pool.Limit && pool.Eligible(model, task.Str("account"), "", true, false,
                spec.Workload == "large" || spec.Scope == "large", false).Any();
            if (count < cfg.ThreadSlots && room && Conflicts(t, task, active).Count == 0) Note(id, "working", publish: false);
            else
            {
                Save(id, thread =>
                {
                    var k = TasksOf(thread).First(x => x.Str("id") == task.Str("id"));
                    QueueWake(thread, k);
                    k["wake"] = new JsonArray("Your background work ended. Check its result and continue your task.");
                });
                lease = null;
            }
        }
        Changed(id);
        return lease;
    }

    /// <summary>Is the end of a turn Claude started by itself the end of the task's turn too? Not while the owner is asked.</summary>
    public static bool Judged(string id, string lease)
    {
        lock (Gate) return Current(id, lease) && (Resting(Get(id)) || Get(id)?.Str("state") == "working");
    }

    /// <summary>CON-478, CON-479: what is known to be open of a task: what will end by itself (Waits), and what will not
    /// (Trouble). `background` are the live background tasks of its session.</summary>
    static (string Waits, string Trouble, bool OnlyBackground) StillOpen(string task, bool saidDone, IReadOnlyList<string> background)
    {
        var (waits, trouble) = PrWatch.OpenOf(task);
        var live = background.Count == 0 ? "" : "a background task of its session" + (background[0].Length > 0 ? $" ({Cut(background[0], 80)})" : "");
        if (live.Length > 0 && saidDone && waits.Count == 0) trouble.Add(live + " still runs: stop it, or wait for its end");
        else if (live.Length > 0) waits.Add(live);
        return (string.Join(", ", waits), string.Join("; ", trouble), live.Length > 0 && waits.Count == 1 && waits[0] == live);
    }

    /// <summary>The words of the one question after an unclear end (CON-480).</summary>
    static string Question(string why) => $"{Tag} Your turn ended, but your task is not done: {why}. If work is left, go on with it now. Else answer with one of these " +
        $"lines at the end: {TaskEnd.DoneMarker} when nothing of it is left, or {TaskEnd.WaitingMarker} and what you wait for.";

    /// <summary>CON-479: once per wait, a thread that waits longer than `thread_wait_max` is told to its main session; its paths
    /// are free then. CON-485: until then, one that waits for what the console cannot see is woken every `thread_wait_check`
    /// seconds for one look.</summary>
    public static void WatchWaits(Cfg cfg)
    {
        if (ShuttingDown) return;
        var late = new List<(string Id, string Parent, string Text)>();
        var looks = new List<string>();
        lock (Gate)
        {
            foreach (var (id, k) in AllTasks().Where(x => x.Task.Str("state") == "running" && Get(x.Id)?.Str("state") == "outside"
                && !x.Task.Bool("wait_told") && Sessions.Now - x.Task.Num("waiting_since") >= cfg.ThreadWaitMax).ToList())
            {
                SaveTask(id, k.Str("id"), x => x["wait_told"] = true);
                late.Add((id, Get(id).Str("parent"), $"The thread \"{Get(id).Str("title")}\" still waits for {k.Str("waits")}, for " +
                    $"{Math.Max(1, (long)(Sessions.Now - k.Num("waiting_since")) / 60)} minutes now. It is not done. Look at what it waits for; continue wakes it, cancel drops its task."));
            }
            foreach (var (id, k) in AllTasks().Where(x => cfg.ThreadWaitCheck > 0 && x.Task.Str("state") == "running" && Get(x.Id)?.Str("state") == "outside"
                && x.Task.Bool("unseen") && !x.Task.Bool("wait_told") && Sessions.Now - x.Task.Num("started") >= cfg.ThreadWaitCheck).ToList())
            {
                Save(id, thread =>
                {
                    var task = TasksOf(thread).First(x => x.Str("id") == k.Str("id"));
                    QueueWake(thread, task);
                    task["look_since"] = k.Num("waiting_since");  // a look does not start the wait again
                    task["wake"] = new JsonArray($"{Tag} You wait for {k.Str("waits")}. The console cannot see that. Look once now, with no loop or sleep. " +
                        $"When it is over, go on with your task; else end your turn again with {TaskEnd.WaitingMarker} and what you wait for.");
                });
                looks.Add(id);
            }
        }
        foreach (var id in looks)
        {
            Audit.Write("thread_wait_look", ("id", id));
            Changed(id);
        }
        if (looks.Count > 0) Schedule(cfg);
        foreach (var (id, parent, text) in late)
        {
            Audit.Write("thread_wait_long", ("id", id));
            Changed(id);
            Report(cfg, parent, text);
        }
    }

    /// <summary>CON-479: this thread's wait ends with its process: a background task it started runs in it.</summary>
    public static bool NeedsProcess(string? id)
    {
        if (id == null) return false;
        lock (Gate) return Get(id) is { } t && t.Str("state") == "outside" && TasksOf(t).Any(k => k.Str("state") == "running" && k.Bool("background") && !k.Bool("wait_told"));
    }

    /// <summary>CON-481: a run of the merge commit of a thread's pull request failed: its main session hears of the problem.</summary>
    internal static void RunFailed(Cfg cfg, string sid, string what)
    {
        if (OfSid(Sessions.Latest(sid)) is { } id && Get(id) is { } t)
            Report(cfg, t.Str("parent"), $"A problem in the thread \"{t.Str("title")}\": {what}. The thread was told and is not done.");
    }
}
