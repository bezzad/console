using System.Reflection;

namespace Dalan.Agent;

/// <summary>SITE-43: the version of this agent. A release is x.y.z (DEL-13); a build of no release has a "+" part.</summary>
public static class AgentVersion
{
    public static string Current { get; } =
        typeof(AgentVersion).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "";

    /// <summary>The release number without the "+" part.</summary>
    public static string Of(string version) => version.Split('+')[0];

    /// <summary>True when <paramref name="version"/> is older than <paramref name="other"/>, number by number.</summary>
    public static bool IsOlder(string version, string other) =>
        Parse(Of(version)) is { } a && Parse(Of(other)) is { } b && a < b;

    private static Version? Parse(string text) => Version.TryParse(text, out var version) ? version : null;
}
