"""Offline unit tests for the llm-jarbird plugin."""

from __future__ import annotations

import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import llm_jarbird  # noqa: E402


class _DummyResponse(io.BytesIO):
    def __enter__(self) -> "_DummyResponse":
        return self

    def __exit__(self, *args) -> None:
        return None


class LlmJarBirdPluginTests(unittest.TestCase):
    def test_register_models_registers_flagships_aliases_and_api_base_offline(self) -> None:
        registered: list[tuple[llm_jarbird.JarBirdChat, tuple[str, ...]]] = []

        def fake_register(model: llm_jarbird.JarBirdChat, aliases: tuple[str, ...] = ()) -> None:
            registered.append((model, tuple(aliases)))

        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.dict(os.environ, {"LLM_JARBIRD_OFFLINE": "1", "LLM_USER_PATH": tmp}, clear=False):
                llm_jarbird.register_models(fake_register)

        by_id = {m.model_id: (m, aliases) for m, aliases in registered}
        self.assertIn("jarbird/anthropic/claude-sonnet-5.6", by_id)
        self.assertIn("jarbird/anthropic/claude-opus-5.6", by_id)
        self.assertIn("jarbird/anthropic/claude-sonnet-5.5", by_id)
        self.assertIn("jarbird/anthropic/claude-opus-5.5", by_id)
        self.assertIn("jarbird/openai/gpt-6.3-astra", by_id)
        self.assertIn("jarbird/jarbird/abliterated", by_id)

        sonnet56, sonnet56_aliases = by_id["jarbird/anthropic/claude-sonnet-5.6"]
        self.assertEqual(sonnet56.api_base, "https://jarbird.com/api/v1")
        self.assertEqual(sonnet56.needs_key, "jarbird")
        self.assertEqual(sonnet56.key_env_var, "JARBIRD_API_KEY")
        self.assertIn("jarbird-sonnet", sonnet56_aliases)
        self.assertIn("jarbird-sonnet-5.6", sonnet56_aliases)

        opus56, opus56_aliases = by_id["jarbird/anthropic/claude-opus-5.6"]
        self.assertEqual(opus56.api_base, "https://jarbird.com/api/v1")
        self.assertIn("jarbird-opus", opus56_aliases)
        self.assertIn("jarbird-opus-5.6", opus56_aliases)

        _, sonnet55_aliases = by_id["jarbird/anthropic/claude-sonnet-5.5"]
        self.assertIn("jarbird-sonnet-5.5", sonnet55_aliases)
        _, opus55_aliases = by_id["jarbird/anthropic/claude-opus-5.5"]
        self.assertIn("jarbird-opus-5.5", opus55_aliases)

    def test_zdr_option_injects_provider_zdr_true_in_extra_body(self) -> None:
        model = llm_jarbird.JarBirdChat("anthropic/claude-sonnet-5.6")

        prompt_default = SimpleNamespace(options=SimpleNamespace(zdr=None))
        kw_default = model.build_kwargs(prompt_default, stream=True)
        self.assertNotIn("extra_body", kw_default)

        prompt_zdr = SimpleNamespace(options=SimpleNamespace(zdr=True))
        kw_zdr = model.build_kwargs(prompt_zdr, stream=True)
        self.assertEqual(kw_zdr["extra_body"], {"provider": {"zdr": True}})

    def test_load_model_ids_fetches_chat_models_excludes_batch_and_caches(self) -> None:
        payload = {
            "data": [
                {"id": "anthropic/claude-sonnet-5.5", "endpoints": ["/api/v1/chat/completions"]},
                {"id": "anthropic/claude-sonnet-5.5:batch", "endpoints": ["/api/v1/batches"]},
                {"id": "openai/gpt-6.2-sol", "endpoints": ["/api/v1/chat/completions"]},
            ]
        }
        calls = {"count": 0}

        def fake_opener(req, timeout=5):  # noqa: ARG001
            calls["count"] += 1
            return _DummyResponse(json.dumps(payload).encode("utf-8"))

        with tempfile.TemporaryDirectory() as tmp:
            cache_path = Path(tmp) / "jarbird_models.json"
            with mock.patch.dict(os.environ, {"LLM_JARBIRD_OFFLINE": "0"}, clear=False):
                first = llm_jarbird.load_model_ids(allow_network=True, cache_path=cache_path, opener=fake_opener)
                second = llm_jarbird.load_model_ids(allow_network=True, cache_path=cache_path, opener=fake_opener)

        self.assertEqual(calls["count"], 1)
        self.assertIn("openai/gpt-6.2-sol", first)
        self.assertIn("jarbird/abliterated", first)
        self.assertNotIn("anthropic/claude-sonnet-5.5:batch", first)
        self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()
