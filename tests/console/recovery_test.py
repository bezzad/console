"""CON-359, CON-366, CON-373 and CON-620 to CON-623: a connection that is lost comes back by itself, and the work it cut goes on after
it, once. A fake tunnel, fake engines, fake accounts and temp folders only; no real network is touched."""
import hashlib
import json
import shutil
import subprocess
import threading
import time
import unittest

import accounts_test
from gateway_test import HERE, TMP, GatewayTest, alive, until

CUT = "API Error: Connection dropped (ECONNRESET). Check the proxy set in https_proxy, then try again."
HALF = "API Error: Connection lost mid-response. The response above may be incomplete."
UP = {"www.gstatic.com": [204, ""], "api.anthropic.com": [405, ""], "chatgpt.com": [405, ""]}


def setUpModule():
    names = ",".join("DNS:" + n for n in UP)
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=made-up", "-addext", f"subjectAltName={names}",
                    "-keyout", str(TMP / "tunnel.key"), "-out", str(TMP / "tunnel.crt")], check=True, capture_output=True, timeout=30)


class Recovery(GatewayTest):
    post, main, say, hand = (getattr(accounts_test.Accounts, n) for n in ("post", "main", "say", "hand"))
    threads, log, told = (getattr(accounts_test.Accounts, n) for n in ("threads", "log", "told"))

    def start(self, connect=True, **settings):
        """A console whose connection is a fake tunnel, with every wait as short as it can be; its main session is on Codex."""
        w = self.w = self.world(self._testMethodName.replace("test_", "net_")[:40], SSL_CERT_FILE=str(TMP / "tunnel.crt"))
        for name in ("tunnel.crt", "tunnel.key"):
            shutil.copy(TMP / name, w.home / name)
        shutil.copy(HERE / "fake-tunnel", w.bin / "sing-box")
        (w.home / "claude-auth").write_text("out")
        for key in ("interval", "timeout", "failures", "retry"):
            w.cli("network", key, "1")
        self.tunnel(True)
        w.start(on=False)
        self.post("/api/settings", default_account="a1", resume_tick=1, resume_backoff=1, route_cooldown=1, main_limit_switch=0, thread_engine="claude", **settings)
        self.post("/api/settings", default_codex_account="pc")
        if connect:
            self.net = self.post("/api/network", action="save", name="Office", type="v2ray", profile="trojan://made-up@example.org:443")["active"]
            self.state("green")
        return w

    def tunnel(self, up, **more):
        new = self.w.home / "tunnel.new"
        new.write_text(json.dumps({**UP, **more} if up else {}))
        new.replace(self.w.home / "tunnel.json")

    def status(self):
        status, got = self.w.page("/api/network")
        self.assertEqual(status, 200, got)
        return got

    def state(self, *states, seconds=20):
        got = until(seconds, lambda: (s := self.status())["state"] in states and s)
        self.assertTrue(got, (self.status(), self.post("/api/network", action="log")["lines"][-12:]))
        return got

    def starts(self):
        try:
            return [int(x) for x in (self.w.home / "tunnel.starts").read_text().split()]
        except OSError:
            return []

    def cut(self, words):
        """From now on a Claude turn ends with these words; "" ends that."""
        file = self.w.home / "claude-net"
        if words:
            file.write_text(words)
        else:
            file.unlink()

    def lost(self, words=CUT):
        """The connection is gone: the tunnel carries nothing and every turn of Claude breaks."""
        self.tunnel(False)
        self.cut(words)
        self.state("retrying")

    def back(self):
        self.cut("")
        self.tunnel(True)

    def seed(self, worker):
        """The session of this worker has its file, as the real Claude writes it at once: it can go on after a restart."""
        h = hashlib.md5(worker.encode()).hexdigest()
        sid = f"{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}"
        folder = self.w.home / "projects" / str(self.w.work).replace("/", "-")
        folder.mkdir(parents=True, exist_ok=True)
        (folder / (sid + ".jsonl")).write_text(json.dumps({"type": "user", "cwd": str(self.w.work), "sessionId": sid, "message": {"role": "user", "content": "worker " + worker}}) + "\n")
        return sid

    def heard(self, mark):
        """Every message with these words that Claude got."""
        return [x for x in (str((r.get("message") or {}).get("content", "")) for r in self.log("fake.log")) if mark in x]

    def wait(self, title, what, seconds=30):
        test = what if callable(what) else lambda t: t["state"] == what
        got = until(seconds, lambda: (t := self.threads().get(title)) and test(t) and t)
        self.assertTrue(got, (self.threads().get(title), self.status(), [x[:200] for x in self.told("")[-3:]]))
        return got

    def waits(self, title, heard):
        """It stays in the queue with nothing sent, over several looks of the scheduler."""
        end = time.monotonic() + 4
        while time.monotonic() < end:
            self.assertEqual(self.threads()[title]["state"], "queued", self.threads()[title])
            time.sleep(0.3)
        self.assertEqual(len(self.heard(heard)), self.count, self.heard(heard))

    # ---- the route
    # Rule: CON-359
    # Rule: CON-373
    def test_a_long_outage_ends_without_a_press(self):
        self.start()
        self.tunnel(False)
        got = until(40, lambda: (s := self.status()) and (s["attempt"] >= 8 or s["state"] == "failed") and s)
        self.assertEqual(got and got["state"], "retrying", (got, self.post("/api/network", action="log")["lines"][-12:]))
        self.assertIn("www.gstatic.com", got["why"])
        self.tunnel(True)
        self.assertEqual(self.state("green", seconds=10)["attempt"], 0)
        running = [p for p in self.starts() if alive(p)]
        self.assertEqual(len(running), 1, "one tunnel program at a time")

    # Rule: CON-366
    def test_a_program_that_crashes_is_started_until_it_holds(self):
        w = self.start()
        (w.home / "tunnel.crash").write_text("")
        self.tunnel(False)
        got = until(40, lambda: (s := self.status()) and (s["attempt"] >= 8 or s["state"] == "failed") and s)
        self.assertEqual(got and got["state"], "retrying", got)
        self.assertRegex(got["why"], r"^sing-box ended with code 3: FATAL")
        self.assertNotIn("example.org", got["why"])
        (w.home / "tunnel.crash").unlink()
        self.tunnel(True)
        self.state("green", seconds=10)

    # Rule: CON-359
    # Rule: CON-622
    def test_a_connection_the_owner_stopped_stays_stopped(self):
        self.start()
        self.main()
        self.hand("One", "worker one", after=[])
        self.wait("One", "done")
        self.lost()
        self.hand("Two", "worker two")
        self.assertTrue(until(20, lambda: self.threads().get("Two", {}).get("state") == "queued"), self.threads())
        # the owner stops it in the outage: nothing starts it again
        self.assertEqual(self.post("/api/network", action="use", id="")["mode"], "off")
        time.sleep(1)
        before = self.starts()
        self.tunnel(True)
        time.sleep(4)
        self.assertEqual((self.status()["mode"], self.status()["state"]), ("off", "off"))
        self.assertEqual(self.starts(), before)
        self.assertFalse([p for p in before if alive(p)])

    # ---- the work it cut
    # Rule: CON-620
    # Rule: CON-621
    # Rule: CON-622
    def test_a_worker_goes_on_once_after_the_outage(self):
        for words in (CUT, HALF):
            with self.subTest(words):
                w = self.start() if words == CUT else self.w
                mark = "one" if words == CUT else "three"
                if words == CUT:
                    self.main()
                self.seed(mark)
                # the turn itself meets the loss: the check has seen nothing yet
                self.cut(words)
                self.hand(mark, "worker " + mark)
                self.assertTrue(until(20, lambda: self.heard("worker " + mark)), self.threads())
                self.tunnel(False)
                self.wait(mark, lambda t: t["state"] not in ("starting", "working"))
                self.assertEqual(self.threads()[mark]["state"], "queued", self.threads()[mark])
                self.state("retrying")
                self.wait(mark, "queued")
                self.count = len(self.heard("worker " + mark))
                self.waits(mark, "worker " + mark)
                self.back()
                self.wait(mark, "done")
                sent = self.heard("worker " + mark)
                self.assertEqual(len(sent), self.count + 1, sent)
                self.assertIn("Go on with your task where you stopped", sent[-1])
                self.assertIn("check what was already done", sent[-1])
                self.assertIn("network connection", sent[-1])
                self.assertTrue(until(20, lambda: self.told(f'The thread "{mark}" is done')))
                self.assertFalse(self.told(f'The thread "{mark}" failed'))
                self.assertEqual(self.told("is done")[-1].count("is done"), 1)

    # Rule: CON-621
    # Rule: CON-622
    def test_workers_cut_together_and_new_ones_go_on_after_a_restart(self):
        w = self.start(thread_max=2)
        self.main()
        names = ("one", "two", "three")
        for n in names:
            self.seed(n)
        self.lost()
        self.tunnel(True)   # a short connection: two start and are cut, the third waits for a place
        self.state("green")
        for n in names:
            self.hand(n, "worker " + n)
        self.assertTrue(until(20, lambda: self.heard("worker ")), self.threads())
        self.tunnel(False)
        self.assertTrue(until(30, lambda: {t["state"] for t in self.threads().values()} == {"queued"}), self.threads())
        self.state("retrying")
        time.sleep(2)
        before = {n: len(self.heard("worker " + n)) for n in names}
        # the service starts again in the middle of the outage
        self.c.close()
        w.end()
        w.start(on=False)
        self.state("retrying")
        time.sleep(4)
        self.assertEqual({n: len(self.heard("worker " + n)) for n in names}, before)
        self.assertEqual({t["state"] for t in self.threads().values()}, {"queued"}, self.threads())
        self.back()
        for n in names:
            self.wait(n, "done")
            self.assertEqual(len(self.heard("worker " + n)), before[n] + 1)
        time.sleep(3)
        self.assertEqual({n: len(self.heard("worker " + n)) for n in names}, {n: before[n] + 1 for n in names})
        for n in names:
            self.assertEqual(sum(x.count(f'The thread "{n}" is done') for x in self.told(f'The thread "{n}" is done')), 1,
                             [x for x in w.cli("audit", "400").splitlines() if "told" in x or "chat_opened" in x or "session_locked" in x])

    # Rule: CON-621
    def test_all_who_open_one_session_at_once_get_it(self):
        """Workers that end together tell a main session whose chat is closed: the second was refused, and its news was lost."""
        w = self.start(connect=False)
        self.main()
        self.c.close()
        for _ in range(3):
            w.end()
            w.start(on=False)
            gate, got = threading.Barrier(12), []

            def one():
                gate.wait()
                c = w.chat(sid=self.sid)
                got.append(c.seen[-1])
                c.close()
            all_ = [threading.Thread(target=one) for _ in range(12)]
            for t in all_:
                t.start()
            for t in all_:
                t.join(60)
            self.assertEqual([e["t"] for e in got], ["stream"] * 12, got)

    # Rule: CON-621
    def test_a_connection_that_comes_and_goes(self):
        self.start(resume_tries=3)
        self.main()
        self.seed("one")
        self.cut(CUT)
        self.hand("one", "worker one")
        for _ in range(4):  # more losses than `resume_tries`: each one is the connection's, so the task is never given up
            n = len(self.heard("worker one"))
            self.assertTrue(until(30, lambda: len(self.heard("worker one")) > n) if n else until(20, lambda: self.heard("worker one")), self.threads())
            self.tunnel(False)
            self.state("retrying")
            self.wait("one", "queued")
            self.tunnel(True)
            self.state("green")
        self.cut("")
        self.wait("one", "done", seconds=40)
        self.assertFalse(self.told("failed"))

    # Rule: CON-620
    def test_what_is_no_loss_of_the_network_still_fails(self):
        self.start(resume_tries=2)
        self.main()
        # an error of the server itself, through a connection that works
        self.cut("API Error: 500 Internal server error. This is a server-side issue, not a network connection error.")
        self.hand("server", "worker server")
        self.wait("server", "failed")
        self.assertEqual(len(self.heard("worker server")), 1)
        # the same words again and again while the connection is good the whole time: it ends, and the main session hears it once
        self.cut(CUT)
        self.hand("good", "worker good")
        self.wait("good", "failed")
        self.assertEqual(len(self.heard("worker good")), 2)
        self.assertTrue(until(20, lambda: self.told('The thread "good" failed')))
        # no connection of the console: nothing here can tell when the network is back
        self.assertEqual(self.post("/api/network", action="use", id="")["mode"], "off")
        self.hand("off", "worker off")
        self.wait("off", "failed")
        self.assertEqual(len(self.heard("worker off")), 1)

    # Rule: CON-621
    def test_cancelled_and_stopped_work_never_comes_back(self):
        self.start()
        self.main()
        self.cut(CUT)
        for n in ("gone", "shut"):
            self.seed(n)
            self.hand(n, "worker " + n)
            self.assertTrue(until(20, lambda: self.heard("worker " + n)), self.threads())
        self.tunnel(False)
        self.state("retrying")
        for n in ("gone", "shut"):
            self.wait(n, "queued")
        self.say('[[console:control]] ' + json.dumps({"title": "gone", "action": "cancel"}))
        self.wait("gone", "cancelled")
        chat = self.w.chat(sid=self.threads()["shut"]["sid"])
        self.addCleanup(chat.close)
        chat.until(lambda e: e.get("t") == "state")
        chat.send(t="end")
        self.wait("shut", "stopped")
        before = [len(self.heard("worker " + n)) for n in ("gone", "shut")]
        self.back()
        self.state("green")
        time.sleep(4)
        self.assertEqual([len(self.heard("worker " + n)) for n in ("gone", "shut")], before)

    # Rule: CON-622
    def test_an_outage_the_owner_ends_with_stop_keeps_the_cut_work(self):
        self.start()
        self.main()
        self.seed("one")
        self.cut(CUT)
        self.hand("one", "worker one")
        self.assertTrue(until(20, lambda: self.heard("worker one")), self.threads())
        self.tunnel(False)
        self.state("retrying")
        self.wait("one", "queued")
        self.post("/api/network", action="use", id="")
        self.count = len(self.heard("worker one"))
        self.cut("")
        self.waits("one", "worker one")  # it ran on a connection: it never goes on around it
        self.tunnel(True)
        self.post("/api/network", action="use", id=self.net)
        self.wait("one", "done")
        self.assertEqual(len(self.heard("worker one")), self.count + 1)

    # Rule: CON-620
    def test_a_codex_worker_goes_on_too(self):
        w = self.start()
        self.main()
        (w.home / "codex-net").write_text("")
        self.hand("one", "worker one", engine="codex")
        prompts = lambda: [x["prompt"] for x in self.log("codex.log") if "worker one" in x.get("prompt", "") and "[Console thread]" in x["prompt"] and "The thread" not in x["prompt"]]
        self.assertTrue(until(20, prompts), self.threads())
        self.tunnel(False)
        self.state("retrying")
        self.wait("one", "queued")
        before = len(prompts())
        (w.home / "codex-net").unlink()
        time.sleep(3)
        self.assertEqual(len(prompts()), before)
        self.tunnel(True)
        self.wait("one", "done")
        self.assertEqual(len(prompts()), before + 1)

    # Rule: CON-623
    def test_the_main_session_hears_once_that_the_connection_is_back(self):
        w = self.start()
        sid = self.seed("lead")
        self.post("/api/projects/main", sid=sid)
        c = w.chat(sid=sid, engine="claude", account="a1")
        self.addCleanup(c.close)
        c.until(lambda e: e.get("t") == "state")
        self.lost()
        c.send(t="send", id="m1", text="plan the release")
        c.until(lambda e: e.get("t") == "done")
        time.sleep(3)
        self.assertEqual(len(self.heard("plan the release")), 1)
        c.close()
        w.end()
        w.start(on=False)  # the record is in the store
        self.state("retrying")
        time.sleep(3)
        self.assertEqual(self.heard("connection is back"), [])
        self.back()
        self.assertTrue(until(20, lambda: self.heard("connection is back")), self.status())
        time.sleep(4)
        self.assertEqual(len(self.heard("connection is back")), 1)


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
