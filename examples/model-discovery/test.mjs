import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { check, fixtures } from './check.mjs'

const id = 'anthropic/claude-sonnet-5.5'
const spec = JSON.parse(readFileSync(new URL('../../site/catalog.openapi.json', import.meta.url)))
const mock = queue => () => Response.json(queue.shift())

test('the contract describes anonymous GET operations only', () => {
  assert.equal(spec.openapi, '3.1.0')
  assert.deepEqual(spec.servers, [{ url: 'https://jarbird.com/api/v1' }])
  assert.deepEqual(spec.security, [])
  assert.deepEqual(Object.keys(spec.paths), ['/models', '/models/{author}/{slug}/endpoints'])
  for (const operation of Object.values(spec.paths)) {
    assert.deepEqual(Object.keys(operation), ['get'])
    assert.equal(operation.get.security, undefined)
    assert.equal(operation.get.requestBody, undefined)
  }
})

test('preserve filters and HTTPS even if a page advertises an unrelated URL', async () => {
  const queue = fixtures()
  queue[0].links.next = 'http://elsewhere.invalid/models'
  const urls = []
  const result = await check((url, init) => {
    assert.equal(init.method, 'GET')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers, undefined)
    urls.push(url)
    return Response.json(queue.shift())
  }, 1)
  assert.deepEqual(urls, [
    'https://jarbird.com/api/v1/models?limit=1&offset=0&supported_parameters=tools&output_modalities=text',
    'https://jarbird.com/api/v1/models?limit=1&offset=1&supported_parameters=tools&output_modalities=text',
    'https://jarbird.com/api/v1/models/' + id + '/endpoints',
  ])
  assert.deepEqual(result, { id, required: ['tools', 'structured_outputs'], matching: 1, listed: 2 })
})

test('parameters must coexist on the same endpoint', async () => {
  const queue = fixtures()
  queue[2].data.endpoints[1].supported_parameters = ['structured_outputs']
  assert.equal((await check(mock(queue), 1)).matching, 0)
})

test('stop on an empty result, malformed page or endless pagination', async () => {
  await assert.rejects(check(mock([{ data: [], total_count: 0, links: { next: null } }])), /absent/)
  await assert.rejects(check(mock([{ data: [] }])), /Unexpected model/)
  const pages = Array(3).fill(fixtures()[0])
  await assert.rejects(check(mock(pages), 1), /Page limit/)
})

test('do not infer support from a bad provider listing or a 404 error', async () => {
  const queue = fixtures()
  queue[2].data.endpoints[0].model_id = 'other/model'
  await assert.rejects(check(mock(queue), 1), /Unexpected endpoint/)
  const problem = spec.paths['/models/{author}/{slug}/endpoints'].get.responses[404]
  assert.deepEqual(problem.content['application/json'].example, {
    error: { code: 404, message: 'anthropic/no-such-model is not a valid model ID', metadata: {} },
  })
  const [first, last] = fixtures()
  const responses = [Response.json(first), Response.json(last),
    Response.json(problem.content['application/json'].example, { status: 404 })]
  await assert.rejects(check(() => responses.shift(), 1), /Catalogue HTTP 404/)
})

test('a missing parameter list or null payload is incomplete, not a negative match', async () => {
  const queue = fixtures()
  delete queue[2].data.endpoints[0].supported_parameters
  await assert.rejects(check(mock(queue), 1), /Unexpected endpoint/)
  const [first, last] = fixtures()
  await assert.rejects(check(mock([first, last, null]), 1), /Unexpected endpoint/)
})
