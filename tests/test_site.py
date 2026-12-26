"""The website's graph export. Run: python -m unittest tests.test_site"""
from __future__ import annotations

import json
import pathlib
import sqlite3
import tempfile
import unittest

from pipeline import export, site
from pipeline.versions import Versions


class LocateTest(unittest.TestCase):
    def cut(self, span, text):
        a, n = site.locate(span, text)
        return None if a is None else text.encode("utf-16-le")[2 * a:2 * (a + n)].decode("utf-16-le")

    def test_greek(self):
        t = "ἀλλʼ ἔχῃ ζωὴν αἰώνιον."
        self.assertEqual(self.cut("εχῃ ζωην", t), "ἔχῃ ζωὴν")
        self.assertEqual(self.cut("αἰώνιον", t), "αἰώνιον")  # without the full stop
        self.assertIsNone(self.cut("ζω", t))  # part of a word is not a match
        self.assertIsNone(self.cut("", t))
        self.assertIsNone(self.cut("—", "λόγος — ἦν"))

    def test_right_to_left_keeps_vowel_marks(self):
        self.assertEqual(self.cut("אלהים", "בָּרָא אֱלֹהִים אֵת"), "אֱלֹהִים")
        self.assertEqual(self.cut("احد", "قُلْ هُوَ ٱللَّهُ أَحَدٌ"), "أَحَدٌ")
        self.assertEqual(self.cut("הארץ", "וְאֵת הָאָרֶץ׃"), "הָאָרֶץ")

    def test_counts_like_javascript(self):
        self.assertEqual(site.locate("ihiqqū-ma", "mûšunu ihiqqū-ma\ngipāra"), (7, 9))
        self.assertEqual(site.locate("λόγος", "𝄞 λόγος"), (3, 5))
        self.assertEqual(site.locate("தவம்", "தானம் தவம்இரண்டும் தங்கா"), (6, 4))  # Tamil runs words together
        self.assertEqual(site.locate("அறம் பூண்டார் பெருமை", "ஈண்டுஅறம் பூண்டார்\nபெருமை"), (5, 20))


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        base = {"book": "john", "chapter": 1, "asv": "SECRET ASV", "kjv": "", "status": "labelled", "speaker": "", "speaker_level": "none",
                "speaker_inferred": False, "addressee": "", "speech_act": "", "force": "", "confidence": "high", "review": True, "flag": "",
                "proposal": "", "model": "two readers and a judge", "card": "", "topics": [], "norms": [], "mentions": [], "themes": []}
        theme = {"id": "T0302", "label": "Liberation & salvation", "group": "D03", "salience": 3, "level": "high", "span": "λόγος"}
        rows = [{**base, "id": "john.001.001", "verse": 1, "ref": "1:1", "text": "ἦν ὁ λόγος,", "web": "It's the Word; DROP", "themes": [theme],
                 "passing": [{**theme, "id": "T0304", "label": "Devotion & prayer", "kind": "themes", "salience": 1}],
                 "norms": [{"modality": "prohibition", "action": "fear", "addressee": "", "target": "", "condition": "", "sanction": "",
                            "topic": "none", "level": "low", "span": "ἦν", "scope": "occasion"}],
                 "social": [{"category": "the_poor", "role": "target", "level": "high", "span": "λόγος"}],
                 "mentions": [{"span": s, "name": "God", "type": "deity", "social_category": "", "role": ""} for s in ("ἦν", "λόγος")],
                 "words": [{"word": "ἦν", "lemma": "SECRETLEMMA", "pos": "V-", "parse": "x"}]},
                {**base, "id": "john.001.002", "verse": 2, "ref": "1:2", "text": "", "web": "x", "status": "not in Greek text", "review": False}]
        export.build(self.tmp / "results.sqlite", {"john": rows}, {"D03": "Transcendence & Spirituality"})
        self.cfg = {"out_dir": str(self.tmp / "site"), "featured": [{"passage": "john.001.001", "label": "T0302"}],
                    "books": [{"id": "john", "title": "Gospel of John", "short": "John", "shelf": "religious", "results": str(self.tmp / "results.sqlite"), "language": "grc",
                               "direction": "ltr", "edition": "E", "licence": "L", "missing_note": "M", "published": False, "credits": [],
                               "translations": {"web": {"name": "WEB", "licence": "public domain", "status": "published"}}}]}

    def test_build(self):
        c = site.build(self.cfg, "2026-12-22")
        self.assertEqual((c["passages"], c["translations"], c["findings"], c["findings_without_a_place"]), (2, 2, 5, 0))
        db = sqlite3.connect(self.tmp / "site/graph.sqlite")
        self.assertEqual(db.execute("SELECT kind, name, in_passing, start, length FROM findings ORDER BY id").fetchall(),
                         [("theme", "Liberation & salvation", 0, 5, 5), ("theme", "Devotion & prayer", 1, 5, 5), ("rule", "Must not: fear", 0, 0, 2),
                          ("social", "The poor", 0, 5, 5), ("mention", "God", 0, 0, 2)])
        self.assertEqual(db.execute("SELECT labels FROM passages ORDER BY position").fetchall(), [("final",), ("",)])
        self.assertEqual(db.execute("SELECT text FROM translations LIMIT 1").fetchone()[0], "It's the Word; DROP")
        self.assertEqual(db.execute("SELECT published FROM books").fetchone()[0], 0)
        self.assertEqual(db.execute("SELECT * FROM history").fetchall(), [("2026-12-22", "john", 1, 1, 1)])
        # The labelled verse carries T0302 and T0304, whose rules only got wider, so it needs no look for those.
        todo = {r[0] for r in db.execute("SELECT label FROM to_review WHERE passage = 'john.001.001'")}
        self.assertEqual(todo, {c["label"] for c in Versions().passage("john", {"T0302", "T0304"})})
        self.assertIn("T0207", todo)
        self.assertNotIn("T0302", todo)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM to_review WHERE passage = 'john.001.002'").fetchone()[0], 0)  # never labelled
        self.assertIn("T0207", db.execute("SELECT value FROM meta WHERE key = 'not_looked_for:john'").fetchone()[0])
        self.assertEqual(db.execute("SELECT value FROM meta WHERE key = 'at_least:john'").fetchone()[0], "T0307")
        db.close()
        # Nothing leaves the PC that the config does not name.
        sql = (self.tmp / "site/graph.sql").read_text(encoding="utf-8")
        self.assertNotIn("SECRET", sql)

    def test_references_open_in_other_books(self):
        tables = {"passages": [("rom.001.002", "rom", 0, 1, 2)], "sources": [("t", 0, "john", "crossrefs"), ("i", 1, "john", "index")],
                  "apparatus": [("t", "john.001.001", 3, [["word", ["Rom 1:2-5", "Rom 9:9", "Gen 1:2"]]]), ("i", "john.001.001", 1, ["Light"])],
                  "note_refs": [("n", 0, "Rom 1:2", "Rom", None)]}
        site.open_here(tables, [{"id": "rom", "cited_as": "Rom"}, {"id": "john"}])
        self.assertEqual([json.loads(r[-1]) for r in tables["apparatus"]], [[["word", [["Rom 1:2-5", "rom.001.002"], ["Rom 9:9", None], ["Gen 1:2", None]]]], ["Light"]])
        self.assertEqual(tables["note_refs"][0][-1], "rom.001.002")

    def test_public_build_holds_only_what_is_published(self):
        with self.assertRaises(SystemExit):
            site.build(self.cfg, "2026-12-22", public=True)
        closed = {**self.cfg["books"][0], "id": "other", "title": "SECRET BOOK"}
        self.cfg["books"][0]["published"] = True
        self.cfg["books"].append(closed)
        past = pathlib.Path(self.cfg["out_dir"])
        past.mkdir(exist_ok=True)
        (past / "history.json").write_text(json.dumps([["2026-12-21", "other", 1, 1, 1]]), encoding="utf-8")
        site.build(self.cfg, "2026-12-22", public=True)
        sql = (past / "graph.sql").read_text(encoding="utf-8")
        self.assertNotIn("SECRET", sql)
        self.assertNotIn("'other'", sql)

    def test_only_published_commentary(self):
        t = {"sources": [("a", 0, 1), ("b", 0, 0)], "notes": [("a.1", "a"), ("b.1", "b")], "note_passages": [("a.1", "v"), ("b.1", "v")], "note_refs": [("b.1", 0)],
             "note_links": [("a.1", "b.1")], "apparatus": [("b", "v"), ("a", "v")]}
        site.only_published(t)
        self.assertNotIn("b", str(t.values()).replace("dict_values", ""))
        self.assertEqual((len(t["sources"]), len(t["notes"]), len(t["note_passages"]), len(t["apparatus"])), (1, 1, 1, 1))

    def test_english_by_chapter(self):
        f = self.tmp / "sentences.jsonl"
        f.write_text("".join(json.dumps({"book": b, "chapter": 1, "chapter_english": e}) + "\n" for b, e in (("john", "Whole"), ("john", "Whole"), ("x", "Other"))), encoding="utf-8")
        self.cfg["books"][0] |= {"unit": "passage", "translations": {"h": {"name": "H", "licence": "PD", "status": "published", "chapters": str(f)}}}
        site.build(self.cfg, "2026-12-22")
        db = sqlite3.connect(self.tmp / "site/graph.sqlite")
        self.assertEqual(db.execute("SELECT * FROM chapter_texts").fetchall(), [("john", 1, "john.h", "Whole")])
        self.assertEqual(db.execute("SELECT unit FROM books").fetchone()[0], "passage")
        db.close()

    def test_paragraphs_for_reading_through(self):
        tables = {"passages": [(f"{b}.{v}", b, v, 1, v) for b in ("john", "s") for v in (1, 2, 3)], "chapter_texts": [("s", 1, "s.t", "One two.  Three.\n\nFour.")],
                  "translations": [("s.1", "s.t", "One two."), ("s.2", "s.t", "Three."), ("s.3", "s.t", "Four.")]}
        self.assertEqual(site.paragraphs(tables), [("john.1", "prose"), ("s.1", "prose"), ("s.3", "prose")])

    def test_english_matched_to_passages(self):
        chapter = {1: "One two. Three four. Editor."}
        greek = {"a": (1, "α"), "b": (1, "β")}
        f = self.tmp / "matched.json"

        def read(a, b, **more):
            f.write_text(json.dumps({"passages": [{"id": "a", "ref": "1a", "original": "α", "text": a}, {"id": "b", "ref": "1b", "original": "β", "text": b, **more}],
                                     "unplaced": [{"chapter": 1, "text": "Editor.", "why": "x"}]}), encoding="utf-8")
            return site.matched(str(f), "t", greek, chapter)

        rows, notes = read("One two.", "Three four.")
        self.assertEqual((rows, notes), ([("a", "t", "One two.", ""), ("b", "t", "Three four.", "")], []))
        self.assertEqual(read("One two. Three four.", "Three four.", note="Shared")[1], [("b", "t", "Shared")])
        for bad in (("One two.", "Three."), ("One too.", "Three four."), ("One two. Three four.", "Three four.")):
            with self.assertRaises(SystemExit):
                read(*bad)
        with self.assertRaises(SystemExit):
            read("One two.", "Three four.", original="γ")

    def test_history_keeps_one_line_a_day(self):
        site.build(self.cfg, "2026-12-22")
        site.build(self.cfg, "2026-12-22")
        self.assertEqual(site.build(self.cfg, "2026-12-23")["history"], 2)

    def test_every_book_has_a_tab(self):
        self.cfg["books"][0]["shelf"] = "other"
        with self.assertRaises(SystemExit):
            site.build(self.cfg)

    def test_recording_for_each_chapter(self):
        def listed(*rows):
            f = self.tmp / "list.csv"
            f.write_text("book,chapter,key,file,seconds\n" + "".join(f"{b},{c},x,{b}/{c} One.mp3,60\n" for b, c in rows), encoding="utf-8")
            self.cfg["recordings"] = [{"list": str(f), "translation": "web", "reader": "R", "licence": "PD", "licence_url": "u", "page": "p", "folder": "https://x/"}]
        listed(("john", 1), ("genesis", 1))
        site.build(self.cfg, "2026-12-22")
        db = sqlite3.connect(self.tmp / "site/graph.sqlite")
        self.assertEqual(db.execute("SELECT * FROM recordings").fetchall(), [("john", 1, "john.web", "R", "PD", "u", "p", "https://x/john/1%20One.mp3", 60, 1, "")])
        db.close()
        listed(("john", 1), ("john", 2))
        with self.assertRaises(SystemExit):
            site.build(self.cfg)

    def test_checked_translation_needs_a_name(self):
        self.cfg["books"][0]["translations"]["web"]["status"] = "checked"
        with self.assertRaises(SystemExit):
            site.build(self.cfg)


if __name__ == "__main__":
    unittest.main()
