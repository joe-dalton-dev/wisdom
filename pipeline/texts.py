"""Cut every text of the collection into chapters and passages, without labels: python -m pipeline.texts build

Reads the index of the collection (corpus_index.csv) and the files it names, and writes texts.sqlite and load files for
a D1 database of its own (site/texts.sql). No model touches the text. A passage carries the number its source gives it;
where the source has none it is a paragraph, and a very long one is cut at the ends of sentences. What was left out (page numbers,
tables of contents, editors' notes in XML files, licence pages) is counted, never dropped silently.
"""
from __future__ import annotations

import argparse
import collections
import csv
import html
import itertools
import json
import multiprocessing
import pathlib
import re
import sqlite3
import sys

from . import corpus, part_names, recordings
from .corpus import slug

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = ROOT / "site" / "texts.sql"
LONG = 1800  # letters; a longer passage is cut at the ends of sentences
CUT = 1200
TEXT, CHAPTER = 10_000_000_000, 100_000  # passages.id = text * TEXT + chapter * CHAPTER + n
SMALL = 400  # words; numbered parts longer than this on average are chapters, not passages
RIGHTS = {"Yes, with credit": "free", "Yes, with credit and the same licence": "free", "Non-commercial only, with credit": "noncommercial", "No": "no"}  # the index's can_publish; anything else counts as not checked
MAX_STATEMENT = 90_000  # bytes; D1 refuses statements over 100 KB
CODES = {"Greek": "grc", "Latin": "la", "Hebrew": "he", "Aramaic": "arc", "Hebrew and Aramaic": "he", "Judeo-Arabic": "jrb", "Arabic": "ar", "Persian": "fa",
         "Syriac": "syr", "Sanskrit": "sa", "Vedic Sanskrit": "sa", "Pali": "pi", "Classical Chinese": "zh-Hant", "Chinese": "zh-Hant", "Tamil": "ta",
         "Old Norse": "non", "Coptic": "cop", "Egyptian": "egy", "German": "de", "French": "fr", "Italian": "it", "Spanish": "es", "Japanese": "ja", "English": "en", "Akkadian": "akk", "Modern Greek": "el", "Russian": "ru", "Portuguese": "pt", "Tibetan": "bo"}
RTL = {"he", "arc", "jrb", "ar", "fa", "syr"}
SKIPPED = re.compile(r"\b(contents|index|title page|errata|list of (plates|illustrations|figures|maps)|illustrations|plates|bibliography|advertisements?)\b", re.I)
_PAGE_NO = re.compile(r"\s*(\{p\.? ?[0-9ivxlc]+\}|\[p\.? ?[0-9ivxlc]+\]|\[fp\. [0-9ivxlc]+\]|\{[0-9]+\}|\[Pg [0-9ivxlc]+\])\s*", re.I)
_LONE_PAGE = re.compile(r"^(p\. [0-9ivxlc]+|\[?Page [0-9ivxlc]+\]?|Click to (enlarge|view)|Next: .*|Previous: .*)$", re.I)
_MARKS = re.compile("[\u200e\u200f\u202a-\u202e\ufeff\u00ad\x00-\x08\x0b-\x1f]")
_END = re.compile(r"""(?<=[.!?;·;:।॥؟۔])["'”’»)\]]*\s+|(?<=[。！？；」』])""")
_STOPS = re.compile(r"""[.!?:;·।॥؟。！？」』—"”’')\]]\s*$""")
_HEAD = re.compile(r"^(chapter|book|part|section|letter|essay|chap\.|lecture|canto|discourse|sermon|act|scene|volume|preface|introduction|conclusion|appendix|"
                   r"chapitre|livre|partie|lettre|préface|kapitel|abschnitt|buch|theil|teil|hauptstück|vorrede|einleitung|capitulum|liber|caput|capitolo|libro)\b[^a-z]{0,3}.{0,90}$", re.I)
_LEVELS = {"book", "chapter", "section", "subsection", "subchapter", "poem", "letter", "epistle", "verse", "act", "scene", "epigram", "entry", "number", "aphorism",
           "sentence", "bekker_page", "fragment", "paragraph", "speech", "exordium", "page", "topic", "tetralogy", "part", "satire", "actio", "oath", "textpart", "line",
           "chaper", "secton", "work", "commentary-section", "card", "praeface", "preface"}
_DROP = {"teiHeader", "note", "rdg", "sic", "orig", "abbr", "fw", "figDesc", "ThML.head", "castList", "index", "head_note"}


class Unit:
    """One piece of a text: where it stands (path), what it is ('' passage, h heading, s speaker, n note) and its words."""
    __slots__ = ("path", "kind", "text")

    def __init__(self, path, text, kind=""):
        self.path, self.text, self.kind = tuple(path), text, kind


class Titles(dict):
    """The names of chapters by path, in `kinds` what the last level of a path is, such as book or chapter,
    if the file tells it, and in `pages` the names of pages that were cut into chapters of their own."""

    def __init__(self, *a):
        super().__init__(*a)
        self.kinds = {}
        self.pages = {}


def squeeze(s: str) -> str:
    return re.sub(r"\s+", " ", _MARKS.sub("", s)).strip()


def words(s: str) -> int:
    """Words, and for scripts without spaces two characters as one word."""
    cjk = len(re.findall(r"[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff]", s))
    return cjk // 2 if cjk > len(s) / 3 else len(s.split())


def pieces(text: str) -> list[str]:
    """Cut a very long passage at the ends of sentences. Joined again, the pieces hold the same words."""
    if len(text) <= LONG:
        return [text]
    out, cur, at = [], "", 0
    sep = "\n" if text.count("\n") > 3 else ""
    for part in (text.split("\n") if sep else [text[a:b] for a, b in _spans(text)]):
        if cur and len(cur) + len(part) > CUT:
            out.append(cur.strip())
            cur = ""
        cur += part + sep
    out.append(cur.strip())
    # A list of names or a scan without full stops: cut at spaces.
    return [x for p in out if p for x in ([p] if len(p) <= 2 * LONG else _hard(p))]


def _spans(text: str):
    at = 0
    for m in _END.finditer(text):
        if m.end() > at:
            yield at, m.end()
            at = m.end()
    if at < len(text):
        yield at, len(text)


def _hard(p: str) -> list[str]:
    out = []
    while len(p) > LONG:
        k = p.rfind(" ", 0, CUT)
        k = k if k > 0 else CUT
        out.append(p[:k].strip())
        p = p[k:].strip()
    return out + ([p] if p else [])


# --- readers: file -> (units, titles of chapters by path, what was left out) ---

def tei(path: pathlib.Path):
    """TEI, as Perseus and First1KGreek use it. Editors' notes are left out, and a variant reading where the main one is given."""
    from lxml import etree
    root = etree.parse(str(path), etree.XMLParser(recover=True, huge_tree=True, resolve_entities=False, no_network=True)).getroot()
    name = lambda e: etree.QName(e).localname if isinstance(e.tag, str) else ""  # noqa: E731
    levels = {(e.get("subtype") or e.get("type") or "").lower() for e in root.iter() if name(e).startswith("div") and e.get("n")}
    lined = sum(1 for e in root.iter() if name(e) == "l" and e.get("n")) > 3
    left, units, titles = collections.Counter(), [], Titles()
    parts: list[str] = []
    marks: dict[str, str] = {}
    buf: list[str] = []
    kinds: list[str] = []  # what each of `parts` is: book, chapter
    line = [None]  # number of the verse line we are in
    count = [0]
    quoted = '"' in "".join(root.itertext())[:200000] or "“" in "".join(root.itertext())[:200000]

    def here():
        return tuple(parts) + tuple(marks[u] for u in ("book", "chapter", "section", "card") if u in marks)

    def flush(kind=""):
        t = squeeze("".join(buf))
        buf.clear()
        if t:
            what = tuple(kinds) + tuple(u for u in ("book", "chapter", "section", "card") if u in marks)
            for i, k in enumerate(what, 1):
                titles.kinds.setdefault(here()[:i], k)
            units.append(Unit(here() + ((line[0],) if line[0] and not kind else ()), t, kind))

    def walk(e):
        n = name(e)
        if not n:
            if isinstance(e, etree._Entity):
                c = html.unescape(e.text)
                buf.append("" if c.startswith("&") else c)
            return
        if n in _DROP or (n == "gap"):
            if n == "gap":
                buf.append(" […] ")
            else:
                left["notes"] += words("".join(e.itertext())) if n == "note" else 0
            return
        pushed = False
        if re.fullmatch(r"div\d?", n):
            flush()
            sub = (e.get("subtype") or e.get("type") or "").lower()
            if sub in _LEVELS and e.get("n") and not e.get("n").startswith("urn:"):
                parts.append(e.get("n").split("=")[-1] if "=" in e.get("n") else e.get("n"))
                kinds.append(sub)
                pushed = True
                count[0] = 0
                marks.clear()
            elif e.get("title"):  # ThML
                parts.append(e.get("title"))
                kinds.append("title")
                pushed = True
        elif n == "milestone":
            u = (e.get("unit") or "").lower()
            if u in ("chapter", "section", "book") and u not in levels and e.get("n"):
                flush()
                for lower in {"book": ("book", "chapter", "section"), "chapter": ("chapter", "section"), "section": ("section",)}[u]:
                    marks.pop(lower, None)
                marks[u] = e.get("n")
            elif u == "card" and not lined and "card" not in levels and e.get("n"):
                flush()
                marks["card"] = e.get("n")
            elif u in ("para", "paragraph"):
                flush()
        elif n in ("p", "lg", "sp", "ab", "head", "speaker", "stage", "item", "row", "label", "argument", "opener", "closer", "trailer") and not line[0]:
            flush()
        elif n == "l":
            flush()
            given = e.get("n")
            if given:
                line[0] = given
                count[0] = int(m[0]) if (m := re.match(r"\d+", given)) else count[0]
            elif lined:
                count[0] += e.get("part") not in ("M", "F")
                line[0] = str(count[0] or 1)
        if n == "q" and not quoted:
            buf.append("“")
        if e.text:
            buf.append(e.text)
        for c in e:
            walk(c)
            if c.tail:
                buf.append(c.tail)
        if n == "q" and not quoted:
            while buf and not buf[-1].strip():
                buf.pop()
            if buf:
                buf[-1] = buf[-1].rstrip()
            buf.append("” ")
        if n in ("head", "speaker"):
            if n == "head" and parts and not any(u.path[:len(parts)] == tuple(parts) and not u.kind for u in units[-3:]):
                titles.setdefault(tuple(parts), squeeze("".join(buf)))
            flush("h" if n == "head" else "s")
        elif n in ("p", "l", "ab", "item", "row", "stage", "label", "argument", "opener", "closer", "trailer") or re.fullmatch(r"div\d?", n):
            flush()
            if n == "l":
                line[0] = None
                if not lined:  # verse without numbers: a line break is kept by the assembler
                    if units and not units[-1].kind:
                        units[-1].kind = "l"
        if pushed:
            parts.pop()
            kinds.pop()
            marks.clear()

    sys.setrecursionlimit(20000)
    body = [b for b in root.iter() if name(b) in ("body", "ThML.body")]
    for b in [b for b in body if not any(name(a) in ("body",) for a in b.iterancestors())] or [root]:
        walk(b)
        flush()
    # Lines of verse without numbers become one passage a stanza.
    out: list[Unit] = []
    stanza = None
    for u in units:
        if u.kind == "l":
            u.kind = ""
            if stanza and stanza.path == u.path and stanza.text.count("\n") < 11:
                stanza.text += "\n" + u.text
                continue
            stanza = u
        else:
            stanza = None
        out.append(u)
    return out, titles, left


def bracketed(lines: list[str], inline: bool = False, restored: bool = False):
    """Lines that begin with their own number in brackets: [Genesis.1.1] text. With `restored`, brackets also hold words the
    editors filled in, such as [ꜥḥꜥ.n]: one word without a digit is text, not a number."""
    units, path, buf = [], (), []
    label = re.compile(r"^\[([^\[\]…]{1,120})\]\s?(.*)$")

    def flush():
        t = squeeze(" ".join(buf))
        if t:
            units.append(Unit(path, t))
        buf.clear()

    for raw in lines:
        line = raw.strip()
        m = label.match(line)
        if m and (re.search(r"\d", m[1]) or re.search(r"[A-Za-z]", m[1])) and not m[1].isspace() and _is_label(m[1]) and not (restored and re.fullmatch(r"[^\s\d]+", m[1])):
            flush()
            path = _path(m[1])
            line = m[2]
        if not line:
            flush()
            continue
        if inline:
            at = 0
            for k in re.finditer(r"\[(\d+\.[\w]+)\]", line):
                buf.append(line[at:k.start()])
                flush()
                path, at = _path(k[1]), k.end()
            line = line[at:]
        buf.append(line)
    flush()
    return units


def papyrus(units: list[Unit], one_text: bool):
    """Egyptian lines are numbered by column and line, 8,7. In a single text the words before the first number belong to the
    column that follows. In a collection of spells they are a spell of their own."""
    first = next((u.path for u in units if u.path), ())
    if one_text and len(first) > 1:
        for u in itertools.takewhile(lambda u: not u.path, units):
            u.path = first[:1]
    titles = {u.path[:1]: f"Column {u.path[0]}" for u in units if one_text and len(u.path) > 1 and re.fullmatch(r"\d+[a-z]?", u.path[0])}
    return units, titles, collections.Counter()


def _is_label(s: str) -> bool:
    return bool(re.search(r"(^|[.,: ])[\dIVXLC]+[a-z]?(-\d+)?[a-z]?$|\d|\.", s)) or s.count(" ") > 0


def _path(s: str) -> tuple[str, ...]:
    m = re.match(r"^((?:I|II|III|I-II|II-II)?\s?q\. \d+)\s?(.*)$", s)
    if m:
        return (m[1], m[2] or "pr.")
    return tuple(x.strip() for x in re.split(r"[.,:]", s) if x.strip())


def paragraphs(lines: list[str]) -> list[str]:
    """Join hard-wrapped lines. Lines that look like verse keep their breaks."""
    out, cur = [], []

    def close():
        if cur:
            verse = len(cur) > 1 and sum(len(x) for x in cur) / len(cur) < 62 and sum(x[:1].isupper() or not x[:1].isascii() or x[:1] in "'\"“‘(-" for x in cur) >= 0.85 * len(cur)
            out.append("\n".join(squeeze(x) for x in cur) if verse else squeeze(re.sub(r"(?<=[a-zà-ÿ])-\n(?=[a-zà-ÿ])", "", "\n".join(cur))))
            cur.clear()

    for line in lines:
        if line.strip():
            cur.append(line.strip())
        else:
            close()
    close()
    return [p for p in out if p]


def rejoin(paras: list[str]) -> list[str]:
    """Scans and web pages often break a sentence over several paragraphs. Put it together again."""
    if len(paras) < 20:
        return paras
    broken = sum(not _STOPS.search(a) and len(a) > 35 and "\n" not in a for a in paras)
    if broken < 0.3 * len(paras):
        return paras
    out: list[str] = []
    for p in paras:
        prev = out[-1] if out else ""
        if prev and "\n" not in prev and not _STOPS.search(prev) and not _HEAD.match(p) and not p.startswith("## ") and not prev.startswith("## ") and (len(prev) > 45 or p[:1].islower()) and len(prev) < 4000:
            out[-1] = prev[:-1] + p if re.search(r"[a-zà-ÿ]-$", prev) and p[:1].islower() else f"{prev} {p}"
        elif prev and p[:1] in ",.;:)" and len(prev) < 4000:
            out[-1] = prev + ("" if p[:1] in ",.;:)" else " ") + p
        else:
            out.append(p)
    return out


_NUM = re.compile(r"^\[?(?:(\d{1,3})[:.])?(\d{1,4})[\].):]?[.]?\s+(?=\S)")


def numbered(lines: list[str]) -> dict[int, tuple[str, int]]:
    """Lines that begin a numbered verse: {line: (number, letters to skip)}. Only a run that counts up by one is believed."""
    both = {i: (f"{m[1]}.{m[2]}", m.end()) for i, x in enumerate(lines) if (m := re.match(r"^\{?(\d{1,3}):(\d{1,3})\}?[.)]?\s+(?=\S)", x))}
    if len(both) >= 5:  # chapter:verse on every line, as in Bibles
        return both
    found = [(i, int(m[2]), m[1], m.end()) for i, x in enumerate(lines) if (m := _NUM.match(x))]
    best: list = []
    run: list = []
    for f in found:
        if run and f[1] == run[-1][1] + 1:
            run.append(f)
        elif f[1] in (0, 1) or not run:
            if len(run) > len(best):
                best = run
            run = [f] if f[1] <= 2 else []
    if len(run) > len(best):
        best = run
    if len(best) < 3 or len(best) < 0.5 * len(found):
        return {}
    return {i: (f"{ch}.{n}" if ch else str(n), end) for i, n, ch, end in best}


def prose(lines: list[str], path: tuple, join: bool = False) -> list[Unit]:
    """Paragraphs, headings (## or a lone heading line), verse numbers where the text has them, and notes at the foot."""
    units, notes = [], False
    at = numbered(lines)
    split = len({x[0].split(".")[0] for x in at.values() if "." in x[0]}) > 1  # one page holds a whole book of the Bible
    block: list[str] = []
    ref: list[str | None] = [None]

    def close():
        paras = paragraphs(block)
        block.clear()
        for p in rejoin(paras) if join else paras:
            m = re.search(r"(?:\|\|?|//?)?\s*\b(\d{1,3}\.\d{1,3})\s*(?:\|\|?|//?)?$", p) if not ref[0] and not notes else None
            tail = m and trailing and m[1]
            number = ref[0] or tail or ""
            units.append(Unit(path + tuple(number.split(".") if split else [number] if number else []), p[:m.start()].rstrip() if tail else p, "n" if notes else ""))

    trailing = sum(bool(re.search(r"\s\d{1,3}\.\d{1,3}$", x)) for x in lines) >= 5
    for i, raw in enumerate(lines):
        line = raw.strip()
        if line.startswith("## "):
            close()
            ref[0] = None
            h = squeeze(line[3:])
            if h:
                notes = bool(re.fullmatch(r"(foot|end)?notes?:?", h, re.I))
                units.append(Unit(path, h, "h"))
            continue
        if re.fullmatch(r"-{2,} ?notes ?-{2,}", line):
            close()
            notes, ref[0] = True, None
            continue
        if i in at:
            close()
            ref[0], skip = at[i]
            line = raw[skip:].strip() if raw[:1] != " " else re.sub(_NUM, "", line, count=1)
        block.append(line)
    close()
    return units


def paged(text: str, drop_latin: bool = False):
    """Files with a header and one '@@@ PAGE id | title | address | kind' line a chapter (sacred-texts.com and our own downloads)."""
    head, *pages = re.split(r"^@@@ PAGE ", text, flags=re.M)
    left, units, titles = collections.Counter(), [], Titles()
    book = re.sub(r"^# ", "", head.split("\n", 1)[0]).strip()
    seen = collections.Counter()
    for p in pages:
        top, _, body = p.partition("\n")
        bits = [squeeze(b) for b in top.split(" | ")]
        key, title, kind = bits[0], bits[1] if len(bits) > 2 else bits[0], bits[-1] if len(bits) > 2 else "text"
        n = words(body)
        if kind in ("frontmatter", "reference") and (kind == "reference" or SKIPPED.search(title) or n < 40 or re.search(r"\bindex$", title)):
            left["contents, indexes and title pages"] += n
            continue
        seen[key] += 1
        if seen[key] > 1:
            key = f"{key}~{seen[key]}"
        lines = []
        for x in body.split("\n"):
            x = _MARKS.sub("", x)
            y = _PAGE_NO.sub(" ", x)
            left["page numbers"] += (y != x)
            if _LONE_PAGE.match(y.strip()):
                left["page numbers"] += 1
                continue
            lines.append(y)
        tabbed = [x for x in lines if "\t" in x]
        if len(tabbed) > 0.6 * sum(bool(x.strip()) for x in lines):  # id <tab> text
            for x in tabbed:
                ref, _, t = x.partition("\t")
                where, _, ref = ref.strip().rpartition(":")
                if where and where != key and (m := re.search(r"\d+$", where)):  # several poems on one page
                    ref = ref if ref.startswith("0") else f"{m[0]}:{ref}"
                if squeeze(t):
                    units.append(Unit((key, ref), re.sub(r" / ", "\n", squeeze(t)), "h" if re.match(r"0(\.|$)", ref) else ""))
        elif sum(bool(re.search(r"[\u3400-\u9fff]", x)) for x in lines) > 0.5 * sum(bool(x.strip()) for x in lines):
            units += chinese(lines, (key,))
        else:
            us = prose(lines, (key,))
            if (len(pages) == 1 or n > 15000) and all(len(u.path) == 1 for u in us):
                by_heading(us, key, titles)
            if drop_latin:
                keep = [u for u in us if u.kind == "h" or len(re.findall(r"[A-Za-zĀ-ſḀ-ỿ]", u.text)) < 0.5 * len(re.findall(r"[^\W\d_]", u.text))]
                left["transliteration"] += sum(words(u.text) for u in us) - sum(words(u.text) for u in keep)
                us = keep
            units += us
        if (key,) not in {u.path[:1] for u in units[-1:]} and any(p[0].startswith(f"{key}~") for p in titles):
            titles.pages[(key,)] = title[len(book):].lstrip(" :-") if title.startswith(book) else title
            continue
        t = title[len(book):].lstrip(" :-") if title.startswith(book) and len(title) > len(book) + 2 else title
        t = re.sub(r"^(.+?): \1", r"\1", t)
        if t == key.split("~")[0]:  # no title but a code: take the heading nearest the text
            heads = [u.text for u in itertools.takewhile(lambda u: u.kind == "h", (u for u in units if u.path[0] == key))]
            t = heads[-1] if heads else t if re.search(r"\s|[^\x00-\x7f]", t) else ""
        top = next((u for u in units if u.path[0] == key), None)  # or a short first line, such as 16a. The Healing Of The Morrigan
        if not t and top and 3 < len(top.text) < 90 and re.search(r"[A-Za-z]{3}", top.text) and not re.search(r"[.,;:?!]$|\n|copyright", top.text, re.I):
            titles.pages[(key,)] = top.text
        titles[(key,)] = t
    return units, titles, left


def by_heading(units: list[Unit], key: str, titles: dict) -> None:
    """A long page without numbers: each heading that has text under it begins a chapter."""
    starts, prev = [], None
    for i, u in enumerate(units):
        if u.kind == "h" and (prev is None or prev.kind != "h"):
            starts.append(i)
        prev = u
    if len(starts) < 3:
        return
    k, part = 0, (key,)
    here = 0
    for i, u in enumerate(units):
        if i in starts and (k == 0 or here > 40):
            k, here = k + 1, 0
            part = (f"{key}~{k}",)
            titles[part] = u.text if len(u.text) < 160 else ""
        elif u.kind == "h" and here == 0 and k and len(titles.get(part, "")) + len(u.text) < 120:
            titles[part] = f"{titles[part]}. {u.text}".lstrip(". ")
        elif not u.kind:
            here += words(u.text)
        u.path = part if k else (key,)


def chinese(lines: list[str], path: tuple) -> list[Unit]:
    """Phrases stand on lines of their own; an empty line ends a paragraph. Written Chinese has no spaces between them."""
    units, cur, ref = [], [], [None]

    def close():
        if cur:
            units.append(Unit(path + ((ref[0],) if ref[0] else ()), squeeze("".join(cur))))
            cur.clear()

    for x in lines:
        x = x.strip()
        if x.startswith("## "):
            close()
            ref[0] = None
            units.append(Unit(path, squeeze(x[3:]), "h"))
        elif not x:
            close()
        else:
            m = re.match(r"^(\d+(?:\.\d+)+)\s*(.*)$", x)
            if m:
                close()
                ref[0], x = m[1], m[2]
            cur.append(x)
    close()
    return units


def openiti(text: str):
    text = re.sub(r"(?s)^.*?#META#Header#End#", "", text)
    units, titles, path, n, last = [], {}, ("1",), 1, [None]
    left = collections.Counter({"page numbers": len(re.findall(r"PageV\w+P\w+", text))})
    text = re.sub(r"\bms[A-Z]?\d+\b|PageV\w+P\w+|@\w+@|~:\w+:", " ", text)
    text = re.sub(r"\n~~", " ", text).replace("%~%", " / ")
    for x in text.split("\n"):
        x = x.strip()
        m = re.match(r"^### (\|+|\$+[A-Z_]*\$*|[|$A-Z_]+)\s*(.*)$", x)
        if m:
            t = squeeze(m[2])
            if not re.search(r"[^\W\d_]", t):
                continue
            if "|" in m[1] and t:
                if any(u.path[:1] == path and not u.kind for u in units[-1:]):
                    n += 1
                    path = (str(n),)
                units.append(Unit(path, t, "h"))
                titles.setdefault(path, t)
                last[0] = None
            elif t:
                units.append(Unit(path, t))
            continue
        x = squeeze(re.sub(r"^#+\s*", "", x))
        if not re.search(r"[^\W_]", x):
            continue
        if x.startswith("|"):
            t = x.strip("| ")
            if units and not units[-1].kind:
                n += 1
                path = (str(n),)
            units.append(Unit(path, t, "h"))
            titles.setdefault(path, t)
            continue
        k = re.match(r"^[(\[]?(\d{1,5})[)\]]?\s*-?\s+(.*)$", x)
        ref = k[1] if k and (last[0] is None or 0 < int(k[1]) - last[0] < 30) else None
        if ref:
            last[0] = int(ref)
        units.append(Unit(path + ((ref,) if ref else ()), k[2] if ref else x))
    return units, titles, left


def gretil(text: str):
    text = re.split(r"^={20,}$", text, maxsplit=1, flags=re.M)[-1]
    units, titles, cur, path = [], {}, [], ("1",)
    ref = re.compile(r"\s*(?://|\|\|)\s*([A-Za-zĀ-ſḀ-ỿ]*[_ ]?)(\d+(?:[.,]\d+)*)[a-z*]*\s*(?://|\|\|)?\s*$")
    for x in text.split("\n"):
        x = x.strip()
        m = re.match(r"^(START|END) (.+)$", x)
        if m:
            if cur:
                units.append(Unit(path, "\n".join(cur)))
                cur = []
            if m[1] == "START":
                path = (squeeze(m[2]),)
            continue
        if not x:
            continue
        m = ref.search(x)
        cur.append(squeeze(x[:m.start()] if m else x))
        if m:
            num = re.split(r"[.,]", m[2])
            full = path if path != ("1",) else (("1",) if len(num) == 1 else tuple(num[:-1]))
            units.append(Unit(full + (num[-1],), "\n".join(c for c in cur if c)))
            cur = []
        elif not re.search(r"(?<!/)/$", x):  # a single stroke ends half a verse
            units.append(Unit(path, "\n".join(c for c in cur if c)))
            cur = []
    if cur:
        units.append(Unit(path, "\n".join(cur)))
    return units, titles, collections.Counter()


def couplets(text: str):
    """Persian verse: headings, then one half-line a line."""
    units, titles, path, n, k, half = [], {}, ("1",), 0, 0, []
    for x in [*text.split("\n"), "## "]:
        x = squeeze(x)
        if x.startswith("##") or (half and len(half) == 2):
            if half:
                k += 1
                units.append(Unit((*path, str(k)), "\n".join(half)))
                half = []
        if x.startswith("##"):
            n, k = n + 1, 0
            path = (str(n),)
            t = x.lstrip("# ")
            if t:
                titles[path] = t
                units.append(Unit(path, t, "h"))
        elif x and not x.startswith("# "):
            half.append(x)
    return units, titles, collections.Counter()


def web(path: pathlib.Path):
    from lxml import html as lx
    root = lx.fromstring(path.read_text(encoding="utf-8", errors="replace"))
    for br in root.iter("br"):
        br.tail = "\n\n" + (br.tail or "")
    lines = []
    for e in root.iter():
        if e.tag in ("h1", "h2", "h3", "h4", "p", "div", "li"):
            e.text = ("\n\n## " if e.tag[0] == "h" else "\n\n") + (e.text or "")
            e.tail = "\n\n" + (e.tail or "")
    lines = root.text_content().split("\n")
    return plain("\n".join(lines))


def printed(text: str) -> str:
    """The text of a PDF: lines repeated on page after page are dropped, and a short last line ends a paragraph."""
    lines = [squeeze(x) for x in text.replace("\f", "\n").split("\n")]
    often = {x for x, n in collections.Counter(lines).items() if n > 15 and len(x) > 8}
    lines = [x for x in lines if x not in often and not re.match(r"^(PLL v\d|https?://\S+$|\[?\d+\]?$)", x)]
    full = sorted(len(x) for x in lines if x)
    width = full[len(full) * 3 // 4] if full else 0
    out = []
    for x in lines:
        if x:  # an empty line in a PDF is often only the foot of a page
            out.append(x)
            if len(x) < 0.75 * width and _STOPS.search(x) or len(x) < 0.5 * width and (x.isupper() or _HEAD.match(x)):
                out.append("")
        elif out and _STOPS.search(out[-1] or "."):
            out.append("")
    return "\n".join(out)


def plain(text: str):
    """Text without marks of its own: Project Gutenberg, web pages and scans. A lone heading line begins a chapter."""
    left = collections.Counter()
    total = words(text)
    text = re.sub(r"(?s)\A.*?\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", "", text)
    text = re.sub(r"(?s)\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*\Z|End of (?:the )?Project Gutenberg(?:'s)? .*\Z", "", text)
    m = re.search(r"^={20,}$", text[:3000], flags=re.M)
    if m:
        text = text[m.end():]
    left["licence pages"] = total - words(text)
    lines = []
    for x in _MARKS.sub("", text.replace("\r", "").replace("\f", "\n")).split("\n"):
        y = _PAGE_NO.sub(" ", x)
        left["page numbers"] += y != x
        if _LONE_PAGE.match(y.strip()) or re.fullmatch(r"\s*\d{1,4}\s*", y):
            left["page numbers"] += 1
            continue
        lines.append(y)
    full = [x for x in lines if x.strip()]
    if full and len(lines) - len(full) < 0.03 * len(full):  # no empty lines: every line stands for itself
        lines = [y for x in lines for y in (x, "")]
    paras = rejoin(paragraphs(lines))
    marked = sum(p.startswith("## ") for p in paras) >= 2
    named = [bool(_HEAD.match(p)) and len(p) < 110 and not re.search(r"[,;]$", p) for p in paras]
    capitals = [4 <= len(p) < 80 and p.isupper() and len(re.findall(r"[^\W\d_]", p)) > 3 and "|" not in p for p in paras]
    if not marked and words(text) > 15000 * max(1, sum(named)) and 3 <= sum(capitals) < 400:
        named = [a or b for a, b in zip(named, capitals)]
    units, titles, path, n = [], {}, ("1",), 1
    for i, p in enumerate(paras):
        head = p.startswith("## ") if marked else named[i]
        if head:
            t = squeeze(p.removeprefix("## "))
            if units and not units[-1].kind:
                n += 1
                path = (str(n),)
            titles[path] = f"{titles[path]}. {t}" if path in titles and len(titles[path]) < 60 else titles.get(path, t)
            units.append(Unit(path, t, "h"))
        else:
            units.append(Unit(path, p))
    # A table of contents reads like many chapters of a line or two. Put those back into the chapter before.
    size = collections.Counter()
    for u in units:
        if not u.kind:
            size[u.path] += words(u.text)
    keep, now = {}, None
    for u in units:
        if u.path not in keep:
            if now is None or size[u.path] >= 60:
                now = u.path
            keep[u.path] = now
        u.path = keep[u.path]
    return units, {p: t for p, t in titles.items() if keep.get(p) == p}, left


ORDER = ("gen exo lev num deu jos jdg rut sa1 sa2 kg1 kg2 ch1 ch2 ezr neh est job psa pro ecc sol isa jer lam eze dan hos joe amo oba jon mic nah hab zep hag zac mal "
         "es1 es2 tob jdt aes wis sir bar lje aza sus bel man ma1 ma2 ma3 ma4 mat mar luk joh act rom co1 co2 gal eph phi col th1 th2 ti1 ti2 tit plm phm heb jam pe1 pe2 jo1 jo2 jo3 jde jud rev").split()


def read(row: dict, root: pathlib.Path):
    """The units of one text, by the format of its collection."""
    path, col = root / row["file"], row["collection"]
    if path.suffix == ".pdf":
        path = path.with_name(path.name + ".txt")
        return plain(printed(path.read_text(encoding="utf-8", errors="replace")))
    if path.suffix == ".xml":
        return tei(path)
    if path.suffix == ".html":
        return web(path)
    text = path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n")
    if "@@@ PAGE " in text:
        units, titles, left = paged(text, row["id"] in {"bib/tan", "isl/uq", "hin/mbs", "hin/rvsan"})
        if row["id"].startswith("bib/"):  # the files hold the books by the letter
            place = {b: i for i, b in enumerate(ORDER)}
            units.sort(key=lambda u: (place.get(u.path[0][:3], 99), u.path[0]) if re.fullmatch(r"[a-z][a-z0-9]{2}\d{3}", u.path[0]) else (-1, ""))
        return units, titles, left
    if text.startswith("######OpenITI#"):
        return openiti(text)
    if col == "gretil":
        return gretil(text)
    if col == "ganjoor":
        return couplets(text)
    if re.search(r"(?m)^={20,}$", text[:3000]):
        body = re.split(r"(?m)^={20,}$", text, maxsplit=1)[1]
    else:
        body = text
    lines = _MARKS.sub("", body).split("\n")
    full = [x for x in lines if x.strip()]
    labelled = sum(bool(re.match(r"^\[[^\[\]…]{1,120}\]", x.strip())) for x in full)
    if col in {"sefaria", "sefaria-kabbalah", "mishnah-english", "pseudepigrapha", "opengreekandlatin", "perseus-norse", "corpusthomisticum", "copticscriptorium"} and labelled:
        return bracketed(lines, col == "pseudepigrapha"), {}, collections.Counter()
    if col == "egyptian" and labelled:
        return papyrus(bracketed(lines, restored=True), row["id"].startswith("egyptian/Egyptian literature/"))
    if labelled > 0.5 * len(full):
        return bracketed(lines), {}, collections.Counter()
    return plain(text)


# --- units -> chapters and passages ---

def assemble(units: list[Unit], titles: dict, force: int | None = None) -> tuple[list[tuple], list[tuple], int]:
    """[(n, key, title, passages)], [(chapter, n, kind, ref, text)], levels in a chapter's key. The last level of numbering is
    the passage, unless its parts are long; chapters of a few lines are joined into the level above. `force` sets the level."""
    size = collections.Counter()
    for u in units:
        if not u.kind:
            size[u.path] += words(u.text)
    deep = max((len(p) for p in size), default=0)
    lines = sum(1 for p in size if len(p) == deep)
    ends = [w for p, w in size.items() if len(p) == deep]
    small = bool(ends) and sum(ends) / len(ends) <= SMALL and lines > 1
    level = max(0, deep - 1) if small else deep
    while level > 1 and sum(size.values()) / len({p[:level] for p in size}) < 250:
        level -= 1
    if force is not None:
        level = min(force, deep)
    chapters, rows, at = [], [], {}
    for u in units:
        key = u.path[:level]
        if key not in at:
            at[key] = len(chapters) + 1
            chapters.append([len(chapters) + 1, ".".join(key), titles.get(key) or "", 0])
        c = chapters[at[key] - 1]
        texts = [x for x in pieces(u.text) if x]
        for t in texts:
            rows.append((c[0], u.kind, ".".join(u.path[level:]) if not u.kind else "", t))
            c[3] += not u.kind
        if u.kind == "h" and not c[2] and len(u.text) < 160:
            c[2] = u.text
    # Chapters that hold only a heading belong to the one that follows.
    order, out, n, last = [], [], 0, None
    rows.sort(key=lambda r: r[0])
    moved, wait = {}, []
    for c in chapters:
        if c[3]:
            n += 1
            for w in wait:
                moved[w] = n
            wait = []
            moved[c[0]] = n
            order.append((n, c[1], c[2], c[3]))
        else:
            wait.append(c[0])
    for w in wait:
        moved[w] = n
    k = collections.Counter()
    for c, kind, ref, t in rows:
        c = moved[c]
        if not c:
            continue
        k[c] += 1
        out.append((c, k[c], kind, ref, t))
    return order, out, level


def bible(units: list[Unit], titles: dict) -> None:
    """Some Bibles have a page for a book (gen) and others one for a chapter (gen001). One form, so that they stand side by side."""
    for u in units:
        chapter, *verse = ".".join(u.path[1:]).split(".")
        if chapter.isdigit() and re.fullmatch(r"[a-z]{2}[a-z0-9]", u.path[0]):
            page = f"{u.path[0]}{int(chapter):03}"
            if u.path[:1] in titles:
                titles.setdefault((page,), f"{titles[u.path[:1]]} {chapter}")
            u.path = (page, *verse)


def one(args):
    row, root, force = args
    try:
        units, titles, left = read(row, pathlib.Path(root))
        if row["id"].startswith("bib/"):
            bible(units, titles)
        chapters, rows, level = assemble(units, titles, force)
        kinds = getattr(titles, "kinds", {})
        paths = {".".join(p): p for p in kinds}
        names = part_names.all_names(row["id"], chapters, titles, kinds, row.get("part_titles"), lambda k: paths.get(k) or tuple(k.split(".")))
        chapters = [(n, key, name, count) for (n, key, _, count), name in zip(chapters, names)]
        return row["id"], chapters, rows, dict(left), "", level
    except Exception as e:  # noqa: BLE001 - one bad file must not stop thousands; it is reported
        return row["id"], [], [], {}, f"{type(e).__name__}: {e}", 0


# --- the database ---

def choose(index: list[dict], cfg: dict) -> tuple[list[dict], dict[str, str]]:
    """The rows to load, and why each of the others is left out."""
    import fnmatch
    out, why = [], {}
    here = cfg.get("already") or []
    for r in index:
        if r["kind"] == "Not a text":
            why[r["id"]] = "not a text"
        elif any(fnmatch.fnmatchcase(r["id"], p) for p in here):
            why[r["id"]] = "already on the site"
        elif r["state"] not in corpus.USABLE or r["kind"].startswith("Modern summary"):
            why[r["id"]] = r["state"]
        elif pathlib.PurePath(r["file"]).suffix == ".tsv":
            why[r["id"]] = "a table, not a text"
        else:
            out.append(r)
    return out, why


def originals(rows: list[dict], meta: dict) -> list[tuple[str, str, int]]:
    """(original, translation, 1 if it covers only part), from the places the index names."""
    by_file = collections.defaultdict(list)
    for r in rows:
        by_file[r["file"]].append(r["id"])
    out = []
    for r in rows:
        where = r["original_location"]
        if r["kind"] in corpus.TRANSLATED and where:
            for f in [where] if where in by_file else where.split("; "):
                out += [(o, r["id"], int(r["have_original"].startswith("Partly"))) for o in by_file.get(f.strip(), []) if o != r["id"] and meta[o]["kind"] not in corpus.TRANSLATED]
    return out


def name_all(rows: list[dict], ids: dict[str, int]) -> dict[str, tuple[str, str, str]]:
    """id -> (address, id, title). An address two texts would share, or one cut short, ends in the text's number, so that it stays
    the same in every build. Files that hold a book's chapters all carry the book's title: they get their own name after it."""
    base = {r["id"]: slug(r["id"]) for r in rows}
    alike = lambda r: (corpus._title(r), r["author_translator"], r["language"])  # noqa: E731
    used, titles, out = collections.Counter(base.values()), collections.Counter(map(alike, rows)), {}
    for r in rows:
        i, title, last = r["id"], corpus._title(r), r["id"].rsplit("/", 1)[-1]
        address = base[i] if base[i] and used[base[i]] == 1 and len(base[i]) < 79 else f"{base[i][:70]}-{ids[i]}".strip("-")
        out[i] = (address, i, f"{title}, {last}" if titles[alike(r)] > 1 and " " in last and last not in title else title)
    return out


def language(row: dict) -> tuple[str, str, str]:
    name = row["language"] or "Unknown"
    code = CODES.get(name) or CODES.get(re.split(r" in |[,;(]", name)[0].strip(), "")
    if "Latin letters" in name:
        code = f"{code}-Latn" if code else ""
    if re.search(r"latin", row["script"], re.I) and code in RTL | {"sa", "pi", "egy"}:
        code += "-Latn"
    return name, code or "und", "rtl" if code in RTL else "ltr"


def _sql(v) -> str:
    return "NULL" if v is None else str(v) if isinstance(v, int) else "'" + v.replace("'", "''") + "'"


def dump(db: sqlite3.Connection, out: pathlib.Path, limit: int, only: set[int] | None = None) -> list[pathlib.Path]:
    """Load files of at most `limit` bytes. Each text's old rows go first, so a file can be loaded twice."""
    for old in out.glob("load-*.sql"):
        old.unlink()
    files, f, size = [], None, 0

    def write(s: str):
        nonlocal f, size
        if f is None or size > limit:
            if f:
                f.close()
            files.append(out / f"load-{len(files) + 1:03}.sql")
            f, size = files[-1].open("w", encoding="utf-8"), 0
        f.write(s + "\n")
        size += len(s.encode()) + 1

    def insert(table: str, rows):
        batch, n = [], 0
        for r in rows:
            s = "(" + ",".join(map(_sql, r)) + ")"
            k = len(s.encode()) + 2
            if batch and n + k > MAX_STATEMENT:
                write(f"INSERT OR REPLACE INTO {table} VALUES\n" + ",\n".join(batch) + ";")
                batch, n = [], 0
            batch.append(s)
            n += k
        if batch:
            write(f"INSERT OR REPLACE INTO {table} VALUES\n" + ",\n".join(batch) + ";")

    ids = [i for (i,) in db.execute("SELECT id FROM texts ORDER BY id") if only is None or i in only]
    if only is None:
        write(SCHEMA.read_text(encoding="utf-8"))
    for i in ids:
        if only is not None:
            write(f"DELETE FROM passages WHERE id BETWEEN {i * TEXT} AND {(i + 1) * TEXT - 1};\nDELETE FROM chapters WHERE text = {i};\nDELETE FROM links WHERE translation = {i} OR original = {i};\nDELETE FROM within WHERE book = {i} OR original = {i};\nDELETE FROM places WHERE text = {i};")
        insert("chapters", db.execute("SELECT * FROM chapters WHERE text = ?", (i,)))
        insert("passages", db.execute("SELECT * FROM passages WHERE id BETWEEN ? AND ?", (i * TEXT, (i + 1) * TEXT - 1)))
    insert("texts", (r for r in db.execute("SELECT * FROM texts ORDER BY id") if only is None or r[0] in only))
    insert("links", (r for r in db.execute("SELECT * FROM links") if only is None or r[0] in only or r[1] in only))
    insert("within", (r for r in db.execute("SELECT * FROM within") if only is None or r[0] in only or r[1] in only))
    insert("places", (r for r in db.execute("SELECT * FROM places") if only is None or r[2] in only))
    insert("recordings", (r for r in db.execute("SELECT * FROM recordings") if only is None or r[0] in only))
    insert("about", db.execute("SELECT * FROM about"))
    if f:
        f.close()
    return files


def read_aloud(db: sqlite3.Connection, recorded: dict, ids: dict[str, int]) -> None:
    """Give a text's chapters their recordings, by the chapter's key. Refused if a file has no chapter. A list whose rows name their text can serve many."""
    for name, r in recorded.items():
        by: dict[str, list[dict]] = {}
        for x in recordings.read(r):
            by.setdefault(x.get("text") or name, []).append(x)
        for tid, rows in by.items():
            at = dict(db.execute("SELECT key, n FROM chapters WHERE text = ?", (ids.get(tid),)))
            if at and (lost := [x["file"] for x in rows if x["key"] not in at]):
                raise ValueError(f"{tid} has no chapter for {len(lost)} recordings, such as {lost[0]}")
            db.executemany("INSERT INTO recordings VALUES (?,?,?,?,?,?,?,?,?,?)", ((ids[tid], at[x["key"]], *recordings.sound(r, x)) for x in rows if at))


def build(cfg: dict, only: str | None = None, jobs: int = 4) -> dict:
    import fnmatch
    out = pathlib.Path(cfg["out_dir"])
    out.mkdir(parents=True, exist_ok=True)
    with open(cfg["index"], encoding="utf-8-sig", newline="") as f:
        index = list(csv.DictReader(f))
    rows, why = choose(index, cfg)
    if only:
        rows = [r for r in rows if fnmatch.fnmatchcase(r["id"], only)]
    root = pathlib.Path(cfg["root"])
    gone = [r["id"] for r in rows if not (root / r["file"]).exists() and not (root / (r["file"] + ".txt")).exists()]
    why |= {i: "file missing" for i in gone}
    rows = [r for r in rows if r["id"] not in set(gone)]
    keys: dict[str, tuple[str, str]] = {}
    corpus.read(cfg["corpus"], keys)
    # Numbers stay the same from one build to the next, because the live database uses them.
    ledger = pathlib.Path(cfg["ids"])
    ids = json.loads(ledger.read_text(encoding="utf-8")) if ledger.exists() else {}
    for r in rows:
        ids.setdefault(r["id"], max(ids.values(), default=0) + 1)
    ledger.write_text(json.dumps(ids, ensure_ascii=False, indent=0), encoding="utf-8")
    tmp = out / "texts.tmp"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.executescript("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;" + SCHEMA.read_text(encoding="utf-8"))
    meta, report, names, level = {r["id"]: r for r in rows}, [], name_all(rows, ids), {}
    for f in cfg.get("titles") or []:  # English titles for texts whose source names them in another language: id,title
        with open(f, encoding="utf-8", newline="") as h:
            names |= {x["id"]: (*names[x["id"]][:2], x["title"]) for x in csv.DictReader(h) if x["id"] in names}
    for f in cfg.get("part_titles") or []:  # names of parts given by hand: id,key,title
        with open(f, encoding="utf-8", newline="") as h:
            for x in csv.DictReader(h):
                if x["id"] in meta:
                    meta[x["id"]].setdefault("part_titles", {})[x["key"]] = x["title"]
    pairs = originals(rows, meta) + [(o, t, 0) for o, ts in (cfg.get("beside") or {}).items() for t in ts if o in meta and t in meta]
    first = {t: o for o, t, _ in reversed(pairs) if meta[o]["file"].endswith(".xml") and meta[t]["file"].endswith(".xml")}
    longest = lambda ids_: sorted(ids_, key=lambda i: -float(meta[i]["words"] or 0))  # noqa: E731  # keeps every core busy to the end

    def store(tid, chapters, passages, left, error, lv):
        r = meta[tid]
        level[tid] = lv
        n = sum(words(p[4]) for p in passages)
        report.append({"id": tid, "collection": r["collection"], "chapters": len(chapters), "passages": sum(not p[2] for p in passages), "words": n,
                       "index_words": int(float(r["words"] or 0)), "longest_chapter": max((c[3] for c in chapters), default=0), "numbered": sum(bool(p[3]) for p in passages), "left_out": left, "error": error})
        if error or not chapters:
            why[tid] = error or "no text found in the file"
            return
        if len(chapters) >= TEXT // CHAPTER or max(p[1] for p in passages) >= CHAPTER:
            raise ValueError(f"{tid} is too long for the numbering of passages")
        name, code, way = language(r)
        i = ids[tid]
        db.execute("INSERT INTO texts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (i, *names[tid], r["author_translator"], name, code, way, int(r["kind"] in corpus.TRANSLATED), n, len(chapters),
                   sum(not p[2] for p in passages), r["credit_line"], r["source"], r["state"] if r["state"] != "No problem found" else "", cfg["withhold"].get(r["can_publish"], ""), RIGHTS.get(r["can_publish"], "check")))
        db.executemany("INSERT INTO chapters VALUES (?,?,?,?,?)", ((i, *c) for c in chapters))
        db.executemany("INSERT INTO passages VALUES (?,?,?,?)", ((i * TEXT + c * CHAPTER + n, kind, ref, t) for c, n, kind, ref, t in passages))
        if tid in keys:
            db.execute("INSERT INTO places VALUES (?,?,?,1,?)", (*keys[tid], i, len(chapters)))
        for tradition, titles in (cfg.get("parts") or {}).get(tid, {}).items():  # one file that holds several books of the graph
            for prefix, key in titles.items():
                at = [c[0] for c in chapters if c[1].startswith(prefix)]
                if not at:
                    raise ValueError(f"{tid}: no chapter begins with {prefix}")
                db.execute("INSERT INTO places VALUES (?,?,?,?,?)", (tradition, key, i, min(at), max(at)))

    with multiprocessing.Pool(jobs) as pool:
        for wave in ([i for i in meta if i not in first], list(first)):  # a translation is cut at the same level as its original
            for got in pool.imap_unordered(one, [(meta[i], str(root), level.get(first.get(i))) for i in longest(wave)], chunksize=1):
                store(*got)
    have = {i for (i,) in db.execute("SELECT id FROM texts")}
    db.executemany("INSERT OR IGNORE INTO links VALUES (?,?,?)", ((ids[o], ids[t], partly) for o, t, partly in pairs if ids[o] in have and ids[t] in have))
    if cfg.get("within"):  # original,book,key: translations that are one chapter of a larger book
        with open(cfg["within"], encoding="utf-8", newline="") as h:
            for x in csv.DictReader(h):
                n = db.execute("SELECT n FROM chapters WHERE text = ? AND key = ?", (ids.get(x["book"]), x["key"])).fetchone()
                if n and ids.get(x["original"]) in have:
                    db.execute("INSERT INTO within VALUES (?,?,?)", (ids[x["original"]], ids[x["book"]], *n))
    read_aloud(db, cfg.get("recordings") or {}, ids)
    db.execute("INSERT INTO about VALUES ('left_out', ?)", (json.dumps(collections.Counter(why.values()).most_common(), ensure_ascii=False),))
    db.commit()
    total = {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("texts", "chapters", "passages", "links", "places")}
    db.close()
    tmp.replace(out / "texts.sqlite")
    (out / "report.json").write_text(json.dumps({"left_out": why, "texts": report}, ensure_ascii=False, indent=0), encoding="utf-8")
    return total | {"left_out": dict(collections.Counter(why.values()).most_common()), "bytes": (out / "texts.sqlite").stat().st_size}


def main(argv=None):
    import yaml
    ap = argparse.ArgumentParser(prog="python -m pipeline.texts", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("do", choices=("build", "dump"))
    ap.add_argument("--config", default="config/texts.yaml")
    ap.add_argument("--only", help="ids to build, as a pattern")
    ap.add_argument("--changed", nargs="*", help="dump: only these ids of the index")
    ap.add_argument("--megabytes", type=int, default=180, help="dump: size of one load file")
    a = ap.parse_args(argv)
    cfg = yaml.safe_load(pathlib.Path(a.config).read_text(encoding="utf-8"))
    if a.do == "build":
        print(json.dumps(build(cfg, a.only), indent=1, ensure_ascii=False))
        return
    out = pathlib.Path(cfg["out_dir"])
    ids = json.loads(pathlib.Path(cfg["ids"]).read_text(encoding="utf-8"))
    db = sqlite3.connect(out / "texts.sqlite")
    for f in dump(db, out, a.megabytes * 1_000_000, {ids[i] for i in a.changed} if a.changed else None):
        print(f, f"{f.stat().st_size:,}")


if __name__ == "__main__":
    main()
