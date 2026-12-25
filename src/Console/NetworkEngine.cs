using System.Diagnostics;
using System.Formats.Tar;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-339, CON-433: one official GitHub release: its file name for this computer, its checksum, its one program.</summary>
public static class NetworkRelease
{
    /// <summary>The end of sing-box's file name.</summary>
    public static string SingBoxAsset(string os, string cpu)
    {
        if (os is not ("darwin" or "linux" or "windows")) throw new PlatformNotSupportedException();
        var arch = cpu switch
        {
            "x64" => "amd64", "arm64" => "arm64", "arm" when os == "linux" => "armv7",
            "x86" when os == "windows" => "386", _ => throw new PlatformNotSupportedException()
        };
        return os + "-" + arch + (os == "windows" ? ".zip" : ".tar.gz");
    }

    /// <summary>Xray's file name: a zip on every OS.</summary>
    public static string XrayAsset(string os, string cpu) => "Xray-" + (os, cpu) switch
    {
        ("linux", "x64") => "linux-64", ("linux", "arm64") => "linux-arm64-v8a", ("linux", "arm") => "linux-arm32-v7a",
        ("darwin", "x64") => "macos-64", ("darwin", "arm64") => "macos-arm64-v8a",
        ("windows", "x64") => "windows-64", ("windows", "arm64") => "windows-arm64-v8a", ("windows", "x86") => "windows-32",
        _ => throw new PlatformNotSupportedException()
    } + ".zip";

    public static void Verify(ReadOnlySpan<byte> archive, string digest)
    {
        if (!string.Equals("sha256:" + Convert.ToHexStringLower(SHA256.HashData(archive)), digest, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException();
    }

    /// <summary>CON-426: one network wait. It ends with a named reason when nothing came for `stall`, or when the whole
    /// install ran out of its time (`stop`).</summary>
    public static T Wait<T>(Func<CancellationToken, Task<T>> work, TimeSpan stall, CancellationToken stop)
    {
        using var idle = CancellationTokenSource.CreateLinkedTokenSource(stop);
        idle.CancelAfter(stall);
        try { return work(idle.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException)
        {
            throw stop.IsCancellationRequested ? new NetworkException("timeout", "the whole time is up (network_install_timeout)")
                : new NetworkException("stalled", $"no data from GitHub for {stall.TotalSeconds:0} s (network_stall_timeout)");
        }
    }

    /// <summary>Reads at most `limit` bytes; `got` hears the total after each part.</summary>
    public static byte[] Read(Stream stream, long limit, TimeSpan stall, CancellationToken stop, Action<long>? got = null)
    {
        using var output = new MemoryStream();
        var buffer = new byte[81920];
        int n;
        while ((n = Wait(t => stream.ReadAsync(buffer.AsMemory(), t).AsTask(), stall, stop)) > 0)
        {
            if (output.Length + n > limit) throw new InvalidDataException();
            output.Write(buffer, 0, n);
            got?.Invoke(output.Length);
        }
        return output.ToArray();
    }

    /// <summary>The bytes of `entryName` alone. No archive path becomes a local path; a link in its place is refused.</summary>
    public static byte[] Extract(byte[] archive, bool zipped, string entryName, long limit, CancellationToken stop)
    {
        // an archive in memory never stalls: only the whole time counts
        byte[] All(Stream stream) => Read(stream, limit, Timeout.InfiniteTimeSpan, stop);
        using var src = new MemoryStream(archive);
        if (zipped)
        {
            using var zip = new ZipArchive(src, ZipArchiveMode.Read);
            if (zip.Entries.Where(e => e.FullName == entryName).ToArray() is not [var entry]) throw new InvalidDataException();
            if (entry.Length > limit || ((entry.ExternalAttributes >> 16) & 0xf000) == 0xa000) throw new InvalidDataException();
            using var data = entry.Open();
            return All(data);
        }
        using var gz = new GZipStream(src, CompressionMode.Decompress);
        using var unpacked = new MemoryStream(All(gz));
        using var tar = new TarReader(unpacked);
        while (tar.GetNextEntry() is { } item)
        {
            if (item.Name != entryName) continue;
            if (item.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile) || item.DataStream == null)
                throw new InvalidDataException();
            return All(item.DataStream);
        }
        throw new InvalidDataException();
    }
}

/// <summary>CON-431, CON-433: a program that carries connections. sing-box and Xray differ only in the values here:
/// each is a local proxy on 127.0.0.1 with its config on stdin, and the console installs, runs and ends both the same way.
/// Only Install reaches the release network (CON-339).</summary>
public sealed class NetworkEngine
{
    public static readonly NetworkEngine SingBox = new()
    {
        Id = "sing-box", Repository = "SagerNet/sing-box",
        Asset = (os, cpu, version) => $"sing-box-{version}-{NetworkRelease.SingBoxAsset(os, cpu)}",
        Entry = (asset, file) => asset[..^(asset.EndsWith(".zip") ? 4 : 7)] + "/" + file,
        VersionOf = line => line.Split(' ') is ["sing-box", "version", var v, ..] ? v : "",
        CheckArgs = ["check", "-c", "stdin"], RunArgs = ["run", "-c", "stdin"], Config = TunnelProfile.Config
    };
    public static readonly NetworkEngine Xray = new()
    {
        Id = "xray", Repository = "XTLS/Xray-core",
        Asset = (os, cpu, _) => NetworkRelease.XrayAsset(os, cpu),
        Entry = (_, file) => file,
        VersionOf = line => line.Split(' ') is ["Xray", var v, ..] ? v : "",
        CheckArgs = ["run", "-test", "-c", "stdin:"], RunArgs = ["run", "-c", "stdin:"], Config = XrayProfile.Config,
        Oldest = new Version(26, 10, 21)   // the oldest stable release that reads every field of XrayProfile.Config
    };
    public static readonly NetworkEngine[] All = [SingBox, Xray];

    /// <summary>Its name in the log, the status and its file.</summary>
    public required string Id { get; init; }
    public required string Repository { get; init; }
    public required Func<string, string, string, string> Asset { get; init; }
    public required Func<string, string, string> Entry { get; init; }
    public required Func<string, string> VersionOf { get; init; }
    public required string[] CheckArgs { get; init; }
    public required string[] RunArgs { get; init; }
    public required Func<JsonObject, int, IReadOnlyList<string>?, JsonObject> Config { get; init; }

    /// <summary>CON-436: an older version needs an update first.</summary>
    public Version Oldest { get; init; } = new(0, 0);

    NetworkEngine() { }

    /// <summary>CON-431: XHTTP runs on Xray, every other V2Ray or SSH connection on sing-box; the system proxy needs none.</summary>
    public static NetworkEngine? Of(JsonObject profile) => profile.Str("type") == "system" ? null
        : profile.O("outbound").O("transport").Str("type") == "xhttp" ? Xray : SingBox;

    public static NetworkEngine Find(string id) => All.FirstOrDefault(e => e.Id == id) ?? throw new InvalidDataException();

    string FileName => OperatingSystem.IsWindows() ? Id + ".exe" : Id;
    static string Folder => Path.Combine(Paths.Home, "network");
    string Local => Path.Combine(Folder, FileName);
    public string? Binary => File.Exists(Local) ? Local : Proc.Which(FileName);
    /// <summary>CON-434: the console's own copy is there; only that one can be removed.</summary>
    public bool Own => File.Exists(Local);

    static byte[] Get(HttpClient http, Uri url, long limit, TimeSpan stall, CancellationToken stop, Action<int>? percent = null)
    {
        try
        {
            for (var hop = 0; hop < 5; hop++)
            {
                if (url.Scheme != "https" || !url.IsDefaultPort || url.UserInfo.Length > 0 ||
                    url.Host is not ("api.github.com" or "github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                    throw new InvalidDataException();
                var address = url;
                using var response = NetworkRelease.Wait(t => http.GetAsync(address, HttpCompletionOption.ResponseHeadersRead, t), stall, stop);
                if ((int)response.StatusCode is 301 or 302 or 303 or 307 or 308 && response.Headers.Location is { } target)
                {
                    url = new Uri(url, target);
                    continue;
                }
                response.EnsureSuccessStatusCode();
                var size = response.Content.Headers.ContentLength ?? 0;
                if (size > limit) throw new InvalidDataException();
                using var body = response.Content.ReadAsStream(stop);
                return NetworkRelease.Read(body, limit, stall, stop, got => { if (size > 0) percent?.Invoke((int)(got * 100 / size)); });
            }
        }
        catch (Exception e) when (e is HttpRequestException or IOException)
        {
            throw new NetworkException("github", e is HttpRequestException { StatusCode: { } code } ? "HTTP " + (int)code
                : e is HttpRequestException h ? h.HttpRequestError.ToString() : e.GetType().Name);
        }
        throw new InvalidDataException();
    }

    // Validate the staged executable before the atomic rename. Stop an active copy only at commit (Windows).
    internal void Install(Cfg cfg, Action<string> commit)
    {
        var os = OperatingSystem.IsLinux() ? "linux" : OperatingSystem.IsMacOS() ? "darwin" :
            OperatingSystem.IsWindows() ? "windows" : throw new PlatformNotSupportedException();
        var cpu = RuntimeInformation.OSArchitecture.ToString().ToLowerInvariant();
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("network_install_timeout", 120), 10, 900)));
        var stall = TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("network_stall_timeout", 30), 5, 300));
        using var http = Net.Direct(Timeout.InfiniteTimeSpan);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("Dalan-Console");
        var limit = Math.Clamp(cfg.Raw.Long("network_download_mb", 128), 1, 512) * 1024 * 1024;
        var release = J.Obj(Encoding.UTF8.GetString(Get(http, new Uri($"https://api.github.com/repos/{Repository}/releases/latest"), limit, stall, stop.Token)));
        var tag = release.Str("tag_name");
        if (!tag.StartsWith('v') || !Version.TryParse(tag[1..], out var version) || tag != "v" + version ||
            release.Bool("draft") || release.Bool("prerelease")) throw new InvalidDataException();
        var name = Asset(os, cpu, version.ToString());
        NetworkSteps.Say(Id, $"latest release {tag}, {name}");
        var asset = release.A("assets").Single(a => a.Str("name") == name);
        var archive = Get(http, new Uri($"https://github.com/{Repository}/releases/download/{tag}/{name}"), limit, stall, stop.Token, NetworkSteps.Percent);
        NetworkSteps.Say(Id, $"downloaded {archive.Length / 1024} KB from github.com");
        NetworkRelease.Verify(archive, asset.Str("digest"));
        NetworkSteps.Say(Id, "checksum matches the release");
        NetworkSteps.Run("install");
        var bytes = NetworkRelease.Extract(archive, name.EndsWith(".zip"), Entry(name, FileName), limit, stop.Token);
        var path = Path.Combine(Paths.Dir(Folder), Guid.NewGuid().ToString("N") + "-" + FileName);
        try
        {
            Paths.WriteAtomic(path, bytes);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserExecute);
            if (Installed(path) != version.ToString()) throw new InvalidDataException();
            NetworkSteps.Say(Id, $"version {version} runs on this computer");
            commit(path);
            NetworkSteps.Say(Id, "installed in the console's network folder");
        }
        finally { File.Delete(path); }
    }

    public void Replace(string staged) => File.Move(staged, Local, true);

    public void Remove() => File.Delete(Local);

    static Process Start(string file, params string[] args)
    {
        var psi = Proc.Info([file, .. args]);
        Accounts.NoClaudeEnv(psi.Environment);
        // CON-431: Xray reads other config files and options from XRAY_* and xray.*; a proxy variable could send the
        // program's own connection somewhere else
        foreach (var key in psi.Environment.Keys.Where(k => k.StartsWith("XRAY_", StringComparison.OrdinalIgnoreCase) ||
                     k.StartsWith("xray.", StringComparison.OrdinalIgnoreCase) || k.EndsWith("_PROXY", StringComparison.OrdinalIgnoreCase)).ToArray())
            psi.Environment.Remove(key);
        psi.RedirectStandardOutput = psi.RedirectStandardError = psi.RedirectStandardInput = true;
        psi.StandardInputEncoding = new UTF8Encoding(false);
        return Process.Start(psi)!;
    }

    public static void Stop(Process? p)
    {
        if (p == null) return;
        try { if (!p.HasExited) { p.Kill(true); p.WaitForExit(3000); } }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        finally { p.Dispose(); }
    }

    public string Installed(string? path = null)
    {
        if ((path ?? Binary) is not { } file) return "";
        Process? p = null;
        try
        {
            p = Start(file, "version");
            _ = p.StandardError.BaseStream.CopyToAsync(Stream.Null); // drain without logging
            p.StandardInput.Close();
            var text = p.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(4)).GetAwaiter().GetResult();
            if (p.WaitForExit(4000) && p.ExitCode == 0 && Version.TryParse(VersionOf(text.Split('\n')[0].TrimEnd()), out var parsed)) return parsed.ToString();
        }
        catch (Exception) { /* unavailable or incompatible */ }
        finally { Stop(p); }
        return "";
    }

    /// <summary>Ends when the program accepts this config, else throws <see cref="EngineRefused"/>.</summary>
    public void Check(JsonObject config)
    {
        var p = Start(Binary ?? throw new InvalidDataException(), CheckArgs);
        try
        {
            // CON-358: its own words, kept only to name the reason (cleaned, CON-365). sing-box writes them to stderr, Xray to stdout.
            var words = Task.WhenAll(p.StandardOutput.ReadToEndAsync(), p.StandardError.ReadToEndAsync());
            Give(p, config);
            if (p.WaitForExit(5000) && p.ExitCode == 0) return;
            var text = words.Wait(1000) ? string.Join('\n', words.Result) : "";
            throw new EngineRefused(text.Length > 4096 ? text[^4096..] : text);
        }
        finally { Stop(p); }
    }

    /// <summary>Starts it. Each line it writes (its warnings and errors, CON-363) goes to `output`, which cleans it before
    /// it is kept anywhere; `reading` ends with the last one.</summary>
    public Process Run(JsonObject config, Action<string> output, out Task reading)
    {
        var p = Start(Binary ?? throw new InvalidDataException(), RunArgs);
        try
        {
            reading = Task.WhenAll(Lines(p.StandardOutput, output), Lines(p.StandardError, output));
            Give(p, config);
            return p;
        }
        catch { Stop(p); throw; }
    }

    static void Give(Process p, JsonObject config)
    {
        p.StandardInput.WriteAsync(J.Dump(config)).WaitAsync(TimeSpan.FromSeconds(5)).GetAwaiter().GetResult();
        p.StandardInput.Close();
    }

    static async Task Lines(StreamReader reader, Action<string> output)
    {
        try
        {
            while (await reader.ReadLineAsync() is { } line)
                if (line.Length > 0) output(line.Length > 2000 ? line[..2000] : line);
        }
        catch (Exception) { /* the process ended */ }
    }

    /// <summary>CON-370: ends a process and waits up to `wait` ms until it has ended; false while it still runs.</summary>
    public static bool End(Process p, int wait)
    {
        try
        {
            if (!p.HasExited) p.Kill(true);
            if (!p.WaitForExit(wait)) return false;
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        p.Dispose();
        return true;
    }

    /// <summary>CON-364: ends a process without waiting for it (the console's own exit must never hang on it).</summary>
    public static void Kill(Process? p)
    {
        try { if (p is { HasExited: false }) p.Kill(true); }
        catch (Exception) { }
    }
}

/// <summary>A failed check. Its text is the program's own; read it only to name the reason, never log it.</summary>
public sealed class EngineRefused(string text) : IOException
{
    public string Text { get; } = text;
}
