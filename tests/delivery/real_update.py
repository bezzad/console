"""CI-08, CON-53, CON-472, CON-473: a published release updates itself to the next one, from GitHub, in an empty HOME: the
same press of "Check for update" as on the page. Run by the release workflow after it publishes.
Usage: real_update.py <file of this system> <version before> <new version>"""
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "contract"))
from normal_user import as_user  # CON-20

FILE, OLD, NEW = sys.argv[1:]
TMP = Path(tempfile.mkdtemp(prefix="console-update-")).resolve()
HOME = TMP / "home"
HOME.mkdir()
PROGRAM = TMP / ("console.exe" if FILE.endswith(".exe") else "console")
ENV = {k: v for k, v in os.environ.items() if not k.upper().startswith(("DALAN", "CLAUDE", "CODEX", "XDG_", "CONSOLE_", "GH_", "GITHUB_", "ACTIONS_"))}
ENV.update(HOME=str(HOME), DALAN_CONSOLE_HOME=str(HOME / "console"), DALAN_CONSOLE_CHATS=str(HOME / "chats"),
           DALAN_CONSOLE_FILES=str(HOME / "files"), DALAN_CONSOLE_UPLOADS=str(HOME / "uploads"), CLAUDE_PROJECTS=str(HOME / "projects"))
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]


def until(seconds, what, why):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        got = what()
        if got:
            return got
        time.sleep(0.5)
    raise SystemExit(f"FAIL: {why} in {seconds} s; log:\n{LOG.read_text(errors='replace')}")


def cli(*args):
    r = subprocess.run([str(PROGRAM), *args], env=ENV, cwd=HOME, capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout


def ask(path, method="GET", **headers):
    """(status, headers, body); (0, {}, b"") while nobody listens."""
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=30)
    try:
        c.request(method, path, body="{}" if method == "POST" else None, headers={k.replace("_", "-"): v for k, v in headers.items()})
        r = c.getresponse()
        return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read()
    except OSError:
        return 0, {}, b""
    except http.client.HTTPException:
        return 0, {}, b""
    finally:
        c.close()


def login():
    path = re.search(r"http://127\.0\.0\.1:\d+(/open\?t=\S+)", cli("open", "--no-open")).group(1)
    return ask(path)[1]["set-cookie"].split(";")[0]


def state(cookie):
    status, _, body = ask("/api/state", Cookie=cookie)
    return json.loads(body) if status == 200 else {}


LOG = TMP / "log"
address = f"https://github.com/bezzad/console/releases/download/v{OLD}/{FILE}"
urllib.request.urlretrieve(address, PROGRAM)
PROGRAM.chmod(0o755)
assert cli("version").strip() == f"console {OLD}"
cli("port", str(PORT))
with open(LOG, "wb") as log, as_user():
    run = subprocess.Popen([str(PROGRAM), "start"], env=ENV, cwd=HOME, stdin=subprocess.DEVNULL, stdout=log, stderr=log)
try:
    until(60, lambda: ask("/")[0], "the old console did not serve")
    cookie = login()
    now = state(cookie)
    assert (now["server_version"], now["can_update"]) == (OLD, True), now
    # GitHub serves the new "latest" a moment after it is published: press again until it is there.
    def pressed():
        status, _, body = ask("/api/update", "POST", Cookie=cookie, Origin=f"http://127.0.0.1:{PORT}", X_CSRF=now["csrf"], Content_Type="application/json")
        assert status == 200, (status, body)
        step = until(300, lambda: (lambda s: s if s.get("state") not in ("checking", "downloading", "verifying") else None)(json.loads(ask("/api/update", Cookie=cookie)[2] or b'{"state":"checking"}')), "no end of the update")
        print("update:", step, flush=True)
        if step["state"] in ("current", "failed"):
            time.sleep(10)
        return step if step["state"] == "ready" else None
    step = until(180, pressed, f"no update to {NEW}")
    assert (step["from"], step["to"]) == (OLD, NEW), step
    until(90, lambda: state(cookie).get("server_version") == NEW, "the new version did not serve")
    assert run.poll() is None, "the launcher ended"
    time.sleep(65)  # past the launcher's trial of 60 s: the new version stays
    assert state(login())["server_version"] == NEW
    text = LOG.read_text(errors="replace")
    assert f"Switching from {OLD} to {NEW}." in text and "Going back" not in text, text
finally:
    run.terminate()
    run.wait(30)
print(f"PASS CI-08 {FILE} {OLD} updated itself to {NEW}")
