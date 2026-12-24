"""Write what visitors in Europe may read, from the rights check: python -m pipeline.europe TEXTS.csv BOOKS.csv

TEXTS.csv has text_id, europe, blocked_countries, reason. BOOKS.csv has kind and id in place of text_id: book, translation, source or
recording. Only rows marked "cleared" are written; everything else stays blocked, as is anything the files leave out. The result replaces
the table `europe` of each database: data/site/europe-graph.sql and data/site/europe-texts.sql.
"""
from __future__ import annotations

import csv
import pathlib
import re
import sys

VERDICTS = {"cleared", "protected", "unclear"}
KINDS = {"book", "translation", "source", "recording"}


def rows(path, kind: str | None = None) -> list[tuple[str, str, str]]:
    """(kind, id, countries where it is still blocked) for everything that is cleared."""
    out, seen = [], set()
    with open(path, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            k, i, verdict = kind or r["kind"], r["text_id"] if kind else r["id"], r["europe"].strip().lower()
            countries = re.split(r"[\s,;]+", (r["blocked_countries"] or "").strip()) if (r["blocked_countries"] or "").strip() else []
            if (not kind and k not in KINDS) or not i or (verdict and verdict not in VERDICTS) or (k, i) in seen or any(not re.fullmatch("[A-Z]{2}", c) for c in countries):
                raise ValueError(f"{path}: cannot use the row {k!r}, {i!r}, {verdict!r}, {countries}")
            seen.add((k, i))
            if verdict == "cleared":
                out.append((k, i, " ".join(sorted(countries))))
    return out


def sql(cleared: list[tuple[str, str, str]]) -> str:
    quote = lambda s: "'" + s.replace("'", "''") + "'"  # noqa: E731
    lines = [f"({', '.join(map(quote, r))})" for r in cleared]
    return "DELETE FROM europe;\n" + "".join("INSERT INTO europe VALUES\n" + ",\n".join(lines[k:k + 200]) + ";\n" for k in range(0, len(lines), 200))


def main(texts, books, out="data/site") -> None:
    parts, out = rows(books), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    recordings = [r for r in parts if r[0] == "recording"]
    for name, found in (("graph", parts), ("texts", rows(texts, "text") + recordings)):
        (out / f"europe-{name}.sql").write_text(sql(found), encoding="utf-8")
        print(f"{name}: {len(found)} cleared")


if __name__ == "__main__":
    main(*sys.argv[1:3])
