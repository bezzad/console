"""Black-box tests of the built program `console` (the behaviour checklist in CHECKLIST.md): a fake `claude`,
temp folders, a temp HOME; nothing real is touched. Run: tests/console/run."""
import base64
import faulthandler
import gzip
import hashlib
import http.client
import http.server
import html
import io
import json
from datetime import datetime, timezone
import os
import re
import shutil
import socket
import ssl
import stat
import struct
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.parse
import urllib.request
import uuid
import zipfile
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
# a hung run prints where every thread waits and ends, instead of eating the CI job's whole time
faulthandler.dump_traceback_later(int(os.environ.get("CONSOLE_TEST_TIMEOUT", "900")), exit=True)  # the whole run (about 12 minutes now; the CI job ends at 20)


def _say_now(add):
    """A failure's traceback goes out when it happens: a run the timeout above ends still shows why each test failed."""
    def wrapped(self, test, err):
        add(self, test, err)
        self.stream.writeln(f"\n{test.id()}:\n{self._exc_info_to_string(err, test)}")
        self.stream.flush()
    return wrapped


unittest.TextTestResult.addFailure = _say_now(unittest.TextTestResult.addFailure)
unittest.TextTestResult.addError = _say_now(unittest.TextTestResult.addError)
# `dalan` is the other side of the contract, for the tests behind Dalan (tests/contract/get_dalan.sh): it runs TEST_CONSOLE.
BIN = str(Path(os.environ["DALAN_BIN"]).resolve())
CMD = [str(Path(os.environ["CONSOLE_BIN"]).resolve())]
TMP = Path(tempfile.mkdtemp())
HOME = TMP / "home"
CONSOLE = HOME / ".config/dalan/console"
WORK, OUTSIDE = TMP / "work", TMP / "outside"
FILES = HOME / ".local/share/dalan/console-files"  # CON-381
SID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
SID_OUT = "ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee"
SID_PR = "99999999-bbbb-cccc-dddd-eeeeeeeeeeee"  # CON-92..94: its own session, so a chat the console opens disturbs no other test
GH = TMP / "gh"
TOKEN = "sk-ant-oat01-" + "x" * 40
OTHER = "sk-ant-oat01-" + "o" * 40  # another tool's token: in ~/.claude/settings.json and the inherited env
USER_SETTINGS = HOME / ".claude/settings.json"
ENV = {**os.environ, "HOME": str(HOME), "CLAUDE_PROJECTS": str(TMP / "projects"), "FAKE_LOG": str(TMP / "fake.log"), "FAKE_CODEX_LOG": str(TMP / "codex.log"),
       "FAKE_USER_SETTINGS": str(USER_SETTINGS), "FAKE_GH_DIR": str(GH), "CLAUDE_CODE_OAUTH_TOKEN": OTHER, "XDG_CONFIG_HOME": "", "XDG_CACHE_HOME": "", "XDG_DATA_HOME": ""}
ENV["TEST_CONSOLE"] = CMD[0]
ENV.update(FAKE_TEXT=str(HERE / "fake-text-engine"), FAKE_TEXT_LOG=str(TMP / "text.log"))  # CON-508
ENV.pop("DALAN_CONSOLE_HOME", None)
ENV.pop("CODEX_HOME", None)
PC_CODEX = HOME / ".codex"
ENV.pop("DALAN_CONSOLE_UPLOADS", None)
ENV["XRAY_LOCATION_CONFDIR"] = str(TMP / "other-xray-config")  # CON-431: Xray would merge the files of this folder; the console drops it
XRAY = CONSOLE / "network/xray"  # CON-433: the console's own copy
# CON-435: the oldest Xray the console supports, pinned. The latest stable one, which the console installs, is looked up at each run
XRAY_OLDEST, XRAY_OLDEST_SHA = "v26.10.21", "0eec3ed4163c273d8c8bf821f7d219e257921cf584aa3fb970715e458e631978"

TUNNEL_HOSTS = ("www.gstatic.com", "api.anthropic.com", "chatgpt.com")


def cli(*args, stdin=""):
    r = subprocess.run([*CMD, *args], input=stdin, capture_output=True, text=True, env=ENV, timeout=30)
    return r.returncode, r.stdout + r.stderr


def transcript(sid, cwd, text, model=None):
    d = TMP / "projects" / str(cwd).replace("/", "-")
    d.mkdir(parents=True, exist_ok=True)
    rows = [{"type": "user", "cwd": str(cwd), "sessionId": sid, "message": {"role": "user", "content": text}},
            {"type": "assistant", "cwd": str(cwd), "message": {**({"model": model} if model else {}), "content": [
                {"type": "text", "text": "باشه"}, {"type": "tool_use", "id": "x1", "name": "Bash", "input": {"command": "ls"}}]}},
            {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "x1", "content": "a.txt"}]}},
            {"type": "last-prompt", "lastPrompt": text}]
    (d / f"{sid}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))


def argv_of(pred, timeout=10):
    """The argv of the last fake claude started that matches pred, once it has written it."""
    end = time.time() + timeout
    while time.time() < end:
        found = [x["argv"] for x in fake_log() if "argv" in x and pred(x["argv"])]
        if found:
            return found[-1]
        time.sleep(0.05)
    raise AssertionError("no such claude started")


def codex_log():
    try:
        return [json.loads(x) for x in (TMP / "codex.log").read_text().splitlines()]
    except OSError:
        return []


USAGE = {"5h": (0, 0), "7d": (0, 0), "fail": False, "hang": None}  # CON-226: (percent used, reset Unix seconds) the fake API answers
TOKEN2 = "sk-ant-oat01-" + "y" * 40  # CON-224: a second token account; the fake API says it always has room
TOKEN3 = "sk-ant-oat01-" + "h" * 40  # CON-320: the fake API never answers it while USAGE["hang"] is set


def fake_log():
    try:
        return [json.loads(x) for x in (TMP / "fake.log").read_text().splitlines()]
    except OSError:
        return []


class SSE:
    """The page's event stream: GET /sse/... (one JSON event per data line), messages up by POST /api/stream."""

    def __init__(self, port, path, headers, csrf):
        self.port, self.headers, self.csrf, self.id = port, headers, csrf, None
        self.c = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
        self.c.request("GET", path, headers=headers)
        self.r = self.c.getresponse()
        self.status = self.r.status

    def recv(self, end=None):
        while True:
            if end and time.time() > end:  # only keep-alive lines came: the wait is over
                raise AssertionError("no event in time")
            line = self.r.fp.readline()
            if not line:
                raise EOFError
            if line.startswith(b"data: "):
                ev = json.loads(line[6:])
                if ev.get("t") == "stream":
                    self.id = ev["id"]
                return base64.b64decode(ev["b"]) if ev.get("t") == "o" else ev

    def send(self, *msgs):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        c.request("POST", "/api/stream", body=json.dumps({"id": self.id, "msgs": list(msgs)}),
                  headers={**self.headers, "X-CSRF": self.csrf, "Content-Type": "application/json"})
        r = c.getresponse()
        r.read()
        return r.status

    def until(self, pred, timeout=15):
        end, seen = time.time() + timeout, []
        while time.time() < end:
            ev = self.recv(end)
            seen.append(ev)
            if pred(ev):
                return ev, seen
        raise AssertionError(f"not seen; got {seen}")

    def close(self):
        self.c.close()


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


class Console(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        for d in (WORK, OUTSIDE, HOME / ".claude"):
            d.mkdir(parents=True, exist_ok=True)
        USER_SETTINGS.write_text(json.dumps({"env": {"CLAUDE_CODE_OAUTH_TOKEN": OTHER, "KEEP": "1"}}))
        cls.settings_before = USER_SETTINGS.read_bytes()
        transcript(SID, WORK, "سلام، این سشن داخل پوشه است")
        transcript(SID_OUT, OUTSIDE, "outside")
        transcript(SID_PR, WORK, "open a pull request")
        cls.port = free_port()
        for args in (["init"], ["enable"], ["port", str(cls.port)], ["projects", "add", "work", str(WORK)]):
            code, out = cli(*args)
            assert code == 0, out
        cls.secret = cli("init")[1].rsplit(": ", 1)[1].strip()
        cfg = TMP / "fake-claude"
        cfg.write_text((HERE / "fake-claude").read_text())
        cfg.chmod(0o755)
        cls.set_claude(str(cfg))
        GH.mkdir()
        gh = TMP / "bin" / "gh"
        gh.write_text((HERE / "fake-gh").read_text())
        gh.chmod(0o755)
        cdx = TMP / "bin" / "codex"
        cdx.write_text((HERE / "fake-codex").read_text())
        cdx.chmod(0o755)
        # CON-74: a fake Ollama with one local model
        class Tags(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps({"models": [{"name": "fake-local"}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass
        # CON-226: a fake Claude API that answers the usage read (a 1-token call) with the 5-hour and weekly windows of USAGE
        class UsageApi(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                USAGE.setdefault("calls", []).append(self.headers.get("Authorization") or "")  # CON-497: who was read
                if USAGE["hang"] and USAGE["hang"] in (self.headers.get("Authorization") or ""):
                    time.sleep(30)  # CON-320: a slow account; the console gives up long before
                    return
                if USAGE["fail"]:
                    body = b'{"error": {"message": "down"}}'
                    self.send_response(500)
                else:
                    body = b"{}"
                    self.send_response(200)
                    room = TOKEN2 in (self.headers.get("Authorization") or "")
                    for name in ("5h",) if USAGE.get("half") and not room else ("5h", "7d"):  # CON-495: a half answer
                        used, reset = (0, time.time() + 3600) if room else USAGE[name]
                        self.send_header(f"anthropic-ratelimit-unified-{name}-utilization", str(used / 100))
                        self.send_header(f"anthropic-ratelimit-unified-{name}-reset", str(int(reset)))
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass
        cls.usage_api = http.server.ThreadingHTTPServer(("127.0.0.1", 0), UsageApi)
        threading.Thread(target=cls.usage_api.serve_forever, daemon=True).start()
        ENV["ANTHROPIC_BASE_URL"] = f"http://127.0.0.1:{cls.usage_api.server_address[1]}"
        cls.ollama = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Tags)
        threading.Thread(target=cls.ollama.serve_forever, daemon=True).start()
        ENV["OLLAMA_URL"] = f"http://127.0.0.1:{cls.ollama.server_address[1]}"
        # CON-437: the fake tunnel answers in the name of the three hosts; the console trusts this run's own certificate
        names = ",".join("DNS:" + n for n in TUNNEL_HOSTS)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=made-up", "-addext", f"subjectAltName={names}",
                        "-keyout", str(TMP / "tunnel.key"), "-out", str(TMP / "tunnel.crt")], check=True, capture_output=True, timeout=30)
        system = Path("/etc/ssl/certs/ca-certificates.crt")
        (TMP / "trusted.crt").write_text((system.read_text() if system.exists() else "") + (TMP / "tunnel.crt").read_text())
        ENV["SSL_CERT_FILE"] = str(TMP / "trusted.crt")  # in ENV: a test that starts the server again keeps it
        # CON-372: the real programs of the npm registry come in while the other tests run
        (TMP / "real").mkdir()
        try:
            cls.npm = subprocess.Popen(["npm", "install", "--no-audit", "--no-fund", "--prefix", str(TMP / "real"), "@anthropic-ai/claude-code", "@openai/codex"],
                                       stdout=open(TMP / "npm.log", "w"), stderr=subprocess.STDOUT, env={**os.environ, "HOME": str(TMP / "real")})
        except OSError:
            cls.npm = None
        # to a file, never an unread pipe: a full pipe froze the server (and the whole run) once the tests grew
        cls.srv_log = open(TMP / "server.log", "w")
        cls.srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=cls.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", cls.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)

    @classmethod
    def set_claude(cls, path):
        # "claude" is not a CLI setting: the tests put the fake on PATH instead
        b = TMP / "bin"
        b.mkdir(exist_ok=True)
        link = b / "claude"
        if link.exists() or link.is_symlink():
            link.unlink()
        link.symlink_to(path)
        ENV["PATH"] = f"{b}:{os.environ['PATH']}"

    @classmethod
    def tearDownClass(cls):
        died = cls.srv.poll()
        cls.srv.terminate()
        cls.srv.wait(10)
        cls.srv_log.close()
        lines = (TMP / "server.log").read_text(errors="replace").splitlines()
        if died is not None:  # the server stopped by itself: its last lines say why
            print(f"\nthe server exited with {died}; its last lines:\n" + "\n".join(lines[-60:]))
        errors = [x for x in lines if ": System." in x or "Unhandled exception" in x]
        if errors:  # a request the server failed on: its first lines, to read in the CI log
            print("\nserver errors:\n" + "\n".join(errors[:20]))

    prepared = False

    def setUp(self):
        if not Console.prepared:  # CON-420: a limited main session waits in the tests of the limit; its move has its own tests
            Console.prepared = True
            self.assertEqual(self.post("/api/settings", {"main_limit_switch": 0, "models_refresh_hours": 0})[0], 200)  # CON-552: models_test.py has the tests of the daily read

    # -- helpers ---------------------------------------------------------------------------------------------------
    def req(self, method, path, headers=None, body=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        c.request(method, path, body=json.dumps(body) if isinstance(body, (dict, list)) else body, headers=headers or {})
        r = c.getresponse()
        return r.status, r, r.read()

    def gw(self):
        return {"X-Console-Auth": self.secret}

    def login(self):
        status, r, _ = self.req("GET", "/", self.gw())
        self.assertEqual(status, 200)
        h = {**self.gw(), "Cookie": r.getheader("Set-Cookie").split(";")[0]}
        _, _, data = self.req("GET", "/api/state", h)
        return h, json.loads(data)["csrf"]

    def post(self, path, body, h=None, csrf=None):
        if h is None:
            h, csrf = self.login()
        status, _, data = self.req("POST", path, {**h, "X-CSRF": csrf, "Content-Type": "application/json"}, body)
        return status, json.loads(data or b"{}")

    def back_to_claude(self, s):
        """CON-97: a session keeps its engine; a test that moved a shared one to Codex brings it back."""
        s.send({"t": "config", "engine": "claude", "model": "default", "effort": "default", "mode": "default"})
        s.until(lambda e: e.get("t") == "state" and e.get("engine") == "claude")

    def chat(self, **q):
        h, csrf = self.login()
        from urllib.parse import urlencode
        s = SSE(self.port, "/sse/chat?" + urlencode(q), h, csrf)
        return s, h, csrf

    # Rules: CON-424, CON-425, CON-338, CON-339, CON-340, CON-341, CON-345, CON-346, CON-347, CON-355, CON-356, CON-357, CON-358, CON-359, CON-368, CON-369, CON-370, CON-371, CON-372, CON-373
    def test_network_is_scoped_private_and_requires_explicit_actions(self):
        h, csrf = self.login()
        url = "/api/network"
        def call(action, **data):
            try:
                code, result = self.post(url, {"action": action, **data}, h, csrf)
            except TimeoutError:
                print("NETDIAG", action, (TMP / "server.log").read_text()[-1500:], subprocess.run(["ps", "-eo", "pid,ppid,stat,etime,args", "--forest"], capture_output=True, text=True).stdout[-2500:], flush=True)
                raise
            deadline = time.time() + 60  # a job's check may take long on a busy runner
            while result.get("pending") and time.time() < deadline:
                time.sleep(0.1)
                code, result = self.post(url, {"action": "progress", "id": result["pending"]}, h, csrf)
            return code, result
        def fails(why, action, **data):
            code, result = call(action, **data)
            self.assertEqual((code, result.get("error")), (400, "net_" + why), action)
        def status():  # a job still running answers only "busy": wait for its end, so a slow check never fails a later step
            deadline = time.time() + 60
            while (got := json.loads(self.req("GET", url, h)[2])).get("busy") and time.time() < deadline:
                time.sleep(0.2)
            return got
        self.assertEqual(self.req("GET", url, self.gw())[0], 401)
        self.assertEqual(self.req("POST", url, h, {})[0], 403)
        first = status()
        self.assertEqual((first["mode"], first["profiles"], first["active"], first["max"]), ("off", [], "", 0))
        self.assertEqual(first["steps"], [])
        self.assertNotEqual(cli("network", "interval", "0")[0], 0)
        self.assertNotEqual(cli("network", "probe", "http://example.org")[0], 0)
        self.assertNotEqual(cli("network", "profiles", "-1")[0], 0)
        self.assertNotEqual(cli("network", "direct", "bad host")[0], 0)
        self.assertNotEqual(cli("network", "probe_ai", "http://api.anthropic.com/")[0], 0)
        self.assertNotEqual(cli("network", "dead", "5")[0], 0)  # CON-373: no limit of the tries any more
        self.assertNotEqual(cli("network", "stall_timeout", "1")[0], 0)
        self.assertEqual(cli("network", "interval", "10")[0], 0)
        self.assertNotEqual(cli("network", "retry", "2,0")[0], 0)
        self.assertNotEqual(cli("network", "backoff", "300")[0], 0)
        self.assertEqual(cli("network", "retry", "2,5,10,30,60")[0], 0)
        self.assertEqual(call("progress", id="other")[0], 400)
        self.assertEqual(call("update")[0], 400)
        self.assertFalse(status()["version"])
        self.assertEqual(call("save", name="Office", type="v2ray", profile="bad")[0], 400)
        self.assertFalse((CONSOLE / "network" / "sing-box").exists())
        bin_dir = TMP / "bin"
        def fake(name, code):
            p = bin_dir / name
            p.write_text("#!/usr/bin/env python3\n" + code)
            p.chmod(0o755)
            self.addCleanup(p.unlink, missing_ok=True)
        runs = TMP / "sing-box-runs"
        fake("sing-box", """import json, socket, sys
if sys.argv[1] == "version":
    print("sing-box version 1.14.10")
    sys.exit()
d = json.load(sys.stdin)
listener, = d["inbounds"]
assert listener["listen"] == "127.0.0.1" and d["outbounds"][0]["tag"] == "proxy"
# CON-372: Dalan's own hosts go direct inside sing-box too
assert d["route"]["rules"][0] == {"domain_suffix": ["dalanet.ir", "dalans.ir"], "outbound": "direct"}, d.get("route")
kind = d["outbounds"][0].get("transport", {}).get("type")
if kind == "quic":
    print("\\x1b[31mFATAL\\x1b[0m[0000] decode config at stdin: outbounds[0].transport: unknown transport type: quic", file=sys.stderr)  # CON-428: coloured, as the real one
    sys.exit(1)
if sys.argv[1] == "run" and d["outbounds"][0]["server"] == "crash.example.org":
    # CON-366: a sing-box that ends at once; its words name the server and the password (the console masks both)
    print("\\x1b[31mFATAL\\x1b[0m[0000] start outbound: dial tcp crash.example.org:443: auth " + d["outbounds"][0].get("password", ""), file=sys.stderr)
    sys.exit(3)
if sys.argv[1] == "run":
    # CON-370: a run that starts while another fake sing-box still runs is written down
    import glob, os
    runs = "RUNS"
    os.makedirs(runs, exist_ok=True)
    for f in glob.glob(runs + "/*"):
        pid = int(os.path.basename(f))
        try:
            with open(f"/proc/{pid}/stat") as st, open(f"/proc/{pid}/cmdline", "rb") as cl:
                alive = st.read().rsplit(")", 1)[1].split()[0] != "Z" and b"\\0run\\0" in cl.read()
        except OSError:
            alive = False
        if alive and pid != os.getpid():
            with open(runs + ".overlap", "a") as o:
                o.write(f"{pid} {os.getpid()}\\n")
    open(f"{runs}/{os.getpid()}", "w").close()
    sock = socket.socket()
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("127.0.0.1", listener["listen_port"]))
    sock.listen()
    while True:
        client, _ = sock.accept()
        client.close()
""".replace("RUNS", str(runs)))
        self.addCleanup(lambda: [call("delete", id=p["id"]) for p in status()["profiles"]])
        self.addCleanup(cli, "network", "profiles", "0")
        self.assertEqual(status()["version"], "1.14.10")
        self.assertEqual(call("install")[0], 400)
        marker = os.urandom(18).hex()
        # CON-345: a new connection passes its check, then becomes the active route
        code, info = call("save", name="Office", type="v2ray", profile=f"trojan://{marker}@example.org:443")
        self.assertEqual(code, 200)
        office = info["profiles"][0]
        self.assertEqual((office["name"], office["type"], info["active"], info["mode"]), ("Office", "v2ray", office["id"], "v2ray"))
        self.assertEqual(office["kind"], "trojan")  # CON-368
        fails("profile", "save", name="Bad", type="v2ray", profile='{"type":"direct"}')
        # CON-358: a transport no program has is named, with nothing of the link
        kcp = (f"vless://12345678-1234-1234-8234-123456789abc@xn--mnchen-3ya.example:2?encryption=none&security=reality"
               f"&type=kcp&host=&fp=chrome&pbk={marker}&sid=0a1b&sni=www.example.com#%F0%9F%87%A9%F0%9F%87%AA")
        self.assertEqual(call("save", name="K", type="v2ray", profile=kcp), (400, {"error": "net_transport", "detail": ""}))
        code, refused = call("save", name="Q", type="v2ray", profile=kcp.replace("type=kcp", "type=quic"))
        self.assertEqual((code, refused["error"], refused["detail"]), (400, "net_transport", ""))  # sing-box's words only in the log
        lines = "\n".join(call("log")[1]["lines"])
        self.assertIn("sing-box refused the config: decode config at stdin: outbounds[0].transport: unknown transport type: quic", lines)
        self.assertEqual(status()["active"], office["id"])
        fails("profile", "save", name="", type="v2ray", profile=f"trojan://{marker}@example.org:443")
        self.assertEqual(len(status()["profiles"]), 1)
        self.assertEqual(call("reset")[0], 200)
        s, _, _ = self.chat(cwd=str(WORK), account="pc", engine="claude")
        try:
            self.run_turn(s)
            row = [row for row in fake_log() if row.get("routed")][-1]
            self.assertIn(".dalanet.ir", row["no_proxy"].split(","))
            self.assertIn("dalans.ir", row["no_proxy"].split(","))
        finally:
            s.close()
        self.req("GET", "/api/codex-usage?fresh=1", h)
        self.assertTrue(any(row.get("routed") for row in codex_log()))
        # CON-372: a Codex turn takes the route too, Dalan's hosts never
        def codex_turn(text):
            c, _, _ = self.chat(cwd=str(WORK), account="pc", engine="codex", model="default", codex_account="pc")
            try:
                c.until(lambda e: e.get("t") == "state")
                c.send({"t": "send", "text": text})
                c.until(lambda e: e.get("t") == "done")
            finally:
                c.close()
            return [x for x in codex_log() if x.get("prompt") and text in x["prompt"]][-1]
        turn = codex_turn("routed turn")
        self.assertTrue(turn["routed"])
        self.assertIn(".dalans.ir", turn["no_proxy"].split(","))
        # CON-371: sing-box listens but closes every connection: never Connected, and the reason names the probe's host
        deadline = time.time() + 30
        # The status is read without a lock, so for one read `why` may be newer than `state` (still "orange", no check yet).
        while (not (st := status())["why"] or st["state"] == "orange") and time.time() < deadline:
            self.assertNotEqual(st["state"], "green")
            time.sleep(0.3)
        self.assertIn(st["state"], ("blocked", "retrying"))
        self.assertIsNone(st["ms"])
        self.assertRegex(st["why"], r"^(www\.gstatic\.com|api\.anthropic\.com|chatgpt\.com): ")
        self.assertNotIn(marker, str(st))
        # CON-372: the loopback address keeps its port while the network is on
        before = turn["proxy"]
        # Edit renames; a blank link keeps the saved one
        self.assertEqual(call("save", id=office["id"], name="Home", type="v2ray", profile="")[1]["profiles"][0]["name"], "Home")
        self.assertEqual(call("host", address="-oProxyCommand=x")[0], 400)
        self.assertEqual(call("host", address="root:pw@example.org")[0], 400)
        self.assertEqual(call("confirm", id="missing")[0], 400)
        fake("ssh-keyscan", """import sys
if "down.example.org" not in sys.argv:
    print(sys.argv[-1] + " ssh-ed25519 " + "AAAA" * 17)""")
        fake("ssh", """import os, subprocess, sys, time
a = sys.argv
if "-G" in a:
    print("hostname " + {"myvps": "example.org"}.get(a[-1], a[-1]))
    print("port " + (a[a.index("-p") + 1] if "-p" in a else "22"))
    sys.exit()
dest, joined = a[-2], " ".join(a)
if "-i" in a:
    assert subprocess.check_output([os.environ["SSH_ASKPASS"], "Passphrase:"]).strip()
    print("active")
    sys.exit()
if "changed.example.org" in joined:
    sys.stderr.write("Host key verification failed.\\n")
    sys.exit(255)
if "BatchMode=yes" in a:
    # CON-346: the PC's own key, no prompt: accepted only by the server behind the alias
    assert "SSH_ASKPASS" not in os.environ and "-F" not in a and "IdentityAgent=none" not in a
    if dest != "myvps":
        sys.stderr.write(dest + ": Permission denied (publickey).\\n")
        sys.exit(255)
else:
    answer = subprocess.check_output([os.environ["SSH_ASKPASS"], "Password:"]).strip()
    if answer == b"wrong":
        sys.stderr.write("Permission denied, please try again.\\r\\n" + dest + ": Permission denied (password).\\n")
        sys.exit(255)
    assert len(answer) == 36 and answer not in str(a).encode() and answer not in str(os.environ).encode()
    assert a[a.index("-p")+1] == "22"
if "sudo.example.org" in joined:
    print("fail sudo", flush=True)
    sys.exit(1)
print("fail os" if "other.example.org" in joined else "ok debian amd64", flush=True)
if sys.stdin.readline().strip() == "apply":
    open(os.path.join(os.environ["HOME"], "confirmed"), "w").close()
    sys.stdin.read()
    print("step download", flush=True)
    print("log port 443 is free on " + dest, flush=True)
    if "fail.example.org" in joined:
        print("fail download HTTPError 403", flush=True)
        sys.exit(1)
    if "slow.example.org" in joined:
        time.sleep(4)
    print("step install", flush=True)
    print("A" * 43)
""")
        # CON-347: one clear reason, before any change, and the active route stays
        fails("unreachable", "host", address="root@down.example.org")
        changed = call("host", address="root@changed.example.org")[1]
        fails("hostkey", "login", id=changed["id"])
        other = call("host", address="root@other.example.org")[1]
        fails("key", "login", id=other["id"])
        fails("os", "login", id=other["id"], password=marker)
        sudo = call("host", address="root@sudo.example.org")[1]
        fails("key", "login", id=sudo["id"])
        fails("sudo", "login", id=sudo["id"], password=marker)
        for action in ("cancel", "confirm"):
            host = call("host", address="root@example.org", name="VPS")[1]
            self.assertTrue(host["fingerprint"].startswith("SHA256:"))
            fails("key", "login", id=host["id"])
            fails("password", "login", id=host["id"], password="wrong")
            self.assertFalse((HOME / "confirmed").exists())
            code, plan = call("login", id=host["id"], password=marker)
            self.assertEqual(code, 200)
            self.assertFalse((HOME / "confirmed").exists())
            self.assertFalse(marker in str(plan))
            self.assertEqual(status()["mode"], "v2ray")
            self.assertEqual(call(action, id=plan["id"])[0], 200)
            self.assertEqual(call(action, id=plan["id"])[0], 400)
        self.assertTrue((HOME / "confirmed").exists())
        (HOME / "confirmed").unlink()
        info = status()
        vps = [p for p in info["profiles"] if p["type"] == "ssh"]
        self.assertEqual([p["name"] for p in vps], ["VPS"])
        self.assertEqual((info["mode"], info["active"]), ("ssh", vps[0]["id"]))
        # CON-346: a key of this PC for an alias of ~/.ssh/config: no password at all
        alias = call("host", address="myvps")[1]
        code, plan = call("login", id=alias["id"])
        self.assertEqual(code, 200, plan)
        self.assertEqual(call("confirm", id=plan["id"])[0], 200)
        self.assertEqual(len(status()["profiles"]), 3)
        # Use moves the route; the others stay
        self.assertEqual(call("use", id=office["id"])[1]["mode"], "v2ray")
        self.assertEqual(codex_turn("same port")["proxy"], before)
        # CON-359: the fake route never answers the probe: it retries by itself and counts; Stop ends it
        deadline = time.time() + 30
        while not (status()["state"] == "retrying" and status()["attempt"] >= 1) and time.time() < deadline:
            time.sleep(0.5)
        self.assertEqual(status()["state"], "retrying")
        self.assertGreaterEqual(status()["attempt"], 1)
        self.assertEqual((lambda j: (j["mode"], j["state"], j["attempt"]))(call("use", id="")[1]), ("off", "off", 0))
        # CON-372: after Stop the next Claude and Codex turns have no proxy variables
        self.assertFalse(codex_turn("after stop")["routed"])
        s, _, _ = self.chat(cwd=str(WORK), account="pc", engine="claude")
        try:
            self.run_turn(s)
        finally:
            s.close()
        self.assertFalse([row for row in fake_log() if "routed" in row][-1]["routed"])
        self.assertEqual(call("use", id=vps[0]["id"])[1]["mode"], "ssh")
        fails("failed", "use", id="missing")
        # CON-364: a regression of the lock: Use and Stop in a row always answer at once
        for _ in range(12):
            started = time.time()
            self.assertEqual(call("use", id=office["id"])[0], 200)
            self.assertEqual(json.loads(self.req("GET", url, h)[2])["active"], office["id"])
            self.assertEqual(call("use", id="")[1]["mode"], "off")
            self.assertLess(time.time() - started, 10)
        # CON-370: Use on another connection while one runs: the old sing-box ends before the new one starts, never two
        self.assertEqual(cli("network", "log_lines", "2000")[0], 0)
        self.addCleanup(cli, "network", "log_lines", "200")
        for _ in range(6):
            self.assertEqual(call("use", id=office["id"])[0], 200)
            self.assertEqual(call("use", id=vps[0]["id"])[0], 200)
        time.sleep(3)  # the worker finishes the last switch
        self.assertEqual(call("use", id="")[1]["mode"], "off")
        time.sleep(1)
        self.assertFalse((TMP / "sing-box-runs.overlap").exists(), (TMP / "sing-box-runs.overlap").read_text() if (TMP / "sing-box-runs.overlap").exists() else "")
        running = 0
        for line in call("log")[1]["lines"]:
            if " sing-box start " in line:
                running += 1
                self.assertLessEqual(running, 1, line)
            elif any(w in line for w in (" stopped by the console", " exited with code", " start that is no longer wanted", " did not start")):
                running = max(0, running - 1)
        # CON-366: a sing-box that ends at each start is tried again and again, and the status has its last words
        for key, value in (("retry", "1"), ("failures", "1"), ("interval", "1"), ("timeout", "1")):
            self.assertEqual(cli("network", key, value)[0], 0)
        self.addCleanup(lambda: [cli("network", k, v) for k, v in (("retry", "2,5,10,30,60"), ("failures", "3"), ("interval", "10"), ("timeout", "5"))])
        code, info = call("save", name="Crash", type="v2ray", profile=f"trojan://{marker}@crash.example.org:443")
        self.assertEqual(code, 200)
        crash = info["active"]
        deadline = time.time() + 30
        while status()["attempt"] < 6 and time.time() < deadline:
            time.sleep(0.3)
        info = status()
        self.assertEqual(info["state"], "retrying")
        self.assertGreaterEqual(info["attempt"], 6)
        self.assertRegex(info["why"], r"^sing-box ended with code 3: .*cr\*\*\*\.org")
        self.assertNotIn("crash.example.org", str(info))
        self.assertEqual(call("delete", id=crash)[1]["mode"], "off")
        # CON-373: a sing-box that runs but never carries traffic is never Connected, and is tried again until the owner stops it
        self.assertEqual(call("use", id=office["id"])[0], 200)
        deadline = time.time() + 40
        while status()["attempt"] < 6 and time.time() < deadline:
            self.assertNotEqual(status()["state"], "green")
            time.sleep(0.3)
        info = status()
        self.assertEqual(info["state"], "retrying")
        self.assertRegex(info["why"], r"^(www\.gstatic\.com|api\.anthropic\.com|chatgpt\.com): ")
        self.assertTrue(any(" retry attempt 6 " in line for line in call("log")[1]["lines"]))
        self.assertNotIn(marker, "\n".join(call("log")[1]["lines"]))
        self.assertEqual(call("use", id="")[1]["mode"], "off")
        # CON-364: Stop answers while a server install runs; another setup waits its turn
        slow = call("host", address="root@slow.example.org", name="Slow")[1]
        plan = call("login", id=slow["id"], password=marker)[1]
        code, pending = self.post(url, {"action": "confirm", "id": plan["id"]}, h, csrf)
        self.assertIn("pending", pending)
        started = time.time()
        self.assertEqual(self.post(url, {"action": "use", "id": office["id"]}, h, csrf)[1]["mode"], "v2ray")
        self.assertEqual(self.post(url, {"action": "use", "id": ""}, h, csrf)[1]["mode"], "off")
        self.assertLess(time.time() - started, 3)
        fails("busy", "host", address="root@example.org")
        # CON-367: the install's own lines come back with the steps, the server's name masked
        self.assertIn("port 443 is free on sl***.org", status()["lines"])
        info = status()
        slow_id = [p["id"] for p in info["profiles"] if p["name"] == "Slow"][0]
        self.assertEqual(info["active"], slow_id)
        self.assertEqual(call("delete", id=slow_id)[1]["mode"], "off")
        # CON-367: a failed server step names its step and error
        failing = call("host", address="root@fail.example.org", name="Fail")[1]
        plan = call("login", id=failing["id"], password=marker)[1]
        code, result = call("confirm", id=plan["id"])
        self.assertEqual((code, result.get("error"), result.get("detail")), (400, "net_remote_download", "HTTPError 403"))
        # CON-363: the report has each step with its time, and no link, password or full server name
        code, log = call("log")
        self.assertEqual(code, 200)
        text = "\n".join(log["lines"])
        for step in ("action use", "sing-box start type=trojan host=ex***.org port=443", "sing-box exited with code 3",
                     "steps failed remote_download HTTPError 403", "check "):
            self.assertIn(step, text)
        self.assertNotRegex(text, r"\[\d+m|\x1b")  # CON-428
        self.assertIn("FATAL[0000] start outbound", text)
        self.assertRegex(log["lines"][-1], r"^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} ")
        for secret in (marker, "example.org", "trojan://"):
            self.assertNotIn(secret, text)
        # CON-369: Ping answers at once, then each row has its ms or a short reason; nothing private
        self.assertNotEqual(cli("network", "ping_timeout", "0")[0], 0)
        self.assertEqual(cli("network", "ping_timeout", "2")[0], 0)
        self.addCleanup(cli, "network", "ping_timeout", "3")
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        self.addCleanup(listener.close)
        spare = socket.socket()
        spare.bind(("127.0.0.1", 0))
        closed = spare.getsockname()[1]
        spare.close()
        near = call("save", name="Near", type="v2ray", profile=f"trojan://{marker}@127.0.0.1:{listener.getsockname()[1]}")[1]["active"]
        far = json.dumps({"type": "trojan", "server": "127.0.0.1", "server_port": closed, "password": marker})
        far = call("save", name="Far", type="v2ray", profile=far)[1]["active"]
        self.assertEqual({p["id"]: p["kind"] for p in status()["profiles"]}[far], "json")
        started = time.time()
        code, info = call("ping")
        self.assertEqual(code, 200)
        self.assertLess(time.time() - started, 3)
        self.assertEqual(set(info["pings"]), {p["id"] for p in info["profiles"]})
        deadline = time.time() + 30
        while any(x["state"] == "run" for x in status()["pings"].values()) and time.time() < deadline:
            time.sleep(0.2)
        pings = status()["pings"]
        self.assertEqual(pings[near]["state"], "ok", (pings, [x for x in call("log")[1]["lines"] if " ping " in x][-6:]))
        self.assertGreaterEqual(pings[near]["ms"], 1)
        self.assertIn(pings[near]["tone"], ("good", "fair", "slow"))
        self.assertEqual((pings[far]["state"], pings[far]["why"]), ("fail", "refused"))
        self.assertEqual(set(call("ping", id=near)[1]["pings"]), {p["id"] for p in status()["profiles"]})
        fails("failed", "ping", id="missing")
        text = "\n".join(call("log")[1]["lines"])
        self.assertIn("ping type=trojan host=127.0.*.* port=", text)
        self.assertIn("failed (refused)", text)
        for secret in (marker, "127.0.0.1"):
            self.assertNotIn(secret, text)
            self.assertNotIn(secret, json.dumps(status()["pings"]))
        call("delete", id=near)
        call("delete", id=far)
        # the limit is a setting
        self.assertEqual(cli("network", "profiles", "3")[0], 0)
        fails("limit", "save", name="Fourth", type="system")
        fails("limit", "host", address="root@example.org")
        self.assertEqual(len(status()["profiles"]), 3)
        for data in [str(status()), self.req("GET", "/api/state", h)[2].decode(), cli("audit")[1]]:
            self.assertFalse(marker in data)
            self.assertNotIn("example.org", str(status()))
        for file in [CONSOLE / "store", TMP / "server.log", CONSOLE / "network.log"]:
            self.assertFalse(marker.encode() in file.read_bytes())
            self.assertFalse(b"Permission denied" in file.read_bytes())
        # Delete: the active one turns the route off, the rest stay
        self.assertEqual(call("delete", id=vps[0]["id"])[1]["mode"], "off")
        info = status()
        self.assertEqual((len(info["profiles"]), info["state"]), (2, "off"))

        # CON-424: removing the configured ceiling also allows an eleventh entry
        self.assertEqual(cli("network", "profiles", "0")[0], 0)
        for i in range(9):
            self.assertEqual(call("save", name=f"Proxy {i}", type="v2ray",
                                  profile=f"trojan://{marker}@example.org:443")[0], 200)
        self.assertEqual(len(status()["profiles"]), 11)
        # CON-425: a fresh read includes neither the old tail nor the rotated file
        (CONSOLE / "network.log.1").write_text("old rotated entry\n")
        self.assertEqual(call("clearLog")[0], 200)
        self.assertFalse((CONSOLE / "network.log.1").exists())
        lines = call("log")[1]["lines"]
        self.assertRegex(lines[0], r"^\d{4}-\d{2}-\d{2} .* log cleared$")

    # -- Xray beside sing-box --------------------------------------------------------------------------------------
    def network(self):
        """(call, fails, status) of the network page; `call` waits for a job's end."""
        h, csrf = self.login()
        def call(action, **data):
            return self.post("/api/network", {"action": action, **data}, h, csrf)
        def fails(why, action, **data):
            code, result = call(action, **data)
            self.assertEqual((code, result.get("error")), (400, "net_" + why), (action, result))
            return result
        def status():
            return json.loads(self.req("GET", "/api/network", h)[2])
        return call, fails, status

    def codex_proxy(self, text):
        """The proxy address a new Codex turn gets, or None."""
        c, _, _ = self.chat(cwd=str(WORK), account="pc", engine="codex", model="default", codex_account="pc")
        try:
            c.until(lambda e: e.get("t") == "state")
            c.send({"t": "send", "text": text})
            c.until(lambda e: e.get("t") == "done")
        finally:
            c.close()
        return [x for x in codex_log() if x.get("prompt") and text in x["prompt"]][-1]["proxy"]

    def tunnel(self, **answers):
        """A connection on the fake-tunnel; (call, wait, answer). `wait` gives the first status in one of the named states."""
        call, _, status = self.network()
        def answer(**hosts):
            new = TMP / "tunnel.new"
            new.write_text(json.dumps({dict(google=TUNNEL_HOSTS[0], claude=TUNNEL_HOSTS[1], codex=TUNNEL_HOSTS[2])[k]: v for k, v in hosts.items()}))
            new.replace(TMP / "tunnel.json")
        def wait(*states):
            deadline = time.time() + 15
            while (info := status())["state"] not in states and time.time() < deadline:
                time.sleep(0.2)
            if info["state"] not in states:
                print("the tunnel's log:\n" + "\n".join(call("log")[1]["lines"][-8:]), (TMP / "tunnel.err").read_text()[-1500:] if (TMP / "tunnel.err").exists() else "", flush=True)
            return info
        answer(**answers)
        program = TMP / "bin/sing-box"
        shutil.copy(Path(__file__).with_name("fake-tunnel"), program)
        program.chmod(0o755)
        self.addCleanup(program.unlink, missing_ok=True)
        self.assertEqual(cli("network", "interval", "1")[0], 0)
        self.addCleanup(cli, "network", "interval", "10")
        self.addCleanup(lambda: [call("delete", id=p["id"]) for p in status()["profiles"]])
        self.assertEqual(call("clearLog")[0], 200)
        code, info = call("save", name="Tunnel", type="v2ray", profile="trojan://made-up@example.org:443")
        self.assertEqual(code, 200, info)
        return call, wait, answer

    # Rules: CON-371, CON-373, CON-437, CON-440
    def test_a_tunnel_that_reaches_google_but_not_claude_or_codex_is_not_connected(self):
        region = '{"error": {"code": "unsupported_country_region_territory", "message": "made-up remote words"}}'
        call, wait, answer = self.tunnel(google=[204, ""], claude=[403, ""], codex=[403, region])
        info = wait("green", "noai")
        self.assertEqual(info["state"], "noai", "a tunnel whose exit Claude and Codex refuse")
        self.assertEqual(info["ai"], [{"name": "claude", "state": "access", "host": "api.anthropic.com", "code": 403},
                                      {"name": "codex", "state": "region", "host": "chatgpt.com", "code": 403}])
        answer(google=[204, ""], claude=[405, ""], codex=[403, region])
        info = wait("green", "partial")
        self.assertEqual((info["state"], [x["state"] for x in info["ai"]]), ("partial", ["ok", "region"]))
        answer(google=[204, ""], codex=[405, ""])  # no answer from Claude's address
        deadline = time.time() + 25
        while time.time() < deadline:
            info = wait("partial")
            if info["ai"][0]["state"] == "none":
                break
            time.sleep(0.2)
        self.assertEqual((info["state"], [x["state"] for x in info["ai"]]), ("partial", ["none", "ok"]))
        # CON-373: a tunnel that carries traffic is never restarted or stopped because of an AI address
        for key, value in (("retry", "1"), ("failures", "1")):
            self.assertEqual(cli("network", key, value)[0], 0)
        self.addCleanup(lambda: [cli("network", k, v) for k, v in (("retry", "2,5,10,30,60"), ("failures", "3"))])
        time.sleep(4)
        info = wait("partial")
        self.assertEqual((info["state"], info["attempt"]), ("partial", 0))
        answer(google=[204, ""], claude=[405, ""], codex=[405, ""])
        info = wait("green")
        self.assertEqual((info["state"], [x["state"] for x in info["ai"]]), ("green", ["ok", "ok"]))
        self.assertGreaterEqual(info["ms"], 0)
        text = "\n".join(call("log")[1]["lines"])
        for words in ("claude api.anthropic.com: status 403 (access)", "codex chatgpt.com: status 403 (region)", "claude ok", "codex ok"):
            self.assertIn(words, text)
        self.assertNotIn("made-up", text)
        self.assertEqual(text.count("sing-box start "), text.count("route start v2ray"), "one start per use")

    # Rules: CON-372, CON-437, CON-439
    def test_a_program_that_runs_while_stop_is_pressed_goes_on_direct(self):
        call, wait, _ = self.tunnel(google=[204, ""], claude=[405, ""], codex=[405, ""])
        self.assertEqual(wait("green")["state"], "green")
        proxy = self.codex_proxy("before stop")
        class Page(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Length", "8")
                self.end_headers()
                self.wfile.write(b"straight")
            def log_message(self, *a):
                pass
        page = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        threading.Thread(target=page.serve_forever, daemon=True).start()
        self.addCleanup(page.shutdown)
        def through():
            c = http.client.HTTPConnection(proxy.split("://")[1], timeout=5)
            try:
                c.set_tunnel("127.0.0.1", page.server_address[1])
                c.request("GET", "/")
                return c.getresponse().read().decode()
            except (OSError, http.client.HTTPException):
                return "no answer"
            finally:
                c.close()
        info = call("use", id="")[1]
        self.assertEqual(info["mode"], "off")
        self.assertEqual(through(), "straight", "the address of a running Claude after Stop")
        self.assertIsNone(self.codex_proxy("after stop") or None)
        self.assertIn("action stop", "\n".join(call("log")[1]["lines"]))
        self.assertEqual(call("use", id=info["profiles"][-1]["id"])[0], 200)
        self.assertEqual(wait("green")["state"], "green")
        self.assertEqual(self.codex_proxy("used again"), proxy, "the same address after Stop and Use")
        self.assertEqual(through(), "no answer", "the connection in use carries it, never direct")

    # Rules: CON-372
    def test_the_real_claude_and_codex_take_the_route(self):
        folder = TMP / "real"
        try:
            done = self.npm is not None and self.npm.wait(150) == 0
        except subprocess.TimeoutExpired:
            self.npm.kill()
            done = False
        if not done and not os.environ.get("CI"):
            self.skipTest("npm did not install them")
        self.assertTrue(done, (TMP / "npm.log").read_text()[-1500:])
        # the variables as the console gives them, with the address of a proxy that only notes each host and closes: nothing leaves
        self.tunnel(google=[204, ""])
        proxy = self.codex_proxy("for the real ones")
        no_proxy = [x for x in codex_log() if x.get("prompt")][-1]["no_proxy"]
        self.assertRegex(proxy, r"^http://127\.0\.0\.1:\d+$")
        hosts, notes = [], socket.create_server(("127.0.0.1", 0))
        self.addCleanup(notes.close)
        def note():
            while True:
                try:
                    client, _ = notes.accept()
                except OSError:
                    return
                with client:
                    client.settimeout(5)
                    try:
                        hosts.append(client.recv(4096).split(b"\r\n")[0].decode("latin1"))
                    except OSError:
                        pass
        threading.Thread(target=note, daemon=True).start()
        env = {"PATH": os.environ["PATH"], "HOME": str(folder), "CODEX_HOME": str(folder / "codex")}
        for key, value in (("HTTPS_PROXY", f"http://127.0.0.1:{notes.getsockname()[1]}"), ("NO_PROXY", no_proxy)):
            env[key] = env[key.lower()] = value
        for key in ("HTTP_PROXY", "ALL_PROXY"):
            env[key] = env[key.lower()] = env["HTTPS_PROXY"]
        # made-up sign-ins: enough for each program to ask its server
        env["CLAUDE_CODE_OAUTH_TOKEN"] = "sk-ant-oat01-" + "m" * 40
        part = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
        token = ".".join((part({"alg": "none"}), part({"email": "a@example.org", "exp": int(time.time()) + 86400,
            "https://api.openai.com/auth": {"chatgpt_plan_type": "plus", "chatgpt_account_id": "made-up", "chatgpt_user_id": "made-up"}}), part({})))
        (folder / "codex").mkdir()
        (folder / "codex/auth.json").write_text(json.dumps({"OPENAI_API_KEY": None, "last_refresh": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "tokens": {"id_token": token, "access_token": token, "refresh_token": "made-up", "account_id": "made-up"}}))
        for name, host, argv in (("claude", "api.anthropic.com", ["-p", "hi"]), ("codex", "chatgpt.com", ["exec", "--skip-git-repo-check", "hi"])):
            hosts.clear()
            with open(folder / f"{name}.log", "w") as out:
                p = subprocess.Popen([str(folder / "node_modules/.bin" / name), *argv], cwd=folder, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT,
                                     env=env, start_new_session=True)
            deadline = time.time() + 40
            while not any(f"CONNECT {host}:443" in h for h in hosts) and time.time() < deadline and p.poll() is None:
                time.sleep(0.2)
            try:
                os.killpg(p.pid, 9)
            except ProcessLookupError:
                pass
            p.wait()
            print(f"real {name} asked the route for {sorted(set(hosts))}", flush=True)
            self.assertTrue(any(f"CONNECT {host}:443" in h for h in hosts), (hosts, (folder / f"{name}.log").read_text()[-1500:]))

    # Rules: CON-510, CON-511, CON-519
    def test_the_real_claude_and_codex_are_text_only(self):
        """The console's own check of an engine, on the real programs of today: no account, nothing leaves the computer."""
        import gateway_test
        try:
            done = self.npm is not None and self.npm.wait(150) == 0
        except subprocess.TimeoutExpired:
            done = False
        if not done and not os.environ.get("CI"):
            self.skipTest("npm did not install them")
        self.assertTrue(done, (TMP / "npm.log").read_text()[-1500:])
        w = gateway_test.World("real", programs=TMP / "real/node_modules/.bin")
        self.addCleanup(shutil.rmtree, gateway_test.TMP, True)
        self.addCleanup(w.end)
        w.settings(gateway_check_timeout=90)
        w.start()
        engines = lambda: {e["name"]: e for e in w.page("/api/gateway")[1]["engines"]}
        gateway_test.until(200, lambda: not {e["check"] for e in engines().values()} & {"unchecked", "checking"})
        print("the real engines:", json.dumps(engines()), flush=True)
        self.assertEqual({n: e["check"] for n, e in engines().items()}, {"claude": "passed", "codex": "passed"}, engines())

    # Rules: CON-508
    def test_a_request_of_the_ai_gateway_takes_the_network(self):
        cache = PC_CODEX / "models_cache.json"
        PC_CODEX.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps({"models": [{"slug": "gpt-6.2-sol", "visibility": "list", "shell_type": "shell_command", "apply_patch_tool_type": "freeform",
                                                 "tool_mode": "auto", "supports_search_tool": True, "experimental_supported_tools": []}]}))
        self.addCleanup(cache.unlink, missing_ok=True)
        self.tunnel(google=[204, ""])
        proxy = self.codex_proxy("before the gateway")
        self.assertRegex(proxy, r"^http://127\.0\.0\.1:\d+$")
        port = free_port()
        self.assertEqual(self.post("/api/gateway", {"on": True, "port": port})[0], 200)
        self.addCleanup(lambda: self.post("/api/gateway", {"on": False}))

        def call(path, body=None):
            r = urllib.request.Request(f"http://127.0.0.1:{port}/api/v1/ai/requests{path}", None if body is None else json.dumps(body).encode(),
                                       {"Content-Type": "application/json"})
            return json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r, timeout=10))
        # a full name, never an alias: the console keeps the full name an engine reports for an alias, and other tests read those (CON-443)
        for engine, model in (("claude", "claude-fable-5-2"), ("codex", "gpt-6.2-sol")):
            with self.subTest(engine):
                rid = call("", {"source": "bot", "prompt": f"by the route {engine}", "engine": engine, "model": model, "account": "pc"})["request_id"]
                deadline = time.time() + 40
                while (got := call("/" + rid))["status"] in ("queued", "running") and time.time() < deadline:
                    time.sleep(0.1)
                self.assertEqual(got["status"], "completed", got)
                run, = [x for x in map(json.loads, (TMP / "text.log").read_text().splitlines()) if x.get("call") and not x["check"] and f"by the route {engine}" in json.dumps(x["call"])]
                self.assertEqual((run["env"]["HTTPS_PROXY"], run["env"]["ALL_PROXY"]), (proxy, proxy))

    # Rules: CON-358, CON-365, CON-431, CON-432, CON-433, CON-434, CON-435, CON-436
    def test_xray_runs_xhttp_links_and_sing_box_the_others(self):
        call, fails, status = self.network()
        runs, seen = TMP / "engine-runs", TMP / "xray-seen"
        track = """
def track():  # CON-431: a run that starts while another program still runs is written down
    import glob
    runs = "RUNS"
    os.makedirs(runs, exist_ok=True)
    for f in glob.glob(runs + "/*"):
        try:
            with open(f"/proc/{os.path.basename(f)}/stat") as st, open(f"/proc/{os.path.basename(f)}/cmdline", "rb") as cl:
                alive = st.read().rsplit(")", 1)[1].split()[0] != "Z" and b"\\0run\\0" in cl.read()
        except OSError:
            alive = False
        if alive and os.path.basename(f) != str(os.getpid()):
            with open(runs + ".overlap", "a") as o:
                o.write(f"{f} {sys.argv[0]}\\n")
    open(f"{runs}/{os.getpid()}", "w").close()
def serve(port):
    sock = socket.socket()
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("127.0.0.1", port))
    sock.listen()
    while True:
        sock.accept()[0].close()
""".replace("RUNS", str(runs))
        def fake(path, code):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("#!/usr/bin/env python3\nimport json, os, socket, sys\n" + track + code)
            path.chmod(0o755)
            self.addCleanup(path.unlink, missing_ok=True)
        fake(TMP / "bin/sing-box", """
if sys.argv[1] == "version":
    print("sing-box version 1.14.10")
    sys.exit()
d = json.load(sys.stdin)
assert d["outbounds"][0].get("transport", {}).get("type") != "xhttp"
if sys.argv[1] == "run":
    track()
    serve(d["inbounds"][0]["listen_port"])
""")
        self.addCleanup(lambda: [call("delete", id=p["id"]) for p in status()["profiles"]])
        self.assertEqual((status()["version"], status()["xray"], status()["own"]), ("1.14.10", "", []))
        marker = "k" + os.urandom(16).hex()
        code, info = call("save", name="Office", type="v2ray", profile=f"trojan://{marker}@example.org:443")
        self.assertEqual(code, 200)
        office = info["active"]
        self.assertEqual(info["profiles"][0]["program"], "sing-box")

        # CON-433: an XHTTP link without Xray is saved, not in use, with no error; the route stays
        extra = json.dumps({"xPaddingBytes": "100-1000", "xmux": {"maxConcurrency": "16-32"}, "headers": {"X-Test": marker}, "sockopt": {"interface": "eth9"}})
        link = (f"vless://12345678-1234-1234-8234-123456789abc@xn--mnchen-3ya.example:2?encryption=none&security=reality&type=xhttp&mode=auto"
                f"&path=%2F{marker}&host=&fp=chrome&pbk={marker}&sid=0a1b&sni=www.example.com&spx=%2F{marker}"
                f"&extra={urllib.parse.quote(urllib.parse.quote(extra))}&x_padding_bytes=100-1000#%F0%9F%87%A9%F0%9F%87%AA")
        code, info = call("save", name="Berlin", type="v2ray", profile=link)
        self.assertEqual(code, 200, info)
        berlin = info["profiles"][-1]
        self.assertEqual((berlin["name"], berlin["kind"], berlin["program"], info["active"]), ("Berlin", "vless", "xray", office))
        # CON-432: a broken or too large `extra` is named, nothing is saved and none of it is shown
        for bad in ("%7Bbroken" + marker, "%5B1%5D", urllib.parse.quote(json.dumps({"xPaddingKey": marker * 1000}))):
            refused = fails("extra", "save", name="Bad", type="v2ray", profile=re.sub("&extra=[^&]*", "&extra=" + bad, link))
            self.assertNotIn(marker, str(refused))
        self.assertEqual(len(status()["profiles"]), 2)
        # Use, or an edit of the connection in use, never leaves the owner without a tunnel
        self.assertEqual(fails("need", "use", id=berlin["id"])["program"], "xray")
        self.assertEqual(fails("need", "save", id=office, name="Office", type="v2ray", profile=link)["program"], "xray")
        info = status()
        self.assertEqual((info["active"], info["profiles"][0]["kind"]), (office, "trojan"))
        self.assertFalse(XRAY.exists())  # never installed by itself
        self.assertEqual(call("remove", program="sing-box")[0], 400)  # CON-434: the copy on PATH is not the console's
        self.assertEqual(call("install", program="other")[0], 400)

        # CON-436: an Xray that is too old: the link is saved, not in use, and Use says to update; the route stays
        fake(XRAY, """
assert sys.argv[1:] == ["version"], sys.argv
print("Xray 26.3.27 (Xray, Penetrates Everything.) fake (go1.27 linux/amd64)")
""")
        self.assertEqual((status()["xray"], status().get("old")), ("26.3.27", ["xray"]))
        self.assertEqual(fails("old", "use", id=berlin["id"])["program"], "xray")
        self.assertEqual(fails("old", "save", id=office, name="Office", type="v2ray", profile=link)["program"], "xray")
        code, info = call("save", name="Later", type="v2ray", profile=link)
        self.assertEqual((code, info["active"], info["profiles"][-1]["name"]), (200, office, "Later"))
        self.assertEqual(call("delete", id=info["profiles"][-1]["id"])[0], 200)

        # CON-431: Xray takes sing-box's place, on the same loopback address
        proxy = self.codex_proxy("before xray")
        self.assertTrue(proxy)
        fake(XRAY, """
if sys.argv[1:] == ["version"]:
    print("Xray 26.11.9 (Xray, Penetrates Everything.) fake (go1.27 linux/amd64)")
    sys.exit()
assert sys.argv[1:] in (["run", "-c", "stdin:"], ["run", "-test", "-c", "stdin:"]), sys.argv
env = [k for k in os.environ if k.lower().startswith(("xray_", "xray.")) or k.lower().endswith("_proxy")]
d = json.load(sys.stdin)
print("Xray 26.11.9 (Xray, Penetrates Everything.) fake (go1.27 linux/amd64)")
settings = d["outbounds"][0]["settings"]
if "vnext" in settings or "servers" in settings:  # CON-435: as v26.12.22 answers
    print("Failed to start: main: failed to load config files: [stdin:] > The feature VLESS outbound \\"settings.vnext\\" has been removed")
    sys.exit(23)
if settings["address"] == "refused.example.org":
    print("Failed to start: main: failed to load config files: [stdin:] > infra/conf: Failed to build REALITY config. > infra/conf: invalid \\"password\\": "
          + d["outbounds"][0]["streamSettings"]["realitySettings"]["publicKey"] + " made up words" * 40 + " the end")
    sys.exit(23)
if "-test" in sys.argv:
    print("Configuration OK.")
    sys.exit()
track()
with open("SEEN", "a") as f:
    f.write(json.dumps({"argv": sys.argv[1:], "env": env, "config": d}) + "\\n")
serve(d["inbounds"][0]["port"])
""".replace("SEEN", str(seen)))
        self.assertEqual((status()["xray"], status()["old"], status()["own"]), ("26.11.9", [], ["xray"]))
        for _ in range(3):
            self.assertEqual(call("use", id=office)[0], 200)
            code, info = call("use", id=berlin["id"])
            self.assertEqual((code, info["active"]), (200, berlin["id"]))
        deadline = time.time() + 30
        while not seen.exists() and time.time() < deadline:
            time.sleep(0.2)
        time.sleep(1)
        row = json.loads(seen.read_text().splitlines()[-1])
        self.assertEqual((row["argv"], row["env"]), (["run", "-c", "stdin:"], []))
        config = row["config"]
        self.assertEqual([x["listen"] for x in config["inbounds"]], ["127.0.0.1"])
        self.assertEqual(config["log"]["access"], "none")
        self.assertEqual(config["routing"]["rules"][0]["domain"], ["domain:dalanet.ir", "domain:dalans.ir"])
        self.assertEqual(config["routing"]["rules"][0]["outboundTag"], "direct")
        stream = config["outbounds"][0]["streamSettings"]
        self.assertEqual((stream["network"], stream["security"], stream["realitySettings"]["spiderX"]), ("xhttp", "reality", "/" + marker))
        self.assertEqual(stream["xhttpSettings"], {"path": "/" + marker, "mode": "auto",
            "extra": {"xPaddingBytes": "100-1000", "xmux": {"maxConcurrency": "16-32"}, "headers": {"X-Test": marker}}})
        self.assertEqual(self.codex_proxy("on xray"), proxy)
        overlap = TMP / "engine-runs.overlap"
        self.assertFalse(overlap.exists(), overlap.read_text() if overlap.exists() else "")
        # CON-365: a refusal has no words of the program in the answer; they are whole in the log, cleaned
        refused = fails("refused", "save", name="No", type="v2ray", profile=link.replace("xn--mnchen-3ya.example", "refused.example.org"))
        self.assertEqual(refused, {"error": "net_refused", "detail": "", "program": "xray"})
        line = [x for x in call("log")[1]["lines"] if "xray refused the config" in x][-1]
        self.assertIn('invalid "password"', line)
        self.assertTrue(line.endswith("the end"), line)
        self.assertEqual(status()["active"], berlin["id"])

        # CON-434: Remove is refused in use, then keeps the connection; Use asks for the program again
        self.assertEqual(fails("inuse", "remove", program="xray")["program"], "xray")
        self.assertTrue(XRAY.exists())
        self.assertEqual(status()["active"], berlin["id"])
        self.assertEqual(call("use", id="")[1]["mode"], "off")
        code, info = call("remove", program="xray")
        self.assertEqual((code, info["xray"], info["own"], len(info["profiles"])), (200, "", [], 2))
        self.assertFalse(XRAY.exists())
        fails("need", "use", id=berlin["id"])
        self.assertEqual(call("remove", program="xray")[0], 400)
        # CON-363: every step is in the log, and nothing private
        text = "\n".join(call("log")[1]["lines"])
        for step in ("xray start type=vless host=xn***.example port=2 tls=reality transport=xhttp", "xray stopped by the console",
                     "left out 1 option", "xray removed", "sing-box start type=trojan"):
            self.assertIn(step, text)
        for place in (text, str(status()), (CONSOLE / "store").read_bytes().decode("latin1"), (TMP / "server.log").read_text()):
            self.assertNotIn(marker, place)
            self.assertNotIn("mnchen", place)

    def from_github(self, url):
        """(bytes, final address); a slow or failing GitHub gets a few more tries."""
        for wait in (2, 5, 15, 30, None):
            try:
                with urllib.request.urlopen(url, timeout=60) as r:
                    return r.read(), r.url
            except (OSError, http.client.HTTPException):
                if wait is None:
                    if os.environ.get("CI"):
                        raise
                    self.skipTest("GitHub is not reachable")
                time.sleep(wait)

    # Rules: CON-431, CON-432, CON-435
    def test_the_latest_real_xray_carries_a_reality_xhttp_connection(self):
        # the redirect names the latest stable release with no API limit; the release's own digest file checks the archive
        tag = self.from_github("https://github.com/XTLS/Xray-core/releases/latest")[1].rsplit("/", 1)[1]
        self.assertRegex(tag, r"^v\d+\.\d+\.\d+$")
        digest = self.from_github(f"https://github.com/XTLS/Xray-core/releases/download/{tag}/Xray-linux-64.zip.dgst")[0].decode()
        self.real_xray(tag, re.search(r"SHA2-256= ?([0-9a-f]{64})", digest)[1])

    # Rules: CON-431, CON-432, CON-435
    def test_the_oldest_real_xray_carries_a_reality_xhttp_connection(self):
        self.real_xray(XRAY_OLDEST, XRAY_OLDEST_SHA)

    def real_xray(self, tag, sha):
        print(f"real Xray {tag}", flush=True)
        archive = self.from_github(f"https://github.com/XTLS/Xray-core/releases/download/{tag}/Xray-linux-64.zip")[0]
        self.assertEqual(hashlib.sha256(archive).hexdigest(), sha)
        XRAY.parent.mkdir(parents=True, exist_ok=True)
        XRAY.write_bytes(zipfile.ZipFile(io.BytesIO(archive)).read("xray"))
        XRAY.chmod(0o500)
        self.addCleanup(XRAY.unlink, missing_ok=True)
        call, _, status = self.network()
        self.addCleanup(lambda: [call("delete", id=p["id"]) for p in status()["profiles"]])
        self.assertEqual((status()["xray"], status().get("old", [])), (tag[1:], []))
        # the console's config of a Reality link with every kind of XHTTP option passes the real program's own check
        key = base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")
        reality = {"serverName": "www.example.com", "fingerprint": "chrome", "publicKey": key, "shortId": "0a1b", "spiderX": "/"}
        extra = {"headers": {"X-Test": "1"}, "xPaddingBytes": "100-1000", "xPaddingObfsMode": True, "xPaddingKey": "x_pad", "xPaddingHeader": "X-Pad",
                 "xPaddingPlacement": "queryInHeader", "xPaddingMethod": "tokenish", "uplinkHTTPMethod": "POST", "sessionIDPlacement": "path", "seqPlacement": "path",
                 "noGRPCHeader": True, "scMaxEachPostBytes": 1000000, "scMinPostsIntervalMs": "10-50",
                 "xmux": {"maxConcurrency": "16-32", "hMaxRequestTimes": "600-900", "hMaxReusableSecs": "1800-3000", "hKeepAlivePeriod": 0},
                 "downloadSettings": {"address": "example.net", "port": 443, "network": "xhttp", "security": "reality", "realitySettings": reality, "xhttpSettings": {"path": "/down"}}}
        code, info = call("save", name="Reality", type="v2ray", profile="vless://12345678-1234-1234-8234-123456789abc@example.org:443?encryption=none"
                          f"&security=reality&type=xhttp&mode=auto&path=%2F&host=&fp=chrome&pbk={key}&sid=0a1b&sni=www.example.com&spx=%2F&extra="
                          + urllib.parse.quote(urllib.parse.quote(json.dumps(extra))))
        self.assertEqual(code, 200, (info, call("log")[1]["lines"][-5:]))
        self.assertEqual(info["active"], info["profiles"][-1]["id"])
        # CON-435: so do the other two kinds
        vmess = base64.b64encode(json.dumps({"v": "2", "add": "example.org", "port": "443", "id": "12345678-1234-1234-8234-123456789abc", "aid": "0",
                                             "scy": "auto", "net": "xhttp", "type": "none", "path": "/x", "tls": "tls", "sni": "www.example.com"}).encode()).decode()
        for kind, other in (("vmess", "vmess://" + vmess), ("trojan", "trojan://made-up@example.org:443?type=xhttp&path=%2Fx&sni=www.example.com")):
            code, info = call("save", name=kind, type="v2ray", profile=other)
            self.assertEqual((code, info.get("profiles", [{}])[-1].get("kind")), (200, kind), (info, call("log")[1]["lines"][-5:]))

        # a server on this computer: Claude and Codex's address -> console -> Xray -> VLESS, Reality and XHTTP -> server -> a local page
        class Page(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Length", "11")
                self.end_headers()
                self.wfile.write(b"through it!")
            def log_message(self, *a):
                pass
        page = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        threading.Thread(target=page.serve_forever, daemon=True).start()
        self.addCleanup(page.shutdown)
        with socket.socket() as spare:
            spare.bind(("127.0.0.1", 0))
            port = spare.getsockname()[1]
        user = "87654321-4321-4321-8321-cba987654321"
        # Reality borrows the handshake of a real TLS 1.3 site: here a local one. Its key pair is made for this run.
        def openssl(*args):
            return subprocess.run(["openssl", *args], check=True, capture_output=True, timeout=30).stdout
        files = Path(tempfile.mkdtemp(dir=TMP))
        openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=www.example.com",
                "-addext", "subjectAltName=DNS:www.example.com", "-keyout", str(files / "site.key"), "-out", str(files / "site.crt"))
        openssl("genpkey", "-algorithm", "X25519", "-outform", "DER", "-out", str(files / "x25519"))
        raw = lambda der: base64.urlsafe_b64encode(der[-32:]).decode().rstrip("=")
        private = raw((files / "x25519").read_bytes())
        public = raw(openssl("pkey", "-inform", "DER", "-in", str(files / "x25519"), "-pubout", "-outform", "DER"))
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.minimum_version = ssl.TLSVersion.TLSv1_3
        tls.set_alpn_protocols(["h2", "http/1.1"])
        tls.load_cert_chain(files / "site.crt", files / "site.key")
        site = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        site.handle_error = lambda *a: None  # Reality leaves its handshakes unfinished
        site.socket = tls.wrap_socket(site.socket, server_side=True, do_handshake_on_connect=False)
        threading.Thread(target=site.serve_forever, daemon=True).start()
        self.addCleanup(site.shutdown)
        server = subprocess.Popen([str(XRAY), "run", "-c", "stdin:"], stdin=subprocess.PIPE, stdout=open(TMP / "xray-server.log", "w"), stderr=subprocess.STDOUT,
                                  env={k: v for k, v in ENV.items() if not k.startswith("XRAY_")}, text=True)
        self.addCleanup(server.wait)
        self.addCleanup(server.kill)
        server.stdin.write(json.dumps({"log": {"loglevel": "info"},
            "inbounds": [{"listen": "127.0.0.1", "port": port, "protocol": "vless", "settings": {"clients": [{"id": user}], "decryption": "none"},
                          "streamSettings": {"network": "xhttp", "xhttpSettings": {"path": "/"}, "security": "reality",
                              "realitySettings": {"target": f"127.0.0.1:{site.server_address[1]}", "serverNames": ["www.example.com"], "privateKey": private, "shortIds": ["0a1b2c3d"]}}}],
            "outbounds": [{"protocol": "freedom", "settings": {"finalRules": [{"action": "allow"}]}}]}))
        server.stdin.close()
        code, info = call("save", name="Local", type="v2ray", profile=f"vless://{user}@127.0.0.1:{port}?encryption=none&security=reality&type=xhttp&mode=auto&host="
                          f"&path=%2F&fp=chrome&sni=www.example.com&pbk={public}&sid=0a1b2c3d&spx=%2Fmade-up&extra="
                          + urllib.parse.quote(urllib.parse.quote(json.dumps({"mode": "auto", "xPaddingBytes": "100-1000"}))) + "#Local")
        self.assertEqual(code, 200, (info, call("log")[1]["lines"][-5:]))
        host = self.codex_proxy(f"through the real xray {tag}").split("://")[1]
        body, deadline = b"", time.time() + 30
        while body != b"through it!" and time.time() < deadline:
            try:
                c = http.client.HTTPConnection(host, timeout=5)
                c.request("GET", f"http://127.0.0.1:{page.server_address[1]}/")
                body = c.getresponse().read()
                c.close()
            except (OSError, http.client.HTTPException):
                time.sleep(0.5)
        self.assertEqual(body, b"through it!", ((TMP / "xray-server.log").read_text()[-1500:], call("log")[1]["lines"][-15:]))
        self.assertIn("accepted", (TMP / "xray-server.log").read_text())

    # -- auth and page ---------------------------------------------------------------------------------------------
    # Rule: CON-25
    def test_needs_the_gateway_secret_cookie_and_csrf(self):
        self.assertEqual(self.req("GET", "/")[0], 401)
        self.assertEqual(self.req("GET", "/", {"X-Console-Auth": "wrong"})[0], 401)
        self.assertEqual(self.req("GET", "/api/state", self.gw())[0], 401)  # no cookie
        h, csrf = self.login()
        self.assertEqual(self.req("POST", "/api/settings", h, {})[0], 403)  # no csrf
        self.assertEqual(self.post("/api/settings", {}, h, csrf)[0], 200)
        self.assertEqual(self.req("GET", "/api/state", {**h, "Origin": "https://evil.example"})[0], 403)

    # Rule: CON-490
    def test_the_folder_list_needs_the_lock_gives_folder_names_only_and_keeps_denied_folders(self):
        top = TMP / "browse"
        for d in ("repo/.git", "plain", ".hidden"):
            (top / d).mkdir(parents=True, exist_ok=True)
        (top / "secret.txt").write_text("x")
        if not (top / "door").is_symlink():
            (top / "door").symlink_to(CONSOLE)

        def path(p):
            return "/api/folders?path=" + urllib.parse.quote(str(p))
        self.assertEqual(self.req("GET", path(top))[0], 401)
        self.assertEqual(self.req("GET", path(top), self.gw())[0], 401)  # no cookie
        h, _ = self.login()
        self.assertEqual(self.req("GET", path(top), {**h, "Origin": "https://evil.example"})[0], 403)
        status, _, body = self.req("GET", path(top), h)
        self.assertEqual(status, 200, body[:300])
        got = json.loads(body)
        self.assertEqual(got["folders"], [{"name": "plain", "git": False}, {"name": "repo", "git": True}])
        self.assertNotIn("secret.txt", json.dumps(got))
        self.assertEqual((got["choose"], got["cut"], got["max"]), (True, False, 500))
        for denied in (CONSOLE, top / "door", top / "plain/../door"):
            got = json.loads(self.req("GET", path(denied), h)[2])
            self.assertEqual((got["why"], got["folders"], got["choose"]), ("denied", [], False), denied)
        home = json.loads(self.req("GET", "/api/folders", h)[2])
        self.assertEqual((home["why"], Path(home["path"])), ("", HOME.resolve()))
        self.assertEqual(home["roots"], ["/"])

    # Rule: CON-199
    def test_a_second_page_load_keeps_the_csrf_token_and_two_photos_go_up(self):
        h, csrf = self.login()
        # the thread pane (an iframe of the page) or a second tab loads the page again with the same cookie
        status, r, _ = self.req("GET", "/", h)
        self.assertEqual(status, 200)
        h2 = {**self.gw(), "Cookie": r.getheader("Set-Cookie").split(";")[0]}
        self.assertEqual(json.loads(self.req("GET", "/api/state", h2)[2])["csrf"], csrf)
        png = b"\x89PNG\r\n\x1a\n" + b"\0" * 64
        out = []
        def put(i):
            out.append(self.req("POST", f"/api/upload?name=p{i}.png", {**h2, "X-CSRF": csrf}, png)[0])
        ts = [threading.Thread(target=put, args=(i,)) for i in range(2)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(out, [200, 200])

    # Rule: CON-199
    def test_a_refused_upload_is_read_first_so_the_answer_arrives(self):
        h, _ = self.login()
        big = b"\0" * (4 * 1024 * 1024)  # a refusal that left this unread reset the line: the relay showed HTTP 502
        status, _, data = self.req("POST", "/api/upload?name=x.png", {**h, "X-CSRF": "wrong"}, big)
        self.assertEqual(status, 403)
        self.assertIn(b"bad csrf token", data)

    # Rule: CON-25
    def test_headers_csp_and_one_request_per_connection(self):
        _, r, body = self.req("GET", "/", self.gw())
        self.assertIn("script-src 'self'", r.getheader("Content-Security-Policy"))
        self.assertEqual(r.getheader("Connection"), "close")
        self.assertEqual(r.getheader("X-Content-Type-Options"), "nosniff")
        self.assertIn("HttpOnly; SameSite=Strict", r.getheader("Set-Cookie"))
        self.assertIn(b'<link rel="manifest" href="data:application/manifest+json,', body)
        self.assertNotIn(b"{{", body)

    # Rule: CON-83
    def test_manifest_has_a_maskable_icon(self):
        body = self.req("GET", "/", self.gw())[2].decode()
        uri = html.unescape(re.search(r'<link rel="manifest" href="([^"]+)"', body).group(1))
        m = json.loads(urllib.parse.unquote(uri.split(",", 1)[1]))
        masks = [i for i in m["icons"] if "maskable" in i["purpose"].split()]
        self.assertEqual(len(masks), 1, m["icons"])
        self.assertEqual((masks[0]["purpose"], masks[0]["sizes"], masks[0]["type"]), ("maskable", "512x512", "image/png"))
        png = base64.b64decode(masks[0]["src"].split(",", 1)[1])
        self.assertEqual(struct.unpack(">II", png[16:24]), (512, 512))
        self.assertEqual(png[25], 2)  # RGB: no clear pixels
        idat, i = b"", 8
        while i < len(png):
            n, kind = struct.unpack(">I4s", png[i:i + 8])
            if kind == b"IDAT": idat += png[i + 8:i + 8 + n]
            i += 12 + n
        self.assertEqual("#" + zlib.decompress(idat)[1:4].hex(), m["background_color"])  # first pixel = ground

    # Rule: CON-549
    def test_only_the_speech_worker_may_run_webassembly(self):
        h, _ = self.login()
        for path in ("/", "/static/speech.js", "/static/speech-mic.js", "/static/app.js", "/sw.js", "/api/state", "/api/speech", "/static/nope.js"):
            policy = self.req("GET", path, h)[1].getheader("Content-Security-Policy")
            self.assertIn("script-src 'self';", policy, path)
            self.assertNotIn("unsafe-eval", policy, path)
        status, r, _ = self.req("GET", "/static/speech-worker.js", h)
        self.assertEqual(status, 200)
        self.assertEqual(r.headers.get_all("Content-Security-Policy"),
                         ["default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'"])
        self.assertEqual(self.req("GET", "/static/speech-worker.js")[0], 401)

    # Rule: CON-546 CON-26
    def test_the_speech_files_need_the_lock_and_no_request_chooses_a_file(self):
        self.assertEqual(self.req("GET", "/")[0], 401)
        for path in ("/api/speech", "/api/speech/file?id=model"):
            for bad in (None, {"X-Console-Auth": "wrong"}, self.gw()):  # the last one has no cookie
                self.assertEqual(self.req("GET", path, bad)[0], 401, path)
        h, csrf = self.login()
        self.assertEqual(self.req("GET", "/api/speech/file?id=model", {**h, "Origin": "https://evil.example"})[0], 403)
        self.assertEqual(self.req("POST", "/api/speech", None, {})[0], 401)
        self.assertEqual(self.req("POST", "/api/speech", h, {})[0], 403)  # no csrf: nothing is downloaded
        status, _, body = self.req("GET", "/api/speech", h)
        self.assertEqual(status, 200, body[:300])
        state = json.loads(body)
        self.assertEqual((state["state"], state["lang"], sorted(state["files"])), ("none", "fa", ["model", "plain", "relaxed", "vad"]))
        self.assertNotIn("http", body.decode())  # no address, and none can be given
        folder = CONSOLE / "speech"
        self.assertFalse(folder.exists())
        folder.mkdir()
        name = "aaec798b1752cac92070a21f76ade1eb5773d118990345006f92891978a81514"  # the model's: a file with this name but other bytes
        try:
            (folder / name).write_bytes(b"not the model")
            for word in ("model", "plain", "", name, "../key", "..%2Fkey", "%2Fetc%2Fpasswd", str(CONSOLE / "key"), "https://evil.example/x"):
                self.assertEqual(self.req("GET", "/api/speech/file?id=" + word, h)[0], 404, word)
            self.assertFalse((folder / name).exists())  # the wrong file is gone
        finally:
            shutil.rmtree(folder)

    # Rule: CON-487
    def test_the_list_of_changes_is_in_the_program(self):
        code, _, body = self.req("GET", "/static/changelog.json", self.gw())
        self.assertEqual(code, 200)
        versions = [c.get("version") for c in json.loads(body)]
        self.assertIn("2.230.0", versions)
        self.assertIn("2.0.0", versions)

    # Rule: CON-25
    def test_static_files_and_traversal(self):
        self.assertEqual(self.req("GET", "/static/app.js", self.gw())[0], 200)
        for bad in ("/static/../store", "/static/%2e%2e/key", "/static/../../etc/passwd", "/static/index.html", "/static/nope.js"):
            self.assertEqual(self.req("GET", bad, self.gw())[0], 404, bad)

    # Rule: CON-80
    def test_sign_out_ends_the_cookie(self):
        h, csrf = self.login()
        status, r, data = self.req("POST", "/api/logout", {**h, "X-CSRF": csrf, "Content-Type": "application/json"}, {})
        self.assertEqual(status, 200)
        cookie = r.getheader("Set-Cookie")
        self.assertTrue(cookie.startswith("ac_session=;"), cookie)
        self.assertIn("Max-Age=0", cookie)
        self.assertIn("HttpOnly", cookie)
        self.assertEqual(json.loads(data)["next"], "./")  # behind another gateway: load the page again
        self.assertEqual(self.req("POST", "/api/logout", h, {})[0], 403)  # no csrf: refused like any POST

    def test_build_matches_the_page(self):
        h, _ = self.login()
        _, _, page = self.req("GET", "/", self.gw())
        build = json.loads(self.req("GET", "/api/build", h)[2])["build"]
        self.assertIn(f'<meta name="build" content="{build}">'.encode(), page)

    # Rule: CON-629 CON-38
    def test_the_page_and_its_files_are_sent_compressed(self):
        plain = packed = 0
        h = {**self.gw(), "Accept-Encoding": "gzip, deflate, br"}
        listed = json.loads(self.req("GET", "/static/files.json", self.gw())[2])["files"]
        for path in ["/", *("/static/" + name for name in listed)]:
            full = self.req("GET", path, self.gw())
            status, r, body = self.req("GET", path, h)
            self.assertEqual((status, full[1].getheader("Content-Encoding")), (200, None), path)
            self.assertEqual(r.getheader("Vary"), "Accept-Encoding", path)
            self.assertEqual(r.getheader("Cache-Control"), "no-store" if path == "/" else "no-cache", path)
            if path.endswith(".woff2"):
                self.assertIsNone(r.getheader("Content-Encoding"), path)
                self.assertEqual(body, full[2], path)
                continue
            self.assertEqual(r.getheader("Content-Encoding"), "gzip", path)
            self.assertEqual(gzip.decompress(body), full[2], path)
            self.assertEqual(r.getheader("Content-Security-Policy"), full[1].getheader("Content-Security-Policy"), path)
            if path != "/":
                plain, packed = plain + len(full[2]), packed + len(body)
        fonts = sum(f["size"] for name, f in listed.items() if name.endswith(".woff2"))
        print(f"\nCON-629: the text files: {plain} bytes, compressed {packed}; the fonts: {fonts}; the page: {len(self.req('GET', '/', self.gw())[2])}, compressed {len(self.req('GET', '/', h)[2])}")
        self.assertLess(packed * 3, plain)

    # Rule: CON-629 CON-626
    def test_the_list_names_the_files_of_the_build(self):
        status, r, body = self.req("GET", "/static/files.json", self.gw())
        self.assertEqual((status, r.getheader("Content-Type")), (200, "application/json; charset=utf-8"))
        listed = json.loads(body)
        page = self.req("GET", "/", self.gw())[2].decode()
        self.assertIn(f'<meta name="build" content="{listed["build"]}">', page)
        for name, want in listed["files"].items():
            data = self.req("GET", "/static/" + name, self.gw())[2]
            self.assertEqual((len(data), hashlib.sha256(data).hexdigest()), (want["size"], want["v"]), name)
        asked = {m.split("?")[0] for m in re.findall(r'(?:src|href)="static/([^"]+)"', page)}
        self.assertLessEqual(asked, set(listed["files"]))
        self.assertLessEqual({"fonts/Vazirmatn.woff2", "speech-worker.js", "speech-mic.js", "vendor/jsQR.js"}, set(listed["files"]))
        self.assertNotIn("sw.js", listed["files"])

    # Rule: CON-629 CON-26 CON-85
    def test_a_kept_file_gets_304_and_never_without_the_lock(self):
        _, r, _ = self.req("GET", "/static/app.js", self.gw())
        tag = r.getheader("ETag")
        status, r, body = self.req("GET", "/static/app.js", {**self.gw(), "If-None-Match": tag, "Accept-Encoding": "gzip"})
        self.assertEqual((status, body, r.getheader("ETag")), (304, b"", tag))
        self.assertEqual(self.req("GET", "/static/app.css", {**self.gw(), "If-None-Match": tag})[0], 200)
        for path in ("/static/app.js", "/static/files.json", "/static/nope.js", "/sw.js", "/"):
            for bad in ({}, {"X-Console-Auth": "wrong"}):
                status, r, body = self.req("GET", path, {**bad, "If-None-Match": tag, "Accept-Encoding": "gzip"})
                self.assertEqual((status, r.getheader("ETag"), r.getheader("Set-Cookie")), (401, None, None), path)

    # Rule: CON-19
    def test_page_turns_the_shell_off_and_on_but_cannot_set_the_url(self):
        self.assertEqual(self.post("/api/settings", {"public_url": "https://x.example"})[0], 403)
        h, _ = self.login()
        self.assertTrue(json.loads(self.req("GET", "/api/state", h)[2])["shell_enabled"])  # on after install
        try:
            code, body = self.post("/api/settings", {"shell_enabled": False})
            self.assertEqual(code, 200)
            self.assertFalse(body["shell_enabled"])
            code, body = self.post("/api/settings", {"shell_enabled": True})
            self.assertEqual(code, 200)
            self.assertTrue(body["shell_enabled"])
        finally:
            cli("shell", "on")

    # -- storage ----------------------------------------------------------------------------------------------------
    # Rule: CON-03 CON-04
    def test_one_folder_sealed_and_private(self):
        self.post("/api/accounts/add", {"name": "work2", "token": TOKEN})
        self.assertEqual(stat.S_IMODE(CONSOLE.stat().st_mode), 0o700)
        for f in ("store", "key", "audit.sealed"):
            self.assertEqual(stat.S_IMODE((CONSOLE / f).stat().st_mode), 0o600, f)
        for f in CONSOLE.rglob("*"):
            if f.is_file():
                raw = f.read_bytes()
                self.assertNotIn(TOKEN[-20:].encode(), raw, f)
                self.assertNotIn(self.secret.encode(), raw, f)
                self.assertNotIn(b'"event"', raw, f)  # the audit log is sealed too
        self.assertFalse(list(CONSOLE.glob("*.tmp")))

    # Rule: CON-04
    def test_store_opens_only_with_its_key(self):
        alt = TMP / "alt"
        env = {**ENV, "DALAN_CONSOLE_HOME": str(alt)}
        subprocess.run([*CMD, "init"], env=env, capture_output=True, check=True)
        (alt / "key").unlink()
        r = subprocess.run([*CMD, "info"], env=env, capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("key is gone", r.stderr)

    # Rule: CON-07
    def test_audit_is_readable_by_the_cli_and_scrubbed(self):
        self.post("/api/accounts/add", {"name": "audited", "token": TOKEN})
        out = cli("audit", "200")[1]
        self.assertIn('"account_added"', out)
        self.assertNotIn(TOKEN, out)
        h, _ = self.login()
        self.assertFalse(TOKEN.encode() in self.req("GET", "/api/audit?n=500", h)[2])

    # Rule: CON-483
    def test_activity_log_pages_read_older_and_new_entries(self):
        h, _ = self.login()

        def page(**query):
            status, _, body = self.req("GET", "/api/audit/page?" + urllib.parse.urlencode(query), h)
            self.assertEqual(status, 200)
            return json.loads(body)

        latest = page(n=1)
        self.assertEqual([e["event"] for e in latest["entries"]], ["login"])
        self.assertTrue(latest["before"])
        older = page(n=1, before=latest["before"])
        self.assertEqual(len(older["entries"]), 1)
        self.assertNotEqual(older["after"], latest["after"])
        cursor = older["before"]
        while cursor:
            batch = page(n=50000, before=cursor)
            self.assertLessEqual(len(batch["entries"]), 100)
            self.assertNotEqual(batch["before"], cursor)
            cursor = batch["before"]

        self.login()
        fresh = page(n=1, after=latest["after"])
        self.assertEqual([e["event"] for e in fresh["entries"]], ["login"])
        self.assertEqual(page(n=1, after=fresh["after"])["entries"], [])

    # Rule: CON-484
    def test_activity_log_clear_requires_owner_origin_and_csrf_and_records_the_clear(self):
        h, csrf = self.login()
        origin = f"http://127.0.0.1:{self.port}"
        path = "/api/audit/clear"
        valid = {**h, "Origin": origin, "X-CSRF": csrf, "Content-Type": "application/json"}
        self.assertEqual(self.req("POST", path, {**valid, "Cookie": ""}, {})[0], 401)
        self.assertEqual(self.req("POST", path, {**valid, "Origin": "https://evil.example"}, {})[0], 403)
        self.assertEqual(self.req("POST", path, {**valid, "X-CSRF": ""}, {})[0], 403)
        self.assertEqual(self.req("POST", path, {**valid, "Origin": ""}, {})[0], 403)
        self.assertTrue(any(e["event"] == "login" for e in json.loads(self.req("GET", "/api/audit", h)[2])))

        # A failed atomic write must leave the entire old file readable.
        blocked = CONSOLE / f"audit.sealed.{self.srv.pid}.tmp"
        blocked.mkdir()
        try:
            original = (CONSOLE / "audit.sealed").read_bytes()
            self.assertEqual(self.req("POST", path, valid, {})[0], 500)
            self.assertTrue(original == (CONSOLE / "audit.sealed").read_bytes())
        finally:
            blocked.rmdir()

        old = json.loads(self.req("GET", "/api/audit/page?n=1", h)[2])
        self.assertEqual(self.req("POST", path, valid, {"user": "someone else"})[0], 200)
        code, out = cli("audit", "200")
        self.assertEqual(code, 0)
        lines = [json.loads(line) for line in out.splitlines()]
        self.assertEqual([(e["event"], e["user"]) for e in lines], [("audit_cleared", "owner")])
        self.assertRegex(lines[0]["t"], r"^\d{4}-\d{2}-\d{2}T")
        sealed = CONSOLE / "audit.sealed"
        self.assertEqual(stat.S_IMODE(sealed.stat().st_mode), 0o600)
        self.assertNotIn(b"audit_cleared", sealed.read_bytes())
        for direction in ("before", "after"):
            query = urllib.parse.urlencode({direction: old[direction]})
            page = json.loads(self.req("GET", "/api/audit/page?" + query, h)[2])
            self.assertTrue(page["reset"])
            self.assertEqual(page["entries"], lines)
        self.login()
        self.assertEqual([e["event"] for e in json.loads(self.req("GET", "/api/audit", h)[2])],
                         ["audit_cleared", "login"])

    # Rule: CON-484
    def test_activity_log_clear_keeps_the_lines_written_at_the_same_moment(self):
        h, csrf = self.login()
        valid = {**h, "Origin": f"http://127.0.0.1:{self.port}", "X-CSRF": csrf, "Content-Type": "application/json"}
        stop, started, failed = threading.Event(), {}, []

        def server(name):  # lines of the server, each with its own name
            i = 0
            while not stop.is_set() or i < 5:
                tag, at = f"writer-{name}-{i}", time.monotonic()
                if self.req("GET", "/", {**self.gw(), "User-Agent": tag})[0] != 200:
                    failed.append(tag)
                started[tag] = at
                i += 1
                time.sleep(0.005)

        def program():  # lines of another process
            while not stop.is_set():
                if cli("enable")[0] != 0:
                    failed.append("cli")

        writers = [threading.Thread(target=server, args=(n,)) for n in range(3)] + [threading.Thread(target=program)]
        for w in writers:
            w.start()
        try:
            for _ in range(15):
                self.assertEqual(self.req("POST", "/api/audit/clear", valid, {})[0], 200)
                time.sleep(0.05)
            cleared = time.monotonic()
            time.sleep(0.3)
        finally:
            stop.set()
            for w in writers:
                w.join(60)
        self.assertEqual(failed, [])
        code, out = cli("audit", "1000")
        self.assertEqual(code, 0)
        lines = [json.loads(line) for line in out.splitlines()]
        self.assertEqual([i for i, e in enumerate(lines) if e["event"] == "audit_cleared"], [0])
        raw = (CONSOLE / "audit.sealed").read_bytes()
        self.assertEqual(raw.count(b"\n"), len(lines))  # no cut or mixed line
        kept = [e.get("ua") for e in lines]
        after = [tag for tag, at in started.items() if at > cleared]
        self.assertTrue(after)
        self.assertEqual([tag for tag in after if kept.count(tag) != 1], [])
        self.assertEqual(list(CONSOLE.glob("audit.sealed.*.tmp")), [])

    # -- accounts and settings ------------------------------------------------------------------------------------------
    def test_accounts_never_show_a_token(self):
        _, st = self.post("/api/accounts/add", {"name": "personal", "token": TOKEN + "\n"})
        self.assertIn("personal", [a["name"] for a in st["accounts"]])
        self.assertNotIn(TOKEN, json.dumps(st))
        self.assertEqual(self.post("/api/accounts/add", {"name": "bad", "token": "nope"})[0], 400)
        self.assertIn("personal", cli("accounts", "list")[1])
        _, st = self.post("/api/accounts/remove", {"name": "personal"})
        self.assertNotIn("personal", [a["name"] for a in st["accounts"]])

    def test_default_account_never_writes_claude_settings(self):
        self.post("/api/accounts/add", {"name": "acct", "token": TOKEN})
        status, st = self.post("/api/settings", {"default_account": "acct"})
        self.assertEqual((status, st["default_account"]), (200, "acct"))
        self.assertEqual(USER_SETTINGS.read_bytes(), self.settings_before)
        self.assertFalse(list((HOME / ".claude").glob("*bak*")))
        self.post("/api/settings", {"default_account": "pc"})
        self.assertEqual(self.post("/api/settings", {"default_account": "ghost"})[0], 400)

    # Rule: CON-17
    def test_projects(self):
        status, st = self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)]}, {"name": "out", "folders": [str(OUTSIDE)]}]})
        self.assertEqual(status, 200)
        self.assertEqual([p["name"] for p in st["projects"]], ["work", "out"])
        self.assertEqual(self.post("/api/settings", {"projects": [{"name": "x", "folders": ["/nope"]}]})[0], 400)
        self.assertEqual(self.post("/api/settings", {"projects": [{"name": "w", "folders": ["/"]}]})[0], 400)
        self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)]}]})

    # Rule: CON-72
    def test_project_icon(self):
        code, out = cli("projects", "icon", "work", "bot", "violet")
        self.assertEqual(code, 0, out)
        self.assertIn("[bot violet]", out)
        st = json.loads(self.req("GET", "/api/state", self.login()[0])[2])
        work = next(p for p in st["projects"] if p["name"] == "work")
        self.assertEqual((work["icon"], work["color"]), ("bot", "violet"))
        self.assertNotEqual(cli("projects", "icon", "work", "ghost")[0], 0)  # not in the list: nothing changes
        self.assertNotEqual(cli("projects", "icon", "work", "bot", "black")[0], 0)
        self.assertNotEqual(cli("projects", "icon", "nope", "bot")[0], 0)
        self.assertIn("[bot violet]", cli("projects", "list")[1])
        # the page keeps them, and refuses a bad one
        status, st = self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)], "icon": "monitor", "color": "green"}]})
        self.assertEqual(status, 200)
        self.assertEqual((st["projects"][0]["icon"], st["projects"][0]["color"]), ("monitor", "green"))
        self.assertEqual(self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)], "icon": "<svg>"}]})[0], 400)
        self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)]}]})  # back to no pick
        self.assertEqual(json.loads(self.req("GET", "/api/state", self.login()[0])[2])["projects"][0]["icon"], "")

    # Rule: CON-165
    def test_project_pin_archive(self):
        status, st = self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)], "pinned": True},
                                                              {"name": "out", "folders": [str(OUTSIDE)], "archived": True}]})
        self.assertEqual(status, 200)
        got = {p["name"]: (p.get("pinned", False), p.get("archived", False)) for p in st["projects"]}
        self.assertEqual(got, {"work": (True, False), "out": (False, True)})
        st = json.loads(self.req("GET", "/api/state", self.login()[0])[2])  # kept by the console, for every device
        self.assertEqual({p["name"]: (p.get("pinned", False), p.get("archived", False)) for p in st["projects"]}, got)
        self.assertIn(str(OUTSIDE), [f for p in st["projects"] for f in p["folders"]])  # archived keeps its folders
        self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)]}]})

    # Rule: CON-168
    def test_project_settings(self):
        work = {"name": "work", "folders": [str(WORK)]}
        status, st = self.post("/api/settings", {"projects": [{**work, "goal": "Ship the shop", "instructions": "Write tests first.",
                                                               "main_model": "claude-opus-5-5", "thread_model": "opus", "auto_resume": False}]})
        self.assertEqual(status, 200)
        p = st["projects"][0]
        self.assertEqual((p["goal"], p["instructions"], p.get("main_model"), p.get("thread_model"), p["auto_resume"]),
                         ("Ship the shop", "Write tests first.", None, None, False))  # CON-121: a project has no model of its own
        self.assertEqual(self.post("/api/settings", {"projects": [{**work, "instructions": "x" * 16001}]})[0], 400)
        self.assertEqual(self.post("/api/settings", {"projects": [{**work, "goal": "x" * 8001}]})[0], 400)
        # every Claude of the project hears its goal and instructions
        (TMP / "fake.log").write_text("")
        s, h, csrf = self.chat(project="work", account="pc")
        s.until(lambda e: e.get("t") == "state")
        end = time.time() + 10
        while not [x for x in fake_log() if "argv" in x] and time.time() < end:
            time.sleep(0.05)
        argv = [x for x in fake_log() if "argv" in x][-1]["argv"]
        prompt = argv[argv.index("--append-system-prompt") + 1]
        self.assertIn("Ship the shop", prompt)
        self.assertIn("Write tests first.", prompt)
        s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # its usage: its sessions with their tokens; an unknown project is not found
        status, _, body = self.req("GET", "/api/projects/usage?project=work", h)
        self.assertEqual(status, 200)
        u = json.loads(body)
        self.assertEqual((u["project"], u["days"]), ("work", 90))
        self.assertTrue(all("tokens" in r and "thread" in r for r in u["rows"]))
        self.assertEqual(self.req("GET", "/api/projects/usage?project=nope", h)[0], 404)
        # a new name reaches its memory rules; a taken name is refused
        cli("memory", "add", "--project", "work", "renamed rule")
        self.assertEqual(self.post("/api/projects/rename", {"from": "work", "to": "shop"}, h, csrf)[0], 200)
        st = json.loads(self.req("GET", "/api/state", h)[2])
        self.assertEqual([x["name"] for x in st["projects"]], ["shop"])
        items = json.loads(cli("memory", "list", "--json")[1])["items"]
        self.assertIn("shop", [i["project"] for i in items if i["text"] == "renamed rule"])
        self.assertEqual(self.post("/api/projects/rename", {"from": "nope", "to": "x"}, h, csrf)[0], 409)
        self.post("/api/projects/rename", {"from": "shop", "to": "work"}, h, csrf)
        for i in json.loads(cli("memory", "list", "--json")[1])["items"]:
            if i["text"] == "renamed rule":
                cli("memory", "remove", i["id"])
        self.post("/api/settings", {"projects": [work]})

    # Rule: CON-01
    def test_cli(self):
        self.assertEqual(set(json.loads(cli("info", "--json")[1])), {"enabled", "url", "shell", "local", "secret_set"})
        self.assertNotEqual(cli("accounts", "import")[0], 0)
        self.assertIn("work:", cli("projects", "list")[1])

    # -- sessions ---------------------------------------------------------------------------------------------------
    def test_sessions_and_history(self):
        h, _ = self.login()
        all_ = {s["id"]: s for s in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertTrue(all_[SID]["allowed"])
        self.assertFalse(all_[SID_OUT]["allowed"])
        self.assertEqual(all_[SID]["project"], "work")
        hist = json.loads(self.req("GET", f"/api/history?sid={SID}", h)[2])["items"]
        self.assertEqual([i["kind"] for i in hist], ["user", "assistant", "tool", "result"])
        self.assertEqual(self.req("GET", f"/api/history?sid={SID_OUT}", h)[0], 403)

    def test_pin_a_session(self):
        """CON-156: a pinned session is marked in the list for every device; unpin takes it off; a bad id is refused."""
        sid = "adadadad-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "to pin")
        h, csrf = self.login()
        self.assertEqual(self.post("/api/sessions/pin", {"sid": sid, "pinned": True}, h, csrf)[0], 200)
        s = {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertTrue(s[sid]["pinned"])
        self.assertFalse(s[SID]["pinned"])
        self.assertEqual(self.post("/api/sessions/pin", {"sid": sid, "pinned": False}, h, csrf)[0], 200)
        s = {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertFalse(s[sid]["pinned"])
        self.assertEqual(self.post("/api/sessions/pin", {"sid": "../x", "pinned": True}, h, csrf)[0], 400)

    def test_archive_and_remove(self):
        sid = "abababab-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "to remove")
        self.assertEqual(self.post("/api/sessions/archive", {"sid": sid, "archived": True})[0], 200)
        h, csrf = self.login()
        s = {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertTrue(s[sid]["archived"])
        self.assertEqual(self.post("/api/sessions/remove", {"sid": sid}, h, csrf)[0], 200)
        self.assertFalse(list((TMP / "projects").rglob(f"{sid}.jsonl")))
        self.assertEqual(self.post("/api/sessions/remove", {"sid": SID_OUT}, h, csrf)[0], 409)
        # CON-111: a stale page can not delete a session that is back in the list
        back = "acacacac-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(back, WORK, "back in the list")
        status, r = self.post("/api/sessions/remove", {"sid": back}, h, csrf)
        self.assertEqual(status, 409)
        self.assertTrue(list((TMP / "projects").rglob(f"{back}.jsonl")))

    # Rule: CON-107
    # Rule: CON-110
    def test_session_list_says_who_answers_and_where_it_was_made(self):
        old, ext, codex = "a0a0a0a0-bbbb-cccc-dddd-eeeeeeeeeeee", "a1a1a1a1-bbbb-cccc-dddd-eeeeeeeeeeee", "a2a2a2a2-bbbb-cccc-dddd-eeeeeeeeeeee"
        h, csrf = self.login()
        self.req("GET", "/api/sessions", h)  # the records begin by now
        stamp = lambda: datetime.now().astimezone().isoformat()
        for sid in (old, ext, codex): transcript(sid, WORK, "who answers")
        for sid, when in ((ext, stamp()), (codex, stamp()), (old, "2020-01-01T00:00:00Z")):
            f = next((TMP / "projects").rglob(f"{sid}.jsonl"))
            rows = f.read_text().splitlines()
            rows[0] = json.dumps({**json.loads(rows[0]), "timestamp": when}, ensure_ascii=False)
            f.write_text("\n".join(rows) + "\n" + json.dumps({"type": "assistant", "cwd": str(WORK), "message": {"model": "claude-opus-5-5", "content": []}}) + "\n")
        listed = lambda: {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        s = listed()
        self.assertEqual((s[ext]["origin"], s[old]["origin"]), ("external", "unknown"))  # never guessed from age
        self.assertEqual((s[ext]["provider"], s[ext]["ai_model"], s[ext]["ai_account"]), ("claude", "claude-opus-5-5", None))  # no default account
        self.assertNotIn("stamped", s[ext])
        # a Codex session the console drove: its own model and Codex account
        c, _, _ = self.chat(sid=codex, account="pc")
        c.until(lambda e: e.get("t") == "state")
        c.send({"t": "config", "engine": "codex", "model": "gpt-5", "effort": "default", "mode": "default"})
        c.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        c.send({"t": "send", "text": "hi codex"})
        c.until(lambda e: e.get("t") == "done")
        self.assertEqual((listed()[codex]["provider"], listed()[codex]["ai_model"]), ("codex", "gpt-5"))
        self.back_to_claude(c)
        c.send({"t": "close"}); c.close(); time.sleep(0.3)
        self.assertEqual((listed()[codex]["provider"], listed()[codex]["ai_model"]), ("claude", "claude-opus-5-5"))
        # a session this console makes is "dalan"
        n, _, _ = self.chat(cwd=str(WORK), account="pc")
        n.until(lambda e: e.get("t") == "state")
        n.send({"t": "send", "text": "calm"})
        ev, _ = n.until(lambda e: e.get("t") == "init" and e.get("sid"))
        n.until(lambda e: e.get("t") == "done")
        transcript(ev["sid"], WORK, "made here")
        self.assertEqual(listed()[ev["sid"]]["origin"], "dalan")
        n.send({"t": "close"}); n.close(); time.sleep(0.3)

    # Rule: CON-112
    def test_an_archived_session_comes_back_only_on_an_own_message(self):
        sid = "adadadad-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "archived and read")
        h, csrf = self.login()
        self.assertEqual(self.post("/api/sessions/archive", {"sid": sid, "archived": True}, h, csrf)[0], 200)
        archived = lambda: {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}[sid]["archived"]
        s, _, _ = self.chat(sid=sid, account="pc")
        s.until(lambda e: e.get("t") == "state")
        self.assertTrue(archived())                           # opened and read: still archived
        s.send({"t": "send", "text": "   "})                  # nothing to send
        s.send({"t": "send", "text": "with a photo", "images": ["/api/image/gone"]})  # refused: the photo expired
        s.until(lambda e: e.get("t") == "error" and "photo" in e.get("text", ""))
        self.assertTrue(archived())
        s.send({"t": "send", "text": "calm"})                 # the owner's own message, taken
        s.until(lambda e: e.get("t") == "done")
        self.assertFalse(archived())
        self.assertTrue(list((TMP / "projects").rglob(f"{sid}.jsonl")))  # the same session, its history kept
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-113
    def test_a_send_is_acked_and_one_id_is_taken_once(self):
        s, _, _ = self.chat(cwd=str(WORK), account="pc")
        s.until(lambda e: e.get("t") == "state")
        (TMP / "fake.log").write_text("")
        s.send({"t": "send", "id": "m1", "text": "plain once only"})
        ack, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "m1")
        self.assertTrue(ack["ok"])
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "send", "id": "m1", "text": "plain once only"})   # the page did not hear the ack and sends it again
        again, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "m1")
        self.assertTrue(again["ok"])
        said = [x for x in fake_log() if x.get("type") == "user" and "once only" in json.dumps(x.get("message"))]
        self.assertEqual(len(said), 1, said)
        # refused: the photo expired; the ack says so and the error says why
        s.send({"t": "send", "id": "m2", "text": "with a photo", "images": ["/api/image/gone"]})
        no, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "m2")
        self.assertFalse(no["ok"])
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-113 CON-317
    def test_a_taken_id_is_known_after_its_chat_closed_and_after_a_restart(self):
        for engine, sid in (("claude", "abababab-4920-cccc-dddd-eeeeeeeeeeee"), ("codex", None)):
            with self.subTest(engine=engine):
                one, count = f"once-{engine}", lambda: sum("only this one" in str(x.get("prompt") or x.get("message")) for x in (codex_log() if engine == "codex" else fake_log()))
                for log in ("fake.log", "codex.log"):
                    (TMP / log).write_text("")
                if sid:
                    transcript(sid, WORK, "start")
                    s, h, _ = self.chat(sid=sid, account="pc")
                else:
                    s, h, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc")
                s.until(lambda e: e.get("t") == "state")
                s.send({"t": "send", "id": one, "text": "plain keep me, only this one"})
                _, seen = s.until(lambda e: e.get("t") == "done")
                acks = [e for e in seen if e.get("t") == "ack"]
                if not acks:
                    acks = [s.until(lambda e: e.get("t") == "ack")[0]]
                self.assertEqual([(e["id"], e["ok"]) for e in acks], [(one, True)])
                sid = sid or next(e["sid"] for e in seen if e.get("t") == "init")
                self.assertEqual(count(), 1)
                for restart in (False, True):
                    s.send({"t": "close"}); s.close(); time.sleep(0.3)
                    if restart:
                        self.restart_server()
                    s, h, _ = self.chat(sid=sid, account="pc")
                    s.until(lambda e: e.get("t") == "state")
                    s.send({"t": "send", "id": one, "text": "plain keep me, only this one"})
                    self.assertTrue(s.until(lambda e: e.get("t") == "ack" and e.get("id") == one)[0]["ok"])
                    time.sleep(0.5)
                    self.assertEqual(count(), 1, f"taken again (restart: {restart})")
                # the history says which of the asked ids it took
                self.assertEqual(json.loads(self.req("GET", f"/api/history?sid={sid}&sent={one},never", h)[2])["taken"], [one])
                s.send({"t": "close"}); s.close(); time.sleep(0.3)
        self.post("/api/settings", {"main_engine": "claude"})  # CON-321: the Codex pick made Codex the one default

    # Rule: CON-113 CON-492
    def test_a_changed_message_withdraws_the_one_that_did_not_arrive(self):
        s, _, _ = self.chat(cwd=str(WORK), account="pc")
        s.until(lambda e: e.get("t") == "state")
        (TMP / "fake.log").write_text("")
        ack = lambda i: s.until(lambda e: e.get("t") == "ack" and e.get("id") == i)
        said = lambda text: sum(text in json.dumps(x.get("message")) for x in fake_log() if x.get("type") == "user")
        s.send({"t": "send", "id": "w-new", "instead": ["w-old"], "text": "plain changed words"})
        self.assertTrue(ack("w-new")[0]["ok"])
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "send", "id": "w-old", "text": "plain first words"})  # late on a slow line
        no, seen = ack("w-old")
        self.assertFalse(no["ok"])
        self.assertEqual([e["t"] for e in seen if e.get("t") in ("user", "error")], [])
        # one that had arrived stays, and its id is still taken
        s.send({"t": "send", "id": "w-next", "instead": ["w-new"], "text": "plain next words"})
        self.assertTrue(ack("w-next")[0]["ok"])
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "send", "id": "w-new", "instead": [], "text": "plain changed words"})
        self.assertTrue(ack("w-new")[0]["ok"])
        # the same words with an id of their own are another message
        s.send({"t": "send", "id": "w-again", "text": "plain next words"})
        self.assertTrue(ack("w-again")[0]["ok"])
        s.until(lambda e: e.get("t") == "done")
        self.assertEqual((said("first words"), said("changed words"), said("next words")), (0, 1, 2))
        # a refusal is marked, so the page shows a toast; the same id hears it again
        for _ in range(2):
            s.send({"t": "send", "id": "w-photo", "text": "with a photo", "images": ["/api/image/gone"]})
            no, seen = ack("w-photo")
            self.assertFalse(no["ok"])
            self.assertEqual([(e.get("unsent"), "photo" in e["text"]) for e in seen if e.get("t") == "error"], [(True, True)])
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-493
    def test_a_new_chat_is_one_chat_over_a_dropped_line(self):
        (TMP / "fake.log").write_text("")
        said = lambda: sum("first of a new chat" in json.dumps(x.get("message")) for x in fake_log() if x.get("type") == "user")
        run = lambda s: s.until(lambda e: e.get("t") == "hello")[0]["run"]
        a, _, _ = self.chat(cwd=str(WORK), account="pc", new="chat-one")
        first = run(a)
        a.send({"t": "send", "id": "n-1", "text": "plain first of a new chat"})
        a.close()  # the line drops: the page heard nothing
        b, _, _ = self.chat(cwd=str(WORK), account="pc", new="chat-one")
        self.assertEqual(run(b), first)
        _, seen = b.until(lambda e: e.get("t") == "ack" and e.get("id") == "n-1")  # from the backlog
        self.assertEqual(sum(e.get("t") == "user" for e in seen), 1)
        b.send({"t": "send", "id": "n-1", "text": "plain first of a new chat"})
        b.until(lambda e: e.get("t") == "ack" and e.get("id") == "n-1")
        self.assertEqual(said(), 1)
        c, _, _ = self.chat(cwd=str(WORK), account="pc", new="chat-two")
        self.assertNotEqual(run(c), first)
        d, _, _ = self.chat(cwd=str(WORK), account="pc")  # a page of before has no name: a chat of its own, as always
        self.assertNotIn(run(d), (first, ""))
        for s in (b, c, d):
            s.send({"t": "close"}); s.close()
        time.sleep(0.3)

    # Rule: CON-317
    def test_a_message_sent_while_claude_works_stays_in_the_history(self):
        sid = "abababab-3170-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "start")
        f = next((TMP / "projects").rglob(f"{sid}.jsonl"))
        h, _ = self.login()
        users = lambda: [i for i in json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"] if i["kind"] == "user"]
        s, _, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "w1", "text": "slow work"})
            s.until(lambda e: e.get("t") == "user" and e.get("text") == "slow work")
            s.send({"t": "send", "id": "w2", "text": "plain in the middle"})  # Claude reads it later and writes it only then
            ack, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "w2")
            self.assertTrue(ack["ok"])
            # the page opens the chat again (back from a thread) before the transcript has it: it is there, once
            self.assertEqual([u["text"] for u in users()].count("plain in the middle"), 1)
            s.until(lambda e: e.get("t") == "done")
            # Claude Code writes it as a queued_command; the history shows it once, and a task notice is not a message
            now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            png = b"\x89PNG\r\n\x1a\n" + os.urandom(50)
            rows = [{"type": "attachment", "timestamp": now, "attachment": {"type": "queued_command", "prompt": "plain in the middle"}},
                    {"type": "attachment", "timestamp": now, "attachment": {"type": "queued_command", "prompt": "<task-notification>done</task-notification>"}},
                    {"type": "attachment", "timestamp": now, "attachment": {"type": "queued_command", "prompt": [
                        {"type": "text", "text": "with a photo"},
                        {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(png).decode()}}]}}]
            with f.open("a") as w:
                w.write("".join(json.dumps(r) + "\n" for r in rows))
            got = users()
            self.assertEqual([u["text"] for u in got].count("plain in the middle"), 1)
            self.assertFalse(any("task-notification" in u["text"] for u in got))
            photo = next(u for u in got if u["text"] == "with a photo")
            status, r, body = self.req("GET", "/" + photo["images"][0], h)
            self.assertEqual((status, body), (200, png))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-114
    def test_messages_and_answers_carry_their_time(self):
        sid = "abababab-1414-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "when was it")
        f = next((TMP / "projects").rglob(f"{sid}.jsonl"))
        rows = [json.loads(x) for x in f.read_text().splitlines()]
        rows[0]["timestamp"], rows[1]["timestamp"] = "2026-12-03T01:30:05.123Z", "2026-12-03T01:31:00.000Z"
        f.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
        h, _ = self.login()
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        at = {i["kind"]: i.get("at") for i in items if i["kind"] in ("user", "assistant")}
        self.assertEqual(at["user"], datetime(2026, 12, 3, 1, 30, 5, tzinfo=timezone.utc).timestamp() // 1)
        self.assertEqual(at["assistant"], datetime(2026, 12, 3, 1, 31, tzinfo=timezone.utc).timestamp())
        # live: the message, the answer and the end of the turn
        s, _, _ = self.chat(sid=sid, account="pc")
        s.until(lambda e: e.get("t") == "state")
        before = time.time() - 1
        s.send({"t": "send", "id": "t1", "text": "plain when"})
        for kind in ("user", "assistant", "done"):
            ev, _ = s.until(lambda e, k=kind: e.get("t") == k)
            self.assertTrue(before <= ev["at"] <= time.time() + 1, (kind, ev))
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-88
    def test_session_list_names_a_local_model(self):
        local, claude = "fefefefe-bbbb-cccc-dddd-eeeeeeeeeeee", "fdfdfdfd-bbbb-cccc-dddd-eeeeeeeeeeee"
        for sid, model in ((local, "gemma4:latest"), (claude, "claude-opus-5-5")):
            transcript(sid, WORK, "which model")
            f = next((TMP / "projects").rglob(f"{sid}.jsonl"))
            f.write_text(f.read_text() + json.dumps({"type": "assistant", "cwd": str(WORK), "message": {"model": model, "content": [{"type": "text", "text": "hi"}]}}) + "\n"
                         + json.dumps({"type": "assistant", "cwd": str(WORK), "message": {"model": "<synthetic>", "content": []}}) + "\n")
        h, _ = self.login()
        s = {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertEqual(s[local]["local"], "gemma4:latest")
        self.assertIsNone(s[claude]["local"])
        # an open chat shows the local model picked now, before its first answer
        c, _, _ = self.chat(sid=claude, account="pc")
        c.until(lambda e: e.get("t") == "state")
        c.send({"t": "config", "engine": "claude", "model": "ollama:fake-local", "effort": "default", "mode": "default"})
        c.until(lambda e: e.get("t") == "state" and e.get("model") == "ollama:fake-local")
        self.assertEqual({x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}[claude]["local"], "fake-local")
        c.send({"t": "close"})
        c.close()

    # Rule: CON-37
    # Rule: CON-111
    def test_bulk_archive_and_remove(self):
        ids = [f"cdcdcdc{i}-bbbb-cccc-dddd-eeeeeeeeeeee" for i in range(3)]
        for i in ids: transcript(i, WORK, "bulk")
        h, csrf = self.login()
        status, r = self.post("/api/sessions/bulk", {"sids": ids, "action": "archive"}, h, csrf)
        self.assertEqual((status, r["done"]), (200, 3))
        listed = lambda: {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertTrue(all(listed()[i]["archived"] for i in ids))
        self.post("/api/sessions/bulk", {"sids": ids[:1], "action": "unarchive"}, h, csrf)
        self.assertFalse(listed()[ids[0]]["archived"])
        # delete (CON-111): only the archived one goes; the one back in the list and the one outside the folders stay, named
        status, r = self.post("/api/sessions/bulk", {"sids": ids[:2] + [SID_OUT], "action": "remove"}, h, csrf)
        self.assertEqual((status, r["done"], [f["sid"] for f in r["failed"]]), (200, 1, [ids[0], SID_OUT]))
        self.assertIn("not archived", r["failed"][0]["why"])
        self.assertTrue(list((TMP / "projects").rglob(f"{ids[0]}.jsonl")))
        self.assertFalse(list((TMP / "projects").rglob(f"{ids[1]}.jsonl")))
        self.assertTrue(list((TMP / "projects").rglob(f"{ids[2]}.jsonl")))
        self.assertEqual(self.post("/api/sessions/bulk", {"sids": ids, "action": "nope"}, h, csrf)[0], 400)

    # Rule: CON-381
    def test_upload_goes_to_the_file_store(self):
        h, csrf = self.login()
        status, _, data = self.req("POST", "/api/upload?name=../x%20y.txt", {**h, "X-CSRF": csrf}, b"hello")
        self.assertEqual(status, 200)
        up = json.loads(data)
        self.assertNotIn("path", up)  # the page never learns the real path
        self.assertEqual((up["name"], up["link"]), ("x_y.txt", "api/file?id=" + up["id"]))
        p = FILES / up["id"] / "x_y.txt"
        self.assertEqual((p.read_bytes(), stat.S_IMODE(p.stat().st_mode)), (b"hello", 0o600))
        p.write_bytes(b"edited by the agent")
        self.assertEqual(self.req("GET", "/" + up["link"], h)[2], b"hello")

    # Rules: CON-381, CON-384, CON-385
    def test_files_come_back_only_as_downloads_unless_they_are_safe_pictures_or_pdfs(self):
        h, csrf = self.login()
        H = {**h, "X-CSRF": csrf}
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(80)
        pdf = b"%PDF-1.4\n" + os.urandom(80)
        put = lambda name, data: self.req("POST", f"/api/upload?name={name}", H, data)
        # a text file: a download, never shown, nothing guessed from its content
        st, _, d = put("notes.txt", b"hello")
        up = json.loads(d)
        st, r, body = self.req("GET", "/" + up["link"], h)
        self.assertEqual((st, body, r.getheader("Content-Type")), (200, b"hello", "application/octet-stream"))
        self.assertTrue(r.getheader("Content-Disposition").startswith("attachment;"))
        self.assertEqual(r.getheader("X-Content-Type-Options"), "nosniff")
        self.assertIn("sandbox", r.getheader("Content-Security-Policy"))
        self.assertNotEqual(self.req("GET", "/" + up["link"], self.gw())[0], 200)  # only a signed-in page
        self.assertEqual(self.req("GET", "/api/file?id=0123456789abcdef", h)[0], 404)
        self.assertEqual(self.req("GET", "/api/file?id=../../etc/passwd", h)[0], 404)
        # HTML (and SVG) never run: inline is ignored for them
        st, _, d = put("page.html", b"<script>alert(1)</script>")
        st, r, _ = self.req("GET", "/" + json.loads(d)["link"] + "&inline=1", h)
        self.assertEqual((st, r.getheader("Content-Type")), (200, "application/octet-stream"))
        self.assertTrue(r.getheader("Content-Disposition").startswith("attachment;"))
        # a picture and a PDF may show inline, with their own type
        st, _, d = put("pic.png", png)
        st, r, body = self.req("GET", "/" + json.loads(d)["link"] + "&inline=1", h)
        self.assertEqual((st, body, r.getheader("Content-Type")), (200, png, "image/png"))
        self.assertTrue(r.getheader("Content-Disposition").startswith("inline;"))
        st, _, d = put("doc.pdf", pdf)
        self.assertEqual(st, 200)
        st, r, body = self.req("GET", "/" + json.loads(d)["link"] + "&inline=1", h)
        self.assertEqual((st, body, r.getheader("Content-Type")), (200, pdf, "application/pdf"))
        # the name must not lie about the content; programs are not taken
        for name, data in (("x.png", b"PK\x03\x04zip"), ("x.pdf", b"hello"), ("x.zip", b"hello"), ("x.json", b"{\x00}"), ("setup.exe", b"MZ")):
            st, _, d = put(name, data)
            self.assertEqual(st, 400, name)
            self.assertTrue("not match" in json.loads(d)["error"] or "not accepted" in json.loads(d)["error"], name)
        # the limits are settings
        self.assertEqual(self.post("/api/settings", {"attach_mb": 0}, h, csrf)[0], 400)
        self.assertEqual(self.post("/api/settings", {"attach_mb": 50, "attach_max": 10, "upload_max_files": 10, "files_keep_days": 0, "files_total_mb": 5000}, h, csrf)[0], 200)

    # Rules: CON-381, CON-382, CON-383
    def test_an_agent_gives_files_with_the_attachment_line_and_hears_the_result(self):
        FSID = "facefacf-1111-cccc-dddd-eeeeeeeeeeee"
        transcript(FSID, WORK, "give me files")
        out = WORK / "out"
        out.mkdir(exist_ok=True)
        pdf, png = b"%PDF-1.4\n" + os.urandom(60), b"\x89PNG\r\n\x1a\n" + os.urandom(60)
        (out / "report.pdf").write_bytes(pdf)
        (out / "chart.png").write_bytes(png)
        (out / ".env").write_text("SECRET=1")
        (out / "lie.png").write_bytes(b"PK\x03\x04zip")
        (OUTSIDE / "x.txt").write_text("outside")
        link = out / "link.txt"
        link.unlink(missing_ok=True)
        link.symlink_to(OUTSIDE / "x.txt")
        line = lambda path, name="": "\\n[[console:attachment]] " + json.dumps({"path": str(path), "name": name} if name else {"path": str(path)})
        h, csrf = self.login()
        s, _, _ = self.chat(sid=FSID, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "f1", "text": "say Here you go" + line(out / "report.pdf", "report.pdf") + line(out / "chart.png")})
            said, events = s.until(lambda e: e.get("t") == "assistant" and e.get("files"))
            streamed = "".join(e["text"] for e in events if e.get("t") == "delta")
            self.assertIn("Here you go", streamed)
            self.assertNotIn(str(WORK), streamed)
            self.assertNotIn("[[console:", streamed)
            self.assertEqual(said["text"], "Here you go")  # the lines are taken out
            self.assertEqual([(f["name"], f["kind"], f["dir"]) for f in said["files"]], [("report.pdf", "pdf", "out"), ("chart.png", "image", "out")])
            self.assertNotIn(str(WORK), json.dumps(said))  # the real path never reaches the page
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")  # the agent hears the result of each
            self.assertIn("Delivered: report.pdf", told["text"])
            self.assertIn("Delivered: chart.png", told["text"])
            s.until(lambda e: e.get("t") == "done")
            # the copy outlives the original
            (out / "report.pdf").unlink()
            st, r, body = self.req("GET", "/" + said["files"][0]["link"] + "&inline=1", h)
            self.assertEqual((st, body, r.getheader("Content-Type")), (200, pdf, "application/pdf"))
            # the chat's list: both, newest first, with no path
            _, _, raw = self.req("GET", f"/api/files?sid={FSID}", h)
            names = [f["name"] for f in json.loads(raw)["files"]]
            self.assertEqual(names, ["chart.png", "report.pdf"])
            self.assertNotIn(str(WORK), raw.decode())
            # refused, each with its reason; nothing is attached
            bad = [(out / ".env", "secret"), (link, "allowed folders"), (OUTSIDE / "x.txt", "allowed folders"), (out / "lie.png", "not match"),
                   (out / "missing.pdf", "no such file"), (Path("rel.pdf"), "absolute")]
            s.send({"t": "send", "id": "f2", "text": "say Nope" + "".join(line(p) for p, _ in bad)})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "Nope")
            self.assertFalse(said.get("files"))
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "NOT delivered" in e.get("text", ""))
            self.assertEqual(told["text"].count("NOT delivered"), len(bad))
            for _, why in bad:
                self.assertIn(why, told["text"])
            s.until(lambda e: e.get("t") == "done")
            # the history shows the files again, with no raw line (the transcript has the line the agent wrote)
            d = TMP / "projects" / str(WORK).replace("/", "-")
            row = {"type": "assistant", "cwd": str(WORK), "message": {"content": [{"type": "text", "text": "Here you go" + line(out / "report.pdf", "report.pdf").replace("\\n", "\n")}]}}
            with (d / f"{FSID}.jsonl").open("a") as w:
                w.write(json.dumps(row) + "\n")
            items = json.loads(self.req("GET", f"/api/history?sid={FSID}", h)[2])["items"]
            got = next(i for i in items if i.get("kind") == "assistant" and i["text"] == "Here you go" and i.get("files"))
            self.assertEqual([f["name"] for f in got["files"]], ["report.pdf"])
            self.assertNotIn("[[console:attachment]]", json.dumps([i for i in items if i.get("kind") == "assistant"]))  # (the owner's own "say" messages hold it)
            # the owner's file: its line becomes a card
            up = json.loads(self.req("POST", "/api/upload?name=data.csv", {**h, "X-CSRF": csrf}, b"a,b\n1,2\n")[2])
            urow = {"type": "user", "cwd": str(WORK), "sessionId": FSID, "message": {"role": "user", "content": "see this\n\nAttached file: " + str(FILES / up["id"] / "data.csv")}}
            with (d / f"{FSID}.jsonl").open("a") as w:
                w.write(json.dumps(urow) + "\n")
            items = json.loads(self.req("GET", f"/api/history?sid={FSID}", h)[2])["items"]
            got = next(i for i in items if i.get("kind") == "user" and i["text"] == "see this")
            self.assertEqual([f["name"] for f in got["files"]], ["data.csv"])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rules: CON-382, CON-383
    def test_a_file_a_thread_makes_shows_in_its_main_chat_and_the_limits_are_settings(self):
        main = "fa11fa11-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the files")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_mode": "acceptEdits"})
        out = WORK / "out"
        out.mkdir(exist_ok=True)
        zipped = b"PK\x03\x04" + os.urandom(40)
        (out / "bundle.zip").write_bytes(zipped)
        h, _ = self.login()
        s, _, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "tf1", "text": f"thread Files|worker filez attach {out / 'bundle.zip'}"})
            got, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("files"), timeout=30)  # the thread's file, in the main chat
            self.assertEqual([(f["name"], f["from"]) for f in got["files"]], [("bundle.zip", "Files")])
            self.assertEqual(got["text"], "")
            done, _ = s.until(lambda e: e.get("t") == "thread" and e.get("state") == "done", timeout=30)
            self.assertIn("bundle.zip", done["summary"])  # the main session hears what was delivered
            audit = json.loads(self.req("GET", "/api/audit?n=300", h)[2])
            registration = next(e for e in audit if e.get("event") == "attachment" and e.get("id") == got["files"][0]["id"])
            self.assertTrue(any(e.get("event") == "prompt" and e.get("sid") == registration["sid"] and
                                "Delivered: bundle.zip" in e.get("text", "") for e in audit))
            self.assertEqual(self.req("GET", "/" + got["files"][0]["link"], h)[2], zipped)
            names = [f["name"] for f in json.loads(self.req("GET", f"/api/files?sid={main}", h)[2])["files"]]
            self.assertEqual(names, ["bundle.zip"])
            # the history of the main chat has it as its own item
            items = json.loads(self.req("GET", f"/api/history?sid={main}", h)[2])["items"]
            self.assertTrue(any(i.get("kind") == "files" and i["files"][0]["name"] == "bundle.zip" for i in items))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    def codex_thread_run(self, main, title, task):
        """Hand `task` to a new Codex thread of `main`, wait for its report; the run's log line of the fake codex."""
        (TMP / "codex.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": os.urandom(4).hex(), "text": f"thread {title}|{task}"})
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and f'The thread "{title}" is done' in e.get("text", ""), timeout=30)
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        return next(x for x in codex_log() if task in x.get("prompt", "") and "--ephemeral" not in x["argv"])

    @staticmethod
    def profile_of(argv):
        """{path: access} and the whole text of the permission profile a Codex thread was started with."""
        import tomllib
        over = [argv[i + 1] for i, a in enumerate(argv) if a == "-c"]
        text = next(o for o in over if o.startswith("permissions."))
        profile = next(iter(tomllib.loads(text)["permissions"].values()))
        return over, profile

    # Rule: CON-422
    def test_a_codex_thread_may_use_git_and_the_network_and_other_codex_chats_may_not(self):
        main = "fa22fa22-1222-cccc-dddd-eeeeeeeeeeee"
        repo = TMP / "gitwork"
        linked = TMP / "gitlinked"  # a project folder that is itself a worktree of another repository
        base = TMP / "gitbase"
        run = lambda *a, cwd: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=cwd, check=True, capture_output=True)
        for d in (repo, base):
            d.mkdir()
            run("init", "-q", cwd=d)
            (d / ".git/hooks").mkdir(exist_ok=True)
            run("commit", "-q", "--allow-empty", "-m", "a", cwd=d)
        run("worktree", "add", "-q", "--detach", str(linked), cwd=base)
        fake_repo = TMP / "gitforged"  # its .git file names a repository that does not know it
        fake_repo.mkdir()
        (fake_repo / ".git").write_text(f"gitdir: {OUTSIDE}\n")
        (OUTSIDE / "HEAD").write_text("ref: x")
        (OUTSIDE / "objects").mkdir(exist_ok=True)
        (PC_CODEX).mkdir(exist_ok=True)
        auth = PC_CODEX / "auth.json"
        had = auth.exists()
        (HOME / ".aws").mkdir(exist_ok=True)
        if not had:
            auth.write_text("{}")
        self.assertEqual(cli("projects", "add", "gitwork", str(repo), str(linked), str(fake_repo))[0], 0)
        transcript(main, repo, "plan git work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_engine": "codex", "thread_model": "default"})
        try:
            got = self.codex_thread_run(main, "Push it", "push the branch")
            argv = got["argv"]
            self.assertNotIn("-s", argv)  # the old sandbox flag would win over the profile
            over, profile = self.profile_of(argv)
            self.assertIn('default_permissions="dalan-thread"', over)
            self.assertIn('approval_policy="never"', over)
            self.assertEqual((profile["extends"], profile["network"]), (":workspace", {"enabled": True}))
            fs = profile["filesystem"]
            self.assertEqual([fs[str(repo / p)] for p in (".git", ".git/hooks", ".git/config")], ["write", "read", "read"])
            self.assertEqual([fs[str(base / p)] for p in (".git/hooks", ".git/config")], ["read", "read"])
            self.assertEqual(got["git"], {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "branch.autoSetupMerge", "GIT_CONFIG_VALUE_0": "false"})
            self.assertEqual((fs[str(base / ".git")], fs[str(base / ".git/worktrees/gitlinked")]), ("write", "write"))
            self.assertEqual({k for k, v in fs.items() if v == "write"}, {str(repo / ".git"), str(base / ".git"), str(base / ".git/worktrees/gitlinked")})
            self.assertEqual([fs[str(p)] for p in (CONSOLE.parent, auth, HOME / ".aws")], ["deny"] * 3)  # never Dalan's folder, a sign-in or a secret
            if os.uname().sysname == "Linux":
                self.assertTrue(got["ssh"].startswith("ssh -F "), got["ssh"])
            # a named account's own Codex home stays open, its sign-in and the rest of the console's folder do not
            self.post("/api/codex-accounts/add", {"name": "gitacc", "way": "key", "key": "sk-proj-" + "g" * 30})
            self.quota("gitacc", {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 5, "resetsAt": int(time.time()) + 3600}}}})
            self.post("/api/settings", {"default_codex_account": "gitacc", "quota_fresh": 1})
            _, profile = self.profile_of(self.codex_thread_run(main, "Push two", "push another branch")["argv"])
            fs, own = profile["filesystem"], CONSOLE / "codex/gitacc"
            self.assertEqual((fs[str(own / "auth.json")], fs[str(CONSOLE / "store")], fs[str(CONSOLE / "key")]), ("deny",) * 3)
            self.assertFalse({str(own), str(own.parent), str(CONSOLE), str(CONSOLE.parent)} & set(fs))
            self.post("/api/settings", {"default_codex_account": "pc", "quota_fresh": 600})
            # the owner's own Codex chat keeps the plain sandbox
            (TMP / "codex.log").write_text("")
            s, _, _ = self.chat(cwd=str(repo), account="pc", engine="codex", model="default")
            try:
                s.until(lambda e: e.get("t") == "state")
                s.send({"t": "send", "text": "hello there"})
                s.until(lambda e: e.get("t") == "done")
            finally:
                s.send({"t": "close"}); s.close(); time.sleep(0.3)
            argv = next(x["argv"] for x in codex_log() if "hello there" in x.get("prompt", ""))
            self.assertEqual(argv[argv.index("-s") + 1], "workspace-write")
            self.assertFalse(any("permissions" in a for a in argv))
            # a Codex too old for the profile keeps it too
            (TMP / "codex-version").write_text("0.170.0")
            os.utime(TMP / "bin/codex")
            argv = self.codex_thread_run(main, "Push old", "push with an old codex")["argv"]
            self.assertEqual(argv[argv.index("-s") + 1], "workspace-write")
        finally:
            (TMP / "codex-version").unlink(missing_ok=True)
            os.utime(TMP / "bin/codex", (time.time() + 5, time.time() + 5))
            self.post("/api/settings", {"default_codex_account": "pc", "thread_engine": "claude", "quota_fresh": 600})
            self.post("/api/codex-accounts/remove", {"name": "gitacc"})
            cli("projects", "remove", "gitwork")
            (OUTSIDE / "HEAD").unlink()
            (OUTSIDE / "objects").rmdir()
            (HOME / ".aws").rmdir()
            if not had:
                auth.unlink()

    # Rule: CON-423
    def test_a_thread_hands_its_files_to_the_main_session_wherever_it_made_them(self):
        main, other = "fa33fa33-1222-cccc-dddd-eeeeeeeeeeee", "fa44fa44-1222-cccc-dddd-eeeeeeeeeeee"
        repo = TMP / "handwork"
        repo.mkdir()
        tree = TMP / "handtree"  # a worktree outside the project folder, as a thread makes one in /tmp
        for a in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "a"], ["worktree", "add", "-q", "--detach", str(tree)]):
            subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=repo, check=True, capture_output=True)
        self.assertEqual(cli("projects", "add", "handwork", str(repo))[0], 0)
        transcript(main, repo, "plan the handoff")
        transcript(other, WORK, "another project")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_engine": "claude", "thread_mode": "acceptEdits"})
        h, csrf = self.login()
        FILES.mkdir(parents=True, exist_ok=True)
        loose = FILES / "site.patch"  # what a Codex thread did: straight into the shared files folder
        loose.write_bytes(b"diff --git a b\n")
        (tree / "notes.txt").write_bytes(b"made in the worktree")
        (tree / ".env").write_text("SECRET=1")
        (tree / "out.txt").symlink_to(OUTSIDE / "hand.txt")
        (OUTSIDE / "hand.txt").write_text("outside")
        (FILES / "leak.txt").unlink(missing_ok=True)
        (FILES / "leak.txt").symlink_to(OUTSIDE / "hand.txt")
        line = lambda p: "\\n[[console:attachment]] " + json.dumps({"path": str(p)})
        s, _, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            copies = {}
            for n, (title, path, data) in enumerate((("Patch", loose, b"diff --git a b\n"), ("Notes", tree / "notes.txt", b"made in the worktree"))):
                s.send({"t": "send", "id": f"ho{n}", "text": f"thread {title}|worker handoff{n} attach {path}"})
                got, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("files"), timeout=30)
                self.assertEqual([(f["name"], f["from"]) for f in got["files"]], [(path.name, title)])
                self.assertEqual(self.req("GET", "/" + got["files"][0]["link"], h)[2], data)  # the owner has it
                told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and f'The thread "{title}" is done' in e.get("text", ""), timeout=30)
                self.assertIn(f"Attached file: {path.name}", told["text"])
                self.assertNotIn(str(FILES), json.dumps(told))  # the page never sees the real path
                s.until(lambda e: e.get("t") == "done")
                copies[title] = FILES / got["files"][0]["id"] / path.name
                self.assertEqual(copies[title].read_bytes(), data)  # the main session has its own copy to read
                heard = [str((x.get("message") or {}).get("content", "")) for x in fake_log()]
                self.assertTrue(any(f"Attached file: {copies[title]}" in x for x in heard))
            # the main session gives that copy on, and hands it to another thread, which may give it too
            s.send({"t": "send", "id": "ho5", "text": "say Here" + line(copies["Notes"])})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "Here")
            self.assertEqual([f["name"] for f in said["files"]], ["notes.txt"])
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "Delivered: notes.txt" in e.get("text", ""))
            s.until(lambda e: e.get("t") == "done")
            s.send({"t": "send", "id": "ho6", "text": f"thread Second|worker handoff6 attach {copies['Patch']}"})
            got, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("files"), timeout=30)
            self.assertEqual([(f["name"], f["from"]) for f in got["files"]], [("site.patch", "Second")])
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and 'The thread "Second" is done' in e.get("text", ""), timeout=30)
            s.until(lambda e: e.get("t") == "done")
            cards = self.req("GET", f"/api/threads?sid={main}", h)[2].decode()
            self.assertNotIn(str(copies["Patch"]), cards)
            # secrets, symlinks and made-up store folders are still refused
            bad = [(tree / ".env", "secret"), (tree / "out.txt", "allowed folders"), (FILES / "leak.txt", "allowed folders"),
                   (FILES / ".." / "console-files" / "0123456789abcdef" / "x.txt", "never registered"), (TMP / "handwork-other.txt", "allowed folders")]
            s.send({"t": "send", "id": "ho7", "text": "say Nope" + "".join(line(p) for p, _ in bad)})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "NOT delivered" in e.get("text", ""))
            self.assertEqual(told["text"].count("NOT delivered"), len(bad))
            for _, why in bad:
                self.assertIn(why, told["text"])
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # a chat of another project gets neither the stored copy nor the other project's worktree
        s, _, _ = self.chat(sid=other, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ho8", "text": "say Mine" + line(copies["Notes"]) + line(tree / "notes.txt")})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "NOT delivered" in e.get("text", ""))
            self.assertIn("belongs to a different chat", told["text"])
            self.assertIn("outside the allowed folders", told["text"])
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            loose.unlink(missing_ok=True)
            (FILES / "leak.txt").unlink(missing_ok=True)
            cli("projects", "remove", "handwork")

    def give_over(self, s, engine, title, kind, how):
        """A new thread on `engine` that hands over `kind`.txt: the console's report on it, and every event up to it."""
        self.post("/api/settings", {"thread_engine": engine, "thread_model": "default"})
        s.send({"t": "send", "id": os.urandom(4).hex(), "text": f"thread {title}|keep me worker {title} give over {kind}.txt"})
        said, events = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and f'The thread "{title}" {how}' in e.get("text", ""), timeout=40)
        s.until(lambda e: e.get("t") == "done")
        return said["text"], events

    # Rules: CON-429, CON-383
    def test_a_claude_and_a_codex_thread_hand_over_files_from_their_own_folder(self):
        main = "fa55fa55-1222-cccc-dddd-eeeeeeeeeeee"
        repo = TMP / "ownfolder"
        repo.mkdir()
        PC_CODEX.mkdir(parents=True, exist_ok=True)  # CON-557: with no Codex folder this computer is signed out of Codex
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True, capture_output=True)
        self.assertEqual(cli("projects", "add", "ownfolder", str(repo))[0], 0)
        transcript(main, repo, "plan the files")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_mode": "acceptEdits", "attach_retries": 0})
        h, csrf = self.login()
        s, _, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            folders = []
            for engine in ("claude", "codex"):
                before = set((FILES / "handoff").glob("*/good.txt"))
                _, events = self.give_over(s, engine, "Own" + engine, "good", "is done")
                files = [f for e in events if e.get("t") == "assistant" for f in e.get("files") or []]
                self.assertEqual([(f["name"], f["from"]) for f in files], [("good.txt", "Own" + engine)])
                self.assertEqual(self.req("GET", "/" + files[0]["link"], h)[2], b"made by a thread")
                self.assertNotIn(str(FILES), json.dumps(events))  # the page never sees the real path
                made = set((FILES / "handoff").glob("*/good.txt")) - before
                self.assertEqual(len(made), 1)
                folders.append(made.pop().parent)
                self.assertEqual(folders[-1].stat().st_mode & 0o777, 0o700)
            self.assertNotEqual(*folders)
            self.assertEqual(subprocess.run(["git", "status", "--porcelain"], cwd=repo, capture_output=True, text=True).stdout, "")
            cards = self.req("GET", f"/api/threads?sid={main}", h)[2].decode()
            self.assertNotIn(str(FILES), cards)
            for card in json.loads(cards)["threads"]:
                self.assertNotIn(str(FILES), self.req("GET", f"/api/history?sid={card['sid']}", h)[2].decode())
            # no other chat gives a thread's file from its folder, not even the main session or another thread; no secret, no link out
            s.send({"t": "send", "id": "of1", "text": "say Mine\\n[[console:attachment]] " + json.dumps({"path": str(folders[0] / "good.txt")})})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "NOT delivered" in e.get("text", ""))
            self.assertIn("different chat", told["text"])
            s.until(lambda e: e.get("t") == "done")
            for engine in ("claude", "codex"):
                told, events = self.give_over(s, engine, "Leak" + engine, "leak", "failed")
                self.assertFalse([e for e in events if e.get("files")])
                self.assertRegex(told, "env: not allowed: a secret")
                self.assertRegex(told, "link.txt: outside the allowed folders")
                self.assertRegex(told, "good.txt: not allowed: .*different chat")
            # the store's policy cleans the folders of ended threads
            os.utime(folders[0] / "good.txt", (time.time() - 3 * 86400,) * 2)
            self.post("/api/settings", {"files_keep_days": 1})
            self.assertEqual(self.req("POST", "/api/upload?name=a.txt", {**h, "X-CSRF": csrf}, b"a")[0], 200)
            self.assertFalse((folders[0] / "good.txt").exists())
            self.assertTrue((folders[1] / "good.txt").exists())
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_engine": "claude", "files_keep_days": 0, "attach_retries": 2})
            cli("projects", "remove", "ownfolder")

    # Rules: CON-430, CON-382
    def test_a_refused_file_goes_back_to_its_thread_a_few_times_before_the_task_ends(self):
        main = "fa66fa66-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the retries")
        self.post("/api/projects/main", {"sid": main})
        h, csrf = self.login()
        self.assertEqual(self.post("/api/settings", {"attach_retries": 11}, h, csrf)[0], 400)
        self.assertEqual(self.post("/api/settings", {"threads": True, "thread_mode": "acceptEdits", "attach_retries": 2}, h, csrf)[0], 200)
        s, _, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        heard = {"claude": lambda: [str((x.get("message") or {}).get("content", "")) for x in fake_log()], "codex": lambda: [x.get("prompt", "") for x in codex_log()]}
        try:
            s.until(lambda e: e.get("t") == "state")
            for engine in ("claude", "codex"):
                # fixed at the first chance: delivered, done, and the report has the last result only
                told, events = self.give_over(s, engine, "Lost" + engine, "lost", "is done")
                files = [f for e in events if e.get("t") == "assistant" for f in e.get("files") or []]
                self.assertEqual([f["name"] for f in files], ["lost.txt"])
                self.assertEqual(self.req("GET", "/" + files[0]["link"], h)[2], b"made by a thread")
                self.assertIn("Delivered: lost.txt", told)
                self.assertNotIn("NOT delivered", told)
                # never fixed: two more tries, one last word, then the true result
                told, events = self.give_over(s, engine, "Stuck" + engine, "stuck", "failed")
                self.assertIn("stuck.txt: outside the allowed folders", told)
                self.assertFalse([e for e in events if e.get("files")])
                asked = [x for x in heard[engine]() if "[Console] Attachments" in x and "NOT delivered: stuck.txt" in x]
                self.assertEqual([("try 1 of 2" in x, "try 2 of 2" in x, "No try is left" in x) for x in asked], [(True, False, False), (False, True, False), (False, False, True)])
                time.sleep(1)
                self.assertEqual(len([x for x in heard[engine]() if "[Console] Attachments" in x and "stuck.txt" in x]), 3)
                cards = json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])["threads"]
                self.assertEqual({c["title"]: c["state"] for c in cards if c["title"].endswith(engine)}, {"Lost" + engine: "done", "Stuck" + engine: "failed"})
            # a blocker with its reason on the next line, as Codex wrote it live
            told, _ = self.give_over(s, "claude", "Halt", "halt", "failed")
            self.assertIn("blocker (permission)", told)
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_engine": "claude"})

    # Rule: CON-382
    def test_every_engine_is_told_to_give_files_with_the_attachment_line(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            argv = argv_of(lambda a: SID in a and "--append-system-prompt" in a)
            self.assertIn("[[console:attachment]]", argv[argv.index("--append-system-prompt") + 1])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(sid=SID, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
            s.send({"t": "send", "text": "make a report"})
            s.until(lambda e: e.get("t") == "done")
            prompt = json.loads((TMP / "codex.log").read_text().splitlines()[-1])["prompt"]
            self.assertIn("[[console:attachment]]", prompt)
            self.back_to_claude(s)
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rules: CON-382, CON-384
    def test_codex_gets_an_upload_and_receives_the_result_of_its_attachment(self):
        sid = "fa11fa12-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "read my upload")
        (TMP / "codex.log").write_text("")
        h, csrf = self.login()
        data = b"%PDF-1.4\n" + os.urandom(40)
        status, _, raw = self.req("POST", "/api/upload?name=codex.pdf", {**h, "X-CSRF": csrf}, data)
        self.assertEqual(status, 200)
        up = json.loads(raw)
        path = FILES / up["id"] / up["name"]
        s, _, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
            marker = "[[console:attachment]] " + json.dumps({"path": str(path), "name": "copy.pdf"})
            s.send({"t": "send", "id": "codex-files", "text": "say Here is the PDF\\n" + marker, "images": [up["link"]]})
            got, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("files"))
            self.assertEqual(got["text"], "Here is the PDF")
            self.assertEqual(self.req("GET", "/" + got["files"][0]["link"], h)[2], data)
            receipt, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
            self.assertIn("Delivered: copy.pdf", receipt["text"])
            s.until(lambda e: e.get("t") == "done")
            prompts = [json.loads(row).get("prompt", "") for row in (TMP / "codex.log").read_text().splitlines()]
            self.assertTrue(any(f"Attached file: {path}" in prompt for prompt in prompts))
            self.assertTrue(any("Delivered: copy.pdf" in prompt for prompt in prompts))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-304
    def test_an_upload_in_pieces_goes_on_from_the_console_offset(self):
        h, csrf = self.login()
        H = {**h, "X-CSRF": csrf}
        uploads = HOME / ".cache/dalan/console-uploads"
        before = set(uploads.iterdir()) if uploads.exists() else set()
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(3000)
        uid, total = os.urandom(12).hex(), len(png)
        piece = lambda off, data, i=uid, n="paste.png": self.req("POST", f"/api/upload?name={n}&id={i}&offset={off}&total={total}", H, data)
        st, _, d = piece(0, png[:1000])
        self.assertEqual((st, json.loads(d)), (200, {"offset": 1000}))
        # the line drops in the middle of the second piece: a body cut short never counts
        sock = socket.create_connection(("127.0.0.1", self.port))
        head = f"POST /api/upload?name=paste.png&id={uid}&offset=1000&total={total} HTTP/1.1\r\nHost: x\r\nContent-Length: 1000\r\n"
        head += "".join(f"{k}: {v}\r\n" for k, v in H.items()) + "\r\n"
        sock.sendall(head.encode() + png[1000:1400]); sock.close()
        time.sleep(0.3)
        # the page does not know: it asks again at a later offset, the console says where it is
        st, _, d = piece(1400, png[1400:2000])
        self.assertEqual((st, json.loads(d)["offset"]), (409, 1000))
        st, _, d = piece(1000, png[1000:2000])
        self.assertEqual((st, json.loads(d)), (200, {"offset": 2000}))
        st, _, d = piece(1000, png[1000:2000])  # it landed, but its answer was lost
        self.assertEqual((st, json.loads(d)["offset"]), (409, 2000))
        st, _, d = piece(2000, png[2000:])  # the last piece: the same answer as a whole upload
        up = json.loads(d)
        self.assertEqual(st, 200)
        self.assertTrue(up["image"].startswith("api/image?id="))
        self.assertEqual(self.req("GET", "/" + up["image"], h)[2], png)
        self.assertEqual(set(uploads.iterdir()) if uploads.exists() else set(), before)  # pieces never on disk
        self.assertEqual(piece(2000, png[2000:])[0], 409)  # finished: a new upload must start at 0
        # a file in pieces lands in the uploads folder whole
        fid, doc = os.urandom(12).hex(), b"%PDF-" + os.urandom(1500)
        total = len(doc)
        self.assertEqual(piece(0, doc[:800], fid, "a.pdf")[0], 200)
        st, _, d = piece(800, doc[800:], fid, "a.pdf")
        self.assertEqual((st, self.req("GET", "/" + json.loads(d)["link"], h)[2]), (200, doc))
        # a bad id or a piece past the end
        st, _, d = piece(0, b"x", "nope")
        self.assertEqual((st, json.loads(d).get("retry")), (400, None))  # a refusal: never tried again
        st, _, d = piece(0, b"x", os.urandom(12).hex(), "setup.exe")
        self.assertEqual((st, json.loads(d)["reason"]), (400, "type"))
        self.assertEqual(self.req("POST", f"/api/upload?id={os.urandom(12).hex()}&offset=10&total=5", H, b"xx")[0], 400)

    # Rule: CON-306 CON-304
    def test_a_piece_that_goes_quiet_is_dropped_and_the_upload_goes_on_from_the_console_offset(self):
        h, csrf = self.login()
        H = {**h, "X-CSRF": csrf}
        self.assertEqual(self.post("/api/settings", {"upload_read_timeout": 2}, h, csrf)[0], 200)
        self.assertEqual(self.post("/api/settings", {"upload_read_timeout": 0}, h, csrf)[0], 400)
        try:
            doc = b"%PDF-" + os.urandom(4000)
            uid, total = os.urandom(12).hex(), len(doc)
            piece = lambda off, data: self.req("POST", f"/api/upload?name=q.pdf&id={uid}&offset={off}&total={total}", H, data)
            self.assertEqual(piece(0, doc[:1500])[0], 200)
            # a phone loses its network in the middle of the second piece: the line stays open, but no byte comes
            sock = socket.create_connection(("127.0.0.1", self.port), timeout=15)
            head = f"POST /api/upload?name=q.pdf&id={uid}&offset=1500&total={total} HTTP/1.1\r\nHost: x\r\nContent-Length: 1500\r\n"
            head += "".join(f"{k}: {v}\r\n" for k, v in H.items()) + "\r\n"
            sock.sendall(head.encode() + doc[1500:2200])
            t0 = time.time()
            answer = b""
            while True:  # the console gives up after upload_read_timeout, never holds the line forever
                got = sock.recv(4096)
                if not got:
                    break
                answer += got
            sock.close()
            self.assertLess(time.time() - t0, 10)
            self.assertTrue(answer.startswith(b"HTTP/1.1 400"), answer[:80])
            self.assertEqual(json.loads(answer.split(b"\r\n\r\n", 1)[1]), {"error": "upload cut short", "retry": True})  # the line's fault, not the file's
            # the page tries again from where it was; the console has only the first piece and says so
            st, _, d = piece(2200, doc[2200:3000])
            self.assertEqual((st, json.loads(d)["offset"]), (409, 1500))
            self.assertEqual(piece(1500, doc[1500:3000])[0], 200)
            st, _, d = piece(3000, doc[3000:])
            self.assertEqual((st, self.req("GET", "/" + json.loads(d)["link"], h)[2]), (200, doc))  # whole, from the last byte the console had
        finally:
            self.post("/api/settings", {"upload_read_timeout": 30}, h, csrf)

    # Rule: CON-303 CON-304 CON-310
    def test_account_order_and_upload_settings_are_in_the_state(self):
        h, csrf = self.login()
        _, _, data = self.req("GET", "/api/state", h)
        st = json.loads(data)
        self.assertEqual(st["upload"], {"chunk_kb": 256, "tries": 5, "backoff": 1, "backoff_max": 30, "wait": 90, "max_files": 10, "max_mb": 20})
        self.assertEqual(self.post("/api/settings", {"upload_backoff_max": 0}, h, csrf)[0], 400)
        status, r = self.post("/api/settings", {"upload_backoff_max": 45}, h, csrf)
        self.assertEqual((status, r["upload"]["backoff_max"]), (200, 45))
        self.post("/api/settings", {"upload_backoff_max": 30}, h, csrf)
        self.assertEqual(st["account_order"], {"claude": [], "codex": [], "local": []})
        status, r = self.post("/api/settings", {"account_order": {"claude": ["work", "gone", "work"]}}, h, csrf)
        self.assertEqual((status, r["account_order"]), (200, {"claude": ["work", "gone"], "codex": [], "local": []}))
        status, r = self.post("/api/settings", {"account_order": {"codex": ["side"]}}, h, csrf)
        self.assertEqual(r["account_order"], {"claude": ["work", "gone"], "codex": ["side"], "local": []})  # one engine changes alone
        # CON-310: the local models have their own order, by their "ollama:" ids
        status, r = self.post("/api/settings", {"account_order": {"local": ["ollama:qwen3:latest", "ollama:arcane-review/gemma4:26b"]}}, h, csrf)
        self.assertEqual((status, r["account_order"]["local"]), (200, ["ollama:qwen3:latest", "ollama:arcane-review/gemma4:26b"]))
        for bad in ({"ollama": []}, {"claude": "work"}, {"claude": ["../x"]}, ["work"], {"local": ["qwen3"]}, {"local": ["ollama:../x y"]}):
            self.assertEqual(self.post("/api/settings", {"account_order": bad}, h, csrf)[0], 400, bad)
        self.post("/api/settings", {"account_order": {"claude": [], "codex": [], "local": []}}, h, csrf)

    # Rule: CON-54
    def test_a_photo_stays_in_memory_and_goes_as_an_image_block(self):
        fsid = "fa11fa13-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(fsid, WORK, "photo history")
        h, csrf = self.login()
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(200)
        uploads = HOME / ".cache/dalan/console-uploads"
        before = set(uploads.iterdir()) if uploads.exists() else set()
        status, _, data = self.req("POST", "/api/upload?name=paste.png", {**h, "X-CSRF": csrf}, png)
        self.assertEqual(status, 200)
        up = json.loads(data)
        self.assertNotIn("path", up)
        self.assertTrue(up["image"].startswith("api/image?id="))
        self.assertEqual(set(uploads.iterdir()) if uploads.exists() else set(), before)  # the legacy cache stays empty
        status, r, body = self.req("GET", "/" + up["image"], h)
        self.assertEqual((status, r.getheader("Content-Type"), body), (200, "image/png", png))
        self.assertNotEqual(self.req("GET", "/" + up["image"], self.gw())[0], 200)  # only a signed-in page
        self.assertEqual(self.req("GET", "/api/image?id=nope", h)[0], 404)
        # Claude gets the text and an image block; the bubble gets the photo, the text no path
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=fsid, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "look", "images": [up["image"]]})
        ev, _ = s.until(lambda e: e.get("t") == "user")
        self.assertEqual((ev["text"], ev["images"]), ("look", [f"api/file?id={up['id']}&inline=1"]))  # CON-381: the picture stays, from the store
        ev, _ = s.until(lambda e: e.get("t") == "assistant")
        self.assertEqual(ev["text"], f"got look\n\nAttached file: paste.png image/png:{len(base64.b64encode(png))}")
        sent = next(x for x in fake_log() if isinstance((x.get("message") or {}).get("content"), list))["message"]["content"]
        self.assertEqual(sent[1], {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(png).decode()}})
        self.assertNotIn("console-uploads", json.dumps(sent))
        s.until(lambda e: e.get("t") == "done")
        # CON-54, CON-381: history shows one photo, even with a transcript image and a stored file.
        folder = TMP / "projects" / str(WORK).replace("/", "-")
        with (folder / f"{fsid}.jsonl").open("a") as w:
            w.write(json.dumps({"type": "user", "cwd": str(WORK), "sessionId": fsid, "message": {"role": "user", "content": sent}}) + "\n")
        history = json.loads(self.req("GET", f"/api/history?sid={fsid}", h)[2])["items"]
        photo = next(i for i in history if i.get("text") == "look")
        self.assertEqual(len(photo.get("images", [])) + len(photo.get("files", [])), 1)
        # Codex: a 0600 temp file for the turn, gone after it
        (TMP / "codex.log").write_text("")
        s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
        s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        s.send({"t": "send", "text": "and you", "images": [up["image"]]})
        s.until(lambda e: e.get("t") == "done")
        got = json.loads((TMP / "codex.log").read_text().splitlines()[-1])["images"]
        self.assertEqual([(g["mode"], g["bytes"]) for g in got], [("0o600", png.hex())])
        self.assertFalse(Path(got[0]["path"]).exists())
        self.back_to_claude(s)
        s.send({"t": "close"})
        s.close()

    # Rule: CON-54
    def test_a_photo_in_the_transcript_shows_in_the_history(self):
        sid = "abababab-bbbb-cccc-dddd-eeeeeeeeeeee"
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(50)
        d = TMP / "projects" / str(WORK).replace("/", "-")
        d.mkdir(parents=True, exist_ok=True)
        rows = [{"type": "user", "cwd": str(WORK), "sessionId": sid, "message": {"role": "user", "content": [
                    {"type": "text", "text": "this one"},
                    {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(png).decode()}}]}},
                {"type": "assistant", "cwd": str(WORK), "message": {"content": [{"type": "text", "text": "seen"}]}}]
        (d / f"{sid}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        h, _ = self.login()
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        self.assertEqual([(i["kind"], i["text"]) for i in items], [("user", "this one"), ("assistant", "seen")])
        self.assertEqual(len(items[0]["images"]), 1)
        self.assertNotIn("iVBOR", json.dumps(items))  # a link, not the bytes
        status, r, body = self.req("GET", "/" + items[0]["images"][0], h)
        self.assertEqual((status, r.getheader("Content-Type"), body), (200, "image/png", png))
        self.assertEqual(self.req("GET", f"/api/image?sid={SID_OUT}&ref=0.1", h)[0], 403)  # outside the projects

    # -- chat ---------------------------------------------------------------------------------------------------------
    def run_turn(self, s, first=True):
        if first:  # the state event comes once, when the socket opens
            s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "hi"})
        ev, seen = s.until(lambda e: e.get("t") == "permission")
        self.assertEqual(ev["tool"], "Bash")  # the Read of /etc/passwd was denied by the policy, without asking
        self.assertTrue(any(e.get("t") == "policy_denied" for e in seen))
        s.send({"t": "perm", "id": ev["id"], "allow": True})
        _, seen = s.until(lambda e: e.get("t") == "done")
        kinds = [e.get("t") for e in seen]
        for k in ("permission_done", "result", "delta", "assistant"):
            self.assertIn(k, kinds)
        self.assertEqual(next(e for e in seen if e.get("t") == "result" and e.get("id") == "t2")["text"], "hi")

    # Rule: CON-132
    def test_ask_user_question_gets_real_answers(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        try:
            s.send({"t": "send", "text": "ask me"})
            ev, seen = s.until(lambda e: e.get("t") == "question")
            self.assertFalse(any(e.get("t") == "permission" for e in seen))  # never Allow/Deny
            card = next(e for e in seen if e.get("t") == "tool" and e.get("name") == "AskUserQuestion")
            self.assertEqual(card["summary"], "Which colour? · Which sizes?")  # its questions in words, not JSON
            self.assertEqual([q["header"] for q in ev["questions"]], ["Colour", "Sizes"])
            late, _, _ = self.chat(sid=SID, account="pc")  # a page that opens later sees it waiting
            late.until(lambda e: e.get("t") == "question" and e.get("id") == ev["id"])
            late.close()  # only this page goes; the chat stays
            s.send({"t": "perm", "id": ev["id"], "allow": True})  # Allow alone is no answer
            s.send({"t": "answer", "id": ev["id"], "answers": {"Which colour?": "Green"}})  # one question unanswered: dropped
            s.send({"t": "answer", "id": ev["id"], "answers": {"Which colour?": "Green", "Which sizes?": "S, Teal", "Other?": "x"}})
            done, _ = s.until(lambda e: e.get("t") == "question_done")
            self.assertEqual(done["answers"], {"Which colour?": "Green", "Which sizes?": "S, Teal"})
            result, _ = s.until(lambda e: e.get("t") == "result" and e.get("id") == "t5")
            self.assertTrue(result["text"].startswith('Your questions have been answered: "Which colour?"="Green", "Which sizes?"="S, Teal".'))
            s.until(lambda e: e.get("t") == "done")
            # Cancel: Claude hears that the owner did not answer
            s.send({"t": "send", "text": "ask me"})
            ev, _ = s.until(lambda e: e.get("t") == "question")
            s.send({"t": "answer", "id": ev["id"], "cancel": True})
            done, _ = s.until(lambda e: e.get("t") == "question_done")
            self.assertTrue(done["cancelled"])
            result, _ = s.until(lambda e: e.get("t") == "result" and e.get("id") == "t5")
            self.assertTrue(result["error"])
            self.assertTrue(result["text"].startswith("denied: The owner closed the questions without answering"))
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"})
            s.close()
            time.sleep(0.3)

    # Rule: CON-87
    def test_a_switch_shows_no_exit_of_the_stopped_claude(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        self.run_turn(s)
        s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
        s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        with self.assertRaises(AssertionError):  # the stopped Claude says nothing
            s.until(lambda e: e.get("t") == "exit", timeout=2)
        self.back_to_claude(s)  # CON-97: the shared session keeps its engine
        s.send({"t": "close"})
        s.close()
        time.sleep(0.3)

    # -- CON-92..94: the PR watch ------------------------------------------------------------------------------------
    @staticmethod
    def pr_text(n, state="OPEN", checks=(), title="Add a thing"):
        rollup = [{"__typename": "CheckRun", "name": name, "status": "COMPLETED" if c else "IN_PROGRESS", "conclusion": c or ""}
                  for name, c in checks]
        return json.dumps({"number": n, "title": title, "state": state, "url": f"https://github.com/o/r/pull/{n}", "statusCheckRollup": rollup,
                           "mergeCommit": {"oid": f"5ha{n}"} if state == "MERGED" else None})

    def pr(self, n, **more):
        (GH / f"o_r_{n}.json").write_text(self.pr_text(n, **more))

    def session_prs(self, sid):
        h, _ = self.login()
        _, _, data = self.req("GET", "/api/sessions", h)
        return next(x for x in json.loads(data) if x["id"] == sid).get("prs", [])

    # Rule: CON-92
    # Rule: CON-93
    # Rule: CON-94
    # Rule: CON-112
    def test_the_console_watches_the_pull_requests_of_a_session(self):
        self.assertEqual(cli("prs", "interval", "1")[0], 0)
        self.pr(7, checks=[("build", None), ("lint", "SUCCESS")])
        self.pr(3, state="MERGED", checks=[("build", "SUCCESS")], title="Old one")  # and #99 is no pull request at all
        s, _, _ = self.chat(sid=SID_PR, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "open pr"})
        s.until(lambda e: e.get("t") == "done")
        ev, _ = s.until(lambda e: e.get("t") == "prs" and any(p["n"] == 7 and p["state"] == "pending" for p in e["list"]))
        p7 = next(p for p in ev["list"] if p["n"] == 7)
        self.assertEqual((p7["repo"], p7["url"], p7["title"]), ("o/r", "https://github.com/o/r/pull/7", "Add a thing"))
        time.sleep(2.5)  # several checks: the merged #3 is gone and never told
        self.assertEqual([p["n"] for p in self.session_prs(SID_PR)], [7])
        # CI passes: the open chat is told once, as a console message; an archived session stays archived (CON-112)
        h, csrf = self.login()
        self.post("/api/sessions/archive", {"sid": SID_PR, "archived": True}, h, csrf)
        self.pr(7, checks=[("build", "SUCCESS"), ("lint", "SUCCESS")])
        told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
        self.assertTrue(told["text"].startswith("[Console PR watch] PR #7 (o/r)"), told["text"])
        self.assertIn("passed", told["text"])
        s.until(lambda e: e.get("t") == "done")
        self.assertTrue(next(x for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] == SID_PR)["archived"])
        self.post("/api/sessions/archive", {"sid": SID_PR, "archived": False}, h, csrf)
        self.assertEqual(self.session_prs(SID_PR)[0]["state"], "success")
        # CI runs again (a push or a rerun) and passes again: told again
        self.pr(7, checks=[("build", None), ("lint", "SUCCESS")])
        s.until(lambda e: e.get("t") == "prs" and e["list"] and e["list"][0]["state"] == "pending")
        self.pr(7, checks=[("build", "SUCCESS"), ("lint", "SUCCESS")])
        again, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
        self.assertIn("passed", again["text"])
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"})
        s.close()
        time.sleep(0.5)
        # CI fails with no chat open: the console opens the session itself (--resume) and tells it
        (TMP / "fake.log").write_text("")
        self.pr(7, checks=[("build", "FAILURE"), ("lint", "SUCCESS")])
        msg = None
        for _ in range(100):
            msgs = [x["message"]["content"] for x in fake_log() if x.get("type") == "user" and isinstance(x["message"]["content"], str)]
            if msgs:
                msg = msgs[-1]
                break
            time.sleep(0.1)
        self.assertIsNotNone(msg, "the session was not told")
        self.assertIn("CI failed: build", msg)
        self.assertNotIn("lint", msg)
        started = [x for x in fake_log() if "argv" in x][-1]
        self.assertEqual(started["argv"][started["argv"].index("--resume") + 1], SID_PR)
        self.assertIn("watches", started["argv"][started["argv"].index("--append-system-prompt") + 1])
        # merged: told once, the badge turns violet and stays for pr_watch_keep
        self.pr(7, state="MERGED", checks=[("build", "SUCCESS"), ("lint", "SUCCESS")])
        for _ in range(100):
            if any("was merged" in x["message"]["content"] for x in fake_log() if x.get("type") == "user" and isinstance(x["message"]["content"], str)):
                break
            time.sleep(0.1)
        time.sleep(2.5)
        merged = [x for x in fake_log() if x.get("type") == "user" and "was merged" in str(x["message"]["content"])]
        self.assertEqual(len(merged), 1)
        self.assertEqual(self.session_prs(SID_PR)[0]["state"], "merged")
        code, out = cli("prs")
        self.assertIn("PR #7", out)
        cli("prs", "interval", "60")
        late, _, _ = self.chat(sid=SID_PR, account="pc")  # the console's own chat: close it
        late.until(lambda e: e.get("t") == "state")
        late.send({"t": "close"})
        late.close()
        time.sleep(0.3)

    # Rule: CON-77
    def test_a_late_page_sees_every_text_and_tool_of_a_long_turn(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "long turn"})
        s.until(lambda e: e.get("t") == "done", timeout=30)
        late, _, _ = self.chat(sid=SID, account="pc")
        hello, _ = late.until(lambda e: e.get("t") == "hello")
        self.assertEqual(hello["lost"], 0)
        _, back = late.until(lambda e: e.get("t") == "done")
        texts = [e["text"] for e in back if e.get("t") == "assistant"]
        self.assertEqual(texts[-2:], ["text one", "text two"])
        self.assertIn("t7", [e.get("id") for e in back if e.get("t") == "tool"])
        self.assertEqual([e for e in back if e.get("t") == "delta"], [])  # the pieces of a finished text are gone
        for x in (late, s):
            x.send({"t": "close"})
            x.close()
        time.sleep(0.3)

    # Rule: CON-27
    def test_chat_turn_with_permissions(self):
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=SID, account="pc")
        self.assertEqual(s.status, 200)
        self.run_turn(s)
        started = [x for x in fake_log() if "argv" in x][-1]
        self.assertIn("--resume", started["argv"])
        self.assertEqual(started["token"], "")  # pc: "" even with another token in the user settings and the env
        self.assertEqual(started["env_token"], "")
        self.assertEqual(started["settings_mode"], "0o600")
        settings = started["argv"][started["argv"].index("--settings") + 1]
        self.assertTrue(settings.startswith(str(CONSOLE / "runtime")))
        s.send({"t": "close"})
        s.close()
        time.sleep(0.5)
        self.assertFalse(Path(settings).exists())

    # Rule: CON-251
    def test_full_access_never_asks(self):
        sid = "c2512512-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "full access")
        self.post("/api/settings", {"main_mode": "bypassPermissions"})
        h, csrf = self.login()
        try:
            # a chat the console opens by itself (a thread's report, the owner's thread control, a PR, a resume) runs on
            # the PC's permissions, never on "default"
            (TMP / "fake.log").write_text("")
            self.post("/api/threads/control", {"sid": sid, "title": "none", "action": "stop"}, h, csrf)
            argv = argv_of(lambda a: sid in a)
            self.assertEqual(argv[argv.index("--permission-mode") + 1], "bypassPermissions")
            allowed = lambda: sum(1 for x in fake_log() if x.get("type") == "control_response" and x["response"]["request_id"] == "r2"
                                  and x["response"]["response"]["behavior"] == "allow")
            # on Full access no Bash card ever shows: allowed at once; the deny rules still stop the Read of /etc/passwd
            s, _, _ = self.chat(sid=sid, account="pc", engine="claude", mode="bypassPermissions")
            try:
                s.until(lambda e: e.get("t") == "state" and not e.get("busy"), timeout=20)
                s.send({"t": "send", "text": "hi"})
                _, seen = s.until(lambda e: e.get("t") == "policy_denied", timeout=20)
                _, rest = s.until(lambda e: e.get("t") == "done", timeout=20)
                self.assertFalse([e for e in seen + rest if e.get("t") == "permission"])
                end = time.time() + 10
                while allowed() < 1 and time.time() < end: time.sleep(0.2)
                self.assertEqual(allowed(), 1)  # the Bash call allowed at once, no one asked
            finally:
                s.send({"t": "close"}); s.close(); time.sleep(0.3)
        finally:
            self.post("/api/settings", {"main_mode": "auto"})

    # Rule: CON-90
    def test_a_local_model_runs_bare(self):
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=SID, account="pc")
        setup = lambda model: s.send({"t": "config", "engine": "claude", "model": model, "effort": "default", "mode": "default"})
        try:
            self.run_turn(s)
            self.assertNotIn("--bare", [x for x in fake_log() if "argv" in x][-1]["argv"])  # a Claude account: the full prompt
            setup("ollama:fake-local")
            s.until(lambda e: e.get("t") == "state" and e.get("model") == "ollama:fake-local")
            s.send({"t": "send", "text": "hi"})
            ev, seen = s.until(lambda e: e.get("t") == "permission")
            self.assertTrue(any(e.get("t") == "policy_denied" for e in seen))  # the deny rules still stop the Read of /etc/passwd
            s.send({"t": "perm", "id": ev["id"], "allow": True})
            s.until(lambda e: e.get("t") == "done")
            argv = [x for x in fake_log() if "argv" in x][-1]["argv"]
            self.assertIn("--bare", argv)
            self.assertEqual(argv[argv.index("--model") + 1], "fake-local")
            for flag in ("--settings", "--append-system-prompt"):
                self.assertIn(flag, argv)
        finally:  # the shared session goes back to Claude for the other tests
            setup("default")
            s.until(lambda e: e.get("t") == "state" and e.get("model") == "opus")  # CON-419: never "default"
            s.send({"t": "close"})
            s.close()

    # Rule: CON-27
    def test_token_account_and_switch_resume_same_session(self):
        self.post("/api/accounts/add", {"name": "tok", "token": TOKEN})
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=SID, account="tok")
        mine = lambda: [x for x in fake_log() if "argv" in x and SID in x["argv"] and "--fork-session" not in x["argv"]]  # this chat's own Claude (a thread may start too, CON-224)
        self.run_turn(s)
        first = mine()[-1]
        self.assertEqual((first["token"], first["env_token"]), (TOKEN, TOKEN))
        before = len(mine())  # 2 when the first message made this chat the main session: its Claude started again (CON-152)
        s.send({"t": "account", "name": "pc"})
        s.until(lambda e: e.get("t") == "state" and e.get("account") == "pc")
        end = time.time() + 10
        while len(mine()) <= before and time.time() < end:  # the new process logs itself
            time.sleep(0.05)
        self.assertGreater(len(mine()), before)
        last = mine()[-1]
        self.assertEqual(last["argv"][last["argv"].index("--resume") + 1], SID)
        self.assertEqual(last["token"], "")
        s.send({"t": "close"})
        s.close()

    # Rule: CON-95
    def test_every_account_pick_is_answered_at_once(self):
        self.post("/api/accounts/add", {"name": "tok", "token": TOKEN})
        h, _ = self.login()
        self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["switch_wait"], 5)  # the setting the page waits
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "account", "name": "pc"})  # the account in use: still answered, so the page stops waiting
        s.until(lambda e: e.get("t") == "state" and e.get("account") == "pc" and "next_account" in e and e["next_account"] is None)
        s.send({"t": "send", "text": "hi"})
        ev, _ = s.until(lambda e: e.get("t") == "permission")  # Claude is answering
        s.send({"t": "account", "name": "tok"})
        s.until(lambda e: e.get("t") == "state" and e.get("account") == "pc" and e.get("next_account") == "tok", timeout=3)
        s.send({"t": "perm", "id": ev["id"], "allow": True})
        s.until(lambda e: e.get("t") == "state" and e.get("account") == "tok" and e.get("next_account") is None)
        s.send({"t": "close"})
        s.close()
        self.post("/api/accounts/remove", {"name": "tok"})

    # Rule: CON-224
    def test_a_thread_takes_the_main_chats_account_only_when_it_starts_or_goes_on(self):
        main = "a7a7a7a7-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the accounts")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/accounts/add", {"name": "tok", "token": TOKEN})
        self.post("/api/accounts/add", {"name": "tok2", "token": TOKEN})
        self.post("/api/settings", {"threads": True, "thread_max": 3})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        by_hand = None
        try:
            s.until(lambda e: e.get("t") == "state")
            # Done one and Hand one each finish a task and keep a second one queued after Busy one (CON-324: a thread takes a
            # new task only while it is at work, so the one that goes on later is queued now)
            s.send({"t": "send", "id": "fa1", "text": self.say("Planned.", self.hand("Done one", "worker fa"), self.hand("Busy one", "worker fb wait 10"),
                self.hand("Hand one", "worker fc"), self.hand("Done one", "worker fa again", after=["Busy one"]), self.hand("Hand one", "worker fc again", after=["Busy one"]))})
            s.until(lambda e: e.get("t") == "done")
            first = lambda x: x["tasks"][0]["state"] == "done" and x.get("sid")
            t = self.wait_threads(main, h, lambda t: len(t) == 3 and first(t["Done one"]) and first(t["Hand one"]) and t["Busy one"]["state"] == "working")
            done_sid = t["Done one"]["sid"]
            # the owner picks one thread's account by hand: it keeps it
            by_hand, _, _ = self.chat(sid=t["Hand one"]["sid"], account="pc", engine="claude")
            by_hand.until(lambda e: e.get("t") == "state")
            by_hand.send({"t": "account", "name": "tok2"})
            by_hand.until(lambda e: e.get("t") == "state" and e.get("account") == "tok2")
            before = len(fake_log())
            s.send({"t": "account", "name": "tok"})
            _, seen = s.until(lambda e: e.get("t") == "state" and e.get("account") == "tok" and e.get("next_account") is None)
            # nothing moves now: the waiting thread is never woken, the working one is not cut, no toast for a thread
            t = self.threads_of(main, h)
            self.assertEqual(t["Busy one"]["state"], "working")
            self.assertFalse([e for e in seen if e.get("t") == "thread_account"])
            self.assertEqual((t["Done one"]["account"], t["Busy one"]["account"], t["Hand one"]["account"]), ("pc", "pc", "tok2"))
            woken = [x for x in fake_log()[before:] if ("argv" in x and done_sid in x["argv"]) or (x.get("type") == "user" and "compact" in json.dumps(x))]
            self.assertEqual(woken, [])
            # Busy one ends: just before its queued task goes on, the thread takes the main chat's account; a hand pick stays
            done2 = lambda x: len(x["tasks"]) == 2 and x["tasks"][1]["state"] == "done"
            t = self.wait_threads(main, h, lambda t: t["Busy one"]["state"] == "done" and done2(t["Done one"]) and done2(t["Hand one"]), timeout=40)
            self.assertEqual((t["Done one"]["account"], t["Busy one"]["account"], t["Hand one"]["account"]), ("tok", "pc", "tok2"))
            self.assertTrue([x for x in fake_log()[before:] if "argv" in x and done_sid in x["argv"] and x["token"] == TOKEN])
        finally:
            for c in (s, by_hand):
                if c:
                    c.send({"t": "close"}); c.close()
            time.sleep(0.3)
            self.post("/api/accounts/remove", {"name": "tok"})
            self.post("/api/accounts/remove", {"name": "tok2"})

    # Rule: CON-104
    # Rule: CON-251
    def test_a_setup_picked_while_answering_is_kept_for_the_next_message(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "hi"})
        ev, _ = s.until(lambda e: e.get("t") == "permission")  # Claude is answering
        s.send({"t": "config", "engine": "claude", "model": "default", "effort": "default", "mode": "bypassPermissions"})
        _, seen = s.until(lambda e: e.get("t") == "state" and e.get("mode") == "bypassPermissions", timeout=3)  # kept, not refused
        self.assertFalse(any(e.get("t") == "error" for e in seen))
        s.send({"t": "perm", "id": ev["id"], "allow": True})
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "send", "text": "hi"})  # the next message runs with it
        _, seen = s.until(lambda e: e.get("t") == "done")
        self.assertFalse([e for e in seen if e.get("t") == "permission"])  # CON-251: Full access never asks
        argv = [x for x in fake_log() if "argv" in x][-1]["argv"]
        self.assertEqual(argv[argv.index("--permission-mode") + 1], "bypassPermissions")
        s.send({"t": "config", "engine": "claude", "model": "default", "effort": "default", "mode": "default"})  # back, for the other tests
        s.until(lambda e: e.get("t") == "state" and e.get("mode") == "default")
        s.send({"t": "close"})
        s.close()
        time.sleep(0.3)

    # Rule: CON-98
    def test_a_full_account_marks_the_chat_limited_with_its_reset(self):
        h, _ = self.login()
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        later = int(time.time()) + 3  # short: the next message waits for this reset (CON-277), then runs
        s.send({"t": "send", "text": f"hit limit {later}"})
        ev, _ = s.until(lambda e: e.get("t") == "state" and e.get("limited"))
        self.assertEqual(datetime.fromisoformat(ev["limited_until"]).timestamp(), later)
        card = next(x for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] == SID)
        self.assertTrue(card["limited"])
        self.assertEqual(datetime.fromisoformat(card["limited_until"]).timestamp(), later)
        # a reset time that has passed: no longer limited (the message is held until the reset above, then goes)
        s.send({"t": "send", "text": f"hit limit {int(time.time()) - 5}"})
        sent, _ = s.until(lambda e: e.get("t") == "unqueued", timeout=20)  # not the first turn's done: the held one goes after the reset
        self.assertTrue(sent["sent"])
        card = next(x for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] == SID)
        self.assertFalse(card.get("limited", False))
        time.sleep(0.5)  # its answer comes before the close
        s.send({"t": "close"})
        s.close()

    # Rule: CON-277
    def test_a_message_sent_at_the_limit_waits_and_can_be_deleted_before_it_runs(self):
        s, _, _ = self.chat(cwd=str(WORK), account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "id": "lim", "text": f"hit limit {int(time.time()) + 8}"})  # room for a slow runner to send both before the reset
        ev, _ = s.until(lambda e: e.get("t") == "state" and e.get("limited"))
        sid = ev["sid"]
        (TMP / "fake.log").write_text("")
        for qid, text in (("h1", "held one never runs"), ("h2", "held two runs later")):
            s.send({"t": "send", "id": qid, "text": text})
            ack, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == qid)
            self.assertTrue(ack["ok"])
            shown = [e for e in seen if e.get("t") == "user" and e.get("qid") == qid]
            self.assertTrue(shown and shown[0]["queued"], seen)
        s.send({"t": "unqueue", "id": "h1"})
        gone, _ = s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "h1")
        self.assertTrue(gone["removed"])
        s.send({"t": "unqueue", "id": "h1"})  # already gone: nothing to remove
        again, _ = s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "h1")
        self.assertFalse(again["removed"])
        # a page that joins now sees the message that still waits
        s2, _, _ = self.chat(sid=sid, account="pc")
        s2.until(lambda e: e.get("t") == "user" and e.get("qid") == "h2" and e.get("queued"))
        s2.close()
        # the limit resets: the held message goes by itself, the deleted one never
        sent, _ = s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "h2", timeout=30)
        self.assertTrue(sent["sent"])
        said = lambda: json.dumps([x.get("message") for x in fake_log() if x.get("type") == "user"])
        for _ in range(100):  # its done may come before "unqueued": the fake answers at once
            if "held two runs later" in said():
                break
            time.sleep(0.1)
        said = said()
        self.assertIn("held two runs later", said)
        self.assertNotIn("held one never runs", said)
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-348
    # Rule: CON-349
    def test_a_limit_holds_only_its_model_and_another_model_sends_the_held_message(self):
        s, _, _ = self.chat(cwd=str(WORK), account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "id": "pm0", "text": f"hit limit {int(time.time()) + 300}"})
        s.until(lambda e: e.get("t") == "state" and e.get("limited"))
        s.until(lambda e: e.get("t") == "done")
        (TMP / "fake.log").write_text("")
        s.send({"t": "send", "id": "pm1", "text": "say held then sent on sonnet"})
        _, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "pm1")
        self.assertTrue([e for e in seen if e.get("t") == "user" and e.get("qid") == "pm1" and e.get("queued")], seen)
        # another model: the held message goes now (CON-349), and the chat is not shown as limited there
        s.send({"t": "config", "engine": "claude", "model": "sonnet", "effort": "default", "mode": "default"})
        st, _ = s.until(lambda e: e.get("t") == "state" and e.get("model") == "sonnet")
        self.assertFalse(st["limited"])
        sent, _ = s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "pm1", timeout=10)
        self.assertTrue(sent["sent"])
        s.until(lambda e: e.get("t") == "done")
        self.assertIn("held then sent on sonnet", json.dumps([x.get("message") for x in fake_log() if x.get("type") == "user"]))
        # back on the limited model before its reset: it is limited again and a new message waits (CON-348)
        s.send({"t": "config", "engine": "claude", "model": "default", "effort": "default", "mode": "default"})
        st, _ = s.until(lambda e: e.get("t") == "state" and e.get("model") == "opus")
        self.assertTrue(st["limited"])
        s.send({"t": "send", "id": "pm2", "text": "say waits on the limited model"})
        _, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "pm2")
        self.assertTrue([e for e in seen if e.get("t") == "user" and e.get("qid") == "pm2" and e.get("queued")], seen)
        s.send({"t": "unqueue", "id": "pm2"})
        s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "pm2")
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    def codex_runs(self, *words):
        """The first of `words` in each run of the fake Codex, in order (its answer to a run is one turn)."""
        return [w for x in codex_log() if "prompt" in x and "--ephemeral" not in x["argv"] for w in words if w in x["prompt"]]

    def busy_codex(self, text, **q):
        """A new Codex chat that answers `text` for some seconds; (its stream, the session)."""
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(**{"cwd": str(WORK), "account": "pc", "engine": "codex", "model": "default", "codex_account": "pc", **q})
        s.until(lambda e: e.get("t") == "state")
        self.post("/api/settings", {"main_engine": "claude"})  # CON-321: the Codex pick made Codex the one default
        s.send({"t": "send", "id": "cq" + os.urandom(4).hex(), "text": text})
        return s, s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]

    def queue_up(self, s, qid, text, **more):
        """Send it while Codex answers: taken at once, shown as waiting for the answer; its event."""
        s.send({"t": "send", "id": qid, "text": text, **more})
        ack, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == qid)
        self.assertTrue(ack["ok"], seen)
        shown = [e for e in seen if e.get("t") == "user" and e.get("qid") == qid]
        self.assertEqual([(e["queued"], e.get("why")) for e in shown], [(True, "answer")], seen)
        return shown[0]

    def owner_rows_on_return(self, sid):
        """CON-317: read the history, then only what a page actually uses from Join after that mark."""
        h, _ = self.login()
        status, _, raw = self.req("GET", f"/api/history?sid={sid}", h)
        self.assertEqual(status, 200, raw[:200])
        page = json.loads(raw)
        rows = [i["text"] for i in page["items"] if i["kind"] == "user"]
        stream, _, _ = self.chat(sid=sid, account="pc")
        try:
            _, events = stream.until(lambda e: e.get("t") == "state" and not e.get("n"))
            rows.extend(e["text"] for e in events if e.get("t") == "user"
                        and (not e.get("n") or e["n"] > page.get("seq", 0)))
            return rows
        finally:
            stream.close()

    # Rule: CON-61, CON-113
    def test_chat_checks_its_own_stream_and_acknowledges_after_a_slow_write(self):
        sid = "abababab-4361-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "start")
        s, h, csrf = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "ping"})
            pong, _ = s.until(lambda e: e.get("t") == "pong")
            self.assertNotIn("n", pong)  # a probe does not enter the chat's backlog
            # The fake stops reading for two seconds. A second message larger than the pipe cannot be written yet.
            png = b"\x89PNG\r\n\x1a\n" + os.urandom(262144)
            photo = json.loads(self.req("POST", "/api/upload?name=pipe.png", {**h, "X-CSRF": csrf}, png)[2])
            before = time.monotonic()
            s.send({"t": "send", "id": "c43pipe", "text": "slow work"},
                   {"t": "send", "id": "c43large", "text": "plain large", "images": [photo["image"]]})
            ack, events = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "c43large")
            print("CON-113 two sends, slow reader, seconds to second ack:", round(time.monotonic() - before, 2), flush=True)
            self.assertTrue(ack["ok"])
            self.assertEqual([e.get("qid") for e in events if e.get("t") == "user"], ["c43pipe", "c43large"])
        finally:
            s.send({"t": "close"}); s.close()

    # Rule: CON-273, CON-317
    def test_return_during_a_summary_shows_both_waiting_messages(self):
        s, _, _ = self.chat(cwd=str(WORK), account="pc", engine="codex", model="default", codex_account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "text": "keep me delay summary", "id": "c43old"})
            sid = s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]
            s.until(lambda e: e.get("t") == "done")
            words = ["keep me after one", "keep me after two"]
            s.send({"t": "clear"}, *[{"t": "send", "text": word, "id": f"c43sum{i}"} for i, word in enumerate(words)])
            s.until(lambda e: e.get("t") == "ack" and e.get("id") == "c43sum1" and e.get("queued"))
            self.assertEqual(self.owner_rows_on_return(sid)[-2:], words)
            s.until(lambda e: e.get("t") == "clear" and e.get("state") == "done")
            for _ in words:
                s.until(lambda e: e.get("t") == "done")
            self.assertEqual(self.owner_rows_on_return(sid), words)
        finally:
            s.send({"t": "close"}); s.close()
            self.post("/api/settings", {"main_engine": "claude"})

    # Rule: CON-317, CON-615
    def test_return_during_codex_before_rollout_and_on_queue_release(self):
        first = "slow work keep me defer rollout first"
        second = "slow work defer rollout second"
        s, sid = self.busy_codex(first)
        try:
            self.queue_up(s, "return-c43", second)
            with self.subTest(stage="answer and queue"):
                rows = self.owner_rows_on_return(sid)
                self.assertEqual([x for x in rows if x in (first, second)], [first, second], rows)
            s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "return-c43", timeout=30)
            with self.subTest(stage="released before transcript"):
                rows = self.owner_rows_on_return(sid)
                self.assertEqual([x for x in rows if x in (first, second)], [first, second], rows)
            s.until(lambda e: e.get("t") == "done", timeout=30)
            rows = self.owner_rows_on_return(sid)
            self.assertEqual([x for x in rows if x in (first, second)], [first, second], rows)
        finally:
            s.send({"t": "close"}); s.close()

    # Rule: CON-317, CON-492
    def test_return_during_claude_then_restart_before_transcript(self):
        sid = "abababab-4317-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "start")
        s, _, _ = self.chat(sid=sid, account="pc")
        text = "plain before the transcript"
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "c43slow", "text": "slow work"})
            s.until(lambda e: e.get("t") == "ack" and e["id"] == "c43slow")
            s.send({"t": "send", "id": "c43late", "text": text})
            ack, _ = s.until(lambda e: e.get("t") == "ack" and e["id"] == "c43late")
            self.assertTrue(ack["ok"])
            self.assertEqual(self.owner_rows_on_return(sid).count(text), 1)
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.close()
        self.restart_server()
        self.assertEqual(self.owner_rows_on_return(sid).count(text), 1)

    # Rule: CON-615
    def test_messages_sent_while_codex_answers_wait_and_go_one_at_a_time_in_order(self):
        h, csrf = self.login()
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(60)
        photo = json.loads(self.req("POST", "/api/upload?name=q.png", {**h, "X-CSRF": csrf}, png)[2])
        paper = json.loads(self.req("POST", "/api/upload?name=q.txt", {**h, "X-CSRF": csrf}, b"queued words")[2])
        s, sid = self.busy_codex("slow work keep me")
        self.queue_up(s, "cqa1", "slow work, first in line")
        shown = self.queue_up(s, "cqa2", "say second in line", images=[photo["image"], paper["link"]])
        self.assertEqual((len(shown["images"]), [f["name"] for f in shown["files"]]), (1, ["q.txt"]))
        self.queue_up(s, "cqa3", "say third in line")
        # an id that comes again (its ack was lost) is not taken twice
        s.send({"t": "send", "id": "cqa1", "text": "slow work, first in line"})
        _, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cqa1")
        self.assertFalse([e for e in seen if e.get("t") == "user"], seen)
        # a photo that is gone is refused now, not later
        s.send({"t": "send", "id": "cqa4", "text": "no photo", "images": ["/api/image/gone"]})
        no, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cqa4")
        self.assertFalse(no["ok"])
        # a page that joins now sees them all, in order
        s2, _, _ = self.chat(sid=sid, account="pc")
        waits, want = [], ["cqa1", "cqa2", "cqa3"]
        while set(waits) != set(want):
            waits.append(s2.until(lambda e: e.get("t") == "user" and e.get("queued"))[0]["qid"])
        self.assertEqual(waits, want)
        s2.close()
        # each goes after the answer before it
        first, seen = s.until(lambda e: e.get("t") == "unqueued", timeout=30)
        self.assertEqual((first["qid"], first["sent"], [e["t"] for e in seen if e["t"] == "done"]), ("cqa1", True, ["done"]))
        time.sleep(1)
        self.assertEqual(self.codex_runs("first in line", "second in line", "third in line"), ["first in line"])
        for qid in ("cqa2", "cqa3"):
            sent, seen = s.until(lambda e: e.get("t") == "unqueued", timeout=30)
            self.assertEqual((sent["qid"], sent["sent"], [e["t"] for e in seen if e["t"] == "done"]), (qid, True, ["done"]))
        s.until(lambda e: e.get("t") == "done")
        self.assertEqual(self.codex_runs("first in line", "second in line", "third in line"), ["first in line", "second in line", "third in line"])
        run = next(x for x in codex_log() if "second in line" in x.get("prompt", ""))
        self.assertEqual([i["bytes"] for i in run["images"]], [png.hex()])
        self.assertIn("Attached file: ", run["prompt"])
        s.send({"t": "send", "id": "cqa2", "text": "say second in line"})  # it ran: still the same message
        self.assertTrue(s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cqa2")[0]["ok"])
        time.sleep(0.5)
        self.assertEqual(self.codex_runs("second in line"), ["second in line"])
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-615
    def test_stop_ends_the_answer_and_the_next_waiting_message_goes(self):
        s, _ = self.busy_codex("slow work keep me")
        self.queue_up(s, "cqs1", "say after the stop")
        t0 = time.time()
        s.send({"t": "interrupt"})
        sent, _ = s.until(lambda e: e.get("t") == "unqueued")
        self.assertTrue(sent["sent"] and sent["qid"] == "cqs1" and time.time() - t0 < 3, sent)
        s.until(lambda e: e.get("t") == "done")
        self.assertEqual(self.codex_runs("after the stop"), ["after the stop"])
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-616
    def test_messages_that_wait_for_codex_survive_a_restart_with_their_files(self):
        h, csrf = self.login()
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(60)
        photo = json.loads(self.req("POST", "/api/upload?name=r.png", {**h, "X-CSRF": csrf}, png)[2])
        paper = json.loads(self.req("POST", "/api/upload?name=r.txt", {**h, "X-CSRF": csrf}, b"kept words")[2])
        s, sid = self.busy_codex("slow work keep me")
        self.queue_up(s, "cqr1", "say one over the restart", images=[photo["image"], paper["link"]])
        self.queue_up(s, "cqr2", "say two over the restart")
        s.close()
        self.restart_server()
        words = ("one over the restart", "two over the restart")
        for _ in range(200):  # no page is open: they go by themselves
            if len(self.codex_runs(*words)) == 2:
                break
            time.sleep(0.1)
        self.assertEqual(self.codex_runs(*words), list(words))
        run = next(x for x in codex_log() if words[0] in x.get("prompt", ""))
        self.assertEqual([i["bytes"] for i in run["images"]], [png.hex()])
        self.assertIn("Attached file: ", run["prompt"])
        self.assertIn(sid, run["argv"])  # the same session goes on
        time.sleep(1)
        s, _, _ = self.chat(sid=sid, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "id": "cqr1", "text": "say one over the restart"})  # its ack was lost with the console
        ack, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cqr1")
        self.assertTrue(ack["ok"])
        s.send({"t": "close"}); s.close(); time.sleep(0.3)
        self.restart_server()  # nothing is left to send
        time.sleep(2)
        self.assertEqual(self.codex_runs(*words), list(words))

    # Rule: CON-617
    def test_a_message_that_waited_for_the_answer_says_when_it_waits_for_a_limit(self):
        self.post("/api/codex-accounts/add", {"name": "cqlim", "way": "key", "key": "sk-proj-" + "l" * 30})
        s = None
        try:
            s, sid = self.busy_codex("keep me", codex_account="cqlim")
            s.until(lambda e: e.get("t") == "done")
            (TMP / "plays").mkdir(exist_ok=True)
            (TMP / "plays" / f"main-{sid}.json").write_text(json.dumps([{"on": "answer the wall", "wait": 3, "error": "You've hit your usage limit."}]))
            reset = int(time.time()) + 12
            self.quota("cqlim", {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 100, "resetsAt": reset}}}})
            s.send({"t": "send", "id": "cql0", "text": "answer the wall"})
            s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cql0")
            self.queue_up(s, "cql1", "say after the wall")
            again, seen = s.until(lambda e: e.get("t") == "user" and e.get("qid") == "cql1")
            self.assertEqual((again["queued"], again["why"]), (True, "limit"), seen)
            self.assertTrue([e for e in seen if e.get("t") == "done"], seen)
            self.assertEqual(self.codex_runs("after the wall"), [])
            sent, _ = s.until(lambda e: e.get("t") == "unqueued", timeout=30)
            self.assertTrue(sent["sent"] and time.time() >= reset, sent)
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(self.codex_runs("after the wall"), ["after the wall"])
        finally:
            if s:
                s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/codex-accounts/remove", {"name": "cqlim"})

    # Rule: CON-351
    def test_a_free_model_never_waits_for_a_limit(self):
        h, csrf = self.login()
        self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["models"]["free"], ["*instant*"])
        for bad in ["two words", "", "x" * 81]:
            self.assertEqual(self.post("/api/settings", {"free_models": [bad]}, h, csrf)[0], 400, bad)
        status, st = self.post("/api/settings", {"free_models": ["*instant*", "son*"]}, h, csrf)
        self.assertEqual(status, 200, st)
        self.assertEqual(st["models"]["free"], ["*instant*", "son*"])
        s, _, _ = self.chat(cwd=str(WORK), account="pc", model="sonnet")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "fm0", "text": f"hit limit {int(time.time()) + 300}"})
            _, seen = s.until(lambda e: e.get("t") == "done")
            self.assertFalse([e for e in seen if e.get("t") == "state" and e.get("limited")], seen)
            s.send({"t": "send", "id": "fm1", "text": "say free model goes now"})
            ack, seen = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "fm1")
            self.assertTrue(ack["ok"])
            self.assertFalse(ack.get("queued"))
            self.assertFalse([e for e in seen if e.get("t") == "user" and e.get("queued")], seen)
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"free_models": ["*instant*"]}, h, csrf)

    # Rule: CON-285, CON-286
    def test_reactions_the_owners_are_kept_and_claudes_marker_never_shows(self):
        s, h, _ = self.chat(cwd=str(WORK), account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "id": "r1", "text": "say Looks good. [[console:react 👀]]"})
        ev, seen = s.until(lambda e: e.get("t") == "assistant")
        self.assertEqual(ev["text"], "Looks good.")
        self.assertEqual(ev["react"], "👀")
        sid = next(e["sid"] for e in seen if e.get("t") == "init")
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "send", "id": "r2", "text": "say Fine [[console:react 💩]]"})  # not a quick pick: stripped, no reaction
        ev, _ = s.until(lambda e: e.get("t") == "assistant")
        self.assertEqual(ev["text"], "Fine")
        self.assertIsNone(ev.get("react"))
        s.until(lambda e: e.get("t") == "done")
        for m in ({"key": "a-abc1", "emoji": "👍", "on": True}, {"key": "a-abc1", "emoji": "❤", "on": True},
                  {"key": "a-abc1", "emoji": "💩", "on": True}, {"key": "bad key!", "emoji": "👍", "on": True},
                  {"key": "a-abc2", "emoji": "🎉", "on": True}, {"key": "a-abc2", "emoji": "🎉", "on": False}):
            s.send({"t": "react", **m})
        s.send({"t": "send", "id": "r3", "text": "say ok"})  # the stream is in order: the reactions are kept before this answer
        s.until(lambda e: e.get("t") == "done")
        transcript(sid, WORK, "say ok")  # the fake claude writes none; history needs the session's file
        code, _, body = self.req("GET", f"/api/history?sid={sid}", h)
        self.assertEqual(code, 200, body)
        reply = json.loads(body)
        self.assertEqual(reply["reactions"], {"a-abc1": ["👍", "❤️"]})
        s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-99
    def test_a_compact_shows_its_tokens_and_the_context_meter(self):
        sid = "c1c1c1c1-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "compact me")
        s, h, _ = self.chat(sid=sid, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "/compact"})
        ev, seen = s.until(lambda e: e.get("t") == "compact" and e.get("state") == "done")
        self.assertTrue(any(e.get("t") == "compact" and e.get("state") == "start" for e in seen))
        self.assertEqual((ev["pre"], ev["post"], ev["trigger"], ev.get("why")), (60000, 5000, "manual", None))
        self.assertTrue(any(e.get("t") == "ctx" and e["used"] == 5000 for e in seen))
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"})
        s.close()
        # reopened: the line from the transcript in its place, the summary is not a message
        with open(TMP / "projects" / str(WORK).replace("/", "-") / f"{sid}.jsonl", "a") as f:
            for r in ({"type": "system", "subtype": "compact_boundary", "compactMetadata": {"trigger": "auto", "preTokens": 150000, "postTokens": 9000}},
                      {"type": "user", "isCompactSummary": True, "message": {"role": "user", "content": "This session is being continued from a previous one."}},
                      {"type": "user", "message": {"role": "user", "content": "after"}}):
                f.write(json.dumps(r) + "\n")
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        c = next(i for i in items if i["kind"] == "compact")
        self.assertEqual((c["trigger"], c["pre"], c["post"]), ("auto", 150000, 9000))
        self.assertFalse(any("being continued" in i.get("text", "") for i in items))
        self.assertEqual((items[-1]["kind"], items[-1]["text"]), ("user", "after"))

    # Rule: CON-272, CON-273, CON-274
    def test_summarize_and_clear_keeps_the_session_and_sends_the_waiting_message_after(self):
        sid = "c9c9c9c9-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "old work")
        s, h, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            (TMP / "fake.log").write_text("")
            s.send({"t": "clear"})
            s.until(lambda e: e.get("t") == "clear" and e.get("state") == "start")
            s.until(lambda e: e.get("t") == "state" and e.get("clearing"))
            # CON-273: a message sent meanwhile waits in the console, then goes out after the summary
            s.send({"t": "send", "id": "cl1", "text": "plain next step"})
            ack, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "cl1")
            self.assertEqual((ack["ok"], ack.get("queued")), (True, True))
            done, _ = s.until(lambda e: e.get("t") == "clear" and e.get("state") == "done", timeout=15)
            self.assertEqual((done["summary"]["kind"], done["summary"]["open"], done["summary"]["decisions"], done["summary"]["questions"]),
                             ("summary", ["Finish the login page"], ["Keep the green button"], []))
            st, _ = s.until(lambda e: e.get("t") == "state" and not e.get("clearing"))
            self.assertEqual((st["sid"], st["queued"]), (sid, []))  # the same session; the queue goes out now
            s.until(lambda e: e.get("t") == "user" and e.get("text") == "plain next step")
            s.until(lambda e: e.get("t") == "done")
            sent = [x["message"]["content"] for x in fake_log() if isinstance((x.get("message") or {}).get("content"), str)]
            first = next(i for i, x in enumerate(sent) if x.startswith("/compact"))
            self.assertIn("<owner-summary>", sent[first])
            self.assertTrue(any(x.endswith("plain next step") for x in sent[first + 1:]))
            # reopened: the summary first, nothing from before it
            items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
            self.assertEqual((items[0]["kind"], items[0]["open"]), ("summary", ["Finish the login page"]))
            self.assertFalse(any(i.get("text") == "old work" for i in items))
            self.assertFalse(any(i["kind"] == "compact" for i in items))
            # a later compact does not clear again: the summary stays first
            transcript_file = TMP / "projects" / str(WORK).replace("/", "-") / f"{sid}.jsonl"
            with open(transcript_file, "a") as f:  # Claude Code wrote the waiting message too (CON-317: else the console shows it at the end)
                f.write(json.dumps({"type": "user", "message": {"role": "user", "content": "plain next step"}}) + "\n")
                f.write(json.dumps({"type": "user", "message": {"role": "user", "content": "after the clear"}}) + "\n")
            items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
            self.assertEqual((items[0]["kind"], items[-1]["text"]), ("summary", "after the clear"))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-272
    def test_summarize_and_clear_needs_an_idle_claude_chat(self):
        s, h, _ = self.chat(cwd=str(WORK), account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "clear"})  # no session yet: nothing to summarize
            ev, _ = s.until(lambda e: e.get("t") == "clear" and e.get("state") == "failed")
            self.assertTrue(ev["why"])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-315, CON-273, CON-274
    def test_codex_summary_keeps_the_session_and_restarts_from_the_summary(self):
        s, h, _ = self.chat(cwd=str(WORK), account="pc", engine="codex", model="gpt-6.3-astra", codex_account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "text": "keep me before the summary"})
            sid = s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]
            s.until(lambda e: e.get("t") == "done")
            (TMP / "codex.log").write_text("")
            s.send({"t": "clear"}, {"t": "send", "text": "keep me after the summary", "id": "c315"})
            first, _ = s.until(lambda e: e.get("t") == "clear")
            self.assertEqual(first["state"], "start")
            ack, _ = s.until(lambda e: e.get("t") == "ack" and e.get("id") == "c315")
            self.assertTrue(ack.get("queued"))
            end, seen = s.until(lambda e: e.get("t") == "clear")
            self.assertFalse(any(x.get("t") == "assistant" for x in seen))
            self.assertEqual(end["state"], "done")
            self.assertEqual([end["summary"][k] for k in ("open", "decisions", "questions")], [["Finish login"], ["Keep blue"], []])
            s.until(lambda e: e.get("t") == "done")
            summary, new = [x for x in codex_log() if "prompt" in x]
            self.assertIn("--ephemeral", summary["argv"])
            self.assertIn("read-only", summary["argv"])
            self.assertIn("keep me before the summary", summary["prompt"])
            self.assertIn("codex ok", summary["prompt"])
            self.assertNotIn("a.txt", summary["prompt"])
            self.assertNotIn("resume", new["argv"])
            self.assertIn("The login fix is half done.", new["prompt"])
            self.assertNotIn("keep me before", new["prompt"])
            self.assertTrue(new["prompt"].endswith("keep me after the summary"))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        self.assertEqual(items[0], end["summary"])
        self.assertEqual([i["text"] for i in items if i["kind"] in ("user", "assistant")], ["keep me after the summary", "codex ok"])
        s, _, _ = self.chat(sid=sid, account="pc")
        try:
            st, _ = s.until(lambda e: e.get("t") == "state")
            self.assertEqual((st["sid"], st["engine"]), (sid, "codex"))
            s.send({"t": "send", "text": "again"})
            s.until(lambda e: e.get("t") == "done")
            resumed = [x for x in codex_log() if "prompt" in x][-1]
            self.assertNotEqual(resumed["argv"][resumed["argv"].index("resume") + 1], sid)
            self.assertNotIn("The login fix is half done.", resumed["prompt"])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-315, CON-313
    def test_codex_summary_sees_both_engines_and_uses_the_pending_pick(self):
        sid = "c3150000-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "Claude part")
        s, h, _ = self.chat(sid=sid, account="pc", engine="claude", model="default", mode="default", codex_account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "codex", "model": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
            s.send({"t": "send", "text": "keep me Codex part"})
            s.until(lambda e: e.get("t") == "done")
            self.back_to_claude(s)
            s.send({"t": "send", "text": "hi"})
            ev, _ = s.until(lambda e: e.get("t") == "permission")
            s.send({"t": "config", "engine": "codex", "model": "gpt-6.3-astra"}, {"t": "perm", "id": ev["id"], "allow": True})
            s.until(lambda e: e.get("t") == "done")
            (TMP / "codex.log").write_text("")
            s.send({"t": "clear"})
            end, _ = s.until(lambda e: e.get("t") == "clear" and e["state"] != "start")
            self.assertEqual(end["state"], "done")
            run, = [x for x in codex_log() if "prompt" in x]
            self.assertIn("gpt-6.3-astra", run["argv"])
            self.assertLess(run["prompt"].index("Claude part"), run["prompt"].index("keep me Codex part"))
            self.assertEqual(run["prompt"].count("Claude part"), 1)
            self.assertNotIn("[Console memory and rules:]", run["prompt"])
            items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
            self.assertEqual(items, [end["summary"]])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-315, CON-280
    def test_codex_summary_failure_keeps_the_original_chat(self):
        for reason in ("invalid summary", "failed summary", "empty summary", "lingering summary"):
            s, h, _ = self.chat(cwd=str(WORK), account="pc", engine="codex", model="default", codex_account="pc")
            try:
                s.until(lambda e: e.get("t") == "state")
                s.send({"t": "send", "text": "keep me " + reason})
                sid = s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]
                s.until(lambda e: e.get("t") == "done")
                history = lambda: json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
                before = history()
                s.send({"t": "clear"})
                self.assertEqual(s.until(lambda e: e.get("t") == "clear")[0]["state"], "start")
                start = time.monotonic()
                self.assertEqual(s.until(lambda e: e.get("t") == "clear")[0]["state"], "failed")
                if reason == "lingering summary":
                    self.assertLess(time.monotonic() - start, 6)
                self.assertEqual(history(), before)
                s.send({"t": "send", "text": "continue"})
                s.until(lambda e: e.get("t") == "done")
                argv = [x for x in codex_log() if "prompt" in x][-1]["argv"]
                self.assertEqual(argv[argv.index("resume") + 1], sid)
            finally:
                s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-100
    def test_the_console_compacts_a_big_idle_chat_once(self):
        sid = "c2c2c2c2-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "idle me")
        done = lambda e: e.get("t") == "done"
        compact = lambda e: e.get("t") == "compact"
        self.post("/api/settings", {"compact_idle": 1})
        s, _, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "text": "calm"})  # a small chat: never
            s.until(done)
            with self.assertRaises(AssertionError):
                s.until(compact, timeout=4)
            s.send({"t": "send", "text": "big"})
            s.until(done)
            ev, _ = s.until(lambda e: compact(e) and e.get("state") == "done")
            self.assertEqual(ev["why"], "idle")
            s.until(done)
            with self.assertRaises(AssertionError):  # once per turn
                s.until(compact, timeout=4)
            _, st = self.post("/api/settings", {"compact_auto": False})
            self.assertFalse(st["compact"]["auto"])
            s.send({"t": "send", "text": "big"})
            s.until(done)
            with self.assertRaises(AssertionError):  # off: never
                s.until(compact, timeout=4)
            self.assertEqual(self.post("/api/settings", {"compact_idle": 0})[0], 400)
            self.assertEqual(self.post("/api/settings", {"switch_carry": "maybe"})[0], 400)
        finally:
            self.post("/api/settings", {"compact_idle": 1500, "compact_auto": True})
            s.send({"t": "close"})
            s.close()

    # Rule: CON-100
    def test_a_limit_warning_compacts_the_warm_chats_of_its_account(self):
        sid = "c5c5c5c5-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "warn me")
        self.post("/api/accounts/add", {"name": "warned", "token": TOKEN})
        s, _, _ = self.chat(sid=sid, account="warned")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "text": "big warn"})
            ev, _ = s.until(lambda e: e.get("t") == "compact" and e.get("state") == "done")
            self.assertEqual(ev["why"], "limit")
            s.until(lambda e: e.get("t") == "done")
            s.send({"t": "send", "text": "calm"})
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"})
            s.close()
            self.post("/api/accounts/remove", {"name": "warned"})

    # Rule: CON-100
    def test_a_switch_compacts_on_the_old_account_first(self):
        sid = "c3c3c3c3-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "switch me")
        self.post("/api/accounts/add", {"name": "after", "token": TOKEN})
        s, _, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "text": "big"})
            s.until(lambda e: e.get("t") == "done")
            (TMP / "fake.log").write_text("")
            s.send({"t": "account", "name": "after"})
            ev, seen = s.until(lambda e: e.get("t") == "state" and e.get("account") == "after")
            done = next(e for e in seen if e.get("t") == "compact" and e.get("state") == "done")
            self.assertEqual(done["why"], "switch")
            self.assertLess(seen.index(done), seen.index(ev))  # compacted on pc, then switched
            self.assertIn("/compact", json.dumps([x for x in fake_log() if "message" in x]))
            for _ in range(50):  # the new claude writes its line when it starts, a moment after the state
                started = [x for x in fake_log() if "argv" in x]
                if started:
                    break
                time.sleep(0.1)
            self.assertIn(sid, started[-1]["argv"])  # the switch resumes the same session
        finally:
            s.send({"t": "close"})
            s.close()
            self.post("/api/accounts/remove", {"name": "after"})

    # Rule: CON-121
    # Rule: CON-378
    def test_thread_defaults_are_checked_and_kept_on_the_pc(self):
        self.assertEqual(self.post("/api/settings", {"thread_engine": "gpt"})[0], 400)
        self.assertEqual(self.post("/api/settings", {"thread_mode": "yolo"})[0], 400)
        self.assertEqual(self.post("/api/settings", {"thread_limit_warn": 101})[0], 400)
        # CON-121: no thread model or effort is kept any more: an old page's values are ignored
        code, st = self.post("/api/settings", {"thread_engine": "claude", "thread_model": "claude-opus-5-5", "thread_effort": "high", "thread_mode": "plan", "thread_limit_warn": 85})
        self.assertEqual(code, 200)
        self.assertEqual(st["thread_defaults"], {"parallel": True, "idle": 900, "engine": "claude", "mode": "plan", "limit_warn": 85, "max": 3, "max_range": [1, 20]})  # CON-563
        self.post("/api/settings", {"thread_mode": "acceptEdits", "thread_limit_warn": 90})

    # Rule: CON-142
    def test_main_and_thread_defaults_stay_on_the_pc_after_a_reload_and_a_restart(self):
        self.assertEqual(self.post("/api/settings", {"main_engine": "gpt"})[0], 400)
        self.assertEqual(self.post("/api/settings", {"main_mode": "yolo"})[0], 400)
        self.assertEqual(self.post("/api/settings", {"main_model_claude": "two words"})[0], 400)
        self.assertEqual(self.post("/api/settings", {"main_model_claude": "sonnet"})[0], 400)  # CON-142: only a local default model
        code, st = self.post("/api/settings", {"main_engine": "claude", "main_model_claude": "ollama:qwen3", "main_effort_claude": "high", "main_mode": "plan", "thread_model": "opus"})
        self.assertEqual(code, 200)
        self.assertTrue(st["main_saved"])
        # another page's save (models, a thread setting) changes nothing of it
        self.post("/api/settings", {"thread_mode": "plan"})
        self.post("/api/settings", {"models_off": {"claude": ["haiku"], "codex": []}})
        want = {"engine": "claude", "mode": "plan", "model.claude": "ollama:qwen3", "model.cloud": "default"}  # no effort, no other default model
        h, _ = self.login()
        state = lambda: json.loads(self.req("GET", "/api/state", h)[2])
        self.assertEqual(state()["main_defaults"], want)  # a reload reads them from the PC
        self.assertNotIn("model", state()["thread_defaults"])
        # a restart keeps them
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        h, _ = self.login()
        st = json.loads(self.req("GET", "/api/state", h)[2])
        self.assertEqual(st["main_defaults"], want)
        self.post("/api/settings", {"main_model_claude": "default", "main_mode": "auto", "thread_mode": "acceptEdits", "models_off": {"claude": [], "codex": []}})

    # Rule: CON-122
    # Rule: CON-123
    # Rule: CON-124
    # Rule: CON-125
    # Rule: CON-204
    # Rule: CON-222
    def test_the_main_session_hands_tasks_to_threads(self):
        main, thread, asks = "a1a1a1a1-1222-cccc-dddd-eeeeeeeeeeee", "77777777-2222-3333-4444-555555555555", "78787878-2222-3333-4444-555555555555"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        _, st = self.post("/api/settings", {"threads": True, "thread_mode": "acceptEdits"})
        self.assertTrue(st["thread_defaults"]["parallel"])
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-sonnet-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            prompt = lambda argv: argv[argv.index("--append-system-prompt") + 1]
            first = argv_of(lambda a: main in a)
            self.assertIn("[[console:thread]]", prompt(first))  # the main session is the orchestrator
            self.assertIn("step by step in the chat", prompt(first))  # it does a chat-like task with the owner itself
            self.assertIn("everything else goes to threads", prompt(first))
            self.assertEqual(first[first.index("--model") + 1], "claude-sonnet-5-5")
            s.send({"t": "send", "id": "th1", "text": "thread Fix login|fix the login page"})
            said, seen = s.until(lambda e: e.get("t") == "assistant")
            self.assertEqual(said["text"], "On it.")  # the marker line is taken out
            done, seen = s.until(lambda e: e.get("t") == "thread" and e.get("state") == "done", timeout=20)
            self.assertEqual((done["title"], done["sid"], done["summary"]), ("Fix login", thread, "did it"))
            self.assertIn("working", [e.get("state") for e in seen if e.get("t") == "thread"])
            # the thread: a new session in the same folder, on the fixed standard route (CON-121, CON-375), told its task, no orchestrator rule
            argv = argv_of(lambda a: "--resume" not in a)
            self.assertEqual(argv[argv.index("--model") + 1], "sonnet")
            self.assertEqual(argv[argv.index("--effort") + 1], "medium")
            self.assertEqual(argv[argv.index("--permission-mode") + 1], "acceptEdits")
            self.assertNotIn("[[console:thread]]", prompt(argv))
            task = next(x["message"]["content"] for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("[Console thread] You are a thread"))
            self.assertIn("fix the login page", task)
            self.assertIn("[[console:question]]", task)
            # the main session is told, as a console message
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
            self.assertIn('The thread "Fix login" is done', told["text"])
            self.assertIn("did it", told["text"])
            s.until(lambda e: e.get("t") == "done")
            # CON-124: the list, from the main session and from the thread
            got = json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])
            self.assertEqual(got["main"], main)
            self.assertEqual([(x["title"], x["sid"], x["state"]) for x in got["threads"]], [("Fix login", thread, "done")])
            transcript(thread, WORK, "[Console thread] You are a thread")
            self.assertEqual(json.loads(self.req("GET", f"/api/threads?sid={thread}", h)[2])["main"], main)
            row = next(x for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] == thread)
            self.assertEqual((row["thread_of"], row["thread_title"]), (main, "Fix login"))
            # CON-222: the main session with threads only prints a pull request (a thread made it): no badge on it
            s.send({"t": "send", "id": "pr1", "text": "open pr"})
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(self.session_prs(main), [])
            # CON-324: its chat closed and it is done: a task with its title goes to a new thread, never back into it
            self.post("/api/settings", {"thread_mode": "bypassPermissions"})
            self.post("/api/close", {"sid": thread})
            time.sleep(0.3)
            starts = len([x for x in fake_log() if "argv" in x and "--resume" not in x["argv"]])
            s.send({"t": "send", "id": "th2", "text": "thread Fix login|worker fl now the logout"})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("threads"))
            self.assertEqual(said["threads"], ["Fix login (2)"])  # the card is the new thread's
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "Fix login (2)" in e.get("text", ""), timeout=20)
            self.assertIn('the task went to a new thread "Fix login (2)"', told["text"])
            self.wait_threads(main, h, lambda t: t.get("Fix login (2)", {}).get("state") == "done", timeout=20)
            self.assertEqual(len([x for x in fake_log() if "argv" in x and "--resume" not in x["argv"]]), starts + 1)  # its own session
            self.assertFalse([x for x in fake_log() if "argv" in x and "--resume" in x["argv"] and thread in x["argv"]])  # the done thread was never opened again
            self.assertFalse(any(str((x.get("message") or {}).get("content", "")).startswith("[Console thread] A new task from the main session") for x in fake_log()))
            new = argv_of(lambda a: "--resume" not in a and "--append-system-prompt" in a and "[[console:thread]]" not in a[a.index("--append-system-prompt") + 1])
            self.assertEqual(new[new.index("--permission-mode") + 1], "bypassPermissions")  # CON-204: made on the thread permissions
            got = json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])
            self.assertEqual([(x["title"], x["state"]) for x in got["threads"]], [("Fix login", "done"), ("Fix login (2)", "done")])
            self.post("/api/settings", {"thread_mode": "acceptEdits"})
            s.until(lambda e: e.get("t") == "done")
            # CON-125: a question: the marker is taken out, the state says so and the main session hears it
            s.send({"t": "send", "id": "th3", "text": "thread Colours|ask me the colour"})
            q, _ = s.until(lambda e: e.get("t") == "thread" and e.get("state") == "question", timeout=20)
            self.assertEqual((q["title"], q["sid"], q["summary"]), ("Colours", asks, "Which colour?"))
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "Colours" in e.get("text", ""))
            self.assertIn("has a question", told["text"])
            self.assertIn('- question: "Colours"', told["text"])
            self.assertNotIn('- running: "Colours"', told["text"])
            self.assertNotIn("[[console:question]]", told["text"])
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # CON-232: off means one after another, never "no threads": a new chat still gets the orchestrator rule
        _, st = self.post("/api/settings", {"threads": False})
        self.assertFalse(st["thread_defaults"]["parallel"])  # a saved `threads: false` keeps its value and now means serial
        try:
            (TMP / "fake.log").write_text("")
            s2, _, _ = self.chat(cwd=str(WORK), account="pc")
            s2.until(lambda e: e.get("t") == "state")
            argv = argv_of(lambda a: True)
            self.assertIn("[[console:thread]]", argv[argv.index("--append-system-prompt") + 1])
            s2.send({"t": "close"}); s2.close(); time.sleep(0.3)
        finally:
            self.post("/api/settings", {"threads": True, "thread_model": "default"})

    # -- CON-143..CON-147: the parent's orchestration (spec 07 of the Console v2 handoff) ---------------------------------
    def threads_of(self, main, h):
        return {x["title"]: x for x in json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])["threads"]}

    def wait_threads(self, main, h, pred, timeout=30):
        end = time.time() + timeout
        while time.time() < end:
            t = self.threads_of(main, h)
            if pred(t):
                return t
            time.sleep(0.1)
        why = [e for n in ("thread_start_failed", "thread_launch_error", "console_not_told") for e in self.audit_events(n)][-6:]
        raise AssertionError(f"threads never got there: {self.threads_of(main, h)} {why}")

    @staticmethod
    def say(*lines):
        return "say " + "\\n".join(lines)

    @staticmethod
    def hand(title, task, **more):
        return "[[console:thread]] " + json.dumps({"title": title, "task": task, **more})

    @staticmethod
    def control(title, action, **more):
        return "[[console:control]] " + json.dumps({"title": title, "action": action, **more})

    @staticmethod
    def thread_starts():
        return [str(x["message"]["content"]) for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("[Console thread] You are a thread")]

    # Rule: CON-334
    # Rule: CON-311
    # Rule: CON-323
    # Rule: CON-325
    # Rule: CON-328
    def test_a_codex_main_session_hands_tasks_to_threads(self):
        self.post("/api/settings", {"threads": True, "thread_max": 1})
        (TMP / "fake.log").write_text("")
        (TMP / "codex.log").write_text("")
        s, h, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "c0", "text": "keep me: plan on codex"})
            main = s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]  # a chat begun on Codex (CON-296)
            s.until(lambda e: e.get("t") == "done")
            prompt = [x for x in codex_log() if "prompt" in x][0]["prompt"]
            self.assertIn("You are the main session (the orchestrator)", prompt)  # the rule reached Codex
            self.assertIn("latest thread report or queue", prompt)
            self.assertIn("tell the owner immediately", prompt)
            self.assertIn("Only a thread still at work", prompt)  # CON-323: with the thread rules
            self.assertIn("[[console:thread]]", prompt)
            self.assertIn("remove the git worktrees and temporary branches you made", prompt)  # CON-328
            self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
            s.send({"t": "send", "id": "c1", "text": self.say("Planned.", self.hand("Codex task", "worker cx"))})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("threads"))
            self.assertEqual((said["text"], said["threads"]), ("Planned.", ["Codex task"]))  # the line is taken, its card shown
            self.wait_threads(main, h, lambda t: "Codex task" in t and t["Codex task"]["state"] == "done", timeout=30)
            self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.thread_starts()], ["cx"])
            self.assertIn("When your task ends (done, failed or dropped), remove the git worktrees and temporary branches", self.thread_starts()[0])  # CON-328
            got = self.threads_of(main, h)["Codex task"]  # CON-325: a Claude thread under a Codex main chat: Claude's default account
            self.assertEqual((got["engine"], got["account"]), ("claude", "pc"))
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
            s.until(lambda e: e.get("t") == "done")
            # The reverse engine pairing uses Claude's own account in the quota report.
            s.send({"t": "send", "id": "c2", "text": self.say("Checking.", self.hand("Claude wall", "worker cxwall hit the wall"))})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=20)
            self.assertIn('The thread "Claude wall" hit the usage limit of the Claude account "pc"', told["text"])
            self.assertIn('- limited: "Claude wall"', told["text"])
            self.assertNotIn('- running: "Claude wall"', told["text"])
            self.post("/api/threads/control", {"sid": main, "title": "Claude wall", "action": "cancel"})
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_max": 3})

    # Rule: CON-143
    # Rule: CON-144
    # Rule: CON-147
    # Rule: CON-305
    # Rule: CON-323
    # Rule: CON-328
    # Rule: CON-337
    def test_the_parent_queues_tasks_by_priority_and_prerequisites(self):
        main = "f1f1f1f1-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_max": 1})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            rule = argv_of(lambda a: main in a)[argv_of(lambda a: main in a).index("--append-system-prompt") + 1]
            self.assertIn("[[console:control]]", rule)
            for part in ("Make threads by topic, not by message", "Split a message with several tasks by topic",  # CON-305
                         "a thread that is still working goes to that thread: use its exact title", "A different topic always gets a new thread",
                         # CON-323: built in, so a console with no memory has them too
                         "Only a thread still at work", "never takes a new task", "Give the task to a new thread with a new title",
                         "continue is only for a stopped or failed task", "never with a timer or reminder of your session",  # CON-446
                         "A failed task leaves the queue only by cancel",
                         "cancel it and close its thread", "waits for the owner's answer in its own chat",
                         "The [[console:remember]] line is only for the owner's own rules",
                         "remove the git worktrees and temporary branches you made"):  # CON-328
                self.assertIn(part, rule)
            self.assertNotIn("still open or done", rule)
            self.assertIn("latest thread report or queue", rule)
            self.assertIn("tell the owner immediately", rule)
            # "Implement A and B, B after A; fix urgent C first": one place, so C first, A waits, B is blocked
            s.send({"t": "send", "id": "q1", "text": self.say("Planned.",
                self.hand("Task A", "worker qa wait 1"), self.hand("Task B", "worker qb", priority="high", after=["Task A"]),
                self.hand("Task C", "worker qc wait 3", priority="high"))})
            said, _ = s.until(lambda e: e.get("t") == "assistant")
            self.assertEqual((said["text"], said["threads"]), ("Planned.", ["Task A", "Task B", "Task C"]))  # CON-143: the cards' titles
            t = self.wait_threads(main, h, lambda t: len(t) == 3 and t["Task C"]["state"] in ("starting", "working"))
            self.assertEqual((t["Task A"]["state"], t["Task B"]["state"]), ("queued", "blocked"))
            self.assertEqual(t["Task B"]["tasks"][0]["waits_for"], "Task A")
            self.assertEqual((t["Task B"]["priority"], t["Task C"]["priority"]), ("high", "high"))
            # B's priority changes while it is blocked: it stays blocked, nothing running stops
            s.send({"t": "send", "id": "q2", "text": self.say("OK.", self.control("Task B", "priority", priority="low"))})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "priority low" in e.get("text", ""))
            self.assertIn('- blocked: "Task B" (low), waits for "Task A"', told["text"])  # CON-147: the queue
            t = self.threads_of(main, h)
            self.assertEqual((t["Task B"]["state"], t["Task B"]["priority"]), ("blocked", "low"))
            self.assertIn(t["Task C"]["state"], ("starting", "working"))
            # C ends: the main session hears it with the queue; A starts, then B after it
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and 'The thread "Task C" is done' in e.get("text", ""), timeout=20)
            # CON-334: A has a slot, but its process may still be starting.
            self.assertRegex(told["text"], r'- (starting|running): "Task A"')
            self.wait_threads(main, h, lambda t: t["Task B"]["state"] == "done", timeout=30)
            self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.thread_starts()], ["qc", "qa", "qb"])
            # thread_max 2: two independent tasks work at once
            self.post("/api/settings", {"thread_max": 2})
            s.send({"t": "send", "id": "q3", "text": self.say("Both.", self.hand("Task D", "worker qd wait 3"), self.hand("Task E", "worker qe wait 3"))})
            self.wait_threads(main, h, lambda t: "Task E" in t and t["Task D"]["state"] == "working" and t["Task E"]["state"] == "working")
            self.wait_threads(main, h, lambda t: t["Task D"]["state"] == "done" and t["Task E"]["state"] == "done", timeout=20)
            # CON-407 supersedes CON-337. Cancellation needs explicit replanning.
            s.send({"t": "send", "id": "q5", "text": self.say("Chain.", self.hand("Task F", "worker qf wait 30"), self.hand("Task G", "worker qg", after=["Task F"]))})
            t = self.wait_threads(main, h, lambda t: "Task G" in t and t["Task F"]["state"] == "working")
            self.assertEqual(t["Task G"]["state"], "blocked")
            s.send({"t": "send", "id": "q6", "text": self.say("Drop F.", self.control("Task F", "cancel"))})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "cancelled" in e.get("text", ""), timeout=20)
            self.assertEqual(self.threads_of(main, h)["Task G"]["state"], "blocked")
            self.assertFalse(any("worker qg" in msg for msg in self.thread_starts()))
            s.send({"t": "send", "id": "q7", "text": self.say("Replan.", self.control("Task G", "unblock"))})
            self.wait_threads(main, h, lambda t: t["Task G"]["state"] == "done", timeout=30)
            # CON-144: a cycle and an unknown prerequisite are refused, and the main session is told
            s.send({"t": "send", "id": "q4", "text": self.say("Loop.", self.hand("Task X", "worker qx", after=["Task Y"]),
                self.hand("Task Y", "worker qy", after=["Task X"]), self.hand("Task Z", "worker qz", after=["Nobody"]))})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "cycle" in e.get("text", ""), timeout=20)
            self.assertIn('no thread "Nobody"', told["text"])
            self.assertFalse({"Task X", "Task Y", "Task Z"} & set(self.threads_of(main, h)))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_max": 3})

    # Rule: CON-232
    def test_threads_off_runs_them_one_after_another_and_on_together(self):
        main = "f6f6f6f6-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": False, "thread_max": 3})  # off: serial, whatever thread_max says
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "s1", "text": self.say("Two.", self.hand("Task S1", "worker sa wait 3"), self.hand("Task S2", "worker sb wait 1"))})
            self.wait_threads(main, h, lambda t: len(t) == 2 and t["Task S1"]["state"] == "working")
            t = self.threads_of(main, h)
            self.assertEqual(t["Task S2"]["state"], "queued")  # one running thread at a time, the other waits
            deadline = time.time() + 30
            while time.time() < deadline:  # never both at once while S1 works
                t = self.threads_of(main, h)
                self.assertFalse(t["Task S1"]["state"] == "working" and t["Task S2"]["state"] == "working")
                if t["Task S2"]["state"] == "done":
                    break
                time.sleep(0.1)
            self.wait_threads(main, h, lambda t: t["Task S1"]["state"] == "done" and t["Task S2"]["state"] == "done", timeout=30)
            self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.thread_starts()], ["sa", "sb"])
            # on: up to thread_max at once
            self.post("/api/settings", {"threads": True})
            s.send({"t": "send", "id": "s2", "text": self.say("Both.", self.hand("Task S3", "worker sc wait 3"), self.hand("Task S4", "worker sd wait 3"))})
            self.wait_threads(main, h, lambda t: "Task S4" in t and t["Task S3"]["state"] == "working" and t["Task S4"]["state"] == "working")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"threads": True, "thread_max": 3})

    # Rule: CON-145
    # Rule: CON-324
    def test_the_parent_and_the_owner_stop_continue_cancel_and_close_threads(self):
        main = "f2f2f2f2-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_max": 2})
        (TMP / "fake.log").write_text("")
        s, h, csrf = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ctl1", "text": self.say("Go.", self.hand("Task A", "worker ca wait 30"), self.hand("Task C", "worker cc wait 30"))})
            t = self.wait_threads(main, h, lambda t: len(t) == 2 and all(x["state"] == "working" and x.get("sid") for x in t.values()))  # its session id too
            a_sid = t["Task A"]["sid"]
            # "Stop A for now": the turn is really interrupted; the history stays
            s.send({"t": "send", "id": "ctl2", "text": self.say("Stopping A.", self.control("Task A", "stop"))})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "was stopped" in e.get("text", ""), timeout=20)
            self.assertIn("interrupted", told["text"])
            self.wait_threads(main, h, lambda t: t["Task A"]["state"] == "stopped")
            self.assertTrue(any((x.get("request") or {}).get("subtype") == "interrupt" for x in fake_log()))
            self.assertIn('- stopped: "Task A"', told["text"])
            # the owner continues it from the page: the same thread and session go on
            code, got = self.post("/api/threads/control", {"sid": main, "title": "Task A", "action": "continue"}, h, csrf)
            self.assertEqual(code, 200)
            self.assertIn("queued again", got["said"])
            t = self.wait_threads(main, h, lambda t: t["Task A"]["state"] == "working")
            self.assertEqual(t["Task A"]["sid"], a_sid)
            # CON-324: continue on a thread that works changes nothing and says why
            code, got = self.post("/api/threads/control", {"sid": main, "title": "Task A", "action": "continue"}, h, csrf)
            self.assertIn("continue is only for a stopped or failed task", got["said"])
            self.assertTrue(any(str((x.get("message") or {}).get("content", "")).startswith("[Console thread] Go on with your task") for x in fake_log()))
            self.assertEqual(len(self.thread_starts()), 2)  # no new thread
            # cancel: for good, history kept
            s.send({"t": "send", "id": "c3", "text": self.say("Dropping A.", self.control("Task A", "cancel"))})
            self.wait_threads(main, h, lambda t: t["Task A"]["state"] == "cancelled")
            self.assertEqual(self.threads_of(main, h)["Task A"]["tasks"][-1]["state"], "cancelled")
            # close C: its process ends, the thread and its history stay; it takes no new task (CON-324)
            code, got = self.post("/api/threads/control", {"sid": main, "title": "Task C", "action": "close"}, h, csrf)
            self.assertIn("was closed", got["said"])
            self.assertIn("takes no new task", got["said"])
            t = self.wait_threads(main, h, lambda t: t["Task C"]["state"] == "stopped")
            c_sid = t["Task C"]["sid"]
            # a task titled C goes to a new thread "Task C (2)", with its own session; a second one while it works queues on it
            s.send({"t": "send", "id": "c4", "text": self.say("More for C.", self.hand("Task C", "worker cd wait 4"))})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "More for C.")
            self.assertEqual(said["threads"], ["Task C (2)"])
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and "Task C (2)" in e.get("text", ""), timeout=20)
            self.assertIn('the task went to a new thread "Task C (2)"', told["text"])
            t = self.wait_threads(main, h, lambda t: t.get("Task C (2)", {}).get("state") == "working" and t["Task C (2)"].get("sid"))
            self.assertNotEqual(t["Task C (2)"]["sid"], c_sid)
            s.send({"t": "send", "id": "c5", "text": self.say("And this.", self.hand("Task C (2)", "worker cd more"))})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "And this.")
            self.assertEqual(said["threads"], ["Task C (2)"])
            t = self.wait_threads(main, h, lambda t: len(t["Task C (2)"]["tasks"]) == 2 and t["Task C (2)"]["tasks"][-1]["state"] == "done", timeout=30)
            self.assertEqual((t["Task C"]["state"], len(t["Task C"]["tasks"])), ("stopped", 1))  # C untouched
            self.assertEqual(len(self.thread_starts()), 3)  # one new thread, not two
            self.assertIn('"thread_hand_moved"', cli("audit", "300")[1])
            # a bad action, an unknown thread
            self.assertEqual(self.post("/api/threads/control", {"sid": main, "title": "Task C", "action": "pause"}, h, csrf)[0], 400)
            self.assertIn("no thread", self.post("/api/threads/control", {"sid": main, "title": "Nobody", "action": "stop"}, h, csrf)[1]["said"])
            self.assertIn('"thread_control"', cli("audit", "300")[1])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_max": 3})

    # Rule: CON-152
    def test_one_main_session_per_project_hands_tasks(self):
        a, b = "f4f4f4f4-1222-cccc-dddd-eeeeeeeeeeee", "f5f5f5f5-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(a, WORK, "plan the project")
        transcript(b, WORK, "a second chat")
        self.post("/api/settings", {"threads": True, "thread_max": 3})
        self.post("/api/projects/main", {"sid": a})  # the owner's pick (a new project's first chat that hands a task takes it by itself)
        if True:
            s, h, _ = self.chat(sid=a, account="pc", engine="claude", project="work")
            try:
                s.until(lambda e: e.get("t") == "state")
                s.send({"t": "send", "id": "solo1", "text": self.say("Planned.", self.hand("Solo A", "worker sa"))})
                s.until(lambda e: e.get("t") == "assistant")
                self.wait_threads(a, h, lambda t: "Solo A" in t)
            finally:
                s.close()
            st = json.loads(self.req("GET", "/api/state", h)[2])
            self.assertEqual(st["project_mains"].get("work"), a)
            # a second chat of the same project: opening it asks nothing and changes nothing yet
            s, h, csrf = self.chat(sid=b, account="pc", engine="claude", project="work")
            try:
                s.until(lambda e: e.get("t") == "state")
                self.assertEqual({x["id"]: x["main"] for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] in (a, b)}, {a: True, b: False})
                # the owner writes in B: B is the main session at once, and this answer already hands tasks
                s.send({"t": "send", "id": "solo2", "text": self.say("Now me.", self.hand("Solo B", "worker sb"))})
                said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "Now me.")
                self.assertEqual(said["threads"], ["Solo B"])
                self.wait_threads(b, h, lambda t: "Solo B" in t)
                self.assertEqual(list(self.threads_of(a, h)), ["Solo A"])
                self.assertEqual({x["id"]: x["main"] for x in json.loads(self.req("GET", "/api/sessions", h)[2]) if x["id"] in (a, b)}, {a: False, b: True})
                self.assertIn('"project_main"', cli("audit", "300")[1])
            finally:
                s.close()
            self.assertEqual(self.post("/api/projects/main", {"sid": "00000000-0000-0000-0000-000000000000"})[0], 403)

    # Rule: CON-333
    # Rule: CON-146
    def test_the_queue_survives_a_restart_without_running_a_task_twice(self):
        main = "f3f3f3f3-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_max": 1})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "qr1", "text": self.say("Go.", self.hand("Task A", "worker ra wait 30"), self.hand("Task B", "worker rb"))})
            self.wait_threads(main, h, lambda t: len(t) == 2 and t["Task A"]["state"] == "working" and t["Task A"]["sid"] and t["Task B"]["state"] == "queued")
        finally:
            s.close()
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        h, _ = self.login()
        t = self.wait_threads(main, h, lambda t: t["Task B"]["state"] == "done", timeout=30)
        self.assertEqual(t["Task A"]["state"], "stopped")  # stopped by the restart, not run again by itself
        self.assertEqual(t["Task A"]["tasks"][0]["state"], "stopped")
        for _ in range(100):
            reports = [str((x.get("message") or {}).get("content", "")) for x in fake_log()]
            stopped = [x for x in reports if '[Console thread] The thread "Task A" stopped' in x]
            if stopped:
                break
            time.sleep(0.1)
        self.assertEqual(len(stopped), 1)
        self.assertIn("console restarted", stopped[0])
        self.assertIn('- stopped: "Task A" (the console restarted)', stopped[0])
        self.assertNotIn('- running: "Task A"', stopped[0])
        self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.thread_starts()], ["ra", "rb"])
        self.assertFalse(any(str((x.get("message") or {}).get("content", "")).startswith("[Console thread] Go on") for x in fake_log()))
        self.post("/api/settings", {"thread_max": 3})

    # Rule: CON-133
    # Rule: CON-354
    def test_a_session_and_a_thread_reopen_on_their_own_model(self):
        sid = "d1d1d1d1-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "pick a model")
        s, h, _ = self.chat(sid=sid, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "claude", "model": "claude-sonnet-5-5", "effort": "default", "mode": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("model") == "claude-sonnet-5-5")
            s.send({"t": "send", "id": "rm1", "text": "plain hi"})
            ev, _ = s.until(lambda e: e.get("t") == "state" and e.get("real_model"))
            self.assertEqual(ev["real_model"], "fake")  # the model Claude says it runs: the chip shows it when no strong model is known
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # reopened while the page shows the app's default: it runs on its own model
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=sid, account="pc", engine="claude", model="default")
        try:
            self.assertEqual(s.until(lambda e: e.get("t") == "state")[0]["model"], "claude-sonnet-5-5")
            argv = argv_of(lambda a: sid in a)
            self.assertEqual(argv[argv.index("--model") + 1], "claude-sonnet-5-5")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # a thread of one turn reopens on its routed model (CON-375), not on the page's default
        main, thread = "d2d2d2d2-1222-cccc-dddd-eeeeeeeeeeee", "7b7b7b7b-2222-3333-4444-555555555555"
        transcript(main, WORK, "plan")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-opus-5-5")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "effort": "high"})
            s.until(lambda e: e.get("t") == "state" and e.get("effort") == "high")
            s.send({"t": "send", "id": "rm2", "text": "thread Model check|stay on my model"})
            s.until(lambda e: e.get("t") == "thread" and e.get("state") == "done" and e.get("title") == "Model check", timeout=20)
            s.until(lambda e: e.get("t") == "done")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        self.post("/api/close", {"sid": thread})
        time.sleep(0.3)
        transcript(thread, WORK, "[Console thread] You are a thread")
        s, _, _ = self.chat(sid=thread, account="pc", engine="claude", model="default")
        try:
            st = s.until(lambda e: e.get("t") == "state")[0]
            self.assertEqual((st["model"], st["effort"]), ("sonnet", "medium"))
            s.send({"t": "config", "effort": "low"})
            s.until(lambda e: e.get("t") == "state" and e.get("effort") == "low")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

        for chat, expected in [(thread, "low"), (main, "high")]:
            s, _, _ = self.chat(sid=chat, engine="claude", effort="medium")
            try:
                self.assertEqual(s.until(lambda e: e.get("t") == "state")[0]["effort"], expected)
            finally:
                s.send({"t": "close"}); s.close()

    # Rule: CON-141
    # Rule: CON-353
    def test_a_model_picked_while_answering_stays_when_the_chat_closes_first(self):
        sid = "d3d3d3d3-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "pick while busy")
        s, _, _ = self.chat(sid=sid, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "mb1", "text": "hi"})
            s.until(lambda e: e.get("t") == "permission")  # Claude is answering
            s.send({"t": "config", "engine": "claude", "model": "claude-sonnet-5-5", "effort": "xhigh", "mode": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("model") == "claude-sonnet-5-5")
            s.send({"t": "send", "id": "mb2", "text": "plain more"})  # read in the same turn, on the old model
            s.until(lambda e: e.get("t") == "ack" and e.get("id") == "mb2")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        # closed before its next message: it reopens on the pick, never on the page's default
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=sid, account="pc", engine="claude", model="default")
        try:
            self.assertEqual(s.until(lambda e: e.get("t") == "state")[0]["model"], "claude-sonnet-5-5")
            argv = argv_of(lambda a: sid in a)
            self.assertEqual(argv[argv.index("--effort") + 1], "xhigh")
            self.assertEqual(argv[argv.index("--model") + 1], "claude-sonnet-5-5")
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-353
    def test_codex_effort_is_optional_and_never_sent_to_fixed_models(self):
        s, _, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="gpt-test", effort="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            for model, pick, effective in [("gpt-test", None, "medium"), ("gpt-test", "high", "high"),
                                           ("gpt-instant", "high", "default")]:
                if pick:
                    s.send({"t": "config", "model": model, "effort": pick})
                    s.until(lambda e: e.get("t") == "state" and e.get("model") == model and e.get("effort") == effective)
                s.send({"t": "send", "text": "keep me on this model"})
                s.until(lambda e: e.get("t") == "done")
                argv = [x["argv"] for x in codex_log() if "prompt" in x][-1]
                self.assertEqual([x for x in argv if x.startswith("model_reasoning_effort=")],
                                 [] if effective == "default" else ["model_reasoning_effort=" + effective])
        finally:
            s.send({"t": "close"}); s.close()

    # Rule: CON-134
    def test_a_working_thread_keeps_the_console_from_restarting(self):
        main = "a2a2a2a2-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan more work")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_engine": "codex"})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        state = lambda: json.loads(self.req("GET", "/api/state", h)[2])
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "sw1", "text": "thread Big job|slow work please"})
            s.until(lambda e: e.get("t") == "thread" and e.get("state") == "working", timeout=20)
            for _ in range(50):  # the main session's turn ends: it only waits for its thread (a Codex one, with no session id)
                if not any(c["sid"] == main and c["busy"] for c in state()["chats"]):
                    break
                time.sleep(0.05)
            self.assertNotEqual(state()["working"], "")  # its Codex thread works: no restart now
            s.until(lambda e: e.get("t") == "thread" and e.get("state") == "done", timeout=20)
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
            s.until(lambda e: e.get("t") == "done")
            for _ in range(50):
                if state()["working"] == "":
                    break
                time.sleep(0.1)
            self.assertEqual(state()["working"], "")  # all done: the update may restart now
        finally:
            self.post("/api/settings", {"thread_engine": "claude"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-140
    # Rule: CON-204
    def test_a_thread_run_again_shows_working_live(self):
        main, thread = "a4a4a4a4-1222-cccc-dddd-eeeeeeeeeeee", "7d7d7d7d-2222-3333-4444-555555555555"
        transcript(main, WORK, "plan again")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        states = lambda: [x["state"] for x in json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])["threads"]]
        try:
            s.until(lambda e: e.get("t") == "state")
            # its chat ends mid-turn (a limit, a restart, an idle close): the card says stopped live, with no reload
            s.send({"t": "send", "id": "ra1", "text": "thread Run again|run again, slow work"})
            s.until(lambda e: e.get("t") == "thread" and e.get("sid") == thread and e.get("state") == "working", timeout=20)
            self.post("/api/close", {"sid": thread})
            s.until(lambda e: e.get("t") == "thread" and e.get("sid") == thread and e.get("state") == "stopped", timeout=5)
            self.assertEqual(states(), ["stopped"])
            stopped, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console" and 'The thread "Run again" stopped' in e.get("text", ""))
            self.assertIn("its chat closed", stopped["text"])
            s.until(lambda e: e.get("t") == "done")
            transcript(thread, WORK, "[Console thread] You are a thread")  # its session on the PC, to open again
            # continue opens its session again (CON-324: never a new task on an ended thread): working, live, in the card
            # and the list, on the thread permissions (CON-204)
            self.post("/api/settings", {"thread_mode": "bypassPermissions"})
            s.send({"t": "send", "id": "ra2", "text": self.say("Going on.", self.control("Run again", "continue"))})
            ev, seen = s.until(lambda e: e.get("t") == "thread" and e.get("sid") == thread and e.get("state") == "working", timeout=20)
            self.assertEqual(states(), ["working"])
            self.assertNotEqual(json.loads(self.req("GET", "/api/state", h)[2])["working"], "")  # CON-134 sees it too
            again = argv_of(lambda a: "--resume" in a and thread in a)
            self.assertEqual(again[again.index("--permission-mode") + 1], "bypassPermissions")
            _, seen = s.until(lambda e: e.get("t") == "thread" and e.get("sid") == thread and e.get("state") == "done", timeout=20)
            self.assertNotIn("stopped", [e.get("state") for e in seen if e.get("t") == "thread"])
            self.assertEqual(states(), ["done"])
        finally:
            self.post("/api/settings", {"thread_mode": "acceptEdits"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-135
    def test_a_compact_and_a_carry_keep_the_threads(self):
        main, carried = "a3a3a3a3-1222-cccc-dddd-eeeeeeeeeeee", "cccccccc-2222-3333-4444-555555555555"
        transcript(main, WORK, "plan a lot")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/accounts/add", {"name": "carry3", "token": TOKEN})
        self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ck1", "text": "thread Keep login|keep me and fix the login"})
            s.until(lambda e: e.get("t") == "thread" and e.get("state") == "done", timeout=20)
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console")
            s.until(lambda e: e.get("t") == "done")
            (TMP / "fake.log").write_text("")
            s.send({"t": "send", "id": "ck2", "text": "/compact"})
            s.until(lambda e: e.get("t") == "compact" and e.get("state") == "done")
            s.until(lambda e: e.get("t") == "done")
            said = lambda start: next(x["message"]["content"] for x in fake_log() if isinstance((x.get("message") or {}).get("content"), str)
                                      and x["message"]["content"].startswith(start))
            sent = said("/compact")
            self.assertIn("thread", sent)  # the summary is told to keep the threads
            self.assertIn('"Keep login" (done): did it', sent)
            # carried to another account as text: the threads are in the text and stay with the new session
            self.post("/api/settings", {"switch_carry": "text"})
            s.send({"t": "account", "name": "carry3"})
            s.until(lambda e: e.get("t") == "init" and e.get("sid") == carried)
            s.until(lambda e: e.get("t") == "done")
            self.assertIn('"Keep login" (done)', said("<console-carry>"))
            transcript(carried, WORK, "<console-carry>\nx")  # the fake Claude writes no transcript
            got = json.loads(self.req("GET", f"/api/threads?sid={carried}", h)[2])
            self.assertEqual((got["main"], [x["title"] for x in got["threads"]]), (carried, ["Keep login"]))
            self.assertEqual(json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])["threads"], [])
        finally:
            self.post("/api/settings", {"switch_carry": "auto"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/accounts/remove", {"name": "carry3"})

    # Rule: CON-101
    def test_a_switch_can_carry_the_chat_as_text_in_one_thread(self):
        sid, carried = "c4c4c4c4-bbbb-cccc-dddd-eeeeeeeeeeee", "cccccccc-2222-3333-4444-555555555555"
        transcript(sid, WORK, "plan the work")
        self.post("/api/accounts/add", {"name": "carry2", "token": TOKEN})
        _, st = self.post("/api/settings", {"switch_carry": "text"})
        self.assertEqual(st["compact"]["switch_carry"], "text")
        s, h, _ = self.chat(sid=sid, account="pc")
        try:
            s.until(lambda e: e.get("t") == "state")
            (TMP / "fake.log").write_text("")
            s.send({"t": "account", "name": "carry2"})
            ev, _ = s.until(lambda e: e.get("t") == "carried")
            self.assertEqual((ev["from"], ev["account"]), (sid, "carry2"))
            s.until(lambda e: e.get("t") == "init" and e.get("sid") == carried)
            _, seen = s.until(lambda e: e.get("t") == "done")
            self.assertFalse(any(e.get("t") == "user" for e in seen))  # the text itself is not a bubble
            sent = next(x["message"]["content"] for x in fake_log() if isinstance((x.get("message") or {}).get("content"), str)
                        and x["message"]["content"].startswith("<console-carry>"))
            for part in ("User: plan the work", "Claude: باشه", "[tool Bash: ls]"):
                self.assertIn(part, sent)
            self.assertNotIn("a.txt", sent)  # no tool output
            argv = [x for x in fake_log() if "argv" in x][-1]["argv"]
            self.assertNotIn("--resume", argv)
            # one thread: the new session lists alone, its chat starts with the old one
            transcript(carried, WORK, "<console-carry>\nx")
            ids = [x["id"] for x in json.loads(self.req("GET", "/api/sessions", h)[2])]
            self.assertIn(carried, ids)
            self.assertNotIn(sid, ids)
            items = json.loads(self.req("GET", f"/api/history?sid={carried}", h)[2])["items"]
            self.assertEqual(items[0]["text"], "plan the work")
            move = next(i for i in items if i["kind"] == "carried")
            self.assertEqual(move["account"], "carry2")
        finally:
            self.post("/api/settings", {"switch_carry": "auto"})
            s.send({"t": "close"})
            s.close()
            self.post("/api/accounts/remove", {"name": "carry2"})

    # Rule: CON-136
    # Rule: CON-137
    def test_a_session_keeps_its_title_through_a_carry_and_only_rename_changes_it(self):
        sid, carried = "c6c6c6c6-bbbb-cccc-dddd-eeeeeeeeeeee", "cccccccc-2222-3333-4444-555555555555"
        transcript(sid, WORK, "fix the login page")
        d = TMP / "projects" / str(WORK).replace("/", "-")
        with open(d / f"{sid}.jsonl", "a") as f:  # Claude Code's first title, then a later one and a compact's summary
            for row in ({"type": "ai-title", "aiTitle": "Fix the login page", "sessionId": sid}, {"type": "summary", "summary": "Something else"},
                        {"type": "ai-title", "aiTitle": "Another title", "sessionId": sid}):
                f.write(json.dumps(row, separators=(",", ":")) + "\n")  # as Claude Code writes it
        self.post("/api/accounts/add", {"name": "carry4", "token": TOKEN})
        self.post("/api/settings", {"switch_carry": "text"})
        s, h, _ = self.chat(sid=sid, account="pc")
        title = lambda x: next(r["title"] for r in json.loads(self.req("GET", "/api/sessions", h)[2]) if r["id"] == x)
        try:
            s.until(lambda e: e.get("t") == "state")
            self.assertEqual(title(sid), "Fix the login page")
            s.send({"t": "account", "name": "carry4"})
            s.until(lambda e: e.get("t") == "init" and e.get("sid") == carried)
            s.until(lambda e: e.get("t") == "done")
            transcript(carried, WORK, "<console-carry>\nx")  # the fake Claude writes no transcript
            with open(d / f"{carried}.jsonl", "a") as f:
                f.write(json.dumps({"type": "user", "sessionId": carried, "message": {"role": "user", "content": "[Console thread] The thread \"x\" is done"}}) + "\n")
            self.assertEqual(title(carried), "Fix the login page")  # the carried session is the same session
            # CON-137: the old id opens its newest one
            s2, _, _ = self.chat(sid=sid, account="pc")
            _, seen = s2.until(lambda e: e.get("t") == "prs")  # the join's own state comes after the chat's backlog, before its PRs
            self.assertEqual([e for e in seen if e.get("t") == "state"][-1]["sid"], carried)
            s2.close()
            # only /rename changes it: nothing goes to Claude, the title is written as Claude Code's own line
            (TMP / "fake.log").write_text("")
            s.send({"t": "send", "id": "rn1", "text": "/rename Login work"})
            ev, _ = s.until(lambda e: e.get("t") == "title")
            self.assertEqual(ev["title"], "Login work")
            self.assertFalse(any("rename" in json.dumps(x) for x in fake_log() if "message" in x))
            self.assertEqual(title(carried), "Login work")
            rows = [json.loads(x) for x in (d / f"{carried}.jsonl").read_text().splitlines()]
            self.assertEqual(rows[-1], {"type": "custom-title", "customTitle": "Login work", "sessionId": carried})
            s.send({"t": "send", "id": "rn2", "text": "/rename"})
            ev, _ = s.until(lambda e: e.get("t") == "error")
            self.assertIn("/rename", ev["text"])
        finally:
            self.post("/api/settings", {"switch_carry": "auto"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/accounts/remove", {"name": "carry4"})

    # Rule: CON-138
    # Rule: CON-573
    def test_a_limit_notice_is_not_chat_content(self):
        sid, carried = "c7c7c7c7-bbbb-cccc-dddd-eeeeeeeeeeee", "cccccccc-2222-3333-4444-555555555555"
        limit = "You've hit your 5-hour limit · resets 10:10pm (Asia/Tehran)"
        transcript(sid, WORK, "plan the work")
        d = TMP / "projects" / str(WORK).replace("/", "-")
        with open(d / f"{sid}.jsonl", "a") as f:  # Claude Code's limit message, and an old console report that quoted it
            f.write(json.dumps({"type": "user", "sessionId": sid, "message": {"role": "user", "content": "go on"}}) + "\n")
            f.write(json.dumps({"type": "assistant", "sessionId": sid, "timestamp": "2026-12-29T13:28:37Z", "isApiErrorMessage": True, "error": "rate_limit",
                                "message": {"model": "<synthetic>", "role": "assistant", "content": [{"type": "text", "text": limit}]}}) + "\n")
            f.write(json.dumps({"type": "user", "sessionId": sid, "message": {"role": "user", "content":
                                f'[Console thread] The thread "x" stopped with an error. Its last reply:\n{limit}'}}) + "\n")
        self.post("/api/accounts/add", {"name": "carry5", "token": TOKEN})
        s, h, _ = self.chat(sid=sid, account="pc")
        try:
            items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
            notice, = [i for i in items if i["kind"] == "notice"]
            self.assertEqual((notice["text"], notice["limit"], notice["at"]), (limit, True, 1798550917))
            self.assertEqual(notice["reset"], 1798569600)  # 22:10 in Tehran
            self.assertFalse(any(limit in i.get("text", "") for i in items if i["kind"] in ("assistant", "user")))
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ln1", "text": "limit notice"})
            ev, seen = s.until(lambda e: e.get("t") == "notice")
            self.assertEqual((ev["kind"], ev["text"]), ("limit", limit))
            self.assertGreater(ev["at"], 0)
            s.until(lambda e: e.get("t") == "state" and e.get("limited"))
            _, seen2 = s.until(lambda e: e.get("t") == "done")
            self.assertFalse(any(e.get("t") == "assistant" for e in seen + seen2))  # never Claude's answer
            # a carry leaves it out; a /compact is told to leave such notices out
            (TMP / "fake.log").write_text("")
            self.post("/api/settings", {"switch_carry": "text"})
            s.send({"t": "account", "name": "carry5"})
            s.until(lambda e: e.get("t") == "init" and e.get("sid") == carried)
            s.until(lambda e: e.get("t") == "done")
            sent = next(x["message"]["content"] for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("<console-carry>"))
            self.assertIn("User: go on", sent)
            self.assertNotIn("hit your", sent)
            s.send({"t": "send", "id": "ln2", "text": "/compact"})
            s.until(lambda e: e.get("t") == "compact" and e.get("state") == "done")
            compact = next(x["message"]["content"] for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("/compact"))
            self.assertIn("usage-limit", compact)
        finally:
            self.post("/api/settings", {"switch_carry": "auto"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/accounts/remove", {"name": "carry5"})

    # Rule: CON-139
    def test_a_thread_stopped_by_the_limit_says_so_and_sends_no_limit_text(self):
        main, thread = "a5a5a5a5-1222-cccc-dddd-eeeeeeeeeeee", "7c7c7c7c-2222-3333-4444-555555555555"
        transcript(main, WORK, "plan the walls")
        self.post("/api/projects/main", {"sid": main})  # CON-152: this chat is the project's main session
        self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "tw1", "text": "thread Wall|hit the wall"})
            ev, _ = s.until(lambda e: e.get("t") == "thread" and e.get("state") == "limited", timeout=20)
            self.assertEqual((ev["title"], ev["sid"], ev["summary"]), ("Wall", thread, ""))
            time.sleep(1.5)
            self.assertFalse(any("hit your" in str((x.get("message") or {}).get("content", "")) for x in fake_log()))
            got = json.loads(self.req("GET", f"/api/threads?sid={main}", h)[2])
            self.assertEqual([x["state"] for x in got["threads"] if x["title"] == "Wall"], ["limited"])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # -- CON-225..CON-228: the main session resumes paused work after a usage limit -----------------------------------------
    def resume_setup(self, tries=5):
        """A main session of `work`, threads on, a token account `rs1`, quick resume numbers; returns (main, account)."""
        main = "%08x-1222-cccc-dddd-eeeeeeeeeeee" % (int(time.time() * 1000) & 0xffffffff)
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})
        # quota_fresh 1: the numbers of earlier tests are never room, so a thread starts on the main chat's account and
        # meets its limit there, and no failover (CON-410) takes it elsewhere
        self.post("/api/settings", {"threads": True, "thread_max": 3, "resume_tick": 1, "resume_delay": 0, "resume_backoff": 1, "resume_tries": tries,
                                    "quota_fresh": 1, "quota_unknown_slots": 3})
        self.post("/api/accounts/add", {"name": "rs1", "token": TOKEN})
        USAGE.update({"5h": (0, 0), "7d": (0, 0), "fail": False})
        (TMP / "fake.log").write_text("")
        return main

    def resume_end(self, s=None, main=None):
        USAGE.update({"5h": (0, 0), "7d": (0, 0), "fail": False})
        sids = []
        if main is not None:  # CON-559: work that is left goes on on another account when rs1 is deleted: never in the next test
            h, _ = self.login()
            left = self.threads_of(main, h)
            for title, x in reversed(left.items()):
                for k in x["tasks"]:
                    if k["state"] not in ("done", "failed", "cancelled", "stopped"):
                        self.post("/api/threads/control", {"sid": main, "title": title, "action": "cancel"})
            sids = [main, *(x["sid"] for x in left.values())]  # the main session heard of it
            time.sleep(0.3)
        if s is not None:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        if main is not None:  # the threads' chats too: a token account leaves its runtime file while a chat is open
            for sid in sids:
                if sid:
                    c, _, _ = self.chat(sid=sid, account="rs1", engine="claude", model="default")
                    c.until(lambda e: e.get("t") == "state")
                    c.send({"t": "close"}); c.close()
            time.sleep(0.5)
        self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)]}], "quota_fresh": 600, "quota_unknown_slots": 2, "thread_max": 3, "resume_tick": 60,
                                    "resume_delay": 60, "resume_backoff": 60, "resume_tries": 5})
        self.post("/api/accounts/remove", {"name": "rs1"})

    @staticmethod
    def go_ons():
        return [str(x["message"]["content"]) for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("[Console thread] Go on")]

    def audit_events(self, name, **has):
        out = []
        for line in cli("audit", "1500")[1].splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("event") == name and all(e.get(k) in v for k, v in has.items()):
                out.append(e)
        return out

    def thread_ids(self, main, h):
        return {x["id"] for x in self.threads_of(main, h).values()}

    def limited_thread(self, main, h, s, *hands):
        s.send({"t": "send", "id": "rs%d" % int(time.time() * 1000), "text": self.say("Go.", *hands)})
        return self.wait_threads(main, h, lambda t: len(t) >= len(hands) and all(x["state"] == "limited" for x in t.values()), timeout=30)

    def restart(self):
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                return
            except OSError:
                time.sleep(0.05)

    def suspend(self, name, on=True, kind="accounts"):
        return self.post(f"/api/{kind}/suspend", {"name": name, "suspended": on})

    # Rule: CON-497
    def test_a_suspended_account_gets_no_work(self):
        token = "sk-ant-oat01-" + "s" * 40
        self.post("/api/accounts/add", {"name": "sus1", "token": token})
        self.post("/api/codex-accounts/add", {"name": "susx", "label": "", "way": "key", "key": "sk-proj-" + "s" * 30})
        named = lambda st, key="accounts": {x["name"]: x for x in st[key]}
        read = lambda h, url: {a["name"]: a for a in json.loads(self.req("GET", url, h)[2])}
        s = None
        try:
            h, csrf = self.login()
            self.assertEqual(self.req("POST", "/api/accounts/suspend", self.gw(), {"name": "sus1", "suspended": True})[0], 401)
            self.assertEqual(self.req("POST", "/api/accounts/suspend", h, {"name": "sus1", "suspended": True})[0], 403)
            for bad in ("pc", "nobody"):
                self.assertEqual(self.suspend(bad)[0], 400, bad)
                self.assertEqual(self.suspend(bad, kind="codex-accounts")[0], 400, bad)
            self.assertEqual(self.post("/api/settings", {"default_account": "sus1"})[0], 200)
            status, st = self.suspend("sus1")
            self.assertEqual((status, named(st)["sus1"].get("suspended")), (200, True))
            self.assertNotEqual((st["default_engine"], st["default_account"]), ("claude", "sus1"))  # the one default moved (CON-321)
            self.assertEqual(self.post("/api/settings", {"default_account": "sus1"})[0], 400)
            status, st = self.suspend("susx", kind="codex-accounts")
            self.assertEqual((status, named(st, "codex_accounts")["susx"].get("suspended")), (200, True))
            self.assertEqual(self.post("/api/settings", {"default_codex_account": "susx"})[0], 400)
            USAGE["calls"] = []
            got = {a["name"]: a for a in self.post("/api/usage/refresh", {})[1]["claude"]}["sus1"]
            self.assertEqual((got.get("suspended"), "five_hour" in got), (True, False), got)
            self.assertNotIn("Bearer " + token, USAGE["calls"])
            h, _ = self.login()
            self.assertEqual(read(h, "/api/codex-usage?fresh=1")["susx"].get("suspended"), True)
            s, _, _ = self.chat(cwd=str(WORK), account="pc", engine="claude", model="default")
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "account", "name": "sus1"})
            refused, _ = s.until(lambda e: e.get("t") == "error" or (e.get("t") == "state" and e.get("account") == "sus1"))
            self.assertIn("suspended", refused.get("text", ""), refused)
            s.send({"t": "close"}); s.close(); s = None
            self.restart()  # the state survives a restart
            self.assertEqual(named(self.state())["sus1"].get("suspended"), True)
            status, st = self.suspend("sus1", on=False)
            self.assertEqual((status, named(st)["sus1"].get("suspended", False)), (200, False))
            self.assertIn("five_hour", {a["name"]: a for a in self.post("/api/usage/refresh", {})[1]["claude"]}["sus1"])
        finally:
            if s:
                s.send({"t": "close"}); s.close()
            self.post("/api/accounts/remove", {"name": "sus1"})
            self.post("/api/codex-accounts/remove", {"name": "susx"})

    # Rule: CON-498
    def test_a_chat_on_a_suspended_account_asks_for_another(self):
        self.post("/api/accounts/add", {"name": "sus2", "token": "sk-ant-oat01-" + "t" * 40})
        mine = [(kind, a["name"]) for kind, key in (("accounts", "accounts"), ("codex-accounts", "codex_accounts"))
                for a in self.state()[key] if a["name"] != "pc"]
        sent = lambda s, text: (mid := "su%d" % int(time.time() * 1000), s.send({"t": "send", "id": mid, "text": text}),
                                s.until(lambda e: e.get("t") == "ack" and e.get("id") == mid, timeout=30))[2]
        s = None
        try:
            s, h, _ = self.chat(cwd=str(WORK), account="sus2", engine="claude", model="default")
            s.until(lambda e: e.get("t") == "state")
            self.assertEqual(self.suspend("sus2")[0], 200)
            (TMP / "fake.log").write_text("")
            ack, seen = sent(s, "calm")
            why = " ".join(e.get("text", "") for e in seen if e.get("t") == "error")
            self.assertEqual((ack["ok"], "sus2" in why and "suspended" in why), (False, True), seen)
            self.assertNotIn('"calm"', (TMP / "fake.log").read_text())  # nothing went to the AI
            s.send({"t": "account", "name": "pc"})
            s.until(lambda e: e.get("t") == "state" and e.get("account") == "pc")
            self.assertTrue(sent(s, "calm")[0]["ok"])
            s.until(lambda e: e.get("t") == "done", timeout=30)
            s.send({"t": "close"}); s.close(); s = None
            # every account suspended, the default one of them: a new message says so, and `pc` does not take it silently
            self.assertEqual(self.post("/api/settings", {"default_account": "sus2"})[0] if self.suspend("sus2", on=False)[0] == 200 else 0, 200)
            for kind, name in mine:
                self.assertEqual(self.suspend(name, kind=kind)[0], 200)
            st = self.state()
            s, _, _ = self.chat(cwd=str(WORK), account=st["default_account"], engine="claude", model="default")
            s.until(lambda e: e.get("t") == "state")
            ack, seen = sent(s, "calm")
            why = " ".join(e.get("text", "") for e in seen if e.get("t") == "error")
            self.assertEqual((ack["ok"], "every account is suspended" in why), (False, True), seen)
        finally:
            if s:
                s.send({"t": "close"}); s.close()
            for kind, name in mine:
                self.suspend(name, on=False, kind=kind)
            self.post("/api/settings", {"default_account": "pc"})
            self.post("/api/accounts/remove", {"name": "sus2"})

    # Rule: CON-495
    def test_the_read_time_moves_only_after_a_whole_read(self):
        self.post("/api/accounts/add", {"name": "wr1", "token": TOKEN3})
        one = lambda r: {a["name"]: a for a in r["claude"]}["wr1"]
        s = None
        try:
            USAGE.update({"5h": (30, time.time() + 3600), "7d": (50, time.time() + 86400), "fail": False, "hang": None, "half": False})
            first = one(self.post("/api/usage/refresh", {})[1])
            time.sleep(1.1)  # the time is kept to the second
            USAGE.update({"5h": (31, time.time() + 3600), "half": True})
            half = one(self.post("/api/usage/refresh", {})[1])
            self.assertEqual((half["at"], half.get("stale"), half["five_hour"]["used"], half["seven_day"]["used"]), (first["at"], True, 30, 50), half)
            USAGE["half"] = False
            whole = one(self.post("/api/usage/refresh", {})[1])
            self.assertNotIn("stale", whole)
            self.assertNotEqual(whole["at"], first["at"])
            time.sleep(1.1)
            s, h, _ = self.chat(cwd=str(WORK), account="wr1", engine="claude", model="default")
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "wr%d" % int(time.time() * 1000), "text": "calm"})  # a 7-day limit event: 10%
            s.until(lambda e: e.get("t") == "done", timeout=30)
            after = {a["name"]: a for a in json.loads(self.req("GET", "/api/usage", h)[2])}["wr1"]
            self.assertEqual((after["seven_day"]["used"], after["at"]), (10, whole["at"]), after)
        finally:
            if s:
                s.send({"t": "close"}); s.close()
            USAGE.update({"5h": (0, 0), "7d": (0, 0), "fail": False, "hang": None, "half": False})
            self.post("/api/accounts/remove", {"name": "wr1"})

    # Rule: CON-226
    # Rule: CON-319, CON-320
    def test_a_refresh_reads_every_account_at_once_and_a_failure_keeps_the_last_numbers(self):
        self.post("/api/accounts/add", {"name": "rf1", "token": TOKEN2})
        self.post("/api/accounts/add", {"name": "rf2", "token": TOKEN3})
        claude = lambda r: {a["name"]: a for a in r["claude"]}
        try:
            USAGE.update({"5h": (30, time.time() + 3600), "7d": (50, time.time() + 86400), "fail": False, "hang": None})
            status, got = self.post("/api/usage/refresh", {})
            self.assertEqual(status, 200, got)
            self.assertIsInstance(got["codex"], list)
            self.assertEqual(claude(got)["rf2"]["five_hour"]["used"], 30)
            self.assertIn("at", claude(got)["rf2"])  # CON-319: when it was read
            self.assertEqual(claude(got)["rf1"]["five_hour"]["used"], 0)
            # the minute cache answers a normal read; a refresh never does
            USAGE["5h"] = (40, time.time() + 3600)
            h, _ = self.login()
            cached = {a["name"]: a for a in json.loads(self.req("GET", "/api/usage", h)[2])}
            self.assertEqual(cached["rf2"]["five_hour"]["used"], 30)
            self.assertEqual(claude(self.post("/api/usage/refresh", {})[1])["rf2"]["five_hour"]["used"], 40)
            # rf2's API hangs: rf1 answers at once, rf2 ends after usage_timeout with its last numbers, marked stale (CON-300's way)
            self.assertEqual(self.post("/api/settings", {"usage_timeout": 3})[0], 200)
            USAGE["hang"] = TOKEN3
            t0 = time.time()
            status, got = self.post("/api/usage/refresh", {})
            self.assertEqual(status, 200, got)
            self.assertLess(time.time() - t0, 8)
            self.assertEqual(claude(got)["rf1"]["five_hour"]["used"], 0)
            self.assertNotIn("error", claude(got)["rf1"])
            rf2 = claude(got)["rf2"]
            self.assertEqual((rf2["five_hour"]["used"], rf2["stale"]), (40, True))
            self.assertIn("no answer", rf2["why"])
            self.assertIn("at", rf2)
        finally:
            USAGE.update({"5h": (0, 0), "7d": (0, 0), "fail": False, "hang": None})
            self.post("/api/settings", {"usage_timeout": 10})
            for n in ("rf1", "rf2"):
                self.post("/api/accounts/remove", {"name": n})

    # Rule: CON-228
    def test_a_five_hour_reset_resumes_the_thread_once_when_the_weekly_window_has_room(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 6), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w1 hit the wall"))
            time.sleep(2)
            self.assertEqual(self.go_ons(), [])  # the 5-hour window has not reset yet
            USAGE["5h"] = (0, t0 + 6 + 5 * 3600)  # it resets
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] != "limited", timeout=30)
            self.assertGreaterEqual(time.time(), int(t0 + 6))  # the API gives whole seconds
            time.sleep(3)  # more looks: still one continuation (CON-228)
            self.assertEqual(len(self.go_ons()), 1)
            self.assertEqual(self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=30)["Wall"]["state"], "done")
        finally:
            self.resume_end(s, main)

    # Rule: CON-226
    def test_a_five_hour_reset_waits_for_the_weekly_window_then_resumes(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 5), (100, t0 + 14)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w2 hit the wall"))
            time.sleep(max(0.5, t0 + 8 - time.time()))
            USAGE["5h"] = (0, t0 + 5 * 3600)  # the 5-hour window reset; the weekly one is full for some seconds more
            time.sleep(2)
            self.assertEqual(self.go_ons(), [])
            self.assertEqual(self.threads_of(main, h)["Wall"]["state"], "limited")
            # it waits for the weekly reset: read at the limit already, or after the 5-hour one
            waits = self.audit_events("resume_waiting", id=self.thread_ids(main, h))
            until = self.threads_of(main, h)["Wall"]["limited_until"]
            self.assertTrue(any(e.get("window") == "seven_day" for e in waits)
                            or bool(until) and datetime.fromisoformat(until).timestamp() >= int(t0 + 14), (waits, until))
            USAGE["7d"] = (5, t0 + 7 * 86400)  # the weekly window resets
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            self.assertGreaterEqual(time.time(), int(t0 + 14))
            self.assertEqual(len(self.go_ons()), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-224
    # Rule: CON-226
    def test_a_paused_thread_goes_on_on_the_main_chats_new_account(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w9 hit the wall"))
            self.post("/api/accounts/add", {"name": "rs2", "token": TOKEN2})  # only now: at the limit no account had room, so it paused (CON-410)
            time.sleep(2)
            self.assertEqual(self.go_ons(), [])
            s.send({"t": "account", "name": "rs2"})
            _, seen = s.until(lambda e: e.get("t") == "thread" and e.get("title") == "Wall" and e.get("state") == "done", timeout=40)
            self.assertFalse([e for e in seen if e.get("t") == "thread_account"])  # no toast for a thread
            self.assertEqual(len(self.go_ons()), 1)
            self.assertEqual(self.threads_of(main, h)["Wall"]["account"], "rs2")
        finally:
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs2"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache: the next test reads it again

    # Rule: CON-410
    def test_a_limited_thread_moves_to_an_account_with_known_room_once(self):
        main = self.resume_setup()
        self.post("/api/settings", {"quota_fresh": 600})
        self.post("/api/accounts/add", {"name": "rs5", "token": TOKEN2})
        USAGE["hang"] = TOKEN  # rs1 never answers (unknown: it may start there); rs5's room is read and known
        self.post("/api/usage/refresh", {})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "fo1", "text": self.say("Go.", self.hand("Wall", "worker wf hit the wall", category="bug", complexity="medium", risk="low"))})
            t = self.wait_threads(main, h, lambda t: t.get("Wall", {}).get("state") == "done", timeout=40)
            self.assertNotEqual(t["Wall"]["account"], "rs1")  # rs5, or this PC's own login when its room is known too
            self.assertTrue(self.audit_events("thread_failover", id=self.thread_ids(main, h)))
            self.assertEqual(len(self.go_ons()), 1)  # it went on once, where it stopped
        finally:
            USAGE["hang"] = None
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs5"})

    # Rule: CON-139
    # Rule: CON-333
    # Rule: CON-334
    def test_codex_worker_quota_and_failure_reach_a_claude_parent(self):
        main = "a5a5a5a5-1333-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "check the accounts")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/codex-accounts/add", {"name": "quota7", "way": "key", "key": "sk-proj-" + "q" * 30})
        self.post("/api/settings", {"default_codex_account": "quota7", "thread_engine": "codex", "thread_model": "default", "quota_fresh": 1})  # its full numbers are not known yet: it runs and meets the limit
        reset = int(time.time()) + 3600
        self.quota("quota7", {"result": {"rateLimits": {"primary": {
            "windowDurationMins": 300, "usedPercent": 100, "resetsAt": reset}}}})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "cw1", "text": "thread OAuth 7|keep me worker quota wall"})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=30)
            self.assertIn('The thread "OAuth 7" hit the usage limit of the Codex account "quota7"', told["text"])
            self.assertIn(time.strftime("%Y-%m-%d %H:%M", time.localtime(reset)), told["text"])
            self.assertIn('- limited: "OAuth 7"', told["text"])
            self.assertNotIn('- running: "OAuth 7"', told["text"])
            self.assertNotIn("Private quota details", told["text"])
            row = self.threads_of(main, h)["OAuth 7"]
            self.assertEqual((row["state"], row["tasks"][0]["state"]), ("limited", "limited"))
            s.until(lambda e: e.get("t") == "done")
            self.post("/api/codex-accounts/add", {"name": "quota9", "way": "key", "key": "sk-proj-" + "z" * 30})  # CON-557: with quota7 full, never the hidden `pc`
            s.send({"t": "send", "id": "cw2", "text": "thread Offline|keep me gateway down"})
            failed, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=20)
            self.assertIn('The thread "Offline" failed', failed["text"])
            self.assertIn("Codex could not reach its server", failed["text"])
            self.assertIn('- failed: "Offline"', failed["text"])
            self.assertNotIn("127.0.0.1", failed["text"])
            self.assertEqual(sum('The thread "OAuth 7" hit the usage limit' in str((x.get("message") or {}).get("content", ""))
                                 for x in fake_log()), 1)
        finally:
            self.post("/api/threads/control", {"sid": main, "title": "OAuth 7", "action": "cancel"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"default_codex_account": "pc", "thread_engine": "claude", "quota_fresh": 600})
            self.post("/api/settings", {"main_engine": "claude"})
            self.post("/api/codex-accounts/remove", {"name": "quota7"})
            self.post("/api/codex-accounts/remove", {"name": "quota9"})

    # Rule: CON-350
    def test_a_codex_thread_paused_by_its_quota_goes_on_after_the_reset(self):
        main = "a5a5a5a5-1345-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the codex work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/codex-accounts/add", {"name": "quota8", "way": "key", "key": "sk-proj-" + "r" * 30})
        self.post("/api/settings", {"threads": True, "default_codex_account": "quota8", "thread_engine": "codex", "thread_model": "default",
                                    "resume_tick": 1, "resume_delay": 0, "resume_backoff": 1, "resume_tries": 5})
        reset = int(time.time()) + 5
        self.quota("quota8", {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 100, "resetsAt": reset}}}})
        (TMP / "codex.log").write_text("")
        go_ons = lambda: [x for x in codex_log() if "Go on with your task" in str(x.get("prompt", ""))]
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "cr1", "text": "thread Codex wall|keep me worker quota wall"})
            self.wait_threads(main, h, lambda t: t.get("Codex wall", {}).get("state") == "limited", timeout=30)
            self.assertEqual(go_ons(), [])
            # the quota resets and has room: the scheduler reads the Codex account and the thread goes on by itself
            self.quota("quota8", {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 0, "resetsAt": reset + 18000}}}})
            end = time.time() + 40
            while not go_ons() and time.time() < end:
                time.sleep(0.2)
            self.assertTrue(go_ons(), codex_log())
            self.assertGreaterEqual(time.time(), reset)
        finally:
            self.post("/api/threads/control", {"sid": main, "title": "Codex wall", "action": "cancel"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"default_codex_account": "pc", "thread_engine": "claude", "resume_tick": 60, "resume_delay": 60,
                                        "resume_backoff": 60, "resume_tries": 5})
            self.post("/api/codex-accounts/remove", {"name": "quota8"})

    # Rule: CON-334
    # Rule: CON-335
    def test_parent_hears_once_about_silence_and_sees_permission_separately(self):
        main = "a5a5a5a5-1444-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "watch my workers")
        self.post("/api/projects/main", {"sid": main})
        self.assertEqual(self.post("/api/settings", {"thread_idle": -1})[0], 400)
        _, settings = self.post("/api/settings", {"thread_engine": "claude", "thread_mode": "default", "thread_idle": 1, "resume_tick": 1})
        self.assertEqual(settings["thread_defaults"]["idle"], 1)
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "p1", "text": "thread Quiet|worker quiet wait 5"})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=15)
            self.assertIn('- inactive: "Quiet"', told["text"])
            self.assertEqual(self.threads_of(main, h)["Quiet"]["tasks"][0]["state"], "inactive")
            self.wait_threads(main, h, lambda t: t["Quiet"]["state"] == "done")
            s.until(lambda e: e.get("t") == "user" and 'The thread "Quiet" is done' in e.get("text", ""))
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(sum('- inactive: "Quiet"' in str((x.get("message") or {}).get("content", ""))
                                 for x in fake_log()), 1)
            s.send({"t": "send", "id": "p2", "text": "thread Permit|worker permit"})
            told, _ = s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=15)
            self.assertIn('- permission: "Permit"', told["text"])
            self.assertNotIn('- running: "Permit"', told["text"])
            self.assertEqual(self.threads_of(main, h)["Permit"]["state"], "waiting")
        finally:
            self.post("/api/threads/control", {"sid": main, "title": "Permit", "action": "close"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_idle": 900, "resume_tick": 60, "thread_mode": "acceptEdits"})

    # Rule: CON-327
    # Rule: CON-139
    def test_the_main_session_hears_of_a_thread_limit_and_the_card_switches_it(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        told = lambda: [str(x["message"]["content"]) for x in fake_log()
                        if str((x.get("message") or {}).get("content", "")).startswith('[Console thread] The thread "Wall" hit the usage limit')]
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w7 hit the wall"))
            default = json.loads(self.req("GET", "/api/state", h)[2])["default_account"]
            self.post("/api/accounts/add", {"name": "rs2", "token": TOKEN2})  # only now: at the limit no account had room, so it paused (CON-410)
            for _ in range(100):
                if told():
                    break
                time.sleep(0.1)
            self.assertEqual(len(told()), 1)
            self.assertIn('"rs1"', told()[0])
            self.assertIn('- limited: "Wall"', told()[0])
            self.assertNotIn('- running: "Wall"', told()[0])
            self.assertNotIn("hit your", told()[0])  # never the limit text
            status, res = self.post("/api/threads/control", {"sid": main, "title": "Wall", "action": "account", "account": "rs2"})
            self.assertEqual(status, 200, res)
            self.assertIn("rs2", res["said"])
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            self.assertEqual(self.threads_of(main, h)["Wall"]["account"], "rs2")
            self.assertEqual(len(self.go_ons()), 1)  # it went on once
            self.assertEqual(len(told()), 1)  # told once per pause
            self.assertFalse(self.audit_events("account_switch", sid=[main]))  # the main chat stays on rs1
            self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["default_account"], default)  # CON-95: the default too
            status, res = self.post("/api/threads/control", {"sid": main, "title": "Wall", "action": "account", "account": "nope"})
            self.assertIn("nope", res["said"])
        finally:
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs2"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache

    @staticmethod
    def console_told(part):
        return [str(x["message"]["content"]) for x in fake_log()
                if str((x.get("message") or {}).get("content", "")).startswith("[Console thread]") and part in str(x["message"]["content"])]

    def wait_told(self, part, timeout=30):
        end = time.time() + timeout
        while time.time() < end:
            if self.console_told(part):
                return self.console_told(part)
            time.sleep(0.1)
        raise AssertionError(f"never told: {part}")

    # Rule: CON-400 CON-401 CON-402 CON-403 CON-408 CON-413 CON-414 CON-415
    def test_routed_specialists_and_their_join(self):
        main = "c3c3c3c3-1400-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan")
        self.post("/api/projects/main", {"sid": main})
        self.assertEqual(self.post("/api/settings", {"quota_low": 60, "quota_high": 40})[0], 400)
        self.assertEqual(self.post("/api/settings", {"route_rules": [{"category": "edit", "mode": "ignore"}]})[0], 400)
        self.post("/api/settings", {"threads": True, "thread_engine": "claude", "thread_max": 2})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="opus")
        try:
            s.until(lambda e: e.get("t") == "state")
            prompt = argv_of(lambda a: main in a)
            for key in ("category", "complexity", "needs", "after", "tdd", "[[console:tdd]]"):
                self.assertIn(key, prompt[prompt.index("--append-system-prompt") + 1])
            s.send({"t": "send", "id": "specialists", "text": self.say("Plan.",
                self.hand("Title", "worker rtitle wait 2", category="edit", complexity="low", touches=["web/index.html"]),
                self.hand("API", "worker rapi", category="architecture", complexity="high", touches=["web/"]),
                self.hand("Join", "worker rjoin", after=["Title", "API"], category="tests", needs=["tests"]),
                self.hand("Impossible", "worker rbad", needs=["missing_tool"]),
                self.hand("Logo", "worker rlogo", category="image"),
                self.hand("Broken", "worker rbroken", after="Title"))})
            t = self.wait_threads(main, h, lambda t: t.get("Join", {}).get("state") == "done")
            self.assertEqual(set(t), {"Title", "API", "Join"})
            self.assertEqual((t["Title"]["route"]["model"], t["Title"]["route"]["effort"]), ("haiku", "low"))
            self.assertEqual(t["API"]["route"]["model"], "opus")
            self.assertEqual(t["Join"]["route"]["category"], "tests")
            self.assertEqual(len(t["Join"]["route"]["after"]), 2)
            self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.thread_starts()], ["rtitle", "rapi", "rjoin"])
            self.assertIn("did it", self.thread_starts()[-1])
        finally:
            s.send({"t": "close"}); s.close()

    # Rule: CON-375
    # Rule: CON-376
    # Rule: CON-377
    # Rule: CON-379
    def test_the_main_session_sets_each_threads_setup_and_reads_the_usage(self):
        main = "c3c3c3c3-1375-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the setup")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_engine": "claude", "thread_max": 3})
        self.post("/api/accounts/add", {"name": "astra", "token": TOKEN2})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="claude-opus-5-5", effort="high")
        try:
            s.until(lambda e: e.get("t") == "state")
            first = argv_of(lambda a: main in a)
            rule = first[first.index("--append-system-prompt") + 1]
            for word in ('"account"', '"model": "sol"', '"effort": "high"', "|setup", "[[console:usage]]", "near its limit"):  # CON-379
                self.assertIn(word, rule)
            s.send({"t": "config", "effort": "high"})  # a reopened chat runs its own kept effort (CON-353): pick High here
            s.until(lambda e: e.get("t") == "state" and e.get("effort") == "high")
            # CON-375: a hand names its account, model and effort; one with none uses the standard policy; bad ones are refused
            s.send({"t": "send", "id": "su1", "text": self.say("Go.",
                self.hand("Photos", "worker ph1", model="claude-sonnet-5-5", effort="low", account="astra"),
                self.hand("Plain", "worker pl1"),
                self.hand("Bad", "worker bd1", account="nope"),
                self.hand("Off", "worker of1", model="no-such-model"))})
            t = self.wait_threads(main, h, lambda t: t.get("Photos", {}).get("state") == "done" and t.get("Plain", {}).get("state") == "done")
            self.assertNotIn("Bad", t)
            self.assertNotIn("Off", t)
            self.assertEqual((t["Photos"]["account"], t["Plain"]["account"]), ("astra", "pc"))
            fresh = [x["argv"] for x in fake_log() if "argv" in x and "--resume" not in x["argv"]]
            got = {(a[a.index("--model") + 1], a[a.index("--effort") + 1] if "--effort" in a else "default") for a in fresh}
            self.assertEqual(got, {("claude-sonnet-5-5", "low"), ("sonnet", "medium")})
            told = "\n".join(self.wait_told('"Bad" was not queued'))
            self.assertIn('there is no Claude account "nope"', told)
            self.assertIn('"Off" was not queued: the model "no-such-model" is not known', told)
            # CON-377: the usage line: taken out of the reply; the next console message lists accounts, usage, models, efforts
            s.send({"t": "send", "id": "su2", "text": self.say("Checking.", "[[console:usage]]")})
            said, _ = s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "Checking.")
            usage = self.wait_told("Accounts and usage")[0]
            for word in ('"astra"', '"pc"', "5-hour", "Models that are on", "sonnet", "Efforts: Claude: low, medium, high, xhigh, max", "90%"):
                self.assertIn(word, usage)
            self.assertNotIn("sk-ant", usage)  # never a token
            self.assertNotIn("[[console:usage]]", said["text"])
            # CON-376: a stopped thread gets another model and effort; it goes on with them after continue
            s.send({"t": "send", "id": "su3", "text": self.say("Slow.", self.hand("Slow", "worker sl1 wait 30"))})
            self.wait_threads(main, h, lambda t: t.get("Slow", {}).get("state") == "working" and t["Slow"]["sid"])
            s.send({"t": "send", "id": "su4", "text": self.say("Stop.", self.control("Slow", "stop"))})
            self.wait_threads(main, h, lambda t: t["Slow"]["state"] == "stopped")
            s.send({"t": "send", "id": "su5", "text": self.say("New model.", self.control("Slow", "setup", model="haiku", effort="medium"))})
            self.assertIn('"Slow" now runs on the model haiku, the effort medium', self.wait_told('"Slow" now runs on')[0])
            s.send({"t": "send", "id": "su6", "text": self.say("Go on.", self.control("Slow", "continue"))})
            again = argv_of(lambda a: "--resume" in a and "haiku" in a, timeout=20)
            self.assertEqual(again[again.index("--effort") + 1], "medium")
            s.send({"t": "send", "id": "su7", "text": self.say("Bad.", self.control("Slow", "setup", account="nope"))})
            self.assertIn('there is no Claude account "nope"; nothing changed', self.wait_told('"Slow": there is no')[0])
        finally:
            for x in ("Slow", "Photos", "Plain"):
                self.post("/api/threads/control", {"sid": main, "title": x, "action": "close"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/accounts/remove", {"name": "astra"})

    # Rule: CON-442
    # Rule: CON-443
    def test_a_thread_names_its_exact_model_in_every_state(self):
        main = "c3c3c3c3-1442-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the names")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_engine": "claude", "thread_max": 1})
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="opus")
        told = lambda n, *lines: s.send({"t": "send", "id": n, "text": self.say("Go.", *lines)})
        try:
            s.until(lambda e: e.get("t") == "state")
            told("mn1", self.hand("Runs", "worker mn1 wait 60 real name", category="edit", complexity="low", engine="claude"),
                 self.hand("Waits", "worker mn2", category="architecture", engine="claude"),
                 self.hand("Codex waits", "worker mn3", model="gpt-6.2-sol"))
            t = self.wait_threads(main, h, lambda t: len(t) == 3 and t["Runs"]["state"] == "working" and t["Runs"]["model"] == "claude-haiku-9-1")
            # queued: the router's choice, on the card as in the routing details
            self.assertEqual({k: (x["state"], x["model"], x["route"]["model"]) for k, x in t.items() if k != "Runs"},
                             {"Waits": ("queued", "opus", "opus"), "Codex waits": ("queued", "gpt-6.2-sol", "gpt-6.2-sol")})
            # the model list learned the alias from Claude's own report, and nothing it did not say
            self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["models"]["names"], {"haiku": "claude-haiku-9-1"})
            # the router's choice goes away with its model, and comes back with it
            self.post("/api/settings", {"models_off": {"claude": ["opus"]}})
            t = self.wait_threads(main, h, lambda t: t["Waits"]["model"] is None)
            self.assertEqual((t["Waits"]["state"], t["Waits"]["route"]["model"]), ("queued", ""))
            self.post("/api/settings", {"models_off": {"claude": []}})
            self.wait_threads(main, h, lambda t: t["Waits"]["model"] == "opus")
            # a setup command changes a queued thread's model at once; its alias has its full name now
            told("mn2", self.control("Waits", "setup", model="haiku"))
            t = self.wait_threads(main, h, lambda t: t["Waits"]["model"] == "claude-haiku-9-1")
            self.assertEqual((t["Waits"]["state"], t["Waits"]["route"]["model"]), ("queued", "haiku"))
            told("mn3", self.control("Waits", "cancel"), self.control("Codex waits", "cancel"), self.control("Runs", "stop"))
            t = self.wait_threads(main, h, lambda t: [x["state"] for x in t.values()] == ["stopped", "cancelled", "cancelled"])
            self.assertEqual([x["model"] for x in t.values()], ["claude-haiku-9-1", "claude-haiku-9-1", "gpt-6.2-sol"])
            # ended with no open chat: the model of its last answer
            sid = t["Runs"]["sid"]
            self.post("/api/threads/control", {"sid": main, "title": "Runs", "action": "close"})
            transcript(sid, WORK, "[Console thread] You are a thread", model="claude-haiku-9-2")
            self.wait_threads(main, h, lambda t: t["Runs"]["model"] == "claude-haiku-9-2")
        finally:
            self.post("/api/settings", {"models_off": {"claude": []}, "thread_max": 3})
            for x in ("Waits", "Codex waits", "Runs"):
                self.post("/api/threads/control", {"sid": main, "title": x, "action": "close"})
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-376
    def test_a_setup_line_moves_a_limited_thread_and_it_goes_on_once(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w9 hit the wall"))
            self.post("/api/accounts/add", {"name": "rs4", "token": TOKEN2})  # only now: at the limit no account had room, so it paused (CON-410)
            s.send({"t": "send", "id": "mv1", "text": self.say("Moving it.", self.control("Wall", "setup", account="rs4"))})
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            self.assertEqual(self.threads_of(main, h)["Wall"]["account"], "rs4")
            self.assertEqual(len(self.go_ons()), 1)  # it went on once, where it stopped
            self.assertIn("goes on where it stopped", self.wait_told('"Wall" now runs on the account "rs4"')[0])
            self.assertFalse(self.audit_events("account_switch", sid=[main]))  # the main chat stays on rs1
        finally:
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs4"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache

    # Rule: CON-378
    def test_the_main_session_hears_once_when_a_threads_account_is_near_its_limit(self):
        main = self.resume_setup()
        self.post("/api/settings", {"thread_limit_warn": 90})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "nl1", "text": self.say("Go.", self.hand("Big", "worker bg1 wait 30"))})
            self.wait_threads(main, h, lambda t: t.get("Big", {}).get("state") == "working")
            USAGE["5h"] = (92, time.time() + 3600)
            self.post("/api/usage/refresh", {})  # the console reads its accounts' numbers (the page does it too)
            told = self.wait_told('The Claude account "rs1" of the thread "Big" is at 92%')
            self.assertIn("5-hour window", told[0])
            self.assertIn('"action": "setup"', told[0])
            time.sleep(2.5)  # several looks later (resume_tick is 1 s): still once
            self.assertEqual(len(self.console_told('of the thread "Big" is at')), 1)
            self.assertTrue(self.audit_events("thread_near_limit", account=["rs1"]))
        finally:
            self.post("/api/threads/control", {"sid": main, "title": "Big", "action": "cancel"})
            self.resume_end(s, main)
            self.post("/api/restart", {})

    # Rule: CON-360
    def test_a_switch_in_a_limited_threads_own_chat_continues_it_once(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        w = None
        try:
            s.until(lambda e: e.get("t") == "state")
            t = self.limited_thread(main, h, s, self.hand("Wall", "worker w8 own switch hit the wall"))
            self.post("/api/accounts/add", {"name": "rs3", "token": TOKEN2})  # only now: at the limit no account had room, so it paused (CON-410)
            w, _, _ = self.chat(sid=t["Wall"]["sid"], account="rs1", engine="claude", model="default")
            w.until(lambda e: e.get("t") == "state")
            w.send({"t": "account", "name": "rs3"})
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            t = self.threads_of(main, h)
            self.assertEqual(t["Wall"]["account"], "rs3")
            self.assertEqual(len(self.go_ons()), 1)  # it went on once, in its own session
            self.assertFalse([x for x in fake_log() if "The account was switched" in str((x.get("message") or {}).get("content", ""))])
            self.assertTrue(self.audit_events("thread_resume_own_switch", id=[t["Wall"]["id"]]))
            self.assertFalse(self.audit_events("account_switch", sid=[main]))  # the main chat stays on rs1
            time.sleep(1.5)
            self.assertEqual(len(self.go_ons()), 1)  # the limit scheduler does not run it again
        finally:
            if w is not None:
                w.close()
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs3"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache

    # Rule: CON-360
    def test_a_switch_in_a_thread_the_owner_stopped_keeps_it_stopped(self):
        main = "b3b3b3b3-1360-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
        self.post("/api/accounts/add", {"name": "st2", "token": TOKEN2})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        w = None
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "st1", "text": self.say("Go.", self.hand("Halt", "own stop worker st wait 30"))})
            t = self.wait_threads(main, h, lambda t: t.get("Halt", {}).get("state") == "working" and t["Halt"]["sid"])
            self.post("/api/threads/control", {"sid": main, "title": "Halt", "action": "stop"})
            self.wait_threads(main, h, lambda t: t["Halt"]["state"] == "stopped")
            w, _, _ = self.chat(sid=t["Halt"]["sid"], account="pc", engine="claude")
            w.until(lambda e: e.get("t") == "state")
            w.send({"t": "account", "name": "st2"})
            w.until(lambda e: e.get("t") == "state" and e.get("account") == "st2")
            time.sleep(1.5)
            self.assertEqual(self.threads_of(main, h)["Halt"]["state"], "stopped")  # the owner's stop is kept
            self.assertEqual(self.go_ons(), [])
            self.assertFalse(self.audit_events("thread_resume_own_switch", id=[t["Halt"]["id"]]))
        finally:
            if w is not None:
                w.send({"t": "close"}); w.close()
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/threads/control", {"sid": main, "title": "Halt", "action": "cancel"})
            self.post("/api/accounts/remove", {"name": "st2"})

    # Rule: CON-360
    def test_a_codex_switch_in_a_limited_threads_own_chat_continues_it(self):
        main = "a5a5a5a5-1360-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the codex work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/codex-accounts/add", {"name": "quota8", "way": "key", "key": "sk-proj-" + "r" * 30})
        self.post("/api/codex-accounts/add", {"name": "quota9", "way": "key", "key": "sk-proj-" + "q" * 30})
        self.post("/api/settings", {"threads": True, "default_codex_account": "quota8", "thread_engine": "codex", "thread_model": "default"})
        # The task is tied to quota8, which keeps room (a full account gets no thread): the owner's pick wins over that tie. The
        # automatic resume is off here, so only the switch starts it; the next test has both.
        work = {"name": "work", "folders": [str(WORK)]}
        self.post("/api/settings", {"projects": [{**work, "auto_resume": False}]})
        (TMP / "codex.log").write_text("")
        go_ons = lambda: [x for x in codex_log() if "Go on with your task" in str(x.get("prompt", ""))]
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        w = None
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "cq1", "text": self.say(self.hand("Codex wall", "keep me worker quota wall", account="quota8"))})
            t = self.wait_threads(main, h, lambda t: t.get("Codex wall", {}).get("state") == "limited", timeout=30)
            self.assertEqual(t["Codex wall"]["account"], "quota8")
            self.assertEqual(go_ons(), [])
            w, _, _ = self.chat(sid=t["Codex wall"]["sid"], engine="codex", model="default", codex_account="quota8")
            w.until(lambda e: e.get("t") == "state")
            w.send({"t": "codex_account", "name": "quota9"})
            end = time.time() + 30
            while not go_ons() and time.time() < end:
                time.sleep(0.2)
            self.assertTrue(go_ons(), codex_log())
            self.assertEqual(go_ons()[0]["home"], str(CONSOLE / "codex" / "quota9"))
            self.assertTrue(self.audit_events("thread_resume_own_switch", id=[t["Codex wall"]["id"]]))
        finally:
            self.post("/api/threads/control", {"sid": main, "title": "Codex wall", "action": "cancel"})
            if w is not None:
                w.send({"t": "close"}); w.close()
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"projects": [work], "default_codex_account": "pc", "thread_engine": "claude"})
            self.post("/api/codex-accounts/remove", {"name": "quota8"})
            self.post("/api/codex-accounts/remove", {"name": "quota9"})

    # Rule: CON-360
    def test_a_switch_wins_over_an_automatic_resume_that_waits_in_the_queue(self):
        main = "a5a5a5a5-1361-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the codex work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/codex-accounts/add", {"name": "quota8", "way": "key", "key": "sk-proj-" + "r" * 30})
        self.post("/api/codex-accounts/add", {"name": "quota9", "way": "key", "key": "sk-proj-" + "q" * 30})
        for name in ("quota8", "quota9"):  # known room: without it the automatic resume never queues the task (CON-226)
            self.quota(name, {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 0, "resetsAt": int(time.time()) + 18000}}}})
        self.post("/api/settings", {"threads": True, "thread_max": 1, "default_codex_account": "quota8", "thread_model": "default",
                                    "resume_tick": 1, "resume_delay": 0, "resume_backoff": 1, "resume_tries": 5})
        (TMP / "codex.log").write_text("")
        go_ons = lambda: [x for x in codex_log() if "Go on with your task" in str(x.get("prompt", ""))]
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        w = None
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "cq2", "text": self.say(self.hand("Codex wall", "keep me worker quota wall", engine="codex", account="quota8"),
                                                               self.hand("Holds the place", "worker hp9 wait 60", engine="claude"))})
            # quota8 has room, so the automatic resume queues the task again; the other thread holds the only place
            t = self.wait_threads(main, h, lambda t: t.get("Codex wall", {}).get("sid") and t["Codex wall"]["state"] == "queued"
                                  and t["Holds the place"]["state"] == "working")
            self.assertEqual(go_ons(), [])
            w, _, _ = self.chat(sid=t["Codex wall"]["sid"], engine="codex", model="default", codex_account="quota8")
            w.until(lambda e: e.get("t") == "state")
            w.send({"t": "codex_account", "name": "quota9"})
            w.until(lambda e: e.get("t") == "state" and e.get("codex_account") == "quota9")
            self.post("/api/threads/control", {"sid": main, "title": "Holds the place", "action": "cancel"})
            end = time.time() + 30
            while not go_ons() and time.time() < end:
                time.sleep(0.2)
            self.assertTrue(go_ons(), codex_log())
            self.assertEqual(go_ons()[0]["home"], str(CONSOLE / "codex" / "quota9"))
        finally:
            for title in ("Codex wall", "Holds the place"):
                self.post("/api/threads/control", {"sid": main, "title": title, "action": "cancel"})
            if w is not None:
                w.send({"t": "close"}); w.close()
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/settings", {"thread_max": 3, "default_codex_account": "pc", "resume_tick": 60, "resume_delay": 60,
                                        "resume_backoff": 60, "resume_tries": 5})
            self.post("/api/codex-accounts/remove", {"name": "quota8"})
            self.post("/api/codex-accounts/remove", {"name": "quota9"})

    # Rule: CON-326
    def test_a_switch_of_the_main_chat_moves_its_stopped_threads_not_the_owners(self):
        main = "b3b3b3b3-1319-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_max": 2, "thread_engine": "claude"})
        self.post("/api/accounts/add", {"name": "mv2", "token": TOKEN2})
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "mvm1", "text": self.say("Go.", self.hand("Task A", "worker ma wait 30"), self.hand("Task B", "worker mb wait 30"))})
            self.wait_threads(main, h, lambda t: len(t) == 2 and all(x["state"] == "working" for x in t.values()))
            self.post("/api/threads/control", {"sid": main, "title": "Task B", "action": "stop"})  # stopped by the owner
        finally:
            s.close()
        self.srv.terminate(); self.srv.wait(10)  # Task A stops with the restart
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        h, _ = self.login()
        self.wait_threads(main, h, lambda t: t["Task A"]["state"] == "stopped" and t["Task B"]["state"] == "stopped")
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=main, account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "account", "name": "mv2"})
            s.until(lambda e: e.get("t") == "state" and e.get("account") == "mv2")
            # "starting" comes before the thread takes its main chat's account (CON-224)
            t = self.wait_threads(main, h, lambda t: t["Task A"]["state"] not in ("stopped", "queued", "starting"), timeout=30)
            self.assertEqual(t["Task A"]["account"], "mv2")
            self.assertTrue(self.audit_events("thread_resume_parent_switch", id=[t["Task A"]["id"]]))
            time.sleep(1.5)
            t = self.threads_of(main, h)
            self.assertEqual(t["Task B"]["state"], "stopped")  # the owner's stop is kept
            self.assertFalse(self.audit_events("thread_resume_parent_switch", id=[t["Task B"]["id"]]))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
            self.post("/api/threads/control", {"sid": main, "title": "Task A", "action": "cancel"})
            self.post("/api/settings", {"thread_max": 3})
            self.post("/api/accounts/remove", {"name": "mv2"})

    # Rule: CON-227
    def test_the_main_session_resumes_its_own_interrupted_work(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 5), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "mr1", "text": f"hit limit {int(t0) + 5}"})
            s.until(lambda e: e.get("t") == "state" and e.get("limited"))
            s.until(lambda e: e.get("t") == "done")
            told = lambda: [x for x in fake_log() if str((x.get("message") or {}).get("content", "")).startswith("[Console] Your account's usage limits have reset")]
            time.sleep(1.5)
            self.assertEqual(told(), [])
            USAGE["5h"] = (0, t0 + 5 * 3600)
            for _ in range(200):
                if told():
                    break
                time.sleep(0.1)
            self.assertEqual(len(told()), 1)
            time.sleep(3)
            self.assertEqual(len(told()), 1)  # once, and the answered turn cleared the pause
            self.assertTrue(self.audit_events("main_resumed", sid=[main]))
        finally:
            self.resume_end(s, main)

    # Rule: CON-418 (it replaces CON-416, the planning per turn)
    def test_the_main_session_keeps_the_owners_model_for_every_message(self):
        main = "e4180000-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the work")
        self.post("/api/projects/main", {"sid": main})
        self.post("/api/settings", {"threads": True, "thread_max": 3, "thread_engine": "claude"})
        (TMP / "fake.log").write_text("")
        mine = lambda: [x["argv"] for x in fake_log() if "argv" in x and main in x["argv"]]
        ran = lambda a: (a[a.index("--model") + 1], a[a.index("--effort") + 1])
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="opus", effort="medium")
        try:
            st = s.until(lambda e: e.get("t") == "state")[0]
            self.assertEqual((st["model"], st["effort"]), ("opus", "medium"))
            s.send({"t": "send", "id": "kp1", "text": "plain hi"})  # a simple question
            s.until(lambda e: e.get("t") == "done")
            s.send({"t": "send", "id": "kp2", "text": self.say("Go.", self.hand("Quick", "worker kpa"))})
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=30)  # the console's own message
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual([ran(a) for a in mine()], [("opus", "medium")])  # one process, never restarted
            # a pick holds at once, also when the next message is the console's
            s.send({"t": "send", "id": "kp3", "text": self.say("Go.", self.hand("Slow", "worker kpb wait 3"))})
            s.until(lambda e: e.get("t") == "done")
            s.send({"t": "config", "engine": "claude", "model": "sonnet", "effort": "high"})
            s.until(lambda e: e.get("t") == "state" and e.get("model") == "sonnet")
            s.until(lambda e: e.get("t") == "user" and e.get("from") == "console", timeout=30)
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual([ran(a) for a in mine()], [("opus", "medium"), ("sonnet", "high")])
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)

    # Rule: CON-419
    def test_a_main_session_has_no_default_model_or_effort(self):
        sid = "e4190000-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "an old chat on default")
        (TMP / "fake.log").write_text("")
        s, h, _ = self.chat(sid=sid, account="pc", engine="claude", model="default", effort="default")
        try:
            st = s.until(lambda e: e.get("t") == "state")[0]
            self.assertEqual((st["model"], st["effort"]), ("opus", "medium"))
            argv = argv_of(lambda a: sid in a)
            self.assertEqual((argv[argv.index("--model") + 1], argv[argv.index("--effort") + 1]), ("opus", "medium"))
            s.send({"t": "config", "model": "sonnet", "effort": "high"})
            s.until(lambda e: e.get("t") == "state" and (e.get("model"), e.get("effort")) == ("sonnet", "high"))
            s.send({"t": "config", "model": "default", "effort": "default"})  # an old page
            s.until(lambda e: e.get("t") == "state" and (e.get("model"), e.get("effort")) == ("opus", "medium"))
        finally:
            s.send({"t": "close"}); s.close(); time.sleep(0.3)
        models = json.loads(self.req("GET", "/api/state", h)[2])["models"]
        self.assertEqual(models["strong"]["claude"], "opus")  # what the page's pickers start on
        try:
            _, st = self.post("/api/settings", {"models_off": {"claude": ["opus"], "codex": []}, "claude_models": ["claude-opus-5-5"]})
            self.assertEqual(st["models"]["strong"]["claude"], "claude-opus-5-5")  # by the tiers, never a fixed name
        finally:
            self.post("/api/settings", {"models_off": {"claude": [], "codex": []}, "claude_models": []})

    # Rule: CON-420
    def test_a_main_session_near_its_limit_moves_to_its_engines_other_account(self):
        main = self.resume_setup()
        later = int(time.time()) + 4 * 3600
        moves = lambda: self.audit_events("main_moved", sid=[main])
        mine = lambda: [x for x in fake_log() if "argv" in x and main in x["argv"]]
        self.assertEqual(self.post("/api/settings", {"main_limit_switch": 101})[0], 400)
        self.post("/api/settings", {"quota_fresh": 600, "main_limit_switch": 95, "switch_carry": "resume"})
        self.post("/api/accounts/add", {"name": "mv6", "token": TOKEN2})  # its numbers are always 0 percent
        USAGE["5h"], USAGE["7d"] = (60, later), (10, later)
        self.post("/api/usage/refresh", {})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="opus", effort="medium")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "nm1", "text": "plain not near"})
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(moves(), [])  # with room it never moves, whatever the other account has
            USAGE["5h"] = (97, later)
            self.post("/api/usage/refresh", {})
            s.send({"t": "send", "id": "nm2", "text": "plain near"})
            ev, _ = s.until(lambda e: e.get("t") == "moved")
            self.assertEqual((ev["engine"], ev["account"], ev["model"], ev["why"]), ("claude", "mv6", "opus", "near"))
            said, _ = s.until(lambda e: e.get("t") == "assistant")
            self.assertEqual(said["text"], "ok: near")
            s.until(lambda e: e.get("t") == "done")
            last = mine()[-1]
            self.assertEqual((last["token"], last["argv"][last["argv"].index("--model") + 1]), (TOKEN2, "opus"))
            s.send({"t": "send", "id": "nm3", "text": "plain once"})
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(len(moves()), 1)  # a move, never one per turn
            items = json.loads(self.req("GET", f"/api/history?sid={main}", h)[2])["items"]
            self.assertEqual([(i["account"], i["model"]) for i in items if i["kind"] == "moved"], [("mv6", "opus")])  # it stays after a reload
            # the owner's own way back wins, near or not
            s.send({"t": "account", "name": "rs1"})
            s.until(lambda e: e.get("t") == "state" and e.get("account") == "rs1")
            s.send({"t": "send", "id": "nm4", "text": "plain my pick"})
            s.until(lambda e: e.get("t") == "assistant" and e.get("text") == "ok: my pick")
            self.assertEqual(len(moves()), 1)
            # the limit itself: the cut turn goes on there, once
            s.until(lambda e: e.get("t") == "done")
            USAGE["5h"] = (100, later)
            s.send({"t": "send", "id": "nm5", "text": f"hit limit {later}"})
            ev, _ = s.until(lambda e: e.get("t") == "moved", timeout=30)
            self.assertEqual((ev["account"], ev["model"], ev["why"]), ("mv6", "opus", "limit"))
            go_on = lambda: [x for x in fake_log() if "Continue where you stopped" in str((x.get("message") or {}).get("content", ""))]
            for _ in range(100):
                if go_on():
                    break
                time.sleep(0.1)
            time.sleep(2)
            self.assertEqual(len(go_on()), 1)
        finally:
            self.post("/api/settings", {"main_limit_switch": 0, "switch_carry": "auto"})
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "mv6"})
            self.post("/api/restart", {})  # forget rs1's numbers of the usage minute cache

    # Rule: CON-420
    def test_a_main_session_at_its_limit_goes_to_the_other_engines_strong_model_only(self):
        main = self.resume_setup()
        later = int(time.time()) + 4 * 3600
        moves = lambda: self.audit_events("main_moved", sid=[main])
        self.post("/api/settings", {"quota_fresh": 600, "main_limit_switch": 95})
        self.post("/api/codex-accounts/add", {"name": "mc1", "way": "key", "key": "sk-proj-" + "m" * 30})
        self.quota("mc1", {"result": {"rateLimits": {"primary": {"windowDurationMins": 300, "usedPercent": 10, "resetsAt": later}}}})
        cache = lambda *ms: (CONSOLE / "codex" / "mc1" / "models_cache.json").write_text(
            json.dumps({"client_version": "9.9.9", "models": [{"slug": m, "visibility": "list"} for m in ms]}))
        cache("gpt-6.2-sol", "gpt-5.6-luna")  # only a standard and a cheap one
        USAGE["5h"], USAGE["7d"] = (100, later), (10, later)
        (TMP / "codex.log").write_text("")
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="opus", effort="medium")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "oe1", "text": f"hit limit {later}"})
            s.until(lambda e: e.get("t") == "done")
            for _ in range(100):
                if self.audit_events("main_paused", sid=[main]):
                    break
                time.sleep(0.1)
            time.sleep(5)
            self.assertEqual(moves(), [])  # it waits rather than go to a weaker model
            cache("gpt-6.2-sol", "gpt-6.3-astra", "gpt-5.6-luna")
            s.send({"t": "send", "id": "oe2", "text": "and my new message"})
            ev, _ = s.until(lambda e: e.get("t") == "moved")
            self.assertEqual((ev["engine"], ev["account"], ev["model"], ev["why"]), ("codex", "mc1", "gpt-6.3-astra", "limit"))
            sent, _ = s.until(lambda e: e.get("t") == "unqueued" and e.get("qid") == "oe2", timeout=30)
            self.assertTrue(sent["sent"])
            runs = []
            for _ in range(100):
                runs = [x for x in codex_log() if "prompt" in x]
                if len(runs) >= 2:
                    break
                time.sleep(0.1)
            self.assertIn("Continue where you stopped", runs[0]["prompt"])  # the cut turn first, then the owner's message
            self.assertIn("and my new message", runs[1]["prompt"])
            for x in runs:
                self.assertEqual(x["argv"][x["argv"].index("-m") + 1], "gpt-6.3-astra")
                self.assertIn("model_reasoning_effort=medium", x["argv"])
                self.assertEqual(x["home"], str(CONSOLE / "codex" / "mc1"))
            self.assertEqual(len(moves()), 1)
        finally:
            self.post("/api/settings", {"main_limit_switch": 0})
            self.resume_end(s, main)
            self.post("/api/codex-accounts/remove", {"name": "mc1"})
            self.post("/api/restart", {})

    # Rule: CON-314
    def test_a_limited_main_chat_opened_again_goes_on_after_an_account_switch(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        self.post("/api/accounts/add", {"name": "rs2", "token": TOKEN2})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        go_on = lambda: [x for x in fake_log() if "Continue where you stopped" in str((x.get("message") or {}).get("content", ""))]
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ro1", "text": f"hit limit {int(t0) + 4 * 3600}"})
            s.until(lambda e: e.get("t") == "done")
            for _ in range(100):
                if self.audit_events("main_paused", sid=[main]):
                    break
                time.sleep(0.1)
            self.assertTrue(self.audit_events("main_paused", sid=[main]))
            s.send({"t": "close"}); s.close(); time.sleep(0.5)  # closed, as by the idle close
            s, _, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
            s.until(lambda e: e.get("t") == "state" and e.get("limited"), timeout=5)  # it opens as limited (CON-98)
            self.assertEqual(go_on(), [])
            s.send({"t": "account", "name": "rs2"})
            s.until(lambda e: e.get("t") == "state" and e.get("account") == "rs2")
            for _ in range(100):
                if go_on():
                    break
                time.sleep(0.1)
            self.assertEqual(len(go_on()), 1)  # told to go on, once
            self.assertTrue(self.audit_events("account_switch", sid=[main], new=["rs2"]))
            self.assertTrue(all(e.get("resumed") for e in self.audit_events("account_switch", sid=[main], new=["rs2"])))
        finally:
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs2"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache

    # Rule: CON-227
    def test_many_paused_threads_resume_by_priority_one_at_a_time(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 14), (10, t0 + 86400)
        self.post("/api/settings", {"thread_max": 1})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Low", "worker wl hit the wall", priority="low"),
                                self.hand("High", "worker wh hit the wall", priority="high"), self.hand("Mid", "worker wm hit the wall", priority="normal"))
            ids = self.thread_ids(main, h)
            for _ in range(100):  # each one has read the full window and waits for its reset
                if {e["id"] for e in self.audit_events("resume_waiting", id=ids)} == ids:
                    break
                time.sleep(0.1)
            USAGE["5h"] = (0, t0 + 5 * 3600)
            self.wait_threads(main, h, lambda t: all(x["state"] == "done" for x in t.values()), timeout=60)
            self.assertEqual([re.search(r"worker (\w+)", x).group(1) for x in self.go_ons()], ["wh", "wm", "wl"])
        finally:
            self.resume_end(s, main)

    # Rule: CON-225
    def test_with_the_switch_off_nothing_resumes_and_the_choice_is_kept(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 3), (10, t0 + 86400)
        work = {"name": "work", "folders": [str(WORK)]}
        self.assertTrue(self.post("/api/settings", {"projects": [{**work}]})[1]["projects"][0].get("auto_resume", True))  # on by default
        status, st = self.post("/api/settings", {"projects": [{**work, "auto_resume": False}]})
        self.assertFalse(st["projects"][0]["auto_resume"])
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w3 hit the wall"))
            USAGE["5h"] = (0, t0 + 5 * 3600)
            time.sleep(6)
            self.assertEqual(self.go_ons(), [])
            self.assertEqual(self.threads_of(main, h)["Wall"]["state"], "limited")  # paused, not failed or done
            self.post("/api/settings", {"projects": [{**work}]})  # on again: the pause was kept
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            self.assertEqual(len(self.go_ons()), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-228
    def test_a_paused_thread_survives_a_restart_and_goes_on_once(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 12), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            wall = self.limited_thread(main, h, s, self.hand("Wall", "worker w4 hit the wall", account="rs1"))["Wall"]
            transcript(wall["sid"], WORK, "worker w4")  # what Claude Code keeps on disk: the session opens again after the restart
        finally:
            s.close()
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        try:
            h, _ = self.login()
            time.sleep(1)
            self.assertEqual(self.threads_of(main, h)["Wall"]["state"], "limited")  # a restart does not stop a paused task
            self.assertEqual(self.go_ons(), [])
            USAGE["5h"] = (0, t0 + 5 * 3600)
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            time.sleep(2)
            self.assertEqual(len(self.go_ons()), 1)
        finally:
            self.resume_end(None, main)

    # Rule: CON-226
    def test_an_unreadable_usage_is_not_room_and_is_asked_again(self):
        main = self.resume_setup()
        USAGE["fail"] = True
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w5 hit the wall", account="rs1"))  # named: it waits for rs1, no failover (CON-410)
            ids = self.thread_ids(main, h)
            for _ in range(100):
                if self.audit_events("resume_unknown", id=ids):
                    break
                time.sleep(0.1)
            self.assertTrue(self.audit_events("resume_unknown", id=ids))
            self.assertEqual(self.go_ons(), [])
            USAGE["fail"] = False  # the usage is readable again, with room
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=40)
            self.assertEqual(len(self.go_ons()), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-228
    def test_unknown_usage_for_good_or_a_limit_again_and_again_waits_for_the_owner(self):
        main = self.resume_setup(tries=2)
        USAGE["fail"] = True
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Dark", "worker w6 hit the wall"))
            dark = self.thread_ids(main, h)
            for _ in range(150):
                if self.audit_events("resume_gave_up", id=dark):
                    break
                time.sleep(0.1)
            self.assertTrue(self.audit_events("resume_gave_up", id=dark))  # unknown twice: it waits for the owner
            self.assertEqual((self.go_ons(), self.threads_of(main, h)["Dark"]["state"]), ([], "limited"))
            # a limit that comes back after each continuation: two tries, then it waits
            USAGE["fail"] = False
            s.send({"t": "send", "id": "ag1", "text": self.say("Go.", self.hand("Again", "worker w7 hit the wall again"))})
            self.wait_threads(main, h, lambda t: "Again" in t)
            for _ in range(200):
                if self.audit_events("resume_gave_up", id=self.thread_ids(main, h) - dark):
                    break
                time.sleep(0.1)
            time.sleep(3)
            again = [x for x in self.go_ons() if "worker w7" in x]
            self.assertEqual(len(again), 2)  # tries, not more
            self.assertEqual(self.threads_of(main, h)["Again"]["state"], "limited")
            self.still_paused_without_rs1(main, h, ("Dark", "Again"))  # CON-559: it waits for the owner, also then
        finally:
            self.resume_end(s, main)

    # Rule: CON-228
    def test_a_cancelled_task_is_not_resumed(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 6), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker w8 hit the wall"))
            s.send({"t": "send", "id": "cx1", "text": self.say(self.control("Wall", "cancel"))})
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "cancelled", timeout=30)
            USAGE["5h"] = (0, t0 + 5 * 3600)
            time.sleep(8)
            self.assertEqual(self.go_ons(), [])
            self.assertEqual(self.threads_of(main, h)["Wall"]["state"], "cancelled")
        finally:
            self.resume_end(s, main)

    # -- CON-446: a limit in a turn after the thread's task was done ---------------------------------------------------------
    def limited_after_done(self, main, h, s, n, *more, title="Wall", worker="fu", **setup):
        """`title` ends its task; then the owner has the pull request n shown in its chat, the PR watch wakes it and that turn hits the limit."""
        self.assertEqual(cli("prs", "interval", "1")[0], 0)
        self.addCleanup(cli, "prs", "interval", "60")
        self.pr(n, checks=[("build", None)], title="hit the wall")
        s.send({"t": "send", "id": f"fu{n}", "text": self.say("Go.", self.hand(title, f"worker {worker}{n}", **setup), *more)})
        sid = self.wait_threads(main, h, lambda t: t.get(title, {}).get("state") == "done")[title]["sid"]
        w, _, _ = self.chat(sid=sid, account="rs1", engine="claude", model="default")
        w.until(lambda e: e.get("t") == "state" and not e.get("busy"))
        w.send({"t": "send", "id": f"pl{n}", "text": f"say https://github.com/o/r/pull/{n}"})
        self.wait_threads(main, h, lambda t: [p["state"] for p in t[title]["prs"]] == ["pending"])
        w.close()
        self.pr(n, checks=[("build", "SUCCESS")], title="hit the wall")
        return self.wait_threads(main, h, lambda t: t[title]["state"] == "limited")[title]

    # Rule: CON-446
    # Rule: CON-327
    def test_a_limit_in_a_turn_after_the_task_was_done_pauses_the_thread_and_it_goes_on_once(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 25), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            wall = self.limited_after_done(main, h, s, 41, self.hand("Slow", "worker fs41 wait 8"), self.hand("Next", "worker fn41", after=["Wall", "Slow"]))
            self.assertGreaterEqual(datetime.fromisoformat(wall["limited_until"]).timestamp(), int(t0 + 25))  # the card's time
            self.assertEqual([k["state"] for k in wall["tasks"]], ["done", "limited"])
            told = self.wait_told('The thread "Wall" hit the usage limit')
            self.assertIn("goes on by itself after the reset", told[0])
            self.assertIn('- limited: "Wall"', told[0])
            # a second message meets the same limit: kept too, and told no second time
            self.pr(41, checks=[("build", None)], title="hit the wall")
            self.wait_threads(main, h, lambda t: t["Wall"]["prs"][0]["state"] == "pending")
            self.pr(41, checks=[("build", "FAILURE")], title="hit the wall")
            self.wait_threads(main, h, lambda t: t["Wall"]["prs"][0]["state"] == "failure")
            # the finished prerequisite stays finished: its dependant starts while Wall is paused, once
            t = self.wait_threads(main, h, lambda t: t["Next"]["state"] == "done")
            self.assertEqual((t["Wall"]["state"], self.go_ons()), ("limited", []))
            self.assertLess(time.time(), t0 + 25)
            USAGE["5h"] = (0, t0 + 25 + 5 * 3600)  # it resets
            t = self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=45)
            time.sleep(3)  # more looks: still one continuation
            self.assertEqual(len(self.go_ons()), 1)
            self.assertIn("CI passed", self.go_ons()[0])  # what the limit swallowed
            self.assertIn("CI failed: build", self.go_ons()[0])
            self.assertEqual((t["Wall"]["sid"], [k["state"] for k in t["Wall"]["tasks"]]), (wall["sid"], ["done", "done"]))
            self.assertEqual(len(self.thread_starts()), 3)  # Wall, Slow and Next, each once
            self.assertEqual(len(self.console_told('The thread "Wall" hit the usage limit')), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-446
    # Rule: CON-228
    def test_a_pause_after_a_done_task_survives_a_restart(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 18), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            wall = self.limited_after_done(main, h, s, 42, account="rs1")
            transcript(wall["sid"], WORK, "worker fu42")
        finally:
            s.close()
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        try:
            h, _ = self.login()
            time.sleep(1)
            self.assertEqual((self.threads_of(main, h)["Wall"]["state"], self.go_ons()), ("limited", []))
            USAGE["5h"] = (0, t0 + 18 + 5 * 3600)
            t = self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=45)
            time.sleep(2)
            self.assertEqual((len(self.go_ons()), t["Wall"]["sid"]), (1, wall["sid"]))
            self.assertIn("CI passed", self.go_ons()[0])
        finally:
            self.resume_end(None, main)

    def still_paused_without_rs1(self, main, h, titles):
        """rs1 is deleted: these paused threads stay as they are. Then it is there again."""
        before = len(self.go_ons())
        self.post("/api/accounts/remove", {"name": "rs1"})
        time.sleep(3)  # some looks of the loop
        t = self.threads_of(main, h)
        self.post("/api/accounts/add", {"name": "rs1", "token": TOKEN})
        self.assertEqual(([t[x]["state"] for x in titles], len(self.go_ons()) - before), (["limited"] * len(titles), 0))

    # Rule: CON-559
    def test_a_deleted_account_starts_no_paused_work_where_automatic_resume_is_off(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker del1 hit the wall"))
            self.post("/api/settings", {"projects": [{"name": "work", "folders": [str(WORK)], "auto_resume": False}]})
            self.still_paused_without_rs1(main, h, ["Wall"])
        finally:
            self.resume_end(s, main)

    # Rule: CON-446
    # Rule: CON-324
    def test_with_the_switch_off_a_paused_thread_goes_on_by_continue_and_takes_a_task(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 15), (10, t0 + 86400)
        work = {"name": "work", "folders": [str(WORK)]}
        self.post("/api/settings", {"projects": [{**work, "auto_resume": False}]})
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            wall = self.limited_after_done(main, h, s, 43)
            told = self.wait_told('The thread "Wall" hit the usage limit')
            self.assertIn("Automatic resume is off", told[0])
            self.assertNotIn("by itself after the reset", told[0])
            USAGE["5h"] = (0, t0 + 15 + 5 * 3600)
            time.sleep(max(0, t0 + 18 - time.time()))
            self.assertEqual((self.go_ons(), self.threads_of(main, h)["Wall"]["state"]), ([], "limited"))
            # a new task with its title goes to it, never to "Wall (2)"
            s.send({"t": "send", "id": "fo43", "text": self.say("More.", self.hand("Wall", "worker fu43 more work"), self.control("Wall", "continue"))})
            self.wait_told('"Wall" is queued again')
            t = self.wait_threads(main, h, lambda t: [k["state"] for k in t["Wall"]["tasks"]] == ["done"] * 3, timeout=45)
            self.assertEqual((set(t), t["Wall"]["sid"]), ({"Wall"}, wall["sid"]))
            self.assertEqual(len(self.go_ons()), 1)
            self.assertIn("CI passed", self.go_ons()[0])
        finally:
            self.resume_end(s, main)

    # Rule: CON-446
    def test_the_owners_message_at_the_limit_goes_on_on_the_account_setup_names(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 4 * 3600), (10, t0 + 86400)  # rs1 stays full for hours
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        w = None
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "ow1", "text": self.say("Go.", self.hand("Wall", "worker fo44"))})
            wall = self.wait_threads(main, h, lambda t: t.get("Wall", {}).get("state") == "done")["Wall"]
            w, _, _ = self.chat(sid=wall["sid"], account="rs1", engine="claude", model="default")
            w.until(lambda e: e.get("t") == "state")
            w.send({"t": "send", "id": "ow2", "text": "limit notice: is the wall blue?"})
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "limited")
            self.post("/api/accounts/add", {"name": "rs2", "token": TOKEN2})
            s.send({"t": "send", "id": "ow3", "text": self.say(self.control("Wall", "setup", account="rs2"))})
            t = self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=45)
            self.assertEqual((t["Wall"]["account"], t["Wall"]["sid"], len(self.go_ons())), ("rs2", wall["sid"], 1))
            self.assertIn("is the wall blue?", self.go_ons()[0])
        finally:
            if w is not None:
                w.close()
            self.resume_end(s, main)
            self.post("/api/accounts/remove", {"name": "rs2"})
            self.post("/api/restart", {})  # forget rs1's "full for hours" in the usage minute cache

    # Rule: CON-446
    def test_a_background_task_that_wakes_a_done_thread_at_the_limit_pauses_it(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 12), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_thread(main, h, s, self.hand("Wall", "worker fb45 background wall"))
            self.wait_told('The thread "Wall" hit the usage limit')
            USAGE["5h"] = (0, t0 + 12 + 5 * 3600)
            self.wait_threads(main, h, lambda t: t["Wall"]["state"] == "done", timeout=45)
            time.sleep(2)
            self.assertEqual(len(self.go_ons()), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-446
    def test_a_stopped_cancelled_or_closed_thread_is_never_paused_again(self):
        main = self.resume_setup()
        t0 = time.time()
        USAGE["5h"], USAGE["7d"] = (100, t0 + 24), (10, t0 + 86400)
        s, h, _ = self.chat(sid=main, account="rs1", engine="claude", model="default")
        try:
            s.until(lambda e: e.get("t") == "state")
            self.limited_after_done(main, h, s, 46, self.hand("Halt", "worker fh46 wait 60"), self.hand("Shut", "worker fc46"))
            act = lambda title, action: self.post("/api/threads/control", {"sid": main, "title": title, "action": action})
            act("Wall", "cancel")  # its pause is dropped; its done task stays done
            t = self.wait_threads(main, h, lambda t: t["Halt"]["state"] == "working" and t["Halt"]["sid"] and t["Shut"]["state"] == "done")
            self.assertEqual([k["state"] for k in t["Wall"]["tasks"]], ["done", "cancelled"])
            act("Halt", "stop")
            act("Shut", "close")
            self.wait_threads(main, h, lambda t: t["Halt"]["state"] == "stopped")
            for title in ("Halt", "Shut"):  # the owner writes in it, at the limit: nothing of it goes on by itself
                transcript(t[title]["sid"], WORK, title)
                w, _, _ = self.chat(sid=t[title]["sid"], account="rs1", engine="claude", model="default")
                w.until(lambda e: e.get("t") == "state")
                w.send({"t": "send", "id": "nr" + title, "text": "limit notice " + title})
                w.until(lambda e: e.get("t") == "done")
                w.close()
                self.assertIn("Nothing of it goes on by itself", self.wait_told(f'The thread "{title}" hit the usage limit')[0])
            self.assertLess(time.time(), t0 + 24)
            USAGE["5h"] = (0, t0 + 24 + 5 * 3600)
            time.sleep(max(0, t0 + 28 - time.time()))
            self.assertEqual(self.go_ons(), [])
            t = self.threads_of(main, h)
            self.assertEqual({k: v["state"] for k, v in t.items()}, {"Wall": "cancelled", "Halt": "stopped", "Shut": "done"})
        finally:
            self.resume_end(s, main)

    # -- CON-478..482: a thread is done only on its real end --------------------------------------------------------------
    @staticmethod
    def play(worker, *turns):
        """What the thread `worker` does, turn by turn (see `play` in fake-claude)."""
        (TMP / "plays").mkdir(exist_ok=True)
        (TMP / f"plays/{worker}.json").write_text(json.dumps(turns))

    @staticmethod
    def got(worker):
        try:
            return [json.loads(x) for x in (TMP / f"plays/{worker}.got").read_text().splitlines()]
        except OSError:
            return []

    def wait_got(self, worker, n, timeout=20):
        end = time.time() + timeout
        while time.time() < end:
            if len(self.got(worker)) >= n:
                return self.got(worker)
            time.sleep(0.1)
        raise AssertionError(f"{worker} was told {len(self.got(worker))} times, not {n}: {self.got(worker)}")

    @staticmethod
    def runs(n, *all_runs):
        """The runs of the merge commit of pull request n, newest first: (id, name, conclusion or None)."""
        return str(GH / f"runs_5ha{n}.json"), json.dumps([{"databaseId": i, "workflowName": name, "event": "push", "status": "completed" if c else "in_progress",
                                                           "conclusion": c or "", "url": f"https://github.com/o/r/actions/runs/{i}"} for i, name, c in all_runs])

    def set_runs(self, n, *all_runs):
        path, text = self.runs(n, *all_runs)
        Path(path).write_text(text)

    def ends_setup(self, **settings):
        main = self.resume_setup()
        self.assertEqual(self.post("/api/settings", {"thread_engine": "claude", "resume_tick": 1, **settings})[0], 200)
        self.assertEqual(cli("prs", "interval", "1")[0], 0)
        self.addCleanup(cli, "prs", "interval", "60")
        s, h, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
        s.until(lambda e: e.get("t") == "state")
        return main, s, h

    def turn_over(self, main, h, title, timeout=20):
        """The thread's state once its turn is over. A Codex process ends a moment before its turn is judged: "stopped" is passed
        over, and a thread that really stays stopped ends in the timeout."""
        return self.wait_threads(main, h, lambda t: t.get(title, {}).get("state") not in (None, "queued", "blocked", "starting", "working", "stopped"), timeout)[title]

    def restart_server(self):
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                return
            except OSError:
                time.sleep(0.05)

    # Rule: CON-478
    # Rule: CON-479
    # Rule: CON-481
    # Rule: CON-482
    def test_an_unfinished_thread_never_frees_the_task_after_it(self):
        """The real case of 2026-12-25: a turn that ends with an open pull request, then a release that fails after the merge."""
        main, s, h = self.ends_setup()
        release = lambda i, c: self.runs(81, (i, "release", c), (5, "nightly", "success"))
        running = dict([release(11, None)])
        try:
            self.pr(81, checks=[("build", None)])
            self.play("re81",
                {"create": 81, "say": "The pull request is not merged yet. I wait for its CI."},
                {"write": {str(GH / "o_r_81.json"): self.pr_text(81, state="MERGED"), **running}, "say": "Merged.\n[[console:waiting]] the release"},
                {"write": dict([release(12, None)]), "say": "I started it again.\n[[console:waiting]] the second attempt of the release"},
                {"say": "Released.\n[[console:done]]"})
            s.send({"t": "send", "id": "re1", "text": self.say("Go.", self.hand("Ship", "worker re81"), self.hand("After", "worker rf81", after=["Ship"]))})
            ship = self.turn_over(main, h, "Ship")
            self.assertEqual((ship["state"], self.threads_of(main, h)["After"]["state"]), ("outside", "blocked"))
            self.assertIn("PR #81", ship["waits"])
            told = self.wait_told('The thread "Ship" waits')
            self.assertIn("not done", told[0])
            self.assertIn('- waiting: "Ship"', told[0])
            # its checks pass: it is woken, merges, and waits for the release
            self.pr(81, checks=[("build", "SUCCESS")])
            self.assertIn("CI passed", self.wait_got("re81", 2)[1])
            ship = self.wait_threads(main, h, lambda t: t["Ship"]["state"] == "outside" and t["Ship"]["waits"] == "the release")["Ship"]
            time.sleep(2.5)  # a merge it made itself is no news to it
            self.assertEqual(len(self.got("re81")), 2)
            # the release fails: the thread and the main session hear it, and it is still not done
            self.set_runs(81, (11, "release", "failure"), (5, "nightly", "success"))
            woken = self.wait_got("re81", 3)[2]
            self.assertIn("release", woken)
            self.assertIn("https://github.com/o/r/actions/runs/11", woken)
            self.assertNotIn("nightly", woken)
            self.assertIn("actions/runs/11", self.wait_told('A problem in the thread "Ship"')[0])
            self.wait_threads(main, h, lambda t: t["Ship"]["state"] == "outside" and "second attempt" in t["Ship"]["waits"])
            self.assertEqual((self.threads_of(main, h)["After"]["state"], len(self.thread_starts())), ("blocked", 1))
            # a later attempt passes and the thread says done: only now the next task starts
            self.set_runs(81, (12, "release", "success"), (11, "release", "failure"), (5, "nightly", "success"))
            self.assertIn("passed", self.wait_got("re81", 4)[3])
            t = self.wait_threads(main, h, lambda t: t["Ship"]["state"] == "done" and t["After"]["state"] == "done")
            self.assertEqual([k["state"] for k in t["Ship"]["tasks"]], ["done"])
            self.assertNotIn("[[console", t["Ship"]["summary"])
            time.sleep(2.5)
            self.assertEqual((len(self.got("re81")), len(self.console_told('The thread "Ship" is done'))), (4, 1))
        finally:
            self.resume_end(s, main)

    # Rule: CON-478
    # Rule: CON-482
    def test_a_study_ends_at_once_and_a_late_notice_reopens_nothing(self):
        main, s, h = self.ends_setup()
        try:
            self.pr(82, checks=[("build", None)])
            self.pr(83, checks=[("build", "FAILURE")])
            self.play("st82", {"say": "I read https://github.com/o/r/pull/82 for you: it is fine.\n[[console:done]]"})
            self.play("cl83", {"create": 83, "write": {str(GH / "o_r_83.json"): self.pr_text(83, state="CLOSED")}, "say": "Not needed: I closed it.\n[[console:done]]"})
            s.send({"t": "send", "id": "study1", "text": self.say("Go.", self.hand("Study", "worker st82"), self.hand("Drop", "worker cl83"))})
            t = self.wait_threads(main, h, lambda t: t.get("Study", {}).get("state") == "done" and t.get("Drop", {}).get("state") == "done", timeout=20)
            self.assertEqual(t["Study"]["summary"], "I read https://github.com/o/r/pull/82 for you: it is fine.")
            self.wait_told('The thread "Study" is done')
            time.sleep(1.5)
            self.pr(82, checks=[("build", "FAILURE")])  # an old notice after the end: no turn, no second report
            time.sleep(3)
            self.assertEqual((len(self.got("st82")), len(self.got("cl83"))), (1, 1))
            self.assertEqual(self.threads_of(main, h)["Study"]["state"], "done")
            self.assertEqual(len(self.console_told('The thread "Study"')), 1)
        finally:
            self.resume_end(s, main)

    # Rule: CON-480
    def test_an_unclear_end_is_asked_once_and_then_needs_a_look(self):
        main, s, h = self.ends_setup()
        try:
            self.pr(84, checks=[("build", "SUCCESS")])
            self.play("un84", {"say": "I looked at it."}, {"say": "As I said."}, {"say": "It is all finished.\n[[console:done]]"})
            self.play("gr84", {"create": 84, "say": "All green.\n[[console:done]]"}, {"write": {str(GH / "o_r_84.json"): self.pr_text(84, state="CLOSED")}, "say": "Closed.\n[[console:done]]"})
            s.send({"t": "send", "id": "un1", "text": self.say("Go.", self.hand("Vague", "worker un84"), self.hand("Next", "worker ux84", after=["Vague"]), self.hand("Green", "worker gr84"))})
            t = self.wait_threads(main, h, lambda t: t.get("Vague", {}).get("state") in ("look", "done") and t.get("Green", {}).get("state") == "done")
            self.assertEqual((t["Vague"]["state"], t["Next"]["state"]), ("look", "blocked"))
            self.assertIn("[[console:done]]", self.got("un84")[1])  # the one question, short: never the whole task again
            self.assertLess(len(self.got("un84")[1]), 700)
            self.assertIn("PR #84", self.got("gr84")[1])  # said done with its own pull request open
            self.assertIn("needs a look", self.wait_told('The thread "Vague" needs a look')[0])
            time.sleep(3)
            self.assertEqual((len(self.got("un84")), len(self.console_told('The thread "Vague"'))), (2, 1))  # no loop
            s.send({"t": "send", "id": "un2", "text": self.say("Go on.", self.control("Vague", "continue"))})
            self.wait_threads(main, h, lambda t: t["Vague"]["state"] == "done" and t["Next"]["state"] == "done")
            self.assertEqual(len(self.got("un84")), 3)
        finally:
            self.resume_end(s, main)

    # Rule: CON-479
    # Rule: CON-146
    def test_a_waiting_thread_survives_a_restart(self):
        main, s, h = self.ends_setup()
        try:
            self.pr(85, checks=[("build", None)])
            merged = {str(GH / "o_r_85.json"): self.pr_text(85, state="MERGED"), **dict([self.runs(85, (21, "deploy", "success"))])}
            self.play("rs85", {"create": 85, "say": "Opened.\n[[console:waiting]] the CI of PR 85"}, {"write": merged, "say": "Merged and live.\n[[console:done]]"})
            s.send({"t": "send", "id": "rs1", "text": self.say("Go.", self.hand("Wait", "worker rs85"), self.hand("Next", "worker rn85", after=["Wait"]))})
            wait = self.turn_over(main, h, "Wait")
            self.assertEqual((wait["state"], wait["waits"]), ("outside", "the CI of PR 85"))
            transcript(wait["sid"], WORK, "worker rs85")
            s.close()
            self.restart_server()
            h, _ = self.login()
            time.sleep(1.5)
            t = self.threads_of(main, h)
            self.assertEqual((t["Wait"]["state"], t["Wait"]["waits"], t["Next"]["state"], len(self.got("rs85"))), ("outside", "the CI of PR 85", "blocked", 1))
            self.pr(85, checks=[("build", "SUCCESS")])
            t = self.wait_threads(main, h, lambda t: t["Wait"]["state"] == "done" and t["Next"]["state"] == "done")
            self.assertEqual((t["Wait"]["sid"], len(self.got("rs85"))), (wait["sid"], 2))
        finally:
            self.resume_end(None, main)

    # Rule: CON-478
    # Rule: CON-479
    # Rule: CON-481
    def test_a_codex_thread_waits_and_ends_the_same_way(self):
        main, s, h = self.ends_setup()
        try:
            self.pr(86, checks=[("build", None)])
            merged = {str(GH / "o_r_86.json"): self.pr_text(86, state="MERGED"), **dict([self.runs(86, (31, "deploy", "success"))])}
            self.play("cx86", {"create": 86, "say": "Opened it, now CI runs."}, {"write": merged, "say": "Merged and live.\n[[console:done]]"})
            s.send({"t": "send", "id": "cxw1", "text": self.say("Go.", self.hand("Codex ship", "keep me worker cx86", engine="codex"), self.hand("Next", "worker cn86", after=["Codex ship"]))})
            ship = self.turn_over(main, h, "Codex ship")
            self.assertEqual((ship["engine"], ship["state"]), ("codex", "outside"))
            self.assertIn("PR #86", ship["waits"])
            self.pr(86, checks=[("build", "SUCCESS")])
            self.wait_threads(main, h, lambda t: t["Codex ship"]["state"] == "done" and t["Next"]["state"] == "done")
            self.assertIn("CI passed", self.got("cx86")[1])
        finally:
            self.resume_end(s, main)

    # Rule: CON-478
    def test_a_gh_that_does_not_answer_is_never_done(self):
        main, s, h = self.ends_setup()
        down = GH / "down"
        try:
            down.write_text("")
            self.play("gh87", {"create": 87, "say": "Merged.\n[[console:done]]"}, {"say": "Yes.\n[[console:done]]"})
            s.send({"t": "send", "id": "gh1", "text": self.say("Go.", self.hand("Blind", "worker gh87"))})
            self.assertEqual(self.turn_over(main, h, "Blind")["state"], "outside")
            time.sleep(2.5)
            self.assertEqual((self.threads_of(main, h)["Blind"]["state"], len(self.got("gh87"))), ("outside", 1))
            self.pr(87, state="MERGED")
            self.set_runs(87, (41, "deploy", "success"))
            down.unlink()
            self.wait_threads(main, h, lambda t: t["Blind"]["state"] == "done")
        finally:
            down.unlink(missing_ok=True)
            self.resume_end(s, main)

    # Rule: CON-479
    # Rule: CON-143
    # Rule: CON-408
    def test_a_waiting_thread_holds_no_place_and_keeps_its_paths_for_a_time(self):
        main, s, h = self.ends_setup(thread_max=1, thread_wait_max=8)
        try:
            self.play("wt88", {"say": "Sent.\n[[console:waiting]] the printer"}, {"say": "Still.\n[[console:waiting]] the printer"}, {"say": "Printed.\n[[console:done]]"})
            s.send({"t": "send", "id": "wt1", "text": self.say("Go.", self.hand("Print", "worker wt88", touches=["web/"]), self.hand("Same files", "worker wa88", touches=["web/a.css"]),
                                                               self.hand("Free", "worker wb88", touches=["docs/"]))})
            t = self.wait_threads(main, h, lambda t: t.get("Free", {}).get("state") == "done")
            self.assertEqual((t["Print"]["state"], t["Print"]["waits"], t["Same files"]["state"]), ("outside", "the printer", "queued"))
            self.assertEqual((t["Print"].get("waits_kind"), [x["title"] for x in t["Same files"]["route"].get("by") or []]), ("", ["Print"]))  # CON-565, CON-567
            t = self.wait_threads(main, h, lambda t: t["Same files"]["state"] == "done")  # after thread_wait_max its paths are free
            self.assertEqual(t["Print"]["state"], "outside")
            self.wait_told('The thread "Print" still waits')
            act = lambda action: self.post("/api/threads/control", {"sid": main, "title": "Print", "action": action})
            act("continue")
            self.wait_got("wt88", 2)
            self.wait_threads(main, h, lambda t: t["Print"]["state"] == "outside")
            act("stop")
            self.wait_threads(main, h, lambda t: t["Print"]["state"] == "stopped")
            act("continue")
            self.wait_threads(main, h, lambda t: t["Print"]["state"] == "done")
            self.assertEqual(len(self.console_told('The thread "Print" still waits')), 1)
        finally:
            self.post("/api/settings", {"thread_wait_max": 3600})
            self.resume_end(s, main)

    # Rule: CON-404
    # Rule: CON-405
    # Rule: CON-406
    # Rule: CON-479
    # Rule: CON-567
    def test_waiting_yields_the_mid_account_and_waking_needs_it_back(self):
        main, s, h = self.ends_setup(thread_max=3, quota_fresh=600, resume_tick=60)
        try:
            USAGE["5h"] = (65, time.time() + 3600)
            self.post("/api/usage/refresh", {})
            self.pr(90, checks=[("build", None)])
            self.play("yield90", {"create": 90, "say": "Waiting.\n[[console:waiting]] CI"},
                      {"say": "Closed.\n[[console:done]]"})
            hand = lambda title, task: self.hand(title, task, account="rs1", engine="claude")
            s.send({"t": "send", "id": "yield90", "text": self.say("Go.", hand("Ship", "worker yield90"),
                    hand("Busy", "worker busy90 wait 30"), hand("New", "worker new90"))})
            t = self.wait_threads(main, h, lambda t: t.get("Busy", {}).get("state") == "working" and t["Ship"]["state"] == "outside")
            self.assertEqual((t["Ship"]["account"], t["Busy"]["account"], t["New"]["state"]), ("rs1", "rs1", "queued"))
            self.assertEqual(t["Ship"].get("waits_kind"), "ci")  # CON-567
            sid = t["Ship"]["sid"]
            self.pr(90, checks=[("build", "SUCCESS")])
            t = self.wait_threads(main, h, lambda t: t["Ship"]["route"]["wait"] or t["Ship"]["state"] in ("done", "look"))
            self.assertEqual((t["Ship"]["state"], [k["state"] for k in t["Ship"]["tasks"]], t["New"]["state"], t["Ship"]["route"]["wait"]),
                             ("ready", ["ready"], "queued", "capacity"))  # CON-486
            self.assertIn("rs1: mid (1 running)", t["Ship"]["route"]["wait_why"])
            s.send({"t": "send", "id": "ask90", "text": self.say("Look.", self.control("Busy", "continue"))})
            queue = self.wait_told('"Busy" is working')[0]
            self.assertIn('- running: "Busy"', queue)
            self.assertIn('- ready: "Ship" (normal), woken, waits for a place: no account has room', queue)
            self.assertIn('- queued: "New" (normal)', queue)
            self.assertNotIn("- waiting:", queue)  # nothing waits for work outside
            self.pr(90, state="CLOSED")
            self.wait_threads(main, h, lambda t: any(p["said"] == "closed" for p in t["Ship"]["prs"]))
            self.assertEqual(len(self.got("yield90")), 1)
            self.post("/api/threads/control", {"sid": main, "title": "Busy", "action": "cancel"})
            t = self.wait_threads(main, h, lambda t: t["Ship"]["state"] == t["New"]["state"] == "done")
            self.assertEqual(t["Ship"]["sid"], sid)
            first, notice = self.got("yield90")
            self.assertIn("CI passed", notice)
            self.assertIn("closed without a merge", notice)
            prompts = [str(x.get("message", {}).get("content", "")) for x in fake_log()]
            self.assertLess(next(i for i, x in enumerate(prompts) if "CI passed" in x),
                            next(i for i, x in enumerate(prompts) if x.startswith("[Console thread] You are") and "worker new90" in x))
            for word in ("gh run watch", "gh pr checks --watch", "sleep", "poll", "[[console:waiting]]"):
                self.assertIn(word, first)
        finally:
            self.resume_end(s, main)

    # Rule: CON-146
    # Rule: CON-479
    def test_a_wake_waits_for_the_global_place_across_restart(self):
        main, s, h = self.ends_setup(thread_max=1)
        try:
            self.pr(91, checks=[("build", None)])
            self.play("wake91", {"create": 91, "say": "Waiting.\n[[console:waiting]] CI"},
                      {"write": {str(GH / "o_r_91.json"): self.pr_text(91, state="CLOSED")}, "say": "Closed.\n[[console:done]]"})
            s.send({"t": "send", "id": "wake91", "text": self.say("Go.", self.hand("Ship", "worker wake91"),
                    self.hand("Busy", "worker busy91 wait 30"))})
            t = self.wait_threads(main, h, lambda t: t.get("Busy", {}).get("state") == "working" and t["Ship"]["state"] == "outside")
            sid = t["Ship"]["sid"]
            transcript(sid, WORK, "worker wake91")
            self.pr(91, checks=[("build", "SUCCESS")])
            t = self.wait_threads(main, h, lambda t: t["Ship"]["route"]["wait"] or t["Ship"]["state"] in ("done", "look"))
            self.assertEqual((t["Ship"]["state"], t["Ship"]["route"]["wait"], len(self.got("wake91"))), ("ready", "slots", 1))
            transcript(t["Busy"]["sid"], WORK, "worker busy91")
            s.close()
            self.restart_server()
            h, _ = self.login()
            t = self.wait_threads(main, h, lambda t: t["Ship"]["state"] == "done")
            self.assertEqual((t["Ship"]["sid"], t["Busy"]["state"]), (sid, "stopped"))
            self.assertEqual(len(self.got("wake91")), 2)
            self.assertEqual(self.got("wake91")[1].count("CI passed"), 1)
        finally:
            self.resume_end(None, main)

    # Rule: CON-404
    # Rule: CON-479
    def test_a_wake_keeps_its_notice_when_the_pinned_account_filled(self):
        main, s, h = self.ends_setup(quota_fresh=600)
        try:
            USAGE["5h"] = (65, time.time() + 3600)
            self.post("/api/usage/refresh", {})
            self.pr(92, checks=[("build", None)])
            self.play("full92", {"create": 92, "say": "Waiting.\n[[console:waiting]] CI"},
                      {"write": {str(GH / "o_r_92.json"): self.pr_text(92, state="CLOSED")}, "say": "Closed.\n[[console:done]]"})
            s.send({"t": "send", "id": "full92", "text": self.say("Go.", self.hand("Ship", "worker full92", account="rs1", engine="claude"))})
            self.assertEqual(self.turn_over(main, h, "Ship")["state"], "outside")
            USAGE["5h"] = (100, time.time() + 3600)
            self.post("/api/usage/refresh", {})
            self.pr(92, checks=[("build", "FAILURE")])
            t = self.wait_threads(main, h, lambda t: t["Ship"]["route"]["wait"] or t["Ship"]["state"] in ("done", "look"))
            self.assertEqual((t["Ship"]["state"], t["Ship"]["route"]["wait"], len(self.got("full92"))), ("ready", "capacity", 1))
            self.assertIn("rs1: full", t["Ship"]["route"]["wait_why"])
            USAGE["5h"] = (65, time.time() + 3600)
            self.post("/api/usage/refresh", {})
            self.wait_threads(main, h, lambda t: t["Ship"]["state"] == "done")
            self.assertIn("CI failed", self.got("full92")[1])
        finally:
            self.resume_end(s, main)

    # Rule: CON-485
    def test_a_wait_the_console_cannot_see_is_looked_at_from_time_to_time(self):
        main, s, h = self.ends_setup(thread_wait_check=2, thread_wait_max=9)
        try:
            self.pr(94, checks=[("build", None)])
            self.play("site94", {"say": "Merged.\n[[console:waiting]] the site build"}, {"say": "Not yet.\n[[console:waiting]] the build of the site"},
                      {"say": "It is live.\n[[console:done]]"})
            self.play("never94", *[{"say": f"No {n}.\n[[console:waiting]] the printer, look {n}"} for n in range(20)])
            self.play("ci94", {"create": 94, "say": "Opened.\n[[console:waiting]] CI"})
            s.send({"t": "send", "id": "look94", "text": self.say("Go.", self.hand("Site", "worker site94"), self.hand("Never", "worker never94"), self.hand("Seen", "worker ci94"))})
            t = self.wait_threads(main, h, lambda t: t.get("Site", {}).get("state") == "done")
            self.assertEqual(len(self.got("site94")), 3)
            self.assertIn("the site build", self.got("site94")[1])
            self.assertIn("[[console:waiting]]", self.got("site94")[1])
            self.assertLess(len(self.got("site94")[1]), 600)  # one short look, never the whole task again
            self.assertEqual(len(self.console_told('The thread "Site" waits')), 1)
            self.wait_told('The thread "Never" still waits')  # the looks do not start the wait again
            looks = len(self.got("never94"))
            self.assertTrue(3 <= looks <= 6, looks)
            time.sleep(4)
            t = self.threads_of(main, h)
            self.assertEqual((len(self.got("never94")), t["Never"]["state"]), (looks, "outside"))  # never for ever
            self.assertEqual((len(self.got("ci94")), t["Seen"]["state"]), (1, "outside"))  # its checks are watched: no looks
        finally:
            self.post("/api/settings", {"thread_wait_check": 600, "thread_wait_max": 3600})
            self.resume_end(s, main)

    # Rule: CON-479
    # Rule: CON-408
    def test_a_background_wake_also_waits_for_a_place(self):
        main, s, h = self.ends_setup(thread_max=1)
        try:
            self.play("bg93", {"background": ["build"], "say": "Building.", "then": "Built.\n[[console:done]]"},
                      {"say": "Checked.\n[[console:done]]"})
            s.send({"t": "send", "id": "bg93", "text": self.say("Go.", self.hand("Build", "worker bg93", touches=["web/"]),
                    self.hand("Busy", "worker busy93 wait 30"))})
            t = self.wait_threads(main, h, lambda t: t.get("Busy", {}).get("state") == "working" and t["Build"]["state"] == "outside")
            sid = t["Build"]["sid"]
            t = self.wait_threads(main, h, lambda t: t["Build"]["state"] in ("done", "ready"))
            self.assertEqual((t["Build"]["state"], len(self.got("bg93"))), ("ready", 1))
            # CON-408: a more urgent new task on its files does not start in the middle of its work
            s.send({"t": "send", "id": "same93", "text": self.say("Then.", self.hand("Same files", "worker same93", touches=["web/a.css"], priority="high"))})
            self.wait_threads(main, h, lambda t: "Same files" in t)
            self.post("/api/threads/control", {"sid": main, "title": "Busy", "action": "cancel"})
            t = self.wait_threads(main, h, lambda t: t["Build"]["state"] == t["Same files"]["state"] == "done")
            prompts = [str(x.get("message", {}).get("content", "")) for x in fake_log()]
            self.assertLess(next(i for i, x in enumerate(prompts) if x == self.got("bg93")[1]), next(i for i, x in enumerate(prompts) if "worker same93" in x and x.startswith("[Console thread] You are")))
            self.assertEqual((t["Build"]["sid"], len(self.got("bg93"))), (sid, 2))
            self.assertIn("background", self.got("bg93")[1])
        finally:
            self.resume_end(s, main)

    # Rule: CON-478
    # Rule: CON-479
    def test_a_background_task_keeps_its_thread_waiting(self):
        main, s, h = self.ends_setup()
        try:
            self.play("bg89", {"background": ["build the app"], "say": "It builds.", "then": "Built.\n[[console:done]]"})
            s.send({"t": "send", "id": "bg1", "text": self.say("Go.", self.hand("Build", "worker bg89"))})
            t = self.turn_over(main, h, "Build")
            self.assertEqual(t["state"], "outside")
            self.assertIn("build the app", t["waits"])
            self.assertEqual(t.get("waits_kind"), "background")  # CON-567
            t = self.wait_threads(main, h, lambda t: t["Build"]["state"] == "done")
            self.assertEqual(t["Build"]["summary"], "Built.")
            self.assertEqual(len(self.got("bg89")), 1)
        finally:
            self.resume_end(s, main)

    def wait_job(self, h, pick):
        for _ in range(100):
            job = pick(json.loads(self.req("GET", "/api/plugins", h)[2]))["job"]
            if job and job["state"] != "running":
                return job
            time.sleep(0.1)
        self.fail("the job did not end")

    # Rule: CON-520
    # Rule: CON-521
    def test_a_projects_plugins_say_installed_and_reindex_says_when(self):
        h, csrf = self.login()
        fake = HOME / ".local/bin/fakeindex-tab"
        fake.parent.mkdir(parents=True, exist_ok=True)
        fake.write_text("#!/bin/sh\nexit 0\n")
        fake.chmod(0o755)
        tools = [{"id": "codebase-memory", "url": "https://github.com/o/cbm", "bin": "fakeindex-tab", "reindex": True},
                 {"id": "rtk", "url": "https://github.com/o/rtk", "bin": "notthere-xyz", "get": ["sh", "-c", "exit 0"], "run": ["true"]}]
        self.assertEqual(cli("plugins", "tools", json.dumps(tools))[0], 0)
        work = lambda: next(p for p in json.loads(self.req("GET", "/api/plugins", h)[2])["projects"] if p["name"] == "work")["tools"]
        self.assertEqual([(t.get("installed"), t.get("can_install")) for t in work()], [(True, False), (False, True)])
        self.assertNotIn("at", work()[0]["actions"][0])  # no index run yet: no time is made up
        # only a known project and a known plugin; a path or a command in the request is not read
        for body in ({"project": "nosuch", "tool": "codebase-memory", "action": "reindex"},
                     {"project": "work", "tool": "../etc", "action": "reindex", "folder": "/etc"}):
            self.assertEqual(self.post("/api/projects/tool/action", body, h, csrf)[0], 409)
        start = time.time()
        self.assertEqual(self.post("/api/projects/tool/action", {"project": "work", "tool": "codebase-memory", "action": "reindex"}, h, csrf)[0], 200)
        for _ in range(100):
            action = work()[0]["actions"][0]
            if (action.get("job") or {}).get("state") == "ok":
                break
            time.sleep(0.1)
        self.assertEqual(action["job"]["state"], "ok")
        self.assertIsNotNone(action.get("at"), action)
        self.assertTrue(start - 2 <= action["at"] <= time.time() + 2, action)
        fake.unlink()  # a later test's turn must not find this program and wait with it (CON-115)

    # Rule: CON-102
    def test_plugins_are_suggested_and_installed_by_their_own_installer(self):
        h, csrf = self.login()
        local = HOME / ".local/bin/fakeplug-xyz"
        plugins = [{"id": "fakeplug", "url": "https://github.com/o/fakeplug", "bin": "fakeplug-xyz",
                    "install": [["sh", "-c", f"mkdir -p {local.parent} && printf '#!/bin/sh\\n' > {local} && chmod +x {local} && echo installed"]]},
                   {"id": "badplug", "url": "https://github.com/o/badplug", "bin": "badplug-xyz", "install": [["sh", "-c", "echo nope >&2; exit 3"]]}]
        self.assertEqual(cli("plugins", "set", "[{}]")[0], 1)
        code, out = cli("plugins", "set", json.dumps(plugins))
        self.assertEqual(code, 0, out)
        got = json.loads(self.req("GET", "/api/plugins", h)[2])
        self.assertEqual(got["missing"], 2)
        self.assertEqual([(p["id"], p["installed"]) for p in got["plugins"]], [("fakeplug", False), ("badplug", False)])
        self.assertEqual(self.post("/api/plugins/install", {"id": "fakeplug"}, h, csrf)[0], 200)
        job = self.wait_job(h, lambda g: g["plugins"][0])
        self.assertEqual(job["state"], "ok")
        got = json.loads(self.req("GET", "/api/plugins", h)[2])
        self.assertTrue(got["plugins"][0]["installed"])
        self.assertEqual(got["missing"], 1)
        self.assertEqual(self.post("/api/plugins/install", {"id": "badplug"}, h, csrf)[0], 200)
        job = self.wait_job(h, lambda g: g["plugins"][1])
        self.assertEqual((job["state"], job["why"]), ("failed", "failed"))
        self.assertNotIn("nope", json.dumps(job))  # CON-118: the output is only in the agent's log
        self.assertIn("nope", (TMP / "server.log").read_text())
        self.assertEqual(self.post("/api/plugins/install", {"id": "nosuch"}, h, csrf)[0], 409)

    # Rule: CON-103
    def test_a_project_turns_tools_on_and_off(self):
        h, csrf = self.login()
        tools = [{"id": "openspec", "url": "https://github.com/o/spec", "bin": "fakespec-xyz", "on_dir": ".claude/skills/openspec-propose",
                  "get": ["sh", "-c", "mkdir -p $HOME/.local/bin && printf '#!/bin/sh\\nmkdir -p openspec .claude/skills/openspec-propose .claude/skills/openspec-explore .claude/skills/mine\\n' > $HOME/.local/bin/fakespec-xyz && chmod +x $HOME/.local/bin/fakespec-xyz"],
                  "run": ["fakespec-xyz", "init"], "off_remove": [".claude/skills/openspec-*", ".claude/commands/opsx"]},
                 {"id": "rtk", "url": "https://github.com/o/rtk", "bin": "nortk-xyz", "needs": "rtk", "on_text": ["rtk-instructions", "@RTK.md"],
                  "run": ["nortk-xyz", "init"], "off_cut": [["CLAUDE.md", "<!-- rtk-instructions", "<!-- /rtk-instructions -->"], ["CLAUDE.md", "@RTK.md", "@RTK.md"]],
                  "off_remove": ["RTK.md"]}]
        code, out = cli("plugins", "tools", json.dumps(tools))
        self.assertEqual(code, 0, out)
        tool = lambda i: next(p for p in json.loads(self.req("GET", "/api/plugins", h)[2])["projects"] if p["name"] == "work")["tools"][i]
        md = WORK / "CLAUDE.md"
        try:
            # OpenSpec on, then off: its skills go, openspec/ and the owner's own skill stay
            self.assertFalse(tool(0)["on"])
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "openspec"}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, lambda g: next(p for p in g["projects"] if p["name"] == "work")["tools"][0])["state"], "ok")
            self.assertTrue(tool(0)["on"])
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "openspec", "on": False}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, lambda g: next(p for p in g["projects"] if p["name"] == "work")["tools"][0])["state"], "ok")
            self.assertFalse(tool(0)["on"])
            self.assertTrue((WORK / "openspec").is_dir())
            self.assertFalse((WORK / ".claude/skills/openspec-explore").exists())
            self.assertTrue((WORK / ".claude/skills/mine").is_dir())
            # RTK off: its block and @RTK.md are cut from CLAUDE.md, the rest stays
            md.write_text("# Work\n\nkeep this\n\n@RTK.md\n<!-- rtk-instructions v2 -->\n# Command output\nuse rtk\n<!-- /rtk-instructions -->\n\n## Last\nstays\n")
            (WORK / "RTK.md").write_text("rtk")
            self.assertTrue(tool(1)["on"])
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "rtk"}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, lambda g: next(p for p in g["projects"] if p["name"] == "work")["tools"][1])["state"], "ok")
            self.assertEqual(md.read_text(), "# Work\n\nkeep this\n\n## Last\nstays\n")
            self.assertFalse((WORK / "RTK.md").exists())
            self.assertFalse(tool(1)["on"])
            # RTK on, but rtk is not on this PC and has no way to get it
            code, body = self.post("/api/projects/tool", {"project": "work", "tool": "rtk"}, h, csrf)
            self.assertEqual(code, 409)
            self.assertIn("Plugins", json.dumps(body))
        finally:
            shutil.rmtree(WORK / "openspec", ignore_errors=True)
            shutil.rmtree(WORK / ".claude/skills", ignore_errors=True)
            md.unlink(missing_ok=True)

    # Rule: CON-118
    def test_a_failed_plugin_says_why_and_npm_installs_into_the_users_folder(self):
        h, csrf = self.login()
        root = TMP / "npmroot"
        (root / "lib/node_modules").mkdir(parents=True, exist_ok=True)
        npm = TMP / "npmbin/npm"
        npm.parent.mkdir(exist_ok=True)
        # a system npm: its global folder is not the user's; with a user prefix it installs there
        npm.write_text(f"""#!/bin/sh
if [ "$1" = prefix ]; then echo {root}; exit 0; fi
if [ -n "$npm_config_prefix" ]; then mkdir -p "$npm_config_prefix/bin" && printf '#!/bin/sh\\nmkdir -p .claude/skills/openspec-propose\\n' > "$npm_config_prefix/bin/npmspec-xyz" && chmod +x "$npm_config_prefix/bin/npmspec-xyz"; exit 0; fi
echo "npm ERR! code EACCES" >&2; echo "npm ERR! path {root}/lib/node_modules/x" >&2; exit 243
""")
        npm.chmod(0o755)
        spec = HOME / ".local/bin/npmspec-xyz"
        tools = [{"id": "openspec", "url": "https://github.com/o/spec", "bin": "npmspec-xyz", "on_dir": ".claude/skills/openspec-propose",
                  "get": [str(npm), "install", "-g", "spec"], "run": ["npmspec-xyz", "init"], "off_remove": [".claude/skills/openspec-*"]},
                 {"id": "denied", "url": "https://github.com/o/d", "bin": "nodenied-xyz", "on_dir": ".nodenied",
                  "get": ["sh", "-c", "echo \"Error: EACCES: permission denied, mkdir '/opt/x'\" >&2; exit 1"], "run": ["nodenied-xyz"]},
                 {"id": "update", "url": "https://github.com/o/u", "bin": "npmspec-xyz", "on_dir": ".claude/skills/openspec-propose",
                  "get": ["sh", "-c", "echo 'could not resolve host github.com' >&2; exit 6"], "run": ["npmspec-xyz", "init"]}]
        code, out = cli("plugins", "tools", json.dumps(tools))
        self.assertEqual(code, 0, out)
        pick = lambda i: (lambda g: next(p for p in g["projects"] if p["name"] == "work")["tools"][i])
        root.chmod(0o555)
        (root / "lib/node_modules").chmod(0o555)
        try:
            # npm's global folder is not the user's: the console installs into ~/.local and it turns on
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "openspec", "on": True}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, pick(0))["state"], "ok")
            self.assertTrue(spec.exists())
            self.assertTrue(pick(0)(json.loads(self.req("GET", "/api/plugins", h)[2]))["on"])
            # a failure: why in one word and the folder, never the output
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "denied", "on": True}, h, csrf)[0], 200)
            job = self.wait_job(h, pick(1))
            self.assertEqual(job, {"state": "failed", "why": "denied", "what": "/opt/x"})
            self.assertIn("permission denied, mkdir '/opt/x'", (TMP / "server.log").read_text())
            # already on the PC, its update fails: the one on the PC is used
            shutil.rmtree(WORK / ".claude/skills", ignore_errors=True)
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "update", "on": True}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, pick(2))["state"], "ok")
            self.assertTrue((WORK / ".claude/skills/openspec-propose").is_dir())
        finally:
            (root / "lib/node_modules").chmod(0o755)
            root.chmod(0o755)
            spec.unlink(missing_ok=True)
            shutil.rmtree(WORK / ".claude/skills", ignore_errors=True)

    # Rule: CON-116
    def test_a_claude_plugin_turns_on_and_off_only_in_one_project(self):
        h, csrf = self.login()
        tools = [{"id": "frontend-design", "url": "https://github.com/o/p", "group": "design", "plugin": "frontend-design@official", "market": "o/official"}]
        code, out = cli("plugins", "tools", json.dumps(tools))
        self.assertEqual(code, 0, out)
        local = WORK / ".claude/settings.local.json"
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_text(json.dumps({"permissions": {"allow": ["Bash(ls)"]}}))
        tool = lambda g: next(p for p in g["projects"] if p["name"] == "work")["tools"][0]
        try:
            got = tool(json.loads(self.req("GET", "/api/plugins", h)[2]))
            self.assertEqual((got["on"], got["group"]), (False, "design"))
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "frontend-design"}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, tool)["state"], "ok")
            calls = [x for x in fake_log() if "plugin" in x][-3:]
            self.assertEqual([c["plugin"] for c in calls], [["marketplace", "add", "o/official"],
                                                           ["install", "frontend-design@official", "--scope", "local", "-y"],
                                                           ["update", "frontend-design@official", "--scope", "local", "-y"]])
            self.assertTrue(all(os.path.realpath(c["cwd"]) == os.path.realpath(WORK) for c in calls))
            saved = json.loads(local.read_text())
            self.assertEqual(saved["enabledPlugins"], {"frontend-design@official": True})
            self.assertEqual(saved["permissions"], {"allow": ["Bash(ls)"]})
            self.assertTrue(tool(json.loads(self.req("GET", "/api/plugins", h)[2]))["on"])
            n = len(fake_log())
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "frontend-design"}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, tool)["state"], "ok")
            self.assertFalse([x for x in fake_log()[n:] if "plugin" in x])  # off: nothing downloaded, only this folder's setting
            self.assertEqual(json.loads(local.read_text())["enabledPlugins"], {"frontend-design@official": False})
            self.assertFalse(tool(json.loads(self.req("GET", "/api/plugins", h)[2]))["on"])
            self.assertNotIn("enabledPlugins", USER_SETTINGS.read_text())
        finally:
            local.unlink(missing_ok=True)

    # Rule: CON-185
    def test_custom_plugins_are_checked_and_turned_on_per_project_with_claudes_cli(self):
        h, csrf = self.login()
        bad = [{"name": "", "kind": "remote", "url": "https://mcp.example.com/mcp"},
               {"name": "X", "kind": "remote", "url": "http://mcp.example.com/mcp"},
               {"name": "X", "kind": "remote", "url": "https://u:p@mcp.example.com/mcp"},
               {"name": "X", "kind": "remote", "url": "https://mcp.example.com/mcp", "auth": "bearer", "token_var": "1BAD"},
               {"name": "X", "kind": "local", "command": ""},
               {"name": "X", "kind": "claude", "source": "not a repo", "plugin": "p"},
               {"name": "X", "kind": "shell"}]
        for b in bad:
            self.assertEqual(self.post("/api/plugins/custom", b, h, csrf)[0], 409, b)  # refused with its reason
        custom = lambda g, i: next(x for x in next(p for p in g["projects"] if p["name"] == "work")["custom"] if x["id"] == i)
        self.assertEqual(self.post("/api/plugins/custom", {"name": "Docs Server", "kind": "remote", "url": "https://mcp.example.com/mcp",
                                                           "auth": "bearer", "token_var": "DOCS_TOKEN", "project": "work", "enable": True}, h, csrf)[0], 200)
        self.assertEqual(self.post("/api/plugins/custom", {"name": "docs server", "kind": "local", "command": "npx"}, h, csrf)[0], 409)  # same name
        self.assertEqual(self.wait_job(h, lambda g: custom(g, "docs-server"))["state"], "ok")
        add = [x["mcp"] for x in fake_log() if "mcp" in x][-1]
        self.assertEqual(add, ["add", "--scope", "local", "--transport", "http", "--header", "Authorization: Bearer ${DOCS_TOKEN}", "docs-server", "https://mcp.example.com/mcp"])
        for _ in range(50):  # kept as on once its job ended well
            g = json.loads(self.req("GET", "/api/plugins", h)[2])
            if custom(g, "docs-server")["on"]:
                break
            time.sleep(0.1)
        self.assertTrue(custom(g, "docs-server")["on"])
        self.assertEqual(g["custom"][0]["token_var"], "DOCS_TOKEN")
        # a local server: the program and its arguments as separate words, never a shell
        self.assertEqual(self.post("/api/plugins/custom", {"name": "Local", "kind": "local", "command": "npx", "args": ["-y", "@o/mcp; rm -rf /"], "env": ["WS_ID"]}, h, csrf)[0], 200)
        self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "local", "on": True}, h, csrf)[0], 200)
        self.assertEqual(self.wait_job(h, lambda g: custom(g, "local"))["state"], "ok")
        self.assertEqual([x["mcp"] for x in fake_log() if "mcp" in x][-1], ["add", "--scope", "local", "local", "--", "npx", "-y", "@o/mcp; rm -rf /"])
        # a Claude Code plugin: its marketplace, then the plugin at local scope, on only in this folder
        local = WORK / ".claude/settings.local.json"
        try:
            self.assertEqual(self.post("/api/plugins/custom", {"name": "Mine", "kind": "claude", "source": "me/tools", "plugin": "my-plugin",
                                                               "project": "work", "enable": True}, h, csrf)[0], 200)
            self.assertEqual(self.wait_job(h, lambda g: custom(g, "mine"))["state"], "ok")
            calls = [x["plugin"] for x in fake_log() if "plugin" in x][-2:]
            self.assertEqual(calls, [["marketplace", "add", "me/tools"], ["install", "my-plugin@mkt-tools", "--scope", "local", "-y"]])
            self.assertEqual(json.loads(local.read_text())["enabledPlugins"], {"my-plugin@mkt-tools": True})
            # remove: off where it was on, then gone
            self.assertEqual(self.post("/api/plugins/custom/remove", {"id": "mine"}, h, csrf)[0], 200)
            time.sleep(1)
            self.assertEqual(json.loads(local.read_text())["enabledPlugins"], {"my-plugin@mkt-tools": False})
            self.assertNotIn("mine", [x["id"] for x in json.loads(self.req("GET", "/api/plugins", h)[2])["custom"]])
        finally:
            local.unlink(missing_ok=True)
            for i in ("docs-server", "local"):
                self.post("/api/plugins/custom/remove", {"id": i}, h, csrf)

    # Rule: CON-115
    def test_codebase_memory_indexes_a_project_after_a_turn_that_changed_files(self):
        h, csrf = self.login()
        log = TMP / "index.log"
        fake = HOME / ".local/bin/fakeindex-xyz"
        fake.parent.mkdir(parents=True, exist_ok=True)
        fake.write_text(f"#!/bin/sh\necho \"$*\" >> {log}\n")
        fake.chmod(0o755)
        tools = [{"id": "codebase-memory", "url": "https://github.com/o/cbm", "bin": "fakeindex-xyz", "reindex": True}]
        code, out = cli("plugins", "tools", json.dumps(tools))
        self.assertEqual(code, 0, out)
        self.assertEqual(self.post("/api/settings", {"reindex_delay": 0}, h, csrf)[0], 200)
        self.assertEqual(self.post("/api/settings", {"reindex_delay": -1}, h, csrf)[0], 400)
        tool = lambda: next(p for p in json.loads(self.req("GET", "/api/plugins", h)[2])["projects"] if p["name"] == "work")["tools"][0]
        s, _, _ = self.chat(sid=SID, account="pc")
        try:
            self.assertTrue(tool()["on"])
            self.run_turn(s)  # Bash: files may have changed
            for _ in range(100):
                if log.exists() and log.read_text():
                    break
                time.sleep(0.1)
            line = log.read_text().splitlines()[0]
            self.assertTrue(line.startswith("cli index_repository "), line)
            self.assertEqual(os.path.realpath(json.loads(line.split(" ", 2)[2])["repo_path"]), os.path.realpath(WORK))
            # turned off on this project: a turn indexes nothing
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "codebase-memory"}, h, csrf)[0], 200)
            self.assertFalse(tool()["on"])
            time.sleep(0.5)
            log.write_text("")
            self.run_turn(s, first=False)
            time.sleep(1)
            self.assertEqual(log.read_text(), "")
            self.assertEqual(self.post("/api/projects/tool", {"project": "work", "tool": "codebase-memory", "on": True}, h, csrf)[0], 200)
            self.assertTrue(tool()["on"])
        finally:
            s.close()
            self.post("/api/settings", {"reindex_delay": 30}, h, csrf)
            fake.unlink(missing_ok=True)

    # Rule: CON-268, CON-269
    def test_codebase_memory_reindex_button_and_auto_reindex_after_threads(self):
        h, csrf = self.login()
        log = TMP / "index2.log"
        log.write_text("")
        fake = HOME / ".local/bin/fakeindex-abc"
        fake.parent.mkdir(parents=True, exist_ok=True)
        fake.write_text(f"#!/bin/sh\necho \"$*\" >> {log}\nsleep 1.5\n")
        fake.chmod(0o755)
        tools = [{"id": "codebase-memory", "url": "https://github.com/o/cbm", "bin": "fakeindex-abc", "reindex": True}]
        self.assertEqual(cli("plugins", "tools", json.dumps(tools))[0], 0)
        self.assertEqual(self.post("/api/settings", {"reindex_delay": 0}, h, csrf)[0], 200)
        tool = lambda: next(p for p in json.loads(self.req("GET", "/api/plugins", h)[2])["projects"] if p["name"] == "work")["tools"][0]
        runs = lambda: len(log.read_text().splitlines())

        def settle():
            for _ in range(100):
                if not (tool()["actions"][0].get("job") or {}).get("state") == "running":
                    return
                time.sleep(0.1)

        def edit_turn():  # a turn that runs Bash: files may have changed
            s.send({"t": "send", "text": "hi"})
            ev, _ = s.until(lambda e: e.get("t") == "permission")
            s.send({"t": "perm", "id": ev["id"], "allow": True})
            s.until(lambda e: e.get("t") == "done")

        main = "a5a5a5a5-1222-cccc-dddd-eeeeeeeeeeee"
        transcript(main, WORK, "plan the index work")
        s = m = None
        try:
            t = tool()
            self.assertEqual([a["id"] for a in t["actions"]], ["reindex"])
            self.assertEqual(t["options"], [{"id": "auto_reindex", "on": True}])
            # the button: one run, and a press while it runs is refused
            self.assertEqual(self.post("/api/projects/tool/action", {"project": "work", "tool": "codebase-memory", "action": "reindex"}, h, csrf)[0], 200)
            code, out = self.post("/api/projects/tool/action", {"project": "work", "tool": "codebase-memory", "action": "reindex"}, h, csrf)
            self.assertEqual(code, 409, out)
            self.assertEqual(self.post("/api/projects/tool/action", {"project": "work", "tool": "codebase-memory", "action": "nope"}, h, csrf)[0], 409)
            settle()
            self.assertEqual(runs(), 1)
            self.assertEqual(tool()["actions"][0]["job"]["state"], "ok")
            # the switch off: a turn that changed files indexes nothing
            self.assertEqual(self.post("/api/projects/tool/option", {"project": "work", "tool": "codebase-memory", "option": "auto_reindex", "on": False}, h, csrf)[0], 200)
            self.assertEqual(tool()["options"], [{"id": "auto_reindex", "on": False}])
            s, _, _ = self.chat(sid=SID, account="pc")
            s.until(lambda e: e.get("t") == "state")
            edit_turn()
            time.sleep(1)
            self.assertEqual(runs(), 1)
            self.assertEqual(self.post("/api/projects/tool/option", {"project": "work", "tool": "codebase-memory", "option": "auto_reindex", "on": True}, h, csrf)[0], 200)
            # on again: while a thread of the project works, the run waits for it
            self.post("/api/projects/main", {"sid": main})
            self.post("/api/settings", {"threads": True, "thread_engine": "claude"})
            m, _, _ = self.chat(sid=main, account="pc", engine="claude", model="default")
            m.until(lambda e: e.get("t") == "state")
            m.send({"t": "send", "id": "ix1", "text": "thread Index wait|slow work please"})
            m.until(lambda e: e.get("t") == "thread" and e.get("state") == "working", timeout=20)
            edit_turn()
            time.sleep(1)
            self.assertEqual(runs(), 1)  # the thread still works
            m.until(lambda e: e.get("t") == "thread" and e.get("state") == "done", timeout=20)
            for _ in range(80):
                if runs() >= 2:
                    break
                time.sleep(0.1)
            settle()
            time.sleep(2.5)
            self.assertEqual(runs(), 2)  # once, after the thread
        finally:
            for c in (s, m):
                if c:
                    c.send({"t": "close"}); c.close()
            self.post("/api/settings", {"reindex_delay": 30, "thread_engine": "claude"}, h, csrf)
            self.post("/api/projects/tool/option", {"project": "work", "tool": "codebase-memory", "option": "auto_reindex", "on": True}, h, csrf)
            fake.unlink(missing_ok=True)
            time.sleep(0.3)

    # Rule: CON-86
    def test_pasted_token_with_invisible_marks_is_cleaned(self):
        h = len(TOKEN) // 2
        pasted = "\u200d" + TOKEN[:2] + "\u2011" + TOKEN[3:h] + "\u200b\n " + TOKEN[h:] + "\ufeff"  # ZWJ, odd dash, wrap, BOM
        code, st = self.post("/api/accounts/add", {"name": "phone", "token": pasted})
        self.assertEqual(code, 200)
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(sid=SID, account="phone")
        self.run_turn(s)
        first = [x for x in fake_log() if "argv" in x][-1]
        self.assertEqual((first["token"], first["env_token"]), (TOKEN, TOKEN))
        s.send({"t": "close"})
        s.close()
        self.post("/api/accounts/remove", {"name": "phone"})

    # Rule: CON-45
    def test_add_and_edit_an_account_name_and_note(self):
        _, st = self.post("/api/accounts/add", {"name": "ed", "label": "  Work   Max ", "note": "main sub", "token": TOKEN})
        a = {x["name"]: x for x in st["accounts"]}["ed"]
        self.assertEqual((a["label"], a["note"]), ("Work Max", "main sub"))
        _, st = self.post("/api/accounts/edit", {"name": "ed", "label": "Home", "note": "second"})
        a = {x["name"]: x for x in st["accounts"]}["ed"]
        self.assertEqual((a["label"], a["note"]), ("Home", "second"))
        self.assertNotIn(TOKEN, json.dumps(st))
        self.assertEqual(self.post("/api/accounts/edit", {"name": "pc", "label": "x"})[0], 400)
        self.assertEqual(self.post("/api/accounts/edit", {"name": "ghost", "label": "x"})[0], 400)
        self.assertEqual(cli("accounts", "edit", "ed", "--label", "Cli", "--note", "n2")[0], 0)
        _, st = self.post("/api/accounts/edit", {"name": "ed"})  # no fields: nothing changes
        a = {x["name"]: x for x in st["accounts"]}["ed"]
        self.assertEqual((a["label"], a["note"]), ("Cli", "n2"))
        self.assertIn('"account_edited"', cli("audit", "200")[1])
        self.post("/api/accounts/remove", {"name": "ed"})

    def check_plan_end(self, api, key):
        """CON-447: the plan end of one account through its edit request; the account "pl" exists."""
        plan = lambda st: next((x.get("plan_end"), x.get("plan_repeat"), x["label"]) for x in st[key] if x["name"] == "pl")
        edit = lambda **body: self.post(f"/api/{api}/edit", {"name": "pl", **body})
        self.assertEqual(plan(self.state()), ("", "", "Pl"))
        code, st = edit(plan_end="2027-01-31", plan_repeat="month")
        self.assertEqual((code, plan(st)), (200, ("2027-01-31", "month", "Pl")))
        for bad in ({"plan_end": "2027-02-30"}, {"plan_end": "31/01/2027"}, {"plan_end": "1405-10-15"}, {"plan_end": "soon"}, {"plan_repeat": "week"}):
            self.assertEqual(edit(label="Wrong", **bad)[0], 400, bad)
        self.assertEqual(plan(self.state()), ("2027-01-31", "month", "Pl"))  # a refused edit changes nothing
        self.assertEqual(plan(edit(label="New")[1]), ("2027-01-31", "month", "New"))  # not sent: stays
        self.assertEqual(plan(edit(plan_end="2028-02-29", plan_repeat="year")[1]), ("2028-02-29", "year", "New"))
        self.assertEqual(plan(edit(plan_repeat="")[1]), ("2028-02-29", "", "New"))
        edit(plan_repeat="month")
        self.assertEqual(plan(edit(plan_end="")[1]), ("", "", "New"))  # no date: no repeat
        self.assertEqual(self.post(f"/api/{api}/edit", {"name": "pc", "plan_end": "2027-01-31"})[0], 400)

    def state(self):
        return json.loads(self.req("GET", "/api/state", self.login()[0])[2])

    # Rule: CON-447
    def test_a_claude_account_keeps_its_plan_end_through_a_new_sign_in(self):
        self.post("/api/accounts/add", {"name": "pl", "label": "Pl", "token": TOKEN})
        try:
            self.check_plan_end("accounts", "accounts")
            self.post("/api/accounts/edit", {"name": "pl", "plan_end": "2027-01-31", "plan_repeat": "year"})
            _, st = self.post("/api/accounts/add", {"name": "pl", "label": "Again", "token": TOKEN + "x"})
            a = {x["name"]: x for x in st["accounts"]}["pl"]
            self.assertEqual((a["plan_end"], a["plan_repeat"], a["label"]), ("2027-01-31", "year", "Again"))
        finally:
            self.post("/api/accounts/remove", {"name": "pl"})

    # Rule: CON-447
    def test_a_codex_account_keeps_its_plan_end(self):
        self.post("/api/codex-accounts/add", {"name": "pl", "label": "Pl", "way": "key", "key": "sk-proj-" + "p" * 30})
        try:
            self.check_plan_end("codex-accounts", "codex_accounts")
        finally:
            self.post("/api/codex-accounts/remove", {"name": "pl"})

    # Rule: CON-449
    def test_the_plan_warning_days_are_checked_and_kept(self):
        self.assertEqual(self.state().get("plan_warn_days"), 7)
        for bad in (-1, 61, 1.5, "7"):
            self.assertEqual(self.post("/api/settings", {"plan_warn_days": bad})[0], 400, bad)
        for good in (0, 60, 7):
            self.assertEqual(self.post("/api/settings", {"plan_warn_days": good})[1]["plan_warn_days"], good)
        self.assertEqual(self.state()["plan_warn_days"], 7)

    # Rule: CON-450
    def test_only_an_account_with_a_plan_says_so(self):
        has = lambda st, key: {x["name"]: x.get("has_plan") for x in st[key]}
        try:
            self.post("/api/accounts/add", {"name": "ppsub", "token": TOKEN})
            self.post("/api/accounts/add", {"name": "ppkey", "token": "sk-ant-api03-" + "k" * 40})
            self.post("/api/codex-accounts/add", {"name": "ppkey", "way": "key", "key": "sk-proj-" + "p" * 30})
            self.assertEqual(self.sign_in("ppgpt", "ok")["state"], "done")
            st = self.state()
            self.assertEqual([has(st, "accounts").get(n) for n in ("ppsub", "ppkey")], [True, False])
            self.assertEqual([has(st, "codex_accounts").get(n) for n in ("ppgpt", "ppkey")], [True, False])
            auth = CONSOLE / "codex/ppgpt/auth.json"  # as the real Codex writes it: the mode wins over a key left behind
            for body, want in (({"auth_mode": "chatgpt", "OPENAI_API_KEY": "sk-old", "tokens": {}}, True), ({"auth_mode": "apikey", "OPENAI_API_KEY": "sk-new"}, False)):
                auth.write_text(json.dumps(body))
                st = self.state()
                self.assertEqual(has(st, "codex_accounts")["ppgpt"], want, body)
                self.assertNotIn(body["OPENAI_API_KEY"], json.dumps(st))
        finally:
            for n in ("ppsub", "ppkey"):
                self.post("/api/accounts/remove", {"name": n})
            for n in ("ppgpt", "ppkey"):
                self.post("/api/codex-accounts/remove", {"name": n})

    # Rule: CON-451
    def test_the_plan_page_addresses_are_settings_of_the_pc(self):
        first = {"claude": "https://claude.ai/settings/billing", "codex": "https://chatgpt.com/#settings/Billing"}
        self.assertEqual(self.state().get("plan_pages"), first)
        try:
            self.assertEqual(cli("plan-page", "codex", "https://chatgpt.com/admin/billing")[0], 0)
            self.assertEqual(self.state()["plan_pages"], {**first, "codex": "https://chatgpt.com/admin/billing"})
            for bad in ("http://claude.ai/settings/billing", "javascript:alert(1)", "https://me:secret@claude.ai/", "https://", "claude.ai"):
                self.assertEqual(cli("plan-page", "claude", bad)[0], 1, bad)
            self.post("/api/settings", {"plan_page_claude": "https://example.org/"})  # never from the page
            self.assertEqual(self.state()["plan_pages"]["claude"], first["claude"])
            self.assertEqual(cli("plan-page", "claude", "none")[0], 0)
            self.assertEqual(self.state()["plan_pages"]["claude"], "")
        finally:
            for engine, url in first.items():
                cli("plan-page", engine, url)

    # Rule: CON-32
    def test_one_session_one_account(self):
        a, b = "a0000000-bbbb-cccc-dddd-eeeeeeeeeeee", "b0000000-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(a, WORK, "first")
        transcript(b, WORK, "second")
        self.post("/api/accounts/add", {"name": "work", "token": TOKEN})
        (TMP / "fake.log").write_text("")
        sa, h, _ = self.chat(sid=a, account="pc")
        sa.until(lambda e: e.get("t") == "state")
        sb, _, _ = self.chat(sid=b, account="pc")
        sb.until(lambda e: e.get("t") == "state")
        chats = lambda: {c["sid"]: c["account"] for c in json.loads(self.req("GET", "/api/state", h)[2])["chats"]}
        sa.send({"t": "account", "name": "work"})
        sa.until(lambda e: e.get("t") == "state" and e.get("account") == "work")
        end = time.time() + 10
        while not [x for x in fake_log() if "argv" in x and x["token"] == TOKEN] and time.time() < end:
            time.sleep(0.05)
        started = [x for x in fake_log() if "argv" in x and x["token"] == TOKEN][-1]
        self.assertEqual(started["argv"][started["argv"].index("--resume") + 1], a)  # only a moved, the same session
        self.assertEqual((chats()[a], chats()[b]), ("work", "pc"))
        # CON-32: the pick in the chat changes only that chat, never the app's default
        self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["default_account"], "pc")
        self.assertEqual(chats()[b], "pc")
        # the app's default is for new sessions only: no open chat moves (CON-32)
        self.post("/api/settings", {"default_account": "work"})
        self.assertEqual((chats()[a], chats()[b]), ("work", "pc"))
        self.post("/api/settings", {"default_account": "pc"})
        self.assertEqual((chats()[a], chats()[b]), ("work", "pc"))
        # closed and reopened, a session runs on the account it last ran on
        for s in (sa, sb):
            s.send({"t": "close"})
            s.close()
        time.sleep(0.3)
        self.assertEqual({x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}[a]["account"], "work")
        sa, _, _ = self.chat(sid=a, account="pc")
        self.assertEqual(sa.until(lambda e: e.get("t") == "state")[0]["account"], "work")
        sa.send({"t": "close"})
        sa.close()

    # Rule: CON-97
    def test_a_session_reopens_on_its_own_engine(self):
        a, b = "a7000000-bbbb-cccc-dddd-eeeeeeeeeeee", "b7000000-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(a, WORK, "went to codex")
        transcript(b, WORK, "stays on claude")
        sa, h, _ = self.chat(sid=a, engine="claude", model="default", effort="default", mode="default")
        sa.until(lambda e: e.get("t") == "state")
        sa.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
        sa.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        sa.send({"t": "close"})
        sa.close()
        time.sleep(0.3)
        listed = {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        self.assertEqual((listed[a]["engine"], listed[b]["engine"]), ("codex", "claude"))
        # the page still shows the last chat's Codex: another session opens on its own engine, Claude, on its strong model (CON-419)
        sb, _, _ = self.chat(sid=b, engine="codex", model="gpt-x", effort="high", mode="default")
        st = sb.until(lambda e: e.get("t") == "state")[0]
        self.assertEqual((st["engine"], st["model"], st["effort"]), ("claude", "opus", "medium"))
        sb.send({"t": "close"})
        sb.close()
        # the one that went to Codex reopens on Codex, whatever the page shows; back to Claude, it reopens on Claude
        sa, _, _ = self.chat(sid=a, engine="claude", model="default", effort="default", mode="default")
        self.assertEqual(sa.until(lambda e: e.get("t") == "state")[0]["engine"], "codex")
        sa.send({"t": "config", "engine": "claude", "model": "default", "effort": "default", "mode": "default"})
        sa.until(lambda e: e.get("t") == "state" and e.get("engine") == "claude")
        sa.send({"t": "close"})
        sa.close()
        time.sleep(0.3)
        sa, _, _ = self.chat(sid=a, engine="codex", model="default", effort="default", mode="default")
        self.assertEqual(sa.until(lambda e: e.get("t") == "state")[0]["engine"], "claude")
        sa.send({"t": "close"})
        sa.close()

    # -- Codex accounts (CON-62..65) ---------------------------------------------------------------------------------
    def codex_accounts(self, st=None):
        if st is None:
            st = json.loads(self.req("GET", "/api/state", self.login()[0])[2])
        return {a["name"]: a for a in st["codex_accounts"]}

    def codex_run(self, **q):
        """One Codex message in a new chat; returns (the fake's log line, the chat's last state)."""
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", **q)
        st = s.until(lambda e: e.get("t") == "state")[0]
        s.send({"t": "send", "text": "hi codex"})
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"})
        s.close()
        return [x for x in codex_log() if "prompt" in x][-1], st

    def sign_in(self, name, result):
        """CON-63: a ChatGPT sign-in from the page, ended by the fake with result ("ok" or not); returns the last state."""
        status, r = self.post("/api/codex-accounts/add", {"name": name, "label": name.upper(), "note": "n", "way": "chatgpt"})
        self.assertEqual(status, 200, r)
        self.assertEqual((r["state"], r["url"], r["code"]), ("waiting", "https://auth.example.test/codex/device", "ABCD-12345"))
        h = self.login()[0]
        get = lambda: json.loads(self.req("GET", f"/api/codex-accounts/login?name={name}", h)[2])
        self.assertEqual(get()["state"], "waiting")
        self.assertNotIn(name, self.codex_accounts())  # saved only after the sign-in worked
        (CONSOLE / "codex" / name / ".go").write_text(result)
        end = time.time() + 10
        while get()["state"] == "waiting" and time.time() < end:
            time.sleep(0.05)
        return get()

    # Rule: CON-63
    def test_codex_add_with_chatgpt_or_an_api_key(self):
        PC_CODEX.joinpath("sessions").mkdir(parents=True, exist_ok=True)
        self.assertEqual(self.sign_in("cgpt", "ok")["state"], "done")
        a = self.codex_accounts()["cgpt"]
        self.assertEqual((a["label"], a["note"], a["ready"]), ("CGPT", "n", True))
        st = self.sign_in("late", "expired")
        self.assertEqual(st["state"], "failed")
        self.assertIn("expired", st["error"])
        self.assertNotIn("late", self.codex_accounts())
        self.assertFalse((CONSOLE / "codex" / "late").exists())  # a failed sign-in leaves nothing
        key = "sk-proj-" + "k" * 30
        status, st = self.post("/api/codex-accounts/add", {"name": "team", "way": "key", "key": key})
        self.assertEqual(status, 200, st)
        self.assertTrue(self.codex_accounts(st)["team"]["ready"])
        self.assertEqual(json.loads((CONSOLE / "codex/team/auth.json").read_text())["OPENAI_API_KEY"], key)  # on stdin only
        self.assertFalse(any(key in " ".join(x.get("login", [])) for x in codex_log()))
        self.assertNotIn(key, json.dumps(st))
        status, err = self.post("/api/codex-accounts/add", {"name": "badk", "way": "key", "key": "bad-key-000000"})
        self.assertEqual(status, 400)
        self.assertIn("refused", err["error"])
        self.assertNotIn("badk", self.codex_accounts())
        self.assertEqual(self.post("/api/codex-accounts/add", {"name": "team", "way": "key", "key": key})[0], 400)  # taken
        self.assertEqual(self.post("/api/codex-accounts/add", {"name": "pc", "way": "key", "key": key})[0], 400)
        code, out = cli("codex-accounts", "add", "clik", "--api-key", "--label", "From CLI", stdin=key)
        self.assertEqual(code, 0, out)
        self.assertEqual(self.codex_accounts()["clik"]["label"], "From CLI")
        audit = cli("audit", "300")[1]
        self.assertIn('"codex_account_added"', audit)
        self.assertIn('"codex_login_failed"', audit)
        self.assertNotIn(key, audit)
        for n in ("cgpt", "team", "clik"):
            self.post("/api/codex-accounts/remove", {"name": n})

    # Rule: CON-62
    def test_codex_runs_in_its_account_folder(self):
        (PC_CODEX / "sessions").mkdir(parents=True, exist_ok=True)
        (PC_CODEX / "sessions" / "old.jsonl").write_text("{}")
        (PC_CODEX / "auth.json").write_text('{"pc": 1}')
        self.post("/api/codex-accounts/add", {"name": "cw", "way": "key", "key": "sk-proj-" + "w" * 30})
        self.post("/api/settings", {"default_codex_account": "pc"})
        run, st = self.codex_run(codex_account="pc")
        self.assertEqual((st["codex_account"], run["home"]), ("pc", ""))  # this PC: Codex's own folder
        run, st = self.codex_run(codex_account="cw")
        home = CONSOLE / "codex" / "cw"
        self.assertEqual((st["codex_account"], run["home"]), ("cw", str(home)))
        self.assertIn('cli_auth_credentials_store="file"', run["argv"])
        self.assertEqual(Path(os.readlink(home / "sessions")), PC_CODEX / "sessions")  # shared: a thread goes on anywhere
        self.assertFalse((home / "auth.json").is_symlink())
        self.assertNotEqual((home / "auth.json").read_text(), '{"pc": 1}')
        self.assertEqual(stat.S_IMODE(home.stat().st_mode), 0o700)
        self.post("/api/codex-accounts/remove", {"name": "cw"})
        self.post("/api/settings", {"main_engine": "claude"})  # CON-321: the Codex pick made Codex the one default

    def codex_events(self, text, **q):
        """CON-278..280: one Codex message on this PC's account; returns (the fake's log line or None, the events to done)."""
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc", **q)
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": text})
        t0 = time.time()
        _, seen = s.until(lambda e: e.get("t") == "done")
        took = time.time() - t0
        s.send({"t": "send", "text": "again"})  # the turn is over: no "still answering"
        _, more = s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"})
        s.close()
        runs = [x for x in codex_log() if "prompt" in x]
        return (runs[0] if runs else None), seen, more, took

    # Rule: CON-278
    def test_codex_local_gateway_off_goes_straight_to_openai(self):
        PC_CODEX.mkdir(parents=True, exist_ok=True)
        srv = socket.socket()
        srv.bind(("127.0.0.1", 0))
        port = srv.getsockname()[1]
        cfg = PC_CODEX / "config.toml"
        cfg.write_text(f'model_provider = "gw"  # a cost proxy\n\n[model_providers.gw]\nname = "GW"\nbase_url = "http://127.0.0.1:{port}/chatgpt"\n')
        try:
            run, seen, _, _ = self.codex_events("hi codex")  # nothing listens on the port
            self.assertIn('model_provider="openai"', run["argv"])
            info = [e for e in seen if e.get("t") == "notice"]
            self.assertEqual(len(info), 1, seen)
            self.assertEqual(info[0]["kind"], "info")
            self.assertIn(f"gw (127.0.0.1:{port})", info[0]["text"])
            srv.listen(4)  # the gateway runs: Codex uses it as set
            run, seen, _, _ = self.codex_events("hi codex")
            self.assertNotIn('model_provider="openai"', run["argv"])
            self.assertFalse([e for e in seen if e.get("t") == "notice"])
            cfg.write_text('model_provider = "far"\n[model_providers.far]\nbase_url = "https://gw.example.test/v1"\n')
            run, _, _, _ = self.codex_events("hi codex")  # not on this PC: never probed, never changed
            self.assertNotIn('model_provider="openai"', run["argv"])
            self.assertIn('"codex_gateway_off"', cli("audit", "300")[1])
        finally:
            srv.close()
            cfg.unlink()

    # Rule: CON-279
    def test_codex_account_keeps_its_own_models_list(self):
        (PC_CODEX / "sessions").mkdir(parents=True, exist_ok=True)
        (PC_CODEX / "models_cache.json").write_text('{"client_version": "9.9.9", "models": []}')
        self.post("/api/codex-accounts/add", {"name": "mc", "way": "key", "key": "sk-proj-" + "m" * 30})
        home = CONSOLE / "codex" / "mc"
        (home / "models_cache.json").unlink(missing_ok=True)
        (home / "models_cache.json").symlink_to(PC_CODEX / "models_cache.json")  # what an older console linked
        self.codex_run(codex_account="mc")
        self.assertFalse((home / "models_cache.json").is_symlink())
        self.assertTrue((home / "sessions").is_symlink())
        self.assertEqual((PC_CODEX / "models_cache.json").read_text(), '{"client_version": "9.9.9", "models": []}')
        self.post("/api/codex-accounts/remove", {"name": "mc"})
        (PC_CODEX / "models_cache.json").unlink()

    # Rule: CON-280
    def test_codex_failure_is_one_short_line_and_frees_the_chat(self):
        _, seen, more, took = self.codex_events("gateway down")
        errors = [e["text"] for e in seen if e.get("t") == "error"]
        self.assertEqual(errors, ["Codex: cannot reach http://127.0.0.1:8787 (is it running?)"], seen)
        done = seen[-1]
        self.assertTrue(done["error"] and done["shown"], done)
        self.assertNotIn("models_cache", json.dumps(seen))  # Codex's own log lines stay out of the chat
        self.assertLess(took, 6)  # the console ends the turn; it never waits for Codex to linger
        self.assertFalse([e for e in more if "still answering" in str(e.get("text"))], more)
        self.assertFalse(more[-1].get("error"), more)

    # Rule: CON-290
    def test_model_list_has_the_gpt_models_of_every_codex_account(self):
        PC_CODEX.mkdir(parents=True, exist_ok=True)
        cache = lambda *ms: json.dumps({"client_version": "9.9.9", "models": [{"slug": s, "visibility": v} for s, v in ms]})
        catalog = json.loads(cache(("gpt-6.2-sol", "list"), ("gpt-reserve", "hide"), ("bad slug;rm", "list")))
        catalog["models"][0].update(default_reasoning_level="high", supported_reasoning_levels=[{"effort": "high"}, {"effort": "low"}])
        (PC_CODEX / "models_cache.json").write_text(json.dumps(catalog))
        self.post("/api/codex-accounts/add", {"name": "gm", "way": "key", "key": "sk-proj-" + "g" * 30})
        (CONSOLE / "codex" / "gm" / "models_cache.json").write_text(cache(("gpt-6.2-sol", "list"), ("gpt-6-luna", "list")))
        try:
            h = self.login()[0]
            models = json.loads(self.req("GET", "/api/state", h)[2])["models"]
            self.assertEqual(models["codex_efforts"]["gpt-6.2-sol"], {"default": "high", "levels": ["low", "high"]})  # CON-352
            codex = models["codex"]
            self.assertEqual(codex[:3], ["default", "gpt-6.2-sol", "gpt-6-luna"])  # then the custom ones
            self.assertNotIn("gpt-reserve", codex)
        finally:
            self.post("/api/codex-accounts/remove", {"name": "gm"})
            (PC_CODEX / "models_cache.json").unlink()

    # Rule: CON-291
    def test_the_picked_model_decides_the_engine(self):
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(cwd=str(WORK), project="work", engine="claude", model="gpt-6.2-sol", effort="default", mode="default", codex_account="pc")
        st = s.until(lambda e: e.get("t") == "state")[0]
        self.assertEqual((st["engine"], st["codex_account"]), ("codex", "pc"))  # a GPT model runs on Codex, on a Codex account
        s.send({"t": "send", "text": "hi codex"})
        s.until(lambda e: e.get("t") == "done")
        run = [x for x in codex_log() if "prompt" in x][-1]
        self.assertIn("gpt-6.2-sol", run["argv"])
        s.send({"t": "config", "engine": "codex", "model": "claude-opus-5-5"})  # a Claude model brings it back to Claude
        st = s.until(lambda e: e.get("t") == "state" and e.get("engine") == "claude")[0]
        self.assertEqual(st["model"], "claude-opus-5-5")
        s.send({"t": "close"})
        s.close()

    # Rule: CON-297
    def test_a_model_that_is_off_is_never_run(self):
        self.assertEqual(self.post("/api/settings", {"models_off": {"claude": [], "codex": ["gpt-5.6-luna"]}})[0], 200)
        try:
            s, _, _ = self.chat(cwd=str(WORK), project="work", engine="claude", model="claude-opus-5-5", effort="default", mode="default")
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "claude", "model": "gpt-5.6-luna"})  # a page that read the models before
            err = s.until(lambda e: e.get("t") == "error")[0]
            self.assertEqual(err["text"], "gpt-5.6-luna is off in Settings › Models")
            st = s.until(lambda e: e.get("t") == "state")[0]
            self.assertEqual((st["engine"], st["model"]), ("claude", "claude-opus-5-5"))  # the chat keeps its own model
            s.send({"t": "close"})
            s.close()
            s, _, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="gpt-5.6-luna", effort="default", mode="default", codex_account="pc")
            self.assertEqual(s.until(lambda e: e.get("t") == "state")[0]["model"], "gpt-5.6-astra")  # never the off one: the strong one (CON-419)
            s.send({"t": "close"})
            s.close()
        finally:
            self.post("/api/settings", {"models_off": {"claude": [], "codex": []}})

    # Rule: CON-295
    def test_a_new_engine_model_comes_on_and_an_off_one_stays_off(self):
        PC_CODEX.mkdir(parents=True, exist_ok=True)
        cache = lambda *ms: json.dumps({"client_version": "9.9.9", "models": [{"slug": s, "visibility": "list"} for s in ms]})
        (PC_CODEX / "models_cache.json").write_text(cache("gpt-6.2-sol"))
        try:
            _, st = self.post("/api/settings", {"models_off": {"claude": [], "codex": ["gpt-6.2-sol"]}})
            self.assertNotIn("gpt-6.2-sol", st["models"]["codex"])
            (PC_CODEX / "models_cache.json").write_text(cache("gpt-6.4-nova", "gpt-6.2-sol"))  # Codex offers a new model
            h = self.login()[0]
            models = json.loads(self.req("GET", "/api/state", h)[2])["models"]
            self.assertIn("gpt-6.4-nova", models["all"]["codex"])  # listed in Settings → Models at once
            self.assertIn("gpt-6.4-nova", models["codex"])  # and on
            self.assertNotIn("gpt-6.2-sol", models["codex"])  # the one turned off stays off
            self.assertEqual(models["off"]["codex"], ["gpt-6.2-sol"])
        finally:
            self.post("/api/settings", {"models_off": {"claude": [], "codex": []}})
            (PC_CODEX / "models_cache.json").unlink()

    # Rule: CON-292
    def test_codex_without_network_says_so(self):
        _, seen, _, _ = self.codex_events("network down")
        errors = [e["text"] for e in seen if e.get("t") == "error"]
        self.assertEqual(errors, ["Codex: cannot reach the model's server: check this PC's network, DNS, proxy or VPN"], seen)

    # Rule: CON-313
    def test_a_claude_chat_shows_its_codex_turns_in_its_history(self):
        h, _ = self.login()
        sid = "c3130000-bbbb-cccc-dddd-eeeeeeeeeeee"
        transcript(sid, WORK, "three emails came in")
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(sid=sid, engine="claude", model="default", effort="default", mode="default", codex_account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
        s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        s.send({"t": "send", "text": "keep me after the emails"})
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"}); s.close(); time.sleep(0.3)
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        said = [(i["kind"], i.get("text")) for i in items if i["kind"] in ("user", "assistant")]
        # the owner's message and Codex's answer stay, after the Claude part, never only the old Claude talk
        self.assertEqual(said, [("user", "three emails came in"), ("assistant", "باشه"), ("user", "keep me after the emails"), ("assistant", "codex ok")], items)

    # Rule: CON-296
    def test_a_codex_chat_is_listed_reopened_and_resumed_on_codex(self):
        h, csrf = self.login()
        listed = lambda: {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        (TMP / "codex.log").write_text("")
        s, _, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "keep me in the list"})
        sid = s.until(lambda e: e.get("t") == "init" and e.get("sid"))[0]["sid"]  # the Codex thread is the session
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "close"}); s.close(); time.sleep(0.3)
        one = listed()[sid]
        self.assertEqual((one["engine"], one["provider"], one["ai_model"], one["project"]), ("codex", "codex", "gpt-5.6-astra", "work"), one)  # CON-419: the strong one of the list
        self.assertEqual((one["title"], one["source"]), ("keep me in the list", "console"))
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        self.assertEqual([(i["kind"], i.get("text")) for i in items],
                         [("user", "keep me in the list"), ("tool", None), ("result", "a.txt"), ("assistant", "codex ok")])  # no AGENTS.md
        # a restart keeps it: it comes from Codex's own file
        self.srv.terminate(); self.srv.wait(10)
        type(self).srv = subprocess.Popen([*CMD, "serve"], env=ENV, stdout=self.srv_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        h, csrf = self.login()
        self.assertIn(sid, listed())
        # it opens on Codex and goes on in the same Codex thread
        s, _, _ = self.chat(sid=sid, account="pc")
        self.assertEqual(s.until(lambda e: e.get("t") == "state")[0]["engine"], "codex")
        s.send({"t": "send", "text": "again"})
        s.until(lambda e: e.get("t") == "done")
        run = [x for x in codex_log() if "prompt" in x][-1]
        self.assertEqual(run["argv"][run["argv"].index("resume") + 1], sid)
        s.send({"t": "send", "id": "rn-codex", "text": "/rename Astra chat"})  # a Codex session keeps its new name too
        s.until(lambda e: e.get("t") == "title")
        s.send({"t": "close"}); s.close(); time.sleep(0.3)
        self.assertEqual(listed()[sid]["title"], "Astra chat")
        # a Codex session made on the PC is listed too; a Codex sub-agent is not
        day = PC_CODEX / "sessions" / "2026" / "12" / "15"
        day.mkdir(parents=True, exist_ok=True)
        cli_id, sub_id = "01a27aaa-0000-7000-8000-000000000001", "01a27aaa-0000-7000-8000-000000000002"
        for tid, source in ((cli_id, "user"), (sub_id, "subagent")):
            rows = [{"type": "session_meta", "payload": {"id": tid, "timestamp": "2026-12-15T10:00:00Z", "cwd": str(WORK), "originator": "codex-tui", "thread_source": source}},
                    {"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "from the terminal"}]}}]
            (day / f"rollout-2026-12-15T10-00-00-{tid}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        time.sleep(3.2)
        now = listed()
        self.assertEqual((now[cli_id]["source"], now[cli_id]["engine"], now[cli_id]["title"]), ("codex", "codex", "from the terminal"))
        self.assertNotIn(sub_id, now)

    # Rule: CON-64
    def test_codex_default_and_one_chat_switch(self):
        self.post("/api/codex-accounts/add", {"name": "cd", "way": "key", "key": "sk-proj-" + "d" * 30})
        _, st = self.post("/api/settings", {"default_codex_account": "cd"})
        self.assertEqual(st["default_codex_account"], "cd")
        self.assertEqual(self.post("/api/settings", {"default_codex_account": "ghost"})[0], 400)
        run, st = self.codex_run()  # the page sends no Codex account: the default one
        self.assertEqual((st["codex_account"], run["home"]), ("cd", str(CONSOLE / "codex" / "cd")))
        # one chat switches, only that chat (the default stays); the next message runs on it
        (TMP / "codex.log").write_text("")
        s, h, _ = self.chat(cwd=str(WORK), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="cd")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "one"})
        s.until(lambda e: e.get("t") == "done")
        s.send({"t": "codex_account", "name": "pc"})
        self.assertEqual(s.until(lambda e: e.get("t") == "state" and e.get("codex_account") == "pc")[0]["codex_account"], "pc")
        self.assertEqual(json.loads(self.req("GET", "/api/state", h)[2])["default_codex_account"], "cd")
        s.send({"t": "send", "text": "two"})
        s.until(lambda e: e.get("t") == "done")
        homes = [x["home"] for x in codex_log() if "prompt" in x]
        self.assertEqual(homes, [str(CONSOLE / "codex" / "cd"), ""])
        s.send({"t": "codex_account", "name": "ghost"})
        self.assertIn("unknown Codex account", s.until(lambda e: e.get("t") == "error")[0]["text"])
        s.send({"t": "close"})
        s.close()
        self.assertEqual(cli("codex-accounts", "default", "cd")[0], 0)
        self.assertIn("* cd", cli("codex-accounts", "list")[1])
        self.post("/api/settings", {"default_codex_account": "pc"})
        self.post("/api/codex-accounts/remove", {"name": "cd"})
        self.post("/api/settings", {"main_engine": "claude"})

    # Rule: CON-321
    def test_one_default_account_for_both_engines(self):
        self.post("/api/accounts/add", {"name": "dw", "token": TOKEN})
        self.post("/api/codex-accounts/add", {"name": "dg", "way": "key", "key": "sk-proj-" + "g" * 30})
        h, _ = self.login()
        state = lambda: json.loads(self.req("GET", "/api/state", h)[2])
        _, st = self.post("/api/settings", {"default_account": "dw"})
        self.assertEqual((st["default_engine"], st["default_account"], st["main_defaults"]["engine"]), ("claude", "dw", "claude"))
        # a Codex pick replaces it: one default for both engines, both accounts still there
        _, st = self.post("/api/settings", {"default_codex_account": "dg"})
        self.assertEqual((st["default_engine"], st["default_codex_account"], st["main_defaults"]["engine"]), ("codex", "dg", "codex"))
        self.assertIn("dw", [a["name"] for a in st["accounts"]])
        # back to Claude
        _, st = self.post("/api/settings", {"default_account": "dw"})
        self.assertEqual((st["default_engine"], st["default_codex_account"]), ("claude", "dg"))
        # the CLI makes it the one default too
        self.assertEqual(cli("codex-accounts", "default", "dg")[0], 0)
        self.assertEqual(state()["default_engine"], "codex")
        # with Codex off, Claude's is the default
        self.post("/api/settings", {"engines_off": ["codex"]})
        self.assertEqual(state()["default_engine"], "claude")
        self.post("/api/settings", {"engines_off": []})
        # removing the default Codex account gives the default back to Claude, without an error
        code, st = self.post("/api/codex-accounts/remove", {"name": "dg"})
        self.assertEqual((code, st["default_engine"], st["default_codex_account"], st["default_account"]), (200, "claude", "pc", "dw"))
        self.post("/api/settings", {"default_account": "pc"})
        self.post("/api/accounts/remove", {"name": "dw"})

    # -- CON-452, CON-459: is there an AI account to run on; the first one added becomes the default ------------------------
    def sign_ins(self, claude, codex):
        """The two programs say in, out or odd; this computer's own sign-in files step aside for the test."""
        for name, said in (("claude-auth", claude), ("codex-auth", codex)):
            f = TMP / name
            f.write_text(said)
            self.addCleanup(f.unlink, missing_ok=True)
        PC_CODEX.mkdir(parents=True, exist_ok=True)
        for f in (HOME / ".claude/.credentials.json", PC_CODEX / "auth.json"):
            if f.exists():
                aside = f.with_name(f.name + ".aside")
                f.rename(aside)
                self.addCleanup(aside.rename, f)
        self.post("/api/settings", {"sign_in_ttl": 1})
        self.addCleanup(self.post, "/api/settings", {"sign_in_ttl": 60})

    def signed_in(self, want=None, timeout=15):
        """The state's signed_in; with want, waited for (the programs are asked in the background)."""
        h, _ = self.login()
        end = time.time() + timeout
        while True:
            got = json.loads(self.req("GET", "/api/state", h)[2]).get("signed_in")
            if want is None or got == want or time.time() > end:
                return got
            time.sleep(0.2)

    # Rule: CON-452
    def test_the_state_says_whether_this_computer_is_signed_in(self):
        self.sign_ins("out", "out")
        self.assertEqual(self.signed_in({"claude": False, "codex": False}), {"claude": False, "codex": False})
        # signed in with no file (a keychain, a key helper): the program itself says so
        (TMP / "claude-auth").write_text("in")
        self.assertEqual(self.signed_in({"claude": True, "codex": False}), {"claude": True, "codex": False})
        # no clear answer is never "signed out"
        (TMP / "claude-auth").write_text("odd")
        (TMP / "codex-auth").write_text("odd")
        self.assertEqual(self.signed_in({"claude": None, "codex": None}), {"claude": None, "codex": None})
        # the program's own file is a yes at once
        (PC_CODEX / "auth.json").write_text('{"pc": 1}')
        self.addCleanup((PC_CODEX / "auth.json").unlink, missing_ok=True)
        self.assertIs((self.signed_in() or {}).get("codex"), True)
        # a Codex folder with its own provider needs no sign-in: it cannot be told
        (PC_CODEX / "auth.json").unlink()
        (TMP / "codex-auth").write_text("out")
        conf = PC_CODEX / "config.toml"
        before = conf.read_text() if conf.exists() else None
        conf.write_text('model_provider = "mine"\n')
        try:
            self.assertEqual(self.signed_in({"claude": None, "codex": None}), {"claude": None, "codex": None})
        finally:
            conf.unlink() if before is None else conf.write_text(before)

    # Rule: CON-558
    def test_a_turn_that_works_says_this_computer_is_signed_in(self):
        self.sign_ins("out", "in")
        self.assertEqual(self.signed_in({"claude": False, "codex": True}), {"claude": False, "codex": True})
        self.post("/api/settings", {"sign_in_ttl": 600})  # that answer is kept for long
        s, _, _ = self.chat(cwd=str(WORK), account="pc", engine="claude", model="sonnet")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "si1", "text": "plain hi"})
            s.until(lambda e: e.get("t") == "done")
            self.assertEqual(self.signed_in(), {"claude": True, "codex": True})
        finally:
            s.send({"t": "close"}); s.close()
            (TMP / "claude-auth").write_text("in")  # the next test starts with a true answer
            self.post("/api/settings", {"sign_in_ttl": 1})
            self.signed_in({"claude": True, "codex": True})

    # Rule: CON-459
    def test_the_first_account_becomes_the_default_only_with_no_usable_one(self):
        def fresh():
            self.post("/api/settings", {"default_codex_account": "pc"})
            self.post("/api/settings", {"default_account": "pc"})
        fresh()
        self.sign_ins("in", "out")
        try:
            # this computer is signed in to Claude: it stays the default
            self.assertEqual(self.signed_in({"claude": True, "codex": False}), {"claude": True, "codex": False})
            _, st = self.post("/api/accounts/add", {"name": "f1", "token": TOKEN})
            self.assertEqual((st["default_account"], st["default_engine"]), ("pc", "claude"))
            # signed out: the first account that works is the default
            (TMP / "claude-auth").write_text("out")
            self.assertEqual(self.signed_in({"claude": False, "codex": False}), {"claude": False, "codex": False})
            code, st = self.post("/api/accounts/add", {"name": "f2", "token": TOKEN})
            self.assertEqual((code, st["default_account"], st["default_engine"]), (200, "f2", "claude"))
            self.assertNotIn(TOKEN, json.dumps(st))
            # a later one leaves it
            _, st = self.post("/api/accounts/add", {"name": "f3", "token": TOKEN})
            self.assertEqual(st["default_account"], "f2")
            _, st = self.post("/api/codex-accounts/add", {"name": "f4", "way": "key", "key": "sk-proj-" + "f" * 30})
            self.assertEqual((st["default_engine"], st["default_codex_account"], st["default_account"]), ("claude", "pc", "f2"))
            # Codex first: the browser's sign-in makes it the default when it ends well, never when it fails
            fresh()
            self.assertEqual(self.sign_in("f5", "expired")["state"], "failed")
            h, _ = self.login()
            state = lambda: json.loads(self.req("GET", "/api/state", h)[2])
            self.assertEqual((state()["default_engine"], state()["default_codex_account"]), ("claude", "pc"))
            self.assertEqual(self.sign_in("f6", "ok")["state"], "done")
            st = state()
            self.assertEqual((st["default_engine"], st["default_codex_account"], st["default_account"]), ("codex", "f6", "pc"))
            # a local model is a default that works without an account
            fresh()
            self.post("/api/settings", {"main_model_claude": "ollama:fake-local"})
            _, st = self.post("/api/accounts/add", {"name": "f7", "token": TOKEN})
            self.assertEqual(st["default_account"], "pc")
        finally:
            self.post("/api/settings", {"main_model_claude": "default"})
            fresh()
            for n in ("f1", "f2", "f3", "f7"):
                self.post("/api/accounts/remove", {"name": n})
            for n in ("f4", "f6"):
                self.post("/api/codex-accounts/remove", {"name": n})

    # Rule: CON-456
    def test_the_programs_say_whether_a_terminal_finds_them(self):
        h, _ = self.login()
        got = json.loads(self.req("GET", "/api/programs", h)[2])
        self.assertIs(got["claude"].get("on_path"), True)
        self.assertIs(got["codex"].get("on_path"), True)

    # Rule: CON-65
    def test_codex_edit_and_remove(self):
        (PC_CODEX / "sessions").mkdir(parents=True, exist_ok=True)
        (PC_CODEX / "sessions" / "keep.jsonl").write_text("{}")
        self.post("/api/codex-accounts/add", {"name": "ce", "way": "key", "key": "sk-proj-" + "e" * 30})
        _, st = self.post("/api/codex-accounts/edit", {"name": "ce", "label": "  Work   Pro ", "note": "second"})
        a = self.codex_accounts(st)["ce"]
        self.assertEqual((a["label"], a["note"]), ("Work Pro", "second"))
        self.assertEqual(self.post("/api/codex-accounts/edit", {"name": "pc", "label": "x"})[0], 400)
        self.assertEqual(cli("codex-accounts", "edit", "ce", "--note", "cli note")[0], 0)
        self.assertEqual(self.codex_accounts()["ce"]["note"], "cli note")
        self.post("/api/settings", {"default_codex_account": "ce"})
        self.codex_run()  # the folder gets its links
        _, st = self.post("/api/codex-accounts/remove", {"name": "ce"})
        self.assertNotIn("ce", self.codex_accounts(st))
        self.assertEqual(st["default_codex_account"], "pc")
        self.assertFalse((CONSOLE / "codex" / "ce").exists())
        self.assertTrue((PC_CODEX / "sessions" / "keep.jsonl").exists())  # the links went, never what they point to
        self.assertEqual(self.post("/api/codex-accounts/remove", {"name": "pc"})[1]["default_codex_account"], "pc")
        self.assertEqual(cli("codex-accounts", "remove", "ce")[0], 1)
        self.assertEqual(st["default_engine"], "claude")  # CON-321: the removed default gives it back to Claude
        audit = cli("audit", "300")[1]
        self.assertIn('"codex_account_edited"', audit)
        self.assertIn('"codex_account_removed"', audit)

    # -- CON-299, CON-300: the Codex accounts' quotas, from `codex app-server` on each account's own sign-in ----------------------------
    def quota(self, name, conf):
        """Write what the fake app-server of a Codex account answers (pc: this PC's Codex folder), never through a link."""
        f = (PC_CODEX if name == "pc" else CONSOLE / "codex" / name) / "quota.json"
        f.parent.mkdir(parents=True, exist_ok=True)
        if f.is_symlink():
            f.unlink()
        f.write_text(json.dumps(conf))

    def codex_usage(self, fresh=True):
        h, _ = self.login()
        status, _, data = self.req("GET", "/api/codex-usage" + ("?fresh=1" if fresh else ""), h)
        self.assertEqual(status, 200, data)
        return {a["name"]: a for a in json.loads(data)}

    @staticmethod
    def window(minutes, used, at):
        return {"windowDurationMins": minutes, "usedPercent": used, "resetsAt": at}

    @staticmethod
    def alive(pid):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        try:  # a zombie is gone too
            return " Z " not in open(f"/proc/{pid}/stat").read().split(")")[-1][:4]
        except OSError:
            return False

    # Rule: CON-299
    def test_codex_usage_reads_each_account_on_its_own_sign_in(self):
        (PC_CODEX / "sessions").mkdir(parents=True, exist_ok=True)
        (PC_CODEX / "sessions" / "other.jsonl").write_text('{"type":"event_msg","payload":{"type":"token_count","rate_limits":{"primary":{"used_percent":99}}}}\n')
        for n in ("qa", "qb"):
            self.post("/api/codex-accounts/add", {"name": n, "way": "key", "key": "sk-proj-" + n * 15})
        w = self.window
        # the example of the request: 4% and 1% used, so 96% and 99% left on the page
        self.quota("pc", {"result": {"rateLimitsByLimitId": {"codex": {"limitId": "codex", "primary": w(300, 4, 2000000000), "secondary": w(10080, 1, 2000500000)}}}})
        # windows the other way round, and another limit first in the map that is never taken
        self.quota("qa", {"result": {"rateLimitsByLimitId": {"gpt-x": {"limitId": "gpt-x", "primary": w(300, 77, 2000000000)},
                                                             "codex": {"limitId": "codex", "primary": w(10080, 70, 2000600000), "secondary": w(300, 20, 2000100000)}}}})
        # an older Codex: no option, one limit only, the week only
        self.quota("qb", {"mode": "old", "result": {"rateLimits": {"limitId": "codex", "primary": None, "secondary": w(10080, 0, 2000700000)}}})
        (TMP / "codex.log").write_text("")
        got = self.codex_usage()
        at = lambda a, k: datetime.fromisoformat(a[k]["resets_at"]).timestamp()
        self.assertEqual((got["pc"]["five_hour"]["used"], got["pc"]["seven_day"]["used"]), (4, 1))
        self.assertEqual((at(got["pc"], "five_hour"), at(got["pc"], "seven_day")), (2000000000, 2000500000))  # seconds, not ms
        self.assertEqual((got["qa"]["five_hour"]["used"], got["qa"]["seven_day"]["used"]), (20, 70))
        self.assertEqual(at(got["qa"], "five_hour"), 2000100000)
        self.assertEqual((got["qb"]["seven_day"]["used"], "five_hour" in got["qb"]), (0, False))  # 0 is a number; no 5 hours, never 0
        for a in got.values():
            self.assertNotIn("error", a)
            self.assertNotIn(str(HOME), json.dumps(a))  # no home path, no Codex message
        rows = [x for x in codex_log() if "rpc" in x]
        self.assertFalse([x for x in codex_log() if "prompt" in x or "login" in x])  # no model call, no sign-in
        self.assertLessEqual({x["rpc"] for x in rows}, {"start", "initialize", "initialized", "account/rateLimits/read"})
        by = lambda home: [x for x in rows if x["home"] == home and x["rpc"] != "start"]
        self.assertEqual([x["rpc"] for x in by("")], ["initialize", "initialized", "account/rateLimits/read"])  # in this order
        self.assertEqual(by("")[0]["params"]["clientInfo"]["name"], "dalan_console")
        self.assertEqual(by("")[2]["params"], {"excludeResetCreditDetails": True})
        self.assertNotIn("-c", by("")[0]["argv"])  # this PC: Codex's own folder and sign-in
        qa = by(str(CONSOLE / "codex" / "qa"))
        self.assertEqual([x["rpc"] for x in qa], ["initialize", "initialized", "account/rateLimits/read"])
        self.assertIn('cli_auth_credentials_store="file"', qa[0]["argv"])
        qb = by(str(CONSOLE / "codex" / "qb"))
        self.assertEqual([(x["rpc"], x["params"]) for x in qb[2:]], [("account/rateLimits/read", {"excludeResetCreditDetails": True}), ("account/rateLimits/read", None)])
        self.assertNotEqual(qb[-1]["id"], qb[-2]["id"])  # once more, with a new id
        time.sleep(0.5)
        self.assertFalse([x["pid"] for x in rows if x["rpc"] == "start" and self.alive(x["pid"])])  # every app-server ended
        # kept a minute: a second look starts no Codex
        (TMP / "codex.log").write_text("")
        self.assertEqual(self.codex_usage(fresh=False)["qa"]["seven_day"]["used"], 70)
        self.assertEqual(codex_log(), [])
        for n in ("qa", "qb"):
            self.post("/api/codex-accounts/remove", {"name": n})
        self.assertFalse({"qa", "qb"} & set(self.codex_usage(fresh=False)))

    # Rule: CON-300
    def test_codex_usage_failures_stay_apart_and_a_new_sign_in_drops_a_late_read(self):
        (PC_CODEX / "sessions").mkdir(parents=True, exist_ok=True)
        w = self.window
        ok = lambda used: {"result": {"rateLimitsByLimitId": {"codex": {"primary": w(300, used, 2000000000), "secondary": w(10080, used, 2000500000)}}}}
        for n in ("qh", "qs", "qn"):
            self.post("/api/codex-accounts/add", {"name": n, "way": "key", "key": "sk-proj-" + n * 15})
        self.assertEqual(self.post("/api/settings", {"codex_usage_timeout": 3})[0], 200)
        try:
            self.quota("pc", ok(10))
            self.quota("qh", ok(30))
            self.quota("qs", {"mode": "signedout"})
            self.quota("qn", {"mode": "nomethod"})
            got = self.codex_usage()
            self.assertEqual(got["qh"]["five_hour"]["used"], 30)
            self.assertEqual((got["qs"]["error"], got["qn"]["error"]), ("signed_out", "unsupported"))
            self.assertNotIn("authentication", json.dumps(got))  # a short code, never Codex's own message
            # Codex hangs on qh: the others answer at once, qh ends in a timeout, its process is gone, its last numbers stay, marked
            self.quota("qh", {"mode": "hang"})
            (TMP / "codex.log").write_text("")
            t0 = time.time()
            got = self.codex_usage()
            self.assertLess(time.time() - t0, 7)
            self.assertEqual(got["pc"]["five_hour"]["used"], 10)
            self.assertEqual((got["qh"]["five_hour"]["used"], got["qh"]["stale"], got["qh"]["why"]), (30, True, "timeout"))
            self.assertIn("at", got["qh"])
            time.sleep(0.5)
            self.assertFalse([x["pid"] for x in codex_log() if x.get("rpc") == "start" and self.alive(x["pid"])])
            # a read under way when the account is removed and signed in again never shows its old numbers
            self.quota("qh", {**ok(40), "delay": 2})
            first = []
            th = threading.Thread(target=lambda: first.append(self.codex_usage()))
            th.start()
            time.sleep(1)
            self.post("/api/codex-accounts/remove", {"name": "qh"})
            self.post("/api/codex-accounts/add", {"name": "qh", "way": "key", "key": "sk-proj-" + "z" * 30})
            self.quota("qh", ok(5))
            th.join()
            for _ in range(40):
                now = self.codex_usage(fresh=False)["qh"]
                if "error" not in now:
                    break
                time.sleep(0.25)
            self.assertEqual((now["five_hour"]["used"], "stale" in now), (5, False))
        finally:
            self.post("/api/settings", {"codex_usage_timeout": 15})
            for n in ("qh", "qs", "qn"):
                self.post("/api/codex-accounts/remove", {"name": n})

    # -- CON-460 to CON-463: the free resets of a Codex account; the fake Codex, never a real reset -------------------------------------
    CONSUME = "account/rateLimitResetCredit/consume"

    def with_resets(self, count, credits, used=62, **more):
        """A quota.json: 5 hours at `used`, the week at 40, and the free resets as Codex gives them."""
        w = self.window
        result = {"rateLimitsByLimitId": {"codex": {"primary": w(300, used, 2000000000), "secondary": w(10080, 40, 2000500000)}}}
        if count != "none":
            result["rateLimitResetCredits"] = {"availableCount": count, "credits": credits}
        return {"result": result, **more}

    @staticmethod
    def credit(cid, at, **more):
        return {"id": cid, "resetType": "codexRateLimits", "status": "available", "grantedAt": 1781654400, "expiresAt": at, "title": "Private title", "description": None, **more}

    def codex_account(self, name):
        self.assertEqual(self.post("/api/codex-accounts/add", {"name": name, "way": "key", "key": "sk-proj-" + (name * 30)[:30]})[0], 200)
        self.addCleanup(self.post, "/api/codex-accounts/remove", {"name": name})

    def consumed(self):
        """The params of every consume the fake Codex got."""
        return [x["params"] for x in codex_log() if x.get("rpc") == self.CONSUME]

    def notices(self):
        status, _, data = self.req("GET", "/api/codex-resets", self.login()[0])
        self.assertEqual(status, 200, data)
        return json.loads(data)["notices"]

    # Rule: CON-460
    def test_the_codex_read_keeps_the_free_resets(self):
        self.codex_account("rs")
        now = int(time.time())
        first = now + 7200
        self.quota("rs", self.with_resets(2, [self.credit("RateLimitResetCredit_b", now + 90000), self.credit("RateLimitResetCredit_a", first),
                                              self.credit("gone", now + 60, status="redeemed"), self.credit("odd", now + 70, resetType="unknown"),
                                              self.credit("old", now - 60), "not an object", {"id": 5}]))
        (TMP / "codex.log").write_text("")
        got = self.codex_usage()["rs"]
        self.assertEqual(got.get("resets", {}).get("count"), 2)
        self.assertEqual(datetime.fromisoformat(got["resets"]["expires_at"]).timestamp(), first)
        self.assertEqual(set(got["resets"]), {"count", "expires_at", "redeem"})
        self.assertIs(got["resets"]["redeem"], True)
        self.assertEqual((got["five_hour"]["used"], got["seven_day"]["used"]), (62, 40))
        for secret in ("RateLimitResetCredit", "Private title"):
            self.assertNotIn(secret, json.dumps(got))
        reads = [x["params"] for x in codex_log() if x.get("rpc") == "account/rateLimits/read" and x["home"].endswith("/rs")]
        self.assertEqual(reads, [{"excludeResetCreditDetails": True}, {"excludeResetCreditDetails": False}])
        self.assertEqual(self.consumed(), [])  # looking never uses one

    # Rule: CON-460
    def test_missing_or_odd_free_resets_never_break_the_quota(self):
        self.codex_account("rs")
        now = int(time.time())
        reads = lambda: len([x for x in codex_log() if x.get("rpc") == "account/rateLimits/read" and x["home"].endswith("/rs")])
        for count, credits in (("none", None), (0, []), (None, None), ("2", None), (-1, None), (1.5, None)):
            self.quota("rs", self.with_resets(count, credits))
            (TMP / "codex.log").write_text("")
            got = self.codex_usage()["rs"]
            self.assertNotIn("resets", got, count)
            self.assertEqual((got["five_hour"]["used"], reads()), (62, 1), count)
        for credits in (None, [], [self.credit("x", None)], [self.credit("x", "soon")], [self.credit("x", 10 ** 17)], "odd"):
            self.quota("rs", self.with_resets(1, credits))
            got = self.codex_usage()["rs"]
            self.assertEqual((got.get("resets"), got["five_hour"]["used"]), ({"count": 1, "redeem": True}, 62), credits)
        good = [self.credit("x", now + 7200)]
        self.quota("rs", self.with_resets(1, good, details="error"))
        self.assertEqual(self.codex_usage()["rs"]["resets"], {"count": 1, "redeem": True})
        self.post("/api/settings", {"codex_usage_timeout": 3})
        try:
            self.quota("rs", self.with_resets(1, good, details="hang"))
            got = self.codex_usage()["rs"]
            self.assertEqual((got["resets"], got["seven_day"]["used"], "stale" in got), ({"count": 1, "redeem": True}, 40, False))
            # old numbers say nothing about the resets of now
            self.quota("rs", self.with_resets(1, good))
            self.assertIn("expires_at", self.codex_usage()["rs"]["resets"])
            self.quota("rs", {"mode": "hang"})
            got = self.codex_usage()["rs"]
            self.assertEqual((got["stale"], got["five_hour"]["used"], "resets" in got), (True, 62, False))
        finally:
            self.post("/api/settings", {"codex_usage_timeout": 15})
        # an expiry that passes takes the line away and is read again
        self.quota("rs", self.with_resets(1, [self.credit("x", int(time.time()) + 3)]))
        self.assertIn("resets", self.codex_usage()["rs"])
        self.quota("rs", self.with_resets(0, []))
        time.sleep(3.5)
        self.assertNotIn("resets", self.codex_usage(fresh=False)["rs"])

    # Rule: CON-462
    def test_a_free_reset_is_told_once_before_it_expires(self):
        st = self.state()
        self.assertEqual(st.get("codex_reset_notice"), 24)
        for bad in (-1, 721, 1.5, "24"):
            self.assertEqual(self.post("/api/settings", {"codex_reset_notice": bad})[0], 400, bad)
        self.codex_account("rs")
        now = int(time.time())
        self.addCleanup(self.post, "/api/settings", {"codex_reset_notice": 24, "codex_reset_check": 900})
        self.assertEqual(self.post("/api/settings", {"codex_reset_check": 60})[0], 200)
        mine = lambda: [n for n in self.notices() if n["name"] == "rs"]
        self.quota("rs", self.with_resets(3, [self.credit("a", now + 30 * 3600), self.credit("b", now + 20 * 3600), self.credit("c", now + 10 * 3600)]))
        self.codex_usage()
        got = mine()
        self.assertEqual(len(got), 1)
        self.assertEqual((got[0]["count"], datetime.fromisoformat(got[0]["expires_at"]).timestamp()), (2, now + 10 * 3600))
        self.assertEqual(len(got[0]["keys"]), 2)
        self.assertEqual(mine(), got)  # until it is closed
        self.assertEqual(self.post("/api/codex-resets/seen", {"keys": got[0]["keys"]})[0], 200)
        self.assertEqual(mine(), [])
        # kept on the PC, also after a reload; the third reset has its own notice when its time comes
        self.post("/api/restart", {})
        self.codex_usage()
        self.assertEqual(mine(), [])
        self.assertEqual(self.post("/api/settings", {"codex_reset_notice": 40})[1]["codex_reset_notice"], 40)
        got = mine()
        self.assertEqual([(n["count"], len(n["keys"])) for n in got], [(1, 1)])
        self.assertEqual(self.post("/api/codex-resets/seen", {"keys": "x"})[0], 400)
        self.assertEqual(self.post("/api/codex-resets/seen", {"keys": ["never-given"]})[0], 200)
        self.assertEqual(mine(), got)
        # 0: no notice and no read for it
        self.post("/api/settings", {"codex_reset_notice": 0})
        (TMP / "codex.log").write_text("")
        self.assertEqual(self.notices(), [])
        self.assertEqual(codex_log(), [])
        self.assertEqual(self.consumed(), [])

    # Rule: CON-462
    def test_the_notice_reads_the_quota_only_now_and_then(self):
        self.codex_account("rs")
        # the scheduler reads a new account at once, maybe before its answer is written here: suspended, that read is dropped
        self.assertEqual(self.post("/api/codex-accounts/suspend", {"name": "rs", "suspended": True})[0], 200)
        self.quota("rs", self.with_resets(1, [self.credit("n", int(time.time()) + 3600)]))
        self.assertEqual(self.post("/api/codex-accounts/suspend", {"name": "rs", "suspended": False})[0], 200)
        for _ in range(50):  # a dropped read that still runs answers nothing; the next one is a new read
            told = [n["name"] for n in self.notices() if n["name"] == "rs"]
            if told:
                break
            time.sleep(0.1)
        self.assertEqual(told, ["rs"])  # read for it, with no menu open
        (TMP / "codex.log").write_text("")
        self.notices(); self.notices()
        self.assertEqual([x for x in codex_log() if x.get("rpc") and x["home"].endswith("/rs")], [])

    def use_reset(self, name, press, **more):
        status, r = self.post("/api/codex-accounts/reset", {"name": name, "press": press, "confirm": True, **more})
        self.assertEqual(status, 200, r)
        return r

    # Rule: CON-463
    def test_one_press_uses_one_free_reset(self):
        self.codex_account("rs")
        now = int(time.time())
        two = [self.credit("a", now + 7200), self.credit("b", now + 9000)]
        self.quota("rs", self.with_resets(2, two, after=self.with_resets(1, two[1:], used=0)["result"]))
        self.assertEqual(self.codex_usage()["rs"]["resets"]["count"], 2)
        press = str(uuid.uuid4())
        (TMP / "codex.log").write_text("")
        self.assertEqual(self.use_reset("rs", press), {"outcome": "reset"})
        self.assertEqual(self.consumed(), [{"idempotencyKey": press}])
        rows = [x for x in codex_log() if x.get("rpc") == self.CONSUME]
        self.assertTrue(rows[0]["home"].endswith("/codex/rs"))  # on the account's own sign-in
        for _ in range(40):  # the old numbers are gone at once, read again on the next look
            got = self.codex_usage(fresh=False)["rs"]
            if "error" not in got:
                break
            time.sleep(0.25)
        self.assertEqual((got["five_hour"]["used"], got["resets"]["count"]), (0, 1))
        # the same request again (a relay's retry): the same key, never a new one
        self.quota("rs", self.with_resets(1, two[1:], consume="alreadyRedeemed"))
        self.assertEqual(self.use_reset("rs", press), {"outcome": "alreadyRedeemed"})
        self.assertEqual([c["idempotencyKey"] for c in self.consumed()], [press, press])
        self.assertIn('"codex_reset"', cli("audit", "50")[1])
        self.assertNotIn(press, cli("audit", "50")[1])

    # Rule: CON-463
    def test_an_unknown_end_keeps_its_key(self):
        self.codex_account("rs")
        good = [self.credit("a", int(time.time()) + 7200)]
        presses = [str(uuid.uuid4()) for _ in range(5)]
        self.post("/api/settings", {"codex_usage_timeout": 3})
        try:
            (TMP / "codex.log").write_text("")
            for n, said in enumerate(("hang", "error", "a new word")):
                self.quota("rs", self.with_resets(1, good, consume=said))
                r = self.use_reset("rs", presses[n])
                self.assertEqual(r["outcome"], "unknown", said)
                self.assertNotIn("chatgpt.com", json.dumps(r))  # never Codex's own message
                self.post("/api/restart", {})
            self.quota("rs", self.with_resets(1, good, consume="nothingToReset"))
            self.assertEqual(self.use_reset("rs", presses[3]), {"outcome": "nothingToReset"})
            self.assertEqual([c["idempotencyKey"] for c in self.consumed()], [presses[0]] * 4)
            self.quota("rs", self.with_resets(1, good, consume="noCredit"))  # the end was known: a new press, a new key
            self.assertEqual(self.use_reset("rs", presses[4]), {"outcome": "noCredit"})
            self.assertEqual(self.consumed()[-1]["idempotencyKey"], presses[4])
        finally:
            self.post("/api/settings", {"codex_usage_timeout": 15})

    # Rule: CON-463
    def test_two_presses_at_once_send_one_consume(self):
        self.codex_account("rs")
        self.quota("rs", self.with_resets(2, None, consume_delay=2))
        (TMP / "codex.log").write_text("")
        got = []
        th = threading.Thread(target=lambda: got.append(self.use_reset("rs", str(uuid.uuid4()))))
        th.start()
        end = time.time() + 10
        while not self.consumed() and time.time() < end:
            time.sleep(0.05)
        self.assertEqual(self.use_reset("rs", str(uuid.uuid4())), {"outcome": "busy"})
        th.join()
        self.assertEqual((got, len(self.consumed())), ([{"outcome": "reset"}], 1))

    # Rule: CON-463
    def test_only_the_signed_in_page_with_a_confirm_uses_a_reset(self):
        self.codex_account("rs")
        self.quota("rs", self.with_resets(1, [self.credit("a", int(time.time()) + 7200)]))
        (TMP / "codex.log").write_text("")
        path, press = "/api/codex-accounts/reset", str(uuid.uuid4())
        body = {"name": "rs", "press": press, "confirm": True}
        h, csrf = self.login()
        self.assertEqual(self.post(path, body, h, "wrong")[0], 403)
        self.assertEqual(self.post(path, body, self.gw(), csrf)[0], 401)
        self.assertEqual(self.post(path, body, {"Cookie": h["Cookie"]}, csrf)[0], 401)
        for bad in ({"confirm": False}, {"confirm": "true"}, {"press": ""}, {"press": "x"}, {"name": "nobody"}, {"name": "pc"}):
            self.assertEqual(self.post(path, {**body, **bad})[0], 400, bad)
        self.assertEqual(self.req("GET", path + "?name=rs&confirm=true&press=" + press, h)[0], 404)
        # what a main session writes never uses one
        lines = [f"[[console:{word}]] " + json.dumps(body) for word in ("reset", "redeem", "limit-reset")]
        s, _, _ = self.chat(cwd=str(WORK), project="work", account="pc", engine="claude")
        try:
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "send", "id": "rs-ctl1", "text": self.say("Now.", *lines, self.control("rs", "reset"))})
            s.until(lambda e: e.get("t") == "done")
            time.sleep(1)
        finally:
            s.send({"t": "close"}); s.close()
        self.assertEqual(self.consumed(), [])

    # Rule: CON-463
    # Rule: CON-464
    def test_nothing_else_in_the_console_can_use_a_reset(self):
        code = {f.name: f.read_text() for f in (HERE.parent.parent / "src").rglob("*") if f.suffix in (".cs", ".js") and not {"bin", "obj", "vendor"} & set(f.parts)}
        have = lambda text: sorted(n for n, c in code.items() if text in c)
        self.assertEqual(have(self.CONSUME), ["CodexResets.cs"])
        self.assertEqual(have("CodexResets.Redeem("), ["Api.cs"])
        self.assertEqual(code["Api.cs"].count("CodexResets.Redeem("), 1)
        for claude in ("cedar_ember", "resets_left", "reset_rate_limits", "limit-reset"):  # nothing of Claude's offer
            self.assertEqual(have(claude), [], claude)

    # Rule: CON-463
    def test_an_older_codex_has_no_reset_to_press(self):
        self.codex_account("rs")
        self.quota("rs", self.with_resets(1, None))
        old = TMP / "codex-old"
        touch = lambda: os.utime(TMP / "bin" / "codex")  # another Codex was installed: its file is new
        old.write_text(""); touch()
        try:
            self.assertEqual(self.codex_usage()["rs"]["resets"], {"count": 1, "redeem": False})
            (TMP / "codex.log").write_text("")
            self.assertEqual(self.use_reset("rs", str(uuid.uuid4())), {"outcome": "refused", "why": "unsupported"})
            self.assertEqual(codex_log(), [])
        finally:
            old.unlink(); touch()
        self.assertIs(self.codex_usage()["rs"]["resets"]["redeem"], True)
        # the method is there and refuses the request: not a success, and the next press is the same request
        press = str(uuid.uuid4())
        self.quota("rs", self.with_resets(1, None, consume="refused"))
        self.assertEqual(self.use_reset("rs", press)["outcome"], "refused")
        self.quota("rs", self.with_resets(1, None))
        self.assertEqual(self.use_reset("rs", str(uuid.uuid4())), {"outcome": "reset"})
        self.assertEqual(self.consumed()[-1]["idempotencyKey"], press)

    # Rule: CON-464
    def test_claudes_usage_page_is_a_setting_of_the_pc(self):
        first = "https://claude.ai/settings/usage"
        self.assertEqual(self.state().get("usage_page_claude"), first)
        try:
            self.assertEqual(cli("usage-page", "claude", "https://claude.ai/new-usage")[0], 0)
            self.assertEqual(self.state()["usage_page_claude"], "https://claude.ai/new-usage")
            for bad in ("http://claude.ai/settings/usage", "javascript:alert(1)", "https://me:secret@claude.ai/", "claude.ai"):
                self.assertEqual(cli("usage-page", "claude", bad)[0], 1, bad)
            self.post("/api/settings", {"usage_page_claude": "https://example.org/"})  # never from the page
            self.assertEqual(self.state()["usage_page_claude"], "https://claude.ai/new-usage")
            self.assertEqual(cli("usage-page", "claude", "none")[0], 0)
            self.assertEqual(self.state()["usage_page_claude"], "")
        finally:
            cli("usage-page", "claude", first)

    # Rule: CON-35
    def test_cli_account_shows_and_restart_reloads(self):
        h, csrf = self.login()
        names = lambda st: [a["name"] for a in st["accounts"]]
        code, out = cli("accounts", "add", "fromcli", stdin=TOKEN)
        self.assertEqual(code, 0, out)
        self.assertIn(str(CONSOLE), out)  # the folder it wrote to
        st = json.loads(self.req("GET", "/api/state", h)[2])
        self.assertIn("fromcli", names(st))
        self.assertEqual(Path(st["home"]), CONSOLE)
        status, r = self.post("/api/restart", {}, h, csrf)
        self.assertEqual(status, 200)
        self.assertFalse(r["restarting"])  # `serve` by hand: it reloads and keeps running
        self.assertIn("fromcli", names(r["state"]))
        self.assertEqual(self.req("GET", "/api/build", h)[0], 200)
        cli("accounts", "remove", "fromcli")
        self.assertTrue(any(e.get("event") == "restart" for e in map(json.loads, cli("audit", "20")[1].splitlines())))

    # Rule: CON-53
    def test_update_only_under_the_launcher(self):
        h, csrf = self.login()
        st = json.loads(self.req("GET", "/api/state", h)[2])
        self.assertFalse(st["can_update"])  # `serve` by hand: no launcher to restart into a new version
        status, r = self.post("/api/update", {}, h, csrf)
        self.assertEqual(status, 409)
        self.assertEqual(json.loads(self.req("GET", "/api/update", h)[2])["state"], "idle")
        self.assertEqual(self.post("/api/update", {}, h, "bad")[0], 403)  # no CSRF token, no update

    # Rule: CON-67
    def test_automatic_update_switch(self):
        h, csrf = self.login()
        st = json.loads(self.req("GET", "/api/state", h)[2])
        self.assertTrue(st["auto_update"])  # on by default
        status, r = self.post("/api/settings", {"auto_update": False}, h, csrf)
        self.assertEqual(status, 200)
        self.assertFalse(r["auto_update"])
        self.assertFalse(json.loads(self.req("GET", "/api/state", h)[2])["auto_update"])
        self.assertTrue(any(e.get("event") == "settings_changed" and e.get("auto_update") is False
                            for e in map(json.loads, cli("audit", "20")[1].splitlines())))
        self.assertEqual(self.post("/api/settings", {"auto_update": True}, h, "bad")[0], 403)  # no CSRF token, no change
        self.post("/api/settings", {"auto_update": True}, h, csrf)
        self.assertEqual(json.loads(self.req("GET", "/api/update", h)[2])["state"], "idle")  # `serve` by hand never checks

    # Rule: CON-33 CON-34
    def test_memory_for_every_account_and_engine(self):
        other = TMP / "other"
        other.mkdir(exist_ok=True)
        cli("projects", "add", "other", str(other))
        self.post("/api/accounts/add", {"name": "mem", "token": TOKEN})
        self.assertEqual(cli("memory", "add", "never push to main")[0], 0)
        self.assertEqual(cli("memory", "add", "--project", "work", "work rule")[0], 0)
        self.assertEqual(cli("memory", "add", "--project", "other", "other rule")[0], 0)
        mem = lambda: [i["text"] for i in json.loads(cli("memory", "list", "--json")[1])["items"]]
        prompt = lambda x: x["argv"][x["argv"].index("--append-system-prompt") + 1]
        starts = lambda: [x for x in fake_log() if "argv" in x]
        def wait_starts(n):
            end = time.time() + 10
            while len(starts()) < n and time.time() < end:
                time.sleep(0.05)
            return starts()

        (TMP / "fake.log").write_text("")
        s, h, csrf = self.chat(project="work", account="pc")
        s.until(lambda e: e.get("t") == "state")
        p = prompt(wait_starts(1)[-1])
        self.assertIn("never push to main", p)  # every Claude gets the memory of its project
        self.assertIn("work rule", p)
        self.assertNotIn("other rule", p)
        self.assertIn("[[console:remember]]", p)
        # an account switch keeps it: the new Claude gets the same memory
        s.send({"t": "account", "name": "mem"})
        s.until(lambda e: e.get("t") == "state" and e.get("account") == "mem")
        last = wait_starts(2)[-1]
        self.assertEqual((last["token"], prompt(last)), (TOKEN, p))
        # a change reaches the open chat at its next message; "remember" is only a proposal until the owner says yes
        cli("memory", "add", "third rule")
        before = mem()
        s.send({"t": "send", "text": "remember Always answer in Persian"})
        ev, seen = s.until(lambda e: e.get("t") == "remember")
        self.assertEqual(ev["text"], "Always answer in Persian")
        self.assertFalse(any("[[console:" in (e.get("text") or "") for e in seen if e.get("t") == "assistant"))
        self.assertIn("third rule", prompt(starts()[-1]))
        s.until(lambda e: e.get("t") == "done")
        self.assertEqual(mem(), before)
        s.send({"t": "remember", "id": ev["id"], "scope": "project"})
        self.assertTrue(s.until(lambda e: e.get("t") == "remember_done")[0]["saved"])
        self.assertIn("Always answer in Persian", mem())
        s.send({"t": "send", "text": "remember do not keep this"})
        ev = s.until(lambda e: e.get("t") == "remember")[0]
        s.send({"t": "remember", "id": ev["id"], "scope": ""})
        self.assertFalse(s.until(lambda e: e.get("t") == "remember_done")[0]["saved"])
        self.assertNotIn("do not keep this", mem())
        # Codex hears the memory before its first turn, and not again while it is unchanged
        (TMP / "codex.log").write_text("")
        s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
        s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        for text in ("one", "two"):
            s.send({"t": "send", "text": text})
            s.until(lambda e: e.get("t") == "done")
        got = [x["prompt"] for x in codex_log() if "prompt" in x]
        self.assertTrue(got[0].startswith("[Console memory and rules:]"))
        self.assertIn("never push to main", got[0])
        self.assertIn("Always answer in Persian", got[0])
        self.assertNotIn("never push to main", got[1])
        self.back_to_claude(s)  # CON-97: the shared session keeps its engine
        s.send({"t": "close"})
        s.close()
        # the page shows and changes it; too long is refused and nothing changes
        status, m = self.post("/api/memory/add", {"text": "from the page", "project": ""}, h, csrf)
        self.assertEqual(status, 200)
        rid = next(i["id"] for i in m["items"] if i["text"] == "from the page")
        self.assertEqual(self.post("/api/memory/edit", {"id": rid, "text": "edited", "project": "work"}, h, csrf)[0], 200)
        self.assertEqual(self.post("/api/memory/add", {"text": "x" * 9000}, h, csrf)[0], 400)
        self.assertEqual(len(self.post("/api/memory/add", {"text": "edited", "project": "work"}, h, csrf)[1]["items"]), len(mem()))  # no twin
        self.assertEqual(self.post("/api/memory/remove", {"id": rid}, h, csrf)[1]["used"], sum(map(len, mem())))
        self.assertTrue(any(e.get("event") == "memory_added" for e in map(json.loads, cli("audit", "50")[1].splitlines())))
        for i in json.loads(cli("memory", "list", "--json")[1])["items"]:
            cli("memory", "remove", i["id"])
        cli("projects", "remove", "other")

    # Rule: CON-164
    def test_memory_page_answers_the_proposals_of_open_chats(self):
        other = TMP / "other"
        other.mkdir(exist_ok=True)
        cli("projects", "add", "other", str(other))
        mem = lambda: {i["text"]: i["project"] for i in json.loads(cli("memory", "list", "--json")[1])["items"]}
        s, h, csrf = self.chat(project="work", account="pc")
        s.until(lambda e: e.get("t") == "state")
        page = lambda: json.loads(self.req("GET", "/api/memory", h)[2])
        # a proposal waits on ⚙︎ Memory with its chat's project; the owner saves it for another project there
        s.send({"t": "send", "text": "remember Keep the box two rows high"})
        ev = s.until(lambda e: e.get("t") == "remember")[0]
        s.until(lambda e: e.get("t") == "done")
        waiting = [p for p in page()["pending"] if p["id"] == ev["id"]]
        self.assertEqual([(p["text"], p["project"], p["thread"]) for p in waiting], [("Keep the box two rows high", "work", None)])
        self.assertNotIn("Keep the box two rows high", mem())
        self.assertEqual(self.post("/api/memory/answer", {"id": ev["id"], "scope": "maybe"}, h, csrf)[0], 400)
        status, m = self.post("/api/memory/answer", {"id": ev["id"], "scope": "project", "project": "other"}, h, csrf)
        self.assertEqual(status, 200)
        self.assertEqual(m["pending"], [])
        self.assertEqual(mem()["Keep the box two rows high"], "other")
        done = s.until(lambda e: e.get("t") == "remember_done")[0]
        self.assertEqual((done["id"], done["saved"]), (ev["id"], True))  # the chat's own card closes too
        self.assertEqual(self.post("/api/memory/answer", {"id": ev["id"], "scope": "all"}, h, csrf)[0], 404)  # answered once
        # Dismiss: nothing is saved
        s.send({"t": "send", "text": "remember not this one"})
        ev = s.until(lambda e: e.get("t") == "remember")[0]
        s.until(lambda e: e.get("t") == "done")
        self.assertEqual(self.post("/api/memory/answer", {"id": ev["id"], "scope": ""}, h, csrf)[0], 200)
        self.assertFalse(s.until(lambda e: e.get("t") == "remember_done")[0]["saved"])
        self.assertNotIn("not this one", mem())
        self.assertTrue(any(e.get("event") == "memory_declined" and e.get("via") == "page" for e in map(json.loads, cli("audit", "50")[1].splitlines())))
        s.send({"t": "close"})
        s.close()
        for i in json.loads(cli("memory", "list", "--json")[1])["items"]:
            cli("memory", "remove", i["id"])
        cli("projects", "remove", "other")

    # Rule: CON-181
    def test_a_general_chat_runs_in_its_own_folder_and_never_leads_threads(self):
        h, _ = self.login()
        chats = json.loads(self.req("GET", "/api/state", h)[2])["chats_dir"]
        self.assertEqual(chats, os.path.realpath(HOME / ".local/share/dalan/console-chats"))  # outside the console folder
        self.assertTrue(os.path.isdir(chats))
        self.assertEqual(os.stat(chats).st_mode & 0o777, 0o700)
        self.post("/api/settings", {"threads": True})
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(cwd=chats, project="", account="pc", engine="claude")
        try:
            st = s.until(lambda e: e.get("t") == "state")[0]
            self.assertEqual(st["cwd"], chats)
            argv = argv_of(lambda a: "--resume" not in a)
            self.assertNotIn("[[console:thread]]", argv[argv.index("--append-system-prompt") + 1])  # only a project's main session leads
            self.assertNotIn(str(WORK), argv)  # no project folder is added to a general chat
        finally:
            s.close()

    # Rule: CON-17
    def test_session_outside_is_refused(self):
        s, _, _ = self.chat(sid=SID_OUT)
        ev = s.until(lambda e: e.get("t") == "error")[0]
        self.assertTrue(ev["fatal"])
        self.assertIn("outside", ev["text"])
        s.close()

    def test_new_session_starts_in_the_project(self):
        (TMP / "fake.log").write_text("")
        s, _, _ = self.chat(project="work", account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "send", "text": "new"})
        s.until(lambda e: e.get("t") == "permission")
        started = [x for x in fake_log() if "argv" in x][-1]
        self.assertEqual(Path(started["cwd"]).resolve(), WORK.resolve())
        self.assertNotIn("--resume", started["argv"])
        s.send({"t": "close"})
        s.close()

    def test_end_and_archive_from_the_chat_bar(self):
        s, _, _ = self.chat(sid=SID, account="pc")
        s.until(lambda e: e.get("t") == "state")
        s.send({"t": "end", "archive": True})
        ev = s.until(lambda e: e.get("t") == "ended")[0]
        self.assertTrue(ev["archived"])
        s.close()
        h, _ = self.login()
        self.assertTrue({x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}[SID]["archived"])
        cli("sessions", "archive", SID, "off")

    # -- terminal ------------------------------------------------------------------------------------------------------
    # Rule: CON-19
    def test_shell_off_then_on(self):
        cli("shell", "off")
        h, csrf = self.login()
        s = SSE(self.port, "/sse/term?kind=shell&name=t1&cols=80&rows=24", h, csrf)
        self.assertIn("shell is off", s.until(lambda e: isinstance(e, dict) and e.get("t") == "error")[0]["text"])
        s.close()
        cli("shell", "on")
        try:
            h, csrf = self.login()
            s = SSE(self.port, "/sse/term?kind=shell&name=t2&cols=80&rows=24", h, csrf)
            s.until(lambda e: isinstance(e, dict) and e.get("t") == "stream")
            s.send({"t": "in", "d": "echo $((6*7)); tty; echo $CLAUDE_CODE_OAUTH_TOKEN-x\n"})
            out = b""
            end = time.time() + 10
            while b"42" not in out or b"/dev/pts" not in out or b"-x" not in out.split(b"42", 1)[-1]:
                ev = s.recv()
                if isinstance(ev, bytes):
                    out += ev
                self.assertLess(time.time(), end, out)
            self.assertNotIn(OTHER.encode(), out)  # no Claude token in the shell
            s.send({"t": "in", "d": "exit\n"})
            ev = s.until(lambda e: isinstance(e, dict) and e.get("t") == "exit")[0]
            self.assertEqual(ev["code"], 0)
            s.close()
        finally:
            cli("shell", "on")


    # Rule: CON-71
    def test_shell_tabs(self):
        h, csrf = self.login()
        bad = SSE(self.port, "/sse/term?kind=shell&name=..%2Fx&cols=80&rows=24", h, csrf)
        self.assertIn("bad shell name", bad.until(lambda e: isinstance(e, dict) and e.get("t") == "error")[0]["text"])
        bad.close()
        tabs = [SSE(self.port, f"/sse/term?kind=shell&name=tab{i}&cols=80&rows=24", h, csrf) for i in (1, 2)]
        for s in tabs:
            s.until(lambda e: isinstance(e, dict) and e.get("t") == "stream")
        terms = json.loads(self.req("GET", "/api/state", h)[2])["terms"]
        self.assertIn("shell:tab1", terms)
        self.assertIn("shell:tab2", terms)
        self.assertEqual(self.post("/api/close", {"term": "shell:tab1"}, h, csrf)[0], 200)  # × on a tab
        tabs[0].until(lambda e: isinstance(e, dict) and e.get("t") == "exit")
        tabs[0].close()
        end = time.time() + 10
        while "shell:tab1" in json.loads(self.req("GET", "/api/state", h)[2])["terms"]:
            self.assertLess(time.time(), end)
            time.sleep(0.2)
        self.assertIn("shell:tab2", json.loads(self.req("GET", "/api/state", h)[2])["terms"])
        self.post("/api/close", {"term": "shell:tab2"}, h, csrf)
        tabs[1].close()


    # Rule: CON-73
    def test_token_history(self):
        from datetime import datetime, timedelta, timezone
        stamp = lambda days: (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        sid = "12345678-aaaa-bbbb-cccc-000000000072"
        d = TMP / "projects" / str(WORK).replace("/", "-")
        d.mkdir(parents=True, exist_ok=True)
        use = {"input_tokens": 10, "cache_read_input_tokens": 1000, "cache_creation_input_tokens": 200, "output_tokens": 50}
        answer = lambda mid, days, model="claude-hist-1": {"type": "assistant", "cwd": str(WORK), "sessionId": sid, "timestamp": stamp(days),
                                                           "message": {"id": mid, "model": model, "usage": use, "content": []}}
        rows = [{"type": "user", "cwd": str(WORK), "sessionId": sid, "timestamp": stamp(0), "message": {"role": "user", "content": "hi"}},
                answer("m1", 0), answer("m1", 0),  # one answer, two lines (one per content block)
                answer("m2", 40), answer("m3", 0, "<synthetic>")]  # 40 days old; a synthetic line has no real model
        (d / f"{sid}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        sub = d / sid / "subagents"
        sub.mkdir(parents=True, exist_ok=True)
        (sub / "agent-a1.jsonl").write_text(json.dumps(answer("m9", 0, "claude-hist-2")) + "\n")
        cdx = PC_CODEX / "sessions" / "2026" / "12" / "06"
        cdx.mkdir(parents=True, exist_ok=True)
        total = lambda i, c, o: {"input_tokens": i, "cached_input_tokens": c, "cache_write_input_tokens": 0, "output_tokens": o, "total_tokens": i + o}
        tc = lambda t: {"timestamp": stamp(0), "type": "event_msg", "payload": {"type": "token_count", "info": {"total_token_usage": t}}}
        (cdx / "rollout-hist.jsonl").write_text("".join(json.dumps(r) + "\n" for r in [
            {"timestamp": stamp(0), "type": "session_meta", "payload": {"id": "019f0000-0000-7000-8000-000000000072"}},
            {"timestamp": stamp(0), "type": "turn_context", "payload": {"model": "gpt-hist"}},
            tc(total(100, 60, 5)), tc(total(100, 60, 5)), tc(total(300, 200, 25))]))
        h, _ = self.login()
        get = lambda q: (lambda r: (r[0], json.loads(r[2])))(self.req("GET", "/api/usage/history?" + q, h))
        status, week = get("days=7")
        self.assertEqual(status, 200)
        models = {m["model"]: m for m in week["models"]}
        one = models["claude-hist-1"]
        self.assertEqual((one["engine"], one["input"], one["cache_read"], one["cache_write"], one["output"], one["processed"]),
                         ("claude", 10, 1000, 200, 50, 1260))  # once, not twice
        self.assertEqual(models["claude-hist-2"]["processed"], 1260)  # the subagent counts
        self.assertNotIn("<synthetic>", models)
        g = models["gpt-hist"]  # Codex: the growth of the total, cached input apart from input
        self.assertEqual((g["engine"], g["input"], g["cache_read"], g["output"], g["processed"]), ("codex", 100, 200, 25, 325))
        eng = {e["engine"]: e for e in week["engines"]}
        self.assertGreaterEqual(eng["claude"]["sessions"], 1)
        self.assertGreaterEqual(eng["codex"]["sessions"], 1)
        self.assertEqual(week["total"]["processed"], sum(m["processed"] for m in week["models"]))
        self.assertEqual(sum(p["claude"] + p["codex"] for p in week["series"]), week["total"]["processed"])
        self.assertEqual(len(week["series"]), 7)
        self.assertEqual(sum(x["processed"] for x in week["by_day"]), week["total"]["processed"])
        self.assertEqual(len(get("days=1")[1]["series"]), 24)  # hours
        self.assertEqual(models["claude-hist-1"]["processed"], 1260)
        self.assertEqual({m["model"]: m for m in get("days=30")[1]["models"]}["claude-hist-1"]["processed"], 1260)
        self.assertEqual({m["model"]: m for m in get("days=90")[1]["models"]}["claude-hist-1"]["processed"], 2520)  # the old one too
        only = get("days=7&engine=codex")[1]
        self.assertEqual({m["engine"] for m in only["models"]}, {"codex"})
        self.assertEqual([e["engine"] for e in only["engines"]], ["codex"])
        # appended later: read from where it stopped
        with (d / f"{sid}.jsonl").open("a") as f:
            f.write(json.dumps(answer("m4", 0)) + "\n")
        self.assertEqual({m["model"]: m for m in get("days=7")[1]["models"]}["claude-hist-1"]["processed"], 2520)
        self.assertEqual(get("days=5")[0], 400)
        self.assertEqual(get("days=7&engine=gemini")[0], 400)

    # Rule: CON-128
    def test_session_sources(self):
        def made(sid, entry, text="where from"):
            transcript(sid, WORK, text)
            f = next((TMP / "projects").rglob(f"{sid}.jsonl"))
            f.write_text("".join(json.dumps({**json.loads(x), "entrypoint": entry}, ensure_ascii=False) + "\n" for x in f.read_text().splitlines()))
        bot, cli_sid, other = "b0b0b0b0-bbbb-cccc-dddd-000000000128", "b1b1b1b1-bbbb-cccc-dddd-000000000128", "b2b2b2b2-bbbb-cccc-dddd-000000000128"
        made(bot, "sdk-cli", "Unattended review of MR 1")
        made(cli_sid, "cli")
        made(other, "sdk-cli")
        # a program my-bot runs a headless claude, which writes ~/.claude/sessions/PID.json as Claude Code does
        bins = TMP / "src-bin"
        bins.mkdir(exist_ok=True)
        claude = bins / "claude"
        claude.write_text("#!/usr/bin/env python3\nimport json, os, sys, time\nd = os.path.expanduser('~/.claude/sessions')\nos.makedirs(d, exist_ok=True)\n"
                          "open(os.path.join(d, f'{os.getpid()}.json'), 'w').write(json.dumps({'pid': os.getpid(), 'sessionId': sys.argv[1], 'entrypoint': 'sdk-cli'}))\n"
                          "time.sleep(30)\n")
        bot_py = bins / "my-bot"
        bot_py.write_text(f"#!/usr/bin/env python3\nimport subprocess\nsubprocess.run([{str(claude)!r}, {bot!r}, '-p', 'review'])\n")
        for f in (claude, bot_py): f.chmod(0o755)
        # started from a shell that ends at once: my-bot is the topmost program left above claude (like a service)
        subprocess.run(["/bin/sh", "-c", f"{bot_py} >/dev/null 2>&1 &"], env=ENV, start_new_session=True)
        h, _ = self.login()
        listed = lambda: {x["id"]: x for x in json.loads(self.req("GET", "/api/sessions", h)[2])}
        end = time.time() + 15
        while time.time() < end and listed()[bot]["source"] != "app:MyBot": time.sleep(0.3)
        try:
            s = listed()
            self.assertEqual(s[bot]["source"], "app:MyBot")
            self.assertEqual(s[cli_sid]["source"], "cli")   # Claude Code in a terminal: its entrypoint
            self.assertEqual(s[other]["source"], "other")   # headless and never seen running: never guessed
        finally:
            for f in (HOME / ".claude/sessions").glob("*.json"):  # the fake claude's pid is its file's name
                if json.loads(f.read_text()).get("sessionId") == bot:
                    try: os.kill(int(f.stem), 9)
                    except ProcessLookupError: pass
        time.sleep(0.5)
        self.assertEqual(listed()[bot]["source"], "app:MyBot")  # kept after it ended
        # a session this console makes is the console's, whatever ran it
        n, _, _ = self.chat(cwd=str(WORK), account="pc")
        n.until(lambda e: e.get("t") == "state")
        n.send({"t": "send", "text": "plain mine"})
        ev, _ = n.until(lambda e: e.get("t") == "init" and e.get("sid"))
        n.until(lambda e: e.get("t") == "done")
        transcript(ev["sid"], WORK, "made here")
        self.assertEqual(listed()[ev["sid"]]["source"], "console")
        n.send({"t": "close"}); n.close(); time.sleep(0.3)

    # Rule: CON-130
    def test_history_turn_lines(self):
        sid = "c0c0c0c0-bbbb-cccc-dddd-000000000130"
        d = TMP / "projects" / str(WORK).replace("/", "-")
        d.mkdir(parents=True, exist_ok=True)
        use = {"input_tokens": 10, "cache_read_input_tokens": 1000, "cache_creation_input_tokens": 200, "output_tokens": 50}
        at = lambda sec: f"2026-12-09T10:00:{sec:02d}.000Z"
        user = lambda text, sec: {"type": "user", "cwd": str(WORK), "sessionId": sid, "entrypoint": "sdk-cli", "timestamp": at(sec), "message": {"role": "user", "content": text}}
        answer = lambda mid, sec, stop, text="ok": {"type": "assistant", "cwd": str(WORK), "sessionId": sid, "timestamp": at(sec),
                                                   "message": {"id": mid, "model": "claude-opus-5-5", "stop_reason": stop, "usage": use, "content": [{"type": "text", "text": text}]}}
        rows = [user("first", 0), answer("a1", 2, "tool_use"), answer("a1", 2, "tool_use"), answer("a2", 4, "end_turn"),  # a1 on two lines: once
                user("second", 10), answer("a3", 13, "end_turn"),
                {"type": "cost-state", "sessionId": sid, "totalCostUSD": 0.5, "startTime": 1, "totalDuration": 3000},
                user("third", 20), answer("a4", 21, "tool_use")]  # still running: no line
        (d / f"{sid}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        h, _ = self.login()
        items = json.loads(self.req("GET", f"/api/history?sid={sid}", h)[2])["items"]
        done = [i for i in items if i["kind"] == "done"]
        self.assertEqual(len(done), 2)
        self.assertEqual((done[0]["tokens"], done[0]["ms"], done[0].get("cost")), (2520, 4000, None))
        self.assertEqual((done[1]["tokens"], done[1]["ms"], done[1]["cost"]), (1260, 3000, 0.5))
        kinds = [i["kind"] for i in items if i["kind"] in ("user", "done")]
        self.assertEqual(kinds, ["user", "done", "user", "done", "user"])  # each line after its turn

    # Rule: CON-131
    def test_token_history_by_app(self):
        from datetime import datetime, timedelta, timezone
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        d = TMP / "projects" / str(WORK).replace("/", "-")
        d.mkdir(parents=True, exist_ok=True)
        use = {"input_tokens": 1, "cache_read_input_tokens": 2, "cache_creation_input_tokens": 3, "output_tokens": 4}
        for sid, entry, mid in (("d0d0d0d0-bbbb-cccc-dddd-000000000131", "cli", "z1"), ("d1d1d1d1-bbbb-cccc-dddd-000000000131", "sdk-cli", "z2")):
            (d / f"{sid}.jsonl").write_text(json.dumps({"type": "assistant", "cwd": str(WORK), "sessionId": sid, "entrypoint": entry, "timestamp": now,
                                                        "message": {"id": mid, "model": "claude-app-131", "usage": use, "content": []}}) + "\n")
        h, _ = self.login()
        get = lambda q: (lambda r: (r[0], json.loads(r[2])))(self.req("GET", "/api/usage/history?" + q, h))
        status, week = get("days=7")
        self.assertEqual(status, 200)
        src = {x["source"]: x for x in week["sources"]}
        self.assertGreaterEqual(src["cli"]["processed"], 10)
        self.assertGreaterEqual(src["other"]["processed"], 10)
        self.assertEqual(sum(x["processed"] for x in week["sources"]), week["total"]["processed"])  # each file once, under one app
        only = get("days=7&source=cli")[1]
        self.assertEqual(only["total"]["processed"], src["cli"]["processed"])
        self.assertEqual({x["source"] for x in only["sources"]}, set(src))  # the picker still lists every app
        self.assertEqual(get("days=7&source=app:Bad!")[0], 400)
        self.assertEqual(get("days=7&source=gemini")[0], 400)

    # Rule: CON-81
    def test_codex_found_outside_path(self):
        on_path, npm = TMP / "bin" / "codex", HOME / ".npm-global/bin/codex"
        npm.parent.mkdir(parents=True, exist_ok=True)
        on_path.rename(npm)  # like `npm i -g` with a prefix the service's PATH does not have
        try:
            h, _ = self.login()
            self.assertTrue(json.loads(self.req("GET", "/api/state", h)[2])["models"]["codex_installed"])
            audit = cli("audit", "500")[1]
            self.assertIn("codex_found", audit)
            self.assertIn(str(npm), audit)
            # a turn runs the found file, with its folder first on PATH (nvm keeps node there)
            (TMP / "codex.log").write_text("")
            s, _, _ = self.chat(sid=SID, account="pc")
            s.until(lambda e: e.get("t") == "state")
            s.send({"t": "config", "engine": "codex", "model": "default", "effort": "default", "mode": "default"})
            s.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
            s.send({"t": "send", "text": "where are you"})
            s.until(lambda e: e.get("t") == "done")
            run = json.loads((TMP / "codex.log").read_text().splitlines()[-1])
            self.assertEqual(run["path"].split(":")[0], str(npm.parent))
            self.back_to_claude(s)  # CON-97: the shared session keeps its engine
            s.send({"t": "close"})
            s.close()
        finally:
            npm.rename(on_path)

    # Rule: CON-198
    def test_claude_found_outside_path_and_a_missing_part_named(self):
        link, local, away = TMP / "bin" / "claude", HOME / ".local/bin/claude", TMP / "claude-away"
        local.parent.mkdir(parents=True, exist_ok=True)
        h, _ = self.login()
        chats = json.loads(self.req("GET", "/api/state", h)[2])["chats_dir"]
        link.rename(local)  # the native installer's folder, which a desktop launcher's PATH often misses
        try:
            (TMP / "fake.log").write_text("")
            s, _, _ = self.chat(cwd=chats, project="", account="pc", engine="claude")
            try:
                s.until(lambda e: e.get("t") == "state")
                argv_of(lambda a: True)  # the fake has written its line
                run = [x for x in fake_log() if "argv" in x][-1]
                self.assertEqual(run["path"].split(":")[0], str(local.parent))  # its folder first on PATH (node of an npm install)
                self.assertEqual(run["cwd"], chats)  # a general chat runs in the console's own folder, no folder of the owner's
            finally:
                s.close()
            # no claude anywhere: the error names the program, not a folder
            local.rename(away)
            if shutil.which("claude", path=os.environ.get("PATH", "")) is None:
                s, _, _ = self.chat(cwd=chats, project="", account="pc", engine="claude")
                try:
                    ev = s.until(lambda e: e.get("t") == "error")[0]
                    self.assertIn("claude program was not found", ev["text"])
                    self.assertNotIn("ErrorStartingProcess", ev["text"])
                finally:
                    s.close()
        finally:
            for f in (local, away):
                if f.is_symlink():
                    f.rename(link)

    # Rule: CON-281, CON-282, CON-284
    def test_claude_installed_and_updated_by_its_official_installer(self):
        h, csrf = self.login()
        link, local, away = TMP / "bin" / "claude", HOME / ".local/bin/claude", TMP / "claude-away-281"
        progs = lambda: json.loads(self.req("GET", "/api/programs", h)[2])

        def wait():
            for _ in range(100):
                job = progs()["claude"]["job"]
                if job and job["state"] != "running":
                    return job
                time.sleep(0.1)
            self.fail("the install did not end")
        got = progs()
        self.assertTrue(got["claude"]["found"])
        self.assertEqual(got["claude"]["version"], "2.1.332")
        self.assertEqual(got["claude"]["command"], "curl -fsSL https://claude.ai/install.sh | bash")  # the official installers
        self.assertEqual(got["codex"]["command"], "curl -fsSL https://chatgpt.com/codex/install.sh | sh")
        self.assertEqual(got["claude"]["page"], "https://code.claude.com/docs/en/setup")
        self.assertEqual(self.post("/api/programs/install", {"id": "claude"}, h, csrf)[0], 409)  # here already
        self.assertEqual(self.post("/api/programs/install", {"id": "bash"}, h, csrf)[0], 409)
        # never the internet in a test: the installer's address is a setting, here a local file; only https or file
        self.assertEqual(cli("installer", "claude", "http://example.test/i.sh")[0], 1)
        self.assertEqual(cli("installer", "claude", "https://x.test/$(id).sh")[0], 1)
        inst = TMP / "installers"
        inst.mkdir(exist_ok=True)
        good, bad = inst / "claude.sh", inst / "bad.sh"
        good.write_text(f'mkdir -p "$HOME/.local/bin" && ln -sf {TMP / "fake-claude"} "$HOME/.local/bin/claude" && echo "Claude Code installed"\n')
        bad.write_text('echo "curl: (6) Could not resolve host: downloads.claude.ai" >&2; exit 6\n')
        link.rename(away)
        try:
            if shutil.which("claude", path=os.environ.get("PATH", "")) is not None:
                self.skipTest("a real claude is on this PC")
            got = progs()
            self.assertFalse(got["claude"]["found"])
            self.assertTrue(got["claude"]["can_install"])
            self.assertIsNone(got["claude"]["job"])  # nothing runs by itself
            # offline: one plain reason
            self.assertEqual(cli("installer", "claude", bad.as_uri())[0], 0)
            self.assertEqual(self.post("/api/programs/install", {"id": "claude"}, h, csrf)[0], 200)
            self.assertEqual((lambda j: (j["state"], j["why"]))(wait()), ("failed", "network"))
            self.assertFalse(progs()["claude"]["found"])
            # a missing installer file fails too, never "ok" with nothing installed
            self.assertEqual(cli("installer", "claude", (inst / "none.sh").as_uri())[0], 0)
            self.assertEqual(self.post("/api/programs/install", {"id": "claude"}, h, csrf)[0], 200)
            self.assertEqual(wait()["state"], "failed")
            # installed into the user's folder, found again with its version
            self.assertEqual(cli("installer", "claude", good.as_uri())[0], 0)
            self.assertIn(good.as_uri(), cli("programs")[1])
            self.assertEqual(self.post("/api/programs/install", {"id": "claude"}, h, csrf)[0], 200)
            self.assertEqual(wait()["state"], "ok")
            got = progs()["claude"]
            self.assertEqual((got["found"], got["path"], got["version"]), (True, str(local), "2.1.332"))
            audit = cli("audit", "500")[1]
            self.assertIn("program_install", audit)
            self.assertIn(good.as_uri(), audit)
            # Update: Claude's own `claude update`
            (TMP / "fake.log").write_text("")
            self.assertEqual(self.post("/api/programs/install", {"id": "claude", "update": True}, h, csrf)[0], 200)
            self.assertEqual(wait()["state"], "ok")
            self.assertIn({"update": True}, fake_log())
            self.assertIn("program_update", cli("audit", "50")[1])
        finally:
            local.unlink(missing_ok=True)
            away.rename(link)
            cli("installer", "claude", "https://claude.ai/install.sh")

    # Rule: CON-496
    def test_install_and_update_take_the_network_connection_that_is_on(self):
        h, csrf = self.login()
        call, _, _ = self.tunnel(google=[204, ""], claude=[405, ""], codex=[405, ""])
        office = json.loads(self.req("GET", "/api/network", h)[2])["profiles"][-1]["id"]
        seen, script = TMP / "route-codex", TMP / "route-codex.sh"
        script.write_text(f'printf \'%s|%s\' "$HTTPS_PROXY" "$NO_PROXY" > {seen}\n')
        self.addCleanup(cli, "installer", "codex", "https://chatgpt.com/codex/install.sh")
        self.assertEqual(cli("installer", "codex", script.as_uri())[0], 0)

        def update(program):
            self.assertEqual(self.post("/api/programs/install", {"id": program, "update": True}, h, csrf)[0], 200)
            for _ in range(100):
                job = json.loads(self.req("GET", "/api/programs", h)[2])[program]["job"]
                if job and job["state"] != "running":
                    return self.assertEqual(job["state"], "ok", job)
                time.sleep(0.1)
            self.fail("the update did not end")

        def routes():
            (TMP / "fake.log").write_text("")
            seen.unlink(missing_ok=True)
            update("claude")
            update("codex")
            claude = next(x for x in fake_log() if "update_route" in x)
            return (claude["update_route"], claude["update_direct"]), tuple(seen.read_text().split("|"))

        own = (ENV.get("HTTPS_PROXY"), ENV.get("NO_PROXY", ""))
        self.assertEqual(call("use", id="")[1]["mode"], "off")  # the first saved one starts on
        self.assertEqual(routes(), (own, (own[0] or "", own[1])))  # none on: as before
        self.assertEqual(call("use", id=office)[0], 200)
        self.addCleanup(call, "use", id="")
        for proxy, direct in routes():
            self.assertRegex(proxy or "", r"^http://127\.0\.0\.1:\d+$")
            self.assertIn(".dalanet.ir", direct.split(","))
            self.assertIn(".dalans.ir", direct.split(","))

    # Rule: CON-118
    def test_a_failed_program_update_says_a_short_reason(self):
        h, csrf = self.login()
        script = TMP / "why-codex.sh"
        self.addCleanup(cli, "installer", "codex", "https://chatgpt.com/codex/install.sh")
        self.assertEqual(cli("installer", "codex", script.as_uri())[0], 0)
        for line, why, what in (("TelemetrySafeError: Failed to fetch version: Request failed with status code 403", "refused", "403"),
                                ("curl: (22) The requested URL returned error: 502", "http", "502"),
                                ("cp: error writing: No space left on device", "disk", None),
                                ("curl: (28) Operation timed out after 30001 milliseconds", "network", None),
                                ("made-up words token=made-up-secret", "failed", "7")):
            script.write_text(f"echo '{line}' >&2; exit 7\n")
            self.assertEqual(self.post("/api/programs/install", {"id": "codex", "update": True}, h, csrf)[0], 200)
            for _ in range(100):
                job = json.loads(self.req("GET", "/api/programs", h)[2])["codex"]["job"]
                if job["state"] != "running":
                    break
                time.sleep(0.1)
            self.assertEqual((job["state"], job["why"], job.get("what")), ("failed", why, what), line)
            self.assertNotIn("made-up", json.dumps(job))

    # Rule: CON-74
    def test_model_choice(self):
        h, csrf = self.login()
        state = lambda: json.loads(self.req("GET", "/api/state", h)[2])["models"]
        save = lambda body: self.post("/api/settings", body, h, csrf)
        m = state()
        self.assertIn("haiku", m["claude"])
        self.assertIn("ollama:fake-local", m["claude"])  # the fake Ollama of setUpClass
        self.assertEqual(m["off"], {"claude": [], "codex": []})
        try:
            # a model turned off: gone from the pickers, still in the full list; default stays
            status, st = save({"models_off": {"claude": ["haiku", "default"], "codex": []}})
            self.assertEqual(status, 200)
            m = st["models"]
            self.assertNotIn("haiku", m["claude"])
            self.assertIn("haiku", m["all"]["claude"])
            self.assertEqual(m["off"]["claude"], ["haiku"])
            self.assertEqual(m["claude"][0], "default")
            # the local engine off: no ollama: model
            m = save({"engines_off": ["ollama"]})[1]["models"]
            self.assertFalse([x for x in m["claude"] if x.startswith("ollama:")])
            self.assertEqual(m["engines_off"], ["ollama"])
            # a custom model, and wrong names
            m = save({"claude_models": ["claude-custom-1"], "codex_models": ["gpt-custom"]})[1]["models"]
            self.assertIn("claude-custom-1", m["claude"])
            self.assertIn("gpt-custom", m["codex"])
            self.assertEqual(m["custom"], {"claude": ["claude-custom-1"], "codex": ["gpt-custom"]})
            for bad in ["-p", "two words", "", "x" * 81]:
                self.assertEqual(save({"claude_models": [bad]})[0], 400, bad)
            self.assertEqual(save({"engines_off": ["gemini"]})[0], 400)
            # the last engine stays on
            self.assertEqual(save({"engines_off": ["codex", "claude"]})[0], 400)
            save({"engines_off": ["codex"]})
            self.assertEqual(save({"engines_off": ["codex", "claude"]})[0], 400)
            m = save({"engines_off": ["claude"]})[1]["models"]  # Codex is installed and on: Claude may go off
            self.assertEqual(m["engines_off"], ["claude"])
            self.assertIn("models_off", cli("audit", "50")[1])
        finally:
            save({"models_off": {"claude": [], "codex": []}, "engines_off": [], "claude_models": [], "codex_models": ["gpt-5.6-sol", "gpt-5.6-astra", "gpt-5.6-luna"]})


class FakeDalan(http.server.BaseHTTPRequestHandler):
    """The few Dalan routes `dalan console setup` calls (SITE-24, SITE-29, SITE-31); anything else (the tunnel) hangs."""
    names = []

    def log_message(self, *a):
        pass

    def answer(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        # Said plainly: an HTTP/1.0 answer with no Connection header let .NET reuse a socket this server had closed
        # (now and then "premature EOF" on the next request).
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        if self.headers.get("Transfer-Encoding") == "chunked":  # .NET's JsonContent has no length
            data = b""
            while (size := int(self.rfile.readline().strip(), 16)) > 0:
                data += self.rfile.read(size)
                self.rfile.readline()
            self.rfile.readline()
        else:
            data = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        return json.loads(data or b"{}")

    def site(self, mode):
        name = FakeDalan.names[-1]
        return {"id": 7, "name": name, "url": f"https://{name}.sites.test", "online": False, "login_mode": mode}

    def do_POST(self):
        body = self.body()
        if self.path == "/api/sites":
            FakeDalan.names.append(body["name"])
            return self.answer(200, self.site("off"))
        if self.path == "/api/sites/passkeys/links":
            return self.answer(201, {"site": body["site"], "url": f"https://{body['site']}.sites.test/.dalan/passkey/register#t0k",
                                     "expires_at": "2030-01-01T00:00:00Z"})
        self.hang()

    def do_PUT(self):
        self.body()
        if self.path == "/api/sites/7/login":
            return self.answer(200, self.site("passkey"))
        self.hang()

    def do_GET(self):
        if self.path == "/api/sites/passkeys":
            return self.answer(200, {"passkeys": []})
        self.hang()

    def hang(self):
        time.sleep(20)
        self.answer(503, {"error": "busy", "message": "busy"})


class FakeTunnel(FakeDalan):
    """Dalan's half of the tunnel by long polling: what `ask` puts in goes to the agent, its answers come back by id."""

    def do_POST(self):
        body, t = self.body(), self.server.tunnel
        if self.path == "/api/tunnel/sessions":
            return self.answer(200, {"session": "s1", "sites": [{"name": "mypc", "url": t.url}], "max_body_mb": 10, "stream_chunk_kb": 64})
        with t.changed:
            wanted = body.get("id") in t.answers
            if wanted:
                t.answers[body["id"]].append(body)
                t.changed.notify_all()
        self.answer(200 if wanted else 410, {})  # 410: the visitor is gone, so the agent stops a stream

    def do_GET(self):
        if "/requests" not in self.path:
            return self.answer(404, {"error": "none", "message": "none"})  # no WebSocket here
        t = self.server.tunnel
        with t.changed:
            t.changed.wait_for(lambda: t.waiting, 1)
            now, t.waiting = t.waiting, []
        self.answer(200, {"requests": now})

    def do_DELETE(self):
        self.answer(200, {})


class ConsoleBehindDalan:
    """`dalan run` with this console as its console site, with Dalan's side here: `ask` is a visitor's request as the
    server sends it on, `direct` is another program of this same OS user on the console's port."""

    def __init__(self, name, url, **env):
        self.url, self.host = url, url.removeprefix("https://")
        self.changed, self.waiting, self.answers, self.last = threading.Condition(), [], {}, 0
        self.dalan = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FakeTunnel)
        self.dalan.tunnel = self
        threading.Thread(target=self.dalan.serve_forever, daemon=True).start()
        self.port, home = free_port(), TMP / name
        home.mkdir()
        (home / "dalan.json").write_text(json.dumps({"server": None, "key": "dalan_test", "sites": [{"name": "mypc", "port": self.port, "console": True}]}))
        self.env = {**ENV, "HOME": str(home), "DALAN_CONFIG": str(home / "dalan.json"), "DALAN_SERVER": f"http://127.0.0.1:{self.dalan.server_port}",
                    "NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost", **env}
        for args in (["auth", "dalan"], ["enable"], ["port", str(self.port)], ["url", url]):
            subprocess.run([*CMD, *args], env=self.env, capture_output=True, check=True)
        self.agent = subprocess.Popen([BIN, "run"], env=self.env, cwd=home, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        wait_port(self.port)
        # The port opens before `dalan` has read the console's `ready`; until then it answers 502 itself. Another host is
        # refused before the passkey check, so asking changes nothing.
        end = time.time() + 10
        while self.ask(host="evil.example")[0] == 502:
            if time.time() > end:
                raise AssertionError("dalan never heard that the console is ready")
            time.sleep(0.05)

    def close(self):
        self.agent.terminate()
        self.agent.wait(10)
        self.dalan.shutdown()

    def headers(self, host=None, at="now", more=None):
        """What the server adds to a visitor's request; at=None: the site is not behind the passkey any more (SITE-37)."""
        h = {"X-Forwarded-Host": host or self.host, "X-Forwarded-Proto": "https", **(more or {})}
        if at is not None:
            h["X-Dalan-Auth-Time"] = str(int(time.time())) if at == "now" else at
        return h

    def ask(self, method="GET", path="/", body=None, whole=True, **headers):
        with self.changed:
            self.last += 1
            i, self.answers[self.last] = self.last, []
            self.waiting.append({"id": i, "site": "mypc", "method": method, "path": path, "headers": {k: [v] for k, v in self.headers(**headers).items()},
                                 "body": None if body is None else base64.b64encode(body).decode()})
            self.changed.notify_all()
            got = self.answers[i]
            done = self.changed.wait_for(lambda: got and (not got[-1].get("more") or not whole and any(m.get("body") for m in got)), 30)
            del self.answers[i]
        if not done:
            raise AssertionError(f"no answer to {method} {path}")
        return got[0]["status"], {k.lower(): v[0] for k, v in got[0]["headers"].items()}, b"".join(base64.b64decode(m.get("body") or "") for m in got)

    def direct(self, method="GET", path="/", body=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        c.request(method, path, body=body, headers=self.headers(**headers))
        r = c.getresponse()
        try:
            return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read(4096)
        finally:
            c.close()


def wait_port(port):
    for _ in range(200):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            return
        except OSError:
            time.sleep(0.05)
    raise AssertionError(f"nothing listens on {port}")


class PasskeyPage(http.server.BaseHTTPRequestHandler):
    """The console's public address: a visitor with no login is sent to the passkey page (SITE-29)."""

    def log_message(self, *a):
        pass

    def do_HEAD(self):
        self.send_response(302)
        self.send_header("Location", "/.dalan/passkey?r=%2F")
        self.send_header("Content-Length", "0")
        self.end_headers()


class DalanPasskey(unittest.TestCase):
    """auth dalan: only the local agent, only for public_url's host, only after a passkey, and only while the site sends a
    visitor to the passkey page."""

    @classmethod
    def setUpClass(cls):
        crt, key = TMP / "public.crt", TMP / "public.key"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
                        "-keyout", str(key), "-out", str(crt)], check=True, capture_output=True, timeout=30)
        cls.public = http.server.ThreadingHTTPServer(("127.0.0.1", 0), PasskeyPage)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(crt, key)
        cls.public.socket = tls.wrap_socket(cls.public.socket, server_side=True)
        threading.Thread(target=cls.public.serve_forever, daemon=True).start()
        cls.console = ConsoleBehindDalan("behind-dalan", f"https://localhost:{cls.public.server_port}", SSL_CERT_FILE=str(crt))

    @classmethod
    def tearDownClass(cls):
        cls.console.close()
        cls.public.shutdown()

    def login(self):
        status, h, body = self.console.ask()
        self.assertEqual(status, 200, body[:300])
        cookie = {"Cookie": h["set-cookie"].split(";")[0]}
        status, _, body = self.console.ask(path="/api/state", more=cookie)
        self.assertEqual(status, 200, body[:300])
        return {**cookie, "X-CSRF": json.loads(body)["csrf"], "Origin": self.console.url}

    def every_kind(self, h):
        """One request of every kind the page makes: (method, path, body, whole, headers)."""
        return [("GET", "/", None, True, {}), ("GET", "/static/app.css", None, True, {}), ("GET", "/manifest.webmanifest", None, True, {}),
                ("GET", "/api/state", None, True, h), ("GET", "/api/folders", None, True, h), ("GET", "/api/speech", None, True, h), ("GET", "/sse/chat?sid=" + SID_OUT, None, False, h),
                ("POST", "/api/settings", b"{}", True, h),
                ("POST", "/api/upload?name=p.png", b"\x89PNG\r\n\x1a\n" + b"\0" * 64, True, h)]

    def refused(self, answer, why):
        status, _, body = answer
        self.assertEqual((status, why in body.decode(errors="replace")), (401, True), body[:300])

    # Rule: CON-26 CON-29 CON-467 CON-490
    def test_the_owner_with_the_passkey_uses_everything(self):
        h = self.login()
        for method, path, body, whole, more in self.every_kind(h):
            with self.subTest(path=path):
                status, _, got = self.console.ask(method, path, body, whole, more=more)
                self.assertEqual(status, 200, got[:300])

    # Rule: CON-85
    def test_a_program_of_the_same_user_without_the_agents_proof_is_refused(self):
        h = self.login()
        for method, path, body, _, more in self.every_kind(h):
            with self.subTest(path=path):
                self.refused(self.console.direct(method, path, body, more=more), "not from the local Dalan agent")
        self.refused(self.console.direct(more={"X-Tunnel-Proof": "0" * 64}), "not from the local Dalan agent")

    # Rule: CON-85
    def test_a_visitors_own_proof_is_replaced(self):
        self.assertEqual(self.console.ask(more={"X-Tunnel-Proof": "guess"})[0], 200)

    # Rule: CON-467
    def test_the_next_request_after_passkey_off_is_refused(self):
        h = self.login()  # a good cookie, and the public address said "passkey" a moment ago
        for method, path, body, whole, more in self.every_kind(h):
            with self.subTest(path=path):
                self.refused(self.console.ask(method, path, body, whole, at=None, more=more), "passkey")
        for bad in ("", "0", "-5", "yes", "1.5"):
            with self.subTest(time=bad):
                self.refused(self.console.ask(at=bad), "passkey")

    # Rule: CON-26
    def test_another_host_is_refused(self):
        self.refused(self.console.ask(host="evil.example"), "not forwarded by Dalan")

    # Rule: CON-26
    def test_an_address_that_does_not_answer_refuses_everything(self):
        console = ConsoleBehindDalan("no-answer", "https://console.invalid")
        try:
            self.refused(console.ask(), "not behind Dalan's passkey")
        finally:
            console.close()

    # Rule: CON-85
    def test_a_console_run_by_hand_refuses_everything(self):
        env = {**self.console.env, "DALAN_CONSOLE_HOME": str(TMP / "by-hand")}
        port = free_port()
        for args in (["auth", "dalan"], ["enable"], ["port", str(port)], ["url", self.console.url]):
            subprocess.run([*CMD, *args], env=env, capture_output=True, check=True)
        srv = subprocess.Popen([*CMD, "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            wait_port(port)
            c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
            c.request("GET", "/", headers=self.console.headers())
            r = c.getresponse()
            self.refused((r.status, {}, r.read()), "not from the local Dalan agent")
        finally:
            srv.terminate()
            srv.wait(10)


class PortFirst(unittest.TestCase):
    """A second console on the same folder and port changes nothing of the first one's."""

    # Rule: CON-469
    def test_a_second_console_never_removes_the_files_of_a_running_one(self):
        env, port = {**ENV, "DALAN_CONSOLE_HOME": str(TMP / "port-first")}, free_port()
        for args in (["init"], ["enable"], ["port", str(port)]):
            subprocess.run([*CMD, *args], env=env, capture_output=True, check=True)
        first = subprocess.Popen([*CMD, "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            wait_port(port)
            live = TMP / "port-first" / "runtime" / "settings-live.json"  # what a running Claude reads (its account's token)
            live.parent.mkdir(exist_ok=True)
            live.write_text("{}")
            second = subprocess.run([*CMD, "serve"], env=env, capture_output=True, text=True, timeout=30)
            self.assertEqual(second.returncode, 2, second.stdout + second.stderr)
            self.assertIn("cannot listen", second.stderr)
            self.assertTrue(live.exists(), "the second console removed a live file")
        finally:
            first.terminate()
            first.wait(10)
        # Its own old files go once it has the port.
        third = subprocess.Popen([*CMD, "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            wait_port(port)
            for _ in range(100):
                if not live.exists():
                    break
                time.sleep(0.05)
            self.assertFalse(live.exists())
        finally:
            third.terminate()
            third.wait(10)


class Setup(unittest.TestCase):
    """`dalan console setup` against a fake Dalan, then `dalan run` serving this console (CON-468)."""

    @classmethod
    def setUpClass(cls):
        cls.dalan = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FakeDalan)
        threading.Thread(target=cls.dalan.serve_forever, daemon=True).start()
        cls.project = TMP / "setup" / "myapp"
        cls.project.mkdir(parents=True)
        cls.config = TMP / "setup" / "dalan.json"
        cls.config.write_text(json.dumps({"server": None, "key": "dalan_test", "sites": [{"name": "shop", "port": 3000}]}))
        cls.port = free_port()
        cls.env = {**ENV, "DALAN_CONSOLE_HOME": str(TMP / "setup-console"), "DALAN_CONFIG": str(cls.config),
                   "DALAN_SERVER": f"http://127.0.0.1:{cls.dalan.server_port}", "NO_PROXY": "127.0.0.1,localhost",
                   "no_proxy": "127.0.0.1,localhost"}
        subprocess.run([*CMD, "port", str(cls.port)], env=cls.env, capture_output=True, check=True)

    @classmethod
    def tearDownClass(cls):
        cls.dalan.shutdown()

    def run_cli(self, *args):
        r = subprocess.run([BIN, *args], env=self.env, cwd=self.project, capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def console_cli(self, *args):
        return subprocess.run([*CMD, *args], env=self.env, capture_output=True, text=True, timeout=60, check=True).stdout

    # Rule: CON-468
    def test_1_setup_sets_up_once_and_keeps_the_site(self):
        code, out = self.run_cli("console", "setup")
        self.assertEqual(code, 1)
        self.assertIn("--name", out)
        code, out = self.run_cli("console", "setup", "--name", "MyPC", "--no-service")
        self.assertEqual(code, 0, out)
        self.assertIn("https://mypc.sites.test", out)
        self.assertIn("https://mypc.sites.test/.dalan/passkey/register#t0k", out)
        self.assertIn('Project "myapp"', out)
        info = json.loads(self.console_cli("info", "--json"))
        self.assertEqual((info["enabled"], info["url"]), (True, "https://mypc.sites.test"))
        self.assertIn(f"myapp: {self.project}", self.console_cli("projects"))
        sites = json.loads(self.config.read_text())["sites"]
        self.assertEqual([(s["name"], s["port"], s.get("console")) for s in sites], [("shop", 3000, None), ("mypc", self.port, True)])
        code, out = self.run_cli("console", "setup", "--no-service")
        self.assertEqual(code, 0, out)
        self.assertEqual(FakeDalan.names, ["mypc", "mypc"])
        self.assertNotIn('Project "', out)

    # Rule: CON-468
    def test_2_the_agent_serves_the_console_site(self):
        agent = subprocess.Popen([BIN, "run"], env=self.env, cwd=self.project, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
                    break
                except OSError:
                    time.sleep(0.1)
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
            c.request("GET", "/", headers={"X-Forwarded-Host": "mypc.sites.test"})
            r = c.getresponse()
            self.assertEqual(r.status, 401)
            self.assertIn("not from the local Dalan agent", json.loads(r.read())["error"])  # CON-85: it answers, but only its agent gets in
        finally:
            agent.terminate()
            agent.wait(10)


if __name__ == "__main__":
    unittest.main()
