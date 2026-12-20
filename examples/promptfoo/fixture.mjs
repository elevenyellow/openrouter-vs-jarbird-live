// Preloaded only for replay.mjs. No request reaches a real network transport.
import { appendFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const model = 'anthropic/claude-sonnet-5.5'
const scenario = process.env.FIXTURE
globalThis.fetch = async (url, options) => {
  // Promptfoo 0.128.0 attempts one opt-out notification even with telemetry disabled.
  if (String(url) === 'https://r.promptfoo.app/') {
    const event = JSON.parse(options.body)
    assert.equal(event.meta.feature, 'telemetry disabled')
    assert.ok(!event.email && !new Headers(options.headers).has('authorization'))
    assert.doesNotMatch(options.body, /dummy-|Reply with only|anthropic/)
    appendFileSync('opt-out', 'checked\n')
    return new Response(null, { status: 204 })
  }
  appendFileSync('calls', 'attempt\n')
  assert.equal(String(url), 'https://jarbird.invalid/api/v1/chat/completions')
  assert.equal(options.method, 'POST')
  const headers = new Headers(options.headers)
  assert.equal(headers.get('authorization'), 'Bearer dummy-jarbird')
  assert.equal(headers.get('openai-organization'), scenario === 'generic' ? 'other' : null)
  assert.deepEqual(JSON.parse(options.body), {
    model, messages: [{ role: 'user', content: 'Reply with only the word OK' }], max_tokens: 64,
  })
  appendFileSync('calls', 'checked\n')
  if (scenario === 'rate-limit') {
    return Response.json({ error: { message: 'Too many requests', code: 429 } }, { status: 429 })
  }
  const cost = {
    small: 0.00005, generic: 0.00005, zero: 0, boundary: 0.001, over: 0.0011, invalid: 'oops',
  }[scenario]
  // Test amounts exercise the assertion. They are not rates for the model.
  const baseline = cost === 0 ? 0 : 0.002
  const usage = {
    prompt_tokens: 990, completion_tokens: 2, total_tokens: 992,
    prompt_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
    completion_tokens_details: { reasoning_tokens: 0 },
    is_byok: false, cost, cost_details: {
      upstream_inference_cost: null, upstream_inference_prompt_cost: 0,
      upstream_inference_completions_cost: 0, baseline_cost: baseline,
      savings: typeof cost === 'number' ? baseline - cost : 0,
    },
  }
  return Response.json({
    model, id: 'synthetic', object: 'chat.completion', created: 1750000000,
    choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
    usage,
  })
}
