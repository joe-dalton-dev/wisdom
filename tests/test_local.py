"""End-to-end test of the local (Ollama) path on a few Greek verses, with a stand-in Ollama server and Claude client.

Run: python -m unittest tests.test_local
"""
from __future__ import annotations

import contextlib
import http.server
import io
import json
import pathlib
import re
import sqlite3
import tempfile
import threading
import types
import unittest
from unittest import mock

from pipeline import gold, greek, local, merge, panel, runner, vault
from pipeline.ollama import OllamaClient, window_schema
from pipeline.openrouter import OpenRouterClient
from pipeline.runner import Runner
from pipeline.assemble import Codebook
from pipeline.verify import greek_span, span_ok, verify

GREEK = """ΚΑΤΑ ΙΩΑΝΝΗΝ
John 5:2\tἔστιν δὲ ἐν τοῖς Ἱεροσολύμοις κολυμβήθρα.
John 5:3\tἐν ταύταις κατέκειτο ⸀πλῆθος τῶν ἀσθενούντων.
John 5:5\tἦν δέ τις ἄνθρωπος ἐκεῖ ⸂ὀκτὼ ἔτη⸃ ἔχων.
John 5:6\tτοῦτον ἰδὼν ὁ Ἰησοῦς λέγει αὐτῷ· Θέλεις ὑγιὴς γενέσθαι;
John 5:7\tἀπεκρίθη αὐτῷ ὁ ἀσθενῶν· Κύριε, ἄνθρωπον οὐκ ἔχω.
John 5:8\tλέγει αὐτῷ ὁ Ἰησοῦς· Ἔγειρε ἆρον τὸν κράβαττόν σου καὶ περιπάτει.
John 6:1\tΜετὰ ταῦτα ἀπῆλθεν ὁ Ἰησοῦς διʼ αὐτοῦ.
"""
MORPH = "040502 V- 3PAI-S-- ἔστιν ἔστιν ἔστι(ν) εἰμί\n"
HEAD = "# T\nSource: x\n" + "=" * 60 + "\n\n"
ENGLISH = {(5, 2): "Now there is a pool.", (5, 3): "In these lay a multitude.", (5, 4): "[for an angel went down]",
           (5, 5): "And a certain man was there.", (5, 6): "Jesus saith, Wouldest thou be made whole?",
           (5, 7): "The sick man answered.", (5, 8): "Arise, take up thy bed, and walk.", (6, 1): "After these things."}


def reply(model: str, system: str, user: str) -> str:
    block = user.split("TARGETS:\n", 1)[1].split("\n\nCONTEXT AFTER:", 1)[0]
    recs = []
    for uid, text in re.findall(r"^\[([^\]]+)\] (.*)$", block, re.M):
        w = text.split()[0]
        if "A1_themes" in system:
            r = {"themes": [{"id": "T0304", "salience": 2, "span": w}], "topics": [], "reason": "x"}
        elif "A1_norms" in system:
            r = {"norms": [], "reason": "x"}
        elif "J2_themes" in system:
            r = {"themes": [{"id": "T0302", "salience": 2, "span": w}, {"id": "T1204", "salience": 2, "span": w}], "topics": [],
                 "reason": "Kept the second.", "open": uid == "john.005.005"}
        elif "R2_themes" in system:
            # The readers differ on 5:3 (another theme) and on 5:5 (central or in passing).
            opus = model == "claude-opus-5-6"
            tid = "T0302" if uid == "john.005.003" and not opus else "T0304"
            r = {"themes": [{"id": tid, "salience": 1 if uid == "john.005.005" and opus else 2, "span": w}], "topics": [],
                 "proposal": {"label": "", "reason": "", "span": ""}}
        elif "R3_norms" in system:
            r = {"norms": [{"modality": "obligation", "scope": "occasion", "action": "walk", "addressee": "", "target": "", "condition": "",
                            "sanction": "", "topic": "none", "span": "περιπάτει"}] if "περιπάτει" in text else []}
        elif "R5_voice" in system:
            r = {"speech_act": "narration", "force": "descriptive", "social": []}
        elif "S1_discourse" in system:
            r = {"speech_act": "dialogue", "force": "descriptive", "addressee": "",
                 "speaker": "Jesus Christ" if model.startswith("gemma") else "Jesus"}
        elif "S2_theme" in system:
            # The second model gives a neighbour from the same domain on verse 5:3 and another domain on 5:5.
            tid = "T0304"
            if not model.startswith(("gemma", "claude-opus")):
                tid = {"john.005.003": "T0302", "john.005.005": "T0101"}.get(uid, tid)
            r = {"themes": [{"id": tid, "salience": 2, "span": w}], "topics": [], "proposal": {"label": "", "reason": "", "span": ""}}
        elif "S3_norm" in system:
            r = {"norms": [{"modality": "obligation", "action": "walk", "addressee": "the sick man", "target": "", "condition": "",
                            "sanction": "", "topic": "none", "span": "περιπάτει"}] if "περιπάτει" in text else []}
        else:
            r = {"mentions": [{"span": w, "type": "person", "referent": "the Jews", "social_category": "none", "role": "none"}]}
        recs.append({"unit_id": uid, **r, "confidence": 0.9})
    return json.dumps({"records": recs}, ensure_ascii=False)


class Handler(http.server.BaseHTTPRequestHandler):
    seen: list = []

    def log_message(self, *a):
        pass

    def _send(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        names = ["gemma4:12b", "qwen3.5:9b"]
        self._send({"/api/version": {"version": "0.40.25"}, "/api/tags": {"models": [{"name": n, "digest": "d-" + n} for n in names]},
                    "/api/ps": {"models": [{"name": n, "size": 100, "size_vram": 100, "context_length": 20480} for n in names]}}[self.path])

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        Handler.seen.append(body)
        if self.path == "/openrouter":
            text = reply(body["model"], body["messages"][0]["content"], body["messages"][1]["content"])
            return self._send({"id": "x", "model": body["model"], "provider": "Host", "usage": {"prompt_tokens": 9, "completion_tokens": 9, "cost": 0.2},
                               "choices": [{"finish_reason": "stop", "message": {"content": text}}]})
        system, user = body["messages"][0]["content"], body["messages"][1]["content"]
        text = reply(body["model"], system, user) if "TARGETS:" in user else "KINGFISHER"
        self._send({"message": {"content": text}, "done_reason": "stop", "prompt_eval_count": 9000, "eval_count": 50,
                    "eval_duration": 10 ** 9, "total_duration": 10 ** 9})


class FakeClaude:
    """Batches only: each request is answered at once."""
    def __init__(self, skips=(), cache=lambda bid, k: (0, 0)):
        self.cache = cache  # (batch, place in it) -> tokens read from and written to the cache
        self._b, self.skips = {}, skips  # (model, card, verse) left out of any reply that covers more than one verse
        self.messages = types.SimpleNamespace(batches=types.SimpleNamespace(
            create=self.create, retrieve=lambda i: types.SimpleNamespace(id=i, processing_status="ended"), results=self.results))

    def create(self, requests):
        self._b[f"b{len(self._b)}"] = requests
        return types.SimpleNamespace(id=f"b{len(self._b) - 1}")

    def results(self, bid):
        for k, r in enumerate(self._b[bid]):
            p = r["params"]
            read, wrote = self.cache(bid, k)
            text = reply(p["model"], p["system"][0]["text"], p["messages"][0]["content"])
            recs = json.loads(text)["records"]
            keep = [x for x in recs if len(recs) == 1 or not any(
                p["model"] == m and card in p["system"][0]["text"] and x["unit_id"] == uid for m, card, uid in self.skips)]
            text = json.dumps({"records": keep}, ensure_ascii=False)
            usage = types.SimpleNamespace(input_tokens=100, output_tokens=100, cache_read_input_tokens=read, cache_creation_input_tokens=wrote,
                                          cache_creation=types.SimpleNamespace(ephemeral_1h_input_tokens=wrote))
            msg = types.SimpleNamespace(id="m", model=p["model"], stop_reason="end_turn", usage=usage,
                                        content=[types.SimpleNamespace(type="text", text=text)])
            yield types.SimpleNamespace(custom_id=r["custom_id"], result=types.SimpleNamespace(type="succeeded", message=msg))


class LocalTest(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        t = self.tmp
        (t / "greek").mkdir()
        (t / "greek/G.txt").write_text(GREEK, encoding="utf-8")
        (t / "greek/M.txt").write_text(MORPH, encoding="utf-8")
        (t / "en").mkdir()
        (t / "en/asv.txt").write_text(HEAD + "\n\n".join(f"{c}:{v} {x}" for (c, v), x in ENGLISH.items()), encoding="utf-8")
        for ch in (5, 6):
            (t / f"en/kjv{ch}.txt").write_text(HEAD + "\n\n".join(f"{v} K {x}" for (c, v), x in ENGLISH.items() if c == ch), encoding="utf-8")
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        Handler.seen = []
        self.cfg = {"corpus_root": str(t / "en"), "greek_root": str(t / "greek"), "out_dir": str(t / "out"),
                    "vault_dir": str(t / "vault"), "gold_split_file": str(t / "out/gold/split.json"),
                    "ollama_url": f"http://127.0.0.1:{self.server.server_port}", "candidates": ["gemma4:12b", "qwen3.5:9b"],
                    "primary": {"model": "gemma4:12b", "text": "en"}, "second": {"model": "qwen3.5:9b", "text": ""},
                    "books": [{"id": "john", "short": "John", "title": "Gospel of John", "tradition": "bib", "greek": "G.txt",
                               "morph": "M.txt", "english": {"asv": "asv.txt", "web": "asv.txt"}, "flags": {"5:6-7": "A note"}}]}
        self.cfg_path = t / "john.yaml"
        self.cfg_path.write_text(json.dumps(self.cfg), encoding="utf-8")
        p = mock.patch.object(greek, "fetch", lambda cfg: [])
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def cli(self, *args) -> str:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            local.main([*args, "--config", str(self.cfg_path)])
        return buf.getvalue()

    def test_split(self):
        m = greek.run_split(self.cfg)[0]
        self.assertEqual((m["verses"], m["chapters"], m["not_in_greek"]), (7, 2, ["5:4"]))
        rows = merge._jsonl(self.tmp / "out/john/sentences.jsonl")
        self.assertNotIn("⸂", rows[2]["text"])  # apparatus marks are removed, the words stay
        self.assertIn("ὀκτὼ ἔτη ἔχων", rows[2]["text"])
        self.assertEqual(rows[0]["words"][0]["lemma"], "εἰμί")
        w = merge._jsonl(self.tmp / "out/john/windows_sentence.jsonl")[0]
        we = merge._jsonl(self.tmp / "out/john/windows_sentence_en.jsonl")[0]
        self.assertNotIn("en", w["targets"][0])
        self.assertEqual(we["targets"][0]["en"], "ASV: Now there is a pool.")
        self.assertEqual(greek.read_english(self.tmp / "en", "kjv{5..6}.txt")[6, 1], "K After these things.")
        (self.tmp / "en/jo1002.txt").write_text(HEAD + "3 K Hereby we know.", encoding="utf-8")
        self.assertEqual(greek.read_english(self.tmp / "en", "jo1{002..002}.txt"), {(2, 3): "K Hereby we know."})

    def test_a_later_addition_inside_a_verse_is_left_out(self):
        text = {(16, 8): "ἐφοβοῦντο γάρ. ⟦Πάντα δὲ τὰ παρηγγελμένα.⟧"}
        greek.leave_out(text, {"16:8": "⟦"})
        self.assertEqual(text[16, 8], "ἐφοβοῦντο γάρ.")
        with self.assertRaises(SystemExit):
            greek.leave_out(text, {"16:8": "⟦"})  # nothing to cut: the source or the config changed

    def test_estimate_uses_the_density_of_each_book(self):
        greek.run_split(self.cfg)
        low, high = (panel.estimate({**self.cfg, "books": [{**self.cfg["books"][0], "dense": d}]}, "john")["total"] for d in (1.0, 2.0))
        self.assertLess(low, high)

    def test_greek_spans(self):
        self.assertTrue(span_ok("αγαπη του θεου", "τὴν ἀγάπην· ἀγάπη τοῦ θεοῦ"))
        self.assertTrue(span_ok("δι' αὐτοῦ", "πάντα διʼ αὐτοῦ ἐγένετο"))
        self.assertTrue(span_ok("ΛΟΓΟΣ", "ὁ λόγος ἦν"))
        self.assertFalse(span_ok("the word", "ὁ λόγος ἦν"))
        self.assertEqual(greek_span("ὁ bασιλικόs", "λέγει ὁ βασιλικός· Κύριε"), "ὁ βασιλικός")  # Latin b and s
        self.assertEqual(greek_span("ὁ Πιλᾶτος", "λέγει ὁ βασιλικός"), "")
        self.assertEqual(greek_span("basilikos", "λέγει ὁ βασιλικός"), "")  # a transliteration is not a quote
        self.assertEqual(greek_span("ἐνοchλῇ", "ῥίζα πικρίας ἄνω φύουσα ἐνοχλῇ καὶ"), "ἐνοχλῇ")
        self.assertEqual(greek_span("κρατῶμεν τῆς ὁμολogίας", "κρατῶμεν τῆς ὁμολογίας."), "κρατῶμεν τῆς ὁμολογίας")
        self.assertEqual(verify("J3", {"targets": [{"id": "x", "text": "μή τις ῥίζα ἐνοχλῇ"}], "context_before": [], "context_after": []}, json.dumps(
            {"records": [{"unit_id": "x", "confidence": 0.9, "norms": [{"modality": "prohibition", "scope": "general", "action": "trouble", "topic": "none",
                                                     "span": "ἐνοchλῇ"}]}]}), Codebook().enums())["accepted"][0]["norms"][0]["span"], "ἐνοχλῇ")
        self.assertEqual(greek_span("λόgος", "λόγος καὶ λόγος"), "")  # two places fit

    def test_schema_is_tightened(self):
        greek.run_split(self.cfg)
        r = Runner(self.cfg)
        w = merge._jsonl(self.tmp / "out/john/windows_sentence.jsonl")[0]
        s = window_schema(r.agent("S2").schema, w)["properties"]["records"]
        self.assertEqual((s["minItems"], s["maxItems"]), (5, 5))
        self.assertEqual(s["items"]["properties"]["unit_id"]["enum"][0], "john.005.002")
        self.assertNotIn("minItems", r.agent("S2").schema["properties"]["records"])  # the shared schema is untouched

    def test_server_down_uses_no_attempts(self):
        greek.run_split(self.cfg)
        r = Runner({**self.cfg, "ollama_url": "http://127.0.0.1:9"})
        jobs = r.plan(["S2"], ["john"], None, model="gemma4:12b")
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(r.run_sync(jobs, 1.0, workers=1)["stopped_by_cap"])
        self.assertEqual({r.ledger.get(j["key"])["attempts"] for j in jobs}, {0})

    def test_full_flow(self):
        self.cli("split")
        doc = [json.loads(x) for x in self.cli("doctor").splitlines()]
        self.assertTrue(all(d["format_ok"] and d["full_prompt_read"] and d["on_gpu_pct"] == 100 for d in doc))
        body = Handler.seen[0]
        self.assertEqual((body["truncate"], body["think"], body["options"]["num_ctx"]), (False, False, 20480))

        with mock.patch.object(Runner, "client", FakeClaude()):
            out = self.cli("reference", "--yes", "--windows", "3")
        self.assertIn("'unresolved': 0", out)
        gold_rows = merge._jsonl(self.tmp / "out/gold/john/gold_S2.jsonl")
        self.assertEqual(len(gold_rows), 7)
        out = self.cli("compare")
        self.assertIn("Best on dev: gemma4:12b", out)
        self.assertIn("Second opinion: qwen3.5:9b", out)
        self.assertIn("Claude Opus against Claude Sonnet on dev: themes", out)
        self.assertTrue((self.tmp / "out/gold/john/out_S2@gemma4-12b@en.jsonl").exists())

        # A recipe calls the same model with extra rules and reasoning, and keeps its labels apart.
        Handler.seen.clear()
        out = self.cli("compare", "--model", "gemma4:12b+think", "--text", "en")
        body = Handler.seen[0]
        self.assertEqual((body["model"], body["think"], body["options"]["num_predict"]), ("gemma4:12b", True, 8192))
        self.assertTrue(any("LAST CHECKS" in x["messages"][0]["content"] for x in Handler.seen))
        self.assertIn("Second opinion: qwen3.5:9b", out)
        self.assertTrue((self.tmp / "out/gold/john/out_S2@gemma4-12b-think@en.jsonl").exists())
        self.assertIn("themes: reference", self.cli("errors", "--model", "gemma4:12b+think", "--text", "en"))

        # Rented models: own cap, reported cost, never suggested as the local winner, no effect on the Claude budget.
        before = Runner(gold.gold_cfg(self.cfg)).spent()
        with mock.patch.dict("os.environ", {"OPENROUTER_API_KEY": ""}), self.assertRaises(SystemExit):
            self.cli("compare", "--model", "gemma4-31b-online+rules", "--text", "en")
        rented = OpenRouterClient(url=self.cfg["ollama_url"] + "/openrouter", key="k")
        with mock.patch.object(Runner, "rented", rented):
            out = self.cli("compare", "--model", "gemma4-31b-online+rules", "--text", "en")
        self.assertIn("OpenRouter spend: $", out)
        self.assertIn("Best on dev: gemma4:12b", out)
        r = Runner(gold.gold_cfg(self.cfg))
        self.assertAlmostEqual(r.spent(), before)
        self.assertGreater(r.spent("openrouter"), 0.19)
        self.assertTrue(r.over_cap("gemma4-31b-online+rules", 9) == (r.spent("openrouter") >= 1.0))

        self.cli("run", "--chapter", "5")
        self.cli("run")
        self.cli("run", "--second")
        self.assertIn("0 windows to do", self.cli("run"))
        recs = merge._jsonl(self.tmp / "out/john/out_S2@gemma4-12b@en.jsonl")
        self.assertEqual(recs[0]["_prov"]["digest"], "d-gemma4:12b")

        rows = {r["ref"]: r for r in merge.merge(self.cfg, self.cfg["books"][0])}
        self.assertEqual([rows[k]["themes"][0]["level"] for k in ("5:2", "5:3", "5:5")], ["high", "medium", "low"])
        self.assertEqual((rows["5:5"]["review"], rows["5:2"]["review"]), (True, False))
        self.assertEqual((rows["5:2"]["speaker"], rows["5:2"]["speaker_level"]), ("Jesus", "high"))
        self.assertEqual((rows["5:4"]["status"], rows["5:8"]["norms"][0]["level"]), ("not in Greek text", "high"))
        self.assertEqual(rows["5:2"]["mentions"][0]["name"], "Jews")

        self.cli("publish")
        db = sqlite3.connect(self.tmp / "out/results.sqlite")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM verses").fetchone()[0], 8)
        self.assertEqual(db.execute("SELECT confidence FROM themes WHERE verse_id='john.005.005'").fetchone()[0], "low")
        db.close()
        v = self.tmp / "vault"
        self.assertIn("SBL Greek New Testament leaves this verse out", (v / "Verses/John/John 5.4.md").read_text(encoding="utf-8"))
        dash = (v / "Dashboard.md").read_text(encoding="utf-8")
        self.assertIn("2 of 2", dash)
        self.assertIn("Transcendence & Spirituality", dash)
        # Every link in the vault points at a note that exists.
        names = {p.relative_to(v).as_posix().removesuffix(".md") for p in v.rglob("*.*")}
        for p in v.rglob("*.md"):
            for target in re.findall(r"\[\[([^\]|\\]+)", p.read_text(encoding="utf-8")):
                self.assertIn(target, names, p)

        # Rebuilding touches nothing of the user's, and only rewrites what changed.
        (v / "My notes/mine.md").write_text("mine")
        (v / "Themes/Own.md").write_text("own")
        self.cli("publish")
        self.assertEqual((v / "Themes/Own.md").read_text(), "own")
        self.assertTrue((v / "My notes/mine.md").exists())

    def test_panel(self):
        self.cli("split")
        with mock.patch.object(Runner, "client", FakeClaude()):
            self.cli("reference", "--yes", "--windows", "3")
            with self.assertRaises(SystemExit):  # no full run without a trial that passed
                self.cli("panel", "--yes")
            out = self.cli("trial", "--yes")
            self.assertIn("2 verses where the readers differ", out)
            self.assertIn("PASSED", out)
            self.assertIn("R2 judge:  ", self.cli("sample"))
            spent = Runner({**self.cfg, "out_dir": str(self.tmp / "out/panel")}).spent()
            (self.tmp / "out/panel/trial.json").write_text('{"passed": true}')
            with self.assertRaises(SystemExit):
                self.cli("panel", "--yes")  # a finished book is not run again by accident
            self.cli("panel", "--yes", "--redo")  # the trial covered every window, so nothing is paid twice
            self.assertEqual(Runner({**self.cfg, "out_dir": str(self.tmp / "out/panel")}).spent(), spent)
        rows = {r["ref"]: r for r in merge.merge(self.cfg, self.cfg["books"][0])}
        self.assertEqual([(t["id"], t["level"]) for t in rows["5:2"]["themes"]], [("T0304", "high")])
        self.assertEqual([(t["id"], t["level"]) for t in rows["5:3"]["themes"]], [("T0302", "medium")])  # T1204: nobody proposed it
        self.assertEqual([rows[k]["review"] for k in ("5:2", "5:3", "5:5")], [False, False, True])
        self.assertEqual((rows["5:8"]["norms"][0]["scope"], rows["5:8"]["norms"][0]["level"]), ("occasion", "high"))
        # A label changed after the run shows in the vault, and decided.jsonl keeps the first answer.
        uid, words = rows["5:3"]["id"], rows["5:3"]["text"].split()[0]
        change = {"unit_id": uid, "kind": "themes", "remove": "", "by": "A person", "date": "2026-12-22", "why": "It says so.",
                  "add": {"id": "T0401", "salience": 2, "span": words, "level": "medium"}}
        path = self.tmp / "out/panel/john/corrections.jsonl"
        before = path.with_name("decided.jsonl").read_bytes()
        path.write_text(json.dumps(change, ensure_ascii=False) + "\n", encoding="utf-8")
        fixed = {r["ref"]: r for r in merge.merge(self.cfg, self.cfg["books"][0])}["5:3"]
        self.assertEqual({t["id"] for t in fixed["themes"]}, {"T0302", "T0401"})
        rule = {"kind": "norms", "remove": rows["5:8"]["norms"][0]["span"], "add": None, "why": "Not a rule."}
        path.write_text(json.dumps({**change, **rule, "unit_id": rows["5:8"]["id"]}, ensure_ascii=False) + "\n", encoding="utf-8")
        self.assertEqual({r["ref"]: r for r in merge.merge(self.cfg, self.cfg["books"][0])}["5:8"]["norms"], [])
        drop = {**change, "kind": "social", "remove": "rulers", "add": None}
        groups = [{"category": c, "role": "subject", "span": "x", "level": "high"} for c in ("rulers", "the_poor")]
        self.assertEqual([m["category"] for m in merge.correct({"social": groups}, "x", [drop], {})["social"]], ["the_poor"])
        with self.assertRaises(ValueError):
            merge.correct({"social": groups[1:]}, "x", [drop], {})
        path.write_text(json.dumps(change, ensure_ascii=False) + "\n", encoding="utf-8")
        for bad in ({"kind": "norms", "remove": "λόγος", "add": None}, {"remove": "T0101"},
                    {"add": {**change["add"], "id": "T9999"}}, {"add": {**change["add"], "span": "λόγος"}}):
            with self.assertRaises(ValueError):
                merge.correct({"themes": []}, rows["5:3"]["text"], [{**change, **bad}], {"T0401": ("x", "y")})
        # Another config's book joins the vault only once it has labels.
        other, unit = {**self.cfg, "out_dir": str(self.tmp / "other"), "books": [{**self.cfg["books"][0], "id": "mark", "short": "Mark"}]}, self.tmp / "other/mark"
        unit.mkdir(parents=True)
        (unit / "sentences.jsonl").write_bytes((self.tmp / "out/john/sentences.jsonl").read_bytes())
        (self.tmp / "other.yaml").write_text(json.dumps(other), encoding="utf-8")
        self.cfg_path.write_text(json.dumps({**self.cfg, "publish_with": [str(self.tmp / "other.yaml")]}), encoding="utf-8")
        self.cli("publish")
        self.assertFalse((self.tmp / "vault/Verses/Mark").exists())
        labels = self.tmp / "other/panel/mark/decided.jsonl"
        labels.parent.mkdir(parents=True)
        labels.write_bytes(path.with_name("decided.jsonl").read_bytes())
        self.cli("publish")
        self.assertTrue((self.tmp / "vault/Verses/Mark").exists())
        text = (self.tmp / "vault/Verses/John/John 5.3.md").read_text(encoding="utf-8")
        self.assertIn("2026-12-22, A person: added Compassion & mercy. It says so.", text)
        self.assertEqual(path.with_name("decided.jsonl").read_bytes(), before)
        self.assertIn("Kept the second.", text)
        self.assertIn("claude-fable-5-2", (self.tmp / "vault/Dashboard.md").read_text(encoding="utf-8"))
        # John was labelled before Joy joined the theme list, and the note and the dashboard say so.
        self.assertIn("needs_recheck: true", text)
        self.assertIn("- [[Themes/Joy|Joy]]: theme added in version 0.3.0", text)
        self.assertIn("## Which books need another look", (self.tmp / "vault/Dashboard.md").read_text(encoding="utf-8"))

    def test_a_verse_that_a_reply_keeps_skipping_is_asked_alone(self):
        self.cli("split")
        skips = [("claude-sonnet-5-6", "R3_norms", "john.005.007"), ("claude-fable-5-2", "J2_themes", "john.005.003")]
        (self.tmp / "out/panel").mkdir(parents=True)
        (self.tmp / "out/panel/trial.json").write_text('{"passed": true}')
        with mock.patch.object(Runner, "client", FakeClaude(skips)):
            self.cli("panel", "--yes")
        d = self.tmp / "out/panel/john"
        rows = {r["unit_id"]: r for r in merge._jsonl(d / "decided.jsonl")}
        self.assertTrue(all(panel.complete(r) and not r["unsettled"] for r in rows.values()))
        (gap,) = merge._jsonl(d / "gaps_R3.jsonl")
        self.assertEqual([t["id"] for t in gap["targets"]], ["john.005.007"])
        self.assertIn("john.005.006", [t["id"] for t in gap["context_before"]])
        self.assertEqual([c["unit_id"] for w in merge._jsonl(d / "disputes_J2.jsonl") if ".gap" in w["id"] for c in w["candidates"]],
                         ["john.005.003"])

    def test_reader_names(self):
        uid = next(f"john.001.{n:03}" for n in range(1, 50) if panel.swapped("R2", f"john.001.{n:03}"))
        w = {"id": "w", "book": "john", "chapter": 1, "targets": [{"id": uid, "text": "ὁ"}], "context_before": [], "context_after": []}
        lab = lambda i: json.dumps({"unit_id": uid, "themes": [{"id": i, "salience": 2, "span": "ὁ"}], "topics": []}) + "\n"  # noqa: E731
        (self.tmp / "out_R2.jsonl").write_text(lab("T0304"))  # Opus
        (self.tmp / f"out_R2@{panel.READERS[1][0]}.jsonl").write_text(lab("T0302"))
        text = panel.judge_windows(self.tmp, "R2", [w], {})[0]["candidates"][0]["text"]
        self.assertLess(text.index("T0302"), text.index("T0304"))  # Sonnet is annotator 1 here
        self.assertEqual(panel.name_readers("Kept Annotator 1's label.", "R2", uid), "Kept Sonnet's label.")

    def test_panel_stops_when_the_instructions_are_stored_again_and_again(self):
        def finish(cache, n):
            out = self.tmp / f"finish{n}"
            (out / "x").mkdir(parents=True)
            r = Runner({"out_dir": str(out), "books": [{"id": "x"}]})
            fake = r._client = FakeClaude(cache=cache)
            wins = [{"id": f"x.{k}", "book_title": "X", "tradition": "bib", "chapter": 1, "context_before": [], "context_after": [],
                     "targets": [{"id": f"x.{k}.1", "text": f"λόγος {k}"}]} for k in range(70)]
            a = types.SimpleNamespace(mode="batch", wait=True, yes=True, max_usd=50, command="panel")
            with contextlib.redirect_stdout(io.StringIO()), mock.patch.object(Runner, "process", process):
                try:
                    panel._finish(r, [("R2", "x", w) for w in wins], a, lambda agent, book: {w["id"]: w for w in wins})
                finally:
                    sizes = [len(b) for b in fake._b.values()]
            self.assertEqual(fake._b["b0"][0]["params"]["system"][0]["cache_control"], {"type": "ephemeral", "ttl": "1h"})
            return sizes

        def process(r, job, message, mode, batch_id=None):
            use = runner.usage_of(message)
            r.ledger.record(job["key"], "done", use, runner.cost_usd(use, r.ag(job).model, mode, r.prices), 1, 0, 0)
            return "done"

        self.assertEqual(finish(lambda bid, k: (0, 9000) if bid == "b0" else (9000, 0), 1), [1, 10, 50, 9])
        with self.assertRaises(SystemExit) as e:
            finish(lambda bid, k: (0, 9000), 2)
        self.assertIn("most of these 10 requests", str(e.exception))
        prices = {"m": {"batch": {"input": 4, "output": 20, "cache_read": 0.1, "cache_write": 5}}}
        self.assertAlmostEqual(runner.cost_usd({"cache_write": 10 ** 6, "cache_write_1h": 10 ** 6}, "m", "batch", prices), 8)

    def test_panel_agreement(self):
        lab = lambda *x: {"themes": [{"id": i, "salience": s} for i, s in x], "topics": []}  # noqa: E731
        self.assertFalse(panel.same("R2", lab(("a", 1)), lab(("a", 2))))
        self.assertTrue(panel.same("R2", lab(("a", 3)), lab(("a", 2))))
        a = panel.agreement([(lab(("a", 2)), lab(("a", 2), ("b", 1))), (lab(("a", 2)), lab(("c", 2)))], [])
        self.assertEqual((a["identical"], a["central_differs"], a["labels_per_verse"]), (0, 0.5, 1.25))
        rule = {"modality": "obligation", "scope": "general", "span": "ἀγαπᾶτε ἀλλήλους"}
        self.assertTrue(panel.same("R3", {"norms": [rule]}, {"norms": [{**rule, "span": "ἀγαπᾶτε"}]}))
        self.assertFalse(panel.same("R3", {"norms": [rule]}, {"norms": [{**rule, "span": "μένετε"}]}))

    def test_vault_refuses_foreign_folder(self):
        v = self.tmp / "other"
        v.mkdir()
        (v / "diary.md").write_text("x")
        with self.assertRaises(SystemExit):
            vault.write(v, {"Dashboard.md": "y"})
        self.assertEqual([p.name for p in v.iterdir()], ["diary.md"])


if __name__ == "__main__":
    unittest.main()
