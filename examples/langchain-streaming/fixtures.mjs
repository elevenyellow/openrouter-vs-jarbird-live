// Match the browser demo's Complete sample byte for byte. The second stream
// moves its one usage record onto the stop without changing the answer.
const header = { id: 'synthetic', model: 'example', object: 'chat.completion.chunk' }
const choice = (delta, finish_reason = null) =>
  ({ ...header, choices: [{ index: 0, delta, finish_reason }] })
const text = choice({ content: '51' })
const stop = choice({}, 'stop')
export const usage = {
  prompt_tokens: 25, completion_tokens: 2, total_tokens: 27,
  cost: 0.00007, is_byok: false,
}
const sse = frames =>
  frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join('') + 'data: [DONE]\n\n'

export const separate = sse([text, stop, { ...header, choices: [], usage }])
export const inline = sse([text, { ...stop, usage }])
