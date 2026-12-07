using System.Net.Http.Json;

namespace Dalan.Agent;

/// <summary>
/// CON-28: "dalan console setup": the console site on Dalan and the console on this PC in one command.
/// CON-29: the agent runs the console's server itself for the console site.
/// </summary>
public static class ConsoleSetup
{
    public sealed record Ready(MySite Site, PasskeyLink? PasskeyLink);

    /// <summary>The Dalan half: keep the site (SITE-24), only the owner with a passkey (SITE-29), and a one-time
    /// passkey link (SITE-31) when the user has no passkey yet.</summary>
    public static async Task<Ready> ReserveAsync(HttpClient server, string key, string name)
    {
        try
        {
            var site = await PasskeyCommands.SendAsync(server, key, HttpMethod.Post, "/api/sites",
                JsonContent.Create(new SiteAsk(name), AgentJson.Default.SiteAsk), AgentJson.Default.MySite);
            site = await PasskeyCommands.SendAsync(server, key, HttpMethod.Put, $"/api/sites/{site.Id}/login",
                JsonContent.Create(new LoginChange("passkey", []), AgentJson.Default.LoginChange), AgentJson.Default.MySite);
            var passkeys = await PasskeyCommands.SendAsync(server, key, HttpMethod.Get, "/api/sites/passkeys", null, AgentJson.Default.PasskeyList);
            if (passkeys.Passkeys.Length > 0) return new Ready(site, null);
            var link = await PasskeyCommands.SendAsync(server, key, HttpMethod.Post, "/api/sites/passkeys/links",
                JsonContent.Create(new LinkAsk(site.Name), AgentJson.Default.LinkAsk), AgentJson.Default.PasskeyLink);
            return new Ready(site, link);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            // The inner error names the real cause (refused, reset, timeout); the outer one is generic.
            var why = exception is HttpRequestException { HttpRequestError: var error } ? $"{error}: {exception.InnerException?.Message ?? exception.Message}" : exception.Message;
            throw new AgentStopException($"Cannot reach Dalan ({why}).");
        }
    }

    /// <summary>The config half: this site becomes the one console site, on the console's port; another site on that
    /// port or an older console site goes.</summary>
    public static AgentConfig WithConsole(AgentConfig config, string name, int port)
    {
        var headers = config.Sites.FirstOrDefault(s => s.Name == name)?.Headers;
        var sites = config.Sites.Where(s => s.Name != name && s.Port != port && s.Console != true).ToList();
        sites.Add(new SiteEntry(name, port, headers, Console: true));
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
