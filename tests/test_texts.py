import collections
import pathlib
import sqlite3
import tempfile
import unittest

from pipeline import texts
from pipeline.texts import Unit


def cut(got, force=None):
    units, titles, left = got
    chapters, rows, _ = texts.assemble(units, titles, force)
    return chapters, rows, left


class Texts(unittest.TestCase):
    def tei(self, body):
        with tempfile.TemporaryDirectory() as t:
            p = pathlib.Path(t) / "x.xml"
            p.write_text(f'<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><title>Head</title></teiHeader><text><body>{body}</body></text></TEI>', encoding="utf-8")
            return texts.tei(p)

    def test_verse_keeps_its_line_numbers_and_loses_editors_notes(self):
        lines = "".join(f'<l n="{i}">line {i}<note>NOTE here</note></l>' for i in range(1, 6))
        chapters, rows, left = cut(self.tei("".join(f'<div type="textpart" subtype="book" n="{b}"><head>Book {b}</head>{lines}</div>' for b in (1, 2))), force=1)
        self.assertEqual([(c[1], c[2], c[3]) for c in chapters], [("1", "Book 1", 5), ("2", "Book 2", 5)])
        self.assertEqual([r[3] for r in rows if r[0] == 2 and not r[2]], list("12345"))
        self.assertNotIn("NOTE", str(rows))
        self.assertEqual(left["notes"], 20)

    def test_sections_are_passages_and_short_chapters_join_the_book(self):
        div = lambda kind, n, x: f'<div type="textpart" subtype="{kind}" n="{n}">{x}</div>'  # noqa: E731
        book = lambda b: div("book", b, "".join(div("chapter", c, "".join(div("section", s, "<p>ἓν δύο</p>") for s in (1, 2))) for c in (1, 2)))  # noqa: E731
        chapters, rows, _ = cut(self.tei(book(1) + book(2)))
        self.assertEqual([c[1] for c in chapters], ["1", "2"])
        self.assertEqual([r[3] for r in rows if r[0] == 1], ["1.1", "1.2", "2.1", "2.2"])

    def test_bracketed_numbers_become_references(self):
        units = texts.bracketed(["[Genesis.1.1] one", "still one", "[Genesis.1.2] two […] end", "[Genesis.2.1] three"])
        self.assertEqual([(u.path, u.text) for u in units], [(("Genesis", "1", "1"), "one still one"), (("Genesis", "1", "2"), "two […] end"), (("Genesis", "2", "1"), "three")])

    def test_pages_drop_contents_and_page_numbers_and_count_them(self):
        text = ("# Book\n====================\n\n@@@ PAGE a0 | Book: Contents | http://x | frontmatter\n\none two three\n\n@@@ PAGE a1 | Book: First | http://x | text\n\n## FIRST\n\n{p. 1}\n\n"
                "1 In the beginning\n\n2 And then\nmore\n\n3 The end of 1914 {p. 2} came\n")
        units, titles, left = texts.paged(text)
        self.assertEqual([(u.kind, u.path[1:], u.text) for u in units], [("h", (), "FIRST"), ("", ("1",), "In the beginning"), ("", ("2",), "And then more"), ("", ("3",), "The end of 1914 came")])
        self.assertEqual(titles[("a1",)], "First")
        self.assertEqual(left["contents, indexes and title pages"], 3)

    def test_a_bible_book_on_one_page_is_cut_into_its_chapters(self):
        body = "\n\n".join(f"{c}:{v} word {c} {v}" for c in (1, 2, 3) for v in (1, 2, 3))
        units = texts.prose(body.split("\n"), ("gen",))
        self.assertEqual(units[4].path, ("gen", "2", "2"))
        self.assertEqual(units[4].text, "word 2 2")

    def test_bibles_name_their_chapters_alike(self):
        units = [Unit(("oba", f"1.{v}"), "word") for v in (1, 2)] + [Unit(("psa", "23", "1"), "word"), Unit(("gen001", "1"), "word")]
        titles = {("oba",): "Obadiah"}
        texts.bible(units, titles)
        chapters, rows, _ = texts.assemble(units, titles)
        self.assertEqual([(c[1], c[2], c[3]) for c in chapters], [("oba001", "Obadiah 1", 2), ("psa023", "", 1), ("gen001", "", 1)])
        self.assertEqual([r[3] for r in rows], ["1", "2", "1", "1"])

    def test_addresses_stay_the_same_and_chapters_in_files_of_their_own_say_which(self):
        row = lambda i, title: {"id": i, "title": title, "author_translator": "A", "language": "Greek"}  # noqa: E731
        long = "c/" + "word " * 20
        rows = [row("c/On John/Chapter 1", "On John"), row("c/On John/Chapter 2", "On John"), row("c/é b", "X"), row("c/e-b", "Y"), row(long + "one", "Z"), row(long + "two", "W")]
        ids = {r["id"]: n for n, r in enumerate(rows, 1)}
        names = texts.name_all(rows, ids)
        self.assertEqual(names, texts.name_all(rows[::-1], ids))
        self.assertEqual([n[2] for n in names.values()], ["On John, Chapter 1", "On John, Chapter 2", "X", "Y", "Z", "W"])
        self.assertEqual([n[0] for n in names.values()][:4], ["c-on-john-chapter-1", "c-on-john-chapter-2", "c-e-b-3", "c-e-b-4"])
        self.assertEqual(len({n[0] for n in names.values()}), 6)

    def test_numbers_in_prose_are_not_verses(self):
        self.assertEqual(texts.numbered(["12 men went", "", "1914 was a year", "3 more"]), {})

    def test_cutting_a_long_passage_loses_nothing(self):
        for text in ("One sentence here. " * 300, "word " * 2000, "無空格的句子。" * 700):
            parts = texts.pieces(texts.squeeze(text))
            self.assertGreater(len(parts), 1)
            self.assertTrue(all(len(p) <= 2 * texts.LONG for p in parts))
            self.assertEqual("".join("".join(parts).split()), "".join(text.split()))

    def test_an_egyptian_text_keeps_its_first_words_in_the_first_column_and_restored_words_in_the_text(self):
        units = texts.bracketed(["[...] opening", "[8,8] one", "[ꜥḥꜥ.n] two", "[9,1] three"], restored=True)
        chapters, rows, _ = cut(texts.papyrus(units, True))
        self.assertEqual([c[1:3] for c in chapters], [("8", "Column 8"), ("9", "Column 9")])
        self.assertEqual([r[4] for r in rows], ["[...] opening", "one [ꜥḥꜥ.n] two", "three"])
        self.assertEqual(cut(texts.papyrus(texts.bracketed(["first spell", "[2,1] second"], restored=True), False))[0][0][1], "")

    def test_every_word_ends_up_in_a_chapter_even_after_a_heading_alone(self):
        units = [Unit(("1",), "PART ONE", "h"), Unit(("2",), "Chapter", "h"), Unit(("2",), "words"), Unit(("3",), "Last", "h")]
        chapters, rows, _ = texts.assemble(units, {}, 1)
        self.assertEqual(len(chapters), 1)
        self.assertEqual([r[4] for r in rows], ["PART ONE", "Chapter", "words", "Last"])

    def test_a_list_of_recordings_can_name_its_texts_and_give_a_chapter_several_files(self):
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d) / "list.csv"
            f.write_text("text,key,place,covers,reader,page,file,seconds\na,1,1,Lines 1 to 9,R,p,x/1.mp3,60\na,1,2,Lines 10 to 20,S,q,x/2.mp3,60\nb,1,1,,R,p,x/3.mp3,60\n", encoding="utf-8")
            db = sqlite3.connect(":memory:")
            db.executescript(texts.SCHEMA.read_text(encoding="utf-8"))
            db.execute("INSERT INTO chapters VALUES (5, 1, '1', '', 1)")
            cfg = {"list": {"list": str(f), "licence": "PD", "licence_url": "u", "folder": "https://x/"}}
            texts.read_aloud(db, cfg, {"a": 5, "b": 6})
            self.assertEqual(db.execute("SELECT text, n, reader, page, url, place, covers FROM recordings").fetchall(),
                             [(5, 1, "R", "p", "https://x/x/1.mp3", 1, "Lines 1 to 9"), (5, 1, "S", "q", "https://x/x/2.mp3", 2, "Lines 10 to 20")])
            db.execute("UPDATE chapters SET key = '2'")
            with self.assertRaises(ValueError):
                texts.read_aloud(db, cfg, {"a": 5})
            db.close()

    def test_a_load_file_rebuilds_the_database_and_can_replace_one_text(self):
        with tempfile.TemporaryDirectory() as t:
            out = pathlib.Path(t)
            db = sqlite3.connect(out / "a.sqlite")
            db.executescript(texts.SCHEMA.read_text(encoding="utf-8"))
            for i in (1, 2):
                db.execute("INSERT INTO texts VALUES (?,?,'x','It''s','','Greek','grc','ltr',0,1,1,1,'','','','','free')", (i, f"s{i}"))
                db.execute("INSERT INTO chapters VALUES (?,1,'1','',1)", (i,))
                db.execute("INSERT INTO passages VALUES (?,'','1','it''s\nλόγος')", (i * texts.TEXT + texts.CHAPTER + 1,))
            db.execute("INSERT INTO links VALUES (1,2,0)")
            db.execute("INSERT INTO within VALUES (1,2,1)")
            new = sqlite3.connect(":memory:")
            read = lambda d: {t: collections.Counter(d.execute(f"SELECT * FROM {t}")) for t in ("texts", "chapters", "passages", "links", "within", "places")}  # noqa: E731
            for only in (None, {2}):
                for f in texts.dump(db, out, 10_000, only):
                    new.executescript(f.read_text(encoding="utf-8"))
                self.assertEqual(read(new), read(db))
            db.close()


if __name__ == "__main__":
    unittest.main()
