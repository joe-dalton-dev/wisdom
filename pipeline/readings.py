"""Our own close translation: what it says, how it sits against the original, and the notes on doubtful wording.

A file is a list of verses: ref, status, label, greek_html, ours_html, <column>_html for the translation it is compared
with, words as [original, English] pairs (empty: the site shows a published word list) and notes as [title, text] pairs. <mark> shows where they part. The file is
checked against the text the site shows, so a translation of a different edition cannot slip in.
"""
from __future__ import annotations

import html
import json
import pathlib
import re

STATUS = ("agrees", "smoothed", "two meanings", "copies differ")
TABLES = ("readings", "reading_marks", "reading_words", "reading_notes")


def _u16(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


def plain(s: str) -> tuple[str, list[tuple[int, int]]]:
    """The text without <mark>, and the marked stretches in UTF-16 units. Any other tag is an error."""
    text, marks, start = "", [], None
    for part in re.split(r"(<[^>]*>)", s):
        if part == "<mark>" and start is None:
            start = _u16(text)
        elif part == "</mark>" and start is not None:
            marks.append((start, _u16(text) - start))
            start = None
        elif part.startswith("<"):
            raise ValueError(f"unexpected {part} in {s[:60]!r}")
        else:
            text += html.unescape(part)
    if start is not None:
        raise ValueError(f"<mark> is never closed in {s[:60]!r}")
    return text, marks


def _bare(s: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", "", s).split())


def read(path, tid: str, texts: dict[str, tuple[str, str]], compared: dict[str, dict[str, str]]) -> dict[str, list[tuple]]:
    """texts: ref -> (passage id, original). compared: translator id -> passage id -> text, for the translations beside ours."""
    out: dict[str, list[tuple]] = {t: [] for t in ("translations", *TABLES)}
    for v in json.loads(pathlib.Path(path).read_text(encoding="utf-8")):
        pid, original = texts[v["ref"]]
        if v["status"] not in STATUS:
            raise ValueError(f"{v['ref']}: unknown status {v['status']!r}")
        shown, marks = plain(v["greek_html"])
        if shown != original:
            raise ValueError(f"{v['ref']}: the translation was made from a different original")
        if v["words"] and _bare(" ".join(w for w, _ in v["words"])) != _bare(original):
            raise ValueError(f"{v['ref']}: the word-by-word line does not cover the verse")
        ours, own = plain(v["ours_html"])
        out["translations"].append((pid, tid, ours, ""))
        out["readings"].append((pid, v["status"], v["label"]))
        found = [("", *m) for m in marks] + [(tid, *m) for m in own]
        for other, theirs in compared.items():
            text, marks = plain(v.get(other.rpartition(".")[2] + "_html", ""))
            if text and not _bare(theirs[pid]).startswith(_bare(text)):
                raise ValueError(f"{v['ref']}: {other} has other words than the file")
            found += [(other, *m) for m in marks]
        out["reading_marks"] += [(pid, *m) for m in found]
        out["reading_words"] += [(pid, i, a, b) for i, (a, b) in enumerate(v["words"])]
        out["reading_notes"] += [(pid, i, a, plain(re.sub(r"</?(?:b|i)(?: lang=grc)?>", "", b))[0]) for i, (a, b) in enumerate(v["notes"])]
    return out
