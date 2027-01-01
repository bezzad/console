using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using static Dalan.WebConsole.OwnerTaskRules;

namespace Dalan.WebConsole;

/// <summary>CON-582..CON-590: a task runs in the main session of its project, which hands the work to its threads. One background loop
/// sends the next run of each project and judges the runs at work from what the store, the main chat and the threads say.</summary>
static partial class OwnerTasks
{
    public const string Tag = "[Console task] ";  // the first words of every message of a run

    [GeneratedRegex(@"^r[0-9a-f]{16}\z")]
    private static partial Regex RunIdRe();

    // ---- what the main session says ------------------------------------------------------------------------------------------
    /// <summary>A turn of a main session began (Ended false; `Owner`: by the owner's message) or ended. `Parent`: the session its chat
    /// carries on.</summary>
    public sealed record News(string? Sid, string? Parent, bool Ended, bool Owner, IReadOnlyList<Word>? Words = null, string Reply = "", bool Error = false, bool Stopped = false);

    static readonly ConcurrentQueue<News> Inbox = new();
    static readonly AutoResetEvent Wake = new(false);

    /// <summary>From a chat, under its lock: it is only kept here and judged by the loop.</summary>
    public static void Tell(News news)
    {
        Inbox.Enqueue(news);
        Poke();
    }

    /// <summary>A thread, a chat or a task changed: the loop looks at once.</summary>
    public static void Poke() => Wake.Set();

    /// <summary>What this console heard about a run since it started. Only the loop uses it.</summary>
    sealed class Heard
    {
        public string Word = "", Text = "", Reply = "";
        public bool Error, Stopped, Restarted;
        public double Quiet;  // since when nothing is at work and nothing was said; 0: something is
    }

    static readonly Dictionary<string, Heard> Ears = new();
    static readonly ConcurrentDictionary<string, string> Waits = new();  // queued run -> why its project's main session did not take it
    static readonly Dictionary<string, double> Later = new();  // project -> no new try before this time: its engine did not start

    // ---- the owner's Run and Withdraw ----------------------------------------------------------------------------------------
    /// <summary>CON-582, CON-583: one press is one run, and only with the owner's yes for the linked project.</summary>
    static string Run(Cfg cfg, JsonObject b)
    {
        if (b["confirm"] is not JsonValue v || !v.TryGetValue(out bool yes) || !yes) throw new TaskRefused(400, "not_confirmed", "confirm the run first");
        var (id, rev, project, press) = (Name(b, "task", TaskIdRe()), Rev(b), Text(b, "project"), Name(b, "press", PageKeyRe()));
        var (projects, atWork) = (Projects(cfg), Threads.RunsAtWork());
        var main = projects.ContainsKey(project) ? Threads.MainOf(cfg, project) : null;
        Store.Update(d =>
        {
            var t = Of(d, id);
            if (Runs(t).Any(r => r.Str("press") == press)) return;  // the same press again
            Check(id, t, rev);
            if (StatusOf(t) == "done") throw new TaskRefused(409, "done", "this task is done: set it back to run it again");
            var linked = t.Str("project");
            if (linked.Length == 0) throw new TaskRefused(409, "no_project", "link a project first");
            if (linked != project) throw new TaskRefused(409, "other_project", "the task is linked to another project");
            if (!projects.ContainsKey(project)) throw new TaskRefused(409, "project_gone", "the project is not on this console any more");
            if (main == null) throw new TaskRefused(409, "no_main", "the project has no main session yet");
            if (Runs(t).Any(r => atWork.Contains(r.Str("id")))) throw new TaskRefused(409, "running_before", "a thread of the last run still works");
            Touch(id, t);
            var was = StatusOf(t);  // CON-596: what a run that does not finish gives back
            t.Remove("status");
            var runs = (JsonArray)t["runs"]!;
            runs.Add((JsonNode)new JsonObject
            {
                ["id"] = NewId("r"), ["press"] = press, ["rev"] = t.Long("rev"), ["state"] = "queued", ["was"] = was, ["project"] = project, ["sid"] = main,
                ["at"] = Math.Max(Sessions.Now, All(d).SelectMany(kv => Runs(kv.Value)).Select(r => r.Num("at")).DefaultIfEmpty(0).Max() + 0.001),  // the order of the presses
                ["started"] = 0.0, ["ended"] = 0.0, ["sent"] = false, ["asked_end"] = false, ["why"] = "", ["ask"] = null, ["result"] = null, ["threads"] = new JsonArray(),
            });
            while (runs.Count > cfg.Tasks("task_runs_max")) runs.RemoveAt(0);
        });
        Poke();
        return id;
    }

    /// <summary>CON-584: a run that was not sent yet leaves the line; the task is as before it.</summary>
    static string Withdraw(JsonObject b)
    {
        var (id, run) = (Name(b, "task", TaskIdRe()), Name(b, "run", RunIdRe()));
        Store.Update(d =>
        {
            var t = Of(d, id);
            if (Runs(t).LastOrDefault() is not { } r || r.Str("id") != run || r.Str("state") != "queued")
                throw new TaskRefused(409, "not_queued", "this run does not wait in the line any more");
            (r["state"], r["ended"]) = ("withdrawn", Sessions.Now);
            Touch(id, t);
        });
        Waits.TryRemove(run, out _);
        Poke();
        return id;
    }

    /// <summary>The runs of the store that are not over: the task's id and the run.</summary>
    static List<(string Task, JsonObject Run)> OpenRuns(JsonObject tasks) =>
        tasks.SelectMany(kv => Runs(kv.Value).Where(IsOpen).Select(r => (kv.Key, r))).OrderBy(x => x.r.Num("at")).Select(x => (x.Key, x.r)).ToList();

    /// <summary>CON-584: why a queued run waits, and how many tasks of its project go before it.</summary>
    static JsonObject WaitOf(JsonObject tasks, JsonObject run)
    {
        var ahead = OpenRuns(tasks).Count(x => x.Run.Str("project") == run.Str("project") && x.Run.Num("at") < run.Num("at"));
        return new() { ["why"] = ahead > 0 ? "tasks" : Waits.GetValueOrDefault(run.Str("id"), "main_busy"), ["ahead"] = ahead };
    }

    static JsonArray Linked(JsonNode? run) => new(Threads.OfRun(run.Str("id")).Select(x => (JsonNode?)new JsonObject { ["id"] = x.Id, ["title"] = x.Title, ["sid"] = x.Sid }).ToArray());

    /// <summary>CON-585: the run a new part of a main session's work belongs to: the one it names, when that is open and its own,
    /// else the one its turn started, else that of the thread it replaces; "" for the owner's other work.</summary>
    public static string RunFor(string parent, string named, string started, string replaced)
    {
        var open = OpenRuns(Doc).Where(x => x.Run.Bool("sent")).ToList();
        foreach (var run in new[] { named, started, replaced })
            if (run.Length > 0 && open.Any(x => x.Run.Str("id") == run && Sessions.Latest(x.Run.Str("sid")) == Sessions.Latest(parent))) return run;
        return "";
    }

    // ---- the loop ------------------------------------------------------------------------------------------------------------
    /// <summary>CON-589: at the start: what was at work is judged once by what the restart left of it.</summary>
    public static void Recover()
    {
        foreach (var (_, run) in OpenRuns(Doc).Where(x => x.Run.Str("state") != "queued")) Ears[run.Str("id")] = new Heard { Restarted = true };
    }

    public static void Loop()
    {
        while (true)
        {
            var wait = 60;
            try
            {
                var cfg = Cfg.Load();
                wait = cfg.ResumeTick;
                Pass(cfg);
            }
            catch (Exception e) when (e is not OutOfMemoryException) { Health.Error($"tasks: {e.GetType().Name}"); }  // never a task's words
            Wake.WaitOne(wait * 1000);
        }
    }

    static void Pass(Cfg cfg)
    {
        if (Threads.ShuttingDown) return;
        var open = Copies();
        Listen(open);  // before the looks below: an end that is heard is over there too
        var ids = open.Select(x => x.Run.Str("id")).ToHashSet();
        foreach (var id in Ears.Keys.Where(x => !ids.Contains(x)).ToList()) Ears.Remove(id);
        foreach (var id in Waits.Keys.Where(x => !ids.Contains(x)).ToList()) Waits.TryRemove(id, out _);
        foreach (var (task, run) in open.Where(x => x.Run.Str("state") != "queued")) Judge(cfg, task, run);
        foreach (var first in Copies().GroupBy(x => x.Run.Str("project")).Select(g => g.First()).Where(x => x.Run.Str("state") == "queued")) Send(cfg, first.Task, first.Run);
    }

    /// <summary>The open runs as the loop's own: the store's document is never changed in place.</summary>
    static List<(string Task, JsonObject Run)> Copies() => OpenRuns(Doc).Select(x => (x.Task, (JsonObject)x.Run.DeepClone())).ToList();

    static Heard EarOf(string run) => Ears.TryGetValue(run, out var ear) ? ear : Ears[run] = new Heard();

    static void Listen(List<(string Task, JsonObject Run)> open)
    {
        while (Inbox.TryDequeue(out var n))
        {
            var from = new[] { n.Sid, n.Parent }.OfType<string>().Select(Sessions.Latest).ToHashSet();
            foreach (var (_, run) in open.Where(x => x.Run.Str("state") != "queued" && from.Contains(Sessions.Latest(x.Run.Str("sid")))))
            {
                var ear = EarOf(run.Str("id"));
                ear.Quiet = 0;
                if (!n.Ended)
                {
                    (ear.Error, ear.Stopped) = (false, false);
                    if (!n.Owner) continue;
                    if (ear.Word == "question") ear.Word = "";  // CON-587: the owner's answer
                    Asks(run, "");
                    continue;
                }
                (ear.Error, ear.Stopped) = (n.Error, n.Stopped);
                if (n.Reply.Length > 0) ear.Reply = n.Reply;
                if (n.Words?.LastOrDefault(w => w.Run == run.Str("id")) is not { } word) continue;
                (ear.Word, ear.Text) = (word.State, word.Text);
                Asks(run, word.State != "question" ? "" : word.Text.Length > 0 ? word.Text : n.Reply.Length > 0 ? n.Reply : "The main session has a question.");
            }
        }
    }

    /// <summary>The main session's own question is kept with the run: it is still open after a restart.</summary>
    static void Asks(JsonObject run, string text)
    {
        if (run.Str("question") != text) Change(run, r => r["question"] = text);
    }

    // ---- the state of a run ----------------------------------------------------------------------------------------------------
    static void Judge(Cfg cfg, string task, JsonObject run)
    {
        var id = run.Str("id");
        var ear = EarOf(id);
        var sid = Sessions.Latest(run.Str("sid"));
        var chat = Chat.Lead(sid);  // before the threads: what it handed out is there when it does not hand out any more
        var threads = Threads.OfRun(id);
        // CON-588: a done that was said while a thread still works does not count: more work may follow, and what is said after it does
        if (ear.Word == "done" && threads.Any(x => x.Works && x.Last != "done")) (ear.Word, ear.Text) = ("", "");
        var ask = AskOf(run, sid, chat.Ask, threads);
        var paused = chat.Limited || Resume.PausedUntil(sid) != null || Resume.Offline(sid);
        var facts = new Facts(chat.Handing, ear.Word, threads.Count, threads.All(x => x.Last == "done" && !x.Works), threads.All(x => x.Last == "cancelled"), ask != null,
            threads.Any(x => x.Works), chat.Busy, paused, ear.Restarted, ear.Stopped, ear.Error, !chat.Open && (Sessions.Transcript(sid) ?? Sessions.Rollout(sid)) == null, run.Bool("asked_end"));
        if (facts.Handing || facts.Works || facts.Busy || facts.Paused || facts.Asks) ear.Quiet = 0;
        else if (ear.Quiet == 0) ear.Quiet = Sessions.Now;
        else facts = facts with { Quiet = Sessions.Now - ear.Quiet >= cfg.ResumeTick };
        var (state, why) = Verdict(facts);
        if (state != "question") ask = null;
        switch (state)
        {
            case "ask":
                if (Threads.ShuttingDown || !Chat.Tell(cfg, sid, EndQuestion(task, id, ear.Word == "done"))) return;  // no way to it now: later
                (ear.Word, ear.Quiet) = ("", 0);
                Change(run, r => r["asked_end"] = true);
                break;
            case "failed" or "done":
                End(cfg, run, state, why, ear, threads);
                break;
            default:
                if (facts.Works) (ear.Stopped, ear.Error) = (false, false);  // it goes on: its next end counts
                if (facts.Works || facts.Paused || facts.Asks) ear.Restarted = false;
                if (run.Str("state") != state || !JsonNode.DeepEquals(run["ask"], ask))
                    Change(run, r => (r["state"], r["ask"]) = (state, ask?.DeepClone()));
                break;
        }
    }

    /// <summary>CON-587: the oldest question that is still open: the main session's, or a linked thread's (also a permission).</summary>
    static JsonObject? AskOf(JsonObject run, string sid, string pending, List<Threads.Part> threads)
    {
        var all = new List<JsonObject>();
        if ((pending.Length > 0 ? pending : run.Str("question")) is { Length: > 0 } own) all.Add(new() { ["text"] = own, ["where"] = "main", ["sid"] = sid, ["title"] = "" });
        foreach (var x in threads.Where(x => x.Works && x.State is ("question" or "waiting")))
            all.Add(new() { ["text"] = Chat.AskOf(x.Sid) is { Length: > 0 } asked ? asked : x.Summary, ["where"] = "thread", ["sid"] = x.Sid, ["title"] = x.Title });
        return all.FirstOrDefault(a => a.Str("where") == run["ask"].Str("where") && a.Str("sid") == run["ask"].Str("sid")) ?? all.FirstOrDefault();
    }

    /// <summary>One change of a run that is still open; false when it was over already. Never a new revision: the owner changed nothing.</summary>
    static bool Change(JsonObject run, Action<JsonObject> change)
    {
        var id = run.Str("id");
        return Store.Update(d =>
        {
            foreach (var (_, t) in All(d))
                if (Runs(t).FirstOrDefault(r => r.Str("id") == id) is { } r && IsOpen(r))
                {
                    change(r);
                    change(run);  // the loop's own copy
                    t!["updated"] = Sessions.Now;
                    return true;
                }
            return false;
        });
    }

    /// <summary>CON-590: the run is over, with its result.</summary>
    static void End(Cfg cfg, JsonObject run, string state, string why, Heard ear, List<Threads.Part> threads)
    {
        var now = Sessions.Now;
        var text = Cut(ear.Text.Length > 0 ? ear.Text : ear.Reply, cfg.Tasks("task_result_max"));
        var prs = new JsonArray(threads.SelectMany(x => PrWatch.Of(x.Sid).OfType<JsonObject>()).DistinctBy(p => p.Str("url"))
            .Select(p => (JsonNode?)new JsonObject { ["url"] = p.Str("url"), ["state"] = p.Str("state") }).ToArray());
        var linked = Linked(run);
        if (!Change(run, r =>
        {
            (r["state"], r["why"], r["ended"], r["ask"], r["threads"]) = (state, why, now, null, linked.DeepClone());
            r.Remove("question");
            r["result"] = text.Length == 0 && prs.Count == 0 ? null
                : new JsonObject { ["text"] = text, ["at"] = now, ["seconds"] = Math.Max(1, (long)(now - r.Num("started"))), ["prs"] = prs.DeepClone() };
        })) return;
        Ears.Remove(run.Str("id"));
        Audit.Write("task_run_" + state, ("id", run.Str("id")), ("why", why));
        Poke();  // the next task of the project
    }

    /// <summary>CON-589: the owner goes on with a thread of a run that failed: when the task has no newer run and was not changed since,
    /// that run goes on.</summary>
    public static void Continued(string thread)
    {
        if (Threads.RunOf(thread) is not { Length: > 0 } id || !Threads.RunsAtWork().Contains(id)) return;
        var went = Store.Update(d =>
        {
            foreach (var (_, t) in All(d))
            {
                if (Runs(t).LastOrDefault() is not { } r || r.Str("id") != id) continue;
                if (r.Str("state") != "failed" || r.Long("rev") != t.Long("rev") || !r.Bool("sent")
                    || OpenRuns(All(d)).Any(x => x.Run.Str("project") == r.Str("project") && x.Run.Str("state") != "queued")) return false;
                (r["state"], r["why"], r["ended"], r["result"], r["asked_end"], r["threads"]) = ("running", "", 0.0, null, false, new JsonArray());
                t!["updated"] = Sessions.Now;
                return true;
            }
            return false;
        });
        if (!went) return;
        Audit.Write("task_run_continued", ("id", id));
        Poke();
    }

    // ---- sending ---------------------------------------------------------------------------------------------------------------
    /// <summary>CON-584, CON-585: the first run of a project goes to its main session when that is free. `sent` is saved before the message
    /// goes: after a crash nothing is sent a second time (CON-583).</summary>
    static void Send(Cfg cfg, string task, JsonObject run)
    {
        var (id, project) = (run.Str("id"), run.Str("project"));
        if (!Projects(cfg).ContainsKey(project)) { End(cfg, run, "failed", "project_gone", new Heard(), []); return; }
        if (Later.GetValueOrDefault(project) > Sessions.Now || Threads.MainOf(cfg, project) is not { } main || Doc[task] is not JsonObject t) return;
        main = Sessions.Latest(main);
        if (Chat.OpenOf(main) is not { } chat)
        {
            if (Resume.PausedUntil(main) != null) { Waits[id] = "limit"; return; }
            (var made, _) = Chat.Open(cfg, main, AccountGate.ForNew(cfg, "claude"), AccountGate.ForNew(cfg, "codex"), null, "console", new JsonObject(), false, null);
            if (made == null) { Waits[id] = "main_busy"; return; }  // open in a terminal, or its engine does not start
            chat = made;
        }
        var why = chat.Deliver(id, Message(task, id, t), () =>
        {
            if (!Change(run, r => (r["state"], r["sent"], r["started"], r["sid"]) = ("running", true, Sessions.Now, main))) return false;
            foreach (var (file, _) in FilesOf(t)) Files.Bind(file, main);
            return true;
        });
        if (why.Length == 0) { Waits.TryRemove(id, out _); return; }
        Waits[id] = why == "not_sent" ? "main_busy" : why;
        if (why != "not_sent") return;
        Later[project] = Sessions.Now + Math.Max(1, cfg.Raw.Long("route_cooldown"));  // known: nothing was delivered
        Change(run, r => (r["state"], r["sent"], r["started"]) = ("queued", false, 0.0));
    }

    /// <summary>CON-594: what the audit log keeps of a message of a run: its tag and ids, never the task's words.</summary>
    public static string Ids(string message) => string.Join(' ', message.Split('\n')[0].Split(' ').Take(4));

    static string Message(string task, string run, JsonObject t)
    {
        var text = TextOf(t);
        var files = FilesOf(t).Select(f => (f.N, Meta: Files.Get(f.Id))).Where(f => f.Meta != null).Select(f => $"File {f.N} ({f.Meta.Str("name")}):\n{Files.AttachedLine(f.Meta!)}").ToList();
        return $"{Tag}{task} {run} {OneLine(t.Str("title"))}\n" +
            $"The owner runs this task of their list. Hand its work to threads as usual, and put \"run\": \"{run}\" into each {Threads.Marker} line of it. " +
            "When every thread of it is done and nothing is left, end your reply with this on its own line:\n" +
            Marker + " {\"run\": \"" + run + "\", \"state\": \"done\", \"text\": \"<what was done, for the owner>\"}\n" +
            "Use the state \"failed\" with the reason when it cannot be done, and \"question\" with your question when you need the owner's answer. Never say done before that." +
            (files.Count > 0 ? " Give a thread the path of each file it needs." : "") +
            (text.Contains("[[file:", StringComparison.Ordinal) ? " [[file:N]] in the task means file N below." : "") +  // a text an older console wrote
            (text.Length > 0 ? $"\n\nThe task is the title above. Its description:\n{text}" : "\n\nThe task is the title above; it has no description.") + (files.Count > 0 ? "\n\n" + string.Join("\n", files) : "");
    }

    /// <summary>CON-588: the one question about an end that is not clear, never with the task's own words.</summary>
    static string EndQuestion(string task, string run, bool early) => $"{Tag}{task} {run}\n" +
        (early ? "You said that this task is done, but it has no thread, or a thread of it is not done."
            : "Nothing works on this task now, and you did not say how it ended.") +
        $" If work is left, hand it to a thread with \"run\": \"{run}\" now. Else end your answer with this on its own line, with the state done, failed or question:\n" +
        Marker + " {\"run\": \"" + run + "\", \"state\": \"…\", \"text\": \"…\"}";
}
