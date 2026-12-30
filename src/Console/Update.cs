using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-53: one step of ⚙︎ Check for update, as the page shows it on the button: checking, downloading (with its
/// percent, -1 when unknown), verifying, ready (the agent restarts into <see cref="To"/>), waiting (CON-67: downloaded,
/// the restart waits for an idle console), current or failed.</summary>
public sealed record UpdateStep(string State, string From = "", string To = "", int Percent = -1, string Error = "")
{
    public JsonObject Json() => new() { ["state"] = State, ["from"] = From, ["to"] = To, ["percent"] = Percent, ["error"] = Error };
}

/// <summary>CON-53: the page's update run. The agent gives the work (<see cref="ConsoleCommand.Update"/>, only under its
/// launcher); one run at a time; the page reads its state with GET /api/update.</summary>
static class Updates
{
    static readonly object Gate = new();
    static UpdateStep last = new("idle");
    static bool running, auto;  // auto (CON-67): the timer started this run, so its restart waits for an idle console

    public static UpdateStep Last { get { lock (Gate) return last; } }

    /// <summary>CON-67: true once this process serves the console (only then its idle state counts).</summary>
    public static bool Serving { get; set; }

    /// <summary>Starts a run unless one runs. False when there is no work (`dalan console serve` by hand). The owner's press
    /// while a downloaded update waits for an idle console (CON-67) installs it at once.</summary>
    public static bool Start(string user, bool byTimer = false)
    {
        if (ConsoleCommand.Update is not { } work) return false;
        lock (Gate)
        {
            if (running)
            {
                if (!byTimer && auto) { auto = false; if (last.State == "waiting") last = last with { State = "ready" }; }
                return true;
            }
            (running, auto) = (true, byTimer);
            last = new("checking", Api.Version);
        }
        Audit.Write("update_started", ("user", user));
        _ = Task.Run(async () =>
        {
            UpdateStep end;
            try { end = await work(step => { lock (Gate) last = step; }); }
            catch (Exception e) { end = new("failed", Api.Version, Error: e.Message); }
            lock (Gate)
            {
                last = auto && end.State == "ready" ? end with { State = "waiting" } : end;
                running = end.State == "ready";  // ready: the agent restarts, so no second run
            }
            Audit.Write("update", ("user", user), ("state", end.State), ("from", end.From), ("to", end.To), ("error", end.Error));
        });
        return true;
    }

    /// <summary>CON-67: the agent calls it before it exits into a new version: a run of the timer waits until the
    /// console is idle (or the owner presses the button); the owner's own run goes at once.</summary>
    public static async Task BeforeExit()
    {
        var checkedAt = 0L;
        while (true)
        {
            lock (Gate) if (!auto) break;
            if (Environment.TickCount64 - checkedAt >= 30000)
            {
                checkedAt = Environment.TickCount64;
                if (MayRestart()) break;
            }
            await Task.Delay(1000);
        }
        lock (Gate) if (last.State == "waiting") last = last with { State = "ready" };
    }

    /// <summary>CON-67: may the agent restart into a new version by itself now? Always when it serves no console; else
    /// only with Automatic update on and an idle console.</summary>
    public static bool MayRestart()
    {
        if (!Serving) return true;
        var cfg = Cfg.Load();
        return cfg.AutoUpdate && Idle.Why(cfg).Length == 0;
    }

    /// <summary>CON-67: every minute; with Automatic update on, a check every auto_update_check seconds, only when idle.
    /// The first comes five minutes after the start.</summary>
    public static void Timer()
    {
        var next = Environment.TickCount64 + 300_000;
        while (true)
        {
            Thread.Sleep(60_000);
            try
            {
                var cfg = Cfg.Load();
                if (ConsoleCommand.Update == null || !cfg.AutoUpdate || Environment.TickCount64 < next) continue;
                lock (Gate) if (running) continue;
                if (Idle.Why(cfg).Length > 0) continue;
                next = Environment.TickCount64 + cfg.AutoUpdateCheck * 1000;
                Start("auto", byTimer: true);
            }
            catch (Exception e) when (e is IOException or InvalidDataException) { Health.Error($"auto update: {e.Message}"); }
        }
    }
}

/// <summary>CON-67: is the console idle, so a restart into a new version stops nobody's work?</summary>
public static class Idle
{
    static long used = Environment.TickCount64;

    /// <summary>The owner used the page or a terminal, or a Claude or Codex terminal printed something.</summary>
    public static void Touch() => Interlocked.Exchange(ref used, Environment.TickCount64);

    static TimeSpan SinceUse => TimeSpan.FromMilliseconds(Environment.TickCount64 - Interlocked.Read(ref used));

    /// <summary>"" when idle, else why not. A PC session's state counts unless it is idle or ended. CON-134: a thread at
    /// work keeps its main session (which only waits for it) and so the console busy.</summary>
    public static string Why(bool chatWorking, bool threadWorking, TimeSpan sinceUse, TimeSpan quiet, Func<IEnumerable<string>> pcStates)
    {
        if (sinceUse < quiet) return "used in the last minutes";
        if (chatWorking) return "a chat is working or waits for an answer";
        if (threadWorking) return "a thread is working for its main session";
        // asked last: `claude agents` starts a process
        if (pcStates().Any(s => s is not ("" or "idle" or "stopped" or "exited" or "done"))) return "a Claude session on the PC is busy";
        return "";
    }

    internal static string Why(Cfg cfg) => Gateway.Running > 0 ? "a request of the AI Gateway runs" : Why(Chat.AnyWorking() || OwnerTasks.Rewriting, Threads.Working(), SinceUse,
        TimeSpan.FromSeconds(cfg.AutoUpdateQuiet),
        () => Sessions.Running(cfg).Values.Select(s => s.Str("status") is { Length: > 0 } st ? st : s.Str("state")));

    /// <summary>CON-134: what in the console's own chats and threads works now ("" when nothing), for GET /api/state.</summary>
    internal static string Work() => Why(Chat.AnyWorking() || OwnerTasks.Rewriting, Threads.Working(), TimeSpan.MaxValue, TimeSpan.Zero, () => []);

    /// <summary>CON-135: may an open chat be closed? Not while watched, answering or waiting; else after `after` seconds
    /// from the later of the last look and the last turn.</summary>
    public static bool Unused(bool watched, bool working, double seen, double lastTurn, double now, double after) =>
        !watched && !working && now - Math.Max(seen, lastTurn) > after;
}
