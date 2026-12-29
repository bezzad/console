"""CON-557 to CON-562: one place says which account gets work. Fake programs, fake accounts and temp folders only."""
import hashlib
import json
import shutil
import time
import unittest

from gateway_test import TMP, GatewayTest, Usage, until


class Accounts(GatewayTest):
    def start(self, *names, claude="out", default=None, **more):
        """A console with a main session on Codex and the Claude accounts a1 and `names`; `claude`: this computer's own sign-in."""
        w = self.world(self._testMethodName.replace("test_", "acc_"))
        self.addCleanup(w.end)
        self.w = w
        (w.home / "claude-auth").write_text(claude)
        self.token = {"pc": "", "a1": w.token1}
        for n in names:
            self.token[n] = f"sk-ant-oat01-{n}-" + self._testMethodName.replace("_", "") + "c" * 20
            w.cli("accounts", "add", n, stdin=self.token[n])
        self.names = {v: k for k, v in self.token.items()}
        w.start(on=False)
        if default:
            self.post("/api/settings", default_account=default)
        self.post("/api/settings", resume_tick=1, route_cooldown=1, **more)
        self.post("/api/settings", default_codex_account="pc")  # the main session's engine
        return w

    def post(self, path, **body):
        status, got = self.w.page(path, body)
        self.assertEqual(status, 200, got)
        return got

    def refuse(self, *names, how=""):
        """Claude refuses the sign-in of these accounts; `tool`: only after a tool ran."""
        (self.w.home / "claude-out.json").write_text(json.dumps({self.token[n]: how for n in names}))

    def renew(self, name):
        """The owner signs in to this account again."""
        self.token[name] = f"sk-ant-oat01-{name}-{time.monotonic_ns()}-" + "n" * 20
        self.names[self.token[name]] = name
        self.post("/api/accounts/add", name=name, token=self.token[name])

    def main(self):
        w = self.w
        self.c = c = w.chat(cwd=str(w.work), project="work", engine="codex", model="default", effort="default", mode="default", codex_account="pc")
        self.addCleanup(c.close)
        c.send(t="send", id="m0", text="say hello, keep me")
        self.sid = c.until(lambda e: e.get("sid") and e.get("t") in ("init", "state"))["sid"]
        c.until(lambda e: e.get("t") == "done")
        return c

    def say(self, *lines):
        """The main session answers these lines. Codex takes no message while it answers: then it is sent again."""
        for _ in range(100):
            mid = "m" + str(time.monotonic_ns())
            self.c.send(t="send", id=mid, text="say " + "\\n".join(lines))
            if self.c.until(lambda e: e.get("t") == "ack" and e.get("id") == mid)["ok"]:
                return
            time.sleep(0.1)
        self.fail("the main session took no message")

    def hand(self, title, task, **more):
        self.say("[[console:thread]] " + json.dumps({"title": title, "task": task, **more}))

    def threads(self):
        return {t["title"]: t for t in self.w.page("/api/threads?sid=" + self.sid)[1]["threads"]}

    def wait(self, title, what, seconds=30):
        test = what if callable(what) else lambda t: t["state"] == what
        got = until(seconds, lambda: (t := self.threads().get(title)) and test(t) and t)
        self.assertTrue(got, (self.threads().get(title), self.runs(), self.told("")[-3:]))
        return got

    def log(self, name):
        try:
            return [json.loads(x) for x in (self.w.home / name).read_text().splitlines()]
        except OSError:
            return []

    def runs(self):
        """The accounts of the Claude processes that were started, in order: only threads run on Claude here."""
        return [self.names.get(x["token"], "?") for x in self.log("fake.log") if "argv" in x]

    def told(self, part):
        """What the main session heard from the console about its threads."""
        return [x["prompt"] for x in self.log("codex.log") if x.get("prompt", "").rfind("[Console thread]") >= 0 and part in x["prompt"]]

    def account(self, name, engine="accounts"):
        return next((a for a in self.w.page("/api/state")[1][engine] if a["name"] == name), None)

    def out(self, name, engine="accounts"):
        return (self.account(name, engine) or {}).get("signed_out")

    # Rule: CON-557
    def test_the_hidden_sign_in_never_takes_work(self):
        w = self.start()
        self.refuse("pc")
        self.main()
        self.hand("One", "worker one", engine="claude")
        self.hand("Two", "worker two", engine="claude")
        self.wait("One", "done")
        self.wait("Two", "done")
        self.assertEqual(set(self.runs()), {"a1"})
        on = w.page("/api/models")[1]["claude"]
        for x in self.log("fake.log"):
            if "argv" in x and "--model" in x["argv"]:
                self.assertIn(x["argv"][x["argv"].index("--model") + 1], on)

    # Rule: CON-557
    def test_the_hidden_sign_in_that_works_is_not_picked_either(self):
        self.start(claude="in")
        self.main()
        self.hand("One", "worker one", engine="claude")
        self.wait("One", "done")
        self.assertEqual(self.runs(), ["a1"])

    # Rule: CON-557
    def test_the_only_sign_in_still_works(self):
        w = self.start(claude="in")
        self.post("/api/accounts/remove", name="a1")
        self.main()
        self.hand("One", "worker one", engine="claude")
        self.wait("One", "done")
        self.assertEqual(self.runs(), ["pc"])

    # Rule: CON-558
    # Rule: CON-561
    def test_a_refused_sign_in_goes_on_elsewhere_once_and_stays_out(self):
        w = self.start("b1", default="a1")
        worker = hashlib.md5(b"one").hexdigest()
        worker = f"{worker[:8]}-{worker[8:12]}-{worker[12:16]}-{worker[16:20]}-{worker[20:32]}"
        folder = w.home / "projects" / str(w.work).replace("/", "-")
        folder.mkdir(parents=True, exist_ok=True)
        self.refuse("a1", how="tool")
        self.main()
        (folder / (worker + ".jsonl")).write_text(json.dumps({"type": "user", "cwd": str(w.work), "sessionId": worker, "message": {"role": "user", "content": "worker one"}}) + "\n")
        self.hand("One", "worker one", engine="claude")
        self.wait("One", "done")
        self.assertEqual(self.runs(), ["a1", "b1"])
        last = [x["argv"] for x in self.log("fake.log") if "argv" in x][-1]
        self.assertEqual(last[last.index("--resume") + 1], worker)  # the same session
        sent = [str(x["message"]["content"]) for x in self.log("fake.log") if x.get("message")]
        self.assertEqual(len(sent), 2, sent)
        self.assertIn("check what was already done", sent[1])
        self.assertTrue(until(20, lambda: self.told('"a1"')))
        self.assertIn("sign", self.told('"a1"')[0])
        self.assertIs(self.out("a1"), True)
        self.assertIs(self.out("b1"), False)
        self.hand("Two", "worker two", engine="claude")
        self.wait("Two", "done")
        self.assertEqual(self.runs()[2:], ["b1"])
        # also after a restart
        Usage.errors[self.token["a1"]] = 401
        self.c.close()
        w.end()
        w.start(on=False)
        self.assertIs(self.out("a1"), True)
        self.c = w.chat(sid=self.sid)  # the same main session: only that one hands out tasks
        self.addCleanup(self.c.close)
        self.c.until(lambda e: e.get("t") == "state")
        self.hand("Three", "worker three", engine="claude")
        self.wait("Three", "done")
        self.assertEqual(self.runs()[3:], ["b1"])
        # a new sign-in: it may work again
        self.renew("a1")
        self.assertIs(self.out("a1"), False)
        self.hand("Four", "worker four", engine="claude", account="a1")
        self.wait("Four", "done")
        self.assertEqual(self.runs()[4:], ["a1"])
        kept = w.cli("audit", "5000")
        for token in self.names:
            self.assertFalse(token and token in kept)

    # Rule: CON-558
    def test_only_a_refused_sign_in_takes_an_account_out(self):
        w = self.start("b1", "d1")
        Usage.errors.update({self.token["b1"]: 401, self.token["d1"]: 500})
        w.page("/api/usage?fresh=1")
        self.assertTrue(until(20, lambda: self.out("b1") is True), self.account("b1"))
        self.assertIs(self.out("d1"), False)
        self.main()
        self.hand("Wall", "hit the wall", engine="claude", account="a1")
        self.wait("Wall", "limited")
        self.assertIs(self.out("a1"), False)
        # it answers again: it is back
        del Usage.errors[self.token["b1"]]
        w.page("/api/usage?fresh=1")
        self.assertTrue(until(20, lambda: self.out("b1") is False), self.account("b1"))

    # Rule: CON-558
    # Rule: CON-561
    def test_a_refused_codex_sign_in(self):
        w = self.start()
        for n in ("cx", "cy"):
            self.post("/api/codex-accounts/add", name=n, way="key", key="made-up-key-" + n)
            w.quota(n, 0)
        w.quota("pc", 100)  # no room beside the main session, which stays there
        self.post("/api/settings", main_limit_switch=0)
        w.page("/api/codex-usage?fresh=1")
        (w.home / "codex-out").write_text("cx")
        self.main()
        self.hand("One", "worker one", engine="codex")
        self.wait("One", "done")
        # its first turn was refused before it had a session: the open chat itself moves
        homes = [x["home"].rsplit("/", 1)[-1] for x in self.log("codex.log") if "You are a thread" in x.get("prompt", "") or "Go on with your task" in x.get("prompt", "")]
        self.assertEqual(homes, ["cx", "cy"])
        self.assertIs(self.out("cx", "codex_accounts"), True)
        self.assertIs(self.out("cy", "codex_accounts"), False)

    # Rule: CON-561
    def test_a_refused_codex_task_goes_on_on_claude(self):
        w = self.start()
        self.post("/api/codex-accounts/add", name="cx", way="key", key="made-up-key-cx")
        w.quota("cx", 0)
        w.quota("pc", 100)
        self.post("/api/settings", main_limit_switch=0)
        w.page("/api/codex-usage?fresh=1")
        (w.home / "codex-out").write_text("cx")
        self.post("/api/accounts/suspend", name="a1", suspended=True)  # first only Codex can take it
        self.main()
        self.hand("One", "worker one", category="edit", complexity="low")  # CON-400: without a spec it keeps its engine
        self.assertTrue(until(30, lambda: self.out("cx", "codex_accounts") is True), self.threads())
        self.wait("One", "queued")
        self.assertEqual(self.runs(), [])
        self.post("/api/accounts/suspend", name="a1", suspended=False)
        self.wait("One", "done")
        self.assertEqual(self.runs(), ["a1"])
        workers = [x["home"].rsplit("/", 1)[-1] for x in self.log("codex.log") if "You are a thread" in x.get("prompt", "") or "Go on with your task" in x.get("prompt", "")]
        self.assertEqual(workers, ["cx"])

    # Rule: CON-559
    def test_a_deleted_default_is_gone_at_once_and_after_a_restart(self):
        w = self.start("b1", default="a1", claude="in")
        chat = w.chat(cwd=str(w.work), engine="claude", account="a1", model="sonnet")
        self.addCleanup(chat.close)
        chat.until(lambda e: e.get("t") == "state")
        self.assertTrue(until(10, lambda: self.runs() == ["a1"]), self.runs())  # an open chat starts its Claude
        self.post("/api/settings", default_account="a1")
        state = self.post("/api/accounts/remove", name="a1")
        self.assertEqual((state["default_account"], state["default_engine"]), ("b1", "claude"))
        self.assertNotIn("a1", [a["name"] for a in state["accounts"]])
        self.assertNotIn("a1", [a["name"] for a in w.page("/api/usage")[1]])
        chat.send(t="send", id="x1", text="plain hello")
        said = chat.until(lambda e: "a1" in str(e.get("text", "")) or e.get("t") in ("assistant", "done"))
        self.assertIn("not there", said.get("text", ""), said)
        self.assertEqual(self.runs(), ["a1"])
        w.end()
        w.start(on=False)
        self.assertEqual(w.page("/api/state")[1]["default_account"], "b1")

    # Rule: CON-559
    def test_the_last_account_is_deleted(self):
        w = self.start(default="a1", claude="out")
        self.post("/api/codex-accounts/add", name="cx", way="key", key="made-up-key-cx")
        self.post("/api/settings", default_account="a1")
        self.assertTrue(until(10, lambda: w.page("/api/state")[1]["signed_in"]["claude"] is False))
        state = self.post("/api/accounts/remove", name="a1")
        self.assertEqual((state["default_engine"], state["default_codex_account"], state["default_account"]), ("codex", "cx", "pc"))

    # Rule: CON-560
    # Rule: CON-561
    def test_an_account_deleted_while_tasks_wait(self):
        self.start("b1", default="b1", thread_max=1)
        self.main()
        self.hand("First", "worker first wait 8", engine="claude", account="a1")
        self.wait("First", "working")
        self.hand("Pinned", "worker pinned", engine="claude", account="b1")
        self.hand("Free", "worker free", engine="claude")
        self.wait("Pinned", "queued")
        self.wait("Free", "queued")
        self.post("/api/accounts/remove", name="b1")
        self.wait("Free", "done")
        got = self.wait("Pinned", lambda t: t["route"]["wait"] == "account")
        self.assertIn("b1", got["route"]["wait_why"])
        self.assertIn("not there", got["route"]["wait_why"])
        self.assertEqual(got["route"].get("accounts"), [{"engine": "claude", "name": "b1", "why": "removed"}])  # CON-565
        self.assertEqual(self.runs(), ["a1", "a1"])
        self.assertTrue(until(20, lambda: self.told("not there any more")))
        time.sleep(3)  # several looks of the scheduler
        self.assertEqual(self.threads()["Pinned"]["state"], "queued")
        self.assertEqual(len([x for x in self.told("not there any more") if '"Pinned" waits' in x]), 1)
        self.say("[[console:control]] " + json.dumps({"title": "Pinned", "action": "setup", "account": "a1"}))
        self.wait("Pinned", "done")
        self.assertEqual(self.runs(), ["a1", "a1", "a1"])

    # Rule: CON-560
    def test_a_pinned_account_that_is_refused_is_never_replaced(self):
        self.start("b1")
        self.refuse("b1")
        self.main()
        self.hand("Pinned", "worker pinned", engine="claude", account="b1")
        got = self.wait("Pinned", lambda t: t["state"] == "queued" and t["route"]["wait"] == "account")
        self.assertIn("b1", got["route"]["wait_why"])
        time.sleep(3)
        self.assertEqual(self.runs(), ["b1"])
        self.refuse()
        self.renew("b1")
        self.wait("Pinned", "done")  # by itself
        self.assertEqual(self.runs(), ["b1", "b1"])

    # Rule: CON-562
    def test_nobody_can_take_it(self):
        w = self.start()
        self.assertEqual(w.page("/api/gateway", {"on": True})[0], 200)
        self.assertTrue(until(10, lambda: w.page("/api/gateway")[1]["state"] == "on"))
        self.refuse("a1", "pc")
        self.main()
        self.hand("One", "worker one", engine="claude")
        got = self.wait("One", lambda t: t["state"] == "queued" and t["route"]["wait"] == "account")
        self.assertIn("a1", got["route"]["wait_why"])
        self.assertIn("sign in", got["route"]["wait_why"])
        self.assertEqual(self.runs(), ["a1"])
        self.assertTrue(until(20, lambda: self.told('"One" waits')))
        self.assertEqual({a["name"]: a["usable"] for a in w.call("/api/v1/ai/options")[2]["accounts"] if a["engine"] == "claude"}, {"pc": False, "a1": False})
        self.refused(w.call(body={"source": "x", "prompt": "fake-say hi", "engine": "claude", "account": "a1"}), 422, "not_signed_in")
        self.say("[[console:usage]]")
        self.assertTrue(until(20, lambda: self.told("Accounts and usage")))
        line = next(x for x in self.told("Accounts and usage")[-1].splitlines() if x.startswith('- "a1"'))
        self.assertIn("needs a new sign-in", line)
        self.refuse()
        self.renew("a1")
        self.wait("One", "done")
        self.assertEqual(self.runs(), ["a1", "a1"])

    # ---- the places and the reasons of the queue (c26) -------------------------------------------------------------------

    def capacity(self):
        return self.w.page("/api/threads?sid=" + self.sid)[1].get("capacity") or {}

    def full(self, **used):
        """How full each account is (0 to 1), read by the console at once."""
        for name, part in used.items():
            Usage.full[self.token[name]] = part
        self.addCleanup(lambda: [Usage.full.pop(self.token[n], None) for n in used])
        self.w.page("/api/usage?fresh=1")
        def known():
            now = {a["name"]: a for a in self.w.page("/api/usage")[1]}
            return all((now.get(n, {}).get("five_hour") or {}).get("used") == round(part * 100) for n, part in used.items())
        self.assertTrue(until(20, known), self.w.page("/api/usage")[1])

    @staticmethod
    def blockers(route):
        return [x["title"] for x in route.get("by") or []]

    # Rule: CON-570
    def test_new_thread_still_waits_at_seventeen_percent(self):
        self.start(quota_low=20)
        self.full(a1=0.83)
        self.main()
        self.hand("New", "worker new", engine="claude", account="a1")
        thread = self.wait("New", lambda t: t["route"]["wait"] == "capacity")
        self.assertEqual(thread["state"], "queued")
        self.assertEqual([(a["name"], a["why"]) for a in thread["route"]["accounts"]], [("a1", "low")])
        self.assertEqual(self.runs(), [])

    # Rule: CON-563
    def test_the_maximum_is_a_setting_with_bounds(self):
        w = self.start("b1")
        seen = lambda: w.page("/api/state")[1]["thread_defaults"]
        self.assertEqual((seen().get("max"), seen().get("max_range")), (3, [1, 20]))
        for bad in (0, 21, 2.5, "4", None):
            self.assertEqual(w.page("/api/settings", {"thread_max": bad})[0], 400, bad)
        self.assertEqual(seen().get("max"), 3)
        self.assertEqual(self.post("/api/settings", thread_max=1)["thread_defaults"].get("max"), 1)
        self.main()
        for n in ("a", "b"):
            self.hand(n.upper(), f"worker {n} wait 40", engine="claude")
        self.wait("A", "working")
        self.wait("B", "queued")
        self.post("/api/settings", thread_max=2)
        self.wait("B", "working")  # by itself
        self.post("/api/settings", thread_max=1)
        self.hand("C", "worker c", engine="claude")
        self.wait("C", "queued")
        time.sleep(2)
        t = self.threads()
        self.assertEqual((t["A"]["state"], t["B"]["state"], t["C"]["state"]), ("working", "working", "queued"))  # none was stopped
        self.assertEqual((self.capacity()["max"], self.capacity()["running"]), (1, 2))
        w.end()
        w.start(on=False)
        self.assertEqual(seen().get("max"), 1)  # kept

    # Rule: CON-564
    # Rule: CON-568
    # Rule: CON-566
    def test_the_places_are_the_schedulers_numbers(self):
        self.start("b1", thread_max=4, slots_many=2, slots_two=2, slots_one_high=2, quota_unknown_slots=2)
        self.full(a1=0, b1=0)
        self.main()
        self.hand("A", "worker a wait 60", engine="claude")
        self.hand("Ask", "worker askq ask me", engine="claude")
        self.wait("A", "working")
        self.wait("Ask", "question")
        got = self.capacity()
        self.assertEqual({k: got.get(k) for k in ("max", "limit", "room", "why", "running", "resting", "queued", "requests", "parallel", "reset")},
                         {"max": 4, "limit": 2, "room": 2, "why": "room", "running": 1, "resting": 1, "queued": 0, "requests": 0, "parallel": True, "reset": None})
        self.hand("B", "worker b wait 60", engine="claude")
        self.wait("B", "working")
        self.hand("C", "worker c", engine="claude")
        route = self.wait("C", lambda t: t["route"]["wait"])["route"]
        self.assertEqual((route["wait"], sorted(self.blockers(route))), ("room", ["A", "B"]))  # not the maximum: raising it would not help
        self.say("[[console:control]] " + json.dumps({"title": "A", "action": "continue"}))
        self.assertTrue(until(20, lambda: self.told('"C" (normal)')), self.told("")[-3:])  # an older report is not the answer
        text = self.told('"C" (normal)')[-1]
        self.assertIn("2 at work", text)
        self.assertIn("2 places now", text)
        self.assertIn("at most 4", text)
        line = next(x for x in text.splitlines() if '"C"' in x)
        self.assertIn('"A"', line)
        self.assertIn('"B"', line)
        # CON-566: an open main chat hears of the new maximum
        self.post("/api/settings", thread_max=1)
        ev = self.c.until(lambda e: e.get("t") == "capacity" and e["capacity"]["max"] == 1)
        self.assertEqual((ev["capacity"]["limit"], ev["capacity"]["why"], ev["capacity"]["running"]), (1, "max", 2))
        self.post("/api/settings", threads=False, thread_max=4)
        ev = self.c.until(lambda e: e.get("t") == "capacity" and e["capacity"]["parallel"] is False)
        self.assertEqual((ev["capacity"]["max"], ev["capacity"]["limit"], ev["capacity"]["why"]), (4, 1, "serial"))

    # Rule: CON-565
    # Rule: CON-569
    def test_each_waiting_thread_says_its_own_reason(self):
        self.start("b1", thread_max=6, slots_many=6, slots_two=6, slots_one_high=6, model_caps={"*": ["image"]})
        self.full(a1=0.6, b1=1)
        self.main()
        self.hand("A", "worker a wait 90", engine="claude", account="a1", touches=["web/"])
        self.wait("A", "working")
        self.hand("Files", "worker f", engine="claude", touches=["web/a.css"])
        self.hand("Busy", "worker g", engine="claude", account="a1")
        self.hand("Full", "worker h", engine="claude", account="b1")
        self.hand("After", "worker i", engine="claude", after=["A", "Full"])
        self.hand("Picture", "worker j", engine="claude", category="image", complexity="low")
        why = lambda title: self.wait(title, lambda t: t["route"]["wait"])["route"]
        busy = why("Busy")
        self.assertEqual((busy["wait"], busy.get("pinned"), self.blockers(busy)), ("capacity", True, ["A"]))
        self.assertEqual([(a["name"], a["why"]) for a in busy["accounts"]], [("a1", "busy")])
        self.assertFalse(busy["reset"])  # the reset of b1 would not help it
        full = why("Full")
        self.assertEqual((full["wait"], full.get("pinned"), [(a["name"], a["why"]) for a in full["accounts"]]), ("capacity", True, [("b1", "full")]))
        self.assertTrue(full["reset"])
        self.assertEqual(full["reset"], full["accounts"][0]["reset"])
        after = why("After")
        self.assertEqual((after["wait"], sorted(self.blockers(after)), after.get("broken")), ("dependency", ["A", "Full"], False))
        why("Picture")
        self.post("/api/settings", model_caps={})  # the owner takes the skill away while it waits
        picture = self.wait("Picture", lambda t: t["route"]["wait"] == "refused")["route"]
        self.assertEqual((picture["wait"], picture.get("refused")), ("refused", {"code": "skill", "name": "image"}))
        self.full(b1=0)  # room again: now only the files hold the first one back
        files = self.wait("Files", lambda t: t["route"]["wait"] == "conflict")["route"]
        self.assertEqual(self.blockers(files), ["A"])

    # Rule: CON-565
    # Rule: CON-569
    def test_the_last_place_names_its_thread_and_a_lost_account_comes_first(self):
        self.start("b1", default="a1", thread_max=1)
        self.main()
        self.hand("A", "worker a wait 60", engine="claude", account="a1")
        self.wait("A", "working")
        self.hand("Next", "worker b", engine="claude")
        route = self.wait("Next", lambda t: t["route"]["wait"])["route"]
        self.assertEqual((route["wait"], self.blockers(route)), ("slots", ["A"]))
        self.hand("Pinned", "worker c", engine="claude", account="b1")
        self.wait("Pinned", lambda t: t["route"]["wait"] == "slots")
        self.post("/api/accounts/remove", name="b1")
        route = self.wait("Pinned", lambda t: t["route"]["wait"] == "account")["route"]
        self.assertEqual((route["pinned"], route["accounts"]), (True, [{"engine": "claude", "name": "b1", "why": "removed"}]))
        self.assertEqual(self.threads()["A"]["state"], "working")


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
