"""Structure, schema, and embedded-JS tests for the n8n JarBird workflow template."""

from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

WORKFLOW_PATH = Path(__file__).with_name("cost-capped-claude-router.json")


class N8nWorkflowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.raw = WORKFLOW_PATH.read_text(encoding="utf-8")
        cls.wf = json.loads(cls.raw)

    def test_valid_n8n_top_level_structure(self) -> None:
        for key in ("name", "nodes", "connections", "active", "settings", "versionId", "meta"):
            self.assertIn(key, self.wf)
        self.assertIsInstance(self.wf["nodes"], list)
        self.assertGreaterEqual(len(self.wf["nodes"]), 8)
        self.assertEqual(self.wf["settings"].get("executionOrder"), "v1")

    def test_nodes_have_unique_ids_names_and_valid_connections(self) -> None:
        ids = set()
        names = set()
        for node in self.wf["nodes"]:
            for field in ("id", "name", "type", "typeVersion", "position", "parameters"):
                self.assertIn(field, node)
            self.assertNotIn(node["id"], ids, f"Duplicate node id: {node['id']}")
            self.assertNotIn(node["name"], names, f"Duplicate node name: {node['name']}")
            ids.add(node["id"])
            names.add(node["name"])
            self.assertEqual(len(node["position"]), 2)

        for src, outputs in self.wf["connections"].items():
            self.assertIn(src, names, f"Connection source missing from nodes: {src}")
            for branch in outputs.get("main", []):
                for edge in branch:
                    self.assertIn(edge["node"], names, f"Connection target missing: {edge['node']}")

    def test_http_nodes_target_jarbird_with_zdr_split_and_no_hardcoded_keys(self) -> None:
        self.assertNotRegex(self.raw, r"jb_[a-zA-Z0-9]{16,}")
        self.assertNotRegex(self.raw, r"sk-or-v1-[a-zA-Z0-9]+")

        http_nodes = [n for n in self.wf["nodes"] if n["type"] == "n8n-nodes-base.httpRequest"]
        self.assertEqual(len(http_nodes), 2)

        by_name = {n["name"]: n for n in http_nodes}
        zdr_node = by_name["Claude Sonnet via JarBird (ZDR List)"]
        spot_node = by_name["Claude Sonnet via JarBird (Spot Relay)"]

        for node in (zdr_node, spot_node):
            self.assertEqual(node["parameters"]["url"], "https://jarbird.com/api/v1/chat/completions")
            self.assertEqual(node["parameters"]["method"], "POST")
            headers = {h["name"]: h["value"] for h in node["parameters"]["headerParameters"]["parameters"]}
            self.assertIn("$env.JARBIRD_API_KEY", headers["Authorization"])

        self.assertIn("zdr: true", zdr_node["parameters"]["jsonBody"])
        self.assertNotIn("zdr: true", spot_node["parameters"]["jsonBody"])

    def test_embedded_classifier_and_receipt_js_execute_cleanly_in_node(self) -> None:
        by_name = {n["name"]: n for n in self.wf["nodes"]}
        classifier_js = by_name["Classify PII & Routing Lane"]["parameters"]["jsCode"]
        receipt_js = by_name["Extract Triage & Cost Receipt"]["parameters"]["jsCode"]

        driver = f"""
        function runClassifier(body) {{
          const $input = {{ first: () => ({{ json: {{ body }} }}) }};
          return (function() {{ {classifier_js} }})();
        }}
        function runReceipt(ticket, response, cap) {{
          const $input = {{ first: () => ({{ json: response }}) }};
          const $env = {{ TICKET_COST_CAP_USD: String(cap) }};
          const $ = () => ({{ first: () => ({{ json: ticket }}) }});
          return (function() {{ {receipt_js} }})();
        }}

        const pub = runClassifier({{ ticket_id: "T-1", subject: "Theme", body: "Add dark mode" }})[0].json;
        const pii = runClassifier({{ ticket_id: "T-2", subject: "Bill", body: "Email me at a@example.com" }})[0].json;
        const recOk = runReceipt(pub, {{ choices: [{{ message: {{ content: "ok" }} }}], usage: {{ cost: 0.002, cost_details: {{ baseline_cost: 0.004 }} }} }}, 0.01)[0].json;
        const recOver = runReceipt(pii, {{ choices: [{{ message: {{ content: "ok" }} }}], usage: {{ cost: 0.05, cost_details: {{ baseline_cost: 0.05 }} }} }}, 0.01)[0].json;
        console.log(JSON.stringify({{ pub, pii, recOk, recOver }}));
        """
        proc = subprocess.run(["node", "-e", driver], capture_output=True, text=True, check=True)
        out = json.loads(proc.stdout)

        self.assertFalse(out["pub"]["requires_zdr"])
        self.assertEqual(out["pub"]["routing_lane"], "discount_relay")
        self.assertTrue(out["pii"]["requires_zdr"])
        self.assertEqual(out["pii"]["routing_lane"], "zdr_list")
        self.assertIn("email", out["pii"]["pii_signals"])

        self.assertFalse(out["recOk"]["receipt"]["cost_cap_exceeded"])
        self.assertAlmostEqual(out["recOk"]["receipt"]["delta_vs_list_usd"], 0.002)
        self.assertTrue(out["recOver"]["receipt"]["cost_cap_exceeded"])


if __name__ == "__main__":
    unittest.main()
