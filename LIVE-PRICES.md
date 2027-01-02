# Live OpenRouter vs. Jarbird Model Spreads

> **Snapshot:** `2027-01-02T12:56:14Z` · **Beta markup:** `0%` (capped at OpenRouter list) · **Feed:** [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings)

Automatically updated daily at `13:05 UTC` from Jarbird's keyless public sightings feed. Rates are USD per 1M tokens (`input / output`) for synchronous Chat Completions (`POST /api/v1/chat/completions`, excluding `:batch` SKUs). Whole-route selection uses the lowest `admitted` relay; if no admitted relay beats list price, billing caps at OpenRouter list.

| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings vs. List | Cache Read (JB / OR) | Admitted Route |
| --- | --- | --- | --- | --- | --- |
| [`anthropic/claude-opus-5.6`](https://jarbird.com/docs/models/anthropic/claude-opus-5.6/) | $4.00 / $20.00 | **$1.99 / $9.93** | **-50.4%** | $0.099 / $0.200 | `pipit` |
| [`anthropic/claude-sonnet-5.6`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.6/) | $2.00 / $10.00 | **$0.993 / $4.96** | **-50.4%** | $0.050 / $0.100 | `pipit` |
| [`anthropic/claude-opus-5.5`](https://jarbird.com/docs/models/anthropic/claude-opus-5.5/) | $4.00 / $20.00 | **$2.57 / $12.63** | **-36.6%** | $0.129 / $0.200 | `pipit` |
| [`anthropic/claude-sonnet-5.5`](https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/) | $2.00 / $10.00 | **$1.31 / $6.54** | **-34.6%** | $0.065 / $0.100 | `linnet` |
| [`openai/gpt-6.3-astra`](https://jarbird.com/docs/models/openai/gpt-6.3-astra/) | $8.00 / $40.00 | **$8.00 / $40.00** | **0.0% (list-capped)** | $0.400 / $0.400 | List cap |
| [`openai/gpt-6.1-sol`](https://jarbird.com/docs/models/openai/gpt-6.1-sol/) | $2.00 / $10.00 | **$1.39 / $6.93** | **-30.7%** | $0.069 / $0.100 | `linnet` |
| [`openai/gpt-6-luna`](https://jarbird.com/docs/models/openai/gpt-6-luna/) | $0.100 / $0.500 | **$0.100 / $0.500** | **0.0% (list-capped)** | $0.010 / $0.010 | List cap |

## Routing, Privacy & Funding Notes

- **Relay privacy & ZDR:** Ordinary discount relays can observe and may log prompts and responses. Pass `{"provider": {"zdr": true}}` to pin sensitive requests to OpenRouter Zero Data Retention only (billed at OpenRouter list price). See [jarbird.com/safety/](https://jarbird.com/safety/).
- **Endpoint & failover:** Synchronous OpenAI-compatible `POST /api/v1/chat/completions` only (does not serve native `/v1/messages` or `/v1/responses`). Automatic relay failover runs up to 3 attempts **before streaming starts**.
- **Funding:** `$1` free starter credit claimable within 7 days of signup (subject to review and a daily pool cap); prepaid USDC top-ups from `$1` minimum on Base, Polygon, or Arbitrum (`$10` minimum on Ethereum), `0%` deposit fee.
- **Interactive calculator:** [jarbird.com/calculator/](https://jarbird.com/calculator/) · [jarbird.com/compare/](https://jarbird.com/compare/)
