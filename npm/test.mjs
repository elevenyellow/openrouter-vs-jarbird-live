import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { frames, response } from '../examples/vercel-ai-sdk/streaming/fixtures.mjs'
import { readStreamReceipt, ReceiptError } from 'jarbird-stream-receipt'

// Reuse the SDK fixtures without installing an SDK.
const rows = () => frames('openrouter')
const encode = text => new TextEncoder().encode(text)
const read = text => readStreamReceipt([encode(text)])
const wire = (parts = rows()) => parts.map(p => 'data: ' + JSON.stringify(p) + '\n\n').join('') +
  'data: [DONE]\n\n'
const expected = { inputTokens: 25, outputTokens: 2, cacheReadTokens: 0,
  cacheWriteTokens: 0, reasoningTokens: 0, billedUsd: 0.00007 }
const bad = f => {
  const data = rows()
  f(data)
  return assert.rejects(read(wire(data)), ReceiptError)
}

for (const side of ['openrouter', 'jarbird']) {
  test(side + ' one byte at a time, including split UTF-8 and CRLF', async () => {
    assert.deepEqual(await readStreamReceipt(response(frames(side)).body), expected)
  })
}

test('SSE comments, BOM, CR line ends, multiline data, escapes and nested values', async () => {
  const data = rows()
  data[0].choices[0].delta.content = '"cost": 9999, "nested": { "a":1 } \\ 🦜'
  const text = wire(data).replace(',"object"', ',\ndata: "object"').replaceAll('\n', '\r')
  assert.deepEqual(await read('\uFEFF: comment\r\r' + text), expected)
})

test('explicit zero is valid and absent details stay unknown', async () => {
  const data = rows()
  const usage = data.at(-1).usage
  delete usage.prompt_tokens_details
  delete usage.completion_tokens_details
  usage.cost = 0
  assert.deepEqual(await read(wire(data)), { ...expected, billedUsd: 0,
    cacheReadTokens: null, cacheWriteTokens: null, reasoningTokens: null })
})

test('reads and writes are within input, reasoning within output', async () => {
  const data = rows()
  const usage = data.at(-1).usage
  usage.prompt_tokens_details = { cached_tokens: 21, cache_write_tokens: 4 }
  usage.completion_tokens_details = { reasoning_tokens: 2 }
  assert.deepEqual(await read(wire(data)), { ...expected, cacheReadTokens: 21,
    cacheWriteTokens: 4, reasoningTokens: 2 })
})

test('no completion without stop, terminal usage, [DONE] and clean EOF', async () => {
  const text = wire()
  for (const value of ['', text.split('data: [DONE]')[0], text.slice(0, -1),
    text + 'data: [DONE]\n\n', text + 'data: {}\n\n', text + 'data: {',
    text.replace('data: ', 'event: error\ndata: '), text.replace('[DONE]', 'done')]) {
    await assert.rejects(read(value), ReceiptError)
  }
  await bad(a => a.splice(-2, 1))
  await bad(a => a.pop())
  await bad(a => a.push(a.at(-1)))
  await bad(a => { a[0].usage = a.at(-1).usage })
})

test('reject mixed, errored, multiple choice or unsupported tool calls', async () => {
  for (const part of [{ id: 'different' }, { model: 'other' }, { object: 'response' },
    { error: { message: 'secret' } }, { choices: [] }, { choices: [null] }]) {
    await bad(a => Object.assign(a[1], part))
  }
  for (const part of [{ index: 1 }, { error: {} }, { finish_reason: 'length' },
    { finish_reason: 'error' }, { delta: { tool_calls: [] } }, { delta: { refusal: 'no' } }]) {
    await bad(a => Object.assign(a[1].choices[0], part))
  }
  await bad(a => a[0].choices.push(a[0].choices[0]))
})

test('reject incomplete, contradictory and BYOK charges', async () => {
  for (const part of [{ cost: undefined }, { cost: '0' }, { cost: -1 }, { cost: null },
    { is_byok: undefined }, { is_byok: true }, { total_tokens: 25 }, { prompt_tokens: 0 },
    { completion_tokens: 1.5 }, { prompt_tokens: Number.MAX_SAFE_INTEGER },
    { prompt_tokens_details: [] }, { prompt_tokens_details: { cached_tokens: -1 } },
    { prompt_tokens_details: { cached_tokens: 24, cache_write_tokens: 2 } },
    { completion_tokens_details: { reasoning_tokens: 3 } }]) {
    await bad(a => Object.assign(a.at(-1).usage, part))
  }
})

test('duplicate JSON keys, overflow and underflow cannot hide amounts', async () => {
  for (const text of ['1e999', '1e-999', '99,"cost":0', '99,"co\\u0073t":0']) {
    await assert.rejects(read(wire().replace('0.00007', text)), ReceiptError)
  }
})

test('malformed bytes or rejected streams cannot leak an error from the source', async () => {
  async function* broken() {
    yield encode(wire())
    throw new ReceiptError('secret')
  }
  for (const source of [broken(), [Uint8Array.of(0xff)], ['unexpected string']]) {
    await assert.rejects(readStreamReceipt(source), e =>
      e instanceof ReceiptError && !e.message.includes('secret') && e.cause === undefined)
  }
})

test('bounded SSE event and total size', async () => {
  await assert.rejects(read('data: ' + 'x'.repeat(256 * 1024)), /256 KiB/)
  // The total limit is checked before parsing an oversized chunk.
  await assert.rejects(readStreamReceipt([new Uint8Array(64 * 1024 * 1024 + 1)]), /64 MiB/)
})

test('accept a matching JarBird stop footer only with usage and an empty delta', async () => {
  const data = rows()
  delete data[0].provider
  data.at(-1).choices = structuredClone(data.at(-2).choices)
  assert.deepEqual(await read(wire(data)), expected)
  for (const override of [{ finish_reason: null }, { finish_reason: 'error' }, { delta: { content: 'x' } }]) {
    const invalid = structuredClone(data)
    Object.assign(invalid.at(-1).choices[0], override)
    await assert.rejects(read(wire(invalid)), ReceiptError)
  }
  await bad(a => { a[1].provider = 'other' })
  await bad(a => a.splice(-1, 0, a.at(-2)))
})

test('zero output can be billed, rounded token counts are refused', async () => {
  const data = rows()
  Object.assign(data.at(-1).usage, { completion_tokens: 0, total_tokens: 25 })
  assert.deepEqual(await read(wire(data)), { ...expected, outputTokens: 0 })
  await assert.rejects(read(wire().replace('tokens":25', 'tokens":25.00000000000000001')), ReceiptError)
})

test('CLI emits only one redacted receipt and keeps errors free of input', () => {
  const cli = (...args) => spawnSync(process.execPath,
    [fileURLToPath(new URL('cli.mjs', import.meta.url)), ...args.slice(1)],
    { input: args[0], encoding: 'utf8' })
  const stdin = cli(wire(), '-')
  assert.equal(stdin.status, 0)
  assert.deepEqual(JSON.parse(stdin.stdout), expected)
  assert.equal(stdin.stderr, '')
  const demo = cli('', '--demo')
  assert.equal(demo.status, 0)
  assert.equal(JSON.parse(demo.stdout).synthetic, true)
  const invalid = cli('data: secret-only\n\n', '-')
  assert.equal(invalid.status, 1)
  assert.equal(invalid.stdout, '')
  assert.doesNotMatch(invalid.stderr, /secret-only/)
  assert.equal(cli('', '--help').status, 0)
  assert.equal(cli('', 'secret-only').status, 2)
})
