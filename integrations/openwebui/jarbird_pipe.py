"""
title: JarBird Meta-Router Pipe
author: elevenyellow
author_url: https://github.com/elevenyellow/openrouter-vs-jarbird-live
funding_url: https://jarbird.com/app/referrals
version: 0.1.0
license: MIT
description: Route Open WebUI chats through JarBird (OpenRouter-compatible, cache-aware meta-router) with automatic model discovery, ZDR-only toggle (provider.zdr: true), streaming SSE, and optional per-message cost receipt footer.
requirements:
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Generator, Iterable

try:
    from pydantic import BaseModel, Field
except ImportError:  # pragma: no cover - stdlib fallback for local tests outside Open WebUI
    def Field(default: Any = None, description: str = "") -> Any:  # noqa: N802
        return default

    class BaseModel:  # type: ignore[no-redef]
        def __init__(self, **kwargs: Any) -> None:
            for attr, val in self.__class__.__dict__.items():
                if not attr.startswith("_") and not callable(val):
                    setattr(self, attr, kwargs.get(attr, val))


USER_AGENT = "jarbird-openwebui-pipe/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)"


def _format_cost_footer(usage: dict[str, Any] | None, zdr_only: bool) -> str:
    """Format an honest cost-receipt footer from API-reported usage fields only."""
    if not isinstance(usage, dict):
        return ""
    cost = usage.get("cost")
    if not isinstance(cost, (int, float)):
        return ""

    details = usage.get("cost_details") if isinstance(usage.get("cost_details"), dict) else {}
    baseline = details.get("baseline_cost")
    prompt_tokens = usage.get("prompt_tokens")
    completion_tokens = usage.get("completion_tokens")

    parts = [f"JarBird cost: `${cost:.6f}`"]
    if isinstance(baseline, (int, float)) and baseline > 0:
        delta = baseline - cost
        pct = (delta / baseline) * 100.0
        parts.append(f"list baseline: `${baseline:.6f}` ({pct:+.1f}%)")
    if isinstance(prompt_tokens, int) and isinstance(completion_tokens, int):
        parts.append(f"tokens: `{prompt_tokens:,} in / {completion_tokens:,} out`")
    parts.append("route: `ZDR (list)`" if zdr_only else "route: `auto (relay/list)`")
    return "\n\n---\n_" + " · ".join(parts) + "_"


class Pipe:
    """Open WebUI Pipe for JarBird (`https://jarbird.com/api/v1`)."""

    class Valves(BaseModel):
        JARBIRD_API_KEY: str = Field(
            default="",
            description="JarBird API key (falls back to JARBIRD_API_KEY env var). Create at https://jarbird.com/app/signup.",
        )
        JARBIRD_BASE_URL: str = Field(
            default="https://jarbird.com/api/v1",
            description="JarBird OpenRouter-compatible API base URL.",
        )
        ZDR_ONLY: bool = Field(
            default=False,
            description=(
                "When enabled, sends provider: {'zdr': true} on every request to request Zero Data Retention "
                "routes (priced at OpenRouter list, off ordinary discount relays). Enable for private/PII chats."
            ),
        )
        SHOW_COST_RECEIPT: bool = Field(
            default=True,
            description="Append a compact cost receipt footer when the API response reports usage.cost.",
        )
        MODEL_CACHE_TTL_SECONDS: int = Field(
            default=300,
            description="How long to cache the model list fetched from /api/v1/models (seconds).",
        )
        REQUEST_TIMEOUT_SECONDS: int = Field(
            default=120,
            description="HTTP timeout for chat completion requests (seconds).",
        )
        ALLOWED_MODELS: str = Field(
            default="",
            description="Optional comma-separated allowlist of model IDs (empty exposes all synchronous chat models).",
        )

    def __init__(self) -> None:
        self.type = "manifold"
        self.id = "jarbird"
        self.name = "JarBird: "
        self.valves = self.Valves()
        self._cached_models: list[dict[str, str]] = []
        self._models_fetched_at: float = 0.0

    def _api_key(self) -> str:
        return (self.valves.JARBIRD_API_KEY or os.environ.get("JARBIRD_API_KEY", "")).strip()

    def _base_url(self) -> str:
        return self.valves.JARBIRD_BASE_URL.rstrip("/")

    def pipes(self) -> list[dict[str, str]]:
        """Discover synchronous chat models from JarBird's public /api/v1/models endpoint."""
        now = time.monotonic()
        if self._cached_models and (now - self._models_fetched_at) < max(0, self.valves.MODEL_CACHE_TTL_SECONDS):
            return self._cached_models

        url = f"{self._base_url()}/models?limit=1000"
        req = urllib.request.Request(
            url,
            headers={"Accept": "application/json", "User-Agent": USER_AGENT},
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            if self._cached_models:
                return self._cached_models
            return [{"id": "error", "name": f"Unable to fetch JarBird models ({type(exc).__name__})"}]

        raw_models = payload.get("data", payload) if isinstance(payload, dict) else payload
        allowlist = {
            m.strip() for m in self.valves.ALLOWED_MODELS.split(",") if m.strip()
        }

        discovered: list[dict[str, str]] = []
        for item in raw_models if isinstance(raw_models, list) else []:
            model_id = str(item.get("id", "")).strip()
            if not model_id or model_id.endswith(":batch"):
                continue
            endpoints = item.get("endpoints")
            if isinstance(endpoints, list) and endpoints and "/api/v1/chat/completions" not in endpoints:
                continue
            if allowlist and model_id not in allowlist:
                continue
            name = str(item.get("name") or model_id)
            discovered.append({"id": model_id, "name": name})

        self._cached_models = discovered
        self._models_fetched_at = now
        return discovered

    @staticmethod
    def _strip_pipe_prefix(model_id: str) -> str:
        """Open WebUI prefixes manifold model IDs with '<pipe_id>.'."""
        if "." in model_id and "/" in model_id:
            prefix, rest = model_id.split(".", 1)
            if "/" not in prefix and "/" in rest:
                return rest
        return model_id

    def _build_payload(self, body: dict[str, Any]) -> dict[str, Any]:
        payload = dict(body)
        if "model" in payload and isinstance(payload["model"], str):
            payload["model"] = self._strip_pipe_prefix(payload["model"])

        if payload.get("stream"):
            stream_opts = dict(payload.get("stream_options") or {})
            stream_opts.setdefault("include_usage", True)
            payload["stream_options"] = stream_opts

        if self.valves.ZDR_ONLY:
            provider = dict(payload.get("provider") or {})
            provider["zdr"] = True
            payload["provider"] = provider

        return payload

    def _stream_response(
        self, req: urllib.request.Request, zdr_only: bool
    ) -> Generator[str, None, None]:
        usage: dict[str, Any] | None = None
        try:
            with urllib.request.urlopen(req, timeout=self.valves.REQUEST_TIMEOUT_SECONDS) as resp:
                for raw_line in resp:
                    line = raw_line.decode("utf-8", errors="replace").strip()
                    if not line or line.startswith(":"):
                        continue
                    if not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue
                    if isinstance(chunk.get("usage"), dict):
                        usage = chunk["usage"]
                    choices = chunk.get("choices") or []
                    if choices and isinstance(choices[0], dict):
                        delta = choices[0].get("delta") or {}
                        content = delta.get("content")
                        if content:
                            yield content
        except urllib.error.HTTPError as exc:
            yield f"\n\n[JarBird HTTP {exc.code}: {exc.reason}]"
            return
        except Exception as exc:
            yield f"\n\n[JarBird connection error: {type(exc).__name__}]"
            return

        if self.valves.SHOW_COST_RECEIPT:
            footer = _format_cost_footer(usage, zdr_only)
            if footer:
                yield footer

    def pipe(
        self, body: dict[str, Any], __user__: dict[str, Any] | None = None
    ) -> str | Iterable[str]:
        """Forward an Open WebUI chat request to JarBird /api/v1/chat/completions."""
        del __user__  # Never forward or log user metadata unnecessarily.
        api_key = self._api_key()
        if not api_key:
            return (
                "JarBird API key is not configured. Set JARBIRD_API_KEY in the Pipe Valves "
                "or environment (create a key at https://jarbird.com/app/signup)."
            )

        payload = self._build_payload(body)
        url = f"{self._base_url()}/chat/completions"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "text/event-stream" if payload.get("stream") else "application/json",
                "User-Agent": USER_AGENT,
                "HTTP-Referer": "https://openwebui.com/",
                "X-Title": "Open WebUI (JarBird Pipe)",
            },
            method="POST",
        )

        if payload.get("stream"):
            return self._stream_response(req, self.valves.ZDR_ONLY)

        try:
            with urllib.request.urlopen(req, timeout=self.valves.REQUEST_TIMEOUT_SECONDS) as resp:
                result = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            return f"JarBird HTTP {exc.code}: {exc.reason}"
        except Exception as exc:
            return f"JarBird connection error: {type(exc).__name__}"

        choices = result.get("choices") or []
        content = ""
        if choices and isinstance(choices[0], dict):
            message = choices[0].get("message") or {}
            content = str(message.get("content") or "")

        if self.valves.SHOW_COST_RECEIPT:
            footer = _format_cost_footer(result.get("usage"), self.valves.ZDR_ONLY)
            if footer:
                content += footer
        return content
