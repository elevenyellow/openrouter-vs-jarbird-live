#!/usr/bin/env python3
"""
Reproducible benchmark & anti-spoofing fidelity suite:
OpenRouter (on-demand baseline) vs Jarbird (spot-market meta-router).

Runs cleanly with zero third-party dependencies in sightings-only mode,
and executes live dual-endpoint anti-spoofing, prompt-cache, ZDR, and
secret-route verification probes when --run-live is passed with
OPENROUTER_API_KEY and JARBIRD_API_KEY in the environment.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import json
import math
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SITE_DIR = ROOT / "site"
RECEIPTS_DIR = ROOT / "receipts"

SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings"
OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
JARBIRD_CHAT_URL = "https://jarbird.com/api/v1/chat/completions"
USER_AGENT = "jarbird-bench/1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)"

LIVE_PROBE_MODELS = [
    "anthropic/claude-sonnet-5.5",
    "openai/gpt-6.1-sol",
]


def http_json(
    url: str,
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 45,
) -> tuple[int, float, dict[str, Any]]:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    body_bytes = None
    method = "GET"
    if payload is not None:
        method = "POST"
        body_bytes = json.dumps(payload).encode("utf-8")
        req_headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=body_bytes, headers=req_headers, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            return resp.status, elapsed_ms, json.loads(raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = {"raw_error": raw[:500]}
        return e.code, elapsed_ms, parsed


def fetch_sightings_and_or() -> tuple[dict[str, Any], dict[str, Any]]:
    st_s, _, s_json = http_json(SIGHTINGS_URL, timeout=20)
    if st_s != 200 or "data" not in s_json:
        raise RuntimeError(f"Failed to fetch {SIGHTINGS_URL}: HTTP {st_s}")

    st_o, _, o_json = http_json(OPENROUTER_MODELS_URL, timeout=20)
    or_map: dict[str, dict[str, Any]] = {}
    if st_o == 200 and isinstance(o_json.get("data"), list):
        or_map = {m["id"]: m.get("pricing", {}) for m in o_json["data"] if isinstance(m, dict) and "id" in m}
    return s_json["data"], or_map


def parse_catalog_diff(sightings: dict[str, Any], or_map: dict[str, dict[str, Any]]) -> dict[str, Any]:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    birds = sightings.get("birds", [])
    admitted_birds = [b["name"] for b in birds if b.get("status") == "admitted"]
    quarantined_birds = [b["name"] for b in birds if b.get("status") == "quarantined"]
    banned_birds = [b["name"] for b in birds if b.get("status") == "banned"]

    rows = []
    for m in sightings.get("models", []):
        mid = m.get("id", "")
        lp = m.get("list_pricing") or {}
        orp = or_map.get(mid)
        if not orp:
            raise ValueError(f"Missing independent reference for {mid}")

        def rates(price):
            try:
                result = tuple(float(price[k]) * 1_000_000
                               for k in ("prompt", "completion", "input_cache_read"))
            except (KeyError, TypeError, ValueError, OverflowError):
                return None
            if not all(math.isfinite(v) and v >= 0 for v in result) or min(result[:2]) == 0:
                return None
            return result

        reference = rates(orp)
        if not reference or reference != rates(lp):
            raise ValueError(f"Missing or inconsistent list prices for {mid}")
        or_in, or_out, or_cache = reference
        # Keep complete offers together. The calculator uses the 4:1 text mix.
        # Exclude crossed offers from these input-discount tables. The CLI compares
        # them directly at the user's token mix, with the list as its own route.
        offers = [(reference, "openrouter")]
        for bird in m.get("birds", []):
            if bird.get("status") != "admitted":
                continue
            offer = rates(bird.get("pricing"))
            if offer and offer[0] <= or_in and offer[1] <= or_out:
                offers.append((offer, bird["name"]))
        (jb_in, jb_out, jb_cache), best_bird = min(
            offers, key=lambda row: 4 * row[0][0] + row[0][1]
        )

        savings_pct = round(((or_in - jb_in) / or_in) * 100, 1) if or_in > 0 else 0.0
        rows.append({
            "id": mid,
            "name": m.get("name", mid),
            "or_in_per_1m": round(or_in, 4),
            "or_out_per_1m": round(or_out, 4),
            "or_cache_read_per_1m": round(or_cache, 4),
            "jb_in_per_1m": round(jb_in, 4),
            "jb_out_per_1m": round(jb_out, 4),
            "jb_cache_read_per_1m": round(jb_cache, 4),
            "best_bird": best_bird,
            "savings_pct": savings_pct,
        })

    rows.sort(key=lambda r: (-r["savings_pct"], r["id"]))
    discounted = [r for r in rows if r["savings_pct"] > 0.1]

    return {
        "fetched_at": now_iso,
        "prices_as_of": sightings.get("prices_as_of"),
        "markup_rate": sightings.get("markup_rate"),
        "birds": birds,
        "bird_counts": {
            "admitted": len(admitted_birds),
            "quarantined": len(quarantined_birds),
            "banned": len(banned_birds),
        },
        "models_total": len(rows),
        "models_cheaper_than_openrouter": len(discounted),
        "models": rows,
    }


def extract_tool_and_text(resp: dict[str, Any]) -> tuple[str, list[dict[str, Any]]]:
    choices = resp.get("choices") or []
    if not choices:
        return "", []
    msg = choices[0].get("message") or {}
    text = (msg.get("content") or "").strip()
    tool_calls = msg.get("tool_calls") or []
    return text, tool_calls


def result_label(result: dict[str, Any]) -> str:
    if result["http_status"] != 200 or not result["passed"]:
        return "FAIL"
    if result["probe"] in ("tool_call_fidelity", "code_bug_parity"):
        return "Basic check passed"
    return "HTTP only"


def run_live_anti_spoofing_suite(or_key: str, jb_key: str) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    long_prefix = (
        "Reference specification block for cache-affinity verification. "
        + " ".join(f"[clause-{i:03d}: route-determinism-and-cache-check]" for i in range(180))
    )

    for model in LIVE_PROBE_MODELS:
        # 1. Strict Tool-Call Fidelity Test
        tool_payload = {
            "model": model,
            "temperature": 0,
            "max_tokens": 200,
            "messages": [
                {
                    "role": "user",
                    "content": "Fetch invoice #INV-9042 in USD for account acct_772 using the lookup_invoice tool. Do not answer in prose.",
                }
            ],
            "tools": [
                {
                    "type": "function",
                    "function": {
                        "name": "lookup_invoice",
                        "description": "Looks up a customer invoice by ID.",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "invoice_id": {"type": "string"},
                                "account_id": {"type": "string"},
                                "currency": {"type": "string", "enum": ["USD", "EUR"]},
                            },
                            "required": ["invoice_id", "account_id", "currency"],
                            "additionalProperties": False,
                        },
                    },
                }
            ],
            "tool_choice": "auto",
        }

        for endpoint_name, url, key in [
            ("openrouter", OPENROUTER_CHAT_URL, or_key),
            ("jarbird", JARBIRD_CHAT_URL, jb_key),
        ]:
            status, ms, body = http_json(url, tool_payload, {"Authorization": f"Bearer {key}"})
            _, tcs = extract_tool_and_text(body)
            tc_valid = False
            parsed_args: dict[str, Any] = {}
            if status == 200 and tcs:
                fn = tcs[0].get("function") or {}
                if fn.get("name") == "lookup_invoice":
                    try:
                        parsed_args = json.loads(fn.get("arguments") or "{}")
                        tc_valid = (
                            parsed_args.get("invoice_id") == "INV-9042"
                            and parsed_args.get("account_id") == "acct_772"
                            and parsed_args.get("currency") == "USD"
                        )
                    except Exception:
                        tc_valid = False
            usage = body.get("usage") or {}
            results.append({
                "probe": "tool_call_fidelity",
                "model": model,
                "endpoint": endpoint_name,
                "http_status": status,
                "latency_ms": ms,
                "passed": tc_valid,
                "usage_cost": usage.get("cost"),
                "prompt_tokens": usage.get("prompt_tokens"),
                "completion_tokens": usage.get("completion_tokens"),
                "provider_route": body.get("provider"),
            })

        # 2. Subtle Code-Bug / Deterministic Reasoning Probe
        bug_payload = {
            "model": model,
            "temperature": 0,
            "max_tokens": 120,
            "messages": [
                {
                    "role": "user",
                    "content": (
                        "Return ONLY a single JSON object {\"bug_line\": int, \"fix\": string} with no markdown. "
                        "Code:\n1: def total_cents(items):\n2:     s = 0\n3:     for x in items:\n"
                        "4:         s =+ int(x['cents'])\n5:     return s"
                    ),
                }
            ],
        }
        for endpoint_name, url, key in [
            ("openrouter", OPENROUTER_CHAT_URL, or_key),
            ("jarbird", JARBIRD_CHAT_URL, jb_key),
        ]:
            status, ms, body = http_json(url, bug_payload, {"Authorization": f"Bearer {key}"})
            text, _ = extract_tool_and_text(body)
            passed = False
            if status == 200 and text:
                try:
                    clean = text.strip().removeprefix("```json").removesuffix("```").strip()
                    obj = json.loads(clean)
                    passed = obj.get("bug_line") == 4 and "+=" in str(obj.get("fix", ""))
                except Exception:
                    passed = False
            usage = body.get("usage") or {}
            results.append({
                "probe": "code_bug_parity",
                "model": model,
                "endpoint": endpoint_name,
                "http_status": status,
                "latency_ms": ms,
                "passed": passed,
                "usage_cost": usage.get("cost"),
                "provider_route": body.get("provider"),
            })

        # 3. Repeated-Prefix Prompt Cache Probe (2 consecutive calls on Jarbird)
        for attempt in (1, 2):
            cache_payload = {
                "model": model,
                "temperature": 0,
                "max_tokens": 20,
                "messages": [
                    {
                        "role": "system",
                        "content": [
                            {"type": "text", "text": long_prefix, "cache_control": {"type": "ephemeral"}}
                        ],
                    },
                    {"role": "user", "content": "Reply with OK."},
                ],
            }
            status, ms, body = http_json(JARBIRD_CHAT_URL, cache_payload, {"Authorization": f"Bearer {jb_key}"})
            usage = body.get("usage") or {}
            details = usage.get("prompt_tokens_details") or {}
            results.append({
                "probe": f"prompt_cache_call_{attempt}",
                "model": model,
                "endpoint": "jarbird",
                "http_status": status,
                "latency_ms": ms,
                "passed": status == 200,
                "usage_cost": usage.get("cost"),
                "cached_tokens": details.get("cached_tokens", 0),
                "provider_route": body.get("provider"),
            })

    # 4. ZDR Route Check (provider.zdr: true forces off relays -> OpenRouter 0% markup)
    zdr_payload = {
        "model": LIVE_PROBE_MODELS[0],
        "temperature": 0,
        "max_tokens": 16,
        "provider": {"zdr": True},
        "messages": [{"role": "user", "content": "Reply with ZDR_OK."}],
    }
    status, ms, body = http_json(JARBIRD_CHAT_URL, zdr_payload, {"Authorization": f"Bearer {jb_key}"})
    usage = body.get("usage") or {}
    results.append({
        "probe": "zdr_openrouter_route",
        "model": LIVE_PROBE_MODELS[0],
        "endpoint": "jarbird",
        "http_status": status,
        "latency_ms": ms,
        "passed": status == 200,
        "usage_cost": usage.get("cost"),
        "provider_route": body.get("provider"),
    })

    # 5. Synthetic Secret-Guard Route Check (dummy AWS example key routes off relays)
    secret_payload = {
        "model": LIVE_PROBE_MODELS[0],
        "temperature": 0,
        "max_tokens": 16,
        "messages": [{"role": "user", "content": "Dummy check token AKIAIOSFODNN7EXAMPLE. Reply SECRET_OK."}],
    }
    status, ms, body = http_json(JARBIRD_CHAT_URL, secret_payload, {"Authorization": f"Bearer {jb_key}"})
    usage = body.get("usage") or {}
    results.append({
        "probe": "secret_guard_trusted_route",
        "model": LIVE_PROBE_MODELS[0],
        "endpoint": "jarbird",
        "http_status": status,
        "latency_ms": ms,
        "passed": status == 200,
        "usage_cost": usage.get("cost"),
        "provider_route": body.get("provider"),
    })

    return results


def markup_label(snapshot):
    rate = snapshot.get("markup_rate")
    if rate is None:
        return "unknown"
    value = float(rate)
    if not math.isfinite(value) or value < 0:
        raise ValueError("Unexpected markup rate")
    return f"{100 * value:g}%"


def receipt_stamp(rows):
    stamps = {row.get("timestamp") for row in rows}
    if len(stamps) != 1 or not next(iter(stamps)):
        return "Time unavailable"
    when = dt.datetime.strptime(next(iter(stamps)), "%Y-%m-%dT%H:%M:%SZ")
    return when.strftime("%Y-%m-%d %H:%M:%S UTC")


def build_spread_svg(snapshot: dict[str, Any]) -> str:
    top = [r for r in snapshot["models"] if r["savings_pct"] > 0][:12]
    width = 860
    track_width = 268  # Keep the full price and relay name inside the 860px viewBox.
    row_h = 34
    top_pad = 58
    height = top_pad + len(top) * row_h + 36
    bars = []
    for idx, r in enumerate(top):
        y = top_pad + idx * row_h
        pct = max(0.0, min(100.0, r["savings_pct"]))
        bar_w = round((pct / 100.0) * track_width, 1)
        label = html.escape(r["id"])
        bird = html.escape(r["best_bird"])
        price_txt = f"${r['jb_in_per_1m']:.4f} vs ${r['or_in_per_1m']:.2f}/1M ({pct:.1f}% gap · {bird})"
        bars.append(
            f'<text x="16" y="{y+20}" fill="#d6e2f0" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12">{label}</text>'
            f'<rect x="275" y="{y+6}" width="{track_width}" height="18" rx="3" fill="#172230"/>'
            f'<rect x="275" y="{y+6}" width="{bar_w}" height="18" rx="3" fill="#36d399"/>'
            f'<text x="{275 + track_width + 10}" y="{y+20}" fill="#9fb3c8" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">{html.escape(price_txt)}</text>'
        )
    subtitle = f"Catalogue snapshot ({snapshot['prices_as_of']}) · {markup_label(snapshot)} markup · input $/1M vs OpenRouter list"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f'<rect width="100%" height="100%" rx="8" fill="#0b1118"/>'
        f'<text x="16" y="26" fill="#f0f6fc" font-family="system-ui,-apple-system,sans-serif" font-size="15" font-weight="600">Jarbird input rates compared with OpenRouter list</text>'
        f'<text x="16" y="44" fill="#7d91a8" font-family="system-ui,-apple-system,sans-serif" font-size="11">{html.escape(subtitle)}</text>'
        + "".join(bars)
        + "</svg>"
    )


def build_birds_svg(snapshot: dict[str, Any]) -> str:
    birds = snapshot["birds"]
    width = 860
    height = 70 + len(birds) * 28 + 20
    colors = {"admitted": "#36d399", "quarantined": "#fbbf24", "banned": "#f87171"}
    rows = []
    for idx, b in enumerate(birds):
        y = 64 + idx * 28
        status = b.get("status", "unknown")
        col = colors.get(status, "#9fb3c8")
        rows.append(
            f'<text x="16" y="{y+16}" fill="#e6edf3" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12">{html.escape(b["name"])}</text>'
            f'<rect x="140" y="{y+3}" width="110" height="18" rx="4" fill="{col}" fill-opacity="0.16"/>'
            f'<text x="150" y="{y+16}" fill="{col}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="600">{html.escape(status.upper())}</text>'
            f'<text x="275" y="{y+16}" fill="#9fb3c8" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">Last audit: {html.escape(str(b.get("last_audit_at", "")))}</text>'
        )
    counts = snapshot["bird_counts"]
    sub = f"Admitted: {counts['admitted']} · Quarantined: {counts['quarantined']} · Banned: {counts['banned']} (source: GET /api/v1/sightings)"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f'<rect width="100%" height="100%" rx="8" fill="#0b1118"/>'
        f'<text x="16" y="26" fill="#f0f6fc" font-family="system-ui,-apple-system,sans-serif" font-size="15" font-weight="600">Ringed-Bird Relay Audit Register</text>'
        f'<text x="16" y="44" fill="#7d91a8" font-family="system-ui,-apple-system,sans-serif" font-size="11">{html.escape(sub)}</text>'
        + "".join(rows)
        + "</svg>"
    )


LOCAL_CHECKS = (
    ("openrouter-csv", "What might my calls cost?",
     "Reprice a redacted CSV using a dated snapshot for eight models."),
    ("litellm/migration", "What does LiteLLM send?",
     "Compare model IDs, reasoning settings and output limits across adapters."),
    ("vercel-ai-sdk/streaming", "Where is the streaming cost?",
     "Replay synthetic Vercel AI SDK streams and inspect the final usage event."),
    ("session-input", "Is my agent’s reported input growing?",
     "Check input growth and cache coverage from token counts alone."),
)

DEVELOPER_KIT = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag/developer-kit-2026-12-20"
EXAMPLE_REQUEST = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/issues/new?template=openrouter-example.yml"
MIGRATION_GUIDE = "https://jarbird.com/docs/openrouter-migration/?utm_source=gh_pages&utm_medium=guide&utm_campaign=d3migrate"
CACHE_CALCULATOR = "https://jarbird.com/pricing/prompt-caching/?utm_source=gh_pages&utm_medium=calculator&utm_campaign=d3cache"


def render_readme(snapshot: dict[str, Any], live_results: list[dict[str, Any]] | None) -> str:
    utm = "utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships"
    teardown_url = "https://telegra.ph/Why-You-Are-Still-Paying-840-for-GPT-63-Astra-and-Claude-Fable-52-Live-Spot-Relay-Teardown-12-18"
    flagship_ids = [
        "openai/gpt-6.3-astra",
        "openai/gpt-6.2-astra",
        "openai/gpt-6.2-sol",
        "anthropic/claude-fable-5.2",
        "anthropic/claude-opus-5.5",
        "anthropic/claude-sonnet-5.5",
    ]
    by_id = {r["id"]: r for r in snapshot["models"]}
    flagship_lines = [
        "| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird snapshot (in / out per 1M) | Cache Read (JB vs OR) | Input price gap |",
        "|---|---:|---:|---:|---:|",
    ]
    for fid in flagship_ids:
        r = by_id.get(fid)
        if r:
            flagship_lines.append(
                f"| `{r['id']}` | `{_fmt_price(r['or_in_per_1m'])}` / `{_fmt_price(r['or_out_per_1m'])}` | "
                f"**`{_fmt_price(r['jb_in_per_1m'])}` / `{_fmt_price(r['jb_out_per_1m'])}`** | "
                f"`{_fmt_price(r['jb_cache_read_per_1m'])}` vs `{_fmt_price(r['or_cache_read_per_1m'])}` | **-{r['savings_pct']:.1f}%** |"
            )

    top_rows = [r for r in snapshot["models"] if r["savings_pct"] > 0][:20]
    table_lines = [
        "| Model | OpenRouter List (in / out per 1M) | Jarbird snapshot (in / out per 1M) | Input price gap |",
        "|---|---:|---:|---:|",
    ]
    for r in top_rows:
        table_lines.append(
            f"| `{r['id']}` | `{_fmt_price(r['or_in_per_1m'])}` / `{_fmt_price(r['or_out_per_1m'])}` | "
            f"`{_fmt_price(r['jb_in_per_1m'])}` / `{_fmt_price(r['jb_out_per_1m'])}` | **-{r['savings_pct']:.1f}%** |"
        )

    live_section = "_No probe results in this snapshot. The price calculator runs without API keys._"
    if live_results:
        live_lines = [
            f"**{receipt_stamp(live_results)} · Legacy verdicts**", "",

            "| Probe | Model | Endpoint | HTTP | Latency (ms) | Passed | `usage.cost` |",
            "|---|---|---|---:|---:|---|---:|",
        ]
        for lr in live_results:
            cost_s = f"${lr['usage_cost']:.6f}" if isinstance(lr.get("usage_cost"), (int, float)) else "—"
            live_lines.append(
                f"| `{lr['probe']}` | `{lr['model']}` | `{lr['endpoint']}` | {lr['http_status']} | "
                f"{lr['latency_ms']} | {result_label(lr)} | {cost_s} |"
            )
        live_section = "\n".join(live_lines)

    releases = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag"
    readme_descriptions = {
        "vercel-ai-sdk/streaming": "Replay a synthetic Vercel AI SDK stream, [try four cases in your browser](https://elevenyellow.github.io/openrouter-vs-jarbird-live/stream-receipt.html) or [check a saved SSE response with Node.js](./npm/).",
    }
    checks = "\n".join(
        f"- **[{question}](./examples/{path}/)** {readme_descriptions.get(path, description)}"
        for path, question, description in LOCAL_CHECKS
    )
    counts = snapshot["bird_counts"]
    return f"""# OpenRouter vs. Jarbird — Developer examples and API cost calculator

[Open the cost calculator](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#receipt-generator) · [Download the developer kit and checksum]({DEVELOPER_KIT})

The browser calculator uses the `{snapshot['prices_as_of']}` price snapshot. The kit’s `calculator.html` has its own dated rates. Neither needs an API key. If no lower-priced route qualifies, a request can cost the full OpenRouter list price.

> **[Compare selected rates](https://jarbird.com/compare/?{utm}) · [Create a Jarbird account](https://jarbird.com/app/signup?{utm}) · [Safety & relay privacy](https://jarbird.com/safety/?{utm}) · [API docs](https://jarbird.com/docs/?{utm})**

[Switch from OpenRouter and check your first bill]({MIGRATION_GUIDE}) · [Estimate cache writes, hits and misses]({CACHE_CALCULATOR})

## Run locally without a key

[Run the cost comparison without signing in](https://jupyter.org/try-jupyter/lab/?fromURL=https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/09d8259cb796240ee3fb11d62815276bef8eeb4f/notebooks/compare_openrouter_charges.ipynb) in JupyterLite. Select **Python (Pyodide)**, then **Run → Run All Cells**. Use synthetic data only.

**Install without cloning** · [Node.js 22.14+ CLI for saved SSE responses]({releases}/stream-receipt-v0.1.0) · [Python 3.10+ tools for JSONL receipts and CSV estimates]({releases}/receipts-v0.1.0). Before installing, compare the file’s SHA-256 checksum with the one in its signed Git tag.

{checks}
- **[How do I track OpenAI Python costs without saving replies?](./examples/receipt-audit/)** Keep the billing fields and [audit JSONL with the offline CLI](./cli/install.md).

[Request a cost or migration example on GitHub]({EXAMPLE_REQUEST}). Choose your client and a test case. The issue is public, so leave out keys, prompts and receipts.

<details>
<summary>Postman, OpenAPI and more SDK checks</summary>

- **Estimate costs** · [Replay one model offline](./cli/) · [Find the cache break-even point](https://elevenyellow.github.io/openrouter-vs-jarbird-live/cache.html)
- **List a model** · [OpenCode v2](./examples/opencode-v2/) · [OpenCode v1](./examples/opencode/) · [Generate Pi models.json](./examples/pi/)
- **Check endpoint capabilities** · [Tools and structured output](./examples/model-discovery/) · [OpenAPI](./site/catalog.openapi.json) · [Postman guide](./examples/postman/) · [Collection JSON](./site/catalog.postman_collection.json)
- **Check a receipt** · [LiteLLM](./examples/litellm/) · [Vercel AI SDK](./examples/vercel-ai-sdk/) · [Claude reasoning settings](./examples/reasoning-effort/)
- **Audit a run** · [Check a Promptfoo cost threshold](./examples/promptfoo/) · [Compare two Inspect AI runs](./examples/inspect-ai/) · [Audit 14 calls in Colab](https://colab.research.google.com/github/elevenyellow/openrouter-vs-jarbird-live/blob/main/notebooks/route_receipts.ipynb)

</details>

[![Watch an earlier 13s flagship snapshot — GPT-6.3 Astra, GPT-6.2 Astra, Claude Fable 5.2 & Opus 5.5](./assets/wave9_poster_splitflap.png)](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video)

[Watch the earlier 13-second price comparison](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video) · [Read the December 18 comparison of GPT-6.3 Astra and Claude Fable 5.2]({teardown_url})

**First-party benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand list baseline) against [Jarbird](https://jarbird.com/compare/?{utm}) (cache-aware meta-router, `{markup_label(snapshot)}` beta markup, capped at OpenRouter list). Catalogue rates use public endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`).

## Selected model prices (as of `{snapshot['prices_as_of']}`)

{chr(10).join(flagship_lines)}

*Snapshot rates per 1M input/output tokens (`{snapshot['models_cheaper_than_openrouter']} of {snapshot['models_total']}` catalogue IDs with lower input prices at `{markup_label(snapshot)}` beta markup). Availability and prices can change. The published rates alone cannot establish customer savings.*

---

## Local price checks without API keys

Use a local checkout to [compare a specific input, cache-read and output mix](./cli/) or run a saved estimate. The estimate omits funding fees and uses one route for the whole workload. Review code before running it.

```sh
./verify.sh --model anthropic/claude-sonnet-5.5 --save rates.json
./verify.sh --replay rates.json --input 2000 --cached 1800 --output 500 --calls 1000
```

## Model availability, privacy and funding

- **Endpoint scope:** `POST https://jarbird.com/api/v1/chat/completions` (`base_url: "https://jarbird.com/api/v1"`) for **{sum(not row['id'].endswith(':batch') for row in snapshot['models'])} non-batch catalogue IDs** in this snapshot (Anthropic `/v1/messages` is not served). Check successful non-streamed responses for `usage.cost` and `usage.cost_details.baseline_cost`.
- **Relay privacy** · Ordinary relays can see and may log prompts and completions. Do not send private PII, production secrets, or confidential code to discount relays. Pass `{{"provider": {{"zdr": true}}}}` or `{{"provider": {{"data_collection": "deny"}}}}` to keep ordinary catalogue requests off discount relays. Only the former requests ZDR. Review [jarbird.com/safety](https://jarbird.com/safety/?{utm}).
- **Funding and starter balance** · [Create an account](https://jarbird.com/app/signup?{utm}), then create a key in the dashboard. Eligible accounts can claim starter credit while the daily pool is open. [Check your key and balance](https://jarbird.com/docs/?{utm}#get-a-key) before sending a prompt.

---

## Relay status snapshot ({counts['admitted']} Admitted · {counts['quarantined']} Quarantined · {counts['banned']} Banned)

[Read the relay safety limits](https://jarbird.com/safety/?{utm}) and check the public register for the most recent statuses.

```bash
curl -s https://jarbird.com/api/v1/sightings | jq '{{prices_as_of: .data.prices_as_of, counts: (.data.birds | group_by(.status) | map({{(.[0].status): length}}) | add)}}'
```

---

## Selected uncached input price differences (as of `{snapshot['prices_as_of']}`)

**Check the rate before you sign up.** An input price gap can disappear. In a [local checkout](./cli/), run `./verify.sh --model openai/gpt-6-luna --calls 1` to fetch public rates and estimate one call. It sends no prompt and needs no key.

![Input price gaps at {snapshot['prices_as_of']}](./site/spreads.svg)

{chr(10).join(table_lines)}

---

## What the synthetic probes measure

A tool probe checks selected arguments of the first call. A code probe looks for a line number and the expected operator. Both can miss mistakes. Missing usage fields and reported zero cache reads cannot establish matching workloads. The raw answers are unavailable for rescoring.

Cache, ZDR and secret-routing probe rows pass on HTTP 200 alone. A pass on those rows cannot establish a cache hit, the upstream identity, quality parity or a retention policy. Inspect the [routing limits](https://jarbird.com/safety/) before using any API.

{live_section}

---

## Reproduce the price comparison

```bash
git clone https://github.com/elevenyellow/openrouter-vs-jarbird-live.git
cd openrouter-vs-jarbird-live

# Fetch public prices for this model and estimate a workload. No key or inference.
./verify.sh --model anthropic/claude-sonnet-5.5 --input 2000 --output 500 --calls 1000

# Compare the same workload offline using the rates bundled with the repository.
./verify.sh --replay cli/sonnet-rates.json --input 2000 --output 500 --calls 1000
```

[Compare your own token counts](./cli/). To regenerate the local tables and pages, run `python3 bench/run_probe.py`. This updates the catalogue snapshot without changing the bundled CLI rates.

Paid tests require explicit opt-in. With both keys configured, `./verify.sh --run-live` sends eight synthetic requests for one model. The standalone `python3 bench/run_probe.py --run-live` suite sends 14 across two models. The calculator works without either key.

- **Live Comparator:** [jarbird.com/compare](https://jarbird.com/compare/?{utm})
- **Earlier article:** [GPT-6.3 Astra & Claude Fable 5.2 Spot-Relay Teardown (telegra.ph)]({teardown_url})
- **Safety & Privacy Limits:** [jarbird.com/safety](https://jarbird.com/safety/?{utm})
- **Self-Serve Signup:** [jarbird.com/app/signup](https://jarbird.com/app/signup?{utm})
"""


def _fmt_price(v: float) -> str:
    if v >= 0.10:
        return f"${v:.2f}"
    if v >= 0.01:
        return f"${v:.3f}"
    return f"${v:.4f}"


def price_row(r: dict[str, Any], *, flagship: bool = False) -> str:
    def pair(label: str, prefix: str, style: str) -> str:
        input_rate = _fmt_price(r[f"{prefix}_in_per_1m"])
        output_rate = _fmt_price(r[f"{prefix}_out_per_1m"])
        return (
            f'<td role="cell" class="{style}">'
            f'<span class="mobile rate-label" aria-hidden="true">{label}</span>'
            f'<span class="mobile">In </span>{input_rate}<span class="wide"> / </span>'
            f'<span class="rate-out"><span class="mobile">Out </span>{output_rate}</span></td>'
        )

    mult = r["or_in_per_1m"] / r["jb_in_per_1m"] if r["jb_in_per_1m"] > 0 else 1.0
    route = '<span class="wide"> route</span>' if flagship else ""
    return (
        '<tr role="row">'
        f'<th scope="row" role="rowheader"><code>{html.escape(r["id"])}</code></th>'
        + pair("OpenRouter", "or", "num")
        + pair("Jarbird", "jb", "num accent")
        + '<td role="cell" class="num accent"><span class="mobile rate-label" aria-hidden="true">Input gap</span>'
        f'-{r["savings_pct"]:.1f}% <span class="rate-out">({mult:.1f}x{route})</span></td></tr>'
    )


def price_time(raw: str) -> str:
    try:
        when = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if when.tzinfo is not None:
            when = when.astimezone(dt.timezone.utc)
            return f'<time datetime="{html.escape(raw)}">{when:%d %b %Y, %H:%M UTC}</time>'
    except ValueError:
        pass
    return html.escape(raw)


def render_html(snapshot: dict[str, Any], live_results: list[dict[str, Any]] | None) -> str:
    flagship_order = [
        "openai/gpt-6.3-astra",
        "openai/gpt-6.2-astra",
        "openai/gpt-6.2-sol",
        "anthropic/claude-fable-5.2",
        "anthropic/claude-opus-5.5",
        "anthropic/claude-sonnet-5.5",
    ]
    flagship_candidates = [
        ("openai/gpt-6.3-astra", []),
        ("openai/gpt-6.2-astra", ["openai/gpt-6-astra"]),
        ("openai/gpt-6.2-sol", ["openai/gpt-6.1-sol"]),
        ("anthropic/claude-fable-5.2", ["anthropic/claude-fable-5.1"]),
        ("anthropic/claude-opus-5.5", ["anthropic/claude-opus-4.8"]),
        ("anthropic/claude-sonnet-5.5", ["anthropic/claude-haiku-5.5"]),
    ]
    by_id = {r["id"]: r for r in snapshot["models"]}
    flagship_html = []
    seen_flag = set()
    for primary, fallbacks in flagship_candidates:
        r = None
        for cid in [primary, *fallbacks]:
            cand = by_id.get(cid)
            if cand and cid not in seen_flag and 0 < cand["savings_pct"] < 95.0 and cand["jb_in_per_1m"] > 0:
                r = cand
                seen_flag.add(cid)
                break
        if r:
            flagship_html.append(price_row(r, flagship=True))
    top_rows = [r for r in snapshot["models"] if 0 < r["savings_pct"] < 95.0][:25]
    row_html = [price_row(r) for r in top_rows]

    # Anonymized Live Relay Audit Scoreboard (Relay #01..#N, zero internal aliases, ADR-safety-001 compliant)
    status_order = {"admitted": 0, "quarantined": 1, "banned": 2}
    sorted_birds = sorted(
        snapshot["birds"],
        key=lambda b: (status_order.get(b.get("status", ""), 9), str(b.get("last_audit_at", ""))),
    )
    relay_rows_html = []
    for idx, b in enumerate(sorted_birds, start=1):
        st = html.escape(b.get("status", "unknown"))
        audit_at = html.escape(str(b.get("last_audit_at", "") or "—"))
        note = {
            "admitted": "Eligible for non-sensitive chat/completions routes",
            "quarantined": "Held off live routing pending quality & canary re-check",
            "banned": "Excluded from routing",
        }.get(b.get("status", ""), "Status reported by live catalogue")
        relay_rows_html.append(
            f"<tr><td><code>Relay #{idx:02d}</code></td>"
            f"<td><span class='badge badge-{st}'>{st}</span></td>"
            f"<td><code>{audit_at}</code></td>"
            f"<td class='muted'>{html.escape(note)}</td></tr>"
        )

    # Include parity cases. The blended estimate uses both rates from the same route.
    flagship_rank = {mid: i for i, mid in enumerate(flagship_order)}
    calc_models = [
        {
            "id": r["id"],
            "orIn": round(r["or_in_per_1m"], 4),
            "orOut": round(r["or_out_per_1m"], 4),
            "jbIn": round(r["jb_in_per_1m"], 4),
            "jbOut": round(r["jb_out_per_1m"], 4),
            "savePct": round(r["savings_pct"], 1),
        }
        for r in snapshot["models"]
        if all(r[k] > 0 for k in ("or_in_per_1m", "jb_in_per_1m", "or_out_per_1m", "jb_out_per_1m"))
        and not r["id"].endswith(":batch")
    ]
    calc_models.sort(key=lambda m: (flagship_rank.get(m["id"], 999), -m["savePct"]))
    calc_models_json = json.dumps(calc_models).replace("</", "<\\/")

    live_block = "<p class='muted'>No probe results in this snapshot. The price calculator runs without API keys.</p>"
    if live_results:
        lrows = []
        for lr in live_results:
            c = f"${lr['usage_cost']:.6f}" if isinstance(lr.get("usage_cost"), (int, float)) else "—"
            lrows.append(
                f"<tr><td><code>{html.escape(lr['probe'])}</code></td>"
                f"<td><code>{html.escape(lr['model'])}</code></td>"
                f"<td><code>{html.escape(lr['endpoint'])}</code></td>"
                f"<td class='num'>{lr['http_status']}</td>"
                f"<td class='num'>{lr['latency_ms']} ms</td>"
                f"<td>{result_label(lr)}</td>"
                f"<td class='num'>{c}</td></tr>"
            )
        live_block = (
            f"<p><strong>{receipt_stamp(live_results)} · Legacy verdicts</strong></p>"
            '<div class="table-scroll" role="region" aria-label="Synthetic probe results" tabindex="0">'
            "<table><thead><tr><th>Probe</th><th>Model</th><th>Endpoint</th><th>HTTP</th>"
            "<th>Latency</th><th>Status</th><th>usage.cost</th></tr></thead>"
            f"<tbody>{''.join(lrows)}</tbody></table></div>"
        )

    examples = "https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples"
    checks = "\n".join(
        f'      <a href="{examples}/{path}"><strong>{html.escape(question)}</strong>'
        f'<span>{html.escape(description)}</span></a>'
        for path, question, description in LOCAL_CHECKS
    )
    c = snapshot["bird_counts"]
    prices_as_of_esc = html.escape(str(snapshot["prices_as_of"]))
    snapshot_time = price_time(str(snapshot["prices_as_of"]))
    fetched_at_esc = html.escape(snapshot["fetched_at"])
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenRouter cost calculator and offline Python CLI · Jarbird</title>
<link rel="canonical" href="https://elevenyellow.github.io/openrouter-vs-jarbird-live/">
<meta name="description" content="Compare OpenRouter list prices with Jarbird route estimates. Use the offline Python CLI to reprice redacted CSV or JSONL usage and audit matched receipts.">
<meta property="og:title" content="OpenRouter cost calculator and offline Python CLI · Jarbird">
<meta property="og:description" content="Compare OpenRouter list prices with Jarbird route estimates. Use the offline Python CLI to reprice redacted CSV or JSONL usage and audit matched receipts.">
<meta property="og:url" content="https://elevenyellow.github.io/openrouter-vs-jarbird-live/">
<meta property="og:type" content="website">
<meta property="og:image" content="https://jarbird.com/images/night-moon-ridge.png">
<meta property="og:image:alt" content="Birds fly past the moon above a ridge at night.">
<meta property="og:image:width" content="2400">
<meta property="og:image:height" content="1347">
<meta name="twitter:card" content="summary_large_image">
<style>
  :root {{
    color-scheme: dark;
    --bg:#080b10;
    --panel:#10151f;
    --border:#222c3c;
    --fg:#edf2f7;
    --muted:#8d9cb0;
    --lime:#c8ff2e;
    --red:#ff4545;
    --amber:#f5b027;
    --paper:#f5f2e8;
    --ink:#14171c;
  }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; font-family: -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; background:var(--bg); color:var(--fg); line-height:1.5; }}
  .wrap {{ container-type:inline-size; max-width:1040px; margin:0 auto; padding:28px 18px 72px; }}
  h1 {{ font-size:clamp(1.85rem,4vw,2.75rem); font-weight:900; letter-spacing:-0.04em; line-height:1.08; margin:0 0 10px; }}
  h2 {{ font-size:1.25rem; font-weight:800; letter-spacing:-0.025em; margin:0 0 10px; }}
  code, pre, .mono {{ font-family: ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }}
  code {{ font-size:0.88em; }}
  pre {{ background:#0b0f17; border:1px solid var(--border); padding:14px; border-radius:6px; overflow-x:auto; font-size:0.86rem; }}
  .eyebrow {{ display:inline-block; font-size:0.74rem; font-weight:800; letter-spacing:0.12em; text-transform:uppercase; color:var(--lime); border:1px solid rgba(200,255,46,.35); padding:4px 9px; border-radius:3px; margin-bottom:12px; }}
  .sub {{ overflow-wrap:anywhere; color:var(--muted); max-width:740px; margin:0 0 18px; font-size:0.98rem; }}
  .guides {{ display:flex; flex-wrap:wrap; column-gap:20px; overflow-wrap:anywhere; }}
  .guides a {{ padding:6px 0; }}
  .checks {{ margin:18px 0 16px; overflow-wrap:anywhere; }}
  .checks-grid {{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }}
  @media (max-width: 760px) {{ .checks-grid {{ grid-template-columns:minmax(0,1fr); }} }}
  .checks-grid a {{ padding:14px; border:1px solid var(--border); border-radius:6px; background:var(--panel); text-decoration:none; }}
  .checks-grid a:hover {{ border-color:var(--lime); }}
  .checks-grid strong {{ text-decoration:underline; text-underline-offset:3px; }}
  .checks-grid span {{ display:block; margin-top:6px; color:var(--fg); font-size:0.92rem; }}
  .checks summary {{ width:fit-content; padding:10px 0; font-weight:600; cursor:pointer; }}
  .checks p {{ margin:0 0 6px; color:var(--muted); }}
  .checks p a {{ display:inline-block; padding:5px 0; }}
  :focus-visible {{ outline:3px solid var(--lime); outline-offset:3px; }}
  .cta-bar {{ display:flex; flex-wrap:wrap; gap:10px; margin:16px 0 24px; }}
  .btn {{ display:inline-block; padding:10px 16px; border-radius:5px; font-weight:800; text-decoration:none; font-size:0.92rem; cursor:pointer; border:1px solid transparent; }}
  .btn-lime {{ background:var(--lime); color:#090c10; }}
  .btn-lime:hover {{ filter:brightness(0.94); }}
  .btn-ghost {{ background:transparent; color:var(--fg); border-color:var(--border); }}
  .btn-ghost:hover {{ border-color:var(--lime); color:var(--lime); }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; margin:18px 0; }}
  .kpi {{ background:var(--panel); border:1px solid var(--border); border-radius:6px; padding:14px 16px; }}
  .kpi .k {{ font-size:0.74rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); font-weight:700; }}
  .kpi .v {{ font-size:1.55rem; font-weight:900; color:var(--lime); margin-top:4px; font-variant-numeric:tabular-nums; }}
  .kpi .v.danger {{ color:var(--red); }}
  .video-card {{ background:var(--panel); border:1px solid var(--border); border-radius:8px; padding:16px; margin:20px 0; }}
  .video-head {{ display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px; }}
  .video-wrap {{ position:relative; background:#000; border:1px solid var(--border); border-radius:6px; overflow:hidden; }}
  .video-wrap video {{ display:block; width:100%; height:auto; max-height:540px; background:#000; }}
  .card {{ background:var(--panel); border:1px solid var(--border); border-radius:8px; padding:20px; margin:20px 0; }}
  .receipt-grid {{ display:grid; grid-template-columns:minmax(0,1fr) 390px; gap:22px; align-items:start; }}
  @media (max-width: 840px) {{ .receipt-grid {{ grid-template-columns:minmax(0,1fr); }} }}
  .receipt-grid > * {{ min-width:0; overflow-wrap:anywhere; }}
  .r-line span:last-child {{ text-align:right; }}
  .ctrl-group {{ margin-bottom:14px; }}
  .ctrl-group label {{ display:block; font-size:0.78rem; font-weight:800; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); margin-bottom:6px; }}
  .presets {{ display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; }}
  .preset {{ background:#0b0f17; color:var(--fg); border:1px solid var(--border); padding:7px 11px; border-radius:4px; font-size:0.82rem; font-weight:700; cursor:pointer; }}
  .preset.active, .preset:hover {{ border-color:var(--lime); color:var(--lime); }}
  select, input[type="number"] {{ width:100%; background:#0b0f17; color:var(--fg); border:1px solid var(--border); border-radius:5px; padding:9px 11px; font-size:0.92rem; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }}
  .paper {{ background:var(--paper); color:var(--ink); padding:20px 18px; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:0.82rem; line-height:1.45; position:relative; box-shadow:0 16px 40px rgba(0,0,0,.55); border-top:4px dashed #14171c; border-bottom:4px dashed #14171c; }}
  .paper-head {{ text-align:center; border-bottom:1px dashed #333; padding-bottom:10px; margin-bottom:10px; }}
  .paper-title {{ font-weight:900; font-size:0.96rem; letter-spacing:0.04em; }}
  .paper-stamp {{ display:inline-block; margin-top:6px; border:2px solid #c62828; color:#c62828; font-weight:900; padding:2px 8px; transform:rotate(-3deg); font-size:0.78rem; letter-spacing:0.08em; }}
  .r-line {{ display:flex; justify-content:space-between; gap:8px; margin:4px 0; }}
  .r-sep {{ border-top:1px dashed #444; margin:9px 0; }}
  .r-big {{ font-weight:900; font-size:0.95rem; }}
  .r-red {{ color:#b71c1c; font-weight:900; }}
  .r-warn {{ background:#14171c; color:#f5f2e8; padding:8px 10px; margin-top:10px; font-size:0.74rem; line-height:1.4; }}
  .r-warn strong {{ color:var(--lime); }}
  .copy-status {{ font-size:0.8rem; color:var(--lime); margin-left:8px; font-weight:700; }}
  .muted {{ color:var(--muted); }}
  time {{ white-space:nowrap; }}
  .table-scroll {{ overflow-x:auto; }}
  .table-scroll:focus-visible {{ outline:2px solid var(--lime); outline-offset:3px; }}
  table {{ width:100%; border-collapse:collapse; font-size:0.88rem; margin-top:10px; }}
  th, td {{ padding:8px 10px; border-bottom:1px solid var(--border); text-align:left; }}
  th {{ color:var(--muted); font-weight:700; font-size:0.78rem; text-transform:uppercase; letter-spacing:0.05em; }}
  .num {{ text-align:right; font-variant-numeric:tabular-nums; }}
  .accent {{ color:var(--lime); font-weight:700; }}
  .price-card th[scope=row] {{ color:inherit; font:inherit; text-transform:none; letter-spacing:normal; }}
  .price-card .mobile {{ display:none; }}
  @media (max-width:760px) {{
    .price-card {{ padding:16px; }}
    .price-card thead {{ position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }}
    .price-card tbody {{ display:block; }}
    .price-card tbody tr {{ display:grid; grid-template-columns:1fr 1fr .85fr; gap:6px; border-top:1px solid var(--border); padding:12px 0; }}
    .price-card th[scope=row] {{ grid-column:1/-1; padding:0; border:0; overflow-wrap:anywhere; }}
    .price-card th code {{ font-size:.86rem; }}
    .price-card td {{ padding:0; border:0; text-align:left; font-size:.84rem; }}
    .price-card .mobile {{ display:inline; font-size:.75rem; color:var(--muted); font-weight:500; }}
    .price-card .rate-label, .price-card .rate-out {{ display:block; }}
    .price-card .rate-label {{ margin-bottom:3px; font-weight:700; }}
    .price-card .wide {{ display:none; }}
    .r-line {{ flex-wrap:wrap; gap:2px 8px; }}
    .r-line span:last-child {{ margin-left:auto; }}
  }}
  @container (max-width:14rem) {{
    .price-card tbody tr {{ grid-template-columns:minmax(0,1fr); }}
    .card > p.muted > code, time, a {{ white-space:normal; overflow-wrap:anywhere; }}
  }}
  .badge {{ padding:2px 8px; border-radius:3px; font-size:0.74rem; text-transform:uppercase; font-weight:800; letter-spacing:0.05em; }}
  .badge-admitted {{ background:rgba(200,255,46,.14); color:var(--lime); }}
  .badge-quarantined {{ background:rgba(245,176,39,.16); color:var(--amber); }}
  .badge-banned {{ background:rgba(255,69,69,.16); color:var(--red); }}
  a {{ color:var(--lime); }}
</style>
</head>
<body>
<div class="wrap">
  <span class="eyebrow mono">PRICE SNAPSHOT · {snapshot_time}</span>
  <h1>How much would the same evaluation cost?</h1>
  <div class="guides">
    <a href="#receipt-generator">Estimate monthly spend</a>
    <a href="{html.escape(MIGRATION_GUIDE)}">Switch from OpenRouter</a>
    <a href="{html.escape(CACHE_CALCULATOR)}">Estimate prompt caching costs</a>
    <a href="./stream-receipt.html">Try the streaming receipt demo</a>
    <a href="https://github.com/elevenyellow/openrouter-vs-jarbird-live/blob/main/cli/install.md">Install the offline Python CLI</a>
  </div>
  <nav class="checks" aria-labelledby="checks-title">
    <h2 id="checks-title">Run locally without a key</h2>
    <div class="checks-grid">
{checks}
    </div>
    <details>
      <summary>Postman, OpenAPI and more SDK checks</summary>
      <p>Estimate costs · <a href="https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/cli">Replay one model offline</a> · <a href="./cache.html">Find the cache break-even point</a></p>
      <p>List a model · <a href="{examples}/opencode-v2">OpenCode v2</a> · <a href="{examples}/opencode">OpenCode v1</a></p>
      <p>Check endpoint capabilities · <a href="{examples}/model-discovery">Tools and structured output</a> · <a href="./catalog.openapi.json">OpenAPI</a> · <a href="{examples}/postman">Postman guide</a> · <a href="./catalog.postman_collection.json">Collection JSON</a></p>
      <p>Check a receipt · <a href="{examples}/litellm">LiteLLM</a> · <a href="{examples}/vercel-ai-sdk">Vercel AI SDK</a> · <a href="{examples}/reasoning-effort">Claude reasoning settings</a></p>
      <p>Audit a run · <a href="{examples}/promptfoo">Check a Promptfoo cost threshold</a> · <a href="{examples}/inspect-ai">Compare two Inspect AI runs</a> · <a href="{examples}/receipt-audit">Audit JSONL receipts</a> · <a href="https://colab.research.google.com/github/elevenyellow/openrouter-vs-jarbird-live/blob/main/notebooks/route_receipts.ipynb">Audit 14 calls in Colab</a></p>
    </details>
    <p><a href="{EXAMPLE_REQUEST}">Request a cost or migration example on GitHub</a>. Choose your client and a test case. The issue is public, so leave out keys, prompts and receipts.</p>
  </nav>
  <p class="sub">First-party comparison between OpenRouter list pricing and <a href="https://jarbird.com/compare/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">Jarbird</a> (<code>POST https://jarbird.com/api/v1/chat/completions</code>, <code>anthropic/*</code> and <code>openai/*</code> text models, {markup_label(snapshot)} beta markup). Pulled from <code>GET /api/v1/sightings</code> at <code>{fetched_at_esc}</code>.</p>

  <div class="cta-bar">
    <a class="btn btn-lime" href="https://jarbird.com/app/signup?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">Create a Jarbird account</a>
    <a class="btn btn-ghost" href="{DEVELOPER_KIT}">Download the developer kit and checksum</a>
    <a class="btn btn-ghost" href="https://jarbird.com/compare/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">Compare selected rates</a>
    <a class="btn btn-ghost" href="https://jarbird.com/safety/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">Read safety limits</a>
  </div>

  <div class="video-card" id="flagships-video">
    <div class="video-head">
      <div>
        <h2 style="margin:0">Earlier 13-Second Flagship Snapshot (GPT-6.3 Astra · GPT-6.2 Astra · Claude Fable 5.2 · Opus 5.5)</h2>
        <div class="muted" style="font-size:0.84rem">Split-flap flagship spreads vs OpenRouter list, honest relay prompt privacy notice, and <code>provider.zdr: true</code> — 30fps neural voiceover.</div>
      </div>
      <button type="button" class="btn btn-lime" id="unmute-wave9-btn">Unmute &amp; restart from 0:00</button>
    </div>
    <div class="video-wrap">
      <video id="wave9-video" autoplay muted loop playsinline controls preload="metadata" poster="./assets/wave9_poster_splitflap.png">
        <source src="./assets/jarbird-wave9-flagships-12s.mp4" type="video/mp4">
      </video>
    </div>
  </div>

  <div class="grid">
    <div class="kpi"><div class="k">IDs below list on input</div><div class="v">{snapshot['models_cheaper_than_openrouter']} / {snapshot['models_total']}</div></div>
    <div class="kpi"><div class="k">Beta Markup</div><div class="v">{markup_label(snapshot)}</div></div>
    <div class="kpi"><div class="k">Admitted Relays</div><div class="v">{c['admitted']}</div></div>
    <div class="kpi"><div class="k">Quarantined / Banned</div><div class="v danger">{c['quarantined']} / {c['banned']}</div></div>
  </div>

  <div class="card price-card" id="latest-flagships">
    <h2>Selected model prices per million tokens</h2>
    <p class="muted">Catalogue snapshot at {snapshot_time}. Actual requests may cost list price.</p>
    <div class="table-scroll" role="region" aria-label="Model prices per million tokens" tabindex="0"><table>
      <thead><tr><th scope="col">Flagship model</th><th scope="col" class="num">OpenRouter List (in/out 1M)</th><th scope="col" class="num">Jarbird snapshot (in/out 1M)</th><th scope="col" class="num">Input price gap</th></tr></thead>
      <tbody role="rowgroup">{''.join(flagship_html)}</tbody>
    </table></div>
  </div>

  <div class="card" id="receipt-generator">
    <h2>Estimate monthly token costs</h2>
    <p class="muted" style="margin-top:0">Enter monthly usage at OpenRouter list rates. This estimate uses four input tokens per output token and a single published route at {snapshot_time}. <a href="https://jarbird.com/pricing/?utm_source=gh_pages&amp;utm_medium=calculator&amp;utm_campaign=d3estimate#calculator">Check your model and token mix on Jarbird</a>. If no lower-priced route qualifies, a request can cost the full OpenRouter list price. We exclude offers with either input or output above list. Estimates omit cache reads and writes, long-context pricing, tools and funding fees. Actual routes and charges vary.</p>

    <div class="receipt-grid">
      <div>
        <div class="ctrl-group">
          <label>Workload Preset</label>
          <div class="presets">
            <button type="button" class="preset active" data-spend="800" data-model="openai/gpt-6.3-astra" data-family="openai/" data-label="GPT-6.3 ASTRA AGENT">GPT-6.3 Astra ($800/mo)</button>
            <button type="button" class="preset" data-spend="1500" data-model="openai/gpt-6.2-astra" data-family="openai/" data-label="GPT-6.2 ASTRA LOOP">GPT-6.2 Astra ($1,500/mo)</button>
            <button type="button" class="preset" data-spend="2000" data-model="anthropic/claude-fable-5.2" data-family="anthropic/" data-label="CLAUDE FABLE 5.2 EVALS">Claude Fable 5.2 ($2,000/mo)</button>
            <button type="button" class="preset" data-spend="1200" data-model="anthropic/claude-opus-5.5" data-family="anthropic/" data-label="UNATTENDED OPUS 5.5">Claude Opus 5.5 ($1,200/mo)</button>
            <button type="button" class="preset" data-spend="600" data-model="anthropic/claude-sonnet-5.5" data-family="anthropic/" data-label="SONNET 5.5 EVALS">Claude Sonnet 5.5 ($600/mo)</button>
          </div>
        </div>

        <div class="ctrl-group">
          <label for="calc-model">Model for this estimate</label>
          <select id="calc-model"></select>
        </div>

        <div class="ctrl-group">
          <label for="calc-spend">Monthly OpenRouter List Spend (USD)</label>
          <input id="calc-spend" type="number" min="10" max="500000" step="any" value="800">
        </div>

        <div class="cta-bar" style="margin-bottom:6px">
          <button type="button" class="btn btn-lime" id="copy-receipt-btn">Copy estimate</button>
          <a class="btn btn-ghost" href="https://jarbird.com/app/signup?utm_source=gh_pages&amp;utm_medium=calculator&amp;utm_campaign=d3estimate">Create an account</a>
          <span class="copy-status" id="copy-status"></span>
        </div>
        <p class="muted" style="font-size:0.82rem;margin:6px 0 0">
          After signup, create a key in the dashboard. Eligible accounts can claim starter credit while the daily pool is open. <a href="https://jarbird.com/docs/?utm_source=gh_pages&amp;utm_medium=calculator&amp;utm_campaign=d3estimate#get-a-key">Check your key and balance</a> before sending a request. Ordinary relays can see and may log prompts and responses.
        </p>
      </div>

      <div class="paper" id="thermal-paper" aria-live="polite">
        <div class="paper-head">
          <div class="paper-title">MONTHLY TOKEN COST ESTIMATE</div>
          <div>SNAPSHOT: {snapshot_time}</div>
          <div class="paper-stamp" id="r-stamp">—</div>
        </div>
        <div class="r-line"><span>WORKLOAD</span><span id="r-label">—</span></div>
        <div class="r-line"><span>MODEL</span><span id="r-model">—</span></div>
        <div class="r-line"><span>OR LIST (IN/OUT 1M)</span><span id="r-or-rate">—</span></div>
        <div class="r-line"><span>JARBIRD (IN/OUT 1M)</span><span id="r-jb-rate">—</span></div>
        <div class="r-sep"></div>
        <div class="r-line"><span>OPENROUTER LIST / MO</span><span id="r-or-mo">—</span></div>
        <div class="r-sep"></div>
        <div class="r-line r-big"><span>JARBIRD ESTIMATE</span><span id="r-jb-mo">—</span></div>
        <div class="r-line r-big r-red"><span>ESTIMATED DIFFERENCE</span><span id="r-diff-mo">—</span></div>
        <div class="r-warn">
          <strong>READ BEFORE ROUTING:</strong> Third-party relays see and may log ordinary prompts. Never send secrets, PII, or confidential code to discount relays. Pass <code>{{"provider":{{"zdr":true}}}}</code> or <code>{{"provider":{{"data_collection":"deny"}}}}</code> to stay on OpenRouter only. The data collection filter alone does not request ZDR. Scope: <code>POST /api/v1/chat/completions</code> only (no Anthropic <code>/v1/messages</code>).
        </div>
      </div>
    </div>
  </div>

  <div class="card" id="relay-scoreboard">
    <h2>Relay audit snapshot</h2>
    <p class="muted" style="margin-top:0">Snapshot from <code>GET /api/v1/sightings</code>: <strong>{c['admitted']} admitted</strong>, <strong>{c['quarantined']} quarantined</strong>, <strong>{c['banned']} banned</strong>. Relays are probed with canaries and audited for quality; relay tool calls are checked against declared tool names, supported argument rules, and a denylist. Statuses reflect observed audit checks only — full methodology and limits at <a href="https://jarbird.com/safety/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">jarbird.com/safety/</a>.</p>
    <div class="table-scroll" role="region" aria-label="Relay audit snapshot" tabindex="0"><table>
      <thead><tr><th>Relay</th><th>Status</th><th>Last Audit (UTC)</th><th>Routing State</th></tr></thead>
      <tbody>{''.join(relay_rows_html)}</tbody>
    </table></div>
  </div>

  <div class="card price-card">
    <h2>Selected input rates below OpenRouter list</h2>
    <p class="muted">Catalogue snapshot at {snapshot_time}. Prices per million tokens. Input price gaps can disappear. <a href="#cli-auditor">Check public rates without a key</a>.</p>
    <div class="table-scroll" role="region" aria-label="Input rates below OpenRouter list" tabindex="0"><table>
      <thead><tr><th scope="col">Model</th><th scope="col" class="num">OpenRouter List (in/out 1M)</th><th scope="col" class="num">Jarbird snapshot (in/out 1M)</th><th scope="col" class="num">Input price gap</th></tr></thead>
      <tbody role="rowgroup">{''.join(row_html)}</tbody>
    </table></div>
  </div>

  <div class="card">
    <h2>Synthetic probe results</h2>
    <p><a href="./receipt-dataset.html">Inspect 28 recorded calls from December 18 and 20, 2026</a> · CSV and JSONL downloads, method and audit notebook</p>
    <p class="muted">The tool check reads selected arguments of the first call. The code check looks for a line number and an operator. Both can miss mistakes. The cache, ZDR and secret-routing probes check HTTP 200 only. A pass on these rows cannot verify a cache hit, a provider identity or a retention policy.</p>
    {live_block}
  </div>

  <div class="card" id="cli-auditor">
    <h2>Local price checks without API keys</h2>
    <p class="muted">In a <a href="https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/cli">local checkout</a>, compare one model with and without cache reads. The first command fetches public rates. The second works offline.</p>
    <pre>./verify.sh --model anthropic/claude-sonnet-5.5 --save rates.json
./verify.sh --replay rates.json --input 2000 --cached 1800 --output 500 --calls 1000</pre>
    <p><a href="https://github.com/elevenyellow/openrouter-vs-jarbird-live">GitHub Repo</a> · <a href="https://jarbird.com/compare/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">jarbird.com/compare</a> · <a href="https://jarbird.com/safety/?utm_source=gh_pages&amp;utm_medium=showcase&amp;utm_campaign=wave6">jarbird.com/safety</a> · <a href="https://jarbird.com/app/signup?utm_source=gh_pages&amp;utm_medium=cli&amp;utm_campaign=d3replay">jarbird.com/app/signup</a></p>
  </div>
</div>
<script>
(() => {{
  const MODELS = {calc_models_json};
  const SNAPSHOT = "{prices_as_of_esc}";
  const sel = document.getElementById("calc-model");
  const spendInput = document.getElementById("calc-spend");
  const presets = Array.from(document.querySelectorAll(".preset"));
  const copyBtn = document.getElementById("copy-receipt-btn");
  const copyStatus = document.getElementById("copy-status");
  let activeLabel = "GPT-6.3 ASTRA AGENT";

  function fmtRate(v) {{
    return "$" + v.toFixed(4);
  }}
  function fmtUsd(v) {{
    return "$" + v.toLocaleString("en-US", {{ minimumFractionDigits: 2, maximumFractionDigits: 2 }});
  }}

  MODELS.forEach((m) => {{
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.id;
    sel.appendChild(opt);
  }});
  presets.forEach((btn) => {{
    btn.disabled = !MODELS.some((m) => m.id === btn.dataset.model);
    if (btn.disabled) btn.classList.remove("active");
  }});
  if (presets[0] && !presets[0].disabled) sel.value = presets[0].dataset.model;
  else activeLabel = "CUSTOM";

  function render() {{
    const m = MODELS.find((x) => x.id === sel.value) || MODELS[0];
    const spend = Number(spendInput.value);
    if (!m || !Number.isFinite(spend) || spend < 10 || spend > 500000) {{
      document.querySelectorAll("#thermal-paper [id^=r-]").forEach((field) => {{ field.textContent = "—"; }});
      copyStatus.textContent = m ? "Enter $10 to $500,000." : "No comparable rates in this snapshot.";
      copyBtn.disabled = true;
      return null;
    }}
    copyStatus.textContent = "";
    copyBtn.disabled = false;
    // 4:1 input:output token mix => blended rate proportional to (4*in + 1*out)
    const orBlend = 4 * m.orIn + m.orOut;
    const jbBlend = 4 * m.jbIn + m.jbOut;
    const ratio = orBlend > 0 ? (jbBlend / orBlend) : 1;
    const jbSpend = spend * ratio;
    const diffMo = spend - jbSpend;

    document.getElementById("r-stamp").textContent = "4:1 TOKEN MIX";
    document.getElementById("r-label").textContent = activeLabel;
    document.getElementById("r-model").textContent = m.id;
    document.getElementById("r-or-rate").textContent = fmtRate(m.orIn) + " / " + fmtRate(m.orOut);
    document.getElementById("r-jb-rate").textContent = fmtRate(m.jbIn) + " / " + fmtRate(m.jbOut);
    document.getElementById("r-or-mo").textContent = fmtUsd(spend);
    document.getElementById("r-jb-mo").textContent = fmtUsd(jbSpend);
    document.getElementById("r-diff-mo").textContent = fmtUsd(diffMo);

    return [
      "MONTHLY TOKEN COST ESTIMATE (" + SNAPSHOT + ")",
      "Workload: " + activeLabel + " | Model: " + m.id,
      "OpenRouter list: " + fmtUsd(spend) + "/mo",
      "Jarbird estimate: " + fmtUsd(jbSpend) + "/mo",
      "Estimated difference: " + fmtUsd(diffMo) + "/mo. Four input tokens per output token. Excludes caching, tools, long-context rates and fees. Actual charges vary.",
      "Ordinary relays may see and log prompts and replies. Use public data.",
      "View the snapshot at https://elevenyellow.github.io/openrouter-vs-jarbird-live/ | https://jarbird.com/compare/?utm_source=gh_pages&utm_medium=receipt_copy&utm_campaign=wave6"
    ].join("\\n");
  }}

  presets.forEach((btn) => {{
    btn.addEventListener("click", () => {{
      presets.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      spendInput.value = btn.dataset.spend;
      sel.value = btn.dataset.model;
      activeLabel = btn.dataset.label || "CUSTOM";
      render();
    }});
  }});
  function customize() {{
    presets.forEach((btn) => btn.classList.remove("active"));
    activeLabel = "CUSTOM";
    render();
  }}
  sel.addEventListener("change", customize);
  spendInput.addEventListener("input", customize);

  copyBtn.addEventListener("click", async () => {{
    const txt = render();
    if (!txt) return;
    try {{
      await navigator.clipboard.writeText(txt);
      copyStatus.textContent = "Copied!";
      setTimeout(() => {{ copyStatus.textContent = ""; }}, 2000);
    }} catch {{
      copyStatus.textContent = "Copy blocked by browser";
    }}
  }});

  function wireUnmute(videoId, btnId) {{
    const v = document.getElementById(videoId);
    const b = document.getElementById(btnId);
    if (!v || !b) return;
    b.addEventListener("click", () => {{
      if (v.muted) {{
        v.muted = false;
        v.currentTime = 0;
        v.play().catch(() => {{}});
        b.textContent = "Mute audio";
      }} else {{
        v.muted = true;
        b.textContent = "Unmute & restart from 0:00";
      }}
    }});
  }}
  wireUnmute("wave9-video", "unmute-wave9-btn");

  render();
}})();
</script>
</body>
</html>
"""


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Refresh public prices and regenerate the benchmark README and site.",
        allow_abbrev=False,
    )
    parser.add_argument(
        "--run-live", action="store_true",
        help="Also send 14 PAID synthetic requests across two models (10 to JarBird, 4 to OpenRouter). "
             "Requires JARBIRD_API_KEY and OPENROUTER_API_KEY.",
    )
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    SITE_DIR.mkdir(parents=True, exist_ok=True)

    sightings, or_map = fetch_sightings_and_or()
    snapshot = parse_catalog_diff(sightings, or_map)

    (DATA_DIR / "latest-sightings.json").write_text(json.dumps(snapshot, indent=2) + "\n", encoding="utf-8")
    history_entry = {
        "fetched_at": snapshot["fetched_at"],
        "prices_as_of": snapshot["prices_as_of"],
        "models_total": snapshot["models_total"],
        "models_cheaper": snapshot["models_cheaper_than_openrouter"],
        "bird_counts": snapshot["bird_counts"],
        "top_3": [
            {"id": r["id"], "savings_pct": r["savings_pct"], "bird": r["best_bird"]}
            for r in snapshot["models"][:3]
        ],
    }
    with (DATA_DIR / "history.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(history_entry) + "\n")

    live_results: list[dict[str, Any]] | None = None
    if args.run_live:
        or_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
        jb_key = os.environ.get("JARBIRD_API_KEY", "").strip()
        if not or_key or not jb_key:
            print("ERROR: --run-live requires OPENROUTER_API_KEY and JARBIRD_API_KEY env vars.", file=sys.stderr)
            return 1
        live_results = run_live_anti_spoofing_suite(or_key, jb_key)
        now = dt.datetime.now(dt.timezone.utc)
        day_dir = RECEIPTS_DIR / now.strftime("%Y-%m-%d")
        day_dir.mkdir(parents=True, exist_ok=True)
        receipt_path = day_dir / f"{now.strftime('%H')}.jsonl"
        lines = []
        for item in live_results:
            item["timestamp"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
            item["sha256"] = hashlib.sha256(json.dumps(item, sort_keys=True).encode("utf-8")).hexdigest()
            lines.append(json.dumps(item))
        receipt_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    (SITE_DIR / "spreads.svg").write_text(build_spread_svg(snapshot), encoding="utf-8")
    (SITE_DIR / "birds.svg").write_text(build_birds_svg(snapshot), encoding="utf-8")
    (SITE_DIR / "index.html").write_text(render_html(snapshot, live_results), encoding="utf-8")
    (ROOT / "README.md").write_text(render_readme(snapshot, live_results), encoding="utf-8")

    print(
        f"OK: {snapshot['models_total']} models ({snapshot['models_cheaper_than_openrouter']} cheaper than OR list); "
        f"birds={snapshot['bird_counts']}; live_probes={len(live_results) if live_results else 0}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
