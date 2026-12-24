"""Chapters read aloud. A list such as config/recordings/henson-web.csv names one sound file for each chapter of each book.

`recordings:` in config/site.yaml and config/texts.yaml says which list goes with which translation or text, who reads,
under what licence, and where the files are played from.
"""
from __future__ import annotations

import csv
import pathlib
import urllib.parse

from .assemble import ROOT


def read(r: dict) -> list[dict]:
    """The rows of one list: book, chapter, key, seconds and url."""
    with open(ROOT / r["list"], encoding="utf-8", newline="") as f:
        return [{**x, "chapter": int(x["chapter"]), "seconds": int(x["seconds"]), "url": r["folder"] + urllib.parse.quote(x["file"])} for x in csv.DictReader(f)]


def credit(r: dict) -> tuple[str, str, str, str]:
    return r["reader"], r["licence"], r["licence_url"], r["page"]
