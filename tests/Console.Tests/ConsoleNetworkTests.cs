using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

public class ConsoleNetworkTests
{
    [Fact]
    [Trait("Rule", "CON-357")]
    public void Install_steps_move_in_order_and_a_failure_names_its_step_and_reason()
    {
        NetworkSteps.Start("download", "install", "service", "check");
        Assert.All(NetworkSteps.Snapshot(), x => Assert.Equal("wait", x!["state"]!.GetValue<string>()));
        NetworkSteps.Run("install");
        NetworkSteps.Run("not-a-step");
        var states = () => string.Join(",", NetworkSteps.Snapshot().Select(x => x!["state"]!.GetValue<string>()));
        Assert.Equal("done,run,wait,wait", states());
        NetworkSteps.Fail("systemd");
        Assert.Equal("done,error,wait,wait", states());
        Assert.Equal("systemd", NetworkSteps.Snapshot()[1]!["why"]!.GetValue<string>());
        NetworkSteps.Start("download", "install");
        NetworkSteps.Run("install");
        NetworkSteps.Done();
        Assert.Equal("done,done", states());
    }

    /// <summary>Gives its bytes once, then nothing, like a server that went silent.</summary>
    sealed class SilentStream(byte[] first) : MemoryStream
    {
        bool given;
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (given) await Task.Delay(Timeout.Infinite, cancellationToken);
            given = true;
            first.CopyTo(buffer);
            return first.Length;
        }
    }

    [Fact]
    [Trait("Rule", "CON-426")]
    public void A_silent_download_ends_with_its_own_reason_and_the_running_step_says_its_percent()
    {
        var seen = new List<long>();
        var e = Assert.Throws<NetworkException>(() => NetworkRelease.Read(new SilentStream([1, 2, 3]), 100,
            TimeSpan.FromMilliseconds(200), CancellationToken.None, seen.Add));
        Assert.Equal("stalled", e.Code);
        Assert.Contains("network_stall_timeout", e.Detail);
        Assert.Equal([3L], seen);

        using var whole = new CancellationTokenSource(200);
        e = Assert.Throws<NetworkException>(() => NetworkRelease.Read(new SilentStream([1]), 100, TimeSpan.FromMinutes(5), whole.Token));
        Assert.Equal("timeout", e.Code);

        NetworkSteps.Start("download", "install");
        NetworkSteps.Run("download");
        Assert.Null(NetworkSteps.Snapshot()[0]!["percent"]);
        NetworkSteps.Percent(42);
        Assert.Equal(42, NetworkSteps.Snapshot()[0]!["percent"]!.GetValue<int>());
        NetworkSteps.Run("install");
        Assert.All(NetworkSteps.Snapshot(), x => Assert.Null(x!["percent"]));
    }

    [Fact]
    [Trait("Rule", "CON-338")]
    public void Only_a_supported_outbound_reaches_the_loopback_listener()
    {
        const string id = "12345678-1234-1234-8234-123456789abc";
        var vm = Convert.ToBase64String(Encoding.UTF8.GetBytes($$"""{"add":"example.org","port":"443","id":"{{id}}","net":"ws","tls":"tls"}"""));
        var ss = Convert.ToBase64String("aes-256-gcm:example"u8);
        foreach (var link in new[] { $"vless://{id}@example.org:443?security=tls", "vmess://" + vm,
            "trojan://example@example.org:443", $"ss://{ss}@example.org:443",
            """{"outbounds":[{"protocol":"trojan","settings":{"servers":[{"address":"example.org","port":443,"password":"example"}]}}]}""",
            """{"type":"trojan","server":"example.org","server_port":443,"password":"example","detour":"evil","tls":{"certificate_path":"file"}}""" })
        {
            var config = TunnelProfile.Config(TunnelProfile.Parse(link), 20000);
            Assert.Equal("127.0.0.1", Assert.Single(config["inbounds"]!.AsArray())!["listen"]!.GetValue<string>());
            var outbound = config["outbounds"]!.AsArray()[0]!;
            Assert.Equal("example.org", outbound["server"]!.GetValue<string>());
            Assert.Equal(443, outbound["server_port"]!.GetValue<int>());
            Assert.DoesNotContain("detour", config.ToJsonString());
            Assert.DoesNotContain("certificate_path", config.ToJsonString());
        }
        Assert.Throws<InvalidDataException>(() => TunnelProfile.Parse($"vless://{id}@example.org:443?security=unknown"));
        Assert.Throws<InvalidDataException>(() => TunnelProfile.Parse("""{"type":"direct"}"""));
    }

    [Theory]
    [Trait("Rule", "CON-339")]
    [InlineData("linux", "x64", "linux-amd64.tar.gz")]
    [InlineData("linux", "arm", "linux-armv7.tar.gz")]
    [InlineData("linux", "arm64", "linux-arm64.tar.gz")]
    [InlineData("darwin", "arm64", "darwin-arm64.tar.gz")]
    [InlineData("windows", "arm64", "windows-arm64.zip")]
    [InlineData("windows", "x64", "windows-amd64.zip")]
    public void Release_requires_the_right_platform_and_digest(string os, string cpu, string suffix)
    {
        Assert.Equal(suffix, NetworkRelease.SingBoxAsset(os, cpu));
        var digest = "sha256:" + Convert.ToHexStringLower(SHA256.HashData("archive"u8));
        NetworkRelease.Verify("archive"u8, digest);
        Assert.Throws<InvalidDataException>(() => NetworkRelease.Verify("broken"u8, digest));
        Assert.Throws<InvalidDataException>(() => NetworkRelease.Verify("archive"u8, ""));
    }

    [Fact]
    [Trait("Rule", "CON-341")]
    [Trait("Rule", "CON-359")]
    public void Recovery_tries_again_after_2_5_10_30_then_60_seconds()
    {
        int[] waits = [2, 5, 10, 30, 60];
        var r = new NetworkRecovery();
        Assert.Equal("orange", r.State);  // CON-371: Connecting, no result yet
        Assert.False(r.Record(false, 0, 3, waits));
        Assert.Equal("blocked", r.State); // CON-371: a failed check is never Connected
        Assert.Equal(2, r.Wait(0, 10)); // a miss is checked again soon
        Assert.False(r.Record(false, 2, 3, waits));
        Assert.False(r.Record(false, 4, 3, waits)); // lost: retrying, first try at 6
        Assert.Equal("retrying", r.State);
        Assert.Equal(0, r.Attempt);
        Assert.False(r.Record(false, 5, 3, waits));
        var at = 6d;
        var tries = new List<double>();
        for (var attempt = 1; attempt <= 7; attempt++)
        {
            Assert.True(r.Record(false, at, 3, waits));
            Assert.Equal(attempt, r.Attempt);
            tries.Add(at);
            at += waits[Math.Min(attempt, waits.Length - 1)];
            Assert.False(r.Record(false, at - 0.5, 3, waits));
        }
        Assert.Equal([6d, 11, 21, 51, 111, 171, 231], tries);
        Assert.False(r.Record(true, at, 3, waits));
        Assert.Equal("green", r.State);
        Assert.Equal(0, r.Attempt);
        Assert.Equal(10, r.Wait(at, 10));
    }

    [Fact]
    [Trait("Rule", "CON-359")]
    public void A_slow_check_of_a_program_that_just_started_never_stops_it()
    {
        int[] waits = [2, 5];
        var r = new NetworkRecovery();
        r.Lost(0, waits);
        Assert.True(r.Record(false, 2, 3, waits, 2));        // the first try; the next is due at 7
        Assert.False(r.Record(false, 7.5, 3, waits, 2.1));   // began as the program started, ended after 7
        Assert.Equal(1, r.Attempt);
        Assert.Equal(0.2, r.Wait(7.5, 10));                  // so it is looked at again at once
        Assert.True(r.Record(false, 8, 3, waits, 7.7));
        Assert.False(r.Record(true, 15, 3, waits, 8.1));
        Assert.Equal("green", r.State);
    }

    [Theory]
    [Trait("Rule", "CON-620")]
    [InlineData("API Error: Connection dropped (ECONNRESET). Check the proxy set in https_proxy, then try again.", true)]
    [InlineData("API Error: Connection lost mid-response. The response above may be incomplete.", true)]
    [InlineData("API Error: Unable to connect to API (ConnectionRefused)", true)]
    [InlineData("stream disconnected before completion: error sending request for url (https://chatgpt.com/backend-api/codex/responses)", true)]
    [InlineData("API Error: 500 Internal server error. This is not a network connection error.", false)]
    [InlineData("API Error: 529 Overloaded", false)]
    [InlineData("unexpected status 502 Bad Gateway: connection closed", false)]
    [InlineData("error sending request for url (http://127.0.0.1:11434/v1/responses)", false)]
    [InlineData("You've hit your usage limit · the network is fine", false)]
    [InlineData("Not logged in · Please run /login", false)]
    [InlineData("The model is not supported", false)]
    public void Only_a_lost_connection_cuts_a_turn(string words, bool cut) => Assert.Equal(cut, TextOnly.Cut(words));

    [Fact]
    [Trait("Rule", "CON-359")]
    public void A_sing_box_exit_starts_the_retries_at_once()
    {
        int[] waits = [2, 5];
        var r = new NetworkRecovery();
        Assert.False(r.Record(true, 0, 3, waits));
        r.Lost(1, waits);
        Assert.Equal("retrying", r.State);
        Assert.Equal(2, r.Wait(1, 10));
        Assert.True(r.Record(false, 3, 3, waits));
        Assert.Equal(1, r.Attempt);
        Assert.Equal([2, 5, 10, 30, 60], NetworkRecovery.Waits("2,5,10,30,60"));
        Assert.Throws<ArgumentException>(() => NetworkRecovery.Waits("2,0"));
        Assert.Throws<ArgumentException>(() => NetworkRecovery.Waits(""));
    }

    static string S(JsonNode? n, string key) => n?[key]?.GetValue<string>() ?? "";
    static JsonObject Ob(JsonNode? n, string key) => n?[key] as JsonObject ?? new JsonObject();

    // CON-358: made-up values in the shape of a real Reality XHTTP link; never a real one.
    const string Xhttp = "vless://12345678-1234-1234-8234-123456789abc@xn--mnchen-3ya.example:2?encryption=none&security=reality" +
        "&type=xhttp&mode=auto&path=%2F&host=&flow=&fp=chrome&pbk=AAAAbbbbCCCCddddEEEEffffGGGGhhhhIIIIjjjjKKK&sid=0a1b2c3d" +
        "&sni=www.example.com&spx=%2F0a1b2c3d4e5f&extra=%7B%22mode%22%3A%22auto%22%2C%22xPaddingBytes%22%3A%22100-1000%22%7D" +
        "&x_padding_bytes=100-1000&support-x25519mlkem768=true#%F0%9F%87%A9%F0%9F%87%AA%20Test";

    [Fact]
    [Trait("Rule", "CON-358")]
    public void A_reality_xhttp_link_with_extra_parameters_is_read()
    {
        var o = TunnelProfile.Parse(Xhttp);
        Assert.Equal("vless", S(o, "type"));
        Assert.Equal("xn--mnchen-3ya.example", S(o, "server"));
        Assert.Equal(2, o["server_port"]!.GetValue<int>());
        Assert.False(o.ContainsKey("flow"));
        var tls = Ob(o, "tls");
        Assert.Equal("www.example.com", S(tls, "server_name"));
        Assert.Equal("0a1b2c3d", S(Ob(tls, "reality"), "short_id"));
        Assert.Equal("chrome", S(Ob(tls, "utls"), "fingerprint"));
        var tr = Ob(o, "transport");
        Assert.Equal("xhttp", S(tr, "type"));
        Assert.Equal("/", S(tr, "path"));
        Assert.Equal("auto", S(tr, "mode"));
        Assert.False(tr.ContainsKey("host"));
        // CON-432: what Xray needs is kept, the parameters nothing uses are not
        Assert.Equal("""{"xPaddingBytes":"100-1000"}""", Ob(tr, "extra").ToJsonString());
        Assert.Equal("/0a1b2c3d4e5f", S(Ob(tls, "reality"), "spider_x"));
        foreach (var word in new[] { "x_padding", "mlkem", "encryption" })
            Assert.DoesNotContain(word, o.ToJsonString(), StringComparison.OrdinalIgnoreCase);

        foreach (var (net, type) in new[] { ("ws", "ws"), ("grpc", "grpc"), ("httpupgrade", "httpupgrade"), ("http", "http"), ("quic", "quic"), ("splithttp", "xhttp") })
            Assert.Equal(type, S(Ob(TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=" + net)), "transport"), "type"));
        Assert.False(TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=tcp")).ContainsKey("transport"));
        Assert.Equal("transport", Assert.Throws<NetworkException>(() => TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=kcp"))).Message);
        var json = """{"outbounds":[{"protocol":"vless","settings":{"vnext":[{"address":"example.org","port":443,"users":[{"id":"12345678-1234-1234-8234-123456789abc","flow":""}]}]},"streamSettings":{"network":"xhttp","security":"reality","realitySettings":{"serverName":"www.example.com","publicKey":"k","shortId":"1"},"xhttpSettings":{"path":"/x","host":"cdn.example.com","mode":"packet-up"}}}]}""";
        var tj = Ob(TunnelProfile.Parse(json), "transport");
        Assert.Equal(("xhttp", "/x", "cdn.example.com", "packet-up"), (S(tj, "type"), S(tj, "path"), S(tj, "host"), S(tj, "mode")));
    }

    static string WithExtra(string json, int encoded) =>
        System.Text.RegularExpressions.Regex.Replace(Xhttp, "&extra=[^&]*", "") .Replace("&type=xhttp",
            "&type=xhttp&extra=" + Enumerable.Range(0, encoded).Aggregate(json, (x, _) => Uri.EscapeDataString(x)));

    [Theory]
    [Trait("Rule", "CON-432")]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public void An_extra_encoded_more_than_once_gives_the_same_connection(int encoded)
    {
        const string json = """{"xPaddingBytes":"100-1000","headers":{"X-Test":"50%25 made up"},"noGRPCHeader":true,"scMaxEachPostBytes":1000000}""";
        var tr = Ob(TunnelProfile.Parse(WithExtra(json, encoded)), "transport");
        Assert.Equal(json, Ob(tr, "extra").ToJsonString());
        Assert.False(tr.ContainsKey("host"));
    }

    [Fact]
    [Trait("Rule", "CON-432")]
    public void Only_known_client_options_pass_from_extra()
    {
        const string json = """
            {"host":"other.example.org","mode":"stream-one","path":"/other","unknown":1,"serverMaxHeaderBytes":1,"xPaddingBytes":{"from":1},"noGRPCHeader":"yes",
             "headers":{"Host":"evil.example","X-Bad":"a\r\nB: c","X-Good":"1"},"xmux":{"maxConcurrency":"16-32","file":"/etc/passwd"},
             "downloadSettings":{"address":"down.example.org","port":443,"network":"xhttp","security":"reality","sockopt":{"dialerProxy":"x","interface":"eth9"},
               "realitySettings":{"serverName":"www.example.com","publicKey":"KEY","shortId":"0a","masterKeyLog":"/tmp/keys","fingerprint":"chrome"},
               "tlsSettings":{"certificates":[{"certificateFile":"/etc/ssl/x"}],"allowInsecure":true},
               "xhttpSettings":{"path":"/down","extra":{"xPaddingKey":"k","downloadSettings":{"address":"again.example.org"}}}}}
            """;
        var tr = Ob(TunnelProfile.Parse(WithExtra(json, 2)), "transport");
        Assert.Equal(("/", "auto"), (S(tr, "path"), S(tr, "mode")));   // the link's own, never extra's
        Assert.Equal("""{"headers":{"X-Good":"1"},"xmux":{"maxConcurrency":"16-32"},"downloadSettings":{"network":"xhttp","address":"down.example.org","port":443,"security":"reality","realitySettings":{"serverName":"www.example.com","fingerprint":"chrome","publicKey":"KEY","shortId":"0a"},"xhttpSettings":{"path":"/down","xPaddingKey":"k"}}}""",
            Ob(tr, "extra").ToJsonString());
    }

    [Theory]
    [Trait("Rule", "CON-432")]
    [InlineData("{broken")]
    [InlineData("[1]")]
    [InlineData("\"text\"")]
    [InlineData("""{"xPaddingKey":"a","xPaddingKey":"b"}""")]
    [InlineData("""{"downloadSettings":{"address":"no host","port":1}}""")]
    [InlineData("""{"downloadSettings":{"address":"example.org","port":70000}}""")]
    [InlineData("""{"downloadSettings":{"network":"ws"}}""")]
    public void A_broken_extra_is_refused_by_name(string json)
    {
        var e = Assert.Throws<NetworkException>(() => TunnelProfile.Parse(WithExtra(json, 1)));
        Assert.Equal(("extra", ""), (e.Code, e.Detail));
        // a transport with no `extra` never reads it
        Assert.False(Ob(TunnelProfile.Parse(WithExtra(json, 1).Replace("type=xhttp", "type=ws")), "transport").ContainsKey("extra"));
    }

    [Fact]
    [Trait("Rule", "CON-431")]
    public void The_list_names_the_program_each_connection_needs()
    {
        JsonObject P(string id, string link) => new() { ["id"] = id, ["name"] = id, ["type"] = "v2ray", ["outbound"] = TunnelProfile.Parse(link) };
        var doc = new JsonObject { ["profiles"] = new JsonArray(P("x", Xhttp), P("s", Xhttp.Replace("type=xhttp", "type=splithttp")),
            P("w", Xhttp.Replace("type=xhttp", "type=ws")), new JsonObject { ["id"] = "p", ["name"] = "p", ["type"] = "system" }) };
        Assert.Equal(["xray", "xray", "sing-box", ""], NetworkProfiles.Public(doc).Select(p => S(p, "program")));
    }

    [Fact]
    [Trait("Rule", "CON-431")]
    [Trait("Rule", "CON-432")]
    [Trait("Rule", "CON-435")]
    public void Xray_gets_one_loopback_listener_this_connection_and_dalan_hosts_direct()
    {
        var o = TunnelProfile.Parse(Xhttp.Replace("encryption=none", "encryption=made.up.words&pqv=PQV"));
        Assert.Same(NetworkEngine.Xray, NetworkEngine.Of(new JsonObject { ["type"] = "v2ray", ["outbound"] = o.DeepClone() }));
        Assert.Equal("""
            {"log":{"access":"none","loglevel":"warning"},"inbounds":[{"listen":"127.0.0.1","port":20000,"protocol":"mixed"}],
            "outbounds":[{"tag":"proxy","protocol":"vless","settings":{"address":"xn--mnchen-3ya.example","port":2,
            "id":"12345678-1234-1234-8234-123456789abc","encryption":"made.up.words"},
            "streamSettings":{"network":"xhttp","security":"reality","realitySettings":{"serverName":"www.example.com","fingerprint":"chrome",
            "publicKey":"AAAAbbbbCCCCddddEEEEffffGGGGhhhhIIIIjjjjKKK","shortId":"0a1b2c3d","spiderX":"/0a1b2c3d4e5f","mldsa65Verify":"PQV"},
            "xhttpSettings":{"path":"/","mode":"auto","extra":{"xPaddingBytes":"100-1000"}}}},{"tag":"direct","protocol":"freedom"}],
            "routing":{"rules":[{"domain":["domain:dalanet.ir","domain:dalans.ir"],"outboundTag":"direct"}]}}
            """.Replace("\r", "").Replace("\n", ""), NetworkEngine.Xray.Config(o, 20000, ["dalanet.ir", "dalans.ir"]).ToJsonString());

        var trojan = NetworkEngine.Xray.Config(TunnelProfile.Parse("trojan://pw@example.org:443?type=xhttp&host=cdn.example.org&path=%2Fx&alpn=h2"), 1, null);
        var stream = Ob(trojan["outbounds"]![0], "streamSettings");
        Assert.Equal("""{"address":"example.org","port":443,"password":"pw"}""", trojan["outbounds"]![0]!["settings"]!.ToJsonString());
        Assert.Equal("""{"serverName":"example.org","alpn":["h2"]}""", Ob(stream, "tlsSettings").ToJsonString());
        Assert.Equal("cdn.example.org", S(Ob(stream, "xhttpSettings"), "host"));
        Assert.False(trojan.ContainsKey("routing"));
        // other links stay as they were, with nothing of Xray's
        var ws = TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=ws"));
        Assert.Same(NetworkEngine.SingBox, NetworkEngine.Of(new JsonObject { ["type"] = "v2ray", ["outbound"] = ws.DeepClone() }));
        foreach (var word in new[] { "spider", "extra", "encryption" }) Assert.DoesNotContain(word, ws.ToJsonString());
    }

    [Theory]
    [Trait("Rule", "CON-435")]
    [InlineData("""{"type":"vless","server":"example.org","server_port":443,"uuid":"12345678-1234-1234-8234-123456789abc","flow":"xtls-rprx-vision","tls":{"enabled":true,"server_name":"www.example.com","utls":{"enabled":true,"fingerprint":"chrome"},"reality":{"enabled":true,"public_key":"KEY","short_id":"0a","spider_x":"/s"}},"transport":{"type":"xhttp","path":"/","mode":"auto","extra":{"xPaddingBytes":"100-1000"}}}""",
        """{"address":"example.org","port":443,"id":"12345678-1234-1234-8234-123456789abc","encryption":"none","flow":"xtls-rprx-vision"}""")]
    [InlineData("""{"type":"vmess","server":"example.org","server_port":443,"uuid":"12345678-1234-1234-8234-123456789abc","security":"auto","alter_id":0,"transport":{"type":"xhttp","path":"/"}}""",
        """{"address":"example.org","port":443,"id":"12345678-1234-1234-8234-123456789abc","security":"auto"}""")]
    [InlineData("""{"type":"trojan","server":"example.org","server_port":443,"password":"pw","transport":{"type":"xhttp","path":"/"}}""",
        """{"address":"example.org","port":443,"password":"pw"}""")]
    public void A_connection_saved_by_console_2_206_gets_the_flat_form(string saved, string settings)
    {
        var o = JsonNode.Parse(saved)!.AsObject();
        Assert.Equal(settings, NetworkEngine.Xray.Config(o, 1, null)["outbounds"]![0]!["settings"]!.ToJsonString());
    }

    [Fact]
    [Trait("Rule", "CON-435")]
    public void An_imported_xray_json_may_use_the_flat_form()
    {
        const string stream = """ "streamSettings":{"method":"xhttp","security":"reality","realitySettings":{"serverName":"www.example.com","password":"KEY","shortId":"0a","fingerprint":"chrome"},"xhttpSettings":{"path":"/x"}}""";
        const string flat = """{"outbounds":[{"protocol":"vless","settings":{"address":"example.org","port":443,"id":"12345678-1234-1234-8234-123456789abc","encryption":"made.up.words","flow":""},""" + stream + "}]}";
        const string nested = """{"outbounds":[{"protocol":"vless","settings":{"vnext":[{"address":"example.org","port":443,"users":[{"id":"12345678-1234-1234-8234-123456789abc","encryption":"made.up.words"}]}]},""" + stream + "}]}";
        var o = TunnelProfile.Parse(flat);
        Assert.Equal(TunnelProfile.Parse(nested).ToJsonString(), o.ToJsonString());
        Assert.Equal(("example.org", "made.up.words", "xhttp", "KEY"), (S(o, "server"), S(o, "encryption"), S(Ob(o, "transport"), "type"), S(Ob(Ob(o, "tls"), "reality"), "public_key")));
        var trojan = TunnelProfile.Parse("""{"outbounds":[{"protocol":"trojan","settings":{"address":"example.org","port":443,"password":"pw"}}]}""");
        Assert.Equal(("example.org", "pw"), (S(trojan, "server"), S(trojan, "password")));
    }

    [Fact]
    [Trait("Rule", "CON-432")]
    public void An_imported_xray_json_keeps_its_xhttp_options()
    {
        string Json(string settings) => """{"outbounds":[{"protocol":"vless","settings":{"vnext":[{"address":"example.org","port":443,"users":[{"id":"12345678-1234-1234-8234-123456789abc","encryption":"none"}]}]},"streamSettings":{"network":"splithttp","security":"reality","realitySettings":{"serverName":"www.example.com","publicKey":"k","shortId":"1","spiderX":"/s"},"xhttpSettings":SETTINGS}}]}""".Replace("SETTINGS", settings);
        foreach (var settings in new[] { """{"path":"/x","extra":{"noGRPCHeader":true,"sockopt":{}}}""", """{"path":"/x","noGRPCHeader":true}""" })
        {
            var left = 0;
            var o = TunnelProfile.Parse(Json(settings), dropped: n => left = n);
            Assert.Equal("""{"noGRPCHeader":true}""", Ob(Ob(o, "transport"), "extra").ToJsonString());
            Assert.Equal(settings.Contains("sockopt") ? 1 : 0, left);
            Assert.Equal("/s", S(Ob(Ob(o, "tls"), "reality"), "spider_x"));
        }
    }

    [Theory]
    [Trait("Rule", "CON-433")]
    [InlineData("linux", "x64", "Xray-linux-64.zip")]
    [InlineData("linux", "arm64", "Xray-linux-arm64-v8a.zip")]
    [InlineData("linux", "arm", "Xray-linux-arm32-v7a.zip")]
    [InlineData("darwin", "x64", "Xray-macos-64.zip")]
    [InlineData("darwin", "arm64", "Xray-macos-arm64-v8a.zip")]
    [InlineData("windows", "x64", "Xray-windows-64.zip")]
    [InlineData("windows", "arm64", "Xray-windows-arm64-v8a.zip")]
    [InlineData("windows", "x86", "Xray-windows-32.zip")]
    public void Xray_comes_from_its_own_release_file_for_this_computer(string os, string cpu, string file)
    {
        Assert.Equal(file, NetworkEngine.Xray.Asset(os, cpu, "26.11.9"));
        Assert.Equal("xray", NetworkEngine.Xray.Entry(file, "xray"));
        Assert.Throws<PlatformNotSupportedException>(() => NetworkEngine.Xray.Asset("linux", "s390x", "26.11.9"));
        Assert.Equal("sing-box-1.14.10-linux-amd64.tar.gz", NetworkEngine.SingBox.Asset("linux", "x64", "1.14.10"));
        Assert.Equal("sing-box-1.14.10-linux-amd64/sing-box", NetworkEngine.SingBox.Entry("sing-box-1.14.10-linux-amd64.tar.gz", "sing-box"));
        Assert.Equal(("26.11.9", "", "1.14.10"), (NetworkEngine.Xray.VersionOf("Xray 26.11.9 (Xray, Penetrates Everything.) 1a2b (go1.27 linux/amd64)"),
            NetworkEngine.Xray.VersionOf("sing-box version 1.14.10"), NetworkEngine.SingBox.VersionOf("sing-box version 1.14.10")));
    }

    static byte[] Zip(params (string Name, string Text, int Mode)[] files)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create))
            foreach (var (name, text, mode) in files)
            {
                var entry = zip.CreateEntry(name);
                entry.ExternalAttributes = mode << 16;
                using var data = entry.Open();
                data.Write(Encoding.UTF8.GetBytes(text));
            }
        return stream.ToArray();
    }

    [Fact]
    [Trait("Rule", "CON-433")]
    public void Only_the_one_program_file_is_read_from_the_archive()
    {
        const int file = 0x8000 | 0x1ed, link = 0xa000 | 0x1ff;
        byte[] Read(byte[] archive, long limit = 1000) => NetworkRelease.Extract(archive, true, "xray", limit, CancellationToken.None);
        Assert.Equal("program"u8.ToArray(), Read(Zip(("geoip.dat", "x", file), ("../xray", "evil", file), ("a/xray", "evil", file), ("xray", "program", file))));
        Assert.Throws<InvalidDataException>(() => Read(Zip(("../xray", "evil", file))));
        Assert.Throws<InvalidDataException>(() => Read(Zip(("xray", "/bin/sh", link))));
        Assert.Throws<InvalidDataException>(() => Read(Zip(("xray", "one", file), ("xray", "two", file))));
        Assert.Throws<InvalidDataException>(() => Read(Zip(("xray", new string('x', 1001), file))));
    }

    [Fact]
    [Trait("Rule", "CON-431")]
    [Trait("Rule", "CON-432")]
    public void Xrays_refusal_and_log_lines_hold_nothing_of_the_link()
    {
        var o = TunnelProfile.Parse(WithExtra("""{"headers":{"X-Test":"made-up-header"},"downloadSettings":{"address":"down.example.org","port":443,"security":"tls","tlsSettings":{"serverName":"sni.example.org"},"xhttpSettings":{"path":"/down-path"}}}""", 1));
        var text = "Xray 26.11.9 (Xray)\nA unified platform.\nFailed to start: main: failed to load config files: [stdin:] > infra/conf: invalid \"spiderX\": " +
            "/0a1b2c3d4e5f made-up-header down.example.org sni.example.org /down-path\n";
        Assert.Equal("refused", TunnelProfile.CheckError(text, o));
        var why = TunnelProfile.Refusal(text, o);
        Assert.StartsWith("infra/conf: invalid \"spiderX\"", why);
        foreach (var gone in new[] { "0a1b2c3d4e5f", "made-up-header", "down.example.org", "sni.example.org", "down-path" }) Assert.DoesNotContain(gone, why);
    }

    [Fact]
    [Trait("Rule", "CON-358")]
    public void A_refused_transport_is_named_without_the_link()
    {
        var xhttp = TunnelProfile.Parse(Xhttp);
        var ws = TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=ws"));
        Assert.Equal("transport", TunnelProfile.CheckError("unknown transport type: ws", ws));
        Assert.Equal("refused", TunnelProfile.CheckError("invalid public_key", xhttp));
        Assert.Equal("profile", TunnelProfile.CheckError("", xhttp));
    }

    [Theory]
    [InlineData("\u001b[31mFATAL\u001b[0m[0000] decode config at stdin", "FATAL[0000] decode config at stdin")]
    [InlineData("\u001b[38;5;12mWARN\u001b[0m dns \u001b[1;33mslow\u001b[0m\u001b[K", "WARN dns slow")]
    [InlineData("cut in a code \u001b[3", "cut in a code ")]
    [InlineData("auth pa[31mss", "auth pa[31mss")]   // no escape: part of a password, which the mask must still find
    [InlineData("outbounds[0].transport: unknown [::1]:443", "outbounds[0].transport: unknown [::1]:443")]
    [Trait("Rule", "CON-428")]
    public void Sing_box_words_lose_their_terminal_codes(string text, string plain)
    {
        Assert.Equal(plain, EngineText.Plain(text));
        Assert.Equal("config:FATAL[0000] decode config", EngineText.PlainLogged("config: [31mFATAL [0m[0000] decode config"));   // a line of an earlier version
    }

    [Fact]
    [Trait("Rule", "CON-365")]
    public void A_refusal_names_sing_boxs_reason_without_the_server_id_or_key()
    {
        var o = TunnelProfile.Parse(Xhttp.Replace("type=xhttp", "type=ws"));
        var uuid = S(o, "uuid");
        var text = $"INFO[0000] loading\nFATAL[0000] decode config at stdin: outbounds[0]: parse {uuid} on xn--mnchen-3ya.example:2 key {S(Ob(Ob(o, "tls"), "reality"), "public_key")}";
        var why = TunnelProfile.Refusal(text, o);
        Assert.StartsWith("decode config at stdin: outbounds[0]: parse", why);
        Assert.DoesNotContain(uuid, why);
        Assert.DoesNotContain("xn--mnchen-3ya.example", why);
        Assert.Contains("xn***.example", why);
        Assert.DoesNotContain(S(Ob(Ob(o, "tls"), "reality"), "public_key"), why);
        Assert.DoesNotContain("FATAL", why);
        // the log holds the whole reason, not its first words
        Assert.EndsWith("the end", TunnelProfile.Refusal("Failed to start: " + string.Concat(Enumerable.Repeat("made up words ", 60)) + "the end", o));
    }

    [Fact]
    [Trait("Rule", "CON-365")]
    public void Tcp_with_a_fake_http_header_is_named_as_a_transport_sing_box_cannot_run()
    {
        const string id = "12345678-1234-1234-8234-123456789abc";
        string Vm(string extra) => "vmess://" + Convert.ToBase64String(Encoding.UTF8.GetBytes(
            $$"""{"v":"2","add":"example.org","port":"8080","id":"{{id}}","aid":"0","net":"tcp"{{extra}}}"""));
        var plain = TunnelProfile.Parse(Vm(""","type":"none","tls":"" """.TrimEnd()));
        Assert.Equal(("vmess", "example.org", 8080), (S(plain, "type"), S(plain, "server"), plain["server_port"]!.GetValue<int>()));
        Assert.False(plain.ContainsKey("transport"));
        Assert.Equal("transport", Assert.Throws<NetworkException>(() => TunnelProfile.Parse(Vm(""","type":"http" """.TrimEnd()))).Code);
        Assert.Equal("transport", Assert.Throws<NetworkException>(() => TunnelProfile.Parse($"vless://{id}@example.org:443?type=tcp&headerType=http")).Code);
    }

    [Fact]
    [Trait("Rule", "CON-363")]
    public void The_network_log_masks_hosts_and_secrets_and_turns_over()
    {
        Assert.Equal("ex***.org", NetworkLog.Host("example.org"));
        Assert.Equal("203.0.*.*", NetworkLog.Host("203.0.113.7"));
        var line = NetworkLog.Clean("dial vless://12345678-1234-1234-8234-123456789abc@a.example:443 to 198.51.100.20:443 " +
            "id 12345678-1234-1234-8234-123456789abc key AAAABBBBCCCCDDDDEEEEFFFFGGGG secret-pass shop.example at 14:30:01",
            ["shop.example"], ["secret-pass"]);
        foreach (var gone in new[] { "12345678-1234", "a.example", "198.51.100.20", "AAAABBBBCCCCDDDDEEEEFFFFGGGG", "secret-pass", "shop.example" })
            Assert.DoesNotContain(gone, line);
        Assert.Contains("vless://…", line);
        Assert.Contains("198.51.*.*:443", line);
        Assert.Contains("sh***.example", line);
        Assert.Contains("14:30:01", line);

        var dir = Directory.CreateTempSubdirectory();
        try
        {
            var file = Path.Combine(dir.FullName, "network.log");
            for (var i = 0; i < 200; i++) NetworkLog.Append(file, $"line {i:000} " + new string('x', 40), 1024, 3);
            Assert.True(new FileInfo(file).Length <= 1024);
            Assert.True(File.Exists(file + ".1") && File.Exists(file + ".2"));
            Assert.False(File.Exists(file + ".3"));
            var tail = NetworkLog.Tail(file, 5);
            Assert.Equal(5, tail.Length);
            Assert.StartsWith("line 199", tail[^1]);
        }
        finally { dir.Delete(true); }
    }

    [Fact]
    [Trait("Rule", "CON-367")]
    public void A_server_install_failure_names_its_step_and_error()
    {
        var e = SshFailure.Remote("fail download HTTPError 403");
        Assert.Equal(("remote_download", "HTTPError 403"), (e.Code, e.Detail));
        Assert.Equal("remote_port", SshFailure.Remote("fail port OSError").Code);
        Assert.Equal("remote_failed", SshFailure.Remote("fail other $(rm -rf /)").Code);
        Assert.DoesNotContain("$", SshFailure.Remote("fail other $(rm -rf /)").Detail);
        NetworkSteps.Start("download", "install");
        NetworkSteps.Say("server", "downloaded 12000 KB from github.com, server 203.0.113.7", ["vps.example.org"]);
        NetworkSteps.Fail(e.Code, e.Detail);
        Assert.Equal("downloaded 12000 KB from github.com, server 203.0.*.*", Assert.Single(NetworkSteps.Lines())!.GetValue<string>());
        Assert.Equal("HTTPError 403", NetworkSteps.Snapshot()[0]!["detail"]!.GetValue<string>());
    }

    [Fact]
    [Trait("Rule", "CON-345")]
    public void An_earlier_single_connection_becomes_one_profile_of_the_list()
    {
        var old = JsonNode.Parse("""{"mode":"ssh","v2ray":{"type":"trojan","server":"a.example","server_port":443,"password":"p"},"ssh":{"server":"b.example","user":"root","pem":"secret","outbound":{"type":"vless"}}}""")!.AsObject();
        var moved = NetworkProfiles.Migrate(old);
        var list = moved["profiles"]!.AsArray().Select(p => p!.AsObject()).ToList();
        Assert.Equal(["v2ray", "ssh"], list.Select(p => p["type"]!.GetValue<string>()));
        Assert.Equal(list[1]["id"]!.GetValue<string>(), moved["active"]!.GetValue<string>());
        Assert.Equal("secret", list[1]["pem"]!.GetValue<string>());
        Assert.False(moved.ContainsKey("mode") || moved.ContainsKey("ssh") || moved.ContainsKey("v2ray"));
        Assert.Equal("b.example", list[1]["name"]!.GetValue<string>());
        // the browser sees names and types only
        var shown = NetworkProfiles.Public(moved).ToJsonString();
        Assert.DoesNotContain("secret", shown);
        Assert.DoesNotContain("a.example", shown);
        // a system proxy, and off
        var system = NetworkProfiles.Migrate(JsonNode.Parse("""{"mode":"system"}""")!.AsObject());
        Assert.Equal("system", system["profiles"]![0]!["type"]!.GetValue<string>());
        Assert.Equal("", NetworkProfiles.Migrate(JsonNode.Parse("""{"mode":"off","v2ray":{"type":"trojan"}}""")!.AsObject())["active"]!.GetValue<string>());
        // a list is kept as it is
        Assert.Same(moved, NetworkProfiles.Migrate(moved));
    }

    [Fact]
    [Trait("Rule", "CON-345")]
    public void Dalan_hosts_never_take_the_route()
    {
        var direct = NetworkProfiles.NoProxy("dalanet.ir, dalans.ir,bad host");
        Assert.Equal("localhost,127.0.0.1,::1,dalanet.ir,.dalanet.ir,dalans.ir,.dalans.ir", direct);
    }

    [Theory]
    [Trait("Rule", "CON-347")]
    [InlineData("root@h: Permission denied (publickey,password).", true, "password")]
    [InlineData("Permission denied, please try again.\r\nroot@h: Permission denied (password).", true, "password")]
    [InlineData("root@h: Permission denied (publickey).", false, "key")]
    [InlineData("root@h: Permission denied (publickey).", true, "nopassword")]
    [InlineData("Received disconnect from 1.2.3.4 port 22:2: Too many authentication failures", false, "key")]
    [InlineData("ssh: connect to host h port 22: Connection refused", true, "unreachable")]
    [InlineData("ssh: connect to host h port 22: Connection timed out", false, "unreachable")]
    [InlineData("ssh: Could not resolve hostname h: Name or service not known", true, "unreachable")]
    [InlineData("ssh: connect to host h port 22: No route to host", true, "unreachable")]
    [InlineData("@@@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @@@", true, "hostkey")]
    [InlineData("Host key verification failed.", false, "hostkey")]
    [InlineData("something else", true, "failed")]
    public void Ssh_failures_have_one_clear_reason(string stderr, bool password, string reason)
    {
        Assert.Equal(reason, SshFailure.Reason(stderr.Replace("\\r\\n", "\r\n"), password));
    }

    [Theory]
    [Trait("Rule", "CON-347")]
    [InlineData("ok debian amd64", null)]
    [InlineData("ok ubuntu arm64", null)]
    [InlineData("fail sudo", "sudo")]
    [InlineData("fail os", "os")]
    [InlineData("fail systemd", "systemd")]
    [InlineData("fail python", "python")]
    [InlineData("fail exists", "exists")]
    [InlineData("fail other", "failed")]
    [InlineData("ok centos amd64", "os")]
    [InlineData("ok debian mips", "os")]
    public void The_server_check_names_what_is_missing(string line, string? reason)
    {
        if (reason == null) Assert.Equal(line.Split(' ')[1..], SshFailure.Inspected(line));
        else Assert.Equal(reason, Assert.Throws<NetworkException>(() => SshFailure.Inspected(line)).Code);
    }

    [Fact]
    [Trait("Rule", "CON-368")]
    public void The_public_list_names_each_kind_and_never_the_server()
    {
        var doc = JsonNode.Parse("""
            {"profiles":[
              {"id":"a","name":"Office","type":"v2ray","outbound":{"type":"vless","server":"example.org","server_port":443,"uuid":"12345678-1234-1234-8234-123456789abc"}},
              {"id":"b","name":"Json","type":"v2ray","source":"json","outbound":{"type":"trojan","server":"example.org","server_port":443,"password":"secret"}},
              {"id":"c","name":"Home","type":"ssh","outbound":{"type":"vless","server":"example.org","server_port":443}},
              {"id":"d","name":"Sys","type":"system"},
              {"id":"e","name":"Ss","type":"v2ray","outbound":{"type":"shadowsocks","server":"example.org","server_port":8388}}]}
            """)!.AsObject();
        var list = NetworkProfiles.Public(doc);
        Assert.Equal("vless,json,ssh,system,shadowsocks", string.Join(",", list.Select(p => p!["kind"]!.GetValue<string>())));
        Assert.DoesNotContain("example.org", list.ToJsonString());
        Assert.DoesNotContain("secret", list.ToJsonString());
    }

    [Fact]
    [Trait("Rule", "CON-369")]
    public async Task A_ping_gives_ms_with_its_tone_or_a_short_reason()
    {
        Assert.Equal(("good", "fair", "slow"), (NetworkPing.Tone(120, 300, 800), NetworkPing.Tone(500, 300, 800), NetworkPing.Tone(900, 300, 800)));
        Assert.Equal("timeout", NetworkPing.Reason(new OperationCanceledException()));
        Assert.Equal("refused", NetworkPing.Reason(new System.Net.Sockets.SocketException((int)System.Net.Sockets.SocketError.ConnectionRefused)));
        Assert.Equal("dns", NetworkPing.Reason(new System.Net.Sockets.SocketException((int)System.Net.Sockets.SocketError.HostNotFound)));
        Assert.Equal("unreachable", NetworkPing.Reason(new System.Net.Sockets.SocketException((int)System.Net.Sockets.SocketError.NetworkUnreachable)));
        using var open = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        open.Start();
        var port = ((System.Net.IPEndPoint)open.LocalEndpoint).Port;
        int closed;
        using (var spare = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0))
        {
            spare.Start();
            closed = ((System.Net.IPEndPoint)spare.LocalEndpoint).Port;
        }
        var ids = new[] { "ping-open", "ping-closed", "ping-bad" };
        var run = NetworkPing.Start([new("ping-open", "vless", "127.0.0.1", port), new("ping-closed", "trojan", "127.0.0.1", closed),
            new("ping-bad", "system", "", 0, "system")], 3, 2, 300, 800);
        Assert.All(ids, id => Assert.NotNull(NetworkPing.Snapshot(ids)[id]));
        await run.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
        var result = NetworkPing.Snapshot(ids);
        Assert.Equal("ok", result["ping-open"]!["state"]!.GetValue<string>());
        Assert.True(result["ping-open"]!["ms"]!.GetValue<int>() >= 1);
        Assert.Equal("good", result["ping-open"]!["tone"]!.GetValue<string>());
        Assert.Equal(("fail", "refused"), (result["ping-closed"]!["state"]!.GetValue<string>(), result["ping-closed"]!["why"]!.GetValue<string>()));
        Assert.Equal(("fail", "system"), (result["ping-bad"]!["state"]!.GetValue<string>(), result["ping-bad"]!["why"]!.GetValue<string>()));
        Assert.DoesNotContain("127.0.0.1", result.ToJsonString());
        Assert.Empty(NetworkPing.Snapshot(["other"]));
    }

    /// <summary>A fake local proxy: `answer` gives the reply for a request line, or null to close at once.</summary>
    static (string Address, TcpListenerStop Stop) FakeProxy(Func<string, string?> answer)
    {
        var listener = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        listener.Start();
        var stop = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                System.Net.Sockets.TcpClient client;
                try { client = await listener.AcceptTcpClientAsync(stop.Token); } catch { return; }
                _ = Task.Run(async () =>
                {
                    using (client)
                    {
                        var stream = client.GetStream();
                        var buffer = new byte[4096];
                        var n = await stream.ReadAsync(buffer);
                        var line = Encoding.ASCII.GetString(buffer, 0, n).Split("\r\n")[0];
                        if (answer(line) is { } reply) await stream.WriteAsync(Encoding.ASCII.GetBytes(reply));
                    }
                });
            }
        });
        return ($"http://{listener.LocalEndpoint}", new TcpListenerStop(listener, stop));
    }

    sealed class TcpListenerStop(System.Net.Sockets.TcpListener l, CancellationTokenSource s) : IDisposable
    {
        public void Dispose() { s.Cancel(); l.Stop(); }
    }

    [Fact]
    [Trait("Rule", "CON-371")]
    public void A_sing_box_that_listens_but_carries_nothing_is_never_connected()
    {
        // sing-box is up (the port answers) but the tunnel is dead: every connection closes at once
        var (route, stop) = FakeProxy(_ => null);
        using (stop)
        {
            var r = NetworkCheck.Run(route, "https://www.gstatic.com/generate_204", ["https://api.anthropic.com/"], 3);
            Assert.False(r.Ok);
            Assert.StartsWith("www.gstatic.com: ", r.Why);
            Assert.DoesNotContain("127.0.0.1", r.Why);
        }
        // a CONNECT that is accepted, then nothing passes: TLS cannot start
        var (tunnel, stop2) = FakeProxy(_ => "HTTP/1.1 200 Connection established\r\n\r\n");
        using (stop2) Assert.False(NetworkCheck.Run(tunnel, "https://www.gstatic.com/generate_204", [], 3).Ok);
    }

    [Fact]
    [Trait("Rule", "CON-371")]
    public void The_light_address_alone_is_not_enough_and_any_ai_answer_is()
    {
        var (route, stop) = FakeProxy(line =>
            line.Contains("probe.test") ? "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n" :
            line.Contains("ai-ok.test") ? "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n" : null);
        using (stop)
        {
            var dead = NetworkCheck.Run(route, "http://probe.test/generate_204", ["http://ai-ok.test/", "http://ai-dead.test/"], 3);
            Assert.False(dead.Ok);
            Assert.StartsWith("ai-dead.test: ", dead.Why);
            var ok = NetworkCheck.Run(route, "http://probe.test/generate_204", ["http://ai-ok.test/"], 3);
            Assert.True(ok.Ok, ok.Why);
            Assert.InRange(ok.Ms, 0, 3000);
            Assert.False(NetworkCheck.Run(route, "http://ai-ok.test/", [], 3).Ok); // the light probe needs a 2xx
        }
        Assert.Equal(["https://api.anthropic.com/", "https://chatgpt.com/"], NetworkCheck.Addresses("https://api.anthropic.com/, https://chatgpt.com/"));
        Assert.Empty(NetworkCheck.Addresses(""));
        Assert.Throws<ArgumentException>(() => NetworkCheck.Addresses("http://api.anthropic.com/"));
        Assert.Throws<ArgumentException>(() => NetworkCheck.Addresses("https://user:pw@api.anthropic.com/"));
    }

    [Theory]
    [Trait("Rule", "CON-437")]
    [Trait("Rule", "CON-440")]
    [InlineData("403 Forbidden", "", "access")]
    [InlineData("403 Forbidden", """{"error":{"code":"unsupported_country_region_territory"}}""", "region")]
    [InlineData("451 Unavailable For Legal Reasons", "", "access")]
    [InlineData("405 Method Not Allowed", "", "")]
    [InlineData("401 Unauthorized", "", "")]
    [InlineData("500 Internal Server Error", "", "")]
    public void An_ai_address_that_refuses_the_exit_is_not_connected(string status, string body, string why)
    {
        var (route, stop) = FakeProxy(line => line.Contains("probe.test") ? "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n"
            : $"HTTP/1.1 {status}\r\nContent-Length: {body.Length}\r\n\r\n{body}");
        using (stop)
        {
            var r = NetworkCheck.Run(route, "http://probe.test/generate_204", ["http://ai.test/"], 3);
            Assert.True(r.Ok == (why.Length == 0), $"{status}: connected is {r.Ok}");
            if (why.Length > 0) Assert.Equal($"ai.test: status {status[..3]} ({why})", r.Why);
        }
    }

    [Fact]
    [Trait("Rule", "CON-372")]
    public async Task After_stop_the_address_leads_straight_out()
    {
        var token = TestContext.Current.CancellationToken;
        var (page, stop) = FakeProxy(line => $"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{(line.StartsWith("GET ", StringComparison.Ordinal) ? "ok" : "no")}");
        using (stop)
        using (var proxy = new LoopbackProxy())
        {
            using var http = new HttpClient(new SocketsHttpHandler { Proxy = new System.Net.WebProxy(proxy.Address) }) { Timeout = TimeSpan.FromSeconds(5) };
            async Task<string> Get()
            {
                try { return await http.GetStringAsync(page, token); }
                catch (HttpRequestException) { return "closed"; }
            }
            Assert.Equal("closed", await Get());   // in use but down: closed, never direct
            proxy.Direct = true;
            Assert.Equal("ok", await Get());
            Assert.Equal("ok", await Tunnel(proxy.Address, new Uri(page), token));
            proxy.Direct = false;
            Assert.Equal("closed", await Get());
        }
    }

    /// <summary>What a program does for an https address: CONNECT, then its own bytes. Gives the last two characters.</summary>
    static async Task<string> Tunnel(string proxy, Uri target, CancellationToken token)
    {
        try
        {
            using var tcp = new System.Net.Sockets.TcpClient();
            await tcp.ConnectAsync("127.0.0.1", new Uri(proxy).Port, token);
            var stream = tcp.GetStream();
            await stream.WriteAsync(Encoding.ASCII.GetBytes($"CONNECT {target.Host}:{target.Port} HTTP/1.1\r\nHost: {target.Host}:{target.Port}\r\n\r\n"), token);
            var buffer = new byte[1024];
            var n = await stream.ReadAsync(buffer, token).AsTask().WaitAsync(TimeSpan.FromSeconds(5), token);
            if (!Encoding.ASCII.GetString(buffer, 0, n).StartsWith("HTTP/1.1 200", StringComparison.Ordinal)) return "refused";
            await stream.WriteAsync("GET / HTTP/1.1\r\nHost: x\r\n\r\n"u8.ToArray(), token);
            var text = "";
            while (!text.Contains("\r\n\r\nok") && (n = await stream.ReadAsync(buffer, token).AsTask().WaitAsync(TimeSpan.FromSeconds(5), token)) > 0)
                text += Encoding.ASCII.GetString(buffer, 0, n);
            return text.Length < 2 ? "closed" : text[^2..];
        }
        catch (Exception e) when (e is IOException or System.Net.Sockets.SocketException or TimeoutException) { return "closed"; }
    }

    [Theory]
    [Trait("Rule", "CON-372")]
    [InlineData("socks5")]
    [InlineData("socks4a")]
    public async Task A_socks_system_proxy_still_gives_an_http_address(string scheme)
    {
        // Claude Code has no SOCKS support: the console speaks it in its place
        var token = TestContext.Current.CancellationToken;
        using var listener = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        listener.Start();
        var asked = "";
        _ = Task.Run(async () =>
        {
            using var client = await listener.AcceptTcpClientAsync(token);
            var stream = client.GetStream();
            var buffer = new byte[1024];
            if (scheme == "socks5")
            {
                await stream.ReadExactlyAsync(buffer.AsMemory(0, 3), token);
                await stream.WriteAsync(new byte[] { 5, 0 }, token);
            }
            var n = await stream.ReadAsync(buffer, token);
            asked = Encoding.ASCII.GetString(buffer, 0, n);
            await stream.WriteAsync(scheme == "socks5" ? new byte[] { 5, 0, 0, 1, 0, 0, 0, 0, 0, 0 } : new byte[] { 0, 0x5a, 0, 0, 0, 0, 0, 0 }, token);
            _ = await stream.ReadAsync(buffer, token);
            await stream.WriteAsync("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"u8.ToArray(), token);
        }, token);
        using var proxy = new LoopbackProxy { Target = new Uri($"{scheme}://{listener.LocalEndpoint}") };
        Assert.StartsWith("http://127.0.0.1:", proxy.Address);
        Assert.Equal("ok", await Tunnel(proxy.Address, new Uri("http://ai.test:443"), token));
        Assert.Contains("ai.test", asked);   // the name goes to the proxy: it is never looked up here
    }

    [Fact]
    [Trait("Rule", "CON-369")]
    public async Task A_ping_that_the_system_vpn_answered_shows_no_ms()
    {
        // `anybody` stands for a reserved address: only a VPN that answers for every address accepts it
        using var anybody = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        anybody.Start();
        var nowhere = (System.Net.IPEndPoint)anybody.LocalEndpoint;
        await NetworkPing.Start([new("ping-vpn", "vmess", "127.0.0.1", nowhere.Port)], 3, 1, 300, 800, nowhere)
            .WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
        Assert.Equal("""{"state":"vpn"}""", NetworkPing.Snapshot(["ping-vpn"])["ping-vpn"]!.ToJsonString());
    }

    [Fact]
    [Trait("Rule", "CON-372")]
    public void Dalan_hosts_go_direct_inside_sing_box_too()
    {
        var config = TunnelProfile.Config(TunnelProfile.Parse("trojan://example@example.org:443"), 20000, ["dalanet.ir", "dalans.ir"]);
        var outbounds = config["outbounds"]!.AsArray();
        Assert.Equal("proxy", outbounds[0]!["tag"]!.GetValue<string>());
        Assert.Equal("direct", outbounds[1]!["type"]!.GetValue<string>());
        var rule = Assert.Single(config["route"]!["rules"]!.AsArray())!;
        Assert.Equal(["dalanet.ir", "dalans.ir"], rule["domain_suffix"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Equal("direct", rule["outbound"]!.GetValue<string>());
        Assert.Equal("proxy", config["route"]!["final"]!.GetValue<string>());
        Assert.Contains(".dalans.ir", NetworkProfiles.NoProxy("dalanet.ir,dalans.ir").Split(','));
    }
}
