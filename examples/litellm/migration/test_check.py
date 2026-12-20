"""Use real adapter serialization and no model or external HTTP calls."""
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
from io import BytesIO, StringIO, TextIOWrapper
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import check

HERE = Path(__file__).parent
SENTINEL = "private-do-not-print"
SONNET = json.loads((HERE / "sonnet.json").read_text())
GPT = json.loads((HERE / "gpt.json").read_text())


def run(raw):
    if not isinstance(raw, bytes):
        raw = json.dumps(raw).encode()
    stdout, stderr = StringIO(), StringIO()
    with patch.object(sys, "argv", ["check.py"]), patch.object(sys, "stdin", TextIOWrapper(BytesIO(raw))), \
            redirect_stdout(stdout), redirect_stderr(stderr):
        status = check.main()
    return status, stdout.getvalue(), stderr.getvalue()


class Check(unittest.TestCase):
    def tearDown(self):
        self.assertEqual(check.NETWORK_ATTEMPTS, [])

    def result(self, obj):
        status, out, err = run(obj)
        self.assertEqual((status, err), (0, ""))
        self.assertNotIn(SENTINEL, out)
        return json.loads(out)

    def test_sonnet_keeps_reasoning_and_privacy_and_ignores_ambient_keys(self):
        with patch.dict(os.environ, dict.fromkeys(
                ["OPENAI_API_KEY", "OPENROUTER_API_KEY", "JARBIRD_API_KEY",
                 "OPENAI_CUSTOM_HEADERS", "OPENAI_BASE_URL", "HTTPS_PROXY"], SENTINEL)):
            result = self.result(SONNET)
        self.assertEqual(result["jarbirdArguments"], {
            **SONNET, "model": "openai/anthropic/claude-sonnet-5.5", "api_base": "https://jarbird.com/api/v1",
            "num_retries": 0, "max_retries": 0,
        })
        self.assertEqual(result["wireSettings"], {
            "openrouter": {"capField": "max_tokens", "usageInclude": True},
            "openai": {"capField": "max_tokens", "usageInclude": False},
        })

    def test_openai_namespace_and_cap_translation(self):
        result = self.result(GPT)
        self.assertEqual(result["wireModel"], "openai/gpt-6-sol")
        self.assertEqual(result["jarbirdArguments"]["model"], "openai/openai/gpt-6-sol")
        self.assertEqual(result["wireSettings"]["openai"]["capField"], "max_completion_tokens")

    def test_explicit_completion_cap_and_nested_options(self):
        obj = {"model": GPT["model"], "stream": False, "max_completion_tokens": 96,
               "extra_body": {"provider": {"zdr": True, "data_collection": "deny"},
                              "reasoning": {"effort": "high"}}}
        args = self.result(obj)["jarbirdArguments"]
        self.assertEqual(args["extra_body"], obj["extra_body"])
        self.assertEqual(args["max_completion_tokens"], 96)

    def test_real_target_adapter_rejects_incompatible_sampling(self):
        status, out, err = run({**GPT, "temperature": 0})
        self.assertEqual((status, out), (1, ""))
        self.assertIn("openai rejected temperature", err)

    def test_bad_inputs_never_reach_the_sdk_or_echo_the_input(self):
        bad = [
            b'{"model":"private-do-not-print","model":"twice"}', b'\xff', b'[' * 4097, None, [],
            {"api_key": SENTINEL}, {"extra_headers": {"Authorization": SENTINEL}},
            {"api_base": "https://invalid.example/" + SENTINEL}, {"messages": [SENTINEL]},
            {"extra_body": {"provider": {"zdr": False}}}, {"extra_body": {"provider": {"zdr": 1}}},
            {"extra_body": {"provider": {"order": [SENTINEL]}}}, {"extra_body": {"reasoning": {"effort": "low"}}},
            {"model": "openrouter/" + SENTINEL}, {"model": SONNET["model"] + ":batch"},
            {"temperature": True}, {"stream": True}, {"max_tokens": 0}, {"max_tokens": True},
            {"max_completion_tokens": 5}, {"reasoning_effort": SENTINEL},
        ]
        with patch.object(check, "capture") as capture:
            for n, obj in enumerate(bad):
                with self.subTest(n=n):
                    status, out, err = run({**SONNET, **obj} if isinstance(obj, dict) else obj)
                    self.assertEqual((status, out), (1, ""))
                    self.assertNotIn(SENTINEL, err)
                    self.assertTrue(err.strip())
            capture.assert_not_called()

    def test_dropped_or_rewritten_wire_fields_stop_the_check(self):
        expected = {"messages": check.MESSAGES, "model": "anthropic/claude-sonnet-5.5", "max_tokens": 256,
                    "reasoning_effort": "low", "provider": {"zdr": True}}
        for key in expected:
            wire = deepcopy(expected)
            del wire[key]
            with self.assertRaises(check.Stop):
                check.check_body("openai", wire, expected)
        for changed in [{"max_tokens": 128}, {"provider": {"zdr": 1}}, {"stream": True}, {"tools": []}]:
            with self.assertRaises(check.Stop):
                check.check_body("openai", {**expected, **changed}, expected)


if __name__ == "__main__":
    sys.addaudithook(check.offline)
    unittest.main(verbosity=2)
