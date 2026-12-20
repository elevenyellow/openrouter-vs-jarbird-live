import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { generateText, streamText } from 'ai'

const modelId = 'anthropic/claude-sonnet-5.5'
const amount = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER
const count = n => Number.isSafeInteger(n) && n >= 0

// One standalone call. The adapter translates reasoning to reasoning_effort.
export async function checkReceipt(args) {
  if ('providerOptions' in args) {
    throw new Error('No request sent. checkReceipt does not accept providerOptions.')
  }
  const { apiKey, stream = false, fetch } = args
  const key = apiKey?.trim()
  if (!key) throw new Error('Set JARBIRD_API_KEY first')
  const jarbird = createOpenAICompatible({
    name: 'jarbird',
    baseURL: 'https://jarbird.com/api/v1',
    apiKey: key,
    includeUsage: true,
    fetch,
  })
  const options = {
    model: jarbird(modelId),
    prompt: 'What is 17 times 3? Reply with digits only.',
    reasoning: 'low',
    maxOutputTokens: 128,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(60_000),
  }
  const result = stream
    ? streamText({ ...options, onError() {} })
    : await generateText(options)
  const reply = (await result.text).trim()
  if ((await result.finishReason) !== 'stop' || !reply) {
    throw new Error('Incomplete text')
  }
  // The normalized usage counters alone do not include billed USD.
  const raw = (await result.usage)?.raw
  const cost = raw?.cost
  const baseline = raw?.cost_details?.baseline_cost
  const input = raw?.prompt_tokens
  const output = raw?.completion_tokens
  const total = raw?.total_tokens
  const reads = raw?.prompt_tokens_details?.cached_tokens ?? null
  const writes = raw?.prompt_tokens_details?.cache_write_tokens ?? null
  // Missing cache counts remain unknown. Validate every reported subset.
  if (!count(input) || !count(output) || !input || !output ||
      !count(input + output) || (total != null && total !== input + output) ||
      (reads !== null && !count(reads)) || (writes !== null && !count(writes)) ||
      (reads ?? 0) + (writes ?? 0) > input ||
      !amount(cost) || !amount(baseline) || baseline < cost || baseline === 0) {
    throw new Error('Incomplete or inconsistent receipt')
  }
  return {
    model: modelId,
    mode: stream ? 'stream' : 'buffered',
    correct: reply === '51',
    inputTokens: input,
    outputTokens: output,
    cacheReadTokens: reads,
    cacheWriteTokens: writes,
    billedUsd: cost,
    openRouterListUsd: baseline,
  }
}
