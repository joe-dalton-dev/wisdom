"""Our own close translation of a Greek book (John so far), by chapter: python -m pipeline.translate <command> --chapters 2-21

  draft     translate the verses that have no good draft yet (costs money; stops at --max-usd)
  check     a second model reads the drafts and corrects real faults (costs money; same limit)
  estimate  what draft would cost; sends nothing
  status    verses done, checked and refused, and the money spent
  export    write the file the site reads (see pipeline/readings.py)

Greek and common translation come from the book's results.sqlite, the differences between editions from SBLGNT's own
notes. Plain code checks every reply: each Greek word covered once, each marked phrase really there. A verse that fails
is asked for again. Everything is kept in --out, so a command can be stopped and run again without paying twice.
"""
from __future__ import annotations

import argparse
import html
import json
import pathlib
import re
import sqlite3
import sys
import time
import urllib.request

import yaml

from . import commentary, readings
from .assemble import ROOT, sha256
from .runner import cost_usd, load_prices, text_of, usage_of

AGREES = "Clear, and the common translation agrees"
APPARATUS = "https://raw.githubusercontent.com/LogosBible/SBLGNT/489e9591fcb25c7d13c953247376aec4e3b5f431/data/sblgntapp/xml/John.xml"
PER_CALL, AROUND, TRIES = 8, 3, 3
FIRST_GUESS = 1500  # output tokens a verse, thinking included, until there are real ones to go by


def _schema(check: bool) -> dict:
    text, many = {"type": "string"}, {"type": "array", "items": {"type": "string"}}
    pair = lambda a, b: {"type": "array", "items": {"type": "object", "properties": {a: text, b: text},  # noqa: E731
                                                    "required": [a, b], "additionalProperties": False}}
    p = {"ref": text, **({"why": text} if check else {}), "ours": text, "words": pair("greek", "english"),
         "status": {"type": "string", "enum": list(readings.STATUS)}, "label": text, "greek_marks": many, "ours_marks": many,
         "common_marks": many, "notes": pair("title", "text")}
    verse = {"type": "object", "properties": p, "required": list(p), "additionalProperties": False}
    return {"type": "object", "properties": {"verses": {"type": "array", "items": verse}}, "required": ["verses"], "additionalProperties": False}


def curly(s: str) -> str:
    s = re.sub(r'(^|[\s(\[“‘])"', r"\1“", s).replace('"', "”")
    return re.sub(r"(^|[\s(\[“])'", r"\1‘", s).replace("'", "’")


def marked(text: str, marks: list[str]) -> str:
    """The text as HTML with each phrase in <mark>. An unknown or overlapping phrase is an error."""
    spots = []
    for m in marks:
        at = text.find(m)
        if not m or at < 0:
            raise ValueError(f"marked words not found: {m!r}")
        spots.append((at, at + len(m)))
    out, last = "", 0
    for a, b in sorted(set(spots)):
        if a < last:
            raise ValueError("marked words overlap")
        out += html.escape(text[last:a], quote=False) + "<mark>" + html.escape(text[a:b], quote=False) + "</mark>"
        last = b
    return out + html.escape(text[last:], quote=False)


def finish(v: dict, greek: str, common: str, words: bool = True) -> dict:
    """A record in the form pipeline/readings.py reads; ValueError if it breaks a rule. words=False: the site shows the published word list."""
    ours = curly(v["ours"].strip())
    pairs = [[re.sub(r"[^\w\s’ʼ᾽']", "", w["greek"]).strip(), w["english"].strip()] for w in v["words"]]
    if words and readings._bare(" ".join(w for w, _ in pairs)) != readings._bare(greek):
        raise ValueError("the word-by-word line does not cover the verse")
    if not ours or not all(e for _, e in pairs):
        raise ValueError("an empty translation")
    notes = [[n["title"].strip(), curly(n["text"].strip())] for n in v["notes"]]
    if v["status"] == "agrees":
        return {"ref": v["ref"], "status": "agrees", "label": AGREES, "greek_html": html.escape(greek, quote=False),
                "ours_html": html.escape(ours, quote=False), "web_html": html.escape(common, quote=False), "words": pairs, "notes": []}
    if not 1 <= len(notes) <= 3 or not all(a and b for a, b in notes):
        raise ValueError("needs one to three notes")
    if any(re.search(r"<(?!/?[bi]>)|—| – ", a + b) for a, b in notes):
        raise ValueError("a dash or a tag in a note")
    if not (v["greek_marks"] or v["ours_marks"] or v["common_marks"]):
        raise ValueError("nothing is marked")
    return {"ref": v["ref"], "status": v["status"], "label": v["label"].strip(), "greek_html": marked(greek, v["greek_marks"]),
            "ours_html": marked(ours, [curly(m) for m in v["ours_marks"]]), "web_html": marked(common, v["common_marks"]),
            "words": pairs, "notes": notes}


class Book:
    def __init__(self, a):
        self.out = pathlib.Path(a.out)
        self.out.mkdir(parents=True, exist_ok=True)
        self.card = yaml.safe_load((ROOT / "agents/T1_translate.yaml").read_text(encoding="utf-8"))
        self.prices = load_prices()
        c = sqlite3.connect(f"file:{pathlib.Path(a.db).as_posix()}?mode=ro", uri=True)
        self.verses = [{"ref": f"{ch}:{v}", "chapter": int(ch), "greek": g, "common": w or ""} for ch, v, g, w in c.execute(
            "SELECT chapter, verse, greek, web FROM verses WHERE book = ? AND greek <> '' ORDER BY CAST(chapter AS INT), CAST(verse AS INT)", (a.book,))]
        c.close()
        if not self.verses:
            sys.exit(f"No verses of {a.book} in {a.db}.")
        self.by_ref = {v["ref"]: v for v in self.verses}
        app = self.out / "apparatus.xml"
        if not app.exists():
            with urllib.request.urlopen(APPARATUS, timeout=60) as r:
                app.write_bytes(r.read())
        notes = yaml.safe_load((ROOT / "config/commentary.yaml").read_text(encoding="utf-8"))["sources"]
        editions = next(x["editions"] for x in notes if x["reader"] == "textual")
        for ch in {v["chapter"] for v in self.verses}:
            for verse, here, who, others in commentary.read_textual(app, ch, editions):
                if v := self.by_ref.get(f"{ch}:{verse}"):
                    v.setdefault("text", []).append(f"printed here: {here} ({who}). " + "; ".join(f"{b} {a}" for a, b in others))

    # ---- what is on disk ----
    def rows(self, name: str) -> list[dict]:
        p = self.out / f"{name}.jsonl"
        return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines()] if p.exists() else []

    def add(self, name: str, rows: list[dict]):
        with (self.out / f"{name}.jsonl").open("a", encoding="utf-8") as f:
            f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)

    def spent(self) -> float:
        return sum(r["usd"] for r in self.rows("calls"))

    def drafts(self) -> dict:
        return {r["ref"]: r["raw"] for r in self.rows("drafts")}

    def final(self) -> dict:
        """ref -> finished record; a correction by the checker takes the place of the draft."""
        raw = self.drafts() | {r["ref"]: r["raw"] for r in self.rows("corrections")}
        return {k: finish(v, self.by_ref[k]["greek"], self.by_ref[k]["common"]) for k, v in raw.items()}

    # ---- requests ----
    def request(self, stage: str, refs: list[str], model: str, effort: str) -> dict:
        at = [i for i, v in enumerate(self.verses) if v["ref"] in refs]
        near = self.verses[max(0, at[0] - AROUND):at[-1] + 1 + AROUND]
        drafts = self.drafts() if stage == "check" else {}
        lines = []
        for v in near:
            target = v["ref"] in refs
            lines += [f"{'TARGET' if target else 'CONTEXT'} {v['ref']}", f"Greek: {v['greek']}", f"Common translation: {v['common'] or '(this verse is not in it)'}"]
            if target:
                lines += [f"TEXT NOTE: {t}" for t in v.get("text", [])]
                if stage == "check":
                    lines.append("DRAFT: " + json.dumps(drafts[v["ref"]], ensure_ascii=False))
            lines.append("")
        system = self.card["task"] if stage == "draft" else self.card["check"] + "\nTHE TRANSLATOR'S RULES\n\n" + self.card["task"]
        return {"model": model, "max_tokens": self.card["max_tokens"],
                "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                "messages": [{"role": "user", "content": "\n".join(lines)}],
                "output_config": {"effort": effort, "format": {"type": "json_schema", "schema": _schema(stage == "check")}}}

    def todo(self, stage: str, chapters: set[int]) -> list[list[str]]:
        """Groups of neighbouring verses still to do. A verse that failed TRIES times is left for a person."""
        drafts, tried = self.drafts(), {}
        for r in self.rows("refused"):
            if r["stage"] == stage:
                tried[r["ref"]] = tried.get(r["ref"], 0) + 1
        done = set(drafts) if stage == "draft" else {x for r in self.rows("calls") if r["stage"] == "check" and r["ok"] for x in r["refs"]}
        groups = []
        for ch in sorted(chapters):
            refs = [v["ref"] for v in self.verses if v["chapter"] == ch and v["ref"] not in done and tried.get(v["ref"], 0) < TRIES
                    and (stage == "draft" or v["ref"] in drafts)]
            groups += [refs[i:i + PER_CALL] for i in range(0, len(refs), PER_CALL)]
        return groups

    def estimate(self, stage: str, groups: list[list[str]], model: str, effort: str, mode: str) -> float:
        past = [r for r in self.rows("calls") if r["stage"] == stage and r["model"] == model]
        n = sum(len(r["refs"]) for r in past)
        each = 1.2 * sum(r["usage"]["output"] for r in past) / n if n else FIRST_GUESS
        size = sum(len(json.dumps(self.request(stage, g, model, effort), ensure_ascii=False)) for g in groups)
        return cost_usd({"input": size // 2, "output": int(each * sum(map(len, groups)))}, model, mode, self.prices)  # Greek takes about 2 characters a token

    # ---- replies ----
    def take(self, stage: str, refs: list[str], message, mode: str, model: str):
        usage = usage_of(message)
        ok, good, bad = message.stop_reason == "end_turn", [], []
        try:
            found = {v["ref"]: v for v in json.loads(text_of(message))["verses"]} if ok else {}
        except (ValueError, KeyError):
            ok, found = False, {}
        for ref in refs:
            v = found.get(ref)
            if v is None:
                if stage == "draft" or not ok:
                    bad.append({"stage": stage, "ref": ref, "error": "missing" if ok else f"no usable reply ({message.stop_reason})"})
                continue
            try:
                finish(v, self.by_ref[ref]["greek"], self.by_ref[ref]["common"])
                good.append({"ref": ref, "raw": v, "model": model, "card": self.card["version"]})
            except ValueError as e:
                bad.append({"stage": stage, "ref": ref, "error": str(e), "raw": v})
        # Replies first, then the bill: if this is cut off in between, the same reply is collected again.
        self.add("drafts" if stage == "draft" else "corrections", good)
        self.add("refused", bad)
        self.add("calls", [{"stage": stage, "refs": refs, "ok": ok, "model": model, "mode": mode, "id": message.id, "usage": usage,
                            "usd": cost_usd(usage, model, mode, self.prices)}])
        print(f"  {refs[0]} to {refs[-1]}: {len(good)} {'translated' if stage == 'draft' else 'corrected'}, {len(bad)} refused", flush=True)

    def collect(self, client):
        closed = {r["batch"] for r in self.rows("closed")}
        for b in self.rows("batches"):
            if b["batch"] in closed:
                continue
            while client.messages.batches.retrieve(b["batch"]).processing_status != "ended":
                print("  waiting for the batch; stopping and running the same command again is safe", flush=True)
                time.sleep(60)
            seen = {r["id"] for r in self.rows("calls")}
            for r in client.messages.batches.results(b["batch"]):
                refs = b["groups"][r.custom_id]
                if r.result.type != "succeeded":
                    self.add("refused", [{"stage": b["stage"], "ref": x, "error": r.result.type} for x in refs])
                    print(f"  {refs[0]} to {refs[-1]}: {r.result.type}: {getattr(r.result, 'error', '')}")
                elif r.result.message.id not in seen:
                    self.take(b["stage"], refs, r.result.message, "batch", b["model"])
            self.add("closed", [{"batch": b["batch"]}])

    def run(self, stage: str, a):
        import anthropic
        client = anthropic.Anthropic(max_retries=4)
        self.collect(client)
        for _ in range(TRIES):
            groups = self.todo(stage, a.chapters)
            if not groups:
                break
            est, spent = self.estimate(stage, groups, a.model, a.effort, "batch"), self.spent()
            print(f"{sum(map(len, groups))} verses in {len(groups)} calls to {a.model}, about ${est:.2f}. Spent so far ${spent:.2f}, limit ${a.max_usd:.2f}.")
            if spent + est > a.max_usd:
                sys.exit("Stopped: this could pass the limit. Take fewer chapters.")
            named = {f"{stage}-{sha256(g)[:24]}": g for g in groups}
            batch = client.messages.batches.create(requests=[
                {"custom_id": k, "params": self.request(stage, g, a.model, a.effort)} for k, g in named.items()])
            self.add("batches", [{"batch": batch.id, "stage": stage, "model": a.model, "groups": named}])
            self.collect(client)
        self.status(a.chapters)

    def status(self, chapters: set[int]):
        want = [v["ref"] for v in self.verses if v["chapter"] in chapters]
        done, fixed = self.drafts(), {r["ref"] for r in self.rows("corrections")}
        print(f"{sum(r in done for r in want)} of {len(want)} verses translated, {sum(r in fixed for r in want)} corrected by the checker. Spent ${self.spent():.2f}.")
        for ref in want:
            if ref not in done:
                errors = [r["error"] for r in self.rows("refused") if r["ref"] == ref]
                print(f"  missing {ref}: {'; '.join(errors) or 'not asked yet'}")


def chapters(s: str) -> set[int]:
    a, _, b = s.partition("-")
    return set(range(int(a), int(b or a) + 1))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["draft", "check", "estimate", "status", "export"])
    ap.add_argument("--book", default="john")
    ap.add_argument("--chapters", type=chapters, required=True, help="2 or 2-21")
    ap.add_argument("--db", default="data/john/results.sqlite")
    ap.add_argument("--out", default="data/translate/john")
    ap.add_argument("--model", help="default: the card's model")
    ap.add_argument("--effort", choices=["low", "medium", "high"])
    ap.add_argument("--max-usd", type=float, default=0.0, help="hard stop for everything spent in --out")
    a = ap.parse_args(argv)
    b = Book(a)
    a.model, a.effort = a.model or b.card["model"], a.effort or b.card["effort"]
    if a.command in ("draft", "check"):
        b.run(a.command, a)
    elif a.command == "estimate":
        groups = b.todo("draft", a.chapters)
        print(f"{sum(map(len, groups))} verses, about ${b.estimate('draft', groups, a.model, a.effort, 'batch'):.2f}")
    elif a.command == "status":
        b.status(a.chapters)
    else:
        found = b.final()
        rows = [found[v["ref"]] for v in b.verses if v["ref"] in found and v["chapter"] in a.chapters]
        path = b.out / f"{a.book}.json"
        path.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{path}: {len(rows)} verses")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
