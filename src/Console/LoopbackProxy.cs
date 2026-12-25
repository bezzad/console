using System.Buffers.Binary;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-372: the one local address Claude and Codex get. It keeps its port for as long as the console runs, and is
/// an HTTP proxy whatever stands behind it (Claude Code has no SOCKS support). While the connection in use is down it is
/// closed; after Stop (<see cref="Direct"/>) it leads straight out, for programs that started on it. No changes to
/// HttpClient.DefaultProxy, process-wide environment or OS routes.</summary>
public sealed partial class LoopbackProxy : IDisposable
{
    readonly TcpListener listener = new(IPAddress.Loopback, 0);
    readonly CancellationTokenSource stop = new();
    volatile Uri? target;
    volatile bool direct;
    public Uri? Target { get => target; set => target = value; }
    public bool Direct { get => direct; set => direct = value; }
    public string Address => $"http://{listener.LocalEndpoint}";

    public LoopbackProxy()
    {
        listener.Start();
        _ = Accept(stop.Token);
    }

    async Task Accept(CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await listener.AcceptTcpClientAsync(token); }
                catch (SocketException) { await Task.Delay(100, token); continue; }   // one bad caller never closes the address
                var to = target;
                if (to != null || direct) _ = Relay(client, to, token);
                else client.Dispose();
            }
        }
        catch (Exception) when (token.IsCancellationRequested) { }
    }

    static async Task Relay(TcpClient client, Uri? target, CancellationToken token)
    {
        using var upstream = new TcpClient();
        using (client)
        try
        {
            var local = client.GetStream();
            if (target == null || target.Scheme.StartsWith("socks"))
            {
                await Open(local, upstream, target, token);
                await Both(local, upstream.GetStream(), token);
                return;
            }
            await upstream.ConnectAsync(target.Host, target.Port, token);
            using var tls = target.Scheme == "https" ? new SslStream(upstream.GetStream()) : null;
            if (tls != null) await tls.AuthenticateAsClientAsync(new SslClientAuthenticationOptions { TargetHost = target.Host }, token);
            await Both(local, tls is null ? upstream.GetStream() : tls, token);
        }
        catch (Exception) { /* closing either half closes the other */ }
    }

    static async Task Both(Stream local, Stream remote, CancellationToken token) =>
        await await Task.WhenAny(local.CopyToAsync(remote, token), remote.CopyToAsync(local, token));

    [GeneratedRegex(@"^(proxy-)?connection:.*\r\n", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex Connection();

    /// <summary>Reads the caller's request and opens its way: to the host itself, or through the SOCKS proxy.</summary>
    static async Task Open(NetworkStream local, TcpClient upstream, Uri? socks, CancellationToken token)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromSeconds(30));
        var buffer = new byte[16384];
        int read = 0, end;
        while ((end = buffer.AsSpan(0, read).IndexOf("\r\n\r\n"u8)) < 0)
        {
            var n = read < buffer.Length ? await local.ReadAsync(buffer.AsMemory(read), limit.Token) : 0;
            if (n == 0) throw new InvalidDataException();
            read += n;
        }
        var head = Encoding.Latin1.GetString(buffer, 0, end + 4);
        var ask = head.Split(' ', 3);
        var tunnel = ask[0] == "CONNECT";
        var to = new Uri(tunnel ? "tcp://" + ask[1] : ask[1]);
        try
        {
            if (socks == null) await upstream.ConnectAsync(to.IdnHost, to.Port, limit.Token);
            else
            {
                await upstream.ConnectAsync(socks.Host, socks.Port, limit.Token);
                await Socks(upstream.GetStream(), socks.Scheme == "socks5", to, limit.Token);
            }
        }
        catch (Exception)
        {
            await local.WriteAsync("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray(), limit.Token);
            throw;
        }
        if (tunnel) await local.WriteAsync("HTTP/1.1 200 Connection established\r\n\r\n"u8.ToArray(), limit.Token);
        // a plain http request goes on as it is (a server takes the whole address too), one per connection: the next may name another host
        else await upstream.GetStream().WriteAsync(Encoding.Latin1.GetBytes(Connection().Replace(head[..^2], "") + "Connection: close\r\n\r\n"), limit.Token);
        await upstream.GetStream().WriteAsync(buffer.AsMemory(end + 4, read - end - 4), limit.Token);
    }

    /// <summary>SOCKS 5 with no sign-in, or 4a. The name goes to the proxy; it is never looked up here.</summary>
    static async Task Socks(NetworkStream stream, bool five, Uri to, CancellationToken token)
    {
        var name = Encoding.ASCII.GetBytes(to.IdnHost);
        var port = new byte[2];
        BinaryPrimitives.WriteUInt16BigEndian(port, (ushort)to.Port);
        var reply = new byte[262];
        async Task<byte> Answer(int length, int at)
        {
            await stream.ReadExactlyAsync(reply.AsMemory(0, length), token);
            return reply[at];
        }
        if (!five)
        {
            await stream.WriteAsync(new byte[] { 4, 1, port[0], port[1], 0, 0, 0, 1, 0 }.Concat(name).Append((byte)0).ToArray(), token);
            if (await Answer(8, 1) != 0x5a) throw new IOException();
            return;
        }
        await stream.WriteAsync(new byte[] { 5, 1, 0 }, token);
        if (await Answer(2, 1) != 0) throw new IOException();
        await stream.WriteAsync(new byte[] { 5, 1, 0, 3, checked((byte)name.Length) }.Concat(name).Concat(port).ToArray(), token);
        if (await Answer(4, 1) != 0) throw new IOException();
        // the rest of the answer is the proxy's own address: IPv4, IPv6 or a name
        await Answer(reply[3] switch { 1 => 4, 4 => 16, _ => await Answer(1, 0) } + 2, 0);
    }

    public void Dispose()
    {
        stop.Cancel();
        listener.Stop();
        stop.Dispose();
    }
}
