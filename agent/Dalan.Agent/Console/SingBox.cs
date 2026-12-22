using System.Diagnostics;
using System.Formats.Tar;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

public static class SingBoxRelease
{
    public static string Asset(string os, string cpu)
    {
        if (os is not ("darwin" or "linux" or "windows")) throw new PlatformNotSupportedException();
        var arch = cpu switch
        {
            "x64" => "amd64", "arm64" => "arm64", "arm" when os == "linux" => "armv7",
            "x86" when os == "windows" => "386", _ => throw new PlatformNotSupportedException()
        };
        return os + "-" + arch + (os == "windows" ? ".zip" : ".tar.gz");
    }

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
}

// CON-339. Only Install reaches the release network. No archive paths become local paths.
static class SingBox
{
    static string FileName => OperatingSystem.IsWindows() ? "sing-box.exe" : "sing-box";
    static string Folder => Path.Combine(Paths.Home, "network");
    static string Local => Path.Combine(Folder, FileName);
    public static string? Binary => File.Exists(Local) ? Local : Proc.Which(FileName);

    // an archive in memory never stalls: only the whole time counts
    static byte[] Read(Stream stream, long limit, CancellationToken stop) =>
        SingBoxRelease.Read(stream, limit, Timeout.InfiniteTimeSpan, stop);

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
                using var response = SingBoxRelease.Wait(t => http.GetAsync(address, HttpCompletionOption.ResponseHeadersRead, t), stall, stop);
                if ((int)response.StatusCode is 301 or 302 or 303 or 307 or 308 && response.Headers.Location is { } target)
                {
                    url = new Uri(url, target);
                    continue;
                }
                response.EnsureSuccessStatusCode();
                var size = response.Content.Headers.ContentLength ?? 0;
                if (size > limit) throw new InvalidDataException();
                using var body = response.Content.ReadAsStream(stop);
                return SingBoxRelease.Read(body, limit, stall, stop, got => { if (size > 0) percent?.Invoke((int)(got * 100 / size)); });
            }
        }
        catch (Exception e) when (e is HttpRequestException or IOException)
        {
            throw new NetworkException("github", e is HttpRequestException { StatusCode: { } code } ? "HTTP " + (int)code
                : e is HttpRequestException h ? h.HttpRequestError.ToString() : e.GetType().Name);
        }
        throw new InvalidDataException();
    }

    static byte[] Extract(byte[] archive, string root, long limit, CancellationToken stop)
    {
        using var src = new MemoryStream(archive);
        var entryName = root + "/" + FileName;
        if (OperatingSystem.IsWindows())
        {
            using var zip = new ZipArchive(src, ZipArchiveMode.Read);
            var entry = zip.Entries.Single(e => e.FullName == entryName);
            if (entry.Length > limit || ((entry.ExternalAttributes >> 16) & 0xf000) == 0xa000) throw new InvalidDataException();
            using var data = entry.Open();
            return Read(data, limit, stop);
        }
        using var gz = new GZipStream(src, CompressionMode.Decompress);
        using var unpacked = new MemoryStream(Read(gz, limit, stop));
        using var tar = new TarReader(unpacked);
        while (tar.GetNextEntry() is { } item)
        {
            if (item.Name != entryName) continue;
            if (item.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile) || item.DataStream == null)
                throw new InvalidDataException();
            return Read(item.DataStream, limit, stop);
        }
        throw new InvalidDataException();
    }

    // Validate the staged executable before the atomic rename. Stop an active copy only at commit (Windows).
    public static void Install(Cfg cfg, Action<string> commit)
    {
        var os = OperatingSystem.IsLinux() ? "linux" : OperatingSystem.IsMacOS() ? "darwin" :
            OperatingSystem.IsWindows() ? "windows" : throw new PlatformNotSupportedException();
        var suffix = SingBoxRelease.Asset(os, RuntimeInformation.OSArchitecture.ToString().ToLowerInvariant());
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("network_install_timeout", 120), 10, 900)));
        var stall = TimeSpan.FromSeconds(Math.Clamp(cfg.Raw.Long("network_stall_timeout", 30), 5, 300));
        using var http = Net.Direct(Timeout.InfiniteTimeSpan);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("Dalan-Console");
        var limit = Math.Clamp(cfg.Raw.Long("network_download_mb", 128), 1, 512) * 1024 * 1024;
        var release = J.Obj(Encoding.UTF8.GetString(Get(http, new Uri("https://api.github.com/repos/SagerNet/sing-box/releases/latest"), limit, stall, stop.Token)));
        var tag = release.Str("tag_name");
        NetworkSteps.Say("sing-box", $"latest release {tag}, {suffix}");
        if (!tag.StartsWith('v') || !Version.TryParse(tag[1..], out var version) || tag != "v" + version ||
            release.Bool("draft") || release.Bool("prerelease")) throw new InvalidDataException();
        var name = $"sing-box-{version}-{suffix}";
        var asset = release.A("assets").Single(a => a.Str("name") == name);
        var archive = Get(http, new Uri($"https://github.com/SagerNet/sing-box/releases/download/{tag}/{name}"), limit, stall, stop.Token, NetworkSteps.Percent);
        NetworkSteps.Say("sing-box", $"downloaded {archive.Length / 1024} KB from github.com");
        SingBoxRelease.Verify(archive, asset.Str("digest"));
        NetworkSteps.Say("sing-box", "checksum matches the release");
        NetworkSteps.Run("install");
        var bytes = Extract(archive, name[..^(os == "windows" ? 4 : 7)], limit, stop.Token);
        var path = Path.Combine(Paths.Dir(Folder), Guid.NewGuid().ToString("N") + "-" + FileName);
        try
        {
            Paths.WriteAtomic(path, bytes);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserExecute);
            if (Installed(path) != version.ToString()) throw new InvalidDataException();
            NetworkSteps.Say("sing-box", $"version {version} runs on this computer");
            commit(path);
            NetworkSteps.Say("sing-box", "installed in the console's network folder");
        }
        finally { File.Delete(path); }
    }

    public static void Replace(string staged) => File.Move(staged, Local, true);

    public static Process Start(string file, params string[] args) => Start(true, file, args);

    static Process Start(bool drain, string file, params string[] args)
    {
        var psi = Proc.Info([file, .. args]);
        Accounts.NoClaudeEnv(psi.Environment);
        psi.RedirectStandardOutput = psi.RedirectStandardError = psi.RedirectStandardInput = true;
        psi.StandardInputEncoding = new UTF8Encoding(false);
        var p = Process.Start(psi)!;
        if (drain) _ = p.StandardError.BaseStream.CopyToAsync(Stream.Null); // drain without logging
        return p;
    }

    public static void Stop(Process? p)
    {
        if (p == null) return;
        try { if (!p.HasExited) { p.Kill(true); p.WaitForExit(3000); } }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        finally { p.Dispose(); }
    }

    public static string Installed(string? path = null)
    {
        if ((path ?? Binary) is not { } file) return "";
        Process? p = null;
        try
        {
            p = Start(file, "version");
            p.StandardInput.Close();
            var line = p.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(4)).GetAwaiter().GetResult();
            if (p.WaitForExit(4000) && p.ExitCode == 0 && line?.Split(' ') is ["sing-box", "version", var v, ..]
                && Version.TryParse(v, out var parsed)) return parsed.ToString();
        }
        catch (Exception) { /* unavailable or incompatible */ }
        finally { Stop(p); }
        return "";
    }

    /// <summary>A check returns the ended process or throws <see cref="SingBoxRefused"/>. A run gives each stderr line
    /// (sing-box's warnings and errors, CON-363) to `output`, which cleans it before it is kept anywhere.</summary>
    public static Process Run(JsonObject config, bool check) => Run(config, check, null, out _);

    public static Process Run(JsonObject config, bool check, Action<string>? output, out Task reading)
    {
        reading = Task.CompletedTask;
        var p = Start(false, Binary ?? throw new InvalidDataException(), check ? "check" : "run", "-c", "stdin");
        try
        {
            _ = p.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
            // CON-358: a check keeps sing-box's own words only to name the reason (cleaned, CON-365)
            var errors = check ? p.StandardError.ReadToEndAsync() : null;
            if (!check) reading = Lines(p.StandardError, output);
            p.StandardInput.WriteAsync(J.Dump(config)).WaitAsync(TimeSpan.FromSeconds(5)).GetAwaiter().GetResult();
            p.StandardInput.Close();
            if (check && (!p.WaitForExit(5000) || p.ExitCode != 0))
            {
                var text = errors!.Wait(1000) ? errors.Result : "";
                throw new SingBoxRefused(text.Length > 4096 ? text[^4096..] : text);
            }
            return p;
        }
        catch { Stop(p); throw; }
    }

    static async Task Lines(StreamReader reader, Action<string>? output)
    {
        try
        {
            while (await reader.ReadLineAsync() is { } line)
                if (line.Length > 0) output?.Invoke(line.Length > 2000 ? line[..2000] : line);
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

/// <summary>A failed sing-box check. Its text is sing-box's own; read it only to name the reason, never log it.</summary>
public sealed class SingBoxRefused(string text) : IOException
{
    public string Text { get; } = text;
}
