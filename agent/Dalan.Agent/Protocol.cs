using System.Text.Json.Serialization;

namespace Dalan.Agent;

// The tunnel protocol of the server (openspec change l2-site-tunnel, design.md). The agent shares no code with the server;
// the end-to-end tests in tests/Dalan.Sites.Tests run this agent against the real server, so both sides stay the same.

/// <summary>
/// <see cref="Login"/> true (SITE-26, "--login") asks the server to require Dalan's login on these sites; null leaves it.
/// <see cref="Version"/>: this agent's version (SITE-43). <see cref="Locks"/>: the tunnel token of each locked console site (SITE-62).
/// </summary>
public sealed record OpenSession(
    string[] Sites, string? Demo = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Login = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Version = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Dictionary<string, string>? Locks = null);

public sealed record SiteAddress(string Name, string Url);

public sealed record DemoAddress(string Id, string Url, DateTimeOffset ExpiresAt);

/// <summary>
/// SITE-22: with <see cref="StreamChunkKb"/> 0 (an older server) the agent sends every answer whole.
/// SITE-43: <see cref="Update"/>, a newer agent is out. ADM-32: <see cref="Channel"/>, "beta" or "stable".
/// </summary>
public sealed record SessionOpened(
    string Session, SiteAddress[] Sites, int MaxBodyMb, DemoAddress? Demo = null, int StreamChunkKb = 0, int StreamWindow = 0,
    AgentUpdate? Update = null, string Channel = "stable");

/// <summary>SITE-43, SITE-44: a newer agent is out, and how the update goes (AGT-26, AGT-30).</summary>
public sealed record AgentUpdate(string Version, string? MinVersion, int IdleSeconds = 120, int HealthSeconds = 60);

/// <summary>A visitor request; or, over WebSocket, "ack" or "cancel" for a streamed answer (AGT-12), with only the id.</summary>
public sealed record TunnelRequest(
    long Id, string Site, string Method, string Path, Dictionary<string, string[]> Headers, string? Body, bool? Ack = null, bool? Cancel = null);

/// <summary>An answer, or one part of it (AGT-12): <see cref="More"/> says more parts follow; a later part has status 0.</summary>
public sealed record TunnelResponse(long Id, int Status, Dictionary<string, string[]>? Headers, string? Body, bool More = false);

/// <summary>AGT-15: the builder's sites, as "My apps" lists them.</summary>
public sealed record MySites(MySite[] Sites);

/// <summary>AGT-19 also reads <see cref="Id"/> and <see cref="LoginMode"/> (SITE-29); AGT-36 <see cref="Locked"/> (SITE-62).</summary>
public sealed record MySite(string Name, string Url, bool Online, long Id = 0, string? LoginMode = null, bool Locked = false);

/// <summary>AGT-19: a one-time passkey link (SITE-31); AGT-36: <see cref="Qr"/>, the link as a QR in text for the terminal.</summary>
public sealed record PasskeyLink(string Site, string Url, DateTimeOffset ExpiresAt, string? Qr = null);

public sealed record PasskeyInfo(long Id, string Name, DateTimeOffset CreatedAt, DateTimeOffset? LastUsedAt);

public sealed record PasskeyList(PasskeyInfo[] Passkeys);

public sealed record PasskeysRemoved(int Removed);

/// <summary>AGT-19: the login mode of a site (SITE-29) and its fresh paths (SITE-36).</summary>
public sealed record LoginChange(string Mode, string[]? Fresh);

/// <summary>CON-28: keep a site name (SITE-24).</summary>
public sealed record SiteAsk(string Name);

/// <summary>SITE-31; AGT-36: <see cref="Proof"/>, the console's proof when Dalan asks for it (SITE-60).</summary>
public sealed record LinkAsk(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Site,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Proof = null);

/// <summary>AGT-35: lock the console site to this computer (SITE-62).</summary>
public sealed record LockAsk(string Site, string Proof, string Tunnel);

/// <summary>AGT-35: locked now, or a code to approve on a device with the passkey (SITE-62); <see cref="Qr"/> when the server sends one.</summary>
public sealed record LockAnswer(bool Locked, string? Code = null, string? ApproveUrl = null, DateTimeOffset? ExpiresAt = null, string? Qr = null);

public sealed record PollAnswer(TunnelRequest[] Requests);

/// <summary>SITE-44: a 426 also has <see cref="HealthSeconds"/>.</summary>
public sealed record ServerError(string Error, string Message, int HealthSeconds = 0);

/// <summary>
/// One site of the agent: its name and the local port of the app. AGT-20: <see cref="Headers"/> are added to every visitor
/// request of the site on this computer (a value "@file" is read from that file); they never go to Dalan.
/// CON-29: <see cref="Console"/> marks the console site: `dalan run` runs the console, on <see cref="Port"/>.
/// AGT-35: <see cref="Lock"/>, the tunnel token of the console's lock (SITE-62), sent when the session opens.
/// AGT-38: <see cref="Host"/>, the console site's public host, for the console's first line.
/// </summary>
public sealed record SiteEntry(
    string Name, int Port, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Dictionary<string, string>? Headers = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Console = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Lock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Host = null);

/// <summary>AGT-02: the config file. AGT-22: <see cref="Proxy"/>, the proxy to reach Dalan through (http://, socks5://).
/// AGT-39: <see cref="ConsoleTimes"/>.</summary>
public sealed record AgentConfig(
    string? Server, string? Key, List<SiteEntry> Sites, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Proxy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ConsoleTimes? ConsoleTimes = null)
{
    public static AgentConfig Empty => new(null, null, []);
}

/// <summary>AGT-28: one update try, and nothing else: no user, no PC name, no path.</summary>
public sealed record UpdateReportJson(string AgentVersion, string FromVersion, string Os, string Arch, string Channel, string Result);

/// <summary>AGT-01: JSON by source generation, so Native AOT needs no reflection.</summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.SnakeCaseLower, WriteIndented = false)]
[JsonSerializable(typeof(OpenSession))]
[JsonSerializable(typeof(SessionOpened))]
[JsonSerializable(typeof(TunnelRequest))]
[JsonSerializable(typeof(TunnelResponse))]
[JsonSerializable(typeof(PollAnswer))]
[JsonSerializable(typeof(ServerError))]
[JsonSerializable(typeof(MySites))]
[JsonSerializable(typeof(PasskeyLink))]
[JsonSerializable(typeof(PasskeyList))]
[JsonSerializable(typeof(PasskeysRemoved))]
[JsonSerializable(typeof(LoginChange))]
[JsonSerializable(typeof(LinkAsk))]
[JsonSerializable(typeof(LockAsk))]
[JsonSerializable(typeof(LockAnswer))]
[JsonSerializable(typeof(SiteAsk))]
[JsonSerializable(typeof(MySite))]
[JsonSerializable(typeof(AgentConfig))]
[JsonSerializable(typeof(UpdateReportJson))]
[JsonSerializable(typeof(ReleaseManifestJson))]
[JsonSerializable(typeof(ConsoleHello))]
[JsonSerializable(typeof(ConsoleAsk))]
[JsonSerializable(typeof(ConsoleEvent))]
[JsonSerializable(typeof(ConsolePrepared))]
public sealed partial class AgentJson : JsonSerializerContext;
