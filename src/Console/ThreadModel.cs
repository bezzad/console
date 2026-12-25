using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-442: the model a thread names. Never a guess: what the engine reported, what was set, or the router's
/// choice. Pure: the names learned so far are given.</summary>
public static partial class ModelNames
{
    /// <summary>A model name worth showing: not empty, not "default", not Claude's own mark for a message no model made.</summary>
    public static string? Known(string? m) => m is { Length: > 0 } and not "default" and not "<synthetic>" ? m : null;

    [GeneratedRegex("^[a-z]+$")]
    private static partial Regex Alias();

    /// <summary>Is `full` a full name of the alias `m` (claude-sonnet-5-6 of sonnet)?</summary>
    public static bool IsAliasOf(string m, string? full) => Alias().IsMatch(m) && full != null
        && full.StartsWith($"claude-{m}-", StringComparison.Ordinal) && full.Length > m.Length + 8 && char.IsAsciiDigit(full[m.Length + 8]);

    /// <summary>CON-443: the full name Claude last reported for an alias, else the name itself.</summary>
    public static string? Full(string? m, JsonObject? names) => Known(m) is { } k ? names.Str(k) is { Length: > 0 } full ? full : k : null;

    /// <summary>The model of a thread that runs or ended. `report`: what its open chat's engine said; `set`: the model of its
    /// chat or session now, and `newer` when it was set after the last answer; `said`: the model of that answer; `sent`: the
    /// one the router gave its task.</summary>
    public static string? Of(string? report, string? set, bool newer, string? said, string? sent, JsonObject? names)
    {
        (report, set, said) = (Known(report), Known(set), Known(said));
        if (report != null) return report;
        if (set != null && (said == null || newer && set != said && !IsAliasOf(set, said))) return Full(set, names);
        return said ?? Full(sent, names);
    }

    /// <summary>CON-443: keep the full name Claude reports for the alias it was started with (saved only when it changed).</summary>
    internal static void Learn(string alias, string reported)
    {
        if (!IsAliasOf(alias, reported) || Store.Doc.O("model_names").Str(alias) == reported) return;
        Store.Update(d => ((JsonObject)d["model_names"]!)[alias] = reported);
    }
}

/// <summary>CON-442: the threads' side: the setup a waiting task will start on, and the model on a thread's card.</summary>
static partial class Threads
{
    /// <summary>The engine, model and effort of a task: until it is sent, the router's choice now (`next`, "" when nothing
    /// fits), or before the router looked, the model set by hand; else what it was sent with.</summary>
    static (string Engine, string Model, string Effort) SetupOf(JsonObject t, JsonObject k)
    {
        if (k["next"] is JsonObject n) return (n.Str("engine"), n.Str("model"), n.Str("effort"));
        var pin = k.Str("state") == "queued" ? k.Str("pin_model") : "";
        return (k.Str("engine", t.Str("engine")), pin.Length > 0 ? pin : k.Str("model", t.Str("model")), k.Str("effort", t.Str("effort")));
    }

    /// <summary>The model a thread's card names (null: none was chosen, or an ended thread kept none).</summary>
    static string? ModelOf(string id)
    {
        if (Get(id) is not { } t) return null;
        var names = Store.Doc.O("model_names");
        var tasks = TasksOf(t).ToList();
        var run = tasks.FirstOrDefault(k => k.Str("state") == "running");
        if (run == null && tasks.FirstOrDefault(k => k.Str("state") == "queued") is { } waiting) return ModelNames.Full(SetupOf(t, waiting).Model, names);
        var task = run ?? tasks.LastOrDefault();
        var sent = task != null ? SetupOf(t, task).Model : t.Str("model");
        var sid = t.Str("sid");
        var live = Live(id, sid);
        if (sid.Length == 0) return ModelNames.Of(live?.RealModel, live?.Model, true, null, sent, names);
        sid = Sessions.Latest(sid);
        var set = live?.Model ?? Sessions.ModelOf(sid);
        var newer = live != null || run != null || task.Str("model") is { Length: > 0 } was && was != set;
        return ModelNames.Of(live?.RealModel, set, newer, Sessions.LastModel(sid), sent, names);
    }

    /// <summary>Keep the router's choice of a waiting task for its card; true when it changed.</summary>
    static bool Choose(Cfg cfg, string id, JsonObject t, JsonObject k, Look look, List<ModelInfo> models)
    {
        var c = Fitting(cfg, t, k, look, models).List.FirstOrDefault() ?? new Candidate("", "", "");
        if (k["next"] is JsonObject was && (was.Str("engine"), was.Str("model"), was.Str("effort")) == (c.Engine, c.Model, c.Effort)) return false;
        SaveTask(id, k.Str("id"), x => x["next"] = new JsonObject { ["engine"] = c.Engine, ["model"] = c.Model, ["effort"] = c.Effort });
        return true;
    }
}
