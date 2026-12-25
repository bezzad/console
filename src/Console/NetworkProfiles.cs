using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-345, CON-347: a reason the page can name. Never carries OpenSSH's own text.</summary>
public sealed class NetworkException(string code, string detail = "", string program = "") : Exception(code)
{
    public string Code { get; } = code;
    /// <summary>CON-365: a cleaned short reason (the program's own words, an exception's name), never a link or secret.</summary>
    public string Detail { get; } = detail;
    /// <summary>CON-431: the program the reason is about (<see cref="NetworkEngine.Id"/>), or "".</summary>
    public string Program { get; } = program;
}

/// <summary>CON-352, CON-367: the steps of the running install, in order: waiting, running, done or failed with a reason
/// code and a short detail, and its last output lines (CON-363 cleaned). Only fixed step names, reason codes and cleaned
/// lines live here, never a password, a key or a link.</summary>
public static class NetworkSteps
{
    static readonly object Gate = new();
    static List<(string Id, string State, string Why, string Detail)> list = [];
    static readonly List<string> lines = [];
    static int percent = -1;
    const int Keep = 12;

    public static void Start(params string[] ids)
    {
        lock (Gate)
        {
            list = ids.Select(i => (i, "wait", "", "")).ToList();
            lines.Clear();
            percent = -1;
        }
        NetworkLog.Write("steps", "start " + string.Join(",", ids));
    }

    /// <summary>Marks the running step done and the named one running; an unknown name changes nothing.</summary>
    public static void Run(string id)
    {
        lock (Gate)
        {
            var at = list.FindIndex(x => x.Id == id);
            if (at < 0) return;
            for (var i = 0; i < list.Count; i++)
                if (i < at && list[i].State is "run" or "wait") list[i] = (list[i].Id, "done", "", "");
            list[at] = (id, "run", "", "");
            percent = -1;
        }
        NetworkLog.Write("steps", "run " + id);
    }

    /// <summary>CON-426: how much of the running step is done, 0 to 100.</summary>
    public static void Percent(int value)
    {
        lock (Gate) percent = Math.Clamp(value, 0, 100);
    }

    /// <summary>One output line of the install: shown under the steps and kept in the report.</summary>
    public static void Say(string source, string text, IEnumerable<string>? hosts = null)
    {
        var clean = NetworkLog.Clean(text, hosts);
        if (clean.Length == 0) return;
        lock (Gate)
        {
            lines.Add(clean);
            if (lines.Count > Keep) lines.RemoveAt(0);
        }
        NetworkLog.Write(source, clean);
    }

    public static void Done()
    {
        lock (Gate) list = list.Select(x => x.State == "error" ? x : (x.Id, "done", "", "")).ToList();
        NetworkLog.Write("steps", "done");
    }

    public static void Fail(string why, string detail = "")
    {
        detail = NetworkLog.Clean(detail);
        lock (Gate)
        {
            var at = list.FindIndex(x => x.State == "run");
            if (at < 0) at = list.FindIndex(x => x.State == "wait");
            if (at >= 0) list[at] = (list[at].Id, "error", why, detail);
        }
        NetworkLog.Write("steps", $"failed {why} {detail}".Trim());
    }

    public static JsonArray Snapshot()
    {
        lock (Gate)
            return new JsonArray(list.Select(x => (JsonNode)new JsonObject
            { ["id"] = x.Id, ["state"] = x.State, ["why"] = x.Why, ["detail"] = x.Detail, ["percent"] = x.State == "run" && percent >= 0 ? percent : null }).ToArray());
    }

    public static JsonArray Lines()
    {
        lock (Gate) return J.Arr(lines.ToArray());
    }
}

/// <summary>CON-345: the sealed list of connections: `profiles` (id, name, type and its private data) and `active`.</summary>
public static class NetworkProfiles
{
    public static readonly string[] Types = ["v2ray", "ssh", "system"];

    /// <summary>The single connection of m327 (`mode`, `v2ray`, `ssh`) becomes one profile per saved part.</summary>
    public static JsonObject Migrate(JsonObject doc)
    {
        if (doc.ContainsKey("profiles")) return doc;
        var list = new JsonArray();
        var mode = doc.Str("mode", "off");
        var active = "";
        void Add(string type, JsonObject data, string name)
        {
            data["id"] = Guid.NewGuid().ToString("N");
            data["type"] = type;
            data["name"] = name;
            if (type == mode) active = data.Str("id");
            list.Add((JsonNode)data);
        }
        if (doc["v2ray"] is JsonObject v2ray && v2ray.Count > 0) Add("v2ray", new JsonObject { ["outbound"] = v2ray.Copy() }, "V2Ray");
        if (doc["ssh"] is JsonObject ssh && ssh.Count > 0) Add("ssh", ssh.DeepClone().AsObject(), ssh.Str("server", "SSH"));
        if (mode == "system") Add("system", new JsonObject(), "System proxy");
        return new JsonObject { ["profiles"] = list, ["active"] = active };
    }

    /// <summary>What the browser may see: id, name, type, kind (CON-368) and the program it runs on (CON-431). No server,
    /// key, link or password.</summary>
    public static JsonArray Public(JsonObject doc) => new(doc.A("profiles").OfType<JsonObject>()
        .Select(p => (JsonNode)new JsonObject { ["id"] = p.Str("id"), ["name"] = p.Str("name"), ["type"] = p.Str("type"), ["kind"] = Kind(p),
            ["program"] = NetworkEngine.Of(p)?.Id ?? "" }).ToArray());

    /// <summary>CON-368: ssh, system, json (an imported JSON config) or the link's protocol: vless, vmess, trojan, shadowsocks.</summary>
    public static string Kind(JsonObject p) => p.Str("type") switch
    {
        "ssh" => "ssh",
        "system" => "system",
        _ when p.Str("source") == "json" => "json",
        _ => p.O("outbound").Str("type") is ("vless" or "vmess" or "trojan" or "shadowsocks") and var kind ? kind : "v2ray"
    };

    /// <summary>Loopback and Dalan's own hosts (`network_direct`, each with its subdomains) never use the route.</summary>
    public static string NoProxy(string direct)
    {
        var hosts = new List<string> { "localhost", "127.0.0.1", "::1" };
        foreach (var raw in direct.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            if (Uri.CheckHostName(raw) == UriHostNameType.Dns) hosts.AddRange([raw, "." + raw]);
        return string.Join(',', hosts);
    }
}

/// <summary>CON-347: OpenSSH's error text, read in memory only, as one reason; the server check's own line.</summary>
public static class SshFailure
{
    public static string Reason(string stderr, bool password)
    {
        bool Has(params string[] words) => words.Any(w => stderr.Contains(w, StringComparison.OrdinalIgnoreCase));
        if (Has("REMOTE HOST IDENTIFICATION HAS CHANGED", "Host key verification failed", "host key mismatch")) return "hostkey";
        if (Has("Permission denied", "Too many authentication failures", "No more authentication methods", "Authentication failed"))
            return !password ? "key" : Has("Permission denied (") && !Has("password", "keyboard-interactive") ? "nopassword" : "password";
        if (Has("Could not resolve hostname", "Connection refused", "Connection timed out", "Operation timed out", "No route to host",
                "Network is unreachable", "Connection reset", "Connection closed by", "kex_exchange_identification", "timed out"))
            return "unreachable";
        return "failed";
    }

    /// <summary>CON-367: `fail <step> <error>` of the install script: the step names the reason, the error's name its detail.</summary>
    public static NetworkException Remote(string line)
    {
        var parts = line.Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
        var step = parts.Length > 1 && parts[1] is "port" or "download" or "install" or "service" ? parts[1] : "failed";
        var detail = parts.Length > 2 ? new string(parts[2].Where(c => char.IsAsciiLetterOrDigit(c) || c == ' ').Take(60).ToArray()) : "";
        return new NetworkException("remote_" + step, detail);
    }

    /// <summary>`ok os cpu` gives [os, cpu]; `fail reason` names what the server lacks.</summary>
    public static string[] Inspected(string line)
    {
        var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts is ["fail", var why]) throw new NetworkException(why is "os" or "systemd" or "python" or "sudo" or "exists" ? why : "failed");
        if (parts is not ["ok", "debian" or "ubuntu", "amd64" or "arm64" or "armhf"]) throw new NetworkException(parts is ["ok", ..] ? "os" : "failed");
        return parts[1..];
    }
}
