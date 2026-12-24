"""The volunteer kit, with a stand-in for Claude Code. No network and no model. Run: python -m unittest tests.test_kit"""
from __future__ import annotations

import argparse
import contextlib
import copy
import hashlib
import io
import json
import os
import pathlib
import re
import stat
import sys
import tempfile
import unittest
from unittest import mock

from pipeline import kit, panel
from tests.test_edition import TEI

# Answers like Claude Code: reads the instructions and the passages, and fills in the format it is given. The second reader
# sees a theme that the first does not, so the judge has work. It leaves out one passage the first time it is asked.
FAKE = r'''#!%s
import json, os, pathlib, re, sys
a = sys.argv[1:]
if a == ["--version"]:
    print(os.environ.get("FAKE_VERSION", "2.1.290") + " (Claude Code)"); sys.exit()
get = lambda k: a[a.index(k) + 1]
assert "ANTHROPIC_API_KEY" not in os.environ and not os.listdir(".") and get("--tools") == ""
log = pathlib.Path(os.environ["FAKE_LOG"])
seen = log.read_text() if log.exists() else ""
log.write_text(seen + "x")
if os.environ.get("FAKE_LIMIT") and len(seen) >= int(os.environ["FAKE_LIMIT"]):
    print(json.dumps({"is_error": True, "result": "You've hit your session limit"})); sys.exit(1)
card = re.search(r"Your role: (\w\d)_", pathlib.Path(get("--system-prompt-file")).read_text(encoding="utf-8"))[1]
model, asked = get("--model"), sys.stdin.buffer.read().decode("utf-8")
ids = re.findall(r"^\[(\S+)\] (\S+)", asked.split("TARGETS:\n")[1].split("\n\n")[0], re.M)
if not seen:
    ids = ids[1:]
extra = {"reason": "The words say it.", "open": False} if card[0] == "J" else {}
def record(i, word):
    r = {"unit_id": i, "confidence": 0.9, **extra}
    if card[1] == "2":
        r |= {"themes": [{"id": "T0101", "salience": 2, "span": word}] if model != "claude-opus-5-6" else [], "topics": []}
        if card[0] == "R":
            r["proposal"] = {"label": "", "reason": "", "span": ""}
    elif card[1] == "3":
        r["norms"] = []
    else:
        r |= {"speech_act": "teaching", "force": "descriptive", "social": []}
    return r
print(json.dumps({"is_error": False, "modelUsage": {os.environ.get("FAKE_MODEL", model): {"outputTokens": 9}},
                  "structured_output": {"records": [record(*x) for x in ids]}}))
''' % sys.executable


@unittest.skipIf(os.name == "nt", "the stand-in is a script with a #! line")
class Kit(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.home = pathlib.Path(t.name)
        (self.home / "texts").mkdir()
        (self.home / "texts/x.xml").write_text(TEI, encoding="utf-8")
        book = {"id": "x", "title": "X", "about": "", "credit": "none", "tradition": "cla", "lang": "grc", "edition": "x.xml", "part": 1, "url": "",
                "sha256": hashlib.sha256((self.home / "texts/x.xml").read_bytes()).hexdigest()}
        fake = self.home / "claude"
        fake.write_text(FAKE, encoding="utf-8")
        fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
        for p in (mock.patch.object(kit, "catalogue", lambda: {"x": book}), mock.patch.object(kit.shutil, "which", lambda *_, **__: str(fake)),
                  mock.patch.dict(os.environ, {"FAKE_LOG": str(self.home / "log"), "ANTHROPIC_API_KEY": "not-to-be-used"})):
            p.start()
            self.addCleanup(p.stop)

    def do(self, what, **kw):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            what(argparse.Namespace(home=self.home, **kw))
        return out.getvalue()

    def sent(self):
        self.do(kit.run, book="x", part=1, name="Ada")
        return self.home / "send/x-part-01.json"

    def test_from_the_volunteer_to_the_accepted_labels(self):
        path = self.sent()
        self.assertIn("The form is right", self.do(kit.check, file=path))
        self.assertIn("4 of 4", self.do(kit.recheck, file=path, windows=1))
        self.assertFalse((self.home / "accepted").exists())  # neither stores anything
        self.assertIn("The book is complete", self.do(kit.accept, file=path))
        rows = kit._jsonl(self.home / "accepted/panel/x/decided.jsonl")
        self.assertEqual([r["themes"][0]["level"] for r in rows], ["medium"] * 4)  # one reader and the judge
        self.assertTrue(all(panel.complete(r) for r in rows))
        with self.assertRaises(SystemExit):
            self.do(kit.accept, file=path)  # not twice

    def test_a_usage_limit_keeps_the_work(self):
        with mock.patch.dict(os.environ, {"FAKE_LIMIT": "3"}), self.assertRaisesRegex(kit.Stop, "session limit"):
            self.sent()
        self.assertTrue(self.sent().exists())
        # 6 readers, 1 judge, 1 passage left out at first, 1 request refused at the limit
        self.assertEqual(len((self.home / "log").read_text()), 9)

    def test_an_old_claude_code_is_named(self):
        with mock.patch.dict(os.environ, {"FAKE_VERSION": "2.1.113"}), self.assertRaisesRegex(kit.Stop, "2.1.113.*claude update"):
            self.sent()
        self.assertFalse((self.home / "log").exists())  # before any request

    def test_an_expired_sign_in_is_explained(self):
        (self.home / "claude").write_text("#!/bin/sh\n[ $1 = --version ] && echo 2.2.0 && exit\necho '{\"is_error\": true, \"result\": \"Failed to authenticate. API Error: 401\"}'\nexit 1\n", encoding="utf-8")
        with self.assertRaisesRegex(kit.Stop, "claude auth login"):
            self.sent()

    def test_another_model_is_refused(self):
        with mock.patch.dict(os.environ, {"FAKE_MODEL": "claude-haiku-5-5"}), self.assertRaisesRegex(kit.Stop, "needs claude-opus-5-6"):
            self.sent()

    def test_what_a_stranger_could_send(self):
        good = json.loads(self.sent().read_text(encoding="utf-8"))
        opus, judge = good["answers"]["R2@claude-opus-5-6"], good["answers"]["J2@claude-fable-5-2"]
        self.assertTrue(opus and judge)

        def broken(change):
            s = copy.deepcopy(good)
            change(s, s["answers"]["R2@claude-opus-5-6"], s["answers"]["J2@claude-fable-5-2"])
            return s
        theme = {"id": "T0101", "salience": 2, "span": "words that are not there"}
        cases = {
            "extra field": lambda s, r, j: s.update(path="../../x"),
            "book name as a path": lambda s, r, j: s.update(book="../x"),
            "part": lambda s, r, j: s.update(part=99),
            "part as yes": lambda s, r, j: s.update(part=True),
            "statement": lambda s, r, j: s.update(agreed="no"),
            "name with markup": lambda s, r, j: s.update(name="<b>Ada</b>"),
            "other text": lambda s, r, j: s.update(text="0"),
            "other instructions": lambda s, r, j: s.update(instructions="0"),
            "missing passage": lambda s, r, j: r.pop(),
            "missing judge": lambda s, r, j: j.pop(),
            "missing step": lambda s, r, j: s["answers"].pop("R3@claude-opus-5-6"),
            "invented quote": lambda s, r, j: r[0].update(themes=[theme]),
            "invented theme": lambda s, r, j: r[0].update(themes=[{**theme, "id": "T9999", "span": ""}]),
            "unknown field": lambda s, r, j: r[0].update(html="x"),
            "record is no object": lambda s, r, j: r.append(["x"]),
            "answers are no list": lambda s, r, j: s["answers"].update({"R3@claude-opus-5-6": {"a": 1}}),
            "link in the reason": lambda s, r, j: j[0].update(reason="see https://example.com"),
            "markup in the reason": lambda s, r, j: j[0].update(reason="<img src=x>"),
            "hidden letters": lambda s, r, j: j[0].update(reason="fine\u202e"),
            "long text": lambda s, r, j: j[0].update(reason="a" * 5000),
            "not a number": lambda s, r, j: r[0].update(confidence=float("nan")),
        }
        path = self.home / "in.json"
        for name, change in cases.items():
            with self.subTest(name):
                path.write_text(json.dumps(broken(change)), encoding="utf-8")
                with self.assertRaises(SystemExit) as e:
                    self.do(kit.accept, file=path)
                self.assertTrue(re.match("REFUSED|There is no book|x has parts", str(e.exception)), e.exception)
        for raw in ("[" * 100000, "{}", "nonsense"):
            path.write_text(raw, encoding="utf-8")
            with self.assertRaises(SystemExit):
                self.do(kit.accept, file=path)
        self.assertFalse((self.home / "accepted").exists())


class Books(unittest.TestCase):
    def test_the_list_of_books(self):
        for b in kit.catalogue().values():
            self.assertRegex(b["url"], r"^https://raw\.githubusercontent\.com/.+/[0-9a-f]{40}/")  # pinned to a commit
            self.assertRegex(b["sha256"], r"^[0-9a-f]{64}$")
            self.assertIn("CC BY", b["credit"])

    def test_cards_and_kit_agree_on_the_models(self):
        self.assertEqual(len(kit.agents()), 9)


if __name__ == "__main__":
    unittest.main()
