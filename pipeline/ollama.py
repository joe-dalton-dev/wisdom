"""Local models through Ollama's HTTP API. Standard library only.

Differences from the Claude path that matter for quality:
- Ollama's default context is 4k tokens on cards under 24 GB and long prompts are cut without an error.
  Every request sets num_ctx and sends truncate=false, so an oversized prompt fails instead.
- The output schema is tightened per window (one record per target, only the targets' ids, at most 3 labels,
  no empty spans), because small models skip or repeat records more often.
- The first attempt runs at temperature 0. Retries need some randomness or they repeat the same mistake.
"""
from __future__ import annotations

import copy
import json
import re
import types
import urllib.error
import urllib.request

DEFAULT_URL = "http://127.0.0.1:11434"
MAX_ITEMS = {"themes": 3, "topics": 3, "norms": 6, "mentions": 12}
NUM_PREDICT = 4096


class OllamaError(RuntimeError):
    pass


class OllamaUnreachable(OllamaError):
    """The server is down or was closed. No attempt was used up."""


def window_schema(schema: dict, window: dict) -> dict:
    s = copy.deepcopy(schema)
    ids = [t["id"] for t in window["targets"]]
    recs = s["properties"]["records"]
    recs["minItems"] = recs["maxItems"] = len(ids)
    props = recs["items"]["properties"]
    props["unit_id"]["enum"] = ids
    for name, n in MAX_ITEMS.items():
        if name in props:
            props[name]["maxItems"] = n
            span = props[name]["items"]["properties"].get("span")
            if span:
                span["minLength"] = 1
    return s


class OllamaClient:
    def __init__(self, url: str | None = None, timeout: int = 900):
        self.url = (url or DEFAULT_URL).rstrip("/")
        self.timeout = timeout
        self._digests: dict[str, str] | None = None
        self.stats = {"calls": 0, "out_tokens": 0, "out_seconds": 0.0, "seconds": 0.0}

    def call(self, path: str, body: dict | None = None) -> dict:
        req = urllib.request.Request(self.url + path, method="POST" if body is not None else "GET",
                                     data=json.dumps(body).encode("utf-8") if body is not None else None,
                                     headers={"Content-Type": "application/json"})
        # Never send local traffic through a system proxy.
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(req, timeout=self.timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            raise OllamaError(f"Ollama {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from e
        except urllib.error.URLError as e:
            raise OllamaUnreachable(f"Cannot reach Ollama at {self.url}: {e.reason}. Is it running?") from e

    def digests(self) -> dict[str, str]:
        if self._digests is None:
            self._digests = {m["name"]: m.get("digest", "") for m in self.call("/api/tags").get("models", [])}
        return self._digests

    def chat(self, model: str, system: str, user: str, schema: dict | None, spec: dict, attempt: int = 0,
             num_predict: int | None = None) -> dict:
        body = {"model": spec.get("model", model), "stream": False, "keep_alive": "30m", "truncate": False, "shift": False,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                "options": {"num_ctx": spec.get("num_ctx", 20480), "num_predict": num_predict or spec.get("num_predict", NUM_PREDICT),
                            "temperature": 0 if attempt == 0 else 0.4, "seed": 7 + attempt}}
        if "think" in spec:
            body["think"] = spec["think"]
        if schema is not None:
            body["format"] = schema
        r = self.call("/api/chat", body)
        self.stats["calls"] += 1
        self.stats["out_tokens"] += r.get("eval_count", 0)
        self.stats["out_seconds"] += r.get("eval_duration", 0) / 1e9
        self.stats["seconds"] += r.get("total_duration", 0) / 1e9
        return r

    def label(self, agent, window: dict, spec: dict, attempt: int = 0):
        """One window -> an object shaped like a Claude message, so the runner treats both the same."""
        r = self.chat(agent.model, agent.system, agent.user_message(window), window_schema(agent.schema, window),
                      spec, attempt)
        usage = types.SimpleNamespace(input_tokens=r.get("prompt_eval_count", 0), output_tokens=r.get("eval_count", 0),
                                      cache_read_input_tokens=0, cache_creation_input_tokens=0)
        return types.SimpleNamespace(
            id=None, model=agent.model, digest=self.digests().get(spec.get("model", agent.model), ""), usage=usage,
            stop_reason="max_tokens" if r.get("done_reason") == "length" else "end_turn",
            content=[types.SimpleNamespace(type="text", text=r["message"]["content"])])


def doctor(client: OllamaClient, models: list[str], agent, window: dict, specs: dict) -> list[dict]:
    """Check each model on one real window: reachable, fits the card, honours the format, reads the full prompt."""
    version = client.call("/api/version").get("version", "?")
    have = client.digests()
    out = []
    for m in models:
        row = {"ollama": version, "model": m, "installed": specs[m].get("model", m) in have}
        name = specs[m].get("model", m)
        if not row["installed"]:
            row["fix"] = f"ollama pull {name}"
            out.append(row)
            continue
        try:
            schema = window_schema(agent.schema, window)
            r = client.chat(m, agent.system, agent.user_message(window), schema, specs[m])
            ps = next((p for p in client.call("/api/ps").get("models", []) if p["name"] == name), {})
            row["gb"] = round(ps.get("size", 0) / 1e9, 1)
            row["on_gpu_pct"] = round(100 * ps.get("size_vram", 0) / ps["size"]) if ps.get("size") else None
            row["context"] = ps.get("context_length")
            row["prompt_tokens"] = r.get("prompt_eval_count")
            row["tokens_per_s"] = round(r["eval_count"] / (r["eval_duration"] / 1e9), 1) if r.get("eval_duration") else None
            try:
                recs = json.loads(r["message"]["content"])["records"]
                row["format_ok"] = [x["unit_id"] for x in recs] == [t["id"] for t in window["targets"]]
            except (ValueError, KeyError, TypeError):
                row["format_ok"] = False
            # Ask for something from the start of a long prompt; a cut prompt cannot answer.
            probe = client.chat(m, "The password is KINGFISHER.\n\n" + agent.system, "Reply with the password only.",
                                None, specs[m], num_predict=2000)
            row["full_prompt_read"] = bool(re.search("kingfisher", probe["message"]["content"], re.I))
        except OllamaError as e:
            row["error"] = str(e)
        out.append(row)
    return out
