using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>One request of the AI Gateway. The two prompts are here only until it is final, the answer only in its file.</summary>
sealed class GatewayItem
{
    public string Id = "", Source = "", Title = "", Prompt = "", SystemPrompt = "", Engine = "auto", Model = "auto", Effort = "medium", Account = "";
    public string Key = "", Hash = "", Status = "queued", RunEngine = "", RunModel = "", RunAccount = "", Code = "";
    public string Project = "", ProjectName = "", Folder = "", Sid = "";
    public List<string> Files = [];
    public JsonObject Refusals = new();  // CON-572: engine/account -> reset in Unix seconds, zero if unknown
    public string ChatFolder => Folder.Length > 0 ? Folder : Id["req_".Length..];

    public bool Skips(string key, DateTimeOffset now)
    {
        var reset = Refusals.Long(key, -1);
        return reset == 0 || reset > now.ToUnixTimeSeconds();
    }

    public string? PickAccount(Cfg cfg, QuotaPool pool, Candidate c, bool free)
    {
        var preferred = AccountGate.ForNew(cfg, c.Engine);
        var retry = Refusals.Count > 0;
        var now = DateTimeOffset.UtcNow;
        var account = pool.Eligible(c, Account, preferred, false, retry, false, free, gatewayMin: cfg.GatewayQuotaMin())
            .FirstOrDefault(a => !Skips(a.Key, now))?.Name;
        return account ?? (free && !retry ? Account.Length > 0 ? Account : preferred : null);
    }

    public bool InProject => Project.Length > 0;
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
        if (InProject && Open)
        {
            (o["project"], o["project_name"], o["folder"]) = (Project, ProjectName, Folder);
            o["files"] = J.Arr(Files);
        }
        if (Refusals.Count > 0) o["refusals"] = Refusals.DeepClone();
        if (!InProject && Folder.Length > 0) o["folder"] = Folder;
        if (Sid.Length > 0) o["sid"] = Sid;
        if (Open) (o["prompt"], o["system"]) = (Prompt, SystemPrompt);
        else if (result != null) o["result"] = result;
        return o;
    }

    public static GatewayItem From(JsonObject o) => new()
    {
        Refusals = o.O("refusals"),
        Project = o.Str("project"), ProjectName = o.Str("project_name"), Folder = o.Str("folder"), Files = o.Strings("files"), Sid = o.Str("sid"),
        Id = o.Str("id"), Source = o.Str("source"), Title = o.Str("title"), Engine = o.Str("engine"), Model = o.Str("model"), Effort = o.Str("effort"), Account = o.Str("account"),
        Key = o.Str("key"), Hash = o.Str("hash"), Status = o.Str("status"), RunEngine = o.Str("run_engine"), RunModel = o.Str("run_model"), RunAccount = o.Str("run_account"),
        Free = o.Bool("free"), Code = o.Str("code"), Timeout = (int)o.Long("timeout"), PromptChars = (int)o.Long("prompt_chars"), ResultChars = (int)o.Long("result_chars"),
        Created = Time(o, "created") ?? DateTimeOffset.UnixEpoch, Started = Time(o, "started"), Finished = Time(o, "finished"), Prompt = o.Str("prompt"), SystemPrompt = o.Str("system"),
    };

    // CON-539: only a registered root. A name selects its first folder, as on the page.
    // Bind both at admission and check the same choice again after waiting or recovery.
    public string CheckProject(Cfg cfg)
    {
        if (!cfg.GatewayProjects()) return "projects_off";
        var error = "unknown_project";
        try
        {
            var full = Path.IsPathFullyQualified(Project);
            if (full && (Project.Split('/', '\\').Contains("..") || OperatingSystem.IsWindows() && Project.StartsWith(@"\\", StringComparison.Ordinal))) return error;
            var path = full ? Path.TrimEndingDirectorySeparator(Path.GetFullPath(Project)) : "";
            if (full && !OperatingSystem.IsWindows()) path = Libc.RealPath(path) ?? path;
            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            var matches = cfg.Projects().Where(p => full ? p.Folders.Any(f => f.Equals(path, comparison)) : p.Name == Project).ToList();
            if (matches.Count == 0) return error;
            if (matches.Count != 1) return "project_ambiguous";
            var selected = matches[0];
            var cwd = full ? selected.Folders.First(f => f.Equals(path, comparison)) : selected.Folders[0];
            if (Folder.Length > 0 && (selected.Name != ProjectName || !cwd.Equals(Folder, comparison))) return error;
            if (!Directory.Exists(cwd) || Cfg.IsApi(cwd) || Cfg.IsGeneral(cwd) || Policy.Inside(cwd, [Policy.Real(Paths.Home)])) return "project_missing";
            // Registration saves real paths. Refuse a registered directory replaced by a link since then.
            var registered = cfg.Raw.A("projects").First(p => p.Str("name").Trim() == selected.Name).Strings("folders");
            if (registered.Any(f => !Path.TrimEndingDirectorySeparator(f).Equals(Policy.Real(f), comparison))) return error;
            if (OperatingSystem.IsWindows())
                foreach (var folder in selected.Folders)
                    for (var dir = new DirectoryInfo(folder); dir != null; dir = dir.Parent)
                        if (dir.Attributes.HasFlag(FileAttributes.ReparsePoint)) return error;

            error = "invalid_file";
            if (Files.Count > cfg.Gateway("gateway_files_max") || Files.Any(file => !RelativeFile(cwd, file))) return error;
            (ProjectName, Folder) = (selected.Name, cwd);
            return "";
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return error; }
    }

    // CON-540: allow a new file, but check existing parents, dangling links and Windows junctions.
    static bool RelativeFile(string root, string file)
    {
        if (file.Contains(':') || !OperatingSystem.IsWindows() && file.Contains('\\') || file.StartsWith('~') || Path.IsPathRooted(file)) return false;
        var path = root;
        var parts = file.Split('/', '\\');
        if (parts.Any(part => part is "" or "." or ".." || OperatingSystem.IsWindows() && (part.EndsWith(' ') || part.EndsWith('.')))) return false;
        var home = Policy.Real(Paths.Home);
        foreach (var part in parts)
        {
            path = Path.Combine(path, part);
            // Path.Exists can be true for a dangling link. Policy.Real deliberately keeps
            // missing tails, so require a real target for every existing link first.
            if (new FileInfo(path).LinkTarget != null)
            {
                if (OperatingSystem.IsWindows() || Libc.RealPath(path) is not { } target ||
                    !Policy.Inside(target, [root]) || Policy.Inside(target, [home])) return false;
                path = target;
            }
            else if (!Path.Exists(path)) return !Policy.Inside(path, [home]);
            else if (OperatingSystem.IsWindows() && File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint)) return false;
        }
        return !Directory.Exists(path) && Policy.Inside(path, [root]) && !Policy.Inside(path, [home]);
    }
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
    static int quotaMin;
    static volatile string state = "off";

    public static string State => state;
    /// <summary>The gateway takes requests: its port is open and the console does not stop.</summary>
    public static bool Takes => state == "on" && !Threads.ShuttingDown;

    /// <summary>Open, move or close the port as the settings say; off also ends every open request.</summary>
    public static void Apply(Cfg cfg)
    {
        bool quotaChanged;
        lock (Door)
        {
            var minimum = cfg.GatewayQuotaMin();
            quotaChanged = quotaMin != minimum;
            quotaMin = minimum;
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
                try { s.Start(); }
                catch (SocketException) { state = "port_in_use"; return; }
                server = s;
                state = "on";
                new Thread(s.Run) { IsBackground = true, Name = "gateway" }.Start();
                TextOnly.Again();
                foreach (var engine in Engines) TextOnly.Look(cfg, engine, Move);  // CON-519: known before the first request
            }
        }
        if (state == "off") EndAll("cancelled", "gateway_off");
        else if (!cfg.GatewayProjects()) EndAll("cancelled", "projects_off", projectsOnly: true);
        if (quotaChanged && Takes && Waiting) Move();  // CON-570: both queues, also after a CLI change
    }

    static readonly string[] Engines = ["claude", "codex"];

    /// <summary>GET /api/gateway: what Settings shows.</summary>
    public static JsonObject Json(Cfg cfg)
    {
        int queued, running;
        lock (Gate) (queued, running) = (Items.Values.Count(i => i.Status == "queued"), Items.Values.Count(i => i.Status == "running"));
        return new JsonObject
        {
            ["on"] = cfg.GatewayOn(), ["port"] = cfg.GatewayPort(), ["state"] = state, ["address"] = $"http://127.0.0.1:{cfg.GatewayPort()}",
            ["projects"] = cfg.GatewayProjects(), ["project_mode"] = cfg.ProjectMode(), ["project_parallel"] = cfg.Gateway("gateway_project_parallel"),
            ["quota_min"] = cfg.GatewayQuotaMin(),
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
                if (n % cfg.ResumeTick == 0 && Waiting) Move();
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
        try { File.Delete(Path.Combine(Paths.Home, "gateway.token")); }  // CON-544: of an older version; no error when it is missing
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Health.Error($"gateway: the old token file stays: {e.GetType().Name}"); }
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
                foreach (var (key, _) in i.Refusals)
                    QuotaPool.Refused(key, DateTimeOffset.FromUnixTimeSeconds(i.Refusals.Long(key)));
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
        lock (Gate)
        {
            var folder = Path.GetFileName(cwd);
            var id = request ?? (Cfg.IsApi(cwd)
                ? Items.Values.FirstOrDefault(x => !x.InProject && x.ChatFolder == folder)?.Id
                : Items.Values.FirstOrDefault(x => sid != null && x.Sid == sid)?.Id);
            if (id == null) return null;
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

    static void EndAll(string status, string code, bool projectsOnly = false)
    {
        List<string> open;
        lock (Gate) open = Items.Values.Where(i => i.Open && (!projectsOnly || i.InProject)).Select(i => i.Id).ToList();
        foreach (var id in open) End(id, status, code);
    }

    /// <summary>A request that waits cannot run any more.</summary>
    public static void Fail(string id, string code) => End(id, "failed", code);

    /// <summary>CON-512: the run ended: with its answer (`code` is "") or an error. From its chat, under the chat's lock.</summary>
    public static void Ended(string id, string code, string result, string? model, bool untouched = false, string? reset = null)
    {
        var cfg = Cfg.Load();
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var i) || i.Status != "running") return;
            i.Chat = null;
            if (model is { Length: > 0 }) i.RunModel = model;
            if (code == "usage_limit")
            {
                var key = i.RunEngine + "/" + i.RunAccount;
                var now = DateTimeOffset.UtcNow;
                var known = DateTimeOffset.TryParse(reset, out var until) && until.ToUnixTimeSeconds() > now.ToUnixTimeSeconds();
                i.Refusals[key] = known ? until.ToUnixTimeSeconds() : 0;
                if (known) QuotaPool.Refused(key, until);
                if (!cfg.GatewayOn() || state == "off") Finish(i, "cancelled", "gateway_off", null);
                else if (i.InProject && !cfg.GatewayProjects()) Finish(i, "cancelled", "projects_off", null);
                else if (now >= i.Started?.AddSeconds(i.Timeout)) Finish(i, "timeout", "run_timeout", null);
                else if (!untouched || i.Account.Length > 0 || !Takes) Finish(i, "failed", code, null);
                else if (now >= i.Created.AddSeconds(cfg.Gateway("gateway_queue_timeout"))) Finish(i, "timeout", "queue_timeout", null);
                else Requeue(i);
            }
            else
            {
                if (code.Length == 0 && Encoding.UTF8.GetByteCount(result) > cfg.Gateway("gateway_result_kb") * 1024L) code = "result_too_large";
                Finish(i, code.Length == 0 ? "completed" : code == "cancelled_by_owner" ? "cancelled" : "failed", code, code.Length == 0 ? result : null);
            }
        }
        Move();
    }

    // CON-572: keep the original prompt, key, place and queue deadline. Never start from an old chat.
    static void Requeue(GatewayItem i)
    {
        if (i.Model != "auto") i.Engine = i.RunEngine;
        if (!i.InProject) i.Folder = Guid.NewGuid().ToString("N");
        (i.Status, i.Started, i.Sid, i.RunEngine, i.RunModel, i.RunAccount) = ("queued", null, "", "", "", "");
        try { Save(i); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            i.Status = "running";  // still running on disk, so a failed write cannot replay it
            Finish(i, "failed", "storage_error", null);
            return;
        }
        Log(i);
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
        "projects_off" => "The owner has turned off project chats in AI Gateway settings.",
        "unknown_project" => "Choose a registered project name or a full project folder path.",
        "project_ambiguous" => "Several projects use that folder. Send the project name.",
        "project_missing" => "The project folder is missing or unavailable.",
        "invalid_file" => "Use file paths relative to the project folder and within it.",
        "mode_unsupported" => "This engine cannot use the project permission mode on this computer.",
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

    public static int Running => CountRunning(false);
    public static int CountRunning(bool projects) { lock (Gate) return Items.Values.Count(i => i.Status == "running" && i.InProject == projects); }

    public static List<GatewayItem> Queue(bool projects = false)
    {
        lock (Gate) return Items.Values.Where(i => i.Status == "queued" && i.InProject == projects).ToList();
    }

    /// <summary>What the requests that run hold: "engine/account", "" for a free model.</summary>
    public static List<string> Held() { lock (Gate) return Items.Values.Where(i => i.Status == "running").Select(i => i.Free ? "" : i.RunEngine + "/" + i.RunAccount).ToList(); }

    /// <summary>The queue gives a request its place: it runs from here, and the disk says so before an engine starts (CON-514).</summary>
    public static bool Take(Cfg cfg, string id, string engine, string model, string effort, string account, bool free)
    {
        lock (Gate)
        {
            if (!Takes || !Items.TryGetValue(id, out var i) || i.Status != "queued") return false;
            var now = DateTimeOffset.UtcNow;
            if (now >= i.Created.AddSeconds(cfg.Gateway("gateway_queue_timeout")))
            {
                Finish(i, "timeout", "queue_timeout", null);
                return false;
            }
            var key = engine + "/" + account;
            if (!free && QuotaPool.FullUntil(key, now) != null || i.Skips(key, now)) return false;
            (i.Status, i.Started, i.RunEngine, i.RunModel, i.RunAccount, i.Effort, i.Free) = ("running", now, engine, model, account, effort, free);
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

    public static void Adopt(string id, string sid)
    {
        lock (Gate)
        {
            if (!Items.TryGetValue(id, out var item) || item.Status != "running") return;
            item.Sid = sid;
            try { Save(item); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Health.Error($"gateway: {e.GetType().Name}"); }
        }
    }

    /// <summary>Both kinds of request use Chat.Open and one turn of the selected account.</summary>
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
            string cwd;
            if (i.InProject)
            {
                cfg = Cfg.Load();
                var why = i.CheckProject(cfg);
                if (why.Length == 0 && !AccountGate.Exists(i.RunEngine, i.RunAccount)) why = "account_suspended";
                if (why.Length == 0 && !cfg.SupportsProject(i.RunEngine)) why = "mode_unsupported";
                if (why.Length > 0) { Ended(id, why, "", null); return; }
                cwd = i.Folder;
                if (i.Files.Count > 0) prompt = "Files to work on (relative to the project): " + J.Dump(J.Arr(i.Files)) + "\n\n" + prompt;
            }
            else
            {
                cwd = Path.Combine(Policy.Real(Paths.Dir(Paths.ApiChats)), i.ChatFolder);
                if (Directory.Exists(cwd)) throw new IOException("the folder is there");
                Paths.Dir(cwd);
            }
            var setup = new JsonObject { ["engine"] = i.RunEngine, ["model"] = i.RunModel, ["effort"] = i.Effort, ["mode"] = i.InProject ? cfg.ProjectMode() : "default" };
            var codex = i.RunEngine == "codex";
            var (chat, _) = Chat.Open(cfg, null, codex ? Accounts.Default(cfg) : i.RunAccount, codex ? i.RunAccount : CodexAccounts.Default(cfg), cwd, "gateway", setup, false, i.InProject ? i.ProjectName : null,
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
        try
        {
            var cfg = Cfg.Load();
            Threads.Schedule(cfg);
            if (cfg.GatewayProjects() && Queue(true).Count > 0) Threads.ScheduleProjects(cfg);
        }
        catch (Exception e) { Health.Error($"gateway: {e.GetType().Name}"); }
    });
}

// CON-543: a separate running limit, with the same scheduler lock, account reservations and launch path.
static partial class Threads
{
    internal static void ScheduleProjects(Cfg cfg)
    {
        var models = Routing.Catalog(cfg, cacheSec: (int)cfg.Raw.Long("route_catalog_cache"));
        var pool = QuotaPool.Snapshot(cfg, models);
        var compatible = models.Select(m => m.Engine).Distinct().Where(cfg.SupportsProject).ToHashSet();
        var launch = new List<string>();
        var refused = new List<(string Id, string Code)>();
        lock (Gate)
        {
            if (!Gateway.Takes) return;
            var active = AllTasks().Where(x => x.Task.Str("state") == "running").ToList();
            var (_, paid) = Reservations(cfg, pool, DateTimeOffset.Now, active);
            foreach (var r in Gateway.Queue(true).OrderBy(i => i.Seq))
            {
                if (Gateway.CountRunning(true) >= cfg.Gateway("gateway_project_parallel")) break;
                if (r.Account.Length > 0 && AccountGate.Code(cfg, r.Engine, r.Account) is { Length: > 0 } off)
                {
                    refused.Add((r.Id, off));
                    continue;
                }
                var pin = r.Model == "auto" ? "" : r.Model;
                var fitting = models.Where(m => compatible.Contains(m.Engine) && (r.Engine == "auto"
                    ? m.Engine == "claude" || pin.Length > 0 || cfg.Raw.Bool(GatewaySettings.CodexAuto) : m.Engine == r.Engine)
                    && (m.Id == pin || !m.Id.StartsWith(Accounts.Local, StringComparison.Ordinal))).ToList();
                var plan = Routing.Decide(TaskSpec.None with { Engine = r.Engine == "auto" ? "" : r.Engine }, fitting, Routing.RulesFor(cfg, r.ProjectName),
                    pin, r.Effort, 0, cfg.Raw.Bool("route_auto"), cfg.Raw.Str("route_missing"));
                if (plan.Refused.Length > 0 || fitting.Count == 0)
                {
                    refused.Add((r.Id, fitting.Count == 0 ? "mode_unsupported" : plan.Refused.Contains("effort", StringComparison.Ordinal) ? "effort_unsupported" : "model_unavailable"));
                    continue;
                }
                if (r.Account.Length == 0 && AccountGate.NobodySignedIn(cfg, plan.Candidates.Select(c => c.Engine)))  // CON-562
                {
                    refused.Add((r.Id, "not_signed_in"));
                    continue;
                }
                foreach (var c in plan.Candidates)
                {
                    var model = fitting.First(m => m.Id == c.Model && m.Engine == c.Engine);
                    if (!model.Free && paid >= pool.Limit) continue;
                    var name = r.PickAccount(cfg, pool, c, model.Free);
                    if (name == null || AccountGate.Why(cfg, c.Engine, name).Length > 0) continue;
                    if (!Gateway.Take(cfg, r.Id, c.Engine, c.Model, c.Effort.Length > 0 ? c.Effort : r.Effort, name, model.Free)) break;
                    if (!model.Free) { paid++; pool.Accounts.First(a => a.Engine == c.Engine && a.Name == name).Active++; }
                    launch.Add(r.Id);
                    break;
                }
            }
        }
        foreach (var (id, code) in refused) Gateway.Fail(id, code);
        foreach (var id in launch) Gateway.Start(cfg, id);
    }
}
