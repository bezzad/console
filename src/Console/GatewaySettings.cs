using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-516: the settings of the AI Gateway, with defaults and ranges.</summary>
static class GatewaySettings
{
    public const int DefaultPort = 8793, LowPort = 1024, HighPort = 65535;

    public static readonly Dictionary<string, (int Initial, int Low, int High)> Numbers = new()
    {
        ["gateway_connections"] = (32, 4, 256),        // CON-503: connections at once; one more is closed
        ["gateway_read_timeout"] = (10, 1, 120),       // CON-503: seconds a caller has to send its whole call
        ["gateway_body_kb"] = (512, 16, 8192),         // CON-503: the biggest body
        ["gateway_rate"] = (30, 1, 600),               // CON-503: new requests in a minute
        ["gateway_read_rate"] = (600, 10, 6000),       // CON-503: other calls in a minute
        ["gateway_queue_max"] = (20, 1, 500),          // CON-503: requests that may wait
        ["gateway_parallel"] = (1, 1, 20),             // CON-509: text requests
        ["gateway_project_parallel"] = (1, 1, 20),     // CON-543: project chats
        ["gateway_quota_min"] = (2, 1, 99),           // CON-570: percent left for a text or project request
        ["gateway_files_max"] = (20, 1, 100),          // CON-540: relative paths in one request
        ["gateway_timeout_max"] = (3600, 10, 86400),   // CON-513: the largest timeout_seconds
        ["gateway_timeout"] = (600, 10, 86400),        // CON-513: timeout_seconds when a program gives none
        ["gateway_queue_timeout"] = (3600, 10, 604800),  // CON-513: seconds a request may wait
        ["gateway_keep_hours"] = (24, 1, 720),         // CON-518: a finished request is kept this long
        ["gateway_keep_max"] = (500, 10, 10000),       // CON-518: and at most this many of them
        ["gateway_result_kb"] = (1024, 16, 16384),     // CON-512: the longest answer
        ["gateway_check_timeout"] = (20, 5, 120)       // CON-519: seconds an engine has for the console's check
    };

    public const string CodexAuto = "gateway_codex_auto";

    internal static JsonObject Defaults()
    {
        var o = new JsonObject
        {
            ["gateway_on"] = false,          // CON-500: off after an install
            ["gateway_port"] = DefaultPort,  // CON-500
            ["gateway_projects"] = false,
            ["gateway_project_mode"] = "acceptEdits",
            [CodexAuto] = false              // CON-509: Codex runs when it is named; true: also for `auto`
        };
        foreach (var (key, range) in Numbers) o[key] = range.Initial;
        return o;
    }

    public static int Gateway(this Cfg cfg, string key)
    {
        var (initial, low, high) = Numbers[key];
        var n = (int)Math.Clamp(cfg.Raw.Long(key, initial), low, high);
        return key == "gateway_timeout" ? Math.Min(n, cfg.Gateway("gateway_timeout_max")) : n;
    }

    public static int GatewayQuotaMin(this Cfg cfg) => cfg.Gateway("gateway_quota_min");
    public static bool GatewayProjects(this Cfg cfg) => cfg.Raw.Bool("gateway_projects");
    public static string ProjectMode(this Cfg cfg) => cfg.Raw.Str("gateway_project_mode", "acceptEdits");

    // Codex exec cannot ask for permission. Only use its existing protected workspace with network access.
    public static bool SupportsProject(this Cfg cfg, string engine) => Chat.Modes.Contains(cfg.ProjectMode())
        && (engine == "claude" || engine == "codex" && cfg.ProjectMode() == "acceptEdits" && CodexGit.Fits(cfg));

    public static bool GatewayOn(this Cfg cfg) => cfg.Raw.Bool("gateway_on");
    public static int GatewayPort(this Cfg cfg) => (int)Math.Clamp(cfg.Raw.Long("gateway_port", DefaultPort), LowPort, HighPort);

    /// <summary>"" when the gateway may have this port, else why not.</summary>
    public static string PortWhy(Cfg cfg, long port) => port is < LowPort or > HighPort ? $"the port is a number from {LowPort} to {HighPort}"
        : port == cfg.Port ? "this is the console's own port" : "";

    /// <summary>The checked value of `console gateway KEY VALUE`, or null.</summary>
    public static JsonNode? Read(string key, string text) => key is CodexAuto or "gateway_projects" ? bool.TryParse(text, out var on) ? on : null
        : key == "gateway_project_mode" ? Chat.Modes.Contains(text) ? text : null
        : Numbers.TryGetValue(key, out var r) && int.TryParse(text, System.Globalization.NumberStyles.None, null, out var n) && n >= r.Low && n <= r.High ? n : null;
}
