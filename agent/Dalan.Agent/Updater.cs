using System.Runtime.InteropServices;

namespace Dalan.Agent;

/// <summary>
/// AGT-26: downloads a release from the agent's own Dalan server (<c>/downloads</c>, never a foreign host), checks the
/// signed manifest (DEL-11) and the file's SHA-256, and puts the file in the versions folder (AGT-25). Nothing unchecked stays.
/// </summary>
public sealed class Updater(HttpClient server, string folder, string fileName, TextWriter output)
{
    public string PublicKey { get; init; } = ReleaseManifest.PublicKey;

    /// <summary>AGT-28: the last download failed a check (signature, missing file, hash): a <c>failure</c>, not "nothing newer".</summary>
    public bool Failed { get; private set; }

    /// <summary>CON-53: the last line this updater printed (the reason of a failure).</summary>
    public string Message { get; private set; } = "";

    /// <summary>CON-53: each step for the console's button: "checking", "downloading" (with the release and its percent,
    /// -1 when the size is unknown) and "verifying".</summary>
    public Action<string, string, int>? Progress { get; set; }

    /// <summary>The name of this system's file on the server.</summary>
    public string FileName { get; init; } = FileFor(
        OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacOS() ? "macos" : "linux", RuntimeInformation.OSArchitecture);

    public static string FileFor(string system, Architecture architecture) =>
        $"dalan-{system}-{(architecture == Architecture.Arm64 ? "arm64" : "x64")}{(system == "windows" ? ".exe" : "")}";

    /// <summary>The version now in the versions folder, checked; null when there is none newer than <paramref name="current"/> or a check failed.</summary>
    public async Task<string?> DownloadAsync(string current, CancellationToken cancellationToken)
    {
        Failed = false;
        Progress?.Invoke("checking", "", -1);
        Say("Reading the newest release from Dalan ...");
        var manifest = await server.GetByteArrayAsync("/downloads/manifest.json", cancellationToken);
        var signature = await server.GetByteArrayAsync("/downloads/manifest.sig", cancellationToken);
        if (ReleaseManifest.Verify(manifest, signature, PublicKey) is not { } release)
        {
            Say("The release's signature is wrong: nothing was installed.");
            Failed = true;
            return null;
        }

        if (!AgentVersion.IsOlder(current, release.Version))
        {
            Say($"Already up to date: version {AgentVersion.Of(current)} is the newest.");
            return null;
        }

        if (!release.Files.ContainsKey(FileName))
        {
            Say($"Release {release.Version} has no {FileName}.");
            Failed = true;
            return null;
        }

        Say($"Downloading {FileName} {release.Version} ...");
        Progress?.Invoke("downloading", release.Version, 0);
        var file = Path.Combine(folder, Launcher.Safe(release.Version), fileName);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var download = file + ".download";
        using (var response = await server.GetAsync($"/downloads/{FileName}", HttpCompletionOption.ResponseHeadersRead, cancellationToken))
        {
            response.EnsureSuccessStatusCode();
            await using var stream = File.Create(download);
            await using var body = await response.Content.ReadAsStreamAsync(cancellationToken);
            var total = response.Content.Headers.ContentLength ?? 0;
            var buffer = new byte[81920];
            long done = 0;
            var shown = 0;
            int read;
            while ((read = await body.ReadAsync(buffer, cancellationToken)) > 0)
            {
                await stream.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                done += read;
                var percent = total > 0 ? (int)(done * 100 / total) : -1;
                if (percent != shown) Progress?.Invoke("downloading", release.Version, shown = percent);
            }
        }

        Progress?.Invoke("verifying", release.Version, -1);
        if (!ReleaseManifest.Matches(release, FileName, download))
        {
            File.Delete(download);
            if (!Directory.EnumerateFileSystemEntries(Path.GetDirectoryName(file)!).Any()) Directory.Delete(Path.GetDirectoryName(file)!);
            Say("The downloaded file is not the signed one: it was deleted.");
            Failed = true;
            return null;
        }

        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(download, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute
                | UnixFileMode.GroupRead | UnixFileMode.GroupExecute | UnixFileMode.OtherRead | UnixFileMode.OtherExecute);
        File.Move(download, file, overwrite: true);
        Say($"Checked the signature and the file of {release.Version}.");
        return release.Version;
    }

    private void Say(string line)
    {
        Message = line;
        output.WriteLine(line);
    }
}

/// <summary>
/// AGT-26: under the launcher, an <c>update</c> from the server is downloaded in the background; when no visitor request came for
/// <c>idle_seconds</c>, it is named in <c>pending</c> and the agent stops (exit code 75) so the launcher switches (AGT-30).
/// </summary>
public sealed class AutoUpdate(Updater updater, string folder, string current, Func<DateTimeOffset> lastRequest, Action restart, TextWriter output)
{
    private int _busy;

    public TimeProvider Time { get; init; } = TimeProvider.System;

    public Func<TimeSpan, CancellationToken, Task> Delay { get; init; } = Task.Delay;

    /// <summary>AGT-28: posts a <c>failure</c> of the version the server offered (null: none).</summary>
    public Func<UpdateReportJson, Task>? Report { get; init; }

    /// <summary>CON-67: false while the console on this PC is in use or its Automatic update is off.</summary>
    public Func<Task<bool>> MayRestart { get; init; } = () => Task.FromResult(true);

    /// <summary>True once the update waits in <c>pending</c>: the agent ends with <see cref="Launcher.UpdateExitCode"/>.</summary>
    public bool Ready { get; private set; }

    public async Task OnUpdateAsync(AgentUpdate update, CancellationToken cancellationToken)
    {
        if (Interlocked.Exchange(ref _busy, 1) == 1) return;
        try
        {
            if (await updater.DownloadAsync(current, cancellationToken) is not { } version)
            {
                if (updater.Failed && Report is { } report) await report(UpdateReports.Json("failure", current, update.Version, UpdateReports.ChannelOf(folder)));
                return;
            }
            var idle = TimeSpan.FromSeconds(update.IdleSeconds);
            TimeSpan wait;
            while (true)
            {
                if ((wait = idle - (Time.GetUtcNow() - lastRequest())) > TimeSpan.Zero) await Delay(wait, cancellationToken);
                else if (!await MayRestart()) await Delay(TimeSpan.FromSeconds(30), cancellationToken);
                else break;
            }
            Launcher.WritePending(folder, version, TimeSpan.FromSeconds(update.HealthSeconds));
            output.WriteLine($"Installing version {version} now: the agent starts again.");
            Ready = true;
            restart();
        }
        catch (Exception exception) when (exception is HttpRequestException or IOException or UnauthorizedAccessException
            or OperationCanceledException)
        {
            if (!cancellationToken.IsCancellationRequested) output.WriteLine($"The update could not be downloaded ({exception.Message}).");
        }
        finally
        {
            if (!Ready) Interlocked.Exchange(ref _busy, 0);
        }
    }
}
