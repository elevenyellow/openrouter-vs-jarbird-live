# Live OpenRouter vs. Jarbird Model Spreads

> **Snapshot:** `2027-01-01T13:02:24Z` · **Beta markup:** `0%` (capped at OpenRouter list) · **Feed:** [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings)

Automatically updated daily at `13:05 UTC` from Jarbird's keyless public sightings feed. Rates are USD per 1M tokens (`input / output`) for synchronous Chat Completions (`POST /api/v1/chat/completions`, excluding `:batch` SKUs). Whole-route selection uses the lowest `admitted` relay; if no admitted relay beats list price, billing caps at OpenRouter list.

| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings vs. List | Cache Read (JB / OR) | Admitted Route |
| --- | --- | --- | --- | --- | --- |
| [`anthropic/claude-opus-5.6`](https://jarbird.com/docs/models/anthropic/claude-opus-5.6/) | $4.00 / $20.00 | **$1.75 / $8.74** | **-56.3%** | $0.087 / $0.200 | `pipit` |
| [`anthropic/claude-sonnet-5.6`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.6/) | $2.00 / $10.00 | **$0.874 / $4.37** | **-56.3%** | $0.044 / $0.100 | `pipit` |
| [`anthropic/claude-opus-5.5`](https://jarbird.com/docs/models/anthropic/claude-opus-5.5/) | $4.00 / $20.00 | **$2.13 / $10.63** | **-46.8%** | $0.106 / $0.200 | `kestrel` |
| [`anthropic/claude-sonnet-5.5`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/) | $2.00 / $10.00 | **$1.07 / $5.37** | **-46.3%** | $0.054 / $0.100 | `kestrel` |
| [`openai/gpt-6.3-astra`](https://jarbird.com/docs/models/openai/gpt-6.3-astra/) | $8.00 / $40.00 | **$4.68 / $23.42** | **-41.5%** | $0.234 / $0.400 | `kestrel` |
| [`openai/gpt-6.1-sol`](https://jarbird.com/docs/models/openai/gpt-6.1-sol/) | $2.00 / $10.00 | **$0.902 / $4.51** | **-54.9%** | $0.045 / $0.100 | `kestrel` |
| [`openai/gpt-6-luna`](https://jarbird.com/docs/models/openai/gpt-6-luna/) | $0.100 / $0.500 | **$0.0055 / $0.028** | **-94.5%** | $0.0006 / $0.010 | `kestrel` |

## Routing, Privacy & Funding Notes

- **Relay privacy & ZDR:** Ordinary discount relays can observe and may log prompts and responses. Pass `{"provider": {"zdr": true}}` to pin sensitive requests to OpenRouter Zero Data Retention only (billed at OpenRouter list price). See [jarbird.com/safety/](https://jarbird.com/safety/).
- **Endpoint & failover:** Synchronous OpenAI-compatible `POST /api/v1/chat/completions` only (does not serve native `/v1/messages` or `/v1/responses`). Automatic relay failover runs up to 3 attempts **before streaming starts**.
- **Funding:** `$1` free starter credit claimable within 7 days of signup (subject to review and a daily pool cap); prepaid USDC top-ups from `$1` minimum on Base, Polygon, or Arbitrum (`$10` minimum on Ethereum), `0%` deposit fee.
- **Interactive calculator:** [jarbird.com/calculator/](https://jarbird.com/calculator/) · [jarbird.com/compare/](https://jarbird.com/compare/)
