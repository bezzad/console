using System.Net.Http.Json;

namespace Dalan.Agent;

/// <summary>
/// CON-28: "dalan console setup": the console site on Dalan and the console on this PC in one command.
/// CON-29: the agent runs the console's server itself for the console site.
/// </summary>
public static class ConsoleSetup
{
    public sealed record Ready(MySite Site, PasskeyLink? PasskeyLink);

    /// <summary>The Dalan half: keep the site (SITE-24), only the owner with a passkey (SITE-29), then
    /// <paramref name="lockFirst"/> (AGT-35: the console's lock; it returns the proof or null), and a one-time passkey link
    /// (SITE-31) when the user has no passkey yet, with the proof when there is one (SITE-60).</summary>
    public static async Task<Ready> ReserveAsync(HttpClient server, string key, string name, Func<MySite, Task<string?>>? lockFirst = null)
    {
        try
        {
            var site = await PasskeyCommands.SendAsync(server, key, HttpMethod.Post, "/api/sites",
                JsonContent.Create(new SiteAsk(name), AgentJson.Default.SiteAsk), AgentJson.Default.MySite);
            site = await PasskeyCommands.SendAsync(server, key, HttpMethod.Put, $"/api/sites/{site.Id}/login",
                JsonContent.Create(new LoginChange("passkey", []), AgentJson.Default.LoginChange), AgentJson.Default.MySite);
            var proof = lockFirst is null ? null : await lockFirst(site);
            var passkeys = await PasskeyCommands.SendAsync(server, key, HttpMethod.Get, "/api/sites/passkeys", null, AgentJson.Default.PasskeyList);
            if (passkeys.Passkeys.Length > 0) return new Ready(site, null);
            var link = await PasskeyCommands.SendAsync(server, key, HttpMethod.Post, "/api/sites/passkeys/links",
                JsonContent.Create(new LinkAsk(site.Name, proof), AgentJson.Default.LinkAsk), AgentJson.Default.PasskeyLink);
            return new Ready(site, link);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            // The inner error names the real cause (refused, reset, timeout); the outer one is generic.
            var why = exception is HttpRequestException { HttpRequestError: var error } ? $"{error}: {exception.InnerException?.Message ?? exception.Message}" : exception.Message;
            throw new AgentStopException($"Cannot reach Dalan ({why}).");
        }
    }

    /// <summary>
    /// AGT-35, SITE-62: lock the console site to this computer with the proof and the tunnel token. Locked at once, or a code
    /// that a device with the passkey approves on the device page: then this asks again every <paramref name="every"/>
    /// (3 seconds) until it is approved or the code is too old. True when locked.
    /// </summary>
    public static async Task<bool> LockAsync(HttpClient server, string key, string site, string proof, string tunnel, TextWriter output,
        TimeSpan? every = null, TimeProvider? time = null)
    {
        time ??= TimeProvider.System;
        var ask = () => PasskeyCommands.SendAsync(server, key, HttpMethod.Post, "/api/sites/console/lock",
            JsonContent.Create(new LockAsk(site, proof, tunnel), AgentJson.Default.LockAsk), AgentJson.Default.LockAnswer);
        var answer = await ask();
        if (answer.Locked)
        {
            output.WriteLine("The console is locked to this computer.");
            return true;
        }

        output.WriteLine(ApproveText(answer));
        while (answer.ExpiresAt is { } until && time.GetUtcNow() < until)
        {
            await Task.Delay(every ?? TimeSpan.FromSeconds(3), time);
            answer = await ask();
            if (!answer.Locked) continue;
            output.WriteLine("Approved. The console is locked to this computer.");
            return true;
        }

        output.WriteLine("The code is too old. Run \"dalan console setup\" again for a new one.");
        return false;
    }

    /// <summary>AGT-35: what to do with the code of a lock that waits (SITE-62).</summary>
    public static string ApproveText(LockAnswer answer)
    {
        var qr = answer.Qr is { Length: > 0 } text ? Environment.NewLine + text : "";
        return $"""
            Your console is locked to another computer, or you already have a passkey. Approve this computer:
            1. On a phone or computer that has your passkey, open your console > Settings > "Add a device"
               (or open {answer.ApproveUrl}).
            2. Type this code there: {answer.Code}
            Waiting for the approval...{qr}
            """;
    }

    /// <summary>The config half: this site becomes the one console site, on the console's port; another site on that
    /// port or an older console site goes.
    /// AGT-35: <paramref name="lockToken"/>, the new tunnel token; null keeps the one saved before.</summary>
    public static AgentConfig WithConsole(AgentConfig config, string name, int port, string? lockToken = null)
    {
        var before = config.Sites.FirstOrDefault(s => s.Name == name);
        var sites = config.Sites.Where(s => s.Name != name && s.Port != port && s.Console != true).ToList();
        sites.Add(new SiteEntry(name, port, before?.Headers, Console: true, Lock: lockToken ?? before?.Lock));
        return config with { Sites = sites };
    }

    /// <summary>CON-85: the console site's requests also carry the agent's in-memory proof, so the console knows they came
    /// through this agent on every system. No other site gets it.</summary>
    public static Dictionary<string, KeyValuePair<string, string>[]> WithProof(Dictionary<string, KeyValuePair<string, string>[]> headers,
        IEnumerable<SiteEntry> sites)
    {
        foreach (var site in sites.Where(s => s.Console == true))
            headers[site.Name] = [.. headers.GetValueOrDefault(site.Name) ?? [], new(Dalan.WebConsole.AgentProof.Header, Dalan.WebConsole.AgentProof.Secret)];
        return headers;
    }

    /// <summary>The console site saved before, if any.</summary>
    public static string? SavedName(AgentConfig config) => config.Sites.FirstOrDefault(s => s.Console == true)?.Name;

    /// <summary>CON-29: start the console's server inside the agent when a site is the console site. A console that
    /// cannot start (root, port taken) only says so; the other sites go on.</summary>
    public static void StartInside(IEnumerable<SiteEntry> sites, TextWriter output)
    {
        if (!sites.Any(s => s.Console == true)) return;
        // CON-35: under the launcher (dalan start, the service) an exit is started again, so the page may restart it
        Dalan.WebConsole.ConsoleCommand.InsideAgent = Environment.GetEnvironmentVariable(Launcher.LaunchedVariable) == "1";
        new Thread(() =>
        {
            try
            {
                if (Dalan.WebConsole.ConsoleCommand.Start(["serve"]) != 0) output.WriteLine("The console did not start (see above).");
            }
            catch (Exception exception) when (exception is IOException or InvalidDataException or UnauthorizedAccessException or ArgumentException)
            {
                output.WriteLine($"The console did not start: {exception.Message}");
            }
        }) { IsBackground = true, Name = "console" }.Start();
    }
}
