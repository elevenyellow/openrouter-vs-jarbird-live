# Check a Vercel AI SDK stream before switching from OpenRouter

Moving a provider setting to the wrong namespace can silently remove it from the HTTP request. Run this local check to see the JSON that two real adapters produce and whether a streamed answer keeps its billing record.

## Run without keys

Use Node.js 22.13 or later and npm in this directory.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm test
```

Installation downloads the locked dependencies. The check and tests use dummy credentials, replace each adapter’s transport and block global fetch in their own processes. There is no live mode.

Expect two synthetic reports with `correct: true`, `include_usage: true`, and `provider.data_collection` set to `deny` inside each request. Both fixtures charge the same invented $0.00007. The independent OpenRouter fixture has no Jarbird list baseline. A missing value stays null.

## Compare the outgoing requests

[The replay](./replay.mjs) uses `ai@7.1.15`, `@openrouter/ai-sdk-provider@3.1.0` and `@ai-sdk/openai-compatible@3.0.109`. Both calls use `anthropic/claude-sonnet-5.5`, a 128-token output limit and zero SDK retries before or during the stream.

| Setting | OpenRouter adapter | Compatible adapter for Jarbird |
|---|---|---|
| Base URL | OpenRouter default | `https://jarbird.com/api/v1`, with `name: 'jarbird'` |
| Usage request | `compatibility: 'strict'` | `includeUsage: true` |
| Routing option | `providerOptions.openrouter.provider.data_collection` | `providerOptions.jarbird.provider.data_collection` |
| Low effort | `providerOptions.openrouter.reasoning.effort` | Top-level `reasoning: 'low'` |
| Effort sent to the API | `reasoning.effort` | `reasoning_effort` |
| Route in the fixture | `providerMetadata.openrouter.provider` and raw chunks | Raw chunks only |

The [negative tests](./test.mjs) catch two failures without SDK warnings. The pinned OpenRouter adapter drops generic `reasoning: 'low'` and omits `stream_options` by default. The compatible adapter named `jarbird` drops the policy if it stays under `providerOptions.openrouter`. Keep exactly one reasoning field and verify every required policy on the final request before sending real data.

The demo checks serialization only. It cannot verify enforcement. [OpenRouter documents separate controls](https://openrouter.ai/docs/guides/routing/provider-selection) for data collection and zero data retention. This example uses the former. For Claude Sonnet 5.5 in this example, Jarbird sends requests with that restriction only to OpenRouter. Review [Jarbird’s routing and privacy limits](https://jarbird.com/safety/) before using any live service.

## Keep the end of the stream

Consume [`streamText`’s full stream](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text) through the last event. A text delta can precede an [error inside an HTTP 200 response](https://openrouter.ai/docs/api_reference/streaming). With `includeRawChunks: true`, read the route from `part.rawValue.provider` when present. Keep raw frames private. They can contain generated text.

The [fixtures](./fixtures.mjs) split UTF-8 and SSE events one byte at a time. One sends usage after the stop event. The other sends both together. A separate SSE parser checks for the final `[DONE]` marker because the adapters omit it from raw events. This check expects a consistent response ID and provider on each chunk, one text choice at index zero, one stop, one terminal receipt and a known non-BYOK charge. Tool calls, multiple steps and providers that send rolling usage need their own checks.

Read `(await result.usage).raw.cost` after completion. Jarbird’s `cost_details.baseline_cost` is the list price for that same response. Missing or inconsistent evidence stops the check. A wrong answer can still carry a charge. Check [the response receipt](https://jarbird.com/docs/#response) and dashboard before retrying an interrupted live call.

This exercise measures no live model behavior, billing or savings. See the [parent example](../) for a separate, optional billable check.
