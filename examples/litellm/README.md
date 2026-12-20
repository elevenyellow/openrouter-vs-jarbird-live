# Check a JarBird receipt with LiteLLM

Switch an OpenRouter Chat Completions call to JarBird in Python. First verify the exact URL, model ID and reasoning field your client sends. Then check the answer and the billed amount separately.

## Start locally without a key

From this directory, use a fresh virtual environment. The tested versions are Python 3.13.12, [LiteLLM 1.114.2](https://pypi.org/project/litellm/1.114.2/), OpenAI Python 3.74.1 and HTTPX 0.29.0.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --only-binary=:all: litellm==1.114.2 openai==3.74.1 httpx==0.29.0
python check.py
```

Installation downloads packages. [The checks](./check.py) send synthetic requests to an HTTP server on 127.0.0.1. They verify the bearer header, final JSON, a receipt at list price, wrong answers, missing costs and one attempt on redirects, rate limits and server errors. No external model or real key is needed. A successful run ends with six tests and `OK`.

## Change the client configuration

Use [LiteLLM’s OpenAI-compatible adapter](https://docs.litellm.ai/docs/providers/openai_compatible). For the fixed example, change these arguments to `litellm.completion` in your server-side code.

| Argument | Value |
|---|---|
| `api_base` | `https://jarbird.com/api/v1` |
| `api_key` | A nonempty JarBird key supplied explicitly from your secret manager |
| `model` | `openai/anthropic/claude-sonnet-5.5` |
| `reasoning_effort` | `"low"` |
| `num_retries` and `max_retries` | `0` |

The first `openai/` selects LiteLLM’s adapter. The gateway receives `anthropic/claude-sonnet-5.5` at `POST /api/v1/chat/completions`. Keep the model’s own namespace. Check [reasoning settings](../reasoning-effort/) if a second layer also adds a nested `reasoning` object. Retain any privacy requirements.

[The runnable example](./run.py) also supplies an OpenAI client with redirects disabled, enforces one fixed request and reads the raw JSON receipt with decimal precision. It uses [LiteLLM’s bundled cost map](https://docs.litellm.ai/docs/completion/token_usage) to avoid a pricing download. The reported amounts come directly from the gateway.

## Optional billable check

Check [current model availability](https://jarbird.com/api/v1/models) and [create a JarBird key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3litellm) if needed. Inject it as `JARBIRD_API_KEY` in a clean server-side shell. The example stops before making a request if it finds `OPENAI_CUSTOM_HEADERS`, `OPENAI_ORG_ID`, `OPENAI_PROJECT_ID` or `OPENAI_ADMIN_KEY` in the environment. Keep keys and responses out of source control and shared logs. Ordinary relays can see and may log prompts and replies.

Running `python run.py` alone sends nothing. The command below attempts one **billable** public arithmetic question with a 128-token output limit, a 60-second client timeout and retries disabled.

```sh
python run.py --billable
```

The JSON report names the provider and checks for exactly `51` after trimming. A wrong answer can still incur a charge. `billedUsd` reads `usage.cost`. `openRouterListUsd` reads `usage.cost_details.baseline_cost` for that same response. The example makes no separate OpenRouter call. Equal amounts set `atListPrice` to true. See [how to read the response](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3litellm#response).

A wrong answer, incomplete response or invalid receipt exits nonzero. Check Requests in the dashboard before repeating an unconfirmed call.
