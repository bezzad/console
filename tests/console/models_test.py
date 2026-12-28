"""CON-551 to CON-555: the model lists come from each account's own program, once a day or on a press. Fake programs only."""
import json
import shutil
import time
import unittest

from gateway_test import TMP, GatewayTest, until

ALL = ["low", "medium", "high", "xhigh", "max"]


def gpt(name, levels=("low", "high"), **more):
    return {"id": name, "model": name, "displayName": name.upper(), "hidden": False, "defaultReasoningEffort": "high",
            "supportedReasoningEfforts": [{"reasoningEffort": x, "description": ""} for x in levels], **more}


def claude(name, full="", levels=ALL):
    return {"value": name, "displayName": name.title(), "description": "", "supportsEffort": bool(levels), "supportedEffortLevels": list(levels),
            **({"resolvedModel": full} if full else {})}


ALIASES = [claude("default", "claude-opus-9-1"), claude("opus", "claude-opus-9-1"), claude("sonnet", "claude-sonnet-9-1"), claude("haiku", "claude-haiku-9-1")]


class Models(GatewayTest):
    def start(self, daily=24, **more):
        """A console with the Claude account a1 and the PC's Codex; both have a good list."""
        w = self.world(self._testMethodName)
        self.addCleanup(w.end)
        self.w, w.daily = w, 0
        self.answers = {}
        self.claude(ALIASES + [claude("claude-nova-7", levels=["low", "high"]), claude("claude-old-1")])
        self.codex([gpt("gpt-a", ["low", "high", "max", "ultra"]), gpt("gpt-old")])
        w.start(on=False)
        self.settings(models_refresh_hours=daily, **more)
        return w

    def settings(self, **kv):
        self.assertEqual(self.w.page("/api/settings", kv)[0], 200)

    def claude(self, models=None, token=None, **more):
        self.answers[token or self.w.token1] = {**({"models": models} if models else {}), **more}
        (self.w.home / "claude-models.json").write_text(json.dumps(self.answers))

    def codex(self, *pages, **more):
        (self.w.home / ".codex/models.json").write_text(json.dumps({"pages": pages or [[]], **more}))

    def models(self):
        return self.w.page("/api/state")[1]["models"]

    def refresh(self):
        return self.models().get("refresh") or {}

    def read(self):
        """Every read so far: (Claude's, Codex's)."""
        def lines(path):
            try:
                return [json.loads(x) for x in path.read_text().splitlines()]
            except OSError:
                return []
        return [x for x in lines(self.w.home / "claude-models.log") if x["token"]], [x for x in lines(self.w.home / "codex.log") if x.get("rpc") == "model/list"]

    def good(self):
        """Wait for the first good read of both engines."""
        got = until(20, lambda: (r := self.refresh()).get("at", {}).get("claude") and r["at"].get("codex") and not r["running"] and r)
        self.assertTrue(got, (self.models(), self.w.log.read_text()[-1500:]))
        return self.models()

    def press(self):
        status, got = self.w.page("/api/models/refresh", {})
        self.assertEqual(status, 200, got)
        self.assertTrue(until(30, lambda: not self.refresh().get("running", True)), self.refresh())
        return self.models()

    def why(self, engine):
        return [x["why"] for x in self.refresh()["failed"] if x["engine"] == engine]

    # CON-551
    def test_the_models_come_from_each_program(self):
        w = self.start(daily=0)
        self.codex([gpt("gpt-a"), gpt("gpt-secret", hidden=True), gpt("bad name;rm")], [gpt("gpt-b")])
        self.claude(ALIASES + [claude("claude-nova-7"), claude("-p"), claude("opus[1m]", "claude-opus-9-1[1m]")])
        self.settings(models_refresh_hours=24)
        m = self.good()
        self.assertEqual(m["codex"], ["default", "gpt-a", "gpt-b"])  # the names a new console starts with are no more (CON-290)
        self.assertEqual(m["claude"], ["default", "opus", "sonnet", "haiku", "claude-nova-7", "opus[1m]"])
        self.assertEqual(m["names"]["opus"], "claude-opus-9-1")
        claude_reads, codex_reads = self.read()
        self.assertEqual({(x["type"], x["ask"]) for x in claude_reads}, {("control_request", "initialize")})  # never a message to a model
        self.assertEqual([(x["params"] or {}).get("cursor") for x in codex_reads], [None, "1"])
        rpcs = {json.loads(x).get("rpc") for x in (w.home / "codex.log").read_text().splitlines() if json.loads(x).get("rpc")}
        self.assertLessEqual(rpcs, {"start", "initialize", "initialized", "model/list", "account/rateLimits/read"})  # the page reads the quota
        self.assertNotIn("made-up@example.test", json.dumps(w.page("/api/state")[1]))
        self.assertNotIn(w.token1, json.dumps(w.page("/api/state")[1]))

    # CON-552
    def test_once_a_day_and_not_again_after_a_restart(self):
        w = self.start()
        before = self.good()["refresh"]["at"]
        count = [len(x) for x in self.read()]
        self.assertEqual(count, [1, 1])
        w.end()
        w.daily = 24  # the restarted console looks at once
        w.start(on=False)
        time.sleep(3)
        m = self.models()
        self.assertEqual([len(x) for x in self.read()], count)
        self.assertEqual(m["refresh"]["at"], before)
        self.assertIn("gpt-a", m["codex"])
        self.assertIn("claude-nova-7", m["claude"])

    # CON-552
    def test_off_reads_nothing_and_a_failed_read_is_tried_again(self):
        self.start(daily=0, models_refresh_retry=2, models_refresh_check=1)
        time.sleep(3)
        self.assertEqual(self.read(), ([], []))
        self.claude(mode="error")
        self.settings(models_refresh_hours=24)
        self.assertTrue(until(20, lambda: self.refresh().get("failed")), self.models())
        self.claude(ALIASES + [claude("claude-late-1")])
        self.assertTrue(until(20, lambda: "claude-late-1" in self.models()["claude"]), self.refresh())
        self.assertEqual(self.refresh()["failed"], [])
        self.assertEqual(len(self.read()[1]), 1)  # Codex was good: not read again

    # CON-553
    def test_a_press_reads_now_and_shows_the_progress(self):
        w = self.start()
        self.good()
        self.codex([gpt("gpt-a"), gpt("gpt-new")], delay=2)
        first = w.page("/api/models/refresh", {})
        self.assertEqual(first[0], 200)
        self.assertEqual((first[1]["refresh"]["running"], first[1]["refresh"]["total"]), (True, 3))  # the PC's own Claude, a1 and the PC's Codex
        self.assertEqual(w.page("/api/models/refresh", {})[0], 200)  # a second press starts no second run
        self.assertTrue(until(10, lambda: self.refresh()["done"] == 2))  # Claude is done, Codex still works
        self.assertTrue(until(20, lambda: not self.refresh()["running"]))
        self.assertIn("gpt-new", w.page("/api/models")[1]["codex"])
        self.assertEqual([len(x) for x in self.read()], [2, 2])
        self.assertEqual(w.ask("/api/models/refresh", "POST", "{}", {"Cookie": w.cookie, "Content-Type": "application/json"}, w.port)[0], 403)  # no CSRF token
        self.assertEqual(w.ask("/api/models", port=w.port)[0], 401)

    # CON-553
    def test_a_failed_account_says_why_and_the_others_are_new(self):
        w = self.start()
        self.good()
        w.cli("accounts", "add", "b1", stdin="sk-ant-oat01-" + "b" * 40)
        self.claude(mode="signedout", token="sk-ant-oat01-" + "b" * 40)
        self.codex([gpt("gpt-a"), gpt("gpt-new")])
        m = self.press()
        self.assertEqual([(x["engine"], x["account"], x["why"]) for x in m["refresh"]["failed"]], [("claude", "b1", "signed_out")])  # never the PC's own, which nobody uses
        self.assertIn("gpt-new", m["codex"])

    # CON-554
    def test_a_retired_model_goes_and_what_the_owner_set_stays(self):
        self.start()
        m = self.good()
        self.assertIn("gpt-old", m["codex"])
        self.assertIn("claude-old-1", m["claude"])
        self.settings(codex_models=["gpt-mine"], claude_models=["claude-mine-1"], models_off={"claude": ["claude-nova-7"], "codex": ["gpt-a"]})
        self.codex([gpt("gpt-a")])
        self.claude(ALIASES + [claude("claude-nova-7")])
        m = self.press()
        self.assertEqual(m["all"]["codex"], ["default", "gpt-a", "gpt-mine"])  # Codex: at once
        self.assertIn("claude-old-1", m["all"]["claude"])  # Claude: not after one answer
        m = self.press()
        self.assertEqual(m["all"]["claude"], ["default", "opus", "sonnet", "haiku", "claude-nova-7", "claude-mine-1"])
        self.assertEqual((m["off"], m["custom"]), ({"claude": ["claude-nova-7"], "codex": ["gpt-a"]}, {"claude": ["claude-mine-1"], "codex": ["gpt-mine"]}))
        self.assertNotIn("claude-nova-7", m["claude"])  # still off

    # CON-554
    def test_an_answer_that_is_not_good_changes_nothing(self):
        self.start(models_refresh_timeout=3, models_missing_reads=1)
        before = self.good()
        lists = lambda m: (m["all"], m["codex_efforts"], m["refresh"]["at"])
        for codex, mine, why in (
                (dict(mode="error"), dict(mode="error"), ("failed", "failed")),
                (dict(mode="cut", pages=[[gpt("gpt-a")], [gpt("gpt-old")]]), dict(mode="signedout"), ("partial", "signed_out")),
                (dict(mode="nomethod"), dict(models=ALIASES), ("unsupported", "partial")),  # Claude: only the aliases, no full name
                (dict(pages=[[]]), dict(models=[claude("default")]), ("empty", "empty")),
                (dict(mode="hang"), dict(mode="hang"), ("timeout", "timeout"))):
            (self.w.home / ".codex/models.json").write_text(json.dumps(codex))
            self.answers = {self.w.token1: mine}
            self.claude(**mine)
            got = self.press()
            self.assertEqual((self.why("codex"), self.why("claude")), ([why[0]], [why[1]]))
            self.assertEqual(lists(got), lists(before), why)
        self.assertNotIn("made-up secret", json.dumps(got))
        # Codex answers, but its server confirmed that list an hour ago
        cache = self.w.home / ".codex/models_cache.json"
        cache.write_text(json.dumps({"fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 3600)), "models": [{"slug": "gpt-a", "visibility": "list"}]}))
        self.codex([gpt("gpt-a")], mode="old")
        got = self.press()
        self.assertEqual(self.why("codex"), ["stale"])
        self.assertEqual(lists(got)[:2], lists(before)[:2])

    # CON-555
    def test_names_levels_and_what_an_account_lacks(self):
        w = self.start(daily=0)
        w.cli("accounts", "add", "small", stdin="sk-ant-oat01-" + "s" * 40)
        self.claude(ALIASES + [claude("claude-other-1")], token="sk-ant-oat01-" + "s" * 40)
        self.settings(models_refresh_hours=24, claude_models=["claude-mine-1"])
        m = self.good()
        self.assertEqual(m["claude_efforts"]["claude-nova-7"]["levels"], ["low", "high"])
        self.assertEqual(m["codex_efforts"]["gpt-a"], {"default": "high", "levels": ["low", "high", "max"]})  # CON-352: Max where the model lists it, never ultra
        self.assertEqual(m["labels"]["gpt-a"], "GPT-A")
        self.assertEqual(m["lacks"]["claude"], {"a1": ["claude-other-1"], "small": ["claude-nova-7", "claude-old-1"]})
        chat = w.chat(cwd=str(w.work), project="work", engine="codex", model="gpt-a", effort="max", mode="default", codex_account="pc")
        self.addCleanup(chat.close)
        self.assertEqual(chat.until(lambda e: e.get("t") == "state")["effort"], "max")
        chat.send(t="config", engine="codex", model="gpt-unknown", effort="max")
        self.assertEqual(chat.until(lambda e: e.get("t") == "state" and e.get("model") == "gpt-unknown")["effort"], "xhigh")


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
