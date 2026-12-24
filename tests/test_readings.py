"""Our own close translation. Run: python -m unittest tests.test_readings"""
from __future__ import annotations

import json
import pathlib
import tempfile
import unittest

from pipeline import readings


class ReadingsTest(unittest.TestCase):
    def read(self, **change):
        v = {"ref": "1:1", "status": "smoothed", "label": "L", "greek_html": "ἦν ὁ <mark>λόγος</mark>.", "ours_html": "The <mark>Word</mark> was.",
             "web_html": "It’s <mark>the</mark> Word", "words": [["ἦν", "was"], ["ὁ λόγος", "the Word"]], "notes": [["N", "<b lang=grc>λόγος</b>, word"]], **change}
        p = pathlib.Path(tempfile.mkdtemp()) / "x.json"
        p.write_text(json.dumps([v]), encoding="utf-8")
        return readings.read(p, "john.ours", {"1:1": ("p", "ἦν ὁ λόγος.")}, {"john.web": {"p": "It's the Word\""}})

    def test_read(self):
        out = self.read()
        self.assertEqual(out["translations"], [("p", "john.ours", "The Word was.", "")])
        self.assertEqual(out["reading_marks"], [("p", "", 5, 5), ("p", "john.ours", 4, 4), ("p", "john.web", 5, 3)])
        self.assertEqual(out["reading_notes"], [("p", 0, "N", "λόγος, word")])

    def test_refuses_what_does_not_match(self):
        for change in ({"greek_html": "ἦν λόγος."}, {"words": [["ἦν", "was"]]}, {"web_html": "Other words"}, {"status": "fine"}, {"ours_html": "<b>The</b> Word"}):
            with self.assertRaises(ValueError, msg=str(change)):
                self.read(**change)


if __name__ == "__main__":
    unittest.main()
