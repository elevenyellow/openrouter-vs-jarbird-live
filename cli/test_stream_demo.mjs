import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { separate, inline } from '../examples/langchain-streaming/fixtures.mjs'
import { readStreamReceipt, ReceiptError } from '../npm/index.mjs'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const html = read('site/stream-receipt.html')
const moduleText = html.split('<script type="module">')[1].split('</script>')[0]
const { replay } = await import('data:text/javascript;base64,' + Buffer.from(moduleText).toString('base64'))

test('the static streaming preview links the public image without loading it in the demo', () => {
  const head = html.split('<style>')[0]
  const url = 'https://elevenyellow.github.io/openrouter-vs-jarbird-live/stream-receipt.html'
  assert.ok(head.includes('<link rel="canonical" href="' + url + '">'))
  assert.ok(head.includes('<meta property="og:url" content="' + url + '">'))
  assert.ok(head.includes('<meta property="og:image" content="https://jarbird.com/images/night-moon-ridge.png">'))
  assert.match(head, /<meta property="og:image:alt" content="[^"]+">/)
  assert.ok(head.includes('<meta name="twitter:card" content="summary_large_image">'))
})

test('the offline demo embeds the released parser and permits only its own inline assets', () => {
  assert.ok(moduleText.includes(read('npm/index.mjs')), 'Run python3 bench/sync_stream_demo.py')
  assert.equal(html.match(/<script\b/g).length, 1)
  assert.match(html, /default-src 'none'; .*connect-src 'none'/)
  assert.doesNotMatch(html, /unsafe-inline|\bfetch\s*\(|XMLHttpRequest|<form|localStorage|sessionStorage|sendBeacon|innerHTML|\bsrc=/)
  for (const [tag, text] of [['script', moduleText], ['style', html.split('<style>')[1].split('</style>')[0]]]) {
    const hash = createHash('sha256').update(text).digest('base64')
    assert.ok(html.includes(tag + "-src 'sha256-" + hash + "'"), 'Run python3 bench/sync_stream_demo.py')
  }
  assert.equal(html.match(/<input\b/g).length, 4)
  assert.equal(html.match(/<input type="radio" name="sample"/g).length, 4)
  assert.match(html, /<section id="fallback"[\s\S]*?Interrupted\.[\s\S]*?JavaScript enabled/)
})

test('the demo links directly to the receipt comparison under one campaign', () => {
  const href = 'https://jarbird.com/docs/openrouter-migration/?utm_source=gh_pages&amp;utm_medium=demo&amp;utm_campaign=stream_receipt#receipts'
  assert.ok(html.includes('href="' + href + '"'))
  assert.equal(html.split('utm_campaign=stream_receipt').length, 2)
})

for (const [sample, charge, hasUsage, done] of [
  ['complete', 0.00007, true, true],
  ['missing', null, false, true],
  ['zero', 0, true, true],
  ['interrupted', null, true, false],
]) {
  test(sample + ' matches the raw stream and the standalone checker', async () => {
    const { wire, result, events } = await replay(sample)
    assert.ok(html.includes('value="' + sample + '"'))
    assert.equal(events.length, 4)
    assert.equal(wire.includes('"usage":'), hasUsage)
    assert.equal(wire.endsWith('data: [DONE]\n\n'), done)
    const source = readStreamReceipt([new TextEncoder().encode(wire)])
    if (charge === null) {
      assert.equal(result, undefined)
      await assert.rejects(source, ReceiptError)
    } else {
      assert.deepEqual(result, await source)
      assert.equal(result.inputTokens, 25)
      assert.equal(result.outputTokens, 2)
      assert.equal(result.billedUsd, charge)
    }
  })
}

test('the linked LangChain example changes only terminal usage placement', async () => {
  const href = 'https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples/langchain-streaming'
  assert.equal(html.split('href="' + href + '"').length, 2)
  const complete = await replay('complete')
  assert.equal(separate, complete.wire)
  const [text, stop, usage, done] = separate.trim().split('\n\n')
  const merged = { ...JSON.parse(stop.slice(6)), usage: JSON.parse(usage.slice(6)).usage }
  assert.equal(inline, [text, 'data: ' + JSON.stringify(merged), done, ''].join('\n\n'))
  assert.deepEqual(await readStreamReceipt([new TextEncoder().encode(inline)]), complete.result)
})
