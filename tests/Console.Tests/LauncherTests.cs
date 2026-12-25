using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-472: the console's own launcher, with a console that is only a function here.</summary>
public sealed class LauncherTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("console-launcher-").FullName;
    private readonly StringWriter _log = new();
    private readonly List<string> _ran = [];
    private readonly List<double> _waits = [];

    private string Versions => Path.Combine(_root, "versions");

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public async Task CON472_the_first_start_copies_itself_and_runs_the_copy()
    {
        Assert.Equal(0, await Start("1.0.0", _ => 0));

        Assert.Equal(["1.0.0"], _ran);
        Assert.Equal("1.0.0", Launcher.Read(Versions, "current"));
        Assert.Equal("program 1.0.0", File.ReadAllText(FileOf("1.0.0")));
    }

    [Fact]
    public async Task CON472_an_older_launcher_runs_the_version_that_is_current()
    {
        await Start("1.0.0", _ => 0);
        Put("1.1.0");
        Launcher.Write(Versions, "current", "1.1.0");

        await Start("1.0.0", _ => 0);

        Assert.Equal(["1.0.0", "1.1.0"], _ran);
    }

    [Fact]
    public async Task CON472_alone_a_crash_starts_it_again_after_a_growing_wait()
    {
        var left = 7;
        Assert.Equal(0, await Start("1.0.0", _ => --left == 0 ? 0 : 3));

        Assert.Equal([1.0, 2, 4, 8, 16, 30], _waits);
    }

    [Fact]
    public async Task CON472_alone_a_console_that_cannot_start_ends_the_launcher()
    {
        Assert.Equal(Launcher.CannotStart, await Start("1.0.0", _ => Launcher.CannotStart));
        Assert.Single(_ran);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(137)]
    public async Task CON472_under_dalan_the_launcher_ends_with_the_consoles_code(int code)
    {
        Assert.Equal(code, await Start("1.0.0", _ => code, tunnel: true));
        Assert.Single(_ran);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CON472_an_update_that_serves_stays(bool tunnel)
    {
        Put("1.1.0");
        Assert.Equal(0, await Start("1.0.0", file =>
        {
            if (VersionOf(file) == "1.0.0")
            {
                Launcher.Write(Versions, "pending", "1.1.0");
                return Launcher.UpdateExitCode;
            }

            Launcher.MarkHealthy(file);
            return 0;
        }, tunnel));

        Assert.Equal(["1.0.0", "1.1.0"], _ran);
        Assert.Equal(("1.1.0", "", ""), (Launcher.Read(Versions, "current"), Launcher.Read(Versions, "pending"), Launcher.Read(Versions, "blocked")));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CON472_an_update_that_does_not_serve_goes_back_and_is_named(bool tunnel)
    {
        Put("1.1.0");
        // A mark of an earlier run of that version says nothing about this one.
        Launcher.MarkHealthy(FileOf("1.1.0"));
        var first = true;
        Assert.Equal(0, await Start("1.0.0", file =>
        {
            if (VersionOf(file) == "1.1.0") return 1;
            if (!first) return 0;
            first = false;
            Launcher.Write(Versions, "pending", "1.1.0");
            return Launcher.UpdateExitCode;
        }, tunnel));

        Assert.Equal(["1.0.0", "1.1.0", "1.0.0"], _ran);
        Assert.Equal(("1.0.0", "1.1.0"), (Launcher.Read(Versions, "current"), Launcher.Read(Versions, "blocked")));
        Assert.Contains("Version 1.1.0 did not serve in 60 s. Going back to 1.0.0.", _log.ToString());
    }

    [Fact]
    public async Task CON472_an_update_that_hangs_is_stopped_after_its_time()
    {
        Put("1.1.0");
        var (first, stopped) = (true, false);
        var launcher = New("1.0.0", async (file, stop) =>
        {
            _ran.Add(VersionOf(file));
            if (VersionOf(file) == "1.1.0")
            {
                try { await Task.Delay(Timeout.Infinite, stop); }
                catch (OperationCanceledException) { stopped = true; }
                return 137;
            }

            if (!first) return 0;
            first = false;
            Launcher.Write(Versions, "pending", "1.1.0");
            return Launcher.UpdateExitCode;
        }, tunnel: true);

        Assert.Equal(0, await launcher.RunAsync(TestContext.Current.CancellationToken));
        Assert.True(stopped);
        Assert.Equal([60.0], _waits);
        Assert.Equal(["1.0.0", "1.1.0", "1.0.0"], _ran);
    }

    [Fact]
    public async Task CON472_an_update_whose_file_is_gone_keeps_the_version()
    {
        var first = true;
        Assert.Equal(0, await Start("1.0.0", _ =>
        {
            if (!first) return 0;
            first = false;
            Launcher.Write(Versions, "pending", "1.1.0");
            return Launcher.UpdateExitCode;
        }));

        Assert.Equal(["1.0.0", "1.0.0"], _ran);
        Assert.Contains("The file of version 1.1.0 is gone; keeping 1.0.0.", _log.ToString());
    }

    [Fact]
    public async Task CON472_a_stop_ends_the_console_and_the_launcher()
    {
        using var stop = new CancellationTokenSource();
        var launcher = New("1.0.0", async (_, token) =>
        {
            await stop.CancelAsync();
            Assert.True(token.IsCancellationRequested);
            return 0;
        });

        Assert.Equal(0, await launcher.RunAsync(stop.Token));
    }

    private Task<int> Start(string version, Func<string, int> console, bool tunnel = false) => New(version, (file, _) =>
    {
        _ran.Add(VersionOf(file));
        return Task.FromResult(console(file));
    }, tunnel).RunAsync(TestContext.Current.CancellationToken);

    private Launcher New(string version, ConsoleRunner console, bool tunnel = false)
    {
        var self = Path.Combine(_root, "console");
        File.WriteAllText(self, $"program {version}");
        return new Launcher(Versions, self, version, tunnel, console, _log)
        {
            Delay = (wait, _) =>
            {
                _waits.Add(wait.TotalSeconds);
                return Task.CompletedTask;
            },
        };
    }

    private string FileOf(string version) => Path.Combine(Versions, version, "console");

    private static string VersionOf(string file) => Path.GetFileName(Path.GetDirectoryName(file)!);

    private void Put(string version)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(FileOf(version))!);
        File.WriteAllText(FileOf(version), $"program {version}");
    }
}
