using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-113: the ids of the owner's messages the console took, the last `sends_kept` of them, in the store ("sends"), so
/// a message sent again after its ack was lost is taken once, also in a chat that closed or after a restart.</summary>
static class Sends
{
    public static bool Taken(string id) => Store.Doc.A("sends").Any(x => x.Text() == id);

    public static void Take(string id, int keep) => Store.Update(d =>
    {
        if (d["sends"] is not JsonArray ids) d["sends"] = ids = new JsonArray();
        ids.Add((JsonNode?)JsonValue.Create(id));
        while (ids.Count > keep) ids.RemoveAt(0);
    });
}
