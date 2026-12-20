"""Exercise the real LiteLLM adapter against a loopback-only synthetic server."""
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import StringIO
import json
import os
import sys
import threading
import unittest
from unittest.mock import patch

import run

blocked_connections = []


def response(text="51"):
    return {
        "id": "synthetic", "object": "chat.completion", "created": 1,
        "model": run.MODEL, "provider": "openrouter",
        "choices": [{"index": 0, "finish_reason": "stop",
                     "message": {"role": "assistant", "content": text}}],
        "usage": {"prompt_tokens": 17, "completion_tokens": 1, "total_tokens": 18,
                  "cost": 0.00031, "cost_details": {"baseline_cost": 0.00031}},
    }


class LocalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        authorized = self.headers.get("Authorization") == "Bearer local-fixture"
        self.server.calls.append((self.path, authorized, body))
        status = self.server.status
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if status == 307:
            self.send_header("Location", "/unexpected")
        self.end_headers()
        data = response() if status == 200 else {"error": {"message": "synthetic"}}
        self.wfile.write(json.dumps(data).encode())


class Check(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(("127.0.0.1", 0), LocalHandler)
        cls.server = server
        cls.base = f"http://127.0.0.1:{server.server_port}/api/v1"
        threading.Thread(target=server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.server.calls = []
        self.server.status = 200

    def tearDown(self):
        self.assertFalse(blocked_connections, "Unexpected external connection attempt")

    def test_exact_chat_request_and_equal_costs(self):
        report = run.ask(self.base, "local-fixture")
        self.assertEqual(self.server.calls, [("/api/v1/chat/completions", True, {
            "model": "anthropic/claude-sonnet-5.5", "max_tokens": 128, "reasoning_effort": "low",
            "messages": [{"role": "user", "content": run.QUESTION}],
        })])
        self.assertTrue(report["correct"])
        self.assertTrue(report["atListPrice"])
        self.assertEqual(report["provider"], "openrouter")
        self.assertEqual(report["billedUsd"], "0.00031")
        self.assertEqual(report["openRouterListUsd"], "0.00031")

    def test_no_retry_or_redirect(self):
        for status in (307, 429, 503):
            with self.subTest(status=status):
                self.server.status = status
                self.server.calls.clear()
                with self.assertRaises(Exception):
                    run.ask(self.base, "local-fixture")
                self.assertEqual(len(self.server.calls), 1)

    def test_explicit_opt_in_and_nonempty_jarbird_key(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "unused", "JARBIRD_API_KEY": "  "}), \
                patch.object(run, "ask") as ask, redirect_stderr(StringIO()), redirect_stdout(StringIO()):
            self.assertEqual(run.main([]), 0)
            self.assertEqual(run.main(["--billable"]), 2)
            os.environ["JARBIRD_API_KEY"] = "local-fixture"
            self.assertEqual(run.main(["--billable", "--unknown"]), 2)
            ask.assert_not_called()

    def test_ambient_sdk_headers_prevent_dispatch(self):
        for name in ("OPENAI_CUSTOM_HEADERS", "OPENAI_ORG_ID", "OPENAI_PROJECT_ID", "OPENAI_ADMIN_KEY"):
            sentinel = "X-Api-Key: synthetic-do-not-forward"
            with self.subTest(name=name), patch.dict(os.environ, {name: sentinel, "JARBIRD_API_KEY": "local-fixture"}):
                with self.assertRaises(run.ClientEnvironmentError):
                    run.ask(self.base, "local-fixture")
                errors = StringIO()
                with patch.object(run, "BASE", self.base), redirect_stderr(errors):
                    self.assertEqual(run.main(["--billable"]), 2)
                self.assertIn("No request sent", errors.getvalue())
                self.assertNotIn(sentinel, errors.getvalue())
                self.assertEqual(self.server.calls, [])

    def test_wrong_answer_and_exact_charge_are_independent(self):
        raw = json.dumps(response("52")).replace('"cost": 0.00031', '"cost": 0.0003099999')
        report = run.receipt(raw, "52")
        self.assertFalse(report["correct"])
        self.assertFalse(report["atListPrice"])
        self.assertEqual(report["billedUsd"], "0.0003099999")

    def test_missing_or_inconsistent_evidence(self):
        for patch_usage in ({"cost": True}, {"cost": -1}, {"cost": None}, {"cost": 1},
                            {"cost_details": {}}, {"cost": float("nan")}):
            data = response()
            data["usage"].update(patch_usage)
            with self.assertRaises((KeyError, ValueError)):
                run.receipt(json.dumps(data), "51")
        for text in ("", "   "):
            with self.assertRaises(ValueError):
                run.receipt(json.dumps(response(text)), text)
        data = response()
        data["choices"][0]["error"] = {"message": "synthetic"}
        with self.assertRaises(ValueError):
            run.receipt(json.dumps(data), "51")
        data = response()
        data["choices"][0]["finish_reason"] = "length"
        with self.assertRaises(ValueError):
            run.receipt(json.dumps(data), "51")


if __name__ == "__main__":
    def local_only(event, args):
        if event in ("socket.connect", "socket.getaddrinfo"):
            address = args[1] if event == "socket.connect" else args
            if address[0] != "127.0.0.1":
                blocked_connections.append(event)
                raise PermissionError("Only the loopback test server is allowed")

    sys.addaudithook(local_only)
    env = {name: os.environ[name] for name in ("HOME", "PATH", "TMPDIR", "SYSTEMROOT") if name in os.environ}
    with patch.dict(os.environ, env, clear=True):
        unittest.main(verbosity=2)
