"""Reprice redacted OpenRouter Chat Completions usage from stdin, offline."""
import argparse
from decimal import Decimal
import json
from pathlib import Path
import sys

if __package__:
    from . import reprice
else:
    import reprice


DEMO = Path(__file__).with_name("example-usage.jsonl")
USAGE = {"prompt_tokens", "completion_tokens", "total_tokens", "cost",
         "is_byok", "prompt_tokens_details"}


def unique(pairs):
    fields = dict(pairs)
    reprice.require(len(fields) == len(pairs), "Duplicate JSON field.")
    return fields


def invalid_number(_):
    raise reprice.Invalid("Expected a finite JSON number.")


def tokens(value):
    reprice.require(type(value) is int and 0 <= value < 100_000_000,
                    "Use whole nonnegative token counts.")
    return value


def convert(data, models, confirmed):
    require = reprice.require
    require(type(data) is dict and data.keys() == {"model", "usage"},
            "Keep only model and redacted usage. See example-usage.jsonl.")
    name, usage = data["model"], data["usage"]
    require(type(name) is str and name in models, "Use a standard model ID from rates.json.")
    require(type(usage) is dict and USAGE <= usage.keys() <= USAGE | {"completion_tokens_details"},
            "Expected the usage fields in example-usage.jsonl.")
    require(usage["is_byok"] is False, "Only explicitly non-BYOK calls are supported.")
    prompt, output = tokens(usage["prompt_tokens"]), tokens(usage["completion_tokens"])
    require(tokens(usage["total_tokens"]) == prompt + output, "Token totals disagree.")
    details = usage["prompt_tokens_details"]
    require(type(details) is dict and details.keys() == {"cached_tokens", "cache_write_tokens"},
            "Supply both cache counts. Unknown counts cannot be priced.")
    reads, writes = tokens(details["cached_tokens"]), tokens(details["cache_write_tokens"])
    require(not writes or (name.startswith("anthropic/") and confirmed),
            "Writes require verified Anthropic five-minute pricing and --confirmed-5m.")
    if "completion_tokens_details" in usage:
        details = usage["completion_tokens_details"]
        require(type(details) is dict and details.keys() == {"reasoning_tokens"}
                and tokens(details["reasoning_tokens"]) <= output,
                "Expected reasoning tokens already included in completion tokens.")
    cost = usage["cost"]
    require(type(cost) in (int, Decimal), "Expected a numeric charge.")
    cost = Decimal(cost)
    require(not cost.is_signed() and -28 <= cost.as_tuple().exponent <= 11 and cost.adjusted() < 12,
            "Expected a nonnegative charge with up to 28 decimal places.")
    return name, prompt, output, format(cost, "f"), reads, writes


def csv_lines(source, models, confirmed):
    # Only exact IDs validated by load_rates() and numeric fields reach the CSV reader.
    yield ",".join(reprice.FIELDS) + "\n"
    line_number = 0
    while line := source.readline(4097):
        line_number += 1
        try:
            reprice.require(len(line) <= 4096, "Expected at most 4096 bytes.")
            data = json.loads(line.decode("utf-8"), parse_float=Decimal,
                              parse_constant=invalid_number, object_pairs_hook=unique)
            values = convert(data, models, confirmed)
            yield ",".join(map(str, values)) + "\n"
        except reprice.Invalid as error:
            raise reprice.Invalid(f"Line {line_number}: {error}") from None
        except (ValueError, ArithmeticError, RecursionError):
            raise reprice.Invalid(f"Line {line_number}: invalid UTF-8 or JSON.") from None


class Parser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, "Invalid arguments. Use --help. Supply redacted records only on stdin.\n")


def main():
    parser = Parser(description=__doc__, allow_abbrev=False)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--demo", action="store_true", help="Use the two synthetic records")
    group.add_argument("--expect", type=int, help="Required number of completed requests on stdin")
    parser.add_argument("--confirmed-5m", action="store_true",
                        help="I verified all writes were billed at Anthropic's five-minute rate")
    args = parser.parse_args()
    if (args.demo and args.confirmed_5m) or (not args.demo and args.expect < 1):
        parser.error("Invalid combination.")
    try:
        snapshot = reprice.load_rates()

        def compare(source):
            lines = csv_lines(source, snapshot["models"], args.demo or args.confirmed_5m)
            return reprice.evaluate(lines, snapshot, 2 if args.demo else args.expect)

        if args.demo:
            with DEMO.open("rb") as source:
                result = compare(source)
        else:
            result = compare(sys.stdin.buffer)
    except reprice.Invalid as error:
        parser.exit(2, f"{error}\n")
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError, RecursionError):
        parser.exit(2, "Cannot read redacted input or price snapshot.\n")

    rows, recorded, modeled, difference, _ = result
    if args.demo:
        print("Synthetic calls with invented charges")
    print(f"{rows} requests | snapshot {snapshot['prices_as_of']} | identical cache usage assumed")
    print(f"Recorded                     USD {recorded:.10f}")
    print(f"Fixed-route estimate         USD {modeled:.10f}")
    signed = format(difference, "+f" if difference and difference.copy_abs() < Decimal("1e-10") else "+.10f")
    print(f"Estimate minus recorded      USD {signed}")
    print("Positive means the estimate costs more. Actual routes and cache hits can differ.")


if __name__ == "__main__":
    main()
