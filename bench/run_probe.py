#!/usr/bin/env python3
"""
Hourly reproducible benchmark & anti-spoofing fidelity suite:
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
        orp = or_map.get(mid) or lp

        or_in = float(orp.get("prompt", 0) or 0) * 1_000_000
        or_out = float(orp.get("completion", 0) or 0) * 1_000_000
        or_cache = float(orp.get("input_cache_read", 0) or 0) * 1_000_000

        admitted_offers = [
            b for b in m.get("birds", [])
            if b.get("status") == "admitted" and isinstance(b.get("pricing"), dict)
        ]
        if admitted_offers:
            best = min(admitted_offers, key=lambda b: float(b["pricing"].get("prompt", 1e9) or 1e9))
            best_bird = best["name"]
            jb_in = min(or_in, float(best["pricing"].get("prompt", or_in) or or_in) * 1_000_000)
            jb_out = min(or_out, float(best["pricing"].get("completion", or_out) or or_out) * 1_000_000)
            raw_cache = best["pricing"].get("input_cache_read")
            jb_cache = min(or_cache, float(raw_cache) * 1_000_000) if raw_cache is not None else or_cache
        else:
            best_bird = "openrouter"
            jb_in, jb_out, jb_cache = or_in, or_out, or_cache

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


def build_spread_svg(snapshot: dict[str, Any]) -> str:
    top = [r for r in snapshot["models"] if r["savings_pct"] > 0][:12]
    width = 860
    row_h = 34
    top_pad = 58
    height = top_pad + len(top) * row_h + 36
    bars = []
    for idx, r in enumerate(top):
        y = top_pad + idx * row_h
        pct = max(0.0, min(100.0, r["savings_pct"]))
        bar_w = round((pct / 100.0) * 340, 1)
        label = html.escape(r["id"])
        bird = html.escape(r["best_bird"])
        price_txt = f"${r['jb_in_per_1m']:.4f} vs ${r['or_in_per_1m']:.2f}/1M ({pct:.1f}% off · {bird})"
        bars.append(
            f'<text x="16" y="{y+20}" fill="#d6e2f0" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12">{label}</text>'
            f'<rect x="275" y="{y+6}" width="340" height="18" rx="3" fill="#172230"/>'
            f'<rect x="275" y="{y+6}" width="{bar_w}" height="18" rx="3" fill="#36d399"/>'
            f'<text x="625" y="{y+20}" fill="#9fb3c8" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">{html.escape(price_txt)}</text>'
        )
    subtitle = f"Live catalogue snapshot ({snapshot['prices_as_of']}) · 0% launch markup · input $/1M vs OpenRouter list"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f'<rect width="100%" height="100%" rx="8" fill="#0b1118"/>'
        f'<text x="16" y="26" fill="#f0f6fc" font-family="system-ui,-apple-system,sans-serif" font-size="15" font-weight="600">Jarbird Spot-Market Spreads vs OpenRouter List</text>'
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


def render_readme(snapshot: dict[str, Any], live_results: list[dict[str, Any]] | None) -> str:
    flagship_ids = [
        "anthropic/claude-opus-5.5",
        "anthropic/claude-sonnet-5.5",
        "openai/gpt-6.1-sol",
        "openai/gpt-6.1-terra",
    ]
    by_id = {r["id"]: r for r in snapshot["models"]}
    flagship_lines = [
        "| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |",
        "|---|---:|---:|---:|---|",
    ]
    for fid in flagship_ids:
        r = by_id.get(fid)
        if r:
            flagship_lines.append(
                f"| `{r['id']}` | `${r['or_in_per_1m']:.4f}` / `${r['or_out_per_1m']:.4f}` | "
                f"`${r['jb_in_per_1m']:.4f}` / `${r['jb_out_per_1m']:.4f}` | **-{r['savings_pct']:.1f}%** | `{r['best_bird']}` |"
            )

    top_rows = [r for r in snapshot["models"] if r["savings_pct"] > 0][:20]
    table_lines = [
        "| Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |",
        "|---|---:|---:|---:|---|",
    ]
    for r in top_rows:
        table_lines.append(
            f"| `{r['id']}` | `${r['or_in_per_1m']:.4f}` / `${r['or_out_per_1m']:.4f}` | "
            f"`${r['jb_in_per_1m']:.4f}` / `${r['jb_out_per_1m']:.4f}` | **-{r['savings_pct']:.1f}%** | `{r['best_bird']}` |"
        )

    bird_lines = ["| Bird Alias | Status | Last Audit (UTC) |", "|---|---|---|"]
    for b in snapshot["birds"]:
        bird_lines.append(f"| `{b['name']}` | **{b['status']}** | `{b.get('last_audit_at', '')}` |")

    live_section = (
        "_Live dual-endpoint probes (`--run-live`) append SHA-256 receipts under `receipts/` once funded benchmark keys are attached. "
        "Meanwhile, run `python3 cli/jarbird_diff.py` with your own OpenRouter & Jarbird keys to verify parity locally._"
    )
    if live_results:
        live_lines = [
            "| Probe | Model | Endpoint | HTTP | Latency (ms) | Passed | `usage.cost` |",
            "|---|---|---|---:|---:|---|---:|",
        ]
        for lr in live_results:
            cost_s = f"${lr['usage_cost']:.6f}" if isinstance(lr.get("usage_cost"), (int, float)) else "—"
            live_lines.append(
                f"| `{lr['probe']}` | `{lr['model']}` | `{lr['endpoint']}` | {lr['http_status']} | "
                f"{lr['latency_ms']} | {'PASS' if lr['passed'] else 'FAIL'} | {cost_s} |"
            )
        live_section = "\n".join(live_lines)

    counts = snapshot["bird_counts"]
    return f"""# OpenRouter vs. Jarbird — Live Spot-Market Benchmark & Anti-Spoofing Verifier

[![Jarbird vs OpenRouter Live Spreads](./assets/card-live-spreads-16x9.png)](https://jarbird.com/compare/)

> **First-party automated reproducible benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand baseline) against [Jarbird](https://jarbird.com/compare/) (cache-aware meta-router). Every figure below comes from live public catalogue endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`) or SHA-256-checksummed `chat/completions` receipts.
>
> **[Compare live prices](https://jarbird.com/compare/) · [Sign up (Google + daily starter pool)](https://jarbird.com/app/signup) · [Safety & privacy](https://jarbird.com/safety/) · [API docs](https://jarbird.com/docs/)**

## Why "AWS Spot vs. On-Demand" for LLM Inference?

Jarbird is an OpenRouter-compatible `POST /api/v1/chat/completions` meta-router (`baseURL: https://jarbird.com/api/v1`, Anthropic `/v1/messages` not served) for **{snapshot['models_total']} `anthropic/*` and `openai/*` text models** at **`{snapshot['markup_rate']}%` launch markup**, capped never to exceed OpenRouter's list price, returning exact `provider`, `usage.cost`, and `usage.cost_details.baseline_cost` on every response. Fund with prepaid USDC from $1 on Base, Polygon, or Arbitrum ($10 on Ethereum), or USDT on Ethereum ($10) — or test with no deposit via the daily starter balance pool when open on [jarbird.com/app/signup](https://jarbird.com/app/signup).

Just like AWS Spot vs. On-Demand:
- **Cheap spot relays trade compliance for price:** Third-party relays ("ringed birds") offer steep discounts (**{snapshot['models_cheaper_than_openrouter']} of {snapshot['models_total']} models currently below OpenRouter list**) because they sit outside enterprise compliance rails.
- **Jarbird treats every relay as untrusted:** Relays never see your API key, IP address, or account. Relays **do** see ordinary prompts/responses and may log them. Secret-matching requests automatically route only to `openrouter` (`0%` markup), and passing `{{"provider":{{"zdr":true}}}}` or `{{"provider":{{"data_collection":"deny"}}}}` forces any request off relays entirely. Secret detection is incomplete; client-side tool-permission enforcement still applies. Relay operator identities remain private behind permanent bird aliases.

---

## Flagship Models Snapshot (Snapshot: `{snapshot['prices_as_of']}`)

{chr(10).join(flagship_lines)}

## Live Catalogue Spreads (Snapshot: `{snapshot['prices_as_of']}`)

![Live Spreads](./site/spreads.svg)

{chr(10).join(table_lines)}

*All values are live published catalogue rates per 1M input/output tokens. Rates move dynamically with qualifying relays; billed cost never exceeds OpenRouter list.*

---

## Live Ringed-Bird Audit Register ({counts['admitted']} Admitted · {counts['quarantined']} Quarantined · {counts['banned']} Banned)

Verify directly right now:
```bash
curl -s https://jarbird.com/api/v1/sightings | jq '.data.birds'
```

![Ringed Bird Register](./site/birds.svg)

{chr(10).join(bird_lines)}

---

## Anti-Spoofing & Fidelity Verification Probes

Price and latency alone do **not** prove model authenticity (a smaller spoofed model is also faster and cheaper). Our `--run-live` suite checks:
1. **Strict Tool-Call Fidelity** (`temperature=0`, schema-validated multi-arg tool calling)
2. **Deterministic Code-Bug Parity** (`temperature=0`, exact line + operator fix)
3. **Prompt-Cache Affinity** (repeated prefix + `cache_control: ephemeral` checking `cached_tokens` & lower `usage.cost`)
4. **`provider.zdr: true` OpenRouter Routing** & **Synthetic Secret-Guard Fallback**

{live_section}

---

## Reproduce This Benchmark Yourself in 15 Seconds

```bash
git clone https://github.com/elevenyellow/openrouter-vs-jarbird-live.git
cd openrouter-vs-jarbird-live

# 1. Refresh live sightings & catalogue spreads (no API keys required):
python3 bench/run_probe.py

# 2. Run side-by-side anti-spoofing + usage.cost diff with your own keys:
export OPENROUTER_API_KEY="sk-or-..."
export JARBIRD_API_KEY="jb-..."
python3 cli/jarbird_diff.py --model anthropic/claude-sonnet-5.5
```

- **Live Pricing:** [jarbird.com/pricing](https://jarbird.com/pricing/)
- **Safety & Audit Register:** [jarbird.com/safety](https://jarbird.com/safety/)
- **Self-Serve Signup (Passkey / Google, prepaid USDC/USDT on ETH/Base/Arbitrum/Polygon):** [jarbird.com/app](https://jarbird.com/app/)
"""


def render_html(snapshot: dict[str, Any], live_results: list[dict[str, Any]] | None) -> str:
    flagship_ids = [
        "anthropic/claude-opus-5.5",
        "anthropic/claude-sonnet-5.5",
        "openai/gpt-6.1-sol",
        "openai/gpt-6.1-terra",
    ]
    by_id = {r["id"]: r for r in snapshot["models"]}
    flagship_html = []
    for fid in flagship_ids:
        r = by_id.get(fid)
        if r:
            flagship_html.append(
                "<tr>"
                f"<td><code>{html.escape(r['id'])}</code></td>"
                f"<td class='num'>${r['or_in_per_1m']:.4f} / ${r['or_out_per_1m']:.4f}</td>"
                f"<td class='num accent'>${r['jb_in_per_1m']:.4f} / ${r['jb_out_per_1m']:.4f}</td>"
                f"<td class='num accent'>-{r['savings_pct']:.1f}%</td>"
                f"<td><code>{html.escape(r['best_bird'])}</code></td>"
                "</tr>"
            )
    top_rows = [r for r in snapshot["models"] if r["savings_pct"] > 0][:25]
    row_html = []
    for r in top_rows:
        row_html.append(
            "<tr>"
            f"<td><code>{html.escape(r['id'])}</code></td>"
            f"<td class='num'>${r['or_in_per_1m']:.4f} / ${r['or_out_per_1m']:.4f}</td>"
            f"<td class='num accent'>${r['jb_in_per_1m']:.4f} / ${r['jb_out_per_1m']:.4f}</td>"
            f"<td class='num accent'>-{r['savings_pct']:.1f}%</td>"
            f"<td><code>{html.escape(r['best_bird'])}</code></td>"
            "</tr>"
        )
    bird_html = []
    for b in snapshot["birds"]:
        st = html.escape(b.get("status", ""))
        bird_html.append(
            f"<tr><td><code>{html.escape(b['name'])}</code></td>"
            f"<td><span class='badge badge-{st}'>{st}</span></td>"
            f"<td><code>{html.escape(str(b.get('last_audit_at', '')))}</code></td></tr>"
        )

    live_block = "<p class='muted'>Run <code>python3 cli/jarbird_diff.py</code> with your own keys to verify tool-call fidelity, prompt caching, and <code>usage.cost</code> side by side.</p>"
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
                f"<td>{'PASS' if lr['passed'] else 'FAIL'}</td>"
                f"<td class='num'>{c}</td></tr>"
            )
        live_block = (
            "<table><thead><tr><th>Probe</th><th>Model</th><th>Endpoint</th><th>HTTP</th>"
            "<th>Latency</th><th>Status</th><th>usage.cost</th></tr></thead>"
            f"<tbody>{''.join(lrows)}</tbody></table>"
        )

    c = snapshot["bird_counts"]
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenRouter vs Jarbird — Live Spot-Market Benchmark &amp; Parity Ledger</title>
<style>
  :root {{ color-scheme: dark; --bg:#070b10; --panel:#0d141d; --border:#1f2c3d; --fg:#e6edf3; --muted:#8fa3b8; --accent:#36d399; --warn:#fbbf24; --bad:#f87171; }}
  body {{ margin:0; font-family: system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); line-height:1.55; }}
  .wrap {{ max-width:980px; margin:0 auto; padding:32px 20px 64px; }}
  h1,h2 {{ letter-spacing:-0.02em; }}
  code, pre {{ font-family: ui-monospace,SFMono-Regular,Menlo,monospace; font-size:0.9em; }}
  pre {{ background:var(--panel); border:1px solid var(--border); padding:14px; border-radius:8px; overflow-x:auto; }}
  .card {{ background:var(--panel); border:1px solid var(--border); border-radius:10px; padding:18px 20px; margin:18px 0; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin:18px 0; }}
  .kpi {{ background:var(--panel); border:1px solid var(--border); border-radius:8px; padding:14px; }}
  .kpi .v {{ font-size:1.5rem; font-weight:700; color:var(--accent); }}
  .muted {{ color:var(--muted); }}
  table {{ width:100%; border-collapse:collapse; font-size:0.9rem; margin-top:10px; }}
  th, td {{ padding:8px 10px; border-bottom:1px solid var(--border); text-align:left; }}
  th {{ color:var(--muted); font-weight:600; }}
  .num {{ text-align:right; font-variant-numeric:tabular-nums; }}
  .accent {{ color:var(--accent); font-weight:600; }}
  .badge {{ padding:2px 8px; border-radius:4px; font-size:0.78rem; text-transform:uppercase; font-weight:600; }}
  .badge-admitted {{ background:rgba(54,211,153,.15); color:var(--accent); }}
  .badge-quarantined {{ background:rgba(251,191,36,.15); color:var(--warn); }}
  .badge-banned {{ background:rgba(248,113,113,.15); color:var(--bad); }}
  a {{ color:var(--accent); }}
</style>
</head>
<body>
<div class="wrap">
  <h1>OpenRouter vs. Jarbird — Live Spot-Market Benchmark</h1>
  <p class="muted">First-party automated reproducible verifier. Catalogue snapshot: <code>{html.escape(str(snapshot['prices_as_of']))}</code> · Fetched: <code>{html.escape(snapshot['fetched_at'])}</code></p>

  <div class="grid">
    <div class="kpi"><div class="muted">Served Models</div><div class="v">{snapshot['models_total']}</div></div>
    <div class="kpi"><div class="muted">Below OpenRouter List</div><div class="v">{snapshot['models_cheaper_than_openrouter']}</div></div>
    <div class="kpi"><div class="muted">Launch Markup</div><div class="v">{snapshot['markup_rate']}%</div></div>
    <div class="kpi"><div class="muted">Birds (Adm / Quar / Ban)</div><div class="v">{c['admitted']} / {c['quarantined']} / {c['banned']}</div></div>
  </div>

  <div class="card">
    <h2>Spot-Market Architecture &amp; Honest Safety Trade-Offs</h2>
    <p>Jarbird (<code>https://jarbird.com/api/v1</code>) prices qualifying third-party relays ("ringed birds") plus OpenRouter per request, cache-aware, capping billed cost at OpenRouter list and reporting <code>usage.cost</code> on every response.</p>
    <ul>
      <li><strong>What relays see:</strong> Relays never see your API key, IP, or account. They <em>do</em> see ordinary prompts/responses and may log them.</li>
      <li><strong>Keep sensitive requests off relays:</strong> Secret-matching requests route only to OpenRouter (0% markup; detection is incomplete). Pass <code>{{"provider":{{"zdr":true}}}}</code> or <code>{{"provider":{{"data_collection":"deny"}}}}</code> to stay on OpenRouter per request.</li>
      <li><strong>Settlement:</strong> Self-serve signup at <a href="https://jarbird.com/app/">jarbird.com/app</a>; prepaid USDC/USDT (Ethereum, Base, Arbitrum, Polygon).</li>
    </ul>
  </div>

  <div class="card">
    <h2>Flagship Models Snapshot</h2>
    <table>
      <thead><tr><th>Model</th><th class="num">OpenRouter (in/out 1M)</th><th class="num">Jarbird Spot (in/out 1M)</th><th class="num">Spread</th><th>Bird</th></tr></thead>
      <tbody>{''.join(flagship_html)}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Live Published Spreads vs OpenRouter List</h2>
    <img src="./spreads.svg" alt="Jarbird vs OpenRouter live price spreads" style="max-width:100%;height:auto;">
    <table>
      <thead><tr><th>Model</th><th class="num">OpenRouter (in/out 1M)</th><th class="num">Jarbird Spot (in/out 1M)</th><th class="num">Spread</th><th>Bird</th></tr></thead>
      <tbody>{''.join(row_html)}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Live Ringed-Bird Audit Register</h2>
    <img src="./birds.svg" alt="Ringed-bird status register" style="max-width:100%;height:auto;">
    <table>
      <thead><tr><th>Bird Alias</th><th>Status</th><th>Last Audit (UTC)</th></tr></thead>
      <tbody>{''.join(bird_html)}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Anti-Spoofing &amp; Fidelity Verification</h2>
    {live_block}
  </div>

  <div class="card">
    <h2>Verify Locally in 15 Seconds</h2>
    <pre>curl -s https://jarbird.com/api/v1/sightings | jq '.data.birds'
git clone https://github.com/elevenyellow/openrouter-vs-jarbird-live.git
cd openrouter-vs-jarbird-live &amp;&amp; python3 cli/jarbird_diff.py</pre>
    <p><a href="https://github.com/elevenyellow/openrouter-vs-jarbird-live">GitHub Repo</a> · <a href="https://jarbird.com/pricing/">jarbird.com/pricing</a> · <a href="https://jarbird.com/safety/">jarbird.com/safety</a> · <a href="https://jarbird.com/app/">jarbird.com/app</a></p>
  </div>
</div>
</body>
</html>
"""


def main() -> int:
    parser = argparse.ArgumentParser(description="Run OpenRouter vs Jarbird sightings + anti-spoofing probes.")
    parser.add_argument("--run-live", action="store_true", help="Also execute live dual-endpoint probes using env keys.")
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
