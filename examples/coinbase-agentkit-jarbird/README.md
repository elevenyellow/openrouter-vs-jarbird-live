# Coinbase AgentKit + Base USDC + Jarbird Dual-Lane Routing Cookbook

On-chain AI agents built with [Coinbase AgentKit](https://github.com/coinbase/agentkit), LangChain, Vercel AI SDK, or `x402` already hold USDC on Base. Instead of funding OpenRouter with a 5.5% card fee or 5.0% crypto reload fee, point your LLM client at **Jarbird** (`https://jarbird.com/api/v1`) and top up directly with **USDC on Base (`$1` minimum, `0%` deposit fee, `0%` beta markup, capped at OpenRouter list price)**.

## Why Dual-Lane Routing Matters for On-Chain Agents

Ordinary discount relays can observe prompts and responses and may log them. Autonomous wallet agents run two very different kinds of turns:

1. **Public research & planning turns** (reading on-chain prices, comparing pool APYs, drafting public casts, classifying transactions): route across Jarbird's audited admitted relays (`0%` beta markup) to cut Claude Sonnet 5.6 / Claude Opus 5.6 / GPT-6 inference costs by 35% to 53% vs OpenRouter list + card fees.
2. **Wallet-signing, private key context, or user PII turns** (assembling sensitive policy checks, private user payloads): pin strictly to OpenRouter Zero Data Retention by passing `provider: { zdr: true }` (or `X-Jarbird-ZDR: true` on `https://jarbird.com/anthropic`), bypassing independent relays completely at `0%` markup.

## Quick Setup (LangChain / AgentKit TypeScript)

```ts
import { ChatOpenAI } from "@langchain/openai";
import { createDualLaneConfig } from "./jarbird-agentkit-router.mjs";

const publicLane = createDualLaneConfig({
  apiKey: process.env.JARBIRD_API_KEY,
  model: "anthropic/claude-sonnet-5.6",
  sensitive: false,
});

const signingLane = createDualLaneConfig({
  apiKey: process.env.JARBIRD_API_KEY,
  model: "anthropic/claude-sonnet-5.6",
  sensitive: true, // forces provider.zdr = true (OpenRouter only, never relays)
});

export const researchLlm = new ChatOpenAI(publicLane);
export const policyLlm = new ChatOpenAI(signingLane);
```

## Check What Your Current Agent Bill Costs First (Zero API Key)

- Browser CSV Autopsy (100% client-side): [https://jarbird.com/bill-diff/](https://jarbird.com/bill-diff/?utm_source=github&utm_medium=agentkit_cookbook&utm_campaign=cohort_a)
- Offline terminal check: `npx openrouter-bill-diff --demo`
- Live relay audit status (`admitted`, `quarantined`, `banned`): [https://jarbird.com/safety/](https://jarbird.com/safety/)

## Run Verification Tests (Zero API Keys)

```bash
node --test examples/coinbase-agentkit-jarbird/test.mjs
```
