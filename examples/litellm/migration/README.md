# Check a LiteLLM OpenRouter migration before sending a prompt

See what changes when you move a Python `litellm.completion` call from the OpenRouter adapter to Jarbird’s OpenAI-compatible endpoint. This check runs both adapters against an in-memory HTTP transport. It uses a fixed synthetic message, dummy credentials and reserved `.invalid` hosts. No account, key or inference is needed.

## Run locally

Use a checkout of this repository so the [saved catalog](../../../data/latest-sightings.json) is available. From the repository root, activate the [pinned LiteLLM environment](../README.md#start-locally-without-a-key) first. Installing packages needs network access. The check runs offline.

```sh
cd examples/litellm/migration
python -I check.py < sonnet.json
python -I check.py < gpt.json
python test_check.py
```

The two fixtures exercise different behavior in LiteLLM 1.114.2.

| Source model | Jarbird adapter argument | Output cap on the Jarbird request |
|---|---|---|
| `openrouter/anthropic/claude-sonnet-5.5` | `openai/anthropic/claude-sonnet-5.5` | `max_tokens` |
| `openrouter/openai/gpt-6-sol` | `openai/openai/gpt-6-sol` | `max_completion_tokens` |

The first `openai/` selects the adapter. The second namespace belongs to the model. Check `wireModel` for the final ID and `wireSettings` for each adapter’s cap field. The adapter adds `usage.include`, a [deprecated OpenRouter setting](https://openrouter.ai/docs/cookbook/administration/usage-accounting). OpenRouter returns usage automatically. Read the charge from the response.

## Check your settings

Create a small JSON object from scratch. Never paste a production config, key, header, prompt or log. For example, this common sampling setting fails locally on the target adapter.

```sh
python -I check.py <<'JSON'
{"model":"openrouter/openai/gpt-6-sol","max_tokens":256,"temperature":0}
JSON
```

The pinned OpenRouter adapter serializes this request. The OpenAI adapter rejects the temperature before dispatch. Review the intended sampling and reasoning behavior before changing it. The checker never drops unsupported parameters to make a request pass.

Use one standard model ID from the snapshot and one positive integer cap (`max_tokens` or `max_completion_tokens`). The optional fields are `temperature`, `stream: false`, and one reasoning setting (`reasoning_effort` or `extra_body.reasoning.effort`, low, medium or high). The checker also verifies `extra_body.provider.zdr: true` and `extra_body.provider.data_collection: "deny"` when supplied. Keep your privacy requirements. A matching request body cannot confirm how a provider handles data.

Exit 0 means both bodies preserved the supplied settings, allowing for the cap field name and default non-streaming behavior. Review `jarbirdArguments` alongside your existing code. Exit 1 means the input or adapter needs review. Exit 2 means the local check could not complete. Input is limited to 4 KiB of UTF-8 JSON. Other options, tool loops, stream handling and proxy configuration need separate checks.

The snapshot cannot establish model availability. No call verifies a live route, quality or billing. For a separately authorized test, the [single-call example](../README.md#optional-billable-check) explains how to check a reported charge and the answer independently.
