using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>What a request of the AI Gateway brings to its chat (docs/AI-GATEWAY.md): its id, the program's readable name, the
/// title and the system prompt.</summary>
sealed record ApiRequest(string Id, string Name, string Title, string System);

/// <summary>CON-508 to CON-515: a chat of the AI Gateway. It is text only for ever (<see cref="TextOnly"/>), also opened again or
/// copied: nothing of the owner goes in, no marker of the console in an answer does anything, and a tool ends the turn.
/// While <see cref="request"/> is set the turn belongs to that request; its first end wins (<see cref="Gateway.Ended"/>).</summary>
#pragma warning disable CA1001 // Chat.Close ends the process and drops the files of its run
sealed partial class Chat
#pragma warning restore CA1001
{
    bool api;                 // text only
    string apiName = "";      // the program's name (CON-128)
    ApiRequest? request;      // the open request
    string? apiSystem;
    string? apiTitle;
    string? copyOf;           // a copy of a Codex chat: its words so far go before the first message
    TextOnly.Run? run;        // the files of the process that runs
    string apiReply = "", apiMessage = "", apiCode = "";  // the last message of this turn and its id, and the error the engine reported

    const string OnlyStop = "this chat answers a request of a program: until it ends you can only stop it";

    static string? ApiOf(string? sid) => sid != null && Store.Doc.O("session_api")[sid] is JsonValue v ? v.Text() : null;

    /// <summary>The owner's list and history need the program's name and status, never the request's input or result.</summary>
    public static void DescribeApi(JsonObject session, string? sid)
    {
        var cwd = session.Str("cwd");
        var name = ApiOf(sid);
        var textOnly = name != null || Cfg.IsApi(cwd);
        session["api"] = textOnly;
        if (!textOnly) return;
        session["api_name"] = name;
        var status = Gateway.SessionStatus(sid, cwd);
        session["api_status"] = status;
        session["api_open"] = status is "queued" or "running";
    }

    /// <summary>CON-515: a session of the AI Gateway, by its mark or its folder (a mark can get lost, the folder says it too).</summary>
    public static bool IsApi(string? sid, string? cwd = null) => ApiOf(sid) != null || Cfg.IsApi(cwd);

    void MarkApi(string sid) => Store.Update(d =>
    {
        ((JsonObject)d["session_api"]!)[sid] = apiName;
        if (apiTitle is { Length: > 0 } title) ((JsonObject)d["titles"]!)[sid] = title;
    });

    List<string> ApiArgv(string claude)
    {
        var a = TextOnly.ClaudeArgs(claude, settings!, run!.SystemFile, Model, Effort);
        if (Sid != null) a.AddRange(["--resume", Sid]);
        else if (Fork != null) a.AddRange(["--resume", Fork, "--fork-session"]);
        return a;
    }

    /// <summary>The files of a text-only Claude; it never starts in a folder that has something in it, or on a program that did not pass.</summary>
    void ApiPrepare()
    {
        TextOnly.Need(cfg, "claude");
        CheckEmpty();
        run = new TextOnly.Run(apiSystem);
        settings = TextOnly.ClaudeSettings(Accounts.RunEnv(cfg, Account, Model));
    }

    void CheckEmpty()
    {
        if (request != null && Directory.EnumerateFileSystemEntries(Cwd).Any()) throw new TextOnlyRefused("engine_error", "the folder of the request is not empty");
    }

    ProcessStartInfo ApiCodex()
    {
        CheckEmpty();
        run = new TextOnly.Run(apiSystem);
        return TextOnly.Codex(cfg, run, Cwd, CodexAccount, Model, Effort, CodexThread());
    }

    void DropRun()
    {
        run?.Dispose();
        run = null;
    }

    /// <summary>The one turn of a request. False when it could not start; the request has its end then.</summary>
    public bool Ask(string prompt)
    {
        lock (Gate)
        {
            if (request == null || Closed) return false;
            if (Send(prompt, [])) return true;
            ApiEnded(SuspendedWhy().Length > 0 ? "account_suspended" : apiCode.Length > 0 ? apiCode : "engine_error");
            return false;
        }
    }

    /// <summary>What goes to the engine: the words as they are, and nothing of the console's.</summary>
    string ApiPrompt(string text)
    {
        (apiReply, apiMessage, apiCode) = ("", "", "");
        var before = Missed(Engine);
        if (Engine == "codex" && copyOf is { } old && before.Length == 0)
            before = $"[The chat so far:]\n{Sessions.PlainText(old, Cfg.Load().CarryMaxChars)}\n[End of the chat so far. My new message:]\n";
        copyOf = null;
        return TextOnly.Prompt(before + text);
    }

    // CON-572: a notice clears apiReply. Only an unbroken stream of setup and refusal events
    // proves that no answer, partial text, tool, permission or child activity preceded it.
    static bool BeforeWork(JsonObject o) => o["parent_tool_use_id"] == null && o.Str("type") switch
    {
        "control_response" => o.O("response").Str("request_id").StartsWith("init-", StringComparison.Ordinal),
        "system" => o.Str("subtype") == "init",
        "rate_limit_event" => true,
        "assistant" => Sessions.IsNotice(o) && (o.Bool("isApiErrorMessage") || o.O("message").Str("model") == "<synthetic>")
            && o.O("message")["content"] is JsonArray { Count: > 0 } blocks && blocks.All(b => b.Str("type") == "text")
            && (o.Str("error") == "rate_limit" || Sessions.LimitText().IsMatch(Sessions.TextOf(blocks))),
        "result" => o.Bool("is_error") && o.Long("num_turns") <= 1 && o.A("permission_denials").Count == 0,
        _ => false,
    };

    /// <summary>One of Claude's messages: its text as it is. Anything else than text and thinking is a tool.</summary>
    void ApiAssistant(JsonObject o)
    {
        var msg = o.O("message");
        if (msg["usage"] is JsonObject u && Sessions.UsageTokens(u) is var n && n > 0 && n != ctx[0])
        {
            ctx[0] = n;
            Emit(new JsonObject { ["t"] = "ctx", ["used"] = n, ["max"] = ctx[1] });
        }
        if (Sessions.IsNotice(o) || msg.Str("model") == "<synthetic>")  // CON-512: the engine speaks, not the AI
        {
            var said = Sessions.TextOf(msg["content"]).Trim();
            apiCode = o.Str("error") == "rate_limit" ? "usage_limit" : TextOnly.CodeOf(said);
            if (apiCode == "usage_limit") Limit(limitedUntil ?? Usage.FullResetOf(Account));
            else if (IsSignIn(o, said)) SignInRefused("claude", Account);
            (noticed, apiReply, apiMessage) = (true, "", "");
            Audit.Write("notice", ("sid", Sid), ("account", Account), ("kind", apiCode == "usage_limit" ? "limit" : "error"), ("code", apiCode));
            if (said.Length > 0) Emit(new JsonObject { ["t"] = "notice", ["kind"] = apiCode == "usage_limit" ? "limit" : "error", ["text"] = said });
            return;
        }
        if (o.Str("parent_tool_use_id").Length > 0) { ApiTool("Task"); return; }
        foreach (var b in msg.A("content").OfType<JsonObject>())
        {
            if (b.Str("type") is "thinking" or "redacted_thinking") continue;
            if (b.Str("type") != "text") { ApiTool(b.Str("name") is { Length: > 0 } tool ? tool : b.Str("type")); return; }
            if (b.Str("text").Length > 0) ApiText(b.Str("text"), msg.Str("id"));
        }
    }

    void ApiText(string text, string message)
    {
        apiCode = "";
        (apiReply, apiMessage) = (message.Length > 0 && message == apiMessage ? apiReply + text : text, message);
        Emit(new JsonObject { ["t"] = "assistant", ["text"] = text });
        if (turns.Count > 0 && turns[^1].Engine == Engine) turns[^1] = turns[^1] with { Reply = apiReply };
    }

    /// <summary>CON-510: a tool in spite of all options: the process ends, and the request with it.</summary>
    void ApiTool(string name)
    {
        Audit.Write("gateway_tool_refused", ("sid", Sid), ("engine", Engine), ("tool", TextOnly.Name(name)));
        Emit(new JsonObject { ["t"] = "error", ["text"] = $"This chat is text only: {TextOnly.Name(name)} was refused." });
        ApiEnded("tool_refused");
        ApiKill();
    }

    /// <summary>End the process. Claude's turn is over at once; Codex's when its reader sees the end.</summary>
    void ApiKill()
    {
        if (codex != null) try { codex.Kill(true); } catch (InvalidOperationException) { }
        if (proc == null) return;
        Stop();
        if (!Busy) return;
        Busy = false;
        lastTurn = Sessions.Now;
        Emit(new JsonObject { ["t"] = "done", ["subtype"] = "stopped", ["error"] = true, ["text"] = null });
        Emit(State(false));
    }

    /// <summary>The turn is over: `code` is "" when it went well. The request gets its end, once; the chat stays only while a page watches it.</summary>
    void ApiEnded(string code, bool untouched = false)
    {
        if (request is not { } r) return;
        request = null;
        apiSystem = r.System;
        if (code.Length == 0 && string.IsNullOrWhiteSpace(apiReply)) code = "empty_answer";
        Gateway.Ended(r.Id, code, code.Length == 0 ? apiReply : "", Engine == "claude" ? realModel : null, untouched, limitedUntil);
        Emit(State());
        ThreadPool.QueueUserWorkItem(_ => { if (!Watched) Close("the request ended"); });
    }

    /// <summary>The process ended with no result. A console that stops takes its processes with it, so it first looks whether that is the
    /// reason: then the request is one a restart interrupted (CON-514), as <see cref="Gateway.Recover"/> says.</summary>
    void ApiDied(string code) => ThreadPool.QueueUserWorkItem(_ =>
    {
        Thread.Sleep(1000);
        lock (Gate) if (!Threads.ShuttingDown) ApiEnded(code);
    });

    /// <summary>The request has its end (cancelled, a time, the gateway is off): its process goes, and a late answer changes nothing.</summary>
    public void Drop()
    {
        lock (Gate)
        {
            if (request is { } r) apiSystem = r.System;
            request = null;
            if (!Closed) { ApiKill(); Emit(State()); }
        }
        if (!Watched) Close("the request ended");
    }

    /// <summary>CON-507: the owner's Stop.</summary>
    void ApiStop()
    {
        ApiEnded("cancelled_by_owner");
        Audit.Write("interrupt", ("sid", Sid), ("engine", Engine), ("by", "owner"));
        ApiKill();
    }

    /// <summary>What the page may do while the request is open: only stop it. True when the message is dealt with.</summary>
    bool ApiClient(JsonObject msg)
    {
        switch (msg.Str("t"))
        {
            case "interrupt" when api:
                ApiStop();
                return true;
            case "send" when request != null:
                NotSent(OnlyStop);
                if (msg.Str("id") is { Length: > 0 } id)
                {
                    Refused(id, OnlyStop);
                    Emit(Ack(id, false));
                }
                return true;
            case "config" or "account" or "codex_account" or "clear" when request != null:
                Emit(new JsonObject { ["t"] = "error", ["text"] = OnlyStop });
                Emit(State());
                return true;
            case "clear" when api:
                Emit(new JsonObject { ["t"] = "clear", ["state"] = "failed", ["why"] = "engine" });
                return true;
            default:
                return false;
        }
    }
}
