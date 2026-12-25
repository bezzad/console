using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>
/// CON-473: the console's own update, from the releases of its repository on GitHub: a manifest signed with a key of its own,
/// then the file with the manifest's SHA-256. Nothing unchecked stays.
/// </summary>
public sealed partial class Releases(HttpClient web, string folder, string fileName, string running, IReadOnlyList<string> keys)
{
    public const string Address = "https://github.com/bezzad/console/releases/";

    const int MaxManifest = 1024 * 1024;

    /// <summary>The public keys (PEM, ECDSA P-256): the one in use, then a spare whose private key is only offline. The README
    /// has both too.</summary>
    public static readonly IReadOnlyList<string> Keys =
    [
        """
        -----BEGIN PUBLIC KEY-----
        MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEuNtHdeBHUM6DORZpW1b+EqKLQdto
        u3ZiJu1IFaTjQbkXYF682PXVbFX4MI+EHVoHKKwKvAzUoG3Rte7W+g522A==
        -----END PUBLIC KEY-----
        """,
        """
        -----BEGIN PUBLIC KEY-----
        MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEfax3WU7/gKJhInxOaXvSXLjNiKWa
        iUkjmMpPUSWxmGUZZ47w1D+C/rfLEVNOZYf1T1U5T/bLdby7PpTewbLHww==
        -----END PUBLIC KEY-----
        """,
    ];

    /// <summary>The name of this system's file in a release.</summary>
    public string Asset { get; init; } =
        $"console-{(OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacOS() ? "macos" : "linux")}-"
        + (RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "arm64" : "x64") + (OperatingSystem.IsWindows() ? ".exe" : "");

    /// <summary>The work behind ⚙︎ Check for update (CON-53). A checked version ends the console a moment later, so the page
    /// sees "ready" first, and after <see cref="Updates.BeforeExit"/> (CON-67); the launcher switches.</summary>
    internal static Func<Action<UpdateStep>, Task<UpdateStep>> Work() => async report =>
    {
        using var web = new HttpClient { BaseAddress = new Uri(Address), Timeout = TimeSpan.FromMinutes(10), MaxResponseContentBufferSize = MaxManifest };
        var file = Environment.ProcessPath!;  // console-versions/x.y.z/console
        var folder = Path.GetDirectoryName(Path.GetDirectoryName(file))!;
        var end = await new Releases(web, folder, Path.GetFileName(file), Api.Version, Keys).RunAsync(report, CancellationToken.None);
        if (end.State == "ready")
            _ = Task.Run(async () =>
            {
                await Task.Delay(1500);
                await Updates.BeforeExit();
                Environment.Exit(Launcher.UpdateExitCode);
            });
        return end;
    };

    /// <summary>One check: "ready" when a newer version is in the versions folder and named in <c>pending</c>, "current" when
    /// there is none, else "failed" with why.</summary>
    public async Task<UpdateStep> RunAsync(Action<UpdateStep> report, CancellationToken cancel)
    {
        try
        {
            report(new("checking", running));
            var manifest = await web.GetByteArrayAsync("latest/download/manifest.json", cancel);
            var signature = await web.GetByteArrayAsync("latest/download/manifest.sig", cancel);
            if (!keys.Any(key => Signed(manifest, signature, key))) return Failed("The release's signature is wrong: nothing was installed.");
            var release = J.Obj(Encoding.UTF8.GetString(manifest));
            var version = release.Str("version");
            if (!Number().IsMatch(version) || !System.Version.TryParse(running.Split('+')[0], out var own)) return Failed("This release or this console has no version number.");
            if (System.Version.Parse(version) <= own) return new("current", running, running);
            if (release.Long("contract") != Tunnel.Contract) return Failed($"Version {version} speaks another contract with dalan; update dalan first.");
            if (Launcher.Read(folder, "blocked") == version) return Failed($"Version {version} did not start here. A newer one is needed.");
            var hash = release.O("files").Str(Asset);
            if (hash.Length == 0) return Failed($"Release {version} has no {Asset}.");

            var file = Path.Combine(folder, version, fileName);
            if (!await DownloadAsync(version, hash, file, report, cancel)) return Failed("The downloaded file is not the signed one: it was deleted.");
            Launcher.Write(folder, "pending", version);
            return new("ready", running, version);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or UnauthorizedAccessException or OperationCanceledException)
        {
            return Failed(e.Message);
        }
    }

    UpdateStep Failed(string why) => new("failed", running, Error: why);

    [GeneratedRegex(@"\A\d{1,9}\.\d{1,9}\.\d{1,9}\z")]
    private static partial Regex Number();

    static bool Signed(byte[] manifest, byte[] signature, string pem)
    {
        using var key = ECDsa.Create();
        key.ImportFromPem(pem);
        try { return key.KeySize == 256 && key.VerifyData(manifest, signature, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence); }
        catch (CryptographicException) { return false; }  // not a DER signature at all
    }

    /// <summary>The file of that very release, so one that comes out in between cannot mix; false when it is not the signed one.</summary>
    async Task<bool> DownloadAsync(string version, string hash, string file, Action<UpdateStep> report, CancellationToken cancel)
    {
        report(new("downloading", running, version, 0));
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var part = file + ".download";
        try
        {
            using var response = await web.GetAsync($"download/v{version}/{Asset}", HttpCompletionOption.ResponseHeadersRead, cancel);
            response.EnsureSuccessStatusCode();
            using var sum = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            await using (var to = File.Create(part))
            await using (var from = await response.Content.ReadAsStreamAsync(cancel))
            {
                var total = response.Content.Headers.ContentLength ?? 0;
                var buffer = new byte[81920];
                long done = 0;
                var shown = 0;
                int read;
                while ((read = await from.ReadAsync(buffer, cancel)) > 0)
                {
                    await to.WriteAsync(buffer.AsMemory(0, read), cancel);
                    sum.AppendData(buffer, 0, read);
                    done += read;
                    var percent = total > 0 ? (int)(done * 100 / total) : -1;
                    if (percent != shown) report(new("downloading", running, version, shown = percent));
                }
            }
            report(new("verifying", running, version));
            if (Convert.ToHexStringLower(sum.GetHashAndReset()) != hash) return false;
            Launcher.MakeProgram(part);
            File.Move(part, file, overwrite: true);
            return true;
        }
        finally
        {
            File.Delete(part);
            if (!File.Exists(file)) Directory.Delete(Path.GetDirectoryName(file)!, recursive: true);
        }
    }
}
