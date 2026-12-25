using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

namespace Dalan.WebConsole;

/// <summary>
/// CON-468: the console's half of contract v1 (docs/CONSOLE-CONTRACT.md), `console start --tunnel`. The first stdin line
/// brings the proof and the site's host; stdin open means `dalan` lives, and its end stops this console; events go to
/// stdout, everything else to stderr. CON-472: under the console's own launcher with no `dalan`, the same without the first
/// line and the events: stdin open means the launcher lives.
/// </summary>
static partial class Tunnel
{
    /// <summary>The number in a release's manifest too (scripts/sign.sh reads it here).</summary>
    internal const int Contract = 1;

    const int MaxLine = 64 * 1024;

    static readonly Lock Gate = new();
    static Stream? events;
    static HttpServer? server;
    static bool ending, stopped;

    /// <summary>True when `dalan` runs this console.</summary>
    public static bool On { get; private set; }

    /// <summary>The site's host as `dalan` knows it: requests for another one are refused.</summary>
    public static string Host { get; private set; } = "";

    /// <summary>`dalan` is gone or stops: a console that still waits for its port gives up.</summary>
    public static bool Ending { get { lock (Gate) return ending; } }

    /// <summary>CON-472: called once the console serves.</summary>
    public static Action? Healthy { get; set; }

    public static int Start(bool contract = true)
    {
        var (input, output) = Pipes.Take();
        events = output;
        var lines = new Lines(input);
        if (contract && !Hello(lines.Next()))
        {
            System.Console.Error.WriteLine($"error: the first line on stdin is not of contract {Contract} (`dalan run` starts this console)");
            return 2;
        }
        On = contract;
        ConsoleCommand.InsideAgent = true;
        // First in line: `dalan` hears it before the chats are closed.
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Stopped();
        // Ctrl+C in a terminal reaches this process too; `dalan` stops it in its own order.
        using var interrupt = PosixSignalRegistration.Create(PosixSignal.SIGINT, c => c.Cancel = true);
        new Thread(() => Listen(lines)) { IsBackground = true, Name = "dalan" }.Start();
        try { return Api.Serve(); }
        catch (Exception e) when (e is ArgumentException or InvalidDataException or PlatformNotSupportedException or IOException or UnauthorizedAccessException)
        {
            System.Console.Error.WriteLine($"error: {e.Message}");
            return 2;
        }
    }

    /// <summary>The first line; nothing of it is ever printed.</summary>
    static bool Hello(string? line)
    {
        var hello = J.Obj(line);
        var (proof, host) = (hello.Str("proof"), hello.Str("host"));
        if (hello.Long("v") != Contract || !Proof().IsMatch(proof) || host.Length == 0) return false;
        (AgentProof.Secret, Host) = (proof, host);
        if (hello.O("update").Str("server") is { Length: > 0 } from && ConsoleCommand.UpdateFrom is { } make) ConsoleCommand.Update = make(from, hello.O("update").Str("proxy"));
        return true;
    }

    [GeneratedRegex(@"\A[0-9a-f]{64}\z")]
    private static partial Regex Proof();

    /// <summary>What `dalan` says after the first line, until it is gone. An unknown line is a later version's: left alone.</summary>
    static void Listen(Lines lines)
    {
        while (lines.Next() is { } line)
            if (J.Obj(line).Str("ask") == "busy")
                ThreadPool.QueueUserWorkItem(_ => Say(new JsonObject { ["v"] = Contract, ["event"] = "busy", ["busy"] = Busy() }));
        lock (Gate)
        {
            ending = true;
            server?.Stop();  // Api.Serve returns; the chats are closed as at any exit
        }
        Stopped();
        Thread.Sleep(TimeSpan.FromSeconds(Cfg.Load().StopWait));
        System.Diagnostics.Process.GetCurrentProcess().Kill();  // a chat that does not close never leaves a console behind
    }

    /// <summary>CON-67: an update must wait: work runs, the console is in use, or Automatic update is off.</summary>
    static bool Busy()
    {
        try { return !Updates.MayRestart(); }
        catch (Exception e) when (e is IOException or InvalidDataException) { return true; }
    }

    /// <summary>The server has its port: from now on the end of stdin stops it.</summary>
    public static void Serving(HttpServer srv)
    {
        lock (Gate)
        {
            server = srv;
            if (ending) srv.Stop();
        }
    }

    public static void Ready(int port, string version)
    {
        Healthy?.Invoke();
        Say(new JsonObject { ["v"] = Contract, ["event"] = "ready", ["port"] = port, ["version"] = version });
    }

    static void Stopped()
    {
        lock (Gate)
        {
            if (stopped) return;
            stopped = true;
        }
        Say(new JsonObject { ["v"] = Contract, ["event"] = "stopped" });
    }

    static readonly Lock Writing = new();

    static void Say(JsonObject what)
    {
        if (!On) return;
        try
        {
            lock (Writing)
            {
                events!.Write(Encoding.UTF8.GetBytes(J.Dump(what) + "\n"));
                events.Flush();
            }
        }
        catch (IOException) { }  // `dalan` is gone; the end of stdin says so too
    }

    /// <summary>Lines of UTF-8 text; a line over the limit ends them, as the end of the stream does.</summary>
    internal sealed class Lines(Stream input)
    {
        readonly byte[] buf = new byte[MaxLine];
        int have;

        public string? Next()
        {
            while (true)
            {
                var end = Array.IndexOf(buf, (byte)'\n', 0, have);
                if (end >= 0)
                {
                    var line = Encoding.UTF8.GetString(buf, 0, end).TrimEnd('\r');
                    have -= end + 1;
                    Array.Copy(buf, end + 1, buf, 0, have);
                    Array.Clear(buf, have, end + 1);
                    return line;
                }
                if (have == buf.Length) return null;
                int got;
                try { got = input.Read(buf, have, buf.Length - have); }
                catch (IOException) { return null; }
                if (got == 0) return null;
                have += got;
            }
        }
    }

    /// <summary>
    /// The contract's stdin and stdout as private handles that no program below the console inherits: a shell or an assistant
    /// can neither read the proof's pipe nor write an event. What it inherits instead is an empty stdin and stderr as stdout.
    /// </summary>
    internal static partial class Pipes
    {
        public static (Stream In, Stream Out) Take()
        {
            var (i, o) = OperatingSystem.IsWindows() ? TakeWindows() : TakeUnix();
            return (new FileStream(new SafeFileHandle(i, true), FileAccess.Read, 0), new FileStream(new SafeFileHandle(o, true), FileAccess.Write, 0));
        }

        static unsafe (nint, nint) TakeUnix()
        {
            int Private(int fd)
            {
                var copy = Libc.Dup(fd);
                if (copy < 0 || Libc.Ioctl(copy, Libc.FIOCLEX, null) != 0) throw new IOException("no stdin or stdout");
                return copy;
            }
            var pair = ((nint)Private(0), (nint)Private(1));
            var none = Libc.Open("/dev/null", 0, 0);
            if (none < 0 || Libc.Dup2(none, 0) < 0 || Libc.Dup2(2, 1) < 0) throw new IOException("cannot set stdin and stdout aside");
            if (none > 2) _ = Libc.Close(none);
            return pair;
        }

        const int StdIn = -10, StdOut = -11, StdErr = -12;

        static (nint, nint) TakeWindows()
        {
            var (i, o) = (GetStdHandle(StdIn), GetStdHandle(StdOut));
            if (!SetHandleInformation(i, 1, 0) || !SetHandleInformation(o, 1, 0)  // 1: HANDLE_FLAG_INHERIT
                || !SetStdHandle(StdIn, 0) || !SetStdHandle(StdOut, GetStdHandle(StdErr))) throw new IOException("cannot set stdin and stdout aside");
            return (i, o);
        }

        [LibraryImport("kernel32.dll", SetLastError = true)]
        private static partial nint GetStdHandle(int which);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool SetStdHandle(int which, nint handle);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool SetHandleInformation(nint handle, int mask, int flags);
    }
}
