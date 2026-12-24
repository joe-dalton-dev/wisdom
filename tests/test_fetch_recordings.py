import hashlib
import io
import pathlib
import tempfile
import unittest
from unittest import mock

from pipeline import fetch_recordings as fr


class Fetch(unittest.TestCase):
    def test_only_a_right_file_is_kept(self):
        row = {"file": "item/a.mp3", "bytes": "3", "md5": hashlib.md5(b"abc").hexdigest()}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(fr.time, "sleep"):
            d = pathlib.Path(d)
            with mock.patch.object(fr.urllib.request, "urlopen", side_effect=lambda *a, **k: io.BytesIO(b"bad")):
                self.assertIn("checksum", fr.fetch(d, row))
            self.assertEqual(list((d / "item").iterdir()), [])
            with mock.patch.object(fr.urllib.request, "urlopen", side_effect=lambda *a, **k: io.BytesIO(b"abc")) as got:
                self.assertEqual([fr.fetch(d, row), fr.fetch(d, row)], ["", ""])
                self.assertEqual(got.call_count, 1)
            self.assertIn("leaves", fr.fetch(d, {**row, "file": "../x.mp3"}))


if __name__ == "__main__":
    unittest.main()
