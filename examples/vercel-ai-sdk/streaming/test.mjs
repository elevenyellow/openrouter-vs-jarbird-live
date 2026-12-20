import assert from 'node:assert/strict'
import test from 'node:test'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { stepCountIs, streamText, tool } from 'ai'
import { z } from 'zod'
import { frames, model, prompt, response } from './fixtures.mjs'
import { replay } from './replay.mjs'

globalThis.fetch = () => { throw new Error('Network disabled') }

test('the pinned OpenRouter defaults silently omit generic low effort and stream_options', async () => {
  let sent
  const router = createOpenRouter({
    apiKey: 'dummy-openrouter',
    fetch: async (_url, init) => {
      sent = JSON.parse(init.body)
      return response(frames('openrouter'))
    },
  })
  const result = streamText({
    model: router(model), prompt, reasoning: 'low', maxOutputTokens: 128,
    maxRetries: 0, streamRetries: 0,
  })
  assert.equal((await result.text).trim(), '51')
  assert.deepEqual(await result.warnings, [])
  for (const key of ['reasoning', 'reasoning_effort', 'stream_options']) {
    assert.equal(key in sent, false)
  }
  assert.equal((await result.finalStep).providerMetadata.openrouter.provider, 'fixture-upstream')
})

test('retaining the old namespace silently drops the required policy on the compatible adapter', async () => {
  let sent
  const jarbird = createOpenAICompatible({
    name: 'jarbird', baseURL: 'https://jarbird.com/api/v1', apiKey: 'dummy-jarbird', includeUsage: true,
    fetch: async (_url, init) => {
      sent = JSON.parse(init.body)
      return response(frames('jarbird'))
    },
  })
  const result = streamText({
    model: jarbird(model), prompt, maxRetries: 0, streamRetries: 0,
    providerOptions: { openrouter: { provider: { data_collection: 'deny' } } },
  })
  await result.text
  assert.deepEqual(await result.warnings, [])
  assert.equal('provider' in sent, false)
})

for (const side of ['openrouter', 'jarbird']) {
  const jarbird = side === 'jarbird'
  const change = mutate => {
    const rows = frames(side)
    mutate(rows, rows.at(-1).usage)
    return replay(side, {rows})
  }
  test(side + ': real adapter, one-byte chunks, explicit effort and usage', async () => {
    const report = await replay(side)
    assert.equal(report.side, side)
    assert.equal(report.request.model, model)
    assert.equal(report.request.stream_options.include_usage, true)
    assert.deepEqual(report.request.provider, { data_collection: 'deny' })
    assert.deepEqual(report.request.reasoning, jarbird ? undefined : {effort:'low'})
    assert.equal(report.request.reasoning_effort, jarbird ? 'low' : undefined)
    assert.equal(report.provider, jarbird ? 'openrouter' : 'fixture-upstream')
    assert.equal(report.providerInMetadata, jarbird ? null : report.provider)
    assert.equal(report.correct, true)
    assert.equal(report.inputTokens, 25)
    assert.equal(report.outputTokens, 2)
    assert.equal(report.billedUsd, 0.00007)
    assert.equal(report.openRouterListUsd, jarbird ? 0.00007 : null)
  })
  test(side + ': one generation, one text choice and one consistent route', async () => {
    await assert.rejects(change(rows => { rows.at(-1).provider = 'changed' }), /Incomplete/)
    await assert.rejects(change(rows => { rows.at(-1).id = 'other' }), /Incomplete/)
    await assert.rejects(change(rows => { rows[1].choices[0].index = 1 }), /Incomplete/)
    await assert.rejects(change(rows => { delete rows[1].choices[0].index }), /Incomplete/)
    await assert.rejects(change(rows => { rows[1].object = 'chat.completion' }), /Incomplete/)
    await assert.rejects(change(rows => { rows[1].provider = ' ' }), /Incomplete/)
    await assert.rejects(change(rows => { rows[1].choices[0].finish_reason = 'stop' }), /Incomplete/)
  })
  test(side + ': a wrong answer still has a charge', async () => {
    const report = await change(rows => { rows[1].choices[0].delta.content = '2' })
    assert.equal(report.correct, false)
    assert.equal(report.billedUsd, 0.00007)
  })
  test(side + ': missing cache breakdowns stay unknown', async () => {
    const result = await change((_,usage) => { delete usage.prompt_tokens_details })
    assert.equal(result.cacheReadTokens, null)
    assert.equal(result.cacheWriteTokens, null)
  })
  test(side + ': a missing receipt, missing cost and inconsistent counts all fail', async () => {
    await assert.rejects(change(rows => { delete rows.at(-1).usage }), /usage|Incomplete/)
    await assert.rejects(change((_,usage) => { delete usage.cost }), /usage/)
    await assert.rejects(change((_,usage) => { usage.total_tokens = 999 }), /usage/)
    await assert.rejects(change((_,usage) => { usage.prompt_tokens_details.cached_tokens = 30 }), /usage/)
    await assert.rejects(change((_,usage) => { usage.is_byok = true }), /usage/)
  })
  test(side + ': truncated transport, truncated output and duplicate receipts all fail', async () => {
    await assert.rejects(replay(side, {done:false}), /Incomplete/)
    await assert.rejects(change(rows => { rows.splice(1) }), /Incomplete/)
    await assert.rejects(change(rows => { rows[2].choices[0].finish_reason = 'length' }), /Incomplete/)
    await assert.rejects(change(rows => { rows.push(rows.at(-1)) }), /Incomplete/)
  })
  test(side + ': errors, refusals and tool calls cannot pass as completed text', async () => {
    const error = { code: 502, message: 'synthetic disconnect' }
    await assert.rejects(change(rows => { rows.splice(1, 1, { error, choices: [] }) }), /Incomplete/)
    await assert.rejects(change(rows => { rows[1].choices[0].error = error }), /Incomplete/)
    for (const extra of [{ tool_calls: [] }, { function_call: { name: 'other' } }, { refusal: 'declined' }]) {
      await assert.rejects(change(rows => { Object.assign(rows[1].choices[0].delta, extra) }), /Incomplete/)
    }
  })
  test(side + ': no HTTP retry on a rate limit or server error', async () => {
    for (const status of [429, 503]) await assert.rejects(replay(side, {status}), /after one attempt/)
  })
}

test('OpenRouter: stop and [DONE] without the final usage chunk leave the charge unknown', async () => {
  const rows = frames('openrouter')
  const receipt = rows.pop()
  assert.deepEqual(receipt.choices, [])
  assert.equal(rows.at(-1).choices[0].finish_reason, 'stop')
  await assert.rejects(replay('openrouter', { rows }), /Missing route or final usage/)
})

test('the Jarbird fixture must use the expected route for data_collection deny', async () => {
  const rows = frames('jarbird')
  for (const row of rows) row.provider = 'unexpected-relay'
  await assert.rejects(replay('jarbird', { rows }), /Unexpected route/)
})

test('Jarbird requires its own list baseline even when a billed cost is available', async () => {
  for (const cost_details of [undefined, {baseline_cost:0.00006}]) {
    const rows = frames('jarbird')
    rows.at(-1).usage.cost_details = cost_details
    await assert.rejects(replay('jarbird',{rows}), /baseline_cost/)
  }
})

test('OpenRouter: second request carries the tool result name and each step has its own cost', async () => {
  const sent = []
  const detail = { type: 'reasoning.text', format: 'anthropic-claude-v1', index: 0 }
  const call = { id: 'call-1', type: 'function', function: { name: 'multiply', arguments: '{}' } }
  const router = createOpenRouter({
    apiKey: 'dummy-openrouter', compatibility: 'strict',
    fetch: async (url, init) => {
      assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions')
      sent.push(JSON.parse(init.body))
      assert.ok(sent.length <= 2)
      if (sent.length === 2) return response(frames('openrouter'))
      const header = {
        id: 'gen-tool', object: 'chat.completion.chunk', created: 1797724799, model, provider: 'fixture-upstream',
      }
      const chunk = (delta, finish_reason = null) => ({ ...header, choices: [{ index: 0, delta, finish_reason }] })
      return response([
        chunk({ role: 'assistant', reasoning: 'fixture', reasoning_details: [{ ...detail, text: 'fixture' }] }),
        chunk({ reasoning_details: [{ ...detail, signature: 'fixture-only' }] }),
        chunk({ tool_calls: [{ ...call, index: 0 }] }),
        chunk({}, 'tool_calls'),
        { ...header, choices: [], usage: {
          prompt_tokens: 12, completion_tokens: 6, total_tokens: 18, cost: 0.00003, is_byok: false,
        } },
      ])
    },
  })
  const result = streamText({
    model: router(model), prompt, maxOutputTokens: 128, maxRetries: 0, streamRetries: 0,
    stopWhen: stepCountIs(2), abortSignal: AbortSignal.timeout(5000),
    tools: { multiply: tool({ inputSchema: z.object({}), execute: async () => String(17 * 3) }) },
    providerOptions: { openrouter: { provider: { data_collection: 'deny' }, reasoning: { effort: 'low' } } },
  })
  const steps = await result.steps
  assert.equal(sent.length, 2)
  for (const body of sent) {
    assert.deepEqual(body.provider, { data_collection: 'deny' })
    assert.deepEqual(body.reasoning, { effort: 'low' })
  }
  assert.equal(sent[1].messages.length, 3)
  const [, assistant, output] = sent[1].messages
  assert.equal(assistant.reasoning, 'fixture')
  assert.deepEqual(assistant.tool_calls, [call])
  assert.deepEqual(assistant.reasoning_details, [{ ...detail, text: 'fixture', signature: 'fixture-only' }])
  assert.deepEqual(output, { role: 'tool', tool_call_id: 'call-1', name: 'multiply', content: '51' })
  assert.deepEqual(steps.map(step => step.response.id), ['gen-tool', 'gen-fixture'])
  assert.deepEqual(steps.map(step => step.providerMetadata.openrouter.usage.cost), [0.00003, 0.00007])
  assert.equal((await result.finalStep).providerMetadata.openrouter.usage.cost, 0.00007)
})
