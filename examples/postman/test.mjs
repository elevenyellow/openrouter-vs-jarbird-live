import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const file = new URL('../../site/catalog.postman_collection.json', import.meta.url)
const collection = JSON.parse(readFileSync(file, 'utf8'))
const pages = [0, 1].map(offset =>
  'https://jarbird.com/api/v1/models?limit=1&offset=' + offset + '&supported_parameters=tools&output_modalities=text')
const endpoint = 'https://jarbird.com/api/v1/models/anthropic/claude-sonnet-5.5/endpoints'

test('three fixed HTTPS reads without authentication, cookies or redirects', () => {
  assert.equal(collection.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json')
  assert.deepEqual(Object.keys(collection).sort(), ['event', 'info', 'item'])
  assert.deepEqual(collection.item.map(item => item.request.url), [...pages, endpoint])
  for (const item of collection.item) {
    assert.deepEqual(item.protocolProfileBehavior, { disableCookies: true, followRedirects: false, strictSSL: true })
    const { description, ...request } = item.request
    assert.ok(description)
    assert.deepEqual(request, { url: request.url, method: 'GET', auth: { type: 'noauth' } })
    assert.equal(item.item, undefined)
    assert.equal(item.response, undefined)
  }
})

test('only response checks with a same-endpoint capability test', () => {
  const events = collection.event.concat(collection.item.flatMap(item => item.event ?? []))
  assert.equal(events.length, 2)
  for (const { listen, script } of events) {
    assert.equal(listen, 'test')
    assert.equal(script.type, 'text/javascript')
    const source = script.exec.join('\n')
    for (const [, member] of source.matchAll(/\bpm\.(\w+)/g)) {
      assert.ok(['test', 'expect', 'request', 'response'].includes(member), member)
    }
  }
  const check = collection.item[2].event[0].script.exec.join('\n')
  assert.ok(check.includes("params.includes('tools') && params.includes('structured_outputs')"))
})
