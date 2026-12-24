"""The whole collection, one row a text, with its size, status and cost, for the funding pages of the site.

Reads the index of the collection (a CSV) and a file of our own decisions: what not to count, how long a text is in
English, which texts belong to the core list, and what finished ones cost. Neither file is in this repository.
Sizes are in words of English length, because a word of Chinese and a word of Greek are not the same amount of reading.
"""
from __future__ import annotations

import collections
import csv
import fnmatch
import pathlib
import re
import unicodedata

import yaml

ORIGINAL, BESIDE = "Original language", "Original beside translation"
TRANSLATED = {"Translation", "Collection of translations"}
USABLE = {"No problem found", "Partial", "Uncorrected scan, has errors"}
STATUS = {"", "done", "running", "next"}
COPY_SIZE = 0.6  # two texts with one name are copies only if the shorter has at least this share of the longer
OTHER = "Other works"
SMALL_WORDS = {"the", "of", "a", "and", "in", "on", "to", "de", "book", "works"}


def _plain(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", _plain(s)).strip("-")[:80].strip("-")


def _name(row: dict) -> str:
    return " ".join(w for w in re.findall(r"\w+", _plain(re.sub(r"^.* - ", "", row["title"]))) if w not in SMALL_WORDS)


def _maker(row: dict) -> str:
    """The author's folder, where the collection is filed by author."""
    parts = row["id"].split("/")
    if parts[0] in {"unpacked", "eastasia", "india"}:  # filed by subject
        return ""
    parts = parts[1:] if parts[0] == "scholarship" else parts  # scholarship/<source>/<author>/<work>
    return parts[1] if len(parts) > 2 else ""


def size(row: dict, lengths: dict) -> int:
    """How many words the text has in English, roughly."""
    n = int(float(row["words"] or 0))
    if row["kind"] == ORIGINAL:
        return round(n * lengths.get(row["language"], 1))
    if row["kind"] == BESIDE:  # count the original's half only
        f = lengths.get(row["language"] if row["language"] != "English" else row["original_language"], 1)
        return round(n * f / (1 + f))
    return n


def copies(rows: list[dict], words: dict, apart: set[str]) -> set[str]:
    """Ids of second copies. The longest copy is the one that counts. In `apart` collections, one name can be two texts."""
    out: set[str] = set()
    groups = collections.defaultdict(list)
    for r in rows:
        m = re.match(r"(perseus/.*?)\.perseus-", r["id"])
        if m:
            groups[r["language"], m[1]].append(r)
    for g in groups.values():
        out |= {r["id"] for r in sorted(g, key=lambda r: -words[r["id"]])[1:]}
    groups.clear()
    for r in rows:
        if r["id"] not in out and _name(r):
            groups[r["language"], _name(r)].append(r)
    for g in groups.values():
        g.sort(key=lambda r: -words[r["id"]])
        for i, r in enumerate(g):
            for longer in g[:i]:
                same = r["collection"] == longer["collection"]
                if longer["id"] in out or words[r["id"]] < COPY_SIZE * words[longer["id"]]:
                    continue
                if same and (_maker(r) != _maker(longer) or r["collection"] in apart):
                    continue
                out.add(r["id"])
                break
    return out


def _title(row: dict) -> str:
    t = re.sub(r"[\u2329\u232a\u27e8\u27e9\u3008\u3009]", "", row["title"])  # brackets around words an editor restored
    t = re.sub(r"\s+", " ", re.sub(r" \(tlg\d+\)", "", t)).strip()
    if t.isupper() or (len(t) > 12 and sum(c.isupper() for c in t) > 0.7 * sum(c.isalpha() for c in t)):
        t = re.sub(r"[^\W\d_]+(?:['’]\w+)?", lambda m: m[0] if re.fullmatch(r"[IVXLCD]{2,}", m[0]) else m[0].capitalize() if m.start() == 0 or m[0].lower() not in SMALL_WORDS else m[0].lower(), t)
    return t[:1].upper() + t[1:]


def _by(row: dict) -> str:
    """The author, or for the books from sacred-texts.com the note on who wrote or translated them."""
    a = row["author_translator"].strip()
    if row["collection"] == "perseus":
        a = re.split(r"\. ", a)[0]
    elif _maker(row) and not row["collection"].startswith("corpus-books"):
        a = _maker(row)
    a = re.sub(r"\s*,?\s*\[[^\]]*\]\s*$", "", a).strip(" ,.")
    a = "" if re.match(r"(unknown|anonymous|not stated)\b", a, re.I) else a
    if row["collection"] == "perseus" and a.count(", ") == 1:  # filed as "Cicero, Marcus Tullius"
        last, given = a.split(", ")
        a = f"{last} {given}" if given.startswith("the ") else f"{given} {last}"
    if a.isupper():
        a = a.title()
    return re.sub(r"^By\b", "by", a)


def _edition(row: dict) -> str:
    """Author, editor or translator and year in full, as the index has them."""
    who, year = row["author_translator"].strip(), (row.get("year") or "").strip()
    return who if not year or year in who else f"{who} ({year})" if who else year


def _collection(row: dict, names: dict, main: str) -> str:
    """The second level of the list: the author for originals, the shelf of the collection for the rest. `main` is the tradition's own label."""
    for pattern, name in names.items():
        if fnmatch.fnmatchcase(row["id"], pattern):
            return name
    author = _by(row) if row["collection"] in {"perseus", "philosophy"} else "" if row["collection"].startswith("corpus-books") else _maker(row)
    return author or (OTHER if row["tradition"] == main else row["tradition"])


def _genre(patterns: dict | None, *names: str) -> str | None:
    """The subgenre of a text: the first one with a pattern that fits its collection, its label in the index, its title or its id."""
    return next((g for g, ps in (patterns or {}).items() if any(fnmatch.fnmatchcase(n, p) for p in ps for n in names)), None)


def _holdings(index: list[dict], sources: list[dict]) -> list[tuple]:
    """How many texts came from each place. A `match` is "collection|" or "|part of the address". What fits none is counted last."""
    n = collections.Counter()
    for r in index:
        n[next((k for k, x in enumerate(sources) for m in x["match"]
                if (m.endswith("|") and r["collection"] == m[:-1]) or (m.startswith("|") and m[1:] in r["source"])), len(sources))] += 1
    empty = [x["name"] for k, x in enumerate(sources) if not n[k]]
    if empty:
        raise ValueError(f"No text comes from {', '.join(empty)}")
    rows = [(k, x["name"], x["url"], n[k], x["terms"]) for k, x in enumerate(sources)]
    return rows + ([(len(sources), "Other or unknown", "", n[len(sources)], "Unknown, or different for each text.")] if n[len(sources)] else [])


def read(path, keys: dict | None = None) -> tuple[dict[str, list[tuple]], dict]:
    """The tables of the collection, and facts for `meta`. `keys` is filled with where each text of the index went: {its id: (tradition, id in corpus)}."""
    cfg = yaml.safe_load(pathlib.Path(path).read_text(encoding="utf-8"))
    with open(cfg["index"], encoding="utf-8-sig", newline="") as f:
        index = [r for r in csv.DictReader(f) if r["kind"] != "Not a text"]
    ids = {r["id"] for r in index}
    left = collections.Counter()

    def reason(r: dict) -> str | None:
        for why, patterns in cfg["leave_out"].items():
            if any(fnmatch.fnmatchcase(r["id"], p) for p in patterns):
                return why
        if r["state"] not in USABLE or r["kind"] == "Modern summary, not the work itself":
            return "broken"
        if r["kind"] in TRANSLATED and r["have_original"].startswith("Yes"):
            return "translation"
        return None

    kept = []
    for r in index:
        why = reason(r)
        if why:
            left[why] += 1
        else:
            kept.append(r)
    fixed = cfg.get("words") or {}
    words = {r["id"]: fixed.get(r["id"]) or size(r, cfg["lengths"]) for r in kept}
    # Where we hold part of the original, count half: the other half is read from the original.
    for r in kept:
        if r["kind"] in TRANSLATED and r["have_original"].startswith("Partly") and r["id"] not in fixed:
            words[r["id"]] //= 2
    second = copies(kept, words, set(cfg.get("apart") or []))
    left["copy"] += len(second)

    home = {label: t["id"] for t in cfg["traditions"] for label in t["labels"]}
    main = {t["id"]: t["labels"][0] for t in cfg["traditions"]}
    moved = cfg.get("move") or {}  # texts the index files under the wrong tradition
    goal = {i: k for k, g in enumerate(cfg["core"], start=1) for i in g["texts"]}  # which part of the core list a text belongs to
    parts = {g["name"]: k for k, g in enumerate(cfg["core"], start=1)}
    titles, notes = cfg.get("titles") or {}, cfg.get("books") or {}
    nobody = set(cfg.get("not_authors") or [])  # folders named after a body of texts, not a person
    genres = cfg.get("subgenres") or {}  # tradition: {name: patterns}; a tradition without any uses its collections
    strange = [t for t in genres if t not in main]
    if strange:
        raise ValueError(f"Subgenres for unknown traditions: {', '.join(strange)}")
    used: set[tuple[str, str]] = set()
    rows, seen = [], {}

    def row(tradition, collection, title, by, language, n, core: int, x, edition, source, rights, *names):
        if x.get("status", "") not in STATUS:
            raise ValueError(f"{title}: unknown status {x['status']!r}")
        genre = _genre(genres[tradition], collection, title, *names) if tradition in genres else collection
        if genre is None:
            raise ValueError(f"No subgenre of {tradition!r} fits {title!r} (collection {collection!r}, {', '.join(names)})")
        base = key = slug(title) or "text"
        k = 2
        while (tradition, key) in used:
            key, k = f"{base}-{k}", k + 1
        used.add((tradition, key))
        rows.append((tradition, key, collection, title, by, language, max(1, n), core, x.get("status", ""),
                     x.get("cents"), x.get("book"), x.get("note", ""), edition, source, rights, slug(genre)))
        seen.setdefault((tradition, slug(genre)), genre)
        return tradition, key

    for b in cfg.get("extra") or []:
        row(b["tradition"], b["collection"], b["title"], b.get("by", ""), b["language"], b["words"], parts[b["core"]] if b.get("core") else 0, b, b.get("edition", ""), b["source"], b["rights"])
    for r in kept:
        if r["id"] in second:
            continue
        r["tradition"] = next((label for p, label in moved.items() if fnmatch.fnmatchcase(r["id"], p)), r["tradition"])
        if r["tradition"] not in home:
            raise ValueError(f"No tradition holds the label {r['tradition']!r} ({r['id']})")
        tradition = home[r["tradition"]]
        # What would be read: the original where we hold it, otherwise the English we have.
        language = r["language"] if r["kind"] == ORIGINAL else r["original_language"] if r["kind"] == BESIDE else "English"
        if r["kind"] in TRANSLATED:
            language = "English translation"
        by, title = "" if _maker(r) in nobody else _by(r), titles.get(r["id"]) or _title(r)
        at = row(tradition, _collection(r, cfg.get("collections") or {}, main[tradition]), title, by, language, words[r["id"]], goal.get(r["id"], 0), notes.get(r["id"], {}), _edition(r), r["source"], r["rights"], r["tradition"], r["id"])
        if keys is not None:
            keys[r["id"]] = at

    counted = {r["id"] for r in kept} - second
    lost = [i for i in [*goal, *titles, *notes, *fixed] if i not in counted]
    if lost:
        raise ValueError(f"Named in {path} but not counted: {', '.join(lost)}")
    empty = [p for ps in cfg["leave_out"].values() for p in ps if not any(fnmatch.fnmatchcase(i, p) for i in ids)]
    if empty:
        raise ValueError(f"These leave_out patterns fit nothing: {', '.join(empty)}")
    unused = [f"{t}: {g}" for t, gs in genres.items() for g in gs if (t, slug(g)) not in seen]
    if unused:
        raise ValueError(f"No text fits these subgenres: {', '.join(unused)}")
    order = {(t, slug(g)): i for t, gs in genres.items() for i, g in enumerate(gs)}
    tables = {"traditions": [(t["id"], i, t["name"], t["shelf"]) for i, t in enumerate(cfg["traditions"])], "subgenres": sorted((t, g, order.get((t, g), 0), name) for (t, g), name in seen.items()), "holdings": _holdings(index, cfg.get("holdings") or []), "goals": [(k, g["name"], g["shelf"]) for k, g in enumerate(cfg["core"], start=1)],
              "corpus": sorted(rows, key=lambda r: r[:2])}
    meta = {"cost_low": cfg["cents_per_1000_words"]["low"], "cost_high": cfg["cents_per_1000_words"]["high"], "cost_note": cfg["cost_note"], "funded_note": cfg.get("funded_note") or ""}
    return tables, meta | {f"left_out:{k}": v for k, v in sorted(left.items())}
