"""What each passage still needs checking for. Run: python -m unittest tests.test_versions"""
import pathlib
import tempfile
import unittest

import yaml

from pipeline.versions import Versions


class VersionsTest(unittest.TestCase):
    def make(self, book, current="0.10.0"):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = pathlib.Path(tmp.name) / "codebook"
        d.mkdir()
        files = {"themes": {"version": current, "themes": [{"id": i, "label": i.lower()} for i in "ABCD"]},
                 "versions": {"versions": [{"version": "0.2.0", "date": "d", "note": ""}, {"version": "0.9.0", "date": "d", "note": "", "adds": ["A", "B"]},
                                           {"version": "0.10.0", "date": "d", "note": "", "changes": [{"id": "C", "how": "wider", "what": ""}, {"id": "D", "how": "narrower", "what": ""}]}]},
                 "labelled": {"methods": {"m": "M"}, "books": {"x": {"method": "m", "date": "d", **book}}}}
        for name, content in files.items():
            (d / f"{name}.yaml").write_text(yaml.safe_dump(content), encoding="utf-8")
        return Versions(d.parent)

    def labels(self, v, has=()):
        return [c["label"] for c in v.passage("x", set(has))]

    def test_only_what_came_later(self):
        self.assertEqual(self.labels(self.make({"themes": "0.10.0"})), [])
        self.assertEqual(self.labels(self.make({"themes": "0.9.0"})), ["C"])  # 0.10.0 is later than 0.9.0
        self.assertEqual(self.labels(self.make({"themes": "0.2.0"})), ["A", "B", "C"])

    def test_what_the_passage_carries_counts(self):
        v = self.make({"themes": "0.2.0"})
        self.assertEqual(self.labels(v, "AC"), ["B"])  # has the new theme, and the wider rule cannot take one away
        self.assertEqual(self.labels(v, "D"), ["A", "B", "C", "D"])  # a narrower rule can

    def test_partly_and_checked(self):
        v = self.make({"themes": "0.2.0", "partly": ["A"], "checked": ["B", "C"]})
        self.assertEqual((v.unread("x"), v.at_least("x"), self.labels(v)), ([], ["A"], ["A"]))

    def test_mistakes_are_refused(self):
        for book, current in (({"themes": "0.3.0"}, "0.10.0"), ({"themes": "0.9.0", "checked": ["A"]}, "0.10.0"), ({"themes": "0.9.0"}, "0.11.0")):
            with self.assertRaises(ValueError):
                self.make(book, current)
        with self.assertRaises(ValueError):
            self.make({"themes": "0.9.0"}).book("other")

    def test_the_real_files(self):
        Versions()


if __name__ == "__main__":
    unittest.main()
