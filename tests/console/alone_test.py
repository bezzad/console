"""Black-box tests of the program `console` without Dalan (CON-470 to CON-472): a new user, temp folders, nothing real is
touched. tests/console/run starts it before the big suite."""
import faulthandler
import http.client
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
from pathlib import Path

faulthandler.dump_traceback_later(300, exit=True)
CONSOLE = str(Path(os.environ["CONSOLE_BIN"]).resolve())
TMP = Path(tempfile.mkdtemp(prefix="console-alone-")).resolve()
LINK = re.compile(r"http://127\.0\.0\.1:(\d+)(/open\?t=\S+)")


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


class User:
    """A new user of this computer, with the console on a free port."""

    def __init__(self, name):
        self.home, self.port = TMP / name, free_port()
        (self.home / "app").mkdir(parents=True)
        self.env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("DALAN", "CLAUDE", "CODEX", "XDG_", "CONSOLE_"))}
        self.env.update(HOME=str(self.home), CLAUDE_PROJECTS=str(self.home / "projects"))
        self.versions = self.home / ".local/share/dalan/console-versions"
        self.log = self.home / "log"
        self.run = None
        assert self.cli("port", str(self.port))[0] == 0

    def cli(self, *args, program=(CONSOLE,), stdin=""):
        r = subprocess.run([*program, *args], env=self.env, cwd=self.home / "app", input=stdin, capture_output=True, text=True, timeout=30)
        return r.returncode, r.stdout + r.stderr

    def start(self):
        with open(self.log, "ab") as log:
            self.run = subprocess.Popen([CONSOLE, "start"], env=self.env, cwd=self.home / "app", stdin=subprocess.DEVNULL, stdout=log, stderr=log)
        assert until(30, lambda: listens(self.port)), self.log.read_text()
        return self

    def child(self):
        """The pid of the console under the launcher."""
        out = subprocess.run(["ps", "-o", "pid=", "--ppid", str(self.run.pid)], capture_output=True, text=True).stdout.split()
        return int(out[0]) if out else 0

    def end(self):
        if self.run and self.run.poll() is None:
            self.run.terminate()
            self.run.wait(20)

    def link(self):
        code, out = self.cli("open", "--no-open")
        assert code == 0, out
        port, path = LINK.search(out).groups()
        assert int(port) == self.port
        return path

    def ask(self, path="/", method="GET", body=None, **headers):
        """(status, headers, body); a header's name with _ for -."""
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            c.request(method, path, body=body, headers={k.replace("_", "-"): v for k, v in headers.items()})
            r = c.getresponse()
            return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read()
        finally:
            c.close()

    def login(self):
        """The cookie of a new link."""
        status, headers, body = self.ask(self.link())
        assert status == 303, body
        return headers["set-cookie"].split(";")[0]


# A tunnel or a proxy adds one of these; CON-471 refuses them by name, whatever they say.
FORWARDED = {"X_Forwarded_For": "127.0.0.1", "X_Forwarded_Host": "localhost", "X_Forwarded_Proto": "http", "x_forwarded_anything": "",
             "Forwarded": "for=127.0.0.1", "Via": "1.1 proxy", "X_Dalan_User": "u1", "X_Dalan_Auth_Time": "1"}


class OnThisComputer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.user = User("new")
        cls.old = cls.user.start().link()  # used only after its time
        cls.made = time.monotonic()
        cls.addClassCleanup(cls.user.end)

    # Rule: CON-471
    def test_open_logs_in_once(self):
        link = self.user.link()
        status, headers, _ = self.user.ask(link, Sec_Fetch_Site="none")
        self.assertEqual((status, headers["location"]), (303, "./"))
        cookie = headers["set-cookie"]
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        self.assertNotIn("Secure", cookie)  # plain http on this computer: some browsers would drop it
        cookie = cookie.split(";")[0]
        self.assertEqual(self.user.ask(Cookie=cookie)[0], 200)
        state = json.loads(self.user.ask("/api/state", Cookie=cookie)[2])
        self.assertEqual((state["inside_agent"], state["can_update"]), (True, True))  # CON-472: Restart works; CON-473: so does Check for update
        for again in (link, link):
            status, headers, body = self.user.ask(again)
            self.assertEqual(status, 401)
            self.assertNotIn("set-cookie", headers)
            self.assertIn("used or is too old", json.loads(body)["error"])

    # Rule: CON-471
    def test_without_the_login_nothing_opens(self):
        for path in ("/", "/reauth", "/api/state", "/static/app.css", "/open", "/open?t=", "/open?t=1.2.3"):
            with self.subTest(path):
                status, headers, _ = self.user.ask(path)
                self.assertEqual(status, 401)
                self.assertNotIn("set-cookie", headers)
        self.assertEqual(self.user.ask("/api/settings", "POST")[0], 401)
        link = self.user.link()
        made, nonce, sign = link.removeprefix("/open?t=").split(".")
        for forged in (f"{int(made) + 1}.{nonce}.{sign}", f"{made}.{nonce[:-1]}.{sign}", f"{made}.{nonce}.{'0' * len(sign)}", f"{made}.{nonce}"):
            self.assertEqual(self.user.ask("/open?t=" + forged)[0], 401, forged)
        self.assertEqual(self.user.ask(link, "POST")[0], 401)
        self.assertEqual(self.user.ask(link)[0], 303)

    # Rule: CON-471
    def test_a_forwarded_request_is_refused(self):
        cookie, link = self.user.login(), self.user.link()
        for name, value in FORWARDED.items():
            for path in ("/", "/api/state", "/static/app.css", link):
                with self.subTest(name, path=path):
                    status, headers, body = self.user.ask(path, Cookie=cookie, **{name: value})
                    self.assertEqual(status, 401, body[:200])
                    self.assertNotIn("set-cookie", headers)
        self.assertEqual(self.user.ask(link)[0], 303)  # a refused request does not use it up

    # Rule: CON-471
    def test_only_localhost(self):
        cookie, link = self.user.login(), self.user.link()
        for host in ("evil.example", f"evil.example:{self.user.port}", "127.0.0.1.evil.example", "localhost.evil.example", "evil.example@localhost.x", "0.0.0.0", "[::1]", ""):
            for path in ("/", "/api/state", link):
                with self.subTest(host, path=path):
                    self.assertEqual(self.user.ask(path, Host=host, Cookie=cookie)[0], 401)
        for host in ("localhost", f"LOCALHOST:{self.user.port}", f"127.0.0.1:{self.user.port}"):
            self.assertEqual(self.user.ask(Host=host, Cookie=cookie)[0], 200, host)

    # Rule: CON-471
    def test_another_page_cannot_use_the_login(self):
        cookie = self.user.login()
        for site in ("same-site", "cross-site"):  # a page of another port of this computer, a page of the web
            self.assertEqual(self.user.ask("/api/state", Cookie=cookie, Sec_Fetch_Site=site)[0], 401)
        self.assertEqual(self.user.ask("/api/state", Cookie=cookie, Sec_Fetch_Site="same-origin")[0], 200)
        own, other = f"http://127.0.0.1:{self.user.port}", "http://127.0.0.1:1"
        csrf = json.loads(self.user.ask("/api/state", Cookie=cookie)[2])["csrf"]
        for origin, status, body in ((other, 403, None), ("null", 403, None), (own, 200, b"{}")):
            got = self.user.ask("/api/logout", "POST", body, Cookie=cookie, Origin=origin, X_CSRF=csrf, Content_Type="application/json")
            self.assertEqual(got[0], status, (origin, got[2][:200]))
        self.assertEqual(json.loads(got[2])["next"], "./")  # CON-80: no passkey login to end

    # Rule: CON-471
    def test_z_a_link_ends_after_60_seconds(self):
        time.sleep(max(0, 61 - (time.monotonic() - self.made)))
        self.assertEqual(self.user.ask(self.old)[0], 401)

    # Rule: CON-470
    def test_the_program_says_what_it_is(self):
        self.assertRegex(self.user.cli("version")[1], r"^console \d+\.\d+\.\d+\n$")
        self.assertIn("open [--no-open]", self.user.cli("help")[1])

    # Rule: CON-472
    def test_it_runs_from_its_versions_folder(self):
        version = (self.user.versions / "current").read_text().strip()
        self.assertEqual(self.user.cli("version")[1], f"console {version}\n")
        self.assertEqual(os.readlink(f"/proc/{self.user.child()}/exe"), str(self.user.versions / version / "console"))
        self.assertTrue((self.user.versions / version / "healthy").exists())
        self.assertIn("console open", self.user.log.read_text())


class OneLoginAtATime(unittest.TestCase):
    # Rule: CON-471
    def test_behind_dalan_the_local_login_is_off(self):
        user = User("both").start()
        self.addCleanup(user.end)
        cookie, link = user.login(), user.link()
        self.assertEqual(user.ask("/api/state", Cookie=cookie)[0], 200)
        code, out = user.cli("prepare", "--url", "https://mypc.example", "--folder", str(user.home / "app"), "--json")
        self.assertEqual(code, 0, out)
        for path in ("/", "/api/state", link):
            self.assertIn(user.ask(path, Cookie=cookie)[0], (401, 404), path)
        code, out = user.cli("open", "--no-open")
        self.assertEqual(code, 1)
        self.assertIn("https://mypc.example", out)
        self.assertEqual(user.cli("auth", "local")[0], 0)
        self.assertEqual(user.ask("/api/state", Cookie=user.login())[0], 200)


class TheLauncher(unittest.TestCase):
    # Rule: CON-471
    # Rule: CON-472
    def test_a_restart_and_a_stop(self):
        user = User("launcher")
        code, out = user.cli("open")
        self.assertEqual(code, 1)
        self.assertIn("console start", out)
        user.start()
        self.addCleanup(user.end)
        used, unused = user.link(), user.link()
        self.assertEqual(user.ask(used)[0], 303)
        first = user.child()
        os.kill(first, signal.SIGKILL)
        self.assertTrue(until(20, lambda: user.child() not in (0, first) and listens(user.port)), user.log.read_text())
        self.assertIn("Starting it again in 1 s.", user.log.read_text())
        for link in (used, unused):  # made for the console before: it forgot which of them was used
            self.assertEqual(user.ask(link)[0], 401)
        user.run.terminate()
        self.assertEqual(user.run.wait(20), 0)
        self.assertFalse(listens(user.port))

    # Rule: CON-472
    def test_a_launcher_that_dies_leaves_no_console(self):
        user = User("killed").start()
        console = user.child()
        user.run.kill()
        user.run.wait()
        self.assertTrue(until(10, lambda: not Path(f"/proc/{console}").exists()))
        self.assertFalse(listens(user.port))

    # Rule: CON-472
    def test_a_second_console_on_the_port_ends_with_2(self):
        user = User("second").start()
        self.addCleanup(user.end)
        run = subprocess.run([CONSOLE, "start"], env=user.env, capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
        self.assertEqual(run.returncode, 2, run.stderr)
        self.assertIn("cannot listen", run.stderr)

    # Rule: CON-472
    def test_an_update_under_dalan_keeps_the_first_line(self):
        """98.0.0 stands for the console now in use: it installs 99.0.0, which ends at once, then 100.0.0, the real one."""
        user = User("update")
        user.cli("prepare", "--url", "https://mypc.example", "--folder", str(user.home / "app"), "--json")

        def put(version, text=None):
            file = user.versions / version / "console"
            file.parent.mkdir(parents=True)
            shutil.copy(CONSOLE, file) if text is None else file.write_text(text)
            file.chmod(0o755)

        version = user.cli("version")[1].split()[1]
        put(version)  # there already, so this launcher does not make itself current
        put("98.0.0", f"""#!/bin/sh
cd '{user.versions}'
read -r line
echo "$line" >> got
echo '{{"v":1,"event":"stopped"}}'
if [ -e blocked ]; then echo 100.0.0 > pending; else echo 99.0.0 > pending; fi
exit 75
""")
        put("99.0.0", "#!/bin/sh\nexit 1\n")
        put("100.0.0")
        (user.versions / "current").write_text("98.0.0\n")
        proof = os.urandom(32).hex()
        hello = json.dumps({"v": 1, "proof": proof, "host": "mypc.example"})
        with open(user.log, "wb") as log:
            run = subprocess.Popen([CONSOLE, "start", "--tunnel"], env=user.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True)
        self.addCleanup(run.kill)
        lines = []
        reader = threading.Thread(target=lambda: lines.extend(iter(run.stdout.readline, "")), daemon=True)
        reader.start()
        run.stdin.write(hello + "\n")
        run.stdin.flush()
        self.assertTrue(until(60, lambda: any('"ready"' in line for line in lines)), (lines, user.log.read_text()))
        self.assertEqual((user.versions / "got").read_text(), (hello + "\n") * 2)
        self.assertEqual((user.versions / "blocked").read_text(), "99.0.0\n")
        self.assertEqual((user.versions / "current").read_text(), "100.0.0\n")
        self.assertIn("Going back to 98.0.0.", user.log.read_text())
        self.assertNotIn(proof, user.log.read_text())
        # The real console got the first line too: without the proof it says so, with it only the passkey page is missing.
        ask = {"X_Forwarded_Host": "mypc.example", "X_Dalan_Auth_Time": str(int(time.time()))}
        self.assertIn("local Dalan agent", json.loads(user.ask(**ask)[2])["error"])
        self.assertNotIn("local Dalan agent", json.loads(user.ask(X_Tunnel_Proof=proof, **ask)[2])["error"])
        # A question of `dalan` reaches it, and the end of stdin stops all.
        run.stdin.write('{"v":1,"ask":"busy"}\n')
        run.stdin.flush()
        self.assertTrue(until(20, lambda: any('"busy"' in line for line in lines)), lines)
        run.stdin.close()
        self.assertEqual(run.wait(20), 0)
        reader.join(5)
        self.assertIn('"stopped"', lines[-1])
        self.assertFalse(listens(user.port))


def sealed(key, text):
    """What Seal.Lock makes of this text (AES-256-GCM), with openssl and no package."""
    magic, nonce, plain = b"DLC1", os.urandom(12), text.encode()

    def ctr(first, data):
        return subprocess.run(["openssl", "enc", "-aes-256-ctr", "-K", key.hex(), "-iv", first.hex()], input=data, capture_output=True, check=True).stdout

    h = int.from_bytes(subprocess.run(["openssl", "enc", "-aes-256-ecb", "-nopad", "-K", key.hex()], input=bytes(16), capture_output=True, check=True).stdout, "big")
    body = ctr(nonce + (2).to_bytes(4, "big"), plain)
    whole = b"".join(part + bytes(-len(part) % 16) for part in (magic, body)) + (len(magic) * 8).to_bytes(8, "big") + (len(body) * 8).to_bytes(8, "big")
    y = 0
    for at in range(0, len(whole), 16):
        x, v, y = y ^ int.from_bytes(whole[at:at + 16], "big"), h, 0
        for bit in range(127, -1, -1):
            if x >> bit & 1:
                y ^= v
            v = v >> 1 ^ (0xE1 << 120 if v & 1 else 0)
    return magic + nonce + ctr(nonce + (1).to_bytes(4, "big"), y.to_bytes(16, "big")) + body


class TheDataFolder(unittest.TestCase):
    # Rule: CON-05
    def test_the_temporary_files_of_a_stopped_write_go_at_the_next_start(self):
        user = User("cut")
        folder = user.home / ".config/dalan/console"
        ended = subprocess.Popen(["true"])
        ended.wait()
        alive = subprocess.Popen(["sleep", "300"])
        self.addCleanup(alive.wait)
        self.addCleanup(alive.kill)
        left = [folder / f"{name}.{ended.pid}.tmp" for name in ("store", "key", "audit.sealed", "gateway.token", "files/0123456789abcdef.json")]
        kept = [folder / f"store.{alive.pid}.tmp",  # its writer lives
                folder / "notes.tmp", folder / f"notes.{ended.pid}.tmp", folder / f"files/notes.json.{ended.pid}.tmp",  # not the console's
                folder / f"codex/work/auth.json.{ended.pid}.tmp"]
        for file in (*left, *kept):
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("half")
        user.start()
        self.addCleanup(user.end)
        self.assertTrue(until(10, lambda: not any(f.exists() for f in left)), [f.name for f in left if f.exists()])
        self.assertEqual([f.name for f in kept if not f.exists()], [])
        self.assertIn(str(user.port), user.cli("info")[1])  # the last whole store
        # CON-469: a second console does not get the port, so it removes nothing
        left[0].write_text("half")
        self.assertEqual(user.cli("serve")[0], 2)
        self.assertTrue(left[0].exists())

    # Rule: CON-05
    def test_a_newer_store_stops_the_console_and_stays(self):
        user = User("newer")
        folder = user.home / ".config/dalan/console"
        store, key = folder / "store", (folder / "key").read_bytes()
        port = {"config": {"port": user.port}}
        store.write_bytes(sealed(key, json.dumps({"v": 1, **port})))
        code, out = user.cli("info")
        self.assertEqual((code, str(user.port) in out), (0, True), out)  # the seal of this test is a good one
        store.write_bytes(sealed(key, json.dumps({"v": 2, **port})))
        before = store.read_bytes()
        for args in (("serve",), ("start",), ("port", "9999"), ("uninstall",)):
            with self.subTest(args[0]):
                code, out = user.cli(*args, stdin="yes\n" * 9)
                self.assertNotEqual(code, 0)
                self.assertIn("update it", out)
                self.assertFalse(listens(user.port))
                self.assertEqual(store.read_bytes(), before)


class Uninstall(unittest.TestCase):
    def user(self, name, **env):
        user = User(name)
        user.env.update({k: str(v) for k, v in env.items()})
        user.data = user.home / ".local/share/dalan"
        for file in (".claude/settings.json", ".codex/auth.json", "app/code.txt", ".config/dalan/dalan.json", ".cache/dalan/console-uploads/a.txt",
                     ".local/share/dalan/console-chats/talk/a.txt", ".local/share/dalan/console-files/0123456789abcdef/b.txt"):
            (user.home / file).parent.mkdir(parents=True, exist_ok=True)
            (user.home / file).write_text("mine")
        return user

    def stays(self, user):
        """What is the owner's, Claude's, Codex's or Dalan's."""
        for file in (".claude/settings.json", ".codex/auth.json", "app/code.txt", ".config/dalan/dalan.json"):
            self.assertEqual((user.home / file).read_text(), "mine", file)

    # Rule: CON-06
    def test_it_shows_asks_and_removes(self):
        user = self.user("uninstall")
        folder = user.home / ".config/dalan/console"
        self.assertEqual(user.cli("projects", "add", "app", str(user.home / "app"))[0], 0)
        (folder / "codex/work").mkdir(parents=True)
        (folder / "codex/work/sessions").symlink_to(user.home / ".codex")  # as every Codex account of the console has
        (folder / "speech").mkdir()
        (folder / "speech" / ("a1" * 32)).write_text("model")  # CON-546
        user.start()
        code, out = user.cli("uninstall", stdin="yes\n" * 9)
        self.assertEqual(code, 1, out)
        self.assertIn("console runs", out)
        self.assertTrue((folder / "key").exists())
        user.end()
        for answer in ("", "\n", "no\n", "y\n"):  # only the whole word
            code, out = user.cli("uninstall", stdin=answer)
            self.assertEqual(code, 1, out)
            for path in (folder, user.versions, user.home / ".cache/dalan/console-uploads"):
                self.assertIn(str(path), out)
                self.assertTrue(path.exists())
        code, out = user.cli("uninstall", stdin="yes\nno\n")  # the chats and the files are asked for by themselves
        self.assertEqual(code, 0, out)
        for path in (folder, user.versions, user.home / ".cache/dalan/console-uploads"):
            self.assertFalse(path.exists(), path)
        self.assertTrue((user.data / "console-chats/talk/a.txt").exists())
        self.assertTrue((user.data / "console-files/0123456789abcdef/b.txt").exists())
        self.stays(user)
        code, out = user.cli("uninstall", stdin="yes\n" * 9)
        self.assertEqual(code, 0, out)
        self.assertEqual(list(user.data.iterdir()), [])
        self.stays(user)
        self.assertIn("nothing", user.cli("uninstall")[1])
        self.assertIn("uninstall", user.cli("help")[1])

    # Rule: CON-06
    def test_a_folder_of_a_variable_keeps_what_is_not_the_consoles(self):
        folder = TMP / "named" / "mine"
        user = self.user("named", DALAN_CONSOLE_HOME=folder, DALAN_CONSOLE_CHATS=folder / "chats", DALAN_CONSOLE_FILES=folder / "given")
        self.assertEqual(user.cli("port", str(user.port))[0], 0)
        own = [folder / f for f in ("notes.txt", "keys", "files/photo.jpg", "network/plan.txt", "codex/readme.txt", "chats/a.txt", "given/b.txt", "locks/door.txt")]
        made = [folder / f for f in ("store", "key", "files/0123456789abcdef/x.txt", "files/0123456789abcdef.json", "network/sing-box", "given/0123456789abcdef/c.txt")]
        for file in own + made[2:]:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("mine")
        code, out = user.cli("uninstall", stdin="yes\n" * 9)
        self.assertEqual(code, 0, out)
        self.assertEqual([str(f) for f in own if not f.exists()], [])
        self.assertEqual([str(f) for f in made if f.exists()], [])
        self.stays(user)

    # Rule: CON-06
    def test_a_project_inside_a_folder_of_the_console_stays(self):
        user = self.user("inside")
        self.assertEqual(user.cli("projects", "add", "talk", str(user.data / "console-chats/talk"))[0], 0)
        code, out = user.cli("uninstall", stdin="yes\n" * 9)
        self.assertEqual(code, 0, out)
        self.assertTrue((user.data / "console-chats/talk/a.txt").exists())
        self.assertFalse((user.home / ".config/dalan/console").exists())


if __name__ == "__main__":
    try:
        done = unittest.main(argv=["alone_test.py", "-v"], exit=False)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    raise SystemExit(not done.result.wasSuccessful())
