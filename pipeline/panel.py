"""Two readers and a judge: the most accurate labels this pipeline makes. Costs money; see --max-usd.

Claude Opus and Claude Sonnet label every verse without seeing each other. Where they agree, the label stands. Where
they differ, Claude Fable reads the verse and both answers, not knowing whose is whose, and decides.

  high    both readers gave the label
  medium  one reader gave it, and the judge kept it
  low     the judge called the verse open: the text supports two readings about equally well

Everything is in <out_dir>/panel with its own ledger. The trial runs on the 36 reference windows, whose earlier
labels show how often two readers agreed before; the full run then continues with the other windows.
"""
from __future__ import annotations

import collections
import hashlib
import itertools
import json
import math
import pathlib
import re
import sys

from . import gold
from .__main__ import send
from .assemble import Codebook
from .gold import _jsonl, _latest, _write
from .runner import Runner
from .verify import verify

READERS = [("claude-opus-5-6", "medium"), ("claude-sonnet-5-6", "medium")]
STEPS = {"R2": "J2", "R3": "J3", "R5": "J5"}  # reader card -> judge card
SYSTEM_TOKENS = {"R2": 17600, "R3": 6600, "R5": 2200}  # length of the cached instructions, from the John ledger; R2 raised by its length for theme list 0.8.0
PARTS = (1, 10, 50)  # requests in the first, the second and every later batch of a step
CENTRAL = 2  # salience from which a label counts as a finding; 1 = in passing


def panel_dir(cfg: dict) -> pathlib.Path:
    return pathlib.Path(cfg["out_dir"]) / "panel"


def _reader_files(d: pathlib.Path, card: str) -> tuple[dict, dict]:
    return _latest(d / f"out_{card}.jsonl"), _latest(d / f"out_{card}@{READERS[1][0]}.jsonl")


# ---------- when do two answers agree ----------
def _labels(r: dict) -> dict[str, int]:
    return {t["id"]: t["salience"] for k in ("themes", "topics") for t in r.get(k, [])}


def _words(span: str) -> set[str]:
    from .verify import _norm
    return set(_norm(span or "").split())


def same_rule(a: dict, b: dict) -> bool:
    """Same kind and scope, stated by overlapping words. Two readers never word the action identically."""
    return (a["modality"], a["scope"]) == (b["modality"], b["scope"]) and bool(_words(a["span"]) & _words(b["span"]))


def _pair_rules(a: list[dict], b: list[dict]) -> list[bool]:
    """For each rule in a: does an unused rule in b match it?"""
    left, out = list(b), []
    for n in a:
        hit = next((x for x in left if same_rule(n, x)), None)
        if hit is not None:
            left.remove(hit)
        out.append(hit is not None)
    return out


def _social(r: dict) -> set:
    return {(s["category"], s["role"]) for s in r.get("social", [])}


def same(card: str, a: dict, b: dict) -> bool:
    if card == "R2":
        x, y = _labels(a), _labels(b)
        return x.keys() == y.keys() and all((x[i] >= CENTRAL) == (y[i] >= CENTRAL) for i in x)
    if card == "R3":
        return len(a["norms"]) == len(b["norms"]) and all(_pair_rules(a["norms"], b["norms"]))
    return (a["speech_act"], a["force"], _social(a)) == (b["speech_act"], b["force"], _social(b))


# ---------- the judge's input ----------
def swapped(card: str, uid: str) -> bool:
    """Is Sonnet shown to the judge as annotator 1? The judge is not told, and neither reader is always first."""
    return bool(int(hashlib.sha256(f"{card}{uid}".encode()).hexdigest(), 16) % 2)


def name_readers(reason: str, card: str, uid: str) -> str:
    """'Annotator 2' means nothing to a reader of the notes, so the decided label says which model it was."""
    names = ["Sonnet", "Opus"] if swapped(card, uid) else ["Opus", "Sonnet"]
    return re.sub(r"\b[Aa]nnotator ([12])\b", lambda m: names[int(m[1]) - 1], reason)


def _fmt(card: str, r: dict, names: dict) -> str:
    if card == "R2":
        return gold._fmt_s2(r, names)
    if card == "R3":
        return "; ".join(f"{n['modality']}, {n['scope']}: {n['action']} (addressee: {n['addressee'] or '-'}; target: {n['target'] or '-'};"
                         f" condition: {n['condition'] or '-'}; sanction: {n['sanction'] or '-'}; topic: {n['topic']}; span: '{n['span']}')"
                         for n in r["norms"]) or "no norms"
    return (f"speech_act: {r['speech_act']} | force: {r['force']} | social: "
            + ("; ".join(f"{s['category']} ({s['role']}) '{s['span']}'" for s in r["social"]) or "none"))


def _label_names(cb: Codebook) -> dict:
    return {t["id"]: t["label"] for t in cb.themes["themes"] + cb.topics["topics"]}


def judge_windows(d: pathlib.Path, card: str, windows: list[dict], names: dict) -> list[dict]:
    """One window per passage with a disagreement. The verses the readers agreed on become context."""
    ra, rb = _reader_files(d, card)
    out = []
    for w in windows:
        ids = [t["id"] for t in w["targets"]]
        split = [i for i in ids if i in ra and i in rb and not same(card, ra[i], rb[i])]
        if not split:
            continue
        last = ids.index(split[-1])
        cands = []
        for i in split:
            pair = [_fmt(card, ra[i], names), _fmt(card, rb[i], names)]
            if swapped(card, i):
                pair.reverse()
            cands.append({"unit_id": i, "text": f"Annotator 1: {pair[0]}\nAnnotator 2: {pair[1]}"})
        # Verses between two disputed ones go before the targets; their ids show the order.
        before = [t for k, t in enumerate(w["targets"]) if t["id"] not in split and k < last]
        after = [t for k, t in enumerate(w["targets"]) if k > last]
        out.append({"id": f"{w['id']}.{STEPS[card]}", "book": w["book"], "chapter": w["chapter"],
                    "targets": [t for t in w["targets"] if t["id"] in split],
                    "context_before": list(w["context_before"]) + before, "context_after": after + list(w["context_after"]),
                    "candidates": cands, **{k: w[k] for k in ("note", "chapter_opening") if w.get(k)}})
    return out


# ---------- run ----------
def windows(cfg: dict, book: str, trial: bool) -> list[dict]:
    path = (gold.gold_dir(cfg) if trial else pathlib.Path(cfg["out_dir"])) / book / "windows_sentence.jsonl"
    rows = _jsonl(path)
    if not rows:
        sys.exit(f"{path} is missing. Run split{' and reference' if trial else ''} first.")
    return rows


def _cached(r: Runner, jobs: list[dict]) -> tuple[int, int]:
    rows = [r.ledger.get(j["key"]) for j in jobs]
    return sum(x["cache_read"] for x in rows), sum(x["cache_write"] for x in rows)


def _finish(r: Runner, items: list[tuple], a, wf, model=None, effort=None, strict=True) -> None:
    """Send what is open, up to the ledger's limit of attempts per window, so later rounds only redo gaps.

    One request goes first, to store the instructions; sent all at once, every request may pay to store them again
    (On the Happy Life: $5 too much). Then small batches, so that such a miss, or the cap, stops the run early."""
    for size in itertools.chain(PARTS, itertools.repeat(PARTS[-1])):
        left = r.plan_windows(items, model, effort)
        if not left:
            return
        jobs = left[:size]
        before, (read, wrote) = r.spent(), _cached(r, jobs)
        send(r, jobs, a, wf)
        now = _cached(r, jobs)
        read, wrote = now[0] - read, now[1] - wrote
        if len(jobs) > 1 and wrote > read:
            sys.exit(f"Stopped: most of these {len(jobs)} requests paid to store the instructions again (spent ${r.spent() - before:.2f} "
                     "on them). Their answers are kept. Run the same command to go on.")
        if strict and (len(jobs) > 1 or len(left) == 1) and all(r.ledger.get(j["key"])["status"] in ("failed", "pending") for j in jobs):
            errors = {str(r.ledger.get(j["key"])["error"])[:200] for j in jobs[:20]}
            sys.exit(f"Every request of this step failed (spent ${r.spent() - before:.2f}): " + " / ".join(sorted(errors)))


GAP_NOTE = ("An earlier reply left out a target or misquoted it. Answer every target, and quote a few words that stand "
            "together in it, letter by letter{letters}.")


def gap_windows(out: pathlib.Path, wins: list[dict]) -> list[dict]:
    """New windows for verses that still have no accepted answer once a window's attempts are used up. Only the missing
    verses are targets; the others become context, so a reply that skipped or misquoted one verse is not asked for whole."""
    have, res = _latest(out), []
    for w in wins:
        ids = [t["id"] for t in w["targets"]]
        miss = [i for i in ids if i not in have]
        if not miss:
            continue
        last = ids.index(miss[-1])
        greek = any("\u0370" <= c <= "\u03ff" or "\u1f00" <= c <= "\u1fff" for t in w["targets"] for c in t["text"])
        before = [t for k, t in enumerate(w["targets"]) if t["id"] not in miss and k < last]
        after = [t for k, t in enumerate(w["targets"]) if k > last]
        g = {**w, "id": f"{w['id']}.gap" + "-".join(i.rsplit(".", 1)[1] for i in miss),
             "targets": [t for t in w["targets"] if t["id"] in miss],
             # The added line also makes this a new request where the passage had only this verse.
             "note": f"{w.get('note', '')} {GAP_NOTE.format(letters=' and in Greek letters only' if greek else '')}".strip(), "context_before": list(w["context_before"]) + before, "context_after": after + list(w["context_after"])}
        if w.get("candidates"):
            g["candidates"] = [c for c in w["candidates"] if c["unit_id"] in miss]
        res.append(g)
    return res


def _add_windows(path: pathlib.Path, rows: list[dict]) -> None:
    """Kept across runs, so an open batch can always find its windows."""
    _write(path, list(({w["id"]: w for w in _jsonl(path)} | {w["id"]: w for w in rows}).values()))


def run(cfg: dict, books: list[str], a, trial: bool) -> dict:
    d, names = panel_dir(cfg), _label_names(Codebook())
    r = Runner({**cfg, "out_dir": str(d), "ledger": str(d / "ledger.sqlite"), "spend_ledgers": []})
    a.mode, a.wait = "batch", True
    # --chapter: only those chapters, to check them before the rest. Its answers are kept, so the whole book does not pay for it again.
    wins = {b: [w for w in windows(cfg, b, trial) if a.chapter is None or w["chapter"] in a.chapter] for b in books}

    def wf(agent: str, book: str) -> dict:
        rows = _jsonl(d / book / f"disputes_{agent}.jsonl") if agent.startswith("J") else (
            windows(cfg, book, False) + _jsonl(d / book / f"gaps_{agent}.jsonl"))
        return {w["id"]: w for w in rows}

    if r.ledger.open_batches():
        print(r.collect(wait=True, windows_for=wf))
    for card, judge in STEPS.items():
        for b in books:
            (d / b).mkdir(parents=True, exist_ok=True)
        for k, (model, effort) in enumerate(READERS):
            print(f"\n{card}, {model}")
            _finish(r, [(card, b, w) for b in books for w in wins[b]], a, wf, model, effort)
            name = f"out_{card}@{model}.jsonl" if k else f"out_{card}.jsonl"
            for b in books:
                rescue(cfg, b)  # first what an improved check can accept for free
            gaps = {b: gap_windows(d / b / name, wins[b]) for b in books}
            for b, g in gaps.items():
                _add_windows(d / b / f"gaps_{card}.jsonl", g)
            _finish(r, [(card, b, w) for b in books for w in gaps[b]], a, wf, model, effort, strict=False)
        items = []
        for b in books:
            rows = judge_windows(d / b, card, wins[b], names)
            _add_windows(d / b / f"disputes_{judge}.jsonl", rows)
            items += [(judge, b, w) for w in rows]
        print(f"\n{judge}, the judge: {sum(len(w['targets']) for _, _, w in items)} verses where the readers differ")
        _finish(r, items, a, wf)
        for b in books:
            rescue(cfg, b)
        gaps = {b: gap_windows(d / b / f"out_{judge}.jsonl", [w for _, bk, w in items if bk == b]) for b in books}
        for b, g in gaps.items():
            _add_windows(d / b / f"disputes_{judge}.jsonl", g)
        _finish(r, [(judge, b, w) for b in books for w in gaps[b]], a, wf, strict=False)
    out = {b: {"rescued": rescue(cfg, b), **decide(cfg, b)} for b in books}
    print(f"\nSpent on the panel so far: ${r.spent():.2f}")
    return out


def estimate(cfg: dict, book: str) -> dict:
    """Cost of a whole book from what John really cost, not from the runner's cautious rule. Sends nothing.

    John, 184 windows and 866 verses, by the ledger: input grew with the text (about one token per Greek character
    in the window), output with the number of verses. Passages of teaching carry more labels than narrative verses,
    so `dense` raises the output and the judge's share."""
    dense = next((b["dense"] for b in cfg["books"] if b["id"] == book and "dense" in b), cfg.get("dense", 1.5))
    wins, r = windows(cfg, book, False), Runner({**cfg, "out_dir": str(panel_dir(cfg)), "ledger": ":memory:"})
    n = sum(len(w["targets"]) for w in wins)
    out_per = {("R2", 0): 115, ("R2", 1): 250, ("R3", 0): 54, ("R3", 1): 94, ("R5", 0): 56, ("R5", 1): 130}  # tokens per verse
    readers = 0.0
    for card in STEPS:
        for k, (model, effort) in enumerate(READERS):
            ag, p = r.agent(card, model, effort), r.prices[model]["batch"]
            for w in wins:
                user = sum(len(t["text"]) + 25 for part in ("targets", "context_before", "context_after") for t in w[part]) + 250
                readers += (user * p["input"] + SYSTEM_TOKENS[card] * (0.99 * p["cache_read"] + 0.01 * p["cache_write"])
                            + out_per[card, k] * dense * len(w["targets"]) * p["output"]) / 1e6
    judge = 3.93 / 866 * n * dense  # Fable's bill for John, per verse
    return {"passages": n, "readers": readers, "judge": judge, "total": readers + judge}


# ---------- final labels ----------
def rescue(cfg: dict, book: str) -> int:
    """Check rejected replies again with the present verifier. Nothing is sent, so an improved check costs nothing."""
    d, enums, n = panel_dir(cfg) / book, Codebook().enums(), 0
    texts = {s["id"]: s["text"] for s in _jsonl(pathlib.Path(cfg["out_dir"]) / book / "sentences.jsonl")}
    for path in d.glob("rejects_*.jsonl"):
        out, card = d / path.name.replace("rejects_", "out_"), path.name[8:10]
        have = _latest(out)
        for r in _jsonl(path):
            rec, prov = r.get("record"), r["_prov"]
            if not rec or rec.get("unit_id") not in texts or rec["unit_id"] in have:
                continue
            w = {"targets": [{"id": rec["unit_id"], "text": texts[rec["unit_id"]]}], "context_before": [], "context_after": []}
            ok = verify(card, w, json.dumps({"records": [rec]}), enums)["accepted"]
            if ok:
                have[rec["unit_id"]] = ok[0]
                with out.open("a", encoding="utf-8") as f:
                    f.write(json.dumps({**ok[0], "_prov": prov}, ensure_ascii=False) + "\n")
                n += 1
    return n


def decide(cfg: dict, book: str) -> dict:
    """Readers + judge -> decided.jsonl, one row per verse that both readers have labelled."""
    d = panel_dir(cfg) / book
    rows: dict[str, dict] = collections.defaultdict(lambda: {"open": [], "unsettled": [], "reasons": {}, "agreed": []})
    for card, judge in STEPS.items():
        ra, rb = _reader_files(d, card)
        decided = _latest(d / f"out_{judge}.jsonl")
        for i in ra.keys() & rb.keys():
            A, B, row = ra[i], rb[i], rows[i]
            row["unit_id"] = i
            agreed = same(card, A, B)
            J = None if agreed else decided.get(i)
            if agreed:
                row["agreed"].append(card)
            elif J is None:
                row["unsettled"].append(card)
            else:
                row["reasons"][card] = name_readers(J["reason"], card, i)
                if J["open"]:
                    row["open"].append(card)
                    # Worth a person's time: a rule, or a label that at least one of the three calls central.
                    row["review"] = row.get("review", False) or card == "R3" or (card == "R2" and any(
                        s >= CENTRAL for r in (A, B, J) for s in _labels(r).values()))
            final = A if agreed else J or {}
            one = "low" if J and J["open"] else "medium"  # level of a label only one reader gave
            if card == "R2":
                x, y = _labels(A), _labels(B)
                src = final if final else A  # not settled: keep only what both gave
                for kind in ("themes", "topics"):
                    both = {t for t in x.keys() & y.keys()}
                    keep = [t for t in src.get(kind, []) if t["id"] in (both if not final else x.keys() | y.keys())]
                    # Both gave the label but one called it in passing and the other central: not full agreement.
                    row[kind] = [{**t, "level": "high" if t["id"] in both and (x[t["id"]] >= CENTRAL) == (y[t["id"]] >= CENTRAL)
                                  else one} for t in keep]
                row["proposals"] = [p["label"] for p in (A.get("proposal"), B.get("proposal")) if p and p.get("label")]
            elif card == "R3":
                src = final["norms"] if final else [n for n, ok in zip(A["norms"], _pair_rules(A["norms"], B["norms"])) if ok]
                # One rule of a reader backs one final rule, so a combined rule that the judge split does not count twice.
                row["norms"] = [{**n, "level": "high" if x and y else one} for n, x, y in
                                zip(src, _pair_rules(src, A["norms"]), _pair_rules(src, B["norms"]))]
            else:
                f = final or A
                both = _social(A) & _social(B)
                row |= {"speech_act": f["speech_act"], "force": f["force"],
                        "voice_level": "high" if (A["speech_act"], A["force"]) == (B["speech_act"], B["force"]) else one,
                        "social": [{**s, "level": "high" if (s["category"], s["role"]) in both else one}
                                   for s in f["social"] if final or (s["category"], s["role"]) in both]}
    out = [rows[i] for i in sorted(rows)]
    _write(d / "decided.jsonl", out)
    return {"verses": len(out), "complete": sum(complete(x) for x in out), "open": sum(bool(x["open"]) for x in out), "review": sum(bool(x.get("review") or x["unsettled"]) for x in out),
            "unsettled": sum(bool(x["unsettled"]) for x in out)}


def finished(cfg: dict, book: str) -> bool:
    """Every verse has its final labels. Changed cards give every job a new key, so running again would pay for all of it."""
    rows = {r["unit_id"]: r for r in _jsonl(panel_dir(cfg) / book / "decided.jsonl")}
    ids = [s["id"] for s in _jsonl(pathlib.Path(cfg["out_dir"]) / book / "sentences.jsonl")]
    return bool(ids) and all(i in rows and complete(rows[i]) and not rows[i]["unsettled"] for i in ids)


def twins(cfg: dict, book: str, at_least: float = 0.6) -> list[dict]:
    """Passages in nearly the same words whose central themes differ, for a last look after the judge. No model is involved.

    Words are cut to five letters, a rough stand-in for Greek and Latin endings, and rare words weigh more. Two passages
    that say the same in other words are not found: John 6:44 and 6:65 score only 0.35."""
    text = {s["id"]: s for s in _jsonl(pathlib.Path(cfg["out_dir"]) / book / "sentences.jsonl") if s["text"]}
    themes = {r["unit_id"]: {t["id"] for t in r.get("themes", []) if t["salience"] >= CENTRAL}
              for r in _jsonl(panel_dir(cfg) / book / "decided.jsonl")}
    words = {i: {w[:5] for w in _words(s["text"]) if len(w) > 2} for i, s in text.items() if i in themes}
    seen = collections.Counter(w for ws in words.values() for w in ws)
    weigh = lambda ws: sum(math.log(len(words) / seen[w]) for w in ws)  # noqa: E731
    out = []
    for a, b in itertools.combinations(words, 2):
        both = words[a] & words[b]
        if len(both) < 4 or themes[a] == themes[b]:
            continue
        score = weigh(both) / (min(weigh(words[a]), weigh(words[b])) or 1)
        if score >= at_least:
            out.append({"a": text[a]["ref"], "b": text[b]["ref"], "score": round(score, 2),
                        "only_a": sorted(themes[a] - themes[b]), "only_b": sorted(themes[b] - themes[a])})
    return sorted(out, key=lambda x: -x["score"])


def complete(row: dict) -> bool:
    return all(k in row for k in ("themes", "norms", "speech_act"))


# ---------- is the new method better ----------
def agreement(pairs: list[tuple[dict, dict]], rules: list[tuple[dict, dict]]) -> dict:
    """How often two readers give the same answer. pairs: themes and topics; rules: rules."""
    c, n = collections.Counter(), len(pairs)
    for A, B in pairs:
        x, y = _labels(A), _labels(B)
        c["identical"] += x.keys() == y.keys()
        c["central_differs"] += any(s >= CENTRAL and i not in q for p, q in ((x, y), (y, x)) for i, s in p.items())
        c["labels"] += len(x) + len(y)
        c["central"] += sum(s >= CENTRAL for s in [*x.values(), *y.values()])
        for kind in ("themes", "topics"):
            P, Q = ({t["id"] for t in r.get(kind, [])} for r in (A, B))
            c[kind, "tp"] += len(P & Q)
            c[kind, "fp"] += len(Q - P)
            c[kind, "fn"] += len(P - Q)
    for A, B in rules:
        P, Q = (collections.Counter(m["modality"] for m in r.get("norms", [])) for r in (A, B))
        c["rules", "tp"] += sum((P & Q).values())
        c["rules", "fp"] += sum((Q - P).values())
        c["rules", "fn"] += sum((P - Q).values())
    f1 = {k: gold._prf(c[k, "tp"], c[k, "fp"], c[k, "fn"])["f1"] for k in ("themes", "topics", "rules")}
    div = lambda k, m=1: round(c[k] / (n * m), 3) if n else 0  # noqa: E731
    return {"verses": n, "identical": div("identical"), "central_differs": div("central_differs"),
            "labels_per_verse": div("labels", 2), "central_per_verse": div("central", 2), **f1}


def trial_report(cfg: dict, books: list[str]) -> dict:
    """The same verses, the same measures: the two readers of the reference set, and the two readers now."""
    res = {}
    for split in ("dev", "test", ""):
        old2, old3, new2, new3 = [], [], [], []
        for b in books:
            g, d = gold.gold_dir(cfg) / b, panel_dir(cfg) / b
            keep = gold.split_units(cfg, b, split) or {t["id"] for w in windows(cfg, b, True) for t in w["targets"]}
            for old, new, agent, card in ((old2, new2, "S2", "R2"), (old3, new3, "S3", "R3")):
                oa, ob = (_latest(g / f"out_{agent}@{m}.jsonl") for m, _ in gold.REF_MODELS)
                na, nb = _reader_files(d, card)
                ids = sorted(keep & oa.keys() & ob.keys() & na.keys() & nb.keys())
                old += [(oa[i], ob[i]) for i in ids]
                new += [(na[i], nb[i]) for i in ids]
        res[split or "all"] = {"before": agreement(old2, old3), "now": agreement(new2, new3)}
    o, n = res["all"]["before"], res["all"]["now"]
    # Two empty answers always agree, so a method that labels almost nothing must not pass.
    res["passed"] = (n["verses"] > 0 and n["central_differs"] < o["central_differs"]
                     and n["themes"] + n["topics"] > o["themes"] + o["topics"]
                     and n["central_per_verse"] >= 0.6 * o["central_per_verse"])
    (panel_dir(cfg) / "trial.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    return res


def show(res: dict) -> str:
    keys = ["verses", "identical", "central_differs", "themes", "topics", "rules", "labels_per_verse", "central_per_verse"]
    out = [f"{'':<13}" + "".join(f"{k:>18}" for k in keys)]
    out += [f"{s + ' ' + w:<13}" + "".join(f"{res[s][w][k]:>18}" for k in keys) for s in ("dev", "test", "all") for w in ("before", "now")]
    return "\n".join(out + ["PASSED: the readers agree more often than before." if res["passed"] else
                            "NOT PASSED: the readers do not agree more often than before. The full run is blocked."])


def sample(cfg: dict, books: list[str], part: str = "dev") -> str:
    """Judged verses of the dev part, for reading. Test verses are never shown."""
    names, out = _label_names(Codebook()), []
    for b in books:
        d, keep = panel_dir(cfg) / b, gold.split_units(cfg, b, part)
        text = {s["id"]: s for s in _jsonl(pathlib.Path(cfg["out_dir"]) / b / "sentences.jsonl")}
        recs = {c: (*_reader_files(d, c), _latest(d / f"out_{j}.jsonl")) for c, j in STEPS.items()}
        for i in sorted(keep):
            out.append(f"\n{i} {text[i].get('asv') or text[i]['text']}")
            for c, (x, y, j) in recs.items():
                if i in x and i in y and same(c, x[i], y[i]):
                    out.append(f"  {c} both: {_fmt(c, x[i], names)}")
                elif i in x and i in y:
                    out += [f"  {c} Opus:   {_fmt(c, x[i], names)}", f"  {c} Sonnet: {_fmt(c, y[i], names)}"]
                    out.append(f"  {c} judge:  {_fmt(c, j[i], names)} | {'OPEN ' if j[i]['open'] else ''}{j[i]['reason']}" if i in j else f"  {c} judge:  missing")
    return "\n".join(out)
