import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .receipts import audit
else:
    from receipts import audit


class ReceiptTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.jb = Path(self.temp.name) / "a"
        self.other = Path(self.temp.name) / "b"
        self.rows = self.load("jarbird")
        self.reference = self.load("openrouter")
        self.body = self.rows[0]["response"]["body"]
        self.usage = self.body["usage"]

    def load(self, name):
        path = Path(__file__).with_name(f"synthetic-{name}.jsonl")
        return list(map(json.loads, path.read_text().splitlines()))

    def check(self, paired=False, expect=2):
        for dest, rows in [(self.jb, self.rows), (self.other, self.reference)]:
            dest.write_text("".join(json.dumps(row) + "\n" for row in rows))
        return audit(self.jb, self.other if paired else None, expect)

    def test_inline_references(self):
        result = self.check()
        self.assertEqual(result["billed_usd"], "0.00042")
        self.assertEqual(result["difference_usd"], "0.000228")
        self.assertEqual(result["prompt_tokens"], 200)
        self.assertEqual(result["providers"], {"fixture-a": 1, "fixture-b": 1})

    def test_paired_out_of_order_negative_difference(self):
        result = self.check(paired=True)
        self.assertFalse(result["lower_cost"])
        self.assertEqual(result["difference_usd"], "-0.00003")

    def test_raw_sdk_body_and_zero_difference(self):
        self.rows = [self.body]
        self.usage["cost"] = self.usage["cost_details"]["baseline_cost"]
        self.assertFalse(self.check(expect=1)["lower_cost"])

    def test_closed_on_missing_evidence(self):
        for obj, field in [(self.body, "provider"), (self.body, "usage"), (self.usage, "cost"),
                           (self.usage, "cost_details"), (self.body, "choices"), (self.body, "id")]:
            value = obj.pop(field)
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.check()
            obj[field] = value

    def test_bad_amounts(self):
        for value in [None, True, -1, "0", float("nan"), float("inf")]:
            self.usage["cost"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.check()

    def test_duplicates_rejected(self):
        self.rows[1]["response"]["body"]["id"] = self.body["id"]
        with self.assertRaisesRegex(ValueError, "duplicate response"):
            self.check()
        self.rows[1]["response"]["body"]["id"] = "unique-id"
        self.rows[1]["custom_id"] = self.rows[0]["custom_id"]
        with self.assertRaisesRegex(ValueError, "duplicate custom_id"):
            self.check()

    def test_error_responses(self):
        for obj, field, value in [(self.rows[0], "error", "private text"), (self.body, "error", {}),
                                  (self.rows[0]["response"], "status_code", 429),
                                  (self.body["choices"][0], "finish_reason", "error")]:
            previous = obj.get(field)
            obj[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError) as raised:
                self.check()
            self.assertNotIn("private text", str(raised.exception))
            obj[field] = previous

    def test_unmatched_rows(self):
        self.reference.pop()
        with self.assertRaisesRegex(ValueError, "missing OpenRouter"):
            self.check(paired=True)
        self.reference = self.load("openrouter")
        self.rows.pop()
        with self.assertRaisesRegex(ValueError, "unmatched OpenRouter"):
            self.check(paired=True)
        with self.assertRaisesRegex(ValueError, "job size"):
            self.check()

    def test_mismatched_token_mix_model_and_missing_breakdown(self):
        for obj, field, value in [(self.body, "model", "different"),
                                  (self.usage["prompt_tokens_details"], "cached_tokens", 1),
                                  (self.usage["prompt_tokens_details"], "cache_write_tokens", 1),
                                  (self.usage["completion_tokens_details"], "reasoning_tokens", 1),
                                  (self.usage, "completion_tokens_details", {})]:
            old = obj[field]
            obj[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.check(paired=True)
            obj[field] = old

    def test_bad_totals_and_empty_job(self):
        self.usage["total_tokens"] = 0
        with self.assertRaises(ValueError):
            self.check()
        self.rows = []
        with self.assertRaises(ValueError):
            self.check()

    def test_openrouter_requires_known_non_byok_status(self):
        usage = self.reference[0]["response"]["body"]["usage"]
        for value in [True, None]:
            usage["is_byok"] = value
            with self.assertRaisesRegex(ValueError, "BYOK"):
                self.check(paired=True)

    def test_malformed_input_and_duplicate_json_fields(self):
        self.jb.write_text("private text\n")
        with self.assertRaisesRegex(ValueError, "invalid JSON or shape"):
            audit(self.jb)
        self.jb.write_text('{"cost":10,"cost":0}\n')
        with self.assertRaisesRegex(ValueError, "duplicate JSON field"):
            audit(self.jb)

    def test_different_prompt_and_completion_counts_but_same_total(self):
        self.usage.update(prompt_tokens=101, completion_tokens=19)
        with self.assertRaisesRegex(ValueError, "token mix differs"):
            self.check(paired=True)
