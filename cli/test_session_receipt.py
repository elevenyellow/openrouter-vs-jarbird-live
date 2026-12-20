"""Run the standalone example exactly as rendered on the stream demo."""
from contextlib import redirect_stdout
from html import unescape
from io import StringIO
from pathlib import Path
import re
import unittest


class SessionReceiptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        page = Path(__file__).resolve().parents[1] / "site/stream-receipt.html"
        cls.page = page.read_text(encoding="utf-8")
        source, = re.findall(r'<code id="session-example">(.*?)</code>', cls.page, re.S)
        cls.example = {}
        with redirect_stdout(StringIO()) as output:
            exec(compile(unescape(source), str(page), "exec"), cls.example)
        cls.lines = output.getvalue().splitlines()

    def test_example_matches_visible_outcomes(self):
        self.assertEqual(self.lines, ["Known $0.09, pending 1", "Total $0.14"])
        self.assertIn("openrouter.ai", self.page)
        self.assertIn("GET /api/v1/generation?id=…", self.page)
        self.assertIn("data.total_cost", self.page)
        self.assertIn("JarBird Requests", self.page)
        self.assertIn("$0.09", self.page)
        self.assertIn("$0.14", self.page)

    def test_distinct_attempts_and_exact_repeats(self):
        report = self.example["report"]
        self.assertEqual(report([("a", "0"), ("a", "0.00")]), "Total $0.00")
        self.assertEqual(report([("a", "0.01"), ("b", "0.01")]), "Total $0.02")
        self.assertEqual(report([("a", "0.000007")]), "Total $0.000007")
        with self.assertRaises(ValueError):
            report([("a", "0"), ("a", "0.01")])

    def test_incomplete_and_recovered_charges(self):
        report = self.example["report"]
        rows = [("a", None), ("b", None), ("a", None)]
        self.assertEqual(report(rows), "Known $0.00, pending 2")
        self.assertEqual(report(rows + [("b", "0")]), "Known $0.00, pending 1")
        self.assertEqual(report([("a", "0.03")] + rows), "Known $0.03, pending 1")
        for rows in [[], [("", "1")], [(" ", "1")], [("a", "-1")], [("a", "NaN")],
                     [("a", "Infinity")], [("a", False)], [("a", 0.1)]]:
            with self.assertRaises(ValueError):
                report(rows)
