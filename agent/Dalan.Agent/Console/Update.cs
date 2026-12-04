using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-53: one step of ⚙︎ Check for update, as the page shows it on the button: checking, downloading (with its
/// percent, -1 when unknown), verifying, ready (the agent restarts into <see cref="To"/>), current or failed.</summary>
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
    static bool running;

    public static UpdateStep Last { get { lock (Gate) return last; } }

    /// <summary>Starts a run unless one runs. False when there is no work (`dalan console serve` by hand).</summary>
    public static bool Start(string user)
    {
        if (ConsoleCommand.Update is not { } work) return false;
        lock (Gate)
        {
            if (running) return true;
            running = true;
            last = new("checking", Api.Version);
        }
        Audit.Write("update_started", ("user", user));
        _ = Task.Run(async () =>
        {
            UpdateStep end;
            try { end = await work(step => { lock (Gate) last = step; }); }
            catch (Exception e) { end = new("failed", Api.Version, Error: e.Message); }
            lock (Gate) { last = end; running = end.State == "ready"; }  // ready: the agent restarts, so no second run
            Audit.Write("update", ("user", user), ("state", end.State), ("from", end.From), ("to", end.To), ("error", end.Error));
        });
        return true;
    }
}
