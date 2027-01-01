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

/// <summary>CON-574..CON-598: the owner's todo list: a task has a title, a description and a status, and can run in a project. It is
/// kept in the sealed store ("tasks": {id: {...}}); every change is one <see cref="Store.Update"/> that checks and changes together.
/// Its description and files are its one entry in "entries": an older console kept several, and still finds the words there (CON-597).
/// Not the tasks of <see cref="Threads"/>: those are the parts a main session hands to its threads.</summary>
static partial class OwnerTasks
{
    public const string Door = "/api/tasks/", ModelKey = "task_rewrite_model";

    public static readonly Dictionary<string, (int Initial, int Low, int High)> Numbers = new()
    {
        ["tasks_max"] = (500, 1, 10000),               // CON-579: tasks, archived ones too
        ["task_title_max"] = (120, 10, 500),           // CON-579: characters of a title
        ["task_text_max"] = (100000, 100, 1000000),    // CON-579: characters of a description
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

    /// <summary>What the runs say of a task: the newest run's state, or `open` without one, after the owner took it out of the line, and
    /// after the owner set a status by hand (CON-596).</summary>
    static string StateOf(JsonNode? t) => Runs(t).LastOrDefault() is { } r && r.Str("state") is { Length: > 0 } s and not "withdrawn"
        && (IsOpen(r) || t.Str("status").Length == 0) ? s : "open";

    /// <summary>CON-596: `todo`, `doing`, `done` or `cancelled`: the owner's word, the one the page shows. A run takes `status` away, so
    /// <see cref="Touch"/> keeps it in `manual_status`. With neither, an older console wrote the task: there its last run set the status.</summary>
    static string ManualStatusOf(JsonNode? t)
    {
        if (t.Str("status") is { Length: > 0 } own) return own;
        if (t.Str("manual_status") is { Length: > 0 } kept) return kept;
        var run = Runs(t).LastOrDefault();
        if (IsOpen(run)) return "doing";
        if (run.Str("state") == "done") return "done";
        return run.Str("was") is { Length: > 0 } was ? was : "todo";
    }

    /// <summary>CON-582: the status a run goes by, never shown: `done` is an archived task, which cannot run; every other task can, whatever the
    /// owner's word. A run keeps it in `was`, in the words an older console knows.</summary>
    static string StatusOf(JsonNode? t) => t.Bool("archived") ? "done" : ManualStatusOf(t) == "doing" ? "doing" : "todo";

    static bool IsOpen(JsonNode? run) => run.Str("state") is "queued" or "running" or "question";

    // ---- the description (CON-575, CON-581, CON-597) --------------------------------------------------------------------------------------
    static JsonObject? Prompt(JsonNode? t) => t.O("prompt") is { Count: > 0 } p ? p : null;  // only a task of an older console has one
    static bool InUse(JsonNode? t) => Prompt(t).Bool("use");
    static string MadeTitle(JsonNode? t) => t.Bool("titled") ? "" : t.Str("title");

    static IEnumerable<string> Notes(JsonNode? t, bool covered)
    {
        var ids = InUse(t) ? Prompt(t).Strings("covers") : [];
        return Entries(t).Where(e => ids.Contains(e.Str("id")) == covered).Select(e => e.Str("text"));
    }

    static string TextOf(JsonNode? t) => Description(InUse(t) ? Notes(t, false).Prepend(Prompt(t).Str("text")) : Notes(t, false), MadeTitle(t));

    /// <summary>CON-581: the earlier descriptions, the newest last; of an older task its unused prompt, or the notes its prompt was made from.</summary>
    static List<string> Before(JsonNode? t)
    {
        var all = t.A("before").Select(x => x.Text()).ToList();
        if (Prompt(t) != null) all.Add(InUse(t) ? Description(Notes(t, true), MadeTitle(t)) : Prompt(t).Str("text"));
        return all;
    }

    /// <summary>CON-581: the description is a rewrite that the owner did not change since: also the prompt of an older console (`prompted`).</summary>
    static bool CanUndo(JsonNode? t) => t.Bool("ai") || t.Bool("prompted") || InUse(t);

    /// <summary>A new description; `ai`: by a rewrite.</summary>
    static void SetText(JsonObject t, JsonObject one, string text, bool ai)
    {
        (one["text"], t["ai"]) = (text, ai);
        t.Remove("prompted");
    }

    /// <summary>The one entry of a task that is being changed; an older task becomes one description here.</summary>
    static JsonObject One(JsonObject t)
    {
        var old = Entries(t);
        if (old.Count == 1 && t.Bool("titled") && Prompt(t) == null) return old[0];
        var one = new JsonObject
        {
            ["id"] = old.FirstOrDefault().Str("id") is { Length: > 0 } id ? id : NewId("e"), ["text"] = TextOf(t), ["voice"] = false, ["at"] = Sessions.Now,
            ["files"] = new JsonArray(old.SelectMany(e => e.A("files")).Select(f => f?.DeepClone()).ToArray()),
        };
        t["before"] = J.Arr(Before(t));
        if (InUse(t)) t["prompted"] = true;  // not `ai`: the next rewrite must keep these words too
        (t["titled"], t["entries"]) = (true, new JsonArray(one));
        t.Remove("prompt");
        return one;
    }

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
    /// <summary>CON-579, CON-580, CON-586: no change of a task at work, during a rewrite, or from a page that shows an older task.</summary>
    static void Check(string id, JsonObject t, long rev)
    {
        if (IsOpen(Runs(t).LastOrDefault())) throw new TaskRefused(409, "locked", "this task is at work: it takes no change");
        if (IsRewriting(id)) throw new TaskRefused(409, "rewriting", "the AI rewrites this task: wait, or cancel it");
        if (rev != t.Long("rev")) throw new TaskRefused(409, "changed", "this task was changed on another device");
    }

    /// <summary>The owner changed the task: a new revision, and the last rewrite's error is over. The status it shows is kept as the owner's:
    /// from here on no run sets it (CON-596).</summary>
    static void Touch(string id, JsonObject t)
    {
        t["manual_status"] = ManualStatusOf(t);
        t["rev"] = t.Long("rev") + 1;
        t["updated"] = Sessions.Now;
        ForgetError(id);
    }

    // ---- the request -----------------------------------------------------------------------------------------------------
    static TaskRefused Bad(string words) => new(400, "bad", words);

    static string? MaybeText(JsonObject b, string key) => !b.ContainsKey(key) ? null
        : b[key] is JsonValue v && v.TryGetValue(out string? s) && s != null ? s : throw Bad($"{key}: a text");

    static string Text(JsonObject b, string key) => MaybeText(b, key) ?? throw Bad($"{key} is missing");

    static string Name(JsonObject b, string key, Regex form) => Text(b, key) is var s && form.IsMatch(s) ? s : throw Bad($"{key}: not a valid id");

    static long Rev(JsonObject b) => b["rev"] is JsonValue v && v.TryGetValue(out long n) ? n : throw Bad("rev: the revision this page shows");

    static List<string>? MaybeFiles(JsonObject b) => !b.ContainsKey("files") ? null : b["files"] is JsonArray a && a.All(x => x is JsonValue v && v.TryGetValue(out string? _))
        ? a.Select(x => x.Text()).Distinct().ToList() : throw Bad("files: a list of file ids");

    /// <summary>CON-575: a title of the owner's on one line; every task needs one.</summary>
    static string Title(Cfg cfg, string title)
    {
        title = OneLine(title);
        if (title.Length == 0) throw new TaskRefused(400, "no_title", "a task needs a title");
        return title.Length <= cfg.Tasks("task_title_max") ? title
            : throw new TaskRefused(400, "too_big", $"a title has at most {cfg.Tasks("task_title_max")} characters");
    }

    static string? MaybeDescription(Cfg cfg, JsonObject b)
    {
        var text = MaybeText(b, "text");
        if (text?.Length > cfg.Tasks("task_text_max")) throw new TaskRefused(400, "too_big", $"a description has at most {cfg.Tasks("task_text_max")} characters");
        return string.IsNullOrWhiteSpace(text) && text != null ? "" : text;
    }

    static string? MaybeStatus(JsonObject b) => MaybeText(b, "status") is not { } s ? null
        : s is "todo" or "doing" or "done" or "cancelled" ? s : throw Bad("status: todo, doing, done or cancelled");

    static HashSet<string> Uploads(IEnumerable<string> ids) => ids.Where(id => Files.Get(id) is { } m && m.Str("dir") == "in" && m.A("sids").Count == 0).ToHashSet();

    /// <summary>CON-577: the files of a task with their numbers. A new one is an upload of the page that no chat and no task has;
    /// a number is never used again.</summary>
    static JsonArray Attach(Cfg cfg, JsonObject d, JsonObject t, List<string> ids, HashSet<string> uploads)
    {
        var mine = FilesOf(t).ToDictionary(f => f.Id, f => f.N);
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
        if (list.Count > cfg.Tasks("task_files_max"))
            throw new TaskRefused(400, "too_many", $"a task has at most {cfg.Tasks("task_files_max")} files");
        return list;
    }

    static void CheckProject(Dictionary<string, Project> projects, string name)
    {
        if (!projects.TryGetValue(name, out var p) || p.Archived) throw new TaskRefused(400, "no_such_project", "there is no such project");
    }

    static Dictionary<string, Project> Projects(Cfg cfg) => cfg.Projects().DistinctBy(p => p.Name).ToDictionary(p => p.Name);

    // ---- the changes -----------------------------------------------------------------------------------------------------
    /// <summary>CON-575, CON-576: a new task. `new` is the page's own name of it: the same one again changes nothing.</summary>
    static string Add(Cfg cfg, JsonObject b)
    {
        var (page, title, text, ids) = (Name(b, "new", PageKeyRe()), Title(cfg, Text(b, "title")), MaybeDescription(cfg, b) ?? "", MaybeFiles(b) ?? []);
        var (project, status) = (MaybeText(b, "project") ?? "", MaybeStatus(b) ?? "");
        var (projects, uploads) = (Projects(cfg), Uploads(ids));
        return Store.Update(d =>
        {
            if (All(d).FirstOrDefault(kv => kv.Value.Str("page") == page).Key is { } there) return there;
            if (All(d).Count >= cfg.Tasks("tasks_max")) throw new TaskRefused(400, "too_many", $"there are already {cfg.Tasks("tasks_max")} tasks: remove one first");
            if (project.Length > 0) CheckProject(projects, project);
            var id = NewId("w");
            var t = new JsonObject
            {
                ["rev"] = 0, ["title"] = title, ["titled"] = true, ["status"] = status, ["project"] = project, ["created"] = Sessions.Now, ["archived"] = false,
                ["next_n"] = 1, ["page"] = page, ["entries"] = new JsonArray(), ["runs"] = new JsonArray()
            };
            All(d)[id] = t;
            var files = Attach(cfg, d, t, ids, uploads);
            var one = One(t);
            (one["text"], one["files"]) = (text, files);
            Touch(id, t);
            return id;
        });
    }

    /// <summary>CON-575, CON-577, CON-578, CON-596: only what the page names changes: title, description, files, project ("": none), status.</summary>
    static string Edit(Cfg cfg, JsonObject b)
    {
        var (id, rev, text, ids) = (Name(b, "task", TaskIdRe()), Rev(b), MaybeDescription(cfg, b), MaybeFiles(b));
        var (title, project, status) = (MaybeText(b, "title") is { } own ? Title(cfg, own) : null, MaybeText(b, "project"), MaybeStatus(b));
        if (title == null && text == null && ids == null && project == null && status == null) throw Bad("title, text, files, project or status");
        var (projects, uploads, had) = (Projects(cfg), Uploads(ids ?? []), FilesOf(Doc[id]).Select(f => f.Id).ToList());
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            if (project is { Length: > 0 }) CheckProject(projects, project);
            var files = ids == null ? null : Attach(cfg, d, t, ids, uploads);
            var one = One(t);
            if (files != null) one["files"] = files;
            if (title != null) t["title"] = title;
            if (text != null && text != one.Str("text")) SetText(t, one, text, false);
            if (project != null) t["project"] = project;
            if (status != null) (t["status"], t["archived"]) = (status, false);  // CON-591
            Touch(id, t);
        });
        Release(had);
        return id;
    }

    /// <summary>CON-581: the description from before the last rewrite; the one it replaces waits at the other end, so a further press goes round.</summary>
    static string Undo(JsonObject b)
    {
        var (id, rev) = (Name(b, "task", TaskIdRe()), Rev(b));
        Store.Update(d =>
        {
            var t = Of(d, id);
            Check(id, t, rev);
            var one = One(t);
            var before = Before(t);
            if (before.Count == 0) throw new TaskRefused(409, "no_previous", "this task has no earlier text");
            t["before"] = J.Arr(before.SkipLast(1).Prepend(one.Str("text")));
            SetText(t, one, before[^1], false);
            Touch(id, t);
        });
        return id;
    }

    /// <summary>CON-591: any task that is not at work, and only by the owner; its status stays. A second press changes nothing. An older page sends no `rev`.</summary>
    static string Archive(JsonObject b)
    {
        var (id, rev) = (Name(b, "task", TaskIdRe()), b.ContainsKey("rev") ? Rev(b) : (long?)null);
        Store.Update(d =>
        {
            var t = Of(d, id);
            if (t.Bool("archived")) return;
            Check(id, t, rev ?? t.Long("rev"));
            t["archived"] = true;
            Touch(id, t);
        });
        return id;
    }

    /// <summary>CON-591: a task that is not at work goes, with its files that no chat has; the chats of its runs stay.</summary>
    static string Remove(JsonObject b)
    {
        var (id, rev) = (Name(b, "task", TaskIdRe()), Rev(b));
        var files = FilesOf(Doc[id]).Select(f => f.Id).ToList();
        Store.Update(d =>
        {
            Check(id, Of(d, id), rev);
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
    /// <summary>What the views of one answer share, read once: the rewrites first, so a rewrite that is over always shows with its text.</summary>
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

    /// <summary>CON-582: "" when Run is on, else why not. For `archived` the run itself is refused with the older code `done`.</summary>
    static string RunWhy(Look look, string id, JsonObject t)
    {
        if (IsOpen(Runs(t).LastOrDefault())) return "locked";
        if (look.Rewrites.Running.Contains(id)) return "rewriting";
        if (t.Bool("archived")) return "archived";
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
            ["id"] = id, ["rev"] = t.Long("rev"), ["title"] = t.Str("title"), ["project"] = OrNull(t.Str("project")), ["status"] = ManualStatusOf(t), ["state"] = state,
            ["why"] = state == "failed" ? run.Str("why") : "", ["wait"] = state == "queued" ? WaitOf(look.Tasks, run!) : null,
            ["ask"] = state == "question" ? run?["ask"]?.DeepClone() : null, ["created"] = t.Num("created"), ["updated"] = t.Num("updated"),
            ["archived"] = t.Bool("archived"), ["file_count"] = FilesOf(t).Count,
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
        o["text"] = TextOf(t);
        o["files"] = new JsonArray(Entries(t).SelectMany(e => e.A("files").OfType<JsonObject>()).Select(f => (JsonNode?)FileView(f)).ToArray());
        (o["previous"], o["can_undo"]) = (Before(t).Count > 0, CanUndo(t));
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
            o["search"] = Cut(t.Str("title") + "\n" + TextOf(t), cfg.Tasks("task_search_max")).ToLowerInvariant();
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
                "add" => Add(cfg, body),
                "edit" => Edit(cfg, body),
                "undo" => Undo(body),
                "rewrite" => Rewrite(body),
                "rewrite/cancel" => CancelRewrite(body),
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
