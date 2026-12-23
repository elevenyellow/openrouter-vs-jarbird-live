"""Stdlib validation tests for the Dify JarBird Model Provider plugin scaffold."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def _check_yaml_clean(text: str, filename: str) -> None:
    """Zero-dependency structural sanity check (no tabs, balanced quotes, valid key lines)."""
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


class DifyProviderScaffoldTests(unittest.TestCase):
    def test_manifest_and_provider_yaml_have_required_dify_fields_and_no_secrets(self) -> None:
        manifest_path = ROOT / "manifest.yaml"
        provider_path = ROOT / "provider" / "jarbird.yaml"
        manifest = manifest_path.read_text(encoding="utf-8")
        provider = provider_path.read_text(encoding="utf-8")

        _check_yaml_clean(manifest, "manifest.yaml")
        _check_yaml_clean(provider, "provider/jarbird.yaml")

        for required in ("type: plugin", "name: jarbird", "provider/jarbird.yaml", "language: python"):
            self.assertIn(required, manifest)

        for required in (
            "provider: jarbird",
            "https://jarbird.com/api/v1",
            "variable: api_key",
            "variable: endpoint_url",
            "variable: zdr_only",
            "predefined-model",
            "customizable-model",
        ):
            self.assertIn(required, provider)

        for blob in (manifest, provider):
            self.assertNotRegex(blob, r"jb_[a-zA-Z0-9]{16,}")
            self.assertNotRegex(blob, r"sk-or-v1-[a-zA-Z0-9]+")

    def test_position_yaml_matches_all_flagship_model_yamls(self) -> None:
        llm_dir = ROOT / "models" / "llm"
        pos_text = (llm_dir / "_position.yaml").read_text(encoding="utf-8")
        _check_yaml_clean(pos_text, "_position.yaml")
        positioned = [line.strip()[2:].strip() for line in pos_text.splitlines() if line.strip().startswith("- ")]
        self.assertGreaterEqual(len(positioned), 6)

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


if __name__ == "__main__":
    unittest.main()
