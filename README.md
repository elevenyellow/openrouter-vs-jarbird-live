# OpenRouter vs. Jarbird — Developer examples and API cost calculator

[![Jarbird models](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fmodels%3Flimit%3D1000&query=%24.total_count&label=Jarbird%20models&suffix=%20SKUs&color=1f6feb)](https://jarbird.com/models/)
[![Jarbird beta markup](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.markup_rate&label=Jarbird%20beta%20markup&suffix=%25&color=2da44e)](https://jarbird.com/compare/)
[![Sightings feed](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.prices_as_of&label=Sightings%20feed&color=0969da)](https://jarbird.com/compare/)
[![elevenyellow/openrouter-vs-jarbird-live MCP server](https://glama.ai/mcp/servers/elevenyellow/openrouter-vs-jarbird-live/badges/score.svg)](https://glama.ai/mcp/servers/elevenyellow/openrouter-vs-jarbird-live)

[Jarbird](https://jarbird.com/) is an OpenRouter-compatible, cache-aware LLM API router (`base_url: "https://jarbird.com/api/v1"`, plus native Anthropic Messages at `https://jarbird.com/anthropic` and OpenAI Responses at `https://jarbird.com/api/v1/responses`) that routes eligible Claude (including **Claude Opus 5.6 & Sonnet 5.6**) and GPT text requests to audited lower-cost relays at `0%` beta markup, capped at [OpenRouter list prices](https://jarbird.com/compare/). Accounts fund with prepaid native USDC (`$1` minimum on Base, Polygon, or Arbitrum; `$10` minimum on Ethereum) or Ethereum USDT (`$10` minimum) at `0%` deposit fee, with verifiable receipts in [`receipts.json`](https://jarbird.com/evidence/receipts.json).

[Open the client-side CSV Bill Autopsy](https://jarbird.com/bill-diff/?utm_source=github&utm_medium=readme&utm_campaign=bill_diff_crosslink) · [Open the cost calculator](https://jarbird.com/calculator/?utm_source=github&utm_medium=readme&utm_campaign=bill_diff_crosslink) · [Download the developer kit and checksum](https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag/developer-kit-2026-12-20)

```bash
# Audit your actual last 30 days of local Claude Code usage (100% local, zero telemetry, no API key)
brew install elevenyellow/tap/openrouter-bill-diff && openrouter-bill-diff --claude-code
# Or run directly with npx (v0.2.1 release tarball):
npx -y https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/download/v0.3.1/openrouter-bill-diff-0.2.1.tgz --claude-code --demo
```

<!-- LIVE-SPREADS-START -->
### Live Flagship Spreads (`2027-01-02T12:56:14Z`, `0%` beta markup)

| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings | Cache Read (JB / OR) |
| --- | --- | --- | --- | --- |
| [`anthropic/claude-opus-5.6`](https://jarbird.com/docs/models/anthropic/claude-opus-5.6/) | $4.00 / $20.00 | **$1.99 / $9.93** | **-50.4%** | $0.099 / $0.200 |
| [`anthropic/claude-sonnet-5.6`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.6/) | $2.00 / $10.00 | **$0.993 / $4.96** | **-50.4%** | $0.050 / $0.100 |
| [`anthropic/claude-opus-5.5`](https://jarbird.com/docs/models/anthropic/claude-opus-5.5/) | $4.00 / $20.00 | **$2.57 / $12.63** | **-36.6%** | $0.129 / $0.200 |
| [`anthropic/claude-sonnet-5.5`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/) | $2.00 / $10.00 | **$1.31 / $6.54** | **-34.6%** | $0.065 / $0.100 |
| [`openai/gpt-6.3-astra`](https://jarbird.com/docs/models/openai/gpt-6.3-astra/) | $8.00 / $40.00 | **$8.00 / $40.00** | **0.0% (list-capped)** | $0.400 / $0.400 |
| [`openai/gpt-6.1-sol`](https://jarbird.com/docs/models/openai/gpt-6.1-sol/) | $2.00 / $10.00 | **$1.39 / $6.93** | **-30.7%** | $0.069 / $0.100 |

_Auto-updated daily at 13:05 UTC from [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings). Full table in [`LIVE-PRICES.md`](./LIVE-PRICES.md). Ordinary relays may observe prompts; pass `{"provider": {"zdr": true}}` to pin sensitive traffic to OpenRouter ZDR ([safety](https://jarbird.com/safety/))._
<!-- LIVE-SPREADS-END -->

The browser calculator uses the `2026-12-20T00:09:48Z` price snapshot. The kit’s `calculator.html` has its own dated rates. Neither needs an API key. If no lower-priced route qualifies, a request can cost the full OpenRouter list price.

> **[Audit your OpenRouter CSV in browser](https://jarbird.com/bill-diff/?utm_source=github&utm_medium=readme&utm_campaign=bill_diff_crosslink) · [Compare live rates](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [Create a Jarbird account](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [Safety & relay privacy](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) · [API docs](https://jarbird.com/docs/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)**

[Switch from OpenRouter and check your first bill](https://jarbird.com/docs/openrouter-migration/?utm_source=gh_pages&utm_medium=guide&utm_campaign=d3migrate) · [Estimate cache writes, hits and misses](https://jarbird.com/pricing/prompt-caching/?utm_source=gh_pages&utm_medium=calculator&utm_campaign=d3cache)

## Run locally without a key

[Run the cost comparison without signing in](https://jupyter.org/try-jupyter/lab/?fromURL=https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/09d8259cb796240ee3fb11d62815276bef8eeb4f/notebooks/compare_openrouter_charges.ipynb) in JupyterLite. Select **Python (Pyodide)**, then **Run → Run All Cells**. Use synthetic data only.

**Install without cloning** · [Node.js 22.14+ CLI for saved SSE responses](https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag/stream-receipt-v0.1.0) · [Python 3.10+ tools for JSONL receipts and CSV estimates](https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag/receipts-v0.1.0). Before installing, compare the file’s SHA-256 checksum with the one in its signed Git tag.

- **[What might my calls cost?](./examples/openrouter-csv/)** Reprice a redacted CSV using a dated snapshot for eight models.
- **[What does LiteLLM send?](./examples/litellm/migration/)** Compare model IDs, reasoning settings and output limits across adapters.
- **[Where is the streaming cost?](./examples/vercel-ai-sdk/streaming/)** Replay a synthetic Vercel AI SDK stream, [try four cases in your browser](https://elevenyellow.github.io/openrouter-vs-jarbird-live/stream-receipt.html) or [check a saved SSE response with Node.js](./npm/).
- **[Is my agent’s reported input growing?](./examples/session-input/)** Check input growth and cache coverage from token counts alone.
- **[How do I track OpenAI Python costs without saving replies?](./examples/receipt-audit/)** Keep the billing fields and [audit JSONL with the offline CLI](./cli/install.md).

[Request a cost or migration example on GitHub](https://github.com/elevenyellow/openrouter-vs-jarbird-live/issues/new?template=openrouter-example.yml). Choose your client and a test case. The issue is public, so leave out keys, prompts and receipts.

<details>
<summary>Postman, OpenAPI and more SDK checks</summary>

- **Estimate costs** · [Replay one model offline](./cli/) · [Find the cache break-even point](https://elevenyellow.github.io/openrouter-vs-jarbird-live/cache.html)
- **List a model** · [OpenCode v2](./examples/opencode-v2/) · [OpenCode v1](./examples/opencode/) · [Generate Pi models.json](./examples/pi/)
- **Check endpoint capabilities** · [Tools and structured output](./examples/model-discovery/) · [OpenAPI](./site/catalog.openapi.json) · [Postman guide](./examples/postman/) · [Collection JSON](./site/catalog.postman_collection.json)
- **Check a receipt** · [LiteLLM](./examples/litellm/) · [Vercel AI SDK](./examples/vercel-ai-sdk/) · [Claude reasoning settings](./examples/reasoning-effort/)
- **Audit a run** · [Check a Promptfoo cost threshold](./examples/promptfoo/) · [Compare two Inspect AI runs](./examples/inspect-ai/) · [Audit 14 calls in Colab](https://colab.research.google.com/github/elevenyellow/openrouter-vs-jarbird-live/blob/main/notebooks/route_receipts.ipynb)

</details>

## MCP server, GitHub Action, Agent Skill, browser overlay & workflow templates

Drop-in open-source integrations for comparing live public prices, diffing OpenRouter bills, and routing non-PII traffic with an explicit Zero Data Retention (`{"provider": {"zdr": true}}`) split:

- **[OpenRouter vs. Jarbird Live Spreads & Bill-Diff Web App](./spaces/openrouter-live-spreads/)** ([Open live on GitHub Pages](https://elevenyellow.github.io/openrouter-vs-jarbird-live/live-spreads.html)) & **[Hugging Face Static Space Monitor](./integrations/huggingface-space/)** — Zero-backend static calculators (`sdk: static`) comparing live OpenRouter list prices against Jarbird admitted relay spot rates with an interactive monthly spend & prompt-cache hit slider.
- **[Daily Live Price Tracker (`LIVE-PRICES.md`)](./LIVE-PRICES.md)** — Auto-updated daily at `13:05 UTC` via [`.github/workflows/update-live-spreads.yml`](./.github/workflows/update-live-spreads.yml) with [`data/live-spreads.json`](./data/live-spreads.json) powering embeddable Shields.io badges.
- **[Japanese Engineering Guides (`content/zenn-articles/`)](./content/zenn-articles/)** — Ready-to-sync Zenn / Qiita deep-dives on Claude 5.6 prompt-cache break-even math and AI coding-agent cost optimization with `provider.zdr: true` separation.
- **Homebrew CLI (`openrouter-bill-diff` & `jarbird-audit`)** — Install the zero-API-key local Claude Code / Codex bill auditor and cost-audit CLIs directly from [`elevenyellow/homebrew-tap`](https://github.com/elevenyellow/homebrew-tap): `brew install elevenyellow/tap/openrouter-bill-diff` or `brew install elevenyellow/tap/jarbird-audit`
- **[Coinbase AgentKit + Base USDC Dual-Lane Routing Cookbook](./examples/coinbase-agentkit-jarbird/)** - Ready-to-run dual-lane cost router for Base/x402/AgentKit agents (`baseURL: "https://jarbird.com/api/v1"`, `$1` min Base USDC with `0%` deposit fee, automatic `provider: { zdr: true }` lane for wallet/signing prompts).
- **[`@openrouter/agent` Drop-In Example](./examples/openrouter-agent/)** — Tested TypeScript/Node integration showing the 1-line `serverURL: "https://jarbird.com/api/v1"` (`client.chat.send`) swap for `@openrouter/agent` / `@openrouter/sdk`, dual-lane `provider: { zdr: true }` routing, and `/api/v1/responses` support.
- **[`openrouter-bill-diff` MCP Server & CLI (`v0.2.1`)](./packages/openrouter-bill-diff/)** — Zero-dependency Node.js (`>=20`) CLI & Official MCP Registry server (`io.github.elevenyellow/openrouter-bill-diff`, Glama `Dockerfile`, `readOnlyHint` annotations) with 1-command local Claude Code / Codex bill audit (`npx openrouter-bill-diff --claude-code` / `audit_claude_code_bill`), `compare_model_prices`, cache-aware `diff_openrouter_bill`, and `check_relay_audit_status`. No API key required.
- **[OpenRouter vs. Jarbird GitHub Action](./actions/openrouter-bill-diff/)** ([Standalone Marketplace repo](https://github.com/elevenyellow/openrouter-bill-diff-action): `uses: elevenyellow/openrouter-bill-diff-action@v1`) — Zero-API-key Node 20 PR check scanning config/diff model IDs against live Jarbird sightings, flagging Gemini 3.8 Flash's Jan 1 doubling, GPT-6.3 Astra's `>272K` context cliff, and OpenRouter top-up fees, with optional `referral-code` (`vars.JARBIRD_REF`) support.
- **[`jarbird-cost-guard` Pure-Markdown Agent Skill](./skills/jarbird-cost-guard/SKILL.md)** — Zero-binary, zero-telemetry skill (`npx skills add elevenyellow/openrouter-vs-jarbird-live`, also published in [`/.well-known/agent-skills/index.json`](https://jarbird.com/.well-known/agent-skills/index.json)) teaching Claude Code, Cursor, Cline, Roo Code, OpenCode, Goose, and OpenClaw to audit live spreads, cost cliffs, prompt-cache crossover, and `provider.zdr: true` safety.
- **[OpenRouter Spread Overlay MV3 Browser Extension](./extensions/openrouter-spread-overlay/)** — Zero-tracking Chrome & Firefox MV3 extension (`<200 LOC`) overlaying live Jarbird `0%`-markup rates vs. OpenRouter fee-adjusted pricing inline on `openrouter.ai/models`.
- **[Jarbird Live Spreads VS Code / Open VSX Extension](./extensions/vscode-jarbird-spreads/)** — Zero-dependency, zero-API-key status bar & QuickPick extension for VS Code, Cursor, Windsurf, and VSCodium showing live Claude 5.6 / GPT / Gemini spreads, `:batch` & cache rates, and 1-click Base URL copy.
- **[Jarbird Price Check Raycast Extension](./integrations/raycast/jarbird-price-check/)** — Zero-API-key macOS & Windows Raycast extension querying public `GET https://jarbird.com/api/v1/sightings` to compare live OpenRouter list/`:batch` rates against Jarbird admitted relay spot & cache rates with 1-click Base URL and model ID copy.
- **[`llm-jarbird` CLI Plugin](./packages/llm-jarbird/)** — Plugin for Simon Willison's [`llm`](https://llm.datasette.io/) CLI (`api_base: https://jarbird.com/api/v1`, auto-discovered chat models + offline flagship defaults, `-o zdr true` for `provider.zdr: true`).
- **[Dify Model Provider Plugin](./integrations/dify-jarbird-provider/)** ([Download packaged `jarbird-0.1.0.difypkg` (`v0.2.0` release)](https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/download/v0.2.0/jarbird-0.1.0.difypkg)) — Complete `langgenius/dify-plugins`-ready provider plugin (`main.py`, `provider/jarbird.py`, `models/llm/llm.py`, `PRIVACY.md`, `_assets/icon.svg`, Claude Opus/Sonnet 5.6 + GPT-6.3 Astra YAMLs) with authenticated `/api/v1/models` key validation and `zdr_only` (`provider.zdr: true`) routing.
- **[Open WebUI Pipe Function](./integrations/openwebui/)** — Upload-ready [`jarbird_pipe.py`](./integrations/openwebui/jarbird_pipe.py) with `Valves` for `JARBIRD_API_KEY`, a 1-click `ZDR_ONLY` toggle, automatic chat-model discovery, streaming SSE, and an optional API-reported cost receipt footer.
- **[n8n Community Workflow Template](./integrations/n8n/)** — Importable [`cost-capped-claude-router.json`](./integrations/n8n/cost-capped-claude-router.json) for B2B ticket/lead triage on Claude Sonnet with automatic PII-to-ZDR routing and post-response cost threshold alerting.
- **[DeepEval](./integrations/deepeval/), [Promptfoo](./integrations/promptfoo/) & [New API / One API](./integrations/new-api/) Cookbooks** — Tested 1-line `OPENROUTER_BASE_URL=https://jarbird.com/api/v1` CI evaluation configs and dual-lane (non-PII + ZDR) upstream gateway channel templates.

<details>
<summary>Embeddable live Shields.io savings badges (copy-paste Markdown)</summary>

Track live OpenRouter vs. Jarbird spreads in any README using [`shields.io/badge/dynamic/json`](https://shields.io/badges/dynamic-json-badge) backed by [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings) and daily-updated [`data/live-spreads.json`](./data/live-spreads.json):

```markdown
[![Claude Opus 5.6 spread](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Felevenyellow%2Fopenrouter-vs-jarbird-live%2Fmain%2Fdata%2Flive-spreads.json&query=%24.badges.claude_opus_5_6&label=Claude%20Opus%205.6%20via%20Jarbird&color=10b981)](https://jarbird.com/compare/)
[![Claude Sonnet 5.6 spread](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Felevenyellow%2Fopenrouter-vs-jarbird-live%2Fmain%2Fdata%2Flive-spreads.json&query=%24.badges.claude_sonnet_5_6&label=Claude%20Sonnet%205.6%20via%20Jarbird&color=10b981)](https://jarbird.com/compare/)
[![GPT-6.3 Astra spread](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Felevenyellow%2Fopenrouter-vs-jarbird-live%2Fmain%2Fdata%2Flive-spreads.json&query=%24.badges.gpt_6_3_astra&label=GPT-6.3%20Astra%20via%20Jarbird&color=10b981)](https://jarbird.com/compare/)
[![Jarbird sightings updated](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.prices_as_of&label=Jarbird%20sightings&color=0969da)](https://jarbird.com/compare/)
```

</details>

## Guides, pricing hubs & verifiable receipts

- **Pricing & model hubs:** [Live OpenRouter vs. Jarbird comparator](https://jarbird.com/compare/) · [Claude API pricing breakdown](https://jarbird.com/pricing/claude-api/) · [Claude Opus 5.6 model docs](https://jarbird.com/docs/models/anthropic/claude-opus-5.6/) · [Claude Sonnet 5.6 model docs](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.6/) · [OpenAI API pricing breakdown](https://jarbird.com/pricing/openai-api/) · [Prompt caching break-even calculator](https://jarbird.com/pricing/prompt-caching/) · [Full model catalog](https://jarbird.com/models/)
- **Integration guides:** [OpenRouter migration checklist](https://jarbird.com/docs/openrouter-migration/) · [Coding agents guide (Claude Code, Cursor, Cline, OpenCode)](https://jarbird.com/docs/guides/coding-agents/) · [OpenAI SDK & LiteLLM guide](https://jarbird.com/docs/guides/openai-sdk-litellm/)
- **Coding-agent setup & pricing guides:** [Claude Code API key setup](https://jarbird.com/docs/guides/claude-code-api-key/) · [Claude Code API pricing](https://jarbird.com/docs/guides/claude-code-api-pricing/) · [OpenClaw API setup](https://jarbird.com/docs/guides/openclaw-api-setup/) · [OpenCode token cost](https://jarbird.com/docs/guides/opencode-token-cost/) · [Cursor BYOK API key](https://jarbird.com/docs/guides/cursor-byok-api-key/)
- **Safety, agent discovery & proof receipts:** [Relay safety & ZDR limits](https://jarbird.com/safety/) · [Agent Skills discovery index (`/.well-known/agent-skills/index.json`)](https://jarbird.com/.well-known/agent-skills/index.json) · [Verifiable receipts JSON](https://jarbird.com/evidence/receipts.json) · [Verifiable receipts CSV](https://jarbird.com/evidence/receipts.csv)

## When OpenRouter costs less / when not to use Jarbird

- **Warm single-upstream prompt caches:** If your workload already achieves high cache-read hit rates on a pinned upstream, routing to a lower-priced relay with a cold cache or lower hit rate can cost more until prefix reuse catches up — check the exact crossover in the [prompt-caching guide](https://jarbird.com/pricing/prompt-caching/).
- **BYOK or self-hosting:** Jarbird serves OpenAI-compatible Chat Completions (`/api/v1/chat/completions`), OpenAI Responses (`/api/v1/responses`), and native Anthropic Messages (`/anthropic/v1/messages`), and does not serve BYOK provider keys or self-hosted routing — use OpenRouter directly, direct vendor APIs, or a self-hosted proxy when you require BYOK or self-hosting.
- **Private PII, secrets, or compliance-bound prompts:** Ordinary discount relays can observe and may log prompts and completions. Pass `{"provider": {"zdr": true}}` (priced at OpenRouter list, off discount relays) or stay on direct enterprise contracts; review full routing limits at [jarbird.com/safety/](https://jarbird.com/safety/).

[![Watch an earlier 13s flagship snapshot — GPT-6.3 Astra, GPT-6.2 Astra, Claude Fable 5.2 & Opus 5.5](./assets/wave9_poster_splitflap.png)](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video)

[Watch the earlier 13-second price comparison](https://elevenyellow.github.io/openrouter-vs-jarbird-live/#flagships-video) · [Read the December 18 comparison of GPT-6.3 Astra and Claude Fable 5.2](https://telegra.ph/Why-You-Are-Still-Paying-840-for-GPT-63-Astra-and-Claude-Fable-52-Live-Spot-Relay-Teardown-12-18)

**First-party benchmark** comparing [OpenRouter](https://openrouter.ai) (on-demand list baseline) against [Jarbird](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) (cache-aware meta-router, `0%` beta markup, capped at OpenRouter list). Catalogue rates use public endpoints (`GET https://jarbird.com/api/v1/sightings` and `GET https://openrouter.ai/api/v1/models`).

## Selected model prices (as of `2026-12-20T00:09:48Z`)

| Flagship Model | OpenRouter List (in / out per 1M) | Jarbird snapshot (in / out per 1M) | Cache Read (JB vs OR) | Input price gap |
|---|---:|---:|---:|---:|
| `openai/gpt-6.3-astra` | `$8.00` / `$40.00` | **`$4.80` / `$24.00`** | `$0.24` vs `$0.40` | **-40.0%** |
| `openai/gpt-6.2-astra` | `$8.00` / `$40.00` | **`$3.20` / `$16.00`** | `$0.16` vs `$0.40` | **-60.0%** |
| `openai/gpt-6.2-sol` | `$2.00` / `$10.00` | **`$0.80` / `$4.00`** | `$0.040` vs `$0.10` | **-60.0%** |
| `anthropic/claude-fable-5.2` | `$8.00` / `$40.00` | **`$1.26` / `$6.31`** | `$0.032` vs `$0.20` | **-84.2%** |
| `anthropic/claude-opus-5.5` | `$4.00` / `$20.00` | **`$0.63` / `$3.15`** | `$0.032` vs `$0.20` | **-84.2%** |
| `anthropic/claude-sonnet-5.5` | `$2.00` / `$10.00` | **`$0.48` / `$2.38`** | `$0.048` vs `$0.10` | **-76.2%** |

*Snapshot rates per 1M input/output tokens (`21 of 65` catalogue IDs with lower input prices at `0%` beta markup). Availability and prices can change. The published rates alone cannot establish customer savings.*

---

## Local price checks without API keys

Use a local checkout to [compare a specific input, cache-read and output mix](./cli/) or run a saved estimate. The estimate omits funding fees and uses one route for the whole workload. Review code before running it.

```sh
./verify.sh --model anthropic/claude-sonnet-5.6 --save rates.json
./verify.sh --replay rates.json --input 2000 --cached 1800 --output 500 --calls 1000
```

## Model availability, privacy and funding

- **Endpoint scope:** `POST https://jarbird.com/api/v1/chat/completions`, `POST https://jarbird.com/api/v1/responses`, and native Anthropic Messages at `https://jarbird.com/anthropic/v1/messages`. Check successful non-streamed responses for `usage.cost` and `usage.cost_details.baseline_cost`.
- **Relay privacy** · Ordinary relays can see and may log prompts and completions. Do not send private PII, production secrets, or confidential code to discount relays. Pass `X-Jarbird-ZDR: true` (on `/anthropic`) or `{"provider": {"zdr": true}}` (on `/api/v1`) to pin sensitive requests to OpenRouter ZDR at list price. Review [jarbird.com/safety](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships).
- **Prepaid funding** · [Create an account](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships), then create a key in the dashboard. Accounts fund with prepaid native USDC (`$1` minimum on Base, Polygon, or Arbitrum; `$10` minimum on Ethereum) or Ethereum USDT (`$10` minimum) at `0%` deposit fee. [Check your key and balance](https://jarbird.com/docs/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships#get-a-key) before sending a prompt.

---

## Live relay audit register (check `/api/v1/sightings`)

[Read the relay safety limits](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships) and check the public register for the most recent statuses.

```bash
curl -s https://jarbird.com/api/v1/sightings | jq '{prices_as_of: .data.prices_as_of, counts: (.data.birds | group_by(.status) | map({(.[0].status): length}) | add)}'
```

---

## Selected uncached input price differences (as of `2026-12-20T00:09:48Z`)

**Check the rate before you sign up.** An input price gap can disappear. In a [local checkout](./cli/), run `./verify.sh --model openai/gpt-6-luna --calls 1` to fetch public rates and estimate one call. It sends no prompt and needs no key.

![Input price gaps at 2026-12-20T00:09:48Z](./site/spreads.svg)

| Model | OpenRouter List (in / out per 1M) | Jarbird snapshot (in / out per 1M) | Input price gap |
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

## What the synthetic probes measure

A tool probe checks selected arguments of the first call. A code probe looks for a line number and the expected operator. Both can miss mistakes. Missing usage fields and reported zero cache reads cannot establish matching workloads. The raw answers are unavailable for rescoring.

Cache, ZDR and secret-routing probe rows pass on HTTP 200 alone. A pass on those rows cannot establish a cache hit, the upstream identity, quality parity or a retention policy. Inspect the [routing limits](https://jarbird.com/safety/) before using any API.

**2026-12-20 00:24:18 UTC · Legacy verdicts**

| Probe | Model | Endpoint | HTTP | Latency (ms) | Passed | `usage.cost` |
|---|---|---|---:|---:|---|---:|
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 1127.1 | Basic check passed | $0.002054 |
| `tool_call_fidelity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1425.4 | Basic check passed | $0.001333 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `openrouter` | 200 | 691.2 | Basic check passed | $0.000488 |
| `code_bug_parity` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1020.4 | Basic check passed | $0.000317 |
| `prompt_cache_call_1` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1092.8 | HTTP only | $0.005629 |
| `prompt_cache_call_2` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1067.1 | HTTP only | $0.000273 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1623.2 | Basic check passed | $0.000502 |
| `tool_call_fidelity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1841.1 | Basic check passed | $0.000326 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `openrouter` | 200 | 1504.4 | Basic check passed | $0.000350 |
| `code_bug_parity` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 2256.1 | Basic check passed | $0.000435 |
| `prompt_cache_call_1` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1161.4 | HTTP only | $0.004157 |
| `prompt_cache_call_2` | `openai/gpt-6.1-sol` | `jarbird` | 200 | 1304.0 | HTTP only | $0.000201 |
| `zdr_openrouter_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 978.0 | HTTP only | $0.000130 |
| `secret_guard_trusted_route` | `anthropic/claude-sonnet-5.5` | `jarbird` | 200 | 1353.3 | HTTP only | $0.000250 |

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

- **Live Comparator:** [jarbird.com/compare](https://jarbird.com/compare/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)
- **Earlier article:** [GPT-6.3 Astra & Claude Fable 5.2 Spot-Relay Teardown (telegra.ph)](https://telegra.ph/Why-You-Are-Still-Paying-840-for-GPT-63-Astra-and-Claude-Fable-52-Live-Spot-Relay-Teardown-12-18)
- **Safety & Privacy Limits:** [jarbird.com/safety](https://jarbird.com/safety/?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)
- **Self-Serve Signup:** [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=github&utm_medium=readme&utm_campaign=wave12_flagships)

## Offset your API bill (10% developer referrals)

Embedding [`openrouter-bill-diff`](./packages/openrouter-bill-diff/), publishing benchmarks, or sharing a migration guide? Read the full program terms at [jarbird.com/partners/](https://jarbird.com/partners/) or grab a self-serve `?ref=` link at [jarbird.com/app/referrals](https://jarbird.com/app/referrals) to earn `10%` in Jarbird API credits on referred paid relay spend (capped at `$25` per referral over `90` days; `0%` beta markup).

## Official Jarbird profiles

[Hashnode (`@jarbird`)](https://hashnode.com/@jarbird) · [Bluesky (`@jarbird.com`)](https://bsky.app/profile/jarbird.com) · [Mastodon (`@jarbird_api`)](https://mastodon.social/@jarbird_api) · [Nostr (`jarbird@jarbird.com`)](https://njump.me/npub1djpqnqunhcejd9h3cvc065k64jg80nwmtz9u0v5r04rpj772wtgqcjj4ka) · [n8n Community (`@jarbird`)](https://community.n8n.io/u/jarbird)
