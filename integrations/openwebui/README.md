# JarBird Pipe Function for Open WebUI

Drop-in [Open WebUI Pipe](https://docs.openwebui.com/features/plugin/functions/pipe) that connects Open WebUI directly to **JarBird** (`https://jarbird.com/api/v1`) with zero external Python packages required beyond Open WebUI's standard environment.

## Features

- **Automatic model discovery:** Calls public `GET https://jarbird.com/api/v1/models?limit=1000`, exposes synchronous chat models (`/api/v1/chat/completions`), automatically skips `:batch` SKUs, and caches results for `MODEL_CACHE_TTL_SECONDS` (default 300s).
- **1-click ZDR-only toggle (`ZDR_ONLY` Valve):** When enabled, injects `{"provider": {"zdr": true}}` into every request payload so sensitive or private chats stay off ordinary discount relays and route via Zero Data Retention routes (at OpenRouter list price).
- **Streaming SSE + non-streaming support:** Streams tokens incrementally and requests `stream_options: {"include_usage": true}` so JarBird includes terminal usage fields.
- **Honest per-message cost receipt footer (`SHOW_COST_RECEIPT` Valve):** Appends a compact footer showing API-reported `usage.cost` and `usage.cost_details.baseline_cost` when returned. If the response omits `usage.cost`, no cost is invented or printed.

## Install in Open WebUI

1. Open **Admin Panel → Functions → + Add Function** (or upload `jarbird_pipe.py` directly from [openwebui.com/functions](https://openwebui.com/functions)).
2. Paste the contents of [`jarbird_pipe.py`](./jarbird_pipe.py) and save.
3. Click the **Valves (gear)** icon and set:
   - `JARBIRD_API_KEY`: Your JarBird API key ([create one](https://jarbird.com/app/signup)).
   - `ZDR_ONLY`: Set to `True` if you chat with private PII, confidential code, or production secrets.
   - `SHOW_COST_RECEIPT`: `True` (default) to display the billed receipt footer.
4. Enable the function — all JarBird chat models appear immediately under `JarBird: ...`.

## Privacy & Relay Notice

Ordinary discount relays can see and may log prompts and completions. Do not send private PII, credentials, or confidential code unless `ZDR_ONLY` is enabled (`provider.zdr: true`). When no below-list route qualifies for a model (or when `ZDR_ONLY=True`), JarBird caps pricing at OpenRouter list price. Review [jarbird.com/safety](https://jarbird.com/safety/).

## Run Unit Tests Locally

```bash
python3 -m unittest discover -s integrations/openwebui -p 'test_*.py'
```

## Open WebUI Hub Publishing Metadata

[`jarbird_pipe.py`](./jarbird_pipe.py) ships with ready-to-publish Open WebUI Hub frontmatter (`title: JarBird Meta-Router Pipe`, `author: elevenyellow`, `funding_url: https://jarbird.com/app/referrals`, `license: MIT`, zero extra pip `requirements`) for 1-click upload at [openwebui.com/functions](https://openwebui.com/functions).
