using System.Security.Cryptography;
using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

/// <summary>CON-54: photos from the page, kept only in memory (never on disk) for an hour, sent to Claude as image
/// blocks. A page reaches one by its link: `api/image?id=…` (here) or `api/image?sid=…&amp;ref=line.block` (in the
/// session's transcript).</summary>
static class Images
{
    sealed record Photo(string Mime, byte[] Data, DateTime At, string? FileId);
    static readonly Dictionary<string, Photo> Kept = new();
    static readonly TimeSpan Life = TimeSpan.FromHours(1);
    const long MaxTotal = 100L * 1024 * 1024;  // the oldest go first past this

    /// <summary>The image type from the first bytes (never the name or the header): png, jpeg, gif, webp, else null.</summary>
    public static string? Sniff(ReadOnlySpan<byte> b) =>
        b.StartsWith((byte[])[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) ? "image/png"
        : b.StartsWith((byte[])[0xFF, 0xD8, 0xFF]) ? "image/jpeg"
        : b.StartsWith("GIF87a"u8) || b.StartsWith("GIF89a"u8) ? "image/gif"
        : b.Length >= 12 && b.StartsWith("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8) ? "image/webp"
        : null;

    /// <summary>Keep it; its link.</summary>
    public static string Keep(string mime, byte[] data, string? fileId = null)
    {
        var id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));
        lock (Kept)
        {
            foreach (var old in Kept.Where(kv => DateTime.UtcNow - kv.Value.At > Life).Select(kv => kv.Key).ToList()) Kept.Remove(old);
            while (Kept.Count > 0 && Kept.Values.Sum(p => (long)p.Data.Length) + data.Length > MaxTotal)
                Kept.Remove(Kept.MinBy(kv => kv.Value.At).Key);
            Kept[id] = new Photo(mime, data, DateTime.UtcNow, fileId);
        }
        return "api/image?id=" + id;
    }

    /// <summary>A kept photo by its link, or null (unknown or expired).</summary>
    public static (string Mime, byte[] Data)? Get(string link)
    {
        var id = link.StartsWith("api/image?id=") ? link[13..] : link;
        lock (Kept) return Kept.TryGetValue(id, out var p) && DateTime.UtcNow - p.At <= Life ? (p.Mime, p.Data) : null;
    }

    /// <summary>CON-381: the store copy of a kept photo (its file id), or null.</summary>
    public static string? FileOf(string link)
    {
        var id = link.StartsWith("api/image?id=") ? link[13..] : link;
        lock (Kept) return Kept.TryGetValue(id, out var p) ? p.FileId : null;
    }

    /// <summary>Claude's image block (the shape Claude Code writes for a pasted image).</summary>
    public static JsonObject Block(string mime, byte[] data) => new()
    {
        ["type"] = "image",
        ["source"] = new JsonObject { ["type"] = "base64", ["media_type"] = mime, ["data"] = Convert.ToBase64String(data) },
    };

    /// <summary>GET /api/image: a kept photo, or one in an allowed session's transcript.</summary>
    public static void Serve(Request r)
    {
        (string Mime, byte[] Data)? photo;
        if (r.Q1("sid") is { Length: > 0 } sid)
        {
            var s = Sessions.Find(r.Cfg, sid);
            if (s == null || !s.Bool("allowed")) { r.Error(403, "session outside the allowed workspace folders"); return; }
            photo = Sessions.Image(sid, r.Q1("ref"));
        }
        else photo = Get(r.Q1("id"));
        if (photo is not { } p) { r.Error(404, "no such photo"); return; }
        r.Reply(200, p.Data, p.Mime, ("Cache-Control", "private, max-age=86400"));
    }
}
