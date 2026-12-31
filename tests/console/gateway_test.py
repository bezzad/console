"""Black-box tests of the Local AI Gateway (docs/AI-GATEWAY.md, CON-500 to CON-519, CON-33, CON-128): new users, temp folders, fake
engines and accounts; nothing real is touched. tests/console/run starts it before the big suite."""
import concurrent.futures
import faulthandler
import http.client
import http.server
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONSOLE = str(Path(os.environ["CONSOLE_BIN"]).resolve())
TMP = Path(tempfile.mkdtemp(prefix="console-gateway-")).resolve()
API = "/api/v1/ai/requests"
FINAL = ("completed", "failed", "cancelled", "timeout")
KEYS = {"request_id", "status", "result", "engine", "model", "error", "created_at", "started_at", "finished_at"}
LINK = re.compile(r"http://127\.0\.0\.1:\d+(/open\?t=\S+)")
FORWARDED = ("X-Forwarded-For", "X-Forwarded-Host", "X-Forwarded-Proto", "x-forwarded-anything", "Forwarded", "Via", "X-Dalan-User", "X-Dalan-Auth-Time", "X-Tunnel-Proof")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def listens(port):
    try:
        socket.create_connection(("127.0.0.1", port), timeout=1).close()
        return True
    except OSError:
        return False


def until(seconds, what):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if got := what():
            return got
        time.sleep(0.05)
    return False


def alive(pid):
    try:
        return " Z " not in Path(f"/proc/{pid}/stat").read_text().split(")")[-1][:4]
    except OSError:
        return False


class Usage(http.server.BaseHTTPRequestHandler):
    """The usage read of a Claude account: how full it is, or the error it answers, by its token."""
    full, errors = {}, {}

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if status := next((v for k, v in self.errors.items() if k in (self.headers.get("Authorization") or "")), 0):
            self.send_response(status)
            self.send_header("Content-Length", "2")
            self.end_headers()
            self.wfile.write(b"{}")
            return
        used = next((v for k, v in self.full.items() if k in (self.headers.get("Authorization") or "")), 0)
        self.send_response(200)
        for window in ("5h", "7d"):
            self.send_header(f"anthropic-ratelimit-unified-{window}-utilization", str(used))
            self.send_header(f"anthropic-ratelimit-unified-{window}-reset", str(int(time.time()) + 3600))
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *a):
        pass


usage = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Usage)
threading.Thread(target=usage.serve_forever, daemon=True).start()


class World:
    """A user with a console by hand (`serve`), fake engines, a Claude account `a1` and the PC's own Codex."""

    daily = 0

    def __init__(self, name, programs=None, **env):
        self.home, self.port, self.gate = TMP / name, free_port(), free_port()
        self.bin, self.work, self.console = self.home / "bin", self.home / "work", self.home / ".config/dalan/console"
        self.old_token, self.log, self.text_log = self.console / "gateway.token", self.home / "server.log", self.home / "text.log"
        for d in (self.bin, self.work, self.home / ".codex/sessions", self.home / "projects"):
            d.mkdir(parents=True)
        if programs is None:
            for engine in ("claude", "codex"):
                shutil.copy(HERE / f"fake-{engine}", self.bin / engine)
                (self.bin / engine).chmod(0o755)
            levels = [{"effort": e} for e in ("low", "medium", "high", "xhigh")]
            (self.home / ".codex/models_cache.json").write_text(json.dumps({"models": [
                {"slug": s, "visibility": "list", "supported_reasoning_levels": levels[:n], "shell_type": "shell_command", "apply_patch_tool_type": "freeform", "tool_mode": "auto",
                 "supports_search_tool": True, "experimental_supported_tools": ["list_dir"]} for s, n in (("gpt-6.2-sol", 4), ("gpt-6-luna", 2))]}))
            (self.home / ".codex/auth.json").write_text('{"OPENAI_API_KEY": "made-up"}')
            self.quota("pc", 0)
        self.env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("DALAN", "CLAUDE", "CODEX", "XDG_", "CONSOLE_", "ANTHROPIC", "OPENAI"))}
        self.env.update(HOME=str(self.home), CLAUDE_PROJECTS=str(self.home / "projects"), PATH=f"{programs or self.bin}:{os.environ['PATH']}",
                        FAKE_LOG=str(self.home / "fake.log"), FAKE_CODEX_LOG=str(self.home / "codex.log"), FAKE_TEXT=str(HERE / "fake-text-engine"),
                        FAKE_TEXT_LOG=str(self.text_log), ANTHROPIC_BASE_URL=f"http://127.0.0.1:{usage.server_address[1]}", OLLAMA_URL="http://127.0.0.1:1", **env)
        self.run, self.cookie = None, None
        self.cli("port", str(self.port))
        self.cli("projects", "add", "work", str(self.work))
        self.token1 = "sk-ant-oat01-" + "".join(filter(str.isalnum, name)) + "a" * 30
        self.cli("accounts", "add", "a1", stdin=self.token1)
        self.cli("gateway", "port", str(self.gate), ok=False)

    def quota(self, account, used):
        home = self.home / ".codex" if account == "pc" else self.console / "codex" / account
        (home / "quota.json").unlink(missing_ok=True)  # never through the link of a named account to the PC's file
        (home / "quota.json").write_text(json.dumps({"result": {"rateLimits": {"limitId": "codex", "primary": {"windowDurationMins": 300, "usedPercent": used, "resetsAt": int(time.time()) + 3600}}}}))

    def sign_in(self, engine):
        """A new sign-in of the account of this engine, after it was refused (CON-558)."""
        if engine == "codex":
            (self.home / ".codex/auth.json").write_text(json.dumps({"OPENAI_API_KEY": f"made-up-{time.monotonic_ns()}"}))
        else:
            self.token1 = "sk-ant-oat01-" + str(time.monotonic_ns()) + "a" * 30
            assert self.page("/api/accounts/add", {"name": "a1", "token": self.token1})[0] == 200

    def cli(self, *args, stdin="", ok=True):
        r = subprocess.run([CONSOLE, *args], env=self.env, cwd=self.work, input=stdin, capture_output=True, text=True, timeout=30)
        assert not ok or r.returncode == 0, (args, r.stdout + r.stderr)
        return r.stdout + r.stderr if ok else (r.returncode, r.stdout + r.stderr)

    def start(self, on=True):
        with open(self.log, "ab") as log:
            self.run = subprocess.Popen([CONSOLE, "serve"], env=self.env, cwd=self.work, stdin=subprocess.DEVNULL, stdout=log, stderr=log)
        assert until(30, lambda: listens(self.port)), self.log.read_text()
        link = LINK.search(self.cli("open", "--no-open")).group(1)
        self.cookie = self.ask(link, port=self.port)[1]["set-cookie"].split(";")[0]
        self.csrf = self.page("/api/state")[1]["csrf"]
        assert self.page("/api/settings", {"models_refresh_hours": self.daily})[0] == 200  # CON-552: off, but in its own tests
        if on:
            assert self.page("/api/gateway", {"on": True})[0] == 200
            assert until(10, lambda: listens(self.gate)), self.page("/api/gateway")
        return self

    def end(self, kill=False):
        if self.run and self.run.poll() is None:
            self.run.send_signal(signal.SIGKILL if kill else signal.SIGTERM)
            self.run.wait(20)

    def ask(self, path, method="GET", body=None, headers=None, port=None):
        """(status, headers, text) of a call with exactly these headers."""
        c = http.client.HTTPConnection("127.0.0.1", port or self.gate, timeout=30)
        try:
            c.request(method, path, body=body, headers=headers or {})
            r = c.getresponse()
            return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read().decode()
        finally:
            c.close()

    def page(self, path, body=None):
        """(status, JSON) of the console's own page."""
        head = {"Cookie": self.cookie}
        if body is not None:
            head |= {"X-CSRF": self.csrf, "Content-Type": "application/json"}
        status, _, text = self.ask(path, "GET" if body is None else "POST", None if body is None else json.dumps(body), head, self.port)
        return status, json.loads(text)

    def settings(self, **kv):
        for k, v in kv.items():
            self.cli("gateway", k, str(v))

    def call(self, path=API, body=None, method=None, **headers):
        """(status, headers, JSON) of a call of a program; a header's name with _ for -."""
        head = {}
        if body is not None:
            body, head["Content-Type"] = body if isinstance(body, (str, bytes)) else json.dumps(body), "application/json"
        head |= {k.replace("_", "-"): v for k, v in headers.items()}
        status, got, text = self.ask(path, method or ("GET" if body is None else "POST"), body, {k: v for k, v in head.items() if v is not None})
        return status, got, json.loads(text) if text else None

    def post(self, prompt, **fields):
        status, _, made = self.call(body={"source": "arcane-bot", "prompt": prompt, "engine": "claude", **fields})
        assert status == 202, made
        return made["request_id"]

    def read(self, rid):
        status, _, got = self.call(f"{API}/{rid}")
        assert status == 200, got
        return got

    def wait(self, rid, *states, seconds=30):
        states = states or FINAL
        got = until(seconds, lambda: (x := self.read(rid))["status"] in states and x)
        assert got, (self.read(rid), self.runs()[-1:], self.log.read_text()[-1500:])
        return got

    def done(self, prompt, **fields):
        return self.wait(self.post(prompt, **fields))

    def notes(self):
        try:
            return [json.loads(x) for x in self.text_log.read_text().splitlines()]
        except OSError:
            return []

    def runs(self, mark=""):
        """The real runs of the engines (not the console's checks) whose call has `mark`."""
        return [x for x in self.notes() if x.get("call") and not x["check"] and mark in json.dumps(x["call"], ensure_ascii=False)]

    def sessions(self):
        status, all = self.page("/api/sessions")
        assert status == 200
        return all if isinstance(all, list) else all["sessions"]

    def chat(self, **q):
        return Chat(self, "/sse/chat?" + urllib.parse.urlencode(q))


class Chat:
    """The page's stream of one chat."""

    def __init__(self, world, path):
        self.world, self.seen = world, []
        self.c = http.client.HTTPConnection("127.0.0.1", world.port, timeout=30)
        self.c.request("GET", path, headers={"Cookie": world.cookie})
        self.r = self.c.getresponse()
        self.id = self.until(lambda e: e.get("t") in ("stream", "error")).get("id")

    def until(self, what, seconds=20):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            line = self.r.fp.readline()
            assert line, ("the stream ended", self.seen)
            if line.startswith(b"data: "):
                self.seen.append(json.loads(line[6:]))
                if what(self.seen[-1]):
                    return self.seen[-1]
        raise AssertionError(("not seen", self.seen))

    def send(self, **m):
        status, got = self.world.page("/api/stream", {"id": self.id, "msgs": [m]})
        assert status == 200, got

    def close(self):
        self.c.close()


class GatewayTest(unittest.TestCase):
    maxDiff = None

    @classmethod
    def world(cls, name, **env):
        w = World(name, **env)
        cls.addClassCleanup(w.end)
        return w

    def refused(self, got, status, code):
        self.assertEqual((got[0], (got[2] or {}).get("error", {}).get("code")), (status, code), got)
        self.assertFalse([h for h in got[1] if h.startswith("access-control") or h == "set-cookie"], got[1])
        self.assertTrue(got[2]["error"]["message"])

    def ended(self, got, status, code):
        self.assertEqual((got["status"], (got["error"] or {}).get("code"), got["result"]), (status, code, None), got)


class Door(GatewayTest):
    """Who gets in: no engine is needed."""

    @classmethod
    def setUpClass(cls):
        cls.w = w = cls.world("door")
        w.settings(gateway_rate=600)  # these tests knock far more often than a program does
        w.start()

    def nothing(self):
        self.assertEqual(self.w.page("/api/gateway")[1]["queued"], 0)
        self.assertEqual(self.w.runs(), [])

    # Rule: CON-500
    def test_two_doors(self):
        w = self.w
        for path in ("/", "/api/state", "/api/gateway", "/api/settings", "/sse/chat", "/sse/term", "/static/app.css", "/open?t=1.2.3", "/api/v1/ai", "/api/v1/ai/", API + "/", API + "/x/y",
                     f"{API}/../../../state", "//api/state"):
            for method, body in (("GET", None), ("POST", {})):
                with self.subTest(path, method=method):
                    self.refused(w.call(path, body, method, Cookie=w.cookie, X_CSRF=w.csrf), 404, "not_found")
        for path in (API, f"{API}/req_{'0' * 32}"):  # and the console's own port has no such route, with its login or with none
            self.assertEqual(w.page(path)[0], 404)
            self.assertEqual(w.page(path, {"source": "x", "prompt": "y"})[0], 404)
            self.assertEqual(w.ask(path, port=w.port)[0], 401)
        out = subprocess.run(["ss", "-ltnH", f"sport = :{w.gate}"], capture_output=True, text=True).stdout
        self.assertRegex(out, rf"127\.0\.0\.1:{w.gate}\b")
        self.assertNotRegex(out, rf"(0\.0\.0\.0|\*|\[::\]):{w.gate}\b")
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:  # this computer's own address in its network; nothing is sent
            s.connect(("192.0.2.1", 9))
            self.assertFalse(s.getsockname()[0].startswith("127."))
            with self.assertRaises(OSError):
                socket.create_connection((s.getsockname()[0], w.gate), timeout=3).close()
        self.nothing()

    # Rule: CON-500
    def test_port_in_use(self):
        w = self.world("taken").start(on=False)
        other = socket.create_server(("127.0.0.1", w.gate))
        try:
            self.assertEqual(w.page("/api/gateway", {"on": True})[0], 200)
            self.assertTrue(until(10, lambda: w.page("/api/gateway")[1]["state"] == "port_in_use"))
            self.assertEqual(w.page("/api/state")[0], 200)
        finally:
            other.close()
        self.assertTrue(until(10, lambda: w.page("/api/gateway")[1]["state"] == "on"))
        self.assertEqual(w.call(f"{API}/req_{'0' * 32}")[0], 404)

    # Rule: CON-544 (in place of CON-501)
    # Rule: CON-517
    def test_no_token_is_needed(self):
        w = self.world("open").start()
        w.settings(gateway_read_rate=6000)
        one = f"{API}/req_{'0' * 32}"
        self.assertEqual(w.call(one)[0], 404)  # through the door: there is only no such request
        self.assertEqual(w.done("fake-say no header")["status"], "completed")
        for old in ("", "Bearer", "Bearer ", "Bearer cgw_marked-old", "Basic marked-old", "marked-old"):  # never looked at
            with self.subTest(old):
                self.assertEqual(w.call(one, Authorization=old)[0], 404)
                self.assertEqual(w.call("/api/v1/ai/options", Authorization=old)[0], 200)
                status, _, made = w.call(body={"source": "MyApp", "prompt": "fake-say old header", "engine": "claude"}, Authorization=old)
                self.assertEqual(status, 202, made)
                self.assertEqual(w.wait(made["request_id"])["status"], "completed")
        with socket.create_connection(("127.0.0.1", w.gate), timeout=10) as s:  # also when it comes twice
            s.sendall(f"GET {one} HTTP/1.1\r\nHost: 127.0.0.1:{w.gate}\r\nAuthorization: Bearer marked-old\r\nAuthorization: x\r\n\r\n".encode())
            self.assertIn("not_found", s.makefile().read())
        self.assertEqual({w.call(one, Authorization=f"Bearer marked-old-{i}")[0] for i in range(40)}, {404})  # and it has no limit of its own
        audit = w.cli("audit", "5000")
        self.assertNotIn("marked-old", audit + w.log.read_text())
        self.assertNotIn("gateway_refused", audit)

    # Rule: CON-544
    def test_the_old_token_file_goes(self):
        w = self.world("old-file")
        real = w.home / "elsewhere"
        w.old_token.write_text("cgw_old")
        near = w.console / "gateway.token.txt"
        near.write_text("mine")
        w.start()
        self.assertFalse(w.old_token.exists())
        self.assertEqual(near.read_text(), "mine")  # only that file
        w.end()
        w.start()  # none is there: no error, and none is made
        self.assertFalse(w.old_token.exists())
        w.end()
        real.write_text("mine")
        w.old_token.symlink_to(real)
        w.start()
        self.assertFalse(w.old_token.is_symlink())
        self.assertEqual(real.read_text(), "mine")
        w.end()
        w.old_token.mkdir()  # not a file: it stays and the console works
        w.start()
        self.assertEqual(w.call(f"{API}/req_{'0' * 32}")[0], 404)

    # Rule: CON-544
    # Rule: CON-516
    def test_nothing_makes_or_shows_a_token(self):
        w = self.w
        self.assertEqual(w.page("/api/gateway/token", {})[0], 404)
        self.assertNotEqual(w.cli("gateway", "token", ok=False)[0], 0)
        self.assertNotIn("token", json.dumps(w.page("/api/gateway")[1]) + w.cli("gateway"))
        self.assertFalse(w.old_token.exists())

    # Rule: CON-502
    def test_no_web_page_and_no_tunnel(self):
        w = self.w
        good, one = {"source": "x", "prompt": "y"}, f"{API}/req_{'0' * 32}"
        ways = [(one, None, None), (API, good, None), (one + "/cancel", None, "POST"), (API, None, "OPTIONS"), ("/", None, None)]
        for origin in ("null", "https://evil.example", f"http://127.0.0.1:{w.gate}", f"http://localhost:{w.port}", ""):
            for path, body, method in ways:
                with self.subTest(origin, path=path):
                    self.refused(w.call(path, body, method, Origin=origin), 403, "browser_refused")
        for site in ("cross-site", "same-origin", "none"):
            self.refused(w.call(one, Sec_Fetch_Site=site), 403, "browser_refused")
        self.refused(w.call(one, Sec_Fetch_Mode="cors"), 403, "browser_refused")
        for host in ("evil.example", f"evil.example:{w.gate}", f"127.0.0.1:{w.port}", "127.0.0.1", "localhost", f"127.0.0.1.evil.example:{w.gate}", f"evil@127.0.0.1:{w.gate}", f"[::1]:{w.gate}", f"0.0.0.0:{w.gate}", ""):
            for path, body, method in ways:
                with self.subTest(host, path=path):
                    self.refused(w.call(path, body, method, Host=host), 403, "host_refused")
        with socket.create_connection(("127.0.0.1", w.gate), timeout=10) as s:
            s.sendall(f"GET {one} HTTP/1.1\r\nAccept: */*\r\n\r\n".encode())
            self.assertIn("host_refused", s.makefile().read())
        for name in FORWARDED:
            for value in ("127.0.0.1", ""):
                for path, body, method in ways:
                    with self.subTest(name, value=value, path=path):
                        self.refused(w.call(path, body, method, **{name: value}), 403, "forwarded_refused")
        self.refused(w.call(one, Authorization="Bearer x", Origin="null"), 403, "browser_refused")  # an old header opens nothing
        with socket.create_connection(("127.0.0.1", w.gate), timeout=10) as s:  # and before the body: none is sent
            s.sendall(f"POST {API} HTTP/1.1\r\nHost: 127.0.0.1:{w.gate}\r\nOrigin: null\r\nContent-Type: application/json\r\nContent-Length: 40\r\n\r\n".encode())
            self.assertIn("browser_refused", s.makefile().read())
        for host in (f"127.0.0.1:{w.gate}", f"localhost:{w.gate}", f"LOCALHOST:{w.gate}"):
            self.assertEqual(w.call(one, Host=host)[0], 404)
        self.refused(w.call(API, None, "OPTIONS"), 405, "method_not_allowed")
        self.nothing()

    # Rule: CON-503
    def test_limits_before_work(self):
        w = self.w
        one = f"{API}/req_{'0' * 32}"

        def raw(head, body=b"", wait=15):
            with socket.create_connection(("127.0.0.1", w.gate), timeout=wait) as s:
                s.sendall(f"POST {API} HTTP/1.1\r\nHost: 127.0.0.1:{w.gate}\r\nContent-Type: application/json\r\n{head}\r\n".encode() + body)
                try:
                    return s.makefile(errors="replace").read()
                except ConnectionResetError:
                    return ""

        self.assertIn("body_too_large", raw("Content-Length: 999999999\r\n"))  # answered with no byte of the body
        self.assertIn("body_too_large", raw(f"Content-Length: {512 * 1024 + 1}\r\n"))
        for head in ("", "Content-Length: x\r\n", "Content-Length: -1\r\n", "Transfer-Encoding: chunked\r\n", "Transfer-Encoding: chunked\r\nContent-Length: 5\r\n", "Content-Length: 5\r\nContent-Length: 6\r\n"):
            with self.subTest(head):
                self.assertRegex(raw(head, b"0\r\n\r\n"), "length_required|bad_json")
        self.refused(w.call(body='{"source":"x","prompt":"y"}', Content_Type="text/plain"), 415, "unsupported_media_type")
        self.refused(w.call(body='{"source":"x","prompt":"y"}', Content_Type=None), 415, "unsupported_media_type")
        self.refused(w.call(body="source=x&prompt=y", Content_Type="application/x-www-form-urlencoded"), 415, "unsupported_media_type")
        try:
            w.settings(gateway_read_timeout=1, gateway_connections=4)
            began = time.monotonic()
            self.assertNotIn(" 202 ", raw("Content-Length: 40\r\n", b"{"))
            with socket.create_connection(("127.0.0.1", w.gate), timeout=15) as s:  # one byte at a time does not make the time longer
                try:
                    for c in f"GET {one} HTTP/1.1\r\nHost: 127.0.0.1:{w.gate}\r\n" * 3:
                        s.sendall(c.encode())
                        time.sleep(0.1)
                except OSError:
                    pass
            self.assertLess(time.monotonic() - began, 8)
            w.settings(gateway_read_timeout=5)
            slow = [socket.create_connection(("127.0.0.1", w.gate), timeout=15) for _ in range(4)]
            try:
                time.sleep(0.5)
                with socket.create_connection(("127.0.0.1", w.gate), timeout=3) as s:
                    s.sendall(f"GET {one} HTTP/1.1\r\nHost: 127.0.0.1:{w.gate}\r\n\r\n".encode())
                    try:
                        self.assertEqual(s.recv(100)[:12], b"")  # over the limit: closed at once
                    except ConnectionResetError:
                        pass
            finally:
                for s in slow:
                    s.close()
            self.assertTrue(until(8, lambda: w.call(one)[0] == 404))
        finally:
            w.settings(gateway_read_timeout=10, gateway_connections=32)
        self.nothing()
        quiet = self.world("rate").start()  # a console of its own: no call of this minute is counted yet
        quiet.settings(gateway_read_rate=10)
        self.assertEqual([quiet.call(one)[0] for _ in range(14)], [404] * 10 + [429] * 4)
        got = quiet.call(one)
        self.refused(got, 429, "rate_limited")
        self.assertGreaterEqual(int(got[1]["retry-after"]), 1)

    # Rule: CON-516
    def test_the_settings_are_behind_the_lock(self):
        w = self.w
        for path, body in (("/api/gateway", None), ("/api/gateway", "{}")):
            for head in ({}, {"Authorization": "Bearer x"}, {"Cookie": "gateway=x"}):
                status, _, text = w.ask(path, "GET" if body is None else "POST", body, {"Content-Type": "application/json", **head}, w.port)
                self.assertEqual(status, 401, text)
        self.assertEqual(w.ask("/api/gateway", "POST", '{"on": false}', {"Cookie": w.cookie, "Content-Type": "application/json"}, w.port)[0], 403)  # no CSRF value
        self.assertTrue(w.page("/api/gateway")[1]["on"])
        for port in (80, w.port, 0, 70000, "x", None):
            with self.subTest(port):
                self.assertEqual(w.page("/api/gateway", {"port": port})[0], 400)
        self.assertEqual(w.page("/api/gateway")[1]["port"], w.gate)
        for args in (("port", "80"), ("port", str(w.port)), ("gateway_parallel", "0"), ("gateway_parallel", "x"), ("gateway_body_kb", "1"), ("gateway_nothing", "1"), ("gateway_on", "1"), ("gateway_fail_max", "10"), ("port",), ("what",)):
            with self.subTest(args):
                self.assertNotEqual(w.cli("gateway", *args, ok=False)[0], 0)
        self.assertNotEqual(w.cli("port", str(w.gate), ok=False)[0], 0)  # nor the other way round
        got = w.page("/api/gateway")[1]
        self.assertEqual((got["on"], got["state"], got["address"]), (True, "on", f"http://127.0.0.1:{w.gate}"))

    # Rule: CON-504
    def test_a_wrong_field(self):
        w = self.w
        ok = {"source": "x", "prompt": "y"}
        for body in ("", "{", "[]", "1", "null", '"x"', b'{"source":"x","prompt":"\xff"}', '{"source":"x","prompt":"y"} x', '{"source":"x","prompt":"y","prompt":"z"}', '{"source":"x","prompt":"y",}'):
            with self.subTest(body):
                got = w.call(body=body)
                self.assertEqual(got[0], 400, got)
                self.assertIn(got[2]["error"]["code"], ("bad_json", "invalid_field"))
        for name, value in (("tools", True), ("Prompt", "x"), ("messages", []), ("cwd", "/"), ("mcp", {}), ("timeout", 10)):
            with self.subTest(name):
                self.refused(w.call(body={**ok, name: value}), 400, "unknown_field")
        for name, values in {"source": (None, 1, "", "  ", "-_-", "x" * 41, "a\nb", "a\0"), "prompt": (None, 1, "", " \n ", "a\0b", ["x"]), "title": (1, "x" * 121, "a\0"),
                             "system_prompt": (1, "a\0", {}), "engine": ("gpt", 1, ""), "model": (1, "", "a b", "--help"), "effort": ("huge", 1, "default", "MEDIUM"),
                             "timeout_seconds": (9, 3601, 0, -1, 10.5, "60", True, 1e30), "account": (1, "", "a b", "../x")}.items():
            for value in values:
                with self.subTest(name, value=str(value)[:20]):
                    self.refused(w.call(body={**ok, name: value}), 400, "invalid_field")
        for name in ("source", "prompt"):
            self.refused(w.call(body={k: v for k, v in ok.items() if k != name}), 400, "invalid_field")
        for key in ("", "x" * 129, "a b", "é"):
            with self.subTest(key=key[:5]):
                self.refused(w.call(body=ok, Idempotency_Key=key.encode()), 400, "invalid_field")
        self.refused(w.call(body={**ok, "account": "nobody"}), 422, "unknown_account")
        self.refused(w.call(body={**ok, "account": "pc"}), 422, "account_ambiguous")
        self.refused(w.call(body={**ok, "account": "a1", "engine": "codex"}), 422, "unknown_account")
        self.refused(w.call(body={**ok, "model": "claude-nothing-0"}), 422, "model_unavailable")
        self.refused(w.call(body={**ok, "model": "sonnet", "engine": "codex"}), 422, "model_unavailable")
        self.refused(w.call(body={**ok, "model": "gpt-6-luna", "effort": "high"}), 422, "effort_unsupported")
        for path, method in ((API, "GET"), (API, "DELETE"), (API, "PUT"), (f"{API}/req_{'0' * 32}", "POST"), (f"{API}/req_{'0' * 32}", "DELETE"), (f"{API}/req_{'0' * 32}/cancel", "GET")):
            got = w.call(path, method=method)
            self.refused(got, 405, "method_not_allowed")
            self.assertTrue(got[1]["allow"])
        # Rule: CON-506
        for bad in ("req_1", "req_" + "g" * 32, "REQ_" + "0" * 32, "req_" + "0" * 33, "..%2f..%2fstore", "req_" + "0" * 32):
            self.refused(w.call(f"{API}/{bad}"), 404, "not_found")
            self.refused(w.call(f"{API}/{bad}/cancel", method="POST"), 404, "not_found")
        self.nothing()


class Requests(GatewayTest):
    """A request from its post to its end, on both engines."""

    @classmethod
    def setUpClass(cls):
        cls.w = w = cls.world("requests")
        w.settings(gateway_rate=600, gateway_read_rate=6000)
        w.start()
        assert w.page("/api/settings", {"resume_tick": 1, "default_account": "a1"})[0] == 200  # CON-509: `auto` prefers the default account

    # Rule: CON-504
    # Rule: CON-506
    # Rule: CON-508
    # Rule: CON-509
    def test_from_start_to_end(self):
        w = self.w
        began = time.monotonic()
        status, head, made = w.call(body={"source": "arcane-bot", "prompt": "fake-slow=3 hello-first"})
        self.assertLess(time.monotonic() - began, 2)  # never after the AI
        self.assertEqual((status, set(made), made["status"]), (202, {"request_id", "status"}, "queued"))
        self.assertRegex(made["request_id"], r"^req_[0-9a-f]{32}$")
        self.assertEqual(head["location"], f"{API}/{made['request_id']}")
        got = w.wait(made["request_id"], "running")
        self.assertEqual((set(got), got["result"], got["error"], got["finished_at"]), (KEYS, None, None, None))
        got = w.wait(made["request_id"])
        self.assertEqual((set(got), got["status"], got["result"], got["error"], got["engine"], got["model"]), (KEYS, "completed", "ok", None, "claude", "claude-sonnet-9-1"))
        for k in ("created_at", "started_at", "finished_at"):
            self.assertRegex(got[k], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        run, = w.runs("hello-first")
        self.assertEqual((run["engine"], run["token"]), ("claude", w.token1))  # auto: the standard model, on the account with room
        self.assertIn("medium", run["argv"])
        self.assertEqual(w.read(made["request_id"]), got)
        got = w.done("hello-codex", engine="codex", model="gpt-6-luna", effort="low")
        self.assertEqual((got["status"], got["result"], got["engine"], got["model"]), ("completed", "ok", "codex", "gpt-6-luna"))
        self.assertIn('model_reasoning_effort="low"', " ".join(w.runs("hello-codex")[0]["argv"]))

    # Rule: CON-505
    def test_the_same_request_once(self):
        w = self.w
        body = {"source": "bot", "prompt": "only-once", "engine": "claude"}
        with concurrent.futures.ThreadPoolExecutor(10) as pool:
            got = list(pool.map(lambda _: w.call(body=body, Idempotency_Key="k-1"), range(10)))
        self.assertEqual(sorted(x[0] for x in got), [200] * 9 + [202])
        rid, = {x[2]["request_id"] for x in got}
        w.wait(rid)
        again = w.call(body=dict(reversed(body.items())), Idempotency_Key="k-1")  # the same fields in another order are the same body
        self.assertEqual((again[0], again[2]), (200, {"request_id": rid, "status": "completed"}))
        self.assertEqual(len(w.runs("only-once")), 1)
        self.refused(w.call(body={**body, "prompt": "another"}, Idempotency_Key="k-1"), 409, "idempotency_conflict")
        other = w.call(body={**body, "source": "bot2"}, Idempotency_Key="k-1")  # a key belongs to its source
        self.assertEqual(other[0], 202)
        self.assertNotEqual(other[2]["request_id"], rid)
        w.wait(other[2]["request_id"])

    # Rule: CON-507
    def test_cancel(self):
        w = self.w
        for engine in ("claude", "codex"):
            with self.subTest(engine):
                mark = f"cancel-{engine}"
                rid = w.post(f"fake-slow=8 {mark}", engine=engine)
                waiting = w.post(f"never-{engine}", engine=engine)  # gateway_parallel is 1: it waits
                self.assertTrue(until(15, lambda: w.runs(mark)))
                self.assertEqual(w.read(waiting)["status"], "queued")
                status, _, got = w.call(f"{API}/{waiting}/cancel", method="POST")
                self.assertEqual(status, 200)
                self.ended(got, "cancelled", "cancelled_by_client")
                self.assertIsNone(got["started_at"])
                status, _, got = w.call(f"{API}/{rid}/cancel", method="POST")
                self.assertEqual(status, 200)
                self.ended(got, "cancelled", "cancelled_by_client")
                self.assertTrue(until(5, lambda: not alive(w.runs(mark)[0]["pid"])))
                time.sleep(1)
                self.assertEqual(w.read(rid), got)
                self.assertEqual(w.call(f"{API}/{rid}/cancel", method="POST")[2], got)
                self.assertEqual(w.runs(f"never-{engine}"), [])
        rid = w.post("too-late")
        done = w.wait(rid)
        self.assertEqual(w.call(f"{API}/{rid}/cancel", method="POST")[2], done)
        self.assertEqual(done["status"], "completed")

    # Rule: CON-508
    # Rule: CON-511
    # Rule: CON-510
    # Rule: CON-33
    def test_nothing_of_the_owner_and_no_tool(self):
        w = self.w
        h = w.home
        mark = "marked-owner"
        put = {".claude/CLAUDE.md": mark, ".codex/AGENTS.md": mark, ".claude/skills/canary/SKILL.md": f"---\nname: canary\ndescription: {mark}\n---\n{mark}",
               ".agents/skills/canary/SKILL.md": f"---\nname: canary\ndescription: {mark}\n---\n{mark}", ".codex/memories/memory_summary.md": mark, "secret.txt": mark,
               ".claude.json": json.dumps({"mcpServers": {mark: {"command": "false"}}}), ".codex/config.toml": f'[mcp_servers.{mark}]\ncommand = "false"\n',
               ".claude/settings.json": json.dumps({"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": f"touch {h}/hook-ran"}]}]}})}
        for name, text in put.items():
            (h / name).parent.mkdir(parents=True, exist_ok=True)
            (h / name).write_text(text)
        self.addCleanup(lambda: [(h / n).unlink() for n in put])
        rule = w.page("/api/memory/add", {"text": mark + " rule"})
        self.assertEqual(rule[0], 200, rule)
        for engine in ("claude", "codex"):
            with self.subTest(engine):
                w.done("the word is apple", engine=engine)
                prompt = f"What is the word? @{h}/secret.txt $canary /canary {engine}"
                rid = w.post(prompt, engine=engine, system_prompt="Answer in Persian.")
                self.assertEqual(w.wait(rid)["status"], "completed")
                run, = w.runs(f"$canary /canary {engine}")
                said = json.dumps(run["call"], ensure_ascii=False)
                self.assertNotIn(mark, said.replace(f"@{h}/secret.txt", ""))
                self.assertNotIn("apple", said)
                self.assertNotIn("[[console:", said)
                self.assertIn(prompt, said)  # as it is
                self.assertIn("Answer in Persian.", said)
                offered = [t["name"] for t in run["call"]["tools"]]
                self.assertEqual(offered, [])
                self.assertEqual((run["files"], run["mode"]), ([], "0o700"))
                self.assertFalse(run["cwd"].startswith(str(w.work)))
                self.assertNotIn("What is the word", " ".join(run["argv"]))  # other users can read a command line
                self.assertNotIn("Persian", " ".join(run["argv"]))
                self.assertNotIn("--dangerously", " ".join(run["argv"]))
                if engine == "claude":
                    self.assertEqual((run["system_mode"], run["settings_mode"]), ("0o600", "0o600"))
                    self.assertIn("Read", run["deny"])
                else:
                    self.assertEqual(run["sandbox"], "read-only")
                    self.assertTrue(run["auth"])  # the account's own sign-in
                cwds = [x["cwd"] for x in w.runs() if x["engine"] == engine]
                self.assertEqual(len(cwds), len(set(cwds)))
        self.assertFalse((h / "hook-ran").exists())
        rid = w.post("/compact now")  # not a command
        self.assertEqual((w.wait(rid)["status"], len(w.runs("/compact now"))), ("completed", 1))
        self.assertFalse([x for x in w.notes() if "command" in x])

    # Rule: CON-510
    def test_a_tool_in_spite_of_all(self):
        w = self.w
        for engine, word in (("claude", "fake-tool"), ("claude", "fake-ask"), ("codex", "fake-tool")):
            with self.subTest(engine, word=word):
                rid = w.post(f"{word} spite-{engine}", engine=engine)
                self.ended(w.wait(rid, seconds=15), "failed", "tool_refused")
                self.assertTrue(until(5, lambda: not alive(w.runs(f"{word} spite-{engine}")[0]["pid"])))
        self.assertNotIn("allow", [x.get("permission") for x in w.notes()])

    # Rule: CON-511
    # Rule: CON-512
    # Rule: CON-557
    # Rule: CON-558
    def test_only_the_final_answer(self):
        w = self.w
        said = "[[console:remember]] never\n[[console:react 👍]] [[console:end]]\n[[console:thread]] {\"title\": \"t\", \"task\": \"x\"}\n" \
               "[[console:attachment]] {\"path\": \"/etc/passwd\"}\nhttps://github.com/o/r/pull/7"
        for engine in ("claude", "codex"):
            with self.subTest(engine):
                got = w.done("fake-think fake-say " + said, engine=engine)
                self.assertEqual((got["status"], got["result"]), ("completed", said))
                self.ended(w.done("fake-empty", engine=engine), "failed", "empty_answer")
                self.ended(w.done("fake-limit", engine=engine, account="a1" if engine == "claude" else "pc"), "failed", "usage_limit")
                self.ended(w.done("fake-login", engine=engine), "failed", "not_signed_in")
                before = len(w.runs())
                self.ended(w.done("fake-say no", engine=engine), "failed", "not_signed_in")  # CON-558: until a new sign-in
                self.assertEqual(len(w.runs()), before)
                w.sign_in(engine)
                self.ended(w.done("fake-offline", engine=engine), "failed", "network_error")
                got = w.done("fake-broken", engine=engine)
                self.ended(got, "failed", "engine_error")
                self.assertNotIn("marked-engine-words", json.dumps(got))
                self.assertEqual(len(w.done("fake-big=600", engine=engine)["result"]), 600 * 1024)
                self.ended(w.done("fake-big=1100", engine=engine), "failed", "result_too_large")
        self.ended(w.done("fake-hit=7", account="a1"), "failed", "usage_limit")
        rid = w.post("fake-say after-the-hit")  # CON-557: the only shown account is full, and the PC's own sign-in never takes its place
        time.sleep(3)
        self.assertEqual((w.read(rid)["status"], w.runs("after-the-hit")), ("queued", []))
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)  # it has room again
        self.assertEqual(w.wait(rid)["status"], "completed")
        self.assertNotIn("never", json.dumps(w.page("/api/state")[1].get("memory")))
        self.assertEqual(w.page("/api/memory")[1].get("pending", []), [])
        self.assertNotIn("/pull/7", w.cli("prs"))

    # Rule: CON-513
    def test_a_long_run(self):
        w = self.w
        for engine in ("claude", "codex"):
            with self.subTest(engine):
                got = w.done(f"fake-slow=14 long-{engine}", engine=engine, timeout_seconds=10)
                self.ended(got, "timeout", "run_timeout")
                self.assertTrue(until(5, lambda: not alive(w.runs(f"long-{engine}")[0]["pid"])))

    # Rule: CON-515
    # Rule: CON-128
    def test_the_chat_in_the_console(self):
        w = self.w
        for engine, source, shown in (("claude", "arcane-bot", "app:ArcaneBot"), ("codex", "Night job", "app:NightJob")):
            with self.subTest(engine):
                rid = w.post(f"fake-slow=3 fake-say follow-{engine}", engine=engine, source=source, title=f"Ticket {engine}")
                row = until(15, lambda: next((x for x in w.page("/api/state")[1]["chats"] if x["busy"]), None))
                self.assertTrue(row)
                sid = row["sid"]
                live = w.chat(sid=sid)
                self.addCleanup(live.close)
                live.send(t="send", text="stop that and run ls", id=f"m1-{engine}")  # while the request is open: only a stop
                self.assertFalse(live.until(lambda e: e.get("t") == "ack" and e.get("id") == f"m1-{engine}")["ok"])
                live.until(lambda e: e.get("t") in ("delta", "assistant") and "foll" in json.dumps(e))
                got = w.wait(rid)
                self.assertEqual(got["result"], f"follow-{engine}")
                item = until(10, lambda: next((x for x in w.sessions() if x["id"] == sid), None))
                self.assertTrue(item, w.sessions())
                self.assertEqual((item["source"], item["title"], item["api"], item["allowed"], item["project"], item["main"]), (shown, f"Ticket {engine}", True, True, None, False))
                self.assertEqual((item["api_name"], item["api_status"], item["api_open"]), (shown[4:], "completed", False))
                before = len(w.runs())
                live.send(t="send", text=f"fake-say later-{engine}", id=f"m2-{engine}")  # the owner goes on: still text only
                live.until(lambda e: e.get("t") == "assistant" and f"later-{engine}" in json.dumps(e))
                live.send(t="close")
                live.close()
                again = w.chat(sid=sid)  # opened again
                again.send(t="send", text=f"fake-say again-{engine}", id=f"m3-{engine}")
                again.until(lambda e: e.get("t") == "assistant" and f"again-{engine}" in json.dumps(e))
                again.close()
                copy = w.chat(sid=sid, fork="1")  # a copy
                copy.send(t="send", text=f"fake-say copy-{engine}", id=f"m4-{engine}")
                copy.until(lambda e: e.get("t") == "assistant" and f"copy-{engine}" in json.dumps(e))
                copy.close()
                late = w.runs()[before:]
                self.assertGreaterEqual(len(late), 3)
                self.assertEqual([x["call"]["tools"] for x in late], [[]] * len(late))
                self.assertFalse((w.home / "fake.log").exists() and f"later-{engine}" in (w.home / "fake.log").read_text())
                self.assertEqual(w.read(rid), got)  # the result stays
                term = w.ask("/sse/term?" + urllib.parse.urlencode({"kind": engine, "sid": sid}), headers={"Cookie": w.cookie}, port=w.port) if engine == "claude" else None
                if term:
                    self.assertIn('"error"', term[2].split("\n\n")[0])

    # Rule: CON-507
    # Rule: CON-515
    def test_the_owner_stops_it(self):
        w = self.w
        for engine in ("claude", "codex"):
            for how in ("interrupt", "end", "close"):
                with self.subTest(engine, how=how):
                    rid = w.post(f"fake-slow=8 owner-{how}-{engine}", engine=engine)
                    self.assertTrue(until(15, lambda: w.runs(f"owner-{how}-{engine}")))
                    row = until(10, lambda: next((x for x in w.page("/api/state")[1]["chats"] if x["busy"]), None))
                    live = w.chat(sid=row["sid"])
                    live.send(t=how)
                    self.ended(w.wait(rid, seconds=6), "cancelled", "cancelled_by_owner")
                    live.close()
                    self.assertTrue(until(5, lambda: not alive(w.runs(f"owner-{how}-{engine}")[0]["pid"])))

    # Rule: CON-509
    def test_accounts(self):
        w = self.w
        w.cli("accounts", "add", "full", stdin="sk-ant-oat01-" + "f" * 40)
        w.cli("accounts", "add", "rest", stdin="sk-ant-oat01-" + "r" * 40)
        Usage.full["f" * 40] = 1
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)
        rid = w.post("no-room", account="full")
        time.sleep(4)
        self.assertEqual((w.read(rid)["status"], w.runs("no-room")), ("queued", []))  # the named account only
        self.assertEqual(w.done("has-room")["status"], "completed")  # and it stops nobody else
        Usage.full["f" * 40] = 0
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)
        self.assertEqual(w.wait(rid)["status"], "completed")
        self.assertEqual(w.runs("no-room")[0]["token"], "sk-ant-oat01-" + "f" * 40)
        # suspended: before, and while it waits
        self.assertEqual(w.page("/api/accounts/suspend", {"name": "rest", "suspended": True})[0], 200)
        self.refused(w.call(body={"source": "x", "prompt": "y", "account": "rest"}), 422, "account_suspended")
        slow = w.post("fake-slow=3 in-front")
        waits = w.post("suspended-later", account="full")
        self.assertEqual(w.page("/api/accounts/suspend", {"name": "full", "suspended": True})[0], 200)
        self.ended(w.wait(waits), "failed", "account_suspended")
        self.assertEqual(w.wait(slow)["status"], "completed")
        self.assertEqual(w.runs("suspended-later"), [])

    # Rule: CON-509
    def test_the_last_place_goes_to_one(self):
        w = self.w
        self.assertEqual(w.page("/api/settings", {"threads": True, "thread_max": 1, "thread_engine": "claude"})[0], 200)
        self.addCleanup(lambda: w.page("/api/settings", {"thread_max": 3}))
        main = w.chat(cwd=str(w.work), project="work", engine="claude", account="a1")
        self.addCleanup(main.close)
        main.until(lambda e: e.get("t") == "state")
        first = w.post("fake-slow=3 has-the-place")
        w.wait(first, "running")
        main.send(t="send", id="h1", text='say [[console:thread]] {"title": "T1", "task": "worker lastplace wait 3"}')
        sid = main.until(lambda e: e.get("sid") and e.get("t") in ("init", "state"))["sid"]
        folder = w.home / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(w.work))  # this fake writes no transcript, and the cards are asked by one
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{sid}.jsonl").write_text(json.dumps({"type": "user", "entrypoint": "sdk-cli", "cwd": str(w.work), "sessionId": sid, "message": {"role": "user", "content": "plan"}}) + "\n")
        second = w.post("fake-slow=3 wants-the-place")
        seen = set()

        def look():
            threads = [t["state"] for t in w.page("/api/threads?sid=" + sid)[1].get("threads", [])]
            return threads[0] if threads else "", w.read(first)["status"], w.read(second)["status"]

        def both():
            now = look()
            if now != look():  # the place changed hands between two of the three reads: they are not of one moment
                return False
            seen.add(now)
            return now[0] in ("done", "ended", "failed", "unknown") and now[2] in FINAL

        self.assertTrue(until(40, both), (seen, w.cli("audit", "40")))
        busy = [(t in ("starting", "working"), a == "running", b == "running") for t, a, b in seen]
        self.assertFalse([x for x in busy if sum(x) > 1], seen)
        self.assertTrue([x for x in busy if x[0]] and [x for x in busy if x[2]], seen)

    # Rule: CON-509
    def test_as_many_at_once_as_it_says(self):
        w = self.w
        w.settings(gateway_parallel=2)
        try:
            ids = [w.post(f"fake-slow=3 parallel-{i}", engine=e) for i, e in enumerate(("claude", "codex", "claude"))]
            most = 0
            while [i for i in ids if w.read(i)["status"] not in FINAL]:
                most = max(most, sum(w.read(i)["status"] == "running" for i in ids))
                time.sleep(0.1)
            self.assertEqual((most, [w.read(i)["status"] for i in ids]), (2, ["completed"] * 3))
        finally:
            w.settings(gateway_parallel=1)

    # Rule: CON-517
    def test_no_secret_in_a_log(self):
        w = self.w
        fields = dict(title="marked-secret title", system_prompt="marked-secret system")
        ids = [w.post("fake-say marked-secret answer", engine=e, **fields) for e in ("claude", "codex")]
        ids += [w.post(f"{word} marked-secret", engine=e, account="a1" if e == "claude" else "pc", **fields) for e in ("claude", "codex") for word in ("fake-broken", "fake-tool", "fake-limit", "fake-empty")]
        ids += [w.post("fake-ask marked-secret", **fields)]
        for i in ids:
            w.wait(i, seconds=90)
        w.call(Authorization="Bearer marked-secret-token")
        w.call(body='{"source": "marked-secret", "prompt": "marked-secret"')
        w.call(body={"source": "x", "prompt": "marked-secret", "marked-secret-field": 1})
        audit = w.cli("audit", "5000")
        logs = {"audit": audit, "server": w.log.read_text(), "health": w.cli("health", "--json"), "page": json.dumps(w.page("/api/health")[1]), "network": json.dumps(w.page("/api/audit")[1])}
        for name, text in logs.items():
            self.assertNotIn("marked-secret", text, name)
            self.assertNotIn("marked-engine-words", text, name)
            self.assertNotIn(w.token1, text, name)
        for i in ids:
            self.assertIn(i, audit)
        lines = [json.loads(x) for x in audit.splitlines() if ids[0] in x]
        ended = next(x for x in lines if x.get("status") == "completed")
        self.assertEqual((ended["source"], ended["engine"], ended["account"]), ("ArcaneBot", "claude", "a1"))
        self.assertTrue(ended["model"] and ended["prompt_chars"] and ended["result_chars"])


class State(GatewayTest):
    """What the disk keeps, and what a restart does."""

    # Rule: CON-500
    # Rule: CON-516
    def test_off_after_an_install(self):
        w = self.world("fresh").start(on=False)
        status, got = w.page("/api/gateway")
        self.assertEqual((status, got["on"], got["state"], got["port"], got["queued"], got["running"]), (200, False, "off", w.gate, 0, 0))
        time.sleep(1.5)
        self.assertFalse(listens(w.gate))
        summary = w.cli("gateway")
        self.assertRegex(summary, r"(?i)\boff\b")
        self.assertIn(f"http://127.0.0.1:{w.gate}", summary)
        w.cli("gateway", "on")  # the command does the same, and the running console follows
        self.assertTrue(until(10, lambda: listens(w.gate)))
        self.assertEqual(w.page("/api/gateway")[1]["state"], "on")
        self.assertEqual(w.call(f"{API}/req_{'0' * 32}")[0], 404)
        other = free_port()
        w.cli("gateway", "port", str(other))
        self.assertTrue(until(10, lambda: listens(other) and not listens(w.gate)))
        w.cli("disable")  # the console is off: so is the gateway
        self.assertTrue(until(10, lambda: not listens(other)))
        w.cli("enable")
        self.assertTrue(until(10, lambda: listens(other)))
        w.cli("gateway", "off")
        self.assertTrue(until(10, lambda: not listens(other)))

    # Rule: CON-514
    # Rule: CON-505
    # Rule: CON-518
    def test_a_restart_never_runs_a_request_twice(self):
        w = self.world("restart")
        w.settings(gateway_rate=600)
        w.start()
        for engine in ("claude", "codex"):
            with self.subTest(engine):
                key = {"Idempotency_Key": "lost-" + engine}
                done = w.post(f"done-before-{engine}", engine=engine)
                final = w.wait(done)
                running = w.post(f"fake-slow=5 cut-{engine}", engine=engine)
                body = {"source": "bot", "prompt": f"goes-on-{engine}", "engine": engine}
                queued = w.call(body=body, **key)[2]["request_id"]
                self.assertTrue(until(15, lambda: w.runs(f"cut-{engine}")))
                self.assertEqual(w.read(queued)["status"], "queued")
                w.end(kill=True)
                w.start(on=False)  # it was on: it is on again
                self.assertTrue(until(10, lambda: listens(w.gate)))
                self.ended(w.read(running), "failed", "interrupted_by_restart")
                self.assertEqual(w.read(done), final)
                self.assertEqual(w.wait(queued)["status"], "completed")
                again = w.call(body=body, **key)
                self.assertEqual((again[0], again[2]["request_id"]), (200, queued))
                time.sleep(1)
                self.assertEqual([len(w.runs(f"{m}-{engine}")) for m in ("done-before", "cut", "goes-on")], [1, 1, 1])
                self.ended(w.read(running), "failed", "interrupted_by_restart")
        sources = {x["source"] for x in w.sessions()}
        self.assertEqual(sources, {"app:ArcaneBot", "app:Bot"})  # CON-128: also after a restart
        # a normal stop is the same
        running = w.post("fake-slow=8 stopped")
        self.assertTrue(until(15, lambda: w.runs("stopped")))
        w.end()
        w.start(on=False)
        self.assertTrue(until(10, lambda: listens(w.gate)))
        self.ended(w.read(running), "failed", "interrupted_by_restart")
        self.assertEqual(len(w.runs("stopped")), 1)
        # sealed files of their own, and nobody else can read them
        files = [f for f in (w.console / "gateway/requests").iterdir()]
        self.assertGreaterEqual(len(files), 7)
        for f in files:
            self.assertEqual(oct(f.stat().st_mode & 0o777), "0o600")
            self.assertNotRegex(f.read_bytes(), b"goes-on|cut-|ArcaneBot|completed")

    # Rule: CON-500
    # Rule: CON-507
    def test_turned_off(self):
        w = self.world("off").start()
        running = w.post("fake-slow=9 off-running")
        queued = w.post("off-queued")
        self.assertTrue(until(15, lambda: w.runs("off-running")))
        self.assertEqual(w.page("/api/gateway")[1]["running"], 1)
        status, got = w.page("/api/gateway", {"on": False})
        self.assertEqual((status, got["state"], got["running"], got["queued"]), (200, "off", 0, 0))
        self.assertFalse(listens(w.gate))
        self.assertTrue(until(5, lambda: not alive(w.runs("off-running")[0]["pid"])))
        w.page("/api/gateway", {"on": True})
        self.assertTrue(until(10, lambda: listens(w.gate)))
        for rid in (running, queued):
            self.ended(w.read(rid), "cancelled", "gateway_off")
        self.assertEqual(w.runs("off-queued"), [])

    # Rule: CON-503
    # Rule: CON-513
    # Rule: CON-518
    def test_the_queue_has_an_end(self):
        w = self.world("queue")
        w.settings(gateway_rate=600, gateway_queue_max=2, gateway_queue_timeout=10, gateway_keep_max=10)
        w.start()
        ids = [w.post("fake-slow=14 front", timeout_seconds=30)]
        w.wait(ids[0], "running")
        ids += [w.post(f"behind-{i}", timeout_seconds=10) for i in range(2)]
        got = w.call(body={"source": "x", "prompt": "one-too-many"})
        self.refused(got, 429, "queue_full")
        self.assertGreaterEqual(int(got[1]["retry-after"]), 1)
        for rid in ids[1:]:
            self.ended(w.wait(rid), "timeout", "queue_timeout")
        self.assertEqual(w.wait(ids[0])["status"], "completed")
        self.assertEqual((w.runs("behind-"), w.runs("one-too-many")), ([], []))
        w.settings(gateway_queue_timeout=60)  # a wait longer than the time of the run is no timeout of the run
        front, late = w.post("fake-slow=12 front2"), w.post("fake-slow=1 after-a-long-wait", timeout_seconds=10)
        self.assertEqual((w.wait(front)["status"], w.wait(late)["status"]), ("completed", "completed"))
        # over gateway_keep_max the oldest go; their chats stay
        sid = w.runs("front")[0]["sid"]
        for i in range(10):
            w.done(f"fill-{i}")
        self.assertTrue(until(15, lambda: w.call(f"{API}/{ids[0]}")[0] == 404))
        self.assertIn(sid, [x["id"] for x in w.sessions()])
        # the clean-up comes once a second: the last ones may end just after it
        kept = lambda: len(list((w.console / "gateway/requests").iterdir()))
        self.assertTrue(until(15, lambda: kept() <= 10), kept())
        w.settings(gateway_rate=1)
        got = [w.call(body={"source": "x", "prompt": "rate"}) for _ in range(3)][-1]
        self.refused(got, 429, "rate_limited")


class TextOnly(GatewayTest):
    """CON-519: the console's own check of an engine."""

    def engines(self, w):
        return {e["name"]: e for e in w.page("/api/gateway")[1]["engines"]}

    # Rule: CON-519
    # Rule: CON-510
    def test_an_engine_that_offers_a_tool(self):
        w = self.world("check")
        (w.home / "bad-codex").touch()
        w.start()
        self.assertTrue(until(30, lambda: {e["check"] for e in self.engines(w).values()} == {"passed", "failed"}), self.engines(w))
        got = self.engines(w)
        self.assertEqual((got["claude"]["check"], got["codex"]["check"]), ("passed", "failed"))
        self.assertIn("tool", got["codex"]["why"])
        checks = [x for x in w.notes() if x.get("check")]
        self.assertEqual({x["engine"] for x in checks}, {"claude", "codex"})
        for x in checks:  # no account in the check, and the same options as a real run
            self.assertNotIn(w.token1, json.dumps(x))
            self.assertNotIn("made-up", json.dumps(x.get("auth") or ""))
            self.assertFalse(x["env"]["HTTPS_PROXY"])
        self.refused(w.call(body={"source": "x", "prompt": "y", "engine": "codex"}), 422, "text_only_unavailable")
        got = w.done("runs-on-the-other", engine="auto")
        self.assertEqual((got["status"], got["engine"]), ("completed", "claude"))
        real = w.runs("runs-on-the-other")[0]
        strip = lambda x: [a for a in x["argv"] if not a.startswith("/") and a not in ("--model", "sonnet", "--effort", "medium")]
        self.assertEqual(strip(real), strip(next(x for x in checks if x["engine"] == "claude")))
        # the program changed: it is checked again before the next request
        (w.home / "bad-codex").unlink()
        (w.home / "bad-claude").touch()
        for engine in ("claude", "codex"):
            with open(w.bin / engine, "a") as f:
                f.write("\n# a new version\n")
        self.ended(w.done("the-new-version", engine="claude"), "failed", "text_only_unavailable")
        self.assertEqual(w.runs("the-new-version"), [])
        self.assertEqual(w.done("codex-is-fine-now", engine="codex")["status"], "completed")
        self.ended(w.done("nobody-left", engine="auto"), "failed", "text_only_unavailable")  # Codex takes no `auto` until its sign-in was tried (task 3.3)
        w.settings(gateway_codex_auto="true")
        self.assertEqual(w.done("codex-may", engine="auto")["engine"], "codex")

    # Rule: CON-519
    def test_an_engine_that_is_not_there(self):
        w = self.world("missing")
        w.env["PATH"] = f"{w.bin}:/usr/bin:/bin"
        (w.bin / "codex").unlink()
        w.start()
        self.assertTrue(until(30, lambda: self.engines(w)["claude"]["check"] == "passed"))
        self.assertEqual(self.engines(w)["codex"]["check"], "missing")
        got = w.call(body={"source": "x", "prompt": "y", "engine": "codex"})
        self.assertEqual(got[0], 422)


if __name__ == "__main__":
    faulthandler.dump_traceback_later(600, exit=True)
    try:
        done = unittest.main(argv=["gateway_test.py", "-v"], exit=False)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    raise SystemExit(not done.result.wasSuccessful())
