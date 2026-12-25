using System.Runtime.InteropServices;

namespace Dalan.WebConsole;

/// <summary>
/// CON-470: the start of the program `console`. `start` is its launcher (CON-472): alone, or with --tunnel under `dalan`
/// (docs/CONSOLE-CONTRACT.md); `run` is the console the launcher starts. Everything else is as in `dalan console`.
/// </summary>
static class Entry
{
    static int Main(string[] args)
    {
        if (NetworkSsh.AskPass() is { } asked) return asked;
        ConsoleCommand.Alone = true;
        switch (args)
        {
            case ["version" or "--version"]:
                System.Console.WriteLine($"console {Api.Version}");
                return 0;
            case ["start"] or ["start", "--tunnel"]:
                return ConsoleCommand.Safely(() => Launch(tunnel: args.Length == 2));
            case ["run"] or ["run", "--tunnel"]:
                return ConsoleCommand.Safely(() => Run(tunnel: args.Length == 2));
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
        Tunnel.Healthy = () => Launcher.MarkHealthy(Environment.ProcessPath!);
        if (Releases.On) ConsoleCommand.Update = Releases.Work();
        return Tunnel.Start(contract: tunnel);
    }
}
