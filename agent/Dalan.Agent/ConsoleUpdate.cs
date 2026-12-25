namespace Dalan.Agent;

/// <summary>CON-53: one step of the work: checking, downloading (with its percent, -1 when unknown), verifying, ready, current
/// or failed.</summary>
public sealed record UpdateProgress(string State, string From = "", string To = "", int Percent = -1, string Error = "");

/// <summary>
/// CON-53: the work behind the console's ⚙︎ Check for update, under the launcher: the same checked download as
/// <c>dalan update</c> (AGT-26, AGT-32), then the launcher's switch with its health check (AGT-30). A newer version that is
/// already in the versions folder but does not run yet (an earlier <c>dalan update</c>) only needs the restart.
/// </summary>
public static class ConsoleUpdate
{
    /// <summary>The new version's time to open its tunnel, as after a required update.</summary>
    public static readonly TimeSpan Health = TimeSpan.FromSeconds(60);

    /// <summary>A plain exit the launcher starts again (CON-35), from the version <c>current</c> names.</summary>
    public const int RestartCode = 3;

    /// <summary>The work for the console, from the address and proxy (or "") that <c>dalan</c> gave it (CON-468). It ends the
    /// console, and <c>dalan</c> with it (AGT-39), a moment later so the page sees "ready" first, and after
    /// <paramref name="beforeExit"/> (CON-67: an automatic run waits for an idle console).</summary>
    public static Func<Action<UpdateProgress>, Task<UpdateProgress>> From(string server, string proxy, Func<Task> beforeExit)
    {
        var file = Environment.ProcessPath!;
        var folder = VersionsOf(file);
        var config = AgentConfig.Empty with { Proxy = proxy.Length > 0 ? proxy : null };
        return async report =>
        {
            using var download = AgentProxy.Client(server, TimeSpan.FromMinutes(10), config);
            return await RunAsync(new Updater(download, folder, Path.GetFileName(file), Console.Out), folder, AgentVersion.Current, report,
                code => _ = Task.Run(async () =>
                {
                    await Task.Delay(1500);
                    await beforeExit();
                    Environment.Exit(code);
                }), CancellationToken.None);
        };
    }

    /// <summary>The versions folder a launched file runs from (AGT-25): versions/x.y.z/dalan.</summary>
    public static string VersionsOf(string file) => Path.GetDirectoryName(Path.GetDirectoryName(file))!;

    /// <summary>AGT-39: the console ended by itself; the code <c>dalan</c> ends with when that was for an update: a version
    /// waits for the launcher's switch, or a newer one is current already. Null: nothing waits.</summary>
    public static int? ExitCode(string folder, string running) =>
        Launcher.ReadPending(folder) is not null ? Launcher.UpdateExitCode
        : AgentVersion.IsOlder(running, Launcher.InstalledVersion(folder, running)) ? RestartCode
        : null;

    public static async Task<UpdateProgress> RunAsync(Updater updater, string folder, string running, Action<UpdateProgress> report,
        Action<int> exit, CancellationToken cancellationToken)
    {
        var from = AgentVersion.Of(running);
        var installed = Launcher.InstalledVersion(folder, running);
        updater.Progress = (state, version, percent) => report(new UpdateProgress(state, from, AgentVersion.Of(version), percent));
        try
        {
            if (await updater.DownloadAsync(installed, cancellationToken) is { } version)
            {
                Launcher.WritePending(folder, version, Health);
                exit(Launcher.UpdateExitCode);
                return new UpdateProgress("ready", from, AgentVersion.Of(version));
            }
            if (updater.Failed) return new UpdateProgress("failed", from, Error: updater.Message);
            if (AgentVersion.IsOlder(running, installed))
            {
                exit(RestartCode);
                return new UpdateProgress("ready", from, AgentVersion.Of(installed));
            }
            return new UpdateProgress("current", from, from);
        }
        catch (Exception exception) when (exception is HttpRequestException or IOException or UnauthorizedAccessException
            or OperationCanceledException)
        {
            return new UpdateProgress("failed", from, Error: exception.Message);
        }
    }
}
