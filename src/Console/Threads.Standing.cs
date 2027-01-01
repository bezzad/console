using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-564..CON-569: what the scheduler knows about its places and about each waiting task. Its pass writes both; the
/// page (GET /api/threads and the stream) and the reports to the main session only read them, so they never disagree.</summary>
static partial class Threads
{
    /// <summary>CON-565: why a task did not start in the last pass. `By`: the threads that hold it back; `Why`: the reason in words
    /// for the main session; `Reset`: a known time, never a guess.</summary>
    sealed record Held(string Code, string Why = "", DateTimeOffset? Reset = null)
    {
        public IReadOnlyList<string> By { get; init; } = [];
        public IReadOnlyList<AccountBar> Accounts { get; init; } = [];
        public bool Pinned { get; init; }
        public bool Broken { get; init; }
        public (string Code, string Name) Lack { get; init; }
        /// <summary>The threads on each busy account, by its key.</summary>
        public ILookup<string, string>? On { get; init; }

        /// <summary>Everything a card shows, to see a change.</summary>
        public string Key => string.Join("|", new[] { Code, Why, Iso(Reset), $"{Pinned}{Broken}{Lack}" }.Concat(By).Concat(Accounts.Select(a => $"{a.Key} {a.Why} {Iso(a.Reset)}")));
    }

    static readonly ConcurrentDictionary<string, Held> Reasons = new();  // task id -> its reason; a restart looks again at once

    /// <summary>Keep why a task waits; true when its card shows something new. The store is written only for what it keeps.</summary>
    static bool Wait(string id, JsonObject k, Held why)
    {
        var known = Reasons.TryGetValue(k.Str("id"), out var was) && was.Key == why.Key;
        Reasons[k.Str("id")] = why;
        if (k.Str("wait") == why.Code && k.Str("reset") == (Iso(why.Reset) ?? "") && k.Str("wait_why") == why.Why) return !known;
        SaveTask(id, k.Str("id"), task =>
        {
            task["wait"] = why.Code;
            if (Iso(why.Reset) is { } reset) task["reset"] = reset; else task.Remove("reset");
            if (why.Why.Length > 0) task["wait_why"] = why.Why; else task.Remove("wait_why");
        });
        return true;
    }

    /// <summary>The account a running task holds its place on.</summary>
    static string PlaceOf(string id, JsonObject k) =>
        k.Str("engine", EngineOf(Get(id)!)) + "/" + k.Str("account", Get(id)!.Str(k.Str("engine") == "codex" ? "codex_account" : "account", "pc"));

    /// <summary>The threads that hold a place now; `paid`: only those that need an account's room.</summary>
    static List<string> Holders(IEnumerable<(string Id, JsonObject Task)> active, bool paid = false) =>
        active.Where(x => Occupied(Get(x.Id)) && !(paid && x.Task.Bool("free"))).Select(x => x.Id).ToList();

    /// <summary>The same reason with the threads on its busy accounts.</summary>
    static Held OnAccounts(Held held, IEnumerable<(string Id, JsonObject Task)> active)
    {
        var busy = held.Accounts.Where(a => a.Why == "busy").Select(a => a.Key).ToHashSet();
        if (busy.Count == 0) return held;
        var on = active.Where(x => Occupied(Get(x.Id)) && !x.Task.Bool("free")).Select(x => (x.Id, Place: PlaceOf(x.Id, x.Task))).Where(x => busy.Contains(x.Place)).ToLookup(x => x.Place, x => x.Id);
        return held with { By = on.SelectMany(x => x).ToList(), On = on };
    }

    /// <summary>Threads by name for a card; one of another project says which.</summary>
    static JsonArray Named(IEnumerable<string> ids, string parent) => new(ids.Select(id => (Id: id, T: Get(id))).Where(x => x.T != null).Select(x =>
    {
        var o = new JsonObject { ["id"] = x.Id, ["title"] = x.T.Str("title") };
        if (x.T.Str("parent") != parent && x.T.Str("project").Length > 0) o["project"] = x.T.Str("project");
        return (JsonNode?)o;
    }).ToArray());

    /// <summary>CON-565: the reason's parts for the page, which says them in its own language.</summary>
    static void Explain(JsonObject route, JsonObject t, JsonObject k)
    {
        if (k.Str("state") != "queued" || !Reasons.TryGetValue(k.Str("id"), out var held) || held.Code != k.Str("wait")) return;
        var parent = t.Str("parent");
        route["by"] = Named(held.By, parent);
        route["broken"] = held.Broken;
        route["pinned"] = held.Pinned;
        route["accounts"] = new JsonArray(held.Accounts.Select(a =>
        {
            var o = new JsonObject { ["engine"] = a.Engine, ["name"] = a.Name, ["why"] = a.Why };
            if (Iso(a.Reset) is { } reset) o["reset"] = reset;
            if (held.On?[a.Key].ToList() is { Count: > 0 } on) o["by"] = Named(on, parent);
            return (JsonNode?)o;
        }).ToArray());
        if (held.Lack.Code is { Length: > 0 } code) route["refused"] = new JsonObject { ["code"] = code, ["name"] = held.Lack.Name };
    }

    static string At(DateTimeOffset at)
    {
        var local = at.ToLocalTime();
        return local.Date == DateTime.Now.Date ? $"{local:HH:mm}" : $"{local:yyyy-MM-dd HH:mm}";
    }

    /// <summary>CON-406, CON-565: the same reason in words for the main session; "" when the scheduler did not look yet.</summary>
    static string WaitText(JsonObject t, JsonObject k)
    {
        var held = Reasons.GetValueOrDefault(k.Str("id"));
        var all = held == null ? [] : Named(held.By, t.Str("parent")).Select(x => $"\"{x.Str("title")}\"" + (x.Str("project") is { Length: > 0 } p ? $" (project {p})" : "")).ToList();
        var names = string.Join(", ", all.Take(5)) + (all.Count > 5 ? $" and {all.Count - 5} more" : "");
        string By(string words) => names.Length > 0 ? $"{words} {names}" : "";
        var reset = Time(k.Str("reset")) is { } r ? $", next known reset {At(r)}" : "";
        return k.Str("wait") switch
        {
            "slots" => "every place is taken" + By(" by"),
            "room" => "the accounts have no more room" + By(", taken by") + $" ({k.Str("wait_why")}){reset}",
            "capacity" => "no account has room" + (k.Str("wait_why") is { Length: > 0 } bands ? $" ({bands})" : "") + By(", its place is taken by") + reset,
            "refused" => "no fitting model is on: " + k.Str("wait_why"),
            "account" => k.Str("wait_why"),  // CON-560, CON-562
            "conflict" => names.Length > 0 ? "changes the same files as " + names : "another task changes the same files",
            "retry" => (k.Str("wait_why") is { Length: > 0 } net ? net + ", it " : "") + "is tried again" + (Time(k.Str("reset")) is { } at ? " at " + At(at) : k.Str("wait_why").Length > 0 ? " when it is back" : ""),
            "chat" => "its own chat answers a message now",
            _ => "",
        };
    }

    // ---- CON-564: the places --------------------------------------------------------------------------------------------------
    sealed record Places(int Room, bool Unknown, DateTimeOffset? Reset);

    static volatile Places? places;  // of the last pass or look; written with the reservations, under the lock

    /// <summary>The numbers of the queue in all projects, from the store and the accounts' last look. Under the lock.</summary>
    static JsonObject Capacity(Cfg cfg)
    {
        var tasks = AllTasks().ToList();
        var active = tasks.Where(x => x.Task.Str("state") == "running").ToList();
        var working = Holders(active).Count;
        var requests = Gateway.Running;
        var at = places ?? new(cfg.ThreadMax, false, null);
        var limit = Math.Min(cfg.ThreadSlots, at.Room);
        var why = at.Room == 0 ? at.Unknown ? "unknown" : "full" : !cfg.ParallelThreads ? "serial" : limit == cfg.ThreadMax ? "max" : at.Unknown ? "unknown" : "room";
        return new JsonObject
        {
            ["max"] = cfg.ThreadMax, ["parallel"] = cfg.ParallelThreads, ["limit"] = limit, ["room"] = at.Room, ["why"] = why,
            ["running"] = working + requests, ["requests"] = requests, ["resting"] = active.Count - working,  // CON-568: these hold no place
            ["queued"] = tasks.Count(x => x.Task.Str("state") == "queued"), ["reset"] = why is "room" or "full" ? Iso(at.Reset) : null,
        };
    }

    /// <summary>The same with a fresh look at the accounts' kept numbers (no network call).</summary>
    static JsonObject CapacityNow(Cfg cfg)
    {
        var pool = QuotaPool.Snapshot(cfg, Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache")));
        lock (Gate)
        {
            Reservations(cfg, pool, DateTimeOffset.Now, AllTasks().Where(x => x.Task.Str("state") == "running").ToList());
            return Capacity(cfg);
        }
    }

    static readonly object Telling = new();
    static string told = "";
    static int due;

    /// <summary>CON-566: the open main chats with threads hear of new numbers; many changes at once make one look.</summary>
    static void TellCapacity()
    {
        if (ShuttingDown || Interlocked.Exchange(ref due, 1) == 1) return;
        ThreadPool.QueueUserWorkItem(_ =>
        {
            lock (Telling)
            {
                Volatile.Write(ref due, 0);  // a change from here on asks for another look
                try
                {
                    var mains = Chat.Open().Where(c => HasThreads(c.Sid)).ToList();
                    if (mains.Count == 0) { told = ""; return; }  // a page that opens later asks for them
                    var now = CapacityNow(Cfg.Load());
                    if (J.Dump(now) == told) return;
                    told = J.Dump(now);
                    foreach (var c in mains) c.Emit(new JsonObject { ["t"] = "capacity", ["capacity"] = now.DeepClone() });
                }
                catch (Exception e) when (e is IOException or InvalidOperationException or HttpRequestException) { Health.Error($"threads: {e.Message}"); }
            }
        });
    }
}
