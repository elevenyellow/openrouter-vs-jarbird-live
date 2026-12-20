"""Summarize one ordered agent session from projected usage counts on stdin."""
import json
from pathlib import Path
import sys


def require(condition):
    if not condition:
        raise ValueError


def unique(pairs):
    result = dict(pairs)
    require(len(pairs) == len(result))
    return result


def counts(line, field):
    require(len(line) <= 4096)
    row = json.loads(line.decode("utf-8"), object_pairs_hook=unique)
    require(type(row) is dict and row.keys() == {"usage"})
    usage = row["usage"]
    require(type(usage) is dict)
    if field is None:
        field = "prompt_tokens" if "prompt_tokens" in usage else "input_tokens"
    detail = field + "_details"
    require(field in usage and usage.keys() <= {field, detail})
    total = usage[field]
    require(type(total) is int and 0 <= total < 100_000_000)
    info = usage.get(detail)
    if info is None:
        return field, total, None
    require(type(info) is dict and info.keys() <= {"cached_tokens"})
    read = info.get("cached_tokens")
    require(read is None or (type(read) is int and 0 <= read <= total))
    return field, total, read


def summarize(source, expected=None):
    field = None
    calls = total = peak = increases = known_input = reads = missing = zero = 0
    while line := source.readline(4097):
        calls += 1
        try:
            require(calls <= 10_000)
            field, current, cached = counts(line, field)
        except (ValueError, RecursionError, OverflowError):
            raise ValueError(f"Invalid counts or size limit at line {calls}.") from None
        if calls == 1:
            first = current
        elif current > previous:
            increases += 1
        if calls == 1 or current > peak:
            peak, peak_call = current, calls
        previous = current
        total += current
        if cached is None:
            missing += 1
        else:
            zero += cached == 0
            known_input += current
            reads += cached

    if not calls:
        raise ValueError("Provide one or more projected usage rows.")
    if expected is not None and calls != expected:
        raise ValueError("Expected call count does not match the supplied rows.")
    coverage = round(100 * reads / known_input, 2) if known_input else None
    return {
        "calls": calls,
        "count_checked": expected is not None,
        "input_tokens": {"first": first, "last": previous, "last_minus_first": previous - first,
                         "peak": peak, "first_peak_call": peak_call, "increases": increases,
                         "total": total},
        "cache_reads": {"missing_calls": missing, "zero_calls": zero,
                        "reported_tokens": reads if missing < calls else None,
                        "input_with_reported_counts": known_input,
                        "reported_coverage_pct": coverage,
                        "session_coverage_pct": None if missing or expected is None else coverage},
    }


def main():
    try:
        if sys.argv[1:] == ["--demo"]:
            with Path(__file__).with_name("synthetic.jsonl").open("rb") as source:
                report = summarize(source, 4)
        elif len(sys.argv) == 1:
            report = summarize(sys.stdin.buffer)
        elif (len(sys.argv) == 3 and sys.argv[1] == "--expect"
              and 1 <= len(sys.argv[2]) <= 5 and sys.argv[2].isascii()
              and sys.argv[2].isdigit() and 1 <= int(sys.argv[2]) <= 10_000):
            report = summarize(sys.stdin.buffer, int(sys.argv[2]))
        else:
            raise ValueError("Use --demo or pipe usage rows with optional --expect N.")
    except ValueError as error:
        print(error, file=sys.stderr)
        return 2
    except OSError:
        print("Cannot read usage counts.", file=sys.stderr)
        return 2
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
