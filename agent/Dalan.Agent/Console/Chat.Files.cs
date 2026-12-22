using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-381..CON-384: the files of a chat: the owner's (bound to the chat when sent) and the agent's (its attachment lines).</summary>
sealed partial class Chat
{
    readonly List<string> attachmentResults = new();
    readonly List<string> handed = new();  // CON-423: the files this thread's turn gave, as its main session reads them
    int attachmentCount;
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
        foreach (var prefix in new[] { Files.Marker, Files.Root + Path.DirectorySeparatorChar })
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
        return Send(message, [], "console", receipt: true);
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
    /// is told the result of each in its next message. The files (views) that were taken, or null. The text still has its working
    /// paths: a task for a thread needs them (CON-423), so the caller hides them after it took the orders.</summary>
    (string Text, JsonArray? Files, string Note) TakeAttachments(string text)
    {
        var (rest, asked) = Files.Take(text);
        if (asked.Count == 0 && !text.Contains(Files.Marker)) return (text, null, "");
        if (attachmentReceipt) return (rest, null, "");
        var sid = Sid;
        var made = new JsonArray();
        var report = new List<string>();
        if (sid == null)
        {
            report.Add("The console could not attach the files: the chat has no session yet. Try again in your next answer.");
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
                    continue;
                }
                var (entry, why) = Files.Attach(cfg, Cwd, Project, sid, path, name, title);
                if (entry == null)
                {
                    Audit.Write("attachment_refused", ("sid", sid), ("name", shown), ("why", why));
                    report.Add($"NOT delivered: {shown}: {why}. Do not tell the owner it was given.");
                    continue;
                }
                Audit.Write("attachment", ("sid", sid), ("name", shown), ("size", entry.Long("size")), ("id", entry.Str("id")));
                made.Add((JsonNode)Files.View(entry));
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
        var note = ThreadId != null && report.Count > 0 ? "\n(Console: " + string.Join(" ", report) + ")" : "";
        return (rest, made.Count > 0 ? made : null, note);
    }
}
