"""Greek and Latin books from Perseus TEI files (Epictetus, Marcus Aurelius, Seneca), cut into passages.

No model touches the text. Perseus divides a work into books, chapters and sections; those numbers are how scholars
cite it, so every passage keeps them. A section longer than about two sentences is cut at sentence ends, and its parts
are lettered: 1.3a, 1.3b. Words that the editor marks as not original (<del>) and editorial notes are left out.

Texts: Perseus Digital Library, CC BY-SA 4.0. The local copy is checked against a hash in the config.

A book with `format: couplets` (the Tirukkural) is a plain text file instead: '@@@ PAGE n title' opens a chapter and
each 'number<TAB>line / line' is one couplet, kept whole and cited by its number. The chapter titles are the tradition's
own subject headings, so they are stored for the site and for checking the labels, but never shown to the readers.

A book with `format: verses` (the Enuma Elish) is a plain text file of numbered lines, grouped into verses beforehand:
'@@@ PAGE n title' opens a tablet and each '3-4<TAB>line / line' is one verse, cited as I 3-4. Brackets around what the
editor restored, or what only some manuscripts have, are taken out of the text the readers see and kept in `printed`.
"""
from __future__ import annotations

import collections
import hashlib
import json
import pathlib
import re
import xml.etree.ElementTree as ET

from .split import CONTEXT_AFTER, CONTEXT_BEFORE, PARAS_PER_WINDOW, TARGETS_PER_WINDOW, windows, write_jsonl

EDITION_VERSION = "edition-0.1.0"
MAX_WORDS = 35  # a passage may be longer only if it is one sentence without a half-stop near its middle
_TEI = "{http://www.tei-c.org/ns/1.0}"
_SKIP = {"note", "head", "del", "sic", "gap", "pb", "milestone", "bibl", "label"}
_LANG = {"grc": "ancient Greek", "lat": "Latin", "tam": "classical Tamil",
         "akk": "Akkadian"}

NOTE = ("Each target is a passage of {title}, in {lang}. Judge the {lang}. Copy every span, condition and sanction "
        "from the {lang}, exactly as printed. Write all other free text (action, addressee, target, reason, proposal "
        "label) in plain English. The numbers in an id are the order of the passages. {about}")


def _text(el) -> str:
    out = el.text or ""
    for c in el:
        if c.tag.replace(_TEI, "") not in _SKIP:
            out += _text(c)
        out += c.tail or ""
    return out


def clean(s: str) -> str:
    return re.sub(r"\s+([.,;·:?!])", r"\1", re.sub(r"\s+", " ", s)).strip()


def _cut(text: str, stops: str) -> list[str]:
    return [x for x in re.split(rf"(?<=[{stops}])(?<![A-Z]\.)(?:(?<=[{stops}])|(?<=[”’»\"]))\s+", text) if x]


def passages(text: str, lang: str, limit: int = MAX_WORDS) -> list[str]:
    """Whole sentences, joined while they stay within the limit. A longer sentence is cut at its half-stops."""
    full, half = (".;?!", "·:") if lang == "grc" else (".?!", ";:")
    n = lambda s: len(s.split())  # noqa: E731
    parts = []
    for s in _cut(text, full):
        parts += _join(_cut(s, half), limit) if n(s) > limit else [s]
    return _join(parts, limit)


def _join(parts: list[str], limit: int) -> list[str]:
    out: list[str] = []
    for p in parts:
        small = out and min(len(p.split()), len(out[-1].split())) < 6  # no fragments of a few words
        if out and len((out[-1] + " " + p).split()) <= limit + (10 if small else 0):
            out[-1] += " " + p
        else:
            out.append(p)
    return out


def sections(path: pathlib.Path) -> list[tuple[list[str], str]]:
    """[(numbers, text)] for every innermost numbered division: (['2', '1', '3'], '...')."""
    body, out = ET.parse(path).getroot().find(f".//{_TEI}body"), []

    def walk(el, nums):
        kids = [d for d in el if d.tag == _TEI + "div"]
        if el.get("type") == "textpart":
            nums = nums + [el.get("n")]
        if kids:
            for k in kids:
                walk(k, nums)
            loose = clean(" ".join(_text(c) for c in el if c.tag != _TEI + "div" and c.tag.replace(_TEI, "") not in _SKIP))
            if loose:
                raise SystemExit(f"{path.name}: text outside the numbered sections at {'.'.join(nums)}: {loose[:80]}")
        else:
            t = clean(_text(el))
            if t:
                out.append((nums, t))
    walk(body, [])
    return out


def chapters_english(path: pathlib.Path) -> dict[int, str]:
    return {int(nums[0]): text for nums, text in sections(path)}


def _letter(k: int) -> str:
    return chr(97 + k) if k < 26 else f"z{k - 25}"


def couplets(book: dict, path: pathlib.Path) -> list[dict]:
    units, ch, title, k = [], 0, "", 0
    source = path.read_text(encoding="utf-8-sig")
    for wrong, right in book.get("typos", []):  # slips in the digital copy, put right before labelling
        if wrong not in source:
            raise SystemExit(f"{path.name}: the typo {wrong!r} in the config is not in the file")
        source = source.replace(wrong, right)
    for line in source.splitlines():
        if m := re.match(r"@@@ PAGE (\d+) (.+)", line):
            ch, title, k = int(m[1]), m[2].strip(), 0
        elif m := re.match(r"(\d+)\t(.+)", line):
            k += 1
            lines = [clean(x) for x in m[2].split(" / ")]
            if not ch or len(lines) != 2:
                raise SystemExit(f"{path.name}: couplet {m[1]} is outside a chapter or does not have two lines")
            uid = f"{book['id']}.{ch:03d}.{k:03d}"
            units.append({"id": uid, "book": book["id"], "chapter": ch, "verse": k, "para": uid, "ref": m[1],
                          "text": " ".join(lines), "lines": lines, "chapter_title": title, "flag": "", "words": []})
    if [u["ref"] for u in units] != [str(n + 1) for n in range(book["couplets"])]:
        raise SystemExit(f"{path.name}: expected couplets 1 to {book['couplets']} in order, found {len(units)}")
    return units


def _roman(n: int) -> str:
    out = ""
    for value, digit in ((10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        out, n = out + digit * (n // value), n % value
    return out


def verses(book: dict, path: pathlib.Path) -> list[dict]:
    """Every line of every tablet must be there once, in order: `tablets` in the config gives the last line number of each,
    `split_lines` the numbers that the edition divides into a and b ({7: [62, 121]})."""
    split_lines, units, seen, ch, title, k = book.get("split_lines") or {}, [], {}, 0, "", 0
    want = {t: [f"{n}{x}" for n in range(1, last + 1) for x in ("ab" if n in split_lines.get(t, []) else ("",))]
            for t, last in enumerate(book["tablets"], 1)}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        if m := re.match(r"@@@ PAGE (\d+) (.+)", line):
            ch, title, k = int(m[1]), m[2].strip(), 0
            seen[ch] = 0
        elif m := re.match(r"(\d+[ab]?)(?:-(\d+[ab]?))?\t(.+)", line):
            first, end = m[1], m[2] or m[1]
            printed = [clean(x) for x in m[3].split(" / ")]
            here = want.get(ch, [])[seen.get(ch, 0):][:len(printed)]
            if len(here) != len(printed) or [first, end] != [here[0], here[-1]]:
                raise SystemExit(f"{path.name}: tablet {ch}, line {m[1]} is out of order or its lines do not match its numbers")
            seen[ch], k = seen[ch] + len(printed), k + 1
            lines = [clean(re.sub(r"[\[\]⸢⸣<>()]", "", x)) for x in printed]
            uid = f"{book['id']}.{ch:03d}.{k:03d}"
            units.append({"id": uid, "book": book["id"], "chapter": ch, "verse": k, "para": uid,
                          "ref": f"{_roman(ch)} {first}" + (f"-{end}" if m[2] else ""), "text": " ".join(lines),
                          "lines": lines, "printed": printed, "chapter_title": title, "flag": "", "words": []})
    if seen != {t: len(x) for t, x in want.items()}:
        raise SystemExit(f"{path.name}: expected tablets of {book['tablets']} lines, found {seen}")
    return units


def repair(text: str, book: dict, ref: str, used: set) -> str:
    """Slips of the digital copy, put right before labelling: Latin words broken at a line end ('igno- rare'), and
    `typos: [[ref, wrong, right], ...]` from the config. Done after the cutting, so no passage gets a new number."""
    if book["lang"] == "lat":
        text = re.sub(r"(?<=[A-Za-z])- (?=[a-z])", "", text)
    for k, (where, wrong, right) in enumerate(book.get("typos", [])):
        if where == ref:
            if text.count(wrong) != 1:
                raise SystemExit(f"{book['id']} {ref}: the typo {wrong!r} in the config stands there {text.count(wrong)} times, not once")
            text = text.replace(wrong, right)
            used.add(k)
    return text


def split_book(book: dict, root: pathlib.Path) -> list[dict]:
    path = root / book["edition"]
    if hashlib.sha256(path.read_bytes()).hexdigest() != book["sha256"]:
        raise SystemExit(f"{path} is not the file this config was made for (its hash differs).")
    if book.get("format") == "couplets":
        return couplets(book, path)
    if book.get("format") == "verses":
        return verses(book, path)
    drop, units, count, used = book.get("drop_levels", 0), [], {}, set()
    found = [(nums[drop:], text) for nums, text in sections(path)]
    alone = collections.Counter(tuple(nums[:-1]) for nums, _ in found)
    for nums, text in found:
        if len(nums) > 2 and alone[tuple(nums[:-1])] == 1:
            nums = nums[:-1]  # a chapter with a single section is cited without it: Meditations 7.12
        ch = int(nums[0])
        parts = passages(text, book["lang"])
        for k, p in enumerate(parts):
            count[ch] = count.get(ch, 0) + 1
            ref = ".".join(nums) + (_letter(k) if len(parts) > 1 else "")
            uid = f"{book['id']}.{ch:03d}.{count[ch]:03d}"
            units.append({"id": uid, "book": book["id"], "chapter": ch, "verse": count[ch], "para": uid, "ref": ref,
                          "text": repair(p, book, ref, used), "flag": "", "words": []})
    if left := [t for k, t in enumerate(book.get("typos", [])) if k not in used]:
        raise SystemExit(f"{book['id']}: no passage has the ref of these typos: {left}")
    return units


def _speaker(book: dict, chapter: int) -> str:
    """no_speaker_from: chapters from this one on are spoken by characters the text does not name.
    speakers: {0: Arrian} names another speaker for single chapters."""
    if chapter in book.get("speakers", {}):
        return book["speakers"][chapter]
    return "" if chapter >= book.get("no_speaker_from", 10 ** 6) else book.get("speaker", "")


def run_split(cfg: dict, only: list[str] | None = None) -> list[dict]:
    root, out, summary = pathlib.Path(cfg["edition_root"]), pathlib.Path(cfg["out_dir"]), []
    for book in cfg["books"]:
        if only and book["id"] not in only:
            continue
        units, d = split_book(book, root), out / book["id"]
        english = chapters_english(root / book["chapter_english"]["file"]) if book.get("chapter_english") else {}
        for k, u in enumerate(units):  # an old translation, by chapter, shown on the chapter's page; no model sees it
            if english and (k == 0 or units[k - 1]["chapter"] != u["chapter"]):
                u["chapter_english"] = english.get(u["chapter"], "")
        note = NOTE.format(title=book["title"], lang=_LANG[book["lang"]], about=book.get("about", "")).strip()
        write_jsonl(d / "sentences.jsonl", units)
        write_jsonl(d / "paragraphs.jsonl", [{k: u[k] for k in ("id", "book", "chapter", "ref", "text")} for u in units])
        write_jsonl(d / "absent.jsonl", [])
        for name, per, before, after, kind in (("sentence", TARGETS_PER_WINDOW, CONTEXT_BEFORE, CONTEXT_AFTER, "w"),
                                               ("paragraph", PARAS_PER_WINDOW, 3, 0, "pw")):
            wins = windows(units, per, before, after, kind, with_opening=kind == "pw")
            write_jsonl(d / f"windows_{name}.jsonl", [{**w, "note": note} for w in wins])
        # The speaker comes from the config, not from a model. No published data lists the people named in these texts.
        write_jsonl(d / "published.jsonl", [{"unit_id": u["id"], "speaker": _speaker(book, u["chapter"]), "addressee": "",
                                             "votes": 0, "of": 0, "others": [], "mentions": []} for u in units])
        lens = sorted(len(u["text"].split()) for u in units)
        meta = {"book": book["id"], "title": book["title"], "tradition": book["tradition"], "split_version": EDITION_VERSION,
                "chapters": len({u["chapter"] for u in units}), "passages": len(units), "words": sum(lens),
                "median_words": lens[len(lens) // 2], "longest": lens[-1], "windows": sum(
                    1 for _ in (d / "windows_sentence.jsonl").open(encoding="utf-8"))}
        (d / "book.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
        summary.append(meta)
    return summary
