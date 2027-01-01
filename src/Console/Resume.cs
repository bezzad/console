using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-225..CON-228: something a usage limit paused. Kind `thread` (Key = thread id) or `main` (Key = session id of the
/// project's main session); Until = the reset time it waits for, Next = the earliest look (a persisted wake-up), Tries = resumes
/// already sent, Unknown = looks that could not tell the capacity, Held = it gave up and waits for the owner.</summary>
sealed record ResumeItem(string Kind, string Key, string Project, string Account, DateTimeOffset? Until, DateTimeOffset? Next,
    long Tries, long Unknown, bool Held, string Window = "");

/// <summary>CON-225..CON-228: automatic resume after a usage limit, run by the main session's console, not by a browser or a model.
/// Everything it waits for lives in the store (a thread in state `limited` with its task kept, a `resume` record per main session),
/// so a restart keeps it. Once a minute (`resume_tick`) it looks at each paused item whose time has come: it reads the account's
/// usage (<see cref="Usage.Of"/>); only a confirmed room goes on. The main session is told first, its threads go back to the queue
/// (<see cref="Threads.Schedule"/> keeps priority, prerequisites and `thread_max`). No model decides anything here.</summary>
static class Resume
{
    const string Tag = "[Console]";
    static readonly object Gate = new();
    static readonly AutoResetEvent Wake = new(false);

    /// <summary>A setting changed: the loop looks at once instead of after its wait.</summary>
    public static void Poke() => Wake.Set();

    public static void Loop()
    {
        while (true)
        {
            var wait = 60;
            try
            {
                var cfg = Cfg.Load();
                wait = cfg.ResumeTick;
                Chat.CheckSilence(cfg);  // CON-335: same wake-up, independent of automatic resume
                Threads.WatchWaits(cfg);  // CON-479: a wait that takes too long
                Threads.WatchNear(cfg);  // CON-378: a working thread's account near its limit
                Pass(cfg);
            }
            catch (Exception e) when (e is IOException or InvalidOperationException or HttpRequestException) { Health.Error($"resume: {e.Message}"); }
            Wake.WaitOne(wait * 1000);
        }
    }

    /// <summary>CON-226: wait after the n-th try that did not work: `resume_backoff`, doubled each time, at most 15 minutes.</summary>
    public static TimeSpan Backoff(Cfg cfg, long n) => TimeSpan.FromSeconds(Math.Min(cfg.ResumeBackoff * Math.Pow(2, Math.Max(0, Math.Min(n, 20) - 1)), 900));

    /// <summary>CON-226, CON-228: should this item go on now? Returns the item as it should be kept (a new wake-up, a new reset
    /// time, a count, or given up). Pure but for the one usage read (`cap`), asked only when its time has come.</summary>
    public static (bool Go, ResumeItem Item) Judge(Cfg cfg, DateTimeOffset now, ResumeItem i, Func<string, Usage.Capacity> cap)
    {
        if (i.Held) return (false, i);
        if (i.Tries >= cfg.ResumeTries) return (false, i with { Held = true });
        var delay = TimeSpan.FromSeconds(cfg.ResumeDelay);
        if (i.Until == null && i.Next == null) return (false, i with { Next = now + delay });  // no reset time: a first look after the delay
        var due = new[] { i.Until + delay, i.Next }.Where(x => x != null).Max() ?? now;
        if (now < due) return (false, i);
        var c = cap(i.Account);
        switch (c.State)
        {
            case "available":
                return (true, i);
            case "exhausted":  // another window is still full: wait for its reset, not for a guess
                return (false, i with { Until = c.Until, Next = null, Unknown = 0, Window = c.Window });
            default:  // unknown is never available: look again later, a few times
                var n = i.Unknown + 1;
                return n >= cfg.ResumeTries ? (false, i with { Unknown = n, Held = true }) : (false, i with { Unknown = n, Next = now + Backoff(cfg, n) });
        }
    }

    /// <summary>One look at everything paused (the loop calls it once a `resume_tick`).</summary>
    public static void Pass(Cfg cfg)
    {
        if (Threads.ShuttingDown) return;
        Threads.Orphans(cfg);  // CON-559
        lock (Gate)
        {
            var now = DateTimeOffset.Now;
            var projects = cfg.Projects();
            var caps = new Dictionary<string, Usage.Capacity>();  // one read of an account per pass
            Usage.Capacity Cap(string account)
            {
                if (!caps.TryGetValue(account, out var c))  // CON-350: a Codex account ("codex:<name>") is read through its quota
                    caps[account] = c = account.StartsWith("codex:", StringComparison.Ordinal) ? CodexUsage.Of(cfg, account[6..]) : Usage.Of(cfg, account);
                return c;
            }
            bool Off(string account) => account.StartsWith("codex:", StringComparison.Ordinal)  // CON-497: it waits for a resume
                ? Accounts.Blocked(cfg, "codex", account[6..]).Length > 0 : Accounts.Blocked(cfg, "claude", account).Length > 0;
            foreach (var (sid, r) in Doc.Where(kv => kv.Value.Bool("net")).Select(kv => (kv.Key, (JsonObject)kv.Value!.DeepClone())).ToList())  // CON-623
            {
                if (projects.FirstOrDefault(p => p.Name == r.Str("project")) is not { AutoResume: true } || now < Time(r.Str("next"))
                    || !ConsoleNetwork.Carries(r.Str("engine"), true) || Chat.OpenOf(sid) is { Busy: true }) continue;
                var n = r.Long("tries") + 1;
                if (n > cfg.ResumeTries) { Clear(sid); Audit.Write("main_resume_failed", ("sid", sid)); continue; }
                Store.Update(d =>
                {
                    if (((JsonObject)d["resume"]!)[sid] is JsonObject x) (x["tries"], x["next"]) = (n, Iso(now + Backoff(cfg, n)));
                });
                Audit.Write("main_resumed", ("sid", sid), ("project", r.Str("project")), ("why", "network"), ("try", n), ("by", "scheduler"));
                if (!Chat.Tell(cfg, sid, $"{Tag} The network connection is back. Go on where you stopped, and look at the threads of this project:" + Threads.QueueText(cfg, sid)))
                    Audit.Write("main_resume_failed", ("sid", sid));
            }
            foreach (var m in Mains())
            {
                if (Off(m.Account)) continue;
                if (projects.FirstOrDefault(p => p.Name == m.Project) is not { AutoResume: true }) continue;  // off, or the project is gone
                var (go, kept) = Judge(cfg, now, m, Cap);
                if (!go) { Keep(m, kept, SetMain); continue; }
                if (Chat.OpenOf(m.Key) is { Busy: true }) continue;  // it works already: never a second message
                SetMain(kept with { Tries = m.Tries + 1, Next = now + Backoff(cfg, m.Tries + 1), Unknown = 0 });
                var said = $"{Tag} Your account's usage limits have reset. Go on where you stopped, and look at the threads of this project:" + Threads.QueueText(cfg, m.Key);
                Audit.Write("main_resumed", ("sid", m.Key), ("project", m.Project), ("account", m.Account), ("try", m.Tries + 1), ("by", "scheduler"));
                if (!Chat.Tell(cfg, m.Key, said)) Audit.Write("main_resume_failed", ("sid", m.Key));
            }
            foreach (var t in Threads.Limited())
            {
                if (Off(t.Account)) continue;
                if (projects.FirstOrDefault(p => p.Name == t.Project) is { AutoResume: false }) continue;
                var (go, kept) = Judge(cfg, now, t, Cap);
                if (!go) { Keep(t, kept, Threads.SetResume); continue; }
                Threads.Requeue(t, now + Backoff(cfg, t.Tries + 1));
            }
        }
        Threads.Schedule(cfg); // also recheck quota waits, escalations and cross-engine failover
    }

    /// <summary>Save what the look changed and say it once in the audit log.</summary>
    static void Keep(ResumeItem was, ResumeItem now, Action<ResumeItem> save)
    {
        if (now == was) return;
        save(now);
        if (now.Held && !was.Held)
            Audit.Write("resume_gave_up", ("kind", now.Kind), ("id", now.Key), ("tries", now.Tries), ("unknown", now.Unknown));
        else if (now.Unknown > was.Unknown)
            Audit.Write("resume_unknown", ("kind", now.Kind), ("id", now.Key), ("count", now.Unknown));
        else if (now.Until != was.Until)
            Audit.Write("resume_waiting", ("kind", now.Kind), ("id", now.Key), ("window", now.Window), ("until", now.Until?.ToString("o")));
    }

    // ---- the main session's own pause ---------------------------------------------------------------------------------
    static JsonObject Doc => Store.Doc.O("resume");

    static string? Iso(DateTimeOffset? t) => t?.ToString("yyyy-MM-dd'T'HH:mm:sszzz");
    static DateTimeOffset? Time(string s) => DateTimeOffset.TryParse(s, out var t) ? t : null;

    /// <summary>CON-227: the project's main session stopped in a turn on a usage limit: kept in the store, with the window that
    /// is full now and the reset time when known. A limit again after a resume keeps its tries.</summary>
    public static void Pause(string sid, string project, string account, string? until)
    {
        var window = Usage.FullWindowOf(account);
        Store.Update(d =>
        {
            var all = (JsonObject)d["resume"]!;
            if (all[sid] is not JsonObject r || r.Bool("net")) all[sid] = r = new JsonObject { ["since"] = Sessions.Now };
            r["project"] = project; r["account"] = account;
            if (!string.IsNullOrEmpty(until)) r["until"] = until; else r.Remove("until");
            if (window.Length > 0) r["window"] = window;
        });
        Audit.Write("main_paused", ("sid", sid), ("project", project), ("account", account), ("window", window), ("until", until ?? ""));
    }

    /// <summary>CON-314: the kept pause of this main session: its reset time ("" when unknown), or null when none is kept.</summary>
    public static string? PausedUntil(string sid) => Doc[sid] is JsonObject r ? && !r.Bool("net") ? r.Str("until") : null;

    /// <summary>CON-623: the lost network cut the last turn of this main session, and it goes on by itself.</summary>
    public static bool Offline(string sid) => Doc[sid].Bool("net");

    /// <summary>CON-623: keep that the network cut a turn of this main session. The count starts again when the connection was
    /// really lost since the last cut. False: it was cut `resume_tries` times on a good connection; that is an error.</summary>
    public static bool Cut(Cfg cfg, string sid, string project, string engine)
    {
        var was = Doc[sid] as JsonObject;
        var n = was == null || !was.Bool("net") || ConsoleNetwork.LostSince(was.Num("at")) ? 0 : was.Long("tries");
        if (n >= cfg.ResumeTries) return false;
        Store.Update(d => ((JsonObject)d["resume"]!)[sid] = new JsonObject
        {
            ["net"] = true, ["project"] = project, ["engine"] = engine, ["at"] = Sessions.Now, ["tries"] = n, ["next"] = Iso(DateTimeOffset.Now + Backoff(cfg, n + 1)),
        });
        Audit.Write("main_paused", ("sid", sid), ("project", project), ("why", "network"));
        return true;
    }

    /// <summary>CON-228: the main session went on, was ended or moved by the owner: nothing waits for it.</summary>
    public static void Clear(string sid)
    {
        if (!Doc.ContainsKey(sid)) return;
        Store.Update(d => ((JsonObject)d["resume"]!).Remove(sid));
    }

    static List<ResumeItem> Mains() => Doc.Where(kv => kv.Value is JsonObject && !kv.Value.Bool("net")).Select(kv =>
    {
        var r = (JsonObject)kv.Value!;
        return new ResumeItem("main", kv.Key, r.Str("project"), r.Str("account", "pc"), Time(r.Str("until")), Time(r.Str("next")),
            r.Long("tries"), r.Long("unknown"), r.Bool("held"), r.Str("window"));
    }).ToList();

    static void SetMain(ResumeItem i) => Store.Update(d =>
    {
        if (((JsonObject)d["resume"]!)[i.Key] is not JsonObject r) return;
        if (Iso(i.Until) is { } u) r["until"] = u;
        if (Iso(i.Next) is { } n) r["next"] = n; else r.Remove("next");
        r["tries"] = i.Tries;
        if (i.Unknown > 0) r["unknown"] = i.Unknown; else r.Remove("unknown");
        if (i.Held) r["held"] = true; else r.Remove("held");
        if (i.Window.Length > 0) r["window"] = i.Window;
    });
}
