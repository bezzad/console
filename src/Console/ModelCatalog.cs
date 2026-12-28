using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-552, CON-554: when a list is read again, and what an answer changes. Pure: the time and the answers are given.</summary>
public static class ModelPolicy
{
    public static bool Due(long at, long tried, long now, long every, long retry) => false;

    public static JsonArray Merge(JsonArray kept, JsonArray got, int reads) => (JsonArray)kept.DeepClone();
}
