using System.Runtime.InteropServices;

namespace Dalan.WebConsole;

/// <summary>The few libc calls .NET has no API for (Linux and macOS). Source-generated P/Invoke: AOT-safe.</summary>
static partial class Libc
{
    const string L = "libc";
    public static readonly bool Mac = OperatingSystem.IsMacOS();

    public static int O_WRONLY => 1;
    public static int O_RDWR => 2;
    public static int O_CREAT => Mac ? 0x200 : 0x40;
    public static int O_APPEND => Mac ? 0x8 : 0x400;
    public static int O_NOCTTY => Mac ? 0x20000 : 0x100;
    public static int O_CLOEXEC => Mac ? 0x1000000 : 0x80000;
    public static ulong TIOCSWINSZ => Mac ? 0x80087467UL : 0x5414UL;
    public static ulong FIOCLEX => Mac ? 0x20006601UL : 0x5451UL;  // close on exec; no variadic argument, unlike fcntl
    public const int SIGHUP = 1, SIGTERM = 15, EINTR = 4;

    [LibraryImport(L, EntryPoint = "open", StringMarshalling = StringMarshalling.Utf8, SetLastError = true)]
    public static partial int Open(string path, int flags, int mode);

    [LibraryImport(L, EntryPoint = "read", SetLastError = true)]
    public static unsafe partial nint Read(int fd, byte* buf, nint count);

    [LibraryImport(L, EntryPoint = "write", SetLastError = true)]
    public static unsafe partial nint Write(int fd, byte* buf, nint count);

    [LibraryImport(L, EntryPoint = "close")]
    public static partial int Close(int fd);

    [LibraryImport(L, EntryPoint = "dup", SetLastError = true)]
    public static partial int Dup(int fd);

    [LibraryImport(L, EntryPoint = "dup2", SetLastError = true)]
    public static partial int Dup2(int fd, int target);

    [LibraryImport(L, EntryPoint = "kill", SetLastError = true)]
    public static partial int Kill(int pid, int sig);

    [LibraryImport(L, EntryPoint = "waitpid", SetLastError = true)]
    public static partial int WaitPid(int pid, out int status, int options);

    [LibraryImport(L, EntryPoint = "geteuid")]
    public static partial uint GetEUid();

    [LibraryImport(L, EntryPoint = "ioctl", SetLastError = true)]
    public static unsafe partial int Ioctl(int fd, ulong request, void* arg);

    [LibraryImport(L, EntryPoint = "posix_openpt", SetLastError = true)]
    public static partial int PosixOpenPt(int flags);

    [LibraryImport(L, EntryPoint = "grantpt", SetLastError = true)]
    public static partial int GrantPt(int fd);

    [LibraryImport(L, EntryPoint = "unlockpt", SetLastError = true)]
    public static partial int UnlockPt(int fd);

    [LibraryImport(L, EntryPoint = "ptsname")]
    public static partial nint PtsName(int fd);

    [LibraryImport(L, EntryPoint = "posix_spawnattr_init")]
    public static partial int SpawnAttrInit(nint attr);

    [LibraryImport(L, EntryPoint = "posix_spawnattr_destroy")]
    public static partial int SpawnAttrDestroy(nint attr);

    [LibraryImport(L, EntryPoint = "posix_spawnattr_setflags")]
    public static partial int SpawnAttrSetFlags(nint attr, short flags);

    [LibraryImport(L, EntryPoint = "posix_spawnattr_setsigdefault")]
    public static partial int SpawnAttrSetSigDefault(nint attr, nint sigset);

    [LibraryImport(L, EntryPoint = "posix_spawnattr_setsigmask")]
    public static partial int SpawnAttrSetSigMask(nint attr, nint sigset);

    [LibraryImport(L, EntryPoint = "sigfillset")]
    public static partial int SigFillSet(nint set);

    [LibraryImport(L, EntryPoint = "sigemptyset")]
    public static partial int SigEmptySet(nint set);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_init")]
    public static partial int ActionsInit(nint fa);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_destroy")]
    public static partial int ActionsDestroy(nint fa);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_addopen", StringMarshalling = StringMarshalling.Utf8)]
    public static partial int ActionsAddOpen(nint fa, int fd, string path, int flags, int mode);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_adddup2")]
    public static partial int ActionsAddDup2(nint fa, int fd, int newfd);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_addclose")]
    public static partial int ActionsAddClose(nint fa, int fd);

    [LibraryImport(L, EntryPoint = "posix_spawn_file_actions_addchdir_np", StringMarshalling = StringMarshalling.Utf8)]
    public static partial int ActionsAddChdir(nint fa, string path);

    [LibraryImport(L, EntryPoint = "posix_spawnp")]
    public static partial int SpawnP(out int pid, nint file, nint fa, nint attr, nint argv, nint envp);

    [LibraryImport(L, EntryPoint = "realpath", StringMarshalling = StringMarshalling.Utf8)]
    private static partial nint RealPathC(string path, nint resolved);

    [LibraryImport(L, EntryPoint = "free")]
    private static partial void Free(nint p);

    /// <summary>libc realpath (every symlink resolved), or null when the path does not exist.</summary>
    public static string? RealPath(string path)
    {
        var p = RealPathC(path, 0);
        if (p == 0) return null;
        try { return Marshal.PtrToStringUTF8(p); }
        finally { Free(p); }
    }

    /// <summary>POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSID (glibc 2.26+, macOS 10.15+).</summary>
    public static short SpawnFlags => (short)(Mac ? (0x04 | 0x08 | 0x400) : (0x04 | 0x08 | 0x80));
}
