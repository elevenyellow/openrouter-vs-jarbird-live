"""Synthetic fixtures only. No connectivity or provider credentials are needed."""
import contextlib
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import jarbird_diff as cli


class PriceTests(unittest.TestCase):
    def setUp(self):
        base = {"prompt": "0.000002", "input_cache_read": "0.000001", "completion": "0.00001"}
        low = {"prompt": "0.000001", "input_cache_read": "0.0000008", "completion": "0.000009"}
        other = {"prompt": "0.0000015", "input_cache_read": "0.0000001", "completion": "0.000003"}
        self.birds = [{"name": "a", "status": "admitted", "pricing": low},
                      {"name": "b", "status": "admitted", "pricing": other}]
        self.model = {"id": "test/demo", "birds": self.birds, "list_pricing": base.copy()}
        self.data = {"fetched_at": "example", "prices_as_of": "example",
                     "model": self.model, "openrouter": base}

    def test_cost_uses_one_whole_route(self):
        base, best, name = cli.compare(self.data, 2000, 0, 500, 1000)
        self.assertEqual((base, best, name), (9, 4.5, "b"))

    def test_cache_is_subset_and_can_change_ranking(self):
        self.assertEqual(cli.compare(self.data, 2000, 0, 1, 1000)[2], "a")
        base, best, name = cli.compare(self.data, 2000, 2000, 1, 1000)
        self.assertEqual((str(+base), str(+best), name), ("2.010000", "0.2030000", "b"))

    def test_missing_cache_rate_not_free(self):
        self.birds[1]["pricing"].pop("input_cache_read")
        self.assertEqual(cli.compare(self.data, 2000, 1900, 1, 1000)[2], "a")

    def test_no_qualifying_offer(self):
        self.birds[0]["status"] = "quarantined"
        self.birds[1]["status"] = "banned"
        base, best, name = cli.compare(self.data, 5, 0, 5, 1)
        self.assertEqual((base, name), (best, "OpenRouter list"))

    def test_extra_fees(self):
        for field in ("request", "internal_reasoning", "reasoning"):
            self.data["openrouter"][field] = "0.5"
            with self.assertRaises(ValueError):
                cli.compare(self.data, 2, 0, 1, 1)
            del self.data["openrouter"][field]

    def test_bad_mix_or_tier(self):
        for mix in [(1, 2, 3, 4), (1, -1, 1, 1), (2, 1, 0, 2), (1, 1, 1, 0)]:
            with self.assertRaises(ValueError):
                cli.compare(self.data, *mix)
        self.data["openrouter"]["overrides"] = [{"min_prompt_tokens": 272000}]
        with self.assertRaises(ValueError):
            cli.compare(self.data, 272000, 123, 5, 1)

    def test_reject_inconsistent_or_unusable_reference(self):
        for rate in ["NaN", "-1", "0.000009", "Infinity"]:
            self.data["openrouter"]["prompt"] = rate
            with self.assertRaises(ValueError):
                cli.compare(self.data, 2, 0, 1, 1)
        with patch.object(cli.run_probe, "fetch_sightings_and_or", return_value=({"models":[self.model]}, {})):
            with self.assertRaises(ValueError):
                cli.snapshot("test/demo")

    def test_only_the_complete_paid_switch_can_start_probes(self):
        flag = "--run-live"
        keys = {"OPENROUTER_API_KEY": "fixture-or", "JARBIRD_API_KEY": "fixture-jb"}
        row = {"endpoint": "fixture", "probe": "example", "http_status": 200, "passed": True}
        with patch.dict(os.environ, keys, clear=True), \
                patch.object(cli, "snapshot", return_value=self.data) as fetch, \
                patch.object(cli.run_probe, "LIVE_PROBE_MODELS", []), \
                patch.object(cli.run_probe, "run_live_anti_spoofing_suite", return_value=[row] * 8) as send, \
                contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            for end in range(3, len(flag)):
                with self.subTest(option=flag[:end]):
                    with self.assertRaises(SystemExit) as error:
                        cli.main([flag[:end]])
                    self.assertEqual(error.exception.code, 2)
            fetch.assert_not_called()
            send.assert_not_called()
            self.assertEqual(cli.main(["--model", "test/demo", flag]), 0)
            send.assert_called_once_with("fixture-or", "fixture-jb")

    def test_ambient_keys_cannot_trigger_inference_and_replay_never_fetches(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "OPENROUTER_API_KEY": "fake", "JARBIRD_API_KEY": "fake"
        }), patch.object(cli.run_probe, "run_live_anti_spoofing_suite") as send, \
                patch.object(cli, "snapshot", return_value=self.data) as fetch:
            file = str(Path(tmp) / "public.json")
            a, b = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(a):
                self.assertEqual(cli.main(["--model", "test/demo", "--save", file]), 0)
            with contextlib.redirect_stdout(b):
                self.assertEqual(cli.main(["--replay", file]), 0)
            self.assertEqual(a.getvalue(), b.getvalue())
            self.assertNotIn("fake", Path(file).read_text())
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                cli.main(["--replay", file, "--run-live"])
            fetch.assert_called_once_with("test/demo")
            send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
