using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

// CON-340. A pinned OpenSSH session stays open between inspection and approval.
// The only command the installed key can run is a service status check.
// CON-346: the PC's own keys first, with no prompt; the password only when no key is accepted.
// CON-347: OpenSSH's error text stays in memory and becomes one reason; nothing changes before the check passes.
static class NetworkSsh
{
    enum SshAuth { Password, OwnKey, ConsoleKey }

    sealed class SshSession(Process process, Task<string> errors, string? known = null) : IDisposable
    {
        public readonly Process Process = process;
        public readonly Task<string> Errors = errors;
        public void Dispose()
        {
            NetworkEngine.Stop(Process);
            if (known != null) File.Delete(known);
        }
    }

    sealed class Pending(JsonObject target, string owner) : IDisposable
    {
        public readonly JsonObject Target = target;
        public readonly string Owner = owner;
        public string Id = Guid.NewGuid().ToString("N");
        public SshSession? Session;
        public Timer? Expiry;
        public void Dispose()
        {
            Expiry?.Dispose();
            Session?.Dispose();
        }
    }

    static readonly object Gate = new();
    static Pending? pending;

    static void Close()
    {
        var old = pending;
        pending = null;
        old?.Dispose();
    }

    public static JsonObject Step(string action, JsonObject data, Request r)
    {
        lock (Gate)
        {
            var owner = Auth.Csrf(r.Cookie!);
            if (action == "host")
            {
                var host = Scan(data.Str("address"));
                NetworkLog.Write("ssh", $"server key read from {NetworkLog.Host(host.Str("server"))} port {host.Long("ssh_port")}");
                var name = data.Str("name").Trim();
                host["name"] = name.Length is > 0 and <= 40 && !name.Any(char.IsControl) ? name : data.Str("address").Trim();
                Close();
                var p = pending = new Pending(host, owner);
                p.Expiry = new Timer(_ => { lock (Gate) if (pending == p) Close(); }, null,
                    TimeSpan.FromSeconds(Math.Clamp(r.Cfg.Raw.Long("network_confirm", 120), 15, 600)), Timeout.InfiniteTimeSpan);
                return new JsonObject { ["id"] = p.Id, ["fingerprint"] = host.Str("fingerprint") };
            }
            var request = pending;
            if (request == null || request.Owner != owner || request.Id != data.Str("id")) throw new InvalidDataException();
            try
            {
                if (action == "login" && request.Session == null)
                {
                    var password = data.Str("password");
                    data.Remove("password");
                    if (password.Any(c => c is '\r' or '\n' or '\0')) throw new InvalidDataException();
                    var auth = password.Length == 0 ? SshAuth.OwnKey : SshAuth.Password;
                    var session = Connect(request.Target, password, auth);
                    string[] info;
                    try { info = SshFailure.Inspected(Line(session, 12)); }
                    catch (NetworkException e) when (e.Code != "failed") { session.Dispose(); throw; }
                    catch (Exception) { throw Failed(session, auth); }
                    request.Session = session;
                    request.Target["auth"] = auth == SshAuth.OwnKey ? "key" : "password";
                    NetworkLog.Write("ssh", $"signed in by {request.Target.Str("auth")}; server {info[0]} {info[1]}");
                    request.Id = Guid.NewGuid().ToString("N");
                    var port = Math.Clamp(r.Cfg.Raw.Long("network_reality_port", 443), 1, 65535);
                    var sni = r.Cfg.Raw.Str("network_reality_host");
                    if (Uri.CheckHostName(sni) != UriHostNameType.Dns || sni.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-')))
                        throw new InvalidDataException();
                    request.Target["port"] = port;
                    request.Target["sni"] = sni;
                    request.Target["cpu"] = info[1];
                    return new JsonObject { ["id"] = request.Id, ["os"] = info[0], ["port"] = port, ["sni"] = sni, ["auth"] = request.Target.Str("auth") };
                }
                if (action == "cancel") { Close(); return new JsonObject(); }
                if (action != "confirm" || request.Session == null) throw new InvalidDataException();
                var result = Provision(request, r.Cfg);
                Close();
                return result;
            }
            // A rejected password or key may try again on the same pinned server until it expires.
            catch (NetworkException e) when (e.Code is "password" or "key") { throw; }
            catch { Close(); throw; }
        }
    }

    static bool Plain(string host) =>
        host.Length > 0 && !host.StartsWith('-') && host.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or ':');

    static JsonObject Scan(string raw)
    {
        var input = raw.Trim();
        var uri = new Uri(input.StartsWith("ssh://") ? input : "ssh://" + input);
        var alias = uri.IdnHost;
        var user = uri.UserInfo.Length == 0 ? "root" : uri.UserInfo;
        var port = uri.Port == -1 ? 22 : uri.Port;
        if (!Plain(alias) || port < 1 || uri.AbsolutePath is not ("" or "/") || uri.Query.Length != 0 || uri.Fragment.Length != 0 ||
            user.StartsWith('-') || user.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('_' or '-' or '.')))
            throw new InvalidDataException();
        // CON-346: a name of ~/.ssh/config (Host myvps) gives its HostName and Port; nothing connects here.
        var host = alias;
        List<string> resolve = ["ssh", "-G"];
        if (uri.Port != -1) resolve.AddRange(["-p", port.ToString()]);
        if (uri.UserInfo.Length != 0) resolve.AddRange(["-l", user]);
        resolve.AddRange(["--", alias]);
        var lines = (Proc.Run(resolve, 5000) ?? "").Split('\n').Select(l => l.Trim().Split(' ', 2)).Where(l => l.Length == 2).ToList();
        if (lines.FirstOrDefault(l => l[0] == "hostname")?[1] is { } named && Plain(named) && named != alias)
        {
            host = named;
            // an alias of ~/.ssh/config brings its own User unless the address names one
            if (uri.UserInfo.Length == 0 && lines.FirstOrDefault(l => l[0] == "user")?[1] is { } own &&
                !own.StartsWith('-') && own.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-' or '.')) user = own;
        }
        if (lines.FirstOrDefault(l => l[0] == "port")?[1] is { } p && int.TryParse(p, out var n) && n is > 0 and < 65536) port = n;
        var scan = Proc.Run(["ssh-keyscan", "-T", "5", "-t", "ed25519", "-p", port.ToString(), host], 10000);
        var key = scan?.Split('\n').Select(s => s.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .FirstOrDefault(parts => parts is [_, "ssh-ed25519", _])?[2] ?? throw new NetworkException("unreachable");
        var decoded = Convert.FromBase64String(key);
        if (decoded.Length != 51) throw new NetworkException("unreachable");
        return new JsonObject
        {
            ["user"] = user, ["server"] = host, ["alias"] = alias, ["ssh_port"] = (long)port, ["host_key"] = key,
            ["fingerprint"] = "SHA256:" + Convert.ToBase64String(SHA256.HashData(decoded)).TrimEnd('=')
        };
    }

    /// <summary>OpenSSH runs this same file as SSH_ASKPASS: no password in a file, argv or environment. Null when it did not.</summary>
    public static int? AskPass()
    {
        if (Environment.GetEnvironmentVariable("DALAN_SSH_PIPE") is not { } name || !name.StartsWith("dalan-ssh-", StringComparison.Ordinal)) return null;
        try
        {
            using var pipe = new NamedPipeClientStream(".", name, PipeDirection.In, PipeOptions.CurrentUserOnly);
            pipe.Connect(5000);
            using var reader = new StreamReader(pipe);
            System.Console.WriteLine(reader.ReadLine());
            return 0;
        }
        catch (Exception) { return 1; }
    }

    static readonly string[] AgentSockets = ["gcr/ssh", "keyring/ssh", "ssh-agent.socket", "openssh_agent"];
    static readonly string[] AskPassVariables = ["SSH_ASKPASS", "SSH_ASKPASS_REQUIRE", "DISPLAY"];

    /// <summary>CON-346: a service may not have the desktop's agent in its environment; try the usual user sockets.</summary>
    static string? AgentSocket()
    {
        if (Environment.GetEnvironmentVariable("SSH_AUTH_SOCK") is { Length: > 0 } set) return set;
        if (Environment.GetEnvironmentVariable("XDG_RUNTIME_DIR") is not { Length: > 0 } run) return null;
        return AgentSockets.Select(x => Path.Combine(run, x)).FirstOrDefault(File.Exists);
    }

    // OpenSSH's own words, at most 8 KB, kept in memory only to pick a reason (SshFailure.Reason).
    static async Task<string> Collect(Stream stream)
    {
        var buffer = new byte[8192];
        var rest = new byte[4096];
        var used = 0;
        try
        {
            int n;
            while ((n = await (used < buffer.Length ? stream.ReadAsync(buffer.AsMemory(used)) : stream.ReadAsync(rest.AsMemory()))) > 0)
                if (used < buffer.Length) used += n;
        }
        catch (Exception) { /* the process ended */ }
        return Encoding.UTF8.GetString(buffer, 0, used);
    }

    static NetworkException Failed(SshSession session, SshAuth auth)
    {
        try { session.Process.WaitForExit(5000); } catch (Exception) { }
        session.Dispose();
        var words = session.Errors.Wait(2000) ? session.Errors.Result : "";
        return new NetworkException(SshFailure.Reason(words, auth == SshAuth.Password));
    }

    static SshSession Connect(JsonObject target, string secret, SshAuth auth)
    {
        var folder = Paths.Dir(Paths.Runtime);
        var id = "dalan-ssh-" + Guid.NewGuid().ToString("N");
        var known = Path.Combine(folder, id);
        var identity = known + ".pem";
        Process? p = null;
        try
        {
            Paths.WriteAtomic(known, Encoding.ASCII.GetBytes("dalan-network ssh-ed25519 " + target.Str("host_key") + "\n"));
            List<string> args = ["ssh", "-T"];
            // The owner's own config and agent only for the owner's own keys; the console's sessions read neither.
            if (auth != SshAuth.OwnKey) args.AddRange(["-F", "none", "-o", "IdentityAgent=none", "-o", "IdentitiesOnly=yes"]);
            args.AddRange([
                "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=dalan-network", "-o", "HostKeyAlgorithms=ssh-ed25519",
                "-o", $"UserKnownHostsFile=\"{known.Replace('\\', '/')}\"", "-o", "GlobalKnownHostsFile=none",
                "-o", "UpdateHostKeys=no", "-o", "NumberOfPasswordPrompts=1", "-o", "ConnectTimeout=10", "-o", "ClearAllForwardings=yes",
                "-o", "PreferredAuthentications=" + (auth == SshAuth.Password ? "password" : "publickey"),
                "-p", target.Long("ssh_port").ToString(), "-l", target.Str("user")]);
            if (auth == SshAuth.OwnKey)
                args.AddRange(["-o", "BatchMode=yes", "-o", "PasswordAuthentication=no", "-o", "KbdInteractiveAuthentication=no",
                    "-o", "HostName=" + target.Str("server"), target.Str("alias", target.Str("server"))]);
            else
            {
                if (auth == SshAuth.ConsoleKey)
                {
                    Paths.WriteAtomic(identity, Encoding.ASCII.GetBytes(target.Str("pem") + "\n"));
                    args.AddRange(["-i", identity]);
                }
                args.Add(target.Str("server"));
            }
            args.Add(auth == SshAuth.ConsoleKey ? "systemctl is-active dalan-network" : Inspect);
            var psi = Proc.Info(args);
            Accounts.NoClaudeEnv(psi.Environment);
            psi.RedirectStandardOutput = psi.RedirectStandardError = psi.RedirectStandardInput = true;
            psi.StandardInputEncoding = new UTF8Encoding(false);
            if (auth == SshAuth.OwnKey)
            {
                foreach (var k in AskPassVariables) psi.Environment.Remove(k);
                if (AgentSocket() is { } agent) psi.Environment["SSH_AUTH_SOCK"] = agent;
                p = Process.Start(psi)!;
                // No prompt to wait for: the pinned host key stays until the session ends (it holds no secret).
                var own = new SshSession(p, Collect(p.StandardError.BaseStream), known);
                known = "";
                return own;
            }
            psi.Environment["SSH_ASKPASS"] = Environment.ProcessPath;
            psi.Environment["SSH_ASKPASS_REQUIRE"] = "force";
            psi.Environment["DALAN_SSH_PIPE"] = id;
            psi.Environment["DISPLAY"] = ":0";
            using var pipe = new NamedPipeServerStream(id, PipeDirection.Out, 1, PipeTransmissionMode.Byte,
                PipeOptions.CurrentUserOnly | PipeOptions.Asynchronous);
            p = Process.Start(psi)!;
            var session = new SshSession(p, Collect(p.StandardError.BaseStream));
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            var connected = pipe.WaitForConnectionAsync(timeout.Token);
            var exited = p.WaitForExitAsync(timeout.Token);
            if (Task.WhenAny(connected, exited).GetAwaiter().GetResult() == exited) { p = null; throw Failed(session, auth); }
            connected.GetAwaiter().GetResult();
            using (var writer = new StreamWriter(pipe, new UTF8Encoding(false), leaveOpen: true)) writer.WriteLine(secret);
            if (OperatingSystem.IsWindows()) pipe.WaitForPipeDrain();
            return session;
        }
        catch { NetworkEngine.Stop(p); throw; }
        finally { if (known.Length > 0) File.Delete(known); File.Delete(identity); }
    }

    static string Line(SshSession session, long seconds)
    {
        var p = session.Process;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
        var buffer = new char[128];
        for (var i = 0; i < buffer.Length; i++)
        {
            if (p.StandardOutput.ReadAsync(buffer.AsMemory(i, 1), timeout.Token).AsTask().GetAwaiter().GetResult() == 0) break;
            if (buffer[i] == '\n') return new string(buffer, 0, i).Trim();
        }
        throw new InvalidDataException();
    }

    public static void Check(JsonObject target)
    {
        var session = Connect(target, target.Str("passphrase"), SshAuth.ConsoleKey);
        try
        {
            session.Process.StandardInput.Close();
            string line;
            try { line = Line(session, 10); }
            catch (Exception) { throw Failed(session, SshAuth.ConsoleKey); }
            if (line != "active" || !session.Process.WaitForExit(5000) || session.Process.ExitCode != 0) throw new NetworkException("failed");
        }
        finally { session.Dispose(); }
    }

    // OpenSSH wire format for the public part only. The private PEM is encrypted even in runtime/.
    static string NewIdentity(JsonObject target)
    {
        using var rsa = RSA.Create(3072);
        var passphrase = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        target["passphrase"] = passphrase;
        target["pem"] = rsa.ExportEncryptedPkcs8PrivateKeyPem(passphrase,
            new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 200000));
        var pub = rsa.ExportParameters(false);
        using var buffer = new MemoryStream();
        void Field(byte[] bytes)
        {
            Span<byte> size = stackalloc byte[4];
            BinaryPrimitives.WriteInt32BigEndian(size, bytes.Length);
            buffer.Write(size);
            buffer.Write(bytes);
        }
        Field("ssh-rsa"u8.ToArray());
        Field(pub.Exponent!);
        Field([0, .. pub.Modulus!]);
        return Convert.ToBase64String(buffer.ToArray());
    }

    static JsonObject Provision(Pending request, Cfg cfg)
    {
        var target = request.Target;
        var p = request.Session!.Process;
        var id = Guid.NewGuid().ToString();
        var sid = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8));
        var key = NewIdentity(target);
        var limit = Math.Clamp(cfg.Raw.Long("network_download_mb", 128), 1, 512) * 1024 * 1024;
        var timeout = Math.Clamp(cfg.Raw.Long("network_install_timeout", 120), 10, 900);
        var input = p.StandardInput;
        input.NewLine = "\n";
        input.WriteLine("apply");
        input.WriteLine(key);
        input.WriteLine($"cpu, host, port, limit, timeout = '{target.Str("cpu")}', '{target.Str("sni")}', {target.Long("port")}, {limit}, {timeout}");
        input.WriteLine($"uid, sid = '{id}', '{sid}'");
        input.WriteLine(Install);
        input.Close();
        // CON-352, CON-367: the server says which step it is on ("step <name>", fixed names only), what it did ("log
        // <text>", cleaned) or where it failed ("fail <step> <error>"); the key line ends it.
        string pub;
        string[] hosts = [target.Str("server"), target.Str("alias"), target.Str("sni")];
        NetworkLog.Write("ssh", $"install on {NetworkLog.Host(target.Str("server"))} port {target.Long("port")} cpu {target.Str("cpu")}");
        while (true)
        {
            pub = Line(request.Session!, timeout);
            if (pub.StartsWith("step ")) NetworkSteps.Run(pub[5..]);
            else if (pub.StartsWith("log ")) NetworkSteps.Say("server", pub[4..], hosts);
            else if (pub.StartsWith("fail ")) throw SshFailure.Remote(pub);
            else break;
        }
        if (pub.Length != 43 || pub.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')) ||
            !p.WaitForExit(5000) || p.ExitCode != 0) throw new InvalidDataException();
        target["outbound"] = TunnelProfile.Parse(J.Dump(new JsonObject
        {
            ["protocol"] = "vless", ["id"] = id, ["add"] = target.Str("server"), ["port"] = target.Long("port"),
            ["flow"] = "xtls-rprx-vision", ["security"] = "reality", ["pbk"] = pub, ["sid"] = sid, ["sni"] = target.Str("sni")
        }));
        // CON-345: the server joins the list (not yet the route) and keeps the only copy of its key, even if the
        // first status check is interrupted.
        target["id"] = Guid.NewGuid().ToString("N");
        target["type"] = "ssh";
        target.Remove("alias");
        Store.Update(d =>
        {
            var network = d.O("network");
            var list = network.A("profiles");
            list.Add(target.Copy());
            if (!network.ContainsKey("profiles")) network["profiles"] = list;
            if (!d.ContainsKey("network")) d["network"] = network;
        });
        NetworkSteps.Run("check");
        Check(target);
        return target;
    }

    // CON-347: every requirement is checked, and named, before anything is read or changed.
    const string Inspect = """
        set -u
        fail() { printf 'fail %s\n' "$1"; exit 1; }
        . /etc/os-release 2>/dev/null || fail os
        case "${ID:-}" in debian|ubuntu) ;; *) fail os;; esac
        test -d /run/systemd/system || fail systemd
        test "$(systemctl --version 2>/dev/null | awk 'NR==1 {print $2}')" -ge 247 2>/dev/null || fail systemd
        command -v python3 >/dev/null || fail python
        test "$(id -u)" = 0 || sudo -n true 2>/dev/null || fail sudo
        test ! -e /opt/dalan-network || fail exists
        test ! -e /etc/systemd/system/dalan-network.service || fail exists
        test "$(systemctl show -p LoadState --value dalan-network.service)" = not-found || fail exists
        printf 'ok %s %s\n' "$ID" "$(dpkg --print-architecture)"
        set -e
        read -r choice && test "$choice" = apply || exit 1
        read -r pub || exit 1
        if test "$(id -u)" = 0; then python3 -I -; else sudo -n python3 -I -; fi
        umask 077
        mkdir -p "$HOME/.ssh"
        printf '\nrestrict,command="/usr/bin/systemctl is-active dalan-network" ssh-rsa %s dalan-network\n' "$pub" >> "$HOME/.ssh/authorized_keys"
        """;

    // Sent on stdin only after approval. The server fetches its own Linux build and keeps
    // the Reality private key. Only the public half comes back through the SSH channel.
    const string Install = """
        import gzip, hashlib, io, json, os, re, shutil, socket, subprocess, sys, tarfile, urllib.error, urllib.parse, urllib.request
        from pathlib import Path

        # CON-367: each step and what it did go back as fixed lines; an error names its step and its kind only
        stage = 'port'
        def step(name):
            global stage
            stage = name
            print('step ' + name, flush=True)
        def say(text):
            print('log ' + text[:110], flush=True)
        def failed(kind, error, tb):
            detail = kind.__name__ + (' ' + str(error.code) if isinstance(error, urllib.error.HTTPError) else '')
            print('fail ' + stage + ' ' + detail, flush=True)
        sys.excepthook = failed

        def trusted(url):
            u = urllib.parse.urlsplit(url)
            if u.scheme != 'https' or u.netloc not in ('api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'):
                raise ValueError()

        class Official(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, req, fp, code, msg, headers, newurl):
                trusted(newurl)
                return super().redirect_request(req, fp, code, msg, headers, newurl)

        def get(url):
            trusted(url)
            with urllib.request.build_opener(Official()).open(url, timeout=timeout) as r:
                data = r.read(limit + 1)
                if len(data) > limit:
                    raise ValueError()
                return data

        os.umask(0o077)
        with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as probe:
            probe.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
            probe.bind(('::', port))
        say('port %d is free' % port)
        step('download')
        release = json.loads(get('https://api.github.com/repos/SagerNet/sing-box/releases/latest'))
        tag = release['tag_name']
        if not re.fullmatch(r'v[0-9]+\.[0-9]+\.[0-9]+', tag) or release['prerelease'] or release['draft']:
            raise ValueError()
        arch = {'amd64':'amd64', 'arm64':'arm64', 'armhf':'armv7'}[cpu]
        root = 'sing-box-' + tag[1:] + '-linux-' + arch
        name = root + '.tar.gz'
        say('latest sing-box %s for linux-%s' % (tag, arch))
        asset, = [a for a in release['assets'] if a['name'] == name]
        archive = get('https://github.com/SagerNet/sing-box/releases/download/' + tag + '/' + name)
        say('downloaded %d KB from github.com' % (len(archive) // 1024))
        if asset['digest'] != 'sha256:' + hashlib.sha256(archive).hexdigest():
            raise ValueError()
        say('checksum matches the release')
        folder = Path('/opt/dalan-network')
        unit = Path('/etc/systemd/system/dalan-network.service')
        exe, config = folder / 'sing-box', folder / 'config.json'
        step('install')
        folder.mkdir(mode=0o755)
        created = False
        try:
            folder.chmod(0o755)
            with gzip.GzipFile(fileobj=io.BytesIO(archive)) as compressed:
                unpacked = compressed.read(limit + 1)
                if len(unpacked) > limit:
                    raise ValueError()
            with tarfile.open(fileobj=io.BytesIO(unpacked), mode='r:') as tar:
                entry = tar.getmember(root + '/sing-box')
                if not entry.isfile() or entry.size > limit:
                    raise ValueError()
                with tar.extractfile(entry) as f:
                    exe.write_bytes(f.read())
            exe.chmod(0o755)
            if subprocess.check_output([exe, 'version'], text=True).split()[:3] != ['sing-box', 'version', tag[1:]]:
                raise ValueError()
            say('sing-box %s unpacked to /opt/dalan-network' % tag)
            pair = subprocess.check_output([exe, 'generate', 'reality-keypair'], text=True)
            private, public = re.findall(r':\s*([a-zA-Z0-9_-]{43})', pair)
            reality = dict(enabled=True, handshake=dict(server=host, server_port=443), private_key=private, short_id=[sid])
            inbound = dict(type='vless', listen='::', listen_port=port, users=[dict(uuid=uid, flow='xtls-rprx-vision')],
                           tls=dict(enabled=True, server_name=host, reality=reality))
            config.write_text(json.dumps(dict(log=dict(disabled=True), inbounds=[inbound], outbounds=[dict(type='direct')])))
            say('new VLESS Reality keys made on the server')
            subprocess.run([exe, 'check', '-c', config], check=True, stdout=subprocess.DEVNULL)
            say('config checked by sing-box')
            with unit.open('x') as f:
                created = True
                f.write('''[Unit]
        Description=Console network
        After=network-online.target
        [Service]
        DynamicUser=yes
        NoNewPrivileges=yes
        CapabilityBoundingSet=CAP_NET_BIND_SERVICE
        AmbientCapabilities=CAP_NET_BIND_SERVICE
        LoadCredential=profile:/opt/dalan-network/config.json
        ExecStart=/opt/dalan-network/sing-box run -c %d/profile
        Restart=on-failure
        StandardOutput=null
        StandardError=null
        [Install]
        WantedBy=multi-user.target
        ''')
            unit.chmod(0o644)
            step('service')
            subprocess.run(['systemctl', 'daemon-reload'], check=True)
            subprocess.run(['systemctl', 'enable', '--now', unit.name], check=True)
            say('service dalan-network enabled, port %d' % port)
            subprocess.run(['systemctl', 'is-active', '--quiet', unit.name], check=True)
            say('service is active')
            print(public)
        except BaseException:
            if created:
                subprocess.run(['systemctl', 'disable', '--now', unit.name])
                unit.unlink()
                subprocess.run(['systemctl', 'daemon-reload'])
            shutil.rmtree(folder)
            raise
        """;
}
