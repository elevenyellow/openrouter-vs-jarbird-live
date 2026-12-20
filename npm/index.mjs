/** An input-independent diagnostic. Never attach the response or parser error. */
export class ReceiptError extends Error {}
class InvalidInput extends Error {}

const requireField = (ok, reason) => {
  if (!ok) throw new InvalidInput(reason)
}
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const count = v => Number.isSafeInteger(v) && v >= 0
const nonempty = v => typeof v === 'string' && v.trim().length > 0

function receipt(usage) {
  const input = usage?.prompt_tokens
  const output = usage?.completion_tokens
  const prompt = usage?.prompt_tokens_details
  const completion = usage?.completion_tokens_details
  const reads = prompt?.cached_tokens ?? null
  const writes = prompt?.cache_write_tokens ?? null
  const reasoning = completion?.reasoning_tokens ?? null
  requireField(count(input) && input > 0 && count(output) &&
    count(input + output) && usage.total_tokens === input + output &&
    (prompt == null || record(prompt)) && (completion == null || record(completion)) &&
    [reads, writes, reasoning].every(n => n === null || count(n)) &&
    (reads ?? 0) + (writes ?? 0) <= input && (reasoning ?? 0) <= output,
  'Inconsistent token counts.')
  requireField(usage.is_byok === false, 'Expected an explicit non-BYOK receipt.')
  const cost = usage.cost
  requireField(Number.isFinite(cost) && cost >= 0 && cost <= Number.MAX_SAFE_INTEGER,
    'Missing or invalid usage.cost.')
  return { inputTokens: input, outputTokens: output, cacheReadTokens: reads,
    cacheWriteTokens: writes, reasoningTokens: reasoning, billedUsd: cost }
}

// Accept only the data and comment lines used by Chat Completions. Buffer one
// bounded event, including across split UTF-8 sequences. Handle LF, CRLF and CR.
async function* events(source) {
  const bytes = new Uint8Array(256 * 1024)
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let line = 0, used = 0, total = 0, previousCR = false, first = true
  let fields = []
  for await (const chunk of source) {
    requireField(chunk instanceof Uint8Array, 'Expected raw SSE bytes.')
    total += chunk.length
    requireField(total <= 64 * 1024 * 1024, 'Stream exceeds 64 MiB.')
    for (const byte of chunk) {
      if (previousCR && byte === 10) {
        previousCR = false
        continue
      }
      previousCR = byte === 13
      if (!previousCR && byte !== 10) {
        requireField(used < bytes.length, 'Event exceeds 256 KiB.')
        bytes[used++] = byte
        continue
      }
      let text = decoder.decode(bytes.subarray(line, used))
      if (first) text = text.replace(/^\uFEFF/, '')
      first = false
      line = used
      if (text === '') {
        if (fields.length) yield fields.join('\n')
        fields = []
        line = used = 0
      } else if (!text.startsWith(':')) {
        requireField(text.startsWith('data:'), 'Unsupported SSE field.')
        fields.push(text.slice(text[5] === ' ' ? 6 : 5))
      }
    }
  }
  requireField(used === 0 && fields.length === 0, 'Truncated SSE event.')
}

function parseChunk(data) {
  // JSON.parse normally keeps only the last duplicate. Count every source
  // object member and compare to the surviving members, including nested ones.
  let members = 0
  const chunk = JSON.parse(data, (key, value, context) => {
    if (record(value)) members += Object.keys(value).length
    if (typeof value === 'number') {
      if (key.endsWith('_tokens') || key === 'index') {
        requireField(/^\d+$/.test(context.source), 'Expected integer token counts and indices.')
      }
      requireField(Number.isFinite(value) && (value !== 0 || !/[1-9]/.test(context.source.split(/[eE]/)[0])),
        'Invalid numeric field.')
    }
    return value
  })
  for (const match of data.matchAll(/"(?:[^"\\]|\\.)*"\s*(:?)/g)) {
    if (match[1]) members--
  }
  requireField(members === 0, 'Duplicate JSON field.')
  return chunk
}

export async function readStreamReceipt(source) {
  let identity, provider, stopped = false, done = false, result
  try {
    for await (const event of events(source)) {
      requireField(!done, 'Unexpected data after [DONE].')
      if (event === '[DONE]') {
        done = true
        continue
      }
      requireField(!result, 'Unexpected data after terminal usage.')
      const frame = parseChunk(event)
      requireField(frame?.object === 'chat.completion.chunk' && frame.error == null &&
        nonempty(frame.id) && nonempty(frame.model) && Array.isArray(frame.choices),
      'Expected a Chat Completions chunk without errors.')
      identity ??= { id: frame.id, model: frame.model }
      requireField(frame.id === identity.id && frame.model === identity.model, 'Mixed responses.')
      if (frame.provider != null) {
        provider ??= frame.provider
        requireField(nonempty(provider) && provider === frame.provider, 'Inconsistent provider.')
      }
      if (frame.choices.length === 0) {
        requireField(stopped && frame.usage != null, 'Expected usage after stop.')
      } else {
        const choice = frame.choices[0]
        requireField(frame.choices.length === 1 && choice?.index === 0 &&
          choice.error == null && record(choice.delta) && choice.delta.tool_calls == null &&
          choice.delta.function_call == null && choice.delta.refusal == null &&
          (choice.finish_reason == null || choice.finish_reason === 'stop'),
        'Expected a single choice with a clean stop.')
        // A JarBird relay may repeat choice zero's stop on its empty billing footer.
        if (stopped) {
          requireField(frame.usage != null && choice.finish_reason === 'stop' &&
            Object.keys(choice.delta).length === 0, 'Unexpected choice after stop.')
        }
        stopped = choice.finish_reason === 'stop'
      }
      if (frame.usage != null) {
        requireField(stopped, 'Usage before stop is unsupported.')
        result = receipt(frame.usage)
      }
    }
  } catch (error) {
    throw new ReceiptError(error instanceof InvalidInput
      ? error.message : 'Unreadable stream, invalid UTF-8 or malformed JSON.')
  }
  if (!done) throw new ReceiptError('Missing [DONE]. Check for an interrupted stream.')
  if (!result) throw new ReceiptError('Missing terminal usage. Read through the final event.')
  return result
}
