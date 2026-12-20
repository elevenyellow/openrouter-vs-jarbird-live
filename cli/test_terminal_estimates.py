"""Offline checks for the two standalone terminal entrypoints. Requires Node 20+."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
MODEL = "anthropic/claude-opus-5.5"
OTHER = "openai/example"
STAMP = "2026-12-20T00:09:48Z"


def rates(prompt, completion):
    return {"prompt": str(prompt / 1e6), "completion": str(completion / 1e6)}


def model(name, *pairs):
    return {"id": name, "list_pricing": rates(2, 10),
            "birds": [{"status": "admitted", "pricing": rates(*pair)} for pair in pairs]}


def run(tool, models, *args, ok=True):
    feed = {"data": {"prices_as_of": STAMP, "markup_rate": "0.1", "models": models}}
    if tool == "python":
        command = [sys.executable, "-I", "-B", "-c", """
import io, runpy, sys, urllib.request
payload = sys.stdin.buffer.read()
urllib.request.urlopen = lambda *_a, **_kw: io.BytesIO(payload)
runpy.run_path('audit.py', run_name='__main__')
"""]
    else:
        command = ["node", "-e", """
const payload = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => payload });
process.argv.splice(1, 0, 'audit.mjs');
import('./audit.mjs');
""", "--"]
    result = subprocess.run(command + list(args), cwd=ROOT, text=True, capture_output=True,
                            input=json.dumps(feed), env={"PATH": os.environ["PATH"]}, timeout=10)
    if ok != (result.returncode == 0):
        raise AssertionError((result.returncode, result.stderr))
    return result.stdout


class TerminalTests(unittest.TestCase):
    def check_both(self, rows, baseline, estimate, *args):
        for tool in ("python", "node"):
            data = json.loads(run(tool, rows, "--json", *args))
            self.assertFalse(data["funding_fees_included"])
            self.assertIn("Excludes funding fees", data["assumptions"])
            self.assertEqual(data.get("snapshot", data.get("prices_as_of")), STAMP)
            a = data["audit"]
            if tool == "python":
                amounts = a["or_total"], a["jb_total"], a["extra"], a["or_fee"]
                self.assertEqual(a["or_list"], a["or_total"])
            else:
                amounts = (a["openrouter_list_usd"], a["jarbird_route_usd"],
                           a["savings_vs_list_usd"], a["openrouter_credit_fee_5_5_pct_usd"])
            for value, expected in zip(amounts, (baseline, estimate, baseline - estimate, 0)):
                self.assertAlmostEqual(value, expected)

    def test_list_parity_includes_no_fee_or_claim_of_payment(self):
        item = model(MODEL, (2, 10), (1, 12), (3, 20))
        item["birds"].append({"status": "banned", "pricing": rates(1, 5)})
        self.check_both([item], 1000, 1000, "--spend", "1000")
        for tool in ("python", "node"):
            for flags in ([], ["--plain"]):
                text = run(tool, [item], *flags, "--spend", "1000")
                self.assertIn(STAMP, text)
                self.assertIn("Excludes funding fees", text)
                self.assertRegex(text.lower(), r"difference from list\s+\$0\.00")
                self.assertNotRegex(text.lower(), "overpa|extra paid|5.5%|paying|annualized")

    def test_whole_route_follows_mix_and_published_markup_is_counted_once(self):
        rows = [model(MODEL, (1, 9), (1.5, 4))]
        self.check_both(rows, 18, 10, "--in-m", "4", "--out-m", "1")
        self.check_both(rows, 50, 29, "--in-m", "20", "--out-m", "1")
        self.check_both(rows, 180, 100)  # Default example

    def test_csv_one_route_per_model_and_no_fee(self):
        with tempfile.TemporaryDirectory() as directory:
            csv = Path(directory) / "sample.csv"
            csv.write_text(f"model,input_tokens,output_tokens\n{MODEL},20000000,0\n{MODEL},0,1000000\n")
            self.check_both([model(MODEL, (1, 9), (1.5, 4))], 50, 29, "--csv", str(csv))
            csv.write_text(f"model,cost\n{MODEL},1000\n")
            self.check_both([model(MODEL)], 1000, 1000, "--csv", str(csv))

    def test_sort_by_gap_and_reject_unknown_requested_model(self):
        rows = [model(MODEL, (1.8, 9)), model(OTHER, (1, 5))]
        for tool in ("python", "node"):
            text = run(tool, rows).split("LARGEST 4:1 LIST GAPS")[1]
            self.assertLess(text.index(OTHER), text.index(MODEL))
            self.assertEqual(run(tool, rows, "--model", "unlisted", ok=False), "")


if __name__ == "__main__":
    unittest.main()
