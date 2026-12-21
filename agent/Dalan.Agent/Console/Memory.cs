using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-33: the console's memory: rules and facts the owner keeps, each for all projects or one project, in
/// the sealed store ("memory": [{id, text, project, added}]). Every engine gets the same text (<see cref="Prompt"/>),
/// whatever the account or model, so a rule survives an account switch and a change of engine. CON-34: an engine
/// proposes a rule with <see cref="Marker"/>; only the owner's answer on the page saves it.</summary>
static partial class Memory
{
    public const string Marker = "[[console:remember]]";

    [GeneratedRegex(@"[ \t]*\[\[console:remember\]\][ \t]*([^\r\n]*)")]
    private static partial Regex RememberRe();

    const string Rules = "The web console keeps a memory shared by every account and engine (Claude and Codex). " +
        "When the owner asks you to remember something for later sessions (a rule, a preference, a fact), answer briefly " +
        "and put " + Marker + " followed by the text to keep, in one short line, on its own last line; the console asks " +
        "the owner before it saves it. Use this instead of your own memory files for the owner's rules, and never use " +
        "the marker otherwise.";

    public static JsonArray Items() => Store.Doc["memory"] as JsonArray ?? new JsonArray();

    /// <summary>The rules for a session of this project: the ones for all projects and the project's own.</summary>
    public static List<string> For(string? project) =>
        Items().OfType<JsonObject>().Where(i => i.Str("project") is var p && (p.Length == 0 || p == project)).Select(i => i.Str("text")).ToList();

    /// <summary>What every engine is told: how to propose a rule (not in the terminal: no card there), then the rules
    /// of its project.</summary>
    public static string Prompt(string? project, bool propose = true)
    {
        var rules = For(project);
        var head = (propose ? Rules + "\n\n" + Files.Rule : "") + Brief(project);  // CON-382
        if (rules.Count == 0) return head.TrimStart();
        return (head + "\n\nThe owner's memory (follow it in this session, on any account or engine):\n").TrimStart() + string.Join("\n", rules.Select(r => "- " + r));
    }

    /// <summary>CON-168: the project's goal and its instructions from its settings, for every session and thread of it.</summary>
    static string Brief(string? project)
    {
        if (string.IsNullOrEmpty(project) || Cfg.Load().Projects().FirstOrDefault(p => p.Name == project) is not { } p) return "";
        var s = "";
        if (p.Goal.Trim().Length > 0) s += $"\n\nThe goal of the project {p.Name}:\n{p.Goal.Trim()}";
        if (p.Instructions.Trim().Length > 0) s += $"\n\nThe owner's instructions for the project {p.Name} (follow them in every session and thread of it):\n{p.Instructions.Trim()}";
        return s;
    }

    static int Used(JsonArray items, string? skip = null) =>
        items.OfType<JsonObject>().Where(i => i.Str("id") != skip).Sum(i => i.Str("text").Length);

    static string Clean(string? text) => string.Join('\n', (text ?? "").Replace("\r", "").Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0));

    static string? CheckProject(Cfg cfg, string? project)
    {
        if (string.IsNullOrEmpty(project)) return null;
        return cfg.Projects().Any(p => p.Name == project) ? project : throw new ArgumentException($"no project {project}");
    }

    /// <summary>Add a rule (all projects when project is empty); its id. Refused when the memory would pass memory_chars.</summary>
    public static string Add(Cfg cfg, string? text, string? project)
    {
        var t = Clean(text);
        if (t.Length == 0) throw new ArgumentException("the rule is empty");
        project = CheckProject(cfg, project);
        var id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(4));
        Store.Update(d =>
        {
            var items = (JsonArray)d["memory"]!;
            if (items.OfType<JsonObject>().FirstOrDefault(i => i.Str("text") == t && i.Str("project") == (project ?? "")) is { } same)
            {
                id = same.Str("id");  // the same rule twice: kept once
                return;
            }
            if (Used(items) + t.Length > cfg.MemoryChars) throw new ArgumentException($"the memory holds at most {cfg.MemoryChars} characters (memory_chars): remove or shorten a rule");
            items.Add((JsonNode)new JsonObject { ["id"] = id, ["text"] = t, ["project"] = project ?? "", ["added"] = DateTime.Now.ToString("yyyy-MM-dd") });
        });
        return id;
    }

    public static void Edit(Cfg cfg, string id, string? text, string? project)
    {
        var t = Clean(text);
        if (t.Length == 0) throw new ArgumentException("the rule is empty");
        project = CheckProject(cfg, project);
        Store.Update(d =>
        {
            var items = (JsonArray)d["memory"]!;
            var it = items.OfType<JsonObject>().FirstOrDefault(i => i.Str("id") == id) ?? throw new ArgumentException($"no rule {id}");
            if (Used(items, id) + t.Length > cfg.MemoryChars) throw new ArgumentException($"the memory holds at most {cfg.MemoryChars} characters (memory_chars): remove or shorten a rule");
            it["text"] = t;
            it["project"] = project ?? "";
        });
    }

    public static bool Remove(string id) => Store.Update(d =>
    {
        var items = (JsonArray)d["memory"]!;
        var it = items.OfType<JsonObject>().FirstOrDefault(i => i.Str("id") == id);
        return it != null && items.Remove(it);
    });

    /// <summary>The page's view: the rules, the limit and what is used.</summary>
    public static JsonObject Json(Cfg cfg)
    {
        var items = Items();
        return new JsonObject { ["items"] = items.DeepClone(), ["max"] = cfg.MemoryChars, ["used"] = Used(items) };
    }

    /// <summary>CON-34: the text without its remember lines, and the rules they propose (never saved here).</summary>
    public static (string Text, List<string> Proposed) Take(string text)
    {
        var proposed = new List<string>();
        foreach (Match m in RememberRe().Matches(text))
            if (Clean(m.Groups[1].Value) is { Length: > 0 } t) proposed.Add(t.Length > 1000 ? t[..1000] : t);
        return proposed.Count == 0 && !text.Contains(Marker) ? (text, proposed) : (RememberRe().Replace(text, "").Trim(), proposed);
    }
}
