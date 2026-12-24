"""Runner: windows -> Claude (sync or Message Batches) -> verifier -> JSONL outputs + ledger.

Every job is keyed by card + window text, so re-running skips finished work. A hard spend cap
(--max-usd) is checked against the ledger before anything is sent.
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import pathlib
import time

import yaml

from .assemble import ROOT, Agent, Codebook, sha256
from .ledger import Ledger
from .ollama import OllamaClient, OllamaUnreachable
from .openrouter import OpenRouterClient
from .verify import verify

# Rough output tokens per target unit, used only for estimates before a run.
EST_OUT_PER_UNIT = {"S1": 60, "S2": 90, "S3": 70, "S4": 130, "A1T": 150, "A1N": 180,
                    # Measured on 36 windows of John with Opus and Sonnet at medium effort (then doubled by the effort factor).
                    "R2": 85, "R3": 40, "R5": 50, "J2": 120, "J3": 120, "J5": 90}
EFFORT_OUT_FACTOR = {"low": 1.0, "medium": 2.0, "high": 3.0}  # thinking adds output tokens
BATCH_CHUNK = 5000
RENTED_MAX_USD = 1.0  # all OpenRouter spend per ledger; separate from the Claude budget


def load_prices() -> dict:
    return yaml.safe_load((ROOT / "agents/models.lock").read_text(encoding="utf-8"))["models"]


def cost_usd(usage: dict, model: str, mode: str, prices: dict) -> float:
    p = prices[model]["batch" if mode == "batch" else "standard"]
    return (usage.get("input", 0) * p["input"] + usage.get("output", 0) * p["output"]
            + usage.get("cache_read", 0) * p["cache_read"]
            # An entry kept for an hour costs 2x the input price to write, one kept for five minutes 1.25x.
            + (usage.get("cache_write", 0) + 0.6 * usage.get("cache_write_1h", 0)) * p["cache_write"]) / 1e6


def usage_of(message) -> dict:
    u = getattr(message, "usage", None)
    g = (lambda k: getattr(u, k, 0) or 0) if u is not None else (lambda k: 0)
    return {"input": g("input_tokens"), "output": g("output_tokens"),
            "cache_read": g("cache_read_input_tokens"), "cache_write": g("cache_creation_input_tokens"),
            "cache_write_1h": getattr(getattr(u, "cache_creation", None), "ephemeral_1h_input_tokens", 0) or 0}  # part of cache_write


def text_of(message) -> str:
    return "".join(getattr(b, "text", "") for b in message.content if getattr(b, "type", "") == "text")


def custom_id(agent_short: str, job_key: str) -> str:
    return f"{agent_short}-{job_key[:48]}"


def batch_params(params: dict) -> dict:
    """A batch may wait longer than five minutes, so its cached instructions are kept for an hour."""
    return {**params, "system": [{**b, "cache_control": {"type": "ephemeral", "ttl": "1h"}} if "cache_control" in b else b
                                 for b in params["system"]]}


class Runner:
    def __init__(self, cfg: dict, client=None, local_client=None):
        self.cfg = cfg
        self.out = pathlib.Path(cfg["out_dir"])
        self.out.mkdir(parents=True, exist_ok=True)
        self.ledger = Ledger(pathlib.Path(cfg.get("ledger") or self.out / "ledger.sqlite"))
        # Other ledgers whose spend counts toward the same cap (the gold set has its own ledger).
        self.spend_ledgers = [Ledger(p) for p in cfg.get("spend_ledgers", []) if pathlib.Path(p).exists()]
        self.codebook = Codebook()
        self.enums = self.codebook.enums()
        self.prices = load_prices()
        self._client = client
        self._local = local_client
        self._rented = None
        self._agents: dict[str, Agent] = {}

    @property
    def client(self):
        if self._client is None:
            import anthropic
            self._client = anthropic.Anthropic(max_retries=4)
        return self._client

    @property
    def local(self) -> OllamaClient:
        if self._local is None:
            self._local = OllamaClient(self.cfg.get("ollama_url"))
        return self._local

    @property
    def rented(self) -> OpenRouterClient:
        if self._rented is None:
            self._rented = OpenRouterClient()
        return self._rented

    def provider(self, model: str) -> str:
        if model not in self.prices:
            raise SystemExit(f"{model} is not in agents/models.lock. Add it there first.")
        return self.prices[model]["provider"]

    def is_local(self, model: str) -> bool:
        return self.provider(model) == "ollama"

    def over_cap(self, model: str, max_usd: float) -> bool:
        p = self.provider(model)
        return p != "ollama" and self.spent(p) >= (RENTED_MAX_USD if p == "openrouter" else max_usd)

    def agent(self, short: str, model: str | None = None, effort: str | None = None, lane: str = "") -> Agent:
        key = (short, model or "", effort or "", lane)
        if key not in self._agents:
            self._agents[key] = Agent(short, self.codebook, model=model, effort=effort, lane=lane,
                                      rules=bool(self.prices.get(model or "", {}).get("rules")))
        return self._agents[key]

    def ag(self, job: dict) -> Agent:
        return self.agent(job["agent"], job.get("model"), job.get("effort"), job.get("lane", ""))

    def spent(self, provider: str = "anthropic") -> float:
        """Claude spend is everything not known to be another provider's, so an unknown model still counts against the cap."""
        ledgers = [self.ledger, *self.spend_ledgers]
        rented = sum(lg.spent({m for m, s in self.prices.items() if s["provider"] == "openrouter"}) for lg in ledgers)
        return rented if provider == "openrouter" else sum(lg.spent() for lg in ledgers) - rented

    # ---------- planning ----------
    def windows(self, book: str, agent: Agent, limit: int | None = None) -> list[dict]:
        path = self.out / book / agent.windows_file
        if not path.exists():
            raise SystemExit(f"{path} not found. Run `python -m pipeline split` first.")
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        return rows[:limit] if limit else rows

    def plan(self, agents: list[str], books: list[str], limit: int | None,
             model: str | None = None, effort: str | None = None, lane: str = "") -> list[dict]:
        items = []
        for a in agents:
            ag = self.agent(a, model, effort, lane)
            items += [(a, b, w) for b in books for w in self.windows(b, ag, limit)]
        return self.plan_windows(items, model, effort, lane)

    def plan_windows(self, items: list[tuple], model: str | None = None, effort: str | None = None,
                     lane: str = "") -> list[dict]:
        """items: (agent_short, book, window). Registers jobs in the ledger, returns the runnable ones."""
        jobs = []
        for a, b, w in items:
            ag = self.agent(a, model, effort, lane)
            key = ag.job_key(w)
            self.ledger.ensure(key, custom_id(a, key), a, ag.version_tag, b, w["id"], ag.prompt_hash(w), ag.model)
            if self.ledger.runnable(key):
                jobs.append({"key": key, "agent": a, "book": b, "window": w, "model": model, "effort": effort,
                             "lane": lane})
        self.ledger.commit()
        return jobs

    def estimate(self, jobs: list[dict], mode: str) -> dict:
        usd, calls, by_agent = 0.0, 0, {}
        for j in jobs:
            ag = self.ag(j)
            sys_tok = len(ag.system) // 4
            user_tok = len(ag.user_message(j["window"])) // 4 + 50
            out_tok = int((EST_OUT_PER_UNIT[j["agent"]] * len(j["window"]["targets"]) + 40)
                          * EFFORT_OUT_FACTOR.get(ag.card.get("effort") or "low", 1.0))
            # Assume one call in ten has to write the cached system prompt. In the John run it was 1 to 2 in 100;
            # batches don't guarantee cache hits, so this stays on the careful side.
            usage = {"input": user_tok, "output": out_tok, "cache_read": sys_tok * 9 // 10, "cache_write": sys_tok // 10}
            c = cost_usd(usage, ag.model, mode, self.prices)
            usd += c
            calls += 1
            name = j["agent"] + (f"@{ag.variant}" if ag.variant else "")
            by_agent[name] = by_agent.get(name, 0) + c
        return {"calls": calls, "usd": usd, "by_agent": by_agent}

    # ---------- results ----------
    def _write(self, book: str, name: str, rows: list[dict]):
        if not rows:
            return
        with (self.out / book / name).open("a", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")

    def process(self, job: dict, message, mode: str, batch_id: str | None = None) -> str:
        ag = self.ag(job)
        usage = usage_of(message)
        reported = getattr(message, "cost", None)
        cost = reported if isinstance(reported, (int, float)) else cost_usd(usage, ag.model, mode, self.prices)
        reply = text_of(message)
        res = verify(job["agent"], job["window"], reply, self.enums)
        if getattr(message, "stop_reason", None) in ("refusal", "schema_enforcement_failed"):
            res["fatal"] = f"{message.stop_reason}; {res['fatal'] or ''}"
        if getattr(message, "stop_reason", None) == "max_tokens":
            res["fatal"] = (res["fatal"] or "") + " (reply cut off at max_tokens)"
        prov = {"agent": job["agent"], "card": ag.version_tag, "base": ag.card["base"],
                "codebook": self.codebook.version, "model": getattr(message, "model", ag.model),
                "message_id": getattr(message, "id", None), "batch_id": batch_id,
                "prompt_hash": ag.prompt_hash(job["window"]), "window_id": job["window"]["id"],
                "digest": getattr(message, "digest", None), "mode": mode, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        suffix = f"@{ag.variant}" if ag.variant else ""
        self._write(job["book"], f"out_{job['agent']}{suffix}.jsonl", [{**r, "_prov": prov} for r in res["accepted"]])
        rej = [{**r, "_prov": prov} for r in res["rejected"]]
        if res["fatal"]:
            rej.append({"fatal": res["fatal"], "reply": reply[:2000], "_prov": prov})
        self._write(job["book"], f"rejects_{job['agent']}{suffix}.jsonl", rej)
        status = "done" if not res["missing"] and not res["rejected"] and not res["fatal"] else (
            "partial" if res["accepted"] else "failed")
        self.ledger.record(job["key"], status, usage, cost, len(res["accepted"]), len(res["rejected"]),
                           len(res["missing"]), res["fatal"])
        return status

    # ---------- sync mode ----------
    def run_sync(self, jobs: list[dict], max_usd: float, workers: int = 4) -> dict:
        if any(self.provider(self.ag(j).model) == "openrouter" for j in jobs):
            self.rented  # stop before using up attempts when the key is missing
        counts: dict[str, int] = {}
        stopped, t0 = False, time.time()

        def call(job):
            ag = self.ag(job)
            try:
                if self.is_local(ag.model):
                    return job, self.local.label(ag, job["window"], self.prices[ag.model], job["attempt"]), None
                if self.provider(ag.model) == "openrouter":
                    return job, self.rented.label(ag, job["window"], self.prices[ag.model], job["attempt"]), None
                return job, self.client.messages.create(**ag.request(job["window"])), None
            except Exception as e:  # noqa: BLE001 - API errors are recorded and the run continues
                return job, None, e

        with cf.ThreadPoolExecutor(max_workers=workers) as pool:
            pending = list(jobs)
            futures = set()
            while pending or futures:
                while pending and len(futures) < workers:
                    if self.over_cap(self.ag(pending[0]).model, max_usd):
                        stopped = True
                        pending = []
                        break
                    job = pending.pop(0)
                    job["attempt"] = self.ledger.get(job["key"])["attempts"]
                    self.ledger.mark_submitted(job["key"], None, "sync")
                    futures.add(pool.submit(call, job))
                if not futures:
                    break
                done, futures = cf.wait(futures, return_when=cf.FIRST_COMPLETED)
                for f in done:
                    job, msg, err = f.result()
                    if isinstance(err, OllamaUnreachable):
                        self.ledger.release(job["key"])
                        self.ledger.commit()
                        if pending or not stopped:
                            print(f"  {err} Nothing is lost; run the same command again later.")
                        pending, stopped = [], True
                        continue
                    if err is not None:
                        st = "failed"
                        self.ledger.record(job["key"], "failed", {}, 0, 0, 0, len(job["window"]["targets"]),
                                           f"API error: {type(err).__name__}: {err}"[:300])
                        print(f"  API error on {job['window']['id']}: {type(err).__name__}: {str(err)[:200]}")
                    else:
                        st = self.process(job, msg, "sync")
                    counts[st] = counts.get(st, 0) + 1
                    self.ledger.commit()
                    n = sum(counts.values())
                    if n % 25 == 0:
                        rate = (time.time() - t0) / n
                        print(f"  {n}/{len(jobs)} windows, about {rate * (len(jobs) - n) / 60:.0f} min left", flush=True)
        return {"counts": counts, "stopped_by_cap": stopped}

    # ---------- batch mode ----------
    def submit_batches(self, jobs: list[dict]) -> list[str]:
        ids = []
        groups: dict[tuple, list[dict]] = {}
        for j in jobs:
            groups.setdefault((j["agent"], j.get("model") or "", j.get("effort") or ""), []).append(j)
        for (a, model, effort), js in groups.items():
            ag = self.agent(a, model or None, effort or None)
            if self.provider(ag.model) != "anthropic" or any(j.get("lane") for j in js):
                raise SystemExit("Batch mode is for Claude on the plain windows only. Use sync mode.")
            for i in range(0, len(js), BATCH_CHUNK):
                chunk = js[i:i + BATCH_CHUNK]
                reqs = [{"custom_id": custom_id(a, j["key"]), "params": batch_params(ag.request(j["window"]))} for j in chunk]
                batch = self.client.messages.batches.create(requests=reqs)
                self.ledger.add_batch(batch.id, f"{a}|{model}|{effort}", {j["book"] for j in chunk}, len(chunk))
                for j in chunk:
                    self.ledger.mark_submitted(j["key"], batch.id, "batch")
                self.ledger.commit()
                ids.append(batch.id)
        return ids

    def _window_index(self, book: str, agent: Agent) -> dict:
        return {w["id"]: w for w in self.windows(book, agent)}

    def collect(self, wait: bool = False, poll_seconds: int = 30, windows_for=None) -> dict:
        """windows_for(agent_short, book) -> {window_id: window}; defaults to the book's window files."""
        counts: dict[str, int] = {}
        while True:
            open_ = self.ledger.open_batches()
            if not open_:
                break
            still_running = 0
            for b in open_:
                info = self.client.messages.batches.retrieve(b["batch_id"])
                if info.processing_status != "ended":
                    still_running += 1
                    continue
                a, model, effort = (b["agent"].split("|") + ["", ""])[:3]
                ag = self.agent(a, model or None, effort or None)
                index = {bk: (windows_for(a, bk) if windows_for else self._window_index(bk, ag))
                         for bk in b["books"].split(",")}
                for entry in self.client.messages.batches.results(b["batch_id"]):
                    row = self.ledger.by_custom_id(entry.custom_id)
                    if row is None:
                        continue
                    job = {"key": row["job_key"], "agent": row["agent"], "book": row["book"],
                           "window": index[row["book"]][row["window_id"]], "model": model or None,
                           "effort": effort or None}
                    if entry.result.type == "succeeded":
                        st = self.process(job, entry.result.message, "batch", b["batch_id"])
                    else:
                        st = "failed"
                        err = getattr(entry.result, "error", None)
                        self.ledger.record(job["key"], "failed", {}, 0, 0, 0, len(job["window"]["targets"]),
                                           f"{entry.result.type}: {err}"[:300])
                    counts[st] = counts.get(st, 0) + 1
                self.ledger.close_batch(b["batch_id"], "ended")
                self.ledger.commit()
            if not still_running or not wait:
                if still_running:
                    counts["still_running_batches"] = still_running
                break
            print(f"  {still_running} batch(es) still running; checking again in {poll_seconds}s (Ctrl+C is safe)")
            time.sleep(poll_seconds)
        return counts


def book_ids(cfg: dict, wanted: list[str] | None) -> list[str]:
    ids = [b["id"] for b in cfg["books"]]
    if not wanted or wanted == ["all"]:
        return ids
    bad = [w for w in wanted if w not in ids]
    if bad:
        raise SystemExit(f"Unknown book(s): {', '.join(bad)}. Known: {', '.join(ids)}")
    return wanted


def fingerprint_cfg(cfg: dict) -> str:
    return sha256(cfg)[:12]
