using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-122..CON-125: threads. A chat that is not a thread is the orchestrator of its project: it hands each real
/// task to a thread (a worker session in the same folder) with <see cref="Marker"/>. A thread is kept in the sealed store
/// ("threads": {id: {parent, title, task, sid, state, summary, created}}); its state follows its chat and its main chat
/// sees it as a card.</summary>
static partial class Threads
{
    public const string Marker = "[[console:thread]]";
    public const string Ask = "[[console:question]]";
    public const string Tag = "[Console thread]";

    [GeneratedRegex(@"^[ \t]*\[\[console:thread\]\][ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex ThreadRe();

    [GeneratedRegex(@"\s*\[\[console:question\]\]\s*")]
    private static partial Regex AskRe();

    public const string ControlMarker = "[[console:control]]";

    /// <summary>CON-305: threads follow the topic and the part of the code a task changes, never the owner's message.</summary>
    public const string TopicRule = "Make threads by topic, not by message: one thread for one topic and the part of the code it " +
        "changes. Split a message with several tasks by topic: tasks on the same topic and code (for example two changes to the " +
        "account settings) go to one thread, a task on another topic (for example the photo upload) to its own thread. A new task " +
        "on the same topic and code as a thread that is still working goes to that thread: use its exact title. A " +
        "different topic always gets a new thread with a new title.";

    /// <summary>CON-323: only a thread at work takes a new task; an ended one never does.</summary>
    public const string LiveRule = "Only a thread still at work (running, waiting for an answer or a permission, or queued) takes a " +
        "new task. A thread that is done, stopped, failed, cancelled or closed never takes a new task: opening it again reads its " +
        "whole old history (it burns tokens) and repeats its old decisions. Give the task to a new thread with a new title; when a " +
        "title names an ended thread, the console makes a new thread and tells you its title.";

    /// <summary>CON-323: how the controls are used, and what the memory line is not for.</summary>
    public const string ControlRule = "continue is only for a stopped or failed task, or one that is paused, waits or needs a look; on a thread that works it does nothing. A " +
        "failed task leaves the queue only by cancel. A stopped task that will not go on: cancel it and close its thread, so the " +
        "queue holds no task that never starts. A thread with a question waits for the owner's answer in its own chat: tell the " +
        "owner; a new task for it only waits behind the question. The " + Memory.Marker + " line is only for the owner's own " +
        "rules: never save these thread rules or any rule of the console with it, they are part of the console.";

    /// <summary>CON-334: the owner gets the last verified state, also when the worker uses another engine.</summary>
    public const string StatusRule = "Say a thread is running only if its latest thread report or queue confirms it. " +
        "A handoff, an old report or silence is no proof. For a stop, failure or usage limit, tell the owner immediately " +
        "with the reason, account and reset time when known. Suggest continue for a stopped or failed task; for a limit say what " +
        "its report says comes next, or suggest switching the thread's account. Say when permission, an answer or a progress check is needed.";

    /// <summary>CON-446: Claude's own timers live in its process, and an unwatched chat ends after <see cref="Chat.IdleClose"/>.
    /// CON-478..CON-480: what done, waiting and a look mean.</summary>
    public const string WaitRule = "A thread is done only when the console says so. A waiting thread (its CI, merge or release is open) is not done, holds " +
        "no place and goes on by itself: send it nothing. For one that needs a look, read its reply, then send continue or cancel. Wait for a limit or a thread by ending your turn, never with a timer or reminder of your session " +
        "(CronCreate, ScheduleWakeup): a chat nobody watches closes after 30 minutes and they are lost; the console goes on by itself.";

    /// <summary>CON-328: a thread removes what it made for its task.</summary>
    public const string CleanupRule = "When your task ends (done, failed or dropped), remove the git worktrees and temporary " +
        "branches you made for it.";

    /// <summary>CON-375, CON-377, CON-379: the setup of a thread, and the usage line.</summary>
    public const string SetupRule = """
        Give each task an id, title, task (goal), deliverables, category (edit, bug, feature, frontend, backend, architecture, tests, docs, copy, image, review or research),
        needs (required code, reasoning, frontend, tests, docs, persian or verified image), preferred (optional skills), complexity and risk (low, medium or high),
        scope and workload (small, medium or large), accept, touches (relative paths or * for integration), why, priority and after (titles).
        Plan all independent tasks now. The console picks model, effort, account and start time. Use preferred_model and preferred_effort for preferences.
        Strong models run medium effort for normal work and high for hard or risky work; ask for xhigh or max only when high was not enough.
        Only pin engine, "account", "model" or "effort" for a hard requirement. Read the actual names with [[console:usage]] on its own line.
        Example of a pin only if listed for photo work: "model": "sol", "effort": "high".
        Example split: API contract, then tests with after ["Contract"], then backend and frontend after ["Tests"], Persian copy after ["Frontend"],
        then integration and review after ["Backend","Copy"]. Use tdd:true for test-first implementation. Workers report [[console:tdd]] red then green.
        Keep small edits together. Review deliverables and acceptance evidence. Never assume cancellation satisfies an edge. Use unblock only after replanning.
        """;

    /// <summary>CON-376, CON-378: how setup is used.</summary>
    public const string SetupControlRule = "a new account moves a paused, stopped or failed task and it goes on where it stopped; " +
        "a model or effort applies from its next turn. When the console tells you a thread's account is near its limit or hit " +
        "it, move the thread to an account with room (check the usage report), or tell the owner when none has room";

    /// <summary>What the orchestrator is told (CON-122, CON-143..CON-147, CON-305, CON-323, CON-328).</summary>
    public const string Rule = "You are the main session (the orchestrator) of this project in a web console. Talk with the owner, plan " +
        "and coordinate; do not do the real work yourself (editing files, builds, tests, long commands or long research). Hand each " +
        "real task to a thread, a worker session in the same folder: put on its own line\n" + Marker +
        " {\"title\": \"<a short title>\", \"task\": \"<the whole task, with everything the thread needs to know>\", \"priority\": \"high|normal|low\", \"after\": [\"<title of a thread this task waits for>\"]}\n" +
        "priority and after are optional. " + SetupRule + " The console keeps a queue: it starts the most urgent tasks whose prerequisites are done, a few " +
        "threads at once, and tells you in a new message when a thread is done, has a question or stops, with the queue. " + TopicRule + " " + LiveRule + " To control a thread, put on its own line\n" + ControlMarker +
        " {\"title\": \"<thread title>\", \"action\": \"stop|continue|cancel|close|priority|setup|unblock|escalate\", \"priority\": \"high|normal|low\", \"account\": \"…\", \"model\": \"…\", \"effort\": \"…\"}\n" +
        "stop interrupts its task (continue goes on with it later), cancel drops its task, close ends its process (its history " +
        "stays; it takes no new task), priority changes a waiting task, setup changes its account, model or effort (" + SetupControlRule + "). " + ControlRule + " " + StatusRule + " " + WaitRule + " Each thread is told: " + CleanupRule + " Do what the owner asks of the threads with these lines. Short answers and questions you " +
        "answer yourself. A task the owner does with you step by step in the chat (for example: open Kafka and check that the message " +
        "arrives) you do yourself, talking with the owner; everything else goes to threads, and you watch them.";

    static readonly string[] Priorities = ["high", "normal", "low"];
    static readonly string[] Actions = ["stop", "continue", "cancel", "close", "priority", "account", "setup", "unblock", "escalate"];
    static int Rank(string p) => Math.Max(0, Array.IndexOf(Priorities, p));

    /// <summary>One task handed by the main session (CON-143).</summary>
    public sealed record HandOrder(string Title, string Task, string Priority, List<string> After, Pick Setup, TaskSpec Spec, List<string> Bad)
    {
        /// <summary>CON-585: the run of the owner's task it names, or "".</summary>
        public string Run { get; init; } = "";
        /// <summary>CON-324: the title of the ended thread it was meant for, or "".</summary>
        public string Moved { get; init; } = "";
    }
    /// <summary>One control of a thread (CON-145, CON-376).</summary>
    public sealed record ControlOrder(string Title, string Action, string Priority, Pick Setup = default);
    /// <summary>CON-375, CON-376: the account, model and effort a hand or a setup names ("" when not named).</summary>
    public readonly record struct Pick(string Account, string Model, string Effort)
    {
        public bool Any => (Account ?? "").Length > 0 || (Model ?? "").Length > 0 || (Effort ?? "").Length > 0;
        public static Pick Of(JsonNode? o) => new(o.Str("account").Trim(), o.Str("model").Trim(), o.Str("effort").Trim());
    }
    /// <summary>CON-375: a new thread's setup when it is made; Hand: its account was named (kept as picked by hand, CON-224).</summary>
    public sealed record NewSetup(string Engine, string Model, string Effort, string Account, string CodexAccount, bool Hand);
    /// <summary>Everything one answer of the main session asked of its threads; Usage: it asked for the accounts' usage (CON-377).</summary>
    public sealed record Orders(List<HandOrder> Hands, List<ControlOrder> Controls, List<string>? Said = null, bool Usage = false)
    {
        public bool Any => Hands.Count > 0 || Controls.Count > 0 || Usage;
    }

    [GeneratedRegex(@"^[ \t]*\[\[console:control\]\][ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex ControlRe();

    public const string UsageMarker = "[[console:usage]]";

    [GeneratedRegex(@"^[ \t]*\[\[console:usage\]\][ \t]*$\n?", RegexOptions.Multiline)]
    private static partial Regex UsageRe();

    static readonly object Gate = new();
    static readonly Dictionary<string, Chat> Chats = new();  // thread id -> its chat while it runs here

    static JsonObject Doc => Store.Doc.O("threads");

    static JsonObject? Get(string id) => Doc[id] as JsonObject;

    static void Save(string id, Action<JsonObject> change) => Store.Update(d =>
    {
        var all = (JsonObject)d["threads"]!;
        if (all[id] is not JsonObject t) all[id] = t = new JsonObject();
        change(t);
        foreach (var k in TasksOf(t).Where(k => k.Str("state") is "done" or "failed" or "cancelled"))
            RouteStats.Record(d, k, k.Str("state"));
        t["updated"] = Sessions.Now;
    });

    /// <summary>Change one task of a thread (by its id) in the store.</summary>
    static void SaveTask(string id, string task, Action<JsonObject> change) => Save(id, t =>
    {
        if (t["tasks"] is JsonArray ks && ks.OfType<JsonObject>().FirstOrDefault(k => k.Str("id") == task) is { } k) change(k);
    });

    static string Cut(string s, int n) => s.Length > n ? s[..n] + "…" : s;

    /// <summary>The reply without the thread and control lines, and what they hold (a bad line is dropped).</summary>
    public static (string Text, Orders Orders) Take(string text)
    {
        var hands = new List<HandOrder>();
        foreach (Match m in ThreadRe().Matches(text))
            if (J.Obj(m.Groups[1].Value.Trim()) is { } o && o.Str("title").Trim() is { Length: > 0 } title && o.Str("task").Trim() is { Length: > 0 } task)
            {
                var (spec, bad) = TaskSpec.Of(o);
                hands.Add(new HandOrder(Cut(title, 80).TrimEnd('…'), task, Priorities.Contains(o.Str("priority")) ? o.Str("priority") : "normal",
                    o.A("after").Select(a => (a as JsonValue)?.TryGetValue(out string? x) == true ? x!.Trim() : "").Where(x => x.Length > 0).Distinct().ToList(), Pick.Of(o), spec, bad) { Run = o.Str("run").Trim() });
            }
        var controls = new List<ControlOrder>();
        foreach (Match m in ControlRe().Matches(text))
            if (J.Obj(m.Groups[1].Value.Trim()) is { } o && o.Str("title").Trim() is { Length: > 0 } title && Actions.Contains(o.Str("action")))
                controls.Add(new ControlOrder(title, o.Str("action"), o.Str("priority"), Pick.Of(o)));
        var usage = UsageRe().IsMatch(text);
        return (UsageRe().Replace(ControlRe().Replace(ThreadRe().Replace(text, ""), ""), "").Trim(), new Orders(hands, controls, Usage: usage));
    }

    /// <summary>CON-125: the reply without the question marker, and whether it had one.</summary>
    public static (string Text, bool Asked) TakeAsk(string text) =>
        AskRe().IsMatch(text) ? (AskRe().Replace(text, "\n").Trim(), true) : (text, false);

    /// <summary>The thread id of a session, or null.</summary>
    public static string? OfSid(string? sid)
    {
        if (sid == null) return null;
        foreach (var (id, v) in Doc) if (v.Str("sid") == sid) return id;
        return null;
    }

    /// <summary>sid -> (main session, title) of every thread with a session.</summary>
    public static Dictionary<string, (string Parent, string Title)> BySid()
    {
        var res = new Dictionary<string, (string, string)>();
        foreach (var (_, v) in Doc) if (v.Str("sid") is { Length: > 0 } sid) res[sid] = (v.Str("parent"), v.Str("title"));
        return res;
    }

    /// <summary>CON-222: a main session that has any thread (its pull requests are its threads', not its own).</summary>
    public static bool HasThreads(string? sid) => sid != null && Doc.Any(kv => kv.Value.Str("parent") == sid);

    /// <summary>The main session of a thread's session, or null.</summary>
    public static string? ParentOf(string? sid) => OfSid(sid) is { } id ? Get(id)?.Str("parent") : null;

    public static string? TitleOf(string? sid) => OfSid(sid) is { } id ? Get(id)?.Str("title") : null;

    static string? IdOf(string parent, string title) =>
        Doc.FirstOrDefault(kv => kv.Value.Str("parent") == parent && kv.Value.Str("title") == title).Key;

    static IEnumerable<JsonObject> TasksOf(JsonNode? t) => t.A("tasks").OfType<JsonObject>();

    /// <summary>Every task of the store: (thread id, task).</summary>
    static IEnumerable<(string Id, JsonObject Task)> AllTasks() =>
        Doc.SelectMany(kv => TasksOf(kv.Value).Select(k => (kv.Key, k)));

    static long seq;
    public static volatile bool ShuttingDown;
    static long NextSeq() => Math.Max(Interlocked.Increment(ref seq), AllTasks().Select(x => x.Task.Long("seq")).DefaultIfEmpty(0).Max() + 1);

    /// <summary>CON-143..CON-145: the orchestrator's answer: each hand is queued on its thread (a new one, or the thread of
    /// the same title), then each control runs; the queue moves on. The main session is told what failed and what a
    /// control did.</summary>
    /// `startRun`: the run of the owner's tasks this turn of the main session started, or "" (CON-585).
    public static void Hand(Cfg cfg, Chat main, Orders orders, string startRun = "")
    {
        if (main.Sid is not { } parent) { main.Emit(new JsonObject { ["t"] = "error", ["text"] = "a thread needs the session's id: send the task again" }); return; }
        var said = new List<string>(orders.Said ?? []);
        cfg = Cfg.Load();
        var hands = new List<(HandOrder Hand, NewSetup? Setup)>();
        var catalog = orders.Hands.Count > 0 ? Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache")) : [];
        foreach (var h0 in orders.Hands)
        {
            var h = h0;
            // CON-400: a bad field is named once; after `route_fix_tries` refusals a soft one is dropped and the task runs
            var refusals = Refused(parent, h.Title, h.Bad.Count > 0);
            if (h.Bad.Count > 0 && !TaskSpec.Hard(h.Bad) && refusals > cfg.Raw.Long("route_fix_tries"))
            {
                said.Add($"\"{h.Title}\" still had invalid fields ({string.Join("; ", h.Bad)}): they were dropped and it runs on the fixed policy.");
                h = h with { Bad = [] };
            }
            // CON-375: a named account sets the engine when only one engine has it
            var named = h.Setup.Account ?? "";
            var engine = h.Setup.Model is { Length: > 0 } hm && hm != "default" ? Accounts.EngineOf(cfg, hm, cfg.ThreadEngine)
                : h.Spec.Engine.Length > 0 ? h.Spec.Engine
                : named.Length > 0 && Accounts.Exists(named) != CodexAccounts.Exists(named) ? (Accounts.Exists(named) ? "claude" : "codex")
                : "";
            var error = named.Length > 0 && (Accounts.Suspended("claude", named) || Accounts.Suspended("codex", named)) ? $"the account \"{named}\" is suspended"  // CON-497
                : h.Bad.Count > 0 ? "invalid " + string.Join("; ", h.Bad) : Check(cfg, engine.Length > 0 ? engine : cfg.ThreadEngine, h.Setup);
            var plan = error.Length == 0 ? Plan(cfg, main.Project, h.Spec with { Engine = engine }, WithPin(cfg, catalog, h.Setup.Model, engine), h.Setup, 0, cfg.ThreadEngine) : null;
            if (error.Length == 0 && plan is { Ok: false }) error = plan.Refused;
            if (error.Length > 0)
            {
                said.Add($"The task for \"{h.Title}\" was not queued: {error}.");
                hands.Add((h, null));  // an invalid vertex: its dependants cannot bind to an older task of the same title
                continue;
            }
            if (h.Spec.Missing && h.Setup.Model is not { Length: > 0 })  // CON-400: the safe policy; its reason shows on the card
                Audit.Write("thread_no_spec", ("parent", parent), ("title", h.Title), ("tier", cfg.Raw.Str("route_missing")));
            var first = plan!.Candidates[0];
            hands.Add((h with { Spec = h.Spec with { Engine = engine } }, new NewSetup(first.Engine, first.Model, first.Effort,
                first.Engine == "claude" && named.Length > 0 ? named : main.Engine == "claude" ? main.Account : AccountGate.ForNew(cfg, "claude"),
                first.Engine == "codex" && named.Length > 0 ? named : main.Engine == "codex" ? main.CodexAccount : AccountGate.ForNew(cfg, "codex"),
                named.Length > 0)));
        }
        var routed = Route(parent, new Orders(hands.Select(x => x.Hand).ToList(), orders.Controls, said));  // CON-324: just before saving
        said = routed.Said ?? said;
        hands = hands.Select((x, i) => (routed.Hands[i], x.Setup)).ToList();
        said.AddRange(Queue(parent, main.Cwd, main.Project, hands, startRun));
        foreach (var c in orders.Controls) said.Add(Control(cfg, parent, c.Title, c.Action, c.Priority, "main session", c.Setup.Account, c.Setup));
        if (orders.Usage) said.Add(UsageText(cfg));  // CON-377
        Schedule(cfg);
        if (said.Count > 0) Report(cfg, parent, string.Join("\n", said));
    }

    static readonly Dictionary<string, int> Refusals = [];

    /// <summary>CON-400: how many times in a row a hand of this title was refused for its fields (reset by a good one).</summary>
    static int Refused(string parent, string title, bool bad)
    {
        lock (Refusals)
        {
            var key = parent + "\n" + title;
            if (!bad) { Refusals.Remove(key); return 0; }
            if (Refusals.Count > 1000) Refusals.Clear();
            return Refusals[key] = Refusals.GetValueOrDefault(key) + 1;
        }
    }

    /// <summary>CON-429: the store never cleans the files folder of a thread at work.</summary>
    public static bool Working(string id) => AtWork(Get(id));

    /// <summary>CON-324: a thread at work: it has a running task (also with a question, a permission or a limit) or a queued one.</summary>
    static bool AtWork(JsonNode? t) => TasksOf(t).Any(k => k.Str("state") is "running" or "queued");

    [GeneratedRegex(@"^(.+) \((\d+)\)$")]
    private static partial Regex Numbered();

    /// <summary>CON-324: an ended thread (done, stopped, failed, cancelled or closed) never takes a new task: a hand whose
    /// title names one goes to a thread of the same name still at work (`Title (N)`), else to a new `Title (N)` with the next
    /// free N. Each move is said, for the main session. Reads only; the queue checks it again when it saves.</summary>
    public static Orders Route(string? parent, Orders o)
    {
        if (parent == null || o.Hands.Count == 0) return o;
        var said = new List<string>(o.Said ?? []);
        var moved = new Dictionary<string, string>();
        foreach (var h in o.Hands)
        {
            if (moved.ContainsKey(h.Title) || IdOf(parent, h.Title) is not { } id || AtWork(Get(id))) continue;
            var root = Numbered().Match(h.Title) is { Success: true } m ? m.Groups[1].Value : h.Title;
            string Name(int n) => n == 1 ? root : $"{root} ({n})";
            var live = Enumerable.Range(1, 99).Select(Name).LastOrDefault(x => x != h.Title && IdOf(parent, x) is { } other && AtWork(Get(other)));
            var to = live ?? Enumerable.Range(2, 999).Select(Name).First(x => IdOf(parent, x) == null && !moved.ContainsValue(x));
            moved[h.Title] = to;
            said.Add(live != null
                ? $"\"{h.Title}\" has ended and takes no new task: the task went to \"{to}\", the thread on that topic still at work."
                : $"\"{h.Title}\" has ended (done, stopped, failed, cancelled or closed) and takes no new task: the task went to a new thread \"{to}\".");
            Audit.Write("thread_hand_moved", ("parent", parent), ("from", h.Title), ("to", to));
        }
        if (moved.Count == 0) return o;
        string R(string x) => moved.TryGetValue(x, out var n) ? n : x;
        return o with { Hands = o.Hands.Select(h => h with { Title = R(h.Title), Moved = moved.ContainsKey(h.Title) ? h.Title : h.Moved, After = h.After.Select(R).Distinct().ToList() }).ToList(), Said = said };
    }

    /// <summary>CON-143, CON-144: put the hands in the store as queued tasks; a hand that names an unknown thread or makes a
    /// cycle is refused. Returns the refusals, for the main session.</summary>
    static List<string> Queue(string parent, string? cwd, string? project, List<(HandOrder Hand, NewSetup? Setup)> hands, string startRun = "")
    {
        var said = new List<string>();
        var made = new List<string>();
        lock (Gate)
        {
            // 1. a task id for each hand, and its thread (an existing one, or one to make)
            var plan = hands.Select(x => (Hand: x.Hand, Task: "k" + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(5)),
                Thread: IdOf(parent, x.Hand.Title) ?? "", After: new List<string>(), Ok: x.Setup != null, x.Setup)).ToList();
            var newIds = new Dictionary<string, string>();
            for (var i = 0; i < plan.Count; i++)
                if (plan[i].Thread.Length == 0)
                    plan[i] = plan[i] with { Thread = newIds.TryGetValue(plan[i].Hand.Title, out var nid) ? nid : newIds[plan[i].Hand.Title] = "t" + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(5)) };
            // CON-400: the same hand again (a repeated answer, a resume) is not queued twice; a task id is one open task
            var open = Doc.Where(x => x.Value.Str("parent") == parent).SelectMany(x => TasksOf(x.Value).Select(k => (Thread: x.Key, Task: k)))
                .Where(x => x.Task.Str("state") is "queued" or "running").ToList();
            var keys = open.Select(x => x.Task.O("spec").Str("id")).Where(key => key != "").ToHashSet();
            for (var i = 0; i < plan.Count; i++)
            {
                if (!plan[i].Ok) continue;
                if (open.Any(x => x.Thread == plan[i].Thread && x.Task.Str("task") == plan[i].Hand.Task))
                {
                    said.Add($"The task for \"{plan[i].Hand.Title}\" is already queued or running: it was not queued again.");
                    plan[i] = plan[i] with { Ok = false };
                }
                else if (plan[i].Hand.Spec.Key is { Length: > 0 } key && !keys.Add(key))
                {
                    said.Add($"The task for \"{plan[i].Hand.Title}\" was not queued: the id \"{key}\" belongs to another open task.");
                    plan[i] = plan[i] with { Ok = false };
                }
            }
            // 2. each prerequisite: the last task of that title in this answer before it, else the thread's latest task
            for (var i = 0; i < plan.Count; i++)
                foreach (var a in plan[i].Hand.After)
                {
                    var here = plan.Take(i).LastOrDefault(p => p.Hand.Title == a);
                    var later = plan.Skip(i + 1).FirstOrDefault(p => p.Hand.Title == a);
                    if (here.Task != null) plan[i].After.Add(here.Task);
                    else if (later.Task != null) plan[i].After.Add(later.Task);  // checked for a cycle below
                    else if (IdOf(parent, a) is { } tid)
                    {
                        if (TasksOf(Get(tid)).LastOrDefault() is { } last && last.Str("id") != "") plan[i].After.Add(last.Str("id"));
                        else { plan[i] = plan[i] with { Ok = false }; said.Add("Missing prerequisite task."); }
                    }
                    else { said.Add($"The task for \"{plan[i].Hand.Title}\" was not queued: there is no thread \"{a}\" to wait for."); plan[i] = plan[i] with { Ok = false }; }
                }
            // 3. a cycle among the new tasks (A after B and B after A) is refused
            var edges = plan.Where(p => p.Ok).ToDictionary(p => p.Task, p => p.After.ToList());
            foreach (var group in plan.Where(x => x.Ok).GroupBy(x => x.Thread))
            {
                string? prev = null;
                foreach (var item in group)
                {
                    if (prev != null) edges[item.Task].Add(prev);
                    prev = item.Task;
                }
            }
            var invalid = TaskGraph.Invalid(edges, plan.Where(x => !x.Ok).Select(x => x.Task).ToHashSet());
            for (var i = 0; i < plan.Count; i++)
                if (invalid.Contains(plan[i].Task))
                {
                    said.Add($"The task for \"{plan[i].Hand.Title}\" was not queued: cycle or rejected prerequisite.");
                    plan[i] = plan[i] with { Ok = false };
                }
            // 4. saved
            foreach (var p in plan.Where(p => p.Ok))
            {
                var fresh = Get(p.Thread) == null;
                var s = NextSeq();
                var instead = Instead(parent, p.Hand.Moved, p.Thread);
                var run = OwnerTasks.RunFor(parent, p.Hand.Run, startRun, instead.Count > 0 ? RunOf(instead[0]) ?? "" : "");
                Save(p.Thread, t =>
                {
                    if (instead.Count > 0) t["instead"] = J.Arr(t.Strings("instead").Union(instead));
                    if (fresh)
                    {
                        // CON-354, CON-375: a new thread's setup, once, when created: a preview until dispatch
                        var su = p.Setup!;
                        t["engine"] = su.Engine; t["model"] = su.Model; t["effort"] = su.Effort;
                        if (su.Hand) t["account_hand"] = true;
                        t["parent"] = parent; t["title"] = p.Hand.Title; t["state"] = "queued"; t["created"] = Sessions.Now;
                        t["cwd"] = cwd; t["project"] = project; t["account"] = su.Account; t["codex_account"] = su.CodexAccount;
                    }
                    t["task"] = p.Hand.Task;
                    if (t["tasks"] is not JsonArray ks) t["tasks"] = ks = [];
                    ks.Add((JsonNode)new JsonObject
                    {
                        ["spec"] = p.Hand.Spec.ToJson(), ["pin_model"] = p.Hand.Setup.Model, ["pin_effort"] = p.Hand.Setup.Effort,
                        ["pin_account"] = p.Hand.Setup.Account, ["pin_engine"] = p.Hand.Setup.Account.Length > 0 ? p.Setup!.Engine : "",
                        ["id"] = p.Task, ["task"] = p.Hand.Task, ["priority"] = p.Hand.Priority,
                        ["after"] = new JsonArray(p.After.Select(x => (JsonNode?)x).ToArray()), ["state"] = "queued", ["seq"] = s, ["created"] = Sessions.Now,
                    });
                    if (run.Length > 0) ks[^1]!["run"] = run;  // CON-585
                });
                Audit.Write("thread_task_queued", ("id", p.Thread), ("task_id", p.Task), ("parent", parent), ("title", p.Hand.Title),
                    ("priority", p.Hand.Priority), ("after", string.Join(",", p.After)), ("task", Cut(p.Hand.Task, 200)));
                made.Add(p.Thread);
            }
        }
        foreach (var id in made.Distinct()) Changed(id);
        return said;
    }

    /// <summary>CON-407: the first prerequisite of a queued task that is not done: its title ("?" when unknown) and state,
    /// or null when every one is done.</summary>
    static (string Title, string State)? Blocker(JsonObject k)
    {
        if (k["after"] is { } n && n is not JsonArray) return ("?", "unknown");
        foreach (var a in k.A("after"))
        {
            var p = AllTasks().FirstOrDefault(x => x.Task.Str("id") == a.Text());
            if (p.Task == null || a.Text().Length == 0) return ("?", "unknown");
            if (p.Task.Str("state") is var st && st != "done") return (Get(p.Id).Str("title"), st);
        }
        return null;
    }

    /// <summary>The title a queued task waits for (the page's "Blocked by"), or null.</summary>
    static string? WaitsFor(JsonObject k) => Blocker(k)?.Title;

    /// <summary>A thread's chat got its session id (or a new one, after a carry).</summary>
    public static void Adopt(string id, string sid, Chat chat)
    {
        lock (Gate)
        {
            Chats[id] = chat;
            Save(id, t => t["sid"] = sid);
        }
        Changed(id);
    }

    /// <summary>The thread's chat moved on: working, waiting (a permission), question, done, failed, limited (until: when
    /// its account's limit resets, "" when not known; CON-139). The card is sent again even when the kept state is the
    /// same: a run after a stop shows "working" again (CON-140). A failure ends its running task (CON-144: tasks after it
    /// stay blocked) and the queue moves on.</summary>
    public static bool Note(string id, string state, string? summary = null, string? until = null,
        (string Engine, string Account)? worker = null, string? reason = null, bool publish = true)
    {
        bool changed;
        lock (Gate)
        {
            if (Get(id) is not { } t) return false;
            changed = t.Str("state") != state;
            if (changed || summary != null || until != null || t.Str("until").Length > 0 || t.Bool("quiet"))
                Save(id, x =>
                {
                    x["state"] = state;
                    if (state == "working") x.Remove("quiet");
                    if (state == "working" && Resting(t) && TasksOf(x).FirstOrDefault(k => k.Str("state") == "running") is { } woken)
                    {
                        woken["started"] = Sessions.Now;  // CON-479: the wait is no work
                        foreach (var name in WaitFields) woken.Remove(name);
                    }
                    if (summary != null) x["summary"] = summary.Length > 400 ? summary[..400] + "…" : summary;
                    if (until != null) x["until"] = until; else x.Remove("until");
                    if (worker is { } source)
                    {
                        x["limit_engine"] = source.Engine;
                        x["limit_account"] = source.Account;
                    }
                    else { x.Remove("limit_engine"); x.Remove("limit_account"); }
                    if (state is "failed" or "done" && TasksOf(x).FirstOrDefault(k => k.Str("state") == "running") is { } run)
                    {
                        run["state"] = state;
                        run["ended"] = Sessions.Now;
                        if (state == "failed") run["reason"] = reason;
                    }
                });
        }
        if (publish) Changed(id);
        return changed;
    }

    // ---- CON-225..CON-228: automatic resume after a usage limit (the scheduler is Resume.cs) ------------------------------
    static readonly string[] ResumeKeys = ["resume_tries", "resume_next", "resume_unknown", "resume_held", "resume_window"];
    static string? Iso(DateTimeOffset? t) => t?.ToString("yyyy-MM-dd'T'HH:mm:sszzz");
    static DateTimeOffset? Time(string s) => DateTimeOffset.TryParse(s, out var t) ? t : null;

    /// <summary>The threads a usage limit paused: state `limited` and their task kept `running` (never done or failed by the
    /// limit). A task the owner or the main session stopped, cancelled or closed is no longer running, so it is not here.</summary>
    public static List<ResumeItem> Limited()
    {
        lock (Gate)
            return Doc.Where(kv => kv.Value is JsonObject t && t.Str("state") == "limited" && TasksOf(t).Any(k => k.Str("state") == "running"))
                .Select(kv =>
                {
                    var t = (JsonObject)kv.Value!;
                    return new ResumeItem("thread", kv.Key, t.Str("project"), NextAccountOf(t), Time(t.Str("until")), Time(t.Str("resume_next")),
                        t.Long("resume_tries"), t.Long("resume_unknown"), t.Bool("resume_held"), t.Str("resume_window"));
                }).ToList();
    }

    /// <summary>The account a paused thread goes on with (CON-224): its main chat's, else its own.</summary>
    static string NextAccountOf(JsonObject t) => Target(t) is { } a ? Usable(a.Engine, a.Account) : AccountOf(t);

    /// <summary>Identify the provider as well as the account for the quota reader.</summary>
    static string Usable(string engine, string account) => engine == "codex" ? "codex:" + account : account;

    /// <summary>The account a thread runs on: its session's, else the one it will open on.</summary>
    static string AccountOf(JsonObject t) => EngineOf(t) == "codex" ? Usable("codex", OwnAccount(t))
        : t.Str("sid") is { Length: > 0 } s && Sessions.AccountOf(s) is { Length: > 0 } a ? a : t.Str("account", "pc");

    /// <summary>CON-325: the engine a thread runs: its session's (the open chat's first), else the one it will open with.</summary>
    static string EngineOf(JsonObject t)
    {
        if (t.Str("sid") is not { Length: > 0 } sid) return t.Str("engine") is "claude" or "codex" ? t.Str("engine") : Cfg.Load().ThreadEngine;
        var latest = Sessions.Latest(sid);
        return Chat.OpenOf(latest)?.Engine ?? Sessions.EngineOf(latest);
    }

    /// <summary>The account of its own engine a thread runs on now (its open chat's, its session's, else the kept one). Also a
    /// deleted one: a pin by hand is never another account (CON-560).</summary>
    static string OwnAccount(JsonObject t)
    {
        var codex = EngineOf(t) == "codex";
        var sid = t.Str("sid") is { Length: > 0 } s ? Sessions.Latest(s) : null;
        var open = sid != null ? Chat.OpenOf(sid) : null;
        var kept = sid == null ? "" : Store.Doc.O(codex ? "session_codex_accounts" : "session_accounts").Str(sid);
        return (codex ? open?.CodexAccount : open?.Account) ?? (kept.Length > 0 ? kept : t.Str(codex ? "codex_account" : "account", "pc"));
    }

    /// <summary>The scheduler's look at a paused thread: when it waits for, how often it was tried, whether it gave up.</summary>
    public static void SetResume(ResumeItem i) => Save(i.Key, t =>
    {
        if (Iso(i.Until) is { } u) t["until"] = u;
        if (i.Window.Length > 0) t["resume_window"] = i.Window;
        if (Iso(i.Next) is { } n) t["resume_next"] = n; else t.Remove("resume_next");
        if (i.Unknown > 0) t["resume_unknown"] = i.Unknown; else t.Remove("resume_unknown");
        if (i.Held) t["resume_held"] = true; else t.Remove("resume_held");
    });

    /// <summary>The limit has reset and the account has room: the paused task is queued again to go on in its own session. Once:
    /// a thread that is no longer paused is left alone. `next` is the earliest the next try may be if it is limited again.</summary>
    public static bool Requeue(ResumeItem i, DateTimeOffset next)
    {
        lock (Gate)
        {
            if (Get(i.Key) is not { } t || t.Str("state") != "limited" || TasksOf(t).FirstOrDefault(k => k.Str("state") == "running") is not { } run) return false;
            Save(i.Key, x =>
            {
                var k = TasksOf(x).First(a => a.Str("id") == run.Str("id"));
                k["state"] = "queued"; k["resume"] = true; k.Remove("ended");
                x["state"] = "queued"; x.Remove("until"); x.Remove("resume_unknown"); x.Remove("resume_held");
                x["resume_next"] = Iso(next); x["resume_tries"] = i.Tries + 1;
            });
        }
        Audit.Write("thread_resumed", ("id", i.Key), ("why", "limit_reset"), ("by", "scheduler"), ("try", i.Tries + 1));
        Changed(i.Key);
        return true;
    }

    /// <summary>CON-228, CON-446: the owner ended the thread's chat: a task that a limit paused or the network cut is stopped, and no later limit pauses it.</summary>
    public static void Ended(string id)
    {
        const string why = "the owner ended its chat";
        lock (Gate)
        {
            if (Get(id) is not { } t) return;
            Save(id, x => x["closed"] = true);
            var run = t.Str("state") == "limited" || Resting(t) ? TasksOf(t).FirstOrDefault(k => k.Str("state") == "running") : CutTask(t);
            if (run == null) return;
            SaveTask(id, run.Str("id"), k => { k["state"] = "stopped"; k["ended"] = Sessions.Now; k["reason"] = why; k["by"] = "owner"; });
        }
        Changed(id);
        ThreadPool.QueueUserWorkItem(_ => ReportStopped(Cfg.Load(), id, why));
    }

    /// <summary>CON-621: the task that waits for the connection that cut it.</summary>
    static JsonObject? CutTask(JsonObject t) => TasksOf(t).FirstOrDefault(k => k.Str("state") == "queued" && k.ContainsKey("net_tries"));

    /// <summary>CON-333: a stop from the worker's chat or the loss of the chat itself.</summary>
    public static void StopTask(string id, string lease, bool interrupted = false)
    {
        var why = interrupted ? "the owner interrupted the turn" : "its chat closed during the turn";
        lock (Gate)
        {
            // only the chat of the current dispatch stops it: an old chat closing never stops a newer task
            if (ShuttingDown || !Current(id, lease) || Get(id) is not { } t || t.Str("state") is "limited" or "look" ||
                (t.Str("state") == "outside" && !TasksOf(t).Any(k => k.Str("state") == "running" && k.Bool("background"))) ||  // CON-479
                TasksOf(t).FirstOrDefault(k => k.Str("state") == "running") is not { } run ||
                (!interrupted && Live(id, t.Str("sid")) != null)) return;
            SaveTask(id, run.Str("id"), k =>
            {
                k["state"] = "stopped";
                k["ended"] = Sessions.Now;
                k["reason"] = why;
                if (interrupted) k["by"] = "owner";
            });
        }
        Changed(id);
        ThreadPool.QueueUserWorkItem(_ =>
        {
            var cfg = Cfg.Load();
            ReportStopped(cfg, id, why);
            Schedule(cfg);
        });
    }

    /// <summary>CON-140: the thread's running chat: the one it started with, or any chat open on its session now (a new
    /// task, the owner's tap, a reopen after a restart, a limit or an account switch).</summary>
    static Chat? Live(string id, string sid)
    {
        Chat? chat;
        lock (Gate) chat = Chats.TryGetValue(id, out var c) && !c.Closed ? c : null;
        if (chat == null && sid.Length > 0 && Chat.OpenOf(sid) is { } open)
        {
            chat = open;
            lock (Gate) Chats[id] = open;
        }
        return chat;
    }

    // CON-327: a paused main session gets the queue on resume. Never spend another turn on a known limit.
    static void Report(Cfg cfg, string parent, string message)
    {
        if (ShuttingDown || parent.Length == 0) return;
        var latest = Sessions.Latest(parent);
        if (Chat.OpenOf(latest) == null && Resume.PausedUntil(latest) != null) return;
        Chat.Tell(cfg, latest, $"{Tag} {message}", withQueue: true);
    }

    static void ReportStopped(Cfg cfg, string id, string why)
    {
        if (Get(id) is { } t) Report(cfg, t.Str("parent"), $"The thread \"{t.Str("title")}\" stopped because {why}.");
    }

    public static void ReportWait(Cfg cfg, string id, string state, string message)
    {
        if (Get(id) is { } t && ActiveState(id, t) == state && TasksOf(t).Any(k => k.Str("state") == "running"))
            Report(cfg, t.Str("parent"), $"The thread \"{t.Str("title")}\" {message}");
    }

    static string LimitOf(JsonObject t, string until)
    {
        var reset = DateTimeOffset.TryParse(until, out var at) ? $"resets at {at.ToLocalTime():yyyy-MM-dd HH:mm}" : "reset time unknown";
        var engine = t.Str("limit_engine") is { Length: > 0 } e ? e : EngineOf(t);
        var account = t.Str("limit_account") is { Length: > 0 } a ? a : OwnAccount(t);
        return $"{(engine == "codex" ? "Codex" : "Claude")} account \"{account}\", {reset}";
    }

    /// <summary>CON-327: a thread's limit, once per pause, and what really comes next (`state` is the thread's after it).</summary>
    static void TellLimit(Cfg cfg, string id, string until, string state)
    {
        if (Get(id) is not { } t) return;
        var next = state == "queued" ? "Its task waits in the queue and goes on when an account has room."
            : state != "limited" ? "Nothing of it goes on by itself: its task is not running. Send continue for a stopped or failed task, or give a new task."
            : Cfg.Load().Projects().FirstOrDefault(p => p.Name == t.Str("project")) is { AutoResume: false }
                ? "It is paused. Automatic resume is off in this project: send continue after the reset, or switch its account."
            : Time(until) == null ? "It is paused. The console looks again and goes on when the account shows room; if it stays paused, send continue or switch its account."
            : "It is paused and goes on by itself after the reset, when the account has room; set no timer. To go on sooner, switch its account.";
        Audit.Write("thread_limit_told", ("id", id), ("account", t.Str("limit_account")), ("engine", t.Str("limit_engine")));
        Report(cfg, t.Str("parent"), $"The thread \"{t.Str("title")}\" hit the usage limit of the {LimitOf(t, until)}. " + next);
    }

    /// <summary>CON-161: the thread's checklist, read from its own to-do list: Claude's TodoWrite (todos: content, status)
    /// or Codex's todo_list (items: text, completed). Each step is done, running or pending; at most 50, each cut.</summary>
    public static void Steps(string id, JsonArray? items, bool codex)
    {
        if (items == null) return;
        var steps = new JsonArray();
        var running = false;
        foreach (var i in items.OfType<JsonObject>().Take(50))
        {
            var text = (codex ? i.Str("text") : i.Str("content")).Trim();
            if (text.Length == 0) continue;
            var state = codex ? i.Bool("completed") ? "done" : running ? "pending" : "running"
                : i.Str("status") switch { "completed" => "done", "in_progress" => "running", _ => "pending" };
            running |= state == "running";
            steps.Add((JsonNode)new JsonObject { ["text"] = Cut(text, 200), ["state"] = state });
        }
        lock (Gate)
        {
            if (Get(id) == null) return;
            Save(id, t => t["steps"] = steps);
        }
        Changed(id);
    }

    /// <summary>CON-161: the steps of a thread's checklist not done yet, and all of them.</summary>
    static (int Open, int Total) StepsLeft(string id)
    {
        lock (Gate)
        {
            var steps = Get(id).A("steps").OfType<JsonObject>().ToList();
            return (steps.Count(x => x.Str("state") != "done"), steps.Count);
        }
    }

    /// <summary>CON-145: the main session (or the owner) controls a thread: stop, continue, cancel, close, priority. Returns
    /// what really happened, in one line for the main session.</summary>
    public static string Control(Cfg cfg, string parent, string title, string action, string priority, string by, string? account = "", Pick setup = default)
    {
        account ??= "";
        Chat? chat = null;
        string res;
        string? id;
        (JsonObject T, string Engine, JsonObject K)? move = null;
        (JsonObject T, string Engine, JsonObject? K)? pick = null;  // CON-376
        lock (Gate)
        {
            id = IdOf(parent, title);
            if (id == null || Get(id) is not { } t) return $"There is no thread \"{title}\": nothing to {action}.";
            var tasks = TasksOf(t).ToList();
            var run = tasks.FirstOrDefault(k => k.Str("state") == "running");
            switch (action)
            {
                case "unblock":  // CON-407: drop the failed, cancelled and unknown prerequisites of its waiting task
                {
                    var waiting = tasks.FirstOrDefault(x => x.Str("state") == "queued");
                    if (waiting == null) { res = $"\"{title}\" has no waiting task: nothing to unblock."; break; }
                    var keep = AllTasks().Where(x => x.Task.Str("state") is "running" or "queued" or "done" or "stopped").Select(x => x.Task.Str("id")).ToHashSet();
                    var dropped = waiting.Strings("after").Count(a => !keep.Contains(a));
                    SaveTask(id, waiting.Str("id"), x =>
                    {
                        x["after"] = J.Arr(x.Strings("after").Where(keep.Contains));
                        x.Remove("wait"); x.Remove("blocked_by");
                    });
                    res = dropped == 0 ? $"\"{title}\" waits for no failed, cancelled or unknown task; nothing changed."
                        : $"\"{title}\" no longer waits for {dropped} failed, cancelled or unknown task{(dropped == 1 ? "" : "s")}.";
                    break;
                }
                case "escalate":  // CON-411: one step up from its next turn, once per turn
                {
                    var task = run ?? tasks.FirstOrDefault(x => x.Str("state") == "queued") ?? tasks.LastOrDefault(x => x.Str("state") is "failed" or "stopped");
                    if (task == null) { res = $"\"{title}\" has no task to escalate."; break; }
                    if (task.Str("pin_effort") is not ("" or "default") || task.Str("pin_model") is not ("" or "default"))
                    { res = $"\"{title}\" runs a model and effort named by hand: change them with setup."; break; }
                    if (task.Long("escalations") >= cfg.Raw.Long("route_escalate_max")) { res = $"\"{title}\" is already at the highest step (route_escalate_max)."; break; }
                    if (task.Long("escalated_at") == task.Long("dispatch") + 1) { res = $"\"{title}\" is already escalated for its next turn."; break; }
                    SaveTask(id, task.Str("id"), x =>
                    {
                        x["escalations"] = x.Long("escalations") + 1;
                        x["escalated_at"] = x.Long("dispatch") + 1;
                        if (x.Str("state") is "failed" or "stopped") { x["state"] = "queued"; x["resume"] = true; x.Remove("ended"); x.Remove("by"); }
                    });
                    if (task.Str("state") is "failed" or "stopped") Save(id, x => x["state"] = "queued");
                    res = $"\"{title}\" goes one step up (effort, then model) from its next turn.";
                    break;
                }
                case "stop" when run == null && CutTask(t) is { } waits:  // CON-621
                    SaveTask(id, waits.Str("id"), k => { k["state"] = "stopped"; k["ended"] = Sessions.Now; k["by"] = by; k.Remove("net_tries"); });
                    res = $"\"{title}\" was stopped; its history stays. Continue goes on with it.";
                    break;
                case "stop" when run == null:
                    res = $"\"{title}\" runs no task: nothing to stop.";
                    break;
                case "stop":
                    SaveTask(id, run.Str("id"), k => { k["state"] = "stopped"; k["ended"] = Sessions.Now; k["by"] = by; });
                    Save(id, x => x["quiet"] = true);
                    chat = Live(id, t.Str("sid"));
                    res = $"\"{title}\" was stopped{(chat?.Busy == true ? " (its turn was interrupted)" : "")}; its history stays. Continue goes on with it.";
                    break;
                case "continue" when run != null && (t.Str("state") == "limited" || Resting(t)):  // CON-324, CON-479: what a limit paused, or waits, goes on by hand too
                    GoOn(id, run);
                    res = $"\"{title}\" is queued again; it goes on in the same thread when an account has room.";
                    break;
                case "continue" when run != null:  // CON-324: only a stopped, failed or paused task goes on
                    res = $"\"{title}\" is {ActiveState(id, t)}: continue is only for a stopped or failed task; nothing changed.";
                    break;
                case "continue":
                {
                    var k = tasks.LastOrDefault(x => x.Str("state") is "stopped" or "failed");
                    if (k == null) { res = $"\"{title}\" has no stopped or failed task to continue."; break; }
                    SaveTask(id, k.Str("id"), x => { x["state"] = "queued"; x["resume"] = true; x.Remove("ended"); x.Remove("by"); });
                    res = $"\"{title}\" is queued again; it goes on in the same thread.";
                    break;
                }
                case "cancel":
                {
                    var k = run ?? tasks.LastOrDefault(x => x.Str("state") is "queued" or "stopped" or "failed");
                    if (k == null) { res = $"\"{title}\" has no task to cancel."; break; }
                    SaveTask(id, k.Str("id"), x => { x["state"] = "cancelled"; x["ended"] = Sessions.Now; });
                    if (run != null) { Save(id, x => x["quiet"] = true); chat = Live(id, t.Str("sid")); }
                    res = $"\"{title}\": its task was cancelled; tasks that waited for it remain blocked.";  // CON-407
                    break;
                }
                case "close":
                    chat = Live(id, t.Str("sid"));
                    Save(id, x => x["closed"] = true);  // CON-446: a done thread has no other trace of it
                    if ((run ?? CutTask(t)) is { } open)
                    {
                        SaveTask(id, open.Str("id"), k => { k["state"] = "stopped"; k["ended"] = Sessions.Now; k["by"] = by; });
                        if (run != null) Save(id, x => x["quiet"] = true);
                    }
                    res = chat == null ? $"\"{title}\" was already closed; its history stays." : $"\"{title}\" was closed; its history stays. It takes no new task: a new task on its topic gets a new thread.";
                    break;
                case "account":  // CON-327: switch this thread's account and continue its task
                {
                    var engine = EngineOf(t);
                    var k = t.Str("state") == "limited" ? run : tasks.LastOrDefault(x => x.Str("state") is "stopped" or "failed");
                    if (!(engine == "codex" ? CodexAccounts.Exists(account) : Accounts.Exists(account))) { res = $"There is no {engine} account \"{account}\"."; break; }
                    if (Accounts.Suspended(engine, account)) { res = $"The {engine} account \"{account}\" is suspended."; break; }  // CON-497
                    if (k == null || (run != null && run != k)) { res = $"\"{title}\" has no paused, stopped or failed task to continue."; break; }
                    Pin(id, new Pick(account, "", ""), engine);
                    PickedByHand(id, engine, account);
                    move = (t, engine, k);
                    res = $"\"{title}\" moved to the account \"{account}\" and goes on where it stopped.";
                    break;
                }
                case "setup" when !setup.Any:
                    res = $"\"{title}\": setup needs an account, a model or an effort; nothing changed.";
                    break;
                case "setup":  // CON-376: a new account, model or effort; a new account goes on with its paused or stopped task
                {
                    var engine = setup.Model is { Length: > 0 } sm && sm != "default" ? Accounts.EngineOf(cfg, sm, EngineOf(t)) : EngineOf(t);
                    if (Check(cfg, engine, setup) is { Length: > 0 } why) { res = $"\"{title}\": {why}; nothing changed."; break; }
                    Pin(id, setup, engine);
                    JsonObject? k = null;
                    if (setup.Account is { Length: > 0 })
                    {
                        PickedByHand(id, engine, setup.Account);
                        var last = tasks.LastOrDefault();
                        k = Movable(t) ?? (last?.Str("state") == "failed" && !tasks.Any(x => x.Str("state") is "running" or "queued") ? last : null);
                    }
                    pick = (t, engine, k);
                    var parts = new[] { setup.Account is { Length: > 0 } sa ? $"the account \"{sa}\"" : null,
                        setup.Model is { Length: > 0 } m2 ? $"the model {m2}" : null, setup.Effort is { Length: > 0 } e2 ? $"the effort {e2}" : null }.OfType<string>();
                    res = $"\"{title}\" now runs on {string.Join(", ", parts)}" + (k != null ? "; it goes on where it stopped." : "; it applies from its next turn.");
                    break;
                }
                case "priority" when !Priorities.Contains(priority):
                    res = $"\"{priority}\" is not a priority: use high, normal or low.";
                    break;
                case "priority":
                {
                    var waiting = tasks.Where(k => k.Str("state") == "queued").ToList();
                    if (waiting.Count == 0) { res = $"\"{title}\" has no waiting task; a running task keeps going."; break; }
                    foreach (var k in waiting) SaveTask(id, k.Str("id"), x => x["priority"] = priority);
                    res = $"\"{title}\" now has the priority {priority}.";
                    break;
                }
                default:
                    res = $"Unknown action {action}.";
                    break;
            }
        }
        if (pick is { } p)
        {
            ApplyModel(id, p.T, p.Engine, setup);  // off the lock: an open chat changes its setup for its next turn
            if (setup.Account is { Length: > 0 } a && Get(id) is { } now) MoveTo(id, now, EngineOf(now), a, "thread_main");
            if (p.K != null) lock (Gate) if (Get(id) is { } again && TasksOf(again).FirstOrDefault(x => x.Str("id") == p.K.Str("id")) is { } k) GoOn(id, k);
        }
        if (move is { } m)
        {
            MoveTo(id, m.T, m.Engine, account, "thread_owner");  // off the lock: an open chat switches plainly, then its task goes on
            lock (Gate) GoOn(id, m.K);
        }
        Audit.Write("thread_control", ("id", id), ("title", title), ("action", action), ("priority", priority), ("account", account),
            ("model", setup.Model ?? ""), ("effort", setup.Effort ?? ""), ("by", by), ("result", res));
        if (action is "stop" or "cancel") chat?.Interrupt(by);
        if (action == "close") chat?.Close($"closed by the {by}");
        Changed(id);
        return res;
    }

    /// <summary>CON-145: the owner's control from the page: the same as the main session's, and the main session is told.</summary>
    public static string OwnerControl(Cfg cfg, string sid, string title, string action, string priority, string account = "")
    {
        var parent = ParentOf(sid) ?? sid;
        var res = Control(cfg, parent, title, action, priority, "owner", account);
        if (action is "continue" or "account" && IdOf(parent, title) is { } id) OwnerTasks.Continued(id);  // CON-589
        Schedule(cfg);
        Report(cfg, parent, $"The owner, from the threads list: {res}");
        return res;
    }

    /// <summary>CON-146: at start no thread's chat runs: a task that was running is stopped, never run again by itself;
    /// the queue starts.</summary>
    public static void Recover(Cfg cfg)
    {
        const string why = "the console restarted";
        var stopped = new List<string>();
        lock (Gate)
            foreach (var (id, k) in AllTasks().Where(x => x.Task.Str("state") == "running" && Get(x.Id)?.Str("state") is var st && st != "limited"
                && st != "look" && (st != "outside" || x.Task.Bool("background"))).ToList())  // CON-228, CON-479: a limit's pause and a wait survive a restart
            {
                SaveTask(id, k.Str("id"), x => { x["state"] = "stopped"; x["ended"] = Sessions.Now; x["reason"] = why; });
                stopped.Add(id);
                Audit.Write("thread_task_stopped_by_restart", ("id", id), ("task_id", k.Str("id")));
            }
        foreach (var id in stopped) ReportStopped(cfg, id, why);
        Schedule(cfg);
    }

    // The scheduler reserves a task before process start and through waits. Only a live turn counts as work.
    static string ActiveState(string id, JsonObject t)
    {
        var state = t.Str("state");
        if (state is "limited" or "question" or "outside" or "look") return state;
        if (state is not ("working" or "waiting")) return "starting";
        lock (Gate) if (Judging.Contains(id)) return state;  // CON-478: its turn ended and is being judged
        if (Live(id, t.Str("sid")) is not { WorkerAlive: true } chat) return "stopped";
        return state == "working" && chat.Inactive ? "inactive" : state;
    }

    static string TaskState(string state) => state switch { "working" => "running", "waiting" => "permission", _ => state };

    /// <summary>CON-147: the main session's queue in a few lines (running, next, blocked with its reason, stopped, failed),
    /// after a blank line; "" when nothing is open.</summary>
    public static string QueueText(Cfg cfg, string parent)
    {
        var lines = new List<string>();
        lock (Gate)
        {
            var mine = Doc.Where(kv => kv.Value.Str("parent") == parent)
                .SelectMany(kv => TasksOf(kv.Value).Select(k => (Id: kv.Key, Thread: (JsonObject)kv.Value!, Task: k))).ToList();
            foreach (var (id, t, k) in mine.Where(x => x.Task.Str("state") == "running"))
            {
                var state = TaskState(ActiveState(id, t));
                var detail = state == "limited" ? LimitOf(t, t.Str("until")) : state == "outside" ? $"not done, for {k.Str("waits")}"
                    : state == "look" ? $"not done: {k.Str("look")}" : k.Str("priority");
                lines.Add($"- {state switch { "outside" => "waiting", "look" => "needs a look", _ => state }}: \"{t.Str("title")}\" ({detail})");
            }
            foreach (var (_, t, k) in mine.Where(x => x.Task.Str("state") == "queued").OrderBy(x => Rank(x.Task.Str("priority"))).ThenBy(x => x.Task.Long("seq")))
            {
                var title = t.Str("title");
                var text = WaitText(t, k);
                lines.Add(Blocker(k) is { } w ? $"- blocked: \"{title}\" ({k.Str("priority")}), waits for \"{w.Title}\""
                    + (w.State is "failed" or "cancelled" or "unknown" ? $" ({w.State}: blocked until replanned or unblocked)" : "")
                    : Ready(k) ? $"- ready: \"{title}\" ({k.Str("priority")}), woken, waits for a place" + (text.Length > 0 ? ": " + text : "")  // CON-486
                    : $"- {(k.Str("wait") is "" or "slots" or "dependency" ? "next" : "queued")}: \"{title}\" ({k.Str("priority")})" + (text.Length > 0 ? ", " + text : ""));
            }
            foreach (var (_, t, k) in mine.Where(x => x.Task.Str("state") is "stopped" or "failed"))
            {
                var reason = k.Str("reason") is { Length: > 0 } why ? why : k.Str("by");
                lines.Add($"- {k.Str("state")}: \"{t.Str("title")}\"" + (reason.Length > 0 ? $" ({reason})" : ""));
            }
        }
        if (lines.Count == 0) return "";
        JsonObject now;  // CON-564: the numbers of the page
        lock (Gate) now = Capacity(Cfg.Load());
        var (most, free) = (now.Bool("parallel") ? now.Long("max") : 1, now.Long("limit"));
        return $"\n\nThe queue (at most {most} thread{(most == 1 ? "" : "s")} at once; {now.Long("running")} at work in all projects, {free} place{(free == 1 ? "" : "s")} now by the accounts' room):\n{string.Join("\n", lines)}";
    }

    // ---- CON-224: a thread takes its main chat's account only when it starts or goes on ------------------------------
    /// <summary>The owner picked this thread's account by hand: it keeps it, whatever its main chat runs on. CON-360: its open
    /// task is tied to it too, also one that was tied to another account or that automatic resume put back in the queue.</summary>
    public static void PickedByHand(string id, string engine, string account)
    {
        lock (Gate)
        {
            Save(id, t => t["account_hand"] = true);
            if (Get(id) is { } t && EngineOf(t) == engine && (Movable(t) != null
                || TasksOf(t).Any(k => k.Str("state") == "queued" || (k.Str("state") == "running" && k.Str("pin_account").Length > 0))))
                Pin(id, new Pick(account, "", ""), engine);
        }
    }

    internal static void Pin(string id, Pick setup, string engine)
    {
        lock (Gate)
        {
            if (Get(id) is not { } t) return;
            var task = TasksOf(t).FirstOrDefault(k => k.Str("state") is "running" or "queued") ?? TasksOf(t).LastOrDefault();
            if (task == null) return;
            SaveTask(id, task.Str("id"), k =>
            {
                k.Remove("next");  // CON-442: the router chooses again with the new pin
                if (setup.Model is { Length: > 0 }) k["pin_model"] = setup.Model;
                if (setup.Effort is { Length: > 0 }) k["pin_effort"] = setup.Effort;
                if (setup.Account is { Length: > 0 }) { k["pin_account"] = setup.Account; k["pin_engine"] = engine; }
            });
        }
    }

    /// <summary>The account a thread should run on now: null when picked by hand, when its main chat runs another engine
    /// (CON-325) or its account is not known; else its main chat's current account of that engine (the open chat's, else the
    /// one its session last ran on).</summary>
    static (string Engine, string Account)? Target(JsonObject t)
    {
        if (t.Bool("account_hand") || t.Str("parent") is not { Length: > 0 } p) return null;
        var latest = Sessions.Latest(p);
        var main = Chat.OpenOf(latest);
        var engine = main?.Engine ?? Sessions.EngineOf(latest);
        if (engine != EngineOf(t)) return null;
        var account = engine == "codex" ? main?.CodexAccount ?? CodexAccounts.Of(latest) ?? CodexAccounts.Of(p)
            : main?.Account ?? Sessions.AccountOf(latest) ?? Sessions.AccountOf(p);
        return account is { Length: > 0 } ? (engine, account) : null;
    }

    /// <summary>Put a thread on `account` of `engine`: the kept account of a thread not opened yet, its open chat, else its
    /// session (it reopens on it, CON-32, CON-64). One audit event when it moved.</summary>
    static void MoveTo(string id, JsonObject t, string engine, string account, string by)
    {
        var codex = engine == "codex";
        var sid = t.Str("sid");
        if (sid.Length == 0)
        {
            var key = codex ? "codex_account" : "account";
            if (t.Str(key, "pc") != account) Save(id, x => x[key] = account);  // a new thread opens on it
        }
        if (Live(id, sid) is { } chat)  // CON-561: also one that got no session yet, its first turn was refused
        {
            if (codex) chat.SwitchCodexAccount(account, by); else chat.SwitchAccount(account, by);
            return;
        }
        if (sid.Length == 0) return;
        sid = Sessions.Latest(sid);
        var old = codex ? CodexAccounts.Of(sid) : Sessions.AccountOf(sid);
        if (old == account) return;
        Audit.Write(codex ? "codex_account_switch" : "account_switch", ("sid", sid), ("old", old), ("new", account), ("by", by));
        if (codex) CodexAccounts.SetOf(sid, account); else Sessions.SetAccount(sid, account);
    }

    /// <summary>CON-326: the main chat `sid` moved to `account` of `engine`. Each of its threads on that engine, not picked by
    /// hand, whose task a limit paused, or that stopped by a limit, a closed chat or a restart (never by the owner or the main
    /// session), is queued once to continue; it moves to the account as it starts (CON-224). A Claude account whose usage reads
    /// full keeps them as they are. Runs off the caller's thread (it may read the usage).</summary>
    public static void ParentSwitched(string sid, string engine, string account) => ThreadPool.QueueUserWorkItem(_ =>
    {
        try { MoveStopped(Cfg.Load(), sid, engine, account); }
        catch (Exception e) when (e is IOException or InvalidOperationException or HttpRequestException) { Health.Error($"threads: {e.Message}"); }
    });

    static void MoveStopped(Cfg cfg, string sid, string engine, string account)
    {
        List<(string Id, JsonObject T)> mine;
        lock (Gate)
            mine = Doc.Where(kv => kv.Value is JsonObject t && !t.Bool("account_hand") && t.Str("parent") is { Length: > 0 } p && (p == sid || Sessions.Latest(p) == sid))
                .Select(kv => (kv.Key, (JsonObject)kv.Value!)).ToList();
        mine = mine.Where(x => EngineOf(x.T) == engine && Movable(x.T) != null).ToList();
        if (mine.Count == 0 || Accounts.Blocked(cfg, engine, account).Length > 0) return;  // CON-497
        if (engine == "claude" && Usage.Of(cfg, account).State == "exhausted") return;  // CON-226: it stays paused; nothing is sent
        var moved = new List<string>();
        lock (Gate)
            foreach (var (id, _) in mine)
            {
                if (Get(id) is not { } t || Movable(t) is not { } k) continue;  // changed meanwhile
                GoOn(id, k);
                moved.Add(id);
            }
        foreach (var id in moved)
        {
            Audit.Write("thread_resume_parent_switch", ("id", id), ("engine", engine), ("account", account));
            Changed(id);
        }
        if (moved.Count > 0) Schedule(cfg);
    }

    /// <summary>CON-559: a task a limit paused on an account that was deleted since goes back to the queue: no reset frees it. Not
    /// where automatic resume is off or gave up: that work waits for the owner.</summary>
    public static void Orphans(Cfg cfg)
    {
        var off = cfg.Projects().Where(p => !p.AutoResume).Select(p => p.Name).ToHashSet();
        foreach (var id in Limited().Where(x => !x.Held && !off.Contains(x.Project)).Select(x => x.Key))
        {
            if (Get(id) is not { } t || AccountGate.Exists(EngineOf(t), OwnAccount(t))) continue;
            lock (Gate)
            {
                if (Get(id) is not { } now || now.Str("state") != "limited" || TasksOf(now).FirstOrDefault(k => k.Str("state") == "running") is not { } k) continue;
                GoOn(id, k);
            }
            Changed(id);
        }
    }

    /// <summary>An account was added, deleted, suspended or signed in: waiting work may start, or has lost its account.</summary>
    public static void AccountsChanged() => ThreadPool.QueueUserWorkItem(_ =>
    {
        try { var cfg = Cfg.Load(); Orphans(cfg); Schedule(cfg); }
        catch (Exception e) when (e is IOException or InvalidOperationException or HttpRequestException) { Health.Error($"threads: {e.Message}"); }
    });

    /// <summary>CON-360: the thread has a task an account switch from its own chat continues (as CON-326).</summary>
    /// A read without the lock: the caller holds its chat's lock; OwnerSwitched checks again under it.
    public static bool CanGoOn(string id) => Get(id) is { } t && Movable(t) != null;

    /// <summary>CON-360: the owner switched a thread's account from its own chat. Like "Switch account and continue" on its
    /// card (CON-327): its task a limit paused, or that stopped by itself, is queued once to go on in the same session; an
    /// owner's or main session's stop, a question and a permission wait stay as they are. The main session is told.</summary>
    public static void OwnerSwitched(string id, string engine, string account) => ThreadPool.QueueUserWorkItem(_ =>
    {
        try
        {
            if (Get(id) is not { } first || EngineOf(first) != engine) return;
            string parent, title;
            lock (Gate)
            {
                if (Get(id) is not { } t || Movable(t) is not { } k) return;
                GoOn(id, k);
                (parent, title) = (t.Str("parent"), t.Str("title"));
            }
            Audit.Write("thread_resume_own_switch", ("id", id), ("engine", engine), ("account", account));
            OwnerTasks.Continued(id);  // CON-589
            Changed(id);
            var cfg = Cfg.Load();
            Schedule(cfg);
            Report(cfg, parent, $"The owner moved the thread \"{title}\" to the account \"{account}\"; it goes on where it stopped.");
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or HttpRequestException) { Health.Error($"threads: {e.Message}"); }
    });

    /// <summary>CON-326, CON-327: queue a paused or stopped task to go on where it stopped (under the lock); its pause is over.</summary>
    static void GoOn(string id, JsonObject k)
    {
        if (Get(id) is not { } current || !TasksOf(current).Any(a => a.Str("id") == k.Str("id")
            && (a.Str("state") is "failed" or "stopped" || a.Str("state") == "running" && (current.Str("state") == "limited" || Resting(current))))) return;
        Save(id, x =>
        {
            var task = TasksOf(x).First(a => a.Str("id") == k.Str("id"));
            task["state"] = "queued"; task["resume"] = true; task.Remove("ended"); task.Remove("by"); task.Remove("look_since");
            x["state"] = "queued";
            foreach (var r in ResumeKeys) x.Remove(r);
            x.Remove("until");
        });
    }

    /// <summary>CON-326: the task a switch of the main chat may continue: the running task of a thread a limit paused, else its
    /// last task when it stopped by itself (no `by`: a limit, a closed chat or a restart) and nothing runs or waits after it.</summary>
    static JsonObject? Movable(JsonObject t)
    {
        var tasks = TasksOf(t).ToList();
        if (t.Str("state") == "limited") return tasks.FirstOrDefault(k => k.Str("state") == "running");
        if (tasks.Any(k => k.Str("state") is "running" or "queued")) return null;
        return tasks.LastOrDefault() is { } last && last.Str("state") == "stopped" && last.Str("by").Length == 0 ? last : null;
    }

    /// <summary>CON-375, CON-376: why a named account, model or effort is refused on `engine`, or "". Only an account the owner
    /// added, a model that is on in ⚙︎ Models and an effort the engine knows.</summary>
    static string Check(Cfg cfg, string engine, Pick p)
    {
        var name = engine == "codex" ? "Codex" : "Claude";
        if (p.Model is { Length: > 0 } m && m != "default")
        {
            if (m.Length > 80 || m.Any(char.IsWhiteSpace) || Accounts.EngineOf(cfg, m, "") == "") return $"the model \"{Cut(m, 80)}\" is not known: use a name the usage report lists";
            if (Accounts.IsOff(cfg, m)) return $"the model \"{m}\" is off in Settings › Models";
        }
        var efforts = engine == "codex" ? Accounts.CodexLevels : Accounts.ClaudeEfforts;
        if (p.Effort is { Length: > 0 } e && e != "default" && !efforts.Contains(e))
            return $"{name} has no effort \"{Cut(e, 20)}\" (use {string.Join(", ", efforts)} or default)";
        if (p.Account is { Length: > 0 } a && !(engine == "codex" ? CodexAccounts.Exists(a) : Accounts.Exists(a)))
            return $"there is no {name} account \"{Cut(a, 40)}\"";
        return "";
    }

    /// <summary>CON-376: a thread's model or effort from its next turn: its open chat, else its session (it reopens on it), else
    /// the setup it will open with.</summary>
    static void ApplyModel(string id, JsonObject t, string engine, Pick p)
    {
        if (p.Model is not { Length: > 0 } && p.Effort is not { Length: > 0 }) return;
        var sid = t.Str("sid");
        if (sid.Length == 0)
        {
            Save(id, x =>
            {
                if (p.Model is { Length: > 0 } m) { x["model"] = m; x["engine"] = engine; }
                if (p.Effort is { Length: > 0 } e) x["effort"] = e;
            });
        }
        if (Live(id, sid) is { } chat) { chat.SetSetup(p.Model, p.Effort); return; }  // CON-561: as MoveTo
        if (sid.Length == 0) return;
        sid = Sessions.Latest(sid);
        var model = p.Model is { Length: > 0 } pm ? pm : Sessions.ModelOf(sid) ?? "default";
        if (p.Model is { Length: > 0 }) Sessions.SetEngine(sid, engine);
        Sessions.SetModel(sid, model, Accounts.EffortFor(engine, model, p.Effort is { Length: > 0 } pe ? pe : Sessions.EffortOf(sid) ?? "default"));
    }

    /// <summary>CON-377: the accounts, their usage, the models that are on and the efforts, for the main session. Never a token,
    /// key or path: names, labels, percents and times only.</summary>
    public static string UsageText(Cfg cfg)
    {
        static string Window(JsonObject a, string key, string name)
        {
            if (a.O(key) is not { } w || w["used"] is not JsonValue) return "";
            var at = DateTimeOffset.TryParse(w.Str("resets_at"), out var r) && r > DateTimeOffset.Now ? $" (resets {r.ToLocalTime():yyyy-MM-dd HH:mm})" : "";
            return $"{name} {w.Num("used")}%{at}";
        }
        string Line(string engine, JsonObject a, string label, bool isDefault)
        {
            var windows = new[] { Window(a, "five_hour", "5-hour"), Window(a, "seven_day", "7-day") }.Where(x => x.Length > 0).ToList();
            var use = windows.Count > 0 ? string.Join(", ", windows) + (a.Bool("stale") ? " (old numbers)" : "")
                : a.Str("error") is { Length: > 0 } err ? $"usage not known ({Cut(err, 60)})" : "usage not known";
            var name = a.Str("name");
            if (AccountGate.Why(cfg, engine, name) == "signed_out") use = "needs a new sign-in, gets no work";  // CON-562
            return $"- \"{name}\"{(label.Length > 0 && label != name ? $" ({Cut(label, 40)})" : "")}{(isDefault ? " [default]" : "")}: {use}";
        }
        var lines = new List<string> { "Accounts and usage (percent used of each window):", "Claude:" };
        var labels = Accounts.List().OfType<JsonObject>().ToDictionary(a => a.Str("name"), a => a.Str("label"));
        var claudeDefault = Accounts.Default(cfg);
        foreach (var a in Usage.All(cfg).OfType<JsonObject>().Where(a => AccountGate.Auto(cfg, "claude", a.Str("name")))) lines.Add(Line("claude", a, labels.GetValueOrDefault(a.Str("name"), ""), a.Str("name") == claudeDefault));
        var models = Accounts.Models(cfg);
        var codex = models.Bool("codex_installed");
        if (codex)
        {
            var codexLabels = CodexAccounts.List().OfType<JsonObject>().ToDictionary(a => a.Str("name"), a => a.Str("label"));
            var codexDefault = CodexAccounts.Default(cfg);
            lines.Add("Codex:");
            foreach (var a in CodexUsage.All(cfg).OfType<JsonObject>().Where(a => AccountGate.Auto(cfg, "codex", a.Str("name")))) lines.Add(Line("codex", a, codexLabels.GetValueOrDefault(a.Str("name"), ""), a.Str("name") == codexDefault));
        }
        lines.Add("Models that are on (the model decides the engine): Claude: " + string.Join(", ", models.Strings("claude")) +
            (codex ? "; Codex: " + string.Join(", ", models.Strings("codex")) : "") + ".");
        lines.Add("Efforts: Claude: " + string.Join(", ", Accounts.ClaudeEfforts) + "; Codex: " + string.Join(", ", Accounts.CodexEfforts) + " (or default).");
        foreach (var (m, info) in models.O("codex_efforts"))
            if (info.Strings("levels") is { Count: > 0 } levels)
                lines.Add($"- {m}: {string.Join(", ", levels)}" + (info.Str("default") is { Length: > 0 } d ? $" (default {d})" : ""));
        if (models.Strings("engines_off") is { Count: > 0 } off) lines.Add("Engines off: " + string.Join(", ", off) + ".");
        lines.Add(cfg.ThreadLimitWarn > 0 ? $"You hear when a working thread's account passes {cfg.ThreadLimitWarn}% of a window." : "Near-limit reports are off.");
        // CON-377, CON-405, CON-412: the room each account has, the places it gives, the models' tiers and skills and the rules
        var catalog = Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache"));
        var pool = QuotaPool.Snapshot(cfg, catalog);
        lock (Gate) Reservations(cfg, pool, DateTimeOffset.Now, AllTasks().Where(x => x.Task.Str("state") == "running").ToList());
        lines.Add($"The console picks each thread's model, effort and account by the task spec and the accounts' room; now {pool.Limit} " +
            $"thread place{(pool.Limit == 1 ? "" : "s")} (thread_max {cfg.ThreadSlots}).");
        foreach (var a in pool.Accounts)
            lines.Add($"- {a.Key}: {a.Quota.Band}" + (a.Quota.Band is "low" or "mid" or "high" ? $", {Math.Round(a.Quota.Room)}% left" : "")
                + (a.Quota.Reset is { } r ? $", resets {r.ToLocalTime():yyyy-MM-dd HH:mm}" : "") + (a.Active > 0 ? $", {a.Active} running" : ""));
        lines.Add("Model tiers and skills: " + string.Join("; ", catalog.Select(m => $"{m.Id} ({(m.Tier > 0 ? Routing.Tiers[m.Tier] : "unrated")}" +
            (m.Free ? ", free" : "") + (m.Caps.Count > 0 ? ": " + string.Join(", ", m.Caps) : "") + ")")) + ".");
        foreach (var r in Routing.RulesFor(cfg, null))
            lines.Add($"- rule: {r.Category} {(r.Required ? "requires" : "prefers")} " + string.Join(" ", new[] { r.Engine, r.Model, r.Need, r.Tier > 0 ? Routing.Tiers[r.Tier] + " tier" : "" }.Where(x => x.Length > 0)));
        foreach (var h in RouteStats.Estimates(cfg))
            lines.Add($"- history: {h.Category} {h.Size} on {h.Model} {h.Effort}: {h.Runs - h.Failures} of {h.Runs} done, median {h.Seconds} s.");
        return string.Join("\n", lines);
    }

    static readonly HashSet<string> NearTold = new();

    /// <summary>CON-378: once per main session, account, window and reset, a working thread's account that passed
    /// `thread_limit_warn` percent is told to its main session. Reads only the numbers the console keeps; a full window is
    /// CON-327's report, never this one.</summary>
    public static void WatchNear(Cfg cfg)
    {
        var warn = cfg.ThreadLimitWarn;
        if (warn <= 0 || ShuttingDown) return;
        List<(string Parent, string Title, string Account)> work;
        lock (Gate)
            work = Doc.Where(kv => kv.Value is JsonObject t && t.Str("state") != "limited" && !Resting(t) && TasksOf(t).Any(k => k.Str("state") == "running"))
                .Select(kv => (kv.Value.Str("parent"), kv.Value.Str("title"), AccountOf((JsonObject)kv.Value!))).ToList();
        foreach (var g in work.GroupBy(x => (x.Parent, x.Account)))
        {
            var codex = g.Key.Account.StartsWith("codex:", StringComparison.Ordinal);
            var (window, used, reset) = codex ? CodexUsage.Peek(g.Key.Account[6..]) : Usage.Peek(g.Key.Account);
            if (used < warn || used >= 100) continue;
            lock (NearTold) if (!NearTold.Add($"{g.Key.Parent}|{g.Key.Account}|{window}|{reset}")) continue;
            var account = codex ? $"Codex account \"{g.Key.Account[6..]}\"" : $"Claude account \"{g.Key.Account}\"";
            var at = DateTimeOffset.TryParse(reset, out var r) ? $", resets at {r.ToLocalTime():yyyy-MM-dd HH:mm}" : "";
            var titles = string.Join(", ", g.Select(x => $"\"{x.Title}\""));
            Audit.Write("thread_near_limit", ("parent", g.Key.Parent), ("account", g.Key.Account), ("window", window), ("used", used));
            Report(cfg, g.Key.Parent, $"The {account} of the thread{(g.Count() > 1 ? "s" : "")} {titles} is at {used}% of its " +
                $"{(window == "five_hour" ? "5-hour" : "7-day")} window{at}. To keep it from pausing, move it to another account:\n" +
                $"{ControlMarker} {{\"title\": \"{g.First().Title}\", \"action\": \"setup\", \"account\": \"<another account>\"}}");
        }
    }

    /// <summary>The thread's card in its main chat, when that chat is open.</summary>
    public static void Changed(string id)
    {
        OwnerTasks.Poke();  // CON-587: a run follows its threads
        if (Card(id) is not { } ev) return;
        ev["t"] = "thread";
        Chat.Notice(ev.Str("parent"), ev);
        TellCapacity();
    }

    /// <summary>One thread for the page, with the model it names (CON-442: that may read its transcript, so only here).</summary>
    static JsonObject? Card(string id)
    {
        var item = Item(id);
        if (item != null) item["model"] = ModelOf(id);
        return item;
    }

    /// <summary>One thread and its state: a running one says its live state; one stopped mid-turn says stopped. A thread
    /// with no running task says its queue's state: queued, blocked, stopped, failed or cancelled (CON-143..CON-145).</summary>
    static JsonObject? Item(string id)
    {
        if (Get(id) is not { } t) return null;
        var state = t.Str("state");
        var sid = t.Str("sid");
        var tasks = TasksOf(t).ToList();
        var run = tasks.FirstOrDefault(k => k.Str("state") == "running");
        var waiting = tasks.FirstOrDefault(k => k.Str("state") == "queued");
        if (run != null || state is "working" or "waiting") state = ActiveState(id, t);
        if (run == null && state == "starting") state = "stopped";
        if (run == null && waiting != null) state = WaitsFor(waiting) != null ? "blocked" : Ready(waiting) ? "ready" : "queued";
        else if (run == null && tasks.LastOrDefault()?.Str("state") is ("cancelled" or "stopped" or "failed") and var last) state = last;
        return new JsonObject
        {
            ["id"] = id, ["parent"] = t.Str("parent"), ["title"] = t.Str("title"), ["task"] = Files.HideWorkingPaths(t.Str("task")), ["sid"] = sid.Length > 0 ? sid : null,
            ["state"] = state, ["summary"] = t.Str("summary"), ["created"] = t.Num("created"),
            ["priority"] = (run ?? waiting ?? tasks.LastOrDefault())?.Str("priority"),
            ["route"] = Details(t, run ?? waiting ?? tasks.LastOrDefault()),
            ["tasks"] = new JsonArray(tasks.Select(k => (JsonNode?)new JsonObject
            {
                ["id"] = k.Str("id"), ["task"] = Cut(Files.HideWorkingPaths(k.Str("task")), 300), ["priority"] = k.Str("priority"), ["created"] = k.Long("created"),
                ["state"] = k == run ? TaskState(state) : k.Str("state") == "queued" && WaitsFor(k) != null ? "blocked" : Ready(k) ? "ready" : k.Str("state"), ["waits_for"] = k.Str("state") == "queued" ? WaitsFor(k) : null,
            }).ToArray()),
            ["limited_until"] = state == "limited" && t.Str("until").Length > 0 ? t.Str("until") : null,  // CON-139
            ["resume_next"] = state == "limited" && t.Str("resume_next").Length > 0 && !t.Bool("resume_held") ? t.Str("resume_next") : null,  // CON-228: when the console looks again
            ["account"] = OwnAccount(t), ["engine"] = EngineOf(t),  // CON-325, CON-327: the account of its own engine
            ["waits_kind"] = state == "outside" ? run.Str("waits_kind") : null,  // CON-567: ci, background or ""
            ["waits"] = state == "outside" ? run.Str("waits") : state == "look" ? run.Str("look") : null,  // CON-479, CON-480
            ["updated"] = t.Num("updated"),
            ["steps"] = t.A("steps").DeepClone(),  // CON-161: its own checklist
            ["prs"] = sid.Length > 0 ? PrWatch.Of(sid) : new JsonArray(),  // CON-222: its pull requests show on its card
        };
    }

    static JsonObject? Details(JsonObject t, JsonObject? k)
    {
        if (k == null) return null;
        var spec = k.O("spec");
        var (engine, model, effort) = SetupOf(t, k);
        var after = k.Strings("after").Select(edge => AllTasks().FirstOrDefault(x => x.Task.Str("id") == edge))
            .Select(x => x.Task == null ? "?" : Get(x.Id).Str("title"));
        var route = new JsonObject
        {
            ["category"] = spec.Str("category"), ["needs"] = spec["needs"]?.DeepClone(), ["after"] = J.Arr(after),
            ["reason"] = k.Str("route"), ["wait"] = k.Str("wait"), ["wait_why"] = k.Str("wait_why"), ["reset"] = k.Str("reset", k.Str("retry_at")),
            ["tier"] = k.Long("tier") is var tn && tn is > 0 and < 4 ? Routing.Tiers[tn] : "",
            ["engine"] = engine, ["account"] = k.Str("account", OwnAccount(t)),
            ["model"] = ModelNames.Known(model) ?? "", ["effort"] = effort,
            ["phase"] = k.Str("phase"), ["escalations"] = k.Long("escalations"), ["transfer"] = k.Str("transfer")
        };
        Explain(route, t, k);  // CON-565
        return route;
    }

    /// <summary>CON-134: does a thread work now (starting, working, or waiting for a permission)?</summary>
    public static bool Working()
    {
        List<string> ids;
        lock (Gate) ids = Doc.Select(kv => kv.Key).ToList();
        return ids.Any(id => Item(id)?.Str("state") is "starting" or "working" or "waiting" or "inactive" || NeedsProcess(id));
    }

    /// <summary>CON-269: does a thread of this project work now?</summary>
    public static bool WorkingIn(Cfg cfg, string project)
    {
        List<(string Id, string Cwd, string Project)> all;
        lock (Gate) all = Doc.Select(kv => (kv.Key, kv.Value.Str("cwd"), kv.Value.Str("project"))).ToList();
        return all.Any(x => (x.Project == project || cfg.ProjectOf(x.Cwd, x.Project.Length > 0 ? x.Project : null)?.Name == project)
            && Item(x.Id)?.Str("state") is "starting" or "working" or "waiting" or "inactive");
    }

    /// <summary>CON-135: the threads of a main session, one line each (title, state, the start of its result), for a
    /// compact's summary or a carried chat; "" when it has none.</summary>
    public static string Brief(string parent)
    {
        List<string> ids;
        lock (Gate) ids = Doc.Where(kv => kv.Value.Str("parent") == parent).OrderBy(kv => kv.Value.Num("created")).Select(kv => kv.Key).ToList();
        var lines = ids.Select(Item).OfType<JsonObject>().Select(t =>
        {
            var said = t.Str("summary").ReplaceLineEndings(" ");
            var state = t.Str("state") is "limited" or "failed" ? "stopped" : t.Str("state");  // CON-138: no limit or error text
            if (state == "stopped") said = "";
            state = state switch { "outside" => "waiting, not done", "ready" => "ready, waits for a place", "look" => "needs a look, not done", _ => state };  // CON-479, CON-480
            return $"- \"{t.Str("title")}\" ({state}){(said.Length > 0 ? ": " + (said.Length > 200 ? said[..200] + "…" : said) : "")}";
        });
        var all = string.Join("\n", lines);
        return all.Length > 4000 ? all[^4000..] : all;
    }

    /// <summary>CON-152: the one main session of a project: the one the console keeps for it, while its transcript is there
    /// and it is not archived. A project that has none yet takes, once, its newest session that has threads, else its
    /// newest session (older sessions stay as plain chats; nothing is deleted). Null for a chat outside a project.</summary>
    public static string? MainOf(Cfg cfg, string? project)
    {
        if (string.IsNullOrEmpty(project)) return null;
        var set = Store.Doc.O("project_mains").Str(project);
        if (set.Length > 0 && (Sessions.Transcript(set) ?? Sessions.Rollout(set)) != null && !Sessions.Archived().Contains(set)) return set;  // or a Codex session
        var threads = BySid();
        HashSet<string> parents;
        lock (Gate) parents = Doc.Select(kv => kv.Value.Str("parent")).ToHashSet();
        var carried = Store.Doc.O("session_parents").Select(kv => kv.Value.Text()).ToHashSet();
        var arch = Sessions.Archived();
        var pick = Store.Doc.O("session_projects").Where(kv => kv.Value.Text() == project).Select(kv => kv.Key)
            .Where(sid => !threads.ContainsKey(sid) && !carried.Contains(sid) && !arch.Contains(sid))
            .Select(sid => (sid, path: Sessions.Transcript(sid))).Where(x => x.path != null)
            .OrderByDescending(x => parents.Contains(x.sid)).ThenByDescending(x => File.GetLastWriteTimeUtc(x.path!))
            .Select(x => x.sid).FirstOrDefault();
        if (pick != null) SetMain(project, pick, "first use");
        return pick;
    }

    /// <summary>CON-152, CON-181: may this chat hand tasks to threads? Only the project's main session; a general chat, of no
    /// project, never does.</summary>
    /// A new chat of a project (no id yet) leads: the owner opened it, so it becomes the main session when it is made.
    public static bool MayLead(Cfg cfg, string? project, string? sid) => project != null && (sid == null || MainOf(cfg, project) is not { } main || main == sid);

    /// <summary>CON-152: a project's main session is this one (the owner's pick, or a new project's first chat).</summary>
    public static void SetMain(string project, string sid, string by)
    {
        if (Store.Doc.O("project_mains").Str(project) == sid) return;
        Store.Update(d => ((JsonObject)d["project_mains"]!)[project] = sid);
        Audit.Write("project_main", ("project", project), ("sid", sid), ("by", by));
    }

    /// <summary>CON-152: {project: sid} of every project's main session (for the sessions list and the home).</summary>
    public static Dictionary<string, string> Mains(Cfg cfg) =>
        cfg.Projects().Select(p => (p.Name, Main: MainOf(cfg, p.Name))).Where(x => x.Main != null).ToDictionary(x => x.Name, x => x.Main!);

    /// <summary>CON-135: a main session carried to a new id (CON-101) keeps its threads.</summary>
    public static void Reparent(string old, string sid)
    {
        List<string> ids;
        lock (Gate)
        {
            ids = Doc.Where(kv => kv.Value.Str("parent") == old).Select(kv => kv.Key).ToList();
            foreach (var id in ids) Save(id, t => t["parent"] = sid);
        }
        if (ids.Count > 0) Audit.Write("threads_moved", ("from", old), ("to", sid), ("count", ids.Count));
        foreach (var kv in Store.Doc.O("project_mains").Where(kv => kv.Value.Text() == old).ToList()) SetMain(kv.Key, sid, "carried");  // CON-152
        foreach (var id in ids) Changed(id);
    }

    /// <summary>CON-124: GET /api/threads?sid=: the main session of sid (itself, or its thread's parent) and its threads.</summary>
    public static JsonObject List(Cfg cfg, string sid)
    {
        var main = ParentOf(sid) ?? sid;
        List<string> ids;
        lock (Gate) ids = Doc.Where(kv => kv.Value.Str("parent") == main).OrderBy(kv => kv.Value.Num("created")).Select(kv => kv.Key).ToList();
        return new JsonObject
        {
            ["main"] = main, ["main_title"] = Sessions.Find(cfg, main)?.Str("title"),
            ["threads"] = new JsonArray(ids.Select(Card).Where(i => i != null).ToArray<JsonNode?>()),
            ["thread_max"] = cfg.ThreadSlots,  // CON-147, CON-232: one when they run one after another
            ["capacity"] = CapacityNow(cfg),  // CON-564
        };
    }
}
