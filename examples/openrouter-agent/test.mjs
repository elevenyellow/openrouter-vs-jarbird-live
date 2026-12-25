import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  JARBIRD_BASE_URL,
  buildChatSendPayload,
  buildOpenAICompatOptions,
  buildOpenRouterAgentClientOptions,
  compareAgentWorkload,
} from "./jarbird-adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("client option builders point @openrouter/agent and OpenAI SDK to https://jarbird.com/api/v1", () => {
  const orOpts = buildOpenRouterAgentClientOptions({
    apiKey: "jb_test_placeholder",
    serverURL: "https://jarbird.com/api/v1/",
  });
  assert.equal(orOpts.serverURL, JARBIRD_BASE_URL);
  assert.equal(orOpts.apiKey, "jb_test_placeholder");

  const oaiOpts = buildOpenAICompatOptions({
    apiKey: "jb_test_placeholder",
    baseURL: "https://jarbird.com/api/v1/",
  });
  assert.equal(oaiOpts.baseURL, JARBIRD_BASE_URL);
});

test("buildChatSendPayload toggles provider.zdr cleanly without leaking extra keys", () => {
  const standard = buildChatSendPayload({
    model: "anthropic/claude-opus-5.6",
    messages: [{ role: "user", content: "hello" }],
    zdr: false,
  });
  assert.equal(standard.model, "anthropic/claude-opus-5.6");
  assert.equal(standard.provider, undefined);
  assert.equal(standard.stream, false);

  const zdr = buildChatSendPayload({
    model: "anthropic/claude-sonnet-5.6",
    messages: [{ role: "user", content: "private" }],
    zdr: true,
    stream: true,
    maxTokens: 1024,
  });
  assert.deepEqual(zdr.provider, { zdr: true });
  assert.equal(zdr.stream, true);
  assert.equal(zdr.max_tokens, 1024);

  assert.throws(() => buildChatSendPayload({ messages: [] }), /non-empty array/);
});

test("compareAgentWorkload models OpenRouter 5.5% fee drag, Jarbird 0% deposit fee, and ZDR split", () => {
  // Claude Opus 5.6: OR list $4/$20 (cache read $0.20), Jarbird spot $1.32/$6.60 (cache read $0.066)
  const pureSpot = compareAgentWorkload({
    inputTokens: 1_000_000,
    cachedTokens: 0,
    outputTokens: 200_000,
    listPromptPerMillion: 4.0,
    listCacheReadPerMillion: 0.2,
    listCompletionPerMillion: 20.0,
    spotPromptPerMillion: 1.32,
    spotCacheReadPerMillion: 0.066,
    spotCompletionPerMillion: 6.6,
    openRouterFeePct: 5.5,
    zdrShare: 0,
  });
  assert.equal(pureSpot.orListCost, 8.0);
  assert.equal(pureSpot.orEffectiveCost, 8.44);
  assert.equal(pureSpot.jarbirdCost, 2.64);
  assert.equal(pureSpot.savingsVsEffective, 5.8);

  // 100% ZDR still saves OpenRouter's 5.5% top-up fee vs Jarbird's 0% USDC deposit fee
  const fullZdr = compareAgentWorkload({
    inputTokens: 1_000_000,
    cachedTokens: 0,
    outputTokens: 200_000,
    listPromptPerMillion: 4.0,
    listCacheReadPerMillion: 0.2,
    listCompletionPerMillion: 20.0,
    spotPromptPerMillion: 1.32,
    spotCacheReadPerMillion: 0.066,
    spotCompletionPerMillion: 6.6,
    openRouterFeePct: 5.5,
    zdrShare: 1,
  });
  assert.equal(fullZdr.jarbirdCost, 8.0);
  assert.equal(fullZdr.savingsVsEffective, 0.44);
});

test("example docs disclose /api/v1/responses boundary, failover before streaming, and prepaid USDC truth", () => {
  const readme = fs.readFileSync(path.join(__dirname, "README.md"), "utf8");
  assert.match(readme, /\/api\/v1\/responses/);
  assert.match(readme, /before streaming starts/i);
  assert.match(readme, /provider:\s*\{\s*zdr:\s*true\s*\}/);
  assert.doesNotMatch(readme, /starter credit/i);
  assert.doesNotMatch(readme, /JarBird/);
});
