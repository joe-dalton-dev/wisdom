"""Build the Obsidian vault from the merged results.

The vault is a view, rebuilt from the results. The script only ever touches files it wrote itself (listed in
.wisdom-manifest.json); `My notes` and anything else you add is left alone. Tables use Obsidian's built-in Bases.
"""
from __future__ import annotations

import collections
import json
import pathlib
import re
import time

import yaml

from .merge import LEVELS
from .versions import Versions

MANIFEST = ".wisdom-manifest.json"
POS = {"A-": "adjective", "C-": "conjunction", "D-": "adverb", "I-": "interjection", "N-": "noun", "P-": "preposition",
       "RA": "article", "RD": "demonstrative", "RI": "question word", "RP": "personal pronoun", "RR": "relative pronoun",
       "V-": "verb", "X-": "particle"}
WORD = {3: "main point", 2: "central", 1: "present"}


def safe(name: str) -> str:
    """A name usable as a file name on Windows and as an Obsidian link target."""
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|#^\[\]]', " ", name)).strip(" .")[:80] or "Unnamed"


def note_name(book: dict, r: dict) -> str:
    return f"{book['short']} {r['ref'].replace(':', '.')}"  # ':' is not allowed in file names


def link(folder: str, name: str) -> str:
    return f"[[{folder}/{safe(name)}|{safe(name)}]]"


def note(props: dict, body: str) -> str:
    front = yaml.safe_dump(props, allow_unicode=True, sort_keys=False, width=10 ** 6)
    return f"---\n{front}---\n{body.strip()}\n"


def table(head: list[str], rows: list[list]) -> str:
    cell = lambda x: str(x).replace("|", "\\|").replace("\n", " ")  # noqa: E731
    return "\n".join(["| " + " | ".join(head) + " |", "|" + " --- |" * len(head)]
                     + ["| " + " | ".join(map(cell, r)) + " |" for r in rows])


def pct(a: int, b: int) -> str:
    return f"{round(100 * a / b)}%" if b else "–"


class Vault:
    def __init__(self, cfg: dict, codebook, books: list[tuple[dict, list[dict]]], measured: dict, stamp: str = ""):
        self.cfg, self.cb, self.books, self.measured = cfg, codebook, books, measured
        self.domains = {d["id"]: d["label"] for d in codebook.themes["domains"]}
        self.stamp = stamp or time.strftime("%Y-%m-%d %H:%M")
        self.files: dict[str, str] = {}
        self.versions = Versions()

    def checks(self, book: dict, r: dict) -> list[dict]:
        """Themes that changed or joined the list after this verse was labelled."""
        if book["id"] not in self.versions.books or r["model"] != "two readers and a judge":
            return []
        return self.versions.passage(book["id"], {t["id"] for t in r["themes"] + (r.get("passing") or [])})

    # ---------- notes ----------
    def verse(self, book: dict, r: dict) -> None:
        name = note_name(book, r)
        ch = f"{book['short']} {r['chapter']}"
        props = {"ref": f"{book['short']} {r['ref']}", "book": link("Books", book["short"]),
                 "chapter": link(f"Books/{book['short']} chapters", ch), "chapter_no": r["chapter"],
                 "verse_no": r["verse"], "status": r["status"]}
        if r["agents"]:
            props |= {"confidence": r["confidence"], "needs_review": r["review"],
                      "speaker": link("People", r["speaker"]) if r["speaker"] else None,
                      "addressee": link("People", r["addressee"]) if r["addressee"] else None,
                      "speech_act": r["speech_act"], "force": r["force"],
                      "domains": sorted({self.domains[t["group"]] for t in r["themes"]}),
                      "themes": [link("Themes", t["label"]) for t in r["themes"]],
                      "topics": [link("Topics", t["label"]) for t in r["topics"]],
                      "people": [link("People", n) for n in dict.fromkeys(m["name"] for m in r["mentions"] if m["name"])],
                      "norms": [f"{n['modality']}: {n['action']}" for n in r["norms"]],
                      "model": r["model"]}
        late = self.checks(book, r)
        if late:
            props |= {"theme_list": str(self.versions.books[book["id"]]["themes"]), "needs_recheck": True,
                      "check_for": [link("Themes", self.versions.names[c["label"]]) for c in late]}
        b = [f"# {book['short']} {r['ref']}"]
        if r["text"]:
            b.append(f"> {r['text']}")
        else:
            b.append("> [!info] Not in the Greek text used here\n> The SBL Greek New Testament leaves this verse out, "
                     "because the oldest manuscripts do not have it. Later copies and older translations do. "
                     "It is shown for reference and not analysed.")
        if r["flag"]:
            b.append(f"> [!warning] Note\n> {r['flag']}")
        b.append("\n".join(f"- **{k.upper()}:** {r[k]}" for k in book.get("english", {}) if r.get(k)))
        if r["themes"] or r["topics"]:
            rows = [[link("Themes" if t in r["themes"] else "Topics", t["label"]), WORD.get(t["salience"], ""),
                     t["level"], t["span"]] for t in r["themes"] + r["topics"]]
            b.append("## Themes and topics\n\n" + table(["Label", "Weight", "Confidence", "Words behind it"], rows))
        if r["norms"]:
            rows = [[n["modality"], {"general": "for everyone", "occasion": "this moment only"}.get(n.get("scope"), ""), n["action"],
                     n["addressee"], n["condition"], n["level"], n["span"]] for n in r["norms"]]
            b.append("## Rules and advice\n\n" + table(["Kind", "Meant", "Action", "Who", "If", "Confidence", "Original words"], rows))
        if r.get("passing"):
            b.append("## In passing\n\nSaid in the verse, but not what it is about. Not counted as findings.\n\n" + table(
                ["Label", "Confidence", "Original words behind it"],
                [[link(t["kind"].capitalize(), t["label"]), t["level"], t["span"]] for t in r["passing"]]))
        if r.get("social"):
            b.append("## Groups of people named\n\n" + table(["Group", "Role", "Confidence", "Original words"], [
                [s["category"].replace("_", " "), s["role"], s["level"], s["span"]] for s in r["social"]]))
        if r.get("reasons"):
            what = {"R2": "themes and topics", "R3": "rules", "R5": "kind of speech"}
            b.append("## Where the two readers differed\n\n" + "\n".join(
                f"- **{what[k].capitalize()}{' (still open)' if k in r['open'] else ''}:** {v}" for k, v in r["reasons"].items()))
        if r.get("corrections"):
            b.append("## Changed after the run\n\n" + "\n".join(
                f"- {c['date']}, {c['by']}: " + ", ".join(x for x in (c["removed"] and f"removed {c['removed']}",
                                                                      c["added"] and f"added {c['added']}") if x) + f". {c['why']}"
                for c in r["corrections"]))
        if "speaker_votes" in r and (r["speaker"] or r["speech_act"]):
            who = (link("People", r["speaker"]) + (f" to {link('People', r['addressee'])}" if r["addressee"] else "")) if r["speaker"] else r.get("unnamed") or "The narrator"
            votes = f" In {r['speaker_votes']} English Bibles compared, this is the speaker" if r["speaker_votes"] else ""
            others = f"; others have {', '.join(r['speaker_others'])}" if votes and r["speaker_others"] else ""
            b.append(f"## Voice\n\n{who}{', ' + r['speech_act'].replace('_', ' ') if r['speech_act'] else ''}." + (votes + others + "." if votes else ""))
        elif r["speaker"]:
            b.append("## Voice\n\n" + f"{link('People', r['speaker'])}"
                     + (f" to {link('People', r['addressee'])}" if r["addressee"] else "")
                     + f", {r['speech_act'].replace('_', ' ')} (confidence: {r['speaker_level']})"
                     + (". Speaker carried over from an earlier verse." if r["speaker_inferred"] else "."))
        if r["proposal"]:
            b.append(f"Suggested new label: {r['proposal']}")
        if r.get("words"):
            b.append("> [!note]- Original words\n" + "\n".join(
                "> " + x for x in table(["Word", "Dictionary form", "Part of speech"],
                                        [[w["word"], w["lemma"], POS.get(w["pos"], w["pos"])] for w in r["words"]]).splitlines()))
        if late:
            b.append("## Needs another look for\n\n" + "\n".join(
                f"- {link('Themes', self.versions.names[c['label']])}: " + (f"rule changed in version {c['version']}. {c['what']}" if c["how"] != "new" else f"theme added in version {c['version']}")
                for c in late))
        self.files[f"Verses/{book['short']}/{name}.md"] = note(props, "\n\n".join(b))

    def vlink(self, book: dict, r: dict) -> str:
        return f"[[Verses/{book['short']}/{note_name(book, r)}|{book['short']} {r['ref']}]]"

    def chapter(self, book: dict, c: int, rows: list[dict]) -> None:
        g = [r for r in rows if r["in_greek"]]
        done = [r for r in g if r["status"] == "labelled"]
        th = collections.Counter(t["label"] for r in g for t in r["themes"])
        sp = collections.Counter(r["speaker"] for r in g if r["speaker"])
        body = [f"# {book['short']} {c}", f"{len(done)} of {len(g)} verses fully labelled."]
        if th:
            body.append("## Most frequent themes\n\n" + table(["Theme", "Verses"], [[link("Themes", k), n] for k, n in th.most_common(8)]))
        if sp:
            body.append("## Who speaks\n\n" + table(["Speaker", "Verses"], [[link("People", k), n] for k, n in sp.most_common(8)]))
        if rows[0].get("chapter_english"):
            body.append(f"## In English\n\n{rows[0]['chapter_english']}\n\n*{book['chapter_english']['credit']}*")
        body.append("## Verses\n\n" + table(["Verse", "Speaker", "Main theme", "Confidence", "Review"], [
            [self.vlink(book, r), r["speaker"], r["themes"][0]["label"] if r["themes"] else "",
             r["confidence"] if r["agents"] else r["status"], "yes" if r["review"] else ""] for r in rows]))
        self.files[f"Books/{book['short']} chapters/{book['short']} {c}.md"] = note(
            {"book": link("Books", book["short"]), "chapter_no": c, "verses": len(g), "labelled": len(done),
             "needs_review": sum(r["review"] for r in g)}, "\n\n".join(body))

    def label_notes(self) -> None:
        uses = collections.defaultdict(list)
        for book, rows in self.books:
            for r in rows:
                for t in r["themes"] + r["topics"]:
                    uses[t["id"]].append((t, book, r))
        for folder, items, gkey in (("Themes", self.cb.themes["themes"], "domain"), ("Topics", self.cb.topics["topics"], "group")):
            for t in items:
                u = sorted(uses[t["id"]], key=lambda x: (-x[0]["salience"], LEVELS.index(x[0]["level"]), x[2]["id"]))
                grp = self.domains[t[gkey]] if gkey == "domain" else t[gkey]
                body = [f"# {t['label']}", t["definition"], f"**Includes:** {t['include']}", f"**Does not include:** {t['exclude']}"]
                body.append("## Verses\n\n" + (table(["Verse", "Weight", "Confidence", "Original words", "ASV"], [
                    [self.vlink(b, r), WORD.get(x["salience"], ""), x["level"], x["span"], r.get("asv", "")] for x, b, r in u])
                    if u else "None yet."))
                self.files[f"{folder}/{safe(t['label'])}.md"] = note(
                    {"id": t["id"], "domain" if gkey == "domain" else "group": grp, "verses": len(u),
                     "high_confidence": sum(x["level"] == "high" for x, _, _ in u)}, "\n\n".join(body))

    def people(self) -> None:
        roles: dict[str, dict[str, list]] = collections.defaultdict(lambda: collections.defaultdict(list))
        for book, rows in self.books:
            for r in rows:
                if r["speaker"]:
                    roles[r["speaker"]]["speaks"].append((book, r))
                if r["addressee"]:
                    roles[r["addressee"]]["is spoken to"].append((book, r))
                for n in dict.fromkeys(m["name"] for m in r["mentions"] if m["name"]):
                    roles[n]["is mentioned"].append((book, r))
        seen: dict[str, str] = {}
        for name in sorted(roles):
            key = safe(name).lower()  # Windows file names ignore case
            if key in seen:
                continue
            seen[key] = name
            v = roles[name]
            body = [f"# {name}"] + [f"## {name} {k}\n\n" + ", ".join(self.vlink(b, r) for b, r in v[k])
                                    for k in ("speaks", "is spoken to", "is mentioned") if v[k]]
            self.files[f"People/{safe(name)}.md"] = note({k.replace(" ", "_"): len(v[k]) for k in
                                                          ("speaks", "is spoken to", "is mentioned")}, "\n\n".join(body))

    def dashboard(self) -> None:
        b = ["# Dashboard", f"Built {self.stamp}. This vault is rebuilt from the results, so keep your own writing in `My notes`."]
        rows = []
        for book, rs in self.books:
            g = [r for r in rs if r["in_greek"]]
            done = sum(r["status"] == "labelled" for r in g)
            chapters = {r["chapter"] for r in g}
            full = sum(all(r["status"] == "labelled" for r in g if r["chapter"] == c) for c in chapters)
            rows.append([link("Books", book["short"]), f"{full} of {len(chapters)}", f"{done} of {len(g)}", pct(done, len(g)),
                         sum(r["review"] for r in g)])
        b.append("## Books\n\n" + table(["Book", "Chapters done", "Verses done", "Done", "To review"], rows))
        lists = []
        for book, rs in self.books:
            n = sum(bool(self.checks(book, r)) for r in rs)
            if book["id"] in self.versions.books and any(r["model"] for r in rs):
                todo = [link("Themes", self.versions.names[c["label"]]) + (" (rule changed)" if c["how"] != "new" else " (partly done)" if c["partly"] else "") for c in self.versions.checks(book["id"])]
                lists.append([link("Books", book["short"]), str(self.versions.books[book["id"]]["themes"]), n, ", ".join(todo) or "Up to date"])
        if lists:
            b.append(f"## Which books need another look\n\nThe theme list is at version {self.versions.current}. A book labelled with an older list was never read for the newer themes.\n\n"
                     + table(["Book", "Labelled with", "Verses to check", "Still to check for"], lists))
        dom = {d: collections.Counter() for d in self.domains}
        for _, rs in self.books:
            for r in rs:
                for d in {t["group"] for t in r["themes"]}:
                    dom[d]["verses"] += 1
                for t in r["themes"]:
                    dom[t["group"]][t["level"]] += 1
                    dom[t["group"]]["labels"] += 1
        b.append("## Theme domains\n\n" + table(["Domain", "Verses", "High", "Medium", "Low", "No second opinion"], [
            [self.domains[d], c["verses"], *(pct(c[lv], c["labels"]) for lv in LEVELS)] for d, c in dom.items()]))
        m = [[k.capitalize() if k != "norms" else "Rules", lv, pct(*v) if v[1] >= 10 else "too few to say", v[1]] for k, d in self.measured.items() for lv, v in d.items() if v[1]]
        b.append("## How far to trust each level\n\n" + (
            "Share of labels that match the reference labels made by stronger Claude models. This shows agreement with "
            "those models, not scholarly truth.\n\n" + table(["Labels", "Confidence", "Match", "Checked"], m)
            if m else "No reference labels yet."))
        p, s = (self.cfg.get(k) or {} for k in ("primary", "second"))
        two = [r for _, rs in self.books for r in rs if "reasons" in r and r["status"] == "labelled"]
        if two:
            from .panel import READERS
            n, names = len(two), {"R2": "Themes and topics", "R3": "Rules and advice", "R5": "Kind of speech and groups"}
            b[-1] = ("## How the labels were made\n\nTwo models read every verse without seeing each other's answer. A third, "
                     "stronger model decided where they differed, without knowing whose answer was whose. "
                     "High: both readers gave the label. Medium: one did, and the judge kept it. Low: the judge found two readings equally "
                     "possible; if it concerns a rule or a central label, the verse is marked for review. This measures agreement between models, not scholarly truth.\n\n"
                     + table(["Labels", "Readers agreed", "Judge decided", "Still open"], [
                         [names[k], pct(sum(k in r["agreed"] for r in two), n), sum(k in r["reasons"] for r in two),
                          sum(k in r["open"] for r in two)] for k in names]))
            b.append(f"## Models\n\n- Readers: {READERS[0][0]} and {READERS[1][0]}\n- Judge: claude-fable-5-2\n"
                     "- Speakers: seven published English Bibles (Clear Bible, CC BY 4.0)\n- People: MACULA Greek (Biblica, CC BY 4.0)")
        else:
            b.append(f"## Models\n\n- Labels: {p.get('model') or 'not chosen yet'}\n- Second opinion: {s.get('model') or 'not chosen yet'}")
        b.append("## All verses\n\n![[Dashboard/Verses.base]]")
        self.files["Dashboard.md"] = note({"built": self.stamp}, "\n\n".join(b))
        cols = ["file.name", "note.speaker", "note.themes", "note.confidence", "note.needs_review", "note.status"]
        views = [{"type": "table", "name": "All verses", "order": list(cols)},
                 {"type": "table", "name": "To review", "filters": {"and": ["needs_review == true"]}, "order": list(cols)},
                 {"type": "table", "name": "Needs another look", "filters": {"and": ["needs_recheck == true"]}, "order": [*cols, "note.check_for"]},
                 {"type": "table", "name": "High confidence", "filters": {"and": ['confidence == "high"']}, "order": list(cols)},
                 {"type": "table", "name": "By speaker", "groupBy": {"property": "note.speaker", "direction": "ASC"}, "order": list(cols)},
                 {"type": "table", "name": "Not done yet", "filters": {"and": ['status != "labelled"']}, "order": list(cols)}]
        views += [{"type": "table", "name": d, "filters": {"and": [f'domains.contains("{d}")']}, "order": list(cols)}
                  for d in self.domains.values()]
        self.files["Dashboard/Verses.base"] = yaml.safe_dump(
            {"filters": {"and": ['file.inFolder("Verses")']}, "views": views}, allow_unicode=True, sort_keys=False)

    def build(self) -> dict[str, str]:
        for book, rows in self.books:
            for r in rows:
                self.verse(book, r)
            chapters = sorted({r["chapter"] for r in rows})
            for c in chapters:
                self.chapter(book, c, [r for r in rows if r["chapter"] == c])
            g = [r for r in rows if r["in_greek"]]
            th = collections.Counter(t["label"] for r in g for t in r["themes"])
            self.files[f"Books/{book['short']}.md"] = note(
                {"title": book["title"], "tradition": book["tradition"], "verses": len(g),
                 "labelled": sum(r["status"] == "labelled" for r in g)},
                f"# {book['short']}\n\n{book['title']}\n\n{book.get('credit', '')}\n\n## Most frequent themes\n\n"
                + (table(["Theme", "Verses"], [[link("Themes", k), n] for k, n in th.most_common(15)]) if th else "None yet.")
                + "\n\n## Chapters\n\n" + "\n".join(f"- [[Books/{book['short']} chapters/{book['short']} {c}|{book['short']} {c}]]" for c in chapters))
        self.label_notes()
        self.people()
        self.dashboard()
        return self.files


def write(root: pathlib.Path, files: dict[str, str]) -> dict[str, int]:
    """Write changed files only, and remove files this script wrote earlier that no longer belong."""
    man = root / MANIFEST
    if root.exists() and not man.exists() and any(p.name != ".obsidian" for p in root.iterdir()):
        raise SystemExit(f"{root} already holds files that this script did not write. Choose an empty folder.")
    old = json.loads(man.read_text(encoding="utf-8")) if man.exists() else []
    clash = [n for n in files if n not in old and (root / n).exists()]
    if clash:
        raise SystemExit(f"These files are yours, and the script would overwrite them: {', '.join(clash[:5])}. Rename them first.")
    root.mkdir(parents=True, exist_ok=True)
    # The list is saved before anything is written, so a stopped run still knows which files are its own.
    man.write_text(json.dumps(sorted(set(old) | set(files))), encoding="utf-8")
    n = {"written": 0, "unchanged": 0, "removed": 0}
    for name, text in files.items():
        path = root / name
        if path.exists() and path.read_text(encoding="utf-8") == text:
            n["unchanged"] += 1
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        n["written"] += 1
    for name in set(old) - set(files):
        if (root / name).exists():
            (root / name).unlink()
            n["removed"] += 1
    man.write_text(json.dumps(sorted(files)), encoding="utf-8")
    (root / "My notes").mkdir(exist_ok=True)
    return n
