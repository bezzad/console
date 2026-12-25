using System.ComponentModel;
using System.Diagnostics;

namespace Dalan.WebConsole;

/// <summary>Opens an address of the console itself in the default browser, when a person sits at this desktop.</summary>
static class Browser
{
    /// <summary>Output is a terminal, and on Linux there is a desktop.</summary>
    static bool Desktop => !System.Console.IsOutputRedirected && (OperatingSystem.IsWindows() || OperatingSystem.IsMacOS()
        || !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DISPLAY")) || !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")));

    /// <summary>No browser is never an error: the address was printed.</summary>
    public static void Open(string url)
    {
        if (!Desktop) return;
        string[] command = OperatingSystem.IsWindows() ? ["rundll32", "url.dll,FileProtocolHandler", url] : OperatingSystem.IsMacOS() ? ["open", url] : ["xdg-open", url];
        try { Process.Start(new ProcessStartInfo(command[0], command[1..]) { UseShellExecute = false })?.Dispose(); }
        catch (Exception e) when (e is Win32Exception or IOException) { }
    }
}
