namespace Dalan.Agent;

/// <summary>
/// AGT-20: the headers this computer adds to each visitor request of a site, so the app can tell a request came through its
/// own agent: Dalan strips nothing it does not know, so only a value that never left this computer proves it. Read once at
/// start. A value "@file" is the trimmed text of that file ("~/" is the home folder), so the secret stays out of dalan.json.
/// </summary>
public static class LocalHeaders
{
    /// <summary>Never set by the agent: HTTP's own, the proxy's, Dalan's login headers (SITE-26, SITE-37, SITE-38) and the console's proof (CON-85).</summary>
    private static readonly string[] Reserved = ["Host", "Content-Length", "Transfer-Encoding", "Connection", "Upgrade", "Cookie", ConsoleProgram.ProofHeader];

    /// <summary>Site name: its headers. A bad name, an empty value or a file that cannot be read stops the agent.</summary>
    public static Dictionary<string, KeyValuePair<string, string>[]> Of(IEnumerable<SiteEntry> sites, string home)
    {
        var all = new Dictionary<string, KeyValuePair<string, string>[]>(StringComparer.OrdinalIgnoreCase);
        foreach (var site in sites)
        {
            if (site.Headers is not { Count: > 0 } headers) continue;
            all[site.Name] = [.. headers.Select(h => new KeyValuePair<string, string>(Name(site.Name, h.Key), Value(site.Name, h.Key, h.Value, home)))];
        }

        return all;
    }

    private static string Name(string site, string name) =>
        name.Length == 0 || name.Any(c => c <= ' ' || c >= 127 || c == ':') || Reserved.Contains(name, StringComparer.OrdinalIgnoreCase)
            || name.StartsWith("X-Dalan-", StringComparison.OrdinalIgnoreCase) || name.StartsWith("X-Forwarded-", StringComparison.OrdinalIgnoreCase)
            ? throw new AgentStopException($"Site {site}: \"{name}\" cannot be one of its \"headers\" in the config file.")
            : name;

    private static string Value(string site, string name, string value, string home)
    {
        if (!value.StartsWith('@')) return Checked(site, name, value);
        var path = value[1..];
        if (path.StartsWith("~/", StringComparison.Ordinal)) path = Path.Combine(home, path[2..]);
        try
        {
            return Checked(site, name, File.ReadAllText(path).Trim());
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            throw new AgentStopException($"Site {site}: cannot read the value of the header {name} from {path} ({exception.Message}).");
        }
    }

    private static string Checked(string site, string name, string value) =>
        value.Length == 0 || value.Any(c => c is '\r' or '\n')
            ? throw new AgentStopException($"Site {site}: the header {name} needs a value of one line.")
            : value;
}
