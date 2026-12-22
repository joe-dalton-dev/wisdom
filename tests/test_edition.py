"""The Perseus splitter, on a small invented file. Run: python -m unittest tests.test_edition"""
from __future__ import annotations

import hashlib
import json
import pathlib
import tempfile
import unittest

from pipeline import edition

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


if __name__ == "__main__":
    unittest.main()
