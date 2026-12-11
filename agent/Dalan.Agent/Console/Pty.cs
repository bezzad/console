using System.Runtime.InteropServices;

namespace Dalan.WebConsole;

/// <summary>A program on a pseudo-terminal. One interface for every OS (CON-84): <see cref="UnixPty"/> on Linux and
/// macOS, <see cref="WindowsPty"/> (ConPTY) on Windows.</summary>
interface IPty
{
    int Pid { get; }
    /// <summary>Output, or 0 when the program has gone.</summary>
    int Read(byte[] buf);
    void Write(ReadOnlySpan<byte> data);
    void Resize(int cols, int rows);
    /// <summary>Hang up (SIGHUP): the program ends as when its terminal closes.</summary>
    void Kill();
    /// <summary>Wait for the end; the exit code (negative: the signal that ended it).</summary>
    int Wait();
    void Close();
    /// <summary>CON-172: the program waits for a secret (a password prompt): canonical input with echo off. Readline,
    /// vim and the TUIs also turn echo off, but they read raw keys (no ICANON), so they are not secrets.</summary>
    bool Secret => false;

    static IPty Start(IReadOnlyList<string> argv, string cwd, IDictionary<string, string?> env, int cols, int rows) =>
        OperatingSystem.IsWindows() ? WindowsPty.Spawn(Proc.Resolve(argv), cwd, env, cols, rows)
            : UnixPty.Spawn(argv, cwd, env, cols, rows);
}

/// <summary>posix_openpt + posix_spawn with POSIX_SPAWN_SETSID and the slave opened as fd 0-2, so it becomes the
/// controlling terminal. Unlike fork(), nothing managed runs in the child: the safe way in .NET.</summary>
sealed unsafe class UnixPty : IPty
{
    int master;
    public int Pid { get; private set; }

    UnixPty(int m, int pid) => (master, Pid) = (m, pid);

    public static UnixPty Spawn(IReadOnlyList<string> argv, string cwd, IDictionary<string, string?> env, int cols, int rows)
    {
        var m = Libc.PosixOpenPt(Libc.O_RDWR | Libc.O_NOCTTY);
        if (m < 0) throw new IOException($"posix_openpt: errno {Marshal.GetLastPInvokeError()}");
        var ok = false;
        nint fa = Marshal.AllocHGlobal(1024), attr = Marshal.AllocHGlobal(1024), sigs = Marshal.AllocHGlobal(256);
        var strings = new List<nint>();
        try
        {
            if (Libc.GrantPt(m) != 0 || Libc.UnlockPt(m) != 0) throw new IOException("grantpt/unlockpt failed");
            var slave = Marshal.PtrToStringUTF8(Libc.PtsName(m)) ?? throw new IOException("ptsname failed");
            SetSize(m, cols, rows);
            Check(Libc.ActionsInit(fa), "file_actions_init");
            Check(Libc.ActionsAddOpen(fa, 0, slave, Libc.O_RDWR, 0), "addopen");
            Check(Libc.ActionsAddDup2(fa, 0, 1), "dup2");
            Check(Libc.ActionsAddDup2(fa, 0, 2), "dup2");
            Check(Libc.ActionsAddClose(fa, m), "addclose");
            Check(Libc.ActionsAddChdir(fa, cwd), "addchdir");
            Check(Libc.SpawnAttrInit(attr), "spawnattr_init");
            Check(Libc.SpawnAttrSetFlags(attr, Libc.SpawnFlags), "setflags");
            _ = Libc.SigEmptySet(sigs);
            Check(Libc.SpawnAttrSetSigMask(attr, sigs), "setsigmask");
            _ = Libc.SigFillSet(sigs);  // every signal back to its default (.NET ignores SIGPIPE, a shell must not)
            Check(Libc.SpawnAttrSetSigDefault(attr, sigs), "setsigdefault");
            nint Str(string s) { var p = Marshal.StringToCoTaskMemUTF8(s); strings.Add(p); return p; }
            nint Arr(IEnumerable<string> items)
            {
                var list = items.Select(Str).Append(0).ToArray();
                var p = Marshal.AllocHGlobal(list.Length * sizeof(nint));
                strings.Add(p);
                for (var i = 0; i < list.Length; i++) Marshal.WriteIntPtr(p, i * sizeof(nint), list[i]);
                return p;
            }
            var argvP = Arr(argv);
            var envP = Arr(env.Where(kv => kv.Value != null).Select(kv => $"{kv.Key}={kv.Value}"));
            var err = Libc.SpawnP(out var pid, Marshal.ReadIntPtr(argvP), fa, attr, argvP, envP);
            if (err != 0) throw new IOException($"cannot start {argv[0]}: errno {err}");
            ok = true;
            return new UnixPty(m, pid);
        }
        finally
        {
            _ = Libc.ActionsDestroy(fa);
            _ = Libc.SpawnAttrDestroy(attr);
            Marshal.FreeHGlobal(fa);
            Marshal.FreeHGlobal(attr);
            Marshal.FreeHGlobal(sigs);
            foreach (var p in strings) Marshal.FreeCoTaskMem(p);
            if (!ok) _ = Libc.Close(m);
        }
    }

    static void Check(int r, string what)
    {
        if (r != 0) throw new IOException($"{what}: errno {r}");
    }

    static void SetSize(int fd, int cols, int rows)
    {
        var ws = stackalloc ushort[4];
        ws[0] = (ushort)Math.Clamp(rows, 2, 1000);
        ws[1] = (ushort)Math.Clamp(cols, 2, 1000);
        Libc.Ioctl(fd, Libc.TIOCSWINSZ, ws);
    }

    public int Read(byte[] buf)
    {
        while (true)
        {
            var fd = master;
            if (fd < 0) return 0;
            fixed (byte* p = buf)
            {
                var n = Libc.Read(fd, p, buf.Length);
                if (n >= 0) return (int)n;
                if (Marshal.GetLastPInvokeError() != Libc.EINTR) return 0;  // EIO: the program and its terminal are gone
            }
        }
    }

    public void Write(ReadOnlySpan<byte> data)
    {
        fixed (byte* p = data)
        {
            var done = 0;
            while (done < data.Length && master >= 0)
            {
                var n = Libc.Write(master, p + done, data.Length - done);
                if (n < 0 && Marshal.GetLastPInvokeError() != Libc.EINTR) return;
                if (n > 0) done += (int)n;
            }
        }
    }

    public void Resize(int cols, int rows)
    {
        if (master >= 0) SetSize(master, cols, rows);
    }

    public void Kill() => Libc.Kill(Pid, Libc.SIGHUP);

    public bool Secret
    {
        get
        {
            var fd = master;
            if (fd < 0) return false;
            var t = stackalloc byte[256];  // struct termios: 60 bytes on Linux, 72 on macOS
            if (Libc.TcGetAttr(fd, t) != 0) return false;  // on Linux the master answers for the slave's line settings
            var lflag = Libc.Mac ? *(ulong*)(t + 24) : *(uint*)(t + 12);
            ulong echo = 0x8, icanon = Libc.Mac ? 0x100UL : 0x2UL;
            return (lflag & icanon) != 0 && (lflag & echo) == 0;
        }
    }

    public int Wait()
    {
        while (true)
        {
            var r = Libc.WaitPid(Pid, out var status, 0);
            if (r == Pid) return (status & 0x7f) == 0 ? (status >> 8) & 0xff : -(status & 0x7f);
            if (r < 0 && Marshal.GetLastPInvokeError() != Libc.EINTR) return 0;
        }
    }

    public void Close()
    {
        var fd = Interlocked.Exchange(ref master, -1);
        if (fd >= 0) _ = Libc.Close(fd);
    }
}
