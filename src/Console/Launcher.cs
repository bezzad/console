using System.ComponentModel;
using System.Diagnostics;

namespace Dalan.WebConsole;

/// <summary>Runs this console file until it ends, or stops it when <c>stop</c> is cancelled: its exit code.</summary>
public delegate Task<int> ConsoleRunner(string file, CancellationToken stop);

/// <summary>
/// CON-472: runs the version named by <c>current</c> in the versions folder, and switches to an update that waits in
/// <c>pending</c>, back again when the new version does not serve in time. A launcher whose own version is not in the folder
/// yet copies itself there and makes it current. Alone it starts the console again after a crash; under `dalan` it ends with
/// the console's code instead, so the next start brings a new proof.
/// </summary>
public sealed class Launcher(string folder, string self, string version, bool tunnel, ConsoleRunner run, TextWriter log)
{
    /// <summary>The console ends with this code when an update waits in <c>pending</c>.</summary>
    public const int UpdateExitCode = 75;

    /// <summary>The console's code for "cannot start": root, the port taken, a store it cannot read.</summary>
    public const int CannotStart = 2;

    static readonly TimeSpan FirstWait = TimeSpan.FromSeconds(1), MaxWait = TimeSpan.FromSeconds(30);

    /// <summary>A run this long was healthy: the next wait starts at one second again.</summary>
    static readonly TimeSpan GoodRun = TimeSpan.FromMinutes(1);

    /// <summary>The time a new version gets until it serves.</summary>
    public static readonly TimeSpan Health = TimeSpan.FromSeconds(60);

    public static string DefaultFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "dalan", "console-versions");

    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;

    public TimeProvider Time { get; init; } = TimeProvider.System;

    public async Task<int> RunAsync(CancellationToken stop)
    {
        AddSelf();
        var wait = FirstWait;
        string? before = null;  // the version to go back to, while the current one is on trial
        while (true)
        {
            var file = Current();
            var started = Time.GetTimestamp();
            using var child = CancellationTokenSource.CreateLinkedTokenSource(stop);
            var running = run(file, child.Token);
            if (before is { } good)
            {
                before = null;
                if (!await HealthyAsync(file, running, stop))
                {
                    await child.CancelAsync();
                    await running;
                    var bad = Read(folder, "current");
                    Write(folder, "blocked", bad);
                    Write(folder, "current", good);
                    log.WriteLine($"Version {bad} did not serve in {Health.TotalSeconds:0} s. Going back to {good}.");
                    continue;
                }
            }

            var code = await running;
            if (stop.IsCancellationRequested) return code == UpdateExitCode ? 0 : code;
            if (code == 0) return 0;
            if (code == UpdateExitCode && TakePending() is { } next)
            {
                before = Read(folder, "current");
                File.Delete(HealthyFile(FileOf(next)));
                Write(folder, "current", next);
                log.WriteLine($"Switching from {before} to {next}.");
                continue;
            }

            if (tunnel || code == CannotStart) return code;
            if (Time.GetElapsedTime(started) >= GoodRun) wait = FirstWait;
            log.WriteLine($"The console stopped with exit code {code}. Starting it again in {wait.TotalSeconds:0} s.");
            try { await Delay(wait, stop); }
            catch (OperationCanceledException) { return 0; }
            wait = wait * 2 < MaxWait ? wait * 2 : MaxWait;
        }
    }

    /// <summary>True when the new version marked itself healthy in time (or this launcher stops).</summary>
    async Task<bool> HealthyAsync(string file, Task<int> running, CancellationToken stop)
    {
        try { await Task.WhenAny(running, Delay(Health, stop)); }
        catch (OperationCanceledException) { return true; }
        return stop.IsCancellationRequested || File.Exists(HealthyFile(file));
    }

    /// <summary>The console serves: this file is a good one. A folder that cannot be written never stops a console.</summary>
    public static void MarkHealthy(string file)
    {
        try { File.WriteAllText(HealthyFile(file), ""); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { System.Console.Error.WriteLine($"cannot mark this version as good: {e.Message}"); }
    }

    static string HealthyFile(string file) => Path.Combine(Path.GetDirectoryName(file)!, "healthy");

    /// <summary>The content of <c>current</c>, <c>pending</c> or <c>blocked</c> (a version that did not serve here); "" when there is none.</summary>
    public static string Read(string folder, string name)
    {
        var path = Path.Combine(folder, name);
        return File.Exists(path) ? File.ReadAllText(path).Trim() : "";
    }

    public static void Write(string folder, string name, string content)
    {
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, name);
        File.WriteAllText(path + ".tmp", content + "\n");
        File.Move(path + ".tmp", path, overwrite: true);
    }

    /// <summary>The update that waits and is there; the note is gone after.</summary>
    string? TakePending()
    {
        var name = Safe(Read(folder, "pending"));
        File.Delete(Path.Combine(folder, "pending"));
        if (File.Exists(FileOf(name))) return name;
        log.WriteLine($"The file of version {name} is gone; keeping {Read(folder, "current")}.");  // an antivirus may have removed it
        return null;
    }

    /// <summary>The file of the current version; this launcher's own copy when <c>current</c> names none.</summary>
    string Current()
    {
        var named = Read(folder, "current");
        if (named.Length > 0 && File.Exists(FileOf(named))) return FileOf(named);
        Write(folder, "current", Safe(version));
        return FileOf(Safe(version));
    }

    void AddSelf()
    {
        var copy = FileOf(Safe(version));
        if (File.Exists(copy)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
        File.Copy(self, copy + ".tmp", overwrite: true);
        MakeProgram(copy + ".tmp");
        File.Move(copy + ".tmp", copy, overwrite: true);
        Write(folder, "current", Safe(version));
    }

    public static void MakeProgram(string file)
    {
        if (OperatingSystem.IsWindows()) return;
        File.SetUnixFileMode(file, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute
            | UnixFileMode.GroupRead | UnixFileMode.GroupExecute | UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
    }

    string FileOf(string name) => Path.Combine(folder, name, Path.GetFileName(self));

    /// <summary>A version as a folder name: letters, digits, '.', '-', '+' and '_' only.</summary>
    static string Safe(string text)
    {
        var name = new string([.. text.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '+' or '_' ? c : '-')]);
        return name.Trim('.').Length == 0 ? "unknown" : name;
    }
}

/// <summary>
/// CON-472: the console as a child of the launcher, which always holds its stdin: closing it is the clean stop on every
/// system, and a launcher that dies leaves no console. Under `dalan` the lines of the contract pass through: `dalan`'s stdin
/// to the console, the console's events to `dalan`. The first line is kept in memory for the console after an update.
/// </summary>
sealed class ConsoleChild
{
    readonly Lock gate = new();
    readonly Stream? events;  // null: no `dalan`
    Stream? input;            // the running console's stdin
    string? hello;

    /// <summary><paramref name="gone"/>: `dalan` closed our stdin.</summary>
    public ConsoleChild(bool tunnel, Action gone)
    {
        if (!tunnel) return;
        // Set aside, so the console inherits neither end of the pipes to `dalan`.
        var (stdin, stdout) = Tunnel.Pipes.Take();
        events = stdout;
        new Thread(() => Listen(new Tunnel.Lines(stdin), gone)) { IsBackground = true, Name = "dalan" }.Start();
    }

    public async Task<int> RunAsync(string file, CancellationToken stop)
    {
        using var process = new Process
        {
            StartInfo = new(file, events is null ? ["run"] : ["run", "--tunnel"])
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = events is not null,
            },
        };
        try { process.Start(); }
        catch (Exception e) when (e is Win32Exception or IOException)
        {
            System.Console.Error.WriteLine($"error: {e.Message}");
            return Launcher.CannotStart;
        }
        lock (gate)
        {
            input = process.StandardInput.BaseStream;
            if (hello is not null) Send(hello);
        }
        var copy = events is null ? Task.CompletedTask : CopyAsync(process.StandardOutput.BaseStream, events);
        try { await process.WaitForExitAsync(stop); }
        catch (OperationCanceledException)
        {
            Close();
            using var grace = new CancellationTokenSource(Grace());
            try { await process.WaitForExitAsync(grace.Token); }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                await process.WaitForExitAsync(CancellationToken.None);
            }
        }
        lock (gate) input = null;
        await copy.WaitAsync(TimeSpan.FromSeconds(1), CancellationToken.None).ContinueWith(_ => { }, TaskScheduler.Default);
        return process.ExitCode;
    }

    /// <summary>The console ends itself after stop_wait seconds; one that hangs gets a second more.</summary>
    static TimeSpan Grace()
    {
        try { return TimeSpan.FromSeconds(Cfg.Load().StopWait + 1); }
        catch (Exception e) when (e is IOException or InvalidDataException) { return TimeSpan.FromSeconds(9); }
    }

    void Listen(Tunnel.Lines lines, Action gone)
    {
        while (lines.Next() is { } line)
            lock (gate)
            {
                hello ??= line;
                Send(line);
            }
        gone();
    }

    void Send(string line)
    {
        try
        {
            input?.Write(System.Text.Encoding.UTF8.GetBytes(line + "\n"));
            input?.Flush();
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { }  // it is gone; its exit code says the rest
    }

    void Close()
    {
        lock (gate)
            try { input?.Dispose(); }
            catch (IOException) { }
    }

    static async Task CopyAsync(Stream from, Stream to)
    {
        try { await from.CopyToAsync(to); }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { }
    }
}
