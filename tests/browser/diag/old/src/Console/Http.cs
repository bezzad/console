using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>A tiny HTTP/1.1 server: one request per connection (the Dalan agent pools idle connections, and one this
/// server had dropped failed the next request with a 502), one thread per connection (event streams stay open).</summary>
#pragma warning disable CA1001 // lives as long as the process; Stop() ends the listener
sealed class HttpServer(IPAddress ip, int port, Action<Request> handle, Func<int>? connections = null, Func<int>? seconds = null)
{
    int open;  // CON-503: `connections` at once and `seconds` for a whole call; without them there is no such limit
    readonly TcpListener listener = new(ip, port);
    volatile bool stopped;
    public int Port => ((IPEndPoint)listener.LocalEndpoint).Port;

    public void Start() => listener.Start(64);

    public void Run()
    {
        while (true)
        {
            Socket s;
            try { s = listener.AcceptSocket(); }
            catch (Exception e) when (stopped && e is SocketException or InvalidOperationException) { return; }  // Stop()
            catch (SocketException) { continue; }
            if (Interlocked.Increment(ref open) > (connections?.Invoke() ?? int.MaxValue))
            {
                Interlocked.Decrement(ref open);
                s.Dispose();
                continue;
            }
            new Thread(() =>
            {
                try { Serve(s); }
                finally { Interlocked.Decrement(ref open); }
            }) { IsBackground = true, Name = "http" }.Start();
        }
    }

    public void Stop()
    {
        stopped = true;
        listener.Stop();
    }
#pragma warning restore CA1001

    void Serve(Socket s)
    {
        using var stream = new NetworkStream(s, true);
        s.NoDelay = true;
        // One deadline for the head and the body: a caller that sends a byte now and then has no more time (CON-503).
        using var deadline = seconds == null ? null : new Timer(_ => Cut(s), null, seconds() * 1000, Timeout.Infinite);
        try
        {
            var req = Request.Read(s, stream);
            if (req == null) return;
            req.Deadline = deadline;
            handle(req);
            if (req.Unread) Drain(s);
        }
        catch (IOException) { }
        catch (SocketException) { }
        catch (Exception e)
        {
            Health.Error(seconds == null ? $"http: {e.GetType().Name}: {e.Message}" : $"gateway: {e.GetType().Name}");  // CON-517
        }
    }

    static void Cut(Socket s)
    {
        try { s.Shutdown(SocketShutdown.Both); }
        catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
    }

    /// <summary>The answer came before the body: closing now would reset the line and the caller would lose the answer. So say the
    /// end, and throw away what still comes, for a short time and up to a few hundred KB.</summary>
    static void Drain(Socket s)
    {
        s.Shutdown(SocketShutdown.Send);
        s.ReceiveTimeout = 500;
        var buf = new byte[16 * 1024];
        var until = Environment.TickCount64 + 1000;
        for (var left = 512 * 1024; left > 0 && Environment.TickCount64 < until;)
        {
            var got = s.Receive(buf);
            if (got == 0) return;
            left -= got;
        }
    }
}

sealed class Request
{
    public string Method = "", Target = "", Path = "";
    public Dictionary<string, string> Q = new();
    public readonly Dictionary<string, string> Headers = new(StringComparer.OrdinalIgnoreCase);
    public Socket Socket = null!;
    public Stream Net = null!;
    byte[] rest = [];
    public bool Sent;

    /// <summary>A header that came more than once (<see cref="Headers"/> has the last one).</summary>
    public readonly HashSet<string> Twice = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>The time limit of the call, ended by <see cref="Whole"/>; Unread: answered before the body was read.</summary>
    public Timer? Deadline;
    public bool Unread;

    /// <summary>The call is read: its deadline does not hold for the answer.</summary>
    public void Whole() => Deadline?.Change(Timeout.Infinite, Timeout.Infinite);

    // set by the gate
    public Cfg Cfg = null!;
    public string User = "";
    public double AuthTime;
    public JsonObject? Cookie;

    public string H(string name) => Headers.TryGetValue(name, out var v) ? v : "";
    public string Q1(string key) => Q.TryGetValue(key, out var v) ? v : "";
    public long ContentLength => long.TryParse(H("Content-Length"), out var n) ? n : 0;

    /// <summary>The request line and headers (at most 32 KiB), or null on a bad or empty request.</summary>
    public static Request? Read(Socket s, Stream net)
    {
        s.ReceiveTimeout = 30000;
        var buf = new byte[32 * 1024];
        int n = 0, end;
        while ((end = Find(buf, n)) < 0)
        {
            if (n == buf.Length) return null;
            var got = net.Read(buf, n, buf.Length - n);
            if (got == 0) return null;
            n += got;
        }
        s.ReceiveTimeout = 0;
        var lines = Encoding.Latin1.GetString(buf, 0, end).Split("\r\n");
        var first = lines[0].Split(' ');
        if (first.Length != 3 || !first[2].StartsWith("HTTP/1.")) return null;
        var r = new Request { Method = first[0], Target = first[1], Socket = s, Net = net, rest = buf[(end + 4)..n] };
        foreach (var l in lines.Skip(1))
        {
            var i = l.IndexOf(':');
            if (i <= 0) continue;
            var name = l[..i].Trim();
            if (r.Headers.ContainsKey(name)) r.Twice.Add(name);
            r.Headers[name] = Encoding.UTF8.GetString(Encoding.Latin1.GetBytes(l[(i + 1)..].Trim()));
        }
        var q = r.Target.IndexOf('?');
        r.Path = q < 0 ? r.Target : r.Target[..q];
        if (q >= 0) r.Q = ParseQuery(r.Target[(q + 1)..]);
        return r;
    }

    static int Find(byte[] b, int n)
    {
        for (var i = 3; i < n; i++)
            if (b[i] == '\n' && b[i - 1] == '\r' && b[i - 2] == '\n' && b[i - 3] == '\r') return i - 3;
        return -1;
    }

    public static Dictionary<string, string> ParseQuery(string q)
    {
        var d = new Dictionary<string, string>();
        foreach (var part in q.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var i = part.IndexOf('=');
            string k = Dec(i < 0 ? part : part[..i]), v = i < 0 ? "" : Dec(part[(i + 1)..]);
            if (v.Length > 0) d.TryAdd(k, v);  // like parse_qs: the first value; empty values are left out
        }
        return d;
    }

    static string Dec(string s) => Uri.UnescapeDataString(s.Replace('+', ' '));

    /// <summary>CON-306: copy the body, but give up when no byte comes for `seconds`: a line that dropped (a phone that
    /// lost its network) never holds the request forever. False when it was cut short or went quiet.</summary>
    public bool CopyBody(Stream dst, long n, int seconds)
    {
        var old = Socket.ReceiveTimeout;
        Socket.ReceiveTimeout = seconds * 1000;
        try { return CopyBody(dst, n); }
        catch (IOException) { return false; }  // the timeout: the stream is no longer usable
        finally { try { Socket.ReceiveTimeout = old; } catch (ObjectDisposedException) { } }
    }

    /// <summary>Copy the body (Content-Length bytes) to dst; false when it was cut short.</summary>
    public bool CopyBody(Stream dst, long n)
    {
        var take = (int)Math.Min(rest.Length, n);
        dst.Write(rest, 0, take);
        n -= take;
        var buf = new byte[64 * 1024];
        while (n > 0)
        {
            var got = Net.Read(buf, 0, (int)Math.Min(buf.Length, n));
            if (got == 0) return false;
            dst.Write(buf, 0, got);
            n -= got;
        }
        return true;
    }

    /// <summary>The JSON body (at most `max` bytes), or null.</summary>
    public JsonObject? JsonBody(long max = 64 * 1024)
    {
        var n = ContentLength;
        if (n > max || n < 0) return null;
        var ms = new MemoryStream();
        if (!CopyBody(ms, n)) return null;
        return n == 0 ? new JsonObject() : J.Obj(Encoding.UTF8.GetString(ms.ToArray()));
    }

    // ---- answers -------------------------------------------------------------------------------------------------
    /// <summary>frame-ancestors 'self': only the console's own page may frame it (CON-153, the thread's pane); another
    /// site never can.</summary>
    public const string Csp = "default-src 'self'; manifest-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";

    /// <summary>CON-549: only the answer of the speech worker's script: it may compile WebAssembly and reach the console, nothing else.</summary>
    public const string SpeechCsp = "default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'";

    /// <summary>The policy of this answer.</summary>
    public string Policy = Csp;

    public void Reply(int code, JsonNode body, params (string, string)[] headers) =>
        Reply(code, Encoding.UTF8.GetBytes(J.Dump(body)), "application/json; charset=utf-8", headers);

    public void Error(int code, string why) => Reply(code, new JsonObject { ["error"] = why });

    public void Reply(int code, byte[] body, string ctype, params (string Key, string Value)[] headers)
    {
        var sb = new StringBuilder();
        sb.Append($"HTTP/1.1 {code} {Reason(code)}\r\nContent-Type: {ctype}\r\nContent-Length: {body.Length}\r\n");
        if (!headers.Any(h => h.Key == "Cache-Control")) sb.Append("Cache-Control: no-store\r\n");
        sb.Append("X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n");
        sb.Append($"Content-Security-Policy: {Policy}\r\nConnection: close\r\n");
        foreach (var (k, v) in headers) sb.Append($"{k}: {v}\r\n");
        sb.Append("\r\n");
        Send(Encoding.UTF8.GetBytes(sb.ToString()), Method == "HEAD" ? [] : body);
    }

    public void Redirect(string location, params (string, string)[] headers)
    {
        var sb = new StringBuilder($"HTTP/1.1 303 See Other\r\nLocation: {location}\r\nContent-Length: 0\r\nConnection: close\r\n");
        foreach (var (k, v) in headers) sb.Append($"{k}: {v}\r\n");
        Send(Encoding.UTF8.GetBytes(sb.Append("\r\n").ToString()), []);
    }

    void Send(byte[] head, byte[] body)
    {
        Sent = true;
        Net.Write(head);
        if (body.Length > 0) Net.Write(body);
        Net.Flush();
    }

    static string Reason(int code) => code switch
    {
        200 => "OK", 202 => "Accepted", 303 => "See Other", 304 => "Not Modified", 400 => "Bad Request", 401 => "Unauthorized", 403 => "Forbidden", 404 => "Not Found",
        405 => "Method Not Allowed", 409 => "Conflict", 410 => "Gone", 411 => "Length Required", 413 => "Payload Too Large",
        415 => "Unsupported Media Type", 422 => "Unprocessable Content", 429 => "Too Many Requests", 500 => "Internal Server Error", 503 => "Service Unavailable",
        _ => "Status",
    };

    /// <summary>Start a text/event-stream answer.</summary>
    public Sse Sse()
    {
        Sent = true;
        Net.Write(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-store\r\n" +
                                          "X-Accel-Buffering: no\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"));
        Net.Flush();
        return new Sse(this);
    }
}

/// <summary>An event stream to one page: Send(JSON) is one event, Send(bytes) a terminal chunk (base64), Ping() a
/// keep-alive comment. Closed when a write fails or the page closes its side.</summary>
#pragma warning disable CA1001 // the event is read by other threads after the stream ends; the GC frees it
sealed class Sse
#pragma warning restore CA1001
{
    readonly Request req;
    readonly object gate = new();
    readonly ManualResetEventSlim closed = new();

    public Sse(Request r)
    {
        req = r;
        new Thread(Watch) { IsBackground = true, Name = "sse-watch" }.Start();
    }

    public bool Closed => closed.IsSet;

    /// <summary>The page closed its side (a read returns 0): the stream is over.</summary>
    void Watch()
    {
        var b = new byte[512];
        try { while (req.Socket.Receive(b) > 0) { } }
        catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
        Close();
    }

    public void Close()
    {
        closed.Set();
        try { req.Socket.Shutdown(SocketShutdown.Both); }
        catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
    }

    /// <summary>Wait up to the timeout; true when the stream closed.</summary>
    public bool Wait(TimeSpan t) => closed.Wait(t);

    public bool Send(JsonNode ev) => Write("data: " + J.Dump(ev) + "\n\n");

    public bool Send(byte[] chunk) => Send(new JsonObject { ["t"] = "o", ["b"] = Convert.ToBase64String(chunk) });

    public bool Ping() => Write(": ping\n\n");

    bool Write(string s)
    {
        var data = Encoding.UTF8.GetBytes(s);
        lock (gate)
        {
            if (closed.IsSet) return false;
            try
            {
                req.Net.Write(data);
                req.Net.Flush();
                return true;
            }
            catch (Exception e) when (e is IOException or ObjectDisposedException or SocketException)
            {
                Close();
                return false;
            }
        }
    }
}
