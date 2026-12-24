import pathlib
import sqlite3
import tempfile
import unittest

from pipeline import europe


class Europe(unittest.TestCase):
    def test_only_cleared_rows_are_written(self):
        with tempfile.TemporaryDirectory() as d:
            d = pathlib.Path(d)
            (d / "t.csv").write_text("text_id,europe,blocked_countries,reason\na/o'b,cleared,ES PT,x\nb,protected,,x\nc,unclear,,x\nd,,,x\n", encoding="utf-8")
            (d / "b.csv").write_text("kind,id,europe,blocked_countries,reason\nbook,john,cleared,,x\nrecording,https://example.com/r,cleared,,x\nsource,s,unclear,,x\n", encoding="utf-8")
            europe.main(d / "t.csv", d / "b.csv", d)
            db = sqlite3.connect(":memory:")
            db.execute("CREATE TABLE europe (kind TEXT, id TEXT, not_in TEXT)")
            db.executescript((d / "europe-texts.sql").read_text(encoding="utf-8"))
            self.assertEqual(db.execute("SELECT * FROM europe ORDER BY id").fetchall(), [("text", "a/o'b", "ES PT"), ("recording", "https://example.com/r", "")])
            db.executescript((d / "europe-graph.sql").read_text(encoding="utf-8"))
            self.assertEqual(db.execute("SELECT kind, id FROM europe ORDER BY id").fetchall(), [("recording", "https://example.com/r"), ("book", "john")])
            (d / "t.csv").write_text("text_id,europe,blocked_countries,reason\na,yes,,x\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                europe.rows(d / "t.csv", "text")
