"""Older commentary, footnotes, cross-references and word lists for one book, read from data/ and placed on its verses.

read(cfg, folder, verses) returns rows for the site's tables. Each kind of file has its own small reader below. A note says how it
was placed: the source names the verse, or the verse was found from the words the note quotes. Nothing here asks a model.
"""
from __future__ import annotations

import csv
import functools
import html
import pathlib
import re
import unicodedata
from collections import Counter

ROMAN = {"i": 1, "v": 5, "x": 10, "l": 50, "c": 100}
BOOKS = {b.lower(): b for b in ("Gen Exod Lev Num Deut Josh Judg Ruth Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab "
                                "Zeph Hag Zech Mal Matt Mark Luke John Acts Rom Gal Eph Phil Col Titus Phlm Heb Jas Jude Rev").split()}
BOOKS |= {"ex": "Exod", "psalm": "Ps", "psa": "Ps", "ezech": "Ezek", "mat": "Matt", "tit": "Titus", "philip": "Phil", "philem": "Phlm", "james": "Jas", "apoc": "Rev",
          "sam": "Sam", "kings": "Kgs", "kgs": "Kgs", "chron": "Chr", "chr": "Chr", "cor": "Cor", "thess": "Thess", "tim": "Tim", "pet": "Pet", "is": "Isa", "eccles": "Eccl"}
NUMBERED = {"Sam", "Kgs", "Chr", "Cor", "Thess", "Tim", "Pet"}
CITED = re.compile(r"\b(?:([123]|I{1,3})\s+)?([A-Z][a-z]+)\.?\s+(\d{1,3}|[ivxlc]+)[.:]\s?(\d{1,3})(?:\s?[-–—]\s?(\d{1,3}))?")


def roman(s: str) -> int | None:
    s = s.lower()
    if s.isdigit():
        return int(s)
    if not s or set(s) - set(ROMAN):
        return None
    n = [ROMAN[c] for c in s]
    return sum(-a if a < b else a for a, b in zip(n, n[1:] + [0]))


def cited(text: str) -> list[tuple[str, str, int, int]]:
    """Bible passages a note names by chapter and verse: (shown as, book, chapter, verse), each once."""
    out = {}
    for num, name, c, a, b in CITED.findall(text):
        book, c = BOOKS.get(name.lower()), roman(c)
        n = {"I": 1, "II": 2, "III": 3}.get(num) or int(num or 0)
        if not book or not c or (book in NUMBERED) and n not in (1, 2) or n and book not in NUMBERED and book != "John":
            continue
        a, b = int(a), int(b or a)
        book = f"{n} {book}" if n else book
        out.setdefault((book, c, a), (f"{book} {c}:{a}" + (f"–{b}" if b > a else ""), book, c, a))
    return list(out.values())


def words(s: str) -> list[str]:
    return re.findall(r"[a-z]+", s.lower())


def grams(s: str, n: int) -> set[tuple]:
    w = words(s)
    return {tuple(w[i:i + n]) for i in range(len(w) - n + 1)}


def span(s) -> range:
    a, _, b = str(s).replace("–", "-").replace("—", "-").partition("-")
    return range(int(a), int(b or a) + 1)


def clean(s: str) -> str:
    """Running text of an XML or HTML fragment, one paragraph a line."""
    s = re.sub(r"<note.*?</note>|<head.*?</head>|<sup>.*?</sup>|<sub>.*?</sub>", " ", s, flags=re.S)
    s = re.sub(r"\u00ad\s*(<lb[^>]*/>)?\s*", "", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"</p>|(<br\s*/?>\s*){2,}", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    s = re.sub(r"[ \t\u00a0]+", " ", s)
    s = re.sub(r" ([,.;:?!)·])", r"\1", s)
    return "\n".join(x.strip() for x in s.split("\n") if x.strip())


def page(path: pathlib.Path) -> str:
    """Body of one page of the church fathers corpus, without its header, footnotes and page numbers."""
    t = re.split(r"\n={20,}\n", path.read_text(encoding="utf-8"), maxsplit=1)[1].split("==== FOOTNOTES ====")[0]
    t = re.sub(r"\{p\. \w+\} ?", "", t)
    t = re.sub(r"\( ?([^()]{1,60}?) ?\)", r"(\1)", t)
    return "\n".join(x.strip() for x in t.split("\n") if x.strip())


def note(section, title, verses, text, original="", voice="", how=""):
    return {"section": str(section), "title": title, "verses": sorted(set(verses)), "text": text.strip(), "original": original.strip(), "voice": voice, "how": how}


# Each reader yields notes in the order of the source. `known` holds the English wording of every verse of the chapter.

def read_origen(src, folder, chapter, known):
    if chapter != 1:
        return
    raw = (folder / src["original"]).read_text(encoding="utf-8")
    books = re.split(r'<div type="textpart" subtype="book" n="(\w+)">', raw)
    greek = dict(zip(books[1::2], books[2::2]))
    for b, places in src["verses"].items():
        parts = re.split(r'<milestone unit="altref" n="(\d+)"/>', greek[str(b)])
        have = {int(n): clean(t) for n, t in zip(parts[1::2], parts[2::2])}
        first_file, first_chapter = src["files"][b]
        for chapters, verses in places.items():
            for c in span(chapters):
                t = page(folder / src["english"] / f"{first_file + c - first_chapter:07d}.txt").split("\n")
                t = [x for x in t if not re.fullmatch(r"(\w+ Book|Book \w+)\.", x)]
                m = re.match(r"(\d+)\. (.*)", t[0])
                if m and len(t) == 1:  # one page has its title and text run together
                    title, _, rest = m[2].partition(".” ")
                    t, m = [t[0], rest], re.match(r"(\d+)\. (.*)", f"{m[1]}. {title}.”")
                if not m or int(m[1]) != c:
                    raise ValueError(f"Origen {b}.{c}: the page starts with {t[0][:60]!r}")
                # a chapter's Greek is only shown where the edition marks both its start and the next chapter's
                g = have.get(c, "") if c + 1 in have or c == max(have) and c != 42 else ""
                yield note(f"{b}.{c}", m[2].rstrip("."), span(verses), "\n".join(t[1:]), g)


def read_fragments(src, folder, chapter, known):
    raw = (folder / src["original"]).read_text(encoding="utf-8")
    for k, m in enumerate(re.finditer(r'<div type="textpart" subtype="fragment" n="(\w+)">(.*?)</div>', raw, re.S), start=1):
        h = re.search(r"<head>\D*(\d+), ?(\d+)", m[2])
        if h and int(h[1]) == chapter and int(h[2]) in known:  # one names a verse that does not exist
            yield note(k, f"Fragment {k}", [int(h[2])], "", clean(m[2]))


def read_augustine(src, folder, verses):
    """Each tractate names the verses it is about; a section of it belongs to those among them that it quotes, or else to the last one quoted."""
    raw = (folder / src["original"]).read_text(encoding="utf-8")
    tracts, bare = [], False
    for x in re.split(r"<title[^>]*>", raw[re.search(r"<title[^>]*>\s*TRACTATUS I\.", raw).start():])[1:]:
        found = [clean(p) for p in re.findall(r"<p>(.*?)</p>", x, re.S)]
        if found:
            tracts.append(found if bare else found[1:])  # the first says which verses it is about, unless that is a title of its own
        bare = not found
    for n in src.get("untitled", []):  # a tractate whose title the scan lost, inside the one before
        tracts.insert(n - 1, [])
    chapters: dict[int, dict[int, list[str]]] = {}
    for v in verses:
        chapters.setdefault(v["chapter"], {})[v["verse"]] = v["english"]
    mine = {}
    for ch, known in chapters.items():
        gram = Counter(g for t in known.values() for g in set().union(*(grams(x, 4) for x in t)))
        mine |= {(ch, v): {g for g in set().union(*(grams(x, 4) for x in t)) if gram[g] == 1} for v, t in known.items()}
    allowed = []
    for path in sorted((folder / src["english"]).glob("*.txt")):
        t = page(path)
        h = re.search(r"(?m)^Tractate ([IVXLC]+)\.\n(?:Chapter ([IVXLC]+\b.*)|(?:again )?on the same passage\.)\n", t)
        if not h:
            continue
        n = roman(h[1])
        if h[2]:
            places = src.get("misprinted", {}).get(n, h[2]).split(", and Song")[0]
            allowed = [(roman(ch), v) for ch, vs in re.findall(r"([IVXLC]+)\b\.?((?: ?\d+(?:[–-]\d+)?,?)*)", places)
                       for v in chapters[roman(ch)] if not vs.strip() or any(v in span(x) for x in re.findall(r"\d+(?:[–-]\d+)?", vs))]
        parts = re.split(r"(?m)^(\d+)\. ", t[h.end():])
        sections = {1: parts[0]} if parts[0].strip() else {}
        sections |= {int(a): b for a, b in zip(parts[1::2], parts[2::2])}
        latin = tracts[n - 1]
        paired, want = {}, sorted(sections)
        for p in latin:
            lead = re.match(r"\W*(\d+)", p)
            if len(latin) < len(sections) and lead and len(want) > 1 and int(lead[1]) == want[1]:
                want.pop(0)  # the scan ran two sections together
            if want:
                paired[want.pop(0)] = re.sub(r"^\W*[\dIiliSsr!]{1,3}[. ]+\s*", "", p)
        now = allowed[0]
        for k in sorted(sections):
            g = grams(sections[k], 4)
            score = {v: len(g & mine[v]) for v in allowed}
            hit = [v for v in allowed if score[v] and score[v] * 3 >= max(score.values())]  # a stray phrase is not a quotation
            if hit:
                now = hit[-1]
            yield note(f"{n}.{k}", f"Tractate {n}, section {k}", hit or [now], sections[k], paired.get(k, ""),
                       how="quotes the verse" if hit else "follows a section on the verse")


def read_cyril(src, folder, chapter, known):
    lemma = re.compile(r"^(\d+(?:, ?\d+)*)\s+(?=<i>|[A-Z])")
    found, body, title, ch_of, t0 = None, [], "", 0, ""
    books = sorted((folder / src["english"]).glob("Book *.html"), key=lambda p: int(re.search(r"\d+", p.stem)[0]))
    ch, last = 1, 0
    for path in books[:2] if chapter == 1 else books:
        b = re.search(r"\d+", path.stem)[0]
        raw = path.read_text(encoding="utf-8").split("[Page running titles]")[0]
        raw = re.split(r"\[Introduction\]</b>", raw, maxsplit=1)[-1]
        part = 0
        for x in re.split(r"(?:<br>\s*){2,}|(?=<h2>)|(?<=</h2>)", raw):
            x = re.sub(r"<(su[bp])>.*?</\1>", "", x, flags=re.S | re.I).replace("&nbsp;", " ").strip()
            if not x or re.match(r"<b>.*</b>$", x, re.S):
                continue
            new = None
            if x.startswith("<h2>"):
                new = title = clean(x)
                title = re.sub(r"^CHAPTER [IVXLC]+\.\s*", "", title).rstrip(".")
                verses = found or ([1] if ch == 1 else None)
                x = ""
            m = lemma.match(x)
            if m:
                vs = [int(v) for v in re.findall(r"\d+", m[1])]
                if vs[0] < last - 3:
                    ch += 1
                last = vs[-1]
                verses, new = vs, True
                x = x[m.end():]
            if new:
                if body and found and ch_of == chapter:
                    part += 1
                    yield note(f"{b}.{part}", t0, found, "\n".join(body))
                body, found, ch_of, t0, title = [], verses, ch, title or f"Book {b}", ""
            elif found is None:
                found, ch_of, t0 = [1], ch, title or f"Book {b}"
            if x:
                body.append(clean(x))
        if body and found and ch_of == chapter:
            yield note(f"{b}.{part + 1}", t0, found, "\n".join(body))
        body, title = [], ""


def read_catena(src, folder, chapter, known):
    raw = (folder / src["english"] / f"Chapter {chapter}.html").read_text(encoding="utf-8")
    k = 0
    for m in re.finditer(r"<h3>\d+:([\d–-]+)</h3>(.*?)(?=<h3>|$)", raw, re.S):
        for p in re.finditer(r"<strong>(.*?)</strong>\s*\.?(.*?)(?=<strong>|</article>|$)", m[2], re.S):
            k += 1
            t = clean(p[2]).lstrip(". ")
            where = re.match(r"\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*", t)
            yield note(k, where[1] if where else "", span(m[1]), re.sub(r"(?<=[a-z])\d\b", "", t[where.end():] if where else t), voice=p[1].strip())


def read_simplicius(src, folder, chapter, known):
    """Stanhope's chapters are not the modern ones, so the config lists by hand which passages each comment follows."""
    raw = (folder / src["english"]).read_text(encoding="utf-8")
    raw = raw[:raw.index(src["ends_at"])]
    raw = re.sub(r'<g ref="char:EOL[^"]*"/>', "", raw).replace("ſ", "s").replace("Ʋ", "U").replace("ʋ", "u")
    raw = re.sub(r'<gap reason="foreign".*?</gap>', "[Greek word]", raw, flags=re.S)
    raw = re.sub(r'<gap reason="(?:missing|duplicate)".*?</gap>', "[pages missing or repeated in the scan]", raw, flags=re.S)
    raw = re.sub(r"<gap.*?</gap>", "[?]", raw, flags=re.S)
    comments = {}
    for part in re.split(r'(?=<div [^>]*type="chapter")', raw)[1:]:
        _, found, comment = part.partition('<div type="commentary"')
        if found:
            n = re.match(r'<div n="(\d+)', part)
            comments[int(n[1]) if n else src["unnumbered"]] = clean("<div" + comment)
    if comments.keys() != src["verses"].keys():
        raise ValueError(f"{src['id']}: comments without passages or the reverse: {sorted(comments.keys() ^ src['verses'].keys())}")
    for n, text in comments.items():
        refs = [r.strip() for r in str(src["verses"][n]).split(",")]
        if int(refs[0].split(".")[0]) == chapter:
            names = [r if "." in r else f"chapter {r}" for r in refs]
            yield note(n, f"Comment on {', '.join(names[:-1])}{' and ' if names[1:] else ''}{names[-1]}", refs, text)


QUOTE = re.compile(r"[“\"]([^”\"]{12,})[”\"]?")


def heading(names: list[str]) -> re.Pattern:
    """A reference to this book as the homilies print it: "Rom. 6.20", "1 Cor. v. 9-11", "[4.] Heb. 7.4", "( Acts 2:4, 5 )"."""
    book = "|".join(re.escape(n).replace(r"\ ", r"\s+") for n in names)
    return re.compile(rf"^(?:\[\d+\.\]\s*)?(?:C\.\s*)?\(?\s*(?:{book})\.?\s+(\d+|[ivxlcIVXLC]+)\s?[.:]\s?(\d+)(?:\s?([-–—,])\s?(\d+)(?!\d|[.:]\s?\d))?\s*\)?[.,]?\s*")


def read_homilies(src, folder, verses):
    """Sermons or a commentary that go through a whole book. Each file opens with the verses it is about. Inside it a new note starts where
    a paragraph names or quotes another verse. `verses` holds the English wording of every verse of the book."""
    at = heading(src["names"])
    order = {(v["chapter"], v["verse"]): i for i, v in enumerate(verses)}
    key = [(v["chapter"], v["verse"]) for v in verses]
    known = [set().union(*(grams(x, 4) for x in v["english"])) for v in verses]
    files = []
    for path in sorted((folder / src["english"]).glob("*.txt")):
        t = page(path).split("\n")
        if int(path.stem) in src.get("unmarked", {}):  # the page lacks its number or its verses
            t = [*src["unmarked"][int(path.stem)], *(x for x in t if not re.match(r"Homily [IVXLC]+\.$", x))]
        k = next((i for i, x in enumerate(t[:6]) if re.match(r"(Homily|Chapter) [IVXLC]+\.?$", x)), None)
        m = k is not None and k + 1 < len(t) and at.match(t[k + 1])
        if m and (roman(m[1]), int(m[2])) in order:
            files.append((order[roman(m[1]), int(m[2])], t[k].rstrip("."), t[k + 1:]))
    files = [f for i, f in enumerate(files) if f[1] not in {g[1] for g in files[:i]}]
    for i, (start, title, paragraphs) in enumerate(files):
        end = max(start + 1, min(files[i + 1][0] + 1 if i + 1 < len(files) else len(verses), start + 60))
        near = Counter(g for v in known[start:end] for g in v)
        mine = [{g for g in v if near[g] == 1} for v in known[start:end]]
        part, now, body, how = 0, None, [], ""
        for x in paragraphs:
            m, new, why = at.match(x), None, ""
            if m and (roman(m[1]), int(m[2])) in order:
                a = order[roman(m[1]), int(m[2])]
                b = order.get((roman(m[1]), int(m[4])), a) if m[4] else a
                new, x = list(range(a, max(a, b) + 1)), x[m.end():]
                if len(new) > 25:
                    new = [a]
            else:
                for q in QUOTE.finditer(x):
                    g = grams(q[1], 4)
                    score = [len(g & v) for v in mine]
                    if max(score) >= (max(1, len(g) // 4) if q.start() < 40 else max(3, len(g) // 3)):  # inside a paragraph a short echo is not enough
                        new, why = [start + j for j, n in enumerate(score) if n and n * 3 >= max(score)], "quotes the verse"
                        break
                if new and (len(new) > 6 or now and set(new) <= set(now)):
                    new = None
            if new and new != now:
                if now and words(" ".join(body)):
                    part += 1
                    yield note(f"{roman(title.split()[1])}.{part}", title, [key[j] for j in now], "\n".join(body), how=how)
                now, body, how = new, [], why
            if x.strip():
                body.append(re.sub(r"^\[\d+\.\] ?", "", x))
        if now and words(" ".join(body)):
            yield note(f"{roman(title.split()[1])}.{part + 1}", title, [key[j] for j in now], "\n".join(body), how=how)


def read_scholia(src, folder, verses):
    """Notes under a verse number, one file for each chapter: 2. “I know thy works.”] In the first epistle He speaks thus."""
    have = {(v["chapter"], v["verse"]) for v in verses}
    for chapter, name in src["files"].items():
        now, body, part = None, [], 0
        for x in page(folder / src["english"] / f"{name:07d}.txt").split("\n"):
            m = re.match(r"(\d+)(?:\s?[-–,]\s?(\d+))?\.\s+(?=“)", x)
            if x.startswith("#"):
                continue
            if m and (chapter, int(m[1])) in have:
                if now and body:
                    part += 1
                    yield note(f"{chapter}.{part}", f"On chapter {chapter}", now, "\n".join(body))
                now, body = [(chapter, v) for v in range(int(m[1]), int(m[2] or m[1]) + 1) if (chapter, v) in have], []
                x = x[m.end():].replace("”]", "”")
            if now:
                body.append(x)
        if now and body:
            yield note(f"{chapter}.{part + 1}", f"On chapter {chapter}", now, "\n".join(body))


WHOLE = {"homilies": read_homilies, "scholia": read_scholia, "augustine": read_augustine}  # these read a book in one go
READERS = {"origen": read_origen, "fragments": read_fragments, "cyril": read_cyril, "catena": read_catena, "simplicius": read_simplicius}


def full_work(n, by_source, voices):
    """The note in the writer's own work that a Catena quotation comes from: same homily or tractate, most words shared."""
    m = re.match(r"\W*(?:in Joan\.? )?(Hom|Tr)[a-z]*\. ?([ivxlc]+)", n["title"], re.I)
    own = voices.get(n["voice"], ["", "", ""])[2]
    if not m or not own or (own == "chrysostom") != (m[1].lower() == "hom"):
        return None
    of = [x for x in by_source.get(own, []) if x["section"].split(".")[0] == str(roman(m[2]))]
    long = lambda t: {w for w in words(t) if len(w) > 4}  # noqa: E731
    mine = long(n["text"])
    best = max(of, key=lambda x: len(mine & long(x["text"])) / (len(long(x["text"])) + 60) ** 0.5, default=None)
    return best if best and len(mine & long(best["text"])) >= 0.4 * len(mine) else None


def read_textual(path, chapter, editions):
    raw, out = path.read_text(encoding="utf-8"), []
    who = lambda s: ", ".join(editions[x] for x in s.split())  # noqa: E731
    names = "|".join(map(re.escape, sorted(editions, key=len, reverse=True)))
    reading = re.compile(rf"\s*(.*?)\s*((?:(?<!\S)(?:{names})\s*)+)(?:;|\.?$)")  # words may hold a ; of their own, the Greek question mark
    for m in re.finditer(r"<verse>[\w ]+ (\d+):(\d+)</verse>(.*?)(?=<verse>|</book>)", raw, re.S):
        if int(m[1]) != chapter:
            continue
        for x in re.findall(r"<note>(.*?)</note>", html.unescape(m[3]).replace("\u00a0", " "), re.S):
            x = re.sub(r"(\+ 7:53–8:11 RP):.*", r"\1", x.strip().replace(" em NA28", " NA28"), flags=re.S)  # one note prints twelve whole verses
            here, _, others = re.sub(r"^(\d+:)?\d+(–\d+)? |^• ", "", x).partition(" ] ")
            a, rest = reading.fullmatch(here.strip()), [*reading.finditer(others.strip())]
            if not a or not rest or "".join(r[0] for r in rest) != others.strip():
                raise ValueError(f"cannot read the textual note {x!r}")
            text = []
            for r in rest:
                w = r[1].strip()
                what = "leave this out" if w in ("–", "-") else f"add {w.lstrip('+ ')}" if w.startswith("+") else f"read {w}" if w else "print this as doubtful"
                text.append([what, who(r[2])])
            out.append((int(m[2]), a[1].strip().replace("⸁", ""), who(a[2]), text))
    return out


@functools.lru_cache
def read_index(path):
    """[(heading, {(book, chapter, verse)})] from one of the topical indexes. The XML's own parsed references are used."""
    raw, out = path.read_text(encoding="utf-8"), []
    for m in re.finditer(r"<term[^>]*>(.*?)</term>\s*<def[^>]*>(.*?)</def>", raw, re.S):
        found = set()
        for a in re.findall(r'parsed="([^"]*)"', m[2]):
            for one in a.split(";"):
                f = one.strip("|").split("|")
                if len(f) >= 5:
                    c, v, c2, v2 = map(int, f[1:5])
                    if v and (c2 or c) == c:  # a whole chapter says too little about one verse
                        found |= {(f[0], c, x) for x in range(v, (v2 or v) + 1)}
        if found:
            out.append((html.unescape(re.sub("<[^>]+>", "", m[1])).strip(), found))
    return out


@functools.lru_cache
def read_crossrefs(path):
    """{(book, chapter, verse): [[phrase, [reference, ...]], ...]}"""
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines()[1:]:
        b, c, v, phrase, refs = line.split("\t")
        out.setdefault((b, int(c), int(v)), []).append([phrase, refs.split("|")])
    return out


@functools.lru_cache
def read_glosses(path):
    """{(book code, chapter, verse): [[word with its punctuation, English], ...]} from the MACULA Greek data."""
    out = {}
    with path.open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            m = re.match(r"(\w+) (\d+):(\d+)!", r["ref"])
            out.setdefault((m[1], int(m[2]), int(m[3])), []).append([r["text"] + r["after"].strip(), "" if r["gloss"] == "-" else r["gloss"]])
    return out


def letters(s: str) -> str:
    """Greek without accents, punctuation and apostrophes, to see whether two texts have the same words."""
    return "".join(c for c in unicodedata.normalize("NFD", s).lower() if unicodedata.category(c) in ("Ll", "Lo"))


def title_case(s: str) -> str:
    s = re.sub(r"[A-Z][A-Z’']+", lambda m: m[0].capitalize(), s)
    return re.sub(r"(?<=[\w,] )(Of|And|The|In|To|For|A|From|By|With)\b(?=\W+\w)", lambda m: m[0].lower(), s)


def named(refs, verses) -> list[str]:
    """The passages under printed numbers such as "33.1" (which takes in 33.1a, not 33.10) or "2" (the whole chapter)."""
    out = []
    for r in refs:
        found = [v["id"] for v in verses if re.fullmatch(rf"{re.escape(r)}(?:[.a-z].*)?", v["ref"])]
        if not found:
            raise ValueError(f"no passage is numbered {r}")
        out += found
    return out


def for_book(cfg: dict, book: str) -> dict:
    """A config with `books` serves several. A source without a `book` of its own is used for each of them, under its own id and the book's."""
    if "books" not in cfg:
        return cfg
    names = cfg["books"][book]
    fill = lambda x: x.format(**names) if isinstance(x, str) else x  # noqa: E731
    shared = [{**{k: fill(v) for k, v in s.items()}, "id": f"{s['id']}-{book}"} for s in cfg["sources"] if "book" not in s]
    return {**cfg, "book": book, **names, "chapters": None, "sources": [s for s in cfg["sources"] if s.get("book") == book] + shared}


def reference(s: dict, folder, cfg: dict, verses: list[dict], chapters):
    """(passage, entries, body) for each verse a footnote, a cross-reference work, an index or a word list speaks of."""
    cite = cfg.get("cite", "John")
    if s["reader"] == "textual":
        for ch in chapters:
            by = {}
            for v, here, eds, other in read_textual(folder / s["original"], ch, s["editions"]):
                by.setdefault(v, []).append([here, eds, "; ".join(f"{w} ({e})" for w, e in other)])
            yield from ((v["id"], len(by[v["verse"]]), by[v["verse"]]) for v in verses if v["chapter"] == ch and v["verse"] in by)
    elif s["reader"] == "crossrefs":
        found = read_crossrefs(folder / s["english"])
        for v in verses:
            x = found.get((cite, v["chapter"], v["verse"]))
            if x:
                yield v["id"], sum(len(refs) for _, refs in x), x
    elif s["reader"] == "index":
        by = {}
        for h, at in read_index(folder / s["english"]):
            for b, c, v in at:
                if b == cite.replace(" ", ""):
                    by.setdefault((c, v), set()).add(title_case(h))
        yield from ((v["id"], len(by[v["chapter"], v["verse"]]), sorted(by[v["chapter"], v["verse"]])) for v in verses if (v["chapter"], v["verse"]) in by)
    else:
        found = read_glosses(folder / s["original"])
        for v in verses:
            x = found.get((cfg.get("code", "JHN"), v["chapter"], v["verse"]), [])
            if x and letters("".join(w for w, _ in x)) == letters(v["original"]):  # only where it has the very words shown
                yield v["id"], len(x), x


def read(cfg: dict, folder, verses: list[dict]) -> dict[str, list[tuple]]:
    """verses: id, chapter, verse, printed number, the original and the English wordings used to recognise a quotation."""
    folder, book, chapters, cite = pathlib.Path(folder), cfg["book"], cfg.get("chapters"), cfg.get("cite", "John")
    chapters = span(chapters) if isinstance(chapters, str) else chapters or sorted({v["chapter"] for v in verses})
    whole_book, verses = verses, [v for v in verses if v["chapter"] in chapters]
    ids = {(v["chapter"], v["verse"]): v["id"] for v in verses}
    out = {t: [] for t in ("sources", "notes", "note_passages", "note_refs", "note_links", "apparatus")}
    by_source: dict[str, list[dict]] = {}
    for k, s in enumerate(cfg["sources"]):
        kind = s["reader"] if s["reader"] in ("textual", "crossrefs", "index", "glosses") else "commentary"
        out["sources"].append((s["id"], k, book, kind, s["author"], s["lived"], s["work"], s["language"], s["edition"], s["licence"], s["credit"], s["url"],
                               s["about"].strip(), s["placed"], int(s.get("published") is True)))
        if kind != "commentary":
            out["apparatus"] += [(s["id"], passage, n, body) for passage, n, body in reference(s, folder, cfg, verses, chapters)]
            continue
        found = []
        if s["reader"] in WHOLE:
            for i, n in enumerate(WHOLE[s["reader"]](s, folder, whole_book)):
                on = [ids[v] for v in n["verses"] if v in ids]
                if on:
                    found.append(n | {"position": 1000 * n["verses"][0][0] + i, "on": on})
        else:
            for ch in chapters:
                known = {v["verse"]: v["english"] for v in verses if v["chapter"] == ch}
                for i, n in enumerate(READERS[s["reader"]](s, folder, ch, known)):
                    on = [ids[ch, v] for v in n["verses"] if (ch, v) in ids] if all(isinstance(v, int) for v in n["verses"]) else named(n["verses"], verses)
                    section = n["section"] if ch == 1 or s["reader"] not in ("catena", "cyril") else f"{ch}.{n['section']}"  # these two count anew in each chapter
                    found.append(n | {"section": section, "position": 1000 * ch + i, "on": on})
        for n in found:
            n |= {"id": f"{s['id']}.{n['section']}", "source": s["id"]}
            if not n["on"] or not (n["text"] or n["original"]):
                raise ValueError(f"{n['id']} has no {'verse' if not n['on'] else 'text'}")
        by_source[s["id"]] = found
    for notes in by_source.values():
        for n in notes:
            name, lived, _ = cfg["voices"][n["voice"]] if n["voice"] else ("", "", "")
            out["notes"].append((n["id"], n["source"], n["position"], n["title"], name, lived, n["text"], n["original"], n["how"]))
            out["note_passages"] += [(n["id"], v) for v in n["on"]]
            for i, (shown, b, c, a) in enumerate(cited(n["text"])):
                out["note_refs"].append((n["id"], i, shown, b, ids.get((c, a)) if b == cite else None))
            whole = full_work(n, by_source, cfg["voices"]) if n["voice"] else None
            if whole:
                out["note_links"].append((n["id"], whole["id"]))
    return out
