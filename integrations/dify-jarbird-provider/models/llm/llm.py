"""Dify OpenAI-compatible LargeLanguageModel adapter for JarBird."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any, Optional, Union

try:
    from dify_plugin import OAICompatLargeLanguageModel
    from dify_plugin.entities.model.llm import LLMResult
    from dify_plugin.entities.model.message import PromptMessage, PromptMessageTool
except ImportError:  # pragma: no cover - stdlib fallback for zero-dep unit tests
    LLMResult = Any  # type: ignore[assignment,misc]
    PromptMessage = Any  # type: ignore[assignment,misc]
    PromptMessageTool = Any  # type: ignore[assignment,misc]

    class OAICompatLargeLanguageModel:  # type: ignore[no-redef]
        """Minimal base stub used only when dify_plugin is not installed."""

        def _invoke(
            self,
            model: str,
            credentials: dict[str, Any],
            prompt_messages: list[Any],
            model_parameters: dict[str, Any],
            tools: Optional[list[Any]] = None,
            stop: Optional[list[str]] = None,
            stream: bool = True,
            user: Optional[str] = None,
        ) -> dict[str, Any]:
            return {
                "model": model,
                "credentials": dict(credentials),
                "prompt_messages": prompt_messages,
                "model_parameters": dict(model_parameters),
                "tools": tools,
                "stop": stop,
                "stream": stream,
                "user": user,
            }

from provider.jarbird import (
    is_truthy,
    normalize_endpoint_url,
    validate_jarbird_credentials,
)

DEFAULT_EXTRA_HEADERS = {
    "X-Title": "Dify",
}


class JarBirdLargeLanguageModel(OAICompatLargeLanguageModel):
    """OpenAI-compatible Chat Completions adapter routed via JarBird."""

    @staticmethod
    def prepare_request(
        credentials: dict[str, Any],
        model_parameters: Optional[dict[str, Any]] = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        """Normalize JarBird credentials and inject provider.zdr when requested."""
        prepared_credentials = dict(credentials or {})
        prepared_credentials["endpoint_url"] = normalize_endpoint_url(
            prepared_credentials.get("endpoint_url")
        )
        prepared_credentials["mode"] = "chat"
        prepared_credentials["function_calling_type"] = "tool_call"

        existing_headers = dict(prepared_credentials.get("extra_headers") or {})
        for key, value in DEFAULT_EXTRA_HEADERS.items():
            existing_headers.setdefault(key, value)
        prepared_credentials["extra_headers"] = existing_headers

        prepared_params = dict(model_parameters or {})
        zdr_requested = is_truthy(prepared_credentials.get("zdr_only")) or is_truthy(
            prepared_params.pop("zdr", False)
        )
        if zdr_requested:
            provider_cfg = dict(prepared_params.get("provider") or {})
            provider_cfg["zdr"] = True
            prepared_params["provider"] = provider_cfg

        return prepared_credentials, prepared_params

    def _invoke(
        self,
        model: str,
        credentials: dict[str, Any],
        prompt_messages: list[PromptMessage],
        model_parameters: dict[str, Any],
        tools: Optional[list[PromptMessageTool]] = None,
        stop: Optional[list[str]] = None,
        stream: bool = True,
        user: Optional[str] = None,
    ) -> Union[LLMResult, Generator]:
        prepared_credentials, prepared_params = self.prepare_request(
            credentials, model_parameters
        )
        return super()._invoke(
            model=model,
            credentials=prepared_credentials,
            prompt_messages=prompt_messages,
            model_parameters=prepared_params,
            tools=tools,
            stop=stop,
            stream=stream,
            user=user,
        )

    def validate_credentials(self, model: str, credentials: dict[str, Any]) -> None:  # noqa: ARG002
        validate_jarbird_credentials(credentials)
