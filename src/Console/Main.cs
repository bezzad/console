using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>
/// CON-470: the start of the program `console`. `start` is its launcher (CON-472): alone, or with --tunnel under `dalan`
/// (docs/CONSOLE-CONTRACT.md); `run` is the console the launcher starts. Everything else is in Program.cs.
/// </summary>
static class Entry
{
    static int Main(string[] args)
    {
        if (NetworkSsh.AskPass() is { } asked) return asked;
        // CON-20: before the port opens. A process never gets more rights while it runs, so this holds for each shell too.
        if (args is ["start" or "run" or "serve", ..] && Environment.IsPrivilegedProcess)
        {
            System.Console.Error.WriteLine(OperatingSystem.IsWindows()
                ? "refusing to run as Administrator: run it as your own user, in a window without \"Run as administrator\""
                : "refusing to run as root: run it as your own user");
            return Launcher.CannotStart;
        }
        switch (args)
        {
            case ["version" or "--version"]:
                System.Console.WriteLine($"console {Api.Version}");
                return 0;
            case ["start"] or ["start", "--tunnel"]:
                return ConsoleCommand.Safely(() => Launch(tunnel: args.Length == 2));
            case ["run"] or ["run", "--tunnel"]:
                return ConsoleCommand.Safely(() => Run(tunnel: args.Length == 2));
            case ["serve", ..]:
                Tunnel.Healthy = Serving;
                return ConsoleCommand.Start(args);
            case ["uninstall"]:
                return ConsoleCommand.Safely(Uninstall.Run);
            case [] or ["help" or "-h" or "--help", ..]:
                ConsoleCommand.Start(args);
                System.Console.WriteLine("  uninstall                  remove what the console made on this computer; it shows it and asks first");
                return 0;
            default:
                return ConsoleCommand.Start(args);
        }
    }

    static int Launch(bool tunnel)
    {
        var stop = new CancellationTokenSource();  // never disposed: `dalan` may go at any moment
        // The first signal stops the console in order, a second one ends this program. Under `dalan` Ctrl+C is its business.
        void Stop(PosixSignalContext signal)
        {
            var left = tunnel && signal.Signal == PosixSignal.SIGINT;
            signal.Cancel = left || !stop.IsCancellationRequested;
            if (!left) stop.Cancel();
        }
        using var terminate = PosixSignalRegistration.Create(PosixSignal.SIGTERM, Stop);
        using var interrupt = PosixSignalRegistration.Create(PosixSignal.SIGINT, Stop);
        if (!tunnel && Cfg.Load().Local) System.Console.WriteLine("To log in on this computer, run: console open");
        var child = new ConsoleChild(tunnel, stop.Cancel);
        return new Launcher(Launcher.DefaultFolder, Environment.ProcessPath!, Api.Version, tunnel, child.RunAsync, System.Console.Error)
            .RunAsync(stop.Token).GetAwaiter().GetResult();
    }

    static int Run(bool tunnel)
    {
        Tunnel.Healthy = () =>
        {
            Launcher.MarkHealthy(Environment.ProcessPath!);
            Serving();
        };
        ConsoleCommand.Update = Releases.Work();
        return Tunnel.Start(contract: tunnel);
    }

    static FileStream? running;  // open, so locked, as long as this console runs

    /// <summary>The port is ours (CON-469).</summary>
    static void Serving()
    {
        try { running = Uninstall.Lock(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }  // another console on another port has it
        Paths.DropTemporary();
    }
}

/// <summary>CON-06: `console uninstall` removes what the console made, after it showed it and the owner typed yes.</summary>
static partial class Uninstall
{
    /// <summary>A folder of the console. <paramref name="Moved"/>: a DALAN_CONSOLE_* variable names it, so it may hold other files, and
    /// only the entries of <paramref name="Made"/> go.</summary>
    sealed record Folder(string Path, string What, bool Moved, Func<List<string>> Made);

    [GeneratedRegex(@"\A[0-9a-f]{16}\z")]
    private static partial Regex GivenFile();

    [GeneratedRegex(@"\At[0-9a-f]{10}\z")]
    private static partial Regex ThreadFolder();

    [GeneratedRegex(@"\A[0-9a-f]{32}\z")]
    private static partial Regex ApiChat();

    public static FileStream Lock()
    {
        if (Directory.Exists(Paths.Locks) && new DirectoryInfo(Paths.Locks).LinkTarget != null) throw new IOException("the locks folder is a link");
        var options = new FileStreamOptions { Mode = FileMode.OpenOrCreate, Access = FileAccess.ReadWrite, Share = FileShare.None };
        if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        return new FileStream(Path.Combine(Paths.Dir(Paths.Locks), "console.lock"), options);
    }

    public static int Run()
    {
        var cfg = Cfg.Load();  // a store that cannot be read stops here: its projects are not known
        Folder[] first =
        [
            new(Paths.Home, "settings, accounts, the key, the activity log", Named("HOME"), InHome),
            new(Paths.Uploads, "uploads", Named("UPLOADS"), () => []),
            new(Launcher.DefaultFolder, "the console's own versions", false, () => []),
        ];
        Folder[] each =
        [
            new(Paths.Chats, "the general chats' files", Named("CHATS"), () => []),
            new(Paths.ApiChats, "the folders of the AI Gateway's chats", Named("API") || Named("CHATS"), () => Entries(Paths.ApiChats, "", ApiChat())),
            new(Paths.Files, "the files you sent and got", Named("FILES") || Named("CHATS"),
                () => [.. Entries(Paths.Files, "", GivenFile()), .. Entries(Paths.Files, "handoff", ThreadFolder())]),
        ];
        string[] keep = [.. cfg.Roots(), Paths.Claude, Paths.Projects, CodexAccounts.PcHome];
        var all = first.Concat(each).ToList();
        // Check each candidate too: a project can be inside an otherwise removable chat or file folder.
        bool Protected(Folder f, string path) => keep.Concat(all.Where(o => o != f).Select(o => o.Path))
            .Any(k => Policy.Inside(k, [Policy.Real(path)]));
        bool Whole(Folder f) => !f.Moved && !Protected(f, f.Path);
        List<string> What(Folder f) => !Paths.PlainFolder(f.Path, "") ? [] : Whole(f) ? [f.Path]
            : [.. f.Made().Where(p => !Protected(f, p))];
        void Show(Folder f, List<string> what)
        {
            if (what.Count > 0) Say($"  {f.Path}  ({f.What}{(Whole(f) ? "" : "; other files in it stay")})");
        }

        if (Running(cfg)) return 1;
        foreach (var f in all.Where(f => Directory.Exists(f.Path) && What(f).Count == 0)) Say($"Left as it is, look at it yourself: {f.Path}  ({f.What})");
        var plan = first.Select(f => (Folder: f, What: What(f))).ToList();
        var asked = each.Select(f => (Folder: f, What: What(f))).Where(x => x.What.Count > 0).ToList();
        if (plan.All(x => x.What.Count == 0) && asked.Count == 0)
        {
            Say("There is nothing to remove.");
            return 0;
        }

        var go = new List<(Folder Folder, List<string> What)>();
        if (plan.Any(x => x.What.Count > 0))
        {
            Say("This removes from this computer:");
            foreach (var (folder, what) in plan) Show(folder, what);
            Say("Your projects and the folders of Claude and Codex stay.");
            if (!Yes("Type yes to remove it: "))
            {
                Say("Nothing was removed.");
                return 1;
            }
            go.AddRange(plan);
        }
        foreach (var (folder, what) in asked)
        {
            Say("This is asked for by itself:");
            Show(folder, what);
            if (Yes("Type yes to remove it too: ")) go.Add((folder, what));
        }
        if (Running(cfg)) return 1;  // started while we asked

        // A folder may have become a link while we asked. Never expand the confirmed list.
        var remove = go.SelectMany(x => x.What.Intersect(What(x.Folder))).ToList();
        if (remove.Count != go.Sum(x => x.What.Count))
        {
            Say("The folders changed. Nothing was removed. Run uninstall again.");
            return 1;
        }
        var failed = false;
        foreach (var path in remove)
            try { Remove(path); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                failed = true;
                System.Console.Error.WriteLine($"cannot remove {path}: {e.Message}");
            }
        foreach (var (folder, what) in go)
            if (what.Count > 0 && !Whole(folder)) Tidy(folder.Path, p => Protected(folder, p));
        Say(go.Count == 0 ? "Nothing was removed." : failed ? "Not all of it was removed." : "Removed.");
        if (File.Exists(Environment.ProcessPath)) Say($"This program itself stays: {Environment.ProcessPath}");
        return failed ? 1 : 0;
    }

    static void Say(string text) => System.Console.WriteLine(text);

    static bool Yes(string question)
    {
        System.Console.Write(question);
        var answer = System.Console.In.ReadLine();
        Say("");
        return answer?.Trim() == "yes";
    }

    static bool Named(string variable) => Environment.GetEnvironmentVariable("DALAN_CONSOLE_" + variable) is { Length: > 0 };

    /// <summary>A console has the lock, or (one of an older version) answers on the port.</summary>
    static bool Running(Cfg cfg)
    {
        var runs = false;
        if (File.Exists(Path.Combine(Paths.Locks, "console.lock")))
            try { Lock().Dispose(); }
            catch (IOException) { runs = true; }
        try
        {
            using var c = new TcpClient(AddressFamily.InterNetwork);
            c.Connect(IPAddress.Loopback, cfg.Port);
            runs = true;
        }
        catch (SocketException) { }
        if (runs) System.Console.Error.WriteLine($"the console runs, or another program is on its port {cfg.Port}: stop it first, then uninstall. Nothing was removed.");
        return runs;
    }

    static List<string> InHome()
    {
        var accounts = Store.Doc.O("codex_accounts").Select(a => a.Key).Append(CodexAccounts.PC).ToHashSet();
        string[] codex = ["codex", "gateway/codex"];
        return
        [
            .. Paths.Made().Select(m => m.Path),
            .. from sub in codex
               from path in Entries(Paths.Home, sub, null)
               where accounts.Contains(Path.GetFileName(path))
               select path,
        ];
    }

    static List<string> Entries(string root, string sub, Regex? name) => !Paths.PlainFolder(root, sub) ? []
        : [.. Directory.EnumerateDirectories(Path.Combine(root, sub)).Where(p => name?.IsMatch(Path.GetFileName(p)) ?? true)];

    /// <summary>A link goes, what it points to never does.</summary>
    static void Remove(string path)
    {
        var link = new FileInfo(path).LinkTarget != null;
        if (!Directory.Exists(path) || link && !OperatingSystem.IsWindows()) File.Delete(path);
        else Directory.Delete(path, !link);
    }

    /// <summary>The console's folders that are empty now go too.</summary>
    static void Tidy(string folder, Func<string, bool> keep)
    {
        string[] own = folder == Paths.Home ? ["runtime", "locks", "files", "network", "speech", "gateway/requests", "gateway/run", "gateway/codex", "gateway", "codex", "before-outside", ""]
            : ["handoff", ""];
        foreach (var sub in own)
            try
            {
                if (!Paths.PlainFolder(folder, sub)) continue;
                var dir = new DirectoryInfo(Path.Combine(folder, sub));
                if (!keep(dir.FullName) && !dir.EnumerateFileSystemInfos().Any()) dir.Delete();
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
