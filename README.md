# OpenRouter vs. Jarbird — Live Spot-Market Benchmark & Anti-Spoofing Verifier

> **First-party automated reproducible benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand baseline) against [Jarbird](https://jarbird.com) (cache-aware spot-market meta-router). Every figure below comes from live public catalogue endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`) or SHA-256-checksummed `chat/completions` receipts.

## Why "AWS Spot vs. On-Demand" for LLM Inference?

Jarbird is an OpenRouter-compatible meta-router (`baseURL: https://jarbird.com/api/v1`) serving **65 `anthropic/*` and `openai/*` text models** at **`0%` launch markup**, capped never to exceed OpenRouter's list price, returning exact `usage.cost` on every response.

Just like AWS Spot vs. On-Demand:
- **Cheap spot relays trade compliance for price:** Third-party relays ("ringed birds") offer steep discounts (**20 of 65 models currently below OpenRouter list**) because they sit outside enterprise compliance rails.
- **Jarbird treats every relay as untrusted:** Relays never see your API key, IP address, or account. Relays **do** see ordinary prompts/responses and may log them. Secret-matching requests automatically route only to `openrouter` (`0%` markup), and passing `{"provider":{"zdr":true}}` or `{"provider":{"data_collection":"deny"}}` forces any request off relays entirely. Secret detection is incomplete; client-side tool-permission enforcement still applies. Relay operator identities remain private behind permanent bird aliases.

---

## Flagship Models Snapshot (Snapshot: `2026-12-17T10:03:35Z`)

| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6320` / `$3.1600` | **-84.2%** | `martin` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.8280` / `$4.1399` | **-58.6%** | `kestrel` |
| `openai/gpt-6.1-sol` | `$2.0000` / `$10.0000` | `$0.5283` / `$2.6414` | **-73.6%** | `kestrel` |
| `openai/gpt-6.1-terra` | `$1.0000` / `$5.0000` | `$0.3800` / `$1.9000` | **-62.0%** | `kestrel` |

## Live Catalogue Spreads (Snapshot: `2026-12-17T10:03:35Z`)

![Live Spreads](./site/spreads.svg)

| Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `openai/gpt-6-luna` | `$0.1000` / `$0.5000` | `$0.0060` / `$0.0299` | **-94.0%** | `kestrel` |
| `anthropic/claude-fable-5` | `$10.0000` / `$50.0000` | `$1.5800` / `$7.9000` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.1` | `$10.0000` / `$50.0000` | `$1.5800` / `$7.9000` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.2` | `$8.0000` / `$40.0000` | `$1.2640` / `$6.3200` | **-84.2%** | `martin` |
| `anthropic/claude-opus-4.8` | `$5.0000` / `$25.0000` | `$0.7900` / `$3.9500` | **-84.2%** | `martin` |
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6320` / `$3.1600` | **-84.2%** | `martin` |
| `openai/gpt-5.6-luna` | `$0.2000` / `$1.2000` | `$0.0404` / `$0.2422` | **-79.8%** | `kestrel` |
| `openai/gpt-6.1-sol` | `$2.0000` / `$10.0000` | `$0.5283` / `$2.6414` | **-73.6%** | `kestrel` |
| `openai/gpt-6.1-terra` | `$1.0000` / `$5.0000` | `$0.3800` / `$1.9000` | **-62.0%** | `kestrel` |
| `openai/gpt-5.6-sol` | `$5.0000` / `$30.0000` | `$1.9800` / `$11.8800` | **-60.4%** | `kestrel` |
| `openai/gpt-5.6-terra` | `$2.0000` / `$12.0000` | `$0.7920` / `$4.7520` | **-60.4%** | `kestrel` |
| `openai/gpt-6-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `openai/gpt-6.2-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.8280` / `$4.1399` | **-58.6%** | `kestrel` |
| `openai/gpt-6.2-astra` | `$8.0000` / `$40.0000` | `$3.6800` / `$18.4000` | **-54.0%** | `kestrel` |
| `openai/gpt-6-astra` | `$10.0000` / `$50.0000` | `$5.3562` / `$26.7808` | **-46.4%** | `kestrel` |
| `openai/gpt-6.3-astra` | `$8.0000` / `$40.0000` | `$4.4800` / `$22.4000` | **-44.0%** | `kestrel` |
| `anthropic/claude-haiku-5.5` | `$0.1000` / `$0.5000` | `$0.0571` / `$0.2855` | **-42.9%** | `kestrel` |
| `anthropic/claude-opus-5` | `$5.0000` / `$25.0000` | `$4.0030` / `$20.0150` | **-19.9%** | `kestrel` |
| `anthropic/claude-sonnet-5` | `$2.0000` / `$10.0000` | `$1.6800` / `$8.4000` | **-16.0%** | `kestrel` |

*All values are live published catalogue rates per 1M input/output tokens. Rates move dynamically with qualifying relays; billed cost never exceeds OpenRouter list.*

---

## Live Ringed-Bird Audit Register (4 Admitted · 4 Quarantined · 2 Banned)

Verify directly right now:
```bash
curl -s https://jarbird.com/api/v1/sightings | jq '.data.birds'
```

![Ringed Bird Register](./site/birds.svg)

| Bird Alias | Status | Last Audit (UTC) |
|---|---|---|
| `finch` | **banned** | `2026-11-04T07:31:24Z` |
| `kestrel` | **admitted** | `2026-12-08T04:16:53Z` |
| `linnet` | **admitted** | `2026-12-08T03:31:05Z` |
| `martin` | **admitted** | `2026-12-04T20:36:02Z` |
| `plover` | **quarantined** | `2026-12-01T20:41:14Z` |
| `robin` | **quarantined** | `2026-12-01T19:09:12Z` |
| `siskin` | **quarantined** | `2026-12-02T03:41:51Z` |
| `swift` | **quarantined** | `2026-12-01T05:51:33Z` |
| `tern` | **admitted** | `2026-12-01T06:19:50Z` |
| `wren` | **banned** | `2026-11-06T14:39:14Z` |

---

## Anti-Spoofing & Fidelity Verification Probes

Price and latency alone do **not** prove model authenticity (a smaller spoofed model is also faster and cheaper). Our `--run-live` suite checks:
1. **Strict Tool-Call Fidelity** (`temperature=0`, schema-validated multi-arg tool calling)
2. **Deterministic Code-Bug Parity** (`temperature=0`, exact line + operator fix)
3. **Prompt-Cache Affinity** (repeated prefix + `cache_control: ephemeral` checking `cached_tokens` & lower `usage.cost`)
4. **`provider.zdr: true` OpenRouter Routing** & **Synthetic Secret-Guard Fallback**

| Probe | Model | Endpoint | HTTP | Latency (ms) | Passed | `usage.cost` |
|---|---|---|---:|---:|---|---:|
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 1157.1 | PASS | $0.002054 |
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1653.4 | PASS | $0.001232 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 730.8 | PASS | $0.000488 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1361.2 | PASS | $0.000293 |
| `prompt_cache_call_1` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1768.8 | PASS | $0.005205 |
| `prompt_cache_call_2` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1026.2 | PASS | $0.000252 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1991.0 | PASS | $0.000502 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 2434.7 | PASS | $0.000140 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1595.4 | PASS | $0.000360 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 2536.8 | PASS | $0.000095 |
| `prompt_cache_call_1` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 3503.8 | PASS | $0.001791 |
| `prompt_cache_call_2` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1941.6 | PASS | $0.000084 |
| `zdr_openrouter_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1032.1 | PASS | $0.000130 |
| `secret_guard_trusted_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1554.8 | PASS | $0.000250 |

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
