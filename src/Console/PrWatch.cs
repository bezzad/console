using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-92..94: the GitHub pull requests a session printed, watched by the agent with `gh pr view` (no page
/// needed). Each is a badge on the page; when its CI passes or fails, or it is merged or closed, the session is told.
/// CON-481: one that a thread's open task made is followed past its merge, to the end of the runs of its merge commit.
/// Kept in the store (`pr_watch`: {sid: [pr]}), so a restart keeps it.</summary>
static partial class PrWatch
{
    public const string Mark = "[Console PR watch]";
    static readonly string[] Told = ["success", "failure", "merged", "closed"];

    [GeneratedRegex(@"https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)")]
    private static partial Regex Link();

    static JsonObject All => Store.Doc.O("pr_watch");

    /// <summary>The session's watched pull requests, for the page.</summary>
    public static JsonArray Of(string? sid) => sid == null || Threads.HasThreads(sid) ? new JsonArray() : (JsonArray)All.A(sid).DeepClone();  // CON-222: a main session with threads shows none

    public static JsonObject Event(string? sid) => new() { ["t"] = "prs", ["list"] = Of(sid) };

    /// <summary>Every pull request link in a text the session showed starts to be watched (CON-92).
    /// `task`: the task whose tool call made the pull request of this text, its last link (CON-478).</summary>
    public static void Scan(Cfg cfg, string? sid, string text, string? task = null)
    {
        if (sid == null || !cfg.PrWatch || !text.Contains("github.com/") || Threads.HasThreads(sid)) return;  // CON-222: only its thread's own
        var found = Link().Matches(text).Select(m => (Repo: m.Groups[1].Value, N: long.Parse(m.Groups[2].Value))).Distinct().ToList();
        if (found.Count == 0) return;
        var made = task == null ? default : (Link().Matches(text)[^1].Groups[1].Value, long.Parse(Link().Matches(text)[^1].Groups[2].Value));
        var open = Threads.OpenTasks();
        var again = All.A(sid).OfType<JsonObject>().Where(p => Threads.Over(sid, p.Num("added"))).Select(p => (p.Str("repo"), p.Long("n"))).ToHashSet();
        var added = Store.Update(d =>
        {
            var w = (JsonObject)d["pr_watch"]!;
            if (w[sid] is not JsonArray list)
            {
                list = new JsonArray();
                w[sid] = list;
            }
            var n = 0;
            foreach (var (repo, num) in found)
            {
                if (list.OfType<JsonObject>().FirstOrDefault(p => p.Str("repo") == repo && p.Long("n") == num) is { } old)
                {
                    if (again.Contains((repo, num))) old["added"] = Sessions.Now;  // CON-482: a turn after the task names it again
                    if (made == (repo, num)) old["task"] = task;
                    continue;
                }
                list.Add((JsonNode)new JsonObject
                {
                    ["repo"] = repo, ["n"] = num, ["url"] = $"https://github.com/{repo}/pull/{num}", ["title"] = "", ["state"] = "new",
                    ["failed"] = new JsonArray(), ["said"] = "", ["added"] = Sessions.Now, ["seen"] = 0, ["task"] = made == (repo, num) ? task : "",
                });
                n++;
            }
            while (list.Count > cfg.PrWatchMax && list.FirstOrDefault(p => !open.Contains(p.Str("task"))) is { } first) list.Remove(first);
            return n;
        });
        if (added > 0) Wake.Set();
    }

    static readonly AutoResetEvent Wake = new(false);

    /// <summary>The watch loop: every pr_watch_interval seconds (a new link checks at once).</summary>
    public static void Loop()
    {
        var last = 0.0;
        while (true)
        {
            Wake.WaitOne(1000);
            var cfg = Cfg.Load();
            if (!cfg.PrWatch || Store.Doc.O("pr_watch").Count == 0) continue;
            var fresh = All.Any(kv => kv.Value is JsonArray a && a.OfType<JsonObject>().Any(p => p.Str("state") == "new" && !p.ContainsKey("error")));  // a failing gh waits the interval
            if (!fresh && Sessions.Now - last < cfg.PrWatchInterval) continue;
            last = Sessions.Now;
            try { Check(cfg); }
            catch (Exception e) { Health.Error($"pr watch: {e.GetType().Name}: {e.Message}"); }  // never kills the agent
        }
    }

    /// <summary>One round: each pull request's state from gh; a new state told once; old ones dropped. CON-481: one that a
    /// thread's open task made is followed to the end, also the runs of its merge commit.</summary>
    static void Check(Cfg cfg)
    {
        var gh = cfg.Gh;
        var open = Threads.OpenTasks();
        foreach (var (sid, node) in All.ToList())
        {
            if (Threads.HasThreads(sid))  // CON-222: an old entry of a main session that has threads is dropped
            {
                Store.Update(d => ((JsonObject)d["pr_watch"]!).Remove(sid));
                continue;
            }
            foreach (var p in (node as JsonArray ?? new JsonArray()).OfType<JsonObject>().Select(x => (JsonObject)x.DeepClone()).ToList())
            {
                var repo = p.Str("repo");
                var n = p.Long("n");
                var own = open.Contains(p.Str("task"));
                var done = p.Str("state") is "merged" or "closed";
                if (!own && ((done && Sessions.Now - p.Num("seen") > cfg.PrWatchKeep) || Sessions.Now - p.Num("added") > cfg.PrWatchHours * 3600))
                {
                    Change(sid, repo, n, null);
                    continue;
                }
                if (done && p.Str("said") == p.Str("state") && !(own && p.Str("state") == "merged")) continue;
                var fresh = p.Str("state") == "new";
                if (Look(cfg, sid, repo, n, own) is not { } now) continue;
                if (now.Str("error") is { Length: > 0 } err)
                {
                    if (fresh && !own && err.Contains("Could not resolve")) Change(sid, repo, n, null);  // a link to no pull request (CON-92)
                    continue;
                }
                var state = now.Str("state");
                if (fresh && !own && state is "merged" or "closed")  // an old link: never told, never shown
                {
                    Change(sid, repo, n, null);
                    continue;
                }
                if (fresh && !own && state is "success" or "failure") Change(sid, repo, n, x => x["said"] = state);  // the AI just saw it: no message for the first look
                if (Entry(sid, repo, n) is not { } last) continue;
                state = last.Str("state");
                var news = Told.Contains(state) && last.Str("said") != state ? Message(repo, n, last.Str("title"), state, last.A("failed")) : "";
                var (runs, key, bad) = own && state == "merged" && news.Length == 0 ? RunsNews(cfg, last) : ("", "", "");
                if (news.Length + runs.Length == 0) continue;
                var text = news.Length > 0 ? news : runs;
                void Acknowledge(JsonObject x) { if (news.Length > 0) x["said"] = state; else x["runs_said"] = key; }
                var delivery = Threads.WatchNotice(cfg, sid, p.Num("added"), text, d =>
                    Acknowledge(d.O("pr_watch").A(sid).OfType<JsonObject>().First(x => x.Str("repo") == repo && x.Long("n") == n)));
                if (delivery == Threads.Delivery.Later) continue;
                if (delivery == Threads.Delivery.Saved) Chat.Notice(sid, Event(sid));
                else
                {
                    if (delivery == Threads.Delivery.Direct && !Chat.Tell(cfg, sid, text)) continue;
                    Change(sid, repo, n, Acknowledge);
                }
                if (bad.Length > 0 && delivery != Threads.Delivery.Stale) Threads.RunFailed(cfg, sid, bad);
            }
        }
    }

    static readonly string[] Fields = ["state", "title", "failed", "error", "sha", "merged_seen", "runs", "runs_error", "seen"];  // what a look writes
    static readonly object Reading = new();  // one gh read at a time: an older answer never replaces a newer one

    static JsonObject? Entry(string sid, string repo, long n) =>
        All.A(sid).OfType<JsonObject>().FirstOrDefault(p => p.Str("repo") == repo && p.Long("n") == n)?.DeepClone() as JsonObject;

    /// <summary>Read one pull request now (and, for a task's own merged one, the runs of its merge commit) into the store; what
    /// it is then, or null when it is not watched any more. `error`: gh gave no answer, the state stays as it was.</summary>
    static JsonObject? Look(Cfg cfg, string sid, string repo, long n, bool own)
    {
        lock (Reading)
        {
            if (Entry(sid, repo, n) is not { } p) return null;
            var before = J.Dump(p);
            var (again, rerun) = (false, false);  // CI or a run started again: its next end is told again
            if (p.Str("state") != "merged" || p.Str("sha").Length == 0)
            {
                var (state, title, failed, sha, err) = Read(cfg.Gh, repo, n);
                if (state == null) p["error"] = err;
                else
                {
                    p.Remove("error");
                    again = state == "pending" && p.Str("said").Length > 0;
                    (p["state"], p["title"], p["failed"]) = (state, title, failed);
                    if (sha.Length > 0) p["sha"] = sha;
                }
            }
            if (own && p.Str("state") == "merged" && p.Str("sha").Length > 0)
            {
                if (!p.ContainsKey("merged_seen")) p["merged_seen"] = Sessions.Now;
                var text = Proc.Run([cfg.Gh, "run", "list", "--repo", repo, "--commit", p.Str("sha"), "--limit", "50", "--json", "databaseId,attempt,workflowName,status,conclusion,event,url"], 30000);
                if (TaskEnd.RunsOf(text) is { } runs) { p["runs"] = runs; p.Remove("runs_error"); }
                else p["runs_error"] = true;
                rerun = TaskEnd.Verdict([p]) == "pending" && p.Str("runs_said").Length > 0;
            }
            if (J.Dump(p) == before && !again && !rerun) return p;
            p["seen"] = Sessions.Now;
            Change(sid, repo, n, x =>
            {
                foreach (var name in Fields)
                    if (p[name] is { } v) x[name] = v.DeepClone(); else x.Remove(name);
                if (again) x["said"] = "";
                if (rerun) x["runs_said"] = "";
            });
            return p;
        }
    }

    /// <summary>CON-481: does nothing more come after this merge? Unknown (gh gave no answer) and too fresh are no.</summary>
    static bool Settled(JsonObject p, double interval) => p.Str("sha").Length > 0 && p.ContainsKey("runs") && !p.ContainsKey("runs_error")
        && (p.A("runs").Count > 0 || Sessions.Now - p.Num("merged_seen") >= interval);

    /// <summary>The pull requests a task made, with the session they are kept under (an older one after a carry, CON-101).</summary>
    static List<(string Sid, JsonObject P)> Own(string task) => task.Length == 0 ? [] :
        All.SelectMany(kv => (kv.Value as JsonArray ?? new JsonArray()).OfType<JsonObject>().Where(p => p.Str("task") == task).Select(p => (kv.Key, p))).ToList();

    /// <summary>What the thread is told of its merge commit's runs, once per change: (message, its key, the problem for the main session).</summary>
    static (string Text, string Key, string Bad) RunsNews(Cfg cfg, JsonObject p)
    {
        if (!Settled(p, cfg.PrWatchInterval)) return ("", "", "");
        var mine = p.A("runs").OfType<JsonObject>().Select(r => r.Long("id")).ToHashSet();
        var runs = TaskEnd.Counting(Own(p.Str("task")).Select(x => x.P).Where(x => x.Str("state") == "merged")).Where(r => mine.Contains(r.Long("id"))).ToList();
        if (mine.Count > 0 && runs.Count == 0) return ("", "", "");  // a later merge of the task replaced them all
        var failed = runs.Where(r => r.Str("state") == "failure").ToList();
        if (failed.Count == 0 && runs.Any(r => r.Str("state") == "pending")) return ("", "", "");
        var key = (failed.Count > 0 ? "failed" : "passed") + string.Concat((failed.Count > 0 ? failed : runs).Select(r => $" {r.Long("id")}.{r.Long("attempt")}"));
        if (key == p.Str("runs_said")) return ("", "", "");
        var head = $"{Mark} PR #{p.Long("n")} ({p.Str("repo")}) \"{p.Str("title")}\", after its merge: ";
        if (failed.Count == 0)
            return (head + (runs.Count == 0 ? "no run started for its merge commit." : $"every run of its merge commit passed ({string.Join(", ", runs.Select(r => r.Str("name")))}).")
                + " Go on with what is left, or say that your task is done.", key, "");
        var what = string.Join("; ", failed.Select(r => $"the run \"{r.Str("name")}\" failed: {r.Str("url")}"));
        return (head + what + $". Read its failed log (gh run view {failed[0].Long("id")} --repo {p.Str("repo")} --log-failed), fix the cause, and start it again only when that is right.",
            key, $"after the merge of PR #{p.Long("n")} ({p.Str("repo")}) {what}");
    }

    /// <summary>CON-478: at the end of a turn: the task's own pull requests as gh sees them now. A merge is no news to the thread
    /// that ended the turn.</summary>
    public static void Refresh(Cfg cfg, string task)
    {
        foreach (var (sid, repo, n) in Own(task).Where(x => x.P.Str("state") != "closed").Select(x => (x.Sid, x.P.Str("repo"), x.P.Long("n"))))
            if (Look(cfg, sid, repo, n, true) is { } p && p.Str("state") is "merged" or "closed" && p.Str("said") != p.Str("state"))
                Change(sid, repo, n, x => x["said"] = x.Str("state"));
    }

    /// <summary>CON-478: what is open of a task's own pull requests: what ends by itself (checks and runs, or a gh that gives no
    /// answer), and what does not (still open, failed checks, a failed run).</summary>
    public static (List<string> Waits, List<string> Trouble) OpenOf(string task)
    {
        var (waits, trouble) = (new List<string>(), new List<string>());
        var own = Own(task).Select(x => x.P).ToList();
        var interval = Cfg.Load().PrWatchInterval;
        foreach (var p in own)
        {
            var name = $"PR #{p.Long("n")}";
            switch (p.Str("state"))
            {
                case "closed": break;
                case "merged":
                    if (p.ContainsKey("runs_error") || p.Str("sha").Length == 0) waits.Add($"the runs after the merge of {name} (gh gives no answer)");
                    else if (!Settled(p, interval)) waits.Add($"the runs after the merge of {name}");
                    break;
                case var _ when p.ContainsKey("error"): waits.Add($"{name} (gh gives no answer)"); break;
                case "failure": trouble.Add($"{name} has failed checks: {string.Join(", ", p.A("failed").Select(f => f.Text()))}"); break;
                case "success": trouble.Add($"{name} is still open (its checks passed)"); break;
                case "open": trouble.Add($"{name} is still open"); break;
                default: waits.Add($"the checks of {name}"); break;
            }
        }
        foreach (var r in TaskEnd.Counting(own.Where(p => p.Str("state") == "merged")))
            if (r.Str("state") == "failure") trouble.Add($"the run \"{r.Str("name")}\" failed after the merge: {r.Str("url")}");
            else if (r.Str("state") == "pending") waits.Add($"the run \"{r.Str("name")}\" after the merge");
        return (waits, trouble);
    }

    /// <summary>CON-480: the console's question named what is open: the watch does not say it again.</summary>
    public static void Heard(string task)
    {
        foreach (var (sid, p) in Own(task)) Change(sid, p.Str("repo"), p.Long("n"), x => x["said"] = x.Str("state"));
    }

    /// <summary>Change (or, with null, drop) one watched pull request; the session's open chat sees the new list.</summary>
    static void Change(string sid, string repo, long n, Action<JsonObject>? change)
    {
        Store.Update(d =>
        {
            var w = (JsonObject)d["pr_watch"]!;
            if (w[sid] is not JsonArray list) return;
            var p = list.OfType<JsonObject>().FirstOrDefault(x => x.Str("repo") == repo && x.Long("n") == n);
            if (p == null) return;
            if (change == null) list.Remove(p);
            else change(p);
            if (list.Count == 0) w.Remove(sid);
        });
        Chat.Notice(sid, Event(sid));
    }

    /// <summary>(state, title, failed checks, merge commit, error) of one pull request from `gh pr view`.</summary>
    static (string? State, string Title, JsonArray Failed, string Sha, string Error) Read(string gh, string repo, long n)
    {
        var text = Proc.Run([gh, "pr", "view", n.ToString(), "--repo", repo, "--json", "number,title,state,url,statusCheckRollup,mergeCommit"], 30000);
        if (text == null) return (null, "", new JsonArray(), "", "gh cannot run");
        if (J.Obj(text) is not { } o) return (null, "", new JsonArray(), "", text.Trim() is { Length: > 0 } t ? t[..Math.Min(200, t.Length)] : "gh failed");
        var failed = new List<string>();
        var pending = 0;
        var all = 0;
        foreach (var c in o.A("statusCheckRollup").OfType<JsonObject>())
        {
            all++;
            var name = c.Str("name") is { Length: > 0 } nm ? nm : c.Str("context");
            if (c.Str("__typename") == "StatusContext")
            {
                if (TaskEnd.Bad.Contains(c.Str("state"))) failed.Add(name);
                else if (c.Str("state") is "PENDING" or "EXPECTED") pending++;
            }
            else if (c.Str("status") != "COMPLETED") pending++;
            else if (TaskEnd.Bad.Contains(c.Str("conclusion"))) failed.Add(name);
        }
        var state = o.Str("state") switch
        {
            "MERGED" => "merged",
            "CLOSED" => "closed",
            _ => failed.Count > 0 ? "failure" : pending > 0 ? "pending" : all > 0 ? "success" : "open",
        };
        return (state, o.Str("title"), J.Arr(failed.Distinct()), o.O("mergeCommit").Str("oid"), "");
    }

    /// <summary>What the session is told (CON-94): short, with what to do next.</summary>
    static string Message(string repo, long n, string title, string state, JsonArray failed) =>
        $"{Mark} PR #{n} ({repo}) \"{title}\": " + state switch
        {
            "success" => "CI passed, every check is green. Go on with the next step (review and merge it, if that is the plan).",
            "failure" => $"CI failed: {string.Join(", ", failed.Select(f => f.Text()))}. Read the failed logs (gh run view --log-failed), fix the cause and push.",
            "merged" => "was merged. Go on with what comes after the merge, if anything.",
            _ => "was closed without a merge.",
        };

    /// <summary>`dalan console prs`: every watched pull request, one line each.</summary>
    public static IEnumerable<string> Lines() =>
        All.SelectMany(kv => (kv.Value as JsonArray ?? new JsonArray()).OfType<JsonObject>()
            .Select(p => $"{kv.Key[..8]}  PR #{p.Long("n")} {p.Str("repo")}  {p.Str("state")}  {p.Str("title")}"));
}
