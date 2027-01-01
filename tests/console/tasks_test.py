"""c29 and c30, CON-574 to CON-598 on the server: the owner's tasks, their rewrite and their runs. The contract is
the design.md of the change c30-todo-list. The real program, fake engines, fake accounts and temp folders only."""
import base64
import concurrent.futures
import ctypes
import ctypes.util
import json
import os
import re
import shutil
import time
import unittest
import uuid

from gateway_test import TMP, GatewayTest, alive, listens, until

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
LOCKED = ({"title": "x"}, {"text": "x"}, {"files": []}, {"project": ""}, {"status": "todo"}, {"status": "doing"}, {"status": "done"}, {"status": "cancelled"})


def aes(key, nonce, data, tag=None):
    """AES-256-GCM of the console's store (Store.cs, Seal), by the OpenSSL that Python itself uses: (bytes, tag)."""
    c, magic, n, out = ctypes.CDLL(ctypes.util.find_library("crypto")), b"DLC1", ctypes.c_int(), ctypes.create_string_buffer(len(data) + 16)
    for f in ("EVP_CIPHER_CTX_new", "EVP_aes_256_gcm"):
        getattr(c, f).restype = ctypes.c_void_p
    x, on, mark = ctypes.c_void_p(c.EVP_CIPHER_CTX_new()), int(tag is None), ctypes.create_string_buffer(tag or b"", 16)
    steps = [c.EVP_CipherInit_ex(x, ctypes.c_void_p(c.EVP_aes_256_gcm()), None, key, nonce, on)]
    if tag:
        steps.append(c.EVP_CIPHER_CTX_ctrl(x, 0x11, 16, mark))
    steps += [c.EVP_CipherUpdate(x, None, ctypes.byref(n), magic, 4), c.EVP_CipherUpdate(x, out, ctypes.byref(n), data, len(data)), c.EVP_CipherFinal_ex(x, None, ctypes.byref(n))]
    if not tag:
        steps.append(c.EVP_CIPHER_CTX_ctrl(x, 0x10, 16, mark))
    c.EVP_CIPHER_CTX_free(x)
    assert all(x == 1 for x in steps), steps
    return out.raw[:len(data)], mark.raw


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
    def post(self, path, /, **body):
        status, got = self.w.page(path, body)
        self.assertEqual(status, 200, (path, got))
        return got

    def ok(self, what, /, **body):
        got = self.post("/api/tasks/" + what, **body)
        return got.get("task", got)

    def no(self, status, code, what, /, **body):  # a body may have a `status` too
        got = self.w.page("/api/tasks/" + what, body)
        self.assertEqual((got[0], got[1].get("code")), (status, code), (what, got))
        self.assertTrue(got[1]["error"])
        return got[1]

    def key(self, kind="e"):
        Tasks.n += 1
        return f"{kind}{Tasks.n:016x}"

    def add(self, text="", files=(), title="A task", **more):
        return self.ok("add", **{"new": self.key("new-"), "title": title, "text": text, "files": list(files), **more})

    def edit(self, task, **more):
        return self.ok("edit", task=task["id"], rev=self.get(task)["rev"], **more)

    def store(self, change=None):
        """What is in the sealed store, read or changed behind the console's back: the console must be stopped to change it."""
        file, key = self.w.console / "store", (self.w.console / "key").read_bytes()
        raw = file.read_bytes()
        doc = json.loads(aes(key, raw[4:16], raw[32:], raw[16:32])[0])
        if change:
            change(doc)
            nonce = os.urandom(12)
            data, tag = aes(key, nonce, json.dumps(doc).encode())
            file.write_bytes(b"DLC1" + nonce + tag + data)
        return doc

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
    # Rule: CON-596
    def test_a_task_is_there_after_a_kill(self):
        self.start(main=False)
        t = self.add("marked-one\n\nmarked-two", title=" My title ", project="work")
        self.assertEqual((t["title"], t["text"], t["status"], t["project"], t["state"], t["archived"], t["previous"], t["files"]), ("My title", "marked-one\n\nmarked-two", "todo", "work", "open", False, False, []))
        t = self.edit(t, status="doing")
        self.post("/api/settings", thread_idle=900)  # another change of the store
        before = self.get(t)
        self.assertRegex(before["id"], r"^w[0-9a-f]{16}$")
        self.again()
        self.assertEqual(self.get(t), before)
        self.assertEqual([(x["id"], x["status"]) for x in self.list()], [(t["id"], "doing")])
        self.assertNotIn(b"marked-one", b"".join(p.read_bytes() for p in self.w.console.rglob("*") if p.is_file()))  # sealed

    # Rule: CON-575
    def test_a_title_is_needed_and_is_never_copied(self):
        self.start(main=False)
        t = self.add(title="Fix the login")
        self.assertEqual((t["title"], t["text"]), ("Fix the login", ""))
        for bad in ("", "  \n "):
            self.no(400, "no_title", "add", new=self.key("new-"), title=bad, text="words", files=[])
            self.no(400, "no_title", "edit", task=t["id"], rev=t["rev"], title=bad)
        self.assertEqual([x["title"] for x in self.list()], ["Fix the login"])
        t = self.edit(t, text="Fix the login\nand the rest")  # the owner's own words, also when they are the same
        self.assertEqual((t["title"], t["text"]), ("Fix the login", "Fix the login\nand the rest"))
        self.assertEqual(self.edit(t, text="")["text"], "")

    # Rule: CON-576
    # Rule: CON-596
    def test_writing_and_every_status_start_nothing(self):
        self.start()
        sessions = len(self.w.sessions())
        t = self.add("marked-one", project="work")
        t = self.edit(t, text="marked-two", title="Other")
        for status in ("doing", "done", "cancelled", "todo", "done", "doing", "cancelled", "todo"):  # both ways, as often as the owner likes
            t = self.edit(t, status=status)
            self.assertEqual((t["status"], [x["status"] for x in self.list()], t["state"]), (status, [status], "open"))
        t = self.edit(self.edit(t, status="done"), text="marked-three", title="A done task is edited too")
        self.assertEqual((t["status"], t["text"], t["title"]), ("done", "marked-three", "A done task is edited too"))
        self.no(400, "bad", "edit", task=t["id"], rev=t["rev"], status="finished")
        self.no(400, "bad", "edit", task=t["id"], rev=t["rev"])
        time.sleep(3)
        self.assertEqual((self.engines(), self.w.runs("marked-"), self.heard(), len(self.w.sessions())), ([], [], [], sessions))

    # Rule: CON-576
    def test_the_same_add_twice_is_one_task(self):
        self.start(main=False)
        body = {"new": "new-of-this-page", "title": "once", "text": "words", "files": []}
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            got = list(pool.map(lambda _: self.w.page("/api/tasks/add", body), range(6)))
        self.assertEqual([s for s, _ in got], [200] * 6, got)
        self.assertEqual(len({g["task"]["id"] for _, g in got}), 1)
        self.assertEqual([(x["title"], self.get(x["id"])["text"]) for x in self.list()], [("once", "words")])

    # Rule: CON-596
    # Rule: CON-579
    def test_two_devices_set_a_status_at_once(self):
        self.start(main=False)
        t = self.add()
        for _ in range(5):
            rev = self.get(t)["rev"]
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                got = list(pool.map(lambda x: (x, *self.w.page("/api/tasks/edit", {"task": t["id"], "rev": rev, "status": x})), ("done", "doing")))
            self.assertEqual(sorted(s for _, s, _ in got), [200, 409], got)
            won, lost = (next(g for g in got if g[1] == s) for s in (200, 409))
            self.assertEqual((lost[2]["code"], lost[2]["task"]["status"], self.get(t)["status"]), ("changed", won[0], won[0]))

    # Rule: CON-597
    # Rule: CON-575
    # Rule: CON-581
    def test_an_older_task_opens_with_all_its_words(self):
        """The store as v2.259.0 left it: tasks of notes, automatic titles and ready prompts."""
        self.start(main=False)
        files = [self.upload(n, n.encode()) for n in ("a.txt", "b.txt")]
        ids = [self.add(files=files if n == 0 else ())["id"] for n in range(6)]
        self.w.end()
        long = "word " * 40 + "end"

        def note(n, text, *files):
            return {"id": f"e{n:016x}", "text": text, "voice": n == 2, "at": 1.0, "files": list(files)}

        def old(doc):
            self.assertEqual(doc["v"], 1)  # the store's version stays, so the version before starts on it
            for t in doc["tasks"].values():
                for new in set(t) - {"rev", "title", "titled", "project", "created", "updated", "archived", "next_n", "page", "entries", "runs"}:
                    del t[new]
            for id, title, titled, notes, prompt in (
                    (ids[0], "Fix the login", False, [note(1, "Fix the login", {"id": files[0], "n": 1}), note(2, "and its test", {"id": files[1], "n": 2}), note(3, "  ")], None),
                    (ids[1], long[:120].rstrip(), False, [note(4, long + "\nmore")], None),
                    (ids[2], "Mine", True, [note(5, "Mine\ntwo  spaces\n\nlast"), note(6, "second")], None),
                    (ids[3], "Own words", False, [note(7, "Own words\nof the owner"), note(8, "added later")], {"text": "A clear prompt", "at": 2.0, "use": True, "covers": [note(7, "")["id"]], "unread": []}),
                    (ids[4], "Mine too", True, [note(9, "own")], {"text": "Not in use", "at": 2.0, "use": False, "covers": [note(9, "")["id"]], "unread": []}),
                    (ids[5], "Empty", False, [], None)):
                doc["tasks"][id].update(title=title, titled=titled, entries=notes)
                if prompt:
                    doc["tasks"][id]["prompt"] = prompt
        before = self.store(old)["tasks"]
        self.w.start(on=False)
        want = [("Fix the login", "and its test", False), (long[:120].rstrip(), long + "\nmore", False), ("Mine", "Mine\ntwo  spaces\n\nlast\n\nsecond", False),
                ("Own words", "A clear prompt\n\nadded later", True), ("Mine too", "own", True), ("Empty", "", False)]
        self.assertEqual([(t["title"], t["text"], t["previous"]) for t in map(self.get, ids)], want)
        undo = [False, False, False, True, False, False]  # only a prompt that was in use
        self.assertEqual([self.get(i)["can_undo"] for i in ids], undo)
        self.assertEqual([x["status"] for x in self.list()], ["todo"] * 6)
        self.assertEqual([(f["n"], f["name"]) for f in self.get(ids[0])["files"]], [(1, "a.txt"), (2, "b.txt")])
        self.assertEqual(self.store()["tasks"], before)  # to look changes nothing
        # the first change makes it one description, and nothing is lost or comes back twice
        self.assertEqual([(t["title"], t["text"], t["previous"]) for t in (self.edit({"id": i}, status="done") for i in ids)], want)
        self.assertEqual([self.get(i)["can_undo"] for i in ids], undo)  # a status is no change of the description
        t = self.edit({"id": ids[0]}, title="Another name")
        self.assertEqual((t["text"], len(t["files"])), ("and its test", 2))
        t = self.ok("undo", task=ids[3], rev=self.get(ids[3])["rev"])
        self.assertEqual((t["text"], t["can_undo"], t["previous"]), ("of the owner", False, True))
        self.assertEqual(self.ok("undo", task=ids[3], rev=self.get(ids[3])["rev"])["text"], "A clear prompt\n\nadded later")
        self.assertEqual(self.ok("undo", task=ids[4], rev=self.get(ids[4])["rev"])["text"], "Not in use")
        self.again()
        self.assertEqual([self.get(i)["text"] for i in ids[:3]], [want[0][1], want[1][1], want[2][1]])
        # and the version before still finds the words: it reads the text and the files of the notes
        doc = self.store()
        self.assertEqual((doc["v"], [e["text"] for e in doc["tasks"][ids[2]]["entries"]], [f["id"] for e in doc["tasks"][ids[0]]["entries"] for f in e["files"]]), (1, [want[2][1]], files))

    # Rule: CON-577
    # Rule: CON-381
    def test_a_file_of_a_task_is_not_cleaned_up(self):
        w = self.start(main=False)
        loose, plan, photo = self.upload("loose.txt", b"loose"), self.upload("plan.txt", b"marked-plan"), self.upload("p.png", PNG)
        t = self.add("with files", [plan, photo])
        self.assertEqual([(f["n"], f["id"], f["name"], f["size"], f["kind"]) for f in t["files"]],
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
        t = self.edit(t, files=[photo, self.upload("c.txt", b"c")])
        self.assertEqual(([(f["n"], f["name"]) for f in t["files"]], t["text"]), ([(2, "p.png"), (3, "c.txt")], "with files"))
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
            self.no(400, "bad_file", "edit", task=second["id"], rev=second["rev"], text="x", files=[c, bad])
            self.no(400, "bad_file", "add", new=self.key("new-"), title="x", text="", files=[bad])
        self.no(400, "too_many", "edit", task=first["id"], rev=first["rev"], files=[a, b, self.upload("d.txt", b"d")])
        self.assertEqual((self.get(first), self.get(second)), (first, second))

    # Rule: CON-578
    def test_a_project_is_linked_changed_and_taken_away(self):
        w = self.start()
        (w.home / "other").mkdir()
        w.cli("projects", "add", "other", str(w.home / "other"))
        t = self.add("a draft")
        self.assertEqual((t["project"], t["can_run"]), (None, {"ok": False, "why": "no_project"}))
        self.no(400, "no_such_project", "edit", task=t["id"], rev=t["rev"], project="nope")
        self.no(400, "no_such_project", "add", new=self.key("new-"), title="x", text="", files=[], project="nope")
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="work")
        self.assertEqual((t["project"], t["can_run"]["ok"]), ("work", True))
        t = self.ok("edit", task=t["id"], rev=t["rev"], project="other")
        self.assertEqual((t["project"], t["can_run"]), ("other", {"ok": False, "why": "no_main"}))
        self.post("/api/projects/rename", **{"from": "other", "to": "renamed"})
        self.assertEqual(self.get(t)["project"], "renamed")
        w.cli("projects", "remove", "renamed")
        gone = self.wait(t, lambda t: t["can_run"]["why"] == "project_gone")
        self.assertEqual(gone["text"], "a draft")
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
        for what, more in (("edit", {"text": "old"}), ("edit", {"files": []}), ("edit", {"project": "work"}), ("edit", {"status": "done"}), ("undo", {}), ("rewrite", {}), ("archive", {}), ("remove", {})):
            self.no(409, "changed", what, task=t["id"], rev=t["rev"], **more)
        self.assertEqual((self.get(t)["text"], self.get(t)["status"], self.get(t)["archived"]), ("text", "todo", False))

    # Rule: CON-579
    def test_too_much_is_refused_and_never_cut(self):
        self.start(main=False, tasks_max=2, task_title_max=10, task_text_max=100)
        t = self.add("x" * 100, title="t" * 10)
        self.no(400, "too_big", "edit", task=t["id"], rev=t["rev"], text="y" * 101)
        self.no(400, "too_big", "edit", task=t["id"], rev=t["rev"], title="t" * 11)
        self.no(400, "too_big", "add", new=self.key("new-"), title="x", text="y" * 101, files=[])
        self.assertEqual(self.get(t), t)
        self.add("second")
        self.no(400, "too_many", "add", new=self.key("new-"), title="third", text="", files=[])
        for bad in ({"tasks_max": 0}, {"task_text_max": 99}, {"task_rewrite_timeout": 4}, {"tasks_refresh": 0}):
            self.assertEqual(self.w.page("/api/settings", bad)[0], 400, bad)
        self.assertEqual(self.w.page("/api/task?id=w0000000000000000")[0], 404)
        self.no(404, "no_task", "edit", task="w0000000000000000", rev=1, title="x")

    # Rule: CON-579
    # Rule: CON-594
    def test_a_long_text_comes_in_only_here_and_only_with_the_lock(self):
        w = self.start(main=False)
        text = "marked-long " + "word " * 16000  # over the 64 KB of every other door
        t = self.add(text)
        self.assertEqual(self.get(t)["text"], text)

        def refused(path, body, head):
            try:
                status, _, said = w.ask(path, "POST", json.dumps(body), {"Content-Type": "application/json", **head}, w.port)
            except ConnectionError:  # it closed the line without reading the body
                return
            self.assertIn(status, (400, 401, 403), (path, said))

        change = {"task": t["id"], "rev": t["rev"], "text": "x" * 100001}
        refused("/api/tasks/edit", change, {})
        refused("/api/tasks/edit", change, {"Cookie": w.cookie})
        refused("/api/settings", {"thread_idle": 901, "x": text}, {"Cookie": w.cookie, "X-CSRF": w.csrf})
        self.no(400, "too_big", "edit", **{**change, "text": "x" * 700000})
        self.assertEqual(self.get(t), t)

    # ---- the rewrite
    # Rule: CON-580
    # Rule: CON-581
    def test_a_rewrite_reads_everything_and_only_writes(self):
        w = self.start(on(".", hand("Never", "never")))
        sessions = len(w.sessions())
        photo, notes, film = self.upload("shot.png", PNG), self.upload("notes.txt", b"marked-notes"), self.upload("film.bin", b"\0\1marked-binary")
        t = self.add("marked-first fake-rewrite<<Better words>>", [photo, notes, film], title="marked-title", project="work", status="doing")
        got = self.rewrite(t)
        self.assertEqual((got["title"], got["text"], got["previous"], got["files"]), ("marked-title", "Better words", True, t["files"]))
        self.assertEqual((got["state"], got["status"], got["runs"], got["rewrite_error"]), ("open", "doing", [], ""))
        runs = w.runs("marked-first")
        self.assertEqual(len(runs), 1)
        call = json.dumps(runs[0]["call"])
        self.assertEqual((runs[0]["call"]["tools"], runs[0]["images"]), ([], ["image/png"]))
        for word in ("marked-title", "marked-notes", "film.bin"):
            self.assertIn(word, call)
        self.assertNotIn("marked-binary", call)
        self.assertEqual((self.engines(), self.heard(), self.threads(), len(w.sessions())), ([], [], {}, sessions))
        only = self.add(title="only a title")
        self.no(409, "empty", "rewrite", task=only["id"], rev=only["rev"])

    # Rule: CON-580
    def test_a_rewrite_by_codex_leaves_no_session(self):
        w = self.start(main=False)
        self.post("/api/settings", task_rewrite_model="gpt-6-luna")
        sessions = len(w.sessions())
        got = self.rewrite(self.add("marked-codex fake-rewrite<<Better>>", [self.upload("shot.png", PNG)]))
        self.assertEqual((got["rewrite_error"], got["text"], len(got["files"])), ("", "Better", 1))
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
        for what, more in (("edit", {"text": "x"}), ("edit", {"title": "x"}), ("edit", {"status": "done"}), ("undo", {}), ("rewrite", {}), ("run", self.run_body(t)), ("archive", {}), ("remove", {})):
            self.no(409, "rewriting", what, **{"task": t["id"], "rev": now["rev"], **more})
        self.no(409, "rewriting", "archive", task=t["id"])  # an older page sends no revision
        self.assertEqual(now["can_run"], {"ok": False, "why": "rewriting"})
        self.assertFalse(self.ok("rewrite/cancel", task=t["id"])["rewriting"])
        self.assertTrue(until(10, lambda: not alive(w.runs("marked-slow")[0]["pid"])))
        after = self.get(t)
        self.assertEqual((after["text"], after["previous"], after["state"], after["rewrite_error"]), (t["text"], False, "open", ""))
        self.ok("edit", task=t["id"], rev=after["rev"], title="free again")

    # Rule: CON-580
    def test_a_rewrite_that_fails_leaves_the_task(self):
        w = self.start(task_rewrite_timeout=5)
        for text, why in (("marked-a fake-limit", "limit"), ("marked-b fake-broken", "failed"), ("marked-c fake-slow=60", "timeout"), ("marked-d fake-empty", "failed")):
            t = self.add(text)
            got = self.rewrite(t)
            self.assertEqual((got["rewrite_error"], got["previous"], got["text"], got["state"]), (why, False, t["text"], "open"))
            self.assertEqual(self.ok("edit", task=t["id"], rev=got["rev"], title="x")["rewrite_error"], "")
        t = self.add("marked-kill fake-slow=60")
        self.ok("rewrite", task=t["id"], rev=t["rev"])
        self.assertTrue(until(20, lambda: w.runs("marked-kill")))
        self.again()
        time.sleep(2)
        got = self.get(t)
        self.assertEqual((got["rewriting"], got["previous"], got["text"], len(w.runs("marked-kill"))), (False, False, t["text"], 1))

    # Rule: CON-580
    def test_no_rewrite_by_an_engine_that_keeps_a_tool(self):
        w = self.start(main=False)
        for engine in ("claude", "codex"):
            (w.home / f"bad-{engine}").touch()
        got = self.rewrite(self.add("marked-tool"))
        self.assertEqual((got["rewrite_error"], got["text"], w.runs("marked-tool")), ("text_only", "marked-tool", []))

    # Rule: CON-581
    def test_the_own_text_comes_back_word_for_word(self):
        self.start(main=False)
        own = "marked-own  two spaces\n\nlast line fake-rewrite<<Better fake-rewrite<<x>>"
        t = self.add(own, [self.upload("a.txt", b"a")])

        def undo():
            return self.ok("undo", task=t["id"], rev=self.get(t)["rev"])["text"]

        self.no(409, "no_previous", "undo", task=t["id"], rev=t["rev"])
        first = self.rewrite(t)["text"]
        self.assertEqual(first, "Better fake-rewrite<<x")
        self.edit(t, status="doing")  # not a change of the text
        self.rewrite(t)  # again, and the owner changed nothing: the own text is still the one to go back to
        self.again()
        self.assertEqual(undo(), own)
        self.assertEqual(self.get(t)["files"], t["files"])
        self.assertNotEqual(undo(), own)
        self.assertEqual(undo(), own)
        # a rewrite that the owner then changed is kept too
        t = self.add("marked-a fake-rewrite<<AI text>>")
        self.rewrite(t)
        self.edit(t, text="AI text, and mine")
        self.assertEqual([undo(), undo()], ["marked-a fake-rewrite<<AI text>>", "AI text, and mine"])

    # Rule: CON-581
    def test_only_a_fresh_rewrite_offers_undo(self):
        self.start(main=False)
        t = self.add("marked-own fake-rewrite<<Better>>")
        self.assertIs(t.get("can_undo"), False)
        changed = self.rewrite(t)
        self.assertIs(changed["can_undo"], True)
        back = self.ok("undo", task=t["id"], rev=changed["rev"])
        self.assertEqual((back["text"], back["can_undo"]), (t["text"], False))
        self.rewrite(t)
        self.assertIs(self.edit(t, text="My new words")["can_undo"], False)

    # Rule: CON-591
    # Rule: CON-596
    def test_cancelled_and_archived_are_owner_choices(self):
        self.start(main=False)
        t = self.add("Keep this")
        t = self.edit(t, status="cancelled")
        self.again()
        self.assertEqual(self.get(t)["status"], "cancelled")
        kept = self.ok("archive", task=t["id"], rev=t["rev"])
        self.assertEqual((kept["archived"], kept["status"]), (True, "cancelled"))
        self.assertFalse(self.edit(t, status="done")["archived"])
        self.assertEqual(self.engines(), [])

    # Rule: CON-582
    # Rule: CON-586
    # Rule: CON-588
    # Rule: CON-596
    def test_ai_work_and_the_manual_tick_are_independent(self):
        self.start(on("marked-manual", hand("Part", "part")), on(done("Part"), end()))
        t = self.add("marked-manual", project="work", status="done")
        self.assertEqual(t["can_run"], {"ok": True, "why": ""})
        self.assertEqual(self.go(t)["status"], "done")
        self.assertEqual(self.wait(t, "done")["status"], "done")
        kept = self.store()["tasks"][t["id"]]  # the owner's word has its own place; `was` has a word an older console knows
        self.assertEqual((kept.get("status"), kept["manual_status"], kept["runs"][0]["was"]), (None, "done", "todo"))
        again = self.edit(t, status="todo")
        self.assertEqual(again["runs"][0]["state"], "done")
        self.play(on("marked-manual", hand("Second", "second")), on(done("Second"), end()))
        self.assertEqual(self.go(again)["status"], "todo")
        self.assertEqual(self.wait(again, "done")["status"], "todo")
        self.again()
        self.assertEqual(self.get(again)["status"], "todo")

    # Rule: CON-596
    def test_a_status_that_an_older_console_gave_by_a_run_stays(self):
        self.start(on("marked-old", hand("Part", "part")), on(done("Part"), end()))
        t = self.add("marked-old", project="work")
        self.go(t)
        self.assertEqual(self.wait(t, "done")["status"], "todo")
        # the status, the run's end and its `was`, then what the task shows: its own status is first, then the run says it
        cases = (("", "done", "todo", "done"), ("", "failed", "doing", "doing"), ("", "withdrawn", "doing", "doing"), ("", "failed", "", "todo"), ("todo", "done", "doing", "todo"))
        ids = [t["id"], *(self.add(f"older {n}")["id"] for n in range(1, len(cases)))]
        self.w.end()

        def old(doc):  # as the version before wrote them: it has no `manual_status`, and its run ticked the task
            run = doc["tasks"][t["id"]]["runs"][0]
            for n, (id, (status, state, was, _)) in enumerate(zip(ids, cases)):
                task = doc["tasks"][id]
                del task["manual_status"]
                task["status"] = status
                task["runs"] = [{**run, "id": f"r{n:016x}", "press": f"press-older-{n}", "state": state, "was": was}]
        before = self.store(old)["tasks"]
        self.w.start(on=False)
        want = [c[3] for c in cases]
        self.assertEqual([self.get(i)["status"] for i in ids], want)
        self.assertEqual(self.store()["tasks"], before)  # to look changes nothing
        self.assertEqual([self.edit({"id": i}, title="Another name")["status"] for i in ids], want)
        self.again()
        self.assertEqual([self.get(i)["status"] for i in ids], want)
        after = self.store()["tasks"]
        self.assertEqual([after[i]["manual_status"] for i in ids], want)
        self.assertEqual([after[i]["runs"] for i in ids], [before[i]["runs"] for i in ids])  # what the runs were is never written again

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
        for status in ("todo", "doing", "done", "cancelled"):  # the archive stops a run, the owner's word never does
            self.assertEqual(self.edit(t, status=status)["can_run"], {"ok": True, "why": ""})
            kept = self.ok("archive", task=t["id"], rev=self.get(t)["rev"])
            self.assertEqual((kept["status"], kept["can_run"]), (status, {"ok": False, "why": "archived"}))
            self.no(409, "done", "run", **self.run_body(t))  # the code an older page knows
            self.assertEqual(self.get(t), kept)
        self.assertEqual(self.edit(t, status="todo")["can_run"], {"ok": True, "why": ""})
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
        self.assertEqual((out["state"], out["status"], out["can_run"]["ok"]), ("open", "todo", True))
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
        cut, after = self.add("marked-cut", project="work", status="doing"), self.add("marked-next", project="work")
        self.go(cut)
        self.wait(cut, lambda t: t["runs"][0]["threads"])
        self.go(after)
        self.again()
        got = self.wait(cut, "failed")
        self.assertEqual((got["why"], len(got["runs"]), got["can_run"]["ok"], got["text"], got["status"]), ("interrupted", 1, True, cut["text"], "doing"))
        self.assertEqual(self.wait(after, "done")["status"], "todo")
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
        t = self.add("marked-one\n\nmarked-two", [self.upload("plan.txt", b"marked-file")], project="work", title="The title")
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
        self.assertEqual([sent.count(x) for x in ("The title", "marked-one", "marked-two", "plan.txt)")], [1] * 4)  # each once
        path = re.search(r"Attached file: (/\S+)", sent)
        self.assertTrue(path, sent)
        with open(path.group(1), "rb") as f:
            self.assertEqual(f.read(), b"marked-file")
        audit = self.w.cli("audit", "5000")  # CON-594: the log knows the run, never its words
        self.assertIn(run["id"], audit)
        for word in ("marked-one", "marked-two", "The title"):
            self.assertNotIn(word, audit)

    # Rule: CON-585
    def test_a_task_of_only_a_title_runs(self):
        self.start(on("marked-only", hand("Part", "part")), on(done("Part"), end()))
        t = self.add(title="marked-only a title", project="work")
        self.assertTrue(t["can_run"]["ok"])
        self.go(t)
        self.assertEqual(self.wait(t, "done")["status"], "todo")
        [sent] = self.sent("marked-only")
        self.assertEqual(sent.count("marked-only a title"), 1)
        self.assertIn("no description", sent)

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
        self.assertEqual(t["status"], "todo")  # the owner's, not the run's
        for what, more in (*(("edit", x) for x in LOCKED), ("undo", {}), ("rewrite", {}), ("run", self.run_body(t)), ("archive", {}), ("remove", {})):
            self.no(409, "locked", what, **{"task": t["id"], "rev": t["rev"], **more})
        self.no(409, "locked", "archive", task=t["id"])  # an older page sends no revision
        self.assertEqual(self.get(t)["can_run"], {"ok": False, "why": "locked"})
        same = ("rev", "title", "project", "text", "files", "status", "archived")
        self.assertEqual({k: self.get(t)[k] for k in same}, {k: t[k] for k in same})

    # Rule: CON-586
    # Rule: CON-587
    # Rule: CON-588
    def test_a_task_at_work_is_locked_and_a_done_one_is_free(self):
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
        self.assertEqual((got["ask"], got["status"]), (None, "todo"))
        # over: the owner changes all of it, and the result stays
        got = self.edit(t, title="after it", text="marked-new")
        self.assertEqual((got["status"], got["state"], got["title"], got["text"], got["runs"][0]["result"]["text"]), ("todo", "done", "after it", "marked-new", "All of it is there"))
        got = self.edit(t, status="done")
        self.assertEqual((got["status"], got["state"], got["can_run"]["ok"], got["runs"][0]["state"]), ("done", "open", True, "done"))
        got = self.edit(t, status="todo")
        self.assertEqual((got["status"], got["state"], got["can_run"]["ok"], got["runs"][0]["state"]), ("todo", "open", True, "done"))
        self.again()
        self.assertEqual(self.get(t)["status"], "todo")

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
        self.again()
        self.assertEqual((self.get(t)["runs"], [(x["state"], x["archived"]) for x in self.list()]), (got["runs"], [("done", False)]))
        # archived by hand: still there to read, and back in the list with another status; it can go, and the chats stay
        self.assertTrue(self.ok("archive", task=t["id"])["archived"])
        self.assertEqual((self.get(t)["runs"], [x["archived"] for x in self.list()]), (got["runs"], [True]))
        back = self.edit(t, status="doing")
        self.assertEqual((back["archived"], back["status"], back["runs"]), (False, "doing", got["runs"]))
        kept = self.ok("archive", task=t["id"], rev=back["rev"])
        self.assertEqual((kept["archived"], kept["status"], kept["runs"]), (True, "doing", got["runs"]))
        self.assertEqual(self.ok("archive", task=t["id"], rev=back["rev"]), kept)  # the same press again
        self.ok("remove", task=t["id"], rev=kept["rev"])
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
            kept = self.ok("archive", task=t["id"], rev=got["rev"])
            self.assertEqual((kept["archived"], kept["status"], kept["state"], kept["runs"]), (True, "todo", "failed", got["runs"]))
            self.assertFalse(self.edit(t, title="editable", status="todo")["archived"])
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
    def test_what_is_not_at_work_is_archived_and_can_go(self):
        self.start(on("marked-run", hand("Part", "part wait 60")))
        draft, ticked = self.add("a draft", [self.upload("d.txt", b"d")]), self.add("by hand", status="done")
        running = self.add("marked-run", project="work")
        self.go(running)
        self.wait(running, "running")
        self.no(409, "locked", "archive", task=running["id"])
        self.no(409, "locked", "remove", task=running["id"], rev=self.get(running)["rev"])
        kept = self.ok("archive", task=draft["id"])
        self.assertEqual((kept["archived"], kept["status"]), (True, "todo"))
        for t in (kept, ticked):
            self.ok("remove", task=t["id"], rev=t["rev"])
        self.assertEqual([x["id"] for x in self.list()], [running["id"]])
        self.assertEqual(self.download(draft["files"][0]["id"])[0], 404)

    # ---- who gets in
    # Rule: CON-594
    def test_every_door_is_locked(self):
        w = self.start(main=False)
        t = self.add("marked-secret", [self.upload("marked-name.txt", b"x")], title="marked-title")
        posts = ["/api/tasks/" + x for x in ("add", "edit", "undo", "rewrite", "rewrite/cancel", "run", "withdraw", "archive", "remove")]
        for path in posts:  # the door is there
            status, got = w.page(path, {"task": "w0000000000000000"})
            self.assertIn((status, got.get("code")), ((400, "bad"), (400, "not_confirmed"), (404, "no_task")), path)
        w.page("/api/gateway", {"on": True})
        self.assertTrue(until(10, lambda: listens(w.gate)))
        body, full = json.dumps({"task": t["id"], "rev": t["rev"], "new": "new-of-a-thief", "title": "in", "text": "", "files": [], "status": "done"}), {"Cookie": w.cookie, "X-CSRF": w.csrf, "Content-Type": "application/json"}
        for path in ["/api/tasks", "/api/task?id=" + t["id"], *posts]:
            method = "POST" if path in posts else "GET"
            tries = {"no cookie": ({k: v for k, v in full.items() if k != "Cookie"}, w.port), "foreign": ({**full, "Origin": "https://evil.example"}, w.port), "gateway": (full, w.gate)}
            if method == "POST":
                tries["no csrf"] = ({k: v for k, v in full.items() if k != "X-CSRF"}, w.port)
            for name, (head, port) in tries.items():
                status, _, text = w.ask(path, method, body if method == "POST" else None, head, port)
                self.assertIn(status, (401, 403, 404, 405), (path, name))
                self.assertNotIn("marked-", text, (path, name))
        self.assertEqual((self.get(t), len(self.list())), (t, 1))
        audit = w.cli("audit", "5000")
        self.assertIn(t["id"], audit)
        for word in ("marked-secret", "marked-title"):
            self.assertNotIn(word, audit + w.log.read_text())


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
