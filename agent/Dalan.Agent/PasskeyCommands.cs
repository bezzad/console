using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace Dalan.Agent;

/// <summary>AGT-19: "dalan passkey link|reset|list|on|off". Returns the text to print; a refusal stops with its message.</summary>
public static class PasskeyCommands
{
    /// <summary><paramref name="open"/> opens a new link in the browser and says if it did (AGT-34); none prints the plain link.</summary>
    public static async Task<string> RunAsync(HttpClient server, string key, Command command, Func<string, bool>? open = null, bool hyperlink = false)
    {
        try
        {
            return command.Action switch
            {
                "link" => await LinkAsync(server, key, command.Site, open, hyperlink),
                "reset" => await ResetAsync(server, key, command.Site, open, hyperlink),
                "list" => await ListAsync(server, key),
                _ => await ModeAsync(server, key, command.Site!, command.Action == "on", command.Fresh),
            };
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or JsonException)
        {
            throw new AgentStopException($"Cannot reach Dalan ({exception.Message}).");
        }
    }

    private static async Task<string> LinkAsync(HttpClient server, string key, string? site, Func<string, bool>? open, bool hyperlink)
    {
        var link = await SendAsync(server, key, HttpMethod.Post, "/api/sites/passkeys/links",
            JsonContent.Create(new LinkAsk(site), AgentJson.Default.LinkAsk), AgentJson.Default.PasskeyLink);
        return PasskeyLinkText.Of(link, open?.Invoke(link.Url) == true, hyperlink);
    }

    private static async Task<string> ResetAsync(HttpClient server, string key, string? site, Func<string, bool>? open, bool hyperlink)
    {
        var removed = await SendAsync(server, key, HttpMethod.Delete, "/api/sites/passkeys", null, AgentJson.Default.PasskeysRemoved);
        return $"Removed {removed.Removed} passkey(s); everyone is logged out of your sites.{Environment.NewLine}"
            + await LinkAsync(server, key, site, open, hyperlink);
    }

    private static async Task<string> ListAsync(HttpClient server, string key)
    {
        var list = await SendAsync(server, key, HttpMethod.Get, "/api/sites/passkeys", null, AgentJson.Default.PasskeyList);
        if (list.Passkeys.Length == 0) return "No passkey yet. Run: dalan passkey link";
        return string.Join(Environment.NewLine, list.Passkeys.Select(p =>
            $"{p.Id}  {p.Name}  added {Day(p.CreatedAt)}  last used {(p.LastUsedAt is { } used ? Day(used) : "never")}"));
    }

    private static async Task<string> ModeAsync(HttpClient server, string key, string site, bool on, string[]? fresh)
    {
        var mine = await SendAsync(server, key, HttpMethod.Get, "/api/sites", null, AgentJson.Default.MySites);
        var found = mine.Sites.FirstOrDefault(s => s.Name == site)
            ?? throw new AgentStopException($"You have no site \"{site}\". Run \"dalan status\" to see your sites.");
        var change = new LoginChange(on ? "passkey" : "off", on ? fresh ?? [] : null);
        await SendAsync(server, key, HttpMethod.Put, $"/api/sites/{found.Id}/login",
            JsonContent.Create(change, AgentJson.Default.LoginChange), AgentJson.Default.MySite);
        if (!on) return $"{found.Url} is open to everyone again.";
        var paths = fresh is { Length: > 0 } ? $"{Environment.NewLine}These paths ask for the passkey again after a few minutes: {string.Join(", ", fresh)}" : "";
        return $"Only you can open {found.Url} now, with your passkey.{paths}{Environment.NewLine}No passkey yet? Run: dalan passkey link {site}";
    }

    internal static async Task<T> SendAsync<T>(
        HttpClient server, string key, HttpMethod method, string path, HttpContent? content, JsonTypeInfo<T> type)
    {
        using var request = new HttpRequestMessage(method, path) { Content = content };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        using var response = await server.SendAsync(request);
        if (!response.IsSuccessStatusCode)
        {
            ServerError? error = null;
            try
            {
                error = await response.Content.ReadFromJsonAsync(AgentJson.Default.ServerError);
            }
            catch (JsonException)
            {
                // Not Dalan's error JSON: the status says enough.
            }

            throw new AgentStopException(error?.Message ?? $"Dalan refused ({(int)response.StatusCode}).");
        }

        return await response.Content.ReadFromJsonAsync(type) ?? throw new AgentStopException("Dalan sent an empty answer.");
    }

    private static string Day(DateTimeOffset time) => time.ToUniversalTime().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
