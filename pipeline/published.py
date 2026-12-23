"""Who speaks, and who is mentioned, from published data. No model is involved.

- MACULA Greek (c) Biblica, CC BY 4.0: https://github.com/Clear-Bible/macula-greek/
  For every Greek word: its kind, its sense, and for pronouns the word they refer to.
- MACULA Quotation and Speaker Data (c) 2023 Clear Bible, CC BY 4.0: https://github.com/Clear-Bible/speaker-quotations/
  Where seven English Bibles put quotation marks, and who speaks inside them.

The seven Bibles are used as seven votes. Where they differ, scholars differ, and the verse says so.
"""
from __future__ import annotations

import collections
import csv
import hashlib
import json
import pathlib
import re
import urllib.request

from .greek import flag_for
from .split import write_jsonl

_MG = "https://raw.githubusercontent.com/Clear-Bible/macula-greek/8423afe47b9e8f24b7772e808af45c7159a6fe7e/SBLGNT/tsv/"
_SQ = "https://raw.githubusercontent.com/Clear-Bible/speaker-quotations/b09e308a3a1aafdb7d6c75baf0fe2a31d61601da/tsv/"
WORDS = "macula-greek-SBLGNT.tsv"
UNNAMED = {"Man", "Woman", "Brother", "Mother", "Son"}  # hearers the data does not name: better blank than vague
BIBLES = {"CSBE": "6227fba3f206dce8525c8fe335e85aa9851ec9877c24da89d152556e0a9e1815",
          "ESV": "4e0cd241b6b27bed9af6408bfee036f7c189e9334f1a0254769edadb057808fe",
          "LEB": "6e36e85a21faeabad7ce7dbc6f64694d34e92444f00bb647c93b6081e4c33e37",
          "NASB77": "5b05f27d6e8a5e9189aaad803f60ae0880003eb8c83b44fe6ffc163985bbac4e",
          "NASB95": "da3c2fb320db55b00f818c14358bd1bfd06da14ecf53d524b4929fb9e8d81884",
          "NIV84": "0a16e71a8ba20a002c2108a77ae81ff4ced5b98a019785b940bd28355b122986",
          "NRSV": "e57db726fa891c91909791cbf21413e885ac68b9ac519c26a58ca9141c41866c"}
SOURCES = {WORDS: (_MG + WORDS, "7f71504fdee8659bdd9f85342e4103d645864c2851b8205915bb298f0c004cc5"),
           **{f"{b}-Aligned-Projections.tsv": (f"{_SQ}{b}-Aligned-Projections.tsv", h) for b, h in BIBLES.items()}}
# Louw-Nida sense domains -> what kind of thing a noun names.
KINDS = {"009": "person", "010": "person", "011": "group", "012": "deity", "004": "animal", "093001": "person", "093002": "place"}
SPIRITS = {"δαιμόνιον", "διάβολος", "ἄγγελος", "σατανᾶς"}
GROUP_NAMES = {"Ἰουδαῖος", "Φαρισαῖος", "Σαμαρίτης", "Ἕλλην", "Ῥωμαῖος", "Λευίτης", "Γαλιλαῖος", "Ἱεροσολυμίτης"}
SKIP = {"κόσμος", "σάρξ", "ὄνομα", "ψυχή", "ἴδιος", "οὐρανός", "ἐπίγειος", "ἐπουράνιος", "Χριστός"}


def fetch(root: pathlib.Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    for name, (url, sha) in SOURCES.items():
        path = root / name
        data = path.read_bytes() if path.exists() else urllib.request.urlopen(url, timeout=120).read()
        if hashlib.sha256(data).hexdigest() != sha:
            raise SystemExit(f"{name}: the file does not match its pinned hash. Delete {path} and try again.")
        if not path.exists():
            path.write_bytes(data)


def _rows(path: pathlib.Path, prefix: str, col: str) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        return [r for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE) if (r[col] or "").startswith(prefix)]


def person(name: str) -> str:
    """'Jews, the' -> 'Jews'; 'Peter (Simon)' -> 'Peter'; the narrator has no name."""
    name = re.sub(r"\s*\(.*?\)", "", name or "")
    if name.startswith("narrator") or name == "no one":
        return ""
    return re.sub(r",\s*(the|some|others?|many|many in the|still others|one of the|two)$", "", name).strip()


def quotes(path: pathlib.Path, code: str, num: str) -> list[tuple[str, str, str, str]]:
    """(first word, last word, speaker, id of the word that names the speaker) for each speech in one Bible."""
    def verse(ref):
        m = re.match(rf"{code} (\d+):(\d+)", ref)
        return f"{num}{int(m[1]):03d}{int(m[2]):03d}"
    out = []
    for r in _rows(path, code + " ", "KEY"):
        if r["QUOTE TYPE"] == "Quotation":  # scripture quoted inside a speech
            continue
        lo, hi = verse(r["START VS"]) + "000", verse(r["END VS"]) + "999"
        # A few word ranges run far past their verses, or have no start or end; the verses are the outer limit.
        a, b = r["CLEAR START"][1:12] or lo, r["CLEAR END"][1:12] or hi
        out.append((max(a, lo), min(b, hi), person(r["SPEAKER (FCBH)"]), r["SPEAKER REFERENT (CLEAR)"]))
    return out


def web_speech(units: list[dict]) -> dict[str, tuple[bool, bool]]:
    """World English Bible: is most of the verse inside quotation marks, and does its speech run on from the verse before?"""
    out, depth, chapter = {}, 0, None
    for u in units:
        if u["chapter"] != chapter:
            depth, chapter = 0, u["chapter"]
        text = u.get("web", "")
        runs_on = depth == 1
        if text.startswith(("“", '"')):
            depth = 0  # a new paragraph of the same speech opens again without closing
        inside = total = 0
        for ch in text:
            if ch == '"':  # straight marks open and close in turn
                depth = 1 - depth
            elif ch == "“":
                depth = 1
            elif ch == "”":
                depth = 0
            elif ch.isalpha():
                total += 1
                inside += depth
        out[u["id"]] = (bool(total) and inside > total / 2, runs_on)
    return out


def build(book: dict, root: pathlib.Path, units: list[dict]) -> list[dict]:
    code, num = book["macula"]["code"], str(book["macula"]["number"])
    words = _rows(root / WORDS, code + " ", "ref")
    by_id = {w["xml:id"]: w for w in words}
    verses = collections.defaultdict(list)
    for w in words:
        verses[int(w["xml:id"][3:6]), int(w["xml:id"][6:9])].append(w)
    bibles = {b: quotes(root / f"{b}-Aligned-Projections.tsv", code, num) for b in BIBLES}
    web = web_speech(units)

    def kind(w: dict) -> str:
        if w["lemma"] in SKIP or not (w["class"] == "noun" or w["lemma"] in GROUP_NAMES):
            return ""
        d = (w["domain"] or "").split(" ")[0]
        k = KINDS.get(d[:6]) or KINDS.get(d[:3], "")
        if w["lemma"] in GROUP_NAMES:
            return "group"
        return "spirit" if w["lemma"] in SPIRITS else k

    # The speaker data names some words that are not names themselves, such as "a man" in 3:1 (Nicodemus).
    named = {ref: s for qs in bibles.values() for _, _, s, ref in qs if ref and s and s != "Jesus"}
    # names_at: one name, several people. {John: {"4:21": "John, son of Zebedee"}} by the verse where the name stands.
    alias, spoken, at = (book["macula"].get(k) or {} for k in ("names", "speaker_names", "names_at"))

    def name(w: dict) -> str:
        if kind(w) in ("person", "group") and w["type"] != "proper" and w["lemma"] not in GROUP_NAMES and w["xml:id"] in named:
            return spoken.get(named[w["xml:id"]], named[w["xml:id"]])
        if w["domain"].startswith("012") and w["lemma"] in ("πατήρ", "υἱός", "πνεῦμα"):
            return {"πατήρ": "God the Father", "υἱός": "the Son", "πνεῦμα": "Holy Spirit"}[w["lemma"]]
        n = w["english"] if w["type"] == "proper" and w["english"][:1].isupper() else ""
        n = n or re.sub(r"[\[\]*.,;:]", " ", w["gloss"] or w["english"])
        n = re.sub(r"[’']s\b", "", re.sub(r"\s+", " ", n)).strip()
        n = n.title() if n.isupper() else re.sub(r" (is|was)$", "", n)
        n = re.sub(r"^((of|to|in|with|from|by|for|O|the|a|an|this|that|his|her|my|your|their|our)\s+)+", "", n, flags=re.I)
        n = (n[:1].upper() + n[1:]) if n else ""
        c, v = int(w["xml:id"][3:6]), int(w["xml:id"][6:9])
        return flag_for(at.get(n), c, v) or alias.get(n, n)

    def hearer(w: dict) -> dict | None:
        m = re.search(r"\bA2:(n\d+)", w["frame"] or "")
        if w["class"] != "verb" or not (w["domain"] or "").startswith("033") or not m:
            return None
        h = by_id.get(m[1])
        return by_id.get(h["referent"].split(" ")[0]) if h and h["class"] == "pron" and h["referent"] else h

    out = []
    for u in units:
        ws = verses[u["chapter"], u["verse"]]
        votes: collections.Counter = collections.Counter()
        quoted: set = set()
        for qs in bibles.values():
            c: collections.Counter = collections.Counter()
            for w in ws:
                i = w["xml:id"][1:]
                hit = [(int(b) - int(a), s) for a, b, s, _ in qs if a <= i <= b]
                if hit:
                    c[min(hit)[1]] += 1  # the innermost speech
                    quoted.add(i)
            s = c.most_common(1)[0][0] if c else ""
            votes[spoken.get(s, s)] += 1
        speaker, n = max(votes.items(), key=lambda x: (x[1], x[0]))
        # The data loses a few verses in the middle of a long speech (13:13-20). The World English Bible fills them:
        # if its speech runs on from the verse before, so does the speaker.
        inside, runs_on = web[u["id"]]
        before = out[-1] if out and out[-1]["unit_id"].rsplit(".", 1)[0] == u["id"].rsplit(".", 1)[0] else None
        gap = bool(not speaker and inside and runs_on and before and before["speaker"])
        if gap:
            speaker = before["speaker"]
            n = votes[speaker]
        fix = flag_for(book["macula"].get("speaker_fixes"), u["chapter"], u["verse"])
        if fix and not speaker:
            speaker, n = fix, 0
        # Who is spoken to: the hearer of the verb of saying, carried through a speech that runs over several verses.
        hearers = [name(h) for h in (hearer(w) for w in ws if w["xml:id"][1:] not in quoted) if h and kind(h)] if speaker else []
        hearer_name = next((h for h in reversed(hearers) if h and h != speaker), "")
        if hearer_name in UNNAMED:
            hearer_name = ""
        if speaker and not hearers and before and before["speaker"] == speaker:
            hearer_name = before["addressee"]
        mentions, seen = [], set()
        for w in ws:
            head, via = w, ""
            if w["class"] == "pron" and w["referent"]:
                head, via = by_id.get(w["referent"].split(" ")[0]), "pronoun"
            if not head or not kind(head):
                continue
            nm = name(head)
            if nm and (nm, w["text"]) not in seen:
                seen.add((nm, w["text"]))
                mentions.append({"span": w["text"], "type": kind(head), "referent": nm, "via": via})
        out.append({"unit_id": u["id"], "speaker": speaker, "addressee": hearer_name, "votes": n, "of": len(BIBLES),
                    "others": sorted(s or "narrator" for s in votes if s != speaker), "from_web": gap,
                    "disputed": len(votes) > 1, "mentions": mentions})
    return out


def run(cfg: dict, books: list[str]) -> dict:
    root, out = pathlib.Path(cfg["greek_root"]), {}
    if any(b["id"] in books and b.get("macula") for b in cfg["books"]):
        fetch(root)
    for book in cfg["books"]:
        if book["id"] in books and book.get("macula"):
            d = pathlib.Path(cfg["out_dir"]) / book["id"]
            units = [json.loads(x) for x in (d / "sentences.jsonl").read_text(encoding="utf-8").splitlines()]
            rows = build(book, root, units)
            write_jsonl(d / "published.jsonl", rows)
            out[book["id"]] = {"verses": len(rows), "with_speaker": sum(bool(r["speaker"]) for r in rows),
                               "bibles_differ": [r["unit_id"][-7:] for r in rows if r["disputed"]],
                               "filled_from_web": [r["unit_id"][-7:] for r in rows if r["from_web"]],
                               "mentions": sum(len(r["mentions"]) for r in rows)}
    return out
