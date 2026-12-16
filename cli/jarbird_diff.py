#!/usr/bin/env python3
"""
1-command OpenRouter vs Jarbird side-by-side verifier.
Checks live catalogue pricing and, if OPENROUTER_API_KEY + JARBIRD_API_KEY
are set, runs an identical tool-call + reasoning + ZDR probe against both.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bench"))
import run_probe  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Jarbird vs OpenRouter live pricing and output parity.")
    parser.add_argument("--model", default="anthropic/claude-sonnet-5.5", help="Canonical OpenRouter model slug.")
    args = parser.parse_args()

    sightings, or_map = run_probe.fetch_sightings_and_or()
    snap = run_probe.parse_catalog_diff(sightings, or_map)
    match = next((m for m in snap["models"] if m["id"] == args.model), None)
    print(f"Snapshot prices_as_of: {snap['prices_as_of']} | markup_rate: {snap['markup_rate']}%")
    print(f"Birds: {snap['bird_counts']}")
    if match:
        print(
            f"{match['id']}: OpenRouter ${match['or_in_per_1m']:.4f}/${match['or_out_per_1m']:.4f} vs "
            f"Jarbird ${match['jb_in_per_1m']:.4f}/${match['jb_out_per_1m']:.4f} "
            f"(-{match['savings_pct']:.1f}% via {match['best_bird']})"
        )

    or_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    jb_key = os.environ.get("JARBIRD_API_KEY", "").strip()
    if not or_key or not jb_key:
        print("\nSet OPENROUTER_API_KEY and JARBIRD_API_KEY to also run live dual-endpoint fidelity probes.")
        return 0

    run_probe.LIVE_PROBE_MODELS = [args.model]
    results = run_probe.run_live_anti_spoofing_suite(or_key, jb_key)
    for r in results:
        print(
            f"  [{r['endpoint']:10s}] {r['probe']:28s} HTTP {r['http_status']} "
            f"{r['latency_ms']:6.1f}ms pass={r['passed']} cost={r.get('usage_cost')}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
