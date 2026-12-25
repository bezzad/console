using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-285, CON-286: emoji reactions on chat messages. The owner's reactions on answers are kept in the store per
/// session ("session_reactions": sid → message key → emojis); a key is the page's short hash of the answer's text. Claude's
/// reaction lives in its own answer as a marker, so it needs no storage.</summary>
static class Reactions
{
    public static readonly string[] Quick = ["👍", "❤️", "🎉", "👀", "🚀", "🙏"];

    /// <summary>One of the quick picks (a heart with or without its variation selector), else null.</summary>
    public static string? Of(string? emoji)
    {
        var e = (emoji ?? "").Trim().Replace("️", "", StringComparison.Ordinal);
        return Quick.FirstOrDefault(q => q.Replace("️", "", StringComparison.Ordinal) == e && e.Length > 0);
    }

    static bool ValidKey(string key) => key.Length is > 0 and <= 40 && key.All(c => char.IsAsciiLetterOrDigit(c) || c is ':' or '-');

    /// <summary>The owner's reactions of one session: { key: [emoji…] }.</summary>
    public static JsonObject ForSession(string sid) => (JsonObject)Store.Doc.O("session_reactions").O(sid).DeepClone();

    public static void Set(string? sid, string key, string emoji, bool on)
    {
        if (sid == null || !ValidKey(key) || Of(emoji) is not { } e) return;
        var now = Store.Doc.O("session_reactions").O(sid).Strings(key);
        if (now.Contains(e) == on) return;
        Store.Update(d =>
        {
            var all = (JsonObject)d["session_reactions"]!;
            if (all[sid] is not JsonObject mine) all[sid] = mine = new JsonObject();
            var list = mine.Strings(key).Where(x => x != e).ToList();
            if (on) list.Add(e);
            if (list.Count > 0) mine[key] = J.Arr(list); else mine.Remove(key);
            if (mine.Count == 0) all.Remove(sid);
        });
    }

    public static void Forget(string sid)
    {
        if (Store.Doc.O("session_reactions").ContainsKey(sid)) Store.Update(d => ((JsonObject)d["session_reactions"]!).Remove(sid));
    }
}
