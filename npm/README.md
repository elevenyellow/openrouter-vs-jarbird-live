# Check an OpenRouter streaming receipt offline

A Chat Completions answer can finish before its billing details arrive. This independent JarBird tool reads one saved server-sent events (SSE) body. It returns the reported charge and token counts only after a clean stop, terminal usage, `[DONE]` and end of input. An incomplete receipt fails the check. An explicit zero stays zero.

Node.js 22.14 or newer. No dependencies, keys, model requests or telemetry.

## Try a synthetic stream

From the `npm` directory of the [source repository](https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/npm), run the demo without installing anything.

```sh
node cli.mjs --demo
```

The invented charge is 0.00007 USD. The 10 cache reads are part of the 25 input tokens. A null field means the source omitted that detail.

## Check a local file

Use only an existing, trusted raw response body. Keep it private. SSE can contain sensitive generated text. Leave out the HTTP headers and never paste keys or requests into this command.

```sh
node cli.mjs - < response.sse
```

The command emits one JSON record on success and exits with status 1 for an invalid receipt. Interrupted streams can still incur charges. Check account activity before retrying.

To install from a reviewed checkout, run `npm pack --offline --ignore-scripts` in this directory. In your project, run `npm install --offline --ignore-scripts /path/to/jarbird-stream-receipt-0.1.0.tgz`. The executable is then available as `./node_modules/.bin/jarbird-stream-receipt`.

## Read from Node.js

```js
import { createReadStream } from 'node:fs'
import { readStreamReceipt } from 'jarbird-stream-receipt'

const receipt = await readStreamReceipt(createReadStream('response.sse'))
console.log(receipt.billedUsd)
```

The function consumes an iterable of byte chunks once. It returns `inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens` and `billedUsd`. The charge comes from `usage.cost` as a JavaScript number. Cache counts are subsets of input, and reasoning is part of output. No prices are estimated. The tool cannot authenticate a file, verify an invoice or judge the answer.

## Accepted streams

Use one text choice at index zero with a consistent response ID, model and provider when present. The receipt must carry a positive prompt count and a nonnegative completion count, a matching total, a nonnegative cost and `is_byok: false`. Usage can accompany the stop or follow it in a separate chunk with empty choices. A JarBird footer may repeat the stop with an empty delta. Only SSE data and comment lines are supported. Each event must end with a blank line. Limits are 256 KiB of field data per event and 64 MiB per body.

Error frames, rolling usage, tool calls, multiple choices and other finish reasons are outside this check. The Responses API uses different events. See [OpenRouter usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting) and the [offline Vercel AI SDK replay](https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples/vercel-ai-sdk/streaming) to compare adapter behavior with the raw stream.
