#!/usr/bin/env python3
"""Price a repeated text workload from public catalogues. Inference is opt-in."""

from __future__ import annotations

import argparse
import datetime as dt
from decimal import Decimal, InvalidOperation, localcontext
import json
import os
from pathlib import Path
import sys
from urllib.error import URLError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bench"))
import run_probe  # noqa: E402


def snapshot(model):
    sightings, openrouter = run_probe.fetch_sightings_and_or()
    matches = [m for m in sightings["models"] if m.get("id") == model]
    if len(matches) != 1 or not openrouter.get(model):
        raise ValueError("Expected a unique Jarbird model and an independent OpenRouter price.")
    return {"fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "prices_as_of": sightings["prices_as_of"], "model": matches[0],
            "openrouter": openrouter[model]}


def rate(pricing, field):
    value = Decimal(str(pricing[field]))
    if not value.is_finite() or value < 0 or value > 1:
        raise ValueError(f"Unsupported USD per-token rate for {field}")
    return value


def compare(data, prompt, cached, output, calls):
    """An illustrative one-route scenario. Cached tokens are part of the prompt."""
    if not (0 <= cached <= prompt and min(prompt, output, calls) > 0
            and max(prompt, output, calls) <= 10**9):
        raise ValueError("Use positive counts up to 1 billion and 0 <= cached <= input.")
    model, reference = data["model"], data["openrouter"]
    if model["id"].endswith(":batch"):
        raise ValueError("Use a synchronous chat model, not a batch SKU.")
    mix = {"prompt": prompt - cached, "completion": output}
    if cached:
        mix["input_cache_read"] = cached

    def check_base(price):
        for item in price.get("overrides", []):
            if prompt >= int(item["min_prompt_tokens"]):
                raise ValueError("Input reaches a pricing tier. Compare shorter prompts.")
        if any(k in price and rate(price, k) for k in ("request", "internal_reasoning", "reasoning")):
            raise ValueError("Additional request or reasoning charges are unsupported.")

    check_base(reference)
    check_base(model["list_pricing"])
    if any(rate(reference, k) != rate(model["list_pricing"], k) for k in mix):
        raise ValueError("Public lists disagree on this token mix. Refresh both catalogues.")

    def cost(price):
        check_base(price)
        return calls * sum(rate(price, k) * n for k, n in mix.items())

    with localcontext() as ctx:
        ctx.prec = 64
        base = cost(reference)
        offers = [(base, "OpenRouter list")]
        for bird in model["birds"]:
            if bird["status"] != "admitted" or not bird.get("pricing"):
                continue
            if cached and bird["pricing"].get("input_cache_read") is None:
                continue
            offers.append((cost(bird["pricing"]), bird["name"]))
        best, name = min(offers, key=lambda pair: pair[0])
        return base, best, name


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--model", help="Canonical ID. Defaults to anthropic/claude-sonnet-5.5.")
    parser.add_argument("--input", type=int, default=2000, help="Input tokens per call, including cache reads.")
    parser.add_argument("--cached", type=int, default=0, help="Assumed cache-read tokens per call on both sides.")
    parser.add_argument("--output", type=int, default=500, help="Billable output tokens per call.")
    parser.add_argument("--calls", type=int, default=1000, help="Number of equal-sized calls to model.")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--save", type=Path, help="Write this model's public rates to a new JSON file.")
    source.add_argument("--replay", type=Path, help="Quote offline from a saved public rate file.")
    parser.add_argument("--run-live", action="store_true",
                        help="Also send the separate PAID 8-request synthetic probe suite using both API keys.")
    args = parser.parse_args(argv)
    if args.replay and args.run_live:
        parser.error("--replay is offline and cannot be combined with --run-live")
    try:
        if args.replay:
            data = json.loads(args.replay.read_text(encoding="utf-8"))
        else:
            data = snapshot(args.model or "anthropic/claude-sonnet-5.5")
        model = data["model"]["id"]
        if args.model and model != args.model:
            raise ValueError("Snapshot model mismatch.")
        base, best, name = compare(data, args.input, args.cached, args.output, args.calls)
        if args.save:
            with args.save.open("x", encoding="utf-8") as out:
                json.dump(data, out, indent=2, sort_keys=True)
                out.write("\n")
    except (ValueError, OSError, KeyError, InvalidOperation, TypeError, RuntimeError, URLError) as exc:
        parser.error(str(exc))

    print(f"{model} | Jarbird prices as of {data['prices_as_of']} | fetched {data['fetched_at']}")
    print(f"{args.calls:,} calls × {args.input:,} input ({args.cached:,} cached) + {args.output:,} output")
    print(f"OpenRouter list ${base:,.8f} | lowest comparable scenario ${best:,.8f} ({name})")
    print(f"Estimated difference ${base - best:,.8f}. Actual routing, cache hits and bills can differ.")
    print("Text only. Excludes cache writes, tools, long-context tiers and fees. No model capacity check.")
    print("Ordinary relays may see and log prompts and responses. Use public samples only.")
    if not args.run_live:
        print("No prompts sent. Compare your next receipt at https://jarbird.com/docs/#response")
        return 0
    or_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    jb_key = os.environ.get("JARBIRD_API_KEY", "").strip()
    if not or_key or not jb_key:
        parser.error("--run-live requires both OPENROUTER_API_KEY and JARBIRD_API_KEY")
    run_probe.LIVE_PROBE_MODELS = [model]
    print("Cache, ZDR and secret-routing probes check HTTP status only.")
    results = run_probe.run_live_anti_spoofing_suite(or_key, jb_key)
    for r in results:
        print(f"{r['endpoint']} {r['probe']} HTTP {r['http_status']} pass={r['passed']} cost={r.get('usage_cost')}")
    return 0 if len(results) == 8 and all(r["passed"] for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
