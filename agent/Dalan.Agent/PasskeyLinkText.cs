using System.Globalization;

namespace Dalan.Agent;

/// <summary>AGT-34: the one-time passkey link (SITE-31) as steps a person can follow.</summary>
public static class PasskeyLinkText
{
    /// <summary>The link on its own line (an OSC 8 link when <paramref name="hyperlink"/>), then what to do with it.</summary>
    public static string Of(PasskeyLink link, bool opened, bool hyperlink)
    {
        var until = link.ExpiresAt.ToUniversalTime().ToString("HH:mm", CultureInfo.InvariantCulture);
        var shown = hyperlink ? $"\e]8;;{link.Url}\e\\{link.Url}\e]8;;\e\\" : link.Url;
        var first = opened
            ? "1. It is open in your browser now. For your phone instead, open the link there."
            : "1. Open the link in Chrome, Edge or Safari (Ctrl+click it, or copy it), on this computer or on your phone.";
        return $"""
            Add a passkey with this one-time link (works once, until {until} UTC; do not share it):
            {shown}
            {first}
            2. Press "Make the passkey" and confirm with your fingerprint, face or PIN.
            3. On Windows pick "Windows Hello" or "This device". Not in the list? Set a PIN first
               (Settings > Accounts > Sign-in options > PIN), then open the link again.
            Link too old or used? Run: dalan passkey link
            """ + Qr(link);
    }

    /// <summary>AGT-36: the QR the server drew for the link (SITE-31), to scan with the other device's camera.</summary>
    private static string Qr(PasskeyLink link) => link.Qr is { Length: > 0 } qr
        ? $"{Environment.NewLine}Or scan this QR with the camera of the other device:{Environment.NewLine}{qr.TrimEnd('\r', '\n')}"
        : "";

    /// <summary>
    /// An OSC 8 link only in a terminal of Linux or macOS whose TERM is set and not "dumb". An old Windows console prints
    /// the escape bytes; Windows Terminal and Git Bash make the bare address a link by themselves.
    /// </summary>
    public static bool Hyperlinks(bool outputRedirected, bool windows, Func<string, string?> environment) =>
        !outputRedirected && !windows && environment("TERM") is { Length: > 0 } term && term != "dumb";
}
