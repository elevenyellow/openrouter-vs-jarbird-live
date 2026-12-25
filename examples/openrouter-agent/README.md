# `@openrouter/agent` + `@openrouter/sdk` Drop-In Example for Jarbird

Shows how to point the official [`@openrouter/agent`](https://www.npmjs.com/package/@openrouter/agent) / `@openrouter/sdk` client at **Jarbird** (`https://jarbird.com/api/v1`) with an explicit `provider: { zdr: true }` split for sensitive traffic.

## 1-Line Base URL Swap

`@openrouter/agent` wraps `@openrouter/sdk`, whose client constructor accepts `serverURL` (equivalent to `baseURL` in the `openai` SDK):

```ts
import { OpenRouter } from "@openrouter/agent";

const client = new OpenRouter({
  apiKey: process.env.JARBIRD_API_KEY,
  serverURL: "https://jarbird.com/api/v1",
});

// Non-PII workload -> eligible for audited discount relays (0% beta markup, capped at OpenRouter list)
const spot = await client.chat.send({
  model: "anthropic/claude-sonnet-5.6",
  messages: [{ role: "user", content: "Summarize HTTP 429 Retry-After handling." }],
});

// Private / PII workload -> explicit Zero Data Retention lane (list price, off discount relays)
const zdr = await client.chat.send({
  model: "anthropic/claude-sonnet-5.6",
  messages: [{ role: "user", content: "Review internal customer escalation notes." }],
  provider: { zdr: true },
});
```

If your agent uses the `openai` Node SDK instead of `@openrouter/sdk`, the exact 1-line swap is `baseURL: "https://jarbird.com/api/v1"`.

## Endpoint Compatibility Boundary (Important)

- **Supported (`POST /api/v1/chat/completions`):** `client.chat.send(...)` in `@openrouter/agent` / `@openrouter/sdk`, streaming SSE, tool calling, structured outputs, and `provider: { zdr: true }`.
- **Not currently served (`POST /api/v1/responses` → `HTTP 404`):** `@openrouter/agent`'s beta `callModel()` helper targets OpenRouter's OpenResponses `/api/v1/responses` endpoint, which Jarbird does not serve. Route agent turns through `client.chat.send(...)` (or the OpenAI Chat Completions SDK) when targeting Jarbird.

## Pricing, Fees & Reliability Disclosures

- **Prepaid funding:** Accounts fund with prepaid USDC/USDT top-ups (`$1` minimum on Base, Polygon, or Arbitrum, `0%` deposit fee) — compared with OpenRouter's `5.5%` Standard card (`+$0.80`), `8.0%` Business, or `5.0%` Crypto credit reload fees.
- **0% beta markup, capped at OpenRouter list:** If no admitted below-list relay qualifies for a model, Jarbird bills at OpenRouter list price. Check live spreads keyless at [jarbird.com/compare/](https://jarbird.com/compare/).
- **Failover boundary:** Automatic relay failover runs **before streaming starts**. Once the first SSE chunk has been sent to your client, an interrupted stream cannot be transparently replayed mid-stream.
- **Relay privacy & ZDR:** Ordinary discount relays can observe and may log prompts and completions. Always pass `provider: { zdr: true }` for private/PII requests or stay on direct enterprise contracts. See [jarbird.com/safety/](https://jarbird.com/safety/).

## Run Offline Verification & Tests (Zero API Keys)

```bash
node examples/openrouter-agent/jarbird-adapter.mjs
node --test examples/openrouter-agent/test.mjs
```
