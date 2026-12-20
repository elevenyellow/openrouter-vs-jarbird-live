// Synthetic Chat Completions data. Both scenarios deliberately have the same charge.
export const model = 'anthropic/claude-sonnet-5.5'
export const prompt = 'What is 17 times 3? Reply with digits only.'

export function frames(side) {
  const header = {
    id: 'gen-fixture', object: 'chat.completion.chunk', created: 1797724800,
    model, provider: side === 'jarbird' ? 'openrouter' : 'fixture-upstream',
  }
  const chunk = (delta, finish_reason = null) => ({
    ...header, choices: [{ index: 0, delta, finish_reason }],
  })
  const usage = {
    prompt_tokens: 25, completion_tokens: 2, total_tokens: 27,
    prompt_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
    completion_tokens_details: { reasoning_tokens: 0 },
    is_byok: false, cost: 0.00007,
  }
  // Split a UTF-8 nonbreaking space across transport reads too.
  const parts = [chunk({ role: 'assistant', content: '\u00a05' }), chunk({ content: '1' })]
  const finish = chunk({}, 'stop')
  if (side === 'jarbird') {
    usage.cost_details = { baseline_cost: 0.00007 }
    return [...parts, { ...finish, usage }]
  }
  return [...parts, finish, { ...header, choices: [], usage }]
}

export function response(rows, done = true) {
  const data = rows.map(row => 'data: ' + JSON.stringify(row) + '\r\n\r\n').join('')
  const wire = ': keepalive\r\n\r\n' + data + (done ? 'data: [DONE]\r\n\r\n' : '')
  const bytes = new TextEncoder().encode(wire)
  let i = 0
  const body = new ReadableStream({
    pull(controller) {
      if (i === bytes.length) return controller.close()
      controller.enqueue(bytes.subarray(i, i + 1))
      i++
    },
  })
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
}
