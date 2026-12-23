"""Unit tests for the Open WebUI JarBird Pipe using a local mock HTTP server."""

from __future__ import annotations

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from jarbird_pipe import Pipe


class _MockJarBirdHandler(BaseHTTPRequestHandler):
    recorded_requests: list[dict] = []
    model_hits: int = 0

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/api/v1/models"):
            self.__class__.model_hits += 1
            body = {
                "data": [
                    {
                        "id": "anthropic/claude-sonnet-5.5",
                        "name": "Anthropic: Claude Sonnet 5.5",
                        "endpoints": ["/api/v1/chat/completions"],
                    },
                    {
                        "id": "anthropic/claude-sonnet-5.5:batch",
                        "name": "Anthropic: Claude Sonnet 5.5 (batch)",
                        "endpoints": ["/api/v1/batches"],
                    },
                    {
                        "id": "openai/gpt-6.3-astra",
                        "name": "OpenAI: GPT-6.3 Astra",
                        "endpoints": ["/api/v1/chat/completions"],
                    },
                ]
            }
            encoded = json.dumps(body).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8")
        payload = json.loads(raw)
        self.__class__.recorded_requests.append(
            {"path": self.path, "auth": self.headers.get("Authorization"), "payload": payload}
        )

        if payload.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            chunks = [
                {"choices": [{"delta": {"content": "Hello "}}]},
                {"choices": [{"delta": {"content": "world"}}]},
                {
                    "choices": [{"delta": {}, "finish_reason": "stop"}],
                    "usage": {
                        "prompt_tokens": 1000,
                        "completion_tokens": 50,
                        "cost": 0.00125,
                        "cost_details": {"baseline_cost": 0.0025},
                    },
                },
            ]
            for chunk in chunks:
                self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode("utf-8"))
            self.wfile.write(b"data: [DONE]\n\n")
            return

        # Non-streaming response
        usage = None
        if payload.get("model") != "openai/gpt-6.3-astra":
            usage = {
                "prompt_tokens": 500,
                "completion_tokens": 20,
                "cost": 0.0004,
                "cost_details": {"baseline_cost": 0.0008},
            }
        resp = {
            "choices": [{"message": {"role": "assistant", "content": "OK"}}],
            **({"usage": usage} if usage else {}),
        }
        encoded = json.dumps(resp).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


class JarBirdPipeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = HTTPServer(("127.0.0.1", 0), _MockJarBirdHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self) -> None:
        _MockJarBirdHandler.recorded_requests.clear()
        _MockJarBirdHandler.model_hits = 0
        self.pipe = Pipe()
        self.pipe.valves.JARBIRD_BASE_URL = f"http://127.0.0.1:{self.port}/api/v1"
        self.pipe.valves.JARBIRD_API_KEY = "jb_test_dummy_key"

    def test_pipes_discovers_chat_models_excludes_batch_and_caches(self) -> None:
        models = self.pipe.pipes()
        ids = [m["id"] for m in models]
        self.assertEqual(ids, ["anthropic/claude-sonnet-5.5", "openai/gpt-6.3-astra"])
        self.assertEqual(_MockJarBirdHandler.model_hits, 1)

        # Second call hits TTL cache
        models2 = self.pipe.pipes()
        self.assertEqual(models2, models)
        self.assertEqual(_MockJarBirdHandler.model_hits, 1)

    def test_zdr_only_injects_provider_zdr_true_and_strips_prefix(self) -> None:
        self.pipe.valves.ZDR_ONLY = True
        out = self.pipe.pipe(
            {
                "model": "jarbird.anthropic/claude-sonnet-5.5",
                "messages": [{"role": "user", "content": "hi"}],
                "stream": False,
            }
        )
        self.assertIsInstance(out, str)
        self.assertIn("OK", out)
        self.assertIn("JarBird cost: `$0.000400`", out)
        self.assertIn("route: `ZDR (list)`", out)

        req = _MockJarBirdHandler.recorded_requests[-1]
        self.assertEqual(req["auth"], "Bearer jb_test_dummy_key")
        self.assertEqual(req["payload"]["model"], "anthropic/claude-sonnet-5.5")
        self.assertEqual(req["payload"]["provider"], {"zdr": True})

    def test_streaming_sse_yields_deltas_and_cost_receipt_footer(self) -> None:
        stream = self.pipe.pipe(
            {
                "model": "anthropic/claude-sonnet-5.5",
                "messages": [{"role": "user", "content": "stream"}],
                "stream": True,
            }
        )
        text = "".join(stream)
        self.assertTrue(text.startswith("Hello world"))
        self.assertIn("JarBird cost: `$0.001250`", text)
        self.assertIn("list baseline: `$0.002500` (+50.0%)", text)
        self.assertIn("route: `auto (relay/list)`", text)

        req = _MockJarBirdHandler.recorded_requests[-1]
        self.assertEqual(req["payload"]["stream_options"], {"include_usage": True})
        self.assertNotIn("provider", req["payload"])

    def test_missing_usage_cost_does_not_invent_footer(self) -> None:
        out = self.pipe.pipe(
            {
                "model": "openai/gpt-6.3-astra",
                "messages": [{"role": "user", "content": "hi"}],
                "stream": False,
            }
        )
        self.assertEqual(out, "OK")

    def test_missing_api_key_returns_helpful_error_without_network_call(self) -> None:
        self.pipe.valves.JARBIRD_API_KEY = ""
        out = self.pipe.pipe({"model": "anthropic/claude-sonnet-5.5", "messages": []})
        self.assertIn("JarBird API key is not configured", str(out))
        self.assertEqual(len(_MockJarBirdHandler.recorded_requests), 0)


if __name__ == "__main__":
    unittest.main()
