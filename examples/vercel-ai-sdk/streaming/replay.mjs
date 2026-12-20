import { isDeepStrictEqual } from 'node:util'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { streamText } from 'ai'
import { createParser } from 'eventsource-parser'
import { frames, model, prompt, response } from './fixtures.mjs'

const count = n => Number.isSafeInteger(n) && n >= 0
const amount = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER
const nonblank = value => typeof value === 'string' && value.trim().length > 0

function receipt(raw, jarbird) {
  const input = raw?.prompt_tokens
  const output = raw?.completion_tokens
  const reads = raw?.prompt_tokens_details?.cached_tokens ?? null
  const writes = raw?.prompt_tokens_details?.cache_write_tokens ?? null
  const reasoning = raw?.completion_tokens_details?.reasoning_tokens ?? null
  if (!count(input) || !input || !count(output) || !output ||
      !count(input + output) || raw.total_tokens !== input + output ||
      ![reads, writes, reasoning].every(n => n === null || count(n)) ||
      (reads ?? 0) + (writes ?? 0) > input || (reasoning ?? 0) > output ||
      raw.is_byok !== false || !amount(raw.cost)) {
    throw new Error('Missing or inconsistent usage. Check the terminal receipt before comparing charges.')
  }
  const baseline = jarbird ? raw.cost_details?.baseline_cost : null
  if (jarbird && (!amount(baseline) || !baseline || baseline < raw.cost)) {
    throw new Error('Check usage.cost_details.baseline_cost on this Jarbird response.')
  }
  return {
    inputTokens: input, outputTokens: output, cacheReadTokens: reads,
    cacheWriteTokens: writes, reasoningTokens: reasoning,
    billedUsd: raw.cost, openRouterListUsd: baseline,
  }
}

// The SDK does not emit [DONE] as a raw chunk. Observe it separately as bytes pass
// through to the real adapter, so a clean EOF after usage cannot masquerade as success.
function observe(source, wire) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parser = createParser({
    onEvent({data}) {
      if (wire.done) wire.extra = true
      if (data === '[DONE]') wire.done = true
      else wire.frames++
    },
    onError() { wire.invalid = true },
  })
  return new Response(source.body.pipeThrough(new TransformStream({
    transform(bytes, controller) {
      parser.feed(decoder.decode(bytes, { stream: true }))
      controller.enqueue(bytes)
    },
    flush() { parser.feed(decoder.decode()) },
  })), { headers: source.headers })
}

export async function replay(side, { rows = frames(side), done = true, status = 200 } = {}) {
  if (side !== 'openrouter' && side !== 'jarbird') throw new Error('Unknown fixture')
  const jarbird = side === 'jarbird'
  const apiKey = 'dummy-' + side
  const baseURL = 'https://jarbird.com/api/v1'
  const endpoint = (jarbird ? baseURL : 'https://openrouter.ai/api/v1') + '/chat/completions'
  const wire = { done: false, frames: 0 }
  let attempts = 0
  let request
  const fetch = async (url, init) => {
    attempts++
    const body = JSON.parse(init.body)
    if (String(url) !== endpoint || init.method !== 'POST' ||
        new Headers(init.headers).get('authorization') !== 'Bearer ' + apiKey ||
        !isDeepStrictEqual(body, {
          model, messages: [{ role: 'user', content: prompt }], max_tokens: 128,
          stream: true, stream_options: { include_usage: true }, provider: { data_collection: 'deny' },
          ...(jarbird ? { reasoning_effort: 'low' } : { reasoning: { effort: 'low' } }),
        })) throw new Error('Unexpected request')
    request = {
      url: String(url), model: body.model, max_tokens: body.max_tokens,
      stream: body.stream, stream_options: body.stream_options, provider: body.provider,
      ...(jarbird ? { reasoning_effort: body.reasoning_effort } : { reasoning: body.reasoning }),
    }
    if (status !== 200) return Response.json({ error: { message: 'Synthetic HTTP error' } }, { status })
    return observe(response(rows, done), wire)
  }

  const client = jarbird
    ? createOpenAICompatible({ name: 'jarbird', baseURL, apiKey, includeUsage: true, fetch })
    : createOpenRouter({ apiKey, compatibility: 'strict', fetch })
  let failed = false
  const result = streamText({
    model: client(model), prompt, maxOutputTokens: 128, maxRetries: 0, streamRetries: 0,
    include: { rawChunks: true }, abortSignal: AbortSignal.timeout(5000),
    ...(jarbird ? {
      reasoning: 'low',
      providerOptions: { jarbird: { provider: { data_collection: 'deny' } } },
    } : {
      providerOptions: { openrouter: { provider: { data_collection: 'deny' }, reasoning: { effort: 'low' } } },
    }),
    onError() { failed = true },
  })

  let text = ''
  let rawChunks = 0
  let generation
  let provider
  let usage
  let stopped = false
  for await (const part of result.stream) {
    if (part.type === 'text-delta') text += part.text
    if (part.type === 'error' || part.type === 'abort') failed = true
    if (part.type !== 'raw') continue
    rawChunks++
    const chunk = part.rawValue
    if (!chunk || chunk.error || chunk.object !== 'chat.completion.chunk' ||
        chunk.model !== model || !nonblank(chunk.id) || !nonblank(chunk.provider) ||
        usage || !Array.isArray(chunk.choices) || chunk.choices.length > 1) {
      failed = true
      continue
    }
    generation ??= chunk.id
    provider ??= chunk.provider
    if (generation !== chunk.id || provider !== chunk.provider) failed = true
    const choice = chunk.choices[0]
    if (!chunk.choices.length && !chunk.usage) failed = true
    if (chunk.choices.length && (choice?.index !== 0 || stopped)) failed = true
    const delta = choice?.delta
    if (choice?.error || delta?.tool_calls || delta?.function_call || delta?.refusal) failed = true
    if (choice?.finish_reason != null) {
      if (choice.finish_reason !== 'stop') failed = true
      stopped = true
    }
    if (chunk.usage) {
      if (!stopped) failed = true
      usage = chunk.usage
    }
  }
  if (attempts !== 1 || !request) throw new Error('Check endpoint, model, provider policy, usage flag, effort and retries.')
  if (status !== 200) throw new Error('HTTP ' + status + ' fixture failed after one attempt. Check request history before retrying.')
  if (failed || !wire.done || wire.extra || wire.invalid || wire.frames !== rawChunks ||
      !stopped || !text.trim() || (await result.finishReason) !== 'stop') {
    throw new Error('Incomplete stream. Verify the finish event and [DONE] before trusting a partial reply.')
  }
  if (!usage || !provider) throw new Error('Missing route or final usage. Read through the terminal receipt and check the provider field.')
  if (jarbird && provider !== 'openrouter') throw new Error('Unexpected route for the required provider policy.')
  const raw = (await result.usage)?.raw
  const billed = receipt(raw, jarbird)
  if (!isDeepStrictEqual(billed, receipt(usage, jarbird))) throw new Error('SDK and final usage disagree.')
  const metadata = (await result.finalStep).providerMetadata?.[side]
  if (!jarbird && (metadata?.provider !== provider || metadata?.usage?.cost !== billed.billedUsd)) {
    throw new Error('OpenRouter metadata and final receipt disagree.')
  }
  return { side, request, provider, providerInMetadata: metadata?.provider ?? null, correct: text.trim() === '51', ...billed }
}
