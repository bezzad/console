using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>The only handler of the AI Gateway's port (docs/AI-GATEWAY.md): only gateway calls and nothing of the console. The gate runs before
/// anything of the body is read, and what it does not know it refuses (CON-501, CON-502). No prompt, answer or token is logged.</summary>
static class GatewayApi
{
    const string Root = "/api/v1/ai/requests";
    static readonly string[] Single = ["Host", "Authorization", "Content-Length", "Content-Type", "Idempotency-Key"];
    static readonly string[] Fields = ["source", "title", "prompt", "system_prompt", "engine", "model", "effort", "timeout_seconds", "account", "project", "files"];

    public static void Handle(Request r)
    {
        try { Route(r, Cfg.Load()); }
        catch (Exception e) when (e is not (IOException or System.Net.Sockets.SocketException) && !r.Sent)
        {
            Health.Error($"gateway: {e.GetType().Name}");
            Refuse(r, 500, "internal_error", "The console could not handle the call.");
        }
    }

    static void Route(Request r, Cfg cfg)
    {
        if (r.Socket.RemoteEndPoint is not IPEndPoint peer || !IPAddress.IsLoopback(peer.Address)) return;
        r.Unread = r.H("Content-Length") is not ("" or "0") || r.Headers.ContainsKey("Transfer-Encoding");
        var port = cfg.GatewayPort();
        var host = r.H("Host");
        if (!host.Equals($"127.0.0.1:{port}", StringComparison.Ordinal) && !host.Equals($"localhost:{port}", StringComparison.OrdinalIgnoreCase))
        {
            Refuse(r, 403, "host_refused", "The Host header is not this gateway.");
            return;
        }
        if (r.Headers.Keys.Any(h => h.Equals("Origin", StringComparison.OrdinalIgnoreCase) || h.StartsWith("Sec-Fetch-", StringComparison.OrdinalIgnoreCase)))
        {
            Refuse(r, 403, "browser_refused", "A web page cannot use this API.");
            return;
        }
        if (r.Headers.Keys.Any(h => LocalLogin.Forwarded(h) || h.Equals(AgentProof.Header, StringComparison.OrdinalIgnoreCase)))
        {
            Refuse(r, 403, "forwarded_refused", "A call through a proxy or a tunnel is refused.");
            return;
        }
        if (Single.FirstOrDefault(r.Twice.Contains) is { } twice)
        {
            if (twice == "Content-Length") Refuse(r, 411, "length_required", "One Content-Length is needed.");
            else if (twice == "Authorization") Unauthorized(r, cfg);
            else Refuse(r, 400, "invalid_field", "A header came twice.");
            return;
        }
        if (!Signed(r, cfg)) return;

        var parts = r.Path.StartsWith(Root, StringComparison.Ordinal) && (r.Path.Length == Root.Length || r.Path[Root.Length] == '/')
            ? r.Path[Root.Length..].Split('/') : null;  // "" | "", id | "", id, "cancel"
        var options = r.Path == "/api/v1/ai/options";
        var allow = options ? "GET" : parts switch { [""] => "POST", ["", ""] => "", ["", _] => "GET", ["", _, "cancel"] => "POST", _ => "" };
        var make = allow == "POST" && parts!.Length == 1;
        if (Slow(make && r.Method == "POST" ? Made : Reads, cfg.Gateway(make && r.Method == "POST" ? "gateway_rate" : "gateway_read_rate")) is > 0 and var wait)
        {
            Refuse(r, 429, "rate_limited", "Too many calls in a minute.", wait);
            return;
        }
        if (allow == "") { Refuse(r, 404, "not_found", "There is no such address."); return; }
        if (r.Method != allow)
        {
            Refuse(r, 405, "method_not_allowed", "This address does not take this method.", 0, ("Allow", allow));
            return;
        }
        if (options) { r.Reply(200, Options(cfg)); return; }
        if (make) { Make(r, cfg); return; }
        var id = parts![1];
        if (!Gateway.IdRe().IsMatch(id) || Gateway.Read(id) is not { } found) { Refuse(r, 404, "not_found", "There is no such request."); return; }
        if (parts.Length == 3)
        {
            Gateway.Cancel(id);
            found = Gateway.Read(id) ?? found;
        }
        r.Reply(200, found);
    }

    // CON-542: project names are free text, so omit names that look like paths, addresses or credentials.
    static JsonObject Options(Cfg cfg)
    {
        static bool Safe(string name) => !name.Any(c => char.IsControl(c) || c is '/' or '\\' or '@' or ':')
            && !name.StartsWith("cgw_", StringComparison.Ordinal) && !name.StartsWith("sk-", StringComparison.Ordinal);
        var accounts = new JsonArray();
        void Add(string engine, JsonArray list, string program)
        {
            var installed = Proc.Which(program) != null && !cfg.Raw.Strings("engines_off").Contains(engine);
            foreach (var row in list)
            {
                var name = row.Str("name");
                if (!Accounts.ValidName(name) || !Safe(name)) continue;
                accounts.Add((JsonNode)new JsonObject
                {
                    ["name"] = name, ["engine"] = engine,
                    ["usable"] = installed && row.Bool("ready", true) && Accounts.Blocked(cfg, engine, name).Length == 0,
                });
            }
        }
        Add("claude", Accounts.List(), cfg.Claude);
        Add("codex", CodexAccounts.List(), cfg.Codex);
        return new JsonObject
        {
            ["accounts"] = accounts,
            ["projects"] = cfg.GatewayProjects() ? J.Arr(cfg.Projects().Select(p => p.Name).Where(Safe)) : new JsonArray(),
        };
    }

    static void Refuse(Request r, int status, string code, string message, int retry = 0, params (string, string)[] headers)
    {
        if (retry > 0) headers = [.. headers, ("Retry-After", retry.ToString(System.Globalization.CultureInfo.InvariantCulture))];
        r.Reply(status, new JsonObject { ["error"] = new JsonObject { ["code"] = code, ["message"] = message } }, headers);
    }

    // ---- the token and the limits (CON-501, CON-503) -------------------------------------------------------------------------
    static readonly object Gate = new();
    static readonly Queue<long> Made = new(), Reads = new(), Wrong = new();

    /// <summary>0 and the call is counted, or the seconds until one of this minute's calls is old.</summary>
    static int Slow(Queue<long> calls, int most)
    {
        lock (Gate)
        {
            var now = Environment.TickCount64;
            while (calls.Count > 0 && now - calls.Peek() >= 60_000) calls.Dequeue();
            if (calls.Count >= most) return (int)Math.Max(1, (calls.Peek() + 60_000 - now + 999) / 1000);
            calls.Enqueue(now);
            return 0;
        }
    }

    static bool Signed(Request r, Cfg cfg)
    {
        var header = r.H("Authorization");
        var why = header.StartsWith("Bearer ", StringComparison.Ordinal) ? GatewayToken.Check(header[7..]) : "wrong";
        if (why == "") return true;
        if (why == "wrong") Unauthorized(r, cfg);
        else Refuse(r, 503, "token_unsafe", "The token file is not safe to use: make a new token in the console.", 60);
        return false;
    }

    static int untold;
    static long told = long.MinValue / 2;

    /// <summary>Wrong tokens are counted and after `gateway_fail_max` of them a minute get 429. The right one is never stopped.</summary>
    static void Unauthorized(Request r, Cfg cfg)
    {
        var wait = Slow(Wrong, cfg.Gateway("gateway_fail_max"));
        lock (Gate) untold++;
        Told(false);
        if (wait > 0) Refuse(r, 429, "rate_limited", "Too many wrong tokens.", wait);
        else Refuse(r, 401, "unauthorized", "The token is missing or wrong.", 0, ("WWW-Authenticate", "Bearer"));
    }

    /// <summary>The audit of refused tokens: one line at once, then at most one a minute with the count, so guessing cannot fill it.</summary>
    public static void Told(bool now)
    {
        int count;
        lock (Gate)
        {
            if (untold == 0 || (!now && Environment.TickCount64 - told < 60_000)) return;
            (count, untold, told) = (untold, 0, Environment.TickCount64);
        }
        Audit.Write("gateway_refused", ("why", "token"), ("count", count));
    }

    // ---- a new request (CON-504, CON-505) ------------------------------------------------------------------------------------
    static void Make(Request r, Cfg cfg)
    {
        if (r.Headers.ContainsKey("Transfer-Encoding") || !long.TryParse(r.H("Content-Length"), System.Globalization.NumberStyles.None, null, out var length))
        {
            Refuse(r, 411, "length_required", "The body needs a Content-Length.");
            return;
        }
        if (length > cfg.Gateway("gateway_body_kb") * 1024L) { Refuse(r, 413, "body_too_large", "The body is too large."); return; }
        if (!r.H("Content-Type").Split(';')[0].Trim().Equals("application/json", StringComparison.OrdinalIgnoreCase))
        {
            Refuse(r, 415, "unsupported_media_type", "The body is application/json.");
            return;
        }
        var bytes = new MemoryStream();
        if (!r.CopyBody(bytes, length)) return;
        r.Unread = false;
        r.Whole();
        if (Parse(bytes.ToArray()) is not { } body) { Refuse(r, 400, "bad_json", "The body is not one JSON object."); return; }
        if (Read(r, cfg, body) is not { } item) return;
        if (!Gateway.Takes) { Refuse(r, 503, "stopping", "The console stops.", 5); return; }
        var hash = GatewayBody.Hash(body);
        if (Known(r, item, hash)) return;
        item.Hash = hash;
        var code = Gateway.Add(cfg, item);
        if (code == "") r.Reply(202, new JsonObject { ["request_id"] = item.Id, ["status"] = "queued" }, ("Location", $"{Root}/{item.Id}"));
        else if (code == "known") Known(r, item, hash);
        else if (code == "queue_full") Refuse(r, 429, code, "Too many requests wait.", 30);
        else Refuse(r, 503, code, code == "stopping" ? "The console stops." : "The console could not save the request.", 5);
    }

    /// <summary>Answer for a key that this source used before; false when it did not.</summary>
    static bool Known(Request r, GatewayItem item, string hash)
    {
        if (Gateway.Known(item.Source, item.Key, hash) is not { } k) return false;
        if (!k.Same) Refuse(r, 409, "idempotency_conflict", "This key came before with another body.");
        else r.Reply(200, new JsonObject { ["request_id"] = k.Id, ["status"] = k.Status }, ("Location", $"{Root}/{k.Id}"));
        return true;
    }

    /// <summary>Strict JSON: UTF-8, one object, no name twice, nothing after it.</summary>
    static JsonObject? Parse(byte[] bytes)
    {
        try
        {
            var text = new UTF8Encoding(false, true).GetString(bytes);
            using var doc = JsonDocument.Parse(text);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return null;
            var names = new HashSet<string>(StringComparer.Ordinal);
            if (doc.RootElement.EnumerateObject().Any(p => !names.Add(p.Name))) return null;
            return (JsonObject)JsonNode.Parse(text)!;
        }
        catch (Exception e) when (e is JsonException or DecoderFallbackException or InvalidOperationException or ArgumentException) { return null; }
    }

    /// <summary>The checked request, or null after the refusal.</summary>
    static GatewayItem? Read(Request r, Cfg cfg, JsonObject body)
    {
        GatewayItem? No(int status, string code, string message) { Refuse(r, status, code, message); return null; }
        GatewayItem? Invalid(string name) => No(400, "invalid_field", $"The field \"{name}\" is not valid.");

        if (body.Any(p => !Fields.Contains(p.Key))) return No(400, "unknown_field", "The body has a field this API does not know.");
        var text = new Dictionary<string, string>();
        foreach (var name in Fields.Where(n => n is not ("timeout_seconds" or "files") && body.ContainsKey(n)))
        {
            if (body[name] is not JsonValue v || v.GetValueKind() != JsonValueKind.String) return Invalid(name);
            string s;
            try { s = v.GetValue<string>(); }
            catch (InvalidOperationException) { return Invalid(name); }  // half of a pair of characters
            if (s.Contains('\0')) return Invalid(name);
            text[name] = s;
        }
        string Of(string name, string missing = "") => text.TryGetValue(name, out var s) ? s : missing;

        var source = Of("source");
        if (source.Length is 0 or > 40 || source.Any(char.IsControl) || Sources.Readable(source).Length == 0) return Invalid("source");
        var prompt = Of("prompt");
        if (string.IsNullOrWhiteSpace(prompt)) return Invalid("prompt");
        if (Of("title").Length > 120) return Invalid("title");
        var engine = Of("engine", "auto");
        if (engine is not ("auto" or "claude" or "codex")) return Invalid("engine");
        var model = Of("model", "auto");
        if (model.Length == 0 || model.StartsWith('-') || model.Any(c => char.IsWhiteSpace(c) || char.IsControl(c))) return Invalid("model");
        var effort = Of("effort", "medium");
        if (effort is not ("low" or "medium" or "high" or "xhigh" or "max")) return Invalid("effort");
        var timeout = cfg.Gateway("gateway_timeout");
        if (body.ContainsKey("timeout_seconds"))
        {
            if (body["timeout_seconds"] is not JsonValue n || n.GetValueKind() != JsonValueKind.Number || !int.TryParse(n.ToJsonString(), System.Globalization.NumberStyles.None, null, out timeout)
                || timeout < 10 || timeout > cfg.Gateway("gateway_timeout_max")) return Invalid("timeout_seconds");
        }
        var account = Of("account");
        if (text.ContainsKey("account") && !Accounts.ValidName(account)) return Invalid("account");
        var key = "";
        if (r.Headers.TryGetValue("Idempotency-Key", out var given))
        {
            if (given.Length is 0 or > 128 || given.Any(c => c is < '!' or > '~')) return Invalid("Idempotency-Key");
            key = given;
        }

        var project = Of("project");
        if (text.ContainsKey("project") && (string.IsNullOrWhiteSpace(project) || project.Any(char.IsControl))) return Invalid("project");
        var files = new List<string>();
        if (body.ContainsKey("files"))
        {
            if (project.Length == 0 || body["files"] is not JsonArray list || list.Count > cfg.Gateway("gateway_files_max")) return Invalid("files");
            foreach (var file in list)
            {
                string path;
                try { path = file.Text(); }
                catch (InvalidOperationException) { return Invalid("files"); }
                if (string.IsNullOrWhiteSpace(path) || path.Any(char.IsControl)) return Invalid("files");
                files.Add(path);
            }
        }
        var item = new GatewayItem { Source = source, Key = key, Project = project, Files = files };
        if (item.InProject)
        {
            // A retry still identifies the original request when a folder or setting has changed.
            if (key.Length > 0 && Known(r, item, GatewayBody.Hash(body))) return null;
            if (item.CheckProject(cfg) is { Length: > 0 } why) return No(422, why, Gateway.Words(why));
        }
        if (account.Length > 0)
        {
            var claude = engine != "codex" && Accounts.Exists(account);
            var codex = engine != "claude" && CodexAccounts.Exists(account);
            if (claude && codex) return No(422, "account_ambiguous", "Both engines have this account: name the engine.");
            if (!claude && !codex) return No(422, "unknown_account", "There is no such account.");
            engine = claude ? "claude" : "codex";
            if (Accounts.Blocked(cfg, engine, account).Length > 0) return No(422, "account_suspended", "The account is suspended.");
        }
        if (model != "auto")
        {
            var found = Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache")).Where(m => m.Id == model && (engine == "auto" || m.Engine == engine)).ToList();
            if (found.Count == 0) return No(422, "model_unavailable", "The model is not on in the console.");
            if (item.InProject && engine == "auto" && found.All(m => m.Engine == found[0].Engine)) engine = found[0].Engine;
            if (body.ContainsKey("effort") && !found.Any(m => m.Efforts.Count == 0 || m.Efforts.Contains(effort)))
                return No(422, "effort_unsupported", "The model does not have this effort.");
        }
        if (item.InProject && engine != "auto" && !cfg.SupportsProject(engine)) return No(422, "mode_unsupported", Gateway.Words("mode_unsupported"));
        if (!item.InProject && engine != "auto" && TextOnly.State(cfg, engine).State is "failed" or "missing")
            return No(422, "text_only_unavailable", "The console could not prove that the engine has no tools.");

        var title = Of("title").Trim();
        if (title.Length == 0) title = prompt.Trim().Split('\n')[0].Trim();
        item.Title = title.Length > 120 ? title[..120] : title;
        (item.Prompt, item.SystemPrompt) = (prompt, Of("system_prompt"));
        (item.Engine, item.Model, item.Effort, item.Timeout, item.Account) = (engine, model, effort, timeout, account);
        return item;
    }
}
