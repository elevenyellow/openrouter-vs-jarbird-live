/**
 * Zero-dependency helper & runnable demo for routing @openrouter/agent / @openrouter/sdk
 * Chat Completions workloads through Jarbird (https://jarbird.com/api/v1).
 *
 * Compatibility boundary:
 * - @openrouter/agent's beta `callModel()` helper targets OpenRouter's `/api/v1/responses`
 *   (OpenResponses) endpoint, which Jarbird does not currently serve (HTTP 404).
 * - Use the @openrouter/sdk / @openrouter/agent `OpenRouter` client with
 *   `serverURL: "https://jarbird.com/api/v1"` and `client.chat.send(...)` (or the OpenAI
 *   SDK with `baseURL: "https://jarbird.com/api/v1"`), which calls
 *   `POST https://jarbird.com/api/v1/chat/completions`.
 */

export const JARBIRD_BASE_URL = "https://jarbird.com/api/v1";

/**
 * Build client options for `@openrouter/agent` / `@openrouter/sdk` (`OpenRouter`).
 * Note: `@openrouter/sdk` uses `serverURL` (while the `openai` SDK uses `baseURL`).
 */
export function buildOpenRouterAgentClientOptions({
  apiKey = process.env.JARBIRD_API_KEY || "",
  serverURL = process.env.JARBIRD_BASE_URL || JARBIRD_BASE_URL,
  appTitle = "jarbird-openrouter-agent-example",
  httpReferer = "https://github.com/elevenyellow/openrouter-vs-jarbird-live",
} = {}) {
  return {
    apiKey,
    serverURL: serverURL.replace(/\/+$/, ""),
    appTitle,
    httpReferer,
  };
}

/**
 * Build equivalent OpenAI SDK client options (`baseURL` 1-line swap).
 */
export function buildOpenAICompatOptions({
  apiKey = process.env.JARBIRD_API_KEY || "",
  baseURL = process.env.JARBIRD_BASE_URL || JARBIRD_BASE_URL,
} = {}) {
  return {
    apiKey,
    baseURL: baseURL.replace(/\/+$/, ""),
  };
}

/**
 * Build a Chat Completions request payload for `client.chat.send(...)` or `fetch()`.
 * Automatically adds `provider: { zdr: true }` when `zdr` is enabled for sensitive data.
 */
export function buildChatSendPayload({
  model = "anthropic/claude-sonnet-5.6",
  messages,
  tools,
  zdr = false,
  temperature,
  maxTokens,
  stream = false,
}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("messages must be a non-empty array");
  }

  const payload = {
    model,
    messages,
    stream: Boolean(stream),
  };

  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
  }
  if (typeof temperature === "number") {
    payload.temperature = temperature;
  }
  if (typeof maxTokens === "number") {
    payload.max_tokens = maxTokens;
  }
  if (zdr) {
    payload.provider = { zdr: true };
  }

  return payload;
}

/**
 * Compare OpenRouter fee-adjusted list spend vs Jarbird spot/ZDR spend for a workload.
 *
 * Jarbird facts:
 * - Prepaid USDC/USDT top-ups ($1 minimum on Base, Polygon, or Arbitrum, 0% deposit fee).
 * - 0% beta markup, capped at OpenRouter list prices.
 * - ZDR lane (`provider: { zdr: true }`) routes off discount relays at OpenRouter list price.
 */
export function compareAgentWorkload({
  inputTokens,
  cachedTokens = 0,
  outputTokens,
  listPromptPerMillion,
  listCacheReadPerMillion,
  listCompletionPerMillion,
  spotPromptPerMillion,
  spotCacheReadPerMillion,
  spotCompletionPerMillion,
  openRouterFeePct = 5.5,
  zdrShare = 0,
}) {
  const uncachedIn = Math.max(0, inputTokens - cachedTokens);
  const clampedZdr = Math.min(1, Math.max(0, zdrShare));
  const spotShare = 1 - clampedZdr;

  const orListCost =
    (uncachedIn / 1e6) * listPromptPerMillion +
    (cachedTokens / 1e6) * listCacheReadPerMillion +
    (outputTokens / 1e6) * listCompletionPerMillion;

  const orEffectiveCost = orListCost * (1 + openRouterFeePct / 100);

  const spotCost =
    (uncachedIn / 1e6) * Math.min(spotPromptPerMillion, listPromptPerMillion) +
    (cachedTokens / 1e6) * Math.min(spotCacheReadPerMillion, listCacheReadPerMillion) +
    (outputTokens / 1e6) * Math.min(spotCompletionPerMillion, listCompletionPerMillion);

  // Jarbird has 0% USDC/USDT deposit fee and 0% beta markup.
  const jarbirdCost = spotCost * spotShare + orListCost * clampedZdr;
  const savingsVsEffective = orEffectiveCost - jarbirdCost;
  const savingsPctVsEffective =
    orEffectiveCost > 0 ? (savingsVsEffective / orEffectiveCost) * 100 : 0;

  return {
    orListCost: Number(orListCost.toFixed(6)),
    orEffectiveCost: Number(orEffectiveCost.toFixed(6)),
    jarbirdCost: Number(jarbirdCost.toFixed(6)),
    savingsVsEffective: Number(savingsVsEffective.toFixed(6)),
    savingsPctVsEffective: Number(savingsPctVsEffective.toFixed(2)),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const clientOpts = buildOpenRouterAgentClientOptions({ apiKey: "jb_demo_placeholder" });
  const nonPiiPayload = buildChatSendPayload({
    model: "anthropic/claude-sonnet-5.6",
    messages: [{ role: "user", content: "Summarize HTTP 429 retry-after semantics." }],
    zdr: false,
  });
  const zdrPayload = buildChatSendPayload({
    model: "anthropic/claude-sonnet-5.6",
    messages: [{ role: "user", content: "Redact PII from an internal support ticket." }],
    zdr: true,
  });
  console.log(
    JSON.stringify(
      {
        client: { ...clientOpts, apiKey: "[REDACTED]" },
        nonPiiPayload,
        zdrPayload,
      },
      null,
      2
    )
  );
}
