import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const base = 'https://jarbird.com/api/v1'
const id = 'anthropic/claude-sonnet-5.5'
const required = ['tools', 'structured_outputs']

export async function check(fetchPage, limit = 100) {
  for (let page = 0; page < 3; page++) {
    const query = new URLSearchParams({
      limit: String(limit), offset: String(page * limit),
      supported_parameters: 'tools', output_modalities: 'text',
    })
    const list = await get('/models?' + query)
    if (!Array.isArray(list?.data) || !list.data.every(row => typeof row?.id === 'string')
        || !Number.isInteger(list.total_count) || list.total_count < list.data.length
        || !(list.links?.next === null || (typeof list.links?.next === 'string' && list.links.next))) {
      throw Error('Unexpected model page')
    }
    if (list.data.some(row => row.id === id)) {
      const data = (await get('/models/' + id + '/endpoints'))?.data
      if (data?.id !== id || !Array.isArray(data.endpoints) || !data.endpoints.length
          || !data.endpoints.every(row => row?.model_id === id && typeof row.provider_name === 'string' && row.provider_name.trim()
            && Array.isArray(row.supported_parameters)
            && row.supported_parameters.every(item => typeof item === 'string'))) {
        throw Error('Unexpected endpoint listing')
      }
      const matches = data.endpoints.filter(row => required.every(p => row.supported_parameters.includes(p)))
      return { id, required, matching: matches.length, listed: data.endpoints.length }
    }
    if (list.links.next === null) throw Error('Model absent from filtered catalogue')
    // Treat next as a signal only. Keep the original HTTPS origin and filters.
  }
  throw Error('Page limit reached. Catalogue check incomplete')

  async function get(path) {
    const response = await fetchPage(base + path, {
      method: 'GET', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000),
    })
    if (response.status !== 200) throw Error('Catalogue HTTP ' + response.status)
    return response.json()
  }
}

export function fixtures() {
  const { paths } = JSON.parse(readFileSync(new URL('../../site/catalog.openapi.json', import.meta.url)))
  const pages = paths['/models'].get.responses[200].content['application/json'].examples
  const listing = paths['/models/{author}/{slug}/endpoints'].get.responses[200].content['application/json'].example
  return [pages.first.value, pages.last.value, listing]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && args[0] !== '--live')) {
    throw Error('Usage: node check.mjs [--live]')
  }
  const live = args.length === 1
  const queue = live ? [] : fixtures()
  const replay = () => Response.json(queue.shift())
  const result = live ? await check(fetch) : await check(replay, 1)
  console.log(JSON.stringify({ source: live ? 'public catalogue' : 'synthetic', ...result }))
  if (!result.matching) process.exitCode = 1
}
