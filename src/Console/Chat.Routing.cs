using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-420: where a main session goes when its account is near or at the limit. Pure: the accounts' kept numbers, the
/// models and the time are given.</summary>
public static class MainMove
{
    /// <summary>The percent used of an account's fullest window whose reset has not passed; 0 when nothing is known.</summary>
    public static double Used(JsonObject data, DateTimeOffset now) => Usage.Windows.Select(k => data.O(k))
        .Where(w => w["used"] is JsonValue && !(DateTimeOffset.TryParse(w.Str("resets_at"), out var at) && at <= now))
        .Select(w => w.Num("used")).DefaultIfEmpty(0).Max();

    /// <summary>The roomiest other account of the same engine with the same model, else the other engine's first strong model
    /// on its roomiest account, else null. Only fresh numbers under `limit` percent are room. Never a weaker tier.</summary>
    public static (QuotaAccount Account, string Model)? Target(IReadOnlyList<QuotaAccount> accounts, IReadOnlyList<ModelInfo> catalog,
        QuotaPolicy policy, DateTimeOffset now, string engine, string account, string model, double limit)
    {
        var ready = accounts.Where(a => a.Auto && a.Key != engine + "/" + account && policy.Read(a.Data, now).Band is not ("full" or "unknown") && Used(a.Data, now) < limit)
            .OrderBy(a => Used(a.Data, now)).ThenBy(a => a.Name, StringComparer.Ordinal).ToList();
        if (ready.FirstOrDefault(a => a.Engine == engine && (model == "default" || a.Offers(new(model, engine, "")))) is { } same) return (same, model);
        foreach (var strong in catalog.Where(m => m.Tier == 3 && !m.Free && m.Engine != engine).OrderBy(m => m.Order))
            if (ready.FirstOrDefault(a => a.Offers(new(strong.Id, strong.Engine, ""))) is { } other) return (other, strong.Id);
        return null;
    }
}

/// <summary>CON-409, CON-420: what a chat keeps for the routing of threads, and the main session's move near or at a limit.</summary>
sealed partial class Chat
{
    string lease = "";   // the dispatch of the thread task this turn belongs to ("" for the owner's own turn)
    string marks = "";   // the console markers ([[console:tdd]], [[console:blocked]]) of this turn
    bool stay;           // CON-420: the owner's own pick wins: no move from it until the account has room again or cuts a turn

    /// <summary>CON-420: the project's main session, on an account with a usage limit.</summary>
    bool CanMove => !Closed && !Busy && clearAt == 0 && ThreadId == null && Project != null && nextAccount == null && SuspendedWhy().Length == 0
        && !Chosen.StartsWith(Accounts.Local, StringComparison.Ordinal) && !Accounts.IsFree(Chosen)
        && (Sid ?? parent) is { } me && Threads.MainOf(cfg, Project) == me;

    /// <summary>The numbers of every account as they are kept now (no read waits here: it runs under the chat's lock).</summary>
    static (int Limit, QuotaPool Pool, List<ModelInfo> Models) MoveNumbers()
    {
        var latest = Cfg.Load();
        var models = Routing.Catalog(latest, localModels: false);
        return ((int)latest.Raw.Long("main_limit_switch"), QuotaPool.Snapshot(latest, models), models);
    }

    bool Near(QuotaPool pool, int limit) =>
        pool.Accounts.FirstOrDefault(a => a.Key == Engine + "/" + (Engine == "codex" ? CodexAccount : Account)) is { } mine
        && MainMove.Used(mine.Data, DateTimeOffset.Now) >= limit;

    /// <summary>CON-420: before a turn (the owner's or the console's): a main session whose account is near or at its limit goes
    /// to another one first. Never per turn: with room, nothing changes. True when the move began a turn (a compact, or the cut
    /// one going on).</summary>
    bool MoveIfNear()
    {
        if (!CanMove || Cfg.Load().Raw.Long("main_limit_switch") == 0) return false;  // off: no account is read either
        if (nextSetup is { } next) Configure(next);  // CON-104: the pick made while it answered is what may move
        var (limit, pool, models) = MoveNumbers();
        var near = Near(pool, limit);
        if (!near && !IsLimited) stay = false;
        else if (!stay) Move(limit, pool, models);
        return Busy;
    }

    /// <summary>CON-420: after a turn the limit cut: fresh numbers first (off this chat's lock), then the move; the cut turn goes on there.</summary>
    void MoveOnLimit()
    {
        try
        {
            var latest = Cfg.Load();
            if (latest.Raw.Long("main_limit_switch") == 0) return;
            lock (Gate) if (!CanMove || !IsLimited) return;
            Usage.All(latest, fresh: true);
            CodexUsage.All(latest, fresh: true);
            lock (Gate)
            {
                if (!CanMove || !IsLimited) return;
                if (nextSetup is { } next) Configure(next);
                var (limit, pool, models) = MoveNumbers();
                if (IsLimited) Move(limit, pool, models);
            }
        }
        catch (Exception e) { Health.Error($"main move: {e.GetType().Name}: {e.Message}"); }
    }

    void Move(int limit, QuotaPool pool, List<ModelInfo> models)
    {
        if (MainMove.Target(pool.Accounts, models, pool.Policy, DateTimeOffset.Now, Engine, Engine == "codex" ? CodexAccount : Account, Model, limit) is not { } to) return;
        stay = false;
        if (to.Account.Engine == "claude" && Engine == "claude") { SwitchAccount(to.Account.Name, "limit"); return; }  // compact, carry and resume as by hand (CON-100, CON-101)
        var cut = IsLimited;
        var old = Sid;
        if (to.Account.Engine != Engine) Configure(new JsonObject { ["engine"] = to.Account.Engine, ["model"] = to.Model });
        if (Engine == "codex") SwitchCodexAccount(to.Account.Name, "limit");
        else SwitchAccount(to.Account.Name, "main_engine");
        Moved(cut);
        if (old != null) Resume.Clear(old);
        if (cut) Send(ResumeText, []);
        if (HasHeld) ReleaseHeld();
    }

    /// <summary>CON-420: say it in the chat, and keep it for the history.</summary>
    void Moved(bool cut)
    {
        var (sid, account, why) = (Sid ?? parent, Engine == "codex" ? CodexAccount : Account, cut ? "limit" : "near");
        var line = new JsonObject { ["engine"] = Engine, ["account"] = account, ["model"] = Model, ["why"] = why, ["at"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds() };
        Audit.Write("main_moved", ("sid", sid), ("engine", Engine), ("account", account), ("model", Model), ("why", why));
        if (sid != null) Sessions.AddMove(sid, (JsonObject)line.DeepClone());
        line["t"] = "moved";
        Emit(line);
    }
}
