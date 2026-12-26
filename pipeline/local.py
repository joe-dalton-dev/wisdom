"""Analyse a book in its original language: python -m pipeline.local <command>

  doctor     check Ollama and each model: installed, fits the card, honours the format, reads the full prompt
  split      New Testament: download the Greek, cut it into verses, line up the English translations
             Stoics (config with edition_root): cut the Greek or Latin into passages, Tamil into couplets,
             Akkadian into verses
  twins      passages in nearly the same words with different themes, for a last look; sends nothing
  estimate   what panel would cost; sends nothing
  reference  Claude labels 36 windows as the reference set (costs money; asks first; see --max-usd)
  compare    every candidate model, on Greek alone and Greek + English, scored against the reference set
  errors     where one model's labels differ from the reference set, on the dev part only
  run        label the book with the chosen model (--second: with the second-opinion model)
  trial      two Claude readers and a judge on the reference windows; compares their agreement with before (costs money)
  panel      the same for the whole book; only after a trial that passed (costs money)
  sample     read the trial's answers side by side, dev part only
  status     how far each model has got
  publish    write results.sqlite and the Obsidian vault

Settings are in config/john.yaml, or the file given with --config. Every command can be stopped with Ctrl+C and run again.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

from . import edition, export, gold, greek, merge, panel, published, vault
from .__main__ import load_cfg, send
from .assemble import AGENTS, Codebook, variant_tag
from .ledger import MAX_ATTEMPTS
from .ollama import doctor
from .runner import Runner, book_ids

LANES = {"": "Greek only", "en": "Greek + English"}
HAIKU = "claude-haiku-5-5"


def _one(path: pathlib.Path) -> dict:
    if not path.exists():
        sys.exit("Run `python -m pipeline.local split` first.")
    with path.open(encoding="utf-8") as f:
        return json.loads(f.readline())


def reference(cfg, books, a):
    g = gold.gold_dir(cfg)
    if not (g / "selection.json").exists():
        print("Selected:", gold.select(cfg, per_book=a.windows))
    if not gold.split_file(cfg).exists():
        print("Dev/test split:", gold.make_split(cfg))
    r = Runner(gold.gold_cfg(cfg))
    a.mode, a.wait, a.command = "batch", True, "reference"
    wf = gold.windows_for(cfg)
    if r.ledger.open_batches():
        print(r.collect(wait=True, windows_for=wf))
    print("\nStep 1 of 2: Opus and Sonnet label the same windows.")
    jobs = [j for m, e in gold.REF_MODELS for j in r.plan(gold.GOLD_AGENTS, books, None, model=m, effort=e)]
    if jobs:
        send(r, jobs, a, wf)
    print("Agreement:", gold.disputes(cfg))
    print("\nStep 2 of 2: Opus settles the disagreements.")
    items = [(adj, b, w) for adj in gold.DISPUTE_FILES for b in books for w in wf(adj, b).values()]
    jobs = r.plan_windows(items)
    if jobs:
        send(r, jobs, a, wf)
    print("Reference set:", gold.finalize(cfg))
    print(f"Claude spend for this book so far: ${r.spent():.2f}")


def compare(cfg, books, a):
    r = Runner(gold.gold_cfg(cfg))
    cands = [(m, lane) for m in (a.model or cfg["candidates"]) for lane in (LANES if a.text is None else [a.text])]
    if a.haiku:
        cands = [(HAIKU, "")]
    rows = []
    for model, lane in cands:
        for _ in range(MAX_ATTEMPTS):  # later passes only redo windows with gaps
            # Haiku is the cards' own model, so its lane has no model tag.
            jobs = r.plan(gold.GOLD_AGENTS, books, a.limit, model=model, lane=lane)
            if not jobs:
                break
            print(f"\n{model}, {LANES[lane]}: {len(jobs)} windows")
            res = r.run_sync(jobs, a.max_usd, workers=1 if r.is_local(model) else 4)
            print("  ", res["counts"])
            if res["stopped_by_cap"]:
                sys.exit("Stopped early. Run the same command again to continue.")
    for model in [HAIKU, *(m for m, s in r.prices.items() if s["provider"] != "anthropic")]:
        for lane in LANES:
            tag = variant_tag("" if model == HAIKU else model, lane)
            if not all((gold.gold_dir(cfg) / b / (f"out_S2@{tag}.jsonl" if tag else "out_S2.jsonl")).exists() for b in books):
                continue
            row = {"model": model, "text": lane, "shown": LANES[lane]}
            for split in ("dev", "test"):
                kw = dict(against=tag) if tag else dict(source="gold")
                s2 = gold.score(cfg, "S2", split=split, count_missing=True, **kw)
                s3 = gold.score(cfg, "S3", split=split, count_missing=True, **kw)
                row |= {f"{split}_themes": s2["themes"]["f1"], f"{split}_topics": s2["topics"]["f1"],
                        f"{split}_rules": s3["norm_modalities"]["f1"], f"{split}_missing": s2["unlabelled"] + s3["unlabelled"]}
            rows.append(row)
    rows.sort(key=lambda x: -(x["dev_themes"] + x["dev_rules"]))
    print(f"\n{'model':<18} {'text':<16} {'themes':>13} {'topics':>13} {'rules':>13} {'gaps':>7}   (dev / test, 1.0 = perfect)")
    for x in rows:
        print(f"{x['model']:<18} {x['shown']:<16} " + " ".join(f"{x['dev_' + k]:>5.2f} / {x['test_' + k]:.2f}" for k in ("themes", "topics", "rules"))
              + f" {x['dev_missing']:>3}/{x['test_missing']}")
    (gold.gold_dir(cfg) / "compare.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
    for split in ("dev", "test"):
        ag = gold.agreement(cfg, split)
        print(f"For scale, Claude Opus against Claude Sonnet on {split}: " + ", ".join(f"{k} {v:.2f}" for k, v in ag.items()))
    if r.spent("openrouter"):
        print(f"OpenRouter spend: ${r.spent('openrouter'):.2f}")
    local = [x for x in rows if r.is_local(x["model"])]
    base = lambda x: r.prices[x["model"]].get("model", x["model"])  # noqa: E731 - recipes of one model are not a second opinion
    if local:
        second = next((x for x in local if base(x) != base(local[0])), None)
        print(f"\nBest on dev: {local[0]['model']} ({local[0]['shown']})"
              + (f". Second opinion: {second['model']} ({second['shown']})." if second else ".")
              + "\nPut them under primary and second in config/john.yaml.")


def publish(cfg, books):
    cb = Codebook()
    domains = {d["id"]: d["label"] for d in cb.themes["domains"]}
    pairs, meas, own = [], {}, set(books)
    # The vault holds every book. Books of another config are read from its results, so none is dropped from the vault.
    for path in cfg.get("publish_with", []):
        other = load_cfg(path)
        rows = [(b, merge.merge(other, b)) for b in other["books"]]
        pairs += [(b, r) for b, r in rows if any(x["agents"] for x in r)]  # a book with no labels yet gets no empty notes
    for b in cfg["books"]:
        if b["id"] not in books:
            continue
        rows = merge.merge(cfg, b)
        pairs.append((b, rows))
        for kind, lv in merge.measured(cfg, b, rows).items():
            for k, (x, n) in lv.items():
                p = meas.setdefault(kind, {}).get(k, (0, 0))
                meas[kind][k] = (p[0] + x, p[1] + n)
    db = pathlib.Path(cfg["out_dir"]) / "results.sqlite"
    print(f"{db}:", export.build(db, {b["id"]: rows for b, rows in pairs if b["id"] in own}, domains))
    root = pathlib.Path(cfg["vault_dir"])
    print(f"{root}:", vault.write(root, vault.Vault(cfg, cb, pairs, meas).build()))


def chapters(text: str) -> range:
    """"5" or "1-10", as a range of chapters."""
    first, _, last = text.partition("-")
    found = range(int(first), int(last or first) + 1)
    if not found:
        raise ValueError(text)
    return found


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.local", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["doctor", "split", "reference", "compare", "errors", "run", "trial", "panel", "sample", "status", "publish", "estimate", "twins"])
    ap.add_argument("--config", default="config/john.yaml")
    ap.add_argument("--book", action="append")
    ap.add_argument("--chapter", type=chapters, help="run, panel: only this chapter, or a range such as 1-10")
    ap.add_argument("--agent", action="append", choices=list(AGENTS))
    ap.add_argument("--model", action="append", help="doctor, compare: only these models")
    ap.add_argument("--text", choices=list(LANES), help="compare: only Greek alone ('') or only Greek + English (en)")
    ap.add_argument("--second", action="store_true", help="run: use the second-opinion model")
    ap.add_argument("--haiku", action="store_true", help="compare: also score Claude Haiku (costs a few cents)")
    ap.add_argument("--limit", type=int, help="only the first N windows")
    ap.add_argument("--windows", type=int, default=36, help="reference: how many windows")
    ap.add_argument("--max-usd", type=float, help="hard stop for all Claude spend on this book (default 2; trial 4 and panel 25, counted apart from the reference set)")
    ap.add_argument("--redo", action="store_true", help="panel: label a finished book again (costs money)")
    ap.add_argument("--yes", action="store_true", help="skip the confirmation before spending")
    a = ap.parse_args(argv)
    if a.max_usd is None:
        a.max_usd = {"trial": 4.0, "panel": 25.0}.get(a.command, 2.0)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Greek and dashes on a Windows console
    cfg = load_cfg(a.config)
    cfg.setdefault("spend_ledgers", [str(gold.gold_dir(cfg) / "ledger.sqlite")])
    books = book_ids(cfg, a.book)
    out = pathlib.Path(cfg["out_dir"])

    if a.command == "split" and "edition_root" in cfg:
        for m in edition.run_split(cfg, books):
            print(json.dumps(m, indent=1, ensure_ascii=False))
    elif a.command == "estimate":
        for b in books:
            e = panel.estimate(cfg, b)
            print(f"{b:<14} {e['passages']:>5} passages  readers ${e['readers']:.2f}  judge ${e['judge']:.2f}  total ${e['total']:.2f}")
    elif a.command == "split":
        for m in greek.run_split(cfg, books):
            print(json.dumps(m, indent=1, ensure_ascii=False))
        for b, m in published.run(cfg, books).items():
            print(b, json.dumps(m, ensure_ascii=False))
    elif a.command == "doctor":
        r = Runner(cfg)
        window = _one(out / books[0] / "windows_sentence_en.jsonl")
        for row in doctor(r.local, a.model or cfg["candidates"], r.agent("S2"), window, r.prices):
            print(json.dumps(row, ensure_ascii=False))
    elif a.command == "reference":
        reference(cfg, books, a)
    elif a.command == "compare":
        compare(cfg, books, a)
    elif a.command == "errors":
        for m in a.model or cfg["candidates"]:
            for lane in (LANES if a.text is None else [a.text]):
                print(gold.errors(cfg, m, variant_tag(m, lane)))
    elif a.command == "run":
        pick = cfg.get("second" if a.second else "primary") or {}
        if not pick.get("model"):
            sys.exit("No model chosen yet. Run compare, then fill in primary and second in the config.")
        agents = a.agent or (["S1", "S2", "S3"] if a.second else list(AGENTS))
        r = Runner(cfg)
        jobs = r.plan(agents, books, a.limit, model=pick["model"], lane=pick.get("text") or "")
        if a.chapter:
            jobs = [j for j in jobs if j["window"]["chapter"] in a.chapter]
        print(f"{pick['model']}: {len(jobs)} windows to do")
        print(r.run_sync(jobs, a.max_usd, workers=1))
    elif a.command == "trial":
        print(panel.run(cfg, books, a, trial=True))
        print(panel.show(panel.trial_report(cfg, books)))
    elif a.command == "panel":
        # A book in another config can rest on the trial of an earlier book: trial_file: ./data/john/panel/trial.json
        t = pathlib.Path(cfg.get("trial_file") or panel.panel_dir(cfg) / "trial.json")
        if not t.exists() or not json.loads(t.read_text(encoding="utf-8"))["passed"]:
            sys.exit("The full run needs a trial that passed. Run `python -m pipeline.local trial` first.")
        done = [b for b in books if panel.finished(cfg, b)]
        if done and not a.redo:
            sys.exit(f"Already finished: {', '.join(done)}. The rule cards may have changed since, so running again could cost "
                     "the whole book. Add --redo only if that is wanted.")
        print(panel.run(cfg, books, a, trial=False))
        print(f"Record these books in codebook/labelled.yaml with themes: {gold.Codebook().themes['version']}")
    elif a.command == "twins":
        names = panel._label_names(Codebook())
        for b in books:
            for x in panel.twins(cfg, b):
                print(f"{b} {x['a']} and {x['b']} ({x['score']}): only the first has {[names[t] for t in x['only_a']]}, "
                      f"only the second {[names[t] for t in x['only_b']]}")
    elif a.command == "sample":
        print(panel.sample(cfg, books))
    elif a.command == "status":
        r = Runner(cfg)
        for x in r.ledger.db.execute("SELECT book, model, agent, status, COUNT(*) n FROM jobs GROUP BY 1,2,3,4 ORDER BY 1,2,3,4"):
            print(f"{x['book']:<12} {x['model']:<18} {x['agent']} {x['status']:<10} {x['n']:>5}")
        print(f"Claude spend for this book: ${r.spent():.2f}")
    elif a.command == "publish":
        publish(cfg, books)


if __name__ == "__main__":
    main()
