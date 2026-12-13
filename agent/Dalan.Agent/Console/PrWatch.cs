using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-92..94: the GitHub pull requests a session printed, watched by the agent with `gh pr view` (no page
/// needed). Each is a badge on the page; when its CI passes or fails, or it is merged or closed, the session is told.
/// Kept in the store (`pr_watch`: {sid: [pr]}), so a restart keeps it.</summary>
static partial class PrWatch
{
    public const string Mark = "[Console PR watch]";
    static readonly string[] Told = ["success", "failure", "merged", "closed"];
    static readonly string[] Bad = ["FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE", "ERROR"];

    [GeneratedRegex(@"https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)")]
    private static partial Regex Link();

    static JsonObject All => Store.Doc.O("pr_watch");

    /// <summary>The session's watched pull requests, for the page.</summary>
    public static JsonArray Of(string? sid) => sid == null || Threads.HasThreads(sid) ? new JsonArray() : (JsonArray)All.A(sid).DeepClone();  // CON-222: a main session with threads shows none

    public static JsonObject Event(string? sid) => new() { ["t"] = "prs", ["list"] = Of(sid) };

    /// <summary>Every pull request link in a text the session showed starts to be watched (CON-92).</summary>
    public static void Scan(Cfg cfg, string? sid, string text)
    {
        if (sid == null || !cfg.PrWatch || !text.Contains("github.com/") || Threads.HasThreads(sid)) return;  // CON-222: only its thread's own
        var found = Link().Matches(text).Select(m => (Repo: m.Groups[1].Value, N: long.Parse(m.Groups[2].Value))).Distinct().ToList();
        if (found.Count == 0) return;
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
                if (list.OfType<JsonObject>().Any(p => p.Str("repo") == repo && p.Long("n") == num)) continue;
                list.Add((JsonNode)new JsonObject
                {
                    ["repo"] = repo, ["n"] = num, ["url"] = $"https://github.com/{repo}/pull/{num}", ["title"] = "", ["state"] = "new",
                    ["failed"] = new JsonArray(), ["said"] = "", ["added"] = Sessions.Now, ["seen"] = 0,
                });
                n++;
            }
            while (list.Count > cfg.PrWatchMax) list.RemoveAt(0);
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

    /// <summary>One round: each pull request's state from gh; a new state told once; old ones dropped.</summary>
    static void Check(Cfg cfg)
    {
        var gh = cfg.Gh;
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
                var done = p.Str("state") is "merged" or "closed";
                if ((done && Sessions.Now - p.Num("seen") > cfg.PrWatchKeep) || Sessions.Now - p.Num("added") > cfg.PrWatchHours * 3600)
                {
                    Change(sid, repo, n, null);
                    continue;
                }
                if (done) continue;
                var fresh = p.Str("state") == "new";
                var (state, title, failed, err) = Read(gh, repo, n);
                if (state == null && fresh && err.Contains("Could not resolve"))  // a link to no pull request (CON-92)
                {
                    Change(sid, repo, n, null);
                    continue;
                }
                if (state == null)
                {
                    if (p.Str("error") != err) Change(sid, repo, n, x => x["error"] = err);
                    continue;
                }
                if (fresh && state is "merged" or "closed")  // an old link: never told, never shown
                {
                    Change(sid, repo, n, null);
                    continue;
                }
                var said = p.Str("said");
                if (fresh && state is "success" or "failure") said = state;  // the AI just saw it: no message for the first look
                else if (state == "pending") said = "";  // CI runs again (a push, a rerun): its next end is told again
                var tell = Told.Contains(state) && said != state;
                var changed = state != p.Str("state") || title != p.Str("title") || J.Dump(failed) != J.Dump(p["failed"]) || p.ContainsKey("error");
                if (changed || said != p.Str("said"))
                    Change(sid, repo, n, x =>
                    {
                        x["state"] = state;
                        x["title"] = title;
                        x["failed"] = failed.DeepClone();
                        x["said"] = said;
                        x["seen"] = Sessions.Now;
                        x.Remove("error");
                    });
                if (tell && Chat.Tell(cfg, sid, Message(repo, n, title, state, failed)))
                    Change(sid, repo, n, x => x["said"] = state);
            }
        }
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

    /// <summary>(state, title, failed checks, error) of one pull request from `gh pr view`.</summary>
    static (string? State, string Title, JsonArray Failed, string Error) Read(string gh, string repo, long n)
    {
        var text = Proc.Run([gh, "pr", "view", n.ToString(), "--repo", repo, "--json", "number,title,state,url,statusCheckRollup"], 30000);
        if (text == null) return (null, "", new JsonArray(), "gh cannot run");
        if (J.Obj(text) is not { } o) return (null, "", new JsonArray(), text.Trim() is { Length: > 0 } t ? t[..Math.Min(200, t.Length)] : "gh failed");
        var failed = new List<string>();
        var pending = 0;
        var all = 0;
        foreach (var c in o.A("statusCheckRollup").OfType<JsonObject>())
        {
            all++;
            var name = c.Str("name") is { Length: > 0 } nm ? nm : c.Str("context");
            if (c.Str("__typename") == "StatusContext")
            {
                if (Bad.Contains(c.Str("state"))) failed.Add(name);
                else if (c.Str("state") is "PENDING" or "EXPECTED") pending++;
            }
            else if (c.Str("status") != "COMPLETED") pending++;
            else if (Bad.Contains(c.Str("conclusion"))) failed.Add(name);
        }
        var state = o.Str("state") switch
        {
            "MERGED" => "merged",
            "CLOSED" => "closed",
            _ => failed.Count > 0 ? "failure" : pending > 0 ? "pending" : all > 0 ? "success" : "open",
        };
        return (state, o.Str("title"), J.Arr(failed.Distinct()), "");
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
