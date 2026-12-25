using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>Small JsonNode helpers: the console works on JSON documents, never on reflected types (AOT-safe).</summary>
static class J
{
    static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    static readonly JsonSerializerOptions Pretty = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = true };
    static readonly JsonDocumentOptions Lenient = new() { AllowTrailingCommas = true };

    public static string Dump(JsonNode? n, bool pretty = false) => n?.ToJsonString(pretty ? Pretty : Compact) ?? "null";

    /// <summary>The node parsed from text, or null when it is not JSON.</summary>
    public static JsonNode? Parse(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        try { return JsonNode.Parse(text, documentOptions: Lenient); }
        catch (JsonException) { return null; }
    }

    public static JsonObject? Obj(string? text) => Parse(text) as JsonObject;

    public static string Str(this JsonNode? n, string key, string def = "")
    {
        var v = (n as JsonObject)?[key];
        return v is JsonValue jv && jv.TryGetValue(out string? s) ? s ?? def : def;
    }

    public static bool Bool(this JsonNode? n, string key, bool def = false)
    {
        var v = (n as JsonObject)?[key];
        if (v is not JsonValue jv) return def;
        if (jv.TryGetValue(out bool b)) return b;
        return def;
    }

    public static long Long(this JsonNode? n, string key, long def = 0)
    {
        var v = (n as JsonObject)?[key];
        if (v is not JsonValue jv) return def;
        if (jv.TryGetValue(out long l)) return l;
        if (jv.TryGetValue(out int i)) return i;  // a value set in memory as an int (a new connection's port)
        if (jv.TryGetValue(out double d)) return (long)d;
        if (jv.TryGetValue(out string? s) && long.TryParse(s, out l)) return l;
        return def;
    }

    public static double Num(this JsonNode? n, string key, double def = 0)
    {
        var v = (n as JsonObject)?[key];
        if (v is not JsonValue jv) return def;
        if (jv.TryGetValue(out double d)) return d;
        if (jv.TryGetValue(out long l)) return l;
        return def;
    }

    public static JsonObject O(this JsonNode? n, string key) => (n as JsonObject)?[key] as JsonObject ?? new JsonObject();
    public static JsonArray A(this JsonNode? n, string key) => (n as JsonObject)?[key] as JsonArray ?? new JsonArray();

    /// <summary>The text of a string node (or "" for anything else).</summary>
    public static string Text(this JsonNode? n) => n is JsonValue v && v.TryGetValue(out string? s) ? s ?? "" : "";

    public static List<string> Strings(this JsonNode? n, string key) =>
        n.A(key).Select(x => x.Text()).Where(x => x.Length > 0).ToList();

    public static JsonArray Arr(IEnumerable<string> items) => new(items.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());

    /// <summary>A deep copy (a node can only have one parent).</summary>
    public static JsonNode? Copy(this JsonNode? n) => n?.DeepClone();

    /// <summary>{...a, ...b}: b's keys over a copy of a.</summary>
    public static JsonObject Merge(JsonObject a, JsonObject b)
    {
        var o = (JsonObject)a.DeepClone();
        foreach (var (k, v) in b) o[k] = v?.DeepClone();
        return o;
    }
}
