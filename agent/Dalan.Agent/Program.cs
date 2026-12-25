using System.Reflection;
using System.Runtime.InteropServices;
using Dalan.Agent;

if (Environment.GetEnvironmentVariable("DALAN_SSH_PIPE") is { } pipe && pipe.StartsWith("dalan-ssh-", StringComparison.Ordinal))
    return Dalan.WebConsole.NetworkSsh.AskPass(pipe);

// The Dalan agent: "dalan login <key>" once, then "dalan http 3000 --name mysite".
// CON-01: "dalan console ..." is the web console, in this same file; it reads its own arguments.
// CON-28: "dalan console setup" also needs the agent's config and Dalan, so the agent runs it.
// AGT-35: "dalan console proof" (run by sudo for setup and "passkey link") is the agent's too.
if (args is ["console", .. var consoleArgs] && consoleArgs is not (["setup", ..] or ["proof", ..]))
{
    Dalan.WebConsole.ConsoleCommand.UpdateFrom = ConsoleUpdate.From;  // CON-53
    return Dalan.WebConsole.ConsoleCommand.Start(consoleArgs);
}

try
{
    if (args is ["console", "setup", .. var setupArgs]) return await SetupAsync(setupArgs);
    if (args is ["console", "proof", .. var proofArgs]) return ConsoleProof.Run(proofArgs, Console.Out);

    var command = CommandLine.Parse(args);
    var file = command.Config is { Length: > 0 } path ? new ConfigFile(path) : ConfigFile.Default();
    var config = file.Load();
    switch (command.Kind)
    {
        case CommandKind.Help:
            Console.WriteLine(CommandLine.Help);
            return 0;

        case CommandKind.Version:
            Console.WriteLine("dalan " + typeof(CommandLine).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion);
            return 0;

        case CommandKind.Login:
            file.Save(config with { Key = command.Key, Server = command.Server ?? config.Server });
            Console.WriteLine($"Key saved in {file.Path}. Now run: dalan http <port> --name <name>");
            return 0;

        case CommandKind.Http:
            var (sites, saved) = CommandLine.Resolve(command.Sites, config);
            file.Save(saved);
            return await RunAsync(command, saved, sites, file);

        case CommandKind.Service:
            var installer = Installer(file);
            if (command.Action == "install")
            {
                // The service reads only the config file: a server given now (--server, DALAN_SERVER) is saved in it.
                var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
                if (config.Key is not null && server != (config.Server ?? CommandLine.DefaultServer).TrimEnd('/'))
                    file.Save(config = config with { Server = server });
                installer.Install(config);
            }
            else if (command.Action == "restart") installer.Restart();
            else installer.Uninstall();
            return 0;

        case CommandKind.Status:
            Console.WriteLine(Installer(file).Status());
            // AGT-27: an update an antivirus may have removed.
            if (UpdateReports.BlockedWarning(Launcher.DefaultFolder) is { } blocked) Console.WriteLine(blocked);
            return await StatusAsync(command, config);

        case CommandKind.Passkey:
            return await PasskeyAsync(command, config);

        case CommandKind.Update:
            return await UpdateAsync(command, config, file);

        case CommandKind.Demo:
            // AGT-11: a demo is not saved in the config file.
            return await RunAsync(command, config, [], file, command.Sites[0].Port);

        case CommandKind.Start:
            // AGT-25: the launcher; the agent it runs is "dalan run" with the same config file.
            if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
            if (config.Sites.Count == 0) throw new AgentStopException($"No site in {file.Path} yet. Run once: dalan http <port> --name <name>");
            if (command.Background) Background.Start(file);
            return await LaunchAsync(Path.GetFullPath(file.Path), command.Server);

        default:
            return config.Sites.Count > 0
                ? await RunAsync(command, config, config.Sites, file)
                : throw new AgentStopException($"No site in {file.Path} yet. Run once: dalan http <port> --name <name>");
    }
}
catch (AgentStopException stop)
{
    Console.Error.WriteLine(stop.Message);
    return 1;
}

// AGT-25: runs "dalan run" from the versions folder until Ctrl+C or SIGTERM; starts it again after a crash.
static async Task<int> LaunchAsync(string configFile, string? server)
{
    using var stop = new CancellationTokenSource();
    Console.CancelKeyPress += (_, e) =>
    {
        e.Cancel = true;
        stop.Cancel();
    };
    using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, context =>
    {
        context.Cancel = true;
        stop.Cancel();
    });
    var version = typeof(CommandLine).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "unknown";
    var launcher = new Launcher(Launcher.DefaultFolder, Environment.ProcessPath!, version, Launcher.Real, Console.Out);
    return await launcher.RunAsync(server is null ? ["--config", configFile] : ["--config", configFile, "--server", server], stop.Token);
}

// CON-28: the console site on Dalan, the console on, its site saved, the service installed.
static async Task<int> SetupAsync(string[] args)
{
    string? name = null;
    var service = true;
    var noOpen = false;
    for (var i = 0; i < args.Length; i++)
    {
        if (args[i] == "--no-service") service = false;
        else if (args[i] == "--no-open") noOpen = true;
        else if (args[i] == "--name" && i + 1 < args.Length) name = args[++i].ToLowerInvariant();
        else throw new AgentStopException("Use: dalan console setup [--name <name>] [--no-service] [--no-open]");
    }
    // CON-28, CON-84: every system; root only exists on Linux and macOS.
    if (!OperatingSystem.IsWindows() && Dalan.WebConsole.Libc.GetEUid() == 0) throw new AgentStopException("Run it as your own user, not as root.");
    var file = ConfigFile.Default();
    var config = file.Load();
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
    name ??= ConsoleSetup.SavedName(config) ?? throw new AgentStopException("Name the console site once: dalan console setup --name <name>");
    var server = CommandLine.ServerOf(new Command(CommandKind.Run, null, null, []), config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = AgentProxy.Client(server, TimeSpan.FromSeconds(30), config);
    // AGT-35: the lock asks for the sudo password once; with no sudo the console works, only not locked.
    string? tunnel = null;
    var key = config.Key!;
    var ready = await ConsoleSetup.ReserveAsync(http, key, name, async site =>
    {
        var (proof, why) = ConsoleProof.Get(site.Name);
        if (proof is null)
        {
            Console.WriteLine($"The console is not locked to this computer ({why}). Add a new device from a device with your passkey: Settings > \"Add a device\".");
            return null;
        }

        tunnel = ConsoleProof.NewToken();
        try
        {
            // Only a token the lock took is kept; else the one saved before stays.
            if (!await ConsoleSetup.LockAsync(http, key, site.Name, proof, tunnel, Console.Out)) tunnel = null;
        }
        catch (ServerRefusedException refused)
        {
            tunnel = null;
            Console.WriteLine($"The console is not locked to this computer ({refused.Message}).");
        }

        return proof;
    });
    var (port, project) = await ConsoleProgram.PrepareAsync(Environment.ProcessPath!, ["console"], ready.Site.Url, Environment.CurrentDirectory);
    config = ConsoleSetup.WithConsole(config, ready.Site.Name, port, tunnel, ConsoleSetup.Authority(ready.Site.Url));
    file.Save(config);
    Console.WriteLine($"The console site is {ready.Site.Url} (only you, with your passkey).");
    if (project.Length > 0) Console.WriteLine($"Project \"{project}\": {Environment.CurrentDirectory} (more: dalan console projects add <name> <folder>)");
    if (service) Installer(file).Install(config);
    else Console.WriteLine("Start it with: dalan start (or dalan service install)");
    // AGT-34: the link opens in the browser on a desktop, with steps to follow.
    if (ready.PasskeyLink is { } link)
        Console.WriteLine(PasskeyLinkText.Of(link, BrowserOpener.OpenHere(link.Url, noOpen), Hyperlinks()));
    Console.WriteLine($"Then open {ready.Site.Url}");
    return 0;
}

// AGT-26: "dalan update": the newest checked version becomes current for the launcher.
static async Task<int> UpdateAsync(Command command, AgentConfig config, ConfigFile file)
{
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = AgentProxy.Client(server, TimeSpan.FromMinutes(10), config);
    var folder = Launcher.DefaultFolder;
    if (await new Updater(http, folder, Path.GetFileName(Environment.ProcessPath!), Console.Out).DownloadAsync(Launcher.InstalledVersion(folder, AgentVersion.Current), default)
        is not { } version)
    {
        Launcher.RefreshFile(folder, Environment.ProcessPath!, AgentVersion.Current, Console.Out);  // AGT-33
        return 0;
    }
    Launcher.MakeCurrent(folder, version);
    Launcher.RefreshFile(folder, Environment.ProcessPath!, AgentVersion.Current, Console.Out);  // AGT-33
    Console.WriteLine($"Version {version} is ready.");
    if (!Installer(file).Restart()) Console.WriteLine("\"dalan start\" runs it from its next start.");  // AGT-31
    return 0;
}

// AGT-14: the service runs this same file with "start" and the same config file.
static ServiceInstaller Installer(ConfigFile file) => new(ServiceInstaller.Current,
    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Environment.ProcessPath!, Path.GetFullPath(file.Path),
    ServiceInstaller.RealRunner, ServiceInstaller.RealStarter, Console.Out);

// AGT-34: the passkey link is an OSC 8 link where the terminal shows one.
static bool Hyperlinks() => PasskeyLinkText.Hyperlinks(Console.IsOutputRedirected, OperatingSystem.IsWindows(), Environment.GetEnvironmentVariable);

// AGT-15: the sites of the key's builder, as "My apps" lists them.
static async Task<int> StatusAsync(Command command, AgentConfig config)
{
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = AgentProxy.Client(server, TimeSpan.FromSeconds(20), config);
    Console.WriteLine(await TunnelClient.StatusAsync(http, config.Key, [.. config.Sites.Select(s => s.Name)]));
    return 0;
}

// AGT-19: passkeys of the key's builder (SITE-29 to SITE-33).
static async Task<int> PasskeyAsync(Command command, AgentConfig config)
{
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = AgentProxy.Client(server, TimeSpan.FromSeconds(20), config);
    // AGT-36: the proof of this computer's console, through sudo, when Dalan asks for it.
    Console.WriteLine(await PasskeyCommands.RunAsync(http, config.Key, command, url => BrowserOpener.OpenHere(url, command.NoOpen), Hyperlinks(),
        ConsoleSetup.SavedName(config), ConsoleProof.Get));
    return 0;
}

static async Task<int> RunAsync(Command command, AgentConfig config, IReadOnlyList<SiteEntry> sites, ConfigFile file, int? demoPort = null)
{
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");

    using var stop = new CancellationTokenSource();
    Console.CancelKeyPress += (_, e) =>
    {
        e.Cancel = true;
        stop.Cancel();
    };
    // AGT-13: the service manager (systemd, launchd) and a shutdown stop the agent with SIGTERM; end the session then too.
    using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, context =>
    {
        context.Cancel = true;
        stop.Cancel();
    });

    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = AgentProxy.Client(server, TimeSpan.FromMinutes(2), config);
    using var handler = LocalForwarder.RealHandler();
    using var local = new LocalForwarder(handler);
    // AGT-16: "dalan http" on a desktop opens the site once; the service, start and demo never do.
    var opener = BrowserOpener.ShouldOpen(command.Kind, command.NoOpen, Console.IsOutputRedirected, OperatingSystem.IsWindows(),
        OperatingSystem.IsMacOS(), Environment.GetEnvironmentVariable);
    // AGT-26 and AGT-30: only "dalan run" under the launcher updates itself and tells the launcher it is healthy.
    var launched = Environment.GetEnvironmentVariable(Launcher.LaunchedVariable) == "1";
    var folder = ConsoleUpdate.VersionsOf(Environment.ProcessPath!);
    // AGT-38: the console site's program. Its end for an update (CON-53) ends this process too, with that code (AGT-39).
    var consoleSite = sites.FirstOrDefault(s => s.Console == true);
    int? ending = null;
    var console = consoleSite is null ? null : new ConsoleProgram(Environment.ProcessPath!, ["console"], config.ConsoleTimes ?? new(), Console.Out, Console.Error)
    {
        Update = launched ? new ConsoleUpdateSource(server, config.Proxy) : null,
        EndsDalan = _ =>
        {
            ending = launched ? ConsoleUpdate.ExitCode(folder, AgentVersion.Current) : null;
            if (ending is not null) stop.Cancel();
            return ending is not null;
        },
    };
    var client = new TunnelClient(http, config.Key, TunnelClient.RealWebSocketVia(AgentProxy.Of(config)), local, Console.Out)
    {
        OpenBrowser = opener ? BrowserOpener.OpenReal : null,
        Login = command.Login,
        AddedHeaders = LocalHeaders.Of(sites, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
        Console = console is null ? null : (consoleSite!.Name, () => console.Open),
    };
    var updater = new Updater(http, folder, Path.GetFileName(Environment.ProcessPath!), Console.Out);
    AutoUpdate? auto = null;
    if (launched)
    {
        var key = config.Key;
        auto = new AutoUpdate(updater, folder, client.Version, () => client.LastRequestAt, stop.Cancel, Console.Out)
        {
            Report = report => UpdateReports.PostAsync(http, key, report, stop.Token),
            MayRestart = async () => console is null || !await console.BusyAsync(stop.Token),  // CON-67
        };
        client.OnUpdate = update => auto.OnUpdateAsync(update, stop.Token);
        var self = Path.GetFileName(Path.GetDirectoryName(Environment.ProcessPath!))!;
        client.OnOnline = session =>
        {
            Launcher.MarkHealthy(Environment.ProcessPath!);
            UpdateReports.SetChannel(folder, session.Channel);
            // AGT-28: this version's success, and the launcher's notes.
            _ = Task.Run(() => UpdateReports.SendAsync(http, key, folder, self, stop.Token), stop.Token);
        };
    }

    // AGT-38: the host of the console site: saved by setup, or from the first session for a console set up before that.
    var host = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
    if (consoleSite?.Host is { Length: > 0 } saved) host.SetResult(saved);
    else if (consoleSite is not null)
        client.OnOnline += session =>
        {
            if (!host.Task.IsCompleted && ConsoleSetup.HostOf(session, consoleSite.Name, file) is { } found) host.TrySetResult(found);
        };
    using var consoleStop = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
    var consoleRun = console?.RunAsync(host.Task, consoleStop.Token) ?? Task.CompletedTask;
    Console.WriteLine($"Connecting to {server} ...");
    try
    {
        await client.RunAsync(sites, stop.Token, demoPort);
    }
    catch (UpdateRequiredException required) when (launched)
    {
        Console.WriteLine(required.Message);
        if (await updater.DownloadAsync(client.Version, stop.Token) is not { } version) return 1;
        Launcher.WritePending(folder, version, required.Health > TimeSpan.Zero ? required.Health : TimeSpan.FromSeconds(60));
        return Launcher.UpdateExitCode;
    }
    finally
    {
        // AGT-39: the console ends before this process does, so the next version finds its port free.
        await consoleStop.CancelAsync();
        await consoleRun;
    }

    return ending ?? (auto?.Ready == true ? Launcher.UpdateExitCode : 0);
}
