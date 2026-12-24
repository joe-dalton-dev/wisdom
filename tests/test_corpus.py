"""The list of the whole collection: what counts, how long it is, and what is left out."""
import csv
import pathlib
import tempfile
import unittest

import yaml

from pipeline import corpus

FIELDS = ["id", "collection", "tradition", "title", "author_translator", "language", "kind", "original_language", "have_original", "state", "words", "source", "rights"]
OK, ORIGINAL = "No problem found", "Original language"


def text(id, title, language, words, kind=ORIGINAL, held="Yes, this file", state=OK, collection="greek", tradition="Greek and Roman"):
    return dict(zip(FIELDS, [id, collection, tradition, title, "", language, kind, language, held, state, words, "https://example.com", "PD"]))


class TestCorpus(unittest.TestCase):
    def read(self, rows, **more):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = pathlib.Path(tmp.name)
        with open(d / "index.csv", "w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, FIELDS)
            w.writeheader()
            w.writerows(rows)
        cfg = {"index": str(d / "index.csv"), "cents_per_1000_words": {"low": 1, "high": 2}, "cost_note": "", "lengths": {"Greek": 1.5}, "leave_out": {},
               "traditions": [{"id": "greek", "name": "Greek", "shelf": "philosophical", "labels": ["Greek and Roman"]}],
               "core": [{"name": "Plato", "shelf": "philosophical", "texts": ["greek/Plato/Apology"]}], **more}
        (d / "corpus.yaml").write_text(yaml.safe_dump(cfg), encoding="utf-8")
        tables, meta = corpus.read(d / "corpus.yaml")
        return {r[1]: r for r in tables["corpus"]}, meta

    def test_what_counts(self):
        rows, meta = self.read([
            text("greek/Plato/Apology", "Apology", "Greek", 1000),
            text("other/Plato/Apology", "The Apology", "Greek", 900, collection="other"),       # a second copy
            text("greek/Xenophon/Apology", "Apology", "Greek", 950),                             # another author's text of that name
            text("en/apology", "Apology of Plato", "English", 1500, "Translation", "Yes, separate file"),
            text("en/lost", "Lost Work", "English", 800, "Translation", "No"),
            text("en/half", "Half Held", "English", 800, "Translation", "Partly, separate file"),
            text("en/bad", "Bad", "English", 800, state="Wrong book"),
            text("en/none", "Page", "English", 1, "Not a text")],
            holdings=[{"name": "A", "url": "", "match": ["greek|"], "terms": ""}],
            books={"greek/Plato/Apology": {"status": "done", "cents": 5}})
        self.assertEqual({k: r[6] for k, r in rows.items()}, {"apology": 1500, "apology-2": 1425, "lost-work": 800, "half-held": 400})
        self.assertEqual(rows["apology"][7:10], (1, "done", 5))
        self.assertEqual(rows["lost-work"][5], "English translation")
        self.assertEqual((meta["left_out:copy"], meta["left_out:translation"], meta["left_out:broken"]), (1, 1, 1))

    def test_a_decision_that_fits_nothing_is_refused(self):
        rows = [text("greek/Plato/Apology", "Apology", "Greek", 1000)]
        for more in ({"titles": {"greek/x": "X"}}, {"leave_out": {"copy": ["y/*"]}}, {"books": {"greek/Plato/Apology": {"status": "finished"}}}):
            with self.assertRaises(ValueError):
                self.read(rows, **more)

    def test_every_text_gets_the_first_subgenre_that_fits(self):
        rows = [text("greek/Plato/Apology", "Apology", "Greek", 1000), text("greek/Homer/Iliad", "Iliad", "Greek", 1000)]
        self.assertEqual({k: r[15] for k, r in self.read(rows)[0].items()}, {"apology": "plato", "iliad": "homer"})  # without a list: the collection
        got, _ = self.read(rows, subgenres={"greek": {"Early poets": ["Homer"], "Everyone else": ["*"]}})
        self.assertEqual({k: r[15] for k, r in got.items()}, {"apology": "everyone-else", "iliad": "early-poets"})
        for wrong in ({"greek": {"Poets": ["Homer"]}}, {"greek": {"All": ["*"], "Never": ["Plato"]}}, {"latin": {"All": ["*"]}}):
            with self.assertRaises(ValueError):
                self.read(rows, subgenres=wrong)


if __name__ == "__main__":
    unittest.main()
