using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-431, CON-432: an XHTTP connection for Xray. The saved outbound keeps sing-box's shape with the XHTTP
/// parts added; Xray's own config is written from it at each start. A link's `extra` is not trusted: only the client
/// options named here pass, never a listener, a file, a socket option, a dialer or a certificate.</summary>
public static partial class XrayProfile
{
    static readonly string[] Ranges = ["xPaddingBytes", "sessionIDLength", "uplinkChunkSize", "scMaxEachPostBytes", "scMinPostsIntervalMs"];
    static readonly string[] Flags = ["xPaddingObfsMode", "noGRPCHeader"];
    static readonly string[] Words = ["xPaddingKey", "xPaddingHeader", "xPaddingPlacement", "xPaddingMethod", "uplinkHTTPMethod", "sessionIDPlacement",
        "sessionIDKey", "sessionIDTable", "seqPlacement", "seqKey", "uplinkDataPlacement", "uplinkDataKey"];
    static readonly string[] Xmux = ["maxConcurrency", "maxConnections", "cMaxReuseTimes", "hMaxRequestTimes", "hMaxReusableSecs", "hKeepAlivePeriod"];
    static readonly string[] Reality = ["serverName", "fingerprint", "publicKey", "shortId", "mldsa65Verify", "spiderX"];

    [GeneratedRegex(@"^-?\d{1,9}(-\d{1,9})?$")]
    private static partial Regex Range();
    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex Header();

    /// <summary>The options of `extra`: an object, or its JSON text, still URL-encoded at most `decodes` times. `dropped`
    /// counts the options left out. A text that never reads as an object, or is over `kb`, is refused by name only.</summary>
    public static JsonObject Extra(JsonNode node, int kb, int decodes, out int dropped)
    {
        dropped = 0;
        try
        {
            var text = node is JsonObject ? J.Dump(node) : node.Text();
            for (; J.Parse(text) == null && decodes > 0; decodes--) text = Uri.UnescapeDataString(text);
            if (Encoding.UTF8.GetByteCount(text) > kb * 1024 || J.Obj(text) is not { } source) throw new InvalidDataException();
            return Options(source, true, ref dropped);
        }
        catch (Exception) { throw new NetworkException("extra"); }   // never a word of it
    }

    static JsonObject Options(JsonObject source, bool download, ref int dropped)
    {
        var result = new JsonObject();
        foreach (var (key, value) in source)
        {
            // the link's own host, path and mode count, as in Xray
            if (value == null || key is "host" or "path" or "mode" or "extra") continue;
            var kept = key switch
            {
                "headers" => Headers(value as JsonObject, ref dropped),
                "xmux" => Pick(value as JsonObject, Xmux, ref dropped, Number),
                "downloadSettings" when download => Download(value.AsObject(), ref dropped),
                _ when Ranges.Contains(key) => Number(value),
                _ when Flags.Contains(key) => value is JsonValue v && v.TryGetValue(out bool _) ? v.Copy() : null,
                _ when Words.Contains(key) => Word(value),
                _ => null
            };
            if (kept == null) dropped++;
            else result[key] = kept;
        }
        return result;
    }

    static JsonNode? Number(JsonNode value) =>
        value is JsonValue v && (v.TryGetValue(out long _) || v.TryGetValue(out string? s) && Range().IsMatch(s)) ? v.Copy() : null;

    static JsonNode? Word(JsonNode value) => value.Text() is { Length: > 0 and <= 4096 } s && !s.Any(char.IsControl) ? s : null;

    static JsonObject? Pick(JsonObject? source, string[] keys, ref int dropped, Func<JsonNode, JsonNode?> read)
    {
        if (source == null) return null;
        var result = new JsonObject();
        foreach (var (key, value) in source)
            if (value != null && keys.Contains(key) && read(value) is { } kept) result[key] = kept;
            else dropped++;
        return result;
    }

    static JsonObject? Headers(JsonObject? source, ref int dropped)
    {
        if (source == null) return null;
        var names = source.Select(x => x.Key).Where(k => Header().IsMatch(k) && !k.Equals("host", StringComparison.OrdinalIgnoreCase)).ToArray();
        return Pick(source, names, ref dropped, Word);
    }

    /// <summary>The other server of the download half: its address, TLS or Reality client keys and XHTTP options only.</summary>
    static JsonObject Download(JsonObject source, ref int dropped)
    {
        if (source.Str("network", "xhttp") is not ("xhttp" or "splithttp")) throw new InvalidDataException();
        var result = new JsonObject { ["network"] = "xhttp" };
        if (source.ContainsKey("address"))
        {
            if (Uri.CheckHostName(source.Str("address")) == UriHostNameType.Unknown) throw new InvalidDataException();
            result["address"] = source.Str("address");
        }
        if (source.ContainsKey("port"))
        {
            var port = source.Long("port");
            if (port is < 1 or > 65535) throw new InvalidDataException();
            result["port"] = port;
        }
        var security = source.Str("security", "none");
        if (security is not ("none" or "tls" or "reality")) throw new InvalidDataException();
        result["security"] = security;
        if (security == "reality") result["realitySettings"] = Ordered(source.O("realitySettings"), Reality, ref dropped);
        if (security == "tls") result["tlsSettings"] = Ordered(source.O("tlsSettings"), ["serverName", "fingerprint", "alpn"], ref dropped);
        var own = source.ContainsKey("xhttpSettings") ? source.O("xhttpSettings") : source.O("splithttpSettings");
        var settings = new JsonObject();
        foreach (var key in new[] { "host", "path", "mode" })
            if (Word(own.Str(key)) is { } word) settings[key] = word;
        foreach (var (key, value) in Options(own["extra"] as JsonObject ?? own, false, ref dropped)) settings[key] = value.Copy();
        if (settings.Count > 0) result["xhttpSettings"] = settings;
        dropped += source.Count(x => x.Key is not ("address" or "port" or "network" or "security" or "realitySettings" or "tlsSettings" or "xhttpSettings" or "splithttpSettings"));
        return result;
    }

    static JsonObject Ordered(JsonObject source, string[] keys, ref int dropped)
    {
        var kept = Pick(source, keys, ref dropped, x => x is JsonArray list ? J.Arr(list.Select(y => y.Text())) : Word(x))!;
        return new JsonObject(keys.Where(kept.ContainsKey).Select(k => KeyValuePair.Create(k, kept[k].Copy())));
    }

    /// <summary>CON-363: the hosts and secrets inside `extra`, for the masks of the log and the page.</summary>
    public static (IEnumerable<string> Hosts, IEnumerable<string> Secrets) Private(JsonObject extra)
    {
        var down = extra.O("downloadSettings");
        var reality = down.O("realitySettings");
        var xhttp = down.O("xhttpSettings");
        return ([down.Str("address"), reality.Str("serverName"), down.O("tlsSettings").Str("serverName"), xhttp.Str("host")],
            [reality.Str("publicKey"), reality.Str("shortId"), reality.Str("mldsa65Verify"), Path(reality.Str("spiderX")), Path(xhttp.Str("path")),
                .. extra.O("headers").Select(x => x.Value.Text()), .. xhttp.O("headers").Select(x => x.Value.Text())]);
    }

    static string Path(string path) => path.Length > 1 ? path : "";

    /// <summary>The whole config: one listener on 127.0.0.1, this one connection, and Dalan's own hosts (`direct`) direct
    /// (CON-372). The access log would name every visited host, so it is off.</summary>
    public static JsonObject Config(JsonObject o, int port, IReadOnlyList<string>? direct = null)
    {
        var type = o.Str("type");
        var tls = o.O("tls");
        var reality = tls.O("reality");
        var tr = o.O("transport");
        var security = reality.Bool("enabled") ? "reality" : tls.Bool("enabled") ? "tls" : "none";
        var stream = new JsonObject { ["network"] = "xhttp", ["security"] = security };
        if (security != "none")
        {
            var t = new JsonObject { ["serverName"] = tls.Str("server_name") };
            Put(t, "fingerprint", tls.O("utls").Str("fingerprint"));
            if (security == "tls" && tls.Strings("alpn") is { Count: > 0 } alpn) t["alpn"] = J.Arr(alpn);
            if (security == "reality")
            {
                Put(t, "publicKey", reality.Str("public_key"));
                Put(t, "shortId", reality.Str("short_id"));
                Put(t, "spiderX", reality.Str("spider_x"));
                Put(t, "mldsa65Verify", reality.Str("mldsa65_verify"));
            }
            stream[security + "Settings"] = t;
        }
        var xhttp = new JsonObject { ["path"] = tr.Str("path", "/") };
        Put(xhttp, "host", tr.Str("host"));
        Put(xhttp, "mode", tr.Str("mode"));
        if (tr["extra"] is JsonObject extra) xhttp["extra"] = extra.Copy();
        stream["xhttpSettings"] = xhttp;

        var server = new JsonObject { ["address"] = o.Str("server"), ["port"] = o.Long("server_port") };
        if (type == "trojan") server["password"] = o.Str("password");
        else
        {
            var user = new JsonObject { ["id"] = o.Str("uuid") };
            if (type == "vmess") user["security"] = o.Str("security", "auto");
            else
            {
                user["encryption"] = o.Str("encryption", "none");
                Put(user, "flow", o.Str("flow"));
            }
            server["users"] = new JsonArray(user);
        }
        var config = new JsonObject
        {
            ["log"] = new JsonObject { ["access"] = "none", ["loglevel"] = "warning" },
            ["inbounds"] = new JsonArray(new JsonObject { ["listen"] = "127.0.0.1", ["port"] = port, ["protocol"] = "mixed" }),
            ["outbounds"] = new JsonArray(new JsonObject
            {
                ["tag"] = "proxy", ["protocol"] = type,
                ["settings"] = new JsonObject { [type == "trojan" ? "servers" : "vnext"] = new JsonArray(server) },
                ["streamSettings"] = stream
            })
        };
        if (direct is { Count: > 0 })
        {
            config.A("outbounds").Add((JsonNode)new JsonObject { ["tag"] = "direct", ["protocol"] = "freedom" });
            config["routing"] = new JsonObject
            {
                ["rules"] = new JsonArray(new JsonObject { ["type"] = "field", ["domain"] = J.Arr(direct.Select(h => "domain:" + h)), ["outboundTag"] = "direct" })
            };
        }
        return config;
    }

    static void Put(JsonObject o, string key, string value)
    {
        if (value.Length > 0) o[key] = value;
    }
}
