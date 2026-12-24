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

    def test_index_leaves_out_whole_chapters(self):
        p = pathlib.Path(tempfile.mkdtemp()) / "x.xml"
        p.write_text('<term>LIGHT</term><def><ref parsed="|John|1|4|0|5"/><ref parsed="|John|3|0|0|0"/><ref parsed="|Matt|1|1|0|0"/></def>', encoding="utf-8")
        self.assertEqual(c.read_index(p), [("LIGHT", {("John", 1, 4), ("John", 1, 5), ("Matt", 1, 1)})])

    def test_homilies_follow_the_verses_they_name_or_quote(self):
        d = pathlib.Path(tempfile.mkdtemp())
        head = "x\n" + "=" * 30 + "\n"
        (d / "1.txt").write_text(head + "Homily I.\n\nMatt. V. 1, 2.\n\n“And seeing the crowds he went up.”\n\nHe sat down.\n\n"
                                 "“Blessed are the poor in spirit for theirs is the kingdom.” What is this?\n\nMore on it.\n\nMatt. 5:4. “They mourn.” Why?", encoding="utf-8")
        (d / "2.txt").write_text(head + "Matt. 5:5\n\nThe meek.", encoding="utf-8")
        english = {1: "seeing the crowds he went up into a mountain", 2: "he opened his mouth", 3: "blessed are the poor in spirit for theirs is the kingdom of heaven", 4: "blessed are they that mourn", 5: "the meek"}
        verses = [{"chapter": 5, "verse": v, "english": [t]} for v, t in english.items()]
        got = [(n["section"], n["verses"], n["how"], n["text"].split("\n")[-1]) for n in c.read_homilies({"english": ".", "names": ["Matt"], "unmarked": {2: ["Homily II.", "Matt. 5:5"]}}, d, verses)]
        self.assertEqual(got, [("1.1", [(5, 1), (5, 2)], "", "He sat down."), ("1.2", [(5, 3)], "quotes the verse", "More on it."), ("1.3", [(5, 4)], "", "“They mourn.” Why?"),
                               ("2.1", [(5, 5)], "", "The meek.")])

    def test_scholia_split_at_verse_numbers(self):
        d = pathlib.Path(tempfile.mkdtemp())
        (d / "0000007.txt").write_text("x\n" + "=" * 30 + "\n## From the first.\n\nLoose.\n\n1–2. “Behold.”] He comes.\n\nAnd more.\n\n4. “Grace.”] A gift.", encoding="utf-8")
        got = [(n["verses"], n["text"]) for n in c.read_scholia({"english": ".", "files": {1: 7}}, d, [{"chapter": 1, "verse": v} for v in range(1, 5)])]
        self.assertEqual(got, [([(1, 1), (1, 2)], "“Behold.” He comes.\nAnd more."), ([(1, 4)], "“Grace.” A gift.")])

    def test_footnotes_may_hold_question_marks_and_doubts(self):
        p = pathlib.Path(tempfile.mkdtemp()) / "x.xml"
        p.write_text("<book><verse>1 John 2:3</verse><note>3 τίς; ὁ WH RP ] τί; ὁ Treg; – NA</note><verse>1 John 2:4</verse><note>2:4–5 καὶ … τό RP ] ⟦WH⟧ </note></book>", encoding="utf-8")
        names = {"WH": "W", "RP": "R", "Treg": "T", "NA": "N", "⟦WH⟧": "W in brackets"}
        self.assertEqual(c.read_textual(p, 2, names), [(3, "τίς; ὁ", "W, R", [["read τί; ὁ", "T"], ["leave this out", "N"]]), (4, "καὶ … τό", "R", [["print this as doubtful", "W in brackets"]])])

    def test_shared_sources_get_the_book_filled_in(self):
        cfg = {"books": {"mark": {"cite": "Mark", "file": "Mk"}}, "sources": [{"id": "a", "book": "luke"}, {"id": "b", "book": "mark"}, {"id": "w", "original": "{file}.xml"}]}
        got = c.for_book(cfg, "mark")
        self.assertEqual([(s["id"], s.get("original")) for s in got["sources"]], [("b", None), ("w-mark", "Mk.xml")])
        self.assertEqual((got["book"], got["cite"]), ("mark", "Mark"))

    def test_word_list_only_where_the_greek_is_the_same(self):
        d = pathlib.Path(tempfile.mkdtemp())
        (d / "g.tsv").write_text("ref\tgloss\ttext\tafter\nJHN 1:1!1\t-\tκατ\t’\nJHN 1:1!2\tdream\tὄναρ\t.\nJHN 1:2!1\tother\tἄλλος\t \n", encoding="utf-8")
        verses = [{"id": "a", "chapter": 1, "verse": 1, "original": "κατʼ ὄναρ."}, {"id": "b", "chapter": 1, "verse": 2, "original": "ἄλλο"}]
        self.assertEqual(list(c.reference({"reader": "glosses", "original": "g.tsv"}, d, {}, verses, [1])), [("a", 2, [["κατ’", ""], ["ὄναρ.", "dream"]])])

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
