"""Offline CLI checks with generated token counts only."""
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from session import summarize


def row(tokens, read=None, field="prompt_tokens"):
    usage = {field: tokens}
    if read is not None:
        usage[field + "_details"] = {"cached_tokens": read}
    return json.dumps({"usage": usage}).encode() + b"\n"


def cli(data, *args):
    return subprocess.run([sys.executable, "-I", "-B", HERE / "session.py", *args],
                          input=data, capture_output=True, timeout=5)


class History(unittest.TestCase):
    def test_demo_and_stdin(self):
        fixture = (HERE / "synthetic.jsonl").read_bytes()
        demo, piped = cli(b"", "--demo"), cli(fixture, "--expect", "4")
        for result in (demo, piped):
            self.assertEqual((result.returncode, result.stderr), (0, b""))
        self.assertEqual(demo.stdout, piped.stdout)
        report = json.loads(demo.stdout)
        self.assertEqual(report["calls"], 4)
        self.assertTrue(report["count_checked"])
        self.assertEqual(report["input_tokens"], {
            "first": 1000, "last": 4000, "last_minus_first": 3000, "peak": 4000,
            "first_peak_call": 4, "increases": 3, "total": 10000,
        })
        self.assertEqual(report["cache_reads"], {
            "missing_calls": 1, "zero_calls": 1, "reported_tokens": 3500,
            "input_with_reported_counts": 7000, "reported_coverage_pct": 50,
            "session_coverage_pct": None,
        })

    def test_responses_and_decreasing_input(self):
        data = b"".join(row(t, c, "input_tokens") for t, c in [(10, 5), (10, 0), (5, 5)])
        report = summarize(BytesIO(data), 3)
        self.assertEqual(report["input_tokens"]["first_peak_call"], 1)
        self.assertEqual(report["input_tokens"]["increases"], 0)
        self.assertEqual(report["input_tokens"]["last_minus_first"], -5)
        self.assertEqual(report["cache_reads"]["session_coverage_pct"], 40)

    def test_unknown_and_zero(self):
        for details in (None, {}, {"cached_tokens": None}):
            data = {"usage": {"prompt_tokens": 10, "prompt_tokens_details": details}}
            info = summarize(BytesIO(json.dumps(data).encode()))["cache_reads"]
            self.assertEqual((info["missing_calls"], info["zero_calls"]), (1, 0))
            self.assertIsNone(info["reported_tokens"])
            self.assertIsNone(info["reported_coverage_pct"])
        for tokens, expected in [(0, None), (3, 0)]:
            info = summarize(BytesIO(row(tokens, 0)), 1)["cache_reads"]
            self.assertEqual((info["missing_calls"], info["zero_calls"]), (0, 1))
            self.assertEqual(info["session_coverage_pct"], expected)

    def test_unknown_call_count_and_missing_rows(self):
        data = row(100, 70)
        info = summarize(BytesIO(data))
        self.assertFalse(info["count_checked"])
        self.assertEqual(info["cache_reads"]["reported_coverage_pct"], 70)
        self.assertIsNone(info["cache_reads"]["session_coverage_pct"])
        for invalid in ("2", "-1", "0", "1.0", "10001", "PRIVATE"):
            result = cli(data, "--expect", invalid)
            self.assertEqual((result.returncode, result.stdout), (2, b""))
            self.assertNotIn(b"PRIVATE", result.stderr)
        missing = summarize(BytesIO(data + row(1)), 2)["cache_reads"]
        self.assertEqual(missing["input_with_reported_counts"], 100)
        self.assertEqual(missing["reported_coverage_pct"], 70)
        self.assertIsNone(missing["session_coverage_pct"])

    def test_reject_invalid_counts_and_mixed_formats(self):
        for value in (True, "3", 2.5, -1, 100_000_000, float("nan"), float("inf")):
            for data in (row(value), row(10, value)):
                with self.assertRaises(ValueError):
                    summarize(BytesIO(data))
        for data in (b'{"usage":{}}', row(None), row(2, 3), b"", b"\n", b"\xff", b"[]" + b" " * 4095,
                     row(1) + row(2, 1, "input_tokens"), row(1) * 10001,
                     b'{"usage":{"prompt_tokens":1,"prompt_tokens":1}}',
                     b'{"usage":{"prompt_tokens":1,"input_tokens":1}}'):
            with self.assertRaises(ValueError):
                summarize(BytesIO(data))

    def test_reject_extra_text_without_echo_or_partial_results(self):
        for extra in (b'{"usage":{"prompt_tokens":2},"messages":["PRIVATE"]}',
                      b'{"usage":{"prompt_tokens":2,"cost":"PRIVATE"}}',
                      b'{"usage":{"prompt_tokens":2,"prompt_tokens_details":{"text":"PRIVATE"}}}',
                      b'{"usage":"PRIVATE"', b"[" * 2000 + b"PRIVATE"):
            result = cli(row(100, 25) + extra)
            self.assertEqual((result.returncode, result.stdout), (2, b""))
            self.assertEqual(result.stderr, b"Invalid counts or size limit at line 2.\n")
        self.assertNotIn(b"PRIVATE", cli(b"", "PRIVATE").stderr)


if __name__ == "__main__":
    unittest.main()
