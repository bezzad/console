"""The contract between `dalan` and the console, version 1 (docs/CONSOLE-CONTRACT.md), as a black box: run by
console_contract.sh. The names say which of the five checks of CI-03 a test is."""
import base64
import faulthandler
import http.client
import http.server
import json
import os
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

from normal_user import as_user, elevated

faulthandler.dump_traceback_later(480, exit=True)
WINDOWS, MAC = os.name == "nt", sys.platform == "darwin"


def program(file):
    path = Path(file).resolve()
    if WINDOWS and not path.suffix:
        path = path.with_suffix(".exe")
    return [str(path)]


DALAN, CONSOLE = program(sys.argv[1]), program(sys.argv[2])
TMP = Path(tempfile.mkdtemp(prefix="dalan-contract-")).resolve()
FREE_IN = 10       # seconds: the port is free this soon after `dalan` is gone
SECRET = re.compile(rb"[0-9a-f]{64}")   # what a proof looks like
# The messages of the console that the site's guide quotes.
QUOTES = ["Usage limit reached", "Opening the shell needs a fresh login."]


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
        if what():
            return True
        time.sleep(0.05)
    return False


def seconds_to_free(port):
    begin = time.monotonic()
    until(60, lambda: not listens(port))
    return time.monotonic() - begin


def processes():
    """{pid: (parent, command line)} of this computer."""
    if WINDOWS:
        ask = "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)\" }"
        out = subprocess.run(["powershell", "-NoProfile", "-Command", ask], capture_output=True, check=True).stdout
    else:
        out = subprocess.run(["ps", "-axww", "-o", "pid=,ppid=,command="], capture_output=True, check=True).stdout
    rows = [line.split(None, 2) for line in out.decode(errors="replace").splitlines()]
    return {int(r[0]): (int(r[1]), r[2] if len(r) > 2 else "") for r in rows if len(r) > 1 and r[0].isdigit()}


def below(pid):
    """The pids under this one, its children and theirs."""
    rows, found = processes(), [pid]
    for p in found:
        found += [c for c, (parent, _) in rows.items() if parent == p and c not in found]
    return {p: rows[p][1] for p in found[1:]}


def environment(pid):
    """A process's environment; only Linux shows it."""
    file = Path(f"/proc/{pid}/environ")
    return file.read_bytes() if file.exists() else b""


def kill(pid):
    if WINDOWS:
        subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True, check=True)
    else:
        os.kill(pid, signal.SIGKILL)


def env(home, **more):
    """An empty user: nothing of the real one is read or written."""
    home.mkdir(parents=True, exist_ok=True)
    e = {k: v for k, v in os.environ.items() if not k.upper().startswith(("DALAN", "CLAUDE", "CODEX", "XDG_"))
         and k.upper() not in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")}
    return {**e, "HOME": str(home), "DALAN_CONFIG": str(home / "dalan.json"), "TEST_CONSOLE": CONSOLE[0], "DALAN_CONSOLE_HOME": str(home / "console"),
            "DALAN_CONSOLE_CHATS": str(home / "chats"), "DALAN_CONSOLE_FILES": str(home / "files"), "DALAN_CONSOLE_UPLOADS": str(home / "uploads"),
            "CLAUDE_PROJECTS": str(home / "projects"), "NO_PROXY": "127.0.0.1,localhost", "SSL_CERT_FILE": str(TMP / "public.crt"), **more}


# ---- the console's public address ------------------------------------------------------------------------------------
class PasskeyPage(http.server.BaseHTTPRequestHandler):
    """Behind the passkey: a visitor with no login goes to the passkey page."""

    def log_message(self, *a):
        pass

    def do_HEAD(self):
        self.send_response(302)
        self.send_header("Location", "/.dalan/passkey?r=%2F")
        self.send_header("Content-Length", "0")
        self.end_headers()


def trust(crt):
    """.NET reads SSL_CERT_FILE on Linux only: the computer itself has to trust the test's certificate on the others.
    GitHub throws that computer away after the job, so nothing is taken back (macOS would ask on its screen first)."""
    if not (WINDOWS or MAC):
        return
    if os.environ.get("GITHUB_ACTIONS") != "true":
        sys.exit("On macOS and Windows this test changes the trusted certificates: it runs only on GitHub.")
    if WINDOWS:
        command = ["certutil", "-addstore", "-f", "Root", str(crt)]
    else:
        command = ["sudo", "security", "add-trusted-cert", "-d", "-r", "trustRoot", "-k", "/Library/Keychains/System.keychain", str(crt)]
    subprocess.run(command, check=True, capture_output=True, timeout=60)


def setUpModule():
    global PUBLIC, HOST
    crt, key, cnf = TMP / "public.crt", TMP / "public.key", TMP / "public.cnf"
    cnf.write_text("[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=x\n[dn]\nCN=dalan-contract-test\n[x]\nsubjectAltName=DNS:localhost\n"
                   "basicConstraints=critical,CA:true\nkeyUsage=critical,digitalSignature,keyCertSign\nextendedKeyUsage=serverAuth\n")
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "2", "-config", str(cnf), "-keyout", str(key), "-out", str(crt)],
                   check=True, capture_output=True, timeout=60)
    trust(crt)
    page = http.server.ThreadingHTTPServer(("127.0.0.1", 0), PasskeyPage)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(crt, key)
    page.socket = tls.wrap_socket(page.socket, server_side=True)
    threading.Thread(target=page.serve_forever, daemon=True).start()
    HOST = f"localhost:{page.server_port}"
    PUBLIC = f"https://{HOST}"


# ---- the test in dalan's place: the console alone ---------------------------------------------------------------------
class Console:
    """`console start --tunnel`, with `dalan`'s side here."""

    def __init__(self, home, first=None, host=None):
        self.proof = os.urandom(32).hex()
        self.log = open(home.with_suffix(".log"), "w+b")
        self.lines, self.changed = [], threading.Condition()
        with as_user():
            self.run = subprocess.Popen([*CONSOLE, "start", "--tunnel"], env=env(home), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log)
        threading.Thread(target=self.read, daemon=True).start()
        self.say({"v": 1, "proof": self.proof, "host": host or HOST} if first is None else first)

    def read(self):
        for line in self.run.stdout:
            with self.changed:
                self.lines.append(line)
                self.changed.notify_all()
        with self.changed:
            self.lines.append(None)
            self.changed.notify_all()

    def say(self, line):
        try:
            self.run.stdin.write((line if isinstance(line, bytes) else json.dumps(line).encode()) + b"\n")
            self.run.stdin.flush()
        except OSError:
            pass  # it is gone already: the test sees that by itself

    def events(self):
        found = []
        for line in self.lines:
            try:
                e = json.loads(line or b"")
            except ValueError:
                continue
            if isinstance(e, dict) and "event" in e:
                found.append(e)
        return found

    def event(self, name, seconds=60):
        def there():
            return any(e["event"] == name for e in self.events()) or None in self.lines
        with self.changed:
            self.changed.wait_for(there, seconds)
            found = [e for e in self.events() if e["event"] == name]
        if not found:
            raise AssertionError(f"no {name} event; exit code {self.run.poll()}; stdout {self.lines}; stderr {self.output()[-2000:]!r}")
        return found[-1]

    def output(self):
        self.log.flush()
        return b"".join(x for x in self.lines if x) + Path(self.log.name).read_bytes()

    def end(self):
        if self.run.poll() is None:
            self.run.stdin.close()
            try:
                self.run.wait(20)
            except subprocess.TimeoutExpired:
                self.run.kill()


def ask(port, headers, method="GET", path="/", body=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    try:
        c.request(method, path, body=body, headers=headers)
        r = c.getresponse()
        return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read()
    finally:
        c.close()


def visit(host=None, **more):
    """What Dalan's server puts on a request that came through the passkey."""
    h = {"X-Forwarded-Host": host or HOST, "X-Forwarded-Proto": "https", "X-Dalan-User": "u1", "X-Dalan-Auth-Time": str(int(time.time()))}
    h.update({k.replace("_", "-"): v for k, v in more.items()})
    return {k: v for k, v in h.items() if v is not None}


def prepare(home):
    """The console on, on a free port: (port, prepare's answer)."""
    port, folder = free_port(), home / "app"
    folder.mkdir(parents=True)
    subprocess.run([*CONSOLE, "port", str(port)], env=env(home), check=True, capture_output=True, timeout=60)
    r = subprocess.run([*CONSOLE, "prepare", "--url", PUBLIC, "--folder", str(folder), "--json"], env=env(home), capture_output=True, timeout=60)
    try:
        answer = json.loads(r.stdout)
    except ValueError:
        raise AssertionError(f"`console prepare --json` printed no JSON; exit code {r.returncode}: {(r.stdout + r.stderr)[:300]!r}") from None
    return port, answer


class TheConsoleAlone(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = TMP / "alone"
        cls.port, cls.prepared = prepare(cls.home)
        cls.console = Console(cls.home)
        cls.addClassCleanup(cls.console.end)
        cls.ready = cls.console.event("ready")

    def headers(self, **more):
        return visit(**{"X_Tunnel_Proof": self.console.proof, **more})

    def test_1_prepare_gives_the_port_and_the_folder_as_a_project(self):
        self.assertEqual(self.prepared, {"v": 1, "port": self.port, "project": "app"})

    def test_1_ready_names_the_port_and_the_version(self):
        self.assertEqual((self.ready["v"], self.ready["port"]), (1, self.port))
        self.assertRegex(self.ready["version"], r"^\d+\.\d+")

    def test_1_the_owner_gets_the_page(self):
        status, h, body = ask(self.port, self.headers())
        self.assertEqual(status, 200, body[:300])
        status, _, body = ask(self.port, self.headers(Cookie=h["set-cookie"].split(";")[0]), path="/api/state")
        self.assertEqual(status, 200, body[:300])
        self.assertEqual(json.loads(body)["inside_agent"], True)  # Restart ends the console; `dalan` starts it again

    def test_2_a_request_with_something_missing_gets_401(self):
        cookie = ask(self.port, self.headers())[1]["set-cookie"].split(";")[0]
        wrong = {"no proof": {"X_Tunnel_Proof": None}, "a wrong proof": {"X_Tunnel_Proof": "0" * 64}, "an empty proof": {"X_Tunnel_Proof": ""},
                 "no passkey time": {"X_Dalan_Auth_Time": None}, "no time in it": {"X_Dalan_Auth_Time": "yes"},
                 "another host": {"host": "evil.example"}, "no host": {"X_Forwarded_Host": None}}
        for why, change in wrong.items():
            for method, path in (("GET", "/"), ("GET", "/api/state"), ("GET", "/static/app.css"), ("POST", "/api/settings")):
                with self.subTest(why, path=path):
                    # The POST has no body: Windows resets a connection that is closed with an unread one.
                    status, _, body = ask(self.port, self.headers(Cookie=cookie, **change), method, path)
                    self.assertEqual(status, 401, body[:300])

    def test_busy_is_answered(self):
        self.console.say({"v": 1, "ask": "busy"})
        self.assertIs(self.console.event("busy", 20)["busy"], True)  # it just started: used in the last minutes

    def test_4_the_proof_is_nowhere(self):
        ask(self.port, self.headers())
        proof = self.console.proof.encode()
        self.assertNotIn(proof, self.console.output())
        for pid, command in {self.console.run.pid: processes()[self.console.run.pid][1], **below(self.console.run.pid)}.items():
            self.assertNotIn(proof, command.encode())
            self.assertNotIn(proof, environment(pid))
        # Windows lets nobody read a lock the console holds; an empty file holds no proof.
        for file in (f for f in self.home.rglob("*") if f.is_file() and f.stat().st_size):
            self.assertNotIn(proof, file.read_bytes(), str(file))

    def test_5_the_messages_the_guide_quotes_are_in_the_file(self):
        file = Path(CONSOLE[0]).read_bytes()
        for quote in QUOTES:
            self.assertTrue(quote.encode() in file or quote.encode("utf-16-le") in file, quote)


class TheConsoleEnds(unittest.TestCase):
    def test_another_host_than_the_first_lines_gets_401(self):
        home = TMP / "host"
        port, _ = prepare(home)
        console = Console(home, host="other.example")
        self.addCleanup(console.end)
        console.event("ready")
        for host in (HOST, "other.example"):  # public_url and the first line must both agree
            self.assertEqual(ask(port, visit(host, X_Tunnel_Proof=console.proof))[0], 401)

    def test_a_bad_first_line_ends_it_with_2_and_no_port(self):
        home = TMP / "bad"
        port, _ = prepare(home)
        good = {"v": 1, "proof": os.urandom(32).hex(), "host": HOST}
        for why, line in {"not JSON": b"hello", "a later version": {**good, "v": 2}, "no version": {k: v for k, v in good.items() if k != "v"},
                          "a short proof": {**good, "proof": good["proof"][:32]}, "no proof": {"v": 1, "host": HOST}, "no host": {"v": 1, "proof": good["proof"]}}.items():
            with self.subTest(why):
                console = Console(home, first=line)
                self.addCleanup(console.end)
                self.assertEqual(console.run.wait(30), 2, console.output()[-500:])
                self.assertFalse(listens(port))
                self.assertNotIn(good["proof"][:32].encode(), console.output())

    def test_stdin_closed_is_a_clean_stop(self):
        home = TMP / "stop"
        port, _ = prepare(home)
        console = Console(home)
        self.addCleanup(console.end)
        console.event("ready")
        console.run.stdin.close()
        self.assertLess(seconds_to_free(port), FREE_IN)
        console.event("stopped", 10)
        self.assertEqual(console.run.wait(20), 0)


class NeverMoreRightsThanTheUser(unittest.TestCase):
    # Rule: CON-20
    def test_root_and_administrator_start_nothing(self):
        if os.environ.get("GITHUB_ACTIONS") != "true":
            self.skipTest("it needs sudo with no password, or Windows as Administrator")
        self.assertEqual(elevated(), WINDOWS, "GitHub runs Windows as Administrator")
        home = TMP / "raised"
        port, _ = prepare(home)
        e = env(home)
        raised = [] if WINDOWS else ["sudo", "-n", "env", *(f"{k}={v}" for k, v in e.items() if k == "HOME" or k.startswith("DALAN") or k == "CLAUDE_PROJECTS")]
        hello = json.dumps({"v": 1, "proof": os.urandom(32).hex(), "host": HOST}).encode() + b"\n"
        before = sorted(home.rglob("*"))
        for args in (["serve"], ["run"], ["run", "--tunnel"], ["start"], ["start", "--tunnel"]):
            with self.subTest(" ".join(args)):
                try:
                    r = subprocess.run([*raised, *CONSOLE, *args], env=e, input=hello, capture_output=True, timeout=30)
                except subprocess.TimeoutExpired:
                    self.fail(f"`console {' '.join(args)}` ran for 30 s with the rights of an Administrator")
                self.assertEqual(r.returncode, 2, r.stderr[-500:])
                self.assertIn(b"refusing to run as " + (b"Administrator" if WINDOWS else b"root"), r.stderr)
                self.assertNotIn(b"ready", r.stdout)
                self.assertFalse(listens(port))  # and so no shell either
                self.assertEqual(sorted(home.rglob("*")), before)


class TheConsoleIsUninstalled(unittest.TestCase):
    # Rule: CON-06
    def test_a_folder_of_a_variable_keeps_the_owners_files(self):
        home = TMP / "uninstall"
        prepare(home)
        notes = home / "console" / "notes.txt"
        notes.write_text("mine")
        r = subprocess.run([*CONSOLE, "uninstall"], env=env(home), input=b"yes\n" * 9, capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 0, (r.stdout + r.stderr)[-1000:])
        self.assertEqual([f.name for f in (home / "console").iterdir()], ["notes.txt"])
        self.assertTrue((home / "app").is_dir())


# ---- the test in the place of Dalan's server: `dalan run` and its console ---------------------------------------------
class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a `dalan` that was killed hears no answer
            super().handle_error(request, client_address)


class Tunnel(http.server.BaseHTTPRequestHandler):
    """Dalan's half of the tunnel by long polling."""

    def log_message(self, *a):
        pass

    def answer(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        if self.headers.get("Transfer-Encoding") != "chunked":
            return json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        data = b""
        while (size := int(self.rfile.readline().strip(), 16)) > 0:
            data += self.rfile.read(size)
            self.rfile.readline()
        self.rfile.readline()
        return json.loads(data)

    def do_POST(self):
        body, t = self.body(), self.server.dalan
        if self.path == "/api/tunnel/sessions":
            return self.answer(200, {"session": "s1", "sites": [{"name": "mypc", "url": PUBLIC}, {"name": "shop", "url": "https://shop.example"}],
                                     "max_body_mb": 10, "stream_chunk_kb": 64})
        with t.changed:
            t.answers.setdefault(body.get("id"), []).append(body)
            t.changed.notify_all()
        self.answer(200, {})

    def do_GET(self):
        if "/requests" not in self.path:
            return self.answer(404, {"error": "none", "message": "none"})  # no WebSocket here
        t = self.server.dalan
        with t.changed:
            t.changed.wait_for(lambda: t.waiting, 1)
            now, t.waiting = t.waiting, []
        self.answer(200, {"requests": now})

    def do_DELETE(self):
        self.answer(200, {})


class Shop(http.server.BaseHTTPRequestHandler):
    """A user's own site: it keeps the headers it gets."""
    got = []

    def log_message(self, *a):
        pass

    def do_GET(self):
        Shop.got.append(dict(self.headers))
        self.send_response(200)
        self.send_header("Content-Length", "4")
        self.end_headers()
        self.wfile.write(b"shop")


class Dalan:
    """`dalan run` (or `start`, the launcher) with a console site as an older `setup` saved it, and the site `shop`."""

    def __init__(self, name, command="run"):
        self.changed, self.waiting, self.answers, self.last = threading.Condition(), [], {}, 0
        self.home = TMP / name
        self.port, _ = prepare(self.home)
        server = Server(("127.0.0.1", 0), Tunnel)
        server.dalan = self
        shop = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Shop)
        for s in (server, shop):
            threading.Thread(target=s.serve_forever, daemon=True).start()
        (self.home / "dalan.json").write_text(json.dumps({"server": None, "key": "dalan_test", "sites": [
            {"name": "mypc", "port": self.port, "console": True}, {"name": "shop", "port": shop.server_port}]}))
        self.log = self.home.with_suffix(".log")
        with open(self.log, "wb") as log, as_user():
            self.run = subprocess.Popen([*DALAN, command], cwd=self.home, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                        env=env(self.home, DALAN_SERVER=f"http://127.0.0.1:{server.server_port}"))

    def request(self, site, path="/", **headers):
        with self.changed:
            self.last += 1
            i = self.last
            self.waiting.append({"id": i, "site": site, "method": "GET", "path": path, "headers": {k: [v] for k, v in visit(**headers).items()}, "body": None})
            self.changed.notify_all()
            if not self.changed.wait_for(lambda: i in self.answers and not self.answers[i][-1].get("more"), 60):
                raise AssertionError(f"no answer from {site}; exit code {self.run.poll()}; log {self.log.read_bytes()[-2000:]!r}")
            got = self.answers.pop(i)
        return got[0]["status"], {k.lower(): v[0] for k, v in got[0]["headers"].items()}, b"".join(base64.b64decode(m.get("body") or "") for m in got)

    def opens(self, seconds=60):
        """The console's page through the tunnel, as soon as it answers 200."""
        got = []
        if not until(seconds, lambda: got.append(self.request("mypc")) or got[-1][0] == 200):
            raise AssertionError(f"the page did not open: {got[-1][0]} {got[-1][2][:300]!r}; log {self.log.read_bytes()[-2000:]!r}")
        return got[-1]

    def console(self):
        """The pid of the console under this `dalan`."""
        found = [pid for pid, command in below(self.run.pid).items() if "start --tunnel" in command and Path(CONSOLE[0]).stem in command]
        if len(found) != 1:
            raise AssertionError(f"not one console under dalan: {below(self.run.pid)}")
        return found[0]

    def end(self):
        if self.run.poll() is None:
            self.run.terminate()
            try:
                self.run.wait(15)
            except subprocess.TimeoutExpired:
                self.run.kill()


class DalanAndItsConsole(unittest.TestCase):
    def start(self, name, command="run"):
        dalan = Dalan(name, command)
        self.addCleanup(dalan.end)
        return dalan

    def test_1_the_page_opens_through_the_tunnel(self):
        dalan = self.start("page")
        cookie = dalan.opens()[1]["set-cookie"].split(";")[0]
        self.assertEqual(dalan.request("mypc", "/api/state", Cookie=cookie)[0], 200)
        # The visitor's own proof is replaced; Dalan's passkey time and host still decide.
        self.assertEqual(dalan.request("mypc", X_Tunnel_Proof="guess")[0], 200)
        self.assertEqual(dalan.request("mypc", X_Dalan_Auth_Time=None)[0], 401)
        self.assertEqual(dalan.request("mypc", host="evil.example")[0], 401)
        self.assertEqual(ask(dalan.port, visit())[0], 401)
        # Another site never gets the proof.
        Shop.got.clear()
        self.assertEqual(dalan.request("shop")[2], b"shop")
        self.assertNotIn("x-tunnel-proof", [name.lower() for name in Shop.got[-1]])
        # 4: no proof where another program or a log could show it.
        self.assertNotRegex(dalan.log.read_bytes(), SECRET)
        for pid, command in {dalan.run.pid: "", **below(dalan.run.pid)}.items():
            self.assertNotRegex(command.encode(), SECRET)
            self.assertNotRegex(environment(pid), SECRET)

    def test_3_sigkill_of_dalan_leaves_no_console(self):
        dalan = self.start("killed")
        dalan.opens()
        console = dalan.console()
        kill(dalan.run.pid)
        self.assertLess(seconds_to_free(dalan.port), FREE_IN)
        self.assertTrue(until(FREE_IN, lambda: console not in processes()), "the console is still there")

    @unittest.skipIf(WINDOWS, "Windows has no SIGTERM: the launcher ends the whole tree there")
    def test_3_a_stop_of_dalan_ends_the_console(self):
        dalan = self.start("stopped")
        dalan.opens()
        console = dalan.console()
        dalan.run.terminate()
        self.assertEqual(dalan.run.wait(15), 0)
        self.assertFalse(listens(dalan.port))
        self.assertNotIn(console, processes())

    def test_a_console_that_dies_comes_back_and_the_other_site_stays(self):
        dalan = self.start("crashed")
        dalan.opens()
        first = dalan.console()
        kill(first)
        self.assertEqual(dalan.request("shop")[2], b"shop")
        self.assertIn(dalan.request("mypc")[0], (200, 502))
        dalan.opens()
        self.assertNotEqual(dalan.console(), first)

    @unittest.skipIf(WINDOWS, "the version that never opens its tunnel is a shell script here")
    def test_the_launcher_switches_for_the_console_and_goes_back(self):
        """What the console leaves when it installs an update, then a new version that does not open its tunnel."""
        dalan = self.start("launched", "start")
        dalan.opens()
        first = dalan.console()
        # macOS gives the folder of the real user, whatever HOME says; there this test runs only on GitHub.
        versions = Path.home() / "Library/Application Support/dalan/versions" if MAC else next(dalan.home.rglob("versions/current")).parent
        before = (versions / "current").read_text()
        bad = versions / "99.0.0" / Path(DALAN[0]).name
        bad.parent.mkdir()
        bad.write_text(f"#!/bin/sh\necho x >> '{dalan.home}/bad'\nexec sleep 60\n")
        bad.chmod(0o755)
        (versions / "pending").write_text("99.0.0 2\n")
        kill(first)
        self.assertTrue(until(30, lambda: b"Going back to" in dalan.log.read_bytes()), dalan.log.read_bytes()[-2000:])
        self.assertTrue((dalan.home / "bad").exists())
        dalan.opens()
        self.assertEqual((versions / "current").read_text(), before)
        self.assertNotIn(first, processes())
        console = dalan.console()
        dalan.run.terminate()
        self.assertEqual(dalan.run.wait(15), 0)
        self.assertFalse(listens(dalan.port))
        self.assertNotIn(console, processes())


if __name__ == "__main__":
    try:
        done = unittest.main(argv=[sys.argv[0], "-v"], exit=False)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    if done.result.wasSuccessful():
        print("PASS CI-03 dalan and the console keep contract v1")
    sys.exit(not done.result.wasSuccessful())
