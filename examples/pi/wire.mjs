// Optional adapter check for @earendil-works/pi-ai 1.10.0. No CLI sessions.
import assert from 'node:assert/strict'
import { stream } from '@earendil-works/pi-ai/api/openai-completions'
import { generate } from './models.mjs'

const { api, baseUrl, models } = (await generate([])).providers.jarbird
assert.equal(baseUrl, 'https://jarbird.com/api/v1')
assert.equal(api, 'openai-completions')
const model = { ...models[0], api, provider: 'jarbird', baseUrl: 'https://fixture.invalid/api/v1' }
const tool = { name: 'multiply', description: 'Synthetic tool', parameters: { type: 'object', properties: {} } }
const context = { messages: [
  { role: 'system', content: 'Fixture only', toolsAdded: [tool], timestamp: 0 },
  { role: 'user', content: 'Synthetic check', timestamp: 1 },
] }
const requests = []
const options = {
  apiKey: 'example-only', maxRetries: 0, maxTokens: 64, cacheRetention: 'short',
  fetch: async (url, init) => {
    const request = new Request(url, init)
    assert.equal(request.method, 'POST')
    assert.equal(request.url, model.baseUrl + '/chat/completions')
    assert.equal(request.headers.get('authorization') === 'Bearer example-only', true)
    const body = await request.json()
    requests.push(body)
    assert.equal(body.tools[0].function.name, 'multiply')
    assert.equal(body.model, 'anthropic/claude-sonnet-5.5')
    assert.equal(body.stream, true)
    assert.equal(body.max_tokens, 64)
    assert.equal(body.stream_options?.include_usage, true)
    const head = { id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 1, model: model.id }
    const usage = {
      prompt_tokens: 25, prompt_tokens_details: { cached_tokens: 10 },
      completion_tokens: 2, total_tokens: 27, cost: 0.000020, is_byok: false,
    }
    const frames = [
      { choices: [{ index: 0, delta: { role: 'assistant', content: 'OK' }, finish_reason: null }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage },
    ]
    const data = frames.map(frame => 'data: ' + JSON.stringify({ ...head, ...frame }) + '\n\n').join('')
    return new Response(data + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
  },
}

// Change only the provider ID. Both calls use the same mock response and .invalid URL.
const result = await stream(model, context, options).result()
const control = await stream({ ...model, provider: 'openrouter' }, context, options).result()
assert.equal(requests.length, 2)
assert.equal(control.stopReason, 'stop')
const [jarbird, openrouter] = requests
assert.equal(jarbird.tools[0].cache_control, undefined)
for (const message of jarbird.messages) {
  assert.equal(message.cache_control, undefined)
  assert.equal(typeof message.content, 'string')
}
for (const part of [openrouter.messages[0].content[0], openrouter.tools[0], openrouter.messages[1].content[0]]) {
  assert.deepEqual(part.cache_control, { type: 'ephemeral' })
}
assert.equal(control.usage.cost.totalFromProvider, true)
assert.equal(control.usage.cost.total, 0.000020)
assert.equal(result.stopReason, 'stop')
assert.equal(result.content[0].text, 'OK')
const { input, output, cacheRead, totalTokens, cost } = result.usage
assert.deepEqual([input, output, cacheRead, totalTokens], [15, 2, 10, 27])
assert.notEqual(cost.totalFromProvider, true)
assert.equal(cost.total.toFixed(6), '0.000051')
console.log('PASS · 27 tokens · Pi list estimate $0.000051 · synthetic receipt $0.000020')
