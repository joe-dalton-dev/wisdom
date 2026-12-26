"""The Perseus splitter, on a small invented file. Run: python -m unittest tests.test_edition"""
from __future__ import annotations

import hashlib
import json
import pathlib
import tempfile
import unittest

from pipeline import edition
from pipeline.verify import span_ok, tamil_span, verify

TEI = """<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><div type="edition"><head>Title</head>
<div type="textpart" subtype="book" n="1"><div type="textpart" subtype="chapter" n="1">
<div type="textpart" subtype="section" n="1"><p>Μία <del>δύο</del> τρεῖς. Θέλεις; <choice><sic>χχ</sic><corr>καλόν</corr></choice><note>ed.</note> ἔστιν.</p></div>
</div><div type="textpart" subtype="chapter" n="2">
<div type="textpart" subtype="section" n="1"><p>%s. %s.</p></div><div type="textpart" subtype="section" n="2"><p>τέλος.</p></div>
</div></div></div></body></text></TEI>""" % (" ".join(["λόγος"] * 30), " ".join(["φύσις"] * 30))


class Edition(unittest.TestCase):
    def test_split(self):
        with tempfile.TemporaryDirectory() as t:
            root = pathlib.Path(t)
            (root / "x.xml").write_text(TEI, encoding="utf-8")
            book = {"id": "x", "title": "X", "tradition": "cla", "lang": "grc", "edition": "x.xml", "speaker": "Seneca",
                    "sha256": hashlib.sha256((root / "x.xml").read_bytes()).hexdigest()}
            cfg = {"edition_root": t, "out_dir": str(root / "out"), "books": [book]}
            self.assertEqual(edition.run_split(cfg)[0]["passages"], 4)
            units = [json.loads(x) for x in (root / "out/x/sentences.jsonl").read_text(encoding="utf-8").splitlines()]
            self.assertEqual([u["ref"] for u in units], ["1.1", "1.2.1a", "1.2.1b", "1.2.2"])
            self.assertEqual(units[0]["text"], "Μία τρεῖς. Θέλεις; καλόν ἔστιν.")
            book["sha256"] = "0"
            with self.assertRaises(SystemExit):
                edition.run_split(cfg)

    def test_slips_are_repaired_in_the_named_passage_only(self):
        used, book = set(), {"id": "x", "lang": "lat", "typos": [["1.1a", "eum gladio", "cum gladio"]]}
        self.assertEqual(edition.repair("Num- quam eum eum gladio", book, "1.1a", used), "Numquam eum cum gladio")
        self.assertEqual(used, {0})
        self.assertEqual(edition.repair("eum gladio", book, "1.1b", used), "eum gladio")
        with self.assertRaises(SystemExit):
            edition.repair("gladio", book, "1.1a", used)
        self.assertEqual(edition.repair("α- β", {"id": "x", "lang": "grc"}, "1.1", used), "α- β")

    def test_long_sentence_is_cut_at_half_stops_and_nothing_is_lost(self):
        text = "· ".join(" ".join(["ἀρετή"] * 20) for _ in range(4)) + "."
        parts = edition.passages(text, "grc")
        self.assertEqual(len(parts), 4)
        self.assertEqual(" ".join(parts), text)

    def test_couplets_keep_their_number_and_hide_the_heading(self):
        with tempfile.TemporaryDirectory() as t:
            root = pathlib.Path(t)
            (root / "k.txt").write_text("# head\n\n@@@ PAGE 1 தலைப்பு (Title)\n1\tஅகர முதல / உலகு.\n\n@@@ PAGE 2 இரண்டு (Two)\n"
                                        "2\tகற்றதனால் ஆய / எனின்.\n", encoding="utf-8")
            book = {"id": "k", "title": "K", "tradition": "tam", "lang": "tam", "format": "couplets", "couplets": 2,
                    "edition": "k.txt", "speaker": "Tiruvalluvar", "no_speaker_from": 2,
                    "sha256": hashlib.sha256((root / "k.txt").read_bytes()).hexdigest()}
            cfg = {"edition_root": t, "out_dir": str(root / "out"), "books": [book]}
            self.assertEqual(edition.run_split(cfg)[0]["passages"], 2)
            read = lambda n: [json.loads(x) for x in (root / f"out/k/{n}.jsonl").read_text(encoding="utf-8").splitlines()]  # noqa: E731
            self.assertEqual([(u["id"], u["ref"], u["text"]) for u in read("sentences")],
                             [("k.001.001", "1", "அகர முதல உலகு."), ("k.002.001", "2", "கற்றதனால் ஆய எனின்.")])
            self.assertEqual([p["speaker"] for p in read("published")], ["Tiruvalluvar", ""])
            self.assertNotIn("தலைப்பு", (root / "out/k/windows_sentence.jsonl").read_text(encoding="utf-8"))
            book["typos"] = [["ஆய", "ஆன"]]
            edition.run_split(cfg)
            self.assertEqual(read("sentences")[1]["text"], "கற்றதனால் ஆன எனின்.")
            book["typos"] = [["zz", "y"]]
            with self.assertRaises(SystemExit):
                edition.run_split(cfg)
            del book["typos"]
            book["couplets"] = 3
            with self.assertRaises(SystemExit):
                edition.run_split(cfg)

    def test_verses_are_cited_by_tablet_and_line(self):
        with tempfile.TemporaryDirectory() as t:
            f = pathlib.Path(t) / "e.txt"
            f.write_text("# head\n\n@@@ PAGE 1 Tablet I\n1-2\tenūma eliš lā nabû šamāmū / šap[liš] ammatum\n3\tapsû-ma rēštû\n\n"
                         "@@@ PAGE 4 Tablet IV\n1\tiddûšum-ma parak rubûtim\n", encoding="utf-8")
            book = {"id": "e", "format": "verses", "edition": "e.txt", "tablets": [3, 1]}
            book["sha256"] = hashlib.sha256(f.read_bytes()).hexdigest()
            with self.assertRaises(SystemExit):  # tablet 4 where tablet 2 is expected
                edition.split_book(book, pathlib.Path(t))
            f.write_text(f.read_text(encoding="utf-8").replace("PAGE 4 Tablet IV", "PAGE 2 Tablet II"), encoding="utf-8")
            book["sha256"] = hashlib.sha256(f.read_bytes()).hexdigest()
            units = edition.split_book(book, pathlib.Path(t))
            self.assertEqual([(u["id"], u["ref"]) for u in units],
                             [("e.001.001", "I 1-2"), ("e.001.002", "I 3"), ("e.002.001", "II 1")])
            self.assertEqual(units[0]["text"], "enūma eliš lā nabû šamāmū šapliš ammatum")
            self.assertEqual(units[0]["printed"][1], "šap[liš] ammatum")
            f.write_text("@@@ PAGE 1 Tablet I\n1-2a\tapsûm-(ma) / b\n2b\tc\n", encoding="utf-8")
            book |= {"tablets": [2], "split_lines": {1: [2]}, "sha256": hashlib.sha256(f.read_bytes()).hexdigest()}
            units = edition.split_book(book, pathlib.Path(t))
            self.assertEqual([(u["ref"], u["text"]) for u in units], [("I 1-2a", "apsûm-ma b"), ("I 2b", "c")])
            book["tablets"] = [3]  # a line is missing
            with self.assertRaises(SystemExit):
                edition.split_book(book, pathlib.Path(t))

    def test_tamil_vowel_signs_count_in_spans(self):
        self.assertTrue(span_ok("அகர முதல,", "அகர முதல எழுத்தெல்லாம்"))
        self.assertFalse(span_ok("அகரா முதல", "அகர முதல எழுத்தெல்லாம்"))
        # words divided in another place are the same quote; a changed letter is not
        line = "மலர்மிசை ஏகினான் மாணடி சேர்ந்தார் நிலமிசை நீடுவாழ் வார்."
        self.assertEqual(tamil_span("நிலமிசை நீடுவாழ்வார்", line), "நிலமிசை நீடுவாழ் வார்")
        self.assertEqual(tamil_span("மாண் அடி சேர்ந்தார்", line), "மாணடி சேர்ந்தார்")
        self.assertEqual(tamil_span("அடி சேர்ந்தார்க்கு", "இலானடி சேர்ந்தார்க்கு யாண்டும்"), "னடி சேர்ந்தார்க்கு")
        self.assertEqual(tamil_span("மாண்ட", line), "")
        self.assertEqual(tamil_span("நீடுவாழ்வோர்", line), "")
        self.assertEqual(tamil_span("the நீடுவாழ்வார்", line), "")
        self.assertEqual(tamil_span("மகற்கு", "தந்தை மகற்காற்றும் நன்றி"), "மகற்கா")
        self.assertEqual(tamil_span("மகற்கு ஆற்றும்", "தந்தை மகற்காற்றும் நன்றி"), "மகற்காற்றும்")
        self.assertEqual(tamil_span("மகளுக்கு", "தந்தை மகற்காற்றும் நன்றி"), "")
        self.assertEqual(tamil_span("பாத்தூண் உடைத்தாyin", "பாத்தூண் உடைத்தாயின் வாழ்க்கை"), "பாத்தூண் உடைத்தாயின்")
        self.assertEqual(tamil_span("வார்", "நீடுவாழ்"), "")
        w = {"targets": [{"id": "k.1", "text": line}], "context_before": [], "context_after": []}
        rec = {"unit_id": "k.1", "confidence": 0.9, "topics": [], "themes": [{"id": "T0101", "salience": 2, "span": "நீடுவாழ்வார்"}]}
        out = verify("R2", w, json.dumps({"records": [rec]}), {"$THEME_IDS": ["T0101"], "$TOPIC_IDS": []})
        self.assertEqual(out["accepted"][0]["themes"][0]["span"], "நீடுவாழ் வார்")


if __name__ == "__main__":
    unittest.main()
