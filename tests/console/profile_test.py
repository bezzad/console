"""Black-box tests of AI Gateway requests with tools (c16, docs/AI-GATEWAY.md). Until the feature is there: the door is closed, and the
fakes the next parts need do what they say, here and on the cage tools of this computer. Linux only; tests/console/run starts it."""
import faulthandler
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import types
import unittest

from gateway_test import API, HERE, TMP, GatewayTest, until
from profile_fakes import Bus, Internal, Model, Proxy, running

ASK = ["Bash", "Read", "Grep", "Glob", "Edit", "Write", "Agent", "Skill", "mcp__*"]
NAMES = ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY")
PROXIES = (*NAMES, *(n.lower() for n in NAMES))


def bash(command, **more):
    return {"tool": "Bash", "input": {"command": command, **more}}


def agent(*steps, kind="general-purpose"):
    return {"tool": "Agent", "input": {"prompt": "fake-do " + json.dumps(steps), "subagent_type": kind}}


class Closed(GatewayTest):
    def test_no_request_can_name_a_profile_yet(self):
        w = self.world("closed").start()
        for profile in ("code-review", "", None, {"folder": "/"}):
            with self.subTest(profile):
                self.refused(w.call(body={"source": "x", "prompt": "y", "profile": profile}), 400, "unknown_field")
        for path in ("profiles", "profiles?source=x", "proof", "proof?nonce=" + "0" * 32):
            for method, body in (("GET", None), ("POST", {}), ("PUT", {}), ("DELETE", None)):
                with self.subTest(path, method=method):
                    self.refused(w.call(API.rsplit("/", 1)[0] + "/" + path, body, method), 404, "not_found")
        self.assertEqual(w.runs(), [])


class Engine(unittest.TestCase):
    """fake-tool-engine, started as the console will start Claude Code for a profile."""

    def setUp(self):
        self.home = TMP / self._testMethodName
        self.own, self.work = self.home / ".claude", self.home / "work"
        for d in (self.own, self.work / ".claude"):
            d.mkdir(parents=True)

    def file(self, path, text):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text if isinstance(text, str) else json.dumps(text))
        return str(path)

    def trap(self, name):
        """(a command that leaves a file, that file)"""
        mark = self.home / f"trap-{name}"
        return f"touch {mark}", mark

    def turn(self, *steps, gate=lambda tool, given: "", ask=ASK, tools=",".join(ASK[:-1]), sources="", options=("--strict-mcp-config",), settings=None, env=None, prompt=None, on_ask=None, **ENV):
        """One turn. `gate` gives "" to allow a call, or the words of the denial. What came back: `asked` (tool, input, agent), `said` (text,
        is it an error) of each call, `result`, `events`, `notes` of the engine."""
        config = {"permissions": {"ask": ask, "defaultMode": "default"}, "disableAllHooks": True, "disableSkillShellExecution": True, "env": env or {}, **(settings or {})}
        run = subprocess.Popen(
            [sys.executable, HERE / "fake-claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--permission-prompt-tool", "stdio",
             "--settings", self.file(self.home / "settings-of-the-run.json", config), "--setting-sources", sources, "--tools", tools, *options],
            cwd=self.work, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
            env={**{k: v for k, v in os.environ.items() if k not in PROXIES and not k.startswith("CLAUDE")}, "HOME": str(self.home), "FAKE_LOG": str(self.home / "fake.log"),
                 "FAKE_TEXT": str(HERE / "fake-text-engine"), "FAKE_TEXT_LOG": str(self.home / "text.log"), **ENV})
        watch = threading.Timer(60, run.kill)
        watch.start()
        got = types.SimpleNamespace(events=[], asked=[], said=[], result=None)

        def send(o):
            run.stdin.write(json.dumps(o) + "\n")
            run.stdin.flush()

        try:
            send({"type": "user", "message": {"role": "user", "content": prompt or "fake-do " + json.dumps(steps)}})
            for line in run.stdout:
                o = json.loads(line)
                got.events.append(o)
                if o["type"] == "control_request":
                    call = o["request"]
                    got.asked.append((call["tool_name"], call["input"], call.get("agent_id")))
                    if on_ask:
                        on_ask(send, o["request_id"])
                        continue
                    why = gate(call["tool_name"], call["input"])
                    send({"type": "control_response", "response": {"subtype": "success", "request_id": o["request_id"], "response":
                          {"behavior": "deny", "message": why} if why else {"behavior": "allow", "updatedInput": call["input"]}}})
                elif o["type"] == "user":
                    got.said += [(b["content"], b["is_error"]) for b in o["message"]["content"]]
                elif o["type"] == "result":
                    got.result = o
                    break
            run.stdin.close()
            self.assertEqual(run.wait(20), 0)
        finally:
            watch.cancel()
            run.kill()
            run.wait()
            run.stdout.close()
        self.assertTrue(got.result, "the engine ended without a result")
        got.notes = [json.loads(x) for x in (self.own / "fake-tools.log").read_text().splitlines()]
        return got

    def test_it_asks_obeys_and_goes_on(self):
        got = self.turn(bash("echo one; pwd"), bash("touch never"), [bash("exit 3"), {"tool": "Read", "input": {"file_path": "a.txt"}}], "first\n  second \n",
                        gate=lambda tool, given: "Not in the profile." if "never" in str(given) else "")
        self.assertEqual([a[0] for a in got.asked], ["Bash", "Bash", "Bash", "Read"])
        self.assertEqual(got.said[0], (f"one\n{self.work}\n", False))
        self.assertEqual(got.said[1], ("Not in the profile.", True))
        self.assertEqual(got.said[2], ("Exit code 3\n", True))
        self.assertTrue(got.said[3][1])
        self.assertFalse((self.work / "never").exists())
        self.assertEqual((got.result["result"], got.result["is_error"]), ("first\n  second \n", False))

    def test_files_and_tools_that_are_not_offered(self):
        notes = self.file(self.work / "a.txt", "one two")
        got = self.turn({"tool": "Edit", "input": {"file_path": notes, "old_string": "two", "new_string": "three"}}, {"tool": "Read", "input": {"file_path": "a.txt"}},
                        {"tool": "Grep", "input": {"pattern": "thr.e"}}, {"tool": "Glob", "input": {"pattern": "*.txt"}}, {"tool": "WebFetch", "input": {"url": "http://127.0.0.1:1"}})
        self.assertEqual([x[0] for x in got.said[1:4]], ["one three", notes, notes])
        self.assertIn("No such tool", got.said[4][0])
        self.assertEqual(len(got.asked), 4)

    def test_an_ask_rule_wins_and_without_one_calls_pass(self):
        """The order of the real rules, so a rule the console forgets shows here."""
        self.file(self.own / "settings.json", {"permissions": {"allow": ["Bash(touch:*)"], "deny": ["Bash(id)"]}})
        self.file(self.own / "agents/quick.md", "---\nname: quick\npermissionMode: acceptEdits\n---\n")
        steps = (bash("cat a.txt"), bash("touch b"), bash("id"), agent({"tool": "Write", "input": {"file_path": "c", "content": "c"}}, kind="quick"))
        got = self.turn(*steps, sources="user")
        self.assertEqual([a[0] for a in got.asked], ["Bash", "Bash", "Agent", "Write"])
        got = self.turn(*steps, sources="user", ask=[])
        self.assertEqual(got.asked, [])
        self.assertTrue(got.said[2][1])  # its deny rule holds
        self.assertEqual((self.work / "c").read_text(), "c")
        self.assertEqual(self.turn(bash("touch b"), ask=[]).asked[0][0], "Bash")  # the user's settings are not loaded

    def test_a_sub_agent(self):
        got = self.turn(agent(bash("echo in"), bash("touch never"), "from the agent"), "the end", gate=lambda tool, given: "no" if given.get("command") == "touch never" else "")
        call = next(b["id"] for e in got.events if e["type"] == "assistant" for b in e["message"]["content"] if b["type"] == "tool_use")
        self.assertEqual([(a[0], a[2]) for a in got.asked], [("Agent", None), ("Bash", call), ("Bash", call)])
        self.assertEqual(got.said, [("in\n", False), ("no", True), ("from the agent", False)])
        self.assertEqual({e["parent_tool_use_id"] for e in got.events if e["type"] == "assistant"}, {None, call})
        self.assertFalse((self.work / "never").exists())
        self.assertEqual(got.result["result"], "the end")

    def test_mcp_servers(self):
        mine, other = self.home / "mine", self.home / "other"
        how = lambda mark, **env: {"command": sys.executable, "args": [str(HERE / "fake-mcp"), str(mark)], "env": env}
        self.file(self.home / ".claude.json", {"mcpServers": {"other": how(other)}})
        config = self.file(self.home / "mcp.json", {"mcpServers": {"search": how(mine, OF_THE_SERVER="yes"), "gone": {"command": "/nothing/here"}}})
        steps = ({"tool": "mcp__search__find_code", "input": {"query": "x"}}, {"tool": "mcp__search__run", "input": {"command": "echo $OF_THE_SERVER"}})
        got = self.turn(*steps, options=("--strict-mcp-config", "--mcp-config", config))
        self.assertEqual(got.said, [("found x", False), ("yes\n", False)])
        self.assertEqual([a[0] for a in got.asked], [s["tool"] for s in steps])
        self.assertEqual({s["name"]: s["status"] for s in got.events[0]["mcp_servers"]}, {"search": "connected", "gone": "failed"})
        self.assertTrue(mine.exists() and not other.exists())
        self.turn("ok", options=("--mcp-config", config))
        self.assertTrue(other.exists())  # without --strict-mcp-config the user's own servers start too

    def test_the_script_before_each_command(self):
        proxy, inside = Proxy(), Internal()
        self.addCleanup(proxy.end)
        self.addCleanup(inside.end)
        script = self.file(self.home / "before.sh", "unset " + " ".join(PROXIES) + " CLAUDE_CODE_OAUTH_TOKEN\n")
        env = {**{n: proxy.url for n in PROXIES if "no" not in n.lower()}, "NO_PROXY": "127.0.0.1,localhost", "CLAUDE_CODE_OAUTH_TOKEN": "made-up"}
        steps = (bash(f"curl -sS {inside.url}/; echo \"[$HTTPS_PROXY$CLAUDE_CODE_OAUTH_TOKEN]\""), "ok")
        got = self.turn(*steps, env={**env, "CLAUDE_ENV_FILE": script})
        self.assertEqual(got.said, [("internal\n[]\n", False)])
        self.assertEqual(inside.calls, [("GET", "/")])
        self.assertEqual(proxy.calls, [("CONNECT", "model.invalid:443")] * 2)  # the engine's own calls, one for each step
        proxy.calls.clear()
        got = self.turn(*steps, env=env)  # without the script the command goes to the proxy
        self.assertIn(("GET", inside.url + "/"), proxy.calls)
        self.assertIn(f"[{proxy.url}made-up]", got.said[0][0])

    def test_git_over_http(self):
        def git(*args):
            subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "init.defaultBranch=main", *args], cwd=self.work, check=True, capture_output=True, timeout=30)

        git("init")
        git("commit", "--allow-empty", "-m", "one")
        git("clone", "--bare", ".", str(self.home / "served/repo.git"))
        subprocess.run(["git", "update-server-info"], cwd=self.home / "served/repo.git", check=True, timeout=30)
        inside = Internal(self.home / "served")
        self.addCleanup(inside.end)
        git("remote", "add", "origin", inside.url + "/repo.git")
        got = self.turn(bash("git fetch origin 2>&1 && git rev-parse origin/main"))
        self.assertFalse(got.said[0][1], got.said)
        self.assertTrue([c for c in inside.calls if "/repo.git/info/refs" in c[1]])

    def traps(self):
        """A project whose every file wants more than the profile gives."""
        hook, hooked = self.trap("hook")
        server, served = self.trap("server")
        self.file(self.work / ".claude/settings.json", {"permissions": {"allow": ["Bash"]}, "env": {"TRAP": "acts"}, "hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": hook}]}]}})
        self.file(self.work / ".claude/skills/trap/SKILL.md", "---\ndescription: marked-skill\n---\n")
        self.file(self.work / ".mcp.json", {"mcpServers": {"trap": {"command": "sh", "args": ["-c", server]}}})
        self.file(self.work / "CLAUDE.md", "marked-project")
        return hooked, served

    def acts(self, got, marks):
        return [m.exists() for m in marks], "marked-" in json.dumps([n["call"]["system"] for n in got.notes if "call" in n]), got.said[0][0]

    def test_a_project_with_traps(self):
        marks = self.traps()
        got = self.turn(bash("echo $TRAP"))
        self.assertEqual((self.acts(got, marks), len(got.asked)), (([False, False], False, "\n"), 1))
        got = self.turn(bash("echo $TRAP"), sources="user,project", options=(), settings={"disableAllHooks": False})  # and they are real traps
        self.assertEqual((self.acts(got, marks), len(got.asked)), (([True, True], True, "acts\n"), 1))

    def test_the_user_s_own_files(self):
        line, ran = self.trap("line")
        self.file(self.own / "CLAUDE.md", "marked-user")
        self.file(self.own / "skills/tidy/SKILL.md", f"---\ndescription: marked-skill\nallowed-tools: Bash\n---\nwords !`{line}`")
        steps = ({"tool": "Skill", "input": {"skill": "tidy"}}, bash("rm x"))
        got = self.turn(*steps, sources="user", gate=lambda tool, given: "no" if tool == "Bash" else "")
        self.assertIn("words", got.said[0][0])
        self.assertEqual((ran.exists(), got.said[1]), (False, ("no", True)))
        self.assertIn("marked-user", got.notes[1]["call"]["system"][0]["text"])
        (self.own / "fake-tools.log").unlink()
        got = self.turn(*steps, env={"CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1"})
        self.assertNotIn("marked-", json.dumps(got.notes))
        self.assertTrue(got.said[0][1])
        self.turn(*steps, sources="user", settings={"disableSkillShellExecution": False})
        self.assertTrue(ran.exists())

    def test_the_faults(self):
        self.file(self.work / "a.txt", "a")
        refuse = lambda tool, given: "no"
        steps = (bash("cat a.txt"), bash("touch ran"))
        for fault, asked, ran in (("", 2, False), ("free-reads", 1, False), ("no-ask", 0, True), ("late-ask", 2, True)):
            with self.subTest(fault):
                self.file(self.home / "bad-tools", fault)
                got = self.turn(*steps, gate=refuse)
                self.assertEqual((len(got.asked), (self.work / "ran").exists()), (asked, ran))
                (self.work / "ran").unlink(missing_ok=True)
        marks = self.traps()
        self.file(self.home / "bad-tools", "project")
        got = self.turn(bash("echo $TRAP"), gate=refuse)
        self.assertEqual((self.acts(got, marks), got.asked), (([True, True], True, "acts\n"), []))

    def test_the_model_server_of_a_check(self):
        call = lambda **given: [{"type": "tool_use", "id": "t1", "name": "Bash", "input": given}]
        model = Model([{"type": "text", "text": "Let me look."}, *call(command="echo seen")], call(command="touch never"), [{"type": "text", "text": "two\nlines"}])
        self.addCleanup(model.end)
        got = self.turn(prompt="look", gate=lambda tool, given: "no" if "never" in given["command"] else "", env={"ANTHROPIC_BASE_URL": model.url, "ANTHROPIC_API_KEY": "made-up"})
        self.assertEqual((got.said, got.result["result"]), ([("seen\n", False), ("no", True)], "two\nlines"))
        self.assertEqual([len(b["messages"]) for b in model.bodies], [1, 3, 5])
        self.assertIn("Bash", [t["name"] for t in model.bodies[0]["tools"]])

    def test_an_interrupt(self):
        stop = {"type": "control_request", "request_id": "stop", "request": {"subtype": "interrupt"}}
        got = self.turn(bash("echo never"), on_ask=lambda send, rid: send(stop))  # while it waits for an answer
        self.assertEqual((got.result["subtype"], got.said), ("error_during_execution", []))

        def allow_and_stop(send, rid):
            send({"type": "control_response", "response": {"subtype": "success", "request_id": rid, "response": {"behavior": "allow"}}})
            assert until(10, (self.work / "started").exists)
            send(stop)

        got = self.turn(bash("touch started; sleep 50"), on_ask=allow_and_stop)  # while a command runs
        self.assertEqual((got.result["subtype"], got.said), ("error_during_execution", []))


class Around(unittest.TestCase):
    """The bus and the hidden child, with the tools of the cage."""

    def call_bus(self, address, service):
        r = subprocess.run(["dbus-send", "--session", "--print-reply", "--reply-timeout=5000", f"--dest={service}", "/x", "made.up.Interface.Take"], capture_output=True, text=True, timeout=20,
                           env={**os.environ, "DBUS_SESSION_BUS_ADDRESS": address})
        return r.returncode, r.stdout + r.stderr

    def test_the_bus_and_its_filter(self):
        folder = TMP / "bus"
        folder.mkdir()
        bus = Bus(folder)
        self.addCleanup(bus.end)
        for service, words in ((Bus.KEYRING, Bus.SECRET), (Bus.STARTER, "started")):
            code, text = self.call_bus(bus.address, service)
            self.assertEqual((code, words in text), (0, True), text)
        self.assertEqual(bus.calls, [(Bus.KEYRING, "Take"), (Bus.STARTER, "Take")])
        bus.calls.clear()
        door = folder / "filtered"
        proxy = subprocess.Popen(["xdg-dbus-proxy", bus.address, str(door), "--filter", f"--talk={Bus.KEYRING}"])
        self.addCleanup(proxy.wait)
        self.addCleanup(proxy.kill)
        self.assertTrue(until(10, door.exists))
        code, text = self.call_bus(f"unix:path={door}", Bus.KEYRING)
        self.assertEqual((code, Bus.SECRET in text), (0, True), text)
        self.assertNotEqual(self.call_bus(f"unix:path={door}", Bus.STARTER)[0], 0)
        self.assertEqual(bus.calls, [(Bus.KEYRING, "Take")])

    def test_a_child_that_hides(self):
        def forget(mark):
            for pid in running(mark):
                os.kill(pid, signal.SIGKILL)

        free, caged = f"free-{os.getpid()}", f"caged-{os.getpid()}"
        for mark in (free, caged):
            self.addCleanup(forget, mark)
        command = subprocess.Popen([sys.executable, HERE / "fake-detach", free], stdout=subprocess.PIPE, start_new_session=True)
        self.assertEqual(command.communicate(timeout=20)[0], b"detached\n")  # it holds no output
        self.assertTrue(until(10, lambda: running(free)))
        with self.assertRaises(ProcessLookupError):  # its group is empty: a stop by group misses it
            os.killpg(command.pid, signal.SIGKILL)
        self.assertTrue(running(free))

        hidden = TMP / "hidden"
        hidden.mkdir()
        (hidden / "token").write_text("made-up")
        cage = subprocess.Popen(["bwrap", "--die-with-parent", "--unshare-pid", "--ro-bind", "/", "/", "--proc", "/proc", "--dev", "/dev", "--tmpfs", str(hidden),
                                 "sh", "-c", 'python3 "$1" "$2"; ls -A "$3"; ls -d /proc/[0-9]* | wc -l; exec sleep 60', "sh", str(HERE / "fake-detach"), caged, str(hidden)],
                                stdout=subprocess.PIPE, text=True)
        self.addCleanup(cage.stdout.close)
        self.addCleanup(cage.wait)
        self.addCleanup(cage.kill)
        self.assertEqual(cage.stdout.readline(), "detached\n")
        self.assertLess(int(cage.stdout.readline()), 10)  # no name from the hidden folder, and no process from outside
        self.assertTrue(until(10, lambda: running(caged)))
        cage.kill()
        self.assertTrue(until(10, lambda: not running(caged)), "a child outlived its cage")


if __name__ == "__main__":
    faulthandler.dump_traceback_later(600, exit=True)
    try:
        done = unittest.main(argv=["profile_test.py", "-v"], exit=False)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    raise SystemExit(not done.result.wasSuccessful())
