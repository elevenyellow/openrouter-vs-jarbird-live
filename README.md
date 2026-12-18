# OpenRouter vs. Jarbird — Live Spot-Market Benchmark & Anti-Spoofing Verifier

[![Jarbird Relay Audit CCTV](./assets/card-unhinged-cctv.png)](https://elevenyellow.github.io/openrouter-vs-jarbird-live/)

> **First-party automated reproducible benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand baseline) against [Jarbird](https://jarbird.com/compare/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6) (cache-aware meta-router). Every figure below comes from live public catalogue endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`) or SHA-256-checksummed `chat/completions` receipts.
>
> **[Compare live prices](https://jarbird.com/compare/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6) · [Sign up (Google + daily starter pool)](https://jarbird.com/app/signup?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6) · [Safety & privacy](https://jarbird.com/safety/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6) · [API docs](https://jarbird.com/docs/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6)**

## 1-Line Terminal Overpayment Auditor (Zero Dependencies, No Keys Needed)

Run a live spread audit against `GET https://jarbird.com/api/v1/sightings` (or parse your exported OpenRouter usage CSV 100% locally — reads zero API keys or env secrets):

```bash
# Python 3 (stdlib only)
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3
# Audit GPT-6.3 Astra, GPT-6.2 Astra, Claude Fable 5.2, Opus 5.5, or your local CSV export:
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3 - --model openai/gpt-6.3-astra --spend 800
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3 - --spend 300
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.py | python3 - --csv openrouter_activity.csv

# Node 20+ (zero dependencies)
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node
curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node - --model openai/gpt-6.2-astra --spend 800 --plain
```

## Why "AWS Spot vs. On-Demand" for LLM Inference?

Jarbird is an OpenRouter-compatible `POST /api/v1/chat/completions` meta-router (`baseURL: https://jarbird.com/api/v1`, Anthropic `/v1/messages` not served) for **65 `anthropic/*` and `openai/*` text models** at **`0%` launch markup**, capped never to exceed OpenRouter's list price, returning exact `provider`, `usage.cost`, and `usage.cost_details.baseline_cost` on every response. Fund with prepaid USDC from $1 on Base, Polygon, or Arbitrum ($10 on Ethereum), or USDT on Ethereum ($10) — or test with no deposit via the daily starter balance pool when open on [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6).

Just like AWS Spot vs. On-Demand:
- **Cheap spot relays trade compliance for price:** Third-party relays ("ringed birds") offer steep discounts (**20 of 65 models currently below OpenRouter list**) because they sit outside enterprise compliance rails.
- **Jarbird treats every relay as untrusted:** Relays never see your API key, IP address, or account. Relays **do** see ordinary prompts/responses and may log them. Secret-matching requests automatically route only to `openrouter` (`0%` markup), and passing `{"provider":{"zdr":true}}` or `{"provider":{"data_collection":"deny"}}` forces any request off relays entirely. Secret detection is incomplete; client-side tool-permission enforcement still applies. Relay operator identities remain private behind permanent bird aliases.

---

## Latest Flagship Models Snapshot (Snapshot: `2026-12-18T07:17:42Z`)

| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `openai/gpt-6.3-astra` | `$8.0000` / `$40.0000` | `$6.0800` / `$30.4000` | **-24.0%** | `kestrel` |
| `openai/gpt-6.2-astra` | `$8.0000` / `$40.0000` | `$3.2000` / `$16.0000` | **-60.0%** | `kestrel` |
| `openai/gpt-6.2-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `anthropic/claude-fable-5.2` | `$8.0000` / `$40.0000` | `$1.2624` / `$6.3122` | **-84.2%** | `martin` |
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6312` / `$3.1561` | **-84.2%** | `martin` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.9109` / `$4.5547` | **-54.5%** | `kestrel` |

## Live Catalogue Spreads (Snapshot: `2026-12-18T07:17:42Z`)

![Live Spreads](./site/spreads.svg)

| Model | OpenRouter List (in / out per 1M) | Jarbird Live Spot (in / out per 1M) | Spread | Active Bird |
|---|---:|---:|---:|---|
| `openai/gpt-6-luna` | `$0.1000` / `$0.5000` | `$0.0114` / `$0.0572` | **-88.6%** | `kestrel` |
| `anthropic/claude-fable-5` | `$10.0000` / `$50.0000` | `$1.5781` / `$7.8903` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.1` | `$10.0000` / `$50.0000` | `$1.5781` / `$7.8903` | **-84.2%** | `martin` |
| `anthropic/claude-fable-5.2` | `$8.0000` / `$40.0000` | `$1.2624` / `$6.3122` | **-84.2%** | `martin` |
| `anthropic/claude-opus-4.8` | `$5.0000` / `$25.0000` | `$0.7890` / `$3.9451` | **-84.2%** | `martin` |
| `anthropic/claude-opus-5.5` | `$4.0000` / `$20.0000` | `$0.6312` / `$3.1561` | **-84.2%** | `martin` |
| `openai/gpt-6.1-sol` | `$2.0000` / `$10.0000` | `$0.5387` / `$2.6934` | **-73.1%** | `kestrel` |
| `openai/gpt-5.6-luna` | `$0.2000` / `$1.2000` | `$0.0594` / `$0.3564` | **-70.3%** | `kestrel` |
| `openai/gpt-6.1-terra` | `$1.0000` / `$5.0000` | `$0.3762` / `$1.8810` | **-62.4%** | `kestrel` |
| `openai/gpt-5.6-sol` | `$5.0000` / `$30.0000` | `$1.9800` / `$11.8800` | **-60.4%** | `kestrel` |
| `openai/gpt-5.6-terra` | `$2.0000` / `$12.0000` | `$0.7920` / `$4.7520` | **-60.4%** | `kestrel` |
| `openai/gpt-6-sol` | `$2.0000` / `$10.0000` | `$0.7920` / `$3.9600` | **-60.4%** | `kestrel` |
| `openai/gpt-6.2-astra` | `$8.0000` / `$40.0000` | `$3.2000` / `$16.0000` | **-60.0%** | `kestrel` |
| `openai/gpt-6.2-sol` | `$2.0000` / `$10.0000` | `$0.8000` / `$4.0000` | **-60.0%** | `kestrel` |
| `anthropic/claude-sonnet-5.5` | `$2.0000` / `$10.0000` | `$0.9109` / `$4.5547` | **-54.5%** | `kestrel` |
| `anthropic/claude-haiku-5.5` | `$0.1000` / `$0.5000` | `$0.0486` / `$0.2432` | **-51.4%** | `kestrel` |
| `openai/gpt-6-astra` | `$10.0000` / `$50.0000` | `$5.3562` / `$26.7808` | **-46.4%** | `kestrel` |
| `openai/gpt-6.3-astra` | `$8.0000` / `$40.0000` | `$6.0800` / `$30.4000` | **-24.0%** | `kestrel` |
| `anthropic/claude-sonnet-5` | `$2.0000` / `$10.0000` | `$1.7428` / `$8.7140` | **-12.9%** | `kestrel` |
| `anthropic/claude-opus-5` | `$5.0000` / `$25.0000` | `$4.7950` / `$23.9750` | **-4.1%** | `kestrel` |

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

_Live dual-endpoint probes (`--run-live`) append SHA-256 receipts under `receipts/` once funded benchmark keys are attached. Meanwhile, run `python3 cli/jarbird_diff.py` with your own OpenRouter & Jarbird keys to verify parity locally._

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

- **Live Pricing:** [jarbird.com/pricing](https://jarbird.com/pricing/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6)
- **Safety & Audit Register:** [jarbird.com/safety](https://jarbird.com/safety/?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6)
- **Self-Serve Signup (Google / passkey; prepaid USDC from $1 on Base/Polygon/Arbitrum, Ethereum USDC/USDT from $10):** [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=gh_repo&utm_medium=readme&utm_campaign=wave6)
