# Privacy Policy — JarBird Model Provider Plugin for Dify

This document explains how the `elevenyellow/jarbird` Dify Model Provider plugin handles user data.

## Local Data Collection & Storage

- This plugin **does not collect, store, persist, or log** prompts, completions, user identities, or API keys on its own servers or local disk.
- All credentials (`api_key`, `endpoint_url`, `zdr_only`) are stored and encrypted by your Dify instance using Dify's native credential store.

## Data Sent to Third-Party Services

When you invoke a model or validate credentials, this plugin transmits data over HTTPS directly to the configured JarBird API endpoint (default: `https://jarbird.com/api/v1`):

1. **Credential validation (`GET /api/v1/models?limit=1`):** Sends your `Authorization: Bearer` API key header only. No prompts or user data are transmitted.
2. **Chat completions (`POST /api/v1/chat/completions`):** Sends your configured API key, model identifier, prompt messages, tool definitions, and inference parameters to JarBird.

## Relay Visibility & Zero Data Retention (`zdr_only`)

- **Standard auto-routing (`zdr_only = false`):** JarBird routes eligible requests to audited third-party discount relays. Ordinary discount relays can observe and may log prompts and completions. **Do not send private PII, production secrets, regulated records, or confidential source code over standard discount relays.**
- **Zero Data Retention lane (`zdr_only = true`):** Sends `{"provider": {"zdr": true}}` on every request so JarBird routes traffic strictly off ordinary discount relays onto Zero Data Retention upstreams (billed at OpenRouter list price).

For full details on JarBird's relay auditing, safety boundaries, and retention limits, review [https://jarbird.com/safety/](https://jarbird.com/safety/).

## Contact

For privacy or security questions, contact `support@jarbird.com`.
