import assert from 'node:assert/strict'
import test from 'node:test'

// Fail closed even if a future example drops the injected transport.
let outside = 0
globalThis.fetch = async () => { outside++; throw new Error('External fetch blocked') }
const { checkReceipt } = await import('./jarbird.mjs')
process.env.OPENAI_API_KEY = 'synthetic-other'
const usage = {
  prompt_tokens: 25, completion_tokens: 3, total_tokens: 28,
  prompt_tokens_details: { cached_tokens: 12 },
  cost: 0.001, cost_details: { baseline_cost: 0.0015 },
}
const envelope = { id: 'fixture', created: 1, model: 'anthropic/claude-sonnet-5.5' }
function fixture({ stream, usage, content = '51', finish = 'stop' }) {
  if (!stream) return Response.json({
    ...envelope, object: 'chat.completion', usage,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
  })
  const chunks = [
    { choices: [{ index: 0, delta: { role: 'assistant', content }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: finish }], usage },
  ]
  const frames = chunks.map(row => 'data: ' + JSON.stringify({ ...envelope, object: 'chat.completion.chunk', ...row }))
  return new Response([...frames, 'data: [DONE]', ''].join('\n\n'), { headers: { 'Content-Type': 'text/event-stream' } })
}
function run({ stream = false, apiKey = ' synthetic-jarbird ', receipt = usage, status = 200, ...rest } = {}) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url: String(url), auth: new Headers(init.headers).get('authorization'), body: JSON.parse(init.body) })
    if (status !== 200) return Response.json({ error: { message: 'fixture error' } }, { status })
    return fixture({ stream, usage: receipt, ...rest })
  }
  return { calls, result: checkReceipt({ apiKey, stream, fetch }) }
}

test('the adapter namespace wraps both routing and provider policy', async () => {
  const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible')
  const { generateText } = await import('ai')
  const bodies = []
  const jarbird = createOpenAICompatible({
    name: 'jarbird', apiKey: 'synthetic-jarbird', baseURL: 'https://jarbird.com/api/v1',
    fetch: async (url, init) => {
      assert.equal(url, 'https://jarbird.com/api/v1/chat/completions')
      const body = JSON.parse(init.body)
      bodies.push(body)
      // This local guard rejects the bad examples before any network traffic.
      if (body.provider?.data_collection !== 'deny') throw new Error('Missing policy')
      if (body.jarbird?.routing !== 'cheapest' || 'routing' in body) throw new Error('Misplaced preset')
      return fixture({ stream: false, usage })
    },
  })
  const check = providerOptions => generateText({
    model: jarbird(envelope.model), prompt: '17 * 3', maxRetries: 0, providerOptions,
  })
  const provider = { data_collection: 'deny' }
  const preset = { routing: 'cheapest' }
  await check({ jarbird: { jarbird: preset, provider } })
  await assert.rejects(check({ jarbird: { ...preset, provider } }), /Misplaced preset/)
  await assert.rejects(check({ openrouter: { jarbird: preset, provider } }), /Missing policy/)
  assert.equal(bodies.length, 3)
  assert.deepEqual(bodies[0].jarbird, preset)
  assert.deepEqual(bodies[0].provider, provider)
  assert.equal(bodies[1].routing, 'cheapest')
  assert.equal(bodies[2].provider, undefined)
})

test('blank key never falls back to the other API key', async () => {
  const { calls, result } = run({ apiKey: '  ' })
  await assert.rejects(result, /Set JARBIRD_API_KEY/)
  assert.equal(calls.length, 0)
})
for (const stream of [false, true]) {
  test('checkReceipt rejects providerOptions before sending, stream=' + stream, async () => {
    let calls = 0
    const fetch = async () => { calls++; return fixture({ stream, usage }) }
    const policy = { jarbird: { provider: { data_collection: 'deny' } } }
    for (const providerOptions of [policy, undefined]) {
      await assert.rejects(checkReceipt({ apiKey: 'synthetic', stream, fetch, providerOptions }),
        /No request sent\. checkReceipt does not accept providerOptions/)
    }
    assert.equal(calls, 0)
  })
  test('one request, native effort and final raw cost, stream=' + stream, async () => {
    const { calls, result } = run({ stream })
    assert.deepEqual(await result, {
      model: envelope.model, mode: stream ? 'stream' : 'buffered', correct: true,
      inputTokens: 25, outputTokens: 3, cacheReadTokens: 12, cacheWriteTokens: null,
      billedUsd: 0.001, openRouterListUsd: 0.0015,
    })
    assert.equal(calls.length, 1)
    const [{ url, auth, body }] = calls
    assert.equal(url, 'https://jarbird.com/api/v1/chat/completions')
    assert.equal(auth, 'Bearer synthetic-jarbird')
    assert.equal(body.model, envelope.model)
    assert.equal(body.max_tokens, 128)
    assert.equal(body.reasoning_effort, 'low')
    assert.equal(body.reasoning, undefined)
    assert.equal(!!body.stream, stream)
    assert.equal(!!body.stream_options?.include_usage, stream)
  })
  test('missing costs rejected, stream=' + stream, async () => {
    await assert.rejects(run({ stream, receipt: { ...usage, cost: null } }).result, /receipt/)
  })
}
test('receipt and answer correctness remain independent', async () => {
  const result = await run({ content: '52' }).result
  assert.equal(result.correct, false)
  assert.equal(result.billedUsd, usage.cost)
})
test('invalid comparisons and partial responses fail closed', async () => {
  await assert.rejects(run({ receipt: { ...usage, cost: 3 } }).result, /receipt/)
  await assert.rejects(run({ finish: 'length' }).result, /Incomplete text/)
})
test('no price reduction is required for a valid receipt', async () => {
  const receipt = { ...usage, cost: usage.cost_details.baseline_cost }
  const result = await run({ receipt }).result
  assert.equal(result.billedUsd, result.openRouterListUsd)
})

for (const stream of [false, true]) {
  test('missing, zero and positive cache counts remain distinct, stream=' + stream, async () => {
    const read = details => run({ stream, receipt: { ...usage, prompt_tokens_details: details } }).result
    for (const details of [undefined, null, {}, { cached_tokens: null }]) {
      const unknown = await read(details)
      assert.equal(unknown.cacheReadTokens, null)
      assert.equal(unknown.cacheWriteTokens, null)
    }
    const cold = await read({ cached_tokens: 0 })
    const warm = await read({ cached_tokens: 25, cache_write_tokens: 0 })
    assert.equal(cold.cacheReadTokens, 0)
    assert.equal(warm.cacheReadTokens, 25)
    assert.equal(warm.cacheWriteTokens, 0)
    assert.equal(warm.billedUsd, cold.billedUsd)
  })
  test('bad counts cannot produce receipts, stream=' + stream, async () => {
    for (const details of [
      { cached_tokens: -1 }, { cached_tokens: 1.25 }, { cached_tokens: 26 },
      { cached_tokens: Number.MAX_SAFE_INTEGER + 1 }, { cached_tokens: '12' },
      { cache_write_tokens: -1 }, { cache_write_tokens: 26 },
      { cache_write_tokens: 1.5 }, { cached_tokens: 12, cache_write_tokens: 14 },
    ]) {
      await assert.rejects(run({ stream, receipt: { ...usage, prompt_tokens_details: details } }).result)
    }
    for (const override of [
      { prompt_tokens: undefined }, { prompt_tokens: -1 }, { completion_tokens: 0.5 },
      { prompt_tokens: Number.MAX_SAFE_INTEGER }, { total_tokens: 29 },
    ]) {
      await assert.rejects(run({ stream, receipt: { ...usage, ...override } }).result)
    }
  })
  test('bad amounts cannot produce receipts, stream=' + stream, async () => {
    for (const v of [undefined, null, '0.001', -0.5, Number.MAX_VALUE, Infinity]) {
      await assert.rejects(run({ stream, receipt: { ...usage, cost: v } }).result)
      await assert.rejects(run({ stream, receipt: { ...usage, cost_details: { baseline_cost: v } } }).result)
    }
    await assert.rejects(run({ stream, receipt: { ...usage, cost_details: {} } }).result)
    await assert.rejects(run({ stream, receipt: { ...usage, cost: 0, cost_details: { baseline_cost: 0 } } }).result)
  })
  test('status 503 only attempts once, stream=' + stream, async () => {
    const { calls, result } = run({ stream, status: 503 })
    await assert.rejects(result)
    assert.equal(calls.length, 1)
  })
}
test.after(() => assert.equal(outside, 0))
