"""Join everything known about each verse, and give every label a confidence level from evidence.

A model's own confidence number is not used. The level comes from a second, different model that labelled the
same verse without seeing the first one's answer:
  high    the second model gave the same label
  medium  it gave a neighbouring one (same theme domain or topic group; a rule of another kind)
  low     it gave nothing close
  none    the second model has not labelled this verse yet
"""
from __future__ import annotations

import collections
import json
import pathlib
import re

from .assemble import ROOT, Codebook, variant_tag
from .report import _latest, carry_speakers
from .verify import span_ok

LEVELS = ["high", "medium", "low", "none"]


def _jsonl(path: pathlib.Path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def canon(name: str, aliases: dict[str, str]) -> str:
    """One spelling per person or group: 'the Jews', 'The Jews' and 'Jews' become 'Jews'."""
    n = re.sub(r"\s+", " ", (name or "").replace("*", " ")).strip(" .,;:'\"")
    n = re.sub(r"^(the|a|an)\s+", "", n, flags=re.I)
    if n.lower() in ("", "none", "narrator", "unknown", "empty", "n/a", "no one", "no one in particular"):
        return ""
    return aliases.get(n.lower(), n[:1].upper() + n[1:])


def load_aliases() -> dict[str, str]:
    import yaml
    path = ROOT / "codebook" / "aliases.yaml"
    data = yaml.safe_load(path.read_text(encoding="utf-8")) if path.exists() else {}
    return {v.lower(): k for k, vs in (data or {}).items() for v in [k, *vs]}


def tags(cfg: dict, which: str) -> dict[str, str]:
    """File tag of a model's outputs per agent. which: 'primary' or 'second'."""
    m = cfg.get(which) or {}
    if not m.get("model"):
        return {}
    lane = m.get("text", "")
    return {a: variant_tag(m["model"], "" if a == "S1" else lane) for a in ("S1", "S2", "S3", "S4")}


def _records(d: pathlib.Path, tag: dict[str, str]) -> dict[str, dict]:
    return {a: _latest(d / f"out_{a}@{t}.jsonl") for a, t in tag.items()}


def label_level(label: str, other: set[str], group: dict[str, str]) -> str:
    if label in other:
        return "high"
    return "medium" if group.get(label) in {group.get(o) for o in other} else "low"


def corrections(cfg: dict, book: dict) -> dict[str, list[dict]]:
    """Labels changed after the run: <out_dir>/panel/<book>/corrections.jsonl, one change per line. The file is private,
    like the labels, and decided.jsonl is never edited, so the first answer stays on record.

    {"unit_id", "kind": "themes" or "topics", "remove": id or "", "add": {"id", "salience", "span", "level"} or null,
     "settles": [suggested labels this answers], "by", "date", "why"}
    A rule can only be dropped: "kind": "norms" with its quoted words in "remove". So can a
    group tag: "kind": "social" with its category."""
    out: dict[str, list[dict]] = {}
    for c in _jsonl(pathlib.Path(cfg["out_dir"]) / "panel" / book["id"] / "corrections.jsonl"):
        out.setdefault(c["unit_id"], []).append(c)
    return out


def correct(x: dict, text: str, changes: list[dict], known: dict) -> dict:
    """The decided labels of one verse with its corrections. Stops on one that does not fit, rather than skip it."""
    x = {**x, "corrections": changes}
    for c in changes:
        kind, add, gone, where = c["kind"], c.get("add"), c.get("remove"), f"correction for {c['unit_id']}"
        if kind == "norms":
            left = [n for n in x.get(kind, []) if n["span"] != gone]
            if add or len(left) == len(x.get(kind, [])):
                raise ValueError(f"{where}: a rule can only be dropped, and '{gone}' must be one of this verse")
            x |= {kind: left, "open": [k for k in x.get("open", []) if k != "R3"],
                  "reasons": {k: v for k, v in x.get("reasons", {}).items() if k != "R3"}}
            continue
        if kind == "social":
            left = [m for m in x.get(kind, []) if m["category"] != gone]
            if add or len(left) == len(x.get(kind, [])):
                raise ValueError(f"{where}: a group tag can only be dropped, and '{gone}' must be one of this verse")
            x[kind] = left
            continue
        have = [t["id"] for t in x.get(kind, [])]
        if gone and gone not in have:
            raise ValueError(f"{where}: {gone} is not on this verse")
        labels = [t for t in x.get(kind, []) if t["id"] != gone]
        if add:
            if add["id"] not in known:
                raise ValueError(f"{where}: {add['id']} is not in the codebook")
            if add["id"] in [t["id"] for t in labels]:
                raise ValueError(f"{where}: {add['id']} is already on this verse")
            if not add["span"] or not span_ok(add["span"], text):
                raise ValueError(f"{where}: the words '{add['span']}' are not in the verse")
            labels.append(add)
        settled = {s.lower() for s in c.get("settles", [])}
        x[kind] = labels
        x["proposals"] = [p for p in x.get("proposals", []) if p.lower() not in settled]
    return x


def from_panel(cfg: dict, book: dict, decided: list[dict]) -> list[dict]:
    """Verses labelled by two readers and a judge (panel.py), with speakers and people from published data."""
    d, fixes = pathlib.Path(cfg["out_dir"]) / book["id"], corrections(cfg, book)
    cb, aliases = Codebook(), load_aliases()
    info = {t["id"]: (t["label"], t.get("domain") or t.get("group")) for t in cb.themes["themes"] + cb.topics["topics"]}
    got, pub = {x["unit_id"]: x for x in decided}, _latest(d / "published.jsonl")
    out = []
    if fixes.keys() - got.keys():
        raise ValueError(f"corrections for verses without labels: {sorted(fixes.keys() - got.keys())}")
    for u in _jsonl(d / "sentences.jsonl") + _jsonl(d / "absent.jsonl"):
        x, p = got.get(u["id"], {}), pub.get(u["id"], {})
        if u["id"] in fixes:
            x = correct(x, u["text"], fixes[u["id"]], info)
        done = all(k in x for k in ("themes", "norms", "speech_act"))
        r = {**u, "in_greek": bool(u["text"]), "agents": ["panel"] if x else [],
             "status": "not in Greek text" if not u["text"] else "labelled" if done else "partly labelled" if x else "not labelled",
             "speaker": canon(p.get("speaker", ""), aliases), "addressee": canon(p.get("addressee", ""), aliases),
             "speaker_votes": f"{p['votes']} of {p['of']}" if p.get("speaker") and p["votes"] else "",
             "speaker_others": [o for o in p.get("others", [])], "speaker_inferred": bool(p.get("from_web")),
             "unnamed": book.get("unnamed", "") if u["chapter"] >= book.get("no_speaker_from", 10 ** 6) else "",
             "speaker_level": "none" if not p.get("speaker") else "high" if p["votes"] == p["of"] else "medium",
             "speech_act": x.get("speech_act", ""), "force": x.get("force", ""), "social": x.get("social", []),
             "norms": x.get("norms", []), "passing": [], "proposal": "; ".join(dict.fromkeys(x.get("proposals", []))),
             "mentions": [{**m, "name": canon(m["referent"], aliases), "social_category": "", "role": ""} for m in p.get("mentions", [])],
             "reasons": x.get("reasons", {}), "open": x.get("open", []), "agreed": x.get("agreed", []),
             "corrections": [{**c, "added": info[c["add"]["id"]][0] if c.get("add") else "",
                              "removed": f"the rule “{c['remove']}”" if c["kind"] == "norms"
                              else f"the group {c['remove'].replace('_', ' ')}" if c["kind"] == "social"
                              else info.get(c.get("remove"), ("",))[0]} for c in x.get("corrections", [])],
             "model": "two readers and a judge" if x else "", "card": ""}
        for kind in ("themes", "topics"):
            full = [{"id": t["id"], "label": info[t["id"]][0], "group": info[t["id"]][1], "kind": kind, "salience": t["salience"],
                     "span": t["span"], "level": t["level"]} for t in x.get(kind, [])]
            full.sort(key=lambda t: (-t["salience"], LEVELS.index(t["level"])))
            r[kind] = [t for t in full if t["salience"] >= 2]
            r["passing"] += [t for t in full if t["salience"] < 2]
        main = r["themes"][:1] or r["topics"][:1] or r["norms"][:1]
        r["confidence"] = (main[0]["level"] if main else "none" if not done else "low" if "R2" in r["open"]
                           else "high" if "R2" in x["agreed"] else "medium")
        r["review"] = bool(x.get("review") or x.get("unsettled"))
        out.append(r)
    return sorted(out, key=lambda r: (r["chapter"], r["verse"]))


def merge(cfg: dict, book: dict) -> list[dict]:
    decided = _jsonl(pathlib.Path(cfg["out_dir"]) / "panel" / book["id"] / "decided.jsonl")
    if decided:  # the panel's labels replace those of the local models
        return from_panel(cfg, book, decided)
    d = pathlib.Path(cfg["out_dir"]) / book["id"]
    cb, aliases = Codebook(), load_aliases()
    info = {t["id"]: (t["label"], t["domain"]) for t in cb.themes["themes"]}
    info |= {t["id"]: (t["label"], t["group"]) for t in cb.topics["topics"]}
    group = {k: v[1] for k, v in info.items()}
    units, paras = _jsonl(d / "sentences.jsonl"), _jsonl(d / "paragraphs.jsonl")
    p, s = _records(d, tags(cfg, "primary")), _records(d, tags(cfg, "second"))
    for recs in (p, s):
        if recs.get("S1"):
            carry_speakers(recs["S1"], paras)
    out = []
    for u in units + _jsonl(d / "absent.jsonl"):
        uid = u["id"]
        got = {a: p.get(a, {}).get(uid) for a in ("S1", "S2", "S3", "S4")}
        sec = {a: s.get(a, {}).get(uid) for a in ("S1", "S2", "S3")}
        r = {**u, "in_greek": bool(u["text"]), "agents": [a for a, x in got.items() if x],
             "speaker": "", "addressee": "", "speech_act": "", "force": "", "speaker_level": "none",
             "speaker_inferred": False, "themes": [], "topics": [], "norms": [], "mentions": [], "proposal": ""}
        r["status"] = ("not in Greek text" if not u["text"] else "labelled" if len(r["agents"]) == 4
                       else "partly labelled" if r["agents"] else "not labelled")
        if got["S1"]:
            g = got["S1"]
            r |= {"speaker": canon(g["speaker"], aliases), "addressee": canon(g["addressee"], aliases),
                  "speech_act": g["speech_act"], "force": g["force"], "speaker_inferred": "*" in (g["speaker"] or "")}
            if sec["S1"]:
                other = canon(sec["S1"]["speaker"], aliases)
                r["speaker_level"] = ("high" if other == r["speaker"] else
                                      "medium" if not other or not r["speaker"] else "low")
                if u.get("flag") and r["speaker_level"] == "high":
                    r["speaker_level"] = "medium"  # scholars disagree here, so two models agreeing settles nothing
        if got["S2"]:
            for kind in ("themes", "topics"):
                other = {t["id"] for t in sec["S2"].get(kind, [])} if sec["S2"] else None
                r[kind] = sorted(({"id": t["id"], "label": info[t["id"]][0], "group": info[t["id"]][1],
                                   "salience": t["salience"], "span": t["span"],
                                   "level": "none" if other is None else label_level(t["id"], other, group)}
                                  for t in got["S2"].get(kind, [])),
                                 key=lambda t: (-t["salience"], LEVELS.index(t["level"])))
            r["proposal"] = (got["S2"].get("proposal") or {}).get("label", "")
        if got["S3"]:
            other = collections.Counter(n["modality"] for n in sec["S3"]["norms"]) if sec["S3"] else None
            for n in got["S3"].get("norms", []):
                level = ("none" if other is None else "high" if other[n["modality"]] else "medium" if other else "low")
                r["norms"].append({**n, "level": level})
        if got["S4"]:
            r["mentions"] = [{**m, "name": canon(m["referent"], aliases)} for m in got["S4"]["mentions"]]
        main = r["themes"][:1] or r["topics"][:1] or r["norms"][:1]
        r["confidence"] = main[0]["level"] if main else r["speaker_level"]
        r["review"] = (r["speaker_level"] == "low"
                       or any(t["level"] == "low" and t["salience"] >= 2 for t in r["themes"] + r["topics"])
                       or any(n["level"] == "low" for n in r["norms"]))
        prov = (got["S2"] or got["S1"] or {}).get("_prov", {})
        r["model"], r["card"] = prov.get("model", ""), prov.get("card", "")
        out.append(r)
    return sorted(out, key=lambda r: (r["chapter"], r["verse"]))


def measured(cfg: dict, book: dict, rows: list[dict]) -> dict:
    """How often labels at each level match the reference labels: {kind: {level: (matches, total)}}."""
    if (pathlib.Path(cfg["out_dir"]) / "panel" / book["id"] / "decided.jsonl").exists():
        return {}  # the panel is stronger than the reference set, so matching it would say nothing
    g = pathlib.Path(cfg["out_dir"]) / "gold" / book["id"]
    ref2, ref3 = _latest(g / "gold_S2.jsonl"), _latest(g / "gold_S3.jsonl")
    res = {k: {lv: [0, 0] for lv in LEVELS} for k in ("themes", "topics", "norms")}
    for r in rows:
        if r["id"] in ref2:
            for kind in ("themes", "topics"):
                truth = {t["id"] for t in ref2[r["id"]].get(kind, [])}
                for t in r[kind]:
                    res[kind][t["level"]][0] += t["id"] in truth
                    res[kind][t["level"]][1] += 1
        if r["id"] in ref3:
            truth = collections.Counter(n["modality"] for n in ref3[r["id"]].get("norms", []))
            for n in r["norms"]:
                res["norms"][n["level"]][0] += truth[n["modality"]] > 0
                res["norms"][n["level"]][1] += 1
    return {k: {lv: tuple(v) for lv, v in d.items()} for k, d in res.items()}
