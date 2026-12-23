"""Dify ModelProvider implementation for JarBird (https://jarbird.com/api/v1)."""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

try:
    import requests
except ImportError:  # pragma: no cover - stdlib fallback for offline tests
    requests = None  # type: ignore[assignment]

try:
    from dify_plugin import ModelProvider
    from dify_plugin.errors.model import CredentialsValidateFailedError
except ImportError:  # pragma: no cover - stdlib fallback for zero-dep unit tests
    class CredentialsValidateFailedError(ValueError):
        """Raised when provider credentials fail validation."""

    class ModelProvider:  # type: ignore[no-redef]
        """Minimal base stub used only when dify_plugin is not installed."""


logger = logging.getLogger(__name__)

DEFAULT_ENDPOINT_URL = "https://jarbird.com/api/v1"
REQUEST_TIMEOUT_SECONDS = 10
USER_AGENT = "dify-plugin-jarbird/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)"
_LOCAL_HTTP_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def is_truthy(value: Any) -> bool:
    """Interpret Dify form values ('true', True, '1') consistently."""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def normalize_endpoint_url(raw_url: Any) -> str:
    """Validate and normalize the JarBird OpenAI-compatible base URL."""
    url = str(raw_url or "").strip() or DEFAULT_ENDPOINT_URL
    parsed = urllib.parse.urlparse(url)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()

    if not host:
        raise CredentialsValidateFailedError("API Base URL must include a valid host.")
    if parsed.username or parsed.password:
        raise CredentialsValidateFailedError("API Base URL must not embed credentials.")
    if scheme != "https" and not (scheme == "http" and host in _LOCAL_HTTP_HOSTS):
        raise CredentialsValidateFailedError(
            "API Base URL must use https:// (plain http:// is allowed only for localhost)."
        )

    cleaned = url.rstrip("/")
    for suffix in ("/chat/completions", "/completions", "/models"):
        if cleaned.endswith(suffix):
            cleaned = cleaned[: -len(suffix)]
            break
    return cleaned


def _default_http_get(url: str, headers: dict[str, str], timeout: int) -> tuple[int, str]:
    if requests is not None:
        resp = requests.get(url, headers=headers, timeout=timeout, allow_redirects=False)
        return resp.status_code, resp.text

    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status), resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace") if err.fp else ""
        return int(err.code), body


def validate_jarbird_credentials(
    credentials: dict[str, Any],
    *,
    http_get: Callable[[str, dict[str, str], int], tuple[int, str]] | None = None,
) -> None:
    """Validate a JarBird API key against GET <endpoint_url>/models?limit=1."""
    api_key = str((credentials or {}).get("api_key") or "").strip()
    if not api_key:
        raise CredentialsValidateFailedError("JarBird API key is required.")

    base_url = normalize_endpoint_url((credentials or {}).get("endpoint_url"))
    models_url = f"{base_url}/models?limit=1"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    }
    getter = http_get or _default_http_get

    try:
        status_code, body = getter(models_url, headers, REQUEST_TIMEOUT_SECONDS)
    except CredentialsValidateFailedError:
        raise
    except Exception as exc:
        logger.warning("JarBird credential validation request failed: %s", type(exc).__name__)
        raise CredentialsValidateFailedError(
            f"Could not reach JarBird models endpoint ({type(exc).__name__})."
        ) from exc

    if status_code in (401, 403):
        raise CredentialsValidateFailedError("Invalid JarBird API key (HTTP 401/403).")
    if status_code != 200:
        raise CredentialsValidateFailedError(
            f"JarBird models endpoint returned unexpected HTTP {status_code}."
        )

    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise CredentialsValidateFailedError("JarBird models endpoint returned invalid JSON.") from exc

    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        raise CredentialsValidateFailedError(
            "JarBird models endpoint response is missing expected 'data' catalog list."
        )


class JarBirdProvider(ModelProvider):
    """Dify ModelProvider for JarBird."""

    def validate_provider_credentials(self, credentials: dict[str, Any]) -> None:
        validate_jarbird_credentials(credentials)
