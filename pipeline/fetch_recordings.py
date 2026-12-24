"""Copy the sound files of recording lists to a folder, and check each one: python -m pipeline.fetch_recordings FOLDER LIST [LIST ...]

For lists whose `file` is a path under https://archive.org/download/ and whose rows have `bytes` and `md5`. A file that is
already there and right is left alone, so a run that stopped can be started again. RECORDINGS.csv in the folder says where each
file came from and who reads.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import csv
import hashlib
import pathlib
import sys
import time
import urllib.parse
import urllib.request

FROM = "https://archive.org/download/"


def right(path: pathlib.Path, row: dict) -> bool:
    return path.is_file() and path.stat().st_size == int(row["bytes"]) and hashlib.md5(path.read_bytes()).hexdigest() == row["md5"]


def fetch(folder: pathlib.Path, row: dict) -> str:
    """'' if the file is there and right, else what went wrong."""
    path, error = folder / row["file"], ""
    if not path.resolve().is_relative_to(folder.resolve()):
        return "its path leaves the folder"
    for wait in (0, 5, 30):
        time.sleep(wait)
        try:
            if right(path, row):
                return ""
            path.parent.mkdir(parents=True, exist_ok=True)
            part = path.with_name(path.name + ".part")
            with urllib.request.urlopen(FROM + urllib.parse.quote(row["file"]), timeout=60) as r, part.open("wb") as f:
                while block := r.read(1 << 20):
                    f.write(block)
            if right(part, row):
                part.replace(path)
                return ""
            part.unlink()
            error = "size or checksum differs"
        except OSError as e:
            error = str(e)
    return error


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.fetch_recordings", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", type=pathlib.Path)
    ap.add_argument("lists", nargs="+", type=pathlib.Path)
    ap.add_argument("--reader", default="", help="for rows that name no reader")
    a = ap.parse_args(argv)
    rows = {}
    for path in a.lists:
        with path.open(encoding="utf-8", newline="") as f:
            for x in csv.DictReader(f):
                rows.setdefault(x["file"], x)
    a.folder.mkdir(parents=True, exist_ok=True)
    with (a.folder / "RECORDINGS.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["file", "reader", "page", "licence", "bytes", "md5"])
        w.writerows([x["file"], x.get("reader") or a.reader, x["page"], "Public domain (LibriVox)", x["bytes"], x["md5"]] for x in rows.values())
    failed = 0
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for n, (name, error) in enumerate(zip(rows, pool.map(lambda x: fetch(a.folder, x), rows.values())), 1):
            if error:
                failed += 1
                print(f"FAILED {name}: {error}", flush=True)
            if n % 25 == 0 or n == len(rows):
                print(f"{n} of {len(rows)} done, {failed} failed", flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
