#!/usr/bin/env node
import { readStreamReceipt } from './index.mjs'

function demo() {
  const head = { id: 'fixture', model: 'example', object: 'chat.completion.chunk' }
  const stop = { ...head, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
  const usage = { ...head, choices: [], usage: {
    prompt_tokens: 25, completion_tokens: 2, total_tokens: 27, cost: 0.00007,
    is_byok: false, prompt_tokens_details: { cached_tokens: 10 },
  } }
  const wire = [JSON.stringify(stop), JSON.stringify(usage), '[DONE]']
    .map(data => 'data: ' + data + '\n\n').join('')
  return [new TextEncoder().encode(wire)]
}

const args = process.argv.slice(2)
if (args.length === 1 && ['-', '--demo'].includes(args[0])) {
  try {
    const synthetic = args[0] === '--demo'
    const receipt = await readStreamReceipt(synthetic ? demo() : process.stdin)
    console.log(JSON.stringify(synthetic ? { synthetic, ...receipt } : receipt))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
} else {
  console.log('jarbird-stream-receipt --demo\njarbird-stream-receipt - < response.sse')
  if (args.length !== 1 || args[0] !== '--help') process.exitCode = 2
}
