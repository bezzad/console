using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-102: the token-saving plugins Settings suggest, each installed by its own installer from its GitHub on a
/// click; CON-103, CON-116: a project's toggles in its first folder; CON-115: codebase-memory indexes a project after work. The commands come from the settings, never
/// from the page; one job per item, its state and last lines read by the page.</summary>
static class Plugins
{
    const int Keep = 40;  // output lines kept of a job

    static JsonArray Cmd(params string[] argv) => J.Arr(argv);

    public static JsonArray Defaults() => new(
        new JsonObject
        {
            ["id"] = "codebase-memory", ["url"] = "https://github.com/DeusData/codebase-memory-mcp", ["bin"] = "codebase-memory-mcp",
            ["install"] = new JsonArray(Cmd("sh", "-c", "curl -fsSL https://raw.githubusercontent.com/DeusData/codebase-memory-mcp/main/install.sh | bash")),
        },
        new JsonObject
        {
            ["id"] = "rtk", ["url"] = "https://github.com/rtk-ai/rtk", ["bin"] = "rtk",
            ["install"] = new JsonArray(Cmd("sh", "-c", "curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | sh"),
                Cmd("rtk", "init", "-g", "--auto-patch")),
        },
        new JsonObject
        {
            ["id"] = "caveman", ["url"] = "https://github.com/JuliusBrussee/caveman", ["plugin"] = "caveman@caveman",
            ["install"] = new JsonArray(Cmd("claude", "plugin", "marketplace", "add", "JuliusBrussee/caveman"), Cmd("claude", "plugin", "install", "caveman@caveman")),
        });

    const string Official = "anthropics/claude-plugins-official";

    static JsonObject ClaudePlugin(string name, string group) => new()
    {
        ["id"] = name, ["url"] = $"https://github.com/anthropics/claude-plugins-official/tree/main/plugins/{name}", ["group"] = group,
        ["plugin"] = name + "@claude-plugins-official", ["market"] = Official,
    };

    /// <summary>CON-103, CON-115, CON-116: a project's toggles. Turning one on gets its latest version first; off is only for
    /// that project and never removes what the project wrote (`openspec/`, `.rtk/`).</summary>
    public static JsonArray ProjectDefaults() => new(
        ClaudePlugin("frontend-design", "design"),
        ClaudePlugin("playwright", "design"),
        new JsonObject
        {
            ["id"] = "openspec", ["url"] = "https://github.com/Fission-AI/OpenSpec", ["group"] = "code", ["bin"] = "openspec",
            ["on_dir"] = ".claude/skills/openspec-propose",
            ["get"] = Cmd("npm", "install", "-g", "@fission-ai/openspec@latest"),
            ["run"] = Cmd("openspec", "init", "--tools", "claude", "--scope", "project", "--no-animation"),
            ["off_remove"] = J.Arr([".claude/skills/openspec-*", ".claude/commands/opsx"]),
        },
        new JsonObject
        {
            ["id"] = "rtk", ["url"] = "https://github.com/rtk-ai/rtk", ["group"] = "code", ["bin"] = "rtk", ["needs"] = "rtk",
            ["on_text"] = J.Arr(["rtk-instructions", "@RTK.md"]),
            ["get"] = Cmd("sh", "-c", "curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | sh"),
            ["run"] = Cmd("rtk", "init", "--auto-patch"),
            ["off_cut"] = new JsonArray(Cmd("CLAUDE.md", "<!-- rtk-instructions", "<!-- /rtk-instructions -->"), Cmd("CLAUDE.md", "@RTK.md", "@RTK.md")),
            ["off_remove"] = J.Arr(["RTK.md"]),
        },
        new JsonObject
        {
            ["id"] = "codebase-memory", ["url"] = "https://github.com/DeusData/codebase-memory-mcp", ["group"] = "code", ["bin"] = "codebase-memory-mcp",
            ["reindex"] = true, ["get"] = Cmd("sh", "-c", "curl -fsSL https://raw.githubusercontent.com/DeusData/codebase-memory-mcp/main/install.sh | bash"),
        },
        ClaudePlugin("code-review", "code"),
        ClaudePlugin("pr-review-toolkit", "code"),
        ClaudePlugin("feature-dev", "code"),
        ClaudePlugin("security-guidance", "code"),
        ClaudePlugin("code-simplifier", "code"),
        ClaudePlugin("context7", "code"),
        new JsonObject  // CON-184: the design's catalog has Caveman per project too; its own marketplace
        {
            ["id"] = "caveman", ["url"] = "https://github.com/JuliusBrussee/caveman", ["group"] = "code",
            ["plugin"] = "caveman@caveman", ["market"] = "JuliusBrussee/caveman",
        });

    /// <summary>CON-118: the page gets only the state and, on a failure, why in one word (and the folder or program it
    /// is about); every line a job prints goes to the agent's log, never to the page.</summary>
    sealed class Job(string key)
    {
        public readonly string Key = key;
        public string State = "running";  // running, ok, failed
        public string Market = "";  // CON-185: the marketplace the `@market` step found
        public string Why = "", What = "";  // CON-118: denied, network, refused, http, disk, timeout, missing, failed; one short word about it
        public readonly List<string> Out = new();
        public JsonObject Json()
        {
            lock (Out)
            {
                var o = new JsonObject { ["state"] = State };
                if (State == "failed") { o["why"] = Why.Length > 0 ? Why : "failed"; if (What.Length > 0) o["what"] = What; }
                return o;
            }
        }
    }

    static readonly Dictionary<string, Job> Jobs = new();
    static readonly Dictionary<string, long> Indexed = new();  // CON-521: project → its last good index run since the start (s)
    static readonly string[] UserBins = [".local/bin", ".cargo/bin", ".npm-global/bin", "bin"];

    /// <summary>A program on PATH, else in the usual user folders (a service's PATH is short, like CON-81).</summary>
    static string? Bin(string name) => Proc.Which(name) ?? UserBins
        .Select(d => Path.Combine(Paths.User, d, name)).Append("/usr/local/bin/" + name).Append("/opt/homebrew/bin/" + name).FirstOrDefault(File.Exists);

    static bool Installed(JsonObject p) =>
        p.Str("bin") is { Length: > 0 } b ? Bin(b) != null
        : p.Str("plugin") is { Length: > 0 } k && J.Obj(Net.ReadOr(Path.Combine(Paths.Claude, "plugins", "installed_plugins.json")))?.O("plugins").ContainsKey(k) == true;

    /// <summary>CON-520: whether a project's tool is on this PC; one with no program or plugin of its own always is.</summary>
    static bool ToolInstalled(JsonObject t) => t.Str("bin").Length + t.Str("plugin").Length == 0 || Installed(t);

    /// <summary>A command list runs here: `sh` only on Linux and macOS.</summary>
    static bool Runs(IEnumerable<JsonNode?> cmds) => !OperatingSystem.IsWindows() || cmds.All(c => (c as JsonArray)?.FirstOrDefault()?.Text() != "sh");

    internal static JsonObject? JobOf(string key) { lock (Jobs) return Jobs.TryGetValue(key, out var j) ? j.Json() : null; }

    /// <summary>CON-103, CON-115, CON-116: whether a project has the tool on.</summary>
    static bool On(Cfg cfg, JsonObject t, Project pr)
    {
        var folder = pr.Folders[0];
        if (t.Bool("reindex")) return Bin(t.Str("bin")) != null && !cfg.Raw.Strings("reindex_off").Contains(pr.Name);
        if (t.Str("plugin") is { Length: > 0 } k) return PluginOn(folder, k);
        if (t.Str("on_dir") is { Length: > 0 } d) return Directory.Exists(Path.Combine(folder, d));
        var words = t["on_text"] is JsonArray a ? a.Select(x => x.Text()).ToList() : [t.Str("on_text")];
        words.RemoveAll(w => w.Length == 0);
        if (words.Count == 0) return false;
        if (t["on_text"] is JsonValue && File.Exists(Path.Combine(folder, words[0].ToUpperInvariant() + ".md"))) return true;
        var md = Net.ReadOr(Path.Combine(folder, "CLAUDE.md")) ?? "";
        return words.Any(w => md.Contains(w, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>A Claude plugin on in a folder: its local settings, else its shared ones, else the PC's (Claude's own order).</summary>
    static bool PluginOn(string folder, string key)
    {
        foreach (var f in new[] { Path.Combine(folder, ".claude", "settings.local.json"), Path.Combine(folder, ".claude", "settings.json"), Path.Combine(Paths.Claude, "settings.json") })
            if (J.Obj(Net.ReadOr(f))?.O("enabledPlugins")[key] is JsonValue v && v.TryGetValue(out bool on)) return on;
        return false;
    }

    /// <summary>The page's list: every plugin (installed, can install, its job), how many are missing, and each project's tools.</summary>
    public static JsonObject Json(Cfg cfg)
    {
        var list = new JsonArray();
        var missing = 0;
        foreach (var p in cfg.Raw.A("plugins").OfType<JsonObject>())
        {
            var has = Installed(p);
            if (!has) missing++;
            list.Add((JsonNode)new JsonObject
            {
                ["id"] = p.Str("id"), ["url"] = p.Str("url"), ["installed"] = has, ["can_install"] = Runs(p.A("install")), ["job"] = JobOf("plugin:" + p.Str("id")),
            });
        }
        var projects = new JsonArray();
        var tools = cfg.Raw.A("project_tools").OfType<JsonObject>()  // CON-520: looked up once, not once for each project
            .Select(t => (T: t, Has: ToolInstalled(t), Gets: t["get"] is JsonArray g && Runs([g]) || t.Str("plugin").Length > 0)).ToList();
        foreach (var pr in cfg.Projects())
            projects.Add((JsonNode)new JsonObject
            {
                ["name"] = pr.Name, ["folder"] = pr.Folders[0],
                ["tools"] = new JsonArray(tools.Select(x => (T: x.T, x.Has, x.Gets, Id: x.T.Str("id"))).Select(x => (JsonNode)new JsonObject
                {
                    ["id"] = x.Id, ["url"] = x.T.Str("url"), ["group"] = x.T.Str("group", "code"), ["on"] = On(cfg, x.T, pr),
                    ["installed"] = x.Has, ["can_install"] = !x.Has && x.Gets,  // CON-520: turning it on gets it
                    ["job"] = JobOf($"project:{pr.Name}:{x.Id}"),
                    ["actions"] = ActionsOf(cfg, x.T, pr), ["options"] = OptionsOf(cfg, x.T, pr),  // CON-268, CON-269
                }).ToArray()),
                ["custom"] = new JsonArray(CustomPlugins.All(cfg).Select(c => (JsonNode)new JsonObject  // CON-185
                {
                    ["id"] = c.Str("id"), ["on"] = CustomPlugins.On(cfg, pr.Name, c.Str("id")), ["job"] = JobOf($"project:{pr.Name}:{c.Str("id")}"),
                }).ToArray()),
            });
        return new JsonObject { ["plugins"] = list, ["missing"] = missing, ["projects"] = projects, ["custom"] = CustomPlugins.Json(cfg) };
    }

    /// <summary>Start a plugin's installer: "" or why not.</summary>
    public static string Install(Cfg cfg, string id, string user)
    {
        var p = cfg.Raw.A("plugins").OfType<JsonObject>().FirstOrDefault(x => x.Str("id") == id);
        if (p == null) return "no such plugin";
        if (!Runs(p.A("install"))) return "its installer runs on Linux and macOS only";
        Audit.Write("plugin_install", ("user", user), ("plugin", id));
        return Start(cfg, "plugin:" + id, Paths.User, p.A("install").OfType<JsonArray>().ToList());
    }

    /// <summary>CON-103: turn a project's tool on or off (null: the other way) in its first folder: "" or why not.</summary>
    public static string Project(Cfg cfg, string name, string id, bool? want, string user)
    {
        var pr = cfg.Projects().FirstOrDefault(x => x.Name == name);
        var t = cfg.Raw.A("project_tools").OfType<JsonObject>().FirstOrDefault(x => x.Str("id") == id);
        if (t == null && CustomPlugins.Of(cfg, id) != null) return CustomPlugins.Toggle(cfg, name, id, want, user);  // CON-185
        if (pr == null || t == null) return "no such project or tool";
        var on = want ?? !On(cfg, t, pr);
        var folder = pr.Folders[0];
        var bin = t.Str("bin");
        var get = t["get"] is JsonArray g && g.Count > 0 && Runs([g]) ? g : null;
        if (on && bin.Length > 0 && Bin(bin) == null && get == null)
            return $"{(t.Str("needs") is { Length: > 0 } n ? n : bin)} is not on this PC: install it in Settings → Plugins first";
        var cmds = new List<JsonArray>();
        if (t.Bool("reindex"))  // CON-115: only the console's own list; turning it on gets the latest version
        {
            Cfg.Set(c =>
            {
                var off = c.Strings("reindex_off").Where(x => x != name).ToList();
                if (!on) off.Add(name);
                c["reindex_off"] = J.Arr(off);
            });
            Audit.Write("project_tool", ("user", user), ("project", name), ("tool", id), ("on", on), ("folder", folder));
            return on && get != null ? Start(cfg, $"project:{name}:{id}", folder, [Try(get, bin)]) : "";
        }
        if (t.Str("plugin") is { Length: > 0 } key)  // CON-116: downloaded once for the PC; on and off only in this folder
        {
            if (on)
            {
                if (t.Str("market") is { Length: > 0 } m) cmds.Add(Cmd("claude", "plugin", "marketplace", "add", m));
                cmds.Add(Cmd("claude", "plugin", "install", key, "--scope", "local", "-y"));
                cmds.Add(Cmd("claude", "plugin", "update", key, "--scope", "local", "-y"));
            }
            cmds.Add(Cmd("@plugin", key, on ? "on" : "off"));
        }
        else if (on)
        {
            if (get != null) cmds.Add(Try(get, bin));
            cmds.Add(t.A("run"));
        }
        else
        {
            cmds.AddRange(t.A("off").OfType<JsonArray>());
            foreach (var c in t.A("off_cut").OfType<JsonArray>()) cmds.Add(J.Arr(c.Select(x => x.Text()).Prepend("@cut")));
            foreach (var r in t.A("off_remove")) cmds.Add(Cmd("@remove", r.Text()));
        }
        Audit.Write("project_tool", ("user", user), ("project", name), ("tool", id), ("on", on), ("folder", folder));
        return Start(cfg, $"project:{name}:{id}", folder, cmds);
    }

    /// <summary>CON-118: getting the latest version of a tool already on this PC may fail (no network, a folder not
    /// ours): the one on the PC is used then.</summary>
    static JsonArray Try(JsonArray get, string bin) => bin.Length > 0 && Bin(bin) != null ? J.Arr(get.Select(x => x.Text()).Prepend("@try")) : get;

    /// <summary>CON-268: a tool's own buttons in Settings, each with its job; only while it is on. One table for every
    /// tool: a tool kind adds its line here and the page draws it with no change.</summary>
    static JsonArray ActionsOf(Cfg cfg, JsonObject t, Project pr)
    {
        if (!t.Bool("reindex") || !On(cfg, t, pr)) return new JsonArray();
        var o = new JsonObject { ["id"] = "reindex", ["job"] = JobOf("reindex:" + pr.Name) };
        lock (Jobs) if (Indexed.TryGetValue(pr.Name, out var at)) o["at"] = at;  // CON-521: never a made-up time
        return new JsonArray(o);
    }

    /// <summary>CON-269: a tool's own switches for one project; only while it is on.</summary>
    static JsonArray OptionsOf(Cfg cfg, JsonObject t, Project pr) => t.Bool("reindex") && On(cfg, t, pr)
        ? new JsonArray(new JsonObject { ["id"] = "auto_reindex", ["on"] = !cfg.Raw.Strings("reindex_auto_off").Contains(pr.Name) })
        : new JsonArray();

    static (Project?, JsonObject?) ToolOf(Cfg cfg, string name, string id) =>
        (cfg.Projects().FirstOrDefault(x => x.Name == name), cfg.Raw.A("project_tools").OfType<JsonObject>().FirstOrDefault(x => x.Str("id") == id));

    /// <summary>CON-268: run a tool's button on a project: "" or why not.</summary>
    public static string Action(Cfg cfg, string name, string id, string action, string user)
    {
        var (pr, t) = ToolOf(cfg, name, id);
        if (pr == null || t == null || !ActionsOf(cfg, t, pr).Any(a => a!.Str("id") == action)) return "no such project, tool or action";
        if (Bin(t.Str("bin")) is not { } bin) return $"{t.Str("bin")} is not on this PC: install it in Settings → Plugins first";
        Audit.Write("project_action", ("user", user), ("project", name), ("tool", id), ("action", action));
        return ReindexNow(cfg, pr, bin) ? "" : "it is running already";
    }

    /// <summary>CON-269: a tool's switch on a project: "" or why not.</summary>
    public static string Option(Cfg cfg, string name, string id, string option, bool on, string user)
    {
        var (pr, t) = ToolOf(cfg, name, id);
        if (pr == null || t == null || !OptionsOf(cfg, t, pr).Any(o => o!.Str("id") == option)) return "no such project, tool or option";
        Cfg.Set(c =>
        {
            var off = c.Strings("reindex_auto_off").Where(x => x != name).ToList();
            if (!on) off.Add(name);
            c["reindex_auto_off"] = J.Arr(off);
        });
        Audit.Write("project_option", ("user", user), ("project", name), ("tool", id), ("option", option), ("on", on));
        return "";
    }

    /// <summary>CON-268: one index run of a project, never two at once: false when one runs already.</summary>
    static bool ReindexNow(Cfg cfg, Project pr, string bin)
    {
        var key = "reindex:" + pr.Name;
        var job = new Job(key);
        lock (Jobs)
        {
            if (Jobs.TryGetValue(key, out var old) && old.State == "running") return false;
            Jobs[key] = job;
        }
        new Thread(() => Run(cfg, job, key, pr.Folders[0], IndexSteps(pr, bin))) { IsBackground = true, Name = "reindex" }.Start();
        return true;
    }

    static List<JsonArray> IndexSteps(Project pr, string bin) =>
        pr.Folders.Select(f => Cmd(bin, "cli", "index_repository", J.Dump(new JsonObject { ["repo_path"] = f }))).ToList();

    static readonly Dictionary<string, long> Due = new();
    const int Poll = 2000;  // ms between looks while a thread works or an index run is busy  // CON-115: project → when its index runs (ms); 0 while it runs with nothing new

    /// <summary>CON-115: a turn that changed files ended: index its project again, once, `reindex_delay` seconds after the
    /// last one. CON-269: only while the project's "Auto reindex" is on, and only once no thread of it works.</summary>
    public static void AfterTurn(Cfg cfg, string cwd, string? project)
    {
        cfg = Cfg.Load();  // the chat's copy is older than a toggle
        if (!cfg.Reindex || cfg.ProjectOf(cwd, project) is not { } pr || cfg.Raw.Strings("reindex_off").Contains(pr.Name)
            || cfg.Raw.Strings("reindex_auto_off").Contains(pr.Name)) return;
        var bin = cfg.Raw.A("project_tools").OfType<JsonObject>().FirstOrDefault(x => x.Bool("reindex"))?.Str("bin") is { Length: > 0 } b ? b : "codebase-memory-mcp";
        if (Bin(bin) == null) return;
        lock (Due)
        {
            var waiting = Due.ContainsKey(pr.Name);
            Due[pr.Name] = Environment.TickCount64 + cfg.ReindexDelay * 1000;
            if (waiting) return;
        }
        new Thread(() => Reindex(cfg, pr, bin)) { IsBackground = true, Name = "reindex" }.Start();
    }

    static void Reindex(Cfg cfg, Project pr, string bin)
    {
        while (true)
        {
            long wait;
            lock (Due) wait = Due[pr.Name] - Environment.TickCount64;
            if (wait > 0) { Thread.Sleep((int)Math.Min(wait, int.MaxValue)); continue; }
            if (Threads.WorkingIn(cfg, pr.Name)) { Thread.Sleep(Poll); continue; }  // CON-269: after the project's threads
            var key = "reindex:" + pr.Name;
            var job = new Job(key);
            lock (Jobs)
            {
                if (Jobs.TryGetValue(key, out var old) && old.State == "running") job = null!;  // CON-268: a run from the button
                else Jobs[key] = job;
            }
            if (job == null) { Thread.Sleep(Poll); continue; }
            lock (Due) Due[pr.Name] = 0;
            Run(cfg, job, key, pr.Folders[0], IndexSteps(pr, bin));
            lock (Due)
                if (Due[pr.Name] == 0) { Due.Remove(pr.Name); return; }  // else a turn ended meanwhile: once more
        }
    }

    internal static string Start(Cfg cfg, string key, string folder, List<JsonArray> cmds, Action? done = null)
    {
        var job = new Job(key);
        lock (Jobs)
        {
            if (Jobs.TryGetValue(key, out var old) && old.State == "running") return "it is running already";
            Jobs[key] = job;
        }
        new Thread(() => { if (Run(cfg, job, key, folder, cmds)) done?.Invoke(); }) { IsBackground = true, Name = "install" }.Start();
        return "";
    }

    static bool Run(Cfg cfg, Job job, string key, string folder, List<JsonArray> cmds)
    {
        var until = DateTime.UtcNow.AddSeconds(cfg.InstallTimeout);
        var ok = true;
        foreach (var c in cmds)
        {
            var argv = c.Select(x => x.Text().Replace("{market}", job.Market, StringComparison.Ordinal)).ToList();  // CON-185
            if (argv.Count == 0) continue;
            var optional = argv[0] == "@try";  // CON-118
            if (optional) argv.RemoveAt(0);
            if (argv.Count == 0) continue;
            if (argv[0].StartsWith('@'))  // the console's own steps (CON-103, CON-116), never a program
            {
                Say(job, string.Join(" ", argv));
                if (!Own(job, argv, folder)) { ok = false; break; }
                continue;
            }
            var shown = "$ " + string.Join(" ", argv);
            argv[0] = argv[0] == "claude" ? cfg.Claude : Bin(argv[0]) ?? argv[0];  // a program the step before installed
            Say(job, shown);
            if (Step(job, argv, folder, until)) continue;
            if (optional) { Say(job, "could not get the latest version: the one on this PC is used"); lock (job.Out) job.Why = job.What = ""; continue; }
            ok = false;
            break;
        }
        lock (job.Out)
        {
            if (ok && key.StartsWith("reindex:", StringComparison.Ordinal))  // before the state: a page that sees "ok" sees the time
                lock (Jobs) Indexed[key["reindex:".Length..]] = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            job.State = ok ? "ok" : "failed";
            if (!ok && job.Why.Length == 0) (job.Why, job.What) = WhyOf(job.Out);
        }
        Log(job.Key, ok ? "done" : $"failed: {job.Why} {job.What}".TrimEnd());
        Audit.Write("install_done", ("job", key), ("ok", ok));
        return ok;
    }

    /// <summary>A step the console does itself, only inside the folder: "" on the job's lines when it cannot.</summary>
    static bool Own(Job job, List<string> argv, string folder)
    {
        try
        {
            switch (argv[0])
            {
                case "@plugin" when argv.Count == 3:  // CON-116: the folder's local settings, as `claude plugin enable --scope local` writes them
                {
                    var file = Path.Combine(folder, ".claude", "settings.local.json");
                    var o = J.Obj(Net.ReadOr(file)) ?? new JsonObject();
                    if (o["enabledPlugins"] is not JsonObject ep) o["enabledPlugins"] = ep = new JsonObject();
                    ep[argv[1]] = argv[2] == "on";
                    Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                    Paths.WriteAtomic(file, System.Text.Encoding.UTF8.GetBytes(J.Dump(o, true) + "\n"));
                    return true;
                }
                case "@market" when argv.Count == 2:  // CON-185: the name Claude gave the marketplace of this source
                {
                    var name = CustomPlugins.Market(argv[1]);
                    if (name.Length == 0) { Say(job, "no marketplace found for " + argv[1]); return false; }
                    lock (job.Out) job.Market = name;
                    return true;
                }
                case "@cut" when argv.Count == 4:  // CON-103: from a line with the start to the end of the line with the end
                {
                    var file = Inside(folder, argv[1]);
                    if (file == null || !File.Exists(file)) return true;
                    var text = File.ReadAllText(file);
                    var i = text.IndexOf(argv[2], StringComparison.Ordinal);
                    if (i < 0) return true;
                    var j = text.IndexOf(argv[3], i, StringComparison.Ordinal);
                    if (j < 0) return true;
                    var from = text.LastIndexOf('\n', Math.Max(0, i - 1)) is var nl && nl >= 0 && i > 0 ? nl + 1 : 0;
                    var to = text.IndexOf('\n', j + argv[3].Length) is var e && e >= 0 ? e + 1 : text.Length;
                    var rest = text[..from].TrimEnd('\n') + (to < text.Length ? "\n\n" + text[to..].TrimStart('\n') : "\n");
                    File.WriteAllText(file, rest.TrimStart('\n'));
                    return true;
                }
                case "@remove" when argv.Count == 2:  // CON-103: files or folders, `*` only in the last part; a link goes, not what it points to
                {
                    var dir = Inside(folder, Path.GetDirectoryName(argv[1]) ?? "");
                    if (dir == null || !Directory.Exists(dir)) return true;
                    foreach (var x in Directory.EnumerateFileSystemEntries(dir, Path.GetFileName(argv[1])))
                    {
                        if (Directory.Exists(x) && new DirectoryInfo(x).LinkTarget == null) Directory.Delete(x, true);
                        else if (Directory.Exists(x)) Directory.Delete(x);
                        else File.Delete(x);
                    }
                    return true;
                }
            }
            Say(job, "unknown step " + argv[0]);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Say(job, e.Message);
            if (e is UnauthorizedAccessException) lock (job.Out) (job.Why, job.What) = ("denied", folder);
        }
        return false;
    }

    /// <summary>A path inside the folder, or null.</summary>
    static string? Inside(string folder, string rel)
    {
        var full = Path.GetFullPath(Path.Combine(folder, rel));
        return full == folder || full.StartsWith(folder.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar) ? full : null;
    }

    static void Log(string key, string line) => System.Console.Error.WriteLine($"plugins [{key}] {line}");

    /// <summary>A job's line: to the agent's log (CON-118), and the last ones kept to tell why it failed.</summary>
    static void Say(Job job, string? line)
    {
        if (line == null) return;
        Log(job.Key, line);
        lock (job.Out)
        {
            job.Out.Add(line.Length > 300 ? line[..300] : line);
            if (job.Out.Count > Keep) job.Out.RemoveAt(0);
        }
    }

    static readonly System.Text.RegularExpressions.Regex Denied = new(@"EACCES|EPERM|permission denied|access to the path .* is denied|operation not permitted",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Offline = new(@"ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|could not resolve host|failed to connect|network is unreachable|timed out|curl: \((?:6|7|28|35|52|56)\)",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Full = new(@"ENOSPC|no space left on device|disk quota exceeded",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Status = new(@"(?:status(?: code)?:?\s*|returned error:\s*|HTTP(?:/[\d.]+)?\s+|\bE)([45]\d\d)\b",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Exit = new(@"^exit code (-?\d+)$");
    static readonly System.Text.RegularExpressions.Regex PathIn = new(@"(?:\bpath\s+|')(/[^\s']+)");

    /// <summary>CON-118: why a job failed, from its last lines, and one short word about it, never a line itself:
    /// (denied, the folder), (disk, ""), (refused or http, the status), (network, ""), or (failed, the exit code).</summary>
    internal static (string, string) WhyOf(IReadOnlyList<string> lines)
    {
        var first = lines.ToList().FindIndex(l => Denied.IsMatch(l));
        if (first >= 0)
        {
            var where = lines.Skip(first).Select(l => PathIn.Match(l)).FirstOrDefault(m => m.Success)?.Groups[1].Value ?? "";
            return ("denied", where);
        }
        if (lines.Any(l => Full.IsMatch(l))) return ("disk", "");
        if (Last(Status) is { Length: > 0 } status) return (status is "401" or "403" or "451" ? "refused" : "http", status);
        return lines.Any(l => Offline.IsMatch(l)) ? ("network", "") : ("failed", Last(Exit));

        string Last(System.Text.RegularExpressions.Regex r) => lines.Reverse().Select(l => r.Match(l)).FirstOrDefault(m => m.Success)?.Groups[1].Value ?? "";
    }

    /// <summary>CON-118: `npm install -g` on Linux and macOS into ~/.local when npm's global folder is not the user's (a
    /// system Node under /usr/local), as `npm config set prefix ~/.local` would; the program then sits in ~/.local/bin.</summary>
    static string? NpmUserPrefix(Job job, List<string> argv, string folder)
    {
        if (OperatingSystem.IsWindows() || Path.GetFileName(argv[0]) != "npm" || !argv.Any(a => a is "-g" or "--global")
            || argv.Any(a => a.StartsWith("--prefix")) || Environment.GetEnvironmentVariable("npm_config_prefix") is { Length: > 0 }
            || Environment.GetEnvironmentVariable("NPM_CONFIG_PREFIX") is { Length: > 0 }) return null;
        string prefix;
        try
        {
            var psi = Proc.Info([argv[0], "prefix", "-g"]);
            psi.WorkingDirectory = folder;
            psi.RedirectStandardOutput = psi.RedirectStandardError = true;
            using var p = Process.Start(psi)!;
            prefix = p.StandardOutput.ReadToEnd().Trim();
            if (!p.WaitForExit(15000) || p.ExitCode != 0 || prefix.Length == 0) return null;
        }
        catch (System.ComponentModel.Win32Exception) { return null; }
        var modules = Path.Combine(prefix, "lib", "node_modules");
        var dir = Directory.Exists(modules) ? modules : prefix;
        try
        {
            var probe = Path.Combine(dir, ".dalan-" + Guid.NewGuid().ToString("N"));
            File.WriteAllBytes(probe, []);
            File.Delete(probe);
            return null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            var mine = Path.Combine(Paths.User, ".local");
            Say(job, $"npm's global folder {dir} is not this user's: installing into {mine}");
            return mine;
        }
    }

    static bool Step(Job job, List<string> argv, string folder, DateTime until)
    {
        var npmPrefix = NpmUserPrefix(job, argv, folder);
        var psi = Proc.Info(argv);
        ConsoleNetwork.Apply(psi.Environment);  // CON-496: a step and its child processes take the connection that is on
        psi.WorkingDirectory = folder;
        psi.RedirectStandardOutput = psi.RedirectStandardError = true;
        psi.RedirectStandardInput = true;  // an installer that asks gets an empty answer, never a hang
        if (npmPrefix != null) psi.Environment["npm_config_prefix"] = npmPrefix;
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        psi.Environment["PATH"] = string.Join(Path.PathSeparator, new[] { Path.Combine(Paths.User, ".local/bin"), Path.Combine(Paths.User, ".cargo/bin") }.Append(path));
        try
        {
            using var p = Process.Start(psi)!;
            p.StandardInput.Close();
            p.OutputDataReceived += (_, e) => Say(job, e.Data);
            p.ErrorDataReceived += (_, e) => Say(job, e.Data);
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            var left = (int)Math.Max(1000, (until - DateTime.UtcNow).TotalMilliseconds);
            if (!p.WaitForExit(left))
            {
                try { p.Kill(true); } catch (InvalidOperationException) { }
                Say(job, "stopped: it ran too long (install_timeout)");
                lock (job.Out) job.Why = "timeout";
                return false;
            }
            p.WaitForExit();
            if (p.ExitCode != 0) Say(job, $"exit code {p.ExitCode}");
            return p.ExitCode == 0;
        }
        catch (System.ComponentModel.Win32Exception e)
        {
            Say(job, $"cannot start {argv[0]}: {e.Message}");
            lock (job.Out) (job.Why, job.What) = ("missing", Path.GetFileName(argv[0]));
            return false;
        }
    }

    /// <summary>The `plugins` or `project_tools` setting from the CLI: (list, "") or (null, why).</summary>
    public static (JsonArray?, string) Check(JsonNode? raw, bool project)
    {
        if (raw is not JsonArray a || a.Count > 30) return (null, "a JSON list of at most 30 items");
        var ids = new HashSet<string>();
        foreach (var x in a)
        {
            if (x is not JsonObject o || o.Str("id") is not { Length: > 0 and <= 40 } id || !ids.Add(id)) return (null, "each item needs its own id");
            if (project && (o.Str("plugin").Length > 0 || o.Bool("reindex"))) continue;  // CON-115, CON-116: the console builds its steps
            var cmds = project ? new[] { o["run"] } : o.A("install").ToArray();
            if (cmds.Length == 0 || cmds.Any(c => c is not JsonArray ca || ca.Count == 0 || ca.Any(y => y.Text().Length == 0)))
                return (null, $"{id}: {(project ? "run (or plugin, or reindex)" : "install")} is a list of commands, each a list of words");
        }
        return ((JsonArray)a.DeepClone(), "");
    }
}
