"""Offline behavioral and Dify Marketplace compliance tests for JarBird Dify plugin."""

from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from models.llm.llm import JarBirdLargeLanguageModel  # noqa: E402
from provider.jarbird import (  # noqa: E402
    CredentialsValidateFailedError,
    DEFAULT_ENDPOINT_URL,
    JarBirdProvider,
    normalize_endpoint_url,
    validate_jarbird_credentials,
)


def _check_yaml_clean(text: str, filename: str) -> None:
    """Zero-dependency structural sanity check (no tabs, valid key lines)."""
    if "\t" in text:
        raise AssertionError(f"Tab character found in {filename}")
    for lineno, line in enumerate(text.splitlines(), 1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("- "):
            continue
        if ":" not in stripped:
            raise AssertionError(f"Malformed YAML line {lineno} in {filename}: {line!r}")


class DifyMarketplaceComplianceTests(unittest.TestCase):
    def test_manifest_provider_privacy_icon_requirements_and_readme_meet_dify_marketplace_rules(self) -> None:
        manifest = (ROOT / "manifest.yaml").read_text(encoding="utf-8")
        provider = (ROOT / "provider" / "jarbird.yaml").read_text(encoding="utf-8")
        privacy = (ROOT / "PRIVACY.md").read_text(encoding="utf-8")
        reqs = (ROOT / "requirements.txt").read_text(encoding="utf-8")
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        icon = (ROOT / "_assets" / "icon.svg").read_text(encoding="utf-8")
        difyignore = (ROOT / ".difyignore").read_text(encoding="utf-8")
        main_py = (ROOT / "main.py").read_text(encoding="utf-8")

        _check_yaml_clean(manifest, "manifest.yaml")
        _check_yaml_clean(provider, "provider/jarbird.yaml")

        # Required manifest fields checked by langgenius/dify-marketplace-toolkit
        for required in (
            "author: elevenyellow",
            "name: jarbird",
            "version: 0.1.0",
            "type: plugin",
            "icon: icon.svg",
            "privacy: PRIVACY.md",
            "repo: https://github.com/elevenyellow/openrouter-vs-jarbird-live",
            "contact: support@jarbird.com",
            "tags:\n  - agent\n  - other",
            "provider/jarbird.yaml",
            "language: python",
            'version: "3.12"',
            "entrypoint: main",
            'minimum_dify_version: "1.0.0"',
        ):
            self.assertIn(required, manifest)

        for required in (
            "provider: jarbird",
            "https://jarbird.com/api/v1",
            "variable: api_key",
            "variable: endpoint_url",
            "variable: zdr_only",
            "predefined-model",
            "customizable-model",
            "provider_source: provider/jarbird.py",
            "- models/llm/llm.py",
        ):
            self.assertIn(required, provider)

        # Privacy policy disclosure checks
        self.assertNotIn("please fill in the privacy policy", privacy.lower())
        self.assertIn("does not collect, store, persist, or log", privacy.lower())
        self.assertIn("provider", privacy.lower())
        self.assertIn("https://jarbird.com/safety/", privacy)

        # Bounded dependencies check (dify_plugin >= 0.9.0 and upper bound, no git+/URL)
        req_lines = [line.strip() for line in reqs.splitlines() if line.strip() and not line.startswith("#")]
        self.assertTrue(any(line.startswith("dify_plugin>=") and "<" in line for line in req_lines))
        for line in req_lines:
            self.assertNotIn("git+", line.lower())
            self.assertNotIn("http://", line.lower())
            self.assertNotIn("https://", line.lower())

        # Valid static SVG icon with no scripts
        self.assertIn("<svg", icon)
        self.assertNotIn("<script", icon.lower())

        # Entrypoint & .difyignore checks
        self.assertIn("Plugin(", main_py)
        self.assertIn("plugin.run()", main_py)
        for ignored in ("__pycache__/", ".env", "*.difypkg", "test_dify_provider.py"):
            self.assertIn(ignored, difyignore)

        # Required README sections & source link
        self.assertIn("https://github.com/elevenyellow/openrouter-vs-jarbird-live", readme)
        for keyword in ("setup", "usage", "api key", "connection"):
            self.assertIn(keyword, readme.lower())

        # Zero committed secrets
        for blob in (manifest, provider, privacy, reqs, readme, main_py):
            self.assertNotRegex(blob, r"jb_[a-zA-Z0-9]{16,}")
            self.assertNotRegex(blob, r"sk-or-v1-[a-zA-Z0-9]+")

    def test_position_yaml_matches_all_flagship_model_yamls_with_claude_56_first(self) -> None:
        llm_dir = ROOT / "models" / "llm"
        pos_text = (llm_dir / "_position.yaml").read_text(encoding="utf-8")
        _check_yaml_clean(pos_text, "_position.yaml")
        positioned = [line.strip()[2:].strip() for line in pos_text.splitlines() if line.strip().startswith("- ")]
        self.assertGreaterEqual(len(positioned), 6)
        self.assertEqual(positioned[0], "anthropic/claude-sonnet-5.6")
        self.assertEqual(positioned[1], "anthropic/claude-opus-5.6")

        model_files = sorted(p for p in llm_dir.glob("*.yaml") if p.name != "_position.yaml")
        found_ids: list[str] = []
        for path in model_files:
            content = path.read_text(encoding="utf-8")
            _check_yaml_clean(content, path.name)
            match = re.search(r"^model:\s*(\S+)$", content, re.MULTILINE)
            self.assertIsNotNone(match, f"Missing model: key in {path.name}")
            model_id = match.group(1)
            self.assertNotIn(":batch", model_id)
            self.assertIn("model_type: llm", content)
            self.assertIn("mode: chat", content)
            self.assertIn("context_size:", content)
            found_ids.append(model_id)

        self.assertEqual(set(positioned), set(found_ids))


class DifyRuntimeBehaviorTests(unittest.TestCase):
    def test_normalize_endpoint_url_enforces_https_and_strips_suffixes(self) -> None:
        self.assertEqual(normalize_endpoint_url(None), DEFAULT_ENDPOINT_URL)
        self.assertEqual(normalize_endpoint_url("https://jarbird.com/api/v1/"), DEFAULT_ENDPOINT_URL)
        self.assertEqual(
            normalize_endpoint_url("https://jarbird.com/api/v1/chat/completions"),
            DEFAULT_ENDPOINT_URL,
        )
        self.assertEqual(normalize_endpoint_url("http://127.0.0.1:8080/v1/"), "http://127.0.0.1:8080/v1")

        with self.assertRaises(CredentialsValidateFailedError):
            normalize_endpoint_url("http://example.com/api/v1")
        with self.assertRaises(CredentialsValidateFailedError):
            normalize_endpoint_url("https://user:pass@jarbird.com/api/v1")

    def test_validate_credentials_checks_models_endpoint_and_never_leaks_api_key(self) -> None:
        captured: dict[str, object] = {}

        def fake_get_ok(url: str, headers: dict[str, str], timeout: int) -> tuple[int, str]:
            captured["url"] = url
            captured["headers"] = headers
            captured["timeout"] = timeout
            return 200, json.dumps({"data": [{"id": "anthropic/claude-sonnet-5.6"}]})

        validate_jarbird_credentials({"api_key": "jb_test_placeholder_0000"}, http_get=fake_get_ok)
        self.assertEqual(captured["url"], "https://jarbird.com/api/v1/models?limit=1")
        self.assertEqual(captured["headers"]["Authorization"], "Bearer jb_test_placeholder_0000")
        self.assertEqual(captured["timeout"], 10)

        with self.assertRaises(CredentialsValidateFailedError):
            validate_jarbird_credentials({"api_key": "   "}, http_get=fake_get_ok)

        secret = "jb_never_leak_this_secret_value"
        with self.assertRaises(CredentialsValidateFailedError) as ctx:
            validate_jarbird_credentials(
                {"api_key": secret},
                http_get=lambda _u, _h, _t: (401, '{"error":"unauthorized"}'),
            )
        self.assertNotIn(secret, str(ctx.exception))

        with self.assertRaises(CredentialsValidateFailedError):
            validate_jarbird_credentials(
                {"api_key": "jb_test"},
                http_get=lambda _u, _h, _t: (200, '{"unexpected": true}'),
            )

    def test_provider_and_llm_delegate_credential_validation(self) -> None:
        with mock.patch("provider.jarbird.validate_jarbird_credentials") as mock_provider_val:
            JarBirdProvider().validate_provider_credentials({"api_key": "jb_test"})
            mock_provider_val.assert_called_once_with({"api_key": "jb_test"})

        with mock.patch("models.llm.llm.validate_jarbird_credentials") as mock_llm_val:
            JarBirdLargeLanguageModel().validate_credentials(
                "anthropic/claude-opus-5.6", {"api_key": "jb_test"}
            )
            mock_llm_val.assert_called_once_with({"api_key": "jb_test"})

    def test_llm_invoke_routes_claude_56_and_handles_zdr_option_cleanly(self) -> None:
        llm = JarBirdLargeLanguageModel()

        standard = llm._invoke(
            model="anthropic/claude-opus-5.6",
            credentials={"api_key": "jb_test", "zdr_only": "false"},
            prompt_messages=[{"role": "user", "content": "hi"}],
            model_parameters={"temperature": 0.2},
            stream=True,
        )
        self.assertEqual(standard["model"], "anthropic/claude-opus-5.6")
        self.assertEqual(standard["credentials"]["endpoint_url"], DEFAULT_ENDPOINT_URL)
        self.assertEqual(standard["credentials"]["mode"], "chat")
        self.assertEqual(standard["credentials"]["function_calling_type"], "tool_call")
        self.assertNotIn("provider", standard["model_parameters"])

        zdr_cred = llm._invoke(
            model="anthropic/claude-sonnet-5.6",
            credentials={"api_key": "jb_test", "zdr_only": "true"},
            prompt_messages=[{"role": "user", "content": "private"}],
            model_parameters={"max_tokens": 512},
            stream=False,
        )
        self.assertEqual(zdr_cred["model_parameters"]["provider"], {"zdr": True})
        self.assertEqual(zdr_cred["model_parameters"]["max_tokens"], 512)

        zdr_param = llm._invoke(
            model="anthropic/claude-sonnet-5.6",
            credentials={"api_key": "jb_test"},
            prompt_messages=[{"role": "user", "content": "private"}],
            model_parameters={"zdr": True, "provider": {"allow_fallbacks": False}},
            stream=True,
        )
        self.assertNotIn("zdr", zdr_param["model_parameters"])
        self.assertEqual(
            zdr_param["model_parameters"]["provider"],
            {"allow_fallbacks": False, "zdr": True},
        )


if __name__ == "__main__":
    unittest.main()
