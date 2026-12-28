# Live OpenRouter vs. Jarbird Model Spreads

> **Snapshot:** `2026-12-28T13:10:20Z` · **Beta markup:** `0%` (capped at OpenRouter list) · **Feed:** [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings)

Automatically updated daily at `13:05 UTC` from Jarbird's keyless public sightings feed. Rates are USD per 1M tokens (`input / output`) for synchronous Chat Completions (`POST /api/v1/chat/completions`, excluding `:batch` SKUs). Whole-route selection uses the lowest `admitted` relay; if no admitted relay beats list price, billing caps at OpenRouter list.

| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings vs. List | Cache Read (JB / OR) | Admitted Route |
| --- | --- | --- | --- | --- | --- |
| [`anthropic/claude-opus-5.6`](https://jarbird.com/docs/models/anthropic/claude-opus-5.6/) | $4.00 / $20.00 | **$1.57 / $7.85** | **-60.8%** | $0.078 / $0.200 | `pipit` |
| [`anthropic/claude-sonnet-5.6`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.6/) | $2.00 / $10.00 | **$0.785 / $3.92** | **-60.8%** | $0.039 / $0.100 | `pipit` |
| [`anthropic/claude-opus-5.5`](https://jarbird.com/docs/models/anthropic/claude-opus-5.5/) | $4.00 / $20.00 | **$1.72 / $8.60** | **-57.0%** | $0.086 / $0.200 | `kestrel` |
| [`anthropic/claude-sonnet-5.5`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/) | $2.00 / $10.00 | **$0.928 / $4.64** | **-53.6%** | $0.046 / $0.100 | `kestrel` |
| [`openai/gpt-6.3-astra`](https://jarbird.com/docs/models/openai/gpt-6.3-astra/) | $8.00 / $40.00 | **$2.33 / $11.64** | **-70.9%** | $0.116 / $0.400 | `kestrel` |
| [`openai/gpt-6.1-sol`](https://jarbird.com/docs/models/openai/gpt-6.1-sol/) | $2.00 / $10.00 | **$0.313 / $1.57** | **-84.3%** | $0.016 / $0.100 | `kestrel` |
| [`openai/gpt-6-luna`](https://jarbird.com/docs/models/openai/gpt-6-luna/) | $0.100 / $0.500 | **$0.0059 / $0.030** | **-94.1%** | $0.0006 / $0.010 | `kestrel` |

## Routing, Privacy & Funding Notes

- **Relay privacy & ZDR:** Ordinary discount relays can observe and may log prompts and responses. Pass `{"provider": {"zdr": true}}` to pin sensitive requests to OpenRouter Zero Data Retention only (billed at OpenRouter list price). See [jarbird.com/safety/](https://jarbird.com/safety/).
- **Endpoint & failover:** Synchronous OpenAI-compatible `POST /api/v1/chat/completions` only (does not serve native `/v1/messages` or `/v1/responses`). Automatic relay failover runs up to 3 attempts **before streaming starts**.
- **Funding:** `$1` free starter credit claimable within 7 days of signup (subject to review and a daily pool cap); prepaid USDC top-ups from `$1` minimum on Base, Polygon, or Arbitrum (`$10` minimum on Ethereum), `0%` deposit fee.
- **Interactive calculator:** [jarbird.com/calculator/](https://jarbird.com/calculator/) · [jarbird.com/compare/](https://jarbird.com/compare/)
