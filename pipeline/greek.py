"""New Testament books in the original Greek: SBL Greek New Testament (SBLGNT), one unit per verse.

No model touches the text. The Greek is what gets analysed. English translations from the local corpus are
lined up by chapter and verse, as a reading aid and for display. MorphGNT adds each word's lemma and grammar.

SBLGNT: (c) 2010 Society of Biblical Literature and Logos Bible Software, CC BY 4.0.
MorphGNT parsing and lemmas: CC BY-SA 3.0. Both are downloaded, pinned by commit and checked by hash.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import urllib.request

from .split import CONTEXT_AFTER, CONTEXT_BEFORE, PARAS_PER_WINDOW, TARGETS_PER_WINDOW, read_body, windows, write_jsonl

GREEK_SPLIT_VERSION = "greek-0.1.0"
_SBL = "https://raw.githubusercontent.com/LogosBible/SBLGNT/489e9591fcb25c7d13c953247376aec4e3b5f431/data/sblgnt/text/"
_MORPH = "https://raw.githubusercontent.com/morphgnt/sblgnt/aaed91e57c8e4a8dc9a2383e129ca5e75fe6393d/"
SOURCES = {
    "John.txt": (_SBL + "John.txt", "cbc3a1aa6f13b478ba98c60acfb06502eafdcc6cab336a30dec3a84efea674b4"),
    "64-Jn-morphgnt.txt": (_MORPH + "64-Jn-morphgnt.txt", "1b1de3e48e3f3d212ba19c76e5b2f1749833f888f5b52513099ec13cc01b619c"),
}
_SIGLA = re.compile("[\u2e00-\u2e0d]")  # marks that point into the critical apparatus, not part of the text

NOTE = ("Each target is one verse in Koine Greek (SBL Greek New Testament). Judge the Greek. Copy every span, "
        "condition and sanction from the Greek, exactly as printed. Write all other free text (action, addressee, "
        "target, referent, speaker, reason, proposal label) in plain English, with common English names (Jesus, "
        "the Pharisees, Pilate).")
NOTE_ASV = " The line marked ASV is an English translation, given only as an aid. It rests on "
            "slightly different manuscripts: where it says more than the Greek or something else, follow the Greek. "
            "Never copy a span from it."
NOTE_WEB = (" The line marked WEB is an English translation, given only as an aid; where it differs, follow the Greek. "
            "Its quotation marks show where one editor "
            " thinks a speech starts and ends. When a verse both introduces a speech and contains it, label "
            "the speech: its kind, its speaker and its addressee.")


def fetch(cfg: dict) -> list[str]:
    """Download the Greek sources once and check their hashes."""
    root = pathlib.Path(cfg["greek_root"])
    root.mkdir(parents=True, exist_ok=True)
    done = []
    wanted = {b[k] for b in cfg["books"] for k in ("greek", "morph") if b.get(k)}
    for name in sorted(wanted):
        if name not in SOURCES:
            raise SystemExit(f"No pinned source for {name}. Add it to SOURCES in pipeline/greek.py.")
        url, sha = SOURCES[name]
        path = root / name
        data = path.read_bytes() if path.exists() else urllib.request.urlopen(url, timeout=60).read()
        if hashlib.sha256(data).hexdigest() != sha:
            raise SystemExit(f"{name}: the file does not match its pinned hash. Delete {path} and run fetch again.")
        path.write_bytes(data)
        done.append(name)
    return done


def read_sblgnt(path: pathlib.Path) -> dict[tuple[int, int], str]:
    out = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        m = re.match(r"^\S.*? (\d+):(\d+)\t(.*)$", line)
        if m:
            out[int(m[1]), int(m[2])] = re.sub(r"\s+", " ", _SIGLA.sub("", m[3])).strip()
    return out


def read_morph(path: pathlib.Path) -> dict[tuple[int, int], list[dict]]:
    out: dict = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        p = line.split()
        if len(p) == 7:
            out.setdefault((int(p[0][2:4]), int(p[0][4:6])), []).append(
                {"word": _SIGLA.sub("", p[3]), "pos": p[1], "parse": p[2], "lemma": p[6]})
    return out


def read_english(root: pathlib.Path, spec: str) -> dict[tuple[int, int], str]:
    """'bib/web/joh.txt' holds 'c:v text' lines; 'bib/kjv/joh{001..021}.txt' holds 'v text', a file per chapter."""
    from .split import expand
    out = {}
    files = expand(spec)
    for rel in files:
        digits = re.findall(r"\d+", pathlib.PurePath(rel).stem)
        chapter = int(digits[-1]) if digits else 0
        for line in read_body(root / rel):
            m = re.match(r"^(?:(\d+):)?(\d+)\s+(\S.*)$", line.strip())
            if m and (m[1] or chapter):
                out[int(m[1] or chapter), int(m[2])] = m[3].strip()
    return out


def flag_for(flags: dict, c: int, v: int) -> str:
    """flags: {'3:16-21': 'text'} -> the text for a verse in the range."""
    for ref, text in (flags or {}).items():
        m = re.match(r"^(\d+):(\d+)(?:-(\d+))?$", str(ref))
        if m and int(m[1]) == c and int(m[2]) <= v <= int(m[3] or m[2]):
            return text
    return ""


def split_book(book: dict, cfg: dict) -> dict:
    root, gr = pathlib.Path(cfg["corpus_root"]), pathlib.Path(cfg["greek_root"])
    greek = read_sblgnt(gr / book["greek"])
    morph = read_morph(gr / book["morph"])
    english = {k: read_english(root, p) for k, p in book["english"].items()}
    units, absent, chapters = [], [], {}
    for c, v in sorted(set(greek).union(*english.values())):
        uid = f"{book['id']}.{c:03d}.{v:03d}"
        row = {"id": uid, "book": book["id"], "chapter": c, "verse": v, "para": uid, "ref": f"{c}:{v}",
               "text": greek.get((c, v), ""), **{k: t.get((c, v), "") for k, t in english.items()},
               "flag": flag_for(book.get("flags"), c, v)}
        if row["text"]:
            row["words"] = morph.get((c, v), [])
            units.append(row)
            chapters[c] = chapters.get(c, 0) + 1
        else:
            absent.append(row)
    return {"units": units, "absent": absent, "chapters": [
        {"id": f"{book['id']}.{c:03d}", "book": book["id"], "number": c, "title": f"{book['short']} {c}",
         "source_file": book["greek"], "sentence_count": n} for c, n in sorted(chapters.items())]}


def _aided(wins: list[dict], english: dict[str, str], label: str, note: str) -> list[dict]:
    def add(items):
        return [{**i, "en": f"{label}: {english[i['id']]}"} if english.get(i["id"]) else i for i in items]
    return [{**w, "note": note, **{k: add(w[k]) for k in ("targets", "context_before", "context_after",
                                                         "chapter_opening")}} for w in wins]


def run_split(cfg: dict, only: list[str] | None = None) -> list[dict]:
    fetch(cfg)
    out, summary = pathlib.Path(cfg["out_dir"]), []
    for book in cfg["books"]:
        if only and book["id"] not in only:
            continue
        r = split_book(book, cfg)
        units, d = r["units"], out / book["id"]
        write_jsonl(d / "sentences.jsonl", units)
        write_jsonl(d / "paragraphs.jsonl", [{"id": u["id"], "book": u["book"], "chapter": u["chapter"],
                                              "ref": u["ref"], "text": u["text"]} for u in units])
        write_jsonl(d / "absent.jsonl", r["absent"])
        write_jsonl(d / "chapters.jsonl", r["chapters"])
        sw = windows(units, TARGETS_PER_WINDOW, CONTEXT_BEFORE, CONTEXT_AFTER, "w")
        pw = windows(units, PARAS_PER_WINDOW, 3, 0, "pw", with_opening=True)
        asv, web = ({u["id"]: u.get(k, "") for u in units} for k in ("asv", "web"))
        write_jsonl(d / "windows_sentence.jsonl", [{**w, "note": NOTE} for w in sw])
        write_jsonl(d / "windows_sentence_en.jsonl", _aided(sw, asv, "ASV", NOTE + NOTE_ASV))
        write_jsonl(d / "windows_paragraph.jsonl", _aided(pw, web, "WEB", NOTE + NOTE_WEB))
        meta = {"book": book["id"], "title": book["title"], "tradition": book["tradition"],
                "split_version": GREEK_SPLIT_VERSION, "chapters": len(r["chapters"]), "verses": len(units),
                "not_in_greek": [a["ref"] for a in r["absent"]],
                "missing_english": {k: [u["ref"] for u in units if not u[k]] for k in book["english"]},
                "missing_morph": [u["ref"] for u in units if not u["words"]],
                "words": sum(len(u["text"].split()) for u in units), "windows": len(sw)}
        (d / "book.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
        summary.append(meta)
    return summary
