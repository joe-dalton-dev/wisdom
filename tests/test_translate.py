import types
import unittest
from unittest import mock

from pipeline import readings, translate as t

GREEK = "Ἰησοῦς εἶπεν αὐτῷ· Ὕπαγε, ὁ υἱός σου ζῇ."


def reply(**change):
    v = {"ref": "4:50", "ours": 'Jesus said to him, "Go, your son lives."', "status": "smoothed", "label": "A tense",
         "words": [{"greek": a, "english": b} for a, b in (("Ἰησοῦς", "Jesus"), ("εἶπεν", "said"), ("αὐτῷ·", "to him"), ("Ὕπαγε", "go"),
                                                           ("ὁ υἱός", "the son"), ("σου", "your"), ("ζῇ", "lives"))],
         "greek_marks": ["ζῇ"], "ours_marks": ["lives"], "common_marks": [], "notes": [{"title": "What gets lost", "text": "It's a present."}]}
    return v | change


class Translate(unittest.TestCase):
    def test_finished_record_is_what_the_site_reads(self):
        v = t.finish(reply(), GREEK, "Jesus said to him, \"Go your way.\"")
        self.assertEqual(v["ours_html"], "Jesus said to him, “Go, your son <mark>lives</mark>.”")
        self.assertEqual(readings.plain(v["greek_html"])[0], GREEK)
        self.assertEqual(v["notes"], [["What gets lost", "It’s a present."]])

    def test_agrees_carries_no_marks_or_notes(self):
        v = t.finish(reply(status="agrees"), GREEK, "x")
        self.assertEqual((v["label"], v["notes"], "<mark>" in v["ours_html"]), (t.AGREES, [], False))

    def test_refuses(self):
        for change in ({"words": reply()["words"][:-1]}, {"ours_marks": ["is alive"]}, {"notes": []}, {"notes": [{"title": "A", "text": "one — two"}]}):
            with self.assertRaises(ValueError):
                t.finish(reply(**change), GREEK, "x")

    def test_quotes(self):
        self.assertEqual(t.curly("he said, \"I said, 'Go,' to John's son.\""), "he said, “I said, ‘Go,’ to John’s son.”")

    def test_limit_stops_before_anything_is_sent(self):
        b = object.__new__(t.Book)
        client = mock.Mock()
        with mock.patch.dict("sys.modules", anthropic=types.SimpleNamespace(Anthropic=lambda **k: client)), \
                mock.patch.multiple(b.__class__, collect=lambda *a: None, todo=lambda *a: [["2:1"]], estimate=lambda *a: 5.0, spent=lambda s: 11.0):
            with self.assertRaises(SystemExit):
                b.run("draft", types.SimpleNamespace(chapters={2}, model="m", effort="low", max_usd=15.0))
        client.messages.batches.create.assert_not_called()


if __name__ == "__main__":
    unittest.main()
