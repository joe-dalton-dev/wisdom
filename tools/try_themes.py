"""Try the theme list on a few passages whose themes are written down beforehand: python -m tools.try_themes FOLDER

Labels them as pipeline/panel.py would (two readers and a judge, themes only), but through your own Claude Code and
Claude plan, as the volunteer kit does, so no API credits are used. Use it before a new version of the list is settled.

FOLDER holds windows.json (windows as in pipeline/split.py) and key.csv, written before the run:
  must    labels the passage has to get. + joins several, / means one of these is enough
  wrong   labels that would be a mistake there, separated by spaces
Answers go to FOLDER/run-<hash of the instructions>, so a changed rule starts a new run. Safe to stop and repeat.
--score only compares again and asks nothing. --only james nature tries just the windows with these words in their id.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import csv
import json
import pathlib
import tempfile

from pipeline import kit, panel
from pipeline.assemble import Agent, Codebook, sha256
from pipeline.gold import _latest

JUDGE = kit.JUDGE_MODEL
AT_ONCE = 4  # requests at the same time


def ask_all(exe: str, agent: Agent, wins: list[dict], out: pathlib.Path, enums: dict, label: str) -> None:
    """kit.step for several windows at a time. Each has a file and a folder of its own, joined at the end."""
    parts = out.with_suffix("")
    parts.mkdir(exist_ok=True)

    def one(w: dict) -> None:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
            kit.step(exe, agent, [w], parts / f"{w['id']}.jsonl", pathlib.Path(t), enums, f"{label}, {w['id']}")

    with concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
        for f in [pool.submit(one, w) for w in wins]:
            f.result()
    out.write_text("".join((parts / f"{w['id']}.jsonl").read_text(encoding="utf-8") for w in wins), encoding="utf-8")


def final(d: pathlib.Path) -> dict[str, dict]:
    """The deciding record per passage: the judge's where the readers differed, otherwise the first reader's."""
    a, b = (_latest(d / kit.out_name("R2", m)) for m, _ in panel.READERS)
    j = _latest(d / kit.out_name("J2", JUDGE))
    return {i: a[i] if panel.same("R2", a[i], b[i]) else j[i] for i in a if i in b and (panel.same("R2", a[i], b[i]) or i in j)}


def themes(r: dict) -> set[str]:
    return {t["id"] for t in r["themes"]}


def judge_line(got: set[str], must: str, wrong: str) -> tuple[list[str], list[str]]:
    """(what is missing, what should not be there)."""
    missing = [group for group in must.split("+") if group and not got & set(group.split("/"))]
    return missing, sorted(got & set(wrong.split()))


def score(d: pathlib.Path, wins: list[dict], key: dict[str, dict], names: dict) -> None:
    done, text = final(d), {t["id"]: t["text"] for w in wins for t in w["targets"]}
    readers = [_latest(d / kit.out_name("R2", m)) for m, _ in panel.READERS]
    asked = found = traps = fell = 0
    for i, k in key.items():
        if i not in done:
            print(f"-- {i}: no answer yet")
            continue
        got = themes(done[i])
        missing, bad = judge_line(got, k["must"], k["wrong"])
        asked += len([g for g in k["must"].split("+") if g])
        found += len([g for g in k["must"].split("+") if g]) - len(missing)
        traps += len(k["wrong"].split())
        fell += len(bad)
        line = [", ".join(f"{t['id']} {names[t['id']]} ({t['salience']})" for t in done[i]["themes"]) or "no theme"]
        line += [f"MISSING {m}" for m in missing] + [f"WRONG {b}" for b in bad]
        print(f"{'!!' if missing or bad else 'ok'} {i}: {' | '.join(line)}\n     {text[i][:110]}")
        for n, r in enumerate(readers, 1):
            if r[i]["proposal"]["label"]:
                print(f"     reader {n} proposes: {r[i]['proposal']['label']}")
    same = sum(panel.same("R2", readers[0][i], readers[1][i]) for i in done)
    alike = sum(themes(readers[0][i]) == themes(readers[1][i]) for i in done)
    print(f"\n{len(done)} of {len(key)} passages. Expected themes found: {found} of {asked}. Wrong themes given: {fell} of {traps} traps."
          f"\nThe two readers gave the same themes in {alike}, and agreed on everything in {same}.")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--score", action="store_true")
    p.add_argument("--only", nargs="+", metavar="ID", help="only the windows whose id holds one of these")
    a = p.parse_args()
    cb = Codebook()
    wins = json.loads((a.folder / "windows.json").read_text(encoding="utf-8"))
    with (a.folder / "key.csv").open(encoding="utf-8", newline="") as f:
        key = {r["unit_id"]: r for r in csv.DictReader(f)}
    names = panel._label_names(cb)
    unknown = {x for k in key.values() for x in (k["must"].replace("+", " ").replace("/", " ") + " " + k["wrong"]).split()} - set(cb.theme_ids)
    if unknown or set(key) != {t["id"] for w in wins for t in w["targets"]}:
        raise SystemExit(f"key.csv does not fit the passages or the theme list: {sorted(unknown)}")
    if a.only:
        wins = [w for w in wins if any(x in w["id"] for x in a.only)]
        key = {t["id"]: key[t["id"]] for w in wins for t in w["targets"]}
    readers = [(m, Agent("R2", cb, model=m, effort=e)) for m, e in panel.READERS]
    judge = Agent("J2", cb)
    d = a.folder / f"run-{sha256([x.fixed_hash for x in (*(r for _, r in readers), judge)])[:8]}"
    if not a.score:
        d.mkdir(exist_ok=True)
        exe, enums = kit.find_claude(), cb.enums()
        for m, r in readers:
            ask_all(exe, r, wins, d / kit.out_name("R2", m), enums, f"Reader {m}")
        ask_all(exe, judge, panel.judge_windows(d, "R2", wins, names), d / kit.out_name("J2", JUDGE), enums, "Judge")
    print(f"Theme list {cb.version}, {d.name}")
    score(d, wins, key, names)


if __name__ == "__main__":
    main()
