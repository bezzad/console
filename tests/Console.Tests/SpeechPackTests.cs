using System.Net;
using System.Security.Cryptography;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-546: the speech files against a fake GitHub: only the fixed address, only the fixed bytes.</summary>
public sealed class SpeechPackTests : IDisposable
{
    private const string Address = "https://files.example/fixed-commit/";
    private readonly string _folder = Path.Combine(Directory.CreateTempSubdirectory("console-speech-").FullName, "speech");
    private readonly FakeGitHub _gitHub = new();
    private readonly byte[] _program = [.. Enumerable.Range(0, 3000).Select(i => (byte)i)];
    private readonly byte[] _model = [.. Enumerable.Range(0, 200_000).Select(i => (byte)(i * 7))];

    public void Dispose()
    {
        _gitHub.Dispose();
        Directory.Delete(Path.GetDirectoryName(_folder)!, recursive: true);
    }

    [Fact]
    [Trait("Rule", "CON-546")]
    public void CON546_the_right_files_come_once_from_the_fixed_address()
    {
        var pack = Pack();
        List<int> percent = [];
        Assert.False(pack.Ready);

        Download(pack, percent.Add);

        Assert.True(pack.Ready);
        Assert.Equal(_program, pack.Read("plain"));
        Assert.Equal(_model, pack.Read("model"));
        Assert.Equal([Address + "web/a.wasm", Address + "models/fa.gz"], _gitHub.Asked);
        Assert.Equal(100, percent[^1]);
        Assert.Equal(percent.Order(), percent);

        Download(Pack());
        Assert.Equal(2, _gitHub.Asked.Count);  // nothing again
    }

    [Theory]
    [Trait("Rule", "CON-546")]
    [InlineData("changed")]
    [InlineData("longer")]
    [InlineData("shorter")]
    public void CON546_a_file_with_other_bytes_is_refused_and_leaves_nothing(string how)
    {
        var pack = Pack();
        _gitHub.Files["models/fa.gz"] = how switch
        {
            "longer" => [.. _model, 1],
            "shorter" => _model[..^1],
            _ => [.. _model[..^1], (byte)(_model[^1] ^ 1)],
        };

        Assert.Throws<InvalidDataException>(() => Download(pack));

        Assert.False(pack.Ready);
        Assert.Null(pack.Read("model"));
        Assert.Equal([Hash(_program)], Directory.GetFiles(_folder).Select(Path.GetFileName));  // the good one stays for the next try
    }

    [Fact]
    [Trait("Rule", "CON-546")]
    public void CON546_a_redirect_or_an_error_is_not_followed()
    {
        var pack = Pack();
        _gitHub.Status = HttpStatusCode.Redirect;
        Assert.Equal("HTTP 302", Assert.Throws<NetworkException>(() => Download(pack)).Code);
        _gitHub.Status = HttpStatusCode.NotFound;
        Assert.Equal("HTTP 404", Assert.Throws<NetworkException>(() => Download(pack)).Code);
        Assert.False(pack.Ready);
    }

    [Fact]
    [Trait("Rule", "CON-546")]
    public void CON546_a_file_changed_on_the_disk_is_deleted_and_comes_again()
    {
        var pack = Pack();
        Download(pack);
        var file = Path.Combine(_folder, Hash(_model));
        var bytes = File.ReadAllBytes(file);
        bytes[9] ^= 1;
        File.WriteAllBytes(file, bytes);

        Assert.Null(pack.Read("model"));
        Assert.False(File.Exists(file));

        Download(pack);
        Assert.Equal(_model, pack.Read("model"));
    }

    [Theory]
    [Trait("Rule", "CON-546")]
    [InlineData("")]
    [InlineData("models/fa.gz")]
    [InlineData("../secret")]
    [InlineData("MODEL")]
    public void CON546_only_the_words_of_the_pack_name_a_file(string id)
    {
        var pack = Pack();
        Download(pack);
        File.WriteAllText(Path.Combine(_folder, "..", "secret"), "x");
        Assert.Equal(_model, pack.Read("model"));
        Assert.Null(pack.Read(id));
    }

    [Fact]
    [Trait("Rule", "CON-546")]
    public void CON546_a_new_model_takes_the_place_of_the_old_one()
    {
        Download(Pack());
        var next = new SpeechPack(_folder, new Uri(Address), [File_("plain", "web/a.wasm", _program)]);

        Download(next);

        Assert.True(next.Ready);
        Assert.Equal([Hash(_program)], Directory.GetFiles(_folder).Select(Path.GetFileName));
    }

    private SpeechPack Pack()
    {
        _gitHub.Files["web/a.wasm"] = _program;
        _gitHub.Files["models/fa.gz"] = _model;
        return new(_folder, new Uri(Address), [File_("plain", "web/a.wasm", _program), File_("model", "models/fa.gz", _model)]);
    }

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private static SpeechFile File_(string id, string path, byte[] bytes) => new(id, path, bytes.Length, Hash(bytes));

    private void Download(SpeechPack pack, Action<int>? percent = null)
    {
        using var web = new HttpClient(_gitHub, disposeHandler: false);
        pack.Download(web, TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken, percent ?? (_ => { }));
    }

    private sealed class FakeGitHub : HttpMessageHandler
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public List<string> Asked { get; } = [];

        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var address = request.RequestUri!.ToString();
            Assert.StartsWith(Address, address, StringComparison.Ordinal);
            Asked.Add(address);
            return Task.FromResult(new HttpResponseMessage(Status) { Content = new ByteArrayContent(Files[address[Address.Length..]]) });
        }
    }
}
