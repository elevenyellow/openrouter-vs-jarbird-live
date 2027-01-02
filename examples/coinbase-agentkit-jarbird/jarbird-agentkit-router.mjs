export const JARBIRD_OPENAI_BASE_URL = "https://jarbird.com/api/v1";
export const JARBIRD_ANTHROPIC_BASE_URL = "https://jarbird.com/anthropic";

const SENSITIVE_TOOL_PATTERNS = [
  /sign/i,
  /transfer/i,
  /withdraw/i,
  /private[_-]?key/i,
  /seed[_-]?phrase/i,
  /mnemonic/i,
  /approve/i,
  /custody/i,
];

/**
 * Classifies whether an AgentKit / x402 turn touches sensitive wallet, custody, or PII actions
 * that must bypass third-party relays via provider.zdr = true.
 */
export function requiresZdrLane({ sensitive = false, toolNames = [] } = {}) {
  if (sensitive) return true;
  return toolNames.some((name) => SENSITIVE_TOOL_PATTERNS.some((rx) => rx.test(String(name))));
}

/**
 * Builds a ChatOpenAI / OpenAI SDK compatible configuration targeting Jarbird.
 * Public turns use audited discount relays (0% beta markup, capped at OpenRouter list).
 * Sensitive wallet/signing turns force provider.zdr = true (strictly off relays).
 */
export function createDualLaneConfig({
  apiKey,
  model = "anthropic/claude-sonnet-5.6",
  sensitive = false,
  toolNames = [],
} = {}) {
  const zdr = requiresZdrLane({ sensitive, toolNames });
  return {
    apiKey: apiKey ?? process.env.JARBIRD_API_KEY ?? "",
    model,
    configuration: {
      baseURL: JARBIRD_OPENAI_BASE_URL,
      maxRetries: 0,
    },
    ...(zdr
      ? {
          modelKwargs: {
            provider: { zdr: true },
          },
        }
      : {}),
  };
}
