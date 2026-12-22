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


def from_panel(cfg: dict, book: dict, decided: list[dict]) -> list[dict]:
    """Verses labelled by two readers and a judge (panel.py), with speakers and people from published data."""
    d = pathlib.Path(cfg["out_dir"]) / book["id"]
    cb, aliases = Codebook(), load_aliases()
    info = {t["id"]: (t["label"], t.get("domain") or t.get("group")) for t in cb.themes["themes"] + cb.topics["topics"]}
    got, pub = {x["unit_id"]: x for x in decided}, _latest(d / "published.jsonl")
    out = []
    for u in _jsonl(d / "sentences.jsonl") + _jsonl(d / "absent.jsonl"):
        x, p = got.get(u["id"], {}), pub.get(u["id"], {})
        done = all(k in x for k in ("themes", "norms", "speech_act"))
        r = {**u, "in_greek": bool(u["text"]), "agents": ["panel"] if x else [],
             "status": "not in Greek text" if not u["text"] else "labelled" if done else "partly labelled" if x else "not labelled",
             "speaker": canon(p.get("speaker", ""), aliases), "addressee": canon(p.get("addressee", ""), aliases),
             "speaker_votes": f"{p['votes']} of {p['of']}" if p.get("speaker") and p["votes"] else "",
             "speaker_others": [o for o in p.get("others", [])], "speaker_inferred": bool(p.get("from_web")),
             "speaker_level": "none" if not p.get("speaker") else "high" if p["votes"] == p["of"] else "medium",
             "speech_act": x.get("speech_act", ""), "force": x.get("force", ""), "social": x.get("social", []),
             "norms": x.get("norms", []), "passing": [], "proposal": "; ".join(dict.fromkeys(x.get("proposals", []))),
             "mentions": [{**m, "name": canon(m["referent"], aliases), "social_category": "", "role": ""} for m in p.get("mentions", [])],
             "reasons": x.get("reasons", {}), "open": x.get("open", []), "agreed": x.get("agreed", []), "model": "two readers and a judge" if x else "", "card": ""}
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
