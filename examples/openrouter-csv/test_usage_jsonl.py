from decimal import Decimal
from io import BytesIO
import json
import subprocess
import sys
import unittest

if __package__:
    from . import usage_jsonl as adapter
else:
    import usage_jsonl as adapter


DATA = adapter.reprice.load_rates()
DEMO = adapter.DEMO.read_bytes()
WRITE, READ = DEMO.splitlines()
SECRET = b"private-sentinel"


def run(data, *args):
    return subprocess.run([sys.executable, "-B", adapter.__file__, *args],
                          input=data, capture_output=True, timeout=10)


def evaluate(raw, confirmed=False, count=1):
    lines = adapter.csv_lines(BytesIO(raw), DATA["models"], confirmed)
    return adapter.reprice.evaluate(lines, DATA, count)


class UsageTests(unittest.TestCase):
    def test_direct_matches_existing_csv_with_reasoning_counted_once(self):
        with adapter.DEMO.with_name("example.csv").open(newline="") as source:
            expected = adapter.reprice.evaluate(source, DATA, 2)
        self.assertEqual(evaluate(DEMO, True, 2), expected)
        demo = run(b"", "--demo")
        actual = run(DEMO, "--expect", "2", "--confirmed-5m")
        self.assertEqual((demo.returncode, actual.returncode), (0, 0))
        self.assertIn(b"Synthetic", demo.stdout)
        self.assertEqual(demo.stdout.split(b"\n", 1)[1], actual.stdout)
        self.assertIn(b"+0.0099726934", actual.stdout)

    def test_scientific_notation_is_exact(self):
        for number in (b"0", b"7.1023e-7", b"1e-28", b"0.0000000000000000000000000001"):
            self.assertEqual(evaluate(READ.replace(b"0.001", number))[1], Decimal(number.decode()))

    def test_counts_models_and_writes(self):
        self.assertEqual(evaluate(READ)[0], 1)
        invalid = [
            (WRITE, False), (DEMO, True),
            (WRITE.replace(b"anthropic/claude-sonnet-5.5", b"openai/gpt-6.2-sol"), True),
            (WRITE.replace(b'"reasoning_tokens":100', b'"reasoning_tokens":251'), True),
            (READ.replace(b"16000", b"16501"), False),
            (READ.replace(b"16750", b"16751"), False),
            (READ.replace(b"16000", b"true"), False),
            (READ.replace(b"16000", b"16e3"), False),
            (READ.replace(b"16000", b"-1"), False),
            (READ.replace(b"5.5", b"5.5:batch"), False),
            (READ.replace(b'false', b'0'), False),
            (READ.replace(b'false', b'true'), False),
        ]
        for data, confirmed in invalid:
            with self.assertRaises(adapter.reprice.Invalid):
                evaluate(data, confirmed)

    def test_reject_unknowns_missing_fields_duplicates_and_unsupported_usage(self):
        data = json.loads(READ)
        for section in (data, data["usage"], data["usage"]["prompt_tokens_details"]):
            for key in tuple(section):
                value = section.pop(key)
                with self.assertRaises(adapter.reprice.Invalid):
                    evaluate(json.dumps(data).encode())
                section[key] = value
        for field in ("deferred_usage", "cost_details", "server_tool_use", "audio_tokens"):
            with self.assertRaises(adapter.reprice.Invalid):
                evaluate(READ.replace(b'"cost"', b'"' + field.encode() + b'":1,"cost"'))
        for item in (b"", b"\n", b"[]", b"\xff", b"[" * 3000, b" " * 4097 + READ,
                     READ.replace(b'"cached_tokens"', b'"cached_tokens":0,"cached_tokens"')):
            with self.assertRaises(adapter.reprice.Invalid):
                evaluate(item)

    def test_untrusted_charges(self):
        for value in (b"1e9999999", b"0e-9999999", b"1e-29", b"1e12", b"true",
                      b"null", b'"0.1"', b"NaN", b"Infinity", b"-1", b"-0.0"):
            with self.assertRaises(adapter.reprice.Invalid):
                evaluate(READ.replace(b"0.001", value))

    def test_no_partial_output_or_input_echo(self):
        for data, args in (
            (READ + b'\n{"messages":["' + SECRET + b'"]}', ["--expect", "2"]),
            (READ + b'\n' + READ.replace(b"anthropic", SECRET), ["--expect", "2"]),
            (READ + b'\n' + SECRET, ["--expect", "2"]),
            (READ, ["--expect", SECRET.decode()]),
            (READ, ["--expect", "2"]),
            (READ, ["--expect", "1", "--demo"]),
        ):
            result = run(data, *args)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(result.stdout, b"")
            self.assertNotIn(SECRET, result.stderr)
            self.assertNotIn(b"Traceback", result.stderr)


if __name__ == "__main__":
    unittest.main()
