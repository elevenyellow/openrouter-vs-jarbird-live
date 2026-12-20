import { pathToFileURL } from 'node:url'

const baseUrl = 'https://jarbird.com/api/v1'
export const catalogue = baseUrl + '/models?limit=200&supported_parameters=tools&output_modalities=text'

// Selected fields from the public catalogue on 2026-12-20 UTC.
export const sample = {
  id: 'anthropic/claude-sonnet-5.5',
  context_length: 1000000, top_provider: { max_completion_tokens: 128000 },
  architecture: { input_modalities: ['text', 'image', 'file'], output_modalities: ['text'] },
  supported_parameters: ['tools', 'max_tokens'],
  pricing: { prompt: '0.000002', completion: '0.00001', input_cache_read: '0.0000001', input_cache_write: '0.0000025' },
}

function perMillion(rate) {
  if (typeof rate !== 'string' || !/^(?:0|[1-9]\d{0,3})(?:\.\d{1,12})?$/.test(rate)) {
    throw Error('Expected a nonnegative decimal list price for each token category')
  }
  return Number(rate + 'e6')
}

function validateId(id) {
  if (typeof id !== 'string' || id.length > 160 || !/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(id)) {
    throw Error('Expected a standard author/model ID')
  }
}

export function config(id, page) {
  validateId(id)
  if (!Array.isArray(page?.data) || page.total_count !== page.data.length || page.links?.next !== null) {
    throw Error('Incomplete catalogue. Check the model listing before generating a provider')
  }
  const matches = page.data.filter(row => row?.id === id)
  if (matches.length !== 1) {
    throw Error('Choose one exact standard author/model ID from the catalogue')
  }
  const [row] = matches
  const has = (array, item) => Array.isArray(array) && array.includes(item)
  if (!has(row.architecture?.input_modalities, 'text') || !has(row.architecture?.output_modalities, 'text')
      || !has(row.supported_parameters, 'tools') || !has(row.supported_parameters, 'max_tokens')) {
    throw Error('Expected text input and output, tools and max_tokens')
  }
  const contextWindow = row.context_length
  const maxTokens = row.top_provider?.max_completion_tokens
  if (![contextWindow, maxTokens].every(n => Number.isSafeInteger(n) && n > 0) || maxTokens > contextWindow) {
    throw Error('Missing or inconsistent token limits')
  }
  const p = row.pricing
  const cost = {
    input: perMillion(p?.prompt), output: perMillion(p?.completion),
    cacheRead: perMillion(p?.input_cache_read), cacheWrite: perMillion(p?.input_cache_write),
  }
  return { providers: { jarbird: {
    baseUrl, api: 'openai-completions', apiKey: '$JARBIRD_API_KEY',
    models: [{
      id, name: id + ' (list estimate)', input: ['text'], reasoning: false, contextWindow, maxTokens, cost,
      compat: { supportsStore: false, supportsDeveloperRole: false, supportsUsageInStreaming: true, maxTokensField: 'max_tokens' },
    }],
  } } }
}

export async function generate(args, get = fetch) {
  if (!args.length) return config(sample.id, { data: [sample], total_count: 1, links: { next: null } })
  if (args.length !== 2 || args[0] !== '--catalogue') throw Error('Usage: node models.mjs [--catalogue author/model]')
  validateId(args[1])
  const response = await get(catalogue, { method: 'GET', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (response.status !== 200) throw Error('Catalogue HTTP ' + response.status)
  return config(args[1], await response.json())
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await generate(process.argv.slice(2)), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
