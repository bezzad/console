using System.Reflection;
using System.Runtime.InteropServices;
using Dalan.Agent;

// The Dalan agent: "dalan login <key>" once, then "dalan http 3000 --name mysite".
// CON-01: "dalan console ..." is the web console, in this same file; it reads its own arguments.
if (args is ["console", .. var consoleArgs]) return Dalan.WebConsole.ConsoleCommand.Start(consoleArgs);
try
{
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
            return await RunAsync(command, saved, sites);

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
            return await UpdateAsync(command, config);

        case CommandKind.Demo:
            // AGT-11: a demo is not saved in the config file.
            return await RunAsync(command, config, [], command.Sites[0].Port);

        case CommandKind.Start:
            // AGT-25: the launcher; the agent it runs is "dalan run" with the same config file.
            if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
            if (config.Sites.Count == 0) throw new AgentStopException($"No site in {file.Path} yet. Run once: dalan http <port> --name <name>");
            if (command.Background) Background.Start(file);
            return await LaunchAsync(Path.GetFullPath(file.Path), command.Server);

        default:
            return config.Sites.Count > 0
                ? await RunAsync(command, config, config.Sites)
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

// AGT-26: "dalan update": the newest checked version becomes current for the launcher.
static async Task<int> UpdateAsync(Command command, AgentConfig config)
{
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = Client(server, TimeSpan.FromMinutes(10), config);
    var folder = Launcher.DefaultFolder;
    if (await new Updater(http, folder, Path.GetFileName(Environment.ProcessPath!), Console.Out).DownloadAsync(AgentVersion.Current, default)
        is not { } version)
        return 0;
    Launcher.MakeCurrent(folder, version);
    Console.WriteLine($"Version {version} is ready. \"dalan start\" and the service run it from their next start; to use it now, restart the service or your computer.");
    return 0;
}

// AGT-14: the service runs this same file with "start" and the same config file.
static ServiceInstaller Installer(ConfigFile file) => new(ServiceInstaller.Current,
    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Environment.ProcessPath!, Path.GetFullPath(file.Path),
    ServiceInstaller.RealRunner, ServiceInstaller.RealStarter, Console.Out);

// AGT-22: through "proxy" of the config file, else the system's proxy.
static HttpClient Client(string server, TimeSpan timeout, AgentConfig config) =>
    AgentProxy.Of(config) is { } proxy
        ? new HttpClient(new SocketsHttpHandler { Proxy = proxy, UseProxy = true }) { BaseAddress = new Uri(server), Timeout = timeout }
        : new HttpClient { BaseAddress = new Uri(server), Timeout = timeout };

// AGT-15: the sites of the key's builder, as "My apps" lists them.
static async Task<int> StatusAsync(Command command, AgentConfig config)
{
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = Client(server, TimeSpan.FromSeconds(20), config);
    Console.WriteLine(await TunnelClient.StatusAsync(http, config.Key, [.. config.Sites.Select(s => s.Name)]));
    return 0;
}

// AGT-19: passkeys of the key's builder (SITE-29 to SITE-33).
static async Task<int> PasskeyAsync(Command command, AgentConfig config)
{
    if (config.Key is null) throw new AgentStopException("Log in first: dalan login <key> (make a key in \"My apps\" on Dalan).");
    var server = CommandLine.ServerOf(command, config, Environment.GetEnvironmentVariable("DALAN_SERVER"));
    using var http = Client(server, TimeSpan.FromSeconds(20), config);
    Console.WriteLine(await PasskeyCommands.RunAsync(http, config.Key, command));
    return 0;
}

static async Task<int> RunAsync(Command command, AgentConfig config, IReadOnlyList<SiteEntry> sites, int? demoPort = null)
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
    using var http = Client(server, TimeSpan.FromMinutes(2), config);
    using var handler = LocalForwarder.RealHandler();
    using var local = new LocalForwarder(handler);
    // AGT-16: "dalan http" on a desktop opens the site once; the service, start and demo never do.
    var opener = BrowserOpener.ShouldOpen(command.Kind, command.NoOpen, Console.IsOutputRedirected, OperatingSystem.IsWindows(),
        OperatingSystem.IsMacOS(), Environment.GetEnvironmentVariable);
    var client = new TunnelClient(http, config.Key, TunnelClient.RealWebSocketVia(AgentProxy.Of(config)), local, Console.Out)
    {
        OpenBrowser = opener ? BrowserOpener.OpenReal : null,
        Login = command.Login,
        AddedHeaders = LocalHeaders.Of(sites, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
    };
    // AGT-26 and AGT-30: only "dalan run" under the launcher updates itself and tells the launcher it is healthy.
    var launched = Environment.GetEnvironmentVariable(Launcher.LaunchedVariable) == "1";
    var folder = Path.GetDirectoryName(Path.GetDirectoryName(Environment.ProcessPath!))!;
    var updater = new Updater(http, folder, Path.GetFileName(Environment.ProcessPath!), Console.Out);
    AutoUpdate? auto = null;
    if (launched)
    {
        var key = config.Key;
        auto = new AutoUpdate(updater, folder, client.Version, () => client.LastRequestAt, stop.Cancel, Console.Out)
        {
            Report = report => UpdateReports.PostAsync(http, key, report, stop.Token),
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

    return auto?.Ready == true ? Launcher.UpdateExitCode : 0;
}
