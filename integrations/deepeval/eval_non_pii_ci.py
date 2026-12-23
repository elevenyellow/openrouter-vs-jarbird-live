#!/usr/bin/env python3
"""Example non-PII CI evaluation script using JarBirdDeepEvalModel."""

from __future__ import annotations

import argparse
import json
import os
import sys

from jarbird_deepeval_model import JarBirdDeepEvalModel

PUBLIC_NON_PII_CASES = [
    {
        "id": "http-status-404",
        "prompt": "Reply with only the single word PASS if HTTP 404 means Not Found, else FAIL.",
        "expected": "PASS",
    },
    {
        "id": "json-valid-check",
        "prompt": 'Reply with only the single word PASS if {"ok": true} is valid JSON, else FAIL.',
        "expected": "PASS",
    },
]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run a non-PII DeepEval-style CI check on JarBird.")
    parser.add_argument("--model", default="anthropic/claude-sonnet-5.5")
    parser.add_argument("--dry-run", action="store_true", help="Print resolved config without sending requests.")
    args = parser.parse_args(argv)

    judge = JarBirdDeepEvalModel(model=args.model)
    if args.dry_run:
        summary = {
            "mode": "dry_run",
            "base_url": judge.base_url,
            "model": judge.model,
            "zdr": judge.zdr,
            "cases": len(PUBLIC_NON_PII_CASES),
            "note": "No prompts sent. Supply JARBIRD_API_KEY and omit --dry-run for a billable CI check.",
        }
        print(json.dumps(summary, indent=2))
        return 0

    failures = 0
    for case in PUBLIC_NON_PII_CASES:
        reply = judge.generate(case["prompt"]).strip()
        ok = reply == case["expected"]
        print(f"[{case['id']}] expected={case['expected']} got={reply!r} pass={ok}")
        if not ok:
            failures += 1

    r = judge.receipt
    print(
        f"Receipt: calls={r.calls} reported_cost_calls={r.reported_cost_calls} "
        f"billed_usd=${r.billed_usd:.6f} baseline_usd=${r.baseline_usd:.6f} zdr={r.zdr_enabled}"
    )
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
