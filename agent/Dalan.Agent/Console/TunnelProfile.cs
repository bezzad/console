using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

// CON-338. Never pass an imported document through to sing-box. In particular it cannot
// supply listeners, files, DNS, routing, detours, insecure TLS, plugins or management APIs.
// CON-358: a link's parameters that nothing uses are ignored, never refused. CON-432: `extra`, `spx`, `pqv` and
// `encryption` are kept for XHTTP only, which Xray runs.
public static class TunnelProfile
{
    static string Decode(string value)
    {
        var b = Uri.UnescapeDataString(value).Replace('-', '+').Replace('_', '/');
        return Encoding.UTF8.GetString(Convert.FromBase64String(b.PadRight((b.Length + 3) / 4 * 4, '=')));
    }

    static JsonObject Link(string text)
    {
        if (text.StartsWith("vmess://", StringComparison.OrdinalIgnoreCase))
        {
            var vm = J.Obj(Decode(text[8..].Split('#')[0])) ?? throw new InvalidDataException();
            vm["protocol"] = "vmess";
            return vm;
        }
        if (text.StartsWith("ss://", StringComparison.OrdinalIgnoreCase) && !text.Contains('@'))
        {
            var decoded = Decode(text[5..].Split('#')[0].TrimEnd('/'));
            var at = decoded.LastIndexOf('@');
            if (at < 1) throw new InvalidDataException();
            text = "ss://" + Uri.EscapeDataString(decoded[..at]) + decoded[at..];
        }
        var u = new Uri(text, UriKind.Absolute);
        var o = new JsonObject();
        foreach (var pair in u.Query.TrimStart('?').Split('&'))
            if (pair.Split('=', 2) is [var k, var v] && k is "security" or "flow" or "type" or "host" or "path"
                or "fp" or "sni" or "pbk" or "sid" or "serviceName" or "alpn" or "plugin" or "mode" or "headerType"
                or "extra" or "spx" or "pqv" or "encryption")
                o[k] = Uri.UnescapeDataString(v);
        if (o.ContainsKey("plugin")) throw new InvalidDataException();
        o["protocol"] = u.Scheme;
        o["add"] = u.IdnHost;
        o["port"] = (long)u.Port;
        o["net"] = o.Str("type", "tcp");
        var value = Uri.UnescapeDataString(u.UserInfo);
        if (u.Scheme == "ss")
        {
            if (!value.Contains(':')) value = Decode(value);
            if (value.Split(':', 2) is not [var method, var password]) throw new InvalidDataException();
            o["method"] = method;
            o["password"] = password;
        }
        else o[u.Scheme == "trojan" ? "password" : "id"] = value;
        return o;
    }

    static bool Supported(JsonObject p) => p.Str("protocol", p.Str("type")) is "ss" or "shadowsocks" or "vmess" or "vless" or "trojan";

    /// <summary>`extraKb` and `extraDecodes` bound an XHTTP link's `extra` (CON-432); `dropped` hears how many of its
    /// options were left out.</summary>
    public static JsonObject Parse(string input, int extraKb = 16, int extraDecodes = 2, Action<int>? dropped = null)
    {
        var text = input.Trim();
        var src = text.StartsWith('{') ? J.Obj(text) ?? throw new InvalidDataException() : Link(text);
        var o = src.A("outbounds").OfType<JsonObject>().FirstOrDefault(Supported) ?? src;
        if (!Supported(o)) throw new InvalidDataException();
        var protocol = o.Str("protocol", o.Str("type"));
        if (protocol == "ss") protocol = "shadowsocks";
        var settings = o.O("settings");
        // CON-435: Xray's JSON holds the server in a list (its old form) or directly in `settings`
        var server = settings.A("vnext").Concat(settings.A("servers")).OfType<JsonObject>().FirstOrDefault() ??
            (settings.ContainsKey("address") ? settings : o);
        var user = server.A("users").OfType<JsonObject>().FirstOrDefault() ?? server;
        var host = server.Str("address", server.Str("server", server.Str("add")));
        var port = server.Long("server_port", server.Long("port"));
        if (Uri.CheckHostName(host) == UriHostNameType.Unknown || port is < 1 or > 65535) throw new InvalidDataException();
        var result = new JsonObject { ["type"] = protocol, ["server"] = host, ["server_port"] = (int)port };
        if (protocol is "vless" or "vmess")
        {
            if (!Guid.TryParse(user.Str("id", user.Str("uuid")), out var id)) throw new InvalidDataException();
            result["uuid"] = id.ToString();
            if (protocol == "vmess")
            {
                result["security"] = user.Str("scy", user.Str("security", "auto"));
                result["alter_id"] = user.Long("alter_id", user.Long("alterId", user.Long("aid")));
            }
            else if (user.Str("flow").Length > 0) result["flow"] = user.Str("flow");
        }
        else
        {
            if (user.Str("password").Length == 0) throw new InvalidDataException();
            result["password"] = user.Str("password");
            if (protocol == "shadowsocks")
            {
                if (user.Str("method").Length == 0) throw new InvalidDataException();
                result["method"] = user.Str("method");
                return result;
            }
        }

        var stream = o.O("streamSettings");
        var tls = o.O("tls");
        var reality = tls.O("reality");
        var security = stream.Str("security", protocol == "vmess" ? o.Str("tls") : o.Str("security"));
        if (security is not ("" or "none" or "tls" or "reality")) throw new InvalidDataException();
        if (security is "reality" or "tls" || tls.Bool("enabled") || protocol == "trojan")
        {
            var useReality = security == "reality" || reality.Bool("enabled");
            var options = stream.O(useReality ? "realitySettings" : "tlsSettings");
            var sni = options.Str("serverName", tls.Str("server_name", o.Str("sni")));
            var t = new JsonObject { ["enabled"] = true, ["server_name"] = sni.Length > 0 ? sni : host };
            var fp = options.Str("fingerprint", tls.O("utls").Str("fingerprint", o.Str("fp")));
            if (useReality || fp.Length > 0)
                t["utls"] = new JsonObject { ["enabled"] = true, ["fingerprint"] = fp.Length > 0 ? fp : "chrome" };
            if (useReality)
                t["reality"] = new JsonObject
                {
                    ["enabled"] = true, ["public_key"] = options.Str("publicKey", options.Str("password", reality.Str("public_key", o.Str("pbk")))),
                    ["short_id"] = options.Str("shortId", reality.Str("short_id", o.Str("sid")))
                };
            if (o.Str("alpn") is { Length: > 0 } alpn) t["alpn"] = J.Arr(alpn.Split(','));
            else if (tls.Strings("alpn").Count > 0) t["alpn"] = J.Arr(tls.Strings("alpn"));
            result["tls"] = t;
        }
        var transport = o.O("transport");
        var net = stream.Str("method", stream.Str("network", transport.Str("type", o.Str("net"))));
        if (net == "splithttp") net = "xhttp";
        if (net is "ws" or "http" or "httpupgrade" or "grpc" or "xhttp")
        {
            var options = stream.O(net + "Settings");
            if (options.Count == 0 && net == "xhttp") options = stream.O("splithttpSettings");
            var tr = new JsonObject { ["type"] = net };
            if (net == "grpc") tr["service_name"] = options.Str("serviceName", transport.Str("service_name", o.Str("serviceName", o.Str("path"))));
            else
            {
                tr["path"] = options.Str("path", transport.Str("path", o.Str("path", "/")));
                var header = options.O("headers").Str("Host", options.Str("host", transport.O("headers").Str("Host", transport.Str("host", o.Str("host")))));
                if (header.Length > 0)
                {
                    if (net == "ws") tr["headers"] = new JsonObject { ["Host"] = header };
                    else if (net == "http") tr["host"] = J.Arr([header]);
                    else tr["host"] = header;
                }
                if (net == "xhttp" && options.Str("mode", transport.Str("mode", o.Str("mode"))) is { Length: > 0 } mode) tr["mode"] = mode;
            }
            if (net == "xhttp")
            {
                // Xray's JSON may hold the options in `extra` or beside the path; an empty `extra=` is none
                var extra = options["extra"] ?? (options.Count > 0 ? options : o["extra"]);
                if (extra is JsonObject || extra.Text().Length > 0)
                {
                    var known = XrayProfile.Extra(extra!, extraKb, extraDecodes, out var left);
                    if (known.Count > 0) tr["extra"] = known;
                    if (left > 0) dropped?.Invoke(left);
                }
                if (protocol == "vless" && user.Str("encryption") is { Length: > 0 } encryption and not "none") result["encryption"] = encryption;
                if (result.O("tls")["reality"] is JsonObject kept)
                {
                    var given = stream.O("realitySettings");
                    if (given.Str("spiderX", o.Str("spx")) is { Length: > 0 } spider) kept["spider_x"] = spider;
                    if (given.Str("mldsa65Verify", o.Str("pqv")) is { Length: > 0 } verify) kept["mldsa65_verify"] = verify;
                }
            }
            result["transport"] = tr;
        }
        else if (net == "quic") result["transport"] = new JsonObject { ["type"] = "quic" };
        // CON-365: TCP with V2Ray's fake HTTP header has no sing-box form; it would connect and never pass a byte
        else if (o.Str("headerType") == "http" || stream.O("tcpSettings").O("header").Str("type") == "http" ||
                 protocol == "vmess" && o.ContainsKey("add") && o.Str("type") == "http") throw new NetworkException("transport");
        else if (net is not ("" or "tcp" or "raw")) throw new NetworkException("transport");
        return result;
    }

    /// <summary>CON-358, CON-365: the reason a check refused an outbound: a transport the program lacks by name, else
    /// "refused" with its own words (<see cref="Refusal"/>), "profile" when it said nothing.</summary>
    public static string CheckError(string text, JsonObject outbound) =>
        text.Contains("unknown transport type", StringComparison.OrdinalIgnoreCase) ? "transport"
            : Refusal(text, outbound).Length > 0 ? "refused" : "profile";

    /// <summary>CON-365: the program's last error line, without its level prefix, with the server, id, keys and path masked
    /// (CON-363), for the log.</summary>
    public static string Refusal(string text, JsonObject outbound)
    {
        var lines = text.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var line = lines.LastOrDefault(x => x.StartsWith("Failed to start:")) ?? lines.LastOrDefault() ?? "";   // Xray's own form
        line = System.Text.RegularExpressions.Regex.Replace(line,
            @"^((FATAL|ERROR|WARN|INFO)\[\d+\]\s*|Failed to start: (main: failed to load config files: \[stdin:\] > )?)", "");
        var (hosts, secrets) = Private(outbound);
        return NetworkLog.Clean(line, hosts, secrets, NetworkLog.WholeLine);
    }

    /// <summary>CON-363: the parts of an outbound that never reach a log or a page: hosts (masked) and secrets (cut).</summary>
    public static (string[] Hosts, string[] Secrets) Private(JsonObject o)
    {
        var tls = o.O("tls");
        var tr = o.O("transport");
        var (extraHosts, extraSecrets) = XrayProfile.Private(tr.O("extra"));
        string[] hosts = [o.Str("server"), tls.Str("server_name"), tr.Str("host"), tr.O("headers").Str("Host"), .. tr.Strings("host"), .. extraHosts];
        string[] secrets = [o.Str("uuid"), o.Str("password"), tls.O("reality").Str("public_key"), tls.O("reality").Str("short_id"),
            tls.O("reality").Str("spider_x") is { Length: > 1 } spider ? spider : "", tls.O("reality").Str("mldsa65_verify"), o.Str("encryption"),
            tr.Str("path") is { Length: > 1 } path ? path : "", tr.Str("service_name"), .. extraSecrets];
        return (hosts.Where(x => x.Length > 0).ToArray(), secrets.Where(x => x.Length > 0).ToArray());
    }

    /// <summary>CON-363: one safe line about an outbound: its kind, masked host, port, security and transport.</summary>
    public static string Describe(JsonObject o) =>
        $"type={o.Str("type")} host={NetworkLog.Host(o.Str("server"))} port={o.Long("server_port")} " +
        $"tls={(o.O("tls").O("reality").Bool("enabled") ? "reality" : o.O("tls").Bool("enabled") ? "tls" : "none")} " +
        $"transport={o.O("transport").Str("type", "tcp")}";

    /// <summary>CON-363: sing-box writes its warnings and errors to stderr; the console cleans each line into its report.</summary>
    /// CON-372: the outbound is "proxy"; Dalan's own hosts (`direct`) go out direct even if a process ignores NO_PROXY.
    public static JsonObject Config(JsonObject outbound, int port, IReadOnlyList<string>? direct = null)
    {
        var proxy = (JsonObject)outbound.Copy()!;
        proxy["tag"] = "proxy";
        var config = new JsonObject
        {
            ["log"] = new JsonObject { ["level"] = "warn", ["timestamp"] = false },
            ["inbounds"] = new JsonArray(new JsonObject { ["type"] = "mixed", ["listen"] = "127.0.0.1", ["listen_port"] = port }),
            ["outbounds"] = new JsonArray(proxy)
        };
        if (direct is { Count: > 0 })
        {
            config.A("outbounds").Add((JsonNode)new JsonObject { ["type"] = "direct", ["tag"] = "direct" });
            config["route"] = new JsonObject
            {
                ["rules"] = new JsonArray(new JsonObject { ["domain_suffix"] = J.Arr(direct), ["outbound"] = "direct" }),
                ["final"] = "proxy"
            };
        }
        return config;
    }
}
