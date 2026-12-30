using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

static partial class Sessions
{
    /// <summary>CON-600, CON-601: one page of a chat for the screen.</summary>
    internal sealed record HistoryPage(JsonArray Items, string? Older, long Read);

    internal static HistoryPage? Page(string sid, string? before, int messages, int most, long read) => new(History(sid), null, long.MaxValue);
}
