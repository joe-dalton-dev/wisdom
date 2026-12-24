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
_PINS = {
    "1Cor.txt": "2a706bac29f1e34568bf6862cbc1616471511e9b915d7292adba3e93fb72c946",
    "1John.txt": "074201796600c23d79c0abd26621ed0046290d5f227f4aaea67ac425784094c5",
    "1Pet.txt": "9c847143fbecfb2c5d0fc35820f973efb749c04a9badae99eb8d9ac0cf3d2a6d",
    "1Thess.txt": "58b57d9b87ee994757a6bd425cfb8a12cecee9b3c7d0206286fdf2b089b44ccf",
    "1Tim.txt": "e4813e23b26b8b4763771b252cb41982d3af66abeead62f014e5f5f0a5323dcb",
    "2Cor.txt": "af6a60d5f851762c7ee22be6f15975e706a55cf24bd0b890d6ee9ab2ad74bd18",
    "2John.txt": "b2daf832c6f88d67ae0bdf2ecfbbb42309e330dc161f5b127c8939d5cb448bc7",
    "2Pet.txt": "7afd9df2ea451cc6b3d55984d12fcf8d8d159b5f3d40489b4ebd375dbac8aea0",
    "2Thess.txt": "c2a6922591a0282f5c07fe9fa47b8f38cd1aaf15b56eb9364aac91f5546f5822",
    "2Tim.txt": "eecea7f17f3493bb3e0d2d5922acf2ab10dae876156e0cbc395355c05f66d2bf",
    "3John.txt": "db0bfc024dfbafa4bf0c978d6f53186c35e6eb771058672ff4f1c31708db6c16",
    "Acts.txt": "199867a92d9a1ef73abe85986e4489d4799bb187bdd22845f3c168c93cafa9c8",
    "Col.txt": "665ef40dbc19bacf2b2642aa0bfc265e3cfab3f37b5757ea1ff69bdaf968bd08",
    "Eph.txt": "c15837d245dc849384a0be9f6c76de65590ffd496474f48c16822696ca024f6a",
    "Gal.txt": "cea30996850efb7a24d5be03d5d1ea052f2200e292f8bdd190c57298bd8c2fb1",
    "Heb.txt": "a89fa2a3a8f04e8bf6a9c71404a9c45fa0e32cff5b6942043e663d8c1f40cc93",
    "Jas.txt": "1343ea4125c64585c738a2f8bf54a077947d0a6229b2642b39a1ad845f40e153",
    "John.txt": "cbc3a1aa6f13b478ba98c60acfb06502eafdcc6cab336a30dec3a84efea674b4",
    "Jude.txt": "9d80e8332848395a7af425ebf30edd21c9c43f0f446489f648b65c652630b734",
    "Luke.txt": "102d65ec7a91271777115d1a605688776adfda6a1188680ccf593e27e3e876d6",
    "Mark.txt": "fe1b5a4c15db71e7e30f33fb67966ca93baffae377085ece0b88f66316729638",
    "Matt.txt": "4fa718540cbc6330591b233c99c68bbf52b85afc90016e4188efe5cd9719eeb0",
    "Phil.txt": "c99e25ea7856fd7a3edb1055716869117c4cba4c15f07567ea22c0269e211b85",
    "Phlm.txt": "0b74d129888819be274cdcf239672f4688691ebab77c627521b5fcb185bea011",
    "Rev.txt": "61419de7970661f8c481975c35b50e7c1df0422db0c6400d1ce2c6ade35da9f0",
    "Rom.txt": "a919e44983ec633d541ec1084da79cfba1c1aa7f0eac6470c1ac7ec66cf774e8",
    "Titus.txt": "8a7ff3511b7cbaaba481fe92b9aa716b8fd2abcc9d54829939c2fa3f836a2267",
    "61-Mt-morphgnt.txt": "95b360228bedd1c2d06655469111d3f028a4ce1d46939d440ed549feee8b73ec",
    "62-Mk-morphgnt.txt": "4a2d2365cfe3e8d6c20b7c130c2c46363fa4459c3a6004992eba0a18231b183e",
    "63-Lk-morphgnt.txt": "a6f10ccf27a905f21ecbec96c3c01f220c39dd37aae118022113a52dfeb7528e",
    "64-Jn-morphgnt.txt": "1b1de3e48e3f3d212ba19c76e5b2f1749833f888f5b52513099ec13cc01b619c",
    "65-Ac-morphgnt.txt": "04349afeba263d667698b37d39465d746530434b455fb6ac2941ec5c59fb85ca",
    "66-Ro-morphgnt.txt": "364b3b57c70e731920c7fa8a61f09ecd53eed858f7f3590596066484d0638cc6",
    "67-1Co-morphgnt.txt": "5233a5b099e2499baed34ec2d6f53ae44545d532a7e2fb12acafcf39ff6fdbf3",
    "68-2Co-morphgnt.txt": "1742d5076780a5338a858f2d83e615c87b2412cbefa56a4b8e14aa2c0ce326c4",
    "69-Ga-morphgnt.txt": "ec249897464e8e8992e4869645471d6f3372e7373ba3a5d429516946d8cffada",
    "70-Eph-morphgnt.txt": "9f6444d3aff9791817c2ad84d8ff5b1c229d18a4e9ab07e5066ceb0068dee397",
    "71-Php-morphgnt.txt": "6e6133fba46c164c16264c4d9563b30d5634effba5792419f8ed5d5ec08961a4",
    "72-Col-morphgnt.txt": "21e18b4310ce953cd786f8466824f24795cb46ef149dc501a330d55a05f7346a",
    "73-1Th-morphgnt.txt": "e322ec075748e81897dc0a2b87a821ee78e200f6ba833bbba07607e55a3c68d5",
    "74-2Th-morphgnt.txt": "309ba3338e0ccf2219bea7ee49f1e63bbefc1edcceedc5527c79395fd6b0bc19",
    "75-1Ti-morphgnt.txt": "b4a6a446d163b8b651ba11119bbc211b4e14cb12871b48df175adb88d4f9db97",
    "76-2Ti-morphgnt.txt": "8af532322a0693ecb8d34b75c544c3b6a57e76e266be750d62d42bc07385376e",
    "77-Tit-morphgnt.txt": "16e9204306d616795f53f8627ff6ea05a80f572d7a21ed23ac7df99c6e00324d",
    "78-Phm-morphgnt.txt": "e302779406b5405e8ff82a0dc2ded5ab49951f0d6245fe86894100bd83c51e33",
    "79-Heb-morphgnt.txt": "de7d5c7efe4cdb5e9023c8571c322c3b1a5a817de1d97c3275aef5e154b2756b",
    "80-Jas-morphgnt.txt": "205d4cdbb4c89aabd51ebf599fcfa622001af6e64dcd4e5ad487298ee4b7a204",
    "81-1Pe-morphgnt.txt": "7eeeecddae91a5d103576f629e4fa536fa2217381f4a83eaa904b63d81ffc0b8",
    "82-2Pe-morphgnt.txt": "41c1bb93726bf66e46653bb369850f2e319869375f31746d120276dff73a310a",
    "83-1Jn-morphgnt.txt": "99fb0d33100f9df25697e9b9ecaa04c599a277b5f2f65f8ed28e97902fed4df9",
    "84-2Jn-morphgnt.txt": "bb90002d6b9bbbc43977a59c85ad04de873750b5e24187da064a319c2acd7fec",
    "85-3Jn-morphgnt.txt": "a75df82d9007bb673e7d27bcb86681e011befc24cbaef1c658965803d7ae490a",
    "86-Jud-morphgnt.txt": "93c64857b492812544f1c5903bb63b5ec63ee5f32f69dd4c02d9d9c84b84624d",
    "87-Re-morphgnt.txt": "5386b17ab6e3a8a68478cb0f4644009f6ad5322f379327629407ffd46a0e6dd3",
}
SOURCES = {n: ((_MORPH if n.endswith("-morphgnt.txt") else _SBL) + n, sha) for n, sha in _PINS.items()}
_SIGLA = re.compile("[\u2e00-\u2e0d]")  # marks that point into the critical apparatus, not part of the text

NOTE = ("Each target is one verse in Koine Greek (SBL Greek New Testament). Judge the Greek. Copy every span, "
        "condition and sanction from the Greek, exactly as printed. Write all other free text (action, addressee, "
        "target, referent, speaker, reason, proposal label) in plain English, with common English names (Jesus, "
        "the Pharisees, Pilate).")
NOTE_ASV = (" The line marked ASV is an English translation, given only as an aid. It rests on slightly different "
            "manuscripts: where it differs from the Greek, follow the Greek. Never copy a span from it.")
NOTE_WEB = (" The line marked WEB is an English translation, given only as an aid; where it differs, follow the Greek. "
            "Its quotation marks show where one editor thinks a speech starts and ends. When a verse both introduces "
            "a speech and contains it, label the speech: its kind, its speaker and its addressee.")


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


def leave_out(greek: dict, cuts: dict) -> None:
    """cuts: {'16:8': 'first words'}. Cuts a later addition that the edition prints in the same verse, from those words on."""
    for ref, start in (cuts or {}).items():
        key = tuple(map(int, str(ref).split(":")))
        head, found, _ = greek.get(key, "").partition(start)
        if not found or not head.strip():
            raise SystemExit(f"{ref}: the words to leave out were not found after other text: {start}")
        greek[key] = head.strip()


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
        chapter = int(digits[-1][-3:]) if digits else 0  # jo1001.txt is 1 John, chapter 1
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
    leave_out(greek, book.get("leave_out"))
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
