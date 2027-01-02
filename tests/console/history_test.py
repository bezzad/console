"""c31, CON-600 to CON-602 and CON-605 on the server, and CON-137, one chat under several ids: a chat opens with the end of its transcript, page by page. The real
program, a fake engine and made-up transcripts in temp folders only."""
import calendar
import json
import re
import shutil
import time
import unittest
import urllib.parse
import uuid

from gateway_test import TMP, GatewayTest, until

HOME = "/api/history?"
STEP = "x" * 700
CARRIED = "cccccccc-2222-3333-4444-555555555555"  # the fake Claude's id for a carried chat


def iso(at):
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(at))


def said(kind, text, at, **more):
    message = {"role": kind, "content": text if kind == "user" else [{"type": "text", "text": text}]}
    if kind == "assistant":
        message |= {"id": f"m{at}", "model": "claude-opus-5-5", "stop_reason": "end_turn", "usage": {"input_tokens": 900, "output_tokens": 90}}
    return {"type": kind, "timestamp": iso(at), "message": message, **more}


def step(n, at):
    return [{"type": "assistant", "timestamp": iso(at), "message": {"id": f"s{n}", "content": [{"type": "tool_use", "id": f"t{n}", "name": "Bash", "input": {"command": f"echo {n}"}}]}},
            {"type": "user", "timestamp": iso(at), "message": {"content": [{"type": "tool_result", "tool_use_id": f"t{n}", "content": f"{n} {STEP}"}]}}]


def turns(first, last, steps=0):
    """Rows of the turns first..last: a question, its steps, an answer."""
    for n in range(first, last):
        yield said("user", f"question {n}", 1_790_000_000 + n * 60)
        for k in range(steps):
            yield from step(f"{n}.{k}", 1_790_000_001 + n * 60)
        yield said("assistant", f"answer {n}", 1_790_000_009 + n * 60)


class History(GatewayTest):
    @classmethod
    def setUpClass(cls):
        cls.w = cls.world("history")
        cls.w.start(on=False)

    def write(self, rows, cwd=None, sid=None, w=None):
        w, sid = w or self.w, sid or str(uuid.uuid4())
        cwd = str(cwd or w.work)
        folder = w.home / "projects" / cwd.replace("/", "-")
        folder.mkdir(parents=True, exist_ok=True)
        with open(folder / f"{sid}.jsonl", "a") as f:
            for r in rows:
                f.write(json.dumps({"cwd": cwd, "sessionId": sid, **r}, ensure_ascii=False) + "\n")
        return sid

    def history(self, sid, w=None, **q):
        status, got = (w or self.w).page(HOME + urllib.parse.urlencode({"sid": sid, **q}))
        self.assertEqual(status, 200, got)
        return got

    def words(self, items):
        return [i["text"] for i in items if i["kind"] in ("user", "assistant")]

    # Rules: CON-600, CON-601
    def test_a_long_chat_opens_with_its_end_and_goes_back_page_by_page(self):
        sid = self.write(turns(0, 200))
        page = self.history(sid)
        words = self.words(page["items"])
        self.assertLessEqual(len(words), 21, "only the newest messages")
        self.assertEqual(words[-2:], ["question 199", "answer 199"])
        self.assertTrue(page.get("older"))
        self.write(turns(200, 205), sid=sid)  # the chat goes on meanwhile
        seen = set()
        while page.get("older"):
            self.assertNotIn(page["older"], seen)
            seen.add(page["older"])
            page = self.history(sid, before=page["older"])
            words = self.words(page["items"]) + words
        self.assertEqual(words, [x for n in range(200) for x in (f"question {n}", f"answer {n}")])
        self.assertGreaterEqual(len(seen), 15)

    # Rule: CON-600
    def test_one_turn_with_a_thousand_steps_stays_small(self):
        sid = self.write([*turns(0, 3), said("user", "do it all", 1_790_001_000), *(r for k in range(1000) for r in step(k, 1_790_001_001))])
        page = self.history(sid)
        self.assertLessEqual(len(page["items"]), 210)
        self.assertEqual((page["items"][-1]["kind"], page["items"][-1]["id"]), ("result", "t999"))
        ids, older = [i["id"] for i in page["items"] if i["kind"] == "tool"], page.get("older")
        while older:
            page = self.history(sid, before=older)
            ids, older = [i["id"] for i in page["items"] if i["kind"] == "tool"] + ids, page.get("older")
        self.assertEqual(ids, [f"t{k}" for k in range(1000)])

    # Rule: CON-601
    def test_only_an_allowed_session_and_its_own_cursor_get_in(self):
        mine, other, outside = self.write(turns(0, 60)), self.write(turns(0, 60)), self.write(turns(0, 60), cwd="/somewhere/else")
        older, foreign = self.history(mine).get("older"), self.history(other).get("older")
        self.assertTrue(older and foreign)
        ask = lambda sid, before: self.w.page(HOME + urllib.parse.urlencode({"sid": sid, "before": before}))
        for before in (older, foreign, "x"):
            status, got = ask(outside, before)
            self.assertEqual((status, "items" in got), (403, False), before)
        for before in ("x", "1", "../../etc/passwd", older + "0" * 40, older.replace("_", "."), foreign, foreign.replace(other, outside), older.replace(mine, str(uuid.uuid4()))):
            status, got = ask(mine, before)
            self.assertEqual((status, "items" in got), (400, False), before)
        q = HOME + urllib.parse.urlencode({"sid": mine, "before": older})
        self.assertIn(self.w.ask(q, port=self.w.port)[0], (401, 403))  # nobody without the cookie
        middle = re.sub(r"_(\d+)_", lambda m: f"_{int(m[1]) + 1}_", older, count=1)
        self.assertNotEqual(middle, older)
        self.assertEqual(ask(mine, middle)[0], 409)  # not the start of a line: another file than it was

    # Rule: CON-602
    def test_opening_a_big_transcript_reads_only_its_end(self):
        took, read = {}, {}
        for name, count, steps in (("1 MB", 13, 60), ("200 MB", 2500, 60)):
            w = self.world("open_" + name.split()[0])
            sid = self.write(turns(0, count, steps), w=w)
            size = next((w.home / "projects").rglob(f"{sid}.jsonl")).stat().st_size
            w.start(on=False)
            chars = lambda: int(re.search(r"rchar: (\d+)", open(f"/proc/{w.run.pid}/io").read())[1])
            before = [chars()]

            def quiet():
                time.sleep(0.5)
                before.append(chars())
                return before[-1] - before[-2] < 10_000
            self.assertTrue(until(60, quiet), "the console never came to rest")
            start = time.monotonic()
            page = self.history(sid, w=w)
            took[name], read[name] = time.monotonic() - start, chars() - before[-1]
            print(f"\nopening a transcript of {size / 1e6:.0f} MB: {took[name] * 1000:.0f} ms, {read[name] / 1e6:.1f} MB read, {len(page['items'])} items", flush=True)
            self.assertEqual(self.words(page["items"])[-1], f"answer {count - 1}")
            w.end()
        self.assertLess(read["200 MB"], 8_000_000)

    def carry(self, w, sid):
        """The owner's chat goes on in a new session on another account (CON-101)."""
        self.assertEqual(w.page("/api/accounts/add", {"name": "a2", "token": "sk-ant-oat01-" + "c" * 40})[0], 200)
        self.assertEqual(w.page("/api/settings", {"switch_carry": "text"})[0], 200)
        c = w.chat(sid=sid, account="a1")
        c.until(lambda e: e.get("t") == "state")
        c.send(t="account", name="a2")
        c.until(lambda e: e.get("t") == "carried")
        return c

    # Rules: CON-137, CON-601, CON-313, CON-573
    def test_an_old_id_shows_the_chat_as_it_went_on(self):
        w = self.world("went_on")
        # 18:39 in Tehran. This was the last event the phone could see at 23:07.
        at = calendar.timegm((2026, 12, 29, 15, 9, 0))
        limit = said("assistant", "You've hit your 5-hour limit · resets 10:10pm (Asia/Tehran)", at,
                     isApiErrorMessage=True, error="rate_limit")
        limit["message"]["model"] = "<synthetic>"
        old = self.write([*turns(0, 30), limit], w=w)
        w.start(on=False)
        before = self.history(old, w=w)
        notice, = [i for i in before["items"] if i["kind"] == "notice"]
        self.assertEqual((notice["at"], notice["limit"], notice["reset"]), (at, True, at + 3 * 3600 + 31 * 60))
        self.assertEqual(self.words(before["items"])[-1], "answer 29")
        c = self.carry(w, old)
        c.until(lambda e: e.get("t") == "init" and e.get("sid") == CARRIED)
        c.until(lambda e: e.get("t") == "done")
        moved = at + 4 * 3600 + 23 * 60  # 23:02
        self.write([said("user", "<console-carry>\nthe chat so far", moved),
                    said("assistant", "I have the context.", moved + 1)], sid=CARRIED, w=w)
        c.send(t="config", engine="codex", model="default", effort="default", mode="default")
        c.until(lambda e: e.get("t") == "state" and e.get("engine") == "codex")
        for n, text in enumerate(("ادامه بده keep me", "چخبر")):
            c.send(t="send", id=f"on{n}-{uuid.uuid4().hex[:8]}", text=text)
            c.until(lambda e: e.get("t") == "done")
        late = ["I have the context.", "ادامه بده keep me", "codex ok", "چخبر", "codex ok"]
        whole = [x for n in range(30) for x in (f"question {n}", f"answer {n}")] + late
        for restart in (False, True):
            if restart:
                c.close()
                w.end()
                w.start(on=False)
            with self.subTest(restart=restart):
                page = self.history(old, w=w)  # the page still knows the id from before the move
                self.assertEqual(self.words(page["items"])[-5:], late)
                self.assertEqual(page["session"]["id"], CARRIED)
                rows = lambda got: [{k: v for k, v in i.items() if k != "qid"} for i in got["items"]]  # the send's id comes only until the transcript has it
                self.assertEqual(rows(page), rows(self.history(CARRIED, w=w)))
                self.assertEqual([i for i in page["items"] if i["kind"] == "notice"], [notice])
                self.assertEqual(w.page("/api/threads?sid=" + page["session"]["id"])[1]["main"], CARRIED)
                words = self.words(page["items"])
                while page.get("older"):
                    page = self.history(old, w=w, before=page["older"])
                    words = self.words(page["items"]) + words
                self.assertEqual(words, whole)  # every message once, in its order

    def owner_rows(self, sid, w):
        """What a page that opens the chat shows: the history, then only the events of the stream after it."""
        page = self.history(sid, w=w)
        rows = [i["text"] for i in page["items"] if i["kind"] == "user"]
        c = w.chat(sid=sid, account="a1")
        try:
            c.until(lambda e: e.get("t") == "state" and not e.get("n"))  # the last event of the join
            return rows + [e["text"] for e in c.seen if e.get("t") == "user" and (not e.get("n") or e["n"] > page.get("seq", 0))]
        finally:
            c.close()

    # Rules: CON-317, CON-492
    def test_a_message_not_in_the_transcript_yet_shows_in_its_place_also_after_a_restart(self):
        w = self.world("sent_rows")
        sid, text = self.write(turns(0, 2), w=w), "plain before the transcript"
        w.start(on=False)
        c = w.chat(sid=sid, account="a1")
        c.until(lambda e: e.get("t") == "state")
        c.send(t="send", id="c43slow", text="slow work")
        c.until(lambda e: e.get("t") == "ack" and e["id"] == "c43slow")
        c.send(t="send", id="c43late", text=text)
        ack = c.until(lambda e: e.get("t") == "ack" and e["id"] == "c43late")
        self.assertTrue(ack["ok"])
        self.assertEqual(self.owner_rows(sid, w).count(text), 1)
        c.until(lambda e: e.get("t") == "done")
        c.close()
        w.end()
        w.start(on=False)
        self.assertEqual(self.owner_rows(sid, w).count(text), 1)
        self.write([said("user", "a later question", int(time.time()) + 60)], sid=sid, w=w)
        words = self.words(self.history(sid, w=w)["items"])
        self.assertEqual(words[-2:], [text, "a later question"])  # where it was sent, never under what came later

    # Rules: CON-137, CON-601
    def test_a_chat_that_moved_thirteen_times_opens_complete(self):
        w = self.world("many_moves", FAKE_CARRY_NEW="1")
        ids = [self.write(turns(0, 5), w=w)]
        w.start(on=False)
        c = self.carry(w, ids[0])
        for n in range(13):
            if n:
                c.send(t="account", name=("a2", "a1")[n % 2])
                c.until(lambda e: e.get("t") == "carried")
            sid = c.until(lambda e: e.get("t") == "init" and e.get("sid") not in ids)["sid"]
            c.until(lambda e: e.get("t") == "done")
            ids.append(self.write(turns(5 + 2 * n, 7 + 2 * n), sid=sid, w=w))
        self.assertEqual(len(set(ids)), 14)
        whole = [x for n in range(31) for x in (f"question {n}", f"answer {n}")]
        for restart in (False, True):
            if restart:
                c.close()
                w.end()
                w.start(on=False)
            for sid in (ids[0], ids[3], ids[-1]):
                with self.subTest(restart=restart, sid=ids.index(sid)):
                    page = self.history(sid, w=w)
                    self.assertEqual(page["session"]["id"], ids[-1])
                    self.assertEqual(self.words(page["items"])[-2:], whole[-2:])
                    words, moves = self.words(page["items"]), sum(i["kind"] == "carried" for i in page["items"])
                    while page.get("older"):
                        page = self.history(sid, w=w, before=page["older"])
                        words, moves = self.words(page["items"]) + words, moves + sum(i["kind"] == "carried" for i in page["items"])
                    self.assertEqual(words, whole)  # every message once, in its order
                    self.assertEqual(moves, 13)
        again = w.chat(sid=ids[0])  # and its stream is the newest one's
        self.assertEqual(again.until(lambda e: e.get("t") == "state" and e.get("sid"))["sid"], ids[-1])
        again.close()

    # Rule: CON-137
    def test_an_old_id_joins_the_chat_that_has_no_new_id_yet(self):
        w = self.world("moving", FAKE_CARRY_WAIT="4")
        old = self.write(turns(0, 3), w=w)
        w.start(on=False)
        c = self.carry(w, old)
        page = self.history(old, w=w)
        self.assertEqual(self.words(page["items"])[-1], "answer 2")
        self.assertEqual(page["run"], next(e["run"] for e in c.seen if e["t"] == "hello"))
        again = w.chat(sid=old, account="a1")  # the phone comes back in the middle of the move
        # The first engine may stop before it writes a log. The stream's run identifies the chat itself.
        self.assertEqual(again.until(lambda e: e.get("t") == "hello")["run"], page["run"])
        again.until(lambda e: e.get("t") == "init" and e.get("sid") == CARRIED)  # the same chat, not a second one on the old session
        c.close()
        again.close()

    # Rule: CON-605
    def test_hello_says_how_many_kept_events_follow(self):
        c = self.w.chat(cwd=str(self.w.work), project="work", engine="claude", account="a1")
        for n in range(3):
            c.send(t="send", id=f"back{n}-{uuid.uuid4().hex[:8]}", text=f"plain {n}")
            c.until(lambda e: e.get("t") == "done")
        sid = next(e["sid"] for e in reversed(c.seen) if e.get("sid"))
        again = self.w.chat(sid=sid)
        hello = again.until(lambda e: e.get("t") == "hello")
        self.assertGreater(hello["last"], 6)
        self.assertGreater(hello.get("back", 0), 6)
        for _ in range(hello["back"]):
            got = again.until(lambda e: True)
            self.assertLessEqual(got.get("n", 10 ** 9), hello["last"], got)


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
