"""CON-20: the console refuses to run as Administrator, and GitHub's Windows computers run everything as Administrator. So the
tests start it there as a user does: with the same user and no Administrator rights. The console itself has no way round."""
import contextlib
import os
import subprocess


def elevated():
    """This test runs as Administrator on Windows."""
    if os.name != "nt":
        return False
    import ctypes
    return bool(ctypes.windll.shell32.IsUserAnAdmin())


@contextlib.contextmanager
def as_user():
    """A program started inside this block has no Administrator rights; nothing changes elsewhere."""
    if not elevated():
        yield
        return
    real = subprocess._winapi.CreateProcess
    subprocess._winapi.CreateProcess = _create
    try:
        yield
    finally:
        subprocess._winapi.CreateProcess = real


def _create(program, command, _process, _thread, inherit, flags, env, folder, start):
    """_winapi.CreateProcess with a token that Windows made from ours without the rights of an Administrator."""
    import ctypes
    from ctypes import wintypes as w

    class Startup(ctypes.Structure):
        _fields_ = [("cb", w.DWORD), ("reserved", w.LPWSTR), ("desktop", w.LPWSTR), ("title", w.LPWSTR),
                    *((n, w.DWORD) for n in ("x", "y", "xs", "ys", "xc", "yc", "fill", "flags")),
                    ("show", w.WORD), ("cb2", w.WORD), ("reserved2", ctypes.c_void_p), ("stdin", w.HANDLE), ("stdout", w.HANDLE), ("stderr", w.HANDLE)]

    class Made(ctypes.Structure):
        _fields_ = [("process", w.HANDLE), ("thread", w.HANDLE), ("pid", w.DWORD), ("tid", w.DWORD)]

    advapi, kernel = ctypes.WinDLL("advapi32", use_last_error=True), ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = w.HANDLE
    kernel.CloseHandle.argtypes = [w.HANDLE]
    advapi.OpenProcessToken.argtypes = [w.HANDLE, w.DWORD, ctypes.POINTER(w.HANDLE)]
    advapi.CreateRestrictedToken.argtypes = [w.HANDLE, w.DWORD, w.DWORD, ctypes.c_void_p, w.DWORD, ctypes.c_void_p, w.DWORD, ctypes.c_void_p, ctypes.POINTER(w.HANDLE)]
    advapi.GetTokenInformation.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD, ctypes.POINTER(w.DWORD)]
    advapi.CreateProcessAsUserW.argtypes = [w.HANDLE, w.LPCWSTR, w.LPWSTR, ctypes.c_void_p, ctypes.c_void_p, w.BOOL, w.DWORD,
                                            ctypes.c_void_p, w.LPCWSTR, ctypes.POINTER(Startup), ctypes.POINTER(Made)]

    def must(done):
        if not done:
            raise ctypes.WinError(ctypes.get_last_error())

    mine, token = w.HANDLE(), w.HANDLE()
    must(advapi.OpenProcessToken(kernel.GetCurrentProcess(), 0x1 | 0x2 | 0x8 | 0x80, ctypes.byref(mine)))  # assign, duplicate, query, default
    try:
        must(advapi.CreateRestrictedToken(mine, 0x4, 0, None, 0, None, 0, None, ctypes.byref(token)))  # LUA_TOKEN
        still, size = w.DWORD(), w.DWORD()
        must(advapi.GetTokenInformation(token, 20, ctypes.byref(still), 4, ctypes.byref(size)))  # TokenElevation
        if still.value:
            raise AssertionError("Windows gave no token without the rights of an Administrator")
        s, made = Startup(cb=ctypes.sizeof(Startup)), Made()
        if start is not None:
            s.flags, s.show, s.stdin, s.stdout, s.stderr = start.dwFlags, start.wShowWindow, *(int(h) if h else None for h in (start.hStdInput, start.hStdOutput, start.hStdError))
        block = ctypes.create_unicode_buffer("".join(f"{k}={v}\0" for k, v in env.items()) + "\0") if env is not None else None
        must(advapi.CreateProcessAsUserW(token, program, ctypes.create_unicode_buffer(command), None, None, bool(inherit), flags | 0x400, block, folder,
                                         ctypes.byref(s), ctypes.byref(made)))  # CREATE_UNICODE_ENVIRONMENT
        return made.process, made.thread, made.pid, made.tid
    finally:
        for h in (mine, token):
            if h:
                kernel.CloseHandle(h)
