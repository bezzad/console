using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-345, CON-347: a reason the page can name. Never carries OpenSSH's own text.</summary>
public sealed class NetworkException(string code) : Exception(code)
{
    public string Code { get; } = code;
}

/// <summary>CON-352: the steps of the running install, in order: waiting, running, done or failed with a reason code.
/// Only fixed step names and reason codes live here, never a password, a key or a server's words.</summary>
public static class NetworkSteps
{
    static readonly object Gate = new();
    static List<(string Id, string State, string Why)> list = [];

    public static void Start(params string[] ids)
    {
        lock (Gate) list = ids.Select(i => (i, "wait", "")).ToList();
    }

    /// <summary>Marks the running step done and the named one running; an unknown name changes nothing.</summary>
    public static void Run(string id)
    {
        lock (Gate)
        {
            var at = list.FindIndex(x => x.Id == id);
            if (at < 0) return;
            for (var i = 0; i < list.Count; i++)
                if (i < at && list[i].State is "run" or "wait") list[i] = (list[i].Id, "done", "");
            list[at] = (id, "run", "");
        }
    }

    public static void Done()
    {
        lock (Gate) list = list.Select(x => x.State == "error" ? x : (x.Id, "done", "")).ToList();
    }

    public static void Fail(string why)
    {
        lock (Gate)
        {
            var at = list.FindIndex(x => x.State == "run");
            if (at < 0) at = list.FindIndex(x => x.State == "wait");
            if (at >= 0) list[at] = (list[at].Id, "error", why);
        }
    }

    public static JsonArray Snapshot()
    {
        lock (Gate)
            return new JsonArray(list.Select(x => (JsonNode)new JsonObject { ["id"] = x.Id, ["state"] = x.State, ["why"] = x.Why }).ToArray());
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

    /// <summary>What the browser may see: id, name and type. No server, key, link or password.</summary>
    public static JsonArray Public(JsonObject doc) => new(doc.A("profiles").OfType<JsonObject>()
        .Select(p => (JsonNode)new JsonObject { ["id"] = p.Str("id"), ["name"] = p.Str("name"), ["type"] = p.Str("type") }).ToArray());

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

    /// <summary>`ok os cpu` gives [os, cpu]; `fail reason` names what the server lacks.</summary>
    public static string[] Inspected(string line)
    {
        var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts is ["fail", var why]) throw new NetworkException(why is "os" or "systemd" or "python" or "sudo" or "exists" ? why : "failed");
        if (parts is not ["ok", "debian" or "ubuntu", "amd64" or "arm64" or "armhf"]) throw new NetworkException(parts is ["ok", ..] ? "os" : "failed");
        return parts[1..];
    }
}
