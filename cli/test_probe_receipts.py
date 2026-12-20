"""Capture synthetic responses at the HTTP boundary. No sockets, credentials or billing."""
import contextlib
import io
import json
import os
import re
from pathlib import Path
import unittest
from unittest.mock import patch
from jarbird_diff import run_probe as probe


class ReceiptTests(unittest.TestCase):
    def test_benchmark_rejects_abbreviations_before_any_writes_or_requests(self):
        flag = "--run-live"
        keys = {"OPENROUTER_API_KEY": "fixture-or", "JARBIRD_API_KEY": "fixture-jb"}
        with patch.dict(os.environ, keys, clear=True), \
                patch.object(probe.pathlib.Path, "mkdir", side_effect=AssertionError("unexpected write")), \
                patch.object(probe, "http_json", side_effect=AssertionError("unexpected HTTP")), \
                contextlib.redirect_stderr(io.StringIO()):
            for end in range(3, len(flag)):
                with self.subTest(option=flag[:end]), patch.object(probe.sys, "argv", ["run_probe.py", flag[:end]]):
                    with self.assertRaises(SystemExit) as error:
                        probe.main()
                    self.assertEqual(error.exception.code, 2)

    def test_benchmark_help_discloses_paid_request_count(self):
        with patch.object(probe.sys, "argv", ["run_probe.py", "--help"]), \
                contextlib.redirect_stdout(io.StringIO()) as output, self.assertRaises(SystemExit) as error:
            probe.main()
        self.assertEqual(error.exception.code, 0)
        self.assertIn("14 PAID", " ".join(output.getvalue().split()))

    def test_full_suite_with_deterministic_responses(self):
        def fixture(url, payload, headers):
            fn = {"name": "lookup_invoice", "arguments": json.dumps(
                {"invoice_id": "INV-9042", "account_id": "acct_772", "currency": "USD"})}
            tool = bool(payload.get("tools"))
            message = {"role": "assistant"}
            if tool:
                message["tool_calls"] = [{"type": "function", "id": "tc", "function": fn}]
            else:
                message["content"] = json.dumps({"bug_line": 4, "fix": "s += int(x['cents'])"})
            choice = {"finish_reason": "tool_calls" if tool else "stop", "message": message}
            return 200, 1, {"choices": [choice], "model": "observed",
                            "id": "sentinel-private", "provider": "mock",
                            "usage": {"prompt_tokens": 20, "completion_tokens": 10,
                                      "total_tokens": 30, "is_byok": False, "cost": 0.000123,
                                      "completion_tokens_details": {"reasoning_tokens": 4},
                                      "prompt_tokens_details": {"cached_tokens": 0, "cache_write_tokens": 7}}}

        with patch.object(probe,"http_json",side_effect=fixture) as calls:
            rows = probe.run_live_anti_spoofing_suite("fixture-key", "fixture-key")
        self.assertEqual((calls.call_count,len(rows)), (14,14))
        self.assertEqual([probe.result_label(row) for row in rows].count("Basic check passed"),8)
        self.assertEqual([probe.result_label(row) for row in rows].count("HTTP only"),6)
        for private in ("sentinel-private","fixture-key","bug_line","acct_772"):
            self.assertNotIn(private,json.dumps(rows))

    def test_static_link_previews_survive_a_refresh(self):
        snapshot = probe.parse_catalog_diff(
            {"markup_rate": 0, "prices_as_of": "2026-12-20T00:00:00Z", "models": []}, {})
        site = Path(__file__).resolve().parents[1] / "site"
        for slug, text in (("", probe.render_html(snapshot, [])),
                           ("", (site / "index.html").read_text(encoding="utf-8")),
                           ("cache.html", (site / "cache.html").read_text(encoding="utf-8"))):
            with self.subTest(slug=slug):
                canonical = "https://elevenyellow.github.io/openrouter-vs-jarbird-live/" + slug
                title = re.search(r"<title>([^<>]+)</title>", text).group(1)
                description = re.search(r'<meta name="description" content="([^"]+)"', text).group(1)
                self.assertIn(f'<link rel="canonical" href="{canonical}">', text)
                for key, expected in (("title", title), ("description", description), ("url", canonical),
                                      ("type", "website"), ("image", "https://jarbird.com/images/night-moon-ridge.png")):
                    self.assertEqual(re.findall(fr'<meta property="og:{key}" content="([^"]+)"', text), [expected])
                self.assertIn('<meta name="twitter:card" content="summary_large_image">', text)

    def test_http_200_does_not_establish_a_good_answer(self):
        self.assertEqual(probe.result_label({"http_status":200, "passed":False,
                                             "probe":"tool_call_fidelity"}), "FAIL")


    def test_legacy_receipts_dated_and_limits_present_on_both_surfaces(self):
        snapshot = probe.parse_catalog_diff(
            {"markup_rate": 0.05, "prices_as_of": "2026-12-20T00:00:00Z", "models": []}, {})
        self.assertEqual(probe.markup_label(snapshot), "5%")
        self.assertEqual(probe.markup_label({}), "unknown")
        rows = [dict(timestamp="2026-12-20T00:24:18Z", probe="tool_call_fidelity", model="demo",
                     endpoint="jarbird", http_status=200, passed=True, latency_ms=1)]
        for render in (probe.render_readme, probe.render_html):
            text = render(snapshot, rows)
            self.assertIn("5%", text)
            self.assertIn("2026-12-20 00:24:18 UTC · Legacy verdicts", text)
            self.assertIn("Both can miss mistakes", text)
            self.assertNotIn("0.05%", text)
