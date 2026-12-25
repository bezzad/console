using System.Buffers.Text;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;

namespace Dalan.Agent;

/// <summary>
/// AGT-35, AGT-36: the console's proof (SITE-62): a random secret in a file only root (Windows: Administrators and SYSTEM) can
/// read, one per console site. A normal user gets it only through sudo (Windows: the Administrator prompt), so a program of the
/// same user, or someone with only the Dalan login, cannot add a passkey.
/// </summary>
public static partial class ConsoleProof
{
    /// <summary>The sudo prompt: says why Dalan asks.</summary>
    public const string SudoPrompt = "[sudo] password for %u (Dalan locks your console to this computer): ";

    /// <summary>The proof's folder: /etc/dalan/console, or %ProgramData%\Dalan\console on Windows.</summary>
    public static string Folder => OperatingSystem.IsWindows()
        ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Dalan", "console")
        : "/etc/dalan/console";

    /// <summary>256 random bits, as a proof or a tunnel token.</summary>
    public static string NewToken() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    [GeneratedRegex("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")]
    private static partial Regex SiteName();

    /// <summary>Root on Linux and macOS; an Administrator on Windows.</summary>
    public static bool Elevated()
    {
        if (OperatingSystem.IsWindows())
        {
            using var identity = WindowsIdentity.GetCurrent();
            return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
        }

        return GetEUid() == 0;
    }

    [LibraryImport("libc", EntryPoint = "geteuid")]
    internal static partial uint GetEUid();

    /// <summary>"dalan console proof &lt;site&gt; [--out &lt;file&gt;]", only as root: prints the proof, made once.</summary>
    public static int Run(string[] args, TextWriter output)
    {
        if (args is not ([_] or [_, "--out", _]))
            throw new AgentStopException("Use: sudo dalan console proof <site>");
        if (!Elevated()) throw new AgentStopException("Run it as root: sudo dalan console proof <site>");
        var proof = ReadOrCreate(args[0].ToLowerInvariant());
        if (args.Length == 3) File.WriteAllText(args[2], proof);
        else output.WriteLine(proof);
        return 0;
    }

    /// <summary>The proof of this site in <paramref name="folder"/> (else <see cref="Folder"/>); made once, then kept.</summary>
    public static string ReadOrCreate(string site, string? folder = null)
    {
        if (!SiteName().IsMatch(site)) throw new AgentStopException($"\"{site}\" is not a site name.");
        folder ??= Folder;
        MakeFolder(folder);
        var file = Path.Combine(folder, site + ".key");
        if (File.Exists(file) && File.ReadAllText(file).Trim() is { Length: >= 32 } saved) return saved;
        var proof = NewToken();
        if (OperatingSystem.IsWindows())
        {
            File.WriteAllText(file, proof);
            return proof;
        }

        var options = new FileStreamOptions
        {
            Mode = FileMode.Create, Access = FileAccess.Write, UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite,
        };
        using (var stream = new FileStream(file, options)) stream.Write(Encoding.ASCII.GetBytes(proof));
        File.SetUnixFileMode(file, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        return proof;
    }

    private static void MakeFolder(string folder)
    {
        if (OperatingSystem.IsWindows())
        {
            var security = new DirectorySecurity();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
            foreach (var who in new[] { WellKnownSidType.BuiltinAdministratorsSid, WellKnownSidType.LocalSystemSid })
                security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(who, null), FileSystemRights.FullControl,
                    InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
            var info = new DirectoryInfo(folder);
            if (info.Exists) info.SetAccessControl(security);
            else info.Create(security);
            return;
        }

        const UnixFileMode owner = UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute;
        Directory.CreateDirectory(folder, owner);
        File.SetUnixFileMode(folder, owner);
    }

    /// <summary>
    /// The proof of the site: read at once as root, else through sudo (Windows: the Administrator prompt), which asks for the
    /// password. Null with the reason when that cannot be done.
    /// </summary>
    public static (string? Proof, string? Why) Get(string site)
    {
        try
        {
            if (Elevated()) return (ReadOrCreate(site), null);
            return OperatingSystem.IsWindows() ? ViaAdministrator(site) : ViaSudo(site);
        }
        catch (Win32Exception)
        {
            return (null, OperatingSystem.IsWindows() ? "PowerShell could not start" : "sudo is not installed");
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or InvalidOperationException or AgentStopException)
        {
            return (null, exception.Message);
        }
    }

    private static (string? Proof, string? Why) ViaSudo(string site)
    {
        var start = new ProcessStartInfo("sudo") { UseShellExecute = false, RedirectStandardOutput = true };
        foreach (var argument in new[] { "-p", SudoPrompt, Environment.ProcessPath!, "console", "proof", site }) start.ArgumentList.Add(argument);
        using var process = Process.Start(start) ?? throw new InvalidOperationException("sudo did not start");
        var output = process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        return process.ExitCode == 0 ? Clean(output) : (null, "sudo did not allow it");
    }

    private static (string? Proof, string? Why) ViaAdministrator(string site)
    {
        // The elevated copy writes the proof to a file in this user's own temp folder; it is read and deleted at once.
        var temp = Path.Combine(Path.GetTempPath(), $"dalan-proof-{Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8))}.txt");
        static string Quoted(string value) => value.Replace("'", "''", StringComparison.Ordinal);
        var script = $"Start-Process -FilePath '{Quoted(Environment.ProcessPath!)}' -ArgumentList 'console','proof','{site}','--out','\"{Quoted(temp)}\"' "
            + "-Verb RunAs -Wait -WindowStyle Hidden";
        var start = new ProcessStartInfo("powershell.exe") { UseShellExecute = false };
        foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-Command", script }) start.ArgumentList.Add(argument);
        try
        {
            using var process = Process.Start(start) ?? throw new InvalidOperationException("PowerShell did not start");
            process.WaitForExit();
            return process.ExitCode == 0 && File.Exists(temp) ? Clean(File.ReadAllText(temp)) : (null, "the Administrator prompt was refused");
        }
        finally
        {
            File.Delete(temp);
        }
    }

    private static (string? Proof, string? Why) Clean(string output) =>
        output.Trim() is { Length: >= 32 } proof && !proof.Contains('\n', StringComparison.Ordinal) ? (proof, null) : (null, "no proof came back");
}
