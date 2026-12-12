using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>A terminal on a pty: `claude --resume ID` (kind claude), the Codex TUI (kind codex) or the owner's shell
/// (kind shell). It lives on when the page disconnects, and its screen is replayed when a page joins again. A shell no
/// page watches is closed after shell_idle seconds.</summary>
sealed class Term : Hub
{
    static readonly Dictionary<string, Term> All = new();
    const int Screen = 256 * 1024;
    readonly Cfg cfg;
    readonly string key, kind, cwd, account;
    readonly string? sid;
    readonly JsonObject setup;
    IPty? pty;
    string? settings;
    readonly double opened = Sessions.Now;
    byte[] screen = [];
    bool secret;  // CON-172: the shell waits for a password; the page masks its command box
    volatile bool ended;

    Term(Cfg cfg, string key, string kind, string cwd, string account, string? sid, JsonObject setup) =>
        (this.cfg, this.key, this.kind, this.cwd, this.account, this.sid, this.setup) = (cfg, key, kind, cwd, account, sid, setup);

    public static bool Exists(string key) { lock (All) return All.ContainsKey(key); }
    public static bool HasSession(string sid) { lock (All) return All.Values.Any(t => t.kind == "claude" && t.sid == sid); }
    public static List<string> Keys() { lock (All) return All.Keys.ToList(); }
    public static Term? Get(string key) { lock (All) return All.GetValueOrDefault(key); }

    void Start(int cols, int rows)
    {
        var model = setup.Str("model") is { Length: > 0 } m ? m : "default";
        var effort = setup.Str("effort");
        var env = new Dictionary<string, string?>();
        foreach (System.Collections.DictionaryEntry e in Environment.GetEnvironmentVariables()) env[(string)e.Key] = (string?)e.Value;
        List<string> argv;
        if (kind == "claude")
        {
            settings = Accounts.RunSettings(cfg, cwd, account, model, setup.Str("project"));
            argv = [cfg.Claude, "--settings", settings];
            if (sid != null) argv.AddRange(["--resume", sid]);
            if (Memory.Prompt(setup.Str("project") is { Length: > 0 } pr ? pr : null, false) is { Length: > 0 } mem) argv.AddRange(["--append-system-prompt", mem]);  // CON-31
            if (model != "default") argv.AddRange(["--model", model.StartsWith(Accounts.Local) ? model[Accounts.Local.Length..] : model]);
            if (Accounts.ClaudeEfforts.Contains(effort)) argv.AddRange(["--effort", effort]);
            Accounts.ChildEnv(env, account, cfg, model);
            Accounts.FirstOnPath(env, argv[0]);  // CON-198
        }
        else if (kind == "codex")  // the Codex TUI, on this session's Codex thread when it has one
        {
            argv = [cfg.Codex, "-C", cwd];
            if (model != "default") argv.InsertRange(1, ["-m", model]);
            if (Accounts.CodexEfforts.Contains(effort)) argv.InsertRange(1, ["-c", $"model_reasoning_effort={effort}"]);
            if (sid != null && Store.Doc.O("codex_threads").Str(sid) is { Length: > 0 } th) argv.AddRange(["resume", th]);
            Accounts.CodexEnv(env, argv[0]);
        }
        else
        {
            argv = Programs.ShellArgv(cfg.Shell, OperatingSystem.IsWindows());  // CON-84
            Accounts.NoClaudeEnv(env);
        }
        env["TERM"] = "xterm-256color";
        env["COLORTERM"] = "truecolor";
        try { pty = IPty.Start(argv, cwd, env, cols, rows); }
        catch { Accounts.Delete(settings); throw; }
        var p = pty;
        if (kind == "shell")
            new Thread(() => { while (!ended) { Thread.Sleep(250); if (!ended) CheckSecret(p); } }) { IsBackground = true, Name = "pty-secret" }.Start();
        new Thread(() => ReadLoop(p)) { IsBackground = true, Name = "pty" }.Start();
    }

    public void Resize(int cols, int rows) => pty?.Resize(cols, rows);
    public void Write(string data) => pty?.Write(Encoding.UTF8.GetBytes(data));
    public void Kill() => pty?.Kill();

    /// <summary>CON-172: tell the pages when the shell starts or stops waiting for a secret. Checked before each output
    /// (the prompt "Password:" comes after echo went off) and every 250 ms. Only the state goes out, never input.</summary>
    void CheckSecret(IPty p)
    {
        var now = p.Secret;
        List<Sse> subs;
        lock (Gate)
        {
            if (now == secret) return;
            secret = now;
            subs = Subs.ToList();
        }
        foreach (var s in subs) s.Send(new JsonObject { ["t"] = "secret", ["on"] = now });
    }

    void EmitBytes(byte[] data)
    {
        if (kind != "shell") Idle.Touch();  // CON-67: a Claude or Codex terminal at work (a shell's `top` would never end it)
        List<Sse> subs;
        lock (Gate)
        {
            var all = new byte[screen.Length + data.Length];
            screen.CopyTo(all, 0);
            data.CopyTo(all, screen.Length);
            screen = all.Length > Screen ? all[^Screen..] : all;
            subs = Subs.ToList();
        }
        foreach (var s in subs) if (!s.Send(data)) Leave(s);
    }

    public override void Join(Sse s)
    {
        byte[] back;
        bool hidden;
        lock (Gate)
        {
            Subs.Add(s);
            back = screen;
            hidden = secret;
        }
        if (hidden) s.Send(new JsonObject { ["t"] = "secret", ["on"] = true });
        if (back.Length > 0) s.Send(back);
    }

    void ReadLoop(IPty p)
    {
        var buf = new byte[65536];
        int n;
        while ((n = p.Read(buf)) > 0)
        {
            if (kind == "shell") CheckSecret(p);
            EmitBytes(buf[..n]);
        }
        var code = p.Wait();
        Emit(new JsonObject { ["t"] = "exit", ["code"] = code });
        Finish(p, "exited");
    }

    void Finish(IPty p, string why)
    {
        lock (All) if (All.GetValueOrDefault(key) == this) All.Remove(key);
        if (sid != null && kind == "claude") Sessions.Release(sid);  // a codex terminal never took the Claude session's lock
        Accounts.Delete(settings);
        ended = true;
        p.Close();
        Audit.Write($"{kind}_terminal_closed", ("key", key), ("sid", sid), ("why", why), ("seconds", (long)(Sessions.Now - opened)));
    }

    /// <summary>(term, "") or (null, why not). Kind claude needs an allowed session; shell needs shell_enabled and a
    /// user that is not root; codex an allowed folder (the session's, or the one picked).</summary>
    public static (Term?, string) Open(Cfg cfg, string kind, string? sid, string account, string name, string who, JsonObject setup, int cols, int rows)
    {
        var key = kind switch { "claude" => $"claude:{sid}", "codex" => $"codex:{sid ?? setup.Str("cwd")}", _ => $"shell:{name}" };
        lock (All) if (All.TryGetValue(key, out var open)) return (open, "");
        string cwd;
        if (kind == "shell")
        {
            if (!cfg.ShellEnabled) return (null, "the shell is off (dalan console shell on)");
            if (!OperatingSystem.IsWindows() && Libc.GetEUid() == 0) return (null, "the shell never runs as root");
            cwd = Paths.User;
        }
        else if (kind == "codex")
        {
            var s = sid != null ? Sessions.Find(cfg, sid) : null;
            cwd = s?.Str("cwd") ?? setup.Str("cwd");
            if (cwd.Length == 0 || !Policy.Inside(cwd, cfg.Roots()) || !Directory.Exists(cwd))
                return (null, "open a session (or pick a folder) inside the allowed workspaces first");
        }
        else
        {
            var s = Sessions.Find(cfg, sid);
            if (s == null) return (null, "no such session");
            if (!s.Bool("allowed")) return (null, $"{s.Str("cwd")} is outside the allowed workspace folders");
            lock (Chat.All) if (Chat.All.ContainsKey(sid!)) return (null, "open in the console's chat tab: close it there first");
            var why = Sessions.Acquire(cfg, sid!, "terminal");
            if (why.Length > 0) return (null, why);
            cwd = s.Str("cwd");
            setup = J.Merge(setup, new JsonObject { ["project"] = s.Str("project") });
        }
        var t = new Term(cfg, key, kind, cwd, account, kind is "claude" or "codex" ? sid : null, setup);
        try { t.Start(cols, rows); }
        catch (Exception e) when (e is IOException or PlatformNotSupportedException)
        {
            if (sid != null && kind == "claude") Sessions.Release(sid);
            return (null, e.Message);
        }
        lock (All) All[key] = t;
        Audit.Write($"{kind}_terminal_opened", ("key", key), ("sid", sid), ("cwd", cwd), ("account", kind == "claude" ? account : null), ("who", who));
        return (t, "");
    }

    /// <summary>Close all shells together when no page has watched any shell for shell_idle seconds: a page shows one
    /// tab at a time, and the others live on while it is open (CON-71).</summary>
    public static void Reap()
    {
        var idle = Cfg.Load().ShellIdle;
        List<Term> old;
        lock (All)
        {
            var shells = All.Values.Where(t => t.kind == "shell").ToList();
            var used = shells.Count == 0 ? 0 : shells.Max(t => t.Watched ? Sessions.Now : t.Seen);
            old = Sessions.Now - used > idle ? shells : [];
        }
        foreach (var t in old)
        {
            Audit.Write("shell_idle_closed", ("key", t.key));
            t.Kill();
        }
    }
}
