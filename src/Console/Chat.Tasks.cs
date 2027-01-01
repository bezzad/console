using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-584..CON-589: a main session's chat and the runs of the owner's tasks: it takes the message of a run when it is free, and
/// says when a turn begins and how it ends.</summary>
sealed partial class Chat
{
    int handing;            // answers whose work goes to threads this moment
    bool mainTurn;          // a turn of this main session runs: its end is news
    bool ownerStop;         // the owner stopped it
    bool cut;               // a limit or the network cut the last turn: the next one goes on with it
    string startRun = "", nextRun = "";  // the run this turn starts: its threads belong to it
    readonly List<OwnerTaskRules.Word> runWords = new();

    /// <summary>`owner`: by a message of the owner, not of the console or by itself.</summary>
    void MainTurnStarted(bool owner)
    {
        if (ThreadId != null || GatewayTurn) return;
        startRun = nextRun.Length > 0 ? nextRun : cut ? startRun : "";
        (mainTurn, ownerStop, cut, nextRun, lastReply) = (true, false, false, "", "");
        runWords.Clear();
        OwnerTasks.Tell(new(Sid, parent, false, owner));
    }

    /// <summary>A limit is no error: the turn goes on after the reset, or on another account. So does one the network cut (CON-623).</summary>
    void MainTurnOver(bool error)
    {
        if (!mainTurn) return;
        mainTurn = false;
        cut = LimitHere || Offline(Sid);
        OwnerTasks.Tell(new(Sid, parent, true, false, runWords.ToList(), lastReply, error && !cut && !ownerStop, ownerStop));
        runWords.Clear();
    }

    /// <summary>The chat closes (under its lock): by the owner, or in the middle of a turn. A stop of the console is judged after its start.</summary>
    void MainClosed(string why)
    {
        if (ThreadId != null || GatewayTurn || why == "server stopped") return;
        if (why is "closed by owner" or "ended by owner") (mainTurn, ownerStop) = (true, true);
        MainTurnOver(true);
    }

    /// <summary>The reply without its lines about runs; only a main session's count.</summary>
    string TakeRunWords(string text)
    {
        (text, var words) = OwnerTaskRules.Take(text);
        if (ThreadId == null) runWords.AddRange(words);
        return text;
    }

    /// <summary>The work of an answer goes to its threads, never under this chat's lock.</summary>
    void HandOver(Threads.Orders orders)
    {
        var run = startRun;
        Interlocked.Increment(ref handing);
        ThreadPool.QueueUserWorkItem(_ =>
        {
            try { Threads.Hand(cfg, this, orders, run); }
            finally
            {
                Interlocked.Decrement(ref handing);
                OwnerTasks.Poke();
            }
        });
    }

    /// <summary>CON-584: the message of a run, only when this chat is free. `commit` saves that it goes, just before it does. "" when it
    /// was sent, `not_sent` when nothing arrived, else why it must wait.</summary>
    public string Deliver(string run, string text, Func<bool> commit)
    {
        lock (Gate)
        {
            if (Closed) return "main_busy";
            if (!Busy && nextSetup is { } next) Configure(next);
            MoveIfNear();  // CON-420
            if (SuspendedWhy().Length > 0) return "account";
            if (IsLimited) return "limit";
            if (Occupied || Resume.Offline(Sid ?? "")) return "main_busy";
            if (!commit()) return "main_busy";
            nextRun = run;
            var sent = Send(text, [], "console");
            nextRun = "";
            return sent ? "" : "not_sent";
        }
    }

    /// <summary>It answers, or a message or a switch waits for it.</summary>
    bool Occupied => Busy || pending.Count > 0 || clearAt > 0 || nextAccount != null || tells.Count > 0 || held.Count > 0 || afterClear.Count > 0 || Volatile.Read(ref handing) > 0;

    /// <summary>The main session `sid` now: its open chat, also while it is carried to a new session (CON-101).</summary>
    public static (bool Open, bool Handing, bool Busy, bool Limited, string Ask) Lead(string sid)
    {
        List<Chat> open;
        lock (Live) open = Live.Where(c => !c.Closed && c.ThreadId == null && (c.Sid == sid || c.parent == sid)).ToList();
        foreach (var c in open)
            lock (c.Gate)
                if (!c.Closed) return (true, Volatile.Read(ref c.handing) > 0, c.Occupied, c.IsLimited, c.Asked());
        return (false, false, false, false, "");
    }

    /// <summary>What the open chat of a session waits for from the owner: its questions, or the tool that needs a permission; else "".</summary>
    public static string AskOf(string sid)
    {
        if (sid.Length == 0 || OpenOf(Sessions.Latest(sid)) is not { } c) return "";
        lock (c.Gate) return c.Asked();
    }

    string Asked() => pending.Values.FirstOrDefault() is not { } p ? ""
        : p.Str("tool") == AskTool ? string.Join("\n", p["input"].A("questions").Select(q => q.Str("question")))
        : $"{p.Str("tool")}: {Sessions.ShortInput(p["input"])}";
}
