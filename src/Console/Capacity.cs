using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-404: an account's band (full, low, mid, high or unknown), its room in percent and the earliest known reset.</summary>
public sealed record QuotaBand(string Band, double Room, DateTimeOffset? Reset = null);

/// <summary>CON-404, CON-405: the bands and the number of places, from the settings (rule 4). Pure: the time and the
/// numbers are given, so tests use a fake clock and fake quota.</summary>
public sealed record QuotaPolicy(int Fresh, int Low, int High, int Margin, int Unknown, int Many, int Two, int OneHigh)
{
    internal static QuotaPolicy Of(Cfg cfg)
    {
        int Value(string key) => (int)cfg.Raw.Long(key);
        return new(Value("quota_fresh"), Value("quota_low"), Value("quota_high"), Value("quota_hysteresis"),
            Value("quota_unknown_slots"), Value("slots_many"), Value("slots_two"), Value("slots_one_high"));
    }

    /// <summary>The band of one account from its kept numbers (as <see cref="Usage.Judge"/> reads them: a window with no reset
    /// time is known; a full window needs a reset in the future). Numbers older than `Fresh` seconds, stale or failed are
    /// unknown, never room. `previous` is the last band, for the hysteresis.</summary>
    public QuotaBand Read(JsonObject data, DateTimeOffset now, string previous = "")
    {
        if (data.ContainsKey("error") || Usage.Old(data)) return new("unknown", 0);
        if (!DateTimeOffset.TryParse(data.ContainsKey("seen") ? data.Str("seen") : data.Str("at"), out var at) || at > now.AddMinutes(1) || now - at > TimeSpan.FromSeconds(Fresh))
            return new("unknown", 0);
        var room = 100d;
        var known = 0;
        DateTimeOffset? reset = null, full = null;
        foreach (var key in Usage.Windows)
        {
            if (data.O(key) is not { } w || w["used"] is not JsonValue) continue;
            var used = Math.Clamp(w.Num("used"), 0, 100);
            var end = DateTimeOffset.TryParse(w.Str("resets_at"), out var e) && e > now ? e : (DateTimeOffset?)null;
            known++;
            if (used >= 100)
            {
                if (end == null) return new("unknown", 0);  // full, with no reset to wait for
                if (full == null || end > full) full = end;
                continue;
            }
            if (100 - used < room) (room, reset) = (100 - used, end);
        }
        if (full != null) return new("full", 0, full);
        if (known == 0) return new("unknown", 0);
        var low = Low + (previous is "low" or "full" ? Margin : 0);
        var high = High + (previous is "low" or "mid" or "full" ? Margin : 0);
        return new(room < low ? "low" : room <= high ? "mid" : "high", room, reset);
    }

    /// <summary>CON-405: the places for paid threads from every account's band, never above `ceiling` (`thread_max`).</summary>
    public int Limit(IReadOnlyList<string> bands, int ceiling)
    {
        var good = bands.Count(b => b is "mid" or "high");
        var places = good switch
        {
            >= 3 => Many,
            2 => Two,
            1 => bands.Contains("high") ? OneHigh : 1,
            _ => bands.Contains("low") ? 1 : bands.Contains("unknown") ? Unknown : 0,
        };
        return Math.Max(0, Math.Min(ceiling, places));
    }

    /// <summary>CON-404: how many paid tasks may run on one account in its band at once. A heavy task takes the place alone
    /// on an account with less than a high band.</summary>
    public int PerAccount(string band, bool heavy) => band switch
    {
        "high" => heavy ? 1 : OneHigh,
        "mid" or "low" => 1,
        "unknown" => heavy ? Math.Min(1, Unknown) : Unknown,
        _ => 0,
    };
}

/// <summary>One account the scheduler may give a task: its engine and name, its kept usage numbers, the models it offers
/// (Codex: its own list; empty: every model of its engine) and what runs on it now.</summary>
public sealed record QuotaAccount(string Engine, string Name, JsonObject Data, IReadOnlyList<string> Models)
{
    public string Key => Engine + "/" + Name;
    public QuotaBand Quota { get; internal set; } = new("unknown", 0);
    public int Active { get; set; }
    /// <summary>CON-557: the console may pick it by itself; else only a pin or the main session's own account does.</summary>
    public bool Auto { get; init; } = true;
    /// <summary>CON-555: the models other accounts of the engine have and this one has not.</summary>
    public IReadOnlyList<string> Lacks { get; init; } = [];

    public bool Offers(Candidate c) => Engine == c.Engine && !Lacks.Contains(c.Model) && (Models.Count == 0 || Models.Contains(c.Model));
}

/// <summary>CON-565, CON-569: why an account takes no more of a task now: full, low, busy, unknown, avoid (a limit just stopped the
/// task there) or model; the reset only of a full or low account, when it is known.</summary>
public sealed record AccountBar(string Engine, string Name, string Why, DateTimeOffset? Reset = null)
{
    public string Key => Engine + "/" + Name;
}

/// <summary>CON-404: one pass of the scheduler over every account of every project. The numbers are read before
/// <see cref="Threads"/> takes its lock (no network call under it); the reservations are the running tasks of the store.</summary>
public sealed class QuotaPool(QuotaPolicy policy, IReadOnlyList<QuotaAccount> accounts)
{
    static readonly Dictionary<string, string> Bands = [];  // CON-404: the last band of each account, for the hysteresis
    // CON-571: a rejected turn is stronger evidence than a cached or late usage read.
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, DateTimeOffset> Refusals = new();

    internal static void Refused(string key, DateTimeOffset until)
    {
        if (until > DateTimeOffset.UtcNow)
            Refusals.AddOrUpdate(key, until, (_, old) => old > until ? old : until);
    }

    internal static DateTimeOffset? FullUntil(string key, DateTimeOffset now)
    {
        if (!Refusals.TryGetValue(key, out var until)) return null;
        if (until > now) return until;
        Refusals.TryRemove(new KeyValuePair<string, DateTimeOffset>(key, until));
        return null;
    }

    public int Limit { get; private set; }
    /// <summary>CON-564: the places the accounts give, whatever `thread_max` says, and whether that is only for want of numbers.</summary>
    public int Room { get; private set; }
    public bool Unknown { get; private set; }
    public IReadOnlyList<QuotaAccount> Accounts => accounts;
    /// <summary>The accounts that give places: those the console picks by itself, else what there is.</summary>
    IReadOnlyList<QuotaAccount> Giving => accounts.Any(a => a.Auto) ? accounts.Where(a => a.Auto).ToList() : accounts;
    public QuotaPolicy Policy => policy;

    internal static QuotaPool Snapshot(Cfg cfg, IReadOnlyList<ModelInfo> models)
    {
        var list = new List<QuotaAccount>();
        if (models.Any(m => m.Engine == "claude" && !m.Free))
            foreach (var a in Usage.All(cfg, waitSec: 0).OfType<JsonObject>())
                if (AccountGate.Why(cfg, "claude", a.Str("name")).Length == 0)  // CON-497, CON-557
                    list.Add(new("claude", a.Str("name"), a, []) { Lacks = ModelCatalog.Lacks(cfg, "claude", a.Str("name")), Auto = AccountGate.Auto(cfg, "claude", a.Str("name")) });
        if (models.Any(m => m.Engine == "codex" && !m.Free))
            foreach (var a in CodexUsage.All(cfg, waitSec: 0).OfType<JsonObject>())
                if (a.Str("error") != "not_ready" && AccountGate.Why(cfg, "codex", a.Str("name")).Length == 0)
                    list.Add(new("codex", a.Str("name"), a, CodexAccounts.Offered(null, a.Str("name"))) { Auto = AccountGate.Auto(cfg, "codex", a.Str("name")) });
        return new(QuotaPolicy.Of(cfg), list);
    }

    /// <summary>Read each account's band at `now` and count the paid tasks that run on it (`running`: engine/account keys).</summary>
    public void Begin(DateTimeOffset now, int ceiling, IEnumerable<string> running)
    {
        var counts = running.CountBy(x => x).ToDictionary();
        lock (Bands)
        {
            foreach (var key in Bands.Keys.Except(accounts.Select(a => a.Key)).ToArray()) Bands.Remove(key);
            foreach (var a in accounts)
            {
                a.Quota = policy.Read(a.Data, now, Bands.GetValueOrDefault(a.Key, ""));
                if (FullUntil(a.Key, now) is { } until && (a.Quota.Band != "full" || a.Quota.Reset < until))
                    a.Quota = new("full", 0, until);
                Bands[a.Key] = a.Quota.Band;
                a.Active = counts.GetValueOrDefault(a.Key);
            }
        }
        var bands = Giving.Select(x => x.Quota.Band).ToArray();
        Room = policy.Limit(bands, int.MaxValue);
        Limit = Math.Min(ceiling, Room);
        Unknown = bands.Contains("unknown") && !bands.Any(b => b is "low" or "mid" or "high");
    }

    /// <summary>CON-404, CON-406: the accounts that can take `c` now, best first: the pinned one only; else the preferred one
    /// (the main chat's, CON-224), then the most room per task. `finishing`: the task goes on (only such work may use an
    /// account in the low band); `confirmed`: only known room (a failover); `free`: a free or local model needs no room; `lead`:
    /// the main session's own account, which may be the PC's sign-in (CON-557). Gateway requests supply their own
    /// minimum for known room (CON-570). The bands still determine shared places and per-account concurrency.</summary>
    public IEnumerable<QuotaAccount> Eligible(Candidate c, string pin, string preferred, bool finishing, bool confirmed, bool heavy, bool free,
        string avoid = "", string lead = "", int? gatewayMin = null) =>
        accounts.Where(a => a.Offers(c) && Asked(a, pin, lead) && Bar(a, finishing, confirmed, heavy, free, avoid, gatewayMin) == "")
            .OrderBy(a => gatewayMin != null && a.Quota.Band == "unknown")
            .ThenByDescending(a => a.Name == preferred).ThenByDescending(a => a.Quota.Room / (1 + a.Active))
            .ThenBy(a => a.Active).ThenBy(a => a.Name, StringComparer.Ordinal);

    static bool Asked(QuotaAccount a, string pin, string lead) => pin == "" ? a.Auto || a.Name == lead : a.Name == pin;

    /// <summary>"" when the account may take one more task, else why not.</summary>
    string Bar(QuotaAccount a, bool finishing, bool confirmed, bool heavy, bool free, string avoid, int? gatewayMin = null)
    {
        if (a.Key == avoid) return "avoid";
        if (free) return "";
        var band = a.Quota.Band;
        if (band == "full") return "full";
        if (band == "unknown")
        {
            if (confirmed) return "unknown";
        }
        else if (gatewayMin is int min ? a.Quota.Room < min : band == "low" && !finishing) return "low";
        return a.Active < policy.PerAccount(band, heavy) ? "" : a.Active > 0 ? "busy" : "unknown";
    }

    /// <summary>CON-565: the accounts <see cref="Eligible"/> looked at for these models, each with why it takes nothing now. `lead`: the
    /// main session's own account of an engine.</summary>
    public List<AccountBar> Bars(IReadOnlyCollection<Candidate> list, string pin, bool finishing, bool confirmed, bool heavy, string avoid = "", Func<string, string>? lead = null) =>
        accounts.Where(a => list.Any(c => c.Engine == a.Engine) && Asked(a, pin, lead?.Invoke(a.Engine) ?? ""))
            .Select(a => (Of: a, Why: list.Any(a.Offers) ? Bar(a, finishing, confirmed, heavy, false, avoid) : "model")).Where(x => x.Why != "")
            .Select(x => new AccountBar(x.Of.Engine, x.Of.Name, x.Why, x.Why is "full" or "low" ? x.Of.Quota.Reset : null)).ToList();

    /// <summary>Why a task waits for room, in words for its card: each account's band and its running tasks (no numbers
    /// that are not shown elsewhere, never a token).</summary>
    public string Describe() => string.Join(", ", Giving.Select(a => $"{a.Engine} {a.Name}: {a.Quota.Band}" + (a.Active > 0 ? $" ({a.Active} running)" : ""))
        .DefaultIfEmpty("no account")) + $"; {Limit} place{(Limit == 1 ? "" : "s")}";

    /// <summary>The earliest known reset of a full account of `engine` (any engine when ""), for the wait's reason.</summary>
    public DateTimeOffset? NextReset(string engine = "") =>
        Giving.Where(a => a.Quota.Band == "full" && (engine == "" || a.Engine == engine)).Min(a => a.Quota.Reset);
}
