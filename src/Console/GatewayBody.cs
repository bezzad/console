using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>How two bodies of a request of the AI Gateway are compared (CON-505).</summary>
public static class GatewayBody
{
    /// <summary>The hash that the sealed record keeps. It is never logged.</summary>
    public static string Hash(JsonObject body) => "";
}
