using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-113, CON-317: a send id survives a lost ack and a restart. Until the transcript catches up,
/// keep the owner's row with the id in the same sealed write. Older consoles still read the list of ids.</summary>
static class Sends
{
    public static bool Taken(string id, JsonObject? snapshot = null) => (snapshot ?? Store.Doc).A("sends").Any(x => x.Text() == id);

    public static void Take(string id, int keep, string? sid = null, JsonObject? row = null) => Store.Update(d =>
    {
        if (d["sends"] is not JsonArray ids) d["sends"] = ids = new JsonArray();
        if (d["sent_rows"] is not JsonObject rows) d["sent_rows"] = rows = new JsonObject();
        ids.Add((JsonNode?)JsonValue.Create(id));
        if (row != null)
        {
            row["sid"] = sid;
            rows[id] = row;
        }
        while (ids.Count > keep)
        {
            rows.Remove(ids[0].Text());
            ids.RemoveAt(0);
        }
    });

    public static void Adopt(string key, string sid)
    {
        if (Store.Doc.O("sent_rows").Any(pair => pair.Value.Str("sid") == key))
            Store.Update(d =>
            {
                foreach (var (_, row) in d.O("sent_rows"))
                    if (row is JsonObject item && item.Str("sid") == key) item["sid"] = sid;
            });
    }

    public static void Forget(IEnumerable<string> sessions)
    {
        var ids = sessions.ToHashSet();
        Remove(Store.Doc.O("sent_rows").Where(kv => ids.Contains(kv.Value.Str("sid"))).Select(kv => kv.Key).ToList());
    }

    static void Remove(List<string> ids)
    {
        if (ids.Count > 0) Store.Update(d =>
        {
            var rows = d.O("sent_rows");
            foreach (var id in ids) rows.Remove(id);
        });
    }

    /// <summary>Only match original transcript rows and use each at most once. Two identical sends are two messages.
    /// A missing row stands at its own time, before the first row that is later: the AI may never have written it, and the chat
    /// went on. A row with no time of its own stays with the ones before it.</summary>
    public static void Fill(JsonObject snapshot, string sid, Sessions.HistoryPage page)
    {
        var chain = Sessions.Chain(sid).ToHashSet();
        var original = page.Items.OfType<JsonObject>().Where(i => i.Str("kind") == "user").ToList();
        var recorded = new List<string>();
        var missing = new HashSet<string>();
        foreach (var (id, value) in snapshot.O("sent_rows"))
        {
            if (value is not JsonObject row || !chain.Contains(row.Str("sid"))) continue;
            var at = row.Num("at");
            if (!page.Holds(at)) continue;
            if (original.FirstOrDefault(i => Sessions.Recorded(i, row)) is { } found)
            {
                original.Remove(found);
                found["qid"] = id;
                recorded.Add(id);
                continue;
            }
            missing.Add(row.Str("text"));
            var item = (JsonObject)row.DeepClone();
            item.Remove("sid");
            item["qid"] = id;
            var later = page.Items.ToList().FindIndex(i => i.Num("at") > at);
            page.Items.Insert(later < 0 ? page.Items.Count : later, (JsonNode)item);
        }
        // Keep a match while the same words are still in flight, or the next read could match the older row again.
        Remove(recorded.Where(id => !missing.Contains(snapshot.O("sent_rows")[id].Str("text"))).ToList());
    }
}
