"""Names people can read for the parts of a text, instead of the codes in its file (KR3c0004_001, fiwa04.2, ChUp 1,1.1).

A part's own name always comes first. Where the file gives none, the name says where the part stands: the kind of division if
the file tells it ("Book 2, chapter 34"), else "Part 3". Nothing is invented: a code that says nothing becomes the part's place.
Names given by hand, such as English ones for Chinese chapters, are in config/titles/parts-*.csv (id, key, title).
The key of a part never changes, because pairs of texts, recordings and the graph are matched by it.
"""
from __future__ import annotations

import html
import re

WHOLE = "The whole text"
_ROMAN = r"[IVXLC]+"
_NUMBER = rf"(?:\d+(?:bis|ter)?[a-z]{{0,2}}|\d+[A-Z]|{_ROMAN})(?:[-–—]\d+[a-z]?)?"
_WORDS = {"pr": "preface", "praef": "preface", "praefatio": "preface", "pref": "preface", "preface": "preface", "proem": "preface", "prol": "prologue", "prologus": "prologue",
          "prologue": "prologue", "ep": "epilogue", "epil": "epilogue", "epilogus": "epilogue", "front": "front matter", "cast": "characters", "subject": "subject",
          "argument": "summary", "arg": "summary", "scene": "scene", "toc": "list of chapters", "booksumm": "summary", "appendix": "appendix", "app": "appendix", "intro": "introduction",
          "introduction": "introduction", "title": "title", "explicit": "closing words", "index": "index", "epistula": "letter", "praescriptio": "opening", "frag": "fragment"}
_KINDS = {"textpart": "part", "bekker_page": "Bekker page", "card": "from line", "line": "line", "epistle": "letter", "actio": "action", "subsection": "part", "subchapter": "part", "title": ""}
_CHAPTERS = re.compile(r"^(mishnah-english|sefaria/(Mishnah|Midrash Rabbah|Minor Tractates))/")
_FRAGMENTS = re.compile(r"^opengreekandlatin/.*Fragmenta$")
_GRETIL = {"ChUp": ("chapter", "part", "verse"), "BrhUp": ("chapter", "part", "verse"), "PrUp": ("question", "verse")}
_SANSKRIT = {"ViPur": ("book", "chapter"), "ŚTr": ("hundred",)}  # else chapter, part
_LATIN = {"augustine/civ": "book", "augustine/trin": "book"}
_ARISTOTLE = {"priora": "Prior Analytics", "posteriora": "Posterior Analytics"}


def cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def step(kind: str, n: str) -> str:
    """One level of numbering in words: ('book', '2') -> 'book 2'."""
    word = _WORDS.get(n.lower().rstrip("."))
    if word:
        return word
    if m := re.fullmatch(r"(?:fr|frag)\.?\s?([A-Z][a-z]+)?\s?(\d+\w*)", n):  # frBob12: a fragment by its editor's number
        return f"fragment {m[2]}" + (f" ({m[1]})" if m[1] else "")
    if (m := re.fullmatch(r"([a-z]+)_(\d+)", n)) and m[1] in _WORDS:
        return f"{_WORDS[m[1]]} {m[2]}"
    n = re.sub(r"(?<=\d)_(?=\d)", "–", n)
    if m := re.fullmatch(r"(?:praef|pr)[._–]?(\d+\w*)", n):
        return f"preface {m[1]}"
    kind = _KINDS.get(kind, kind)
    if kind == "verse" and re.search(r"\d[-–]\d", n):
        kind = "verses"
    return f"{kind} {n}".strip()


def says(n: str) -> bool:
    """A level that is a number or a word we know, not a code."""
    return bool(re.fullmatch(_NUMBER, n) or re.fullmatch(r"\d+[_–]\d+", n) or (not re.search(r"\d", n) or re.fullmatch(r"(praef|pr|frag|fr)[A-Za-z]*[._]?\d+\w*|[a-z]+_\d+", n)) and step("", n) != n)


def join(kinds: tuple[str, ...], numbers: tuple[str, ...]) -> str:
    """('book', 'chapter'), ('2', '34') -> 'Book 2, chapter 34'. A level inside one of the same kind is called a part of it."""
    out, last = [], None
    for kind, n in zip(kinds, numbers):
        out.append(step(("section" if kind == "part" else "part") if kind == last else kind, n))
        last = kind
    return cap(", ".join(x for x in out if x))


def inside(parent: str, number: str) -> str:
    """Part of a page whose name is known."""
    return f"{parent.rstrip(' .,:;')}, {'section' if re.search(r'(^|, )[Pp]art [^,]{1,8}$', parent) else 'part'} {number}"


def tidy(title: str) -> str:
    """A name from a file, without what is left of a web page: tags, 'by Albert Barnes: ', a book named twice, a note's number."""
    t = html.unescape(re.sub(r"</?(i|b|u|em|strong|sup|sub|span|font|small|a|p|br|strike|head|cite)\b[^<>]{0,40}>", "", title, flags=re.I)).strip()
    t = re.sub(r"^(,\s[^:]{2,60}|by [A-Z][^:]{2,40}): (?=\S)", "", t)
    t = re.sub(r"(?:^|(?<=: ))([^:]{3,}): (?=\1)", "", t)  # Genesis: Genesis Chapter 38
    t = re.sub(r"(?<=\w)\[\d+\](?=\.?$)", "", t)
    if m := re.fullmatch(r"b[o]{2}k\.\s?(\d+)\.?", t, re.I):
        return f"Book {m[1]}"
    if m := re.fullmatch(r"chap\.\s?(\d+)\.?", t, re.I):
        return f"Chapter {m[1]}"
    return t


def nameless(title: str) -> bool:
    """A 'name' that is only a number or a code of the file."""
    t = title.strip()
    return (not re.search(r"\w", t) or bool(re.fullmatch(r"[\[\](){}\s\d.,:;–—-]+", t)) or bool(re.match(r"^\\\w+\\", t)) or bool(re.fullmatch(r"[a-z]\w*_\w+|[A-Z]s[a-z]+\d|part\._|chap\._\.|book\.\(\d+\)", t, re.I)))


def place(id_: str, key: tuple[str, ...], n: int, titles: dict | None = None, kinds: tuple[str, ...] = (), before: str = "", title: str = "") -> str:
    """The name of part number n, from its key. `titles` holds the names of pages by key, `kinds` what each level of the key is,
    `before` the name of the part before, and `title` a name that is only a number."""
    titles = titles or {}
    key = tuple(k.strip() for k in key if k.strip())
    col = id_.split("/")[0]
    number = re.sub(r"[\[\](){}\s]", "", title).strip(".:;,")
    number = number if re.fullmatch(r"[\d:.,–—-]+", number) else ""
    if not key:
        return "Opening" if n == 1 else f"Part {n}"
    text = ".".join(key).translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
    page, _, sub = text.partition(".")
    page, _, half = page.partition("~")
    web = len(col) <= 5 or col == "journals"  # sacred-texts.com: page.number, and page~number for a page cut at its headings
    if web:
        parent = tidy(titles.get((page,), ""))
        if col == "swd" and re.fullmatch(r"\d+-\d+", parent):
            parent = f"Paragraphs {parent}"
        parent = "" if nameless(parent) or parent == page or len(parent) > 200 else parent
        if number and not half:
            if col == "swd":
                return f"Paragraphs {number}"
            if id_ == "hin/vov":
                return f"Verses {number}"
            return f"{'Chapter' if col == 'fort' or id_.startswith('ame/') else 'Section'} {number}"
        if re.fullmatch(r"fn\d+", page):
            return f"Footnotes, part {page[2:]}" + (f", section {sub}" if sub else "")
        rest = number or sub
        if parent:
            return inside(parent, rest) if rest else parent
        return f"Section {number}" if number else f"Part {n}"
    if number:
        if "Catena Aurea on John" in id_:
            return f"John {number}"
        return f"Section {number}"
    if col == "suttacentral" and (m := re.fullmatch(r"[a-z]+(\d[\d.]*-\d+)", text)):
        return f"Discourses {m[1]}"
    if col == "sanskrit-corpus":
        m = re.match(r"^([^\W\d]+)\W+(.*)$", text)
        nums = re.findall(r"\d+", m[2]) if m else []
        if nums == ["0"]:
            return "Introduction"
        if nums:
            return join(_SANSKRIT.get(m[1], ("chapter", "part", "verse")), nums)
        return f"Part {n}"
    if col == "gretil":
        if m := re.match(r"^(ChUp|BrhUp|PrUp) (.+)$", text):
            nums = re.split(r"[,.]", m[2], maxsplit=2)
            return join(_GRETIL[m[1]], tuple(x.strip() for x in nums))
        if id_.endswith("/Bhagavata Purana") and len(key) == 2:
            return join(("book", "chapter"), tuple(x.lstrip("0") for x in key))
        if m := re.fullmatch(r"Parivarta (\d+)", text):
            return f"Chapter {m[1]} (Parivarta {m[1]})"
        return f"Part {text.replace(',', '.')}"
    if col == "corpusthomisticum":
        part = {"I": "First Part", "I-II": "First Part of the Second Part", "II-II": "Second Part of the Second Part", "III": "Third Part"}
        if m := re.match(r"^(I|I-II|II-II|III) (?:q\.\s?(\d+)|(pr))$", text):
            return f"{part[m[1]]}, question {m[2]}" if m[2] else f"{part[m[1]]}, prologue"
        return "Prologue"
    if col == "copticscriptorium":
        if m := re.search(r"_(book_(\d+)|Postscript)_part(\d+)$", text):
            return f"Book {m[2]}, part {m[3]}" if m[2] else f"Postscript, part {m[3]}"
    if col == "latinlibrary":
        if m := re.match(r"^(augustine/[a-z]+)(\d+)(.*)$", text):
            return cap(f"{_LATIN.get(m[1], 'part')} {m[2]}")
        if m := re.fullmatch(rf"({_ROMAN}) (\d+)", text):
            return f"Chapter {m[1]}, section {m[2]}"
        if re.fullmatch(_ROMAN, text):
            return f"Chapter {text}"
    if col.startswith("sefaria") or col == "mishnah-english":
        if re.fullmatch(r"\d+[ab]", key[0]):  # a leaf of the Talmud or the Tikkunei Zohar, front and back
            return f"Folio {key[0]}" + (f", {'.'.join(key[1:])}" if key[1:] else "")
        if re.fullmatch(r"[\d.]+", text):
            return f"{'Chapter' if _CHAPTERS.match(id_) and '.' not in text else 'Part'} {text}"
        if re.fullmatch(r"[A-Z ]+[IVX]*", key[0]) and key[0] != key[0].title():
            key = (re.sub(r"^PART\b", "Part", key[0]), *key[1:])
        word = "chapter" if "Guide for the Perplexed" in id_ else "section" if re.match(r"Part\b", key[0]) else "part"
        return cap(re.sub(r", (\d+[ab]?)(?=,|$)", rf", {word} \1", ", ".join(key), count=1))
    if key[0] in _ARISTOTLE:
        return f"{_ARISTOTLE[key[0]]}, " + ", ".join(f"{k} {x}" for k, x in zip(("book", "chapter"), key[1:]))
    if kinds and len(kinds) >= len(key):
        return join(kinds, key)
    if _FRAGMENTS.match(id_) and (m := re.fullmatch(r"(\d+[a-z]?(?:_\d+[a-z]?)?)(?: (N|Anm|Ν|n))?", text)):
        return f"Fragment {m[1].replace('_', '.')}" + (", note" if m[2] == "Anm" else "")
    if all(re.fullmatch(_NUMBER, k) for k in key):
        return f"Part {text}"
    if all(says(k) for k in key):
        return cap(", ".join(step("part", k) for k in key))
    if col in ("pseudepigrapha", "scholarship") and re.fullmatch(r"[A-Z][a-z' ]+", key[0]) and key[0] != "Document Body":
        return ", ".join(key) if len(key) == 1 else f"{key[0]}, part {'.'.join(key[1:])}"
    # A reference inside the words that was taken for a number of its own: these words go on from the part before.
    if before and col == "opengreekandlatin":
        first, _, times = before.partition(", continued")
        return f"{first}, continued" + (f" ({int(times.strip(' ()') or 1) + 1})" if ", continued" in before else "")
    return f"Part {n}"


def all_names(id_: str, chapters: list[tuple], titles: dict | None = None, kinds: dict | None = None, given: dict[str, str] | None = None, split=None) -> list[str]:
    """The names of a text's chapters [(n, key, title, ...)], in order. `split` cuts a key into its levels."""
    titles, kinds, given, out = titles or {}, kinds or {}, given or {}, []
    if not titles:
        titles = {(k,): t for _, k, t, *_ in chapters if t}
    pages = {**getattr(titles, "pages", {}), **{k: t for k, t in titles.items() if t}, **{(k,): t for k, t in given.items()}}
    for n, key, title, *_ in chapters:
        path = split(key) if split else tuple(key.split("."))
        if key in given:
            name = given[key]
        elif len(chapters) == 1 and (nameless(title) or title == key):
            name = WHOLE
        elif title and title != key and not nameless(tidy(title)):
            name = tidy(title)
        elif title and title == key and not id_.startswith("sanskrit-corpus/"):
            name = title
        elif n == 1 and key in ("", "1") and not title and len(chapters) > 1 and chapters[1][1] == "2" and chapters[1][2]:
            name = "Opening"  # what stands before the first heading
        else:
            name = place(id_, path, n, pages, tuple(kinds.get(path[:i + 1], "part") for i in range(len(path))) if any(path[:i + 1] in kinds for i in range(len(path))) else (),
                         out[-1] if out else "", "" if title == key else tidy(title))
        out.append(name)
    return out
