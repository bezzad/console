using System.Net;
using System.Net.Sockets;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>One request of the AI Gateway. The two prompts are here only until it is final, the answer only in its file.</summary>
sealed class GatewayItem
{
    public string Id = "", Source = "", Title = "", Prompt = "", SystemPrompt = "", Engine = "auto", Model = "auto", Effort = "medium", Account = "";
    public string Key = "", Hash = "", Status = "queued", RunEngine = "", RunModel = "", RunAccount = "", Code = "";
    public int Timeout, PromptChars, ResultChars;
    public long Seq;
    public bool Free;
    public DateTimeOffset Created;
    public DateTimeOffset? Started, Finished;
    public Chat? Chat;  // the open chat that runs it

    public string Name => Sources.Readable(Source);
    public bool Open => Status is "queued" or "running";

    static JsonNode? At(DateTimeOffset? t) => t?.ToUnixTimeMilliseconds();
    static DateTimeOffset? Time(JsonObject o, string key) => o.Long(key) is > 0 and var ms ? DateTimeOffset.FromUnixTimeMilliseconds(ms) : null;

    public JsonObject Json(string? result)
    {
        var o = new JsonObject
        {
            ["id"] = Id, ["source"] = Source, ["title"] = Title, ["engine"] = Engine, ["model"] = Model, ["effort"] = Effort, ["account"] = Account, ["key"] = Key, ["hash"] = Hash,
            ["status"] = Status, ["run_engine"] = RunEngine, ["run_model"] = RunModel, ["run_account"] = RunAccount, ["free"] = Free, ["code"] = Code, ["timeout"] = Timeout,
            ["prompt_chars"] = PromptChars, ["result_chars"] = ResultChars, ["created"] = At(Created), ["started"] = At(Started), ["finished"] = At(Finished),
        };
        if (Open) (o["prompt"], o["system"]) = (Prompt, SystemPrompt);
        else if (result != null) o["result"] = result;
        return o;
    }

    public static GatewayItem From(JsonObject o) => new()
    {
        Id = o.Str("id"), Source = o.Str("source"), Title = o.Str("title"), Engine = o.Str("engine"), Model = o.Str("model"), Effort = o.Str("effort"), Account = o.Str("account"),
        Key = o.Str("key"), Hash = o.Str("hash"), Status = o.Str("status"), RunEngine = o.Str("run_engine"), RunModel = o.Str("run_model"), RunAccount = o.Str("run_account"),
        Free = o.Bool("free"), Code = o.Str("code"), Timeout = (int)o.Long("timeout"), PromptChars = (int)o.Long("prompt_chars"), ResultChars = (int)o.Long("result_chars"),
        Created = Time(o, "created") ?? DateTimeOffset.UnixEpoch, Started = Time(o, "started"), Finished = Time(o, "finished"), Prompt = o.Str("prompt"), SystemPrompt = o.Str("system"),
    };
}

/// <summary>The Local AI Gateway (docs/AI-GATEWAY.md): its port, and the requests with their states. Each change of a request is under one
/// lock and on disk before anything acts on it, and the first final state wins. This lock is the last one: nothing here takes a chat's or
/// the queue's lock while it holds it.</summary>
static partial class Gateway
{
    static readonly byte[] Magic = "DLG1"u8.ToArray();
    static readonly object Gate = new(), Door = new();
    static readonly Dictionary<string, GatewayItem> Items = new();
    static long seq;

    static string Folder => Path.Combine(Paths.Gateway, "requests");

    [GeneratedRegex(@"\Areq_[0-9a-f]{32}\z")]
    public static partial Regex IdRe();

    // ---- the port (CON-500) ------------------------------------------------------------------------------------------------
    static HttpServer? server;
    static volatile string state = "off";

    public static string State => state;
    /// <summary>The gateway takes requests: its port is open and the console does not stop.</summary>
    public static bool Takes => state == "on" && !Threads.ShuttingDown;

    /// <summary>Open, move or close the port as the settings say; off also ends every open request.</summary>
    public static void Apply(Cfg cfg)
    {
        lock (Door)
        {
            var port = cfg.GatewayPort();
            var want = cfg.Enabled && cfg.GatewayOn() && port != cfg.Port;
            if (server != null && (!want || server.Port != port))
            {
                state = "off";
                server.Stop();
                server = null;
            }
            if (!want) state = "off";
            else if (server == null)
            {
                var s = new HttpServer(IPAddress.Loopback, port, GatewayApi.Handle, () => Cfg.Load().Gateway("gateway_connections"), () => Cfg.Load().Gateway("gateway_read_timeout"));
                try
                {
                    GatewayToken.Ensure();
                    s.Start();
                }
                catch (SocketException) { state = "port_in_use"; return; }
                server = s;
                state = "on";
                new Thread(s.Run) { IsBackground = true, Name = "gateway" }.Start();
                TextOnly.Again();
                foreach (var engine in Engines) TextOnly.Look(cfg, engine, Move);  // CON-519: known before the first request
            }
        }
        if (state == "off") EndAll("cancelled", "gateway_off");
    }

    static readonly string[] Engines = ["claude", "codex"];

    /// <summary>GET /api/gateway: what Settings shows. Never the token.</summary>
    public static JsonObject Json(Cfg cfg)
    {
        int queued, running;
        lock (Gate) (queued, running) = (Items.Values.Count(i => i.Status == "queued"), Items.Values.Count(i => i.Status == "running"));
        return new JsonObject
        {
            ["on"] = cfg.GatewayOn(), ["port"] = cfg.GatewayPort(), ["state"] = state, ["address"] = $"http://127.0.0.1:{cfg.GatewayPort()}", ["token_path"] = Paths.GatewayToken,
            ["queued"] = queued, ["running"] = running,
            ["engines"] = new JsonArray(Engines.Select(e =>
            {
                var (check, why) = TextOnly.State(cfg, e);
                return (JsonNode?)new JsonObject { ["name"] = e, ["check"] = check, ["why"] = why.Length > 0 ? why : null };
            }).ToArray()),
        };
    }

    /// <summary>Once a second: the port as the settings say (also after a command), the two times, the old records. The queue is asked again
    /// every `resume_tick`, for an account that has room again.</summary>
    public static void Loop()
    {
        for (var n = 0L; ; n++)
        {
            Thread.Sleep(1000);
            if (Threads.ShuttingDown) return;
            try
            {
                var cfg = Cfg.Load();
                Apply(cfg);
                Times(cfg);
                Keep(cfg);
                GatewayApi.Told(false);
                if (n % cfg.ResumeTick == 0 && Waiting) Threads.Schedule(cfg);
            }
            catch (Exception e) { Health.Error($"gateway: {e.GetType().Name}"); }
        }
    }

    // ---- the records (CON-514, CON-518) ----------------------------------------------------------------------------------------
    static void Save(GatewayItem i, string? result = null) =>
        Paths.WriteAtomic(Path.Combine(Folder, i.Id), Seal.Lock(Store.AuditKey(), Encoding.UTF8.GetBytes(J.Dump(i.Json(result))), Magic));

    static JsonObject? Load(string id)
    {
        try { return Seal.Open(Store.AuditKey(), File.ReadAllBytes(Path.Combine(Folder, id)), Magic) is { } plain ? J.Obj(Encoding.UTF8.GetString(plain)) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>After a start, before the port opens: a request that waited waits on, one that ran failed and never runs again.</summary>
    public static void Recover()
    {
        TextOnly.Run.Clean();
        if (!Directory.Exists(Folder)) return;
        lock (Gate)
        {
            var found = new List<GatewayItem>();
            foreach (var f in Directory.EnumerateFiles(Folder).ToList())
            {
                var id = Path.GetFileName(f);
                if (!IdRe().IsMatch(id)) { if (f.EndsWith(".tmp", StringComparison.Ordinal)) File.Delete(f); continue; }
                if (Load(id) is { } o && o.Str("id") == id) found.Add(GatewayItem.From(o));
                else Health.Error("gateway: the file of a request cannot be read");
            }
            foreach (var i in found.OrderBy(i => i.Created))
            {
                i.Seq = ++seq;
                Items[i.Id] = i;
                if (i.Status != "running") continue;
                try { Finish(i, "failed", "interrupted_by_restart", null); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Health.Error($"gateway: {e.GetType().Name}"); }
            }
        }
    }

    static void Keep(Cfg cfg)
    {
        var old = DateTimeOffset.UtcNow.AddHours(-cfg.Gateway("gateway_keep_hours"));
        lock (Gate)
        {
            var done = Items.Values.Where(i => !i.Open).OrderByDescending(i => i.Finished).ThenByDescending(i => i.Seq).ToList();
            foreach (var i in done.Where((i, at) => at >= cfg.Gateway("gateway_keep_max") || i.Finished < old))
            {
                File.Delete(Path.Combine(Folder, i.Id));
                Items.Remove(i.Id);
            }
        }
    }

    // ---- the calls (CON-504 to CON-507) ------------------------------------------------------------------------------------------
    /// <summary>The request this source made with this key: (its id, status, the same body?), or null.</summary>
    public static (string Id, string Status, bool Same)? Known(string source, string key, string hash)
    {
        lock (Gate) return Find(source, key) is { } i ? (i.Id, i.Status, i.Hash == hash) : null;
    }

    static GatewayItem? Find(string source, string key) => key.Length == 0 ? null : Items.Values.FirstOrDefault(i => i.Key == key && i.Source == source);

    /// <summary>Save a new request, on disk before the program hears of it. "" when it is made, "known" when its key came at the same moment,
    /// else the code of the refusal.</summary>
    public static string Add(Cfg cfg, GatewayItem i)
    {
        lock (Gate)
        {
            if (!Takes) return "stopping";
            if (Find(i.Source, i.Key) != null) return "known";
            if (Items.Values.Count(x => x.Status == "queued") >= cfg.Gateway("gateway_queue_max")) return "queue_full";
            (i.Id, i.Seq, i.Created, i.PromptChars) = ("req_" + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16)), ++seq, DateTimeOffset.UtcNow, i.Prompt.Length);
            try { Save(i); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                Health.Error($"gateway: {e.GetType().Name}");
                return "storage_error";
            }
            Items[i.Id] = i;
        }
        Log(i);
        Move();
        return "";
    }

    /// <summary>The JSON of a request (docs/AI-GATEWAY.md), or null.</summary>
    public static JsonObject? Read(string id)
    {
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var i)) return null;
            var result = i.Status == "completed" ? Load(id)?["result"].Text() : null;
            static JsonNode? At(DateTimeOffset? t) => t?.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture);
            static JsonNode? Or(string s) => s.Length > 0 ? s : null;
            return new JsonObject
            {
                ["request_id"] = i.Id, ["status"] = i.Status, ["result"] = result, ["engine"] = Or(i.RunEngine), ["model"] = Or(i.RunModel),
                ["error"] = i.Code.Length > 0 ? new JsonObject { ["code"] = i.Code, ["message"] = Words(i.Code) } : null,
                ["created_at"] = At(i.Created), ["started_at"] = At(i.Started), ["finished_at"] = At(i.Finished),
            };
        }
    }

    /// <summary>CON-515: expose the state only, including after a restart. A copy shares the folder but cannot stop the original.</summary>
    public static string? SessionStatus(string? sid, string cwd, string? request = null)
    {
        var id = request ?? ("req_" + Path.GetFileName(cwd));
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var item)) return null;
            return !item.Open || request != null || (sid != null && item.Chat?.Sid == sid) ? item.Status : null;
        }
    }

    public static void Cancel(string id) => End(id, "cancelled", "cancelled_by_client");

    // ---- the ends --------------------------------------------------------------------------------------------------------------
    /// <summary>Under the lock: the first final state of a request, saved before it is shown. The prompts go.</summary>
    static void Finish(GatewayItem i, string status, string code, string? result)
    {
        var before = (i.Status, i.Code, i.Finished, i.ResultChars, i.Prompt, i.SystemPrompt);
        (i.Status, i.Code, i.Finished, i.ResultChars) = (status, code, DateTimeOffset.UtcNow, result?.Length ?? 0);
        (i.Prompt, i.SystemPrompt) = ("", "");
        try { Save(i, result); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Health.Error($"gateway: {e.GetType().Name}");
            if (before.Status == "queued" && status != "cancelled") { (i.Status, i.Code, i.Finished, i.ResultChars, i.Prompt, i.SystemPrompt) = before; throw; }
            // The disk says "running" (or "queued"): it can only fail now, and after a restart it does not run again unless it never ran.
            (i.Status, i.Code, i.ResultChars) = ("failed", "storage_error", 0);
        }
        Log(i);
    }

    /// <summary>End a request from outside its chat, and stop the chat (outside the lock).</summary>
    static void End(string id, string status, string code)
    {
        Chat? chat;
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var i) || !i.Open) return;
            Finish(i, status, code, null);
            (chat, i.Chat) = (i.Chat, null);
        }
        chat?.Drop();
        Move();
    }

    static void EndAll(string status, string code)
    {
        List<string> open;
        lock (Gate) open = Items.Values.Where(i => i.Open).Select(i => i.Id).ToList();
        foreach (var id in open) End(id, status, code);
    }

    /// <summary>A request that waits cannot run any more.</summary>
    public static void Fail(string id, string code) => End(id, "failed", code);

    /// <summary>CON-512: the run ended: with its answer (`code` is "") or an error. From its chat, under the chat's lock.</summary>
    public static void Ended(string id, string code, string result, string? model)
    {
        var most = Cfg.Load().Gateway("gateway_result_kb") * 1024L;
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var i) || !i.Open) return;
            if (model is { Length: > 0 }) i.RunModel = model;
            if (code.Length == 0 && Encoding.UTF8.GetByteCount(result) > most) code = "result_too_large";
            Finish(i, code.Length == 0 ? "completed" : code == "cancelled_by_owner" ? "cancelled" : "failed", code, code.Length == 0 ? result : null);
            i.Chat = null;
        }
        Move();
    }

    /// <summary>CON-513: each time with its own end.</summary>
    static void Times(Cfg cfg)
    {
        var now = DateTimeOffset.UtcNow;
        List<(string Id, string Code)> late;
        lock (Gate)
            late = Items.Values.Where(i => i.Status == "running" ? now >= i.Started?.AddSeconds(i.Timeout) : i.Open && now >= i.Created.AddSeconds(cfg.Gateway("gateway_queue_timeout")))
                .Select(i => (i.Id, i.Status == "running" ? "run_timeout" : "queue_timeout")).ToList();
        foreach (var (id, code) in late) End(id, "timeout", code);
    }

    /// <summary>What happened to a request, with no word of it (CON-517).</summary>
    static void Log(GatewayItem i) => Audit.Write("gateway_request", ("id", i.Id), ("source", i.Name), ("status", i.Status), ("code", i.Code.Length > 0 ? i.Code : null),
        ("engine", i.RunEngine.Length > 0 ? i.RunEngine : i.Engine), ("model", i.RunModel.Length > 0 ? i.RunModel : i.Model), ("account", i.RunAccount.Length > 0 ? i.RunAccount : i.Account.Length > 0 ? i.Account : null),
        ("prompt_chars", i.PromptChars), ("result_chars", i.Open ? null : i.ResultChars));

    /// <summary>`error.message`: for people; it may change.</summary>
    public static string Words(string code) => code switch
    {
        "interrupted_by_restart" => "The console stopped while the request ran. It is not run again.",
        "usage_limit" => "The account reached its usage limit.",
        "account_suspended" => "The account is suspended in the console, or is not there any more.",
        "model_unavailable" => "The model is not available.",
        "effort_unsupported" => "The model does not have this effort.",
        "not_signed_in" => "The account is not signed in.",
        "text_only_unavailable" => "The console could not prove that the engine has no tools.",
        "tool_refused" => "The AI tried to use a tool. A request is text only.",
        "network_error" => "The AI's server could not be reached.",
        "engine_not_found" => "The engine's program is not installed.",
        "empty_answer" => "The AI gave no answer.",
        "result_too_large" => "The answer is longer than the console keeps.",
        "storage_error" => "The console could not save the request.",
        "queue_timeout" => "The request waited too long for a place.",
        "run_timeout" => "The AI needed more time than timeout_seconds.",
        "cancelled_by_client" => "The program cancelled the request.",
        "cancelled_by_owner" => "The owner stopped the request in the console.",
        "gateway_off" => "The owner turned the gateway off.",
        _ => "The engine ended with an error.",
    };

    // ---- the queue (CON-509): Threads.Schedule asks and takes ---------------------------------------------------------------------
    public static bool Waiting { get { lock (Gate) return Items.Values.Any(i => i.Status == "queued"); } }

    public static int Running { get { lock (Gate) return Items.Values.Count(i => i.Status == "running"); } }

    public static List<GatewayItem> Queue() { lock (Gate) return Items.Values.Where(i => i.Status == "queued").ToList(); }

    /// <summary>What the requests that run hold: "engine/account", "" for a free model.</summary>
    public static List<string> Held() { lock (Gate) return Items.Values.Where(i => i.Status == "running").Select(i => i.Free ? "" : i.RunEngine + "/" + i.RunAccount).ToList(); }

    /// <summary>The queue gives a request its place: it runs from here, and the disk says so before an engine starts (CON-514).</summary>
    public static bool Take(string id, string engine, string model, string effort, string account, bool free)
    {
        lock (Gate)
        {
            if (!Takes || !Items.TryGetValue(id, out var i) || i.Status != "queued") return false;
            (i.Status, i.Started, i.RunEngine, i.RunModel, i.RunAccount, i.Effort, i.Free) = ("running", DateTimeOffset.UtcNow, engine, model, account, effort, free);
            try { Save(i); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                Finish(i, "failed", "storage_error", null);
                return false;
            }
            Log(i);
            return true;
        }
    }

    /// <summary>The model that really runs, as the engine says.</summary>
    public static void Runs(string id, string model)
    {
        lock (Gate) if (Items.TryGetValue(id, out var i) && i.Status == "running") i.RunModel = model;
    }

    /// <summary>Start a request that has its place: a new chat in a new empty folder, opened and run like every other chat.</summary>
    public static void Start(Cfg cfg, string id)
    {
        GatewayItem i;
        string prompt, system;
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out i!) || i.Status != "running") return;
            (prompt, system) = (i.Prompt, i.SystemPrompt);
        }
        try
        {
            var cwd = Path.Combine(Policy.Real(Paths.Dir(Paths.ApiChats)), id["req_".Length..]);
            if (Directory.Exists(cwd)) throw new IOException("the folder is there");
            Paths.Dir(cwd);
            var setup = new JsonObject { ["engine"] = i.RunEngine, ["model"] = i.RunModel, ["effort"] = i.Effort, ["mode"] = "default" };
            var codex = i.RunEngine == "codex";
            var (chat, _) = Chat.Open(cfg, null, codex ? Accounts.Default(cfg) : i.RunAccount, codex ? i.RunAccount : CodexAccounts.Default(cfg), cwd, "gateway", setup, false, null,
                request: new ApiRequest(id, i.Name, i.Title, system));
            if (chat == null) { Ended(id, "engine_error", "", null); return; }
            bool open;
            lock (Gate) if (open = i.Status == "running") i.Chat = chat;
            if (open) chat.Ask(prompt);
            else chat.Drop();  // it was cancelled while the engine started
        }
        catch (Exception e)
        {
            Health.Error($"gateway: {e.GetType().Name}");
            Ended(id, TextOnly.CodeOf(e), "", null);
        }
    }

    public static void Poke() => Move();

    /// <summary>A place may be free, or a request waits: the one queue looks (never under a lock of the caller).</summary>
    static void Move() => ThreadPool.QueueUserWorkItem(_ =>
    {
        if (Threads.ShuttingDown) return;
        try { Threads.Schedule(Cfg.Load()); }
        catch (Exception e) { Health.Error($"gateway: {e.GetType().Name}"); }
    });
}

/// <summary>CON-501: the gateway's token, only in its own file, read for each call so a new one ends the old one at once.</summary>
static partial class GatewayToken
{
    [GeneratedRegex(@"\Acgw_[A-Za-z0-9_-]{43}\z")]
    private static partial Regex Form();

    /// <summary>The gateway is turned on: there is a token.</summary>
    public static void Ensure()
    {
        var f = new FileInfo(Paths.GatewayToken);
        if (!f.Exists && f.LinkTarget == null) New();
    }

    public static void New()
    {
        var value = Encoding.ASCII.GetBytes("cgw_" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_'));
        if (OperatingSystem.IsWindows()) WriteOnWindows(value);
        else Paths.WriteAtomic(Paths.GatewayToken, value);
    }

    /// <summary>"" when `given` is the token, "wrong", or why nobody gets in now.</summary>
    public static string Check(string given)
    {
        byte[] mine;
        try
        {
            var info = new FileInfo(Paths.GatewayToken);
            if (info.LinkTarget != null) return "the token file is a link: make a new token in the console";
            using var f = new FileStream(Paths.GatewayToken, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (OperatingSystem.IsWindows() ? !OnlyMine(info) : (File.GetUnixFileMode(f.SafeFileHandle) & ~(UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute)) != 0)
                return "other users can read the token file: make a new token in the console";
            mine = new byte[256];
            mine = mine[..f.ReadAtLeast(mine, mine.Length, false)];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return "there is no token file that the console can read: make a new token in the console"; }
        var text = Encoding.Latin1.GetString(mine).Trim();
        if (!Form().IsMatch(text)) return "the token file holds no token: make a new token in the console";
        return CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(given)), SHA256.HashData(Encoding.UTF8.GetBytes(text))) ? "" : "wrong";
    }

    // Windows has no 0600: an access list with only this user and the system, which the folder above does not add to.
    [SupportedOSPlatform("windows")]
    static void WriteOnWindows(byte[] value)
    {
        Paths.Dir(Paths.Home);
        var tmp = new FileInfo($"{Paths.GatewayToken}.{Environment.ProcessId}.tmp");
        tmp.Delete();
        var rules = new FileSecurity();
        rules.SetAccessRuleProtection(true, false);
        foreach (var who in Mine()) rules.AddAccessRule(new FileSystemAccessRule(who, FileSystemRights.FullControl, AccessControlType.Allow));
        try
        {
            using (var f = tmp.Create(FileMode.CreateNew, FileSystemRights.WriteData | FileSystemRights.AppendData | FileSystemRights.Synchronize, FileShare.None, 4096, FileOptions.None, rules))
            {
                f.Write(value);
                f.Flush(true);
            }
            File.Move(tmp.FullName, Paths.GatewayToken, true);
        }
        finally { File.Delete(tmp.FullName); }
    }

    [SupportedOSPlatform("windows")]
    static SecurityIdentifier[] Mine() => [WindowsIdentity.GetCurrent().User!, new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null)];

    [SupportedOSPlatform("windows")]
    static bool OnlyMine(FileInfo f)
    {
        var mine = Mine();
        return f.GetAccessControl(AccessControlSections.Access).GetAccessRules(true, true, typeof(SecurityIdentifier)).Cast<FileSystemAccessRule>()
            .All(r => r.AccessControlType == AccessControlType.Deny || mine.Contains((SecurityIdentifier)r.IdentityReference));
    }
}
