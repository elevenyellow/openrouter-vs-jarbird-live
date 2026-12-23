# Dify Model Provider Plugin Scaffold for JarBird

Spec-compliant Dify Model Provider plugin package scaffold following [`langgenius/dify-official-plugins`](https://github.com/langgenius/dify-official-plugins) OpenAI-compatible provider conventions for **JarBird** (`https://jarbird.com/api/v1`).

## Included Manifests

- [`manifest.yaml`](./manifest.yaml) — Dify plugin manifest (`type: plugin`, `name: jarbird`, Python 3.12 runner).
- [`provider/jarbird.yaml`](./provider/jarbird.yaml) — Provider credentials (`api_key`, `endpoint_url` defaulting to `https://jarbird.com/api/v1`, and `zdr_only` selector for `{"provider": {"zdr": true}}`).
- [`models/llm/_position.yaml`](./models/llm/_position.yaml) & 6 flagship model YAMLs (`anthropic/claude-sonnet-5.5`, `anthropic/claude-opus-5.5`, `anthropic/claude-sonnet-5.6`, `anthropic/claude-opus-5.6`, `openai/gpt-6.3-astra`, `openai/gpt-6.1-sol`) using verified live context lengths and OpenRouter list-price caps (`0%` beta markup; actual billed relay charges are returned per call in `usage.cost`).

## Immediate Dify Setup (No Custom Plugin Required Today)

You can also connect JarBird inside any Dify workspace immediately via **Settings → Model Provider → OpenAI-API-compatible**:
- **API Endpoint URL:** `https://jarbird.com/api/v1`
- **API Key:** Your `JARBIRD_API_KEY` ([create one](https://jarbird.com/app/signup))
- **Model Name:** e.g. `anthropic/claude-sonnet-5.5` or `openai/gpt-6.3-astra`

## Packaging for `langgenius/dify-plugins` Marketplace

1. Attach `main.py`, `provider/jarbird.py`, `models/llm/llm.py` (inheriting Dify's `OpenAICompatibleLargeLanguageModel` adapter), and `icon.svg`.
2. Package via Dify Plugin CLI (`dify plugin package ./integrations/dify-jarbird-provider`) and open a PR to `langgenius/dify-plugins`.

## Privacy & Pricing Notes

- **Relay safety:** Ordinary discount relays can observe and may log prompts and completions. Select `zdr_only = "true"` (`provider: {"zdr": true}`) for private/PII Dify apps (routed via ZDR at OpenRouter list price). See [jarbird.com/safety/](https://jarbird.com/safety/).
- **Pricing caps:** `pricing` fields in model YAMLs reflect OpenRouter list caps; live spot relay rates vary and are published keyless at [jarbird.com/compare/](https://jarbird.com/compare/).

## Validate Scaffold Locally

```bash
python3 -m unittest discover -s integrations/dify-jarbird-provider -p 'test_*.py'
```
