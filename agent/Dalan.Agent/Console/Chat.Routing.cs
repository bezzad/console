namespace Dalan.WebConsole;

/// <summary>CON-409, CON-416: what a chat keeps for the routing of threads and for its own planning turns.</summary>
sealed partial class Chat
{
    string lease = "";   // the dispatch of the thread task this turn belongs to ("" for the owner's own turn)
    string marks = "";   // the console markers ([[console:tdd]], [[console:blocked]]) of this turn
    Candidate? planning; // CON-416: the model and effort this main session runs for now, without its saved pick
    int planningTier;

    /// <summary>CON-416: a main session on the default model and effort plans a turn on a model of its own engine that fits
    /// the turn's size: cheap for a short line, strong for critical design work. The owner's pick is never changed, and an
    /// explicit pick (any model or effort but default) always runs. A running Claude starts again (with --resume) only to go
    /// up a tier, never down, so a chat is not restarted at each message. Only the project's recorded main session plans:
    /// a new chat runs its first turn as picked.</summary>
    void PlanTurn(string text, string? from)
    {
        if (ThreadId != null || Project == null || from != null || text.StartsWith('/')) return;  // a console message or a command keeps it
        Candidate? next = null;
        var tier = 0;
        var latest = Cfg.Load();
        if (Model == "default" && Effort == "default" && latest.Raw.Bool("route_auto") && latest.Raw.Bool("route_planning")
            && (Sid ?? parent) is { } me && Threads.MainOf(cfg, Project) == me)
        {
            var spec = Routing.Planning(text, (int)latest.Raw.Long("route_plan_short"), (int)latest.Raw.Long("route_plan_long")) with { Engine = Engine };
            var catalog = Routing.Catalog(latest, localModels: false);
            var offered = Engine == "codex" ? CodexAccounts.Offered(null, CodexAccount) : [];
            next = Routing.Decide(spec, catalog.Where(m => !m.Free).ToList(), Routing.RulesFor(latest, Project)).Candidates
                .FirstOrDefault(c => offered.Count == 0 || offered.Contains(c.Model));
            tier = next == null ? 0 : catalog.First(m => m.Id == next.Model && m.Engine == next.Engine).Tier;
        }
        if (planning == next) return;
        if (Running && Engine == "claude")
        {
            if (next != null && planning != null && tier <= planningTier) return;  // keep the warm process on its model
            Stop();
        }
        (planning, planningTier) = (next, tier);
        if (next != null) Audit.Write("main_planning", ("sid", Sid), ("engine", next.Engine), ("model", next.Model), ("effort", next.Effort));
    }
}
