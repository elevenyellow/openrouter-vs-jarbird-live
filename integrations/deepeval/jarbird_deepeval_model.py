"""DeepEvalBaseLLM-compatible wrapper for JarBird (https://jarbird.com/api/v1)."""

from __future__ import annotations

import asyncio
import json
import os
import urllib.request
from dataclasses import dataclass, field
from typing import Any

try:
    from deepeval.models.base_model import DeepEvalBaseLLM
except ImportError:  # pragma: no cover - lightweight base when deepeval is not installed
    class DeepEvalBaseLLM:  # type: ignore[no-redef]
        def __init__(self, model: str) -> None:
            self.model_name = model

        def get_model_name(self) -> str:
            return self.model_name


DEFAULT_BASE_URL = "https://jarbird.com/api/v1"
USER_AGENT = "jarbird-deepeval-cookbook/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)"


@dataclass
class RunReceipt:
    calls: int = 0
    reported_cost_calls: int = 0
    billed_usd: float = 0.0
    baseline_usd: float = 0.0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    zdr_enabled: bool = False
    per_call: list[dict[str, Any]] = field(default_factory=list)

    def record(self, usage: dict[str, Any] | None) -> None:
        self.calls += 1
        if not isinstance(usage, dict):
            self.per_call.append({"cost": None, "baseline_cost": None})
            return
        cost = usage.get("cost")
        details = usage.get("cost_details") if isinstance(usage.get("cost_details"), dict) else {}
        baseline = details.get("baseline_cost")
        if isinstance(usage.get("prompt_tokens"), int):
            self.prompt_tokens += usage["prompt_tokens"]
        if isinstance(usage.get("completion_tokens"), int):
            self.completion_tokens += usage["completion_tokens"]
        if isinstance(cost, (int, float)):
            self.reported_cost_calls += 1
            self.billed_usd += float(cost)
        if isinstance(baseline, (int, float)):
            self.baseline_usd += float(baseline)
        self.per_call.append({"cost": cost, "baseline_cost": baseline})


class JarBirdDeepEvalModel(DeepEvalBaseLLM):
    """Custom DeepEval judge model routing through JarBird's OpenRouter-compatible API."""

    def __init__(
        self,
        model: str = "anthropic/claude-sonnet-5.5",
        *,
        base_url: str | None = None,
        api_key: str | None = None,
        zdr: bool | None = None,
        timeout: int = 60,
    ) -> None:
        self.model = model
        self.base_url = (
            base_url
            or os.environ.get("OPENROUTER_BASE_URL")
            or os.environ.get("OPENAI_BASE_URL")
            or DEFAULT_BASE_URL
        ).rstrip("/")
        self.api_key = (
            api_key
            or os.environ.get("JARBIRD_API_KEY")
            or os.environ.get("OPENROUTER_API_KEY")
            or ""
        ).strip()
        if zdr is None:
            zdr = os.environ.get("JARBIRD_ZDR", "").strip().lower() in {"1", "true", "yes"}
        self.zdr = bool(zdr)
        self.timeout = timeout
        self.receipt = RunReceipt(zdr_enabled=self.zdr)
        super().__init__(model)

    def load_model(self) -> "JarBirdDeepEvalModel":
        return self

    def get_model_name(self) -> str:
        return f"jarbird:{self.model}"

    def build_payload(self, prompt: str, *, max_tokens: int = 512) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self.model,
            "temperature": 0,
            "max_tokens": max_tokens,
            "messages": [{"role": "user", "content": prompt}],
        }
        if self.zdr:
            payload["provider"] = {"zdr": True}
        return payload

    def generate(self, prompt: str, schema: Any = None) -> Any:
        if not self.api_key:
            raise RuntimeError("Set JARBIRD_API_KEY (or pass api_key=...) before calling generate().")

        payload = self.build_payload(prompt)
        req = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "User-Agent": USER_AGENT,
                "X-Title": "DeepEval CI (JarBird)",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))

        self.receipt.record(body.get("usage"))
        choices = body.get("choices") or []
        content = ""
        if choices and isinstance(choices[0], dict):
            content = str((choices[0].get("message") or {}).get("content") or "")

        if schema is not None and hasattr(schema, "model_validate_json"):
            return schema.model_validate_json(content)
        return content

    async def a_generate(self, prompt: str, schema: Any = None) -> Any:
        return await asyncio.to_thread(self.generate, prompt, schema)
