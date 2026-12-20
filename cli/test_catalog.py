"""Regression checks for the published price tables and workload calculator."""
import unittest

from jarbird_diff import run_probe


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.reference = self.rates(2, 10)
        self.model = {"id": "data/test", "list_pricing": self.reference, "birds": []}
        self.feed = {"models": [self.model], "birds": [], "markup_rate": 0}

    @staticmethod
    def rates(prompt, completion):
        return {"prompt": prompt / 1e6, "completion": completion / 1e6,
                "input_cache_read": 0.0000001}

    def add(self, name, rates):
        self.model["birds"].append({"status":"admitted", "name": name, "pricing": rates})

    def compare(self):
        return run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})["models"][0]

    def test_crossed_and_missing_rates_cannot_create_an_artificial_offer(self):
        self.add("crossed", self.rates(1, 16))
        self.add("missing", {"prompt": 0.0000001})
        self.add("invalid", self.rates(-2, 1))
        row = self.compare()
        self.assertEqual((row["best_bird"], row["jb_in_per_1m"], row["jb_out_per_1m"]),
                         ("openrouter", 2, 10))

    def test_takes_entire_blended_offer(self):
        self.add("low-input", self.rates(1, 9))
        self.add("low-output", self.rates(1.5, 4))
        row = self.compare()
        self.assertEqual((row["best_bird"], row["jb_in_per_1m"], row["jb_out_per_1m"]),
                         ("low-output", 1.5, 4))

    def test_missing_reference_does_not_fall_back_to_local_prices(self):
        for prices in ({}, {"data/test":self.rates(2, 11)}):
            with self.assertRaises(ValueError):
                run_probe.parse_catalog_diff(self.feed, prices)

    def test_static_fallback_never_invents_live_evidence(self):
        self.feed["prices_as_of"] = "2026-12-20T00:00:00Z"
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test":self.reference})
        for render in (run_probe.render_html, run_probe.render_readme):
            text = render(snap, None)
            self.assertIn("No probe results", text)
            self.assertNotIn("5.5% fee", text)
            self.assertNotIn("EXTRA PAID", text)
            self.assertIn('{"provider":{"data_collection":"deny"}}', text.replace(' ', ''))


if __name__ == "__main__":
    unittest.main()
