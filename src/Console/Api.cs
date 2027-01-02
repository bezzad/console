using System.Collections.Concurrent;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The page (embedded web/ files) and its routes.</summary>
static partial class Api
{
    static readonly Dictionary<string, byte[]> Web = LoadWeb();
    static readonly Dictionary<string, (string User, Action<JsonObject> On)> Streams = new();
    static readonly object FailGate = new();
    static int fails;
    static double failAt;
    const int PingSec = 15;

    static Dictionary<string, byte[]> LoadWeb()
    {
        var asm = Assembly.GetExecutingAssembly();
        var d = new Dictionary<string, byte[]>();
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.StartsWith("web/")))
        {
            using var s = asm.GetManifestResourceStream(name)!;
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            d[name[4..]] = ms.ToArray();
        }
        return d;
    }

    // ---- the page's build, name, manifest ---------------------------------------------------------------------------
    static readonly Dictionary<string, string> Sums = Web.ToDictionary(kv => kv.Key, kv => Convert.ToHexStringLower(SHA256.HashData(kv.Value)));
    static readonly string BuildDate = File.GetLastWriteTime(Environment.ProcessPath ?? "").ToString("yyyy-MM-dd HH:mm");
    public static readonly string Version = typeof(Api).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0";
    /// <summary>CON-626: of every file and the version, so a page that a device keeps is never the one of another release.</summary>
    static readonly string BuildId = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(
        string.Join('\n', Sums.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => $"{kv.Key} {kv.Value}").Prepend(Version)))))[..7];
    /// <summary>CON-187: the commit the console was built from (after the version's `+`), for its Source row; "" when unknown.</summary>
    public static readonly string Commit = CommitOf(typeof(Api).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion);
    static string CommitOf(string? v) => v is { } s && s.IndexOf('+') is var i and >= 0 ? s[(i + 1)..] : "";

    static string Mime(string name) => Path.GetExtension(name) switch
    {
        ".html" => "text/html; charset=utf-8", ".js" => "text/javascript", ".css" => "text/css", ".svg" => "image/svg+xml",
        ".png" => "image/png", ".woff2" => "font/woff2", ".webmanifest" => "application/manifest+json", ".txt" => "text/plain; charset=utf-8", ".json" => "application/json; charset=utf-8",
        _ => "application/octet-stream",
    };

    // ---- CON-629: small on the line --------------------------------------------------------------------------------
    /// <summary>static/files.json: the files a device keeps with the page (sw.js), to fetch only what changed and to check each one.</summary>
    static byte[] FileList()
    {
        var files = new JsonObject();
        foreach (var (name, body) in Web.OrderBy(kv => kv.Key, StringComparer.Ordinal))
            if (Path.GetExtension(name) is ".js" or ".css" or ".woff2" or ".svg" && name != "sw.js")
                files[name] = new JsonObject { ["size"] = body.Length, ["v"] = Sums[name] };
        return Encoding.UTF8.GetBytes(J.Dump(new JsonObject { ["build"] = BuildId, ["files"] = files }));
    }

    static readonly ConcurrentDictionary<string, byte[]> Packed = new();
    static byte[] Pack(byte[] body)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal)) gz.Write(body);
        return ms.ToArray();
    }

    static bool TakesGzip(Request r) => r.H("Accept-Encoding").Split(',', StringSplitOptions.TrimEntries).Contains("gzip", StringComparer.OrdinalIgnoreCase);

    /// <summary>An embedded file: 304 when the browser has it, else packed when it is text and the browser takes that.</summary>
    static void Static(Request r, string rel, byte[] body)
    {
        var tag = $"W/\"{Sums[rel][..16]}\"";
        (string, string)[] headers = [("Cache-Control", "no-cache"), ("ETag", tag), ("Vary", "Accept-Encoding")];
        if (r.H("If-None-Match").Split(',', StringSplitOptions.TrimEntries).Contains(tag)) { r.Reply(304, [], Mime(rel), headers); return; }
        if (TakesGzip(r) && Path.GetExtension(rel) is ".js" or ".css" or ".svg" or ".json" or ".txt")
            r.Reply(200, Packed.GetOrAdd(rel, _ => Pack(body)), Mime(rel), [.. headers, ("Content-Encoding", "gzip")]);
        else r.Reply(200, body, Mime(rel), headers);
    }

    static string IconUri(string rel) => $"data:{Mime(rel)};base64,{Convert.ToBase64String(Web[rel])}";

    static string Esc(string t) => t.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    /// <summary>The manifest with this console's name and its icons inline (iOS fetches them without the gateway's cookie).</summary>
    static JsonObject Manifest(Cfg cfg)
    {
        var m = J.Obj(Encoding.UTF8.GetString(Web["manifest.webmanifest"]))!;
        m["name"] = cfg.AppName;
        m["short_name"] = cfg.AppName.Length > 12 ? cfg.AppName[..12] : cfg.AppName;
        foreach (var i in m.A("icons").Concat(m.A("shortcuts").SelectMany(s => s.A("icons"))).OfType<JsonObject>())
            i["src"] = IconUri(i.Str("src").Replace("static/", ""));
        return m;
    }

    /// <summary>The manifest as a data: URI for the page (absolute addresses: public_url, else this Host; no shortcuts).</summary>
    static string ManifestUri(Cfg cfg, string host)
    {
        var b = (cfg.Local ? $"http://{host}" : cfg.PublicUrl.Length > 0 ? cfg.PublicUrl : $"https://{host}").TrimEnd('/') + "/";
        var m = Manifest(cfg);
        foreach (var k in new[] { "id", "start_url", "scope" }) m[k] = b;
        m.Remove("shortcuts");
        // The 512 "any" PNG is left out to keep the page small; the maskable one has its own ground (CON-83).
        var icons = m.A("icons").OfType<JsonObject>()
            .Where(i => !(i.Str("purpose") == "any" && i.Str("type").Contains("png") && i.Str("sizes") == "512x512")).Select(i => (JsonObject)i.DeepClone()).ToList();
        m["icons"] = new JsonArray(icons.ToArray<JsonNode?>());
        return "data:application/manifest+json," + Uri.EscapeDataString(J.Dump(m));
    }

    // ---- gate ----------------------------------------------------------------------------------------------------
    static void Deny(Request r, int code, string why)
    {
        var now = Sessions.Now;
        lock (FailGate)
        {
            if (code == 401 && now - failAt < 60) fails++;
            else
            {
                if (fails > 0) Audit.Write("auth_refused_more", ("count", fails));
                (fails, failAt) = (0, now);
                Audit.Write("auth_refused", ("why", why), ("path", r.Path.Length > 80 ? r.Path[..80] : r.Path), ("code", code));
            }
        }
        r.Error(code, why);
    }

    /// <summary>True when the request may go on (else it was answered). Every request needs the gateway's word; API
    /// calls and streams also need the signed cookie of the same user, and same-origin.</summary>
    static bool Gate(Request r, bool needCookie = true)
    {
        var cfg = r.Cfg = Cfg.Load();
        if (!cfg.Enabled) { r.Error(503, "the web console is off (dalan console enable)"); return false; }
        var (user, at, why) = Auth.Identify(r, cfg);
        if (user == null) { Deny(r, 401, why); return false; }
        (r.User, r.AuthTime) = (user, at);
        if (!needCookie) return true;
        var c = Auth.ReadCookie(r);
        if (c == null || c.Str("u") != user)
        {
            r.Reply(401, new JsonObject { ["error"] = "session expired: reload the page", ["reload"] = true });
            return false;
        }
        var origin = r.H("Origin");
        if (origin.Length > 0)
        {
            var host = Uri.TryCreate(origin, UriKind.Absolute, out var o) ? o.Authority : "";
            var pub = cfg.Local ? null : Uri.TryCreate(cfg.PublicUrl, UriKind.Absolute, out var p) ? p.Authority : "";
            if (host != r.H("Host") && host != pub) { Deny(r, 403, $"cross-origin request from {(origin.Length > 80 ? origin[..80] : origin)}"); return false; }
        }
        r.Cookie = c;
        return true;
    }

    static (string, string) SetCookie(Request r, Cfg cfg, string value, long seconds)
    {
        var secure = !cfg.Local && (r.H("X-Forwarded-Proto") == "https" || cfg.PublicUrl.StartsWith("https")) ? "; Secure" : "";
        return ("Set-Cookie", $"{Auth.CookieName}={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={seconds}{secure}");
    }

    /// <summary>CON-471: a link of `console open`: the cookie, then the page.</summary>
    static void Open(Request r, Cfg cfg)
    {
        if (!cfg.Enabled) { r.Error(503, "the web console is off (dalan console enable)"); return; }
        if (LocalLogin.Refuse(r) is { Length: > 0 } why) { Deny(r, 401, why); return; }
        if (!LocalLogin.Take(cfg, r.Q1("t"))) { Deny(r, 401, "this link was used or is too old; run again: console open"); return; }
        var user = cfg.Owner.Length > 0 ? cfg.Owner : "owner";
        Audit.Write("open", ("user", user));
        r.Redirect("./", SetCookie(r, cfg, Auth.MakeCookie(cfg, user, 0), cfg.CookieTtl));
    }

    static void Page(Request r, bool reauth)
    {
        if (!Gate(r, false)) return;
        var cfg = r.Cfg;
        var old = Auth.ReadCookie(r);  // CON-199: the same user keeps the nonce, so open pages keep their csrf token
        var cookie = Auth.MakeCookie(cfg, r.User, r.AuthTime, old?.Str("u") == r.User ? old.Str("n") : null);
        Audit.Write(reauth ? "reauth" : "login", ("user", r.User), ("ua", r.H("User-Agent") is var ua && ua.Length > 120 ? ua[..120] : ua));
        var set = SetCookie(r, cfg, cookie, cfg.CookieTtl);
        if (reauth) { r.Redirect("./#term", set); return; }
        var html = Encoding.UTF8.GetString(Web["index.html"]).Replace("{{NAME}}", Esc(cfg.AppName)).Replace("{{V}}", BuildId)
            .Replace("{{BUILD}}", $"{BuildId} · {BuildDate}").Replace("{{VERSION}}", Version).Replace("{{TOUCH_ICON}}", IconUri("apple-touch-icon.png"))
            .Replace("{{MANIFEST}}", Esc(ManifestUri(cfg, r.H("Host") is { Length: > 0 } h ? h : "localhost")));
        var body = Encoding.UTF8.GetBytes(html);
        if (TakesGzip(r)) r.Reply(200, Pack(body), "text/html; charset=utf-8", set, ("Vary", "Accept-Encoding"), ("Content-Encoding", "gzip"));
        else r.Reply(200, body, "text/html; charset=utf-8", set, ("Vary", "Accept-Encoding"));
    }

    // ---- routes --------------------------------------------------------------------------------------------------
    public static void Handle(Request r)
    {
        try
        {
            if (r.Method is "GET" or "HEAD") Get(r);
            else if (r.Method == "POST") Post(r);
            else r.Error(404, "not found");
        }
        catch (Exception e) when (e is not IOException)
        {
            Health.Error($"{r.Path}: {e.GetType().Name}: {e.Message}");
            System.Console.Error.WriteLine($"{r.Method} {r.Path}: {e}");
            if (!r.Sent) r.Error(500, "internal error");
        }
    }

    static void Get(Request r)
    {
        var path = r.Path;
        if (path is "/" or "/index.html") { Page(r, false); return; }
        if (path == "/reauth") { Page(r, true); return; }
        if (path == LocalLogin.Page && r.Method == "GET" && Cfg.Load() is { Local: true } local) { Open(r, local); return; }
        if (path.StartsWith("/static/") || path is "/manifest.webmanifest" or "/sw.js")
        {
            if (!Gate(r, false)) return;
            if (path == "/manifest.webmanifest")
            {
                r.Reply(200, Encoding.UTF8.GetBytes(J.Dump(Manifest(r.Cfg))), "application/manifest+json", ("Cache-Control", "no-cache"));
                return;
            }
            if (path == "/static/files.json") { r.Reply(200, FileList(), Mime(path), ("Cache-Control", "no-cache")); return; }  // CON-629
            var rel = path.StartsWith("/static/") ? path["/static/".Length..] : path[1..];
            // only the embedded files by exact name: no path is ever opened, so nothing can escape web/
            if (rel == "index.html" || !Web.TryGetValue(rel, out var body)) { r.Error(404, "not found"); return; }
            if (rel == "speech-worker.js") r.Policy = Request.SpeechCsp;  // CON-549
            Static(r, rel, body);
            return;
        }
        if (!Gate(r)) return;
        var cfg = r.Cfg;
        switch (path)
        {
            case "/api/network": ConsoleNetwork.Handle(r); return;
            case "/api/state": r.Reply(200, State(r)); return;
            case "/api/gateway": r.Reply(200, Gateway.Json(cfg)); return;
            case "/api/folders": r.Reply(200, FolderList.Json(cfg, r.Q1("path"))); return;  // CON-490
            case "/api/build": r.Reply(200, new JsonObject { ["build"] = BuildId }); return;  // the page reloads on a new build
            case "/api/update": r.Reply(200, Updates.Last.Json()); return;  // CON-53: the run's step for the button
            case "/api/sessions":
            {
                var all = Sessions.All(cfg);
                var wait = Chat.Open().Where(c => c.HasPending && c.Sid != null).Select(c => c.Sid!).ToHashSet();
                var limits = Chat.Open().Where(c => c.Sid != null && c.IsLimited).GroupBy(c => c.Sid!).ToDictionary(g => g.Key, g => g.First().LimitedUntil);
                wait.UnionWith(Sessions.Running(cfg).Where(kv => kv.Value.Str("state") == "blocked").Select(kv => kv.Key));
                foreach (var x in all.OfType<JsonObject>())
                {
                    x["waiting"] = wait.Contains(x.Str("id"));
                    if (PrWatch.Of(x.Str("id")) is { Count: > 0 } prs) x["prs"] = prs;  // CON-93
                    if (limits.TryGetValue(x.Str("id"), out var until)) (x["limited"], x["limited_until"]) = (true, until);  // CON-98
                }
                r.Reply(200, all);
                return;
            }
            case "/api/memory": r.Reply(200, MemoryJson(cfg)); return;
            case "/api/plugins": r.Reply(200, Plugins.Json(cfg)); return;  // CON-102, CON-103
            case "/api/programs": r.Reply(200, Installers.Json(cfg)); return;  // CON-281
            case "/api/codex-accounts/login": r.Reply(200, CodexAccounts.LoginJson(r.Q1("name"))); return;  // CON-63: the sign-in's state
            case "/api/usage": r.Reply(200, Usage.All(cfg, r.Q1("fresh") == "1")); return;
            case "/api/models": r.Reply(200, Accounts.Models(cfg)); return;  // CON-553
            case "/api/codex-usage": r.Reply(200, CodexUsage.All(cfg, r.Q1("fresh") == "1")); return;  // CON-299
            case "/api/codex-resets": r.Reply(200, new JsonObject { ["notices"] = CodexResets.Notices(cfg) }); return;  // CON-462
            case "/api/projects/usage":  // CON-168: a project's sessions and threads with their tokens
                if (cfg.Projects().All(p => p.Name != r.Q1("project"))) { r.Error(404, "no such project"); return; }
                r.Reply(200, TokenHistory.OfProject(cfg, r.Q1("project")));
                return;
            case "/api/usage/history":  // CON-73
            {
                var days = r.Q1("days") is { Length: > 0 } qd ? (int.TryParse(qd, out var qn) ? qn : 0) : 30;
                var engine = r.Q1("engine") is { Length: > 0 } qe ? qe : "all";
                var source = r.Q1("source") is { Length: > 0 } qs ? qs : "all";  // CON-131
                if (!TokenHistory.Ranges.Contains(days) || engine is not ("all" or "claude" or "codex") || !Sources.Valid(source)) { r.Error(400, "days is 1, 7, 30 or 90; engine is all, claude or codex; source is all or one app"); return; }
                r.Reply(200, TokenHistory.Query(days, engine, source));
                return;
            }
            case "/api/history":
            {
                var s = Sessions.Find(cfg, Sessions.Latest(r.Q1("sid")), quick: true);  // CON-137: the page may know an old id
                if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
                var id = s.Str("id");
                var before = r.Q1("before") is { Length: > 0 } cursor ? cursor : null;  // CON-601: an older page
                // CON-77: a running session: the event the transcript ends at (read first: a repeat, never a gap)
                var open = Chat.OpenOrMoving(id);
                var mark = before == null ? open?.Mark() : null;
                var receipts = Store.Doc;  // same snapshot for rows and ids, even if another reader retires a row
                Sessions.HistoryPage? page;
                try { page = Sessions.Page(id, before, cfg.HistoryMessages, cfg.HistoryItems, cfg.HistoryRead); }
                catch (ArgumentException e) { r.Error(400, e.Message); return; }
                if (page == null) { r.Reply(409, new JsonObject { ["error"] = "the transcript changed: open the chat again", ["code"] = "changed" }); return; }
                Sends.Fill(receipts, id, page);  // CON-317: includes messages accepted before a restart
                open?.WithUnrecorded(page, before == null);
                Files.Annotate(id, page.Items, page.Holds);  // CON-382
                var reply = new JsonObject { ["session"] = s, ["items"] = page.Items };
                if (page.Older != null) reply["older"] = page.Older;
                if (before == null)
                {
                    reply["reactions"] = Reactions.ForSession(id);
                    reply["taken"] = J.Arr(r.Q1("sent").Split(',', StringSplitOptions.RemoveEmptyEntries).Where(key => Sends.Taken(key, receipts)));  // CON-317
                }
                if (mark is (long seq, string run))
                {
                    reply["seq"] = seq;
                    reply["run"] = run;
                }
                r.Reply(200, reply);
                return;
            }
            case "/api/tasks": r.Reply(200, OwnerTasks.List(cfg)); return;  // CON-574
            case "/api/task": OwnerTasks.Get(r); return;
            case "/api/threads":  // CON-124
            {
                var s = Sessions.Find(cfg, r.Q1("sid"));
                if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
                r.Reply(200, Threads.List(cfg, s.Str("id")));
                return;
            }
            case "/api/image": Images.Serve(r); return;  // CON-54
            case "/api/file": Files.Serve(r); return;  // CON-385
            case "/api/speech": r.Reply(200, Speech.Json()); return;  // CON-546
            case "/api/speech/file": Speech.Serve(r); return;
            case "/api/files": Files.ServeList(r); return;  // CON-387
            case "/api/health": r.Reply(200, Health.Check(cfg, r.Q1("live") == "1")); return;
            case "/api/audit/page":
            {
                var size = int.TryParse(r.Q1("n"), out var count) ? count : cfg.Raw.Long("audit_page_lines", 60);
                r.Reply(200, Audit.Page((int)Math.Clamp(size, 1, 100), r.Q1("before"), r.Q1("after")));
                return;
            }
            case "/api/audit":
                r.Reply(200, new JsonArray(Audit.Tail(int.TryParse(r.Q1("n"), out var n) ? Math.Clamp(n, 1, 1000) : 100).ToArray<JsonNode?>()));
                return;
            case "/sse/chat": SseChat(r); return;
            case "/sse/term": SseTerm(r); return;
        }
        r.Error(404, "not found");
    }

    static void Post(Request r)
    {
        if (!Gate(r)) return;
        if (r.H("X-CSRF") != Auth.Csrf(r.Cookie!))
        {
            // CON-199: read the body first; an answer with the body unread reset the line, and the relay said HTTP 502
            if (r.ContentLength <= r.Cfg.UploadMb * 1024 * 1024) r.CopyBody(System.IO.Stream.Null, r.ContentLength);
            Deny(r, 403, "bad csrf token");
            return;
        }
        Idle.Touch();  // CON-67: the owner uses the console (a message, a key in a terminal, a setting)
        if (r.Path == "/api/upload") { Upload(r); return; }
        if (r.Path.StartsWith(OwnerTasks.Door, StringComparison.Ordinal)) { OwnerTasks.Post(r); return; }  // CON-594: behind the same lock
        var data = r.JsonBody();
        if (data == null) { r.Error(400, "bad body"); return; }
        var cfg = r.Cfg;
        try
        {
            switch (r.Path)
            {
                case "/api/stream":  // the page's messages to its event stream, in order
                {
                    (string User, Action<JsonObject> On) s;
                    lock (Streams) if (!Streams.TryGetValue(data.Str("id"), out s) || s.User != r.User) { r.Error(410, "stream gone"); return; }
                    foreach (var m in data.A("msgs").OfType<JsonObject>()) s.On(m);
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
                }
                case "/api/audit/clear":
                {
                    var scheme = !cfg.Local && r.H("X-Forwarded-Proto") == "https" ? "https" : "http";
                    var origin = !cfg.Local && Uri.TryCreate(cfg.PublicUrl, UriKind.Absolute, out var url)
                        ? url.GetLeftPart(UriPartial.Authority) : $"{scheme}://{r.H("Host")}";
                    if (r.User != (cfg.Owner.Length > 0 ? cfg.Owner : "owner") ||
                        !string.Equals(r.H("Origin"), origin, StringComparison.OrdinalIgnoreCase))
                    {
                        Deny(r, 403, "owner and same origin required");
                        return;
                    }
                    try { Audit.Clear(r.User); }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                    {
                        r.Error(500, "could not clear the activity log");
                        return;
                    }
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
                }
                case "/api/network": ConsoleNetwork.Handle(r, data); return;
                case "/api/settings": Settings(r, data); return;
                case "/api/speech":  // CON-546: get the speech files; the body says nothing
                    Speech.Start(cfg, r.User);
                    r.Reply(200, Speech.Json());
                    return;
                case "/api/gateway": GatewaySwitch(r, data); return;  // CON-516, CON-538: {on?, port?, projects?, project_mode?, project_parallel?, quota_min?}
                case "/api/threads/control":  // CON-145: the owner stops, continues, cancels, closes or reprioritises a thread
                {
                    var s = Sessions.Find(cfg, data.Str("sid"));
                    if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
                    if (data.Str("action") is not ("stop" or "continue" or "cancel" or "close" or "priority" or "account")) { r.Error(400, "action: stop, continue, cancel, close, priority or account"); return; }
                    var said = Threads.OwnerControl(cfg, s.Str("id"), data.Str("title"), data.Str("action"), data.Str("priority"), data.Str("account"));
                    var list = Threads.List(cfg, s.Str("id"));
                    list["said"] = said;
                    r.Reply(200, list);
                    return;
                }
                case "/api/projects/main":  // CON-152: the owner makes a session its project's one main session
                {
                    var s = Sessions.Find(cfg, data.Str("sid"));
                    if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
                    if (s.Str("project").Length == 0) { r.Error(400, "the session is in no project"); return; }
                    if (Threads.BySid().ContainsKey(s.Str("id"))) { r.Error(400, "a thread cannot be a main session"); return; }
                    Threads.SetMain(s.Str("project"), s.Str("id"), r.User);
                    r.Reply(200, new JsonObject { ["project"] = s.Str("project"), ["main"] = s.Str("id") });
                    return;
                }
                case "/api/logout":  // CON-80: the cookie ends; behind Dalan the page then ends the passkey login too
                {
                    Audit.Write("logout", ("user", r.User));
                    r.Reply(200, new JsonObject { ["next"] = cfg.Auth.Str("provider") == "dalan" ? "/.dalan/logout" : "./" },
                        SetCookie(r, cfg, "", 0));
                    return;
                }
                case "/api/usage/refresh":  // CON-320: every Claude and Codex account read again now, at once
                {
                    var claude = Task.Run(() => Usage.All(cfg, true, Usage.Timeout(cfg) + 2));
                    var codex = Task.Run(() => CodexUsage.All(cfg, true, (int)cfg.CodexUsageTimeout + 2));
                    r.Reply(200, new JsonObject { ["claude"] = claude.GetAwaiter().GetResult(), ["codex"] = codex.GetAwaiter().GetResult() });
                    return;
                }
                case "/api/models/refresh":  // CON-553
                    ModelCatalog.Start(cfg, true, r.User);
                    r.Reply(200, Accounts.Models(cfg));
                    return;
                case "/api/accounts/add":
                {
                    var first = SignIn.DefaultIsOut(r.Cfg);
                    Accounts.Add(data.Str("name"), data.Str("token"), data.Str("note"), data.Str("label"));
                    Usage.Forget(data.Str("name"));  // CON-319: a new token never shows an older read
                    Audit.Write("account_added", ("user", r.User), ("name", data.Str("name")));
                    if (first) Accounts.SetDefault(data.Str("name"), r.User);  // CON-459
                    Threads.AccountsChanged();
                    r.Cfg = Cfg.Load();
                    r.Reply(200, State(r));
                    return;
                }
                case "/api/accounts/edit":
                    Accounts.Edit(data.Str("name"), data["label"]?.ToString(), data["note"]?.ToString(), data["plan_end"]?.ToString(), data["plan_repeat"]?.ToString());
                    Audit.Write("account_edited", ("user", r.User), ("name", data.Str("name")));
                    r.Reply(200, State(r));
                    return;
                case "/api/accounts/suspend":  // CON-497: {name, suspended}
                case "/api/codex-accounts/suspend":
                {
                    var engine = r.Path == "/api/accounts/suspend" ? "claude" : "codex";
                    var on = data.Bool("suspended", true);
                    Accounts.Suspend(cfg, engine, data.Str("name"), on);
                    Audit.Write(on ? "account_suspended" : "account_resumed", ("user", r.User), ("engine", engine), ("name", data.Str("name")));
                    r.Cfg = Cfg.Load();  // the default may have moved
                    Threads.AccountsChanged();
                    r.Reply(200, State(r));
                    return;
                }
                case "/api/accounts/remove":
                    var ok = Accounts.Remove(data.Str("name"));
                    r.Cfg = Cfg.Load();  // CON-559: the default may have moved
                    Threads.AccountsChanged();
                    Audit.Write("account_removed", ("user", r.User), ("name", data.Str("name")), ("ok", ok));
                    r.Reply(200, State(r));
                    return;
                case "/api/codex-accounts/add":  // CON-63: {name, label, note, way: chatgpt|key, key}
                    if (data.Str("way") == "key")
                    {
                        var first = SignIn.DefaultIsOut(r.Cfg);
                        CodexAccounts.AddKey(r.Cfg, data.Str("name"), data.Str("key"), data.Str("label"), data.Str("note"));
                        Audit.Write("codex_account_added", ("user", r.User), ("name", data.Str("name")), ("way", "key"));
                        if (first) CodexAccounts.SetDefault(data.Str("name"), r.User);  // CON-459
                        Threads.AccountsChanged();
                        r.Cfg = Cfg.Load();
                        r.Reply(200, State(r));
                    }
                    else r.Reply(200, CodexAccounts.StartLogin(r.Cfg, data.Str("name"), data.Str("label"), data.Str("note"), r.User));
                    return;
                case "/api/codex-accounts/cancel":
                    CodexAccounts.CancelLogin(data.Str("name"));
                    r.Reply(200, State(r));
                    return;
                case "/api/codex-accounts/edit":
                    CodexAccounts.Edit(data.Str("name"), data["label"]?.ToString(), data["note"]?.ToString(), data["plan_end"]?.ToString(), data["plan_repeat"]?.ToString());
                    Audit.Write("codex_account_edited", ("user", r.User), ("name", data.Str("name")));
                    r.Reply(200, State(r));
                    return;
                case "/api/codex-accounts/remove":
                {
                    var done = CodexAccounts.Remove(data.Str("name"));
                    r.Cfg = Cfg.Load();  // CON-321: the remove may have moved the one default back to Claude
                    Threads.AccountsChanged();
                    Audit.Write("codex_account_removed", ("user", r.User), ("name", data.Str("name")), ("ok", done));
                    r.Reply(200, State(r));
                    return;
                }
                case "/api/codex-accounts/reset":  // CON-463: {name, press, confirm}: the owner's confirmed press uses one free reset
                {
                    var name = data.Str("name");
                    if (!AgentProof.FromPage(cfg.Auth.Str("provider", "proxy"), r.H(AgentProof.Header))) { r.Error(403, "only from the console's own site"); return; }
                    if (!data.Bool("confirm") || !Guid.TryParseExact(data.Str("press"), "D", out _)) { r.Error(400, "a confirmed press is needed"); return; }
                    if (name == Accounts.PC || Accounts.Suspended("codex", name) || !CodexAccounts.List().Any(a => a.Str("name") == name && a.Bool("ready"))) { r.Error(400, "no such signed-in Codex account"); return; }
                    var end = CodexResets.Redeem(cfg, name, data.Str("press"));
                    Audit.Write("codex_reset", ("user", r.User), ("name", name), ("outcome", end.Str("outcome")));
                    r.Reply(200, end);
                    return;
                }
                case "/api/codex-resets/seen":  // CON-462
                    if (data["keys"] is not JsonArray) { r.Error(400, "keys: a list"); return; }
                    CodexResets.Seen(data.Strings("keys"));
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
                case "/api/sessions/archive":
                {
                    var (sid, on) = (data.Str("sid"), data.Bool("archived", true));
                    Sessions.SetArchived(sid, on);
                    Audit.Write(on ? "session_archived" : "session_unarchived", ("user", r.User), ("sid", sid));
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
                }
                case "/api/sessions/pin":  // CON-156: {sid, pinned}
                {
                    var (sid, on) = (data.Str("sid"), data.Bool("pinned", true));
                    Sessions.SetPinned(sid, on);
                    Audit.Write(on ? "session_pinned" : "session_unpinned", ("user", r.User), ("sid", sid));
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
                }
                case "/api/sessions/remove":
                {
                    var sid = data.Str("sid");
                    var why = Sessions.Remove(cfg, sid);
                    Audit.Write("session_removed", ("user", r.User), ("sid", sid), ("ok", why.Length == 0), ("why", why));
                    OkOr(r, why);
                    return;
                }
                case "/api/sessions/bulk":  // many at once: {sids, action: archive|unarchive|remove} -> {done, failed: [{sid, why}]}
                {
                    var (sids, action) = (data.Strings("sids").Distinct().ToList(), data.Str("action"));
                    if (action is not ("archive" or "unarchive" or "remove")) { r.Error(400, "action: archive, unarchive or remove"); return; }
                    var failed = new JsonArray();
                    var changed = new List<string>();
                    foreach (var sid in sids)
                    {
                        var why = action == "remove" ? Sessions.Remove(cfg, sid)  // CON-111: only an archived one : Sessions.Find(cfg, sid) == null ? "no such session"
                            : Sessions.Find(cfg, sid)!.Bool("allowed") ? "" : "session outside the allowed workspace folders";
                        if (why.Length == 0) changed.Add(sid); else failed.Add((JsonNode)new JsonObject { ["sid"] = sid, ["why"] = why });
                        Audit.Write(action switch { "archive" => "session_archived", "unarchive" => "session_unarchived", _ => "session_removed" },
                            ("user", r.User), ("sid", sid), ("ok", why.Length == 0), ("why", why), ("bulk", true));
                    }
                    if (action != "remove" && changed.Count > 0) Sessions.SetArchivedMany(changed, action == "archive");
                    r.Reply(200, new JsonObject { ["done"] = changed.Count, ["failed"] = failed });
                    return;
                }
                case "/api/sessions/takeover":  // stop the background agent on the PC that holds the session
                {
                    var sid = data.Str("sid");
                    var why = Sessions.StopAgent(cfg, sid);
                    Audit.Write("session_takeover", ("user", r.User), ("sid", sid), ("ok", why.Length == 0), ("why", why));
                    OkOr(r, why);
                    return;
                }
                case "/api/restart": Restart(r); return;
                case "/api/update":  // CON-53: ⚙︎ Check for update (the agent's signed and hashed download, AGT-26)
                    if (!Updates.Start(r.User)) { r.Error(409, "the update runs only under dalan start or the dalan service"); return; }
                    r.Reply(200, Updates.Last.Json());
                    return;
                case "/api/memory/add":  // CON-33: the owner's own rule from ⚙︎ Memory
                {
                    var id = Memory.Add(cfg, data.Str("text"), data.Str("project"));
                    Audit.Write("memory_added", ("user", r.User), ("id", id), ("project", data.Str("project")), ("text", data.Str("text")), ("via", "page"));
                    r.Reply(200, MemoryJson(cfg));
                    return;
                }
                case "/api/memory/edit":
                    Memory.Edit(cfg, data.Str("id"), data.Str("text"), data.Str("project"));
                    Audit.Write("memory_edited", ("user", r.User), ("id", data.Str("id")), ("project", data.Str("project")), ("text", data.Str("text")));
                    r.Reply(200, MemoryJson(cfg));
                    return;
                case "/api/memory/answer":  // CON-164: a proposal answered on ⚙︎ Memory, as the chat's own card would
                {
                    var scope = data.Str("scope");
                    if (scope is not ("all" or "project" or "")) { r.Error(400, "scope is all, project or empty"); return; }
                    if (!Chat.AnswerProposal(data.Str("id"), scope, data.Str("project"))) { r.Error(404, "this proposal was already answered or its chat closed"); return; }
                    r.Reply(200, MemoryJson(cfg));
                    return;
                }
                case "/api/memory/remove":
                {
                    var gone = Memory.Remove(data.Str("id"));
                    Audit.Write("memory_removed", ("user", r.User), ("id", data.Str("id")), ("ok", gone));
                    r.Reply(200, MemoryJson(cfg));
                    return;
                }
                case "/api/programs/install":  // CON-282, CON-284: {id: claude|codex, update?}
                    OkOr(r, Installers.Install(cfg, data.Str("id"), data.Bool("update"), r.User));
                    return;
                case "/api/plugins/install":  // CON-102: the plugin's own installer
                    OkOr(r, Plugins.Install(cfg, data.Str("id"), r.User));
                    return;
                case "/api/plugins/custom":  // CON-185: add or edit one of the owner's own plugins
                    OkOr(r, CustomPlugins.Save(cfg, data, r.User));
                    return;
                case "/api/plugins/custom/remove":  // CON-185: {id}
                    OkOr(r, CustomPlugins.Remove(cfg, data.Str("id"), r.User));
                    return;
                case "/api/projects/rename":  // CON-168: {from, to}
                    OkOr(r, ProjectRename.Run(cfg, data.Str("from"), data.Str("to")));
                    return;
                case "/api/projects/tool":  // CON-103: a project's tool on or off in its first folder
                    OkOr(r, Plugins.Project(cfg, data.Str("project"), data.Str("tool"), data["on"] is JsonValue ov && ov.TryGetValue(out bool want) ? want : null, r.User));
                    return;
                case "/api/projects/tool/action":  // CON-268: {project, tool, action}: a tool's own button
                    OkOr(r, Plugins.Action(cfg, data.Str("project"), data.Str("tool"), data.Str("action"), r.User));
                    return;
                case "/api/projects/tool/option":  // CON-269: {project, tool, option, on}: a tool's own switch
                    if (data["on"] is not JsonValue onv || !onv.TryGetValue(out bool onb)) { r.Error(400, "on is true or false"); return; }
                    OkOr(r, Plugins.Option(cfg, data.Str("project"), data.Str("tool"), data.Str("option"), onb, r.User));
                    return;
                case "/api/close":
                    Chat.Open().FirstOrDefault(c => c.Sid == data.Str("sid"))?.Close("closed by owner");
                    Term.Get(data.Str("term"))?.Kill();
                    r.Reply(200, new JsonObject { ["ok"] = true });
                    return;
            }
        }
        catch (ArgumentException e) { r.Error(400, e.Message); return; }
        r.Error(404, "not found");
    }

    /// <summary>CON-164: ⚙︎ Memory's view: the rules, the limit, what is used, and the proposals that wait in open chats.</summary>
    static JsonObject MemoryJson(Cfg cfg)
    {
        var j = Memory.Json(cfg);
        j["pending"] = Chat.Proposals();
        return j;
    }

    static void OkOr(Request r, string why)
    {
        if (why.Length > 0) r.Error(409, why);
        else r.Reply(200, new JsonObject { ["ok"] = true });
    }

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:/\[\]-]{0,79}\z")]
    private static partial Regex ModelId();

    [GeneratedRegex(@"^[A-Za-z0-9*][A-Za-z0-9._:/\[\]*-]{0,79}\z")]
    private static partial Regex FreeModel();

    /// <summary>CON-74: the custom models, the models that are off and the engines that are off; false after an error reply.</summary>
    static bool ModelSettings(Request r, JsonObject data, JsonObject changed)
    {
        List<string>? Ids(JsonNode? n)
        {
            if (n is not JsonArray a || a.Count > 100) return null;
            var ids = a.Select(x => x is JsonValue v && v.TryGetValue(out string? s) ? s : "").ToList();
            return ids.All(ModelId().IsMatch) ? ids.Distinct().ToList() : null;
        }
        foreach (var key in new[] { "claude_models", "codex_models" })
        {
            if (!data.ContainsKey(key)) continue;
            if (Ids(data[key]) is not { } ids || (key == "claude_models" && ids.Any(m => m.StartsWith(Accounts.Local, StringComparison.Ordinal))))
            { r.Error(400, $"{key}: model names are letters, digits and . _ - : / [ ], up to 80"); return false; }
            changed[key] = J.Arr(ids);
        }
        if (data.ContainsKey("free_models"))  // CON-351: names or patterns with *
        {
            if (data["free_models"] is not JsonArray fa || fa.Count > 100) { r.Error(400, "free_models: a list of model names"); return false; }
            var pats = fa.Select(x => x is JsonValue v && v.TryGetValue(out string? one) ? one : "").ToList();
            if (!pats.All(FreeModel().IsMatch)) { r.Error(400, "free_models: model names are letters, digits and . _ - : / [ ] *, up to 80"); return false; }
            changed["free_models"] = J.Arr(pats.Distinct().ToList());
        }
        if (data.ContainsKey("models_off"))
        {
            var o = new JsonObject();
            foreach (var e in new[] { "claude", "codex" })
            {
                var n = (data["models_off"] as JsonObject)?[e];
                if (n == null) { o[e] = new JsonArray(); continue; }
                if (Ids(n) is not { } ids) { r.Error(400, "models_off: wrong model names"); return false; }
                o[e] = J.Arr(ids.Where(m => m != "default"));
            }
            changed["models_off"] = o;
        }
        if (data.ContainsKey("engines_off"))
        {
            if (data["engines_off"] is not JsonArray a || a.Any(x => !Accounts.Engines.Contains(x?.ToString() ?? "")))
            { r.Error(400, "engines_off: claude, codex or ollama"); return false; }
            var off = a.Select(x => x!.ToString()).Distinct().ToList();
            var codexOn = !off.Contains("codex") && Proc.Which(r.Cfg.Codex) != null;
            if (off.Contains("claude") && !codexOn) { r.Error(400, "one of Claude and Codex must stay on"); return false; }
            changed["engines_off"] = J.Arr(off);
        }
        return true;
    }

    static void GatewaySwitch(Request r, JsonObject data)
    {
        var changed = new Dictionary<string, JsonNode>();
        if (data.ContainsKey("port"))
        {
            if (data["port"] is not JsonValue v || v.GetValueKind() != System.Text.Json.JsonValueKind.Number || !int.TryParse(v.ToJsonString(), out var port))
            {
                r.Error(400, "port: a number");
                return;
            }
            if (GatewaySettings.PortWhy(r.Cfg, port) is { Length: > 0 } why) { r.Error(400, why); return; }
            changed["gateway_port"] = port;
        }
        if (data.ContainsKey("on"))
        {
            if (data["on"] is not JsonValue v || v.GetValueKind() is not (System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False))
            {
                r.Error(400, "on: true or false");
                return;
            }
            changed["gateway_on"] = data.Bool("on");
        }
        if (data.ContainsKey("projects"))  // CON-538
        {
            if (data["projects"] is not JsonValue v || v.GetValueKind() is not (System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False))
            {
                r.Error(400, "projects: true or false");
                return;
            }
            changed["gateway_projects"] = data.Bool("projects");
        }
        foreach (var (key, kind) in new[] { ("project_mode", System.Text.Json.JsonValueKind.String), ("project_parallel", System.Text.Json.JsonValueKind.Number),
            ("quota_min", System.Text.Json.JsonValueKind.Number) })
        {
            if (!data.ContainsKey(key)) continue;
            if (data[key] is not JsonValue v || v.GetValueKind() != kind || GatewaySettings.Read("gateway_" + key, v.ToString()) is not { } read)
            {
                r.Error(400, key == "project_mode" ? "project_mode: a permission mode of the console" : $"{key}: a number in its range");
                return;
            }
            changed["gateway_" + key] = read;
        }
        Cfg.Set(c => { foreach (var (k, v) in changed) c[k] = v.DeepClone(); });
        r.Cfg = Cfg.Load();
        Audit.Write("settings_changed", [("user", r.User), .. changed.Select(kv => (kv.Key, (JsonNode?)kv.Value.DeepClone()))]);
        Gateway.Apply(r.Cfg);
        r.Reply(200, Gateway.Json(r.Cfg));
    }

    static void Settings(Request r, JsonObject data)
    {
        if (data.ContainsKey("public_url"))  // only the CLI sets it, never the page
        {
            r.Error(403, "the public address is set only with dalan console on the PC");
            return;
        }
        var changed = new JsonObject();
        if (data.ContainsKey("projects"))
        {
            var (ps, why) = Policy.CheckProjects(data["projects"]);
            if (ps == null) { r.Error(400, why); return; }
            changed["projects"] = ps;
        }
        if (data.ContainsKey("default_account"))
        {
            var name = data["default_account"]?.ToString() ?? "";
            if (!Accounts.Exists(name)) { r.Error(400, $"no account {name}"); return; }
            if (Accounts.Suspended("claude", name)) { r.Error(400, $"the account {name} is suspended: resume it first"); return; }  // CON-497
            changed["default_account"] = name;  // CON-32: new sessions only; the open ones keep their own
            changed["main_engine"] = "claude";  // CON-321: one default account for both engines
        }
        if (data.ContainsKey("default_codex_account"))
        {
            var name = data["default_codex_account"]?.ToString() ?? "";
            if (!CodexAccounts.Exists(name)) { r.Error(400, $"no Codex account {name}"); return; }
            if (Accounts.Suspended("codex", name)) { r.Error(400, $"the Codex account {name} is suspended: resume it first"); return; }  // CON-497
            changed["default_codex_account"] = name;  // CON-64: new Codex chats only
            changed["main_engine"] = "codex";  // CON-321: the one default is now this Codex account
        }
        if (data.ContainsKey("account_order"))  // CON-303: one list of account names per engine; CON-310: and of the local models
        {
            if (data["account_order"] is not JsonObject ao) { r.Error(400, "account_order: {claude: [...], codex: [...]}"); return; }
            var order = Cfg.Load().AccountOrder();
            foreach (var (engine, list) in ao)
            {
                if (engine is not ("claude" or "codex" or "local") || list is not JsonArray names || names.Count > 200
                    || names.Any(n => n is not JsonValue v || !v.TryGetValue(out string? name)
                        || !(engine == "local" ? LocalName(name) : Accounts.ValidName(name))))
                { r.Error(400, "account_order: claude, codex or local, each a list of account names (local: ollama: model names)"); return; }
                order[engine] = new JsonArray(names.Select(n => n!.ToString()).Distinct().Select(n => (JsonNode?)n).ToArray());
            }
            changed["account_order"] = order;
        }
        if (RouteSettings.Read(r.Cfg, data, changed) is { Length: > 0 } problem) { r.Error(400, problem); return; }
        if (OwnerTasks.Read(r.Cfg, data, changed) is { Length: > 0 } wrong) { r.Error(400, wrong); return; }  // CON-579
        if (!ModelSettings(r, data, changed)) return;  // CON-74
        if (data["auto_update"] is JsonValue au && au.TryGetValue(out bool auto)) changed["auto_update"] = auto;  // CON-67
        if (data["shell_enabled"] is JsonValue se && se.TryGetValue(out bool shell)) changed["shell_enabled"] = shell;  // CON-19
        foreach (var k in new[] { "compact_auto", "compact_before_switch", "reindex" })  // CON-100, CON-115
            if (data[k] is JsonValue bv && bv.TryGetValue(out bool b)) changed[k] = b;
        foreach (var (k, lo, hi) in new[] { ("compact_min_tokens", 1000L, 2000000L), ("compact_idle", 1L, 86400L), ("compact_cache", 1L, 86400L), ("carry_max_chars", 1000L, 2000000L), ("reindex_delay", 0L, 86400L), ("thread_max", Cfg.ThreadMaxLow, Cfg.ThreadMaxHigh), ("thread_idle", 0L, 86400L), ("thread_wait_max", 1L, 604800L), ("thread_wait_check", 0L, 604800L), ("thread_limit_warn", 0L, 100L), ("plan_warn_days", 0L, 60L), ("codex_reset_notice", 0L, 720L), ("codex_reset_check", 60L, 86400L), ("models_refresh_hours", 0L, 720L), ("models_refresh_retry", 1L, 86400L), ("models_refresh_check", 1L, 3600L), ("models_refresh_timeout", 3L, 300L), ("models_refresh_fresh", 300L, 86400L), ("models_refresh_pages", 1L, 200L), ("models_missing_reads", 1L, 30L), ("sign_in_ttl", 1L, 3600L), ("resume_tick", 1L, 3600L), ("resume_delay", 0L, 3600L), ("resume_backoff", 1L, 3600L), ("resume_tries", 1L, 100L), ("codex_usage_timeout", 3L, 120L), ("usage_timeout", 3L, 120L), ("codex_usage_ttl", 10L, 3600L), ("upload_read_timeout", 1L, 3600L), ("upload_backoff_max", 1L, 3600L), ("attach_mb", 1L, 1024L), ("attach_max", 1L, 50L), ("attach_retries", 0L, 10L), ("upload_max_files", 1L, 50L), ("files_keep_days", 0L, 3650L), ("files_total_mb", 100L, 1000000L) })
        {
            if (!data.ContainsKey(k)) continue;
            if (data[k] is not JsonValue nv || !nv.TryGetValue(out long v) || v < lo || v > hi) { r.Error(400, $"{k}: a whole number from {lo} to {hi}"); return; }
            changed[k] = v;
        }
        foreach (var k in new[] { "attach_dirs", "upload_deny_ext" })  // CON-383, CON-384
        {
            if (!data.ContainsKey(k)) continue;
            if (data[k] is not JsonArray values || values.Any(v => v is not JsonValue item || !item.TryGetValue(out string? val) ||
                string.IsNullOrWhiteSpace(val) || (k == "attach_dirs" && !Path.IsPathFullyQualified(val))))
            { r.Error(400, k + ": a list of " + (k == "attach_dirs" ? "absolute folders" : "file extensions")); return; }
            changed[k] = values.DeepClone();
        }
        if (data["threads"] is JsonValue tv && tv.TryGetValue(out bool threads)) changed["threads"] = threads;  // CON-122
        if (data.ContainsKey("thread_engine"))  // CON-121
        {
            if (data.Str("thread_engine") is not ("claude" or "codex")) { r.Error(400, "thread_engine: claude or codex"); return; }
            changed["thread_engine"] = data.Str("thread_engine");
        }
        if (data.ContainsKey("thread_mode"))
        {
            if (!Chat.Modes.Contains(data.Str("thread_mode"))) { r.Error(400, $"thread_mode: one of {string.Join(", ", Chat.Modes)}"); return; }
            changed["thread_mode"] = data.Str("thread_mode");
        }
        if (data.ContainsKey("main_engine") && data.Str("main_engine") is not ("claude" or "codex")) { r.Error(400, "main_engine: claude or codex"); return; }  // CON-142
        if (data.ContainsKey("main_mode") && !Chat.Modes.Contains(data.Str("main_mode"))) { r.Error(400, $"main_mode: one of {string.Join(", ", Chat.Modes)}"); return; }
        foreach (var k in new[] { "main_engine", "main_mode" }) if (data.ContainsKey(k)) changed[k] = data.Str(k);  // an explicit engine wins (CON-321)
        foreach (var k in new[] { "main_model_claude", "main_model_cloud" })  // CON-142: no other default model or effort is kept
        {
            if (!data.ContainsKey(k)) continue;
            var v = data.Str(k).Trim();
            if (v.Length is 0 or > 80 || v.Any(char.IsWhiteSpace)) { r.Error(400, $"{k}: a name without spaces, at most 80 characters"); return; }
            if (k == "main_model_claude" && v != "default" && !v.StartsWith(Accounts.Local, StringComparison.Ordinal)) { r.Error(400, "main_model_claude: default or a local model (ollama:…); pick a session's model in its chat"); return; }
            changed[k] = v;
        }
        if (data.ContainsKey("switch_carry"))  // CON-101
        {
            if (data.Str("switch_carry") is not ("auto" or "resume" or "text")) { r.Error(400, "switch_carry: auto, resume or text"); return; }
            changed["switch_carry"] = data.Str("switch_carry");
        }
        Cfg.Set(c => { foreach (var (k, v) in changed) c[k] = v?.DeepClone(); });
        if (changed.Any(kv => kv.Key.StartsWith("models_refresh_", StringComparison.Ordinal))) ModelCatalog.Wake();  // CON-552
        Resume.Poke();  // CON-228: look again with the new numbers
        r.Cfg = Cfg.Load();
        Audit.Write("settings_changed", [("user", r.User), .. changed.Select(kv => (kv.Key, kv.Value))]);
        r.Reply(200, State(r));
    }

    [GeneratedRegex(@"[^\w.\-]+")]
    private static partial Regex Unsafe();

    [GeneratedRegex(@"^[A-Za-z0-9_-]{1,32}$")]
    private static partial Regex ShellName();

    /// <summary>📎 a file, photo or pasted image as the raw body, saved with a working copy for the agent.
    /// CON-304: with `id`, `offset` and `total` the body is one piece of it (see <see cref="Piece"/>).</summary>
    static void Upload(Request r)
    {
        var n = r.ContentLength;
        var mb = r.Cfg.UploadMb;
        var name = Unsafe().Replace(Path.GetFileName(r.Q1("name") is { Length: > 0 } q ? q : "file"), "_");
        name = (name.Length > 80 ? name[^80..] : name).TrimStart('.');
        if (name.Length == 0) name = "file";
        if (Files.UploadProblem(r.Cfg, name) is { Length: > 0 } denied) { if (n > 0 && n <= mb * 1024 * 1024) r.CopyBody(System.IO.Stream.Null, n); r.Reply(400, new JsonObject { ["error"] = denied, ["reason"] = "type" }); return; }  // CON-384
        if (r.Q1("id").Length > 0) { Piece(r, name); return; }
        if (n <= 0 || n > mb * 1024 * 1024) { r.Error(413, $"empty, or bigger than {mb} MB"); return; }
        byte[]? small = null;
        if (n <= r.Cfg.ImageMb * 1024 * 1024)  // CON-54: a photo stays in memory and goes to Claude inside the message
        {
            var ms = new MemoryStream();
            if (!r.CopyBody(ms, n, r.Cfg.UploadReadTimeout)) { CutShort(r); return; }
            small = ms.ToArray();
            if (Photo(r, name, small)) return;
        }
        var (id, path, f) = Files.Create(name);
        bool whole;
        using (f)
        {
            if (small != null) f.Write(small);
            whole = small != null || r.CopyBody(f, n, r.Cfg.UploadReadTimeout);  // CON-306
        }
        if (!whole) { Directory.Delete(Path.GetDirectoryName(path)!, true); CutShort(r); return; }
        Saved(r, id, path, name);
    }

    /// <summary>CON-306: the line's fault, not the file's: the page tries again (CON-304).</summary>
    static void CutShort(Request r) => r.Reply(400, new JsonObject { ["error"] = "upload cut short", ["retry"] = true });

    /// <summary>CON-54: a small photo is kept in memory for Claude's image block and answered with its link; CON-381: and a copy goes
    /// into the file store. False when it is not a photo.</summary>
    static bool Photo(Request r, string name, byte[] data)
    {
        if (data.Length > r.Cfg.ImageMb * 1024 * 1024 || Images.Sniff(data) is not { } mime) return false;
        var (id, path, f) = Files.Create(name);
        using (f) f.Write(data);
        try { Files.Commit(r.Cfg, id, path, name, "in"); }
        catch (ArgumentException e) { r.Error(400, e.Message); return true; }
        Audit.Write("upload", ("user", r.User), ("name", name), ("size", data.Length), ("image", true));
        r.Reply(200, new JsonObject { ["image"] = Images.Keep(mime, data, id), ["id"] = id, ["link"] = "api/file?id=" + id, ["name"] = name, ["size"] = data.Length });
        return true;
    }

    /// <summary>CON-381: the written upload becomes a file of the store; the page gets its link, never the path.</summary>
    static void Saved(Request r, string id, string path, string name)
    {
        JsonObject m;
        try { m = Files.Commit(r.Cfg, id, path, name, "in"); }
        catch (ArgumentException e) { r.Error(400, e.Message); return; }
        Audit.Write("upload", ("user", r.User), ("name", name), ("size", m.Long("size")));
        r.Reply(200, new JsonObject { ["id"] = id, ["link"] = "api/file?id=" + id, ["name"] = name, ["size"] = m.Long("size"), ["kind"] = Files.Kind(m.Str("mime")) });
    }

    sealed class Part { public required MemoryStream Data; public long Total; public DateTime At; }
    /// <summary>CON-304: the unfinished uploads, by id, only in memory.</summary>
    static readonly Dictionary<string, Part> Parts = new();

    /// <summary>CON-304: one piece of an upload. It is added only whole and only at the offset the console has; any other
    /// offset is answered 409 with that offset, so the page goes on from the last byte the console really has. The last
    /// piece answers like a whole upload.</summary>
    static void Piece(Request r, string name)
    {
        var n = r.ContentLength;
        var max = r.Cfg.UploadMb * 1024 * 1024;
        var id = r.Q1("id");
        var offset = long.TryParse(r.Q1("offset"), out var o) ? o : -1;
        var total = long.TryParse(r.Q1("total"), out var tl) ? tl : 0;
        if (!UploadId().IsMatch(id) || total <= 0 || total > max || offset < 0 || n <= 0 || offset + n > total)
        {
            if (n > 0 && n <= max) r.CopyBody(System.IO.Stream.Null, n);  // CON-199: read the body before the answer
            r.Error(total > max ? 413 : 400, total > max ? $"bigger than {r.Cfg.UploadMb} MB" : "id, offset and total: a piece inside its upload");
            return;
        }
        var piece = new MemoryStream();
        if (!r.CopyBody(piece, n, r.Cfg.UploadReadTimeout)) { CutShort(r); return; }  // a piece cut short or gone quiet never counts (CON-306)
        Part? done = null;
        long have;
        lock (Parts)
        {
            var keep = TimeSpan.FromSeconds(r.Cfg.UploadKeep);
            foreach (var old in Parts.Where(kv => DateTime.UtcNow - kv.Value.At > keep).Select(kv => kv.Key).ToList()) Parts.Remove(old);
            if (!Parts.TryGetValue(id, out var part) || part.Total != total)
            {
                part = new Part { Data = new MemoryStream(), Total = total };
                if (offset == 0) Parts[id] = part;
            }
            have = part.Data.Length;
            if (offset == have)
            {
                piece.Position = 0; piece.CopyTo(part.Data);
                part.At = DateTime.UtcNow;
                have = part.Data.Length;
                if (have == total) { Parts.Remove(id); done = part; }
            }
            else { r.Reply(409, new JsonObject { ["error"] = "another offset", ["offset"] = have }); return; }
        }
        if (done == null) { r.Reply(200, new JsonObject { ["offset"] = have }); return; }
        var all = done.Data.ToArray();
        if (Photo(r, name, all)) return;
        var (fileId, path, f) = Files.Create(name);
        using (f) f.Write(all);
        Saved(r, fileId, path, name);
    }

    [GeneratedRegex(@"^[a-f0-9]{16,64}$")]
    private static partial Regex UploadId();

    /// <summary>CON-310: a local model's id in the order: "ollama:" and a model name Ollama could give.</summary>
    static bool LocalName(string? n) => n != null && LocalModelId().IsMatch(n);

    [GeneratedRegex(@"^ollama:[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$")]
    private static partial Regex LocalModelId();

    /// <summary>CON-35: ⚙︎ Restart: everything is read again from the store; run by `dalan` the process also exits
    /// (code 3) and `dalan` starts it again (AGT-39), closing the open chats (they resume when opened).</summary>
    static void Restart(Request r)
    {
        var full = ConsoleCommand.InsideAgent;
        Audit.Write("restart", ("user", r.User), ("full", full));
        Store.Reset();
        Usage.Forget();
        r.Cfg = Cfg.Load();
        r.Reply(200, new JsonObject { ["restarting"] = full, ["state"] = State(r) });
        if (!full) return;
        new Thread(() =>
        {
            Thread.Sleep(300);  // the answer reaches the page first
            Environment.Exit(3);
        }) { IsBackground = true, Name = "restart" }.Start();
    }

    static JsonObject State(Request r)
    {
        var cfg = r.Cfg;
        return new JsonObject
        {
            ["user"] = r.User, ["csrf"] = Auth.Csrf(r.Cookie!), ["accounts"] = Accounts.List(), ["signed_in"] = SignIn.Json(cfg),  // CON-452
            ["audit_refresh"] = Math.Clamp(cfg.Raw.Long("audit_refresh", 2), 1, 60),
            ["audit_window"] = Math.Clamp(cfg.Raw.Long("audit_window", 300), 200, 2000),
            ["workspaces"] = J.Arr(cfg.Roots()),
            ["projects"] = new JsonArray(cfg.Projects().Select(p => (JsonNode?)p.Json()).ToArray()), ["shell_enabled"] = cfg.ShellEnabled,
            ["chats_dir"] = Cfg.ChatsDir(),  // CON-181: where a general chat (the Chat tab) runs
            ["project_mains"] = new JsonObject(Threads.Mains(cfg).Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))),  // CON-152
            ["default_account"] = Accounts.Default(cfg), ["codex_accounts"] = CodexAccounts.List(), ["default_codex_account"] = CodexAccounts.Default(cfg), ["default_engine"] = Accounts.DefaultEngine(cfg), ["version"] = Health.VersionCheck(cfg), ["models"] = Accounts.Models(cfg),
            ["chats"] = new JsonArray(Chat.Open().Where(c => c.Sid != null).Select(c => (JsonNode?)new JsonObject { ["sid"] = c.Sid, ["account"] = c.Account, ["busy"] = c.Busy }).ToArray()),
            ["terms"] = J.Arr(Term.Keys()), ["home"] = Paths.Home, ["server_version"] = Version, ["server_commit"] = Commit, ["inside_agent"] = ConsoleCommand.InsideAgent,
            ["can_update"] = ConsoleCommand.Update != null, ["auto_update"] = cfg.AutoUpdate,
            ["working"] = Idle.Work(),  // CON-134: what keeps an automatic update from restarting now ("" when nothing)
            ["switch_wait"] = cfg.SwitchWait,
            ["send_wait"] = cfg.SendWait, ["send_retry_max"] = cfg.SendRetryMax, ["speech_wait"] = cfg.SpeechWait,
            ["account_order"] = cfg.AccountOrder(),  // CON-303
            ["plan_warn_days"] = cfg.PlanWarnDays,  // CON-449
            ["plan_pages"] = new JsonObject { ["claude"] = cfg.PlanPage("claude"), ["codex"] = cfg.PlanPage("codex") },  // CON-451
            ["usage_page_claude"] = cfg.UsagePageClaude, ["codex_reset_notice"] = cfg.CodexResetNotice,  // CON-464, CON-462
            ["upload"] = new JsonObject  // CON-304
            {
                ["chunk_kb"] = cfg.UploadChunkKb, ["tries"] = cfg.UploadTries, ["backoff"] = cfg.UploadBackoff, ["backoff_max"] = cfg.UploadBackoffMax,
                ["wait"] = cfg.UploadWait, ["max_files"] = cfg.UploadMaxFiles, ["max_mb"] = cfg.UploadMb,
            },
            ["time_gap"] = cfg.TimeGap,
            ["routing"] = RouteSettings.State(cfg),
            ["gateway_quota_min"] = cfg.GatewayQuotaMin(),  // CON-570: AI accounts
            ["thread_defaults"] = new JsonObject  // CON-121, CON-122
            {
                ["parallel"] = cfg.ParallelThreads, ["idle"] = cfg.ThreadIdle, ["engine"] = cfg.ThreadEngine, ["mode"] = cfg.ThreadMode, ["limit_warn"] = cfg.ThreadLimitWarn,
                ["max"] = cfg.ThreadMax, ["max_range"] = new JsonArray(Cfg.ThreadMaxLow, Cfg.ThreadMaxHigh),  // CON-563
            },
            ["main_defaults"] = cfg.MainDefaults(), ["main_saved"] = Cfg.MainSaved(),  // CON-142
            ["compact"] = new JsonObject  // CON-100, CON-101
            {
                ["auto"] = cfg.CompactAuto, ["min_tokens"] = cfg.CompactMinTokens, ["idle"] = cfg.CompactIdle, ["cache"] = cfg.CompactCache,
                ["before_switch"] = cfg.CompactBeforeSwitch, ["switch_carry"] = cfg.SwitchCarry, ["carry_max_chars"] = cfg.CarryMaxChars,
            },
        };
    }

    // ---- event streams ---------------------------------------------------------------------------------------------
    /// <summary>Register the stream, tell the page its id, join the hub, keep it open (pings) until the page goes.</summary>
    static void Stream(Request r, Sse sse, Action<JsonObject> on, Hub hub)
    {
        var id = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        lock (Streams) Streams[id] = (r.User, on);
        try
        {
            if (!sse.Send(new JsonObject { ["t"] = "stream", ["id"] = id })) return;
            hub.Join(sse);
            while (!sse.Wait(TimeSpan.FromSeconds(PingSec))) if (!sse.Ping()) break;
        }
        finally
        {
            lock (Streams) Streams.Remove(id);
            hub.Leave(sse);
        }
    }

    static JsonObject Setup(Request r, params string[] keys)
    {
        var o = new JsonObject();
        foreach (var k in keys) if (r.Q1(k).Length > 0) o[k] = r.Q1(k);
        return o;
    }

    // CON-557, CON-559: the account the page names, also one deleted since (its chat says so); with none named, one that may get work
    static string Account(Request r) => Accounts.ValidName(r.Q1("account")) ? r.Q1("account") : AccountGate.ForNew(r.Cfg, "claude");
    static string CodexAccount(Request r) => Accounts.ValidName(r.Q1("codex_account")) ? r.Q1("codex_account") : AccountGate.ForNew(r.Cfg, "codex");

    static void SseChat(Request r)
    {
        var sid = r.Q1("sid") is { Length: > 0 } s ? s : null;
        var fork = r.Q1("fork") == "1";
        (Chat?, string) Open() => Chat.Open(r.Cfg, sid, Account(r), CodexAccount(r), r.Q1("cwd") is { Length: > 0 } c ? c : null, r.User,
            Setup(r, "engine", "model", "effort", "mode"), fork, r.Q1("project") is { Length: > 0 } p ? p : null);
        var (chat, why) = (sid == null || fork) && r.Q1("new") is { Length: > 0 and <= 64 } name ? Chat.OpenNamed(name, r.User, Open) : Open();  // CON-493
        var sse = r.Sse();
        if (chat == null)
        {
            var ev = new JsonObject { ["t"] = "error", ["text"] = why, ["fatal"] = true };
            if (sid != null && (why.Contains("running") || why.Contains("another process")))  // the page offers a copy, and stopping a background agent
                (ev["locked"], ev["stoppable"]) = (true, Sessions.Stoppable(r.Cfg, sid) != 0);
            sse.Send(ev);
            sse.Wait(TimeSpan.FromSeconds(15));  // the page closes it: a gateway can drop the last event when the server closes at once
            return;
        }
        Stream(r, sse, m =>
        {
            if (m.Str("t") == "close") { chat.Close("closed by owner"); sse.Close(); }
            else if (m.Str("t") == "ping") sse.Send(new JsonObject { ["t"] = "pong" });  // CON-61: only this stream
            else chat.OnClient(m);
        }, chat);
    }

    static void SseTerm(Request r)
    {
        var kind = r.Q1("kind") is "shell" or "codex" ? r.Q1("kind") : "claude";
        var name = r.Q1("name") is { Length: > 0 } nm ? nm : "main";
        if (!ShellName().IsMatch(name)) { r.Sse().Send(new JsonObject { ["t"] = "error", ["text"] = "bad shell name" }); return; }  // CON-71
        if (kind == "shell")
        {
            var fresh = Math.Max(r.Cookie!.Num("at"), r.Cookie.Num("iat"));
            if (Sessions.Now - fresh > r.Cfg.ShellReauth && !Term.Exists("shell:" + name))
            {
                var s = r.Sse();
                s.Send(new JsonObject { ["t"] = "reauth", ["text"] = "the shell needs a fresh login" });
                return;
            }
        }
        _ = int.TryParse(r.Q1("cols"), out var cols);
        _ = int.TryParse(r.Q1("rows"), out var rows);
        var (term, why) = Term.Open(r.Cfg, kind, r.Q1("sid") is { Length: > 0 } sid ? sid : null, Account(r), name, r.User,
            Setup(r, "model", "effort", "cwd"), cols > 0 ? cols : 100, rows > 0 ? rows : 30);
        var sse = r.Sse();
        if (term == null) { sse.Send(new JsonObject { ["t"] = "error", ["text"] = why }); return; }
        if (cols > 0 && rows > 0) term.Resize(cols, rows);
        Stream(r, sse, m =>
        {
            switch (m.Str("t"))
            {
                case "in": term.Write(m.Str("d")); break;
                case "resize": term.Resize((int)m.Long("cols", 100), (int)m.Long("rows", 30)); break;
                case "kill": term.Kill(); break;
            }
        }, term);
    }

    // ---- serve -------------------------------------------------------------------------------------------------------
    public static int Serve()
    {
        var cfg = Cfg.Load();
        if (!IPAddress.TryParse(cfg.Bind, out var ip) || !IPAddress.IsLoopback(ip))
        {
            System.Console.Error.WriteLine($"refusing to bind {cfg.Bind}: the console listens on loopback only (Dalan forwards to it)");
            return 2;
        }
        if (!OperatingSystem.IsWindows() && Libc.GetEUid() == 0)
        {
            System.Console.Error.WriteLine("refusing to run as root: run it as your own user");
            return 2;
        }
        Store.Secret("cookie");
        LocalLogin.Begin();
        // CON-469: the port first. It says that no other console runs here; only then the files of an earlier run may go.
        var srv = new HttpServer(ip, cfg.Port, Handle);
        for (var until = Environment.TickCount64 + (ConsoleCommand.InsideAgent ? cfg.PortWait * 1000 : 0); ; Thread.Sleep(200))  // the console before it may still be closing
        {
            try { srv.Start(); break; }
            catch (System.Net.Sockets.SocketException e)
            {
                if (Tunnel.Ending) return 0;
                if (Environment.TickCount64 < until) continue;
                System.Console.Error.WriteLine($"cannot listen on {cfg.Bind}:{cfg.Port}: {e.Message}");
                return 2;
            }
        }
        Tunnel.Serving(srv);
        if (Directory.Exists(Paths.Runtime))  // settings files of a previous run (tokens): gone
            foreach (var f in Directory.EnumerateFiles(Paths.Runtime)) File.Delete(f);
        ConsoleNetwork.Start();
        new Thread(Chat.Reaper) { IsBackground = true, Name = "reaper" }.Start();
        new Thread(Chat.Compactor) { IsBackground = true, Name = "compactor" }.Start();  // CON-100
        Updates.Serving = true;
        new Thread(Updates.Timer) { IsBackground = true, Name = "auto-update" }.Start();  // CON-67
        new Thread(PrWatch.Loop) { IsBackground = true, Name = "pr-watch" }.Start();  // CON-92
        new Thread(ModelCatalog.Loop) { IsBackground = true, Name = "models-loop" }.Start();  // CON-552
        new Thread(Sources.Loop) { IsBackground = true, Name = "sources" }.Start();  // CON-128
        AppDomain.CurrentDomain.ProcessExit += (_, _) => { Threads.ShuttingDown = true; foreach (var c in Chat.Open()) c.Close("server stopped"); OwnerTasks.StopRewrites(); };
        Threads.Recover(cfg);  // CON-146, CON-333: reconcile the old queue before any new turn or resume
        new Thread(Resume.Loop) { IsBackground = true, Name = "resume" }.Start();  // CON-228
        Gateway.Recover();  // CON-514: before its port opens
        OwnerTasks.Recover();  // CON-589: what the restart cut
        new Thread(OwnerTasks.Loop) { IsBackground = true, Name = "tasks" }.Start();
        new Thread(Gateway.Loop) { IsBackground = true, Name = "gateway-loop" }.Start();
        Audit.Write("server_start", ("bind", $"{cfg.Bind}:{srv.Port}"), ("enabled", cfg.Enabled), ("version", Version));
        System.Console.WriteLine($"dalan console on http://{cfg.Bind}:{srv.Port} ({(cfg.Enabled ? "on" : "OFF")})");
        Tunnel.Ready(srv.Port, Version);
        srv.Run();
        return 0;
    }
}
