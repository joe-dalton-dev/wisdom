"""The volunteer kit: label part of a book on your own Claude plan. python -m pipeline.kit <command>

For volunteers (kit/README.md explains each step):
  books                      the books that are open, and how many parts each has
  run BOOK PART --name "..." label one part with Claude Code, then write the file to send in. Safe to stop and repeat.

For the maintainer (nothing a volunteer sends is trusted):
  check FILE                 check a file against our own copy of the text, and write a sample to read. Stores nothing.
  recheck FILE               label a few passages again on your own plan and compare. Uses your plan, stores nothing.
  accept FILE                check again, then add the part to data/kit/accepted
  progress BOOK              which parts are in

The method is that of pipeline/panel.py: the same cards, theme list, two readers and judge. Only the way to Claude
differs: each request goes through the Claude Code program that the volunteer has installed and signed in to
themselves. The kit never sees a password, a key or a sign-in.
"""
from __future__ import annotations

import argparse
import collections
import datetime
import hashlib
import json
import os
import pathlib
import random
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import urllib.request

import yaml

from . import edition, panel
from .assemble import ROOT, Agent, Codebook, sha256
from .gold import _jsonl, _latest, _write
from .verify import verify

FORMAT = 1
HOME = pathlib.Path("data/kit")
SEND_TO = "hello@firstscrolls.com"
ROUNDS = 3  # tries per window; later ones ask only for what is missing
OLDEST = (2, 1, 290)  # the first Claude Code that can use the judge's model
TIMEOUT = 900  # seconds for one request
MAX_BYTES = 5_000_000  # a part of 50 passages is well under 1 MB
MAX_TEXT = 600  # letters in any one piece of text in an answer
SAMPLE = 10
AGREED = ("I made these labels with the First Scrolls kit on my own Claude account and did not change them. First Scrolls "
          "may use, change and show them, and may credit me by the name above. I will not publish or reuse them.")
JUDGE_MODEL = "claude-fable-5-2"
READER_STEPS = [(card, model, effort) for card in panel.STEPS for model, effort in panel.READERS]


# ---------- books and parts ----------
def catalogue(path: pathlib.Path = ROOT / "kit/books.yaml") -> dict[str, dict]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    return {b["id"]: {**b, "url": data["sources"][b["source"]] + b["edition"]} for b in data["books"]}


def pick(books: dict, book_id: str) -> dict:
    if book_id not in books:
        sys.exit(f"There is no book {book_id!r} in the kit. Open books: {', '.join(books)}")
    return books[book_id]


def fetch(book: dict, home: pathlib.Path) -> pathlib.Path:
    """The text from its source, once. edition.split_book refuses a file whose hash differs."""
    root = home / "texts"
    path = root / book["edition"]
    if not path.exists():
        print(f"Downloading {book['title']} ({book['credit']})")
        with urllib.request.urlopen(book["url"], timeout=60) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != book["sha256"]:
            sys.exit(f"The file at {book['url']} is not the text this kit was made for. Please open an issue.")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return root


def split(book: dict, home: pathlib.Path) -> list[dict]:
    """All windows of the book, cut the same way on every computer."""
    cfg = {"edition_root": str(fetch(book, home)), "out_dir": str(home / "split"), "books": [book]}
    edition.run_split(cfg)
    return _jsonl(home / "split" / book["id"] / "windows_sentence.jsonl")


def part_count(book: dict, windows: list[dict]) -> int:
    return min(book.get("parts", 10 ** 6), -(-len(windows) // book["part"]))


def part_windows(book: dict, windows: list[dict], part: int) -> list[dict]:
    n = part_count(book, windows)
    if not 1 <= part <= n:
        sys.exit(f"{book['id']} has parts 1 to {n}.")
    return windows[(part - 1) * book["part"]:part * book["part"]]


def agents() -> dict[tuple[str, str], Agent]:
    cb = Codebook()
    out = {(c, m): Agent(c, cb, model=m, effort=e) for c, m, e in READER_STEPS}
    out |= {(j, JUDGE_MODEL): Agent(j, cb) for j in panel.STEPS.values()}
    wrong = [a.card["id"] for (_, m), a in out.items() if a.model != m]
    assert not wrong, f"cards with another model than the kit expects: {wrong}"
    return out


def instructions(ags: dict) -> str:
    """One hash over every card, the theme list, the models and the answer formats."""
    return sha256({f"{c}@{m}": a.fixed_hash for (c, m), a in ags.items()})


# ---------- what an answer may hold ----------
def _bad_text(s: str) -> str:
    if len(s) > MAX_TEXT:
        return f"longer than {MAX_TEXT} letters"
    if re.search(r"[<>]|://|www\.|\]\(", s, re.I):
        return "holds a link or markup"
    if any(unicodedata.category(c) in ("Cc", "Cf", "Co", "Cs") for c in s if c not in "\u200c\u200d"):  # Indian scripts use these two
        return "holds invisible or control characters"
    return ""


def misfits(node, schema: dict, where: str = "answer") -> list[str]:
    """Where an answer breaks its schema: a wrong type, a missing or unknown field, a value not on the list, odd text."""
    kind = schema.get("type")
    if kind == "object":
        if not isinstance(node, dict):
            return [f"{where} is not an object"]
        known = schema.get("properties", {})
        out = [f"{where}: {k} is missing" for k in schema.get("required", []) if k not in node]
        out += [f"{where}: unknown field {str(k)[:40]!r}" for k in node if k not in known]
        return out + [m for k, v in node.items() if k in known for m in misfits(v, known[k], f"{where}.{k}")]
    if kind == "array":
        if not isinstance(node, list) or len(node) > 60:
            return [f"{where} is not a list of at most 60"]
        return [m for i, v in enumerate(node) for m in misfits(v, schema["items"], f"{where}[{i}]")]
    want = {"string": str, "number": (int, float), "integer": int, "boolean": bool}[kind]
    if not isinstance(node, want) or (isinstance(node, bool) and kind != "boolean"):
        return [f"{where} is not a {kind}"]
    if "enum" in schema and node not in schema["enum"]:
        return [f"{where}: {str(node)[:40]!r} is not on the list"]
    if kind == "string" and (why := _bad_text(node)):
        return [f"{where} {why}"]
    return []


def examine(agent: Agent, window: dict, records, enums: dict) -> tuple[list[dict], list[str]]:
    """(records that pass, what is wrong with the others). The same check for the volunteer and for the maintainer."""
    if not isinstance(records, list):
        return [], ["the answer is not a list of records"]
    item, good, bad = agent.schema["properties"]["records"]["items"], [], []
    for r in records:
        if why := misfits(r, item):
            bad += why
        else:
            good.append(r)
    res = verify(agent.short, window, json.dumps({"records": good}), enums)
    bad += [f"{r['record'].get('unit_id')}: {p}" for r in res["rejected"] for p in r["problems"]]
    clean = [{k: v for k, v in r.items() if not k.startswith("_")} for r in res["accepted"]]
    return clean, bad


# ---------- asking Claude ----------
class Stop(Exception):
    """Nothing more can be done now. Answers so far are kept."""


def find_claude() -> str:
    # The installer's own folder is not always on the PATH, above all on Windows.
    exe = shutil.which("claude") or shutil.which("claude", path=str(pathlib.Path.home() / ".local" / "bin"))
    if not exe:
        raise Stop("Claude Code is not installed. Get it from https://code.claude.com, run `claude` once and sign in.")
    if exe.lower().endswith((".cmd", ".bat", ".ps1")):
        raise Stop("This Claude Code was installed through npm, which breaks long requests on Windows. Install it with the "
                   "Windows installer from https://code.claude.com and try again.")
    # Asked first, so that nobody spends their plan on the readers and is stopped at the judge.
    said = subprocess.run([exe, "--version"], capture_output=True, text=True, encoding="utf-8", timeout=60).stdout
    found = re.search(r"(\d+)\.(\d+)\.(\d+)", said)
    if not found or tuple(map(int, found.groups())) < OLDEST:
        raise Stop(f"The kit needs Claude Code {'.'.join(map(str, OLDEST))} or newer, and this one is {found[0] if found else 'unknown'}. "
                   "Run `claude update`, then try again.")
    return exe


def ask(exe: str, agent: Agent, window: dict, box: pathlib.Path):
    """One request in a fresh, empty Claude Code session: our instructions instead of its own, no tools, no settings,
    no memory. Returns the records, or None if this answer is no use and may be asked again."""
    system = box / "instructions.txt"
    system.write_text(agent.system, encoding="utf-8")
    cmd = [exe, "-p", "--model", agent.model, "--effort", agent.card["effort"], "--system-prompt-file", str(system),
           "--json-schema", json.dumps(agent.schema), "--output-format", "json", "--tools", "",
           "--setting-sources", "", "--disable-slash-commands", "--strict-mcp-config", "--no-session-persistence"]
    # With a key in the environment Claude Code would bill the key instead of using the plan.
    env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")}
    empty = box / "empty"
    empty.mkdir(exist_ok=True)
    try:
        p = subprocess.run(cmd, input=agent.user_message(window), capture_output=True, text=True, encoding="utf-8",
                           cwd=empty, env=env, timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        return None
    try:
        reply = json.loads(p.stdout)
    except json.JSONDecodeError:
        if "unknown option" in p.stderr:
            raise Stop(f"Your Claude Code is too old for the kit ({p.stderr.strip()[:100]}). Run `claude update` first.") from None
        raise Stop(f"Claude Code did not answer as expected: {(p.stderr or p.stdout).strip()[:400]}") from None
    if reply.get("is_error"):  # not signed in, a usage limit, or a model that the plan does not have
        said = str(reply.get("result"))[:400]
        hint = " Sign in again with `claude auth login`." if re.search("authenticat|signed in|log ?in", said, re.I) else ""
        raise Stop(f"Claude Code says: {said}{hint}")
    used = reply.get("modelUsage") or {}
    main = max(used, key=lambda m: used[m].get("outputTokens", 0), default="")
    if not main.startswith(agent.model):
        raise Stop(f"This step needs {agent.model}, but Claude Code answered with {main or 'an unknown model'}. Please "
                   "check that your plan includes the model.")
    return (reply.get("structured_output") or {}).get("records")


def out_name(card: str, model: str) -> str:
    """The file names of pipeline/panel.py, so that its code can read a volunteer's work."""
    return f"out_{card}@{model}.jsonl" if model == panel.READERS[1][0] else f"out_{card}.jsonl"


def step(exe: str, agent: Agent, wins: list[dict], out: pathlib.Path, box: pathlib.Path, enums: dict, label: str) -> None:
    for attempt in range(ROUNDS):
        have = _latest(out)
        # A window never answered is asked for as it is; later, and after a stop, only for the passages still missing.
        fresh = [w for w in wins if attempt == 0 and not any(t["id"] in have for t in w["targets"])]
        todo = fresh + panel.gap_windows(out, [w for w in wins if w not in fresh])
        for k, w in enumerate(todo, 1):
            print(f"  {label}: {k} of {len(todo)}", flush=True)
            records = ask(exe, agent, w, box)
            good, _bad = examine(agent, w, records, enums)
            with out.open("a", encoding="utf-8") as f:
                f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in good)
        if not todo:
            return
    left = len([t for w in panel.gap_windows(out, wins) for t in w["targets"]])
    if left:
        raise Stop(f"{left} passages got no usable answer at this step ({label}). Run the same command again to ask once more.")


def label(ags: dict, wins: list[dict], d: pathlib.Path, only_readers: bool = False) -> None:
    """Every step for these windows, into folder d. What is already there is not asked again."""
    exe, cb = find_claude(), Codebook()
    enums, names = cb.enums(), panel._label_names(cb)
    d.mkdir(parents=True, exist_ok=True)
    # Windows can hold on to the folder for a moment after Claude Code has closed. That must not end the run.
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        for n, (card, judge) in enumerate(panel.STEPS.items(), 1):
            for k, (model, _) in enumerate(panel.READERS, 1):
                step(exe, ags[card, model], wins, d / out_name(card, model), pathlib.Path(t), enums, f"Question {n} of 3, reader {k}")
            if not only_readers:
                step(exe, ags[judge, JUDGE_MODEL], panel.judge_windows(d, card, wins, names), d / out_name(judge, JUDGE_MODEL),
                     pathlib.Path(t), enums, f"Question {n} of 3, judge")


# ---------- the file a volunteer sends ----------
def file_name(book: str, part: int) -> str:
    return f"{book}-part-{part:02d}.json"


def pack(book: dict, part: int, wins: list[dict], ags: dict, d: pathlib.Path, name: str) -> dict:
    return {"format": FORMAT, "book": book["id"], "part": part, "text": sha256(wins), "instructions": instructions(ags),
            "codebook": Codebook().version, "name": name, "agreed": AGREED, "made": datetime.date.today().isoformat(),
            "answers": {f"{c}@{m}": list(_latest(d / out_name(c, m)).values()) for c, m in ags}}


def run(a) -> None:
    book = pick(catalogue(), a.book)
    if why := _bad_text(a.name) or ("" if 0 < len(a.name.strip()) <= 80 else "must have 1 to 80 letters"):
        sys.exit(f"The name {why}.")
    ags = agents()
    wins = part_windows(book, split(book, a.home), a.part)
    d = a.home / "work" / f"{book['id']}-part-{a.part:02d}-{instructions(ags)[:8]}"  # other instructions, another folder
    print(f"{book['title']}, part {a.part}: {sum(len(w['targets']) for w in wins)} passages. This uses your Claude plan. "
          "Stop with Ctrl+C at any time; the same command goes on where it stopped.")
    label(ags, wins, d)
    sub = pack(book, a.part, wins, ags, d, a.name.strip())
    judged(sub, wins, ags)  # the maintainer's own check, before anything is sent
    path = a.home / "send" / file_name(book["id"], a.part)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(sub, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nDone: {path.resolve()}")
    if book.get("practice"):
        print("This was the practice text, so there is nothing to send. Now pick a part of a real book.")
    else:
        print(f"By sending the file you say: \"{AGREED}\"\nThe name to credit is {a.name.strip()!r}.\n"
              f"If you agree, attach the file to an email to {SEND_TO}. Don't post it on GitHub.")


# ---------- the maintainer's side ----------
def load(path: pathlib.Path) -> dict:
    """Read a stranger's file. Only data comes out of it: no file names, no code, nothing that is unpacked."""
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("the file is larger than a part can be")
    try:
        sub = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, RecursionError) as e:
        raise ValueError(f"not a readable JSON file ({type(e).__name__})") from None
    kinds = {"format": int, "book": str, "part": int, "text": str, "instructions": str, "codebook": str, "name": str,
             "agreed": str, "made": str, "answers": dict}
    if not isinstance(sub, dict) or sub.keys() != kinds.keys():
        raise ValueError("the file does not have the fields of a submission")
    if odd := [k for k, t in kinds.items() if not isinstance(sub[k], t) or isinstance(sub[k], bool)]:
        raise ValueError(f"fields of the wrong kind: {odd}")
    if sub["format"] != FORMAT:
        raise ValueError(f"made with kit format {sub['format']}, this is {FORMAT}")
    if not 0 < len(sub["name"]) <= 80 or _bad_text(sub["name"]):
        raise ValueError("the name cannot be used")
    if sub["agreed"] != AGREED:
        raise ValueError("the statement was changed, so there is no permission to use the labels")
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", sub["made"]):
        raise ValueError("the date is not a date")
    return sub


def judged(sub: dict, wins: list[dict], ags: dict) -> tuple[dict, list[dict]]:
    """({step: records}, final labels), worked out here from the readers' answers. Raises on anything that does not fit.

    The final labels are never taken from the file, only the answers they follow from."""
    if sub["text"] != sha256(wins):
        raise ValueError("the text is not the one we have for this part")
    if sub["instructions"] != instructions(ags):
        raise ValueError(f"made with other instructions or another theme list ({sub['codebook'][:60]!r}, here {Codebook().version}). "
                         "Check out the commit the volunteer used, or ask for the part again")
    if set(sub["answers"]) != {f"{c}@{m}" for c, m in ags}:
        raise ValueError("steps are missing or unknown")
    cb, clean, problems = Codebook(), {}, []
    enums, names = cb.enums(), panel._label_names(cb)
    targets = [t for w in wins for t in w["targets"]]
    whole = {"targets": targets, "context_before": [], "context_after": []}
    with tempfile.TemporaryDirectory() as t:
        cfg = {"out_dir": t}
        d = panel.panel_dir(cfg) / sub["book"]
        for card, judge in panel.STEPS.items():
            for c, m in [(card, m) for m, _ in panel.READERS] + [(judge, JUDGE_MODEL)]:
                got, bad = examine(ags[c, m], whole, sub["answers"][f"{c}@{m}"], enums)
                problems += [f"{c}@{m}: {b}" for b in bad]
                due = {x["id"] for w in panel.judge_windows(d, card, wins, names) for x in w["targets"]} if c == judge else {x["id"] for x in targets}
                have = {r["unit_id"] for r in got}
                problems += [f"{c}@{m}: {len(due - have)} passages are missing"] * bool(due - have)
                clean[f"{c}@{m}"] = [r for r in got if r["unit_id"] in due]
                _write(d / out_name(c, m), clean[f"{c}@{m}"])
        if problems:
            raise ValueError(f"{len(problems)} problems:\n  " + "\n  ".join(problems[:20]))
        summary = panel.decide(cfg, sub["book"])
        rows = _jsonl(d / "decided.jsonl")
    if summary["unsettled"] or summary["complete"] != len(targets):
        raise ValueError(f"the labels are not complete: {summary}")
    return clean, rows


def received(a) -> tuple[dict, dict, list[dict], dict, dict, list[dict]]:
    try:
        sub = load(a.file)
        book, ags = pick(catalogue(), sub["book"]), agents()
        wins = part_windows(book, split(book, a.home), sub["part"])
        clean, rows = judged(sub, wins, ags)
    except ValueError as e:
        sys.exit(f"REFUSED: {e}")
    return sub, book, wins, ags, clean, rows


def show(row: dict, text: str, names: dict) -> str:
    out = [f"[{row['unit_id']}] {text}", f"  {row['speech_act']}, {row['force']}"]
    out += [f"  {names[t['id']]} ({t['level']}, {t['salience']}): {t['span']}" for k in ("themes", "topics") for t in row[k]]
    out += [f"  Rule ({n['level']}): {n['modality']}, {n['action']}: {n['span']}" for n in row["norms"]]
    return "\n".join(out + [f"  Judge: {r}" for r in row["reasons"].values()])


def check(a) -> None:
    sub, book, wins, _, _, rows = received(a)
    text = {t["id"]: t["text"] for w in wins for t in w["targets"]}
    names, path = panel._label_names(Codebook()), a.home / "check" / file_name(book["id"], sub["part"]).replace(".json", "-sample.txt")
    path.parent.mkdir(parents=True, exist_ok=True)
    drawn = random.SystemRandom().sample(rows, min(SAMPLE, len(rows)))  # nobody can know beforehand which are read
    path.write_text("\n\n".join(show(r, text[r["unit_id"]], names) for r in drawn) + "\n", encoding="utf-8")
    themes = collections.Counter(names[t["id"]] for r in rows for t in r["themes"])
    print(f"The form is right: {book['id']} part {sub['part']}, {len(rows)} passages, by {sub['name']}, {sub['made']}.\n"
          f"Themes per passage {sum(themes.values()) / len(rows):.2f}. Most frequent: {', '.join(f'{k} {n}' for k, n in themes.most_common(5))}.\n"
          f"That does not show that the labels are good, or that Claude made them. Read the sample: {path.resolve()}\n"
          f"Then compare with a run of your own: python -m pipeline.kit recheck {a.file}")


def recheck(a) -> None:
    sub, book, wins, ags, clean, _ = received(a)
    mine = random.SystemRandom().sample(wins, min(a.windows, len(wins)))
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t) / "again"
        label(ags, mine, d, only_readers=True)
        print(f"\nHow often our own run gives the same answer as {sub['name']}'s, for {sum(len(w['targets']) for w in mine)} passages:")
        for card in panel.STEPS:
            for model, _ in panel.READERS:
                theirs, ours = {r["unit_id"]: r for r in clean[f"{card}@{model}"]}, _latest(d / out_name(card, model))
                print(f"  {card} {model:<20} {sum(panel.same(card, theirs[i], ours[i]) for i in ours)} of {len(ours)}")
        both = [_latest(d / out_name("R2", m)) for m, _ in panel.READERS]
        print(f"  For scale, our own two readers agree on themes and topics in {sum(panel.same('R2', both[0][i], both[1][i]) for i in both[0])} of {len(both[0])}."
              "\nClaude never answers twice in exactly the same way. Clearly less agreement than between the two readers is a reason to refuse the part.")


def accept(a) -> None:
    sub, book, _, ags, clean, rows = received(a)
    if book.get("practice"):
        sys.exit("This is the practice text. It is labelled already, so there is nothing to accept.")
    root = a.home / "accepted"
    log, cfg = root / "received.jsonl", {"out_dir": str(root)}
    if any((r["book"], r["part"]) == (sub["book"], sub["part"]) for r in _jsonl(log)):
        sys.exit(f"{book['id']} part {sub['part']} is in already. Nothing was changed.")
    d = panel.panel_dir(cfg) / book["id"]
    d.mkdir(parents=True, exist_ok=True)
    # The same folders as a run of our own, so that publish and the website read them in the same way.
    shutil.copytree(a.home / "split" / book["id"], root / book["id"], dirs_exist_ok=True)
    for (c, m), agent in ags.items():
        prov = {"agent": c, "card": agent.version_tag, "base": agent.card["base"], "codebook": Codebook().version, "model": m,
                "mode": "volunteer", "part": sub["part"], "by": sub["name"], "at": sub["made"], "training": False}
        with (d / out_name(c, m)).open("a", encoding="utf-8") as f:
            f.writelines(json.dumps({**r, "_prov": prov}, ensure_ascii=False) + "\n" for r in clean[f"{c}@{m}"])
    with log.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"book": sub["book"], "part": sub["part"], "name": sub["name"], "made": sub["made"],
                            "accepted": datetime.date.today().isoformat(), "sha256": hashlib.sha256(a.file.read_bytes()).hexdigest(),
                            "agreed": sub["agreed"]}, ensure_ascii=False) + "\n")
    print(f"Added {len(rows)} passages.", panel.decide(cfg, book["id"]))
    progress(a, book)


def progress(a, book: dict | None = None) -> None:
    book = book or pick(catalogue(), a.book)
    n = part_count(book, split(book, a.home))
    have = {r["part"] for r in _jsonl(a.home / "accepted" / "received.jsonl") if r["book"] == book["id"]}
    left = [str(p) for p in range(1, n + 1) if p not in have]
    print(f"{book['id']}: {len(have)} of {n} parts are in." + (f" Missing: {', '.join(left)}" if left else " The book is complete."))


def books(a) -> None:
    for b in catalogue().values():
        wins = split(b, a.home)
        n = part_count(b, wins)
        print(f"{b['id']:<14} {'practice' if b.get('practice') else f'parts 1 to {n}':<16} about {5 * b['part']} passages each   {b['title']}")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m pipeline.kit", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    sub.add_parser("books").set_defaults(do=books)
    p = sub.add_parser("run")
    p.add_argument("book")
    p.add_argument("part", type=int)
    p.add_argument("--name", required=True, help="the name to credit, or Anonymous")
    p.set_defaults(do=run)
    for name, do in (("check", check), ("recheck", recheck), ("accept", accept)):
        p = sub.add_parser(name)
        p.add_argument("file", type=pathlib.Path)
        p.set_defaults(do=do)
        if name == "recheck":
            p.add_argument("--windows", type=int, default=2, help="how many windows of five passages to label again (six requests each)")
    p = sub.add_parser("progress")
    p.add_argument("book")
    p.set_defaults(do=progress)
    a = ap.parse_args(argv)
    a.home = HOME
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Greek on a Windows console
    try:
        a.do(a)
    except Stop as e:
        sys.exit(f"\nStopped. {e}\nEverything labelled so far is kept. Run the same command again to go on.")
    except KeyboardInterrupt:
        sys.exit("\nStopped. Everything labelled so far is kept. Run the same command again to go on.")


if __name__ == "__main__":
    main()
