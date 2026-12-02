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

    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;

    public TimeProvider Time { get; init; } = TimeProvider.System;

    private string CurrentFile => Path.Combine(folder, "current");

    public async Task<int> RunAsync(IReadOnlyList<string> arguments, CancellationToken stop)
    {
        AddSelf();
        var wait = FirstWait;
        while (!stop.IsCancellationRequested)
        {
            var file = Current();
            var started = Time.GetUtcNow();
            var code = await runAgent(file, ["run", .. arguments], stop);
            if (stop.IsCancellationRequested || code == 0) return 0;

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
    private static string Safe(string text)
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
