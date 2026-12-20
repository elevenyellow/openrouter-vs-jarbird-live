# Can one Jarbird endpoint accept both tools and structured output?

A model listing can advertise a parameter that some of its endpoints lack. Check for both parameters on the **same endpoint** before configuring a client. A match describes advertised support. It cannot establish which route a request will use, whether the combination works for your prompt or what a call will cost.

## Replay without a key

Run these commands from the repository root with Node.js 22. No package install, network access or environment variables are required.

```sh
node examples/model-discovery/check.mjs
node --test examples/model-discovery/test.mjs
```

The replay reads the synthetic examples in [catalog.openapi.json](../../site/catalog.openapi.json). It finds `anthropic/claude-sonnet-5.5` on the second page. Both endpoints advertise `tools`, but only one also advertises `structured_outputs`. Expect `"matching":1,"listed":2`. These counts are illustrative.

## Check current public metadata

```sh
node examples/model-discovery/check.mjs --live
```

This optional check makes up to three anonymous model-list GETs and one endpoint GET over HTTPS to Jarbird. It sends no API key or prompt and performs no inference. A zero match exits with status 1. Treat an HTTP error, malformed listing or pagination limit as an incomplete check.

- [List public models](https://jarbird.com/api/v1/models) with one `supported_parameters` value and one `output_modalities` value. Both filters match exactly. `total_count` covers all matches, including later pages.
- Treat a null `links.next` as the end. Otherwise, keep the original HTTPS base and filters and increment `offset` by `limit`. The next link can contain an HTTP URL.
- For an exact catalogue ID, split `author/slug` into [two path segments](https://jarbird.com/api/v1/models/anthropic/claude-sonnet-5.5/endpoints). An unknown or ambiguous ID can return 404. Keep local client aliases out of the request.

## Generate TypeScript types

The OpenAPI 3.1 file covers only these anonymous GETs and the response fields used here. Additional catalogue fields can appear. From the repository root, use [openapi-typescript](https://openapi-ts.dev/cli) to generate local types. This optional command can download packages and writes `catalog.d.ts` in the current directory.

```sh
npx openapi-typescript@7.13.0 site/catalog.openapi.json -o catalog.d.ts
```

```ts
import type { components } from './catalog'
type Listing = components['schemas']['EndpointListing']

export function countMatches({ data }: Listing) {
  return data.endpoints.filter(({ supported_parameters: params }) =>
    params.includes('tools') && params.includes('structured_outputs')
  ).length
}
```

The response shapes were checked against Jarbird’s public catalogue and endpoint list on 20 December 2026. The 404 example follows the gateway’s model lookup error. The file excludes authenticated calls and prices. For a separate billable test, review [relay privacy](https://jarbird.com/safety/) and the [Chat Completions quickstart](https://jarbird.com/docs/#first-request).
