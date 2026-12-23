# New API & One API Upstream Channel Cookbook (JarBird)

Configure **JarBird** (`https://jarbird.com/api/v1`) as an upstream channel in [New API](https://github.com/Calcium-Ion/new-api) or [One API](https://github.com/songquanpeng/one-api) so your self-hosted gateway routes eligible non-PII traffic through JarBird's cache-aware meta-router while keeping a dedicated **ZDR channel** for sensitive groups.

## Channel Configuration (UI Fields)

| New API / One API Field | Value (Non-PII Group) | Value (Sensitive / ZDR Group) |
|---|---|---|
| **Channel Type** | `OpenAI` (`type: 1`) or `OpenAI Compatible` | `OpenAI` (`type: 1`) or `OpenAI Compatible` |
| **Channel Name** | `jarbird-spot` | `jarbird-zdr` |
| **Base URL** | `https://jarbird.com` *(note below)* | `https://jarbird.com` *(note below)* |
| **API Key** | Your `JARBIRD_API_KEY` ([create key](https://jarbird.com/app/signup)) | Dedicated ZDR `JARBIRD_API_KEY` |
| **Group** | `default` / `non-pii` | `zdr` / `enterprise` |
| **Param Override (New API)** | *(empty)* | `{"provider": {"zdr": true}}` |
| **Models** | Output of `node generate_channel.mjs` | Output of `node generate_channel.mjs` |

> **Base URL note for New API / One API:** Both New API and One API automatically append `/v1/chat/completions` when Channel Type is `OpenAI` (`type: 1`), so set **Base URL** to `https://jarbird.com` (producing `https://jarbird.com/v1/chat/completions` — or for custom OpenAI-compatible adapters expecting `/chat/completions`, use `https://jarbird.com/api/v1`). Verify with the **Test** button in the Channels tab: JarBird serves chat completions at `POST https://jarbird.com/api/v1/chat/completions` (so in New API **OpenAI Compatible / Custom URL**, set `https://jarbird.com/api/v1` as `base_url` with full endpoint `https://jarbird.com/api/v1/chat/completions`).

## Generate an Up-to-Date Channel Payload (No API Key Needed)

Run [`generate_channel.mjs`](./generate_channel.mjs) to fetch live synchronous chat models from `GET https://jarbird.com/api/v1/models?limit=1000` (excluding `:batch` SKUs) and output a ready-to-paste New API / One API channel JSON:

```bash
# Live public model list (no API key required)
node integrations/new-api/generate_channel.mjs

# ZDR channel variant with param_override: {"provider":{"zdr":true}}
node integrations/new-api/generate_channel.mjs --zdr

# Offline test using bundled template fixture
node integrations/new-api/generate_channel.mjs --models-file integrations/new-api/channel-template.json
```

See [`channel-template.json`](./channel-template.json) for a reference dual-channel (Spot + ZDR) JSON layout.

## Privacy & Pricing Disclosure

- **Separate groups for PII vs non-PII:** Ordinary discount relays can observe and may log prompts and completions. Put private/PII users and API tokens in a dedicated New API group that routes ONLY to the ZDR channel (`param_override: {"provider": {"zdr": true}}`).
- **List-price cap & fluctuating discounts:** Models without a below-list admitted relay route are billed at OpenRouter list price (`0%` beta markup). Check live rates before budgeting using [`packages/openrouter-bill-diff`](../../packages/openrouter-bill-diff/).
- Review [jarbird.com/safety](https://jarbird.com/safety/).

## Run Unit Tests

```bash
node --test integrations/new-api/test_new_api_cookbook.mjs
```
