using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-381..CON-384: the files of a chat: the owner's (bound to the chat when sent) and the agent's (its attachment lines).</summary>
sealed partial class Chat
{
    readonly List<string> attachmentResults = new();
    readonly List<string> handed = new();  // CON-423: the files this thread's turn gave, as its main session reads them
    int attachmentCount;

    // CON-430: a thread's files of this turn: delivered, and refused by name (with why) until the same name arrives
    readonly List<string> delivered = new();
    readonly Dictionary<string, string> refused = new(StringComparer.OrdinalIgnoreCase);
    int attachmentTries;
    bool attachmentRetry;  // the answer to this receipt may give a refused file again
    bool refusalTold;  // this receipt names a refused file
    string retryReply = "";  // what the thread said to a refusal
    bool attachmentReceipt;  // a receipt is part of the same thread task as the answer with files

    // A Claude delta can end in the middle of a marker or a working path. Hold that suffix.
    // Once matched, wait for the processed assistant message to replace the streamed text.
    string pendingDelta = "";
    bool privateDelta;

    string VisibleDelta(string text)
    {
        if (privateDelta) return "";
        text = pendingDelta + text;
        pendingDelta = "";
        var cut = text.Length;
        foreach (var prefix in new[] { Files.Marker, OwnerTaskRules.Marker, Files.Root + Path.DirectorySeparatorChar })
        {
            var start = text.IndexOf(prefix, StringComparison.Ordinal);
            if (start >= 0)
            {
                privateDelta = true;
                cut = Math.Min(cut, start);
                continue;
            }
            for (var count = Math.Min(text.Length, prefix.Length - 1); count > 0; count--)
                if (text.AsSpan().EndsWith(prefix.AsSpan(0, count), StringComparison.Ordinal))
                {
                    cut = Math.Min(cut, text.Length - count);
                    break;
                }
        }
        if (!privateDelta) pendingDelta = text[cut..];
        return text[..cut];
    }

    bool FlushAttachmentResults()
    {
        if (Closed || IsLimited || attachmentResults.Count == 0) return false;
        var message = "[Console] Attachments:\n" + string.Join("\n", attachmentResults);
        attachmentResults.Clear();
        refusalTold = ThreadId != null && refused.Count > 0;
        attachmentRetry = refusalTold && attachmentTries < cfg.AttachRetries;
        if (attachmentRetry)
            message += $"\nFix it now, in this answer: put the file in your folder {Files.Handoff(ThreadId!)} (make it again if it is gone), and put its " +
                $"attachment line again with that path and the same name. Your task is not done until the console accepts it (try {++attachmentTries} of {cfg.AttachRetries}).";
        else if (refusalTold)
            message += "\nNo try is left: say in one line what was not delivered and why, with no marker.";
        return Send(message, [], "console", receipt: true);
    }

    /// <summary>CON-430: a new turn of a thread: its files start again (but a result it was not told yet still counts).</summary>
    void ClearFileResults()
    {
        (attachmentTries, retryReply) = (0, "");
        delivered.Clear();
        handed.Clear();
        if (attachmentResults.Count == 0) refused.Clear();
    }

    /// <summary>A file arrived: its refusal is over, also under another type (a wrong type is fixed by a new name).</summary>
    void Accepted(string name)
    {
        refused.Remove(Files.Unreadable);
        if (refused.Remove(name)) return;
        var stem = Path.GetFileNameWithoutExtension(name);
        if (refused.Keys.FirstOrDefault(k => Path.GetFileNameWithoutExtension(k).Equals(stem, StringComparison.OrdinalIgnoreCase)) is { } same) refused.Remove(same);
    }

    /// <summary>A thread's reply for its report, with its answer to a refusal and the last result of each file.</summary>
    string ReplyWithFiles()
    {
        var said = retryReply.Length > 0 ? lastReply + "\n" + retryReply : lastReply;
        var results = string.Join(" ", delivered.Select(n => $"Delivered: {n}.").Concat(refused.Select(r => $"NOT delivered: {r.Key}: {r.Value}.")));
        if (results.Length == 0) return said;
        results = Cut($"(Console: {results})", 1000);
        return $"{Cut(said, 1990 - results.Length)}\n{results}".Trim();  // a report is cut at 2000: the results stay
    }

    readonly List<string> unbound = new();  // files sent before the chat had its session id

    /// <summary>The files of a message as the page shows them: photos as inline links of their store copy (they stay after the
    /// memory copy expires), any other file as a card.</summary>
    static (JsonArray Images, JsonArray Files) ShowLinks(List<string> links)
    {
        var images = new JsonArray();
        var files = new JsonArray();
        foreach (var l in links)
        {
            var fid = Files.IsLink(l) ? Files.IdOf(l) : Images.FileOf(l);
            if (Files.Get(fid) is not { } m) { if (!Files.IsLink(l)) images.Add((JsonNode)JsonValue.Create(l)!); continue; }
            if (m.Str("mime").StartsWith("image/")) images.Add((JsonNode)JsonValue.Create("api/file?id=" + m.Str("id") + "&inline=1")!);
            else files.Add((JsonNode)Files.View(m));
        }
        return (images, files);
    }

    /// <summary>The files of a sent message belong to this chat's list (at once, or when it gets its id).</summary>
    void BindFiles(IEnumerable<string> ids)
    {
        foreach (var id in ids)
        {
            if (Sid != null) Files.Bind(id, Sid);
            else unbound.Add(id);
        }
    }

    void BindPending()
    {
        if (Sid == null) return;
        foreach (var id in unbound) Files.Bind(id, Sid);
        unbound.Clear();
    }

    /// <summary>CON-382: the attachment lines of an answer are taken out; each file is checked and copied into the store, and the agent
    /// is told the result of each in its next message. The files (views) that were taken, or null (a thread's results: <see cref="ReplyWithFiles"/>). The text still has its working
    /// paths: a task for a thread needs them (CON-423), so the caller hides them after it took the orders.</summary>
    (string Text, JsonArray? Files) TakeAttachments(string text)
    {
        var (rest, asked) = Files.Take(text);
        if (asked.Count == 0 && !text.Contains(Files.Marker)) return (text, null);
        if (attachmentReceipt && !attachmentRetry) return (rest, null);
        var sid = Sid;
        var made = new JsonArray();
        var report = new List<string>();
        if (sid == null)
        {
            report.Add("The console could not attach the files: the chat has no session yet. Try again in your next answer.");
            foreach (var (path, name) in asked) Refuse(path, name, "the chat had no session yet");
        }
        else
        {
            var title = ThreadId != null ? Threads.TitleOf(sid) : null;
            var main = ThreadId != null ? Threads.ParentOf(sid) : null;
            foreach (var (path, name) in asked)
            {
                var shown = Files.CleanName(name is { Length: > 0 } ? name : Path.GetFileName(path ?? ""));
                if (++attachmentCount > cfg.AttachMax)
                {
                    report.Add($"NOT delivered: {shown}: at most {cfg.AttachMax} files in one answer (attach_max).");
                    Refuse(path, name, $"at most {cfg.AttachMax} files in one answer");
                    continue;
                }
                var (entry, why) = Files.Attach(cfg, Cwd, Project, sid, path, name, title, ThreadId);
                if (entry == null)
                {
                    Audit.Write("attachment_refused", ("sid", sid), ("name", shown), ("why", why));
                    report.Add($"NOT delivered: {shown}: {why}. Do not tell the owner it was given.");
                    Refuse(path, name, why);
                    continue;
                }
                Audit.Write("attachment", ("sid", sid), ("name", shown), ("size", entry.Long("size")), ("id", entry.Str("id")));
                made.Add((JsonNode)Files.View(entry));
                delivered.Add(entry.Str("name"));
                Accepted(entry.Str("name"));
                report.Add($"Delivered: {entry.Str("name")} ({entry.Long("size")} bytes). The owner can open, download and share it in the chat.");
                if (main != null)  // CON-382: a thread's file shows in its main chat too
                {
                    main = Sessions.Latest(main);
                    Files.Bind(entry.Str("id"), main);
                    if (Files.Share(cfg, entry)) handed.Add(Files.AttachedLine(entry));  // CON-423: the main session reads it too
                    Notice(main, new JsonObject { ["t"] = "assistant", ["text"] = "", ["files"] = new JsonArray((JsonNode)Files.View(entry, title)) });
                }
            }
        }
        attachmentResults.AddRange(report);
        return (rest, made.Count > 0 ? made : null);

        void Refuse(string? path, string? name, string why)
        {
            if (path is { Length: > 0 } || name is { Length: > 0 })  // else words about the marker, not a file
                refused[Files.CleanName(name is { Length: > 0 } ? name : Path.GetFileName(path ?? ""))] = why;
        }
    }
}
