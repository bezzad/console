using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>CON-122..CON-125: threads. A chat that is not a thread is the orchestrator of its project: it hands each real
/// task to a thread (a worker session in the same folder) with <see cref="Marker"/>. A thread is kept in the sealed store
/// ("threads": {id: {parent, title, task, sid, state, summary, created}}); its state follows its chat and its main chat
/// sees it as a card.</summary>
static partial class Threads
{
    public const string Marker = "[[console:thread]]";
    public const string Ask = "[[console:question]]";
    public const string Tag = "[Console thread]";

    [GeneratedRegex(@"^[ \t]*\[\[console:thread\]\][ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex ThreadRe();

    [GeneratedRegex(@"\s*\[\[console:question\]\]\s*")]
    private static partial Regex AskRe();

    /// <summary>What the orchestrator is told (CON-122).</summary>
    public const string Rule = "You are the main session (the orchestrator) of this project in a web console. Talk with the owner, plan " +
        "and coordinate; do not do the real work yourself (editing files, builds, tests, long commands or long research). Hand each " +
        "real task to a thread, a worker session in the same folder: put on its own line\n" + Marker +
        " {\"title\": \"<a short title>\", \"task\": \"<the whole task, with everything the thread needs to know>\"}\n" +
        "The console starts the thread, shows it to the owner as a card, and tells you in a new message when the thread is done or " +
        "has a question. A related task goes to the same thread: use the same title. Unrelated tasks may run in several threads at " +
        "once. Short answers and questions you answer yourself.";

    static readonly object Gate = new();
    static readonly Dictionary<string, Chat> Chats = new();  // thread id -> its chat while it runs here

    static JsonObject Doc => Store.Doc.O("threads");

    static JsonObject? Get(string id) => Doc[id] as JsonObject;

    static void Save(string id, Action<JsonObject> change) => Store.Update(d =>
    {
        var all = (JsonObject)d["threads"]!;
        if (all[id] is not JsonObject t) all[id] = t = new JsonObject();
        change(t);
        t["updated"] = Sessions.Now;
    });

    /// <summary>The reply without the thread lines, and each (title, task) they hold (a bad line is dropped).</summary>
    public static (string Text, List<(string Title, string Task)> Tasks) Take(string text)
    {
        var tasks = new List<(string, string)>();
        foreach (Match m in ThreadRe().Matches(text))
            if (J.Obj(m.Groups[1].Value.Trim()) is { } o && o.Str("title").Trim() is { Length: > 0 } title && o.Str("task").Trim() is { Length: > 0 } task)
                tasks.Add((title.Length > 80 ? title[..80] : title, task));
        return (ThreadRe().Replace(text, "").Trim(), tasks);
    }

    /// <summary>CON-125: the reply without the question marker, and whether it had one.</summary>
    public static (string Text, bool Asked) TakeAsk(string text) =>
        AskRe().IsMatch(text) ? (AskRe().Replace(text, "\n").Trim(), true) : (text, false);

    /// <summary>The thread id of a session, or null.</summary>
    public static string? OfSid(string? sid)
    {
        if (sid == null) return null;
        foreach (var (id, v) in Doc) if (v.Str("sid") == sid) return id;
        return null;
    }

    /// <summary>sid -> (main session, title) of every thread with a session.</summary>
    public static Dictionary<string, (string Parent, string Title)> BySid()
    {
        var res = new Dictionary<string, (string, string)>();
        foreach (var (_, v) in Doc) if (v.Str("sid") is { Length: > 0 } sid) res[sid] = (v.Str("parent"), v.Str("title"));
        return res;
    }

    /// <summary>The main session of a thread's session, or null.</summary>
    public static string? ParentOf(string? sid) => OfSid(sid) is { } id ? Get(id)?.Str("parent") : null;

    public static string? TitleOf(string? sid) => OfSid(sid) is { } id ? Get(id)?.Str("title") : null;

    /// <summary>The orchestrator's answer handed tasks: each starts a thread, or goes to the thread of the same title.</summary>
    public static void Hand(Cfg cfg, Chat main, List<(string Title, string Task)> tasks)
    {
        foreach (var (title, task) in tasks)
        {
            if (main.Sid is not { } parent) { main.Emit(new JsonObject { ["t"] = "error", ["text"] = "a thread needs the session's id: send the task again" }); return; }
            string? id;
            lock (Gate) id = Doc.FirstOrDefault(kv => kv.Value.Str("parent") == parent && kv.Value.Str("title") == title).Key;
            if (id != null && Feed(cfg, id, task)) continue;
            Start(main, parent, title, task);
        }
    }

    static void Start(Chat main, string parent, string title, string task)
    {
        var id = "t" + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(5));
        lock (Gate) Save(id, t => { t["parent"] = parent; t["title"] = title; t["task"] = task; t["state"] = "starting"; t["created"] = Sessions.Now; });
        Audit.Write("thread_started", ("id", id), ("parent", parent), ("title", title), ("task", task.Length > 200 ? task[..200] : task));
        Changed(id);
        var (cwd, project, account, codexAccount) = (main.Cwd, main.Project, main.Account, main.CodexAccount);
        new Thread(() =>
        {
            var c = Cfg.Load();
            var setup = new JsonObject { ["engine"] = c.ThreadEngine, ["model"] = c.ThreadModel, ["effort"] = c.ThreadEffort, ["mode"] = c.ThreadMode };
            var (chat, why) = Chat.Open(c, null, account, codexAccount, cwd, "console", setup, false, project, id);
            if (chat == null)
            {
                Note(id, "failed", why);
                return;
            }
            lock (Gate) Chats[id] = chat;
            chat.Post($"{Tag} You are a thread (a worker) of the main session of this project. Your task:\n{task}\n\n" +
                      $"Do the whole task. When you need the owner's answer, ask it and put {Ask} on its own last line. When you are done, say in a few lines what you did.");
        }) { IsBackground = true, Name = "thread" }.Start();
    }

    /// <summary>A new task for a thread: to its chat, or its session opened again. False when it cannot take it.</summary>
    static bool Feed(Cfg cfg, string id, string task)
    {
        var t = Get(id);
        if (t == null) return false;
        var text = $"{Tag} A new task from the main session:\n{task}";
        var chat = Live(id, t.Str("sid"));
        var ok = chat != null ? chat.Post(text) : t.Str("sid") is { Length: > 0 } sid && Chat.Tell(cfg, sid, text, Sessions.ModelOf(sid));
        if (!ok) return false;
        Audit.Write("thread_task", ("id", id), ("title", t.Str("title")), ("task", task.Length > 200 ? task[..200] : task));
        return true;
    }

    /// <summary>A thread's chat got its session id (or a new one, after a carry).</summary>
    public static void Adopt(string id, string sid, Chat chat)
    {
        lock (Gate)
        {
            Chats[id] = chat;
            Save(id, t => t["sid"] = sid);
        }
        Changed(id);
    }

    /// <summary>The thread's chat moved on: working, waiting (a permission), question, done, failed, limited (until: when
    /// its account's limit resets, "" when not known; CON-139). The card is sent again even when the kept state is the
    /// same: a run after a stop shows "working" again (CON-140).</summary>
    public static void Note(string id, string state, string? summary = null, string? until = null)
    {
        lock (Gate)
        {
            if (Get(id) is not { } t) return;
            if (t.Str("state") != state || summary != null || until != null || t.Str("until").Length > 0)
                Save(id, x =>
                {
                    x["state"] = state;
                    if (summary != null) x["summary"] = summary.Length > 400 ? summary[..400] + "…" : summary;
                    if (until != null) x["until"] = until; else x.Remove("until");
                });
        }
        Changed(id);
    }

    /// <summary>CON-140: a thread's chat closed: its card says it at once.</summary>
    public static void Refresh(string id) => Changed(id);

    /// <summary>CON-140: the thread's running chat: the one it started with, or any chat open on its session now (a new
    /// task, the owner's tap, a reopen after a restart, a limit or an account switch).</summary>
    static Chat? Live(string id, string sid)
    {
        Chat? chat;
        lock (Gate) chat = Chats.TryGetValue(id, out var c) && !c.Closed ? c : null;
        if (chat == null && sid.Length > 0 && Chat.OpenOf(sid) is { } open)
        {
            chat = open;
            lock (Gate) Chats[id] = open;
        }
        return chat;
    }

    /// <summary>CON-123: a thread's turn ended: its state, and its main session is told. CON-139: a turn the usage limit
    /// stopped (`until` not null) only says so on its card; an error tells only a real reply (never a limit or error text).</summary>
    public static void TurnEnded(Cfg cfg, string id, string reply, bool asked, bool error, string? until = null)
    {
        if (until != null)
        {
            Note(id, "limited", "", until);
            Audit.Write("thread_limited", ("id", id), ("until", until));
            return;
        }
        Note(id, error ? "failed" : asked ? "question" : "done", reply);
        if (Get(id) is not { } t || (error && reply.Length == 0)) return;
        var said = reply.Length > 2000 ? reply[..2000] + "…" : reply;
        Chat.Tell(cfg, t.Str("parent"), error
            ? $"{Tag} The thread \"{t.Str("title")}\" ended its turn on an error, after this reply:\n{said}"
            : $"{Tag} The thread \"{t.Str("title")}\" {(asked ? "has a question" : "is done")}. Its last reply:\n{said}");
    }

    /// <summary>The thread's card in its main chat, when that chat is open.</summary>
    static void Changed(string id)
    {
        if (Item(id) is not { } ev) return;
        ev["t"] = "thread";
        Chat.Notice(ev.Str("parent"), ev);
    }

    /// <summary>One thread for the page: a running one says its live state; one stopped mid-turn says stopped.</summary>
    static JsonObject? Item(string id)
    {
        if (Get(id) is not { } t) return null;
        var state = t.Str("state");
        var sid = t.Str("sid");
        if (state is "starting" or "working" or "waiting" && Live(id, sid) == null) state = state == "starting" && Sessions.Now - t.Num("created") < 60 ? state : "stopped";
        return new JsonObject
        {
            ["id"] = id, ["parent"] = t.Str("parent"), ["title"] = t.Str("title"), ["task"] = t.Str("task"), ["sid"] = sid.Length > 0 ? sid : null,
            ["state"] = state, ["summary"] = t.Str("summary"), ["created"] = t.Num("created"),
            ["limited_until"] = state == "limited" && t.Str("until").Length > 0 ? t.Str("until") : null,  // CON-139
            ["account"] = sid.Length > 0 ? Sessions.AccountOf(sid) : null, ["engine"] = sid.Length > 0 ? Sessions.EngineOf(sid) : null,
        };
    }

    /// <summary>CON-134: does a thread work now (starting, working, or waiting for a permission)?</summary>
    public static bool Working()
    {
        List<string> ids;
        lock (Gate) ids = Doc.Select(kv => kv.Key).ToList();
        return ids.Any(id => Item(id)?.Str("state") is "starting" or "working" or "waiting");
    }

    /// <summary>CON-135: the threads of a main session, one line each (title, state, the start of its result), for a
    /// compact's summary or a carried chat; "" when it has none.</summary>
    public static string Brief(string parent)
    {
        List<string> ids;
        lock (Gate) ids = Doc.Where(kv => kv.Value.Str("parent") == parent).OrderBy(kv => kv.Value.Num("created")).Select(kv => kv.Key).ToList();
        var lines = ids.Select(Item).OfType<JsonObject>().Select(t =>
        {
            var said = t.Str("summary").ReplaceLineEndings(" ");
            var state = t.Str("state") is "limited" or "failed" ? "stopped" : t.Str("state");  // CON-138: no limit or error text
            if (state == "stopped") said = "";
            return $"- \"{t.Str("title")}\" ({state}){(said.Length > 0 ? ": " + (said.Length > 200 ? said[..200] + "…" : said) : "")}";
        });
        var all = string.Join("\n", lines);
        return all.Length > 4000 ? all[^4000..] : all;
    }

    /// <summary>CON-135: a main session carried to a new id (CON-101) keeps its threads.</summary>
    public static void Reparent(string old, string sid)
    {
        List<string> ids;
        lock (Gate)
        {
            ids = Doc.Where(kv => kv.Value.Str("parent") == old).Select(kv => kv.Key).ToList();
            foreach (var id in ids) Save(id, t => t["parent"] = sid);
        }
        if (ids.Count > 0) Audit.Write("threads_moved", ("from", old), ("to", sid), ("count", ids.Count));
        foreach (var id in ids) Changed(id);
    }

    /// <summary>CON-124: GET /api/threads?sid=: the main session of sid (itself, or its thread's parent) and its threads.</summary>
    public static JsonObject List(Cfg cfg, string sid)
    {
        var main = ParentOf(sid) ?? sid;
        List<string> ids;
        lock (Gate) ids = Doc.Where(kv => kv.Value.Str("parent") == main).OrderBy(kv => kv.Value.Num("created")).Select(kv => kv.Key).ToList();
        return new JsonObject
        {
            ["main"] = main, ["main_title"] = Sessions.Find(cfg, main)?.Str("title"),
            ["threads"] = new JsonArray(ids.Select(Item).Where(i => i != null).ToArray<JsonNode?>()),
        };
    }
}
