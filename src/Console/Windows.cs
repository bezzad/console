using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Dalan.WebConsole;

/// <summary>CON-04, CON-84: Windows keeps the data key in the file `key` sealed with DPAPI for this Windows user, so a
/// copied folder opens on no other account or PC.</summary>
sealed partial class DpapiKey : IKeyStore
{
    public byte[]? Load()
    {
        if (!File.Exists(Paths.Key)) return null;
        var k = Run(File.ReadAllBytes(Paths.Key), false);
        if (k.Length != 32) throw new InvalidDataException($"{Paths.Key} is not a 32-byte key");
        return k;
    }

    public void Save(byte[] key) => Paths.WriteAtomic(Paths.Key, Run(key, true));

    [StructLayout(LayoutKind.Sequential)]
    struct Blob
    {
        public int Size;
        public nint Data;
    }

    const int UiForbidden = 1;

    [LibraryImport("crypt32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CryptProtectData(in Blob input, nint description, nint entropy, nint reserved, nint prompt, int flags, out Blob output);

    [LibraryImport("crypt32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CryptUnprotectData(in Blob input, nint description, nint entropy, nint reserved, nint prompt, int flags, out Blob output);

    [LibraryImport("kernel32.dll")]
    private static partial nint LocalFree(nint mem);

    static unsafe byte[] Run(byte[] data, bool seal)
    {
        fixed (byte* p = data)
        {
            var input = new Blob { Size = data.Length, Data = (nint)p };
            Blob output;
            var ok = seal ? CryptProtectData(in input, 0, 0, 0, 0, UiForbidden, out output) : CryptUnprotectData(in input, 0, 0, 0, 0, UiForbidden, out output);
            if (!ok) throw new InvalidDataException($"DPAPI could not {(seal ? "seal" : "open")} {Paths.Key} (error {Marshal.GetLastPInvokeError()})");
            try
            {
                var res = new byte[output.Size];
                Marshal.Copy(output.Data, res, 0, output.Size);
                return res;
            }
            finally { LocalFree(output.Data); }
        }
    }
}

/// <summary>CON-84: a program on a Windows pseudo console (ConPTY, Windows 10 1809 and newer). The console's two pipes
/// carry UTF-8 and VT sequences, like a Unix pty. When the program ends, the pseudo console is closed, so the output
/// pipe ends and the reader stops.</summary>
sealed unsafe partial class WindowsPty : IPty
{
    nint pc, process;
    readonly FileStream input, output;
    int closed;
    public int Pid { get; }

    WindowsPty(nint pc, nint process, int pid, FileStream input, FileStream output) =>
        (this.pc, this.process, Pid, this.input, this.output) = (pc, process, pid, input, output);

    public static WindowsPty Spawn(IReadOnlyList<string> argv, string cwd, IDictionary<string, string?> env, int cols, int rows)
    {
        if (!CreatePipe(out var inRead, out var inWrite, 0, 0) || !CreatePipe(out var outRead, out var outWrite, 0, 0))
            throw new IOException($"CreatePipe: error {Marshal.GetLastPInvokeError()}");
        var hr = CreatePseudoConsole(Size(cols, rows), inRead.DangerousGetHandle(), outWrite.DangerousGetHandle(), 0, out var pc);
        inRead.Dispose();  // the pseudo console holds its own copies
        outWrite.Dispose();
        if (hr != 0)
        {
            inWrite.Dispose();
            outRead.Dispose();
            throw new IOException($"CreatePseudoConsole: 0x{hr:x8} (Windows 10 1809 or newer is needed)");
        }
        nint list = 0, size = 0;
        try
        {
            _ = InitializeProcThreadAttributeList(0, 1, 0, ref size);
            list = Marshal.AllocHGlobal(size);
            if (!InitializeProcThreadAttributeList(list, 1, 0, ref size)
                || !UpdateProcThreadAttribute(list, 0, PseudoConsoleAttribute, pc, sizeof(nint), 0, 0))
                throw new IOException($"the process attribute list: error {Marshal.GetLastPInvokeError()}");
            var si = new StartupInfoEx { Cb = sizeof(StartupInfoEx), Flags = UseStdHandles, AttributeList = list };
            var cmd = (Programs.CommandLine(argv) + "\0").ToCharArray();
            var block = new StringBuilder();
            foreach (var (k, v) in env.Where(kv => kv.Value != null).OrderBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase))
                block.Append(k).Append('=').Append(v).Append('\0');
            var envChars = block.Append('\0').ToString().ToCharArray();
            ProcessInformation pi;
            fixed (char* c = cmd)
            fixed (char* e = envChars)
            {
                if (!CreateProcessW(null, c, 0, 0, false, ExtendedStartupInfo | UnicodeEnvironment, e, cwd, ref si, out pi))
                    throw new IOException($"cannot start {argv[0]}: error {Marshal.GetLastPInvokeError()}");
            }
            CloseHandle(pi.Thread);
            var pty = new WindowsPty(pc, pi.Process, pi.ProcessId, new FileStream(inWrite, FileAccess.Write, 1), new FileStream(outRead, FileAccess.Read, 1));
            new Thread(pty.CloseWhenDone) { IsBackground = true, Name = "conpty-wait" }.Start();
            return pty;
        }
        catch
        {
            ClosePseudoConsole(pc);
            inWrite.Dispose();
            outRead.Dispose();
            throw;
        }
        finally
        {
            if (list != 0)
            {
                DeleteProcThreadAttributeList(list);
                Marshal.FreeHGlobal(list);
            }
        }
    }

    void CloseWhenDone()
    {
        _ = WaitForSingleObject(process, Infinite);
        ClosePc();
    }

    void ClosePc()
    {
        var h = Interlocked.Exchange(ref pc, 0);
        if (h != 0) ClosePseudoConsole(h);
    }

    static int Size(int cols, int rows) => (ushort)Math.Clamp(cols, 2, 1000) | (Math.Clamp(rows, 2, 1000) << 16);

    public int Read(byte[] buf)
    {
        try { return output.Read(buf, 0, buf.Length); }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { return 0; }
    }

    public void Write(ReadOnlySpan<byte> data)
    {
        try
        {
            input.Write(data);
            input.Flush();
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { }
    }

    public void Resize(int cols, int rows)
    {
        var h = pc;
        if (h != 0) _ = ResizePseudoConsole(h, Size(cols, rows));
    }

    /// <summary>Like a hang-up: the program ends.</summary>
    public void Kill()
    {
        var h = process;
        if (h != 0) TerminateProcess(h, 1);
    }

    public int Wait()
    {
        var h = process;
        if (h == 0) return 0;
        _ = WaitForSingleObject(h, Infinite);
        return GetExitCodeProcess(h, out var code) ? code : 0;
    }

    public void Close()
    {
        if (Interlocked.Exchange(ref closed, 1) == 1) return;
        ClosePc();
        input.Dispose();
        output.Dispose();
        var h = Interlocked.Exchange(ref process, 0);
        if (h != 0) CloseHandle(h);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfoEx
    {
        public int Cb;
        public nint Reserved, Desktop, Title;
        public int X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
        public short ShowWindow, Reserved2Size;
        public nint Reserved2, StdInput, StdOutput, StdError;
        public nint AttributeList;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInformation
    {
        public nint Process, Thread;
        public int ProcessId, ThreadId;
    }

    const int UseStdHandles = 0x100;  // no handles: the program must not get this process's own (a log file)
    const int ExtendedStartupInfo = 0x80000, UnicodeEnvironment = 0x400;
    const uint Infinite = 0xFFFFFFFF;
    static readonly nint PseudoConsoleAttribute = 0x20016;

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, nint attributes, int size);

    [LibraryImport("kernel32.dll")]
    private static partial int CreatePseudoConsole(int size, nint input, nint output, uint flags, out nint pc);

    [LibraryImport("kernel32.dll")]
    private static partial int ResizePseudoConsole(nint pc, int size);

    [LibraryImport("kernel32.dll")]
    private static partial void ClosePseudoConsole(nint pc);

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool InitializeProcThreadAttributeList(nint list, int count, int flags, ref nint size);

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool UpdateProcThreadAttribute(nint list, uint flags, nint attribute, nint value, nint size, nint previous, nint returnSize);

    [LibraryImport("kernel32.dll")]
    private static partial void DeleteProcThreadAttributeList(nint list);

    [LibraryImport("kernel32.dll", EntryPoint = "CreateProcessW", StringMarshalling = StringMarshalling.Utf16, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CreateProcessW(string? application, char* commandLine, nint processAttributes, nint threadAttributes,
        [MarshalAs(UnmanagedType.Bool)] bool inheritHandles, int flags, char* environment, string currentDirectory,
        ref StartupInfoEx startupInfo, out ProcessInformation processInformation);

    [LibraryImport("kernel32.dll")]
    private static partial uint WaitForSingleObject(nint handle, uint milliseconds);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetExitCodeProcess(nint process, out int code);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool TerminateProcess(nint process, int code);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CloseHandle(nint handle);
}
