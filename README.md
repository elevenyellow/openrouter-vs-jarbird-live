# OpenRouter vs. Jarbird — Live Spot-Market Benchmark & Terminal Cost Auditor

[![Watch 13s Live Flagships Split-Flap Briefing — GPT-6.3 Astra, GPT-6.2 Astra, Claude Fable 5.2 & Opus 5.5](./assets/wave9_poster_splitflap.png)](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video)

> **Watch the 13s split-flap briefing + interactive overpayment receipt generator:** [elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video) · **Read the live flagship teardown:** [Why You Are Still Paying $8/$40 for GPT-6.3 Astra & Claude Fable 5.2 (telegra.ph)](https://telegra.ph/Why-You-Are-Still-Paying-840-for-GPT-63-Astra-and-Claude-Fable-52-Live-Spot-Relay-Teardown-12-18)
>
> **[Compare all 65 live models](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [Sign up (Google + daily starter pool)](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [Safety & relay privacy](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [API docs](https://jarbird.com/docs/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)**

[When does a warm cache beat cheaper input?](https://elevenyellow.github.io/openrouter-vs-jarbird-live/cache.html) · [Audit 14 calls in Colab](https://colab.research.google.com/github/elevenyellow/openrouter-vs-jarbird-live/blob/main/notebooks/route_receipts.ipynb) · Both demos work without an API key. [Try the OpenCode 1.19.6 configuration](./examples/opencode/).

**First-party automated reproducible benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand list baseline) against [Jarbird](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) (cache-aware meta-router, `0%` beta markup, capped at OpenRouter list). Every number below comes from live public endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`).

## Live Flagship Models Snapshot (Snapshot: `2026-12-20T00:09:48Z`)

| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Cache Read (JB vs OR) | Spread |
|---|---:|---:|---:|---:|
| `openai/gpt-6.3-astra` | `$8.00` / `$40.00` | **`$4.80` / `$24.00`** | `$0.24` vs `$0.40` | **-40.0%** |
| `openai/gpt-6.2-astra` | `$8.00` / `$40.00` | **`$3.20` / `$16.00`** | `$0.16` vs `$0.40` | **-60.0%** |
| `openai/gpt-6.2-sol` | `$2.00` / `$10.00` | **`$0.80` / `$4.00`** | `$0.040` vs `$0.10` | **-60.0%** |
| `anthropic/claude-fable-5.2` | `$8.00` / `$40.00` | **`$1.26` / `$6.31`** | `$0.032` vs `$0.20` | **-84.2%** |
| `anthropic/claude-opus-5.5` | `$4.00` / `$20.00` | **`$0.63` / `$3.15`** | `$0.032` vs `$0.20` | **-84.2%** |
| `anthropic/claude-sonnet-5.5` | `$2.00` / `$10.00` | **`$0.48` / `$2.38`** | `$0.048` vs `$0.10` | **-76.2%** |

*Live published catalogue rates per 1M input/output tokens (`21 of 65` models below OpenRouter list at `0%` beta markup). Spot spreads move as relay liquidity shifts; billed cost never exceeds OpenRouter list.*

---

## 1-Line Terminal Overpayment Auditor (Zero Dependencies, No Keys Needed)

Audit live `GET https://jarbird.com/api/v1/sightings` spreads — or parse your exported OpenRouter usage CSV 100% locally (reads zero API keys or env secrets):

```bash
# Python 3 (stdlib only)
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3 - --model openai/gpt-6.3-astra --spend 800
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3 - --csv openrouter_activity.csv

# Node 20+ (zero dependencies)
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node - --model openai/gpt-6.2-astra --spend 800 --plain
```

## Scope, Privacy & Funding (Plain Truth)

- **Endpoint scope:** `POST https://jarbird.com/api/v1/chat/completions` (`base_url: "https://jarbird.com/api/v1"`) for **65 `anthropic/*` and `openai/*` text models** only (Anthropic `/v1/messages` is not served). Every response returns inline `usage.cost` and `usage.cost_details.baseline_cost`.
- **Honest relay privacy:** Third-party discount relays never see your API key, IP, or account, **but they DO see and may log ordinary prompts and completions**. Do not send private PII, production secrets, or confidential code to discount relays. Pass `{"provider": {"zdr": true}}` or `{"provider": {"data_collection": "deny"}}` to force sensitive requests to OpenRouter only (`0%` beta markup, no third-party discount relays). Full limits: [jarbird.com/safety](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships).
- **Funding & starter balance:** Prepaid **USDC from `$1`** on Base, Polygon, or Arbitrum; **`$10` minimum** on Ethereum mainnet for USDC or USDT (USDT is Ethereum-only). A daily starter pool (`$5–$20` when daily capacity is open) is available in-app via Google sign-in at [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships).

---

## Live Relay Admission Gate (5 Admitted · 1 Quarantined · 4 Banned)

[![Jarbird Relay Audit Gate](./assets/card-unhinged-cctv.png)](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)

Jarbird runs continuous canary and quality probes before admitting any upstream relay. Inspect the live public admission feed directly:

```bash
curl -s https://jarbird.com/api/v1/sightings | jq '{prices_as_of: .data.prices_as_of, counts: (.data.birds | group_by(.status) | map({(.[0].status): length}) | add)}'
```

---

## Full Live Catalogue Spreads (Snapshot: `2026-12-20T00:09:48Z`)

![Live Spreads](./site/spreads.svg)

| Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread |
|---|---:|---:|---:|
| `openai/gpt-6-luna` | `$0.10` / `$0.50` | `$0.015` / `$0.075` | **-85.0%** |
| `anthropic/claude-fable-5` | `$10.00` / `$50.00` | `$1.58` / `$7.89` | **-84.2%** |
| `anthropic/claude-fable-5.1` | `$10.00` / `$50.00` | `$1.58` / `$7.89` | **-84.2%** |
| `anthropic/claude-fable-5.2` | `$8.00` / `$40.00` | `$1.26` / `$6.31` | **-84.2%** |
| `anthropic/claude-opus-4.8` | `$5.00` / `$25.00` | `$0.79` / `$3.94` | **-84.2%** |
| `anthropic/claude-opus-5.5` | `$4.00` / `$20.00` | `$0.63` / `$3.15` | **-84.2%** |
| `anthropic/claude-haiku-5.5` | `$0.10` / `$0.50` | `$0.024` / `$0.12` | **-76.2%** |
| `anthropic/claude-opus-5` | `$5.00` / `$25.00` | `$1.19` / `$11.93` | **-76.2%** |
| `anthropic/claude-sonnet-5` | `$2.00` / `$10.00` | `$0.48` / `$2.38` | **-76.2%** |
| `anthropic/claude-sonnet-5.5` | `$2.00` / `$10.00` | `$0.48` / `$2.38` | **-76.2%** |
| `openai/gpt-6.1-sol` | `$2.00` / `$10.00` | `$0.55` / `$2.77` | **-72.3%** |
| `openai/gpt-6.1-terra` | `$1.00` / `$5.00` | `$0.38` / `$1.90` | **-62.0%** |
| `openai/gpt-5.6-luna` | `$0.20` / `$1.20` | `$0.080` / `$0.48` | **-60.0%** |
| `openai/gpt-5.6-sol` | `$5.00` / `$30.00` | `$2.00` / `$12.00` | **-60.0%** |
| `openai/gpt-5.6-terra` | `$2.00` / `$12.00` | `$0.80` / `$4.80` | **-60.0%** |
| `openai/gpt-6-sol` | `$2.00` / `$10.00` | `$0.80` / `$4.00` | **-60.0%** |
| `openai/gpt-6.2-astra` | `$8.00` / `$40.00` | `$3.20` / `$16.00` | **-60.0%** |
| `openai/gpt-6.2-sol` | `$2.00` / `$10.00` | `$0.80` / `$4.00` | **-60.0%** |
| `openai/gpt-6-astra` | `$10.00` / `$50.00` | `$5.36` / `$26.78` | **-46.4%** |
| `openai/gpt-6.3-astra` | `$8.00` / `$40.00` | `$4.80` / `$24.00` | **-40.0%** |

---

## Fidelity & Quality Verification Probes

Price and latency alone do **not** prove quality parity. Our `--run-live` suite checks:
1. **Strict Tool-Call Fidelity** (`temperature=0`, schema-validated multi-arg tool calling)
2. **Deterministic Code-Bug Parity** (`temperature=0`, exact line + operator fix)
3. **Prompt-Cache Affinity** (repeated prefix + `cache_control: ephemeral` checking `cached_tokens` & lower `usage.cost`)
4. **`provider.zdr: true` OpenRouter Routing** & **Synthetic Secret-Guard Fallback**

| Probe | Model | Endpoint | HTTP | Latency (ms) | Passed | `usage.cost` |
|---|---|---|---:|---:|---|---:|
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 1127.1 | PASS | $0.002054 |
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1425.4 | PASS | $0.001333 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 691.2 | PASS | $0.000488 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1020.4 | PASS | $0.000317 |
| `prompt_cache_call_1` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1092.8 | PASS | $0.005629 |
| `prompt_cache_call_2` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1067.1 | PASS | $0.000273 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1623.2 | PASS | $0.000502 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1841.1 | PASS | $0.000326 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1504.4 | PASS | $0.000350 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 2256.1 | PASS | $0.000435 |
| `prompt_cache_call_1` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1161.4 | PASS | $0.004157 |
| `prompt_cache_call_2` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1304.0 | PASS | $0.000201 |
| `zdr_openrouter_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 978.0 | PASS | $0.000130 |
| `secret_guard_trusted_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1353.3 | PASS | $0.000250 |

---

## Reproduce This Benchmark Yourself in 15 Seconds

```bash
git clone https://github.com/elevenyellow/openrouter-vs-jarbird-live.git
cd openrouter-vs-jarbird-live

# 1. Refresh live sightings & catalogue spreads (no API keys required):
python3 bench/run_probe.py

# 2. Run side-by-side fidelity + usage.cost diff with your own keys:
export OPENROUTER_API_KEY="sk-or-..."
export JARBIRD_API_KEY="jb-..."
python3 cli/jarbird_diff.py --model anthropic/claude-sonnet-5.5
```

- **Live Comparator:** [jarbird.com/compare](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)
- **Live Teardown Article:** [GPT-6.3 Astra & Claude Fable 5.2 Spot-Relay Teardown (telegra.ph)](https://telegra.ph/Why-You-Are-Still-Paying-840-for-GPT-63-Astra-and-Claude-Fable-52-Live-Spot-Relay-Teardown-12-18)
- **Safety & Privacy Limits:** [jarbird.com/safety](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)
- **Self-Serve Signup:** [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)
