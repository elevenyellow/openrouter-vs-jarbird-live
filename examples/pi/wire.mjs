// Optional adapter check for @earendil-works/pi-ai 1.10.0. No CLI sessions.
import assert from 'node:assert/strict'
import { stream } from '@earendil-works/pi-ai/api/openai-completions'
import { generate } from './models.mjs'

const { api, baseUrl, models } = (await generate([])).providers.jarbird
assert.equal(baseUrl, 'https://jarbird.com/api/v1')
assert.equal(api, 'openai-completions')
const model = { ...models[0], api, provider: 'jarbird', baseUrl: 'https://fixture.invalid/api/v1' }
const context = { messages: [{ role: 'user', content: 'Synthetic check', timestamp: 1 }] }
let requests = 0
const result = await stream(model, context, {
  apiKey: 'example-only', maxRetries: 0, maxTokens: 64,
  fetch: async (url, init) => {
    const request = new Request(url, init)
    assert.equal(++requests, 1)
    assert.equal(request.method, 'POST')
    assert.equal(request.url, model.baseUrl + '/chat/completions')
    assert.equal(request.headers.get('authorization') === 'Bearer example-only', true)
    const body = await request.json()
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
}).result()

assert.equal(requests, 1)
assert.equal(result.stopReason, 'stop')
assert.equal(result.content[0].text, 'OK')
const { input, output, cacheRead, totalTokens, cost } = result.usage
assert.deepEqual([input, output, cacheRead, totalTokens], [15, 2, 10, 27])
assert.equal(cost.total.toFixed(6), '0.000051')
console.log('PASS · 27 tokens · Pi list estimate $0.000051 · synthetic receipt $0.000020')
