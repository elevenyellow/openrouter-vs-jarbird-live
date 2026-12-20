# Missing streaming usage or cost in the Vercel AI SDK?

A reply can finish before its receipt arrives. Consume the Chat Completions stream through the final usage event. To [check a saved SSE response](../../../npm/) without an SDK, use the offline Node.js command. A missing charge is unknown. Never record it as zero.

This local `streamText` example compares OpenRouter and Jarbird using two real adapters and synthetic server-sent events (SSE). It checks what each adapter sends and whether the billed amount survives the switch.

## Run without keys

[Compare both receipts in StackBlitz](https://stackblitz.com/github/elevenyellow/openrouter-vs-jarbird-live/tree/eb19159e5f2976554e0d5479bf858e892d999aa2/examples/vercel-ai-sdk/streaming?startScript=check&file=check.mjs&view=editor&terminalHeight=66&title=OpenRouter%20and%20Jarbird%20synthetic%20receipts). StackBlitz installs the dependencies and runs the pinned example. Look for `"correct": true` and `"billedUsd": 0.00007` in both terminal reports. Keep keys and private streams out of hosted editors.

### Run locally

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
| Settings that serialize `stream_options.include_usage` | `compatibility: 'strict'` | `includeUsage: true` |
| Routing option | `providerOptions.openrouter.provider.data_collection` | `providerOptions.jarbird.provider.data_collection` |
| Low effort | `providerOptions.openrouter.reasoning.effort` | Top-level `reasoning: 'low'` |
| Effort sent to the API | `reasoning.effort` | `reasoning_effort` |
| Route in the fixture | `(await result.finalStep).providerMetadata.openrouter.provider` and raw chunks | Raw chunks only |

[OpenRouter includes usage automatically](https://openrouter.ai/docs/cookbook/administration/usage-accounting) and marks `stream_options.include_usage` as deprecated. The flag here checks what each adapter serializes. Only the returned receipt tells you what was charged.

The [negative tests](./test.mjs) catch configuration changes without SDK warnings. The pinned OpenRouter adapter drops generic `reasoning: 'low'` and omits `stream_options` by default. The compatible adapter named `jarbird` drops the policy if it stays under `providerOptions.openrouter`. Keep exactly one reasoning field and verify every required policy on the final request before sending real data.

The demo checks serialization only. It cannot verify enforcement. [OpenRouter documents separate controls](https://openrouter.ai/docs/guides/routing/provider-selection) for data collection and zero data retention. This example uses the former. For Claude Sonnet 5.5 in this example, Jarbird sends requests with that restriction only to OpenRouter. Review [Jarbird’s routing and privacy limits](https://jarbird.com/safety/) before using any live service.

## Why can a complete answer have no receipt?

| Symptom | Check |
|---|---|
| Text arrived but usage is missing | Consume `result.stream` beyond `finish_reason: "stop"`. The OpenRouter fixture sends a final chunk with `choices: []` and `usage`. The Jarbird fixture includes usage on the stop chunk. |
| Token counts arrived but cost is missing | For these single-step fixtures, compare `(await result.usage).raw.cost` with the terminal `usage.cost`. Token counts alone cannot prove a charge. |
| The provider disappeared after switching adapters | Pass `include: { rawChunks: true }` to [`streamText`](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text). On each `raw` event, check `part.rawValue.provider` when present. Keep raw chunks private because they can contain generated text. |

[An interrupted stream](https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events) can lose its last usage chunk. A text delta can also precede an [error inside an HTTP 200 response](https://openrouter.ai/docs/api_reference/streaming). The test suite removes the usage-only event while keeping the answer, stop and `[DONE]`. The replay rejects that incomplete receipt.

**Saved streams in PowerShell.** In a private folder, verify the [Node.js 22.14+ tarball](https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/tag/stream-receipt-v0.1.0) against its signed digest and run the release’s local install command. Save the [Node reader](../../../npm/README.md#read-from-nodejs) there as `check.mjs` beside `response.sse`, then run `node check.mjs`. Reading the file directly preserves raw bytes. A text pipeline can mask invalid UTF-8.

The [fixtures](./fixtures.mjs) split UTF-8 and SSE events one byte at a time. One sends usage after the stop event. The other sends both together. A separate SSE parser checks for the final `[DONE]` marker because the adapters omit it from raw events. This check expects a consistent response ID and provider on each chunk, one text choice at index zero, one stop, one terminal receipt and a known non-BYOK charge. Tool calls, multiple steps and providers that send rolling usage need their own checks.

The synthetic Jarbird receipt shows [a list-price response](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3ssebill#list-price). Its `usage.cost` and `usage.cost_details.baseline_cost` both equal $0.00007, so the difference is zero. If either amount is missing, the difference is unknown.

Missing or inconsistent evidence stops the check. A wrong answer can still carry a charge. Check the receipt and dashboard before retrying an interrupted live call.

## What does a two-step tool call cost?

[Open the two-step test in StackBlitz](https://stackblitz.com/github/elevenyellow/openrouter-vs-jarbird-live/tree/eb19159e5f2976554e0d5479bf858e892d999aa2/examples/vercel-ai-sdk/streaming?startScript=test&file=test.mjs:L142&view=editor&terminalHeight=55&title=OpenRouter%20two-step%20tool%20costs). It runs all 22 checks. To run just the [tool test](./test.mjs) locally, use `node --test --test-name-pattern='second request' test.mjs`.

The pinned OpenRouter adapter reports synthetic charges of $0.00003 and $0.00007. The two steps cost $0.00010 together. Reading only `result.finalStep` misses the first charge.

```js
const charges = (await result.steps).map(step => step.providerMetadata?.openrouter?.usage?.cost ?? null)
```

A missing charge leaves the total unknown. Check interrupted attempts and retries separately. Keep raw messages and reasoning private.

On the second request, the adapter adds the optional `name: "multiply"` to the `role: "tool"` result alongside `tool_call_id`. Jarbird skips Anthropic Messages relays when translating a request would discard this field. The assistant’s function name is a separate field. Preserve the original tool history, structured reasoning details, signatures and privacy settings.

This test checks what the SDK sends. It never calls Jarbird. For this model, the example’s `data_collection: 'deny'` setting already excludes relays. Check the actual provider and charge on each step.

This exercise measures no live model behavior, billing or savings. See the [parent example](../) for a separate, optional billable check.
