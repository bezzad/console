using System.Security.Cryptography;
using System.Text.Json;

namespace Dalan.Agent;

/// <summary>DEL-11: the agent's version and the SHA-256 (hex) of each agent file, as scripts/sign-agent.sh writes it.</summary>
public sealed record ReleaseManifestJson(string Version, Dictionary<string, string> Files);

/// <summary>
/// DEL-11: checks a release manifest with our own public key (no code-signing certificate, decision 6 of m100). The private
/// key is only the repository secret AGENT_SIGNING_KEY, used by the release run. The update (AGT-26) runs a file only when its
/// manifest is verified here and the file's hash matches.
/// </summary>
public static class ReleaseManifest
{
    /// <summary>The owner's key, made on 2026-12-02 (ECDSA P-256).</summary>
    public const string PublicKey = """
        -----BEGIN PUBLIC KEY-----
        MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEjasPpVQzG0GsIVpP13QhHsnRGYkl
        UsfasexVnv+/x0GfWbiB6vXWx1ulJCbLzOTZdfmMyUD8TobvmQ5BSXlfjA==
        -----END PUBLIC KEY-----
        """;

    /// <summary>The manifest, when <paramref name="signature"/> (DER, as openssl writes it) checks with the key; else null.</summary>
    public static ReleaseManifestJson? Verify(byte[] manifest, byte[] signature, string publicKey = PublicKey)
    {
        using var key = ECDsa.Create();
        key.ImportFromPem(publicKey);
        if (key.KeySize != 256) return null;
        bool valid;
        try
        {
            valid = key.VerifyData(manifest, signature, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        }
        catch (CryptographicException)
        {
            return null; // Not a DER signature at all.
        }

        if (!valid) return null;
        try
        {
            return JsonSerializer.Deserialize(manifest, AgentJson.Default.ReleaseManifestJson);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>True when the file is the one the verified manifest names, byte for byte.</summary>
    public static bool Matches(ReleaseManifestJson manifest, string name, string file) =>
        manifest.Files.TryGetValue(name, out var expected) && File.Exists(file)
        && string.Equals(Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(file))), expected, StringComparison.Ordinal);
}
