using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace Dalan.Agent;

/// <summary>AGT-36: gets the console's proof of a site (through sudo), or null with the reason.</summary>
public delegate (string? Proof, string? Why) ProofSource(string site);

/// <summary>AGT-19: "dalan passkey link|reset|list|on|off". Returns the text to print; a refusal stops with its message.</summary>
public static class PasskeyCommands
{
    /// <summary>AGT-36: when Dalan wants the computer's proof (SITE-60) and it cannot be had.</summary>
    public const string NoProof =
        "Run it on the console's computer as a user who can use sudo, or use Settings > \"Add a device\" on a device with your passkey.";

    /// <summary>
    /// <paramref name="open"/> opens a new link in the browser and says if it did (AGT-34); none prints the plain link.
    /// AGT-36: <paramref name="proof"/> gets the proof of <paramref name="consoleSite"/> (else the named site) when Dalan asks for it.
    /// </summary>
    public static async Task<string> RunAsync(HttpClient server, string key, Command command, Func<string, bool>? open = null, bool hyperlink = false,
        string? consoleSite = null, ProofSource? proof = null)
    {
        var link = new Linker(server, key, consoleSite ?? command.Site, proof);
        try
        {
            return command.Action switch
            {
                "link" => await LinkAsync(link, command.Site, open, hyperlink),
                "reset" => await ResetAsync(server, key, link, command.Site, open, hyperlink),
                "list" => await ListAsync(server, key),
                _ => await ModeAsync(server, key, command.Site!, command.Action == "on", command.Fresh),
            };
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or JsonException)
        {
            throw new AgentStopException($"Cannot reach Dalan ({exception.Message}).");
        }
    }

    private static async Task<string> LinkAsync(Linker linker, string? site, Func<string, bool>? open, bool hyperlink)
    {
        var link = await linker.MakeAsync(site);
        return PasskeyLinkText.Of(link, open?.Invoke(link.Url) == true, hyperlink);
    }

    private static async Task<string> ResetAsync(HttpClient server, string key, Linker linker, string? site, Func<string, bool>? open, bool hyperlink)
    {
        // AGT-36: a locked console needs the proof for the next link; get it before the passkeys go, so a refused sudo loses nothing.
        var mine = await SendAsync(server, key, HttpMethod.Get, "/api/sites", null, AgentJson.Default.MySites);
        if (mine.Sites.Any(s => s.Locked)) linker.GetProof();
        var removed = await SendAsync(server, key, HttpMethod.Delete, "/api/sites/passkeys", null, AgentJson.Default.PasskeysRemoved);
        return $"Removed {removed.Removed} passkey(s); everyone is logged out of your sites.{Environment.NewLine}"
            + await LinkAsync(linker, site, open, hyperlink);
    }

    /// <summary>AGT-36: asks a link; on 403 passkey_proof_required gets the proof once (sudo asks for the password) and asks again.</summary>
    private sealed class Linker(HttpClient server, string key, string? proofSite, ProofSource? source)
    {
        private string? _proof;

        public async Task<PasskeyLink> MakeAsync(string? site)
        {
            try
            {
                return await AskAsync(site);
            }
            catch (ServerRefusedException refused) when (refused.Error == "passkey_proof_required" && _proof is null)
            {
                GetProof();
                return await AskAsync(site);
            }
        }

        public void GetProof()
        {
            if (_proof is not null) return;
            if (source is null || proofSite is null) throw new AgentStopException(NoProof);
            var (proof, why) = source(proofSite);
            _proof = proof ?? throw new AgentStopException($"Dalan wants this computer's proof, and it could not be read ({why}). {NoProof}");
        }

        private Task<PasskeyLink> AskAsync(string? site) => SendAsync(server, key, HttpMethod.Post, "/api/sites/passkeys/links",
            JsonContent.Create(new LinkAsk(site, _proof), AgentJson.Default.LinkAsk), AgentJson.Default.PasskeyLink);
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

            throw new ServerRefusedException(error?.Error, error?.Message ?? $"Dalan refused ({(int)response.StatusCode}).");
        }

        return await response.Content.ReadFromJsonAsync(type) ?? throw new AgentStopException("Dalan sent an empty answer.");
    }

    private static string Day(DateTimeOffset time) => time.ToUniversalTime().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}

/// <summary>Dalan refused a call; <see cref="Error"/> is its error code, when it sent one.</summary>
public sealed class ServerRefusedException(string? error, string message) : AgentStopException(message)
{
    public string? Error { get; } = error;
}
