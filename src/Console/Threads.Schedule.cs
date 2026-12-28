using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-143, CON-404..CON-408: the scheduler. One pass for every project: the catalog and the accounts' numbers are
/// read first (never a network call under the lock), then the tasks are chosen and reserved under <see cref="Gate"/> (the
/// task turns running with a new lease, so it is never given twice), then started outside the lock.</summary>
static partial class Threads
{
    static readonly string[] DispatchClears = ["reason", "wait", "wait_why", "reset", "retry_at", "retry", "blocked_by", "avoid", "confirm_room", "next", "limit_told",
        "waits", "waits_told", "waiting_since", "wait_told", "account_told", "unseen", "background", "unclear", "look"];  // CON-479, CON-480

    /// <summary>What the scheduler reads about a thread before it takes the lock (session lookups read files).</summary>
    sealed record Look((string Engine, string Account)? Target, string Engine, string Account);

    static RoutePlan Plan(Cfg cfg, string? project, TaskSpec spec, List<ModelInfo> models, Pick pin, int steps, string home)
    {
        var history = RouteStats.Estimates(cfg).Where(h => h.Category == (spec.Category == "" ? "legacy" : spec.Category)
            && h.Size == (spec.Complexity == "" ? "medium" : spec.Complexity)).ToList();
        var min = (int)cfg.Raw.Long("route_min_samples");
        double Cost(ModelInfo m, string effort) =>  // CON-412: failures only, so a proven model never loses to an untried one
            history.FirstOrDefault(x => x.Model == m.Id && x.Effort == effort) is { Runs: > 0 } h ? RouteStats.Penalty(h.Runs, h.Failures, min) : 0;
        return Routing.Decide(spec, models, Routing.RulesFor(cfg, project), pin.Model ?? "", pin.Effort ?? "", steps,
            cfg.Raw.Bool("route_auto"), cfg.Raw.Str("route_missing"), Cost, home);
    }

    /// <summary>CON-375: the catalog with a pinned model the engine's list does not show (a full id the setup check accepted).</summary>
    static List<ModelInfo> WithPin(Cfg cfg, List<ModelInfo> models, string? model, string engine)
    {
        if (model is not { Length: > 0 } named || named == "default" || models.Any(m => m.Id == named)) return models;
        return [.. models, Routing.Named(cfg, engine.Length > 0 ? engine : Accounts.EngineOf(cfg, named, cfg.ThreadEngine), named, models.Count)];
    }

    /// <summary>A thread that waits for the owner (a question), a reset or work outside (CON-479) holds its task, not a place.</summary>
    static bool Occupied(JsonObject? t) => t?.Str("state") is not ("limited" or "question" or "outside" or "look");

    /// <summary>CON-408: the paths a task changes ([] when it does not say: it overlaps nothing).</summary>
    static IReadOnlyList<string> PathsOf(JsonObject task) => TaskSpec.FromJson(task["spec"]).Touches;

    /// <summary>CON-408: a running task (not paused by a limit) in the same folder changes an overlapping path.</summary>
    static bool Conflict(JsonObject t, JsonObject k, IEnumerable<(string Id, JsonObject Task)> active)
    {
        var paths = PathsOf(k);
        return paths.Count > 0 && active.Any(x => Get(x.Id) is { } other && KeepsPaths(other, x.Task) && other.Str("cwd") == t.Str("cwd")
            && Routing.Overlap(paths, PathsOf(x.Task)));
    }

    /// <summary>Keep why a task waits (shown on its card); saved only when it changed.</summary>
    static bool Wait(string id, JsonObject k, string why, DateTimeOffset? reset = null, string detail = "")
    {
        if (k.Str("wait") == why && k.Str("reset") == (Iso(reset) ?? "") && k.Str("wait_why") == detail) return false;
        SaveTask(id, k.Str("id"), task =>
        {
            task["wait"] = why;
            if (reset != null) task["reset"] = Iso(reset); else task.Remove("reset");
            if (detail.Length > 0) task["wait_why"] = detail; else task.Remove("wait_why");
        });
        return true;
    }

    /// <summary>The thread's pin for this task: the hand's or the owner's account, model and effort (CON-375, CON-376), and
    /// the engine the account belongs to. A task from before m346 (no spec) keeps the model and effort its thread had.</summary>
    static (Pick Pin, string Engine) PinOf(JsonObject t, JsonObject k, Look look)
    {
        var legacy = !k.ContainsKey("spec");
        var pin = new Pick(k.Str("pin_account"), k.Str("pin_model", legacy ? t.Str("model") : ""), k.Str("pin_effort", legacy ? t.Str("effort") : ""));
        var engine = k.Str("pin_engine");
        if (pin.Account == "" && t.Bool("account_hand")) (pin, engine) = (pin with { Account = look.Account }, look.Engine);
        return (pin, engine);
    }

    /// <summary>CON-401..CON-403: the router's plan for a task now, with its pin, and the fitting models in order.</summary>
    static (TaskSpec Spec, Pick Pin, List<ModelInfo> Models, RoutePlan Plan, IEnumerable<Candidate> List) Fitting(Cfg cfg, JsonObject t, JsonObject k, Look look, List<ModelInfo> models)
    {
        var spec = TaskSpec.FromJson(k["spec"]);
        var (pin, engine) = PinOf(t, k, look);
        models = WithPin(cfg, models, pin.Model, engine);
        var plan = Plan(cfg, t.Str("project"), spec with { Engine = engine.Length > 0 ? engine : spec.Engine }, models, pin, (int)k.Long("escalations"), look.Engine);
        IEnumerable<Candidate> list = plan.Candidates;
        if (k.Str("model").Length > 0)  // a task that goes on keeps its model while it fits (no needless handoff)
            list = list.OrderByDescending(c => c.Model == k.Str("model") && c.Engine == k.Str("engine"));
        return (spec, pin, models, plan, list);
    }

    /// <summary>CON-401..CON-404, CON-410: the model, effort and account a task starts on now, or why it cannot.
    /// `confirmed` asks for known room (a failover); `avoid` is the account a limit stopped.</summary>
    static bool CandidateFor(Cfg cfg, JsonObject t, JsonObject k, Look look, QuotaPool pool, List<ModelInfo> models,
        out (Candidate Choice, string Account, ModelInfo Model, string Reason) result, out string why, bool confirmed = false, string avoid = "")
    {
        result = default;
        (var spec, var pin, models, var plan, var list) = Fitting(cfg, t, k, look, models);
        why = plan.Refused.Length > 0 ? plan.Refused : "capacity";
        var heavy = spec.Workload == "large" || spec.Scope == "large";
        var finishing = k.Bool("resume");
        // CON-479: wait for the session's own place if it is occupied. Only a full account calls for
        // normal failover to known room. An explicit pin always wins.
        if (k.ContainsKey("wake_at") && pin.Account == "" && !k.Bool("free") &&
            pool.Accounts.FirstOrDefault(a => a.Engine == look.Engine && a.Name == look.Account) is { } current)
        {
            if (current.Quota.Band == "full") confirmed = true;
            else
            {
                pin = pin with { Account = current.Name };
                list = list.Where(c => c.Engine == current.Engine);
            }
        }
        foreach (var c in list)
        {
            var model = models.First(m => m.Id == c.Model && m.Engine == c.Engine);
            var preferred = look.Target is { } target && target.Engine == c.Engine ? target.Account
                : c.Engine == "codex" ? t.Str("codex_account", CodexAccounts.PC) : t.Str("account", Accounts.PC);
            var lead = look.Target is { } main && main.Engine == c.Engine ? main.Account : "";
            var a = pool.Eligible(c, pin.Account, preferred, finishing, confirmed, heavy, model.Free, avoid, lead).FirstOrDefault()?.Name;
            if (a == null && model.Free && !confirmed) a = pin.Account.Length > 0 ? pin.Account : preferred;  // a free model needs no room
            if (a == null || (!model.Id.StartsWith(Accounts.Local, StringComparison.Ordinal) && AccountGate.Why(cfg, c.Engine, a).Length > 0)) continue;  // CON-497
            result = (c, a, model, plan.Reason);
            return true;
        }
        if (plan.Refused.Length == 0 && Unusable(cfg, pin.Account, PinOf(t, k, look).Engine, list, pool, look) is { Length: > 0 } nobody) why = NoAccount + nobody;
        return false;
    }

    static readonly string[] BothEngines = ["claude", "codex"];
    const string NoAccount = "account: ";  // CON-560, CON-562: before the reason of a task that waits for an account, not for room

    /// <summary>CON-560, CON-562: why the pinned account, or every account of the fitting models, may not get work; "" when it is only full.</summary>
    static string Unusable(Cfg cfg, string pin, string engine, IEnumerable<Candidate> list, QuotaPool pool, Look look)
    {
        if (pin.Length == 0)
            return list.Any(c => pool.Accounts.Any(a => a.Engine == c.Engine && (a.Auto || (look.Target is { } main && main.Engine == a.Engine && main.Account == a.Name)))) ? ""
                : AccountGate.Nobody(cfg, list.Select(c => c.Engine));
        var why = (engine.Length > 0 ? [engine] : BothEngines).Select(e => (Engine: e, Why: AccountGate.Why(cfg, e, pin))).ToList();
        if (why.Any(x => x.Why.Length == 0)) return "";
        var said = why.OrderBy(x => x.Why == "removed").First();
        return AccountGate.Words(said.Engine, pin, said.Why);
    }

    /// <summary>CON-404, CON-479: count the same reservations for a dispatch and a spontaneous wake under Gate.</summary>
    static (int Count, int Paid) Reservations(Cfg cfg, QuotaPool pool, DateTimeOffset now, List<(string Id, JsonObject Task)> active)
    {
        var count = active.Count(x => Occupied(Get(x.Id)));
        var paid = active.Where(x => Occupied(Get(x.Id)) && !x.Task.Bool("free"))
            .Select(x => x.Task.Str("engine", EngineOf(Get(x.Id)!)) + "/" + x.Task.Str("account", Get(x.Id)!.Str(x.Task.Str("engine") == "codex" ? "codex_account" : "account", "pc"))).ToList();
        count += Gateway.Running;  // CON-509
        paid.AddRange(Gateway.Held().Where(x => x.Length > 0));
        pool.Begin(now, cfg.ThreadSlots, paid);
        return (count, paid.Count);
    }

    /// <summary>CON-509: give a request of the AI Gateway its place, under the same numbers as a thread's task. It is text only, so
    /// only an engine that passed the console's check gets it (CON-519). False: it waits, or it goes to `refused`.</summary>
    static bool Give(Cfg cfg, GatewayItem r, QuotaPool pool, List<ModelInfo> models, ref int paidCount, List<(string Id, string Code)> refused,
        HashSet<string> checks)
    {
        if (Gateway.Running >= cfg.Gateway("gateway_parallel")) return false;
        bool No(string code)
        {
            refused.Add((r.Id, code));
            return false;
        }
        if (r.Account.Length > 0 && AccountGate.Code(cfg, r.Engine, r.Account) is { Length: > 0 } off) return No(off);
        var pin = r.Model == "auto" ? "" : r.Model;
        var engines = new List<string>();
        var unknown = false;
        foreach (var engine in r.Engine == "auto" ? ["claude", "codex"] : new[] { r.Engine })
        {
            // CON-509: `auto` takes Codex only when the owner says so, or the model named is a Codex one.
            if (r.Engine == "auto" && engine == "codex" && pin.Length == 0 && !cfg.Raw.Bool(GatewaySettings.CodexAuto)) continue;
            switch (TextOnly.State(cfg, engine).State)
            {
                case "passed": engines.Add(engine); break;
                case "failed" or "missing": break;
                default: unknown = true; checks.Add(engine); break;
            }
        }
        if (engines.Count == 0) return !unknown && No("text_only_unavailable");
        var fitting = models.Where(m => engines.Contains(m.Engine) && (m.Id == pin || !m.Id.StartsWith(Accounts.Local, StringComparison.Ordinal))).ToList();
        var plan = Routing.Decide(TaskSpec.None with { Engine = r.Engine == "auto" ? "" : r.Engine }, fitting, Routing.RulesFor(cfg, null),
            pin, r.Effort, 0, cfg.Raw.Bool("route_auto"), cfg.Raw.Str("route_missing"));
        if (plan.Refused.Length > 0) return !unknown && No(plan.Refused.Contains("effort", StringComparison.Ordinal) ? "effort_unsupported" : "model_unavailable");
        foreach (var c in plan.Candidates)
        {
            var model = fitting.First(m => m.Id == c.Model && m.Engine == c.Engine);
            var preferred = AccountGate.ForNew(cfg, c.Engine);
            var account = pool.Eligible(c, r.Account, preferred, false, false, false, model.Free).FirstOrDefault()?.Name;
            if (account == null && model.Free) account = r.Account.Length > 0 ? r.Account : preferred;
            if (account == null || (!model.Id.StartsWith(Accounts.Local, StringComparison.Ordinal) && AccountGate.Why(cfg, c.Engine, account).Length > 0)) continue;
            if (!model.Free && paidCount >= pool.Limit) return false;
            if (!Gateway.Take(r.Id, c.Engine, c.Model, c.Effort.Length > 0 ? c.Effort : r.Effort, account, model.Free)) return false;
            if (!model.Free)
            {
                paidCount++;
                if (pool.Accounts.FirstOrDefault(a => a.Engine == c.Engine && a.Name == account) is { } used) used.Active++;
            }
            return true;
        }
        // CON-562: nobody is signed in: say it now, a wait would not help
        if (r.Account.Length == 0 && AccountGate.NobodySignedIn(cfg, engines)
            && plan.Candidates.All(c => !fitting.First(m => m.Id == c.Model && m.Engine == c.Engine).Free)) return No("not_signed_in");
        return false;
    }

    /// <summary>CON-143, CON-404..CON-408: start what may start now, across every project.</summary>
    public static void Schedule(Cfg cfg)
    {
        if (ShuttingDown || !(AllTasks().Any(x => x.Task.Str("state") == "queued") || Gateway.Waiting)) return;
        cfg = Cfg.Load();
        var models = Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache"));
        var pool = QuotaPool.Snapshot(cfg, models);
        var looks = new Dictionary<string, Look>();
        foreach (var (id, v) in Doc)
            if (v is JsonObject t && TasksOf(t).Any(k => k.Str("state") == "queued"))
                looks[id] = new Look(Target(t), EngineOf(t), OwnAccount(t));
        var launch = new List<(string Id, JsonObject Task)>();
        var reports = new List<(string Parent, string Message)>();
        var changes = new HashSet<string>();
        var requests = new List<string>();  // CON-509: those of the AI Gateway wait in the same queue
        var refused = new List<(string Id, string Code)>();
        var checks = new HashSet<string>();
        lock (Gate)
        {
            if (ShuttingDown) return;
            var now = DateTimeOffset.Now;
            var all = AllTasks().ToList();
            var states = all.GroupBy(x => x.Task.Str("id")).ToDictionary(g => g.Key, g => g.Count() == 1 ? g.First().Task.Str("state") : "invalid");
            var active = all.Where(x => x.Task.Str("state") == "running").ToList();
            var busy = active.Select(x => x.Id).ToHashSet();
            // CON-408: a ready thread's work is not merged yet: new tasks keep off its paths for a time. Two ready ones never wait for each other.
            var ready = all.Where(x => Ready(x.Task) && Sessions.Now - x.Task.Num("wake_at") < cfg.ThreadWaitMax).ToList();
            var (count, paidCount) = Reservations(cfg, pool, now, active);
            var waiters = all.Where(x => x.Task.Str("state") == "queued").SelectMany(x => x.Task.Strings("after")).CountBy(x => x).ToDictionary();
            var heads = all.Where(x => x.Task.Str("state") == "queued" && !busy.Contains(x.Id))
                .GroupBy(x => x.Id).Select(g => g.MinBy(x => x.Task.Long("seq"))).DistinctBy(x => x.Task.Str("id")).ToDictionary(x => x.Task.Str("id"));
            var asked = Gateway.Queue().ToDictionary(x => x.Id);
            var order = TaskGraph.Order(heads.Values.Select(x => new QueueItem(x.Task.Str("id"), x.Task.Str("priority"),
                now.ToUnixTimeSeconds() - (long)x.Task.Num("wake_at", x.Task.Num("created")), x.Task.Bool("resume"), waiters.GetValueOrDefault(x.Task.Str("id")),
                x.Task.Long("seq"))).Concat(asked.Values.Select(x => new QueueItem(x.Id, "normal", now.ToUnixTimeSeconds() - x.Created.ToUnixTimeSeconds(), false, 0, x.Seq))),
                cfg.Raw.Long("queue_aging"));
            foreach (var item in order)
            {
                if (asked.TryGetValue(item.Key, out var request))
                {
                    if (count >= cfg.ThreadSlots || !Give(cfg, request, pool, models, ref paidCount, refused, checks)) continue;
                    requests.Add(request.Id);
                    count++;
                    continue;
                }
                var (id, k) = heads[item.Key];
                if (Get(id) is not { } t || !looks.TryGetValue(id, out var look)) continue;
                var title = t.Str("title");
                var (graph, blockers) = TaskGraph.Status(k, states);
                if (graph != "ready")
                {
                    var key = string.Join(",", blockers.Order(StringComparer.Ordinal));
                    if (graph == "blocked" && k.Str("blocked_by") != key)  // CON-407: told once per set of broken prerequisites
                    {
                        SaveTask(id, item.Key, x => { x["blocked_by"] = key; x["wait"] = "dependency"; });
                        reports.Add((t.Str("parent"), $"The task of \"{title}\" is blocked: a task it waits for failed, was cancelled or is unknown. " +
                            $"Replan it, or drop those prerequisites with:\n{ControlMarker} " + J.Dump(new JsonObject { ["title"] = title, ["action"] = "unblock" })));
                        changes.Add(id);
                    }
                    else if (graph == "waiting" && (k.Str("blocked_by").Length > 0 || k.Str("wait") != "dependency"))
                    {
                        SaveTask(id, item.Key, x => { x.Remove("blocked_by"); x["wait"] = "dependency"; });
                        changes.Add(id);
                    }
                    continue;
                }
                if (Time(k.Str("retry_at")) > now) continue;
                if (Live(id, t.Str("sid"))?.Busy == true) continue;  // the owner talks with it in its chat: the task starts after that turn
                if (count >= cfg.ThreadSlots) { if (Wait(id, k, "slots")) changes.Add(id); continue; }
                if (Conflict(t, k, Ready(k) ? active : active.Concat(ready))) { if (Wait(id, k, "conflict")) changes.Add(id); continue; }
                if (!CandidateFor(cfg, t, k, look, pool, models, out var match, out var why, k.Bool("confirm_room"), k.Str("avoid")))
                {
                    if (why.StartsWith(NoAccount, StringComparison.Ordinal))
                    {
                        why = why[NoAccount.Length..];
                        if (Wait(id, k, "account", null, why)) changes.Add(id);
                        if (k.Str("account_told") == why) continue;  // CON-560, CON-562: told once per reason
                        SaveTask(id, item.Key, x => x["account_told"] = why);
                        reports.Add((t.Str("parent"), $"The task of \"{title}\" waits: {why}. It goes on by itself when that is done, or name another account with setup."));
                    }
                    else if (why == "capacity" ? Wait(id, k, "capacity", pool.NextReset(), pool.Describe()) : Wait(id, k, "refused", null, why)) changes.Add(id);
                    continue;
                }
                var (c, account, model, reason) = match;
                if (!model.Free && paidCount >= pool.Limit) { if (Wait(id, k, "capacity", pool.NextReset(), pool.Describe())) changes.Add(id); continue; }
                var handoff = k.Str("engine") is { Length: > 0 } was && was != c.Engine;
                JsonObject? sent = null;
                Save(id, x =>
                {
                    var task = TasksOf(x).First(a => a.Str("id") == item.Key);
                    if (handoff) task["transfer"] = task.Str("engine") + " → " + c.Engine;
                    task["engine"] = c.Engine; task["model"] = c.Model; task["effort"] = c.Effort; task["account"] = account;
                    task["tier"] = model.Tier; task["free"] = model.Free; task["route"] = reason;
                    task["state"] = "running";
                    task["dispatch"] = task.Long("dispatch") + 1;
                    task["lease"] = Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8));
                    task["started"] = Sessions.Now;
                    sent = (JsonObject)task.DeepClone();  // what Launch sends: the retry text and resume flag of this dispatch
                    foreach (var field in DispatchClears)
                        if (field != "waits_told" || !task.ContainsKey("wake_at")) task.Remove(field);
                    task.Remove("resume");
                    x["engine"] = c.Engine; x["model"] = c.Model; x["effort"] = c.Effort;
                    x[c.Engine == "codex" ? "codex_account" : "account"] = account;
                    x["state"] = "starting";
                    x.Remove("quiet");
                    x.Remove("closed");  // CON-446: it was started again by hand
                    if (!sent.Bool("resume")) x.Remove("steps");  // CON-161: a new task starts a new checklist
                });
                launch.Add((id, sent!));
                active.Add((id, sent!));
                states[item.Key] = "running";
                count++;
                if (!model.Free) { paidCount++; if (pool.Accounts.FirstOrDefault(a => a.Engine == c.Engine && a.Name == account) is { } used) used.Active++; }
                if (handoff) reports.Add((t.Str("parent"), $"\"{title}\" goes on with {c.Engine} ({c.Model}) after a handoff."));
            }
            foreach (var (id, k) in AllTasks().Where(x => x.Task.Str("state") == "queued").ToList())  // CON-442: what each waiting task would run on now
                if (looks.TryGetValue(id, out var look) && Get(id) is { } t && Choose(cfg, id, t, k, look, models)) changes.Add(id);
        }
        foreach (var (id, code) in refused) Gateway.Fail(id, code);
        foreach (var engine in checks) TextOnly.Look(cfg, engine, Gateway.Poke);
        foreach (var id in requests) Gateway.Start(cfg, id);
        foreach (var (id, task) in launch)
        {
            Audit.Write("thread_task_started", ("id", id), ("task_id", task.Str("id")), ("priority", task.Str("priority")),
                ("engine", task.Str("engine")), ("model", task.Str("model")), ("effort", task.Str("effort")), ("account", task.Str("account")),
                ("route", task.Str("route")), ("attempt", task.Long("dispatch")));
            Launch(cfg, id, task);
        }
        foreach (var id in changes) Changed(id);
        foreach (var (parent, message) in reports) Report(cfg, parent, message);
    }

    /// <summary>CON-410: a thread a limit stopped moves when nothing pins it: to an account of its engine with known room,
    /// else (when its needs and the rules allow) to a fitting model of the other engine. True when it was queued to go on;
    /// false: it waits for the reset (CON-226).</summary>
    static bool Failover(Cfg cfg, string id, string lease)
    {
        if (ShuttingDown || Get(id) is not { } before || before.Bool("account_hand")) return false;
        var models = Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache"));
        var pool = QuotaPool.Snapshot(cfg, models);
        var look = new Look(Target(before), EngineOf(before), OwnAccount(before));
        string to;
        lock (Gate)
        {
            if (Get(id) is not { } t || t.Str("state") != "limited" || TasksOf(t).FirstOrDefault(k => k.Str("lease") == lease && k.Str("state") == "running") is not { } k
                || k.Str("pin_account").Length > 0) return false;
            var paid = AllTasks().Where(x => x.Task.Str("state") == "running" && Occupied(Get(x.Id)) && !x.Task.Bool("free"))
                .Select(x => x.Task.Str("engine") + "/" + x.Task.Str("account")).Concat(Gateway.Held().Where(x => x.Length > 0)).ToList();
            pool.Begin(DateTimeOffset.Now, cfg.ThreadSlots, paid);
            var avoid = k.Str("engine", look.Engine) + "/" + k.Str("account", look.Account);
            var probe = (JsonObject)k.DeepClone();
            probe["resume"] = true;
            if (!CandidateFor(cfg, t, probe, look, pool, models, out var match, out _, confirmed: true, avoid: avoid)) return false;
            to = match.Choice.Engine + "/" + match.Account;
            Save(id, x =>
            {
                var task = TasksOf(x).First(a => a.Str("lease") == lease);
                task["state"] = "queued"; task["resume"] = true; task["confirm_room"] = true; task["avoid"] = avoid;
                task.Remove("ended");
                x["state"] = "queued";
                x.Remove("until");
                foreach (var r in ResumeKeys) x.Remove(r);
            });
        }
        Audit.Write("thread_failover", ("id", id), ("to", to));
        Changed(id);
        return true;
    }
}
