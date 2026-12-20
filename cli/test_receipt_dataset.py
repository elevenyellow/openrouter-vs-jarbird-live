"""Check the public, historical dataset against the two files used in the notebook."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import unittest
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[1]
PAGE = (ROOT / "site/receipt-dataset.html").read_text(encoding="utf-8")
VISIBLE = PAGE.split("<body>")[1]
URL = "https://elevenyellow.github.io/openrouter-vs-jarbird-live/receipt-dataset.html"
REPO = "elevenyellow/openrouter-vs-jarbird-live"
REV = "3ddbd2772afe9a97c6b0011bb34c76398b7de0fc"
RAW = f"https://raw.githubusercontent.com/{REPO}/{REV}/receipts"
FILES = ("2026-12-18/09", "2026-12-20/00")
OUTPUT = {"tool_call_fidelity", "code_bug_parity"}
CACHE = {"prompt_cache_call_1", "prompt_cache_call_2"}
CONTROLS = {"zdr_openrouter_route", "secret_guard_trusted_route"}


class ReceiptDataset(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        [markup] = re.findall(r'<script type="application/ld\+json">(.*?)</script>', PAGE, re.S)
        cls.data = json.loads(markup)

    def test_visible_evidence_and_identity(self):
        self.assertEqual(self.data["@type"], "Dataset")
        self.assertEqual(self.data["creator"], {
            "@type": "Organization", "name": "Jarbird", "url": "https://jarbird.com/"})
        self.assertEqual(self.data["url"], URL)
        self.assertIn(f'<link rel="canonical" href="{URL}">', PAGE)
        sitemap = ElementTree.parse(ROOT / "site/sitemap.xml")
        self.assertEqual([n.text for n in sitemap.findall("{*}url/{*}loc")].count(URL), 1)
        self.assertTrue(50 <= len(self.data["description"]) <= 5000)
        self.assertIn(self.data["description"], VISIBLE)
        self.assertIn(self.data["measurementTechnique"], VISIBLE)
        self.assertIn(f"/blob/{REV}/LICENSE", VISIBLE)
        self.assertIn("https://jarbird.com/docs/#response", VISIBLE)
        self.assertEqual(PAGE.count("<script"), 1)
        self.assertNotIn("<form", PAGE)

    def test_downloads_and_totals_match_receipts(self):
        counts = Counter()
        files = self.data["distribution"]
        self.assertEqual(len(files), 2)
        for stamp, name, description in zip(self.data["temporalCoverage"], FILES, files, strict=True):
            url = f"{RAW}/{name}.jsonl"
            self.assertEqual(description["@type"], "DataDownload")
            self.assertEqual(description["contentUrl"], url)
            self.assertEqual(description["encodingFormat"], "JSONL")
            self.assertIn(f'href="{url}"', VISIBLE)
            # GitHub serves the original LF bytes even with local autocrlf enabled.
            body = (ROOT / f"receipts/{name}.jsonl").read_bytes().replace(b"\r\n", b"\n")
            self.assertIn(sha256(body).hexdigest(), VISIBLE)
            self.assertIn(f"{len(body):,} bytes", VISIBLE)
            self.assertIn(f'datetime="{stamp}"', VISIBLE)
            rows = [json.loads(line) for line in body.splitlines()]
            self.assertEqual(len(rows), 14)
            self.assertEqual({r["timestamp"] for r in rows}, {stamp})
            self.assertEqual(Counter(r["model"] for r in rows),
                             {"anthropic/claude-sonnet-5.5": 8, "openai/gpt-6.1-sol": 6})
            self.assertEqual(Counter(r["probe"] for r in rows),
                             {p: 4 if p in OUTPUT else 2 if p in CACHE else 1
                              for p in OUTPUT | CACHE | CONTROLS})
            for row in rows:
                self.assertEqual(row["http_status"], 200)
                self.assertIs(row["passed"], True)
                self.assertIn(row["model"], VISIBLE)
                self.assertTrue(set(self.data["variableMeasured"]) <= row.keys())
                if row["probe"] in CONTROLS:
                    self.assertEqual(row["provider_route"], "openrouter")
                counts[row["endpoint"], row["probe"] in OUTPUT] += 1
        self.assertEqual(counts, {("jarbird", True): 8, ("jarbird", False): 12, ("openrouter", True): 8})
        self.assertEqual(re.findall(r"<td>(\d+)</td>", VISIBLE), "8 12 20 8 0 8 16 12 28".split())

    def test_notebook_reads_same_files(self):
        notebook = json.loads((ROOT / "notebooks/route_receipts.ipynb").read_bytes())
        code = "\n".join("".join(cell["source"]) for cell in notebook["cells"] if cell["cell_type"] == "code")
        self.assertIn(RAW, code)
        for name in FILES:
            self.assertIn(name, code)
        self.assertRegex(VISIBLE, rf"https://colab.research.google.com/github/{REPO}/blob/[a-f0-9]{{40}}/notebooks/route_receipts.ipynb")


if __name__ == "__main__":
    unittest.main()
