using System.Globalization;
using System.Security.Cryptography;

namespace Dalan.Agent;

public enum CommandKind { Help, Version, Login, Http, Demo, Start, Run, Service, Status, Passkey, Update }

/// <summary>
/// What the user asked for. <see cref="Sites"/> holds port and name pairs of "http"; a null name means "choose one".
/// <see cref="Action"/> is "install" or "uninstall" for "service"; <see cref="Background"/> is "start --background" (Windows).
/// <see cref="Config"/> is "--config &lt;file&gt;": the Windows Run key names the config file with it (AGT-14).
/// </summary>
public sealed record Command(
    CommandKind Kind, string? Key, string? Server, IReadOnlyList<(int Port, string? Name)> Sites, string? Action = null, bool Background = false,
    bool NoOpen = false, bool Login = false)
{
    public string? Config { get; init; }

    /// <summary>AGT-19: the site of "passkey link|reset|on|off", and the fresh paths of "passkey on" (SITE-36).</summary>
    public string? Site { get; init; }

    public string[]? Fresh { get; init; }
}

/// <summary>AGT-02 to AGT-04, AGT-09, AGT-14 and AGT-15: reads the command line.</summary>
public static class CommandLine
{
    public const string DefaultServer = "https://tunnel.dalanet.ir";

    public const string Help = """
        Dalan agent: show a web app on this computer to everyone, with no public IP.

          dalan login <key>                       save your access key (make one in "My apps" on Dalan)
          dalan http <port> [--name <name>]       try it: show the app on this port while this terminal is open (Ctrl+C stops it);
                                                  more "<port> --name <name>" pairs for more sites
          dalan service install                   keep it online: run the saved sites in the background, also after a restart
          dalan service restart                   start the service again (runs the newest version)
          dalan service uninstall                 stop that and remove it
          dalan status                            the service, and each site online or offline
          dalan demo <port>                       a test link, for a limited time, to show the app on this port; Ctrl+C ends it
          dalan start                             run every site saved in the config file, and start it again after a crash
          dalan run                               the same with no restart (what "dalan start" runs)
          dalan passkey on <site> [--fresh /admin,/pay]
                                                  only you can open this site, with Face ID, Touch ID or your device lock;
                                                  paths after --fresh ask for the passkey again after a few minutes
          dalan passkey off <site>                anyone can open the site again
          dalan passkey link [<site>]             a one-time link and QR to add a passkey on your phone or computer (works once,
                                                  a few minutes); once you have a passkey it asks for the sudo password
          dalan passkey list                      your passkeys
          dalan passkey reset [<site>]            remove all your passkeys (everyone is logged out at once) and print a new link
          dalan update                            download the newest version from Dalan, check its signature, and use it from the
                                                  next "dalan start" (the service updates by itself when idle)
          dalan console help                      the web console (AI chat and terminal) on this PC (chat and terminal)
          dalan version

          --server <url>   another Dalan server (also the environment DALAN_SERVER)
          --config <file>  another config file (also the environment DALAN_CONFIG)
          --no-open        with "dalan http", "passkey link" or "passkey reset": do not open the site or the link in the
                           browser (it opens once, on a desktop)
          --login          with "dalan http": visitors log in with Dalan first, and your app gets X-Dalan-User and X-Dalan-Name
                           (it stays on; turn it off in "My apps")

        In the config file (~/.config/dalan/dalan.json): "proxy": "socks5://host:port" reaches Dalan through a proxy (also
        HTTPS_PROXY); a site's "headers": {"X-App-Key": "@/path/to/file"} are added to every visitor request on this
        computer only, so your app can tell the request came through your own agent.

        The service on Windows starts when you log on (not at boot); on every system a crash is started again.
        Its log is %APPDATA%\dalan\dalan.log. Linux: journalctl --user -u dalan. macOS: ~/Library/Logs/dalan.log
        """;

    public static Command Parse(IReadOnlyList<string> args)
    {
        var rest = new List<string>();
        string? server = null;
        string? config = null;
        var noOpen = false;
        var login = false;
        string[]? fresh = null;
        for (var i = 0; i < args.Count; i++)
        {
            if (args[i] == "--no-open") noOpen = true;
            else if (args[i] == "--login") login = true;
            else if (args[i] == "--server") server = i + 1 < args.Count ? args[++i] : throw new AgentStopException("--server needs an address.");
            else if (args[i] == "--config") config = i + 1 < args.Count ? args[++i] : throw new AgentStopException("--config needs a file.");
            else if (args[i] == "--fresh") fresh = i + 1 < args.Count ? Fresh(args[++i]) : throw new AgentStopException("--fresh needs paths, like /admin,/pay");
            else rest.Add(args[i]);
        }

        if (rest.Count == 0) return new(CommandKind.Help, null, server, []) { Config = config };
        var command = Read(rest, server, noOpen, login) with { Config = config };
        if (fresh is not null && !(command.Kind == CommandKind.Passkey && command.Action == "on"))
            throw new AgentStopException("--fresh goes only with: dalan passkey on <site> --fresh /admin");
        return command with { Fresh = fresh };
    }

    /// <summary>AGT-19: "/admin,/pay" gives both paths; each starts with "/".</summary>
    private static string[] Fresh(string value)
    {
        var paths = value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return paths.Length > 0 && paths.All(p => p.StartsWith('/'))
            ? paths
            : throw new AgentStopException("Each path after --fresh starts with \"/\", like: --fresh /admin,/pay");
    }

    /// <summary>AGT-19: "passkey link|reset [site]", "passkey list", "passkey on|off site".</summary>
    private static Command Passkey(List<string> rest, string? server, bool noOpen)
    {
        const string use = "Use: dalan passkey link [<site>], reset [<site>], list, on <site> [--fresh /admin], or off <site>";
        var action = rest.Count > 1 ? rest[1] : throw new AgentStopException(use);
        var ok = action switch
        {
            "link" or "reset" => rest.Count <= 3,
            "list" => rest.Count == 2,
            "on" or "off" => rest.Count == 3,
            _ => false,
        };
        if (!ok) throw new AgentStopException(use);
        return new(CommandKind.Passkey, null, server, [], action, NoOpen: noOpen) { Site = rest.Count == 3 ? rest[2].ToLowerInvariant() : null };
    }

    private static Command Read(List<string> rest, string? server, bool noOpen, bool login)
    {
        return rest[0] switch
        {
            "login" when rest.Count == 2 => new(CommandKind.Login, Key(rest[1]), server, []),
            "login" => throw new AgentStopException("Use: dalan login <key>"),
            "http" => new(CommandKind.Http, null, server, Pairs(rest), NoOpen: noOpen, Login: login),
            "demo" => new(CommandKind.Demo, null, server, [(DemoPort(rest), null)]),
            "start" when rest.Count == 1 => new(CommandKind.Start, null, server, []),
            "start" when rest.Count == 2 && rest[1] == "--background" => new(CommandKind.Start, null, server, [], Background: true),
            "start" => throw new AgentStopException("Use: dalan start"),
            "run" when rest.Count == 1 => new(CommandKind.Run, null, server, []),
            "run" => throw new AgentStopException("Use: dalan run"),
            "service" when rest.Count == 2 && rest[1] is "install" or "uninstall" or "restart" => new(CommandKind.Service, null, server, [], rest[1]),
            "service" => throw new AgentStopException("Use: dalan service install, dalan service restart, or dalan service uninstall"),
            "status" => new(CommandKind.Status, null, server, []),
            "update" when rest.Count == 1 => new(CommandKind.Update, null, server, []),
            "update" => throw new AgentStopException("Use: dalan update"),
            "passkey" => Passkey(rest, server, noOpen),
            "version" or "--version" => new(CommandKind.Version, null, server, []),
            "help" or "--help" or "-h" => new(CommandKind.Help, null, server, []),
            _ => throw new AgentStopException($"Unknown command \"{rest[0]}\". Run \"dalan help\"."),
        };
    }

    /// <summary>AGT-09: --server, else DALAN_SERVER, else the saved one, else Dalan's tunnel hostname (never an IP address).</summary>
    public static string ServerOf(Command command, AgentConfig config, string? environment) =>
        (command.Server ?? (environment is { Length: > 0 } ? environment : null) ?? config.Server ?? DefaultServer).TrimEnd('/');

    /// <summary>
    /// AGT-03: each port takes its name, else the name saved for that port, else a new random name.
    /// Returns the sites and the config with them saved.
    /// </summary>
    public static (List<SiteEntry> Sites, AgentConfig Config) Resolve(IReadOnlyList<(int Port, string? Name)> pairs, AgentConfig config)
    {
        var saved = config.Sites.ToList();
        var sites = new List<SiteEntry>();
        foreach (var (port, name) in pairs)
        {
            var siteName = name?.ToLowerInvariant() ?? saved.FirstOrDefault(s => s.Port == port)?.Name ?? RandomName();
            // AGT-20: the site keeps its saved headers; CON-29: and stays the console site on the same port.
            var before = saved.FirstOrDefault(s => s.Name == siteName);
            var same = before?.Port == port;
            var site = new SiteEntry(siteName, port, before?.Headers, same ? before!.Console : null, same ? before!.Lock : null, same ? before!.Host : null);
            saved.RemoveAll(s => s.Port == site.Port || s.Name == site.Name);
            saved.Add(site);
            sites.Add(site);
        }

        return (sites, config with { Sites = saved });
    }

    /// <summary>8 letters and digits, starting with a letter: a good site name that is hard to guess.</summary>
    public static string RandomName()
    {
        const string letters = "abcdefghijklmnopqrstuvwxyz";
        const string all = letters + "0123456789";
        return letters[RandomNumberGenerator.GetInt32(letters.Length)]
            + RandomNumberGenerator.GetString(all, 7);
    }

    private static string Key(string key) => key.StartsWith("dalan_", StringComparison.Ordinal)
        ? key
        : throw new AgentStopException("This is not a Dalan access key. A key starts with \"dalan_\"; make one in \"My apps\" on Dalan.");

    /// <summary>AGT-11: "demo" takes exactly one port.</summary>
    private static int DemoPort(List<string> rest) =>
        rest.Count == 2 && int.TryParse(rest[1], NumberStyles.None, CultureInfo.InvariantCulture, out var port) && port is >= 1 and <= 65535
            ? port
            : throw new AgentStopException("Use: dalan demo <port>, for example dalan demo 3000");

    private static List<(int, string?)> Pairs(List<string> rest)
    {
        var pairs = new List<(int, string?)>();
        for (var i = 1; i < rest.Count; i++)
        {
            if (!int.TryParse(rest[i], NumberStyles.None, CultureInfo.InvariantCulture, out var port) || port is < 1 or > 65535)
                throw new AgentStopException($"\"{rest[i]}\" is not a port. Use: dalan http 3000 --name mysite");
            string? name = null;
            if (i + 1 < rest.Count && rest[i + 1] == "--name")
            {
                if (i + 2 >= rest.Count) throw new AgentStopException("--name needs a name.");
                name = rest[i + 2];
                i += 2;
            }

            pairs.Add((port, name));
        }

        return pairs.Count > 0 ? pairs : throw new AgentStopException("Give the port of your app. Use: dalan http 3000 --name mysite");
    }
}
