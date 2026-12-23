# JarBird Model Provider Plugin for Dify

Open-source Dify Model Provider plugin (`elevenyellow/jarbird`) for **JarBird** (`https://jarbird.com/api/v1`) — an OpenRouter-compatible, cache-aware LLM API router for Claude (including **Claude Opus 5.6 & Sonnet 5.6**) and GPT models at `0%` beta markup, capped at OpenRouter list prices, with built-in **Zero Data Retention (`provider.zdr: true`)** routing.

- **Source repository:** [https://github.com/elevenyellow/openrouter-vs-jarbird-live](https://github.com/elevenyellow/openrouter-vs-jarbird-live)
- **Live comparator & pricing:** [https://jarbird.com/compare/](https://jarbird.com/compare/)
- **Privacy & relay safety limits:** [PRIVACY.md](./PRIVACY.md) · [https://jarbird.com/safety/](https://jarbird.com/safety/)

## Setup & Installation

### Option A: Install as a Dify Model Provider Plugin

1. Package the plugin locally with the Dify Plugin CLI (`dify-plugin-daemon`):
   ```bash
   dify plugin package ./integrations/dify-jarbird-provider -o /tmp/jarbird-0.1.0.difypkg
   ```
2. In Dify, open **Plugins → Install Plugin → Local Package File** and upload `jarbird-0.1.0.difypkg` (or install from the Dify Marketplace once published).
3. Go to **Settings → Model Provider → JarBird** and enter your credentials.

### Option B: Connect Immediately via Dify's Built-in OpenAI-Compatible Provider

You can also connect JarBird inside any Dify workspace without installing a custom plugin via **Settings → Model Provider → OpenAI-API-compatible**:
- **API Endpoint URL:** `https://jarbird.com/api/v1`
- **API Key:** Your `JARBIRD_API_KEY`
- **Model Name:** e.g. `anthropic/claude-sonnet-5.6`, `anthropic/claude-opus-5.6`, or `openai/gpt-6.3-astra`

## Required APIs & Credentials

- **Jarbird API Key (`api_key`, required):** Create a key at [https://jarbird.com/app/signup](https://jarbird.com/app/signup) (prepaid USDC/USDT top-ups, `$1` minimum on Base, Polygon, or Arbitrum, `0%` deposit fee).
- **API Base URL (`endpoint_url`, optional):** Defaults to `https://jarbird.com/api/v1`. Must use `https://` for remote hosts (`http://` is permitted only for `localhost` / `127.0.0.1`).
- **Zero Data Retention (`zdr_only`, optional):**
  - `"false"` (default): Standard auto-routing for non-PII workloads (audited discount relays + OpenRouter list cap).
  - `"true"`: Sends `{"provider": {"zdr": true}}` on every chat completion request to stay off ordinary discount relays (billed at OpenRouter list price).

Credential validation runs a read-only authenticated `GET <endpoint_url>/models?limit=1` request with your `Authorization: Bearer` header (zero inference cost).

## Usage

Once configured, select any of the preconfigured flagship models in Dify Workflows, Chatflows, or Agents:

- `anthropic/claude-sonnet-5.6`
- `anthropic/claude-opus-5.6`
- `anthropic/claude-sonnet-5.5`
- `anthropic/claude-opus-5.5`
- `openai/gpt-6.3-astra`
- `openai/gpt-6.1-sol`

Or add any additional synchronous chat model from [https://jarbird.com/models/](https://jarbird.com/models/) using Dify's **Add Model** (`customizable-model`) form.

## Connection Requirements

- Outbound HTTPS (`TCP 443`) access from your Dify plugin daemon to `https://jarbird.com/api/v1` (or your configured HTTPS proxy endpoint).
- Request timeout defaults to `10s` for credential validation and `120s` (`MAX_REQUEST_TIMEOUT`) for LLM inference. Redirects are disabled during credential validation.

## Privacy & Pricing Notes

- **Relay visibility:** Ordinary discount relays can observe and may log prompts and completions. Set `zdr_only = "true"` (`provider: {"zdr": true}`) for private or PII Dify apps. See [PRIVACY.md](./PRIVACY.md) and [https://jarbird.com/safety/](https://jarbird.com/safety/).
- **Pricing caps:** `pricing` values in model YAMLs reflect OpenRouter list caps (`0%` beta markup); live spot relay rates vary and are published keyless at [https://jarbird.com/compare/](https://jarbird.com/compare/).

## Packaging & Validation for `langgenius/dify-plugins`

```bash
# 1. Run local Python unit tests
python3 -m unittest discover -s integrations/dify-jarbird-provider -p 'test_*.py'

# 2. Package runtime-only .difypkg (.difyignore excludes tests and caches)
dify plugin package ./integrations/dify-jarbird-provider -o /tmp/jarbird-0.1.0.difypkg

# 3. Validate with official langgenius/dify-marketplace-toolkit
python3 /path/to/dify-marketplace-toolkit/validator/validate-difypkg.py /tmp/jarbird-0.1.0.difypkg
```
