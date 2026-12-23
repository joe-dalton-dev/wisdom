"""The Perseus splitter, on a small invented file. Run: python -m unittest tests.test_edition"""
from __future__ import annotations

import hashlib
import json
import pathlib
import tempfile
import unittest

from pipeline import edition
from pipeline.verify import span_ok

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

    def test_tamil_vowel_signs_count_in_spans(self):
        self.assertTrue(span_ok("அகர முதல,", "அகர முதல எழுத்தெல்லாம்"))
        self.assertFalse(span_ok("அகரா முதல", "அகர முதல எழுத்தெல்லாம்"))


if __name__ == "__main__":
    unittest.main()
