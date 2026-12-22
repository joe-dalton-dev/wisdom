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

    def test_new_tables_need_a_full_load(self):
        live = self.make("live", "")
        new = self.make("new", "", SCHEMA + "CREATE TABLE more (id TEXT PRIMARY KEY);")
        with self.assertRaises(SystemExit):
            changes.changes(live, new)


if __name__ == "__main__":
    unittest.main()
