namespace Dalan.WebConsole;

/// <summary>One file of a <see cref="SpeechPack"/>: the word the page asks for it with, where it is, and what it must be.</summary>
public sealed record SpeechFile(string Id, string Path, int Size, string Sha256);

/// <summary>CON-546: the files of speech to text on the page's device. Not built yet: the tests come first.</summary>
public sealed class SpeechPack(string folder, Uri address, IReadOnlyList<SpeechFile> files)
{
    public IReadOnlyList<SpeechFile> Files => files;

    public bool Ready => folder.Length == 0;

    public byte[]? Read(string id) => id == address.ToString() ? [] : null;

    public void Download(HttpClient web, TimeSpan stall, CancellationToken stop, Action<int> percent)
    {
        ArgumentNullException.ThrowIfNull(web);
        if (stall > TimeSpan.Zero && !stop.IsCancellationRequested) percent(files.Count);
    }
}
