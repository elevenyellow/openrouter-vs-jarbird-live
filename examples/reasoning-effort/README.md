# Why did a Claude request cost the OpenRouter list price?

Start with one existing non-streamed response. Read its `provider`, `usage.cost` and `usage.cost_details.baseline_cost`. Equal amounts mean zero difference against the reference for that response. An absent price is unknown. A receipt cannot tell you exactly which options excluded a route.

## Check your framework before sending another prompt

A common configuration mistake is specifying effort twice. For example, OpenAI Python can receive `reasoning_effort="high"` from the caller and `extra_body={"reasoning":{"effort":"high"}}` from another layer. Both keys reach the wire.

For `anthropic/claude-sonnet-5.5`, compare the following request fragments. They describe settings for a first text turn. They are not complete requests.

| Fields in the final JSON | Effect on JarBird’s relay translation |
|---|---|
| `{"reasoning_effort":"high"}` | This setting alone can translate on the reviewed model. |
| `{"reasoning":{"effort":"high"}}` | The nested form can also express this setting. |
| `{"reasoning_effort":"high","reasoning":{"effort":"high"}}` | Both fields together prevent translation even when the values match. |
| `{"reasoning_effort":"none"}` | This model requires reasoning. Asking to turn it off prevents translation. |

Preserve the intended reasoning behavior. If your nested object contains other settings, keep those requirements. Never remove privacy controls to obtain a lower price. If an eligible relay cannot carry the request, OpenRouter can still serve it when allowed. Capacity, provider preferences, route ranking and conversation history also matter.

## Reproduce locally

In an isolated Python environment with OpenAI Python 3.74.1 installed, run the following from this directory.

```sh
python check.py
```

The SDK serializes three artificial requests into an in-memory HTTP transport. The test never opens a socket. It checks the options the client emits. It cannot measure available routes, answer quality or spend. For your own framework use synthetic prompts and inspect only the option names in a local transport. Keep headers, conversation history and private requests out of logs.

## Check the next planned run

Use [the API guide](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3effort#response) to read the charge, and [the receipt auditor](../receipt-audit/) for multiple responses. Keep account setup separate from the cost comparison. [Create a key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3effort) only if you intend to try a billable request. Ordinary relays can see and may log prompts and completions. Use public examples only.

Mapping notes apply to the December 20, 2026 JarBird deployment. Check [current model support](https://jarbird.com/api/v1/models) before relying on any parameter. Other models, token budgets and requests with reasoning history can behave differently.
