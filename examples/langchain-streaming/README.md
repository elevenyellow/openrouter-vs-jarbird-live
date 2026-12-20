# Why does one streamed receipt show two different costs?

The [browser demo](https://elevenyellow.github.io/openrouter-vs-jarbird-live/stream-receipt.html) reports $0.00007 for its **Complete** sample. Replay that exact synthetic stream through LangChain.js, then move the same usage object onto the stop event. Both streams contain one answer, one stop and one charge. Only the second produces a doubled cost after the SDK chunks are combined.

[Inspect the browser demo’s source in LiveCodes](https://livecodes.io/?lite&title=OpenRouter%20stream%20receipts%20by%20JarBird&x=https://github.com/elevenyellow/openrouter-vs-jarbird-live/blob/eb19159e5f2976554e0d5479bf858e892d999aa2/site/stream-receipt.html). Switch from **Zero cost** to **Missing usage** to see why a missing charge stays unknown. This hosted editor loads a pinned copy of the demo. Keep keys and private streams out.

## Run both cases

Use Node.js 22.14 or newer from a checkout of this repository. The example imports the [receipt checker](../../npm/index.mjs) directly.

```sh
cd examples/langchain-streaming
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Installation needs the npm registry or a warm cache. The replay runs offline with a mock response. It needs no login, API key or saved traffic. It clears the test process’s environment before loading the SDK and prints only synthetic numbers.

| Location of usage | Original cost | Cost after concat | Raw prompt tokens after concat | Normalized input |
|---|---:|---:|---:|---:|
| Separate event with empty choices | $0.00007 | $0.00007 | 25 | 25 |
| Inline on the stop choice’s frame | $0.00007 | $0.00014 | 50 | 25 |

This checks `@langchain/openai` 1.9.0 with `@langchain/core` 1.5.6. A passing test reproduces the accounting discrepancy in the combined message. There was only one mock request per case. These numbers tell you nothing about a live invoice.

## Check a dashboard

In this version, the inline receipt appears on a choice chunk and again on the SDK’s final metadata chunk. [The replay](./replay.mjs) reads `response_metadata.usage` from the one chunk with `usage_metadata` before calling `concat`. Both cases then agree with the original receipt. Dividing every cost by two would break the first case.

For a real discrepancy, verify the original receipt and the end of the stream. A missing charge is unknown. An explicit zero is valid. Never paste production streams into an issue. The synthetic cases cover one text choice with a clean stop and no retries.

[LangChain.js #11054](https://github.com/langchain-ai/langchainjs/issues/11054) tracks the report. [PR #11457](https://github.com/langchain-ai/langchainjs/pull/11457) addresses usage aggregation. Repeated finish fields are a [separate problem](https://github.com/langchain-ai/langchainjs/pull/11084). When testing a candidate fix, replace the two assertions on `merged` with `assert.deepEqual(merged, usage)` and rerun both cases.
