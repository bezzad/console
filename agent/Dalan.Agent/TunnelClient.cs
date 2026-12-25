using System.Buffers;
using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;

namespace Dalan.Agent;

/// <summary>Opens a WebSocket to the server with the access key.</summary>
public delegate Task<WebSocket> WebSocketConnector(Uri address, string key, CancellationToken cancellationToken);

/// <summary>
/// AGT-05 to AGT-08, AGT-12, AGT-13: keeps the sites online. Opens a session, serves it over WebSocket, or by long polling when
/// WebSocket does not work, and starts again after a loss. On stop it ends its session.
/// </summary>
public sealed class TunnelClient(
    HttpClient server, string key, WebSocketConnector connectWebSocket, LocalForwarder local, TextWriter output)
{
    private const int PollSeconds = 30;
    private static readonly TimeSpan MaxWait = TimeSpan.FromSeconds(30);

    /// <summary>The wait before the first new try; it doubles up to 30 seconds (AGT-06).</summary>
    public TimeSpan FirstWait { get; init; } = TimeSpan.FromSeconds(1);

    /// <summary>AGT-16: opens the first site's address in a browser, once per run (null: never). A failure never stops the agent.</summary>
    public Action<string>? OpenBrowser { get; init; }

    private bool _opened;

    /// <summary>SITE-43: the version sent when a session opens.</summary>
    public string Version { get; set; } = AgentVersion.Current;

    /// <summary>AGT-26: called in the background with the server's <c>update</c>, each time a session opens with one.</summary>
    public Func<AgentUpdate, Task>? OnUpdate { get; set; }

    /// <summary>AGT-30: called each time a session opens.</summary>
    public Action<SessionOpened>? OnOnline { get; set; }

    private long _lastRequest = DateTimeOffset.UtcNow.UtcTicks;

    /// <summary>AGT-26: when the last visitor request came (the start, before any).</summary>
    public DateTimeOffset LastRequestAt => new(Interlocked.Read(ref _lastRequest), TimeSpan.Zero);

    /// <summary>SITE-26: "dalan http --login": the server requires Dalan's login on these sites.</summary>
    public bool Login { get; init; }

    /// <summary>How the last connection was served: "websocket" or "polling" (for tests and the status line).</summary>
    public string? Transport { get; private set; }

    /// <summary>AGT-21: a connect that gets no answer in this time fails, so a dropped network never hangs the agent.</summary>
    public static readonly TimeSpan ConnectTimeout = TimeSpan.FromSeconds(20);

    /// <summary>AGT-22: what the agent says once when Dalan cannot be reached.</summary>
    public const string ProxyHint =
        "If a firewall blocks Dalan, put \"proxy\": \"socks5://host:port\" (or http://host:port) in the config file, or set HTTPS_PROXY.";

    public static WebSocketConnector RealWebSocket => RealWebSocketVia(null);

    /// <summary>The real WebSocket; AGT-22: through <paramref name="proxy"/> when set, else the system's proxy.</summary>
    public static WebSocketConnector RealWebSocketVia(IWebProxy? proxy) => async (address, key, cancellationToken) =>
    {
        var socket = new ClientWebSocket();
        socket.Options.SetRequestHeader("Authorization", "Bearer " + key);
        // AGT-21: a ping every 20 s, and a link with no pong for 20 s more is dead: the agent connects again.
        socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
        socket.Options.KeepAliveTimeout = TimeSpan.FromSeconds(20);
        if (proxy is not null) socket.Options.Proxy = proxy;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(ConnectTimeout);
        try
        {
            await socket.ConnectAsync(address, limit.Token);
            return socket;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            socket.Dispose();
            throw new WebSocketException($"no answer in {ConnectTimeout.TotalSeconds:0} s");
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    };

    /// <summary>AGT-20: site name: the headers this computer adds to its visitor requests.</summary>
    public IReadOnlyDictionary<string, KeyValuePair<string, string>[]> AddedHeaders { get; init; } =
        new Dictionary<string, KeyValuePair<string, string>[]>();

    /// <summary>AGT-38: the console site's name and its door: only an open one gets requests, at its own port with its proof.</summary>
    public (string Site, Func<ConsoleProgram.Door?> Door)? Console { get; init; }

    /// <summary>
    /// AGT-24: site name: a handler inside the agent that serves it (the console), with no local port.
    /// Its answer goes through the same forwarder, so parts, streaming and the request line work as for a forwarded site.
    /// </summary>
    public IReadOnlyDictionary<string, HttpMessageHandler> InProcess
    {
        get;
        init
        {
            field = value;
            _inside = value.ToDictionary(site => site.Key.ToLowerInvariant(), site => new LocalForwarder(site.Value));
        }
    } = new Dictionary<string, HttpMessageHandler>();

    private Dictionary<string, LocalForwarder> _inside = [];

    /// <summary>AGT-11: the id of the demo this client keeps, once the server gave it.</summary>
    private string? _demoId;

    /// <summary>AGT-13: the session open now, ended on stop.</summary>
    private string? _session;

    /// <summary>
    /// Keeps the sites online until <paramref name="cancellationToken"/> is cancelled. With <paramref name="demoPort"/> it also
    /// serves a demo (AGT-11): Ctrl+C ends it. A demo that the server ended stops the run with an <see cref="AgentStopException"/>.
    /// </summary>
    public async Task RunAsync(IReadOnlyList<SiteEntry> sites, CancellationToken cancellationToken, int? demoPort = null)
    {
        await KeepOnlineAsync(sites, demoPort, cancellationToken);
        if (_session is not null) await EndSessionAsync(_session);
        if (_demoId is not null) await EndDemoAsync();
    }

    private async Task KeepOnlineAsync(IReadOnlyList<SiteEntry> sites, int? demoPort, CancellationToken cancellationToken)
    {
        var ports = sites.ToDictionary(s => s.Name.ToLowerInvariant(), s => s.Port);
        var wait = FirstWait;
        var first = true;
        var lost = false;
        var hinted = false;
        while (!cancellationToken.IsCancellationRequested)
        {
            try
            {
                var session = await OpenAsync(sites, demoPort is null ? null : _demoId ?? "new", cancellationToken);
                _session = session.Session;
                wait = FirstWait;
                if (session.Demo is { } demo && demoPort is { } port)
                {
                    _demoId = demo.Id;
                    ports[$"demo:{demo.Id}"] = port;
                }

                if (first) PrintSites(session, sites, demoPort);
                OnOnline?.Invoke(session);
                if (session.Update is { } update && OnUpdate is { } onUpdate) _ = Task.Run(() => onUpdate(update), cancellationToken);
                else if (lost) output.WriteLine("Online again."); // AGT-21: the log says when the sites are back.
                first = false;
                lost = false;
                await ServeAsync(session, ports, cancellationToken);
                output.WriteLine("Connection to Dalan ended. Connecting again...");
                lost = true;
            }
            catch (Exception exception) when (cancellationToken.IsCancellationRequested && exception is OperationCanceledException
                or HttpRequestException or WebSocketException or IOException)
            {
                return; // Ctrl+C.
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException
                or WebSocketException or IOException or TaskCanceledException or JsonException)
            {
                output.WriteLine($"Cannot reach Dalan ({exception.Message}). Trying again in {wait.TotalSeconds:0} s.");
                lost = true;
                if (!hinted) output.WriteLine(ProxyHint);
                hinted = true;
            }

            try
            {
                await Task.Delay(wait, cancellationToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }

            wait = wait * 2 < MaxWait ? wait * 2 : MaxWait;
        }
    }

    private async Task<SessionOpened> OpenAsync(IReadOnlyList<SiteEntry> sites, string? demo, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/tunnel/sessions")
        {
            Content = JsonContent.Create(new OpenSession([.. sites.Select(s => s.Name)], demo, Login ? true : null, Version, Locks(sites)),
                AgentJson.Default.OpenSession),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        using var response = await server.SendAsync(request, cancellationToken);
        if (response.IsSuccessStatusCode)
            return await response.Content.ReadFromJsonAsync(AgentJson.Default.SessionOpened, cancellationToken)
                ?? throw new JsonException("empty answer");

        // AGT-06: a refused key or name is for the user to fix; trying again does not help.
        if (response.StatusCode is HttpStatusCode.Unauthorized)
            throw new AgentStopException("Dalan did not accept your key. Make a new one in \"My apps\" and run \"dalan login <key>\".");
        // AGT-26: too old for the server; under the launcher the agent updates at once.
        if (response.StatusCode is HttpStatusCode.UpgradeRequired)
        {
            var required = await ErrorAsync(response, cancellationToken);
            throw new UpdateRequiredException(required?.Message ?? "Dalan needs a newer agent.", TimeSpan.FromSeconds(required?.HealthSeconds ?? 0));
        }
        if ((int)response.StatusCode is >= 400 and < 500)
            throw new AgentStopException(await MessageAsync(response, cancellationToken));
        throw new HttpRequestException($"server answered {(int)response.StatusCode}");
    }

    /// <summary>SITE-62, AGT-35: the tunnel token of each locked console site; null when none is locked.</summary>
    public static Dictionary<string, string>? Locks(IReadOnlyList<SiteEntry> sites)
    {
        var locks = sites.Where(s => s.Lock is { Length: > 0 }).ToDictionary(s => s.Name, s => s.Lock!, StringComparer.Ordinal);
        return locks.Count > 0 ? locks : null;
    }

    private static async Task<string> MessageAsync(HttpResponseMessage response, CancellationToken cancellationToken) =>
        (await ErrorAsync(response, cancellationToken))?.Message ?? $"Dalan refused ({(int)response.StatusCode}).";

    private static async Task<ServerError?> ErrorAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            return await response.Content.ReadFromJsonAsync(AgentJson.Default.ServerError, cancellationToken);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private void PrintSites(SessionOpened session, IReadOnlyList<SiteEntry> sites, int? demoPort)
    {
        if (session.Demo is { } demo)
        {
            output.WriteLine($"Demo: {demo.Url}  ->  http://localhost:{demoPort}");
            output.WriteLine($"It ends at {demo.ExpiresAt.ToUniversalTime().ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)} UTC.");
            output.WriteLine("A demo is for tests: do not use real accounts or secrets in it");
        }

        foreach (var site in session.Sites)
        {
            var port = sites.First(s => string.Equals(s.Name, site.Name, StringComparison.OrdinalIgnoreCase)).Port;
            output.WriteLine($"Online: {site.Url}  ->  http://localhost:{port}");
        }

        if (Login) output.WriteLine("Visitors log in with Dalan first; your app gets X-Dalan-User and X-Dalan-Name.");
        if (session.Update is { } update)
            output.WriteLine($"A new version of the agent is out: {update.Version}. Install it with the same command you installed this one.");
        output.WriteLine(_demoId is null ? "Press Ctrl+C to stop." : "Press Ctrl+C to stop and end the demo.");

        // AGT-16: the first time only, never again after a reconnect.
        if (!_opened && OpenBrowser is { } open && session.Sites.Length > 0)
        {
            _opened = true;
            try
            {
                open(session.Sites[0].Url);
            }
            catch (Exception)
            {
                // The site is online; a browser that does not open is only a missing convenience.
            }
        }
    }

    /// <summary>
    /// AGT-15: one line per site of the key's builder: name, address, online or offline. AGT-23: with <paramref name="served"/>
    /// (the sites of this computer's config file), a site this computer does not serve says how to serve it here.
    /// </summary>
    public static async Task<string> StatusAsync(HttpClient server, string key, IReadOnlyCollection<string>? served = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/sites");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        try
        {
            using var response = await server.SendAsync(request);
            if (!response.IsSuccessStatusCode) return await MessageAsync(response, CancellationToken.None);
            var mine = await response.Content.ReadFromJsonAsync(AgentJson.Default.MySites);
            if (mine is null || mine.Sites.Length == 0) return "No site yet. Run: dalan http <port> --name <name>";
            return string.Join(Environment.NewLine, mine.Sites.Select(site => $"{site.Name}  {site.Url}  {(site.Online ? "online" : "offline")}"
                + (served is not null && !served.Contains(site.Name, StringComparer.OrdinalIgnoreCase)
                    ? $"  (not on this computer: dalan http <port> --name {site.Name})"
                    : "")));
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or JsonException)
        {
            return $"Cannot reach Dalan ({exception.Message}).{Environment.NewLine}{ProxyHint}";
        }
    }

    /// <summary>AGT-13: visitors get the offline page at once. The session ends by idle time anyway, so a failure is only said.</summary>
    private async Task EndSessionAsync(string session)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/tunnel/sessions/{session}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            using var _ = await server.SendAsync(request, limit.Token);
            output.WriteLine("Stopped. The site is offline now.");
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            output.WriteLine($"Stopped. Could not tell Dalan ({exception.Message}); the site shows offline in a minute.");
        }
    }

    /// <summary>AGT-11: asks the server to end the demo. The demo ends by its time anyway, so a failure is only said.</summary>
    private async Task EndDemoAsync()
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/tunnel/demos/{_demoId}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            using var response = await server.SendAsync(request, limit.Token);
            output.WriteLine(response.IsSuccessStatusCode ? "Demo ended." : $"Could not end the demo ({(int)response.StatusCode}); it ends by its time.");
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            output.WriteLine($"Could not end the demo ({exception.Message}); it ends by its time.");
        }
    }

    /// <summary>AGT-05: WebSocket first; when it cannot be opened, long polling on the same session.</summary>
    private async Task ServeAsync(SessionOpened session, Dictionary<string, int> ports, CancellationToken cancellationToken)
    {
        var limits = new Limits(session.MaxBodyMb * 1024L * 1024L, session.StreamChunkKb * 1024, session.StreamWindow);
        WebSocket socket;
        try
        {
            socket = await connectWebSocket(WebSocketAddress(session.Session), key, cancellationToken);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is WebSocketException
            or HttpRequestException or IOException or InvalidOperationException)
        {
            if (Transport != "polling") output.WriteLine("WebSocket does not work on this network; using long polling.");
            Transport = "polling";
            await PollAsync(session.Session, ports, limits, cancellationToken);
            return;
        }

        Transport = "websocket";
        using (socket) await WebSocketAsync(socket, ports, limits, cancellationToken);
    }

    private Uri WebSocketAddress(string session)
    {
        var builder = new UriBuilder(new Uri(server.BaseAddress!, $"/api/tunnel/sessions/{session}/ws"));
        builder.Scheme = builder.Scheme == "https" ? "wss" : "ws";
        return builder.Uri;
    }

    private async Task WebSocketAsync(WebSocket socket, Dictionary<string, int> ports, Limits limits, CancellationToken cancellationToken)
    {
        using var sending = new SemaphoreSlim(1);
        var flows = new ConcurrentDictionary<long, Flow>();
        var buffer = new ArrayBufferWriter<byte>();
        while (socket.State == WebSocketState.Open)
        {
            buffer.ResetWrittenCount();
            ValueWebSocketReceiveResult result;
            do
            {
                result = await socket.ReceiveAsync(buffer.GetMemory(64 * 1024), cancellationToken);
                if (result.MessageType == WebSocketMessageType.Close) return;
                buffer.Advance(result.Count);
            }
            while (!result.EndOfMessage);

            var request = JsonSerializer.Deserialize(buffer.WrittenSpan, AgentJson.Default.TunnelRequest);
            if (request is null) continue;
            // AGT-12: the server wrote a part, or the visitor is gone.
            if (request.Ack == true || request.Cancel == true)
            {
                if (flows.TryGetValue(request.Id, out var known))
                {
                    if (request.Cancel == true) known.Stop();
                    else known.Ack();
                }

                continue;
            }

            var flow = new Flow(limits.Window, cancellationToken);
            flows[request.Id] = flow;
            // AGT-08: each request on its own, so a slow one does not hold the others.
            _ = Task.Run(async () =>
            {
                try
                {
                    await HandleAsync(request, ports, limits, async (message, isPart, token) =>
                    {
                        if (isPart) await flow.Credits.WaitAsync(token);
                        var bytes = JsonSerializer.SerializeToUtf8Bytes(message, AgentJson.Default.TunnelResponse);
                        await sending.WaitAsync(token);
                        try
                        {
                            await socket.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, token);
                        }
                        finally
                        {
                            sending.Release();
                        }

                        return true;
                    }, flow.Token);
                }
                catch (Exception exception) when (exception is OperationCanceledException or WebSocketException or IOException or HttpRequestException)
                {
                    // Cancelled by the server, or the connection is lost: the visitor's answer has ended.
                }
                finally
                {
                    flows.TryRemove(request.Id, out _);
                    flow.Dispose();
                }
            }, cancellationToken);
        }
    }

    private async Task PollAsync(string session, Dictionary<string, int> ports, Limits limits, CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/tunnel/sessions/{session}/requests?timeout={PollSeconds}");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            using var response = await server.SendAsync(request, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound) return; // session_ended: open a new one.
            response.EnsureSuccessStatusCode();
            var answer = await response.Content.ReadFromJsonAsync(AgentJson.Default.PollAnswer, cancellationToken);
            foreach (var visitor in answer?.Requests ?? [])
                _ = Task.Run(() => AnswerByPostAsync(session, visitor, ports, limits, cancellationToken), cancellationToken);
        }
    }

    /// <summary>AGT-12: each message is one POST; the server answers a part after it was written, 410 when the visitor is gone.</summary>
    private async Task AnswerByPostAsync(
        string session, TunnelRequest visitor, Dictionary<string, int> ports, Limits limits, CancellationToken cancellationToken)
    {
        try
        {
            await HandleAsync(visitor, ports, limits, async (message, _, token) =>
            {
                using var post = new HttpRequestMessage(HttpMethod.Post, $"/api/tunnel/sessions/{session}/responses")
                {
                    Content = JsonContent.Create(message, AgentJson.Default.TunnelResponse),
                };
                post.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
                using var answer = await server.SendAsync(post, token);
                return answer.IsSuccessStatusCode;
            }, cancellationToken);
        }
        catch (Exception exception) when (exception is HttpRequestException or OperationCanceledException or IOException)
        {
            // The visitor gets a timeout or a broken answer; the poll loop sees the lost connection.
        }
    }

    private Task HandleAsync(TunnelRequest request, Dictionary<string, int> ports, Limits limits, AnswerSink send, CancellationToken cancellationToken)
    {
        Interlocked.Exchange(ref _lastRequest, DateTimeOffset.UtcNow.UtcTicks);
        // AGT-17: one line per request, with the status of the answer's head (the first message), as the visitor gets it.
        var logged = 0;
        AnswerSink loggedSend = (message, isPart, token) =>
        {
            if (Interlocked.Exchange(ref logged, 1) == 0) WriteRequestLine(request.Method, request.Path, message.Status);
            return send(message, isPart, token);
        };
        if (_inside.TryGetValue(request.Site, out var inside))
            return inside.ForwardAsync(request, 0, limits.MaxBody, limits.ChunkBytes, loggedSend, cancellationToken);
        var added = AddedHeaders.GetValueOrDefault(request.Site);
        if (Console is { } console && console.Site.Equals(request.Site, StringComparison.OrdinalIgnoreCase))
        {
            if (console.Door() is not { } door)
                return loggedSend(LocalForwarder.NoAnswer(request.Id, ports.GetValueOrDefault(request.Site)), false, cancellationToken);
            ports = new() { [request.Site] = door.Port };
            added = [.. added ?? [], new(ConsoleProgram.ProofHeader, door.Proof)];
        }

        return ports.TryGetValue(request.Site, out var port)
            ? local.ForwardAsync(request, port, limits.MaxBody, limits.ChunkBytes, loggedSend, cancellationToken, added)
            : loggedSend(LocalForwarder.Page(request.Id, HttpStatusCode.NotFound, $"This agent does not serve the site {request.Site}."), false, cancellationToken);
    }

    /// <summary>AGT-17: <c>[18:39:43] GET /projects 200</c> in local time; the query string stays out (it can hold a secret).</summary>
    public static string RequestLine(DateTime time, string method, string path, int status)
    {
        var query = path.IndexOf('?', StringComparison.Ordinal);
        return string.Create(CultureInfo.InvariantCulture, $"[{time:HH:mm:ss}] {method} {(query < 0 ? path : path[..query])} {status}");
    }

    private void WriteRequestLine(string method, string path, int status)
    {
        var line = RequestLine(DateTime.Now, method, path, status);
        // Requests are answered side by side; one line at a time.
        lock (_writing) output.WriteLine(line);
    }

    private readonly Lock _writing = new();

    /// <summary>What the server allows: one whole answer, the size of a part (0: no parts), parts on the way per answer.</summary>
    private sealed record Limits(long MaxBody, int ChunkBytes, int Window);

    /// <summary>AGT-12: one answer over WebSocket: the parts it may still send without an ack, and its stop.</summary>
    private sealed class Flow(int window, CancellationToken stop) : IDisposable
    {
        private readonly CancellationTokenSource _cancel = CancellationTokenSource.CreateLinkedTokenSource(stop);

        public SemaphoreSlim Credits { get; } = new(Math.Max(1, window));

        public CancellationToken Token => _cancel.Token;

        public void Ack()
        {
            try
            {
                Credits.Release();
            }
            catch (ObjectDisposedException)
            {
                // The answer had just ended.
            }
        }

        public void Stop()
        {
            try
            {
                _cancel.Cancel();
            }
            catch (ObjectDisposedException)
            {
                // The answer had just ended.
            }
        }

        public void Dispose()
        {
            _cancel.Dispose();
            Credits.Dispose();
        }
    }
}
