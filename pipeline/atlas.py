"""The map of ideas on the first page: which tradition each text belongs to, and how far the words of each theme stand out in it.

    python -m pipeline.atlas TEXTS.json COUNTS.json GRAPH.sqlite CORPUS.yaml INDEX.csv OUT.json

TEXTS.json and COUNTS.json come from the live databases (mcp/README.md, "The map of ideas"). A text is compared with the average
text in its own language: how many of its passages hold a related word, against how many its length would lead us to expect.
"""
from __future__ import annotations

import collections
import csv
import json
import sqlite3
import sys

import yaml

from . import corpus

LANGUAGES = ("en", "grc", "la")  # those with a list of related words for every theme
STEPS = (0.75, 1.4, 2.2, 4)  # from "fewer than average" to "among the richest"; none at all is 0
STEADY = 1.5  # added to both sides, so that one word in a short text doesn't look like a great deal
OURS = "First Scrolls (AI-made"


def level(n: int, expected: float) -> int:
    """0 for none of the words, then 1 to 5."""
    return 0 if n == 0 else 1 + sum((n + STEADY) / (expected + STEADY) >= s for s in STEPS)


def place(texts: list[dict], links: list[dict], cfg: dict, index: dict) -> dict[int, tuple[str, str]]:
    """The tradition and subgenre of each text. Our own translations go where their originals are."""
    home = {label: t["id"] for t in cfg["traditions"] for label in t["labels"]}
    main = {t["id"]: t["labels"][0] for t in cfg["traditions"]}
    at = {}
    for t in texts:
        r = index.get(t["source_id"])
        if r and r["tradition"] in home:
            tradition = home[r["tradition"]]
            collection = corpus._collection(r, cfg.get("collections") or {}, main[tradition])
            patterns = (cfg.get("subgenres") or {}).get(tradition)
            at[t["id"]] = (tradition, corpus._genre(patterns, collection, corpus._title(r), r["tradition"], r["id"]) or corpus.OTHER if patterns else collection)
    for link in links:
        if link["t"] not in at and link["o"] in at:
            at[link["t"]] = at[link["o"]]
    for t in texts:
        if t["id"] not in at and "egyptian" in t["source_id"]:
            at[t["id"]] = ("ancient-east", "Egypt")
    return at


def build(texts: list[dict], links: list[dict], counts: list, at: dict, themes: list[dict], traditions: list[dict]) -> dict:
    lost = [t["title"] for t in texts if t["id"] not in at]
    if lost:
        raise ValueError(f"No tradition for {len(lost)} texts: {', '.join(lost[:5])}")
    n, where, languages = len(themes), {t["id"]: i for i, t in enumerate(themes)}, {t["id"]: t["lang"] for t in texts}
    found = {t["id"]: [0] * n for t in texts}
    for theme, lang, row in counts:
        for pair in row.split() if lang in LANGUAGES else ():
            text, hits = map(int, pair.split(":"))
            if languages.get(text) == lang:
                found[text][where[theme]] = hits
    words, total = collections.Counter(), {k: [0] * n for k in LANGUAGES}
    readable = [t for t in texts if t["lang"] in LANGUAGES]
    for t in readable:
        words[t["lang"]] += t["words"]
        total[t["lang"]] = [a + b for a, b in zip(total[t["lang"]], found[t["id"]])]
    expected = {t["id"]: [t["words"] * x / words[t["lang"]] for x in total[t["lang"]]] for t in readable}

    seen, due = collections.defaultdict(lambda: [0] * n), collections.defaultdict(lambda: [0.0] * n)
    size, length, rows = collections.Counter(), collections.Counter(), []
    number = {t["id"]: i for i, t in enumerate(traditions)}
    for t in texts:
        tradition, genre = at[t["id"]]
        size[tradition] += 1
        length[tradition] += t["words"]
        if t["id"] in expected:
            seen[tradition] = [a + b for a, b in zip(seen[tradition], found[t["id"]])]
            due[tradition] = [a + b for a, b in zip(due[tradition], expected[t["id"]])]
        rows.append({"title": t["title"], "by": "First Scrolls, AI-made translation" if t["author"].startswith(OURS) else t["author"], "genre": genre, "tradition": number[tradition], "words": t["words"],
                     "language": t["language"], "slug": t["slug"], "levels": "".join(str(level(a, b)) for a, b in zip(found[t["id"]], expected.get(t["id"], ())))})

    def richest(i: int) -> list:
        """The eight texts in which a theme stands out most, one for each work. Short ones and those we may not show are left out."""
        ranked = sorted((((found[t["id"]][i] + STEADY) / (expected[t["id"]][i] + STEADY), j) for j, t in enumerate(texts) if t["id"] in expected and found[t["id"]][i] >= 8 and t["words"] >= 3000 and not t["hidden"]), reverse=True)
        best = {}
        for ratio, j in ranked:
            best.setdefault(texts[j]["title"].lower()[:18], [j, round(ratio, 1)])
        return list(best.values())[:8]

    return {"themes": themes, "traditions": [{**t, "texts": size[t["id"]], "words": length[t["id"]]} for t in traditions], "texts": rows,
            "grid": [[round(seen[t["id"]][i] / due[t["id"]][i], 2) if due[t["id"]][i] > 3 else None for i in range(n)] for t in traditions],
            "richest": [richest(i) for i in range(n)], "found": [sum(found[t["id"]][i] > 0 for t in readable) for i in range(n)], "read": len(readable)}


def main(texts, counts, graph, cfg, index, out) -> None:
    held = json.load(open(texts, encoding="utf-8"))
    cfg = yaml.safe_load(open(cfg, encoding="utf-8"))
    with open(index, encoding="utf-8-sig", newline="") as f:
        rows = {r["id"]: r for r in csv.DictReader(f)}
    db = sqlite3.connect(graph)
    themes = [dict(zip(("id", "name", "family", "about"), r)) for r in db.execute("SELECT id, name, grouping, definition FROM labels WHERE kind = 'theme' ORDER BY id")]
    traditions = [dict(zip(("id", "name", "shelf"), r)) for r in db.execute("SELECT id, name, shelf FROM traditions ORDER BY position")]
    result = build(held["texts"], held["links"], json.load(open(counts, encoding="utf-8")), place(held["texts"], held["links"], cfg, rows), themes, traditions)
    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False)


if __name__ == "__main__":
    main(*sys.argv[1:])
