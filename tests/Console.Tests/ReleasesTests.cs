using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-473: the console's own update against a fake GitHub, with keys made here for each test.</summary>
public sealed class ReleasesTests : IDisposable
{
    private const string Asset = "console-linux-x64";
    private readonly string _folder = Directory.CreateTempSubdirectory("console-releases-").FullName;
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly ECDsa _spare = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly FakeGitHub _gitHub = new();
    private readonly List<UpdateStep> _steps = [];
    private readonly byte[] _program = [.. Enumerable.Range(0, 200_000).Select(i => (byte)i)];

    public void Dispose()
    {
        _key.Dispose();
        _spare.Dispose();
        _gitHub.Dispose();
        Directory.Delete(_folder, recursive: true);
    }

    [Fact]
    public void CON473_the_program_and_the_readme_have_the_same_two_keys()
    {
        var folder = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(folder, "README.md"))) folder = Path.GetDirectoryName(folder.TrimEnd(Path.DirectorySeparatorChar))!;
        var readme = File.ReadAllText(Path.Combine(folder, "README.md")).ReplaceLineEndings("\n");

        Assert.Equal(2, Releases.Keys.Distinct().Count());
        Assert.All(Releases.Keys, pem =>
        {
            using var key = ECDsa.Create();
            key.ImportFromPem(pem);
            Assert.Equal(256, key.KeySize);
            Assert.Contains(pem.ReplaceLineEndings("\n"), readme, StringComparison.Ordinal);
        });
    }

    [Fact]
    public async Task CON473_a_newer_signed_release_waits_for_the_launcher()
    {
        Publish("1.3.0");

        var end = await Check("1.2.9");

        Assert.Equal(new UpdateStep("ready", "1.2.9", "1.3.0"), end);
        Assert.Equal("1.3.0", Launcher.Read(_folder, "pending"));
        Assert.Equal(_program, await File.ReadAllBytesAsync(Path.Combine(_folder, "1.3.0", "console"), TestContext.Current.CancellationToken));
        Assert.Equal(["latest/download/manifest.json", "latest/download/manifest.sig", $"download/v1.3.0/{Asset}"], _gitHub.Asked);
        Assert.Equal(["checking", "downloading", "verifying"], _steps.Select(s => s.State).Distinct());
        Assert.Equal(100, _steps.Max(s => s.Percent));
        if (!OperatingSystem.IsWindows())
            Assert.True(File.GetUnixFileMode(Path.Combine(_folder, "1.3.0", "console")).HasFlag(UnixFileMode.UserExecute));
    }

    [Theory]
    [InlineData("1.3.0")]
    [InlineData("1.4.0")]
    [InlineData("1.3.0+abc")]
    public async Task CON473_the_same_or_an_older_release_is_nothing_new(string running)
    {
        Publish("1.3.0");

        Assert.Equal("current", (await Check(running)).State);
        Nothing();
    }

    [Fact]
    public async Task CON473_the_spare_key_signs_too()
    {
        Publish("1.3.0", _spare);

        Assert.Equal("ready", (await Check("1.0.0")).State);
    }

    [Fact]
    public async Task CON473_a_release_of_another_key_is_refused()
    {
        using var other = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        Publish("1.3.0", other);
        await Refused("The release's signature is wrong: nothing was installed.");

        Publish("1.3.0");
        _gitHub.Files["latest/download/manifest.sig"] = "no signature"u8.ToArray();
        await Refused("The release's signature is wrong: nothing was installed.");

        Publish("1.3.0");
        _gitHub.Files["latest/download/manifest.json"][^3] ^= 1;
        await Refused("The release's signature is wrong: nothing was installed.");
    }

    [Fact]
    public async Task CON473_a_file_that_is_not_the_signed_one_is_deleted()
    {
        Publish("1.3.0");
        _gitHub.Files[$"download/v1.3.0/{Asset}"][5] ^= 1;

        await Refused("The downloaded file is not the signed one: it was deleted.");
    }

    [Theory]
    [InlineData("../../evil")]
    [InlineData("1.3")]
    [InlineData("v1.3.0")]
    [InlineData("1.3.0\n")]
    [InlineData("")]
    public async Task CON473_a_version_that_is_no_number_is_refused(string version)
    {
        Publish(version);

        await Refused("This release or this console has no version number.");
    }

    [Fact]
    public async Task CON473_another_contract_is_refused()
    {
        Publish("1.3.0", contract: 2);

        await Refused("Version 1.3.0 speaks another contract with dalan; update dalan first.");
    }

    [Fact]
    public async Task CON473_a_version_that_did_not_start_here_is_not_tried_again()
    {
        Launcher.Write(_folder, "blocked", "1.3.0");
        Publish("1.3.0");
        Assert.Equal("Version 1.3.0 did not start here. A newer one is needed.", (await Check("1.0.0")).Error);
        Assert.Equal("", Launcher.Read(_folder, "pending"));

        Publish("1.3.1");
        Assert.Equal("ready", (await Check("1.0.0")).State);
    }

    [Fact]
    public async Task CON473_a_release_without_this_systems_file_is_refused()
    {
        Publish("1.3.0", asset: "console-plan9-mips");

        await Refused($"Release 1.3.0 has no {Asset}.");
    }

    [Fact]
    public async Task CON473_no_answer_and_no_file_leave_nothing()
    {
        Assert.Equal("failed", (await Check("1.0.0")).State);
        Nothing();

        Publish("1.3.0");
        _gitHub.Files.Remove($"download/v1.3.0/{Asset}");
        Assert.Equal("failed", (await Check("1.0.0")).State);
        Nothing();
    }

    private async Task Refused(string why)
    {
        var end = await Check("1.0.0");
        Assert.Equal(("failed", why), (end.State, end.Error));
        Nothing();
    }

    private void Nothing() => Assert.Empty(Directory.EnumerateFileSystemEntries(_folder));

    private async Task<UpdateStep> Check(string running)
    {
        using var web = new HttpClient(_gitHub, disposeHandler: false) { BaseAddress = new Uri(Releases.Address) };
        return await new Releases(web, _folder, "console", running, [_key.ExportSubjectPublicKeyInfoPem(), _spare.ExportSubjectPublicKeyInfoPem()]) { Asset = Asset }
            .RunAsync(_steps.Add, TestContext.Current.CancellationToken);
    }

    private void Publish(string version, ECDsa? key = null, int contract = 1, string asset = Asset)
    {
        var manifest = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["version"] = version,
            ["contract"] = contract,
            ["files"] = new Dictionary<string, string> { [asset] = Convert.ToHexStringLower(SHA256.HashData(_program)) },
        });
        _gitHub.Files["latest/download/manifest.json"] = manifest;
        _gitHub.Files["latest/download/manifest.sig"] = (key ?? _key).SignData(manifest, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        _gitHub.Files[$"download/v{version.Trim()}/{Asset}"] = [.. _program];
    }

    /// <summary>The releases of the repository: a file by its path, else 404.</summary>
    private sealed class FakeGitHub : HttpMessageHandler
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public List<string> Asked { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var address = request.RequestUri!.ToString();
            Assert.StartsWith("https://github.com/bezzad/console/releases/", address, StringComparison.Ordinal);
            var path = address[Releases.Address.Length..];
            Asked.Add(path);
            return Task.FromResult(Files.TryGetValue(path, out var file)
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(file) }
                : new HttpResponseMessage(HttpStatusCode.NotFound));
        }
    }
}
