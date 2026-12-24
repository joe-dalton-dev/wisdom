"""Chapters read aloud. A list such as config/recordings/henson-web.csv names the sound files for each chapter of each book.

`recordings:` in config/site.yaml and config/texts.yaml says which list goes with which translation or text, who reads,
under what licence, and where the files are played from. A row can name its own `text`, `reader` and `page`. A chapter with
several files has a row for each, numbered in `place`, and `covers` says what a file holds if that is not exactly the chapter.
"""
from __future__ import annotations

import csv
import pathlib
import urllib.parse

from .assemble import ROOT


def read(r: dict) -> list[dict]:
    """The rows of one list: book, chapter, key, seconds, url, place and covers."""
    with open(ROOT / r["list"], encoding="utf-8", newline="") as f:
        return [{**x, "chapter": int(x.get("chapter") or 0), "seconds": int(x["seconds"]), "url": r["folder"] + urllib.parse.quote(x["file"]),
                 "place": int(x.get("place") or 1), "covers": x.get("covers") or ""} for x in csv.DictReader(f)]


def sound(r: dict, x: dict) -> tuple:
    """The columns of `recordings` after the chapter: who reads, the terms, where it comes from, and the file."""
    return x.get("reader") or r["reader"], r["licence"], r["licence_url"], x.get("page") or r["page"], x["url"], x["seconds"], x["place"], x["covers"]
