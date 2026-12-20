# Check a JarBird receipt with the Vercel AI SDK

Use this example to check whether your evaluation runner retains the raw cost fields for a single Chat Completions call. It scores one arithmetic answer and reports its charge separately. A wrong answer can still cost money.

## Run the offline checks first

Use Node.js 22.13 or later and npm. From this directory, install the pinned packages and run the tests.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Installation downloads dependencies. The tests use only synthetic data, inject a mock transport and block global fetch. They require no key. Running `node run.mjs` without a mode sends nothing.

## How the adapter works

[Source](./jarbird.mjs) uses `ai@7.1.15` with `@ai-sdk/openai-compatible@3.0.109`. The server-side provider is equivalent to this setup.

```js
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'

const apiKey = process.env.JARBIRD_API_KEY?.trim()
if (!apiKey) throw new Error('Set JARBIRD_API_KEY first')
const jarbird = createOpenAICompatible({
  name: 'jarbird',
  baseURL: 'https://jarbird.com/api/v1',
  apiKey,
  includeUsage: true,
})
const model = jarbird('anthropic/claude-sonnet-5.5')
```

The adapter sends a bearer key to `POST /api/v1/chat/completions`. Both `generateText` and `streamText` receive `reasoning: 'low'`, which the pinned adapter maps to `reasoning_effort: "low"`. Avoid adding a second nested reasoning setting. For streaming, `includeUsage` requests the terminal usage record. Read the single call's `(await result.usage).raw` after generation. The normalized token totals alone cannot establish the charge.

## Where does the routing preset go?

With the adapter named `jarbird`, the first `jarbird` selects the adapter. The second becomes a field in the Chat Completions body. The [offline test](./test.mjs) checks these `generateText` options. Its mock transport rejects two incorrect examples. Without that guard the SDK can silently drop a setting or put it in the wrong field.

```js
const providerOptions = {
  jarbird: {
    jarbird: { routing: 'cheapest' },
    provider: { data_collection: 'deny' },
  },
}
```

`providerOptions.jarbird.routing` sends a bare `routing` field. Using `providerOptions.openrouter` here drops the policy. In OpenAI Python, the equivalent keyword argument to `client.chat.completions.create` is `extra_body={"jarbird": {"routing": "cheapest"}, "provider": {"data_collection": "deny"}}`.

The default `balanced` preset weighs price and time. `cheapest` gives time less weight. Neither overrides privacy requirements. For this Claude model, `data_collection: 'deny'` restricts routing to OpenRouter and does not guarantee zero retention. Keep required filters in place.

## Optional paid check

The commands below do not apply the mock’s privacy filter. Skip them if you require that filter. Pass `providerOptions` directly to `generateText` or `streamText`. The `checkReceipt` helper rejects that option before sending a request.

Use a [separate JarBird key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3aisdk) from your secret manager as `JARBIRD_API_KEY` in a server-side shell. Keep keys out of browser code, shared logs and source control. Check the model ID in the [public catalog](https://jarbird.com/api/v1/models). Model discovery is public and cannot validate a key. See the [API guide](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3aisdk) for account setup.

Choose **one** command. Each invocation attempts one billable prompt with an output limit of 128 tokens, a 60-second timeout and SDK retries disabled. Ordinary relays can see the request and response. The example sends only a fixed public arithmetic question. Leave private data out.

- Run `node run.mjs --billable-buffered` for `generateText`.
- Run `node run.mjs --billable-stream` for `streamText`.

Review the returned JSON. The `correct` flag requires exactly `51` after trimming. `billedUsd` reads `usage.cost`. `openRouterListUsd` reads `usage.cost_details.baseline_cost`, the reference list price for that call. No second OpenRouter call is made. The model field names the requested model. Absent cache reads or writes stay null. A reported zero is different from an unknown count. Reported cache reads plus writes cannot exceed the inclusive prompt count. Missing or inconsistent price evidence, a partial reply or an incorrect answer causes a nonzero exit. Check your dashboard's Requests before repeating a call, since an unconfirmed result may have incurred a charge.

For a second run, save only the receipt and repeat the same mode on another day. Compare correctness, input, output, cache-read and cache-write counts before comparing charges. A change in cache reads alone cannot explain a price difference. Compare the route, any other changed inputs and contemporaneous rates separately. One call cannot establish typical savings, routing consistency or total job cost. Tool loops and multi-step calls need per-step receipts.

The offline tests cover both transports and receipt handling with fake responses. They do not verify live model availability, provider behavior or settlement.
