using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>How two bodies of a request of the AI Gateway are compared (CON-505).</summary>
public static class GatewayBody
{
    /// <summary>SHA-256 of the body as it was sent, its names in order and with no spaces, so order, spaces and escapes do not count.
    /// The sealed record keeps it, so it holds after a restart. It is never logged.</summary>
    public static string Hash(JsonObject body)
    {
        var sorted = new JsonObject(body.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, p.Value?.DeepClone())));
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(sorted.ToJsonString())));
    }
}
