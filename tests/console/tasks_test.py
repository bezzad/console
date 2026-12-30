"""c29, CON-574 to CON-595 on the server: the owner's tasks, their rewrite and their runs. The contract is
openspec/changes/c29-tasks/design.md. The real program, fake engines, fake accounts and temp folders only."""
import base64
import concurrent.futures
import json
import re
import shutil
import time
import unittest
import uuid

from gateway_test import TMP, GatewayTest, alive, listens, until

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
LOCKED = ("entry", "entry/edit", "entry/remove", "edit", "edit project", "prompt", "rewrite", "run")


def hand(title, worker, **more):
    """The main session gives a part of the run to a thread."""
    return "On it.\n[[console:thread]] " + json.dumps({"title": title, "task": "worker " + worker, "engine": "claude", "run": "RUN", **more})


def end(state="done", text="All of it is there", run="RUN"):
    """The main session's own word about the run."""
    return "Here it is.\n[[console:task]] " + json.dumps({"run": run, "state": state, "text": text})


def on(what, say="noted", **more):
    return {"on": what, "say": say, **more}


def done(title):
    return f'The thread "{title}" is done'


class Tasks(GatewayTest):
    n = 0

    def start(self, *turns, main=True, **settings):
        """A console with the project `work`; its main session plays `turns` (fake-claude, `lead`)."""
        self.main = str(uuid.uuid4())  # its own: the worlds of all tests live to the end, and one session has one place
        self.w = w = self.world(self._testMethodName.replace("test_", "task_")[:40])
        (w.home / "claude-auth").write_text("out")  # only the account a1 works
        w.start(on=False)
        self.post("/api/settings", default_account="a1", thread_engine="claude", thread_mode="default", resume_tick=1, route_cooldown=1, **settings)
        if main:
            self.lead(*turns)
        return w

    def lead(self, *turns, sid=None, cwd=None):
        w, cwd, sid = self.w, cwd or self.w.work, sid or self.main
        folder = w.home / "projects" / str(cwd).replace("/", "-")
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{sid}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in (
            {"type": "user", "cwd": str(cwd), "sessionId": sid, "message": {"role": "user", "content": "plan the work"}},
            {"type": "assistant", "cwd": str(cwd), "message": {"content": [{"type": "text", "text": "ready"}]}})))
        self.post("/api/projects/main", sid=sid)
        self.play(*turns, sid=sid)

    def play(self, *turns, sid=None):
        (self.w.home / "plays").mkdir(exist_ok=True)
        (self.w.home / f"plays/main-{sid or self.main}.json").write_text(json.dumps(turns))

    # ---- calls
    def post(self, path, **body):
        status, got = self.w.page(path, body)
        self.assertEqual(status, 200, (path, got))
        return got

    def ok(self, what, **body):
        got = self.post("/api/tasks/" + what, **body)
        return got.get("task", got)

    def no(self, status, code, what, **body):
        got = self.w.page("/api/tasks/" + what, body)
        self.assertEqual((got[0], got[1].get("code")), (status, code), (what, got))
        self.assertTrue(got[1]["error"])
        return got[1]

    def key(self, kind="e"):
        Tasks.n += 1
        return f"{kind}{Tasks.n:016x}"

    def add(self, text, files=(), task=None, **more):
        body = {"entry": self.key(), "text": text, "files": list(files), **({"task": task["id"]} if task else {"new": self.key("new-")}), **more}
        return self.ok("entry", **body)

    def get(self, task):
        status, got = self.w.page("/api/task?id=" + (task if isinstance(task, str) else task["id"]))
        self.assertEqual(status, 200, got)
        return got["task"]

    def list(self):
        status, got = self.w.page("/api/tasks")
        self.assertEqual(status, 200, got)
        return got["tasks"]

    def run_body(self, task, **more):
        t = self.get(task)
        return {"task": t["id"], "rev": t["rev"], "project": t["project"] or "work", "press": self.key("press-"), "confirm": True, **more}

    def go(self, task, **more):
        return self.ok("run", **self.run_body(task, **more))

    def upload(self, name, data):
        w = self.w
        status, _, text = w.ask("/api/upload?name=" + name, "POST", data, {"Cookie": w.cookie, "X-CSRF": w.csrf}, w.port)
        self.assertEqual(status, 200, text)
        return json.loads(text)["id"]

    def download(self, file):
        w = self.w
        return w.ask("/api/file?id=" + file, headers={"Cookie": w.cookie}, port=w.port)[::2]

    def wait(self, task, what, seconds=40):
        test = what if callable(what) else lambda t: t["state"] == what
        got = until(seconds, lambda: (t := self.get(task)) and test(t) and t)
        self.assertTrue(got, (self.get(task), self.heard()[-3:], self.w.log.read_text()[-800:]))
        return got

    def rewrite(self, task):
        t = self.get(task)
        self.assertTrue(self.ok("rewrite", task=t["id"], rev=t["rev"])["rewriting"])
        return self.wait(task, lambda t: not t["rewriting"])

    # ---- what the engines saw
    def rows(self, name="fake.log"):
        try:
            return [json.loads(x) for x in (self.w.home / name).read_text().splitlines()]
        except OSError:
            return []

    def heard(self, mark=""):
        """Every message an engine got from the console or the owner."""
        out = []
        for x in self.rows():
            c = (x.get("message") or {}).get("content", "")
            c = c if isinstance(c, str) else "\n".join(b.get("text", "") for b in c)
            if c and mark in c:
                out.append(c)
        return out

    def sent(self, mark):
        """The runs' messages with these words of a task."""
        return [x for x in self.heard(mark) if x.startswith("[Console task] ")]

    def engines(self):
        return [x["argv"] for x in self.rows() if "argv" in x] + [x["argv"] for x in self.rows("codex.log") if "prompt" in x]

    def threads(self, sid=None):
        return {t["title"]: t for t in self.w.page("/api/threads?sid=" + (sid or self.main))[1]["threads"]}

    def chat(self, sid=None):
        c = self.w.chat(sid=sid or self.main, engine="claude", account="a1")
        self.addCleanup(c.close)
        c.until(lambda e: e.get("t") == "state")
        return c

    def say(self, chat, text):
        chat.send(t="send", id=self.key("m"), text=text)

    def again(self, kill=True):
        self.w.end(kill=kill)
        self.w.start(on=False)

    # ---- the fakes: green without any code of the tasks
    def test_the_fake_main_session_plays_its_turns(self):
        self.start(on("marked-go", hand("Part", "part")), on(done("Part"), end()))
        c = self.chat()
        self.say(c, "[Console task] r0123456789abcdef marked-go")
        self.assertTrue(until(30, lambda: self.heard(done("Part"))), (self.heard(), self.threads()))
        self.assertEqual(self.threads()["Part"]["state"], "done")
        self.assertTrue(until(10, lambda: json.loads((self.w.home / f"plays/main-{self.main}.json").read_text()) == []))
        c.until(lambda e: "Here it is." in json.dumps(e))
        self.assertEqual((self.w.home / f"plays/main-{self.main}.run").read_text(), "r0123456789abcdef")

    # ---- the tasks
    # Rule: CON-575
    def test_a_task_is_there_after_a_kill(self):
        self.start(main=False)
        t = self.add("marked-one", title="My title", project="work")
        t = self.add("marked-two", task=t)
        self.post("/api/settings", thread_idle=900)  # another change of the store
        before = self.get(t)
        self.assertRegex(before["id"], r"^w[0-9a-f]{16}$")
        self.assertEqual((before["title"], before["project"], before["state"], before["archived"], [e["text"] for e in before["entries"]]),
                         ("My title", "work", "open", False, ["marked-one", "marked-two"]))
        self.again()
        self.assertEqual(self.get(t), before)
        self.assertEqual([x["id"] for x in self.list()], [t["id"]])
        self.assertNotIn(b"marked-one", b"".join(p.read_bytes() for p in self.w.console.rglob("*") if p.is_file()))  # sealed

    # Rule: CON-575
    def test_a_title_comes_from_the_text_until_the_owner_writes_one(self):
        self.start(main=False)
        t = self.add("Fix the login page\nand the rest of it")
        self.assertEqual(t["title"], "Fix the login page")
        t = self.ok("edit", task=t["id"], rev=t["rev"], title="Mine")
        t = self.ok("entry/edit", task=t["id"], rev=t["rev"], entry=t["entries"][0]["id"], text="Another start", files=[])
        self.assertEqual(t["title"], "Mine")
        t = self.ok("edit", task=t["id"], rev=t["rev"], title="")
        self.assertEqual(t["title"], "Another start")
        self.assertEqual(self.add("", [self.upload("plan.txt", b"x")])["title"], "plan.txt")

    # Rule: CON-576
    def test_content_is_only_kept(self):
        self.start()
        sessions = len(self.w.sessions())
        t = self.add("marked-one", project="work")
        t = self.add("marked-two", task=t, voice=True)
        t = self.ok("entry/edit", task=t["id"], rev=t["rev"], entry=t["entries"][0]["id"], text="marked-three", files=[])
        t = self.add("marked-four", task=t)
        t = self.ok("entry/remove", task=t["id"], rev=t["rev"], entry=t["entries"][2]["id"])
        self.assertEqual([(e["text"], e["voice"]) for e in t["entries"]], [("marked-three", False), ("marked-two", True)])
        time.sleep(3)
        self.assertEqual((self.engines(), self.w.runs("marked-"), self.heard(), len(self.w.sessions())), ([], [], [], sessions))
        self.no(400, "bad", "entry", entry=self.key(), new=self.key("new-"), text="  ", files=[])

    # Rule: CON-576
    def test_the_same_send_twice_is_one_entry(self):
        self.start(main=False)
        body = {"new": "new-of-this-page", "entry": self.key(), "text": "once", "files": []}
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            got = list(pool.map(lambda _: self.w.page("/api/tasks/entry", body), range(6)))
        self.assertEqual([s for s, _ in got], [200] * 6, got)
        self.assertEqual(len({g["task"]["id"] for _, g in got}), 1)
        self.assertEqual([[e["text"] for e in self.get(x["id"])["entries"]] for x in self.list()], [["once"]])
        # two devices add at the same time: both stay
        t = self.list()[0]
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            list(pool.map(lambda x: self.add(x, task=t), ("phone", "computer")))
        self.assertEqual(sorted(e["text"] for e in self.get(t)["entries"]), ["computer", "once", "phone"])

    # Rule: CON-577
    # Rule: CON-381
    def test_a_file_of_a_task_is_not_cleaned_up(self):
        w = self.start(main=False)
        loose, plan, photo = self.upload("loose.txt", b"loose"), self.upload("plan.txt", b"marked-plan"), self.upload("p.png", PNG)
        t = self.add("with files", [plan, photo])
        self.assertEqual([(f["n"], f["id"], f["name"], f["size"], f["kind"]) for f in t["entries"][0]["files"]],
                         [(1, plan, "plan.txt", 11, "file"), (2, photo, "p.png", len(PNG), "image")])
        w.end()
        for f in (loose, plan, photo):  # all are ten days old
            meta = w.console / "files" / f"{f}.json"
            meta.write_text(json.dumps({**json.loads(meta.read_text()), "at": time.time() - 10 * 86400}))
        w.start(on=False)
        self.post("/api/settings", files_keep_days=1)
        self.upload("new.txt", b"n")  # the store cleans up
        self.assertEqual(self.download(loose)[0], 404)
        self.assertEqual(self.download(plan), (200, "marked-plan"))
        # numbers never move: a removed file leaves a gap
        t = self.ok("entry/edit", task=t["id"], rev=self.get(t)["rev"], entry=t["entries"][0]["id"], text="with files", files=[photo, self.upload("c.txt", b"c")])
        self.assertEqual([(f["n"], f["name"]) for f in t["entries"][0]["files"]], [(2, "p.png"), (3, "c.txt")])
        self.assertEqual(self.download(plan)[0], 404)
        self.assertEqual(self.ok("remove", task=t["id"], rev=t["rev"]), {"ok": True})
        self.assertEqual(self.download(photo)[0], 404)

    # Rule: CON-577
    def test_a_file_is_of_one_task(self):
        self.start(main=False, task_files_max=2)
        a, b, c = (self.upload(n + ".txt", n.encode()) for n in "abc")
        first = self.add("first", [a, b])
        second = self.add("second", [c])
        for bad in (a, "0123456789abcdef", "../../etc/passwd"):
            self.no(400, "bad_file", "entry", task=second["id"], entry=self.key(), text="x", files=[bad])
        self.no(400, "too_many", "entry", task=first["id"], entry=self.key(), text="x", files=[self.upload("d.txt", b"d")])
        self.assertEqual((self.get(first), self.get(second)), (first, second))

    # Rule: CON-578
    def test_a_project_is_linked_changed_and_taken_away(self):
        w = self.start()
        (w.home / "other").mkdir()
        w.cli("projects", "add", "other", str(w.home / "other"))
        t = self.add("a draft")
        self.assertEqual((t["project"], t["can_run"]), (None, {"ok": False, "why": "no_project"}))
        self.no(400, "no_such_project", "edit", task=t["id"], rev=t["rev"], project="nope")
        self.no(400, "no_such_project", "entry", new=self.key("new-"), entry=self.key(), text="x", files=[], project="nope")
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="work")
        self.assertEqual((t["project"], t["can_run"]["ok"]), ("work", True))
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="other")
        self.assertEqual((t["project"], t["can_run"]), ("other", {"ok": False, "why": "no_main"}))
        self.post("/api/projects/rename", **{"from": "other", "to": "renamed"})
        self.assertEqual(self.get(t)["project"], "renamed")
        w.cli("projects", "remove", "renamed")
        gone = self.wait(t, lambda t: t["can_run"]["why"] == "project_gone")
        self.assertEqual([e["text"] for e in gone["entries"]], ["a draft"])
        t = self.ok("edit", task=t["id"], rev=gone["rev"], project="")
        self.assertEqual((t["project"], t["can_run"]["why"]), (None, "no_project"))
        self.assertEqual((self.engines(), len(self.list())), ([], 1))

    # Rule: CON-579
    def test_two_devices_never_overwrite_each_other(self):
        self.start(main=False)
        t = self.add("text")
        for _ in range(5):
            rev = self.get(t)["rev"]
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                got = list(pool.map(lambda name: (name, *self.w.page("/api/tasks/edit", {"task": t["id"], "rev": rev, "title": name})), ("phone", "computer")))
            self.assertEqual(sorted(s for _, s, _ in got), [200, 409], got)
            won, lost = (next(g for g in got if g[1] == s) for s in (200, 409))
            self.assertEqual((lost[2]["code"], lost[2]["task"]["title"], self.get(t)["title"]), ("changed", won[0], won[0]))
            self.assertGreater(self.get(t)["rev"], rev)
        for what, more in (("entry/edit", {"entry": t["entries"][0]["id"], "text": "old", "files": []}), ("entry/remove", {"entry": t["entries"][0]["id"]}),
                           ("edit", {"project": "work"}), ("rewrite", {}), ("remove", {})):
            self.no(409, "changed", what, task=t["id"], rev=t["rev"], **more)
        self.assertEqual([e["text"] for e in self.get(t)["entries"]], ["text"])

    # Rule: CON-579
    def test_too_much_is_refused_and_never_cut(self):
        self.start(main=False, tasks_max=2, task_title_max=10, task_text_max=100)
        t = self.add("x" * 60)
        self.no(400, "too_big", "entry", task=t["id"], entry=self.key(), text="y" * 41, files=[])
        self.no(400, "too_big", "edit", task=t["id"], rev=t["rev"], title="t" * 11)
        self.assertEqual(len(t["title"]), 10)  # only a title of the console's own is shortened
        self.assertEqual(self.get(t), t)
        self.add("second")
        self.no(400, "too_many", "entry", new=self.key("new-"), entry=self.key(), text="third", files=[])
        for bad in ({"tasks_max": 0}, {"task_text_max": 99}, {"task_rewrite_timeout": 4}, {"tasks_refresh": 0}):
            self.assertEqual(self.w.page("/api/settings", bad)[0], 400, bad)
        self.assertEqual(self.w.page("/api/task?id=w0000000000000000")[0], 404)
        self.no(404, "no_task", "edit", task="w0000000000000000", rev=1, title="x")
        self.no(404, "no_entry", "entry/remove", task=t["id"], rev=t["rev"], entry="e" + "f" * 16)

    # Rule: CON-579
    # Rule: CON-594
    def test_a_long_text_comes_in_only_here_and_only_with_the_lock(self):
        w = self.start(main=False)
        text = "marked-long " + "word " * 16000  # over the 64 KB of every other door
        t = self.add(text)
        self.assertEqual(self.get(t)["entries"][0]["text"], text)

        def refused(path, body, head):
            try:
                status, _, said = w.ask(path, "POST", json.dumps(body), {"Content-Type": "application/json", **head}, w.port)
            except ConnectionError:  # it closed the line without reading the body
                return
            self.assertIn(status, (400, 401, 403), (path, said))

        entry = {"task": t["id"], "entry": self.key(), "text": "x" * 19000, "files": []}
        refused("/api/tasks/entry", entry, {})
        refused("/api/tasks/entry", entry, {"Cookie": w.cookie})
        refused("/api/settings", {"thread_idle": 901, "x": text}, {"Cookie": w.cookie, "X-CSRF": w.csrf})
        self.no(400, "too_big", "entry", **{**entry, "text": "x" * 700000})
        self.assertEqual(self.get(t), t)

    # ---- the rewrite
    # Rule: CON-580
    # Rule: CON-581
    def test_a_rewrite_reads_everything_and_only_writes(self):
        w = self.start(on(".", hand("Never", "never")))
        sessions = len(w.sessions())
        photo, notes, film = self.upload("shot.png", PNG), self.upload("notes.txt", b"marked-notes"), self.upload("film.bin", b"\0\1marked-binary")
        t = self.add("marked-first", [photo, notes], project="work")
        t = self.add("marked-second fake-rewrite<<Better [[file:1]] and [[file:9]]>>", [film], task=t)
        got = self.rewrite(t)
        text = got["prompt"]["text"]
        self.assertTrue(text.startswith("Better [[file:1]]"), text)
        self.assertEqual([len(re.findall(rf"\[\[file:{n}\]\]", text)) for n in (1, 2, 3, 9)], [1, 1, 1, 0], text)
        self.assertEqual((got["prompt"]["use"], got["prompt"]["covers"], got["prompt"]["unread"]), (True, [e["id"] for e in t["entries"]], [3]))
        self.assertEqual((got["entries"], got["state"], got["runs"], got["rewritten"], got["rewrite_error"]), (t["entries"], "open", [], True, ""))
        runs = w.runs("marked-first")
        self.assertEqual(len(runs), 1)
        call = json.dumps(runs[0]["call"])
        self.assertEqual((runs[0]["call"]["tools"], runs[0]["images"]), ([], ["image/png"]))
        for word in ("marked-second", "marked-notes", "film.bin"):
            self.assertIn(word, call)
        self.assertNotIn("marked-binary", call)
        self.assertEqual((self.engines(), self.heard(), self.threads(), len(w.sessions())), ([], [], {}, sessions))

    # Rule: CON-580
    def test_a_rewrite_by_codex_leaves_no_session(self):
        w = self.start(main=False)
        self.post("/api/settings", task_rewrite_model="gpt-6-luna")
        sessions = len(w.sessions())
        got = self.rewrite(self.add("marked-codex fake-rewrite<<Better>>", [self.upload("shot.png", PNG)]))
        self.assertEqual((got["rewrite_error"], (got["prompt"] or {}).get("text")), ("", "Better\n\n[[file:1]]"))
        [run] = w.runs("marked-codex")
        self.assertIn("--ephemeral", run["argv"])
        self.assertEqual(sum(x.startswith("--image=") for x in run["argv"]), 1)
        self.assertEqual((len(w.sessions()), self.engines()), (sessions, []))

    # Rule: CON-580
    def test_while_it_is_rewritten_a_task_waits_and_a_cancel_changes_nothing(self):
        w = self.start()
        t = self.add("marked-slow fake-slow=60", project="work")
        self.assertTrue(self.ok("rewrite", task=t["id"], rev=t["rev"])["rewriting"])
        self.assertTrue(until(20, lambda: w.runs("marked-slow")), w.notes()[-2:])
        now = self.get(t)
        for what, more in (("entry", {"entry": self.key(), "text": "x", "files": []}), ("edit", {"title": "x"}), ("rewrite", {}), ("run", self.run_body(t)), ("remove", {})):
            self.no(409, "rewriting", what, **{"task": t["id"], "rev": now["rev"], **more})
        self.assertEqual(now["can_run"], {"ok": False, "why": "rewriting"})
        self.assertFalse(self.ok("rewrite/cancel", task=t["id"])["rewriting"])
        self.assertTrue(until(10, lambda: not alive(w.runs("marked-slow")[0]["pid"])))
        after = self.get(t)
        self.assertEqual((after["entries"], after["prompt"], after["state"], after["rewrite_error"]), (t["entries"], None, "open", ""))
        self.ok("edit", task=t["id"], rev=after["rev"], title="free again")

    # Rule: CON-580
    def test_a_rewrite_that_fails_leaves_the_task(self):
        w = self.start(task_rewrite_timeout=5)
        for text, why in (("marked-a fake-limit", "limit"), ("marked-b fake-broken", "failed"), ("marked-c fake-slow=60", "timeout"), ("marked-d fake-empty", "failed")):
            t = self.add(text)
            got = self.rewrite(t)
            self.assertEqual((got["rewrite_error"], got["prompt"], got["entries"], got["state"]), (why, None, t["entries"], "open"))
            self.assertEqual(self.ok("edit", task=t["id"], rev=got["rev"], title="x")["rewrite_error"], "")
        t = self.add("marked-kill fake-slow=60")
        self.ok("rewrite", task=t["id"], rev=t["rev"])
        self.assertTrue(until(20, lambda: w.runs("marked-kill")))
        self.again()
        time.sleep(2)
        got = self.get(t)
        self.assertEqual((got["rewriting"], got["prompt"], got["entries"], len(w.runs("marked-kill"))), (False, None, t["entries"], 1))

    # Rule: CON-580
    def test_no_rewrite_by_an_engine_that_keeps_a_tool(self):
        w = self.start(main=False)
        for engine in ("claude", "codex"):
            (w.home / f"bad-{engine}").touch()
        got = self.rewrite(self.add("marked-tool"))
        self.assertEqual((got["rewrite_error"], got["prompt"], w.runs("marked-tool")), ("text_only", None, []))

    # Rule: CON-581
    def test_the_own_text_comes_back_word_for_word(self):
        self.start(on("marked-later", hand("Part", "part")), on(done("Part"), end()))
        t = self.add("marked-own  two spaces\n\nlast line fake-rewrite<<marked-better>>", [self.upload("a.txt", b"a")], project="work", title="Its name")  # a title of the text's own is sent too
        own = t["entries"]
        t = self.rewrite(t)
        self.no(409, "covered", "entry/edit", task=t["id"], rev=t["rev"], entry=own[0]["id"], text="x", files=[])
        t = self.ok("prompt", task=t["id"], rev=t["rev"], use=False)
        self.assertEqual((t["entries"], t["prompt"]["use"], t["rewritten"]), (own, False, False))
        t = self.ok("prompt", task=t["id"], rev=t["rev"], use=True)
        t = self.ok("prompt", task=t["id"], rev=t["rev"], text="marked-mine [[file:1]]")
        self.assertEqual((t["prompt"]["text"], t["entries"]), ("marked-mine [[file:1]]", own))
        t = self.add("marked-later", task=t)
        self.again()
        self.assertEqual(self.get(t)["prompt"], t["prompt"])
        self.go(t)
        self.wait(t, "done")
        [sent] = self.sent("marked-later")
        self.assertLess(sent.index("marked-mine"), sent.index("marked-later"))
        for old in ("marked-own", "last line", "marked-better"):
            self.assertNotIn(old, sent)
        self.assertIn("a.txt", sent)

    # ---- the runs
    # Rule: CON-582
    def test_a_run_needs_a_linked_project_and_a_yes(self):
        w = self.start()
        (w.home / "bare").mkdir()
        w.cli("projects", "add", "bare", str(w.home / "bare"))
        t = self.add("marked-text")
        self.no(409, "no_project", "run", **self.run_body(t))
        self.no(409, "no_project", "run", **self.run_body(t, project="work"))
        self.assertIsNone(self.get(t)["project"])
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="bare")
        self.no(409, "no_main", "run", **self.run_body(t))
        self.no(409, "other_project", "run", **self.run_body(t, project="work"))
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="work")
        for bad in ({"confirm": False}, {"confirm": None}, {"confirm": "true"}):
            self.no(400, "not_confirmed", "run", **self.run_body(t, **bad))
        self.no(400, "bad", "run", **self.run_body(t, press=""))
        self.no(409, "changed", "run", **self.run_body(t, rev=t["rev"] - 1))
        empty = self.ok("entry/remove", task=t["id"], rev=t["rev"], entry=t["entries"][0]["id"])
        self.assertEqual(empty["can_run"], {"ok": False, "why": "empty"})
        self.no(409, "empty", "run", **self.run_body(t))
        time.sleep(2)
        self.assertEqual((self.get(t)["runs"], self.engines(), self.heard(), len(w.sessions())), ([], [], [], 1))

    # Rule: CON-583
    def test_eight_devices_make_one_run(self):
        self.start(on("marked-once", hand("Part", "part wait 60")))
        t = self.add("marked-once", project="work")
        bodies = [self.run_body(t) for _ in range(8)]
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            got = list(pool.map(lambda b: self.w.page("/api/tasks/run", b), bodies))
        self.assertEqual(sorted(s for s, _ in got), [200] + [409] * 7, got)
        self.assertEqual({g["code"] for s, g in got if s == 409}, {"locked"})
        self.wait(t, lambda t: t["runs"][0]["threads"])
        # the winner's press again, at once from many places: the same run
        won = next(b for b, (s, _) in zip(bodies, got) if s == 200)
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            again = list(pool.map(lambda _: self.w.page("/api/tasks/run", won), range(8)))
        self.assertEqual([s for s, _ in again], [200] * 8, again)
        self.assertEqual({r["id"] for _, g in again for r in g["task"]["runs"]}, {self.get(t)["runs"][0]["id"]})
        time.sleep(2)
        self.assertEqual((len(self.sent("marked-once")), list(self.threads())), (1, ["Part"]))

    # Rule: CON-584
    def test_tasks_of_a_project_go_one_after_the_other(self):
        self.start(on("marked-1st", hand("One", "one wait 8")), on(done("One"), end()), on("marked-2nd", hand("Two", "two")), on(done("Two"), end()))
        first, second, third = (self.add(f"marked-{n}", project="work") for n in ("1st", "2nd", "3rd"))
        self.go(first)
        self.wait(first, "running")
        self.assertEqual(self.go(second)["state"], "queued")
        self.assertEqual(self.go(third)["wait"], {"why": "tasks", "ahead": 2})
        self.assertEqual(self.get(second)["wait"], {"why": "tasks", "ahead": 1})
        run = self.get(third)["runs"][0]["id"]
        out = self.ok("withdraw", task=third["id"], run=run)
        self.assertEqual((out["state"], out["can_run"]["ok"]), ("open", True))
        self.no(409, "not_queued", "withdraw", task=third["id"], run=run)
        self.no(409, "not_queued", "withdraw", task=first["id"], run=self.get(first)["runs"][0]["id"])
        self.ok("edit", task=third["id"], rev=out["rev"], title="editable")
        self.wait(second, "done")
        self.assertEqual(self.get(first)["state"], "done")
        self.assertGreaterEqual(self.get(second)["runs"][0]["started"], self.get(first)["runs"][0]["ended"])
        time.sleep(2)
        self.assertEqual([len(self.sent(f"marked-{n}")) for n in ("1st", "2nd", "3rd")], [1, 1, 0])

    # Rule: CON-583
    # Rule: CON-584
    # Rule: CON-589
    def test_a_kill_cuts_the_run_and_the_queue_goes_on(self):
        self.start(on("marked-cut", hand("Cut", "cut wait 120")), on("marked-next", hand("Next", "next")), on(done("Next"), end()), on("marked-cut", hand("Retry", "retry")),
                   on(done("Retry"), end(text="now it is")))
        cut, after = self.add("marked-cut", project="work"), self.add("marked-next", project="work")
        self.go(cut)
        self.wait(cut, lambda t: t["runs"][0]["threads"])
        self.go(after)
        self.again()
        got = self.wait(cut, "failed")
        self.assertEqual((got["why"], len(got["runs"]), got["can_run"]["ok"], got["entries"]), ("interrupted", 1, True, cut["entries"]))
        self.wait(after, "done")
        time.sleep(3)
        self.assertEqual([len(self.sent(x)) for x in ("marked-cut", "marked-next")], [1, 1])  # nothing was sent again by itself
        # the owner runs it again: a new run
        got = self.ok("edit", task=cut["id"], rev=self.get(cut)["rev"], title="second try")
        self.go(got)
        got = self.wait(cut, "done")
        self.assertEqual(([r["state"] for r in got["runs"]], len({r["id"] for r in got["runs"]}), got["runs"][-1]["result"]["text"]), (["failed", "done"], 2, "now it is"))
        self.assertEqual(len(self.sent("marked-cut")), 2)

    # Rule: CON-585
    def test_the_main_session_gets_it_all_and_works_with_threads(self):
        self.start(on("marked-one", hand("Start", "start", run="") + "\n" + hand("Named", "named wait 6").split("\n")[1]), on(done("Named"), end()))
        t = self.add("marked-one", [self.upload("plan.txt", b"marked-file")], project="work", title="The title")
        t = self.add("marked-two", task=t)
        self.go(t)
        self.wait(t, lambda t: len(t["runs"][0]["threads"]) == 2)
        c = self.chat()
        self.say(c, "say " + hand("Own", "own", run="").replace("\n", "\\n"))  # the owner's own work beside it
        self.assertTrue(until(30, lambda: "Own" in self.threads()))
        got = self.wait(t, "done")
        run = got["runs"][0]
        self.assertEqual((sorted(x["title"] for x in run["threads"]), run["sid"], run["project"]), (["Named", "Start"], self.main, "work"))
        self.assertEqual({x["id"] for x in run["threads"]}, {self.threads()[n]["id"] for n in ("Named", "Start")})
        [sent] = self.sent("marked-one")
        for part in ("The title", "marked-two", run["id"], "[[console:thread]]", "[[console:task]]", "File 1 (plan.txt)"):
            self.assertIn(part, sent)
        path = re.search(r"Attached file: (/\S+)", sent)
        self.assertTrue(path, sent)
        with open(path.group(1), "rb") as f:
            self.assertEqual(f.read(), b"marked-file")
        audit = self.w.cli("audit", "5000")  # CON-594: the log knows the run, never its words
        self.assertIn(run["id"], audit)
        for word in ("marked-one", "marked-two", "The title"):
            self.assertNotIn(word, audit)

    # Rule: CON-585
    # Rule: CON-588
    def test_a_main_session_on_codex_does_the_same(self):
        w = self.start(main=False)
        self.post("/api/settings", default_codex_account="pc")
        c = w.chat(cwd=str(w.work), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc")
        self.addCleanup(c.close)
        c.send(t="send", id="m0", text="say hello, keep me")
        sid = c.until(lambda e: e.get("sid") and e.get("t") in ("init", "state"))["sid"]
        c.until(lambda e: e.get("t") == "done")
        self.play(on("marked-codex", hand("Part", "part")), on(done("Part"), end()), sid=sid)
        t = self.add("marked-codex", project="work")
        self.go(t)
        got = self.wait(t, "done")
        self.assertEqual((got["runs"][0]["sid"], [x["title"] for x in got["runs"][0]["threads"]], got["runs"][0]["result"]["text"]), (sid, ["Part"], "All of it is there"))
        self.assertEqual(sum("[Console task] " in x.get("prompt", "") and "marked-codex" in x["prompt"].rsplit("[Console task] ", 1)[1] for x in self.rows("codex.log")), 1)

    def locked(self, task):
        """No door changes this task."""
        t = self.get(task)
        entry = {"entry": t["entries"][0]["id"]}
        for what, more in zip(LOCKED, ({"entry": self.key(), "text": "x", "files": []}, {**entry, "text": "x", "files": []}, entry, {"title": "x"}, {"project": ""},
                                       {"text": "x"}, {}, self.run_body(t)), strict=True):
            self.no(409, "locked", what.split()[0], **{"task": t["id"], "rev": t["rev"], **more})
        self.assertEqual(self.get(t)["can_run"], {"ok": False, "why": "locked"})
        self.no(409, "not_archived" if t["state"] == "done" else "locked", "remove", task=t["id"], rev=t["rev"])
        same = ("rev", "title", "project", "entries", "prompt", "archived")
        self.assertEqual({k: self.get(t)[k] for k in same}, {k: t[k] for k in same})

    # Rule: CON-586
    # Rule: CON-587
    # Rule: CON-588
    def test_a_task_at_work_and_a_done_one_are_locked(self):
        self.start(on("marked-lock", hand("Part", "part wait 10")), on(done("Part"), end("question", "Which colour?")), on("^answer green", end()))
        t, later = self.add("marked-lock", project="work"), self.add("marked-queue", project="work")
        self.go(t)
        self.wait(t, "running")
        self.go(later)
        self.locked(t)
        self.assertEqual(self.get(later)["state"], "queued")
        self.locked(later)
        got = self.wait(t, "question")
        self.assertEqual((got["ask"]["text"], got["ask"]["where"], got["ask"]["sid"]), ("Which colour?", "main", self.main))
        self.assertEqual(self.get(later)["state"], "queued")  # an asking task keeps its place
        self.locked(t)
        self.say(self.chat(), "answer green")
        got = self.wait(t, "done")
        self.assertIsNone(got["ask"])
        self.locked(t)
        self.again()
        self.locked(t)

    # Rule: CON-587
    def test_a_question_or_a_permission_of_a_thread_is_the_tasks(self):
        self.start(on("marked-ask", hand("Asks", "one ask me")), on(done("Asks"), hand("Permit", "permit")), on(done("Permit"), end()))
        t = self.add("marked-ask", project="work")
        self.go(t)
        got = self.wait(t, lambda t: t["ask"] and t["ask"]["title"] == "Asks")
        self.assertEqual((got["state"], got["ask"]["where"], got["ask"]["sid"]), ("question", "thread", self.threads()["Asks"]["sid"]))
        self.assertIn("Which colour?", got["ask"]["text"])
        self.say(self.chat(got["ask"]["sid"]), "say It is green\\n[[console:done]]")
        got = self.wait(t, lambda t: t["ask"] and t["ask"]["title"] == "Permit")
        self.assertEqual((got["state"], got["ask"]["where"]), ("question", "thread"))
        c = self.w.chat(sid=got["ask"]["sid"], engine="claude", account="a1")
        self.addCleanup(c.close)
        c.send(t="perm", id=c.until(lambda e: e.get("t") == "permission")["id"], allow=True)
        self.assertIsNone(self.wait(t, "done")["ask"])

    # Rule: CON-588
    # Rule: CON-590
    # Rule: CON-591
    def test_only_the_whole_end_is_done_and_it_stays(self):
        w = self.start(on("marked-done", hand("Part", "part wait 4") + "\n" + end(run="r0000000000000000").split("\n")[1]), on(done("Part"), end(text="marked-result")))
        t = self.add("marked-done", project="work")
        self.go(t)
        run = self.wait(t, lambda t: t["runs"][0]["threads"])["runs"][0]
        # another session names the run: it has no say in it
        c = w.chat(cwd=str(w.work), engine="claude", account="a1")
        self.addCleanup(c.close)
        self.say(c, "say " + end(run=run["id"]).replace("\n", "\\n"))
        c.until(lambda e: e.get("t") == "done")
        self.assertEqual(self.get(t)["state"], "running")
        got = self.wait(t, "done")
        run = got["runs"][0]
        self.assertEqual((run["state"], run["why"], run["result"]["text"], [x["state"] for x in run["threads"]]), ("done", "", "marked-result", ["done"]))
        self.assertGreater(run["ended"], run["started"])
        self.assertGreater(run["result"]["seconds"], 0)
        self.no(409, "not_archived", "remove", task=t["id"], rev=got["rev"])
        self.again()
        self.assertEqual((self.get(t)["runs"], [(x["state"], x["archived"]) for x in self.list()]), (got["runs"], [("done", False)]))
        # archived by hand: still there to read, and only now it can go; the chats stay
        self.assertTrue(self.ok("archive", task=t["id"])["archived"])
        self.assertEqual((self.get(t)["runs"], [x["archived"] for x in self.list()]), (got["runs"], [True]))
        self.no(409, "locked", "edit", task=t["id"], rev=self.get(t)["rev"], title="x")
        self.ok("remove", task=t["id"], rev=self.get(t)["rev"])
        self.assertEqual((self.list(), self.threads()["Part"]["state"]), ([], "done"))
        self.assertIn(self.main, [s["id"] for s in w.sessions()])

    # Rule: CON-588
    def test_done_too_early_is_asked_once_and_is_not_done(self):
        self.start(on("marked-none", end()), on(".", end()))
        t = self.add("marked-none", project="work")
        self.go(t)
        got = self.wait(t, "failed")
        self.assertEqual((got["why"], got["runs"][0]["threads"]), ("unclear", []))
        self.assertEqual(len(self.sent(got["runs"][0]["id"])), 2)  # the task, then one question
        self.assertEqual(len(self.sent("marked-none")), 1)  # the question does not give the task again
        # a thread that failed: the main session's done does not hide it
        self.play(on("marked-bad", hand("Bad", "bad give over halt.txt")), on('The thread "Bad"', end()), on("Console task", end()))
        t = self.add("marked-bad", project="work")
        self.go(t)
        got = self.wait(t, "failed")
        self.assertEqual((got["why"], [x["state"] for x in got["runs"][0]["threads"]]), ("unclear", ["failed"]))
        # its thread is done, but the main session never says a word about the run
        self.play(on("marked-mute", hand("Mute", "mute")))
        t = self.add("marked-mute", project="work")
        self.go(t)
        got = self.wait(t, "failed")
        self.assertEqual((got["why"], [x["state"] for x in got["runs"][0]["threads"]]), ("unclear", ["done"]))

    # Rule: CON-588
    def test_done_while_a_thread_works_does_not_count(self):
        """The main session says done in the answer that hands out the first part; a second part comes after it."""
        self.start(on("marked-soon", hand("First", "first wait 4") + "\n" + end(text="marked-early").split("\n")[1]), on(done("First"), hand("Second", "second wait 4")),
                   on(done("Second"), end(text="marked-all")))
        t = self.add("marked-soon", project="work")
        self.go(t)
        run = self.wait(t, "done", 60)["runs"][0]
        self.assertEqual((run["result"]["text"], [(x["title"], x["state"]) for x in run["threads"]]), ("marked-all", [("First", "done"), ("Second", "done")]))
        self.assertEqual(len(self.sent(run["id"])), 1)  # and nobody had to ask

    # Rule: CON-589
    def test_a_stop_an_error_and_a_no_are_not_done(self):
        self.start(on("marked-stop", wait=60), on("marked-error", error="API Error: 500"), on("marked-no", end("failed", "It cannot be done")))
        c = self.chat()
        for mark, why in (("marked-stop", "stopped"), ("marked-error", "error"), ("marked-no", "reported")):
            t = self.add(mark, project="work")
            self.go(t)
            if why == "stopped":
                self.assertTrue(until(20, lambda: self.sent(mark)))
                time.sleep(1)
                c.send(t="interrupt")
            got = self.wait(t, "failed")
            self.assertEqual((got["why"], got["runs"][0]["state"], got["can_run"]["ok"]), (why, "failed", True))
            self.no(409, "not_done", "archive", task=t["id"])
            self.ok("edit", task=t["id"], rev=got["rev"], title="editable")
        self.assertEqual(self.get(t)["runs"][0]["result"]["text"], "It cannot be done")
        time.sleep(3)
        self.assertEqual([len(self.sent(m)) for m in ("marked-stop", "marked-error", "marked-no")], [1, 1, 1])

    # Rule: CON-589
    def test_news_of_an_old_run_changes_nothing(self):
        self.start(on("marked-old", hand("Old", "old wait 8") + "\n" + end("failed", "I give up").split("\n")[1]), on(done("Old"), end()))
        t = self.add("marked-old", project="work")
        self.go(t)
        got = self.wait(t, "failed")
        self.assertEqual(got["can_run"], {"ok": False, "why": "running_before"})
        self.no(409, "running_before", "run", **self.run_body(t))
        self.ok("edit", task=t["id"], rev=got["rev"], title="edited since")
        self.assertTrue(until(30, lambda: self.heard(done("Old"))))
        time.sleep(3)
        got = self.get(t)
        self.assertEqual((got["state"], got["title"], got["can_run"]["ok"], len(got["runs"])), ("failed", "edited since", True, 1))

    # Rule: CON-591
    def test_what_is_not_done_is_not_archived_but_can_go(self):
        self.start(on("marked-run", hand("Part", "part wait 60")))
        draft = self.add("a draft", [self.upload("d.txt", b"d")])
        running = self.add("marked-run", project="work")
        self.go(running)
        self.wait(running, "running")
        for t in (draft, running):
            self.no(409, "not_done", "archive", task=t["id"])
        self.ok("remove", task=draft["id"], rev=draft["rev"])
        self.assertEqual([x["id"] for x in self.list()], [running["id"]])
        self.assertEqual(self.download(draft["entries"][0]["files"][0]["id"])[0], 404)

    # ---- who gets in
    # Rule: CON-594
    def test_every_door_is_locked(self):
        w = self.start(main=False)
        t = self.add("marked-secret", [self.upload("marked-name.txt", b"x")], title="marked-title")
        posts = ["/api/tasks/" + x for x in ("entry", "entry/edit", "entry/remove", "edit", "rewrite", "rewrite/cancel", "prompt", "run", "withdraw", "archive", "remove")]
        for path in posts:  # the door is there
            status, got = w.page(path, {"task": "w0000000000000000"})
            self.assertIn((status, got.get("code")), ((400, "bad"), (400, "not_confirmed"), (404, "no_task")), path)
        w.page("/api/gateway", {"on": True})
        self.assertTrue(until(10, lambda: listens(w.gate)))
        body, full = json.dumps({"task": t["id"], "rev": t["rev"], "title": "in"}), {"Cookie": w.cookie, "X-CSRF": w.csrf, "Content-Type": "application/json"}
        for path in ["/api/tasks", "/api/task?id=" + t["id"], *posts]:
            method = "POST" if path in posts else "GET"
            tries = {"no cookie": ({k: v for k, v in full.items() if k != "Cookie"}, w.port), "foreign": ({**full, "Origin": "https://evil.example"}, w.port), "gateway": (full, w.gate)}
            if method == "POST":
                tries["no csrf"] = ({k: v for k, v in full.items() if k != "X-CSRF"}, w.port)
            for name, (head, port) in tries.items():
                status, _, text = w.ask(path, method, body if method == "POST" else None, head, port)
                self.assertIn(status, (401, 403, 404, 405), (path, name))
                self.assertNotIn("marked-", text, (path, name))
        self.assertEqual(self.get(t), t)
        audit = w.cli("audit", "5000")
        self.assertIn(t["id"], audit)
        for word in ("marked-secret", "marked-title"):
            self.assertNotIn(word, audit + w.log.read_text())


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
