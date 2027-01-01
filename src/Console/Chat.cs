using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>Fan-out to the open pages, with a backlog so a page that reconnects sees what it missed.</summary>
class Hub
{
    const int Backlog = 400;
    protected readonly object Gate = new();
    readonly List<JsonNode> backlog = new();
    public readonly HashSet<Sse> Subs = new();
    public double Seen = Sessions.Now;
    long seq, lost;  // lost: the last event the backlog dropped that was not a streaming piece (CON-77)
    readonly string run = Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4));

    public void Emit(JsonObject ev)
    {
        List<Sse> subs;
        lock (Gate)
        {
            ev["n"] = ++seq;
            if (ev.Str("t") is "user" or "assistant" or "done" && ev["at"] == null) ev["at"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds();  // CON-114
            // CON-77: a full text makes its streaming pieces useless; when full, the oldest piece goes before any text or tool
            if (ev.Str("t") == "assistant") backlog.RemoveAll(IsDelta);
            if (ev.Str("t") == "capacity") backlog.RemoveAll(e => e.Str("t") == "capacity");  // CON-566: only the last numbers count
            backlog.Add(ev);
            if (backlog.Count > Backlog)
            {
                var i = backlog.FindIndex(IsDelta);
                if (i < 0)
                {
                    i = 0;
                    lost = backlog[0]["n"]!.GetValue<long>();
                }
                backlog.RemoveAt(i);
            }
            subs = Subs.ToList();
        }
        foreach (var s in subs) if (!s.Send(ev)) Leave(s);
    }

    /// <summary>A page joins: hello (the last event number, so a fresh page skips what the transcript shows), the
    /// backlog, then the prompts still waiting (always shown; the page drops repeats). CON-605: `back` says how many events
    /// of the backlog follow, and a new event never comes before them: it joins only when it has them all.</summary>
    public virtual void Join(Sse s)
    {
        List<JsonNode> back;
        JsonObject hello;
        long sent;
        lock (Gate)
        {
            back = backlog.ToList();
            sent = seq;
            hello = new JsonObject { ["t"] = "hello", ["last"] = seq, ["run"] = run, ["lost"] = lost, ["back"] = back.Count };
        }
        s.Send(hello);
        while (true)
        {
            foreach (var ev in back) s.Send(ev);
            lock (Gate)
            {
                back = backlog.Where(ev => ev["n"]!.GetValue<long>() > sent).ToList();
                sent = seq;
                if (back.Count > 0) continue;
                Subs.Add(s);
                break;
            }
        }
        foreach (var ev in Waiting()) s.Send(ev);
    }

    protected virtual IEnumerable<JsonObject> Waiting() => [];

    static bool IsDelta(JsonNode? e) => e is JsonObject o && o.Str("t") == "delta";

    /// <summary>CON-77: the last event number and the run, for a page that reads the transcript and then follows.</summary>
    public (long Seq, string Run) Mark() { lock (Gate) return (seq, run); }

    public void Leave(Sse s)
    {
        lock (Gate)
        {
            Subs.Remove(s);
            Seen = Sessions.Now;
        }
    }

    public bool Watched { get { lock (Gate) return Subs.Count > 0; } }
}

/// <summary>One session driven by `claude -p --input-format stream-json --output-format stream-json
/// --permission-prompt-tool stdio`: one long-lived process, its stream turned into small page events; every permission
/// request goes through the folder policy, then to the owner (✅/❌ on the page). Codex turns use `codex exec --json`.</summary>
#pragma warning disable CA1001 // the held-message timer is disposed in Close(), which ends every chat
sealed partial class Chat : Hub
#pragma warning restore CA1001
{
    public static readonly Dictionary<string, Chat> All = new();
    static readonly HashSet<Chat> Live = new();  // CON-134: every open chat, also one that has no session id yet
    public const int IdleClose = 30 * 60;  // a chat nobody watches is closed after this (a waiting prompt is denied)
    public static readonly string[] Modes = ["default", "auto", "acceptEdits", "plan", "bypassPermissions"];
    const string EndPrompt = "You run inside a web console. When the user says they are done and asks you to close or end this " +
        "session, answer in one short line and put [[console:end]] on its own last line; when they ask to archive " +
        "it, use [[console:archive]] instead. The console then ends the session after your reply. Never use these " +
        "markers otherwise.\n\nThe console watches every GitHub pull request link you print and tells you in a new message when " +
        "its CI passes or fails, or when it is merged or closed. After you open or push to a pull request, you need not wait for " +
        "its CI: end your turn and say you wait for it.\n\nYou may react to the user's last message with one emoji: put " +
        "[[console:react 👍]] anywhere in your answer (only 👍 ❤️ 🎉 👀 🚀 🙏). The console shows it under their message. Use it rarely.";
    const string ResumeText = "The account was switched (the last one hit its usage limit). Continue where you stopped.";
    static readonly Dictionary<string, long> Windows = new();  // model -> its context window, from the last result

    [GeneratedRegex(@"\s*\[\[console:(end|archive)\]\]\s*")]
    private static partial Regex EndMark();

    // CON-286: Claude reacts to the owner's last message with [[console:react 👍]]; the page shows the chip, never the marker
    [GeneratedRegex(@"[ \t]*\[\[console:react[ \t]*([^\]\r\n]{0,16})\]\]")]
    private static partial Regex ReactMark();

    readonly Cfg cfg;
    public readonly string Cwd, Who;
    bool edited;  // CON-115: this turn used a tool able to change files
    public string? Project;  // CON-168: a renamed project renames it in the open chats
    public string Account;
    public string CodexAccount;  // CON-64: the Codex account of this chat
    public string? Sid;
    public string Engine, Model, Effort, Mode;
    public volatile bool Busy, Closed;
    public string? Fork;  // a session busy elsewhere: the first start copies it (--fork-session) into a new id
    public string? ThreadId;  // CON-125: this chat is a thread (a worker) of a main session
    bool orchestrator;        // CON-122: this Claude was told it is the orchestrator (threads on, not a thread)
    bool codexLead;           // CON-311: this chat's Codex was told it is the orchestrator
    bool threadTurn, asked;   // CON-123, CON-125: a thread's turn runs; its reply asked the owner
    bool deferredWake;  // CON-479: interrupting an unsolicited turn until the queue can give it a place
    bool selfTurn;            // CON-446: this turn of a thread Claude started by itself (a background task ended)
    TaskEnd.Ending ended;        // CON-478, CON-479: what the thread's last reply said about its end
    IReadOnlyList<string> background = [];  // CON-479: the live background tasks of this Claude
    readonly HashSet<string> creates = new();  // CON-478: this turn's tool calls that make a pull request
    string turnText = "";     // CON-446: the message this turn answers: a limit may swallow it
    string lastReply = "";
    string? realModel;        // CON-133: the model Claude says it runs (its init), e.g. for "default"
    public string? RealModel => realModel;
    readonly Dictionary<string, JsonObject> pending = new();
    volatile Process? proc, codex;
    long lastOutput;  // monotonic, only for worker turns
    volatile bool inactive;

    /// <summary>CON-334: callable under the queue lock. Never take the chat lock in that order.</summary>
    public bool WorkerAlive
    {
        get
        {
            var p = Engine == "codex" ? codex : proc;
            try { return !Closed && Busy && p is { HasExited: false }; }
            catch (InvalidOperationException) { return false; }  // disposed while closing
        }
    }

    /// <summary>CON-478: a turn of this dispatch runs now: it is the one to judge. Callable under the queue lock, like <see cref="WorkerAlive"/>.</summary>
    public bool OnTask(string dispatch) => Busy && (threadTurn || selfTurn) && lease == dispatch;

    [GeneratedRegex(@"\bpr\s+create\b|create_pull_request")]
    private static partial Regex MakesPr();

    /// <summary>CON-478: the task a tool's result belongs to when that tool made a pull request; else null.</summary>
    string? MadeFor(bool made) => made && (threadTurn || selfTurn) ? Threads.RunningTask(ThreadId) : null;

    void Progress()
    {
        if (ThreadId is not { } id) return;
        Interlocked.Exchange(ref lastOutput, Environment.TickCount64);
        if (!inactive) return;
        inactive = false;
        Threads.Changed(id);
    }

    public bool Inactive => inactive;

    /// <summary>CON-335: only an active turn can go quiet. A long command keeps its place.</summary>
    public static void CheckSilence(Cfg cfg)
    {
        ReopenHeld(cfg);
        List<Chat> workers;
        lock (Live) workers = Live.Where(c => c.ThreadId != null && c.Busy).ToList();
        foreach (var c in workers)
        {
            if (Threads.ShuttingDown) return;
            var id = c.ThreadId!;
            bool quiet;
            lock (c.Gate)
            {
                if (!c.threadTurn || !c.WorkerAlive || c.pending.Count > 0) continue;
                quiet = cfg.ThreadIdle > 0 && Environment.TickCount64 - Interlocked.Read(ref c.lastOutput) >= cfg.ThreadIdle * 1000L;
                if (quiet == c.inactive) continue;
                c.inactive = quiet;
            }
            Threads.Changed(id);
            if (quiet) Threads.ReportWait(cfg, id, "inactive", $"has had no output for at least {cfg.ThreadIdle} seconds. Check its progress.");
        }
    }
    string? settings;
    readonly List<string> stderr = new();
    readonly List<(string Engine, string User, string Reply)> turns = new();  // this visit, for the other engine
    readonly Dictionary<string, int> caughtUp = new() { ["claude"] = 0, ["codex"] = 0 };
    double thinking;
    readonly long[] ctx = [0, 200000];
    string? endAfter, nextAccount;
    string nextBy = "owner";  // CON-224: who asked for the switch that waits for the end of the turn
    JsonObject? nextSetup;  // CON-104: a setup picked while answering: the next message uses it
    string? memo, codexMemo;  // CON-33: the memory text the running Claude, and this chat's Codex thread, were given
    readonly List<(string Id, string Why)> notTaken = new();  // CON-113: ids not taken and why; CON-492: withdrawn ones ("")
    string notSent = "";   // CON-113: why the last message was refused
    string? pageName;      // CON-493: the name its page gave this new chat
    static readonly object Naming = new();
    readonly Dictionary<string, string> remembers = new();  // CON-34: rules an engine proposed, waiting for the owner
    bool limited;
    string? limitedUntil;  // CON-98: when the account's full limit resets (ISO), when known
    string? limitedModel;  // CON-348: "<engine>/<model>" that hit it: only that model waits for the reset
    double lastTurn;       // CON-100: when this visit's last turn ended (0: none yet, so the cache is not known warm)
    bool compacted;        // CON-100: compacted (or tried) since the last turn: not again until a new one
    string? compactWhy;    // CON-100: why the console compacts now (limit, idle, switch, carry); null: the owner or Claude
    string? parent;        // CON-101: the session this new one carries on, until it has its own id
    bool carrying;         // CON-101: the carried text's turn: compact after it when still big
    bool noticed;          // CON-138: this turn ended on a limit or error notice, already shown
    double clearAt;        // CON-272: when Summarize and clear started (0: not clearing)
    bool clearDone;        // CON-272, CON-315: Claude's boundary came or the Codex summary was saved
    readonly string newKey = "new:" + Guid.NewGuid().ToString("N");
    // CON-277: the owner's messages sent while the account is at its limit: held here, sent when it resets (or the chat moves
    // to another account); until then the owner may delete one, and Claude never gets it
    // CON-615, CON-273: also while Codex answers or either engine summarizes the chat.
    readonly List<Waits> held = new();
    string? heldAs;  // CON-616: the session id the store keeps them under

    /// <summary>A message that waits. Stored: the store copy of each link ("" for none), as a photo's own link ends with the console.
    /// Kept: it survives a restart (CON-616). Why: "answer", "summary" or "limit" (CON-617).</summary>
    sealed record Waits(string Id, string Text, List<string> Links, List<string> Stored, bool Kept, string Why);
    bool routingHeld;
    Timer? release;

    Chat(Cfg cfg, string cwd, string account, string codexAccount, string? sid, string who, string engine, string model, string effort, string mode, string? project)
    {
        (this.cfg, Cwd, Account, CodexAccount, Sid, Who, Project) = (cfg, cwd, account, codexAccount, sid, who, project);
        (Engine, Model, Effort) = (engine, model, effort);
        Mode = Modes.Contains(mode) ? mode : "default";
        if (model.Contains("[1m]")) ctx[1] = 1000000;
        lock (Windows) if (Windows.TryGetValue(model, out var w)) ctx[1] = w;
        lock (Live) Live.Add(this);
    }

    /// <summary>CON-134: does any open chat answer or wait for the owner (a new one without its id yet too)?</summary>
    public static bool AnyWorking()
    {
        if (Gateway.CountRunning(true) != 0) return true;  // including the interval before Chat.Open
        List<Chat> l;
        lock (Live) l = Live.ToList();
        return l.Any(c => !c.Closed && (c.Busy || c.HasPending));
    }

    public bool HasPending { get { lock (Gate) return pending.Count > 0; } }
    bool HasHeld { get { lock (Gate) return held.Count > 0; } }

    /// <summary>CON-615: Codex takes one message per turn, so the owner's others wait here.</summary>
    bool TakesOne => Engine == "codex" && !GatewayTurn;

    JsonObject SetupJson() => new() { ["engine"] = Engine, ["model"] = Model, ["effort"] = Effort, ["mode"] = Mode, ["project"] = Project };

    /// <summary>CON-98: the account hit its limit on this chat's last answer, and its reset time has not come yet. CON-348: only
    /// on the model that hit it (the one the next message uses); CON-351: never on a free model.</summary>
    public bool IsLimited => LimitHere && !(DateTimeOffset.TryParse(limitedUntil, out var at) && at <= DateTimeOffset.Now)
        && !Accounts.IsFree(Chosen);  // the last loaded setting: never a store read under this chat's lock

    /// <summary>CON-348: a limit was kept for the model the next message uses (its reset time not looked at).</summary>
    bool LimitHere => limited && limitedModel == (nextSetup?.Str("engine") is { Length: > 0 } e ? e : Engine) + "/" + Chosen;

    /// <summary>CON-98, CON-348: the account hit its limit on the model that runs now.</summary>
    void Limit(string? until) => (limited, limitedUntil, limitedModel) = (true, until, Engine + "/" + Model);
    public string? LimitedUntil => IsLimited ? limitedUntil : null;

    // A project request uses the normal engine and tool paths. Only api (the empty-folder chat) is text only.
    bool GatewayTurn => api || request != null;
    bool projectProcess;  // still true during cancellation, after the request has been detached

    public JsonObject State(bool? busy = null)
    {
        var o = new JsonObject { ["t"] = "state", ["account"] = Account, ["codex_account"] = CodexAccount, ["cwd"] = Cwd, ["sid"] = Sid, ["busy"] = busy ?? Busy, ["next_account"] = nextAccount,
            ["limited"] = IsLimited, ["limited_until"] = IsLimited ? limitedUntil : null, ["real_model"] = realModel,
            ["api"] = GatewayTurn, ["api_name"] = GatewayTurn ? apiName : null, ["api_open"] = request != null,  // CON-515
            ["api_status"] = GatewayTurn ? Gateway.SessionStatus(Sid, Cwd, request?.Id) : null,
            ["clearing"] = clearAt > 0, ["queued"] = new JsonArray(held.Where(m => m.Why == "summary").Select(q => (JsonNode?)JsonValue.Create(q.Text)).ToArray()) };  // CON-272, CON-273
        foreach (var (k, v) in SetupJson()) o[k] = v?.DeepClone();
        foreach (var (k, v) in nextSetup ?? []) o[k] = v?.DeepClone();  // CON-104: the setup the next message uses
        return o;
    }

    public override void Join(Sse s)
    {
        base.Join(s);
        lock (Gate) s.Send(State());
        s.Send(PrWatch.Event(Sid));  // CON-93
    }

    // ---- CON-94: the PR watch tells the session ----------------------------------------------------------------------
    readonly List<string> tells = new();
    bool queueDue;  // CON-334: append the current queue once, when the parent actually receives the reports

    /// <summary>The session's open chat gets the new list of its pull requests.</summary>
    public static void Notice(string sid, JsonObject ev)
    {
        Chat? c;
        lock (All) All.TryGetValue(sid, out c);
        c?.Emit(ev);
    }

    /// <summary>Tell a session something from the console: now when idle, after its turn when busy; a session with no
    /// open chat is opened on its own account. False when it cannot be told now (busy elsewhere on the PC).</summary>
    public static bool Tell(Cfg cfg, string sid, string text, string? model = null, bool withQueue = false)
    {
        sid = Sessions.Latest(sid);  // CON-137: never an old copy of a carried session
        Chat? c;
        lock (All) All.TryGetValue(sid, out c);
        if (c == null || c.Closed)
        {
            var setup = model != null ? new JsonObject { ["model"] = model } : new JsonObject();  // CON-122: a thread reopens on its model
            (c, var why) = Open(cfg, sid, AccountGate.ForNew(cfg, "claude"), AccountGate.ForNew(cfg, "codex"), null, "console", setup, false, null);
            if (c == null)
            {
                Audit.Write("console_not_told", ("sid", sid), ("why", why));
                return false;
            }
        }
        Audit.Write("console_told", ("sid", sid), ("text", text.Length > 200 ? text[..200] : text));
        return c.Post(text, withQueue);
    }

    /// <summary>A console message to this chat: now when idle, after its turn when busy. False when it is closed.</summary>
    public bool Post(string text, bool withQueue = false)
    {
        lock (Gate)
        {
            if (Closed) return false;
            MoveIfNear();  // CON-420
            if (Busy || (withQueue && IsLimited)) { tells.Add(text); queueDue |= withQueue; }
            else Send(text + (withQueue && Sid != null ? Threads.QueueText(cfg, Sid) : ""), [], "console");
            return true;
        }
    }

    /// <summary>CON-123: a thread's turn ended: its state, and its main session is told (off this chat's lock).</summary>
    void ThreadTurnEnded(bool error, string? reason = null, string? codexAccount = null, long tokens = 0)
    {
        if (ThreadId is not { } id || !threadTurn || Closed || Threads.ShuttingDown) return;
        threadTurn = false;
        var (reply, q, c, until) = (ReplyWithFiles(), asked, cfg, IsLimited ? limitedUntil ?? "" : null);  // CON-139
        var worker = (Engine, codexAccount ?? Account);
        var (dispatch, seen, given) = (lease, marks, string.Join("\n", handed));
        var message = turnText.StartsWith(Threads.Tag, StringComparison.Ordinal) ? "" : turnText;  // CON-446: a task is sent again anyway
        var rejected = refused.Count == 0 ? "" : "its file: " + string.Join(", ", refused.Select(r => $"{r.Key} ({r.Value})"));  // CON-430
        var (end, live, signIn, net) = (ended, background, signInRefused, offline);
        ThreadPool.QueueUserWorkItem(_ => Threads.TurnEnded(c, id, reply, q, error, dispatch, until, reason, worker, tokens, seen, given, rejected, message, end, live, signIn, net));
    }

    /// <summary>CON-227: a turn of the project's main session ended: a usage limit pauses it (kept in the store for the resume
    /// scheduler), anything else clears the pause (off this chat's lock).</summary>
    void MainTurnEnded()
    {
        if (ThreadId != null || Project is not { } project || Sid is not { } sid) return;
        var (limit, until, account) = (IsLimited && orchestrator, limitedUntil, Engine == "codex" ? "codex:" + CodexAccount : Account);  // CON-350: a Codex quota is read on its Codex account
        if (Offline(sid)) return;
        ThreadPool.QueueUserWorkItem(_ =>
        {
            if (!limit) { Resume.Clear(sid); return; }
            Resume.Pause(sid, project, account, until);
            MoveOnLimit();  // CON-420: another account may have room now; else it waits
        });
    }

    /// <summary>CON-623: the network cut this turn of the project's main session: kept for the resume loop. In order, under
    /// this chat's lock: a later turn that ends well clears it.</summary>
    bool Offline(string? sid)
    {
        if (!offline || ownerStop || ThreadId != null || sid == null || Project is not { } project || ConsoleNetwork.Address == null || !Threads.MayLead(cfg, project, sid)
            || Cfg.Load().Projects().FirstOrDefault(p => p.Name == project) is not { AutoResume: true }) return false;
        return Resume.Cut(cfg, sid, project, Engine);
    }

    /// <summary>CON-145: stop the turn that runs now (the owner's Stop, or the main session's stop of a thread). The
    /// conversation stays; a new message goes on with it.</summary>
    public void Interrupt(string by)
    {
        lock (Gate)
        {
            if (Closed || !Busy) return;
            threadTurn = selfTurn = false;  // the queue control has already ended this task and told the parent
            InterruptNow(by);
        }
    }

    void InterruptNow(string by)
    {
        if (codex != null)
        {
            try { codex.Kill(true); } catch (InvalidOperationException) { }
            Audit.Write("interrupt", ("sid", Sid), ("engine", "codex"), ("by", by));
            return;
        }
        Write(new JsonObject { ["type"] = "control_request", ["request_id"] = $"int-{DateTime.UtcNow.Ticks}", ["request"] = new JsonObject { ["subtype"] = "interrupt" } });
        Audit.Write("interrupt", ("sid", Sid), ("by", by));
    }

    /// <summary>A turn ended: what the console waited to say goes now, as one message.</summary>
    void FlushTells()
    {
        if (Busy || Closed) return;
        ReleaseHeld();  // CON-277
        if (tells.Count == 0 || Busy || Closed) return;
        if (queueDue && IsLimited) return;  // the next successful parent turn flushes the reports
        var text = string.Join("\n\n", tells) + (queueDue && Sid != null ? Threads.QueueText(cfg, Sid) : "");
        queueDue = false;
        tells.Clear();
        Send(text, [], "console");
    }

    // ---- process -------------------------------------------------------------------------------------------------
    List<string> Argv(string claude)
    {
        var context = EndPrompt + (orchestrator ? "\n\n" + Threads.Rule : "") + "\n\n" + memo;
        var a = new List<string> { claude, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
            "--include-partial-messages", "--permission-prompt-tool", "stdio", "--settings", settings! };
        if (request is { System.Length: > 0 } r)
        {
            run = new TextOnly.Run(context + "\n\n" + r.System);
            a.AddRange(["--append-system-prompt-file", run.SystemFile]);
        }
        else a.AddRange(["--append-system-prompt", context]);
        // CON-90: a local model gets a small prompt; the full one (tools, MCP, skills, CLAUDE.md: 30k+ tokens) froze a CPU for hours
        if (Model.StartsWith(Accounts.Local)) a.AddRange(["--bare", "--model", Model[Accounts.Local.Length..]]);
        else if (Model is { Length: > 0 } and not "default") a.AddRange(["--model", Model]);  // CON-418: only what the chat shows
        if (Accounts.ClaudeEfforts.Contains(Effort)) a.AddRange(["--effort", Effort]);
        if (Mode != "default" || request != null) a.AddRange(["--permission-mode", Mode]);
        if (Sid != null) a.AddRange(["--resume", Sid]);
        else if (Fork != null) a.AddRange(["--resume", Fork, "--fork-session"]);
        return a;
    }

    string? networkAtStart;
    string signIn = "";  // CON-558: the stamp of the sign-in this process, or this Codex turn, started with
    bool signInRefused;  // the engine refused it in this turn
    bool offline;  // CON-620: the last thing this turn said is that its connection was lost

    /// <summary>CON-558: the engine says that it does not take this account's sign-in.</summary>
    void SignInRefused(string engine, string account)
    {
        if (Model.StartsWith(Accounts.Local, StringComparison.Ordinal)) return;
        signInRefused = true;
        AccountGate.Refuse(engine, account, signIn);
    }

    /// <summary>CON-558: Claude's own message about a refused sign-in: by its code, or by its words from a version that gives none.</summary>
    static bool IsSignIn(JsonObject notice, string said) => notice.Str("error") is var code && (code == "authentication_failed" || code.Length == 0 && TextOnly.CodeOf(said) == "not_signed_in");

    void Start()
    {
        networkAtStart = ConsoleNetwork.Address;
        signIn = AccountGate.Stamp("claude", Account);
        lock (stderr) stderr.Clear();  // CON-87: a new process shows only its own errors
        // CON-198: say which part is missing, the folder or the program, never the system's bare "No such file"
        if (!Directory.Exists(Cwd)) throw new IOException($"the folder {Cwd} does not exist");
        var claude = cfg.Claude;
        if (Proc.Which(claude) == null)
            throw new IOException($"the claude program was not found (not on PATH, not in ~/.local/bin or the other usual install folders); install Claude Code (claude.ai/install.sh) or put it on the console's PATH");
        if (api) ApiPrepare();  // CON-511: no memory, no rule of the console
        else
        {
            settings = Accounts.RunSettings(cfg, Cwd, Account, Model, Project);
            memo = Memory.Prompt(Project);
            orchestrator = request == null && ThreadId == null && Threads.MayLead(cfg, Project, Sid ?? parent);  // CON-122, CON-152: one per project
        }
        var argv = Proc.Resolve(api ? ApiArgv(claude) : Argv(claude));  // CON-84
        var psi = new ProcessStartInfo(argv[0])
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true,
            WorkingDirectory = Cwd, StandardOutputEncoding = System.Text.Encoding.UTF8, StandardErrorEncoding = System.Text.Encoding.UTF8,
            StandardInputEncoding = new System.Text.UTF8Encoding(false),
        };
        foreach (var x in argv.Skip(1)) psi.ArgumentList.Add(x);
        Accounts.ChildEnv(psi.Environment, Account, cfg, Model);
        Accounts.FirstOnPath(psi.Environment, claude);  // CON-198
        if (api) TextOnly.ClaudeEnv(psi.Environment, Cwd);
        Process p;
        try { p = Process.Start(psi)!; }
        catch { Accounts.Delete(settings); settings = null; DropRun(); throw; }
        projectProcess = !api && request != null;
        proc = p;
        var forProject = projectProcess;
        new Thread(() => ReadOut(p, forProject)) { IsBackground = true, Name = "chat-out" }.Start();
        new Thread(() => ReadErr(p)) { IsBackground = true, Name = "chat-err" }.Start();
        Write(new JsonObject { ["type"] = "control_request", ["request_id"] = $"init-{DateTime.UtcNow.Ticks}", ["request"] = new JsonObject { ["subtype"] = "initialize" } });
        Emit(State(projectProcess && Busy));
        if (ctx[0] == 0 && (Sid ?? Fork) != null) ctx[0] = Sessions.ContextUsed(Sid ?? Fork);  // a resumed session: how full it is already
        if (ctx[0] > 0) Emit(new JsonObject { ["t"] = "ctx", ["used"] = ctx[0], ["max"] = ctx[1] });
    }

    bool Running => proc is { } p && !p.HasExited;

    void Stop()
    {
        var p = proc;
        proc = null;
        background = [];
        if (p != null)
        {
            if (!projectProcess) try { p.StandardInput.Close(); } catch (IOException) { }
            try
            {
                if (!p.HasExited)
                {
                    // Kill descendants before closing stdin can make their parent exit.
                    p.Kill(true);
                    p.WaitForExit(5000);
                }
            }
            catch (InvalidOperationException) { }
            p.Dispose();
            if (projectProcess)
            {
                projectProcess = false;
                Mode = cfg.MainMode;
                foreach (var id in pending.Keys.ToList()) CancelPending(id);
            }
        }
        Accounts.Delete(settings);
        settings = null;
        if (p != null) DropRun();
    }

    bool Write(JsonObject o)
    {
        lock (Gate)
        {
            if (!Running) return false;
            try
            {
                proc!.StandardInput.WriteLine(J.Dump(o));
                proc.StandardInput.Flush();
                return true;
            }
            catch (IOException e)
            {
                Health.Error($"write: {e.Message}");
                return false;
            }
        }
    }

    void ReadErr(Process p)
    {
        try
        {
            string? line;
            while ((line = p.StandardError.ReadLine()) != null)
                lock (stderr)
                {
                    stderr.Add(line);
                    if (stderr.Count > 30) stderr.RemoveAt(0);
                }
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { }
    }

    void ReadOut(Process p, bool forProject)
    {
        var untouched = api || forProject;
        try
        {
            string? line;
            while ((line = p.StandardOutput.ReadLine()) != null)
            {
                if (J.Obj(line) is not { } o) { untouched = false; Health.Error("not JSON from claude" + (GatewayTurn ? "" : ": " + (line.Length > 120 ? line[..120] : line))); continue; }
                try
                {
                    untouched = untouched && BeforeWork(o);
                    lock (Gate) if (!(api || forProject) || p == proc) OnMessage(o, untouched);  // CON-507
                }
                catch (Exception e) { untouched = false; Health.Error(GatewayTurn ? $"gateway chat: {e.GetType().Name}" : $"{o.Str("type")}: {e.GetType().Name}: {e.Message}"); }  // a changed format must never kill the reader
            }
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { }
        int code;
        try { p.WaitForExit(); code = p.ExitCode; }
        catch (InvalidOperationException) { code = -1; }
        lock (Gate)
        {
            if (p != proc || Closed) return;  // CON-87: a process stopped on purpose (a switch) says nothing
            (Busy, compactWhy) = (false, null);
            string err;
            lock (stderr) err = string.Join("\n", stderr.TakeLast(8));
            Emit(new JsonObject { ["t"] = "exit", ["code"] = code, ["stderr"] = err });
            if (GatewayTurn) { Stop(); ApiDied(TextOnly.CodeOf(err)); return; }
            if (clearAt > 0) ClearEnded();  // CON-272: failed; the waiting messages still go (CON-273)
            threadTurn |= selfTurn && Threads.Judged(ThreadId!, lease);  // CON-479
            selfTurn = false;
            ThreadTurnEnded(true, $"Claude exited during the turn (code {code})");
            MainTurnOver(true);
        }
    }

    // ---- stream-json -> page events ---------------------------------------------------------------------------------
    void Notice(string text, bool limit)
    {
        if (text.Length == 0) return;
        var at = Sessions.Now;
        Emit(new JsonObject
        {
            ["t"] = "notice", ["kind"] = limit ? "limit" : "error", ["text"] = text, ["at"] = at,
            ["reset"] = limit ? Sessions.NoticeReset(text, at, limitedUntil) : null,
        });
    }

    void OnMessage(JsonObject o, bool untouched)
    {
        var t = o.Str("type");
        Progress();
        Health.Seen(t);
        if (t is "stream_event" or "assistant" && !Busy)  // a message sent just as a turn ended: its own turn
        {
            Busy = true;
            if (ThreadId != null && !threadTurn)  // CON-446, CON-479: its background task ended: a turn of its task, if one waits
            {
                (selfTurn, asked, lastReply, marks, turnText, ended) = (true, false, "", "", "", default);
                ClearFileResults();
                if (Threads.WokeUp(cfg, ThreadId) is not { } dispatch)
                {
                    deferredWake = true;
                    Interrupt("thread queue");
                    return;
                }
                lease = dispatch;
            }
            else if (ThreadId == null) MainTurnStarted(false);
            Emit(State(true));
        }
        switch (t)
        {
            case "system" when o.Str("subtype") == "init":
                if (o.Str("session_id") is { Length: > 0 } sid && Sid == null) Adopt(sid);
                if (o.Str("model") is { Length: > 0 } rm && rm != realModel) { realModel = rm; ModelNames.Learn(Model, rm); Emit(State()); }  // CON-133, CON-443
                if (!api && request != null && o.Str("permissionMode") is { Length: > 0 } mode && mode != Mode)
                {
                    ApiEnded("mode_unsupported");
                    ApiKill();
                    return;
                }
                if (api && TextOnly.InitWhy(o) is { Length: > 0 } tools)  // CON-519: at each real run too
                {
                    TextOnly.Fail("claude", tools);
                    ApiEnded("text_only_unavailable");
                    ApiKill();
                    return;
                }
                if (request != null && realModel != null) Gateway.Runs(request.Id, realModel);
                Emit(new JsonObject { ["t"] = "init", ["sid"] = Sid, ["model"] = o["model"]?.DeepClone(), ["cwd"] = o["cwd"]?.DeepClone(), ["mode"] = o["permissionMode"]?.DeepClone() });
                break;
            case "system" when o.Str("subtype") == "background_tasks_changed":  // CON-479: the whole list each time
                background = o.A("tasks").OfType<JsonObject>().Where(x => !x.Bool("ambient")).Select(x => x.Str("description")).ToList();
                break;
            case "system" when o.Str("subtype") == "status":  // CON-99: Claude works on a compact, or it failed
                if (o.Str("status") == "compacting") Emit(new JsonObject { ["t"] = "compact", ["state"] = "start", ["why"] = compactWhy });
                else if (o.Str("compact_result") is { Length: > 0 } cr && cr != "success") Emit(new JsonObject { ["t"] = "compact", ["state"] = "failed", ["why"] = compactWhy });
                break;
            case "system" when o.Str("subtype") == "compact_boundary":  // CON-99: the tokens before and after
            {
                var m = o.O("compact_metadata");
                var post = m.Long("post_tokens");
                compacted = true;
                if (clearAt > 0 && Sid != null)  // CON-272: the clear's compact is done: the chat starts again from here
                {
                    clearDone = true;
                    Sessions.SetCleared(Sid, clearAt);
                }
                if (post > 0)
                {
                    ctx[0] = post;
                    Emit(new JsonObject { ["t"] = "ctx", ["used"] = post, ["max"] = ctx[1] });
                }
                Audit.Write("compacted", ("sid", Sid), ("account", Account), ("trigger", m.Str("trigger")), ("why", compactWhy), ("pre", m.Long("pre_tokens")), ("post", post));
                Emit(new JsonObject { ["t"] = "compact", ["state"] = "done", ["trigger"] = m.Str("trigger"), ["why"] = compactWhy, ["pre"] = m.Long("pre_tokens"), ["post"] = post });
                break;
            }
            case "stream_event":
            {
                if (o.Str("parent_tool_use_id").Length > 0) return;
                var ev = o.O("event");
                var d = ev.O("delta");
                if (ev.Str("type") != "content_block_delta") return;
                if (d.Str("type") == "text_delta" && (GatewayTurn ? d.Str("text") : VisibleDelta(d.Str("text"))) is { Length: > 0 } delta)
                    Emit(new JsonObject { ["t"] = "delta", ["i"] = ev["index"]?.DeepClone(), ["text"] = delta });
                else if (d.Str("type") == "thinking_delta" && Sessions.Now - thinking > 1)  // a sign of life while it thinks, once a second
                {
                    thinking = Sessions.Now;
                    Emit(new JsonObject { ["t"] = "activity", ["what"] = "thinking" });
                }
                break;
            }
            case "assistant" when api || request != null && Sessions.IsNotice(o):
                ApiAssistant(o);
                break;
            case "user" when api && o.O("message").A("content").Any(b => b.Str("type") == "tool_result"):
                ApiTool("tool_result");
                break;
            case "assistant" when Sessions.IsNotice(o):  // CON-138: a limit or error notice: shown, never content
            {
                if (o.Str("parent_tool_use_id").Length > 0) return;
                var said = Sessions.TextOf(o.O("message")["content"]).Trim();
                var limit = o.Str("error") == "rate_limit" || Sessions.LimitText().IsMatch(said);
                if (limit) Limit(limitedUntil ?? Usage.FullResetOf(Account));
                else if (IsSignIn(o, said)) SignInRefused("claude", Account);
                offline = !limit && !signInRefused && !Model.StartsWith(Accounts.Local, StringComparison.Ordinal) && TextOnly.Cut(said);
                noticed = true;
                Audit.Write("notice", ("sid", Sid), ("account", Account), ("kind", limit ? "limit" : "error"), ("text", said.Length > 200 ? said[..200] : said));
                Notice(said, limit);
                break;
            }
            case "assistant":
            {
                if (o.Str("parent_tool_use_id").Length > 0) return;
                (pendingDelta, privateDelta, offline) = ("", false, false);
                var msg = o.O("message");
                if (msg["usage"] is JsonObject u && Sessions.UsageTokens(u) is var n && n > 0 && n != ctx[0])  // the prompt of the last call
                {
                    ctx[0] = n;
                    Emit(new JsonObject { ["t"] = "ctx", ["used"] = n, ["max"] = ctx[1] });
                }
                foreach (var b in msg.A("content").OfType<JsonObject>())
                {
                    if (b.Str("type") == "text" && b.Str("text").Length > 0)
                    {
                        var text = b.Str("text");
                        if (request != null)
                        {
                            ApiText(text, msg.Str("id"));  // keep whitespace and ignore console markers in client results
                            continue;
                        }
                        foreach (Match m in EndMark().Matches(text))
                            endAfter = endAfter == "archive" || m.Groups[1].Value == "archive" ? "archive" : "end";
                        text = EndMark().Replace(text, "\n").Trim();
                        string? react = null;  // CON-286: the last valid one wins; the marker never shows
                        foreach (Match m in ReactMark().Matches(text)) react = Reactions.Of(m.Groups[1].Value) ?? react;
                        text = ReactMark().Replace(text, "").Trim();
                        (text, var proposed) = Memory.Take(text);
                        (text, var attached) = TakeAttachments(text);  // CON-382
                        Threads.Orders orders = new([], []);
                        if (orchestrator && Threads.MayLead(cfg, Project, Sid ?? parent))  // CON-122, CON-145, CON-152
                        {
                            (text, orders) = Threads.Take(text);
                            orders = Threads.Route(Sid, orders);  // CON-324: the cards show where each task really goes
                            if (orders.Any && Project != null && Sid != null && Threads.MainOf(cfg, Project) == null) Threads.SetMain(Project, Sid, "first hand");
                        }
                        else if (ThreadId != null)  // CON-125
                        {
                            (text, var q) = Threads.TakeAsk(text);
                            asked |= q;
                            (text, var end) = TaskEnd.Take(text);
                            if (!attachmentReceipt || end.Said) ended = end;  // CON-478: the last reply counts
                        }
                        text = Files.HideWorkingPaths(TakeRunWords(text));
                        if (text.Length > 0 && !attachmentReceipt) lastReply = text;
                        else if (text.Length > 0 && refusalTold) retryReply = text;  // CON-430
                        if (ThreadId != null) marks += Threads.Marks(text);  // CON-409: every marker of the turn, not only the last reply's
                        PrWatch.Scan(cfg, Sid, text);  // CON-92
                        if (text.Length > 0 || orders.Hands.Count > 0 || react != null || attached != null)
                            Emit(new JsonObject { ["t"] = "assistant", ["text"] = text, ["react"] = react, ["files"] = attached,
                                ["threads"] = orders.Hands.Count > 0 ? new JsonArray(orders.Hands.Select(h => (JsonNode?)h.Title).ToArray()) : null });  // CON-143: the cards under it
                        foreach (var rule in proposed) Propose(rule, "claude");  // the card after the reply
                        if (orders.Any) HandOver(orders);
                        if (turns.Count > 0 && turns[^1].Engine == "claude") turns[^1] = turns[^1] with { Reply = text };
                    }
                    else if (b.Str("type") == "tool_use")
                    {
                        if (request != null) apiReply = "";  // a message before a tool is not a final answer
                        var summary = Sessions.ShortInput(b["input"]);
                        Emit(new JsonObject { ["t"] = "tool", ["id"] = b.Str("id"), ["name"] = b.Str("name"), ["summary"] = summary, ["input"] = Audit.Scrub(b["input"] ?? new JsonObject()) });
                        Audit.Write("tool_call", ("sid", Sid), ("account", Account), ("tool", b.Str("name")), ("input", GatewayTurn ? null : summary));
                        if (b.Str("name") is "Edit" or "Write" or "MultiEdit" or "NotebookEdit" or "Bash") edited = true;  // CON-115
                        if (ThreadId != null && (MakesPr().IsMatch(b.Str("name")) || MakesPr().IsMatch(b["input"].Str("command")))) creates.Add(b.Str("id"));  // CON-478
                        if (ThreadId != null && b.Str("name") == "TodoWrite") Threads.Steps(ThreadId, b["input"].A("todos"), false);  // CON-161
                    }
                }
                break;
            }
            case "user":
                foreach (var b in o.O("message").A("content").OfType<JsonObject>().Where(b => b.Str("type") == "tool_result"))
                {
                    var c = b["content"];
                    var text = c is JsonValue ? c.Text() : Sessions.TextOf(c);
                    if (request == null) PrWatch.Scan(cfg, Sid, text, MadeFor(creates.Remove(b.Str("tool_use_id"))));  // CON-92: gh pr create prints the link
                    Emit(new JsonObject { ["t"] = "result", ["id"] = b.Str("tool_use_id"), ["error"] = b.Bool("is_error"), ["text"] = text.Length > 3000 ? text[..3000] : text });
                }
                break;
            case "control_request":
                OnControl(o);
                break;
            case "control_cancel_request":
                CancelPending(o.Str("request_id"));
                break;
            case "result":
                OnResult(o, untouched);
                break;
            case "rate_limit_event":
            {
                var info = o.O("rate_limit_info");
                Usage.Note(Account, info);  // the header's limits follow every answer, not only the 1-minute reads
                lock (Warned)  // CON-100: the account's first warning: its warm chats are compacted
                    if (info.Str("status") == "allowed_warning") Warned.TryAdd(Account, Sessions.Now);
                    else if (info.Str("status") == "allowed") Warned.Remove(Account);
                if (info.Str("status") == "rejected")  // CON-98: red dot and the reset time
                {
                    Limit(Usage.ResetAt(info) ?? limitedUntil);
                    Emit(State());
                }
                if (info.Str("status") is { Length: > 0 } st && st != "allowed")
                    Emit(new JsonObject { ["t"] = "rate", ["status"] = st, ["type"] = info["rateLimitType"]?.DeepClone(), ["used"] = info["utilization"]?.DeepClone(), ["resets"] = info["resetsAt"]?.DeepClone() });
                break;
            }
        }
    }

    void OnResult(JsonObject o, bool untouched)
    {
        Busy = false;
        if (deferredWake) { deferredWake = false; Resume.Poke(); }
        lastTurn = Sessions.Now;
        compactWhy = null;
        var w = o.O("modelUsage").Select(kv => kv.Value.Long("contextWindow")).DefaultIfEmpty(0).Max();
        if (w > 0) lock (Windows) Windows[Model] = w;
        if (w > 0 && w != ctx[1])
        {
            ctx[1] = w;
            Emit(new JsonObject { ["t"] = "ctx", ["used"] = ctx[0], ["max"] = w });
        }
        var isError = o.Bool("is_error") || offline;  // CON-620: an answer that was cut is not one
        untouched &= limited || apiCode == "usage_limit";  // a result string alone is not proof of refusal
        if (isError && Sessions.LimitText().IsMatch(o["result"]?.ToString() ?? ""))
        {
            Limit(limitedUntil ?? Usage.FullResetOf(Account));
            apiCode = "usage_limit";
            if (!noticed && o.Str("result") is { Length: > 0 } words)
            {
                Notice(words, true);
                noticed = true;
            }
            Emit(State(false));
            threadTurn |= selfTurn;  // CON-446: a limit in Claude's own turn pauses the thread like any other
        }
        threadTurn |= selfTurn && Threads.Judged(ThreadId!, lease);  // CON-479
        selfTurn = false;
        Health.Ok();
        if (signInRefused) Stop();  // CON-558: the next message starts it again, with the sign-in of then
        else if (!isError && !noticed && !Model.StartsWith(Accounts.Local, StringComparison.Ordinal)) AccountGate.Works("claude", Account, Sessions.Now);
        Emit(new JsonObject
        {
            ["t"] = "done", ["subtype"] = o["subtype"]?.DeepClone(), ["error"] = isError && !noticed,  // CON-138: the notice said it
            ["cost"] = o["total_cost_usd"]?.DeepClone(),
            ["ms"] = o["duration_ms"]?.DeepClone(), ["turns"] = o["num_turns"]?.DeepClone(), ["text"] = isError ? o["result"]?.DeepClone() : null,
            ["tokens"] = o["usage"] is JsonObject tu  // CON-130: the turn's tokens, like a turn line of the history
                ? tu.Long("input_tokens") + tu.Long("cache_read_input_tokens") + tu.Long("cache_creation_input_tokens") + tu.Long("output_tokens") : null,
        });
        noticed = false;
        if (GatewayTurn)  // CON-511, CON-541: no second turn in this chat
        {
            signInRefused = offline = false;
            if (!api)
            {
                if (edited) Plugins.AfterTurn(cfg, Cwd, Project);
                edited = false;
                Stop();  // the extra instructions and gateway permissions end here
            }
            ApiEnded(isError || o.Str("subtype") is not ("success" or "") ? apiCode.Length > 0 ? apiCode : TextOnly.CodeOf(o["result"]?.ToString() ?? "") : apiCode, untouched);
            if (nextAccount is { } to)
            {
                nextAccount = null;
                SwitchAccount(to, nextBy);
            }
            ReleaseHeld();
            return;
        }
        if (Sid != null) Sessions.WantTitle(cfg, Sid);  // CON-136: once, from the first message of its first id
        if (edited) Plugins.AfterTurn(cfg, Cwd, Project);  // CON-115: the code index catches up
        edited = false;
        if (!isError && FlushAttachmentResults()) return;  // CON-382: finish the attachment exchange before the task
        var usage = o.O("usage");
        ThreadTurnEnded(isError, "Claude ended the turn with an error", tokens: usage.Long("input_tokens") +
            usage.Long("cache_read_input_tokens") + usage.Long("cache_creation_input_tokens") + usage.Long("output_tokens"));
        signInRefused = false;
        MainTurnOver(isError);
        MainTurnEnded();
        offline = false;
        if (clearAt > 0) ClearEnded();
        if (endAfter != null) End(endAfter == "archive", "Claude");
        else if (nextAccount != null)
        {
            var name = nextAccount;
            nextAccount = null;
            SwitchAccount(name, nextBy);
        }
        else if (carrying)  // CON-101: the carried text is still big: compact it on the new account
        {
            carrying = false;
            Compact("carry");
        }
        FlushTells();  // CON-94
    }

    protected override IEnumerable<JsonObject> Waiting()
    {
        lock (Gate)
            return pending.Select(kv => kv.Value.Str("tool") == AskTool ? QuestionEvent(kv.Key, kv.Value["input"]) : new JsonObject
            {
                ["t"] = "permission", ["id"] = kv.Key, ["tool"] = kv.Value.Str("tool"), ["summary"] = Sessions.ShortInput(kv.Value["input"]),
                ["input"] = Audit.Scrub(kv.Value["input"]),
            }).Concat(remembers.Select(kv => RememberEvent(kv.Key, kv.Value))).Concat(held.Select(HeldEvent)).ToList();
    }

    // ---- CON-34: a rule an engine proposes waits for the owner; only their answer saves it -------------------------------
    JsonObject RememberEvent(string id, string text) => new() { ["t"] = "remember", ["id"] = id, ["text"] = text, ["project"] = Project };

    void Propose(string text, string engine)
    {
        lock (Gate)
        {
            var id = "m" + Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4));
            remembers[id] = text;
            Audit.Write("memory_proposed", ("sid", Sid), ("engine", engine), ("text", text));
            Emit(RememberEvent(id, text));
        }
    }

    /// <summary>CON-164: every rule an engine proposed in an open chat and the owner has not answered yet, for ⚙︎ Memory's
    /// "Waiting for your approval": its id, text, the chat's project and session, and whether a thread proposed it.</summary>
    public static JsonArray Proposals()
    {
        List<Chat> l;
        lock (Live) l = Live.ToList();
        var a = new JsonArray();
        foreach (var c in l.Where(c => !c.Closed))
            lock (c.Gate)
                foreach (var kv in c.remembers)
                    a.Add((JsonNode)new JsonObject
                    {
                        ["id"] = kv.Key, ["text"] = kv.Value, ["project"] = c.Project ?? "", ["sid"] = c.Sid,
                        ["thread"] = c.ThreadId != null ? Threads.TitleOf(c.Sid) ?? "" : null,
                    });
        return a;
    }

    /// <summary>CON-164: the owner's answer from ⚙︎ Memory: save for all projects ("all"), for a project ("project" and its
    /// name, any project of the console) or not (""). False when no open chat holds the proposal (it was answered or closed).</summary>
    public static bool AnswerProposal(string id, string scope, string? project)
    {
        List<Chat> l;
        lock (Live) l = Live.ToList();
        foreach (var c in l.Where(c => !c.Closed))
        {
            bool has;
            lock (c.Gate) has = c.remembers.ContainsKey(id);
            if (!has) continue;
            c.Remember(id, scope, project, "page");
            return true;
        }
        return false;
    }

    void Remember(string id, string scope, string? project = null, string via = "chat")
    {
        string? text;
        lock (Gate) if (!remembers.Remove(id, out text)) return;
        var saved = false;
        if (scope is "project" or "all")
        {
            var into = scope == "project" ? (string.IsNullOrEmpty(project) ? Project : project) : null;
            try
            {
                var rid = Memory.Add(Cfg.Load(), text, into);
                Audit.Write("memory_added", ("id", rid), ("project", into), ("text", text), ("via", via), ("sid", Sid));
                saved = true;
            }
            catch (ArgumentException e)
            {
                if (via == "page") { lock (Gate) remembers[id] = text; throw; }  // the page says why; the proposal still waits
                Emit(new JsonObject { ["t"] = "error", ["text"] = e.Message });
            }
        }
        else Audit.Write("memory_declined", ("sid", Sid), ("text", text), ("via", via));
        Emit(new JsonObject { ["t"] = "remember_done", ["id"] = id, ["saved"] = saved, ["scope"] = saved ? scope : null });
    }

    /// <summary>CON-136: `/rename <name>` typed in the chat: the only way a session's title changes; nothing goes to the AI.</summary>
    bool Rename(string name)
    {
        var why = Sessions.Rename(Sid, name);
        if (why.Length > 0) return NotSent(why);
        var title = Sessions.Find(cfg, Sid)?.Str("title") ?? name.Trim();
        Audit.Write("session_renamed", ("sid", Sid), ("title", title));
        Emit(new JsonObject { ["t"] = "title", ["title"] = title });
        return true;
    }

    /// <summary>A new session got its id: take its place in the registry and remember its project.</summary>
    void Adopt(string sid)
    {
        Sid = sid;
        Sends.Adopt(newKey, sid);
        BindPending();  // CON-384
        lock (All) All[sid] = this;
        Sessions.Adopt(sid, "chat");
        if (request != null && !api) Gateway.Adopt(request.Id, sid);
        if (GatewayTurn) MarkApi(sid);  // CON-515: before anything can list or open it
        Sessions.SetOrigin(sid);  // CON-110: made here, by Dalan
        Sessions.SetProject(sid, Project);
        Sessions.SetAccount(sid, Account);
        Sessions.SetEngine(sid, Engine);
        Sessions.SetModel(sid, Chosen, ChosenEffort);  // CON-133: it reopens on this model (a thread's one turn too); CON-141: or the pick waiting
        CodexAccounts.SetOf(sid, CodexAccount);
        if (parent != null)
        {
            Sessions.SetParent(sid, parent);  // CON-101: one thread with the session it carries on
            Threads.Reparent(parent, sid);    // CON-135: and its threads go with it
        }
        if (ThreadId != null) Threads.Adopt(ThreadId, sid, this);  // CON-122
        else if (request == null && parent == null && Project != null) Threads.SetMain(Project, sid, "opened");  // CON-152: a project chat the owner opens is its main session
        Audit.Write("session_created", ("sid", sid), ("cwd", Cwd), ("account", Account), ("who", Who), ("project", Project));
        var key = Fork == null ? newKey : null;  // a Codex thread started before the id moves to it
        if (key != null && Store.Doc.O("codex_threads").Str(key) is { Length: > 0 } th)
            Store.Update(d => { var c = (JsonObject)d["codex_threads"]!; c.Remove(key); c[sid] = th; });
        SaveHeld();  // CON-616: those sent before the chat had its id
    }

    void OnControl(JsonObject o)
    {
        var rid = o.Str("request_id");
        var req = o.O("request");
        if (req.Str("subtype") != "can_use_tool")
        {
            Write(new JsonObject { ["type"] = "control_response", ["response"] = new JsonObject { ["subtype"] = "error", ["request_id"] = rid, ["error"] = $"unsupported: {req.Str("subtype")}" } });
            return;
        }
        var tool = req.Str("tool_name");
        if (api)  // CON-510: never asked, never allowed
        {
            Write(Response(rid, new JsonObject { ["behavior"] = "deny", ["message"] = "This chat is text only: there are no tools." }));
            ApiTool(tool);
            return;
        }
        var input = req.O("input");
        var blocked = req.Str("blocked_path");
        var why = Policy.CheckTool(cfg, Cwd, input, blocked, Project);
        var summary = Sessions.ShortInput(input);
        if (why.Length > 0)
        {
            Audit.Write("tool_denied_policy", ("sid", Sid), ("tool", tool), ("input", GatewayTurn ? null : summary), ("why", GatewayTurn ? null : why));
            Answer(rid, false, $"Denied by the web console: {why}. Stay inside this project's folders.");
            Emit(new JsonObject { ["t"] = "policy_denied", ["tool"] = tool, ["summary"] = summary, ["why"] = why });
            return;
        }
        pending[rid] = new JsonObject { ["tool"] = tool, ["input"] = input.DeepClone() };
        if (tool == AskTool)  // CON-132: a question for the owner, not a permission
        {
            WaitChanged();
            Audit.Write("question_asked", ("sid", Sid), ("input", GatewayTurn ? null : summary));
            Emit(QuestionEvent(rid, input));
            return;
        }
        if (Mode == "bypassPermissions")  // CON-251: Full access never asks; the deny rules and the policy above still stop a tool
        {
            pending.Remove(rid);
            Audit.Write("permission_auto", ("sid", Sid), ("tool", tool), ("input", GatewayTurn ? null : summary));
            Write(Response(rid, new JsonObject { ["behavior"] = "allow", ["updatedInput"] = input.DeepClone() }));
            return;
        }
        WaitChanged();
        Audit.Write("permission_asked", ("sid", Sid), ("tool", tool), ("input", GatewayTurn ? null : summary));
        Emit(new JsonObject
        {
            ["t"] = "permission", ["id"] = rid, ["tool"] = tool, ["summary"] = summary, ["input"] = Audit.Scrub(input),
            ["description"] = req.Str("description"), ["path"] = blocked.Length > 0 ? blocked : null,
        });
    }

    // ---- CON-132: Claude's AskUserQuestion: the owner's answers go back as the tool's allowed input -------------------
    const string AskTool = "AskUserQuestion";
    const int AnswerMax = 2000;

    static JsonObject QuestionEvent(string rid, JsonNode? input) => new() { ["t"] = "question", ["id"] = rid, ["questions"] = input.A("questions").DeepClone() };

    bool IsQuestion(string rid) => pending.TryGetValue(rid, out var p) && p.Str("tool") == AskTool;

    /// <summary>The page's answers: only to questions Claude asked, never empty; any other answer is dropped.</summary>
    void AnswerQuestion(string rid, JsonObject? answers, bool cancel)
    {
        if (!IsQuestion(rid)) return;
        if (cancel)
        {
            pending.Remove(rid);
            Write(Response(rid, new JsonObject { ["behavior"] = "deny", ["message"] = "The owner closed the questions without answering. Do not assume an answer: go on only with what is certain, or ask again in plain text." }));
            QuestionDone(rid, null);
            return;
        }
        var input = (JsonObject)pending[rid]["input"]!;
        var asked = input.A("questions").OfType<JsonObject>().Select(q => q.Str("question")).ToList();
        var given = new JsonObject();
        foreach (var q in asked)
        {
            var a = answers?[q] is JsonValue v && v.TryGetValue<string>(out var text) ? text.Trim() : "";
            if (a.Length == 0 || a.Length > AnswerMax) return;  // every question needs its answer
            given[q] = a;
        }
        if (asked.Count == 0) return;
        pending.Remove(rid);
        var updated = (JsonObject)input.DeepClone();
        updated["answers"] = given;
        Write(Response(rid, new JsonObject { ["behavior"] = "allow", ["updatedInput"] = updated }));
        QuestionDone(rid, given);
    }

    static JsonObject Response(string rid, JsonObject resp) =>
        new() { ["type"] = "control_response", ["response"] = new JsonObject { ["subtype"] = "success", ["request_id"] = rid, ["response"] = resp } };

    void CancelPending(string id)
    {
        if (!pending.Remove(id, out var gone)) return;
        WaitChanged();
        Emit(gone.Str("tool") == AskTool
            ? new JsonObject { ["t"] = "question_done", ["id"] = id, ["cancelled"] = true }
            : new JsonObject { ["t"] = "permission_done", ["id"] = id, ["allow"] = false, ["by"] = "cancelled" });
    }

    void WaitChanged()
    {
        if (ThreadId is not { } id || Closed || !Busy) return;
        Progress();
        var state = pending.Count == 0 ? "working" : pending.Values.Any(p => p.Str("tool") == AskTool) ? "question" : "waiting";
        if (Threads.Note(id, state) && state != "working")
            ThreadPool.QueueUserWorkItem(_ => Threads.ReportWait(cfg, id, state,
                state == "waiting" ? "is waiting for the owner's permission." : "has a question for the owner in its chat."));
    }

    void QuestionDone(string rid, JsonObject? answers)
    {
        WaitChanged();
        Audit.Write(answers != null ? "question_answered" : "question_cancelled", ("sid", Sid));
        Emit(new JsonObject { ["t"] = "question_done", ["id"] = rid, ["answers"] = answers?.DeepClone(), ["cancelled"] = answers == null });
    }

    void Answer(string rid, bool allow, string message = "", string by = "owner")
    {
        if (IsQuestion(rid))  // CON-132: Allow alone is no answer; a deny (Cancel, End, a new message) is the owner's no
        {
            if (allow) return;
            if (by == "owner") { AnswerQuestion(rid, null, true); return; }
            pending.Remove(rid);
            Write(Response(rid, new JsonObject { ["behavior"] = "deny", ["message"] = message.Length > 0 ? message : "The owner did not answer." }));
            QuestionDone(rid, null);
            return;
        }
        var known = pending.Remove(rid, out var p);
        var resp = allow && known
            ? new JsonObject { ["behavior"] = "allow", ["updatedInput"] = p!["input"]?.DeepClone() }
            : new JsonObject { ["behavior"] = "deny", ["message"] = message.Length > 0 ? message : "The owner denied this in the web console." };
        Write(new JsonObject { ["type"] = "control_response", ["response"] = new JsonObject { ["subtype"] = "success", ["request_id"] = rid, ["response"] = resp } });
        if (!known) return;
        WaitChanged();  // CON-123
        Audit.Write("permission_" + (allow ? "allowed" : "denied"), ("sid", Sid), ("tool", p!.Str("tool")), ("input", GatewayTurn ? null : Sessions.ShortInput(p!["input"])), ("by", by));
        Emit(new JsonObject { ["t"] = "permission_done", ["id"] = rid, ["allow"] = allow, ["by"] = by });
    }

    void DenyAll(string message, string by)
    {
        foreach (var rid in pending.Keys.ToList()) Answer(rid, false, message, by);
    }

    // ---- from the page ---------------------------------------------------------------------------------------------
    public void OnClient(JsonObject msg)
    {
        lock (Gate)
        {
            if (!api && request != null && msg.Str("t") == "interrupt")
            {
                ApiStop();
                return;
            }
            if (GatewayTurn && ApiClient(msg)) return;
            switch (msg.Str("t"))
            {
                case "send":
                {
                    var id = msg.Str("id");
                    if (id.Length > 0 && Repeated(id)) break;
                    if (Closed) { Emit(Ack(id, false, why: "chat ended")); break; }
                    foreach (var old in msg.Strings("instead"))  // CON-492: the owner changed it before it arrived
                        if (!Has(old)) Refused(old, "");
                    var said = msg.Str("text").Trim();
                    var links = msg.A("images").Select(i => i?.ToString() ?? "").Where(i => i.Length > 0).ToList();
                    if (clearAt > 0 && said.Length + links.Count > 0)  // CON-273: it waits for the summary, then goes
                    {
                        notSent = "";
                        var queued = Hold(id, said, links);
                        if (!queued) Refused(id, notSent);
                        if (id.Length > 0) Emit(Ack(id, queued, queued: queued, why: notSent));
                        Emit(State());
                        break;
                    }
                    // CON-420: Codex takes one message per turn, so this one waits for the cut turn that goes on
                    var after = said.Length + links.Count > 0 && !said.StartsWith('/') && MoveIfNear() && Engine == "codex";
                    // CON-152: the project chat the owner writes in is the project's main session, without a question
                    if (ThreadId == null && Project != null && Sid is { } me && Threads.MainOf(cfg, Project) != me && !Threads.BySid().ContainsKey(me))
                        Threads.SetMain(Project, me, "opened");
                    notSent = "";
                    if (!Busy && TakesOne && HasHeld) ReleaseHeld();  // CON-615: the ones before it go first
                    var rename = said == "/rename" || said.StartsWith("/rename ", StringComparison.Ordinal);
                    var ok = rename ? Rename(said[7..]) : SuspendedWhy().Length == 0 && Hold(id, said, links, after) || Send(said, links, sendId: id);
                    // CON-112: only the owner's own message, once it is taken, brings an archived session back
                    if (ok && Sid is { } back && Sessions.Archived().Contains(back))
                    {
                        Sessions.SetArchived(back, false);
                        Audit.Write("session_unarchived", ("sid", back), ("by", "message"));
                    }
                    if (id.Length == 0) break;
                    if (!ok) Refused(id, notSent);
                    else if (rename) Sends.Take(id, cfg.SendsKept);
                    Emit(Ack(id, ok, why: ok ? "" : notSent));
                    break;
                }
                case "config":
                    var ran = (Engine, Chosen);
                    Configure(msg);
                    stay |= (Engine, Chosen) != ran;  // CON-420
                    if (ThreadId != null) Threads.Pin(ThreadId, new Threads.Pick("", ChosenModel, ChosenEffort), Engine);
                    if (!Busy && HasHeld && !IsLimited) ReleaseHeld();  // CON-349: a model that is not limited takes the held messages now
                    break;
                case "perm": Answer(msg.Str("id"), msg.Bool("allow")); break;
                case "answer": AnswerQuestion(msg.Str("id"), msg["answers"] as JsonObject, msg.Bool("cancel")); break;  // CON-132
                case "remember": Remember(msg.Str("id"), msg.Str("scope")); break;
                case "end": End(msg.Bool("archive")); break;  // ⏻ End session / 🗄 Archive in the chat bar
                case "interrupt":
                    if (ThreadId is { } tid && (threadTurn || selfTurn) && Busy)
                    {
                        threadTurn = false;  // the interrupt result must not turn this stop into a failure
                        Threads.StopTask(tid, lease, interrupted: true);
                    }
                    selfTurn = false;
                    ownerStop |= mainTurn;
                    InterruptNow("owner");
                    break;
                case "clear": Clear(); break;  // CON-272
                case "react": Reactions.Set(Sid, msg.Str("key"), msg.Str("emoji"), msg.Bool("on")); break;  // CON-285
                case "unqueue":  // CON-277: the owner deletes a held message: it is never sent
                {
                    var qid = msg.Str("id");
                    var gone = qid.Length > 0 && held.RemoveAll(m => m.Id == qid) > 0;
                    if (gone) { Refused(qid, ""); SaveHeld(); }  // also when it comes again
                    Audit.Write("prompt_unqueued", ("sid", Sid), ("id", qid), ("removed", gone));
                    Emit(new JsonObject { ["t"] = "unqueued", ["qid"] = qid, ["removed"] = gone });
                    break;
                }
                case "codex_account":  // CON-64: this chat only, from its next Codex message; the default stays
                {
                    var cn = msg.Str("name");
                    if (!CodexAccounts.Exists(cn)) { Emit(new JsonObject { ["t"] = "error", ["text"] = $"unknown Codex account {cn}" }); break; }
                    if (Accounts.Suspended("codex", cn)) { Emit(new JsonObject { ["t"] = "error", ["text"] = $"the Codex account {cn} is suspended: resume it first" }); break; }
                    stay = true;
                    SwitchCodexAccount(cn);
                    break;
                }
                case "account":
                    var name = msg.Str("name");
                    if (!Accounts.Exists(name)) Emit(new JsonObject { ["t"] = "error", ["text"] = $"unknown account {name}" });
                    else if (Accounts.Suspended("claude", name)) Emit(new JsonObject { ["t"] = "error", ["text"] = $"the account {name} is suspended: resume it first" });
                    else
                    {
                        SwitchAccount(name);  // CON-32: this session only; the app's default stays
                        stay = true;
                    }
                    break;
            }
        }
    }

    /// <summary>CON-498: why this chat's account takes no message now, or "". A local model needs no account.</summary>
    string SuspendedWhy() => Model.StartsWith(Accounts.Local, StringComparison.Ordinal) ? ""
        : Accounts.Blocked(Cfg.Load(), Engine, Engine == "codex" ? CodexAccount : Account);

    /// <summary>A message to the AI; true when it was taken (sent now, or read mid-answer), false when refused.</summary>
    bool Send(string text, List<string> links, string? from = null, bool quiet = false, bool show = true, bool receipt = false, string sendId = "")
    {
        if (api && links.Count > 0) return NotSent("this chat is text only: it takes no photo or file");  // CON-510
        // CON-54: the page's photos, from memory; one that expired is said, not sent silently without it
        // CON-384: and its files (links into the store); each is bound to this chat and its path told to the agent
        var (pics, stored, gone) = Attached(links);
        if (gone.Length > 0) return NotSent(gone);
        if (text.Length == 0 && pics.Count == 0 && stored.Count == 0) return false;
        var agentText = stored.Count == 0 ? text : (text.Length > 0 ? text + "\n\n" : "") + string.Join("\n", stored.Select(Files.AttachedLine));
        if (!Busy && !receipt && nextSetup is { } next) Configure(next);  // CON-104: the setup picked while it was answering
        if (SuspendedWhy() is { Length: > 0 } off)  // CON-498: nothing goes to a suspended account
        {
            if (from == null) return NotSent(off);
            var qid = "q" + Guid.NewGuid().ToString("N")[..12];  // the console's own message waits for another account
            held.Add(new(qid, text, links, [], false, "limit"));
            Emit(HeldEvent(held[^1]));
            return true;
        }
        var seen = from == "console" ? Files.HideWorkingPaths(text) : text;  // CON-423: a thread's report names working copies
        var head = GatewayTurn ? $"({seen.Length} characters)" : seen.StartsWith(OwnerTasks.Tag, StringComparison.Ordinal) && from != null
            ? OwnerTasks.Ids(seen) : seen.Length > 500 ? seen[..500] : seen;  // CON-517, CON-594
        var shown = new JsonObject { ["t"] = "user", ["text"] = seen, ["from"] = from };
        if (sendId.Length > 0) shown["qid"] = sendId;
        var (shownImages, shownFiles) = ShowLinks(links);
        if (shownImages.Count > 0) shown["images"] = shownImages;
        if (shownFiles.Count > 0) shown["files"] = shownFiles;
        var said = quiet ? "[the chat so far, carried from another account]"
            : pics.Count == 0 ? agentText : $"{agentText}\n[{pics.Count} photo(s)]".TrimStart();  // for the other engine's context
        BindFiles(stored.Select(m => m.Str("id")));
        // An event can precede a failed write. Save only what the engine actually took.
        bool Accepted(bool ok)
        {
            if (!ok) return false;
            if (sendId.Length == 0)
            {
                if (show && !quiet) Unrecorded(shown, agentText);
            }
            else
            {
                JsonObject? row = null;
                if (!text.StartsWith('/'))
                {
                    row = new JsonObject { ["kind"] = "user", ["text"] = agentText, ["at"] = shown.Num("at", Sessions.Now) };
                    if (shownImages.Count > 0) row["images"] = shownImages.DeepClone();
                }
                Sends.Take(sendId, cfg.SendsKept, Sid ?? parent ?? newKey, row);
            }
            return true;
        }
        if (Busy && Engine == "claude" && Write(UserMessage(agentText, pics)))
        {
            // like the CLI: Claude reads a message sent mid-answer at its next step, in the same turn
            Audit.Write("prompt", ("sid", Sid), ("account", Account), ("engine", Engine), ("model", Model), ("text", head), ("queued", true), ("photos", pics.Count));
            if (turns.Count > 0) turns[^1] = turns[^1] with { User = turns[^1].User + "\n\n" + said };
            if (show) Emit(shown);
            Sessions.SetModel(Sid, Chosen, ChosenEffort);  // CON-141: never back over a pick that waits for the next message
            return Accepted(true);
        }
        if (Busy) return NotSent("still answering: wait, or stop it (■) first");
        Audit.Write("prompt", ("sid", Sid), ("account", Account), ("engine", Engine), ("model", Model), ("text", head), ("photos", pics.Count), ("from", from));
        (Busy, compacted) = (true, false);
        offline = false;
        if (limitedModel == Engine + "/" + Model) (limited, limitedUntil) = (false, null);  // CON-348: another model's limit is kept for it
        (pendingDelta, privateDelta) = ("", false);
        attachmentReceipt = receipt;
        attachmentRetry &= receipt;
        attachmentCount = 0;
        if (ThreadId != null && !receipt)  // CON-123
        {
            (threadTurn, selfTurn, asked, lastReply, marks, turnText, ended) = (true, false, false, "", "", agentText, default);
            ClearFileResults();
            lease = Threads.LeaseOf(ThreadId);  // the dispatch this turn belongs to ("" for the owner's own turn)
            Progress();
        }
        else if (!receipt) MainTurnStarted(from == null);
        if (!quiet && show) Emit(shown);
        Emit(State(true));
        if (Engine == "claude" && !Running && Sessions.NeedsClaudeCarry(Sid)) LeaveCodex();  // CON-296, CON-315
        var prompt = api ? ApiPrompt(text) : Engine == "claude" && text.Trim() == "/compact" ? CompactText() : Missed(Engine) + agentText;  // CON-135
        if (!api && request is { System.Length: > 0 } r && Engine == "codex")
            prompt = "[Additional instructions]\n" + r.System + "\n[End of additional instructions]\n" + prompt;
        if (Engine == "codex") codexLead = !GatewayTurn && ThreadId == null && Threads.MayLead(cfg, Project, Sid ?? parent);  // CON-311: a Codex main session leads too
        if (!api && Engine == "codex" && (codexLead ? Threads.Rule + "\n\n" : "") + Memory.Prompt(Project) is var m && m != codexMemo)  // CON-33, CON-311: Codex hears it once, and again after a change
        {
            prompt = $"[Console memory and rules:]\n{m}\n[End of console memory.]\n" + prompt;
            codexMemo = m;
        }
        turns.Add((Engine, said, ""));
        caughtUp[Engine] = turns.Count;
        if (Engine == "codex") return Accepted(Taken(CodexTurn(prompt, pics)));
        if (Running && !Model.StartsWith(Accounts.Local) && networkAtStart != ConsoleNetwork.Address) Stop();
        if (!api && Running && memo != Memory.Prompt(Project)) Stop();  // CON-33: the memory changed: the Claude starts again (--resume) with it
        if (!GatewayTurn && Running && ThreadId == null && orchestrator != Threads.MayLead(cfg, Project, Sid ?? parent)) Stop();  // CON-152: it became (or stopped being) the main session: it starts again with its rules
        if (!Running)
        {
            try { Start(); }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException)
            {
                Busy = false;
                apiCode = TextOnly.CodeOf(e);
                ThreadTurnEnded(true, "Claude could not start");
                MainTurnOver(true);
                Emit(new JsonObject { ["t"] = "done", ["subtype"] = "start", ["error"] = true, ["text"] = $"cannot start claude: {e.Message}" });
                return false;
            }
        }
        if (ThreadId != null) Threads.Note(ThreadId, "working");
        if (Write(UserMessage(prompt, pics))) return Accepted(Taken(true));
        Busy = false;
        ThreadTurnEnded(true, "Claude could not receive the task");
        MainTurnOver(true);
        return false;
    }

    /// <summary>The photos and the store files of a message's links; Gone says why it cannot go, or is "".</summary>
    (List<(string Mime, byte[] Data)> Photos, List<JsonObject> Stored, string Gone) Attached(List<string> links)
    {
        var photos = links.Where(l => !Files.IsLink(l)).Select(Images.Get).ToList();
        if (photos.Any(p => p == null)) return ([], [], "a photo has expired: attach it again");
        if (links.Count > cfg.UploadMaxFiles) return ([], [], $"at most {cfg.UploadMaxFiles} files in one message (upload_max_files)");
        var stored = new List<JsonObject>();
        foreach (var l in links)
        {
            var fid = Files.IsLink(l) ? Files.IdOf(l) : Images.FileOf(l);
            if (fid == null && !Files.IsLink(l)) continue;
            if (Files.Get(fid) is not { } fm || !Files.IsChatUpload(fm, Sid, true)) return ([], [], "a file is gone: attach it again");
            stored.Add(fm);
        }
        return (photos.Select(p => p!.Value).ToList(), stored, "");
    }

    /// <summary>CON-277: the account is at its limit with a known reset: the owner's message waits for it instead of running
    /// (and failing) now. CON-615: or Codex answers, and takes one message per turn. True when it is held; it goes by itself
    /// once the limit resets, or after the answer (<see cref="ReleaseHeld"/>).</summary>
    bool Hold(string id, string text, List<string> links, bool wait = false)
    {
        var moving = wait || (nextAccount != null && nextBy == "limit");  // CON-420: it goes on the new account, after the compact
        DateTimeOffset at = default;
        var limit = IsLimited && DateTimeOffset.TryParse(limitedUntil, out at);
        var answering = Busy && TakesOne;
        if ((text.Length == 0 && links.Count == 0) || (!moving && !limit && !answering && clearAt == 0)) return false;
        var (_, files, gone) = Attached(links);
        if (gone.Length > 0)
        {
            if (clearAt > 0) NotSent(gone);  // otherwise Send reports the refusal
            return false;
        }
        BindFiles(files.Select(m => m.Str("id")));
        var stored = links.Select(l => (Files.IsLink(l) ? Files.IdOf(l) : Images.FileOf(l)) ?? "").ToList();
        if (id.Length == 0) id = "q" + Guid.NewGuid().ToString("N")[..12];
        held.Add(new(id, text, links, stored, true, WaitsFor));
        SaveHeld();
        Emit(HeldEvent(held[^1]));
        Audit.Write("prompt_held", ("sid", Sid), ("id", id), ("until", moving ? "account switch" : limit ? limitedUntil : "answer"));
        if (!moving && limit) Wake(at);
        return true;
    }

    static JsonObject HeldEvent(Waits m)
    {
        var o = new JsonObject { ["t"] = "user", ["text"] = m.Text, ["qid"] = m.Id, ["queued"] = true, ["why"] = m.Why };
        var (images, files) = ShowLinks(m.Links.Select((l, i) => i < m.Stored.Count && m.Stored[i].Length > 0 ? "api/file?id=" + m.Stored[i] : l).ToList());
        if (images.Count > 0) o["images"] = images;
        if (files.Count > 0) o["files"] = files;
        return o;
    }

    // ---- CON-616: what waits for Codex survives a restart -------------------------------------------------------------
    /// <summary>CON-617: what the held messages wait for now.</summary>
    string WaitsFor => clearAt > 0 ? "summary" : Busy && Engine == "codex" && !IsLimited && SuspendedWhy().Length == 0 ? "answer" : "limit";

    /// <summary>CON-617: the pages hear it when the reason changed.</summary>
    void TellWhy()
    {
        if (held.Count == 0) return;
        var why = WaitsFor;
        if (held.Any(m => m.Kept && m.Why != why)) SaveHeld();
        for (var i = 0; i < held.Count; i++)
        {
            if (held[i].Why == why) continue;
            held[i] = held[i] with { Why = why };
            Emit(HeldEvent(held[i]));
        }
    }

    /// <summary>The store's copy of the queue ("held": session id -> its messages) follows the list. A chat with no session id
    /// yet saves when it gets one (<see cref="Adopt"/>).</summary>
    void SaveHeld()
    {
        var kept = held.Where(m => m.Kept).ToList();
        if ((Sid ?? heldAs) is not { } key || (kept.Count == 0 && heldAs == null)) return;
        Store.Update(d =>
        {
            if (d["held"] is not JsonObject all) d["held"] = all = new JsonObject();
            if (heldAs != null) all.Remove(heldAs);
            if (kept.Count == 0) return;
            all[key] = new JsonObject
            {
                ["until"] = LimitedUntil, ["model"] = limitedModel, ["account"] = Engine == "codex" ? CodexAccount : Account,
                ["messages"] = new JsonArray(kept.Select(m => (JsonNode?)new JsonObject
                {
                    ["id"] = m.Id, ["text"] = m.Text, ["links"] = J.Arr(m.Links), ["stored"] = J.Arr(m.Stored),
                }).ToArray()),
            };
        });
        heldAs = kept.Count == 0 ? null : key;
    }

    /// <summary>A session opens again: what waited in it before the console stopped goes now, or at the reset of its limit.</summary>
    void RestoreHeld()
    {
        if (Sid is not { } sid || GatewayTurn || Store.Doc.O("held")[sid] is not JsonObject saved) return;
        lock (Gate)
        {
            heldAs = sid;
            if (!IsLimited && saved.Str("account") == (Engine == "codex" ? CodexAccount : Account) && saved.Str("model") == Engine + "/" + Model
                && DateTimeOffset.TryParse(saved.Str("until"), out var at) && at > DateTimeOffset.Now)
                Limit(saved.Str("until"));
            foreach (var m in saved.A("messages").OfType<JsonObject>().Where(m => !Sends.Taken(m.Str("id"))))  // it went, and the console stopped before it left the list
            {
                var stored = m.A("stored").Select(x => x.Text()).ToList();
                held.Add(new(m.Str("id"), m.Str("text"), m.Strings("links"), stored, true, WaitsFor));
                Emit(HeldEvent(held[^1]));
            }
            if (held.Count == 0) { SaveHeld(); return; }
            Audit.Write("prompt_held_restored", ("sid", sid), ("count", held.Count));
        }
    }

    /// <summary>The links of a message that waited: a photo whose memory copy is gone (an hour, a restart) comes from its store copy.</summary>
    static List<string> FreshLinks(List<string> links, List<string> stored) => links.Select((l, i) =>
        !Files.IsLink(l) && Images.Get(l) == null && i < stored.Count && Files.Get(stored[i]) is { } m
            && Files.ReadPlain(m) is { } data && Images.Sniff(data) is { } mime ? Images.Keep(mime, data, stored[i]) : l).ToList();

    static bool reopened;

    /// <summary>Once after a start, when the old queue is in order (<see cref="Resume.Loop"/>): the chats whose messages wait open
    /// by themselves. One that cannot open now keeps its messages until the owner opens it.</summary>
    static void ReopenHeld(Cfg cfg)
    {
        if (reopened) return;
        reopened = true;
        foreach (var sid in Store.Doc.O("held").Select(kv => kv.Key).ToList())
        {
            if (Threads.ShuttingDown) return;
            var (c, why) = Open(cfg, sid, AccountGate.ForNew(cfg, "claude"), AccountGate.ForNew(cfg, "codex"), null, "console", new JsonObject(), false, null);
            if (c == null) Audit.Write("prompt_held_waits", ("sid", sid), ("why", why));
        }
    }

    void Wake(DateTimeOffset at)
    {
        var wait = at - DateTimeOffset.Now;
        release?.Dispose();
        release = new Timer(_ => ReleaseHeld(), null, (wait > TimeSpan.Zero ? wait : TimeSpan.Zero) + TimeSpan.FromSeconds(1), Timeout.InfiniteTimeSpan);
    }

    /// <summary>CON-277, CON-615: the limit is over (its reset time came, or another account took the chat), or the answer ended: the
    /// held messages go, in order.</summary>
    void ReleaseHeld()
    {
        lock (Gate)
        {
            if (Closed || clearAt > 0 || Threads.ShuttingDown || held.Count == 0) return;
            if (SuspendedWhy().Length > 0) { TellWhy(); return; }  // CON-498: they wait
            if (IsLimited && DateTimeOffset.TryParse(limitedUntil, out var at))
            {
                Wake(at);  // a new limit came: wait for its reset (with no reset time known, they go now and the turn says why)
                TellWhy();
                return;
            }
            if (!Busy && TakesOne && !routingHeld)
            {
                // A move can itself call ReleaseHeld. Only the outer call should decide whether to move.
                routingHeld = true;
                try { MoveIfNear(); }
                finally { routingHeld = false; }
            }
            foreach (var m in held.ToList())
            {
                if (Busy && Engine == "codex") break;  // Codex takes one message per turn: the rest go after it
                if (!held.Remove(m)) continue;
                // Older pages expect the summary queue to empty in state before the next user event.
                var summary = m.Why == "summary";
                if (summary) Emit(State());
                notSent = "";
                var ok = Send(m.Text, FreshLinks(m.Links, m.Stored), show: summary, sendId: m.Id);
                if (!ok) Refused(m.Id, notSent);
                if (m.Kept) SaveHeld();
                Emit(new JsonObject { ["t"] = "unqueued", ["qid"] = m.Id, ["sent"] = ok, ["why"] = ok ? "" : notSent, ["at"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds() });
            }
            TellWhy();
        }
    }

    // ---- CON-317: the owner's message is in the history before Claude Code writes it to the transcript ---------------
    readonly List<(JsonObject Shown, string Text)> unrecorded = new();  // shown messages the transcript may not have yet (Claude writes a queued one late)

    void Unrecorded(JsonObject shown, string? sent = null)
    {
        if (Engine != "claude" || shown.Str("text").StartsWith('/')) return;  // a command is never a message in the transcript
        unrecorded.Add((shown, sent ?? shown.Str("text")));
        if (unrecorded.Count > cfg.SendsKept) unrecorded.RemoveAt(0);
    }

    /// <summary>The page of history with the owner's messages this chat took that the transcript does not show yet: at the end of
    /// the last page, by their time on an older one (CON-601); one the transcript shows now is forgotten.</summary>
    public void WithUnrecorded(Sessions.HistoryPage page, bool last)
    {
        lock (Gate)
            foreach (var pending in unrecorded.ToList())
            {
                var (u, text) = pending;
                var recorded = new JsonObject { ["text"] = text, ["at"] = u["at"]?.DeepClone() };
                if (page.Items.OfType<JsonObject>().Any(i => Sessions.Recorded(i, recorded))) { unrecorded.Remove(pending); continue; }
                if (!page.Holds(u.Num("at"))) continue;
                var it = new JsonObject { ["kind"] = "user", ["text"] = u.Str("text"), ["at"] = u["at"]?.DeepClone() };
                if (u["images"] is JsonArray imgs) it["images"] = imgs.DeepClone();
                if (u["files"] is JsonArray files) it["files"] = files.DeepClone();
                var place = last ? page.Items.Count : page.Items.ToList().FindLastIndex(i => i.Num("at") > 0 && i.Num("at") <= u.Num("at")) + 1;
                page.Items.Insert(place, (JsonNode)it);
            }
    }

    static JsonObject Ack(string id, bool ok, bool queued = false, string why = "")
    {
        var o = new JsonObject { ["t"] = "ack", ["id"] = id, ["ok"] = ok };
        if (queued) o["queued"] = true;
        if (why.Length > 0) o["why"] = why;
        return o;
    }

    // ---- CON-113, CON-492: one message id is taken once ---------------------------------------------------------------
    /// <summary>The id was taken, or waits here for a limit (CON-277) or a summary (CON-273).</summary>
    bool Has(string id) => Sends.Taken(id) || held.Any(m => m.Id == id);

    /// <summary>An id that came before (its ack was lost) only hears its answer again; false for a new one.</summary>
    bool Repeated(string id)
    {
        if (Has(id)) { Emit(Ack(id, true, held.Any(m => m.Id == id && m.Why == "summary"))); return true; }
        var i = notTaken.FindIndex(m => m.Id == id);
        if (i < 0) return false;
        if (notTaken[i].Why.Length > 0) NotSent(notTaken[i].Why);
        Emit(Ack(id, false, why: notTaken[i].Why));
        return true;
    }

    void Refused(string id, string why)
    {
        notTaken.Add((id, why));
        if (notTaken.Count > cfg.SendsKept) notTaken.RemoveAt(0);
    }

    /// <summary>A message is refused: the page shows why as a toast, never as a line of the chat.</summary>
    bool NotSent(string why)
    {
        notSent = why;
        Emit(new JsonObject { ["t"] = "error", ["text"] = why, ["unsent"] = true });
        return false;
    }

    /// <summary>CON-107: a taken message records the model it ran on (a Codex session's model is known only here).</summary>
    bool Taken(bool ok)
    {
        if (ok) Sessions.SetModel(Sid, Chosen, ChosenEffort);
        return ok;
    }

    /// <summary>CON-141: the session's model: a pick made while it answered (the next message uses it), else the one it runs.</summary>
    public string ChosenEffort => nextSetup?.Str("effort") ?? Effort;
    string Chosen => nextSetup?.Str("model") is { Length: > 0 } m ? m : Model;
    /// <summary>CON-375: the model a thread of this main chat inherits.</summary>
    public string ChosenModel => Chosen;

    /// <summary>CON-376: the main session sets this thread's model or effort (null keeps it); from its next turn, as a pick on
    /// the page.</summary>
    public void SetSetup(string? model, string? effort)
    {
        lock (Gate)
        {
            if (Closed) return;
            Configure(new JsonObject { ["model"] = model is { Length: > 0 } ? model : Chosen, ["effort"] = effort is { Length: > 0 } ? effort : ChosenEffort });  // the model decides the engine
        }
    }

    /// <summary>A user message for Claude: the text, then each photo as an image block (CON-54).</summary>
    internal static JsonObject UserMessage(string text, List<(string Mime, byte[] Data)> pics)
    {
        JsonNode content = text;
        if (pics.Count > 0)
        {
            var blocks = new JsonArray();
            if (text.Length > 0) blocks.Add((JsonNode)new JsonObject { ["type"] = "text", ["text"] = text });
            foreach (var p in pics) blocks.Add((JsonNode)Images.Block(p.Mime, p.Data));
            content = blocks;
        }
        return new() { ["type"] = "user", ["message"] = new JsonObject { ["role"] = "user", ["content"] = content } };
    }

    /// <summary>🔀 engine, model, effort, mode from the page: the next message uses them (a Claude restarts, --resume).</summary>
    void Configure(JsonObject msg)
    {
        var engine = msg.Str("engine") is "claude" or "codex" ? msg.Str("engine") : Engine;
        var model = msg.Str("model") is { Length: > 0 } m ? m : Model;
        if (model != Model && Accounts.IsOff(cfg, model))
        {
            // CON-297: a page that read the models before they were turned off: the chat keeps its own model
            Emit(new JsonObject { ["t"] = "error", ["text"] = $"{model} is off in Settings › Models" });
            (model, engine) = (Model, Engine);
            Emit(State(false));  // and the page shows it again
        }
        engine = Accounts.EngineOf(cfg, model, engine);  // CON-291: the picked model decides the engine
        var effort = Accounts.EffortFor(engine, model, msg.Str("effort", ChosenEffort));
        if (ThreadId == null) (model, effort) = Routing.MainSetup(Cfg.Load(), engine, model, effort, engine == "codex" ? CodexAccount : Account);  // CON-419: never "default"
        var mode = Modes.Contains(msg.Str("mode")) ? msg.Str("mode") : Mode;
        if (Busy)
        {
            // CON-104: kept, never dropped: the next message uses it (the answer running now is not cut)
            nextSetup = (engine, model, effort, mode) == (Engine, Model, Effort, Mode) ? null
                : new JsonObject { ["engine"] = engine, ["model"] = model, ["effort"] = effort, ["mode"] = mode };
            Sessions.SetModel(Sid, Chosen, ChosenEffort);  // CON-141: kept for the session at once: a close before the next message keeps it
            Emit(State());
            return;
        }
        nextSetup = null;
        if ((engine, model, effort, mode) == (Engine, Model, Effort, Mode)) return;
        DenyAll("switch", "switch");
        Stop();
        Audit.Write("setup_switch", ("sid", Sid), ("old", SetupJson()),
            ("new", new JsonObject { ["engine"] = engine, ["model"] = model, ["effort"] = effort, ["mode"] = mode }));
        if (engine != Engine || model != Model) realModel = null;
        (Engine, Model, Effort, Mode) = (engine, model, effort, mode);
        Sessions.SetEngine(Sid, Engine);  // CON-97: it reopens on this engine
        Sessions.SetModel(Sid, Model, Effort);    // CON-133: and on this model
        Emit(State(false));
    }

    /// <summary>Go on with the session on another account: its Claude restarts on it (--resume), and a turn the usage
    /// limit stopped goes on by itself. While Claude answers, the switch waits for the end of the turn. By "thread_start"
    /// (CON-224): a thread about to start or go on takes its main chat's account, plainly (no compact, carry or resume).</summary>
    public void SwitchAccount(string name, string by = "owner")
    {
        var (before, sidBefore, tid) = (Account, Sid, ThreadId ?? Threads.OfSid(Sid));
        var hand = tid != null && by == "owner" && name != Account;
        if (hand) Threads.PickedByHand(tid!, "claude", name);  // CON-224: a pick by hand is kept
        // CON-360: a thread's paused or stopped task goes on through its queue, as from its card (CON-327): the switch is plain
        var goOn = hand && Engine == "claude" && !Busy && Threads.CanGoOn(tid!);
        SwitchAccountNow(name, goOn ? "thread_owner" : by);
        if (goOn && Account == name) Threads.OwnerSwitched(tid!, "claude", name);
        // CON-224, CON-326: no thread switches now; a Claude chat's paused or stopped Claude threads go on, on the new account
        if (Account != before && tid == null && sidBefore != null && !Closed && Engine == "claude") Threads.ParentSwitched(sidBefore, "claude", Account);
    }

    void SwitchAccountNow(string name, string by)
    {
        lock (Gate)
        {
            if (Closed) return;
            // CON-95: every pick is answered at once, so the page knows it arrived: the account in use, or the one after this answer
            if (name == Account) { nextAccount = null; Emit(State()); return; }
            if (Busy && codex == null) { (nextAccount, nextBy) = (name, by); Emit(State()); return; }
            var c = Cfg.Load();
            var plain = by is "thread_start" or "thread_owner" or "thread_main" or "main_engine";  // CON-376: the main session's setup too  // CON-224, CON-327: the thread's task is its next turn: nothing is sent before it
            var carry = !plain && Engine == "claude" && Sid != null && (c.SwitchCarry == "text" || (c.SwitchCarry == "auto" && LimitHere));
            // CON-100: first a compact on the old account, while its cache is warm; the switch follows its answer
            if (!plain && !carry && c.CompactBeforeSwitch && Compact("switch")) { (nextAccount, nextBy) = (name, by); Emit(State()); return; }
            if (carry && Carry(name, by)) return;
            DenyAll("account switch", "switch");
            var running = Running;
            Stop();
            Audit.Write("account_switch", ("sid", Sid), ("old", Account), ("new", name), ("by", by), ("resumed", LimitHere));
            Account = name;
            Sessions.SetAccount(Sid, name);
            if (by == "limit") Moved(LimitHere);  // CON-420
            var resume = !plain && LimitHere && Engine == "claude";
            (limited, limitedUntil, lastTurn) = (false, null, 0);  // CON-100: the new account's cache is not warm
            if (Sid != null && !Resume.Offline(Sid)) Resume.Clear(Sid);  // CON-228: the owner moved it to another account (and it goes on there)
            if (Engine == "claude" && (running || resume))
            {
                try { Start(); }
                catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { Emit(new JsonObject { ["t"] = "error", ["text"] = $"cannot start claude: {e.Message}" }); return; }
            }
            else Emit(State(false));
            if (resume) Send(ResumeText, []);
            ReleaseHeld();  // CON-277: the new account has room
        }
    }

    // ---- CON-100: compact while the cache is warm; CON-101: carry as plain text ---------------------------------------
    static readonly Dictionary<string, double> Warned = new();  // account -> when its first limit warning came

    /// <summary>Send /compact now when the chat can and is big enough; true when sent. Once per turn.</summary>
    bool Compact(string why)
    {
        var c = Cfg.Load();
        if (SuspendedWhy().Length > 0) return false;  // CON-497: no new turn on it
        if (api || !c.CompactAuto || Closed || Busy || Engine != "claude" || Model.StartsWith(Accounts.Local) || !Running || IsLimited || compacted || ctx[0] < c.CompactMinTokens) return false;
        (compacted, compactWhy, Busy) = (true, why, true);
        Audit.Write("auto_compact", ("sid", Sid), ("account", Account), ("why", why), ("tokens", ctx[0]));
        Emit(State(true));
        Emit(new JsonObject { ["t"] = "compact", ["state"] = "start", ["why"] = why });
        if (Write(UserMessage(CompactText(), []))) return true;
        (compactWhy, Busy) = (null, false);
        Emit(State(false));
        return false;
    }

    /// <summary>CON-135: /compact, told to keep this main session's threads in its summary.</summary>
    string CompactText() => orchestrator && Sid != null && Threads.Brief(Sid) is { Length: > 0 } b
        ? $"/compact {LeaveOut} Keep in the summary every thread of this session, with its title, state and result; a related task goes to the same title.\n" + b
        : "/compact " + LeaveOut;

    // ---- CON-272..CON-274: Summarize and clear --------------------------------------------------------------------
    /// <summary>Summarize on the selected engine, then start again from the summary in the same session.</summary>
    void Clear()
    {
        if (!Closed && !Busy && nextSetup is { } next) Configure(next);  // CON-315: use the pick the page shows
        var onCodex = Engine == "codex";
        var why = Closed ? "closed" : Busy || clearAt > 0 ? "busy" : SuspendedWhy().Length > 0 ? "suspended" : Model.StartsWith(Accounts.Local) ? "engine" : Sid == null ? "new" : !onCodex && IsLimited ? "limited" : null;
        if (why == null && !onCodex && Sessions.NeedsClaudeCarry(Sid)) why = "engine";  // no Claude context until the first turn after a switch
        if (why == null && !onCodex && !Running)
            try { Start(); }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { why = "start"; }
        if (why != null) { Emit(new JsonObject { ["t"] = "clear", ["state"] = "failed", ["why"] = why }); return; }
        (clearAt, clearDone, compacted, compactWhy, Busy) = (Sessions.Now, false, true, "clear", true);
        Audit.Write("clear", ("sid", Sid), ("engine", Engine), ("account", onCodex ? CodexAccount : Account), ("tokens", ctx[0]));
        Emit(new JsonObject { ["t"] = "clear", ["state"] = "start" });
        Emit(State(true));
        if (onCodex) StartCodexSummary(Sid!);
        else if (!Write(UserMessage(ClearText(), []))) { Busy = false; ClearEnded(); }
    }

    string ClearText() => CompactText() + "\n" + ClearAsk;

    const string ClearAsk = "The owner clears the chat screen after this compact: the summary is all that stays. Leave out long discussions, " +
        "images, \"thread done\" notices and the owner's permanent rules (they are in memory). At the very end of the summary add this block, " +
        "in the language the owner writes in, each list a few short lines, empty when there is nothing:\n" +
        "<owner-summary>\n<open>\n- open or waiting tasks\n</open>\n<decisions>\n- owner decisions that still apply\n</decisions>\n" +
        "<questions>\n- questions to the owner still unanswered\n</questions>\n</owner-summary>";

    /// <summary>The clear ended (done or failed): the page hears it, then the owner's waiting messages go (CON-273).</summary>
    void ClearEnded()
    {
        var ok = clearDone && Sid != null;
        if (ok)
        {
            unrecorded.Clear();
            Sends.Forget(Sessions.Chain(Sid));
        }
        (clearAt, clearDone) = (0, false);
        if (compactWhy == "clear") compactWhy = null;
        Audit.Write("cleared", ("sid", Sid), ("ok", ok));
        Emit(ok ? new JsonObject { ["t"] = "clear", ["state"] = "done", ["summary"] = Sessions.ClearSummary(Sid!) }
                : new JsonObject { ["t"] = "clear", ["state"] = "failed", ["why"] = "compact" });
        if (held.Count == 0) Emit(State());
        else ReleaseHeld();
    }

    /// <summary>CON-138: usage-limit and error notices are not part of the work.</summary>
    const string LeaveOut = "Leave out usage-limit, rate-limit and error notices: they are not part of the work.";

    /// <summary>Every few seconds: one warm chat at a time is compacted, when its account got a limit warning or after
    /// compact_idle seconds without use; never once the cache (compact_cache) is gone.</summary>
    public static void Compactor()
    {
        while (true)
        {
            Thread.Sleep(2000);
            try
            {
                var c = Cfg.Load();
                if (!c.CompactAuto) continue;
                var open = Open();
                if (open.Any(y => y.compactWhy != null)) continue;
                var now = Sessions.Now;
                foreach (var x in open.OrderByDescending(y => y.ctx[0]))
                {
                    var idle = now - x.lastTurn;
                    if (x.lastTurn == 0 || idle >= c.CompactCache) continue;
                    bool warned;
                    lock (Warned) warned = Warned.ContainsKey(x.Account);
                    var why = warned ? "limit" : idle >= c.CompactIdle ? "idle" : null;
                    if (why == null) continue;
                    bool sent;
                    lock (x.Gate) sent = x.Compact(why);
                    if (sent) break;
                }
            }
            catch (Exception e) { Health.Error($"compactor: {e.GetType().Name}: {e.Message}"); }
        }
    }

    void BeginMove(string old)
    {
        parent = old;  // OpenOrMoving must see the handoff before the old id is released
        lock (All) if (All.TryGetValue(old, out var me) && me == this) All.Remove(old);
        Sessions.Release(old);
        (Sid, Fork) = (null, null);
    }

    /// <summary>CON-101: go on in a new session on another account with the chat as plain text (no tool output); the
    /// two show as one thread. False when there is nothing to carry (the switch then resumes as usual).</summary>
    bool Carry(string name, string by)
    {
        var old = Sid!;
        var text = Sessions.PlainText(old, Cfg.Load().CarryMaxChars);
        if (text.Length == 0) return false;
        DenyAll("account switch", "switch");
        Stop();
        var resume = LimitHere;
        Audit.Write("account_switch", ("sid", old), ("old", Account), ("new", name), ("by", by), ("resumed", resume), ("carried", text.Length));
        BeginMove(old);
        Resume.Clear(old);  // CON-228: the carry moves it to a new session on the new account
        (Account, carrying, limited, limitedUntil, ctx[0], lastTurn) = (name, true, false, null, 0, 0);
        if (by == "limit") Audit.Write("main_moved", ("sid", old), ("engine", Engine), ("account", name), ("model", Model), ("why", by));  // CON-420: the line under it says where
        Emit(new JsonObject { ["t"] = "carried", ["from"] = old, ["account"] = name, ["model"] = Model, ["chars"] = text.Length });
        try { Start(); }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { Emit(new JsonObject { ["t"] = "error", ["text"] = $"cannot start claude: {e.Message}" }); return true; }
        var threads = orchestrator ? Threads.Brief(old) : "";  // CON-135: the threads come along, even when the text was cut
        Send($"{Sessions.CarryTag}\n[This chat moved here from another Claude account. The conversation so far, as plain text; tool output was left out:]\n" +
             $"{text}\n" + (threads.Length > 0 ? $"[The threads of this session:]\n{threads}\n" : "") + "</console-carry>\n" + (resume ? ResumeText : "Say in one short line that you have the context, then wait for my next message."), [], "console", quiet: true);
        return true;
    }

    /// <summary>CON-64: this chat's Codex account, from its next Codex message.</summary>
    public void SwitchCodexAccount(string name, string by = "owner")
    {
        var tid = ThreadId ?? Threads.OfSid(Sid);
        var hand = tid != null && by == "owner" && name != CodexAccount;
        if (hand) Threads.PickedByHand(tid!, "codex", name);  // CON-224: a pick by hand is kept
        string? moved = null;
        lock (Gate)
        {
            if (Closed) return;
            if (name != CodexAccount)
            {
                Audit.Write("codex_account_switch", ("sid", Sid), ("old", CodexAccount), ("new", name), ("by", by));
                CodexAccount = name;
                if (limitedModel?.StartsWith("codex/", StringComparison.Ordinal) == true) (limited, limitedUntil) = (false, null);  // CON-348: a Codex model's limit
                CodexAccounts.SetOf(Sid, name);
                if (tid == null && Engine == "codex") moved = Sid;
            }
            Emit(State());
        }
        if (by == "owner" && tid == null && TakesOne && HasHeld) ReleaseHeld();  // CON-277: the new account has room
        if (moved != null) Threads.ParentSwitched(moved, "codex", name);  // CON-326: a Codex chat's paused or stopped Codex threads
        if (hand && CodexAccount == name) Threads.OwnerSwitched(tid!, "codex", name);  // CON-360: only a real switch
    }

    // ---- the other engine --------------------------------------------------------------------------------------------
    /// <summary>What the other engine said since this one last ran (and, on Codex's first turn, the Claude session so
    /// far), as a context block before the prompt: the two engines keep separate memories.</summary>
    string Missed(string engine)
    {
        var lines = new List<string>();
        if (engine == "codex" && CodexThread() == null && Sid != null)
        {
            if (Sessions.CodexSummary(Sid) is { Length: > 0 } summary)
                return $"[Summary of the earlier chat]\n{summary}\n[End of context. My new message:]\n";
            foreach (var it in Sessions.History(Sid, 40).OfType<JsonObject>().Where(i => i.Str("kind") is "user" or "assistant"))
                lines.Add($"{(it.Str("kind") == "user" ? "User" : "Claude")}: {Cut(it.Str("text"), 1500)}");
        }
        var fromCodex = engine == "claude" && Sid == null && Sessions.NeedsClaudeCarry(parent);  // CON-296: the Codex session so far
        if (fromCodex)
        {
            if (Sessions.CodexSummary(parent) is { Length: > 0 } saved) lines.Add(saved);
            foreach (var it in Sessions.History(parent!, 40).OfType<JsonObject>().Where(i => i.Str("kind") is "user" or "assistant"))
                lines.Add($"{(it.Str("kind") == "user" ? "User" : "Codex")}: {Cut(it.Str("text"), 1500)}");
        }
        foreach (var turn in turns.Skip(fromCodex ? turns.Count : caughtUp.GetValueOrDefault(engine)).Where(x => x.Engine != engine))
        {
            lines.Add($"User: {Cut(turn.User, 1500)}");
            lines.Add($"{(turn.Engine == "claude" ? "Claude" : "Codex")}: {Cut(turn.Reply, 3000)}");
        }
        if (lines.Count == 0) return "";
        var all = string.Join("\n", lines);
        if (all.Length > 12000) all = all[^12000..];
        return $"[Context: this conversation went on in {(engine == "claude" ? "Codex" : "Claude")} meanwhile (same folder, same task). " +
               $"What was said there:]\n{all}\n[End of context. My new message:]\n";
    }

    static string Cut(string s, int n) => s.Length > n ? s[..n] : s;

    /// <summary>CON-296: a Codex session goes on in Claude: Claude cannot resume a Codex thread, so the chat moves to a
    /// new Claude session that carries on the Codex one (one thread, as CON-101), with its words as context.</summary>
    void LeaveCodex()
    {
        var old = Sid!;
        BeginMove(old);
        Audit.Write("codex_to_claude", ("sid", old));
    }

    string CodexKey => Sid ?? newKey;
    string? CodexThread() => Store.Doc.O("codex_threads").Str(CodexKey) is { Length: > 0 } t ? t
        : Sessions.CodexSummary(Sid).Length == 0 && Sessions.IsCodex(Sid) ? Sid : null;  // CON-315: never resume the pre-summary thread

    /// <summary>Both requests use this chat's account and model. A summary has no writable folders or saved thread.</summary>
    ProcessStartInfo CodexStartInfo(List<string> files, bool summarize)
    {
        if (api) return ApiCodex();
        var codexFile = cfg.Codex;
        var psi = new ProcessStartInfo(codexFile)
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Cwd,
            StandardOutputEncoding = System.Text.Encoding.UTF8, StandardInputEncoding = new System.Text.UTF8Encoding(false),
        };
        var argv = new List<string> { "exec", "--json", "--skip-git-repo-check", "-C", Cwd };
        if (summarize) argv.Add("--ephemeral");
        else foreach (var r in cfg.ProjectRoots(Cwd, Project).Where(r => !Policy.Inside(Cwd, [r])).Append(Files.Root)) argv.AddRange(["--add-dir", r]);  // CON-384
        if (Model is { Length: > 0 } and not "default") argv.AddRange(["-m", Model]);
        if (Accounts.CodexLevels.Contains(Effort)) argv.AddRange(["-c", $"model_reasoning_effort={Effort}"]);
        if (!summarize && CodexThread() is { } th) argv.AddRange(["resume", th]);
        argv.AddRange(files.Select(f => "--image=" + f));
        argv.Add("-");
        argv.InsertRange(1, CodexAccounts.Env(psi.Environment, CodexAccount));  // CON-62: a named account runs in its own folder
        var home = psi.Environment.TryGetValue("CODEX_HOME", out var h) && h is { Length: > 0 } ? h : CodexAccounts.PcHome;
        if (!summarize && request != null && !cfg.SupportsProject("codex"))
            throw new TextOnlyRefused("mode_unsupported", Gateway.Words("mode_unsupported"));
        if (!summarize && (request != null || ThreadId != null && CodexGit.Fits(cfg)))  // CON-422
        {
            argv.InsertRange(1, CodexGit.Args([Cwd, .. cfg.ProjectRoots(Cwd, Project)], home));
            CodexGit.Env(psi.Environment, Cwd);
        }
        else argv.InsertRange(1, ["-s", summarize ? "read-only" : cfg.CodexSandbox]);
        if (CodexAccounts.DeadGateway(home) is { } gw)  // CON-278: a local gateway that is off: straight to OpenAI this turn
        {
            argv.InsertRange(1, ["-c", "model_provider=\"openai\""]);
            Audit.Write("codex_gateway_off", ("sid", Sid), ("gateway", gw));
            Emit(new JsonObject { ["t"] = "notice", ["kind"] = "info", ["text"] = $"Codex: the gateway {gw} in config.toml does not answer; this message goes straight to OpenAI." });
        }
        Accounts.CodexEnv(psi.Environment, codexFile);  // CON-81
        var run = Proc.Resolve([codexFile, .. argv]);  // CON-84
        psi.FileName = run[0];
        foreach (var a in run.Skip(1)) psi.ArgumentList.Add(a);
        return psi;
    }

    /// <summary>One `codex exec --json` turn on this session's Codex thread.</summary>
    bool CodexTurn(string prompt, List<(string Mime, byte[] Data)> pics)
    {
        var files = pics.Select(p => TempPhoto(p.Mime, p.Data)).ToList();  // CON-54: Codex takes a photo only as a file
        signIn = AccountGate.Stamp("codex", CodexAccount);
        try { codex = Process.Start(CodexStartInfo(files, false))!; }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception || GatewayTurn && e is IOException)
        {
            DeleteAll(files);
            DropRun();
            Busy = false;
            apiCode = TextOnly.CodeOf(e);
            ThreadTurnEnded(true, "Codex could not start");
            MainTurnOver(true);
            Emit(new JsonObject { ["t"] = "done", ["subtype"] = "codex", ["error"] = true, ["text"] = $"cannot start codex: {e.Message}" });
            return false;
        }
        var p = codex;
        var account = CodexAccount;
        if (ThreadId != null) Threads.Note(ThreadId, "working");
        if (request is { } mine) Gateway.Runs(mine.Id, Model);
        try { p.StandardInput.Write(prompt); p.StandardInput.Close(); }
        catch (IOException) { try { p.Kill(true); } catch (InvalidOperationException) { } }
        var gateway = GatewayTurn;
        new Thread(() => { try { CodexRead(p, Sessions.Now, files, account, gateway); } finally { DeleteAll(files); if (api) TextOnly.CodexEnded(account); } }) { IsBackground = true, Name = "codex" }.Start();
        return true;
    }

    /// <summary>CON-280: a Codex failure in a few plain words: a request that never reached its address says which
    /// address; anything else as Codex said it.</summary>
    internal static string CodexShort(string m)
    {
        var url = CodexUrl().Match(m);
        if (m.Contains("stream disconnected", StringComparison.OrdinalIgnoreCase) || m.Contains("error sending request", StringComparison.OrdinalIgnoreCase)
            || m.Contains("waiting for network", StringComparison.OrdinalIgnoreCase))
            // CON-292: no address in the error: the server never answered: the network of this PC is the likely cause
            return url.Success ? $"cannot reach {url.Groups[1].Value} (is it running?)" : "cannot reach the model's server: check this PC's network, DNS, proxy or VPN";
        return m.Trim();
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"\(?(?:url \()?(https?://[^/\s)]+)")]
    private static partial System.Text.RegularExpressions.Regex CodexUrl();

    /// <summary>A line of Codex's own log on stderr (time, level, module), not a message for the owner.</summary>
    [System.Text.RegularExpressions.GeneratedRegex(@"\b(TRACE|DEBUG|INFO|WARN|ERROR)\s+[a-z_]+(::[a-z_]+)*:")]
    private static partial System.Text.RegularExpressions.Regex CodexLogLine();

    /// <summary>A photo as a file only this user reads, for one Codex turn; deleted when the turn ends.</summary>
    static string TempPhoto(string mime, byte[] data)
    {
        var path = Path.Combine(Path.GetTempPath(), $"dalan-photo-{Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8))}.{mime[6..]}");
        var opts = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows()) opts.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using (var f = new FileStream(path, opts)) f.Write(data);
        return path;
    }

    static void DeleteAll(IEnumerable<string> files)
    {
        foreach (var f in files)
            try { File.Delete(f); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    // CON-139: only failure events and the final diagnostic of a failed CLI can signal a quota rejection.
    static bool CodexLimit(string message) => Sessions.LimitText().IsMatch(message) ||
        message.Contains("usage_limit_reached", StringComparison.OrdinalIgnoreCase) ||
        message.Contains("insufficient_quota", StringComparison.OrdinalIgnoreCase);

    static DateTimeOffset? CodexReset(JsonObject error)
    {
        var stamp = error["resets_at"] ?? error["resetsAt"];
        if (stamp is not JsonValue v) return null;
        if (v.TryGetValue(out long seconds) && seconds > DateTimeOffset.Now.ToUnixTimeSeconds() && seconds <= DateTimeOffset.MaxValue.ToUnixTimeSeconds())
            return DateTimeOffset.FromUnixTimeSeconds(seconds);
        return v.TryGetValue(out string? iso) && DateTimeOffset.TryParse(iso, out var at) && at > DateTimeOffset.Now ? at : null;
    }

    void CodexRead(Process p, double t0, List<string> files, string account, bool gateway)
    {
        var errTask = p.StandardError.ReadToEndAsync();
        var reply = "";
        string? failed = null;
        var (quota, badSignIn, net) = (false, false, false);
        var (untouched, refused) = (gateway, false);
        long tokens = 0;
        DateTimeOffset? reset = null;
        string? line;
        while ((line = p.StandardOutput.ReadLine()) != null)
        {
            if (J.Obj(line) is not { } o) { untouched = false; continue; }
            if (gateway && !api && request == null) continue;  // late output after a cancellation
            var t = o.Str("type");
            // CON-572: any item (including a tool we do not display) or unknown event rules out a move.
            untouched &= t is "thread.started" or "turn.started" or "error" or "turn.failed";
            Progress();
            var item = o.O("item");
            var kind = item.Str("type") is { Length: > 0 } k ? k : item.Str("item_type");
            if (t == "turn.completed") tokens = o.O("usage").Long("input_tokens") + o.O("usage").Long("output_tokens");
            if (t == "thread.started" && o.Str("thread_id").Length > 0)
            {
                var key = CodexKey;
                Store.Update(d => ((JsonObject)d["codex_threads"]!)[key] = o.Str("thread_id"));
                // CON-296: a chat begun on Codex takes its thread as its session: listed, kept and resumed on Codex
                if (Sid == null && Fork == null && Sessions.Sid().IsMatch(o.Str("thread_id")))
                {
                    lock (Gate) Adopt(o.Str("thread_id"));
                    Emit(new JsonObject { ["t"] = "init", ["sid"] = Sid });
                }
            }
            else if (api && t.StartsWith("item.", StringComparison.Ordinal) && kind is not ("agent_message" or "assistant_message" or "reasoning" or "error"))
            {
                lock (Gate) ApiTool(kind);  // CON-510: a command, a file, a search, another agent
                try { p.Kill(true); } catch (InvalidOperationException) { }
                break;
            }
            else if (gateway && t == "item.completed" && kind is "agent_message" or "assistant_message")
            {
                reply = item.Str("text");
                lock (Gate) if (!Closed) ApiText(reply, "");
            }
            else if (t == "item.started" && kind == "command_execution")
            {
                edited = true;  // CON-115
                Emit(new JsonObject { ["t"] = "tool", ["id"] = item.Str("id"), ["name"] = "Bash", ["summary"] = Cut(item.Str("command"), 200), ["input"] = new JsonObject { ["command"] = item.Str("command") } });
            }
            else if (t == "item.completed" && kind == "command_execution")
            {
                if (!gateway) PrWatch.Scan(cfg, Sid, item.Str("aggregated_output"), MadeFor(MakesPr().IsMatch(item.Str("command"))));  // CON-92
                Emit(new JsonObject { ["t"] = "result", ["id"] = item.Str("id"), ["error"] = item.Long("exit_code") != 0, ["text"] = Cut(item.Str("aggregated_output"), 3000) });
            }
            else if (t == "item.completed" && kind == "file_change")
            {
                edited = true;  // CON-115
                var paths = string.Join(", ", item.A("changes").Select(c => c.Str("path")));
                Emit(new JsonObject { ["t"] = "tool", ["id"] = item.Str("id"), ["name"] = "Edit", ["summary"] = Cut(paths, 200), ["input"] = new JsonObject() });
                Emit(new JsonObject { ["t"] = "result", ["id"] = item.Str("id"), ["error"] = item.Str("status") == "failed", ["text"] = "" });
            }
            else if (t == "item.completed" && kind is "agent_message" or "assistant_message")
            {
                (reply, var proposed) = Memory.Take(item.Str("text"));
                (reply, var attached) = TakeAttachments(reply);  // CON-382
                Threads.Orders orders = new([], []);
                if (codexLead && Threads.MayLead(cfg, Project, Sid ?? parent))  // CON-311: as Claude's main session (CON-122, CON-145, CON-152)
                {
                    (reply, orders) = Threads.Take(reply);
                    orders = Threads.Route(Sid, orders);  // CON-324
                    if (orders.Any && Project != null && Sid != null && Threads.MainOf(cfg, Project) == null) Threads.SetMain(Project, Sid, "first hand");
                }
                else if (ThreadId != null)  // CON-125
                {
                    (reply, var q) = Threads.TakeAsk(reply);
                    asked |= q;
                    (reply, var end) = TaskEnd.Take(reply);
                    if (!attachmentReceipt || end.Said) ended = end;  // CON-478
                }
                reply = Files.HideWorkingPaths(TakeRunWords(reply));
                if (reply.Length > 0 && !attachmentReceipt) lastReply = reply;
                else if (reply.Length > 0 && refusalTold) retryReply = reply;  // CON-430
                if (ThreadId != null) marks += Threads.Marks(reply);
                PrWatch.Scan(cfg, Sid, reply);  // CON-92
                if (reply.Length > 0 || orders.Hands.Count > 0 || attached != null)
                    Emit(new JsonObject { ["t"] = "assistant", ["text"] = reply, ["files"] = attached,
                        ["threads"] = orders.Hands.Count > 0 ? new JsonArray(orders.Hands.Select(h => (JsonNode?)h.Title).ToArray()) : null });  // CON-143: the cards under it
                foreach (var rule in proposed) Propose(rule, "codex");
                if (orders.Any) HandOver(orders);
            }
            else if (t is "item.started" or "item.updated" or "item.completed" && kind == "todo_list")
            {
                if (ThreadId != null) Threads.Steps(ThreadId, item.A("items"), true);  // CON-161: Codex's plan
            }
            else if (t is "item.started" or "item.updated" && kind == "reasoning")
                Emit(new JsonObject { ["t"] = "activity", ["what"] = "thinking" });
            else if (t == "turn.failed" || (t == "error" && !o.Str("message").StartsWith("Reconnecting")))
            {
                // CON-280: one short line per failure (turn.failed repeats the error before it), then the turn ends
                var m = o.O("error").Str("message") is { Length: > 0 } em ? em : o.Str("message") is { Length: > 0 } om ? om : "failed";
                var hit = CodexLimit(m) || CodexLimit(o.O("error").Str("code")) || CodexLimit(o.O("error").Str("type"));
                quota |= hit;
                untouched &= hit;
                refused = hit && t == "turn.failed";
                if (quota) reset ??= CodexReset(o.O("error")) ?? CodexReset(o);
                if (apiCode.Length == 0) apiCode = quota ? "usage_limit" : TextOnly.CodeOf(m);
                badSignIn |= t == "turn.failed" && TextOnly.CodeOf(m) == "not_signed_in";  // CON-558: a warning on the way is no refusal
                net |= t == "turn.failed" && TextOnly.Cut(m);  // CON-620: an error before it may still be got over
                var said = $"Codex: {Cut(CodexShort(m), 400)}";
                if (said != failed) Emit(new JsonObject { ["t"] = "error", ["text"] = said });
                failed = said;
                if (t == "turn.failed") try { p.Kill(true); } catch (InvalidOperationException) { }
            }
        }
        p.WaitForExit();
        DeleteAll(files);  // before "done": the turn is over, so are its photos
        var code = p.ExitCode;
        // CON-280: a failure already shown is not shown again; else Codex's last own line, never its log lines
        string[] err = failed != null || !errTask.Wait(2000) ? [] : errTask.Result.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim()).Where(l => l.Length > 0 && !CodexLogLine().IsMatch(l)).TakeLast(1).Select(l => Cut(CodexShort(l), 400)).ToArray();
        quota |= code != 0 && err.Any(CodexLimit);
        badSignIn = !quota && (badSignIn || code != 0 && failed == null && err.Any(l => TextOnly.CodeOf(l) == "not_signed_in"));
        if (quota && !Closed) reset ??= CodexUsage.Of(cfg, account).Until;
        lock (Gate)
        {
            if (api) DropRun();
            if (badSignIn) SignInRefused("codex", account);
            else if (code == 0 && failed == null) AccountGate.Works("codex", account, Sessions.Now);
            if (quota) Limit(reset?.ToString("o"));
            offline = net && !quota && !badSignIn;
            if (turns.Count > 0 && turns[^1].Engine == "codex") turns[^1] = turns[^1] with { Reply = reply };
            codex = null;
            Busy = false;
            Sessions.RolloutsChanged();  // CON-313: its rollout file is listed and read at once
            lastTurn = Sessions.Now;  // CON-135: the reaper counts from the last turn
            Audit.Write("codex_turn", ("sid", Sid), ("account", CodexAccount), ("model", Model), ("code", code));
            Emit(new JsonObject { ["t"] = "done", ["subtype"] = "codex", ["error"] = code != 0 || failed != null, ["ms"] = (long)((Sessions.Now - t0) * 1000), ["text"] = code != 0 || failed != null ? string.Join("\n", err) : null, ["shown"] = failed != null });
            Emit(State(false));
            if (gateway)
            {
                signInRefused = offline = false;
                if (!api) Mode = cfg.MainMode;
                if (!api && edited) Plugins.AfterTurn(cfg, Cwd, Project);
                edited = false;
                if (failed != null || code == 0) ApiEnded(failed != null ? apiCode : "", untouched && refused);
                else ApiDied(quota ? "usage_limit" : TextOnly.CodeOf(string.Join("\n", err)));
                if (request == null) ReleaseHeld();
                p.Dispose();
                return;
            }
            if (edited) Plugins.AfterTurn(cfg, Cwd, Project);  // CON-115
            edited = false;
            var reason = failed == null ? $"Codex exited with code {code}"
                : failed.StartsWith("Codex: cannot reach", StringComparison.Ordinal) ? "Codex could not reach its server"
                : "Codex reported a turn error";
            if (code != 0 || failed != null || !FlushAttachmentResults())
            {
                ThreadTurnEnded(code != 0 || failed != null, reason, account, tokens);
                MainTurnOver(code != 0 || failed != null);
                signInRefused = false;
                if (ThreadId == null && Sid is { } own && Resume.Offline(own) && !Offline(own)) Resume.Clear(own);
                offline = false;
                if (quota && ThreadId == null) ThreadPool.QueueUserWorkItem(_ => MoveOnLimit());  // CON-420
                FlushTells();  // CON-94
            }
        }
        p.Dispose();
    }

    /// <summary>End the session (⏻ on the page, or Claude asked to), archived too when asked; the pages go to Sessions.</summary>
    void End(bool archive, string by = "owner")
    {
        if (archive && Sid != null)
        {
            Sessions.SetArchived(Sid, true);
            Audit.Write("session_archived", ("user", by), ("sid", Sid));
        }
        if (Sid != null) Resume.Clear(Sid);  // CON-228: the owner ended it: nothing resumes it
        if (ThreadId != null && by == "owner") Threads.Ended(ThreadId);  // CON-446
        Close($"ended by {by}");
        Emit(new JsonObject { ["t"] = "ended", ["archived"] = archive && Sid != null, ["by"] = by });
    }

    public void Close(string why = "closed")
    {
        lock (Gate)
        {
            if (Closed) return;
            MainClosed(why);
            if (request is { } r && why != "server stopped")  // CON-507; a stop of the console leaves it to Gateway.Recover (CON-514)
                Gateway.Ended(r.Id, why.StartsWith("start failed:", StringComparison.Ordinal) ? apiCode.Length > 0 ? apiCode : "engine_error" : "cancelled_by_owner", "", null);
            request = null;
            Closed = true;
            DenyAll("The web console closed this session.", "close");
            if (codex != null) try { codex.Kill(true); } catch (InvalidOperationException) { }
            Stop();
            release?.Dispose();
            var stays = why == "server stopped" || why.StartsWith("start failed:", StringComparison.Ordinal);  // CON-616: the store keeps them
            if (held.Count(m => !stays || !m.Kept) is > 0 and var dropped) Audit.Write("prompt_held_dropped", ("sid", Sid), ("count", dropped), ("why", why));  // CON-277
            held.Clear();
            if (!stays) SaveHeld();
        }
        lock (Live) Live.Remove(this);
        if (Sid != null)
        {
            lock (All) if (All.TryGetValue(Sid, out var c) && c == this) All.Remove(Sid);
            Sessions.Release(Sid);
        }
        Audit.Write("chat_closed", ("sid", Sid), ("why", why));
        Emit(new JsonObject { ["t"] = "closed", ["why"] = why });
        if (ThreadId is { } tid && !why.StartsWith("start failed:", StringComparison.Ordinal)) Threads.StopTask(tid, lease);  // CON-140: its card follows at once
    }

    // ---- open / registry ------------------------------------------------------------------------------------------------
    /// <summary>The session's chat (an open one joined, or a new one): (chat, "") or (null, why not). fork: a copy of
    /// sid under a new id (for a session busy on the PC). project: a new session's project (it starts in cwd when that
    /// is one of its folders, else in its first folder); an old session keeps its own.</summary>
    public static (Chat?, string) Open(Cfg cfg, string? sid, string account, string codexAccount, string? cwd, string who, JsonObject setup, bool fork, string? project, string? thread = null, ApiRequest? request = null)
    {
        Chat? c;
        string why;
        bool made;
        // CON-621: two that open one session at once get one chat; the second was refused before, and its message was lost
        lock (sid == null || fork ? new object() : Opening)
            (c, why) = Make(cfg, sid, account, codexAccount, cwd, who, setup, fork, project, thread, request, out made);
        if (c == null || !made) return (c, why);
        Audit.Write("chat_opened", ("sid", c.Sid ?? "(new)"), ("cwd", c.Cwd), ("project", c.Project), ("account", c.Account), ("who", who), ("fork_of", c.Fork ?? c.copyOf));
        // Start a project engine in Send, after the request can stop the chat and its children.
        if (request != null && !c.api) return (c, "");
        if (c.Engine != "claude" || Sessions.NeedsClaudeCarry(c.Sid)) c.Emit(c.State(false));
        else
        {
            try { lock (c.Gate) if (!c.Running) c.Start(); }  // who joined it may have sent a message already
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException)
            {
                c.apiCode = TextOnly.CodeOf(ex);
                c.Close($"start failed: {ex.Message}");
                return (null, $"cannot start claude: {ex.Message}");
            }
        }
        if (c.HasHeld) c.ReleaseHeld();
        return (c, "");
    }

    static readonly object Opening = new();

    /// <summary>The open chat of this session, or a new one in the list (made), not started yet.</summary>
    static (Chat?, string) Make(Cfg cfg, string? sid, string account, string codexAccount, string? cwd, string who, JsonObject setup, bool fork, string? project, string? thread, ApiRequest? request, out bool made)
    {
        made = false;
        if (sid != null && !fork) sid = Sessions.Latest(sid);  // CON-137: a carried session opens its newest id
        if (sid != null && !fork && OpenOrMoving(sid) is { } open) return (open, "");
        string? source = null;
        if (sid != null && fork)
        {
            var s = Sessions.Find(cfg, sid);
            if (s == null || !s.Bool("allowed") || !Directory.Exists(s.Str("cwd"))) return (null, "no such session in the allowed workspace folders");
            (source, sid, cwd, project) = (sid, null, s.Str("cwd"), s.Str("project"));
            if (IsApi(source, cwd))  // CON-515: a copy is on the engine and the model of the first, and text only like it
                (setup["engine"], setup["model"], setup["effort"]) = (Sessions.EngineOf(source), Sessions.ModelOf(source) ?? "default", Sessions.EffortOf(source) ?? "default");
        }
        if (sid != null)
        {
            var s = Sessions.Find(cfg, sid);
            if (s == null) return (null, "no such session");
            if (!s.Bool("allowed"))
            {
                Audit.Write("session_refused", ("sid", sid), ("cwd", s.Str("cwd")), ("why", "outside workspaces"));
                return (null, $"{s.Str("cwd")} is outside the allowed workspace folders");
            }
            if (Cfg.IsGeneral(s.Str("cwd")) || Cfg.IsApi(s.Str("cwd"))) Directory.CreateDirectory(s.Str("cwd"));  // CON-198: a general chat needs no folder of the owner's
            if (!Directory.Exists(s.Str("cwd"))) return (null, $"the folder {s.Str("cwd")} no longer exists");
            if (Term.HasSession(sid)) return (null, "open in the console's terminal tab");
            var why = Sessions.Acquire(cfg, sid, "chat");
            if (why.Length > 0)
            {
                Audit.Write("session_locked", ("sid", sid), ("why", why));
                return (null, why);
            }
            (cwd, project) = (s.Str("cwd"), s.Str("project"));
            account = Sessions.AccountOf(sid) ?? account;  // CON-32: it reopens on the account it last ran on
            codexAccount = CodexAccounts.Of(sid) ?? codexAccount;  // CON-64: and on its Codex account
            // CON-97: reopen on its own engine, ignoring a model from the other engine.
            var engine = Sessions.EngineOf(sid);
            if (setup.Str("engine") != engine) setup["model"] = "default";
            setup["engine"] = engine;
            setup["effort"] = Sessions.EffortOf(sid) ?? "default";  // CON-353: never another chat’s choice
            if (Sessions.ModelOf(sid) is { } own) setup["model"] = own;  // CON-133: and on its own model, not the page's default
            if (Threads.OfSid(sid) != null) setup["mode"] = cfg.ThreadMode;  // CON-204: a thread always runs on the thread permissions
        }
        else if (source == null)
        {
            var p = cfg.Projects().FirstOrDefault(x => x.Name == project);
            if (request != null && project != null && (p == null || cwd == null || !p.Folders.Contains(cwd) || Policy.Real(cwd) != cwd))
                return (null, "the project folder changed");
            if (p != null && !(cwd != null && Policy.Inside(cwd, p.Folders))) cwd = p.Folders[0];
            if (p == null && Cfg.IsGeneral(cwd)) cwd = Cfg.ChatsDir();  // CON-181: a general chat, in the console's own chats folder
            if (string.IsNullOrEmpty(cwd) || !Policy.Inside(cwd, cfg.Allowed()) || !Directory.Exists(cwd) || Cfg.IsApi(cwd) != (request != null && project == null)) return (null, "pick a folder inside the allowed workspaces");
            cwd = Policy.Real(cwd);
        }
        project = cfg.ProjectOf(cwd, project)?.Name;
        if (!Modes.Contains(setup.Str("mode"))) setup["mode"] = cfg.MainMode;  // CON-251: opened by the console itself: the PC's permissions
        // CON-291: the model decides the engine (a project's GPT thread model runs on Codex, on the thread's Codex account)
        var model0 = setup.Str("model") is { Length: > 0 } m ? m : "default";
        if (sid == null && request == null && Accounts.IsOff(cfg, model0)) model0 = "default";  // CON-297: a new chat or thread never starts on a model that is off
        var engine0 = Accounts.EngineOf(cfg, model0, setup.Str("engine") is { Length: > 0 } e ? e : "claude");
        if (request != null && project != null && (engine0 != setup.Str("engine") || !cfg.GatewayProjects() || !cfg.SupportsProject(engine0)))
            return (null, "the project engine or mode changed");
        var effort0 = setup.Str("effort", "default");  // CON-142: no default effort; a thread brings its main chat's (CON-375)
        var tid = thread ?? (source == null ? Threads.OfSid(sid) : null);  // CON-125: a thread stays a thread
        effort0 = Accounts.EffortFor(engine0, model0, effort0);
        if (tid == null && request == null)
        {
            (model0, effort0) = Routing.MainSetup(cfg, engine0, model0, effort0, engine0 == "codex" ? codexAccount : account);  // CON-419: a main session has no "default"
            Sessions.SetModel(sid, model0, effort0);  // and an old kept one is replaced
        }
        var c = new Chat(cfg, cwd!, account, codexAccount, sid, who, engine0, model0, effort0,
            setup.Str("mode") is { Length: > 0 } md ? md : "default", project) { Fork = source, ThreadId = tid };
        if (request != null && project != null)
            (c.request, c.apiName, c.apiTitle) = (request, request.Name, request.Title);
        else if (request != null || Cfg.IsApi(cwd) || ApiOf(sid ?? source) != null &&
            (project == null || Store.Doc.O("session_projects").Str((sid ?? source)!) != project))
        {
            (c.api, c.apiName, c.request, c.apiSystem, c.apiTitle) = (true, request?.Name ?? ApiOf(sid ?? source) ?? "", request, request?.System, request?.Title);
            if (source != null && c.Engine == "codex") (c.copyOf, c.Fork) = (source, null);  // Codex has no copy of a session: its words come along
        }
        // CON-314: a main session opened again keeps its kept limit, so a switch to another account still goes on (CON-101)
        if (sid != null && c.ThreadId == null && Resume.PausedUntil(sid) is { } until)
            c.Limit(until.Length > 0 ? until : c.Engine == "codex" ? null : Usage.FullResetOf(account));
        // Restore before publishing the chat: a reconnect may immediately retry an unacknowledged message.
        c.RestoreHeld();
        if (sid != null) lock (All) All[sid] = c;
        made = true;
        return (c, "");
    }

    /// <summary>CON-493: a new chat's page gives it a name until it has its session id: a page of the same user that comes back
    /// with that name (its line dropped) joins the open chat; any other name opens one.</summary>
    public static (Chat?, string) OpenNamed(string name, string who, Func<(Chat?, string)> open)
    {
        lock (Naming)
        {
            lock (Live) if (Live.FirstOrDefault(c => c.pageName == name && c.Who == who && !c.Closed) is { } mine) return (mine, "");
            var (chat, why) = open();
            if (chat != null) chat.pageName = name;
            return (chat, why);
        }
    }

    public static List<Chat> Open() { lock (All) return All.Values.ToList(); }

    /// <summary>CON-168: a project was renamed: its open chats carry the new name.</summary>
    public static void Renamed(string from, string to)
    {
        lock (All) foreach (var c in All.Values.Where(c => c.Project == from)) c.Project = to;
    }

    /// <summary>CON-137: the open chat that goes on from this session while the new one has no id or no transcript yet: opening
    /// the old one now would make two chats of one.</summary>
    public static Chat? OpenOrMoving(string sid)
    {
        if (OpenOf(sid) is { } open) return open;
        List<Chat> live;
        lock (Live) live = Live.ToList();
        return live.Find(c => !c.Closed && Sessions.Chain(c.parent).Contains(sid));
    }

    /// <summary>CON-140: the open chat of a session, or null.</summary>
    public static Chat? OpenOf(string sid)
    {
        lock (All) return All.TryGetValue(sid, out var c) && !c.Closed ? c : null;
    }

    /// <summary>Close chats nobody has watched or used for IdleClose seconds (a dropped phone gets that long to come
    /// back; CON-135: a thread nobody watches counts from its last turn, so the compactor gets its warm minutes).</summary>
    public static void Reaper()
    {
        while (true)
        {
            Thread.Sleep(60000);
            List<Chat> live;
            lock (Live) live = Live.ToList();
            foreach (var c in live.Where(c => Idle.Unused(c.Watched, c.Busy || c.HasPending || c.HasHeld, c.Seen, c.lastTurn, Sessions.Now, IdleClose)))
                if (!Threads.NeedsProcess(c.ThreadId)) c.Close("idle");  // CON-479: its background task runs in it
            Term.Reap();
            Files.Prune(Cfg.Load());  // CON-381: expire files even when nobody uploads a new one
        }
    }
}
