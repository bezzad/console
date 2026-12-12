using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-185: the owner's own plugins, as in the approved design's "Add custom plugin": a remote MCP server, a local
/// MCP server, or a Claude Code plugin from a marketplace. Each is saved once (`custom_plugins`) and turned on per project
/// in its first folder with Claude's own CLI at local scope (`claude mcp add --scope local`, `claude plugin install --scope
/// local`), as the built-in toggles do (CON-103, CON-116). Only names of environment variables are kept, never a value; a
/// program runs only as separate words, never through a shell.</summary>
static partial class CustomPlugins
{
    static readonly string[] Kinds = ["remote", "local", "claude"];
    static readonly string[] Auths = ["none", "oauth", "bearer"];
    const int MaxItems = 30, MaxArgs = 30, MaxWord = 500;

    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_]{0,63}$")]
    private static partial Regex VarName();
    [GeneratedRegex(@"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$")]
    private static partial Regex Repo();
    [GeneratedRegex(@"^[A-Za-z0-9._-]{1,100}$")]
    private static partial Regex PluginName();

    public static List<JsonObject> All(Cfg cfg) => cfg.Raw.A("custom_plugins").OfType<JsonObject>().ToList();
    public static JsonObject? Of(Cfg cfg, string id) => All(cfg).FirstOrDefault(x => x.Str("id") == id);
    public static bool On(Cfg cfg, string project, string id) => cfg.Raw.O("custom_on").Strings(project).Contains(id);

    /// <summary>The page's list: each plugin as saved (it holds no secret).</summary>
    public static JsonArray Json(Cfg cfg) => new(All(cfg).Select(x => (JsonNode?)x.DeepClone()).ToArray());

    /// <summary>The MCP server's name: the plugin's name in small letters, digits and dashes.</summary>
    static string Slug(string name)
    {
        var chars = name.ToLowerInvariant().Select(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' ? c : '-').ToArray();
        var s = string.Join('-', new string(chars).Split('-', StringSplitOptions.RemoveEmptyEntries));
        if (s.Length > 40) s = s[..40].Trim('-');
        return s.Length == 0 ? "custom" : s;
    }

    /// <summary>An MCP server's address: HTTPS, or HTTP on this computer only; no user name, password or #part.</summary>
    static bool Endpoint(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Host.Length > 0 && u.UserInfo.Length == 0 && u.Fragment.Length == 0
        && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp && u.IsLoopback);

    static bool Word(string w) => w.Length is > 0 and <= MaxWord && !w.Contains('\0') && !w.Contains('\n') && !w.Contains('\r');

    /// <summary>Add or edit (with id) one plugin; on with `enable` for that project after a save. "" or why not.</summary>
    public static string Save(Cfg cfg, JsonObject d, string user)
    {
        var id = d.Str("id");
        var list = All(cfg);
        var old = id.Length > 0 ? list.FirstOrDefault(x => x.Str("id") == id) : null;
        if (id.Length > 0 && old == null) return "no such plugin";
        if (old == null && list.Count >= MaxItems) return $"at most {MaxItems} custom plugins";
        var name = d.Str("name").Trim();
        if (name.Length is 0 or > 80 || name.Contains('\n')) return "a name of up to 80 characters";
        if (list.Any(x => x.Str("id") != id && string.Equals(x.Str("name"), name, StringComparison.OrdinalIgnoreCase)))
            return "a plugin with this name already exists";
        var kind = d.Str("kind");
        if (!Kinds.Contains(kind)) return "choose a plugin type";
        if (old != null && old.Str("kind") != kind) return "the type of a saved plugin stays: remove it and add a new one";
        var note = d.Str("note").Trim();
        if (note.Length > 300) return "a description of up to 300 characters";
        if (old == null)
        {
            var taken = cfg.Raw.A("project_tools").OfType<JsonObject>().Select(x => x.Str("id")).Concat(list.Select(x => x.Str("id"))).ToHashSet();
            var slug = Slug(name);
            id = slug;
            for (var n = 2; taken.Contains(id); n++) id = $"{slug}-{n}";
        }
        var item = new JsonObject { ["id"] = id, ["name"] = name, ["kind"] = kind, ["note"] = note };
        switch (kind)
        {
            case "remote":
            {
                var url = d.Str("url").Trim();
                if (!Endpoint(url) || url.Length > MaxWord) return "an HTTPS address (HTTP only for a server on this computer)";
                var auth = d.Str("auth", "none");
                if (!Auths.Contains(auth)) return "choose how it signs in";
                item["url"] = url;
                item["auth"] = auth;
                if (auth == "bearer")
                {
                    var v = d.Str("token_var").Trim();
                    if (!VarName().IsMatch(v)) return "a variable name like SERVICE_TOKEN";
                    item["token_var"] = v;
                }
                break;
            }
            case "local":
            {
                var command = d.Str("command").Trim();
                if (!Word(command)) return "the program to run";
                var args = d.A("args").Select(x => x.Text()).ToList();
                if (args.Count > MaxArgs || args.Any(a => a.Length > MaxWord || a.Contains('\0') || a.Contains('\n'))) return $"at most {MaxArgs} arguments, one per line";
                var env = d.Strings("env");
                if (env.Count > MaxArgs || env.Any(e => !VarName().IsMatch(e))) return "variable names like SERVICE_TOKEN";
                item["command"] = command;
                item["args"] = J.Arr(args);
                item["env"] = J.Arr(env);
                break;
            }
            default:
            {
                var source = d.Str("source").Trim();
                if (!Repo().IsMatch(source) && !(source.StartsWith("https://", StringComparison.Ordinal) && Endpoint(source) && source.Length <= MaxWord))
                    return "a GitHub owner/repository or an HTTPS marketplace address";
                var plugin = d.Str("plugin").Trim();
                if (!PluginName().IsMatch(plugin)) return "the plugin's name in its marketplace";
                item["source"] = source;
                item["plugin"] = plugin;
                break;
            }
        }
        Cfg.Set(c =>
        {
            var all = c.A("custom_plugins").OfType<JsonObject>().Select(x => x.DeepClone()).OfType<JsonObject>().ToList();
            var i = all.FindIndex(x => x.Str("id") == id);
            if (i >= 0) all[i] = item; else all.Add(item);
            c["custom_plugins"] = new JsonArray(all.Select(x => (JsonNode?)x).ToArray());
        });
        Audit.Write(old == null ? "custom_plugin_added" : "custom_plugin_changed", ("user", user), ("plugin", id), ("kind", kind));
        cfg = Cfg.Load();
        // an edit applies again where it is on; a new one is turned on for the project the page shows when asked
        foreach (var pr in cfg.Projects().Where(p => On(cfg, p.Name, id)))
            Plugins.Start(cfg, $"project:{pr.Name}:{id}", pr.Folders[0], Commands(item, true));
        if (old == null && d.Bool("enable") && d.Str("project") is { Length: > 0 } project) return Toggle(cfg, project, id, true, user);
        return "";
    }

    /// <summary>Remove one plugin: off in every project that has it on, then gone from the list.</summary>
    public static string Remove(Cfg cfg, string id, string user)
    {
        var p = Of(cfg, id);
        if (p == null) return "no such plugin";
        foreach (var pr in cfg.Projects().Where(x => On(cfg, x.Name, id)))
            Plugins.Start(cfg, $"project:{pr.Name}:{id}", pr.Folders[0], Commands(p, false));
        Cfg.Set(c =>
        {
            c["custom_plugins"] = new JsonArray(c.A("custom_plugins").OfType<JsonObject>().Where(x => x.Str("id") != id)
                .Select(x => (JsonNode?)x.DeepClone()).ToArray());
            if (c["custom_on"] is JsonObject on)
                foreach (var k in on.Select(kv => kv.Key).ToList()) on[k] = J.Arr(on.Strings(k).Where(x => x != id));
        });
        Audit.Write("custom_plugin_removed", ("user", user), ("plugin", id));
        return "";
    }

    /// <summary>Turn one on or off (null: the other way) in a project's first folder; kept as on only when its job ends well.</summary>
    public static string Toggle(Cfg cfg, string project, string id, bool? want, string user)
    {
        var pr = cfg.Projects().FirstOrDefault(x => x.Name == project);
        var p = Of(cfg, id);
        if (pr == null || p == null) return "no such project or tool";
        var on = want ?? !On(cfg, project, id);
        Audit.Write("project_tool", ("user", user), ("project", project), ("tool", id), ("on", on), ("folder", pr.Folders[0]));
        return Plugins.Start(cfg, $"project:{project}:{id}", pr.Folders[0], Commands(p, on), () => Mark(project, id, on));
    }

    static void Mark(string project, string id, bool on) => Cfg.Set(c =>
    {
        if (c["custom_on"] is not JsonObject o) c["custom_on"] = o = new JsonObject();
        var ids = o.Strings(project).Where(x => x != id).ToList();
        if (on) ids.Add(id);
        o[project] = J.Arr(ids);
    });

    static JsonArray Cmd(params string[] argv) => J.Arr(argv);
    static readonly string[] RemoteAdd = ["claude", "mcp", "add", "--scope", "local", "--transport", "http"];

    /// <summary>The steps of on or off. `{market}` is the marketplace's name, found by the `@market` step (CON-185).</summary>
    internal static List<JsonArray> Commands(JsonObject p, bool on)
    {
        var id = p.Str("id");
        var key = p.Str("plugin") + "@{market}";
        return (p.Str("kind"), on) switch
        {
            ("remote", true) =>
            [
                Cmd("@try", "claude", "mcp", "remove", "--scope", "local", id),
                J.Arr(RemoteAdd.Concat(p.Str("auth") == "bearer" ? ["--header", $"Authorization: Bearer ${{{p.Str("token_var")}}}"] : Array.Empty<string>())
                    .Concat([id, p.Str("url")])),
            ],
            ("local", true) =>
            [
                Cmd("@try", "claude", "mcp", "remove", "--scope", "local", id),
                J.Arr(new[] { "claude", "mcp", "add", "--scope", "local", id, "--", p.Str("command") }.Concat(p.A("args").Select(x => x.Text()))),
            ],
            ("claude", true) =>
            [
                Cmd("claude", "plugin", "marketplace", "add", p.Str("source")),
                Cmd("@market", p.Str("source")),
                Cmd("claude", "plugin", "install", key, "--scope", "local", "-y"),
                Cmd("@plugin", key, "on"),
            ],
            ("claude", false) => [Cmd("@market", p.Str("source")), Cmd("@plugin", key, "off")],
            _ => [Cmd("@try", "claude", "mcp", "remove", "--scope", "local", id)],
        };
    }

    /// <summary>CON-185: the name Claude gave the marketplace of a source (owner/repository or its address), from its own list.</summary>
    internal static string Market(string source)
    {
        var known = J.Obj(Net.ReadOr(Path.Combine(Paths.Claude, "plugins", "known_marketplaces.json")));
        if (known == null) return "";
        static string Norm(string s)
        {
            s = s.Trim().TrimEnd('/').ToLowerInvariant();
            if (s.StartsWith("https://github.com/", StringComparison.Ordinal)) s = s["https://github.com/".Length..];
            return s.EndsWith(".git", StringComparison.Ordinal) ? s[..^4] : s;
        }
        var want = Norm(source);
        foreach (var (name, v) in known)
        {
            var s = v.O("source");
            if (Norm(s.Str("repo")) == want || Norm(s.Str("url")) == want) return name;
        }
        return "";
    }
}
