"""Open models rented through OpenRouter, to test one before buying the hardware to run it. Standard library only.

The key comes from the environment variable OPENROUTER_API_KEY. The price of each call is the one OpenRouter reports.
"""
from __future__ import annotations

import json
import os
import types
import urllib.error
import urllib.request

from .ollama import window_schema

URL = "https://openrouter.ai/api/v1/chat/completions"


class OpenRouterClient:
    def __init__(self, url: str = URL, key: str | None = None, timeout: int = 600):
        self.url, self.timeout = url, timeout
        self.key = key or os.environ.get("OPENROUTER_API_KEY", "")
        if not self.key:
            raise SystemExit("OPENROUTER_API_KEY is not set on this PC.")

    def label(self, agent, window: dict, spec: dict, attempt: int = 0):
        """One window -> an object shaped like a Claude message, so the runner treats all providers the same."""
        body = {
            "model": spec["model"],
            "messages": [{"role": "system", "content": agent.system},
                         {"role": "user", "content": agent.user_message(window)}],
            "temperature": 0 if attempt == 0 else 0.4,
            "max_tokens": spec.get("num_predict", 8192),
            "reasoning": {"enabled": bool(spec.get("think"))},
            "response_format": {"type": "json_schema", "json_schema": {
                "name": "labels", "strict": True, "schema": window_schema(agent.schema, window)}},
            # Only hosts that honour the output format and do not keep the prompts.
            "provider": {"require_parameters": True, "data_collection": "deny"},
        }
        req = urllib.request.Request(self.url, method="POST", data=json.dumps(body).encode("utf-8"), headers={
            "Content-Type": "application/json", "Authorization": f"Bearer {self.key}"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                data = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"OpenRouter {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from e
        if not data.get("choices"):
            raise RuntimeError(f"OpenRouter gave no answer: {json.dumps(data.get('error', data))[:300]}")
        choice, u = data["choices"][0], data.get("usage") or {}
        return types.SimpleNamespace(
            id=data.get("id"), model=agent.model, digest=f"{data.get('model', '')} via {data.get('provider', '?')}",
            cost=u.get("cost"),
            usage=types.SimpleNamespace(input_tokens=u.get("prompt_tokens", 0), output_tokens=u.get("completion_tokens", 0),
                                        cache_read_input_tokens=0, cache_creation_input_tokens=0),
            stop_reason="max_tokens" if choice.get("finish_reason") == "length" else "end_turn",
            content=[types.SimpleNamespace(type="text", text=choice["message"].get("content") or "")])
