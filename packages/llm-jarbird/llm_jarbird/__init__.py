"""Simon Willison's `llm` CLI plugin for JarBird (https://jarbird.com/api/v1)."""

from __future__ import annotations

import json
import os
import time
import urllib.request
from pathlib import Path
from typing import Any, Callable, Iterable

try:
    import llm
    from llm.default_plugins.openai_models import Chat as _BaseOpenAIChat
    from pydantic import Field
except ImportError:  # pragma: no cover - stdlib fallback for zero-dep unit tests
    class _HookStub:
        @staticmethod
        def hookimpl(fn: Callable[..., Any]) -> Callable[..., Any]:
            return fn

    llm = _HookStub()  # type: ignore[assignment]

    def Field(default: Any = None, description: str = "") -> Any:  # noqa: N802
        return default

    class _BaseOpenAIChat:  # type: ignore[no-redef]
        needs_key: str | None = None
        key_env_var: str | None = None
        can_stream: bool = True

        class Options:
            def __init__(self, **kwargs: Any) -> None:
                for k, v in kwargs.items():
                    setattr(self, k, v)

        def __init__(
            self,
            model_id: str,
            model_name: str | None = None,
            api_base: str | None = None,
            can_stream: bool = True,
        ) -> None:
            self.model_id = model_id
            self.model_name = model_name or model_id
            self.api_base = api_base
            self.can_stream = can_stream

        def build_kwargs(self, prompt: Any, stream: bool) -> dict[str, Any]:
            return {"model": self.model_name, "stream": stream}


JARBIRD_API_BASE = "https://jarbird.com/api/v1"
JARBIRD_MODELS_URL = f"{JARBIRD_API_BASE}/models?limit=1000"
USER_AGENT = "llm-jarbird/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)"
CACHE_TTL_SECONDS = 3600

# Verified live JarBird chat model IDs + virtual routing slug used as offline fallback.
DEFAULT_MODELS: list[tuple[str, tuple[str, ...]]] = [
    ("anthropic/claude-sonnet-5.6", ("jarbird-sonnet", "jb-sonnet", "jarbird-sonnet-5.6")),
    ("anthropic/claude-opus-5.6", ("jarbird-opus", "jb-opus", "jarbird-opus-5.6")),
    ("anthropic/claude-sonnet-5.5", ("jarbird-sonnet-5.5",)),
    ("anthropic/claude-opus-5.5", ("jarbird-opus-5.5",)),
    ("openai/gpt-6.3-astra", ("jarbird-gpt-6.3", "jb-astra")),
    ("openai/gpt-6.1-sol", ("jarbird-gpt-6.1", "jb-sol")),
    ("jarbird/abliterated", ("jarbird-abliterated",)),
]

ALIASES_BY_MODEL: dict[str, tuple[str, ...]] = dict(DEFAULT_MODELS)


class JarBirdChat(_BaseOpenAIChat):
    """OpenAI-compatible Chat Completions model routed via JarBird."""

    needs_key = "jarbird"
    key_env_var = "JARBIRD_API_KEY"
    can_stream = True

    class Options(_BaseOpenAIChat.Options):
        zdr: bool | None = Field(
            default=None,
            description=(
                "When true, sends provider: {'zdr': true} to request Zero Data Retention routes "
                "(priced at OpenRouter list, off ordinary discount relays)."
            ),
        )

    def __init__(self, remote_model_id: str) -> None:
        super().__init__(
            model_id=f"jarbird/{remote_model_id}",
            model_name=remote_model_id,
            api_base=JARBIRD_API_BASE,
            can_stream=True,
        )

    def build_kwargs(self, prompt: Any, stream: bool) -> dict[str, Any]:
        kwargs = super().build_kwargs(prompt, stream)
        options = getattr(prompt, "options", None)
        zdr_flag = getattr(options, "zdr", None)
        if zdr_flag:
            extra_body = dict(kwargs.get("extra_body") or {})
            provider = dict(extra_body.get("provider") or {})
            provider["zdr"] = True
            extra_body["provider"] = provider
            kwargs["extra_body"] = extra_body
        return kwargs

    def __str__(self) -> str:
        return f"JarBird: {self.model_id}"


def _cache_file() -> Path:
    base = Path(os.environ.get("LLM_USER_PATH") or (Path.home() / ".cache" / "llm-jarbird"))
    return base / "jarbird_models.json"


def parse_chat_model_ids(payload: Any) -> list[str]:
    """Extract synchronous chat model IDs from a /api/v1/models JSON payload."""
    raw = payload.get("data", payload) if isinstance(payload, dict) else payload
    if not isinstance(raw, list):
        return []
    ids: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        mid = str(item.get("id") or "").strip()
        if not mid or mid.endswith(":batch") or mid in seen:
            continue
        endpoints = item.get("endpoints")
        if isinstance(endpoints, list) and endpoints and "/api/v1/chat/completions" not in endpoints:
            continue
        seen.add(mid)
        ids.append(mid)
    return ids


def load_model_ids(
    *,
    allow_network: bool = True,
    models_url: str = JARBIRD_MODELS_URL,
    cache_path: Path | None = None,
    opener: Callable[..., Any] = urllib.request.urlopen,
) -> list[str]:
    """Load cached/live JarBird chat models with guaranteed offline fallback."""
    fallback = [m for m, _ in DEFAULT_MODELS]
    cpath = cache_path or _cache_file()

    if cpath.is_file():
        try:
            age = time.time() - cpath.stat().st_mtime
            if age < CACHE_TTL_SECONDS:
                cached = parse_chat_model_ids(json.loads(cpath.read_text(encoding="utf-8")))
                if cached:
                    return _merge_with_defaults(cached, fallback)
        except Exception:
            pass

    if not allow_network or os.environ.get("LLM_JARBIRD_OFFLINE") == "1":
        return fallback

    try:
        req = urllib.request.Request(
            models_url,
            headers={"Accept": "application/json", "User-Agent": USER_AGENT},
            method="GET",
        )
        with opener(req, timeout=5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        live = parse_chat_model_ids(payload)
        if live:
            try:
                cpath.parent.mkdir(parents=True, exist_ok=True)
                cpath.write_text(json.dumps({"data": [{"id": m} for m in live]}), encoding="utf-8")
            except OSError:
                pass
            return _merge_with_defaults(live, fallback)
    except Exception:
        pass

    return fallback


def _merge_with_defaults(live: Iterable[str], fallback: Iterable[str]) -> list[str]:
    merged: list[str] = []
    seen: set[str] = set()
    for mid in (*live, *fallback):
        if mid not in seen:
            seen.add(mid)
            merged.append(mid)
    return merged


@llm.hookimpl
def register_models(register: Callable[..., Any]) -> None:
    """Register JarBird models and convenient aliases with Simon Willison's `llm` CLI."""
    for remote_id in load_model_ids():
        aliases = ALIASES_BY_MODEL.get(remote_id, ())
        register(JarBirdChat(remote_id), aliases=aliases)
