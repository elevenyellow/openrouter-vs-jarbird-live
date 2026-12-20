#!/usr/bin/env python3
"""
OpenRouter vs Jarbird — estimate standard text token costs from public rates.

Examples:
  python3 audit.py --model anthropic/claude-opus-5.5 --in-m 40 --out-m 10
  python3 audit.py --spend 500 --model anthropic/claude-sonnet-5.5
  python3 audit.py --csv openrouter_activity.csv
  python3 audit.py --plain   # Compact estimate
  python3 audit.py --json    # Machine-readable audit output
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from typing import Any

SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings"
ASSUMPTIONS = (
    "One published route per model, with markup included. "
    "Excludes funding fees, cache, tools and tiered pricing. "
    "Spend and cost-only rows assume 4:1 input/output. "
    "Actual routes, retries and charges vary."
)
OUTLIER_MAX_PCT = 95.0
DEFAULT_MODEL = "anthropic/claude-opus-5.5"
DEFAULT_IN_M = 40.0
DEFAULT_OUT_M = 10.0

# Subtle ANSI styling (disabled automatically when not a TTY or --no-color/--plain)
class Style:
    def __init__(self, enabled: bool) -> None:
        self.enabled = enabled

    def _w(self, code: str, text: str) -> str:
        return f"\033[{code}m{text}\033[0m" if self.enabled else text

    def bold(self, t: str) -> str: return self._w("1", t)
    def dim(self, t: str) -> str: return self._w("2", t)
    def lime(self, t: str) -> str: return self._w("1;92", t)
    def red(self, t: str) -> str: return self._w("1;91", t)
    def yellow(self, t: str) -> str: return self._w("1;93", t)
    def cyan(self, t: str) -> str: return self._w("1;96", t)
    def inv_red(self, t: str) -> str: return self._w("1;97;41", t)
    def inv_lime(self, t: str) -> str: return self._w("1;30;102", t)


def to_float(val: Any) -> float | None:
    if val is None or val == "" or isinstance(val, bool):
        return None
    try:
        x = float(val)
        return x if math.isfinite(x) and x >= 0 else None
    except (TypeError, ValueError):
        return None


def fmt_rate(per_m: float) -> str:
    if per_m >= 0.10:
        return f"${per_m:.2f}"
    if per_m >= 0.01:
        return f"${per_m:.3f}"
    return f"${per_m:.4f}"


def fmt_usd(amount: float) -> str:
    return f"${amount:,.2f}"


def fetch_sightings(url: str, timeout: float = 12.0) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "jarbird-openrouter-audit-cli/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return payload.get("data", payload)


def quote(offers, in_m, out_m):
    # Sightings has already applied the markup. Keep both prices from one
    # admitted route and prefer the list scenario on a tie.
    def total(pair):
        return in_m * pair[0] + out_m * pair[1]

    best = min(offers, key=total)
    base = total(offers[0])
    gap = 100 * (base - total(best)) / base if base else 0.0
    return best[0], best[1], gap


def parse_catalogue(data: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], dict[str, int]]:
    # Count relay statuses anonymously (NEVER emit internal relay aliases)
    counts = {"admitted": 0, "quarantined": 0, "banned": 0}
    for entry in data.get("birds") or []:
        st = str(entry.get("status") or "").lower()
        if st in counts:
            counts[st] += 1

    models: dict[str, dict[str, Any]] = {}
    for m in data.get("models") or []:
        mid = str(m.get("id") or "")
        if not mid or ":batch" in mid:
            continue
        lp = m.get("list_pricing") or {}
        or_in_tok = to_float(lp.get("prompt"))
        or_out_tok = to_float(lp.get("completion"))
        if or_in_tok is None or or_out_tok is None or min(or_in_tok, or_out_tok) == 0:
            continue

        or_in_m = or_in_tok * 1_000_000.0
        or_out_m = or_out_tok * 1_000_000.0
        or_blend = 4.0 * or_in_m + or_out_m

        offers = [(or_in_m, or_out_m)]
        for r in m.get("birds") or []:
            if str(r.get("status") or "").lower() != "admitted":
                continue
            rp = r.get("pricing") or {}
            rin = to_float(rp.get("prompt"))
            rout = to_float(rp.get("completion"))
            if rin and rout and rin <= or_in_tok and rout <= or_out_tok:
                offers.append((rin * 1_000_000.0, rout * 1_000_000.0))

        best_in_m, best_out_m, save_pct = quote(offers, 4, 1)
        best_blend = 4.0 * best_in_m + best_out_m
        is_outlier = save_pct > OUTLIER_MAX_PCT
        mult = (or_blend / best_blend) if best_blend > 0 else 1.0

        models[mid] = {
            "id": mid,
            "offers": offers,
            "or_in_m": or_in_m,
            "or_out_m": or_out_m,
            "jb_in_m": best_in_m,
            "jb_out_m": best_out_m,
            "save_pct": save_pct,
            "mult": mult,
            "outlier": is_outlier,
            "cheaper": (save_pct >= 1) and (not is_outlier),
        }

    return models, counts


def normalize_model_id(raw: str, catalogue: dict[str, dict[str, Any]]) -> str | None:
    s = raw.strip()
    if not s:
        return None
    if s in catalogue:
        return s
    low = s.lower()
    for mid in catalogue:
        if mid.lower() == low:
            return mid
    for mid in catalogue:
        if mid.lower().endswith("/" + low):
            return mid
    return None


def audit_csv(csv_path: str, catalogue: dict[str, dict[str, Any]]) -> dict[str, Any]:
    by_model: dict[str, dict[str, float]] = defaultdict(lambda: {"in_m": 0.0, "out_m": 0.0, "rows": 0.0})
    unmatched_rows = 0
    total_rows = 0

    with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            raise ValueError("CSV file has no header row.")
        fields = {c.strip().lower(): c for c in reader.fieldnames}

        def pick(row: dict[str, str], candidates: tuple[str, ...]) -> str:
            for c in candidates:
                if c in fields:
                    v = row.get(fields[c], "")
                    if v is not None and str(v).strip() != "":
                        return str(v).strip()
            return ""

        for row in reader:
            total_rows += 1
            raw_m = pick(row, ("model_permaslug", "model", "model_id", "slug"))
            mid = normalize_model_id(raw_m, catalogue)
            if not mid or catalogue[mid]["outlier"]:
                unmatched_rows += 1
                continue

            in_tok = to_float(pick(row, ("tokens_prompt", "prompt_tokens", "input_tokens", "native_tokens_prompt")))
            out_tok = to_float(pick(row, ("tokens_completion", "completion_tokens", "output_tokens", "native_tokens_completion")))
            if in_tok is None and out_tok is None:
                cost = to_float(pick(row, ("cost_total", "usage", "cost", "total_cost")))
                if not cost:
                    raise ValueError("A matched CSV row needs counts or a positive list amount.")
                m = catalogue[mid]
                units = cost / (4.0 * m["or_in_m"] + m["or_out_m"])
                in_tok, out_tok = 4e6 * units, 1e6 * units
            elif in_tok is None or out_tok is None or not (in_tok or out_tok):
                raise ValueError("Supply both token counts for every matched row.")
            by_model[mid]["in_m"] += in_tok / 1e6
            by_model[mid]["out_m"] += out_tok / 1e6

    if not by_model:
        raise ValueError("No supported rows to estimate.")
    or_list_total = 0.0
    jb_total = 0.0
    breakdown: list[dict[str, Any]] = []

    for mid, agg in by_model.items():
        m = catalogue[mid]
        or_cost = agg["in_m"] * m["or_in_m"] + agg["out_m"] * m["or_out_m"]
        rate_in, rate_out, _ = quote(m["offers"], agg["in_m"], agg["out_m"])
        jb_cost = agg["in_m"] * rate_in + agg["out_m"] * rate_out
        or_list_total += or_cost
        jb_total += jb_cost
        breakdown.append({
            "model": mid,
            "in_m": agg["in_m"],
            "out_m": agg["out_m"],
            "or_cost": or_cost,
            "jb_cost": jb_cost,
            "diff": max(0.0, or_cost - jb_cost),
        })

    breakdown.sort(key=lambda x: x["diff"], reverse=True)
    extra = or_list_total - jb_total
    mult = (or_list_total / jb_total) if jb_total > 0 else 1.0

    return {
        "mode": "csv",
        "csv_path": None,
        "total_rows": total_rows,
        "matched_models": len(breakdown),
        "unmatched_rows": unmatched_rows,
        "or_list": or_list_total,
        "or_fee": 0.0,
        "or_total": or_list_total,
        "jb_total": jb_total,
        "extra": extra,
        "mult": mult,
        "breakdown": breakdown[:6],
    }


def pad_line(left: str, right: str, width: int = 58) -> str:
    gap = max(1, width - len(left) - len(right))
    return f"{left}{' ' * gap}{right}"


def render_receipt(
    snapshot: str,
    markup_rate: float,
    counts: dict[str, int],
    catalogue: dict[str, dict[str, Any]],
    calc: dict[str, Any],
    st: Style,
    plain: bool = False,
) -> str:
    W = 60
    teeth = "^" * (W + 4)
    dash = "-" * W
    eq = "=" * W

    def box(text: str = "") -> str:
        vis = text
        return f"| {vis:<{W}} |"

    lines: list[str] = []
    if plain:
        lines.append(f"OPENROUTER LIST COMPARISON ({snapshot})")
        if calc["mode"] == "csv":
            lines.append(f"CSV estimate: {calc['matched_models']} models ({calc['unmatched_rows']} of {calc['total_rows']} rows skipped)")
        else:
            lines.append(
                f"Model: {calc['model']} ({calc['in_m']:.1f}M in / {calc['out_m']:.1f}M out)"
            )
            lines.append(
                f"Rates/1M: OpenRouter {fmt_rate(calc['or_in_m'])}/{fmt_rate(calc['or_out_m'])} vs Jarbird {fmt_rate(calc['jb_in_m'])}/{fmt_rate(calc['jb_out_m'])}"
            )
        lines.append(f"OpenRouter list {fmt_usd(calc['or_list'])}")
        lines.append(f"Jarbird estimate {fmt_usd(calc['jb_total'])}")
        lines.append(f"Estimated difference from list {fmt_usd(calc['extra'])}")
        lines.append(ASSUMPTIONS)
        lines.append(f"Relay register: {counts['admitted']} admitted, {counts['quarantined']} quarantined, {counts['banned']} banned")
        lines.append("Ordinary relays may log prompts. Use public data only.")
        lines.append("Live compare: https://jarbird.com/compare/?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6 | https://elevenyellow.github.io/openrouter-vs-jarbird-live/")
        lines.append("Start testing: https://jarbird.com/app/signup?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6")
        return "\n".join(lines)

    markup_label = f"{markup_rate*100:g}% MARKUP INCLUDED"
    lines.append(st.dim(teeth))
    lines.append(f"| {st.bold('OPENROUTER LIST COMPARISON'.center(W))} |")
    lines.append(f"| {st.dim(('RATES AS OF ' + snapshot + ' · ' + markup_label).center(W))} |")

    lines.append(box(eq))

    if calc["mode"] == "csv":
        lines.append(box(pad_line("AUDIT MODE", f"CSV ({calc['matched_models']} models matched)", W)))
        lines.append(box(pad_line("ROWS SCANNED", f"{calc['total_rows']} ({calc['unmatched_rows']} skipped)", W)))
        if calc["breakdown"]:
            lines.append(box(dash))
            for item in calc["breakdown"]:
                m_short = item["model"][:33]
                val = fmt_usd(item["diff"])
                lines.append(box(pad_line(m_short, val, W)))
    else:
        lines.append(box(pad_line("MODEL", calc["model"], W)))
        lines.append(box(pad_line("WORKLOAD VOLUME", f"{calc['in_m']:.1f}M in / {calc['out_m']:.1f}M out", W)))
        lines.append(box(pad_line("OPENROUTER LIST (1M)", f"{fmt_rate(calc['or_in_m'])} / {fmt_rate(calc['or_out_m'])}", W)))
        jb_pair = f"{fmt_rate(calc['jb_in_m'])} / {fmt_rate(calc['jb_out_m'])}"
        lines.append(f"| {st.lime(pad_line('JARBIRD ROUTE (1M)', jb_pair, W))} |")

    lines.append(box(dash))
    lines.append(box(pad_line("OPENROUTER LIST", fmt_usd(calc["or_list"]), W)))
    lines.append(box(pad_line("JARBIRD ESTIMATE", fmt_usd(calc["jb_total"]), W)))
    lines.append(box(pad_line("ESTIMATED DIFFERENCE FROM LIST", fmt_usd(calc["extra"]), W)))
    for line in ASSUMPTIONS.split(". "):
        lines.append(box(line))
    lines.append(box(eq))

    # Top live spreads (outlier-filtered <=95%)
    top = sorted(
        (m for m in catalogue.values() if m["cheaper"]),
        key=lambda x: (-x["save_pct"], x["id"]),
    )
    shown = top[:6]
    lines.append(box("LARGEST 4:1 LIST GAPS (1% TO 95%)"))
    for m in shown:
        left = f"{m['id'][:29]:<29} {fmt_rate(m['jb_in_m'])}/{fmt_rate(m['jb_out_m'])}"
        right = f"-{m['save_pct']:.1f}% ({m['mult']:.1f}x)"
        lines.append(f"| {st.lime(pad_line(left, right, W))} |")

    lines.append(box(dash))
    reg_line = (
        f"RELAY REGISTER: {counts['admitted']} ADMITTED · "
        f"{counts['quarantined']} QUARANTINED · {counts['banned']} BANNED"
    )
    lines.append(f"| {st.yellow(reg_line.ljust(W))} |")
    lines.append(box("Ordinary relays may log prompts. Use public data only."))
    lines.append(box("Check the dashboard for starter credit eligibility."))
    lines.append(box(eq))
    lines.append(f"| {st.cyan(pad_line('LIVE COMPARE:', 'https://jarbird.com/compare/', W))} |")
    lines.append(f"| {st.cyan(pad_line('START TESTING:', 'https://jarbird.com/app/signup', W))} |")
    lines.append(f"| {st.dim(' ||| || |||| | ||| || ||| |||| | || ||| |||| ||| || |||| '.center(W))} |")
    lines.append(st.dim(teeth))
    lines.append(st.cyan("Compare: https://jarbird.com/compare/?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6"))
    lines.append(st.cyan("Sign up: https://jarbird.com/app/signup?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6"))

    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Estimate standard text token costs from public rates. " + ASSUMPTIONS,
    )
    ap.add_argument("--model", default=DEFAULT_MODEL, help=f"Model ID (default: {DEFAULT_MODEL})")
    ap.add_argument("--in-m", type=float, default=None, help="Monthly input tokens in millions (default: 40)")
    ap.add_argument("--out-m", type=float, default=None, help="Monthly output tokens in millions (default: 10)")
    ap.add_argument("--spend", type=float, default=None, help="Monthly OpenRouter list spend in USD (uses 4:1 in/out mix)")
    ap.add_argument("--csv", default=None, help="Path to an exported OpenRouter usage CSV file")
    ap.add_argument("--plain", action="store_true", help="Print a compact estimate")
    ap.add_argument("--json", action="store_true", help="Emit JSON summary")
    ap.add_argument("--no-color", action="store_true", help="Disable ANSI terminal colors")
    ap.add_argument("--url", default=SIGHTINGS_URL, help=argparse.SUPPRESS)
    args = ap.parse_args()
    if any(v is not None and (not math.isfinite(v) or v < 0) for v in (args.in_m, args.out_m, args.spend)):
        ap.error("Counts and spend must be finite and non-negative.")
    if args.spend == 0 or (args.in_m == args.out_m == 0 and args.spend is None):
        ap.error("Enter a positive spend or token volume.")

    try:
        data = fetch_sightings(args.url)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        print(f"error: failed to fetch live sightings from {args.url}: {exc}", file=sys.stderr)
        return 1

    snapshot = str(data.get("prices_as_of") or "unknown")
    markup_rate = to_float(data.get("markup_rate")) or 0.0
    catalogue, counts = parse_catalogue(data)
    if not catalogue:
        print("error: no models parsed from live sightings.", file=sys.stderr)
        return 1

    if args.csv:
        try:
            calc = audit_csv(args.csv, catalogue)
        except Exception as exc:
            print(f"error: failed to audit CSV {args.csv}: {exc}", file=sys.stderr)
            return 1
    else:
        mid = normalize_model_id(args.model, catalogue)
        if not mid:
            print(f"error: model '{args.model}' not found in live sightings.", file=sys.stderr)
            return 1
        m = catalogue[mid]
        if m["outlier"]:
            ap.error("Requested model has an outlier rate. No estimate available.")

        if args.spend is not None and args.spend > 0:
            blend = 4.0 * m["or_in_m"] + m["or_out_m"]
            units = args.spend / blend if blend > 0 else 0.0
            in_m = 4.0 * units
            out_m = 1.0 * units
        else:
            in_m = args.in_m if args.in_m is not None else DEFAULT_IN_M
            out_m = args.out_m if args.out_m is not None else DEFAULT_OUT_M

        or_list = in_m * m["or_in_m"] + out_m * m["or_out_m"]
        rate_in, rate_out, gap = quote(m["offers"], in_m, out_m)
        jb_total = in_m * rate_in + out_m * rate_out
        extra = or_list - jb_total
        mult = (or_list / jb_total) if jb_total > 0 else 1.0
        calc = {
            "mode": "estimate",
            "model": mid,
            "in_m": in_m,
            "out_m": out_m,
            "or_in_m": m["or_in_m"],
            "or_out_m": m["or_out_m"],
            "jb_in_m": rate_in,
            "jb_out_m": rate_out,
            "save_pct": gap,
            "or_list": or_list,
            "or_fee": 0.0,
            "or_total": or_list,
            "jb_total": jb_total,
            "extra": extra,
            "mult": mult,
        }

    if args.json:
        print(
            json.dumps(
                {
                    "snapshot": snapshot,
                    "funding_fees_included": False,
                    "assumptions": ASSUMPTIONS,
                    "markup_rate": markup_rate,
                    "relay_register": counts,
                    "audit": calc,
                    "compare_url": "https://jarbird.com/compare/?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6",
                    "signup_url": "https://jarbird.com/app/signup?utm_source=cli_py&utm_medium=terminal&utm_campaign=wave6",
                },
                indent=2,
            )
        )
        return 0

    use_color = (
        not args.no_color
        and not args.plain
        and sys.stdout.isatty()
        and os.environ.get("NO_COLOR") is None
    )
    print(render_receipt(snapshot, markup_rate, counts, catalogue, calc, Style(use_color), plain=args.plain))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
