"""results.sqlite: every label in tables, for a SQLite viewer. Rebuilt from the output files each time."""
from __future__ import annotations

import pathlib
import sqlite3

TABLES = {
    "verses": ["id", "book", "chapter", "verse", "ref", "greek", "asv", "kjv", "web", "status", "speaker",
               "speaker_confidence", "speaker_carried_over", "addressee", "speech_act", "force", "confidence",
               "needs_review", "flag", "suggested_label", "model", "card"],
    "themes": ["verse_id", "theme_id", "theme", "domain", "salience", "confidence", "greek_words"],
    "topics": ["verse_id", "topic_id", "topic", "topic_group", "salience", "confidence", "greek_words"],
    "norms": ["verse_id", "modality", "action", "addressee", "target", "condition", "sanction", "topic_id",
              "confidence", "greek_words"],
    "mentions": ["verse_id", "greek_words", "name", "type", "social_category", "role"],
    "words": ["verse_id", "position", "word", "lemma", "part_of_speech", "parsing"],
}


def build(path: pathlib.Path, books: dict[str, list[dict]], domains: dict[str, str]) -> dict[str, int]:
    tmp = path.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    for t, cols in TABLES.items():
        db.execute(f"CREATE TABLE {t} ({', '.join(c + (' TEXT PRIMARY KEY' if c == 'id' else '') for c in cols)})")
        if "verse_id" in cols:
            db.execute(f"CREATE INDEX ix_{t} ON {t}(verse_id)")

    def add(t, row):
        db.execute(f"INSERT INTO {t} VALUES ({','.join('?' * len(TABLES[t]))})", row)

    for rows in books.values():
        for r in rows:
            i = r["id"]
            add("verses", (i, r["book"], r["chapter"], r["verse"], r["ref"], r["text"], r.get("asv", ""),
                           r.get("kjv", ""), r.get("web", ""), r["status"], r["speaker"], r["speaker_level"],
                           int(r["speaker_inferred"]), r["addressee"], r["speech_act"], r["force"], r["confidence"],
                           int(r["review"]), r["flag"], r["proposal"], r["model"], r["card"]))
            for t in r["themes"]:
                add("themes", (i, t["id"], t["label"], domains[t["group"]], t["salience"], t["level"], t["span"]))
            for t in r["topics"]:
                add("topics", (i, t["id"], t["label"], t["group"], t["salience"], t["level"], t["span"]))
            for n in r["norms"]:
                add("norms", (i, n["modality"], n["action"], n["addressee"], n["target"], n["condition"],
                              n["sanction"], n["topic"], n["level"], n["span"]))
            for m in r["mentions"]:
                add("mentions", (i, m["span"], m["name"], m["type"], m["social_category"], m["role"]))
            for k, w in enumerate(r.get("words", []), start=1):
                add("words", (i, k, w["word"], w["lemma"], w["pos"], w["parse"]))
    db.commit()
    counts = {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in TABLES}
    db.close()
    tmp.replace(path)
    return counts
