"""Audit local JarBird Chat Completions JSONL. No SDK, network or keys."""

import argparse
from collections import Counter
from decimal import Decimal, DecimalException, Inexact, localcontext
import json
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_fields(pairs):
    row = dict(pairs)
    require(len(row) == len(pairs), "duplicate JSON field")
    return row


def text(row, field):
    value = row.get(field)
    require(isinstance(value, str) and value.strip(), "missing " + field)
    return value.strip()


def amount(row, field):
    value = row.get(field)
    require(type(value) in (int, Decimal), "missing or invalid " + field)
    value = Decimal(value)
    require(value.is_finite() and value >= 0, "invalid " + field)
    return value


def tokens(usage, paired):
    prompt, completion, total = (
        usage.get(field) for field in ("prompt_tokens", "completion_tokens", "total_tokens")
    )
    require(all(type(x) is int and x >= 0 for x in (prompt, completion, total))
            and prompt > 0 and total == prompt + completion, "invalid token totals")
    details = usage.get("prompt_tokens_details") or {}
    output = usage.get("completion_tokens_details") or {}
    read, write = details.get("cached_tokens"), details.get("cache_write_tokens")
    reasoning = output.get("reasoning_tokens")
    for n in (read, write, reasoning):
        if paired or n is not None:
            require(type(n) is int and n >= 0, "missing or invalid token breakdown")
    require((read or 0) + (write or 0) <= prompt and (reasoning or 0) <= completion,
            "inconsistent token breakdown")
    return prompt, completion, read, write, reasoning


def receipt(row, seen, paired):
    require(row.get("error") is None, "job error")
    custom = text(row, "custom_id") if paired or "custom_id" in row else None
    if "response" in row:
        envelope = row["response"]
        require(envelope.get("status_code") == 200 and envelope.get("error") is None,
                "unsuccessful HTTP response")
        row = envelope["body"]
    require(row.get("error") is None, "API error")
    choices = row.get("choices")
    require(isinstance(choices, list) and choices and all(
        choice.get("error") is None and choice.get("finish_reason") in ("stop", "length", "tool_calls")
        for choice in choices), "missing or failed completion")
    rid, model, provider = (text(row, key) for key in ("id", "model", "provider"))
    require(rid not in seen, "duplicate response ID")
    seen.add(rid)
    usage = row.get("usage")
    require(isinstance(usage, dict), "missing usage")
    if paired or "is_byok" in usage:
        require(usage.get("is_byok") is False, "missing or unsupported BYOK status")
    return custom, provider, (model, *tokens(usage, paired)), amount(usage, "cost"), usage


def audit(jarbird, openrouter=None, expect=None):
    paired = openrouter is not None
    seen, ids, reference, providers = set(), set(), {}, Counter()
    billed = baseline = Decimal(0)
    prompt = completion = 0
    for source, path in (("OpenRouter", openrouter), ("JarBird", jarbird)):
        if path is None:
            continue
        with path.open("rb") as stream:
            for line, raw in enumerate(stream, 1):
                try:
                    row = json.loads(raw, parse_float=Decimal, object_pairs_hook=unique_fields)
                    key, provider, mix, charge, usage = receipt(row, seen, paired)
                    if source == "OpenRouter":
                        require(key not in reference, "duplicate custom_id")
                        reference[key] = mix, charge
                        continue
                    if key is not None:
                        require(key not in ids, "duplicate custom_id")
                        ids.add(key)
                    if paired:
                        require(key in reference, "missing OpenRouter match")
                        other_mix, price = reference.pop(key)
                        require(mix == other_mix, "model or token mix differs")
                    else:
                        price = amount(usage.get("cost_details") or {}, "baseline_cost")
                    providers[provider] += 1
                    prompt += mix[1]
                    completion += mix[2]
                    billed += charge
                    baseline += price
                except (ValueError, TypeError, KeyError, AttributeError, DecimalException) as error:
                    reason = str(error) if type(error) is ValueError else "invalid JSON or shape"
                    raise ValueError(f"{source} line {line}: {reason}") from None
    require(not reference, "unmatched OpenRouter rows")
    count = sum(providers.values())
    require(count > 0, "no receipts")
    require(expect is None or count == expect, "unexpected job size")
    return {
        "calls": count, "providers": dict(providers),
        "prompt_tokens": prompt, "completion_tokens": completion,
        "comparison": "matched OpenRouter charges" if paired else "same-response baseline",
        "billed_usd": str(billed), "comparison_usd": str(baseline),
        "difference_usd": str(baseline - billed),
        "lower_cost": billed < baseline,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jarbird", type=Path, nargs="?", help="Local JarBird JSONL file")
    parser.add_argument("--demo", action="store_true", help="Compare two bundled synthetic runs")
    parser.add_argument("--openrouter", type=Path, help="Pair by custom_id and exact token mix")
    parser.add_argument("--expect", type=int, help="Expected number of completed requests")
    args = parser.parse_args()
    if args.demo:
        if any(x is not None for x in (args.jarbird, args.openrouter, args.expect)):
            parser.error("Use --demo alone or supply your own files.")
        args.jarbird = Path(__file__).with_name("synthetic-jarbird.jsonl")
        args.openrouter = Path(__file__).with_name("synthetic-openrouter.jsonl")
        args.expect = 2
    elif args.jarbird is None:
        parser.error("Supply a JarBird JSONL file or use --demo.")
    try:
        with localcontext() as precision:
            precision.prec = 64
            precision.traps[Inexact] = True
            result = audit(args.jarbird, args.openrouter, args.expect)
    except ValueError as error:
        parser.exit(1, f"Audit failed: {error}\n")
    except (OSError, DecimalException, RecursionError):
        parser.exit(1, "Audit failed: cannot read or total receipts.\n")
    if args.demo:
        result["synthetic"] = True
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
