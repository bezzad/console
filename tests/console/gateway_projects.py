"""Project chats on a private test server, with fake engines and fake accounts only."""
import json
import shutil
import unittest

from gateway_test import API, TMP, GatewayTest, Usage, alive, until
from profile_fakes import Internal

OPTIONS = "/api/v1/ai/options"
BODY = dict(source="MyApp", prompt="fake-project-answer", account="a1", project="work")
ANSWER = "line 1\n  line 2 \n"


class Projects(GatewayTest):
    def start(self, enabled=True, **env):
        w = self.world(self._testMethodName, **env)
        self.addCleanup(w.end)
        if enabled:
            w.settings(gateway_projects="true")
        w.start()
        self.assertEqual(w.page("/api/settings", {"resume_tick": 1})[0], 200)
        return w

    def submit(self, w, **fields):
        status, _, made = w.call(body={**BODY, **fields})
        self.assertEqual(status, 202, made)
        return made["request_id"]

    def live(self, w):
        row = until(10, lambda: next((x for x in w.page("/api/state")[1]["chats"] if x["busy"] and x["sid"]), None))
        self.assertTrue(row)
        live = w.chat(sid=row["sid"])
        self.addCleanup(live.close)
        return live

    def two_accounts(self):
        w = self.start()
        w.cli("accounts", "add", "a2", stdin="sk-ant-oat01-" + "b" * 40)
        self.assertEqual(w.page("/api/settings", {"default_account": "a1"})[0], 200)
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)
        return w

    # Rule: CON-571
    # Rule: CON-572
    def test_project_moves_only_before_work(self):
        w = self.two_accounts()
        for prior in ("partial", "acted", "streamed", "unclear"):
            self.ended(w.done("fake-project-limit " + prior, project="work"), "failed", "usage_limit")
        self.ended(w.done("fake-project-limit pinned", project="work", account="a1"), "failed", "usage_limit")
        body = dict(source="bot", project="work", prompt="fake-project-limit before-work", model="sonnet")
        rid = w.call(body=body, Idempotency_Key="move")[2]["request_id"]
        got = w.wait(rid)
        self.assertEqual((got["status"], got["result"], got["engine"]), ("completed", ANSWER, "claude"))
        self.assertEqual(w.call(body=body, Idempotency_Key="move")[2]["request_id"], rid)
        self.assertEqual((w.home / "fake.log").read_text().count("fake-project-limit"), 7)
        # A late usage read cannot undo a known refusal, even for a different request.
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)
        self.assertEqual(w.done("after-refusal")["status"], "completed")
        self.assertTrue(w.runs("after-refusal")[0]["token"].endswith("b" * 40))

    # Rule: CON-572
    def test_text_moves_in_a_new_empty_folder(self):
        w = self.two_accounts()
        got = w.done("fake-refuse fake-say done", model="sonnet")
        self.assertEqual((got["status"], got["result"], got["model"]), ("completed", "done", "claude-sonnet-9-1"))
        first, second = w.runs("fake-refuse")
        self.assertNotEqual(first["cwd"], second["cwd"])
        self.assertEqual(second["files"], [])
        self.assertTrue(first["token"] == w.token1 and second["token"].endswith("b" * 40))

    # Rule: CON-572
    def test_all_refuse_once_then_restart_and_cancel(self):
        w = self.two_accounts()
        rid = w.post("fake-limit all-refuse")
        self.assertTrue(until(12, lambda: len(w.runs("all-refuse")) == 2 and w.read(rid)["status"] == "queued"))
        w.end(kill=True)
        w.start()
        self.assertFalse(until(3, lambda: w.read(rid)["status"] != "queued"))
        self.assertEqual(len(w.runs("all-refuse")), 2)
        self.ended(w.call(f"{API}/{rid}/cancel", method="POST")[2], "cancelled", "cancelled_by_client")

    # Rule: CON-572
    def test_codex_refusal_and_queue_deadline(self):
        w = self.start()
        w.settings(gateway_queue_timeout=10)
        self.ended(w.done("fake-limit fake-partial", engine="codex"), "failed", "usage_limit")
        self.ended(w.done("fake-limit untouched", engine="codex"), "timeout", "queue_timeout")
        self.assertEqual(len(w.runs("untouched")), 1)

    # Rule: CON-570
    def test_gateway_minimum_saved_and_checked(self):
        w = self.start(False)
        # Existing settings and accounts, with no gateway_quota_min in the store.
        minimum = lambda: w.page("/api/gateway")[1].get("quota_min")
        self.assertEqual(minimum(), 2)
        for bad in (0, 100, -1, 2.5, "2", True, None):
            with self.subTest(bad=bad):
                self.assertEqual(w.page("/api/gateway", {"projects": True, "quota_min": bad})[0], 400)
                self.assertFalse(w.page("/api/gateway")[1]["projects"])
                self.assertEqual(minimum(), 2)
        for bad in ("0", "100", "2.5", "x"):
            self.assertNotEqual(w.cli("gateway", "gateway_quota_min", bad, ok=False)[0], 0)
        w.settings(gateway_quota_min=1)
        self.assertEqual(minimum(), 1)
        self.assertEqual(w.page("/api/gateway", {"quota_min": 99})[0], 200)
        w.end()
        w.start()
        self.assertEqual(minimum(), 99)
        state = w.page("/api/state")[1]
        self.assertEqual(state.get("gateway_quota_min"), 99)
        routing = state["routing"]
        self.assertEqual([routing[k] for k in ("quota_low", "quota_high", "quota_hysteresis")], [20, 50, 5])

    def room(self, w, left):
        Usage.full[w.token1] = (100 - left) / 100
        self.addCleanup(Usage.full.pop, w.token1, None)
        self.assertEqual(w.page("/api/usage/refresh", {})[0], 200)
        self.assertTrue(until(10, lambda: any(a["name"] == "a1" and (a.get("five_hour") or {}).get("used") == 100 - left
                                             for a in w.page("/api/usage")[1])))

    def request(self, w, project):
        return self.submit(w) if project else w.post("fake-say review", account="a1")

    # Rule: CON-570
    def test_gateway_remaining_quota(self):
        w = self.start()
        w.settings(gateway_read_rate=6000)  # allow status checks even when earlier cases time out
        for left in (17, 2, 1, 0):
            self.room(w, left)
            for project in (False, True):
                with self.subTest(left=left, project=project):
                    rid = self.request(w, project)
                    try:
                        if left >= 2:
                            until(10, lambda: w.read(rid)["status"] == "completed")
                            self.assertEqual(w.read(rid)["status"], "completed")
                        else:
                            self.assertFalse(until(2, lambda: w.read(rid)["status"] != "queued"))
                    finally:
                        w.call(f"{API}/{rid}/cancel", method="POST")

    # Rule: CON-570
    def test_gateway_minimum_wakes_waiters(self):
        w = self.start()
        self.assertEqual(w.page("/api/settings", {"resume_tick": 3600})[0], 200)
        self.room(w, 17)
        for project, cli in ((False, False), (True, False), (True, True)):
            with self.subTest(project=project, cli=cli):
                self.assertEqual(w.page("/api/gateway", {"quota_min": 20})[0], 200)
                rid = self.request(w, project)
                self.assertFalse(until(2, lambda: w.read(rid)["status"] != "queued"))
                if cli:
                    w.settings(gateway_quota_min=17)
                else:
                    self.assertEqual(w.page("/api/gateway", {"quota_min": 17})[0], 200)
                self.assertTrue(until(10, lambda: w.read(rid)["status"] == "completed"), w.read(rid)["status"])

    # Rule: CON-570
    def test_gateway_has_no_recovery_margin(self):
        w = self.start()
        self.room(w, 17)
        self.assertEqual(w.page("/api/gateway", {"quota_min": 22})[0], 200)
        rid = self.submit(w)
        self.assertFalse(until(2, lambda: w.read(rid)["status"] != "queued"))
        self.room(w, 22)  # still in the thread low band until 25%
        self.assertTrue(until(10, lambda: w.read(rid)["status"] == "completed"), w.read(rid)["status"])

    # CON-538
    def test_default_off(self):
        w = self.start(False)
        self.refused(w.call(body=BODY), 422, "projects_off")
        settings = w.page("/api/gateway")[1]
        self.assertEqual([settings[k] for k in ("projects", "project_mode", "project_parallel")], [False, "acceptEdits", 1])
        self.assertNotEqual(w.cli("gateway", "gateway_project_mode", "unsafe", ok=False)[0], 0)

    # CON-538
    def test_owner_settings(self):
        w = self.start(False)
        keys = ("projects", "project_mode", "project_parallel")
        for bad in ({"projects": 1}, {"projects": "true"}, {"projects": None}, {"project_mode": "unsafe"}, {"project_mode": 1}, {"project_mode": None},
                    {"project_parallel": 0}, {"project_parallel": 21}, {"project_parallel": 1.5}, {"project_parallel": "2"}, {"project_parallel": True}):
            with self.subTest(bad=bad):
                # a good value beside a bad one is not saved either
                self.assertEqual(w.page("/api/gateway", {"projects": True, "project_mode": "plan", "project_parallel": 2, **bad})[0], 400)
                kept = w.page("/api/gateway")[1]
                self.assertEqual([kept[k] for k in keys], [False, "acceptEdits", 1])
        self.assertEqual(w.page("/api/gateway", {"projects": True, "project_mode": "plan", "project_parallel": 2})[0], 200)
        saved = w.page("/api/gateway")[1]
        self.assertEqual([saved[k] for k in keys], [True, "plan", 2])

    # CON-538
    def test_client_cannot_change_permissions(self):
        w = self.start()
        for key in ("tools", "mode", "args", "env", "gateway_project_mode", "cwd", "environment"):
            self.refused(w.call(body={**BODY, key: "bypassPermissions"}), 400, "unknown_field")
        self.assertEqual(w.page("/api/gateway")[1]["queued"], 0)

    # CON-542
    def test_options(self):
        w = self.start(False)
        for header, code in [("Host", "host_refused"), ("Origin", "browser_refused"), ("Sec_Fetch_Mode", "browser_refused"), ("Via", "forwarded_refused")]:
            self.refused(w.call(OPTIONS, **{header: "other"}), 403, code)
        self.refused(w.call(OPTIONS, {}), 405, "method_not_allowed")
        status, _, data = w.call(OPTIONS)
        self.assertEqual(status, 200)
        self.assertEqual(set(data), {"accounts", "projects"})
        self.assertEqual(data["projects"], [])
        self.assertIn({"engine": "claude", "name": "a1", "usable": True}, data["accounts"])
        self.assertIn({"engine": "codex", "name": "pc", "usable": True}, data["accounts"])
        self.assertTrue(all(set(a) == {"engine", "name", "usable"} for a in data["accounts"]))
        w.settings(gateway_projects="true")
        w.page("/api/accounts/suspend", {"name": "a1", "suspended": True})
        data = w.call(OPTIONS)[2]
        self.assertIn({"engine": "claude", "name": "a1", "usable": False}, data["accounts"])
        self.assertEqual(data["projects"], ["work"])
        self.assertNotRegex(json.dumps(data), r"[/@]")

    # CON-539, CON-540
    def test_boundaries(self):
        w = self.start()
        w.settings(gateway_rate=600, gateway_files_max=2)
        (w.work / "dir").mkdir()
        (w.work / "escape").symlink_to(w.home)
        (w.work / "dangling").symlink_to(w.home / "missing")
        for project in ("missing", str(w.home), str(w.work / "dir"), str(w.work / "escape")):
            self.refused(w.call(body={**BODY, "project": project}), 422, "unknown_project")
        self.refused(w.call(body=dict(source="MyApp", prompt="hi", files=["a"])), 400, "invalid_field")
        for files in (None, "x", [None], [1], ["a", "b", "c"], ["x\0y"]):
            self.refused(w.call(body={**BODY, "files": files}), 400, "invalid_field")
        for file in ("../x", "dir/../x", str(w.work / "x"), "escape/other", "dangling", "C:\\outside", "..\\x"):
            with self.subTest(file=file):
                self.refused(w.call(body={**BODY, "files": [file]}), 422, "invalid_file")
        w.cli("projects", "add", "other", str(w.work))
        self.refused(w.call(body={**BODY, "project": str(w.work)}), 422, "project_ambiguous")
        folder = w.home / "gone"
        folder.mkdir()
        w.cli("projects", "add", "gone", str(folder))
        folder.rmdir()
        self.refused(w.call(body={**BODY, "project": "gone"}), 422, "project_missing")

    # CON-541
    def test_permission_and_question(self):
        w = self.start()
        w.cli("memory", "add", "--project", "work", "project-memory")
        target = w.work / "target.py"
        target.touch()
        rid = self.submit(w, prompt="fake-project-ask", system_prompt="system-extra", title="Review", files=[target.name])
        live = self.live(w)
        perm = live.until(lambda e: e.get("t") == "permission")
        self.assertEqual((perm["id"], w.read(rid)["status"]), ("cmd", "running"))
        live.send(t="perm", id="cmd", allow=False)
        live.until(lambda e: e.get("t") == "question")
        self.assertEqual(w.read(rid)["status"], "running")
        live.send(t="answer", id="pick", answers={"Which?": "Blue"})
        self.assertEqual(w.wait(rid)["result"], ANSWER)
        row = next(x for x in w.sessions() if x["title"] == "Review")
        self.assertEqual((row["source"], row["project"]), ("app:MyApp", "work"))
        run = next(x for x in map(json.loads, (w.home / "fake.log").read_text().splitlines()) if "argv" in x)
        self.assertTrue(run["token"] == w.token1)
        self.assertEqual(run["cwd"], str(w.work))
        self.assertIn("acceptEdits", run["argv"])
        self.assertNotIn("--safe-mode", run["argv"])

    # CON-541
    def test_internal_command_and_path(self):
        server = Internal()
        self.addCleanup(server.end)
        w = self.start(FAKE_INTERNAL=server.url)
        w.settings(gateway_project_mode="bypassPermissions")
        link = w.home / "alias"
        link.symlink_to(w.work)
        rid = self.submit(w, project=str(link), prompt="fake-project-network")
        self.assertEqual(w.wait(rid)["result"], ANSWER)
        self.assertEqual(server.calls, [("GET", "/")])

    # CON-541
    def test_codex(self):
        w = self.start()
        fields = dict(account="pc", engine="codex", project=str(w.work))
        rid = self.submit(w, **fields, prompt="keep me\nsay first\\nsecond", system_prompt="extra-rule", files=["readme.md"])
        self.assertEqual(w.wait(rid)["result"], "first\nsecond")
        run = next(x for x in map(json.loads, (w.home / "codex.log").read_text().splitlines()) if "prompt" in x)
        self.assertIn(str(w.work), run["argv"])
        self.assertIn("readme.md", run["prompt"])
        self.assertIn("extra-rule", run["prompt"])
        self.assertNotIn("extra-rule", str(run["argv"]))
        self.assertIn("deny", str(run["argv"]))
        w.settings(gateway_project_mode="auto")
        self.refused(w.call(body={**BODY, **fields}), 422, "mode_unsupported")

    # CON-540, CON-543
    def test_separate_slots_and_recheck(self):
        w = self.start()
        rid = self.submit(w, prompt="fake-project-hold")
        child = w.work / "child"
        self.assertTrue(until(10, child.exists))
        (w.work / "src").mkdir()
        queued = self.submit(w, files=["src/a.py"])
        text = w.post("fake-say quick", source="MyApp", engine="codex")
        self.assertEqual(w.wait(text, seconds=15)["result"], "quick")
        self.assertEqual(w.read(queued)["status"], "queued")
        (w.work / "src").rmdir()
        (w.work / "src").symlink_to(w.home)
        self.live(w).send(t="interrupt")
        self.ended(w.wait(rid), "cancelled", "cancelled_by_owner")
        self.assertTrue(until(5, lambda: not alive(int(child.read_text()))))
        self.ended(w.wait(queued), "failed", "invalid_file")

    # CON-543
    def test_stop_tree(self):
        w = self.start()
        for how in ("cancel", "timeout", "off"):
            with self.subTest(how):
                child = w.work / "child"
                child.unlink(missing_ok=True)
                rid = self.submit(w, prompt="fake-project-hold", timeout_seconds=10)
                self.assertTrue(until(10, child.exists))
                if how == "cancel":
                    w.call(f"{API}/{rid}/cancel", method="POST")
                    self.ended(w.wait(rid), "cancelled", "cancelled_by_client")
                elif how == "timeout":
                    self.ended(w.wait(rid), "timeout", "run_timeout")
                else:
                    w.page("/api/gateway", {"on": False})
                self.assertTrue(until(5, lambda: not alive(int(child.read_text()))))

    # CON-543
    def test_restart_once(self):
        w = self.start()
        key = dict(Idempotency_Key="fixed")
        body = {**BODY, "prompt": "fake-project-hold"}
        rid = w.call(body=body, **key)[2]["request_id"]
        self.assertTrue(until(10, (w.work / "child").exists))
        queued = self.submit(w)
        self.assertEqual(w.read(queued)["status"], "queued")
        w.end(kill=True)
        w.start()
        self.ended(w.read(rid), "failed", "interrupted_by_restart")
        self.assertEqual(w.wait(queued)["result"], ANSWER)
        self.assertEqual(w.call(body=body, **key)[2]["request_id"], rid)
        self.refused(w.call(body={**body, "files": ["b"]}, **key), 409, "idempotency_conflict")
        self.assertEqual((w.home / "fake.log").read_text().count("fake-project-hold"), 1)


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
