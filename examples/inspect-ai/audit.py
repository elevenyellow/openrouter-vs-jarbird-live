"""Audit one Inspect log or compare identical JarBird workloads locally."""

import argparse
from collections import Counter
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path

PREFIX = "openai-api/jarbird/"


def money(value):
    if type(value) not in (int, float):
        raise ValueError("Missing or invalid numeric amount")
    amount = Decimal(str(value))
    if not amount.is_finite() or amount < 0:
        raise ValueError("Invalid amount")
    return amount


def summarize(samples):
    billed = baseline = Decimal(0)
    routes, requests, skipped, scores = Counter(), Counter(), Counter(), Counter()
    seen = set()
    for sample in samples:
        if sample.error:
            raise ValueError("Sample failed")
        for event in sample.events:
            if event.event != "model":
                continue
            if not event.model.startswith(PREFIX):
                skipped["other_model_events"] += 1
                continue
            if event.cache == "read":
                skipped["inspect_cache_reads"] += 1
                continue
            if event.error or event.retries or not event.call:
                raise ValueError("Model call failed, retried or lacks raw data")
            response = event.call.response or {}
            receipt_id = response.get("id")
            if not isinstance(receipt_id, str) or not receipt_id or receipt_id in seen:
                raise ValueError("Missing or repeated response ID")
            seen.add(receipt_id)
            provider = response.get("provider")
            if not isinstance(provider, str) or not provider:
                raise ValueError("Missing provider")
            routes[provider] += 1
            usage = response.get("usage") or {}
            billed += money(usage.get("cost"))
            baseline += money((usage.get("cost_details") or {}).get("baseline_cost"))
            request = event.call.request.copy()
            # Inspect adds a unique correlation ID to each request.
            if request.get("extra_headers"):
                headers = request["extra_headers"].copy()
                headers.pop("x-irid", None)
                request["extra_headers"] = headers
            if not request.get("model") or not request.get("messages"):
                raise ValueError("Incomplete recorded request")
            # Keep a multiset of digests so sample order can change between runs.
            identity = [sample.id, sample.target, event.model, request]
            requests[sha256(json.dumps(identity, sort_keys=True).encode()).digest()] += 1

        score = (sample.scores or {}).get("match")
        if score and score.value in ("C", "I"):
            scores[score.value] += 1

    if not seen:
        raise ValueError("No fresh JarBird receipts")
    report = {
        "receipts": len(seen),
        "providers": dict(routes),
        "multiple_providers": len(routes) > 1,
        "billed_usd": format(billed, "f"),
        "baseline_usd": format(baseline, "f"),
        "skipped": dict(skipped),
    }
    if scores:
        report["sample_matches"] = {"correct": scores["C"], "scored": scores.total()}
    return report, requests, seen


def compare(first, second):
    before, requests, ids = first
    after, repeat, other_ids = second
    if before["skipped"] or after["skipped"] or requests != repeat or ids & other_ids:
        raise ValueError("Need identical workloads with distinct fresh calls and no skipped events")
    delta = Decimal(after["billed_usd"]) - Decimal(before["billed_usd"])
    return {
        "first": before, "second": after,
        "change_usd": format(delta, "f"),
        "provider_counts_changed": before["providers"] != after["providers"],
    }


def audit(path):
    from inspect_ai.log import read_eval_log_samples

    if not path.is_file() or path.suffix != ".eval":
        raise ValueError("Expected one local .eval file")
    return summarize(read_eval_log_samples(path, all_samples_required=True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path, nargs="?")
    args = parser.parse_args()
    try:
        first = audit(args.first)
        result = compare(first, audit(args.second)) if args.second else first[0]
        print(json.dumps(result, indent=2, sort_keys=True))
    except (ValueError, RuntimeError, IndexError, AttributeError, TypeError) as error:
        parser.exit(1, f"Cannot verify complete, comparable receipts ({type(error).__name__}). Check logs and dashboard.\n")
