using System.ComponentModel;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Dalan.Agent;

/// <summary>AGT-39: <c>console_times</c> of the config file, in seconds: the pause before the console starts again (it
/// doubles from the first to the largest), its time to end when <c>dalan</c> stops (under the launcher's 10 seconds), and
/// its time to say whether an update may restart it.</summary>
public sealed record ConsoleTimes(int FirstWait = 1, int MaxWait = 30, int StopWait = 8, int BusyWait = 15);

/// <summary>The first line on the console's stdin (docs/CONSOLE-CONTRACT.md).</summary>
public sealed record ConsoleHello(
    int V, string Proof, string Host, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ConsoleUpdateSource? Update = null);

/// <summary>CON-53: where ⚙︎ Check for update looks, under the launcher only.</summary>
public sealed record ConsoleUpdateSource(
    string Server, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Proxy = null);

/// <summary>A question to the console, on a later line of its stdin.</summary>
public sealed record ConsoleAsk(int V, string Ask);

/// <summary>One line of the console's stdout that is an event.</summary>
public sealed record ConsoleEvent(int V = 0, string? Event = null, int Port = 0, string? Version = null, bool Busy = false);

/// <summary>The answer of <c>console prepare --json</c>.</summary>
public sealed record ConsolePrepared(int V = 0, int Port = 0, string? Project = null);

/// <summary>
/// AGT-38, AGT-39: all that <c>dalan</c> knows of the console: a program it starts, with contract v1 between the two
/// (docs/CONSOLE-CONTRACT.md). Its proof is made here for each start, goes only through its stdin, and is given to nobody
/// but the forwarder, and only while the console says it is ready.
/// </summary>
public sealed class ConsoleProgram(string file, IReadOnlyList<string> command, ConsoleTimes times, TextWriter output, TextWriter errors)
{
    public const int Contract = 1;

    /// <summary>CON-85: the header with the proof, on each request to the console and on no other.</summary>
    public const string ProofHeader = "X-Tunnel-Proof";

    /// <summary>The console's exit code for "cannot start": root, the port taken, a store it cannot read.</summary>
    private const int CannotStart = 2;

    /// <summary>A run this long was healthy: the next pause starts at the first one again.</summary>
    private static readonly TimeSpan GoodRun = TimeSpan.FromMinutes(1);

    /// <summary>Where the console's requests go now.</summary>
    public sealed record Door(int Port, string Proof);

    private volatile Door? _open;
    private volatile TaskCompletionSource<bool>? _asked;
    private volatile Process? _process;

    /// <summary>The console's door between its <c>ready</c> and its <c>stopped</c> or its end; null: send it nothing.</summary>
    public Door? Open => _open;

    /// <summary>CON-53: goes in the first line, so the console can check for an update (null: it has no such button).</summary>
    public ConsoleUpdateSource? Update { get; init; }

    /// <summary>Asked with the exit code after a run that failed: true ends <c>dalan</c> too, so the console is not started
    /// again (an update waits for the launcher).</summary>
    public Func<int, bool> EndsDalan { get; init; } = _ => false;

    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;

    /// <summary>Keeps the console running until <paramref name="stop"/>, once <paramref name="host"/> (the site's host) is known.</summary>
    public async Task RunAsync(Task<string> host, CancellationToken stop)
    {
        try
        {
            var name = await host.WaitAsync(stop);
            var wait = Seconds(times.FirstWait);
            while (true)
            {
                var started = Stopwatch.GetTimestamp();
                var code = await RunOnceAsync(name, stop);
                if (stop.IsCancellationRequested || code == 0) return;
                if (code == CannotStart)
                {
                    output.WriteLine("The console did not start (see above).");
                    return;
                }

                if (EndsDalan(code)) return;
                if (Stopwatch.GetElapsedTime(started) >= GoodRun) wait = Seconds(times.FirstWait);
                output.WriteLine($"The console stopped with exit code {code}. Starting it again in {wait.TotalSeconds:0} s.");
                await Delay(wait, stop);
                wait = wait * 2 < Seconds(times.MaxWait) ? wait * 2 : Seconds(times.MaxWait);
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
            // dalan stops.
        }
    }

    /// <summary>One run of the console: its exit code. A stop closes its stdin, then ends what is left of it.</summary>
    private async Task<int> RunOnceAsync(string host, CancellationToken stop)
    {
        var proof = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        using var process = new Process { StartInfo = Info(["start", "--tunnel"], stdin: true) };
        try
        {
            process.Start();
        }
        catch (Exception exception) when (exception is Win32Exception or IOException)
        {
            errors.WriteLine($"error: {exception.Message}");
            return CannotStart;
        }

        _process = process;
        var wrong = false; // it speaks another contract
        var reading = Task.WhenAll(
            LinesAsync(process.StandardOutput, line =>
            {
                if (Event(line) is not { } said) Log(output, line);
                else if (said is { Event: "ready", V: Contract, Port: > 0 and < 65536 }) _open = new Door(said.Port, proof);
                else if (said.Event == "ready")
                {
                    wrong = true;
                    errors.WriteLine($"error: the console speaks contract {said.V}, this dalan speaks {Contract}");
                    Kill(process);
                }
                else if (said.Event == "stopped") _open = null;
                else if (said.Event == "busy") _asked?.TrySetResult(said.Busy);
            }, atEnd: () => _open = null),
            LinesAsync(process.StandardError, line => Log(errors, line)));
        Say(process, JsonSerializer.Serialize(new ConsoleHello(Contract, proof, host, Update), AgentJson.Default.ConsoleHello));
        try
        {
            await process.WaitForExitAsync(stop);
        }
        catch (OperationCanceledException)
        {
            _open = null;
            await EndAsync(process);
        }
        finally
        {
            _open = null;
            _process = null;
            _asked?.TrySetResult(true);
        }

        // The last lines of its log; a program it left behind may still hold its stderr, so not for long.
        await Task.WhenAny(reading, Task.Delay(TimeSpan.FromSeconds(1), CancellationToken.None));
        return wrong ? CannotStart : process.HasExited ? process.ExitCode : 0;

        // The proof never reaches a log, whatever the console prints.
        void Log(TextWriter log, string line)
        {
            if (!line.Contains(proof, StringComparison.OrdinalIgnoreCase)) log.WriteLine(line);
        }
    }

    private async Task EndAsync(Process process)
    {
        try
        {
            process.StandardInput.Close();
        }
        catch (Exception exception) when (exception is IOException or InvalidOperationException)
        {
            // It is gone already.
        }

        using var limit = new CancellationTokenSource(Seconds(times.StopWait));
        try
        {
            await process.WaitForExitAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            Kill(process);
            await Task.WhenAny(process.WaitForExitAsync(CancellationToken.None), Task.Delay(TimeSpan.FromSeconds(1), CancellationToken.None));
        }
    }

    /// <summary>CON-67: must an update wait? The console is asked; no answer in time counts as yes, no running console as no.</summary>
    public async Task<bool> BusyAsync(CancellationToken cancellationToken)
    {
        if (_open is null || _process is not { } process) return false;
        var asked = _asked = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        Say(process, JsonSerializer.Serialize(new ConsoleAsk(Contract, "busy"), AgentJson.Default.ConsoleAsk));
        try
        {
            return await asked.Task.WaitAsync(Seconds(times.BusyWait), cancellationToken);
        }
        catch (TimeoutException)
        {
            return true;
        }
        finally
        {
            _asked = null;
        }
    }

    /// <summary>CON-28: the console's half of the setup, <c>console prepare</c>: its port and the project it added ("" when none).</summary>
    public static async Task<(int Port, string Project)> PrepareAsync(string file, IReadOnlyList<string> command, string url, string folder)
    {
        var program = new ConsoleProgram(file, command, new ConsoleTimes(), TextWriter.Null, TextWriter.Null);
        using var process = new Process { StartInfo = program.Info(["prepare", "--url", url, "--folder", folder, "--json"], stdin: false) };
        process.Start();
        var said = process.StandardOutput.ReadToEndAsync();
        var why = process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();
        var answer = process.ExitCode == 0 ? Json(await said, AgentJson.Default.ConsolePrepared) : null;
        if (answer is { V: Contract, Port: > 0 and < 65536 }) return (answer.Port, answer.Project ?? "");
        var text = (await why).Trim();
        const string Prefix = "error: ";
        throw new AgentStopException(text.Length == 0 ? "The console could not be prepared." : text.StartsWith(Prefix, StringComparison.Ordinal) ? text[Prefix.Length..] : text);
    }

    /// <summary>Its output is UTF-8 on every system.</summary>
    private ProcessStartInfo Info(IEnumerable<string> arguments, bool stdin)
    {
        var utf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
        var info = new ProcessStartInfo(file, [.. command, .. arguments])
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = stdin,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = utf8,
        };
        if (stdin) info.StandardInputEncoding = utf8;
        return info;
    }

    /// <summary>A line of stdin; a console that is gone does not read it, and its exit code says the rest.</summary>
    private static void Say(Process process, string line)
    {
        try
        {
            process.StandardInput.Write(line + "\n");
            process.StandardInput.Flush();
        }
        catch (Exception exception) when (exception is IOException or InvalidOperationException)
        {
            // Gone, or its stdin was just closed.
        }
    }

    private static async Task LinesAsync(StreamReader reader, Action<string> line, Action? atEnd = null)
    {
        try
        {
            while (await reader.ReadLineAsync() is { } text) line(text);
        }
        catch (Exception exception) when (exception is IOException or InvalidOperationException or OperationCanceledException)
        {
            // The run is over.
        }

        atEnd?.Invoke();
    }

    private static ConsoleEvent? Event(string line) =>
        line.StartsWith('{') && Json(line, AgentJson.Default.ConsoleEvent) is { Event.Length: > 0 } said ? said : null;

    private static T? Json<T>(string text, System.Text.Json.Serialization.Metadata.JsonTypeInfo<T> type) where T : class
    {
        try
        {
            return JsonSerializer.Deserialize(text, type);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static void Kill(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (Exception exception) when (exception is InvalidOperationException or Win32Exception or AggregateException)
        {
            // It just ended.
        }
    }

    private static TimeSpan Seconds(int seconds) => TimeSpan.FromSeconds(Math.Clamp(seconds, 1, 3600));
}
