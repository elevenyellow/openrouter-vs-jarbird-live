"""Compare a redacted text workload with a dated price snapshot, offline."""
import argparse
import csv
from datetime import datetime
from decimal import Decimal, Inexact, localcontext
import json
from pathlib import Path
import re


SNAPSHOT = Path(__file__).with_name("rates.json")
FIELDS = ("model", "prompt_tokens", "completion_tokens", "recorded_usd", "cached_tokens", "cache_write_tokens_5m")


class Invalid(ValueError):
    """Fixed diagnostic safe to print without input data."""


def require(ok, message):
    if not ok:
        raise Invalid(message)


def amount(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]{1,12}(?:[.][0-9]{1,28})?", value),
            "Use nonnegative USD amounts in plain decimal notation.")
    return Decimal(value)


def count(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]{1,8}", value),
            "Token counts must be nonnegative integers. Unknown counts cannot be priced.")
    return int(value)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate field in the rate snapshot.")
    return obj


def load_rates(path=SNAPSHOT):
    data = json.loads(path.read_bytes(), object_pairs_hook=unique)
    datetime.strptime(data["prices_as_of"], "%Y-%m-%dT%H:%M:%SZ")
    models = data["models"]
    require(isinstance(models, dict) and models, "Empty snapshot.")
    for name, model in models.items():
        require(re.fullmatch(r"(?:anthropic|openai)/[a-z0-9.-]+", name), "Invalid model ID in snapshot.")
        for key in ("context", "output", "first_excluded_prompt"):
            require(type(model[key]) is int and model[key] > 0, "Invalid token limit in snapshot.")
        offers = model["offers"]
        require(isinstance(offers, dict) and "list" in offers, "Missing list price in snapshot.")
        for route, vector in offers.items():
            require(re.fullmatch("[a-z]+", route) and isinstance(vector, list) and len(vector) == 4,
                    "Expected a complete rate vector for every route.")
            offers[route] = tuple(map(amount, vector))
            require(min(offers[route]) > 0, "Every captured token rate must be positive.")
    return data


def token_mix(row, model):
    prompt = count(row["prompt_tokens"])
    output = count(row["completion_tokens"])
    reads = count(row["cached_tokens"])
    writes = count(row["cache_write_tokens_5m"])
    require(prompt > 0 and reads + writes <= prompt, "Input must include cache reads and writes.")
    require(not (reads or writes) or prompt >= 512, "Cached input requires at least 512 total prompt tokens.")
    require(prompt < model["first_excluded_prompt"], "Prompt reaches a tier or exceeds context.")
    require(prompt + output <= model["context"] and output <= model["output"],
            "Token counts exceed the captured model limits.")
    return prompt - reads - writes, output, reads, writes


def evaluate(stream, snapshot, expected=None):
    reader = csv.DictReader(stream, strict=True)
    fields = reader.fieldnames or []
    require(len(fields) == len(FIELDS) and set(fields) == set(FIELDS),
            "Map the CSV to exactly these columns: " + ",".join(FIELDS))
    with localcontext() as ctx:
        ctx.prec = 80
        ctx.traps[Inexact] = True
        totals = {}
        recorded = Decimal(0)
        rows = 0
        for rows, row in enumerate(reader, 1):
            try:
                require(None not in row and None not in row.values(), "Unexpected column count.")
                model = snapshot["models"].get(row["model"])
                require(model is not None, "Use an exact standard model ID from rates.json.")
                mix = token_mix(row, model)
                recorded += amount(row["recorded_usd"])
                costs = totals.setdefault(row["model"], {})
                for route, vector in model["offers"].items():
                    price = sum(n * p for n, p in zip(mix, vector, strict=True))
                    costs[route] = costs.get(route, Decimal(0)) + price
            except Invalid as error:
                raise Invalid(f"Data row {rows}: {error}") from None
        require(rows, "No requests found.")
        require(expected is None or expected == rows, "Unexpected row count. Check completeness.")
        # One route must cover all rows of a model. Prefer the list scenario on an exact tie.
        chosen = {name: min(costs, key=lambda r: (costs[r], r != "list", r))
                  for name, costs in totals.items()}
        modeled = sum(totals[name][route] for name, route in chosen.items())
        return rows, recorded, modeled, modeled - recorded, chosen


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("usage", type=Path, nargs="?", help="Redacted six-column CSV, one text request per row")
    parser.add_argument("--demo", action="store_true", help="Reprice two bundled synthetic calls")
    parser.add_argument("--expect", type=int, help="Refuse totals unless this many rows are present")
    args = parser.parse_args()
    if args.demo:
        if args.usage is not None or args.expect is not None:
            parser.error("Use --demo alone or supply your own CSV.")
        args.usage = Path(__file__).with_name("example.csv")
        args.expect = 2
    elif args.usage is None:
        parser.error("Supply a CSV file or use --demo.")
    try:
        snapshot = load_rates()
        with args.usage.open(encoding="utf-8-sig", newline="") as source:
            rows, recorded, modeled, difference, chosen = evaluate(source, snapshot, args.expect)
    except Invalid as error:
        parser.error(str(error))
    except (OSError, csv.Error, ValueError, TypeError, KeyError, ArithmeticError, RecursionError):
        parser.error("Cannot read input or snapshot. Check CSV structure and rates.json.")
    if args.demo:
        print("Synthetic CSV example with invented charges")
    print(f"{rows} requests | snapshot {snapshot['prices_as_of']} | identical cache usage assumed")
    for name, route in sorted(chosen.items()):
        print(f"  {name}: {route}")
    print(f"Recorded (CSV)                USD {recorded:.10f}")
    print(f"Fixed-route estimate          USD {modeled:.10f}")
    signed = format(difference, "+f" if difference and abs(difference) < Decimal("1e-10") else "+.10f")
    print(f"Estimate minus recorded       USD {signed}")
    print("Positive means the estimate costs more. Actual routes and cache hits can differ.")


if __name__ == "__main__":
    main()
