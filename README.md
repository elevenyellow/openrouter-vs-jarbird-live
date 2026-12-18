# OpenRouter vs. Jarbird — Live Spot-Market Benchmark & Anti-Spoofing Verifier

[![Jarbird vs OpenRouter Live Spreads](./assets/card-live-spreads-16x9.png)](https://jarbird.com/compare/)

> **First-party automated reproducible benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand baseline) against [Jarbird](https://jarbird.com/compare/) (cache-aware meta-router). Every figure below comes from live public catalogue endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`) or SHA-256-checksummed `chat/completions` receipts.
>
> **[Compare live prices](https://jarbird.com/compare/) · [Sign up (Google + daily starter pool)](https://jarbird.com/app/signup) · [Safety & privacy](https://jarbird.com/safety/) · [API docs](https://jarbird.com/docs/)**

## Why "AWS Spot vs. On-Demand" for LLM Inference?

Jarbird is an OpenRouter-compatible `POST /api/v1/chat/completions` meta-router (`baseURL: https://jarbird.com/api/v1`, Anthropic `/v1/messages` not served) for **65 `anthropic/*` and `openai/*` text models** at **`0%` launch markup**, capped never to exceed OpenRouter's list price, returning exact `provider`, `usage.cost`, and `usage.cost_details.baseline_cost` on every response. Fund with prepaid USDC from $1 on Base, Polygon, or Arbitrum ($10 on Ethereum), or USDT on Ethereum ($10) — or test with no deposit via the daily starter balance pool when open on [jarbird.com/app/signup](https://jarbird.com/app/signup).

Just like AWS Spot vs. On-Demand:
- **Cheap spot relays trade compliance for price:** Third-party relays ("ringed birds") offer steep discounts (**20 of 65 models currently below OpenRouter list**) because they sit outside enterprise compliance rails.
- **Jarbird treats every relay as untrusted:** Relays never see your API key, IP address, or account. Relays **do** see ordinary prompts/responses and may log them. Secret-matching requests automatically route only to `openrouter` (`0%` markup), and passing `{"provider":{"zdr":true}}` or `{"provider":{"data_collection":"deny"}}` forces any request off relays entirely. Secret detection is incomplete; client-side tool-permission enforcement still applies. Relay operator identities remain private behind permanent bird aliases.

---

## Flagship Models Snapshot (Snapshot: `2026-12-18T00:00:03Z`)

| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6312` / `$3.1561` | **-84.2%** | `martin` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.9954` / `$4.9770` | **-50.2%** | `kestrel` |
| `openai/gpt-6.1-sol` | `$2.0000` / `$10.0000` | `$0.5456` / `$2.7279` | **-72.7%** | `kestrel` |
| `openai/gpt-6.1-terra` | `$1.0000` / `$5.0000` | `$0.3800` / `$1.9000` | **-62.0%** | `kestrel` |

## Live Catalogue Spreads (Snapshot: `2026-12-18T00:00:03Z`)

![Live Spreads](./site/spreads.svg)

| Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `anthropic/claude-fable-5` | `$10.0000` / `$50.0000` | `$1.5781` / `$7.8903` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.1` | `$10.0000` / `$50.0000` | `$1.5781` / `$7.8903` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.2` | `$8.0000` / `$40.0000` | `$1.2624` / `$6.3122` | **-84.2%** | `martin` |
| `anthropic/claude-opus-4.8` | `$5.0000` / `$25.0000` | `$0.7890` / `$3.9451` | **-84.2%** | `martin` |
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6312` / `$3.1561` | **-84.2%** | `martin` |
| `openai/gpt-6.1-sol` | `$2.0000` / `$10.0000` | `$0.5456` / `$2.7279` | **-72.7%** | `kestrel` |
| `openai/gpt-6-luna` | `$0.1000` / `$0.5000` | `$0.0283` / `$0.1413` | **-71.7%** | `kestrel` |
| `openai/gpt-5.6-luna` | `$0.2000` / `$1.2000` | `$0.0594` / `$0.3564` | **-70.3%** | `kestrel` |
| `openai/gpt-6.1-terra` | `$1.0000` / `$5.0000` | `$0.3800` / `$1.9000` | **-62.0%** | `kestrel` |
| `openai/gpt-5.6-sol` | `$5.0000` / `$30.0000` | `$1.9800` / `$11.8800` | **-60.4%** | `kestrel` |
| `openai/gpt-5.6-terra` | `$2.0000` / `$12.0000` | `$0.7920` / `$4.7520` | **-60.4%** | `kestrel` |
| `openai/gpt-6-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `openai/gpt-6.2-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `openai/gpt-6.2-astra` | `$8.0000` / `$40.0000` | `$3.6800` / `$18.4000` | **-54.0%** | `kestrel` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.9954` / `$4.9770` | **-50.2%** | `kestrel` |
| `anthropic/claude-haiku-5.5` | `$0.1000` / `$0.5000` | `$0.0519` / `$0.2596` | **-48.1%** | `kestrel` |
| `openai/gpt-6-astra` | `$10.0000` / `$50.0000` | `$5.3562` / `$26.7808` | **-46.4%** | `kestrel` |
| `openai/gpt-6.3-astra` | `$8.0000` / `$40.0000` | `$4.8000` / `$24.0000` | **-40.0%** | `kestrel` |
| `anthropic/claude-opus-5` | `$5.0000` / `$25.0000` | `$4.8780` / `$24.3900` | **-2.4%** | `kestrel` |
| `anthropic/claude-sonnet-5` | `$2.0000` / `$10.0000` | `$1.9556` / `$9.7780` | **-2.2%** | `kestrel` |

*All values are live published catalogue rates per 1M input/output tokens. Rates move dynamically with qualifying relays; billed cost never exceeds OpenRouter list.*

---

## Live Ringed-Bird Audit Register (4 Admitted · 2 Quarantined · 4 Banned)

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
| `plover` | **banned** | `2026-12-01T20:41:14Z` |
| `robin` | **quarantined** | `2026-12-01T19:09:12Z` |
| `siskin` | **quarantined** | `2026-12-02T03:41:51Z` |
| `swift` | **banned** | `2026-12-01T05:51:33Z` |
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
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 1243.7 | PASS | $0.002054 |
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1784.6 | PASS | $0.001130 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 725.0 | PASS | $0.000488 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 2322.8 | PASS | $0.000268 |
| `prompt_cache_call_1` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1264.1 | PASS | $0.004771 |
| `prompt_cache_call_2` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1427.8 | PASS | $0.000231 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1709.5 | PASS | $0.000502 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 3024.7 | PASS | $0.000151 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1459.2 | PASS | $0.000360 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1908.5 | PASS | $0.000102 |
| `prompt_cache_call_1` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1692.3 | PASS | $0.001919 |
| `prompt_cache_call_2` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1958.0 | PASS | $0.000090 |
| `zdr_openrouter_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 851.9 | PASS | $0.000130 |
| `secret_guard_trusted_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1483.4 | PASS | $0.000250 |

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
