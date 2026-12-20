"""Regression checks for the published price tables and workload calculator."""
import html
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

    def test_example_request_stays_public_and_synthetic_after_a_refresh(self):
        self.feed["prices_as_of"] = "2026-12-20T00:00:00Z"
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        root = run_probe.ROOT
        template = "openrouter-example.yml"
        form = (root / ".github/ISSUE_TEMPLATE" / template).read_text(encoding="utf-8")
        self.assertEqual(form.count("  - type: dropdown"), 3)
        self.assertEqual(form.count("required: true"), 3)
        self.assertNotIn("type: textarea", form)
        self.assertNotIn("type: input", form)
        self.assertIn("This issue will be public.", form)
        self.assertIn("Record the request only", form)
        self.assertIn("        - Promptfoo", form)
        self.assertIn("        - Another client", form)
        chooser = (root / ".github/ISSUE_TEMPLATE/config.yml").read_text(encoding="utf-8")
        self.assertIn("blank_issues_enabled: true", chooser)
        url = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/issues/new?template=" + template
        for doc in (run_probe.render_readme(snap, None), run_probe.render_html(snap, None),
                    (root / "README.md").read_text(), (root / "site/index.html").read_text()):
            self.assertEqual(doc.count(url), 1)
            self.assertIn("leave out keys, prompts and receipts", doc.split(url)[1][:250])

    def test_developer_links_and_signup_sources_survive_a_price_refresh(self):
        self.feed["prices_as_of"] = "2026-12-20T00:00:00Z"
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        readme = run_probe.render_readme(snap, None)
        page = run_probe.render_html(snap, None)
        repo = "https://github.com/elevenyellow/openrouter-vs-jarbird-live"
        kit = repo + "/releases/tag/developer-kit-2026-12-20"
        self.assertIn(f"]({kit})", readme.split("flagships-video", 1)[0])
        self.assertIn(f'href="{kit}"', page)
        notebook = (
            "https://jupyter.org/try-jupyter/lab/?fromURL=https://raw.githubusercontent.com/"
            "elevenyellow/openrouter-vs-jarbird-live/09d8259cb796240ee3fb11d62815276bef8eeb4f/"
            "notebooks/compare_openrouter_charges.ipynb"
        )
        releases = (
            ("Node.js 22.14+ CLI for saved SSE responses", "stream-receipt-v0.1.0"),
            ("Python 3.10+ tools for JSONL receipts and CSV estimates", "receipts-v0.1.0"),
        )
        for doc in (readme, (run_probe.ROOT / "README.md").read_text(encoding="utf-8")):
            visible = doc.partition("## Run locally without a key")[2].partition("<details>")[0]
            self.assertEqual(doc.count(f"]({notebook})"), 1)
            self.assertIn(f"]({notebook})", visible)
            self.assertIn("Python (Pyodide)", visible)
            self.assertIn("Run All Cells", visible)
            self.assertIn("Use synthetic data only.", visible)
            for label, tag in releases:
                url = f"{repo}/releases/tag/{tag}"
                self.assertIn(f"[{label}]({url})", visible)
                self.assertEqual(doc.count(url), 1)
        self.assertIn("https://elevenyellow.github.io/openrouter-vs-jarbird-live/#receipt-generator", readme)
        self.assertEqual(page.count('id="receipt-generator"'), 1)
        self.assertIn("](https://elevenyellow.github.io/openrouter-vs-jarbird-live/cache.html)", readme)
        self.assertIn('href="./cache.html"', page)
        root = run_probe.ROOT
        index = (root / "site/index.html").read_text(encoding="utf-8")
        self.assertTrue((root / "cli/install.md").is_file())
        install = f'href="{repo}/blob/main/cli/install.md"'
        for doc in (page, index):
            self.assertIn(install, doc.partition("<details>")[0])
            self.assertEqual(doc.count(install), 1)
        for path, medium, campaign in (("docs/openrouter-migration", "guide", "d3migrate"),
                                       ("pricing/prompt-caching", "calculator", "d3cache")):
            target = f"https://jarbird.com/{path}/?utm_source=gh_pages&utm_medium={medium}&utm_campaign={campaign}"
            for doc in (readme, (root / "README.md").read_text(), (root / "cli/README.md").read_text()):
                self.assertEqual(doc.count(f"]({target})"), 1)
            for doc in (page, index, (root / "site/cache.html").read_text()):
                self.assertEqual(doc.count(f'href="{html.escape(target)}"'), 1)
        self.assertIn("](./examples/litellm/)", readme)
        self.assertIn(f'href="{repo}/tree/main/examples/litellm"', page)
        tags = "utm_source=gh_pages&amp;utm_medium={}&amp;utm_campaign={}"
        for medium, campaign in (("showcase", "wave6"), ("calculator", "d3estimate"), ("cli", "d3replay")):
            href = "https://jarbird.com/app/signup?" + tags.format(medium, campaign)
            self.assertEqual(page.count(f'href="{href}"'), 1)
        docs = "https://jarbird.com/docs/?" + tags.format("calculator", "d3estimate")
        self.assertIn(f'href="{docs}#get-a-key"', page)
        mix = "https://jarbird.com/pricing/?" + tags.format("calculator", "d3estimate") + "#calculator"
        for doc in (page, index):
            intro = doc.split('id="receipt-generator"', 1)[1].split('class="receipt-grid"', 1)[0]
            self.assertIn("four input tokens per output token", intro)
            self.assertIn(f'href="{mix}"', intro)
            self.assertEqual(doc.count(mix), 1)

    def test_price_gaps_are_dated_and_can_disappear(self):
        when = "2026-07-31T08:44:00Z"
        self.feed["prices_as_of"] = when
        self.add("example", self.rates(0.3, 1.5))
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        readme, page = run_probe.render_readme(snap, None), run_probe.render_html(snap, None)
        chart = run_probe.build_spread_svg(snap)
        for text in (readme, page, chart):
            self.assertIn(when, text)
            self.assertIn("85.0%", text)
            self.assertNotIn("Live Spot", text)
            self.assertNotIn("% off", text)
        for text in (readme, page):
            self.assertIn("create a key in the dashboard", text)
            self.assertIn("full OpenRouter list price", text)
        self.assertIn("./verify.sh --model openai/gpt-6-luna --calls 1`", readme)
        self.assertIn('href="#cli-auditor"', page)
        self.assertIn('id="cli-auditor"', page)
        self.assertEqual(page.count(f'<time datetime="{when}">31 Jul 2026, 08:44 UTC</time>'), 5)
        self.assertEqual(page.count('<th scope="col"'), 8)
        self.assertIn('<th scope="row" role="rowheader"><code>data/test</code></th>', page)
        for label in ("OpenRouter", "Jarbird", "Input gap"):
            self.assertIn(f'aria-hidden="true">{label}</span>', page)
        self.assertNotIn("card-unhinged-cctv.png", readme)
        self.assertNotIn("wave5-video", page)
        self.assertNotIn("Public Gist", page)
        self.assertIn('id="wave9-video"', page)
        self.model["birds"].clear()
        refreshed = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        self.assertEqual(refreshed["models"][0]["savings_pct"], 0)
        self.assertNotIn("85.0%", run_probe.render_readme(refreshed, None))

    def test_every_price_and_probe_table_has_its_own_focusable_scroll_region(self):
        self.feed["prices_as_of"] = "2026-12-20T00:00:00Z"
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        probe = dict(timestamp="2026-12-20T00:24:18Z", probe="tool_call_fidelity", model="demo",
                     endpoint="jarbird", http_status=200, passed=True, latency_ms=1)
        for rows, expected in ((None, 3), ([probe], 4)):
            page = run_probe.render_html(snap, rows)
            self.assertEqual(page.count("<table>"), expected)
            self.assertEqual(page.count('class="table-scroll" role="region" aria-label="'), expected)
            self.assertEqual(page.count('tabindex="0"><table>'), expected)

    def test_local_checks_are_visible_before_and_after_a_refresh(self):
        self.feed["prices_as_of"] = "2026-12-20T00:00:00Z"
        snap = run_probe.parse_catalog_diff(self.feed, {"data/test": self.reference})
        root = run_probe.ROOT
        examples = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples"
        readmes = (run_probe.render_readme(snap, None), (root / "README.md").read_text())
        pages = (run_probe.render_html(snap, None), (root / "site/index.html").read_text())
        stream = "https://elevenyellow.github.io/openrouter-vs-jarbird-live/stream-receipt.html"
        self.assertTrue((root / "site/stream-receipt.html").is_file())
        self.assertEqual((root / "site/sitemap.xml").read_text().count(stream), 1)
        for doc in readmes:
            self.assertEqual(doc.partition("<details>")[0].count(stream), 1)
        for doc in pages:
            self.assertEqual(doc.partition("<details>")[0].count('href="./stream-receipt.html"'), 1)
            self.assertEqual(doc.count('href="./receipt-dataset.html"'), 1)
            self.assertIn("CSV and JSONL downloads, method and audit notebook", doc)
        for path in ("openrouter-csv", "litellm/migration", "vercel-ai-sdk/streaming", "session-input"):
            self.assertTrue((root / "examples" / path / "README.md").is_file())
            for doc in readmes:
                self.assertIn(f"](./examples/{path}/)", doc.partition("<details>")[0])
            for doc in pages:
                self.assertIn(f'href="{examples}/{path}"', doc.partition("<details>")[0])

        title = "Record OpenAI Python costs without saving generated text"
        guide = "examples/receipt-audit/README.md"
        self.assertIn("## " + title, (root / guide).read_text())
        for doc in readmes:
            intro = doc.partition("<details>")[0]
            self.assertIn("OpenAI Python", intro)
            self.assertIn("](./examples/receipt-audit/)", intro)
            self.assertIn("](./cli/install.md)", intro)
            self.assertIn("](./npm/)", intro)
        self.assertTrue((root / "npm/README.md").is_file())

        self.assertTrue((root / "examples/pi/README.md").is_file())
        for doc in readmes:
            self.assertEqual(doc.count("](./examples/pi/)"), 1)

        for item in ("README.md", "jarbird.example.yaml", "fixture.mjs", "replay.mjs"):
            self.assertTrue((root / "examples/promptfoo" / item).is_file())
        for doc in readmes:
            self.assertEqual(doc.count("](./examples/promptfoo/)"), 1)
        for doc in pages:
            self.assertEqual(doc.count(f'href="{examples}/promptfoo"'), 1)

        for guide in ("model-discovery", "postman"):
            self.assertTrue((root / "examples" / guide / "README.md").is_file())
            for doc in readmes:
                self.assertIn(f"](./examples/{guide}/)", doc)
            for doc in pages:
                self.assertIn(f'href="{examples}/{guide}"', doc)
        for doc in (*readmes, *pages):
            self.assertIn("<summary>Postman, OpenAPI and more SDK checks</summary>", doc)
        for asset in ("catalog.openapi.json", "catalog.postman_collection.json"):
            self.assertTrue((root / "site" / asset).is_file())
            for doc in readmes:
                self.assertIn(f"](./site/{asset})", doc)
            for doc in pages:
                self.assertIn(f'href="./{asset}"', doc)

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
