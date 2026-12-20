from fractions import Fraction
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from . import reprice
else:
    import reprice


HERE = Path(__file__).parent
DATA = reprice.load_rates()
NAME = "anthropic/claude-sonnet-5.5"
HEADER = "model,prompt_tokens,completion_tokens,recorded_usd,cached_tokens,cache_write_tokens_5m\n"
ROW = NAME + ",16500,250,0.001,16000,0\n"


def calculate(body, expected=None, snapshot=DATA):
    return reprice.evaluate(StringIO(HEADER + body), snapshot, expected)


def run(raw, *args):
    with TemporaryDirectory() as directory:
        file = Path(directory) / "usage.csv"
        file.write_bytes(raw)
        return subprocess.run([sys.executable, "-I", "-B", reprice.__file__, file, *args],
                              text=True, capture_output=True, timeout=10)


class Prices(unittest.TestCase):
    def test_signed_fixture_and_decimal_totals(self):
        result = run((HERE / "example.csv").read_bytes(), "--expect", "2")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("0.0020000000", result.stdout)
        self.assertIn("0.0119726934", result.stdout)
        self.assertIn("+0.0099726934", result.stdout)
        self.assertIn("snapshot 2026-12-20T05:24:48Z", result.stdout)
        self.assertNotIn("savings", result.stdout.lower())
        self.assertLess(calculate(ROW.replace("0.001", "1.00"))[3], 0)
        self.assertGreater(calculate(ROW.replace("0.001", "0"))[3], 0)

    def test_subcent_difference_retains_the_sign_and_magnitude(self):
        raw = (HERE / "example.csv").read_text().replace("0.001", "0.0059863467")
        result = run(raw.encode())
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotRegex(result.stdout, r"USD [+-]0[.]0+\n")
        self.assertRegex(result.stdout, r"USD [+-]0[.]0{10,}[1-9]")

    def test_independent_rational_totals_for_every_model_and_mixed_cache(self):
        raw = json.loads(reprice.SNAPSHOT.read_bytes())["models"]
        self.assertEqual(len(raw), 8)
        rows = "".join(f"{name},2000,500,0.123456789012345678,1000,500\n" for name in raw)
        count, recorded, total, difference, routes = calculate(rows, expected=8)
        oracle = 0
        for name, model in raw.items():
            prices = {}
            for route, vector in model["offers"].items():
                p, c, read, write = map(Fraction, vector)
                prices[route] = 500*p + 500*c + 1000*read + 500*write
            self.assertEqual(prices[routes[name]], min(prices.values()))
            oracle += min(prices.values())
        self.assertEqual(Fraction(total), oracle)
        self.assertEqual(Fraction(recorded), count * Fraction("0.123456789012345678"))
        self.assertEqual(Fraction(difference), oracle - Fraction(recorded))

    def test_fixed_route_per_model_and_tie_preference(self):
        rates = {"a": (1, 3, 1, 1), "b": (3, 1, 1, 1), "list": (3, 3, 3, 3)}
        model = {**DATA["models"][NAME], "offers": rates}
        rows = f"{NAME},500,1,1,0,0\n{NAME},1,500,1,0,0\n"
        result = calculate(rows, snapshot={"models": {NAME: model}})
        self.assertEqual(result[2], 2004)
        self.assertEqual(result[4][NAME], "a")
        rates["list"] = (2, 2, 2, 2)
        self.assertEqual(calculate(rows, snapshot={"models": {NAME: model}})[4][NAME], "list")

    def test_tiers_use_inclusive_prompt_even_when_cached(self):
        for name, model in DATA["models"].items():
            cutoff = model["first_excluded_prompt"]
            if cutoff > model["context"]:
                continue
            calculate(f"{name},{cutoff-1},1,1,100,100\n")
            with self.assertRaisesRegex(reprice.Invalid, "tier"):
                calculate(f"{name},{cutoff},1,1,100,100\n")

    def test_exact_limits_and_bad_combinations(self):
        calculate(f"{NAME},872000,128000,1,0,0\n")
        calculate(f"{NAME},512,1,1,512,0\n")
        for values in ["872001,128000,1,0,0", "512,128001,1,0,0", "511,1,1,1,0", "0,1,1,0,0",
                       "1000,1,1,510,491", "1000,1,1,0,1001"]:
            with self.subTest(values=values), self.assertRaises(reprice.Invalid):
                calculate(f"{NAME},{values}\n")

    def test_never_coerces_missing_impossible_or_malformed_values(self):
        for index in range(1, 6):
            for value in ["", " ", "-1", "NaN", "Infinity", "1e3", "+1", "false", "1_000", "１"]:
                row = ROW.strip().split(",")
                row[index] = value
                with self.subTest(index=index, value=value), self.assertRaises(reprice.Invalid):
                    calculate(",".join(row))
        for value in ["1.0", "0.5", "999999999"]:
            with self.assertRaises(reprice.Invalid):
                calculate(ROW.replace("250", value))
        with self.assertRaises(reprice.Invalid):
            calculate(ROW.replace("0.001", "1." + "0" * 29))

    def test_rejects_unknown_columns_duplicates_and_missing_evidence(self):
        for text in [HEADER, HEADER + ROW.rstrip() + ",1\n", HEADER + ROW.removesuffix(",0\n"),
                     HEADER + ROW.replace(NAME, NAME + ":batch"), HEADER + ROW.replace(NAME, "m"),
                     HEADER.replace("recorded_usd", "cost") + ROW,
                     HEADER.replace("cached_tokens", "prompt_tokens") + ROW,
                     "model,tokens_prompt,tokens_completion,cost\n" + NAME + ",1,1,1\n"]:
            with self.subTest(text=text), self.assertRaises(reprice.Invalid):
                reprice.evaluate(StringIO(text), DATA)

    def test_cli_never_prints_partial_totals_or_invalid_values(self):
        valid = (HEADER + ROW).encode()
        for extra in [b"private-model,500,1,1,0,0\n", b'"unclosed', b'\xff', b'']:
            result = run(valid + extra, "--expect", "2")
            self.assertEqual(result.returncode, 2)
            self.assertEqual(result.stdout, "")
            self.assertNotIn("private-model", result.stderr)
            self.assertNotIn("Traceback", result.stderr)
        self.assertEqual(run(b"\xef\xbb\xbf" + valid).returncode, 0)

    def test_snapshot_must_have_complete_positive_prices(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "rates.json"
            for vector in [[], ["1"]*3, ["1"]*5, ["1", "1", "1", "0"], ["1", "1", "-1", "1"],
                           [None]*4, [True]*4, ["NaN"]*4]:
                raw = json.loads(reprice.SNAPSHOT.read_bytes())
                raw["models"][NAME]["offers"]["robin"] = vector
                path.write_text(json.dumps(raw))
                with self.assertRaises(reprice.Invalid):
                    reprice.load_rates(path)
            path.write_text('{"models": {}, "models": {}}')
            with self.assertRaisesRegex(reprice.Invalid, "Duplicate"):
                reprice.load_rates(path)


if __name__ == "__main__":
    unittest.main()
