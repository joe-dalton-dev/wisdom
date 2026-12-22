"""Matching older commentary to verses. Run: python -m unittest tests.test_commentary"""
from __future__ import annotations

import pathlib
import tempfile
import unittest

from pipeline import commentary as c


class CommentaryTest(unittest.TestCase):
    def test_numbers(self):
        self.assertEqual([c.roman(x) for x in ("iv", "XVIII", "xlii")], [4, 18, 42])
        self.assertEqual(list(c.span("37-40")), [37, 38, 39, 40])

    def test_titles_keep_small_words_small(self):
        self.assertEqual(c.title_case("DEPRAVITY OF MAN"), "Depravity of Man")
        self.assertEqual(c.title_case("Excellency and Glory of Christ, The"), "Excellency and Glory of Christ, The")

    def test_index_leaves_out_whole_chapters_and_other_books(self):
        p = pathlib.Path(tempfile.mkdtemp()) / "x.xml"
        p.write_text('<term>LIGHT</term><def><ref parsed="|John|1|4|0|5"/><ref parsed="|John|3|0|0|0"/><ref parsed="|Matt|1|1|0|0"/></def>', encoding="utf-8")
        self.assertEqual(c.read_index(p), [("LIGHT", {(1, 4), (1, 5)})])

    def test_quotation_finds_its_full_homily(self):
        word = "shepherds wandering quietly beneath ancient mountains singing"
        whole = {"id": "chrysostom.18.3", "section": "18.3", "text": word + " together always"}
        other = {"id": "chrysostom.18.1", "section": "18.1", "text": "nothing similar appears within these sentences"}
        voices = {"C": ["Chrysostom", "", "chrysostom"], "T": ["Theophylact", "", ""]}
        find = lambda title, voice, text=word: c.full_work({"title": title, "voice": voice, "text": text}, {"chrysostom": [other, whole]}, voices)  # noqa: E731
        self.assertIs(find("Hom. xviii. 3", "C"), whole)
        self.assertIsNone(find("Hom. xix. 3", "C"))
        self.assertIsNone(find("Hom. xviii. 3", "T"))
        self.assertIsNone(find("Hom. xviii. 3", "C", "entirely different vocabulary throughout"))

    def test_printed_numbers_name_their_passages(self):
        verses = [{"id": r, "ref": r} for r in ("3.1", "33.1a", "33.1b", "33.10", "34.1")]
        self.assertEqual(c.named(["33.1", "34"], verses), ["33.1a", "33.1b", "34.1"])
        with self.assertRaises(ValueError):
            c.named(["35"], verses)

    def test_simplicius_keeps_only_the_comments(self):
        d = pathlib.Path(tempfile.mkdtemp())
        part = '<div n="{}" type="chapter"><head>CHAP.</head><p>Epictetus</p>{}</div>'
        (d / "s.xml").write_text(part.format(1, "") + part.format(2, '<div type="commentary"><head>COMMENT.</head><p>Uſe th<gap reason="illegible"><desc>•</desc></gap>s</p></div>') + "THE END", encoding="utf-8")
        src = {"id": "s", "english": "s.xml", "ends_at": "THE END", "unnumbered": 9, "verses": {2: "1, 2"}}
        got = [(n["title"], n["verses"], n["text"]) for n in c.read_simplicius(src, d, 1, {})]
        self.assertEqual(got, [("Comment on chapter 1 and chapter 2", ["1", "2"], "Use th[?]s")])
        self.assertEqual(list(c.read_simplicius(src, d, 2, {})), [])

    def test_footnote_numbers_do_not_hide_a_verse(self):
        d = pathlib.Path(tempfile.mkdtemp())
        (d / "Book 1.html").write_text("[Introduction]</b>3 <i>All things were made.</i><br><br>Text.<br><br>4 <SUP>4</SUP> <i>In it was Life.</i><br><br>More.", encoding="utf-8")
        got = [(n["verses"], n["text"]) for n in c.read_cyril({"english": "."}, d, 1, {})]
        self.assertEqual(got, [([3], "All things were made.\nText."), ([4], "In it was Life.\nMore.")])


if __name__ == "__main__":
    unittest.main()
