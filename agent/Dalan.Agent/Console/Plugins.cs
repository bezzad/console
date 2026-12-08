using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-102: the token-saving plugins Settings suggest, each installed by its own installer from its GitHub on a
/// click; CON-103: a project's buttons (OpenSpec, RTK) run in its first folder. The commands come from the settings, never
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

    public static JsonArray ProjectDefaults() => new(
        new JsonObject
        {
            ["id"] = "openspec", ["url"] = "https://github.com/Fission-AI/OpenSpec", ["bin"] = "openspec", ["on_dir"] = "openspec",
            ["get"] = Cmd("npm", "install", "-g", "@fission-ai/openspec@latest"), ["run"] = Cmd("openspec", "init", "--tools", "claude"),
        },
        new JsonObject
        {
            ["id"] = "rtk", ["url"] = "https://github.com/rtk-ai/rtk", ["bin"] = "rtk", ["on_text"] = "rtk", ["needs"] = "rtk",
            ["run"] = Cmd("rtk", "init", "--auto-patch"),
        });

    sealed class Job
    {
        public string State = "running";  // running, ok, failed
        public readonly List<string> Out = new();
        public JsonObject Json() { lock (Out) return new() { ["state"] = State, ["out"] = J.Arr(Out) }; }
    }

    static readonly Dictionary<string, Job> Jobs = new();
    static readonly string[] UserBins = [".local/bin", ".cargo/bin", ".npm-global/bin", "bin"];

    /// <summary>A program on PATH, else in the usual user folders (a service's PATH is short, like CON-81).</summary>
    static string? Bin(string name) => Proc.Which(name) ?? UserBins
        .Select(d => Path.Combine(Paths.User, d, name)).Append("/usr/local/bin/" + name).Append("/opt/homebrew/bin/" + name).FirstOrDefault(File.Exists);

    static bool Installed(JsonObject p) =>
        p.Str("bin") is { Length: > 0 } b ? Bin(b) != null
        : p.Str("plugin") is { Length: > 0 } k && J.Obj(Net.ReadOr(Path.Combine(Paths.Claude, "plugins", "installed_plugins.json")))?.O("plugins").ContainsKey(k) == true;

    /// <summary>A command list runs here: `sh` only on Linux and macOS.</summary>
    static bool Runs(IEnumerable<JsonNode?> cmds) => !OperatingSystem.IsWindows() || cmds.All(c => (c as JsonArray)?.FirstOrDefault()?.Text() != "sh");

    static JsonObject? JobOf(string key) { lock (Jobs) return Jobs.TryGetValue(key, out var j) ? j.Json() : null; }

    static bool On(JsonObject t, string folder)
    {
        if (t.Str("on_dir") is { Length: > 0 } d) return Directory.Exists(Path.Combine(folder, d));
        if (t.Str("on_text") is not { Length: > 0 } w) return false;
        if (File.Exists(Path.Combine(folder, w.ToUpperInvariant() + ".md"))) return true;
        var md = Net.ReadOr(Path.Combine(folder, "CLAUDE.md")) ?? "";
        return md.Contains(w, StringComparison.OrdinalIgnoreCase);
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
        foreach (var pr in cfg.Projects())
            projects.Add((JsonNode)new JsonObject
            {
                ["name"] = pr.Name, ["folder"] = pr.Folders[0],
                ["tools"] = new JsonArray(cfg.Raw.A("project_tools").OfType<JsonObject>().Select(t => (JsonNode)new JsonObject
                {
                    ["id"] = t.Str("id"), ["url"] = t.Str("url"), ["on"] = On(t, pr.Folders[0]), ["job"] = JobOf($"project:{pr.Name}:{t.Str("id")}"),
                }).ToArray()),
            });
        return new JsonObject { ["plugins"] = list, ["missing"] = missing, ["projects"] = projects };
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

    /// <summary>Run a project's tool in its first folder: "" or why not.</summary>
    public static string Project(Cfg cfg, string name, string id, string user)
    {
        var pr = cfg.Projects().FirstOrDefault(x => x.Name == name);
        var t = cfg.Raw.A("project_tools").OfType<JsonObject>().FirstOrDefault(x => x.Str("id") == id);
        if (pr == null || t == null) return "no such project or tool";
        if (t.Str("bin") is { Length: > 0 } b && Bin(b) == null && t["get"] is not JsonArray)
            return $"{(t.Str("needs") is { Length: > 0 } n ? n : b)} is not on this PC: install it in Settings → Plugins first";
        var cmds = new List<JsonArray>();
        if (t.Str("bin") is { Length: > 0 } bin && Bin(bin) == null && t["get"] is JsonArray get) cmds.Add(get);
        cmds.Add(t.A("run"));
        Audit.Write("project_tool", ("user", user), ("project", name), ("tool", id), ("folder", pr.Folders[0]));
        return Start(cfg, $"project:{name}:{id}", pr.Folders[0], cmds);
    }

    static string Start(Cfg cfg, string key, string folder, List<JsonArray> cmds)
    {
        var job = new Job();
        lock (Jobs)
        {
            if (Jobs.TryGetValue(key, out var old) && old.State == "running") return "it is running already";
            Jobs[key] = job;
        }
        new Thread(() => Run(cfg, job, key, folder, cmds)) { IsBackground = true, Name = "install" }.Start();
        return "";
    }

    static void Run(Cfg cfg, Job job, string key, string folder, List<JsonArray> cmds)
    {
        var until = DateTime.UtcNow.AddSeconds(cfg.InstallTimeout);
        var ok = true;
        foreach (var c in cmds)
        {
            var argv = c.Select(x => x.Text()).ToList();
            if (argv.Count == 0) continue;
            argv[0] = argv[0] == "claude" ? cfg.Claude : Bin(argv[0]) ?? argv[0];  // a program the step before installed
            Say(job, "$ " + string.Join(" ", c.Select(x => x.Text())));
            if (!Step(job, argv, folder, until)) { ok = false; break; }
        }
        lock (job.Out) job.State = ok ? "ok" : "failed";
        Audit.Write("install_done", ("job", key), ("ok", ok));
    }

    static void Say(Job job, string? line)
    {
        if (line == null) return;
        lock (job.Out)
        {
            job.Out.Add(line.Length > 300 ? line[..300] : line);
            if (job.Out.Count > Keep) job.Out.RemoveAt(0);
        }
    }

    static bool Step(Job job, List<string> argv, string folder, DateTime until)
    {
        var psi = Proc.Info(argv);
        psi.WorkingDirectory = folder;
        psi.RedirectStandardOutput = psi.RedirectStandardError = true;
        psi.RedirectStandardInput = true;  // an installer that asks gets an empty answer, never a hang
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
                return false;
            }
            p.WaitForExit();
            if (p.ExitCode != 0) Say(job, $"exit code {p.ExitCode}");
            return p.ExitCode == 0;
        }
        catch (System.ComponentModel.Win32Exception e)
        {
            Say(job, $"cannot start {argv[0]}: {e.Message}");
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
            var cmds = project ? new[] { o["run"] } : o.A("install").ToArray();
            if (cmds.Length == 0 || cmds.Any(c => c is not JsonArray ca || ca.Count == 0 || ca.Any(y => y.Text().Length == 0)))
                return (null, $"{id}: {(project ? "run" : "install")} is a list of commands, each a list of words");
        }
        return ((JsonArray)a.DeepClone(), "");
    }
}
