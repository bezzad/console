using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Runtime.InteropServices;

namespace Dalan.Agent;

/// <summary>
/// AGT-28: the agent reports each update try with six fields only. The launcher has no key, so it leaves its notes
/// (<c>rollback</c>, <c>blocked</c>) in <c>versions/report</c>, and the next "dalan run" posts them when its tunnel opens;
/// the new version reports its own <c>success</c> then. AGT-27: <c>versions/blocked</c> makes "dalan status" warn.
/// </summary>
public static class UpdateReports
{
    /// <summary>ADM-32: the channel the server named when the last session opened; "stable" before any.</summary>
    public static string ChannelOf(string folder) =>
        File.Exists(ChannelFile(folder)) && File.ReadAllText(ChannelFile(folder)).Trim() is "beta" ? "beta" : "stable";

    public static void SetChannel(string folder, string channel)
    {
        Directory.CreateDirectory(folder);
        File.WriteAllText(ChannelFile(folder), (channel == "beta" ? "beta" : "stable") + "\n");
    }

    private static string ChannelFile(string folder) => Path.Combine(folder, "channel");

    public static string Os => OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacOS() ? "macos" : "linux";

    public static string Arch => RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "arm64" : "x64";

    public static UpdateReportJson Json(string result, string from, string to, string channel = "stable") =>
        new(AgentVersion.Of(to), AgentVersion.Of(from), Os, Arch, channel, result);

    private static string ReportFile(string folder) => Path.Combine(folder, "report");

    private static string TrialFile(string folder) => Path.Combine(folder, "trial");

    private static string BlockedFile(string folder) => Path.Combine(folder, "blocked");

    /// <summary>A note for the next "dalan run": "result from to".</summary>
    public static void Add(string folder, string result, string from, string to)
    {
        Directory.CreateDirectory(folder);
        File.AppendAllText(ReportFile(folder), $"{result} {from} {to}\n");
    }

    public static IReadOnlyList<UpdateReportJson> Read(string folder) => File.Exists(ReportFile(folder))
        ? [.. File.ReadAllLines(ReportFile(folder)).Select(line => line.Split(' '))
            .Where(parts => parts.Length == 3).Select(parts => Json(parts[0], parts[1], parts[2], ChannelOf(folder)))]
        : [];

    /// <summary>AGT-30: the launcher switched from <paramref name="from"/> to <paramref name="to"/>; the new version reports success.</summary>
    public static void StartTrial(string folder, string from, string to) => File.WriteAllText(TrialFile(folder), $"{from} {to}\n");

    /// <summary>AGT-30: the new version failed; it never reports success.</summary>
    public static void EndTrial(string folder) => File.Delete(TrialFile(folder));

    /// <summary>AGT-27: the downloaded file was gone at the switch.</summary>
    public static void Block(string folder, string from, string version)
    {
        File.WriteAllText(BlockedFile(folder), version + "\n");
        Add(folder, "blocked", from, version);
    }

    /// <summary>AGT-27: the warning of "dalan status", or null.</summary>
    public static string? BlockedWarning(string folder) => File.Exists(BlockedFile(folder))
        ? $"Warning: the update to version {File.ReadAllText(BlockedFile(folder)).Trim()} was removed after its download, maybe by an antivirus. " +
          "The agent keeps its old version. Allow the dalan folder in the antivirus, or install again from Dalan."
        : null;

    /// <summary>
    /// Called by "dalan run" under the launcher when its tunnel opens: <paramref name="self"/> (its version folder) reports its
    /// own success if it is the new version, then every note is posted. Notes stay when Dalan cannot be reached.
    /// </summary>
    public static async Task SendAsync(HttpClient server, string key, string folder, string self, CancellationToken cancellationToken)
    {
        if (File.Exists(TrialFile(folder)) && File.ReadAllText(TrialFile(folder)).Split(' ', StringSplitOptions.TrimEntries) is [var from, var to]
            && to == self)
        {
            Add(folder, "success", from, to);
            EndTrial(folder);
            File.Delete(BlockedFile(folder));
        }

        var notes = Read(folder);
        if (notes.Count == 0) return;
        foreach (var note in notes)
            if (!await PostAsync(server, key, note, cancellationToken)) return;
        File.Delete(ReportFile(folder));
    }

    /// <summary>False when Dalan could not be reached; a refused report is dropped (true), as sending it again does not help.</summary>
    public static async Task<bool> PostAsync(HttpClient server, string key, UpdateReportJson report, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/agent/reports")
        {
            Content = JsonContent.Create(report, AgentJson.Default.UpdateReportJson),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        try
        {
            using var response = await server.SendAsync(request, cancellationToken);
            return (int)response.StatusCode < 500;
        }
        catch (HttpRequestException)
        {
            return false;
        }
    }
}
