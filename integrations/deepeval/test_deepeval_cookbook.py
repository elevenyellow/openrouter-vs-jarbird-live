"""Unit tests for the DeepEval JarBird CI cookbook."""

from __future__ import annotations

import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

from jarbird_deepeval_model import JarBirdDeepEvalModel


class _MockEvalHandler(BaseHTTPRequestHandler):
    seen_payloads: list[dict] = []

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length).decode("utf-8"))
        self.__class__.seen_payloads.append(payload)
        resp = {
            "choices": [{"message": {"role": "assistant", "content": "PASS"}}],
            "usage": {
                "prompt_tokens": 120,
                "completion_tokens": 2,
                "cost": 0.00015,
                "cost_details": {"baseline_cost": 0.0003},
            },
        }
        encoded = json.dumps(resp).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


class DeepEvalCookbookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = HTTPServer(("127.0.0.1", 0), _MockEvalHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self) -> None:
        _MockEvalHandler.seen_payloads.clear()

    def test_openrouter_base_url_env_swap_and_receipt_aggregation(self) -> None:
        env = {
            "OPENROUTER_BASE_URL": f"http://127.0.0.1:{self.port}/api/v1",
            "JARBIRD_API_KEY": "jb_dummy_ci_key",
            "JARBIRD_ZDR": "0",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            model = JarBirdDeepEvalModel(model="anthropic/claude-sonnet-5.5")
            reply = model.generate("Check HTTP 404")

        self.assertEqual(reply, "PASS")
        self.assertEqual(model.receipt.calls, 1)
        self.assertAlmostEqual(model.receipt.billed_usd, 0.00015)
        self.assertAlmostEqual(model.receipt.baseline_usd, 0.0003)
        self.assertNotIn("provider", _MockEvalHandler.seen_payloads[-1])

    def test_zdr_env_toggle_sets_provider_zdr_true(self) -> None:
        env = {
            "OPENROUTER_BASE_URL": f"http://127.0.0.1:{self.port}/api/v1",
            "JARBIRD_API_KEY": "jb_dummy_ci_key",
            "JARBIRD_ZDR": "1",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            model = JarBirdDeepEvalModel(model="anthropic/claude-sonnet-5.5")
            model.generate("Sensitive fixture check")

        self.assertTrue(model.zdr)
        self.assertEqual(_MockEvalHandler.seen_payloads[-1]["provider"], {"zdr": True})


if __name__ == "__main__":
    unittest.main()
