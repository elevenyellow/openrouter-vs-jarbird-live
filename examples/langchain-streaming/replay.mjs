import assert from 'node:assert/strict'
import { readStreamReceipt } from '../../npm/index.mjs'
import { separate, inline, usage } from './fixtures.mjs'

// Run as a standalone process. Do not inherit provider credentials or tracing.
process.env = {}
globalThis.fetch = async () => { throw new Error('Unexpected network request') }
const { ChatOpenAI } = await import('@langchain/openai')

async function replay(placement, body) {
  const receipt = await readStreamReceipt([Buffer.from(body)])
  assert.equal(receipt.inputTokens, 25)
  assert.equal(receipt.outputTokens, 2)
  assert.equal(receipt.billedUsd, 0.00007)

  let calls = 0
  const fetch = async (url, init) => {
    calls++
    assert.equal(String(url), 'https://example.invalid/v1/chat/completions')
    assert.equal(JSON.parse(init.body).stream, true)
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  }
  const client = new ChatOpenAI({
    model: 'example', apiKey: 'dummy', streamUsage: true, maxRetries: 0,
    configuration: { baseURL: 'https://example.invalid/v1', fetch },
  })
  const chunks = await Array.fromAsync(await client.stream('fixture'))
  assert.equal(calls, 1)

  // In this SDK version one metadata chunk carries the normalized token counts.
  // Read its raw receipt before concat. Never add cumulative per-chunk costs.
  const final = chunks.filter(chunk => chunk.usage_metadata != null)
  assert.equal(final.length, 1)
  assert.deepEqual(final[0].response_metadata.usage, usage)
  const message = chunks.reduce((a, b) => a.concat(b))
  assert.equal(message.content, '51')
  assert.equal(message.response_metadata.finish_reason, 'stop')
  assert.equal(message.usage_metadata.input_tokens, receipt.inputTokens)

  const raw = message.response_metadata.usage
  console.log(placement, JSON.stringify({
    wireCost: receipt.billedUsd,
    metadataChunkCost: final[0].response_metadata.usage.cost,
    mergedCost: raw.cost,
    mergedPromptTokens: raw.prompt_tokens,
    normalizedInputTokens: message.usage_metadata.input_tokens,
  }))
  return raw
}

assert.deepEqual(await replay('separate', separate), usage)
const merged = await replay('inline', inline)
// This captures the pinned SDK regression, not the expected provider bill.
assert.equal(merged.prompt_tokens, 50)
assert.equal(merged.cost, 0.00014)
