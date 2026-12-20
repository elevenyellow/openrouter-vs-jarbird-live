import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalogue, config, generate, sample } from './models.mjs'

const page = (...data) => ({ data, total_count: data.length, links: { next: null } })
const noNetwork = () => assert.fail('Unexpected request')

test('offline example adds one provider with model limits and list rates', async () => {
  const doc = await generate([], noNetwork)
  assert.deepEqual(Object.keys(doc), ['providers'])
  assert.deepEqual(Object.keys(doc.providers), ['jarbird'])
  const { baseUrl, api, apiKey, models } = doc.providers.jarbird
  assert.equal(api, 'openai-completions')
  assert.equal(baseUrl, 'https://jarbird.com/api/v1')
  assert.equal(apiKey, '$JARBIRD_API_KEY')
  assert.equal(models.length, 1)
  assert.equal(models[0].id, sample.id)
  assert.deepEqual([models[0].contextWindow, models[0].maxTokens], [1000000, 128000])
  assert.deepEqual(models[0].cost, { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 })
})

test('one fixed anonymous GET, exact ID, no provider settings copied from the catalogue', async () => {
  let calls = 0
  const second = { ...sample, id: 'fixture/model.v2', apiKey: '!ignore', baseUrl: 'https://example.invalid',
    headers: { 'X-Example': '!ignore' }, pricing: { ...sample.pricing, input_cache_read: '0' } }
  const doc = await generate(['--catalogue', second.id], async (url, init) => {
    calls++
    assert.equal(url, catalogue)
    assert.equal(new URL(url).origin, 'https://jarbird.com')
    assert.equal(new URL(url).pathname, '/api/v1/models')
    assert.equal(new URL(url).searchParams.get('supported_parameters'), 'tools')
    assert.equal(new URL(url).searchParams.get('output_modalities'), 'text')
    assert.deepEqual([init.method, init.credentials, init.redirect, init.headers], ['GET', 'omit', 'error', undefined])
    return Response.json(page(sample, second))
  })
  assert.equal(calls, 1)
  assert.equal(doc.providers.jarbird.models[0].id, second.id)
  assert.equal(doc.providers.jarbird.models[0].cost.cacheRead, 0)
  assert.doesNotMatch(JSON.stringify(doc), /!ignore|example\.invalid/)
})

test('only explicit well-formed catalogue requests can use the network', async () => {
  for (const args of [['--live'], [sample.id], ['--catalogue'], ['--catalogue', sample.id, 'extra'],
    ['--catalogue', 'https://example.invalid'], ['--catalogue', sample.id + ':batch'], ['--catalogue', '../etc']]) {
    await assert.rejects(generate(args, noNetwork), /Usage|standard/)
  }
  await assert.rejects(generate(['--catalogue', sample.id], () => new Response(null, { status: 503 })), /503/)
})

test('refuse partial, absent and ambiguous model data', () => {
  for (const body of [null, page(), page(sample, sample), { ...page(sample), total_count: 2 },
    { ...page(sample), links: { next: 'http://example.invalid' } }]) {
    assert.throws(() => config(sample.id, body), /catalogue/)
  }
})

test('reject missing tools, malformed limits or absent list rates instead of guessing', () => {
  for (const patch of [{ supported_parameters: ['max_tokens'] }, { supported_parameters: ['tools'] },
    { architecture: { input_modalities: ['image'], output_modalities: ['text'] } }, { context_length: 1 },
    { context_length: Number.MAX_SAFE_INTEGER + 1 }, { top_provider: {} }, { pricing: {} },
    ...[null, 'NaN', '-1', '', '1e4', 3].map(rate => ({ pricing: { ...sample.pricing, completion: rate } }))]) {
    assert.throws(() => config(sample.id, page({ ...sample, ...patch })), /Expected|limits/)
  }
})
