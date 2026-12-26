using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>`dalan console ...`: the web console's commands.</summary>
public static class ConsoleCommand
{
    /// <summary>CON-35: true when `dalan run` runs the console (CON-29): it starts it again after an exit, so the page's
    /// Restart really restarts. By hand (`serve`) it only reloads.</summary>
    public static bool InsideAgent { get; set; }

    /// <summary>CON-53: the agent's checked update for ⚙︎ Check for update (set only under its launcher; null by hand).
    /// It reports each step and returns the last one; on "ready" the agent restarts into the new version by itself.</summary>
    public static Func<Action<UpdateStep>, Task<UpdateStep>>? Update { get; set; }

    const string Help = """
        Console: a web page for AI chat and a terminal on this PC (chat + terminal), behind the Dalan gateway.

          setup [--name NAME] [--no-service] [--no-open]
                                     all of it once, on Linux: the Dalan site (only you, with your passkey), on, a
                                     project for this folder, and the dalan service runs the console (no serve needed)
          serve                      run the server by hand (the dalan service runs it for the setup's site)
          init                       make the gateway secret and print it (give it to the gateway), once
          enable | disable           turn the console on / off (off by default)
          info [--json]              on/off, the address and the public URL (what a bot or Dalan shows as the link)
          health [--live] [--json]   the AI CLI version vs the tested one; --live also tests the stream-json protocol
          accounts list | add NAME | edit NAME [--label T] [--note T] | remove NAME
                                     add reads the setup-token (`claude setup-token`) from stdin
          codex-accounts list | add NAME [--api-key] [--label T] [--note T] | edit NAME [--label T] [--note T]
                         | remove NAME | default NAME
                                     Codex accounts (CON-62..65): add signs in with ChatGPT here (a device code),
                                     or with --api-key reads the key from stdin
          projects list | add NAME PATH... | remove NAME [PATH...] | icon NAME ICON [COLOR]
                                     a project: a name and its folders; a session belongs to one project (add appends folders);
                                     icon: its icon and colour on the page (CON-72; `projects icon` alone lists them)
          memory list [--json] | add [--project NAME] TEXT... | remove ID | max N
                                     rules every Claude and Codex gets, on any account (all projects, or one)
          prs [on | off | interval N]
          plugins [set JSON | tools JSON]   the plugins Settings suggest (CON-102), a project's buttons (CON-103)
                                     the pull requests the console watches (CON-92); on/off; seconds between checks (60)
          network KEY VALUE          probe, interval, timeout, failures, retry, download_mb, install_timeout, stall_timeout, confirm, reality_host, reality_port, profiles or direct
          programs | installer claude|codex URL   Claude Code and Codex here; their official installer (CON-281, CON-282)
          plan-page claude|codex URL|none   the provider's page an account's plan button opens (CON-451)
          usage-page claude URL|none   Claude's own usage page an account's button opens (CON-464)
          shell on | off             the 🐚 Shell tab (a real shell, not bound by the project folders); on by default, also in ⚙︎ Settings
          auth proxy | dalan         who gets in: proxy = the gateway's secret header (default); dalan = Dalan's "Only me,
                                     with my passkey" (it can add no header: local agent + forwarded host + passkey check)
          url https://HOST           the public address (the link, and the host Dalan forwards for); only here, never the page
          name [TEXT]                the installed app's name; no TEXT = Console
          port N                     the loopback port (default 8792)
          gateway [on|off]           the Local AI Gateway for programs on this computer (docs/AI-GATEWAY.md)
          gateway port N | token     its port (default 8793); a new token, in its file
          gateway KEY VALUE          one of its limits (gateway_*)
          audit [N]                  the last N audit lines
          sessions SID... [--json]   how the Sessions page shows them: {sid: {title, allowed, archived}}
          sessions archive SID on|off
          wipe                       delete the console's whole folder (settings, accounts, key, log)
        """;

    /// <summary>More lines of the help, for the commands that log in and run without Dalan.</summary>
    const string AloneHelp = """
          start                      this program without Dalan: run the console, and start it again after a crash
          open [--no-open]           log in on this computer: a link that works once, for 60 seconds
          auth local                 only this computer gets in, with `open` (as after a new install)
          version                    the version of this program
        """;

    public static int Start(string[] argv) => Safely(() => Run(argv));

    /// <summary>A command that cannot be done says why on stderr and ends with 1.</summary>
    public static int Safely(Func<int> run)
    {
        try { return run(); }
        catch (Exception e) when (e is ArgumentException or InvalidDataException or PlatformNotSupportedException or IOException)
        {
            System.Console.Error.WriteLine($"error: {e.Message}");
            return 1;
        }
    }

    /// <summary>CON-28: the console's half of `dalan console setup`: the site's address, `auth dalan`, on, and the
    /// folder as a project when there is none. Returns the console's port and the project added ("" when none).</summary>
    public static (int Port, string Project) Prepare(string url, string folder)
    {
        if (!url.StartsWith("https://", StringComparison.Ordinal)) throw new ArgumentException($"not an https address: {url}");
        var cfg = Cfg.Load();
        var project = "";
        JsonArray? projects = null;
        if (cfg.Projects().Count == 0)
        {
            project = Path.GetFileName(Policy.Real(folder).TrimEnd(Path.DirectorySeparatorChar)) is { Length: > 0 } n ? n : "home";
            var (ps, why) = Policy.CheckProjects(new JsonArray(new Project(project, [folder]).Json()));
            projects = ps ?? throw new ArgumentException(why);
        }
        Cfg.Set(c =>
        {
            c["public_url"] = url.TrimEnd('/');
            c["auth"] = J.Merge(cfg.Auth, new JsonObject { ["provider"] = "dalan" });
            c["enabled"] = true;
            if (projects != null) c["projects"] = projects;
        });
        Audit.Write("setup", ("url", url.TrimEnd('/')), ("project", project));
        return (cfg.Port, project);
    }

    static void Say(string s) => System.Console.WriteLine(s);

    /// <summary>The value after an option, or null.</summary>
    static string? Option(string[] args, string name) => Array.IndexOf(args, name) is var i and >= 0 && i + 1 < args.Length ? args[i + 1] : null;

    static void SayHelp() => Say(Help.Trim() + "\n\n" + AloneHelp);

    static int Usage()
    {
        SayHelp();
        return 1;
    }

    static void SetCfg(string what, JsonNode? value, Action<JsonObject> change)
    {
        Cfg.Set(change);
        Audit.Write("settings_changed", (what, value), ("via", "cli"));
    }

    /// <summary>CON-33, CON-516: `console gateway …`. It never prints the token.</summary>
    static int GatewayCmd(Cfg cfg, string[] args)
    {
        switch (args)
        {
            case []:
                Say($"AI Gateway {(cfg.GatewayOn() ? "on" : "off")}: http://127.0.0.1:{cfg.GatewayPort()}");
                Say($"token file: {Paths.GatewayToken}");
                return 0;
            case ["on" or "off"]:
                SetCfg("gateway_on", args[0] == "on", c => c["gateway_on"] = args[0] == "on");
                if (args[0] == "on") GatewayToken.Ensure();
                Say($"AI Gateway {args[0]}");
                return 0;
            case ["port", var text] when int.TryParse(text, out var port):
                if (GatewaySettings.PortWhy(cfg, port) is { Length: > 0 } why) throw new ArgumentException(why);
                SetCfg("gateway_port", port, c => c["gateway_port"] = port);
                Say($"AI Gateway port {port}");
                return 0;
            case ["token"]:
                GatewayToken.New();
                Audit.Write("gateway_token_new", ("via", "cli"));
                Say($"new token in {Paths.GatewayToken}");
                return 0;
            case [var key, var value] when GatewaySettings.Read(key, value) is { } read:
                SetCfg(key, read, c => c[key] = read.DeepClone());
                Say($"{key} {value}");
                return 0;
            default:
                return Usage();
        }
    }

    /// <summary>CON-33: `dalan console memory ...`.</summary>
    static int MemoryCmd(Cfg cfg, string[] args, bool json)
    {
        switch (args.FirstOrDefault() ?? "list")
        {
            case "list":
                if (json) { Say(J.Dump(Memory.Json(cfg))); return 0; }
                foreach (var i in Memory.Items().OfType<JsonObject>())
                    Say($"{i.Str("id")}  [{(i.Str("project") is { Length: > 0 } p ? p : "all")}]  {i.Str("text").Replace("\n", " / ")}");
                var j = Memory.Json(cfg);
                Say($"({j.Long("used")} of {j.Long("max")} characters; store: {Paths.Home})");
                return 0;
            case "add" when args.Length > 1:
            {
                var rest = args[1..].ToList();
                string? project = null;
                if (rest.IndexOf("--project") is var at and >= 0 && at + 1 < rest.Count)
                {
                    project = rest[at + 1];
                    rest.RemoveRange(at, 2);
                }
                var text = string.Join(' ', rest);
                var id = Memory.Add(cfg, text, project);
                Audit.Write("memory_added", ("id", id), ("project", project), ("text", text), ("via", "cli"));
                Say($"{id} added");
                return 0;
            }
            case "remove" when args.Length == 2:
            {
                var ok = Memory.Remove(args[1]);
                Audit.Write("memory_removed", ("id", args[1]), ("ok", ok), ("via", "cli"));
                Say(ok ? "removed" : "no such rule");
                return ok ? 0 : 1;
            }
            case "max" when args.Length == 2 && int.TryParse(args[1], out var n) && n is >= 0 and <= 200000:
                SetCfg("memory_chars", n, c => c["memory_chars"] = n);
                Say($"memory holds at most {n} characters");
                return 0;
        }
        return Usage();
    }

    static int Run(string[] argv)
    {
        if (argv.Length == 0 || argv[0] is "-h" or "--help" or "help") { SayHelp(); return 0; }
        var (cmd, args) = (argv[0], argv[1..]);
        var json = args.Contains("--json");
        var cfg = Cfg.Load();
        switch (cmd)
        {
            case "serve":
                return Api.Serve();
            case "prepare" when Option(args, "--url") is { } site && Option(args, "--folder") is { } folder && json:  // CON-468
            {
                var (port, project) = Prepare(site, folder);
                using var stdout = System.Console.OpenStandardOutput();
                stdout.Write(System.Text.Encoding.UTF8.GetBytes(J.Dump(new JsonObject { ["v"] = 1, ["port"] = port, ["project"] = project }) + "\n"));
                return 0;
            }
            case "init":
            {
                var had = Store.Secret("gateway", create: false).Length > 0;
                var v = Store.Secret("gateway");
                Store.Secret("cookie");
                Audit.Write("init", ("new_secret", !had));
                Say($"gateway secret ({(had ? "kept" : "new")}). The gateway must send it on every request as {cfg.Auth.Str("header", "X-Console-Auth")}: {v}");
                return 0;
            }
            case "enable" or "disable":
                if (cmd == "enable" && Store.Secret("gateway", create: false).Length == 0 && cfg.Auth.Str("provider") != "dalan" && !cfg.Local)
                {
                    Say("run `dalan console init` first (no gateway secret)");
                    return 1;
                }
                Cfg.Set(c => c["enabled"] = cmd == "enable");
                Audit.Write(cmd);
                Say($"console {(cmd == "enable" ? "on" : "off")}");
                return 0;
            case "info":
            {
                var info = new JsonObject
                {
                    ["enabled"] = cfg.Enabled, ["url"] = cfg.PublicUrl, ["shell"] = cfg.ShellEnabled, ["local"] = $"http://{cfg.Bind}:{cfg.Port}",
                    ["secret_set"] = Store.Secret("gateway", create: false).Length > 0,
                };
                Say(json ? J.Dump(info, true) : $"{(cfg.Enabled ? "on" : "OFF")} · {info.Str("local")} · {(cfg.PublicUrl.Length > 0 ? cfg.PublicUrl : "(no public URL)")}");
                return 0;
            }
            case "health":
            {
                var r = Health.Check(cfg, args.Contains("--live"));
                if (json) Say(J.Dump(r, true));
                else
                {
                    Say($"{r.Str("status").ToUpperInvariant()}: {r.O("version").Str("message")}");
                    if (r["live"] is JsonObject l) Say($"live: {l.Str("status")}: {l.Str("message")}");
                }
                return r.Str("status") == "error" ? 2 : 0;
            }
            case "accounts":
                switch (args.FirstOrDefault() ?? "list")
                {
                    case "list":
                        foreach (var a in Accounts.List()) Say($"{a.Str("name")} {a.Str("added")} {a.Str("note")}".TrimEnd());
                        Say($"(store: {Paths.Home})");
                        return 0;
                    case "add" when args.Length > 1:
                        Accounts.Add(args[1], System.Console.In.ReadToEnd());
                        Audit.Write("account_added", ("name", args[1]), ("via", "cli"));
                        Say($"{args[1]} added to {Paths.Home}");
                        return 0;
                    case "edit" when args.Length > 1:
                    {
                        string? Opt(string f) => Array.IndexOf(args, f) is var i and >= 0 && i + 1 < args.Length ? args[i + 1] : null;
                        Accounts.Edit(args[1], Opt("--label"), Opt("--note"));
                        Audit.Write("account_edited", ("name", args[1]), ("via", "cli"));
                        Say($"{args[1]} edited");
                        return 0;
                    }
                    case "remove" when args.Length > 1:
                        Say(Accounts.Remove(args[1]) ? "removed" : "no such account");
                        Audit.Write("account_removed", ("name", args[1]), ("via", "cli"));
                        return 0;
                }
                return Usage();
            case "codex-accounts":
                return CodexCmd(cfg, args);
            case "projects":
                return Projects(cfg, args);
            case "memory":
                return MemoryCmd(cfg, args, json);
            case "plugins" when args.Length == 0:  // CON-102
                foreach (var p in Plugins.Json(cfg).A("plugins").OfType<JsonObject>()) Say($"{p.Str("id"),-16} {(p.Bool("installed") ? "installed" : "missing")}  {p.Str("url")}");
                return 0;
            case "plugins" when args.Length == 2 && args[0] is "set" or "tools":
            {
                var tools = args[0] == "tools";
                var (list, why) = Plugins.Check(J.Parse(args[1]), tools);
                if (list == null) { System.Console.Error.WriteLine(why); return 1; }
                var key = tools ? "project_tools" : "plugins";
                SetCfg(key, list, c => c[key] = list.DeepClone());
                Say($"{key}: {list.Count}");
                return 0;
            }
            case "network" when args.Length == 2:
                ConsoleNetwork.Configure(args[0], args[1]);
                return 0;
            case "programs" when args.Length == 0:  // CON-281
                foreach (var (id, p) in Installers.Json(cfg))
                    Say($"{id,-7} {(p.Bool("found") ? $"{p.Str("version")} {p.Str("path")}" : "missing")}  installer: {p.Str("command")}");
                return 0;
            case "installer" when args.Length == 2 && Installers.Ids.Contains(args[0]) && Installers.ValidUrl(args[1]):  // CON-282
                SetCfg(args[0] + "_installer", args[1], c => c[args[0] + "_installer"] = args[1]);
                Say($"{args[0]} installer {args[1]}");
                return 0;
            case "plan-page" when args.Length == 2 && args[0] is ("claude" or "codex") && (args[1] == "none" || Cfg.ValidPage(args[1])):  // CON-451
                SetCfg("plan_page_" + args[0], args[1] == "none" ? "" : args[1], c => c["plan_page_" + args[0]] = args[1] == "none" ? "" : args[1]);
                Say($"{args[0]} plan page {args[1]}");
                return 0;
            case "usage-page" when args.Length == 2 && args[0] == "claude" && (args[1] == "none" || Cfg.ValidPage(args[1])):  // CON-464
                SetCfg("usage_page_claude", args[1] == "none" ? "" : args[1], c => c["usage_page_claude"] = args[1] == "none" ? "" : args[1]);
                Say($"claude usage page {args[1]}");
                return 0;
            case "prs" when args.Length == 0:  // CON-92
                foreach (var line in PrWatch.Lines()) Say(line);
                Say(cfg.PrWatch ? $"watching every {cfg.PrWatchInterval} s" : "off");
                return 0;
            case "prs" when args.Length == 1 && args[0] is "on" or "off":
                SetCfg("pr_watch", args[0] == "on", c => c["pr_watch"] = args[0] == "on");
                Say($"pr watch {args[0]}");
                return 0;
            case "prs" when args.Length == 2 && args[0] == "interval" && long.TryParse(args[1], out var secs) && secs >= 1:
                SetCfg("pr_watch_interval", secs, c => c["pr_watch_interval"] = secs);
                Say($"pr watch every {secs} s");
                return 0;
            case "shell" when args.Length == 1 && args[0] is "on" or "off":
                SetCfg("shell_enabled", args[0] == "on", c => c["shell_enabled"] = args[0] == "on");
                Say($"shell {args[0]}");
                return 0;
            case "open" when args is [] or ["--no-open"]:  // CON-471
                return LocalLogin.Open(cfg, browser: args.Length == 0);
            case "auth" when args.Length == 1 && args[0] is "proxy" or "dalan" or LocalLogin.Provider:
                SetCfg("auth_provider", args[0], c => c["auth"] = J.Merge(cfg.Auth, new JsonObject { ["provider"] = args[0] }));
                Say($"auth {args[0]}");
                return 0;
            case "url" when args.Length == 1 && args[0].StartsWith("https://"):
                SetCfg("public_url", args[0].TrimEnd('/'), c => c["public_url"] = args[0].TrimEnd('/'));
                Say($"public url {args[0].TrimEnd('/')}");
                return 0;
            case "name":
            {
                var n = string.Join(' ', args).Trim();
                n = n.Length > 40 ? n[..40] : n;
                SetCfg("app_name", n, c => c["app_name"] = n);
                Say($"app name {(n.Length > 0 ? n : "Console")}");
                return 0;
            }
            case "gateway":
                return GatewayCmd(cfg, args);
            case "port" when args.Length == 1 && int.TryParse(args[0], out var port) && port is > 0 and < 65536:
                if (port == cfg.GatewayPort()) throw new ArgumentException("this is the AI Gateway's port");
                SetCfg("port", port, c => c["port"] = port);
                Say($"port {port} (restart the service)");
                return 0;
            case "sessions" when args.Length == 3 && args[0] == "archive" && args[2] is "on" or "off":
                Sessions.SetArchived(args[1], args[2] == "on");
                Audit.Write("session_archived", ("sid", args[1]), ("archived", args[2] == "on"), ("via", "cli"));
                Say($"{args[1]} archived {args[2]}");
                return 0;
            case "sessions":
            {
                var arch = Sessions.Archived();
                var res = new JsonObject();
                foreach (var sid in args.Where(a => Sessions.Sid().IsMatch(a)))
                {
                    var s = Sessions.Find(cfg, sid);
                    res[sid] = new JsonObject { ["title"] = s?.Str("title") ?? "", ["allowed"] = s?.Bool("allowed") ?? false, ["archived"] = arch.Contains(sid) };
                }
                Say(J.Dump(res));
                return 0;
            }
            case "audit":
                foreach (var e in Audit.Tail(args.Length > 0 && int.TryParse(args[0], out var n2) ? n2 : 50)) Say(J.Dump(e));
                return 0;
            case "wipe":
                if (Directory.Exists(Paths.Home)) Directory.Delete(Paths.Home, true);
                Say($"deleted {Paths.Home}");
                return 0;
        }
        return Usage();
    }

    static int CodexCmd(Cfg cfg, string[] args)
    {
        string? Opt(string f) => Array.IndexOf(args, f) is var i and >= 0 && i + 1 < args.Length ? args[i + 1] : null;
        switch (args.FirstOrDefault() ?? "list")
        {
            case "list":
                var def = CodexAccounts.Default(cfg);
                foreach (var a in CodexAccounts.List())
                    Say($"{(a.Str("name") == def ? "*" : " ")} {a.Str("name")} {a.Str("added")} {(a.Bool("ready") ? "" : "(no sign-in) ")}{a.Str("note")}".TrimEnd());
                return 0;
            case "add" when args.Length > 1:
                if (args.Contains("--api-key")) CodexAccounts.AddKey(cfg, args[1], System.Console.In.ReadToEnd(), Opt("--label") ?? "", Opt("--note") ?? "");
                else if (CodexAccounts.LoginHere(cfg, args[1], Opt("--label") ?? "", Opt("--note") ?? "") is var code and not 0)
                {
                    Say("codex login failed; nothing was added");
                    return code;
                }
                Audit.Write("codex_account_added", ("name", args[1]), ("via", "cli"), ("way", args.Contains("--api-key") ? "key" : "chatgpt"));
                Say($"{args[1]} added");
                return 0;
            case "edit" when args.Length > 1:
                CodexAccounts.Edit(args[1], Opt("--label"), Opt("--note"));
                Audit.Write("codex_account_edited", ("name", args[1]), ("via", "cli"));
                Say($"{args[1]} edited");
                return 0;
            case "remove" when args.Length > 1:
                var ok = CodexAccounts.Remove(args[1]);
                Audit.Write("codex_account_removed", ("name", args[1]), ("via", "cli"), ("ok", ok));
                Say(ok ? "removed" : "no such Codex account");
                return ok ? 0 : 1;
            case "default" when args.Length > 1:
                if (!CodexAccounts.Exists(args[1])) throw new ArgumentException($"no Codex account {args[1]}");
                if (Accounts.Suspended("codex", args[1])) throw new ArgumentException($"the Codex account {args[1]} is suspended");
                CodexAccounts.SetDefault(args[1], "cli");
                Say($"{args[1]} (Codex) is the default account");  // CON-321: one default for both engines
                return 0;
        }
        return Usage();
    }

    static int Projects(Cfg cfg, string[] args)
    {
        var sub = args.FirstOrDefault() ?? "list";
        var ps = cfg.Projects();
        if (sub == "icon" && args.Length < 3)
        {
            Say($"icons: {string.Join(" ", Project.Icons)}\ncolours: {string.Join(" ", Project.Colors)}");
            return args.Length == 1 ? 0 : 1;
        }
        if (sub is "add" or "remove" or "icon" && args.Length > 1)
        {
            var (name, paths) = (args[1], args[2..].Select(Policy.Real).ToList());
            var p = ps.FirstOrDefault(x => x.Name == name);
            if (sub == "icon")
            {
                if (p == null) { Say($"no project {name}"); return 1; }
                ps[ps.IndexOf(p)] = p with { Icon = args[2], Color = args.Length > 3 ? args[3] : p.Color };  // CON-72
            }
            else if (sub == "add")
            {
                if (p != null) p.Folders.AddRange(paths);
                else ps.Add(new Project(name, paths));
            }
            else if (p != null)
            {
                var left = paths.Count > 0 ? p.Folders.Where(f => !paths.Contains(f)).ToList() : [];
                if (left.Count > 0) ps[ps.IndexOf(p)] = p with { Folders = left };
                else ps.Remove(p);
            }
            var (checkedPs, why) = Policy.CheckProjects(new JsonArray(ps.Select(x => (JsonNode?)x.Json()).ToArray()));
            if (checkedPs == null) { Say(why); return 1; }
            SetCfg("projects", checkedPs, c => c["projects"] = checkedPs.DeepClone());
            ps = Cfg.Load().Projects();
        }
        else if (sub != "list") return Usage();
        Say(ps.Count > 0 ? string.Join("\n", ps.Select(p => $"{p.Name}: {string.Join("  ", p.Folders)}" + (p.Icon.Length > 0 ? $"  [{p.Icon} {p.Color}]" : ""))) : "(none: no session can be opened)");
        return 0;
    }
}
