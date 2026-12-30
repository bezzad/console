using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using static Dalan.WebConsole.OwnerTaskRules;

namespace Dalan.WebConsole;

/// <summary>A change of a task that is refused: the HTTP status, the code the page knows, and the words. Nothing was changed.</summary>
sealed class TaskRefused(int status, string code, string words) : InvalidOperationException(words)
{
    public int Status => status;
    public string Code => code;
}

/// <summary>CON-574..CON-595: the owner's tasks: a title and content that wait here until the owner runs them in a project. A task is
/// kept in the sealed store ("tasks": {id: {...}}); every change is one <see cref="Store.Update"/> that checks and changes together.
/// Not the tasks of <see cref="Threads"/>: those are the parts a main session hands to its threads.</summary>
static partial class OwnerTasks
{
    public const string Door = "/api/tasks/", ModelKey = "task_rewrite_model";

    public static readonly Dictionary<string, (int Initial, int Low, int High)> Numbers = new()
    {
        ["tasks_max"] = (500, 1, 10000),               // CON-579: tasks, archived ones too
        ["task_title_max"] = (120, 10, 500),           // CON-579: characters of a title
        ["task_text_max"] = (100000, 100, 1000000),    // CON-579: characters of a task's entries, and of its prompt
        ["task_files_max"] = (30, 1, 200),             // CON-577: files of a task
        ["task_result_max"] = (20000, 100, 200000),    // CON-590: characters of a result
        ["task_runs_max"] = (10, 1, 100),              // CON-590: runs kept of a task
        ["task_search_max"] = (2000, 0, 100000),       // CON-592: characters of a task's text in the list
        ["task_rewrite_timeout"] = (180, 5, 3600),     // CON-580: seconds
        ["task_rewrite_file_kb"] = (200, 1, 10000),    // CON-580: a bigger text file is not read
        ["tasks_refresh"] = (3, 1, 3600)               // CON-592: seconds between two reads of the list on the page
    };

    internal static JsonObject Defaults()
    {
        var o = new JsonObject { [ModelKey] = "" };  // CON-580: "": the router picks
        foreach (var (key, range) in Numbers) o[key] = range.Initial;
        return o;
    }

    public static int Tasks(this Cfg cfg, string key)
    {
        var (initial, low, high) = Numbers[key];
        return (int)Math.Clamp(cfg.Raw.Long(key, initial), low, high);
    }

    /// <summary>The settings of the page's body into `changed`; "" or why one is refused.</summary>
    internal static string Read(Cfg cfg, JsonObject data, JsonObject changed)
    {
        foreach (var (key, (_, low, high)) in Numbers)
        {
            if (!data.ContainsKey(key)) continue;
            if (data[key] is not JsonValue v || !v.TryGetValue(out long n) || n < low || n > high) return $"{key}: a whole number from {low} to {high}";
            changed[key] = n;
        }
        if (!data.ContainsKey(ModelKey)) return "";
        if (data[ModelKey] is not JsonValue mv || !mv.TryGetValue(out string? model) || model is null
            || model.Length > 0 && Routing.Catalog(cfg).All(m => m.Id != model)) return $"{ModelKey}: a model that is on, or \"\"";
        changed[ModelKey] = model;
        return "";
    }

    [GeneratedRegex(@"^w[0-9a-f]{16}\z")]
    private static partial Regex TaskIdRe();

    [GeneratedRegex(@"^e[0-9a-f]{16}\z")]
    private static partial Regex EntryIdRe();

    [GeneratedRegex(@"^[A-Za-z0-9-]{8,64}\z")]
    private static partial Regex PageKeyRe();

    static string NewId(string kind) => kind + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8));

    // ---- the store -----------------------------------------------------------------------------------------------------
    static JsonObject Doc => Store.Doc.O("tasks");

    /// <summary>The tasks of a document that is being changed.</summary>
    static JsonObject All(JsonObject d)
    {
        if (d["tasks"] is JsonObject all) return all;
        var made = new JsonObject();
        d["tasks"] = made;
        return made;
    }

    static JsonObject Of(JsonObject d, string id) => All(d)[id] as JsonObject ?? throw new TaskRefused(404, "no_task", "this task is gone");

    static List<JsonObject> Entries(JsonNode? t) => t.A("entries").OfType<JsonObject>().ToList();
    static List<JsonObject> Runs(JsonNode? t) => t.A("runs").OfType<JsonObject>().ToList();
    static List<(string Id, long N)> FilesOf(JsonNode? t) => Entries(t).SelectMany(e => e.A("files").OfType<JsonObject>()).Select(f => (f.Str("id"), f.Long("n"))).ToList();

    /// <summary>The state of a task: its newest run's, or `open` without one and after the owner took it out of the line.</summary>
    static string StateOf(JsonNode? t) => Runs(t).LastOrDefault()?.Str("state") is { Length: > 0 } s and not "withdrawn" ? s : "open";

    static bool IsOpen(JsonNode? run) => run.Str("state") is "queued" or "running" or "question";
    static bool Locked(string state) => state is "queued" or "running" or "question" or "done";

    static JsonObject? Prompt(JsonNode? t) => t.O("prompt") is { Count: > 0 } p ? p : null;
    static bool InUse(JsonNode? t) => Prompt(t).Bool("use");

    /// <summary>CON-578: the tasks and their runs follow a project to its new name.</summary>
    internal static void Renamed(JsonObject d, string from, string to)
    {
        foreach (var t in d.O("tasks").Select(kv => kv.Value).OfType<JsonObject>())
            foreach (var x in Runs(t).Append(t))
                if (x.Str("project") == from) x["project"] = to;
    }

    /// <summary>CON-381, CON-577: every file of a task: the store of files never cleans one up.</summary>
    public static HashSet<string> FileIds() => Doc.SelectMany(kv => FilesOf(kv.Value)).Select(f => f.Id).ToHashSet();

    // ---- the checks every change makes, in the order of the contract -----------------------------------------------------
    /// <summary>CON-579, CON-580, CON-586: no change of a locked task, during a rewrite, or from a page that shows an older task.</summary>
    static void Check(string id, JsonObject t, long? rev)
    {
        if (Locked(StateOf(t))) throw new TaskRefused(409, "locked", "this task runs or is done: it takes no change");
        CheckRev(id, t, rev);
    }

    static void CheckRev(string id, JsonObject t, long? rev)
    {
        if (IsRewriting(id)) throw new TaskRefused(409, "rewriting", "the AI rewrites this task: wait, or cancel it");
        if (rev is { } seen && seen != t.Long("rev")) throw new TaskRefused(409, "changed", "this task was changed on another device");
    }

    /// <summary>The owner changed the task: a new revision, and the last rewrite's error is over.</summary>
    static void Touch(string id, JsonObject t)
    {
        t["rev"] = t.Long("rev") + 1;
        t["updated"] = Sessions.Now;
        ForgetError(id);
    }

    // ---- the request -----------------------------------------------------------------------------------------------------
    static TaskRefused Bad(string words) => new(400, "bad", words);

    static string? MaybeText(JsonObject b, string key) => !b.ContainsKey(key) ? null
        : b[key] is JsonValue v && v.TryGetValue(out string? s) && s != null ? s : throw Bad($"{key}: a text");

    static string Text(JsonObject b, string key) => MaybeText(b, key) ?? throw Bad($"{key} is missing");

    static bool? MaybeBool(JsonObject b, string key) => !b.ContainsKey(key) ? null : b[key] is JsonValue v && v.TryGetValue(out bool x) ? x : throw Bad($"{key}: true or false");

    static string Name(JsonObject b, string key, Regex form) => Text(b, key) is var s && form.IsMatch(s) ? s : throw Bad($"{key}: not a valid id");

    static long Rev(JsonObject b) => b["rev"] is JsonValue v && v.TryGetValue(out long n) ? n : throw Bad("rev: the revision this page shows");

    static List<string> FileList(JsonObject b) => b["files"] is JsonArray a && a.All(x => x is JsonValue v && v.TryGetValue(out string? _))
        ? a.Select(x => x.Text()).Distinct().ToList() : throw Bad("files: a list of file ids");

    /// <summary>A title of the owner's on one line.</summary>
    static string OwnTitle(Cfg cfg, string title)
    {
        title = OneLine(title);
        return title.Length <= cfg.Tasks("task_title_max") ? title
            : throw new TaskRefused(400, "too_big", $"a title has at most {cfg.Tasks("task_title_max")} characters");
    }

    static void Retitle(Cfg cfg, JsonObject t, Dictionary<string, string> names)
    {
        if (t.Bool("titled")) return;
        var title = TitleFrom(Entries(t).Select(e => e.Str("text")), FilesOf(t).Select(f => names.GetValueOrDefault(f.Id, "")).FirstOrDefault(n => n.Length > 0) ?? "", cfg.Tasks("task_title_max"));
        if (title.Length > 0) t["title"] = title;
    }

    /// <summary>The names of the files a change may need, read before it: the store of files has its own lock.</summary>
    static Dictionary<string, string> NamesOf(string? task, IEnumerable<string> more) =>
        (task == null ? [] : FilesOf(Doc[task]).Select(f => f.Id)).Concat(more).Distinct().ToDictionary(id => id, id => Files.Get(id).Str("name"));

    static HashSet<string> Uploads(IEnumerable<string> ids) => ids.Where(id => Files.Get(id) is { } m && m.Str("dir") == "in" && m.A("sids").Count == 0).ToHashSet();

    /// <summary>CON-577: the files of an entry with their numbers. A new one is an upload of the page that no chat and no task has;
    /// a number is never used again.</summary>
    static JsonArray Attach(Cfg cfg, JsonObject d, JsonObject t, JsonObject? entry, List<string> ids, HashSet<string> uploads)
    {
        var mine = entry.A("files").OfType<JsonObject>().ToDictionary(f => f.Str("id"), f => f.Long("n"));
        var taken = All(d).SelectMany(kv => FilesOf(kv.Value)).Select(f => f.Id).ToHashSet();
        var list = new JsonArray();
        foreach (var id in ids)
        {
            if (!mine.TryGetValue(id, out var n))
            {
                if (taken.Contains(id) || !uploads.Contains(id)) throw new TaskRefused(400, "bad_file", "a file is gone or is used elsewhere: attach it again");
                n = t.Long("next_n", 1);
                t["next_n"] = n + 1;
            }
            list.Add((JsonNode)new JsonObject { ["id"] = id, ["n"] = n });
        }
        if (FilesOf(t).Count - mine.Count + list.Count > cfg.Tasks("task_files_max"))
            throw new TaskRefused(400, "too_many", $"a task has at most {cfg.Tasks("task_files_max")} files");
        return list;
    }

    static void CheckSize(Cfg cfg, JsonObject t, JsonObject? without, string text)
    {
        if (Entries(t).Where(e => e != without).Sum(e => (long)e.Str("text").Length) + text.Length > cfg.Tasks("task_text_max"))
            throw new TaskRefused(400, "too_big", $"a task has at most {cfg.Tasks("task_text_max")} characters");
    }

    static void CheckProject(Dictionary<string, Project> projects, string name)
    {
        if (!projects.TryGetValue(name, out var p) || p.Archived) throw new TaskRefused(400, "no_such_project", "there is no such project");
    }

    static Dictionary<string, Project> Projects(Cfg cfg) => cfg.Projects().DistinctBy(p => p.Name).ToDictionary(p => p.Name);

    // ---- the changes -----------------------------------------------------------------------------------------------------
    /// <summary>CON-575, CON-576: a new entry, and with it a new task when none is named. The same entry again changes nothing.</summary>
    static string Add(Cfg cfg, JsonObject b)
    {
        var task = b.ContainsKey("task") ? Name(b, "task", TaskIdRe()) : null;
        var page = task == null ? Name(b, "new", PageKeyRe()) : "";
        var (entry, text, ids, voice) = (Name(b, "entry", EntryIdRe()), Text(b, "text"), FileList(b), MaybeBool(b, "voice") ?? false);
        var title = OwnTitle(cfg, MaybeText(b, "title") ?? "");  // these two only count for a new task
        var project = MaybeText(b, "project") ?? "";
        if (string.IsNullOrWhiteSpace(text) && ids.Count == 0) throw Bad("write something, or attach a file");
        var (projects, names, uploads) = (Projects(cfg), NamesOf(task, ids), Uploads(ids));
        return Store.Update(d =>
        {
            var id = task ?? All(d).FirstOrDefault(kv => kv.Value.Str("page") == page).Key;
            JsonObject t;
            if (id != null)
            {
                t = Of(d, id);
                if (Entries(t).Any(e => e.Str("id") == entry)) return id;
                Check(id, t, null);
            }
            else
            {
                if (All(d).Count >= cfg.Tasks("tasks_max")) throw new TaskRefused(400, "too_many", $"there are already {cfg.Tasks("tasks_max")} tasks: remove one first");
                if (project.Length > 0) CheckProject(projects, project);
                id = NewId("w");
                t = new JsonObject
                {
                    ["rev"] = 0, ["title"] = title, ["titled"] = title.Length > 0, ["project"] = project, ["created"] = Sessions.Now, ["archived"] = false,
                    ["next_n"] = 1, ["page"] = page, ["entries"] = new JsonArray(), ["runs"] = new JsonArray()
                };
                All(d)[id] = t;
            }
            CheckSize(cfg, t, null, text);
            var files = Attach(cfg, d, t, null, ids, uploads);
            ((JsonArray)t["entries"]!).Add((JsonNode)new JsonObject { ["id"] = entry, ["text"] = text, ["voice"] = voice, ["at"] = Sessions.Now, ["files"] = files });
            Retitle(cfg, t, names);
            Touch(id, t);
            return id;
        });
    }

    static JsonObject EntryOf(JsonObject t, string entry) =>
        Entries(t).FirstOrDefault(e => e.Str("id") == entry) ?? throw new TaskRefused(404, "no_entry", "this part of the task is gone");

    /// <summary>CON-581: a prompt stands for the entries it was made from: while it is used they stay; when one changes later, it goes.</summary>
    static void Uncover(JsonObject t, string entry)
    {
        if (!Prompt(t).Strings("covers").Contains(entry)) return;
        if (InUse(t)) throw new TaskRefused(409, "covered", "the prompt was made from this text: restore the original first");
        t.Remove("prompt");
    }

    static string EditEntry(Cfg cfg, JsonObject b)
    {
        var (id, rev, entry, text, ids) = (Name(b, "task", TaskIdRe()), Rev(b), Name(b, "entry", EntryIdRe()), Text(b, "text"), FileList(b));
        if (string.IsNullOrWhiteSpace(text) && ids.Count == 0) throw Bad("write something, or attach a file");
        var (names, uploads) = (NamesOf(id, ids), Uploads(ids));
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            var e = EntryOf(t, entry);
            Uncover(t, entry);
            CheckSize(cfg, t, e, text);
            var files = Attach(cfg, d, t, e, ids, uploads);
            (e["text"], e["files"]) = (text, files);
            Retitle(cfg, t, names);
            Touch(id, t);
        });
        Release(names.Keys);
        return id;
    }

    static string RemoveEntry(Cfg cfg, JsonObject b)
    {
        var (id, rev, entry) = (Name(b, "task", TaskIdRe()), Rev(b), Name(b, "entry", EntryIdRe()));
        var names = NamesOf(id, []);
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            var e = EntryOf(t, entry);
            Uncover(t, entry);
            ((JsonArray)t["entries"]!).Remove(e);
            Retitle(cfg, t, names);
            Touch(id, t);
        });
        Release(names.Keys);
        return id;
    }

    /// <summary>CON-575, CON-578: the title ("": from the text again) and the project ("": none).</summary>
    static string Edit(Cfg cfg, JsonObject b)
    {
        var (id, rev, title, project) = (Name(b, "task", TaskIdRe()), Rev(b), MaybeText(b, "title"), MaybeText(b, "project"));
        if (title == null && project == null) throw Bad("title or project");
        if (title != null) title = OwnTitle(cfg, title);
        var (projects, names) = (Projects(cfg), NamesOf(id, []));
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            if (project is { Length: > 0 }) CheckProject(projects, project);
            if (project != null) t["project"] = project;
            if (title != null)
            {
                t["titled"] = title.Length > 0;
                if (title.Length > 0) t["title"] = title;
                Retitle(cfg, t, names);
            }
            Touch(id, t);
        });
        return id;
    }

    /// <summary>CON-581: the owner edits the prompt, restores the own text (use: false) or takes the prompt again.</summary>
    static string EditPrompt(Cfg cfg, JsonObject b)
    {
        var (id, rev, text, use) = (Name(b, "task", TaskIdRe()), Rev(b), MaybeText(b, "text"), MaybeBool(b, "use"));
        if (text == null && use == null) throw Bad("text or use");
        if (text != null && string.IsNullOrWhiteSpace(text)) throw Bad("a prompt needs words: restore the original instead");
        if (text?.Length > cfg.Tasks("task_text_max")) throw new TaskRefused(400, "too_big", $"a prompt has at most {cfg.Tasks("task_text_max")} characters");
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            var p = Prompt(t) ?? throw Bad("this task has no prompt");
            if (text != null) p["text"] = text;
            if (use is { } on) p["use"] = on;
            Touch(id, t);
        });
        return id;
    }

    /// <summary>CON-591: only a done task, and only by the owner. A second press changes nothing.</summary>
    static string Archive(JsonObject b)
    {
        var id = Name(b, "task", TaskIdRe());
        Store.Update(d =>
        {
            var t = Of(d, id);
            if (StateOf(t) != "done") throw new TaskRefused(409, "not_done", "only a done task can be archived");
            if (t.Bool("archived")) return;
            t["archived"] = true;
            Touch(id, t);
        });
        return id;
    }

    /// <summary>CON-591: a draft, a failed or an archived task goes, with its files that no chat has; the chats of its runs stay.</summary>
    static string Remove(JsonObject b)
    {
        var (id, rev) = (Name(b, "task", TaskIdRe()), Rev(b));
        var files = NamesOf(id, []).Keys;
        Store.Update(d =>
        {
            var t = Of(d, id);
            if (StateOf(t) != "done") Check(id, t, rev);
            else if (!t.Bool("archived")) throw new TaskRefused(409, "not_archived", "archive this done task first");
            else CheckRev(id, t, rev);
            All(d).Remove(id);
            ForgetError(id);
        });
        Release(files);
        return id;
    }

    /// <summary>CON-577: a file that is in no task any more goes, unless a chat has it.</summary>
    static void Release(IEnumerable<string> ids)
    {
        var kept = FileIds();
        foreach (var id in ids.Where(id => !kept.Contains(id)).ToList()) Files.Release(id);
    }

    // ---- what the page sees ------------------------------------------------------------------------------------------------
    /// <summary>What the views of one answer share, read once: the rewrites first, so a rewrite that is over always shows with its prompt.</summary>
    sealed class Look(Cfg cfg)
    {
        readonly Dictionary<string, string?> mains = new();
        readonly Lazy<Dictionary<string, Project>> projects = new(() => Projects(cfg));
        readonly Lazy<HashSet<string>> atWork = new(Threads.RunsAtWork);

        public Cfg Cfg => cfg;
        public readonly (HashSet<string> Running, Dictionary<string, string> Errors) Rewrites = RewritesNow();
        public readonly JsonObject Tasks = Doc;
        public bool HasProject(string name) => projects.Value.ContainsKey(name);
        public string? Main(string project) => mains.TryGetValue(project, out var sid) ? sid : mains[project] = Threads.MainOf(cfg, project);
        public bool AtWork(JsonNode? t) => Runs(t).Any(r => atWork.Value.Contains(r.Str("id")));
    }

    /// <summary>CON-582: "" when Run is on, else why not.</summary>
    static string RunWhy(Look look, string id, JsonObject t)
    {
        if (Locked(StateOf(t))) return "locked";
        if (look.Rewrites.Running.Contains(id)) return "rewriting";
        if (Entries(t).Count == 0) return "empty";
        var project = t.Str("project");
        if (project.Length == 0) return "no_project";
        if (!look.HasProject(project)) return "project_gone";
        if (look.Main(project) == null) return "no_main";
        return look.AtWork(t) ? "running_before" : "";
    }

    static string? OrNull(string s) => s.Length > 0 ? s : null;

    static JsonObject Summary(Look look, string id, JsonObject t)
    {
        var (state, why) = (StateOf(t), RunWhy(look, id, t));
        var run = state == "open" ? null : Runs(t).LastOrDefault();
        return new JsonObject
        {
            ["id"] = id, ["rev"] = t.Long("rev"), ["title"] = t.Str("title"), ["project"] = OrNull(t.Str("project")), ["state"] = state,
            ["why"] = state == "failed" ? run.Str("why") : "", ["wait"] = state == "queued" ? WaitOf(look.Tasks, run!) : null,
            ["ask"] = state == "question" ? run?["ask"]?.DeepClone() : null, ["created"] = t.Num("created"), ["updated"] = t.Num("updated"),
            ["archived"] = t.Bool("archived"), ["entry_count"] = Entries(t).Count, ["file_count"] = FilesOf(t).Count, ["rewritten"] = InUse(t),
            ["rewriting"] = look.Rewrites.Running.Contains(id), ["rewrite_error"] = look.Rewrites.Errors.GetValueOrDefault(id, ""),
            ["can_run"] = new JsonObject { ["ok"] = why.Length == 0, ["why"] = why },
        };
    }

    static JsonObject FileView(JsonObject f)
    {
        var m = Files.Get(f.Str("id"));
        var v = Files.View(m ?? new JsonObject { ["id"] = f.Str("id") });
        return new JsonObject
        {
            ["id"] = f.Str("id"), ["n"] = f.Long("n"), ["name"] = v.Str("name"), ["size"] = v.Long("size"), ["kind"] = v.Str("kind"), ["mime"] = v.Str("mime"), ["link"] = v.Str("link"),
        };
    }

    static JsonObject Full(Look look, string id, JsonObject t)
    {
        var o = Summary(look, id, t);
        o["entries"] = new JsonArray(Entries(t).Select(e => (JsonNode?)new JsonObject
        {
            ["id"] = e.Str("id"), ["text"] = e.Str("text"), ["voice"] = e.Bool("voice"), ["at"] = e.Num("at"),
            ["files"] = new JsonArray(e.A("files").OfType<JsonObject>().Select(f => (JsonNode?)FileView(f)).ToArray()),
        }).ToArray());
        o["prompt"] = Prompt(t)?.DeepClone();
        o["runs"] = new JsonArray(Runs(t).Where(r => r.Str("state") != "withdrawn").Select(r => (JsonNode?)RunView(r)).ToArray());
        return o;
    }

    static JsonObject RunView(JsonObject r)
    {
        var threads = IsOpen(r) ? Linked(r) : r.A("threads");
        return new JsonObject
        {
            ["id"] = r.Str("id"), ["state"] = r.Str("state"), ["project"] = r.Str("project"), ["sid"] = r.Str("sid") is { Length: > 0 } sid ? Sessions.Latest(sid) : null,
            ["at"] = r.Num("at"), ["started"] = r.Num("started"), ["ended"] = r.Num("ended"), ["why"] = r.Str("why"), ["ask"] = r["ask"]?.DeepClone(), ["result"] = r["result"]?.DeepClone(),
            ["threads"] = new JsonArray(threads.OfType<JsonObject>().Select(x => (JsonNode?)new JsonObject
            {
                ["id"] = x.Str("id"), ["title"] = x.Str("title"), ["sid"] = OrNull(x.Str("sid")), ["state"] = Threads.StateOf(x.Str("id")),
            }).ToArray()),
        };
    }

    /// <summary>One task for the page, or null when it is gone.</summary>
    static JsonObject? View(Cfg cfg, string id)
    {
        var look = new Look(cfg);
        return look.Tasks[id] is JsonObject t ? Full(look, id, t) : null;
    }

    /// <summary>GET /api/tasks.</summary>
    public static JsonObject List(Cfg cfg)
    {
        var look = new Look(cfg);
        var list = new JsonArray();
        foreach (var (id, v) in look.Tasks)
        {
            if (v is not JsonObject t) continue;
            var o = Summary(look, id, t);
            var words = string.Join('\n', new[] { t.Str("title"), InUse(t) ? Prompt(t).Str("text") : "" }.Concat(Entries(t).Select(e => e.Str("text"))).Where(x => x.Length > 0));
            o["search"] = Cut(words, cfg.Tasks("task_search_max")).ToLowerInvariant();
            list.Add((JsonNode)o);
        }
        return new JsonObject { ["tasks"] = list, ["refresh"] = cfg.Tasks("tasks_refresh"), ["max"] = cfg.Tasks("tasks_max") };
    }

    /// <summary>GET /api/task?id=.</summary>
    public static void Get(Request r)
    {
        if (View(r.Cfg, r.Q1("id")) is { } t) r.Reply(200, new JsonObject { ["task"] = t });
        else Refuse(r, new TaskRefused(404, "no_task", "this task is gone"), null);
    }

    static void Refuse(Request r, TaskRefused e, JsonObject? task)
    {
        var o = new JsonObject { ["error"] = e.Message, ["code"] = e.Code };
        if (task != null) o["task"] = task;
        r.Reply(e.Status, o);
    }

    /// <summary>POST /api/tasks/…, after the console's lock, the origin and the token (CON-594). Its body may be as long as a task's text.</summary>
    public static void Post(Request r)
    {
        var cfg = r.Cfg;
        var action = r.Path[Door.Length..];
        JsonObject? body = null;
        try
        {
            var max = 6L * cfg.Tasks("task_text_max") + 64 * 1024;  // a character is at most 6 bytes in JSON
            if (r.ContentLength > max)
            {
                if (r.ContentLength <= cfg.UploadMb * 1024 * 1024) r.CopyBody(Stream.Null, r.ContentLength);  // CON-199: an unread body resets the line
                throw new TaskRefused(400, "too_big", $"a task has at most {cfg.Tasks("task_text_max")} characters");
            }
            body = r.JsonBody(max) ?? throw Bad("bad body");
            var id = action switch
            {
                "entry" => Add(cfg, body),
                "entry/edit" => EditEntry(cfg, body),
                "entry/remove" => RemoveEntry(cfg, body),
                "edit" => Edit(cfg, body),
                "rewrite" => Rewrite(body),
                "rewrite/cancel" => CancelRewrite(body),
                "prompt" => EditPrompt(cfg, body),
                "run" => Run(cfg, body),
                "withdraw" => Withdraw(body),
                "archive" => Archive(body),
                "remove" => Remove(body),
                _ => null,
            };
            if (id == null) { r.Error(404, "not found"); return; }
            Audit.Write("task_" + action.Replace('/', '_'), ("user", r.User), ("id", id));  // CON-594: never its words
            if (action == "remove") r.Reply(200, new JsonObject { ["ok"] = true });
            else if (View(cfg, id) is { } t) r.Reply(200, new JsonObject { ["task"] = t });
            else throw new TaskRefused(404, "no_task", "this task is gone");  // another device removed it meanwhile
        }
        catch (TaskRefused e) { Refuse(r, e, e.Code == "changed" ? View(cfg, body.Str("task")) : null); }
    }
}
