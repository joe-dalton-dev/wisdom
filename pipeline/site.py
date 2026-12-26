"""Build the website's graph from results.sqlite: python -m pipeline.site

Writes graph.sql (to load into Cloudflare D1), graph.sqlite (the same, for looking at) and history.json, which gets one
line per book and day. Only what config/site.yaml names is exported: MorphGNT's word forms stay out because their
licence is share-alike, and so do translations that are not listed.
"""
from __future__ import annotations

import argparse
import csv
import datetime
import json
import pathlib
import re
import sqlite3
import sys
import unicodedata

import yaml

from . import commentary, corpus, readings, recordings
from .assemble import ROOT, Codebook
from .verify import _norm, tamil_span
from .versions import Versions

SCHEMA = ROOT / "site" / "schema.sql"
PARAGRAPHS = ROOT / "config" / "paragraphs"
PANEL = "two readers and a judge"
RULES = {"obligation": "Must", "prohibition": "Must not", "permission": "May", "recommendation": "Should", "exemption": "Need not"}
SCOPES = {"general": "Meant for everyone", "occasion": "For that moment in the story"}
GROUPS = {"foreigners_outsiders": "Foreigners & outsiders", "nonbelievers_apostates": "Nonbelievers & apostates", "priests_clergy": "Priests & clergy",
          "sick_disabled": "Sick & disabled", "slaves_servants": "Slaves & servants"}
SHELVES = ("religious", "philosophical")  # the tabs on the first page
MAX_STATEMENT = 60_000  # bytes; D1 refuses statements over 100 KB
MAX_ROW = 95_000


def shelf(entry: dict) -> str:
    if entry.get("shelf") not in SHELVES:
        sys.exit(f"{entry['title']}: shelf must be one of {', '.join(SHELVES)}.")
    return entry["shelf"]


def matched(path: str, tid: str, passages: dict[str, tuple[int, str]], whole: dict[int, str]) -> tuple[list[tuple], list[tuple]]:
    """Read a chapter translation that was cut up and matched to the original's passages.

    The file is refused if it changes, loses or repeats any of the translator's words without saying so. A piece that
    comes from another work needs `from` and a note; a sentence that stands beside two passages needs a note on both.
    """
    data = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    squash = lambda s: re.sub(r"\s+", " ", s).strip()  # noqa: E731
    used: dict[int, list[tuple[int, int, dict]]] = {}
    rows, notes, foreign = [], [], set()
    for p in data["passages"]:
        if p["id"] not in passages or passages[p["id"]][1] != p["original"]:
            sys.exit(f"{path}: {p['ref']} was matched to a different original.")
        chapter = passages[p["id"]][0]
        if p.get("from"):
            if not p.get("note"):
                sys.exit(f"{path}: {p['ref']} comes from another work and needs a note.")
            foreign.add(chapter)
        else:
            _place(path, used.setdefault(chapter, []), squash(whole.get(chapter, "")), p["text"].split("[…]"), p)
        rows.append((p["id"], tid, p["text"], ""))
        if p.get("note"):
            notes.append((p["id"], tid, p["note"]))
    for x in data.get("unplaced", []):
        _place(path, used.setdefault(x["chapter"], []), squash(whole.get(x["chapter"], "")), [x["text"]], x)
    for chapter, english in whole.items():
        if chapter in foreign:
            continue
        english, end = squash(english), 0  # places are counted in the text without its paragraph breaks
        for a, b, p in sorted(used.get(chapter, []), key=lambda u: u[:2]):
            if english[end:a].strip():
                sys.exit(f"{path}: chapter {chapter} loses “{english[end:a].strip()}”.")
            if a < end and not p.get("note"):
                sys.exit(f"{path}: chapter {chapter} repeats words without a note.")
            end = max(end, b)
        if english and english[end:].strip():
            sys.exit(f"{path}: chapter {chapter} loses “{english[end:].strip()}”.")
    return rows, notes


def _place(path: str, used: list[tuple[int, int, dict]], english: str, pieces: list[str], entry: dict) -> None:
    for piece in (x.strip() for x in pieces):
        # The first copy nobody has taken yet; failing that, one that is shared.
        found = [m.start() for m in re.finditer(re.escape(piece), english)] if piece else []
        if not found:
            sys.exit(f"{path}: “{piece[:60]}” is not in the translation.")
        a = next((x for x in found if all(x >= u[1] or x + len(piece) <= u[0] for u in used)), found[0])
        used.append((a, a + len(piece), entry))


def _u16(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


def locate(span: str, text: str) -> tuple[int, int] | tuple[None, None]:
    """Where the span's words stand in the text, as whole words. Accents, vowel marks, case and punctuation are ignored."""
    want = _norm(span).split()
    # A lone dash is not a word, and one with a hyphen inside counts as two that stand in the same place.
    words = [(m.start(), m.end(), part) for m in re.finditer(r"\S+", text) for part in _norm(m[0]).split()]
    n = len(want)
    for i in range(len(words) - n + 1 if n else 0):
        if [w[2] for w in words[i:i + n]] == want:
            a, b = words[i][0], words[i + n - 1][1]
            while unicodedata.category(text[b - 1])[0] not in "LMN":
                b -= 1  # closing punctuation is not part of the words
            return _u16(text[:a]), _u16(text[a:b])
    if (own := span if span in text else tamil_span(span, text)) and re.search("[\u0b80-\u0bff]", own) and (a := text.find(own)) >= 0:
        return _u16(text[:a]), _u16(own)  # Tamil runs words together, so the span may begin or end inside a printed word
    return None, None


def read_aloud(tables: dict[str, list[tuple]], recorded: list[dict]) -> None:
    """Fill `recordings` for every book here that a list covers. Refused if a book's chapters and its files don't match."""
    chapters: dict[str, set[int]] = {}
    for p in tables["passages"]:
        chapters.setdefault(p[1], set()).add(p[3])
    translators = {t[0] for t in tables["translators"]}
    tables["recordings"] = []
    for r in recorded:
        by: dict[str, list[dict]] = {}
        for x in recordings.read(r):
            by.setdefault(x["book"], []).append(x)
        for book in by.keys() & chapters.keys():
            tid = f"{book}.{r['translation']}"
            if tid not in translators:
                sys.exit(f"{tid}: a recording of a translation that is not here.")
            if {x["chapter"] for x in by[book]} != chapters[book] or len({(x["chapter"], x["place"]) for x in by[book]}) != len(by[book]):
                sys.exit(f"{tid}: {len(by[book])} recordings for {len(chapters[book])} chapters.")
            tables["recordings"] += [(book, x["chapter"], tid, *recordings.sound(r, x)) for x in by[book]]
    tables["recordings"].sort()


def paragraphs(tables: dict[str, list[tuple]]) -> list[tuple]:
    """Passages that start a paragraph, for the reader: from the printed layout of a translation that has one, or from the lists in config/paragraphs."""
    place = {(p[1], p[3], p[4]): p[0] for p in tables["passages"]}
    out = {}
    for path in sorted(PARAGRAPHS.glob("*.csv")):
        for r in csv.DictReader(path.open(encoding="utf-8")):
            if (key := (r["book"], int(r["chapter"]), int(r["verse"]))) in place:
                out[place[key]] = r["kind"]
    squash = lambda s: re.sub(r"\s+", " ", s).strip()  # noqa: E731
    english = {(t[1], t[0]): squash(t[2]) for t in tables["translations"]}
    for book, chapter, translator, text in tables["chapter_texts"]:
        starts = [x for x in map(squash, text.split("\n")) if x]
        for p in tables["passages"]:
            words = english.get((translator, p[0])) if (p[1], p[3]) == (book, chapter) else None
            if words and any(x.startswith(words[:40]) or words.startswith(x) for x in starts):
                out[p[0]] = "prose"
    return sorted(out.items())


def read_book(book: dict, position: int, defs: dict[str, str]) -> dict[str, list[tuple]]:
    path = pathlib.Path(book["results"])
    if not path.exists():
        sys.exit(f"{path} not found. Run `python -m pipeline.local publish` first.")
    db = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    have = {r["name"] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    rows = lambda t: [dict(r) for r in db.execute(f"SELECT * FROM {t}")] if t in have else []  # noqa: E731
    out: dict[str, list[tuple]] = {k: [] for k in ("books", "passages", "translators", "translations", "translation_notes", "chapter_texts", "labels", "findings", *readings.TABLES)}
    out["books"].append((book["id"], position, book["title"], book["short"], book["language"], book["direction"], book["edition"],
                         book["licence"], book.get("missing_note", ""), int(book["published"] is True), book.get("unit", "verse"), shelf(book)))
    text, labels = {}, {}
    verses = sorted((v for v in rows("verses") if v["book"] == book["id"]), key=lambda v: (v["chapter"], v["verse"]))
    for k, v in enumerate(verses):
        text[v["id"]] = v["greek"] or ""
        state = {"labelled": "final" if v["model"] == PANEL else "draft", "partly labelled": "partly"}.get(v["status"], "")
        out["passages"].append((v["id"], book["id"], k, v["chapter"], v["verse"], v["ref"], text[v["id"]], state, v["speaker"] or "",
                                v["speaker_confidence"] or "none", v["addressee"] or "", v["flag"] or "", int(v["needs_review"] or 0)))
    for k, (col, t) in enumerate(book["translations"].items()):
        tid = f"{book['id']}.{col}"
        if t["status"] == "checked" and not t.get("checked_by"):
            sys.exit(f"{tid}: a checked translation needs checked_by and checked_on.")
        out["translators"].append((tid, k, t["name"], t["licence"], t["status"], t.get("checked_by", ""), str(t.get("checked_on", ""))))
        if t.get("chapters"):  # divided into chapters; the file is the pipeline's sentences.jsonl
            whole = {}
            for line in pathlib.Path(t["chapters"]).read_text(encoding="utf-8").splitlines():
                u = json.loads(line)
                if u["book"] == book["id"] and u.get("chapter_english"):
                    whole.setdefault(u["chapter"], u["chapter_english"])
            out["chapter_texts"] += [(book["id"], c, tid, s) for c, s in sorted(whole.items())]
            if t.get("passages"):  # the same English, cut up and matched to the passages
                rows_, notes = matched(t["passages"], tid, {v["id"]: (v["chapter"], text[v["id"]]) for v in verses}, whole)
                out["translations"] += rows_
                out["translation_notes"] += notes
        elif t.get("file"):  # our own, with notes; listed after the translations it is compared with
            beside = {x[0]: {p: s for p, x_id, s, _ in out["translations"] if x_id == x[0]} for x in out["translators"][:-1]}
            for table, found in readings.read(t["file"], tid, {v["ref"]: (v["id"], text[v["id"]]) for v in verses}, beside).items():
                out[table] += found
        else:
            out["translations"] += [(v["id"], tid, v[col], "") for v in verses if v[col]]

    def add(v, kind, label, name, detail, weight, confidence, passing, words):
        if v in text:
            out["findings"].append((None, v, kind, label, name, detail or "", weight, confidence or "none", passing, words or "",
                                    *locate(words or "", text[v])))

    for t in rows("themes"):
        labels[t["theme_id"]] = (t["theme_id"], "theme", t["theme"], t["domain"], defs.get(t["theme_id"], ""))
        add(t["verse_id"], "theme", t["theme_id"], t["theme"], t["domain"], t["salience"], t["confidence"], t.get("in_passing") or 0, t["greek_words"])
    for t in rows("topics"):
        labels[t["topic_id"]] = (t["topic_id"], "topic", t["topic"], t["topic_group"], defs.get(t["topic_id"], ""))
        add(t["verse_id"], "topic", t["topic_id"], t["topic"], t["topic_group"], t["salience"], t["confidence"], t.get("in_passing") or 0, t["greek_words"])
    for n in rows("norms"):
        add(n["verse_id"], "rule", None, f"{RULES.get(n['modality'], n['modality'])}: {n['action']}",
            ". ".join(x for x in (SCOPES.get(n.get("scope"), ""), n["addressee"] and f"To: {n['addressee']}") if x), 2, n["confidence"], 0, n["greek_words"])
    for s in rows("social"):
        add(s["verse_id"], "social", None, GROUPS.get(s["category"]) or s["category"].replace("_", " ").capitalize(), s["role"], 2, s["confidence"], 0, s["greek_words"])
    seen = set()
    for m in rows("mentions"):
        if m["name"] and (m["verse_id"], m["name"]) not in seen:  # the published data marks every pronoun; once a verse is enough
            seen.add((m["verse_id"], m["name"]))
            add(m["verse_id"], "mention", None, m["name"], m["type"], 1, "none", 0, m["greek_words"])
    out["labels"] = list(labels.values())
    db.close()
    return out


def open_here(tables: dict[str, list[tuple]], books: list[dict]) -> None:
    """Give a reference to another book the passage it names, when that book is here too. `cited_as` is the book's short name in references."""
    names = {b["cited_as"]: b["id"] for b in books if b.get("cited_as")}
    ids = {(p[1], p[3], p[4]): p[0] for p in tables["passages"]}

    def target(ref):
        m = re.match(r"(.+) (\d+):(\d+)", ref)
        return ids.get((names[m[1]], int(m[2]), int(m[3]))) if m and m[1] in names else None

    tables["note_refs"] = [(*r[:-1], r[-1] or target(r[2])) for r in tables.get("note_refs", [])]
    linked = {r[0] for r in tables.get("sources", []) if r[3] == "crossrefs"}
    tables["apparatus"] = [(s, p, n, json.dumps([[phrase, [[ref, target(ref)] for ref in refs]] for phrase, refs in body] if s in linked else body, ensure_ascii=False, separators=(",", ":")))
                           for s, p, n, body in tables.get("apparatus", [])]


def count_ties(db) -> None:
    """Fill `ties`. A quotation whose full text is on the same verse isn't counted there again (`once` in site/src/map.js)."""
    notes = """WITH w AS (SELECT n.id, CASE n.voice WHEN '' THEN s.author ELSE n.voice END writer, s.published, p.id passage, p.book FROM note_passages np JOIN notes n ON n.id = np.note
        JOIN sources s ON s.id = n.source JOIN passages p ON p.id = np.passage
        WHERE NOT EXISTS (SELECT 1 FROM note_links l JOIN note_passages wp ON wp.note = l.whole WHERE l.note = n.id AND wp.passage = np.passage))"""
    db.execute(f"INSERT INTO ties {notes} SELECT book, writer, '', published, COUNT(DISTINCT id) FROM w GROUP BY 1, 2, 4")
    db.execute(f"INSERT INTO ties {notes} SELECT w.book, writer, f.label, published, COUNT(DISTINCT w.id) FROM w JOIN findings f ON f.passage = w.passage AND f.kind = 'theme' AND f.in_passing = 0 GROUP BY 1, 2, 3, 4")


def english(book: dict) -> list[dict]:
    """Every English wording of each verse, to recognise what a commentator quotes. Used for matching only, never exported."""
    db = sqlite3.connect(f"{pathlib.Path(book['results']).resolve().as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    rows = [dict(r) for r in db.execute("SELECT * FROM verses WHERE book = ? ORDER BY chapter, verse", (book["id"],))]
    db.close()
    return [{"id": r["id"], "chapter": r["chapter"], "verse": r["verse"], "ref": r.get("ref") or f"{r['chapter']}:{r['verse']}", "original": r["greek"] or "", "english": [r[c] for c in ("kjv", "asv", "web") if r.get(c)]} for r in rows]


def _sql(v) -> str:
    return "NULL" if v is None else str(v) if isinstance(v, int) else "'" + str(v).replace("'", "''") + "'"


def statements(tables: dict[str, list[tuple]]):
    for t, rows in tables.items():
        batch, size = [], 0
        for r in rows:
            s = "(" + ",".join(map(_sql, r)) + ")"
            n = len(s.encode()) + 2
            if n > MAX_ROW:
                raise ValueError(f"{t}: the row {str(r[0])!r} is too long for D1 ({n:,} bytes)")
            if batch and size + n > MAX_STATEMENT:
                yield f"INSERT INTO {t} VALUES\n" + ",\n".join(batch) + ";"
                batch, size = [], 0
            batch.append(s)
            size += n
        if batch:
            yield f"INSERT INTO {t} VALUES\n" + ",\n".join(batch) + ";"


def only_published(tables: dict[str, list[tuple]]) -> None:
    """Drop the commentary of every source that is not marked published, so that it never reaches the public database."""
    shown = {r[0] for r in tables.get("sources", []) if r[-1]}
    tables["sources"] = [r for r in tables.get("sources", []) if r[0] in shown]
    for t, at in (("notes", 1), ("apparatus", 0)):
        tables[t] = [r for r in tables.get(t, []) if r[at] in shown]
    notes = {r[0] for r in tables["notes"]}
    for t in ("note_passages", "note_refs"):
        tables[t] = [r for r in tables.get(t, []) if r[0] in notes]
    tables["note_links"] = [r for r in tables.get("note_links", []) if {r[0], r[1]} <= notes]


def build(cfg: dict, today: str | None = None, public: bool = False) -> dict:
    """public: only the books and commentary marked published, for a database that never holds the rest."""
    if public:
        cfg = {**cfg, "books": [b for b in cfg["books"] if b["published"] is True]}
        ids = {b["id"] for b in cfg["books"]}
        if not ids:
            sys.exit("No book is marked published: true.")
        cfg["featured"] = [f for f in cfg.get("featured") or [] if f["passage"].split(".")[0] in ids]
    today = today or datetime.date.today().isoformat()
    out = pathlib.Path(cfg["out_dir"])
    out.mkdir(parents=True, exist_ok=True)
    cb = Codebook()
    defs = {t["id"]: t.get("definition", "") for t in cb.themes["themes"] + cb.topics["topics"]}
    tables: dict[str, list[tuple]] = {}
    for k, b in enumerate(cfg["books"]):
        for t, rows in read_book(b, k, defs).items():
            tables.setdefault(t, []).extend(rows)
    read_aloud(tables, cfg.get("recordings") or [])
    tables["breaks"] = paragraphs(tables)
    for c in cfg.get("commentary") or []:
        notes = yaml.safe_load(pathlib.Path(c["config"]).read_text(encoding="utf-8"))
        for b in cfg["books"]:
            if b["id"] == notes.get("book") or b["id"] in notes.get("books", {}):
                for t, rows in commentary.read(commentary.for_book(notes, b["id"]), c["folder"], english(b)).items():
                    tables.setdefault(t, []).extend(rows)
    if public:
        only_published(tables)
    open_here(tables, cfg["books"])
    tables["labels"] = list({r[0]: r for r in tables["labels"]}.values())
    tables["findings"] = [(i, *r[1:]) for i, r in enumerate(tables["findings"], start=1)]

    past = out / "history.json"
    hist = {(h[0], h[1]): h for h in (json.loads(past.read_text(encoding="utf-8")) if past.exists() else [])}
    for b in cfg["books"]:
        ps = [p for p in tables["passages"] if p[1] == b["id"] and p[6]]
        hist[today, b["id"]] = [today, b["id"], len(ps), sum(p[7] in ("draft", "final") for p in ps), sum(p[12] for p in ps)]
    history = [hist[k] for k in sorted(hist) if not public or k[1] in ids]

    tables["history"] = [tuple(h) for h in history]
    credits = [(b["id"], c["about"], c["text"], c["url"], c["licence"], c["licence_url"]) for b in cfg["books"] for c in b["credits"]]
    tables["credits"] = [(i, *c) for i, c in enumerate(credits)]
    tables["featured"] = [(f["passage"], f["label"]) for f in cfg.get("featured") or []]
    tables["meta"] = [("updated", today), ("support_url", cfg.get("support_url") or "")]
    done = {p[1] for p in tables["passages"] if p[7] in ("draft", "final")}
    versions, labelled = Versions(), [b["id"] for b in cfg["books"] if b["id"] in done]
    tables.update(versions.tables(labelled))
    if public:
        tables["tag_ideas"] = []
    tables["meta"] += [(f"{key}:{b}", ",".join(ids)) for b in labelled for key, ids in (("not_looked_for", versions.unread(b)), ("at_least", versions.at_least(b))) if ids]
    tables["meta"] += [(f"part_of:{b['id']}", b["part_of"]) for b in cfg["books"] if b.get("part_of")]

    if cfg.get("corpus"):
        rows, facts = corpus.read(cfg["corpus"])
        if public:  # a labelled book that is not open yet has no page to lead to
            rows["corpus"] = [r if r[10] is None or r[10] in ids else (*r[:10], None, r[11] or "Labelled, but not open to read here yet.", *r[12:]) for r in rows["corpus"]]
        tables.update(rows)
        tables["meta"] += [(k, str(v)) for k, v in facts.items()]

    sql = SCHEMA.read_text(encoding="utf-8") + "\n" + "\n".join(statements(tables)) + "\n"
    tmp = out / "graph.tmp"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(sql)  # the same file D1 will load, so a mistake shows here first
    count_ties(db)
    db.commit()
    tables["ties"] = db.execute("SELECT * FROM ties").fetchall()
    sql += "\n".join(statements({"ties": tables["ties"]})) + "\n"
    counts = {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in tables}
    bare = db.execute("SELECT passage, label FROM featured x WHERE NOT EXISTS (SELECT 1 FROM findings WHERE passage = x.passage AND label = x.label AND in_passing = 0)").fetchall()
    if bare:
        sys.exit(f"featured: {bare[0][0]} does not carry {bare[0][1]}. Pick another label or passage.")
    lost = db.execute("SELECT COUNT(*) FROM findings WHERE words <> '' AND start IS NULL").fetchone()[0]
    db.close()
    tmp.replace(out / "graph.sqlite")
    (out / "graph.sql").write_text(sql, encoding="utf-8")
    past.write_text(json.dumps(history), encoding="utf-8")
    return {**counts, "findings_without_a_place": lost}


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.site", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="config/site.yaml")
    ap.add_argument("--public", action="store_true", help="only the books and commentary marked published; use a config with its own out_dir")
    a = ap.parse_args(argv)
    p = pathlib.Path(a.config)
    if not p.exists():
        sys.exit(f"{p} not found. Copy config/site.example.yaml to config/site.yaml.")
    print(json.dumps(build(yaml.safe_load(p.read_text(encoding="utf-8")), public=a.public), indent=1))


if __name__ == "__main__":
    main()
