/**
 * TypeScript example: routing `@openrouter/agent` / `@openrouter/sdk` Chat Completions
 * through Jarbird (`https://jarbird.com/api/v1`) with a ZDR split for sensitive turns.
 *
 * Install: npm install @openrouter/agent @openrouter/sdk zod
 * Run:     JARBIRD_API_KEY=jb_... npx tsx agent-chat.ts
 */

import { OpenRouter } from "@openrouter/agent";
import { buildChatSendPayload, buildOpenRouterAgentClientOptions } from "./jarbird-adapter.mjs";

const apiKey = process.env.JARBIRD_API_KEY;
if (!apiKey) {
  throw new Error("Set JARBIRD_API_KEY before running live inference.");
}

// 1-line swap from https://openrouter.ai/api/v1 -> https://jarbird.com/api/v1
// (@openrouter/sdk uses `serverURL`; the `openai` SDK uses `baseURL`.)
const client = new OpenRouter(
  buildOpenRouterAgentClientOptions({
    apiKey,
    serverURL: "https://jarbird.com/api/v1",
  })
);

async function runAgentTurn({
  prompt,
  containsSensitiveData,
  model = "anthropic/claude-sonnet-5.6",
}: {
  prompt: string;
  containsSensitiveData: boolean;
  model?: string;
}) {
  const payload = buildChatSendPayload({
    model,
    messages: [
      { role: "system", content: "You are a concise engineering assistant." },
      { role: "user", content: prompt },
    ],
    // Ordinary discount relays can observe/log prompts.
    // Set provider.zdr = true for private/PII turns (billed at OpenRouter list price).
    zdr: containsSensitiveData,
    stream: false,
  });

  // Note: Use `client.chat.send(...)` (/api/v1/chat/completions).
  // @openrouter/agent's beta `callModel()` targets /api/v1/responses, which Jarbird
  // does not currently serve (HTTP 404).
  const response = await client.chat.send(payload as never);
  return response;
}

const nonPii = await runAgentTurn({
  prompt: "Explain exponential backoff with full jitter in 3 bullets.",
  containsSensitiveData: false,
});
console.log("Non-PII response:", nonPii);

const sensitive = await runAgentTurn({
  prompt: "Review this internal incident summary without logging it to discount relays.",
  containsSensitiveData: true,
});
console.log("ZDR response:", sensitive);
