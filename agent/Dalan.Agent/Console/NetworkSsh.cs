using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

// CON-340. A pinned OpenSSH session stays open between inspection and approval.
// The only command the installed key can run is a service status check.
static class NetworkSsh
{
    sealed class Pending(JsonObject target, string owner) : IDisposable
    {
        public readonly JsonObject Target = target;
        public readonly string Owner = owner;
        public string Id = Guid.NewGuid().ToString("N");
        public Process? Session;
        public Timer? Expiry;
        public void Dispose()
        {
            Expiry?.Dispose();
            SingBox.Stop(Session);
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
                    if (password.Length == 0 || password.Any(c => c is '\r' or '\n' or '\0')) throw new InvalidDataException();
                    var session = request.Session = Connect(request.Target, password, false);
                    var info = Line(session, 12).Split(' ');
                    if (info is not ["debian" or "ubuntu", "amd64" or "arm64" or "armhf"]) throw new InvalidDataException();
                    request.Id = Guid.NewGuid().ToString("N");
                    var port = Math.Clamp(r.Cfg.Raw.Long("network_reality_port", 443), 1, 65535);
                    var sni = r.Cfg.Raw.Str("network_reality_host");
                    if (Uri.CheckHostName(sni) != UriHostNameType.Dns || sni.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-')))
                        throw new InvalidDataException();
                    request.Target["port"] = port;
                    request.Target["sni"] = sni;
                    request.Target["cpu"] = info[1];
                    return new JsonObject { ["id"] = request.Id, ["os"] = info[0], ["port"] = port, ["sni"] = sni };
                }
                if (action == "cancel") { Close(); return new JsonObject(); }
                if (action != "confirm" || request.Session == null) throw new InvalidDataException();
                var result = Provision(request, r.Cfg);
                Close();
                return result;
            }
            catch { Close(); throw; }
        }
    }

    static JsonObject Scan(string raw)
    {
        var input = raw.Trim();
        var uri = new Uri(input.StartsWith("ssh://") ? input : "ssh://" + input);
        var host = uri.IdnHost;
        var user = uri.UserInfo.Length == 0 ? "root" : uri.UserInfo;
        var port = uri.Port == -1 ? 22 : uri.Port;
        if (host.Length == 0 || host.StartsWith('-') || host.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-' or ':')) ||
            port < 1 || uri.AbsolutePath is not ("" or "/") || uri.Query.Length != 0 || uri.Fragment.Length != 0 ||
            user.StartsWith('-') || user.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('_' or '-' or '.')))
            throw new InvalidDataException();
        var scan = Proc.Run(["ssh-keyscan", "-T", "5", "-t", "ed25519", "-p", port.ToString(), host], 10000);
        var key = scan?.Split('\n').Select(s => s.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .FirstOrDefault(parts => parts is [_, "ssh-ed25519", _])?[2] ?? throw new InvalidDataException();
        var decoded = Convert.FromBase64String(key);
        if (decoded.Length != 51) throw new InvalidDataException();
        return new JsonObject
        {
            ["user"] = user, ["server"] = host, ["ssh_port"] = (long)port, ["host_key"] = key,
            ["fingerprint"] = "SHA256:" + Convert.ToBase64String(SHA256.HashData(decoded)).TrimEnd('=')
        };
    }

    // OpenSSH runs the agent itself as SSH_ASKPASS. No password in a file, argv or environment.
    public static int AskPass(string name)
    {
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

    static Process Connect(JsonObject target, string secret, bool key)
    {
        var folder = Paths.Dir(Paths.Runtime);
        var id = "dalan-ssh-" + Guid.NewGuid().ToString("N");
        var known = Path.Combine(folder, id);
        var identity = known + ".pem";
        Process? p = null;
        try
        {
            Paths.WriteAtomic(known, Encoding.ASCII.GetBytes("dalan-network ssh-ed25519 " + target.Str("host_key") + "\n"));
            var args = new List<string>
            {
                "ssh", "-T", "-F", "none", "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=dalan-network",
                "-o", "HostKeyAlgorithms=ssh-ed25519",
                "-o", $"UserKnownHostsFile=\"{known.Replace('\\', '/')}\"", "-o", "GlobalKnownHostsFile=none",
                "-o", "UpdateHostKeys=no", "-o", "IdentityAgent=none", "-o", "IdentitiesOnly=yes",
                "-o", "NumberOfPasswordPrompts=1", "-o", "ConnectTimeout=10", "-o", "ClearAllForwardings=yes",
                "-o", "PreferredAuthentications=" + (key ? "publickey" : "password"),
                "-p", target.Long("ssh_port").ToString(), "-l", target.Str("user")
            };
            if (key)
            {
                Paths.WriteAtomic(identity, Encoding.ASCII.GetBytes(target.Str("pem") + "\n"));
                args.AddRange(["-i", identity]);
            }
            args.Add(target.Str("server"));
            args.Add(key ? "systemctl is-active dalan-network" : Inspect);
            var psi = Proc.Info(args);
            Accounts.NoClaudeEnv(psi.Environment);
            psi.RedirectStandardOutput = psi.RedirectStandardError = psi.RedirectStandardInput = true;
            psi.StandardInputEncoding = new UTF8Encoding(false);
            psi.Environment["SSH_ASKPASS"] = Environment.ProcessPath;
            psi.Environment["SSH_ASKPASS_REQUIRE"] = "force";
            psi.Environment["DALAN_SSH_PIPE"] = id;
            psi.Environment["DISPLAY"] = ":0";
            using var pipe = new NamedPipeServerStream(id, PipeDirection.Out, 1, PipeTransmissionMode.Byte,
                PipeOptions.CurrentUserOnly | PipeOptions.Asynchronous);
            p = Process.Start(psi)!;
            _ = p.StandardError.BaseStream.CopyToAsync(Stream.Null);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            var connected = pipe.WaitForConnectionAsync(timeout.Token);
            var exited = p.WaitForExitAsync(timeout.Token);
            if (Task.WhenAny(connected, exited).GetAwaiter().GetResult() == exited) throw new InvalidDataException();
            connected.GetAwaiter().GetResult();
            using (var writer = new StreamWriter(pipe, new UTF8Encoding(false), leaveOpen: true)) writer.WriteLine(secret);
            if (OperatingSystem.IsWindows()) pipe.WaitForPipeDrain();
            return p;
        }
        catch { SingBox.Stop(p); throw; }
        finally { File.Delete(known); File.Delete(identity); }
    }

    static string Line(Process p, long seconds)
    {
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
        var p = Connect(target, target.Str("passphrase"), true);
        try
        {
            p.StandardInput.Close();
            if (Line(p, 10) != "active" || !p.WaitForExit(5000) || p.ExitCode != 0) throw new InvalidDataException();
        }
        finally { SingBox.Stop(p); }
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
        var p = request.Session!;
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
        var pub = Line(p, timeout);
        if (pub.Length != 43 || pub.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')) ||
            !p.WaitForExit(5000) || p.ExitCode != 0) throw new InvalidDataException();
        target["outbound"] = TunnelProfile.Parse(J.Dump(new JsonObject
        {
            ["protocol"] = "vless", ["id"] = id, ["add"] = target.Str("server"), ["port"] = target.Long("port"),
            ["flow"] = "xtls-rprx-vision", ["security"] = "reality", ["pbk"] = pub, ["sid"] = sid, ["sni"] = target.Str("sni")
        }));
        // Keep the only copy of the key even if the first status check is interrupted.
        Store.Update(d =>
        {
            var network = d.O("network");
            network["ssh"] = target.Copy();
            if (!d.ContainsKey("network")) d["network"] = network;
        });
        Check(target);
        return target;
    }

    const string Inspect = """
        set -eu
        . /etc/os-release
        case "$ID" in debian|ubuntu) ;; *) exit 1;; esac
        test -d /run/systemd/system
        command -v python3 >/dev/null
        test "$(systemctl --version | awk 'NR==1 {print $2}')" -ge 247
        test ! -e /opt/dalan-network
        test ! -e /etc/systemd/system/dalan-network.service
        test "$(systemctl show -p LoadState --value dalan-network.service)" = not-found
        printf '%s %s\n' "$ID" "$(dpkg --print-architecture)"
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
        import gzip, hashlib, io, json, os, re, shutil, socket, subprocess, tarfile, urllib.parse, urllib.request
        from pathlib import Path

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
        release = json.loads(get('https://api.github.com/repos/SagerNet/sing-box/releases/latest'))
        tag = release['tag_name']
        if not re.fullmatch(r'v[0-9]+\.[0-9]+\.[0-9]+', tag) or release['prerelease'] or release['draft']:
            raise ValueError()
        arch = {'amd64':'amd64', 'arm64':'arm64', 'armhf':'armv7'}[cpu]
        root = 'sing-box-' + tag[1:] + '-linux-' + arch
        name = root + '.tar.gz'
        asset, = [a for a in release['assets'] if a['name'] == name]
        archive = get('https://github.com/SagerNet/sing-box/releases/download/' + tag + '/' + name)
        if asset['digest'] != 'sha256:' + hashlib.sha256(archive).hexdigest():
            raise ValueError()
        folder = Path('/opt/dalan-network')
        unit = Path('/etc/systemd/system/dalan-network.service')
        exe, config = folder / 'sing-box', folder / 'config.json'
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
            pair = subprocess.check_output([exe, 'generate', 'reality-keypair'], text=True)
            private, public = re.findall(r':\s*([a-zA-Z0-9_-]{43})', pair)
            reality = dict(enabled=True, handshake=dict(server=host, server_port=443), private_key=private, short_id=[sid])
            inbound = dict(type='vless', listen='::', listen_port=port, users=[dict(uuid=uid, flow='xtls-rprx-vision')],
                           tls=dict(enabled=True, server_name=host, reality=reality))
            config.write_text(json.dumps(dict(log=dict(disabled=True), inbounds=[inbound], outbounds=[dict(type='direct')])))
            subprocess.run([exe, 'check', '-c', config], check=True, stdout=subprocess.DEVNULL)
            with unit.open('x') as f:
                created = True
                f.write('''[Unit]
        Description=Dalan network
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
            subprocess.run(['systemctl', 'daemon-reload'], check=True)
            subprocess.run(['systemctl', 'enable', '--now', unit.name], check=True)
            subprocess.run(['systemctl', 'is-active', '--quiet', unit.name], check=True)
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
