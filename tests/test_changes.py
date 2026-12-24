"""Only what changed is written, and the result is the same as a full load."""
import pathlib
import sqlite3
import tempfile
import unittest

from pipeline import changes

SCHEMA = """CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL);
CREATE TABLE findings (id INTEGER PRIMARY KEY, book TEXT NOT NULL REFERENCES books(id), name TEXT NOT NULL);
CREATE INDEX ix ON findings(book);
"""


class TestChanges(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = pathlib.Path(tmp.name)

    def make(self, name, rows, schema=SCHEMA):
        db = sqlite3.connect(self.dir / name)
        db.executescript(schema + rows)
        db.close()
        return self.dir / name

    def test_only_what_changed(self):
        live = self.make("live", "INSERT INTO books VALUES ('a','A'),('old','Old');INSERT INTO findings VALUES (1,'a','x'),(2,'a','x'),(3,'a','y'),(4,'old','z');")
        # The counter has moved on, one of two equal findings is gone, a book went and another came.
        new = self.make("new", "INSERT INTO books VALUES ('a','It''s A'),('b','B');INSERT INTO findings VALUES (1,'b','n'),(2,'a','y'),(3,'a','x');")
        sql, summary = changes.changes(live, new)
        self.assertEqual(summary["findings"], {"deleted": 2, "changed": 0, "added": 1})
        self.assertEqual(summary["books"], {"deleted": 1, "changed": 1, "added": 1})
        self.assertNotIn("'y'", sql)
        after = changes.same(live, sql, new)
        self.assertEqual(changes.changes(after, new), ("", {"row_writes_at_most": 0}))

    def test_new_and_dropped_tables(self):
        live = self.make("live", "INSERT INTO books VALUES ('a','A');", SCHEMA + "CREATE TABLE gone (id TEXT PRIMARY KEY);INSERT INTO gone VALUES ('x');")
        new = self.make("new", "INSERT INTO books VALUES ('a','A');INSERT INTO more VALUES ('y',2);", SCHEMA + "CREATE TABLE more (id TEXT PRIMARY KEY, n INTEGER NOT NULL);CREATE INDEX ix_more ON more(n) WHERE n > 0;CREATE VIEW both AS SELECT * FROM more JOIN books;")
        sql, summary = changes.changes(live, new)
        self.assertEqual(summary["more"]["added"], 1)
        self.assertIn("CREATE VIEW", sql)
        self.assertNotIn("books", summary)
        self.assertEqual(changes.changes(changes.same(live, sql, new), new)[0], "")

    def test_changed_tables_need_a_full_load(self):
        live = self.make("live", "")
        new = self.make("new", "", SCHEMA.replace("title TEXT NOT NULL", "title TEXT"))
        with self.assertRaises(SystemExit):
            changes.changes(live, new)

    def test_a_changed_table_nothing_refers_to_is_written_afresh(self):
        live = self.make("live", "INSERT INTO books VALUES ('a','A');INSERT INTO findings VALUES (1,'a','x');CREATE TABLE size (id TEXT PRIMARY KEY, n INTEGER);CREATE INDEX ix_n ON size(n);INSERT INTO size VALUES ('p',1);")
        new = self.make("new", "INSERT INTO books VALUES ('a','A');INSERT INTO findings VALUES (1,'a','x');CREATE TABLE size (id TEXT PRIMARY KEY, n INTEGER, kind TEXT);CREATE INDEX ix_n ON size(n);INSERT INTO size VALUES ('p',1,'k'),('q',2,'k');")
        sql, summary = changes.changes(live, new)
        self.assertEqual({k: v for k, v in summary.items() if k != "row_writes_at_most"}, {"size": {"deleted": 0, "changed": 0, "added": 2}})
        self.assertEqual(changes.changes(changes.same(live, sql, new), new)[0], "")


if __name__ == "__main__":
    unittest.main()
