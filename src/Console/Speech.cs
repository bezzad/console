using System.Net;
using System.Security.Cryptography;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>One file of a <see cref="SpeechPack"/>: the word the page asks for it with, where it is, and what it must be.</summary>
public sealed record SpeechFile(string Id, string Path, int Size, string Sha256);

/// <summary>CON-546: the files of speech to text on the page's device. Their addresses are fixed; a file is used only when its
/// SHA-256 is the one written here. It is kept under that name, so another model never meets an old file.</summary>
public sealed class SpeechPack(string folder, Uri address, IReadOnlyList<SpeechFile> files)
{
    public IReadOnlyList<SpeechFile> Files => files;

    string Local(SpeechFile file) => Path.Combine(folder, file.Sha256);

    bool Here(SpeechFile file) => new FileInfo(Local(file)) is { Exists: true } info && info.Length == file.Size;

    /// <summary>Every file is there; <see cref="Read"/> checks its bytes.</summary>
    public bool Ready => files.All(Here);

    /// <summary>The checked bytes of the file with this word, or null. One that is not the right file is deleted.</summary>
    public byte[]? Read(string id)
    {
        if (files.FirstOrDefault(f => f.Id == id) is not { } file || !File.Exists(Local(file))) return null;
        var bytes = Here(file) ? File.ReadAllBytes(Local(file)) : Array.Empty<byte>();
        if (Right(file, bytes)) return bytes;
        File.Delete(Local(file));
        return null;
    }

    static bool Right(SpeechFile file, byte[] bytes) =>
        bytes.Length == file.Size && Convert.ToHexStringLower(SHA256.HashData(bytes)) == file.Sha256;

    /// <summary>Brings what is missing; `percent` hears how far it is. A file gets its name only after the check
    /// (<see cref="InvalidDataException"/>). Files of a pack before this one go at the end.</summary>
    public void Download(HttpClient web, TimeSpan stall, Action<int> percent, CancellationToken stop)
    {
        long total = files.Sum(f => (long)f.Size), before = 0;
        foreach (var file in files)
        {
            if (Read(file.Id) == null)
            {
                var bytes = Get(web, file, stall, got => percent((int)((before + got) * 100 / total)), stop);
                if (!Right(file, bytes)) throw new InvalidDataException();
                Paths.WriteAtomic(Local(file), bytes);
            }
            before += file.Size;
            percent((int)(before * 100 / total));
        }
        foreach (var old in Directory.GetFiles(folder))
            if (Path.GetFileName(old) is { Length: 64 } name && name.All(char.IsAsciiHexDigitLower) && files.All(f => f.Sha256 != name)) File.Delete(old);
    }

    byte[] Get(HttpClient web, SpeechFile file, TimeSpan stall, Action<long> got, CancellationToken stop)
    {
        try
        {
            using var answer = NetworkRelease.Wait(t => web.GetAsync(new Uri(address, file.Path), HttpCompletionOption.ResponseHeadersRead, t), stall, stop);
            if (answer.StatusCode != HttpStatusCode.OK) throw new NetworkException("HTTP " + (int)answer.StatusCode);  // also a redirect: it could lead anywhere
            using var body = answer.Content.ReadAsStream(stop);
            return NetworkRelease.Read(body, file.Size, stall, stop, got);
        }
        catch (Exception e) when (e is HttpRequestException or IOException) { throw new NetworkException("network"); }
    }
}

/// <summary>CON-545, CON-546: speech to text on the page's own device. The console brings the files once, on a press, and gives them
/// to the page behind the lock; it never hears the voice.</summary>
static class Speech
{
    /// <summary>TinyASR (github.com/dkaraush/tinyasr, GPL-3.0-or-later; its voice detection is Silero VAD, MIT). The files are not part of this
    /// program. Another model: change the commit, the files with their sizes and hashes, and the language here, and nothing else.</summary>
    public static readonly SpeechPack Pack = new(Path.Combine(Paths.Home, "speech"),
        new Uri("https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/"),
        [
            new("plain", "web/tinyasr.wasm", 885977, "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7"),
            new("relaxed", "web/tinyasr-relaxed.wasm", 881201, "02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d"),
            new("vad", "models/silero_vad.onnx.gz", 1936861, "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"),
            new("model", "models/fa.tzf.gz", 35815700, "aaec798b1752cac92070a21f76ade1eb5773d118990345006f92891978a81514"),
        ]);
    const string Language = "fa";

    static readonly Lock Gate = new();
    static bool busy;
    static int percent;
    static string error = "";

    /// <summary>{state: none|downloading|ready|failed, percent, error, lang, files: {word: {v, size}}}</summary>
    public static JsonObject Json()
    {
        lock (Gate)
            return new JsonObject
            {
                ["state"] = busy ? "downloading" : Pack.Ready ? "ready" : error.Length > 0 ? "failed" : "none",
                ["percent"] = percent, ["error"] = error, ["lang"] = Language,
                ["files"] = new JsonObject(Pack.Files.Select(f => KeyValuePair.Create(f.Id, (JsonNode?)new JsonObject { ["v"] = f.Sha256[..16], ["size"] = f.Size }))),
            };
    }

    /// <summary>Starts the download when it is needed and none runs.</summary>
    public static void Start(Cfg cfg, string user)
    {
        lock (Gate)
        {
            if (busy || Pack.Ready) return;
            (busy, percent, error) = (true, 0, "");
        }
        Audit.Write("speech_download", ("user", user));
        new Thread(() => Bring(cfg)) { IsBackground = true, Name = "speech" }.Start();
    }

    static void Bring(Cfg cfg)
    {
        var why = "";
        try
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(cfg.InstallTimeout));
            var stall = TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("network_stall_timeout", 30), 5, 300));
            using var handler = new SocketsHttpHandler { AllowAutoRedirect = false };
            if (ConsoleNetwork.Address is { } route) handler.Proxy = new WebProxy(route);
            using var web = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
            Pack.Download(web, stall, p => { lock (Gate) percent = p; }, stop.Token);
        }
        catch (NetworkException e) { why = e.Code; }
        catch (InvalidDataException) { why = "wrong file"; }
        catch (Exception e) { why = e.GetType().Name; }
        if (why.Length > 0) Health.Error("speech files: " + why);
        lock (Gate) (busy, error) = (false, why);
    }

    /// <summary>GET /api/speech/file?id=…: one of the pack's files by its word, never a path.</summary>
    public static void Serve(Request r)
    {
        if (Pack.Read(r.Q1("id")) is not { } bytes) { r.Error(404, "no such file"); return; }
        r.Reply(200, bytes, "application/octet-stream");
    }
}
