# `llm-jarbird`

Plugin for Simon Willison's [`llm`](https://llm.datasette.io/) CLI adding **JarBird** (`https://jarbird.com/api/v1`) — an OpenRouter-compatible, cache-aware LLM API router (`0%` beta markup, capped at OpenRouter list prices) with a built-in Zero Data Retention (`-o zdr true`) option.

## Installation

Install directly from this repository (or once published to PyPI, via `llm install llm-jarbird`):

```bash
llm install ./packages/llm-jarbird
```

## Configuration

Set your Jarbird API key ([create one at jarbird.com/app/signup](https://jarbird.com/app/signup); prepaid USDC/USDT top-ups, `$1` minimum on Base, Polygon, or Arbitrum, `0%` deposit fee):

```bash
llm keys set jarbird
# Or export via environment variable:
export JARBIRD_API_KEY="jb_..."
```

## Usage

List registered models (auto-discovered from `https://jarbird.com/api/v1/models?limit=1000` with offline fallback defaults):

```bash
llm models -q jarbird
```

Run a non-PII prompt on **Claude Sonnet 5.6** (`jarbird-sonnet`), **Claude Opus 5.6** (`jarbird-opus`), or GPT-6.3 Astra (5.5 aliases `jarbird-sonnet-5.5` and `jarbird-opus-5.5` also remain registered):

```bash
llm -m jarbird-sonnet "Explain HTTP 429 Retry-After handling in 3 bullets"
llm -m jarbird-opus "Audit this SQL query plan for lock contention"
llm -m jarbird/openai/gpt-6.3-astra "Compare JSONL vs Parquet for 10M event logs"
```

Force **Zero Data Retention (`provider.zdr: true`)** for private or sensitive prompts:

```bash
llm -m jarbird-sonnet -o zdr true "Review this internal incident postmortem"
```

## Privacy & Pricing Notes

- **Relay visibility:** Ordinary discount relays can observe and may log prompts and completions. Pass `-o zdr true` (`extra_body={"provider": {"zdr": True}}`) to keep private prompts off discount relays (billed at OpenRouter list price). Review [jarbird.com/safety/](https://jarbird.com/safety/).
- **Pricing caps & cache crossover:** Models without a qualifying below-list admitted relay route are capped at OpenRouter list price (`0%` beta markup). Check live spreads at [jarbird.com/compare/](https://jarbird.com/compare/) and prompt-cache crossover at [jarbird.com/pricing/prompt-caching/](https://jarbird.com/pricing/prompt-caching/).
- **Offline mode:** Set `LLM_JARBIRD_OFFLINE=1` to skip live model discovery and use the bundled flagship defaults.

## Run Unit Tests

```bash
python3 -m unittest discover -s packages/llm-jarbird/tests -p 'test_*.py'
```
