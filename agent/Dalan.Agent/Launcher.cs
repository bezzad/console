using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Dalan.Agent;

/// <summary>Runs the agent file with these arguments until it ends or <c>stop</c> is cancelled (then it stops it): its exit code.</summary>
public delegate Task<int> AgentRunner(string file, IReadOnlyList<string> arguments, CancellationToken stop);

/// <summary>
/// AGT-25: "dalan start" (the service) runs the version named by <c>current</c> in the versions folder as "dalan run" and
/// starts it again after an error exit, on every system. A launcher whose own version is not in the folder yet copies itself
/// there and makes it current, so a new file on the PATH wins and an update (a newer folder) is kept.
/// </summary>
public sealed partial class Launcher(string folder, string self, string version, AgentRunner runAgent, TextWriter output)
{
    private static readonly TimeSpan FirstWait = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan MaxWait = TimeSpan.FromSeconds(30);

    /// <summary>A run this long was healthy: the next wait starts at one second again.</summary>
    private static readonly TimeSpan GoodRun = TimeSpan.FromMinutes(1);

    /// <summary>Linux ~/.local/share/dalan/versions, macOS ~/Library/Application Support/dalan/versions, Windows %LOCALAPPDATA%\dalan\versions.</summary>
    public static string DefaultFolder =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "dalan", "versions");

    /// <summary>AGT-26: set for "dalan run" started by the launcher.</summary>
    public const string LaunchedVariable = "DALAN_LAUNCHED";

    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;

    public TimeProvider Time { get; init; } = TimeProvider.System;

    private string CurrentFile => Path.Combine(folder, "current");

    /// <summary>AGT-26: "dalan run" ends with this code when an update waits in <c>pending</c>.</summary>
    public const int UpdateExitCode = 75;

    private string PendingFile => Path.Combine(folder, "pending");

    public async Task<int> RunAsync(IReadOnlyList<string> arguments, CancellationToken stop)
    {
        AddSelf();
        RefreshFile(folder, self, version, output); // AGT-33
        var wait = FirstWait;
        Trial? trial = null;
        while (!stop.IsCancellationRequested)
        {
            var file = Current();
            var started = Time.GetUtcNow();
            using var run = CancellationTokenSource.CreateLinkedTokenSource(stop);
            var running = runAgent(file, ["run", .. arguments], run.Token);
            if (trial is { } switched)
            {
                trial = null;
                if (!await HealthyAsync(file, running, switched.Health, stop))
                {
                    await run.CancelAsync();
                    await running;
                    if (stop.IsCancellationRequested) return 0;
                    WriteCurrent(switched.Before);
                    UpdateReports.EndTrial(folder);
                    UpdateReports.Add(folder, "rollback", switched.Before, switched.Version);
                    output.WriteLine($"Version {switched.Version} did not open its tunnel in {switched.Health.TotalSeconds:0} s. Going back to {switched.Before}.");
                    continue;
                }

                RefreshFile(folder, self, version, output); // AGT-33
            }

            var code = await running;
            if (stop.IsCancellationRequested || code == 0) return 0;

            // AGT-30: the switch to a checked update; the new version gets its time to open the tunnel.
            if (code == UpdateExitCode && TakePending() is { } pending)
            {
                var before = CurrentName();
                trial = new Trial(pending.Version, before, pending.Health);
                File.Delete(Healthy(FileOf(Safe(pending.Version))));
                WriteCurrent(Safe(pending.Version));
                UpdateReports.StartTrial(folder, before, Safe(pending.Version));
                output.WriteLine($"Switching from {before} to {pending.Version}.");
                continue;
            }

            if (Time.GetUtcNow() - started >= GoodRun) wait = FirstWait;
            output.WriteLine($"The agent stopped with exit code {code}. Starting it again in {wait.TotalSeconds:0} s.");
            try
            {
                await Delay(wait, stop);
            }
            catch (OperationCanceledException)
            {
                return 0;
            }

            wait = wait * 2 < MaxWait ? wait * 2 : MaxWait;
        }

        return 0;
    }

    private sealed record Trial(string Version, string Before, TimeSpan Health);

    /// <summary>AGT-30: true when the new version marked itself healthy within its time (or before it ended).</summary>
    private async Task<bool> HealthyAsync(string file, Task<int> running, TimeSpan health, CancellationToken stop)
    {
        try
        {
            await Task.WhenAny(running, Delay(health, stop));
        }
        catch (OperationCanceledException)
        {
            return true;
        }

        return stop.IsCancellationRequested || File.Exists(Healthy(file));
    }

    /// <summary>AGT-26: a checked version waits for the switch; health is the time it gets to open its tunnel.</summary>
    public static void WritePending(string folder, string version, TimeSpan health)
    {
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, "pending");
        File.WriteAllText(path + ".tmp", $"{version} {(int)health.TotalSeconds}\n");
        File.Move(path + ".tmp", path, overwrite: true);
    }

    public static (string Version, TimeSpan Health)? ReadPending(string folder)
    {
        var path = Path.Combine(folder, "pending");
        if (!File.Exists(path)) return null;
        var parts = File.ReadAllText(path).Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return parts.Length == 2 && int.TryParse(parts[1], out var seconds) && seconds > 0
            ? (parts[0], TimeSpan.FromSeconds(seconds))
            : null;
    }

    /// <summary>The pending update whose file is there; the pending note is gone after.</summary>
    private (string Version, TimeSpan Health)? TakePending()
    {
        var pending = ReadPending(folder);
        if (File.Exists(PendingFile)) File.Delete(PendingFile);
        if (pending is not { } found) return null;
        if (File.Exists(FileOf(Safe(found.Version)))) return found;
        // AGT-27: an antivirus may have removed it.
        output.WriteLine($"The file of version {found.Version} is gone; keeping {CurrentName()}.");
        UpdateReports.Block(folder, CurrentName(), found.Version);
        return null;
    }

    /// <summary>AGT-26: "dalan update" makes a checked version current; the launcher runs it from its next start.</summary>
    public static void MakeCurrent(string folder, string version)
    {
        var path = Path.Combine(folder, "current");
        File.WriteAllText(path + ".tmp", Safe(version) + "\n");
        File.Move(path + ".tmp", path, overwrite: true);
    }

    /// <summary>
    /// AGT-32: the version "dalan update" compares with: the newer of this file's own version and the one the launcher runs
    /// (<c>current</c>), because the <c>dalan</c> a user types may be an older first copy.
    /// </summary>
    public static string InstalledVersion(string folder, string own)
    {
        var path = Path.Combine(folder, "current");
        var named = File.Exists(path) ? File.ReadAllText(path).Trim() : "";
        return named.Length == 0 ? own : AgentVersion.Newest(own, named);
    }

    /// <summary>
    /// AGT-33: the <c>dalan</c> file the user types (outside the versions folder) becomes the version <c>current</c> names when
    /// it is older, so the next <c>dalan update</c> knows it is up to date. A copy next to it, then a rename; on Windows the
    /// running file moves to <c>.old</c> first. True when it was replaced.
    /// </summary>
    public static bool RefreshFile(string folder, string self, string own, TextWriter output)
    {
        var root = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var target = Path.GetFullPath(self);
        if (target.StartsWith(root, OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal)) return false;
        var old = target + ".old";
        if (OperatingSystem.IsWindows()) TryDelete(old); // the file a past refresh moved aside: one dalan stays
        var path = Path.Combine(folder, "current");
        var named = File.Exists(path) ? File.ReadAllText(path).Trim() : "";
        var source = named.Length == 0 ? "" : Path.Combine(folder, Safe(named), Path.GetFileName(target));
        if (!AgentVersion.IsOlder(own, named) || !File.Exists(source)) return false;
        var temporary = target + ".new";
        try
        {
            File.Copy(source, temporary, overwrite: true);
            if (OperatingSystem.IsWindows())
            {
                if (File.Exists(target)) File.Move(target, old);
            }
            else
            {
                File.SetUnixFileMode(temporary, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute
                    | UnixFileMode.GroupRead | UnixFileMode.GroupExecute | UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
            }

            File.Move(temporary, target, overwrite: true);
            output.WriteLine($"{target} is now version {AgentVersion.Of(named)}.");
            return true;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            TryDelete(temporary);
            if (!File.Exists(target) && File.Exists(old)) File.Move(old, target);
            output.WriteLine($"{target} stays version {AgentVersion.Of(own)} ({exception.Message}).");
            return false;
        }
    }

    private static void TryDelete(string file)
    {
        try
        {
            File.Delete(file);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            // A Windows file still in use: the next refresh tries again.
        }
    }

    /// <summary>AGT-30: "dalan run" of a launched version calls this when its tunnel opens.</summary>
    public static void MarkHealthy(string file) => File.WriteAllText(Healthy(file), "");

    private static string Healthy(string file) => Path.Combine(Path.GetDirectoryName(file)!, "healthy");

    private string CurrentName() => File.Exists(CurrentFile) ? File.ReadAllText(CurrentFile).Trim() : Safe(version);

    /// <summary>The file of the current version; this launcher's own copy when current is missing or names no file.</summary>
    private string Current()
    {
        var named = File.Exists(CurrentFile) ? File.ReadAllText(CurrentFile).Trim() : "";
        var file = named.Length > 0 ? FileOf(named) : "";
        if (file.Length > 0 && File.Exists(file)) return file;
        WriteCurrent(Safe(version));
        return FileOf(Safe(version));
    }

    /// <summary>The first start of this version: a copy of this file, then it is current.</summary>
    private void AddSelf()
    {
        var name = Safe(version);
        var copy = FileOf(name);
        if (File.Exists(copy)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
        var temporary = copy + ".tmp";
        File.Copy(self, temporary, overwrite: true);
        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(temporary, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute
                | UnixFileMode.GroupRead | UnixFileMode.GroupExecute | UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
        File.Move(temporary, copy, overwrite: true);
        WriteCurrent(name);
    }

    private void WriteCurrent(string name)
    {
        Directory.CreateDirectory(folder);
        var temporary = CurrentFile + ".tmp";
        File.WriteAllText(temporary, name + "\n");
        File.Move(temporary, CurrentFile, overwrite: true);
    }

    private string FileOf(string name) => Path.Combine(folder, name, Path.GetFileName(self));

    /// <summary>A version as a folder name: letters, digits, '.', '-', '+' and '_' only.</summary>
    public static string Safe(string text)
    {
        var name = new string([.. text.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '+' or '_' ? c : '-')]);
        return name.Trim('.').Length == 0 ? "unknown" : name;
    }

    /// <summary>
    /// The real runner: the agent's output goes to this process's output (the Windows log, journald, launchd's log).
    /// A stop sends SIGTERM on Linux and macOS, so the agent ends its session (AGT-13); after 10 s, or on Windows, it is killed.
    /// </summary>
    public static AgentRunner Real => async (file, arguments, stop) =>
    {
        using var process = new Process
        {
            StartInfo = new ProcessStartInfo(file, arguments)
            {
                // AGT-26: the agent updates itself only under the launcher.
                Environment = { [LaunchedVariable] = "1" },
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            },
        };
        process.OutputDataReceived += (_, line) => { if (line.Data is not null) Console.Out.WriteLine(line.Data); };
        process.ErrorDataReceived += (_, line) => { if (line.Data is not null) Console.Error.WriteLine(line.Data); };
        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        try
        {
            await process.WaitForExitAsync(stop);
            return process.ExitCode;
        }
        catch (OperationCanceledException)
        {
            if (OperatingSystem.IsWindows() || Kill(process.Id, 15) != 0) process.Kill(entireProcessTree: true);
            using var grace = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            try
            {
                await process.WaitForExitAsync(grace.Token);
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
            }

            return 0;
        }
    };

    [LibraryImport("libc", EntryPoint = "kill", SetLastError = true)]
    private static partial int Kill(int pid, int signal);
}
